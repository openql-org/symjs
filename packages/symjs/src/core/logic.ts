// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Relations, boolean constants and Piecewise.
 */

import { Special } from './nodes';
import type { ExprLike, RelOp } from './nodes';
import { Expr } from './nodes';
import { Add, BoolAtom, ExtensionExpr, Float, Fn, Mul, Piecewise, Pow, Rational, Rel, S, Sym, impl, isNum, registerHeadResolver } from './nodes';
import { numCmp } from './num';
import { mag } from '../numeric/mpf';
import { add, couldExtractMinusSign, knownNonreal, mul, sympify } from './ops';
import { BoolOp, and, or } from './boolalg';
import { compareKeys, sortKey } from '../printing/sortkey';
import { at } from './guard';
import { isIntegerQ, isKnownExtendedReal, isNegative, isNonNegative, isNonZero, isPositive, isReal, isZero } from './assumptions';

const isBoolean = (e: Expr): boolean => e instanceof Rel || e instanceof BoolAtom || e instanceof BoolOp;
const isSpecial = (name: string) => (x: Expr): boolean => x instanceof Special && x.name === name;

/** A real value that is finite: a real polynomial in real symbols (a real symbol is finite in SymPy; 1/x may be infinite). */
function isFiniteReal(e: Expr): boolean {
  const finite = (x: Expr): boolean =>
    !(x instanceof Special) && !(x instanceof Pow && !(x.exp instanceof Rational && x.exp.isInteger && !x.exp.isNegative)) && x.args.every(finite);
  return finite(e) && isReal(e) === true;
}

function rounds(value: Expr, name: 'floor' | 'ceiling', original: Expr, strict: boolean): boolean {
  if (!(value instanceof Fn) || value.name !== name || value.args[0]?.key !== original.key) return false;
  const real = isReal(original);
  return real === true || strict && real !== false;
}

/** Create a relation, evaluating it to True/False when the difference is a number. */
/** Lower bound on factorial(n) when n is a nonnegative integer. */
export function factorialLowerBound(e: Expr): Rational | undefined {
  if (!(e instanceof Fn) || e.name !== 'factorial') return undefined;
  const n = at(e.args, 0);
  if (isIntegerQ(n) !== true || isNonNegative(n) !== true) return undefined;
  return isNonNegative(add(n, -2)) === true ? Rational.of(2) : S.One;
}

export function rel(op: RelOp, a: ExprLike, b: ExprLike): Expr {
  const left: unknown = a, right: unknown = b;
  if (left === null || right === null) throw new TypeError('Cannot compare null');
  const lhs = sympify(a);
  const rhs = sympify(b);
  const equality = op === 'Eq' || op === 'Ne';
  const lhsTuple = lhs instanceof ExtensionExpr && lhs.name === 'Tuple';
  const rhsTuple = rhs instanceof ExtensionExpr && rhs.name === 'Tuple';
  if (lhsTuple && rhsTuple) {
    let undecided = false;
    for (let i = 0; i < Math.min(lhs.args.length, rhs.args.length); i++) {
      const left = at(lhs.args, i), right = at(rhs.args, i);
      const equal = rel('Eq', left, right);
      if (equal === S.true) continue;
      if (!equality) return equal === S.false ? rel(op, left, right) : new Rel(op, lhs, rhs);
      if (equal === S.false) return op === 'Eq' ? S.false : S.true;
      undecided = true;
    }
    if (equality) {
      if (lhs.args.length !== rhs.args.length) return op === 'Eq' ? S.false : S.true;
      return undecided ? new Rel(op, lhs, rhs) : op === 'Eq' ? S.true : S.false;
    }
    return rel(op, lhs.args.length, rhs.args.length);
  }
  if (equality && (lhsTuple && rhs.isNumber || rhsTuple && lhs.isNumber)) return op === 'Eq' ? S.false : S.true;
  const bounds = impl.accumBounds;
  if (!equality && bounds !== undefined && (bounds.is(lhs) || bounds.is(rhs))) {
    if ([lhs, rhs].some((e) => !isKnownExtendedReal(e))) throw new TypeError('AccumBounds comparisons require extended real operands');
    const [a, b] = bounds.is(lhs) ? bounds.bounds(lhs) : [lhs, lhs];
    const [c, d] = bounds.is(rhs) ? bounds.bounds(rhs) : [rhs, rhs];
    const lower = op === 'Lt' || op === 'Le';
    if (rel(op, lower ? b : a, lower ? c : d) === S.true) return S.true;
    if (rel(op, lower ? a : b, lower ? d : c) === S.false) return S.false;
    return new Rel(op, lhs, rhs);
  }
  // nan is not equal to anything (SymPy Eq(nan, nan) is False) and cannot be ordered
  if ([lhs, rhs].some(isSpecial('nan'))) {
    if (!equality) throw new TypeError('Invalid NaN comparison');
    return op === 'Eq' ? S.false : S.true;
  }
  if (!equality) {
    for (const operand of [lhs, rhs]) {
      if (isBoolean(operand)) throw new TypeError('Can only compare inequalities with expressions');
      if (isSpecial('zoo')(operand) || knownNonreal(operand)) {
        throw new TypeError(`Invalid comparison of non-real ${String(operand)}`);
      }
    }
    const [below, above] = op === 'Lt' || op === 'Le' ? [lhs, rhs] : [rhs, lhs];
    const strict = op === 'Lt' || op === 'Gt';
    // A strict comparison cannot place a value below its own floor or above
    // its own ceiling anywhere that the comparison is defined.
    if (strict && (rounds(above, 'floor', below, true) || rounds(below, 'ceiling', above, true))) return S.false;
    if (!strict && (rounds(below, 'floor', above, false) || rounds(above, 'ceiling', below, false))) return S.true;
  }
  if (equality && lhs instanceof BoolAtom && rhs instanceof BoolAtom) return (lhs.value === rhs.value) === (op === 'Eq') ? S.true : S.false;
  if (equality) {
    const symbol = lhs instanceof Sym ? lhs : rhs;
    const number = lhs instanceof Float ? lhs : rhs;
    if (symbol instanceof Sym && number instanceof Float) {
      const integer = number.isZero || number.mpf.exp >= 0n;
      if (symbol.assumptions0.get('rational') === false || symbol.assumptions.integer === false && integer) return op === 'Eq' ? S.false : S.true;
      if (symbol.assumptions.integer === true && integer) return new Rel(op, lhs, rhs);
    }
  }
  const decided = impl.relational?.(op, lhs, rhs);
  if (decided !== undefined) return decided;
  const byCmp = (c: number): Expr => ({ Eq: c === 0, Ne: c !== 0, Lt: c < 0, Le: c <= 0, Gt: c > 0, Ge: c >= 0 }[op] ? S.true : S.false);
  // a real (finite) value against oo or -oo (SymPy: a real symbol is finite)
  for (const [inf, other, sgn] of [[rhs, lhs, -1], [lhs, rhs, 1]] as const) {
    if (inf instanceof Special && (inf.name === 'oo' || inf.name === '-oo') && isFiniteReal(other)) {
      // the sign of lhs - rhs
      return byCmp((inf.name === 'oo' ? 1 : -1) * sgn);
    }
  }
  if (!equality && isNum(lhs) && isNum(rhs)) return byCmp(numCmp(lhs, rhs));
  if (!equality && (lhs instanceof Rational || rhs instanceof Rational)) {
    const reverse = lhs instanceof Rational;
    const numeric = reverse ? lhs : rhs;
    const bound = factorialLowerBound(reverse ? rhs : lhs);
    if (numeric instanceof Rational && bound !== undefined) {
      const compared = numCmp(bound, numeric);
      const test = reverse ? REVERSED[op] : op;
      if (compared > 0 || compared === 0 && (test === 'Ge' || test === 'Lt')) return test === 'Gt' || test === 'Ge' ? S.true : S.false;
    }
  }
  // equal sides (such as oo and oo, whose difference is nan)
  if (lhs.key === rhs.key) {
    if (equality || (lhs instanceof Sym ? lhs.assumptions0.get('extended_real') === true : isReal(lhs) === true)) return byCmp(0);
    return new Rel(op, lhs, rhs);
  }
  // SymPy compares bounded integer indices through the extrema of their ranges.
  if (!equality) {
    const interval = (e: Expr): readonly [Expr, Expr] => e instanceof Sym && 'lower' in e && 'upper' in e && e.lower instanceof Expr && e.upper instanceof Expr ? [e.lower, e.upper] : [e, e];
    const [lo, hi] = interval(lhs), [rlo, rhi] = interval(rhs);
    if (lo !== lhs || rlo !== rhs) {
      const lower = op === 'Lt' || op === 'Le';
      if (rel(op, lower ? hi : lo, lower ? rlo : rhi) === S.true) return S.true;
      if (rel(op, lower ? lo : hi, lower ? rhi : rlo) === S.false) return S.false;
    }
  }
  // only Booleans can equal Booleans (SymPy is_eq; a symbol may stand for either)
  if (equality && !(lhs instanceof Sym || rhs instanceof Sym) && isBoolean(lhs) !== isBoolean(rhs)) return op === 'Eq' ? S.false : S.true;
  // a relation is not a number: Eq(Eq(F, G), C1) of the exact ODE solution stays unevaluated (SymPy)
  if (equality && (isBoolean(lhs) || isBoolean(rhs))) return new Rel(op, lhs, rhs);
  if (equality) {
    const infinite = infiniteEquality(lhs, rhs);
    if (infinite !== 'skip') return infinite === undefined ? new Rel(op, lhs, rhs) : (op === 'Eq') === infinite ? S.true : S.false;
  } else {
    // SymPy is_ge: an infinite positive left side or an infinite negative right side
    const [ge, gl, gr] = op === 'Ge' || op === 'Lt' ? [op === 'Ge', lhs, rhs] : [op === 'Le', rhs, lhs];
    const v = infiniteGe(gl, gr);
    if (v !== undefined) return v === ge ? S.true : S.false;
  }
  const d = add(lhs, mul(-1, rhs));
  if (d instanceof Rational) return byCmp(numCmp(d, S.Zero));
  if (d instanceof Float) return byCmp(numCmp(d, S.Zero));
  // numeric expressions that are clearly different
  if (equality && d.freeSymbols().size === 0) {
    try {
      const v = d.toComplex();
      if ((v.im === 0 || !hasUnevaluatedComplexPower(d)) && Math.hypot(v.re, v.im) > 1e-9) return op === 'Eq' ? S.false : S.true;
    } catch {
      // not numerically evaluable
    }
    if (lhs.isNumber && rhs.isNumber) {
      for (const [real, other] of [[lhs, rhs], [rhs, lhs]] as const) {
        if (isReal(real) !== true || isReal(other) === true || hasUnevaluatedComplexPower(other)) continue;
        try {
          if (Math.abs(other.toComplex().im) > 1e-9) return op === 'Eq' ? S.false : S.true;
        } catch { /* The complex part is unknown. */ }
      }
    }
  }
  // SymPy is_eq: a difference whose is_zero is known decides the equality (Eq(a, 0) is False for a positive a)
  if (equality) {
    const z = isZero(d) ?? (isNonZero(d) === true ? false : undefined) ?? (hasAssumedSymbol(d) || d.freeSymbols().size === 0 ? factOf(d, 'zero') : undefined);
    if (z === true || (z === false && d.isCommutative)) return (op === 'Eq') === z ? S.true : S.false;
    if (ratioEquality(d) === false) return op === 'Eq' ? S.false : S.true;
    const sign = comparable(lhs) && comparable(rhs) ? numericSign(d) : undefined;
    if (sign !== undefined) return byCmp(sign);
  }
  if (!equality) {
    const decided = orderTruth(op, d);
    if (decided !== undefined) return decided ? S.true : S.false;
    if ((lhs instanceof Float || rhs instanceof Float) && d.isComparable) {
      const numeric = impl.evalf(d, 15);
      if (isNum(numeric) && !numeric.isZero) return byCmp(numCmp(numeric, S.Zero));
    }
    if (d instanceof Add && isRadicalExpression(d) && impl.equalsZero?.(d)) return byCmp(0);
    // (a difference that only evaluates to zero leaves the order undecided)
    const sign = comparable(lhs) && comparable(rhs) ? numericSign(d) : undefined;
    if (sign !== undefined && sign !== 0) return byCmp(sign);
  }
  return new Rel(op, lhs, rhs);
}

const fuzzyXor = (vs: readonly (boolean | undefined)[]): boolean | undefined =>
  vs.some((v) => v === undefined) ? undefined : vs.filter(Boolean).length % 2 === 1;

/** SymPy is_comparable, false while numerical evaluation is not loaded. */
const comparable = (e: Expr): boolean => 'isComparable' in impl && e.isComparable;

/** An infinity or a symbol assumed infinite (the cheap test before asking is_infinite). */
const mayBeInfinite = (e: Expr): boolean =>
  e instanceof Special && e.name !== 'nan' || e instanceof Sym && (e.assumptions.infinite === true || e.assumptions.finite === false) || e.args.some(mayBeInfinite);

/** Assumptions that only place a symbol in a domain (they decide no zero or finite facts here). */
const DOMAIN_ONLY = new Set(['commutative', 'real', 'extendedReal', 'complex', 'hermitian', 'imaginary', 'antihermitian', 'algebraic', 'transcendental', 'rational', 'irrational']);

/** A symbol with assumptions beyond its domain (finite, zero, a sign, ...). */
const hasAssumedSymbol = (e: Expr): boolean =>
  e instanceof Sym && Object.keys(e.assumptions).some((k) => !DOMAIN_ONLY.has(k)) || e.args.some(hasAssumedSymbol);

const factOf = (e: Expr, name: string): boolean | undefined => impl.fact?.(e, name);

/**
 * SymPy is_ge for an infinite operand of two extended real sides: true when
 * the left side is infinite and positive or the right side infinite and
 * negative, else the sign of the difference; undefined when no side is
 * known to be infinite or the sign is unknown.
 */
function infiniteGe(lhs: Expr, rhs: Expr): boolean | undefined {
  if (!mayBeInfinite(lhs) && !mayBeInfinite(rhs)) return undefined;
  const li = factOf(lhs, 'infinite'), ri = factOf(rhs, 'infinite');
  if (factOf(lhs, 'extended_real') !== true || factOf(rhs, 'extended_real') !== true) return undefined;
  if (li === true && factOf(lhs, 'extended_positive') === true || ri === true && factOf(rhs, 'extended_negative') === true) return true;
  return factOf(add(lhs, mul(-1, rhs)), 'extended_nonnegative');
}

/**
 * SymPy is_eq when a side is infinite: the truth value (undefined when it
 * cannot be decided), or 'skip' when neither side is known to be infinite.
 */
function infiniteEquality(lhs: Expr, rhs: Expr): boolean | undefined | 'skip' {
  if (!mayBeInfinite(lhs) && !mayBeInfinite(rhs)) return 'skip';
  const li = factOf(lhs, 'infinite'), ri = factOf(rhs, 'infinite');
  if (li !== true && ri !== true) return 'skip';
  if (fuzzyXor([li, ri]) === true) return false;
  const lr = factOf(lhs, 'extended_real'), rr = factOf(rhs, 'extended_real');
  if (fuzzyXor([lr, rr]) === true) return false;
  if (lr === true && rr === true) {
    const rp = factOf(rhs, 'extended_positive');
    return fuzzyXor([factOf(lhs, 'extended_positive'), rp === undefined ? undefined : !rp]);
  }
  // equate the real and the imaginary parts
  const split = (e: Expr): [Expr[], Expr[]] | undefined => {
    const re: Expr[] = [], im: Expr[] = [];
    for (const t of e instanceof Add ? e.args : [e]) {
      if (factOf(t, 'extended_real') === true) re.push(t);
      else if (factOf(mul(S.I, t), 'extended_real') === true) im.push(t);
      else return undefined;
    }
    return [re, im];
  };
  const truth = (e: Expr): boolean | undefined => (e === S.true ? true : e === S.false ? false : undefined);
  const ls = split(lhs), rs = ls && split(rhs);
  if (ls !== undefined && rs !== undefined) {
    const real = truth(rel('Eq', add(...ls[0]), add(...rs[0])));
    const imag = truth(rel('Eq', mul(S.I, add(...ls[1])), mul(S.I, add(...rs[1]))));
    return real === false || imag === false ? false : real === true && imag === true ? true : undefined;
  }
  // compare the arguments (zoo against 1 + I*oo)
  const arg = (e: Expr): Expr | undefined => impl.fn?.('arg', [e]);
  const la = arg(lhs), ra = arg(rhs);
  if (la === undefined || ra === undefined || isSpecial('nan')(la) && isSpecial('nan')(ra)) return undefined;
  return truth(rel('Eq', la, ra));
}

/**
 * SymPy is_eq from the numerator and denominator of the difference: false for
 * a finite nonzero numerator over a finite denominator, or a numerator with an
 * infinite term; undefined otherwise.
 */
function ratioEquality(d: Expr): false | undefined {
  // (the facts of an expression in symbols without assumptions decide nothing here)
  const parts = hasAssumedSymbol(d) ? impl.asNumerDenom?.(d) : undefined;
  if (parts === undefined) return undefined;
  const [n, den] = parts;
  if (factOf(n, 'finite') === true && factOf(n, 'zero') === false && factOf(den, 'infinite') === false) return false;
  return (n instanceof Add ? n.args : [n]).some((a) => factOf(a, 'infinite') === true) ? false : undefined;
}

/**
 * The sign of a real number found by evaluating it at increasing precision
 * (up to about 100 digits, as SymPy's evalf of a difference): a nonzero value
 * that two precisions agree on, or 0 when every evaluation gives exactly zero;
 * undefined otherwise.
 */
export function numericSign(d: Expr): 1 | -1 | 0 | undefined {
  let previous: Float | undefined;
  for (const dps of [15, 30, 60, 120]) {
    const v = impl.evalf(d, dps);
    // (a value that is not a Float is exactly zero: the difference is real)
    if (!(v instanceof Float)) {
      if (dps === 120 && previous === undefined) return 0;
      continue;
    }
    if (previous !== undefined && previous.isPositive === v.isPositive) {
      if (Math.abs(mag(v.mpf) - mag(previous.mpf)) <= 1) return v.isPositive ? 1 : -1;
    }
    previous = v;
  }
  return undefined;
}

/** Exact arithmetic expressions over rationals and their radicals. */
function isRadicalExpression(e: Expr): boolean {
  return e instanceof Rational || (e instanceof Add || e instanceof Mul || e instanceof Pow && e.exp instanceof Rational) && e.args.every(isRadicalExpression);
}

/** A branch-bearing power that has not been reduced to real and imaginary parts. */
function hasUnevaluatedComplexPower(e: Expr): boolean {
  return e instanceof Pow && e.base instanceof Add && knownNonreal(e.base)
    || e.args.some(hasUnevaluatedComplexPower);
}

/**
 * SymPy is_lt/is_le/is_gt/is_ge of lhs - rhs = d: decided by the sign the
 * assumptions give d (which evaluate real numbers numerically); undefined
 * when it cannot be decided.
 */
function orderTruth(op: 'Lt' | 'Le' | 'Gt' | 'Ge', d: Expr): boolean | undefined {
  const lower = op === 'Lt' || op === 'Le';
  // Lt and Le ask about -d > 0 and -d >= 0
  const v = lower ? mul(-1, d) : d;
  const strict = op === 'Lt' || op === 'Gt';
  if ((strict ? isPositive(v) : isNonNegative(v)) === true) return true;
  if ((strict ? isNonNegative(mul(-1, v)) : isNegative(v)) === true) return false;
  // a real value known not to be positive (a nonpositive symbol) is not > 0
  if (strict && isPositive(v) === false && isReal(v) === true) return false;
  return undefined;
}

/**
 * Tests equality of the operands, retaining a symbolic equation when equality is undecidable.
 *
 * @param a - The left-hand side.
 * @param b - The right-hand side.
 * @returns The equation, or a Boolean.
 * @see SymPy `sympy.core.relational.Equality`
 * @example
 * ```ts
 * import { Eq, ex, simplify } from '@symjs/symjs';
 *
 * Eq(ex`y`, ex`x + x**2`); // => Eq(y, x**2 + x)
 * Eq(2, 5); // => False
 * simplify(Eq(ex`exp(x)`, ex`sinh(x) + cosh(x)`)); // => True
 * ```
 */
export const Eq = (a: ExprLike, b: ExprLike): Expr => rel('Eq', a, b);
/**
 * Forms the inequality asserting that the operands differ, the negation of {@link Eq}.
 *
 * @param a - The left-hand side.
 * @param b - The right-hand side.
 * @returns The relation, or a Boolean.
 * @see SymPy `sympy.core.relational.Unequality`
 * @example
 * ```ts
 * import { ex, Ne } from '@symjs/symjs';
 *
 * Ne(ex`y`, ex`x + x**2`); // => Ne(y, x**2 + x)
 * Ne(2, 5); // => True
 * ```
 */
export const Ne = (a: ExprLike, b: ExprLike): Expr => rel('Ne', a, b);
/**
 * Tests whether the left operand is strictly less than the right operand.
 *
 * @param a - The first operand.
 * @param b - The second operand.
 * @returns The comparison, evaluated to a Boolean atom when decidable.
 * @see SymPy `sympy.core.relational.StrictLessThan`
 * @example
 * ```ts
 * import { Lt, ex } from '@symjs/symjs';
 *
 * Lt(ex`x`, 1); // => x < 1
 * Lt(1, ex`x`); // => 1 < x
 * ```
 */
export const Lt = (a: ExprLike, b: ExprLike): Expr => rel('Lt', a, b);
/**
 * Tests whether the left operand is less than or equal to the right operand.
 *
 * @param a - The first operand.
 * @param b - The second operand.
 * @returns The comparison, evaluated to a Boolean atom when decidable.
 * @see SymPy `sympy.core.relational.LessThan`
 * @example
 * ```ts
 * import { Le, ex } from '@symjs/symjs';
 *
 * Le(ex`x`, 1); // => x <= 1
 * ```
 */
export const Le = (a: ExprLike, b: ExprLike): Expr => rel('Le', a, b);
/**
 * Tests whether the left operand is strictly greater than the right operand.
 *
 * @param a - The first operand.
 * @param b - The second operand.
 * @returns The comparison, evaluated to a Boolean atom when decidable.
 * @see SymPy `sympy.core.relational.StrictGreaterThan`
 * @example
 * ```ts
 * import { Gt, ex } from '@symjs/symjs';
 *
 * Gt(ex`x`, 1); // => x > 1
 * ```
 */
export const Gt = (a: ExprLike, b: ExprLike): Expr => rel('Gt', a, b);
/**
 * Tests whether the left operand is greater than or equal to the right operand.
 *
 * @param a - The first operand.
 * @param b - The second operand.
 * @returns The comparison, evaluated to a Boolean atom when decidable.
 * @see SymPy `sympy.core.relational.GreaterThan`
 * @example
 * ```ts
 * import { Ge, ex } from '@symjs/symjs';
 *
 * Ge(ex`x`, 1); // => x >= 1
 * ```
 */
export const Ge = (a: ExprLike, b: ExprLike): Expr => rel('Ge', a, b);

const relationHeads = { Eq, Ne, Lt, Le, Gt, Ge } as const;
registerHeadResolver(Rel, (e) => relationHeads[e.op]);

/** SymPy is_number: an expression without symbols (pi/2, sqrt(2)). */
const isNumber = (e: Expr): boolean => e.kind !== 'Set' && e.freeSymbols().size === 0;

const REVERSED: Record<RelOp, RelOp> = { Lt: 'Gt', Le: 'Ge', Gt: 'Lt', Ge: 'Le', Eq: 'Eq', Ne: 'Ne' };

/**
 * Orders the operands canonically, placing a numeric operand on the right and removing an extractable
 * minus sign on the left.
 *
 * @param r - The relation to transform.
 * @returns The canonical comparison.
 * @see SymPy `sympy.core.relational.Relational.canonical`
 * @example
 * ```ts
 * import { Rel, canonicalRelation, ex } from '@symjs/symjs';
 *
 * canonicalRelation(new Rel('Gt', ex`2`, ex`x`)); // => x < 2
 * ```
 */
export function canonicalRelation(r: Rel): Expr {
  const left = r.lhs instanceof Rel ? canonicalRelation(r.lhs) : r.lhs;
  const right = r.rhs instanceof Rel ? canonicalRelation(r.rhs) : r.rhs;
  const nested = left.equals(r.lhs) && right.equals(r.rhs) ? r : rel(r.op, left, right);
  if (!(nested instanceof Rel)) return nested;
  let { op, lhs, rhs } = nested;
  const reversed = isNumber(rhs)
    ? isNum(lhs) && isNum(rhs) && numCmp(lhs, rhs) > 0
    : isNumber(lhs) || compareKeys(sortKey(lhs), sortKey(rhs)) > 0;
  if (reversed) [op, lhs, rhs] = [REVERSED[op], rhs, lhs];
  if (!(lhs instanceof BoolAtom || rhs instanceof BoolAtom) && couldExtractMinusSign(lhs)) {
    return new Rel(REVERSED[op], mul(-1, lhs), mul(-1, rhs));
  }
  return reversed ? new Rel(op, lhs, rhs) : nested;
}

/** SymPy _canonical_coeff: the canonical relation with the rational term and coefficient of the left side moved right (-2*x + 1 < 0 is x > 1/2). */
function canonicalCoeff(r0: Rel): Expr {
  const r = canonicalRelation(r0);
  if (!(r instanceof Rel) || isBoolean(r.lhs) || isBoolean(r.rhs)) return r;
  const terms = r.lhs instanceof Add ? r.lhs.args : [r.lhs];
  const b = terms.find((t): t is Rational => t instanceof Rational) ?? S.Zero;
  const l = add(r.lhs, mul(-1, b));
  const [m0, rest] = l instanceof Mul ? [at(l.args, 0), l] : [S.One, l];
  const m = m0 instanceof Rational ? m0 : S.One;
  const lhs = mul(rest, m.pow(-1));
  const rhs = mul(add(r.rhs, mul(-1, b)), m.pow(-1));
  // a negative coefficient left after the rational term is taken out reverses the relation
  // (Ne(1 - 1/(4*a), 0) is Ne(1/a, 4))
  return rel(m.isNegative ? REVERSED[r.op] : r.op, lhs, rhs);
}

const NEGATED: Record<RelOp, RelOp> = { Lt: 'Ge', Le: 'Gt', Gt: 'Le', Ge: 'Lt', Eq: 'Ne', Ne: 'Eq' };

/** The key of the canonical negation of a relation (SymPy c.negated.canonical). */
function negatedKey(r: Rel): string {
  return canonicalRelation(new Rel(NEGATED[r.op], r.lhs, r.rhs)).key;
}

/** The relations of a condition made canonical (SymPy Piecewise.eval: cond.replace(is_Relational, _canonical_coeff)). */
function canonicalCondition(c: Expr): Expr {
  if (c instanceof Rel) return canonicalCoeff(c);
  if (c instanceof BoolOp && (c.op === 'And' || c.op === 'Or')) {
    const args = c.args.map(canonicalCondition);
    return args.every((a, i) => a.key === at(c.args, i).key) ? c : c.op === 'And' ? and(...args) : or(...args);
  }
  return c;
}

const isTrue = (c: Expr) => c instanceof BoolAtom && c.value;
const isFalse = (c: Expr) => c instanceof BoolAtom && !c.value;

/**
 * Piecewise((e1, c1), (e2, c2), ...). Pairs with a False condition are dropped,
 * pairs after a True condition are unreachable, and Piecewise((e, True)) is e.
 */
type PiecewisePair = readonly [ExprLike, ExprLike | boolean];
type PiecewiseOptions = { evaluate?: boolean };
const isPiecewisePair = (value: PiecewisePair | PiecewiseOptions): value is PiecewisePair => Array.isArray(value);

export function piecewise(...args: (PiecewisePair | PiecewiseOptions)[]): Expr {
  const last = args.at(-1);
  const evaluate = last === undefined || isPiecewisePair(last) || last.evaluate !== false;
  const out: Expr[] = [];
  const seen = new Set<string>();
  for (const pair of args.filter(isPiecewisePair)) {
    const [e, c0] = pair;
    let c = typeof c0 === 'boolean' ? (c0 ? S.true : S.false) : sympify(c0);
    if (c instanceof Rational && (c.isOne || c.isZero)) c = c.isOne ? S.true : S.false;
    if (c instanceof Rel && c.args.some((operand) => operand instanceof Piecewise)) {
      c = impl.piecewiseFold?.(c) ?? c;
    }
    // a boolean Piecewise as a condition is the if-then-else ITE(c1, a, b) (SymPy rewrite(ITE))
    if (c instanceof Piecewise && c.args.length === 4 && isTrue(at(c.args, 3)) && isBoolean(at(c.args, 0)) && isBoolean(at(c.args, 2))) {
      // the relations are canonical (a number on the right: 2 < y -> y > 2)
      const flip: Record<RelOp, RelOp> = { Lt: 'Gt', Le: 'Ge', Gt: 'Lt', Ge: 'Le', Eq: 'Eq', Ne: 'Ne' };
      const canon = (r: Expr): Expr => (r instanceof Rel && isNum(r.lhs) && !isNum(r.rhs) ? new Rel(flip[r.op], r.rhs, r.lhs) : r);
      c = new BoolOp('ITE', [canon(at(c.args, 1)), canon(at(c.args, 0)), canon(at(c.args, 2))]);
    }
    if (!(isBoolean(c) || c instanceof Sym || c instanceof ExtensionExpr)) {
      throw new TypeError('Piecewise condition must be Boolean');
    }
    if (!evaluate) {
      if (!isFalse(c)) out.push(sympify(e), c);
      if (isTrue(c)) break;
      continue;
    }
    c = canonicalCondition(c);
    // SymPy _piecewise_collapse_arguments: repeated and redundant conditions
    const parts = c instanceof BoolOp && c.op === 'And' ? [c, ...c.args] : [c];
    if (parts.some((p) => seen.has(p.key))) continue;
    if (c instanceof BoolOp && c.op === 'And') {
      const kept: Expr[] = [];
      let none = false;
      for (const a of c.args) {
        if (a instanceof Rel) {
          if (seen.has(negatedKey(a))) continue;
          // a strict inequality after the non-strict one cannot hold
          if ((a.op === 'Lt' || a.op === 'Gt') && seen.has(rel(a.op === 'Lt' ? 'Le' : 'Ge', a.lhs, a.rhs).key)) none = true;
        }
        kept.push(a);
      }
      c = none ? S.false : and(...kept);
    } else if (c instanceof Rel && seen.has(negatedKey(c))) c = S.true;
    if (isFalse(c)) continue;
    let ex = sympify(e);
    if (ex instanceof Piecewise) {
      const inner = ex.pairs;
      const firstReachable = inner.findIndex(([, test]) => !seen.has(test.key));
      if (firstReachable < 0) ex = S.NaN;
      else if (firstReachable > 0) ex = piecewise(...inner.slice(firstReachable));
    }
    seen.add(c.key);
    if (out.length && at(out, -2).key === ex.key) {
      // successive pairs with the same expression: one pair with the conditions or-ed
      out[out.length - 1] = or(c, at(out, -1));
    } else if (out.length && at(out, -1).key === c.key) continue;
    else out.push(ex, c);
    if (isTrue(at(out, -1))) break;
  }
  // SymPy: no condition can hold, so the value is undefined (nan)
  if (out.length === 0) return S.NaN;
  if (out.length === 2 && isTrue(at(out, 1))) return at(out, 0);
  return new Piecewise(out);
}

impl.canonicalRelation = canonicalRelation;
