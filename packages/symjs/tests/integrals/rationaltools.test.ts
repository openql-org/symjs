// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/integrals/rationaltools.ts (SymPy ratint). Expected values are those of SymPy 1.14.

import { describe, expect, it } from 'vitest';
import { Sym, parse, sstr, diff, nroots, doit } from '../../src';
import { Poly } from '../../src/polys/sympoly';
import { RootSumNode } from '../../src/polys/rootsum';
import { cast, defined } from '../../src/core/guard';
import { cancelFraction, isRationalIn, logToAtan, logToReal, ratint, ratintLogpart, ratintRatpart } from '../../src/integrals/rationaltools';

const x = new Sym('x');
const t = new Sym('t');
const P = (s: string, g: Sym = x) => Poly.from(parse(s), [g]);
const R = (s: string): string => {
  const r = ratint(parse(s), x);
  return r === undefined ? 'None' : sstr(r);
};

describe('ratint', () => {
  it.each([
    ['1/(x**2+2*a*x+a**2)', '-1/(a + x)'],
    ['x/(x**2+2*a*x+a**2)', 'a/(a + x) + log(a + x)'],
    ['(x+1)/(x-a)**2', '(-a - 1)/(-a + x) + log(-a + x)'],
    ['1/(x**2-a**2)', '(log(-a + x)/2 - log(a + x)/2)/a'],
    ['1/(x**2+a)', '-sqrt(-1/a)*log(-a*sqrt(-1/a) + x)/2 + sqrt(-1/a)*log(a*sqrt(-1/a) + x)/2'],
    ['1/(x**2+a**2)', '(-I*log(-I*a + x)/2 + I*log(I*a + x)/2)/a'],
    ['x/(x**2+a)', 'log(a + x**2)/2'],
    ['1/((x+a)*(x+b))', 'log(-a**2/(2*(a - b)) + a*b/(a - b) + a/2 - b**2/(2*(a - b)) + b/2 + x)/(a - b) - log(a**2/(2*(a - b)) - a*b/(a - b) + a/2 + b**2/(2*(a - b)) + b/2 + x)/(a - b)'],
    ['1/(x**3+a)', 'RootSum(27*_t**3*a**2 - 1, Lambda(_t, _t*log(3*_t*a + x)))'],
    ['1/(x**2+I)', '-sqrt(I)*log(x - sqrt(I)*I)/2 + sqrt(I)*log(x + sqrt(I)*I)/2'],
    ['1/(x**2-2)', 'sqrt(2)*log(x - sqrt(2))/4 - sqrt(2)*log(x + sqrt(2))/4'],
    ['1/(x**2+2*x+5)', 'atan(x/2 + 1/2)/2'],
    ['x/(x**2-2)', 'log(x**2 - 2)/2'],
    ['1/(x**3+1)', 'log(x + 1)/3 - log(x**2 - x + 1)/6 + sqrt(3)*atan(2*sqrt(3)*x/3 - sqrt(3)/3)/3'],
    ['(x**2+1)/(x**3-x)', '-log(x) + log(x**2 - 1)'],
    ['1/(x**3-2)', '2**(1/3)*log(x - 2**(1/3))/6 - 2**(1/3)*log(x**2 + 2**(1/3)*x + 2**(2/3))/12 - 2**(1/3)*sqrt(3)*atan(2**(2/3)*sqrt(3)*x/3 + sqrt(3)/3)/6'],
    ['1/x+1/(x+1)', 'log(x**2 + x)'],
    ['-1/(1-x**2)**2', 'x/(2*x**2 - 2) + log(x - 1)/4 - log(x + 1)/4'],
    ['1/(x*(x-1)**2)', 'log(x) - log(x - 1) - 1/(x - 1)'],
    ['1/(x**2+1)**2', 'x/(2*x**2 + 2) + atan(x)/2'],
    ['2/(x+1)**2', '-2/(x + 1)'],
    ['x**2/(x**2+1)', 'x - atan(x)'],
    ['3/(2*x**2+4)', '3*sqrt(2)*atan(sqrt(2)*x/2)/4'],
    ['(x**3+2)/(x**4+x**2+1)', '-log(x**2 - x + 1)/4 + 3*log(x**2 + x + 1)/4 + sqrt(3)*atan(2*sqrt(3)*x/3 - sqrt(3)/3)/6 + sqrt(3)*atan(2*sqrt(3)*x/3 + sqrt(3)/3)/2'],
    ['(x**2-1)/(x**4+x**2+1)', 'log(x**2 - x + 1)/2 - log(x**2 + x + 1)/2'],
    ['1/(x**2+x+1)**2', '(2*x + 1)/(3*x**2 + 3*x + 3) + 4*sqrt(3)*atan(2*sqrt(3)*x/3 + sqrt(3)/3)/9'],
    ['x**5/(x**2+1)**3', '(4*x**2 + 3)/(4*x**4 + 8*x**2 + 4) + log(x**2 + 1)/2'],
    ['1/(x**4+x**2)', '-atan(x) - 1/x'],
    ['(3*x+2)/(x**2-5*x+6)', '11*log(x - 3) - 8*log(x - 2)'],
    ['1/(x**2-2*x-1)', '-sqrt(2)*log(x - 1 + sqrt(2))/4 + sqrt(2)*log(x - sqrt(2) - 1)/4'],
    ['x/(x**4+1)', 'atan(x**2)/2'],
    ['x**3/(x**2+1)**2 + 1/(x-1)', 'log(x - 1) + log(x**2 + 1)/2 + 1/(2*x**2 + 2)'],
    ['(x**2+1)/(2*x**2+2*x)', 'x/2 + log(x)/2 - log(x + 1)'],
    ['3*x**2/(6*x+6)', 'x**2/4 - x/2 + log(x + 1)/2'],
    ['(x**2 + 2*x + 1)/(x + 1)', 'x**2/2 + x'],
    ['(x**2 - 1)/(1 - x)', '-x**2/2 - x'],
    ['a/(x**2-1)', 'a*(log(x - 1)/2 - log(x + 1)/2)'],
    ['(y**2/2 + x**2/2 + 1)**(-2)', '2*x/(x**2*(y**2 + 2) + y**4 + 4*y**2 + 4) - sqrt(-1/(y**2 + 2)**3)*log(x - y**4*sqrt(-1/(y**2 + 2)**3) - 4*y**2*sqrt(-1/(y**2 + 2)**3) - 4*sqrt(-1/(y**2 + 2)**3)) + sqrt(-1/(y**2 + 2)**3)*log(x + y**4*sqrt(-1/(y**2 + 2)**3) + 4*y**2*sqrt(-1/(y**2 + 2)**3) + 4*sqrt(-1/(y**2 + 2)**3))'],
    ['1/(a*x**2-a**3)', '(log(-a + x)/2 - log(a + x)/2)/a**2'],
    ['a**2/(x**2-1)', 'a**2*(log(x - 1)/2 - log(x + 1)/2)'],
    ['-(a1 + 2*a2*x + 3*a3*x**2 + 4*a4*x**3)/(2*(a0 + a1*x + a2*x**2 + a3*x**3 + a4*x**4))', '-log(a0 + a1*x + a2*x**2 + a3*x**3 + a4*x**4)/2'],
  ])('%s', (f, want) => expect(R(f)).toBe(want));

  it('writes cubic and quartic roots in radicals', () => {
    // SymPy uses Cardano radicals and logarithms for the cubic. Check its derivative independently,
    // since ordering and factoring the complex conjugate logarithms changes the printed form.
    const f = parse('1/(x**3-x+1)');
    const antiderivative = defined(ratint(f, x), 'rational primitive');
    expect(String(antiderivative)).not.toContain('RootSum');
    for (const at of [-2, 0, 2]) {
      const got = diff(antiderivative, x).subs([[x, at]]).evalf(25).toComplex();
      expect(got.re).toBeCloseTo(f.subs([[x, at]]).toNumber(), 12);
      expect(got.im).toBeCloseTo(0, 12);
    }
    expect(R('1/(x**4+1)')).toBe('-sqrt(2)*log(x**2 - sqrt(2)*x + 1)/8 + sqrt(2)*log(x**2 + sqrt(2)*x + 1)/8 + sqrt(2)*atan(sqrt(2)*x - 1)/4 + sqrt(2)*atan(sqrt(2)*x + 1)/4');
  });

  it.each([7, 9])('uses a residue RootSum for a square-free denominator of degree %i', (degree) => {
    const f = parse(`(x**${degree - 1}+1)/(x**${degree}+2*x**${degree - 1}+3*x+1)`);
    const result = ratint(f, x);
    expect(result).toBeInstanceOf(RootSumNode);
    const r = cast(result, RootSumNode);
    expect(doit(r).key).toBe(r.key);
    expect(diff(r, x)).toBeInstanceOf(RootSumNode);
    // Partial fractions: sum r(a)/(Q'(a)*(x-a)) equals the original rational function.
    const values = nroots(r.poly, 25, cast(r.variable, Sym));
    for (const at of [0, 1, 3]) {
      const terms = values.map((root) => diff(r.fun.call(root), x).subs([[x, at]]).toComplex());
      expect(terms.reduce((s, z) => s + z.re, 0)).toBeCloseTo(f.subs([[x, at]]).toNumber(), 10);
      expect(terms.reduce((s, z) => s + z.im, 0)).toBeCloseTo(0, 10);
    }
  });

  it('rejects non-rational integrands', () => {
    expect(R('sin(x)/(x + 1)')).toBe('None');
    expect(R('1/(x + sin(x))')).toBe('None');
  });
});

describe('ratint (SymPy test_rationaltools)', () => {
  it('real parameters, parameters in the denominator and degree 6 with real roots', () => {
    const k = new Sym('k', { real: true });
    const a0 = new Sym('a0', { real: true });
    const r = ratint(parse('(x**2 + 1 - k**2)/(x**2 + 1 + a0**2)', { symbols: [x, k, a0] }), x);
    expect(sstr(defined(r, 'integral'))).toBe('x - (a0**2 + k**2)*atan(x/sqrt(a0**2 + 1))/sqrt(a0**2 + 1)');
    expect(R('1/(a*x+b)')).toBe('log(a*x + b)/a');
    expect(R('(x**4 - 3*x**2 + 6)/(x**6 - 5*x**4 + 5*x**2 + 4)')).toBe('atan(x) + atan(x**3) + atan(x**5/2 - 3*x**3/2 + x/2)');
    expect(sstr(defined(ratint(parse('1/(x**2+1)'), x, { real: false }), 'integral'))).toBe('-I*log(x - I)/2 + I*log(x + I)/2');
  });
});

describe('the parts of ratint', () => {
  it('ratint_ratpart', () => {
    expect(ratintRatpart(P('1'), P('x**2+2*x+1'), x).map((e) => sstr(e))).toEqual(['-1/(x + 1)', '0']);
    expect(ratintRatpart(P('x**5'), P('(x**2+1)**3'), x).map((e) => sstr(e))).toEqual(['(4*x**2 + 3)/(4*x**4 + 8*x**2 + 4)', 'x/(x**2 + 1)']);
  });
  it('ratint_logpart', () => {
    const show = (L: [Poly, Poly][]) => L.map(([h, q]) => [sstr(h.asExpr()), sstr(q.asExpr())]);
    // as SymPy: a negative content of the resultant goes into its first square-free factor (_include_sign)
    expect(show(ratintLogpart(P('1'), P('x**2-2'), x, t))).toEqual([['-4*t + x', '1 - 8*t**2']]);
    // f = c*g': the single factor t - c
    expect(show(ratintLogpart(P('2*x'), P('x**2+a'), x, t))).toEqual([['a + x**2', 't - 1']]);
    // with the sign of the resultant's leading coefficient (-1)**deg(g)*res(g, g'), and the primitive g
    expect(show(ratintLogpart(P('x'), P('x**2-9'), x, t))).toEqual([['x**2 - 9', '1 - 2*t']]);
    expect(show(ratintLogpart(P('x**2'), P('x**3-5'), x, t))).toEqual([['x**3 - 5', '1 - 3*t']]);
    expect(show(ratintLogpart(P('-b'), P('a**2*x+a*b'), x, t))).toEqual([['a**2*x + a*b', 't + b/a**2']]);
    expect(show(ratintLogpart(P('-3*x**2-a'), P('2*x**3+2*a*x+4'), x, t))).toEqual([['2*a*x + 2*x**3 + 4', 't + 1/2']]);
    expect(show(ratintLogpart(P('-x'), P('2*x**2+4'), x, t))).toEqual([['2*x**2 + 4', '4*t + 1']]);
    expect(show(ratintLogpart(P('a*x'), P('x**2+3'), x, t))).toEqual([['x**2 + 3', '-a/2 + t']]);
    expect(show(ratintLogpart(P('x**3+2'), P('x**4+x**2+1'), x, t))).toEqual([['60*t**3/13 - 66*t**2/13 + 35*t/13 + x + 5/13', '48*t**4 - 48*t**3 + 4*t**2 + 12*t + 3']]);
  });
  it('log_to_atan', () => {
    expect(sstr(logToAtan(P('x'), P('1')))).toBe('2*atan(x)');
    expect(sstr(logToAtan(P('1'), P('x')))).toBe('-2*atan(x)');
    expect(sstr(logToAtan(P('x**3-2*x'), P('x**2-1')))).toBe('2*atan(x) + 2*atan(x**3) + 2*atan(x**5 - 2*x**3 + x)');
  });
  it('log_to_real', () => {
    expect(String(logToReal(P('x+t/2'), P('4*t**2+1', t), x, t))).toBe('atan(4*x)');
    expect(String(logToReal(P('x-t'), P('t**2-2', t), x, t))).toBe('sqrt(2)*log(x - sqrt(2)) - sqrt(2)*log(x + sqrt(2))');
  });
  it('cancelFraction and isRationalIn', () => {
    expect(sstr(cancelFraction(parse('2*x**2 + 2*x'), parse('4*x + 4'), x))).toBe('x/2');
    expect(sstr(cancelFraction(parse('-x - 1'), parse('-x**2 + 1'), x))).toBe('1/(x - 1)');
    expect(sstr(cancelFraction(parse('-x'), parse('x**2 + 1'), x))).toBe('-x/(x**2 + 1)');
    expect(sstr(cancelFraction(parse('x'), parse('-x**2 - 1'), x))).toBe('-x/(x**2 + 1)');
    expect(sstr(cancelFraction(parse('a*x + a'), parse('x**2 - 1'), x))).toBe('a/(x - 1)');
    expect(sstr(cancelFraction(parse('-a*x'), parse('x**2 + 1'), x))).toBe('-a*x/(x**2 + 1)');
    expect(isRationalIn(parse('1/(x + a)'), x)).toBe(true);
    expect(isRationalIn(parse('sqrt(x)'), x)).toBe(false);
  });
});

it('isolates the logarithm variable even when its name matches the integration variable', () => {
  const x = new Sym('x');
  for (const symbol of [x, 'x']) {
    expect(String(ratint(parse('1/(1+x**2)'), x, { real: null, symbol }))).toBe('atan(x)');
  }
});
