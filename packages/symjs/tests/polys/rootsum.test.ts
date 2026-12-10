// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/polys/rootsum.ts: RootSum, apart_list and assemble_partfrac_list; expected values from SymPy 1.14.

import { describe, expect, it, vi } from 'vitest';
import * as sj from '../../src';
import { RootSumNode } from '../../src/polys/rootsum';

const { parse } = sj;
const [x, y, t, b] = sj.symbols('x y t b') as [sj.Sym, sj.Sym, sj.Sym, sj.Sym];
const lam = (v: sj.Sym, e: string) => sj.Lambda(v, parse(e));

it('extracts a negative common coefficient in apart_list', () => {
  const f = parse('(-2*x - 2*x**2)/(3*x**2 - 6*x)');
  const parts = sj.apartList(f, x);
  expect(String(parts[0])).toBe('-1');
  expect(String(parts[1].asExpr())).toBe('2/3');
  expect(parts[2].map((t) => String(t[1].expr))).toEqual(['2']);
  expect(sj.cancel(sj.assemblePartfracList(parts).sub(f)).equals(0)).toBe(true);
});

describe('RootSum', () => {
  it('distinguishes an invalid polynomial from an unsupported parameter derivative', () => {
    const invalid = new RootSumNode([parse('sin(x)'), lam(b, 'exp(b)'), x]);
    expect(() => sj.doit(invalid)).toThrow(sj.PolynomialError);
    const movingRoots = sj.RootSum(parse('x**5+x+y'), x, lam(b, 'exp(b)'));
    // The implemented derivative holds the polynomial fixed. Parameter-dependent
    // roots need implicit differentiation, so this remains explicitly unsupported.
    expect(() => sj.diff(movingRoots, y)).toThrow(sj.NotImplementedError);
  });
  const P = parse('x**3 + x + 1');
  it.each([
    ['2', '6'],
    ['b + 1', 'RootSum(x**3 + x + 1) + 3'],
    ['b**2 + 1', 'RootSum(x**3 + x + 1, Lambda(b, b**2)) + 3'],
    ['3*b**2 + 1', '3*RootSum(x**3 + x + 1, Lambda(b, b**2)) + 3'],
    ['b*y', 'y*RootSum(x**3 + x + 1)'],
    ['1/(b - 1)', 'RootSum(x**3 + x + 1, Lambda(b, 1/(b - 1)))'],
  ])('RootSum(x**3 + x + 1, Lambda(b, %s), auto=False)', (body, expected) => {
    expect(String(sj.RootSum(P, x, lam(b, body)))).toBe(expected);
  });
  it('linear factors, printing and free symbols', () => {
    expect(String(sj.RootSum(parse('(x - 1)*(x**3 + x + 1)'), x, lam(b, 'b**2')))).toBe('RootSum(x**3 + x + 1, Lambda(b, b**2)) + 1');
    const r = sj.RootSum(P, x, lam(b, '1/(b - 1)'));
    expect(sj.latex(r)).toBe('\\operatorname{RootSum} {\\left(x^{3} + x + 1, \\left( b \\mapsto \\frac{1}{b - 1} \\right)\\right)}');
    expect([...r.freeSymbols()].map(String)).toEqual([]);
    // the identity function is not printed
    expect(sj.latex(sj.RootSum(P, x, lam(b, 'b*y')))).toBe('y \\operatorname{RootSum} {\\left(x^{3} + x + 1\\right)}');
  });
});

describe('apart_list and assemble_partfrac_list', () => {
  it('explicit roots', () => {
    const a = new sj.Dummy('a');
    const pfd: [sj.Expr, sj.Poly, sj.PartfracTerm[], sj.Sym] = [
      sj.S.One,
      sj.Poly.from(parse('0'), [x]),
      [[[parse('sqrt(2)'), parse('-sqrt(2)')], sj.Lambda(a, sj.mul(a, sj.Rational.of(1n, 2n))), sj.Lambda(a, sj.add(x, sj.mul(-1, a))), 1]],
      new sj.Dummy('w'),
    ];
    expect(String(sj.assemblePartfracList(pfd))).toBe('-sqrt(2)/(2*(x + sqrt(2))) + sqrt(2)/(2*(x - sqrt(2)))');
  });
  it('symbolic coefficients', () => {
    expect(String(sj.apart(parse('1/(2*(x + 1))'), x, { full: true }))).toBe('1/(2*(x + 1))');
    const r = sj.apart(parse('t/(x**2 + x + t)'), x, { full: true });
    expect(String(r)).toBe('RootSum(_w**2 + _w + t, Lambda(_a, (-2*_a*t/(4*t - 1) - t/(4*t - 1))/(-_a + x)))');
    void t;
    void y;
  });
  it.each([
    ['(x + 1)/(x**2 + t*x + 1)', 'RootSum(_w**2 + _w*t + 1, Lambda(_a, (-_a/(t + 2) + 1/(t + 2))/(-_a + x)))'],
    ['1/(t*x**2 + x + 1)', 'RootSum(_w**2*t + _w + 1, Lambda(_a, (-2*_a*t/(4*t - 1) - 1/(4*t - 1))/(-_a + x)))'],
    ['(x + t)/(x**2 + x + t + 1)', 'RootSum(_w**2 + _w + t + 1, Lambda(_a, (_a*(1 - 2*t)/(4*t + 3) + (t + 2)/(4*t + 3))/(-_a + x)))'],
    [
      '1/((x**2 + t)*(x + 1))',
      'RootSum(_w**2 + t, Lambda(_a, (_a**2*(3*t - 1)/(2*t**3 + 4*t**2 + 2*t) - _a/(2*t**2 + 2*t) + (t - 1)/(t**2 + 2*t + 1))/(-_a + x))) + 1/((t + 1)*(x + 1))',
    ],
    [
      '(x + 1)/((x**2 + t)**2)',
      'RootSum(_w**2 + t, Lambda(_a, (-_a/(4*t) - 1/(4*t))/(-_a + x)**2)) - RootSum(_w**2 + t, Lambda(_a, _a/(-_a + x)))/(4*t**2)',
    ],
    ['1/(2*x**2 + 2*t)', '-RootSum(_w**2 + t, Lambda(_a, _a/(-_a + x)))/(4*t)'],
    ['x/(x**2 + t)', 'RootSum(_w**2 + t, Lambda(_a, 1/(-_a + x)))/2'],
  ])('apart(%s, x, full=True)', (f, expected) => {
    expect(String(sj.apart(parse(f), x, { full: true }))).toBe(expected);
  });
  it('RootSum of polynomials with a content', () => {
    expect(String(sj.RootSum(parse('2*t*x**2 + 2*t*x + 2*t'), x, lam(b, '1/(b + 1)')))).toBe('RootSum(x**2 + x + 1, Lambda(b, 1/(b + 1)))');
    expect(String(sj.RootSum(parse('2*x**3 + 2*x + 2'), x, lam(b, 'b**2')))).toBe('RootSum(x**3 + x + 1, Lambda(b, b**2))');
  });
});

it('evaluates polynomial and rational root sums using the quotient algebra', () => {
  const p = parse('x**3+x+3');
  expect(String(sj.RootSum(p, x, lam(b, 'b**2'), { auto: true }))).toBe('-2');
  expect(String(sj.RootSum(p, x, lam(b, '1/(b+b**2)'), { auto: true }))).toBe('11/3');
  expect(String(sj.RootSum(parse('x**2-y'), x, lam(b, '3*b**2'), { auto: true }))).toBe('6*y');
  expect(String(sj.RootSum(parse('x**2+1'), x, lam(b, 'b**2'), { quadratic: true }))).toBe('-2');
});

it('keeps transcendental root sums and resolves scaled polynomial roots', () => {
  const normalized = sj.RootSum(parse('a**3*x**3 + a*x + 1'), x, lam(b, 'tan(b)'), { auto: true });
  expect(String(normalized)).toBe('RootSum(x**3 + x + 1, Lambda(b, tan(b/a)))');
  expect(String(sj.RootSum(1, x, lam(b, 'exp(b)'), { auto: true }))).toBe('0');
  expect(String(sj.RootSum(parse('x**3+x+1'), x, lam(b, 'exp(b)'), { auto: true }))).toBe('RootSum(x**3 + x + 1, Lambda(b, exp(b)))');
});

it('keeps a root sum when its summand has poles at the roots or radicals are unavailable', () => {
  const p = parse('x**3+x+1');
  expect(sj.RootSum(p, x, lam(b, '1/(b**3+b+1)'), { auto: true })).toBeInstanceOf(RootSumNode);
  const symbolic = new RootSumNode([parse('x**5+y*x+1'), lam(b, 'sin(b)'), x]);
  expect(symbolic.doitSelf()).toBe(symbolic);
  expect(String(symbolic.subs([[y, sj.S.One]]))).toBe('RootSum(x**5 + x + 1, Lambda(b, sin(b)))');
  // SymPy RootSum(x**5 + y*x + 1, Lambda(b, sin(b)), x).subs('y', 2)
  expect(String(symbolic.subs('y', 2))).toBe('RootSum(x**5 + 2*x + 1, Lambda(b, sin(b)))');
  expect(() => Reflect.apply(symbolic.subs.bind(symbolic), symbolic, [y])).toThrow(TypeError);
});

it('propagates errors unrelated to the availability of a root-sum formula', () => {
  const p = parse('x**3+x+1');
  const badVariable = new RootSumNode([p, lam(b, 'sin(b)'), sj.S.One]);
  expect(() => badVariable.doitSelf()).toThrow('RootSum variable is not a Sym');
  const error = new RangeError('coefficient growth limit');
  const invert = vi.spyOn(sj.Poly.prototype, 'invert').mockImplementation(() => { throw error; });
  try {
    expect(() => sj.RootSum(p, x, lam(b, '1/(b+1)'), { auto: true })).toThrow(error);
  } finally {
    invert.mockRestore();
  }
});

describe('RootSum.evalf (SymPy RootSum._eval_evalf)', () => {
  it('adds the function values at the numerical roots', () => {
    const x = sj.symbol('x');
    const r = sj.apart(sj.parse('1/(x**4 + 0.5*x + 1)'), x, { full: true });
    expect(r).toBeInstanceOf(RootSumNode);
    const v = sj.evalf(r);
    expect(v).not.toBeInstanceOf(RootSumNode);
    expect(sj.str(sj.evalf(sj.subs(v, [[x, 0]])))).toBe('1.0 + 0.e-21*I');
  });
  it('stays unevaluated when the roots cannot be computed numerically', () => {
    const [w, b] = sj.symbols('w b');
    const r = new RootSumNode([sj.parse('w**3 + a*w + 1'), sj.Lambda([b], b), w]);
    expect(sj.evalf(r)).toBeInstanceOf(RootSumNode);
  });
});

it('RootSum.evalf passes on unexpected errors of the root finder', async () => {
  const nrootsModule = await import('../../src/polys/nroots');
  const spy = vi.spyOn(nrootsModule, 'nroots').mockImplementation(() => { throw new TypeError('boom'); });
  try {
    const [w, b] = sj.symbols('w b');
    expect(() => sj.evalf(new RootSumNode([sj.parse('w**3 + 2*w + 1'), sj.Lambda([b], b), w]))).toThrow(TypeError);
  } finally {
    spy.mockRestore();
  }
});

it('RootSum takes a Poly with a generator and needs one symbolic generator (SymPy RootSum)', () => {
  const [x, y] = sj.symbols('x y');
  expect(String(sj.RootSum(sj.Poly.from(sj.parse('x**2 + y'), [x, y]), x))).toBe('RootSum(x**2 + y)');
  expect(() => sj.RootSum(sj.Rational.of(3))).toThrow(sj.GeneratorsNeeded);
  expect(() => sj.RootSum(sj.Poly.from(sj.parse('x**2 + y'), [x, y]))).toThrow(sj.MultivariatePolynomialError);
  expect(() => sj.RootSum(sj.Poly.from(sj.parse('exp(x)**2 + 1'), [sj.exp(x)]))).toThrow(TypeError);
});
