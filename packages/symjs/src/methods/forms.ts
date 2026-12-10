// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file The method forms of SymPy methods whose symjs counterpart is a function: each method calls the
 * function with its object as the first argument (`m.nullspace()` is `nullspace(m)`). The root entry
 * loads this module; the functions remain the primary API. Functions are imported as fn_<name>: a name in a
 * module augmentation would otherwise resolve to the augmented module's export of the same name.
 */

import { Permutation } from '../combinatorics/permutations';
import { notFn } from '../logic/boolalg';
import { getn as fn_getn } from '../calculus';
import { atoms as fn_atoms, dummyEq as fn_dummyEq, hasFree as fn_hasFree, hasXfree as fn_hasXfree, rcall as fn_rcall } from '../core/methods';
import { match as fn_match } from '../core/public';
import { TupleNode } from '../core/containers';
import { replace as fn_replace } from '../core/match';
import { xreplace as fn_xreplace } from '../core/traverse';
import { factor as fn_factor } from '../polys/sympoly';
import { basicCompare as fn_compare } from '../core/compare';
import { isSame as fn_isSame } from '../core/methods';
import { fdiff as fn_fdiff } from '../calculus/diff';
import { doit as fn_doit } from '../calculus/doit';
import { asFiniteDifference as fn_asFiniteDifference } from '../calculus/finitediff';
import { UnevaluatedExpr } from '../core/classes';
import { modInverse } from '../core/numberutils';
import { inverse as fn_inverse } from '../core/inverse';
import { argsCnc as fn_argsCnc, asCoeffAdd as fn_asCoeffAdd, asCoeffExponent as fn_asCoeffExponent, asCoefficientsDict as fn_asCoefficientsDict, asContentPrimitive as fn_asContentPrimitive, asDummy as fn_asDummy, asExpr as fn_asExpr, asIndependent as fn_asIndependent, asNumerDenom as fn_asNumerDenom, asPowersDict as fn_asPowersDict, asRealImag as fn_asRealImag, asTerms as fn_asTerms, asTwoTerms as fn_asTwoTerms, copy as fn_copy, isAlgebraicExpr as fn_isAlgebraicExpr, isConstant as fn_isConstant, isPolynomial as fn_isPolynomial, isRationalFunction as fn_isRationalFunction, normal as fn_normal, nseries as fn_nseries, primitive as fn_primitive, removeO as fn_removeO } from '../core/methods';
import { Add, Derivative, Expr, Float, isNum, Integral, Rel, Limit, Mul, Order, Piecewise, Pow, Sym, Wild, WildFunction } from '../core/nodes';
import { sympify, asBaseExp as fn_asBaseExp, couldExtractMinusSign as fn_couldExtractMinusSign } from '../core/ops';
import { asCoefficient as fn_asCoefficient, extractAdditively as fn_extractAdditively, extractMultiplicatively as fn_extractMultiplicatively, getO as fn_getO, isMeromorphic as fn_isMeromorphic, matches as fn_matches } from '../core/public';
import { not } from '../core/boolalg';
import { AppliedPredicate, refine as fn_refine, type Assumption } from '../core/refine';
import { SubsNode } from '../core/subsnode';
import type { NoMatchResult } from '../core/truth';
import type { TransformResult } from '../integrals/transforms/base';
import { extractBranchFactor as fn_extractBranchFactor } from '../functions/elementary/complexes';
import { piecewiseIntegrate as fn_piecewiseIntegrate } from '../integrals/integrate';
import { asSum as fn_asSum, principalValue as fn_principalValue } from '../integrals/transform';
import { CosineTransform } from '../integrals/transforms/fourier';
import { toNnf as fn_toNnf } from '../logic/normalforms';
import { toDM as fn_toDM } from '../matrices/domainmatrix';
import { fromIndexSummation as fn_fromIndexSummation } from '../matrices/expressions/indexsum';
import { ImmutableMatrixNode, MatrixExpr, per as fn_per } from '../matrices/expressions/matexpr';
import { analyticFunc as fn_analyticFunc, cholesky as fn_cholesky, choleskySolve as fn_choleskySolve, columnspace as fn_columnspace, conditionNumber as fn_conditionNumber, cramerSolve as fn_cramerSolve, cross as fn_cross, diagonalSolve as fn_diagonalSolve, diagonalize as fn_diagonalize, dot as fn_dot, echelonForm as fn_echelonForm, eigenvects as fn_eigenvects, gaussJordanSolve as fn_gaussJordanSolve, invMod as fn_invMod, inverseADJ as fn_inverseADJ, inverseBLOCK as fn_inverseBLOCK, inverseCH as fn_inverseCH, inverseGE as fn_inverseGE, inverseLDL as fn_inverseLDL, inverseLU as fn_inverseLU, inverseQR as fn_inverseQR, isDiagonalizable as fn_isDiagonalizable, jacobian as fn_jacobian, jordanForm as fn_jordanForm, ldl as fn_ldl, leftEigenvects as fn_leftEigenvects, lowerTriangularSolve as fn_lowerTriangularSolve, luDecomposition as fn_luDecomposition, matrixExp as fn_matrixExp, matrixLog as fn_matrixLog, matrixSolve as fn_matrixSolve, norm as fn_norm, normalized as fn_normalized, nullspace as fn_nullspace, permuteCols as fn_permuteCols, permuteRows as fn_permuteRows, pinv as fn_pinv, pinvSolve as fn_pinvSolve, qrDecomposition as fn_qrDecomposition, rank as fn_rank, rankDecomposition as fn_rankDecomposition, rowspace as fn_rowspace, rrefRhs as fn_rrefRhs, singularValues as fn_singularValues, solveLeastSquares as fn_solveLeastSquares, upperTriangularSolve as fn_upperTriangularSolve } from '../matrices/linalg';
import { Matrix } from '../matrices/matrix';
import { berkowitz as fn_berkowitz, berkowitzEigenvals as fn_berkowitzEigenvals, berkowitzMinors as fn_berkowitzMinors, bidiagonalDecomposition as fn_bidiagonalDecomposition, bidiagonalize as fn_bidiagonalize, connectedComponentsDecomposition as fn_connectedComponentsDecomposition, dual as fn_dual, elementaryColOp as fn_elementaryColOp, elementaryRowOp as fn_elementaryRowOp, getDiagBlocks as fn_getDiagBlocks, iterItems as fn_iterItems, iterValues as fn_iterValues, jordanCell as fn_jordanCell, jordanCells as fn_jordanCells, key2bounds as fn_key2bounds, key2ij as fn_key2ij, lll as fn_lll, lllTransform as fn_lllTransform, permuteBkwd as fn_permuteBkwd, permuteFwd as fn_permuteFwd, printNonzero as fn_printNonzero, singularValueDecomposition as fn_singularValueDecomposition, stronglyConnectedComponentsDecomposition as fn_stronglyConnectedComponentsDecomposition, table as fn_table, upperHessenbergDecomposition as fn_upperHessenbergDecomposition } from '../matrices/more';
import { epsilonEq as fn_epsilonEq } from '../numeric/comparison';
import { nsimplify as fn_nsimplify } from '../numeric/nfloat';
import { round as fn_round } from '../numeric/round';
import { apart as fn_apart } from '../polys/partfrac';
import { Poly, asPoly as fn_asPoly, invert as fn_invert } from '../polys/sympoly';
import { asOrderedFactors as fn_asOrderedFactors, asOrderedTerms as fn_asOrderedTerms, classKey as fn_classKey, sortKey as fn_sortKey } from '../printing/sortkey';
import { fps as fn_fps, type FormalPowerSeries } from '../series/formal';
import { fourierSeries as fn_fourierSeries, type FourierSeries } from '../series/fourier';
import { asExprVariables as fn_asExprVariables, asLeadingTerm as fn_asLeadingTerm, aseries as fn_aseries, extractLeadingOrder as fn_extractLeadingOrder, leadterm as fn_leadterm, taylorTerm as fn_taylorTerm } from '../series/series';
import { isSubset as fn_isSubset } from '../sets';
import { isDisjoint as fn_isDisjoint, isProperSubset as fn_isProperSubset, isProperSuperset as fn_isProperSuperset } from '../sets';
import { ConditionSet, FiniteSet, Interval, ProductSetNode, Range, SetExpr, SymmetricDifferenceNode, asRelational as fn_asRelational, complement as fn_complement, symmetricDifference as fn_symmetricDifference, union as fn_union } from '../sets/sets';
import { combsimp as fn_combsimp, gammasimp as fn_gammasimp } from '../simplify/gammasimp';
import { powsimp as fn_powsimp } from '../simplify/powsimp';
import { collect as fn_collect, type CollectOptions } from '../simplify/radsimp';
import { cancel as fn_cancel, ratsimp as fn_ratsimp, together as fn_together } from '../simplify/rational';
import { radsimp as fn_radsimp } from '../simplify/sqrtdenest';
import { trigsimp as fn_trigsimp } from '../simplify/trigsimp';
import { asSet as fn_asSet } from '../solvers';
import { asExprSetPairs as fn_asExprSetPairs } from '../solvers/inequalities';
import { CurlNode, DivergenceNode, GradientNode, LaplacianNode } from '../vector/operators';
import { DotNode } from '../vector/vector';

/** The parameters of a function after its first one. */
type Rest<F> = F extends (self: never, ...args: infer A) => unknown ? A : never;

function defineMethods(cls: { prototype: object }, methods: Readonly<Record<string, (...args: never[]) => unknown>>): void {
  for (const [name, f] of Object.entries(methods)) {
    Object.defineProperty(cls.prototype, name, {
      value: function (this: unknown, ...args: unknown[]): unknown { return Reflect.apply(f, undefined, [this, ...args]); },
      writable: true, configurable: true,
    });
  }
}

declare module '../core/classes' {
  interface UnevaluatedExpr {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
}

declare module '../core/nodes' {
  interface Add {
      /**
       * The method form of {@link asTwoTerms}, with this object as the first argument.
       * @see SymPy `sympy.core.add.Add.as_two_terms`
       */
      asTwoTerms(...args: Rest<typeof fn_asTwoTerms>): ReturnType<typeof fn_asTwoTerms>;
      /**
       * The method form of {@link classKey}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.class_key`
       */
      classKey(...args: Rest<typeof fn_classKey>): ReturnType<typeof fn_classKey>;
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
      /**
       * The method form of {@link extractLeadingOrder}, with this object as the first argument.
       * @see SymPy `sympy.core.add.Add.extract_leading_order`
       */
      extractLeadingOrder(...args: Rest<typeof fn_extractLeadingOrder>): ReturnType<typeof fn_extractLeadingOrder>;
      /**
       * The method form of {@link matches}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.matches`
       */
      matches(...args: Rest<typeof fn_matches>): ReturnType<typeof fn_matches>;
  }
  interface Derivative {
      /**
       * The method form of {@link asFiniteDifference}, with this object as the first argument.
       * @see SymPy `sympy.core.function.Derivative.as_finite_difference`
       */
      asFiniteDifference(...args: Rest<typeof fn_asFiniteDifference>): ReturnType<typeof fn_asFiniteDifference>;
  }
  interface Expr {
      /** Compare in SymPy's canonical ordering. @see SymPy `sympy.core.basic.Basic.compare` */
      compare(other: Expr): number;
      /** Compare structure and numeric types. @see SymPy `sympy.core.basic.Basic.is_same` */
      isSame(...args: Rest<typeof fn_isSame>): ReturnType<typeof fn_isSame>;
      /** Evaluate deferred operations in the expression. @see SymPy `sympy.core.basic.Basic.doit` */
      doit(): TransformResult;
      /** Collect atoms, optionally filtered by type. @see SymPy `sympy.core.basic.Basic.atoms` */
      atoms(predicate: (atom: Expr) => boolean): Iterable<Expr | number>;
      atoms(...args: Rest<typeof fn_atoms>): Iterable<Expr | number>;
      /** Match a wildcard pattern. @see SymPy `sympy.core.basic.Basic.match` */
      match(...args: Rest<typeof fn_match>): ReturnType<typeof fn_match>;
      /** Match this pattern against another expression. @see SymPy `sympy.core.basic.Basic.matches` */
      matches(expr: ExprLike): Map<Expr, Expr> | NoMatchResult;
      /** Factor the expression. @see SymPy `sympy.core.expr.Expr.factor` */
      factor(...args: Rest<typeof fn_factor>): ReturnType<typeof fn_factor>;
      /** Rename bound variables without capture. @see SymPy `sympy.core.basic.Basic.as_dummy` */
      asDummy(...args: Rest<typeof fn_asDummy>): ReturnType<typeof fn_asDummy>;
      /** Compare up to dummy-variable renaming. @see SymPy `sympy.core.basic.Basic.dummy_eq` */
      dummyEq(...args: Rest<typeof fn_dummyEq>): ReturnType<typeof fn_dummyEq>;
      /** Test free occurrence. @see SymPy `sympy.core.basic.Basic.has_free` */
      hasFree(...args: Rest<typeof fn_hasFree>): ReturnType<typeof fn_hasFree>;
      /** Test exact free subexpressions. @see SymPy `sympy.core.basic.Basic.has_xfree` */
      hasXfree(...args: Rest<typeof fn_hasXfree>): ReturnType<typeof fn_hasXfree>;
      /** Recursively apply callable subexpressions. @see SymPy `sympy.core.basic.Basic.rcall` */
      rcall(...args: Rest<typeof fn_rcall>): ExprLike;
      /** Replace matching subexpressions. @see SymPy `sympy.core.basic.Basic.replace` */
      replace(...args: Rest<typeof fn_replace>): ReturnType<typeof fn_replace>;
      /** Replace exact subtrees simultaneously. @see SymPy `sympy.core.basic.Basic.xreplace` */
      xreplace(...args: Rest<typeof fn_xreplace>): ReturnType<typeof fn_xreplace>;
      /**
       * The method form of {@link fdiff}, with this object as the first argument.
       * @see SymPy `sympy.core.function.Function.fdiff`
       */
      fdiff(...args: Rest<typeof fn_fdiff>): ReturnType<typeof fn_fdiff>;
      /**
       * The method form of {@link apart}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.apart`
       */
      apart(...args: Rest<typeof fn_apart>): ReturnType<typeof fn_apart>;
      /**
       * The method form of {@link argsCnc}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.args_cnc`
       */
      argsCnc(...args: Rest<typeof fn_argsCnc>): ReturnType<typeof fn_argsCnc>;
      /**
       * The method form of {@link asBaseExp}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_base_exp`
       */
      asBaseExp(...args: Rest<typeof fn_asBaseExp>): ReturnType<typeof fn_asBaseExp>;
      /**
       * The method form of {@link asCoeffExponent}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_coeff_exponent`
       */
      asCoeffExponent(...args: Rest<typeof fn_asCoeffExponent>): ReturnType<typeof fn_asCoeffExponent>;
      /**
       * The method form of {@link asCoefficient}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_coefficient`
       */
      asCoefficient(...args: Rest<typeof fn_asCoefficient>): ReturnType<typeof fn_asCoefficient>;
      /**
       * The method form of {@link asCoefficientsDict}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_coefficients_dict`
       */
      asCoefficientsDict(...args: Rest<typeof fn_asCoefficientsDict>): ReturnType<typeof fn_asCoefficientsDict>;
      /**
       * The method form of {@link asContentPrimitive}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_content_primitive`
       */
      asContentPrimitive(...args: Rest<typeof fn_asContentPrimitive>): ReturnType<typeof fn_asContentPrimitive>;
      /**
       * The method form of {@link asExpr}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_expr`
       */
      asExpr(...args: Rest<typeof fn_asExpr>): ReturnType<typeof fn_asExpr>;
      /**
       * The method form of {@link asIndependent}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_independent`
       */
      asIndependent(...args: Rest<typeof fn_asIndependent>): ReturnType<typeof fn_asIndependent>;
      /**
       * The method form of {@link asLeadingTerm}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_leading_term`
       */
      asLeadingTerm(...args: Rest<typeof fn_asLeadingTerm>): ReturnType<typeof fn_asLeadingTerm>;
      /**
       * The method form of {@link asNumerDenom}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_numer_denom`
       */
      asNumerDenom(...args: Rest<typeof fn_asNumerDenom>): ReturnType<typeof fn_asNumerDenom>;
      /**
       * The method form of {@link asOrderedFactors}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_ordered_factors`
       */
      asOrderedFactors(...args: Rest<typeof fn_asOrderedFactors>): ReturnType<typeof fn_asOrderedFactors>;
      /**
       * The method form of {@link asOrderedTerms}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_ordered_terms`
       */
      asOrderedTerms(...args: Rest<typeof fn_asOrderedTerms>): ReturnType<typeof fn_asOrderedTerms>;
      /**
       * The method form of {@link asPoly}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_poly`
       */
      asPoly(...args: Rest<typeof fn_asPoly>): ReturnType<typeof fn_asPoly>;
      /**
       * The method form of {@link asPowersDict}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_powers_dict`
       */
      asPowersDict(...args: Rest<typeof fn_asPowersDict>): ReturnType<typeof fn_asPowersDict>;
      /**
       * The method form of {@link asRealImag}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_real_imag`
       */
      asRealImag(...args: Rest<typeof fn_asRealImag>): ReturnType<typeof fn_asRealImag>;
      /**
       * The method form of {@link asTerms}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_terms`
       */
      asTerms(...args: Rest<typeof fn_asTerms>): ReturnType<typeof fn_asTerms>;
      /**
       * The method form of {@link aseries}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.aseries`
       */
      aseries(...args: Rest<typeof fn_aseries>): ReturnType<typeof fn_aseries>;
      /**
       * The method form of {@link cancel}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.cancel`
       */
      cancel(...args: Rest<typeof fn_cancel>): ReturnType<typeof fn_cancel>;
      /**
       * The method form of {@link collect}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.collect`
       */
      collect(syms: readonly Expr[] | Expr, opts: CollectOptions & { evaluate: false }): Map<Expr, Expr>;
      collect(syms: readonly Expr[] | Expr, opts?: CollectOptions & { evaluate?: true }): Expr;
      /**
       * The method form of {@link combsimp}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.combsimp`
       */
      combsimp(...args: Rest<typeof fn_combsimp>): ReturnType<typeof fn_combsimp>;
      /**
       * The method form of {@link couldExtractMinusSign}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.could_extract_minus_sign`
       */
      couldExtractMinusSign(...args: Rest<typeof fn_couldExtractMinusSign>): ReturnType<typeof fn_couldExtractMinusSign>;
      /**
       * The method form of {@link extractAdditively}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.extract_additively`
       */
      extractAdditively(...args: Rest<typeof fn_extractAdditively>): ReturnType<typeof fn_extractAdditively>;
      /**
       * The method form of {@link extractBranchFactor}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.extract_branch_factor`
       */
      extractBranchFactor(...args: Rest<typeof fn_extractBranchFactor>): ReturnType<typeof fn_extractBranchFactor>;
      /**
       * The method form of {@link extractMultiplicatively}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.extract_multiplicatively`
       */
      extractMultiplicatively(...args: Rest<typeof fn_extractMultiplicatively>): ReturnType<typeof fn_extractMultiplicatively>;
      /**
       * The method form of {@link fourierSeries}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.fourier_series`
       */
      fourierSeries(x: Sym, limits?: readonly [ExprLike, ExprLike]): FourierSeries;
      fourierSeries(x: undefined, limits?: readonly [ExprLike, ExprLike]): Expr;
      /**
       * The method form of {@link fps}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.fps`
       */
      fps(x: Sym, x0?: ExprLike, direction?: '+' | '-'): FormalPowerSeries;
      fps(): FormalPowerSeries | Expr;
      fps(x: Sym | undefined, x0: ExprLike, direction: '+' | '-', options: { rational?: boolean; hyper?: boolean }): Expr;
      /**
       * The method form of {@link gammasimp}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.gammasimp`
       */
      gammasimp(...args: Rest<typeof fn_gammasimp>): ReturnType<typeof fn_gammasimp>;
      /**
       * The method form of {@link getO}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.getO`
       */
      getO(...args: Rest<typeof fn_getO>): ReturnType<typeof fn_getO>;
      /**
       * The method form of {@link getn}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.getn`
       */
      getn(...args: Rest<typeof fn_getn>): ReturnType<typeof fn_getn>;
      /**
       * The method form of {@link invert}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.invert`
       */
      invert(this: Permutation): Permutation;
      invert(this: Sym | Rel | AppliedPredicate): Expr;
      invert(...args: Rest<typeof fn_invert>): ReturnType<typeof fn_invert>;
      /**
       * The method form of {@link isAlgebraicExpr}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.is_algebraic_expr`
       */
      isAlgebraicExpr(...args: Rest<typeof fn_isAlgebraicExpr>): ReturnType<typeof fn_isAlgebraicExpr>;
      /**
       * The method form of {@link isConstant}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.is_constant`
       */
      isConstant(...args: Rest<typeof fn_isConstant>): ReturnType<typeof fn_isConstant>;
      /**
       * The method form of {@link isMeromorphic}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.is_meromorphic`
       */
      isMeromorphic(...args: Rest<typeof fn_isMeromorphic>): ReturnType<typeof fn_isMeromorphic>;
      /**
       * The method form of {@link isPolynomial}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.is_polynomial`
       */
      isPolynomial(...args: Rest<typeof fn_isPolynomial>): ReturnType<typeof fn_isPolynomial>;
      /**
       * The method form of {@link isRationalFunction}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.is_rational_function`
       */
      isRationalFunction(...args: Rest<typeof fn_isRationalFunction>): ReturnType<typeof fn_isRationalFunction>;
      /**
       * The method form of {@link leadterm}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.leadterm`
       */
      leadterm(...args: Rest<typeof fn_leadterm>): ReturnType<typeof fn_leadterm>;
      /**
       * The method form of {@link normal}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.normal`
       */
      normal(...args: Rest<typeof fn_normal>): ReturnType<typeof fn_normal>;
      /**
       * The method form of {@link nseries}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.nseries`
       */
      nseries(...args: Rest<typeof fn_nseries>): ReturnType<typeof fn_nseries>;
      /**
       * The method form of {@link nsimplify}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.nsimplify`
       */
      nsimplify(...args: Rest<typeof fn_nsimplify>): ReturnType<typeof fn_nsimplify>;
      /**
       * The method form of {@link powsimp}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.powsimp`
       */
      powsimp(...args: Rest<typeof fn_powsimp>): ReturnType<typeof fn_powsimp>;
      /**
       * The method form of {@link primitive}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.primitive`
       */
      primitive(...args: Rest<typeof fn_primitive>): ReturnType<typeof fn_primitive>;
      /**
       * The method form of {@link radsimp}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.radsimp`
       */
      radsimp(...args: Rest<typeof fn_radsimp>): ReturnType<typeof fn_radsimp>;
      /**
       * The method form of {@link ratsimp}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.ratsimp`
       */
      ratsimp(...args: Rest<typeof fn_ratsimp>): ReturnType<typeof fn_ratsimp>;
      /**
       * The method form of {@link removeO}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.removeO`
       */
      removeO(...args: Rest<typeof fn_removeO>): ReturnType<typeof fn_removeO>;
      /**
       * The method form of {@link round}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.round`
       */
      round(...args: Rest<typeof fn_round>): ReturnType<typeof fn_round>;
      /**
       * The method form of {@link sortKey}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.sort_key`
       */
      sortKey(...args: Rest<typeof fn_sortKey>): ReturnType<typeof fn_sortKey>;
      /**
       * The method form of {@link taylorTerm}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.taylor_term`
       */
      taylorTerm(...args: Rest<typeof fn_taylorTerm>): ReturnType<typeof fn_taylorTerm>;
      /**
       * The method form of {@link together}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.together`
       */
      together(...args: Rest<typeof fn_together>): ReturnType<typeof fn_together>;
      /**
       * The method form of {@link trigsimp}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.trigsimp`
       */
      trigsimp(...args: Rest<typeof fn_trigsimp>): ReturnType<typeof fn_trigsimp>;
  }
  interface Float {
      /**
       * The method form of {@link asCoeffAdd}, with this object as the first argument.
       * @see SymPy `sympy.core.expr.Expr.as_coeff_Add`
       */
      asCoeffAdd(...args: Rest<typeof fn_asCoeffAdd>): ReturnType<typeof fn_asCoeffAdd>;
      /**
       * The method form of {@link classKey}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.class_key`
       */
      classKey(...args: Rest<typeof fn_classKey>): ReturnType<typeof fn_classKey>;
      /**
       * The method form of {@link epsilonEq}, with this object as the first argument.
       * @see SymPy `sympy.core.numbers.Float.epsilon_eq`
       */
      epsilonEq(...args: Rest<typeof fn_epsilonEq>): ReturnType<typeof fn_epsilonEq>;
  }
  interface Integral {
      /**
       * The method form of {@link asSum}, with this object as the first argument.
       * @see SymPy `sympy.integrals.integrals.Integral.as_sum`
       */
      asSum(...args: Rest<typeof fn_asSum>): ReturnType<typeof fn_asSum>;
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(options?: { manual?: boolean }): Expr;
      /**
       * The method form of {@link principalValue}, with this object as the first argument.
       * @see SymPy `sympy.integrals.integrals.Integral.principal_value`
       */
      principalValue(...args: Rest<typeof fn_principalValue>): ReturnType<typeof fn_principalValue>;
  }
  interface Limit {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
  interface Mul {
      /**
       * The method form of {@link asTwoTerms}, with this object as the first argument.
       * @see SymPy `sympy.core.add.Add.as_two_terms`
       */
      asTwoTerms(...args: Rest<typeof fn_asTwoTerms>): ReturnType<typeof fn_asTwoTerms>;
      /**
       * The method form of {@link classKey}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.class_key`
       */
      classKey(...args: Rest<typeof fn_classKey>): ReturnType<typeof fn_classKey>;
      /**
       * The method form of {@link matches}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.matches`
       */
      matches(...args: Rest<typeof fn_matches>): ReturnType<typeof fn_matches>;
  }
  interface Order {
      /**
       * The method form of {@link asExprVariables}, with this object as the first argument.
       * @see SymPy `sympy.series.order.Order.as_expr_variables`
       */
      asExprVariables(...args: Rest<typeof fn_asExprVariables>): ReturnType<typeof fn_asExprVariables>;
  }
  interface Piecewise {
      /**
       * The method form of {@link asExprSetPairs}, with this object as the first argument.
       * @see SymPy `sympy.functions.elementary.piecewise.Piecewise.as_expr_set_pairs`
       */
      asExprSetPairs(...args: Rest<typeof fn_asExprSetPairs>): ReturnType<typeof fn_asExprSetPairs>;
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
      /**
       * The method form of {@link piecewiseIntegrate}, with this object as the first argument.
       * @see SymPy `sympy.functions.elementary.piecewise.Piecewise.piecewise_integrate`
       */
      piecewiseIntegrate(...args: Rest<typeof fn_piecewiseIntegrate>): ReturnType<typeof fn_piecewiseIntegrate>;
  }
  interface Pow {
      /**
       * The method form of {@link classKey}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.class_key`
       */
      classKey(...args: Rest<typeof fn_classKey>): ReturnType<typeof fn_classKey>;
      /**
       * The method form of {@link inverse}, with this object as the first argument.
       * @see SymPy `sympy.matrices.expressions.matexpr.MatrixExpr.inverse`
       */
      inverse(...args: Rest<typeof fn_inverse>): ReturnType<typeof fn_inverse>;
      /**
       * The method form of {@link matches}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.matches`
       */
      matches(...args: Rest<typeof fn_matches>): ReturnType<typeof fn_matches>;
  }
  interface Sym {
      /**
       * The method form of {@link asDummy}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.as_dummy`
       */
      asDummy(...args: Rest<typeof fn_asDummy>): ReturnType<typeof fn_asDummy>;
      /**
       * The method form of {@link asSet}, with this object as the first argument.
       * @see SymPy `sympy.logic.boolalg.Boolean.as_set`
       */
      asSet(...args: Rest<typeof fn_asSet>): ReturnType<typeof fn_asSet>;
  }
  interface Wild {
      /**
       * The method form of {@link matches}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.matches`
       */
      matches(...args: Rest<typeof fn_matches>): ReturnType<typeof fn_matches>;
  }
  interface WildFunction {
      /**
       * The method form of {@link matches}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.matches`
       */
      matches(...args: Rest<typeof fn_matches>): ReturnType<typeof fn_matches>;
  }
}

declare module '../core/refine' {
  interface AppliedPredicate {
      /**
       * The method form of {@link asSet}, with this object as the first argument.
       * @see SymPy `sympy.logic.boolalg.Boolean.as_set`
       */
      asSet(...args: Rest<typeof fn_asSet>): ReturnType<typeof fn_asSet>;
      /**
       * The method form of {@link toNnf}, with this object as the first argument.
       * @see SymPy `sympy.logic.boolalg.Boolean.to_nnf`
       */
      toNnf(...args: Rest<typeof fn_toNnf>): ReturnType<typeof fn_toNnf>;
  }
}

declare module '../core/subsnode' {
  interface SubsNode {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
}

declare module '../integrals/transforms/fourier' {
  interface CosineTransform {
      /**
       * The method form of {@link classKey}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.class_key`
       */
      classKey(...args: Rest<typeof fn_classKey>): ReturnType<typeof fn_classKey>;
      /**
       * The method form of {@link fdiff}, with this object as the first argument.
       * @see SymPy `sympy.core.function.Function.fdiff`
       */
      fdiff(...args: Rest<typeof fn_fdiff>): ReturnType<typeof fn_fdiff>;
  }
}

declare module '../matrices/expressions/matexpr' {
  interface ImmutableMatrixNode {
      /**
       * The method form of {@link copy}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.copy`
       */
      copy(...args: Rest<typeof fn_copy>): ReturnType<typeof fn_copy>;
      /**
       * The method form of {@link cross}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.cross`
       */
      cross(b: Matrix): Matrix;
      /**
       * The method form of {@link jordanCell}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.jordan_cell`
       */
      jordanCell(...args: Rest<typeof fn_jordanCell>): ReturnType<typeof fn_jordanCell>;
  }
  interface MatrixExpr {
      /**
       * The method form of {@link fromIndexSummation}, with this object as the first argument.
       * @see SymPy `sympy.matrices.expressions.matexpr.MatrixExpr.from_index_summation`
       */
      fromIndexSummation(...args: Rest<typeof fn_fromIndexSummation>): ReturnType<typeof fn_fromIndexSummation>;
  }
}

declare module '../matrices/matrix' {
  interface Matrix {
      /**
       * The method form of {@link ldl}, with this object as the first argument.
       * @see SymPy `sympy.matrices.dense.DenseMatrix.LDLdecomposition`
       */
      LDLdecomposition(...args: Rest<typeof fn_ldl>): ReturnType<typeof fn_ldl>;
      /**
       * The method form of {@link luDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockMatrix.LUdecomposition`
       */
      LUdecomposition(...args: Rest<typeof fn_luDecomposition>): ReturnType<typeof fn_luDecomposition>;
      /**
       * The method form of {@link qrDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.QRdecomposition`
       */
      QRdecomposition(...args: Rest<typeof fn_qrDecomposition>): ReturnType<typeof fn_qrDecomposition>;
      /**
       * The method form of {@link analyticFunc}, with this object as the first argument.
       * @see SymPy `sympy.matrices.immutable.ImmutableRepMatrix.analytic_func`
       */
      analyticFunc(...args: Rest<typeof fn_analyticFunc>): ReturnType<typeof fn_analyticFunc>;
      /**
       * The method form of {@link berkowitz}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.berkowitz`
       */
      berkowitz(...args: Rest<typeof fn_berkowitz>): ReturnType<typeof fn_berkowitz>;
      /**
       * The method form of {@link berkowitzEigenvals}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.berkowitz_eigenvals`
       */
      berkowitzEigenvals(...args: Rest<typeof fn_berkowitzEigenvals>): ReturnType<typeof fn_berkowitzEigenvals>;
      /**
       * The method form of {@link berkowitzMinors}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.berkowitz_minors`
       */
      berkowitzMinors(...args: Rest<typeof fn_berkowitzMinors>): ReturnType<typeof fn_berkowitzMinors>;
      /**
       * The method form of {@link bidiagonalDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.bidiagonal_decomposition`
       */
      bidiagonalDecomposition(...args: Rest<typeof fn_bidiagonalDecomposition>): ReturnType<typeof fn_bidiagonalDecomposition>;
      /**
       * The method form of {@link bidiagonalize}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.bidiagonalize`
       */
      bidiagonalize(...args: Rest<typeof fn_bidiagonalize>): ReturnType<typeof fn_bidiagonalize>;
      /**
       * The method form of {@link cholesky}, with this object as the first argument.
       * @see SymPy `sympy.matrices.dense.DenseMatrix.cholesky`
       */
      cholesky(...args: Rest<typeof fn_cholesky>): ReturnType<typeof fn_cholesky>;
      /**
       * The method form of {@link choleskySolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.cholesky_solve`
       */
      choleskySolve(...args: Rest<typeof fn_choleskySolve>): ReturnType<typeof fn_choleskySolve>;
      /**
       * The method form of {@link columnspace}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.columnspace`
       */
      columnspace(...args: Rest<typeof fn_columnspace>): ReturnType<typeof fn_columnspace>;
      /**
       * The method form of {@link conditionNumber}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.condition_number`
       */
      conditionNumber(...args: Rest<typeof fn_conditionNumber>): ReturnType<typeof fn_conditionNumber>;
      /**
       * The method form of {@link connectedComponentsDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.connected_components_decomposition`
       */
      connectedComponentsDecomposition(...args: Rest<typeof fn_connectedComponentsDecomposition>): ReturnType<typeof fn_connectedComponentsDecomposition>;
      /**
       * The method form of {@link cramerSolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.cramer_solve`
       */
      cramerSolve(...args: Rest<typeof fn_cramerSolve>): ReturnType<typeof fn_cramerSolve>;
      /**
       * The method form of {@link diagonalSolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.diagonal_solve`
       */
      diagonalSolve(...args: Rest<typeof fn_diagonalSolve>): ReturnType<typeof fn_diagonalSolve>;
      /**
       * The method form of {@link diagonalize}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.diagonalize`
       */
      diagonalize(...args: Rest<typeof fn_diagonalize>): ReturnType<typeof fn_diagonalize>;
      /**
       * The method form of {@link dot}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.dot`
       */
      dot(...args: Rest<typeof fn_dot>): ReturnType<typeof fn_dot>;
      /**
       * The method form of {@link dual}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.dual`
       */
      dual(...args: Rest<typeof fn_dual>): ReturnType<typeof fn_dual>;
      /**
       * The method form of {@link echelonForm}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.echelon_form`
       */
      echelonForm(...args: Rest<typeof fn_echelonForm>): ReturnType<typeof fn_echelonForm>;
      /**
       * The method form of {@link eigenvects}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.eigenvects`
       */
      eigenvects(...args: Rest<typeof fn_eigenvects>): ReturnType<typeof fn_eigenvects>;
      /**
       * The method form of {@link elementaryColOp}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.elementary_col_op`
       */
      elementaryColOp(...args: Rest<typeof fn_elementaryColOp>): ReturnType<typeof fn_elementaryColOp>;
      /**
       * The method form of {@link elementaryRowOp}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.elementary_row_op`
       */
      elementaryRowOp(...args: Rest<typeof fn_elementaryRowOp>): ReturnType<typeof fn_elementaryRowOp>;
      /**
       * The method form of {@link matrixExp}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.exp`
       */
      exp(...args: Rest<typeof fn_matrixExp>): ReturnType<typeof fn_matrixExp>;
      /**
       * The method form of {@link gaussJordanSolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.gauss_jordan_solve`
       */
      gaussJordanSolve(b: Matrix, opts: { freevar: true }): [Matrix, Matrix, number[]];
      gaussJordanSolve(b: Matrix, opts?: { freevar?: false }): [Matrix, Matrix];
      /**
       * The method form of {@link getDiagBlocks}, with this object as the first argument.
       * @see SymPy `sympy.matrices.expressions.blockmatrix.BlockDiagMatrix.get_diag_blocks`
       */
      getDiagBlocks(...args: Rest<typeof fn_getDiagBlocks>): ReturnType<typeof fn_getDiagBlocks>;
      /**
       * The method form of {@link invMod}, with this object as the first argument.
       * @see SymPy `sympy.matrices.repmatrix.RepMatrix.inv_mod`
       */
      invMod(...args: Rest<typeof fn_invMod>): ReturnType<typeof fn_invMod>;
      /**
       * The method form of {@link inverseADJ}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.inverse_ADJ`
       */
      inverseADJ(...args: Rest<typeof fn_inverseADJ>): ReturnType<typeof fn_inverseADJ>;
      /**
       * The method form of {@link inverseBLOCK}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.inverse_BLOCK`
       */
      inverseBLOCK(...args: Rest<typeof fn_inverseBLOCK>): ReturnType<typeof fn_inverseBLOCK>;
      /**
       * The method form of {@link inverseCH}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.inverse_CH`
       */
      inverseCH(...args: Rest<typeof fn_inverseCH>): ReturnType<typeof fn_inverseCH>;
      /**
       * The method form of {@link inverseGE}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.inverse_GE`
       */
      inverseGE(...args: Rest<typeof fn_inverseGE>): ReturnType<typeof fn_inverseGE>;
      /**
       * The method form of {@link inverseLDL}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.inverse_LDL`
       */
      inverseLDL(...args: Rest<typeof fn_inverseLDL>): ReturnType<typeof fn_inverseLDL>;
      /**
       * The method form of {@link inverseLU}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.inverse_LU`
       */
      inverseLU(...args: Rest<typeof fn_inverseLU>): ReturnType<typeof fn_inverseLU>;
      /**
       * The method form of {@link inverseQR}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.inverse_QR`
       */
      inverseQR(...args: Rest<typeof fn_inverseQR>): ReturnType<typeof fn_inverseQR>;
      /**
       * The method form of {@link isDiagonalizable}, with this object as the first argument.
       * @see SymPy `sympy.matrices.immutable.ImmutableRepMatrix.is_diagonalizable`
       */
      isDiagonalizable(...args: Rest<typeof fn_isDiagonalizable>): ReturnType<typeof fn_isDiagonalizable>;
      /**
       * The method form of {@link iterItems}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.iter_items`
       */
      iterItems(...args: Rest<typeof fn_iterItems>): ReturnType<typeof fn_iterItems>;
      /**
       * The method form of {@link iterValues}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.iter_values`
       */
      iterValues(...args: Rest<typeof fn_iterValues>): ReturnType<typeof fn_iterValues>;
      /**
       * The method form of {@link jacobian}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.jacobian`
       */
      jacobian(...args: Rest<typeof fn_jacobian>): ReturnType<typeof fn_jacobian>;
      /**
       * The method form of {@link jordanCells}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.jordan_cells`
       */
      jordanCells(...args: Rest<typeof fn_jordanCells>): ReturnType<typeof fn_jordanCells>;
      /**
       * The method form of {@link jordanForm}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.jordan_form`
       */
      jordanForm(...args: Rest<typeof fn_jordanForm>): ReturnType<typeof fn_jordanForm>;
      /**
       * The method form of {@link key2bounds}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.key2bounds`
       */
      key2bounds(...args: Rest<typeof fn_key2bounds>): ReturnType<typeof fn_key2bounds>;
      /**
       * The method form of {@link key2ij}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.key2ij`
       */
      key2ij(...args: Rest<typeof fn_key2ij>): ReturnType<typeof fn_key2ij>;
      /**
       * The method form of {@link leftEigenvects}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.left_eigenvects`
       */
      leftEigenvects(...args: Rest<typeof fn_leftEigenvects>): ReturnType<typeof fn_leftEigenvects>;
      /**
       * The method form of {@link lll}, with this object as the first argument.
       * @see SymPy `sympy.matrices.repmatrix.RepMatrix.lll`
       */
      lll(...args: Rest<typeof fn_lll>): ReturnType<typeof fn_lll>;
      /**
       * The method form of {@link lllTransform}, with this object as the first argument.
       * @see SymPy `sympy.matrices.repmatrix.RepMatrix.lll_transform`
       */
      lllTransform(...args: Rest<typeof fn_lllTransform>): ReturnType<typeof fn_lllTransform>;
      /**
       * The method form of {@link matrixLog}, with this object as the first argument.
       * @see SymPy `sympy.polys.domains.domain.Domain.log`
       */
      log(...args: Rest<typeof fn_matrixLog>): ReturnType<typeof fn_matrixLog>;
      /**
       * The method form of {@link lowerTriangularSolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.dense.DenseMatrix.lower_triangular_solve`
       */
      lowerTriangularSolve(...args: Rest<typeof fn_lowerTriangularSolve>): ReturnType<typeof fn_lowerTriangularSolve>;
      /**
       * The method form of {@link norm}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.norm`
       */
      norm(...args: Rest<typeof fn_norm>): ReturnType<typeof fn_norm>;
      /**
       * The method form of {@link normalized}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.normalized`
       */
      normalized(...args: Rest<typeof fn_normalized>): ReturnType<typeof fn_normalized>;
      /**
       * The method form of {@link nullspace}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.nullspace`
       */
      nullspace(...args: Rest<typeof fn_nullspace>): ReturnType<typeof fn_nullspace>;
      /**
       * The method form of {@link per}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.per`
       */
      per(...args: Rest<typeof fn_per>): ReturnType<typeof fn_per>;
      /**
       * The method form of {@link permuteBkwd}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.permuteBkwd`
       */
      permuteBkwd(...args: Rest<typeof fn_permuteBkwd>): ReturnType<typeof fn_permuteBkwd>;
      /**
       * The method form of {@link permuteFwd}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.permuteFwd`
       */
      permuteFwd(...args: Rest<typeof fn_permuteFwd>): ReturnType<typeof fn_permuteFwd>;
      /**
       * The method form of {@link permuteCols}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.permute_cols`
       */
      permuteCols(...args: Rest<typeof fn_permuteCols>): ReturnType<typeof fn_permuteCols>;
      /**
       * The method form of {@link permuteRows}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.permute_rows`
       */
      permuteRows(...args: Rest<typeof fn_permuteRows>): ReturnType<typeof fn_permuteRows>;
      /**
       * The method form of {@link pinv}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.pinv`
       */
      pinv(...args: Rest<typeof fn_pinv>): ReturnType<typeof fn_pinv>;
      /**
       * The method form of {@link pinvSolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.pinv_solve`
       */
      pinvSolve(...args: Rest<typeof fn_pinvSolve>): ReturnType<typeof fn_pinvSolve>;
      /**
       * The method form of {@link printNonzero}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.print_nonzero`
       */
      printNonzero(...args: Rest<typeof fn_printNonzero>): ReturnType<typeof fn_printNonzero>;
      /**
       * The method form of {@link rank}, with this object as the first argument.
       * @see SymPy `sympy.tensor.array.ndim_array.NDimArray.rank`
       */
      rank(...args: Rest<typeof fn_rank>): ReturnType<typeof fn_rank>;
      /**
       * The method form of {@link rankDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.rank_decomposition`
       */
      rankDecomposition(...args: Rest<typeof fn_rankDecomposition>): ReturnType<typeof fn_rankDecomposition>;
      /**
       * The method form of {@link refine}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.refine`
       */
      refine(assumptions?: Assumption): Matrix;
      /**
       * The method form of {@link rowspace}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.rowspace`
       */
      rowspace(...args: Rest<typeof fn_rowspace>): ReturnType<typeof fn_rowspace>;
      /**
       * The method form of {@link rrefRhs}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.rref_rhs`
       */
      rrefRhs(...args: Rest<typeof fn_rrefRhs>): ReturnType<typeof fn_rrefRhs>;
      /**
       * The method form of {@link singularValueDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.singular_value_decomposition`
       */
      singularValueDecomposition(...args: Rest<typeof fn_singularValueDecomposition>): ReturnType<typeof fn_singularValueDecomposition>;
      /**
       * The method form of {@link singularValues}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.singular_values`
       */
      singularValues(...args: Rest<typeof fn_singularValues>): ReturnType<typeof fn_singularValues>;
      /**
       * The method form of {@link matrixSolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.solve`
       */
      solve(...args: Rest<typeof fn_matrixSolve>): ReturnType<typeof fn_matrixSolve>;
      /**
       * The method form of {@link solveLeastSquares}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.solve_least_squares`
       */
      solveLeastSquares(...args: Rest<typeof fn_solveLeastSquares>): ReturnType<typeof fn_solveLeastSquares>;
      /**
       * The method form of {@link stronglyConnectedComponentsDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.strongly_connected_components_decomposition`
       */
      stronglyConnectedComponentsDecomposition(...args: Rest<typeof fn_stronglyConnectedComponentsDecomposition>): ReturnType<typeof fn_stronglyConnectedComponentsDecomposition>;
      /**
       * The method form of {@link table}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.table`
       */
      table(...args: Rest<typeof fn_table>): ReturnType<typeof fn_table>;
      /**
       * The method form of {@link toDM}, with this object as the first argument.
       * @see SymPy `sympy.matrices.repmatrix.RepMatrix.to_DM`
       */
      toDM(...args: Rest<typeof fn_toDM>): ReturnType<typeof fn_toDM>;
      /**
       * The method form of {@link upperHessenbergDecomposition}, with this object as the first argument.
       * @see SymPy `sympy.matrices.matrixbase.MatrixBase.upper_hessenberg_decomposition`
       */
      upperHessenbergDecomposition(...args: Rest<typeof fn_upperHessenbergDecomposition>): ReturnType<typeof fn_upperHessenbergDecomposition>;
      /**
       * The method form of {@link upperTriangularSolve}, with this object as the first argument.
       * @see SymPy `sympy.matrices.dense.DenseMatrix.upper_triangular_solve`
       */
      upperTriangularSolve(...args: Rest<typeof fn_upperTriangularSolve>): ReturnType<typeof fn_upperTriangularSolve>;
  }
}

declare module '../sets/sets' {
  interface ConditionSet {
      /**
       * The method form of {@link asRelational}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Complement.as_relational`
       */
      asRelational(...args: Rest<typeof fn_asRelational>): ReturnType<typeof fn_asRelational>;
  }
  interface FiniteSet {
      /**
       * The method form of {@link asRelational}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Complement.as_relational`
       */
      asRelational(...args: Rest<typeof fn_asRelational>): ReturnType<typeof fn_asRelational>;
  }
  interface Interval {
      /**
       * The method form of {@link asRelational}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Complement.as_relational`
       */
      asRelational(...args: Rest<typeof fn_asRelational>): ReturnType<typeof fn_asRelational>;
  }
  interface ProductSetNode {
      /**
       * The method form of {@link asRelational}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Complement.as_relational`
       */
      asRelational(...args: Rest<typeof fn_asRelational>): ReturnType<typeof fn_asRelational>;
  }
  interface Range {
      /**
       * The method form of {@link asRelational}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Complement.as_relational`
       */
      asRelational(...args: Rest<typeof fn_asRelational>): ReturnType<typeof fn_asRelational>;
  }
  interface SetExpr {
      /**
       * The complement of this set in `universe` (`universe` minus this set): {@link complement}`(universe, this)`.
       * @see SymPy `sympy.sets.sets.Set.complement`
       */
      complement(universe: Parameters<typeof fn_complement>[0]): ReturnType<typeof fn_complement>;
      /**
       * The method form of {@link isSubset}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Set.is_subset`
       */
      isSubset(...args: Rest<typeof fn_isSubset>): ReturnType<typeof fn_isSubset>;
      /**
       * The method form of {@link isDisjoint}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Set.is_disjoint`
       */
      isDisjoint(...args: Rest<typeof fn_isDisjoint>): ReturnType<typeof fn_isDisjoint>;
      /**
       * The method form of {@link isProperSubset}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Set.is_proper_subset`
       */
      isProperSubset(...args: Rest<typeof fn_isProperSubset>): ReturnType<typeof fn_isProperSubset>;
      /**
       * The method form of {@link isProperSuperset}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Set.is_proper_superset`
       */
      isProperSuperset(...args: Rest<typeof fn_isProperSuperset>): ReturnType<typeof fn_isProperSuperset>;
      /**
       * The method form of {@link symmetricDifference}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Set.symmetric_difference`
       */
      symmetricDifference(...args: Rest<typeof fn_symmetricDifference>): ReturnType<typeof fn_symmetricDifference>;
      /**
       * The method form of {@link union}, with this object as the first argument.
       * @see SymPy `sympy.calculus.accumulationbounds.AccumulationBounds.union`
       */
      union(...args: Rest<typeof fn_union>): ReturnType<typeof fn_union>;
  }
  interface SymmetricDifferenceNode {
      /**
       * The method form of {@link asRelational}, with this object as the first argument.
       * @see SymPy `sympy.sets.sets.Complement.as_relational`
       */
      asRelational(...args: Rest<typeof fn_asRelational>): ReturnType<typeof fn_asRelational>;
  }
}

declare module '../vector/operators' {
  interface CurlNode {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
  interface DivergenceNode {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
  interface GradientNode {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
  interface LaplacianNode {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
}

declare module '../vector/vector' {
  interface DotNode {
      /**
       * The method form of {@link doit}, with this object as the first argument.
       * @see SymPy `sympy.core.basic.Basic.doit`
       */
      doit(): Expr;
  }
}

defineMethods(UnevaluatedExpr, {
  doit: fn_doit,
});
defineMethods(Add, {
  asTwoTerms: fn_asTwoTerms,
  classKey: fn_classKey,
  doit: fn_doit,
  extractLeadingOrder: fn_extractLeadingOrder,
  matches: fn_matches,
});
defineMethods(Derivative, {
  asFiniteDifference: fn_asFiniteDifference,
});
defineMethods(Expr, {
  compare: fn_compare,
  isSame: fn_isSame,
  doit: fn_doit,
  atoms: (self: Expr, ...filters: Rest<typeof fn_atoms>) => new Set(fn_atoms(self, ...filters)),
  match: fn_match,
  matches: fn_matches,
  factor: fn_factor,
  asDummy: fn_asDummy,
  dummyEq: fn_dummyEq,
  hasFree: fn_hasFree,
  hasXfree: fn_hasXfree,
  rcall: fn_rcall,
  replace: fn_replace,
  xreplace: fn_xreplace,
  apart: fn_apart,
  fdiff: fn_fdiff,
  argsCnc: fn_argsCnc,
  asBaseExp: fn_asBaseExp,
  asCoeffExponent: fn_asCoeffExponent,
  asCoefficient: fn_asCoefficient,
  asCoefficientsDict: fn_asCoefficientsDict,
  asContentPrimitive: fn_asContentPrimitive,
  asExpr: fn_asExpr,
  asIndependent: fn_asIndependent,
  asLeadingTerm: fn_asLeadingTerm,
  asNumerDenom: fn_asNumerDenom,
  asOrderedFactors: fn_asOrderedFactors,
  asOrderedTerms: fn_asOrderedTerms,
  asPoly: fn_asPoly,
  asPowersDict: fn_asPowersDict,
  asRealImag: fn_asRealImag,
  asTerms: fn_asTerms,
  aseries: fn_aseries,
  cancel: fn_cancel,
  collect: fn_collect,
  combsimp: fn_combsimp,
  couldExtractMinusSign: fn_couldExtractMinusSign,
  extractAdditively: fn_extractAdditively,
  extractBranchFactor: fn_extractBranchFactor,
  extractMultiplicatively: fn_extractMultiplicatively,
  fourierSeries: fn_fourierSeries,
  fps: fn_fps,
  gammasimp: fn_gammasimp,
  getO: fn_getO,
  getn: fn_getn,
  invert: (self: Expr, other?: Parameters<typeof fn_invert>[1], ...gens: Expr[]) => {
    if (other === undefined) {
      if (self instanceof Permutation) return self.inverse();
      if (self instanceof Sym) return notFn(self);
      if (self instanceof Rel || self instanceof AppliedPredicate) return not(self);
      throw new TypeError('invert requires a modulus for this expression');
    }
    if (isNum(self) && !(other instanceof Poly)) {
      const modulus = sympify(other);
      if (modulus.isNumber) return modInverse(self, modulus);
    }
    return fn_invert(self, other, ...gens);
  },
  isAlgebraicExpr: fn_isAlgebraicExpr,
  isConstant: fn_isConstant,
  isMeromorphic: fn_isMeromorphic,
  isPolynomial: fn_isPolynomial,
  isRationalFunction: fn_isRationalFunction,
  leadterm: fn_leadterm,
  normal: fn_normal,
  nseries: fn_nseries,
  nsimplify: fn_nsimplify,
  powsimp: fn_powsimp,
  primitive: fn_primitive,
  radsimp: fn_radsimp,
  ratsimp: fn_ratsimp,
  removeO: fn_removeO,
  round: fn_round,
  sortKey: fn_sortKey,
  taylorTerm: fn_taylorTerm,
  together: fn_together,
  trigsimp: fn_trigsimp,
});
// In method form, only equality relations expose polynomial conversion.
const asPolyMethod = function (this: Expr, ...args: Parameters<Expr['asPoly']>): ReturnType<Expr['asPoly']> {
  return Expr.prototype.asPoly.apply(this, args);
};
Object.defineProperty(Rel.prototype, 'asPoly', {
  get(this: Rel) { return this.op === 'Eq' ? asPolyMethod : undefined; },
  configurable: true,
});
// A tuple is a container and has no scalar polynomial conversion method.
Object.defineProperty(TupleNode.prototype, 'asPoly', {
  get() { return undefined; },
  configurable: true,
});
defineMethods(Float, {
  asCoeffAdd: fn_asCoeffAdd,
  classKey: fn_classKey,
  epsilonEq: fn_epsilonEq,
});
defineMethods(Integral, {
  asSum: fn_asSum,
  doit: fn_doit,
  principalValue: fn_principalValue,
});
defineMethods(Limit, {
  doit: fn_doit,
});
defineMethods(Mul, {
  asTwoTerms: fn_asTwoTerms,
  classKey: fn_classKey,
  matches: fn_matches,
});
defineMethods(Order, {
  asExprVariables: fn_asExprVariables,
});
defineMethods(Piecewise, {
  asExprSetPairs: fn_asExprSetPairs,
  doit: fn_doit,
  piecewiseIntegrate: fn_piecewiseIntegrate,
});
defineMethods(Pow, {
  classKey: fn_classKey,
  inverse: fn_inverse,
  matches: fn_matches,
});
defineMethods(Sym, {
  asDummy: fn_asDummy,
  asSet: fn_asSet,
});
defineMethods(Wild, {
  matches: fn_matches,
});
defineMethods(WildFunction, {
  matches: fn_matches,
});
defineMethods(AppliedPredicate, {
  asSet: fn_asSet,
  toNnf: fn_toNnf,
});
defineMethods(SubsNode, {
  doit: fn_doit,
});
defineMethods(CosineTransform, {
  classKey: fn_classKey,
  fdiff: fn_fdiff,
});
defineMethods(ImmutableMatrixNode, {
  copy: fn_copy,
  cross: fn_cross,
  jordanCell: fn_jordanCell,
});
defineMethods(MatrixExpr, {
  fromIndexSummation: fn_fromIndexSummation,
});
defineMethods(Matrix, {
  LDLdecomposition: fn_ldl,
  LUdecomposition: fn_luDecomposition,
  QRdecomposition: fn_qrDecomposition,
  analyticFunc: fn_analyticFunc,
  berkowitz: fn_berkowitz,
  berkowitzEigenvals: fn_berkowitzEigenvals,
  berkowitzMinors: fn_berkowitzMinors,
  bidiagonalDecomposition: fn_bidiagonalDecomposition,
  bidiagonalize: fn_bidiagonalize,
  cholesky: fn_cholesky,
  choleskySolve: fn_choleskySolve,
  columnspace: fn_columnspace,
  conditionNumber: fn_conditionNumber,
  connectedComponentsDecomposition: fn_connectedComponentsDecomposition,
  cramerSolve: fn_cramerSolve,
  diagonalSolve: fn_diagonalSolve,
  diagonalize: fn_diagonalize,
  dot: fn_dot,
  dual: fn_dual,
  echelonForm: fn_echelonForm,
  eigenvects: fn_eigenvects,
  elementaryColOp: fn_elementaryColOp,
  elementaryRowOp: fn_elementaryRowOp,
  exp: fn_matrixExp,
  gaussJordanSolve: fn_gaussJordanSolve,
  getDiagBlocks: fn_getDiagBlocks,
  invMod: fn_invMod,
  inverseADJ: fn_inverseADJ,
  inverseBLOCK: fn_inverseBLOCK,
  inverseCH: fn_inverseCH,
  inverseGE: fn_inverseGE,
  inverseLDL: fn_inverseLDL,
  inverseLU: fn_inverseLU,
  inverseQR: fn_inverseQR,
  isDiagonalizable: fn_isDiagonalizable,
  iterItems: fn_iterItems,
  iterValues: fn_iterValues,
  jacobian: fn_jacobian,
  jordanCells: fn_jordanCells,
  jordanForm: fn_jordanForm,
  key2bounds: fn_key2bounds,
  key2ij: fn_key2ij,
  leftEigenvects: fn_leftEigenvects,
  lll: fn_lll,
  lllTransform: fn_lllTransform,
  log: fn_matrixLog,
  lowerTriangularSolve: fn_lowerTriangularSolve,
  norm: fn_norm,
  normalized: fn_normalized,
  nullspace: fn_nullspace,
  per: fn_per,
  permuteBkwd: fn_permuteBkwd,
  permuteFwd: fn_permuteFwd,
  permuteCols: fn_permuteCols,
  permuteRows: fn_permuteRows,
  pinv: fn_pinv,
  pinvSolve: fn_pinvSolve,
  printNonzero: fn_printNonzero,
  rank: fn_rank,
  rankDecomposition: fn_rankDecomposition,
  refine: fn_refine,
  rowspace: fn_rowspace,
  rrefRhs: fn_rrefRhs,
  singularValueDecomposition: fn_singularValueDecomposition,
  singularValues: fn_singularValues,
  solve: fn_matrixSolve,
  solveLeastSquares: fn_solveLeastSquares,
  stronglyConnectedComponentsDecomposition: fn_stronglyConnectedComponentsDecomposition,
  table: fn_table,
  toDM: fn_toDM,
  upperHessenbergDecomposition: fn_upperHessenbergDecomposition,
  upperTriangularSolve: fn_upperTriangularSolve,
});
defineMethods(ConditionSet, {
  asRelational: fn_asRelational,
});
defineMethods(FiniteSet, {
  asRelational: fn_asRelational,
});
defineMethods(Interval, {
  asRelational: fn_asRelational,
});
defineMethods(ProductSetNode, {
  asRelational: fn_asRelational,
});
defineMethods(Range, {
  asRelational: fn_asRelational,
});
defineMethods(SetExpr, {
  complement: (self: SetExpr, universe: SetExpr) => fn_complement(universe, self),
  isSubset: fn_isSubset,
  isDisjoint: fn_isDisjoint,
  isProperSubset: fn_isProperSubset,
  isProperSuperset: fn_isProperSuperset,
  symmetricDifference: fn_symmetricDifference,
  union: fn_union,
});
defineMethods(SymmetricDifferenceNode, {
  asRelational: fn_asRelational,
});
defineMethods(CurlNode, {
  doit: fn_doit,
});
defineMethods(DivergenceNode, {
  doit: fn_doit,
});
defineMethods(GradientNode, {
  doit: fn_doit,
});
defineMethods(LaplacianNode, {
  doit: fn_doit,
});
defineMethods(DotNode, {
  doit: fn_doit,
});
