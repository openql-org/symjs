// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, expectTypeOf, it } from 'vitest';
import { diff, isReal, symbols, SymFunction, type UndefinedFunction, type Sym } from '../../src';

it('creates callable undefined functions with the SymPy cls option', () => {
  const [x] = symbols('x');
  const [f, g, h] = symbols('f,g,h', { cls: SymFunction });
  expectTypeOf(f).toEqualTypeOf<UndefinedFunction>();
  expectTypeOf(x).toEqualTypeOf<Sym>();
  expect(f(x).toString()).toBe('f(x)');
  expect(g(x).toString()).toBe('g(x)');
  expect(h(x).toString()).toBe('h(x)');
  expect(diff(g(x), x).toString()).toBe('Derivative(g(x), x)');
});

it('expands function name ranges and preserves function assumptions', () => {
  expect(symbols('f:3', { cls: SymFunction }).map(f => f.functionName)).toEqual(['f0', 'f1', 'f2']);
  const [x] = symbols('x');
  const [f] = symbols('f', { cls: SymFunction, real: true });
  expect(isReal(f(x))).toBe(true);
  expect(isReal(symbols('x', { real: true })[0])).toBe(true);
});
