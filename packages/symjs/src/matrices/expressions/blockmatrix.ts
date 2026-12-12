// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file SymPy BlockMatrix and BlockDiagMatrix (sympy.matrices.expressions.
 * blockmatrix): matrices made of matrix-expression blocks, with block
 * multiplication, block inversion, Schur complements, block
 * decompositions and block_collapse.
 */

import { callableClass } from '../../core/callable';
import { isNonNegative } from '../../core/assumptions';
import { NonInvertibleMatrixError } from '../../core/errors';
import { at, cast } from '../../core/guard';
import type { ExprLike , Expr} from '../../core/nodes';
import { Dummy, ExtensionExpr, S, Sym } from '../../core/nodes';
import { add, mul, sympify } from '../../core/ops';
import { AppliedPredicate, ask } from '../../core/refine';
import { rebuild, xreplace } from '../../core/traverse';
import type { Truth } from '../../core/truth';
import { adjoint as adjointFn } from '../../functions/elementary/elementary';
import { Matrix } from '../matrix';
import type { MatArg } from './matexpr';
import {
  DeterminantNode,
  IdentityNode,
  InverseNode,
  MatAddNode,
  MatMulNode,
  MatPowNode,
  MatrixElementNode,
  MatrixExpr,
  MatrixSliceNode,
  ShapeError,
  ZeroMatrixNode,
  det,
  doitArg,
  explicitLatexContents,
  explicitStr,
  hasNode,
  toExpr,
  trace,
  transposeOf,
  unpackMat,
} from './matexpr';
import { askInvertible } from './predicates';
import { isInt, relTruth, same, sameList } from './util';

const asMat = (e: Expr): MatrixExpr => cast(e, MatrixExpr);

function beforeBlockEnd(index: Expr, size: Expr): Truth {
  const direct = relTruth('Lt', index, size);
  if (direct !== 'unknown' || !(size instanceof Sym) || index.equals(size) ||
      isNonNegative(size) === false || !index.has(size)) return direct;
  // A dimension is nonnegative within this comparison, even if the
  // corresponding symbol carries no such global assumption.
  const dimension = new Dummy(size.name, { integer: true, nonnegative: true });
  return relTruth('Lt', xreplace(index, [[size, dimension]]), dimension);
}

/**
 * The printed form of a matrix inside an expression: a single row on one line, several rows on separate lines with
 * right-aligned columns. An empty matrix prints its shape.
 * @param m - The matrix of blocks.
 * @param print - Formats an entry.
 * @returns The printed form.
 * @see SymPy `sympy.matrices.matrixbase.MatrixBase._format_str`
 */
function formatStr(m: Matrix, print: (e: Expr) => string): string {
  if (m.rows === 0 || m.cols === 0) return explicitStr(m, print);
  const cells = m.toArray().map((r) => r.map((e) => print(e)));
  const widths = Array.from({ length: m.cols }, (_, j) => Math.max(...cells.map((r) => at(r, j).length)));
  const lines = cells.map((r) => `[${r.map((c, j) => c.padStart(at(widths, j))).join(', ')}]`).join(',\n');
  return m.rows === 1 ? `Matrix([${lines}])` : `Matrix([\n${lines}])`;
}

/** M1 * M2 with SymPy's operator (MatMul(...).doit()). */
function times(...xs: Expr[]): Expr {
  // every caller passes at least one matrix, so the product is a matrix expression
  return asMat(MatMulNode.create(xs)).doit();
}

/** M1 + M2 with SymPy's operator (MatAdd(...).doit()). */
function plus(...xs: Expr[]): Expr {
  return MatAddNode.create(xs).doit();
}

/** M1 - M2. */
function minus(a: Expr, b: Expr): Expr {
  return plus(a, times(S.NegOne, b));
}

/** The sum of the dimensions (SymPy sum()). */
const total = (xs: readonly Expr[]): Expr => add(...xs);

const keysEqual = (a: readonly Expr[], b: readonly Expr[]): boolean => sameList(a, b);

/**
 * A matrix of matrix-expression blocks.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix`
 */
export class BlockMatrixNode extends MatrixExpr {
  /** Number of block rows and block columns of the stored arguments. */
  protected readonly bshape: [number, number];
  /**
   * Constructs a `BlockMatrix`.
   * @param blocks - The blocks in placement order.
   * @param blockshape - The number of block rows and block columns.
   * @param name - The name used to identify the object.
   */
  constructor(blocks: readonly Expr[], blockshape: [number, number], name = 'BlockMatrix') {
    super(name, blocks);
    this.bshape = blockshape;
  }
  /**
   * Constructs the block matrix expression from its operands.
   * @param rowsIn - The rectangular array of block rows.
   * @returns The block matrix expression from its operands.
   * @throws RangeError when the input has no rows of matrix blocks or the blocks do not tile a rectangle with the required dimensions.
   */
  static create(rowsIn: Matrix | readonly MatArg[] | readonly (readonly MatArg[])[]): BlockMatrixNode {
    if (rowsIn instanceof Matrix) return new BlockMatrixNode(rowsIn.data, [rowsIn.rows, rowsIn.cols]);
    const isRow = (r: unknown): r is readonly MatArg[] => Array.isArray(r);
    const isRowList = (x: readonly MatArg[] | readonly (readonly MatArg[])[]): x is readonly (readonly MatArg[])[] => !x.length || isRow(x[0]);
    let rows: Expr[][];
    if (isRowList(rowsIn)) rows = rowsIn.map((r) => r.map(toExpr));
    else rows = [rowsIn.map(toExpr)];
    if (!rows.length || !rows.every((r) => r.every((b) => b instanceof MatrixExpr))) {
      throw new RangeError('expecting a sequence of 1 or more rows containing Matrices.');
    }
    const ms = rows;
    const distinct = (xs: Expr[]) => new Set(xs.map((x) => x.key)).size;
    let blocky = new Set(ms.map((r) => r.length)).size === 1;
    let ok = blocky;
    if (ok) {
      for (const r of ms) {
        ok = distinct(r.map((b) => b.rows)) === 1;
        if (!ok) break;
      }
      blocky = ok;
      if (ok) {
        for (let c = 0; c < at(ms, 0).length; c++) {
          ok = distinct(ms.map((r) => at(r, c).cols)) === 1;
          if (!ok) break;
        }
      }
    }
    if (!ok) {
      ok = distinct(ms.map((r) => total(r.map((b) => b.cols)))) === 1;
      if (blocky && ok) {
        throw new RangeError(
          'Although this matrix is comprised of blocks, the blocks do not fill the matrix in a size-symmetric fashion. To create a full matrix from these arguments, pass them directly to Matrix.',
        );
      }
      throw new RangeError(
        "When there are not the same number of rows in each row's matrices or there are not the same number of total columns in each row, the matrix is not a block matrix. If this matrix is known to consist of blocks fully filling a 2-D space then see Matrix.irregular.",
      );
    }
    return new BlockMatrixNode(ms.flat(), [ms.length, at(ms, 0).length]);
  }
  /**
   * Gets the blocks as an explicit matrix of matrix expressions.
   * @returns The blocks as an explicit matrix of matrix expressions.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.blocks`
   */
  get blocks(): Matrix {
    const [r, c] = this.bshape;
    return Matrix.fromFunction(r, c, (i, j) => at(this.args, i * c + j));
  }
  /**
   * Returns the block at block position (i, j).
   * @param i - The zero-based row index.
   * @param j - The zero-based column index.
   * @returns The block at block position (i, j).
   */
  block(i: number, j: number): MatrixExpr {
    return asMat(this.blocks.get(i, j));
  }
  /**
   * Gets the number of block rows and columns.
   * @returns The number of block rows and columns.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.blockshape`
   */
  get blockshape(): [number, number] {
    return [...this.bshape];
  }
  /**
   * The number of rows and columns, in that order.
   * @returns The row and column dimensions.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.shape`
   */
  get shape(): [Expr, Expr] {
    const [r, c] = this.blockshape;
    return [total(Array.from({ length: r }, (_, i) => this.block(i, 0).rows)), total(Array.from({ length: c }, (_, j) => this.block(0, j).cols))];
  }
  /**
   * Gets the numbers of rows of the block rows.
   * @returns The numbers of rows of the block rows.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.rowblocksizes`
   */
  get rowblocksizes(): Expr[] {
    return Array.from({ length: this.blockshape[0] }, (_, i) => this.block(i, 0).rows);
  }
  /**
   * Gets the numbers of columns of the block columns.
   * @returns The numbers of columns of the block columns.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.colblocksizes`
   */
  get colblocksizes(): Expr[] {
    return Array.from({ length: this.blockshape[1] }, (_, j) => this.block(0, j).cols);
  }
  /**
   * Rebuilds the expression with replacement operands.
   * @param args - The operands in their defining order.
   * @returns The expression with the given operands.
   */
  withArgs(args: readonly Expr[]): Expr {
    return new BlockMatrixNode(args, this.bshape);
  }
  protected override computeKey(): string {
    return `${this.name}[${this.bshape.join('x')}](${this.args.map((a) => a.key).join(',')})`;
  }
  /**
   * Orders the operands for canonical comparison.
   * @returns The expression operands used for canonical ordering.
   */
  override sortArgs(): readonly Expr[] {
    return [new BlockTuple(this.args)];
  }
  /**
   * Compares the row and column partitions of the two block matrices.
   * @param other - The value to combine with or compare against.
   * @returns Whether the block shapes and partition sizes coincide.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.structurally_equal`
   */
  structurallyEqual(other: Expr): boolean {
    return (
      other instanceof BlockMatrixNode &&
      keysEqual(this.shape, other.shape) &&
      this.blockshape[0] === other.blockshape[0] &&
      this.blockshape[1] === other.blockshape[1] &&
      keysEqual(this.rowblocksizes, other.rowblocksizes) &&
      keysEqual(this.colblocksizes, other.colblocksizes)
    );
  }
  /**
   * The block product when the block sizes match, else the product.
   * @param other - The value to combine with or compare against.
   * @returns The resulting symbolic expression.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix._blockmul`
   */
  blockmul(other: Expr): Expr {
    if (other instanceof BlockMatrixNode && keysEqual(this.colblocksizes, other.rowblocksizes)) {
      const a = this.blocks;
      const b = other.blocks;
      const out = Matrix.fromFunction(a.rows, b.cols, (i, j) => {
        const vec = Array.from({ length: a.cols }, (_, k) => times(a.get(i, k), b.get(k, j)));
        return vec.length === 1 ? at(vec, 0) : MatAddNode.create(vec).doit({ deep: false });
      });
      return BlockMatrixNode.create(out);
    }
    return times(this, other);
  }
  /**
   * The block sum of structurally equal block matrices, else the sum.
   * @param other - The value to combine with or compare against.
   * @returns The resulting symbolic expression.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix._blockadd`
   */
  blockadd(other: Expr): Expr {
    if (other instanceof BlockMatrixNode && this.structurallyEqual(other)) {
      const a = this.blocks;
      const b = other.blocks;
      return BlockMatrixNode.create(Matrix.fromFunction(a.rows, a.cols, (i, j) => plus(a.get(i, j), b.get(i, j))));
    }
    return plus(this, other);
  }
  /**
   * Computes the transpose using the structure of this expression.
   * @returns The transpose using the structure of this expression.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix._eval_transpose`
   */
  override evalTranspose(): Expr {
    const b = this.blocks;
    return BlockMatrixNode.create(Matrix.fromFunction(b.cols, b.rows, (i, j) => transposeOf(b.get(j, i))));
  }
  /**
   * Return transpose of matrix.
   * @returns Transpose of matrix.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.transpose`
   */
  override transpose(): Expr {
    return this.evalTranspose();
  }
  /**
   * Splits each block into its real and imaginary parts.
   * @returns The real-part matrix followed by the imaginary-part matrix.
   */
  override asRealImagSelf(): [Expr, Expr] {
    const part = (i: 0 | 1): Expr => BlockMatrixNode.create(this.blocks.map((m) => asMat(m).asRealImagSelf()[i]));
    return [part(0), part(1)];
  }
  /**
   * Computes the conjugate transpose of this expression.
   * @returns The conjugate transpose of this expression.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix._eval_adjoint`
   */
  override evalAdjoint(): Expr {
    const b = this.blocks;
    return BlockMatrixNode.create(Matrix.fromFunction(b.cols, b.rows, (i, j) => adjointFn(b.get(j, i))));
  }
  /**
   * Computes the trace using the structure of this matrix.
   * @returns The trace using the structure of this matrix.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix._eval_trace`
   */
  override evalTrace(): Expr {
    if (keysEqual(this.rowblocksizes, this.colblocksizes)) {
      return add(...Array.from({ length: this.blockshape[0] }, (_, i) => trace(this.block(i, i))));
    }
    return super.evalTrace();
  }
  /**
   * Computes the determinant using the structure of this matrix.
   * @returns The determinant using the structure of this matrix.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix._eval_determinant`
   */
  override evalDeterminant(): Expr {
    const [r, c] = this.blockshape;
    if (r === 1 && c === 1) return det(this.block(0, 0));
    if (r === 2 && c === 2) {
      const [A, B, C, D] = [this.block(0, 0), this.block(0, 1), this.block(1, 0), this.block(1, 1)];
      if (ask(new AppliedPredicate('invertible', [A])) === true) return mul(det(A), det(minus(D, times(C, A.I, B))));
      if (ask(new AppliedPredicate('invertible', [D])) === true) return mul(det(D), det(minus(A, times(B, D.I, C))));
    }
    return new DeterminantNode(this);
  }
  /**
   * The Schur complement with respect to the
   * block 'A', 'B', 'C' or 'D' of a 2 x 2 block matrix; the generalized
   * complement uses the Moore-Penrose inverse (X.T*X)**-1*X.T.
   * @param mat - The matrix operand.
   * @param generalized - Whether to use a pseudoinverse for the pivot block.
   * @returns The Schur complement with respect to the block 'A', 'B', 'C' or 'D' of a 2 x 2 block matrix.
   * @throws ShapeError when the matrix does not have two block rows and two block columns.
   * @throws NonInvertibleMatrixError when the selected block is singular and a generalized complement was not requested.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.schur`
   */
  schur(mat: 'A' | 'B' | 'C' | 'D' = 'A', generalized = false): Expr {
    const [r, c] = this.blockshape;
    if (r !== 2 || c !== 2) throw new ShapeError('Schur Complement can only be calculated for 2x2 block matrices');
    const [A, B, C, D] = [this.block(0, 0), this.block(0, 1), this.block(1, 0), this.block(1, 1)];
    const d = { A, B, C, D }[mat];
    let inv: Expr;
    try {
      inv = generalized ? times(asMat(times(d.T, d)).inv(), d.T) : d.inv();
    } catch (e) {
      if (e instanceof NonInvertibleMatrixError) {
        throw new NonInvertibleMatrixError(
          'The given matrix is not invertible. Please set generalized=True to compute the generalized Schur Complement which uses Moore-Penrose Inverse',
        );
      }
      throw e;
    }
    switch (mat) {
      case 'A':
        return minus(D, times(C, inv, B));
      case 'B':
        return minus(C, times(D, inv, A));
      case 'C':
        return minus(B, times(A, inv, D));
      case 'D':
        return minus(A, times(B, inv, C));
    }
  }
  /**
   * Returns the Block LDU decomposition of
   * a 2x2 Block Matrix.
   * @returns The Block LDU decomposition of a 2x2 Block Matrix.
   * @throws NonInvertibleMatrixError when the top-left block is singular.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.LDUdecomposition`
   */
  LDUdecomposition(): [Expr, Expr, Expr] {
    const [A, B, C] = this.blocks22('LDU');
    let AI: Expr;
    try {
      AI = A.I;
    } catch (e) {
      if (e instanceof NonInvertibleMatrixError) throw new NonInvertibleMatrixError('Block LDU decomposition cannot be calculated when "A" is singular');
      throw e;
    }
    const Ip = new IdentityNode(B.rows);
    const Iq = new IdentityNode(B.cols);
    const Z = new ZeroMatrixNode(B.rows, B.cols);
    const L = BlockMatrixNode.create([
      [Ip, Z],
      [times(C, AI), Iq],
    ]);
    const Dm = BlockDiagMatrixNode.create([A, this.schur()]);
    const U = BlockMatrixNode.create([
      [Ip, times(AI, B)],
      [Z.T, Iq],
    ]);
    return [L, Dm, U];
  }
  /**
   * Returns the Block UDL decomposition of
   * a 2x2 Block Matrix.
   * @returns The Block UDL decomposition of a 2x2 Block Matrix.
   * @throws NonInvertibleMatrixError when the bottom-right block is singular.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.UDLdecomposition`
   */
  UDLdecomposition(): [Expr, Expr, Expr] {
    const [A, B, C, D] = this.blocks22('UDL');
    let DI: Expr;
    try {
      DI = D.I;
    } catch (e) {
      if (e instanceof NonInvertibleMatrixError) throw new NonInvertibleMatrixError('Block UDL decomposition cannot be calculated when "D" is singular');
      throw e;
    }
    const Ip = new IdentityNode(A.rows);
    const Iq = new IdentityNode(B.cols);
    const Z = new ZeroMatrixNode(B.rows, B.cols);
    const U = BlockMatrixNode.create([
      [Ip, times(B, DI)],
      [Z.T, Iq],
    ]);
    const Dm = BlockDiagMatrixNode.create([this.schur('D'), D]);
    const L = BlockMatrixNode.create([
      [Ip, Z],
      [times(DI, C), Iq],
    ]);
    return [U, Dm, L];
  }
  /**
   * Returns the Block LU decomposition of
   * a 2x2 Block Matrix.
   * @returns The Block LU decomposition of a 2x2 Block Matrix.
   * @throws NonInvertibleMatrixError when the top-left block is singular.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.LUdecomposition`
   */
  LUdecomposition(): [Expr, Expr] {
    const [A0, B, C] = this.blocks22('LU');
    let A: MatrixExpr;
    let AI: Expr;
    try {
      A = asMat(A0.pow(S.Half));
      AI = A.I;
    } catch (e) {
      if (e instanceof NonInvertibleMatrixError) throw new NonInvertibleMatrixError('Block LU decomposition cannot be calculated when "A" is singular');
      throw e;
    }
    const Z = new ZeroMatrixNode(B.rows, B.cols);
    const Q = asMat(this.schur()).pow(S.Half);
    const L = BlockMatrixNode.create([
      [A, Z],
      [times(C, AI), Q],
    ]);
    const U = BlockMatrixNode.create([
      [A, times(AI, B)],
      [Z.T, Q],
    ]);
    return [L, U];
  }
  private blocks22(kind: string): [MatrixExpr, MatrixExpr, MatrixExpr, MatrixExpr] {
    const [r, c] = this.blockshape;
    if (r !== 2 || c !== 2) throw new ShapeError(`Block ${kind} decomposition is supported only for 2x2 block matrices`);
    return [this.block(0, 0), this.block(0, 1), this.block(1, 0), this.block(1, 1)];
  }
  /**
   * Computes the matrix entry at the given row and column.
   * @param iIn - The zero-based row index.
   * @param jIn - The zero-based column index.
   * @returns The scalar at the requested position.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix._entry`
   */
  override entry(iIn: Expr, jIn: Expr): Expr {
    let i = iIn;
    let j = jIn;
    const [br, bc] = this.blockshape;
    const rs = this.rowblocksizes;
    let rowBlock = 0;
    for (; rowBlock < rs.length; rowBlock++) {
      const cmp = beforeBlockEnd(i, at(rs, rowBlock));
      if (cmp === true) break;
      if (cmp === false) i = add(i, mul(-1, at(rs, rowBlock)));
      else if (rowBlock < br - 1) return new MatrixElementNode(this, iIn, jIn);
      else break;
    }
    rowBlock = Math.min(rowBlock, br - 1);
    const cs = this.colblocksizes;
    let colBlock = 0;
    for (; colBlock < cs.length; colBlock++) {
      const cmp = beforeBlockEnd(j, at(cs, colBlock));
      if (cmp === true) break;
      if (cmp === false) j = add(j, mul(-1, at(cs, colBlock)));
      else if (colBlock < bc - 1) return new MatrixElementNode(this, iIn, jIn);
      else break;
    }
    colBlock = Math.min(colBlock, bc - 1);
    return this.block(rowBlock, colBlock).at(i, j);
  }
  /**
   * Tests whether the matrix is the identity.
   * @returns Whether the property holds, or `'unknown'` if undecidable.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.is_Identity`
   */
  override get isIdentity(): Truth {
    const [r, c] = this.blockshape;
    if (r !== c) return false;
    for (let i = 0; i < r; i++) {
      for (let j = 0; j < c; j++) {
        const b = this.block(i, j);
        if (i === j && b.isIdentity !== true) return false;
        if (i !== j && !b.isZeroMatrix) return false;
      }
    }
    return true;
  }
  /**
   * The row and column block sizes agree.
   * @returns Whether the matrix is structurally symmetric.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.is_structurally_symmetric`
   */
  get isStructurallySymmetric(): boolean {
    return keysEqual(this.rowblocksizes, this.colblocksizes);
  }
  /**
   * Test elementwise equality between matrices, potentially of different types.
   * @param other - The other matrix operand.
   * @returns Whether entrywise equality can be established.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.equals`
   */
  override equalsExplicit(other: ExprLike | Matrix): boolean {
    const o = toExpr(other);
    if (same(this, o)) return true;
    if (o instanceof BlockMatrixNode && sameList(this.blocks.data, o.blocks.data) && this.blocks.rows === o.blocks.rows) return true;
    return super.equalsExplicit(other);
  }
  /**
   * Formats the expression as plain text.
   * @param print - Formats a child expression.
   * @returns The plain-text representation.
   */
  override printStr(print: (e: Expr) => string): string {
    return formatStr(this.blocks, print);
  }
  /**
   * Formats the expression in LaTeX.
   * @param print - Formats a child expression.
   * @returns The LaTeX representation.
   */
  override printLatex(print: (e: Expr) => string): string {
    return `\\left[${explicitLatexContents(this.blocks, print)}\\right]`;
  }
}

/** A tuple of blocks used in sort keys. */
class BlockTuple extends ExtensionExpr {
  constructor(args: readonly Expr[]) {
    super('ImmutableDenseMatrix', args);
  }
  withArgs(args: readonly Expr[]): Expr {
    return new BlockTuple(args);
  }
}

/**
 * A block matrix from rows of blocks (or an explicit matrix of blocks).
 * @param rows - The rectangular array of block rows.
 * @returns The resulting matrix expression.
 * @throws RangeError when the input has no rows of matrix blocks or the blocks do not tile a rectangle with the required dimensions.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix`
 * @example
 * ```ts
 * import { BlockMatrix, Matrix, MatrixSymbol, symbols } from '@symjs/symjs';
 *
 * const [n, m] = symbols('n m');
 * BlockMatrix(Matrix.of([[MatrixSymbol('A', n, n), MatrixSymbol('B', n, m)], [MatrixSymbol('C', m, n), MatrixSymbol('D', m, m)]])).schur(); // => -C*A**(-1)*B + D
 * ```
 */
export const BlockMatrix = /* @__PURE__ */ callableClass(BlockMatrixNode, (rows: Matrix | readonly MatArg[] | readonly (readonly MatArg[])[]): BlockMatrixNode => BlockMatrixNode.create(rows));
export type BlockMatrix = BlockMatrixNode;

/**
 * A block diagonal matrix.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix`
 */
export class BlockDiagMatrixNode extends BlockMatrixNode {
  /**
   * Constructs a `BlockDiagMatrix`.
   * @param mats - The diagonal blocks in order.
   */
  constructor(mats: readonly Expr[]) {
    super(mats, [mats.length, mats.length], 'BlockDiagMatrix');
  }
  /**
   * Constructs the block diag matrix expression from its operands.
   * @param mats - The diagonal blocks in order.
   * @returns The block diag matrix expression from its operands.
   */
  static override create(mats: readonly MatArg[]): BlockDiagMatrixNode {
    return new BlockDiagMatrixNode(mats.map((m) => toExpr(m)));
  }
  /**
   * Gets the diagonal blocks.
   * @returns The diagonal blocks.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix.diag`
   */
  get diag(): MatrixExpr[] {
    return this.args.map(asMat);
  }
  /**
   * Gets the blocks.
   * @returns The blocks.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix.blocks`
   */
  override get blocks(): Matrix {
    const ms = this.diag;
    return Matrix.fromFunction(ms.length, ms.length, (i, j) => (i === j ? at(ms, i) : new ZeroMatrixNode(at(ms, i).rows, at(ms, j).cols)));
  }
  /**
   * The number of rows and columns, in that order.
   * @returns The row and column dimensions.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix.shape`
   */
  override get shape(): [Expr, Expr] {
    return [total(this.diag.map((b) => b.rows)), total(this.diag.map((b) => b.cols))];
  }
  /**
   * Gets the heights of the block rows.
   * @returns The heights of the block rows.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix.rowblocksizes`
   */
  override get rowblocksizes(): Expr[] {
    return this.diag.map((b) => b.rows);
  }
  /**
   * Gets the widths of the block columns.
   * @returns The widths of the block columns.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix.colblocksizes`
   */
  override get colblocksizes(): Expr[] {
    return this.diag.map((b) => b.cols);
  }
  /**
   * Rebuilds the expression with replacement operands.
   * @param args - The operands in their defining order.
   * @returns The expression with the given operands.
   */
  override withArgs(args: readonly Expr[]): Expr {
    return new BlockDiagMatrixNode(args);
  }
  /**
   * Orders the operands for canonical comparison.
   * @returns The expression operands used for canonical ordering.
   */
  override sortArgs(): readonly Expr[] {
    return this.args;
  }
  /**
   * Returns true if all blocks are square.
   * @returns True if all blocks are square.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix._all_square_blocks`
   */
  allSquareBlocks(): boolean {
    return this.diag.every((m) => m.isSquare === true);
  }
  /**
   * Computes the determinant using the structure of this matrix.
   * @returns The determinant using the structure of this matrix.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix._eval_determinant`
   */
  override evalDeterminant(): Expr {
    if (this.allSquareBlocks()) return mul(...this.diag.map((m) => det(m)));
    return S.Zero;
  }
  /**
   * Computes the inverse using the structure of this matrix.
   * @returns The inverse using the structure of this matrix.
   * @throws NonInvertibleMatrixError when the matrix is singular.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix._eval_inverse`
   */
  override evalInverse(): Expr {
    if (this.allSquareBlocks()) return BlockDiagMatrixNode.create(this.diag.map((m) => m.inverse()));
    throw new NonInvertibleMatrixError('Matrix det == 0; not invertible.');
  }
  /**
   * Computes the transpose using the structure of this expression.
   * @returns The transpose using the structure of this expression.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix._eval_transpose`
   */
  override evalTranspose(): Expr {
    return BlockDiagMatrixNode.create(this.diag.map((m) => m.transpose()));
  }
  /**
   * Multiplies matrices using their block partitions.
   * @param other - The value to combine with or compare against.
   * @returns The resulting symbolic expression.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix._blockmul`
   */
  override blockmul(other: Expr): Expr {
    if (other instanceof BlockDiagMatrixNode && keysEqual(this.colblocksizes, other.rowblocksizes)) {
      return BlockDiagMatrixNode.create(this.diag.map((a, k) => times(a, at(other.diag, k))));
    }
    return super.blockmul(other);
  }
  /**
   * Adds matrices using their block partitions.
   * @param other - The value to combine with or compare against.
   * @returns The resulting symbolic expression.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix._blockadd`
   */
  override blockadd(other: Expr): Expr {
    if (
      other instanceof BlockDiagMatrixNode &&
      this.blockshape[0] === other.blockshape[0] &&
      keysEqual(this.rowblocksizes, other.rowblocksizes) &&
      keysEqual(this.colblocksizes, other.colblocksizes)
    ) {
      return BlockDiagMatrixNode.create(this.diag.map((a, k) => plus(a, at(other.diag, k))));
    }
    return super.blockadd(other);
  }
  /**
   * Returns the diagonal blocks.
   * @returns The diagonal blocks.
   * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix.get_diag_blocks`
   */
  getDiagBlocks(): MatrixExpr[] {
    return this.diag;
  }
}

/**
 * A block diagonal matrix.
 * @param mats - The diagonal blocks in order.
 * @returns The resulting matrix expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix`
 * @remarks SymPy prints this result as `Matrix([ [X, 0], [0, Y]])`.
 * @example
 * ```ts
 * import { BlockDiagMatrix, MatrixSymbol, symbols } from '@symjs/symjs';
 *
 * const [n, m] = symbols('n m');
 * BlockDiagMatrix(MatrixSymbol('X', n, n), MatrixSymbol('Y', m, m)); // => Matrix([[X, 0], [0, Y]])
 * ```
 */
export const BlockDiagMatrix = /* @__PURE__ */ callableClass(BlockDiagMatrixNode, (...mats: MatArg[]): BlockDiagMatrixNode => BlockDiagMatrixNode.create(mats));
export type BlockDiagMatrix = BlockDiagMatrixNode;

// ---------------------------------------------------------------------------
// block_collapse
// ---------------------------------------------------------------------------

type Rule = (e: Expr) => Expr;

const isBlock = (e: Expr): e is BlockMatrixNode => e instanceof BlockMatrixNode;

const exhaust =
  (rule: Rule): Rule =>
  (e0) => {
    let e = e0;
    for (;;) {
      const r = rule(e);
      if (same(r, e)) return e;
      e = r;
    }
  };

const doOne =
  (...rules: Rule[]): Rule =>
  (e) => {
    for (const rule of rules) {
      const r = rule(e);
      if (!same(r, e)) return r;
    }
    return e;
  };

function bottomUp(rule: Rule, e: Expr): Expr {
  if (!e.args.length) return rule(e);
  const args = e.args.map((a) => bottomUp(rule, a));
  const r = sameList(args, e.args) ? e : e instanceof ExtensionExpr ? e.withArgs(args) : rebuild(e, args);
  return rule(r);
}

function bcUnpack(e: Expr): Expr {
  const b = cast(e, BlockMatrixNode);
  const [r, c] = b.blockshape;
  return r === 1 && c === 1 ? b.block(0, 0) : e;
}

/**
 * Combines compatible block matrices in a matrix sum.
 * @param e - The expression to examine.
 * @returns The resulting symbolic expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.bc_matadd`
 * @example
 * ```ts
 * import { BlockMatrix, MatAdd, Matrix, MatrixSymbol, bcMatAdd, symbols } from '@symjs/symjs';
 *
 * const [n] = symbols('n', { integer: true });
 * bcMatAdd(MatAdd(BlockMatrix(Matrix.of([[MatrixSymbol('G', n, n), MatrixSymbol('H', n, n)]])), BlockMatrix(Matrix.of([[MatrixSymbol('H', n, n), MatrixSymbol('H', n, n)]])))); // => Matrix([[G + H, 2*H]])
 * ```
 */
export function bcMatAdd(e: Expr): Expr {
  const blocks = e.args.filter(isBlock);
  if (!blocks.length) return e;
  const nonblocks = e.args.filter((a) => !isBlock(a));
  let block: Expr = at(blocks, 0);
  for (const b of blocks.slice(1)) block = cast(block, BlockMatrixNode).blockadd(b);
  if (nonblocks.length) return plus(MatAddNode.create(nonblocks), block);
  return block;
}

/**
 * Adds a conforming block identity to the block matrix.
 * @param e - The expression to examine.
 * @returns The resulting symbolic expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.bc_block_plus_ident`
 */
export function bcBlockPlusIdent(e: Expr): Expr {
  const idents = e.args.filter((a) => a instanceof MatrixExpr && a.isIdentity === true);
  if (!idents.length) return e;
  const blocks = e.args.filter(isBlock);
  if (blocks.length && blocks.every((b) => b.structurallyEqual(at(blocks, 0))) && at(blocks, 0).isStructurallySymmetric) {
    const blockId = BlockDiagMatrixNode.create(at(blocks, 0).rowblocksizes.map((k) => new IdentityNode(k)));
    const rest = e.args.filter((a) => !(a instanceof MatrixExpr && a.isIdentity === true) && !isBlock(a));
    return MatAddNode.create([times(blockId, sympify(idents.length)), ...blocks, ...rest]).doit();
  }
  return e;
}

function bcDist(e: Expr): Expr {
  const [factor, mat] = cast(e, MatrixExpr).asCoeffMmul();
  if (same(factor, S.One)) return e;
  const unpacked = unpackMat(mat);
  if (unpacked instanceof BlockDiagMatrixNode) return BlockDiagMatrixNode.create(unpacked.diag.map((m) => times(factor, m)));
  if (unpacked instanceof BlockMatrixNode) return BlockMatrixNode.create(unpacked.blocks.map((b) => times(factor, b)));
  return e;
}

/**
 * Combines compatible block matrices in a matrix product.
 * @param e - The expression to examine.
 * @returns The resulting symbolic expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.bc_matmul`
 * @example
 * ```ts
 * import { BlockMatrix, MatMul, Matrix, MatrixSymbol, bcMatMul, symbols } from '@symjs/symjs';
 *
 * const [n] = symbols('n', { integer: true });
 * bcMatMul(MatMul(MatrixSymbol('H', n, n), BlockMatrix(Matrix.of([[MatrixSymbol('G', n, n), MatrixSymbol('H', n, n)]])), BlockMatrix(Matrix.of([[MatrixSymbol('G', n, n)], [MatrixSymbol('H', n, n)]])), MatrixSymbol('G', n, n))); // => Matrix([[(H**3 + H*G**2)*G]])
 * ```
 */
export function bcMatMul(e: Expr): Expr {
  let factor: Expr;
  let matrices: Expr[];
  if (e instanceof MatPowNode) {
    const k = e.exp;
    if (isInt(k) && k.p > 0n) {
      factor = S.One;
      matrices = Array.from({ length: Number(k.p) }, () => e.base);
    } else return e;
  } else {
    const [f, ms] = cast(e, MatMulNode).asCoeffMatrices();
    factor = f;
    matrices = ms;
  }
  let i = 0;
  while (i + 1 < matrices.length) {
    const A = at(matrices, i);
    const B = at(matrices, i + 1);
    if (isBlock(A) && isBlock(B)) {
      matrices[i] = A.blockmul(B);
      matrices.splice(i + 1, 1);
    } else if (isBlock(A)) {
      matrices[i] = A.blockmul(BlockMatrixNode.create([[B]]));
      matrices.splice(i + 1, 1);
    } else if (isBlock(B)) {
      matrices[i] = BlockMatrixNode.create([[A]]).blockmul(B);
      matrices.splice(i + 1, 1);
    } else i++;
  }
  return times(factor, ...matrices);
}

/**
 * Transposes the blocks and exchanges their row and column positions.
 * @param e - The expression to examine.
 * @returns The resulting symbolic expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.bc_transpose`
 * @remarks SymPy prints this result as `Matrix([ [A.T, C.T], [B.T, D.T]])`.
 * @example
 * ```ts
 * import { BlockMatrix, Matrix, MatrixSymbol, Transpose, bcTranspose, symbols } from '@symjs/symjs';
 *
 * const [n] = symbols('n', { integer: true });
 * bcTranspose(Transpose(BlockMatrix(Matrix.of([[MatrixSymbol('A', n, n), MatrixSymbol('B', n, n)], [MatrixSymbol('C', n, n), MatrixSymbol('D', n, n)]])))); // => Matrix([[A.T, C.T], [B.T, D.T]])
 * ```
 */
export function bcTranspose(e: Expr): Expr {
  return asMat(blockCollapse(at(e.args, 0))).evalTranspose();
}

function bcInverse(e: Expr): Expr {
  const inv = cast(e, InverseNode);
  if (inv.arg instanceof BlockDiagMatrixNode) return inv.arg.inverse();
  // SymPy's blockinverse_1x1 never applies: bottom_up unpacks a 1 x 1 block matrix before its inverse is visited
  return blockinverse2x2(new InverseNode(reblock2x2(inv.arg)));
}

function blockinverse2x2(e: InverseNode): Expr {
  const a = e.arg;
  if (!(a instanceof BlockMatrixNode) || a.blockshape[0] !== 2 || a.blockshape[1] !== 2) return e;
  const [A, B, C, D] = [a.block(0, 0), a.block(0, 1), a.block(1, 0), a.block(1, 1)];
  const formula = choose2x2InversionFormula(A, B, C, D);
  if (formula === undefined) return e;
  const MI = asMat(a.schur(formula)).I;
  const neg = (x: Expr) => times(S.NegOne, x);
  switch (formula) {
    case 'A': {
      const AI = A.I;
      return BlockMatrixNode.create([
        [plus(AI, times(AI, B, MI, C, AI)), neg(times(AI, B, MI))],
        [neg(times(MI, C, AI)), MI],
      ]);
    }
    case 'B': {
      const BI = B.I;
      return BlockMatrixNode.create([
        [neg(times(MI, D, BI)), MI],
        [plus(BI, times(BI, A, MI, D, BI)), neg(times(BI, A, MI))],
      ]);
    }
    case 'C': {
      const CI = C.I;
      return BlockMatrixNode.create([
        [neg(times(CI, D, MI)), plus(CI, times(CI, D, MI, A, CI))],
        [MI, neg(times(MI, A, CI))],
      ]);
    }
    case 'D': {
      const DI = D.I;
      return BlockMatrixNode.create([
        [MI, neg(times(MI, B, DI))],
        [neg(times(DI, C, MI)), plus(DI, times(DI, C, MI, B, DI))],
      ]);
    }
  }
}

/** SymPy _choose_2x2_inversion_formula: the block whose inverse the block inversion uses. */
function choose2x2InversionFormula(A: MatrixExpr, B: MatrixExpr, C: MatrixExpr, D: MatrixExpr): 'A' | 'B' | 'C' | 'D' | undefined {
  const inv = [askInvertible(A), askInvertible(B), askInvertible(C), askInvertible(D)];
  const names = ['A', 'B', 'C', 'D'] as const;
  for (let k = 0; k < 4; k++) if (inv[k] === true) return names[k];
  for (let k = 0; k < 4; k++) if (inv[k] !== false) return names[k];
  return undefined;
}

/**
 * A BlockMatrix of BlockMatrices flattened.
 * @param B - The block matrix to flatten.
 * @returns The resulting symbolic expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.deblock`
 */
export function deblock(B: Expr): Expr {
  if (!(B instanceof BlockMatrixNode) || !B.blocks.data.some((b) => hasNode(b, isBlock))) return B;
  const bb = B.blocks.map((x) => (isBlock(x) ? x : BlockMatrixNode.create([[x]])));
  const inner = (i: number, j: number): Matrix => cast(bb.get(i, j), BlockMatrixNode).blocks;
  const rows: Expr[][] = [];
  for (let r = 0; r < bb.rows; r++) {
    const h = inner(r, 0).rows;
    for (let c = 0; c < bb.cols; c++) if (inner(r, c).rows !== h) return B;
    for (let k = 0; k < h; k++) rows.push(Array.from({ length: bb.cols }, (_, c) => at(inner(r, c).toArray(), k)).flat());
  }
  if (new Set(rows.map((r) => r.length)).size > 1) return B;
  return BlockMatrixNode.create(Matrix.of(rows));
}

/**
 * A block matrix regrouped into 2 x 2 blocks of block matrices.
 * @param expr - The expression to transform.
 * @returns The resulting symbolic expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.reblock_2x2`
 */
export function reblock2x2(expr: Expr): Expr {
  if (!(expr instanceof BlockMatrixNode) || !expr.blockshape.every((d) => d > 2)) return expr;
  const [rowblocks, colblocks] = expr.blockshape;
  const blocks = expr.blocks;
  const sub = (r0: number, r1: number, c0: number, c1: number): Expr =>
    bcUnpack(BlockMatrixNode.create(Matrix.fromFunction(r1 - r0, c1 - c0, (i, j) => blocks.get(r0 + i, c0 + j))));
  for (let i = 1; i < rowblocks; i++) {
    for (let j = 1; j < colblocks; j++) {
      const A = sub(0, i, 0, j);
      const B = sub(0, i, j, colblocks);
      const C = sub(i, rowblocks, 0, j);
      const D = sub(i, rowblocks, j, colblocks);
      if (choose2x2InversionFormula(asMat(A), asMat(B), asMat(C), asMat(D)) !== undefined) {
        return BlockMatrixNode.create([
          [A, B],
          [C, D],
        ]);
      }
    }
  }
  return BlockMatrixNode.create([
    [blocks.get(0, 0), BlockMatrixNode.create(Matrix.fromFunction(1, colblocks - 1, (_, j) => blocks.get(0, j + 1)))],
    [BlockMatrixNode.create(Matrix.fromFunction(rowblocks - 1, 1, (i) => blocks.get(i + 1, 0))), BlockMatrixNode.create(Matrix.fromFunction(rowblocks - 1, colblocks - 1, (i, j) => blocks.get(i + 1, j + 1)))],
  ]);
}

const conditionedRule: Rule = (e) => {
  if (!(e instanceof MatrixExpr) || !hasNode(e, isBlock)) return e;
  switch (e.name) {
    case 'MatAdd':
      return doOne(bcMatAdd, bcBlockPlusIdent)(e);
    case 'MatMul':
      return doOne(bcMatMul, bcDist)(e);
    case 'MatPow':
      return bcMatMul(e);
    case 'Transpose':
      return bcTranspose(e);
    case 'Inverse':
      return bcInverse(e);
    case 'BlockMatrix':
      return doOne(bcUnpack, deblock)(e);
    default:
      return e;
  }
};

/**
 * A matrix expression with block matrices
 * evaluated blockwise (block products, sums, transposes and inverses).
 * @param expr - The expression to transform.
 * @returns The resulting symbolic expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.block_collapse`
 * @example
 * ```ts
 * import { BlockMatrix, Matrix, blockCollapse, sympifyMatrix } from '@symjs/symjs';
 * blockCollapse(BlockMatrix(Matrix.of([[sympifyMatrix(Matrix.of([[1, 2], [3, 4]]))]]))); // => Matrix([[1, 2], [3, 4]])
 * ```
 */
export function blockCollapse(expr: MatArg): Expr {
  const rule = exhaust((e) => bottomUp(exhaust(conditionedRule), e));
  return doitArg(rule(toExpr(expr)));
}

/**
 * Consecutive [low, high) pairs.
 * @param sizes - The lengths of consecutive blocks.
 * @returns One half-open index interval for each block.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.bounds`
 * @example
 * ```ts
 * import { bounds } from '@symjs/symjs';
 * bounds([1, 10, 50]); // => [[0, 1], [1, 11], [11, 61]]
 * ```
 */
export function bounds(sizes: readonly number[]): [number, number][] {
  let low = 0;
  return sizes.map((s) => {
    const r: [number, number] = [low, low + s];
    low += s;
    return r;
  });
}

/**
 * A matrix cut into blocks of slices.
 * @param expr - The expression to transform.
 * @param rowsizes - The heights of consecutive block rows.
 * @param colsizes - The widths of consecutive block columns.
 * @returns The resulting matrix expression.
 * @see SymPy `sympy.matrices.expressions.blockmatrix.blockcut`
 * @example
 * ```ts
 * import { Matrix, blockcut } from '@symjs/symjs';
 * blockcut(Matrix.eye(4), [1, 3], [1, 3]).blockshape; // => [2, 2]
 * ```
 */
export function blockcut(expr: MatArg, rowsizes: readonly ExprLike[], colsizes: readonly ExprLike[]): BlockMatrixNode {
  const cuts = (sizes: readonly ExprLike[]): [Expr, Expr][] => {
    let low: Expr = S.Zero;
    return sizes.map((size) => {
      const start = low;
      low = add(low, size);
      return [start, low];
    });
  };
  const rb = cuts(rowsizes);
  const cb = cuts(colsizes);
  return BlockMatrixNode.create(rb.map((r) => cb.map((c) => MatrixSliceNode.create(expr, r, c))));
}
