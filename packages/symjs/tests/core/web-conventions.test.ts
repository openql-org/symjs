// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import { asIndependent, ex, Matrix, Rational, series, symbols, trailing } from '../../src';

it('accepts dependencies as positional arguments and retains the array form', () => {
  const [x, y] = symbols('x y');
  expect(ex`x + x*y`.asIndependent(x).map(String)).toEqual(['0', 'x*y + x']);
  expect(ex`x + x*y`.asIndependent(y).map(String)).toEqual(['x', 'x*y']);
  expect(asIndependent(ex`x*y*z`, x, y).map(String)).toEqual(['z', 'x*y']);
  expect(asIndependent(ex`x*y*z`, [x, y]).map(String)).toEqual(['z', 'x*y']);
  expect(asIndependent(ex`x*y*z`, x, { asAdd: true }).map(String)).toEqual(['0', 'x*y*z']);
  expect(asIndependent(ex`x + y`).map(String)).toEqual(['x + y', '0']);
});

it('accepts ordinary JavaScript integers for trailing without losing bigint precision', () => {
  expect([trailing(128), trailing(63), trailing(-12), trailing(0)]).toEqual([7, 0, 2, 0]);
  expect(trailing(1n << 120n)).toBe(120);
  expect(() => trailing(1.5)).toThrow(RangeError);
  expect(() => trailing(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
});

it('accepts explicit eigenvalue multiplicity options without changing the legacy default', () => {
  const matrix = Matrix.of([[2, 1, 0], [0, 2, 0], [0, 0, 3]]);
  const counted = matrix.eigenvals({ multiple: false });
  expect(counted.size).toBe(2);
  expect(counted.get(Rational.of(2))).toBe(2);
  expect(counted.get(Rational.of(3))).toBe(1);
  expect(matrix.eigenvals({}).size).toBe(2);
  expect(matrix.eigenvals({ multiple: true }).map(String)).toEqual(['2', '2', '3']);
  expect(matrix.eigenvals().map(String)).toEqual(['2', '2', '3']);
  expect(Matrix.zeros(0, 0).eigenvals({}).size).toBe(0);
});

it('accepts series keywords with an explicit or inferred variable', () => {
  const [x] = symbols('x');
  expect(ex`cos(x)`.series({ n: 4 }).toString()).toBe('1 - x**2/2 + O(x**4)');
  expect(ex`exp(x - 6)`.series(x, { x0: 6, n: 2 }).toString()).toBe('-5 + x + O((x - 6)**2, (x, 6))');
  expect(series(ex`cos(x)`, x, { n: 4 }).toString()).toBe('1 - x**2/2 + O(x**4)');
  expect(series(ex`cos(x)`, { n: 4 }).toString()).toBe('1 - x**2/2 + O(x**4)');
  expect(() => ex`x + y`.series({ n: 2 })).toThrow('Specify the series variable');
});

it('accepts positional generators, including composite expressions, for polynomial predicates', () => {
  const [x, y] = symbols('x y');
  expect(ex`2**x + 1`.isPolynomial(ex`2**x`)).toBe(true);
  expect(ex`f(x) + 1`.isPolynomial(ex`f(x)`)).toBe(true);
  expect(ex`(x + 1)/(x - 1)`.isRationalFunction(x)).toBe(true);
  expect(ex`sin(x)`.isPolynomial(x)).toBe(false);
  expect(ex`sin(x)`.isRationalFunction(x)).toBe(false);
  expect(ex`x*y`.isPolynomial(x, y)).toBe(true);
  expect(ex`x*y`.isPolynomial([x, y])).toBe(true);
});

it('accepts nseries and aseries keyword options without treating options as numbers', () => {
  const [x] = symbols('x');
  expect(ex`sin(x)`.nseries(x, 0, { n: 6 }).toString()).toBe('x - x**3/6 + x**5/120 + O(x**6)');
  expect(ex`sin(x)`.nseries({ n: 4 }).toString()).toBe('x - x**3/6 + O(x**4)');
  expect(ex`1/x`.aseries(x, { n: 8, hir: true }).toString()).toBe('1/x');
});
