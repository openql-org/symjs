// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { at } from '../../core/guard';
import { Rational, type Expr, type ExprLike } from '../../core/nodes';
import { sympify } from '../../core/ops';
import { CoercionFailed } from '../domains';
import type { Shape } from './ddm';
import { DMRankError, DMShapeError, DMValueError } from './exceptions';

const range = (a: number, b: number): number[] => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
const get2 = <T>(g: readonly (readonly T[])[], i: number, j: number): T => at(at(g, i), j);

type Q = [bigint, bigint];
/** p/q in lowest terms; q > 0 (the denominators are products of positive ones, and qdiv divides by squared norms only). */
const qn = (p: bigint, q = 1n): Q => {
  const g = gcdBig(p < 0n ? -p : p, q);
  return g > 1n ? [p / g, q / g] : [p, q];
};
function gcdBig(aIn: bigint, bIn: bigint): bigint {
  let a = aIn;
  let b = bIn;
  while (b) [a, b] = [b, a % b];
  // b starts as a denominator (positive), so a >= 1
  return a;
}
const qadd = (a: Q, b: Q): Q => qn(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const qsub = (a: Q, b: Q): Q => qn(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const qmul = (a: Q, b: Q): Q => qn(a[0] * b[0], a[1] * b[1]);
const qdiv = (a: Q, b: Q): Q => {
  if (b[0] === 0n) throw new DMRankError('input matrix contains linearly dependent rows');
  return qn(a[0] * b[1], a[1] * b[0]);
};
const qcmp = (a: Q, b: Q): number => {
  const d = a[0] * b[1] - b[0] * a[1];
  return d > 0n ? 1 : d < 0n ? -1 : 0;
};
/** floor(x + 1/2) */
const closestInteger = (x: Q): bigint => {
  const num = 2n * x[0] + x[1];
  const den = 2n * x[1];
  const q = num / den;
  return num % den !== 0n && num < 0n ? q - 1n : q;
};

export function lllReduce(
  entries: readonly (readonly Expr[])[],
  [m, n]: Shape,
  parameter: ExprLike = Rational.of(3n, 4n),
  withTransform = false,
): [bigint[][], bigint[][] | undefined] {
  const delta = deltaQ(parameter);
  if (m > n) throw new DMShapeError('input matrix must have shape (m, n) with m <= n');
  const y: bigint[][] = entries.map((r) =>
    r.map((e) => {
      if (!(e instanceof Rational && e.q === 1n)) throw new CoercionFailed('input matrix domain must be ZZ');
      return e.p;
    }),
  );
  const T: bigint[][] = range(0, m).map((i) => range(0, m).map((j) => (i === j ? 1n : 0n)));
  const ystar: Q[][] = range(0, m).map(() => range(0, n).map(() => [0n, 1n] as Q));
  const mu: Q[][] = range(0, m).map(() => range(0, m).map(() => [0n, 1n] as Q));
  const g: Q[] = range(0, m).map(() => [0n, 1n] as Q);
  const half: Q = [1n, 2n];
  const qabs = (a: Q): Q => [a[0] < 0n ? -a[0] : a[0], a[1]];
  for (let i = 0; i < m; i++) {
    const yi = at(y, i);
    const mui = at(mu, i);
    let ys = yi.map((v) => [v, 1n] as Q);
    for (let j = 0; j < i; j++) {
      const ysj = at(ystar, j);
      let dot: Q = [0n, 1n];
      for (let z = 0; z < n; z++) dot = qadd(dot, qmul([at(yi, z), 1n], at(ysj, z)));
      const muij = qdiv(dot, at(g, j));
      mui[j] = muij;
      ys = ys.map((v, z) => qsub(v, qmul(muij, at(ysj, z))));
    }
    ystar[i] = ys;
    g[i] = ys.reduce<Q>((s, v) => qadd(s, qmul(v, v)), [0n, 1n]);
  }
  const lovasz = (k: number) => {
    const muk = get2(mu, k, k - 1);
    return qcmp(at(g, k), qmul(qsub(delta, qmul(muk, muk)), at(g, k - 1))) >= 0;
  };
  const small = (k: number, j: number) => qcmp(qabs(get2(mu, k, j)), half) <= 0;
  const reduce = (k: number, j: number) => {
    const muk = at(mu, k);
    const muj = at(mu, j);
    const r = closestInteger(at(muk, j));
    const yj = at(y, j);
    y[k] = at(y, k).map((v, z) => v - r * at(yj, z));
    for (let z = 0; z < j; z++) muk[z] = qsub(at(muk, z), qmul([r, 1n], at(muj, z)));
    muk[j] = qsub(at(muk, j), [r, 1n]);
    const Tj = at(T, j);
    T[k] = at(T, k).map((v, z) => v - r * at(Tj, z));
  };
  let k = 1;
  while (k < m) {
    if (!small(k, k - 1)) reduce(k, k - 1);
    if (lovasz(k)) {
      for (let l = k - 2; l >= 0; l--) if (!small(k, l)) reduce(k, l);
      k++;
    } else {
      const muk = at(mu, k);
      const muk1 = at(mu, k - 1);
      const nu = at(muk, k - 1);
      const gk1 = at(g, k - 1);
      const alpha = qadd(at(g, k), qmul(qmul(nu, nu), gk1));
      const beta = qdiv(gk1, alpha);
      muk[k - 1] = qmul(nu, beta);
      g[k] = qmul(at(g, k), beta);
      g[k - 1] = alpha;
      [y[k], y[k - 1]] = [at(y, k - 1), at(y, k)];
      for (let z = 0; z < k - 1; z++) [muk[z], muk1[z]] = [at(muk1, z), at(muk, z)];
      for (let i = k + 1; i < m; i++) {
        const mui = at(mu, i);
        const xi = at(mui, k);
        const muik = qsub(at(mui, k - 1), qmul(nu, xi));
        mui[k] = muik;
        mui[k - 1] = qadd(qmul(at(muk, k - 1), muik), xi);
      }
      [T[k], T[k - 1]] = [at(T, k - 1), at(T, k)];
      k = Math.max(k - 1, 1);
    }
  }
  return [y, withTransform ? T : undefined];
}

const deltaQ = (d: ExprLike): Q => {
  const e = sympify(d);
  if (!(e instanceof Rational)) throw new TypeError('delta must be a rational number');
  if (e.p * 4n <= e.q || e.p >= e.q) throw new DMValueError('delta must lie in range (0.25, 1)');
  return [e.p, e.q];
};
