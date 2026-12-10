// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Extend module `@symjs/physics-quantum` (SymPy
 * sympy.physics.quantum). Depends only on the public API of `@symjs/symjs`.
 *
 * The gate matrices here are provisional; the module is to be replaced by a
 * port of sympy.physics.quantum.
 */

export * as gates from './gates';
export { Commutator } from './secondquant';
export { Tr } from './trace';
export { Wavefunction } from './state';
export { Wigner3j } from './wigner';
