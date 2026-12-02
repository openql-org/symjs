// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/calculus/doit.ts.
// Evaluation of unevaluated derivatives (doit). Expected values are SymPy 1.14's.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';

const [x] = sj.symbols('x');

const s = (e: unknown): string => String(e);

describe('doit and finite differences', () => {
  it('evaluates limits', () => {
    expect(s(sj.doit(new sj.Limit([sj.mul(sj.sin(x), sj.pow(x, -1)), x, sj.S.Zero])))).toBe('1');
  });
  it('evaluates the entries of a matrix (SymPy MatrixBase.doit)', () => {
    // Matrix([[Integral(x, x), Derivative(x**2, x)]]).doit() -> Matrix([[x**2/2, 2*x]])
    const m = sj.Matrix.of([[new sj.Integral([x!, x!]), new sj.Derivative([sj.pow(x!, 2), x!, sj.S.One])]]);
    expect(s(sj.doit(m))).toBe('Matrix([[x**2/2, 2*x]])');
  });
});

describe('Integral(f, (x, b)): the antiderivative at b', () => {
  const [a, y] = sj.symbols('a y');
  const f = sj.Function('f');
  it('stays unevaluated when the antiderivative is not found (SymPy Integral.doit)', () => {
    expect(s(sj.doit(new sj.Integral([f(x), x, a])))).toBe('Integral(f(x), (x, a))');
    expect(s(sj.doit(new sj.Integral([sj.add(x, f(x)), x, a])))).toBe('Integral(x + f(x), (x, a))');
    expect(s(sj.doit(new sj.Integral([sj.pow(x, 2), x, a])))).toBe('a**3/3');
  });
  it('puts b into the integration limit of indefinite integrals left in the antiderivative', async () => {
    const { antiderivativeAt } = await import('../../src/calculus/doit');
    const v = x as sj.Sym;
    const g = new sj.Integral([sj.exp(sj.pow(x, x)), x]);
    // SymPy: Integral(y*exp(x**x), (x, a)).doit() -> y*Integral(exp(x**x), (x, a))
    expect(s(antiderivativeAt(sj.mul(y, g), v, a))).toBe('y*Integral(exp(x**x), (x, a))');
    // SymPy eval_factored and _eval_interval on x**2/2 + Integral(f(x), x)
    expect(s(antiderivativeAt(sj.add(sj.mul(sj.Rational.of(1, 2), sj.pow(x, 2)), new sj.Integral([f(x), x])), v, a))).toBe(
      'a**2/2 + Integral(f(x), (x, a))',
    );
    // an integral in another variable is an ordinary term
    expect(s(antiderivativeAt(new sj.Integral([sj.mul(x, y), y]), v, a))).toBe('Integral(a*y, y)');
  });
});

describe('evalConcreteValue', () => {
  it('the value of a sum with finite integer limits, for evalf', async () => {
    const { evalConcreteValue } = await import('../../src/calculus/doit');
    const [k, n] = sj.symbols('k n', { integer: true }) as [sj.Sym, sj.Sym];
    const c = (e: sj.Expr) => e as sj.Concrete;
    expect(s(evalConcreteValue(c(sj.Sum(k, [k, 1, 3]))))).toBe('6');
    expect(evalConcreteValue(c(sj.Sum(k, [k, 1, n])))).toBeUndefined();
    expect(evalConcreteValue(c(sj.Sum(k, [k, 1, 5000])))).toBeUndefined();
    expect(evalConcreteValue(c(sj.Sum(k.mul(x), [k, 1, 3])))).toBeUndefined();
  });
});

it('evaluates convergent numerical sums and rejects a divergent series', async () => {
  const { evalConcreteValue } = await import('../../src/calculus/doit');
  const k = sj.symbol('k', { integer: true });
  const sum = (term: sj.Expr) => sj.Sum(term, [k, 1, sj.S.Infinity]) as sj.Concrete;
  expect(evalConcreteValue(sum(sj.pow(2, sj.neg(k))))?.key).toBe(sj.S.One.key);
  expect(() => evalConcreteValue(sum(sj.pow(k, -1)))).toThrow(RangeError);
  expect(evalConcreteValue(sum(sj.mul(x, k)))).toBeUndefined();
});

it('evaluates the derivatives left in the result of a derivative (SymPy Derivative.doit)', () => {
  const x = new sj.Sym('x');
  const f = sj.SymFunction('f', { assumptions: { real: true } })(x);
  expect(String(sj.doit(sj.derivative(sj.Abs(f), [[f, 1]])))).toBe('sign(f(x))');
  // diff leaves the inner derivative
  expect(String(sj.diff(sj.Abs(f), f))).toBe('sign(f(x))*Derivative(f(x), f(x))');
  // a derivative that does not evaluate stays
  const g = sj.SymFunction('g')(x);
  expect(String(sj.doit(sj.derivative(g, [[x, 1]])))).toBe('Derivative(g(x), x)');
});

it('rewrites the sign of a nonzero argument by its absolute value (SymPy sign.doit)', () => {
  const y = new sj.Sym('y', { imaginary: true });
  const n = new sj.Sym('n', { nonzero: true });
  const x = new sj.Sym('x');
  expect(String(sj.doit(sj.sign(sj.add(1, y))))).toBe('(y + 1)/sqrt(1 - y**2)');
  expect(String(sj.doit(sj.mul(2, sj.sign(n))))).toBe('2*n/Abs(n)');
  expect(String(sj.doit(sj.sign(x)))).toBe('sign(x)');
  // SymPy test_derivatives_issue_4757
  const f = sj.SymFunction('f')(y);
  expect(String(sj.doit(sj.subs(sj.diff(sj.Abs(f), y), [[f, sj.add(1, y)]])))).toBe('-y/sqrt(1 - y**2)');
});

it('forwards manual integration hints to scalar and matrix entries', () => {
  const integrand = sj.parse('1/sqrt(x**2 - 1)');
  const integral = sj.integral(integrand, [x, -2, -1]);
  const expected = '-log(4 - 2*sqrt(3)) + log(2)';
  expect(String(sj.doit(integral, { manual: true }))).toBe(expected);
  expect(String(sj.doit(sj.Matrix.of([[integral]]), { manual: true }).get(0, 0))).toBe(expected);
});

describe('numerical value of an infinite sum without a closed form', () => {
  it('sums by the Euler-Maclaurin formula (SymPy evalf_sum)', async () => {
    const sj = await import('../../src');
    const k = new sj.Sym('k');
    const N = (src: string, a: unknown, b: unknown, n: number): string => String(sj.evalf(sj.Sum(sj.parse(src), [k, a as never, b as never]), n));
    expect(N('k**(-k)', 1, sj.oo, 4)).toBe('1.291');
    expect(N('k**(-k)', 1, sj.oo, 15)).toBe('1.29128599706266');
    expect(N('1/(k**2*log(k + 1))', 1, sj.oo, 6)).toBe('1.88204');
    expect(N('sin(k)/k', 1, sj.oo, 2)).toBe('1.1');
    expect(N('k**(-k)', sj.rational(1, 2), sj.oo, 6)).toContain('Sum(');
    expect(N('(1 - k)**(k - 1)', sj.S.NegativeInfinity, 0, 6)).toContain('Sum(');
    expect(N('abs(k)**(-abs(k))', sj.S.NegativeInfinity, sj.oo, 6)).toContain('Sum(');
    expect(N('sqrt(sin(pi*k)**2)/k**2', 1, sj.oo, 6)).toContain('Sum(');
  }, 120_000);

  it('sums again with more terms while the error estimate exceeds the precision', async () => {
    const sj = await import('../../src');
    const k = new sj.Sym('k', { integer: true, positive: true });
    // at 7 bits the corrections after 14 terms grow with the frequency 15; after 28 terms they fall below 2**-7
    // (the sum is 2*zeta(11/10) plus a bounded oscillating part, 21.537...)
    const sum = sj.Sum(sj.parse('(2 + sin(15*k))/k**(11/10)', { locals: { k } }), [k, 1, sj.oo]);
    expect(String(sj.evalf(sum, 1))).toBe('2.e+1');
  }, 120_000);
});
