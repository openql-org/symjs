// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/core/guard.ts.
// Guard invariants.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import { InvariantError } from '../../src/core/errors';
import { at, cacheSet, cast, defined, expectType, getOrThrow, pair, recover } from '../../src/core/guard';

describe('cacheSet', () => {
  it('empties a full cache before storing', () => {
    const c = new Map<number, number>();
    cacheSet(c, 1, 1, 2);
    cacheSet(c, 2, 2, 2);
    cacheSet(c, 3, 3, 2);
    expect([...c.keys()]).toEqual([3]);
  });
});

describe('guard invariants', () => {
  it('throws InvariantError when a guarantee does not hold', () => {
    expect(at([1, 2], -1)).toBe(2);
    expect(() => at([1], 3)).toThrow(InvariantError);
    expect(() => defined(undefined, 'v')).toThrow(InvariantError);
    expect(() => defined(null)).toThrow(InvariantError);
    expect(getOrThrow(new Map([['a', undefined]]), 'a')).toBe(undefined);
    expect(() => getOrThrow(new Map<string, number>(), 'a')).toThrow(InvariantError);
    expect(() => cast(1, sj.Expr)).toThrow(InvariantError);
    expect(() => cast(1, sj.Expr, 'one')).toThrow('one is not a Expr');
    expect(() => expectType(1, (v): v is string => typeof v === 'string')).toThrow(InvariantError);
    expect(pair([1, 2, 3])).toEqual([1, 2]);
  });
});

describe('recover', () => {
  it('falls back only for the given error class', () => {
    expect(recover(() => 1, RangeError, () => 2)).toBe(1);
    expect(recover(() => { throw new RangeError('r'); }, RangeError, () => 2)).toBe(2);
    expect(() => recover(() => { throw new TypeError('t'); }, RangeError, () => 2)).toThrow(TypeError);
  });
});
