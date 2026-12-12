// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import { Wigner3j } from '../src';

it('takes three momenta and their projections (SymPy Wigner3j)', () => {
  const w = new Wigner3j(1, 1, 1, 0, 0, 0);
  expect(String(w)).toBe('Wigner3j(1, 1, 1, 0, 0, 0)');
  expect(String(w.withArgs(w.args))).toBe('Wigner3j(1, 1, 1, 0, 0, 0)');
  expect(() => Reflect.construct(Wigner3j, [1, 1, 1])).toThrow(TypeError);
  expect(() => w.withArgs(w.args.slice(1))).toThrow(TypeError);
});
