// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Numerical roots of a univariate polynomial (SymPy nroots):
 * Durand-Kerner in double precision followed by arbitrary-precision
 * Newton refinement (or, for an ill-conditioned polynomial, Durand-Kerner at
 * the precision of mpmath polyroots), sorted like SymPy (real roots first).
 */

import { DomainError } from '../core/errors';
import { at, first } from '../core/guard';
import type { Expr, ExprLike, Sym } from '../core/nodes';
import { Float, Rational, S } from '../core/nodes';
import { add, mul, sympify } from '../core/ops';
import * as F from '../numeric/mpf';
import * as M from '../numeric/mpfun';
import type { Mpc } from '../numeric/mpfun';
import { MultivariatePolynomialError } from './polyerrors';
import { Poly, rootHooks } from './sympoly';
import { evalAdaptive } from '../numeric/mpeval';
import { freeSymbols } from '../core/traverse';
import { NoConvergence } from '../numeric/mphyper';

export { NoConvergence } from '../numeric/mphyper';

type C = { re: number; im: number };
const cm = (a: C, b: C): C => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
const cs = (a: C, b: C): C => ({ re: a.re - b.re, im: a.im - b.im });
const cdv = (a: C, b: C): C => {
  const d = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
};

function durandKerner(coeffs: C[], scaled = false): C[] {
  const n = coeffs.length - 1;
  const lc = first(coeffs);
  const a = coeffs.map((c) => cdv(c, lc));
  const evalP = (z: C): C => a.reduce<C>((acc, c) => ({ re: acc.re * z.re - acc.im * z.im + c.re, im: acc.re * z.im + acc.im * z.re + c.im }), { re: 0, im: 0 });
  let z: C[] = Array.from({ length: n }, (_, k) => {
    const r = 0.4;
    const t = 0.9;
    let p: C = { re: 1, im: 0 };
    for (let i = 0; i < k; i++) p = cm(p, { re: r, im: t });
    return p;
  });
  for (let it = 0; it < 500; it++) {
    let delta = 0;
    z = z.map((zi, i) => {
      let den: C = { re: 1, im: 0 };
      z.forEach((zj, j) => {
        if (j !== i) den = cm(den, cs(zi, zj));
      });
      const step = cdv(evalP(zi), den);
      delta = Math.max(delta, Math.hypot(step.re, step.im));
      return cs(zi, step);
    });
    if (delta < 1e-15) break;
  }
  if (scaled || z.every((r) => Number.isFinite(r.re) && Number.isFinite(r.im))) return z;
  // Scale the variable using the coefficient magnitudes before retrying.
  const radius = a.reduce((r, c, i) => i === 0 ? r : Math.max(r, Math.hypot(c.re, c.im) ** (1 / i)), 1);
  const reduced = a.map((c, i) => {
    const scale = radius ** -i;
    return { re: c.re * scale, im: c.im * scale };
  });
  return durandKerner(reduced, true).map((r) => ({ re: r.re * radius, im: r.im * radius }));
}

/** The coefficients as complex numbers at the given binary precision. */
const mpCoeffs = (coeffs: readonly Expr[], wp: number): Mpc[] => coeffs.map((c) => (c instanceof Rational ? [F.fromRational(c.p, c.q, wp), F.ZERO] : evalAdaptive(c, wp)));

/** The binary magnitude of a complex number (minus infinity for zero). */
const cmag = (z: Mpc): number => Math.max(F.isZero(z[0]) ? -Infinity : F.mag(z[0]), F.isZero(z[1]) ? -Infinity : F.mag(z[1]));

/**
 * Durand-Kerner iteration at the working precision wp, updating the roots in place, from the
 * starting points (0.4 + 0.9i)**k (mpmath polyroots).
 */
function durandKernerMp(coeffs: readonly Expr[], wp: number, prec: number, maxsteps: number): { roots: Mpc[]; converged: boolean } {
  const cf0 = mpCoeffs(coeffs, wp);
  const lead = first(cf0);
  const cf = cf0.map((c) => M.cdiv(c, lead, wp));
  const deg = cf.length - 1;
  const horner = (z: Mpc): Mpc => cf.reduce<Mpc>((acc, c) => M.cadd(M.cmul(acc, z, wp), c, wp), M.C0);
  const seed: Mpc = [F.fromRational(2n, 5n, wp), F.fromRational(9n, 10n, wp)];
  const roots: Mpc[] = Array.from({ length: deg }, (_, k) => M.cpowInt(seed, BigInt(k), wp));
  for (let step = 0; step < maxsteps; step++) {
    let err = -Infinity;
    for (let i = 0; i < deg; i++) {
      const p = at(roots, i);
      const x = roots.reduce((acc, r, j) => (j === i ? acc : M.cdiv(acc, M.csub(p, r, wp), wp)), horner(p));
      roots[i] = M.csub(p, x, wp);
      err = Math.max(err, cmag(x));
    }
    if (err < -prec) return { roots, converged: true };
  }
  return { roots, converged: roots.length === 0 };
}

/** Whether two of the roots agree to about half the precision (a sign that the iteration failed). */
function hasRepeated(roots: readonly Mpc[], prec: number): boolean {
  return roots.some((r, i) => roots.some((t, j) => j > i && cmag(M.csub(r, t, prec)) < Math.max(cmag(r), 0) - prec / 2));
}

/** Newton refinement of a root at the given binary precision. */
function refine(coeffs: Expr[], z0: C, prec: number): Mpc {
  const wp = prec + 30;
  const cf = mpCoeffs(coeffs, wp);
  const dcf: Mpc[] = cf.slice(0, -1).map((c, i) => M.cmul(c, [F.fromInt(BigInt(cf.length - 1 - i)), F.ZERO], wp));
  const horner = (cs0: Mpc[], z: Mpc): Mpc => cs0.reduce<Mpc>((acc, c) => M.cadd(M.cmul(acc, z, wp), c, wp), M.C0);
  let z: Mpc = [F.fromNumber(z0.re), F.fromNumber(z0.im)];
  // Newton's iteration, stopped at a critical point (where it is undefined)
  let d = horner(dcf, z);
  for (let i = 0; i < 200 && !(F.isZero(d[0]) && F.isZero(d[1])); i++) {
    const step = M.cdiv(horner(cf, z), d, wp);
    z = M.csub(z, step, wp);
    const mag = Math.max(F.mag(step[0]), F.mag(step[1]));
    if (mag < Math.max(F.mag(z[0]), F.mag(z[1]), -wp) - wp) break;
    d = horner(dcf, z);
  }
  return z;
}

/**
 * Approximates the polynomial roots to the requested number of decimal digits.
 *
 * @param fIn - Polynomial to operate on.
 * @param n - Requested decimal precision.
 * @param x - Polynomial generator.
 * @param opts - Optional iteration limit for the arbitrary-precision solver.
 * @returns The numerical root list.
 * @throws DomainError when a coefficient cannot be evaluated numerically.
 * @throws NoConvergence when the requested iteration limit is exhausted.
 * @see SymPy `sympy.polys.polytools.nroots`
 * @example
 * ```ts
 * import { ex, nroots } from '@symjs/symjs';
 *
 * nroots(ex`x**2 - 3`); // => [-1.73205080756888, 1.73205080756888]
 * ```
 */
export function nroots(fIn: ExprLike | Poly, n = 15, x?: Sym, opts: { maxSteps?: number } = {}): Expr[] {
  const { maxSteps } = opts;
  if (maxSteps !== undefined && (!Number.isSafeInteger(maxSteps) || maxSteps < 0)) {
    throw new RangeError('nroots: maxSteps must be a nonnegative safe integer');
  }
  let p = fIn instanceof Poly ? fIn : Poly.from(sympify(fIn), x ? [x] : undefined);
  // numeric generators such as sqrt(2) belong to the coefficients
  const syms = p.gens.filter((g) => freeSymbols(g).size > 0);
  if (syms.length === 1 && p.gens.length > 1) p = Poly.from(p.asExpr(), syms);
  if (p.isMultivariate) throw new MultivariatePolynomialError('nroots requires a univariate polynomial');
  const coeffs = p.allCoeffs().map((c) => {
    if (!(c instanceof Rational) && freeSymbols(c).size > 0) throw new DomainError('nroots: numeric coefficients expected');
    return c;
  });
  const prec = F.dpsToPrec(n);
  // with rational coefficients the roots of each square-free factor, repeated
  // by its multiplicity (Newton converges to simple roots only)
  const parts: [Expr[], number][] = coeffs.every((c) => c instanceof Rational) ? p.sqfList()[1].map(([f, k]) => [f.allCoeffs(), k]) : [[coeffs, 1]];
  const roots = parts.flatMap(([cs, k]) => {
    const workingPrecision = prec + 10 * (cs.length - 1);
    let refined: Mpc[];
    if (maxSteps !== undefined) {
      const result = durandKernerMp(cs, workingPrecision, prec, maxSteps);
      if (!result.converged) throw new NoConvergence(`nroots did not converge in ${maxSteps} steps`);
      refined = result.roots;
    } else {
      const approx = durandKerner(cs.map((c) => (c instanceof Rational ? { re: c.value, im: 0 } : c.toComplex())));
      refined = approx.map((z) => refine(cs, z, prec));
      // Retry an ill-conditioned polynomial at higher working precision.
      if (hasRepeated(refined, prec)) refined = durandKernerMp(cs, workingPrecision, prec, 50 + 10 * cs.length).roots;
    }
    return refined.flatMap((r) => Array.from({ length: k }, () => r));
  });
  const tol = -prec + 4;
  const items = roots.map((r) => {
    const reMag = F.mag(r[0]);
    const imMag = F.mag(r[1]);
    const isReal = F.isZero(r[1]) || imMag < Math.max(reMag, 0) + tol || imMag < tol;
    const re = reMag < tol ? 0 : F.toNumber(F.round(r[0], prec));
    return { r, isReal, re, im: isReal ? 0 : F.toNumber(F.round(r[1], prec)) };
  });
  items.sort((a, b) => (a.isReal ? 0 : 1) - (b.isReal ? 0 : 1) || a.re - b.re || Math.abs(a.im) - Math.abs(b.im) || Math.sign(a.im) - Math.sign(b.im));
  return items.map(({ r, isReal }) => {
    const re = F.isZero(r[0]) || F.mag(r[0]) < tol ? S.Zero : Float.fromPrec(r[0], prec);
    // a zero root is the integer 0 (SymPy sympifies mpmath's cleaned-up zero)
    if (isReal) return re;
    return add(re, mul(Float.fromPrec(r[1], prec), S.I));
  });
}

rootHooks.nroots = (f, n) => nroots(f, n);
