// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface PlottingFixture {
  api?: string[];
  plotting?: string[];
  body: string[];
}

/** Ports upstream assertions whose replay stores only a printed interval or one side of a comparison. */
export function plottingFixture(c: { module: string; test?: string; line?: number }): PlottingFixture | undefined {
  const { line } = c;
  if (c.module === 'sympy.plotting.tests.test_series' && c.test === 'test_sums' && line === 896) {
    return {
      api: ['Sum', 'pow', 'symbols'],
      plotting: ['LineOver1DRangeSeries'],
      body: [
        "const [x, y] = symbols('x y');",
        "const series = new LineOver1DRangeSeries(Sum(pow(x, -1), [x, 1, y]), [y, 2, 10], '', { adaptive: true });",
        'const [coordinates, values] = series.getData();',
        'expect(coordinates?.length).toBeGreaterThan(2);',
        'expect(coordinates?.at(0)).toBe(2);',
        'expect(coordinates?.at(-1)).toBe(10);',
        'expect(values?.every(Number.isFinite)).toBe(true);',
        'expect(values?.at(0)).toBeCloseTo(3 / 2, 12);',
        'expect(values?.at(-1)).toBeCloseTo(7381 / 2520, 12);',
      ],
    };
  }
  if (!c.module.startsWith('sympy.plotting.intervalmath.tests.') || line === undefined) return undefined;

  if (c.test === 'test_interval_pow') {
    if (![48, 49, 51, 52].includes(line)) return undefined;
    const start = line < 51 ? 8 : -8;
    const endpoint = line === 48 || line === 51 ? 'start' : 'end';
    return {
      body: [
        `const power = new intervalmath.interval(${start}, 64).pow(2 / 3);`,
        ...(line === 51 ? [
          '// The real power attains zero inside the input interval.',
          'expect(power.start).toBe(0);',
        ] : [`expect(Math.abs(power.${endpoint} - ${endpoint === 'start' ? 4 : 16})).toBeLessThan(1e-10);`]),
      ],
    };
  }

  if (c.test === 'test_interval_div' && [148, 151, 154].includes(line)) {
    const valid = line === 148 ? 'false' : "'unknown'";
    const operand = `new intervalmath.interval(1, 2, { isValid: ${valid} })`;
    return { body: [
      `const divided = ${line === 154 ? `new intervalmath.interval(3).div(${operand})` : `${operand}.div(3)`};`,
      'expect([divided.start, divided.end, divided.isValid]).toEqual([-Infinity, Infinity, ' + valid + ']);',
    ] };
  }

  if (c.test === 'test_interval' && line === 40) {
    return { body: ['expect(() => Reflect.construct(intervalmath.interval, [1, 2, 3])).toThrow(TypeError);'] };
  }

  if (c.test === 'test_creation') {
    if (line === 9) return { body: ['expect(intervalmath.intervalMembership(true, true).length).toBeGreaterThan(0);'] };
    if (line === 10 || line === 11) {
      const args = line === 10 ? '[true]' : '[true, true, true]';
      return { body: [`expect(() => Reflect.apply(intervalmath.intervalMembership, undefined, ${args})).toThrow(TypeError);`] };
    }
  }

  if (c.test === 'test_not') {
    const groups = [[54, -0.1, 0.1], [62, 0.9, 1.1], [70, 1.9, 2.1]] as const;
    const group = groups.find(([first]) => line >= first && line <= first + 2);
    if (!group) return undefined;
    const [first, start, end] = group;
    const valid = ['true', "'unknown'", 'false'][line - first];
    return { body: [
      `const input = new intervalmath.interval(${start}, ${end}, { isValid: ${valid} });`,
      'expect(input.gt(-1).equals(input.le(-1).not())).toBe(true);',
    ] };
  }

  if (c.test === 'test_boolean_errors') {
    const method = ['and', 'or', 'xor'][line - 148];
    if (!method) return undefined;
    return { body: [
      'const predicate = intervalmath.intervalMembership(true, true);',
      `expect(() => Reflect.apply(Reflect.get(predicate, '${method}'), predicate, [1])).toThrow(TypeError);`,
    ] };
  }
  return undefined;
}
