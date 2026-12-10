// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/core/sympify.ts.
// sympify of containers. Expected values are SymPy 1.14's.

import { describe, expect, it } from 'vitest';
import { type Expr, Matrix, SympifyError, converter, str, sympify } from '../../src';

const s = (e: unknown): string => str(e as Expr);

describe('sympify of containers', () => {
  it('converts the expressions in arrays and keeps other values', () => {
    const r = sympify([1, 2n, null, 'a', true, [3]]) as unknown[];
    expect(r.map((v) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? s(v) : v))).toEqual(['1', '2', null, 'a', true, r[5]]);
    expect((r[5] as unknown[]).map(s)).toEqual(['3']);
  });
  it('rejects values that are not expressions', () => {
    expect(() => sympify(undefined as never)).toThrow(SympifyError);
    expect(() => sympify('x' as never)).toThrow(SympifyError);
  });
  it('returns null as it is (SymPy sympify(None))', () => {
    expect(sympify(null)).toBeNull();
  });
  it('converts an instance of a class registered in converter and rejects other objects', () => {
    class Pair {
      constructor(readonly items: readonly number[]) {}
    }
    class Other {}
    converter.set(Pair, (p: Pair) => Matrix.of(p.items.map((v) => [v])));
    try {
      expect(String(sympify(new Pair([1, 2])))).toBe('Matrix([[1], [2]])');
      expect(() => sympify(new Other())).toThrow(SympifyError);
    } finally {
      converter.delete(Pair);
    }
  });
});

describe('sympify strict', () => {
  it('accepts only values with an explicit conversion', async () => {
    const sj = await import('../../src');
    expect(() => sj.sympify(null, { strict: true })).toThrow(sj.SympifyError);
    expect(() => sj.sympify([1, 2], { strict: true })).toThrow(sj.SympifyError);
    expect(String(sj.sympify(2, { strict: true }))).toBe('2');
    expect(sj.sympify(null, {})).toBe(null);
    expect(sj.sympify([1], { strict: false })).toHaveLength(1);
    expect(sj.sympify(new Map([[1, 2]])).size).toBe(1);
    expect(sj.sympify(new Set([1, 2])).size).toBe(2);
    expect(() => sj.sympify(new Set([1]), { strict: true })).toThrow(sj.SympifyError);
  });
});

describe('sympify options', () => {
  it('rejects a set with a non-expression item as a finite set', () => {
    expect(() => sympify(new Set([1, [2]]), { setAsFiniteSet: true })).toThrow(SympifyError);
  });
  it('parses text when asked to', () => {
    expect(String(sympify('x + 1', { parseText: true }))).toBe('x + 1');
  });
});
