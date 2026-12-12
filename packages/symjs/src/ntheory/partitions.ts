// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Ported from SymPy 1.14.0 (ntheory/partitions_.py), Copyright (c) 2006-2023 SymPy
// Development Team, BSD 3-Clause License (see LICENSE).

/**
 * @file The partition function P(n) (SymPy sympy.ntheory.partitions_): Euler's
 * pentagonal recurrence for small n and the Hardy-Ramanujan-Rademacher formula
 * for large n. `npartitions` is deprecated in SymPy 1.13 in favour of
 * sympy.functions.combinatorial.numbers.partition.
 */

import type { Expr } from '../core/nodes';
import { Rational } from '../core/nodes';
import { at, defined } from '../core/guard';
import * as F from '../numeric/mpf';
import type { Mpf } from '../numeric/mpf';
import { cos, cosh, mpPi, sin, sinh } from '../numeric/mpfun';
import type { IntLike } from './intutil';
import { asInt, pmod, powmod } from './intutil';
import { gcd as igcd } from '../core/numbers';
import { isQuadResidue, sqrtModPrimePower } from './residue';

/** The size of the factor and totient tables used by the HRR formula. */
const MAXN = 100_000;

/** The smallest prime factor and the totient of every k < MAXN (SymPy _pre). */
let tables: { factor: number[]; totient: number[] } | undefined;

function pre(): { factor: number[]; totient: number[] } {
  if (tables) return tables;
  const factor = new Array<number>(MAXN).fill(0);
  const totient = new Array<number>(MAXN).fill(1);
  const lim = Math.floor(Math.sqrt(MAXN)) + 5;
  for (let i = 2; i < lim; i++) {
    if (at(factor, i) === 0) {
      for (let j = i * i; j < MAXN; j += i) if (at(factor, j) === 0) factor[j] = i;
    }
  }
  for (let i = 2; i < MAXN; i++) {
    if (at(factor, i) === 0) {
      factor[i] = i;
      totient[i] = i - 1;
      continue;
    }
    const x = at(factor, i);
    const y = Math.floor(i / x);
    totient[i] = y % x === 0 ? at(totient, y) * x : at(totient, y) * (x - 1);
  }
  tables = { factor, totient };
  return tables;
}

const fromInt = (n: bigint | number): Mpf => F.fromInt(BigInt(n));


/** The smallest square root of v modulo p**e (SymPy _sqrt_mod_prime_power(v, p, e)[0]). */
function sqrtMod(v: bigint, p: bigint, e: bigint): bigint {
  return at(defined(sqrtModPrimePower(v, p, e), 'square root of the HRR inner sum'), 0);
}

/** The inner sum A_k(n) of the HRR formula (SymPy _a). */
function hrrA(n: bigint, k: number, prec: number): Mpf {
  if (k === 1) return F.ONE;
  const { factor, totient } = pre();
  let k1 = k;
  let e = 0;
  const p = at(factor, k);
  while (k1 % p === 0) {
    k1 /= p;
    e += 1;
  }
  const k2 = k / k1;
  let v = 1n - 24n * n;
  const pi = mpPi(prec);
  const K = BigInt(k);
  const sign = (j: number): bigint => (j % 2 === 0 ? 1n : -1n);
  if (k1 === 1) {
    if (p === 2) {
      const mod = 8n * K;
      v = mod + pmod(v, mod);
      v = (v * powmod(9n, K - 1n, mod)) % mod;
      const m = sqrtMod(v, 2n, BigInt(e + 3));
      const arg = F.div(F.mul(fromInt(4n * m), pi, prec), fromInt(mod), prec);
      return F.mul(F.mul(fromInt(sign(e) * (2n - (m % 4n))), F.sqrt(fromInt(K), prec), prec), sin(arg, prec), prec);
    }
    if (p === 3) {
      const mod = 3n * K;
      v = mod + pmod(v, mod);
      if (e > 1) v = (v * powmod(64n, K / 3n - 1n, mod)) % mod;
      const m = sqrtMod(v, 3n, BigInt(e + 1));
      const arg = F.div(F.mul(fromInt(4n * m), pi, prec), fromInt(mod), prec);
      return F.mul(F.mul(fromInt(2n * sign(e + 1) * (3n - 2n * (m % 3n))), F.sqrt(fromInt(K / 3n), prec), prec), sin(arg, prec), prec);
    }
    v = K + pmod(v, K);
    const jacobi3 = k % 12 === 5 || k % 12 === 7 ? -1n : 1n;
    const P = BigInt(p);
    if (v % P === 0n) return e === 1 ? F.mul(fromInt(jacobi3), F.sqrt(fromInt(K), prec), prec) : F.ZERO;
    if (!isQuadResidue(v, P)) return F.ZERO;
    const phi = P ** BigInt(e - 1) * (P - 1n);
    v *= powmod(576n, phi - 1n, K);
    const m = sqrtMod(v, P, BigInt(e));
    const arg = F.div(F.mul(fromInt(4n * m), pi, prec), fromInt(K), prec);
    return F.mul(F.mul(fromInt(2n * jacobi3), F.sqrt(fromInt(K), prec), prec), cos(arg, prec), prec);
  }
  const [B1, B2] = [BigInt(k1), BigInt(k2)];
  if (p !== 2 || e >= 3) {
    const [d1, d2] = [igcd(B1, 24n), igcd(B2, 24n)];
    const e24 = 24n / (d1 * d2);
    const n1 = pmod((d2 * e24 * n + (B2 * B2 - 1n) / d1) * powmod(e24 * B2 * B2 * d2, BigInt(at(totient, k1) - 1), B1), B1);
    const n2 = pmod((d1 * e24 * n + (B1 * B1 - 1n) / d2) * powmod(e24 * B1 * B1 * d1, BigInt(at(totient, k2) - 1), B2), B2);
    return F.mul(hrrA(n1, k1, prec), hrrA(n2, k2, prec), prec);
  }
  if (e === 2) {
    const n1 = pmod((8n * n + 5n) * powmod(128n, BigInt(at(totient, k1) - 1), B1), B1);
    const n2 = pmod(4n + pmod((n - 2n - (B1 * B1 - 1n) / 8n) * (B1 * B1), 4n), 4n);
    return F.mul(F.mul(fromInt(-1n), hrrA(n1, k1, prec), prec), hrrA(n2, k2, prec));
  }
  const n1 = pmod((8n * n + 1n) * powmod(32n, BigInt(at(totient, k1) - 1), B1), B1);
  const n2 = pmod(2n + pmod(n - (B1 * B1 - 1n) / 8n, 2n), 2n);
  return F.mul(hrrA(n1, k1, prec), hrrA(n2, k2, prec), prec);
}

/** The sinh term of the outer HRR sum (SymPy _d); sqrt(2/3)*pi and sqrt(8) are precomputed. */
function hrrD(n: bigint, j: number, prec: number, sq23pi: Mpf, sqrt8: Mpf): Mpf {
  const J = fromInt(j);
  const pi = mpPi(prec);
  const a = F.div(sq23pi, J, prec);
  const b = F.sub(fromInt(n), F.fromRational(1n, 24n, prec), prec);
  const c = F.sqrt(b, prec);
  const x = F.mul(a, c);
  const [ch, sh] = [cosh(x, prec), sinh(x, prec)];
  const D = F.div(F.sqrt(J, prec), F.mul(F.mul(sqrt8, b), pi), prec);
  const E = F.sub(F.mul(a, ch), F.div(sh, c, prec), prec);
  return F.mul(D, E);
}

/** The partition numbers computed so far by the pentagonal recurrence (SymPy _partition_rec cache). */
const recCache: bigint[] = [1n, 1n];

/**
 * P(n) by Euler's pentagonal number recurrence, caching every value below n.
 *
 * @param n - Nonnegative integer.
 * @returns The number of partitions of n.
 * @see SymPy `sympy.ntheory.partitions_._partition_rec`
 * @internal
 */
export function partitionRec(n: number): bigint {
  for (let m = recCache.length; m <= n; m++) {
    let v = 0n;
    let penta = 0;
    for (let i = 0; ; i++) {
      penta += 3 * i + 1;
      let np = m - penta;
      if (np < 0) break;
      let s = at(recCache, np);
      np -= i + 1;
      if (np >= 0) s += at(recCache, np);
      v += i % 2 ? -s : s;
    }
    recCache.push(v);
  }
  return at(recCache, n);
}

/**
 * P(n): the recurrence for small n, otherwise the Hardy-Ramanujan-Rademacher formula.
 *
 * @param nIn - Integer to partition.
 * @returns The number of partitions of n (0 for negative n).
 * @throws RangeError when n is too large for the precomputed tables (n > 149832547102).
 * @see SymPy `sympy.ntheory.partitions_._partition`
 * @internal
 */
export function partitionInt(nIn: IntLike): bigint {
  const n = asInt(nIn);
  if (n < 0n) return 0n;
  const N = Number(n);
  if ((N <= 200_000 && N - recCache.length < 70) || (recCache.length === 2 && N < 14_400)) return partitionRec(N);
  const pbits = Math.trunc((Math.PI * Math.sqrt((2 * N) / 3) - Math.log(4 * N)) / Math.log(10) + 1) * Math.log2(10);
  const prec = Math.trunc(pbits * 1.1 + 100);
  let p = prec;
  const c1 = (44 * Math.PI ** 2) / (225 * Math.sqrt(3));
  const c2 = (Math.PI * Math.sqrt(2)) / 75;
  const c3 = Math.PI * Math.sqrt(2 / 3);
  const errorBound = (k: number): number => c1 / Math.sqrt(k) + c2 * Math.sqrt(k / (N - 1)) * Math.sinh((c3 * Math.sqrt(N)) / k);
  let big = Math.max(9, Math.ceil(Math.sqrt(N)));
  while (big > 40 && errorBound(big) < 0.5) big = Math.floor(big / 2);
  let small = big;
  big = small * 2;
  while (big - small > 1) {
    const mid = Math.floor((big + small) / 2);
    if (errorBound(mid) < 0.5) big = mid;
    else small = mid;
  }
  const M = big;
  if (M > MAXN) throw new RangeError('Input too big');
  let s = F.ZERO;
  const sq23pi = F.mul(F.sqrt(F.fromRational(2n, 3n, p), p), mpPi(p), p);
  const sqrt8 = F.sqrt(fromInt(8), p);
  for (let q = 1; q < M; q++) {
    const a = hrrA(n, q, p);
    const d = hrrD(n, q, p, sq23pi, sqrt8);
    s = F.add(s, F.mul(a, d), prec);
    // d is positive, so mpmath's to_int is the floor
    p = F.bitLength(F.floor(d)) + 50;
  }
  return F.floor(F.add(s, { man: 1n, exp: -1n }, prec));
}

/**
 * Counts the unrestricted integer partitions of an integer.
 *
 * @param n - Integer to partition.
 * @returns The number of unrestricted integer partitions.
 * @see SymPy `sympy.ntheory.partitions_.npartitions`
 * @example
 * ```ts
 * import { npartitions } from '@symjs/symjs';
 *
 * npartitions(25); // => 1958
 * ```
 */
export function npartitions(n: IntLike): Expr {
  return Rational.of(partitionInt(n));
}
