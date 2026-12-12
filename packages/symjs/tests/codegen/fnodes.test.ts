// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import { rewrite, symbols } from '../../src';
import { cmplx, dsign, isign, merge } from '../../src/codegen';

const [x, y, z] = symbols('x y z');
const s = (v: unknown) => String(v);

it('rewrites the Fortran intrinsics to their symbolic meaning', () => {
  expect(s(rewrite(isign(x, y), 'Piecewise'))).toBe('Piecewise((-Abs(x), y < 0), (Abs(x), True))');
  expect(s(rewrite(dsign(x, y), 'Piecewise'))).toBe('Piecewise((-Abs(x), y < 0), (Abs(x), True))');
  expect(s(rewrite(cmplx(x, y), 'Add'))).toBe('x + I*y');
  expect(s(rewrite(merge(x, y, z), 'Piecewise'))).toBe('Piecewise((x, z), (y, True))');
});
