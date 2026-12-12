// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/functions/combinatorial/numbers.ts.
//
// The combinatorial numbers and polynomials, the number-theoretic functions and helpers. Expected
// values are str() results of SymPy 1.14 unless a comment says otherwise; errors where SymPy raises.

import { describe, expect, it } from 'vitest';
import * as sj from '../../../src';
import { abs, add, andre, bell, bernoulli, binomialMod, euler, fibonacci, findCarmichaelNumbersInRange, findFirstNCarmichaels, frac, isCarmichael, isMotzkin, jacobiSymbol, kroneckerSymbol, legendreSymbol, mobius, motzkin, motzkinNumbersInRange, mul, multigamma, parse, S, sstr, Sym, symbols } from '../../../src';

// ---- table harness: each case is [kind, SymPy source, str() of the SymPy 1.14 result or [re, im]] ----
type Case = [kind: string, src: string, expected: string | [number, number]];
const x = new sj.Sym('x');
const locals = {
  p: new sj.Sym('p', { positive: true }),
  q: new sj.Sym('q', { positive: true }),
  n: new sj.Sym('n', { integer: true }),
  k: new sj.Sym('k', { integer: true }),
  m: new sj.Sym('m', { integer: true, positive: true }),
  r: new sj.Sym('r', { real: true }),
  ng: new sj.Sym('ng', { negative: true }),
  nn: new sj.Sym('nn', { nonnegative: true }),
  // functions the parser does not know by name
  bernoulli: sj.bernoulli,
  euler: sj.euler,
  genocchi: sj.genocchi,
  bell: (n: sj.Expr, a?: sj.Expr) => sj.bell(n, a),
  fibonacci: sj.fibonacci,
  lucas: sj.lucas,
  tribonacci: sj.tribonacci,
  partition: sj.partition,
  mobius: sj.mobius,
  primenu: sj.primenu,
  primeomega: sj.primeomega,
  multigamma: sj.multigamma,
  frac: sj.frac,
  totient: sj.totient,
  reduced_totient: sj.reducedTotient,
  divisor_sigma: sj.divisorSigma,
  primepi: sj.primepi,
  // bell(n, k, (a, b, ...)) of SymPy
  bellx: (n: sj.Expr, k: sj.Expr, ...xs: sj.Expr[]) => sj.bell(n, k, xs),
};

it('evaluates residue symbols with symbolic integer arguments', () => {
  const p = new Sym('p', { prime: true });
  const k = new Sym('k', { integer: true });
  const noninteger = new Sym('noninteger', { integer: false });
  const even = new Sym('even', { even: true, positive: true });
  const negative = new Sym('negative', { integer: true, negative: true });
  expect(legendreSymbol(mul(p, k), p)).toBe(S.Zero);
  expect(legendreSymbol(S.One, p)).toBe(S.One);
  expect(jacobiSymbol(mul(p, k), p)).toBe(S.Zero);
  expect(jacobiSymbol(S.One, k)).toBe(S.One);
  expect(jacobiSymbol(x, S.One)).toBe(S.One);
  expect(kroneckerSymbol(S.One, k)).toBe(S.One);
  expect(kroneckerSymbol(x, S.One)).toBe(S.One);
  for (const residue of [legendreSymbol, jacobiSymbol, kroneckerSymbol]) {
    const symbolic = residue(x, k);
    expect(sj.isIntegerValued(symbolic)).toBe(true);
    expect(sj.isPrime(symbolic)).toBe(false);
    expect(sj.isPositive(symbolic)).toBe('unknown');
    expect(symbolic.func(x, k).equals(symbolic)).toBe(true);
    expect(residue(sj.rational(2), sj.rational(3))).toEqual(S.NegOne);
    expect(() => residue(noninteger, k)).toThrow(TypeError);
    expect(() => residue(k, noninteger)).toThrow(TypeError);
  }
  expect(() => legendreSymbol(S.One, even)).toThrow(RangeError);
  const notOdd = new Sym('notOdd', { odd: false });
  expect(() => legendreSymbol(S.One, notOdd)).toThrow(RangeError);
  expect(() => jacobiSymbol(S.One, notOdd)).toThrow(RangeError);
  expect(() => jacobiSymbol(S.One, new Sym('notPositive', { positive: false }))).toThrow(RangeError);
  expect(() => jacobiSymbol(S.One, sj.rational(4))).toThrow(RangeError);
  expect(() => legendreSymbol(x, sj.rational(2))).toThrow(RangeError);
  expect(() => legendreSymbol(x, sj.rational(9))).toThrow(RangeError);
  expect(() => legendreSymbol(x, new Sym('notPrime', { prime: false }))).toThrow(RangeError);
  expect(legendreSymbol(S.NaN, p).has(S.NaN)).toBe(true);
  expect(() => jacobiSymbol(S.One, even)).toThrow(RangeError);
  expect(() => jacobiSymbol(S.One, negative)).toThrow(RangeError);
  expect(jacobiSymbol(k, 3).has(k)).toBe(true);
  expect(kroneckerSymbol(k, 3).has(k)).toBe(true);
});

it('rewrites the sequence functions with their closed forms', () => {
  const value = (f: sj.Expr, target: string, n: number) => sj.subs(sj.rewrite(f, target), [[x, sj.rational(n)]]).evalf(10).toNumber();
  expect(value(fibonacci(x), 'sqrt', 8)).toBeCloseTo(21);
  expect(value(sj.lucas(x), 'sqrt', 8)).toBeCloseTo(47);
  expect(value(sj.tribonacci(x), 'sqrt', 8)).toBeCloseTo(44);
  expect(value(sj.tribonacci(x), 'TribonacciConstant', 8)).toBeCloseTo(44);
  for (const [f, target] of [[fibonacci(x, 2), 'sqrt'], [sj.tribonacci(x, 2), 'sqrt'], [sj.tribonacci(x, 2), 'TribonacciConstant']] as const) {
    expect(sj.rewrite(f, target)).toEqual(f);
  }
  expect(sj.rewrite(bernoulli(-1), 'zeta')).toEqual(mul(sj.rational(1, 6), sj.pow(S.Pi, 2)));
  expect(sj.rewrite(bernoulli(-4, x), 'zeta')).toEqual(mul(4, sj.zeta(5, x)));
  expect(sj.rewrite(sj.genocchi(x), 'dirichlet_eta')).toEqual(mul(-2, x, sj.dirichletEta(add(1, mul(-1, x)))));
  expect(sj.rewrite(sj.genocchi(x, 2), 'dirichlet_eta')).toEqual(mul(-2, x, sj.dirichletEta(add(1, mul(-1, x)), 2)));
  expect(sj.rewrite(andre(x), 'polylog').has(sj.polylog(mul(-1, x), S.I))).toBe(true);
  expect(sj.rewrite(andre(x), 'zeta').has(sj.zeta(add(x, 1), sj.rational(1, 4)))).toBe(true);
});

it('evaluates the continued Bernoulli, Euler, Genocchi and Andre functions', () => {
  const held = (head: sj.Fn['name'], ...args: sj.ExprLike[]) => sj.fn(head, args, { evaluate: false });
  expect(String(bernoulli(1_000_000).evalf())).toBe('-2.23799235765713e+4767529');
  expect(String(bernoulli(5002).evalf(1530))).toMatch(/^6\.75652438842215044081\d+e\+12340$/);
  expect(held('bernoulli', 5001).evalf().toNumber()).toBe(0);
  expect(held('bernoulli', 0, 2).evalf().toNumber()).toBe(1);
  expect(held('bernoulli', 1, 2).evalf().toNumber()).toBe(1.5);
  expect(String(bernoulli(S.I).evalf(10))).toBe('0.9268485643 - 0.5821580598*I');
  expect(String(bernoulli(S.I, S.I).evalf(10))).toBe('0.1267792071 + 0.01947413152*I');
  expect(euler(-2).evalf().toNumber()).toBeCloseTo(1.83193118835444);
  expect(held('euler', -1).evalf().toNumber()).toBeCloseTo(Math.PI / 2);
  expect(held('euler', -1, 2).evalf().toNumber()).toBeCloseTo(2 - 2 * Math.log(2));
  expect(String(euler(S.I, S.I).evalf(10))).toBe('0.04812930469 + 0.01052411008*I');
  expect(sj.genocchi(sj.rational(5, 4)).evalf().toNumber()).toBeCloseTo(-1.104286457);
  expect(String(sj.genocchi(S.I, 1).evalf(10))).toBe('-0.3161917278 - 1.45311955*I');
  expect(andre(S.Infinity)).toBe(S.Infinity);
  expect(andre(S.NaN)).toBe(S.NaN);
  expect(andre(S.Zero)).toBe(S.One);
  expect(andre(sj.rational(10))).toEqual(sj.rational(50521));
  expect(andre(S.NegOne)).toEqual(mul(-1, sj.log(2)));
  expect(andre(sj.rational(-2))).toEqual(mul(-2, S.Catalan));
  expect(andre(sj.rational(-3))).toEqual(mul(sj.rational(3, 16), sj.zeta(3)));
  expect(andre(sj.rational(-5))).toEqual(mul(sj.rational(-15, 256), sj.zeta(5)));
  expect(held('andre', 10).evalf(10).toNumber()).toBe(50521);
  expect(andre(sj.rational(-4)).evalf().toNumber()).toBeCloseTo(1.977889103);
  expect(String(andre(S.I).evalf(10))).toBe('2.378417833 + 0.6343322845*I');
  expect(andre(x).func(x)).toEqual(andre(x));
});

it('propagates assumptions of combinatorial and arithmetic sequences', () => {
  const n = new Sym('n', { integer: true, positive: true });
  const m = new Sym('m', { integer: true, nonnegative: true });
  const odd = new Sym('odd', { odd: true, positive: true });
  const check = (prop: sj.Predicate, expr: sj.Expr, expected: sj.Truth) => expect(sj.ask(prop(expr))).toBe(expected);
  for (const f of [sj.divisorSigma, sj.udivisorSigma, sj.totient, sj.reducedTotient]) {
    check(sj.Q.integer, f(n), true);
    check(sj.Q.positive, f(n), true);
    check(sj.Q.odd, f(n), 'unknown');
  }
  for (const f of [sj.primepi, sj.primenu, sj.primeomega, sj.partition]) {
    check(sj.Q.integer, f(m), true);
    check(sj.Q.nonnegative, f(m), true);
  }
  check(sj.Q.positive, sj.partition(m), true);
  check(sj.Q.positive, sj.partition(x), 'unknown');
  check(sj.Q.prime, mobius(n), false);
  check(sj.Q.integer, mobius(n), true);
  check(sj.Q.integer, andre(m), true);
  check(sj.Q.positive, andre(m), true);
  check(sj.Q.odd, andre(m), 'unknown');
  check(sj.Q.integer, andre(x), 'unknown');
  check(sj.Q.positive, sj.catalan(m), true);
  check(sj.Q.integer, sj.catalan(m), true);
  check(sj.Q.composite, sj.catalan(add(n, 3)), true);
  check(sj.Q.composite, sj.catalan(x), 'unknown');
  expect(mobius(sj.pow(3, add(n, 1)))).toBe(S.Zero);
  expect(mobius(sj.pow(3, n)).has(n)).toBe(true);
  const g = (n: sj.ExprLike, ...rest: sj.ExprLike[]) => sj.fn('genocchi', [n, ...rest], { evaluate: false });
  check(sj.Q.prime, g(6), false);
  check(sj.Q.prime, g(8), true);
  check(sj.Q.integer, g(m, 1), true);
  check(sj.Q.integer, g(m, x), 'unknown');
  check(sj.Q.integer, g(m), true);
  check(sj.Q.integer, g(x), 'unknown');
  check(sj.Q.integer, g(new Sym('z', { integer: true })), 'unknown');
  check(sj.Q.integer, g(new Sym('z', { even: true, negative: true })), 'unknown');
  check(sj.Q.even, g(mul(2, n)), false);
  check(sj.Q.odd, g(mul(2, n)), true);
  check(sj.Q.even, g(mul(2, m)), 'unknown');
  check(sj.Q.odd, g(mul(2, m)), 'unknown');
  check(sj.Q.even, g(add(mul(2, n), 1)), true);
  check(sj.Q.positive, g(mul(4, n)), true);
  check(sj.Q.positive, g(odd), false);
  check(sj.Q.positive, g(0), false);
  check(sj.Q.negative, g(1), true);
  check(sj.Q.negative, g(add(mul(4, n), -2)), true);
  check(sj.Q.composite, g(m), 'unknown');
  expect(() => Reflect.apply(sj.nD, undefined, [undefined, { m: 0 }])).toThrow(TypeError);
});

it('differentiates harmonic numbers with respect to their upper limit', () => {
  const m = new Sym('m');
  expect(sj.diff(sj.harmonic(x), x).equals(sj.zeta(2, add(x, 1)))).toBe(true);
  expect(sj.diff(sj.harmonic(x, m), x).equals(mul(m, sj.zeta(add(m, 1), add(x, 1))))).toBe(true);
  expect(sj.diff(sj.harmonic(x, m), m)).toBeInstanceOf(sj.Derivative);
});
/** Parse a SymPy expression with the symbols and functions above. */
const P = (src: string): sj.Expr => sj.parse(src, { locals });
/** NV sources are `expr;x=1.5;y=0.5+2i`: the numeric values of the free symbols. */
function numericValues(spec: string[]): Record<string, number | { re: number; im: number }> {
  const vals: Record<string, number | { re: number; im: number }> = {};
  for (const item of spec) {
    const [name = '', v = ''] = item.split('=');
    const c = /^([-+]?[\d.]+)([-+][\d.]+)i$/.exec(v);
    vals[name] = c ? { re: Number(c[1]), im: Number(c[2]) } : Number(v);
  }
  return vals;
}
/** str() of the SymPy operation named by the case kind, or the double-precision value for N / NV. */
function run(kind: string, src: string): string | [number, number] {
  if (kind === 'N' || kind === 'NV') {
    const [e = '', ...vals] = src.split(';');
    const c = sj.toComplex(P(e), numericValues(vals));
    return [c.re, c.im];
  }
  const e = P(src);
  switch (kind) {
    case 'D':
      return String(sj.diff(e, x));
    case 'EF':
      return String(sj.expandFunc(e));
    case 'UP':
      return String(sj.unpolarify(e));
    case 'PL':
      return String(sj.polarify(e, { subs: false }));
    case 'C':
      return String(sj.conjugate(e));
    case 'T':
      return String(sj.transpose(e));
    case 'A':
      return String(sj.adjoint(e));
    case 'E':
      return String(sj.expand(e));
    case 'EFl':
      return String(sj.evalf(e));
    default:
      return String(e);
  }
}
function check(cases: readonly Case[]): void {
  it.each(cases)('%s %s', (kind, src, expected) => {
    const got = run(kind, src);
    if (typeof expected === 'string') {
      expect(got).toBe(expected);
      return;
    }
    if (typeof got === 'string') throw new TypeError(`expected a number, got ${got}`);
    const tol = (v: number) => 1e-9 * Math.max(1, Math.abs(v));
    expect(Math.abs(got[0] - expected[0])).toBeLessThanOrEqual(tol(expected[0]));
    expect(Math.abs(got[1] - expected[1])).toBeLessThanOrEqual(tol(expected[1]));
  });
}
const COMB_CASES: Case[] = [
  ["s", "bernoulli(0)", "1"],
  ["s", "bernoulli(1)", "1/2"],
  ["s", "bernoulli(2)", "1/6"],
  ["s", "bernoulli(5)", "0"],
  ["s", "bernoulli(10)", "5/66"],
  ["s", "bernoulli(-1)", "bernoulli(-1)"],
  ["s", "bernoulli(x)", "bernoulli(x)"],
  ["s", "bernoulli(3, x)", "x**3 - 3*x**2/2 + x/2"],
  ["s", "bernoulli(0, x)", "1"],
  ["s", "bernoulli(1, x)", "x - 1/2"],
  ["s", "bernoulli(x, y)", "bernoulli(x, y)"],
  ["s", "euler(0)", "1"],
  ["s", "euler(3)", "0"],
  ["s", "euler(4)", "5"],
  ["s", "euler(10)", "-50521"],
  ["s", "euler(-1)", "pi/2"],
  ["s", "euler(x)", "euler(x)"],
  ["s", "euler(4, x)", "x**4 - 2*x**3 + x"],
  ["s", "euler(3, x)", "x**3 - 3*x**2/2 + 1/4"],
  ["s", "euler(x, y)", "euler(x, y)"],
  ["s", "genocchi(4)", "1"],
  ["s", "genocchi(1)", "-1"],
  ["s", "genocchi(6)", "-3"],
  ["s", "genocchi(-1)", "genocchi(-1)"],
  ["s", "genocchi(3, x)", "-3*x**2 + 3*x"],
  ["s", "genocchi(2*m + 1)", "0"],
  ["s", "genocchi(2*m)", "genocchi(2*m)"],
  ["s", "genocchi(x)", "genocchi(x)"],
  ["s", "bell(0)", "1"],
  ["s", "bell(5)", "52"],
  ["s", "bell(x)", "bell(x)"],
  ["s", "bell(4, x)", "x**4 + 6*x**3 + 7*x**2 + x"],
  ["s", "bell(0, x)", "1"],
  ["s", "bellx(4, 2, a, b, c)", "4*a*c + 3*b**2"],
  ["s", "bellx(3, 3, a, b, c)", "a**3"],
  ["s", "bellx(0, 0, a)", "1"],
  ["s", "bellx(3, 0, a, b, c)", "0"],
  ["s", "fibonacci(0)", "0"],
  ["s", "fibonacci(10)", "55"],
  ["s", "fibonacci(-5)", "5"],
  ["s", "fibonacci(-6)", "-8"],
  ["s", "fibonacci(x)", "fibonacci(x)"],
  ["s", "fibonacci(1, x)", "1"],
  ["s", "fibonacci(5, x)", "x**4 + 3*x**2 + 1"],
  ["s", "lucas(0)", "2"],
  ["s", "lucas(10)", "123"],
  ["s", "lucas(-1)", "-1"],
  ["s", "lucas(x)", "lucas(x)"],
  ["s", "tribonacci(0)", "0"],
  ["s", "tribonacci(1)", "1"],
  ["s", "tribonacci(2)", "1"],
  ["s", "tribonacci(10)", "149"],
  ["s", "tribonacci(x)", "tribonacci(x)"],
  ["s", "tribonacci(0, x)", "0"],
  ["s", "tribonacci(1, x)", "1"],
  ["s", "tribonacci(2, x)", "x**2"],
  ["s", "tribonacci(5, x)", "x**8 + 3*x**5 + 3*x**2"],
  ["s", "partition(0)", "1"],
  ["s", "partition(10)", "42"],
  ["s", "partition(-3)", "0"],
  ["s", "partition(x)", "partition(x)"],
  ["s", "partition(-m)", "0"],
  ["s", "totient(1)", "1"],
  ["s", "totient(36)", "12"],
  ["s", "totient(x)", "totient(x)"],
  ["s", "reduced_totient(1)", "1"],
  ["s", "reduced_totient(16)", "4"],
  ["s", "reduced_totient(15)", "4"],
  ["s", "reduced_totient(x)", "reduced_totient(x)"],
  ["s", "mobius(1)", "1"],
  ["s", "mobius(6)", "1"],
  ["s", "mobius(12)", "0"],
  ["s", "mobius(7)", "-1"],
  ["s", "mobius(x)", "mobius(x)"],
  ["s", "mobius(4*m)", "0"],
  ["s", "mobius(m)", "mobius(m)"],
  ["s", "divisor_sigma(12)", "28"],
  ["s", "divisor_sigma(12, 0)", "6"],
  ["s", "divisor_sigma(12, 2)", "210"],
  ["s", "divisor_sigma(x)", "divisor_sigma(x)"],
  ["s", "divisor_sigma(12, x)", "(3**x + 1)*(2**(2*x) + 2**x + 1)"],
  ["s", "primenu(1)", "0"],
  ["s", "primenu(60)", "3"],
  ["s", "primenu(x)", "primenu(x)"],
  ["s", "primeomega(1)", "0"],
  ["s", "primeomega(60)", "4"],
  ["s", "primeomega(x)", "primeomega(x)"],
  ["s", "primepi(1)", "0"],
  ["s", "primepi(100)", "25"],
  ["s", "primepi(-5)", "0"],
  ["s", "primepi(x)", "primepi(x)"],
  ["s", "multigamma(x, 1)", "gamma(x)"],
  ["s", "multigamma(x, 2)", "sqrt(pi)*gamma(x)*gamma(x - 1/2)"],
  ["s", "multigamma(x, 3)", "pi**(3/2)*gamma(x)*gamma(x - 1)*gamma(x - 1/2)"],
  ["s", "multigamma(x, y)", "pi**(y*(y - 1)/4)*Product(gamma(-_k/2 + x + 1/2), (_k, 1, y))"],
  ["s", "multigamma(x, m)", "pi**(m*(m - 1)/4)*Product(gamma(-_k/2 + x + 1/2), (_k, 1, m))"],
  ["s", "frac(0)", "0"],
  ["s", "frac(n)", "0"],
  ["s", "frac(7/3)", "1/3"],
  ["s", "frac(-7/3)", "2/3"],
  ["s", "frac(pi)", "-3 + pi"],
  ["s", "frac(oo)", "AccumBounds(0, 1)"],
  ["s", "frac(x)", "frac(x)"],
  ["s", "frac(r)", "frac(r)"],
  ["s", "frac(I*r)", "I*frac(r)"],
  ["s", "frac(7/3 + 5*I/2)", "1/3 + I/2"],
  ["s", "frac(x + I*r)", "I*frac(r) + frac(x)"],
  ["s", "frac(I*x)", "frac(I*x)"],
  ["s", "frac(I)", "0"],
  ["s", "frac(r + I*pi)", "frac(r) + I*(-3 + pi)"],
  ["s", "euler(-1, x)", "-polygamma(0, x/2) + polygamma(0, x/2 + 1/2)"],
  ["s", "lucas(-5)", "-11"],
  ["s", "lucas(-4)", "7"],
  ["s", "frac(-oo)", "AccumBounds(0, 1)"],
  ["s", "frac(zoo)", "nan"],
  ["s", "frac(nan)", "nan"],
  ["s", "frac(3/2 + x)", "frac(x + 3/2)"],
  ["s", "mobius(n**2)", "mobius(n**2)"],
  ["s", "mobius(4*n)", "mobius(4*n)"],
  ["s", "bernoulli(5, x)", "x**5 - 5*x**4/2 + 5*x**3/3 - x/6"],
  ["s", "genocchi(0)", "0"],
  ["s", "genocchi(0, x)", "0"],
  ["s", "bell(1, x)", "x"],
  ["s", "tribonacci(3, x)", "x**4 + x"],
  ["s", "mobius((m + 1)**2)", "0"],
  ["s", "mobius(9*m)", "0"],
];
const y = new Sym('y');
const z = new Sym('z');

describe('binomial modulo prime powers, pure quadratics, ImageSet parameters', () => {
  it('match SymPy', async () => {
    const { binomialMod, solveset, roots } = await import('../../../src');
    expect(binomialMod(10n ** 18n, 10n ** 12n, 100003n ** 2n)).toBe(3744312326n);
    expect([binomialMod(100n, 37n, 1000n), binomialMod(50n, 20n, 97n)]).toEqual([600n, 49n]);
    const [y, c] = symbols('y c');
    expect(sstr(solveset(parse('exp(-y) - 3', { symbols: { y } } as never), y))).toBe('ImageSet(Lambda(_n, 2*_n*I*pi - log(3)), Integers)');
    expect(roots(parse('y**2 + c', { symbols: { y, c } } as never), y, { multiple: true }).map((e) => sstr(e))).toEqual(['sqrt(-c)', '-sqrt(-c)']); // SymPy: ordered() order
  });
});

describe('combinatorial numbers and number-theoretic functions (SymPy eval)', () => check(COMB_CASES));

describe('combinatorial: cases outside the table', () => {
  it('mobius of a symbolic product', () => {
    // SymPy returns 0 for mobius(m**2) and -1 for mobius(3*m) (m a positive integer); both
    // are wrong for some m (mobius(1**2) = 1, mobius(3*3) = 0), so they stay unevaluated
    expect(String(P('mobius(m**2)'))).toBe('mobius(m**2)');
    expect(String(P('mobius(3*m)'))).toBe('mobius(3*m)');
  });
  it('fibonacci(0, x) is an error', () => {
    // SymPy raises ValueError for the index 0 of the Fibonacci polynomials (the number fibonacci(0) is 0)
    expect(() => P('fibonacci(0, x)')).toThrow('Fibonacci polynomials are defined only for positive integer indices.');
    expect(String(P('fibonacci(0)'))).toBe('0');
  });
  it('Jacobi, Kronecker and Legendre symbols', () => {
    // SymPy jacobi_symbol / kronecker_symbol / legendre_symbol
    expect([[2n, 15n], [3n, 9n], [-1n, 7n], [1001n, 9907n]].map(([a, b]) => jacobiSymbol(a ?? 0n, b ?? 0n))).toEqual([1, 0, -1, -1]);
    expect(() => jacobiSymbol(3n, 8n)).toThrow(RangeError);
    expect(() => jacobiSymbol(3n, -5n)).toThrow(RangeError);
    const kr: [bigint, bigint][] = [[1n, 0n], [-1n, 0n], [2n, 0n], [3n, -5n], [-3n, -5n], [4n, 8n], [3n, 8n], [5n, 2n], [3n, 2n], [7n, 4n], [5n, 12n], [-5n, -12n], [6n, 1n]];
    expect(kr.map(([a, b]) => kroneckerSymbol(a, b))).toEqual([1, 1, 0, -1, 1, 0, -1, -1, -1, 1, -1, -1, 1]);
    expect(legendreSymbol(3, 7)).toBe(-1);
    expect(legendreSymbol(2, 7)).toBe(1);
    expect(() => legendreSymbol(2, 9)).toThrow(RangeError);
  });
  it('Motzkin and Andre numbers', () => {
    expect([1, 2, 5, 10].map(motzkin)).toEqual([1n, 1n, 9n, 835n]);
    expect(() => motzkin(0)).toThrow(RangeError);
    expect(motzkinNumbersInRange(0n, 100n)).toEqual([1n, 2n, 4n, 9n, 21n, 51n]);
    expect(motzkinNumbersInRange(5n, 100n)).toEqual([9n, 21n, 51n]);
    expect([isMotzkin(0n), isMotzkin(51n), isMotzkin(50n)]).toEqual([false, true, false]);
    expect([0, 1, 2, 5, 10].map(andre)).toEqual([1n, 1n, 1n, 16n, 50521n]);
    expect(() => andre(-1)).toThrow(RangeError);
  });
  it('binomial coefficients modulo m', () => {
    // binomial(n, k) % m in SymPy
    expect(binomialMod(5n, 7n, 11n)).toBe(0n);
    expect(binomialMod(5n, -1n, 11n)).toBe(0n);
    expect(binomialMod(20n, 7n, 1n)).toBe(0n);
    expect(binomialMod(50n, 20n, 8n)).toBe(0n);
    expect(binomialMod(50n, 20n, 1024n)).toBe(1016n);
    // a prime modulus above the table size and a square of a prime above 2000
    expect(binomialMod(10_000_003n, 12345n, 4_000_037n)).toBe(14185n);
    expect(binomialMod(30n, 12n, 3001n ** 2n)).toBe(5439216n);
    expect(binomialMod(100n, 30n, 211n ** 3n)).toBe(4935779n);
    expect(binomialMod(100n, 30n, 20_000_003n)).toBe(19868894n);
  });
  it('Carmichael numbers', () => {
    expect(findCarmichaelNumbersInRange(561, 3000)).toEqual([561n, 1105n, 1729n, 2465n, 2821n]);
    expect(findCarmichaelNumbersInRange(562n, sj.sympify(3000))).toEqual([1105n, 1729n, 2465n, 2821n]);
    expect(findFirstNCarmichaels(2)).toEqual([561n, 1105n]);
    expect(isCarmichael(561)).toBe(true);
    expect(() => isCarmichael(sj.Rational.of(1, 2))).toThrow(TypeError);
    expect(() => findCarmichaelNumbersInRange(10, 5)).toThrow(RangeError);
  });
});

describe('combinatorial numbers and polynomials', () => {
  it('incomplete Bell polynomials', () => {
    // SymPy bell(3, 2, (x, y)), bell(4, 2, (x, y, z)), bell(3, 4, (x,))
    expect(String(bell(3, 2, [x, y]))).toBe('3*x*y');
    expect(String(bell(4, 2, [x, y, z]))).toBe('4*x*z + 3*y**2');
    expect(String(bell(3, 4, [x]))).toBe('0');
    // SymPy: IndexError (too few symbols) and TypeError (symbolic k)
    expect(() => bell(3, 1, [x])).toThrow(RangeError);
    expect(() => bell(3, x, [y])).toThrow(TypeError);
  });
  it('domain errors like SymPy', () => {
    // SymPy raises ValueError for these
    expect(() => fibonacci(-1, x)).toThrow(RangeError);
    expect(() => mobius(0)).toThrow(RangeError);
    expect(() => mobius(-3)).toThrow(RangeError);
    expect(() => multigamma(x, 0)).toThrow(RangeError);
    expect(() => multigamma(x, S.Half)).toThrow(RangeError);
    expect(() => multigamma(x, -1)).toThrow(RangeError);
  });
  it('mobius of a product with a factor that is not a positive integer', () => {
    // SymPy leaves mobius(-4*n) unevaluated for a negative integer n (the factor -4 is negative)
    const n = new Sym('n', { integer: true, negative: true });
    expect(String(mobius(mul(-4, n)))).toBe('mobius(-4*n)');
    // 4*x is a positive integer for x = 1/2, where mobius(2) = -1: unevaluated (SymPy too)
    const xp = new Sym('x', { positive: true });
    expect(String(mobius(mul(4, xp)))).toBe('mobius(4*x)');
  });
  it('indices beyond the evaluation limit stay unevaluated', () => {
    // SymPy computes these (a degree-5001 polynomial and 5000-digit numbers); symjs keeps
    // indices above 5000 unevaluated. bernoulli of an odd index above 1 is 0 in both.
    expect(String(bernoulli(5001, x))).toBe('bernoulli(5001, x)');
    expect(String(bernoulli(5002))).toBe('bernoulli(5002)');
    expect(String(bernoulli(5003))).toBe('0');
    expect(String(euler(5001, x))).toBe('euler(5001, x)');
    expect(String(euler(5002))).toBe('euler(5002)');
  });
  it('frac of an imaginary term whose imaginary part contains I', () => {
    // SymPy frac(I*Abs(x + I))
    expect(String(frac(mul(S.I, abs(add(x, S.I)))))).toBe('frac(I*Abs(x + I))');
  });
  it('binomial coefficients modulo a composite modulus', () => {
    // Python math.comb(10, 4) % 12, comb(30, 7) % 60, comb(100, 50) % 1001
    expect(binomialMod(10n, 4n, 12n)).toBe(6n);
    expect(binomialMod(30n, 7n, 60n)).toBe(2035800n % 60n);
    expect(binomialMod(100n, 50n, 1001n)).toBe(100891344545564193334812497256n % 1001n);
  });
});

describe('binomial_mod of SymPy Integers', () => {
  it('accepts integers of any kind', () => {
    expect(binomialMod(sj.Rational.of(10n), 2, 6)).toBe(3n);
  });
});

it('counts multiset combinations, permutations, derangements and partitions', () => {
  expect([sj.nC(3, 2), sj.nC('abc', 2), sj.nC('aab', 2), sj.nC('aabc', undefined, { replacement: true })]).toEqual([3n, 3n, 2n, 35n]);
  expect([sj.nP(3, 2), sj.nP('aab', 2), sj.nP([1, 2, 2], 2), sj.nP('aabc', undefined, { replacement: true })]).toEqual([6n, 3n, 3n, 121n]);
  expect(sj.nC(sj.Rational.of(4))).toBe(16n);
  expect(sj.nP(3n)).toBe(16n);
  expect(sj.nC(new Map([['a', 2], ['b', 1], ['c', 0]]), 2)).toBe(2n);
  expect(sj.nP(new Map([['a', 2], ['b', 1]]), 2)).toBe(3n);
  expect(sj.nP(0, 2, { replacement: true })).toBe(0n);
  expect(sj.nC(2, 3)).toBe(0n);
  expect(() => sj.nC(-1)).toThrow(RangeError);
  expect(() => sj.nP(1, -1)).toThrow(RangeError);
  expect(() => sj.nC(2n ** 60n)).toThrow(RangeError);
  expect(sj.nD('abc')).toBe(2n);
  expect(sj.nD('1111222233', { brute: true })).toBe(44n);
  expect(sj.nD('a')).toBe(0n);
  expect(sj.nD('')).toBe(0n);
  expect(sj.nD('aaab')).toBe(0n);
  expect(sj.nD(undefined, { n: 4 })).toBe(9n);
  expect(sj.nD(undefined, { m: [1, 1, 1] })).toBe(2n);
  expect(sj.nD(undefined, { m: new Map([[1, 3]]) })).toBe(2n);
  expect(() => sj.nD(undefined, { m: new Map([[-1, sj.symbol('x')]]) })).toThrow(RangeError);
  expect(sj.nD(new Map([['a', 2], ['b', 2]]))).toBe(1n);
  expect(() => sj.nD()).toThrow(RangeError);
  expect(() => sj.nD('abc', { n: 3 })).toThrow(RangeError);
  expect(() => sj.nD(3)).toThrow(TypeError);
  expect(() => sj.nD(3n)).toThrow(TypeError);
  expect(() => sj.nD(sj.Rational.of(3))).toThrow(TypeError);
  expect(sj.nT('1111')).toBe(5n);
  expect(sj.nT(5)).toBe(7n);
  expect([1,2,3,4,5,6].map((k) => sj.nT('aabbc', k))).toEqual([1n,8n,11n,5n,1n,0n]);
  expect([sj.nT(0), sj.nT('',0), sj.nT('',2)]).toEqual([1n,1n,0n]);
  expect(sj.stirling(5, 3, 2)).toBe(7n);
  expect(sj.stirling(5, 1, 2)).toBe(0n);
  expect(sj.stirling(0, 0, 1)).toBe(1n);
  expect(sj.stirling(2, 2, 3)).toBe(1n);
  expect(sj.stirling(2, 2, 4)).toBe(1n);
  expect(sj.stirling(3, 4)).toBe(0n);
  expect(sj.stirling(0, 0, 0)).toBe(1n);
  expect([0,1,2,3,4].map((k) => sj.stirling(4,k,undefined,{kind:1}))).toEqual([0n,6n,11n,6n,1n]);
  expect([0,1,2,3,4].map((k) => sj.stirling(4,k,undefined,{signed:true}))).toEqual([0n,-6n,11n,-6n,1n]);
  expect(sj.stirling(5,3,undefined,{kind:2})).toBe(25n);
  expect(() => sj.stirling(4,2,undefined,{kind:3})).toThrow(RangeError);
});

it('evaluates unitary divisor sums with symbolic powers and validates their domain', () => {
  expect([[18,0],[74,1],[36,3]].map(([n,k]) => String(sj.udivisorSigma(n!,k!)))).toEqual(['4','114','47450']);
  expect(String(sj.udivisorSigma(111))).toBe('152');
  expect(String(sj.udivisorSigma(1))).toBe('1');
  const k = sj.symbol('k', {integer:true, nonnegative:true});
  expect(String(sj.udivisorSigma(12,k))).toBe(String(sj.mul(sj.add(1,sj.pow(2,sj.mul(2,k))), sj.add(1,sj.pow(3,k)))));
  expect(String(sj.udivisorSigma(x))).toBe('udivisor_sigma(x)');
  expect(() => sj.udivisorSigma(sj.Rational.of(1,2))).toThrow(TypeError);
  expect(() => sj.udivisorSigma(2,sj.Rational.of(1,2))).toThrow(TypeError);
  expect(() => sj.udivisorSigma(0)).toThrow(RangeError);
  expect(() => sj.udivisorSigma(2,-1)).toThrow(RangeError);
});

describe('comparisons of floor, ceiling and frac (SymPy test_integers)', () => {
  const y = sj.symbol('y', { real: true });
  const x = sj.symbol('x');
  const n = sj.symbol('n', { integer: true });
  const b = sj.symbol('b', { real: true, integer: false });
  const p = sj.symbol('p', { positive: true });
  const r = sj.symbol('r', { real: true });
  const s = (e: sj.Expr): string => sj.sstr(e);
  const { floor, ceiling, Lt, Le, Gt, Ge, Eq, Ne, oo } = sj;

  it('compares floor(y) through its argument', () => {
    expect(s(Le(floor(y), n))).toBe('y < n + 1');
    expect(s(Gt(floor(y), n))).toBe('y >= n + 1');
    expect(s(Ge(floor(y), n))).toBe('y >= n');
    expect(s(Lt(floor(y), n))).toBe('y < n');
    expect(s(Le(floor(y), 5.5))).toBe('y < 6');
    expect(s(Lt(floor(y), 2.9))).toBe('y < 3');
    // an integer-valued Float: floor(y) <= 5.0 means y < 6
    expect(s(Le(floor(y), sj.float(5)))).toBe('y < 6');
    expect(Le(floor(y), y)).toBe(S.true);
    expect(Gt(floor(y), y)).toBe(S.false);
    expect(Lt(floor(b), b)).toBe(S.true);
    expect(Ge(floor(b), b)).toBe(S.false);
    expect(s(Lt(floor(y), y))).toBe('floor(y) < y');
    expect(s(Ge(floor(y), y))).toBe('floor(y) >= y');
    expect(Lt(floor(y), oo)).toBe(S.true);
    expect(Ge(floor(y), sj.S.NegativeInfinity)).toBe(S.true);
    expect(s(Le(floor(x), x))).toBe('floor(x) <= x');
  });

  it('compares ceiling(y) through its argument', () => {
    expect(s(Lt(ceiling(y), n))).toBe('y <= n - 1');
    expect(s(Ge(ceiling(y), n))).toBe('y > n - 1');
    expect(s(Gt(ceiling(y), n))).toBe('y > n');
    expect(s(Le(ceiling(y), n))).toBe('y <= n');
    expect(s(Ge(ceiling(y), -3.2))).toBe('y > -4');
    expect(Ge(ceiling(y), y)).toBe(S.true);
    expect(Lt(ceiling(y), y)).toBe(S.false);
    expect(Gt(ceiling(b), b)).toBe(S.true);
    expect(Le(ceiling(b), b)).toBe(S.false);
    expect(s(Gt(ceiling(y), y))).toBe('ceiling(y) > y');
    expect(s(Le(ceiling(y), y))).toBe('ceiling(y) <= y');
    expect(Le(ceiling(y), oo)).toBe(S.true);
    expect(Gt(ceiling(y), sj.S.NegativeInfinity)).toBe(S.true);
  });

  it('bounds frac(r) by 0 and 1', () => {
    expect(Ge(frac(r), 0)).toBe(S.true);
    expect(Ge(frac(r), 1)).toBe(S.false);
    expect(s(Ge(frac(r), p))).toBe('frac(r) >= p');
    expect(Gt(frac(r), oo)).toBe(S.false);
    expect(Gt(frac(r), -1)).toBe(S.true);
    expect(s(Gt(frac(r), 0))).toBe('frac(r) > 0');
    expect(Le(frac(r), -1)).toBe(S.false);
    expect(Le(frac(r), sj.symbol('k', { integer: true, positive: true }))).toBe(S.true);
    expect(s(Le(frac(r), 0))).toBe('frac(r) <= 0');
    expect(Lt(frac(r), 0)).toBe(S.false);
    expect(Lt(frac(r), 1)).toBe(S.true);
    expect(s(Lt(frac(r), p))).toBe('frac(r) < p');
    expect(s(Lt(frac(x), 0))).toBe('frac(x) < 0');
  });

  it('decides equalities through the other forms of floor, ceiling and frac', () => {
    expect(Eq(floor(y), sj.sub(y, frac(y)))).toBe(S.true);
    expect(Eq(floor(y), mul(-1, ceiling(mul(-1, y))))).toBe(S.true);
    expect(Eq(ceiling(y), sj.add(y, frac(mul(-1, y))))).toBe(S.true);
    expect(Ne(ceiling(y), mul(-1, floor(mul(-1, y))))).toBe(S.false);
    expect(Eq(frac(y), sj.sub(y, floor(y)))).toBe(S.true);
    expect(Eq(sj.sub(y, floor(y)), frac(y))).toBe(S.true);
    expect(Eq(frac(r), sj.sqrt(2))).toBe(S.false);
    expect(Eq(floor(y), sj.add(sj.sub(y, frac(y)), 1))).toBe(S.false);
    expect(Eq(frac(r), -1)).toBe(S.false);
    expect(s(Eq(frac(r), p))).toBe('Eq(frac(r), p)');
    expect(Eq(floor(sj.Rational.of(1n, 2n)), 1)).toBe(S.false);
    expect(s(Eq(floor(y), x))).toBe('Eq(floor(y), x)');
    expect(s(Eq(x, sj.add(x, 1)))).toBe('False');
  });
});

it('validates arithmetic function domains and evaluates prime arguments', () => {
  const p = new sj.Sym('p', { prime: true });
  const noPositive = new sj.Sym('m', { positive: false });
  for (const f of [sj.totient, sj.reducedTotient, sj.mobius, sj.primenu, sj.primeomega, sj.divisorSigma, sj.udivisorSigma]) {
    expect(() => f(noPositive)).toThrow(RangeError);
    expect(() => f(sj.rational(3, 2))).toThrow(TypeError);
    expect(() => f(0)).toThrow(RangeError);
  }
  expect(sj.totient(p).equals(add(p, -1))).toBe(true);
  expect(sj.reducedTotient(p).equals(add(p, -1))).toBe(true);
  expect(sj.mobius(p)).toEqual(sj.rational(-1));
  expect(sj.primenu(p)).toBe(S.One);
  expect(sj.primeomega(p)).toBe(S.One);
  expect(sj.divisorSigma(p, x).equals(add(1, sj.pow(p, x)))).toBe(true);
  expect(sj.udivisorSigma(p, x).equals(add(1, sj.pow(p, x)))).toBe(true);
  expect(sj.divisorSigma(1, x)).toBe(S.One);
  expect(() => sj.divisorSigma(2, -1)).toThrow(RangeError);
  expect(() => sj.divisorSigma(2, sj.rational(1, 2))).toThrow(TypeError);
  expect(sj.divisorSigma(4, x).equals(add(1, sj.pow(2, x), sj.pow(2, mul(2, x))))).toBe(true);
});

it('accepts prime factorizations as Map inputs', () => {
  const factors = new Map([[2n, 3n], [17n, 1n], [19n, 2n]]);
  expect(sj.totient(factors)).toEqual(sj.rational(21888));
  expect(sj.reducedTotient(factors)).toEqual(sj.rational(2736));
  // (compared by value: deep equality would also compare the lazily cached fields of the shared S.One)
  expect(sj.totient(new Map()).equals(S.One)).toBe(true);
});

it('counts primes for real inputs without trial division to the argument', () => {
  expect(sj.primepi(sj.rational(101, 2))).toEqual(sj.rational(15));
  expect(sj.primepi(new sj.Float(50.5))).toEqual(sj.rational(15));
  expect(sj.primepi(100000000)).toEqual(sj.rational(5761455));
  expect(sj.primepi(S.Infinity)).toBe(S.Infinity);
  expect(sj.primepi(S.NegativeInfinity)).toBe(S.Zero);
  expect(() => sj.primepi(S.I)).toThrow(TypeError);
  expect(sj.primepi(x)).toBeInstanceOf(sj.Fn);
});

it('validates Motzkin bounds and combinatorial indices', () => {
  expect(() => sj.firstMotzkins(-1)).toThrow(RangeError);
  expect(() => sj.firstMotzkins(1.5)).toThrow(RangeError);
  expect(() => sj.motzkinNumbersInRange(-1n, 3n)).toThrow(RangeError);
  expect(() => sj.motzkinNumbersInRange(5n, 3n)).toThrow(RangeError);
  expect(() => sj.bell(-1)).toThrow(RangeError);
  expect(sj.bell(S.Infinity)).toBe(S.Infinity);
  expect(() => sj.bell(S.Infinity, x)).toThrow(RangeError);
  expect(() => sj.bell(sj.rational(1, 2))).toThrow(RangeError);
  expect(() => sj.partition(sj.rational(1, 2))).toThrow(TypeError);
  expect(() => sj.tribonacci(-1)).toThrow(RangeError);
  expect(sj.tribonacci(S.Infinity)).toBe(S.Infinity);
  expect(sj.bernoulli(x, 1).equals(sj.bernoulli(x))).toBe(true);
  const n = new sj.Sym('n', { integer: true, positive: true });
  expect(sj.bernoulli(add(mul(2, n), 1))).toBe(S.Zero);
  expect(sj.euler(add(mul(2, n), 1))).toBe(S.Zero);
});

it('recognizes positive odd Euler indices and impossible partition counts', () => {
  expect(sj.euler(new sj.Sym('odd', { odd: true, positive: true }))).toBe(S.Zero);
  expect(sj.nT(0, -1)).toBe(0n);
  expect(sj.nT([], -1)).toBe(0n);
});

it('requires a positive modulus in binomial_mod (SymPy ValueError)', () => {
  expect(() => binomialMod(2, 1, -1)).toThrow(RangeError);
  expect(() => binomialMod(2, 1, 0)).toThrow(RangeError);
});

describe('floor and ceiling against their argument', () => {
  const r = sj.symbol('r', { real: true });
  const q = sj.symbol('q', { real: true, noninteger: true });
  it('orders them, strictly for a noninteger', () => {
    expect(sj.Le(sj.floor(r), r)).toBe(S.true);
    expect(sj.Ge(sj.ceiling(r), r)).toBe(S.true);
    expect(sj.Gt(sj.floor(r), r)).toBe(S.false);
    expect(sj.Lt(sj.ceiling(r), r)).toBe(S.false);
    expect(String(sj.Lt(sj.floor(r), r))).toBe('floor(r) < r');
    expect(String(sj.Ge(sj.floor(r), r))).toBe('floor(r) >= r');
    expect(String(sj.Le(sj.ceiling(r), r))).toBe('ceiling(r) <= r');
    expect(sj.Ge(sj.floor(q), q)).toBe(S.false);
    expect(sj.Le(sj.ceiling(q), q)).toBe(S.false);
    expect(sj.Lt(sj.floor(r), sj.oo)).toBe(S.true);
  });
});

it('nT counts no partitions into more blocks than items or into none', () => {
  expect(sj.nT(3, 5)).toBe(0n);
  expect(sj.nT(3, 0)).toBe(0n);
  expect(sj.nT(4, -1)).toBe(0n);
});
