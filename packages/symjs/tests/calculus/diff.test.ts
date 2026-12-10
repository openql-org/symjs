// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/calculus/diff.ts.
// Differentiation: diff and Derivative. Expected values are SymPy 1.14's.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import {
  Derivative,
  type Expr,
  I,
  Limit,
  Lt,
  Product,
  diff,
  exp,
  floor,
  log,
  mul,
  pow,
  rational,
  sin,
  str,
  symbols,
} from '../../src';
import { orderUnreduced } from '../../src/calculus/diff';
import { cast } from '../../src/core/guard';
import { Integral, Order } from '../../src/core/nodes';
import { ExtensionExpr } from '../../src/core/nodes';

const [x, y, k, n, h] = symbols('x y k n h');

it('differentiates nested discrete limits and retains matrix derivatives', () => {
  const a = sj.symbol('a');
  const nested = sj.Sum(x.mul(y), [x, 1, 3], [a, 2, 5]);
  expect(String(sj.doit(diff(nested, y)))).toBe('24');
  expect(String(diff(new Integral([x, x, sj.S.Zero, sj.S.One]), x))).toBe('0');
  const A = sj.MatrixSymbol('A', 2, 2);
  expect(String(diff(A, A))).toBe('PermuteDims(ArrayTensorProduct(I, I), (3)(1 2))');
  expect(diff(A, A, 0)).toBe(A);
  class Unknown extends ExtensionExpr {
    constructor(args: readonly sj.Expr[]) { super('Unknown', args); }
    withArgs(args: readonly sj.Expr[]): sj.Expr { return new Unknown(args); }
  }
  expect(() => diff(new Unknown([x]), x)).toThrow(sj.NotImplementedError);
});

const r = sj.symbol('r', { real: true });
const f = sj.SymFunction('f');
const g = sj.SymFunction('g');
const P = (s: string): sj.Expr => sj.parse(s, { symbols: [x, y, k, n, h, r] });
const s = (e: unknown): string => String(e);

const s2 = (e: unknown): string => str(e as Expr);

describe('diff', () => {
  it('differentiates', () => {
    expect(diff(pow(x, 3), x).toString()).toBe('3*x**2');
    expect(diff(sin(mul(2, x)), x).toString()).toBe('2*cos(2*x)');
    expect(diff(exp(mul(I, x)), x).toString()).toBe('I*exp(I*x)');
    expect(diff(mul(x, log(x)), x).toString()).toBe('log(x) + 1');
    expect(diff(pow(x, 4), x, 2).toString()).toBe('12*x**2');
    expect(diff(pow(2, x), x).toString()).toBe('2**x*log(2)');
  });
});

describe('diff (SymPy diff)', () => {
  it.each([
    ['asin(x)', '1/sqrt(1 - x**2)'],
    ['acos(x)', '-1/sqrt(1 - x**2)'],
    ['atan(x)', '1/(x**2 + 1)'],
    ['sinh(x)', 'cosh(x)'],
    ['cosh(x)', 'sinh(x)'],
    ['tanh(x)', '1 - tanh(x)**2'],
    ['tan(x)', 'tan(x)**2 + 1'],
    ['log(x)', '1/x'],
    ['2**x', '2**x*log(2)'],
    ['x**x', 'x**x*(log(x) + 1)'],
    ['exp(x**2)', '2*x*exp(x**2)'],
  ])('d/dx %s', (e, expected) => {
    expect(s(sj.diff(P(e), x))).toBe(expected);
  });

  it('differentiates conjugate, re, im and Abs', () => {
    expect(s(sj.diff(sj.Abs(sj.add(sj.pow(r, 2), 1)), r))).toBe('2*r');
    expect(s(sj.diff(sj.conjugate(sj.pow(r, 2)), r))).toBe('2*r');
    expect(s(sj.diff(sj.re(sj.mul(r, sj.I)), r))).toBe('0');
    expect(s(sj.diff(sj.im(sj.mul(r, sj.I)), r))).toBe('1');
    // conjugate is not holomorphic: Derivative(conjugate(x), x) stays unevaluated for a variable that may be complex
    expect(s(sj.diff(sj.conjugate(sj.sin(x)), x))).toBe('cos(conjugate(x))*Derivative(conjugate(x), x)');
    expect(s(sj.diff(sj.re(x), x))).toBe('Derivative(re(x), x)');
    // SymPy Abs._eval_derivative: (re(u)*re(u)' + im(u)*im(u)')*sign(u)/u; SymPy also expands re(sin(x)) and
    // im(sin(x)) (sin(re(x))*cosh(im(x)) and cos(re(x))*sinh(im(x))), the same value
    expect(s(sj.diff(sj.Abs(x), x))).toBe('(re(x)*Derivative(re(x), x) + im(x)*Derivative(im(x), x))*sign(x)/x');
    expect(s(sj.diff(sj.Abs(sj.sin(x)), x))).toBe('(re(sin(x))*Derivative(re(sin(x)), x) + im(sin(x))*Derivative(im(sin(x)), x))*sign(sin(x))/sin(x)');
    // a real or imaginary argument: u'*sign(conjugate(u))
    expect(s(sj.diff(sj.Abs(sj.sin(r)), r))).toBe('cos(r)*sign(sin(r))');
    expect(s(sj.diff(sj.Abs(sj.mul(sj.I, r)), r))).toBe('sign(r)');
    expect(s(sj.diff(sj.conjugate(f(r)), r))).toBe('conjugate(Derivative(f(r), r))');
    expect(s(sj.diff(sj.re(f(r)), r))).toBe('re(Derivative(f(r), r))');
    expect(s(sj.diff(sj.im(f(r)), r))).toBe('im(Derivative(f(r), r))');
  });
  it('uses the axis of the differentiation variable for real and imaginary components', () => {
    const real = sj.symbol('r', { real: true });
    const imaginary = sj.symbol('y', { imaginary: true });
    expect(diff(sj.fn('re', [mul(I, real)], { evaluate: false }), real).equals(sj.S.Zero)).toBe(true);
    expect(diff(sj.fn('im', [imaginary], { evaluate: false }), imaginary).equals(mul(-1, I))).toBe(true);
    expect(diff(sj.fn('conjugate', [imaginary], { evaluate: false }), imaginary).equals(sj.S.NegOne)).toBe(true);
    expect(sj.fdiff(sj.abs(x)).equals(sj.sign(x))).toBe(true);
    expect(diff(sj.fn('re', [imaginary], { evaluate: false }), imaginary).equals(sj.S.Zero)).toBe(true);
    expect(diff(sj.Sum(x, [x, 1, 5]), x).equals(sj.S.Zero)).toBe(true);
  });

  it('differentiates undefined functions, derivatives, sums and piecewise functions', () => {
    expect(s(sj.diff(f(g(x)), x))).toBe('Derivative(f(g(x)), g(x))*Derivative(g(x), x)');
    expect(s(sj.diff(f(x, y), x))).toBe('Derivative(f(x, y), x)');
    expect(s(sj.diff(sj.diff(f(x), x), y))).toBe('0');
    expect(s(sj.diff(sj.diff(f(x), x), x))).toBe('Derivative(f(x), (x, 2))');
    expect(s(sj.diff(sj.Sum(sj.mul(sj.pow(x, k), y), [k, 0, n]), y))).toBe('Sum(x**k, (k, 0, n))');
    expect(s(sj.diff(sj.Sum(sj.pow(x, k), [k, 0, n]), n))).toBe('Derivative(Sum(x**k, (k, 0, n)), n)');
    expect(s(sj.diff(sj.Piecewise([sj.pow(x, 2), sj.Gt(x, 0)], [x, true]), x))).toBe('Piecewise((2*x, x > 0), (1, True))');
    expect(s(sj.diff(x, x, 0))).toBe('x');
    expect(s(sj.diff(f(sj.add(x, 1)), x))).toBe('Subs(Derivative(f(_xi_1), _xi_1), _xi_1, x + 1)');
    expect(s(sj.diff(f(sj.add(x, 1), sj.mul(2, x)), x))).toBe(
      'Subs(Derivative(f(_xi_1, 2*x), _xi_1), _xi_1, x + 1) + 2*Subs(Derivative(f(x + 1, _xi_2), _xi_2), _xi_2, 2*x)',
    );
  });

  it('keeps derivatives it does not know unevaluated', () => {
    expect(s(sj.diff(sj.parse('floor(x)', { symbols: [x] }), x))).toBe('Derivative(floor(x), x)');
    expect(s(sj.diff(sj.parse('ceiling(x)', { symbols: [x] }), x))).toBe('Derivative(ceiling(x), x)');
    expect(s(sj.diff(sj.parse('sign(x)', { symbols: [x] }), x))).toBe('Derivative(sign(x), x)');
    // floor and ceiling of another argument follow the chain rule (SymPy 1.14)
    expect(s(sj.diff(sj.parse('floor(x**2)', { symbols: [x] }), x))).toBe('2*x*Subs(Derivative(floor(_xi_1), _xi_1), _xi_1, x**2)');
    // the derivative formula of sign is registered with DiracDelta (integrals/transforms/delta)
    expect(s(sj.diff(sj.parse('sign(r)', { symbols: [r] }), r))).toBe('2*DiracDelta(r)');
    expect(s(sj.diff(sj.parse('arg(r)', { symbols: [r] }), r))).toBe('0');
    // SymPy 1.14: (re(x)*Derivative(im(x), x) - im(x)*Derivative(re(x), x))/(re(x)**2 + im(x)**2)
    expect(s(sj.diff(sj.parse('arg(x)', { symbols: [x] }), x))).toBe('Derivative(arg(x), x)');
  });

  it('differentiates integrals (Leibniz rule)', () => {
    const I = (...a: sj.ExprLike[]): sj.Expr => new Integral(a.map((v) => sj.sympify(v)));
    expect(s(sj.diff(I(sj.mul(x, y), y, 0, x), x))).toBe('x**2 + Integral(y, (y, 0, x))');
    expect(s(sj.diff(I(sj.mul(x, y), y, x), x))).toBe('x**2 + Integral(y, (y, x))');
    expect(s(sj.diff(I(f(y), y, x, 1), x))).toBe('-f(x)');
    expect(s(sj.diff(I(I(f(y), y), y, x), x))).toBe('Integral(f(y), (y, x))');
    expect(s(sj.diff(I(sj.mul(x, y), y), x))).toBe('Integral(y, y)');
    expect(s(sj.diff(I(f(y), y, 0, 1), x))).toBe('0');
  });

  it('differentiates with respect to functions and derivatives', () => {
    expect(s(sj.diff(sj.pow(f(x), 2), f(x)))).toBe('2*f(x)');
    expect(s(sj.diff(sj.mul(f(x), g(x)), f(x)))).toBe('g(x)');
    expect(s(sj.diff(sj.pow(sj.diff(f(x), x), 2), sj.diff(f(x), x)))).toBe('2*Derivative(f(x), x)');
    expect(s(sj.diff(sj.pow(f(x), 2), f(x), 2))).toBe('2');
  });

  it('differentiates with respect to matrix elements', () => {
    const X = sj.MatrixSymbol('X', 2, 2);
    const Z = sj.MatrixSymbol('Z', n, n);
    expect(s(sj.diff(sj.Trace(X), X.at(0, 0)))).toBe('1');
    expect(s(sj.diff(sj.Trace(X), X.at(0, 1)))).toBe('0');
    expect(s(sj.diff(sj.mul(X.at(0, 0), X.at(1, 1)), X.at(0, 0)))).toBe('X[1, 1]');
    expect(s(sj.diff(sj.Determinant(X), X.at(0, 0)))).toBe('Derivative(Determinant(X), X[0, 0])');
    expect(s(sj.diff(X.asExplicit().det(), X.at(0, 0)))).toBe('X[1, 1]');
    expect(s(sj.diff(X.at(0, 1), X.at(0, 0)))).toBe('0');
    expect(s(sj.diff(Z.at(0, 1), Z.at(0, 0)))).toBe('0');
    expect(s(sj.diff(cast(sj.MatMul(X, X), sj.MatrixExpr).at(0, 0), X.at(0, 0)))).toBe('2*X[0, 0]');
    expect(s(sj.diff(sj.Trace(sj.MatMul(X, X)), X.at(0, 1)))).toBe('2*X[1, 0]');
    expect(s(sj.diff(sj.pow(X.at(0, 0), 3), X.at(0, 0), 2))).toBe('6*X[0, 0]');
    expect(s(sj.diff(sj.Trace(Z), Z.at(0, 0)))).toBe('Sum(KroneckerDelta(0, i, (0, n - 1)), (i, 0, n - 1))');
  });
});

describe('diff', () => {
  it('differentiates derivatives, integrals and unevaluated objects', () => {
    expect(s2(diff(Derivative(f(y), y), x))).toBe('0');
    expect(s2(diff(Derivative(f(mul(x, y)), y), x))).toBe('x*y*Subs(Derivative(f(_xi_1), (_xi_1, 2)), _xi_1, x*y) + Subs(Derivative(f(_xi_1), _xi_1), _xi_1, x*y)');
    expect(s2(diff(Derivative(mul(x, f(x)), x), x))).toBe('x*Derivative(f(x), (x, 2)) + 2*Derivative(f(x), x)');
    // Derivative(floor(x*y), y) is evaluated through Subs, as in SymPy; one that stays unevaluated gets x appended
    expect(s2(diff(Derivative(floor(mul(x, y)), y), x))).toBe('x*y*Subs(Derivative(floor(_xi_1), (_xi_1, 2)), _xi_1, x*y) + Subs(Derivative(floor(_xi_1), _xi_1), _xi_1, x*y)');
    expect(s2(diff(Derivative(sj.sign(mul(x, y)), x), y))).toBe('Derivative(sign(x*y), x, y)');
    expect(s2(diff(new Integral([f(x), x]), x))).toBe('f(x)');
    expect(s2(diff(new Integral([pow(x, 2), x, rational(0), x]), x))).toBe('x**2');
    expect(s2(diff(new Integral([mul(x, y), y, rational(0), rational(1)]), x))).toBe('Integral(y, (y, 0, 1))');
    expect(s2(diff(Lt(x, 1), x))).toBe('Derivative(x < 1, x)');
    expect(s2(diff(new Limit([mul(sin(mul(x, y)), pow(y, -1)), y, rational(0)], '+'), x))).toBe("Derivative(Limit(sin(x*y)/y, y, 0, dir='+'), x)");
    // SymPy: Sum(_h*Product(k*x, (k, 1, _h - 1))*Product(k*x, (k, _h + 1, n)), (_h, 1, n))
    expect(sj.doit(diff(Product(mul(x, k), [k, 1, 3]), x)).toString()).toBe('18*x**2');
    expect(() => diff(x, x, -1)).toThrow(RangeError);
    expect(() => diff(x, x, 1.5)).toThrow(RangeError);
  });
  it('merges the variables of an evaluated derivative', () => {
    expect(s2(diff(diff(diff(f(x, y), x), y), x))).toBe('Derivative(f(x, y), (x, 2), y)');
    const [z] = symbols('z');
    expect(s2(diff(diff(diff(f(x, y, z), z), y), x))).toBe('Derivative(f(x, y, z), x, y, z)');
    expect(s2(diff(diff(diff(f(x, y, z), x), y), z))).toBe('Derivative(f(x, y, z), x, y, z)');
    // two symbols named x (one real): sorted by name, so the order is kept
    const [xr] = symbols('x', { real: true });
    expect(s2(diff(diff(f(x, xr as Expr), x), xr as Expr))).toBe('Derivative(f(x, x), x, x)');
  });
});

describe('diff of an Order (SymPy Order._eval_derivative)', () => {
  it('differentiates the expression and reduces it to its leading term', () => {
    const [x, y] = sj.symbols('x y');
    expect(String(sj.diff(sj.O(x), x))).toBe('O(1)');
    expect(String(sj.diff(sj.O(sj.parse('x**2')), x))).toBe('O(x)');
    expect(String(sj.diff(sj.parse('O(x*y, x, y)'), x))).toBe('O(y, x, y)');
    expect(String(sj.diff(sj.parse('O(1/x, (x, oo))'), x))).toBe('O(x**(-2), (x, oo))');
    expect(String(sj.diff(sj.O(y), x))).toBe('0');
  });
});

describe('diff of an Order with a constant expression', () => {
  it('is 0, and an Order without variables keeps them implicit', () => {
    const [x] = sj.symbols('x');
    // SymPy 1.14 prints O(0, (x, oo)), which is 0
    expect(String(sj.diff(sj.parse('O(1, (x, oo))'), x))).toBe('0');
    expect(String(sj.diff(new Order([sj.parse('x**2')]), x))).toBe('O(x)');
  });
});

describe('diff of an Order without the series module', () => {
  it('keeps the Order unreduced', () => {
    const [x] = sj.symbols('x');
    expect(String(orderUnreduced(sj.parse('2*x'), [x], sj.S.Zero))).toBe(String(new Order([sj.parse('2*x'), x, sj.S.Zero])));
    expect(new Order([x]).key).toBe(orderUnreduced(x, [], sj.S.Zero).key);
  });
});

describe('fdiff', () => {
  // SymPy Function.fdiff(argindex)
  it('is a method of function applications and throws ArgumentIndexError outside the arguments', () => {
    const [n, a, b] = sj.symbols('n a b');
    expect(sj.exp(x).fdiff()).toEqual(sj.exp(x));
    expect(() => sj.exp(x).fdiff(2)).toThrow(sj.ArgumentIndexError);
    expect(String(sj.sin(x).fdiff())).toBe('cos(x)');
    expect(String(f(x, y).fdiff(2))).toBe(String(sj.fdiff(f(x, y), 2)));
    expect(() => sj.fdiff(sj.jacobi(n, a, b, x), 5)).toThrow(sj.ArgumentIndexError);
    expect(() => sj.sin(x).fdiff(2)).toThrow(RangeError);
  });
  const [x, y] = sj.symbols('x y');
  const f = sj.SymFunction('f');
  const P = (s: string) => sj.parse(s, { locals: { DiracDelta: sj.DiracDelta, Heaviside: sj.Heaviside, f } as never });
  it('differentiates with respect to an argument', () => {
    expect(String(sj.fdiff(P('DiracDelta(x)')))).toBe('DiracDelta(x, 1)');
    expect(String(sj.fdiff(P('DiracDelta(x**2 - 1)')))).toBe('DiracDelta(x**2 - 1, 1)');
    expect(String(sj.fdiff(P('Heaviside(x)')))).toBe('DiracDelta(x)');
    expect(String(sj.fdiff(P('sin(x**2)')))).toBe('cos(x**2)');
  });
  it('keeps derivatives without a closed form unevaluated', () => {
    expect(String(sj.fdiff(f(x)))).toBe('Derivative(f(x), x)');
    expect(String(sj.fdiff(f(x, y), 2))).toBe('Derivative(f(x, y), y)');
    expect(String(sj.fdiff(f(P('x**2'))))).toBe('Subs(Derivative(f(_xi_1), _xi_1), _xi_1, x**2)');
    expect(String(sj.fdiff(f(x, x), 1))).toBe('Subs(Derivative(f(_xi_1, x), _xi_1), _xi_1, x)');
  });
  it('rejects other expressions and invalid argument indices', () => {
    // SymPy: ArgumentIndexError
    expect(() => sj.fdiff(P('sin(x)'), 2)).toThrow(RangeError);
    expect(() => sj.fdiff(P('sin(x)'), 0)).toThrow(RangeError);
    expect(() => sj.fdiff(P('sin(x)'), 1.5)).toThrow(RangeError);
    expect(() => sj.fdiff(P('x + 1'))).toThrow(TypeError);
  });
});

describe('partial derivatives without a formula', () => {
  it('keeps the derivative unevaluated', () => {
    const x = new sj.Sym('x');
    expect(sj.sstr(sj.diff(sj.sign(x), x))).toBe('Derivative(sign(x), x)');
    expect(sj.sstr(sj.diff(sj.sign(sj.add(x, 1)), x))).toBe('Derivative(sign(x + 1), x)');
  });
});

it('validates differentiation variables before evaluating a derivative', () => {
  for (const v of [rational(2), rational(1, 2), sin(x), mul(x, y), pow(x, 2), sj.add(x, 1), Derivative(sj.cos(x), x), Derivative(f(f(x)), x)]) {
    expect(() => diff(f(x), v)).toThrow(RangeError);
    // SymPy: an integer is a count, which cannot come first
    if (v.key === rational(2).key) expect(() => diff(f(x), v, 0)).toThrow(RangeError);
    else expect(diff(f(x), v, 0)).toEqual(f(x));
  }
  const fx = f(x);
  expect(String(diff(pow(fx, 2), fx))).toBe('2*f(x)');
  const df = Derivative(fx, x);
  expect(String(diff(pow(df, 2), df))).toBe('2*Derivative(f(x), x)');
});

it('keeps matrix element derivatives formal and differentiates matrix variables', () => {
  const A = new sj.MatrixSymbol('A', 2, 2);
  expect(String(diff(sj.Determinant(A), A.at(0, 0)))).toBe('Derivative(Determinant(A), A[0, 0])');
  expect(String(diff(A, A))).toBe('PermuteDims(ArrayTensorProduct(I, I), (3)(1 2))');
  expect(String(diff(x, A))).toBe('0');
  expect(String(diff(new Integral([x, x, rational(0), rational(1)]), x))).toBe('0');
});

it('keeps indexed derivative deltas inside summation bounds', () => {
  const a = new sj.IndexedBase('A');
  const i = new sj.Idx('i'), j = new sj.Idx('j');
  const expr = sj.Sum(sj.mul(2, a.at(i)), [i, sj.S.NegativeInfinity, sj.oo]);
  expect(String(sj.diff(expr, a.at(j)))).toBe('Sum(2*KroneckerDelta(i, j), (i, -oo, oo))');
  const dependent = sj.Sum(a.at(i), [i, 0, a.at(j)]);
  expect(() => sj.diff(dependent, a.at(j))).toThrow(sj.NotImplementedError);
});

it('evaluates nonscalar differentiation and rejects unsupported scalar derivatives', () => {
  const X = sj.MatrixSymbol('X', 2, 2);
  expect(String(sj.diff(X, X))).toBe('PermuteDims(ArrayTensorProduct(I, I), (3)(1 2))');
  expect(sj.diff(X, X, 0)).toBe(X);
  expect(sj.diff(x, X).equals(sj.ZeroMatrix(2, 2))).toBe(true);
  expect(() => sj.diff(sj.Tuple(x), x)).toThrow(sj.NotImplementedError);
  const inner = new sj.Integral([x, x]);
  expect(String(sj.diff(new sj.Integral([inner, x, y]), y))).toBe('Integral(x, (x, y))');
});

it('differentiates indefinite integrals and special functions with constant parameters', () => {
  expect(sj.diff(new sj.Integral([x, x]), x)).toBe(x);
  expect(sj.diff(new sj.Integral([x, x, sj.S.Zero, sj.S.One]), x)).toBe(sj.S.Zero);
  expect(String(sj.diff(sj.besselj(0, x), x))).toBe('-besselj(1, x)');
  const a = new sj.IndexedBase('Bound');
  const i = new sj.Idx('i'), j = new sj.Idx('j');
  expect(() => sj.diff(sj.Sum(a.at(i), [i, a.at(i), 3]), a.at(j))).toThrow(sj.NotImplementedError);
  expect(() => sj.diff(sj.Sum(a.at(i), [i, 0, a.at(i)]), a.at(j))).toThrow(sj.NotImplementedError);
});

it('retains the scalar-only fallback when the array layer is not registered', async () => {
  const { diffHooks } = await import('../../src/calculus/diff');
  const array = diffHooks.array;
  delete diffHooks.array;
  try {
    const A = sj.MatrixSymbol('A', 2, 2);
    expect(diff(A, A)).toBeInstanceOf(Derivative);
    expect(diff(x, A)).toBe(sj.S.Zero);
  } finally {
    diffHooks.array = array;
  }
});

it('handles unavailable extension and function derivatives and bound indices', async () => {
  class Formal extends sj.ExtensionExpr {
    constructor() { super('Formal', [x]); }
    withArgs(): sj.Expr { return this; }
  }
  expect(() => diff(new Formal(), x)).toThrow(sj.NotImplementedError);
  const { fnPartials } = await import('../../src/calculus/diff');
  const saved = fnPartials.sin;
  fnPartials.sin = () => undefined;
  try {
    expect(diff(new sj.Fn('sin', [sj.S.One, x]), x)).toBeInstanceOf(Derivative);
  } finally {
    if (saved) fnPartials.sin = saved;
    else delete fnPartials.sin;
  }
  expect(diff(new Integral([x, x, sj.S.Zero, sj.S.One]), x)).toBe(sj.S.Zero);
  const base = new sj.IndexedBase('A');
  expect(() => diff(base.at(x), base.at(x, y))).toThrow('different number of indices');
});

it('keeps unknown derivative orders and evaluates orders of atomic symbols', async () => {
  const s = await import('../../src');
  const [x, y, n] = s.symbols('x y n');
  const p = s.symbol('p', { integer: true, positive: true });
  const f = s.SymFunction('f')(x, y);
  expect(String(f.diff([x, n]))).toBe('Derivative(f(x, y), (x, n))');
  expect(String(x.diff([x, n]))).toBe('Piecewise((x, Eq(n, 0)), (1, Eq(n, 1)), (0, True))');
  expect(String(y.diff([x, n]))).toBe('Piecewise((y, Eq(n, 0)), (0, True))');
  expect(y.diff(x, p)).toBe(s.S.Zero);
  expect(String(s.doit(f.diff([x, n]).subs(n, 2)))).toBe('Derivative(f(x, y), (x, 2))');
  expect(f.diff([x, n]).key).toBe(s.derivative(f, [[x, n]]).key);
});

it('treats a symbol in a bound summand as independent', async () => {
  const s = await import('../../src');
  const x = s.symbol('x');
  expect(s.diff(new s.Concrete('Sum', [x, x, s.S.One, s.S.Two]), x)).toBe(s.S.Zero);
});

it('distinguishes a bound summation index from an independent scalar', () => {
  const i = sj.symbol('i');
  expect(sj.diff(sj.Sum(i, [i, 1, 4]), i)).toBe(sj.S.Zero);
});

it('differentiates a sum with a bound variable and checks explicit polynomial partials', async () => {
  const { diff, fdiff, legendre, Sum, symbols } = await import('../../src');
  const [i, x, n] = symbols('i x n');
  expect(diff(Sum(i, [i, 0, 3]), i).equals(0)).toBe(true);
  expect(() => fdiff(legendre(n, x), 1)).toThrow(RangeError);
});

it('preserves mixed partials with dependent arguments through evaluation', () => {
  const f = sj.SymFunction('f');
  const g = sj.SymFunction('g')(x);
  const expr = f(x, g);
  const mixed = sj.diff(sj.diff(expr, x), g);
  expect(mixed.equals(sj.diff(sj.diff(expr, g), x))).toBe(true);
  expect(mixed.equals(sj.doit(sj.derivative(expr, [[x, 1], [g, 1]])))).toBe(true);
  expect(String(mixed)).toContain('Subs(');
});

it('differentiates an independent expression a positive symbolic number of times', () => {
  const order = sj.symbol('n', { integer: true, positive: true });
  expect(sj.diff(5, [x, order])).toBe(sj.S.Zero);
});

describe('derivatives of a symbolic order of products (SymPy Mul._eval_derivative_n_times)', () => {
  it('sums over the orders of the factors by the general Leibniz rule', () => {
    const x = sj.symbol('x');
    const n = sj.symbol('n', { integer: true });
    const e = sj.mul(x, sj.sin(x));
    const d = sj.diff(e, [x, n]);
    expect(d instanceof sj.Concrete && d.kind2 === 'Sum').toBe(true);
    for (let i = 0; i < 5; i++) expect(sj.expand(sj.doit(d.subs(n, i))).equals(sj.expand(sj.diff(e, [x, i])))).toBe(true);
    const f = sj.SymFunction('f')(x);
    expect(String(sj.diff(sj.mul(f, sj.cos(x)), [f, n])).startsWith('Sum(')).toBe(true);
  });
});

it('differentiates monomials of known nonnegative integral degree and order', () => {
  const m = sj.symbol('m', { integer: true, nonnegative: true });
  const cubic = diff(pow(x, sj.add(m, 3)), [x, m]);
  expect(cubic.equals(mul(pow(x, 3), sj.ff(sj.add(m, 3), m)))).toBe(true);
  expect(cubic.rewrite('factorial').equals(mul(pow(x, 3), sj.factorial(sj.add(m, 3)), rational(1, 6)))).toBe(true);
  const huge = rational(2n ** 54n);
  expect(diff(pow(x, huge), [x, huge])).toBeInstanceOf(Derivative);
  expect(diff(pow(y, m), [y, sj.add(m, 2)]).equals(0)).toBe(true);
  const b = sj.symbol('b', { integer: true, nonnegative: true });
  expect(diff(pow(x, sj.add(m, b)), [x, m]).equals(mul(pow(x, b), sj.ff(sj.add(m, b), m)))).toBe(true);
  const even = mul(2, m);
  expect(diff(pow(y, even), [y, even]).equals(sj.factorial(even))).toBe(true);
  expect(diff(pow(x, 4), [x, m])).toBeInstanceOf(Derivative);
  expect(diff(pow(x, sj.sub(m, 3)), [x, m])).toBeInstanceOf(Derivative);
  expect(diff(pow(x, n), [x, n])).toBeInstanceOf(Derivative);
  expect(diff(pow(m, m), [m, m])).toBeInstanceOf(Derivative);
});
