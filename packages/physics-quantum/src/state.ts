// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Ported from SymPy's physics/quantum/state.py, BSD-3-Clause.

import { ExtensionExpr, Tuple, TupleNode, parse, sympify } from '@symjs/symjs';
import type { Expr, ExprLike } from '@symjs/symjs';

type CoordinateValue = ExprLike | string;
type Coordinate = CoordinateValue | readonly [variable: CoordinateValue, lower: CoordinateValue, upper: CoordinateValue];

const toExpr = (value: CoordinateValue): Expr => typeof value === 'string' ? parse(value) : sympify(value);
const isBounded = (value: Coordinate): value is Exclude<Coordinate, CoordinateValue> => Array.isArray(value);
const toCoordinate = (value: Coordinate): Expr =>
  isBounded(value) ? Tuple(...value.map(toExpr)) : toExpr(value);

/** An unevaluated continuous wavefunction with ordered coordinates and optional bounds. */
export class Wavefunction extends ExtensionExpr {
  constructor(expression: CoordinateValue, ...coordinates: Coordinate[]) {
    super('Wavefunction', [toExpr(expression), ...coordinates.map(toCoordinate)]);
  }

  get expr(): Expr {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- the constructor puts the expression first
    return this.args[0]!;
  }

  get variables(): readonly Expr[] {
    return this.args.slice(1).map(coordinate => coordinate instanceof TupleNode ? coordinate.at(0) : coordinate);
  }

  protected override computeCommutative(): boolean {
    return false;
  }

  override withArgs(args: readonly Expr[]): Wavefunction {
    const [expression, ...coordinates] = args;
    if (expression === undefined) throw new TypeError('Wavefunction requires an expression');
    return new Wavefunction(expression, ...coordinates);
  }
}
