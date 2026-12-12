// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import { TransferFunction } from '../../src';

const s = sj.symbol('s');

describe('TransferFunction (SymPy sympy.physics.control.lti.TransferFunction)', () => {
  it('keeps the numerator, the denominator and the variable', () => {
    const tf = new TransferFunction(s.add(1), s.pow(2).add(2), s);
    expect(String(tf)).toBe('TransferFunction(s + 1, s**2 + 2, s)');
    expect(String(tf.numerator)).toBe('s + 1');
    expect(String(tf.denominator)).toBe('s**2 + 2');
    expect(tf.isScalar).toBe(false);
    expect(String(tf.withArgs([s, s.add(3), s]))).toBe('TransferFunction(s, s + 3, s)');
    expect(String(new TransferFunction(sj.hyper([1], [2], s), 1, s))).toBe('TransferFunction(hyper((1,), (2,), s), 1, s)');
  });

  it('requires a commutative symbol as the variable', () => {
    expect(() => Reflect.construct(TransferFunction, [1, s, 2])).toThrow(TypeError);
    expect(() => new TransferFunction(1, s, sj.symbol('A', { commutative: false }))).toThrow(TypeError);
    const tf = new TransferFunction(1, s, s);
    expect(() => tf.withArgs([sj.S.One, s, sj.S.One])).toThrow(TypeError);
  });

  it('requires scalar expressions and a nonzero denominator', () => {
    const tf = new TransferFunction(1, s, s);
    for (const bad of [sj.symbol('A', { commutative: false }), sj.S.true, sj.Lt(s, 1), sj.interval(0, 1), sj.Tuple(1, 2), sj.Dict([[1, 2]]), tf]) {
      expect(() => new TransferFunction(bad, s, s)).toThrow(TypeError);
    }
    expect(() => new TransferFunction(1, 0, s)).toThrow(RangeError);
  });
});
