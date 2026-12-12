// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { defineFunction } from '../core/defun';
import { S } from '../core/nodes';
import { abs } from '../functions/elementary/elementary';
import { piecewise, rel } from '../core/logic';

/** An unevaluated call available in Fortran 77. */
export const FFunction = Object.assign(defineFunction('FFunction'), { requiredStandard: 77 as const });

/** An unevaluated call requiring Fortran 95. */
export const F95Function = Object.assign(defineFunction('F95Function'), { requiredStandard: 95 as const });

/** Fortran's `kind` intrinsic, whose result depends on the compiler's representation of the argument. */
export const kind = Object.assign(defineFunction('kind', { nargs: 1 }), { requiredStandard: 77 as const });

/** Transfers the sign of a second integer argument to the magnitude of the first. */
export const isign = Object.assign(defineFunction('isign', {
  nargs: 2,
  rewrite: { Piecewise: (magnitude, sign) => piecewise([abs(magnitude).neg(), rel('Lt', sign, 0)], [abs(magnitude), true]) },
}), { requiredStandard: 77 as const });

/** Transfers the sign of a second double-precision argument to the magnitude of the first. */
export const dsign = Object.assign(defineFunction('dsign', {
  nargs: 2,
  rewrite: { Piecewise: (magnitude, sign) => piecewise([abs(magnitude).neg(), rel('Lt', sign, 0)], [abs(magnitude), true]) },
}), { requiredStandard: 77 as const });

/** Builds a Fortran complex value from its real and imaginary parts. */
export const cmplx = Object.assign(defineFunction('cmplx', {
  nargs: 2,
  rewrite: { Add: (real, imag) => real.add(S.I.mul(imag)) },
}), { requiredStandard: 77 as const });

/** Chooses the first or second value according to a logical mask. */
export const merge = Object.assign(defineFunction('merge', {
  nargs: 3,
  rewrite: { Piecewise: (accept, reject, mask) => piecewise([accept, mask], [reject, true]) },
}), { requiredStandard: 95 as const });
