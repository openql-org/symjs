// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Indexed roots of polynomials (SymPy ComplexRootOf / CRootOf).
 */

import { DomainError, InvariantError, NotImplementedError, PolynomialError } from '../core/errors';
import { at, cast, defined, expectType, first, getOrThrow, pair } from '../core/guard';
import { ordered } from '../core/match';
import { gcd as igcd, lcm as ilcm } from '../core/numbers';
import type { Expr, ExprLike } from '../core/nodes';
import { ExtensionExpr, Float, Rational, S, Sym, impl, registerHead } from '../core/nodes';
import { isReal, isZero } from '../core/assumptions';
import { rel } from '../core/logic';
import { isFinite, isImaginary } from '../core/public';
import { add, mul, pow, sympify } from '../core/ops';
import { freeSymbols } from '../core/traverse';
import { callableClass } from '../core/callable';
import { asRealImag } from '../core/methods';
import type { Truth } from '../core/truth';
import { toRational } from '../numeric/mpf';
import { nroots } from './nroots';
import type { ComplexInterval } from './rootisolation';
import { RealInterval, isolateComplexRootsSqf, isolateRealRoots } from './rootisolation';
import { GeneratorsNeeded } from './polyerrors';
import { Poly, rootHooks } from './sympoly';
import { preprocessRootCoefficients } from './poly';
import { PureKeyDict } from './pure-key-dict';
import { cancel } from '../simplify/rational';

/**
 * The index-th root of a polynomial with rational coefficients (SymPy
 * CRootOf): real roots come first in increasing order, then the non-real
 * roots in the order of their isolating rectangles (by lower-left corner),
 * each conjugate pair with the negative imaginary part first.
 */
class CRootOfNode extends ExtensionExpr {
  readonly index: number;
  constructor(poly: Expr, index: number | Rational) {
    const i = typeof index === 'number' ? index : Number(index.p);
    super('CRootOf', [poly, Rational.of(i)]);
    this.index = i;
  }
  override freeSymbolsSelf(): ReadonlySet<Sym> {
    return new Set();
  }
  override get isNumber(): boolean {
    return true;
  }
  get isAlgebraic(): boolean {
    return true;
  }
  get isImaginary(): boolean {
    if (this.isRealRoot) return false;
    const interval = this.getInterval();
    return interval.ax.p * interval.bx.p <= 0n;
  }
  override diffSelf(): Expr {
    return S.Zero;
  }
  /**
   * The conjugate root: a real root itself, a nonreal root the other member of its conjugate pair.
   *
   * @returns The conjugate root.
   * @see SymPy `sympy.polys.rootoftools.ComplexRootOf._eval_conjugate`
   */
  override conjugateSelf(): Expr {
    if (this.isRealRoot) return this;
    // the member with the negative imaginary part comes first in each pair
    return new CRootOfNode(this.poly, this.index + (this.getInterval().by.p <= 0n ? 1 : -1));
  }
  static realRoots(p: Poly): Expr[] {
    return p.realRoots({ radicals: false });
  }
  get poly(): Expr {
    return at(this.args, 0);
  }
  withArgs(args: readonly Expr[]): Expr {
    const [poly, index] = pair(args);
    if (!(index instanceof Rational)) throw new InvariantError('CRootOf index is not a Rational');
    return new CRootOf(poly, index);
  }
  override printStr(print: (e: Expr) => string): string {
    return `CRootOf(${print(this.poly)}, ${this.index})`;
  }
  override printLatex(print: (e: Expr) => string): string {
    return `\\operatorname{CRootOf} {\\left(${print(this.poly)}, ${this.index}\\right)}`;
  }
  /** The generator of the polynomial. */
  get gen(): Sym {
    return first([...freeSymbols(this.poly)].filter((s) => s instanceof Sym));
  }
  override subsSelf(old: Expr): Expr | undefined {
    // The polynomial generator is bound, not an unknown in the root's value.
    return old.key === this.gen.key ? this : undefined;
  }
  /**
   * The numerical roots of each polynomial, per precision, computed from certified
   * isolating intervals and cached for all indices.
   */
  private static readonly rootValues = new Map<string, Map<number,Expr>>();
  /** The number of root lists kept; the oldest is dropped beyond it. */
  static readonly rootValuesLimit = 256;
  private static readonly approximations = new Map<string,readonly Expr[]>();
  override numericValue(dps: number): Expr | undefined {
    const key = `${dps}:${this.poly.key}`;
    let rs = CRootOfNode.rootValues.get(key);
    if (rs === undefined) {
      rs = new Map();
      if (CRootOfNode.rootValues.size >= CRootOfNode.rootValuesLimit) {
        const oldest=first([...CRootOfNode.rootValues.keys()]);
        CRootOfNode.rootValues.delete(oldest);CRootOfNode.approximations.delete(oldest);
      }
      CRootOfNode.rootValues.set(key, rs);
    }
    let value = rs.get(this.index);
    if(value === undefined){
      if(this.isRealRoot){
        const saved=CRootOfNode.realIntervals.get(this.key);
        value=this.evalRational(undefined,undefined,{n:dps}).evalf(dps);
        if(saved===undefined)CRootOfNode.realIntervals.delete(this.key);
        else CRootOfNode.realIntervals.set(this.key,saved);
      }
      else {
        const iv=this.getInterval();
        const q=(v:Expr):Rational=>v instanceof Float?Rational.of(...toRational(v.mpf)):expectType(v,(r):r is Rational=>r instanceof Rational,'numeric root component');
        const inside=(x:Rational,a:Rational,b:Rational):boolean=>a.p*x.q<=x.p*a.q&&x.p*b.q<=b.p*x.q;
        for(let precision=dps+5;value===undefined;precision*=2){
          const candidates=CRootOfNode.approximations.get(key)??nroots(Poly.from(this.poly,[this.gen]),precision);
          const matches=candidates.filter((z)=>{const [re,im]=asRealImag(z);return inside(q(re),iv.ax,iv.bx)&&inside(q(im),iv.ay,iv.by);});
          if(matches.length===1){value=first(matches).evalf(dps);CRootOfNode.approximations.set(key,candidates);}
          else CRootOfNode.approximations.delete(key);
        }
      }
      rs.set(this.index,defined(value));
    }
    return value;
  }
  /** Clear the cached root values and isolating intervals (SymPy CRootOf.clear_cache). */
  static clearCache(): void {
    CRootOfNode.rootValues.clear();
    CRootOfNode.approximations.clear();
    CRootOfNode.realIntervals.clear();
    realsCache.clear();
    complexesCache.clear();
  }
  /** Check for cached isolation data without computing any intervals. */
  hasCachedIsolation(kind: 'real' | 'complex'): boolean {
    const cache = kind === 'real' ? realsCache : complexesCache;
    return cache.has(this.rootFactor.expr);
  }
  /** Numerical approximation at n decimal digits. */
  evalApprox(n: number | Rational): Expr {
    return defined(this.numericValue(n instanceof Rational ? n.toNumber() : n));
  }
  /** The polynomial of the root, primitive over ZZ (SymPy's PurePoly). */
  private get rootFactor(): Factor {
    return factorOf(this.poly, this.gen);
  }
  /** The number of real roots of the polynomial (SymPy len(_reals_cache[poly])). */
  private get realCount(): number {
    return realCountOf(this.rootFactor);
  }
  /** The isolating rectangle of a non-real root (SymPy _get_interval). */
  private getInterval(): ComplexInterval {
    const f = this.rootFactor;
    const ivs = complexesCache.get(f.expr) ?? getComplexes([f]).map(([u]) => u);
    return at(ivs, this.index - this.realCount);
  }
  /** Store a refined rectangle (SymPy _set_interval). */
  private setInterval(iv: ComplexInterval): void {
    complexesCache.getItem(this.rootFactor.expr)[this.index - this.realCount] = iv;
  }
  private static readonly realIntervals = new Map<string, RealInterval>();
  /** The isolating interval of a real root, with its refinement state (SymPy _get_interval). */
  private getRealInterval(): RealInterval {
    const cached = CRootOfNode.realIntervals.get(this.key);
    if (cached) return cached;
    return at(realIntervalsOf(this.rootFactor), this.index);
  }
  /**
   * Rational approximation within dx of the real part and dy (default dx) of the imaginary part,
   * or else to n digits (SymPy eval_rational); the refined isolating interval is kept for later calls.
   */
  evalRational(dx?: ExprLike, dy?: ExprLike, opts: { n?: number | Rational } = {}): Expr {
    const n = opts.n instanceof Rational ? opts.n.toNumber() : opts.n ?? 15;
    if (!Number.isInteger(n) || n < 0) throw new RangeError('precision must be a nonnegative integer');
    const tx = tolerance(dx);
    const ty = dy === undefined ? tx : tolerance(dy);
    if (!this.isRealRoot) return this.evalRationalComplex(tx, ty, n);
    // the relative tolerance 10**-(n + 2) when no tolerance is given
    const rtol = (c: Rational): Rational => qabs(Rational.of(c.p, c.q * 10n ** BigInt(n + 2)));
    let interval = this.getRealInterval();
    // an exact rational root has an interval of width zero
    while (interval.dx.isPositive) {
      interval = interval.refineSize(tx ?? rtol(interval.center));
      if (tx !== undefined || qlt(interval.dx, rtol(interval.center))) break;
    }
    CRootOfNode.realIntervals.set(this.key, interval);
    return interval.center;
  }
  /** SymPy eval_rational for a non-real root: bisection of its isolating rectangle. */
  private evalRationalComplex(tx: Rational | undefined, ty: Rational | undefined, n: number): Expr {
    // the relative tolerance 10**-(n + 2) when no tolerance is given
    const rtol = (c: Rational): Rational => qabs(Rational.of(c.p, c.q * 10n ** BigInt(n + 2)));
    let interval = this.getInterval();
    const imaginary = interval.ax.p * interval.bx.p <= 0n;
    let re: Rational;
    let im: Rational;
    for (;;) {
      const [dx, dy] = tx === undefined ? [imaginary ? S.One : rtol(interval.center[0]), rtol(interval.center[1])] : [tx, defined(ty)];
      interval = interval.refineSize(dx, dy);
      [re, im] = interval.center;
      if (imaginary) re = S.Zero;
      if (tx !== undefined || ((imaginary || qlt(interval.dx, rtol(re))) && qlt(interval.dy, rtol(im)))) break;
    }
    this.setInterval(interval);
    return add(re, mul(S.I, im));
  }
  /** Is this root real? (the real roots come first) */
  get isRealRoot(): boolean {
    return this.index < this.realCount;
  }
  /**
   * Tests whether the root index lies among the real roots, which precede all nonreal roots.
   *
   * @see SymPy `sympy.polys.rootoftools.ComplexRootOf.is_real`
   */
  override isRealSelf(): boolean {
    return this.isRealRoot;
  }
  /**
   * Decides whether a number equals this root: it must be a root of the polynomial, agree with
   * the root being real or imaginary, and lie in the isolating interval.
   *
   * @param rhs - The other side of the equality.
   * @returns The truth of the equality, `'unknown'` when it is not decided.
   * @see SymPy `sympy.polys.rootoftools._eval_is_eq`
   */
  evalIsEq(rhs: Expr): Truth {
    if (rhs instanceof CRootOfNode) return this.key === rhs.key;
    if (!rhs.isNumber) return 'unknown';
    if (isFinite(rhs) !== true) return false;
    if (isZero(this.poly.subs(this.gen, rhs)) === false) return false;
    // the realness of a number decided in both directions must agree with the root's
    const known = [isReal(rhs), isImaginary(rhs)].map((t) => (t === 'unknown' ? undefined : t));
    if (!known.includes(undefined) && (known[0] !== this.isRealRoot || known[1] !== this.isImaginary)) return false;
    const [re, im] = asRealImag(rhs);
    const le = (a: Expr, b: Expr): boolean | undefined => {
      const t = rel('Le', a, b);
      return t === S.true ? true : t === S.false ? false : undefined;
    };
    let tests: (boolean | undefined)[];
    if (this.isRealRoot) {
      const { a, b } = this.getRealInterval();
      tests = [isZero(im), le(a, rhs), le(rhs, b)];
    } else {
      const i = this.getInterval();
      tests = [le(i.ax, re), le(re, i.bx), le(i.ay, im), le(im, i.by)];
    }
    return tests.includes(false) ? false : tests.includes(undefined) ? 'unknown' : true;
  }
}

const previousRelation = impl.relational?.bind(impl);
impl.relational = (op, a, b) => {
  if (op === 'Eq' || op === 'Ne') {
    const v = a instanceof CRootOfNode ? a.evalIsEq(b) : b instanceof CRootOfNode ? b.evalIsEq(a) : 'unknown';
    if (v !== 'unknown') return v === (op === 'Eq') ? S.true : S.false;
  }
  return previousRelation?.(op, a, b);
};

/** An irreducible polynomial over ZZ, primitive with a positive leading coefficient (SymPy's PurePoly of a factor). */
interface Factor {
  dense: bigint[];
  key: string;
  expr: Expr;
}

const qabs = (r: Rational): Rational => (r.p < 0n ? Rational.of(-r.p, r.q) : r);
const qlt = (a: Rational, b: Rational): boolean => a.p * b.q < b.p * a.q;

/** A tolerance of eval_rational: a Rational, or a Float by its decimal digits (SymPy Rational(str(dx))). */
function tolerance(v: ExprLike | undefined): Rational | undefined {
  if (v === undefined) return undefined;
  const e = sympify(v);
  const t = e instanceof Float ? decimalRational(e.toString()) : e;
  if (!(t instanceof Rational) || !t.isPositive) throw new RangeError('tolerance must be positive and rational');
  return t;
}

/** The value of a decimal numeral such as 0.100000000000000 or 1.00000000000000e-8. */
function decimalRational(s: string): Rational {
  const [mantissa = '', exp = '0'] = s.split('e');
  const [int = '', frac = ''] = mantissa.split('.');
  const e = Number(exp) - frac.length;
  const digits = BigInt(`${int}${frac}`);
  return Rational.of(digits * 10n ** BigInt(Math.max(e, 0)), 10n ** BigInt(Math.max(-e, 0)));
}

function primitiveIntegerCoefficients(poly: Poly): bigint[] {
  const cs = poly.allCoeffs().map((c) => expectType(c, (v): v is Rational => v instanceof Rational, 'coefficient'));
  const den = cs.reduce((l, c) => ilcm(l, c.q), 1n);
  const ints = cs.map((c) => (c.p * den) / c.q);
  const g = ints.reduce((a, c) => igcd(a, c), 0n) * (first(ints) < 0n ? -1n : 1n);
  return ints.map((c) => c / g);
}

function factorOf(poly: Expr, gen: Sym): Factor {
  const dense = primitiveIntegerCoefficients(Poly.from(poly, [gen]));
  const d = dense.length - 1;
  return { dense, key: dense.join(','), expr: add(...dense.map((c, i) => mul(Rational.of(c), pow(gen, d - i)))) };
}

/** SymPy _complexes_cache: the isolating rectangles of the non-real roots of irreducible polynomials. */
const complexesCache = new PureKeyDict<ComplexInterval[]>();

const realsCache = new PureKeyDict<RealInterval[]>();

function realIntervalsOf(factor: Factor): RealInterval[] {
  const cached = realsCache.get(factor.expr);
  if (cached !== undefined) return cached;
  const intervals = isolateRealRoots([[factor.dense, 1]])
    .map(([[a, b]]) => RealInterval.fromInterval(factor.dense, a, b));
  realsCache.set(factor.expr, intervals);
  return intervals;
}

const realCountOf = (factor: Factor): number => realIntervalsOf(factor).length;

/** The number of imaginary roots of an irreducible polynomial (SymPy _imag_count_of_factor). */
function imagCount(dense: readonly bigint[]): number {
  const d = dense.length - 1;
  if (dense.some((c, i) => c !== 0n && (d - i) % 2 === 1)) return 0;
  // the real roots of f(I*y)
  return isolateRealRoots([[dense.map((c, i) => ((d - i) % 4 === 2 ? -c : c)), 1]]).length;
}

/**
 * Counts the nonzero roots on the imaginary axis of a rational univariate polynomial,
 * including multiplicities.
 */
export function countImaginaryRoots(poly: Poly): number {
  if (poly.gens.length !== 1 || (poly.domain !== 'ZZ' && poly.domain !== 'QQ') || poly.isZero) {
    throw new DomainError('expected a nonzero univariate polynomial over ZZ or QQ');
  }
  return poly.factorList()[1].reduce(
    (total, [factor, multiplicity]) => total + multiplicity * imagCount(primitiveIntegerCoefficients(factor)),
    0,
  );
}

/**
 * The isolating rectangles of the non-real roots of irreducible polynomials,
 * pairwise disjoint, off the imaginary axis unless the root is imaginary and
 * off the real axis, grouped by polynomial in SymPy's ordered() order (SymPy
 * _get_complexes, _complexes_sorted, _refine_complexes, _refine_imaginary);
 * updates the cache.
 */
function getComplexes(factors: Factor[]): [ComplexInterval, Factor][] {
  const byExpr = new Map(factors.map((f) => [f.expr.key, f]));
  const fs = ordered(factors.map((f) => f.expr)).map((e) => getOrThrow(byExpr, e.key));
  const complexes = fs.flatMap((f) => (complexesCache.get(f.expr) ?? isolateComplexRootsSqf(f.dense)).map((u): [ComplexInterval, Factor] => [u, f]));
  for (let i = 0; i < complexes.length; i++) {
    let [u, f] = at(complexes, i);
    for (let j = i + 1; j < complexes.length; j++) {
      let [v, g] = at(complexes, j);
      [u, v] = u.refineDisjoint(v);
      complexes[j] = [v, g];
    }
    complexes[i] = [u, f];
  }
  // refine until the real parts are unambiguously positive or negative, except for imaginary roots
  const offImaginaryAxis = (u: ComplexInterval) => u.ax.p * u.bx.p > 0n;
  const out: [ComplexInterval, Factor][] = [];
  for (const f of fs) {
    const group = complexes.filter(([, g]) => g === f).map(([u]) => u);
    const nimag = imagCount(f.dense);
    if (nimag === 0) {
      for (const [i, u] of group.entries()) {
        let v = u;
        while (!offImaginaryAxis(v)) v = v.refine();
        group[i] = v;
      }
    } else {
      // all but nimag rectangles leave the imaginary axis (at least one pass, as in SymPy)
      let potential = group.map((_, i) => i);
      do {
        potential = potential.filter((i) => {
          if (offImaginaryAxis(at(group, i))) return false;
          // SymPy also skips rectangles of zero width, which the bisection never makes
          group[i] = at(group, i).refine();
          return true;
        });
      } while (potential.length !== nimag);
    }
    for (const u of group) out.push([u, f]);
  }
  // the imaginary parts off the real axis
  for (const [i, [u0, f]] of out.entries()) {
    let u = u0;
    while (u.ay.p * u.by.p <= 0n) u = u.refine();
    out[i] = [u, f];
  }
  for (const f of fs) complexesCache.set(f.expr, out.filter(([, g]) => g === f).map(([u]) => u));
  return out;
}

/** Options of indexed roots (rootof uses radicals by default, CRootOf does not). */
export interface RootOfOptions {
  /** Whether to express an indexed root in radicals when possible. */
  radicals?: boolean;
}

/**
 * Selects an indexed polynomial root, retaining irreducible nontrivial factors as isolated-root
 * expressions.
 *
 * @param f - Polynomial to operate on.
 * @param index - Zero-based index.
 * @param opts - Set `radicals` to allow explicit radical expressions.
 * @returns The indexed root as a radical expression when available, or as an isolated algebraic root.
 * @throws PolynomialError when the polynomial does not have a single symbol generator or the polynomial is constant.
 * @throws RangeError when the root index is outside the degree range.
 * @throws NotImplementedError when root counting is unavailable over the coefficient domain.
 * @see SymPy `sympy.polys.rootoftools.rootof`
 * @example
 * ```ts
 * import { ex, rootof } from '@symjs/symjs';
 *
 * rootof(ex`x**3 - x - 1`, 0); // => CRootOf(x**3 - x - 1, 0)
 * ```
 */
export function rootOf(f: ExprLike | Poly, index: number | Rational, opts: RootOfOptions = {}): Expr {
  let p = f instanceof Poly ? f : Poly.from(sympify(f));
  if (!p.gens.length) throw new GeneratorsNeeded('rootof requires a polynomial generator');
  if (!(f instanceof Poly) && p.isMultivariate) {
    const generators = p.gens.filter((g) => !g.isNumber);
    if (generators.length === 1) p = Poly.from(p.asExpr(), generators);
  }
  if (p.gens.length !== 1 || !(p.gens[0] instanceof Sym)) throw new PolynomialError('rootof requires one Symbol generator');
  if (p.domain === 'RR') p = p.toExact();
  const deg = p.degree(), i = index instanceof Rational ? index.toNumber() : index;
  if (deg <= 0) throw new PolynomialError('Cannot construct CRootOf for a constant polynomial');
  if (!Number.isInteger(i) || i < -deg || i >= deg) throw new RangeError(`rootof: index ${i} out of range`);
  const radicals = opts.radicals ?? true;
  if (p.domain === 'ZZ_I' || p.domain === 'QQ_I') throw new NotImplementedError(`root counting not supported over ${p.domain}`);
  if (!['ZZ', 'QQ'].includes(p.domain)) {
    const lead = p.LC();
    const normalized = p.allCoeffs().map((c) => cancel(mul(c, pow(lead, -1))));
    if (normalized.every((c) => c instanceof Rational)) p = Poly.fromList(normalized, p.gens);
  }
  if (radicals && !['ZZ', 'QQ'].includes(p.domain) && (deg <= 2 || p.length() === 2)) {
    const rr = p.roots();
    return at(rr, i < 0 ? deg + i : i);
  }
  if (p.domain === 'EX') throw new NotImplementedError('root counting not supported over EX');
  const rank = i < 0 ? deg + i : i;
  try {
    if (!radicals && deg > 1 && ['ZZ', 'QQ'].includes(p.domain)) {
      const primitive = p.clearDenoms(true)[1].primitive()[1];
      const coefficients = new Map(primitive.termList.map(({ monom, coeff }) => [first(monom), coeff]));
      if (!preprocessRootCoefficients(coefficients)) {
        const gen = cast(p.gen, Sym);
        const factors = primitive.factorList()[1];
        const [, multiplicity] = first(factors);
        if (factors.length > 1 || multiplicity > 1) {
          const indexed = factors.map(([factor, multiplicity]) => [factorOf(factor.asExpr(), gen), multiplicity] as const);
          const realCount = indexed.reduce((count, [factor, multiplicity]) => count + multiplicity * realCountOf(factor), 0);
          if (rank >= realCount) getComplexes(indexed.map(([factor]) => factor));
        }
      }
    }
    return at(p.allRoots({ radicals }), rank);
  } catch (error) {
    if (error instanceof DomainError) throw new NotImplementedError(`root counting not supported over ${p.domain}`);
    throw error;
  }
}

/**
 * Selects a polynomial root by index, evaluating on a function call and preserving an unevaluated node
 * with `new`.
 *
 * @param f - Polynomial to operate on.
 * @param index - Zero-based index.
 * @param opts - Set `radicals` to allow explicit radical expressions.
 * @returns An indexed root of a univariate polynomial, using an isolating interval or rectangle.
 * @see SymPy `sympy.polys.rootoftools.ComplexRootOf`
 * @example
 * ```ts
 * import { CRootOf, ex } from '@symjs/symjs';
 *
 * CRootOf(ex`x**3 - x - 1`, 0); // => CRootOf(x**3 - x - 1, 0)
 * ```
 */
export const CRootOf = callableClass(CRootOfNode, (f: ExprLike | Poly, index: number | Rational, opts: RootOfOptions = {}): Expr => rootOf(f, index, { radicals: false, ...opts }));
registerHead(CRootOfNode, CRootOf);
export type CRootOf = CRootOfNode;
/**
 * Selects a real or complex root of a univariate polynomial by index.
 *
 * @param f - Polynomial to operate on.
 * @param index - Zero-based index.
 * @param opts - Set `radicals` to allow explicit radical expressions.
 * @returns The indexed root.
 * @see SymPy `sympy.polys.rootoftools.ComplexRootOf`
 * @example
 * ```ts
 * import { ComplexRootOf, ex } from '@symjs/symjs';
 *
 * ComplexRootOf(ex`x**3 - x - 1`, 0); // => CRootOf(x**3 - x - 1, 0)
 * ```
 */
export const ComplexRootOf = CRootOf;
export type ComplexRootOf = CRootOfNode;
/**
 * Selects a polynomial root by index, using radicals when available.
 *
 * @param f - Polynomial to operate on.
 * @param index - Zero-based index.
 * @param opts - Set `radicals` to allow explicit radical expressions.
 * @returns The selected root expression.
 * @see SymPy `sympy.polys.rootoftools.RootOf`
 * @example
 * ```ts
 * import { RootOf, ex } from '@symjs/symjs';
 *
 * RootOf(ex`x**3 - x - 1`, 0); // => CRootOf(x**3 - x - 1, 0)
 * ```
 */
export const RootOf = callableClass(CRootOfNode, rootOf);
export type RootOf = CRootOfNode;

rootHooks.crootof = (e, i) => new CRootOf(e, i);
