// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import * as sj from '../../../src';
import {
  FiberForceLengthActiveDeGroote2016,
  FiberForceLengthPassiveDeGroote2016,
  FiberForceLengthPassiveInverseDeGroote2016,
  FiberForceVelocityDeGroote2016,
  FiberForceVelocityInverseDeGroote2016,
  TendonForceLengthDeGroote2016,
  TendonForceLengthInverseDeGroote2016,
} from '../../../src';

const x = sj.symbol('x');
const c = (i: number) => sj.symbol(`c${i}`);
const [c0, c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11] = [c(0), c(1), c(2), c(3), c(4), c(5), c(6), c(7), c(8), c(9), c(10), c(11)];

it.each([
  [new TendonForceLengthDeGroote2016(x, c0, c1, c2, c3), 'c0*exp(c3*(-c1 + x)) - c2'],
  [new TendonForceLengthInverseDeGroote2016(x, c0, c1, c2, c3), 'c1 + log((c2 + x)/c0)/c3'],
  [new FiberForceLengthPassiveDeGroote2016(x, c0, c1), '(exp(c1*(x - 1)/c0) - 1)/(exp(c1) - 1)'],
  [new FiberForceLengthPassiveInverseDeGroote2016(x, c0, c1), 'c0*log(x*(exp(c1) - 1) + 1)/c1 + 1'],
  [new FiberForceLengthActiveDeGroote2016(x, c0, c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11),
    'c0*exp(-(-c1 + x)**2/(2*(c2 + c3*x)**2)) + c4*exp(-(-c5 + x)**2/(2*(c6 + c7*x)**2)) + c8*exp(-(-c9 + x)**2/(2*(c10 + c11*x)**2))'],
  [new FiberForceVelocityDeGroote2016(x, c0, c1, c2, c3), 'c0*log(c1*x + c2 + sqrt((c1*x + c2)**2 + 1)) + c3'],
  [new FiberForceVelocityInverseDeGroote2016(x, c0, c1, c2, c3), '(-c2 + sinh((-c3 + x)/c0))/c1'],
])('%s evaluates to its closed form (SymPy sympy.physics.biomechanics)', (curve, want) => {
  expect(String(sj.doit(curve))).toBe(want);
});

it('checks the number of arguments and rebuilds a curve from its arguments', () => {
  expect(() => Reflect.construct(TendonForceLengthDeGroote2016, [x])).toThrow(TypeError);
  const curve = new FiberForceLengthPassiveDeGroote2016(x, c0, c1);
  expect(String(curve.withArgs([c2, c0, c1]))).toBe('FiberForceLengthPassiveDeGroote2016(c2, c0, c1)');
});
