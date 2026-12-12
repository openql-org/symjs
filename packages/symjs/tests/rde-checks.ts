// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { Expr, Poly, PolyMatrix } from '../src';
import { KPoly } from '../src/integrals/rischpoly';
import { sympyStr } from './sympy-str';

/** Print polynomials with their generators and coefficient domains. */
export function rdeResult(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(rdeResult);
  if (value instanceof KPoly) return sympyStr(Poly.from(value.asExpr(), [value.gen]));
  if (value instanceof Expr || value instanceof Poly || value instanceof PolyMatrix) return sympyStr(value);
  return value;
}
