// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Assumptions for the linear real arithmetic solver (SymPy
 * sympy.assumptions.lra_satask): the predicates that the old assumptions of
 * the expressions give, and satisfiability queries in linear real arithmetic.
 *
 * Ported from SymPy 1.14 (BSD 3-Clause, see LICENSE).
 */

import { Add, Fn, Mul, Pow, Rational, Rel, S, Sym, Expr, type ExprLike } from '../core/nodes';
import { and, not } from '../core/boolalg';
import type { Truth } from '../core/truth';
import { mul, splitCoeff, sub, sympify } from '../core/ops';
import { numCmp, numMul, numPowInt } from '../core/num';
import { freeSymbols, mapBottomUp } from '../core/traverse';
import { isIntegerQ, isNegative, isPositive, isReal, isZero } from '../core/assumptions';
import type { Assumption } from '../core/refine';
import { type AppliedPredicate, globalAssumptions, registerPropositionHandler, Q } from '../core/refine';
import { at } from '../core/guard';
import { rel } from '../core/logic';
import { UnhandledInput, linearSatisfiable } from '../logic/algorithms/lratheory';

/**
 * The predicate (Q.zero, Q.positive,
 * Q.negative, Q.nonzero, Q.nonpositive or Q.nonnegative) that the old
 * assumptions of each non-constant expression give. Throws UnhandledInput
 * for an expression that is not known to be real, is an integer (other
 * than zero), cannot be an integer or is irrational.
 *
 * @param allExprs - Expressions whose intrinsic assumptions supply facts.
 * @returns The sign predicates implied by the nonconstant expressions.
 * @throws UnhandledInput when a nonconstant expression lacks the real-domain assumptions required by the solver.
 * @see SymPy `sympy.assumptions.lra_satask.extract_pred_from_old_assum`
 * @example
 * ```ts
 * import { ex, extractPredFromOldAssum, symbols } from '@symjs/symjs';
 *
 * const [x, y] = symbols('x y', { positive: true });
 * extractPredFromOldAssum([x, y, ex`2`]); // => [Q.positive(x), Q.positive(y)]
 * ```
 */
export function extractPredFromOldAssum(allExprs: Iterable<ExprLike>): AppliedPredicate[] {
  const ret: AppliedPredicate[] = [];
  for (const e of allExprs) {
    const expr = sympify(e);
    if (freeSymbols(expr).size === 0) continue;
    // SymPy also rejects a real product of a non-real factor (I times an imaginary variable) and an
    // irrational expression; the old assumptions of symjs report neither (such a product is not known to be
    // real, and an expression known to be irrational is not known to be real), so the checks are not repeated
    if (isReal(expr) !== true) throw new UnhandledInput(`LRASolver: ${String(expr)} must be real`);
    const integer = isIntegerQ(expr);
    if (integer === true && isZero(expr) !== true) throw new UnhandledInput(`LRASolver: ${String(expr)} is an integer`);
    if (integer === false) throw new UnhandledInput(`LRASolver: ${String(expr)} can't be an integer`);
    // expr is real: nonzero, nonpositive and nonnegative are the negations of zero, positive and negative
    const [zero, positive, negative] = [isZero(expr), isPositive(expr), isNegative(expr)];
    if (zero === true) ret.push(Q.zero(expr));
    else if (positive === true) ret.push(Q.positive(expr));
    else if (negative === true) ret.push(Q.negative(expr));
    else if (zero === false) ret.push(Q.nonzero(expr));
    else if (positive === false) ret.push(Q.nonpositive(expr));
    else if (negative === false) ret.push(Q.nonnegative(expr));
  }
  return ret;
}


/**
 * Decide a proposition by checking both polarities against the real theory.
 *
 * @param proposition - Proposition whose truth is to be decided.
 * @param assumptions - Facts assumed to hold.
 * @returns Whether the predicate holds, or `'unknown'` when undecided.
 * @throws RangeError when the assumptions are inconsistent.
 * @throws UnhandledInput when the expression falls outside linear real arithmetic.
 * @see SymPy `sympy.assumptions.lra_satask.lra_satask`
 */
export function lraSatask(proposition: ExprLike | boolean, assumptions: Assumption = true): Truth {
  const prop = typeof proposition === 'boolean' ? (proposition ? S.true : S.false) : sympify(proposition);
  const assumed = typeof assumptions === 'boolean' ? (assumptions ? S.true : S.false) : assumptions instanceof Expr ? assumptions : and(...assumptions);
  return decideLinear(prop, and(assumed, ...globalAssumptions));
}

function decideLinear(prop: Expr, context: Expr): Truth {
  const symbols = new Set([...freeSymbols(prop), ...freeSymbols(context)]);
  const old = extractPredFromOldAssum(symbols);
  const base = and(context, ...old);
  if (!linearSatisfiable(base)) throw new RangeError('inconsistent assumptions');
  const yes = linearSatisfiable(and(base, prop));
  const no = linearSatisfiable(and(base, not(prop)));
  return !yes ? false : !no ? true : 'unknown';
}

/** For real u, |u| < b is the intersection of two half-lines (also with closed endpoints). */
function absoluteBounds(e: Expr): Expr {
  if (!(e instanceof Rel)) return e;
  const upper = e.op === 'Lt' || e.op === 'Le';
  const value = upper ? e.lhs : e.rhs;
  if (!(value instanceof Fn && value.name === 'abs') || e.op === 'Eq' || e.op === 'Ne') return e;
  const u = at(value.args, 0), bound = upper ? e.rhs : e.lhs;
  if (isReal(u) !== true || isReal(bound) !== true) return e;
  const op = e.op === 'Lt' || e.op === 'Gt' ? 'Lt' : 'Le';
  return and(rel(op, u, bound), rel(op, u.neg(), bound));
}

/** Reduce a scaled comparison of powers to the bases when linear facts prove strict monotonicity. */
function monotonePowers(p: Rel, context: Expr): Expr {
  const factors = (v: Expr) => v instanceof Mul ? v.args : [v];
  const lhs = [...factors(p.lhs)], rhs = [...factors(p.rhs)];
  const common: Expr[] = [];
  for (const factor of factors(p.lhs)) {
    const index = rhs.findIndex(f => f.equals(factor));
    if (index >= 0) {
      common.push(factor);
      lhs.splice(lhs.indexOf(factor), 1);
      rhs.splice(index, 1);
    }
  }
  const a = mul(...lhs), b = mul(...rhs);
  if (!(a instanceof Pow && b instanceof Pow) || !a.exp.equals(b.exp)) return p;
  // Prove both bases positive so the same reduction also decides false propositions.
  for (const v of [...common, a.exp, a.base, b.base]) {
    if (decideLinear(new Rel('Gt', v, S.Zero), context) !== true) return p;
  }
  return new Rel(p.op, a.base, b.base);
}

/** Sign of a*x^d + b*x + c on the real line, for even d. Its unique extremum
 * is at d*a*x^(d-1) = -b. Compare its value to zero using rational arithmetic. */
function trinomialSign(p: Rel): Truth {
  const residual = sub(p.lhs, p.rhs);
  if (!(residual instanceof Add) || residual.args.length !== 3) return 'unknown';
  const terms = residual.args.map(splitCoeff);
  const high = terms.find((t): t is [Rational, Pow] => t[1] instanceof Pow && t[0] instanceof Rational);
  if (!high) return 'unknown';
  const { base, exp: d } = high[1];
  if (!(base instanceof Sym) || isReal(base) !== true || !(d instanceof Rational) ||
      !d.isInteger || d.p < 2n || d.p % 2n !== 0n || d.p > 128n) return 'unknown';
  const b = terms.find(([, t]) => t.equals(base))?.[0];
  const c = residual.args.find(t => t instanceof Rational);
  if (!(b instanceof Rational) || !c || high[0].isPositive !== c.isPositive) return 'unknown';
  // Cancellation between the two sides must not remove any domain restrictions.
  const supported = [p.lhs, p.rhs].flatMap(side => side instanceof Add ? side.args : [side]).every(term => {
    const [scale, monomial] = splitCoeff(term);
    return scale instanceof Rational && (monomial.equals(1) || monomial.equals(base) || monomial.equals(high[1]));
  });
  if (!supported) return 'unknown';
  const a = high[0];
  // After orienting the leading coefficient positively, the minimum is
  // positive iff d^d |a| |c|^(d-1) > (d-1)^(d-1) b^d.
  const k = d.p - 1n;
  const constant = numMul(numPowInt(d, d.p), numMul(a, numPowInt(c, k)));
  const linear = numMul(numPowInt(Rational.of(k), k), numPowInt(b, d.p));
  if (numCmp(constant, linear) <= 0) return 'unknown';
  return rel(p.op, a, 0) === S.true;
}

registerPropositionHandler((proposition, assumptions) => {
  try {
    const context = mapBottomUp(assumptions, absoluteBounds);
    const p = mapBottomUp(proposition, absoluteBounds);
    return decideLinear(p instanceof Rel ? monotonePowers(p, context) : p, context);
  } catch (error) {
    if (error instanceof UnhandledInput) return proposition instanceof Rel ? trinomialSign(proposition) : 'unknown';
    throw error;
  }
});
