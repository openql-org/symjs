// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Truncated Puiseux series in a variable t about t = 0.
 *
 * A series is a finite set of terms c * t**e (e rational, c free of t) plus an
 * order bound: every term with exponent < order is exact. log(t) is kept as a
 * dummy symbol L in the coefficients, which is valid asymptotically because
 * log(t) grows slower than any power of t.
 */

import { accumBounds } from '../core/accumbounds';
import { NotImplementedError } from '../core/errors';
import type { Expr, FnName } from '../core/nodes';
import { Add, Constant, ExtensionExpr, Fn, Mul, Order, Pow, Rational, S, Special, Sym, UndefFn, isNum } from '../core/nodes';
import { numAdd, numCmp, numMul, numNeg } from '../core/num';
import { add, exp, mul, pow } from '../core/ops';
import { xreplace as subs } from '../core/traverse';
import { evalf } from '../numeric/evalf';
import { fn, log } from '../functions/elementary/elementary';
import { fnTaylorAtZero } from '../calculus/diff';
import { expandMul as expand } from '../simplify/expand';
import { at, first, last } from '../core/guard';
import { isNegative, isPositive, isReal } from '../core/assumptions';
import { rewrite } from '../simplify/rewrite';
import { Hyper } from '../functions/special/hyper';
import { besselLocalExpansion } from '../functions/special/bessel';

/** A series that the expansion cannot compute (SymPy raises NotImplementedError or ValueError). */
export class SeriesError extends NotImplementedError {}

/**
 * Signals that the Puiseux series algorithm cannot expand `exp(g)` as `t` approaches zero
 * from the right. The exponent `g` has a pole whose leading coefficient cannot be shown
 * to be negative.
 */
export class EssentialSingularity extends SeriesError {
  constructor(readonly coeff: Expr) {
    super('essential singularity');
  }
}

const INF = Rational.of(1000000n);

type Term = { e: Rational; c: Expr };

const minR = (a: Rational, b: Rational) => (numCmp(a, b) <= 0 ? a : b);

/** Is a coefficient zero? (exact check after expansion, numeric check for constants) */
export function isZeroCoeff(c: Expr): boolean {
  if (c instanceof Rational) return c.isZero;
  // a product is zero when a factor is, a power b**k with k > 0 when b is (without expanding (x + 1)**1000)
  if (c instanceof Mul) return c.args.some(isZeroCoeff);
  if (c instanceof Pow && isPositive(c.exp)) return isZeroCoeff(c.base);
  // (a power with a negative exponent is not zero)
  if (c instanceof Pow && isNegative(c.exp)) return false;
  // a sum that is clearly nonzero at a sample point is not expanded
  if (c instanceof Add && clearlyNonzero(c)) return false;
  const x = expand(c);
  if (x instanceof Rational) return x.isZero;
  // a constant is evaluated; an expression with symbols is evaluated at two complex sample points
  // (1 - cos(a)**2 - sin(a)**2 does not expand to 0, a + 1 - sqrt((a + 1)**2) is 0 only for some a)
  const syms = [...x.freeSymbols()];
  const samples: [number, number][] = syms.length === 0 ? [[0, 0]] : [[0.6180339887, -1.3247179572], [-2.2055694304, 0.7548776662]];
  try {
    return samples.every(([re, im]) => {
      // (evaluated with the values, without rebuilding the expression at the sample point)
      const val = evalf(x, 15, { subs: new Map(syms.map((y, j) => [y, { re: re + 0.1 * j, im }])) }).toComplex();
      return Math.hypot(val.re, val.im) < 1e-12;
    });
  } catch {
    return false;
  }
}

/**
 * Does c*(1 + u) approach the negative real axis c < 0 from below (the side off the principal
 * branch of log and of fractional powers)? The first term of u with a non-real coefficient decides.
 */
function belowCut(u: PS): boolean {
  for (const t of u.terms) {
    if (t.c.freeSymbols().size !== 0) return false;
    let im: number;
    try {
      im = t.c.toComplex().im;
    } catch {
      return false;
    }
    if (im !== 0) return im > 0;
  }
  return false;
}

/** A constant with a zero imaginary part. */
function isRealConst(c: Expr): boolean {
  if (c.freeSymbols().size !== 0) return false;
  try {
    return c.toComplex().im === 0;
  } catch {
    return false;
  }
}

/** Is the sum numerically far from 0 (relative to its terms) at a sample point? */
function clearlyNonzero(c: Add): boolean {
  const syms = [...c.freeSymbols()];
  const point = syms.map((y, j): [Expr, Expr] => [y, add(0.6180339887 + 0.1 * j, mul(-1.3247179572, S.I))]);
  try {
    const vals = c.args.map((a) => subs(a, point).toComplex());
    const sum = vals.reduce((acc, v) => ({ re: acc.re + v.re, im: acc.im + v.im }), { re: 0, im: 0 });
    const scale = vals.reduce((acc, v) => acc + Math.hypot(v.re, v.im), 0);
    const m = Math.hypot(sum.re, sum.im);
    return Number.isFinite(scale) && m > 1e-8 * scale;
  } catch {
    return false;
  }
}

export class PS {
  constructor(
    readonly terms: readonly Term[],
    /** all terms with exponent < order are exact */
    readonly order: Rational,
  ) {}

  static exact(terms: Term[]): PS {
    return new PS(normalize(terms, INF), INF);
  }
  static constant(c: Expr): PS {
    return PS.exact([{ e: S.Zero, c }]);
  }

  /** Lowest exponent with a nonzero coefficient, if determined within the order. */
  lead(): Term | undefined {
    for (const t of this.terms) if (!isZeroCoeff(t.c)) return t;
    return undefined;
  }

  leadExp(): Rational {
    return this.lead()?.e ?? this.order;
  }

  coeff(e: Rational): Expr {
    return this.terms.find((t) => t.e.key === e.key)?.c ?? S.Zero;
  }

  add(o: PS): PS {
    const order = minR(this.order, o.order);
    return new PS(normalize([...this.terms, ...o.terms], order), order);
  }

  scale(k: Expr): PS {
    return new PS(normalize(this.terms.map((t) => ({ e: t.e, c: mul(k, t.c) })), this.order), this.order);
  }

  shift(d: Rational): PS {
    const order = this.isExact ? this.order : numAdd(this.order, d);
    return new PS(this.terms.map((t) => ({ e: numAdd(t.e, d), c: t.c })), order);
  }

  mul(o: PS): PS {
    const la = this.leadExp();
    const lb = o.leadExp();
    const order =
      this.isExact && o.isExact
        ? INF
        : minR(
            this.isExact ? INF : numAdd(this.order, lb),
            o.isExact ? INF : numAdd(o.order, la),
          );
    const out: Term[] = [];
    for (const a of this.terms) for (const b of o.terms) out.push({ e: numAdd(a.e, b.e), c: mul(a.c, b.c) });
    return new PS(normalize(out, order), order);
  }

  /** The series without its terms below exponent e (known to be zero: those before the leading term). */
  from(e: Rational): PS {
    return new PS(this.terms.filter((t) => numCmp(t.e, e) >= 0), this.order);
  }

  get isExact(): boolean {
    return numCmp(this.order, Rational.of(100000n)) >= 0;
  }

  /** Force the order bound (used after truncating an infinite series). */
  cut(order: Rational): PS {
    const o = minR(order, this.order);
    return new PS(normalize([...this.terms], o), o);
  }

  /** Drop terms with exponent >= order; an exact series stays exact if nothing is dropped. */
  truncate(order: Rational): PS {
    if (this.isExact && this.terms.every((t) => numCmp(t.e, order) < 0)) return this;
    const o = minR(order, this.order);
    return new PS(normalize([...this.terms], o), o);
  }

}

function normalize(terms: Term[], order: Rational): Term[] {
  const m = new Map<string, Term>();
  for (const t of terms) {
    if (numCmp(t.e, order) >= 0) continue;
    const cur = m.get(t.e.key);
    if (cur) cur.c = add(cur.c, t.c);
    else m.set(t.e.key, { e: t.e, c: t.c });
  }
  return [...m.values()].filter((t) => !(t.c instanceof Rational && t.c.isZero)).sort((a, b) => numCmp(a.e, b.e));
}

/** Functions with poles written as quotients: name -> [numerator (undefined for 1), denominator]. */
const QUOTIENTS: Readonly<Partial<Record<string, readonly [FnName | undefined, FnName]>>> = {
  tan: ['sin', 'cos'],
  cot: ['cos', 'sin'],
  sec: [undefined, 'cos'],
  csc: [undefined, 'sin'],
  tanh: ['sinh', 'cosh'],
  coth: ['cosh', 'sinh'],
  sech: [undefined, 'cosh'],
  csch: [undefined, 'sinh'],
};

/** Taylor coefficient of LambertW at 0: (-j)**(j-1)/j!. */
function lambertWCoeff(j: number): Rational {
  if (j === 0) return S.Zero;
  let fact = 1n;
  for (let i = 2n; i <= BigInt(j); i++) fact *= i;
  return Rational.of(BigInt(-j) ** BigInt(j - 1), fact);
}

export const isE = (e: Expr): boolean => e instanceof Constant && e.name === 'E';

/** Expansion of an expression in t (log(t) is replaced by the dummy L). */
/** The sign of a real constant evaluated numerically (-log(2) < 0), 0 when it is not a real number. */
function numericSign(c: Expr): number {
  if (c.freeSymbols().size !== 0) return 0;
  try {
    const v = c.toComplex();
    return v.im === 0 ? Math.sign(v.re) : 0;
  } catch {
    return 0;
  }
}

/** The Gruntz helpers exp(-g)*besseli(nu, g) and exp(g)*besselk(nu, g) (SymPy _besseli, _besselk). */
export const SCALED_BESSELI = '_besseli';
export const SCALED_BESSELK = '_besselk';
export const SCALED_EI = '_eis';
export const SCALED_ERFC = '_erfcs';

export class Expander {
  readonly L = new Sym('_L');
  private depth = 0;

  constructor(readonly t: Sym, private readonly taylorVariable?: Sym) {}

  /** Series of e correct for all exponents < n. */
  ser(e: Expr, n: Rational): PS {
    if (++this.depth > 200) throw new SeriesError('recursion too deep');
    try {
      return this.serInner(e, n);
    } finally {
      this.depth--;
    }
  }

  private serInner(e: Expr, n: Rational): PS {
    const t = this.t;
    if (!e.has(t)) {
      if (e instanceof Special) throw new SeriesError('infinite coefficient');
      return PS.constant(e);
    }
    if (e.key === t.key) return PS.exact([{ e: S.One, c: S.One }]);
    if (e instanceof Add) return e.args.map((a) => this.ser(a, n)).reduce((a, b) => a.add(b));
    if (e instanceof Mul) return this.serMul(e.args, n);
    if (e instanceof Pow) {
      const [b, k] = e.args;
      if (isE(b)) return this.serExp(k, n);
      if (k.has(t)) return this.serExp(mul(k, log(b)), n);
      return this.serPow(b, k, n);
    }
    if (e instanceof Fn) return this.serFn(e, n);
    if (e instanceof UndefFn && (e.name === SCALED_BESSELI || e.name === SCALED_BESSELK)) return this.scaledBessel(e, n);
    if (e instanceof UndefFn && (e.name === SCALED_EI || e.name === SCALED_ERFC)) return this.scaledExponentialIntegral(e, n);
    if (e instanceof Order && e.args.length === 1) return new PS([], this.leading(e.expr).e);
    if (e instanceof UndefFn && this.taylorVariable && e.args.length === 1) {
      const arg = this.ser(first(e.args), n.isPositive ? n : S.One);
      if (arg.leadExp().isNegative) throw new SeriesError('Cannot expand an undefined function at infinity');
      const h = new PS(arg.terms.filter((term) => term.e.isPositive), arg.order);
      return this.analytic((w) => new UndefFn(e.name, [w]), arg.coeff(S.Zero), h, n, this.taylorVariable);
    }
    if (e instanceof Hyper) return this.serHyper(e, n);
    if (e instanceof ExtensionExpr && e.name === 'SingularityFunction') {
      const power = at(e.args, 2);
      if (isNegative(power) === true) return PS.constant(S.Zero);
      const shift = add(first(e.args), mul(-1, at(e.args, 1)));
      return isPositive(this.leading(shift).c) === true ? this.ser(pow(shift, power), n) : PS.constant(S.Zero);
    }
    if (e instanceof ExtensionExpr && e.isTaylorExpandable) return this.serTaylor(e, n);
    throw new SeriesError(`cannot expand ${e.toString()}`);
  }

  /**
   * The Taylor series of a function application (SymPy Function._eval_nseries): in its only
   * argument depending on the variable, or in the variable itself when several arguments depend on
   * it; at a singular point the series of its rewrite in terms of tractable functions.
   */
  private serTaylor(e: ExtensionExpr, n: Rational): PS {
    const t = this.t;
    try {
      const dep = e.args.map((a, i) => [a, i] as const).filter(([a]) => a.has(t));
      if (dep.length > 1) return this.analytic((w) => subs(e, [[t, w]]), S.Zero, PS.exact([{ e: S.One, c: S.One }]), n);
      const [g, k] = first(dep);
      const sg = this.ser(g, n.isPositive ? n : S.One);
      if (sg.terms.some((term) => term.e.isNegative && !isZeroCoeff(term.c))) throw new SeriesError('essential singularity');
      const h = new PS(
        sg.terms.filter((x) => x.e.isPositive),
        sg.order,
      );
      return this.analytic((w) => e.withArgs(e.args.map((a, i) => (i === k ? w : a))), sg.coeff(S.Zero), h, n);
    } catch (error) {
      const tractable = e.rewriteSelf('tractable', e.args);
      if (!(error instanceof SeriesError) || tractable === undefined) throw error;
      return this.ser(tractable, n);
    }
  }

  /**
   * hyper(ap, bq, z) with z -> 0: the partial sum of its series in z (SymPy hyper._eval_nseries).
   * A parameter with a pole changes the order of every term: (a)_k*z**k has the order of (a*z)**k.
   */
  private serHyper(e: Hyper, n: Rational): PS {
    const z = e.argument;
    const t = this.t;
    const order = Rational.of(Math.max(Math.ceil(n.value), 1));
    const ez = this.ser(z, order).leadExp();
    if (!ez.isPositive) throw new SeriesError(`cannot expand ${e.toString()}`);
    const [a0] = e.ap;
    // hyper((a,), (), z) = (1 - z)**(-a)
    if (a0?.has(t) && e.ap.length === 1 && e.bq.length === 0) return this.ser(pow(add(1, mul(-1, z)), mul(-1, a0)), n);
    // the (negative) order of the pole of a parameter, 0 when it is finite
    const pole = (p: Expr): Rational => {
      const lead = p.has(t) ? this.ser(p, order).lead()?.e : undefined;
      return lead?.isNegative ? lead : S.Zero;
    };
    const step = [...e.ap.map(pole), ...e.bq.map((b) => numNeg(pole(b)))].reduce((x, y) => numAdd(x, y), ez);
    if (!step.isPositive) throw new SeriesError(`cannot expand ${e.toString()}`);
    // a lower parameter tending to -m (m = 0, 1, ...) has one vanishing factor b + m in (b)_k
    const vanishing = (b: Expr): Rational => {
      const b0 = b.has(t) && pole(b).isZero ? this.ser(b, order).coeff(S.Zero) : S.One;
      return b0 instanceof Rational && b0.isInteger && !b0.isPositive ? this.ser(add(b, mul(-1, b0)), order).leadExp() : S.Zero;
    };
    const lost = e.bq.map(vanishing).reduce((x, y) => numAdd(x, y), S.Zero);
    const K = Math.ceil(numAdd(n, lost).value / step.value);
    const terms: Expr[] = [S.One];
    let c: Expr = S.One;
    for (let k = 1; k <= K; k++) {
      c = mul(c, ...e.ap.map((a) => add(a, k - 1)), ...e.bq.map((b) => pow(add(b, k - 1), -1)), Rational.of(1, k));
      terms.push(mul(c, pow(z, k)));
    }
    return this.ser(add(...terms), n);
  }

  private serMul(factors: readonly Expr[], n: Rational): PS {
    // first pass for the leading exponents, second pass with enough precision
    const firstPass = factors.map((f) => {
      const s = this.ser(f, n);
      return { f, s, lead: s.leadExp() };
    });
    const total = firstPass.reduce((a, { lead }) => numAdd(a, lead), S.Zero);
    const parts = firstPass.map(({ f, s, lead }) => {
      const need = numAdd(n, numNeg(numAdd(total, numNeg(lead))));
      return numCmp(need, s.order) > 0 && numCmp(need, n) > 0 ? this.ser(f, need) : s;
    });
    return parts.reduce((a, b) => a.mul(b)).truncate(n);
  }

  /** b**k for constant k. */
  private serPow(b: Expr, k: Expr, n: Rational): PS {
    let sb = this.ser(b, n);
    let lead = sb.lead();
    if (!lead) {
      // try harder before giving up
      sb = this.ser(b, numAdd(n, Rational.of(6n)));
      lead = sb.lead();
      if (!lead) throw new SeriesError('cannot determine leading term');
    }
    const e0 = lead.e;
    const c0 = lead.c;
    if (k instanceof Rational && k.isInteger && k.p >= 0n && k.p <= 16n) {
      // repeated multiplication with enough precision
      const need = numAdd(n, numMul(Rational.of(1n - k.p), e0));
      const s = numCmp(need, sb.order) > 0 ? this.ser(b, need) : sb;
      let r = PS.constant(S.One);
      for (let i = 0n; i < k.p; i++) r = r.mul(s.from(e0));
      return r.truncate(n);
    }
    // b = c0 t^e0 (1 + u)
    const ke0 = mul(k, e0);
    if (!(ke0 instanceof Rational)) throw new SeriesError('non-rational exponent');
    const rel = numAdd(n, numNeg(ke0)); // relative precision needed for (1+u)^k
    const need = numAdd(e0, rel);
    const s = numCmp(need, sb.order) > 0 ? this.ser(b, need) : sb;
    // (the terms before the leading one have coefficients that are zero but not written as 0: 1 - cos(a)**2 - sin(a)**2)
    const normalized = s.from(e0).scale(pow(c0, -1)).shift(numNeg(e0)).add(PS.constant(S.NegOne)).truncate(rel);
    const u = e0.isNegative && k.equals(-1) ? new PS(normalized.terms.map(({ e, c }) => ({ e, c: expand(c) })), normalized.order) : normalized;
    const d = u.lead()?.e;
    let acc = PS.constant(S.One);
    const infinite = !!(d?.isPositive);
    if (d?.isPositive) {
      let term = PS.constant(S.One);
      let binom: Expr = S.One;
      const J = Math.ceil(rel.value / d.value) + 1;
      for (let j = 1; j <= J; j++) {
        binom = mul(binom, add(k, -(j - 1)), Rational.of(1, j));
        term = term.mul(u).truncate(rel);
        acc = acc.add(term.scale(binom));
      }
    }
    const body = infinite || !u.isExact ? acc.cut(rel) : acc;
    // below the cut of a negative base the power is that of the other branch: c0**k*exp(-2*I*pi*k)
    const c0k = this.belowCutOf(b, c0, e0, u) ? mul(pow(c0, k), pow(S.NegOne, mul(-2, k))) : pow(c0, k);
    return body.scale(c0k).shift(ke0);
  }

  private serExp(g: Expr, n: Rational): PS {
    const sg = this.ser(g, n.isPositive ? n : S.One);
    const poles = sg.terms.filter((term) => term.e.isNegative && !isZeroCoeff(term.c));
    if (poles.length > 0) {
      // (the terms are in increasing order of the exponent: the first is the leading one)
      const pole = first(poles);
      // g -> -oo: exp(g) is smaller than every power of t (SymPy exp._eval_nseries gives O(x**n))
      if (isNegative(pole.c) === true || numericSign(pole.c) < 0) return new PS([], n);
      throw new EssentialSingularity(pole.c);
    }
    const g0 = sg.coeff(S.Zero);
    const h = new PS(
      sg.terms.filter((x) => x.e.isPositive),
      sg.order,
    );
    return this.analytic((w) => exp(w), g0, h, n);
  }

  private serFn(e: Fn, n: Rational): PS {
    const [a, b] = e.args;
    const zeroSeries = this.singularAtZero(e, n);
    if (zeroSeries !== undefined) return zeroSeries;
    if (b !== undefined && a instanceof Rational && b.has(this.t)
      && ((e.name === 'besselj' || e.name === 'besseli') && !(a.isNegative && a.isInteger)
        || !a.isNegative && (e.name === 'besselk' || e.name === 'bessely' && a.isInteger))) {
      const leading = this.leading(b).e;
      if (leading.isPositive && n.isPositive) return this.ser(besselLocalExpansion(e.name, a, b, leading.value, n.value), n).cut(n);
    }
    const asym = this.asymptotic(e, n);
    if (asym !== undefined) return asym;
    // beta(a, b) = gamma(a)*gamma(b)/gamma(a + b)
    if (e.name === 'beta') {
      return this.ser(mul(fn('gamma', [first(e.args)]), fn('gamma', [last(e.args)]), pow(fn('gamma', [add(...e.args)]), -1)), n);
    }
    if (e.args.length > 1) {
      // several arguments: expand in the only one that depends on the variable
      const dep = e.args.map((a, i) => [a, i] as const).filter(([a]) => a.has(this.t));
      if (dep.length !== 1) throw new SeriesError(`cannot expand ${e.name}`);
      const [g, k] = first(dep);
      const sg = this.ser(g, n.isPositive ? n : S.One);
      for (const term of sg.terms) {
        if (term.e.isNegative && !isZeroCoeff(term.c)) throw new SeriesError('essential singularity');
      }
      const g0 = sg.coeff(S.Zero);
      const h = new PS(
        sg.terms.filter((x) => x.e.isPositive),
        sg.order,
      );
      return this.analytic((w) => fn(e.name, e.args.map((a, i) => (i === k ? w : a))), g0, h, n);
    }
    const g = first(e.args);
    if (e.name === 'log') {
      let sg = this.ser(g, n);
      let lead = sg.lead();
      if (!lead) {
        sg = this.ser(g, numAdd(n, Rational.of(6n)));
        lead = sg.lead();
        if (!lead) throw new SeriesError('cannot determine leading term');
      }
      const s = numCmp(numAdd(n, lead.e), sg.order) > 0 ? this.ser(g, numAdd(n, lead.e)) : sg;
      const u = s.from(lead.e).scale(pow(lead.c, -1)).shift(numNeg(lead.e)).add(PS.constant(S.NegOne));
      // below the cut of a negative argument: log(c) - 2*I*pi
      const lc = this.belowCutOf(g, lead.c, lead.e, u) ? add(log(lead.c), mul(-2, S.Pi, S.I)) : log(lead.c);
      const head = PS.constant(add(lc, mul(lead.e, this.L)));
      return head.add(this.analytic((w) => log(add(1, w)), S.Zero, u, n));
    }
    // Inverse functions have algebraic or logarithmic branch points. Their logarithmic
    // identities admit Puiseux expansions there, including when the argument has a pole.
    if (['asin', 'acos', 'atan', 'acot', 'asec', 'acsc', 'asinh', 'acosh', 'atanh', 'acoth', 'asech', 'acsch'].includes(e.name)) {
      const argSeries = this.ser(g, n.isPositive ? n : S.One);
      const at = argSeries.coeff(S.Zero);
      const pole = argSeries.terms.some((term) => term.e.isNegative && !isZeroCoeff(term.c));
      const singular = e.name !== 'acosh' && (['asin', 'acos', 'atanh', 'acosh', 'asec', 'acsc', 'acoth', 'asech'].includes(e.name)
        ? at.key === S.One.key || at.key === S.NegOne.key
        : at.key === S.I.key || at.key === mul(-1, S.I).key);
      if (pole || singular || (['acot', 'asec', 'acsc'].includes(e.name) && isZeroCoeff(at))) {
        const result = this.ser(rewrite(e, 'log'), n);
        return new PS(result.terms.map((term) => ({ e: term.e, c: expand(term.c) })), result.order);
      }
    }
    const sg = this.ser(g, n.isPositive ? n : S.One);
    if (e.name === 'erf' || e.name === 'erfc' || (e.name === 'frac' && this.taylorVariable)) {
      const lead = sg.lead();
      if (lead?.e.isNegative && isReal(g) === true) {
        if (e.name === 'frac') return PS.constant(accumBounds(0, 1)).cut(n);
        const side = isPositive(lead.c) ? 1 : isNegative(lead.c) ? -1 : 0;
        if (side) return PS.constant(Rational.of(e.name === 'erf' ? side : 1 - side)).cut(n);
      }
    }
    for (const term of sg.terms) {
      if (term.e.isNegative && !isZeroCoeff(term.c)) throw new SeriesError('essential singularity');
    }
    const g0 = sg.coeff(S.Zero);
    // sin and cos of an argument that grows like log(x) oscillate without a limit (SymPy: PoleError)
    if ((e.name === 'sin' || e.name === 'cos') && g0.has(this.L)) throw new SeriesError('essential singularity');
    const h = new PS(
      sg.terms.filter((x) => x.e.isPositive),
      sg.order,
    );
    if (e.name === 'abs' || e.name === 're' || e.name === 'im' || e.name === 'arg' || e.name === 'conjugate' || e.name === 'sign') {
      if (h.terms.length === 0) return PS.constant(fn(e.name, [g0]));
      // sign(c*t**e*(1 + o(1))) tends to sign(c); away from 0 a real argument keeps its sign
      if (e.name === 'sign') {
        if (!isZeroCoeff(g0)) {
          if (isReal(g0) === true) return PS.constant(fn('sign', [g0]));
        } else {
          const lc = sg.lead()?.c;
          if (lc !== undefined) return PS.constant(fn('sign', [lc]));
        }
      }
      // abs(g) with g -> 0 along t -> 0+: the sign of the leading coefficient decides
      if (e.name === 'abs' && isReal(g0) === true && !isZeroCoeff(g0) && isReal(g) === true) return sg.scale(fn('sign', [g0]));
      if (e.name === 'abs' && isZeroCoeff(g0)) {
        const lc = sg.lead()?.c;
        if (lc instanceof Rational) return lc.isNegative ? sg.scale(S.NegOne) : sg;
      }
      if (e.name === 'abs' && !isZeroCoeff(g0) && h.terms.every((u) => isReal(u.c) === true)) {
        // |z+h| = |z| sqrt(1 + 2*c*h/|z| + h²/|z|²) for real h and c = Re(sign(z)).
        const radius = fn('abs', [g0]);
        const c = fn('re', [fn('sign', [g0])]);
        let prev: Expr = S.One;
        let curr = c;
        return this.powerSeries((j) => {
          if (j === 0) return radius;
          if (j === 1) return c;
          const next = expand(mul(Rational.of(1, j), add(mul(3 - 2 * j, c, curr), mul(3 - j, prev))));
          prev = curr;
          curr = next;
          return mul(next, pow(radius, 1 - j));
        }, h, n);
      }
      throw new SeriesError(`cannot expand ${e.name}`);
    }
    // floor and ceiling are locally constant: at an integer the side is that of the leading term
    if (e.name === 'floor' || e.name === 'ceiling') {
      const lc = h.lead()?.c;
      if (lc === undefined) return PS.constant(fn(e.name, [g0]));
      const sign = isPositive(lc) ? 1 : isNegative(lc) ? -1 : 0;
      if (!(g0 instanceof Rational && g0.isInteger)) {
        // off the integers floor/ceiling is constant; a symbolic point is not an integer generically, so the
        // value there is the series on both sides (SymPy floor._eval_nseries and ceiling._eval_nseries)
        return PS.constant(fn(e.name, [g0]));
      }
      if (sign === 0) throw new SeriesError(`cannot expand ${e.name}`);
      const up = e.name === 'floor' ? (sign > 0 ? 0 : -1) : sign > 0 ? 1 : 0;
      return PS.constant(add(g0, up));
    }
    // Ei(g) = EulerGamma + log(g) + sum_k g**k/(k*k!) for g -> 0, with log(-g) on the negative real axis,
    // where Ei is real (SymPy Ei._eval_nseries: series(Ei(-x), x) = EulerGamma + log(x) - x + ...,
    // series(Ei(I*x), x) = I*pi/2 + EulerGamma + log(x) + I*x + ...)
    if (e.name === 'Ei' && isZeroCoeff(g0)) {
      const lc = this.leading(g).c;
      const side = isNegative(lc) === true || numericSign(lc) < 0 ? -1 : 1;
      let fact = 1n;
      const sum = this.powerSeries((k) => {
        if (k === 0) return S.Zero;
        fact *= BigInt(k);
        return Rational.of(1n, BigInt(k) * fact);
      }, h, n);
      return PS.constant(S.EulerGamma).add(this.ser(log(mul(side, g)), n)).add(sum);
    }
    // frac(g) = g - floor(g): h plus frac(g0), or plus 1 below an integer (SymPy: series(frac(x), x) = x)
    if (e.name === 'frac') {
      const lc = h.lead()?.c ?? (this.taylorVariable && !h.isExact ? this.leading(add(g, mul(-1, g0))).c : undefined);
      const sign = lc === undefined ? 0 : isPositive(lc) ? 1 : isNegative(lc) ? -1 : 0;
      if (g0 instanceof Rational && g0.isInteger) {
        if (sign === 0) throw new SeriesError('cannot expand frac');
        return sign > 0 ? h : PS.constant(S.One).add(h);
      }
      // (a symbolic g0 could be an integer: frac is continuous from the right; SymPy also gives
      // frac(y) - x for frac(y - x), which is wrong for an integer y)
      const f0 = fn('frac', [g0]);
      if (f0 instanceof Rational || sign > 0) return PS.constant(f0).add(h);
      throw new SeriesError('cannot expand frac');
    }
    // acoth, asech and acsch at 0 (a branch point on their cut): the value on the side of approach,
    // given by the sign of the real leading coefficient of the argument (SymPy _eval_nseries)
    if ((e.name === 'acoth' || e.name === 'asech' || e.name === 'acsch') && isZeroCoeff(g0)) {
      const lc = this.leading(g).c;
      const side = isNum(lc) ? (lc.isPositive ? 1 : -1) : 0;
      if (side === 0) throw new SeriesError(`cannot expand ${e.name}`);
      const ipi = mul(S.I, S.Pi);
      if (e.name === 'acoth') return this.ser(add(fn('atanh', [g]), mul(-side, S.Half, ipi)), n);
      const sq = pow(add(1, mul(e.name === 'asech' ? -1 : 1, pow(g, 2))), S.Half);
      const main = add(log(add(1, sq)), mul(-1, log(mul(side, g))));
      // asech(g) = log(2) - log(-g) + I*pi for g < 0; acsch is odd
      if (e.name === 'asech') return this.ser(side > 0 ? main : add(main, ipi), n);
      return this.ser(side > 0 ? main : mul(-1, main), n);
    }
    // The regular part of zeta(1+h) has Taylor coefficients (-1)^j gamma_j / j!.
    if (e.name === 'zeta' && g0.equals(S.One)) {
      let signedFactorial = 1n;
      const regular = this.powerSeries((j) => {
        if (j === 0) return S.EulerGamma;
        signedFactorial *= -BigInt(j);
        return mul(Rational.of(1n, signedFactorial), fn('stieltjes', [Rational.of(j)]));
      }, h, n);
      return this.ser(pow(add(g, -1), -1), n).add(regular).cut(n);
    }
    // gamma has poles at 0, -1, -2, ...: gamma(u) = gamma(u + 1)/u
    if (e.name === 'gamma' && g0 instanceof Rational && g0.isInteger && !g0.isPositive) {
      return this.ser(mul(fn('gamma', [add(g, 1)]), pow(g, -1)), n);
    }
    // at a pole of a reciprocal or quotient function (cot(0), sec(pi/2)): expand the quotient
    const quot = QUOTIENTS[e.name];
    if (quot !== undefined && fn(e.name, [g0]).key === S.ComplexInfinity.key) {
      const [num, den] = quot;
      return this.ser(mul(num === undefined ? S.One : fn(num, [g]), pow(fn(den, [g]), -1)), n);
    }
    // acosh has infinite derivatives at its branch points 1 and -1: acosh(g) = log(g + sqrt(g - 1)*sqrt(g + 1))
    if (e.name === 'acosh' && g0 instanceof Rational && g0.q === 1n && (g0.p === 1n || g0.p === -1n)) {
      return this.ser(log(add(g, mul(pow(add(g, -1), S.Half), pow(add(g, 1), S.Half)))), n);
    }
    // the derivatives of LambertW at 0 are 0/0 forms: W(h) = sum_{j>=1} (-j)**(j-1)/j! h**j
    if (e.name === 'LambertW' && g0 instanceof Rational && g0.isZero) return this.powerSeries(lambertWCoeff, h, n);
    const taylor = fnTaylorAtZero[e.name];
    if (taylor && g0 instanceof Rational && g0.isZero) return this.powerSeries(taylor, h, n);
    return this.analytic((w) => fn(e.name, [w]), g0, h, n);
  }

  /** Logarithmic and nonintegral special-function series at an argument of positive valuation. */
  private singularAtZero(e: Fn, n: Rational): PS | undefined {
    const name = e.name;
    if (!['Ci', 'Chi', '_eis', '_erfs', 'expint', 'polylog'].includes(name)) return undefined;
    const z = last(e.args);
    if (!z.has(this.t)) return undefined;
    const lead = this.leading(z);
    if ((name === '_eis' && !lead.e.isPositive) || (name === '_erfs' && lead.e.isNegative)) return this.scaledExponentialIntegral(e, n);
    if (!lead.e.isPositive) return undefined;
    const order = first(e.args);
    if (name === 'polylog' && order.has(this.t)) return undefined;
    if (name === 'expint' && !(order instanceof Rational && order.isInteger && order.isPositive)) return undefined;
    if (name === '_erfs') return this.ser(rewrite(e, 'intractable'), n);
    const logarithm = add(S.EulerGamma, log(z));
    const terms: Expr[] = [];
    let factorial = 1n;
    for (let k = 1; k * lead.e.value < n.value; k++) {
      factorial *= BigInt(k);
      if (name === 'polylog') terms.push(mul(pow(z, k), pow(k, mul(-1, order))));
      else if (name === '_eis') terms.push(mul(Rational.of(1n, BigInt(k) * factorial), pow(z, k)));
      else if (k % 2 === 0) terms.push(mul(Rational.of(name === 'Ci' && k % 4 === 2 ? -1n : 1n, BigInt(k) * factorial), pow(z, k)));
    }
    if (name === 'polylog') return this.ser(add(...terms), n).cut(n);
    if (name === '_eis') return this.ser(mul(exp(mul(-1, z)), add(logarithm, ...terms)), n).cut(n);
    if (name === 'expint') {
      terms.length = 0;
      let coefficient: Expr = S.One;
      for (let j = 0; j * lead.e.value < n.value; j++) {
        const k = add(order, -j - 1);
        const factor = k.equals(0) ? add(fn('polygamma', [0, order]), mul(-1, log(z)), order.equals(1) ? S.Zero : mul(S.I, S.Pi)) : pow(k, -1);
        terms.push(mul(coefficient, pow(z, j), factor));
        coefficient = mul(coefficient, Rational.of(-1, j + 1));
      }
      return this.ser(add(...terms), n).cut(n);
    }
    return this.ser(add(logarithm, ...terms), n).cut(n);
  }

  /**
   * Stirling's series of loggamma(g) and the asymptotic series of polygamma(0, g) for an argument
   * g -> +oo (SymPy loggamma._eval_aseries, polygamma._eval_aseries); undefined for other functions.
   */
  private asymptotic(e: Fn, n: Rational): PS | undefined {
    const order = e.name === 'polygamma' ? first(e.args) : undefined;
    const polygamma = order instanceof Rational && order.isInteger && !order.isNegative;
    const digamma = polygamma && order.isZero;
    if (!(e.name === 'loggamma' || polygamma)) return undefined;
    // (the argument depends on t: the first argument of polygamma is 0)
    const g = last(e.args);
    const lead = this.leading(g);
    if (!(lead.e.isNegative && isPositive(lead.c))) return undefined;
    const d = -lead.e.value;
    // terms up to z**(1 - 2K) (loggamma) or z**(-2K) (digamma); the rest is O(z**(-2K - 1))
    const K = Math.max(1, Math.ceil((Math.max(n.value, 1) / d - 1) / 2) + 1);
    if (polygamma && !digamma) {
      let factor = fn('gamma', [order]);
      const terms = [factor, mul(order, factor, S.Half, pow(g, -1))];
      for (let k = 1; k <= K; k++) {
        factor = mul(factor, add(order, 2 * k - 1), add(order, 2 * k - 2), Rational.of(1, 2 * k * (2 * k - 1)));
        terms.push(mul(factor, fn('bernoulli', [2 * k]), pow(g, -2 * k)));
      }
      return this.ser(mul(-1, pow(mul(-1, pow(g, -1)), order), add(...terms)), n).cut(n);
    }
    const terms: Expr[] = digamma ? [log(g), mul(Rational.of(-1n, 2n), pow(g, -1))] : [mul(add(g, Rational.of(-1n, 2n)), log(g)), mul(-1, g), mul(S.Half, log(mul(2, S.Pi)))];
    for (let k = 1; k <= K; k++) {
      const b = fn('bernoulli', [Rational.of(2 * k)]);
      terms.push(digamma ? mul(-1, b, pow(mul(2 * k, pow(g, 2 * k)), -1)) : mul(b, pow(mul(2 * k * (2 * k - 1), pow(g, 2 * k - 1)), -1)));
    }
    return this.ser(add(...terms), n).cut(Rational.of(BigInt(Math.round((2 * K + 1) * d * 1000)), 1000n));
  }

  /**
   * The asymptotic series of exp(-g)*besseli(nu, g) and exp(g)*besselk(nu, g) (the helpers of the
   * Gruntz algorithm, SymPy _besseli and _besselk) for g -> +oo: (2*pi*g)**(-1/2) and (pi/(2*g))**(1/2)
   * times sum_k (+-1)**k*a_k(nu)/g**k, a_k(nu) = (4*nu**2 - 1)*...*(4*nu**2 - (2*k - 1)**2)/(k!*8**k)
   * (Abramowitz and Stegun 9.7.1 and 9.7.2).
   */
  private scaledExponentialIntegral(e: UndefFn | Fn, n: Rational): PS {
    const g = first(e.args);
    const lead = this.leading(g);
    if (lead.e.isZero && e.name === SCALED_EI) {
      // F(z) = exp(-z)*Ei(z) satisfies F'(z) + F(z) = 1/z.
      const center = lead.c;
      const h = this.ser(add(g, mul(-1, center)), n);
      let a: Expr = e instanceof Fn ? fn(e.name, [center]) : new UndefFn(e.name, [center]);
      return this.powerSeries((j) => {
        if (j) a = mul(Rational.of(1, j), add(mul(j % 2 ? 1 : -1, pow(center, -j)), mul(-1, a)));
        return a;
      }, h, n);
    }
    if (!(lead.e.isNegative && (e.name === SCALED_EI ? isReal(lead.c) === true : isPositive(lead.c)))) throw new SeriesError(`cannot expand ${e.name}`);
    // e^-g Ei(g) ~ sum k!/g^(k+1), e^(g^2) erfc(g) ~ sum (-1)^k (1/2)_k/(sqrt(pi)*g^(2k+1)).
    const step = e.name === SCALED_EI ? 1 : 2;
    const K = Math.max(1, Math.ceil(Math.max(n.value, 1) / (-step * lead.e.value)));
    const terms: Expr[] = [];
    let c: Expr = step === 1 ? S.One : pow(S.Pi, Rational.of(-1, 2));
    for (let k = 0; k <= K; k++) {
      terms.push(mul(c, pow(g, -step * k - 1)));
      c = mul(c, step === 1 ? Rational.of(k + 1) : Rational.of(-2 * k - 1, 2));
    }
    const cut = numMul(numNeg(lead.e), Rational.of(step * (K + 1) + 1));
    return this.ser(add(...terms), n).cut(cut);
  }

  private scaledBessel(e: UndefFn, n: Rational): PS {
    const [nu, g] = [first(e.args), last(e.args)];
    const lead = this.leading(g);
    if (!(lead.e.isNegative && isPositive(lead.c))) throw new SeriesError(`cannot expand ${e.name}`);
    const d = -lead.e.value;
    // terms up to g**(-K); the rest is O(g**(-K - 3/2))
    const K = Math.max(1, Math.ceil(Math.max(n.value, 1) / d));
    const besseli = e.name === SCALED_BESSELI;
    const terms: Expr[] = [];
    let c: Expr = S.One;
    for (let k = 0; k <= K; k++) {
      if (k > 0) {
        // (-1)**k*a_k(nu) = rf(1/2 - nu, k)*rf(1/2 + nu, k)/(k!*2**k)
        const j = Rational.of(2 * k - 1, 2);
        c = mul(c, add(j, mul(-1, nu)), add(j, nu), Rational.of(besseli ? 1n : -1n, BigInt(2 * k)));
      }
      terms.push(mul(c, pow(g, -k)));
    }
    const front = besseli ? pow(mul(2, S.Pi, g), Rational.of(-1n, 2n)) : pow(mul(S.Pi, pow(mul(2, g), -1)), S.Half);
    return this.ser(mul(front, add(...terms)), n).cut(Rational.of(BigInt(Math.round((2 * K + 3) * d * 1000)), 2000n));
  }

  /** belowCut for b = c*t**e*(1 + u), with more terms of u when those known do not decide it. */
  private belowCutOf(b: Expr, c: Expr, e: Rational, u: PS): boolean {
    if (isNegative(c) !== true) return false;
    if (belowCut(u) || u.terms.some((t) => !isRealConst(t.c))) return belowCut(u);
    const more = this.ser(b, numAdd(e, Rational.of(4n)));
    return belowCut(more.from(e).scale(pow(c, -1)).shift(numNeg(e)).add(PS.constant(S.NegOne)));
  }

  /** f(g0 + h) = sum_j f^(j)(g0)/j! h^j, h with positive exponents only. */
  private analytic(f: (w: Expr) => Expr, g0: Expr, h: PS, n: Rational, w = new Sym('_w')): PS {
    let deriv = f(w);
    let fact = 1n;
    const value = (d: Expr) => {
      // Substituting a derivative's bound variable must retain Subs(Derivative(...), ...).
      const v = expand(d.subs([[w, g0]]));
      if (v instanceof Special || v.has(S.ComplexInfinity) || v.has(S.NaN)) throw new SeriesError('singular point');
      return v;
    };
    return this.powerSeries((j) => {
      if (j === 0) return value(deriv);
      deriv = deriv.diff(w);
      fact *= BigInt(j);
      return mul(value(deriv), Rational.of(1n, fact));
    }, h, n);
  }

  /** sum_j coeff(j) h^j, h with positive exponents only; coeff is called for j = 0, 1, 2, ... in order. */
  private powerSeries(coeff: (j: number) => Expr, h: PS, n: Rational): PS {
    let acc = PS.constant(coeff(0));
    const d = h.lead()?.e;
    if (!n.isPositive) return acc;
    if (!d) return h.isExact ? acc : acc.cut(minR(n, h.order));
    const J = Math.ceil(n.value / d.value);
    let hp = PS.constant(S.One);
    for (let j = 1; j <= J; j++) {
      hp = hp.mul(h).truncate(n);
      const c = coeff(j);
      if (!(c instanceof Rational && c.isZero)) acc = acc.add(hp.scale(c));
    }
    return acc.cut(minR(n, h.order));
  }

  /** Leading term of e as t -> 0+, searching with increasing precision. */
  leading(e: Expr): Term {
    let n = Rational.of(1n);
    for (let i = 0; i < 6; i++) {
      const s = this.ser(e, n);
      const l = s.lead();
      if (l) return l;
      n = Rational.of(n.p * 2n + 2n);
    }
    throw new SeriesError('leading term not found');
  }
}

