// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/polys/orderings.ts: monomial orderings; expected values from SymPy 1.14.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';

const [x, y] = sj.symbols('x y') as [sj.Sym, sj.Sym];

describe('monomial orderings', () => {
  it('give SymPy keys', () => {
    expect(sj.lex.key([1, 2, 3])).toEqual([1, 2, 3]);
    expect(sj.grlex.key([1, 2, 3])).toEqual([6, [1, 2, 3]]);
    expect(sj.grevlex.key([1, 2, 3])).toEqual([6, [-3, -2, -1]]);
    expect(sj.ilex.key([1, 2, 3])).toEqual([-1, -2, -3]);
    expect(sj.igrlex.key([1, 2, 3])).toEqual([-6, [-1, -2, -3]]);
    expect(sj.igrevlex.key([1, 2, 3])).toEqual([-6, [3, 2, 1]]);
    expect([sj.lex, sj.grlex, sj.grevlex, sj.ilex, sj.igrlex, sj.igrevlex].map(String)).toEqual(['lex', 'grlex', 'grevlex', 'ilex', 'igrlex', 'igrevlex']);
    expect([sj.lex.isGlobal, sj.ilex.isGlobal]).toEqual([true, false]);
    expect(new sj.InverseOrder(sj.lex).O).toBe(sj.lex);
  });

  it('sort monomials like sorted(..., key=monomial_key(...))', () => {
    const ms = [[1, 2], [2, 0], [0, 3]];
    const sortBy = (k: (m: readonly number[]) => sj.MonomialKey) => [...ms].sort((a, b) => sj.compareMonomialKeys(k(a), k(b)));
    expect(sortBy(sj.monomialKey('grevlex'))).toEqual([[2, 0], [0, 3], [1, 2]]);
    expect(sortBy(sj.monomialKey(sj.igrlex))).toEqual([[1, 2], [0, 3], [2, 0]]);
    expect(sortBy(sj.monomialKey())).toEqual([[0, 3], [1, 2], [2, 0]]);
    expect([...ms].sort((a, b) => sj.grlex.compare(a, b))).toEqual([[2, 0], [0, 3], [1, 2]]);
    expect(sj.compareMonomialKeys([1, [2]], [1, [2]])).toBe(0);
    expect(sj.compareMonomialKeys([1, 2], [1])).toBe(1);
  });

  it('key expressions by their degrees in the generators', () => {
    const k = sj.monomialKey('grlex', [x, y]);
    expect(k(sj.mul(x, sj.pow(y, 2)))).toEqual([3, [1, 2]]);
    const es = [sj.pow(x, 2), y, sj.mul(x, sj.pow(y, 2)), sj.S.One];
    expect(es.sort((a, b) => sj.compareMonomialKeys(k(a), k(b))).map(String)).toEqual(['1', 'y', 'x**2', 'x*y**2']);
  });

  it('rejects unknown orderings', () => {
    expect(() => sj.monomialKey('foo')).toThrow(RangeError);
  });
});

describe('product orders', () => {
  it('build_product_order and ProductOrder (SymPy doctest values)', () => {
    const [x, y, z, t] = sj.symbols('x y z t');
    const O = sj.buildProductOrder([['grlex', x, y], ['grlex', z, t]], [x, y, z, t]);
    expect(O.key([1, 2, 3, 4])).toEqual([[3, [1, 2]], [7, [3, 4]]]);
    const P = sj.buildProductOrder([['lex', x, y], ['grlex', z, t]], [x, y, z, t]);
    expect(String(P)).toBe('ProductOrder(lex, grlex)');
    expect(P.key([1, 2, 3, 4])).toEqual([[1, 2], [7, [3, 4]]]);
    expect(P.isGlobal).toBe(true);
    expect(P.compare([0, 1, 0, 0], [1, 0, 0, 0])).toBeLessThan(0);
    expect(new sj.ProductOrder([sj.ilex, [0, 1]], [sj.ilex, [2, 3]]).isGlobal).toBe(false);
    expect(new sj.ProductOrder([sj.ilex, [0, 1]], [sj.lex, [2, 3]]).isGlobal).toBe('unknown');
    expect(() => sj.buildProductOrder([['foo', x]], [x])).toThrow(RangeError);
    expect(() => sj.buildProductOrder([['lex', z]], [x])).toThrow(RangeError);
  });
});

it('preserves unknown globality through nested product orders', () => {
  const mixed = new sj.ProductOrder([sj.lex, [0]], [sj.ilex, [1]]);
  expect(new sj.ProductOrder([mixed, [0, 1]]).isGlobal).toBe('unknown');
  expect(new sj.ProductOrder([mixed, [0, 1]], [sj.lex, [0]]).isGlobal).toBe('unknown');
});

it('compares the whole monomial with a component order given without positions (SymPy test_orderings)', () => {
  expect(new sj.ProductOrder([sj.grlex], [sj.ilex]).isGlobal).toBe('unknown');
  expect(new sj.ProductOrder([sj.igrlex], [sj.ilex]).isGlobal).toBe(false);
  expect(new sj.ProductOrder([sj.grlex], [sj.lex, [1]]).key([2, 3])).toEqual([[5, [2, 3]], [3]]);
});
