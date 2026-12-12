// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/matrices/matrix.ts.
//
// The Matrix class: construction, arithmetic, indexing, slicing and the dense matrix methods. Expected
// values are SymPy 1.14 results.

import { describe, expect, it, vi } from 'vitest';
import { add, type Expr, type ExprLike, fn, type FnName, I, ImmutableMatrix, Lambda, Matrix, MutableDenseNDimArray, NDimArray, NotLoadedError, SymArray, mul, pow, MutableMatrix, NonInvertibleMatrixError, NonSquareMatrixError, parse, pi, Rational, ShapeError, sqrt, symbols } from '../../src';
import { cast } from '../../src/core/guard';
import { matrixHooks } from '../../src/matrices/matrix';
import { inspect } from 'node:util';
import { sympifyMethod } from '../../src/core/sympify';

const [a, b, c, d] = symbols('a b c d');
const [x, lam] = symbols('x lambda');
const s = (v: unknown): string => String(v);
const M = Matrix.of([[1, 2], [3, 4]]);

describe('Matrix', () => {
  it('updates dimensions when mutable rows and columns are deleted', () => {
    const m = MutableMatrix.of([[1, 2], [3, 4]]);
    m.rowDel(0);
    expect([m.rows, m.cols, String(m)]).toEqual([1, 2, 'Matrix([[3, 4]])']);
    m.colDel(0);
    expect([m.rows, m.cols, String(m)]).toEqual([1, 1, 'Matrix([[4]])']);
  });
  it('does not treat an unsimplified numerical zero as provably nonzero', () => {
    const zero = parse('sin(1)**2 + cos(1)**2 - 1');
    expect(zero.isNumber).toBe(true);
    const m = Matrix.of([[zero]]);
    expect(m.isAntiSymmetric(false)).toBe('unknown');
    expect(m.isAntiSymmetric()).toBe(true);
  });
  it('passes complex expansion hints to entries', () => {
    const m = Matrix.of([[parse('exp(2*I*pi/3)/sqrt(3)')]]);
    expect(String(m.expand({ complex: true }))).toBe('Matrix([[-sqrt(3)/6 + I/2]])');
  });
  it('basic algebra', () => {
    const m = Matrix.of([[a, b], [c, d]]);
    expect(m.det().toString()).toBe('a*d - b*c');
    expect(m.trace().toString()).toBe('a + d');
    expect(m.transpose().toString()).toBe('Matrix([[a, c], [b, d]])');
    expect(m.mul(Matrix.eye(2)).equals(m)).toBe(true);
    expect(m.inv().mul(m).simplify().equals(Matrix.eye(2))).toBe(true);
  });
  it('simplifies rational-function characteristic polynomial coefficients', () => {
    const [ki, kw, ua] = symbols('K_i K_w UA');
    const m = Matrix.of([
      [parse('-K_i - UA + K_i**2/(K_i + K_w)'), parse('K_i*K_w/(K_i + K_w)')],
      [parse('K_i*K_w/(K_i + K_w)'), parse('-K_w + K_w**2/(K_i + K_w)')],
    ]);
    expect(m.charpolyCoeffs().map(String)).toEqual([
      '1', '(2*K_i*K_w + K_i*UA + K_w*UA)/(K_i + K_w)', 'K_i*K_w*UA/(K_i + K_w)',
    ]);
    expect(m.charpoly(lam).subs([[ki, 1], [kw, 2], [ua, 3]]).simplify().toString()).toBe('lambda**2 + 13*lambda/3 + 2');
  });

  it('determinant of 3x3 via Berkowitz', () => {
    const m = Matrix.of([[2, 0, 1], [1, 3, 2], [1, 1, 2]]);
    expect(m.det().toString()).toBe('6');
    expect(Matrix.of([[a, b, 0], [c, d, 0], [0, 0, 1]]).det().toString()).toBe('a*d - b*c');
    // SymPy: NonInvertibleMatrixError('Matrix det == 0; not invertible.')
    expect(() => Matrix.of([[1, 2], [2, 4]]).inv()).toThrow(NonInvertibleMatrixError);
    expect(m.mul(m.inv()).equals(Matrix.eye(3))).toBe(true);
  });

  it('kronecker product', () => {
    const k = Matrix.kron(Matrix.of([[0, 1], [1, 0]]), Matrix.eye(2));
    expect(k.rows).toBe(4);
    expect(k.get(0, 2).toString()).toBe('1');
  });

  it('eigenvalues', () => {
    expect(Matrix.of([[0, 1], [1, 0]]).eigenvals().map(String)).toEqual(['-1', '1']);
    expect(Matrix.of([[0, mul(-1, I)], [I, 0]]).eigenvals().map(String)).toEqual(['-1', '1']);
    expect(Matrix.of([[2, 1], [1, 2]]).eigenvals().map(String)).toEqual(['1', '3']);
  });
});

describe('construction', () => {
  it('blocks, scalars and empty input', () => {
    // SymPy Matrix([[M, Matrix([5, 6])]])
    expect(s(Matrix.of([[M, Matrix.col(5, 6)]]))).toBe('Matrix([[1, 2, 5], [3, 4, 6]])');
    // SymPy Matrix([[Matrix([[1, 2]])], [Matrix([[3, 4]])]])
    expect(s(Matrix.of([[Matrix.row(1, 2)], [Matrix.row(3, 4)]]))).toBe('Matrix([[1, 2], [3, 4]])');
    // scalars next to blocks are 1x1 blocks: Matrix([[1, 2], [Matrix([[3, 4]])]]) has rows [1, 2] and [3, 4]
    expect(s(Matrix.of([[1, 2], [Matrix.row(3, 4)]]))).toBe('Matrix([[1, 2], [3, 4]])');
    // SymPy Matrix([[M], []]) raises (ZeroDivisionError)
    expect(() => Matrix.of([[M], []])).toThrow(RangeError);
    // SymPy Matrix([[1, 2], [3]]): ValueError mismatched dimensions
    expect(() => Matrix.of([[1, 2], [3]])).toThrow(RangeError);
    expect(s(Matrix.of([]))).toBe('Matrix(0, 0, [])');
    expect(s(Matrix.zeros(0, 3))).toBe('Matrix(0, 3, [])');
    expect(s(Matrix.zeros(2, 0))).toBe('Matrix(2, 0, [])');
    expect(s(Matrix.diag(1, 2))).toBe('Matrix([[1, 0], [0, 2]])');
    expect(s(Matrix.kron())).toBe('Matrix([[1]])');
  });

  it('index errors', () => {
    // SymPy: IndexError
    expect(() => M.get(2, 0)).toThrow(RangeError);
    expect(() => M.get(0, -1)).toThrow(RangeError);
    expect(() => M.with(0, 2, 1)).toThrow(RangeError);
  });
});

describe('arithmetic', () => {
  const X = Matrix.of([[0, 1], [1, 0]]);

  it('negation, scalar product and anticommutator', () => {
    expect(s(M.neg())).toBe('Matrix([[-1, -2], [-3, -4]])');
    expect(s(M.mul(x))).toBe('Matrix([[x, 2*x], [3*x, 4*x]])');
    expect(s(M.anticommutator(X))).toBe('Matrix([[5, 5], [5, 5]])');
  });

  it('shape errors', () => {
    // SymPy: ShapeError Matrix size mismatch
    expect(() => M.mul(Matrix.row(1, 2, 3))).toThrow(RangeError);
    expect(() => M.add(Matrix.row(1, 2, 3))).toThrow(RangeError);
    expect(() => M.hstack(Matrix.of([[1]]))).toThrow(RangeError);
    expect(() => M.vstack(Matrix.row(1, 2, 3))).toThrow(RangeError);
  });

  it('powers', () => {
    expect(s(M.pow(-1))).toBe('Matrix([[-2, 1], [3/2, -1/2]])');
    expect(s(M.pow(0))).toBe('Matrix([[1, 0], [0, 1]])');
    expect(M.pow(5, { method: 'cayley' }).equals(M.pow(5, { method: 'multiply' }))).toBe(true);
    expect(M.pow(-2, { method: 'cayley' }).equals(M.pow(-2))).toBe(true);
    expect(() => M.pow(Rational.of(1, 2), { method: 'multiply' })).toThrow(RangeError);
    expect(M.equals(1)).toBe(false);
    expect(s(M.pow(3))).toBe('Matrix([[37, 54], [81, 118]])');
    // SymPy: NonSquareMatrixError
    expect(() => Matrix.row(1, 2, 3).pow(2)).toThrow(RangeError);
    const root = Matrix.of([[5, 4], [4, 5]]).pow(Rational.of(1, 2));
    expect(s(root)).toBe('Matrix([[2, 1], [1, 2]])');
    expect(root.mul(root).equals(Matrix.of([[5, 4], [4, 5]]))).toBe(true);
    const [n] = symbols('n');
    expect(s(Matrix.diag(2, 3).pow(n))).toBe('Matrix([[2**n, 0], [0, 3**n]])');
    expect(s(Matrix.of([[4]]).pow(Rational.of(1, 2)))).toBe('Matrix([[2]])');
    expect(s(M.pow(Rational.of(1)))).toBe(s(M));
    expect(s(M.pow(Rational.of(2)))).toBe(s(M.pow(2)));
    expect(s(M.pow(parse('2.0')))).toBe(s(M.pow(2)));
    expect(s(Matrix.of([[1, a], [0, 1]]).pow(n))).toBe('Matrix([[1, a*n], [0, 1]])');
  });

  it('products keep their entries unexpanded, powers expand them (SymPy dotprodsimp)', () => {
    const A = Matrix.of([[x.add(1), b], [2, x]]);
    // SymPy: Matrix([[x + 1]])*Matrix([[x - 1]]) -> Matrix([[(x - 1)*(x + 1)]])
    expect(s(Matrix.of([[x.add(1)]]).mul(Matrix.of([[x.sub(1)]])))).toBe('Matrix([[(x - 1)*(x + 1)]])');
    expect(s(A.mul(A))).toBe('Matrix([[2*b + (x + 1)**2, b*x + b*(x + 1)], [4*x + 2, 2*b + x**2]])');
    expect(s(A.pow(2))).toBe('Matrix([[2*b + x**2 + 2*x + 1, 2*b*x + b], [4*x + 2, 2*b + x**2]])');
    // 1x1 and diagonal matrices are raised entrywise
    expect(s(Matrix.of([[x.add(1)]]).pow(2))).toBe('Matrix([[(x + 1)**2]])');
    expect(s(Matrix.of([[x.add(1), 0], [0, a]]).pow(3))).toBe('Matrix([[(x + 1)**3, 0], [0, a**3]])');
  });
});

describe('linear algebra', () => {
  it('square-matrix errors', () => {
    const r = Matrix.row(1, 2, 3);
    // SymPy: NonSquareMatrixError for each
    expect(() => r.trace()).toThrow(NonSquareMatrixError);
    expect(() => r.det()).toThrow(NonSquareMatrixError);
    expect(() => r.adjugate()).toThrow(NonSquareMatrixError);
    expect(() => r.inv()).toThrow(NonSquareMatrixError);
    expect(() => r.charpolyCoeffs()).toThrow(NonSquareMatrixError);
  });

  it('small and empty matrices', () => {
    expect(s(Matrix.of([[x]]).det())).toBe('x');
    expect(s(Matrix.zeros(0).det())).toBe('1');
    expect(Matrix.zeros(0).charpolyCoeffs().map(s)).toEqual(['1']);
    expect(s(Matrix.zeros(0).charpoly(lam))).toBe('1');
    expect(s(Matrix.of([[x]]).adjugate())).toBe('Matrix([[1]])');
    expect(s(Matrix.of([[5]]).adjugate())).toBe('Matrix([[1]])');
  });

  it('adjugate and cofactorMatrix accept a determinant method', () => {
    const m = Matrix.of([[1, 2], [3, 4]]);
    expect(s(m.adjugate({ method: 'bareiss' }))).toBe('Matrix([[4, -2], [-3, 1]])');
    expect(s(m.cofactorMatrix({ method: 'berkowitz' }))).toBe('Matrix([[4, -3], [-2, 1]])');
  });

  it('dagger', () => {
    expect(s(Matrix.row(1, I).dagger())).toBe('Matrix([[1], [-I]])');
  });
});

describe('transformation', () => {
  it('subs, expand, evalf, toComplex', () => {
    expect(s(Matrix.of([[x]]).subs(x, 2))).toBe('Matrix([[2]])');
    expect(s(Matrix.of([[x]]).subs([[x, 2]]))).toBe('Matrix([[2]])');
    expect(s(Matrix.of([[mul(x, x.add(1))]]).expand())).toBe('Matrix([[x**2 + x]])');
    expect(s(Matrix.row(sqrt(2), pi).evalf(5))).toBe('Matrix([[1.4142, 3.1416]])');
    const c = Matrix.row(x, I).toComplex({ x: 2 });
    expect(c.map((r) => r.map((v) => [v.re, v.im]))).toEqual([[[2, 0], [0, 1]]]);
  });
});

describe('predicates and printing', () => {
  it('isSame', () => {
    expect(M.isSame(Matrix.of([[1, 2], [3, 4]]))).toBe(true);
    expect(M.isSame(MutableMatrix.of([[1, 2], [3, 4]]))).toBe(false);
    expect(M.isSame(Matrix.of([[1, 2]]))).toBe(false);
    expect(M.isSame('M')).toBe(false);
    const approx = (a: Expr, b: Expr): boolean => Math.abs(a.toComplex().re - b.toComplex().re) < 0.1;
    expect(Matrix.row(1, x).isSame(Matrix.row(Rational.of(21n, 20n), x), approx)).toBe(true);
    expect(Matrix.row(1, x).isSame(Matrix.row(Rational.of(3n, 2n), x), approx)).toBe(false);
  });

  it('LaTeX as SymPy latex(Matrix)', () => {
    expect(Matrix.of([[1, x], [x.pow(2), Rational.of(1n, 2n)]]).toLatex()).toBe(
      '\\left[\\begin{matrix}1 & x\\\\x^{2} & \\frac{1}{2}\\end{matrix}\\right]',
    );
    expect(Matrix.col(1, 2).toLatex()).toBe('\\left[\\begin{matrix}1\\\\2\\end{matrix}\\right]');
    expect(Matrix.zeros(0, 0).toLatex()).toBe('\\left[\\begin{matrix}\\end{matrix}\\right]');
    expect(Matrix.zeros(2, 0).toLatex()).toBe('\\left[\\begin{matrix}\\\\\\end{matrix}\\right]');
    expect(Matrix.fromFunction(1, 11, () => 1).toLatex()).toBe(
      '\\left[\\begin{array}{ccccccccccc}1 & 1 & 1 & 1 & 1 & 1 & 1 & 1 & 1 & 1 & 1\\end{array}\\right]',
    );
  });

  it('isUnitary, isHermitian and equalsSimplified on other shapes', () => {
    expect(Matrix.row(1, 2).isUnitary()).toBe(false);
    expect(Matrix.row(1, 2).isHermitian()).toBe(false);
    expect(M.equalsSimplified(Matrix.row(1, 2))).toBe(false);
  });

  it('inspect', () => {
    expect(inspect(M)).toBe('Matrix([[1, 2], [3, 4]])');
  });
});

describe('eigenvals of a triangular matrix', () => {
  it('are the diagonal entries in order (SymPy eigenvals(multiple=True))', () => {
    expect(Matrix.of([[3, 1], [0, 1]]).eigenvals().map(String)).toEqual(['3', '1']);
    expect(Matrix.of([[1, 0], [2, 3]]).eigenvals().map(String)).toEqual(['1', '3']);
  });
});

describe('Matrix methods of SymPy MatrixBase', () => {
  const [y, z] = symbols('y z');
  const N = Matrix.of([[x, 1], [y, 2]]);
  const R9 = Matrix.fromFunction(3, 3, (i, j) => 3 * i + j);
  const R19 = Matrix.fromFunction(3, 3, (i, j) => 3 * i + j + 1);
  it('ones and from_dok', () => {
    expect(s(Matrix.ones(2, 3))).toBe('Matrix([[1, 1, 1], [1, 1, 1]])');
    expect(s(Matrix.ones(2))).toBe('Matrix([[1, 1], [1, 1]])');
    expect(s(Matrix.fromDok(2, 2, new Map<readonly [number, number], ExprLike>([[[0, 0], x], [[1, 1], 2]])))).toBe('Matrix([[x, 0], [0, 2]])');
  });
  it('copy, flat, tolist, values, todok, todod', () => {
    const c = N.copy();
    expect(c).not.toBe(N);
    expect(c.isSame(N)).toBe(true);
    expect(N.flat().map(s)).toEqual(['x', '1', 'y', '2']);
    expect(N.tolist().map((r) => r.map(s))).toEqual([['x', '1'], ['y', '2']]);
    const Z = Matrix.of([[0, 1], [2, 0]]);
    expect(Z.values().map(s)).toEqual(['1', '2']);
    expect([...Z.todok()].map(([k, v]) => [k, s(v)])).toEqual([[[0, 1], '1'], [[1, 0], '2']]);
    expect([...Z.todod()].map(([i, row]) => [i, [...row].map(([j, v]) => [j, s(v)])])).toEqual([[0, [[1, '1']]], [1, [[0, '2']]]]);
  });
  it('minors and cofactors', () => {
    expect(s(N.minorEntry(0, 1))).toBe('y');
    expect(s(N.minorMatrix(0, 1))).toBe('Matrix([[y]])');
    expect(s(R9.minorSubmatrix(1, -1))).toBe('Matrix([[0, 1], [6, 7]])');
    expect(s(R9.minorSubmatrix(-1, 0))).toBe('Matrix([[1, 2], [4, 5]])');
    expect(s(N.cofactor(0, 1))).toBe('-y');
    expect(s(N.cofactor(1, 1))).toBe('x');
    expect(() => Matrix.of([[1, 2, 3]]).cofactor(0, 1)).toThrow(NonSquareMatrixError);
  });
  it('triangular parts, diagonals, extract, reshape, rot90, vec, vech', () => {
    expect(s(R19.lowerTriangular())).toBe('Matrix([[1, 0, 0], [4, 5, 0], [7, 8, 9]])');
    expect(s(R19.lowerTriangular(1))).toBe('Matrix([[1, 2, 0], [4, 5, 6], [7, 8, 9]])');
    expect(s(R19.lowerTriangular(-1))).toBe('Matrix([[0, 0, 0], [4, 0, 0], [7, 8, 0]])');
    expect(s(R19.upperTriangular())).toBe('Matrix([[1, 2, 3], [0, 5, 6], [0, 0, 9]])');
    expect(s(R19.upperTriangular(1))).toBe('Matrix([[0, 2, 3], [0, 0, 6], [0, 0, 0]])');
    const R23 = Matrix.of([[1, 2, 3], [4, 5, 6]]);
    expect(s(R23.upperTriangular(-1))).toBe('Matrix([[1, 2, 3], [4, 5, 6]])');
    expect(s(R23.diagonal())).toBe('Matrix([[1, 5]])');
    expect(s(R23.diagonal(1))).toBe('Matrix([[2, 6]])');
    expect(s(R23.diagonal(-1))).toBe('Matrix([[4]])');
    expect(() => R23.diagonal(3)).toThrow('The 3 diagonal is out of range [-1, 2]');
    expect(() => R23.diagonal(-2)).toThrow(RangeError);
    expect(s(R9.extract([0, 2], [1, -1]))).toBe('Matrix([[1, 2], [7, 8]])');
    expect(s(R9.extract([true, false, true], [false, true, false]))).toBe('Matrix([[1], [7]])');
    expect(s(R9.extract([0, true], [-3]))).toBe('Matrix([[0], [3]])');
    expect(s(Matrix.fromFunction(2, 3, (i, j) => 3 * i + j).reshape(3, 2))).toBe('Matrix([[0, 1], [2, 3], [4, 5]])');
    expect(() => R23.reshape(4, 2)).toThrow('Invalid reshape parameters 4 2');
    expect(s(M.rot90())).toBe('Matrix([[3, 1], [4, 2]])');
    expect(s(M.rot90(2))).toBe('Matrix([[4, 3], [2, 1]])');
    expect(s(M.rot90(-1))).toBe('Matrix([[2, 4], [1, 3]])');
    expect(s(Matrix.of([[1, 2, 5], [3, 4, 6]]).rot90(3))).toBe('Matrix([[5, 6], [2, 4], [1, 3]])');
    expect(s(Matrix.of([[1, 3], [2, 4]]).vec())).toBe('Matrix([[1], [2], [3], [4]])');
    const Sy = Matrix.of([[1, 2], [2, 3]]);
    expect(s(Sy.vech())).toBe('Matrix([[1], [2], [3]])');
    expect(s(Sy.vech({ diagonal: false }))).toBe('Matrix([[2]])');
    expect(() => Matrix.of([[1, 2], [5, 3]]).vech()).toThrow('The matrix is not symmetric.');
    expect(s(Matrix.of([[1, 2], [5, 3]]).vech({ checkSymmetry: false }))).toBe('Matrix([[1], [5], [3]])');
    expect(() => Matrix.of([[1, 2, 3]]).vech()).toThrow(NonSquareMatrixError);
  });
  it('row_insert, col_insert', () => {
    expect(s(N.rowInsert(1, Matrix.of([[7, 8]])))).toBe('Matrix([[x, 1], [7, 8], [y, 2]])');
    expect(s(N.colInsert(1, Matrix.col(7, 8)))).toBe('Matrix([[x, 7, 1], [y, 8, 2]])');
    expect(s(N.colInsert(0, Matrix.col(7, 8)))).toBe('Matrix([[7, x, 1], [8, y, 2]])');
    // SymPy clamps the position and counts a negative one from the end
    expect(s(N.rowInsert(10, Matrix.of([[7, 8]])))).toBe('Matrix([[x, 1], [y, 2], [7, 8]])');
    expect(s(N.rowInsert(-1, Matrix.of([[7, 8]])))).toBe('Matrix([[x, 1], [7, 8], [y, 2]])');
    expect(s(N.rowInsert(-10, Matrix.of([[7, 8]])))).toBe('Matrix([[7, 8], [x, 1], [y, 2]])');
    expect(s(Matrix.zeros(0, 0).rowInsert(0, N))).toBe(s(N));
    expect(s(Matrix.zeros(0, 0).colInsert(0, N))).toBe(s(N));
    expect(() => N.rowInsert(0, Matrix.of([[1, 2, 3]]))).toThrow(ShapeError);
    expect(() => N.colInsert(0, Matrix.col(1, 2, 3))).toThrow(ShapeError);
  });
  it('permute', () => {
    expect(s(Matrix.eye(3).permute([[0, 2]]))).toBe('Matrix([[0, 0, 1], [0, 1, 0], [1, 0, 0]])');
    expect(s(R9.permute([[0, 1], [1, 2]], { orientation: 'cols' }))).toBe('Matrix([[1, 2, 0], [4, 5, 3], [7, 8, 6]])');
    expect(s(R9.permute([[0, 1], [1, 2]], { direction: 'backward' }))).toBe('Matrix([[6, 7, 8], [0, 1, 2], [3, 4, 5]])');
    expect(s(R9.permute([[0, 1], [1, 2]], { orientation: 'cols', direction: 'backward' }))).toBe('Matrix([[2, 0, 1], [5, 3, 4], [8, 6, 7]])');
    expect(s(R9.permute([2, 0, 1]))).toBe('Matrix([[6, 7, 8], [0, 1, 2], [3, 4, 5]])');
    expect(s(R9.permute([1, 2, 0], { direction: 'backward' }))).toBe('Matrix([[3, 4, 5], [6, 7, 8], [0, 1, 2]])');
    expect(s(R9.permute([]))).toBe(s(R9));
  });
  it('multiply, rmultiply, multiply_elementwise, project, hat, vee', () => {
    expect(s(N.multiply(N))).toBe('Matrix([[x**2 + y, x + 2], [x*y + 2*y, y + 4]])');
    expect(s(N.multiply(2))).toBe('Matrix([[2*x, 2], [2*y, 4]])');
    expect(() => N.multiply(Matrix.of([[1, 2, 3]]))).toThrow('Matrix size mismatch: (2, 2) * (1, 3).');
    expect(() => N.multiply(Matrix.of([[1, 2, 3]]))).toThrow(ShapeError);
    expect(s(N.rmultiply(Matrix.of([[1, 2]])))).toBe('Matrix([[x + 2*y, 5]])');
    expect(s(N.rmultiply(3))).toBe('Matrix([[3*x, 3], [3*y, 6]])');
    expect(s(Matrix.of([[1, 2]]).multiplyElementwise(Matrix.of([[3, 4]])))).toBe('Matrix([[3, 8]])');
    expect(() => Matrix.of([[1, 2]]).multiplyElementwise(Matrix.of([[3, 4, 5]]))).toThrow('Matrix shapes must agree (1, 2) != (1, 3)');
    expect(() => Matrix.of([[1, 2]]).multiplyElementwise(Matrix.of([[3], [4]]))).toThrow(ShapeError);
    expect(s(Matrix.of([[1, 1]]).project(Matrix.of([[1, 0]])))).toBe('Matrix([[1, 0]])');
    expect(s(Matrix.col(1, 2, 3).project(Matrix.col(0, 1, 1)))).toBe('Matrix([[0], [5/2], [5/2]])');
    expect(s(Matrix.col(1, 2, 3).hat())).toBe('Matrix([[0, -3, 2], [3, 0, -1], [-2, 1, 0]])');
    expect(() => Matrix.col(1, 2).hat()).toThrow('Dimensions incorrect, expected (3, 1), got (2, 1)');
    expect(() => Matrix.row(1, 2, 3).hat()).toThrow(ShapeError);
    expect(s(Matrix.of([[0, -3, 2], [3, 0, -1], [-2, 1, 0]]).vee())).toBe('Matrix([[1], [2], [3]])');
    expect(() => Matrix.of([[0, -3, 2], [3, 0, -1], [-2, 2, 0]]).vee()).toThrow('Matrix is not skew-symmetric');
    expect(() => Matrix.of([[0, 1], [2, 3]]).vee()).toThrow('Dimensions incorrect, expected (3, 3), got (2, 2)');
    expect(() => Matrix.zeros(3, 2).vee()).toThrow(ShapeError);
  });
  it('predicates', () => {
    expect(Matrix.of([[1, x], [x, 2]]).isSymmetric()).toBe(true);
    expect(Matrix.of([[1, x], [y, 2]]).isSymmetric()).toBe(false);
    const P = Matrix.of([[0, parse('x**2 + 2*x + 1')], [parse('(x + 1)**2'), 0]]);
    expect(P.isSymmetric()).toBe(true);
    expect(P.isSymmetric(false)).toBe(false);
    expect(Matrix.of([[1, 2, 3]]).isSymmetric()).toBe(false);
    expect(Matrix.of([[0, 1], [-1, 0]]).isAntiSymmetric()).toBe(true);
    expect(Matrix.of([[0, 1], [1, 0]]).isAntiSymmetric()).toBe(false);
    const Q = Matrix.of([[0, parse('x**2 + 2*x + 1')], [parse('-(x + 1)**2'), 0]]);
    expect(Q.isAntiSymmetric()).toBe(true);
    // SymPy is_anti_symmetric(simplify=False) is None here
    expect(Q.isAntiSymmetric(false)).toBe('unknown');
    expect(Matrix.of([[0, 1], [-1, 0]]).isAntiSymmetric(false)).toBe(true);
    expect(Matrix.of([[0, 1], [1, 0]]).isAntiSymmetric(false)).toBe(false);
    expect(Matrix.of([[0, 1, 2]]).isAntiSymmetric()).toBe(false);
    expect(Matrix.of([[1, 0], [0, 2]]).isDiagonal()).toBe(true);
    expect(Matrix.of([[1, 1], [0, 2]]).isDiagonal()).toBe(false);
    expect(Matrix.of([[1, 0, 0], [0, 2, 0]]).isDiagonal()).toBe(true);
    expect(Matrix.of([[1, 1], [0, 2]]).isUpper()).toBe(true);
    expect(Matrix.of([[1, 1], [0, 2]]).isLower()).toBe(false);
    expect(Matrix.of([[0, 1], [0, 0]]).isNilpotent()).toBe(true);
    expect(Matrix.of([[1, 1], [0, 0]]).isNilpotent()).toBe(false);
    expect(() => Matrix.of([[1, 1, 0]]).isNilpotent()).toThrow('Nilpotency is valid only for square matrices');
    expect(N.isSymbolic()).toBe(true);
    expect(Matrix.of([[1, 2]]).isSymbolic()).toBe(false);
    expect(N.has(x)).toBe(true);
    expect(N.has(z)).toBe(false);
    expect(N.has(x, z)).toBe(true);
    expect(N.atoms().map(s).sort()).toEqual(['1', '2', 'x', 'y']);
    expect(N.atoms((e) => e.isNumber === false).map(s).sort()).toEqual(['x', 'y']);
  });
  it('prepends the differentiation axes to the matrix axes', () => {
    const m = MutableMatrix.of([[a, b], [c, d]]);
    const identity = SymArray([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [2, 2, 2, 2]);
    const derivative = m.diff(m);
    expect(derivative).toBeInstanceOf(MutableDenseNDimArray);
    expect(derivative.equals(identity)).toBe(true);
    expect(m.diff([[[a, b], [c, d]]]).equals(identity)).toBe(true);
    const immutable = ImmutableMatrix(m);
    expect(immutable.diff(immutable).equals(identity)).toBe(true);
    expect(m.diff(immutable).equals(identity)).toBe(true);
    expect(m.diff(x).equals(Matrix.zeros(2))).toBe(true);
    expect(m.diff(Matrix.col(x, lam)).equals(SymArray(Array(8).fill(0), [2, 1, 2, 2]))).toBe(true);
  });
  it('preserves empty matrix axes in array derivatives', () => {
    const variable = Matrix.col(x);
    const rows = Matrix.zeros(0, 2).hstack(Matrix.zeros(0, 1));
    const cols = Matrix.zeros(2, 0).vstack(Matrix.zeros(1, 0));
    expect(rows.diff(variable).shape).toEqual([1, 1, 0, 3]);
    expect(cols.diff(variable).shape).toEqual([1, 1, 3, 0]);
  });
  it('differentiates by a vector supplied as an array or wrapped list', () => {
    const column = Matrix.col(a, b);
    const jacobian = SymArray([1, 0, 0, 1], [2, 2, 1]);
    expect(column.diff([[a, b]]).equals(jacobian)).toBe(true);
    const arrayDerivative = column.diff(SymArray([a, b]));
    expect(arrayDerivative.shape).toEqual([2, 2, 1]);
    expect(arrayDerivative.equals(jacobian)).toBe(true);
  });
  it('preserves all axes in mixed and repeated derivatives', () => {
    const column = Matrix.col(a, b);
    expect(cast(column.diff(column, x), NDimArray).equals(SymArray(Array(4).fill(0), [2, 1, 2, 1]))).toBe(true);
    // SymPy returns a 2-by-1 zero matrix here. Differentiating its two zero entries
    // by a 2-by-1 column gives four zeros with shape (2, 1, 2, 1).
    expect(cast(column.diff(x, column), NDimArray).equals(SymArray(Array(4).fill(0), [2, 1, 2, 1]))).toBe(true);
    expect(cast(column.diff([column, 1n]), NDimArray).equals(column.diff(column))).toBe(true);
    expect(cast(column.diff(column, Rational.of(1)), NDimArray).equals(column.diff(column))).toBe(true);
    expect(column.diff(column, 0)).toEqual(column);
    const product = Matrix.col(a.mul(b));
    expect(cast(product.diff([[a, b], 2]), NDimArray).equals(SymArray([0, 1, 1, 0], [2, 2, 1, 1]))).toBe(true);
    expect(cast(product.diff(a, [[a, b]]), NDimArray).equals(SymArray([0, 1], [2, 1, 1]))).toBe(true);
    expect(cast(product.diff([[a, b]], a), NDimArray).equals(SymArray([0, 1], [2, 1, 1]))).toBe(true);
  });
  it('infers a unique scalar variable and validates lists and counts', () => {
    const column = Matrix.col(a, b);
    expect(() => column.diff()).toThrow(RangeError);
    expect(() => Matrix.col(1).diff()).toThrow(RangeError);
    expect(Matrix.col(a, a.pow(2)).diff().equals(Matrix.col(1, a.mul(2)))).toBe(true);
    expect(column.diff([])).toEqual(column);
    expect(String(Matrix.col(parse('f(x)')).diff([x, a]))).toBe('Matrix([[Derivative(f(x), (x, a))]])');
    for (const list of [[a], [a, b, c]]) {
      expect(() => Reflect.apply(column.diff.bind(column), undefined, [list])).toThrow(TypeError);
    }
    expect(() => column.diff(column, 1, 2)).toThrow(/count must follow a variable/);
    expect(() => column.diff(Matrix.col(1))).toThrow(RangeError);
  });
  it('identifies the missing tensor implementation when differentiating by a matrix', () => {
    const registered = matrixHooks.arrayDiff;
    try {
      delete matrixHooks.arrayDiff;
      expect(() => M.diff(Matrix.col(x))).toThrow(NotLoadedError);
    } finally {
      matrixHooks.arrayDiff = registered;
    }
  });
  it('entrywise operations', () => {
    expect(s(Matrix.of([[pi, 1]]).n())).toBe('Matrix([[3.14159265358979, 1.00000000000000]])');
    expect(s(Matrix.of([[pi, 1]]).n(3))).toBe('Matrix([[3.14, 1.00]])');
    const [re, im] = N.asRealImag();
    expect(s(re)).toBe('Matrix([[re(x), 1], [re(y), 2]])');
    expect(s(im)).toBe('Matrix([[im(x), 0], [im(y), 0]])');
    expect(s(Matrix.of([[x.pow(2), y]]).diff(x))).toBe('Matrix([[2*x, 0]])');
    expect(s(Matrix.of([[x.pow(2), y]]).diff(x, 2))).toBe('Matrix([[2, 0]])');
    const mixed = Matrix.of([[parse('x**3*y**2'), parse('x*y')]]);
    expect(s(mixed.diff(x, y))).toBe('Matrix([[6*x**2*y, 1]])');
    expect(s(mixed.diff(x, x))).toBe('Matrix([[6*x*y**2, 0]])');
    expect(s(mixed.diff([x, 2], y))).toBe('Matrix([[12*x*y, 0]])');
    expect(s(Matrix.of([[x, y]]).integrate(x))).toBe('Matrix([[x**2/2, x*y]])');
    expect(s(Matrix.of([[x, y]]).integrate(x, [0, 1]))).toBe('Matrix([[1/2, y]])');
    expect(s(Matrix.of([[x, y]]).integrate([x, 0, 1]))).toBe('Matrix([[1/2, y]])');
    expect(s(Matrix.of([[x, y]]).integrate([x, 0, 1], [y, 0, 2]))).toBe('Matrix([[1, 2]])');
    expect(s(Matrix.of([[parse('sin(x)/x'), x]]).limit(x, 0))).toBe('Matrix([[1, 0]])');
    expect(s(Matrix.of([[x, y]]).xreplace([[x, z]]))).toBe('Matrix([[z, y]])');
    expect(s(Matrix.of([[x, y]]).replace(x, z))).toBe('Matrix([[z, y]])');
    expect(s(Matrix.of([[parse('sin(x)'), y]]).replace({ fn: 'sin' }, { fn: 'cos' }, { apply: (name, args) => fn(name as FnName, args) }))).toBe('Matrix([[cos(x), y]])');
  });
});

it('exposes matrix predicates and conjugates', () => {
  expect(Matrix.zeros(0, 0).isZeroMatrix).toBe(true);
  expect(Matrix.zeros(2, 3).isZeroMatrix).toBe(true);
  expect(Matrix.of([[x, 0]]).isZeroMatrix).toBe('unknown');
  expect(Matrix.of([[x, 1]]).isZeroMatrix).toBe(false);
  const h = Matrix.of([[1, 2, 0], [3, 4, 5], [6, 7, 8]]);
  expect(h.isLowerHessenberg).toBe(true);
  expect(h.isUpperHessenberg).toBe(false);
  expect(h.T.isLowerHessenberg).toBe(false);
  expect(h.T.isUpperHessenberg).toBe(true);
  expect(Matrix.eye(3).isUpperHessenberg).toBe(true);
  expect(Matrix.eye(3).isLowerHessenberg).toBe(true);
  expect(Matrix.col(0, parse('1 + I'), 2, 3).D.toString()).toBe('Matrix([[0, 1 - I, -2, -3]])');
  expect(Matrix.col(I).C.toString()).toBe('Matrix([[-I]])');
  expect(() => Matrix.eye(2).D).toThrow(TypeError);
});

it('free symbols and undecidable Hermitian matrices', async () => {
  const { Matrix, symbol, I } = await import('../../src');
  const x = symbol('x');
  expect(Matrix.of([[x],[1]]).freeSymbols()).toEqual(new Set([x]));
  expect(Matrix.of([[symbol('x'), symbol('x')]]).freeSymbols().size).toBe(1);
  expect(Matrix.of([[x,I],[I.neg(),1]]).isHermitian()).toBe('unknown');
  expect(Matrix.of([[1,I],[I.neg(),1]]).isHermitian()).toBe(true);
  expect(Matrix.of([[1,I],[I,1]]).isHermitian()).toBe(false);
  expect(Matrix.of([[I.mul(2),I],[I.neg(),1]]).isHermitian()).toBe(false);
});


describe('matrix corpus gaps', () => {
  it('identity detection is structural and square', () => {
    expect(Matrix.eye(3).isIdentity).toBe(true);
    expect(Matrix.zeros(0).isIdentity).toBe(true);
    expect(Matrix.row(1, 0).isIdentity).toBe(false);
    expect(Matrix.zeros(2).isIdentity).toBe(false);
    expect(Matrix.of([[1, x], [0, 1]]).isIdentity).toBe(false);
    expect(Matrix.of([[parse('1.0')]]).isIdentity).toBe(false);
  });

  it('fromFunction takes a Lambda of the row and column index', () => {
    const [i, j] = symbols('i j');
    expect(s(Matrix.fromFunction(2, 2, Lambda([i, j], mul(i, pow(add(j, 1), -1)))))).toBe('Matrix([[0, 0], [1, 1/2]])');
    expect(s(Matrix.fromFunction(2, 3, Lambda([i, j], add(mul(3, i), j))))).toBe('Matrix([[0, 1, 2], [3, 4, 5]])');
  });

  it('rejects invalid dimensions and nonintegral indices', () => {
    for (const [r, c] of [[-1, 2], [2, -1], [0.5, 2], [2, 0.5], [NaN, 1], [1, NaN]] as const) {
      expect(() => Matrix.zeros(r, c)).toThrow(RangeError);
      expect(() => Matrix.fromFunction(r, c, () => 0)).toThrow(RangeError);
    }
    expect(() => M.get(0.5, 0)).toThrow(RangeError);
    expect(() => M.get(0, 0.5)).toThrow(RangeError);
  });

  it('uses repeated eigenvalues for Jordan powers', () => {
    const [n] = symbols('n');
    expect(s(Matrix.of([[1, 0], [1, 1]]).pow(Rational.of(1, 2)))).toBe('Matrix([[1, 0], [1/2, 1]])');
    expect(s(Matrix.of([[b, a], [0, b]]).pow(n))).toBe('Matrix([[b**n, a*b**(n - 1)*n], [0, b**n]])');
    const jordan = Matrix.of([[1, 1, 0], [0, 1, 1], [0, 0, 1]]);
    const root = jordan.pow(Rational.of(1, 2));
    expect(root.mul(root).equals(jordan)).toBe(true);
    const projector = Matrix.of([[Rational.of(1, 2), Rational.of(1, 2)], [Rational.of(1, 2), Rational.of(1, 2)]]);
    expect(projector.pow(Rational.of(1, 2)).equals(projector)).toBe(true);
    expect(() => projector.pow(n)).toThrow(NonInvertibleMatrixError);
    expect(() => Matrix.of([[0, 1], [0, 0]]).pow(Rational.of(1, 2))).toThrow(NonInvertibleMatrixError);
  });
});

it('covers matrix evaluation and polynomial interpolation edge cases', () => {
  expect(s(M.commutator(Matrix.eye(2)))).toBe('Matrix([[0, 0], [0, 0]])');
  expect(Matrix.row(1, 0).isUnitary()).toBe(false);
  expect(Matrix.of([[x]]).lambdify([x])(2)).toEqual([[{ re: 2, im: 0 }]]);
  const numeric = Matrix.of([[1, 0], [0, 1]]);
  const squareRoot = numeric.pow(parse('1/2'));
  expect(squareRoot instanceof Matrix && squareRoot.isIdentity).toBe(true);
  const [n] = symbols('n', { integer: true, nonnegative: true });
  const nilpotent = Matrix.of([[0, 1], [0, 0]]);
  expect(s(nilpotent.pow(n))).toContain('KroneckerDelta(1, n)');
  const unknown = Matrix.of([[1, 1], [0, 1]]);
  vi.spyOn(unknown, 'eigenvals').mockReturnValue([]);
  expect(() => unknown.pow(parse('1/2'))).toThrow('could not determine all eigenvalues');
  const projection = Matrix.of([[1, 0, 0], [0, Rational.of(1, 2), Rational.of(1, 2)], [0, Rational.of(1, 2), Rational.of(1, 2)]]);
  expect(projection.pow(Rational.of(1, 2)).equals(projection)).toBe(true);
  expect(Matrix.of([[1, 2], [3, 4]]).permute([1, 0, 2]).equals(Matrix.of([[3, 4], [1, 2]]))).toBe(true);
});

it('validates protected construction and implements the matrix sympify protocol', () => {
  class InvalidMatrix extends Matrix {
    constructor() { super(1, 1, []); }
  }
  expect(() => new InvalidMatrix()).toThrow('data does not match');
  expect(M[sympifyMethod]()).toBe(M);
  expect(s(Matrix.of([[1, 0], [1, 1]]).pow(parse('0.5')))).toBe('Matrix([[1, 0], [0.500000000000000, 1]])');
  const [negative] = symbols('negative', { integer: true, negative: true });
  expect(() => Matrix.of([[0, 1], [0, 0]]).pow(negative)).toThrow(NonInvertibleMatrixError);
});

it('tests floating entries for zero and computes unitarity of square matrices', () => {
  expect(Matrix.of([[parse('0.0'), parse('1.0'), x]]).values().map(String)).toEqual(['1.00000000000000', 'x']);
  expect(Matrix.eye(2).isUnitary()).toBe(true);
  expect(M.isUnitary()).toBe(false);
});

it('validates minor coordinates and insertion positions', () => {
  expect(() => M.minor(4, 5)).toThrow(RangeError);
  expect(() => M.minorSubmatrix(4, 5)).toThrow(RangeError);
  expect(() => M.rowInsert(4.7, M)).toThrow(TypeError);
});

it('joins empty left and top operands and preserves element replacement maps', async () => {
  expect(Matrix.zeros(4, 0).rowJoin(M).equals(M)).toBe(true);
  expect(Matrix.zeros(0, 4).colJoin(M).equals(M)).toBe(true);
  expect(M.rowJoin(M).shape).toEqual([2, 4]);
  expect(M.colJoin(M).shape).toEqual([4, 2]);
  const [matrix, changes] = Matrix.col(x, x).replace(x, a, { map: true });
  expect(matrix.equals(Matrix.col(a, a))).toBe(true);
  expect([...changes]).toEqual([[x, a]]);
  const { classof } = await import('../../src');
  expect(classof(M, MutableMatrix.eye(1))).toBe(Matrix);
  expect(classof(MutableMatrix.eye(1), M)).toBe(Matrix);
  // @ts-expect-error Non-matrix operands have no class priority.
  expect(() => classof(M, x)).toThrow(TypeError);
  // @ts-expect-error Non-matrix operands have no class priority.
  expect(() => classof(x, M)).toThrow(TypeError);
});

it('keeps known eigenvalues when an unresolved polynomial block is allowed', () => {
  const matrix = Matrix.fromFunction(6, 6, (i, j) => {
    if (i === 5 && j === 5) return 3;
    if (i === 0 && j === 4) return a;
    if (i === 0 && j === 3) return b;
    return i < 5 && i === j + 1 ? 1 : 0;
  });
  expect(() => matrix.eigenvals()).toThrow();
  expect(matrix.eigenvals(true, false).map(String)).toEqual(['3']);
});

it('specializes a symbolic matrix power at an integer exponent', () => {
  const matrix = Matrix.of([[a, 1], [1, a]]);
  expect(matrix.pow(x).subs(x, 2).expand().equals(matrix.mul(matrix).expand())).toBe(true);
});

it('substitutes a symbol given by name (SymPy subs takes a string as that symbol)', () => {
  const [x] = symbols('x');
  expect(String(Matrix.of([[x, 1], [2, x]]).subs('x', 5))).toBe('Matrix([[5, 1], [2, 5]])');
});

describe('new Matrix', () => {
  const [x] = symbols('x');
  it('builds from rows, a column of entries, or a shape with entries (SymPy Matrix)', () => {
    expect(new Matrix([[1, x], [0, 1]]).equals(Matrix.of([[1, x], [0, 1]]))).toBe(true);
    expect(new Matrix([1, 2]).equals(Matrix.of([[1], [2]]))).toBe(true);
    expect(new Matrix(2, 2, [1, 2, 3, 4]).equals(Matrix.of([[1, 2], [3, 4]]))).toBe(true);
    expect(new Matrix(2, 2, (i, j) => i + j).equals(Matrix.of([[0, 1], [1, 2]]))).toBe(true);
    expect(new Matrix([[Matrix.eye(1), 0]]).equals(Matrix.of([[1, 0]]))).toBe(true);
    expect(new Matrix([]).shape).toEqual([0, 0]);
  });
  it('rejects a shape that the entries do not fill', () => {
    expect(() => new Matrix(2, 2, [1, 2, 3])).toThrow(RangeError);
    expect(() => new Matrix(-1, 2, [])).toThrow(RangeError);
    expect(() => new Matrix([[1, 2], [3]])).toThrow(RangeError);
  });
});

describe('Matrix.rref', () => {
  it('is the method form of rref (SymPy MatrixBase.rref)', () => {
    const [R, pivots] = Matrix.of([[1, 2, 3], [4, 5, 6]]).rref();
    expect(R.equals(Matrix.of([[1, 0, -1], [0, 1, 2]]))).toBe(true);
    expect(pivots).toEqual([0, 1]);
    expect(Matrix.of([[1, 2], [2, 4]]).rref({ pivots: false }).equals(Matrix.of([[1, 2], [0, 0]]))).toBe(true);
    expect(Matrix.of([[1, 2], [2, 4]]).rref({ iszerofunc: (e) => e.equals(0), pivots: true })[1]).toEqual([0]);
  });
});

it('inserts rows at exact symbolic integer indices', () => {
  const column = Matrix.col(1, 3);
  expect(column.rowInsert(Rational.of(1), Matrix.col(2)).equals(Matrix.col(1, 2, 3))).toBe(true);
  expect(() => column.rowInsert(Rational.of(1, 2), Matrix.col(2))).toThrow(RangeError);
});

describe('eigenvalues beyond radicals (SymPy _eigenvals_dict)', () => {
  it('takes the roots from Poly.all_roots when radicals do not give them', () => {
    const m = Matrix.of([[3, 0, 0, 0, -3], [0, -3, -3, 0, 3], [0, 3, 0, 3, 0], [0, 0, 3, 0, 3], [3, 0, 0, 3, 0]]);
    const vals = m.eigenvals(true, true);
    expect(vals.map(String)).toEqual([0, 1, 2, 3, 4].map((i) => `3*CRootOf(x**5 - x**3 + 1, ${i})`));
    expect(() => Matrix.of([[0, parse('sqrt(2)')], [1, 0]]).eigenvals(false, true)).not.toThrow();
  });
});

it('counts eigenvalue multiplicities in the map form', () => {
  const m = Matrix.of([[2, 1], [0, 2]]);
  expect([...m.eigenvals({})].map(([k, v]) => `${String(k)}:${v}`)).toEqual(['2:2']);
  expect([...Matrix.of([[0, 1], [1, 0]]).eigenvals({ simplify: false, errorWhenIncomplete: false })].length).toBe(2);
});

describe('matmul, antisymmetry with a simplification function and quintic eigenvalues', () => {
  const [x] = symbols('x');
  it('multiplies matrices', () => {
    expect(String(Matrix.of([[1, 2]]).matmul(Matrix.of([[3], [4]])))).toBe('Matrix([[11]])');
  });
  it('simplifies the sums of mirrored entries with the given function', () => {
    const simplifyEntry = (e: Expr): Expr => e.simplify();
    expect(Matrix.of([[0, x], [mul(-1, x), 0]]).isAntiSymmetric(simplifyEntry)).toBe(true);
    expect(Matrix.of([[1, 0], [0, 0]]).isAntiSymmetric(simplifyEntry)).toBe(false);
  });
  it('gives the roots of an unsolvable quintic as CRootOf (SymPy _eigenvals_dict)', () => {
    const m = Matrix.of([[0, 0, 0, 0, 1], [1, 0, 0, 0, 1], [0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0]]);
    expect(m.eigenvals({ multiple: true }).map(String)).toEqual([0, 1, 2, 3, 4].map(i => `CRootOf(x**5 - x - 1, ${i})`));
  });
});
