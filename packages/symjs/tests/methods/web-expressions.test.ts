// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
import { expect, it } from 'vitest';
import { ex, Float, isNoMatch, Mul, Rational, Sym, SymFunction, SymNumber, symbols, Wild } from '../../src';

it('exposes factor, deferred evaluation and wildcard matching on expressions', () => {
  const [x] = symbols('x');
  expect(ex`x**2 - 1`.factor().toString()).toBe('(x - 1)*(x + 1)');
  expect(ex`x*Integral(x, x)`.doit().toString()).toBe('x**3/2');
  const p = new Wild('p');
  const result = ex`x + 1`.match(p);
  expect(isNoMatch(result)).toBe(false);
  if (!isNoMatch(result)) expect(result.get(p)?.equals(ex`x + 1`)).toBe(true);
  expect(isNoMatch(x.match(ex`sin(x)`))).toBe(true);
  expect(ex`x**2`.replace(x, Rational.of(2))).toEqual(Rational.of(4));
});

it('accepts constructors, representatives and predicates in atoms', () => {
  const [x, y] = symbols('x y');
  const expression = ex`1 + x + 2*sin(y)`;
  expect(expression.atoms()).toBeInstanceOf(Set);
  expect(Array.from(expression.atoms(Sym), String).sort()).toEqual(['x', 'y']);
  expect(Array.from(expression.atoms(SymNumber), String).sort()).toEqual(['1', '2']);
  expect(Array.from(expression.atoms(Rational.of(1)), String).sort()).toEqual(['1']);
  expect(Array.from(expression.atoms(Rational.of(2)), String).sort()).toEqual(['1', '2']);
  expect(Array.from(expression.atoms(atom => atom.equals(x)), String)).toEqual(['x']);
  expect(Array.from(expression.atoms(Mul), String)).toEqual(['2*sin(y)']);
  expect(Array.from(expression.atoms(SymFunction), String)).toEqual(['sin(y)']);
  expect(Array.from(expression.atoms(x, y), String).sort()).toEqual(['x', 'y']);
});

it('accepts sets of exact free patterns without counting bound variables', () => {
  const [x, y] = symbols('x y');
  expect(ex`f(x + 1)`.hasXfree(new Set([ex`x + 1`]))).toBe(true);
  expect(ex`f(x + y + 1)`.hasXfree(new Set([ex`x + 1`]))).toBe(false);
  const integral = ex`Integral(x*y, (x, 0, 1))`;
  expect(integral.hasXfree(new Set([x]))).toBe(false);
  expect(integral.hasXfree(new Set([y]))).toBe(true);
  expect(integral.hasFree(x)).toBe(false);
  expect([...integral.asDummy().freeSymbols()].map(String)).toContain('y');
});

it('exposes canonical comparison and exact numeric-type comparison', () => {
  const [x, y] = symbols('x y');
  expect([x.compare(y), x.compare(x), y.compare(x)]).toEqual([-1, 0, 1]);
  expect(Rational.of(1).isSame(new Float(1))).toBe(false);
  expect(Rational.of(1).isSame(new Float(1), (a, b) => a.toComplex().re === b.toComplex().re)).toBe(true);
});

it('replaces exact subtrees simultaneously through the expression method', () => {
  const [x, y, z] = symbols('x y z');
  expect(ex`x**2 + x**4`.xreplace(new Map([[ex`x**2`, y]])).equals(ex`y + x**4`)).toBe(true);
  const product = ex`x*y*z`;
  expect(product.xreplace(new Map([[ex`x*y`, ex`pi`]]))).toBe(product);
  expect(ex`2*x`.xreplace(new Map([[ex`2*x`, y], [x, z]]))).toBe(y);
  expect(ex`x + y`.xreplace(new Map([[x, y], [y, z]])).equals(ex`y + z`)).toBe(true);
});
