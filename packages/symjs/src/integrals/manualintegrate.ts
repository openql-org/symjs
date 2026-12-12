// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Ported from SymPy 1.14 (sympy/integrals/manualintegrate.py), BSD 3-Clause
// License, Copyright (c) 2006-2023 SymPy Development Team.

/**
 * @file Integration that emulates by-hand techniques (SymPy manualintegrate): `integralSteps`
 * returns a tree of rules (substitution, integration by parts, trigonometric rewrites, ...) whose
 * `eval` gives the antiderivative, and `manualintegrate` evaluates it.
 */

import { isNegative, isNonNegative, isPositive, isNonZero, isReal } from '../core/assumptions';
import { lcm } from '../core/numbers';
import { at, cast, defined, getOrThrow } from '../core/guard';
import { and } from '../core/boolalg';
import { Eq, Gt, Lt, Ne, piecewise } from '../core/logic';
import { asOrderedTerms } from '../printing/sortkey';
import { asIndependent, asNumerDenom, isAlgebraicExpr, isPolynomial, isRationalFunction } from '../core/methods';
import type { ExprLike, FnName } from '../core/nodes';
import { Add, Derivative, Expr, Dummy, Fn, Integral, Mul, Piecewise, Pow, Rational, Rel, S, Special, Sym, Wild, impl } from '../core/nodes';
import { NotImplementedError } from '../core/errors';
import { add, asBaseExp, exp, mul, pow, splitCoeff, sqrt, sympify } from '../core/ops';
import { fact } from '../core/exprfacts';
import { find, match } from '../core/match';
import { freeSymbols, mapBottomUp, preorderTraversal, subs, xreplace } from '../core/traverse';
import { asin, atan, cos, cosh, fn, log, sin, sinh, tan } from '../functions/elementary/elementary';
import { asinh } from '../functions/elementary/trigext';
import { diff } from '../calculus/diff';
import { primefactors } from '../ntheory/factor';
import { apart } from '../polys/partfrac';
import { polyCoefficients } from '../polys/poly';
import { factor } from '../polys/sympoly';
import { DiracDelta, Heaviside, isDiracDelta, isHeaviside } from './transforms/delta';
import { expand, expandMul, expand_trig } from '../simplify/expand';
import { cancel, fraction, together } from '../simplify/rational';
import { simplify } from '../simplify/simplify';
import { trigsimp } from '../simplify/trigsimp';
import { solve } from '../solvers/solve';
import { rewrite } from '../simplify/rewrite';

const TRIG = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc']);
const HYPERBOLIC = new Set(['sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch']);
const INVERSE_TRIG = ['atan', 'asin', 'acos', 'acot', 'acsc', 'asec'];
const ORTHOGONAL = new Set<string>(['jacobi', 'gegenbauer', 'chebyshevt', 'chebyshevu', 'legendre', 'hermite', 'hermite_prob', 'laguerre', 'assoc_laguerre']);

const isFnOf = (e: Expr, ...names: string[]): e is Fn => e instanceof Fn && names.includes(e.name);
const isExpPow = (e: Expr): boolean => e instanceof Pow && e.base === S.E;
const isTrig = (e: Expr): e is Fn => e instanceof Fn && TRIG.has(e.name);
const isZeroExpr = (e: Expr): boolean => e instanceof Rational && e.isZero;
const isZero = isZeroExpr;
const isOneExpr = (e: Expr): boolean => e instanceof Rational && e.isOne;
const sec = (x: Expr): Expr => fn('sec', [x]);
const csc = (x: Expr): Expr => fn('csc', [x]);
const cot = (x: Expr): Expr => fn('cot', [x]);
const div = (a: ExprLike, b: ExprLike): Expr => mul(a, pow(b, -1));
const neg = (a: Expr): Expr => mul(-1, a);
/** The arguments of a function application, of exp(x) the exponent. */
const fnArgs = (e: Expr): readonly Expr[] => (e instanceof Pow && isExpPow(e) ? [e.exp] : e.args);
/** True when `e` contains an application of one of the functions (the exponential as exp). */
const hasFn = (e: Expr, names: readonly string[]): boolean =>
  (names.includes('exp') && isExpPow(e)) || isFnOf(e, ...names) || e.args.some((a) => hasFn(a, names));
/** True when `x` is a free symbol of `e` (SymPy has_free). */
const hasFree = (e: Expr, x: Sym): boolean => [...freeSymbols(e)].some((s) => s.key === x.key);
/** SymPy Expr.is_Integer. */
const isInteger = (e: Expr | undefined): e is Rational => e instanceof Rational && e.isInteger;

/** A value of a rule field: the fields make the structural key of a rule (SymPy dataclass equality). */
type RuleField = Expr | Rule | readonly RuleField[] | readonly (readonly [Rule, Expr])[];

function fieldKey(v: RuleField): string {
  if (v instanceof Rule || v instanceof Expr) return v.key;
  return `[${v.map((u: RuleField) => fieldKey(u)).join(',')}]`;
}

/** The text of a rule field in the printed form of a rule: a list of fields in brackets (Python repr). */
function fieldText(v: RuleField): string {
  if (v instanceof Rule || v instanceof Expr) return v.toString();
  return `[${v.map((u: RuleField) => fieldText(u)).join(', ')}]`;
}

/** The SymPy rule classes of the orthogonal polynomial families other than assoc_laguerre. */
const ORTHOGONAL_RULE_NAMES: ReadonlyMap<string, string> = new Map([
  ['jacobi', 'JacobiRule'], ['gegenbauer', 'GegenbauerRule'], ['chebyshevt', 'ChebyshevTRule'], ['chebyshevu', 'ChebyshevURule'],
  ['legendre', 'LegendreRule'], ['hermite', 'HermiteRule'], ['laguerre', 'LaguerreRule'],
]);

/** The field names of the SymPy special-function rules whose fields are not a, b. */
const SPECIAL_FIELD_NAMES: ReadonlyMap<string, readonly string[]> = new Map([
  ['ErfRule', ['a', 'b', 'c']], ['FresnelCRule', ['a', 'b', 'c']], ['FresnelSRule', ['a', 'b', 'c']],
  ['UpperGammaRule', ['a', 'e']], ['EllipticFRule', ['a', 'd']], ['EllipticERule', ['a', 'd']],
  ['LogarithmicDilogRule', ['a', 'b', 'logarithm', 'rate']],
]);

/**
 * A step of a manual integration (SymPy Rule): the integrand, the variable and how the
 * antiderivative is found.
 *
 * @see SymPy `sympy.integrals.manualintegrate.Rule`
 */
export abstract class Rule {
  /**
   * Creates the rule of an integrand.
   *
   * @param integrand - The function integrated by this step.
   * @param variable - The variable of integration.
   */
  constructor(
    /** The function integrated by this step. */
    readonly integrand: Expr,
    /** The variable of integration. / */
    readonly variable: Sym,
  ) {}
  /**
   * Computes the antiderivative that this step describes.
   *
   * @returns The antiderivative.
   * @see SymPy `sympy.integrals.manualintegrate.Rule.eval`
   */
  abstract eval(): Expr;
  /**
   * Tests whether some step of this rule could not be integrated.
   *
   * @returns Whether a `DontKnowRule` occurs in the steps.
   * @see SymPy `sympy.integrals.manualintegrate.Rule.contains_dont_know`
   */
  abstract containsDontKnow(): boolean;
  /** The fields after the integrand and the variable, in SymPy's order. */
  protected fields(): RuleField[] {
    return [];
  }
  /** The SymPy name of the rule class. */
  protected ruleName(): string {
    return this.constructor.name;
  }
  /** The SymPy names of the fields after the integrand and the variable, in SymPy's order. */
  protected fieldNames(): readonly string[] {
    return [];
  }
  /** The printed values of the integrand and the variable. */
  protected integralTexts(): readonly [string, string] {
    return [this.integrand.toString(), this.variable.toString()];
  }
  /** The printed values of the fields named by `fieldNames`. */
  protected fieldTexts(): readonly string[] {
    return this.fields().map(fieldText);
  }
  /**
   * Formats the rule as SymPy prints it: the class name and the fields `name=value` in SymPy's
   * order, with expressions in SymPy's string form, lists in brackets and nested rules in the
   * same form.
   *
   * @returns The text of the rule.
   * @see SymPy `sympy.integrals.manualintegrate.Rule` (the dataclass `__repr__`)
   * @example
   * ```ts
   * import { ex, integralSteps, symbols } from '@symjs/symjs';
   *
   * const [x] = symbols('x');
   * integralSteps(ex`sin(x)`, x).toString(); // => 'SinRule(integrand=sin(x), variable=x)'
   * integralSteps(ex`3*x**2`, x).toString();
   * // => 'ConstantTimesRule(integrand=3*x**2, variable=x, constant=3, other=x**2, substep=PowerRule(integrand=x**2, variable=x, base=x, exp=2))'
   * ```
   */
  toString(): string {
    const names = this.fieldNames();
    const fields = this.fieldTexts().map((text, i) => `, ${at(names, i)}=${text}`);
    const [integrand, variable] = this.integralTexts();
    return `${this.ruleName()}(integrand=${integrand}, variable=${variable}${fields.join('')})`;
  }
  /**
   * The structural key: equal rules have equal keys.
   *
   * @returns The key.
   */
  get key(): string {
    return `${this.constructor.name}(${[this.integrand, this.variable, ...this.fields()].map(fieldKey).join(';')})`;
  }
}

/**
 * A rule that needs no further steps (SymPy AtomicRule).
 *
 * @see SymPy `sympy.integrals.manualintegrate.AtomicRule`
 */
export abstract class AtomicRule extends Rule {
  /**
   * An atomic rule integrates without unknown steps.
   *
   * @returns False.
   */
  containsDontKnow(): boolean {
    return false;
  }
}

/**
 * The integral of a constant: the constant times the variable.
 *
 * @see SymPy `sympy.integrals.manualintegrate.ConstantRule`
 */
export class ConstantRule extends AtomicRule {
  /**
   * Computes the integrand times the variable.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return mul(this.integrand, this.variable);
  }
}

/**
 * A constant factor taken out of the integral.
 *
 * @see SymPy `sympy.integrals.manualintegrate.ConstantTimesRule`
 */
export class ConstantTimesRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param constant - The factor free of the variable.
   * @param other - The remaining factor.
   * @param substep - The integration of the remaining factor.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The factor free of the variable. */
    readonly constant: Expr,
    /** The remaining factor. */
    readonly other: Expr,
    /** The integration of the remaining factor. / */
    readonly substep: Rule,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the constant times the integral of the other factor.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return mul(this.constant, this.substep.eval());
  }
  /**
   * Tests the substep.
   *
   * @returns Whether the substep contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.substep.containsDontKnow();
  }
  protected override fields(): RuleField[] {
    return [this.constant, this.other, this.substep];
  }
  protected override fieldNames(): readonly string[] {
    return ['constant', 'other', 'substep'];
  }
}

/**
 * The power rule: x**(n + 1)/(n + 1), or log(x) for n = -1.
 *
 * @see SymPy `sympy.integrals.manualintegrate.PowerRule`
 */
export class PowerRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param base - The base of the power.
   * @param exp - The exponent.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The base of the power. */
    readonly base: Expr,
    /** The exponent. / */
    readonly exp: Expr,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the antiderivative of the power.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return piecewise([div(pow(this.base, add(this.exp, 1)), add(this.exp, 1)), Ne(this.exp, -1)], [log(this.base), true]);
  }
  protected override fields(): RuleField[] {
    return [this.base, this.exp];
  }
  protected override fieldNames(): readonly string[] {
    return ['base', 'exp'];
  }
}

/**
 * The integral of a nested power of a linear function: base*f/(exp + 1), or base*f*log(base).
 *
 * @see SymPy `sympy.integrals.manualintegrate.NestedPowRule`
 */
export class NestedPowRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param base - The linear base.
   * @param exp - The total exponent of the base.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The linear base. */
    readonly base: Expr,
    /** The total exponent of the base. / */
    readonly exp: Expr,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the antiderivative of the nested power.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const m = mul(this.base, this.integrand);
    return piecewise([div(m, add(this.exp, 1)), Ne(this.exp, -1)], [mul(m, log(this.base)), true]);
  }
  protected override fields(): RuleField[] {
    return [this.base, this.exp];
  }
  protected override fieldNames(): readonly string[] {
    return ['base', 'exp'];
  }
}

/**
 * The integral of a sum, term by term.
 *
 * @see SymPy `sympy.integrals.manualintegrate.AddRule`
 */
export class AddRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param substeps - The integrations of the terms.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The integrations of the terms. / */
    readonly substeps: readonly Rule[],
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the sum of the integrals of the terms.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return add(...this.substeps.map((s) => s.eval()));
  }
  /**
   * Tests the substeps.
   *
   * @returns Whether a substep contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.substeps.some((s) => s.containsDontKnow());
  }
  protected override fields(): RuleField[] {
    return [this.substeps];
  }
  protected override fieldNames(): readonly string[] {
    return ['substeps'];
  }
}

/**
 * The substitution u = u_func.
 *
 * @see SymPy `sympy.integrals.manualintegrate.URule`
 */
export class URule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param uVar - The new variable.
   * @param uFunc - The substituted function of the variable.
   * @param substep - The integration in the new variable.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The new variable. */
    readonly uVar: Sym,
    /** The substituted function of the variable. */
    readonly uFunc: Expr,
    /** The integration in the new variable. / */
    readonly substep: Rule,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the integral in u and substitutes u_func back.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    let result = this.substep.eval();
    if (this.uFunc instanceof Pow && !isExpPow(this.uFunc)) {
      const [base, e] = asBaseExp(this.uFunc);
      // avoid needless -log(1/x) from substitution
      if (e.key === S.NegOne.key) result = subs(result, [[log(this.uVar), neg(log(base))]]);
    }
    return subs(result, [[this.uVar, this.uFunc]]);
  }
  /**
   * Tests the substep.
   *
   * @returns Whether the substep contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.substep.containsDontKnow();
  }
  protected override fields(): RuleField[] {
    return [this.uVar, this.uFunc, this.substep];
  }
  protected override fieldNames(): readonly string[] {
    return ['u_var', 'u_func', 'substep'];
  }
}

/**
 * Integration by parts: u*v - integral(v*du).
 *
 * @see SymPy `sympy.integrals.manualintegrate.PartsRule`
 */
export class PartsRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param u - The part differentiated.
   * @param dv - The part integrated.
   * @param vStep - The integration of dv.
   * @param secondStep - The integration of v*du (absent in a step of a cyclic integration).
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The part differentiated. */
    readonly u: Expr,
    /** The part integrated. */
    readonly dv: Expr,
    /** The integration of dv. */
    readonly vStep: Rule,
    /** The integration of v*du (absent in a step of a cyclic integration). / */
    readonly secondStep: Rule | undefined,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes u*v minus the integral of v*du.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const second = defined(this.secondStep, 'second step');
    return add(mul(this.u, this.vStep.eval()), neg(second.eval()));
  }
  /**
   * Tests the integration of dv and of v*du.
   *
   * @returns Whether a step contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.vStep.containsDontKnow() || (this.secondStep?.containsDontKnow() ?? false);
  }
  protected override fields(): RuleField[] {
    return [this.u, this.dv, this.vStep, ...(this.secondStep ? [this.secondStep] : [])];
  }
  protected override fieldNames(): readonly string[] {
    return ['u', 'dv', 'v_step', 'second_step'];
  }
  /** SymPy gives a step of a cyclic integration (a rule without second step) no integrand and no variable: None. */
  protected override integralTexts(): readonly [string, string] {
    return this.secondStep === undefined ? ['None', 'None'] : super.integralTexts();
  }
  protected override fieldTexts(): readonly string[] {
    return [this.u.toString(), this.dv.toString(), this.vStep.toString(), this.secondStep?.toString() ?? 'None'];
  }
}

/**
 * Repeated integration by parts that returns to a multiple of the integrand.
 *
 * @see SymPy `sympy.integrals.manualintegrate.CyclicPartsRule`
 */
export class CyclicPartsRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param partsRules - The integrations by parts in order.
   * @param coefficient - The multiple of the integrand that the last step returns.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The integrations by parts in order. */
    readonly partsRules: readonly PartsRule[],
    /** The multiple of the integrand that the last step returns. / */
    readonly coefficient: Expr,
  ) {
    super(integrand, variable);
  }
  /**
   * Solves the cyclic relation for the integral.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    let sign = 1;
    const result: Expr[] = [];
    for (const rule of this.partsRules) {
      result.push(mul(sign, rule.u, rule.vStep.eval()));
      sign = -sign;
    }
    return div(add(...result), add(1, neg(this.coefficient)));
  }
  /**
   * Tests the steps.
   *
   * @returns Whether a step contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.partsRules.some((r) => r.containsDontKnow());
  }
  protected override fields(): RuleField[] {
    return [this.partsRules, this.coefficient];
  }
  protected override fieldNames(): readonly string[] {
    return ['parts_rules', 'coefficient'];
  }
}

/**
 * An antiderivative given by a formula of the variable (the trigonometric, hyperbolic and inverse
 * trigonometric rules of SymPy: SinRule, CosRule, SecTanRule, CscCotRule, Sec2Rule, Csc2Rule,
 * SinhRule, CoshRule, ArcsinRule, ArcsinhRule).
 */
abstract class FormulaRule extends AtomicRule {
  /** The antiderivative of the variable. */
  protected abstract formula(x: Sym): Expr;
  /**
   * Computes the antiderivative.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return this.formula(this.variable);
  }
}

/**
 * The integral of sin(x): -cos(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.SinRule`
 */
export class SinRule extends FormulaRule {
  protected formula(x: Sym): Expr { return neg(cos(x)); }
}
/**
 * The integral of cos(x): sin(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.CosRule`
 */
export class CosRule extends FormulaRule {
  protected formula(x: Sym): Expr { return sin(x); }
}
/**
 * The integral of sec(x)*tan(x): sec(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.SecTanRule`
 */
export class SecTanRule extends FormulaRule {
  protected formula(x: Sym): Expr { return sec(x); }
}
/**
 * The integral of csc(x)*cot(x): -csc(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.CscCotRule`
 */
export class CscCotRule extends FormulaRule {
  protected formula(x: Sym): Expr { return neg(csc(x)); }
}
/**
 * The integral of sec(x)**2: tan(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.Sec2Rule`
 */
export class Sec2Rule extends FormulaRule {
  protected formula(x: Sym): Expr { return tan(x); }
}
/**
 * The integral of csc(x)**2: -cot(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.Csc2Rule`
 */
export class Csc2Rule extends FormulaRule {
  protected formula(x: Sym): Expr { return neg(cot(x)); }
}
/**
 * The integral of sinh(x): cosh(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.SinhRule`
 */
export class SinhRule extends FormulaRule {
  protected formula(x: Sym): Expr { return fn('cosh', [x]); }
}
/**
 * The integral of cosh(x): sinh(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.CoshRule`
 */
export class CoshRule extends FormulaRule {
  protected formula(x: Sym): Expr { return fn('sinh', [x]); }
}
/**
 * The integral of 1/sqrt(1 - x**2): asin(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.ArcsinRule`
 */
export class ArcsinRule extends FormulaRule {
  protected formula(x: Sym): Expr { return asin(x); }
}
/**
 * The integral of 1/sqrt(1 + x**2): asinh(x).
 *
 * @see SymPy `sympy.integrals.manualintegrate.ArcsinhRule`
 */
export class ArcsinhRule extends FormulaRule {
  protected formula(x: Sym): Expr { return asinh(x); }
}

/**
 * The integral of base**exp in the exponent: the integrand over log(base).
 *
 * @see SymPy `sympy.integrals.manualintegrate.ExpRule`
 */
export class ExpRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param base - The base free of the variable.
   * @param exp - The exponent.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The base free of the variable. */
    readonly base: Expr,
    /** The exponent. / */
    readonly exp: Expr,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the integrand divided by log(base).
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return div(this.integrand, log(this.base));
  }
  protected override fields(): RuleField[] {
    return [this.base, this.exp];
  }
  protected override fieldNames(): readonly string[] {
    return ['base', 'exp'];
  }
}

/**
 * The integral of 1/base: log(base).
 *
 * @see SymPy `sympy.integrals.manualintegrate.ReciprocalRule`
 */
export class ReciprocalRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param base - The reciprocal's base.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The reciprocal's base. / */
    readonly base: Expr,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes log(base).
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return log(this.base);
  }
  protected override fields(): RuleField[] {
    return [this.base];
  }
  protected override fieldNames(): readonly string[] {
    return ['base'];
  }
}

/** A rule with the coefficients a, b, c of a quadratic a + b*x + c*x**2 (or of a similar form). */
abstract class QuadraticRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param a - The first coefficient.
   * @param b - The second coefficient.
   * @param c - The third coefficient.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The first coefficient. */
    readonly a: Expr,
    /** The second coefficient. */
    readonly b: Expr,
    /** The third coefficient. / */
    readonly c: Expr,
  ) {
    super(integrand, variable);
  }
  protected override fields(): RuleField[] {
    return [this.a, this.b, this.c];
  }
  protected override fieldNames(): readonly string[] {
    return ['a', 'b', 'c'];
  }
}

/**
 * The integral of 1/sqrt(a + b*x + c*x**2): log(2*sqrt(c)*sqrt(a + b*x + c*x**2) + b + 2*c*x)/sqrt(c).
 *
 * @see SymPy `sympy.integrals.manualintegrate.ReciprocalSqrtQuadraticRule`
 */
export class ReciprocalSqrtQuadraticRule extends QuadraticRule {
  /**
   * Computes the logarithm.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const { a, b, c, variable: x } = this;
    return div(log(add(mul(2, sqrt(c), sqrt(add(a, mul(b, x), mul(c, pow(x, 2))))), b, mul(2, c, x))), sqrt(c));
  }
}

/**
 * The integral of a polynomial over sqrt(a + b*x + c*x**2) by the recursion
 * I_n = x**(n-1)*sqrt(...)/(n*c) - (2*n-1)*b/(2*n*c)*I_{n-1} - (n-1)*a/(n*c)*I_{n-2}.
 *
 * @see SymPy `sympy.integrals.manualintegrate.SqrtQuadraticDenomRule`
 */
export class SqrtQuadraticDenomRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param a - The constant coefficient of the quadratic.
   * @param b - The linear coefficient.
   * @param c - The quadratic coefficient.
   * @param coeffs - The coefficients of the polynomial, the leading one first.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The constant coefficient of the quadratic. */
    readonly a: Expr,
    /** The linear coefficient. */
    readonly b: Expr,
    /** The quadratic coefficient. */
    readonly c: Expr,
    /** The coefficients of the polynomial, the leading one first. / */
    readonly coeffs: readonly Expr[],
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the antiderivative by the recursion.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const { a, b, c, variable: x } = this;
    const coeffs = [...this.coeffs];
    const resultCoeffs: Expr[] = [];
    for (let i = 0; i < coeffs.length - 2; i++) {
      const n = coeffs.length - 1 - i;
      const coeff = div(at(coeffs, i), mul(c, n));
      resultCoeffs.push(coeff);
      coeffs[i + 1] = add(at(coeffs, i + 1), neg(mul(2 * n - 1, b, S.Half, coeff)));
      coeffs[i + 2] = add(at(coeffs, i + 2), neg(mul(n - 1, a, coeff)));
    }
    const d = at(coeffs, coeffs.length - 1), e = at(coeffs, coeffs.length - 2);
    const s = sqrt(add(a, mul(b, x), mul(c, pow(x, 2))));
    const constant = add(d, neg(div(mul(b, e), mul(2, c))));
    const I0 = isZeroExpr(constant) ? S.Zero : mul(constant, defined(inverseTrigRule(div(1, s), x, false), 'inverse trigonometric step').eval());
    return add(mul(add(...resultCoeffs.map((r, i) => mul(r, pow(x, coeffs.length - 2 - i))), div(e, c)), s), I0);
  }
  protected override fields(): RuleField[] {
    return [this.a, this.b, this.c, this.coeffs];
  }
  protected override fieldNames(): readonly string[] {
    return ['a', 'b', 'c', 'coeffs'];
  }
}

/**
 * The integral of a polynomial times an odd power of sqrt(a + b*x + c*x**2), by sqrt_quadratic_rule.
 *
 * @see SymPy `sympy.integrals.manualintegrate.SqrtQuadraticRule`
 */
export class SqrtQuadraticRule extends QuadraticRule {
  /**
   * Computes the antiderivative of the generic case.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return defined(sqrtQuadraticSteps(this.integrand, this.variable, false), 'sqrt quadratic step').eval();
  }
}

/**
 * Several ways to integrate, the first of which is evaluated.
 *
 * @see SymPy `sympy.integrals.manualintegrate.AlternativeRule`
 */
export class AlternativeRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param alternatives - The ways to integrate.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The ways to integrate. / */
    readonly alternatives: readonly Rule[],
  ) {
    super(integrand, variable);
  }
  /**
   * Evaluates the first alternative.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return at(this.alternatives, 0).eval();
  }
  /**
   * Tests the alternatives.
   *
   * @returns Whether some alternative contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.alternatives.some((r) => r.containsDontKnow());
  }
  protected override fields(): RuleField[] {
    return [this.alternatives];
  }
  protected override fieldNames(): readonly string[] {
    return ['alternatives'];
  }
}

/**
 * An integral that no rule integrates: the unevaluated Integral.
 *
 * @see SymPy `sympy.integrals.manualintegrate.DontKnowRule`
 */
export class DontKnowRule extends Rule {
  /**
   * Returns the unevaluated integral.
   *
   * @returns The Integral.
   */
  eval(): Expr {
    return new Integral([this.integrand, this.variable]);
  }
  /**
   * An unknown integral.
   *
   * @returns True.
   */
  containsDontKnow(): boolean {
    return true;
  }
}

/**
 * The integral of a derivative: one differentiation less.
 *
 * @see SymPy `sympy.integrals.manualintegrate.DerivativeRule`
 */
export class DerivativeRule extends AtomicRule {
  /**
   * Removes one differentiation with respect to the variable.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const d = this.integrand;
    if (!(d instanceof Derivative)) throw new TypeError('DerivativeRule needs a Derivative');
    let done = false;
    const args: Expr[] = [d.expr];
    for (const [v, n] of d.variableCount) {
      const count = !done && v.key === this.variable.key ? n - 1 : n;
      if (v.key === this.variable.key) done = true;
      if (count > 0) args.push(v, Rational.of(count));
    }
    return args.length === 1 ? d.expr : new Derivative(args);
  }
}

/**
 * The integral of a rewritten integrand.
 *
 * @see SymPy `sympy.integrals.manualintegrate.RewriteRule`
 */
export class RewriteRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param rewritten - The equivalent integrand.
   * @param substep - The integration of the rewritten integrand.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The equivalent integrand. */
    readonly rewritten: Expr,
    /** The integration of the rewritten integrand. / */
    readonly substep: Rule,
  ) {
    super(integrand, variable);
  }
  /**
   * Evaluates the substep.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return this.substep.eval();
  }
  /**
   * Tests the substep.
   *
   * @returns Whether the substep contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.substep.containsDontKnow();
  }
  protected override fields(): RuleField[] {
    return [this.rewritten, this.substep];
  }
  protected override fieldNames(): readonly string[] {
    return ['rewritten', 'substep'];
  }
}

/**
 * The rewriting of a quadratic by completing the square.
 *
 * @see SymPy `sympy.integrals.manualintegrate.CompleteSquareRule`
 */
export class CompleteSquareRule extends RewriteRule {}

/**
 * Integrations that hold under conditions: a Piecewise of their antiderivatives.
 *
 * @see SymPy `sympy.integrals.manualintegrate.PiecewiseRule`
 */
export class PiecewiseRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param subfunctions - The steps and their conditions.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The steps and their conditions. / */
    readonly subfunctions: readonly (readonly [Rule, Expr])[],
  ) {
    super(integrand, variable);
  }
  /**
   * Builds the Piecewise of the antiderivatives.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    return piecewise(...this.subfunctions.map(([step, cond]): [Expr, Expr] => [step.eval(), cond]));
  }
  /**
   * Tests the steps.
   *
   * @returns Whether a step contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.subfunctions.some(([step]) => step.containsDontKnow());
  }
  protected override fields(): RuleField[] {
    return [this.subfunctions];
  }
  protected override fieldNames(): readonly string[] {
    return ['subfunctions'];
  }
  protected override fieldTexts(): readonly string[] {
    return [`[${this.subfunctions.map(([step, cond]) => `(${step.toString()}, ${cond.toString()})`).join(', ')}]`];
  }
}

/**
 * The integral of Heaviside(m*x + b)*g(x), continuous at x = -b/m.
 *
 * @see SymPy `sympy.integrals.manualintegrate.HeavisideRule`
 */
export class HeavisideRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param harg - The argument of the step function.
   * @param ibnd - The point where the step function jumps.
   * @param substep - The integration of the other factor.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The argument of the step function. */
    readonly harg: Expr,
    /** The point where the step function jumps. */
    readonly ibnd: Expr,
    /** The integration of the other factor. / */
    readonly substep: Rule,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes Heaviside(harg) times the integral of g minus its value at the jump.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const result = this.substep.eval();
    return mul(Heaviside(this.harg), add(result, neg(subs(result, [[this.variable, this.ibnd]]))));
  }
  /**
   * Tests the substep.
   *
   * @returns Whether the substep contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.substep.containsDontKnow();
  }
  protected override fields(): RuleField[] {
    return [this.harg, this.ibnd, this.substep];
  }
  protected override fieldNames(): readonly string[] {
    return ['harg', 'ibnd', 'substep'];
  }
}

/**
 * The integral of DiracDelta(a + b*x, n).
 *
 * @see SymPy `sympy.integrals.manualintegrate.DiracDeltaRule`
 */
export class DiracDeltaRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param n - The order of the derivative of the delta function.
   * @param a - The constant term of the argument.
   * @param b - The slope of the argument.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The order of the derivative of the delta function. */
    readonly n: Expr,
    /** The constant term of the argument. */
    readonly a: Expr,
    /** The slope of the argument. / */
    readonly b: Expr,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes Heaviside(a + b*x)/b or DiracDelta(a + b*x, n - 1)/b.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const { n, a, b, variable: x } = this;
    const arg = add(a, mul(b, x));
    return div(isZeroExpr(n) ? Heaviside(arg) : DiracDelta(arg, add(n, -1)), b);
  }
  protected override fields(): RuleField[] {
    return [this.n, this.a, this.b];
  }
  protected override fieldNames(): readonly string[] {
    return ['n', 'a', 'b'];
  }
}

/**
 * The trigonometric substitution x = func(theta).
 *
 * @see SymPy `sympy.integrals.manualintegrate.TrigSubstitutionRule`
 */
export class TrigSubstitutionRule extends Rule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param theta - The new variable.
   * @param func - The variable as a function of theta.
   * @param rewritten - The integrand in theta.
   * @param substep - The integration in theta.
   * @param restriction - The condition on the variable.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The new variable. */
    readonly theta: Sym,
    /** The variable as a function of theta. */
    readonly func: Expr,
    /** The integrand in theta. */
    readonly rewritten: Expr,
    /** The integration in theta. */
    readonly substep: Rule,
    /** The condition on the variable. / */
    readonly restriction: Expr,
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the integral in theta and writes theta back in the variable.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const { theta, variable: x } = this;
    let func = subs(this.func, [[sec(theta), div(1, cos(theta))]]);
    func = subs(func, [[csc(theta), div(1, sin(theta))]]);
    func = subs(func, [[cot(theta), div(1, tan(theta))]]);
    const trigFunction = at(find(func, isTrig), 0);
    const relation = at(solve(add(x, neg(func)), trigFunction), 0);
    const [numer, denom] = fraction(relation);
    let opposite: Expr, adjacent: Expr, hypotenuse: Expr, inverse: Expr;
    if (isFnOf(trigFunction, 'sin')) {
      [opposite, hypotenuse] = [numer, denom];
      adjacent = sqrt(add(pow(denom, 2), neg(pow(numer, 2))));
      inverse = asin(relation);
    } else if (isFnOf(trigFunction, 'cos')) {
      [adjacent, hypotenuse] = [numer, denom];
      opposite = sqrt(add(pow(denom, 2), neg(pow(numer, 2))));
      // x = c*sec(theta): theta = atan(opposite/adjacent) has the derivative c/(x*sqrt(x**2 - c**2))
      // of acos(c/x) on x > c, and that algebraic derivative holds for x < -c as well
      inverse = atan(div(opposite, adjacent));
    } else {
      [opposite, adjacent] = [numer, denom];
      hypotenuse = sqrt(add(pow(denom, 2), pow(numer, 2)));
      inverse = atan(relation);
    }
    const substitution: [Expr, Expr][] = [
      [sin(theta), div(opposite, hypotenuse)],
      [cos(theta), div(adjacent, hypotenuse)],
      [tan(theta), div(opposite, adjacent)],
      [theta, inverse],
    ];
    return piecewise([trigsimp(subs(this.substep.eval(), substitution)), this.restriction]);
  }
  /**
   * Tests the substep.
   *
   * @returns Whether the substep contains an unknown integral.
   */
  containsDontKnow(): boolean {
    return this.substep.containsDontKnow();
  }
  protected override fields(): RuleField[] {
    return [this.theta, this.func, this.rewritten, this.substep, this.restriction];
  }
  protected override fieldNames(): readonly string[] {
    return ['theta', 'func', 'rewritten', 'substep', 'restriction'];
  }
}

/**
 * The integral of a/(b*x**2 + c): a/b/sqrt(c/b)*atan(x/sqrt(c/b)).
 *
 * @see SymPy `sympy.integrals.manualintegrate.ArctanRule`
 */
export class ArctanRule extends QuadraticRule {
  /**
   * Computes the inverse tangent.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const { a, b, c, variable: x } = this;
    return mul(div(div(a, b), sqrt(div(c, b))), atan(div(x, sqrt(div(c, b)))));
  }
}

/**
 * The integral of an orthogonal polynomial of the variable (SymPy JacobiRule, GegenbauerRule,
 * ChebyshevTRule, ChebyshevURule, LegendreRule, HermiteRule, LaguerreRule, AssocLaguerreRule).
 *
 * @see SymPy `sympy.integrals.manualintegrate.OrthogonalPolyRule`
 */
export class OrthogonalPolyRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param name - The polynomial family.
   * @param params - The degree and the other parameters before the variable.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The polynomial family. */
    readonly name: FnName,
    /** The degree and the other parameters before the variable. / */
    readonly params: readonly Expr[],
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the antiderivative of the polynomial.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const x = this.variable;
    const [n, a, b] = [at(this.params, 0), this.params[1] ?? S.Zero, this.params[2] ?? S.Zero];
    const f = (name: FnName, ...args: Expr[]): Expr => fn(name, args);
    switch (this.name) {
      case 'jacobi':
        return piecewise(
          [div(mul(2, f('jacobi', add(n, 1), add(a, -1), add(b, -1), x)), add(n, a, b)), Ne(add(n, a, b), 0)],
          [x, Eq(n, 0)],
          [add(div(mul(add(a, b, 2), pow(x, 2)), 4), div(mul(add(a, neg(b)), x), 2)), Eq(n, 1)]);
      case 'gegenbauer':
        return piecewise(
          [div(f('gegenbauer', add(n, 1), add(a, -1), x), mul(2, add(a, -1))), Ne(a, 1)],
          [div(f('chebyshevt', add(n, 1), x), add(n, 1)), Ne(n, -1)],
          [S.Zero, true]);
      case 'chebyshevt':
        return piecewise(
          [div(add(div(f('chebyshevt', add(n, 1), x), add(n, 1)), neg(div(f('chebyshevt', add(n, -1), x), add(n, -1)))), 2), Ne(fn('abs', [n]), 1)],
          [div(pow(x, 2), 2), true]);
      case 'chebyshevu':
        return piecewise([div(f('chebyshevt', add(n, 1), x), add(n, 1)), Ne(n, -1)], [S.Zero, true]);
      case 'legendre':
        return div(add(f('legendre', add(n, 1), x), neg(f('legendre', add(n, -1), x))), add(mul(2, n), 1));
      case 'hermite':
        return div(f('hermite', add(n, 1), x), mul(2, add(n, 1)));
      case 'laguerre':
        return add(f('laguerre', n, x), neg(f('laguerre', add(n, 1), x)));
      default:
        return neg(f('assoc_laguerre', add(n, 1), add(a, -1), x));
    }
  }
  protected override fields(): RuleField[] {
    return [fn(this.name, [...this.params, this.variable]), ...this.params];
  }
  protected override ruleName(): string {
    return ORTHOGONAL_RULE_NAMES.get(this.name) ?? 'AssocLaguerreRule';
  }
  protected override fieldNames(): readonly string[] {
    return ['n', 'a', 'b'];
  }
  protected override fieldTexts(): readonly string[] {
    return this.params.map(fieldText);
  }
}

/**
 * The integral of a special-function pattern with parameters a, b, ... (SymPy CiRule, ChiRule,
 * EiRule, SiRule, ShiRule, LiRule, ErfRule, FresnelCRule, FresnelSRule, PolylogRule,
 * UpperGammaRule, EllipticFRule, EllipticERule).
 *
 * @see SymPy `sympy.integrals.manualintegrate.IRule`
 */
export class SpecialFunctionRule extends AtomicRule {
  /**
   * Creates the rule.
   *
   * @param integrand - The integrand.
   * @param variable - The variable of integration.
   * @param name - The SymPy rule name (CiRule, ErfRule, ...).
   * @param params - The parameters of the matched pattern.
   */
  constructor(
    integrand: Expr,
    variable: Sym,
    /** The SymPy rule name (CiRule, ErfRule, ...). */
    readonly name: string,
    /** The parameters of the matched pattern. / */
    readonly params: readonly Expr[],
  ) {
    super(integrand, variable);
  }
  /**
   * Computes the antiderivative in terms of the special function.
   *
   * @returns The antiderivative.
   */
  eval(): Expr {
    const x = this.variable;
    const [a, b] = [at(this.params, 0), at(this.params, 1)];
    const c = this.params[2] ?? S.Zero;
    const f = (name: FnName, ...args: Expr[]): Expr => fn(name, args);
    const ax = mul(a, x);
    switch (this.name) {
      case 'CiRule': return add(mul(cos(b), f('Ci', ax)), neg(mul(sin(b), f('Si', ax))));
      case 'ChiRule': return add(mul(f('cosh', b), f('Chi', ax)), mul(f('sinh', b), f('Shi', ax)));
      case 'EiRule': return mul(exp(b), f('Ei', ax));
      case 'SiRule': return add(mul(sin(b), f('Ci', ax)), mul(cos(b), f('Si', ax)));
      case 'ShiRule': return add(mul(f('sinh', b), f('Chi', ax)), mul(f('cosh', b), f('Shi', ax)));
      case 'LiRule': return div(f('li', add(ax, b)), a);
      case 'ErfRule': {
        const factor = mul(S.Half, sqrt(S.Pi), exp(add(c, neg(div(pow(b, 2), mul(4, a))))));
        const erfi = mul(factor, pow(sqrt(a), -1), f('erfi', div(add(mul(2, a, x), b), mul(2, sqrt(a)))));
        if (isReal(a) !== true) return erfi;
        return piecewise([mul(factor, pow(sqrt(neg(a)), -1), f('erf', div(add(mul(-2, a, x), neg(b)), mul(2, sqrt(neg(a)))))), Lt(a, 0)], [erfi, true]);
      }
      case 'FresnelCRule':
      case 'FresnelSRule': {
        const phase = add(div(pow(b, 2), mul(4, a)), neg(c));
        const z = div(add(mul(2, a, x), b), sqrt(mul(2, a, S.Pi)));
        const [first, second] = this.name === 'FresnelCRule' ? [f('fresnelc', z), f('fresnels', z)] : [f('fresnels', z), neg(f('fresnelc', z))];
        return mul(div(sqrt(S.Pi), sqrt(mul(2, a))), add(mul(cos(phase), first), mul(sin(phase), second)));
      }
      case 'PolylogRule': return f('polylog', add(b, 1), ax);
      case 'LogarithmicDilogRule': {
        const rate = at(this.params, 3);
        const z = div(mul(-1, b, x), a);
        return div(add(mul(c, log(add(1, neg(z)))), mul(rate, f('polylog', S.Two, z))), b);
      }
      case 'UpperGammaRule': {
        const e = b;
        return div(mul(pow(x, e), pow(mul(-1, ax), neg(e)), f('uppergamma', add(e, 1), mul(-1, ax))), a);
      }
      case 'EllipticFRule': return div(f('elliptic_f', x, div(b, a)), sqrt(a));
      default: return mul(f('elliptic_e', x, div(b, a)), sqrt(a));
    }
  }
  protected override fields(): RuleField[] {
    return [...this.params];
  }
  protected override ruleName(): string {
    return this.name;
  }
  protected override fieldNames(): readonly string[] {
    return SPECIAL_FIELD_NAMES.get(this.name) ?? ['a', 'b'];
  }
}

/** The integrand and the variable of an integration step (SymPy IntegralInfo). */
interface IntegralInfo {
  readonly integrand: Expr;
  readonly symbol: Sym;
}
type RuleFn = (integral: IntegralInfo) => Rule | undefined;

/** The derivative of f in the form find_substitutions expects (SymPy manual_diff). */
function manualDiff(f: Expr, symbol: Sym): Expr {
  if (f.args.length && !isExpPow(f)) {
    const arg = at(f.args, 0);
    if (isFnOf(f, 'tan')) return mul(diff(arg, symbol), pow(sec(arg), 2));
    if (isFnOf(f, 'cot')) return mul(-1, diff(arg, symbol), pow(csc(arg), 2));
    if (isFnOf(f, 'sec')) return mul(diff(arg, symbol), sec(arg), tan(arg));
    if (isFnOf(f, 'csc')) return mul(-1, diff(arg, symbol), csc(arg), cot(arg));
    if (f instanceof Add) return add(...f.args.map((a) => manualDiff(a, symbol)));
    if (f instanceof Mul && f.args.length === 2 && at(f.args, 0) instanceof Rational) return mul(at(f.args, 0), manualDiff(at(f.args, 1), symbol));
  }
  return diff(f, symbol);
}

/** Reject malformed substitution arguments with the same range error as SymPy. */
function substitutionExpr(value: ExprLike | ReadonlyMap<ExprLike, ExprLike> | readonly (readonly [Expr, Expr])[]): Expr {
  if (value instanceof Expr || typeof value === 'number' || typeof value === 'bigint') return sympify(value);
  throw new RangeError('expected an expression');
}

/**
 * Substitutes expressions, also replacing powers of the argument of a logarithm.
 *
 * @param expr - The expression to evaluate.
 * @param args - The expression and its replacement, or the collection of substitution pairs.
 * @returns The expression after substitution.
 * @throws RangeError when the replacements are neither pairs nor an old and new expression.
 * @see SymPy `sympy.integrals.manualintegrate.manual_subs`
 */
export function manualSubs(expr: ExprLike, ...args: readonly (ExprLike | ReadonlyMap<ExprLike, ExprLike> | readonly (readonly [Expr, Expr])[])[]): Expr {
  let sequence: readonly (readonly [Expr, Expr])[];
  if (args.length === 2) sequence = [[substitutionExpr(at(args, 0)), substitutionExpr(at(args, 1))]];
  else if (args.length === 1 && args[0] instanceof Map) sequence = [...args[0]].map(([a, b]) => [sympify(a), sympify(b)]);
  else if (args.length === 1 && Array.isArray(args[0])) sequence = args[0];
  else throw new RangeError('subs accepts a sequence of pairs or an old and new expression');
  let result = sympify(expr);
  const extra: [Expr, Expr][] = [];
  for (const [old, replacement] of sequence) {
    if (isFnOf(old, 'log')) {
      const base = at(old.args, 0);
      result = mapBottomUp(result, (e) => (e instanceof Pow && e.base.key === base.key ? exp(mul(e.exp, replacement)) : e));
      extra.push([base, exp(replacement)]);
    }
  }
  return subs(result, [...sequence, ...extra]);
}

/** The degree of `e` in `x` as a polynomial (-oo for 0). */
function degreeIn(e: Expr, x: Expr): number {
  return Math.max(-Infinity, ...defined(polyCoefficients(e, x), 'polynomial').keys());
}

/**
 * Finds substitutions whose derivative divides the integrand and eliminates the integration variable.
 *
 * @param f - The integrand.
 * @param x - The integration variable.
 * @param u - The new integration variable.
 * @returns Candidate substitutions with their constant factors and transformed integrands.
 * @see SymPy `sympy.integrals.manualintegrate.find_substitutions`
 */
export function findSubstitutions(f: ExprLike, x: Sym, u: Sym): [Expr, Expr, Expr][] {
  const integrand = sympify(f);
  const results: [Expr, Expr, Expr][] = [];
  const testSubterm = (term: Expr, uDiff: Expr): [Expr, Expr] | undefined => {
    if (isZeroExpr(uDiff)) return undefined;
    const substituted = cancel(manualSubs(div(integrand, uDiff), term, u));
    if (substituted.has(x)) return undefined;
    if (isRationalFunction(integrand, x) && isRationalFunction(substituted, u)) {
      const before = Math.max(...asNumerDenom(integrand).map((t) => degreeIn(t, x)));
      const after = Math.max(...asNumerDenom(substituted).map((t) => degreeIn(t, u)));
      if (after > before) return undefined;
    }
    return asIndependent(substituted, [u], { asAdd: false });
  };
  const expSubterms = (term: Expr): Expr[] => {
    const linear: Rational[] = [];
    const terms: Expr[] = [];
    for (const e of find(term, isExpPow)) {
      const arg = at(fnArgs(e), 0);
      if (!arg.has(x)) continue;
      const c = div(arg, x);
      if (isInteger(c)) linear.push(c);
      else terms.push(e);
    }
    if (linear.length) {
      const g = linear.reduce((p, q) => gcdBig(p, q));
      terms.push(exp(mul(g, x)));
    }
    return terms;
  };
  const possibleSubterms = (term: Expr): Expr[] => {
    if (isExpPow(term) || (term instanceof Fn && (TRIG.has(term.name) || HYPERBOLIC.has(term.name) || INVERSE_TRIG.includes(term.name) || term.name === 'log'))) return [at(fnArgs(term), 0)];
    if (isHeaviside(term)) return [at(term.args, 0)];
    if (isFnOf(term, 'chebyshevt', 'chebyshevu', 'legendre', 'hermite', 'laguerre')) return [at(term.args, 1)];
    if (isFnOf(term, 'gegenbauer', 'assoc_laguerre')) return [at(term.args, 2)];
    if (isFnOf(term, 'jacobi')) return [at(term.args, 3)];
    if (term instanceof Mul || term instanceof Add) return term.args.flatMap((a) => [a, ...possibleSubterms(a)]);
    if (term instanceof Pow) {
      const r = term.args.filter((a) => a.has(x));
      if (isInteger(term.exp)) {
        const e = term.exp.p < 0n ? -term.exp.p : term.exp.p;
        r.push(...primefactors(e).filter((d) => d > 1n && d < e).map((d) => pow(term.base, Rational.of(d))));
        if (term.base instanceof Add) r.push(...possibleSubterms(term.base).filter((t) => t instanceof Pow && !isExpPow(t)));
      }
      return r;
    }
    return [];
  };
  const seen = new Set<string>();
  for (const term of [...possibleSubterms(integrand), ...expSubterms(integrand)]) {
    if (seen.has(term.key)) continue;
    seen.add(term.key);
    if (term.key === x.key) continue;
    let tested: [Expr, Expr] | undefined;
    try {
      tested = testSubterm(term, manualDiff(term, x));
    } catch (error) {
      // a node without a derivative (user extensions) or outside scalar arithmetic (vectors) is not a substitution
      if (error instanceof NotImplementedError || error instanceof TypeError) continue;
      throw error;
    }
    if (tested === undefined) continue;
    const [constant, newIntegrand] = tested;
    results.push([term, constant, newIntegrand]);
  }
  return results;
}

/** The greatest common divisor of two integers. */
function gcdBig(p: Rational, q: Rational): Rational {
  let [a, b] = [p.p < 0n ? -p.p : p.p, q.p < 0n ? -q.p : q.p];
  while (b) [a, b] = [b, a % b];
  return Rational.of(a);
}

/** SymPy rewriter: the integral of the rewritten integrand when the rewriting changes it and integrates. */
const rewriter = (condition: (integrand: Expr, symbol: Sym) => boolean, rewrite: (integrand: Expr, symbol: Sym) => Expr): RuleFn => ({ integrand, symbol }) => {
  if (!condition(integrand, symbol)) return undefined;
  const rewritten = rewrite(integrand, symbol);
  if (rewritten.key === integrand.key) return undefined;
  const substep = integralSteps(rewritten, symbol);
  return substep instanceof DontKnowRule ? undefined : new RewriteRule(integrand, symbol, rewritten, substep);
};

/** SymPy alternatives: the rules that apply, as an AlternativeRule when several do. */
const alternatives = (...rules: RuleFn[]): RuleFn => (integral) => {
  const alts: Rule[] = [];
  for (const rule of rules) {
    const result = rule(integral);
    if (result !== undefined && !(result instanceof DontKnowRule) && !alts.some((r) => r.key === result.key)) alts.push(result);
  }
  if (alts.length === 1) return at(alts, 0);
  if (!alts.length) return undefined;
  const doable = alts.filter((r) => !r.containsDontKnow());
  return new AlternativeRule(integral.integrand, integral.symbol, doable.length ? doable : alts);
};

/** The first rule that applies (SymPy do_one of null_safe rules). */
const doOne = (...rules: RuleFn[]): RuleFn => (integral) => {
  for (const rule of rules) {
    const result = rule(integral);
    if (result !== undefined) return result;
  }
  return undefined;
};

/** SymPy simplify(e) == 0. */
const simplifiesToZero = (e: Expr): boolean => isZeroExpr(simplify(e));

function powerRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const [base, expt] = asBaseExp(integrand);
  if (!expt.has(symbol) && base instanceof Sym) {
    if (simplifiesToZero(add(expt, 1))) return new ReciprocalRule(integrand, symbol, base);
    return new PowerRule(integrand, symbol, base, expt);
  }
  if (!base.has(symbol) && expt instanceof Sym) {
    const rule = new ExpRule(integrand, symbol, base, expt);
    const zero = fact(log(base), 'zero');
    if (zero === false) return rule;
    if (zero === true) return new ConstantRule(S.One, symbol);
    return new PiecewiseRule(integrand, symbol, [[rule, Ne(log(base), 0)], [new ConstantRule(S.One, symbol), S.true]]);
  }
  return undefined;
}

function expRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const arg = at(fnArgs(integrand), 0);
  return arg instanceof Sym ? new ExpRule(integrand, symbol, S.E, arg) : undefined;
}

function orthogonalPolyRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  if (!(integrand instanceof Fn) || !ORTHOGONAL.has(integrand.name) || integrand.name === 'hermite_prob') return undefined;
  const index = ({ jacobi: 3, gegenbauer: 2, assoc_laguerre: 2 } as Record<string, number>)[integrand.name] ?? 1;
  const params = integrand.args.slice(0, index);
  if (integrand.args[index]?.key === symbol.key && !params.some((v) => v.has(symbol))) return new OrthogonalPolyRule(integrand, symbol, integrand.name, params);
  return undefined;
}

/** The patterns of the special-function rules in a dummy variable: [class test, pattern, constraint, rule name]. */
let specialPatterns: [(e: Expr) => boolean, Expr, ((vals: Expr[]) => boolean) | undefined, string][] | undefined;
const specialSymbol = new Dummy('x');
let specialWilds: Wild[] = [];

function specialFunctionRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  if (integrand instanceof Mul && integrand.args.length === 2) {
    const logarithm = integrand.args.find((term): term is Fn => term instanceof Fn && term.name === 'log');
    const reciprocal = integrand.args.find((term): term is Pow => term instanceof Pow && term.exp.equals(S.NegOne));
    if (logarithm && reciprocal) {
      const coefficients = polyCoefficients(reciprocal.base, symbol);
      const a = coefficients?.get(0), b = coefficients?.get(1);
      if (coefficients?.size === 2 && a && b && isPositive(a) === true && isPositive(b) === true) {
        // Integration by parts reduces a reciprocal monomial logarithm to a dilogarithm.
        const rate = cancel(mul(symbol, diff(logarithm, symbol)));
        if (rate instanceof Rational && rate.isNegative) {
          return new SpecialFunctionRule(integrand, symbol, 'LogarithmicDilogRule', [a, b, logarithm, rate]);
        }
      }
    }
  }
  if (specialPatterns === undefined) {
    const x = specialSymbol;
    const notZero = (v: Expr): boolean => fact(v, 'zero') !== true;
    const a = new Wild('a', { exclude: [x], properties: [notZero] });
    const b = new Wild('b', { exclude: [x] });
    const c = new Wild('c', { exclude: [x] });
    const d = new Wild('d', { exclude: [x], properties: [notZero] });
    const e = new Wild('e', { exclude: [x], properties: [(v) => !(fact(v, 'nonnegative') === true && fact(v, 'integer') === true)] });
    specialWilds = [a, b, c, d, e];
    const linear = add(mul(a, x), b);
    const quadratic = add(mul(a, pow(x, 2)), mul(b, x), c);
    const isMul = (v: Expr): boolean => v instanceof Mul;
    const isPowNode = (v: Expr): boolean => v instanceof Pow && !isExpPow(v);
    const sinSq = pow(new Fn('sin', [x]), 2);
    specialPatterns = [
      [isMul, div(new Pow(S.E, linear), x), undefined, 'EiRule'],
      [isMul, div(new Fn('cos', [linear]), x), undefined, 'CiRule'],
      [isMul, div(new Fn('cosh', [linear]), x), undefined, 'ChiRule'],
      [isMul, div(new Fn('sin', [linear]), x), undefined, 'SiRule'],
      [isMul, div(new Fn('sinh', [linear]), x), undefined, 'ShiRule'],
      [isPowNode, div(1, new Fn('log', [linear])), undefined, 'LiRule'],
      [isExpPow, new Pow(S.E, quadratic), undefined, 'ErfRule'],
      [(v) => isFnOf(v, 'sin'), new Fn('sin', [quadratic]), undefined, 'FresnelSRule'],
      [(v) => isFnOf(v, 'cos'), new Fn('cos', [quadratic]), undefined, 'FresnelCRule'],
      [isMul, mul(pow(x, e), new Pow(S.E, mul(a, x))), undefined, 'UpperGammaRule'],
      [isMul, div(new Fn('polylog', [b, mul(a, x)]), x), undefined, 'PolylogRule'],
      [isPowNode, div(1, sqrt(add(a, mul(-1, d, sinSq)))), (vals) => at(vals, 0).key !== at(vals, 1).key, 'EllipticFRule'],
      [isPowNode, sqrt(add(a, mul(-1, d, sinSq))), (vals) => at(vals, 0).key !== at(vals, 1).key, 'EllipticERule'],
    ];
  }
  const local = subs(integrand, [[symbol, specialSymbol]]);
  for (const [isType, pattern, constraint, name] of specialPatterns) {
    if (!isType(local)) continue;
    const m = match(local, pattern);
    if (m === undefined) continue;
    const vals = specialWilds.flatMap((w) => {
      const v = m.get(w);
      return v === undefined ? [] : [v];
    });
    if (constraint === undefined || constraint(vals)) return new SpecialFunctionRule(integrand, symbol, name, vals);
  }
  return undefined;
}

/** SymPy _add_degenerate_step: the generic step under its condition, then the degenerate one. */
function addDegenerateStep(genericCond: Expr, genericStep: Rule, degenerateStep: Rule | undefined): Rule {
  if (degenerateStep === undefined) return genericStep;
  const subfunctions: (readonly [Rule, Expr])[] = genericStep instanceof PiecewiseRule
    ? genericStep.subfunctions.map(([step, cond]) => [step, simplify(and(cond, genericCond))] as const)
    : [[genericStep, genericCond]];
  if (degenerateStep instanceof PiecewiseRule) subfunctions.push(...degenerateStep.subfunctions);
  else subfunctions.push([degenerateStep, S.true]);
  return new PiecewiseRule(genericStep.integrand, genericStep.variable, subfunctions);
}

/**
 * The coefficients of `e` written as a sum of terms c*x**k with 0 <= k <= maxDegree, read from its
 * terms without expanding them (the match of a + b*x + c*x**2 with wildcards free of x).
 */
function structuralCoeffs(e: Expr, x: Sym, maxDegree: number): Map<number, Expr> | undefined {
  const out = new Map<number, Expr>();
  for (const term of e instanceof Add ? e.args : [e]) {
    const [c, rest] = asIndependent(term, [x], { asAdd: false });
    const k = isOneExpr(rest) ? 0 : rest.key === x.key ? 1 : rest instanceof Pow && rest.base.key === x.key && isInteger(rest.exp) ? Number(rest.exp.p) : -1;
    if (k < 0 || k > maxDegree) return undefined;
    out.set(k, add(out.get(k) ?? S.Zero, c));
  }
  return out;
}

/** The constant and the slope of `e` as a + b*x with b free of x and nonzero (a match of a + b*x). */
function linearCoeffs(e: Expr, x: Sym): [Expr, Expr] | undefined {
  const pc = structuralCoeffs(e, x, 1);
  if (pc === undefined || !pc.has(1)) return undefined;
  return [pc.get(0) ?? S.Zero, getOrThrow(pc, 1)];
}

function nestedPowRule({ integrand, symbol: x }: IntegralInfo): Rule | undefined {
  let genericCond: Expr = S.true;
  // the base and the total exponent of a product of powers of one linear base (undefined: no match)
  const getBaseExp = (e: Expr): [Expr, Expr] | undefined => {
    if (!e.has(x)) return [S.One, S.Zero];
    if (e instanceof Mul) {
      const found = e.args.map(getBaseExp).filter((r): r is [Expr, Expr] => r !== undefined);
      if (found.length < e.args.length) return undefined;
      const bases = new Map(found.filter(([b]) => !isOneExpr(b)).map(([b]) => [b.key, b] as const));
      return bases.size === 1 ? [at([...bases.values()], 0), add(...found.map(([, ex]) => ex))] : undefined;
    }
    if (e instanceof Pow && !isExpPow(e)) {
      const inner = e.exp.has(x) ? undefined : getBaseExp(e.base);
      return inner === undefined ? undefined : [inner[0], mul(inner[1], e.exp)];
    }
    const lin = linearCoeffs(e, x);
    if (lin === undefined) return undefined;
    const [a, b] = lin;
    genericCond = Ne(b, 0);
    return [add(x, div(a, b)), S.One];
  };
  const found = getBaseExp(integrand);
  if (found === undefined) return undefined;
  const [base, exponent] = found;
  const degenerate = genericCond === S.true ? undefined : new ConstantRule(subs(integrand, [[x, S.Zero]]), x);
  return addDegenerateStep(genericCond, new NestedPowRule(integrand, x, base, exponent), degenerate);
}

/** The coefficients a, b, c (c != 0) of a + b*x + c*x**2. */
function quadraticCoeffs(e: Expr, x: Sym): [Expr, Expr, Expr] | undefined {
  const pc = structuralCoeffs(e, x, 2);
  if (pc === undefined || !pc.has(2) || isZeroExpr(getOrThrow(pc, 2))) return undefined;
  return [pc.get(0) ?? S.Zero, pc.get(1) ?? S.Zero, getOrThrow(pc, 2)];
}

/** SymPy inverse_trig_rule: 1/sqrt and sqrt of a quadratic, with degenerate=False on the recursive calls. */
function inverseTrigRule(integrand: Expr, symbol: Sym, degenerate = true): Rule | undefined {
  const [base, e] = asBaseExp(integrand);
  const q = quadraticCoeffs(base, symbol);
  if (q === undefined) return undefined;
  const [a, b, c] = q;
  const makeInverseTrig = (kind: 'asin' | 'asinh', a0: Expr, signA: number, c0: Expr, signC: number, h: Expr): Rule => {
    const uVar = new Dummy('u');
    const rewritten = div(1, sqrt(add(mul(signA, a0), mul(signC, c0, pow(add(symbol, neg(h)), 2)))));
    let quadraticBase: Expr = mul(sqrt(div(c0, a0)), add(symbol, neg(h)));
    const constant = div(1, sqrt(c0));
    let uFunc: Expr | undefined;
    if (quadraticBase.key !== symbol.key) {
      uFunc = quadraticBase;
      quadraticBase = uVar;
    }
    const standardForm = div(1, sqrt(add(signA, mul(signC, pow(quadraticBase, 2)))));
    const qb = uFunc === undefined ? symbol : uVar;
    let substep: Rule = kind === 'asin' ? new ArcsinRule(standardForm, qb) : new ArcsinhRule(standardForm, qb);
    if (!isOneExpr(constant)) substep = new ConstantTimesRule(mul(constant, standardForm), symbol, constant, standardForm, substep);
    if (uFunc !== undefined) substep = new URule(rewritten, symbol, uVar, uFunc, substep);
    if (!isZeroExpr(h)) substep = new CompleteSquareRule(integrand, symbol, rewritten, substep);
    return substep;
  };
  const genericCond = Ne(c, 0);
  let degenerateStep: Rule | undefined;
  if (!degenerate || genericCond === S.true) degenerateStep = undefined;
  else if (fact(b, 'zero') === true) degenerateStep = new ConstantRule(pow(a, e), symbol);
  else degenerateStep = sqrtLinearRule({ integrand: pow(add(a, mul(b, symbol)), e), symbol });
  if (simplifiesToZero(add(mul(2, e), 1))) {
    const h = neg(div(b, mul(2, c)));
    const k = add(a, neg(div(pow(b, 2), mul(4, c))));
    const nonSquareCond = Ne(k, 0);
    const squareStep = nonSquareCond === S.true ? undefined : new NestedPowRule(div(1, sqrt(mul(c, pow(add(symbol, neg(h)), 2)))), symbol, add(symbol, neg(h)), S.NegOne);
    if (nonSquareCond === S.false) return squareStep;
    const genericStep = new ReciprocalSqrtQuadraticRule(integrand, symbol, a, b, c);
    let step = addDegenerateStep(nonSquareCond, genericStep, squareStep);
    if (isReal(k) === true && isReal(c) === true) {
      const rules: [Rule, Expr][] = [];
      for (const [kind, a0, signA, c0, signC, cond] of [
        ['asin', k, 1, neg(c), -1, and(Gt(k, 0), Lt(c, 0))],
        ['asinh', k, 1, c, 1, and(Gt(k, 0), Gt(c, 0))],
      ] as const) {
        if (cond === S.true) return makeInverseTrig(kind, a0, signA, c0, signC, h);
        if (cond !== S.false) rules.push([makeInverseTrig(kind, a0, signA, c0, signC, h), cond]);
      }
      if (rules.length) {
        if (isPositive(k) !== true) rules.push([genericStep, S.true]);
        step = new PiecewiseRule(integrand, symbol, rules);
      } else step = genericStep;
    }
    return addDegenerateStep(genericCond, step, degenerateStep);
  }
  if (e.key === S.Half.key) return addDegenerateStep(genericCond, new SqrtQuadraticRule(integrand, symbol, a, b, c), degenerateStep);
  return undefined;
}

function addRule({ integrand, symbol }: IntegralInfo): Rule {
  return new AddRule(integrand, symbol, asOrderedTerms(integrand).map((g) => integralSteps(g, symbol)));
}

function mulRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const [coeff, f] = asIndependent(integrand, [symbol], { asAdd: false });
  if (isOneExpr(coeff)) return undefined;
  return new ConstantTimesRule(integrand, symbol, coeff, f, integralSteps(f, symbol));
}

/** Counts the integrations by parts with a periodic u (SymPy _parts_u_cache). */
const partsUCache = new Map<string, number>();
const cacheDummy = new Dummy('z');

/** SymPy _parts_rule: u and dv by the LIATE order, with v and du. */
function partsRuleParts(integrandIn: Expr, symbol: Sym): [Expr, Expr, Expr, Expr, Rule] | undefined {
  const pullOutAlgebraic = (e0: Expr): [Expr, Expr] | undefined => {
    const e = together(cancel(e0));
    const algebraic = e instanceof Piecewise || !(e instanceof Mul) ? [] : e.args.filter((arg) => isAlgebraicExpr(arg, [symbol]));
    if (!algebraic.length) return undefined;
    const u = mul(...algebraic);
    return [u, cancel(div(e, u))];
  };
  const pullOutU = (...names: string[]) => (e: Expr): [Expr, Expr] | undefined => {
    if (!hasFn(e, names)) return undefined;
    const args = e.args.filter((arg) => (names.includes('exp') && isExpPow(arg)) || isFnOf(arg, ...names));
    if (!args.length) return undefined;
    const u = mul(...args);
    return [u, div(e, u)];
  };
  const liate = [pullOutU('log'), pullOutU(...INVERSE_TRIG), pullOutAlgebraic, pullOutU('sin', 'cos'), pullOutU('exp')];
  const dummy = new Dummy('temporary');
  const integrand = isFnOf(integrandIn, 'log', ...INVERSE_TRIG) ? mul(dummy, integrandIn) : integrandIn;
  for (const [index, rule] of liate.entries()) {
    const result = rule(integrand);
    if (result === undefined) continue;
    let [u, dv] = result;
    if (!hasFree(u, symbol) && !u.has(dummy)) return undefined;
    u = subs(u, [[dummy, S.One]]);
    dv = subs(dv, [[dummy, S.One]]);
    if (rule === pullOutAlgebraic && !isPolynomial(u, symbol)) return undefined;
    if (isFnOf(u, 'log')) {
      const recDv = div(1, dv);
      if (isPolynomial(recDv, symbol) && degreeIn(recDv, symbol) === 1) return undefined;
    }
    if (rule === pullOutAlgebraic && (dv instanceof Derivative || hasFn(dv, [...TRIG]) || (dv instanceof Fn && ORTHOGONAL.has(dv.name)))) {
      const vStep = integralSteps(dv, symbol);
      if (vStep.containsDontKnow()) return undefined;
      return [u, dv, vStep.eval(), diff(u, symbol), vStep];
    }
    let accept = false;
    if (index < 2) accept = true;
    else if (rule === pullOutAlgebraic && dv.args.length && dv.args.every((a) => isFnOf(a, 'sin', 'cos') || isExpPow(a))) accept = true;
    else {
      for (const lrule of liate.slice(index + 1)) {
        const r = lrule(integrand);
        if (r !== undefined && isZeroExpr(cancel(add(subs(r[0], [[dummy, S.One]]), neg(dv))))) {
          accept = true;
          break;
        }
      }
    }
    if (accept) {
      const vStep = integralSteps(simplify(dv), symbol);
      if (!vStep.containsDontKnow()) return [u, dv, vStep.eval(), diff(u, symbol), vStep];
    }
  }
  return undefined;
}

function partsRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  // (a constant factor is taken out by mul_rule before)
  const result = partsRuleParts(integrand, symbol);
  const steps: [Expr, Expr, Expr, Expr, Rule][] = [];
  if (result !== undefined) {
    let [u, dv, v, du, vStep] = result;
    steps.push(result);
    if (isFnOf(u, 'sin', 'cos', 'sinh', 'cosh') || isExpPow(u)) {
      const cacheKey = xreplace(u, [[symbol, cacheDummy]]).key;
      const count = partsUCache.get(cacheKey) ?? 0;
      if (count > 2) return undefined;
      partsUCache.set(cacheKey, count + 1);
    }
    for (let i = 0; i < 4; i++) {
      const coefficient = cancel(div(mul(v, du), integrand));
      if (isOneExpr(coefficient)) break;
      if (!coefficient.has(symbol)) {
        return new CyclicPartsRule(integrand, symbol,
          steps.map(([su, sdv, , , svStep]) => new PartsRule(integrand, symbol, su, sdv, svStep, undefined)), mul(pow(-1, steps.length), coefficient));
      }
      const [nextConstant, nextIntegrand] = splitCoeff(mul(v, du));
      const next = partsRuleParts(nextIntegrand, symbol);
      if (next === undefined) break;
      [u, dv, v, du, vStep] = next;
      u = mul(u, nextConstant);
      du = mul(du, nextConstant);
      steps.push([u, dv, v, du, vStep]);
    }
  }
  const makeSecondStep = (rest: readonly [Expr, Expr, Expr, Expr, Rule][], e: Expr): Rule => {
    const [head, ...tail] = rest;
    if (head === undefined) return integralSteps(e, symbol);
    const [u, dv, v, du, vStep] = head;
    return new PartsRule(e, symbol, u, dv, vStep, makeSecondStep(tail, mul(v, du)));
  };
  const [head, ...tail] = steps;
  if (head === undefined) return undefined;
  const [u, dv, v, du, vStep] = head;
  return new PartsRule(integrand, symbol, u, dv, vStep, makeSecondStep(tail, mul(v, du)));
}

function trigRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  if (integrand.key === sin(symbol).key) return new SinRule(integrand, symbol);
  if (integrand.key === cos(symbol).key) return new CosRule(integrand, symbol);
  if (integrand.key === pow(sec(symbol), 2).key) return new Sec2Rule(integrand, symbol);
  if (integrand.key === pow(csc(symbol), 2).key) return new Csc2Rule(integrand, symbol);
  let rewritten: Expr;
  if (isFnOf(integrand, 'tan')) rewritten = div(sin(at(integrand.args, 0)), cos(at(integrand.args, 0)));
  else if (isFnOf(integrand, 'cot')) rewritten = div(cos(at(integrand.args, 0)), sin(at(integrand.args, 0)));
  else if (isFnOf(integrand, 'sec')) {
    const arg = at(integrand.args, 0);
    rewritten = div(add(pow(sec(arg), 2), mul(tan(arg), sec(arg))), add(sec(arg), tan(arg)));
  } else if (isFnOf(integrand, 'csc')) {
    const arg = at(integrand.args, 0);
    rewritten = div(add(pow(csc(arg), 2), mul(cot(arg), csc(arg))), add(csc(arg), cot(arg)));
  } else return undefined;
  return new RewriteRule(integrand, symbol, rewritten, integralSteps(rewritten, symbol));
}

function trigProductRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  if (integrand.key === mul(sec(symbol), tan(symbol)).key) return new SecTanRule(integrand, symbol);
  if (integrand.key === mul(csc(symbol), cot(symbol)).key) return new CscCotRule(integrand, symbol);
  return undefined;
}

function quadraticDenomRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const [num, den] = asNumerDenom(integrand);
  if (num.has(symbol)) {
    // (a*x + b)/(c*x**2 + d*x + e)
    const lin = structuralCoeffs(num, symbol, 1);
    const q = quadraticCoeffs(den, symbol);
    if (lin === undefined || !lin.has(1) || q === undefined) return undefined;
    const [a, b] = [getOrThrow(lin, 1), lin.get(0) ?? S.Zero];
    const [e, d, c] = q;
    const denominator = add(mul(c, pow(symbol, 2)), mul(d, symbol), e);
    const constant = div(a, mul(2, c));
    const numer1 = add(mul(2, c, symbol), d);
    const numer2 = add(neg(mul(constant, d)), b);
    const u = new Dummy('u');
    let step1: Rule = new URule(integrand, symbol, u, denominator, integralSteps(pow(u, -1), u));
    if (!isOneExpr(constant)) step1 = new ConstantTimesRule(div(mul(constant, numer1), denominator), symbol, constant, div(numer1, denominator), step1);
    if (fact(numer2, 'zero') === true) return step1;
    const step2 = integralSteps(div(numer2, denominator), symbol);
    const substeps = new AddRule(integrand, symbol, [step1, step2]);
    const rewritten = add(div(mul(constant, numer1), denominator), div(numer2, denominator));
    return new RewriteRule(integrand, symbol, rewritten, substeps);
  }
  const q = quadraticCoeffs(den, symbol);
  if (q === undefined) return undefined;
  const [c, bLin, b] = q;
  const a = num;
  if (isZeroExpr(bLin)) {
    // a/(b*x**2 + c)
    const generalRule = new ArctanRule(integrand, symbol, a, b, c);
    if (fact(b, 'extended_real') === true && fact(c, 'extended_real') === true) {
      const positiveCond = Gt(div(c, b), 0);
      if (positiveCond === S.true) return generalRule;
      const coeff = div(a, mul(2, sqrt(neg(c)), sqrt(b)));
      const constant = sqrt(neg(div(c, b)));
      const r1 = div(1, add(symbol, neg(constant)));
      const r2 = div(1, add(symbol, constant));
      const logSteps = [new ReciprocalRule(r1, symbol, add(symbol, neg(constant))), new ConstantTimesRule(neg(r2), symbol, S.NegOne, r2, new ReciprocalRule(r2, symbol, add(symbol, constant)))];
      const sub = add(r1, neg(r2));
      let rewritten = sub;
      let negativeStep: Rule = new AddRule(sub, symbol, logSteps);
      if (!isOneExpr(coeff)) {
        rewritten = new Mul([coeff, sub]);
        negativeStep = new ConstantTimesRule(rewritten, symbol, coeff, sub, negativeStep);
      }
      negativeStep = new RewriteRule(integrand, symbol, rewritten, negativeStep);
      if (positiveCond === S.false) return negativeStep;
      return new PiecewiseRule(integrand, symbol, [[generalRule, positiveCond], [negativeStep, S.true]]);
    }
    let power: Rule = new PowerRule(integrand, symbol, symbol, Rational.of(-2));
    if (!isOneExpr(b)) power = new ConstantTimesRule(integrand, symbol, div(1, b), pow(symbol, -2), power);
    return new PiecewiseRule(integrand, symbol, [[generalRule, Ne(c, 0)], [power, S.true]]);
  }
  // a/(b*x**2 + c*x + d): complete the square with u = x + c/(2*b)
  const u = new Dummy('u');
  const uFunc = add(symbol, div(bLin, mul(2, b)));
  const integrand2 = subs(integrand, [[symbol, add(u, neg(div(bLin, mul(2, b))))]]);
  return new URule(integrand2, symbol, u, uFunc, integralSteps(integrand2, u));
}

function sqrtLinearRule({ integrand, symbol: x }: IntegralInfo): Rule | undefined {
  let [a0, b0]: [Expr, Expr] = [S.Zero, S.Zero];
  const bases: Expr[] = [], qs: bigint[] = [], bs: Expr[] = [];
  for (const p of find(integrand, (e) => e instanceof Pow && !isExpPow(e))) {
    const [base, e] = asBaseExp(p);
    if (isInteger(e) || !base.has(x)) continue;
    if (!(e instanceof Rational)) return undefined;
    const lin = linearCoeffs(base, x);
    if (lin === undefined) continue;
    const [a1, b1] = lin;
    if (add(mul(a0, b1), neg(mul(a1, b0))).key !== S.Zero.key || isNonNegative(div(b0, b1)) !== true) return undefined;
    if (isZeroExpr(b0) || Gt(div(b0, b1), 1) === S.true) [a0, b0] = [a1, b1];
    bases.push(base);
    bs.push(b1);
    qs.push(e.q);
  }
  if (isZeroExpr(b0)) return undefined;
  const q0 = qs.reduce((p, q) => lcm(p, q), 1n);
  const uX = pow(add(a0, mul(b0, x)), Rational.of(1n, q0));
  const u = new Dummy('u');
  // base**(k/q) becomes ((b/b0)**(1/q)*u**(q0/q))**k
  const slopes = new Map(bases.map((base, i) => [base.key, at(bs, i)] as const));
  const powers = mapBottomUp(integrand, (t) => {
    const slope = t instanceof Pow && !isExpPow(t) && t.exp instanceof Rational && !t.exp.isInteger ? slopes.get(t.base.key) : undefined;
    return t instanceof Pow && slope !== undefined ? mul(pow(div(slope, b0), t.exp), pow(u, mul(q0, t.exp))) : t;
  });
  const substituted = subs(powers, [[x, div(add(pow(u, Rational.of(q0)), neg(a0)), b0)]]);
  const substep = integralSteps(div(mul(substituted, pow(u, Rational.of(q0 - 1n)), Rational.of(q0)), b0), u);
  if (substep.containsDontKnow()) return undefined;
  let step: Rule = new URule(integrand, x, u, uX, substep);
  const genericCond = Ne(b0, 0);
  if (genericCond !== S.true) {
    const simplified = subs(integrand, bs.map((b): [Expr, Expr] => [b, S.Zero]));
    step = new PiecewiseRule(integrand, x, [[step, genericCond], [integralSteps(simplified, x), S.true]]);
  }
  return step;
}

/** SymPy sqrt_quadratic_rule. */
function sqrtQuadraticSteps(integrand: Expr, x: Sym, degenerate = true): Rule | undefined {
  // f*sqrt(a + b*x + c*x**2)**n with an odd n and a polynomial f
  const factors = integrand instanceof Mul ? integrand.args : [integrand];
  const root = factors.find((t): t is Pow => t instanceof Pow && t.exp instanceof Rational && t.exp.q === 2n && quadraticCoeffs(t.base, x) !== undefined);
  if (root === undefined || !(root.exp instanceof Rational)) return undefined;
  const [a, b, c] = defined(quadraticCoeffs(root.base, x), 'quadratic');
  const n = Number(root.exp.p);
  const f = mul(...factors.filter((t) => t !== root));
  const fPoly = polyCoefficients(f, x);
  if (fPoly === undefined) return undefined;
  const genericCond = Ne(c, 0);
  let degenerateStep: Rule | undefined;
  if (!degenerate || genericCond === S.true) degenerateStep = undefined;
  else if (fact(b, 'zero') === true) degenerateStep = integralSteps(mul(f, pow(sqrt(a), n)), x);
  else degenerateStep = sqrtLinearRule({ integrand: mul(f, pow(sqrt(add(a, mul(b, x))), n)), symbol: x });
  const quadratic = add(a, mul(b, x), mul(c, pow(x, 2)));
  // (a constant numerator over the root is a power integrand or carries a constant factor, which the
  // inverse trigonometric rule and mul_rule take first, so the numerator has degree 1 or more)
  const sqrtQuadraticDenomRule = (numer: Expr, e: Expr): Rule => {
    const denom = sqrt(quadratic);
    const pc = defined(polyCoefficients(numer, x), 'polynomial');
    const deg = degreeIn(numer, x);
    if (deg > 1) return new SqrtQuadraticDenomRule(e, x, a, b, c, Array.from({ length: deg + 1 }, (_, i) => pc.get(deg - i) ?? S.Zero));
    const A = div(getOrThrow(pc, 1), mul(2, c));
    const B = add(pc.get(0) ?? S.Zero, neg(mul(A, b)));
    const preSubstitute = div(add(mul(2, c, x), b), denom);
    const u = new Dummy('u');
    let linearStep: Rule = new URule(preSubstitute, x, u, quadratic, new PowerRule(div(1, sqrt(u)), u, u, S.NegHalf));
    if (!isOneExpr(A)) linearStep = new ConstantTimesRule(mul(A, preSubstitute), x, A, preSubstitute, linearStep);
    if (isZeroExpr(B)) return linearStep;
    let constantStep = defined(inverseTrigRule(div(1, denom), x, false), 'inverse trigonometric step');
    if (!isOneExpr(B)) constantStep = new ConstantTimesRule(div(B, denom), x, B, div(1, denom), constantStep);
    const sum = new Add([mul(A, preSubstitute), div(B, denom)]);
    return new RewriteRule(e, x, sum, new AddRule(sum, x, [linearStep, constantStep]));
  };
  let genericStep: Rule;
  if (n > 0) {
    const numer = expand(mul(f, pow(quadratic, (n + 1) / 2)));
    const rewritten = div(numer, sqrt(quadratic));
    genericStep = new RewriteRule(integrand, x, rewritten, sqrtQuadraticDenomRule(numer, rewritten));
  } else if (n === -1) genericStep = sqrtQuadraticDenomRule(f, integrand);
  else return undefined;
  return addDegenerateStep(genericCond, genericStep, degenerateStep);
}

function hyperbolicRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  if (!(integrand instanceof Fn && HYPERBOLIC.has(integrand.name) && at(integrand.args, 0).key === symbol.key)) return undefined;
  const name = integrand.name;
  if (name === 'sinh') return new SinhRule(integrand, symbol);
  if (name === 'cosh') return new CoshRule(integrand, symbol);
  const u = new Dummy('u');
  if (name === 'tanh' || name === 'coth') {
    const [num, den]: [FnName, FnName] = name === 'tanh' ? ['sinh', 'cosh'] : ['cosh', 'sinh'];
    const rewritten = div(fn(num, [symbol]), fn(den, [symbol]));
    return new RewriteRule(integrand, symbol, rewritten, new URule(rewritten, symbol, u, fn(den, [symbol]), new ReciprocalRule(div(1, u), u, u)));
  }
  const rewritten = rewrite(integrand, 'tanh');
  const half = fn('tanh', [div(symbol, 2)]);
  if (name === 'sech') return new RewriteRule(integrand, symbol, rewritten, new URule(rewritten, symbol, u, half, new ArctanRule(div(2, add(pow(u, 2), 1)), u, S.Two, S.One, S.One)));
  return new RewriteRule(integrand, symbol, rewritten, new URule(rewritten, symbol, u, half, new ReciprocalRule(div(1, u), u, u)));
}

/**
 * The match of `integrand` against f(a*x)**m*g(b*x)**n with integers m, n and a, b free of x
 * (SymPy sincos, tansec and cotcsc patterns); an absent factor has a zero coefficient and power.
 */
function trigPowerMatch(integrand: Expr, symbol: Sym, f: string, g: string): [Expr, Expr, Rational, Rational] | undefined {
  let [a, b]: [Expr, Expr] = [S.Zero, S.Zero];
  let [m, n] = [Rational.of(0), Rational.of(0)];
  const seen = new Set<string>();
  for (const factor of integrand instanceof Mul ? integrand.args : [integrand]) {
    const [base, e] = factor instanceof Pow && !isExpPow(factor) ? [factor.base, factor.exp] : [factor, S.One];
    if (!isInteger(e) || !(base instanceof Fn) || (base.name !== f && base.name !== g) || seen.has(base.name)) return undefined;
    const coefficient = div(at(base.args, 0), symbol);
    if (coefficient.has(symbol)) return undefined;
    seen.add(base.name);
    if (base.name === f) [a, m] = [coefficient, e];
    else [b, n] = [coefficient, e];
  }
  return [a, b, m, n];
}

/** Replaces the negative integer powers of `old` by positive powers of `replacement` (SymPy subs of 1/old). */
const replaceReciprocal = (e: Expr, old: Expr, replacement: Expr): Expr => mapBottomUp(e, (t) =>
  t instanceof Pow && t.base.key === old.key && isInteger(t.exp) && t.exp.isNegative ? pow(replacement, neg(t.exp)) : t);

/** A RewriteRule to `rewritten` when it differs from the integrand (SymPy trig_rewriter). */
function trigRewrite(integrand: Expr, symbol: Sym, rewritten: Expr): Rule | undefined {
  return rewritten.key === integrand.key ? undefined : new RewriteRule(integrand, symbol, rewritten, integralSteps(rewritten, symbol));
}

const isEven = (n: Rational): boolean => n.isInteger && n.p % 2n === 0n;
const isOdd = (n: Rational): boolean => n.isInteger && n.p % 2n !== 0n;

function trigSincosRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  if (!hasFn(integrand, ['sin', 'cos'])) return undefined;
  const r = trigPowerMatch(integrand, symbol, 'sin', 'cos');
  if (r === undefined) return undefined;
  const [a, b, m, n] = r;
  const x = symbol;
  if (isEven(m) && isEven(n) && m.p >= 0n && n.p >= 0n) {
    return trigRewrite(integrand, x, mul(pow(div(add(1, neg(cos(mul(2, a, x)))), 2), div(m, 2)), pow(div(add(1, cos(mul(2, b, x))), 2), div(n, 2))));
  }
  if (isOdd(m) && m.p >= 3n) return trigRewrite(integrand, x, mul(pow(add(1, neg(pow(cos(mul(a, x)), 2))), div(add(m, -1), 2)), sin(mul(a, x)), pow(cos(mul(b, x)), n)));
  if (isOdd(n) && n.p >= 3n) return trigRewrite(integrand, x, mul(pow(add(1, neg(pow(sin(mul(b, x)), 2))), div(add(n, -1), 2)), cos(mul(b, x)), pow(sin(mul(a, x)), m)));
  return undefined;
}

function trigTansecRule({ integrand: integrandIn, symbol }: IntegralInfo): Rule | undefined {
  const integrand = replaceReciprocal(integrandIn, cos(symbol), sec(symbol));
  if (!hasFn(integrand, ['tan', 'sec'])) return undefined;
  const r = trigPowerMatch(integrand, symbol, 'tan', 'sec');
  if (r === undefined) return undefined;
  const [a, b, m, n] = r;
  const x = symbol;
  if (isOdd(m)) return trigRewrite(integrand, x, mul(pow(add(pow(sec(mul(a, x)), 2), -1), div(add(m, -1), 2)), tan(mul(a, x)), pow(sec(mul(b, x)), n)));
  if (isEven(n) && n.p >= 4n) return trigRewrite(integrand, x, mul(pow(add(1, pow(tan(mul(b, x)), 2)), add(div(n, 2), -1)), pow(sec(mul(b, x)), 2), pow(tan(mul(a, x)), m)));
  if (m.p === 2n && n.isZero) return trigRewrite(integrand, x, add(pow(sec(mul(a, x)), 2), -1));
  return undefined;
}

function trigCotcscRule({ integrand: integrandIn, symbol }: IntegralInfo): Rule | undefined {
  const integrand = replaceReciprocal(replaceReciprocal(integrandIn, sin(symbol), csc(symbol)), tan(symbol), cot(symbol));
  if (!hasFn(integrand, ['cot', 'csc'])) return undefined;
  const r = trigPowerMatch(integrand, symbol, 'cot', 'csc');
  if (r === undefined) return undefined;
  const [a, b, m, n] = r;
  const x = symbol;
  if (isOdd(m)) return trigRewrite(integrand, x, mul(pow(add(pow(csc(mul(a, x)), 2), -1), div(add(m, -1), 2)), cot(mul(a, x)), pow(csc(mul(b, x)), n)));
  if (isEven(n) && n.p >= 4n) return trigRewrite(integrand, x, mul(pow(add(1, pow(cot(mul(b, x)), 2)), add(div(n, 2), -1)), pow(csc(mul(b, x)), 2), pow(cot(mul(a, x)), m)));
  return undefined;
}

function trigSindoubleRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const s2 = sin(mul(2, symbol));
  const rest = div(integrand, s2);
  if (integrand.key !== s2.key && (!(integrand instanceof Mul) || !integrand.args.some((t) => t.key === s2.key) || rest.has(s2))) return undefined;
  return integralSteps(mul(integrand, div(mul(2, sin(symbol), cos(symbol)), s2)), symbol);
}

const trigPowersProductsRule: RuleFn = doOne(trigSincosRule, trigTansecRule, trigCotcscRule, trigSindoubleRule);

function trigSubstitutionRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const theta = new Dummy('theta');
  const candidates = find(integrand, (e) => {
    const q = e instanceof Add ? structuralCoeffs(e, symbol, 2) : undefined;
    return q !== undefined && q.has(2) && !q.has(1) && q.has(0);
  });
  for (const e of candidates) {
    const q = defined(structuralCoeffs(e, symbol, 2), 'quadratic');
    const [a, b] = [getOrThrow(q, 0), getOrThrow(q, 2)];
    const positive = (v: Expr): boolean => isPositive(v) === true;
    const negative = (v: Expr): boolean => isNegative(v) === true;
    let xFunc: Expr | undefined;
    let restriction: Expr = S.true;
    if (positive(a) && positive(b)) xFunc = mul(div(sqrt(a), sqrt(b)), tan(theta));
    else if (positive(a) && negative(b)) {
      const constant = div(sqrt(a), sqrt(neg(b)));
      xFunc = mul(constant, sin(theta));
      restriction = and(Gt(symbol, neg(constant)), Lt(symbol, constant));
    } else if (negative(a) && positive(b)) {
      const constant = div(sqrt(neg(a)), sqrt(b));
      xFunc = mul(constant, sec(theta));
      restriction = S.true;
    }
    if (xFunc === undefined) continue;
    const substitutions: [Expr, Expr][] = [];
    for (const f of ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'] as const) {
      substitutions.push([sqrt(pow(fn(f, [theta]), 2)), fn(f, [theta])]);
      substitutions.push([sqrt(pow(fn(f, [theta]), -2)), div(1, fn(f, [theta]))]);
    }
    let replaced = manualSubs(trigsimp(subs(integrand, [[symbol, xFunc]])), substitutions);
    replaced = trigsimp(mul(replaced, manualDiff(xFunc, theta)));
    replaced = xreplace(replaced, [[div(1, cos(theta)), sec(theta)]]);
    const substep = integralSteps(replaced, theta);
    if (!substep.containsDontKnow()) return new TrigSubstitutionRule(integrand, symbol, theta, xFunc, replaced, substep, restriction);
  }
  return undefined;
}

function heavisideRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const factors = integrand instanceof Mul ? integrand.args : [integrand];
  const h = [...factors].reverse().find(isHeaviside);
  if (h === undefined) return undefined;
  const lin = structuralCoeffs(at(h.args, 0), symbol, 1);
  if (lin === undefined) return undefined;
  const [m, b] = [getOrThrow(lin, 1), lin.get(0) ?? S.Zero];
  const g = div(integrand, h);
  return new HeavisideRule(integrand, symbol, add(mul(m, symbol), b), neg(div(b, m)), integralSteps(g, symbol));
}

function diracDeltaRule({ integrand, symbol: x }: IntegralInfo): Rule | undefined {
  // (the order of a delta function is a nonnegative integer)
  const n = integrand.args.length === 1 ? S.Zero : at(integrand.args, 1);
  const lin = linearCoeffs(at(integrand.args, 0), x);
  if (lin === undefined) return undefined;
  const [a, b] = lin;
  const genericCond = Ne(b, 0);
  const degenerate = genericCond === S.true ? undefined : new ConstantRule(DiracDelta(a, n), x);
  return addDegenerateStep(genericCond, new DiracDeltaRule(integrand, x, n, a, b), degenerate);
}

function substitutionRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  const uVar = new Dummy('u');
  const ways: Rule[] = [];
  for (const [uFunc, c, substituted] of findSubstitutions(integrand, symbol, uVar)) {
    let subrule = integralSteps(substituted, uVar);
    if (subrule.containsDontKnow()) continue;
    if (!simplifiesToZero(add(c, -1))) {
      const [, denom] = asNumerDenom(c);
      subrule = new ConstantTimesRule(mul(c, substituted), uVar, c, substituted, subrule);
      if (freeSymbols(denom).size) {
        const pieces: [Rule, Expr][] = [];
        for (const e of denom instanceof Mul ? denom.args : [denom]) {
          if (fact(e, 'zero') !== false) pieces.push([integralSteps(manualSubs(integrand, e, 0), symbol), Eq(e, 0)]);
        }
        pieces.push([subrule, S.true]);
        subrule = new PiecewiseRule(substituted, symbol, pieces);
      }
    }
    ways.push(new URule(integrand, symbol, uVar, uFunc, subrule));
  }
  if (ways.length > 1) return new AlternativeRule(integrand, symbol, ways);
  return ways[0];
}

const partialFractionsRule = rewriter((e) => isRationalFunction(e), (e, x) => apart(e, x));
const cancelRule = rewriter(() => true, (e) => cancel(e));
// (applied to products and powers only, which the condition of SymPy accepts)
const distributeExpandRule = rewriter(() => true, (e) => expand(e));
const trigExpandRule = rewriter(
  (e) => new Set(find(e, isTrig).map((t) => at(t.args, 0).key)).size > 1,
  (e) => expand(e, { trig: true }));

function derivativeRule({ integrand, symbol }: IntegralInfo): Rule {
  // (an integrand free of the variable is a constant before the Derivative rules)
  const d = cast(integrand, Derivative, 'Derivative');
  return d.variableCount.some(([v]) => v.key === symbol.key) ? new DerivativeRule(integrand, symbol) : new DontKnowRule(integrand, symbol);
}

function rewritesRule({ integrand, symbol }: IntegralInfo): Rule | undefined {
  if (integrand.key !== div(1, cos(symbol)).key) return undefined;
  const rewritten = subs(integrand, [[div(1, cos(symbol)), sec(symbol)]]);
  return new RewriteRule(integrand, symbol, rewritten, integralSteps(rewritten, symbol));
}

/** The class of the integrand that selects its rules (SymPy integral_steps key). */
function integrandKey(integrand: Expr, symbol: Sym): string {
  if (!hasFree(integrand, symbol)) return 'Number';
  if (integrand instanceof Sym) return 'Symbol';
  if (isTrig(integrand)) return 'Trig';
  if (integrand instanceof Fn && ORTHOGONAL.has(integrand.name)) return 'Ortho';
  if (isExpPow(integrand)) return 'exp';
  if (integrand instanceof Pow) return 'Pow';
  if (integrand instanceof Add) return 'Add';
  if (integrand instanceof Mul) return 'Mul';
  if (integrand instanceof Derivative) return 'Derivative';
  if (isHeaviside(integrand)) return 'Heaviside';
  if (isDiracDelta(integrand)) return 'DiracDelta';
  return integrand instanceof Fn ? integrand.name : integrand.constructor.name;
}

const isKey = (...keys: string[]) => ({ integrand, symbol }: IntegralInfo): boolean => keys.includes(integrandKey(integrand, symbol));
const when = (cond: (i: IntegralInfo) => boolean, rule: RuleFn): RuleFn => (i) => (cond(i) ? rule(i) : undefined);

const switchRules: Record<string, RuleFn> = {
  Pow: doOne(powerRule, (i) => inverseTrigRule(i.integrand, i.symbol), sqrtLinearRule, quadraticDenomRule),
  Symbol: powerRule,
  exp: expRule,
  Add: addRule,
  Mul: doOne(mulRule, trigProductRule, heavisideRule, quadraticDenomRule, sqrtLinearRule, (i) => sqrtQuadraticSteps(i.integrand, i.symbol)),
  Derivative: derivativeRule,
  Trig: trigRule,
  Heaviside: heavisideRule,
  DiracDelta: diracDeltaRule,
  Ortho: orthogonalPolyRule,
  Number: ({ integrand, symbol }) => new ConstantRule(integrand, symbol),
};

const fallbackRules: RuleFn = doOne(
  trigRule,
  hyperbolicRule,
  alternatives(
    rewritesRule,
    substitutionRule,
    when(isKey('Mul', 'Pow'), partialFractionsRule),
    when(isKey('Mul', 'Pow'), cancelRule),
    when(isKey('Mul', 'log', ...INVERSE_TRIG), partsRule),
    when(isKey('Mul', 'Pow'), distributeExpandRule),
    trigPowersProductsRule,
    trigExpandRule,
  ),
  when(isKey('Mul', 'Pow'), nestedPowRule),
  trigSubstitutionRule,
);

/** The integrands whose steps are being computed (SymPy _integral_cache, a guard against cycles). */
const integralCache = new Set<string>();

/**
 * Computes the steps of the manual integration of an integrand: a tree of rules whose `eval`
 * gives the antiderivative. An integral that no rule handles is a `DontKnowRule`.
 *
 * @param integrand - The integrand.
 * @param symbol - The integration variable.
 * @returns The root rule of the integration.
 * @see SymPy `sympy.integrals.manualintegrate.integral_steps`
 * @example
 * ```ts
 * import { ex, integralSteps, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * integralSteps(ex`x*exp(x)`, x).eval(); // => x*exp(x) - exp(x)
 * ```
 */
export function integralSteps(integrand: ExprLike, symbol: Sym): Rule {
  const e = sympify(integrand);
  const cacheKey = xreplace(e, [[symbol, cacheDummy]]).key;
  if (integralCache.has(cacheKey)) return new DontKnowRule(e, symbol);
  integralCache.add(cacheKey);
  try {
    const integral = { integrand: e, symbol };
    return specialFunctionRule(integral) ?? switchRules[integrandKey(e, symbol)]?.(integral) ?? fallbackRules(integral) ?? new DontKnowRule(e, symbol);
  } finally {
    integralCache.delete(cacheKey);
  }
}

/**
 * Finds an antiderivative using substitution, integration by parts and other elementary integration rules. Unresolved integrals remain symbolic.
 *
 * @param f - The integrand.
 * @param x - The integration variable.
 * @returns An antiderivative, with unresolved integrals left unevaluated.
 * @see SymPy `sympy.integrals.manualintegrate.manualintegrate`
 * @example
 * ```ts
 * import { ex, manualintegrate, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * manualintegrate(ex`1/x`, x); // => log(x)
 * ```
 */
export function manualintegrate(f: ExprLike, x: Sym): Expr {
  let result: Expr;
  try {
    result = integralSteps(f, x).eval();
  } finally {
    partsUCache.clear();
  }
  if (result instanceof Piecewise && result.pairs.length === 2) {
    const [[e0, cond], [e1, cond1]] = [at(result.pairs, 0), at(result.pairs, 1)];
    if (cond instanceof Rel && cond.op === 'Eq' && cond1 === S.true) result = piecewise([e1, Ne(cond.lhs, cond.rhs)], [e0, true]);
  }
  return result;
}


/** The integral of a polynomial (coefficients cancelled) term by term. */
function polyIntegral(p: Expr, x: Sym): Expr {
  const pc = defined(polyCoefficients(expand(p), x), 'polynomial');
  return add(...[...pc].map(([k, c]) => mul(cancel(c), Rational.of(1, k + 1), pow(x, k + 1))));
}

/** The integral of 1/sqrt(a + b*x + c*x**2) with c != 0 (inverse_trig_rule with degenerate=False). */
function reciprocalSqrt(a: Expr, b: Expr, c: Expr, x: Sym): Expr {
  const h = mul(-1, b, pow(mul(2, c), -1));
  const k = add(a, mul(-1, pow(b, 2), pow(mul(4, c), -1)));
  const shifted = add(x, mul(-1, h));
  if (isPositive(k) === true) {
    if (isPositive(c) === true) return mul(asinh(mul(sqrt(mul(c, pow(k, -1))), shifted)), pow(sqrt(c), -1));
    if (isNegative(c) === true) return mul(asin(mul(sqrt(mul(-1, c, pow(k, -1))), shifted)), pow(sqrt(mul(-1, c)), -1));
  }
  const generic = mul(log(add(mul(2, sqrt(c), sqrt(add(a, mul(b, x), mul(c, pow(x, 2))))), b, mul(2, c, x))), pow(sqrt(c), -1));
  // a perfect square: (x - h)*log(x - h)/sqrt(c*(x - h)**2) (NestedPowRule)
  const xh = add(x, mul(-1, h));
  const square = mul(xh, pow(sqrt(mul(c, pow(xh, 2))), -1), log(xh));
  return piecewise([generic, Ne(k, 0)], [square, true]);
}

/** The integral of poly/sqrt(a + b*x + c*x**2) for coefficients coeffs of degree 2 or more (SqrtQuadraticDenomRule). */
function sqrtQuadraticDenom(a: Expr, b: Expr, c: Expr, coeffs0: readonly Expr[], x: Sym): Expr {
  const coeffs = [...coeffs0];
  const result: Expr[] = [];
  for (let i = 0; i < coeffs.length - 2; i++) {
    const n = coeffs.length - 1 - i;
    const coeff = mul(at(coeffs, i), pow(mul(c, n), -1));
    result.push(coeff);
    coeffs[i + 1] = add(at(coeffs, i + 1), mul(-1, 2 * n - 1, b, S.Half, coeff));
    coeffs[i + 2] = add(at(coeffs, i + 2), mul(-1, n - 1, a, coeff));
  }
  const d = at(coeffs, coeffs.length - 1);
  const e = coeffs.length > 1 ? at(coeffs, coeffs.length - 2) : S.Zero;
  const s = sqrt(add(a, mul(b, x), mul(c, pow(x, 2))));
  const constant = add(d, mul(-1, b, e, pow(mul(2, c), -1)));
  const I0 = isZero(constant) ? S.Zero : mul(constant, reciprocalSqrt(a, b, c, x));
  return add(mul(add(...result.map((r, i) => mul(r, pow(x, coeffs.length - 2 - i))), mul(e, pow(c, -1))), s), I0);
}

/** The integral of f*sqrt(a + b*x)**n, b != 0 (sqrt_linear_rule: u = sqrt(a + b*x)), with its degenerate case b = 0. */
function sqrtLinear(f: Expr, a: Expr, b: Expr, n: number, x: Sym): Expr {
  if (isZero(b)) return mul(pow(sqrt(a), n), polyIntegral(f, x));
  const u = new Dummy('u');
  const sub = mul(xreplace(f, [[x, mul(add(pow(u, 2), mul(-1, a)), pow(b, -1))]]), pow(u, n + 1), 2, pow(b, -1));
  const [coeff, rest] = asIndependent(sub, [u]);
  const step = xreplace(mul(coeff, polyIntegral(rest, u)), [[u, sqrt(add(a, mul(b, x)))]]);
  return piecewise([step, Ne(b, 0)], [mul(pow(sqrt(a), n), polyIntegral(f, x)), true]);
}

/**
 * Looks for an antiderivative of a polynomial in `x` multiplied or divided by the square root
 * of a quadratic in `x`. The signs of real coefficients determine when `asin` or `asinh`
 * applies. Symbolic coefficients can give separate cases for a degenerate quadratic.
 *
 * It applies, for example, to `x*sqrt(x**2 + a*x + b)`.
 *
 * @see SymPy `sympy.integrals.manualintegrate.sqrt_quadratic_rule`
 */
export function sqrtQuadraticRule(f: Expr, x: Sym, manual = false): Expr | undefined {
  const factors = f instanceof Mul ? f.args : [f];
  const root = factors.find((t) => t instanceof Pow && t.exp instanceof Rational && t.exp.q === 2n && t.base.has(x));
  if (!(root instanceof Pow) || !(root.exp instanceof Rational)) return undefined;
  const n = Number(root.exp.p);
  const pc = polyCoefficients(root.base, x);
  if (pc === undefined || Math.max(...pc.keys()) !== 2 || Math.abs(n) !== 1) return undefined;
  const [a, b, c] = [pc.get(0) ?? S.Zero, pc.get(1) ?? S.Zero, getOrThrow(pc, 2)];
  const p = mul(...factors.filter((t) => t !== root));
  if (polyCoefficients(p, x) === undefined) return undefined;
  const k = add(a, mul(-1, pow(b, 2), pow(mul(4, c), -1)));
  if (!manual && n === 1 && (isZero(b) || (!p.has(x) && isReal(k) === true && isReal(c) === true))) return undefined;
  if (isNegative(c) === true && isPositive(k) !== true && !isZero(k)) return undefined;
  const numer = defined(polyCoefficients(expand(mul(p, pow(root.base, (n + 1) / 2))), x), 'polynomial');
  const deg = Math.max(...numer.keys());
  const coeffs = Array.from({ length: deg + 1 }, (_, i) => numer.get(deg - i) ?? S.Zero);
  const generic = sqrtQuadraticDenom(a, b, c, coeffs, x);
  if (isNonZero(c) === true) return generic;
  const linear = sqrtLinear(p, a, b, n, x);
  return piecewise([generic, Ne(c, 0)], ...(linear instanceof Piecewise ? linear.pairs : [[linear, S.true] as const]));
}

/**
 * Heuristic antiderivatives that the integrator tries after the manual rules: substitutions, the
 * special-function patterns, radical and reciprocal-quadratic rules and the other integration
 * methods for what remains.
 *
 * @param f - The integrand.
 * @param x - The integration variable.
 * @returns An antiderivative, with unresolved integrals left unevaluated.
 */
export function elementaryRules(f: ExprLike, x: Sym): Expr {
  const e = sympify(f);
  const assumed = mapBottomUp(e, (t) => t instanceof Sym && t.assumptions.zero === true ? S.Zero : t);
  if (assumed.key !== e.key) return elementaryRules(assumed, x);
  if (!e.has(x)) return mul(e, x);
  if (e instanceof Add) return add(...e.args.map((t) => elementaryRules(t, x)));
  const [constant, dependent] = asIndependent(e, [x]);
  if (!constant.equals(S.One)) return mul(constant, elementaryRules(dependent, x));
  if (e instanceof Derivative) {
    const counts = e.variableCount;
    const index = counts.findIndex(([v]) => v.equals(x));
    if (index >= 0) {
      const args: Expr[] = [e.expr];
      counts.forEach(([v, n], i) => { if (n - Number(i === index) > 0) args.push(v, sympify(n - Number(i === index))); });
      return args.length === 1 ? e.expr : new Derivative(args);
    }
  }
  // Split a linear numerator into a multiple of the quadratic derivative and a constant.
  if (e instanceof Mul) {
    const reciprocal = e.args.find((t): t is Pow => t instanceof Pow && t.exp.equals(S.NegOne));
    if (reciprocal !== undefined) {
      const q = polyCoefficients(reciprocal.base, x);
      const p = polyCoefficients(mul(...e.args.filter(t => t !== reciprocal)), x);
      if (q !== undefined && Math.max(...q.keys()) === 2 && p !== undefined && Math.max(...p.keys()) === 1) {
        const a = getOrThrow(q, 2), b = q.get(1) ?? S.Zero, c = q.get(0) ?? S.Zero;
        const discriminant = add(mul(4, a, c), mul(-1, pow(b, 2)));
        if (isPositive(discriminant) === true && isNonZero(a) === true) {
          const scale = mul(getOrThrow(p, 1), pow(mul(2, a), -1));
          const remainder = add(p.get(0) ?? S.Zero, mul(-1, b, scale)), h = sqrt(discriminant);
          return add(mul(scale, log(reciprocal.base)), mul(2, remainder, pow(h, -1), atan(mul(add(mul(2, a, x), b), pow(h, -1)))));
        }
      }
    }
  }
  // DiracDeltaRule preserves the original affine argument and its zero-slope case.
  if (isDiracDelta(e)) {
    const argument = at(e.args, 0), pc = polyCoefficients(argument, x);
    if (pc !== undefined && Math.max(...pc.keys()) === 1) {
      const slope = getOrThrow(pc, 1), order = e.args[1] ?? S.Zero;
      const primitive = mul(order.equals(S.Zero) ? Heaviside(argument) : DiracDelta(argument, add(order, -1)), pow(slope, -1));
      return piecewise([primitive, Ne(slope, 0)], [mul(x, DiracDelta(pc.get(0) ?? S.Zero, order)), true]);
    }
  }
  // HeavisideRule subtracts the boundary value to make the primitive continuous.
  const factors: readonly Expr[] = e instanceof Mul ? e.args : [e];
  const heaviside = [...factors].reverse().find(isHeaviside);
  if (heaviside !== undefined) {
    const argument = at(heaviside.args, 0);
    const coefficients = polyCoefficients(argument, x);
    if (coefficients !== undefined && Math.max(...coefficients.keys()) === 1) {
      const slope = getOrThrow(coefficients, 1);
      const boundary = mul(-1, coefficients.get(0) ?? S.Zero, pow(slope, -1));
      const primitive = elementaryRules(mul(...factors.filter((t) => t !== heaviside)), x);
      return mul(heaviside, add(primitive, mul(-1, xreplace(primitive, [[x, boundary]]))));
    }
  }
  const secant = factors.find((v): v is Fn => v instanceof Fn && v.name === 'sec');
  if (secant !== undefined) {
    const v = at(secant.args, 0), trig = mul(...factors.filter((g) => g !== secant));
    if (trig instanceof Fn && (trig.name === 'sin' || trig.name === 'cos')) {
      const multiple = cancel(mul(at(trig.args, 0), pow(v, -1)));
      if (multiple instanceof Rational && multiple.isInteger && multiple.p > 1n) {
        const expanded = expandMul(mul(expand_trig(trig), pow(cos(v), -1)));
        return elementaryRules(expanded, x);
      }
    }
  }
  // An odd sine power over cosine becomes a rational polynomial in u = cos(v)**2.
  if (e instanceof Mul && factors.length === 2) {
    const odd = factors.find((g): g is Pow => g instanceof Pow && g.base instanceof Fn && g.base.name === 'sin' && g.exp instanceof Rational && g.exp.isInteger && g.exp.p > 1n && g.exp.p % 2n === 1n);
    if (odd && odd.exp instanceof Rational) {
      const v = at(odd.base.args, 0), slope = diff(v, x);
      if (e.equals(mul(odd, pow(cos(v), -1))) && !slope.has(x) && isNonZero(slope) === true) {
        const u = new Dummy('u'), numerator = pow(add(1, mul(-1, u)), (odd.exp.p - 1n) / 2n);
        const primitive = impl.integrate(expand(mul(numerator, pow(u, -1))), u);
        return expandMul(mul(S.NegHalf, pow(slope, -1), xreplace(primitive, [[u, pow(cos(v), 2)]])));
      }
    }
  }
  // Rational powers of proportional affine forms have one common radical.
  const radicals = [...preorderTraversal(e)].filter((g): g is Pow & { exp: Rational } => g instanceof Pow && g.exp instanceof Rational && !g.exp.isInteger && g.base.has(x));
  if (radicals.length > 1) {
    const base = radicals.reduce((a, b) => a.exp.q >= b.exp.q ? a : b).base, pc = polyCoefficients(base, x);
    if (pc && Math.max(...pc.keys()) === 1) {
      const ratios = radicals.map(r => cancel(mul(r.base, pow(base, -1))));
      if (ratios.every(r => r instanceof Rational && r.isPositive)) {
        const degree = radicals.reduce((d, r) => lcm(d, r.exp.q), 1n);
        const u = new Dummy('u'), slope = getOrThrow(pc, 1);
        const replacements: [Expr, Expr][] = radicals.map((r, i) => [r, mul(pow(at(ratios, i), r.exp), pow(u, mul(degree, r.exp)))]);
        replacements.push([x, mul(add(pow(u, degree), mul(-1, pc.get(0) ?? S.Zero)), pow(slope, -1))]);
        const transformed = expandMul(mul(degree, pow(u, degree - 1n), xreplace(e, replacements)));
        if (isRationalFunction(transformed, [u]) && isNonZero(slope) === true) {
          const terms = transformed instanceof Add ? transformed.args : [transformed];
          const primitive = add(...terms.map(t => {
            const [c, f] = asIndependent(t, [u], { asAdd: false });
            return mul(c, impl.integrate(f, u));
          }));
          return xreplace(expandMul(mul(pow(slope, -1), primitive)), [[u, pow(base, Rational.of(1n, degree))]]);
        }
      }
    }
  }
  // SqrtLinearRule substitutes u = sqrt(a + b*x), producing a rational integrand.
  const root = factors.find((t) => t instanceof Pow && t.exp instanceof Rational && t.exp.q === 2n);
  if (root instanceof Pow && root.exp instanceof Rational) {
    const pc = polyCoefficients(root.base, x);
    const rest = mul(...factors.filter((t) => t !== root));
    if (pc !== undefined && Math.max(...pc.keys()) === 1 && isRationalFunction(rest, [x])) {
      const a = pc.get(0) ?? S.Zero, b = getOrThrow(pc, 1), u = new Dummy('u');
      const transformed = expand(mul(2, pow(b, -1), pow(u, Number(root.exp.p) + 1), xreplace(rest, [[x, mul(add(pow(u, 2), mul(-1, a)), pow(b, -1))]])));
      const primitive = xreplace(expand(impl.integrate(transformed, u)), [[u, sqrt(root.base)]]);
      return piecewise([primitive, Ne(b, 0)], [mul(pow(a, root.exp), elementaryRules(rest, x)), true]);
    }
  }
  if (root instanceof Pow && root.exp instanceof Rational && e instanceof Mul) {
    const q = polyCoefficients(root.base, x);
    const rest = mul(...factors.filter((v) => v !== root));
    if (q?.size === 2 && q.has(0) && q.has(2) && rest instanceof Pow && rest.base.equals(x) && rest.exp instanceof Rational) {
      const a = getOrThrow(q, 0), b = getOrThrow(q, 2), k = rest.exp;
      // u = sqrt(a+b*x**2) gives x*dx = u*du/b.
      if (k.isInteger && k.p > 0n && k.p % 2n === 1n && isNonZero(b) === true) {
        const u = new Dummy('u');
        const transformed = expand(mul(pow(b, -1), pow(u, root.exp.p + 1n), pow(mul(add(pow(u, 2), mul(-1, a)), pow(b, -1)), (k.p - 1n) / 2n)));
        const primitive = impl.integrate(transformed, u);
        return xreplace(primitive, [[u, sqrt(root.base)]]);
      }
      if (k.equals(S.NegOne) && root.exp.equals(S.Half) && isNegative(a) === true) {
        const h = sqrt(mul(-1, a));
        return add(root, mul(-1, h, atan(mul(root, pow(h, -1)))));
      }
      if (k.equals(Rational.of(-4)) && root.exp.equals(S.NegHalf) && isNonZero(a) === true) {
        const u = mul(sqrt(root.base), pow(x, -1));
        return mul(pow(a, -2), add(mul(b, u), mul(Rational.of(-1, 3), pow(u, 3))));
      }
    }
  }
  if (e instanceof Mul) {
    const exponential = factors.find((t): t is Pow => t instanceof Pow && t.base.equals(S.E));
    if (exponential !== undefined) {
      const other = mul(...factors.filter((t) => t !== exponential));
      // u = x**m turns x**(m-1)*exp(x**(2*m)) into a Gaussian.
      const exponent = exponential.exp;
      if (exponent instanceof Pow && exponent.base.equals(x) && exponent.exp instanceof Rational && exponent.exp.isInteger && exponent.exp.p > 0n && exponent.exp.p % 2n === 0n) {
        const m = exponent.exp.p / 2n;
        if (other.equals(pow(x, m - 1n))) return mul(-1, S.I, sqrt(S.Pi), Rational.of(1, 2n * m), fn('erf', [mul(S.I, pow(x, m))]));
      }
      // u = exp(a*x+b) turns sqrt(c+d*exp(2*a*x+2*b))*du into a quadratic radical.
      if (other instanceof Pow && other.exp.equals(S.Half)) {
        const rate = diff(exponent, x);
        if (!rate.has(x) && isNonZero(rate) === true) {
          const u = new Dummy('u');
          const radicand = xreplace(other.base, [[exp(mul(2, exponent)), pow(u, 2)]]);
          if (!radicand.has(x)) return mul(pow(rate, -1), xreplace(impl.integrate(sqrt(radicand), u), [[u, exponential]]));
        }
      }
    }
  }
  // Substitute the innermost affine radical first in a nested quadratic radical.
  if (e instanceof Pow && e.exp instanceof Rational && e.exp.q === 2n && e.base instanceof Add) {
    for (const term of preorderTraversal(e.base)) {
      if (!(term instanceof Pow && term.exp.equals(S.Half))) continue;
      const pc = polyCoefficients(term.base, x);
      if (pc === undefined || Math.max(...pc.keys()) !== 1) continue;
      const b = getOrThrow(pc, 1), a = pc.get(0) ?? S.Zero, u = new Dummy('u');
      if (isNonZero(b) !== true) continue;
      const argument = mul(add(pow(u, 2), mul(-1, a)), pow(b, -1));
      const radicand = expand(xreplace(e.base, [[term, u], [x, argument]]));
      const n = e.exp.p;
      if (n < 1n || polyCoefficients(radicand, u) === undefined) continue;
      const transformed = mul(2, u, pow(b, -1), pow(radicand, (n - 1n) / 2n));
      const primitive = sqrtQuadraticRule(mul(expand(transformed), sqrt(radicand)), u, true);
      if (primitive !== undefined) return xreplace(primitive, [[u, term]]);
    }
  }
  const special = elementarySpecial(e, x);
  if (special !== undefined) return special;
  // For u = sqrt(c + b*exp(k*x)), dx/u = 2*du/(k*(u**2-c)).
  if (e instanceof Pow && e.exp.equals(S.NegHalf) && e.base instanceof Add) {
    const [c, dependent] = asIndependent(e.base, [x], { asAdd: true });
    const rate = cancel(mul(diff(dependent, x), pow(dependent, -1)));
    if (isNonZero(c) === true && !rate.has(x) && !isZero(rate)) {
      const u = sqrt(e.base), h = sqrt(c);
      return mul(pow(mul(rate, h), -1), add(log(add(u, mul(-1, h))), mul(-1, log(add(u, h)))));
    }
  }
  // With u = log(x), exp(P(log(x)))*dx becomes exp(P(u)+u)*du.
  if (e instanceof Pow && e.base.equals(S.E) && e.exp.has(log(x))) {
    const u = new Dummy('u'), exponent = add(u, xreplace(e.exp, [[log(x), u]]));
    const pc = polyCoefficients(exponent, u);
    if (!exponent.has(x) && pc !== undefined && Math.max(...pc.keys()) === 2) {
      return xreplace(elementaryRules(exp(exponent), u), [[u, log(x)]]);
    }
  }
  // x**n/log(x) is the exponential integral after u = (n+1)*log(x).
  const logarithm = log(x);
  if (e instanceof Mul && e.has(pow(logarithm, -1))) {
    const power = mul(e, logarithm);
    const exponent = power.equals(x) ? S.One : power instanceof Pow && power.base.equals(x) ? power.exp : undefined;
    if (exponent !== undefined && !exponent.has(x)) {
      const rate = add(exponent, 1);
      return piecewise([fn('Ei', [mul(rate, logarithm)]), Ne(rate, 0)], [log(logarithm), true]);
    }
  }
  // URule: keep the substituted power intact before polynomial expansion.
  if (e instanceof Pow && e.exp instanceof Rational && !e.exp.equals(S.NegOne)) {
    const slope = diff(e.base, x);
    if (!slope.has(x) && !isZero(slope)) return mul(pow(e.base, add(e.exp, 1)), pow(mul(slope, add(e.exp, 1)), -1));
  }
  // TrigRule and HyperbolicRule, followed by the reverse chain rule.
  for (const t of preorderTraversal(e)) {
    if (!(t instanceof Fn)) continue;
    const u = at(t.args, 0);
    let primitive: Expr;
    let kernel: Expr = t;
    switch (t.name) {
      case 'tan': primitive = mul(-1, log(cos(u))); break;
      case 'cot': primitive = log(sin(u)); break;
      case 'sec':
        if (e.has(pow(t, 2))) { kernel = pow(t, 2); primitive = tan(u); }
        else primitive = log(add(tan(u), t));
        break;
      case 'csc':
        if (e.has(pow(t, 2))) { kernel = pow(t, 2); primitive = mul(-1, fn('cot', [u])); }
        else primitive = mul(-1, log(add(fn('cot', [u]), t)));
        break;
      case 'tanh': primitive = log(cosh(u)); break;
      case 'coth': primitive = log(sinh(u)); break;
      case 'sech': primitive = mul(2, atan(fn('tanh', [mul(S.Half, u)]))); break;
      case 'csch': primitive = log(fn('tanh', [mul(S.Half, u)])); break;
      default: continue;
    }
    const du = diff(u, x);
    if (isZero(du)) continue;
    const ratio = cancel(mul(e, pow(mul(kernel, du), -1)));
    if (!ratio.has(x) && !(ratio instanceof Special)) return mul(ratio, primitive);
  }
  // PartsRule reduces a polynomial multiplying a derivative until the polynomial vanishes.
  if (e instanceof Mul) {
    for (const t of preorderTraversal(e)) {
      let primitive: Expr;
      if (t instanceof Derivative && t.variableCount.some(([v]) => v.equals(x))) primitive = elementaryRules(t, x);
      else if (t instanceof Fn && t.name === 'sec' && e.has(pow(t, 2))) primitive = tan(at(t.args, 0));
      else if (t instanceof Fn && (t.name === 'sec' || t.name === 'tan')) primitive = t;
      else continue;
      const derivative = t instanceof Derivative ? t : elementaryDiff(primitive, x);
      const p = cancel(mul(e, pow(derivative, -1)));
      const pc = polyCoefficients(p, x);
      if (pc !== undefined && Math.max(...pc.keys()) >= 1) {
        return add(mul(p, primitive), mul(-1, elementaryRules(mul(diff(p, x), primitive), x)));
      }
    }
  }
  if (e instanceof Pow && (e.base instanceof Pow || e.base instanceof Mul)) {
    for (const base of preorderTraversal(e.base)) {
      const pc = base instanceof Add || base instanceof Mul ? polyCoefficients(base, x) : undefined;
      if (pc === undefined || Math.max(...pc.keys()) !== 1) continue;
      const a = pc.get(0) ?? S.Zero, b = getOrThrow(pc, 1), shift = add(mul(a, pow(b, -1)), x);
      const degree = affineDegree(e, base, x);
      if (degree !== undefined) {
        const primitive = piecewise([mul(e, shift, pow(add(degree, 1), -1)), Ne(degree, -1)], [mul(e, shift, log(shift)), true]);
        return piecewise([primitive, Ne(b, 0)], [mul(x, subs(e, [[x, S.Zero]])), true]);
      }
    }
  }
  // NestedPowRule preserves branch-sensitive powers while using their logarithmic derivative.
  if (e instanceof Pow || factors.some((t) => t instanceof Pow && t.base instanceof Pow)) {
    const degree = cancel(mul(x, diff(e, x), pow(e, -1)));
    if (degree instanceof Rational) return degree.equals(S.NegOne)
      ? mul(x, e, log(x)) : mul(x, e, pow(add(degree, 1), -1));
  }
  if (e instanceof Pow && e.exp.equals(S.NegOne)) {
    const pc = polyCoefficients(e.base, x);
    if (pc !== undefined && Math.max(...pc.keys()) === 2 && !pc.has(1)) {
      const a = getOrThrow(pc, 0), b = getOrThrow(pc, 2), ratio = cancel(mul(a, pow(b, -1)));
      if (isPositive(ratio) === true || (!(a instanceof Rational) && isNegative(a) === true)) return mul(atan(mul(x, pow(sqrt(ratio), -1))), pow(mul(b, sqrt(ratio)), -1));
    }
  }
  const quadratic = sqrtQuadraticRule(e, x, true);
  if (quadratic !== undefined) return quadratic;
  // Reverse the chain rule for c*u'/(1 + u**2) before rational integration
  // introduces logarithms of complex roots.
  for (const u of preorderTraversal(e)) {
    if (!(u instanceof Fn || u instanceof Pow) || !u.has(x)) continue;
    const ratio = cancel(mul(e, add(1, pow(u, 2)), pow(diff(u, x), -1)));
    if (!ratio.has(x) && !(ratio instanceof Special)) return mul(ratio, atan(u));
  }
  // A repeated irreducible quadratic with a linear term has no manual
  // inverse-tangent rule. Try substitution, then distribute an affine numerator.
  const [num, den] = asNumerDenom(e);
  const numer = polyCoefficients(num, x), denom = polyCoefficients(den, x);
  if (numer && Math.max(...numer.keys()) <= 1 && denom && Math.max(...denom.keys()) > 2) {
    const repeated = factor(den);
    if (repeated instanceof Pow && repeated.exp instanceof Rational && repeated.exp.isInteger) {
      const base = polyCoefficients(repeated.base, x);
      if (base?.has(1) && Math.max(...base.keys()) === 2) {
        const scale = cancel(mul(num, pow(diff(repeated.base, x), -1)));
        if (!scale.has(x)) {
          const power = add(1, mul(-1, repeated.exp));
          return mul(scale, pow(repeated.base, power), pow(power, -1));
        }
        if (num instanceof Add) return elementaryRules(expand(e), x);
        return new Integral([e, x]);
      }
    }
  }
  const result = impl.integrate(e, x);
  if (result instanceof Integral && e instanceof Mul) {
    const expanded = expandMul(e);
    if (expanded instanceof Add) return elementaryRules(expanded, x);
  }
  if (result instanceof Integral) return elementarySubstitution(e, x) ?? result;
  return result;
}

const hasIntegral = (e: Expr): boolean => [...preorderTraversal(e)].some((t) => t instanceof Integral);

/** The nesting of substitutionRule, bounded because each substitution integrates again. */
let substitutionDepth = 0;

/**
 * SymPy URule: the first substitution u = g(x) from findSubstitutions whose integrand in u has an
 * antiderivative, written back in x.
 */
function elementarySubstitution(e: Expr, x: Sym): Expr | undefined {
  if (substitutionDepth >= 2) return undefined;
  const u = new Dummy('u');
  substitutionDepth++;
  try {
    for (const [candidate, constant, integrand] of elementarySubstitutions(e, x, u)) {
      const primitive = elementaryRules(integrand, u);
      if (hasIntegral(primitive)) continue;
      const generic = mul(constant, subs(primitive, [[u, candidate]]));
      // a symbolic denominator of the constant that may vanish gives its own case
      const [, denominator] = asNumerDenom(constant);
      if (freeSymbols(denominator).size === 0) return generic;
      const cases: [Expr, Expr][] = [];
      for (const factor of denominator instanceof Mul ? denominator.args : [denominator]) {
        if (isNonZero(factor) === true) continue;
        const degenerate = elementaryRules(manualSubs(e, factor, 0), x);
        if (!hasIntegral(degenerate)) cases.push([degenerate, Eq(factor, 0)]);
      }
      // SymPy manualintegrate: with two parts, the generic one comes first
      const [only] = cases;
      if (cases.length === 1 && only !== undefined && only[1] instanceof Rel) return piecewise([generic, Ne(only[1].lhs, only[1].rhs)], [only[0], true]);
      return piecewise(...cases, [generic, true]);
    }
    return undefined;
  } finally {
    substitutionDepth--;
  }
}

/** Degree in an affine base, retaining nested powers on their original branches. */
function affineDegree(e: Expr, base: Expr, x: Sym): Expr | undefined {
  if (e.equals(base)) return S.One;
  if (!e.has(x)) return S.Zero;
  if (e instanceof Pow && !e.exp.has(x)) {
    const degree = affineDegree(e.base, base, x);
    return degree === undefined ? undefined : mul(e.exp, degree);
  }
  if (e instanceof Mul) {
    const degrees = e.args.map((t) => affineDegree(t, base, x));
    if (degrees.every((t): t is Expr => t !== undefined)) return add(...degrees);
  }
  return undefined;
}

/** SymPy's special_function_rule patterns and their evaluated rules. */
function elementarySpecial(e: Expr, x: Sym): Expr | undefined {
  if (e instanceof Pow && e.exp.equals(S.NegOne) && e.base instanceof Fn && e.base.name === 'log') {
    const u = at(e.base.args, 0), slope = diff(u, x);
    if (!slope.has(x) && !isZero(slope)) return mul(fn('li', [u]), pow(slope, -1));
  }
  if (e instanceof Mul) {
    const logarithm = e.args.find((v): v is Fn => v instanceof Fn && v.name === 'log');
    if (logarithm !== undefined) {
      const z = add(1, mul(-1, at(logarithm.args, 0)));
      const dz = diff(z, x);
      if (!isZero(dz)) {
        const ratio = cancel(mul(...e.args.filter((v) => v !== logarithm), z, pow(dz, -1)));
        if (!ratio.has(x)) return mul(-1, ratio, fn('polylog', [S.Two, z]));
      }
    }
  }
  const timesX = cancel(mul(e, x));
  const isExponential = (t: Expr): t is Pow => t instanceof Pow && t.base.equals(S.E);
  if (timesX instanceof Fn || isExponential(timesX)) {
    const u = timesX instanceof Fn ? at(timesX.args, 0) : timesX.exp;
    const pc = polyCoefficients(u, x);
    if (timesX instanceof Fn && timesX.name === 'polylog' && !u.has(x)) {
      const z = at(timesX.args, 1);
      if (!cancel(mul(z, pow(x, -1))).has(x)) return fn('polylog', [add(u, 1), z]);
    }
    if (timesX instanceof Fn && (timesX.name === 'sin' || timesX.name === 'cos' || timesX.name === 'sinh' || timesX.name === 'cosh')) {
      const degree = cancel(mul(x, diff(u, x), pow(u, -1)));
      if (degree instanceof Rational && !degree.isZero) {
        const name = timesX.name === 'sin' ? 'Si' : timesX.name === 'cos' ? 'Ci' : timesX.name === 'sinh' ? 'Shi' : 'Chi';
        return mul(fn(name, [u]), pow(degree, -1));
      }
    }
    if (pc !== undefined && Math.max(...pc.keys()) === 1) {
      const a = getOrThrow(pc, 1), b = pc.get(0) ?? S.Zero, ax = mul(a, x);
      if (isExponential(timesX)) return mul(exp(b), fn('Ei', [ax]));
      switch (timesX.name) {
        case 'sin': return add(mul(sin(b), fn('Ci', [ax])), mul(cos(b), fn('Si', [ax])));
        case 'cos': return add(mul(cos(b), fn('Ci', [ax])), mul(-1, sin(b), fn('Si', [ax])));
        case 'sinh': return add(mul(sinh(b), fn('Chi', [ax])), mul(cosh(b), fn('Shi', [ax])));
        case 'cosh': return add(mul(cosh(b), fn('Chi', [ax])), mul(sinh(b), fn('Shi', [ax])));
        default: break;
      }
    }
  }
  if (e instanceof Fn && (e.name === 'sin' || e.name === 'cos') || isExponential(e)) {
    const u = e instanceof Fn ? at(e.args, 0) : e.exp;
    const pc = polyCoefficients(u, x);
    if (pc !== undefined && Math.max(...pc.keys()) === 2) {
      const a = getOrThrow(pc, 2), b = pc.get(1) ?? S.Zero, c = pc.get(0) ?? S.Zero;
      const shift = add(mul(pow(b, 2), pow(mul(4, a), -1)), mul(-1, c));
      if (isExponential(e)) {
        const k = isNegative(a) === true ? mul(-1, a) : a;
        const arg = mul(add(mul(2, a, x), b), pow(mul(2, sqrt(k)), -1), isNegative(a) === true ? -1 : 1);
        return mul(sqrt(S.Pi), pow(mul(2, sqrt(k)), -1), exp(mul(-1, shift)), fn(isNegative(a) === true ? 'erf' : 'erfi', [arg]));
      }
      const z = mul(add(mul(2, a, x), b), pow(sqrt(mul(2, a, S.Pi)), -1));
      const fs = fn('fresnels', [z]), fc = fn('fresnelc', [z]);
      return mul(sqrt(S.Pi), pow(sqrt(mul(2, a)), -1), e.name === 'sin'
        ? add(mul(cos(shift), fs), mul(-1, sin(shift), fc))
        : add(mul(cos(shift), fc), mul(sin(shift), fs)));
    }
  }
  const factors = e instanceof Mul ? e.args : [e];
  const exponential = factors.find(isExponential);
  if (exponential instanceof Pow) {
    const a = cancel(mul(exponential.exp, pow(x, -1)));
    const power = mul(...factors.filter((t) => t !== exponential));
    if (!a.has(x) && power instanceof Pow && power.base.equals(x) && power.exp instanceof Rational && power.exp.q !== 1n) {
      const n = power.exp;
      return mul(power, pow(mul(-1, a, x), mul(-1, n)), fn('uppergamma', [add(n, 1), mul(-1, a, x)]), pow(a, -1));
    }
  }
  if (e instanceof Pow && e.exp instanceof Rational && e.exp.q === 2n && (e.exp.p === 1n || e.exp.p === -1n)) {
    const t = pow(sin(x), 2), pc = polyCoefficients(e.base, t);
    if (pc !== undefined && Math.max(...pc.keys()) === 1) {
      const a = pc.get(0) ?? S.Zero, d = mul(-1, getOrThrow(pc, 1));
      if (!a.has(x) && !d.has(x) && !isZero(a) && !a.equals(d)) return mul(fn(e.exp.p === 1n ? 'elliptic_e' : 'elliptic_f', [x, mul(d, pow(a, -1))]), pow(a, e.exp));
    }
  }
  return undefined;
}


/** The derivative identities used by the manual trigonometric substitution rules. */
function elementaryDiff(e: Expr, x: Sym): Expr {
  if (e instanceof Add) return add(...e.args.map((t) => elementaryDiff(t, x)));
  if (e instanceof Fn && (e.name === 'tan' || e.name === 'cot')) {
    return mul(e.name === 'tan' ? 1 : -1, pow(fn(e.name === 'tan' ? 'sec' : 'csc', e.args), 2), diff(at(e.args, 0), x));
  }
  return diff(e, x);
}

/** The integrand divided by the derivative of a candidate, in u; undefined when the candidate has no usable derivative. */
function substituted(e: Expr, candidate: Expr, x: Sym, u: Sym): Expr | undefined {
  try {
    const derivative = elementaryDiff(candidate, x);
    return isZero(derivative) ? undefined : cancel(manualSubs(cancel(mul(e, pow(derivative, -1))), candidate, u));
  } catch (error) {
    // a node without a derivative (user extensions) or outside scalar arithmetic (vectors) is not a substitution
    if (error instanceof NotImplementedError || error instanceof TypeError) return undefined;
    throw error;
  }
}

/** The subexpressions u whose derivative divides the integrand, with the constant and the integrand in u. */
function elementarySubstitutions(f: ExprLike, x: Sym, u: Sym): [Expr, Expr, Expr][] {
  const e = sympify(f), results: [Expr, Expr, Expr][] = [];
  const seen = new Set<string>();
  for (const candidate of preorderTraversal(e)) {
    if (candidate.key === x.key || !candidate.has(x) || seen.has(candidate.key)) continue;
    seen.add(candidate.key);
    const transformed = substituted(e, candidate, x, u);
    if (transformed === undefined || transformed.has(x) || transformed.key === subs(e, [[x, u]]).key) continue;
    const [coefficient, integrand] = asIndependent(transformed, [u], { asAdd: false });
    results.push([candidate, coefficient, integrand]);
  }
  return results;
}
