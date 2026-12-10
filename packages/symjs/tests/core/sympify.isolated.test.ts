// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/core/sympify.ts.

// core/sympify without the parser loaded (this file must import only the module below,
// so it must stay a separate file).

import { expect, it } from 'vitest';
import { SympifyError } from '../../src/core/errors';
import { sympify } from '../../src/core/sympify';

it('does not read text when the parser is not loaded', () => {
  expect(() => sympify('x + 1', { parseText: true })).toThrow(SympifyError);
});
