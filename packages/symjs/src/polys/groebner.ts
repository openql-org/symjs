// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Groebner bases (Buchberger's algorithm with reduction) over the
 * rationals for lex, grlex and grevlex orders, multivariate division and
 * ideal membership (SymPy groebner / GroebnerBasis).
 */

import { NotImplementedError, PolynomialError } from '../core/errors';
import { at, defined } from '../core/guard';
import type { ExprLike } from '../core/nodes';
import { Add, Constant, Dummy, Expr, Mul, Pow, Rational, Rel, S, Sym, impl } from '../core/nodes';
import { add, mul, pow, sympify } from '../core/ops';
import { xreplace } from '../core/traverse';
import { str } from '../printing/str';
import { cancel, fraction } from '../simplify/rational';
import { mlcm } from './mpoly';
import { Poly, sortGens, type PolyConstructionOptions } from './sympoly';
import { matrixFglmBasis, type FglmRing } from './fglmtools';
import type { OrderLike, PolyRing } from './rings';
import { ComputationFailed } from './polyerrors';
import { isSym, splitVariadic, type Variadic } from '../core/variadic';

/** A supported monomial order for Gröbner basis calculations. */
export type MonomialOrder = 'lex' | 'grlex' | 'grevlex';
/**
 * Coefficient-domain options for a Gröbner basis. `method` selects the algorithm and `polys` requests polynomial objects during iteration.
 */
export type GroebnerOptions = PolyConstructionOptions & { method?: string; polys?: boolean };
/** @internal Ring-backed computation for callers of the polynomial entry point. */
export type CoefficientGroebner = (polys: readonly Poly[], gens: readonly Sym[], order: MonomialOrder, opts: GroebnerOptions) => GroebnerBasis;

type Monom = number[];
/** Sparse polynomial: monomial key -> [monomial, coefficient (a rational or a rational function of parameters)]. */
type SP = Map<string, [Monom, Expr]>;

const mkey = (m: Monom) => m.join(',');

function cmpMonom(a: Monom, b: Monom, order: MonomialOrder): number {
  // monomials of one polynomial ring have the same length
  const lex = (x: Monom, y: Monom) => {
    for (let i = 0; i < x.length - 1; i++) {
      const d = at(x, i) - at(y, i);
      if (d !== 0) return d;
    }
    return at(x, -1) - at(y, -1);
  };
  if (order === 'lex') return lex(a, b);
  const da = a.reduce((s, v) => s + v, 0);
  const db = b.reduce((s, v) => s + v, 0);
  if (da !== db) return da - db;
  if (order === 'grlex') return lex(a, b);
  // grevlex: the smaller last differing exponent wins
  let i = a.length - 1;
  while (i > 0 && at(a, i) === at(b, i)) i--;
  return at(b, i) - at(a, i);
}

const radd = (a: Rational, b: Rational): Rational => Rational.of(a.p * b.q + b.p * a.q, a.q * b.q);
const rmul = (a: Rational, b: Rational): Rational => Rational.of(a.p * b.p, a.q * b.q);
const rdiv = (a: Rational, b: Rational): Rational => Rational.of(a.p * b.q, a.q * b.p);
// coefficients of the fraction field: rationals directly, other ones normalized by cancel
const cadd = (a: Expr, b: Expr): Expr => (a instanceof Rational && b instanceof Rational ? radd(a, b) : cancel(add(a, b)));
const cmul = (a: Expr, b: Expr): Expr => (a instanceof Rational && b instanceof Rational ? rmul(a, b) : cancel(mul(a, b)));
const cdiv = (a: Expr, b: Expr): Expr => (a instanceof Rational && b instanceof Rational ? rdiv(a, b) : cancel(mul(a, pow(b, -1))));
const isZeroC = (c: Expr): boolean => c instanceof Rational && c.isZero;

function leadOrUndefined(p: SP, order: MonomialOrder): [Monom, Expr] | undefined {
  let best: [Monom, Expr] | undefined;
  for (const t of p.values()) if (!best || cmpMonom(t[0], best[0], order) > 0) best = t;
  return best;
}

/** The leading term of a nonzero polynomial. */
const lead = (p: SP, order: MonomialOrder): [Monom, Expr] => defined(leadOrUndefined(p, order), 'leading term');

function addTerm(p: SP, m: Monom, c: Expr): void {
  const k = mkey(m);
  const cur = p.get(k);
  const v = cur ? cadd(cur[1], c) : c;
  if (isZeroC(v)) p.delete(k);
  else p.set(k, [m, v]);
}

/** p - c * x^m * q */
function subMul(p: SP, c: Expr, m: Monom, q: SP): SP {
  const out: SP = new Map(p);
  for (const [qm, qc] of q.values()) addTerm(out, qm.map((e, i) => e + at(m, i)), cmul(cmul(c, qc), S.NegOne));
  return out;
}

const divides = (a: Monom, b: Monom) => a.every((e, i) => e <= at(b, i));

/** Full reduction of p by G: [quotients, remainder]. */
function divide(p0: SP, G: SP[], order: MonomialOrder): [SP[], SP] {
  let p: SP = new Map(p0);
  const qs: SP[] = G.map(() => new Map());
  const r: SP = new Map();
  while (p.size) {
    const [lm, lc] = lead(p, order);
    let done = false;
    for (const [i, g] of G.entries()) {
      const [gm, gc] = lead(g, order);
      if (divides(gm, lm)) {
        const m = lm.map((e, j) => e - at(gm, j));
        const c = cdiv(lc, gc);
        addTerm(defined(qs[i]), m, c);
        p = subMul(p, c, m, g);
        done = true;
        break;
      }
    }
    if (!done) {
      addTerm(r, lm, lc);
      p.delete(mkey(lm));
    }
  }
  return [qs, r];
}

function spoly(f: SP, g: SP, order: MonomialOrder): SP {
  const [fm, fc] = lead(f, order);
  const [gm, gc] = lead(g, order);
  const l = fm.map((e, i) => Math.max(e, at(gm, i)));
  const shift = l.map((e, i) => e - at(fm, i));
  let out: SP = new Map();
  for (const [m, c] of f.values()) addTerm(out, m.map((e, i) => e + at(shift, i)), cdiv(c, fc));
  out = subMul(out, cdiv(S.One, gc), l.map((e, i) => e - at(gm, i)), g);
  return out;
}

function monic(p: SP, order: MonomialOrder): SP {
  const [, lc] = lead(p, order);
  const out: SP = new Map();
  for (const [m, c] of p.values()) out.set(mkey(m), [m, cdiv(c, lc)]);
  return out;
}

function fromExpr(e: Expr, gens: readonly Expr[]): SP {
  const p = Poly.from(e, gens);
  const out: SP = new Map();
  for (const [m, c] of p.terms()) if (!isZeroC(c)) out.set(mkey(m), [m, c]);
  return out;
}

function toExpr(p: SP, gens: readonly Expr[]): Expr {
  return add(...[...p.values()].map(([m, c]) => mul(c, ...gens.map((g, i) => pow(g, defined(m[i], 'exponent'))))));
}

/** Reduced Groebner basis (monic over QQ). */
function buchberger(F: SP[], order: MonomialOrder): SP[] {
  let G = F.filter((f) => f.size).map((f) => monic(f, order));
  const pairs: [number, number][] = [];
  for (let i = 0; i < G.length; i++) for (let j = 0; j < i; j++) pairs.push([j, i]);
  while (pairs.length) {
    const [i, j] = defined(pairs.shift());
    const gi = defined(G[i]);
    const gj = defined(G[j]);
    const [li] = lead(gi, order);
    const [lj] = lead(gj, order);
    // Buchberger's first criterion: coprime leading monomials
    if (li.every((e, k) => e === 0 || lj[k] === 0)) continue;
    const [, r] = divide(spoly(gi, gj, order), G, order);
    if (r.size) {
      G.push(monic(r, order));
      for (let k = 0; k < G.length - 1; k++) pairs.push([k, G.length - 1]);
    }
  }
  // minimize
  G = G.filter((g, i) => {
    const [lg] = lead(g, order);
    return !G.some((h, j) => {
      if (j === i) return false;
      const [lh] = lead(h, order);
      return divides(lh, lg) && (mkey(lh) !== mkey(lg) || j < i);
    });
  });
  // reduce
  G = G.map((g, i) => monic(divide(g, G.filter((_, j) => j !== i), order)[1], order));
  return G.sort((a, b) => cmpMonom(lead(b, order)[0], lead(a, order)[0], order));
}

/** Polynomial adapter that keeps FGLM independent of the heavier PolyRing implementation. */
class FglmElement {
  constructor(readonly polynomial: SP, readonly order: MonomialOrder) {}
  get LM(): Monom { return lead(this.polynomial, this.order)[0]; }
  get isZero(): boolean { return this.polynomial.size === 0; }
  terms(): [Monom, Expr][] { return [...this.polynomial.values()]; }
  rem(divisors: readonly FglmElement[]): FglmElement {
    return new FglmElement(divide(this.polynomial, divisors.map((g) => g.polynomial), this.order)[1], this.order);
  }
  sub(other: FglmElement): FglmElement {
    const p = new Map(this.polynomial);
    for (const [m, c] of other.polynomial.values()) addTerm(p, m, cmul(S.NegOne, c));
    return new FglmElement(p, this.order);
  }
  monic(): FglmElement { return new FglmElement(monic(this.polynomial, this.order), this.order); }
}

function fglmOrder(order: OrderLike): MonomialOrder {
  const name = typeof order === 'string' ? order : order.alias;
  if (name !== 'lex' && name !== 'grlex' && name !== 'grevlex') throw new PolynomialError(`Unsupported monomial order: ${name}`);
  return name;
}

function fglmRing(gens: readonly Sym[], order: MonomialOrder): FglmRing<FglmElement> {
  const zero = gens.map(() => 0);
  const fromDict = (terms: Iterable<readonly [readonly number[], Expr]>): FglmElement => {
    const p: SP = new Map();
    for (const [m, c] of terms) addTerm(p, [...m], c);
    return new FglmElement(p, order);
  };
  return {
    domain: { zero: S.Zero, one: S.One, isField: true, isZero: (v) => v instanceof Rational && v.isZero, add: cadd, sub: (a, b) => cadd(a, cmul(S.NegOne, b)), mul: cmul, quo: cdiv },
    symbols: gens,
    zeroMonom: zero,
    one: fromDict([[zero, S.One]]),
    order: { isGlobal: true, compare: (a, b) => cmpMonom([...a], [...b], order) },
    clone: ({ order: next }) => fglmRing(gens, fglmOrder(next)),
    termNew: (m, c) => fromDict([[m, c]]),
    fromDict,
  };
}

function isBasisIterable(value: unknown): value is Iterable<unknown> {
  return typeof value === 'object' && value !== null && !(value instanceof Map)
    && Symbol.iterator in value && typeof value[Symbol.iterator] === 'function';
}

/**
 * A Groebner basis with its generators, domain and order.
 *
 * @see SymPy `sympy.polys.polytools.GroebnerBasis`
 */
export class GroebnerBasis {
  /**
   * Construct a basis with its generators and monomial order.
   *
   * @param exprs - Expressions to convert, with a common generator order.
   * @param gens - Polynomial generators in the desired order.
   * @param domain - Coefficient domain.
   * @param order - Monomial order used to compare terms.
   * @param returnPolys - Yield polynomial objects when iterating over the basis.
   * @param coefficientRing - Ring used for arithmetic on the basis coefficients.
   */
  constructor(
    /** The basis polynomials as expressions. @see SymPy `sympy.polys.polytools.GroebnerBasis.exprs` */
    readonly exprs: readonly Expr[],
    /** The ordered generators. @see SymPy `sympy.polys.polytools.GroebnerBasis.gens` */
    readonly gens: readonly Sym[],
    /** The coefficient domain. @see SymPy `sympy.polys.polytools.GroebnerBasis.domain` */
    readonly domain: string,
    /** The monomial order. @see SymPy `sympy.polys.polytools.GroebnerBasis.order` */
    readonly order: MonomialOrder,
    /** Whether iteration yields polynomial objects. */
    readonly returnPolys = false,
    private readonly coefficientRing?: PolyRing,
  ) {}
  /**
   * Represents each Gröbner basis element as a polynomial object.
   *
   * @returns The polynomial list.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.polys`
   */
  get polys(): Poly[] {
    const domain = this.coefficientRing?.domain ?? this.domain;
    return this.exprs.map((e) => Poly.from(e, this.gens, { domain }));
  }
  /**
   * Iterate over the ordered Gröbner basis.
   *
   * @returns An iterator over expressions or polynomial objects, according to the basis options.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.__iter__`
   */
  [Symbol.iterator](): Iterator<Expr | Poly> {
    return (this.returnPolys ? this.polys : this.exprs)[Symbol.iterator]();
  }
  /**
   * Compares bases with their defining options, or compares an ordered sequence of basis elements.
   *
   * @param other - A basis or an iterable of polynomials or expressions.
   * @returns Whether the bases or their ordered elements agree.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.__eq__`
   */
  equals(other: unknown): boolean {
    if (other instanceof GroebnerBasis) {
      return this.domain === other.domain && this.order === other.order && this.returnPolys === other.returnPolys
        && this.gens.length === other.gens.length && this.gens.every((g, i) => g.equals(at(other.gens, i)))
        && this.equals(other.exprs);
    }
    if (!isBasisIterable(other)) return false;
    const elements = Array.from(other);
    if (elements.length !== this.exprs.length) return false;
    let polys: Poly[] | undefined;
    return elements.every((e, i) => e instanceof Poly ? at(polys ??= this.polys, i).eq(e)
      : (e instanceof Expr || typeof e === 'number' || typeof e === 'bigint') && at(this.exprs, i).equals(e));
  }
  /**
   * Convert this zero-dimensional basis to another monomial order using FGLM.
   *
   * @param orderIn - Monomial order used to compare terms.
   * @returns The Gröbner basis of the same ideal in the new monomial order.
   * @throws NotImplementedError when the ideal has positive dimension.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.fglm`
   */
  fglm(orderIn: OrderLike): GroebnerBasis {
    const order = fglmOrder(orderIn);
    if (order === this.order) return this;
    if (!this.isZeroDimensional) throw new NotImplementedError('Cannot convert a Groebner basis of an ideal with positive dimension');
    const coefficients = this.exprs.flatMap((e) => Poly.from(e, this.gens).coeffs());
    const atoms = paramDomain(coefficients).atoms;
    const reps = atoms.map((a): [Expr, Expr] => [a, new Dummy('c')]);
    const back = reps.map(([a, d]): [Expr, Expr] => [d, a]);
    const ring = fglmRing(this.gens, this.order);
    const basis = matrixFglmBasis(this.exprs.map((e) => new FglmElement(fromExpr(xreplace(e, reps), this.gens), this.order).monic()), ring, order);
    const exprs = basis.map((g) => {
      const p = this.domain.endsWith(']') ? clearDenoms(g.polynomial, reps.map(([, d]) => d), this.domain.startsWith('QQ')) : g.polynomial;
      const e = xreplace(toExpr(p, this.gens), back);
      return this.domain === 'ZZ' ? Poly.from(e, this.gens).clearDenoms(true)[1].asExpr() : e;
    });
    return new GroebnerBasis(exprs, this.gens, this.domain, order);
  }
  /**
   * Test membership in the ideal generated by this basis.
   *
   * @param f - Polynomial to operate on.
   * @returns Whether the polynomial reduces to zero modulo the basis.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.contains`
   */
  contains(f: ExprLike): boolean {
    const r = this.reduce(f)[1];
    return r instanceof Rational && r.isZero;
  }
  /**
   * Reduces the input by division with the basis elements.
   *
   * @param f - Polynomial to operate on.
   * @returns The quotient list and remainder.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.reduce`
   * @example
   * ```ts
   * import { ex, groebner, symbols } from '@symjs/symjs';
   *
   * const [x] = symbols('x');
   * const basis = groebner([ex`x**2 - 1`], [x]);
   * basis.reduce(ex`x**3 + 2`); // => [[x], x + 2]
   * ```
   */
  reduce(f: ExprLike | Poly): [Expr[], Expr] {
    if (f instanceof Poly && (f.gens.length !== this.gens.length || !f.gens.every((g, i) => g.equals(at(this.gens, i))))) {
      throw new RangeError('Polynomial generators do not match the Groebner basis');
    }
    const expr = f instanceof Poly ? f.asExpr() : sympify(f);
    const ring = this.coefficientRing;
    if (ring?.domain.isField) {
      const [q, r] = ring.fromExpr(expr).div(this.exprs.map((e) => ring.fromExpr(e)));
      return [q.map((p) => p.asExpr()), r.asExpr()];
    }
    const G = this.exprs.map((e) => fromExpr(e, this.gens));
    const [qs, r] = divide(fromExpr(expr, this.gens), G, this.order);
    return [qs.map((q) => toExpr(q, this.gens)), toExpr(r, this.gens)];
  }
  /**
   * Does the ideal have finitely many zeros (every
   * generator has a pure power among the leading monomials of the basis)?
   *
   * @returns Whether the ideal has dimension zero.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.is_zero_dimensional`
   */
  get isZeroDimensional(): boolean {
    const exponents = this.gens.map(() => 0);
    for (const e of this.exprs) {
      const lm = [...fromExpr(e, this.gens).values()].map(([m]) => m).reduce((a, b) => (cmpMonom(a, b, this.order) >= 0 ? a : b));
      if (lm.filter((k) => k !== 0).length === 1) lm.forEach((k, i) => (exponents[i] = at(exponents, i) + k));
    }
    return exponents.every((k) => k !== 0);
  }
  /**
   * Formats each basis polynomial in the basis monomial order with generators in default sorted order.
   *
   * @returns The formatted text.
   * @see SymPy `sympy.polys.polytools.GroebnerBasis.__str__`
   */
  toString(): string {
    // the Expr printing of polynomials with non-rational coefficients
    if (!['ZZ', 'QQ'].includes(this.domain)) return `GroebnerBasis([${this.exprs.map(str).join(', ')}], ${this.gens.map((g) => g.toString()).join(', ')}, domain='${this.domain}', order='${this.order}')`;
    const gens = sortGens(this.gens);
    const printOrdered = (e: Expr): string => {
      const terms = [...fromExpr(e, gens).values()].sort((a, b) => cmpMonom(b[0], a[0], this.order));
      return terms
        .map(([m, c], i) => {
          const t = str(mul(c, ...gens.map((g, j) => pow(g, defined(m[j], 'exponent')))));
          if (i === 0) return t;
          return t.startsWith('-') ? ` - ${t.slice(1)}` : ` + ${t}`;
        })
        .join('');
    };
    return `GroebnerBasis([${this.exprs.map(printOrdered).join(', ')}], ${this.gens.map((g) => g.toString()).join(', ')}, domain='${this.domain}', order='${this.order}')`;
  }
}

/** The coefficient domain of non-rational coefficients (SymPy construct_domain without extension). */
interface ParamDomain {
  /** The generators of the domain (symbols, pi, E, exp(a), ...); none for EX. */
  atoms: Expr[];
  name: string;
  /** A field (the fraction field ZZ(a) or EX): the basis stays monic. */
  field: boolean;
}

function paramDomain(cs: readonly Expr[]): ParamDomain {
  const atoms = new Map<string, Expr>();
  let rational = false as boolean; // set inside walk
  let frac = false as boolean;
  let ex = false as boolean;
  const walk = (e: Expr): void => {
    if (e instanceof Rational) rational ||= !e.isInteger;
    else if (e instanceof Add || e instanceof Mul) e.args.forEach(walk);
    else if (e instanceof Pow && e.exp instanceof Rational && e.exp.isInteger) {
      frac ||= e.exp.isNegative;
      walk(e.base);
    } else if ((e instanceof Constant && e.name === 'I') || (e instanceof Pow && e.base instanceof Rational && e.exp instanceof Rational)) {
      // I and algebraic numbers: SymPy uses EX
      ex = true;
    } else atoms.set(e.key, e);
  };
  cs.forEach(walk);
  if (ex) return { atoms: [], name: 'EX', field: true };
  const gens = sortGens([...atoms.values()]);
  const names = gens.map(str).join(',');
  const ring = rational ? 'QQ' : 'ZZ';
  return { atoms: gens, name: frac ? `${ring}(${names})` : `${ring}[${names}]`, field: frac };
}

/** SymPy clear_denoms over a polynomial ring K[a, ...]: g times the lcm of its denominators (monic over QQ). */
function clearDenoms(g: SP, vars: readonly Expr[], overQQ: boolean): SP {
  let common: Expr = S.One;
  for (const [, c] of g.values()) common = mlcm(common, fraction(c)[1], vars);
  if (overQQ) common = cancel(mul(common, pow(defined(Poly.from(common, vars).terms()[0], 'leading term')[1], -1)));
  const out: SP = new Map();
  for (const [m, c] of g.values()) out.set(mkey(m), [m, cmul(c, common)]);
  return out;
}

/**
 * The generators and options of SymPy's `groebner(F, *gens, order=...)`: the generators as an array
 * followed by the order and the options, or as separate arguments followed by options with `order`.
 */
export type GroebnerArgs = Variadic<Sym, GroebnerOptions & { order?: MonomialOrder }> | [gens: readonly Sym[], order: MonomialOrder, opts?: GroebnerOptions];

const hasPositionalOrder = (args: GroebnerArgs): args is [readonly Sym[], MonomialOrder, GroebnerOptions?] => typeof args[1] === 'string';

/** The generators, order and options of {@link GroebnerArgs}. @internal */
export function groebnerArgs(args: GroebnerArgs): [Sym[], MonomialOrder, GroebnerOptions] {
  if (hasPositionalOrder(args)) return [[...args[0]], args[1], args[2] ?? {}];
  const [gens, { order = 'lex', ...opts } = {}] = splitVariadic(args, isSym);
  return [gens, order, opts];
}

function inferGenerators(exprs: readonly Expr[]): Sym[] {
  const symbols = exprs.flatMap(f => Poly.from(f).gens).filter(g => g instanceof Sym);
  return sortGens([...new Map(symbols.map(g => [g.key, g])).values()]);
}

/** Reduced Groebner basis of polynomials (SymPy groebner). */
export function groebner(F: readonly ExprLike[], generators: readonly Sym[], order: MonomialOrder = 'lex', opts: GroebnerOptions = {}, coefficientBasis?: CoefficientGroebner): GroebnerBasis {
  if (opts.method !== undefined && !['buchberger', 'f5b'].includes(opts.method)) throw new RangeError(`unknown Gröbner basis method: ${opts.method}`);
  const exprs0 = F.map((f) => {
    const e = sympify(f);
    return e instanceof Rel && e.op === 'Eq' ? add(e.lhs, mul(-1, e.rhs)) : e;
  });
  const gens = generators.length ? generators : inferGenerators(exprs0);
  if (!gens.length) throw new ComputationFailed('groebner requires polynomial generators');
  const polys0 = exprs0.map((f) => Poly.from(f, gens, opts));
  const coeffs = polys0.flatMap((f) => f.coeffs());
  const inexact = polys0.find((f) => f.domain === 'CC' || f.domain === 'RR')?.domain;
  if (coefficientBasis !== undefined && (opts.method === 'f5b' || opts.modulus !== undefined || opts.domain !== undefined || inexact !== undefined)) {
    return coefficientBasis(polys0, gens, order, { ...opts, domain: opts.domain ?? inexact });
  }
  if (coeffs.some((c) => !(c instanceof Rational))) {
    // SymPy: the basis over the fraction field of the coefficient ring, with the denominators cleared
    const dom = paramDomain(coeffs);
    const reps = dom.atoms.map((a): [Expr, Expr] => [a, new Dummy('c')]);
    const back = reps.map(([a, d]): [Expr, Expr] => [d, a]);
    const vars = reps.map(([, d]) => d);
    let G = buchberger(
      exprs0.map((f) => fromExpr(xreplace(f, reps), gens)),
      order,
    );
    if (!dom.field) G = G.map((g) => clearDenoms(g, vars, dom.name.startsWith('QQ')));
    return new GroebnerBasis(
      G.map((g) => xreplace(toExpr(g, gens), back)),
      gens,
      dom.name,
      order,
      opts.polys,
    );
  }
  const polys = exprs0.map((f) => fromExpr(f, gens));
  const domainQQ = polys0.some((f) => f.domain === 'QQ');
  const G = buchberger(polys, order);
  const exprs = G.map((g) => {
    if (domainQQ) return toExpr(g, gens);
    // over ZZ: clear denominators and make primitive
    const p = Poly.from(toExpr(g, gens), gens);
    const [, prim] = p.clearDenoms(true);
    const [, pp] = prim.primitive();
    return pp.asExpr();
  });
  return new GroebnerBasis(exprs, gens, domainQQ ? 'QQ' : 'ZZ', order, opts.polys);
}

impl.polyReduce = (f, g, gens) => {
  const [qs, r] = divide(fromExpr(f, gens), [fromExpr(g, gens)], 'lex');
  return [toExpr(defined(qs[0], 'quotient'), gens), toExpr(r, gens)];
};

/**
 * Divides a multivariate polynomial by the ordered divisors.
 *
 * @param f - Polynomial to operate on.
 * @param G - Basis polynomials.
 * @param args - The generators in the desired order and the monomial order: `[x, y], 'grevlex'`, or as in SymPy `x, y, { order: 'grevlex' }`.
 * @returns The quotient list and remainder.
 * @see SymPy `sympy.polys.polytools.reduced`
 * @remarks SymPy returns `([2*x, 1], x**2 + y**2 + y)` with tuples for the fixed-length groups.
 * @example
 * ```ts
 * import { ex, reduced, symbols } from '@symjs/symjs';
 *
 * const [x, y] = symbols('x y');
 * reduced(ex`2*x**4 - x**2 + y**3 + y**2`, [ex`x**3 - x`, ex`y**3 - y`], [x, y]); // => [[2*x, 1], x**2 + y**2 + y]
 * reduced(ex`2*x**4 - x**2 + y**3 + y**2`, [ex`x**3 - x`, ex`y**3 - y`], x, y); // => [[2*x, 1], x**2 + y**2 + y]
 * ```
 */
export function reduced(f: ExprLike, G: readonly ExprLike[], ...args: GroebnerArgs): [Expr[], Expr] {
  const [explicit, order] = groebnerArgs(args);
  const expr = sympify(f);
  const divisors = G.map(g => sympify(g));
  const gens = explicit.length ? explicit : inferGenerators([expr, ...divisors]);
  if (!gens.length) throw new ComputationFailed('reduced requires polynomial generators');
  const [qs, r] = divide(
    fromExpr(expr, gens),
    divisors.map(g => fromExpr(g, gens)),
    order,
  );
  return [qs.map((q) => toExpr(q, gens)), toExpr(r, gens)];
}

/** The leading monomial (exponent vector) of a polynomial in the given generators and order. */
export function leadingMonomial(f: ExprLike, gens: readonly Sym[], order: MonomialOrder = 'lex'): number[] {
  const l = leadOrUndefined(fromExpr(sympify(f), gens), order);
  if (!l) throw new PolynomialError('leading monomial of zero');
  return l[0];
}

/**
 * Does the system F have finitely many solutions?
 *
 * @param F - Input polynomials.
 * @param args - The generators in the desired order and the monomial order: `[x, y], 'grevlex'`, or as in SymPy `x, y, { order: 'grevlex' }`.
 * @returns Whether the ideal has dimension zero.
 * @see SymPy `sympy.polys.polytools.is_zero_dimensional`
 */
export function isZeroDimensional(F: readonly ExprLike[], ...args: GroebnerArgs): boolean {
  const [gens, order] = groebnerArgs(args);
  return groebner(F, gens, order).isZeroDimensional;
}
