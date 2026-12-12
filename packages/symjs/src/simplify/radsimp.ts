// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file radsimp (rationalize denominators) and collect (group terms by powers).
 */

import type { Expr, ExprLike } from '../core/nodes';
import { Add, Constant, Derivative, Float, Fn, impl, Mul, Order, Pow, Rational, S, UndefFn, Wild } from '../core/nodes';
import { add, asBaseExp, mul, pow, sympify } from '../core/ops';
import { ExprMap } from '../core/exprmap';
import { isNegative, isReal } from '../core/assumptions';
import { mapBottomUp, rebuild } from '../core/traverse';
import { at, defined, first } from '../core/guard';
import { abs } from '../functions/elementary/elementary';
import { asContentPrimitive } from '../core/methods';
import { ordered } from '../core/match';
import { collectConst } from './exprtools';
import { globalParameters } from '../core/parameters';

// radsimp is the port of SymPy's algorithm in sqrtdenest.ts (they call each other)
export { radsimp } from './sqrtdenest';

const isAbs = (e: Expr): e is Fn => e instanceof Fn && e.name === 'abs';

/**
 * The arguments of several Abs factors of a product (or of one Abs with a
 * negative real power) collected under a single Abs, which stays unevaluated when evaluating it
 * would split it again: Abs(x + 1)/Abs(x**2 - 1) -> Abs((x + 1)/(x**2 - 1)).
 *
 * @param e - The input expression.
 * @returns The product with compatible absolute values combined.
 * @see SymPy `sympy.simplify.radsimp.collect_abs`
 * @example
 * ```ts
 * import { collectAbs, ex } from '@symjs/symjs';
 *
 * collectAbs(ex`1/Abs(x)`); // => Abs(1/x)
 * collectAbs(ex`Abs(x + 1)/Abs(x**2 - 1)`); // => Abs((x + 1)/(x**2 - 1))
 * ```
 */
export function collectAbs(e: Expr): Expr {
  const collect1 = (m: Expr, factors: readonly Expr[], nc: readonly Expr[] = []): Expr => {
    const a: Expr[] = [];
    const o: Expr[] = [];
    for (const f of factors) {
      if (isAbs(f)) a.push(first(f.args));
      else if (f instanceof Pow && isAbs(f.base) && isReal(f.exp) === true) a.push(pow(first(f.base.args), f.exp));
      else o.push(f);
    }
    if (a.length < 2 && !a.some((i) => i instanceof Pow && isNegative(i.exp) === true)) return m;
    const absarg = mul(...a);
    // (SymPy also returns an Abs that evaluates away; Abs splits the products of Abs arguments again)
    const A = abs(absarg);
    return mul(isAbs(A) ? A : new Fn('abs', [absarg]), ...o, ...nc);
  };
  // the products first, then the powers (as SymPy's two replace calls)
  const muls = mapBottomUp(e, (m) =>
    m instanceof Mul ? collect1(m, m.args.filter((f) => f.isCommutative), m.args.filter((f) => !f.isCommutative)) : m,
  );
  return mapBottomUp(muls, (m) => (m instanceof Pow ? collect1(m, [m]) : m));
}

/**
 * Collect numeric square-root factors, including I; optionally return the terms and radical count.
 *
 * @remarks
 * For `collect_sqrt(a + b, evaluate=False)`, SymPy displays `((a + b,), 0)`.
 * @param expr - The input expression.
 * @param opts - `evaluate: false` requests the terms and the count containing radicals.
 * @returns The collected expression, or a list of terms and a radical count.
 * @see SymPy `sympy.simplify.radsimp.collect_sqrt`
 * @example
 * ```ts
 * import { collectSqrt, ex } from '@symjs/symjs';
 *
 * collectSqrt(ex`sqrt(2)*a + sqrt(2)*b`); // => sqrt(2)*(a + b)
 * collectSqrt(ex`a + b`, { evaluate: false }); // => [[a + b], 0]
 * ```
 */
export function collectSqrt(expr: ExprLike, opts: { evaluate: false }): [Expr[], number];
export function collectSqrt(expr: ExprLike, opts?: { evaluate?: true }): Expr;
export function collectSqrt(expr: ExprLike, opts: { evaluate?: boolean } = {}): Expr | [Expr[], number] {
  const [coefficient, e] = asContentPrimitive(sympify(expr));
  const terms = (x: Expr): readonly Expr[] => x instanceof Add ? x.args : [x];
  const factors = (x: Expr): readonly Expr[] => x instanceof Mul ? x.args : [x];
  const radical = (x: Expr): boolean => x.key === S.I.key || (x instanceof Pow && x.exp instanceof Rational && x.exp.q === 2n);
  const radicals = new Map<string, Expr>();
  for (const t of terms(e)) for (const f of factors(t)) if (radical(f) && f.freeSymbols().size === 0) radicals.set(f.key, f);
  const result = collectConst(e, [...radicals.values()], { numbers: false });
  if (opts.evaluate ?? globalParameters.evaluate) return mul(coefficient, result);
  const args = ordered(terms(result));
  const count = args.filter((t) => factors(t).some(radical)).length;
  const scaled = args.map((t) => mul(coefficient, t));
  return [count === 0 && result.key === e.key ? [add(...scaled)] : scaled, count];
}

/** Power of pattern p in term factor f: f = p**k with rational k, or undefined. */
function powerOf(f: Expr, p: Expr, exact: boolean): Rational | undefined {
  if (f.key === p.key) return S.One;
  if (exact) return undefined;
  const [fb, fe] = asBaseExp(f);
  const [pb, pe] = asBaseExp(p);
  if (fb.key !== pb.key) return undefined;
  const r = mul(fe, pow(pe, -1));
  if (!(r instanceof Rational)) return undefined;
  if (r.isInteger) return r;
  // exp(x) is not a power of exp(2*x) (SymPy collect parses exp(c*u) as exp(u)**c)
  if (fb instanceof Constant && fb.name === 'E') return undefined;
  // SymPy collect substitutes a dummy for the pattern, which replaces f only when
  // p**r evaluates to f (x is not (x**2)**(1/2) unless x is positive)
  return pow(p, r).key === f.key ? r : undefined;
}

/** Split term = (pattern**k) * rest; returns [k, rest] or undefined. */
/** Does factor f stand for the pattern p as a derivative of the same function? */
function derivativeOf(f: Expr, p: Expr): boolean {
  if (!(f instanceof Derivative)) return false;
  const base = p instanceof Derivative ? p.expr : p;
  // (only an applied undefined function has kind 'Undef')
  return f.expr.key === base.key && base instanceof UndefFn;
}

/** [matched part (a power of p or a derivative of it), remaining coefficient]. */
const hasWild = (e: Expr): boolean => e instanceof Wild || e.args.some(hasWild);

function extractPattern(term: Expr, p: Expr, exact: boolean): [Expr, Expr] | undefined {
  const factors = term instanceof Mul ? [...term.args] : [term];
  if (hasWild(p) && impl.match) {
    // a pattern with Wild symbols: the factor matching it is the key (SymPy collect(..., w**y))
    for (const [i, f] of factors.entries()) {
      if (p instanceof Pow && !(f instanceof Pow)) continue;
      if (impl.match(f, p) !== undefined) return [f, mul(...factors.filter((_, j) => j !== i))];
    }
    return undefined;
  }
  if (p instanceof Mul) {
    // SymPy collects by a product through subs(pattern, Dummy): the term must contain
    // pattern**k for an integer k (x**2*y = (x*y)*x); numbers in the pattern match
    // anything (collect(x*y - x/8, -x) = x*(y - 1/8))
    const qs = p.args.filter((q) => !(q instanceof Rational));
    const remaining = [...factors];
    const ratios: bigint[] = [];
    const used: number[] = [];
    for (const q of qs) {
      const i = remaining.findIndex((f, j) => !used.includes(j) && powerOf(f, q, false)?.isInteger === true);
      if (i < 0) return undefined;
      used.push(i);
      ratios.push(defined(powerOf(at(remaining, i), q, false), 'power of the pattern factor').p);
    }
    const pos = ratios.every((r) => r > 0n);
    if (!pos && !ratios.every((r) => r < 0n)) return undefined;
    const k = ratios.reduce((m, r) => (pos ? (r < m ? r : m) : r > m ? r : m));
    if (exact && k !== 1n) return undefined;
    const key = pow(mul(...qs), Rational.of(k));
    return [key, mul(term, pow(key, -1))];
  }
  for (const [i, f] of factors.entries()) {
    // as in SymPy, the key is the matched factor itself (x for the pattern x**2, not sqrt(x**2))
    if (!exact && f instanceof Pow && p instanceof Pow && f.base.key === p.base.key) {
      const multiple = mul(f.exp, pow(p.exp, -1));
      if (multiple instanceof Float && Number.isInteger(multiple.value)) return [pow(p, multiple), mul(...factors.filter((_, j) => j !== i))];
    }
    if (powerOf(f, p, exact) !== undefined) return [f, mul(...factors.filter((_, j) => j !== i))];
    const b = f instanceof Pow ? f.base : f;
    if (!exact && derivativeOf(b, p)) return [f, mul(...factors.filter((_, j) => j !== i))];
  }
  return undefined;
}

/** Array.isArray does not narrow a readonly array union. */
const isExprList = (v: readonly Expr[] | Expr): v is readonly Expr[] => Array.isArray(v);

/** Options of {@link collect}. */
export interface CollectOptions {
  exact?: boolean | null;
  func?: (c: Expr) => Expr;
  distributeOrderTerm?: boolean;
}

/**
 * Collects the additive terms of an expression by powers of the given patterns.
 * With several patterns, the terms free of the first pattern are collected by
 * the next. With `evaluate: false` the result is a `Map` from each power to its
 * coefficient.
 *
 * @param ex - The expression.
 * @param syms - The pattern or patterns: symbols, powers, function applications
 *   or products of them.
 * @param opts - `evaluate: false` returns the coefficients; `exact` matches the
 *   patterns exactly; `func` is applied to each coefficient.
 * @returns The collected expression, or the coefficients.
 * @see SymPy `sympy.simplify.radsimp.collect`
 * @example
 * ```ts
 * import { collect, ex, symbols } from '@symjs/symjs';
 *
 * const [x, y] = symbols('x y');
 * collect(ex`a*x**2 + b*x**2 + a*x - b*x + c`, x); // => c + x**2*(a + b) + x*(a - b)
 * collect(ex`a*x**2 + b*x**2 + a*x - b*x + c`, x, { evaluate: false }).get(x); // => a - b
 * collect(ex`x**2 + y*x**2 + x*y + y + a*y`, [x, y]); // => x**2*(y + 1) + x*y + y*(a + 1)
 * collect(ex`a*sin(2*x) + b*sin(2*x)`, ex`sin(2*x)`); // => (a + b)*sin(2*x)
 * ```
 */
export function collect(ex: ExprLike, syms: readonly Expr[] | Expr, opts: CollectOptions & { evaluate: false }): Map<Expr, Expr>;
export function collect(ex: ExprLike, syms: readonly Expr[] | Expr, opts?: CollectOptions & { evaluate?: true }): Expr;
export function collect(ex: ExprLike, syms: readonly Expr[] | Expr, opts: CollectOptions & { evaluate?: boolean } = {}): Expr | Map<Expr, Expr> {
  const e = sympify(ex);
  const list = isExprList(syms) ? syms : [syms];
  const terms = e instanceof Add ? e.args : [e];
  const order = opts.distributeOrderTerm !== false && e instanceof Add
    ? terms.find((t) => t instanceof Order && !list.some((p) => t.has(p))) : undefined;
  const groups = new ExprMap<Expr[]>();
  for (const term of terms) {
    if (term === order) continue;
    let key: Expr = S.One;
    let coefficient = term;
    if (opts.exact === null) {
      const factors = term instanceof Mul ? term.args : [term];
      const dependent = factors.filter((f) => list.some((p) => f.has(p)));
      key = mul(...dependent);
      coefficient = mul(...factors.filter((f) => !dependent.includes(f)));
    } else {
      for (const pattern of list) {
        const match = extractPattern(term, pattern, opts.exact === true);
        if (match) {
          if (!pattern.isCommutative) throw new TypeError('Cannot collect a noncommutative symbol');
          [key, coefficient] = match;
          break;
        }
      }
    }
    const group = groups.get(key);
    if (group) group.push(coefficient);
    else groups.set(key, [coefficient]);
  }
  const result = new ExprMap<Expr>();
  for (const [key, values] of groups) {
    const c = add(...values, order ?? S.Zero);
    result.set(key, opts.func ? opts.func(c) : c);
  }
  return opts.evaluate === false ? result : add(...[...result].map(([k, c]) => mul(k, c)));
}

impl.collect = (e, syms) => collect(e, syms);

/**
 * Collect recursively, innermost sums first.
 *
 * @param ex - The expression to transform.
 * @param vars - The vars.
 * @returns The recursively collected expression.
 * @see SymPy `sympy.simplify.radsimp.rcollect`
 * @example
 * ```ts
 * import { ex, rcollect } from '@symjs/symjs';
 *
 * rcollect(ex`(x**2*y + x*y + x + y)/(x + y)`, ex`y`); // => (x + y*(x**2 + x + 1))/(x + y)
 * ```
 */
export function rcollect(ex: ExprLike, ...vars: Expr[]): Expr {
  const go = (e: Expr): Expr => {
    if (e.isAtom || !vars.some((v) => e.has(v))) return e;
    const r = rebuild(e, e.args.map(go));
    return r instanceof Add ? collect(r, vars) : r;
  };
  return go(sympify(ex));
}
