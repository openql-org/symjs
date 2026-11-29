// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/core/truth.ts. The expected values of the fuzzy functions are SymPy 1.14's
// (sympy.core.logic), with 'unknown' for None.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import * as truth from '../../src/core/truth';

describe('fuzzy logic (SymPy sympy.core.logic)', () => {
  it('fuzzyBool', () => {
    expect([sj.fuzzyBool(true), sj.fuzzyBool(false), sj.fuzzyBool(1), sj.fuzzyBool(0), sj.fuzzyBool(2), sj.fuzzyBool(null), sj.fuzzyBool('unknown')]).toEqual([true, false, true, false, 'unknown', 'unknown', 'unknown']);
  });
  it('fuzzyAnd and fuzzyOr', () => {
    expect([sj.fuzzyAnd([]), sj.fuzzyAnd([true, null]), sj.fuzzyAnd([null, false]), sj.fuzzyAnd([true, true]), sj.fuzzyAnd([false, true])]).toEqual([true, 'unknown', false, true, false]);
    // a generator (SymPy fuzzy_and(s.is_commutative for s in syms))
    expect(sj.fuzzyAnd((function* () {
      yield 'unknown';
      yield true;
    })())).toBe('unknown');
    expect([sj.fuzzyOr([]), sj.fuzzyOr([null, true]), sj.fuzzyOr([true, false]), sj.fuzzyOr([false, false]), sj.fuzzyOr([false, null]), sj.fuzzyOr([null, false])]).toEqual([false, true, true, false, 'unknown', 'unknown']);
  });
  it('fuzzyNot, fuzzyXor and fuzzyNand', () => {
    expect([sj.fuzzyNot(true), sj.fuzzyNot(false), sj.fuzzyNot(null), sj.fuzzyNot(undefined), sj.fuzzyNot('unknown')]).toEqual([false, true, 'unknown', 'unknown', 'unknown']);
    expect([sj.fuzzyXor([true, true, true]), sj.fuzzyXor([true, false]), sj.fuzzyXor([true, null]), sj.fuzzyXor([])]).toEqual([true, true, 'unknown', false]);
    expect([sj.fuzzyNand([true, true]), sj.fuzzyNand([true, null]), sj.fuzzyNand([false])]).toEqual([false, 'unknown', true]);
  });
});

describe('fact-logic terms (SymPy sympy.core.logic.Logic)', () => {
  const { Logic, LogicAnd: And, LogicOr: Or, LogicNot: Not } = sj;
  const eq = (a: sj.LogicTerm, b: sj.LogicTerm): boolean => (a instanceof Logic ? a.equals(b) : a === b);
  const term = (t: sj.LogicTerm): sj.Logic => {
    if (!(t instanceof Logic)) throw new TypeError('not a compound term');
    return t;
  };
  it('compares terms', () => {
    const l1 = term(And.of('a', Not.of('b')));
    const l2 = term(And.of('a', Not.of('b')));
    expect(l1.key === l2.key && l1.equals(l2)).toBe(true);
    expect(eq(And.of('a', 'b', 'c'), And.of('c', 'a', 'b'))).toBe(true);
    const [na, nb] = [term(Not.of('a')), term(Not.of('b'))];
    expect([na.lt(nb), nb.lt(na), na.lt(2), na.lt(na)]).toEqual([true, false, false, false]);
    // by type name: <class 'int'>, <class 'str'> and <class 'bool'> sort before the Logic classes, And before Not
    expect([na.compare(1.5), na.compare('a'), na.compare(true), na.compare(l1), na.compare(Or.of('x', 'y'))]).toEqual([1, 1, 1, 1, -1]);
    expect([l1.compare(And.of('a', 'b', 'c')), term(And.of('a', 'b', 'c')).compare(And.of('a', 'b')), term(And.of('a', 'b')).compare(And.of('a', 'b', 'c'))]).toEqual([1, 1, -1]);
    expect([term(Or.of(Not.of('a'), Not.of('b'))).compare(Or.of('a', 'b')), term(Or.of('a', 'b')).compare(Or.of(Not.of('a'), Not.of('b'))), term(Or.of('b', Not.of('c'))).compare(Or.of('b', Not.of('a')))]).toEqual([1, -1, 1]);
    expect(l1.toString()).toBe('And(a, Not(b))');
    expect(l1.equals('a')).toBe(false);
  });
  it('simplifies on construction', () => {
    expect([And.of(), Or.of(), And.of(true), And.of(false), Or.of(true), Or.of(false), And.of('a'), Or.of('a')]).toEqual([true, false, true, false, true, false, 'a', 'a']);
    expect([And.of('a', Not.of('a')), Or.of('a', Not.of('a'))]).toEqual([false, true]);
    expect([And.of(false, true), And.of(true, true), Or.of(false, false), Or.of(true, false), And.of('a', true), And.of('a', false), Or.of('a', true), Or.of('a', false)]).toEqual([false, true, false, true, 'a', false, true, 'a']);
    expect(eq(And.of('a', 'b', 'a'), And.of('a', 'b'))).toBe(true);
    expect(eq(Or.of(Or.of('a', 'b'), Or.of('c', 'd')), Or.of('a', 'b', 'c', 'd'))).toBe(true);
    expect(eq(Or.of('t', And.of('n', 'p', 'r'), And.of('n', 'r'), And.of('n', 'p', 'r'), 't', And.of('n', 'r')), Or.of('t', And.of('n', 'p', 'r'), And.of('n', 'r')))).toBe(true);
  });
  it('expands conjunctions', () => {
    const expand = (t: sj.LogicTerm): sj.LogicTerm => (t instanceof And ? t.expand() : t);
    expect(eq(expand(And.of(Or.of('a', 'b'), 'c')), Or.of(And.of('a', 'c'), And.of('b', 'c')))).toBe(true);
    expect(eq(expand(And.of(Or.of('a', Not.of('b')), 'b')), And.of('a', 'b'))).toBe(true);
    expect(eq(expand(And.of(Or.of('a', 'b'), Or.of('c', 'd'))), Or.of(And.of('a', 'c'), And.of('a', 'd'), And.of('b', 'c'), And.of('b', 'd')))).toBe(true);
    expect(eq(expand(And.of('a', 'b')), And.of('a', 'b'))).toBe(true);
  });
  it('parses terms', () => {
    const S = (text: string): sj.LogicTerm => Logic.fromstring(text);
    expect([S('a'), eq(S('!a'), Not.of('a')), eq(S('a & b'), And.of('a', 'b')), eq(S('a | b & c'), And.of(Or.of('a', 'b'), 'c')), eq(S('a & b | c'), Or.of(And.of('a', 'b'), 'c'))]).toEqual(['a', true, true, true, true]);
    for (const bad of ['| a', '& a', 'a | | b', 'a | & b', 'a |', 'a|b', '!', '! a', '!(a + 1)', '']) expect(() => S(bad)).toThrow(RangeError);
  });
  it('negates terms', () => {
    expect([Not.of(true), Not.of(false), eq(Not.of('!a'), 'a')]).toEqual([false, true, false]);
    expect(eq(Not.of(And.of('a', 'b')), Or.of(Not.of('a'), Not.of('b')))).toBe(true);
    expect(eq(Not.of(Or.of('a', 'b')), And.of(Not.of('a'), Not.of('b')))).toBe(true);
    expect(Not.of(Not.of('a'))).toBe('a');
    expect(term(Not.of('a')).propagateNot()).toBe('a');
    expect(() => Not.of(1)).toThrow(RangeError);
  });
});

describe('result types', () => {
  it('Truth helpers', () => {
    expect([truth.isTrue(true), truth.isFalse(false), truth.isUnknown('unknown'), truth.toTruth(null), truth.toTruth(true)]).toEqual([true, true, true, 'unknown', true]);
    expect([truth.truthNot('unknown'), truth.truthNot(true), truth.truthAnd(true, false), truth.truthAnd(true, 'unknown'), truth.truthAnd(true), truth.truthOr(false, true), truth.truthOr('unknown'), truth.truthOr(false)]).toEqual(['unknown', false, false, 'unknown', true, true, 'unknown', false]);
  });
  it('NoMatch and Unsolved', () => {
    expect([String(truth.NoMatch), String(truth.Unsolved), truth.isNoMatch(truth.NoMatch), truth.isUnsolved(truth.Unsolved), truth.isNoMatch(1)]).toEqual(['NoMatch', 'Unsolved', true, true, false]);
    expect([truth.orNoMatch(undefined), truth.orNoMatch(1), truth.orUnsolved(null), truth.orUnsolved(2)]).toEqual([truth.NoMatch, 1, truth.Unsolved, 2]);
  });
});
