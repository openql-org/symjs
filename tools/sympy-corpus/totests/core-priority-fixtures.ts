// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface PriorityCase {
  readonly test?: string;
  readonly line?: number;
  readonly fn?: string;
}

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_pow:124:.args': {
    api: ['S'],
    helpers: ['pyEquals'],
    body: `
      const value = x.pow(l);
      expect(pyEquals(value.args, S.One.div(x).args)).toBe(true);
      expect(value.args[1]).toBe(l);
    `,
  },
  'test_pow:124:.is_Pow': {
    api: ['Pow'],
    body: `
      const h = new HigherPriorityInteger();
      expect(x.pow(l)).toBeInstanceOf(Pow);
      expect(h.pow(l).equals(1)).toBe(true);
      expect(h.pow(x).equals(1)).toBe(true);
    `,
  },
  'test_pow:125:.args': {
    api: ['pow'],
    helpers: ['pyEquals'],
    body: `
      const value = pow(l, x);
      expect(pyEquals(value.args, pow(-1, x).args)).toBe(true);
      expect(value.args[0]).toBe(l);
    `,
  },
  'test_pow:125:.is_Pow': {
    api: ['Pow', 'pow'],
    body: `
      const h = new HigherPriorityInteger();
      expect(pow(l, x)).toBeInstanceOf(Pow);
      expect(pow(l, h).equals(2)).toBe(true);
      expect(pow(x, h).equals(2)).toBe(true);
    `,
  },
  'test_mod:137:.__mod__': {
    api: ['Mod', 'mod'],
    body: `
      const h = new HigherPriorityInteger();
      expect(mod(x, l).equals(Mod(x, -1))).toBe(true);
      expect(mod(h, l).equals(1)).toBe(true);
      expect(mod(h, x).equals(1)).toBe(true);
    `,
  },
  'test_mod:138:.__mod__': {
    api: ['Mod', 'mod'],
    body: `
      const h = new HigherPriorityInteger();
      expect(mod(l, x).equals(Mod(-1, x))).toBe(true);
      expect(mod(l, h).equals(2)).toBe(true);
      expect(mod(x, h).equals(2)).toBe(true);
    `,
  },
  'test_floordiv:144:.__floordiv__': {
    api: ['floor', 'floorDiv'],
    body: `
      const h = new HigherPriorityInteger();
      expect(floorDiv(x, l).equals(floor(x.neg()))).toBe(true);
      expect(floorDiv(h, l).equals(1)).toBe(true);
      expect(floorDiv(h, x).equals(1)).toBe(true);
    `,
  },
  'test_floordiv:145:.__floordiv__': {
    api: ['S', 'floor', 'floorDiv'],
    body: `
      const h = new HigherPriorityInteger();
      expect(floorDiv(l, x).equals(floor(S.NegOne.div(x)))).toBe(true);
      expect(floorDiv(l, h).equals(2)).toBe(true);
      expect(floorDiv(x, h).equals(2)).toBe(true);
    `,
  },
};

export function corePriorityFixture(c: PriorityCase & { module: string }): Fixture | undefined {
  if (c.module !== 'sympy.core.tests.test_priority') return undefined;
  const fixture = fixtures[`${c.test}:${c.line}:${c.fn}`];
  if (fixture === undefined) return undefined;
  return {
    ...fixture,
    api: ['symbol', ...fixture.api],
    checks: ['LowerPriorityInteger', ...(fixture.body.includes('HigherPriorityInteger') ? ['HigherPriorityInteger'] : [])],
    body: `
      const x = symbol('x');
      const l = new LowerPriorityInteger();` + fixture.body,
  };
}
