// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Ported from SymPy's physics/wigner.py, BSD-3-Clause.

import { ExtensionExpr, sympify } from '@symjs/symjs';
import type { Expr, ExprLike } from '@symjs/symjs';

type Wigner3jArgs = [j1: ExprLike, j2: ExprLike, j3: ExprLike, m1: ExprLike, m2: ExprLike, m3: ExprLike];

/** An unevaluated Wigner 3j symbol with three angular momenta and their projections. */
export class Wigner3j extends ExtensionExpr {
  constructor(...args: Wigner3jArgs) {
    const given: readonly unknown[] = args;
    if (given.length !== 6) throw new TypeError('Wigner3j requires six arguments');
    super('Wigner3j', args.map(arg => sympify(arg)));
  }

  override withArgs(args: readonly Expr[]): Wigner3j {
    if (args.length !== 6) throw new TypeError('Wigner3j requires six arguments');
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the length is checked above
    return new Wigner3j(...args as readonly [Expr, Expr, Expr, Expr, Expr, Expr]);
  }
}
