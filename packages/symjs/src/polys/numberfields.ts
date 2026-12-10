// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// The minimal polynomial is ported from SymPy 1.14.0
// (polys/numberfields/minpoly.py), Copyright (c) 2006-2023 SymPy Development
// Team, BSD 3-Clause License (see LICENSE).

/**
 * @file Minimal polynomials of algebraic elements (SymPy minimal_polynomial
 * by composition of resultants, over QQ, QQ(symbols) or QQ<a>) and algebraic
 * numbers given as polynomials in a primitive element (a minimal port of
 * SymPy AlgebraicNumber).
 */

import { NotImplementedError } from '../core/errors';
import { at, defined, expectType, first, pair } from '../core/guard';
import { isPolynomial } from '../core/methods';
import type { Expr, ExprLike } from '../core/nodes';
import { Add, Constant, Dummy, Fn, Mul, Pow, Rational, S, Special, Sym } from '../core/nodes';
import { add, cbrt, mul, pow, sqrt, sympify } from '../core/ops';
import { freeSymbols, xreplace } from '../core/traverse';
import { gcd as igcd, lcm as ilcm } from '../core/numbers';
import { integerNthroot } from '../core/numberutils';
import { evalf as evalfExpr } from '../numeric/evalf';
import { parse } from '../parsing/parser';
import { expand, expandMul } from '../simplify/expand';
import { collect } from '../simplify/radsimp';
import { divisors, factorint } from '../ntheory/factor';
import { cos } from '../functions/elementary/elementary';
import { chebyshevtCoeffs } from '../functions/special/orthocoeffs';
import { CRootOf } from './rootof';
import { algebraicEnclosure } from './numberfields/interval';
import { GeneratorsError, NotAlgebraic } from './polyerrors';
import { UPoly } from './poly';
import { Poly, factor, factorListExpr, polyConstructionHooks, resultant } from './sympoly';
import type { Domain } from './domains';
import { CoercionFailed, QQ } from './domains';
import { DMPJs } from './polyclasses';

/** Options of minimalPolynomial. */
export interface MinimalPolynomialOptions {
  /** Compose the minimal polynomials of the parts by resultants. */
  compose?: boolean;
  /** Return a Poly instead of an expression. */
  polys?: boolean;
  /** The ground domain, as an object or 'QQ' / 'QQ<a, b, ...>' string. */
  domain?: string | Domain;
}

/** The ground domain: its symbols (QQ(y, ...)) and the generators of an algebraic field (QQ<a>). */
interface Ground {
  symbols: readonly Sym[];
  extension: readonly Expr[];
  coefficientDomain?: Domain;
}

const notAlgebraic = (ex: Expr): NotAlgebraic => new NotAlgebraic(`${ex.toString()} does not seem to be an algebraic element`);
const same = (a: Expr, b: Expr): boolean => a.key === b.key;
const isQQ = (dom: Ground): boolean => !dom.symbols.length && !dom.extension.length;

/** The irreducible factors (over the ground domain) of a polynomial in x. */
function factorsIn(p: Expr, x: Sym, dom: Ground): Expr[] {
  if(dom.coefficientDomain)return Poly.from(p,[x],{domain:dom.coefficientDomain}).factorList()[1].map(([f])=>f.asExpr());
  if (dom.extension.length) {
    const f = factor(p, { extension: [...dom.extension] });
    const parts = f instanceof Mul ? f.args : [f];
    return parts.map((t) => (t instanceof Pow && t.exp instanceof Rational ? t.base : t)).filter((t) => t.has(x));
  }
  return factorListExpr(expand(p), [x])[1].map(([f]) => f);
}

/** The absolute value of e (a number) at `dps` digits, or undefined for nan and infinities. */
function absAt(e: Expr, dps: number): number | undefined {
  const v = evalfExpr(e, dps);
  if (v instanceof Special) return undefined;
  const z = v.toComplex();
  return Math.hypot(z.re, z.im);
}

/** The ways to assign values 0..bound-1 to k symbols, nondecreasing (Python subsets(range(bound), k, repetition=True)). */
function points(k: number, bound: number): number[][] {
  if (k === 0) return [[]];
  const out: number[][] = [];
  const rec = (start: number, acc: number[]): void => {
    if (acc.length === k) {
      out.push(acc);
      return;
    }
    for (let i = start; i < bound; i++) rec(i, [...acc, i]);
  };
  rec(0, []);
  return out;
}

/**
 * Selects the polynomial factor that vanishes at `x = v`, using small integer substitutions for
 * symbols in the coefficient domain when needed.
 *
 * @internal
 */
export function chooseFactor(factors: readonly Expr[], x: Sym, v: Expr, dom: Ground): Expr {
  if (factors.length === 1) return first(factors);
  if(!dom.symbols.length){
    const values=factors.map((f)=>xreplace(f,[[x,v]]));
    const zeros=values.flatMap((f,i)=>f.equals(0)?[i]:[]);
    if(zeros.length===1)return at(factors,first(zeros));
    if(zeros.length>1)throw new NotImplementedError(`multiple candidates for the minimal polynomial of ${v.toString()}`);
    let remaining=factors.map((_,i)=>i);
    for(let bits=32;remaining.length>1;bits*=2){
      try{
        remaining=remaining.filter((i)=>algebraicEnclosure(at(values,i),bits).every(([lo,hi])=>lo.p<=0n&&hi.p>=0n));
      }catch(error){if(error instanceof RangeError)continue;if(error instanceof NotImplementedError)break;throw error;}
      if(remaining.length===1)return at(factors,first(remaining));
    }
  }
  for (let prec = 10; prec <= 200; prec *= 2) {
    const fe = factors.map((f) => xreplace(f, [[x, v]]));
    for (const pt of points(dom.symbols.length, 5)) {
      const subs = dom.symbols.map((s, i): [Expr, Expr] => [s, Rational.of(at(pt, i))]);
      const vals = fe.map((f) => absAt(xreplace(f, subs), prec));
      const cands = vals.flatMap((a, i): [number, number][] => (a === undefined ? [] : [[a, i]]));
      if (cands.length < vals.length) continue;
      cands.sort((p, q) => p[0] - q[0]);
      const [[a, ix], [b]] = [at(cands, 0), at(cands, 1)];
      if (b > a * 1e6) return at(factors, ix);
    }
  }
  throw new NotImplementedError(`multiple candidates for the minimal polynomial of ${v.toString()}`);
}

/** The coefficients of p in x, highest power first, and its degree. */
function coeffsOf(p: Expr, x: Sym): Expr[] {
  return Poly.from(p, [x]).allCoeffs();
}

/** SymPy _invertx: x**n p(1/x). */
function invertx(p: Expr, x: Sym): Expr {
  const cs = coeffsOf(p, x);
  return add(...cs.map((c, i) => mul(c, pow(x, i))));
}

/** SymPy _muly: y**n p(x/y). */
function muly(p: Expr, x: Sym, y: Sym): Expr {
  const cs = coeffsOf(p, x);
  const n = cs.length - 1;
  return add(...cs.map((c, i) => mul(c, pow(x, n - i), pow(y, i))));
}

const degreeIn = (p: Expr, x: Sym): number => Poly.from(p, [x]).degree();

/** A rational number as a reduced numerator and positive denominator. */
type Fraction = readonly [bigint, bigint];

const fraction = (p: bigint, q: bigint): Fraction => {
  const g = igcd(p, q);
  return q < 0n ? [-p / g, -q / g] : [p / g, q / g];
};
const fAdd = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const fSub = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const fMul = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[0], a[1] * b[1]);
const fDiv = (a: Fraction, b: Fraction): Fraction => fraction(a[0] * b[1], a[1] * b[0]);
const fPow = (a: Fraction, n: number): Fraction => [a[0] ** BigInt(n), a[1] ** BigInt(n)];

/** The resultant of two univariate polynomials over QQ (coefficients lowest power first, no trailing zeros). */
function fractionResultant(aIn: Fraction[], bIn: Fraction[]): Fraction {
  let a = aIn;
  let b = bIn;
  let result: Fraction = [1n, 1n];
  for (;;) {
    const m = a.length - 1;
    const n = b.length - 1;
    if (n === 0) return fMul(result, fPow(at(b, 0), m));
    // a mod b over the field
    const r = [...a];
    const lb = at(b, n);
    for (let i = m - n; i >= 0; i--) {
      const c = fDiv(at(r, i + n), lb);
      if (c[0] !== 0n) for (let j = 0; j <= n; j++) r[i + j] = fSub(at(r, i + j), fMul(c, at(b, j)));
    }
    while (r.length && at(r, r.length - 1)[0] === 0n) r.pop();
    if (r.length === 0) return [0n, 1n];
    const k = r.length - 1;
    // res(a, b) = (-1)**(m*n) * LC(b)**(m - k) * res(b, a mod b)
    result = fMul(result, fPow(lb, m - k));
    if ((m * n) % 2 === 1) result = [-result[0], result[1]];
    [a, b] = [b, r];
  }
}

/**
 * The resultant in y of two polynomials in x and y with rational coefficients and constant leading coefficients in
 * y, by evaluation at the integers x = k and interpolation, or undefined for other polynomials.
 */
function resultantInXY(f: Expr, g: Expr, y: Sym, x: Sym): Expr | undefined {
  const table = (p: Expr): Fraction[][] | undefined => {
    if ([...freeSymbols(p)].some((s) => !same(s, x) && !same(s, y)) || !isPolynomial(p, y, x)) return undefined;
    const terms = Poly.from(p, [y, x]).terms();
    const rows: Fraction[][] = Array.from({ length: Math.max(...terms.map(([m]) => at(m, 0))) + 1 }, () => []);
    for (const [m, c] of terms) {
      if (!(c instanceof Rational)) return undefined;
      const row = at(rows, at(m, 0));
      while (row.length <= at(m, 1)) row.push([0n, 1n]);
      row[at(m, 1)] = [c.p, c.q];
    }
    return rows;
  };
  const F = table(f);
  const G = table(g);
  const constantLeading = (t: Fraction[][]): boolean => t.length > 1 && at(t, t.length - 1).length === 1;
  if (F === undefined || G === undefined || !constantLeading(F) || !constantLeading(G)) return undefined;
  const degX = (t: Fraction[][]): number => Math.max(0, ...t.map((row) => row.length - 1));
  const bound = (F.length - 1) * degX(G) + (G.length - 1) * degX(F);
  // the coefficients in y at x = k (the leading one stays nonzero)
  const atX = (t: Fraction[][], k: bigint): Fraction[] => t.map((row) => row.reduceRight<Fraction>((acc, c) => fAdd(fMul(acc, [k, 1n]), c), [0n, 1n]));
  // Newton interpolation through bound + 1 good points
  const xs: bigint[] = [];
  const coeffs: Fraction[] = [];
  for (let k = 0n; xs.length <= bound; k++) {
    let v = fractionResultant(atX(F, k), atX(G, k));
    for (let i = 0; i < xs.length; i++) v = fDiv(fSub(v, at(coeffs, i)), [k - at(xs, i), 1n]);
    xs.push(k);
    coeffs.push(v);
  }
  // the Newton form c0 + c1 (x - x0) + c2 (x - x0)(x - x1) + ... as coefficients in x, lowest power first
  let poly: Fraction[] = [[0n, 1n]];
  for (let i = coeffs.length - 1; i >= 0; i--) {
    const shifted: Fraction[] = [[0n, 1n], ...poly];
    poly = shifted.map((c, j) => fSub(c, fMul([at(xs, i), 1n], poly[j] ?? [0n, 1n])));
    poly[0] = fAdd(at(poly, 0), at(coeffs, i));
  }
  return add(...poly.map(([p, q], j) => mul(Rational.of(p, q), pow(x, j))));
}

/** The resultant in y of polynomials in x and y (SymPy resultant). */
const resultantIn = (f: Expr, g: Expr, y: Sym, x: Sym): Expr => resultantInXY(f, g, y, x) ?? resultant(f, g, y);

/** SymPy _minpoly_op_algebraic_element: the minimal polynomial of ex1 + ex2 or ex1*ex2. */
function opAlgebraic(op: 'add' | 'mul', ex1: Expr, ex2: Expr, x: Sym, dom: Ground, mp1In?: Expr, mp2In?: Expr): Expr {
  const y = new Dummy(x.name);
  const mp1 = mp1In ?? compose(ex1, x, dom);
  const mp2 = mp2In === undefined ? compose(ex2, y, dom) : xreplace(mp2In, [[x, y]]);
  const mp1a = op === 'add' ? expand(xreplace(mp1, [[x, add(x, mul(-1, y))]])) : muly(mp1, x, y);
  const r = resultantIn(mp1a, mp2, y, x);
  const deg1 = degreeIn(mp1, x);
  const deg2 = degreeIn(mp2, y);
  if ((op === 'mul' && deg1 === 1) || deg2 === 1) return r;
  return chooseFactor(factorsIn(r, x, dom), x, op === 'add' ? add(ex1, ex2) : mul(ex1, ex2), dom);
}

/** SymPy _minpoly_pow: the minimal polynomial of ex**pw for a rational pw. */
function minpolyPow(exIn: Expr, pwIn: Expr, x: Sym, dom: Ground): Expr {
  let ex = exIn;
  let mp = compose(ex, x, dom);
  if (!(pwIn instanceof Rational)) throw notAlgebraic(ex);
  let pw = pwIn;
  if (pw.isNegative) {
    if (same(mp, x)) throw new RangeError(`${ex.toString()} is zero`);
    mp = invertx(mp, x);
    if (same(pw, S.NegOne)) return mp;
    pw = Rational.of(-pw.p, pw.q);
    ex = pow(ex, -1);
  }
  const p = pw;
  const y = new Dummy(x.name);
  const res = resultantIn(xreplace(mp, [[x, y]]), add(pow(x, Rational.of(p.q)), mul(-1, pow(y, Rational.of(p.p)))), y, x);
  return chooseFactor(factorsIn(res, x, dom), x, pow(ex, p), dom);
}

/** The polynomial sum_i cs[i] x**i (cs lowest power first) as an expression. */
const polyIn = (cs: readonly Expr[], x: Expr): Expr => add(...cs.map((c, i) => mul(c, pow(x, i))));

/** The rational c with ex = c*pi (c != 1: cos(pi), ... evaluate), or undefined. */
function piMultiple(ex: Expr): Rational | undefined {
  if (!(ex instanceof Mul && ex.args.length === 2)) return undefined;
  const [c, p] = pair(ex.args);
  return c instanceof Rational && same(p, S.Pi) ? c : undefined;
}

/** SymPy _minpoly_sin. */
function minpolySin(ex: Expr, x: Sym, dom: Ground): Expr {
  const c = piMultiple(first(ex.args));
  if (!c) throw notAlgebraic(ex);
  const n = Number(c.q);
  const isPrime = divisors(n).length === 2;
  if (isPrime) {
    // sin(p*pi/q) for a prime q: x**(n-1) T_n's coefficients shifted (SymPy's formula)
    const a = [...chebyshevtCoeffs(n)].reverse();
    return add(...Array.from({ length: n }, (_, i) => mul(at(a, i), pow(x, n - i - 1))));
  }
  if (c.p === 1n && n === 9) return add(mul(64, pow(x, 6)), mul(-96, pow(x, 4)), mul(36, pow(x, 2)), -3);
  if (n % 2 === 1) return chooseFactor(factorsIn(polyIn(chebyshevtCoeffs(n), x), x, dom), x, ex, dom);
  return compose(sqrt(mul(S.Half, add(1, mul(-1, cos(mul(2, c, S.Pi)))))), x, dom);
}

/** SymPy _minpoly_cos. */
function minpolyCos(ex: Expr, x: Sym, dom: Ground): Expr {
  const c = piMultiple(first(ex.args));
  if (!c) throw notAlgebraic(ex);
  if (c.p === 1n && c.q === 7n) return add(mul(8, pow(x, 3)), mul(-4, pow(x, 2)), mul(-4, x), 1);
  if (c.p === 1n && c.q === 9n) return add(mul(8, pow(x, 3)), mul(-6, x), -1);
  if (c.p === 2n && divisors(c.q).length === 2) {
    const s = minpolySin(ex, x, dom);
    return expand(xreplace(s, [[x, sqrt(mul(S.Half, add(1, mul(-1, x))))]]));
  }
  const r = add(polyIn(chebyshevtCoeffs(Number(c.q)), x), mul(-1, pow(-1, Rational.of(c.p))));
  return chooseFactor(factorsIn(r, x, dom), x, ex, dom);
}

/** SymPy _minpoly_tan. */
function minpolyTan(ex: Expr, x: Sym, dom: Ground): Expr {
  const c0 = piMultiple(first(ex.args));
  if (!c0) throw notAlgebraic(ex);
  const c = Rational.of(2n * c0.p, c0.q);
  const n = Number(c.q);
  let a = c.p % 2n === 0n ? BigInt(n) : 1n;
  const terms: Expr[] = [];
  for (let k = Number((c.p + 1n) % 2n); k <= n; k += 2) {
    terms.push(mul(Rational.of(a), pow(x, k)));
    // an exact division (the coefficients of the multiple-angle formula)
    a = -(a * BigInt(n - k - 1) * BigInt(n - k)) / BigInt((k + 1) * (k + 2));
  }
  return chooseFactor(factorsIn(add(...terms), x, dom), x, ex, dom);
}

/** SymPy _minpoly_exp: exp(c*I*pi) for a rational c. */
function minpolyExp(ex: Pow, x: Sym, dom: Ground): Expr {
  const c = piMultiple(mul(ex.exp, pow(S.I, -1)));
  if (!c) throw notAlgebraic(ex);
  const q = Number(c.q);
  if (c.p === 1n || c.p === -1n) {
    if (q === 3) return add(pow(x, 2), mul(-1, x), 1);
    if (q === 4) return add(pow(x, 4), 1);
    if (q === 6) return add(pow(x, 4), mul(-1, pow(x, 2)), 1);
    if (q === 8) return add(pow(x, 8), 1);
    if (q === 9) return add(pow(x, 6), mul(-1, pow(x, 3)), 1);
    if (q === 10) return add(pow(x, 8), mul(-1, pow(x, 6)), pow(x, 4), mul(-1, pow(x, 2)), 1);
    if (divisors(q).length === 2) return add(...Array.from({ length: q }, (_, i) => pow(mul(-1, x), i)));
  }
  const factors = divisors(2 * q).map((d) => {
    const cs = cyclotomicCoeffs(Number(d));
    return add(...cs.map((v, i) => mul(Rational.of(v), pow(x, cs.length - 1 - i))));
  });
  return chooseFactor(factors, x, ex, dom);
}

/** p(x^k) for coefficients highest first (SymPy dup_inflate). */
const inflate = (p: readonly bigint[], k: number): bigint[] => p.flatMap((c, i) => (i === p.length - 1 ? [c] : [c, ...Array<bigint>(k - 1).fill(0n)]));

/** The exact quotient of p by a monic q, coefficients highest first (SymPy dup_quo over ZZ). */
function quo(p: readonly bigint[], q: readonly bigint[]): bigint[] {
  const r = [...p];
  const out: bigint[] = [];
  for (let i = 0; i + q.length <= r.length; i++) {
    const c = at(r, i);
    out.push(c);
    for (let j = 0; j < q.length; j++) r[i + j] = at(r, i + j) - c * at(q, j);
  }
  return out;
}

/** The coefficients of the n-th cyclotomic polynomial, highest first (SymPy dup_zz_cyclotomic_poly). */
export function cyclotomicCoeffs(n: number): bigint[] {
  let h = [1n, -1n];
  for (const [p, k] of factorint(n)) {
    h = quo(inflate(h, Number(p)), h);
    h = inflate(h, Number(p ** (k - 1n)));
  }
  return h;
}

/** SymPy _is_sum_surds: a sum of products of rationals and real square roots of rationals. */
function isSumSurds(p: Expr): boolean {
  const terms = p instanceof Add ? p.args : [p];
  return terms.every((t) =>
    (t instanceof Mul ? t.args : [t]).every(
      (f) => f instanceof Rational || (f instanceof Pow && f.base instanceof Rational && f.exp instanceof Rational && f.exp.q <= 2n && !f.base.isNegative),
    ),
  );
}

/**
 * The minimal polynomial of a sum of surds (or of a rational radical): the
 * irreducible factor of x**q - r**p, or of the norm of x - v, that vanishes at v.
 */
function sumOfSurds(v: Expr, x: Sym): Expr {
  const N = v instanceof Pow && v.base instanceof Rational && v.exp instanceof Rational
    ? Poly.from(add(pow(x, Rational.of(v.exp.q)), mul(-1, pow(v.base, Rational.of(v.exp.p)))), [x])
    : Poly.from(add(x, mul(-1, v)), [x]).norm();
  return chooseFactor(N.factorList()[1].map(([f]) => f.asExpr()), x, v, { symbols: [], extension: [] });
}

/** SymPy _minpoly_compose. */
function compose(ex: Expr, x: Sym, dom: Ground): Expr {
  if (ex instanceof Rational) return add(mul(ex.q, x), -ex.p);
  if (same(ex, S.I)) return factorsIn(add(pow(x, 2), 1), x, dom).length === 1 ? add(pow(x, 2), 1) : add(x, mul(-1, S.I));
  if (ex instanceof Constant && ex.name === 'GoldenRatio') {
    const fs = factorsIn(add(pow(x, 2), mul(-1, x), -1), x, dom);
    return fs.length === 1 ? add(pow(x, 2), mul(-1, x), -1) : chooseFactor(fs, x, mul(S.Half, add(1, sqrt(5))), dom);
  }
  if (ex instanceof Constant && ex.name === 'TribonacciConstant') {
    const fs = factorsIn(add(pow(x, 3), mul(-1, pow(x, 2)), mul(-1, x), -1), x, dom);
    const value = mul(Rational.of(1, 3), add(1, cbrt(add(19, mul(-3, sqrt(33)))), cbrt(add(19, mul(3, sqrt(33))))));
    return chooseFactor(fs, x, value, dom);
  }
  if (ex instanceof Sym && dom.symbols.some((s) => same(s, ex))) return add(x, mul(-1, ex));
  if (isQQ(dom) && isSumSurds(ex)) {
    try {
      return sumOfSurds(ex, x);
    } catch {
      // more than three square roots: composed by resultants below
    }
  }
  if (ex instanceof Add) {
    // Substituting a root into its polynomial can leave powers of sums whose
    // terms cancel exactly. Check before composing their expensive resultants.
    if (dom.symbols.length) {
      const expanded = expand(ex);
      if (expanded instanceof Rational) return add(mul(expanded.q, x), -expanded.p);
    }
    let mp = opAlgebraic('add', at(ex.args, 0), at(ex.args, 1), x, dom);
    let p = add(at(ex.args, 0), at(ex.args, 1));
    for (const px of ex.args.slice(2)) {
      mp = opAlgebraic('add', p, px, x, dom, mp);
      p = add(p, px);
    }
    return mp;
  }
  if (ex instanceof Mul) return minpolyMul(ex, x, dom);
  if (ex instanceof Pow) {
    if (ex.base instanceof Constant && ex.base.name === 'E') return minpolyExp(ex, x, dom);
    return minpolyPow(ex.base, ex.exp, x, dom);
  }
  if (ex instanceof Fn && ex.name === 'sin') return minpolySin(ex, x, dom);
  if (ex instanceof Fn && ex.name === 'cos') return minpolyCos(ex, x, dom);
  if (ex instanceof Fn && ex.name === 'tan') return minpolyTan(ex, x, dom);
  if (ex instanceof CRootOf) {
    const p = xreplace(ex.poly, [...freeSymbols(ex.poly)].map((s): [Expr, Expr] => [s, x]));
    return chooseFactor(factorsIn(p, x, dom), x, ex, dom);
  }
  throw notAlgebraic(ex);
}

/**
 * The minimal polynomial of a product: the rational powers of rationals are
 * gathered into one radical first (SymPy's Factors split), the other factors
 * are composed one at a time.
 */
function minpolyMul(ex: Mul, x: Sym, dom: Ground): Expr {
  const isRat = (f: Expr): boolean => f instanceof Rational || (f instanceof Pow && f.base instanceof Rational && f.exp instanceof Rational);
  const rat = ex.args.filter(isRat);
  const rest = ex.args.filter((f) => !isRat(f));
  const positiveRationalProduct = !rest.length && rat.every((f) =>
    f instanceof Rational ? f.isPositive : f instanceof Pow && f.base instanceof Rational && f.base.isPositive);
  if (rat.length && isQQ(dom) && (rest.length || positiveRationalProduct)) {
    const ex2 = mul(...rat);
    // ex2**L is rational for L the lcm of the exponent denominators
    const L = rat.reduce((l, f) => (f instanceof Pow && f.exp instanceof Rational ? ilcm(l, f.exp.q) : l), 1n);
    const R = expectType(pow(ex2, Rational.of(L)), (v): v is Rational => v instanceof Rational, 'a rational power');
    if (positiveRationalProduct) return positiveRadicalMinpoly(R, L, x);
    const ex1 = mul(...rest);
    const mp2 = add(mul(R.q, pow(x, Rational.of(L))), -R.p);
    return opAlgebraic('mul', ex1, ex2, x, dom, minimalPolynomialOf(ex1, x, dom), mp2);
  }
  let mp = opAlgebraic('mul', at(ex.args, 0), at(ex.args, 1), x, dom);
  let p = mul(at(ex.args, 0), at(ex.args, 1));
  for (const px of ex.args.slice(2)) {
    mp = opAlgebraic('mul', p, px, x, dom, mp);
    p = mul(p, px);
  }
  return mp;
}

/** The minimal polynomial of a positive rational to the power 1/degree. @internal */
export function positiveRadicalMinpoly(radicand: Rational, index: bigint, x: Sym): Expr {
  // A positive rational binomial is irreducible after removing all perfect
  // powers whose prime exponent divides its degree.
  let degree = index, value = radicand;
  for (const prime of factorint(index).keys()) {
    while (degree % prime === 0n) {
      const [p, numeratorExact] = integerNthroot(value.p, prime);
      const [q, denominatorExact] = integerNthroot(value.q, prime);
      if (!numeratorExact || !denominatorExact) break;
      value = Rational.of(p, q);
      degree /= prime;
    }
  }
  return add(mul(value.q, pow(x, Rational.of(degree))), -value.p);
}

/** The rational coefficient of a term (1 for a term without one). */
function numericCoeff(t: Expr): Rational {
  const c = t instanceof Mul ? at(t.args, 0) : t;
  return c instanceof Rational ? c : S.One;
}

/** The terms of p with their rational content removed and a positive leading coefficient (SymPy primitive and sign). */
function normalize(p: Expr, x: Sym): Expr {
  const e = expand(p);
  const terms = e instanceof Add ? e.args : [e];
  const coeffs = terms.map(numericCoeff);
  let num = 0n;
  let den = 1n;
  for (const c of coeffs) {
    num = igcd(num, c.p < 0n ? -c.p : c.p);
    den = ilcm(den, c.q);
  }
  let r = expandMul(mul(Rational.of(den, num), e));
  const lc = first(Poly.from(r, [x]).allCoeffs());
  // SymPy negates only a leading coefficient known to be negative (-y stays)
  if (lc instanceof Rational && lc.isNegative) r = expandMul(mul(-1, r));
  return r;
}

function minimalPolynomialOf(ex: Expr, x: Sym, dom: Ground): Expr {
  if (!dom.symbols.length && !dom.extension.length) {
    const cubic = symmetricCubicConjugates(ex, x);
    if (cubic !== undefined) return normalize(cubic, x);
  }
  return normalize(compose(ex, x, dom), x);
}

/** Express a symmetric polynomial of two cubic conjugates in the third conjugate by Viète's formulas. */
function symmetricCubicConjugates(ex: Expr, x: Sym): Expr | undefined {
  const roots = new Map<string, CRootOf>();
  const visit = (e: Expr): void => {
    if (e instanceof CRootOf) roots.set(e.key, e);
    else e.args.forEach(visit);
  };
  visit(ex);
  if (roots.size !== 2) return undefined;
  const [a, b] = pair([...roots.values()]);
  if (a.index === b.index || !a.poly.equals(xreplace(b.poly, [[b.gen, a.gen]]))) return undefined;
  const modulus = UPoly.fromExpr(a.poly, a.gen)?.monic();
  if (modulus?.degree !== 3 || !Poly.from(a.poly, [a.gen]).isIrreducible) return undefined;
  const u = new Dummy('u'), v = new Dummy('v'), z = new Dummy('z');
  const expression = xreplace(ex, [[a, u], [b, v]]);
  if (!expression.equals(xreplace(expression, [[u, v], [v, u]]))) return undefined;
  if (!isPolynomial(expression, [u, v])) return undefined;
  const polynomial = Poly.from(expression, [u, v]);
  if (!polynomial.coeffs().every((c) => c instanceof Rational)) return undefined;
  const quadratic = at(modulus.coeffs, 2);
  const sum = new UPoly([Rational.of(-quadratic.p, quadratic.q), S.NegOne]);
  const product = new UPoly([at(modulus.coeffs, 1)]).sub(new UPoly([S.Zero, S.One]).mul(sum));
  const reduce = (p: UPoly) => p.divmod(modulus)[1];
  const sums = [new UPoly([Rational.of(2)]), sum];
  const products = [new UPoly([S.One])];
  for (let i = 1; i <= polynomial.totalDegree(); i++) {
    products.push(reduce(at(products, i - 1).mul(product)));
    if (i > 1) sums.push(reduce(sum.mul(at(sums, i - 1)).sub(product.mul(at(sums, i - 2)))));
  }
  let value = new UPoly([]);
  for (const [monomial, c] of polynomial.terms()) {
    const [i, j] = pair(monomial);
    if (i < j) continue;
    const term = i === j ? at(products, j) : at(products, j).mul(at(sums, i - j));
    value = reduce(value.add(term.scale(expectType(c, (r): r is Rational => r instanceof Rational, 'rational coefficient'))));
  }
  if (value.degree <= 0) return add(x, mul(-1, value.lc));
  return resultant(modulus.toExpr(z), add(x, mul(-1, value.toExpr(z))), z);
}

/** The free symbols of ex outside CRootOf (whose polynomial variable is bound). */
function groundSymbols(ex: Expr): Set<Sym> {
  if (ex instanceof CRootOf) return new Set();
  if (ex instanceof Sym) return new Set([ex]);
  return new Set(ex.args.flatMap((a) => [...groundSymbols(a)]));
}

/** The ground domain of ex: QQ(free symbols), or the algebraic field given as 'QQ<a, b>'. */
function groundOf(ex: Expr, domain: string | Domain | undefined): Ground {
  const symbols = [...groundSymbols(ex)],name=domain?.toString();
  if(name==='QQ'&&symbols.length)throw notAlgebraic(ex);
  if (name === undefined || name === 'QQ') return { symbols, extension: [] };
  const fraction = /^QQ\((.*)\)$/.exec(name);
  if (fraction) return { symbols: topLevel(defined(fraction[1], 'domain generators')).map((g) => new Sym(g.trim())), extension: [] };
  const m = /^QQ<(.*)>$/.exec(name);
  if((m || name==='QQ_I') && typeof domain==='object')return {symbols,extension:[defined(polyConstructionHooks.algebraic,'algebraic field data')(domain).generator],coefficientDomain:domain};
  if(name==='QQ_I')return {symbols,extension:[S.I]};
  if (!m) throw new NotImplementedError(`minimal_polynomial over the domain ${name}`);
  return { symbols, extension: topLevel(defined(m[1], 'domain generators')).map((g) => parse(g)) };
}

/** The comma-separated parts of s outside parentheses. */
function topLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/**
 * The minimal polynomial of the algebraic
 * element ex over QQ, over the field of the free symbols of ex
 * (QQ(y) for sqrt(y)), or over an algebraic field `{ domain: 'QQ<a>' }`;
 * primitive with a positive leading coefficient, collected in x.
 *
 * @param ex - Expression to convert or manipulate.
 * @param x - Polynomial generator.
 * @param opts - Options for the coefficient domain, algorithm and polynomial return type.
 * @returns The minimal polynomial as an expression, or as a polynomial object with `polys: true`.
 * @throws GeneratorsError when the polynomial variable belongs to the coefficient domain.
 * @throws NotImplementedError when the Gröbner method is requested over a nonnumeric ground field.
 * @see SymPy `sympy.polys.numberfields.minpoly.minimal_polynomial`
 * @example
 * ```ts
 * import { ex, minimalPolynomial, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * minimalPolynomial(ex`sqrt(2) + sqrt(3)`, x); // => x**4 - 10*x**2 + 1
 * ```
 */
export function minimalPolynomial(ex: ExprLike | AlgebraicNumber, x?: Sym, opts?: MinimalPolynomialOptions & { polys?: false }): Expr;
/**
 * The minimal polynomial of the algebraic
 * element ex over QQ, over the field of the free symbols of ex
 * (QQ(y) for sqrt(y)), or over an algebraic field `{ domain: 'QQ<a>' }`;
 * primitive with a positive leading coefficient, collected in x.
 *
 * @param ex - Expression to convert or manipulate.
 * @param x - Polynomial generator.
 * @param opts - Options for the coefficient domain, algorithm and polynomial return type.
 * @returns The minimal polynomial as an expression, or as a polynomial object with `polys: true`.
 * @throws GeneratorsError when the polynomial variable belongs to the coefficient domain.
 * @throws NotImplementedError when the Gröbner method is requested over a nonnumeric ground field.
 * @see SymPy `sympy.polys.numberfields.minpoly.minimal_polynomial`
 */
export function minimalPolynomial(ex: ExprLike | AlgebraicNumber, x: Sym | undefined, opts: MinimalPolynomialOptions & { polys: true }): Poly;
/**
 * The minimal polynomial of the algebraic
 * element ex over QQ, over the field of the free symbols of ex
 * (QQ(y) for sqrt(y)), or over an algebraic field `{ domain: 'QQ<a>' }`;
 * primitive with a positive leading coefficient, collected in x.
 *
 * @param ex - Expression to convert or manipulate.
 * @param x - Polynomial generator.
 * @param opts - Options for the coefficient domain, algorithm and polynomial return type.
 * @returns The minimal polynomial as an expression, or as a polynomial object with `polys: true`.
 * @throws GeneratorsError when the polynomial variable belongs to the coefficient domain.
 * @throws NotImplementedError when the Gröbner method is requested over a nonnumeric ground field.
 * @see SymPy `sympy.polys.numberfields.minpoly.minimal_polynomial`
 */
export function minimalPolynomial(ex: ExprLike | AlgebraicNumber, x?: Sym, opts?: MinimalPolynomialOptions): Expr | Poly;
export function minimalPolynomial(exIn: ExprLike | AlgebraicNumber, xIn?: Sym, opts: MinimalPolynomialOptions = {}): Expr | Poly {
  let ex = exIn instanceof AlgebraicNumber ? exIn.asExpr() : sympify(exIn);
  if (!groundSymbols(ex).size) ex = expand(ex);
  const x = xIn ?? new Dummy('x');
  const dom = groundOf(ex, opts.domain);
  if (dom.symbols.some((s) => same(s, x))) throw new GeneratorsError(`the variable ${x.toString()} is an element of the ground domain`);
  if (opts.compose === false && dom.symbols.length) throw new NotImplementedError('the Gröbner basis method requires a numeric ground field');
  // compose=False (SymPy's Groebner basis method) gives the same polynomial
  let result:Expr;
  if(dom.coefficientDomain){
    try {result=normalize(add(x,mul(-1,dom.coefficientDomain.toSympy(dom.coefficientDomain.convert(ex)))),x);}
    catch(error){if(!(error instanceof CoercionFailed))throw error;result=minimalPolynomialOf(ex,x,dom);}
  }else result=minimalPolynomialOf(ex,x,dom);
  const domain = dom.coefficientDomain ?? (dom.symbols.length
    ? `ZZ(${dom.symbols.map((s) => s.name).join(',')})`
    : opts.domain ?? 'QQ');
  return opts.polys ? Poly.from(result, [x], { pure: xIn === undefined, domain }) : collect(result, x);
}


/** c[0]*t**(n-1) + ... + c[n-1] (Horner). */
const horner = (cs: readonly Expr[], t: Expr): Expr => cs.reduce<Expr>((acc, c) => add(mul(acc, t), c), S.Zero);

/** Options of AlgebraicNumber. */
export interface AlgebraicNumberOptions {
  /**
   * The minimal polynomial of the root (SymPy AlgebraicNumber((minpoly, root))):
   * it is not computed, so the root may be a symbol standing for a root of it.
   */
  minpoly?: Poly;
  /** The symbol the primitive element is written with. */
  alias?: Sym | string;
}

/**
 * An element of Q(theta) written as c[0]*theta**(n-1) + ... + c[n-1] for a
 * primitive element theta (SymPy AlgebraicNumber(theta, coeffs)). The
 * polynomial is reduced modulo the minimal polynomial of theta.
 *
 * @see SymPy `sympy.core.numbers.AlgebraicNumber`
 */
export class AlgebraicNumber {
  /**
   * The chosen root defining the embedding of the number field.
   *
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.root`
   */
  readonly root: Expr;
  /** The coefficients of the element in descending powers of its primitive element. */
  readonly coeffList: readonly Expr[];
  /**
   * The defining expression and coefficients of the algebraic number.
   *
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.args`
   */
  readonly args: readonly [Expr, readonly Expr[]] | readonly [Expr, readonly Expr[], Sym];
  /**
   * The symbol of the primitive element, when one was given.
   *
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.alias`
   */
  readonly alias: Sym | undefined;
  private readonly rootMinpoly: Poly;
  private ownMinpoly: Poly | undefined;
  /**
   * Construct a `AlgebraicNumber` instance.
   *
   * @param root - Algebraic number defining the field embedding.
   * @param coeffs - Coefficients in generator order.
   * @param opts - Use `minpoly` to specify the defining polynomial and `alias` to name the primitive element.
   */
  constructor(root: ExprLike | AlgebraicNumber, coeffs: readonly ExprLike[] = [1, 0], opts: AlgebraicNumberOptions = {}) {
    const t = new Dummy('t');
    const cs = coeffs.map((c) => sympify(c));
    // an element of an element: the polynomials composed in the inner primitive element
    const inner = root instanceof AlgebraicNumber ? horner(root.coeffList, t) : t;
    this.root = root instanceof AlgebraicNumber ? root.root : sympify(root);
    this.alias = typeof opts.alias === 'string' ? new Sym(opts.alias) : opts.alias ?? (root instanceof AlgebraicNumber ? root.alias : undefined);
    this.args = this.alias === undefined ? [this.root, cs] : [this.root, cs, this.alias];
    // SymPy raises when the minimal polynomial cannot be found (NotAlgebraic for a transcendental element)
    this.rootMinpoly = opts.minpoly ?? (root instanceof AlgebraicNumber ? root.rootMinpoly : minimalPolynomial(this.root, undefined, { polys: true }));
    const p = Poly.from(expandMul(horner(cs, inner)), [t]);
    this.coeffList = p.rem(Poly.from(horner(this.rootMinpoly.allCoeffs(), t), [t])).allCoeffs();
  }

  /**
   * The polynomial in the primitive element representing the number, with rational coefficients.
   *
   * @returns The dense univariate polynomial over QQ.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.rep`
   */
  get rep(): DMPJs {
    return new DMPJs(this.coeffList.map((c) => QQ.convert(c)), QQ, 0);
  }

  /**
   * Indicates whether the algebraic number has an assigned alias.
   *
   * @returns The alias flag.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.is_aliased`
   */
  get isAliased(): boolean {
    return this.alias !== undefined;
  }

  /**
   * Identifies the polynomial defining the field's primitive element.
   *
   * @returns Its minimal polynomial.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.minpoly`
   */
  minpoly(): Poly {
    return this.rootMinpoly;
  }

  /**
   * Obtains the minimal polynomial of this field element, reusing the polynomial object on subsequent
   * calls.
   *
   * @returns The minimal polynomial of this element.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.minpoly_of_element`
   */
  minpolyOfElement(): Poly {
    this.ownMinpoly ??= this.isPrimitiveElement ? this.rootMinpoly : minimalPolynomial(this.asExpr(), undefined, { polys: true });
    return this.ownMinpoly;
  }

  /**
   * Constructs an element in the same field from the supplied coefficients.
   *
   * @param coeffs - Coefficients in generator order.
   * @returns The new algebraic number.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.field_element`
   */
  fieldElement(coeffs: readonly ExprLike[]): AlgebraicNumber {
    return new AlgebraicNumber(this.root, coeffs, { minpoly: this.rootMinpoly, ...(this.alias ? { alias: this.alias } : {}) });
  }

  /** c[0]*theta**(n-1) + ... + c[n-1] with theta kept symbolic. */
  private asPolyExpr(): Expr {
    const n = this.coeffList.length;
    return add(...this.coeffList.map((c, i) => mul(c, pow(this.root, n - 1 - i))));
  }

  /**
   * Expresses the algebraic number symbolically.
   *
   * @param x - Polynomial generator.
   * @returns The symbolic expression.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.as_expr`
   */
  asExpr(x?: ExprLike): Expr {
    return x === undefined ? expandMul(this.asPolyExpr()) : expandMul(horner(this.coeffList, sympify(x)));
  }

  /**
   * Represents the element by its coefficient polynomial in the chosen generator or field alias.
   *
   * @param x - Polynomial generator.
   * @returns The polynomial, or `NoMatch` if conversion fails.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.as_poly`
   */
  asPoly(x?: ExprLike): Poly {
    const generator = x === undefined ? this.alias ?? new Dummy('x') : sympify(x);
    return Poly.from(horner(this.coeffList, generator), [generator], { domain: 'QQ', pure: x === undefined && this.alias === undefined });
  }

  /**
   * Classifies an algebraic field element as numeric even when its root is symbolic.
   *
   * @returns `true`.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.is_Number`
   */
  get isNumber(): boolean { return true; }

  /**
   * Tests whether the element equals the field's primitive root.
   *
   * @returns True for the primitive element.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.is_primitive_element`
   */
  get isPrimitiveElement(): boolean {
    const c = this.coeffList;
    return c.length === 2 && at(c, 0).equals(1) && at(c, 1).equals(0)
      || c.length === 1 && at(c, 0).equals(this.root);
  }

  /**
   * Structural equality includes the primitive element and its coefficient representation.
   *
   * @param other - Operand to combine or compare with this value.
   * @returns Whether the comparison holds.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.equals`
   */
  equals(other: unknown): boolean {
    return other instanceof AlgebraicNumber && this.root.equals(other.root) && this.alias?.key === other.alias?.key && this.coeffList.length === other.coeffList.length && this.coeffList.every((c, i) => c.equals(at(other.coeffList, i)));
  }

  /**
   * Prints the coefficient polynomial using the field alias when one is present.
   *
   * @returns The algebraic number in its named or radical form.
   * @see SymPy `sympy.printing.str.StrPrinter._print_AlgebraicNumber`
   */
  toString(): string {
    return this.asExpr(this.alias).toString();
  }

  /**
   * Formats the element as a polynomial in its alias when present, otherwise by its value.
   *
   * @param print - Printer for the expression's arguments.
   * @returns The LaTeX string.
   */
  toLatex(print: (e: Expr) => string): string {
    const alias = this.alias;
    if (alias === undefined) return print(this.asExpr());
    const n = this.coeffList.length;
    return print(add(...this.coeffList.map((c, i) => mul(c, pow(alias, n - 1 - i)))));
  }

  /**
   * Expresses the algebraic number in terms of a root.
   *
   * @param options - Set `radicals` to false to select an isolated polynomial root.
   * @returns The root expression.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.to_root`
   */
  toRoot(options: { radicals?: boolean } = {}): Expr {
    const value = this.asExpr();
    if (options.radicals !== false || this.isPrimitiveElement) return value;
    const m = this.minpolyOfElement();
    const roots = m.allRoots({ radicals: false });
    return roots.length === 1 ? first(roots) : defined(roots.find((root) => m.sameRoot(root, value)), 'root of the minimal polynomial');
  }

  /**
   * Obtains the primitive element generating the number field.
   *
   * @returns The generator `theta`.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.primitive_element`
   */
  primitiveElement(): Expr {
    return this.root;
  }

  /**
   * Lists the coefficients of powers of the primitive element in descending degree order.
   *
   * @returns The coefficient array.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.coeffs`
   */
  coeffs(): Expr[] {
    return [...this.coeffList];
  }

  /**
   * Evaluate the given formula to an accuracy of *n* digits.
   *
   * @param n - Number of decimal digits of precision.
   * @returns A numerical approximation at the requested precision.
   * @see SymPy `sympy.core.numbers.AlgebraicNumber.evalf`
   */
  evalf(n = 15): Expr {
    return this.asExpr().evalf(n);
  }
}
