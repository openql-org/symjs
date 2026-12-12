// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/core/variadic.ts: SymPy's *args followed by keyword options.

import { describe, expect, it } from 'vitest';
import { symbols, type Expr } from '../../src';
import { isExpr, isSym, splitVariadic } from '../../src/core/variadic';

const [x, y] = symbols('x y');

describe('splitVariadic', () => {
  it('takes the items as an array or as separate arguments, then the options', () => {
    expect(splitVariadic([[x, y], { a: 1 }], isSym)).toEqual([[x, y], { a: 1 }]);
    expect(splitVariadic([x, y], isSym)).toEqual([[x, y], undefined]);
    expect(splitVariadic([x, y, { a: 1 }], isSym)).toEqual([[x, y], { a: 1 }]);
    expect(splitVariadic<Expr, { a: number }>([undefined, { a: 1 }], isExpr)).toEqual([[], { a: 1 }]);
    expect(splitVariadic([], isExpr)).toEqual([[], undefined]);
  });
  it('rejects options before the items', () => {
    expect(() => splitVariadic([{ a: 1 } as never, x], isSym)).toThrow(TypeError);
  });
});
