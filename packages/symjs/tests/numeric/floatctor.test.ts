// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/numeric/floatctor.ts.

import { describe, expect, it } from 'vitest';
import { float, parse, sstr } from '../../src';
import type { Expr } from '../../src';
import { Float } from '../../src/core/nodes';

const p = (s: string) => parse(s);
const st = (e: Expr) => sstr(e);
const prec = (e: Expr) => (e instanceof Float ? e.prec : -1);

// Expected values from SymPy 1.14 (round, Float, nfloat, comp, nsimplify).

describe('Float constructor (SymPy Float)', () => {
  it('parses strings', () => {
    const cases: [string, string, number][] = [
      ['1.5e3', '1500.00000000000', 53],
      ['.5', '0.500000000000000', 53],
      ['-.25', '-0.250000000000000', 53],
      [' 1 000 ', '1000.00000000000', 53],
      ['1_000.5', '1000.50000000000', 53],
      ['12345678901234567890', '12345678901234567890.', 70],
      ['+1.5', '1.50000000000000', 53],
      ['1e20', '100000000000000000000.', 73],
      ['1.', '1.00000000000000', 53],
    ];
    for (const [s, want, pr] of cases) {
      const f = float(s);
      expect([s, st(f), prec(f)]).toEqual([s, want, pr]);
    }
    expect(st(float('inf'))).toBe('oo');
    expect(st(float('-inf'))).toBe('-oo');
    expect(st(float('nan'))).toBe('nan');
    expect(() => float('abc')).toThrow(RangeError);
    expect(() => float('1.2.3')).toThrow(RangeError);
    expect(() => float('')).toThrow();
    for (const text of ['1  2', '1_', '1__2', '_1', '1._2']) expect(() => float(text)).toThrow(RangeError);
    expect(() => float('1.23', 3, 10)).toThrow(RangeError);
    expect(() => float('1.23', '', 10)).toThrow(RangeError);
  });
  it('infers the precision from the digits with the null string', () => {
    const cases: [string, string, number][] = [
      ['1.25', '1.25', 13],
      ['100', '100.', 13],
      ['1e3', '1000.', 17],
      ['0.000', '0.0', 7],
    ];
    for (const [s, want, pr] of cases) {
      const f = float(s, '');
      expect([s, st(f), prec(f)]).toEqual([s, want, pr]);
    }
    const five = float(p('5'), '');
    expect([st(five), prec(five)]).toEqual(['5.', 7]);
    expect(() => float(1.5, '')).toThrow(RangeError);
  });
  it('converts doubles, integers and exact numbers', () => {
    expect(st(float(Number.NaN))).toBe('nan');
    expect(st(float(Infinity))).toBe('oo');
    expect(st(float(-Infinity))).toBe('-oo');
    expect(st(float(0))).toBe('0.0');
    expect([st(float(12345678901234567890n)), prec(float(12345678901234567890n))]).toEqual(['12345678901234567890.', 70]);
    expect(st(float(p('1/3'), 20))).toBe('0.33333333333333333333');
    expect(st(float(float('1.5'), 30))).toBe('1.50000000000000000000000000000');
    expect(st(float(p('pi'), 20))).toBe('3.1415926535897932385');
    expect(st(float(p('oo')))).toBe('oo');
    expect([st(float(0.1, 5)), prec(float(0.1, 5))]).toEqual(['0.10000', 20]);
    const f = float('1.5');
    expect(float(f)).toBe(f);
    expect(st(float(1.5, undefined, 100))).toBe('1.5000000000000000000000000000');
  });
  it('takes numbers and number symbols only, as SymPy', () => {
    expect(st(float(p('GoldenRatio')))).toBe('1.61803398874989');
    expect(st(float(p('-oo')))).toBe('-oo');
    for (const src of ['1 + sqrt(2)', '2*pi', '1 + I', 'I', 'x', 'zoo']) {
      expect(() => float(p(src), 10), src).toThrow(`cannot create mpf from ${src}`);
    }
  });
});

it('reads finite and special raw binary floats', () => {
  expect(float([0, 0, 0]).toNumber()).toBe(0);
  expect(float([0, 5, 0]).toNumber()).toBe(5);
  expect(() => float([1, 0, 3, -1])).toThrow(RangeError);
  expect(() => float([0, -1, 0])).toThrow(RangeError);
  expect(float([0, 7, 1, 3]).toNumber()).toBe(14);
  expect(float([1, 7n, 1, 3], undefined, 12).toNumber()).toBe(-14);
  expect(() => float([0, 7, 1, 3], '')).toThrow(RangeError);
  expect(st(float([0, 0, -456, -2]))).toBe('oo');
  expect(st(float([1, 0, -789, -3]))).toBe('-oo');
  expect(st(float([0, 0, -123, -1]))).toBe('nan');
});

it('reads zero raw floats and rejects a sign other than 0 or 1', () => {
  // SymPy Float((0, 0, 0, 0)) is 0 and Float((1, 0, 0, 0)) is 0.0; SymPy reads Float((2, 1, 0, 1)) as --1.0
  expect(sstr(float([0, 0, 0, 0]))).toBe('0');
  expect(sstr(float([1, 0, 0, 0]))).toBe('0.0');
  expect(() => float([2, 1, 0, 1] as never)).toThrow(RangeError);
});
