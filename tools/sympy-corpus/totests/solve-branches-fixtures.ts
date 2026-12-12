// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface SolverCase {
  test?: string;
  line?: number;
  expected: string;
}

export function solveBranchesFixture(c: SolverCase) {
  if (c.test === 'test_solve_inequalities' && (c.line === 843 || c.line === 844 || c.line === 845)) {
    const rhs = c.line === 845 ? 'x' : 'Not(x)';
    const lhs = c.line === 843 ? 'S.false' : 'S.true';
    const op = c.line === 845 ? '!=' : '==';
    return {
      api: c.line === 845 ? ['Relational', 'S', 'Sym', 'solveRelation'] : ['Not', 'Relational', 'S', 'Sym', 'solveRelation'],
      helpers: ['sympyStr'],
      body: `
      const x = new Sym('x', { real: true });
      const relation = Relational(${lhs}, ${rhs}, '${op}', { evaluate: false });
      expect(sympyStr(solveRelation(relation))).toBe(${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test_lambert_bivariate' && c.line === 2031) {
    return {
      api: ['S', 'checksol', 'mul', 'parse', 'solve', 'sub', 'symbols'],
      helpers: ['recordCorrectedReference', 'sympyStr'],
      body: `
      const [x] = symbols('x');
      const equation = parse('3**cos(x) - cos(x)**3', { locals: { x } });
      const reference = [parse('acos(3)'), parse('acos(-3*LambertW(-log(3)/3)/log(3))')];
      const expected = reference.flatMap(root => [root, sub(mul(2, S.Pi), root)]);
      const result = solve(equation);
      expect(result).toHaveLength(expected.length);
      for (const root of expected) expect(result.some(value => value.equals(root))).toBe(true);
      for (const root of result) expect(checksol(equation, x, root)).toBe(true);
      recordCorrectedReference(sympyStr(new Set(result)), ${JSON.stringify(c.expected)},
        'Both reference roots have distinct companions 2*pi - x in the same fundamental strip. Since cos(2*pi - x) = cos(x), the companions satisfy the original equation as well.');
      `,
    };
  }
  if (c.test === 'test_lambert_bivariate' && c.line === 2049) {
    return {
      api: ['parse', 'solve', 'symbols'],
      helpers: ['sympyStr'],
      body: `
      const [x, y] = symbols('x y');
      const equation = parse('x**2 - y**2/exp(x)', { locals: { x, y } });
      expect(sympyStr(solve(equation, x, y, { dict: true }))).toBe(${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test_issue_8755' && c.line === 2249) {
    return {
      api: ['parse', 'solve', 'symbols'],
      body: `
      const [x, y] = symbols('x y');
      const equation = parse('-512*y**3 + 1344*(x + 2)**(1/3)*y**2 - 1176*(x + 2)**(2/3)*y - 169*x + 686', { locals: { x, y } });
      expect(solve(equation, y, { unrad: false })).toHaveLength(3);
      `,
    };
  }
  if (c.test === 'test_issue_5132' && c.line === 977) {
    return {
      api: ['cos', 'mul', 'parse', 'pow', 'simplify', 'solve', 'sub', 'symbols', 'tan', 'trigsimp'],
      helpers: ['asItems', 'at', 'recordEquivalent', 'sympyStr'],
      body: `
      const [r, t, x, y] = symbols('r t x y');
      const locals = { r, t, x, y };
      const system = [parse('r - x**2 - y**2', { locals }), parse('tan(t) - y/x', { locals })];
      const result = asItems(solve(system, [x, y])).map(row => asItems(row));
      expect(result).toHaveLength(2);
      for (const row of result) {
        expect(row).toHaveLength(2);
        const a = at(row, 0);
        expect(simplify(trigsimp(sub(pow(a, 2), mul(r, pow(cos(t), 2))))).equals(0)).toBe(true);
        expect(simplify(sub(at(row, 1), mul(a, tan(t)))).equals(0)).toBe(true);
      }
      expect(at(at(result, 0), 0).equals(at(at(result, 1), 0).neg())).toBe(true);
      recordEquivalent(sympyStr(new Set(result), 't'), ${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test_issue_5132' && (c.line === 995 || c.line === 1008)) {
    const zPower = c.line === 995 ? 'z**2' : 'z';
    return {
      api: ['parse', 'solve', 'symbols'],
      helpers: ['asItems', 'recordEquivalent', 'sympyMatches', 'sympyStr'],
      body: `
      const [x, y, z] = symbols('x y z');
      const locals = { x, y, z };
      const system = [parse('${zPower} - sin(y) + exp(2*x)', { locals }), parse('exp(-y) - 3', { locals })];
      const result = new Set<unknown>(asItems(solve(system, x, y)));
      // For the principal logarithm, log(sqrt(A)) = log(A)/2 wherever A is nonzero.
      expect(sympyMatches(result, '{(log(-sqrt(-${zPower} - sin(log(3)))), -log(3)), (log(sqrt(-${zPower} - sin(log(3)))), -log(3))}', 'tt')).toBe(true);
      recordEquivalent(sympyStr(result, 'tt'), ${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test_issue_4793' && c.line === 863) {
    return {
      api: ['Tuple', 'finiteSet', 'parse', 'solve', 'symbols'],
      body: `
      const [x, y] = symbols('x y');
      const locals = { x, y };
      const equation = parse('log(x**2) - y**2/exp(x)', { locals });
      const root = parse('sqrt(exp(x)*log(x**2))', { locals });
      const [unknowns, solutions] = solve(equation, x, y, { set: true });
      expect(unknowns).toEqual([x, y]);
      expect(solutions.equals(finiteSet(Tuple(x, root), Tuple(x, root.neg())))).toBe(true);
      `,
    };
  }
  if (c.test === 'test_issue_5901' && c.line === 1599) {
    return {
      api: ['AppliedUndef', 'Tuple', 'derivative', 'finiteSet', 'parse', 'solve', 'symbols'],
      body: `
      const [a] = symbols('a');
      const f = new AppliedUndef('f', [a]);
      const g = new AppliedUndef('g', [a]);
      const h = new AppliedUndef('h', [a]);
      const G = derivative(g, [[a, 1]]);
      const locals = { f, g, h, G };
      const equation = parse('-f**2*g**2 + f**2*h**2 + G', { locals });
      const root = parse('sqrt(f**2*g**2 - G)/f', { locals });
      const [unknowns, solutions] = solve(equation, h, g, { set: true });
      expect(unknowns).toEqual([h, g]);
      expect(solutions.equals(finiteSet(Tuple(root, g), Tuple(root.neg(), g)))).toBe(true);
      `,
    };
  }
  return undefined;
}
