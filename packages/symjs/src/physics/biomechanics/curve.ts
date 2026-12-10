// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Ported from SymPy's physics/biomechanics/curve.py, BSD-3-Clause.

import { ExtensionExpr } from '../../core/nodes';
import type { Expr, ExprLike } from '../../core/nodes';
import { exp, sqrt, sympify } from '../../core/ops';
import { log, sinh } from '../../functions/elementary/elementary';

type TwoCoefficients = [input: ExprLike, c0: ExprLike, c1: ExprLike];
type FourCoefficients = [...TwoCoefficients, c2: ExprLike, c3: ExprLike];
type TwelveCoefficients = [
  ...FourCoefficients, c4: ExprLike, c5: ExprLike, c6: ExprLike, c7: ExprLike,
  c8: ExprLike, c9: ExprLike, c10: ExprLike, c11: ExprLike,
];
type SymbolicArgs<A extends readonly ExprLike[]> = { readonly [K in keyof A]: Expr };

/** An unevaluated musculotendon characteristic curve. */
export abstract class CharacteristicCurveFunction<A extends readonly ExprLike[]> extends ExtensionExpr {
  protected constructor(name: string, args: A, arity: A['length']) {
    if (args.length !== arity) throw new TypeError(`${name} requires ${arity} arguments`);
    super(name, args.map(sympify));
  }

  override get args(): SymbolicArgs<A> {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the constructor sympifies every argument without changing the tuple's length
    return super.args as SymbolicArgs<A>;
  }

  override withArgs(args: readonly Expr[]): this {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each concrete curve takes its symbolic arguments in constructor order
    const Curve = this.constructor as new (...args: Expr[]) => this;
    return new Curve(...args);
  }

  abstract override doitSelf(): Expr;
}

/** Normalized tendon force as a function of normalized tendon length. */
export class TendonForceLengthDeGroote2016 extends CharacteristicCurveFunction<FourCoefficients> {
  constructor(...args: FourCoefficients) {
    super('TendonForceLengthDeGroote2016', args, 5);
  }

  override doitSelf(): Expr {
    const [length, c0, c1, c2, c3] = this.args;
    return c0.mul(exp(c3.mul(length.sub(c1)))).sub(c2);
  }
}

/** Normalized tendon length as a function of normalized tendon force. */
export class TendonForceLengthInverseDeGroote2016 extends CharacteristicCurveFunction<FourCoefficients> {
  constructor(...args: FourCoefficients) {
    super('TendonForceLengthInverseDeGroote2016', args, 5);
  }

  override doitSelf(): Expr {
    const [force, c0, c1, c2, c3] = this.args;
    return log(force.add(c2).div(c0)).div(c3).add(c1);
  }
}

/** Passive fiber force as a function of normalized fiber length. */
export class FiberForceLengthPassiveDeGroote2016 extends CharacteristicCurveFunction<TwoCoefficients> {
  constructor(...args: TwoCoefficients) {
    super('FiberForceLengthPassiveDeGroote2016', args, 3);
  }

  override doitSelf(): Expr {
    const [length, c0, c1] = this.args;
    return exp(c1.mul(length.sub(1)).div(c0)).sub(1).div(exp(c1).sub(1));
  }
}

/** Normalized fiber length as a function of passive fiber force. */
export class FiberForceLengthPassiveInverseDeGroote2016 extends CharacteristicCurveFunction<TwoCoefficients> {
  constructor(...args: TwoCoefficients) {
    super('FiberForceLengthPassiveInverseDeGroote2016', args, 3);
  }

  override doitSelf(): Expr {
    const [force, c0, c1] = this.args;
    return c0.mul(log(force.mul(exp(c1).sub(1)).add(1))).div(c1).add(1);
  }
}

/** Active fiber force as a function of normalized fiber length. */
export class FiberForceLengthActiveDeGroote2016 extends CharacteristicCurveFunction<TwelveCoefficients> {
  constructor(...args: TwelveCoefficients) {
    super('FiberForceLengthActiveDeGroote2016', args, 13);
  }

  override doitSelf(): Expr {
    const [length, c0, c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11] = this.args;
    const term = (scale: Expr, center: Expr, width: Expr, slope: Expr): Expr => {
      const distance = length.sub(center).div(width.add(slope.mul(length)));
      return scale.mul(exp(distance.pow(2).div(-2)));
    };
    return term(c0, c1, c2, c3).add(term(c4, c5, c6, c7)).add(term(c8, c9, c10, c11));
  }
}

/** Fiber force as a function of normalized fiber velocity. */
export class FiberForceVelocityDeGroote2016 extends CharacteristicCurveFunction<FourCoefficients> {
  constructor(...args: FourCoefficients) {
    super('FiberForceVelocityDeGroote2016', args, 5);
  }

  override doitSelf(): Expr {
    const [velocity, c0, c1, c2, c3] = this.args;
    const scaledVelocity = c1.mul(velocity).add(c2);
    return c0.mul(log(scaledVelocity.add(sqrt(scaledVelocity.pow(2).add(1))))).add(c3);
  }
}

/** Normalized fiber velocity as a function of fiber force. */
export class FiberForceVelocityInverseDeGroote2016 extends CharacteristicCurveFunction<FourCoefficients> {
  constructor(...args: FourCoefficients) {
    super('FiberForceVelocityInverseDeGroote2016', args, 5);
  }

  override doitSelf(): Expr {
    const [force, c0, c1, c2, c3] = this.args;
    return sinh(force.sub(c3).div(c0)).sub(c2).div(c1);
  }
}
