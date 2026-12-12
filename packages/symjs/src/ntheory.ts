// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * Entry point `@symjs/symjs/ntheory`: number theory (SymPy
 * sympy.ntheory: primes and sieves, factorization, residues, congruences,
 * continued fractions, digits, partitions, ...).
 * @module
 */

// every entry point brings the core with its registrations
import './core';
// a symbolic residue is reduced with Mod
import './functions/mod';

export * from './ntheory/index';
