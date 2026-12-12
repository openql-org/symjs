// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/concrete/summations.ts.

// Sums, products and their convergence. Expected values are the str() forms printed by SymPy 1.14; where P is
// parse with p a positive, q a negative and r a real symbol, Pplain is plain parse.

import { describe, expect, it, vi } from 'vitest';
import { Concrete, Product, Sum, Sym, doit, eulerMaclaurin, isAbsolutelyConvergent, isConvergent, oo, parse, product, reverseOrder, subs, summation } from '../../src';
import * as sj from '../../src';
import { Expr } from '../../src/core/nodes';
import { convergenceTools, summationHooks } from '../../src/concrete/summations';
import { NoMatchResult } from '../../src/core/truth';

const Pplain = parse;
it('keeps empty, unsupported reversed and Hurwitz series distinct', () => {
  const [x, y] = sj.symbols('x y');
  const t = sj.symbol('t', { positive: true });
  // @ts-expect-error The operation requires a Sum.
  expect(() => eulerMaclaurin(x)).toThrow(TypeError);
  expect(() => sj.summation(1)).toThrow(RangeError);
  expect(sj.summation(x.mul(y), [x, sj.S.NegativeInfinity, sj.oo], [y, 1, 0])).toBe(sj.S.Zero);
  expect(String(sj.summation(sj.sin(x.pow(2)), [x, sj.oo, 0]))).toBe('Sum(sin(x**2), (x, oo, 0))');
  expect(String(sj.summation(x.add(sj.I).pow(t.add(1).neg()), [x, 0, sj.oo]))).toBe('zeta(t + 1, I)');
});
it('exposes residue summation with an explicit no-match result', () => {
  const k = sj.symbol('k');
  expect(String(sj.evalSumResidue(parse('1/(k**2 + 1)'), [k, sj.oo.neg(), sj.oo]))).toBe('pi/tanh(pi)');
  expect(sj.evalSumResidue(parse('sin(k)'), [k, 0, sj.oo])).toBeInstanceOf(NoMatchResult);
  expect(sj.evalSumResidue(k, [k, 0, 5])).toBeInstanceOf(NoMatchResult);
});
it('retains telescoping boundaries and formal Euler-Maclaurin endpoints', () => {
  const [k, a, b] = sj.symbols('k a b');
  expect(String(sj.telescopicDirect(k!.pow(-1), k!.add(2).pow(-1).neg(), 2, [k!, a!, b!]))).toBe('-1/(b + 2) - 1/(b + 1) + 1/(a + 1) + 1/a');
  expect(String(sj.telescopicDirect(k!, k!, 0, [k!, 1, 2]))).toBe('0');
  for (const shift of [-1, 1.5, a!, Number.MAX_SAFE_INTEGER + 1]) expect(() => sj.telescopicDirect(k!, k!, shift, [k!, 1, 2])).toThrow(RangeError);
  const [approximation] = eulerMaclaurin(concExpr(Sum(k!.pow(-1), [k!, a!, b!])));
  expect(String(approximation)).toBe('-log(a) + log(b) + 1/(2*b) + 1/(2*a)');
  const [unevaluated] = eulerMaclaurin(concExpr(Sum(parse('f(k)'), [k!, a!, b!])));
  expect(String(unevaluated)).toContain('Integral(f(k), (k, a, b))');
});

it('evaluates products of rational polynomial summands', () => {
  const k = sj.symbol('k'), n = sj.symbol('n');
  expect(String(doit(parse('pi**2*Product(1 - pi**2/(4*k**2), (k, 1, n))/2')))).toBe('pi**2*RisingFactorial(1 - pi/2, n)*RisingFactorial(1 + pi/2, n)/(2*factorial(n)**2)');
  expect(String(product(parse('1 + 1/k'), [k, 1, n]))).toBe('RisingFactorial(2, n)/factorial(n)');
  expect(String(product(parse('sin(k) + 1'), [k, 1, n]))).toBe('Product(sin(k) + 1, (k, 1, n))');
  expect(String(product(parse('sin(k) + 1/k'), [k, 1, n]))).toBe('Product(sin(k) + 1/k, (k, 1, n))');
  expect(String(product(parse('1 + 1/(sin(k) + 2)'), [k, 1, n]))).toBe('Product(1 + 1/(sin(k) + 2), (k, 1, n))');
});
/** Sum / Product as Concrete nodes (the convergence tests and reverseOrder take a Concrete). */
const concExpr = (e: Expr): Concrete => {
  if (!(e instanceof Concrete)) throw new TypeError('a Sum or Product expected');
  return e;
};
const showStr = (v: unknown): string => (Array.isArray(v) ? `[${v.map(String).join(', ')}]` : String(v));
const syms = [new Sym('p', { positive: true }), new Sym('q', { negative: true }), new Sym('r', { real: true })];
const P = (s: string) => parse(s, { symbols: syms });
const V = (s: string): Sym => {
  const v = P(s);
  if (!(v instanceof Sym)) throw new TypeError(s);
  return v;
};
const [x, y, z, n, k, a, b, c, m, t] = [V('x'), V('y'), V('z'), V('n'), V('k'), V('a'), V('b'), V('c'), V('m'), V('t')];
const [pp, qq, rr] = [V('p'), V('q'), V('r')];
const show = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(show).join(', ')}]` : v === undefined ? 'None' : v instanceof Expr || v instanceof NoMatchResult ? v.toString() : typeof v === 'string' ? v : JSON.stringify(v);
const pw = (e: unknown): sj.Piecewise => {
  if (!(e instanceof sj.Piecewise)) throw new TypeError('a Piecewise expected');
  return e;
};
/** The result, or the class name and message of what it throws. */
const run = (f: () => unknown): string => {
  try {
    return show(f());
  } catch (e) {
    return e instanceof Error ? `ERR ${e.constructor.name}: ${e.message}` : 'ERR';
  }
};
const conc = (e: unknown): sj.Concrete => {
  if (!(e instanceof sj.Concrete)) throw new TypeError('a Sum or Product expected');
  return e;
};
const conv = (e: unknown) => sj.isConvergent(conc(e));
const aconv = (e: unknown) => sj.isAbsolutelyConvergent(conc(e));
const moo = P('-oo');
void [x, y, z, n, k, a, b, c, m, t, pp, qq, rr, conv, aconv, moo, pw];

describe("summations: results equal SymPy 1.14", () => {
  const cases: [string, () => unknown, string][] = [
    ["summation(x, [k, 1, n])", () => summation(x, [k, 1, n]), "n*x"],
    ["summation(x, [k, 1, oo])", () => summation(x, [k, 1, oo]), "oo*x"],
    ["summation(k, [k, 5, 1])", () => summation(k, [k, 5, 1]), "-9"],
    ["summation(P('k**2'), [k, 10, 1])", () => summation(Pplain('k**2'), [k, 10, 1]), "-284"],
    ["summation(P('1/(k**2+1)'), [k, 0, oo])", () => summation(Pplain('1/(k**2+1)'), [k, 0, oo]), "1/2 + pi/(2*tanh(pi))"],
    ["summation(P('(-1)**k/(k**2+1)'), [k, 0, oo])", () => summation(Pplain('(-1)**k/(k**2+1)'), [k, 0, oo]), "pi/(2*sinh(pi)) + 1/2"],
    ["summation(P('1/(k**2+4)'), [k, 0, oo])", () => summation(Pplain('1/(k**2+4)'), [k, 0, oo]), "1/8 + pi/(4*tanh(2*pi))"],
    ["summation(P('1/(k**2+1)'), [k, 3, oo])", () => summation(Pplain('1/(k**2+1)'), [k, 3, oo]), "-6/5 + pi/(2*tanh(pi))"],
    ["summation(P('1/(k**2+1)'), [k, -2, oo])", () => summation(Pplain('1/(k**2+1)'), [k, -2, oo]), "6/5 + pi/(2*tanh(pi))"],
    ["summation(P('1/((k+1)**2+1)'), [k, 0, oo])", () => summation(Pplain('1/((k+1)**2+1)'), [k, 0, oo]), "-1/2 + pi/(2*tanh(pi))"],
    ["summation(P('1/((k-2)**2+1)'), [k, 0, oo])", () => summation(Pplain('1/((k-2)**2+1)'), [k, 0, oo]), "6/5 + pi/(2*tanh(pi))"],
    ["summation(P('(-1)**k/((k+1)**2+1)'), [k, 0, oo])", () => summation(Pplain('(-1)**k/((k+1)**2+1)'), [k, 0, oo]), "-pi/(2*sinh(pi)) + 1/2"],
    ["summation(P('1/(k**2+x)'), [k, 0, oo])", () => summation(Pplain('1/(k**2+x)'), [k, 0, oo]), "Sum(1/(k**2 + x), (k, 0, oo))"],
    ["summation(P('1/(k**3+1)'), [k, 0, oo])", () => summation(Pplain('1/(k**3+1)'), [k, 0, oo]), "Sum(1/(k**3 + 1), (k, 0, oo))"],
    ["summation(P('k/(k**3+1)'), [k, 0, oo])", () => summation(Pplain('k/(k**3+1)'), [k, 0, oo]), "Sum(k/(k**3 + 1), (k, 0, oo))"],
    ["summation(P('1/(k**2+k+1)'), [k, 0, oo])", () => summation(Pplain('1/(k**2+k+1)'), [k, 0, oo]), "Sum(1/(k**2 + k + 1), (k, 0, oo))"],
    ["summation(P('1/(k**2+2*k+2)'), [k, 0, oo])", () => summation(Pplain('1/(k**2+2*k+2)'), [k, 0, oo]), "-1/2 + pi/(2*tanh(pi))"],
    ["summation(P('1/(k**2+2*k+2)'), [k, 1, oo])", () => summation(Pplain('1/(k**2+2*k+2)'), [k, 1, oo]), "-1 + pi/(2*tanh(pi))"],
    ["summation(P('1/(k**2-2*k+2)'), [k, 5, oo])", () => summation(Pplain('1/(k**2-2*k+2)'), [k, 5, oo]), "-13/10 + pi/(2*tanh(pi))"],
    ["summation(P('(-1)**k/(k**2+2*k+2)'), [k, 0, oo])", () => summation(Pplain('(-1)**k/(k**2+2*k+2)'), [k, 0, oo]), "-pi/(2*sinh(pi)) + 1/2"],
    ["summation(P('1/(2*k**2+1)'), [k, 0, oo])", () => summation(Pplain('1/(2*k**2+1)'), [k, 0, oo]), "1/2 + sqrt(2)*pi/(4*tanh(sqrt(2)*pi/2))"],
    ["summation(P('2**(-k)'), [k, 0, oo])", () => summation(Pplain('2**(-k)'), [k, 0, oo]), "2"],
    ["summation(P('2**k'), [k, 0, oo])", () => summation(Pplain('2**k'), [k, 0, oo]), "oo"],
    ["summation(P('x**k'), [k, 0, oo])", () => summation(Pplain('x**k'), [k, 0, oo]), "Piecewise((1/(1 - x), Abs(x) < 1), (Sum(x**k, (k, 0, oo)), True))"],
    ["summation(P('3*x**k'), [k, 0, n])", () => summation(Pplain('3*x**k'), [k, 0, n]), "3*Piecewise((n + 1, Eq(x, 1)), ((1 - x**(n + 1))/(1 - x), True))"],
    ["summation(P('x**(2*k)'), [k, 1, n])", () => summation(Pplain('x**(2*k)'), [k, 1, n]), "Piecewise((n, Eq(x**2, 1)), ((x**2 - (x**2)**(n + 1))/(1 - x**2), True))"],
    ["summation(P('x**k/factorial(k)'), [k, 0, oo])", () => summation(Pplain('x**k/factorial(k)'), [k, 0, oo]), "exp(x)"],
    ["summation(P('sin(k)'), [k, 1, n])", () => summation(Pplain('sin(k)'), [k, 1, n]), "Sum(sin(k), (k, 1, n))"],
    ["summation(P('k**3+2*k'), [k, 1, n])", () => summation(Pplain('k**3+2*k'), [k, 1, n]), "n**4/4 + n**3/2 + 5*n**2/4 + n"],
    ["summation(P('x**(k**2)'), [k, 0, n])", () => summation(Pplain('x**(k**2)'), [k, 0, n]), "Sum(x**(k**2), (k, 0, n))"],
    ["summation(P('x**(1/k)'), [k, 0, n])", () => summation(Pplain('x**(1/k)'), [k, 0, n]), "Sum(x**(1/k), (k, 0, n))"],
    ["summation(P('k'), [k, 1, n], [n, 1, m])", () => summation(Pplain('k'), [k, 1, n], [n, 1, m]), "m**3/6 + m**2/2 + m/3"],
    ["product(P('k'), [k, 1, n])", () => product(Pplain('k'), [k, 1, n]), "factorial(n)"],
    ["product(P('2'), [k, 1, n])", () => product(Pplain('2'), [k, 1, n]), "2**n"],
    ["product(P('1'), [k, 1, n])", () => product(Pplain('1'), [k, 1, n]), "1"],
    ["product(P('x'), [k, a, n])", () => product(Pplain('x'), [k, a, n]), "x**(-a + n + 1)"],
    ["product(P('k'), [k, 5, 1])", () => product(Pplain('k'), [k, 5, 1]), "1/24"],
    ["product(P('k'), [k, 7, 1])", () => product(Pplain('k'), [k, 7, 1]), "1/720"],
    ["product(P('k**2'), [k, 1, n])", () => product(Pplain('k**2'), [k, 1, n]), "factorial(n)**2"],
    ["product(P('k+1'), [k, 1, n])", () => product(Pplain('k+1'), [k, 1, n]), "RisingFactorial(2, n)"],
    ["product(P('2*k'), [k, 1, n])", () => product(Pplain('2*k'), [k, 1, n]), "2**n*factorial(n)"],
    ["product(P('k*(k+1)'), [k, 1, n])", () => product(Pplain('k*(k+1)'), [k, 1, n]), "RisingFactorial(2, n)*factorial(n)"],
    ["product(P('x*k'), [k, 1, n])", () => product(Pplain('x*k'), [k, 1, n]), "x**n*factorial(n)"],
    ["product(P('k**2+1'), [k, 1, n])", () => product(Pplain('k**2+1'), [k, 1, n]), "RisingFactorial(1 - I, n)*RisingFactorial(1 + I, n)"],
    ["product(P('(k+1)**x'), [k, 1, n])", () => product(Pplain('(k+1)**x'), [k, 1, n]), "RisingFactorial(2, n)**x"],
    ["product(P('sin(k)'), [k, 1, n])", () => product(Pplain('sin(k)'), [k, 1, n]), "Product(sin(k), (k, 1, n))"],
    ["product(P('k**k'), [k, 1, n])", () => product(Pplain('k**k'), [k, 1, n]), "Product(k**k, (k, 1, n))"],
    ["product(P('k'), [k, n, n])", () => product(Pplain('k'), [k, n, n]), "n"],
    ["product(P('k**3-2'), [k, 1, n])", () => product(Pplain('k**3-2'), [k, 1, n]), "RisingFactorial(1 - 2**(1/3), n)*RisingFactorial(2**(1/3)/2 + 1 - 2**(1/3)*sqrt(3)*I/2, n)*RisingFactorial(2**(1/3)/2 + 1 + 2**(1/3)*sqrt(3)*I/2, n)"],
    ["summation(x, [k, P('-oo'), 0])", () => summation(x, [k, Pplain('-oo'), 0]), "oo*x"],
    ["summation(P('k**2'), [k, n, 1])", () => summation(Pplain('k**2'), [k, n, 1]), "-n**3/3 + n**2/2 - n/6 + 1"],
    ["summation(P('1/(k**2+1)'), [k, P('-oo'), oo])", () => summation(Pplain('1/(k**2+1)'), [k, Pplain('-oo'), oo]), "pi/tanh(pi)"],
    ["summation(P('(-1)**k/(k**2+1)'), [k, P('-oo'), oo])", () => summation(Pplain('(-1)**k/(k**2+1)'), [k, Pplain('-oo'), oo]), "pi/sinh(pi)"],
    ["summation(P('1/(k**2-1)'), [k, P('-oo'), oo])", () => summation(Pplain('1/(k**2-1)'), [k, Pplain('-oo'), oo]), "Sum(1/(k**2 - 1), (k, -oo, oo))"],
    ["summation(P('1/(k**2+1)'), [k, P('-oo'), n])", () => summation(Pplain('1/(k**2+1)'), [k, Pplain('-oo'), n]), "Sum(1/(k**2 + 1), (k, -oo, n))"],
    ["summation(P('1/(k**2+x)'), [k, P('-oo'), oo])", () => summation(Pplain('1/(k**2+x)'), [k, Pplain('-oo'), oo]), "Sum(1/(k**2 + x), (k, -oo, oo))"],
    ["summation(P('1/(k**2+1)'), [k, n, oo])", () => summation(Pplain('1/(k**2+1)'), [k, n, oo]), "Sum(1/(k**2 + 1), (k, n, oo))"],
    ["summation(P('1/((k+1)**2+1)'), [k, P('-oo'), oo])", () => summation(Pplain('1/((k+1)**2+1)'), [k, Pplain('-oo'), oo]), "-pi*(-I/(2*tan(pi*(-1 + I))) + I/(2*tan(pi*(-1 - I))))"],
    ["summation(P('1/(k**2+1)/2'), [k, 0, oo])", () => summation(Pplain('1/(k**2+1)/2'), [k, 0, oo]), "1/4 + pi/(4*tanh(pi))"],
    ["summation(P('2**(k+1)'), [k, 0, n])", () => summation(Pplain('2**(k+1)'), [k, 0, n]), "2*2**(n + 1) - 2"],
    ["summation(P('2**(k+1)'), [k, 0, oo])", () => summation(Pplain('2**(k+1)'), [k, 0, oo]), "oo"],
    ["summation(P('-2**(k+1)'), [k, 0, oo])", () => summation(Pplain('-2**(k+1)'), [k, 0, oo]), "-oo"],
    ["summation(P('2**(2*k+1)'), [k, 0, n])", () => summation(Pplain('2**(2*k+1)'), [k, 0, n]), "2*4**(n + 1)/3 - 2/3"],
    ["summation(P('x**k'), [k, a, n])", () => summation(Pplain('x**k'), [k, a, n]), "Piecewise((-a + n + 1, Eq(x, 1)), ((x**a - x**(n + 1))/(1 - x), True))"],
    ["summation(P('x**k'), [k, 0, n])", () => summation(Pplain('x**k'), [k, 0, n]), "Piecewise((n + 1, Eq(x, 1)), ((1 - x**(n + 1))/(1 - x), True))"],
    ["summation(P('sqrt(2)**k'), [k, 0, n])", () => summation(Pplain('sqrt(2)**k'), [k, 0, n]), "(1 - 2**(n/2 + 1/2))/(1 - sqrt(2))"],
    ["summation(P('(-1)**k'), [k, 0, n])", () => summation(Pplain('(-1)**k'), [k, 0, n]), "1/2 - (-1)**(n + 1)/2"],
    ["summation(P('0'), [k, 1, oo])", () => summation(Pplain('0'), [k, 1, oo]), "0"],
    ["summation(P('-2'), [k, 1, oo])", () => summation(Pplain('-2'), [k, 1, oo]), "-oo"],
    ["summation(P('1/(k**5+k+1)'), [k, 0, oo])", () => summation(Pplain('1/(k**5+k+1)'), [k, 0, oo]), "Sum(1/(k**5 + k + 1), (k, 0, oo))"],
    ["summation(P('1/(k**2+sqrt(2)*k+1)'), [k, 0, oo])", () => summation(Pplain('1/(k**2+sqrt(2)*k+1)'), [k, 0, oo]), "Sum(1/(k**2 + sqrt(2)*k + 1), (k, 0, oo))"],
    ["summation(P('1/(k**3+k)'), [k, 1, oo])", () => summation(Pplain('1/(k**3+k)'), [k, 1, oo]), "Sum(1/(k**3 + k), (k, 1, oo))"],
    ["summation(P('1/((k-1)*(k-3)+5)'), [k, 0, oo])", () => summation(Pplain('1/((k-1)*(k-3)+5)'), [k, 0, oo]), "9/20 + pi/(4*tanh(2*pi))"],
    ["summation(P('1/(k**2+3)'), [k, -3, oo])", () => summation(Pplain('1/(k**2+3)'), [k, -3, oo]), "9/14 + sqrt(3)*pi/(6*tanh(sqrt(3)*pi))"],
    ["summation(P('1/(k**2+4)'), [k, 0, n])", () => summation(Pplain('1/(k**2+4)'), [k, 0, n]), "Sum(1/(k**2 + 4), (k, 0, n))"],
    ["summation(P('2**k/factorial(k)'), [k, 0, oo])", () => summation(Pplain('2**k/factorial(k)'), [k, 0, oo]), "exp(2)"],
    ["summation(P('(-1)**k/(2*k**2+1)'), [k, 0, oo])", () => summation(Pplain('(-1)**k/(2*k**2+1)'), [k, 0, oo]), "sqrt(2)*pi/(4*sinh(sqrt(2)*pi/2)) + 1/2"],
    ["summation(P('exp(k)'), [k, 0, n])", () => summation(Pplain('exp(k)'), [k, 0, n]), "(1 - exp(n + 1))/(1 - E)"],
    ["summation(P('exp(-k)'), [k, 0, oo])", () => summation(Pplain('exp(-k)'), [k, 0, oo]), "1/(1 - exp(-1))"],
    ["summation(P('exp(I*k)'), [k, 0, oo])", () => summation(Pplain('exp(I*k)'), [k, 0, oo]), "Sum(exp(I*k), (k, 0, oo))"],
    ["product(P('k**5+k+1'), [k, 1, n])", () => product(Pplain('k**5+k+1'), [k, 1, n]), "RisingFactorial(3/2 - sqrt(3)*I/2, n)*RisingFactorial(3/2 + sqrt(3)*I/2, n)*RisingFactorial(2/3 + (-1/2 - sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)/3 + 1/(3*(-1/2 - sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)), n)*RisingFactorial(2/3 + 1/(3*(-1/2 + sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)) + (-1/2 + sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)/3, n)*RisingFactorial(1/(3*(3*sqrt(69)/2 + 25/2)**(1/3)) + 2/3 + (3*sqrt(69)/2 + 25/2)**(1/3)/3, n)"],
    ["product(P('x**(k+1)'), [k, 1, n])", () => product(Pplain('x**(k+1)'), [k, 1, n]), "x**(n**2/2 + 3*n/2)"],
    ["product(P('sin(k)**2'), [k, 1, n])", () => product(Pplain('sin(k)**2'), [k, 1, n]), "Product(sin(k)**2, (k, 1, n))"],
    ["product(P('(k+1)**2*x'), [k, 1, n])", () => product(Pplain('(k+1)**2*x'), [k, 1, n]), "x**n*RisingFactorial(2, n)**2"],
    ["product(P('3*k'), [k, 1, 3])", () => product(Pplain('3*k'), [k, 1, 3]), "162"],
    ["product(P('1/k'), [k, 1, n])", () => product(Pplain('1/k'), [k, 1, n]), "1/factorial(n)"],
    ["product(P('k'), [k, 1, 0])", () => product(Pplain('k'), [k, 1, 0]), "1"],
    ["product(P('2'), [k, a, n])", () => product(Pplain('2'), [k, a, n]), "2**(-a + n + 1)"],
    ["product(P('k**2+k+1'), [k, a, n])", () => product(Pplain('k**2+k+1'), [k, a, n]), "RisingFactorial(a + 1/2 - sqrt(3)*I/2, -a + n + 1)*RisingFactorial(a + 1/2 + sqrt(3)*I/2, -a + n + 1)"],
    ["isConvergent(conc(Sum(P('1/k**2'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/k**2'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('1/k'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/k'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('1/k'), [k, 1, 10])))", () => isConvergent(concExpr(Sum(Pplain('1/k'), [k, 1, 10]))), "true"],
    ["isConvergent(conc(Sum(P('1/k'), [k, P('-oo'), -1])))", () => isConvergent(concExpr(Sum(Pplain('1/k'), [k, Pplain('-oo'), -1]))), "false"],
    ["isConvergent(conc(Sum(P('k'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('k'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('k**(-3/2)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('k**(-3/2)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('1/sqrt(k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/sqrt(k)'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('1/(k**2+1)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/(k**2+1)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('k/(k**2+1)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('k/(k**2+1)'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('1/k**2/2'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/k**2/2'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('2**(-k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('2**(-k)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('1/factorial(k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/factorial(k)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('factorial(k)/10**k'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('factorial(k)/10**k'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('k**3/2**k'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('k**3/2**k'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('(-1)**k/k'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('(-1)**k/k'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('(-1)**k/sqrt(k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('(-1)**k/sqrt(k)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('(-1)**k*k'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('(-1)**k*k'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('sin(1/k**2)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('sin(1/k**2)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('sin(1/k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('sin(1/k)'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('exp(-k**2)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('exp(-k**2)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('1/(k**2-I)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/(k**2-I)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('(-1)**k/log(k)'), [k, 2, oo])))", () => isConvergent(concExpr(Sum(Pplain('(-1)**k/log(k)'), [k, 2, oo]))), "true"],
    ["isConvergent(conc(Product(P('1+1/k**2'), [k, 1, oo])))", () => isConvergent(concExpr(Product(Pplain('1+1/k**2'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Product(P('1+1/k'), [k, 1, oo])))", () => isConvergent(concExpr(Product(Pplain('1+1/k'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Product(P('k'), [k, 1, oo])))", () => isConvergent(concExpr(Product(Pplain('k'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Product(P('2'), [k, 1, oo])))", () => isConvergent(concExpr(Product(Pplain('2'), [k, 1, oo]))), "false"],
    ["isAbsolutelyConvergent(conc(Sum(P('(-1)**k/k'), [k, 1, oo])))", () => isAbsolutelyConvergent(concExpr(Sum(Pplain('(-1)**k/k'), [k, 1, oo]))), "false"],
    ["isAbsolutelyConvergent(conc(Sum(P('(-1)**k/k**2'), [k, 1, oo])))", () => isAbsolutelyConvergent(concExpr(Sum(Pplain('(-1)**k/k**2'), [k, 1, oo]))), "true"],
    ["eulerMaclaurin(conc(Sum(P('k'), [k, 1, n])))", () => eulerMaclaurin(concExpr(Sum(Pplain('k'), [k, 1, n]))), "[n**2/2 + n/2, 0]"],
    ["eulerMaclaurin(conc(Sum(P('k**2'), [k, 1, n])), 0, 2)", () => eulerMaclaurin(concExpr(Sum(Pplain('k**2'), [k, 1, n])), 0, 2), "[n**3/3 + n**2/2 + n/6, 0]"],
    ["eulerMaclaurin(conc(Sum(P('1/k**2'), [k, 1, oo])), 2, 2)", () => eulerMaclaurin(concExpr(Sum(Pplain('1/k**2'), [k, 1, oo])), 2, 2), "[23983/14580, 1/91854]"],
    ["eulerMaclaurin(conc(Sum(P('k'), [k, 1, 3])), 5)", () => eulerMaclaurin(concExpr(Sum(Pplain('k'), [k, 1, 3])), 5), "[6, 0]"],
    ["eulerMaclaurin(conc(Sum(P('k'), [k, 1, 10])), 3)", () => eulerMaclaurin(concExpr(Sum(Pplain('k'), [k, 1, 10])), 3), "[55, 0]"],
    ["eulerMaclaurin(conc(Sum(P('k'), [k, 5, 1])))", () => eulerMaclaurin(concExpr(Sum(Pplain('k'), [k, 5, 1]))), "[-9, 0]"],
    ["eulerMaclaurin(conc(Sum(P('k'), [k, 5, 4])))", () => eulerMaclaurin(concExpr(Sum(Pplain('k'), [k, 5, 4]))), "[0, 0]"],
    ["eulerMaclaurin(conc(Sum(P('k'), [k, n, m])), 2)", () => eulerMaclaurin(concExpr(Sum(Pplain('k'), [k, n, m])), 2), "[m**2/2 + m/2 + 5*n/2 - (n + 2)**2/2 + 2, 0]"],
    ["reverseOrder(conc(Sum(P('k'), [k, 1, n])), 0)", () => reverseOrder(concExpr(Sum(Pplain('k'), [k, 1, n])), 0), "Sum(-k, (k, n + 1, 0))"],
    ["reverseOrder(conc(Sum(P('k*x'), [k, 1, n], [x, 2, 5])), x)", () => reverseOrder(concExpr(Sum(Pplain('k*x'), [k, 1, n], [x, 2, 5])), x), "Sum(-k*x, (k, 1, n), (x, 6, 1))"],
    ["reverseOrder(conc(Product(P('k'), [k, 1, n])), k)", () => reverseOrder(concExpr(Product(Pplain('k'), [k, 1, n])), k), "Product(1/k, (k, n + 1, 0))"],
    ["reverseOrder(conc(Product(P('k'), [k, 1, n])), 0, 0)", () => reverseOrder(concExpr(Product(Pplain('k'), [k, 1, n])), 0, 0), "Product(1/k, (k, n + 1, 0))"],
    ["doit(Sum(P('k'), [k, 1, n]))", () => doit(Sum(Pplain('k'), [k, 1, n])), "n**2/2 + n/2"],
    ["doit(Product(P('k'), [k, 1, 4]))", () => doit(Product(Pplain('k'), [k, 1, 4])), "24"],
    ["product(P('k'), [k, 1, oo])", () => product(Pplain('k'), [k, 1, oo]), "Product(k, (k, 1, oo))"],
    ["product(P('1-1/k**2'), [k, 2, oo])", () => product(Pplain('1-1/k**2'), [k, 2, oo]), "Product(1 - 1/k**2, (k, 2, oo))"],
    ["isConvergent(conc(Sum(P('1/k**2'), [k, P('-oo'), -1])))", () => isConvergent(concExpr(Sum(Pplain('1/k**2'), [k, Pplain('-oo'), -1]))), "true"],
    ["isConvergent(conc(Sum(P('1/(k**2+1)'), [k, P('-oo'), oo])))", () => isConvergent(concExpr(Sum(Pplain('1/(k**2+1)'), [k, Pplain('-oo'), oo]))), "true"],
    ["isConvergent(conc(Sum(P('1/(k**2+1)'), [k, 1, P('-oo')])))", () => isConvergent(concExpr(Sum(Pplain('1/(k**2+1)'), [k, 1, Pplain('-oo')]))), "true"],
    ["isConvergent(conc(Sum(P('k/(k**2+1)'), [k, P('-oo'), oo])))", () => isConvergent(concExpr(Sum(Pplain('k/(k**2+1)'), [k, Pplain('-oo'), oo]))), "false"],
    ["isConvergent(conc(Sum(P('2**k'), [k, P('-oo'), 0])))", () => isConvergent(concExpr(Sum(Pplain('2**k'), [k, Pplain('-oo'), 0]))), "true"],
    ["isConvergent(conc(Product(P('exp(1/k**2)'), [k, 1, oo])))", () => isConvergent(concExpr(Product(Pplain('exp(1/k**2)'), [k, 1, oo]))), "true"],
    ["summation(P('sin(k)'), [k, P('n+5'), n])", () => summation(Pplain('sin(k)'), [k, Pplain('n+5'), n]), "-sin(n + 1) - sin(n + 2) - sin(n + 3) - sin(n + 4)"],
    ["product(P('sin(k)'), [k, P('n+5'), n])", () => product(Pplain('sin(k)'), [k, Pplain('n+5'), n]), "1/(sin(n + 1)*sin(n + 2)*sin(n + 3)*sin(n + 4))"],
    ["summation(P('(-2)**k'), [k, 0, oo])", () => summation(Pplain('(-2)**k'), [k, 0, oo]), "Sum((-2)**k, (k, 0, oo))"],
    ["summation(P('(-1)**k*k/(k**2+1)'), [k, 0, oo])", () => summation(Pplain('(-1)**k*k/(k**2+1)'), [k, 0, oo]), "Sum((-1)**k*k/(k**2 + 1), (k, 0, oo))"],
    ["summation(P('k/(k**5-5*k**3+4*k)'), [k, 3, oo])", () => summation(Pplain('k/(k**5-5*k**3+4*k)'), [k, 3, oo]), "5/144"],
    ["summation(P('k/(k**5-5*k**3+4*k)'), [k, 4, oo])", () => summation(Pplain('k/(k**5-5*k**3+4*k)'), [k, 4, oo]), "7/720"],
    ["summation(P('(-1)**k*k/(k**5-5*k**3+4*k)'), [k, 3, oo])", () => summation(Pplain('(-1)**k*k/(k**5-5*k**3+4*k)'), [k, 3, oo]), "-1/48"],
    ["summation(P('(-1)**k/(k**2+2*k+2)'), [k, P('-oo'), oo])", () => summation(Pplain('(-1)**k/(k**2+2*k+2)'), [k, Pplain('-oo'), oo]), "-pi*(I/(2*sin(pi*(-1 - I))) - I/(2*sin(pi*(-1 + I))))"],
    ["summation(P('(-1)**k/(k**2+2*k+2)'), [k, 3, oo])", () => summation(Pplain('(-1)**k/(k**2+2*k+2)'), [k, 3, oo]), "-pi/(2*sinh(pi)) + 1/10"],
    ["summation(P('1/(k**2+k+1)**2'), [k, 0, oo])", () => summation(Pplain('1/(k**2+k+1)**2'), [k, 0, oo]), "Sum((k**2 + k + 1)**(-2), (k, 0, oo))"],
    ["summation(P('1/(k**4+2*k**3+k**2+1)'), [k, 0, oo])", () => summation(Pplain('1/(k**4+2*k**3+k**2+1)'), [k, 0, oo]), "Sum(1/(k**4 + 2*k**3 + k**2 + 1), (k, 0, oo))"],
    ["summation(P('1/(k**3+3*k**2+3*k+2)'), [k, 0, oo])", () => summation(Pplain('1/(k**3+3*k**2+3*k+2)'), [k, 0, oo]), "Sum(1/(k**3 + 3*k**2 + 3*k + 2), (k, 0, oo))"],
    ["summation(P('1/(k**2+1)'), [k, P('1/2'), oo])", () => summation(Pplain('1/(k**2+1)'), [k, Pplain('1/2'), oo]), "Sum(1/(k**2 + 1), (k, 1/2, oo))"],
    ["product(P('k**3+k+1'), [k, 1, n])", () => product(Pplain('k**3+k+1'), [k, 1, n]), "RisingFactorial(1 + (-1/2 - sqrt(3)*I/2)*(27/2 + 3*sqrt(93)/2)**(1/3)/3 - 1/((-1/2 - sqrt(3)*I/2)*(27/2 + 3*sqrt(93)/2)**(1/3)), n)*RisingFactorial(1 - 1/((-1/2 + sqrt(3)*I/2)*(27/2 + 3*sqrt(93)/2)**(1/3)) + (-1/2 + sqrt(3)*I/2)*(27/2 + 3*sqrt(93)/2)**(1/3)/3, n)*RisingFactorial(-1/(27/2 + 3*sqrt(93)/2)**(1/3) + 1 + (27/2 + 3*sqrt(93)/2)**(1/3)/3, n)"],
    ["product(P('k*(k**5+k+1)'), [k, 1, n])", () => product(Pplain('k*(k**5+k+1)'), [k, 1, n]), "RisingFactorial(3/2 - sqrt(3)*I/2, n)*RisingFactorial(3/2 + sqrt(3)*I/2, n)*RisingFactorial(2/3 + (-1/2 - sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)/3 + 1/(3*(-1/2 - sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)), n)*RisingFactorial(2/3 + 1/(3*(-1/2 + sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)) + (-1/2 + sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)/3, n)*RisingFactorial(1/(3*(3*sqrt(69)/2 + 25/2)**(1/3)) + 2/3 + (3*sqrt(69)/2 + 25/2)**(1/3)/3, n)*factorial(n)"],
    ["product(P('k**x'), [k, 1, n])", () => product(Pplain('k**x'), [k, 1, n]), "factorial(n)**x"],
    ["product(P('(k**5+k+1)**2'), [k, 1, n])", () => product(Pplain('(k**5+k+1)**2'), [k, 1, n]), "RisingFactorial(3/2 - sqrt(3)*I/2, n)**2*RisingFactorial(3/2 + sqrt(3)*I/2, n)**2*RisingFactorial(2/3 + (-1/2 - sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)/3 + 1/(3*(-1/2 - sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)), n)**2*RisingFactorial(2/3 + 1/(3*(-1/2 + sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)) + (-1/2 + sqrt(3)*I/2)*(3*sqrt(69)/2 + 25/2)**(1/3)/3, n)**2*RisingFactorial(1/(3*(3*sqrt(69)/2 + 25/2)**(1/3)) + 2/3 + (3*sqrt(69)/2 + 25/2)**(1/3)/3, n)**2"],
    ["isConvergent(conc(Sum(P('1/k**2'), [k, 1, n])))", () => isConvergent(concExpr(Sum(Pplain('1/k**2'), [k, 1, n]))), "true"],
    ["isConvergent(conc(Sum(P('1/k**2'), [k, n, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/k**2'), [k, n, oo]))), "true"],
    ["isConvergent(conc(Sum(P('exp(-k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('exp(-k)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('(3/2)**k/k**4'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('(3/2)**k/k**4'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('(-1)**k*log(k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('(-1)**k*log(k)'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('(-1)**k*(1+1/k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('(-1)**k*(1+1/k)'), [k, 1, oo]))), "false"],
    ["isConvergent(conc(Sum(P('1/(k**2+1)'), [k, P('-oo'), 5])))", () => isConvergent(concExpr(Sum(Pplain('1/(k**2+1)'), [k, Pplain('-oo'), 5]))), "true"],
    ["isConvergent(conc(Sum(P('2**k'), [k, P('-oo'), oo])))", () => isConvergent(concExpr(Sum(Pplain('2**k'), [k, Pplain('-oo'), oo]))), "false"],
    ["eulerMaclaurin(conc(Sum(P('k**3'), [k, 1, n])), 0, 3)", () => eulerMaclaurin(concExpr(Sum(Pplain('k**3'), [k, 1, n])), 0, 3), "[n**4/4 + n**3/2 + n**2/4, 0]"],
    ["summation(P('(-1)**k*k/(k**5-5*k**3+4*k)'), [k, 5, oo])", () => summation(Pplain('(-1)**k*k/(k**5-5*k**3+4*k)'), [k, 5, oo]), "-1/720"],
    ["summation(P('1/(k*(k**2+1))'), [k, 1, oo])", () => summation(Pplain('1/(k*(k**2+1))'), [k, 1, oo]), "Sum(1/(k*(k**2 + 1)), (k, 1, oo))"],
    ["summation(P('2**k'), [k, P('-oo'), 0])", () => summation(Pplain('2**k'), [k, Pplain('-oo'), 0]), "2"],
    ["summation(P('x**k'), [k, P('-oo'), oo])", () => summation(Pplain('x**k'), [k, Pplain('-oo'), oo]), "Sum(x**k, (k, -oo, oo))"],
    ["summation(P('1/(k**2+1)**2'), [k, P('-oo'), oo])", () => summation(Pplain('1/(k**2+1)**2'), [k, Pplain('-oo'), oo]), "-pi*(-1/(2*tanh(pi)) - pi*(1 - tanh(pi)**2)/(2*tanh(pi)**2))"],
    ["summation(P('1/(k**4-1)'), [k, P('-oo'), oo])", () => summation(Pplain('1/(k**4-1)'), [k, Pplain('-oo'), oo]), "Sum(1/(k**4 - 1), (k, -oo, oo))"],
    ["product(P('k*sin(k)'), [k, 1, 3])", () => product(Pplain('k*sin(k)'), [k, 1, 3]), "6*sin(1)*sin(2)*sin(3)"],
    ["product(P('x**k'), [k, 1, n])", () => product(Pplain('x**k'), [k, 1, n]), "x**(n**2/2 + n/2)"],
    ["product(P('(k*x)**k'), [k, 1, n])", () => product(Pplain('(k*x)**k'), [k, 1, n]), "Product((k*x)**k, (k, 1, n))"],
    ["product(P('sin(k)**k'), [k, 1, n])", () => product(Pplain('sin(k)**k'), [k, 1, n]), "Product(sin(k)**k, (k, 1, n))"],
    ["product(P('1/(k**2+1)'), [k, 1, n])", () => product(Pplain('1/(k**2+1)'), [k, 1, n]), "1/(RisingFactorial(1 - I, n)*RisingFactorial(1 + I, n))"],
    ["product(P('2**k'), [k, a, n])", () => product(Pplain('2**k'), [k, a, n]), "2**(-a**2/2 + a/2 + n**2/2 + n/2)"],
    ["product(P('0'), [k, 1, n])", () => product(Pplain('0'), [k, 1, n]), "0**n"],
    ["summation(P('2**k*3**k'), [k, 1, n])", () => summation(Pplain('2**k*3**k'), [k, 1, n]), "6**(n + 1)/5 - 6/5"],
    ["summation(P('2**(k**2)'), [k, 1, n])", () => summation(Pplain('2**(k**2)'), [k, 1, n]), "Sum(2**(k**2), (k, 1, n))"],
    ["summation(P('x**k*factorial(k)'), [k, 0, oo])", () => summation(Pplain('x**k*factorial(k)'), [k, 0, oo]), "Sum(x**k*factorial(k), (k, 0, oo))"],
    ["summation(P('1/(k**2+1)'), [k, 0, n])", () => summation(Pplain('1/(k**2+1)'), [k, 0, n]), "Sum(1/(k**2 + 1), (k, 0, n))"],
    ["summation(P('1/(k**2+1)'), [k, 1, oo], [x, 0, 1])", () => summation(Pplain('1/(k**2+1)'), [k, 1, oo], [x, 0, 1]), "-1 + pi/tanh(pi)"],
    ["isConvergent(conc(Sum(P('1/(k**2+1)'), [k, 1, oo], [x, 1, 2])))", () => isConvergent(concExpr(Sum(Pplain('1/(k**2+1)'), [k, 1, oo], [x, 1, 2]))), "true"],
    ["isConvergent(conc(Sum(P('1/(k**2+I*k)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('1/(k**2+I*k)'), [k, 1, oo]))), "true"],
    ["isConvergent(conc(Sum(P('(-1)**k/k**(1/3)'), [k, 1, oo])))", () => isConvergent(concExpr(Sum(Pplain('(-1)**k/k**(1/3)'), [k, 1, oo]))), "true"],
  ];
  it.each(cases)('%s', (_name, run, want) => {
    expect(showStr(run())).toBe(want);
  });
});

// Values SymPy prints in another (equal) closed form: compared numerically with N() of SymPy's result.
describe('summations: values equal SymPy 1.14 numerically', () => {
  const near = (e: Expr, want: number) => {
    const v = e.toComplex();
    expect(v.re).toBeCloseTo(want, 12);
    expect(Math.abs(v.im)).toBeLessThan(1e-12);
  };
  it('residue sums with complex poles', () => {
    near(summation(Pplain('1/(k**4+4)'), [k, Pplain('-oo'), oo]), 0.788337023734291);
    near(summation(Pplain('1/(k**4+1)'), [k, 0, oo]), 1.57847757966714);
    near(summation(Pplain('1/((k**2+1)*(k**2+4))'), [k, 0, oo]), 0.388756802049155);
    near(summation(Pplain('1/(k**4+1)'), [k, 3, oo]), 0.0196540502553721);
  });
  it('a product whose exponent SymPy factors', () => {
    // SymPy: 2**(n*(n + 1)/2)
    const e = product(Pplain('2**k'), [k, 1, n]);
    expect(subs(e, [[n, 5]]).toString()).toBe('32768');
  });
});

describe('summations: ranges ending at -oo', () => {
  it('follows the Karr convention', () => {
    // SymPy 1.14 gives summation(2**k, (k, 0, -3)) = -3/4 (Karr: -sum_{k=-2}^{-1}) but
    // summation(2**k, (k, 0, -oo)) = 1 = +sum_{k=-oo}^{-1}, contradicting its own convention;
    // the consistent value is -summation(2**k, (k, -oo, -1)) = -1.
    expect(summation(Pplain('2**k'), [k, 0, -3]).toString()).toBe('-3/4');
    expect(summation(Pplain('2**k'), [k, 0, Pplain('-oo')]).toString()).toBe('-1');
  });
  it('mirrors a sum from -oo', () => {
    // as SymPy: no summation by residues for a sum from -oo to a finite b
    expect(summation(Pplain('1/(k**2+1)'), [k, Pplain('-oo'), 0]).toString()).toBe('Sum(1/(k**2 + 1), (k, -oo, 0))');
    expect(summation(Pplain('2**k'), [k, Pplain('-oo'), 0]).toString()).toBe('2');
    expect(summation(Pplain('1/k**2'), [k, Pplain('-oo'), -1]).toString()).toBe('pi**2/6');
  });
});

describe('summations: convergence where SymPy 1.14 raises', () => {
  it('decides series SymPy cannot handle', { timeout: 120_000 }, () => {
    // |f| ~ 1/k**2 (SymPy 1.14 gives True)
    expect(String(isConvergent(concExpr(Sum(Pplain('1/(k**2-I)'), [k, 1, oo]))))).toBe('true');
    expect(String(isConvergent(concExpr(Sum(Pplain('1/(k**2+I*k)'), [k, 1, oo]))))).toBe('true');
    // SymPy raises ValueError (base must be 2 or more, an internal failure); absolutely convergent (|f| <= 1/k**2)
    expect(String(isConvergent(concExpr(Sum(Pplain('(-1)**k*sin(k)/k**2'), [k, 1, oo]))))).toBe('true');
    // SymPy raises ValueError; alternating with sin(1/k) decreasing to 0
    expect(String(isConvergent(concExpr(Sum(Pplain('(-1)**k*sin(1/k)'), [k, 1, oo]))))).toBe('true');
    // SymPy raises NotImplementedError: the answer depends on x
    expect(() => isConvergent(concExpr(Sum(Pplain('x**k'), [k, 1, oo])))).toThrow('convergence checking for more than one symbol containing series is not handled');
  });
});

describe('summations: convergence tests reached late', () => {
  it('falls back to undecided where SymPy raises NotImplementedError', () => {
    expect(String(isConvergent(concExpr(Product(Pplain('f(k)'), [k, 1, oo]))))).toBe('unknown');
    expect(String(isConvergent(concExpr(Sum(Pplain('f(k)'), [k, Pplain('-oo'), oo]))))).toBe('unknown');
    expect(String(isConvergent(concExpr(Sum(Pplain('1/(k*(log(k)**2 + 1))'), [k, 1, oo]))))).toBe('unknown');
    // a sum with an undecided term is undecided
    expect(String(isConvergent(concExpr(Sum(Pplain('1/(k*(log(k)**2 + 1)) + 1/k**2'), [k, 1, oo]))))).toBe('unknown');
  });
  it('does not take an O(1/log(k)) bound for divergence', () => {
    // SymPy 1.14 gives False, but sin(k)/log(k) converges by the Dirichlet test
    expect(String(isConvergent(concExpr(Sum(Pplain('sin(k)/log(k)'), [k, 2, oo]))))).toBe('unknown');
  }, 120_000);
  it('applies the integral test', () => {
    // SymPy 1.14 raises NotImplementedError; the integral from 1 to oo is 2
    expect(String(isConvergent(concExpr(Sum(Pplain('exp(-sqrt(log(k)))/k'), [k, 1, oo]))))).toBe('true');
    expect(String(isConvergent(concExpr(Sum(Pplain('-exp(-sqrt(log(k)))/k'), [k, 1, oo]))))).toBe('true');
  });
});

describe('summations: errors', () => {
  it('eulerMaclaurin needs a single limit (SymPy raises ValueError)', () => {
    expect(() => eulerMaclaurin(concExpr(Sum(Pplain('k'), [k, 1, n], [n, 1, 3])))).toThrow(RangeError);
  });
});

describe('results equal SymPy 1.14', () => {
  const cases: [string, () => unknown, string][] = [
    ["sj.summation(P('g(2)**k'), [k, 0, sj.oo])", () => sj.summation(P('g(2)**k'), [k, 0, sj.oo]), "Piecewise((1/(1 - g(2)), Abs(g(2)) < 1), (Sum(g(2)**k, (k, 0, oo)), True))"],
    ["conv(sj.Sum(P('log(k)/k**2'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('log(k)/k**2'), [k, 1, sj.oo])), "true"],
    ["conv(sj.Sum(P('(-1)**k/k'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('(-1)**k/k'), [k, 1, sj.oo])), "true"],
  ];
  it.each(cases)('%s', (_label, f, expected) => {
    expect(run(f)).toBe(expected);
  });
});

describe('results that differ from SymPy 1.14', () => {
  // [call, symjs result, SymPy 1.14 result]
  const cases: [string, () => unknown, string, string][] = [
    // poles at k = 0 and 1 inside the range (SymPy: zoo)
    ["sj.summation(P('k/(k**3 - k)'), [k, 0, sj.oo])", () => sj.summation(P('k/(k**3 - k)'), [k, 0, sj.oo]), "Sum(k/(k**3 - k), (k, 0, oo))", "zoo"],
    // SymPy raises ValueError; the terms oscillate without a limit
    ["conv(sj.Sum(P('(-1)**k*sin(k)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('(-1)**k*sin(k)'), [k, 1, sj.oo])), "false", "ERR ValueError"],
  ];
  it.each(cases)('%s', (_label, f, expected) => {
    expect(run(f)).toBe(expected);
  });
});

describe('results equal SymPy 1.14', () => {
  const cases: [string, () => unknown, string][] = [
    ["sj.summation(P('sin(k)'), [k, 200, 1]).toString().length", () => sj.summation(P('sin(k)'), [k, 200, 1]).toString().length, "2070"],
    ["sj.summation(P('sin(k)'), [k, 1, 150]).toString().length", () => sj.summation(P('sin(k)'), [k, 1, 150]).toString().length, "1539"],
    ["sj.summation(P('k**2'), [k, 1, 500])", () => sj.summation(P('k**2'), [k, 1, 500]), "41791750"],
    ["sj.summation(P('1/k'), [k, 1, 120])", () => sj.summation(P('1/k'), [k, 1, 120]), "18661952910524692834612799443020757786224277983797/3475956553913558034594585593659201286533187398464"],
    ["sj.summation(P('sin(k)'), [k, 0, moo])", () => sj.summation(P('sin(k)'), [k, 0, moo]), "Sum(sin(k), (k, 0, -oo))"],
    ["sj.summation(P('1/k**2'), [k, moo, -1])", () => sj.summation(P('1/k**2'), [k, moo, -1]), "pi**2/6"],
    ["sj.summation(P('1/(k**2+1)'), [k, moo, sj.oo])", () => sj.summation(P('1/(k**2+1)'), [k, moo, sj.oo]), "pi/tanh(pi)"],
    ["sj.summation(P('(-1)**k/(k**2+1)'), [k, moo, sj.oo])", () => sj.summation(P('(-1)**k/(k**2+1)'), [k, moo, sj.oo]), "pi/sinh(pi)"],
    ["sj.summation(P('1/((k+1/2)**2+1)'), [k, 0, sj.oo])", () => sj.summation(P('1/((k+1/2)**2+1)'), [k, 0, sj.oo]), "Sum(1/((k + 1/2)**2 + 1), (k, 0, oo))"],
    ["sj.summation(P('1/(k**2+2*k+2)'), [k, x, sj.oo])", () => sj.summation(P('1/(k**2+2*k+2)'), [k, x, sj.oo]), "Sum(1/(k**2 + 2*k + 2), (k, x, oo))"],
    ["sj.summation(P('(-1)**k/(k**2+2*k+2)'), [k, 0, sj.oo])", () => sj.summation(P('(-1)**k/(k**2+2*k+2)'), [k, 0, sj.oo]), "-pi/(2*sinh(pi)) + 1/2"],
    ["sj.summation(P('k/(k**4+1)'), [k, 0, sj.oo])", () => sj.summation(P('k/(k**4+1)'), [k, 0, sj.oo]), "Sum(k/(k**4 + 1), (k, 0, oo))"],
    ["sj.summation(P('x**k'), [k, 0, sj.oo])", () => sj.summation(P('x**k'), [k, 0, sj.oo]), "Piecewise((1/(1 - x), Abs(x) < 1), (Sum(x**k, (k, 0, oo)), True))"],
    ["sj.summation(P('2**k'), [k, 0, sj.oo])", () => sj.summation(P('2**k'), [k, 0, sj.oo]), "oo"],
    ["sj.summation(P('(-2)**k'), [k, 0, sj.oo])", () => sj.summation(P('(-2)**k'), [k, 0, sj.oo]), "Sum((-2)**k, (k, 0, oo))"],
    ["sj.summation(P('-2**k'), [k, 0, sj.oo])", () => sj.summation(P('-2**k'), [k, 0, sj.oo]), "-oo"],
    ["sj.summation(P('(1/2)**k'), [k, 0, sj.oo])", () => sj.summation(P('(1/2)**k'), [k, 0, sj.oo]), "2"],
    ["sj.summation(P('I**k'), [k, 0, sj.oo])", () => sj.summation(P('I**k'), [k, 0, sj.oo]), "Sum(I**k, (k, 0, oo))"],
    ["sj.summation(P('0*2**k'), [k, 0, sj.oo])", () => sj.summation(P('0*2**k'), [k, 0, sj.oo]), "0"],
    ["sj.summation(P('x**k/factorial(k)'), [k, 0, sj.oo])", () => sj.summation(P('x**k/factorial(k)'), [k, 0, sj.oo]), "exp(x)"],
    ["sj.summation(P('2**k'), [k, 0, n])", () => sj.summation(P('2**k'), [k, 0, n]), "2**(n + 1) - 1"],
    ["sj.summation(P('x**k'), [k, 0, n])", () => sj.summation(P('x**k'), [k, 0, n]), "Piecewise((n + 1, Eq(x, 1)), ((1 - x**(n + 1))/(1 - x), True))"],
    ["sj.summation(P('3*2**(2*k+1)'), [k, 1, n])", () => sj.summation(P('3*2**(2*k+1)'), [k, 1, n]), "2*4**(n + 1) - 8"],
    ["sj.summation(P('x'), [k, moo, 3])", () => sj.summation(P('x'), [k, moo, 3]), "oo*x"],
    ["sj.summation(P('sin(k)'), [k, 0, n])", () => sj.summation(P('sin(k)'), [k, 0, n]), "Sum(sin(k), (k, 0, n))"],
    ["sj.product(P('sin(k)'), [k, 200, 1]).toString().length", () => sj.product(P('sin(k)'), [k, 200, 1]).toString().length, "1679"],
    ["sj.product(P('k'), [k, 1, 120])", () => sj.product(P('k'), [k, 1, 120]), "6689502913449127057588118054090372586752746333138029810295671352301633557244962989366874165271984981308157637893214090552534408589408121859898481114389650005964960521256960000000000000000000000000000"],
    ["sj.product(P('k**5-k-1'), [k, 1, n])", () => sj.product(P('k**5-k-1'), [k, 1, n]), "Product(k**5 - k - 1, (k, 1, n))"],
    ["sj.product(P('k*sin(k)'), [k, 1, n])", () => sj.product(P('k*sin(k)'), [k, 1, n]), "factorial(n)*Product(sin(k), (k, 1, n))"],
    ["sj.product(P('x*sin(k)'), [k, 1, n])", () => sj.product(P('x*sin(k)'), [k, 1, n]), "x**n*Product(sin(k), (k, 1, n))"],
    ["sj.product(P('sin(k)*cos(k)'), [k, 1, n])", () => sj.product(P('sin(k)*cos(k)'), [k, 1, n]), "Product(sin(k)*cos(k), (k, 1, n))"],
    ["sj.product(P('k**2'), [k, 1, n])", () => sj.product(P('k**2'), [k, 1, n]), "factorial(n)**2"],
    ["sj.product(P('(k+1)**(1/2)'), [k, 1, n])", () => sj.product(P('(k+1)**(1/2)'), [k, 1, n]), "sqrt(RisingFactorial(2, n))"],
    ["sj.product(P('sin(k)**2'), [k, 1, n])", () => sj.product(P('sin(k)**2'), [k, 1, n]), "Product(sin(k)**2, (k, 1, n))"],
    ["sj.product(P('k**k'), [k, 1, n])", () => sj.product(P('k**k'), [k, 1, n]), "Product(k**k, (k, 1, n))"],
    ["sj.product(P('x'), [k, 1, n])", () => sj.product(P('x'), [k, 1, n]), "x**n"],
    ["sj.product(P('1'), [k, 1, n])", () => sj.product(P('1'), [k, 1, n]), "1"],
    ["sj.reverseOrder(conc(sj.Sum(P('x*y'), [x, 1, 3], [y, 2, 4])), x, y)", () => sj.reverseOrder(conc(sj.Sum(P('x*y'), [x, 1, 3], [y, 2, 4])), x, y), "Sum(x*y, (x, 4, 0), (y, 5, 1))"],
    ["sj.reverseOrder(conc(sj.Product(P('x*y'), [x, 1, 3], [y, 2, 4])), 0, 1)", () => sj.reverseOrder(conc(sj.Product(P('x*y'), [x, 1, 3], [y, 2, 4])), 0, 1), "Product(x*y, (x, 4, 0), (y, 5, 1))"],
    ["sj.reverseOrder(conc(sj.Product(P('x'), [x, 1, 3])), 0)", () => sj.reverseOrder(conc(sj.Product(P('x'), [x, 1, 3])), 0), "Product(1/x, (x, 4, 0))"],
    ["conv(sj.Sum(P('I*sin(1/k)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('I*sin(1/k)'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('(-1)**k'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('(-1)**k'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('(-1)**k*k'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('(-1)**k*k'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('1/k**2'), [k, sj.oo, 5]))", () => conv(sj.Sum(P('1/k**2'), [k, sj.oo, 5])), "true"],
    ["conv(sj.Sum(P('1/k'), [k, sj.oo, 5]))", () => conv(sj.Sum(P('1/k'), [k, sj.oo, 5])), "false"],
    ["conv(sj.Product(P('1+1/k'), [k, 1, sj.oo]))", () => conv(sj.Product(P('1+1/k'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Product(P('1+1/k**2'), [k, 1, sj.oo]))", () => conv(sj.Product(P('1+1/k**2'), [k, 1, sj.oo])), "true"],
    ["conv(sj.Product(P('2'), [k, 1, sj.oo]))", () => conv(sj.Product(P('2'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('1/k**2'), [k, moo, sj.oo]))", () => conv(sj.Sum(P('1/k**2'), [k, moo, sj.oo])), "true"],
    ["conv(sj.Sum(P('1/k**2'), [k, moo, -3]))", () => conv(sj.Sum(P('1/k**2'), [k, moo, -3])), "true"],
    ["conv(sj.Sum(P('1/k'), [k, 3, moo]))", () => conv(sj.Sum(P('1/k'), [k, 3, moo])), "false"],
    ["conv(sj.Sum(P('factorial(k)/k**k'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('factorial(k)/k**k'), [k, 1, sj.oo])), "true"],
    ["conv(sj.Sum(P('3**k*factorial(k)/k**k'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('3**k*factorial(k)/k**k'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('2**k/factorial(k)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('2**k/factorial(k)'), [k, 1, sj.oo])), "true"],
    ["conv(sj.Sum(P('k**k/factorial(k)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('k**k/factorial(k)'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('(-1)**k/log(k)'), [k, 2, sj.oo]))", () => conv(sj.Sum(P('(-1)**k/log(k)'), [k, 2, sj.oo])), "true"],
    ["conv(sj.Sum(P('(-1)**k/sqrt(k)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('(-1)**k/sqrt(k)'), [k, 1, sj.oo])), "true"],
    ["conv(sj.Sum(P('1/(k*log(k))'), [k, 2, sj.oo]))", () => conv(sj.Sum(P('1/(k*log(k))'), [k, 2, sj.oo])), "false"],
    ["conv(sj.Sum(P('1/(k*log(k)**2)'), [k, 2, sj.oo]))", () => conv(sj.Sum(P('1/(k*log(k)**2)'), [k, 2, sj.oo])), "true"],
    ["conv(sj.Sum(P('exp(-k)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('exp(-k)'), [k, 1, sj.oo])), "true"],
    ["conv(sj.Sum(P('sin(1/k)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('sin(1/k)'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('sin(1/k)**2'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('sin(1/k)**2'), [k, 1, sj.oo])), "true"],
    ["conv(sj.Sum(P('k**(-3/2)'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('k**(-3/2)'), [k, 1, sj.oo])), "true"],
    ["aconv(sj.Sum(P('(-1)**k/k'), [k, 1, sj.oo]))", () => aconv(sj.Sum(P('(-1)**k/k'), [k, 1, sj.oo])), "false"],
    ["aconv(sj.Sum(P('(-1)**k/k**2'), [k, 1, sj.oo]))", () => aconv(sj.Sum(P('(-1)**k/k**2'), [k, 1, sj.oo])), "true"],
    ["sj.eulerMaclaurin(conc(sj.Sum(P('k'), [k, 3, 1])), 0, 0)", () => sj.eulerMaclaurin(conc(sj.Sum(P('k'), [k, 3, 1])), 0, 0), "[-2, 0]"],
    ["sj.eulerMaclaurin(conc(sj.Sum(P('k'), [k, 2, 1])), 0, 0)", () => sj.eulerMaclaurin(conc(sj.Sum(P('k'), [k, 2, 1])), 0, 0), "[0, 0]"],
    ["sj.eulerMaclaurin(conc(sj.Sum(P('k**2'), [k, 1, 5])), 10, 0)", () => sj.eulerMaclaurin(conc(sj.Sum(P('k**2'), [k, 1, 5])), 10, 0), "[55, 0]"],
    ["sj.eulerMaclaurin(conc(sj.Sum(P('k**2'), [k, a, b])), 2, 1)", () => sj.eulerMaclaurin(conc(sj.Sum(P('k**2'), [k, a, b])), 2, 1), "[a**2 - a/6 + b**3/3 + b**2/2 + b/6 + (a + 1)**2 - (a + 2)**3/3 + (a + 2)**2/2 - 1/3, 0]"],
    ["sj.eulerMaclaurin(conc(sj.Sum(P('1/k**2'), [k, 1, sj.oo])), 2, 2)", () => sj.eulerMaclaurin(conc(sj.Sum(P('1/k**2'), [k, 1, sj.oo])), 2, 2), "[23983/14580, 1/91854]"],
    ["sj.summation(P('1/k**2'), [k, 1, sj.oo])", () => sj.summation(P('1/k**2'), [k, 1, sj.oo]), "pi**2/6"],
    ["sj.summation(P('1/k**3'), [k, 2, sj.oo])", () => sj.summation(P('1/k**3'), [k, 2, sj.oo]), "-1 + zeta(3)"],
    ["sj.summation(P('1/k'), [k, 1, n])", () => sj.summation(P('1/k'), [k, 1, n]), "harmonic(n)"],
    ["sj.summation(P('x/k**2'), [k, 3, n])", () => sj.summation(P('x/k**2'), [k, 3, n]), "x*(harmonic(n, 2) - 5/4)"],
    ["sj.summation(P('1/k'), [k, 1, sj.oo])", () => sj.summation(P('1/k'), [k, 1, sj.oo]), "oo"],
    ["sj.summation(P('1/k**2'), [k, 0, n])", () => sj.summation(P('1/k**2'), [k, 0, n]), "Sum(k**(-2), (k, 0, n))"],
    // the hypergeometric series 2F1(1, 1; 3; 1)/3 (SymPy eval_sum_hyper)
    ["sj.summation(P('1/(k**2-1)'), [k, 2, sj.oo])", () => sj.summation(P('1/(k**2-1)'), [k, 2, sj.oo]), '3/4'],
    // SymPy's product() applies powsimp to the result
    ["sj.product(P('x*k*2**k'), [k, 1, n])", () => sj.product(P('x*k*2**k'), [k, 1, n]), "2**(n*(n + 1)/2)*x**n*factorial(n)"],
    ["sj.product(P('2**k'), [k, 1, n])", () => sj.product(P('2**k'), [k, 1, n]), "2**(n*(n + 1)/2)"],
    // the terms tend to AccumBounds(-1, 1), not to 0 (or 1)
    ["conv(sj.Product(P('sin(k)'), [k, 1, sj.oo]))", () => conv(sj.Product(P('sin(k)'), [k, 1, sj.oo])), "false"],
    ["conv(sj.Sum(P('sin(k)'), [k, moo, sj.oo]))", () => conv(sj.Sum(P('sin(k)'), [k, moo, sj.oo])), "false"],
    ["sj.summation(P('1/(k*(k + 1))'), [k, 1, n])", () => sj.summation(P('1/(k*(k + 1))'), [k, 1, n]), "1 - 1/(n + 1)"],
    ["sj.summation(P('1/(k*(k + 2))'), [k, 1, n])", () => sj.summation(P('1/(k*(k + 2))'), [k, 1, n]), "3/4 - 1/(2*(n + 2)) - 1/(2*(n + 1))"],
    ["sj.summation(P('k*2**k'), [k, 0, n])", () => sj.summation(P('k*2**k'), [k, 0, n]), "2*(2**n*n - 2**n + 1)"],
    ["sj.summation(P('log(k + 1) - log(k)'), [k, 1, n])", () => sj.summation(P('log(k + 1) - log(k)'), [k, 1, n]), "log(n + 1)"],
    ["sj.summation(P('cos(k + 1) - cos(k)'), [k, 1, n])", () => sj.summation(P('cos(k + 1) - cos(k)'), [k, 1, n]), "cos(n + 1) - cos(1)"],
    ["sj.summation(P('cos(k) - cos(k + 1)'), [k, 1, n])", () => sj.summation(P('cos(k) - cos(k + 1)'), [k, 1, n]), "-cos(n + 1) + cos(1)"],
    ["sj.Product(P('2**k'), [k, 1, n]).doit()", () => sj.doit(sj.Product(P('2**k'), [k, 1, n])), "2**(n**2/2 + n/2)"],
  ];
  it.each(cases)('%s', (_label, f, expected) => {
    expect(run(f)).toBe(expected);
  });
});

describe('results that differ from SymPy 1.14', () => {
  // [call, symjs result, SymPy 1.14 result]
  const cases: [string, () => unknown, string, string][] = [
    ["sj.summation(P('1/(k**2+1)**2'), [k, 0, sj.oo])", () => sj.summation(P('1/(k**2+1)**2'), [k, 0, sj.oo]), "1/2 - pi*(-1/(2*tanh(pi)) - pi*(1 - tanh(pi)**2)/(2*tanh(pi)**2))/2", "1/2 - pi*(-1/(2*tanh(pi)) - I*(-I*pi/tanh(pi) + I*pi*tanh(pi))/(4*tanh(pi)) + I*(-I*pi*tanh(pi) + I*pi/tanh(pi))/(4*tanh(pi)))/2"],
    // integer poles that are not consecutive (SymPy's value divides by 105 - 105*exp_polar(0) = 0)
    ["sj.summation(P('1/((k**2-1)*(k**2-9))'), [k, 5, sj.oo])", () => sj.summation(P('1/((k**2-1)*(k**2-9))'), [k, 5, sj.oo]), "Sum(1/((k**2 - 9)*(k**2 - 1)), (k, 5, oo))", "(90 - 118*exp_polar(0))/(288*(105 - 105*exp_polar(0))) + 7*(5*exp_polar(0) + 15)/(1440*(105 - 105*exp_polar(0)))"],
    // a pole inside the range (the term at k = 1 is zoo)
    ["sj.summation(P('1/(k**2-1)'), [k, 0, sj.oo])", () => sj.summation(P('1/(k**2-1)'), [k, 0, sj.oo]), "Sum(1/(k**2 - 1), (k, 0, oo))", "zoo"],
    // the term at k = 0 is zoo
    ["sj.summation(P('1/k**2'), [k, moo, sj.oo])", () => sj.summation(P('1/k**2'), [k, moo, sj.oo]), "Sum(k**(-2), (k, -oo, oo))", "zoo"],
    // no summation by residues from -oo (as SymPy)
    ["sj.summation(P('1/(k**2+1)'), [k, moo, 3])", () => sj.summation(P('1/(k**2+1)'), [k, moo, 3]), "Sum(1/(k**2 + 1), (k, -oo, 3))", "Sum(1/(k**2 + 1), (k, -oo, 3))"],
    // arithmetic-geometric sums are not implemented
    // comparison with |sin(k)| <= 1 is not implemented
    ["conv(sj.Sum(P('sin(k)/k**3'), [k, moo, sj.oo]))", () => conv(sj.Sum(P('sin(k)/k**3'), [k, moo, sj.oo])), "true", "true"],
    // SymPy raises ValueError
    ["conv(sj.Sum(P('1/k**2'), [k, 1, P('zoo')]))", () => conv(sj.Sum(P('1/k**2'), [k, 1, P('zoo')])), "ERR RangeError: Non-real intervals are not supported", "ERR ValueError"],
    // SymPy raises NotImplementedError
    ["conv(sj.Sum(P('x**k'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('x**k'), [k, 1, sj.oo])), "ERR NotImplementedError: convergence checking for more than one symbol containing series is not handled", "ERR NotImplementedError"],
    // SymPy gives True for a nan limit, which is not a range of integers
    ["conv(sj.Sum(P('1/k**2'), [k, 1, P('nan')]))", () => conv(sj.Sum(P('1/k**2'), [k, 1, P('nan')])), "unknown", "True"],
    // the series converges (Dirichlet's test), SymPy's False is wrong
    ["conv(sj.Sum(P('sin(k)/k'), [k, 1, sj.oo]))", () => conv(sj.Sum(P('sin(k)/k'), [k, 1, sj.oo])), "true", "false"],
  ];
  it.each(cases)('%s', { timeout: 120_000 }, (_label, f, expected) => {
    expect(run(f)).toBe(expected);
  });
});

describe('summations: telescoping sums and convergence tests (SymPy 1.14)', () => {
  const [k, n] = sj.symbols('k n');
  it('sums two terms that cancel after a shift', () => {
    expect(String(sj.summation(sj.parse('sin(k) - sin(k + 2)'), [k, 1, n]))).toBe('-sin(n + 1) - sin(n + 2) + sin(1) + sin(2)');
    expect(String(sj.summation(sj.parse('1/(k**2 - 1)'), [k, 2, n]))).toBe('3/4 - 1/(2*(n + 1)) - 1/(2*n)');
    // no shift makes the terms cancel
    expect(String(sj.summation(sj.parse('sin(k) + cos(k)'), [k, 1, n]))).toBe('Sum(sin(k) + cos(k), (k, 1, n))');
  });
  it('writes the exponent of a product as SymPy does', () => {
    const [a] = sj.symbols('a');
    expect(String(sj.product(sj.parse('2**k'), [k, a, n]))).toBe('2**(-a**2/2 + a/2 + n**2/2 + n/2)');
    expect(String(sj.product(sj.parse('2**y'), [k, 1, n]))).toBe('(2**y)**n');
    expect(String(sj.product(sj.parse('sqrt(2)'), [k, 1, n]))).toBe('2**(n/2)');
  });
  it('uses the ratio test when the terms have no limit', () => {
    const conv = (s: string) => {
      const sum = sj.Sum(sj.parse(s), [k, 1, sj.oo]);
      expect(sum).toBeInstanceOf(Concrete);
      return String(sj.isConvergent(sum as Concrete));
    };
    expect(conv('(-1)**k*binomial(2*k, k)/3**k')).toBe('false');
    expect(conv('(-1)**k*factorial(k)/2**k')).toBe('false');
    // SymPy raises NotImplementedError; the alternating part and 1/k**2 both converge
    expect(conv('(-1)**k/k + 1/k**2')).toBe('true');
    // terms whose limits are not found: the ratio tends to 8 and to oo
    expect(conv('2**k*catalan(k)')).toBe('false');
    expect(conv('rf(2, k)/2**k')).toBe('false');
    // a limit of the terms that raises ValueError raises, like in SymPy (laguerre(oo, 1))
    expect(() => conv('laguerre(k, 1)')).toThrow('Error: n should be an integer.');
  });
});

describe('Kronecker deltas, Piecewise terms and hypergeometric series (SymPy deltasummation, eval_sum_hyper)', () => {
  const KD = sj.KroneckerDelta;
  const xk = sj.pow(x, k);
  const half = sj.pow(2, sj.mul(-1, k));
  const kInt = new Sym('k', { integer: true });
  const cases: [string, () => unknown, string][] = [
    ['KroneckerDelta(k, 3)*x**k, (k, 0, oo)', () => summation(sj.mul(KD(k, 3), xk), [k, 0, oo]), 'x**3'],
    ['KroneckerDelta(k, 3)*x**k + 2**(-k), (k, 0, oo)', () => summation(sj.add(sj.mul(KD(k, 3), xk), half), [k, 0, oo]), 'x**3 + 2'],
    ['KroneckerDelta(k, n)*x**k, (k, 0, 5)', () => summation(sj.mul(KD(k, n), xk), [k, 0, 5]), 'Piecewise((x**n, (n >= 0) & (n <= 5)), (0, True))'],
    ['KroneckerDelta(k**2, 4)*x**k, (k, 0, oo)', () => summation(sj.mul(KD(sj.pow(k, 2), 4), xk), [k, 0, oo]), 'Sum(x**k*KroneckerDelta(4, k**2), (k, 0, oo))'],
    ['KroneckerDelta(k, 1) + KroneckerDelta(k**2, 4), (k, 0, oo)', () => summation(sj.add(KD(k, 1), KD(sj.pow(k, 2), 4)), [k, 0, oo]), 'Sum(KroneckerDelta(1, k) + KroneckerDelta(4, k**2), (k, 0, oo))'],
    // SymPy leaves the sum unevaluated: Sum(sin(KroneckerDelta(3, k))/2**k, (k, 0, oo))
    ['sin(KroneckerDelta(k, 3))*2**(-k), (k, 0, oo)', () => summation(sj.mul(sj.sin(KD(k, 3)), half), [k, 0, oo]), 'sin(1)/8'],
    // SymPy leaves the next two sums of Piecewise terms unevaluated
    ['Piecewise((x**k, k <= 2), (0, True)), (k, 0, oo)', () => summation(P('Piecewise((x**k, k <= 2), (0, True))'), [k, 0, oo]), 'x**2 + x + 1'],
    ['Piecewise((x**k, k < 3), (0, True)), (k, 1, oo)', () => summation(P('Piecewise((x**k, k < 3), (0, True))'), [k, 1, oo]), 'x**2 + x'],
    ['Piecewise((x**k, -k > -3), (0, True)), (k, 1, oo)', () => summation(P('Piecewise((x**k, -k > -3), (0, True))'), [k, 1, oo]), 'x**2 + x'],
    ['Piecewise((x**k, k > 2), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, k > 2), (0, True))'), [k, 0, 5]), 'x**5 + x**4 + x**3'],
    ['Piecewise((x**k, k >= 3), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, k >= 3), (0, True))'), [k, 0, 5]), 'x**5 + x**4 + x**3'],
    ['Piecewise((x**k, 2*k > 3), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, 2*k > 3), (0, True))'), [k, 0, 5]), 'x**5 + x**4 + x**3 + x**2'],
    ['Piecewise((x**k, k > 7), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, k > 7), (0, True))'), [k, 0, 5]), '0'],
    ['Piecewise((x**k, Eq(k, 2)), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, Eq(k, 2)), (0, True))'), [k, 0, 5]), 'x**2'],
    ['Piecewise((x**k, k**2 > 2), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, k**2 > 2), (0, True))'), [k, 0, 5]), 'x**5 + x**4 + x**3 + x**2'],
    ['Piecewise((x**k, (k < 1) | (k > 3)), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, (k < 1) | (k > 3)), (0, True))'), [k, 0, 5]), 'x**5 + x**4 + 1'],
    [
      'Piecewise((x**k, y*k > 2), (0, True)), (k, 0, 5)',
      () => summation(P('Piecewise((x**k, y*k > 2), (0, True))'), [k, 0, 5]),
      'Piecewise((x, y > 2), (0, True)) + Piecewise((x**2, y > 1), (0, True)) + Piecewise((x**3, y > 2/3), (0, True)) + Piecewise((x**4, y > 1/2), (0, True)) + Piecewise((x**5, y > 2/5), (0, True))',
    ],
    ['Piecewise((x**k, k > y), (0, True)), (k, 0, n)', () => summation(P('Piecewise((x**k, k > y), (0, True))'), [k, 0, n]), 'Sum(Piecewise((x**k, k > y), (0, True)), (k, 0, n))'],
    ['Piecewise((x**k, k < 3), (1, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, k < 3), (1, True))'), [k, 0, 5]), 'x**2 + x + 4'],
    ['Piecewise((x**k, (k > 1) & (k < oo)), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, (k > 1) & (k < oo)), (0, True))'), [k, 0, 5]), 'x**5 + x**4 + x**3 + x**2'],
    ['Piecewise((x**k, x > 1), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, x > 1), (0, True))'), [k, 0, 5]), 'Piecewise((x**5 + x**4 + x**3 + x**2 + x + 1, x > 1), (0, True))'],
    ['Piecewise((x**k/k, x > 1), (1, True)), (k, 1, oo)', () => summation(P('Piecewise((sqrt(k)/2**k, x > 1), (1, True))'), [k, 1, oo]), 'Sum(Piecewise((sqrt(k)/2**k, x > 1), (1, True)), (k, 1, oo))'],
    ['(k + 1)/factorial(k), (k, 0, oo)', () => summation(P('(k + 1)/factorial(k)'), [k, 0, oo]), '2*E'],
    ['KroneckerDelta(k, 0)*x**k, (k, 0, oo)', () => summation(sj.mul(KD(k, 0), xk), [k, 0, oo]), '1'],
    ['Piecewise((x**k, (k > 1) & (k < 4)), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, (k > 1) & (k < 4)), (0, True))'), [k, 0, 5]), 'x**3 + x**2'],
    ['Piecewise((x**k, k > 0), (0, True)), (k, 0, 2)', () => summation(P('Piecewise((x**k, k > 0), (0, True))'), [k, 0, 2]), 'x**2 + x'],
    ['Piecewise((x**k, k < 3), (0, True)), (k, 0, 5)', () => summation(P('Piecewise((x**k, k < 3), (0, True))'), [k, 0, 5]), 'x**2 + x + 1'],
    ['Piecewise((2**k, (k < oo) & (k < 3)), (0, True)), (k, -oo, 5)', () => summation(sj.Piecewise([sj.pow(2, k), sj.and(sj.Lt(k, oo), sj.Lt(k, 3))], [0, true]), [k, sj.mul(-1, oo), 5]), '8'],
    ['(floor(k) - k)*2**(-k), (k, 0, oo)', () => summation(P('(floor(k) - k)*2**(-k)'), [k, 0, oo]), '0'],
    ['k/factorial(k), (k, 0, oo)', () => summation(P('k/factorial(k)'), [k, 0, oo]), 'E'],
    ['2**k/factorial(k), (k, 3, oo)', () => summation(P('2**k/factorial(k)'), [k, 3, oo]), '-5 + exp(2)'],
    ['k*2**(-k), (k, 0, oo)', () => summation(sj.mul(k, half), [k, 0, oo]), '2'],
    ['2**(-k)*k**2, (k, 0, oo)', () => summation(sj.mul(sj.pow(k, 2), half), [k, 0, oo]), '6'],
    ['binomial(k, 6)*3**(-k), (k, 0, oo)', () => summation(P('binomial(k, 6)*3**(-k)'), [k, 0, oo]), '3/128'],
    // the first terms vanish too often to be skipped (SymPy: 2**8/... a closed form)
    ['binomial(k, 7)*2**(-k), (k, 0, oo)', () => summation(P('binomial(k, 7)*2**(-k)'), [k, 0, oo]), 'Sum(binomial(k, 7)/2**k, (k, 0, oo))'],
    ['sin(pi*k)*2**(-k), (k, 0, oo)', () => summation(P('sin(pi*k)*2**(-k)'), [k, 0, oo]), 'Sum(sin(pi*k)/2**k, (k, 0, oo))'],
    ['((-1)**(2*k) - 1)*2**(-k), (k, 0, oo)', () => summation(sj.mul(sj.sub(sj.pow(-1, sj.mul(2, kInt)), 1), sj.pow(2, sj.mul(-1, kInt))), [kInt, 0, oo]), '0'],
    ['sqrt(k)*2**(-k), (k, 1, oo)', () => summation(P('sqrt(k)*2**(-k)'), [k, 1, oo]), 'Sum(sqrt(k)/2**k, (k, 1, oo))'],
    ['sqrt(k)*2**(-k) + 2**(-k), (k, 1, oo)', () => summation(P('sqrt(k)*2**(-k) + 2**(-k)'), [k, 1, oo]), 'Sum(sqrt(k)/2**k + 2**(-k), (k, 1, oo))'],
    ['2**(-k)/(k**2 + 1), (k, 0, oo)', () => summation(P('2**(-k)/(k**2 + 1)'), [k, 0, oo]), 'Sum(1/(2**k*(k**2 + 1)), (k, 0, oo))'],
    ['factorial(k), (k, 0, n)', () => summation(P('factorial(k)'), [k, 0, n]), 'Sum(factorial(k), (k, 0, n))'],
    ['2**k*k, (k, 0, oo)', () => summation(P('2**k*k'), [k, 0, oo]), 'oo'],
    ['-2**k*k, (k, 0, oo)', () => summation(P('-2**k*k'), [k, 0, oo]), '-oo'],
    ['(-2)**k*k, (k, 0, oo)', () => summation(P('(-2)**k*k'), [k, 0, oo]), 'Sum((-2)**k*k, (k, 0, oo))'],
    // SymPy: oo*x
    ['x*2**k*k, (k, 0, oo)', () => summation(P('x*2**k*k'), [k, 0, oo]), 'Sum(2**k*k*x, (k, 0, oo))'],
    ['2**k/factorial(k), (k, 0, n)', () => summation(P('2**k/factorial(k)'), [k, 0, n]), '-(n + 1)*exp(2)*lowergamma(n + 1, 2)/gamma(n + 2) + exp(2)'],
    ['x**k, (k, -5, -1)', () => summation(xk, [k, -5, -1]), '1/x + x**(-2) + x**(-3) + x**(-4) + x**(-5)'],
    ['x**k, (k, -3, 0)', () => summation(xk, [k, -3, 0]), '1 + 1/x + x**(-2) + x**(-3)'],
    ['x**k for a positive k, (k, 1, 3)', () => summation(sj.pow(x, pp), [pp, 1, 3]), 'x**3 + x**2 + x'],
    ['sqrt(k)*2**(-k), (k, 1, oo), (n, 1, 2)', () => summation(P('sqrt(k)*2**(-k)'), [k, 1, oo], [n, 1, 2]), 'Sum(sqrt(k)/2**k, (k, 1, oo), (n, 1, 2))'],
  ];
  for (const [name, f, expected] of cases) it(name, () => expect(run(f)).toBe(expected));
});

// Independently verified using mpmath 1.3.0 nsum at 40 decimal digits.
it('uses quartic radicals in residue sums and polynomial products', () => {
  const total = sj.summation(P('1/(k**4+k**2+2)'), [k, 0, sj.oo]);
  const value = total.evalf(25).toComplex();
  // SymPy 1.14 incorrectly gives 1/4; the first two positive terms already sum to 3/4.
  expect(value.re).toBeCloseTo(0.813439805648928, 14);
  expect(value.im).toBeCloseTo(0, 14);
  const product = sj.product(P('k**4+k**2+2'), [k, 1, n]);
  expect(String(product)).not.toContain('Product(');
  for (const [index, expected] of [[1, 4], [3, 8096], [5, 1446334208]] as const) {
    const r = product.subs([[n, index]]).evalf(25).toComplex();
    expect(r.re / expected).toBeCloseTo(1, 13);
    expect(r.im / expected).toBeCloseTo(0, 13);
  }
});

it('keeps a residue sum whose denominator has no supported radical roots', () => {
  // The sextic is irreducible over Q, unlike k**6+k**2+2 which has a quadratic factor.
  const value = sj.summation(P('1/(k**6+k**2+3)'), [k, 0, sj.oo]);
  expect(String(value)).toBe('Sum(1/(k**6 + k**2 + 3), (k, 0, oo))');
});

describe('the root test (SymPy Sum.is_convergent)', () => {
  it('decides a series whose ratio of terms oscillates', () => {
    const n = new Sym('n', { integer: true });
    expect(isConvergent(concExpr(Sum(sj.pow(sj.S.Half, sj.floor(sj.mul(n, sj.S.Half))), [n, 1, oo])))).toBe(true);
  });
});

describe('convergence tests after an earlier limit is not found (SymPy limit_seq gives None)', () => {
  const k1 = new Sym('k', { integer: true, positive: true });
  /** isConvergent of Sum(src, (k, 1, oo)) while limit_seq finds no limit where it would give one of `missing`. */
  const withoutLimits = (src: string, missing: string[]): unknown => {
    const original = convergenceTools.limitSeq;
    const spy = vi.spyOn(convergenceTools, 'limitSeq').mockImplementation((e, n) => {
      const v = original?.(e, n);
      return v !== undefined && missing.includes(String(v)) ? undefined : v;
    });
    try {
      return isConvergent(concExpr(Sum(parse(src, { locals: { k: k1 } }), [k1, 1, oo])));
    } finally {
      spy.mockRestore();
    }
  };
  it("decides divergence by Raabe's test when k*f has no limit", () => {
    expect(withoutLimits('gamma(k + 1/2)/gamma(k + 1)', ['oo'])).toBe(false);
  });
  it("goes on past Raabe's test without its limit", () => {
    expect(String(withoutLimits('gamma(k + 1/2)/gamma(k + 1)', ['oo', '1/2']))).toBe('unknown');
  });
  it('decides divergence by the root test when the terms and their ratio have no limit', () => {
    expect(withoutLimits('3**k/(2 + (-1)**k)', ['oo'])).toBe(false);
  });
  it('applies the integral test after the maximum of the terms', () => {
    expect(withoutLimits('k*exp(-sqrt(k))', ['oo'])).toBe(true);
  });
  it('bounds an oscillating factor whose limit is an interval (SymPy 1.14 gives True)', () => {
    expect(isConvergent(concExpr(Sum(parse('sin(k)/(k*log(k)**2)', { locals: { k: k1 } }), [k1, 2, oo])))).toBe(true);
  }, 60_000);
});

it('extracts central scalar factors from constant noncommutative products', () => {
  const A = new sj.Sym('A', { commutative: false });
  const B = new sj.Sym('B', { commutative: false });
  const k = new sj.Sym('k', { integer: true });
  const n = new sj.Sym('n', { positive: true, integer: true });
  expect(String(sj.product(sj.mul(2, A, B), [k, 1, n]))).toBe('2**n*(A*B)**n');
});

it('uses the infinite lower limit convention while retaining finite Karr reversal', () => {
  expect(String(summation(Pplain('2**(-k)'), [k, oo, -1]))).toBe('2');
  expect(String(summation(Pplain('1/(k**2+1)'), [k, oo, 0]))).toBe('-1/2 + pi/(2*tanh(pi))');
  expect(String(summation(Pplain('(-1)**k/k'), [k, oo, 0]))).toBe('-log(2)');
  expect(String(summation(Pplain('1/k'), [k, oo, 0]))).toBe('oo');
  expect(String(summation(Pplain('(-1)**k/(2*k+1)'), [k, oo, -1]))).toBe('pi/4');
  expect(String(summation(Pplain('2**k'), [k, 0, -3]))).toBe('-3/4');
});

it('separates constant commutative factors in a noncommutative product', () => {
  const a = new Sym('a', { commutative: false });
  expect(String(product(sj.mul(x, a), [k, 1, 3]))).toBe('x**3*a**3');
});

it('drops the indicator only when the entire delta range is summed', async () => {
  const { KroneckerDelta } = await import('../../src');
  const k = new Sym('k'), m = new Sym('m');
  const d = KroneckerDelta(k, m, [0, 5]);
  expect(String(summation(d, [k, 0, 5]))).toBe('1');
  expect(String(summation(d, [k, -1, 6]))).toBe('1');
  expect(String(summation(d, [k, 1, 5]))).toContain('Piecewise');
  expect(String(summation(d, [k, 0, 4]))).toContain('Piecewise');
});

it('evaluates the summand with the signs its limits give the summation variable (SymPy 1.14)', () => {
  const n = new Sym('n', { integer: true }), m = new Sym('m'), f = sj.SymFunction('f');
  const inner = Sum(sj.KroneckerDelta(m, n), [m, 0, oo]);
  expect(String(doit(Sum(sj.mul(f(n), inner), [n, 1, oo])))).toBe('Sum(f(n), (n, 1, oo))');
  expect(String(doit(Sum(sj.mul(f(n), sj.piecewise([2, sj.Ge(n, 0)], [5, true])), [n, 1, oo])))).toBe('Sum(2*f(n), (n, 1, oo))');
  // a condition the limits do not decide stays (SymPy folds it: Sum(Piecewise((f(n), n >= 3), (0, True)), (n, 1, oo)))
  expect(String(doit(Sum(sj.mul(f(n), sj.piecewise([1, sj.Ge(n, 3)], [0, true])), [n, 1, oo])))).toBe('Sum(Piecewise((1, n >= 3), (0, True))*f(n), (n, 1, oo))');
  // a constant factor with a factored denominator is taken out of a geometric sum
  const [i, k] = sj.symbols('i k');
  expect(String(sj.simplify(sj.sub(doit(Sum(parse('2**(-i)/(a - b)'), [i, 0, k])), parse('(2 - 2**(-k))/(a - b)'))))).toBe('0');
});

it('uses finite antidifferences and one-sided binomial support', () => {
  const [k, n] = sj.symbols('k n');
  const central = sj.binomial(k.mul(2), k);
  expect(summation(central.mul(sj.pow(4, k.neg())), [k, 0, n]).equals(
    sj.binomial(n.mul(2), n).mul(n.mul(2).add(1)).mul(sj.pow(4, n.neg())))).toBe(true);
  expect(summation(central.mul(sj.pow(5, k.neg())), [k, sj.S.NegativeInfinity, oo]).equals(sj.sqrt(5))).toBe(true);
  expect(sj.telescopic(k.pow(-1), k.add(1).pow(-1).neg(), [k, 1, n]).toString()).toBe('1 - 1/(n + 1)');
  expect(sj.telescopic(k.pow(-1), k.neg().mul(k.add(1).pow(-1)), [k, 1, n])).toBe(sj.NoMatch);
  expect(Sum(k, [k, 0, 2]).rewrite('Sum').kind).toBe('Concrete');
  expect(Product(k, [k, 0, 2]).rewrite('Product').kind).toBe('Concrete');
  expect(Sum(k, [k, 0, 2]).rewrite('Product').kind).toBe('Concrete');
  expect(() => isConvergent(new Concrete('Sum', [k.mul(n), k, sj.S.One, sj.S.Infinity]))).toThrow(sj.NotImplementedError);
});

it('stops Euler–Maclaurin at a small nonzero term or correction', () => {
  const k = sj.symbol('k'), y = sj.symbol('y');
  const sum = (f: sj.Expr, start: sj.ExprLike, end: sj.ExprLike) => new Concrete('Sum', [f, k, sj.sympify(start), sj.sympify(end)]);
  expect(eulerMaclaurin(sum(k.add(1).pow(-2), 0, 4), 5, 1, 0.3).map(String)).toEqual(['1', '1/4']);
  expect(eulerMaclaurin(sum(y.mul(k.add(1).pow(-2)), 0, 4), 5, 1, 0.3).map(String)).toEqual(['y', '0']);
  expect(eulerMaclaurin(sum(k.pow(2), 0, 3), 0, 3, 1).map(String)).toEqual(['27/2', '1/2']);
});

it('retains unsupported matrix powers and binomial tails with possible poles', () => {
  const [k, n] = sj.symbols('k n');
  const A = sj.MatrixSymbol('A', 2, 2), B = sj.MatrixSymbol('B', 2, 2);
  const matrix = A.mul(B.pow(k));
  expect(summation(matrix, [k, 0, n]).equals(Sum(matrix, [k, 0, n]))).toBe(true);
  const pole = sj.binomial(k.mul(2), k).mul(k.add(2).pow(-1));
  expect(summation(pole, [k, sj.S.NegativeInfinity, oo]).equals(Sum(pole, [k, sj.S.NegativeInfinity, oo]))).toBe(true);
  const base = k.mul(n.pow(2).add(1).pow(k));
  expect(doit(summation(base, [k, 0, n]).subs(n, 2)).equals(55)).toBe(true);
  expect(() => isConvergent(new Concrete('Sum', [n, k, sj.S.Zero, oo]))).toThrow(sj.NotImplementedError);
});

it('computes Euler–Maclaurin correction errors at poles and with symbolic coefficients', () => {
  const k = sj.symbol('k'), y = sj.symbol('y');
  const pole = k.pow(-1).add(k.add(-1).pow(-1));
  expect(eulerMaclaurin(new Concrete('Sum', [pole, k, sj.S.Zero, sj.S.One]), 0, 1, 0.1)).toEqual([sj.S.NaN, sj.S.NaN]);
  expect(eulerMaclaurin(new Concrete('Sum', [y.mul(k.pow(2)), k, sj.S.Zero, sj.S.Two]), 0, 2, 0.1).map(String)).toEqual(['5*y', '0']);
});

it('leaves a binomial sum unevaluated when the Gosper service is absent', () => {
  const [k, n] = sj.symbols('k n');
  const f = sj.binomial(k.mul(2), k);
  const previous = summationHooks.gosperSum;
  delete summationHooks.gosperSum;
  try {
    expect(summation(f, [k, 0, n]).equals(Sum(f, [k, 0, n]))).toBe(true);
  } finally {
    summationHooks.gosperSum = previous;
  }
});

it('matches positive and negative telescoping shifts beyond adjacent indices', () => {
  const [k, n] = sj.symbols('k n');
  const f = sj.SymFunction('f');
  const L = f(k), R = f(k.add(12)).neg();
  for (const [left, right] of [[L, R], [R, L]] as const) {
    expect(sj.telescopic(left, right, [k, 1, n])).toEqual(sj.telescopicDirect(L, R, 12, [k, 1, n]));
  }
  const rational = [parse('1/(k*(k+1))'), parse('-1/(k**2+7*k+12)')] as const;
  expect(sj.telescopic(...rational, [k, 1, n])).toEqual(sj.telescopicDirect(...rational, 3, [k, 1, n]));
  expect(sj.telescopic(k.add(1), k, [k, 1, n])).toBe(sj.NoMatch);
  expect(sj.telescopic(k, k.add(1), [k, 1, n])).toBe(sj.NoMatch);
});

it('contracts deltas in separate addends at their own summation limits', () => {
  const [i, j, m, n] = sj.symbols('i j m n');
  const f = sj.SymFunction('f'), g = sj.SymFunction('g');
  const delta = (v: Sym) => sj.KroneckerDelta(v, m, [0, n]);
  const terms = sj.add(sj.mul(delta(i), f(i, j)), sj.mul(delta(j), g(i, j)));
  expect(doit(Sum(terms, [i, 0, n], [j, 0, n])).equals(sj.add(Sum(f(m, j), [j, 0, n]), Sum(g(i, m), [i, 0, n])))).toBe(true);
});

it('distributes a product over deltas in the current index', () => {
  const k = sj.symbol('k');
  const deltas = sj.add(sj.KroneckerDelta(k, 2), sj.KroneckerDelta(k, 4));
  expect(summation(sj.mul(k, deltas), [k, 1, 5]).equals(6)).toBe(true);
});

it('uses the smooth primitive for a finite Euler–Maclaurin interval', () => {
  const k = sj.symbol('k');
  const term = parse('(5*k**4-1)/(k**5-k-1)');
  expect(eulerMaclaurin(new Concrete('Sum', [term, k, sj.S.Zero, sj.S.One]), 0, 0).map(String)).toEqual(['-3/2', '35/12']);
});

describe('limit forms of summation and product', () => {
  const [k, n] = [new Sym('k', { integer: true }), new Sym('n', { integer: true })];
  it('takes [k, a, b] and k, [a, b], mixed', () => {
    expect(String(summation(k, [k, 1, 10]))).toBe('55');
    expect(String(summation(k, k, [1, 10]))).toBe('55');
    expect(String(summation(k, k, [0, n], [n, 0, 3]))).toBe(String(summation(k, [k, 0, n], [n, 0, 3])));
    expect(String(product(k, k, [1, 5]))).toBe('120');
    expect(String(product(k, k, [1, n]))).toBe('factorial(n)');
  });
  it('rejects other forms with a TypeError', () => {
    // summation(k, (k, 1, 10)) in JavaScript is summation(k, 10)
    expect(() => summation(k, 10 as never)).toThrow(TypeError);
    expect(() => summation(k, k)).toThrow(TypeError);
    expect(() => summation(k, k, [1, 2, 3] as never)).toThrow(TypeError);
    expect(() => product(k, [1, 2] as never)).toThrow(TypeError);
  });
});

describe('the convergence tests of SymPy Sum.is_convergent', () => {
  const conv = (s: string) => String(sj.isConvergent(sj.Sum(sj.parse(s), [k, 2, sj.oo]) as Concrete));
  it.each([
    ['factorial(2*k)/(4**k*factorial(k)**2)', 'false'],
    ['Piecewise((1/k**2, k > 5), (1, True))', 'true'],
    // (SymPy: True; the order term of the bounded perturbation is not simplified)
    ['1/(k**2+sin(k))', 'unknown'],
    ['exp(-k)*k**3', 'true'],
    ['1/(k*log(k)**2)', 'true'],
    ['sin(k)**2/k**2', 'true'],
    ['1/(k+sqrt(k))', 'false'],
    ['(-1)**k/sqrt(k)', 'true'],
    ['2**k/factorial(k)', 'true'],
    ['k**k/factorial(k)', 'false'],
    ['sin(k)/k', 'true'],
  ])('%s', (s, want) => expect(conv(s)).toBe(want));
});

describe('divergent sums of rational functions', () => {
  const k = sj.symbol('k');
  it.each([
    ['k**2/(k+1)', 1, 'oo'],
    ['k**3/((k-1)*(k+2))', 2, 'oo'],
    ['k**2/(k+3)', 0, 'oo'],
    ['k**2/(k-5)', 7, 'oo'],
    ['k**2/(-k-1)', 1, '-oo'],
    // a pole in the range, a denominator of unknown sign or a leading ratio of unknown sign: SymPy also keeps the first two
    ['k**2/(k-5)', 1, 'Sum(k**2/(k - 5), (k, 1, oo))'],
    ['k**2/(k+c)', 1, 'Sum(k**2/(c + k), (k, 1, oo))'],
    ['k**3/(k**2 + 3*k)', 0, 'Sum(k**3/(k**2 + 3*k), (k, 0, oo))'],
    ['c*k**2/(k+1)', 1, 'Sum(c*k**2/(k + 1), (k, 1, oo))'],
  ])('%s from %s', (f, a, want) => expect(String(summation(parse(f), [k, a, oo]))).toBe(want));

  it('leaves a term not of the exact size of its order undecided', { timeout: 120_000 }, () => {
    expect(conv(Sum(parse('sin(k)**2/k'), [k, 1, oo]))).toBe('unknown');
    // SymPy answers False, but the sum converges by Dirichlet's test
    expect(conv(Sum(parse('sin(2*k + 1)/k'), [k, 1, oo]))).toBe('unknown');
  });
});

describe('closed forms on integer progressions', () => {
  const n = sj.symbol('n', { positive: true, integer: true });
  const k = sj.symbol('k', { positive: true, integer: true });
  const p = (f: string) => parse(f, { symbols: [n, k] });

  it('applies the Fibonacci recurrence at both endpoints and under a binomial transform', () => {
    for (const [body, a, expected] of [
      ['fibonacci(k+2)**2', 2, 'fibonacci(n+2)*fibonacci(n+3)-6'],
      ['lucas(k)**2', -2, 'lucas(n)*lucas(n+1)+12'],
      ['lucas(k-1)**2', 1, 'lucas(n-1)*lucas(n)+2'],
      ['binomial(n,k)*lucas(k+1)', 0, 'lucas(2*n+1)'],
      ['binomial(n,k)*fibonacci(k-2)', 0, 'fibonacci(2*n-2)'],
      ['binomial(n,k)*lucas(k-3)', 0, 'lucas(2*n-3)'],
    ] as const) expect(summation(p(body), [k, a, n]).equals(p(expected))).toBe(true);
    for (const body of ['fibonacci(k+1/2)**2', 'fibonacci(k**2)**2', 'fibonacci(k+2,2)**2', 'binomial(n,k)*lucas(2*k)']) {
      expect(summation(p(body), [k, 0, n])).toBeInstanceOf(Concrete);
    }
    expect(summation(p('binomial(n,k)*lucas(k)'), [k, 2, n])).toBeInstanceOf(Concrete);
  });

  it('sums complete translated diagonals in Pascal’s triangle', () => {
    for (const [body, a, upper, expected] of [
      ['binomial(n+1-k,k)', 0, 'floor((n+1)/2)', 'fibonacci(n+2)'],
      ['binomial(n-k+2,k-2)', 2, '2+floor(n/2)', 'fibonacci(n+1)'],
      ['binomial(2*n-k,k)', 0, 'n', 'fibonacci(2*n+1)'],
    ] as const) expect(summation(p(body), [k, a, p(upper)]).equals(p(expected))).toBe(true);
    expect(summation(p('binomial(n-k,k)'), [k, 1, p('floor(n/2)')])).toBeInstanceOf(Concrete);
  });

  it('filters binomial rows by residue and rejects nonlinear indices', () => {
    for (const [d, r] of [[2, 1], [3, 1], [5, 3]] as const) {
      const result = summation(sj.binomial(n, k.mul(d).add(r)), [k, 0, oo]);
      expect(result).not.toBeInstanceOf(Concrete);
      for (const size of [1, 2, 5, 9]) {
        let expected = 0;
        for (let j = r; j <= size; j += d) expected += sj.binomial(size, j).toNumber();
        expect(subs(result, [[n, size]]).toNumber()).toBeCloseTo(expected, 10);
      }
    }
    expect(summation(p('binomial(n,3*k)'), [k, 1, oo])).toBeInstanceOf(Concrete);
    for (const index of ['k**2', '4*k-1', 'k**3+k']) {
      expect(summation(sj.binomial(n, p(index)), [k, 0, oo])).toBeInstanceOf(Concrete);
    }
  });

  it('retains resonant phases in finite sine and cosine progressions', () => {
    const t = sj.symbol('t');
    for (const [wave, step, phase, lower] of [[sj.sin, 2, 1, 0], [sj.cos, -3, 2, 2], [sj.cos, 1, -1, -3]] as const) {
      const body = wave(k.mul(step).mul(t).add(phase));
      const result = summation(body, [k, lower, n]);
      expect(String(result)).toContain('chebyshevu');
      for (const argument of [sj.S.Zero, sj.pi.mul(2), sj.rational(1, 3)]) {
        const direct = summation(body, [k, lower, 5]);
        expect(subs(result, [[n, 5], [t, argument]]).toNumber()).toBeCloseTo(subs(direct, [[t, argument]]).toNumber(), 10);
      }
    }
    expect(summation(p('cos(k**2)'), [k, 1, n])).toBeInstanceOf(Concrete);
  });

  it('rationalizes neighboring positive square roots before telescoping', () => {
    for (const [body, a, b, expected] of [
      ['2/(sqrt(2*k+1)*sqrt(2*k+3)*(sqrt(2*k+1)+sqrt(2*k+3)))', 1, oo, '1/sqrt(3)'],
      ['1/(sqrt(k+2)*sqrt(k+3)*(sqrt(k+2)+sqrt(k+3)))', 1, n, '1/sqrt(3)-1/sqrt(n+3)'],
      ['3/(sqrt(k+1)*sqrt(k+2)*(sqrt(k+1)+sqrt(k+2)))', 3, oo, '3/2'],
    ] as const) expect(summation(p(body), [k, a, b]).equals(p(expected))).toBe(true);
    for (const body of ['1/(sqrt(k)*sqrt(k+2)*(sqrt(k)+sqrt(k+2)))', 'k/(sqrt(k)+sqrt(k+1))', 'k/(sqrt(k**2+1)+sqrt(k**2+3))']) {
      expect(summation(p(body), [k, 1, n])).toBeInstanceOf(Concrete);
    }
  });

  it('takes the limit of balanced products with integer-shifted roots', () => {
    for (const [r, expected] of [[1, '1/2'], [2, '1/6'], [3, '1/20']] as const) {
      expect(product(p(`(k**2-${r*r})/k**2`), [k, r+1, oo]).equals(p(expected))).toBe(true);
    }
    expect(product(p('(k**3-1)/(k**3+1)'), [k, 1, oo])).toBe(sj.S.Zero);
    expect(product(p('(k**2+1)/(k**2+2)'), [k, sj.rational(3, 2), oo])).toBeInstanceOf(Concrete);
    for (const body of ['sin(k)/(1+sin(k))', '(k**2+1)/(k**2+2)', '(k**2-1)/(k**2-4)', '(k**2+x)/(k**2+2)',
      '(k**3+k+1)/(k**3+2*k+2)', '(k**2+1)/(k**2-k+1)']) {
      expect(product(p(body), [k, 2, oo])).toBeInstanceOf(Concrete);
    }
  });

  it('uses Euler products for quadratic factors and consecutive alternating pairs', () => {
    for (const [f, a, expected] of [
      ['1-1/(9*k**2)', 1, 'sinc(pi/3)'], ['1-1/k**2', 1, '0'],
      ['1-1/(4*k**2)', 2, '8/(3*pi)'], ['1+1/(4*k**2)', 1, 'sinc(I*pi/2)'],
      ['1+(-1)**(k+1)/(4*k-2)', 1, 'sqrt(1+sqrt(2)/2)'],
      ['1+(-1)**k/(6*k-3)', 1, 'sqrt(2)/2'],
      ['1+(-1)**k/(2*k-1)', 2, 'gamma(3/4)*gamma(5/4)'],
      ['1+(-1)**k/(2*k)', 2, 'sqrt(pi)/(2*gamma(5/4)**2)'],
    ] as const) expect(product(p(f), [k, a, oo]).equals(p(expected))).toBe(true);
    for (const body of ['1+(-1)**(k**2)/(2*k-1)', '1+(-1)**k/(k**2+2)', '1+1/(k**2+2)']) {
      expect(product(p(body), [k, 2, oo])).toBeInstanceOf(Concrete);
    }
    expect(product(p('1-1/(4*k**2)'), [k, 1, 3]).equals(p('175/256'))).toBe(true);
    expect(product(p('1-1/(4*k**2)'), [k, sj.rational(3, 2), oo])).toBeInstanceOf(Concrete);
    for (const body of ['1+1/(k*(k+1))', '1+(-1)**k/(k-3)', '1+(-1)**k/(x*k+2)']) {
      expect(product(p(body), [k, 1, oo])).toBeInstanceOf(Concrete);
    }
    expect(product(p('1-1/k**2'), [k, 0, oo])).toBeInstanceOf(Concrete);
    const finite = sj.symbol('c', { finite: true });
    const family = product(sj.S.One.sub(finite.div(k.pow(2))), [k, 1, oo]);
    for (const c of [0, 1, 4]) expect(subs(family, [[finite, c]])).toBe(c === 0 ? sj.S.One : sj.S.Zero);
  });

  it('uses both characteristic roots of the cosine product, including a double root', () => {
    for (const [body, expected] of [['2+2*cos(k*pi/n)', 'n'], ['4-4*cos(k*pi/n)', '2**(n-1)*n'],
      ['3+2*cos(k*pi/n)', '((3/2+sqrt(5)/2)**n-(3/2-sqrt(5)/2)**n)/sqrt(5)']] as const) {
      const result = product(p(body), [k, 1, n.sub(1)]);
      for (const size of [1, 2, 5]) expect(subs(result.sub(p(expected)), [[n, size]]).toNumber()).toBeCloseTo(0, 10);
      expect(result).not.toBeInstanceOf(Concrete);
    }
    const t = sj.symbol('t');
    const result = product(p('t+2*cos(k*pi/n)'), [k, 1, n.sub(1)]);
    expect(result).toBeInstanceOf(sj.Piecewise);
    for (const diagonal of [-2, 0, 2, 3]) {
      // Three eigenvalues at pi/4, pi/2 and 3*pi/4.
      expect(subs(result, [[n, 4], [t, diagonal]]).toNumber()).toBeCloseTo(diagonal*(diagonal**2 - 2), 10);
    }
    // With no diagonal the two eigenvalues at n=3 are ±(a+b)/2.
    const offDiagonal = product(p('a*cos(pi*k/n)+b*cos(pi*k/n)'), [k, 1, n.sub(1)]);
    expect(subs(offDiagonal, [[n, 3], [a, 1], [b, 3]]).toNumber()).toBeCloseTo(-4, 10);
    const quadratic = product(p('4+t**2-4*t*cos(pi*k/n)'), [k, 1, n.sub(1)]);
    expect(subs(quadratic, [[n, 3], [t, 2]]).toNumber()).toBe(48);
    for (const body of ['k+cos(k*pi/n)', '2+cos(2*pi*k/n)']) {
      expect(product(p(body), [k, 1, n.sub(1)])).toBeInstanceOf(Concrete);
    }
  });
});
