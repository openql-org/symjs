// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/numeric/evalf.ts.

import { afterEach, describe, expect, it, vi } from 'vitest';
import * as sj from '../../src';
import { add, complexAccuracy, exp, getIntegerPart, I, mul, NoMatch, Rational, S, sqrt, symbol, symbols } from '../../src';
import type { Expr } from '../../src';
import { impl } from '../../src/core/nodes';
import { numericExtensions } from '../../src/numeric/evalf';
import * as C from '../../src/numeric/mpconst';
import { sha256, SYMPY_1000 } from './mpconst.ref';

const [x, y] = symbols('x y');
const theta = symbol('theta', { real: true });
const { parse, sstr, evalf } = sj;
const p = (s: string) => parse(s);
const f = sj.SymFunction('f');
const P = (s: string): sj.Expr => sj.parse(s, { symbols: { x, y }, functions: { f } } as never);

it('evaluates closed definite integrals before converting to Float', () => {
  const exact = new sj.Integral([sj.pow(x, 2), x, S.Zero, S.One]);
  const residue = sj.piecewise([1, sj.Eq(sj.Mod(x, 2), 1)], [2, sj.Lt(x, 10)], [0, true]);
  const periodic = new sj.Integral([residue, x, S.Zero, Rational.of(5)]);
  expect(String(evalf(exact))).toBe('0.333333333333333');
  expect(String(evalf(periodic))).toBe('10.0000000000000');
  for (const integral of [new sj.Integral([x, x]), new sj.Integral([x, x, S.Zero, y]), new sj.Integral([f(x), x, S.Zero, S.One])]) {
    expect(evalf(integral)).toBeInstanceOf(sj.Integral);
  }
  const saved = { ...impl };
  try {
    delete impl.doit;
    // (the quadrature does not need the integrator)
    expect(String(evalf(exact))).toBe('0.333333333333333');
  } finally {
    Object.assign(impl, saved);
  }
});

it('compiles registered numerical extensions and evaluates their substituted parts', () => {
  class Double extends sj.ExtensionExpr {
    constructor(readonly value: Expr) { super('Double', [value]); }
    withArgs(args: readonly Expr[]): Expr { return new Double(args[0] ?? S.Zero); }
    override evalfSelf(evalArg: (expr: Expr) => Expr): Expr { return evalArg(mul(2, this.value)); }
  }
  numericExtensions['Double'] = ([value]) => ({
    re: 2 * (value?.re ?? 0),
    im: 2 * (value?.im ?? 0),
  });
  try {
    const expression = new Double(x);
    expect(sj.lambdify(expression, [x])(3)).toEqual({ re: 6, im: 0 });
    expect(sstr(evalf(expression))).toBe('2.0*x');
    expect(sstr(evalf(expression, 15, { subs: { x: 3 } }))).toBe('6.00000000000000');
  } finally {
    delete numericExtensions['Double'];
  }
});

afterEach(() => C.clearConstantCache());

it('is_comparable requires a real value with significant bits', () => {
  expect(sj.isComparable(sj.Float.fromPrec(1, 1))).toBe(false);
  expect(sj.isComparable(sj.Float.fromPrec(0, 1))).toBe(false);
  expect(sj.isComparable(sj.Float.fromPrec(1, 2))).toBe(true);
  const cancellation = parse('cos(1)**2 + sin(1)**2 - 1');
  const e = parse('2**pi*(1 + 2**pi)');
  for (const v of [sj.S.Zero, sj.S.One, sj.S.Pi, sj.S.Infinity, sj.S.NegativeInfinity, parse('cos(1)'), parse('exp(-1000)'), parse('I*exp_polar(I*pi/2)'), sj.add(1, cancellation), parse('sqrt(2) + 1e-30 - sqrt(2)')]) {
    expect(sj.isComparable(v), String(v)).toBe(true);
    expect(v.isComparable).toBe(true);
  }
  for (const v of [x, f(1), sj.S.NaN, sj.S.ComplexInfinity, sj.S.I, parse('1 + I*exp(-1000)'), cancellation, e.sub(sj.expand(e)), parse('I*exp_polar(2*I*pi)')]) {
    expect(sj.isComparable(v), String(v)).toBe(false);
    expect(v.isComparable).toBe(false);
  }
  expect(sj.isComparable(new sj.Integral([sj.sympify(2), x, sj.S.One, sj.sympify(2)]))).toBe(true);
  expect(sj.isComparable(sj.Sum(x, [x, 1, 3]))).toBe(true);
  expect(sj.isComparable(new sj.Integral([f(x), x, sj.S.One, sj.sympify(2)]))).toBe(false);
  const registry = { ...impl };
  delete impl.doit;
  try {
    expect(sj.isComparable(new sj.Integral([sj.sympify(2), x, sj.S.One, sj.sympify(2)]))).toBe(true);
  } finally { Object.assign(impl, registry); }
});

// The constants through the default method tables and the cache (mpfun mp*
// functions, evalf) against mpmath 1.3.0 / SymPy 1.14.0 (see mpconst.ref.ts).

describe('evalf at 1000 digits equals SymPy', () => {
  for (const [e, head, tail, hash] of SYMPY_1000) {
    it(e, () => {
      const s = sj.sstr(sj.evalf(sj.parse(e), 1000));
      expect(s.slice(0, 30)).toBe(head);
      expect(s.slice(-30)).toBe(tail);
      expect(sha256(s)).toBe(hash);
    });
  }
});

describe('numeric', () => {
  it('evaluates numerically', () => {
    expect(sqrt(2).toNumber()).toBeCloseTo(Math.SQRT2);
    const v = exp(mul(I, theta)).toComplex({ theta: Math.PI / 3 });
    expect(v.re).toBeCloseTo(0.5);
    expect(v.im).toBeCloseTo(Math.sqrt(3) / 2);
    expect(add(x, sqrt(2)).evalf().toString()).toBe('x + 1.4142135623731');
  });
});

// Expected values from SymPy 1.14 / mpmath 1.3 (evalf with subs, toComplex, lambdify).

describe('evalf with substituted values (mpmath functions)', () => {
  const z = p('2 + 3*I');
  const cases: [string, string][] = [
    ['Abs(x)', '3.6055512754639892931'],
    ['re(x)', '2.0000000000000000000'],
    ['im(x)', '3.0000000000000000000'],
    ['arg(x)', '0.98279372324732906799'],
    ['conjugate(x)', '2.0 - 3.0*I'],
    ['sign(x)', '0.55470019622522912202 + 0.83205029433784368303*I'],
    ['log(x, 2)', '1.8502198590705460802 + 1.4178716307457219966*I'],
  ];
  it('evaluates at a complex point', () => {
    for (const [e, want] of cases) expect([e, sstr(evalf(p(e), 20, { subs: { x: z } }))]).toEqual([e, want]);
  });
  it('real arguments and constants', () => {
    expect(sstr(evalf(p('sign(x)'), 20, { subs: { x: -3 } }))).toBe('-1.0000000000000000000');
    expect(sstr(evalf(p('atan2(x, 2)'), 20, { subs: { x: 1 } }))).toBe('0.46364760900080611621');
    expect(sstr(evalf(p('TribonacciConstant'), 20))).toBe('1.8392867552141611326');
    expect(sstr(evalf(p('log(3, 2)'), 20))).toBe('1.5849625007211561815');
    expect(sstr(evalf(p('x + pi'), 20, { subs: { x: p('sqrt(2)') } }))).toBe('4.5558062159628882873');
    expect(sstr(evalf(p('x + pi'), { x: 0.5 }))).toBe('3.64159265358979');
    expect(sstr(evalf(p('x + pi'), new Map<Expr | string, number>([[x, 0.5]])))).toBe('3.64159265358979');
    expect(sstr(evalf(p('x + pi'), new Map<Expr | string, number>([['x', 0.5]])))).toBe('3.64159265358979');
    expect(sstr(evalf(p('x*y'), new Map<Expr | string, number>([[p('x*y'), 0.5]])))).toBe('x*y');
    expect(sstr(evalf(p('x + y'), { x: { re: 1, im: 2 }, y: 1 }))).toBe('2.0 + 2.0*I');
  });
  it('functions without a dedicated arbitrary-precision routine', () => {
    const ev = (e: string, v: Expr) => sstr(evalf(p(e), 20, { subs: { x: v } }));
    expect(ev('floor(x)', p('5/2'))).toBe('2.0000000000000000000');
    expect(ev('ceiling(x)', p('5/2'))).toBe('3.0000000000000000000');
    expect(ev('Max(x, 1)', p('5/2'))).toBe('2.5000000000000000000');
    expect(ev('binomial(x, 2)', p('5/2'))).toBe('1.8750000000000000000');
    expect(ev('binomial(x, 3)', p('2 + I'))).toBe('-0.5 + 0.16666666666666666667*I');
    expect(sstr(evalf(p('binomial(x, y)'), 20, { subs: { x: p('5/2'), y: p('1/3') } }))).toBe('1.5870083613413584686');
    expect(ev('factorial2(x)', p('5'))).toBe('15.000000000000000000');
    // a pole: the expression is returned unchanged (SymPy yn(0, x).evalf(subs={x: 0}) == yn(0, x))
    expect(ev('yn(0, x)', p('0'))).toBe('yn(0, x)');
    // mpmath's expint(1, 0) is +inf (SymPy oo)
    expect(ev('expint(1, x)', p('0'))).toBe('oo');
    expect(ev('Min(x, 2)', p('1/2'))).toBe('0.50000000000000000000');
    // SymPy leaves erf2inv(x, -1) and subfactorial(x) unevaluated; symjs keeps the
    // substituted arguments (erf(-1) - 1 is outside the domain of erfinv)
    expect(sstr(evalf(p('erf2inv(x, y)'), 20, { subs: { x: p('-1'), y: p('-1') } }))).toMatch(/^erf2inv\(/);
    expect(ev('subfactorial(x)', p('1/2'))).toBe('subfactorial(x)');
  });
  it('chops small parts', () => {
    // SymPy N(e, chop=...)
    const ch = (e: string, chop: boolean | number) => sstr(evalf(p(e), 15, { chop }));
    expect(ch('exp(-100)', true)).toBe('0');
    expect(ch('exp(-100) + I', true)).toBe('1.0*I');
    expect(ch('I*exp(-100) + 2', true)).toBe('2.00000000000000');
    expect(ch('exp(-100)*(1 + I)', true)).toBe('0');
    expect(ch('exp(-10)', 1e-3)).toBe('0');
    expect(ch('exp(-10) + I*exp(-2)', 1e-3)).toBe('0.135335283236613*I');
    expect(sstr(evalf(p('Catalan + EulerGamma'), 20))).toBe('1.4931812590787518757');
    expect(sstr(evalf(p('x*GoldenRatio'), 30, { subs: { x: 1 } }))).toBe('1.61803398874989484820458683437');
  });
  it('keeps unevaluable parts symbolic', () => {
    // SymPy: (-x**2 + pi).evalf() = 3.14159265358979 - x**2; (x**3).evalf() = x**3
    expect(sstr(evalf(p('-x**2*y + pi')))).toBe('-x**2*y + 3.14159265358979');
    expect(sstr(evalf(p('x**3')))).toBe('x**3');
  });
});

describe('toComplex', () => {
  it('evaluates in double precision', () => {
    const v = sj.toComplex(p('x**2 + sin(y)'), { x: 2, y: 0 });
    expect([v.re, v.im]).toEqual([4, 0]);
    const w = sj.toComplex(p('Abs(x) + re(x) + im(x) + arg(1) + conjugate(x)'), { x: { re: 3, im: 4 } });
    expect([w.re, w.im]).toEqual([5 + 3 + 4 + 3, -4]);
    expect(sj.toComplex(p('E + EulerGamma')).re).toBeCloseTo(3.29549749336058, 14);
    expect(sj.toComplex(p('arg(x)'), { x: { re: 0, im: 2 } }).re).toBeCloseTo(Math.PI / 2, 15);
    expect(sj.toComplex(p('x**2'), { x: p('sqrt(2)') }).re).toBeCloseTo(2, 14);
    expect(() => sj.toComplex(p('subfactorial(x)'), { x: 0.5 })).toThrow(TypeError);
    expect(sj.toComplex(p('oo')).re).toBe(Infinity);
    expect(() => sj.toComplex(p('x'))).toThrow(TypeError);
    expect(() => sj.toComplex(p('x'), { y: 1 })).toThrow(TypeError);
    expect(() => sj.toComplex(p('gamma(x)'), { x: 1 })).not.toThrow();
    expect(() => sj.toComplex(p('f(x)'), { x: 1 })).toThrow(TypeError);
    expect(() => sj.toComplex(sj.Eq(x, 1), { x: 1 })).toThrow(TypeError);
  });
  it('evaluates Piecewise conditions', () => {
    const pw = (cond: Expr) => sj.Piecewise([1, cond], [2, true]);
    const ev = (e: Expr, v: number) => sj.toComplex(e, { x: v }).re;
    // SymPy: Piecewise((1, cond), (2, True)).subs(x, v)
    expect([ev(pw(sj.Gt(x, 0)), 1), ev(pw(sj.Gt(x, 0)), 0)]).toEqual([1, 2]);
    expect([ev(pw(sj.Ge(x, 0)), 0), ev(pw(sj.Ge(x, 0)), -1)]).toEqual([1, 2]);
    expect([ev(pw(sj.Lt(x, 0)), -1), ev(pw(sj.Lt(x, 0)), 0)]).toEqual([1, 2]);
    expect([ev(pw(sj.Le(x, 0)), 0), ev(pw(sj.Le(x, 0)), 1)]).toEqual([1, 2]);
    expect([ev(pw(sj.Eq(x, 0)), 0), ev(pw(sj.Eq(x, 0)), 1)]).toEqual([1, 2]);
    expect([ev(pw(sj.Ne(x, 0)), 1), ev(pw(sj.Ne(x, 0)), 0)]).toEqual([1, 2]);
    expect(() => ev(sj.Piecewise([1, sj.Gt(x, 0)]), -1)).toThrow(RangeError);
    const band = sj.Piecewise([1, sj.And(sj.Gt(x, 0), sj.Lt(x, 2))], [2, true]);
    expect([ev(band, 1), ev(band, 3)]).toEqual([1, 2]);
  });
});

describe('lambdify', () => {
  it('checks its arguments', () => {
    const f = sj.lambdify(p('x + y'), [x, y]);
    expect(f(1, 2).re).toBe(3);
    expect(() => f(1)).toThrow(RangeError);
    expect(() => sj.lambdify(p('x + z'), [x, y])).toThrow(TypeError);
    const X = new sj.DeferredVector('X');
    const g = sj.lambdify(sj.add(X.at(1), x), [X, x]);
    expect(() => g(1, 2)).toThrow(RangeError);
    expect(g([5, 7], 1).re).toBe(8);
    // a symbol named like an entry of a vector that is not a parameter
    expect(() => sj.lambdify(new sj.Sym('Y[0]'), [x])).toThrow(TypeError);
  });
});

describe('evalf keeps the arguments of undefined functions', () => {
  const cases: [string, string][] = [
    ['f(1)', 'f(1)'],
    ['f(x/3)', 'f(x/3)'],
    ['f(pi)', 'f(pi)'],
    ['f(1, x/3)', 'f(1, x/3)'],
    ['2*f(1) + pi', '2.0*f(1) + 3.14159265358979'],
  ];
  it.each(cases)('%s', (src, expected) => {
    expect(String(sj.evalf(P(src)))).toBe(expected);
  });
});

describe('evalf with values that do not give a number (SymPy evalf(subs=...))', () => {
  // SymPy 1.14: the substituted expression is evaluated part by part when it is a sum, product
  // or power; otherwise the expression is returned unchanged
  const ev = (s: string, v: Record<string, number | Expr | { re: number; im: number }>) => sstr(evalf(p(s), v as never));
  it('returns a function or symbol unchanged', () => {
    expect(ev('yn(x, y)', { x: 0, y: 0 })).toBe('yn(x, y)');
    expect(ev('yn(0, x)', { x: 0 })).toBe('yn(0, x)');
    expect(ev('f(x)', { x: 1 })).toBe('f(x)');
    expect(ev('besselj(x, y)', { x: 0.5 })).toBe('besselj(x, y)');
    expect(ev('sin(x + y)', { x: 1 })).toBe('sin(x + y)');
    expect(ev('Abs(x + y)', { x: 1 })).toBe('Abs(x + y)');
    expect(ev('exp(x + y)', { x: 1 })).toBe('exp(x + y)');
    expect(ev('x*y', { x: 1 })).toBe('x*y');
    expect(ev('x', { y: 1 })).toBe('x');
  });
  it('evaluates the parts of a sum, product or power', () => {
    expect(ev('x + yn(0, y)', { x: 1, y: 0 })).toBe('yn(0, 0) + 1.0');
    expect(ev('f(x) + x', { x: 1 })).toBe('f(1) + 1.0');
    expect(ev('f(x) + sin(x)', { x: 2 })).toBe('f(2) + 0.909297426825682');
    expect(ev('sin(x)*yn(0, y)', { x: 1, y: 0 })).toBe('0.841470984807897*yn(0, 0)');
    expect(ev('f(x)*y', { x: 1 })).toBe('y*f(1)');
    expect(ev('yn(0, x)**2', { x: 0 })).toBe('yn(0, 0)**2');
    expect(ev('x**2*y', { x: 2 })).toBe('4.0*y');
    expect(ev('2*sin(x*y) + 1', { x: 1 })).toBe('2.0*sin(y) + 1.0');
    expect(ev('x + y', { x: { re: 1, im: 2 } })).toBe('y + 1.0 + 2.0*I');
  });
  it('infinities', () => {
    expect(ev('log(x)', { x: 0 })).toBe('-oo');
    expect(ev('log(x) + 1', { x: 0 })).toBe('-oo');
    expect(ev('log(x)', { x: sj.float('0.0') })).toBe('-oo');
    expect(ev('1/x', { x: 0 })).toBe('zoo');
    expect(ev('x/y', { x: 1, y: 0 })).toBe('zoo');
    // a pole of a function: unchanged
    expect(ev('gamma(x)', { x: 0 })).toBe('gamma(x)');
    expect(ev('2*gamma(x)', { x: 0 })).toBe('2*gamma(x)');
    expect(ev('gamma(x) + y', { x: -1, y: 1 })).toBe('y + gamma(x)');
  });
  it('a substituted expression that is a number', () => {
    expect(ev('Piecewise((1, x > 0), (2, True))', { x: 1 })).toBe('1.00000000000000');
  });
  it('functions keep their arguments without values (SymPy Function._eval_evalf)', () => {
    expect(sstr(evalf(p('sin(x + 1)')))).toBe('sin(x + 1)');
    expect(sstr(evalf(p('exp(x + 1)')))).toBe('exp(x + 1)');
    expect(sstr(evalf(p('2*sin(2*x + 1)')))).toBe('2.0*sin(2*x + 1)');
    expect(sstr(evalf(p('besselj(1/2, x)')))).toBe('besselj(1/2, x)');
  });
});

describe('evalf with values: log of zero', () => {
  it('a two-argument log at 0', () => {
    // SymPy log(x, 2).evalf(subs={x: 0}) = -oo (log(x)/log(2))
    expect(sstr(evalf(p('log(x, 2)'), { x: 0 }))).toBe('-oo');
    // an unevaluated two-argument log (SymPy has none) has a pole there: unchanged
    expect(sstr(evalf(sj.fn('log', [x, 2], { evaluate: false }), { x: 0 }))).toBe('log(x, 2)');
  });
});

describe('evalf of sums and products with finite limits (SymPy Sum._eval_evalf)', () => {
  it('adds the terms up', () => {
    const [k, n] = symbols('k n', { integer: true }) as [sj.Sym, sj.Sym];
    expect(String(sj.evalf(sj.Sum(sj.pow(k, -2), [k, 1, 3])))).toBe('1.36111111111111');
    expect(String(sj.evalf(sj.Product(k, [k, 1, 4])))).toBe('24.0000000000000');
    // a symbolic limit keeps the sum
    expect(String(sj.evalf(sj.Sum(sj.pow(k, -2), [k, 1, n])))).toContain('Sum(');
  });
});

it('extracts a pure complex pair only from numeric coefficients', () => {
  expect(sj.pureComplex(2)).toBe(sj.NoMatch);
  expect(sj.pureComplex(2, true)).toEqual([sj.Rational.of(2), sj.S.Zero]);
  expect(sj.pureComplex(sj.sqrt(2))).toBe(sj.NoMatch);
  expect(sj.pureComplex(sj.add(2, sj.mul(3, sj.I)))).toEqual([sj.Rational.of(2), sj.Rational.of(3)]);
  expect(sj.pureComplex(sj.I)).toEqual([sj.S.Zero, sj.S.One]);
  expect(sj.pureComplex(sj.mul(new sj.Float(0.5), sj.I))).toEqual([sj.S.Zero, new sj.Float(0.5)]);
  expect(sj.pureComplex(sj.mul(new sj.Sym('u'), sj.I))).toBe(sj.NoMatch);
  expect(sj.pureComplex(sj.mul(3, new sj.Sym('u')))).toBe(sj.NoMatch);
  expect(sj.pureComplex(sj.mul(3, new sj.Sym('u'), sj.I))).toBe(sj.NoMatch);
});

it('encodes and decodes scaled zeros with their sign and magnitude', () => {
  const [z, precision] = sj.scaledZero(100);
  expect(z).toEqual([[0], 1, 100, 1]); expect(precision).toBe(-1);
  expect(sj.scaledZero(z)).toEqual([0, 1, 100, 1]);
  expect(sj.scaledZero(-20, -1)).toEqual([[[1], 1, -20, 1], -1]);
  expect(() => sj.scaledZero(1.5)).toThrow(RangeError);
  expect(() => sj.scaledZero(1, 0)).toThrow(RangeError);
});

const zero = { man: 0n, exp: 0n };
const two = { man: 1n, exp: 1n };
const ten = { man: 5n, exp: 1n };

describe('evalf helpers', () => {
  it('combines absolute errors in the maximum norm', () => {
    expect(complexAccuracy(S.ComplexInfinity)).toBe(Infinity);
    expect(() => complexAccuracy(S.One)).toThrow(TypeError);
    expect(complexAccuracy([zero, zero, 0, 0])).toBe(Infinity);
    expect(complexAccuracy([two, zero, 35, 0])).toBe(35);
    expect(complexAccuracy([zero, two, 0, 35])).toBe(35);
    expect(complexAccuracy([two, ten, 35, 100])).toBe(37);
    expect(complexAccuracy([two, { man: -125n, exp: 3n }, 35, 100])).toBe(43);
    expect(complexAccuracy([two, ten, 100, 35])).toBe(35);
  });
  it('computes exact componentwise integer parts', () => {
    expect(() => getIntegerPart(S.ComplexInfinity, 1)).toThrow(RangeError);
    expect(() => getIntegerPart(S.One, 1, new Map([['subs', 1]]))).toThrow(RangeError);
    expect(() => getIntegerPart(parse('x'), 1)).toThrow(RangeError);
    expect(getIntegerPart(Rational.of(1, 2), -1, new Map(), true)).toEqual([0n, 0n]);
    expect(getIntegerPart(Rational.of(1, 2), 1, new Map(), true)).toEqual([1n, 0n]);
    expect(getIntegerPart(Rational.of(-1, 2), -1, new Map(), true)).toEqual([-1n, 0n]);
    expect(getIntegerPart(Rational.of(-1, 2), 1, new Map(), true)).toEqual([0n, 0n]);
    expect(getIntegerPart(parse('3/2 + 5*I/2'), -1)).toEqual([{ man: 1n, exp: 0n }, { man: 1n, exp: 1n }, Infinity, Infinity]);
    expect(getIntegerPart(S.Zero, 1)).toEqual([NoMatch, NoMatch, NoMatch, NoMatch]);
  });
});

it('distinguishes same-name dummies when substituting numeric values', () => {
  const a = new sj.Dummy('x');
  const b = new sj.Dummy('x');
  const expr = sj.add(a, sj.mul(2, b));
  expect(expr.evalf(20, { subs: new Map([[a, 3], [b, 5]]) }).toNumber()).toBe(13);
  expect(a.evalf(20, { subs: new Map([[a, S.ComplexInfinity]]) })).toBe(S.ComplexInfinity);
  expect(sj.Subs(a, a, b).evalf(15, { subs: { x: 2 } }).toNumber()).toBe(2);
});

it('raises for ambiguous cancellation at the precision limit in strict mode', () => {
  const uncertain = new sj.Fn('sin', [sj.mul(160, S.Pi)]);
  expect(() => uncertain.evalf(15, { maxn: 100, strict: true })).toThrow(sj.PrecisionExhausted);
  expect(uncertain.evalf(15, { chop: true, strict: true })).toBe(S.Zero);
  expect(sj.sqrt(2).evalf(15, { maxn: 90, strict: true }).toNumber()).toBeCloseTo(Math.SQRT2);
});

it('evaluates an unevaluated zero integral exactly', () => {
  const x = sj.symbol('x');
  expect(new sj.Integral([S.Zero, x, x, x]).evalf()).toBe(S.Zero);
});

it('reports lost accuracy when inexact terms cancel to a zero mantissa', () => {
  const e = new sj.Add([sj.S.Pi, sj.neg(sj.S.Pi)]);
  expect(() => e.evalf(15, { strict: true })).toThrow(sj.PrecisionExhausted);
});

it('returns raw binary components and retains guarded addition accuracy', async () => {
  const sj = await import('../../src');
  expect(sj.evalfRaw(sj.S.Zero, 15)).toEqual([NoMatch, NoMatch, 15, NoMatch]);
  expect(sj.evalfRaw(parse('Sum(0,(x,1,2))'), 15)).toEqual([NoMatch, NoMatch, 15, NoMatch]);
  expect(sj.evalfRaw(parse('-8+3*sqrt(3)'), 1)).toEqual([{ man: -1n, exp: 1n }, NoMatch, 9, NoMatch]);
  expect(sj.evalfRaw(sj.I, 12)).toEqual([NoMatch, { man: 1n, exp: 0n }, NoMatch, 12]);
  expect(sj.evalfRaw(parse('sqrt(2)+I*sqrt(3)'), 15)).toMatchObject([{ man: expect.any(BigInt) }, { man: expect.any(BigInt) }, 15, 15]);
  expect(sj.evalfRaw(parse('x'), 12)).toBe(NoMatch);
  expect(() => sj.evalfRaw(sj.S.One, 0)).toThrow(RangeError);
});

it('evaluates constant definite integrals and coincident symbolic endpoints', () => {
  expect(String(evalf(sj.integral(f(x), [x, y, y])))).toBe('0');
  expect(evalf(sj.integral(2, [x, 1, 3])).toNumber()).toBe(4);
  expect(evalf(sj.integral(f(x), [x, 1, 3]))).toBeInstanceOf(sj.Integral);
});

it('evaluates piecewise values and substitutes only free symbols of sums', () => {
  const [x, n] = sj.symbols('x n');
  const sum = sj.Sum(x, [x, 1, n]);
  expect(sum.evalf(2, { subs: new Map([[x, 99], [n, 2]]) }).toNumber()).toBe(3);
  const pw = sj.piecewise([sj.sqrt(2), sj.Lt(x, 1)], [x, true]);
  expect(pw.evalf().subs(x, 0).toNumber()).toBeCloseTo(Math.SQRT2);
});

it('retains symbolic indexed expressions during numeric evaluation', () => {
  const x = sj.symbol('x');
  const entry = new sj.IndexedBase('A').at(x);
  expect(entry.evalf().equals(entry)).toBe(true);
});

it('binds a single formal argument in SymPy argument order', () => {
  expect(sj.lambdify(x, x.add(1))(2)).toBe(3);
  expect(sj.lambdify(x, 4)(2)).toBe(4);
  expect(() => sj.lambdify(x.add(y), x)).toThrow(SyntaxError);
});

describe('lambdify in SymPy argument order (SymPy test_lambdify)', () => {
  const [w, z, t] = symbols('w z t');
  const String = (v: sj.LambdifyValue): string => (v instanceof sj.Expr || v instanceof sj.Matrix ? v.toString() : 'not an expression');
  const L = sj.lambdify;
  it('unpacks nested arguments', () => {
    expect(L([[w, x]], [w, x])([91, 2])).toEqual([91, 2]);
    expect(() => L([[w, x]], [w, x])(1, 2)).toThrow(TypeError);
    expect(L([[w, x], [y, z]], [w, x, y, z])([18, 12], [73, 4])).toEqual([18, 12, 73, 4]);
    expect(() => L([[w, x], [y, z]], [w, x, y, z])(3, 4)).toThrow(TypeError);
    expect(L([w, [[[x]], y], z], [w, x, y, z])(10, [[[52]], 31], 44)).toEqual([10, 52, 31, 44]);
    expect(L([x, new sj.TupleNode([y, z])], x.add(y))(1, [2, 4])).toBe(3);
    expect(L(sj.Matrix.of([[x], [y]]), x.add(y))(1, 2)).toBe(3);
  });
  it('parses strings of arguments and expressions', () => {
    expect(L('x,y,z', 'z,y,x')(3, 2, 1)).toEqual([1, 2, 3]);
    expect(() => L('x,y,z', 'z,y,x')(0)).toThrow(TypeError);
    expect(L('x', 'f(x, 2) + x')).toBeTypeOf('function');
    expect(L('x', 'x**2')(3)).toBe(9);
  });
  it('takes namespaces of implementations', () => {
    expect(L(x, sj.sin(x), { modules: { sin: () => 1 } })(0.1)).toBe(1);
    expect(L(x, sj.sin(x), { modules: [{ sin: () => true }, 'math'] })(1)).toBe(1);
    expect(L(x, sj.sin(x), { modules: [{ sin: () => ({ re: 0, im: 2 }) }, 'math'] })(1)).toEqual({ re: 0, im: 2 });
    expect(L(x, sj.sin(x), { modules: { sin: () => S.Half } })(1)).toBe(0.5);
    expect(() => L(x, sj.sin(x), { modules: { sin: () => [1] } })(1)).toThrow(TypeError);
    expect(L(x, add(sj.pi, x), { modules: { pi: 3.14 } })(0)).toBe(3.14);
    expect(L(x, add(I, x), { modules: { I: { re: 0, im: 1 } } })(1)).toEqual({ re: 1, im: 1 });
    const f = sj.implementedFunction('f', (a) => a + 100);
    expect([L(x, f(x))(0), L(x, f(x), { modules: { f: (a) => Number(a) + 99 } })(3), L(x, f(x), { modules: { f: (a) => Number(a) + 99 }, useImps: false })(3)]).toEqual([100, 103, 102]);
    expect(L(x, [f(x), x])(3)).toEqual([103, 3]);
    expect(L(x, new Map([[f(x), x]]))(3)).toEqual(new Map([[103, 3]]));
    expect(L(x, sj.SymFunction('g')(x), { modules: { g: (a) => Number(a) * 2 } })(4)).toBe(8);
  });
  it('keeps text-returning namespace callbacks isolated across constructions', () => {
    const f = sj.SymFunction('f')(x);
    const g = sj.SymFunction('g')(x);
    const first = L(x, f, { modules: [{ f: () => 'first f' }, 'sympy'] });
    expect(first(1)).toBe('first f');
    const second = L(x, g, { modules: [{ f: () => 'second f', g: () => 'function g' }, 'sympy'] });
    expect(first(1)).toBe('first f');
    expect(second(1)).toBe('function g');
  });
  it('evaluates Heaviside at the discontinuity with the supplied midpoint', () => {
    const f = L(x, [sj.Heaviside(x), sj.Heaviside(x, 1)]);
    expect(f(-2)).toEqual([0, 0]);
    expect(f(0)).toEqual([0.5, 1]);
    expect(f(2)).toEqual([1, 1]);
  });
  it('substitutes with the sympy module and at symbolic arguments', () => {
    expect(String(L(x, sj.sin(x), { modules: 'sympy' })(x))).toBe('sin(x)');
    expect(String(L(x, sj.sin(x), { modules: 'sympy' })(Rational.of(1n, 5n)))).toBe('sin(1/5)');
    expect(() => L(x, sj.sin(x), { modules: 'math' })(x)).toThrow(TypeError);
    expect(String(L(x, mul(x, y))(z))).toBe('y*z');
    expect(String(L([x, y], add(x, y, z))(1, 2))).toBe('z + 3');
    // a Boolean is not a number
    expect(() => L([x, y], add(x, y), { modules: 'sympy' })(true, { re: 1, im: 2 })).toThrow(TypeError);
    expect(String(L(x, sj.not(x), { modules: 'sympy' })(false))).toBe('True');
    const a = new sj.IndexedBase('a');
    expect(String(L([a, x], add(a.at(0), x), { modules: 'sympy' })([1], y))).toBe('y + a[0]');
    expect(() => L([x, y], add(x, y), { modules: 'sympy' })([1], 2)).toThrow(TypeError);
    const A = sj.Matrix.of([[x, mul(x, y)], [add(sj.sin(z), 4), sj.pow(x, z)]]);
    expect(String(L([x, y, z], A, { modules: 'sympy' })(1, 2, 3))).toBe('Matrix([[1, 2], [sin(3) + 4, 1]])');
    expect(L([x, y, z], A)(1, 2, 3)).toEqual([[1, 2], [Math.sin(3) + 4, 1]]);
    expect(String(L([sj.SymFunction('F')(t)], sj.Matrix.of([[sj.SymFunction('F')(t)]]), { modules: 'sympy' })(2))).toBe('Matrix([[2]])');
    const d = new sj.Dummy();
    expect(L([x, d], new Map([[x, 3], [d, 3]]), { modules: 'sympy' })(2, 3)).toEqual(new Map([[2, Rational.of(3n)], [3, Rational.of(3n)]]));
    const integral = sj.integral(exp(mul(-1, sj.pow(x, 2))), [x, S.NegativeInfinity, sj.oo]);
    expect(String(L(x, integral, { modules: 'sympy' })(y))).toBe('Integral(exp(-y**2), (y, -oo, oo))');
  });
  it('evaluates numerically', () => {
    const r = L([x], [sj.cos(x), sj.sin(x)], { modules: 'math' })(sj.pi);
    expect(Array.isArray(r) && Math.abs(Number(r[0]) + 1) < 1e-12).toBe(true);
    expect(L([x, y, z], new sj.TupleNode([z, y, x]))(3, 2, 1)).toEqual([1, 2, 3]);
    expect(() => L(x, [mul(-1, sj.pow(x, -1)), sj.pow(x, -1)])(0)).toThrow(RangeError);
    expect(L(x, [mul(-1, sj.pow(x, -1)), sj.pow(x, -1)])(2)).toEqual([-0.5, 0.5]);
    expect(L(x, sqrt(x))(4)).toBe(2);
    expect(L(x, sqrt(x))(-4)).toMatchObject({ im: 2 });
    expect([L([], S.true)(), L([], false)(), L(x, sj.Lt(x, 1))(0)]).toEqual([true, false, true]);
    expect([L([x, y, z], sj.ITE(x, y, z))(true, 5, 3), L([x, y, z], sj.ITE(x, y, z))(false, 5, 3)]).toEqual([5, 3]);
    const ite = L([x, y, z], new sj.BoolOp('ITE', [x, y, z]));
    expect([ite(false, 5, 3), ite(true, 5, 3), ite(true, 5, 3)]).toEqual([3, 5, 5]);
    const cond = L([x, y], sj.ITE(x, sj.Gt(y, 1), sj.Lt(y, 0)));
    expect([cond(true, 2), cond(false, 2)]).toEqual([true, false]);
    const boolIte = L([x, y], new sj.BoolOp('ITE', [x, sj.Gt(y, 1), sj.Lt(y, 0)]));
    expect([boolIte(false, 2), boolIte(true, 2)]).toEqual([false, true]);
    expect(() => L([x], new sj.BoolOp('And', [x, sj.SymFunction('p')(x)]))(1)).toThrow(TypeError);
    expect(L([], true)()).toBe(true);
    expect(L(x, sj.sin(x), { modules: { sin: () => false } })(1)).toBe(0);
    expect(L([x], new sj.DictNode([new sj.TupleNode([x, Rational.of(1n)])]))(3)).toEqual(new Map([[3, 1]]));
    expect(L([x, y], [new sj.BoolOp('And', [x, y]), new sj.BoolOp('Or', [x, y]), new sj.BoolOp('Not', [x]), new sj.BoolOp('Xor', [x, y])])(true, false)).toEqual([false, true, false, true]);
    expect(L([z], sj.Sum(z, [y, 0, x], [x, 0, 10]))(7)).toBe(462);
    expect(L([x, y], mul(-1, sj.Mod(x, y)))(7, 4)).toBe(-3);
    expect([L(x, sj.piecewise([7, sj.isinf(x)], [3, true]))(sj.oo), L(x, sj.piecewise([7, sj.isnan(x)], [3, true]))(0)]).toEqual([7, 3]);
    expect([L(x, sj.isinf(x))(1), L(x, sj.isnan(x))(sj.nan)]).toEqual([false, true]);
    expect(L(x, sj.asin(x), { modules: 'cmath' })(2)).toEqual({ re: Math.PI / 2, im: 1.3169578969248166 });
    expect(L(x, sj.asin(x), { modules: 'cmath' })(0.5)).toBeCloseTo(Math.asin(0.5), 15);
    expect(L(x, sj.asin(x), { modules: 'cmath' })({ re: 2, im: -0 })).toEqual({ re: Math.PI / 2, im: -1.3169578969248166 });
    expect(L(x, sj.asin(x))(2)).toEqual({ re: Math.PI / 2, im: -1.3169578969248166 });
    expect(L(x, sj.cos(x), { modules: 'cmath' })(0)).toBe(1);
  });
  it('replaces applied functions, derivatives and dummies', () => {
    const [F, G] = [sj.SymFunction('F'), sj.SymFunction('G')];
    expect(L([F(t), G(t)], mul(2, sj.pow(F(t), 2), sj.pow(G(t), -1)))(3, 9)).toBe(2);
    expect(String(L(sj.sin(t), mul(2, sj.pow(sj.sin(t), 2)))(F(t)))).toBe('2*F(t)**2');
    expect(() => L(mul(F(t), G(t)), add(mul(F(t), G(t)), 5))).toThrow(SyntaxError);
    expect(() => L([Rational.of(2n)], x)).toThrow(SyntaxError);
    expect(() => L([{ re: 1, im: 0 }] as never, x)).toThrow(SyntaxError);
    const fx = sj.SymFunction('f')(x);
    const dfx = sj.diff(fx, x);
    expect([L([fx, dfx], add(fx, dfx))(10, 5), L(dfx, add(1, dfx))(41)]).toEqual([15, 42]);
    const d = new sj.Dummy();
    expect([L(d, add(d, 1), { dummify: false, cse: true })(2), L([[d]], add(d, 1))([2])]).toEqual([3, 3]);
    const v = sj.MatrixSymbol('{v}', 2, 1);
    expect(L(v, v)(1)).toBe(1);
  });
  it('indexes array arguments', () => {
    const a = new sj.IndexedBase('a');
    const i = sj.Idx('i');
    expect(L([a, i], a.at(i))([1, 2, 3], 2)).toBe(3);
    expect(() => L([a, i], a.at(i))([1, 2, 3], 5)).toThrow(RangeError);
    expect(String(L([i], a.at(i))(1))).toBe('a[1]');
    const X = new sj.DeferredVector('X');
    expect(L([X, x], add(X.at(1), x))([1, 2], 3)).toBe(5);
    expect(L([x], add(new sj.Sym('Y[0]'), x))).toBeTypeOf('function');
  });
  it('evaluates unevaluated expressions (SymPy test_own_module)', () => {
    const [p, q, r] = symbols('p q r', { real: true });
    const ae = sj.abs(exp(add(p, new sj.UnevaluatedExpr(add(q, r)))));
    const values = L([p, q, r], [ae, ae], { modules: 'math' })(1, 1e18, -1e18);
    expect(Array.isArray(values) && values.every((v) => typeof v === 'number' && Math.abs(v - Math.E) < 1e-15)).toBe(true);
  });
  it('rejects missing expressions', () => {
    expect(() => L(1 as never)).toThrow(TypeError);
    expect(() => L([1, 2] as never)).toThrow(TypeError);
  });
});

it('evaluates integrals that do not depend on their variable, and keeps the others', () => {
  expect(String(sj.integral(y, [x, 1, 1]).evalf())).toBe('0');
  expect(String(sj.integral(y, [x, 1, 3]).evalf())).toBe('2.0*y');
  const undefinedIntegral = sj.integral(sj.SymFunction('f')(x), [x, 0, 1]);
  expect(String(undefinedIntegral.evalf())).toContain('Integral(f(x)');
  const hook = vi.spyOn(impl, 'doit').mockReturnValue(undefined as never);
  try {
    expect(String(undefinedIntegral.evalf())).toContain('Integral(f(x)');
  } finally {
    hook.mockRestore();
  }
});

it('rejects a concrete sum with no numerical implementation', () => {
  const hook = vi.spyOn(impl, 'evalConcrete').mockReturnValue(undefined);
  try {
    expect(() => sj.lambdify(new sj.Concrete('Sum', [x, x, S.Zero, y]), [y])).toThrow(TypeError);
  } finally {
    hook.mockRestore();
  }
});

describe('definite integrals by quadrature (SymPy evalf_integral)', () => {
  const x = symbol('x');
  const y = symbol('y');
  it('evaluates finite, half-infinite and nested integrals', () => {
    expect(String(new sj.Integral([exp(x), x, S.NegativeInfinity, S.Zero]).evalf(15))).toBe('1.00000000000000');
    expect(String(new sj.Integral([mul(x, y), x, S.Zero, S.One]).evalf(15, { subs: new Map([[y, 2]]) }))).toBe('1.00000000000000');
    const inner = new sj.Integral([x, x, S.Zero, S.One]);
    expect(String(new sj.Integral([inner, x, S.Zero, S.One]).evalf(15))).toBe('0.500000000000000');
    // a limit at the wrong infinity is no quadrature
    expect(new sj.Integral([exp(x), x, S.NegativeInfinity, S.NegativeInfinity]).evalf(15)).toBeDefined();
    expect(new sj.Integral([exp(x), x, S.Infinity, S.One]).evalf(15)).toBeDefined();
  });
});

describe('lambdify of a matrix', () => {
  it('evaluates numerically to the array of its rows', async () => {
    const sj = await import('../../src');
    const x = new sj.Sym('x');
    expect(sj.lambdify(x, sj.Matrix.of([[x], [sj.add(1, x)]]))(1)).toEqual([[1], [2]]);
  });
});

describe('evalf of sums that cancel (SymPy evalf_add)', () => {
  const P = sj.parse;
  const pi50 = sj.Rational.of(314159265358979323846264338327950288419716939937510n, 10n ** 50n);
  it('raises the precision until the residual of an exact sum appears', () => {
    const e = sj.sub(sj.pi, pi50);
    expect(String(sj.evalf(e, 15))).toBe('5.82097494459231e-51');
    expect(String(sj.evalf(e, 15, { strict: true }))).toBe('5.82097494459231e-51');
    expect(String(sj.evalf(e, 15, { chop: true }))).toBe('0');
    expect(String(sj.evalf(sj.add(mul(I, e), 1), 15))).toBe('1.0 + 5.82097494459231e-51*I');
  });
  it('tracks the accuracy of a residual with a Float term', () => {
    const e = P('pi - 3.14159265358979');
    expect(String(sj.evalf(e, 15))).toBe('3.23108914886517e-15');
    expect(String(sj.evalf(e, 15, { chop: true }))).toBe('3.23108914886517e-15');
    expect(String(sj.evalf(e, 15, { strict: true }))).toBe('3.23108914886517e-15');
    const f = sj.Float(sj.evalf(sj.pi, 200), 200);
    expect(String(sj.evalf(sj.sub(sj.pi, f), 15))).toBe('-0.e-125');
    expect(() => sj.evalf(sj.sub(sj.pi, f), 15, { strict: true })).toThrow(sj.PrecisionExhausted);
    // SymPy gives -0.e-21 + 1.0*I
    expect(String(sj.evalf(sj.add(sj.sub(sj.pi, f), I), 15))).toBe('0.e-20 + 1.0*I');
  });
  it('evaluates sin(x) - x and b**r - 1 without losing the leading digits', () => {
    expect(String(sj.evalf(P('sin(1/10**30) - 1/10**30'), 15))).toBe('-1.66666666666667e-91');
    expect(String(sj.evalf(P('(1 + 1/10**30)**(1/3) - 1'), 15))).toBe('3.33333333333333e-31');
  });
  it('chops with a decimal tolerance rounded to binary precision', () => {
    expect(String(sj.evalf(P('sqrt(2)/8'), 15, { chop: 0.7 }))).toBe('0');
    expect(String(sj.evalf(P('sqrt(2)'), 15, { chop: 0.7 }))).toBe('0');
  });
  it('gives zero for a sum that cancels exactly, without raising the precision far past the target', () => {
    const x = symbol('x');
    const r = sj.pow(sj.CRootOf(P('7*x**5 - 7*x**3 + 1', { symbols: { x } }), 1), 15);
    // (r is a root of 1/7 + x**(1/3) - x**(1/5), so the sum is exactly zero)
    const residual = sj.add(sj.mul(-7, sj.pow(r, sj.rational(1, 5))), sj.mul(7, sj.pow(r, sj.rational(1, 3))), 1);
    const start = performance.now();
    expect(String(sj.evalf(residual, 15))).toBe('0');
    expect(String(sj.evalf(residual, 100))).toBe('0');
    expect(performance.now() - start).toBeLessThan(3000);
  });
});

describe('lambdify edge cases', () => {
  const x = symbol('x');
  it('gives nan for a real-domain function value that is complex', async () => {
    const { numericLambdify } = await import('../../src/numeric/evalf');
    const f = numericLambdify(sj.parse('asin(x)'), [x], { realDomain: true });
    expect(Number.isNaN(f(2).re)).toBe(true);
    expect(f({ re: 0, im: 2 }).im).toBeCloseTo(1.44363547517881, 14);
  });
  it('evaluates Heaviside with its value at zero (SymPy lambdify(x, Heaviside(x)))', () => {
    const h = sj.lambdify([x], sj.parse('Heaviside(x)'));
    expect([h(0), h(2), h(-2)]).toEqual([0.5, 1, 0]);
    expect(h(NaN)).toBeNaN();
    expect(() => h({ re: 1, im: 1 })).toThrow(TypeError);
  });
  it('needs the standalone mpmath module and numerical values for a precision', () => {
    expect(() => sj.lambdify([x], x, { modules: 'math', precision: 30 })).toThrow(RangeError);
    expect(() => sj.lambdify([x], x, { modules: 'mpmath', precision: 0 })).toThrow(RangeError);
    expect(() => sj.lambdify([x], sj.parse('x + y'), { modules: 'mpmath', precision: 20 })(1)).toThrow(TypeError);
  });
});

it('chops at the working precision of evalf and evaluates a residual with a term it cannot follow (SymPy N(..., chop=True))', () => {
  const pi15 = sj.Float(sj.evalf(sj.pi, 15), 15);
  expect(String(sj.evalf(sj.sub(sj.pi, pi15), 15, { chop: true }))).toBe('1.22464679914735e-16');
  expect(String(sj.evalf(sj.sub(sj.pi, sj.Float(sj.evalf(sj.pi, 30), 30)), 15, { chop: true }))).toBe('0');
  expect(String(sj.evalf(sj.parse('pi + 2*sqrt(2) - 5.97'), 15))).toBe('1.97783359835848e-5');
});
