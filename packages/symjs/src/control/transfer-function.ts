// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { isZero } from '../core/assumptions';
import { BoolOp } from '../core/boolalg';
import { DictNode, TupleNode } from '../core/containers';
import { at } from '../core/guard';
import { BoolAtom, type Expr, type ExprLike, ExtensionExpr, Rel, Sym } from '../core/nodes';
import { sympify } from '../core/ops';
import { SetExpr } from '../sets/sets';

/** A scalar transfer function represented by its original numerator and denominator. */
export class TransferFunction extends ExtensionExpr {
  readonly numerator: Expr;
  readonly denominator: Expr;

  constructor(numerator: ExprLike, denominator: ExprLike, readonly variable: Sym) {
    if (!(variable instanceof Sym) || !variable.isCommutative) {
      throw new TypeError('TransferFunction requires a commutative symbol as its variable');
    }
    const num = sympify(numerator);
    const den = sympify(denominator);
    for (const expression of [num, den]) {
      if (!expression.isCommutative || expression instanceof BoolAtom || expression instanceof BoolOp ||
          expression instanceof Rel || expression instanceof SetExpr || expression instanceof TupleNode ||
          expression instanceof DictNode || (expression instanceof ExtensionExpr && !expression.isScalar)) {
        throw new TypeError('TransferFunction requires scalar numerator and denominator expressions');
      }
    }
    if (isZero(den) === true) throw new RangeError('TransferFunction denominator cannot be zero');
    super('TransferFunction', [num, den, variable]);
    this.numerator = num;
    this.denominator = den;
  }

  override get isScalar(): boolean {
    return false;
  }

  withArgs(args: readonly Expr[]): TransferFunction {
    const variable = at(args, 2);
    if (!(variable instanceof Sym)) throw new TypeError('TransferFunction requires a symbol as its variable');
    return new TransferFunction(at(args, 0), at(args, 1), variable);
  }
}
