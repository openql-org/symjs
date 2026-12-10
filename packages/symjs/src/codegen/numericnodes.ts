// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { defineFunction } from '../core/defun';
import { at } from '../core/guard';
import { S } from '../core/nodes';
import { add, exp, pow } from '../core/ops';
import { cos, log, sin } from '../functions/elementary/elementary';
import { Max, Min } from '../functions/special/special';

function numericLogSum(x: number, y: number, base: number): number {
  const largest = Math.max(x, y);
  return largest + Math.log1p(Math.exp(-Math.abs(x - y) * base)) / base;
}

/** The logarithm of the sum of two exponentials. */
export const logaddexp = defineFunction('logaddexp', {
  nargs: 2,
  rewrite: { log: (x, y) => log(add(exp(x), exp(y))) },
  evalf: (x, y) => numericLogSum(x, y, 1),
  fdiff: (args, i) => S.One.div(add(1, exp(at(args, 1 - i).sub(at(args, i))))),
});

/** The base-two logarithm of the sum of two powers of two. */
export const logaddexp2 = defineFunction('logaddexp2', {
  nargs: 2,
  rewrite: { log: (x, y) => log(add(pow(2, x), pow(2, y)), 2) },
  evalf: (x, y) => numericLogSum(x, y, Math.LN2),
  fdiff: (args, i) => S.One.div(add(1, pow(2, at(args, 1 - i).sub(at(args, i))))),
});

/** An elementwise minimum for array code generation. */
export const numpyMinimum = defineFunction('minimum', { rewrite: { Min: (...args) => Min(...args) }, evalf: Math.min });
/** An elementwise maximum for array code generation. */
export const numpyMaximum = defineFunction('maximum', { rewrite: { Max: (...args) => Max(...args) }, evalf: Math.max });

/** The cosine minus one, evaluated without cancellation near zero. */
export const cosm1 = defineFunction('cosm1', {
  nargs: 1,
  rewrite: { cos: x => cos(x).sub(1) },
  evalf: x => -2 * Math.sin(x / 2) ** 2,
  fdiff: args => sin(at(args, 0)).neg(),
});

/** A power minus one, evaluated without cancellation for positive bases near one. */
export const powm1 = defineFunction('powm1', {
  nargs: 2,
  rewrite: { Pow: (x, y) => pow(x, y).sub(1) },
  evalf: (x, y) => x > 0 ? Math.expm1(y * Math.log(x)) : x ** y - 1,
  fdiff: (args, i) => {
    const x = at(args, 0), y = at(args, 1);
    return i === 0 ? y.mul(pow(x, y.sub(1))) : log(x).mul(pow(x, y));
  },
});

/** Rounds down while retaining a floating-point result in generated code. */
export const floatFloor = defineFunction('float_floor', { nargs: 1, evalf: Math.floor });
/** Rounds up while retaining a floating-point result in generated code. */
export const floatCeiling = defineFunction('float_ceiling', { nargs: 1, evalf: Math.ceil });
