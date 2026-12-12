// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Fourier series (SymPy sympy/series/fourier.py: fourier_series and
 * FourierSeries).
 */

import type { Expr, ExprLike } from '../core/nodes';
import { Add, Dummy, Fn, Piecewise, Pow, Rational, Rel, S, Sym } from '../core/nodes';
import { add, mul, pow, sub, sympify } from '../core/ops';
import { and } from '../core/boolalg';
import { piecewise } from '../core/logic';
import { asIndependent, coeff } from '../core/methods';
import { SeqBase, SeqFormula } from './sequences';
import { piecewiseFold, some, subs } from '../core/traverse';
import { cos, fn, sin } from '../functions/elementary/elementary';
import { integrate } from '../integrals/integrate';
import { simplify } from '../simplify/simplify';
import { expand } from '../simplify/expand';
import { TR2, TR8, TRpower } from '../simplify/fu';
import { str } from '../printing/str';
import { at, cast } from '../core/guard';
import { interval, type SetExpr } from '../sets/sets';
import { SeriesBase } from './series_class';

type FourierCoefficients = readonly [Expr, SeqBase, SeqBase];

const isZeroExpr = (e: Expr): boolean => e instanceof Rational && e.isZero;

/**
 * A0/2 + sum(an cos(n pi x / L) + bn sin(n pi x / L))
 * on the interval (a, b) with L = (b - a)/2. A series made by shift, scale,
 * shiftx or scalex keeps the coefficients of the original function and
 * transforms its terms.
 *
 * @see SymPy `sympy.series.fourier.FourierSeries`
 * @example
 * ```ts
 * import { ex, fourierSeries, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * const s = fourierSeries(ex`x**2`, x);
 * s.truncate(2); // => -4*cos(x) + pi**2/3
 * ```
 */
export class FourierSeries extends SeriesBase {
  /** The expression class name used when printing the series. */
  override readonly name = 'FourierSeries';
  private readonly L: Expr;
  private readonly coefficients?: FourierCoefficients;
  /** The function whose coefficients are computed (fn itself unless transformed). */
  private readonly source: Expr;
  /** What x is replaced with in the terms (shiftx, scalex). */
  private readonly xmap: Expr;
  /** The factor of every term (scale). */
  private readonly termFactor: Expr;
  /** The constant added to the series (shift). */
  private readonly offset: Expr;
  /**
   * Constructs a new `FourierSeries`.
   *
   * @param fn - Function represented by the series.
   * @param x - Variable of the expansion.
   * @param a - Left endpoint of the period.
   * @param b - Right endpoint of the period.
   * @param options - Constant term and cosine and sine sequences for an explicit expansion, or the source and accumulated transformations of a computed series.
   */
  constructor(
    /**
     * The function represented by the series.
     *
     * @see SymPy `sympy.series.fourier.FourierSeries.function`
     */
    readonly fn: Expr,
    /**
     * The independent variable of the series.
     *
     * @see SymPy `sympy.series.fourier.FourierSeries.x`
     */
    readonly x: Sym,
    /** The left endpoint of the Fourier interval. */
    readonly a: Expr,
    /** The right endpoint of the Fourier interval. */
    readonly b: Expr,
    options?: { coefficients?: FourierCoefficients; source?: Expr; xmap?: Expr; factor?: Expr; offset?: Expr },
  ) {
    super(fn, x, a, b, options?.source ?? fn, options?.xmap ?? x, options?.factor ?? S.One, options?.offset ?? S.Zero, ...(options?.coefficients ?? []));
    this.coefficients = options?.coefficients;
    this.L = mul(sub(b, a), Rational.of(1n, 2n));
    this.source = options?.source ?? fn;
    this.xmap = options?.xmap ?? x;
    this.termFactor = options?.factor ?? S.One;
    this.offset = options?.offset ?? S.Zero;
  }
  /**
   * Rebuilds this expression with the supplied operands.
   *
   * @param args - Replacement operands in the original order.
   * @returns The rebuilt expression.
   */
  override withArgs(args: readonly Expr[]): Expr {
    return new FourierSeries(at(args, 0), cast(at(args, 1), Sym), at(args, 2), at(args, 3), {
      source: at(args, 4), xmap: at(args, 5), factor: at(args, 6), offset: at(args, 7),
      ...(this.coefficients && { coefficients: [at(args, 8), cast(at(args, 9), SeqBase), cast(at(args, 10), SeqBase)] as const }),
    });
  }
  /**
   * Formats the expression using the supplied expression printer.
   *
   * @param print - Printer used for the component expressions.
   * @returns A plain-text representation.
   */
  override printStr(print: (e: Expr) => string): string {
    return `FourierSeries(${print(this.fn)}, (${print(this.x)}, ${print(this.a)}, ${print(this.b)}), (${print(this.a0())}, ${print(this.#sequence(cos))}, ${print(this.#sequence(sin))}))`;
  }

  #sequence(trig: (e: Expr) => Expr): SeqBase {
    if (this.coefficients) {
      const seq = this.coefficients[trig === cos ? 1 : 2];
      const shifted = this.xmap.equals(this.x) ? seq : cast(subs(seq, [[this.x, this.xmap]]), SeqBase);
      return this.termFactor.equals(1) ? shifted : shifted.coeffMul(this.termFactor);
    }
    const n = new Dummy('n');
    const [constant, dependent] = asIndependent(this.source, [this.x], { asAdd: false });
    const harmonic = trig(mul(n, S.Pi, this.x, pow(this.L, -1)));
    let integral = piecewiseFold(integrate(mul(dependent, harmonic), this.x, [this.a, this.b]));
    if (integral instanceof Piecewise) {
      const finite = and(new Rel('Gt', n, S.NegativeInfinity), new Rel('Lt', n, S.Infinity));
      integral = piecewise(...integral.pairs.map(([value, cond]) => [value, cond === S.true ? cond : and(finite, cond)] as const));
    }
    const term = mul(this.termFactor, constant, integral, trig(this.arg(n)), pow(this.L, -1));
    return SeqFormula(term, [term.equals(0) ? new Dummy('k') : n, S.One, S.Infinity]);
  }
  /**
   * Specifies the range over which the Fourier expansion repeats.
   *
   * @returns The period endpoints.
   * @see SymPy `sympy.series.fourier.FourierSeries.period`
   */
  get period(): readonly [Expr, Expr] { return [this.a, this.b]; }
  /**
   * Extracts the first term of the represented function's expansion.
   *
   * @returns The first nonzero asymptotic term.
   * @see SymPy `sympy.series.fourier.FourierSeries.as_leading_term`
   */
  asLeadingTerm(): Expr { return this.truncate(1); }
  /**
   * Applies substitution rules specific to this series.
   *
   * @param old - Expression being replaced.
   * @returns The replacement expression when this hook supplies one.
   */
  override subsSelf(old: Expr): Expr | undefined {
    return old.has(this.x) ? this : undefined;
  }
  /**
   * Adds the series to the other operand.
   *
   * @param other - Other operand.
   * @returns The sum.
   * @throws RangeError when the two Fourier periods differ.
   */
  override add(other: ExprLike): Expr {
    if (!(other instanceof FourierSeries)) return super.add(other);
    if (!this.a.equals(other.a) || !this.b.equals(other.b)) throw new RangeError('Both series should have the same period');
    if (this.equals(other)) return this.scale(2);
    const rename = (e: Expr) => subs(e, [[other.x, this.x]]);
    if (this.coefficients || other.coefficients) {
      const fn = add(this.fn, rename(other.fn));
      if (!fn.has(this.x)) return fn;
      const combined = (trig: (e: Expr) => Expr) => this.#sequence(trig).add(rename(other.#sequence(trig)));
      return new FourierSeries(fn, this.x, this.a, this.b, {
        coefficients: [add(this.a0(), other.a0()), combined(cos), combined(sin)],
      });
    }
    if (!this.xmap.equals(rename(other.xmap))) return super.add(other);
    const source = add(mul(this.termFactor, this.source), rename(mul(other.termFactor, other.source)));
    const offset = add(this.offset, rename(other.offset));
    if (!source.has(this.x)) return add(source, offset);
    return new FourierSeries(add(this.fn, rename(other.fn)), this.x, this.a, this.b, {
      source, xmap: this.xmap, factor: S.One, offset,
    });
  }
  /**
   * Subtracts the supplied operand from the series.
   *
   * @param other - Other operand.
   * @returns The difference.
   */
  override sub(other: ExprLike): Expr {
    return other instanceof FourierSeries ? this.add(other.neg()) : super.sub(other);
  }
  /**
   * Negates the Fourier series.
   *
   * @returns The additive inverse.
   */
  override neg(): FourierSeries { return this.scale(-1); }
  /**
   * Specifies the index range of the terms, including both endpoints.
   *
   * @returns The index interval.
   * @see SymPy `sympy.series.fourier.FourierSeries.interval`
   */
  override get interval(): SetExpr { return interval(0, S.Infinity); }
  /**
   * Identifies the first index at which a term is defined.
   *
   * @returns The starting index.
   * @see SymPy `sympy.series.fourier.FourierSeries.start`
   */
  override get start(): Expr { return S.Zero; }
  /**
   * Identifies the final index in the series or sequence.
   *
   * @returns The ending index.
   * @see SymPy `sympy.series.fourier.FourierSeries.stop`
   */
  override get stop(): Expr { return S.Infinity; }
  /**
   * Counts the terms in the index interval, allowing an infinite range.
   *
   * @returns The term count or infinity.
   * @see SymPy `sympy.series.fourier.FourierSeries.length`
   */
  override get length(): Expr { return S.Infinity; }

  private arg(k: ExprLike): Expr {
    return mul(k, S.Pi, this.xmap, pow(this.L, -1));
  }
  private coefficient(k: ExprLike, trig: (e: Expr) => Expr): Expr {
    if (this.coefficients) return mul(this.#sequence(trig).coeff(k), pow(trig(this.arg(k)), -1));
    const v = integrate(mul(this.source, trig(mul(k, S.Pi, this.x, pow(this.L, -1)))), this.x, [this.a, this.b]);
    return mul(simplify(mul(v, pow(this.L, -1))), this.termFactor);
  }
  /**
   * Computes the contribution of the zero-frequency Fourier mode.
   *
   * @returns The constant coefficient `a0/2`.
   * @see SymPy `sympy.series.fourier.FourierSeries.a0`
   */
  a0(): Expr {
    const c = this.coefficients?.[0] ?? simplify(mul(integrate(this.source, this.x, [this.a, this.b]), Rational.of(1n, 2n), pow(this.L, -1)));
    return add(mul(c, this.termFactor), this.offset);
  }
  /**
   * Obtains the cosine coefficient for a positive harmonic index.
   *
   * @param k - Coefficient index.
   * @returns The coefficient at order `k`.
   * @see SymPy `sympy.series.fourier.FourierSeries.an`
   */
  an(k: ExprLike): Expr {
    return this.coefficient(k, cos);
  }
  /**
   * Obtains the sine coefficient for a positive harmonic index.
   *
   * @param k - Coefficient index.
   * @returns The coefficient at order `k`.
   * @see SymPy `sympy.series.fourier.FourierSeries.bn`
   */
  bn(k: ExprLike): Expr {
    return this.coefficient(k, sin);
  }
  /** The terms of order k (k = 0 is the constant term). */
  protected override evalTerm(k: Expr): Expr {
    if (isZeroExpr(k)) return this.a0();
    if (this.coefficients) return add(this.#sequence(cos).coeff(k), this.#sequence(sin).coeff(k));
    return add(mul(this.an(k), cos(this.arg(k))), mul(this.bn(k), sin(this.arg(k))));
  }
  /** Recognizes sums of harmonics without performing symbolic integrations. */
  private finiteTerms(): Expr[] | undefined {
    if (this.coefficients || !some(this.source, (e) => e instanceof Fn && ['sin', 'cos', 'tan', 'cot'].includes(e.name))) return undefined;
    const tooLarge = (e: Expr) => e instanceof Pow && e.base instanceof Fn &&
      ['sin', 'cos'].includes(e.base.name) && e.exp instanceof Rational && e.exp.isInteger && e.exp.p > 64n;
    if (some(this.source, tooLarge)) return undefined;
    const basis = mul(S.Pi, pow(this.L, -1));
    const expanded = expand(TR8(expand(TRpower(TR2(this.source)), { log: false })), { log: false });
    let constant = this.offset;
    const modes = new Map<bigint, Expr>();
    for (const term of expanded instanceof Add ? expanded.args : [expanded]) {
      if (!term.has(this.x)) {
        constant = add(constant, mul(this.termFactor, term));
        continue;
      }
      const [factor, part] = asIndependent(term, [this.x], { asAdd: false });
      if (!(part instanceof Fn) || (part.name !== 'sin' && part.name !== 'cos')) return undefined;
      const angle = expand(at(part.args, 0));
      const slope = coeff(angle, this.x);
      const phase = sub(angle, mul(slope, this.x));
      const frequency = mul(slope, pow(basis, -1));
      if (phase.has(this.x) || !(frequency instanceof Rational && frequency.isInteger) || frequency.isZero) return undefined;
      const index = frequency.p < 0n ? -frequency.p : frequency.p;
      const wave = mul(Rational.of(index), basis, this.xmap);
      const orientation = frequency.isNegative ? -1 : 1;
      const harmonic = part.name === 'sin'
        ? add(mul(sin(phase), cos(wave)), mul(orientation, cos(phase), sin(wave)))
        : sub(mul(cos(phase), cos(wave)), mul(orientation, sin(phase), sin(wave)));
      modes.set(index, add(modes.get(index) ?? S.Zero, mul(this.termFactor, factor, harmonic)));
    }
    const harmonics = [...modes].sort(([a], [b]) => Number(a - b)).map(([, term]) => term);
    return [constant, ...harmonics].map((term) => expand(term, { log: false })).filter((term) => !isZeroExpr(term));
  }

  /**
   * Adds the first requested nonzero terms of the Fourier series.
   *
   * @param n - Number of nonzero terms to retain, or Infinity for a finite series.
   * @returns The truncated Fourier sum.
   * @see SymPy `sympy.series.fourier.FourierSeries.truncate`
   * @example
   * ```ts
   * import { fourierSeries, symbols } from '@symjs/symjs';
   *
   * const [x] = symbols('x');
   * const s = fourierSeries(x, x);
   * s.truncate(4); // => 2*sin(x) - sin(2*x) + 2*sin(3*x)/3 - sin(4*x)/2
   * ```
   */
  truncate(n = 3): Expr {
    const finite = this.finiteTerms();
    if (finite !== undefined) return add(...finite.slice(0, Math.max(n, 0)));
    if (n === Infinity) throw new RangeError('A finite Fourier expansion is required to take all terms');
    const out: Expr[] = [];
    for (let k = 0; out.length < n && k < 64 + n * 4; k++) {
      const t = this.term(k);
      if (!isZeroExpr(t)) out.push(t);
    }
    return add(...out);
  }
  private transformed(fnew: Expr, change: Partial<{ xmap: Expr; factor: Expr; offset: Expr }>): FourierSeries {
    return new FourierSeries(fnew, this.x, this.a, this.b, {
      ...(this.coefficients && { coefficients: this.coefficients }),
      source: this.source,
      xmap: change.xmap ?? this.xmap,
      factor: change.factor ?? this.termFactor,
      offset: change.offset ?? this.offset,
    });
  }
  private independent(s: ExprLike): Expr {
    const v = sympify(s);
    if (v.has(this.x)) throw new RangeError(`'${str(v)}' should be independent of ${str(this.x)}`);
    return v;
  }
  /**
   * Adds a constant to the function represented by the Fourier series.
   *
   * @param s - Shift or scale factor.
   * @returns The Fourier series with the added constant.
   * @see SymPy `sympy.series.fourier.FourierSeries.shift`
   */
  shift(s: ExprLike): FourierSeries {
    const v = this.independent(s);
    return this.transformed(add(this.fn, v), { offset: add(this.offset, v) });
  }
  /**
   * Multiplies the function represented by the Fourier series by a scalar.
   *
   * @param s - Shift or scale factor.
   * @returns The scaled Fourier series.
   * @see SymPy `sympy.series.fourier.FourierSeries.scale`
   */
  scale(s: ExprLike): FourierSeries {
    const v = this.independent(s);
    return this.transformed(mul(this.fn, v), { factor: mul(this.termFactor, v), offset: mul(this.offset, v) });
  }
  /**
   * Translates the argument of the function represented by the Fourier series.
   *
   * @param s - Shift or scale factor.
   * @returns The Fourier series of the translated argument.
   * @see SymPy `sympy.series.fourier.FourierSeries.shiftx`
   */
  shiftx(s: ExprLike): FourierSeries {
    const v = this.independent(s);
    return this.transformed(subs(this.fn, [[this.x, add(this.x, v)]]), { xmap: subs(this.xmap, [[this.x, add(this.x, v)]]) });
  }
  /**
   * Scales the argument of the function represented by the Fourier series.
   *
   * @param s - Shift or scale factor.
   * @returns The Fourier series of the scaled argument.
   * @see SymPy `sympy.series.fourier.FourierSeries.scalex`
   */
  scalex(s: ExprLike): FourierSeries {
    const v = this.independent(s);
    return this.transformed(subs(this.fn, [[this.x, mul(this.x, v)]]), { xmap: subs(this.xmap, [[this.x, mul(this.x, v)]]) });
  }
  /**
   * Computes the order-`n` sigma approximation by weighting harmonics below `n` with the Lanczos factor.
   *
   * @param n - Harmonic cutoff (exclusive).
   * @returns The sigma approximation of order n.
   * @see SymPy `sympy.series.fourier.FourierSeries.sigma_approximation`
   * @example
   * ```ts
   * import { fourierSeries, symbols } from '@symjs/symjs';
   *
   * const [x] = symbols('x');
   * const s = fourierSeries(x, x);
   * s.sigmaApproximation(4); // => 2*sin(x)*sinc(pi/4) - 2*sin(2*x)/pi + 2*sin(3*x)*sinc(3*pi/4)/3
   * ```
   */
  sigmaApproximation(n = 3): Expr {
    const out: Expr[] = [];
    for (let k = 0; k < n; k++) {
      const t = this.term(k);
      if (!isZeroExpr(t)) out.push(mul(fn('sinc', [mul(S.Pi, Rational.of(k, n))]), t));
    }
    return add(...out);
  }
}

/**
 * Constructs the Fourier series on the specified interval, defaulting to the interval from minus pi to
 * pi.
 *
 * @param ex - Expression to expand or evaluate.
 * @param x - Variable of the expansion.
 * @param limits - Lower and upper endpoints of the interval.
 * @returns The Fourier series, or the constant expression itself.
 * @throws RangeError when the variable is ambiguous or invalid, or an endpoint is infinite.
 * @see SymPy `sympy.series.fourier.fourier_series`
 * @example
 * ```ts
 * import { ex, fourierSeries, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * fourierSeries(ex`x**2`, x).truncate(3); // => -4*cos(x) + cos(2*x) + pi**2/3
 * ```
 */
export function fourierSeries(ex: ExprLike, x: Sym, limits?: readonly [ExprLike, ExprLike]): FourierSeries;
export function fourierSeries(ex: ExprLike, x: undefined, limits?: readonly [ExprLike, ExprLike]): Expr;
export function fourierSeries(ex: ExprLike, variable: Sym | undefined, limits: readonly [ExprLike, ExprLike] = [S.Pi.neg(), S.Pi]): Expr {
  const e = sympify(ex);
  const free = [...e.freeSymbols()];
  if (!variable && free.length > 1) throw new RangeError('Specify the Fourier series variable');
  const x = variable ?? free[0];
  if (variable !== undefined && !(variable instanceof Sym)) throw new RangeError('Fourier series variable must be a symbol');
  const ends: readonly unknown[] = limits;
  if (ends.length !== 2) throw new RangeError('Fourier series requires two endpoints');
  if (limits.some((end) => sympify(end) === S.Infinity || sympify(end) === S.NegativeInfinity)) throw new RangeError('Fourier series requires finite bounds');
  if (!(x instanceof Sym)) return e;
  return new FourierSeries(e, x, sympify(limits[0]), sympify(limits[1]));
}
