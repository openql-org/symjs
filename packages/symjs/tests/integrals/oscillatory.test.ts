// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';

const [x, y] = sj.symbols('x y');
const P = (s: string) => sj.parse(s);
const integral = (f: string, a: sj.ExprLike, b: sj.ExprLike) => sj.integral(P(f), [x, a, b]);

describe('oscillatoryQuadrature', () => {
  it('integrates a wave times an inverse integer power on a half-line (mpmath quadosc)', () => {
    expect(String(sj.oscillatoryQuadrature(integral('2*cos(3*x + 1)/x**3', 2, sj.oo)))).toBe('-0.0214310497607963');
    expect(String(sj.oscillatoryQuadrature(integral('sin(x)/x**2', sj.S.NegativeInfinity, -1)))).toBe('-0.504067061906928');
    expect(String(sj.oscillatoryQuadrature(integral('cos(x)/x', sj.mul(sj.pi, sj.Rational.of(1, 2)), sj.oo)))).toBe('-0.472000651439569');
  });
  it('needs a positive integer precision', () => {
    expect(() => sj.oscillatoryQuadrature(integral('sin(x)/x**2', 1, sj.oo), 0)).toThrow(RangeError);
    expect(() => sj.oscillatoryQuadrature(integral('sin(x)/x**2', 1, sj.oo), 1.5)).toThrow(RangeError);
  });
  it('gives NoMatch outside its form', () => {
    const cases: sj.Expr[] = [
      x,
      sj.integral(P('sin(x)/x**2'), x),
      sj.integral(P('y*sin(x)/x**2'), [x, 1, sj.oo]),
      integral('sin(x)/x**2', 1, 2),
      integral('1/x**2', 1, sj.oo),
      integral('sin(x)', 1, sj.oo),
      integral('sin(x)*x**2', 1, sj.oo),
      integral('sin(x)/sqrt(x)', 1, sj.oo),
      integral('exp(-x)*sin(x)/x**2', 1, sj.oo),
      integral('sin(x**2)/x**2', 1, sj.oo),
      integral('sin(x)/x**2', sj.I, sj.oo),
      integral('sin(x)/x**2', 0, sj.oo),
      integral('sin(x)/x**2', -1, sj.oo),
    ];
    for (const c of cases) expect(sj.oscillatoryQuadrature(c)).toBe(sj.NoMatch);
    void y;
  });
});

it('reflects an odd envelope and gives an exact zero for a zero coefficient', () => {
  expect(String(sj.oscillatoryQuadrature(integral('cos(x)/x', sj.S.NegativeInfinity, sj.mul(sj.pi, sj.Rational.of(-1, 2)))))).toBe('0.472000651439569');
  const zero = new sj.Mul([P('0.0'), P('sin(x)'), P('x**(-2)')]);
  expect(sj.oscillatoryQuadrature(sj.integral(zero, [x, 1, sj.oo]))).toBe(sj.S.Zero);
});
