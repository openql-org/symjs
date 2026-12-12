// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { at } from '../core/guard';
import { Float, Fn, Integral, Mul, Pow, Rational, S, Sym, type Expr } from '../core/nodes';
import { mul } from '../core/ops';
import { NoMatch, type NoMatchResult } from '../core/truth';
import { xreplace } from '../core/traverse';
import { diff } from '../calculus/diff';
import * as F from '../numeric/mpf';
import * as M from '../numeric/mpfun';
import { quadZeroInf } from '../numeric/mpquad';

/**
 * Numerically integrates a sine or cosine with affine phase and a real inverse integer
 * power envelope on a half-line that stays away from zero, at `digits` decimal digits.
 *
 * @param integral - The improper integral over a half-line.
 * @param digits - The requested decimal precision.
 * @returns The quadrature result, or NoMatch for an unsupported integral.
 * @throws RangeError when the requested precision is not a positive integer.
 */
export function oscillatoryQuadrature(integral: Expr, digits = 15): Expr | NoMatchResult {
  if (!Number.isSafeInteger(digits) || digits < 1) throw new RangeError('precision must be a positive integer');
  if (!(integral instanceof Integral)) return NoMatch;
  const { integrand, limits, variable } = integral;
  if (!limits || !(variable instanceof Sym) || integral.freeSymbols().size) return NoMatch;
  const [a, b] = limits;
  const reflected = a.equals(S.NegativeInfinity);
  if (!reflected && !b.equals(S.Infinity)) return NoMatch;
  const endpoint = reflected ? b : a;
  const factors = integrand instanceof Mul ? integrand.args : [integrand];
  const wave = factors.find((f): f is Fn => f instanceof Fn && ['sin', 'cos'].includes(f.name) && f.has(variable));
  const envelope = factors.find((f): f is Pow => f instanceof Pow && f.base.equals(variable));
  if (!wave || !envelope || !(envelope.exp instanceof Rational) || envelope.exp.q !== 1n || envelope.exp.p >= 0n) return NoMatch;
  const coefficient = mul(...factors.filter(f => f !== wave && f !== envelope));
  const phase = at(wave.args, 0);
  const slope = diff(phase, variable);
  if (coefficient.has(variable) || slope.has(variable)) return NoMatch;

  const prec = F.dpsToPrec(digits);
  const work = prec + 32;
  const real = (expr: Expr): F.Mpf | undefined => {
    const result = expr.evalf(F.precToDps(work) + 3);
    if (result instanceof Float) return result.mpf;
    if (result instanceof Rational) return F.div(F.fromInt(result.p), F.fromInt(result.q), work);
    return undefined;
  };
  const start = real(endpoint);
  const rate = real(reflected ? mul(-1, slope) : slope);
  const angle = real(xreplace(phase, new Map([[variable, endpoint]])));
  const scale = real(coefficient);
  if (!start || !rate || !angle || !scale || F.isZero(rate)) return NoMatch;
  const radius = reflected ? F.neg(start) : start;
  if (radius.man <= 0n) return NoMatch;

  // After reflection to the positive half-line, deform the exponential integral
  // onto u = radius + i*t/rate. Then exp(i*rate*(u-radius)) = exp(-t).
  // The inverse integer power is analytic in the swept quadrant and the arc
  // contribution tends to zero. Taking a component recovers the sine or cosine.
  const [sin, cos] = M.sinCos(angle, work);
  const inverseRate = F.div(F.ONE, rate, work);
  const power = envelope.exp.p;
  const [re, im] = quadZeroInf((t, wp) => {
    const u: M.Mpc = [radius, F.mul(t, inverseRate, wp)];
    const weight = M.exp(F.neg(t), wp);
    return M.cmul([weight, F.ZERO], M.cpowInt(u, power, wp), wp);
  }, work);
  const rotated = M.cmul([cos, sin], M.cmul([F.ZERO, inverseRate], [re, im], work), work);
  const signedScale = reflected && power % 2n !== 0n ? F.neg(scale) : scale;
  const result = F.mul(signedScale, wave.name === 'cos' ? rotated[0] : rotated[1], prec);
  return F.isZero(result) ? S.Zero : Float.fromPrec(result, prec);
}
