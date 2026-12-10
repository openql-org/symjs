// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_matexpr:test_MatrixSymbol:173': {
    api: ['MatrixSymbol', 'symbols'],
    body: `
      const [n, m, t] = symbols('n m t');
      const x = MatrixSymbol('X', n, m);
      // @ts-expect-error -- a matrix symbol is not callable
      expect(() => x(t)).toThrow(TypeError);
    `,
  },
  'test_matexpr:test_MatMul_postprocessor:435': {
    api: ['ImmutableDenseMatrix', 'Matrix', 'ZeroMatrix', 'mul'],
    body: `
      const z = ImmutableDenseMatrix(Matrix.zeros(2, 2));
      const left = mul(0, z);
      const right = mul(z, 0);
      expect(left.equals(right)).toBe(true);
      expect(right.equals(z) || right.equals(ZeroMatrix(2, 2))).toBe(true);
    `,
  },
  'test_funcmatrix:test_funcmatrix_creation:22': {
    api: ['FunctionMatrix', 'Matrix', 'S'],
    body: `
      // JavaScript callbacks are supported as index functions.
      expect(FunctionMatrix(2, 2, (_i, _j) => S.Zero).asExplicit().equals(Matrix.zeros(2, 2))).toBe(true);
    `,
  },
  'test_diagonal:test_DiagonalOf:79': {
    api: ['DiagonalOf', 'MatrixSymbol', 'Min', 'S', 'symbols'],
    body: `
      const [n, m] = symbols('n m');
      const [rows, cols] = DiagonalOf(MatrixSymbol('x', n, m)).shape;
      expect(rows.equals(Min(n, m))).toBe(true);
      expect(cols).toBe(S.One);
    `,
  },
  'test_hadamard:test_canonicalize:51': {
    api: ['HadamardProduct', 'MatrixSymbol'],
    body: `
      const x = MatrixSymbol('X', 2, 2);
      expect(HadamardProduct(x)).toBeInstanceOf(HadamardProduct);
    `,
  },
};

// The corpus records the already-computed MatAdd/MatMul as the receiver of
// the class flag. Rebuild the original operation so its result is exercised.
function blockOperation(test: string, line: number | undefined): Fixture | undefined {
  const operations: Readonly<Record<string, readonly [string, string, string]>> = {
    'test_BlockMatrix:81': ['mul', 'M', 'MatMul'],
    'test_BlockMatrix:82': ['blockmul', 'M', 'MatMul'],
    'test_BlockMatrix:84': ['add', 'N', 'MatAdd'],
    'test_BlockMatrix:85': ['blockadd', 'N', 'MatAdd'],
    'test_squareBlockMatrix:157': ['add', 'Q', 'MatAdd'],
    'test_squareBlockMatrix:158': ['mul', 'Q', 'MatMul'],
    'test_BlockDiagMatrix:287': ['mul', 'M.mul(2)', 'MatMul'],
    'test_BlockDiagMatrix:288': ['add', 'M.mul(2)', 'MatAdd'],
    'test_BlockDiagMatrix:290': ['blockmul', 'M', 'MatMul'],
    'test_BlockDiagMatrix:291': ['blockadd', 'M', 'MatAdd'],
  };
  const operation = operations[`${test}:${line}`];
  if (!operation) return undefined;
  const [method, operand, head] = operation;
  const setup = test === 'test_BlockMatrix'
    ? [
      "const n = new Sym('n', { integer: true });",
      "const m = new Sym('m', { integer: true });",
      "const k = new Sym('k', { integer: true });",
      "const l = new Sym('l', { integer: true });",
      "const x = BlockMatrix([[MatrixSymbol('A', n, m), MatrixSymbol('B', n, k)], [MatrixSymbol('C', l, m), MatrixSymbol('D', l, k)]]);",
      operand === 'M'
        ? "const M = MatrixSymbol('M', add(m, k), new Sym('p', { integer: true }));"
        : "const N = MatrixSymbol('N', add(n, l), add(m, k));",
    ]
    : test === 'test_squareBlockMatrix'
      ? [
        "const n = new Sym('n', { integer: true });",
        "const m = new Sym('m', { integer: true });",
        "const x = BlockMatrix([[MatrixSymbol('A', n, n), MatrixSymbol('B', n, m)], [MatrixSymbol('C', m, n), MatrixSymbol('D', m, m)]]);",
        "const size = add(n, m);",
        "const Q = MatrixSymbol('Q', size, size);",
      ]
      : [
        "const n = new Sym('n', { integer: true });",
        "const m = new Sym('m', { integer: true });",
        "const l = new Sym('l', { integer: true });",
        "const x = BlockDiagMatrix(MatrixSymbol('A', n, n), MatrixSymbol('B', m, m), MatrixSymbol('C', l, l));",
        "const size = add(n, m, l);",
        "const M = MatrixSymbol('M', size, size);",
      ];
  return {
    api: [test === 'test_BlockDiagMatrix' ? 'BlockDiagMatrix' : 'BlockMatrix', 'MatrixSymbol', 'Sym', 'add', head],
    body: '\n' + [...setup, `expect(x.${method}(${operand})).toBeInstanceOf(${head});`].map((line) => '      ' + line).join('\n'),
  };
}

export function matrixExpressionFixture(c: { module: string; test?: string; line?: number; memberChoices?: readonly unknown[] }): Fixture | undefined {
  const prefix = 'sympy.matrices.expressions.tests.';
  if (!c.module.startsWith(prefix) || c.test === undefined) return undefined;
  const module = c.module.slice(prefix.length);
  if (module === 'test_matexpr' && c.test === 'test_MatMul_postprocessor' && c.line === 435 && !c.memberChoices) return undefined;
  return fixtures[`${module}:${c.test}:${c.line}`] ??
    (module === 'test_blockmatrix' ? blockOperation(c.test, c.line) : undefined);
}
