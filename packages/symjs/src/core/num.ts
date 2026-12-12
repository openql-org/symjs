// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Arithmetic on numeric nodes (Rational and Float).
 */

import * as F from '../numeric/mpf';
import type { Num } from './nodes';
import { Float, Rational } from './nodes';
import { ipow } from './numbers';

/** Working precision of an operation with a Float operand (SymPy: the larger Float precision). */
const opPrec = (a: Num, b: Num): number => Math.max(a instanceof Float ? a.prec : 0, b instanceof Float ? b.prec : 0);

/** Value as mpf; rationals are rounded to prec (SymPy Rational._as_mpf_op). */
export function toMpf(a: Num, prec: number): F.Mpf {
  if (a instanceof Float) return a.mpf;
  return a.q === 1n ? F.normalize(a.p, 0, prec) : F.fromRational(a.p, a.q, prec);
}

/** Float result; an exact zero becomes the integer 0 (SymPy Float._new). */
export function mkFloat(v: F.Mpf, prec: number): Num {
  return F.isZero(v) ? Rational.of(0n) : Float.fromPrec(v, prec);
}

export function numAdd(a: Rational, b: Rational): Rational;
export function numAdd(a: Num, b: Num): Num;
export function numAdd(a: Num, b: Num): Num {
  if (a instanceof Rational && b instanceof Rational) {
    if (a.q === b.q) return Rational.of(a.p + b.p, a.q);
    return Rational.of(a.p * b.q + b.p * a.q, a.q * b.q);
  }
  const prec = opPrec(a, b);
  return mkFloat(F.add(toMpf(a, prec), toMpf(b, prec), prec), prec);
}

export function numMul(a: Rational, b: Rational): Rational;
export function numMul(a: Num, b: Num): Num;
export function numMul(a: Num, b: Num): Num {
  if (a instanceof Rational && b instanceof Rational) {
    if (a.isOne) return b;
    if (b.isOne) return a;
    return Rational.of(a.p * b.p, a.q * b.q);
  }
  const prec = opPrec(a, b);
  return mkFloat(F.mul(toMpf(a, prec), toMpf(b, prec), prec), prec);
}

export function numNeg(a: Rational): Rational;
export function numNeg(a: Num): Num;
export function numNeg(a: Num): Num {
  return a instanceof Rational ? Rational.of(-a.p, a.q) : Float.fromPrec(F.neg(a.mpf), a.prec);
}

export function numInv(a: Num): Num {
  if (a.isZero) throw new RangeError('Division by zero');
  return a instanceof Rational ? Rational.of(a.q, a.p) : Float.fromPrec(F.div(F.ONE, a.mpf, a.prec), a.prec);
}

/** Divide once at the larger operand precision, avoiding a rounded reciprocal. */
export function numDiv(a: Num, b: Num): Num {
  if (b.isZero) throw new RangeError('Division by zero');
  if (a instanceof Rational && b instanceof Rational) return Rational.of(a.p * b.q, a.q * b.p);
  const prec = opPrec(a, b);
  return mkFloat(F.div(toMpf(a, prec), toMpf(b, prec), prec), prec);
}

/** Raises a number to the integer power `n`. */
export function numPowInt(a: Rational, n: bigint): Rational;
export function numPowInt(a: Num, n: bigint): Num;
export function numPowInt(a: Num, n: bigint): Num {
  if (a instanceof Rational) {
    if (n >= 0n) return Rational.of(ipow(a.p, n), ipow(a.q, n));
    if (a.isZero) throw new RangeError('Division by zero: 0 raised to a negative power');
    return Rational.of(ipow(a.q, -n), ipow(a.p, -n));
  }
  // a positive power of a zero Float is that zero (SymPy Float(0)**2 == 0.0)
  if (a.isZero && n > 0n) return a;
  return mkFloat(F.powInt(a.mpf, n, a.prec), a.prec);
}

export function numCmp(a: Num, b: Num): number {
  if (a instanceof Rational && b instanceof Rational) {
    const d = a.p * b.q - b.p * a.q;
    return d < 0n ? -1 : d > 0n ? 1 : 0;
  }
  const [ap, aq] = a instanceof Float ? F.toRational(a.mpf) : [a.p, a.q];
  const [bp, bq] = b instanceof Float ? F.toRational(b.mpf) : [b.p, b.q];
  const d = ap * bq - bp * aq;
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}

export function numAbs(a: Num): Num {
  return a.isNegative ? numNeg(a) : a;
}

/** Computes the greatest integer less than or equal to the rational number `a`. */
export function ratFloor(a: Rational): bigint {
  const q = a.p / a.q;
  return a.p < 0n && q * a.q !== a.p ? q - 1n : q;
}

/** Computes the rational remainder `a - m*floor(a/m)` for a nonzero modulus `m`. */
export function ratMod(a: Rational, m: Rational): Rational {
  const k = ratFloor(Rational.of(a.p * m.q, a.q * m.p));
  return numAdd(a, numNeg(numMul(Rational.of(k), m)));
}

