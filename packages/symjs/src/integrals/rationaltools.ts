// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Ported from SymPy 1.14 (sympy/integrals/rationaltools.py), BSD 3-Clause
// License, Copyright (c) 2006-2023 SymPy Development Team.

/**
 * @file Integration of rational functions (SymPy ratint): Horowitz-Ostrogradsky
 * reduction for the rational part and the Lazard-Rioboo-Trager algorithm for
 * the logarithmic part, written with real logarithms and arctangents when the
 * integrand is real (SymPy log_to_real).
 */

import { isNegative, isReal } from '../core/assumptions';
import { at, defined } from '../core/guard';
import { Lambda } from '../core/lambda';
import { asNumerDenom, atoms } from '../core/methods';
import type { Expr } from '../core/nodes';
import { Add, Dummy, Mul, Pow, Rational, S, Sym } from '../core/nodes';
import { NotImplementedError } from '../core/errors';
import { add, mul, pow } from '../core/ops';
import { xreplace } from '../core/traverse';
import { diff } from '../calculus/diff';
import { atan, log } from '../functions/elementary/elementary';
import { linsolve } from '../matrices/linsys';
import { roots, UPoly } from '../polys/poly';
import { RootSum } from '../polys/rootsum';
import { Poly, factorListExpr, gcdList, resultant, sortGens } from '../polys/sympoly';
import { expand } from '../simplify/expand';
import { cancel } from '../simplify/rational';

/** Above this degree, use the residue RootSum instead of a coefficient resultant. */
const MAX_LOG_DEGREE = 4;
/**
 * The bound for rational coefficients when an irreducible factor has degree 5 or more (its roots are not
 * found, so only the resultant gives real logarithms and arctangents); the subresultants stay small up to it.
 */
const MAX_RATIONAL_LOG_DEGREE = 6;

/** Poly in one generator. */
const P = (e: Expr, x: Expr): Poly => Poly.from(e, [x]);

/** The coefficients are rational numbers. */
const rationalPoly = (p: Poly): boolean => p.coeffs().every((c) => c instanceof Rational);

/** The numeric coefficient of a leading coefficient is negative (SymPy EX is_negative). */
const negativeLC = (p: Poly): boolean => {
  const c = p.LC();
  const k = c instanceof Mul ? c.args[0] : c;
  return k instanceof Rational && k.isNegative;
};

/**
 * SymPy Poly.cancel(f, g): the common factor removed, as (coefficient, p, q)
 * with p/q*coefficient = f/g. Over the rationals the denominators are cleared
 * and the integer content goes into the coefficient.
 */
function polyCancel(f: Poly, g: Poly): [Expr, Poly, Poly] {
  const x = defined(f.gens[0], 'generator');
  let cp: Expr = S.One;
  let cq: Expr = S.One;
  let F = f;
  let G = g;
  if (rationalPoly(f) && rationalPoly(g)) {
    // the denominators are cleared and the gcd is taken over the integers, its content included
    const [dq, f1] = f.clearDenoms();
    const [dp, g1] = g.clearDenoms();
    const h = f1.gcd(g1);
    F = f1.exquo(h);
    G = g1.exquo(h);
    [cp, cq] = asNumerDenom(mul(dp, pow(dq, -1)));
  } else {
    // over a field of parameters the gcd is taken monic (constants are units)
    const h = f.gcd(g).monic();
    F = P(cancel(mul(f.asExpr(), pow(h.asExpr(), -1))), x);
    G = P(cancel(mul(g.asExpr(), pow(h.asExpr(), -1))), x);
  }
  const pNeg = negativeLC(F);
  const qNeg = negativeLC(G);
  if (pNeg && qNeg) {
    F = F.neg();
    G = G.neg();
  } else if (pNeg) {
    cp = mul(-1, cp);
    F = F.neg();
  } else if (qNeg) {
    cp = mul(-1, cp);
    G = G.neg();
  }
  return [mul(cp, pow(cq, -1)), F, G];
}

/**
 * Splits a rational integrand into the derivative of a rational function and a remainder with square-free denominator.
 *
 * @param f - The numerator polynomial.
 * @param g - The denominator polynomial.
 * @param x - The integration variable.
 * @returns The rational primitive and the remaining integrand.
 * @see SymPy `sympy.integrals.rationaltools.ratint_ratpart`
 * @example
 * ```ts
 * import { ex, Poly, ratintRatpart, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * ratintRatpart(Poly.from(1, [x]), Poly.from(ex`x**2 + 2*x + 1`, [x]), x); // => [-1/(x + 1), 0]
 * ```
 */
export function ratintRatpart(f: Poly, g: Poly, x: Sym): [Expr, Expr] {
  // A square-free denominator has no rational part. Avoid constructing and
  // solving an identity linear system, especially for high-degree inputs.
  const gu = UPoly.fromExpr(g.asExpr(), x);
  if (gu?.gcd(gu.derivative()).degree === 0) return [S.Zero, mul(f.asExpr(), pow(g.asExpr(), -1))];
  // u = gcd(g, g') taken monic, v = g/u (by cancel: exact division of polynomials with parameters is slow here)
  const u = P(cancel(g.gcd(g.diff(x)).monic().asExpr()), x);
  const v = P(cancel(mul(g.asExpr(), pow(u.asExpr(), -1))), x);
  const n = u.degree();
  const m = v.degree();
  const As = Array.from({ length: n }, (_, i) => new Dummy(`a${n - i}`));
  const Bs = Array.from({ length: m }, (_, i) => new Dummy(`b${m - i}`));
  const A = add(...As.map((c, i) => mul(c, pow(x, n - 1 - i))));
  const B = add(...Bs.map((c, i) => mul(c, pow(x, m - 1 - i))));
  const ue = u.asExpr();
  const ve = v.asExpr();
  const uv = P(expand(mul(diff(ue, x), ve)), x).quo(u).asExpr();
  const H = expand(add(f.asExpr(), mul(-1, diff(A, x), ve), mul(A, uv), mul(-1, B, ue)));
  const unknowns = [...As, ...Bs];
  // the system has exactly one solution (Horowitz-Ostrogradsky)
  const sol = defined(linsolve(P(H, x).coeffs(), unknowns), 'ratint_ratpart solution');
  const rep = unknowns.map((c, i): [Expr, Expr] => [c, defined(sol[i], 'unknown')]);
  // SymPy cancel(A/u, x): numerator and denominator as polynomials in x
  const inX = (e: Expr): Expr => {
    const [n, d] = asNumerDenom(cancel(e));
    return mul(P(n, x).asExpr(), pow(P(d, x).asExpr(), -1));
  };
  return [inX(mul(xreplace(A, rep), pow(ue, -1))), inX(mul(xreplace(B, rep), pow(ve, -1)))];
}

/**
 * The logarithmic part of the integral of f/g for a square-free g with
 * deg f < deg g (SymPy ratint_logpart, Lazard-Rioboo-Trager): pairs [s, q]
 * with integral(f/g) = sum over the roots a of q(t) of a*log(s(x, a)).
 *
 * @example
 * ```ts
 * import { ex, Poly, ratintLogpart, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * ratintLogpart(Poly.from(1, [x]), Poly.from(ex`x**2 - 2`, [x]), x, t); // => [[Poly(x - 4*t, x, domain='ZZ[t]'), Poly(-8*t**2 + 1, t, domain='ZZ')]]
 * ```
 */
export function ratintLogpart(f: Poly, g: Poly, x: Sym, t: Sym): [Poly, Poly][] {
  // f = c*g': the resultant is a constant times (t - c)**deg(g), whose only factor gives c*log(g); the
  // subresultants are not needed (they are slow for coefficients in parameters)
  const dg = g.diff(x);
  if (f.degree() === dg.degree()) {
    const c = cancel(mul(f.LC(), pow(dg.LC(), -1)));
    if (P(expand(add(f.asExpr(), mul(-1, c, dg.asExpr()))), x).isZero) {
      // (SymPy's factor is primitive over the integers, with the sign of the resultant's leading
      // coefficient (-1)**deg(g)*res(g, g'); and monic over the expressions of parameters)
      const q = P(add(t, mul(-1, c)), t);
      if (!(rationalPoly(f) && rationalPoly(g))) return [[g, q]];
      const negative = (isNegative(resultant(g.asExpr(), dg.asExpr(), x)) === true) !== (g.degree() % 2 === 1);
      return [[g, negative ? q.primitive()[1].neg() : q.primitive()[1]]];
    }
  }
  const a = g;
  const b = P(expand(add(f.asExpr(), mul(-1, dg.asExpr(), t))), x);
  const res = P(resultant(a.asExpr(), b.asExpr(), x), t);
  const Rmap = new Map<number, Poly>();
  // (the coefficients of the sequence are polynomials in t: their quotients are cancelled)
  for (const r of a.subresultants(b)) Rmap.set(r.degree(), P(add(...r.terms().map(([[e = 0], c]) => mul(cancel(c), pow(x, e)))), x));
  const H: [Poly, Poly][] = [];
  const [C, resSqf] = res.sqfList();
  // a negative content goes into the first factor (SymPy _include_sign)
  if (C.isNegative && resSqf.length) {
    const [h0, k0] = at(resSqf, 0);
    resSqf[0] = [P(mul(h0.asExpr(), C), t), k0];
  }
  for (const [q0, i] of resSqf) {
    const q = q0.primitive()[1];
    // (i = deg(g) means a single root c of multiplicity deg(g), so that f - c*g' vanishes at every root of g
    // and f = c*g', which was handled above)
    let h = defined(Rmap.get(i), 'subresultant of degree i');
    const hlc = P(h.LC(), t);
    for (const [s, j] of hlc.sqfListAll(true)[1]) {
      const d = pow(s.gcd(q).asExpr(), j);
      h = P(cancel(mul(h.asExpr(), pow(d, -1))), x);
    }
    const inv = hlc.toField().invert(q);
    // the leading coefficient becomes 1, the others are reduced modulo q
    const reduced = h.terms().map(([[e = 0], c], k) => mul(k === 0 ? S.One : P(expand(mul(inv.asExpr(), c)), t).rem(q).asExpr(), pow(x, e)));
    h = P(add(...reduced), x);
    H.push([h, q]);
  }
  return H;
}

/**
 * Converts a complex logarithm to real arctangents:
 * i*log((f + i*g)/(f - i*g)) as a sum of 2*atan terms with polynomial
 * arguments.
 *
 * @param f0 - The real part of the polynomial argument.
 * @param g0 - The imaginary part of the polynomial argument.
 * @returns An equivalent real arctangent expression.
 * @see SymPy `sympy.integrals.rationaltools.log_to_atan`
 * @example
 * ```ts
 * import { logToAtan, Poly, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * logToAtan(Poly.from(x, [x]), Poly.from(1, [x])); // => 2*atan(x)
 * ```
 */
export function logToAtan(f0: Poly, g0: Poly): Expr {
  let [f, g] = [f0, g0];
  if (f.degree() < g.degree()) [f, g] = [g.neg(), f];
  f = f.toField();
  g = g.toField();
  const [p, q] = f.div(g);
  if (q.isZero) return mul(2, atan(p.asExpr()));
  const [s, t, h] = g.gcdex(f.neg());
  const u = f.mul(s).add(g.mul(t)).quo(h);
  return add(mul(2, atan(u.asExpr())), logToAtan(s, t));
}

/**
 * The real roots of a polynomial (SymPy _get_real_roots); NotImplementedError
 * when some are not found (SymPy None).
 */
/**
 * A root known to be real: real by the assumptions, or a product of such factors and radicals of sums of
 * squares of real terms plus a positive number (sqrt(a**2 + 1) for a real a).
 */
function isRealRoot(r: Expr): boolean {
  if (isReal(r) === true) return true;
  if (r instanceof Mul) return r.args.every(isRealRoot);
  if (!(r instanceof Pow && r.exp instanceof Rational && r.base instanceof Add)) return false;
  const terms = r.base.args;
  const square = (a: Expr): boolean => a instanceof Pow && a.exp instanceof Rational && a.exp.isInteger && a.exp.p % 2n === 0n && isReal(a.base) === true;
  return terms.every((a) => square(a) || (a instanceof Rational && !a.isNegative)) && terms.some((a) => a instanceof Rational && a.isPositive);
}

function realRoots(f: Poly, x: Sym): Expr[] {
  // the roots of irreducible factors of degree 3 or more other than binomials are not written in radicals here
  // (Cardano's formulas: their signs cannot be decided); roots raises for those of degree 5 or more
  for (const [g] of factorListExpr(f.asExpr())[1]) {
    const p = P(g, x);
    if (p.degree() > 2 && p.terms().length > 2) throw new NotImplementedError('real roots of an irreducible factor of degree 3 or more');
  }
  // the other factors have all their roots in radicals, whose realness is decided (SymPy compares their
  // number with count_roots)
  const rs: Expr[] = [];
  for (const r of roots(f.asExpr(), x)) if (isRealRoot(r) && !rs.some((s) => s.key === r.key)) rs.push(r);
  return rs;
}

/** Real and imaginary parts of an expanded expression linear in I. */
function splitI(e: Expr): [Expr, Expr] {
  const re: Expr[] = [];
  const im: Expr[] = [];
  for (const term of e instanceof Add ? e.args : [e]) {
    const fs = term instanceof Mul ? term.args : [term];
    if (fs.some((f) => f.key === S.I.key)) im.push(mul(...fs.filter((f) => f.key !== S.I.key)));
    else re.push(term);
  }
  return [add(...re), add(...im)];
}

/**
 * The sum over the roots a of q of a*log(h(x, a)) with real functions
 * (SymPy log_to_real), or undefined when the real roots cannot be found.
 *
 * @example
 * ```ts
 * import { ex, logToReal, Poly, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * logToReal(Poly.from(ex`x - t`, [x]), Poly.from(ex`t**2 + 1`, [t]), x, t); // => -2*atan(x)
 * ```
 */
export function logToReal(h: Poly, q: Poly, x: Sym, t: Sym): Expr | undefined {
  try {
    return logToRealInner(h, q, x, t);
  } catch {
    // realRoots raises NotImplementedError when real roots are not found (SymPy None)
    return undefined;
  }
}

function logToRealInner(h: Poly, q: Poly, x: Sym, t: Sym): Expr {
  const u = new Dummy('u');
  const v = new Dummy('v');
  const tv = add(u, mul(S.I, v));
  const [a, b] = splitI(expand(xreplace(h.asExpr(), [[t, tv]])));
  const [c, d0] = splitI(expand(xreplace(q.asExpr(), [[t, tv]])));
  const result: Expr[] = [];
  for (const ru of realRoots(P(resultant(c, d0, v), u), u)) {
    let d = d0;
    let C = P(expand(xreplace(c, [[u, ru]])), v);
    if (C.isZero) {
      C = P(expand(xreplace(d, [[u, ru]])), v);
      d = S.Zero;
    }
    // the roots +-r_v once each, without 0
    const paired: Expr[] = [];
    for (const rv0 of realRoots(C, v)) {
      const rv = couldExtractMinusSign(rv0) ? mul(-1, rv0) : rv0;
      if (!(rv instanceof Rational && rv.isZero) && !paired.some((p) => p.key === rv.key)) paired.push(rv);
    }
    for (const rv of paired) {
      const D = expand(xreplace(d, [[u, ru], [v, rv]]));
      if (Math.abs(D.toNumber()) > 1e-12) continue;
      const A = P(expand(xreplace(a, [[u, ru], [v, rv]])), x);
      const B = P(expand(xreplace(b, [[u, ru], [v, rv]])), x);
      const AB = A.mul(A).add(B.mul(B)).asExpr();
      result.push(add(mul(ru, log(AB)), mul(rv, logToAtan(A, B))));
    }
  }
  for (const r of realRoots(q, t)) result.push(mul(r, log(expand(xreplace(h.asExpr(), [[t, r]])))));
  return add(...result);
}

/** A negative number or a product with a negative coefficient (SymPy is_negative or could_extract_minus_sign). */
function couldExtractMinusSign(e: Expr): boolean {
  if (isReal(e) === true && e.freeSymbols().size === 0 && e.toNumber() < 0) return true;
  const k = e instanceof Mul ? e.args[0] : e;
  return k instanceof Rational && k.isNegative;
}

/**
 * The integral of a rational function f in x (SymPy ratint), or undefined
 * when f is not a rational function of x or the roots of the logarithmic
 * part cannot be written.
 *
 * @example
 * ```ts
 * import { parse, ratint, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * ratint(parse('1/(x**2 + 2*a*x + a**2)'), x); // => -1/(a + x)
 * ```
 */
export function ratint(f: Expr, x: Sym, opts: { real?: boolean | null; symbol?: Sym | string } = {}): Expr | undefined {
  const [pe, qe] = asNumerDenom(f);
  let p0: Poly;
  let q0: Poly;
  try {
    p0 = P(pe, x);
    q0 = P(qe, x);
  } catch {
    // not polynomials in x (Poly.from raises PolificationFailed)
    return undefined;
  }
  const [coeff, p1, q] = polyCancel(p0, q0);
  const [poly, p] = p1.div(q);
  let result = poly.integrate(x).asExpr();
  if (p.isZero) return mul(coeff, result);
  const [g, h] = ratintRatpart(p, q, x);
  const [Pe, Qe] = asNumerDenom(h);
  const Q = P(Qe, x);
  const [q2, r] = P(Pe, x).div(Q);
  result = add(result, g, q2.integrate(x).asExpr());
  if (!r.isZero) {
    const t = opts.symbol instanceof Sym ? new Dummy(opts.symbol.name, { commutative: opts.symbol.isCommutative }) : new Dummy(opts.symbol ?? 't');
    // Avoid the coefficient swell of resultants over rational functions in t.
    if (Q.degree() > (rationalPoly(r) && rationalPoly(Q) && hasLargeFactor(Q) ? MAX_RATIONAL_LOG_DEGREE : MAX_LOG_DEGREE)) {
      // For square-free Q, the residue at a root a is r(a)/Q'(a).
      // This exact logarithmic RootSum avoids coefficient swell in a
      // resultant over rational functions of an auxiliary variable.
      const qt = xreplace(Q.asExpr(), [[x, t]]);
      const residue = mul(xreplace(r.asExpr(), [[x, t]]), pow(xreplace(Q.diff(x).asExpr(), [[x, t]]), -1));
      const logarithms = RootSum(qt, t, Lambda(t, mul(residue, log(add(x, mul(-1, t))))));
      return mul(coeff, add(result, logarithms));
    }
    const L = ratintLogpart(r, Q, x, t);
    const real = opts.real ?? atoms(f).every((e) => e.key === x.key || isReal(e) === true);
    const eps: Expr[] = [];
    for (const [h0, q1] of L) {
      // the content over the coefficients: a rational number, or 1 for coefficients in t or in parameters
      const hh = h0.asExpr().has(t) ? h0 : P(cancel(mul(h0.asExpr(), pow(gcdList(h0.coeffs()), -1))), x);
      const R = (real ? logToReal(hh, q1, x, t) : undefined) ?? rootSumRadicals(q1, t, hh);
      eps.push(R ?? RootSum(q1.asExpr(), t, Lambda(t, mul(t, log(hh.asExpr())))));
    }
    result = add(result, ...eps);
  }
  return mul(coeff, result);
}

/** An irreducible factor of degree above MAX_LOG_DEGREE. */
function hasLargeFactor(q: Poly): boolean {
  return factorListExpr(q.asExpr())[1].some(([g]) => P(g, defined(q.gens[0], 'generator')).degree() > MAX_LOG_DEGREE);
}

/**
 * SymPy preprocess_roots for coefficients that are monomials in parameters:
 * [c, q1] with the roots of q equal to c times the roots of q1, e.g.
 * 4*a**2*t**2 - 1 -> [1/a, 4*t**2 - 1].
 */
function preprocessRoots(q: Poly, t: Sym): [Expr, Poly] {
  let coeff: Expr = S.One;
  let poly = q;
  const isTerm = (c: Expr) => (c instanceof Mul ? c.args : [c]).every((f) => f instanceof Rational || f instanceof Sym || (f instanceof Pow && f.base instanceof Sym && f.exp instanceof Rational && f.exp.isInteger && f.exp.isPositive));
  if (!q.coeffs().every(isTerm)) return [coeff, poly];
  const gens = sortGens([...q.asExpr().freeSymbols()].filter((g) => g.key !== t.key));
  for (const gen of gens) {
    const inj = Poly.from(poly.asExpr(), [t, gen]);
    const base = inj.monoms().map((m) => defined(m[0], 'degree'));
    let strip = inj.monoms().map((m) => defined(m[1], 'degree'));
    let reverse = false;
    if (defined(strip[0], 'first') < defined(strip[strip.length - 1], 'last')) {
      strip = [...strip].reverse();
      reverse = true;
    }
    // the exponents of gen are ratio times those of t (pairs of zeros aside)
    const pairs = base.map((a, i): [number, number] => [a, defined(strip[i], 'exponent')]).filter(([a, b]) => a || b);
    const ratios = new Set(pairs.map(([a, b]) => (a && b && b % a === 0 ? b / a : NaN)));
    if (ratios.size !== 1 || ratios.has(NaN)) continue;
    let ratio = defined([...ratios][0], 'ratio');
    if (reverse) ratio = -ratio;
    poly = P(xreplace(poly.asExpr(), [[gen, S.One]]), t);
    coeff = mul(coeff, pow(gen, -ratio));
  }
  return [coeff, poly];
}

/**
 * SymPy RootSum(q, Lambda(t, t*log(h)), quadratic=True) for q with
 * factors of degree at most four: the sum of r*log(h(r)) over the roots r
 * of q, with the scale of the roots taken out. Cubic and quartic radicals
 * are used for rational coefficients; larger factors stay as RootSum.
 */
function rootSumRadicals(q: Poly, t: Sym, h: Poly): Expr | undefined {
  const [scale, q1] = preprocessRoots(q, t);
  const he = h.asExpr();
  const terms: Expr[] = [];
  for (const [ge, k] of factorListExpr(q1.asExpr(), [t])[1]) {
    const p = P(ge, t);
    if (p.degree() > 4 || p.degree() > 2 && !rationalPoly(p)) return undefined;
    terms.push(mul(k, add(...roots(ge, t).map((r) => mul(r, log(xreplace(he, [[t, mul(scale, r)]])))))));
  }
  return mul(scale, add(...terms));
}

/**
 * Cancels common polynomial factors in `n/d` with respect to `x` and returns the reduced
 * expression with its scalar coefficient.
 *
 * @see SymPy `sympy.polys.polytools.Poly.cancel`
 */
export function cancelFraction(n: Expr, d: Expr, x: Sym): Expr {
  const [c, p, q] = polyCancel(P(n, x), P(d, x));
  return mul(c, p.asExpr(), pow(q.asExpr(), -1));
}

/** The rational function f of x is one (SymPy is_rational_function), as polynomials in x over its coefficients. */
export function isRationalIn(f: Expr, x: Sym): boolean {
  const [n, d] = asNumerDenom(f);
  try {
    P(n, x);
    P(d, x);
    return true;
  } catch {
    // (Poly.from raises PolificationFailed)
    return false;
  }
}

