// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/core/errors.ts.
// Error classes, which follow the SymPy hierarchy (sympy.matrices.exceptions).

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';

describe('matrix error classes (SymPy sympy.matrices.exceptions)', () => {
  it('follows the SymPy hierarchy', () => {
    // SymPy: NonSquareMatrixError(ShapeError), ShapeError(ValueError, MatrixError), NonPositiveDefiniteMatrixError(ValueError, MatrixError)
    const e = new sj.NonSquareMatrixError();
    expect(e).toBeInstanceOf(sj.ShapeError);
    expect(e).toBeInstanceOf(sj.MatrixError);
    expect(new sj.ShapeError()).toBeInstanceOf(sj.MatrixError);
    expect(new sj.ShapeError().message).toBe('Matrices are not aligned');
    const p = new sj.NonPositiveDefiniteMatrixError();
    expect(p).toBeInstanceOf(sj.MatrixError);
    expect(p.message).toBe('Matrix must be positive-definite');
    expect(p.name).toBe('NonPositiveDefiniteMatrixError');
    expect(new sj.NonInvertibleMatrixError()).toBeInstanceOf(sj.MatrixError);
  });
});

it('retains the SymPy exception name and diagnostic on specialized errors', () => {
  for (const ErrorClass of [sj.InconsistentAssumptions, sj.ArgumentIndexError, sj.IndexException, sj.BadArgumentsError, sj.SolveFailed, sj.NotInvertible, sj.NonlinearError]) {
    const error = new ErrorClass('diagnostic');
    expect(error.name).toBe(ErrorClass.name);
    expect(error.message).toBe('diagnostic');
  }
  expect(new sj.NonlinearError('nonlinear')).toBeInstanceOf(RangeError);
  expect(new sj.EvalfValueError('pole').name).toBe('ValueError');
  expect(new sj.ReorderError('A*B', 'noncommutative').message).toBe('A*B could not be reordered: noncommutative.');
});

describe('the syntax error of a text that is not an expression', () => {
  it('is a SyntaxError and a SympifyError', async () => {
    const { ExpressionSyntaxError, SympifyError } = await import('../../src/core/errors');
    const error = new ExpressionSyntaxError('bad');
    expect(error).toBeInstanceOf(SyntaxError);
    expect(error instanceof SympifyError).toBe(true);
    expect(error.name).toBe('SyntaxError');
    expect(new SympifyError('x') instanceof SympifyError).toBe(true);
    expect(new TypeError('x') instanceof SympifyError).toBe(false);
    class Narrow extends SympifyError {}
    expect(error instanceof Narrow).toBe(false);
    expect(new Narrow('x') instanceof Narrow).toBe(true);
  });
});
