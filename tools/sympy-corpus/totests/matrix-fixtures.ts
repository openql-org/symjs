// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_matrixbase:test_power:1061': {
    api: ['Matrix', 'MatrixError'],
    body: `
      const matrix = Matrix.of([[3, 0, 0, 0, -3], [0, -3, -3, 0, 3], [0, 3, 0, 3, 0], [0, 0, 3, 0, 3], [3, 0, 0, 3, 0]]);
      expect(() => matrix.pow(10, { method: 'jordan' })).toThrow(MatrixError);
    `,
  },
  'test_matrixbase:test_power:1076': {
    api: ['MatPow', 'Matrix', 'MutableDenseMatrix', 'Sym'],
    body: `
      const n = new Sym('n', { integer: true });
      const matrix = MutableDenseMatrix.from(Matrix.of([[0, 1, 0], [0, 0, 1], [0, 0, 1]]));
      expect(matrix.pow(n)).toBeInstanceOf(MatPow);
    `,
  },
  'test_matrices:test_power:332': {
    api: ['Matrix', 'MatrixError'],
    body: `
      const matrix = Matrix.of([[3, 0, 0, 0, -3], [0, -3, -3, 0, 3], [0, 3, 0, 3, 0], [0, 0, 3, 0, 3], [3, 0, 0, 3, 0]]);
      expect(() => matrix.pow(10, { method: 'jordan' })).toThrow(MatrixError);
    `,
  },
  'test_matrices:test_power:347': {
    api: ['MatPow', 'Matrix', 'MutableDenseMatrix', 'Sym'],
    body: `
      const n = new Sym('n', { integer: true });
      const matrix = MutableDenseMatrix.from(Matrix.of([[0, 1, 0], [0, 0, 1], [0, 0, 1]]));
      expect(matrix.pow(n)).toBeInstanceOf(MatPow);
    `,
  },
  'test_eigen:test_bidiagonalize:359:0': {
    api: ['I', 'Matrix', 'MutableDenseMatrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(-130410564).add(43521778), I.mul(683194652).add(971893209)], [I.mul(-348640892).add(782095536), I.mul(-231094825).add(23484162)]]);
      const matrix = MutableDenseMatrix.from(input);
      const [, band] = bidiagonalDecomposition(matrix, true);
      expect(band.equals(bidiagonalize(matrix, true))).toBe(true);
    `,
  },
  'test_eigen:test_bidiagonalize:361:0': {
    api: ['I', 'ImmutableDenseMatrix', 'Matrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(-130410564).add(43521778), I.mul(683194652).add(971893209)], [I.mul(-348640892).add(782095536), I.mul(-231094825).add(23484162)]]);
      const matrix = ImmutableDenseMatrix(input).matrix;
      const [, band] = bidiagonalDecomposition(matrix, true);
      expect(band.equals(bidiagonalize(matrix, true))).toBe(true);
    `,
  },
  'test_eigen:test_bidiagonalize:363:0': {
    api: ['I', 'Matrix', 'MutableDenseMatrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(-130410564).add(43521778), I.mul(683194652).add(971893209)], [I.mul(-348640892).add(782095536), I.mul(-231094825).add(23484162)]]);
      const matrix = MutableDenseMatrix.from(input);
      const [, band] = bidiagonalDecomposition(matrix, false);
      expect(band.equals(bidiagonalize(matrix, false))).toBe(true);
    `,
  },
  'test_eigen:test_bidiagonalize:365:0': {
    api: ['I', 'ImmutableDenseMatrix', 'Matrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(-130410564).add(43521778), I.mul(683194652).add(971893209)], [I.mul(-348640892).add(782095536), I.mul(-231094825).add(23484162)]]);
      const matrix = ImmutableDenseMatrix(input).matrix;
      const [, band] = bidiagonalDecomposition(matrix, false);
      expect(band.equals(bidiagonalize(matrix, false))).toBe(true);
    `,
  },
  'test_eigen:test_bidiagonalize:359:1': {
    api: ['I', 'Matrix', 'MutableDenseMatrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(914826684).add(252803391), I.mul(-530897812).add(950157577)], [I.mul(-700911987).add(83806779), I.mul(-699898217).add(-394757831)]]);
      const matrix = MutableDenseMatrix.from(input);
      const [, band] = bidiagonalDecomposition(matrix, true);
      expect(band.equals(bidiagonalize(matrix, true))).toBe(true);
    `,
  },
  'test_eigen:test_bidiagonalize:361:1': {
    api: ['I', 'ImmutableDenseMatrix', 'Matrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(914826684).add(252803391), I.mul(-530897812).add(950157577)], [I.mul(-700911987).add(83806779), I.mul(-699898217).add(-394757831)]]);
      const matrix = ImmutableDenseMatrix(input).matrix;
      const [, band] = bidiagonalDecomposition(matrix, true);
      expect(band.equals(bidiagonalize(matrix, true))).toBe(true);
    `,
  },
  'test_eigen:test_bidiagonalize:363:1': {
    api: ['I', 'Matrix', 'MutableDenseMatrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(914826684).add(252803391), I.mul(-530897812).add(950157577)], [I.mul(-700911987).add(83806779), I.mul(-699898217).add(-394757831)]]);
      const matrix = MutableDenseMatrix.from(input);
      const [, band] = bidiagonalDecomposition(matrix, false);
      expect(band.equals(bidiagonalize(matrix, false))).toBe(true);
    `,
  },
  'test_eigen:test_bidiagonalize:365:1': {
    api: ['I', 'ImmutableDenseMatrix', 'Matrix', 'bidiagonalDecomposition', 'bidiagonalize'],
    body: `
      const input = Matrix.of([[I.mul(914826684).add(252803391), I.mul(-530897812).add(950157577)], [I.mul(-700911987).add(83806779), I.mul(-699898217).add(-394757831)]]);
      const matrix = ImmutableDenseMatrix(input).matrix;
      const [, band] = bidiagonalDecomposition(matrix, false);
      expect(band.equals(bidiagonalize(matrix, false))).toBe(true);
    `,
  },
  'test_commonmatrix:test_vec:201:0': {
    api: ['Matrix'],
    body: `
      const v = Matrix.of([[1, 3], [2, 4]]).vec();
      expect(v.get(0, 0).equals(1)).toBe(true);
    `,
  },
  'test_commonmatrix:test_vec:201:1': {
    api: ['Matrix'],
    body: `
      const v = Matrix.of([[1, 3], [2, 4]]).vec();
      expect(v.get(1, 0).equals(2)).toBe(true);
    `,
  },
  'test_commonmatrix:test_vec:201:2': {
    api: ['Matrix'],
    body: `
      const v = Matrix.of([[1, 3], [2, 4]]).vec();
      expect(v.get(2, 0).equals(3)).toBe(true);
    `,
  },
  'test_commonmatrix:test_vec:201:3': {
    api: ['Matrix'],
    body: `
      const v = Matrix.of([[1, 3], [2, 4]]).vec();
      expect(v.get(3, 0).equals(4)).toBe(true);
    `,
  },
  'test_commonmatrix:test_is_anti_symmetric:400': {
    api: ['Matrix', 'mul', 'parse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const squared = parse('(x + 1)**2', { symbols: { x } });
      const expanded = parse('x**2 + 2*x + 1', { symbols: { x } });
      const m = Matrix.of([[0, expanded, y], [squared.neg(), 0, mul(x, y)], [y.neg(), mul(-1, x, y), 0]]);
      expect(m.isAntiSymmetric(false)).toBe('unknown');
      expect(m.isAntiSymmetric()).toBe(true);
    `,
  },
  'test_commonmatrix:test_is_anti_symmetric:401': {
    api: ['Matrix', 'mul', 'parse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const squared = parse('(x + 1)**2', { symbols: { x } });
      const expanded = parse('x**2 + 2*x + 1', { symbols: { x } });
      const m = Matrix.of([[0, expanded, y], [squared.neg(), 0, mul(x, y)], [y.neg(), mul(-1, x, y), 0]]);
      expect(m.isAntiSymmetric((entry) => entry)).toBe('unknown');
      expect(m.isAntiSymmetric()).toBe(true);
    `,
  },
  'test_commonmatrix:test_permute:691': {
    api: ['Matrix', 'Sym'],
    body: `
      const m = Matrix.eye(3);
      expect(() => Reflect.apply(Reflect.get(m, 'permute'), m, [new Sym('x')])).toThrow(RangeError);
    `,
  },
  'test_commonmatrix:test_matmul:887': {
    api: ['Matrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      expect(() => Reflect.apply(Reflect.get(m, 'matmul'), m, [2])).toThrow(TypeError);
    `,
  },
  'test_commonmatrix:test_non_matmul:921': {
    api: ['Matrix', 'SymFunction'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const foo = SymFunction('foo', { nargs: 0 })();
      expect(m.rmultiply(foo).equals(Matrix.of([[foo, foo.mul(2)], [foo.mul(3), foo.mul(4)]]))).toBe(true);
    `,
  },
  'test_commonmatrix:test_non_matmul:922': {
    api: ['Matrix', 'SymFunction'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const foo = SymFunction('foo', { nargs: 0 })();
      expect(m.mul(foo).equals(Matrix.of([[foo, foo.mul(2)], [foo.mul(3), foo.mul(4)]]))).toBe(true);
    `,
  },
  'test_commonmatrix:test_diagonal:1070': {
    api: ['Matrix', 'pi'],
    body: `
      expect(() => Matrix.eye(3).diagonal(pi)).toThrow(RangeError);
    `,
  },
  'test_commonmatrix:test_issue_13774:1204': {
    api: ['Matrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      expect(() => Reflect.apply(Reflect.get(m, 'rmultiply'), m, [[1, 1]])).toThrow(TypeError);
    `,
  },
  'test_commonmatrix:test_rmul_pr19860:1243': {
    api: ['Matrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      expect(m.rmultiply(m).equals(Matrix.of([[7, 10], [15, 22]]))).toBe(true);
    `,
  },
  'test_interactions:test_IM_MM:27': {
    api: ['ImmutableMatrix', 'Matrix', 'MutableDenseMatrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const mm = MutableDenseMatrix.from(m);
      const im = ImmutableMatrix(m);
      expect(im.add(mm)).toBeInstanceOf(ImmutableMatrix);
    `,
  },
  'test_interactions:test_IM_MM:28': {
    api: ['ImmutableMatrix', 'Matrix', 'MutableDenseMatrix'],
    helpers: ['asInstance'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const mm = MutableDenseMatrix.from(m);
      const im = ImmutableMatrix(m);
      expect(asInstance(im.mul(2), ImmutableMatrix).add(mm)).toBeInstanceOf(ImmutableMatrix);
    `,
  },
  'test_interactions:test_ME_MM:33': {
    api: ['Identity', 'Matrix', 'MatrixExpr', 'MutableDenseMatrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const mm = MutableDenseMatrix.from(m);
      expect(Identity(2).add(mm)).toBeInstanceOf(MatrixExpr);
    `,
  },
  'test_interactions:test_ME_MM:34': {
    api: ['MatAdd', 'Matrix', 'MatrixSymbol', 'MutableDenseMatrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const mm = MutableDenseMatrix.from(m);
      expect(new MatrixSymbol('X', 2, 2).add(mm)).toBeInstanceOf(MatAdd);
    `,
  },
  'test_sparse:test_sparse_matrix:548': {
    api: ['MutableSparseMatrix'],
    body: `
      const m = MutableSparseMatrix.eye(2);
      expect(m).toBeInstanceOf(MutableSparseMatrix);
      expect(m.nnz()).toBe(2);
    `,
  },
  'test_sparse:test_errors:581': {
    api: ['MutableSparseMatrix'],
    body: `
      expect(() => new MutableSparseMatrix(1.4, 2, () => 0)).toThrow(RangeError);
    `,
  },
  'test_sparse:test_errors:586': {
    api: ['MutableSparseMatrix'],
    body: `
      const m = new MutableSparseMatrix([[1, 2], [3, 4]]);
      expect(() => Reflect.apply(Reflect.get(m, 'copyinList'), m, [0, 1, new Set()])).toThrow(TypeError);
    `,
  },
  'test_matrixbase:test_args:848': {
    api: ['Matrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      expect(m.flat().map(value => value.toNumber())).toEqual([1, 2, 3, 4]);
    `,
  },
  'test_matrixbase:test_multiplication:986': {
    api: ['Matrix', 'Sym'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const x = new Sym('x');
      const result = m.mul(x);
      expect(result).toBeInstanceOf(Matrix);
      expect(result.equals(Matrix.of([[x, x.mul(2)], [x.mul(3), x.mul(4)]]))).toBe(true);
    `,
  },
  'test_matrixbase:test_multiplication:996': {
    api: ['Matrix'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      const result = m.rmultiply(5);
      expect(result).toBeInstanceOf(Matrix);
      expect(result.equals(Matrix.of([[5, 10], [15, 20]]))).toBe(true);
    `,
  },
  'test_matrixbase:test_creation:1515': {
    api: ['Matrix', 'Tuple'],
    body: `
      const [a, b] = [Tuple(1), Tuple(2)];
      const m = Matrix.of([[a, b]]);
      expect(m.toArray()).toEqual([[a, b]]);
    `,
  },
  'test_matrixbase:test_creation:1517': {
    api: ['Matrix', 'Tuple'],
    body: `
      const [a, b] = [Tuple(1), Tuple(2)];
      const m = Matrix.of([[a, b]]);
      expect(m.T.toArray()).toEqual([[a], [b]]);
    `,
  },
  'test_matrixbase:test_creation:1550': {
    api: ['MutableDenseMatrix'],
    body: `
      const original = MutableDenseMatrix.of([[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
      const copy = MutableDenseMatrix.from(original);
      expect(copy).not.toBe(original);
      expect(copy.equals(original)).toBe(true);
      copy.set(0, 0, 0);
      expect(original.get(0, 0).equals(1)).toBe(true);
    `,
  },
  'test_matrixbase:test_issue_3950:2024': {
    api: ['Matrix'],
    helpers: ['pyItems', 'pyEquals'],
    body: `
      const m = Matrix.col(1, 2);
      expect(pyItems([]).some((value) => pyEquals(value, m))).toBe(false);
    `,
  },
  'test_matrixbase:test_issue_3950:2025': {
    api: ['Matrix'],
    helpers: ['pyItems', 'pyEquals'],
    body: `
      const m = Matrix.col(1, 2);
      expect(pyItems([1]).some((value) => pyEquals(value, m))).toBe(false);
    `,
  },
  'test_matrixbase:test_issue_3749:2122': {
    api: ['Matrix', 'S', 'Sym', 'parse'],
    body: `
      const x = new Sym('x');
      const e = (text: string) => parse(text, { symbols: { x } });
      const m = Matrix.of([[x, e('-x'), e('x**2')], [e('exp(x)'), e('1/x - exp(-x)'), e('x + 1/x')]]);
      const { Infinity: inf, NegativeInfinity: negInf } = S;
      expect(m.limit(x, inf).equals(Matrix.of([[inf, negInf, inf], [inf, 0, inf]]))).toBe(true);
    `,
  },
  'test_matrixbase:test_diag:2227': {
    api: ['Matrix'],
    body: `
      expect(() => Reflect.apply(Reflect.get(Matrix, 'diag'), Matrix, [1, 2, [3]])).toThrow(TypeError);
    `,
  },
  'test_matrixbase:test_creation_args:2265': {
    api: ['MutableDenseMatrix'],
    body: `
      expect(() => Reflect.apply(Reflect.get(MutableDenseMatrix, 'of'), MutableDenseMatrix, [[1, [2]]])).toThrow(RangeError);
    `,
  },
  'test_matrixbase:test_diff:2726': {
    api: ['Matrix', 'MutableDenseMatrix', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const m = MutableDenseMatrix.of([[1, 4, x], [y, 2, 4]]);
      const derivative = m.diff(x);
      expect(derivative).toBeInstanceOf(MutableDenseMatrix);
      expect(derivative.equals(Matrix.of([[0, 0, 1], [0, 0, 0]]))).toBe(true);
    `,
  },
  'test_matrixbase:test_print_nonzero:3005': {
    api: ['Matrix', 'printNonzero'],
    body: `
      expect(printNonzero(Matrix.eye(3))).toBe("[X  ]\\n[ X ]\\n[  X]");
    `,
  },
  'test_matrixbase:test_print_nonzero:3007': {
    api: ['Matrix', 'printNonzero'],
    body: `
      expect(printNonzero(Matrix.eye(3), '.')).toBe("[.  ]\\n[ . ]\\n[  .]");
    `,
  },
  'test_matrixbase:test_DeferredVector:3085': {
    api: ['DeferredVector'],
    body: `
      expect(new DeferredVector('test').repr()).toBe("DeferredVector('test')");
    `,
  },
  'test_repmatrix:test_matrix_inv_mod:49': {
    api: ['Matrix', 'invMod', 'rational'],
    body: `
      const m = Matrix.of([[1, 2], [3, 4]]);
      expect(() => invMod(m, rational(1, 2))).toThrow(TypeError);
    `,
  },
  'test_matrices:test_row_op:3152': {
    api: ['Matrix', 'elementaryRowOp'],
    body: `
      expect(() => Reflect.apply(elementaryRowOp, undefined, [Matrix.eye(3), { op: 'abc' }])).toThrow(RangeError);
    `,
  },
  'test_matrices:test_row_op:3153': {
    api: ['Matrix', 'elementaryRowOp'],
    body: `
      expect(() => Reflect.apply(elementaryRowOp, undefined, [Matrix.eye(3)])).toThrow(RangeError);
    `,
  },
  'test_matrices:test_col_op:3188': {
    api: ['Matrix', 'elementaryColOp'],
    body: `
      expect(() => Reflect.apply(elementaryColOp, undefined, [Matrix.eye(3), { op: 'abc' }])).toThrow(RangeError);
    `,
  },
  'test_matrices:test_col_op:3189': {
    api: ['Matrix', 'elementaryColOp'],
    body: `
      expect(() => Reflect.apply(elementaryColOp, undefined, [Matrix.eye(3)])).toThrow(RangeError);
    `,
  },
  'test_matrixbase:test_diff_by_matrix:2761': {
    api: ['Array', 'Matrix', 'MutableDenseMatrix', 'symbols'],
    body: `
      const [x, y, z, t, a, b] = symbols('x y z t a b');
      const m = MutableDenseMatrix.of([[x, y], [z, t]]);
      const derivative = m.diff(Matrix.col(a, b));
      expect(derivative.equals(Array(new globalThis.Array<number>(8).fill(0), [2, 1, 2, 2]))).toBe(true);
    `,
  },
  'test_matrices:test_diff_by_matrix:2033': {
    api: ['Array', 'Matrix', 'MutableDenseMatrix', 'symbols'],
    body: `
      const [x, y, z, t, a, b] = symbols('x y z t a b');
      const m = MutableDenseMatrix.of([[x, y], [z, t]]);
      const derivative = m.diff(Matrix.col(a, b));
      expect(derivative.equals(Array(new globalThis.Array<number>(8).fill(0), [2, 1, 2, 2]))).toBe(true);
    `,
  },
  'test_matrixbase:test_diff_by_matrix:2768': {
    api: ['Array', 'Matrix', 'symbols'],
    body: `
      const [a, b] = symbols('a b');
      const derivative = Matrix.col(a, b).diff(Array([a, b], [2]));
      expect(derivative.equals(Array([1, 0, 0, 1], [2, 2, 1]))).toBe(true);
    `,
  },
  'test_matrices:test_diff_by_matrix:2040': {
    api: ['Array', 'Matrix', 'symbols'],
    body: `
      const [a, b] = symbols('a b');
      const derivative = Matrix.col(a, b).diff(Array([a, b], [2]));
      expect(derivative.equals(Array([1, 0, 0, 1], [2, 2, 1]))).toBe(true);
    `,
  },
  'test_matrixbase:test_jordan_form_complex_issue_9274:2476': {
    api: ['Matrix', 'S', 'jordanForm'],
    body: `
      const m = Matrix.of([[2, 4, 1, 0], [-4, 2, 0, 1], [0, 0, 2, 4], [0, 0, -4, 2]]);
      const [basis, jordan] = jordanForm(m);
      expect(basis.rank()).toBe(m.rows);
      expect(m.mul(basis).equalsSimplified(basis.mul(jordan))).toBe(true);
      expect(jordan.data.every((entry, k) => {
        const delta = k % jordan.cols - Math.floor(k / jordan.cols);
        return delta === 0 || entry.equals(S.Zero) || delta === 1 && entry.equals(S.One);
      })).toBe(true);
    `,
  },
  'test_matrices:test_jordan_form_complex_issue_9274:1742': {
    api: ['Matrix', 'S', 'jordanForm'],
    body: `
      const m = Matrix.of([[2, 4, 1, 0], [-4, 2, 0, 1], [0, 0, 2, 4], [0, 0, -4, 2]]);
      const [basis, jordan] = jordanForm(m);
      expect(basis.rank()).toBe(m.rows);
      expect(m.mul(basis).equalsSimplified(basis.mul(jordan))).toBe(true);
      expect(jordan.data.every((entry, k) => {
        const delta = k % jordan.cols - Math.floor(k / jordan.cols);
        return delta === 0 || entry.equals(S.Zero) || delta === 1 && entry.equals(S.One);
      })).toBe(true);
    `,
  },
  'test_eigen:test_issue_20582:626': {
    api: ['CRootOf', 'Matrix', 'Poly', 'eigenvects', 'xreplace'],
    helpers: ['at', 'asInstance'],
    body: `
      const m = Matrix.of([[5, -5, -3, 2, -7], [-2, -5, 0, 2, 1], [-2, -7, -5, -2, -6], [7, 10, 3, 9, -2], [4, -10, 3, -8, -4]]);
      const pairs = eigenvects(m);
      expect(pairs).toHaveLength(5);
      for (const [value, multiplicity, vectors] of pairs) {
        const root = asInstance(value, CRootOf);
        const minimal = Poly.from(root.poly, [root.gen]);
        expect(multiplicity).toBe(1);
        expect(vectors).toHaveLength(1);
        const vector = at(vectors, 0);
        expect(vector.isZero).toBe(false);
        const residual = m.mul(vector).sub(vector.scale(value));
        expect(residual.data.every((entry) => Poly.from(xreplace(entry, [[value, root.gen]]), [root.gen]).rem(minimal).isZero)).toBe(true);
      }
    `,
  },
  'test_solvers:test_LUsolve:117': {
    api: ['Matrix', 'NotImplementedError', 'luSolve'],
    body: `
      const m = Matrix.of([[0, -1, 2], [5, 10, 7]]);
      const rhs = Matrix.of([[-2], [15]]);
      expect(() => luSolve(m, rhs)).toThrow(NotImplementedError);
    `,
  },
  'test_solvers:test_LDLsolve:241': {
    api: ['Matrix', 'NonInvertibleMatrixError', 'gaussJordanSolve', 'matrixSolve'],
    body: `
      const m = Matrix.of([[-5, -3, -4], [-3, -7, 7]]);
      const rhs = Matrix.of([[-53], [-87]]);
      const [family, parameters] = gaussJordanSolve(m, rhs);
      expect(parameters.rows).toBeGreaterThan(0);
      expect(m.mul(family).equalsSimplified(rhs)).toBe(true);
      expect(() => matrixSolve(m, rhs)).toThrow(NonInvertibleMatrixError);
    `,
  },
  'test_solvers:test_cramer_solve_errors:607:1': {
    api: ['Matrix', 'NonSquareMatrixError', 'cramerSolve'],
    body: `
      const m = Matrix.of([[0, -1, 2], [5, 10, 7]]);
      const rhs = Matrix.of([[-2], [15]]);
      expect(() => cramerSolve(m, rhs, { detMethod: (a) => a.det() })).toThrow(NonSquareMatrixError);
    `,
  },
  'test_matrixbase:test_inverse_symbolic_float_issue_26821:1787': {
    api: [],
    checks: ['symbolicFilterMatrixCheck'],
    body: `
      expect(symbolicFilterMatrixCheck('inverse', 'identity')).toBe(true);
    `,
  },
  'test_matrixbase:test_inverse_symbolic_float_issue_26821:1791': {
    api: [],
    checks: ['symbolicFilterMatrixCheck'],
    body: `
      expect(symbolicFilterMatrixCheck('inverse', 'coefficients')).toBe(true);
    `,
  },
  'test_matrixbase:test_matrix_exponential_issue_26821:1810': {
    api: [],
    checks: ['symbolicFilterMatrixCheck'],
    body: `
      expect(symbolicFilterMatrixCheck('exponential', 'identity')).toBe(true);
    `,
  },
  'test_matrixbase:test_matrix_exponential_issue_26821:1813': {
    api: [],
    checks: ['symbolicFilterMatrixCheck'],
    body: `
      expect(symbolicFilterMatrixCheck('exponential', 'coefficients')).toBe(true);
    `,
  },
};

const repeated: Readonly<Record<string, string>> = {
  'test_matrices:test_DeferredVector:2381': 'test_matrixbase:test_DeferredVector:3085',
  'test_matrices:test_args:96': 'test_matrixbase:test_args:848',
  'test_matrices:test_creation:760': 'test_matrixbase:test_creation:1515',
  'test_matrices:test_creation:762': 'test_matrixbase:test_creation:1517',
  'test_matrices:test_creation:795': 'test_matrixbase:test_creation:1550',
  'test_matrices:test_creation_args:1531': 'test_matrixbase:test_creation_args:2265',
  'test_matrices:test_diag:1474': 'test_matrixbase:test_diag:2227',
  'test_matrices:test_diff:1998': 'test_matrixbase:test_diff:2726',
  'test_matrices:test_issue_3749:1369': 'test_matrixbase:test_issue_3749:2122',
  'test_matrices:test_issue_3950:1247': 'test_matrixbase:test_issue_3950:2024',
  'test_matrices:test_issue_3950:1248': 'test_matrixbase:test_issue_3950:2025',
  'test_matrices:test_multiplication:231': 'test_matrixbase:test_multiplication:986',
  'test_matrices:test_multiplication:241': 'test_matrixbase:test_multiplication:996',
  'test_matrices:test_print_nonzero:2301': 'test_matrixbase:test_print_nonzero:3005',
  'test_matrices:test_print_nonzero:2303': 'test_matrixbase:test_print_nonzero:3007',
  'test_matrixbase:test_issue_13774:772': 'test_commonmatrix:test_issue_13774:1204',
  'test_matrixbase:test_matmul:499': 'test_commonmatrix:test_matmul:887',
  'test_matrixbase:test_non_matmul:533': 'test_commonmatrix:test_non_matmul:921',
  'test_matrixbase:test_non_matmul:534': 'test_commonmatrix:test_non_matmul:922',
  'test_matrixbase:test_permute:391': 'test_commonmatrix:test_permute:691',
  'test_matrixbase:test_rmul_pr19860:814': 'test_commonmatrix:test_rmul_pr19860:1243',
  'test_reductions:test_col_op:52': 'test_matrices:test_col_op:3188',
  'test_reductions:test_col_op:53': 'test_matrices:test_col_op:3189',
  'test_reductions:test_row_op:16': 'test_matrices:test_row_op:3152',
  'test_reductions:test_row_op:17': 'test_matrices:test_row_op:3153',
};

export function matrixFixture(c: {
  module: string; test?: string; line?: number; pick?: number | number[];
  self?: { [key: string]: unknown }; kwargs?: Record<string, unknown>;
}): Fixture | undefined {
  if (!c.module.startsWith('sympy.matrices.tests.')) return undefined;
  let subcase = c.test === 'test_vec' && typeof c.pick === 'number' ? `:${c.pick}` : '';
  if (c.test === 'test_bidiagonalize' && c.self?.['t'] === 'Matrix') {
    const data = c.self['rows'] as { args?: { p?: string }[] }[][];
    subcase = data[0]?.[0]?.args?.[0]?.p === '252803391' ? ':1' : ':0';
  }
  if (c.test === 'test_cramer_solve_errors' && (c.kwargs?.['det_method'] as { t?: string } | undefined)?.t === 'JsFunc') subcase = ':1';
  const key = `${c.module.split('.').at(-1)}:${c.test}:${c.line}${subcase}`;
  return fixtures[repeated[key] ?? key];
}
