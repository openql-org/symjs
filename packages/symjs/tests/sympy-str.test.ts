// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/** The Python builtins that the generated corpus tests apply to results (tests/sympy-str.ts). */

import { describe, expect, it } from 'vitest';
import { Matrix, rational, symbols } from '../src';
import { pyContains, pyDict, pyEquals, pyItems, pySet, pySorted, sympyStr } from './sympy-str';

const [x, y] = symbols('x y');

describe('sympy-str', () => {
  it('iterates a matrix by its entries and a generator by its items', () => {
    expect(pyItems(new Matrix([[1, 2], [3, 4]])).length).toBe(4);
    expect(pyItems((function* () { yield 1; yield 2; })())).toEqual([1, 2]);
  });

  it('sorts strings and integers like sorted()', () => {
    expect(pySorted(['b', 'a'])).toEqual(['a', 'b']);
    expect(sympyStr(pySorted([rational(3), 1, 2n]))).toBe('[1, 2, 3]');
    expect(() => pySorted([x, y])).toThrow(TypeError);
  });

  it('drops repeated items like set()', () => {
    expect(sympyStr(pySet([x, y, x, rational(1), 1]))).toBe('{x, y, 1}');
  });

  it('makes a dict of pairs and maps', () => {
    expect(sympyStr(pyDict([[x, 1], [y, 2]]))).toBe('{x: 1, y: 2}');
    const m = new Map([[x, 1]]);
    expect(pyDict(m)).toBe(m);
    expect(() => pyDict([[x]])).toThrow(TypeError);
  });

  it("compares like Python's == and in", () => {
    expect(pyEquals(rational(2), 2)).toBe(true);
    expect(pyEquals([x, [y]], [x, [y]])).toBe(true);
    expect(pyEquals(x, 'x')).toBe(false);
    expect(pyEquals(new Map([[x, 1]]), new Map([[x, 1]]))).toBe(true);
    expect(pyEquals(new Set([x]), new Set([y]))).toBe(false);
    expect(pyContains([1, 2, 3], rational(2))).toBe(true);
    expect(pyContains([x], y)).toBe(false);
  });
});
