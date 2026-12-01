// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Matrix predicates of SymPy's assumption system (Q.invertible,
 * Q.orthogonal, Q.symmetric, ...), their queries (ask) and the refine
 * handlers of matrix expressions (refine_Transpose, refine_Inverse,
 * refine_MatMul, refine_Determinant).
 */

import type { Expr } from '../../core/nodes';
import { ExtensionExpr, S } from '../../core/nodes';
import { isIntegerQ, isNegative, isZero } from '../../core/assumptions';
import { rebuild } from '../../core/traverse';
import type { Truth } from '../../core/truth';
import { str } from '../../printing/str';
import { simplify } from '../../simplify/simplify';
import type { MatArg } from './matexpr';
import {
  AdjointNode,
  DeterminantNode,
  IdentityNode,
  ImmutableMatrixNode,
  InverseNode,
  MatAddNode,
  MatMulNode,
  MatPowNode,
  MatrixExpr,
  MatrixSliceNode,
  OneMatrixNode,
  TransposeNode,
  ZeroMatrixNode,
  toExpr,
} from './matexpr';
import { isInt, same, sameList } from './util';
import { at, defined, first } from '../../core/guard';
import { Q, ask, registerRefineHandler } from '../../core/refine';
import { FactorizationNode } from './misc';
import { DFTNode } from './funcmatrix';

/** Names of the matrix predicates. */
export type MatrixPredicateName =
  | 'invertible'
  | 'singular'
  | 'orthogonal'
  | 'unitary'
  | 'symmetric'
  | 'diagonal'
  | 'square'
  | 'upper_triangular'
  | 'lower_triangular'
  | 'unit_triangular'
  | 'positive_definite'
  | 'fullrank';

/**
 * A matrix predicate applied to a matrix expression, such as
 * Q.orthogonal(X).
 * @see SymPy `sympy.assumptions.assume.AppliedPredicate`
 * @experimental May change in a minor release.
 * @example
 * ```ts
 * import { MatrixQ, MatrixSymbol } from '@symjs/symjs';
 * String(MatrixQ.orthogonal(MatrixSymbol('A', 3, 3))); // => Q.orthogonal(A)
 * ```
 */
export class MatrixPredicate {
  /**
   * Constructs a `MatrixPredicate`.
   * @param name - The name used to identify the object.
   * @param arg - The expression to operate on.
   */
  constructor(
    /** The identifying name. */
    readonly name: MatrixPredicateName,
    /** The expression to operate on. */
    readonly arg: Expr,
  ) {}
  /**
   * Formats the object as plain text.
   * @returns The printable representation.
   */
  toString(): string {
    return `Q.${this.name}(${str(this.arg)})`;
  }
}

/** One matrix predicate or a conjunction (array) of them. */
export type MatrixAssumption = MatrixPredicate | readonly MatrixPredicate[];

const pred =
  (name: MatrixPredicateName) =>
  (x: MatArg): MatrixPredicate =>
    new MatrixPredicate(name, toExpr(x));

/**
 * The matrix predicates of SymPy's Q (Q.orthogonal(X), Q.symmetric(X), ...).
 * @see SymPy `sympy.assumptions.ask.Q`
 * @experimental May change in a minor release.
 * @example
 * ```ts
 * import { MatrixQ, MatrixSymbol, askMatrix } from '@symjs/symjs';
 * askMatrix(MatrixQ.square(MatrixSymbol('A', 2, 3))); // => False
 * ```
 */
export const MatrixQ = {
  invertible: pred('invertible'),
  singular: pred('singular'),
  orthogonal: pred('orthogonal'),
  unitary: pred('unitary'),
  symmetric: pred('symmetric'),
  diagonal: pred('diagonal'),
  square: pred('square'),
  upper_triangular: pred('upper_triangular'),
  lower_triangular: pred('lower_triangular'),
  unit_triangular: pred('unit_triangular'),
  positive_definite: pred('positive_definite'),
  fullrank: pred('fullrank'),
} as const;

const flatten = (a: MatrixAssumption | undefined): readonly MatrixPredicate[] => (a === undefined ? [] : a instanceof MatrixPredicate ? [a] : a);

/** Predicates implied by an assumed predicate (SymPy's matrix fact rules). */
const IMPLIES: Partial<Record<MatrixPredicateName, MatrixPredicateName[]>> = {
  orthogonal: ['unitary', 'invertible', 'square', 'fullrank'],
  unitary: ['invertible', 'square', 'fullrank'],
  positive_definite: ['invertible', 'square', 'fullrank'],
  invertible: ['square', 'fullrank'],
  symmetric: ['square'],
  diagonal: ['symmetric', 'upper_triangular', 'lower_triangular', 'square'],
  unit_triangular: ['invertible', 'square'],
};

function assumed(name: MatrixPredicateName, m: Expr, assumptions: readonly MatrixPredicate[]): Truth {
  for (const p of assumptions) {
    if (!same(p.arg, m)) continue;
    if (p.name === name || (IMPLIES[p.name] ?? []).includes(name)) return true;
    if ((name === 'singular' && (p.name === 'invertible' || (IMPLIES[p.name] ?? []).includes('invertible'))) || (name === 'invertible' && p.name === 'singular')) return false;
  }
  return 'unknown';
}

const all = (xs: readonly Truth[]): Truth => (xs.every((x) => x === true) ? true : xs.some((x) => x === false) ? false : 'unknown');
const notT = (t: Truth): Truth => (t === 'unknown' ? t : !t);

/**
 * Evaluates a matrix predicate under the supplied assumptions.
 * @param p - The applied matrix predicate to evaluate.
 * @param assumptions - The assumptions to apply.
 * @returns Whether the property holds, or `'unknown'` if undecidable.
 * @see SymPy `sympy.assumptions.ask.ask`
 * @experimental May change in a minor release.
 * @example
 * ```ts
 * import { Identity, MatrixQ, askMatrix } from '@symjs/symjs';
 * askMatrix(MatrixQ.invertible(Identity(3))); // => True
 * ```
 */
export function askMatrix(p: MatrixPredicate, assumptions?: MatrixAssumption): Truth {
  return askPred(p.name, p.arg, flatten(assumptions));
}

function askPred(name: MatrixPredicateName, m: Expr, as: readonly MatrixPredicate[]): Truth {
  if (!(m instanceof MatrixExpr)) return false;
  const a = assumed(name, m, as);
  if (a !== 'unknown') return a;
  if (m instanceof FactorizationNode && m.predicates.includes(name)) return true;
  if (name === 'unitary' && m instanceof DFTNode) return true;
  switch (name) {
    case 'square':
      return m.isSquare;
    case 'singular':
      return notT(askPred('invertible', m, as));
    case 'invertible':
      return askInvertible(m, as);
    case 'fullrank':
      return askPred('invertible', m, as) === true ? true : 'unknown';
    case 'orthogonal':
    case 'unitary': {
      if (m instanceof IdentityNode) return true;
      if (m instanceof ZeroMatrixNode) return false;
      if (name === 'unitary' && askPred('orthogonal', m, as) === true) return true;
      if (m instanceof TransposeNode || m instanceof InverseNode || m instanceof AdjointNode) return askPred(name, m.arg, as);
      if (m instanceof MatMulNode) {
        const [c, ms] = m.asCoeffMatrices();
        if (!same(c, S.One)) return 'unknown';
        return all(ms.map((x) => askPred(name, x, as)));
      }
      if (m instanceof MatPowNode && isInt(m.exp)) return askPred(name, m.base, as);
      return 'unknown';
    }
    case 'symmetric': {
      if (m.isSquare === false) return false;
      if (m instanceof IdentityNode || m instanceof ZeroMatrixNode) return true;
      if (askPred('diagonal', m, as) === true) return true;
      if (m instanceof TransposeNode || m instanceof InverseNode) return askPred(name, m.arg, as);
      if (m instanceof MatAddNode) return all(m.args.map((x) => askPred(name, x, as)));
      if (m instanceof MatMulNode) {
        const [, ms] = m.asCoeffMatrices();
        if (ms.length === 2 && same(at(ms, 1), at(ms, 0).transpose())) return true;
        if (ms.every((x) => askPred(name, x, as) === true) && sameList(ms, [...ms].reverse())) return true;
        return 'unknown';
      }
      if (m instanceof MatPowNode && isInt(m.exp)) return askPred(name, m.base, as);
      return 'unknown';
    }
    case 'diagonal':
      if (m instanceof IdentityNode || m instanceof ZeroMatrixNode) return true;
      if (m instanceof TransposeNode || m instanceof InverseNode) return askPred(name, m.arg, as);
      if (m.name === 'DiagMatrix' || m.name === 'DiagonalMatrix') return true;
      return 'unknown';
    case 'upper_triangular':
    case 'lower_triangular':
      if (m instanceof IdentityNode || m instanceof ZeroMatrixNode) return true;
      if (askPred('diagonal', m, as) === true) return true;
      return 'unknown';
    case 'unit_triangular':
      if (m instanceof IdentityNode) return true;
      return 'unknown';
    case 'positive_definite':
      if (m instanceof IdentityNode) return true;
      return 'unknown';
  }
}

/**
 * Tests matrix invertibility under the supplied assumptions, returning `'unknown'` when they do
 * not determine the answer.
 *
 * @see SymPy `sympy.assumptions.ask.ask`
 */
export function askInvertible(m: Expr, assumptions: readonly MatrixPredicate[] = []): Truth {
  if (!(m instanceof MatrixExpr)) return 'unknown';
  const a = assumed('invertible', m, assumptions);
  if (m instanceof MatMulNode) {
    const [c, ms] = m.asCoeffMatrices();
    if (isZero(c) === true) return false;
    const r = all(ms.map((x) => askInvertible(x, assumptions)));
    return r === 'unknown' ? a : r;
  }
  if (m instanceof InverseNode || m instanceof IdentityNode) return true;
  if (m instanceof MatPowNode) {
    if (isIntegerQ(m.exp) !== true) return a;
    return isNegative(m.exp) === false ? askInvertible(m.base, assumptions) : a;
  }
  if (m instanceof MatAddNode) return a;
  if (m instanceof ZeroMatrixNode) return false;
  if (m instanceof OneMatrixNode) return same(m.rows, S.One) && same(m.cols, S.One);
  if (m instanceof TransposeNode || m instanceof AdjointNode) return askInvertible(m.arg, assumptions);
  // only the full slice is known to be invertible (SymPy also answers for a principal submatrix, which may be singular)
  if (m instanceof MatrixSliceNode) return m.onDiag && same(m.rows, m.parent.rows) ? askInvertible(m.parent, assumptions) : a;
  // MatrixSymbol, explicit matrices and the other matrix expressions: not known to be square means singular
  if (m.isSquare !== true) return false;
  if (a !== 'unknown') return a;
  if (m instanceof ImmutableMatrixNode) {
    const z = isZero(simplify(m.matrix.det()));
    return z === undefined ? 'unknown' : !z;
  }
  if (m.name === 'BlockDiagMatrix') return all(m.args.map((x) => askInvertible(x, assumptions)));
  return 'unknown';
}

// ---------------------------------------------------------------------------
// refine
// ---------------------------------------------------------------------------

/** One node refined with the answers of `asks` (SymPy refine_Transpose, refine_Inverse, refine_MatMul, refine_Determinant). */
function refineNode(e: Expr, asks: (name: MatrixPredicateName, m: Expr) => Truth): Expr {
  if (e instanceof TransposeNode) return asks('symmetric', e) === true ? e.arg : e;
  if (e instanceof InverseNode) {
    if (asks('orthogonal', e) === true) return e.arg.transpose();
    // the inverse of a unitary matrix is its conjugate transpose (SymPy returns the conjugate)
    if (asks('unitary', e) === true) return e.arg.adjoint();
    if (asks('singular', e) === true) throw new RangeError(`Inverse of singular matrix ${str(e.arg)}`);
    return e;
  }
  if (e instanceof MatMulNode) {
    const newargs: Expr[] = [];
    const exprargs: MatrixExpr[] = [];
    for (const a of e.args) {
      if (a instanceof MatrixExpr) exprargs.push(a);
      else newargs.push(a);
    }
    let last: MatrixExpr = first(exprargs);
    for (const arg of exprargs.slice(1)) {
      if (same(arg, last.T) && asks('orthogonal', arg) === true) last = new IdentityNode(arg.rows);
      // X*Adjoint(X) = I for a unitary X (SymPy compares with the conjugate, which is not the inverse)
      else if (same(arg, last.adjoint()) && asks('unitary', arg) === true) last = new IdentityNode(arg.rows);
      else {
        newargs.push(last);
        last = arg;
      }
    }
    newargs.push(last);
    return MatMulNode.create(newargs);
  }
  if (e instanceof DeterminantNode) {
    if (asks('orthogonal', e.arg) === true) return S.One;
    if (asks('singular', e.arg) === true) return S.Zero;
    if (asks('unit_triangular', e.arg) === true) return S.One;
    return e;
  }
  return e;
}

// the general refine applies the same rules with the answers of ask (assumptions given or set by assuming)
registerRefineHandler((e, assumptions) =>
  e instanceof TransposeNode || e instanceof InverseNode || e instanceof MatMulNode || e instanceof DeterminantNode
    ? refineNode(e, (name, m) => ask(defined(Q[name], `Q.${name}`)(m), assumptions))
    : e);

/**
 * Simplifies matrix expressions using the supplied matrix assumptions.
 * @param expr - The expression to transform.
 * @param assumptions - The assumptions to apply.
 * @returns The resulting symbolic expression.
 * @throws RangeError when refining the inverse of a matrix known to be singular.
 * @see SymPy `sympy.assumptions.refine.refine`
 * @remarks For a unitary matrix, its adjoint is its inverse. SymPy 1.14 gives
 * `Adjoint(A.T)` for the inverse and leaves `A*Adjoint(A)` unevaluated.
 * @experimental May change in a minor release.
 * @example
 * ```ts
 * import { Inverse, MatMul, MatrixQ, MatrixSymbol, refineMatrix } from '@symjs/symjs';
 *
 * const A = MatrixSymbol('A', 3, 3);
 * refineMatrix(MatMul(A.T, A), MatrixQ.orthogonal(A)); // => I
 * refineMatrix(Inverse(A), MatrixQ.unitary(A)); // => Adjoint(A)
 * refineMatrix(MatMul(A, A.H), MatrixQ.unitary(A)); // => I
 * ```
 */
export function refineMatrix(expr: MatArg, assumptions?: MatrixAssumption): Expr {
  const as = flatten(assumptions);
  const go = (e: Expr): Expr => {
    if (!e.args.length) return e;
    const args = e.args.map(go);
    const r = sameList(args, e.args) ? e : e instanceof ExtensionExpr ? e.withArgs(args) : rebuild(e, args);
    return refineNode(r, (name, m) => askPred(name, m, as));
  };
  return go(toExpr(expr));
}
