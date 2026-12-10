// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const orderFixtures: Readonly<Record<string, Fixture>> = {
  'test_simple_1:51': {
    api: ['O', 'Sym', 'add'],
    body: `
      const x = new Sym('x');
      expect(() => Reflect.apply(O, undefined, [x, add(2, x.neg())])).toThrow(TypeError);
    `,
  },
  'test_contains:154': {
    api: ['O', 'Order', 'mul', 'pow', 'symbols'],
    helpers: ['asInstance'],
    body: `
      const [x, y] = symbols('x y');
      const bounds = asInstance(O(mul(pow(x, 2), y)), Order);
      const candidate = O(mul(x, pow(y, 2)));
      // Python membership requires a Boolean. The public method retains the unknown result.
      expect(bounds.contains(candidate)).toBe('unknown');
    `,
  },
  'test_issue_18606:480': {
    api: ['O', 'Order', 'S'],
    helpers: ['asInstance'],
    body: `
      const order = asInstance(O(S.Zero), Order);
      expect(order.args).toEqual([S.Zero]);
    `,
  },
};

export function seriesFixture(c: { module: string; test?: string; line?: number }): Fixture | undefined {
  return c.module === 'sympy.series.tests.test_order' ? orderFixtures[`${c.test}:${c.line}`] : undefined;
}
