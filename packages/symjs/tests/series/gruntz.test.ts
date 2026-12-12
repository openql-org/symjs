// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/series/gruntz.ts.
// Limits at infinity by the Gruntz algorithm. Expected values are those of SymPy 1.14 (gruntz).

import { describe, expect, it } from 'vitest';
import { Dummy, oo, parse, symbols, sstr } from '../../src';
import { Gruntz, GruntzError, SignUnknownError, gruntz, monomialLead } from '../../src/series/gruntz';
import type { Expr } from '../../src/core/nodes';
import { add, exp, mul, pow } from '../../src/core/ops';

const [x] = symbols('x');
const P = (s: string) => parse(s);
const G = (s: string, z0 = 'oo', dir: '+' | '-' = '+') => sstr(gruntz(P(s), x, P(z0), dir));

describe('gruntz: limits as in SymPy 1.14', () => {
  it.each([
    ['exp(x)/x', 'oo', 'oo'],
    ['x**1000/((x + 1)**1000 + exp(-x))', 'oo', '1'],
    ['(2**(x + 1) + 3**(x + 1))/(2**x + 3**x)', 'oo', '3'],
    ['(3**x + 2*x**10)/(x**10 + exp(x))', '-oo', '2'],
    ['x/factorial(x)', 'oo', '0'],
    ['16**x/(x*binomial(2*x, x)**2)', 'oo', 'pi'],
    ['x*(-2*x**3 - x**2*(2*x**3 - 2)*polygamma(0, x**3 + 1) + x**2*(2*x**3 - 2)*polygamma(0, x**3 + x + 1) + x + 3)/2', 'oo', '1/3'],
    ['log(x + exp(3*x))/log(x**100 + exp(x))', 'oo', '3'],
    ['(3**(1/x) + 5**(1/x))**x', '0', '5'],
    ['I*exp(x)', 'oo', 'oo*I'],
    ['-x*exp(x)', 'oo', '-oo'],
    // hyperbolic functions and Bessel functions of a growing argument are rewritten with exponentials
    ['(tanh(x) - 1)*exp(2*x)', 'oo', '-2'],
    ['sinh(x)*exp(-x)', 'oo', '1/2'],
    ['cosh(x)*exp(-x)', 'oo', '1/2'],
    ['(coth(x) - 1)*exp(2*x)', 'oo', '2'],
    ['x*sech(x)', 'oo', '0'],
    ['x*csch(x)', '-oo', '0'],
    ['sinh(x)/cosh(x)', '-oo', '-1'],
    ['besselk(1, x)*exp(x)*sqrt(x)', 'oo', 'sqrt(2)*sqrt(pi)/2'],
    ['besselk(0, x)*besseli(0, x)*x', 'oo', '1/2'],
    ['besseli(0, x + 1)/besseli(0, x)', 'oo', 'E'],
    ['Ei(x + exp(-x))*exp(-x)*x', 'oo', '1'],
    ['exp(x + x**2)*(erf(x + exp(-x)) - erf(x))', 'oo', '2/sqrt(pi)'],
    ['(x**(-x - 1)*(x**(x + 1) + (x + 1)**x))**x', 'oo', 'exp(E)'],
  ])('gruntz(%s, x, %s) = %s', (e, z0, expected) => {
    expect(G(e, z0)).toBe(expected);
  });

  it('approaches a finite point from either side', () => {
    expect(G('exp(-1/x)', '0', '+')).toBe('0');
    expect(G('exp(-1/x)', '0', '-')).toBe('oo');
  });

  it('raises GruntzError for what it cannot decide', () => {
    // several arguments depending on x, an unknown growth, a symbolic sign, no nonzero term
    // (and a Bessel function whose argument has no limit by the algorithm: SymPy returns the Limit)
    for (const e of ['polygamma(x, x)', 'uppergamma(x, 1)/gamma(x)', 'exp(x*y)', 'x**y + x', 'x**I + x', 'x*(1 - cos(1/x)**2 - sin(1/x)**2)', 'besseli(0, x*sin(x) + 2*x)*exp(-2*x)']) {
      expect(() => gruntz(P(e), x, oo, '+')).toThrow(GruntzError);
    }
    expect(() => gruntz(P('f(x)'), x, oo, '+')).toThrow(RangeError);
    expect(() => new Gruntz(3).limitinf(P('exp(exp(x))/exp(x)'), x)).toThrow('too many steps');
    // SymPy: NotImplementedError (Result depends on the sign of sign(y))
    expect(() => gruntz(P('exp(x*y)'), x, oo, '+')).toThrow(SignUnknownError);
  });
});

describe('gruntz: the sign at infinity', () => {
  const p = new Dummy('p', { positive: true });
  const g = new Gruntz();
  const S = (s: string) => sstr(g.sign(parse(s).subs(x, p), p));
  it('follows SymPy sign()', () => {
    expect(sstr(g.sign(x, x))).toBe('1');
    expect(sstr(g.sign(p, p))).toBe('1');
    expect(S('1 - x')).toBe('-1');
    expect(S('(1 - x)**3')).toBe('-1');
    expect(S('(1 - x)**(1/2)')).toBe('I');
    expect(S('exp(I*x)')).toBe('1');
    expect(S('(x - 2)*(x - 3)')).toBe('1');
    expect(S('(log(2)/log(2/3) - log(4/3)/log(2/3) + 1)*x')).toBe('0');
    expect(S('(log(2)/log(2/3) - log(4/3)/log(2/3) + 1)*(x - 2)')).toBe('0');
    expect(S('y')).toBe('sign(y)');
    expect(S('sin(1)')).toBe('1');
    // constants whose sign the assumptions leave open (SymPy: 1 and -1)
    expect(S('besselj(0, 1)')).toBe('1');
    expect(S('besselj(0, 3)')).toBe('-1');
  });
});

describe('Gruntz.compare', () => {
  it.each([
    ['log(x)', 'x', '<'],
    ['x', 'exp(x)', '<'],
    ['exp(x)', 'x**5', '>'],
    ['exp(x)', 'exp(-x)', '='],
    ['exp(x)', 'exp(x + exp(-x))', '='],
  ])('compares %s and %s at infinity', (a, b, expected) => {
    expect(new Gruntz().compare(P(a), P(b), x)).toBe(expected);
  });
});

describe('gruntz: the leading monomial with real exponents', () => {
  const w = new Dummy('w', { positive: true });
  const L = new Dummy('L');
  const M = (s: string) => {
    const r = monomialLead(parse(s).subs(x, w), w, L, x, mul(-1, x));
    return `${sstr(r.c)} ${sstr(r.e)}`;
  };
  it('multiplies, adds and raises leading terms', () => {
    expect(M('3*x**sqrt(2) + x')).toBe('1 1');
    expect(M('x**sqrt(2) + 2*x**sqrt(2)')).toBe('3 sqrt(2)');
    expect(M('exp(2 + x**sqrt(2))')).toBe('exp(2) 0');
    expect(M('2**x')).toBe('1 0');
    expect(M('log(x**sqrt(2))')).toBe('sqrt(2)*_L 0');
    expect(M('log(1 + x**sqrt(2))')).toBe('1 sqrt(2)');
    expect(M('cos(x**sqrt(2))')).toBe('1 0');
    expect(M('atan(2 + x**sqrt(2))')).toBe('atan(2) 0');
  });
  it('turns exp(c*log(w)) into a power of w unless c depends on x', () => {
    const lead = (e: Expr) => {
      const r = monomialLead(e, w, L, x, mul(-1, x));
      return `${sstr(r.c)} ${sstr(r.e)}`;
    };
    const lw = parse('log(x)').subs(x, w);
    expect(lead(exp(add(mul(3, lw), w)))).toBe('1 3');
    expect(lead(exp(add(mul(lw, pow(x, -1)), w)))).toBe('exp(-1) 0');
    expect(() => lead(exp(add(pow(lw, 2), w)))).toThrow(GruntzError);
  });
  it('does not decide singular or cancelling terms', () => {
    for (const s of ['exp(1/x**sqrt(2))', 'x**sqrt(2) - x**sqrt(2)*(1 + x)', 'sin(x**sqrt(2))', 'cot(x**sqrt(2))', 'cos(1/x**sqrt(2))']) {
      expect(() => monomialLead(parse(s).subs(x, w), w, L, x, mul(-1, x)), s).toThrow(GruntzError);
    }
    expect(() => monomialLead(parse('f(x)').subs(x, w), w, L, x, mul(-1, x))).toThrow(GruntzError);
  });
});

it('expands gamma near zero and scaled Ei at a moving center', () => {
  expect(G('gamma(1/x)/x')).toBe('1');
  expect(G('(Ei(x-exp(-exp(x)))-Ei(x))*exp(-x)*exp(exp(x))*x')).toBe('-1');
});

it('takes signed, imaginary and scaled limits', async () => {
  const sj = await import('../../src');
  expect(G('2*I*exp(x)')).toBe('oo*I');
  expect(G('I*x*exp(x)')).toBe('oo*I');
  expect(G('erfc(x)*exp(x**2)*x')).toBe('1/sqrt(pi)');
  expect(G('x*tanh(1/x)')).toBe('1');
  expect(String(new Gruntz().limitinf(sj.fn('tanh', [sj.neg(x)], { evaluate: false }), x))).toBe('-1');
  expect(() => G('x**y')).toThrow('the sign of the exponent');
  expect(new Gruntz().mrv(exp(exp(x)), x)[0].size).toBe(1);
  expect(G('x*log(x/E) - loggamma(x+1)')).toBe('-oo');
});

it('cancels the logarithm of the most rapidly varying exponential', async () => {
  const sj = await import('../../src');
  const scale = exp(sj.neg(x));
  const logarithm = sj.fn('log', [scale], { evaluate: false });
  const expression = add(x, logarithm, scale);
  expect(new Gruntz().mrvLeadterm(expression, x).map(String)).toEqual(['1', '1']);
});

it('approaches from the right by default', () => {
  expect(sstr(gruntz(P('1/x'), x, P('0')))).toBe('oo');
  expect(sstr(gruntz(P('1/x'), x, P('0'), '-'))).toBe('-oo');
});

it('rewrites nested exponentials when combining comparable growth rates', () => {
  expect(G('(exp(x) + exp(x - exp(-x)))*exp(-x)')).toBe('2');
});

describe('the limit of exp(f) from the dominant monomial of f when the steps run out', async () => {
  const sj = await import('../../src');
  const { gruntz, monomialLead } = await import('../../src/series/gruntz');
  const x = sj.symbol('x');
  const c = sj.symbol('c', { positive: true });
  const w = sj.symbol('w');
  const L = sj.symbol('L');
  const P = (s: string) => sj.parse(s, { locals: { c, w, L } } as never);
  it.each([
    ['x', 'oo'], ['1/x', '1'], ['c*x', 'oo'], ['x**2*log(x)', 'oo'], ['log(x)**2', 'oo'], ['(x*log(x))**2', 'oo'],
    ['log(x)*log(log(x))', 'oo'], ['log(x + x**2)*log(x)', 'oo'], ['log(x + c*x)*log(x)', 'oo'],
    ['log(exp(3*x) + exp(2*x))*x', 'oo'], ['log(x + exp(x))*x', 'oo'], ['log(log(x) + x)*log(x)', 'oo'],
  ])('exp(%s) tends to %s', (f, want) => {
    expect(String(gruntz(sj.exp(P(f)), x, sj.oo, '+', 1))).toBe(want);
  });
  it.each(['-x', 'log(x - 1)*log(x)', 'log(1/x + 2)*log(x)', 'log(exp(1/x) + 2)*log(x)', 'log(exp(c*x) + exp(x))*x', 'sin(x)', 'x**(1/2)', 'sin(x)**2'])(
    'exp(%s) is not decided by its monomial', (f) => {
      expect(() => gruntz(sj.exp(P(f)), x, sj.oo, '+', 1)).toThrow(sj.NotImplementedError);
    });
  it('compares constant exponents by their values', () => {
    const lead = (s: string) => {
      const m = monomialLead(P(s), w, L, x, sj.log(w));
      return `${String(m.c)} ${String(m.e)}`;
    };
    expect(lead('w**(log(2) + log(3) - log(6)) + 1')).toBe('2 0');
    expect(lead('w**log(6) + w**(log(2) + log(3))')).toBe('2 log(2) + log(3)');
    expect(lead('w**(log(2) + log(3) - log(6) + 1/10**40) + 1')).toBe('1 0');
    expect(() => lead('w**I + 1')).toThrow(sj.NotImplementedError);
    expect(() => lead('w**y + 1')).toThrow(sj.NotImplementedError);
  });
  it('replaces exp(polygamma(0, t)) by t - 1/2 (SymPy limit)', () => {
    const psi = P('polygamma(0, x)');
    expect(String(gruntz(sj.mul(2, sj.exp(sj.exp(psi)), sj.exp(sj.mul(-1, x))), x, sj.oo))).toBe('2*exp(-1/2)');
    expect(String(gruntz(sj.mul(-2, sj.exp(sj.exp(psi)), sj.exp(sj.mul(-1, x))), x, sj.oo))).toBe('-2*exp(-1/2)');
    expect(String(gruntz(sj.sub(sj.mul(2, sj.exp(psi)), sj.mul(2, x)), x, sj.oo))).toBe('-1');
    // a factor of unknown sign is not taken out
    expect(() => gruntz(sj.mul(sj.symbol('y'), sj.exp(sj.exp(psi)), sj.exp(sj.mul(-1, x))), x, sj.oo)).toThrow(sj.NotImplementedError);
  });
});
