// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Evaluation of unevaluated objects (SymPy doit): integrals, limits,
 * sums/products and derivatives, innermost first.
 */

import type { Expr, ExprLike } from '../core/nodes';
import { Add, Derivative, ExtensionExpr, Fn, Integral, Limit, Mul, Piecewise, Pow, Rational, S, Sym, impl } from '../core/nodes';
import { at, cast } from '../core/guard';
import { add, mul, pow, sympify } from '../core/ops';
import { isZero } from '../core/assumptions';
import { fn } from '../functions/elementary/elementary';
import { rebuild, some, xreplace } from '../core/traverse';
import { Concrete, doitConcrete, eulerMaclaurin, sumIsConvergent } from '../concrete/summations';
import { integrate } from '../integrals/integrate';
import { limit } from '../series/limits';
import './diff';
import { Matrix } from '../matrices/matrix';

/**
 * The antiderivative F of an integral with only an upper limit, (x, b), at b
 * (SymPy Integral.doit with eval_factored): an indefinite Integral(g, x) left
 * in F becomes Integral(g, (x, b)) instead of having b put into its
 * integration variable.
 */
export function antiderivativeAt(F: Expr, v: Sym, b: Expr): Expr {
  const isIndefinite = (g: Expr): g is Integral => g instanceof Integral && g.args.length === 2 && g.variable.key === v.key;
  const factorAt = (g: Expr): Expr => (isIndefinite(g) ? new Integral([g.integrand, v, b]) : xreplace(g, [[v, b]]));
  const termAt = (t: Expr): Expr => (t instanceof Mul ? mul(...t.args.map(factorAt)) : factorAt(t));
  return F instanceof Add ? add(...F.args.map(termAt)) : termAt(F);
}

/**
 * Evaluate all unevaluated Integral, Limit, Sum, Product and Derivative objects.
 * A matrix is evaluated entry by entry (SymPy MatrixBase.doit).
 *
 * @param ex - The expression to transform.
 * @param options - Control whether integrals are evaluated and whether to use manual integration.
 * @returns The evaluated expression, with unresolved operations held symbolically.
 * @see SymPy `sympy.core.basic.Basic.doit`
 * @example
 * ```ts
 * import { doit, ex } from '@symjs/symjs';
 *
 * doit(ex`2*exp(1/2)`); // => 2*exp(1/2)
 * ```
 */
export function doit(ex: Matrix, options?: { manual?: boolean; integrals?: boolean }): Matrix;
export function doit(ex: ExprLike, options?: { manual?: boolean; integrals?: boolean }): Expr;
export function doit(ex: ExprLike | Matrix, options: { manual?: boolean; integrals?: boolean } = {}): Expr | Matrix {
  if (ex instanceof Matrix) return ex.map((e) => doit(e, options));
  const go = (x: Expr): Expr => {
    const y = x.args.length && !(x instanceof ExtensionExpr && !x.doitDeep) ? rebuild(x, x.args.map(go)) : x;
    if (y instanceof Integral) {
      if (options.integrals === false) return y;
      const [, , a, b] = y.args;
      const f = y.integrand;
      const v = cast(y.variable, Sym, 'integration variable');
      if (a && !b) return antiderivativeAt(integrate(f, v, options), v, a);
      return a && b ? integrate(f, v, [a, b], options) : integrate(f, v, options);
    }
    if (y instanceof Limit) return limit(at(y.args, 0), cast(y.args[1], Sym, 'limit variable'), at(y.args, 2), y.dir);
    if (y instanceof Concrete) {
      // SymPy Sum.doit: the terms of the result are evaluated (derivatives of a substituted order)
      const result = doitConcrete(y);
      return result.key !== y.key && !(result instanceof Piecewise) && some(result, (t) => t instanceof Derivative) ? go(result) : result;
    }
    if (y instanceof ExtensionExpr) return y.doitSelf() ?? y;
    // SymPy sign.doit: the sign of a nonzero argument is the argument over its absolute value
    if (y instanceof Fn && y.name === 'sign' && isZero(at(y.args, 0)) === false) {
      const argument = at(y.args, 0);
      return mul(argument, pow(fn('abs', [argument]), -1));
    }
    if (y instanceof Derivative) {
      // SymPy Derivative.doit: a result that still has derivatives is evaluated again
      // (Derivative(Abs(f(x)), f(x)) is sign(f(x))*Derivative(f(x), f(x)), then sign(f(x)))
      const result = y.doit();
      return result.key !== y.key && some(result, (t) => t instanceof Derivative) ? go(result) : result;
    }
    return y;
  };
  return go(sympify(ex));
}

/** The most terms of a sum or product that evalf adds up one by one. */
const EVALF_TERMS = 1000n;

/** A sum or product with finite integer limits evaluated to a number (SymPy Sum.evalf), or undefined. */
export function evalConcreteValue(c: Concrete, prec?: number): Expr | undefined {
  const finite = c.limits.every(([, a, b]) => a instanceof Rational && b instanceof Rational && a.isInteger && b.isInteger && b.p - a.p < EVALF_TERMS);
  if (!finite) {
    // Keep large harmonic endpoints unevaluated so evalf can use the numerical
    // harmonic implementation without building enormous exact rationals.
    if (prec !== undefined && c.kind2 === 'Sum' && c.limits.length === 1 && c.function instanceof Pow) {
      const [k, a, b] = at(c.limits, 0);
      if (c.function.base.equals(k) && c.function.exp.equals(Rational.of(-1)) &&
          a instanceof Rational && a.isInteger && a.isPositive && b instanceof Rational && b.isInteger) {
        return add(fn('harmonic', [b], { evaluate: false }), mul(-1, fn('harmonic', [add(a, -1)], { evaluate: false })));
      }
    }
    const infiniteSum = c.kind2 === 'Sum' && c.limits.length === 1 && c.limits.some(([, a, b]) => a === S.NegativeInfinity || b === S.Infinity);
    if (!infiniteSum || c.freeSymbols().size) return undefined;
    if (sumIsConvergent(c) === false) throw new RangeError('the sum diverges');
  }
  const v = doitConcrete(c);
  if (v instanceof Concrete && !finite && prec !== undefined) return eulerMaclaurinValue(c, prec);
  return v instanceof Concrete || v.freeSymbols().size ? undefined : v;
}

/**
 * An infinite sum without a closed form by Euler-Maclaurin summation to the precision `prec` in bits
 * (the general branch of SymPy evalf_sum), or undefined.
 */
function eulerMaclaurinValue(c: Concrete, prec: number): Expr | undefined {
  const [, a, b] = at(c.limits, 0);
  if (b !== S.Infinity || !(a instanceof Rational) || !a.isInteger) return undefined;
  const eps = 2 ** -prec;
  let value: Expr | undefined;
  for (let i = 1; i < 5; i++) {
    const terms = 2 ** i * prec;
    const [s, error] = eulerMaclaurin(c, terms, terms, eps);
    const size = error.toComplex().re;
    if (Number.isNaN(size)) return undefined;
    value = s;
    if (size <= eps) break;
  }
  return value;
}

impl.evalConcrete = (c, prec) => evalConcreteValue(cast(c, Concrete), prec);
impl.doit = doit;
