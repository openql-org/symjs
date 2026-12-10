// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file The domain of continuity and the range of a real function and the
 * least common multiple of periods (SymPy sympy.calculus.util:
 * continuous_domain, function_range, lcim, maximum, minimum). Their other functions are in
 * solvers/inequalities.ts.
 */

import type { Expr, ExprLike } from '../core/nodes';
import { Add, Fn, Pow, Rational, S, Special, Sym } from '../core/nodes';
import { add, mul, splitCoeff, sympify } from '../core/ops';
import { at, expectType } from '../core/guard';
import { isNegative } from '../core/assumptions';
import { gcd as igcd, lcm as ilcm } from '../core/numbers';
import type { NoMatchResult } from '../core/truth';
import { NoMatch } from '../core/truth';
import { Ge, Gt, Le, Lt } from '../core/logic';
import { fraction } from '../simplify/rational';
import { expand } from '../simplify/expand';
import { diff } from '../calculus/diff';
import { subs } from '../core/traverse';
import { SetExpr, Range, ConditionSet, contains, Integers, EmptySet, FiniteSet, Interval, Reals, SetOp, complement, finiteSet, inf, intersection, interval, isSubset, sup, union } from '../sets/sets';
import { limit } from '../series/limits';
import { factor, lcmList } from '../polys/sympoly';
import { Q, ask } from '../core/refine';
import { NotImplementedError } from '../core/errors';
import { extremeValues, extremum, periodicity, singularities, solveUnivariateInequality, solveset } from './inequalities';

/** The function nodes in e (SymPy atoms(Function)). */
function fnAtoms(e: Expr, out: Map<string, Fn> = new Map()): Fn[] {
  if (e instanceof Fn) out.set(e.key, e);
  e.args.forEach((a) => fnAtoms(a, out));
  return [...out.values()];
}
/** The powers in e (SymPy atoms(Pow)). */
function powAtoms(e: Expr, out: Map<string, Pow> = new Map()): Pow[] {
  if (e instanceof Pow) out.set(e.key, e);
  e.args.forEach((a) => powAtoms(a, out));
  return [...out.values()];
}

const IMPLEMENTED = new Set(['exp', 'log', 'abs', 'Abs', 'frac', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'acot', 'asec', 'acsc', 'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch', 'asinh', 'acosh', 'atanh', 'acoth', 'asech', 'acsch']);
type Cond = (u: Expr) => Expr;
const CONSTRAINTS: Readonly<Record<string, readonly Cond[]>> = {
  log: [(u) => Gt(u, 0)],
  asin: [(u) => Ge(u, -1), (u) => Le(u, 1)],
  acos: [(u) => Ge(u, -1), (u) => Le(u, 1)],
  acosh: [(u) => Ge(u, 1)],
  atanh: [(u) => Gt(u, -1), (u) => Lt(u, 1)],
  asech: [(u) => Gt(u, 0), (u) => Le(u, 1)],
};
const CONSTRAINTS_UNION: Readonly<Record<string, readonly Cond[]>> = {
  asec: [(u) => Le(u, -1), (u) => Ge(u, 1)],
  acsc: [(u) => Le(u, -1), (u) => Ge(u, 1)],
  acoth: [(u) => Lt(u, -1), (u) => Gt(u, 1)],
};

const solveIneq = (r: Expr, x: Sym): SetExpr => expectType(solveUnivariateInequality(r, x, { relational: false }), (v): v is SetExpr => v instanceof SetExpr, 'set');

/**
 * The part of the real domain where f is
 * continuous (powers, exp, log, Abs, frac and the trigonometric and
 * hyperbolic functions and their inverses).
 *
 * @param fIn - The function or expression to analyze.
 * @param symbol - The independent variable.
 * @param domain - The domain over which the continuity of the symbol has to be checked.
 * @returns The subset of the domain where the function is continuous.
 * @throws NotImplementedError when the domain is not contained in the real line.
 * @see SymPy `sympy.calculus.util.continuous_domain`
 * @example
 * ```ts
 * import { Interval, continuousDomain, ex, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * continuousDomain(ex`tan(x)`, x, Interval.of(0, ex`pi`)); // => Union(Interval.Ropen(0, pi/2), Interval.Lopen(pi/2, pi))
 * ```
 */
export function continuousDomain(fIn: ExprLike, symbol: Sym, domain: SetExpr): SetExpr {
  const f = sympify(fIn);
  if (isSubset(domain, Reals) !== true) throw new NotImplementedError('Domain must be a subset of S.Reals.');
  const fns = fnAtoms(f).filter((g) => g.has(symbol));
  if (fns.some((g) => !IMPLEMENTED.has(g.name))) throw new NotImplementedError('Unable to determine the domain of the given function.');
  let dom = domain;
  for (const p of powAtoms(f)) {
    // exp(x) is the power E**x; an odd root (or an integer power) is defined everywhere
    if (p.base === S.E) continue;
    const den = fraction(p.exp)[1];
    if (p.exp instanceof Rational && !(den instanceof Rational && den.p % 2n === 0n)) continue;
    dom = intersection(solveIneq(Ge(p.base, 0), symbol), dom);
    // a zero of the base where the exponent is negative is a pole, 0**(-1)
    if (!(p.exp instanceof Rational) && p.exp.has(symbol)) {
      const zeros = solveset(p.base, symbol, Reals);
      if (zeros instanceof FiniteSet) {
        const poles = zeros.args.filter((z) => isNegative(subs(p.exp, [[symbol, z]])) === true);
        if (poles.length) dom = complement(dom, finiteSet(...poles));
      }
    }
  }
  for (const g of fnAtoms(f)) {
    const u = at(g.args, 0);
    const cs = CONSTRAINTS[g.name];
    const cu = CONSTRAINTS_UNION[g.name];
    if (cs) for (const c of cs) dom = intersection(solveIneq(c(u), symbol), dom);
    else if (cu) dom = intersection(union(...cu.map((c) => solveIneq(c(u), symbol))), dom);
    else if (g.name === 'frac' && u.equals(symbol)) dom = complement(dom, Integers);
    else if (g.name === 'frac' && u.has(symbol)) {
      const levels = intersection(functionRange(u, symbol, domain), Integers);
      const jumps = levels === EmptySet ? EmptySet
        : (levels instanceof Range || levels instanceof FiniteSet) && levels.isFiniteSet === true
          ? union(...Array.from(levels, (n) => solveset(add(u, n.neg()), symbol, domain)))
          : new ConditionSet(symbol, contains(Integers, u), dom);
      dom = complement(dom, jumps);
    } else if (g.name === 'acot') dom = complement(dom, solveset(u, symbol, Reals));
  }
  return complement(dom, singularities(f, symbol, domain));
}

/** The intervals and points of a set (a Union of them, or one). */
function pieces(s: SetExpr): SetExpr[] {
  if (s instanceof SetOp && s.op === 'Union') return [...s.args];
  if (s instanceof Interval || s instanceof FiniteSet || s === Reals) return [s];
  throw new NotImplementedError('Unable to find range for the given domain.');
}

/**
 * The range of the real function f of symbol on the
 * domain, from its values at the ends of the intervals of continuity and at
 * the critical points.
 *
 * @param fIn - The function or expression to analyze.
 * @param symbol - The independent variable.
 * @param domainIn - The domain under which the range of the function has to be found.
 * @returns The values attained by the function on the domain.
 * @see SymPy `sympy.calculus.util.function_range`
 * @example
 * ```ts
 * import { Interval, ex, functionRange, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * functionRange(ex`sqrt(x)`, x, Interval.of(-5, 9)); // => Interval(0, 3)
 * ```
 */
export function functionRange(fIn: ExprLike, symbol: Sym, domainIn: SetExpr): SetExpr {
  const f = sympify(fIn);
  if (domainIn === EmptySet) return EmptySet;
  if (domainIn === Reals && f instanceof Add) {
    const constants = f.args.filter((term): term is Rational => term instanceof Rational);
    const waves = f.args.filter((term) => !(term instanceof Rational));
    if (waves.length > 1 && waves.every((term) => {
      const [weight, square] = splitCoeff(term);
      if (!(weight instanceof Rational && weight.isPositive && square instanceof Pow && square.exp.equals(Rational.of(2)) &&
          square.base instanceof Fn && square.base.name === 'tan' && square.base.args.length === 1)) return false;
      const [slope, variable] = splitCoeff(at(square.base.args, 0));
      return slope instanceof Rational && !slope.isZero && variable.equals(symbol);
    })) {
      // All squares vanish at zero. The sum tends to infinity at the first positive pole.
      return interval(add(...constants), S.Infinity);
    }
  }
  const period = periodicity(f, symbol);
  if (period?.equals(S.Zero) === true) return finiteSet(expand(f));
  let domain = domainIn;
  // a periodic function takes its values on one period
  if (period !== undefined) {
    const parts = domain instanceof SetOp && domain.op === 'Union' ? domain.args : [domain];
    if (parts.some((d) => d === Reals || (d instanceof Interval && (inf(d) instanceof Special || sup(d) instanceof Special)))) domain = interval(0, period);
  }
  let range: SetExpr = EmptySet;
  for (const piece of pieces(domain).flatMap((part) => pieces(continuousDomain(f, symbol, part)))) {
    if (piece instanceof FiniteSet) {
      for (const p of piece.args) range = union(range, finiteSet(subs(f, [[symbol, p]])));
      continue;
    }
    // (the reals are the open interval from -oo to oo)
    const [lo0, hi0, lopen, ropen] = piece instanceof Interval ? [piece.start, piece.end, piece.leftOpen, piece.rightOpen] : [S.NegativeInfinity, S.Infinity, true, true];
    const vals: Expr[] = [];
    const critical: Expr[] = [];
    for (const [open, point, dir] of [[lopen, lo0, '+'], [ropen, hi0, '-']] as const) {
      if (open) {
        const v = limit(f, symbol, point, dir);
        critical.push(v);
        vals.push(v);
      } else vals.push(subs(f, [[symbol, point]]));
    }
    const cps = solveset(diff(f, symbol), symbol, piece);
    if (!(cps instanceof FiniteSet) && cps !== EmptySet) throw new NotImplementedError(`Unable to find critical points for ${f.toString()}`);
    if (cps instanceof FiniteSet) for (const c of cps.args) vals.push(subs(f, [[symbol, c]]));
    const all = finiteSet(...vals);
    const lo = inf(all);
    const hi = sup(all);
    const crit = finiteSet(...critical);
    const leftOpen = critical.length > 0 && inf(crit).equals(lo);
    const rightOpen = critical.length > 0 && sup(crit).equals(hi);
    range = union(range, interval(lo, hi, leftOpen, rightOpen));
  }
  return range;
}

/**
 * Finds the least common integer multiple of the supplied real numbers when one exists.
 *
 * @param numbersIn - Numbers (rational and/or irrational) for which lcim is to be found.
 * @returns The least common integer multiple of the supplied real numbers when one exists.
 * @see SymPy `sympy.calculus.util.lcim`
 * @example
 * ```ts
 * import { ex, lcim } from '@symjs/symjs';
 * lcim([ex`1/2`, ex`3/4`, ex`5/6`]); // => 15/2
 * ```
 */
export function lcim(numbersIn: readonly ExprLike[]): Expr | NoMatchResult {
  const numbers = numbersIn.map(sympify);
  if (numbers.every((n) => ask(Q.irrational(n)) === true)) {
    const fs = numbers.map((n) => splitCoeff(factor(n)));
    const term = at(fs, 0)[1];
    if (fs.every(([, t]) => t.equals(term))) return mul(lcmList(fs.map(([c]) => c)), term);
    return NoMatch;
  }
  // the lcm of rationals: the lcm of the numerators over the gcd of the denominators
  if (numbers.every((n): n is Rational => n instanceof Rational)) return Rational.of(numbers.reduce((l, n) => ilcm(l, n.p), 1n), numbers.reduce((g, n) => igcd(g, n.q), 0n));
  return NoMatch;
}

/**
 * The supremum (sign 1) or infimum (sign -1) of the range of f on the domain (SymPy maximum and
 * minimum); a range with parameters, or one that cannot be found, falls back to the values at the
 * critical points and the ends of the domain, kept in Max / Min when they do not compare.
 */
function rangeExtreme(f: Expr, x: Sym, domain: SetExpr, sign: 1 | -1): Expr {
  if (!(x instanceof Sym)) throw new RangeError('The variable must be a symbol');
  if (domain === EmptySet) throw new RangeError('Cannot find extrema on an empty domain');
  if (f.freeSymbols().size <= 1) {
    try {
      const range = functionRange(f, x, domain);
      return sign === 1 ? sup(range) : inf(range);
    } catch (err) {
      if (!(err instanceof NotImplementedError)) throw err;
    }
  }
  return extremum(extremeValues(f, x, domain), sign);
}

/**
 * Returns the maximum value of a function in the given domain.
 *
 * @param fIn - The function or expression to analyze.
 * @param x - The independent variable.
 * @param domain - The domain over which the maximum have to be checked.
 * @returns The extremal function value on the domain.
 * @see SymPy `sympy.calculus.util.maximum`
 * @example
 * ```ts
 * import { ex, maximum, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * maximum(ex`sin(x)*cos(x)`, x); // => 1/2
 * ```
 */
export function maximum(fIn: ExprLike, x: Sym, domain: SetExpr = Reals): Expr {
  return rangeExtreme(sympify(fIn), x, domain, 1);
}
/**
 * Returns the minimum value of a function in the given domain.
 *
 * @param fIn - The function or expression to analyze.
 * @param x - The independent variable.
 * @param domain - The domain over which the minimum have to be checked.
 * @returns The extremal function value on the domain.
 * @see SymPy `sympy.calculus.util.minimum`
 * @example
 * ```ts
 * import { ex, minimum, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * minimum(ex`sin(x)*cos(x)`, x); // => -1/2
 * ```
 */
export function minimum(fIn: ExprLike, x: Sym, domain: SetExpr = Reals): Expr {
  return rangeExtreme(sympify(fIn), x, domain, -1);
}
