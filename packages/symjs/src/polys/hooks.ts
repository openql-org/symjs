// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import type { Expr, Sym } from '../core/nodes';
import type { Poly, PolynomialDomainOptions } from './sympoly';

/** Callbacks shared by polynomial and simplification modules. @internal */
export const polyHooks: {
  cancel?: (e: Expr) => Expr;
  cancelDomain?: (e: Expr, opts: PolynomialDomainOptions) => Expr;
  factorList?: (e: Expr) => [Expr, [Expr, number][]];
  quintic?: (e: Expr, x: Sym) => Expr[];
  cyclotomic?: (e: Expr, x: Sym) => Expr[];
  numericRoots?: (e: Expr, x: Sym) => Expr[];
  matchRootDomain?: (root: Expr, filter: 'Z' | 'Q' | 'I') => boolean;
  algebraicFactors?: (e: Expr, x: Sym) => readonly [Expr, number][];
  isPoly?: (v: unknown) => v is Poly;
  degreeList?: (e: Expr, gens: readonly Expr[]) => number[];
} = {};
