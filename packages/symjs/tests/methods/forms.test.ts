// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/methods/forms.ts: the method forms of SymPy methods whose symjs counterpart is a
// function. Expected values are SymPy 1.14's.

import { describe, expect, it } from 'vitest';
import { AppliedPredicate, FiniteSet, Interval, Matrix, Permutation, Poly, Q, Rel, ex, sstr, symbols } from '../../src';

const [x] = symbols('x');
const s = (v: unknown): string => sstr(v as never);

describe('Matrix methods', () => {
  const M = new Matrix([[1, 2, 3, 0, 0], [4, 10, 0, 0, 1]]);
  const A = new Matrix([[3, -2, 4, -2], [5, 3, -3, -2], [5, -2, 2, -2], [5, -2, -3, 3]]);
  it('call the linear algebra functions with the matrix first', () => {
    expect(s(M.nullspace())).toBe(s([new Matrix([-15, 6, 1, 0, 0]), new Matrix([0, 0, 0, 1, 0]), new Matrix([1, ex`-1/2`, 0, 0, 1])]));
    expect(s(M.columnspace())).toBe(s([new Matrix([1, 4]), new Matrix([2, 10])]));
    expect(A.rank()).toBe(4);
    expect(s(A.eigenvects().map(([v, m]) => [v, m]))).toBe('[[-2, 1], [3, 1], [5, 2]]');
    const [P, D] = A.diagonalize();
    expect(P.mul(D).mul(P.inv()).equals(A)).toBe(true);
    expect(s(new Matrix([[1, 2], [3, 4]]).solve(new Matrix([5, 6])))).toBe(s(new Matrix([-4, ex`9/2`])));
    expect(s(new Matrix([[0, 1], [0, 0]]).exp())).toBe(s(new Matrix([[1, 1], [0, 1]])));
    const [L, U] = new Matrix([[1, 2], [3, 4]]).LUdecomposition();
    expect(L.mul(U).equals(new Matrix([[1, 2], [3, 4]]))).toBe(true);
  });
  it('defaults the variable of charpoly to lambda (SymPy)', () => {
    expect(s(new Matrix([[1, 2], [3, 4]]).charpoly())).toBe('lambda**2 - 5*lambda - 2');
  });
});

describe('Expr methods', () => {
  it('call the simplification and inspection functions with the expression first', () => {
    expect(s(ex`1/(x**2 - 1)`.apart())).toBe('-1/(2*(x + 1)) + 1/(2*(x - 1))');
    expect(s(ex`1/x + 1/y`.together())).toBe('(x + y)/(x*y)');
    expect(s(ex`(x + 1)/y`.asNumerDenom())).toBe('[x + 1, y]');
    expect(s(ex`(x**2 - 1)/(x - 1)`.cancel())).toBe('x + 1');
    expect(ex`x**2 + 1`.isPolynomial([x])).toBe(true);
    expect(s(ex`x*y + x`.collect(x))).toBe('x*(y + 1)');
  });
});

describe('set methods', () => {
  it('call the set operations with the set first', () => {
    expect(s(Interval.of(0, 1).union(FiniteSet.of(3)))).toBe('Union({3}, Interval(0, 1))');
    expect(s(Interval.of(0, 1).isSubset(Interval.of(0, 2)))).toBe('True');
    expect(Interval.of(0, 2).isDisjoint(Interval.of(3, 4))).toBe(true);
    expect(Interval.of(0, 1).isProperSubset(Interval.of(0, 2))).toBe(true);
    expect(Interval.of(0, 2).isProperSuperset(Interval.of(0, 1))).toBe(true);
    // SymPy Set.complement(universe) is universe - self
    expect(s(Interval.of(0, 1).complement(Interval.of(0, 2)))).toBe('Interval.Lopen(1, 2)');
  });
});

it('dispatches numeric modular inverses and polynomial inverses', () => {
  expect(String(ex`2.0`.invert(5))).toBe('0.500000000000000');
  expect(String(ex`2/3`.invert(5))).toBe('3/2');
  expect(String(ex`2`.invert(ex`x + 1`))).toBe('1/2');
  expect(String(ex`2`.invert(Poly.from(ex`x + 1`, [x])))).toBe('1/2');
  expect(String(x.invert(ex`x + 1`))).toBe('-1');
});

it('inverts symbols, permutations and modular expressions', () => {
  expect(s(x.invert())).toBe('~x');
  const cycle = new Permutation([1, 2, 0]);
  expect(cycle.invert()).toEqual(cycle.inverse());
  expect(() => Reflect.apply(Reflect.get(x, 'invert'), ex`1 + x`, [])).toThrow(TypeError);
});

it('returns the distinct atoms of a sum', () => {
  expect([...x.add(1).atoms()].map(String).sort()).toEqual(['1', 'x']);
});

it('inverts relations and predicates without a modulus', () => {
  const positive = Q.positive(x);
  if (positive instanceof AppliedPredicate) expect(String(positive.invert())).toBe('~Q.positive(x)');
  expect(String(new Rel('Lt', x, ex`0`).invert())).toBe('x >= 0');
});
