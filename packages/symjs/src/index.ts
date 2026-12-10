// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * Entry point of the base module `@symjs/symjs`: the whole computer
 * algebra system. Each feature area is also available as its own entry point
 * (`@symjs/symjs/core`, `/special`, `/simplify`, `/polys`, `/calculus`,
 * `/solvers`, `/sets`, `/matrices`, `/logic`, `/ntheory`, `/combinatorics`, `/utilities`,
 * `/tensor`, `/printing`, `/discrete`, `/algebras`, `/holonomic`, `/geometry`, `/vector`, `/stats`, `/categories`, `/crypto`, `/liealgebras`, `/codegen`) for smaller bundles. Domain-specific
 * extend modules are separate packages (packages/* in the repository).
 * @module
 */

export * from './core';
export * from './special';
export * from './simplify';
export * from './polys';
export * from './calculus';
export * from './solvers';
export * from './sets';
export * from './matrices';
export * from './logic';
export * from './ntheory';
export * from './combinatorics';
export * from './utilities';
export * from './tensor';
export * from './printing';
export * from './strategies';
export * from './unify';
export * from './discrete';
export * from './holonomic';
export { TransferFunction } from './control/transfer-function';
export * from './algebras';
// the manual integration rules of './calculus' take the names that strategies and unify also use for types
export { Rule, RewriteRule } from './calculus';
export * from './geometry';
export * from './vector';
export * from './stats';
export * from './crypto';
export * from './liealgebras';
export * from './codegen';
export { BooleanFunction } from './logic/boolalg';
export * from './physics/biomechanics/curve';
export type { PermutationLike } from './tensor';

export { SymObject, categoryObject, Morphism, IdentityMorphism, NamedMorphism, CompositeMorphism, Category, CategoryClass, Diagram } from './categories';
export type { DiagramInput, MorphismProperties } from './categories';

// the method forms of SymPy methods whose counterpart is a function (m.nullspace() is nullspace(m))
import './methods/forms';
import './parsing/sympifytext';
