// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Ported from SymPy 1.14 (solvers/solveset.py), BSD-3-Clause; see LICENSE.

import type { Expr, ExprLike, FnName } from '../core/nodes';
import { Add, Dummy, Float, Fn, Mul, Pow, Rational, Rel, S, Special, Sym } from '../core/nodes';
import { isNegative, isNonNegative, isPositive } from '../core/assumptions';
import { at, defined } from '../core/guard';
import { add, div, mul, pow, realRoot, sub, sympify } from '../core/ops';
import { fn, log } from '../functions/elementary/elementary';
import { mapBottomUp, some, subs, xreplace } from '../core/traverse';
import { NonlinearError, NotImplementedError } from '../core/errors';
import { NoMatch, type NoMatchResult } from '../core/truth';
import { Complexes, ConditionSet, Contains, EmptySet, FiniteSet, ImageSet, Integers, Interval, Reals, SetOp, type SetExpr, complement, conditionSet, contains, imageSet, intersection, isSubset, productSet, union } from '../sets/sets';
import { factorTerms } from '../simplify/exprtools';
import { polyCoefficients, rootsCubicFormula } from '../polys/poly';
import { CRootOf } from '../polys/rootof';
import { isIrrational, isNonzero } from '../core/public';
import { expand, expand_log } from '../simplify/expand';
import { cancel } from '../simplify/rational';
import { asEquation, denoms, linearEqToMatrix, nonlinsolve as finiteNonlinsolve, solve, solveAugmented } from './solve';
import { periodicity, solveset } from './inequalities';
import { decompogen } from './decompogen';
import { functionRange } from './calculusutil';
import { Tuple, TupleNode } from '../core/containers';
import { and } from '../core/boolalg';
import { asIndependent, asNumerDenom, asRealImag } from '../core/methods';
import { integerLog } from '../core/numberutils';
import { compareKeys, sortKey } from '../printing/sortkey';
import { Eq, Ne } from '../core/logic';
import { isExpr, splitVariadic, type Variadic } from '../core/variadic';

/**
 * Tests whether substitution at a point keeps every subexpression finite.
 *
 * @param f - The expression whose subexpressions must remain finite.
 * @param symbol - The independent variable.
 * @param p - The proposed substitution value.
 * @returns Whether every subexpression is defined at the point.
 * @see SymPy `sympy.solvers.solveset.domain_check`
 * @example
 * ```ts
 * import { domainCheck, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * domainCheck(1, x, 0); // => True
 * ```
 */
export function domainCheck(f: ExprLike, symbol: Sym, p: ExprLike): boolean {
  const point = sympify(p);
  if (point instanceof Special) return false;
  const check = (e: Expr): boolean => !(subs(e, [[symbol, point]]) instanceof Special) && e.args.every(check);
  return check(sympify(f));
}

/**
 * Linear coefficients followed by the constant term; rejects nonlinear structure before expansion.
 *
 * @param eq - The equation, or an expression equal to zero.
 * @param syms - The unknowns in the desired order.
 * @returns The coefficients in variable order followed by the constant term.
 * @throws RangeError when a variable is repeated.
 * @throws NonlinearError when a product couples multiple unknowns.
 * @see SymPy `sympy.solvers.solveset.linear_coeffs`
 * @example
 * ```ts
 * import { ex, linearCoeffs, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * linearCoeffs(ex`2*x + 3`, x); // => [2, 3]
 * ```
 */
export function linearCoeffs(eq: ExprLike, ...syms: Expr[]): Expr[] {
  if (new Set(syms.map((s) => s.key)).size !== syms.length) throw new RangeError('linearCoeffs: duplicate symbols');
  const zero = (): Expr[] => Array.from({ length: syms.length + 1 }, () => S.Zero);
  const visit = (e: Expr): Expr[] => {
    const i = syms.findIndex((s) => s.equals(e));
    if (i >= 0) { const out = zero(); out[i] = S.One; return out; }
    if (!syms.some((s) => e.has(s))) { const out = zero(); out[syms.length] = e; return out; }
    if (e instanceof Add) {
      const rows = e.args.map(visit);
      return zero().map((_, j) => add(...rows.map((r) => at(r, j))));
    }
    if (e instanceof Mul) {
      const dep = e.args.filter((a) => syms.some((s) => a.has(s)));
      if (dep.length !== 1) throw new NonlinearError('linearCoeffs: symbol-dependent cross-terms');
      const independent = mul(...e.args.filter((a) => !syms.some((s) => a.has(s))));
      return visit(at(dep, 0)).map((c) => mul(independent, c));
    }
    throw new NonlinearError('linearCoeffs: nonlinear in given generators');
  };
  return visit(asEquation(eq));
}

/**
 * Solves over the real domain.
 *
 * @param f - The function or expression to analyze.
 * @param symbol - The independent variable.
 * @returns The set of solutions in the given domain.
 * @see SymPy `sympy.solvers.solveset.solveset_real`
 */
export function solvesetReal(f: ExprLike, symbol: ExprLike): SetExpr {
  return solveset(f, symbol, Reals);
}

/**
 * Solves over the complex domain.
 *
 * @param f - The function or expression to analyze.
 * @param symbol - The independent variable.
 * @returns The set of solutions in the given domain.
 * @see SymPy `sympy.solvers.solveset.solveset_complex`
 */
export function solvesetComplex(f: ExprLike, symbol: ExprLike): SetExpr {
  return solveset(f, symbol, Complexes);
}

/**
 * Solves successive outer functions in a functional decomposition.
 *
 * @param f - The function or expression to analyze.
 * @param symbol - The independent variable.
 * @param domain - The domain on which to compute the result.
 * @returns The set of solutions in the given domain.
 * @see SymPy `sympy.solvers.solveset.solve_decomposition`
 * @example
 * ```ts
 * import { Reals, ex, solveDecomposition, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * solveDecomposition(ex`x**2 - 4`, x, Reals); // => {-2, 2}
 * ```
 */
export function solveDecomposition(f: ExprLike, symbol: Sym, domain: SetExpr): SetExpr {
  const expression = sympify(f);
  let values: SetExpr = FiniteSet.of(S.Zero);
  for (const g of decompogen(expression, symbol)) {
    const range = domain === Reals && g instanceof Fn && (g.name === 'sin' || g.name === 'cos') ? Interval.of(-1, 1) : functionRange(g, symbol, domain);
    values = range === Reals ? values : intersection(values, range);
    if (values === EmptySet) return EmptySet;
    const parts = values instanceof SetOp && values.op === 'Union' ? values.args : [values];
    const results: SetExpr[] = [];
    for (const part of parts) {
      if (part instanceof FiniteSet) {
        for (const value of part.args) results.push(solveset(add(g, mul(-1, value)), symbol, domain));
      } else if (part instanceof ImageSet) {
        const solutions = solveset(add(g, mul(-1, part.expr)), symbol, domain);
        const finite = solutions instanceof FiniteSet ? solutions : solutions instanceof SetOp && solutions.op === 'Intersection' ? solutions.args.find((s) => s instanceof FiniteSet) : undefined;
        if (finite instanceof FiniteSet) for (const value of finite.args) results.push(imageSet(part.variable, value, part.base));
        else return new ConditionSet(symbol, Eq(expression, 0), domain);
      } else return new ConditionSet(symbol, Eq(expression, 0), domain);
    }
    values = union(...results);
  }
  return values;
}

const TRIG_NAMES: readonly string[] = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc'];
const HYPERBOLIC_NAMES: readonly string[] = ['sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch'];
const isTrigHypName = (name: string): boolean => TRIG_NAMES.includes(name) || HYPERBOLIC_NAMES.includes(name);
/** The functions whose SymPy `inverse()` is defined, with that inverse (SymPy `f.inverse()`). */
const FUNCTION_INVERSES: Readonly<Partial<Record<string, FnName | 'exp'>>> = {
  log: 'exp', tan: 'atan', cot: 'acot', sinh: 'asinh', tanh: 'atanh', coth: 'acoth',
  asin: 'sin', acos: 'cos', atan: 'tan', acot: 'cot', asec: 'sec', acsc: 'csc',
  asinh: 'sinh', acosh: 'cosh', atanh: 'tanh', acoth: 'coth', asech: 'sech', acsch: 'csch',
  erf: 'erfinv', erfc: 'erfcinv', erfinv: 'erf', erfcinv: 'erfc',
};
const isSetOp = (s: SetExpr, op: string): boolean => s instanceof SetOp && s.op === op;
const exponentialOf = (f: Expr): boolean => f instanceof Pow && f.base.equals(S.E);
const applyInverse = (name: FnName | 'exp', n: Expr): Expr => name === 'exp' ? pow(S.E, n) : fn(name, [n]);

/** SymPy `_invert`: the inversion of f(x) = y in a domain. */
function invertIn(fIn: ExprLike, yIn: ExprLike, x: Sym, domain: SetExpr): [Expr, SetExpr] {
  const f = sympify(fIn), y = sympify(yIn);
  if (!(x instanceof Sym)) throw new RangeError('x must be a symbol');
  if (![...f.freeSymbols()].some((s) => s.equals(x))) throw new RangeError("Inverse of constant function doesn't exist");
  if ([...y.freeSymbols()].some((s) => s.equals(x))) throw new RangeError('y should be independent of x ');
  const [x1, s] = isSubset(domain, Reals) === true ? invertRealSet(f, FiniteSet.of(y), x) : invertComplexSet(f, FiniteSet.of(y), x);
  if (!x1.equals(x) || domain === Complexes || domain === Reals && !(s instanceof FiniteSet)) return [x1, s];
  return [x1, intersection(s, domain)];
}

/** SymPy `_invert_real`. */
function invertRealSet(f: Expr, gYs: SetExpr, symbol: Sym): [Expr, SetExpr] {
  if (f.equals(symbol) || gYs === EmptySet) return [symbol, gYs];
  const n = new Dummy('n', { real: true });
  if (f instanceof Pow && exponentialOf(f)) return invertRealSet(f.exp, imageSet(n, log(n), gYs), symbol);
  if (f instanceof Fn) {
    const inverse = isTrigHypName(f.name) ? undefined : FUNCTION_INVERSES[f.name];
    if (inverse !== undefined) {
      if (f.args.length > 1) throw new RangeError('Only functions with one argument are supported.');
      return invertRealSet(at(f.args, 0), imageSet(n, applyInverse(inverse, n), gYs), symbol);
    }
    if (f.name === 'abs') return invertAbs(at(f.args, 0), gYs, symbol);
  }
  if (f instanceof Add) {
    const [g, h] = asIndependent(f, symbol);
    if (!g.equals(S.Zero)) return invertRealSet(h, imageSet(n, sub(n, g), gYs), symbol);
  }
  if (f instanceof Mul) {
    const [g, h] = asIndependent(f, symbol);
    if (!g.equals(S.One)) return invertRealSet(h, imageSet(n, div(n, g), gYs), symbol);
  }
  if (f instanceof Pow) {
    const { base, exp: expo } = f;
    if (!expo.has(symbol)) {
      if (expo instanceof Rational) {
        const [num, den] = [expo.p, expo.q];
        const root = (): Expr => realRoot(n, expo);
        if (den % 2n === 0n && (num % 2n + 2n) % 2n === 1n) {
          return invertRealSet(base, imageSet(n, root(), intersection(gYs, Interval.of(0, S.Infinity))), symbol);
        }
        if (den % 2n === 1n) {
          const res = imageSet(n, root(), gYs);
          if (num % 2n === 0n) return invertRealSet(base, union(res, imageSet(n, mul(-1, n), res)), symbol);
          return invertRealSet(base, res, symbol);
        }
      } else if (isIrrational(expo) === true) {
        return invertRealSet(base, imageSet(n, realRoot(n, expo), intersection(gYs, Interval.of(0, S.Infinity))), symbol);
      }
    }
    if (!base.has(symbol)) {
      const rhs = at(gYs.args, 0);
      if (isPositive(base) === true) return invertRealSet(expo, imageSet(n, div(log(n), log(base)), gYs), symbol);
      if (isNegative(base) === true) {
        if (!(rhs instanceof Rational && rhs.isInteger)) throw new RangeError(`${String(rhs)} is not an integer`);
        if (!(base instanceof Rational && base.isInteger)) throw new RangeError(`${String(base)} is not an integer`);
        const [s, exact] = integerLog(rhs.p, base.p);
        return exact ? invertRealSet(expo, FiniteSet.of(Rational.of(s)), symbol) : [expo, EmptySet];
      }
      if (base.equals(S.Zero)) {
        const one = Eq(rhs, 1);
        if (one === S.true) return invertRealSet(expo, FiniteSet.of(S.Zero), symbol);
        if (one === S.false) return [expo, EmptySet];
      }
    }
  }
  if (f instanceof Fn && isTrigHypName(f.name)) return invertTrigHypReal(f, gYs, symbol);
  return [f, gYs];
}

/** The real inverse branches, period and range of each trigonometric function (SymPy `_trig_inverses`). */
function trigInverses(name: string): [readonly ((y: Expr) => Expr)[], Expr, SetExpr] {
  const outside = (): SetExpr => union(Interval.of(S.NegativeInfinity, -1), Interval.of(1, S.Infinity));
  const twoPi = mul(2, S.Pi);
  switch (name) {
    case 'sin': return [[(y) => fn('asin', [y]), (y) => sub(S.Pi, fn('asin', [y]))], twoPi, Interval.of(-1, 1)];
    case 'cos': return [[(y) => fn('acos', [y]), (y) => mul(-1, fn('acos', [y]))], twoPi, Interval.of(-1, 1)];
    case 'tan': return [[(y) => fn('atan', [y])], S.Pi, Reals];
    case 'cot': return [[(y) => fn('acot', [y])], S.Pi, Reals];
    case 'sec': return [[(y) => fn('asec', [y]), (y) => mul(-1, fn('asec', [y]))], twoPi, outside()];
    default: return [[(y) => fn('acsc', [y]), (y) => sub(S.Pi, fn('acsc', [y]))], twoPi, outside()];
  }
}

/** The part of the values in the domain of an inverse, or undefined when the check is not decided (SymPy `_invert_trig_hyp_real`). */
function hyperbolicDomain(gYs: SetExpr, restricted: SetExpr, pending: string): SetExpr | undefined {
  if (!isSetOp(restricted, pending)) return restricted;
  return gYs instanceof FiniteSet ? gYs : undefined;
}

/** SymPy `_invert_trig_hyp_real`. */
function invertTrigHypReal(f: Fn, gYs: SetExpr, symbol: Sym): [Expr, SetExpr] {
  const arg = at(f.args, 0);
  if (HYPERBOLIC_NAMES.includes(f.name)) {
    const n = new Dummy('n', { real: true });
    const image = (name: FnName, sign: 1 | -1, values: SetExpr): SetExpr => imageSet(n, mul(sign, fn(name, [n])), values);
    const both = (name: FnName, values: SetExpr): SetExpr => union(image(name, 1, values), image(name, -1, values));
    switch (f.name) {
      case 'sinh': return invertRealSet(arg, image('asinh', 1, gYs), symbol);
      case 'cosh': {
        const values = hyperbolicDomain(gYs, intersection(gYs, Interval.of(1, S.Infinity)), 'Intersection');
        return values === undefined ? [f, gYs] : invertRealSet(arg, both('acosh', values), symbol);
      }
      case 'sech': {
        const values = hyperbolicDomain(gYs, intersection(gYs, Interval.Lopen(0, 1)), 'Intersection');
        return values === undefined ? [f, gYs] : invertRealSet(arg, both('asech', values), symbol);
      }
      case 'tanh': {
        const values = hyperbolicDomain(gYs, intersection(gYs, Interval.open(-1, 1)), 'Intersection');
        return values === undefined ? [f, gYs] : invertRealSet(arg, image('atanh', 1, values), symbol);
      }
      case 'coth': {
        const values = hyperbolicDomain(gYs, complement(gYs, Interval.of(-1, 1)), 'Complement');
        return values === undefined ? [f, gYs] : invertRealSet(arg, image('acoth', 1, values), symbol);
      }
      default: {
        const values = hyperbolicDomain(gYs, complement(gYs, FiniteSet.of(S.Zero)), 'Complement');
        return values === undefined ? [f, gYs] : invertRealSet(arg, image('acsch', 1, values), symbol);
      }
    }
  }
  if (!(gYs instanceof FiniteSet)) return [f, gYs];
  const [invs, period, rng] = trigInverses(f.name);
  const n = new Dummy('n', { integer: true });
  const returnSet = (g: Expr): SetExpr => {
    const images = union(...invs.map((inv) => imageSet(n, add(mul(period, n), inv(g)), Integers)));
    const [invF, invGYs] = invertRealSet(arg, images, symbol);
    if (invF.equals(symbol)) return conditionSet(symbol, contains(rng, g), invGYs);
    return conditionSet(symbol, Eq(f, g), Reals);
  };
  return [symbol, union(...gYs.args.map(returnSet))];
}

/** The complex inverse branches of a trigonometric function at n (SymPy `_invert_trig_hyp_complex.inv`). */
function trigComplexInverses(name: string, n: Expr): readonly ((a: Expr) => Expr)[] {
  const turn = mul(2, n, S.Pi);
  if (name === 'sin' || name === 'csc') {
    const F: FnName = name === 'sin' ? 'asin' : 'acsc';
    return [(a) => add(turn, fn(F, [a])), (a) => add(turn, S.Pi, mul(-1, fn(F, [a])))];
  }
  if (name === 'cos' || name === 'sec') {
    const F: FnName = name === 'cos' ? 'acos' : 'asec';
    return [(a) => add(turn, fn(F, [a])), (a) => sub(turn, fn(F, [a]))];
  }
  const F: FnName = name === 'tan' ? 'atan' : 'acot';
  return [(a) => add(mul(n, S.Pi), fn(F, [a]))];
}

/** The complex inverse branches, period and excluded values of each hyperbolic function (SymPy `_hyp_inverses`). */
function hyperbolicComplexInverses(name: string): [readonly ((y: Expr) => Expr)[], Expr, readonly Expr[]] {
  const iPi = mul(S.I, S.Pi), twoIPi = mul(2, S.I, S.Pi);
  switch (name) {
    case 'sinh': return [[(y) => fn('asinh', [y]), (y) => sub(iPi, fn('asinh', [y]))], twoIPi, []];
    case 'cosh': return [[(y) => fn('acosh', [y]), (y) => mul(-1, fn('acosh', [y]))], twoIPi, []];
    case 'tanh': return [[(y) => fn('atanh', [y])], iPi, [S.NegOne, S.One]];
    case 'coth': return [[(y) => fn('acoth', [y])], iPi, [S.NegOne, S.One]];
    case 'sech': return [[(y) => fn('asech', [y]), (y) => mul(-1, fn('asech', [y]))], twoIPi, [S.Zero]];
    default: return [[(y) => fn('acsch', [y]), (y) => sub(iPi, fn('acsch', [y]))], twoIPi, [S.Zero]];
  }
}

/** SymPy `_invert_trig_hyp_complex`. */
function invertTrigHypComplex(f: Fn, gYs: SetExpr, symbol: Sym): [Expr, SetExpr] {
  if (!(gYs instanceof FiniteSet)) return [f, gYs];
  const arg = at(f.args, 0);
  const n = new Dummy('n', { integer: true });
  if (TRIG_NAMES.includes(f.name)) {
    const invs = union(...trigComplexInverses(f.name, n).map((L) => union(...gYs.args.map((g) => imageSet(n, L(g), Integers)))));
    return invertComplexSet(arg, invs, symbol);
  }
  const [invs, period, excl] = hyperbolicComplexInverses(f.name);
  const returnSet = (g: Expr): SetExpr => {
    const images = union(...invs.map((inv) => imageSet(n, add(mul(period, n), inv(g)), Integers)));
    const [invF, invGYs] = invertComplexSet(arg, images, symbol);
    if (invF.equals(symbol)) return conditionSet(symbol, and(...excl.map((e) => Ne(g, e))), invGYs);
    return conditionSet(symbol, Eq(f, g), Complexes);
  };
  return [symbol, union(...gYs.args.map(returnSet))];
}

/** SymPy `_invert_complex`. */
function invertComplexSet(f: Expr, gYs: SetExpr, symbol: Sym): [Expr, SetExpr] {
  if (f.equals(symbol) || gYs === EmptySet) return [symbol, gYs];
  const n = new Dummy('n');
  if (f instanceof Add) {
    const [g, h] = asIndependent(f, symbol);
    if (!g.equals(S.Zero)) return invertComplexSet(h, imageSet(n, sub(n, g), gYs), symbol);
  }
  if (f instanceof Mul) {
    const [g, h] = asIndependent(f, symbol);
    if (!g.equals(S.One)) {
      if (g === S.NegativeInfinity || g === S.ComplexInfinity || g === S.Infinity) return [h, EmptySet];
      return invertComplexSet(h, imageSet(n, div(n, g), gYs), symbol);
    }
  }
  if (f instanceof Pow && !exponentialOf(f) && f.exp instanceof Rational && gYs instanceof FiniteSet && gYs.args.length === 1 && at(gYs.args, 0).equals(S.Zero) && f.exp.isPositive) {
    return invertComplexSet(f.base, gYs, symbol);
  }
  if (f instanceof Fn && !isTrigHypName(f.name)) {
    const inverse = FUNCTION_INVERSES[f.name];
    if (inverse !== undefined) {
      if (f.args.length > 1) throw new RangeError('Only functions with one argument are supported.');
      return invertComplexSet(at(f.args, 0), imageSet(n, applyInverse(inverse, n), gYs), symbol);
    }
  }
  if (f instanceof Pow && exponentialOf(f)) {
    if (gYs instanceof ImageSet) {
      const variables = gYs.variable instanceof TupleNode ? gYs.variable.args : [gYs.variable];
      const k = new Dummy(`k${variables.length}`);
      const expr = add(mul(S.I, add(mul(2, k, S.Pi), fn('arg', [gYs.expr]))), log(fn('abs', [gYs.expr])));
      const invs = new ImageSet(new TupleNode([k, ...variables]), expr, productSet(...[k, ...variables].map(() => Integers)));
      return invertComplexSet(f.exp, invs, symbol);
    }
    if (gYs instanceof FiniteSet) {
      const invs = union(...gYs.args.filter((g) => !g.equals(S.Zero)).map((g) => imageSet(n, add(mul(S.I, add(mul(2, n, S.Pi), fn('arg', [g]))), log(fn('abs', [g]))), Integers)));
      return invertComplexSet(f.exp, invs, symbol);
    }
  }
  if (f instanceof Fn && isTrigHypName(f.name)) return invertTrigHypComplex(f, gYs, symbol);
  return [f, gYs];
}

/** SymPy `_invert_abs`: the inversion of |f| = y with the conditions on the values. */
function invertAbs(f: Expr, gYs: SetExpr, symbol: Sym): [Expr, SetExpr] {
  if (!(gYs instanceof FiniteSet)) {
    const pos = intersection(gYs, Interval.of(0, S.Infinity));
    const [pargF, pargSet] = invertRealSet(f, pos, symbol);
    const [nargF, nargSet] = invertRealSet(mul(-1, f), pos, symbol);
    if (!pargF.equals(nargF)) throw new NotImplementedError('invert_abs: the two branches do not reduce to the same expression');
    return [pargF, union(nargSet, pargSet)];
  }
  const unknown: Expr[] = [];
  for (const a of gYs.args) {
    const ok = a instanceof Rational || a instanceof Float ? isNonNegative(a) : isPositive(a);
    if (ok === undefined) unknown.push(a);
    else if (!ok) return [symbol, EmptySet];
  }
  const conditions = unknown.length ? and(...unknown.map((i) => containsProposition(i, Interval.of(0, S.Infinity)))) : S.true;
  const n = new Dummy('n', { real: true });
  const [gX, values] = invertRealSet(f, union(imageSet(n, n, gYs), imageSet(n, mul(-1, n), gYs)), symbol);
  return [gX, conditionSet(gX, conditions, values)];
}

/** SymPy `Contains(x, s)`: the decided membership, or the unevaluated proposition. */
function containsProposition(x: Expr, s: SetExpr): Expr {
  const decided = contains(s, x);
  return decided === S.true || decided === S.false ? decided : new Contains(x, s);
}

/**
 * Inverts f(x) = y over the complex numbers, retaining unresolved equations.
 *
 * @param f - The left-hand side to invert.
 * @param y - The right-hand side, independent of the unknown.
 * @param x - The unknown to isolate.
 * @returns The remaining left-hand side and its possible values.
 * @see SymPy `sympy.solvers.solveset.invert_complex`
 * @example
 * ```ts
 * import { ex, invertComplex, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * invertComplex(ex`x + 2`, ex`y`, x); // => [x, {y - 2}]
 * ```
 */
export function invertComplex(f: ExprLike, y: ExprLike, x: Sym): [Expr, SetExpr] {
  return invertIn(f, y, x, Complexes);
}

/**
 * Inverts f(x) = y over the real numbers, retaining unresolved equations.
 *
 * @param f - The left-hand side to invert.
 * @param y - The right-hand side, independent of the unknown.
 * @param x - The unknown to isolate.
 * @returns The remaining left-hand side and its possible values.
 * @throws RangeError when the left side is independent of the unknown or the right side depends on it.
 * @see SymPy `sympy.solvers.solveset.invert_real`
 */
export function invertReal(f: ExprLike, y: ExprLike, x: Sym): [Expr, SetExpr] {
  return invertIn(f, y, x, Reals);
}

/**
 * Finite solutions, or representatives in one period; NoMatch for other infinite sets.
 *
 * @param f - The function or expression to analyze.
 * @param symbol - The independent variable.
 * @param domain - The domain on which to compute the result.
 * @returns A finite list of solutions or periodic representatives, or `NoMatch`.
 * @throws NotImplementedError when solveset could not solve the equation.
 * @see SymPy `sympy.solvers.solveset.solvify`
 * @example
 * ```ts
 * import { Interval, ex, solvify, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * solvify(ex`tan(x)`, x, Interval.open(ex`-oo`, ex`oo`)); // => [0]
 * ```
 */
export function solvify(f: ExprLike, symbol: Sym, domain: SetExpr): Expr[] | NoMatchResult {
  const result = solveset(f, symbol, domain);
  if (result === EmptySet) return [];
  if (result instanceof ConditionSet) throw new NotImplementedError('solvify: solveset could not solve the equation');
  if (result instanceof FiniteSet) return [...result.args];
  const period = periodicity(f, symbol);
  const parts = result instanceof SetOp && result.op === 'Union' ? result.args : [result];
  if (period === undefined) {
    const finite = parts.flatMap((part) => part instanceof FiniteSet ? part.args : []);
    return finite.length ? finite : NoMatch;
  }
  if (parts.every((s) => s instanceof ImageSet)) {
    const window = Interval.Ropen(0, period);
    const principal = union(...parts.map((s) => intersection(s, window)));
    if (principal instanceof FiniteSet) return [...principal.args];
  }
  return NoMatch;
}

/**
 * Solves a nonlinear system over the complex numbers. Infinite solution
 * components are ImageSets, rather than a list of principal logarithms.
 * The remaining algebraic systems use polynomial elimination.
 *
 * @param system - The target system of equations.
 * @param symbols - Symbols should be given as a sequence eg.
 * @param options - `asSet` requests a solution set.
 * @returns Tuples in variable order, or the solution set when requested.
 * @see SymPy `sympy.solvers.solveset.nonlinsolve`
 * @example
 * ```ts
 * import { ex, nonlinsolve, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * nonlinsolve([ex`x**2 - 1`], [x]); // => [[-1], [1]]
 * ```
 */
export function nonlinsolve(system: readonly ExprLike[], symbols: readonly Expr[], options: { asSet: true }): SetExpr;
/**
 * Solves a nonlinear system over the complex numbers. Infinite solution
 * components are ImageSets, rather than a list of principal logarithms.
 * The remaining algebraic systems use polynomial elimination.
 *
 * @param system - The target system of equations.
 * @param symbols - Symbols should be given as a sequence eg.
 * @returns Tuples in variable order, or the solution set when requested.
 * @see SymPy `sympy.solvers.solveset.nonlinsolve`
 */
export function nonlinsolve(system: readonly ExprLike[], symbols: readonly Expr[]): Expr[][];
/**
 * Solves a nonlinear system over the complex numbers. Infinite solution
 * components are ImageSets, rather than a list of principal logarithms.
 * The remaining algebraic systems use polynomial elimination.
 *
 * @param system - The target system of equations.
 * @param targets - The unknowns in the desired order.
 * @param options - `asSet` requests a solution set.
 * @returns Tuples in variable order, or the solution set when requested.
 * @see SymPy `sympy.solvers.solveset.nonlinsolve`
 */
/**
 * Solves a nonlinear system over the complex numbers, with the unknowns as separate arguments
 * (SymPy `nonlinsolve(system, *symbols)`).
 *
 * @param system - The target system of equations.
 * @param symbols - The unknowns in the desired order.
 * @returns Tuples in variable order.
 * @see SymPy `sympy.solvers.solveset.nonlinsolve`
 */
export function nonlinsolve(system: readonly ExprLike[], ...symbols: Expr[]): Expr[][];
export function nonlinsolve(system: readonly ExprLike[], ...args: Variadic<Expr, { asSet: true }>): SetExpr | Expr[][] {
  const [targets, options] = splitVariadic(args, isExpr);
  if (system.length === 1 && targets.length === 1) {
    const target = at(targets, 0);
    const equation = sympify(at(system, 0));
    let solutions = solveset(equation, target);
    if (equation instanceof Rel && target instanceof Sym) {
      const poles = [...denoms(equation.lhs, target), ...denoms(equation.rhs, target)];
      solutions = complement(solutions, union(...poles.map((d) => solveset(d, target))));
    }
    const rows = solutions instanceof FiniteSet ? solutions.args.map((value) => [value]) : [[solutions]];
    return options ? FiniteSet.of(...rows.map((row) => Tuple(...row))) : rows;
  }
  const replacements = targets.filter((e) => !(e instanceof Sym)).map((e): [Expr, Sym] => [e, new Dummy('u')]);
  const symbols = targets.map((e) => e instanceof Sym ? e : defined(replacements.find(([old]) => old.equals(e)))[1]);
  const equations = system.map((e) => subs(sympify(e), replacements));
  const back = replacements.map(([original, variable]): [Expr, Expr] => [variable, original]);
  const exponential = exponentialSystem(equations, symbols);
  if (exponential) {
    const [indices, values] = exponential;
    const signature = Tuple(...indices);
    const coordinates = values.map((value) => xreplace(value, back));
    const image = (value: Expr): ImageSet => new ImageSet(signature, value, Integers, ...indices.slice(1).map(() => Integers));
    return options ? image(Tuple(...coordinates)) : [coordinates.map(image)];
  }
  let rows: Expr[][];
  try {
    rows = solveSystem(equations, symbols);
  } catch (error) {
    if (!options || !(error instanceof NotImplementedError)) throw error;
    if (symbols.length === 2 && replacements.length === 0 && equations.length === 2) {
      const reduced = conditionalFamilies(equations.map(asEquation), symbols);
      if (reduced) return reduced;
    }
    const condition = and(...system.map((e) => {
      const residual = asEquation(e);
      const [numerator, denominator] = asNumerDenom(residual);
      return Eq(denominator instanceof Rational ? numerator : residual, 0);
    }));
    return new ConditionSet(Tuple(...targets), condition, productSet(...targets.map(() => Complexes)));
  }
  const restored = rows.map((row) => row.map((v) => xreplace(v, back)));
  return options ? FiniteSet.of(...restored.map((row) => Tuple(...row))) : restored;
}

/** Parameterize one equation and impose the remaining equation on its free coordinate. */
function conditionalFamilies(system: readonly Expr[], symbols: readonly Sym[]): SetExpr | undefined {
  for (const [i, equation] of system.entries()) {
    const other = at(system, 1 - i);
    const product = factorTerms(equation);
    if (product instanceof Mul) {
      const families: SetExpr[] = [];
      for (const factor of product.args.filter((f) => !(f instanceof Pow && f.base.equals(S.E)) && isNonzero(f) !== true)) {
        let family: SetExpr | undefined;
        for (const [j, pivot] of symbols.entries()) {
          const coefficients = polyCoefficients(factor, pivot);
          if (!coefficients || [...coefficients.keys()].some((d) => d > 1)) continue;
          const slope = coefficients.get(1);
          if (!slope || isNonzero(slope) !== true) continue;
          const value = mul((coefficients.get(0) ?? S.Zero).neg(), pow(slope, -1));
          const free = at(symbols, 1 - j);
          const residual = subs(other, [[pivot, value]]);
          const domain = ConditionSet.of(free, Eq(residual, 0), Complexes);
          family = imageSet(free, Tuple(...symbols.map((s) => s === pivot ? value : free)), domain);
          break;
        }
        if (!family) { families.length = 0; break; }
        families.push(family);
      }
      if (families.length) return union(...families);
    }
    if (!(equation instanceof Add)) continue;
    for (const term of equation.args) {
      if (!(term instanceof Pow) || !(term.base instanceof Rational) || !term.base.isInteger || term.base.p <= 1n) continue;
      const j = symbols.findIndex((s) => s.equals(term.exp));
      if (j < 0) continue;
      const pivot = at(symbols, j), free = at(symbols, 1 - j);
      const value = add(...equation.args.filter((t) => t !== term)).neg();
      if (value.has(pivot)) continue;
      const base = term.base;
      const residual = mapBottomUp(other, (node) => {
        if (!(node instanceof Pow) || !node.exp.equals(pivot) || !(node.base instanceof Rational) || !node.base.isInteger || !node.base.isPositive) return node;
        const [degree, exact] = integerLog(node.base.p, base.p);
        return exact ? pow(value, degree) : node;
      });
      if (residual.has(pivot)) continue;
      const domain = ConditionSet.of(free, and(Ne(value, 0), Eq(residual, 0)), Complexes);
      const k = new Dummy('k', { integer: true });
      const root = mul(add(log(value), mul(2, S.I, S.Pi, k)), pow(log(base), -1));
      return new ImageSet(Tuple(k, free), Tuple(...symbols.map((s) => s === pivot ? root : free)), Integers, domain);
    }
  }
  return undefined;
}

/** Take logarithms of two nonzero exponential monomials, retaining every period of exp. */
function exponentialSystem(system: readonly Expr[], symbols: readonly Sym[]): [Sym[], Expr[]] | undefined {
  if (symbols.length < 2 || system.length !== symbols.length) return undefined;
  const indices: Sym[] = [], linear: Expr[] = [];
  for (const equation of system.map(asEquation)) {
    if (!(equation instanceof Add) || equation.args.length !== 2) return undefined;
    const logarithms: Expr[] = [];
    const signs: boolean[] = [];
    for (const term of equation.args) {
      const factors = term instanceof Mul ? term.args : [term];
      const coefficient = mul(...factors.filter((f) => f instanceof Rational));
      const powers = factors.filter((f) => !(f instanceof Rational));
      if (!powers.length || !powers.every((f): f is Pow => f instanceof Pow && isPositive(f.base) === true && !f.base.freeSymbols().size)) return undefined;
      const scalar = isNegative(coefficient) === true ? coefficient.neg() : coefficient;
      signs.push(!scalar.equals(coefficient));
      logarithms.push(add(expand_log(log(scalar)), ...powers.map((f) => mul(f.exp, expand_log(log(f.base))))));
    }
    const k = new Dummy('k' + indices.length, { integer: true });
    indices.push(k);
    const turns = signs[0] === signs[1] ? add(k, S.Half) : k;
    linear.push(add(at(logarithms, 0), at(logarithms, 1).neg(), mul(-2, S.Pi, S.I, turns)));
  }
  const matrix = linearEqToMatrix(linear, symbols);
  const values = matrix && solveAugmented(matrix[0].hstack(matrix[1]), symbols);
  return values && !values.some((v) => symbols.some((s) => v.has(s))) ? [indices, values] : undefined;
}

/** Expand Cardano's conjugate cube roots in polar form during substitution. */
function cubicSubstitutionRoots(values: FiniteSet, equation: Expr, pivot: Sym): Expr[] | undefined {
  if (values.args.length !== 3 || !values.args.every((v) => v instanceof CRootOf && v.isRealRoot)) return undefined;
  const coefficients = polyCoefficients(equation, pivot);
  if (!coefficients || Math.max(...coefficients.keys()) !== 3) return undefined;
  const coefficient = (degree: number) => coefficients.get(degree) ?? S.Zero;
  return rootsCubicFormula(coefficient(3), coefficient(2), coefficient(1), coefficient(0)).map((root) =>
    expand(mapBottomUp(root, (term) => {
      if (!(term instanceof Pow && term.exp instanceof Rational && term.exp.q === 3n)) return term;
      const [re, im] = asRealImag(term.base);
      const theta = mul(term.exp, fn('atan2', [im, re]));
      const radius = pow(add(pow(re, 2), pow(im, 2)), mul(term.exp, S.Half));
      return mul(radius, add(fn('cos', [theta]), mul(S.I, fn('sin', [theta]))));
    })));
}

function solveSystem(system: readonly ExprLike[], symbols: readonly Sym[]): Expr[][] {
  const eqs = system.map(asEquation);
  if (eqs.length === 0) return [];
  if (symbols.length === 0) {
    if (eqs.some((e) => e.freeSymbols().size > 0)) throw new RangeError('nonlinsolve: at least one unknown is required');
    return eqs.some((e) => !e.equals(S.Zero)) ? [] : [[]];
  }
  if (eqs.length === 1 && symbols.length > 1) {
    const families = quadraticFamilies(at(eqs, 0), symbols);
    if (families) return families;
  }
  if (symbols.length === 2 && eqs.length === 2) {
    const periodic = periodicProduct(eqs, symbols);
    if (periodic) return periodic;
    const one = eqs.findIndex((e) => symbols.filter((v) => e.has(v)).length === 1);
    if (one >= 0) {
      const equation = at(eqs, one);
      const v = defined(symbols.find((s) => equation.has(s)));
      const w = defined(symbols.find((s) => s !== v));
      const branches = quadraticFamilies(equation, [v]);
      const values = branches ? FiniteSet.of(...branches.map((row) => at(row, 0))) : solveset(equation, v);
      if (values.equals(EmptySet)) return [];
      const other = at(eqs, 1 - one);
      const tuple = (a: Expr, b: Expr): Expr[] => symbols.map((s) => s === v ? a : b);
      if (values instanceof ImageSet) {
        const real = solveset(equation, v, Reals);
        const roots = (e: Expr): readonly Expr[] => {
          const r = solveset(e, w);
          if (r instanceof FiniteSet) return r.args;
          if (r.equals(EmptySet)) return [];
          throw new NotImplementedError('nonlinsolve: an independent infinite or unresolved solution component requires another parameter');
        };
        const out: Expr[][] = [];
        if (real instanceof FiniteSet) {
          for (const a of real.args) for (const b of roots(subs(other, [[v, a]]))) out.push(tuple(a, b));
        }
        for (const b of roots(subs(other, [[v, values.expr]]))) {
          out.push(tuple(values, imageSet(values.variable, b, values.base)));
        }
        return out;
      }
      if (values instanceof FiniteSet) {
        const out: Expr[][] = [];
        let complete = true;
        const explicit = cubicSubstitutionRoots(values, equation, v);
        for (const a of explicit ?? values.args) {
          const residual = subs(other, [[v, a]]);
          const families = quadraticFamilies(residual, [w]);
          const rest = families ? FiniteSet.of(...families.map((row) => at(row, 0))) : solveset(residual, w);
          if (rest instanceof FiniteSet) {
            // Substitution combines the real and complex passes by structural equality.
            const real = explicit ? solveset(residual, w, Reals) : EmptySet;
            const roots = real instanceof FiniteSet ? FiniteSet.of(...rest.args, ...real.args).args : rest.args;
            for (const b of roots) out.push(tuple(a, b));
          }
          else if (rest instanceof ImageSet) out.push(tuple(a, rest));
          else if (!rest.equals(EmptySet)) complete = false;
        }
        if (out.some((t) => t.some((c) => c instanceof ImageSet))) {
          if (!complete) throw new NotImplementedError('nonlinsolve: some solution components remain unresolved');
          return out;
        }
        if (complete) return out;
      }
    }
  }
  try {
    // Solve over the complex domain even when an unknown has a real assumption.
    // Positive-dimensional polynomial elimination orders generators lexicographically.
    const ordered = [...symbols].sort((a, b) => compareKeys(sortKey(a), sortKey(b)));
    const generators = !ordered.every((s, i) => s === symbols[i]) && linearEqToMatrix(eqs, symbols) ? ordered : symbols;
    const solutions = finiteNonlinsolve(eqs, generators, { checkAssumptions: false })
      .map((row) => symbols.map((s) => at(row, generators.indexOf(s))));
    // A single equation describes a family through its parameter domain.
    // Elimination in a system represents dependent coordinates directly.
    return eqs.length === 1 ? excludeFinitePoles(eqs, symbols, solutions) : solutions.filter(isFiniteTuple);
  } catch (error) {
    if (!(error instanceof NotImplementedError)) throw error;
    return substituteFinite(eqs, symbols);
  }
}

/** Solve each zero factor over a period shared with the other equation. */
function periodicProduct(equations: readonly Expr[], symbols: readonly Sym[]): Expr[][] | undefined {
  const product = equations.find((e) => e instanceof Mul && e.args.every((a) => a instanceof Fn && (a.name === 'sin' || a.name === 'cos')));
  if (!product) return undefined;
  const other = at(equations, 1 - equations.indexOf(product));
  const rows = new Map<string, Expr[]>();
  for (const factor of product.args) {
    const index = symbols.findIndex((s) => factor.has(s));
    if (index < 0 || factor.has(at(symbols, 1 - index))) return undefined;
    const pivot = at(symbols, index), free = at(symbols, 1 - index);
    const period = periodicity(other, pivot);
    if (!period || period.equals(S.Zero)) return undefined;
    const roots = solveset(factor, pivot);
    const parts = roots instanceof SetOp && roots.op === 'Union' ? roots.args : [roots];
    for (const family of parts) {
      if (!(family instanceof ImageSet) || !(family.variable instanceof Sym)) return undefined;
      const step = linearCoeffs(family.expr, family.variable);
      const turns = cancel(mul(at(step, 0), pow(period, -1)));
      if (!(turns instanceof Rational && turns.isInteger)) return undefined;
      const values = solveset(subs(other, [[pivot, at(step, 1)]]), free);
      const components = values instanceof SetOp && values.op === 'Union' ? values.args : [values];
      for (const component of components) {
        if (!(component instanceof ImageSet)) return undefined;
        const row = index === 0 ? [family, component] : [component, family];
        rows.set(JSON.stringify(row.map((v) => v.asDummy().key)), row);
      }
    }
  }
  return [...rows.values()];
}

/** Invert a separated quadratic factor over both solver domains. */
function quadraticFamilies(equation: Expr, symbols: readonly Sym[]): Expr[][] | undefined {
  if (!some(equation, (e) => e instanceof Pow && e.exp.equals(S.Two) && symbols.some((s) => s.equals(e.base)))) return undefined;
  const product = factorTerms(equation);
  const factors = product instanceof Mul ? product.args : [product];
  const rows: Expr[][] = [];
  let quadratic = false;
  for (const factor of factors) {
    const variables = symbols.filter((s) => factor.has(s)).sort((a, b) => a.name.localeCompare(b.name));
    if (!variables.length) {
      if (isNonzero(factor) === true) continue;
      return undefined;
    }
    let roots: readonly Expr[] | undefined;
    let pivot = at(variables, 0);
    for (const v of variables) {
      const poly = polyCoefficients(factor, v);
      const leading = poly?.get(2), constant = poly?.get(0);
      if (poly?.size !== 2 || !leading || !constant || isNonzero(leading) !== true || !constant.freeSymbols().size) continue;
      const algebraic = solve(factor, v, { check: false });
      const root = pow(mul(constant.neg(), pow(leading, -1)), S.Half);
      roots = [...algebraic, root, root.neg()];
      pivot = v;
      quadratic = true;
      break;
    }
    if (!roots) {
      if (variables.length !== 1) return undefined;
      const solutions = solveset(factor, pivot);
      if (!(solutions instanceof FiniteSet)) return undefined;
      roots = solutions.args;
    }
    for (const value of roots) rows.push(symbols.map((s) => s === pivot ? value : s));
  }
  return quadratic ? excludeFinitePoles([equation], symbols, rows) : undefined;
}

function isFiniteTuple(values: readonly Expr[]): boolean {
  return !values.some((value) => some(value, (term) => term instanceof Special));
}

/** Eliminate one unknown at a time using the finite branches of solveset. */
function substituteFinite(system: readonly Expr[], symbols: readonly Sym[]): Expr[][] {
  const solveRemaining = (equations: readonly Expr[], remaining: readonly Sym[], values: readonly Expr[]): Expr[][] => {
    const pending = equations.filter((e) => !e.equals(S.Zero));
    if (!pending.length) return [[...values]];
    const withUnknowns = pending.map((e) => ({ e, vars: remaining.filter((s) => e.has(s)) }));
    if (withUnknowns.some(({ vars }) => !vars.length)) return [];
    withUnknowns.sort((a, b) => a.vars.length - b.vars.length);
    for (const { e, vars } of withUnknowns) {
      for (const symbol of vars) {
        const complex = solveset(e, symbol, Complexes);
        if (complex === EmptySet) return [];
        if (!(complex instanceof FiniteSet)) continue;
        const real = solveset(e, symbol, Reals);
        const candidates = new Map([...complex.args, ...(real instanceof FiniteSet ? real.args : [])].map((r) => [r.key, r]));
        return [...candidates.values()].flatMap((root) => {
          const replacement = [[symbol, root]] as const;
          const next = pending.filter((f) => f !== e).map((f) => cancel(xreplace(f, replacement)));
          return solveRemaining(next, remaining.filter((s) => !s.equals(symbol)), values.map((v) => xreplace(v, replacement)));
        });
      }
    }
    throw new NotImplementedError('nonlinsolve: nonlinear substitution has an unresolved solution set');
  };
  return excludeFinitePoles(system, symbols, solveRemaining(system, symbols, symbols));
}

function excludeFinitePoles(system: readonly Expr[], symbols: readonly Sym[], solutions: readonly Expr[][]): Expr[][] {
  const exclusions = system.flatMap((e) => [...denoms(e, ...symbols)]);
  const withExclusions = solutions.filter(isFiniteTuple).map((values) => {
    const mapping = symbols.map((s, i): [Expr, Expr] => [s, at(values, i)]);
    const forbidden = [...exclusions, ...values.flatMap((v) => [...denoms(v, ...symbols)])].map((d) => cancel(xreplace(d, mapping)));
    return { values, forbidden };
  });
  const admissible = withExclusions.filter(({ forbidden }) => !forbidden.some((d) => d.equals(S.Zero)));
  const accepted = new Map<string, Expr[]>();
  for (const { values, forbidden } of admissible) {
    const row = values.map((v) => {
      if (!(v instanceof Sym) || !symbols.some((s) => s.equals(v))) return v;
      const excluded = forbidden.filter((d) => d.has(v) && symbols.every((s) => s.equals(v) || !d.has(s))).map((d) => solveset(d, v));
      return excluded.some((set) => set !== EmptySet) ? complement(FiniteSet.of(v), union(...excluded)) : v;
    });
    accepted.set(JSON.stringify(row.map((v) => v.key)), row);
  }
  return [...accepted.values()];
}

/**
 * Extend known assignments by solving the remaining system.
 *
 * @param system - The target system of equations.
 * @param symbols - The variable(s) for which the system is solved.
 * @param result - If No symbol values is known then empty list otherwise symbol as keys and corresponding value in dict.
 * @param _knownSymbols - Values are known for these variable(s).
 * @param exclude - Mostly denominator expression(s) of the equations of the system.
 * @param allSymbols - The unknowns of the equation system.
 * @returns The assignments extended to all requested unknowns.
 * @throws RangeError when an unknown is not a symbol.
 * @see SymPy `sympy.solvers.solveset.substitution`
 * @example
 * ```ts
 * import { ex, substitution, symbols } from '@symjs/symjs';
 *
 * const [x, y] = symbols('x y');
 * substitution([ex`x - y`, ex`y - 1`], [x, y]); // => [[1, 1]]
 * ```
 */
export function substitution(
  system: readonly ExprLike[],
  symbols: readonly Expr[],
  result: readonly ReadonlyMap<Sym, ExprLike>[] = [new Map()],
  _knownSymbols: readonly Sym[] = [],
  exclude: readonly ExprLike[] = [],
  allSymbols?: readonly Sym[],
): Expr[][] {
  if (!symbols.every(v => v instanceof Sym)) throw new RangeError('substitution: unknowns must be symbols');
  if (system.length && !symbols.length && !result.some((known) => known.size)) throw new RangeError('substitution: at least one unknown is required');
  const out: Expr[][] = [];
  for (const known of result) {
    const entries = [...known].map(([k, v]): [Expr, Expr] => [k, sympify(v)]);
    const pending = system.map((e) => expand(subs(asEquation(e), entries))).filter((e) => !e.equals(S.Zero));
    const free = symbols.filter((v) => !entries.some(([k]) => k.equals(v)));
    if (system.length === 0) continue;
    const solutions = pending.length ? free.length ? nonlinsolve(pending, free) : [] : [free];
    for (const solution of solutions) {
      const assignments: [Expr, Expr][] = [...entries, ...free.map((v, i): [Expr, Expr] => [v, at(solution, i)])];
      if (exclude.some((e) => expand(subs(sympify(e), assignments)).equals(S.Zero))) continue;
      out.push((allSymbols ?? symbols).map((v) => {
        const value = assignments.find(([k]) => k.equals(v))?.[1] ?? v;
        const poles = system.flatMap((equation) => [...denoms(asEquation(equation), v)])
          .filter((d) => d.freeSymbols().size === 1 && d.has(v));
        return poles.length ? complement(FiniteSet.of(value), union(...poles.map((d) => solveset(d, v)))) : value;
      }));
    }
  }
  return out;
}
