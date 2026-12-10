// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/matrices/expressions/permutation.ts.
//
// PermutationMatrix and MatrixPermute. Expected values are SymPy 1.14 results (explicit matrices
// printed on one line).

import { describe, expect, it } from 'vitest';
import { type Expr, latex, Matrix, sstr, symbols } from '../../../src';
import { Adjoint, det, Identity, MatMul, MatPow, type MatrixExpr, MatrixPermute, MatrixSymbol, OneMatrix, PermutationMatrix, PermutationNode, Transpose, ZeroMatrix } from '../../../src/matrices/expressions';

// a block matrix prints its rows on separate lines with right-aligned columns: compared without the layout
const s = (e: unknown): string => sstr(e as Expr).replace(/\n/g, ' ').replace(/ +/g, ' ').replace(/\[ /g, '[');
const L = (e: unknown): string => latex(e as Expr);
const M = (e: Expr): MatrixExpr => e as MatrixExpr;
const [i, j, k] = symbols('i j k', { integer: true });
const p = PermutationNode.from([1, 2, 0]);
const q = PermutationNode.from([1, 0, 2]);
const P = PermutationMatrix(p);
const X = MatrixSymbol('X', 3, 3);

describe('permutation', () => {
  const p = PermutationNode.fromCycles([[1, 2, 0]]);
  it('MatrixPermute', () => {
    const A = Matrix.of([
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 9],
    ]);
    expect(String(MatrixPermute(A, p, 0).asExplicit())).toBe('Matrix([[4, 5, 6], [7, 8, 9], [1, 2, 3]])');
    expect(String(MatrixPermute(A, p, 1).asExplicit())).toBe('Matrix([[2, 3, 1], [5, 6, 4], [8, 9, 7]])');
    expect(s(MatrixPermute(A, p, 0))).toBe('MatrixPermute(Matrix([[1, 2, 3], [4, 5, 6], [7, 8, 9]]), (0 1 2), 0)');
    expect(s(MatrixPermute(MatrixSymbol('X', 3, 3), p, 1))).toBe('MatrixPermute(X, (0 1 2), 1)');
    expect(s(MatrixPermute(Identity(3), p, 0).doit())).toBe('PermutationMatrix((0 1 2))');
  });
  it('PermutationMatrix', () => {
    const P = PermutationMatrix(p);
    const Pe = P.asExplicit();
    expect(String(Pe)).toBe('Matrix([[0, 1, 0], [0, 0, 1], [1, 0, 0]])');
    const Mv = Matrix.col(0, 1, 2);
    expect(String(Pe.mul(Mv))).toBe('Matrix([[1], [2], [0]])');
    expect(String(Mv.T.mul(Pe))).toBe('Matrix([[2, 0, 1]])');
    expect(String(M(P.mul(Mv)).asExplicit())).toBe('Matrix([[1], [2], [0]])');
    expect(s(P)).toBe('PermutationMatrix((0 1 2))');
    expect(L(P)).toBe('P_{\\left( 0\\; 1\\; 2\\right)}');
    expect(s(P.T)).toBe('PermutationMatrix((0 2 1))');
    expect(s(P.I)).toBe('PermutationMatrix((0 2 1))');
    expect(s(P.pow(2))).toBe('PermutationMatrix((0 2 1))');
    expect(s(P.mul(P))).toBe('PermutationMatrix((0 2 1))');
    expect(s(det(P))).toBe('1');
    expect(s(det(PermutationMatrix(new PermutationNode([1, 0]))))).toBe('-1');
    expect(s(PermutationMatrix(new PermutationNode([0, 1, 2])).doit())).toBe('I');
    expect(s(PermutationMatrix(new PermutationNode([1, 0, 3, 2])).rewriteAsBlockDiagMatrix())).toBe('Matrix([[PermutationMatrix((0 1)), 0], [0, PermutationMatrix((0 1))]])');
  });
});

describe('more SymPy cases', () => {
  it('permutations', () => {
    const p = PermutationNode.fromCycles([[1, 2, 0]]);
    const X = MatrixSymbol('X', 3, 3);
    expect(s(MatrixPermute(MatrixPermute(X, p, 0), p, 0).doit())).toBe('MatrixPermute(X, (0 2 1), 0)');
    expect(s(MatrixPermute(X, p, 0).rewriteAsMatMul())).toBe('PermutationMatrix((0 1 2))*X');
    expect(s(MatrixPermute(X, p, 1).rewriteAsMatMul())).toBe('X*PermutationMatrix((0 2 1))');
    expect(s(MatrixPermute(ZeroMatrix(3, 3), p).doit())).toBe('0');
    expect(s(p)).toBe('(0 1 2)');
    expect(s(PermutationNode.from([1, 0, 2]))).toBe('(2)(0 1)');
    expect(s(PermutationNode.from([0, 1, 2]))).toBe('(2)');
    expect(L(PermutationMatrix(new PermutationNode([1, 0, 2])))).toBe('P_{\\left( 0\\; 1\\right)\\left( 2\\right)}');
  });
});

describe('Permutation argument', () => {
  it('validation, the empty permutation and resize', () => {
    expect(() => PermutationNode.from([0, 0, 1])).toThrow(RangeError);
    expect(() => PermutationMatrix([0, 1, 2] as never)).toThrow("0,1,2 must be a SymPy Permutation instance.");
    expect(s(PermutationNode.from([]))).toBe('()');
    expect(s(p.resize(5))).toBe('(4)(0 1 2)');
    expect(s(PermutationNode.from([1, 0, 2, 3]).resize(2))).toBe('(0 1)');
    expect(s(PermutationNode.from({ arrayForm: [1, 0, 2] }))).toBe('(2)(0 1)');
    expect(s(PermutationNode.from([1, 0]).compose(PermutationNode.from([0, 2, 1])))).toBe('(0 2 1)');
    expect(() => p.resize(2)).toThrow('The permutation cannot be resized to 2 because the cycle (0, 1, 2) may break.');
  });
});

describe('PermutationMatrix', () => {
  it('entries', () => {
    // SymPy gives 0, from KroneckerDelta(AppliedPermutation((0 1 2), i), j), which is wrong for i = 0, j = 1
    expect(s(P.at(i, j))).toBe('PermutationMatrix((0 1 2))[i, j]');
    expect(s(P.at(1, j))).toBe('KroneckerDelta(2, j)');
    expect(s(P.at(i, 1))).toBe('KroneckerDelta(0, i)');
  });
  it('powers, adjoints and products', () => {
    // SymPy raises TypeError (Cannot convert symbols to int)
    expect(s(P.pow(k))).toBe('PermutationMatrix((0 1 2))**k');
    expect(s(M(MatPow(P, -2)).doit())).toBe('PermutationMatrix((0 1 2))');
    expect(latex(PermutationMatrix(new PermutationNode([])))).toBe('P_{\\left( \\right)}');
    expect(s(P.adjoint())).toBe('PermutationMatrix((0 2 1))');
    expect(s(M(Adjoint(P)).doit())).toBe('PermutationMatrix((0 2 1))');
    expect(s(M(MatMul(P, PermutationMatrix(q))).doit())).toBe('PermutationMatrix((1 2))');
  });
  it('rewrite(BlockDiagMatrix)', () => {
    const bd = (a: number[]): string => s(PermutationMatrix(new PermutationNode(a)).rewriteAsBlockDiagMatrix());
    expect(bd([2, 0, 1, 3])).toBe('Matrix([[PermutationMatrix((0 2 1)), 0], [0, PermutationMatrix((0))]])');
    expect(bd([3, 2, 1, 0])).toBe('Matrix([[PermutationMatrix((0 3)(1 2))]])');
    expect(bd([1, 2, 3, 0, 4])).toBe('Matrix([[PermutationMatrix((0 1 2 3)), 0], [0, PermutationMatrix((0))]])');
    expect(bd([0, 3, 1, 2])).toBe('Matrix([[PermutationMatrix((0)), 0], [0, PermutationMatrix((0 2 1))]])');
    expect(bd([4, 1, 2, 3, 0, 5])).toBe('Matrix([[PermutationMatrix((0 4)), 0], [0, PermutationMatrix((0))]])');
    expect(bd([2, 3, 0, 1])).toBe('Matrix([[PermutationMatrix((0 2)(1 3))]])');
    expect(bd([1, 3, 0, 2, 5, 4])).toBe('Matrix([[PermutationMatrix((0 1 3 2)), 0], [0, PermutationMatrix((0 1))]])');
    expect(bd([3, 0, 1, 2, 5, 4, 6])).toBe('Matrix([[PermutationMatrix((0 3 2 1)), 0, 0], [0, PermutationMatrix((0 1)), 0], [0, 0, PermutationMatrix((0))]])');
    expect(bd([5, 0, 1, 2, 3, 4])).toBe('Matrix([[PermutationMatrix((0 5 4 3 2 1))]])');
    expect(bd([1, 0, 4, 2, 3, 6, 5, 7])).toBe(
      'Matrix([[PermutationMatrix((0 1)), 0, 0, 0], [0, PermutationMatrix((0 2 1)), 0, 0], [0, 0, PermutationMatrix((0 1)), 0], [0, 0, 0, PermutationMatrix((0))]])',
    );
    expect(bd([2, 1, 0, 4, 3])).toBe('Matrix([[PermutationMatrix((0 2)), 0], [0, PermutationMatrix((0 1))]])');
    expect(s(P.rewrite('BlockDiagMatrix'))).toBe('Matrix([[PermutationMatrix((0 1 2))]])');
    expect(s(P.rewrite('MatMul'))).toBe('PermutationMatrix((0 1 2))');
    expect(bd([3, 5, 2, 0, 4, 1])).toBe('Matrix([[PermutationMatrix((0 3)(1 5))]])');
  });
});

describe('MatrixPermute', () => {
  it('construction', () => {
    expect(s(MatrixPermute(X, PermutationMatrix(q)))).toBe('MatrixPermute(X, (2)(0 1), 0)');
    expect(() => MatrixPermute(X, p, 2)).toThrow('The axis must be 0 or 1.');
    expect(s(MatrixPermute(MatrixSymbol('Y', 4, 4), p, 0))).toBe('MatrixPermute(Y, (3)(0 1 2), 0)');
    expect(() => MatrixPermute(2, p)).toThrow('must be a SymPy matrix instance.');
  });
  it('doit', () => {
    expect(s(MatrixPermute(X, [0, 1, 2]).doit())).toBe('X');
    expect(s(MatrixPermute(Identity(3), p, 1).doit())).toBe('PermutationMatrix((0 2 1))');
    expect(s(MatrixPermute(OneMatrix(3, 3), p).doit())).toBe('1');
    expect(s(MatrixPermute(MatrixPermute(X, p, 0), p, 1).doit())).toBe('MatrixPermute(MatrixPermute(X, (0 1 2), 0), (0 1 2), 1)');
    const tx = Transpose(X.add(X));
    expect(s(MatrixPermute(tx, p).doit({ deep: false }))).toBe('MatrixPermute((2*X).T, (0 1 2), 0)');
    // SymPy evaluates the matrix but returns the unevaluated self: MatrixPermute((2*X).T, (0 1 2), 0)
    expect(s(MatrixPermute(tx, p).doit())).toBe('MatrixPermute(2*X.T, (0 1 2), 0)');
    expect(s(MatrixPermute(X, p).doit())).toBe('MatrixPermute(X, (0 1 2), 0)');
  });
  it('entries, subs and rewrite', () => {
    // SymPy gives X[AppliedPermutation((0 1 2), i), j] and X[i, AppliedPermutation((0 1 2), j)]
    expect(s(MatrixPermute(X, p, 0).at(i, j))).toBe('MatrixPermute(X, (0 1 2), 0)[i, j]');
    expect(s(MatrixPermute(X, p, 1).at(i, j))).toBe('MatrixPermute(X, (0 1 2), 1)[i, j]');
    expect(s(MatrixPermute(X, p, 1).at(i, 1))).toBe('X[i, 2]');
    expect(s(MatrixPermute(X, p, 1).subs(X, MatrixSymbol('Z', 3, 3)))).toBe('MatrixPermute(Z, (0 1 2), 1)');
    expect(s(MatrixPermute(X, p, 1).rewrite('BlockDiagMatrix'))).toBe('MatrixPermute(X, (0 1 2), 1)');
    expect(s(MatrixPermute(X, p, 1).rewrite('MatMul'))).toBe('X*PermutationMatrix((0 2 1))');
  });
});
