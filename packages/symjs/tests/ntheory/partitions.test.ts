// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/ntheory/partitions.ts.

import { describe, expect, it } from 'vitest';
import { Expr } from '../../src/core/nodes';
import { NoMatch, Unsolved } from '../../src/core/truth';
import { npartitions } from '../../src/ntheory/index';
import { partitionInt, partitionRec } from '../../src/ntheory/partitions';

/** Python's printed form of a result. */
function py(v: unknown): string {
  if (v === NoMatch || v === Unsolved || v === undefined || v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'bigint' || typeof v === 'number' || typeof v === 'string') return String(v);
  if (v instanceof Expr) return v.toString();
  if (Array.isArray(v)) return `[${v.map(py).join(', ')}]`;
  if (v instanceof Map) return `{${[...v].map(([k, w]) => `${py(k)}: ${py(w)}`).join(', ')}}`;
  if (v instanceof Set) return `[${[...v].map(py).join(', ')}]`;
  return Object.prototype.toString.call(v);
}

describe('the partition function P(n) (SymPy _partition_rec and _partition)', () => {
  it('chooses the formula or the recurrence from the size of n and of the cache', () => {
    expect(partitionInt(15000) % 10n ** 10n).toBe(1672130266n);
    expect(partitionInt(1000)).toBe(24061467864032622473692149727991n);
  });
  it('follows the pentagonal recurrence', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 24].map((n) => partitionRec(n))).toEqual([1n, 1n, 2n, 3n, 5n, 7n, 11n, 1575n]);
  });
  it('gives zero for a negative integer and uses the recurrence for small n', () => {
    expect(partitionInt(-3)).toBe(0n);
    expect(partitionInt(200)).toBe(3972999029388n);
    expect(partitionInt(2000)).toBe(4720819175619413888601432406799959512200344166n);
  });
  it('uses the Hardy-Ramanujan-Rademacher formula for large n', () => {
    expect(partitionInt(100000) % 10n ** 10n).toBe(9421098519n);
    expect(partitionInt(10n ** 7n) % 10n ** 10n).toBe(7677288980n);
  });
  it('rejects an input beyond the precomputed tables', () => {
    expect(() => partitionInt(10n ** 12n)).toThrow(RangeError);
  });
});

describe('ntheory: results equal SymPy 1.14', () => {
  const cases: [string, () => unknown, string][] = [
    ["[npartitions(25), npartitions(100)]", () => [npartitions(25), npartitions(100)], "[1958, 190569292]"],
  ];
  it.each(cases)('%s', (_label, f, expected) => {
    expect(py(f())).toBe(expected);
  });
});
