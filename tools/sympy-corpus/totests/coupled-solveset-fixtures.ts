// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// These assertions compare entire parameterized tuples so each coordinate
// uses the intended integer index.
const quadraticReference = '{(-log(3), -sqrt(-exp(2*x) - sin(log(3)))), (-log(3), sqrt(-exp(2*x) - sin(log(3)))), ' +
  '(ImageSet(Lambda(_n, 2*_n*I*pi - log(3)), Integers), ImageSet(Lambda(_n, -sqrt(-exp(2*x) + sin(2*_n*I*pi - log(3)))), Integers)), ' +
  '(ImageSet(Lambda(_n, 2*_n*I*pi - log(3)), Integers), ImageSet(Lambda(_n, sqrt(-exp(2*x) + sin(2*_n*I*pi - log(3)))), Integers))}';

function quadraticFixture(substitution: boolean) {
  return {
    api: ['ImageSet', 'Integers', 'Tuple', 'parse', 'symbols', 'union', ...(substitution ? ['substitution'] : ['SetOp', 'nonlinsolve'])],
    checks: ['dumeq'],
    helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
    body: `
      const [x, y, z] = symbols('x y z'${substitution ? ', { real: true }' : ''});
      const locals = { x, y, z };
      const equations = [parse('z**2 - sin(y) + exp(2*x)', { locals }), parse('exp(-y) - 3', { locals })];
      ${substitution ? `const result = substitution(equations, [y, z]);
      const actual = result.map((row) => {
        expect(row).toHaveLength(2);
        const yImage = asInstance(row[0], ImageSet);
        const zImage = asInstance(row[1], ImageSet);
        expect(yImage.variable.equals(zImage.variable)).toBe(true);
        expect(yImage.base.equals(Integers) && zImage.base.equals(Integers)).toBe(true);
        return new ImageSet(yImage.variable, Tuple(yImage.expr, zImage.expr), Integers);
      });` : `const result = asInstance(nonlinsolve(equations, [y, z], { asSet: true }), SetOp);
      expect(result.op).toBe('Union');
      const actual = result.args;`}
      const [n] = symbols('n');
      const yValue = parse('2*pi*I*n - log(3)', { locals: { n } });
      const root = parse('sqrt(sin(t) - exp(2*x))', { locals: { t: yValue, x } });
      const expected = [root, root.neg()].map((value) => new ImageSet(n, Tuple(yValue, value), Integers));
      expect(actual).toHaveLength(expected.length);
      expect(dumeq(union(...actual), union(...expected))).toBe(true);
      // A single integer fixes y and both possible roots of the second equation.
      // The reference's two scalar rows are the n = 0 instances of these families.
      recordEquivalent(sympyStr(result), ${JSON.stringify(quadraticReference)});
      `,
  };
}

export function coupledSolveSetFixture(c: { test?: string; line?: number; fn: string }) {
  if (c.test === 'test_nonlinsolve_complex' && c.line === 1971 && c.fn === 'nonlinsolve') {
    const reference = '{(ImageSet(Lambda(_n, I*(2*_n*pi + pi) + log(sin(log(3)))), Integers), -log(3)), ' +
      '(ImageSet(Lambda(_n, I*(2*_n*pi + arg(sin(2*_n*I*pi - log(3)))) + log(Abs(sin(2*_n*I*pi - log(3))))), Integers), ' +
      'ImageSet(Lambda(_n, 2*_n*I*pi - log(3)), Integers))}';
    return {
      api: ['ConditionSet', 'ImageSet', 'Integers', 'Ne', 'Tuple', 'nonlinsolve', 'parse', 'sin', 'symbols'],
      checks: ['dumeq'],
      helpers: ['recordCorrectedReference', 'sympyStr'],
      body: `
      const [x, y, n, m] = symbols('x y n m');
      const equations = [parse('exp(x) - sin(y)', { locals: { x, y } }), parse('exp(-y) - 3', { locals: { y } })];
      const result = nonlinsolve(equations, [x, y], { asSet: true });
      const yValue = parse('2*pi*I*n - log(3)', { locals: { n } });
      const xValue = parse('log(sin(t)) + 2*pi*I*m', { locals: { t: yValue, m } });
      const domain = ConditionSet.of(n, Ne(sin(yValue), 0), Integers);
      const expected = new ImageSet(Tuple(n, m), Tuple(xValue, yValue), domain, Integers);
      expect(dumeq(result, expected)).toBe(true);
      recordCorrectedReference(sympyStr(result), ${JSON.stringify(reference)},
        'The second equation fixes y = -log(3) + 2*pi*I*n. Its sine never vanishes: the zeros are real multiples of pi, and 0 < log(3) < pi handles n = 0. ' +
        'For every integer n the first equation therefore has x = log(sin(y)) + 2*pi*I*m for an independent integer m. The reference reuses n in both roles, missing other x values for n != 0 if synchronized and pairing unrelated coordinates if read as a product.');
      `,
    };
  }
  if (c.test === 'test_issue_5132_1' && c.line === 2243 && c.fn === 'nonlinsolve') return quadraticFixture(false);
  if (c.test === 'test_issue_5132_substitution' && c.line === 2435 && c.fn === 'substitution') return quadraticFixture(true);
  if (c.test === 'test_issue_5132_2' && c.line === 2256 && c.fn === 'nonlinsolve') {
    const reference = '{(log(-z**2 + sin(y))/2, z), (ImageSet(Lambda(_n, I*(2*_n*pi + arg(-z**2 + sin(y)))/2 + log(Abs(z**2 - sin(y)))/2), Integers), z)}';
    return {
      api: ['Complexes', 'ImageSet', 'Sym', 'Tuple', 'nonlinsolve', 'parse', 'union'],
      checks: ['dumeq'],
      helpers: ['recordEquivalent', 'sympyStr'],
      body: `
      const x = new Sym('x', { real: true });
      const y = new Sym('y', { real: true });
      const z = new Sym('z');
      const u = new Sym('u');
      const equation = parse('z**2 - sin(y) + exp(2*x)', { locals: { x, y, z } });
      const result = nonlinsolve([equation], [x, z], { asSet: true });
      const root = parse('sqrt(sin(y) - exp(2*u))', { locals: { u, y } });
      const expected = union(...[root, root.neg()].map((value) => new ImageSet(u, Tuple(u, value), Complexes)));
      expect(dumeq(result, expected)).toBe(true);
      // In the complex solver domain the two square roots exhaust z for every x.
      // Conversely A = sin(y) - z**2 must be nonzero, and all x are (log(A) + 2*pi*I*n)/2.
      // This is the reference's polar logarithm on its domain, including the redundant principal case.
      recordEquivalent(sympyStr(result), ${JSON.stringify(reference)});
      `,
    };
  }
  if (c.test === 'test_issue_14565' && c.line === 2512 && c.fn === 'nonlinsolve') {
    return {
      api: ['I', 'ImageSet', 'Integers', 'Tuple', 'mul', 'nonlinsolve', 'parse', 'symbols'],
      checks: ['dumeq'],
      helpers: ['recordCorrectedReference', 'sympyStr'],
      body: `
      const [k, m, n] = symbols('k m n');
      const equations = [parse('k + m', { locals: { k, m } }), parse('k + m*exp(-2*pi*k)', { locals: { k, m } })];
      const result = nonlinsolve(equations, [k, m], { asSet: true });
      const expected = new ImageSet(n, Tuple(mul(-1, I, n), mul(I, n)), Integers);
      expect(dumeq(result, expected)).toBe(true);
      recordCorrectedReference(sympyStr(result), '{(-I*n, ImageSet(Lambda(n, I*n), Integers))}',
        'Substituting m = -k gives k*(1 - exp(-2*pi*k)) = 0. The exponential equation gives k = -I*n for all integers n and includes k = 0. ' +
        'The reference leaves n free in k and binds it only in the set for m. One integer must bind the entire tuple (-I*n, I*n).');
      `,
    };
  }
  return undefined;
}
