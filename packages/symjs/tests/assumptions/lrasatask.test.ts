// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/assumptions/lrasatask.ts. Expected values are those of SymPy 1.14.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import { UnhandledInput, extractPredFromOldAssum } from '../../src/logic';

describe('extract_pred_from_old_assum', () => {
  it('doctest', () => {
    const [x, y] = sj.symbols('x y', { positive: true });
    expect(extractPredFromOldAssum([x!, y!, 2]).map(String)).toEqual(['Q.positive(x)', 'Q.positive(y)']);
  });
  it('each predicate and the unhandled input', () => {
    const s = (name: string, a: sj.Assumptions) => sj.symbol(name, a);
    expect(extractPredFromOldAssum([s('n', { negative: true }), s('a', { real: true, zero: false }), s('b', { nonpositive: true }), s('c', { nonnegative: true }), s('r', { real: true })]).map(String)).toEqual([
      'Q.negative(n)',
      'Q.nonzero(a)',
      'Q.nonpositive(b)',
      'Q.nonnegative(c)',
    ]);
    expect(extractPredFromOldAssum([s('z', { zero: true })]).map(String)).toEqual(['Q.zero(z)']);
    expect(() => extractPredFromOldAssum([sj.symbol('w')])).toThrow(UnhandledInput);
    expect(() => extractPredFromOldAssum([s('k', { integer: true })])).toThrow('is an integer');
    expect(() => extractPredFromOldAssum([sj.add(s('n', { integer: true }), sj.Rational.of(1n, 2n))])).toThrow("can't be an integer");
  });
});

const x = sj.symbol('x', { real: true }), y = sj.symbol('y', { real: true }), z = sj.symbol('z', { real: true });
const { Q, lraSatask, ask } = sj;
it('decides strict and weak rational bounds, equality and Boolean branches', () => {
  expect(lraSatask(Q.gt(x, 0), Q.gt(x, 1))).toBe(true);
  expect(lraSatask(Q.eq(x, 1), sj.Not(Q.ne(x, 0)))).toBe(false);
  expect(lraSatask(Q.eq(x, x))).toBe(true);
  expect(lraSatask(Q.ne(x, x))).toBe(false);
  expect(lraSatask(Q.gt(x, 0))).toBe('unknown');
  expect(lraSatask(Q.eq(x, y), sj.Or(Q.lt(x, y), Q.gt(x, y)))).toBe(false);
  expect(lraSatask(sj.Or(Q.lt(x, 0), Q.ge(x, 0)))).toBe(true);
  expect(lraSatask(sj.And(Q.lt(x, 2), Q.gt(x, 3)))).toBe(false);
  expect(lraSatask(Q.lt(x, sj.Rational.of(1, 3)), Q.le(x, sj.Rational.of(1, 4)))).toBe(true);
  expect(lraSatask(true, [Q.gt(x, 0)])).toBe(true);
  expect(lraSatask(false)).toBe(false);
  expect(() => lraSatask(true, false)).toThrow('inconsistent assumptions');
  expect(() => lraSatask(true, sj.And(Q.lt(x, y), Q.le(y, x)))).toThrow('inconsistent assumptions');
  expect(ask(sj.Lt(x, z), sj.And(sj.Le(x, y), sj.Lt(y, z)))).toBe(true);
  expect(ask(Q.eq(z, x), sj.And(Q.eq(x, y), Q.eq(y, z)))).toBe(true);
});
it('uses old sign facts and rejects input outside real linear arithmetic', () => {
  for (const [assumptions, pred, expected] of [
    [{ positive: true }, 'positive', true], [{ negative: true }, 'positive', false],
    [{ zero: true }, 'zero', true], [{ real: true, zero: false }, 'zero', false],
    [{ nonpositive: true }, 'nonpositive', true], [{ nonnegative: true }, 'negative', false],
  ] as const) expect(lraSatask(sj.Predicate(pred)(sj.symbol('w', assumptions)))).toBe(expected);
  for (const predicate of [Q.prime, Q.composite, Q.odd, Q.even, Q.integer]) {
    expect(() => lraSatask(Q.gt(x, 0), sj.And(Q.gt(x, 2), predicate(x)))).toThrow(UnhandledInput);
  }
  expect(() => lraSatask(Q.lt(sj.mul(x, y), 2))).toThrow(UnhandledInput);
  expect(() => lraSatask(Q.gt(sj.symbol('u'), 0))).toThrow(UnhandledInput);
  expect(lraSatask(Q.extended_positive(x), sj.Gt(x, 2))).toBe(true);
  expect(lraSatask(Q.positive_infinite(x))).toBe(false);
  expect(lraSatask(Q.negative_infinite(x))).toBe(false);
  expect(lraSatask(Q.real(x))).toBe(true);
  expect(lraSatask(sj.Not(Q.finite(x)))).toBe(false);
  expect(() => lraSatask(sj.Xor(Q.lt(x, 0), Q.gt(x, 0)))).toThrow(UnhandledInput);
});
it('reports malformed or inconsistent theories and keeps unsupported ask queries undecided', () => {
  expect(() => lraSatask(x)).toThrow(UnhandledInput);
  expect(() => lraSatask(sj.Not(Q.prime(x)))).toThrow(UnhandledInput);
  expect(() => ask(Q.gt(x, 0), sj.And(Q.gt(x, 1), Q.lt(x, 0)))).toThrow(RangeError);
});

describe('real nonlinear comparisons', () => {
  it.each([
    ['2*x**2+3*x+2', true], ['x**6-2*x+3', true], ['-2*x**4+x-1', false],
    ['x**4-3*x', 'unknown'], ['x**4+4*x+3', 'unknown'], ['x**3+x+3', 'unknown'],
    ['x**4+x-1', 'unknown'], ['x**4+sin(x)-1', 'unknown'], ['x+sin(x)+2', 'unknown'],
  ] as const)('asks whether %s is strictly positive', (expression, expected) => {
    expect(ask(sj.Gt(sj.parse(expression, { symbols: [x] }), 0))).toBe(expected);
  });

  it('translates open and closed absolute bounds on real affine expressions', () => {
    const u = sj.add(2, x), modulus = sj.Abs(u);
    expect(ask(sj.Lt(x, 1), sj.Lt(modulus, 3))).toBe(true);
    expect(sj.assuming([sj.Lt(modulus, 3)], () => ask(sj.Lt(x, 1)))).toBe(true);
    expect(ask(sj.Ge(x, -5), sj.Ge(3, modulus))).toBe(true);
    expect(ask(sj.Le(modulus, 3), sj.And(sj.Ge(x, -5), sj.Le(x, 1)))).toBe(true);
    expect(ask(sj.Lt(x, 1), sj.Le(modulus, 3))).toBe('unknown');
    expect(ask(sj.Lt(x, 1), sj.Gt(modulus, 3))).toBe('unknown');
    expect(ask(sj.Lt(x, 1), sj.Lt(sj.Abs(sj.symbol('w')), 1))).toBe('unknown');
  });

  it('uses positive scale factors and powers only under sufficient hypotheses', () => {
    const n = sj.symbol('n', { real: true });
    const ordered = sj.And(sj.Lt(x, y), sj.Gt(x, 0));
    const scaled = (v: sj.Expr, power: sj.ExprLike, factor: sj.ExprLike) => sj.mul(factor, sj.pow(v, power));
    for (const [power, factor, context] of [
      [3, 5, ordered], [sj.rational(1, 2), z, sj.And(ordered, sj.Gt(z, 1))],
      [n, sj.mul(2, z), sj.And(ordered, sj.Gt(z, 0), sj.Gt(n, 1))],
    ] as const) {
      expect(ask(sj.Lt(scaled(x, power, factor), scaled(y, power, factor)), context)).toBe(true);
      expect(ask(sj.Ge(scaled(x, power, factor), scaled(y, power, factor)), context)).toBe(false);
    }
    for (const missing of [sj.Gt(x, y), sj.And(sj.Gt(x, y), sj.Gt(y, 0))]) {
      expect(ask(sj.Gt(scaled(x, 2, z), scaled(y, 2, z)), missing)).toBe('unknown');
    }
    expect(ask(sj.Lt(sj.pow(x, n), sj.pow(y, n)), ordered)).toBe('unknown');
    expect(ask(sj.Lt(sj.pow(x, 2), sj.pow(y, 2)), sj.Lt(x, y))).toBe('unknown');
  });
});

it('preserves the pole of a common offset in a held polynomial comparison', () => {
  const reciprocal = sj.pow(x, -1);
  const lhs = sj.add(reciprocal, sj.pow(x, 4), sj.mul(2, x), 5);
  expect(ask(new sj.Rel('Gt', lhs, reciprocal))).toBe('unknown');
});
