// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

const duplicateTargets: Readonly<Partial<Record<number, string>>> = {
  135: "solve(equations, x, y, x)",
  136: "solve(x, x, x)",
  140: "solve(equations, x, y, x)",
  141: "solve(x, x, x)",
};

export function solveArgumentFixture(c: { module: string; test?: string; line?: number; fn: string; expected: string }) {
  if (c.module !== 'sympy.solvers.tests.test_solvers' || c.test !== 'test_solve_args' || c.line === undefined) return undefined;
  const expected = JSON.stringify(c.expected);
  if (c.fn === '.keys' && c.line === 217) {
    return {
      api: ['parse', 'solve'],
      helpers: ['sympyStr'],
      body: `
      const solution = solve([parse('y - 1'), parse('x - sqrt(3)*z')]);
      expect(solution).toBeInstanceOf(Map);
      expect(sympyStr([...solution.keys()])).toBe(${expected});
      `,
    };
  }
  if (c.fn !== 'solve') return undefined;
  const duplicate = duplicateTargets[c.line];
  if (duplicate !== undefined) {
    const system = c.line === 135 || c.line === 140;
    return {
      api: system ? ['parse', 'solve', 'symbols'] : ['Sym', 'solve'],
      body: system ? `
      const [x, y] = symbols('x y');
      const equations = [parse('x - 3'), parse('y + 2')];
      expect(() => ${duplicate}).toThrow(RangeError);
      ` : `
      const x = new Sym('x');
      expect(() => ${duplicate}).toThrow(RangeError);
      `,
    };
  }
  if (c.line === 151 || c.line === 153) {
    const format = c.line === 153 ? ', { dict: true })' : "), 'lt'";
    return {
      api: ['parse', 'solve', 'symbols'],
      helpers: ['sympyStr'],
      body: `
      const [x, y] = symbols('x y');
      expect(sympyStr(solve(parse('x + y - 3'), [x, y]${format})).toBe(${expected});
      `,
    };
  }
  if (c.line === 171) {
    return {
      api: ['Expr', 'cancel', 'parse', 'solve', 'symbols'],
      helpers: ['asInstance', 'asItems', 'recordEquivalent', 'sympyStr'],
      body: `
      const [a, b] = symbols('a b');
      const args = [parse('2 - b**2 + x*(a + b)'), a, b] as const;
      const solution = solve(...args);
      expect(solution).toEqual([[expect.any(Expr), b]]);
      const [row] = asItems(solution);
      const [value] = asItems(row);
      const coordinate = asInstance(value, Expr);
      expect(cancel(coordinate.sub(parse('(b**2 - b*x - 2)/x'))).equals(0)).toBe(true);
      const actual = sympyStr(solution, 'lt');
      if (actual !== ${expected}) recordEquivalent(actual, ${expected});
      `,
    };
  }
  if (c.line === 174) {
    return {
      api: ['parse', 'solve', 'symbols'],
      helpers: ['sympyStr'],
      body: `
      const [a, b] = symbols('a b');
      const equation = parse('a*x + b**2/(x + 4) - 3*x - 4/x');
      expect(sympyStr(solve(equation, a, b, { dict: true }))).toBe(${expected});
      `,
    };
  }
  return undefined;
}
