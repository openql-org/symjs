// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Generalized hypergeometric functions (SymPy hyper), Meijer G-functions
 * (meijerg), spherical Bessel functions (jn, yn) and the Kronecker delta.
 */

import { NotImplementedError } from '../../core/errors';
import { at, defined, first, pair } from '../../core/guard';
import type { Expr, ExprLike } from '../../core/nodes';
import { ExtensionExpr, Fn, Mul, Order, Rational, S, Special, Sym, asRational, registerFunctionHeads } from '../../core/nodes';
import { rebuild } from '../../core/traverse';
import { isIntegerQ, isNonZero, isPositive, isZero } from '../../core/assumptions';
import { compareKeys, sortKey } from '../../printing/sortkey';
import { Ge, Gt, Le, Lt, Ne, piecewise } from '../../core/logic';
import { and, or } from '../../core/boolalg';
import { nseries } from '../../core/methods';
import { add, mul, pow, sympify } from '../../core/ops';
import { fnPartials } from '../../calculus/diff';
import { abs, cos, evaluators, fn, re, sin } from '../elementary/elementary';
import { numericFns } from '../../numeric/evalf';
import { c as cx, cmul } from '../../numeric/complex';
import { besselj, bessely } from './bessel';
import { registerRewrite } from '../../simplify/rewrite';
import { unpolarify } from '../elementary/complexes';
import { derivative } from '../../core/undef';
import { Tuple } from '../../core/containers';
import { evalMp, fromMpc, mpFns } from '../../numeric/mpeval';
import * as F from '../../numeric/mpf';
import * as M from '../../numeric/mpfun';
import type { Mpc } from '../../numeric/mpfun';
import { chyp2f1 } from '../../numeric/mporthopoly';
import { HyperInfinity, hyper as mpHyper, hypercomb, type HyperTerm } from '../../numeric/mphyper';

const gcdBig = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcdBig(b, a % b));

const tuple = (print: (e: Expr) => string, xs: readonly Expr[]) => (xs.length === 1 ? `(${print(first(xs))},)` : `(${xs.map(print).join(', ')})`);

/**
 * Represents a generalized hypergeometric function with arguments stored as `[z, ...ap, ...bq]`, where
 * `ap` and `bq` are the upper and lower parameters.
 *
 * @see SymPy `sympy.functions.special.hyper.hyper`
 * @example
 * ```ts
 * import { Hyper, ex } from '@symjs/symjs';
 *
 * new Hyper([ex`z`, ex`1`], 1).ap; // => [1]
 * ```
 */
export class Hyper extends ExtensionExpr {
  /**
   * Creates a `Hyper`.
   *
   * @param args - The arguments in positional order.
   * @param p - The number of upper parameters in the flattened argument list.
   */
  constructor(
    args: readonly Expr[],
    /** The number of upper hypergeometric parameters. */
    readonly p: number,
  ) {
    super('hyper', args);
  }
  /**
   * Lists the parameters in the upper row of the function.
   *
   * @returns The upper parameter sequence.
   * @see SymPy `sympy.functions.special.hyper.hyper.ap`
   */
  get ap(): Expr[] {
    return this.args.slice(1, 1 + this.p);
  }
  /**
   * Lists the parameters in the lower row of the function.
   *
   * @returns The lower parameter sequence.
   * @see SymPy `sympy.functions.special.hyper.hyper.bq`
   */
  get bq(): Expr[] {
    return this.args.slice(1 + this.p);
  }
  /**
   * Identifies the argument of the function.
   *
   * @returns The argument of the generalized hypergeometric function.
   * @see SymPy `sympy.functions.special.hyper.hyper.argument`
   */
  get argument(): Expr {
    return first(this.args);
  }
  /**
   * Rebuilds the node with the supplied arguments.
   *
   * @param args - The replacement arguments, in node order.
   * @returns The expression rebuilt with the new arguments.
   */
  withArgs(args: readonly Expr[]): Expr {
    return new Hyper(args, this.p);
  }
  /**
   * Expands at zero with a remainder of the requested order, including when the expansion
   * variable is absent.
   * @param x - The expansion variable.
   * @param n - The truncation order.
   * @param logx - An optional symbol for the logarithm of the expansion variable.
   * @param cdir - The direction of approach.
   * @returns The truncated expansion with its order term.
   * @see SymPy `sympy.functions.special.hyper.hyper._eval_nseries`
   */
  evalNseries(x: Sym, n: number, logx?: Expr, cdir: ExprLike = 0): Expr {
    if (!Number.isInteger(n)) throw new TypeError('Series order must be an integer');
    if (!this.has(x)) {
      const remainder = new Order(n === 0 ? [S.One, x, S.Zero] : [pow(x, n)]);
      return add(this, remainder);
    }
    return nseries(this, x, 0, n, { logx, cdir });
  }
  /**
   * Determines the radius of convergence of the hypergeometric series, including infinite radius for a
   * terminating polynomial.
   *
   * @returns The radius of convergence of the defining series.
   * @see SymPy `sympy.functions.special.hyper.hyper.radius_of_convergence`
   */
  get radiusOfConvergence(): Expr {
    const npInt = (a: Expr): boolean => a instanceof Rational && a.isInteger && a.p <= 0n;
    if ([...this.ap, ...this.bq].some(npInt)) {
      const aints = this.ap.filter(npInt).map((a) => asRational(a));
      const bints = this.bq.filter(npInt).map((b) => asRational(b));
      if (aints.length < bints.length) return S.Zero;
      let popped = false;
      for (const b of bints) {
        let cancelled = false;
        while (aints.length) {
          const a = defined(aints.pop());
          if (a.p >= b.p) {
            cancelled = true;
            break;
          }
          popped = true;
        }
        if (!cancelled) return S.Zero;
      }
      // there are still nonpositive numerator parameters: a polynomial
      if (aints.length || popped) return S.Infinity;
    }
    if (this.ap.length === this.bq.length + 1) return S.One;
    return this.ap.length <= this.bq.length ? S.Infinity : S.Zero;
  }
  /**
   * Subtracts the sum of the lower parameters from the sum of the upper parameters.
   *
   * @returns The sum of upper parameters minus the sum of lower parameters.
   * @see SymPy `sympy.functions.special.hyper.hyper.eta`
   */
  get eta(): Expr {
    return add(...this.ap, mul(-1, add(...this.bq)));
  }
  /**
   * Determines when the hypergeometric series converges.
   *
   * @returns A condition on its argument.
   * @see SymPy `sympy.functions.special.hyper.hyper.convergence_statement`
   */
  get convergenceStatement(): Expr {
    const R = this.radiusOfConvergence;
    if (R === S.Zero) return S.false;
    if (R === S.Infinity) return S.true;
    // The special functions and their approximations, page 44
    const e = re(this.eta);
    const z = this.argument;
    const c1 = and(Lt(e, 0), Le(abs(z), 1));
    const c2 = and(Ge(e, 0), Lt(e, 1), Le(abs(z), 1), Ne(z, 1));
    const c3 = and(Ge(e, 1), Lt(abs(z), 1));
    // (Or itself makes a relation and its negation True)
    return or(c1, c2, c3);
  }
  /**
   * Formats the node using the expression printer for its arguments.
   *
   * @param print - The printer to use for child expressions.
   * @returns The formatted string.
   */
  override printStr(print: (e: Expr) => string): string {
    return `hyper(${tuple(print, this.ap)}, ${tuple(print, this.bq)}, ${print(this.argument)})`;
  }
  /**
   * Formats the node in LaTeX using the supplied child printer.
   *
   * @param print - The printer to use for child expressions.
   * @returns The formatted string.
   */
  override printLatex(print: (e: Expr) => string): string {
    const col = (xs: Expr[]) => (xs.length ? xs.map(print).join(', ') : '');
    return `{{}_{${this.ap.length}}F_{${this.bq.length}}\\left(\\begin{matrix} ${col(this.ap)} \\\\ ${col(this.bq)} \\end{matrix}\\middle| {${print(this.argument)}} \\right)}`;
  }
  /**
   * Differentiates the hypergeometric function by shifting its parameters and scaling by the ratio of
   * their products.
   *
   * @param x - The differentiation variable.
   * @param d - The callback for differentiating a subexpression.
   * @returns The specialized result, or `undefined` to use the default behavior.
   */
  override diffSelf(x: Expr, d: (e: Expr, x: Expr) => Expr): Expr | undefined {
    if ([...this.ap, ...this.bq].some((e) => e.has(x))) return derivative(this, [[x, 1]]);
    const dz = d(this.argument, x);
    const c = mul(mul(...this.ap), pow(mul(...this.bq), -1));
    return mul(c, hyper(this.ap.map((a) => add(a, 1)), this.bq.map((b) => add(b, 1)), this.argument), dz);
  }
  /**
   * Evaluates the hypergeometric function to the requested decimal precision when its parameters and
   * argument admit a numerical value.
   *
   * @param dps - The precision in decimal digits.
   * @returns The numerical approximation when available.
   */
  override numericValue(dps: number): Expr | undefined {
    if (this.freeSymbols().size > 0) return undefined;
    if (this.p === 2 && this.args.length === 4) return this.value2f1(dps);
    const prec = F.dpsToPrec(dps);
    const v = this.args.map((e) => evalMp(e, prec + 10));
    try {
      return fromMpc(mpHyper(v.slice(1, 1 + this.p), v.slice(1 + this.p), first(v), prec), prec);
    } catch (err) {
      // mpmath hyper(as, bs, 0.9)*inf at z = 1
      if (err instanceof HyperInfinity) return infinityTimes(err.value);
      return undefined;
    }
  }
  /**
   * 2F1(a, b; c; z) at dps digits (mpmath _hyp2f1): oo at a pole of the series (c a nonpositive
   * integer, the series not terminating first) and at z = 1 where the series diverges with a
   * real limit from below.
   */
  private value2f1(dps: number): Expr | undefined {
    const prec = F.dpsToPrec(dps);
    const v = this.args.map((e) => evalMp(e, prec + 10));
    const [z, a, b, c] = [at(v, 0), at(v, 1), at(v, 2), at(v, 3)];
    const terminates = [a, b].some((t) => mpNpInt(t) && (!mpNpInt(c) || F.cmp(c[0], t[0]) <= 0));
    if (mpNpInt(c) && !terminates) return S.Infinity;
    const one = F.isZero(z[1]) && F.cmp(z[0], F.ONE) === 0;
    if (one && !terminates && F.sign(M.csub(M.csub(c, a, prec), b, prec)[0]) <= 0) {
      // mpmath: hyp2f1(a, b, c, 1 - 2*eps)*inf
      const below = chyp2f1(a, b, c, [F.sub(F.ONE, { man: 1n, exp: BigInt(-prec) }), F.ZERO], prec);
      return F.isZero(below[1]) ? (F.sign(below[0]) > 0 ? S.Infinity : S.NegativeInfinity) : undefined;
    }
    return fromMpc(chyp2f1(a, b, c, z, prec), prec);
  }
}

/** The parameters in SymPy's canonical order (ordered). */
const orderedParams = (xs: readonly Expr[]): Expr[] => [...xs].sort((u, v) => compareKeys(sortKey(u), sortKey(v)));

/**
 * The parameters are sorted, and those common to ap
 * and bq cancel unless `evaluate` is false. The argument of a function that
 * is not branched at it loses its polar factors (SymPy hyper.eval).
 *
 * @param ap - The upper parameters.
 * @param bq - The lower parameters.
 * @param zIn - The argument of the function.
 * @param opts - Set `evaluate` to false to suppress automatic evaluation.
 * @returns The generalized hypergeometric function with the specified upper and lower parameters.
 * @see SymPy `sympy.functions.special.hyper.hyper`
 * @example
 * ```ts
 * import { ex, hyper } from '@symjs/symjs';
 *
 * hyper([1], [], ex`x`); // => hyper((1,), (), x)
 * hyper([ex`n`, ex`a`], [ex`n**2`], ex`x`); // => hyper((a, n), (n**2,), x)
 * ```
 */
export function hyper(ap: readonly ExprLike[], bq: readonly ExprLike[], zIn: ExprLike, opts: { evaluate?: boolean } = {}): Hyper {
  let as = ap.map((a) => unpolarify(sympify(a)));
  let bs = bq.map((b) => unpolarify(sympify(b)));
  if (opts.evaluate !== false) {
    // remove the parameters common to ap and bq (with multiplicity)
    const rest = [...bs];
    as = as.filter((a) => {
      const k = rest.findIndex((b) => b.key === a.key);
      if (k < 0) return true;
      rest.splice(k, 1);
      return false;
    });
    bs = rest;
  }
  const z = sympify(zIn);
  const evaluated = opts.evaluate !== false && (as.length <= bs.length || (as.length === bs.length + 1 && absAtMostOne(z))) ? unpolarify(z) : z;
  // unevaluated like SymPy, also at z = 0 (hyperexpand gives 1 there)
  return new Hyper([evaluated, ...orderedParams(as), ...orderedParams(bs)], as.length);
}

/** (Abs(z) <= 1) == True, decided numerically for a number. */
function absAtMostOne(z: Expr): boolean {
  if (z.freeSymbols().size > 0) return false;
  try {
    const v = z.toComplex();
    return Math.hypot(v.re, v.im) <= 1;
  } catch {
    return false;
  }
}

/** Gauss's theorem 2F1(a, b; c; 1) = gamma(c)*gamma(c - a - b)/(gamma(c - a)*gamma(c - b)) (SymPy hyper._eval_expand_func), else undefined. */
export function gaussAtOne(h: Hyper): Expr | undefined {
  if (!(h.ap.length === 2 && h.bq.length === 1 && h.argument instanceof Rational && h.argument.isOne)) return undefined;
  const [a, b] = pair(h.ap);
  const c = first(h.bq);
  const g = (e: Expr) => fn('gamma', [e]);
  return mul(g(c), g(add(c, mul(-1, a), mul(-1, b))), pow(mul(g(add(c, mul(-1, a))), g(add(c, mul(-1, b)))), -1));
}

/**
 * Represents a Meijer G-function with the argument `z` followed by the four parameter groups `an`,
 * `aother`, `bm` and `bother` in flattened order.
 *
 * @see SymPy `sympy.functions.special.hyper.meijerg`
 * @example
 * ```ts
 * import { MeijerG, ex } from '@symjs/symjs';
 *
 * new MeijerG([ex`z`, ex`1`], [1, 0, 0, 0]).isNumber; // => False
 * ```
 */
export class MeijerG extends ExtensionExpr {
  /**
   * Creates a `MeijerG`.
   *
   * @param args - The arguments in positional order.
   * @param sizes - The lengths of the parameter groups in argument order.
   */
  constructor(
    args: readonly Expr[],
    /** The lengths of the four parameter groups. */
    readonly sizes: readonly [number, number, number, number],
  ) {
    super('meijerg', args);
  }
  /**
   * Indicates whether the expression represents a number.
   *
   * @returns The numeric flag.
   * @see SymPy `sympy.functions.special.hyper.meijerg.is_number`
   */
  override get isNumber(): boolean { return this.args.every((a) => a.isNumber); }
  /**
   * Exposes the parameter groups and function argument to structural searches.
   *
   * @returns The searchable expressions.
   */
  override searchArgs(): readonly Expr[] {
    return [Tuple(Tuple(...this.an), Tuple(...this.aother)), Tuple(Tuple(...this.bm), Tuple(...this.bother)), this.argument];
  }
  private part(i: number): Expr[] {
    const start = 1 + this.sizes.slice(0, i).reduce((s, k) => s + k, 0);
    return this.args.slice(start, start + at(this.sizes, i));
  }
  /**
   * Rebuilds the node with the supplied arguments.
   *
   * @param args - The replacement arguments, in node order.
   * @returns The expression rebuilt with the new arguments.
   */
  withArgs(args: readonly Expr[]): Expr {
    return new MeijerG(args, this.sizes);
  }
  /**
   * Identifies the argument of the Meijer G-function.
   *
   * @returns The argument of the Meijer G function.
   * @see SymPy `sympy.functions.special.hyper.meijerg.argument`
   */
  get argument(): Expr {
    return first(this.args);
  }
  /**
   * Differentiates the Meijer G-function by shifting an upper or lower numerator parameter.
   *
   * @param x - The differentiation variable.
   * @param d - The callback for differentiating a subexpression.
   * @returns The derivative of the Meijer G-function with respect to the variable.
   */
  override diffSelf(x: Expr, d: (e: Expr, x: Expr) => Expr): Expr {
    const terms: Expr[] = [];
    const parts = [this.an, this.aother, this.bm, this.bother] as const;
    for (const [group, part] of parts.entries()) {
      for (const [index, a] of part.entries()) {
        const da = d(a, x);
        if (da.key === S.Zero.key) continue;
        const partial = this.parameterDerivative(group, index);
        if (partial === undefined) return derivative(this, [[x, 1]]);
        terms.push(mul(partial, da));
      }
    }
    const z = this.argument;
    const dz = d(z, x);
    if (dz.key === S.Zero.key) return add(...terms);
    if (this.an.length) {
      const [a, ...rest] = this.an, a0 = defined(a);
      terms.push(mul(dz, pow(z, -1), add(mul(add(a0, -1), this), meijerg([...rest, add(a0, -1)], this.aother, this.bm, this.bother, z))));
    } else if (this.bm.length) {
      const [b, ...rest] = this.bm, b0 = defined(b);
      terms.push(mul(dz, pow(z, -1), add(mul(b0, this), mul(-1, meijerg(this.an, this.aother, [...rest, add(b0, 1)], this.bother, z)))));
    }
    return add(...terms);
  }
  /** Differentiate the Mellin integrand after pairing gamma factors that differ by integers. */
  private parameterDerivative(group: number, index: number): Expr | undefined {
    const parts = [this.an, this.aother, this.bm, this.bother] as const;
    at(parts, group).splice(index, 1);
    const [an, ap, bm, bq] = parts;
    const z = this.argument;
    const terms = [mul(fn('log', [z]), this)];
    for (const [upper, lower, numerator] of [[an, bq, true], [bm, ap, false]] as const) {
      for (const u of upper) {
        const j = lower.findIndex((l) => {
          const difference = add(u, mul(-1, l));
          return difference instanceof Rational && difference.isInteger;
        });
        if (j < 0) return undefined;
        const [l] = lower.splice(j, 1);
        const v = defined(l);
        const difference = asRational(add(u, mul(-1, v)));
        const count = Number(difference.p);
        if (!Number.isSafeInteger(count)) return undefined;
        const start = count < 0 ? u : v;
        for (let k = 0; k < Math.abs(count); k++) {
          const b = add(start, k), a = add(b, 1);
          const correction = numerator ? meijerg([...this.an, a], this.aother, this.bm, [...this.bother, b], z)
            : meijerg(this.an, [...this.aother, a], [...this.bm, b], this.bother, z);
          terms.push(mul(-Math.sign(count), correction));
        }
      }
      if (lower.length) return undefined;
    }
    return add(...terms);
  }
  /**
   * Evaluates the node using its numeric implementation when applicable.
   *
   * @param dps - The precision in decimal digits.
   * @returns The specialized result, or `undefined` to use the default behavior.
   */
  override numericValue(dps: number): Expr | undefined {
    if (!this.isNumber) return undefined;
    const prec = F.dpsToPrec(dps), wp = prec + 10;
    const [n, r, m, s] = this.sizes;
    const p = n + r, q = m + s;
    // SymPy meijerg._eval_evalf: an argument c*exp_polar(I*b) on another sheet is the power
    // w**sheets of w = c**(1/sheets)*exp(I*b/sheets), sheets = ceiling(|b/pi|) + 1
    const factors = this.argument instanceof Mul ? this.argument.args : [this.argument];
    // a product combines its exp_polar factors into one
    const polar = factors.find((f) => f instanceof Fn && f.name === 'exp_polar');
    let z: Mpc;
    let sheets = 1;
    if (polar === undefined) z = evalMp(this.argument, wp);
    else {
      const coefficient = mul(...factors.filter((f) => f !== polar));
      const branch = evalMp(mul(first(polar.args), -1, S.I), wp)[0];
      sheets = Number(F.floor(F.div(F.abs(branch), M.mpPi(wp), wp))) + 2;
      z = M.cmul(M.cpow(evalMp(coefficient, wp), [F.fromRational(1n, BigInt(sheets), wp), F.ZERO], wp), M.cexp([F.ZERO, F.div(branch, F.fromInt(BigInt(sheets)), wp)], wp), wp);
    }
    const params = this.args.slice(1).map((e) => evalMp(e, wp));
    const invert = p > q || p === q && m + n === p && mpAbs(z) > 1;
    // Inversion interchanges the two residue expansions: G(z | a; b) = G(1/z | 1-b; 1-a).
    const value = invert
      ? mpMeijerResidues(params.slice(p).map((b) => M.csub(M.C1, b, wp)), params.slice(0, p).map((a) => M.csub(M.C1, a, wp)), M.cdiv(M.C1, z, wp), m, n, prec, sheets)
      : mpMeijerResidues(params.slice(0, p), params.slice(p), z, n, m, prec, sheets);
    return fromMpc(value, prec);
  }
  /**
   * Constructs the integrand of the Mellin–Barnes representation.
   *
   * @param s - The input value.
   * @returns The integrand expression.
   * @see SymPy `sympy.functions.special.hyper.meijerg.integrand`
   */
  integrand(s: ExprLike): Expr {
    const v = sympify(s);
    const g = (a: Expr) => fn('gamma', [a]);
    return mul(pow(this.argument, v), ...this.bm.map((b) => g(add(b, mul(-1, v)))), ...this.an.map((a) => g(add(1, mul(-1, a), v))),
      pow(mul(...this.bother.map((b) => g(add(1, mul(-1, b), v))), ...this.aother.map((a) => g(add(a, mul(-1, v))))), -1));
  }
  /**
   * Selects the first `n` entries of the upper parameter row.
   *
   * @returns The leading upper parameters.
   * @see SymPy `sympy.functions.special.hyper.meijerg.an`
   */
  get an(): Expr[] {
    return this.part(0);
  }
  /**
   * Selects the upper parameters after the first `n`.
   *
   * @returns The remaining upper parameters.
   * @see SymPy `sympy.functions.special.hyper.meijerg.aother`
   */
  get aother(): Expr[] {
    return this.part(1);
  }
  /**
   * Collects the two groups of upper parameters.
   *
   * @returns The resulting expressions in order.
   * @see SymPy `sympy.functions.special.hyper.meijerg.ap`
   */
  get ap(): Expr[] {
    return [...this.part(0), ...this.part(1)];
  }
  /**
   * Selects the first `m` entries of the lower parameter row.
   *
   * @returns The leading lower parameters.
   * @see SymPy `sympy.functions.special.hyper.meijerg.bm`
   */
  get bm(): Expr[] {
    return this.part(2);
  }
  /**
   * Selects the lower parameters after the first `m`.
   *
   * @returns The remaining lower parameters.
   * @see SymPy `sympy.functions.special.hyper.meijerg.bother`
   */
  get bother(): Expr[] {
    return this.part(3);
  }
  /**
   * Collects the two groups of lower parameters.
   *
   * @returns The resulting expressions in order.
   * @see SymPy `sympy.functions.special.hyper.meijerg.bq`
   */
  get bq(): Expr[] {
    return [...this.part(2), ...this.part(3)];
  }
  /**
   * Subtracts the sum of upper parameters from the sum of lower parameters.
   *
   * @returns The sum of lower parameters minus the sum of upper parameters.
   * @see SymPy `sympy.functions.special.hyper.meijerg.nu`
   */
  get nu(): Expr {
    return add(...this.bq, ...this.ap.map((a) => mul(-1, a)));
  }
  /**
   * Computes the excess of the two numerator group sizes over half the total parameter count.
   *
   * @returns The parameter combination `m + n - (p + q)/2`.
   * @see SymPy `sympy.functions.special.hyper.meijerg.delta`
   */
  get delta(): Expr {
    const [n, p, m, q] = this.sizes;
    return Rational.of(BigInt(2 * (m + n) - (n + p) - (m + q)), 2n);
  }
  /**
   * Finds the angular period of the Meijer G-function on the polar surface.
   *
   * @returns The period or positive infinity.
   * @see SymPy `sympy.functions.special.hyper.meijerg.get_period`
   */
  getPeriod(): Expr {
    const compute = (l: readonly Expr[]): bigint | undefined => {
      let lcm = 1n;
      for (const [i, b] of l.entries()) {
        if (!(b instanceof Rational)) return undefined;
        for (const c of l.slice(i + 1)) {
          const d = add(b, mul(-1, c));
          if (d instanceof Rational && d.isInteger) return undefined;
        }
        const g = gcdBig(lcm, b.q);
        lcm = (lcm / g) * b.q;
      }
      return lcm;
    };
    const beta = compute(this.bm);
    const alpha = compute(this.an);
    const [n, p, m, q] = this.sizes;
    const twoPi = (k: bigint | undefined): Expr => (k === undefined ? S.Infinity : mul(2, S.Pi, Rational.of(k)));
    if (n + p === m + q) return alpha === undefined || beta === undefined ? S.Infinity : twoPi((alpha / gcdBig(alpha, beta)) * beta);
    return n + p < m + q ? twoPi(beta) : twoPi(alpha);
  }
  /**
   * Formats the node using the expression printer for its arguments.
   *
   * @param print - The printer to use for child expressions.
   * @returns The formatted string.
   */
  override printStr(print: (e: Expr) => string): string {
    const t = (xs: Expr[]) => tuple(print, xs);
    return `meijerg((${t(this.part(0))}, ${t(this.part(1))}), (${t(this.part(2))}, ${t(this.part(3))}), ${print(first(this.args))})`;
  }
  protected override computeKey(): string {
    return `meijerg[${this.sizes.join(',')}](${this.args.map((a) => a.key).join(',')})`;
  }
}

/** Slater's residue expansion at zero, with hypercomb taking limits at coincident poles. */
function mpMeijerResidues(a: readonly Mpc[], b: readonly Mpc[], z: Mpc, n: number, m: number, prec: number, sheets = 1): Mpc {
  const p = a.length, q = b.length;
  const zr = sheets === 1 ? z : M.cpowInt(z, BigInt(sheets), prec + 20);
  const hz = (p - m - n) % 2 === 0 ? zr : M.cneg(zr);
  const scale = (bk: Mpc, wp: number): Mpc => (sheets === 1 ? bk : M.cmul(bk, [F.fromInt(BigInt(sheets)), F.ZERO], wp));
  return hypercomb((parameters, wp) => {
    const upper = parameters.slice(0, p), lower = parameters.slice(p);
    return lower.slice(0, m).map((bk, k): HyperTerm => {
      const nu = upper.map((aj) => M.cadd(M.C1, M.csub(bk, aj, wp), wp));
      const differences = lower.map((bj) => M.csub(bj, bk, wp));
      const de = differences.map((bj) => M.csub(M.C1, bj, wp));
      return [[z], [scale(bk, wp)], [...differences.slice(0, m).filter((_, j) => j !== k), ...nu.slice(0, n)],
        [...upper.slice(n).map((aj) => M.csub(aj, bk, wp)), ...de.slice(m)], nu, de.filter((_, j) => j !== k && j < q), hz];
    });
  }, [...a, ...b], prec);
}

/**
 * Constructs a Meijer G-function from its four parameter groups and argument.
 *
 * @param an - The first group of upper Meijer G parameters.
 * @param ap - The upper parameters.
 * @param bm - The first group of lower Meijer G parameters.
 * @param bq - The lower parameters.
 * @param z - The argument of the function.
 * @returns The Meijer G-function with the supplied parameter groups.
 * @throws RangeError when the parameters are infinite or the two numerator pole families overlap.
 * @see SymPy `sympy.functions.special.hyper.meijerg`
 * @example
 * ```ts
 * import { ex, meijerg } from '@symjs/symjs';
 *
 * meijerg([], [], [0], [], ex`z`); // => meijerg(((), ()), ((0,), ()), z)
 * ```
 */
export function meijerg(an: readonly ExprLike[], ap: readonly ExprLike[], bm: readonly ExprLike[], bq: readonly ExprLike[], z: ExprLike): Expr {
  const parts = [an, ap, bm, bq].map((xs) => xs.map((x) => unpolarify(sympify(x))));
  if (parts.flat().some((a) => a.has(S.Infinity) || a.has(S.NegativeInfinity) || a.has(S.ComplexInfinity))) throw new RangeError('G-function parameters must be finite');
  for (const a of at(parts, 0)) for (const b of at(parts, 2)) {
    const difference = add(a, mul(-1, b));
    if (difference instanceof Rational && difference.isInteger && difference.isPositive) throw new RangeError('G-function numerator poles must not overlap');
  }
  const sizes: [number, number, number, number] = [an.length, ap.length, bm.length, bq.length];
  return new MeijerG([sympify(z), ...parts.flatMap(orderedParams)], sizes);
}

// SymPy incomplete gamma derivatives with respect to the shape parameter.
for (const name of ['lowergamma', 'uppergamma'] as const) {
  const original = fnPartials[name];
  fnPartials[name] = (args, i) => {
    if (i !== 0) return defined(original)(args, i);
    const [a, z] = pair(args);
    const upper = add(mul(fn('uppergamma', [a, z]), fn('log', [z])), meijerg([], [1, 1], [0, 0, a], [], z));
    return name === 'uppergamma' ? upper : add(mul(fn('gamma', [a]), fn('polygamma', [0, a])), mul(-1, upper));
  };
}

// d/dnu expint(nu, z) (SymPy expint.fdiff(1))
const expintPartials = fnPartials['expint'];
fnPartials['expint'] = (args, i) => {
  if (i === 0) {
    const [nu, z] = pair(args);
    return mul(-1, pow(z, add(nu, -1)), meijerg([], [1, 1], [0, 0, add(1, mul(-1, nu))], [], z));
  }
  return defined(expintPartials, 'expint partial derivatives')(args, i);
};

// catalan(n) = hyper((-n, 1 - n), (2,), 1)
registerRewrite('catalan', 'hyper', (args) => {
  const n = first(args);
  return hyper([mul(-1, n), add(1, mul(-1, n))], [2], 1);
});

// ---- spherical Bessel functions --------------------------------------------------

/**
 * Evaluates the spherical Bessel function of the first kind.
 *
 * @param n - The spherical Bessel order.
 * @param z - The argument of the function.
 * @returns The spherical Bessel function value.
 * @see SymPy `sympy.functions.special.bessel.jn`
 * @example
 * ```ts
 * import { ex, jn } from '@symjs/symjs';
 *
 * jn(0, ex`z`); // => jn(0, z)
 * ```
 */
export function jn(n: ExprLike, z: ExprLike): Expr {
  if (arguments.length !== 2) throw new TypeError('jn requires two arguments');
  return fn('jn', [n, z]);
}
/**
 * Evaluates the spherical Bessel function of the second kind.
 *
 * @param n - The spherical Bessel order.
 * @param z - The argument of the function.
 * @returns The spherical Bessel function value.
 * @see SymPy `sympy.functions.special.bessel.yn`
 * @example
 * ```ts
 * import { ex, yn } from '@symjs/symjs';
 *
 * yn(0, ex`z`); // => yn(0, z)
 * ```
 */
export function yn(n: ExprLike, z: ExprLike): Expr {
  if (arguments.length !== 2) throw new TypeError('yn requires two arguments');
  return fn('yn', [n, z]);
}

/** SymPy jn.eval: the values at 0 and at +-oo. */
evaluators.jn = (n, z) => {
  if (z instanceof Rational && z.isZero) {
    if (n instanceof Rational && n.isZero) return S.One;
    if (isIntegerQ(n) === true) return isPositive(n) === true ? S.Zero : S.ComplexInfinity;
    return undefined;
  }
  if (z instanceof Special && (z.name === 'oo' || z.name === '-oo')) return S.Zero;
  return undefined;
};
evaluators.yn = () => undefined;
// d/dz jn(n, z) = jn(n - 1, z) - (n + 1)/z * jn(n, z) (SymPy fdiff)
for (const name of ['jn', 'yn'] as const) {
  fnPartials[name] = (args, i) => {
    if (i !== 1) throw new NotImplementedError(`diff: ${name} w.r.t. its order`);
    const [n, z] = pair(args);
    return add(fn(name, [add(n, -1), z]), mul(-1, add(n, 1), pow(z, -1), fn(name, [n, z])));
  };
  numericFns[name] = (args) => {
    const [n, zz] = pair(args);
    // sqrt(pi/(2 z)) * J_{n+1/2}(z)
    const v = (name === 'jn' ? besselj : bessely)(n.re + 0.5, add(zz.re, mul(zz.im, S.I))).toComplex();
    const r = Math.sqrt(Math.PI / 2) / Math.sqrt(Math.hypot(zz.re, zz.im));
    const ph = -Math.atan2(zz.im, zz.re) / 2;
    return cmul(v, { re: r * Math.cos(ph), im: r * Math.sin(ph) });
  };
}
registerRewrite('sinc', 'jn', (args) => jn(0, first(args)));

/**
 * Expands the spherical Bessel function of nonnegative integer order in sines and cosines.
 *
 * @param n - The spherical Bessel order.
 * @param z - The argument of the function.
 * @param kind - The spherical Bessel family to expand.
 * @returns The spherical Bessel function expressed using sine and cosine.
 * @see SymPy `sympy.functions.special.bessel.SphericalBesselBase._eval_expand_func`
 * @example
 * ```ts
 * import { ex, expandJn } from '@symjs/symjs';
 *
 * expandJn(0, ex`z`); // => sin(z)/z
 * ```
 */
export function expandJn(n: number, z: Expr, kind: 'jn' | 'yn' = 'jn'): Expr {
  // jn: j0 = sin(z)/z, j1 = sin(z)/z**2 - cos(z)/z, j_{k+1} = (2k + 1)/z j_k - j_{k-1}
  let a = kind === 'jn' ? mul(sin(z), pow(z, -1)) : mul(-1, cos(z), pow(z, -1));
  if (n === 0) return a;
  let b = kind === 'jn' ? add(mul(sin(z), pow(z, -2)), mul(-1, cos(z), pow(z, -1))) : add(mul(-1, cos(z), pow(z, -2)), mul(-1, sin(z), pow(z, -1)));
  for (let k = 1; k < n; k++) [a, b] = [b, add(mul(2 * k + 1, pow(z, -1), b), mul(-1, a))];
  return b;
}

// ---- Kronecker delta ---------------------------------------------------------------

/**
 * Tests whether two indices coincide, retaining a symbolic delta for an undecidable comparison.
 *
 * @param i - One of the two indices tested for equality.
 * @param j - One of the two indices tested for equality.
 * @param deltaRange - The allowed lower and upper index bounds.
 * @returns One for equal indices, zero for known distinct indices, or a symbolic delta.
 * @see SymPy `sympy.functions.special.tensor_functions.KroneckerDelta`
 * @example
 * ```ts
 * import { KroneckerDelta } from '@symjs/symjs';
 *
 * KroneckerDelta(1, 2); // => 0
 * KroneckerDelta(3, 3); // => 1
 * ```
 */
export const KroneckerDelta = (i: ExprLike, j: ExprLike, deltaRange?: ExprLike | [ExprLike, ExprLike]): Expr => fn('KroneckerDelta', deltaRange === undefined ? [i, j] : [i, j, Array.isArray(deltaRange) ? Tuple(...deltaRange) : deltaRange]);
/** Is d a number (no free symbols) whose value is clearly not 0? */
function numericallyNonZero(d: Expr): boolean {
  if (d.freeSymbols().size > 0) return false;
  try {
    const v = d.toComplex();
    return Math.hypot(v.re, v.im) > 1e-10;
  } catch {
    return false;
  }
}

/** SymPy KroneckerDelta.eval: 1 or 0 when i - j is known to be zero or not, else the arguments in canonical order. */
evaluators.KroneckerDelta = (i, j, range?: Expr) => {
  if (range !== undefined) {
    const [lower, upper] = pair(range.args);
    if ([i, j].some((index) => isPositive(add(lower, mul(-1, index))) === true || isPositive(add(index, mul(-1, upper))) === true)) return S.Zero;
  }
  if (i instanceof Sym && j instanceof Sym && ((i.assumptions.aboveFermi === true && j.assumptions.belowFermi === true) || (i.assumptions.belowFermi === true && j.assumptions.aboveFermi === true))) return S.Zero;
  if (i.key === j.key) return S.One;
  const d = add(i, mul(-1, j));
  if (isZero(d) === true) return S.One;
  if (isNonZero(d) === true || numericallyNonZero(d)) return S.Zero;
  if (compareKeys(sortKey(j), sortKey(i)) < 0) return new Fn('KroneckerDelta', range === undefined ? [j, i] : [j, i, range]);
  return undefined;
};

registerRewrite('KroneckerDelta', 'Piecewise', (args) => piecewise([S.Zero, Ne(at(args, 0), at(args, 1))], [S.One, true]));

/**
 * Simplifies products of Kronecker deltas by eliminating incompatible index assignments.
 *
 * @param eIn - The input expression.
 * @returns The simplified expression.
 * @see SymPy `sympy.simplify.simplify.kroneckersimp`
 * @example
 * ```ts
 * import { ex, kroneckersimp } from '@symjs/symjs';
 *
 * kroneckersimp(ex`KroneckerDelta(0, i)*KroneckerDelta(1, i) + 1`); // => 1
 * ```
 */
export function kroneckersimp(eIn: ExprLike): Expr {
  const e = sympify(eIn);
  const go = (x: Expr): Expr => {
    const args = x.args.map(go);
    const y = args.some((a, i) => a !== x.args[i]) ? rebuild(x, args) : x;
    // (a positive power of a delta is the delta already: SymPy KroneckerDelta._eval_power in core/ops.ts)
    if (!(y instanceof Mul)) return y;
    const deltas = y.args.filter((f): f is Fn => f instanceof Fn && f.name === 'KroneckerDelta');
    for (const [a, da] of deltas.entries()) {
      for (const db of deltas.slice(a + 1)) {
        const [p, q] = pair(da.args);
        const [r, s] = pair(db.args);
        const orders: [Expr, Expr, Expr, Expr][] = [[p, q, r, s], [p, q, s, r], [q, p, r, s], [q, p, s, r]];
        for (const [u, v, w, t] of orders) {
          if (v.key === t.key && u.freeSymbols().size === 0 && w.freeSymbols().size === 0 && u.key !== w.key) {
            return mul(S.Zero, ...y.args.filter((factor) => factor !== da && factor !== db));
          }
        }
      }
    }
    return y;
  };
  return go(e);
}


// rf(x, n) = gamma(x + n)/gamma(x) for x > 0, (-1)**n*gamma(1 - x)/gamma(1 - x - n) otherwise (SymPy)
registerRewrite('RisingFactorial', 'gamma', (args) => {
  const [x, n] = pair(args);
  const pos = mul(fn('gamma', [add(n, x)]), pow(fn('gamma', [x]), -1));
  const neg = mul(pow(-1, n), fn('gamma', [add(1, mul(-1, x))]), pow(fn('gamma', [add(1, mul(-1, x), mul(-1, n))]), -1));
  // a number: decided by its value
  const p = x.freeSymbols().size === 0 ? x.toNumber() > 0 : isPositive(x);
  if (p === true) return pos;
  if (p === false) return neg;
  return piecewise([pos, Gt(x, 0)], [neg, true]);
});

// ---- incomplete beta functions in terms of hyper ------------------------------------

// betainc(a, b, x1, x2) = (x2**a*hyper((a, 1 - b), (a + 1,), x2) - x1**a*hyper((a, 1 - b), (a + 1,), x1))/a
const betaincHyper = (args: readonly Expr[]): Expr => {
  const [a, b, x1, x2] = [at(args, 0), at(args, 1), at(args, 2), at(args, 3)];
  const h = (x: Expr) => mul(pow(x, a), hyper([a, add(1, mul(-1, b))], [add(a, 1)], x));
  return mul(add(h(x2), mul(-1, h(x1))), pow(a, -1));
};
registerRewrite('betainc', 'hyper', betaincHyper);
registerRewrite('betainc_regularized', 'hyper', (args) => mul(betaincHyper(args), pow(fn('beta', [at(args, 0), at(args, 1)]), -1)));

// ---- Appell F1 ---------------------------------------------------------------------------

/**
 * Evaluates Appell's hypergeometric function of two variables.
 *
 * @param a - The first operand.
 * @param b1 - The numerator parameter paired with the corresponding independent variable.
 * @param b2 - The numerator parameter paired with the corresponding independent variable.
 * @param c - The coefficient.
 * @param x - The argument of the function.
 * @param y - The second argument.
 * @returns The Appell F1 expression.
 * @see SymPy `sympy.functions.special.hyper.appellf1`
 * @example
 * ```ts
 * import { appellf1, float } from '@symjs/symjs';
 *
 * appellf1(float(2), float(1), float(6), float(4), float(5), float(6)); // => 0.00633394262926730
 * appellf1(40, 2, 6, 4, 15, 60); // => appellf1(40, 2, 6, 4, 15, 60)
 * ```
 */
export const appellf1 = (a: ExprLike, b1: ExprLike, b2: ExprLike, c: ExprLike, x: ExprLike, y: ExprLike): Expr => fn('appellf1', [a, b1, b2, c, x, y]);

/** SymPy appellf1.eval: b1 <= b2 (and x <= y when b1 = b2) in sort-key order; 1 at x = y = 0. */
evaluators.appellf1 = (a, ...rest) => {
  const [b1, b2, c, x, y] = [at(rest, 0), at(rest, 1), at(rest, 2), at(rest, 3), at(rest, 4)];
  const cmp = compareKeys(sortKey(b1), sortKey(b2));
  if (cmp > 0) return fn('appellf1', [a, b2, b1, c, y, x]);
  if (b1.key === b2.key && compareKeys(sortKey(x), sortKey(y)) > 0) return fn('appellf1', [a, b1, b2, c, y, x]);
  if (isZero(x) === true && isZero(y) === true) return S.One;
  return undefined;
};
// d/dx F1 = a*b1/c*F1(a + 1, b1 + 1, b2, c + 1, x, y), d/dy likewise with b2
fnPartials.appellf1 = (args, i) => {
  const [a, b1, b2, c, x, y] = [at(args, 0), at(args, 1), at(args, 2), at(args, 3), at(args, 4), at(args, 5)];
  if (i === 4) return mul(a, b1, pow(c, -1), appellf1(add(a, 1), add(b1, 1), b2, add(c, 1), x, y));
  if (i === 5) return mul(a, b2, pow(c, -1), appellf1(add(a, 1), b1, add(b2, 1), add(c, 1), x, y));
  return derivative(new Fn('appellf1', args), [[at(args, i), 1]]);
};

const mpAbs = (z: Mpc): number => F.toNumber(M.cabs(z, 53));
/** mpmath inf times a value: oo or -oo for a real value (SymPy Float(inf)), with both parts for a complex one. */
function infinityTimes(v: Mpc): Expr {
  const part = (x: F.Mpf): Expr => (F.isZero(x) ? S.Zero : F.sign(x) > 0 ? S.Infinity : S.NegativeInfinity);
  return add(part(v[0]), mul(part(v[1]), S.I));
}
const mpNpInt = (z: Mpc): boolean => F.isZero(z[1]) && z[0].man <= 0n && F.toRational(z[0])[1] === 1n;
const mpInt = (k: number): Mpc => [F.fromInt(BigInt(k)), F.ZERO];

/**
 * F1(a, b1, b2, c; x, y) = sum_m (a)_m (b1)_m/((c)_m m!) x**m 2F1(a + m, b2; c + m; y)
 * (mpmath appellf1 and hyper2d), after the transformation of mpmath for |x| >= 0.99.
 */
export function mpAppellF1(args: readonly Mpc[], prec: number): Mpc {
  let [a, b1, b2, c, x, y] = [at(args, 0), at(args, 1), at(args, 2), at(args, 3), at(args, 4), at(args, 5)];
  const wp = prec + 30;
  if (mpAbs(x) > mpAbs(y)) [x, y, b1, b2] = [y, x, b2, b1];
  const ok = (z: Mpc) => mpAbs(z) < 0.99;
  if (!mpNpInt(a) && !mpNpInt(b1)) {
    if (mpNpInt(b2)) [x, y, b1, b2] = [y, x, b2, b1];
    else if (!ok(x)) {
      const u1 = M.cdiv(M.csub(x, y, wp), M.csub(x, M.C1, wp), wp);
      if (!ok(u1)) throw new NotImplementedError('appellf1: analytic continuation');
      const f = M.cmul(M.cpow(M.csub(M.C1, x, wp), M.cneg(b1), wp), M.cpow(M.csub(M.C1, y, wp), M.csub(M.csub(c, a, wp), b2, wp), wp), wp);
      const v = mpAppellF1([M.csub(c, a, wp), b1, M.csub(M.csub(c, b1, wp), b2, wp), c, u1, y], wp);
      return M.cmul(f, v, prec);
    }
  }
  let coef: Mpc = M.C1;
  let sum: Mpc = M.C0;
  let small = 0;
  for (let m = 0; m < 100000; m++) {
    const term = M.cmul(coef, chyp2f1(M.cadd(a, mpInt(m), wp), b2, M.cadd(c, mpInt(m), wp), y, wp), wp);
    sum = M.cadd(sum, term, wp);
    const mk = mpInt(m);
    coef = M.cdiv(M.cmul(M.cmul(coef, M.cmul(M.cadd(a, mk, wp), M.cadd(b1, mk, wp), wp), wp), x, wp), M.cmul(M.cadd(c, mk, wp), mpInt(m + 1), wp), wp);
    if (F.isZero(coef[0]) && F.isZero(coef[1])) break;
    const mag = Math.max(F.mag(term[0]), F.mag(term[1]));
    small = mag < Math.max(F.mag(sum[0]), F.mag(sum[1])) - wp ? small + 1 : 0;
    if (small >= 3) break;
  }
  return [F.round(sum[0], prec), F.round(sum[1], prec)];
}
mpFns['appellf1'] = mpAppellF1;
numericFns.appellf1 = (args) => {
  const v = mpAppellF1(args.map((z) => [F.fromNumber(z.re), F.fromNumber(z.im)]), 53);
  return cx(F.toNumber(v[0]), F.toNumber(v[1]));
};

registerFunctionHeads([
  ['jn', jn],
  ['yn', yn],
  ['KroneckerDelta', KroneckerDelta],
  ['appellf1', appellf1],
]);
