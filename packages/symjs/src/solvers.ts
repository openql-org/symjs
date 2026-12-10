// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * Entry point `@symjs/symjs/solvers`: algebraic equations, inequalities,
 * polynomial systems, recurrences and ordinary differential equations.
 * @module
 */

// every entry point brings the core with its registrations
import './core';
import { impl } from './core/nodes';
import type { ExprLike } from './core/nodes';
import { booleanAsSet } from './logic/boolalg';
import { EmptySet, Reals, type SetExpr } from './sets/sets';
import { asSet as asSetOf, periodicity as periodOf } from './solvers/inequalities';

export {
  linsolve,
  linsolveAugmented,
  solveLinearSystem,
  linearEqToMatrix,
  homogeneousOrder,
  periodicity,
  isIncreasing,
  isStrictlyIncreasing,
  isDecreasing,
  isStrictlyDecreasing,
  isMonotonic,
  rsolve,
  rsolveHyper,
  rsolvePoly,
  rsolveRatio,
} from './solvers/public';

export {
  solve,
  solveForSymbols,
  solveComplexComponents,
  solveRelation,
  solveVariables,
  isLinearSolveSystem,
  nonlinsolve as solveSystem,
  denoms,
  unrad,
  checksol,
  solveLinear,
  recastToSymbols,
  solveUndeterminedCoeffs,
  nsolve,
  detPerm,
  detMinor,
  detQuick,
  invQuick,
  solveLinearSystemLU,
} from './solvers/solve';
export type { NsolveOptions, SolveOptions, UnradOptions } from './solvers/solve';
export { nonlinsolve, substitution, domainCheck, linearCoeffs, solvesetReal, solvesetComplex, solvesetMulti, solveDecomposition, solvify, invertComplex, invertReal } from './solvers/solveset';
export { dsolveSystem, matrixExp as odeMatrixExp, canonicalOdes, linodesolveType, checkodesol, checksysodesol, subFuncDoit } from './solvers/odesystem';
export {
  diophantine,
  classifyDiop,
  diopSolve,
  diopLinear,
  baseSolutionLinear,
  diopUnivariate,
  diopQuadratic,
  diopDN,
  diopBfDN,
  cornacchia,
  equivalent,
  length,
  PQa,
  transformationToDN,
  transformationToNormal,
  findDN,
  diopTernaryQuadratic,
  parametrizeTernaryQuadratic,
  diopTernaryQuadraticNormal,
  sqfNormal,
  squareFactor,
  reconstruct,
  checkParam,
  partition as diopPartition,
  ldescent,
  descent,
  gaussianReduce,
  holzer,
  diopGeneralPythagorean,
  diopGeneralSumOfSquares,
  diopGeneralSumOfEvenPowers,
  primeAsSumOfTwoSquares,
  sumOfThreeSquares,
  sumOfFourSquares,
  powerRepresentation,
  sumOfSquares,
  DiophantineSolutionSet,
  DiophantineEquationType,
  Univariate,
  Linear,
  BinaryQuadratic,
  InhomogeneousTernaryQuadratic,
  HomogeneousTernaryQuadraticNormal,
  HomogeneousTernaryQuadratic,
  InhomogeneousGeneralQuadratic,
  HomogeneousGeneralQuadratic,
  GeneralSumOfSquares,
  GeneralPythagorean,
  CubicThue,
  GeneralSumOfEvenPowers,
} from './solvers/diophantine';
export type { DiophantineOptions, DiophantineSolveOptions, PowerRepresentationOptions } from './solvers/diophantine';
export { classifyOde } from './solvers/ode';
export { constantsimp, constantRenumber, odeSolSimplicity, solveIcs } from './solvers/odesimp';
export {
  dsolve,
  odeOrder,
  classifySysode,
} from './solvers/ode';
export type { DsolveOptions } from './solvers/ode';
export { infinitesimals, checkinfsol } from './solvers/liegroup';
export {
  solveset,
  solveUnivariateInequality,
  solvePolyInequality,
  solveRationalInequalities,
  solvePolyInequalities,
  reduceRationalInequalities,
  reduceInequalities,
  reduceAbsInequality,
  reduceAbsInequalities,
  singularities,
  stationaryPoints,
  isConvex,
  asExprSetPairs,
  notEmptyIn,
  piecewiseExclusive,
} from './solvers/inequalities';
export {
  factorSystem,
  factorSystemCond,
  factorSystemBool,
  factorSystemPoly,
  solveGeneric,
  solveBiquadratic,
  solvePolySystem,
  solveTriangulated,
} from './solvers/polysys';
export { SolveFailed } from './core/errors';
export {
} from './solvers/recurr';

// ---- deprecated names (kept during 0.x, removed in 1.0; see docs/api-policy.md) ----

import { asEquation as _asEquation_ } from './solvers/solve';
import { invertEquation as _invertEquation_ } from './solvers/solve';

/**
 * Separates the sides of an equation.
 *
 * @deprecated Internal; removed from the public API in 1.0.
 */
export const asEquation = _asEquation_;

/**
 * Isolates the part of an equation that depends on the unknown.
 *
 * @deprecated Internal; removed from the public API in 1.0.
 */
export const invertEquation = _invertEquation_;
export { pdsolve, classifyPde, checkpdesol, pdeSeparate, pdeSeparateAdd, pdeSeparateMul } from './solvers/pde';
export { decompogen, compogen } from './solvers/decompogen';
export { continuousDomain, functionRange, lcim, maximum, minimum } from './solvers/calculusutil';
export { lpmin, lpmax, linprog, showLinprog, UnboundedLPError, InfeasibleLPError } from './solvers/simplex';
export type { LPMatrixLike, LPBound, LPBounds } from './solvers/simplex';
export { bivariateType } from './solvers/bivariate';
export { SingleODEProblem, SingleODESolver, FirstLinear, getNumberedConstants, NthAlgebraic, ODEMatchError } from './solvers/ode/single';

/**
 * The real solution set of a univariate Boolean condition.
 *
 * @param input - The input expression.
 * @returns The set of real solutions.
 * @see SymPy `sympy.logic.boolalg.Boolean.as_set`
 * @example
 * ```ts
 * import { asSet } from '@symjs/symjs';
 *
 * asSet(false); // => EmptySet
 * asSet(true); // => UniversalSet
 * ```
 */
export function asSet(input: ExprLike | boolean): SetExpr {
  return booleanAsSet(input, asSetOf, periodOf, EmptySet, Reals);
}
impl.asSet = asSet;

export { linodesolve } from './solvers/linodesolve';
export type { LinodesolveOptions } from './solvers/linodesolve';

export { matchRiccati, valAtInf, checkNecessaryConds, limitAtInf, inverseTransformPoly, rationalLaurentSeries, constructCCase1, constructCCase2, constructCCase3, constructC, constructDCase4, constructDCase5, constructDCase6, constructD } from './solvers/ode/riccati';
export { linearOdeToMatrix, ODEOrderError, ODENonlinearError } from './solvers/odesystem';
