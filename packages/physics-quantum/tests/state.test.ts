// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import { symbols } from '@symjs/symjs';
import { Wavefunction } from '../src';

it('keeps the expression and the coordinates of a wavefunction (SymPy Wavefunction)', () => {
  const [x, y] = symbols('x y');
  const f = new Wavefunction('x**2*y', 'x', [y, 0, 1]);
  expect(String(f.expr)).toBe('x**2*y');
  expect(f.variables.map(String)).toEqual(['x', 'y']);
  expect(String(f.args[2])).toBe('(y, 0, 1)');
  expect(f.isCommutative).toBe(false);
  expect(String(new Wavefunction(x.pow(2), x).withArgs([y, y]).expr)).toBe('y');
  expect(() => new Wavefunction(x, x).withArgs([])).toThrow(TypeError);
});
