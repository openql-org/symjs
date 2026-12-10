// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import * as sj from '../../src';

it('keys univariate pure polynomials independently of the generator (SymPy PureKeyDict)', () => {
  const d = new sj.PureKeyDict<number>();
  d.set(sj.parse('x**2 + 1'), 3);
  expect(d.get(sj.parse('y**2 + 1'))).toBe(3);
  expect(d.has(sj.parse('t**2 + 1'))).toBe(true);
  expect(d.getItem(sj.parse('z**2 + 1'))).toBe(3);
  expect(d.get(sj.parse('x*y'))).toBeUndefined();
  expect(() => d.getItem(sj.parse('x + 1'))).toThrow(RangeError);
  expect(() => d.set(sj.parse('x*y'), 1)).toThrow(RangeError);
});
