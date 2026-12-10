// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/polys/partfrac.ts: partial fraction decomposition (apart); expected values from SymPy 1.14.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import { apart, doit, parse, sstr, str, symbols } from '../../src';

const [x, y] = symbols('x y');
const P = (s: string) => parse(s, { symbols: { x: x!, y: y! } });

describe('apart', () => {
  it('generators and factors free of the variable', () => {
    expect(String(sj.apart(parse('1/(y*(x + 1))'), x))).toBe('1/(y*(x + 1))');
    expect(String(sj.apart(parse('(x**2 + 1)/(x + 1)')))).toBe('x - 1 + 2/(x + 1)');
    expect(String(sj.apart(parse('1/((x + 1)*(x + 2))')))).toBe('-1/(x + 2) + 1/(x + 1)');
    // SymPy: NotImplementedError multivariate partial fraction decomposition
    expect(() => sj.apart(parse('x/(x + y)'))).toThrow(sj.NotImplementedError);
    expect(String(sj.apart(parse('1/2')))).toBe('1/2');
    expect(String(sj.apart(parse('x**2 + 1')))).toBe('x**2 + 1');
  });
});

describe('apart (expected values from SymPy 1.14)', () => {
  const cases: [string, string][] = [
    ['y/((x + 2)*(x + 1))', '-y/(x + 2) + y/(x + 1)'],
    ['1/(x**2*(x+1))', '1/(x + 1) - 1/x + x**(-2)'],
    ['(x**3+1)/(x**2-1)', 'x + 1/(x - 1)'],
    ['1/(x**2+1)/(x-1)', '-(x + 1)/(2*(x**2 + 1)) + 1/(2*(x - 1))'],
    ['(2*x+3)/(x-1)**3', '2/(x - 1)**2 + 5/(x - 1)**3'],
    ['1/(2*x+2)', '1/(2*(x + 1))'],
    ['x/(x**2-2)', 'x/(x**2 - 2)'],
  ];
  for (const [e, want] of cases) it(e, () => expect(str(apart(P(e), x!))).toBe(want));
});

describe('RootSum and full partial fractions', () => {
  it('match SymPy apart(full=True)', async () => {
    const { apart } = await import('../../src');
    const x = symbols('x')[0];
    const full = (s: string) => sstr(apart(parse(s), x, { full: true }));
    expect(full('y/(x**2 + x + 1)')).toBe('RootSum(_w**2 + _w + 1, Lambda(_a, (-2*_a*y/3 - y/3)/(-_a + x)))');
    expect(full('1/(x**2-2)')).toBe('RootSum(_w**2 - 2, Lambda(_a, _a/(-_a + x)))/4');
    expect(full('1/(x**3+1)')).toBe('-RootSum(_w**2 - _w + 1, Lambda(_a, _a/(-_a + x)))/3 + 1/(3*(x + 1))');
    expect(full('t/(x**2+x+t)')).toBe('RootSum(_w**2 + _w + t, Lambda(_a, (-2*_a*t/(4*t - 1) - t/(4*t - 1))/(-_a + x)))');
    expect(full('36/(x**5 - 2*x**4 - 2*x**3 + 4*x**2 + x - 2)')).toBe('-4/(x + 1) - 3/(x + 1)**2 - 9/(x - 1)**2 + 4/(x - 2)');
    expect(sstr(doit(apart(parse('2/(x**2-2)'), x, { full: true })))).toBe('-sqrt(2)/(2*(x + sqrt(2))) + sqrt(2)/(2*(x - sqrt(2)))');
  });
});

describe('apart over an extension of QQ (SymPy 1.14 values)', () => {
  it('solves the coefficient system in the algebraic field for repeated and conjugate factors', () => {
    const f=P('(x**2+1)**3/((x+1)**2*(x-1)**2*(1-x**2+2*x)*(x**2+2*x-1))');
    const expected='1/(2*(x - sqrt(2) + 1)) - 1/(2*(x - sqrt(2) - 1)) + 1/(2*(x + 1 + sqrt(2))) - 1/(2*(x - 1 + sqrt(2))) + 1/(2*(x + 1)**2) + 1/(2*(x - 1)**2)';
    expect(str(apart(f,x,{extension:[sj.sqrt(2)]}))).toBe(expected);
  });
  it('factors the denominator over the given domain', () => {
    const x = sj.symbol('x');
    const cases: [string, sj.ApartOptions, string][] = [
      ['1/(1+x**2)', { domain: 'QQ_I', full: false }, 'I/(2*(x + I)) - I/(2*(x - I))'],
      ['1/(x**2-2)', { extension: [sj.sqrt(2)] }, '-sqrt(2)/(4*(x + sqrt(2))) + sqrt(2)/(4*(x - sqrt(2)))'],
      ['1/(x**2-1)', { extension: [sj.sqrt(2)] }, '-1/(2*(x + 1)) + 1/(2*(x - 1))'],
      ['x/(x**4-1)', { gaussian: true }, '-1/(4*(x + I)) - 1/(4*(x - I)) + 1/(4*(x + 1)) + 1/(4*(x - 1))'],
      ['1/(x**2+1)', { domain: 'QQ<I>' }, 'I/(2*(x + I)) - I/(2*(x - I))'],
      ['1/((x**2+1)**2*(x+1))', { domain: 'QQ_I' }, '(-1/8 + I/4)/(x + I) + (-1/8 - I/8)/(x + I)**2 + (-1/8 - I/4)/(x - I) + (-1/8 + I/8)/(x - I)**2 + 1/(4*(x + 1))'],
      ['3/(2*x**2+2)', { domain: 'QQ_I' }, '3*I/(4*(x + I)) - 3*I/(4*(x - I))'],
      ['x/(x + I)', { domain: 'QQ_I' }, '1 - I/(x + I)'],
    ];
    for (const [e, o, want] of cases) expect(sj.str(sj.apart(sj.parse(e), x, o))).toBe(want);
  });
});

it('accepts a single algebraic extension for partial fractions', () => {
  const expression = P('1/(x**2 - 2)');
  const radical = sj.sqrt(2);
  expect(apart(expression, x, { extension: radical })).toEqual(apart(expression, x, { extension: [radical] }));
});

it('apart keeps the noncommutative factors of a product (SymPy apart)', () => {
  const [x] = symbols('x');
  const A = sj.symbol('A', { commutative: false });
  expect(sstr(apart(sj.mul(A, parse('1/(x**2 + x)')), x))).toBe('(-1/(x + 1) + 1/x)*A');
});
