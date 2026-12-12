// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Numeric evaluation: evalf, toComplex and lambdify (compile to a closure).
 */

import { DeferredVector } from '../core/classes';
import { isReal, isZero } from '../core/assumptions';
import type {
  ComplexValue as C,
  ConstantName,
  EvalfOptions,
  ExprLike,
  NumericValues,
  Substitution } from '../core/nodes';
import {
  Add,
  BoolAtom,
  Constant,
  Derivative,
  Dummy,
  Expr,
  ExtensionExpr,
  Float,
  Fn,
  Integral,
  Mul,
  Piecewise,
  Pow,
  Rational,
  Rel,
  S,
  Special,
  Sym,
  UndefFn,
  impl,
} from '../core/nodes';
import { at, defined } from '../core/guard';
import { BoolOp } from '../core/boolalg';
import { DefinedFunctionCall } from '../core/defun';
import { Concrete } from '../core/concrete';
import { PrecisionExhausted, EvalfValueError, PrintMethodNotImplementedError } from '../core/errors';
import { add, mul, sympify } from '../core/ops';
import { preorderTraversal, rebuild, some, xreplace } from '../core/traverse';
import { DictNode, TupleNode } from '../core/containers';
import { Indexed } from '../core/indexed';
import { parse } from '../parsing/parser';
import type { NoMatchResult } from '../core/truth';
import { NoMatch } from '../core/truth';

import {
  c,
  cabs,
  cacos,
  cadd,
  carg,
  casin,
  catan,
  cconj,
  ccos,
  ccosh,
  cexp,
  clog,
  cmul,
  cpow,
  csin,
  csinh,
  ctan,
  ctanh,
} from './complex';
import * as F from './mpf';
import { dpsToPrec } from './mpf';
import { type Mpc, type MpPart, MpSpecialValue, cancelledComplexComponent, evalAdaptive, evalMp, fromMpc, limitedSumResidual } from './mpeval';
import { asRealImag } from '../core/methods';
import { fn } from '../functions/elementary/elementary';
import { fromInt } from './mpf';
import type { Mpf } from './mpf';

/**
 * A real numerical value whose evalf(2) has precision.
 *
 * @param ex - The expression to transform.
 * @returns Whether numerical evaluation permits a real-valued comparison.
 * @see SymPy `sympy.core.basic.Basic.is_comparable`
 * @example
 * ```ts
 * import { ex, isComparable } from '@symjs/symjs';
 *
 * isComparable(ex`I*exp_polar(I*pi/2)`); // => True
 * isComparable(ex`I*exp_polar(2*I*pi)`); // => False
 * ```
 */
export function isComparable(ex: ExprLike): boolean {
  const e = sympify(ex);
  if (!e.isNumber) return false;
  // SymPy uses precision 1 for a Float with no significant bits; evaluating
  // that stored approximation at more digits cannot restore its accuracy.
  if (e instanceof Float) return e.prec > 1;
  if (e instanceof Special) return e.name === 'oo' || e.name === '-oo';
  const accuracy = { re: 1, im: 1 };
  try {
    const hasLimits = (x: Expr): boolean => x instanceof Integral || x instanceof Concrete || x.args.some(hasLimits);
    const numerical = hasLimits(e) ? impl.doit?.(e) ?? e : e;
    const [, im] = evalAdaptive(numerical, dpsToPrec(2), undefined, accuracy);
    return F.isZero(im) && accuracy.re > 1 && (isReal(e) === true || accuracy.im > 1);
  } catch {
    return false;
  }
}

/**
 * A + I*b with numeric atoms a and b, or NoMatch.
 *
 * @remarks
 * For `pure_complex(I)`, SymPy displays `(0, 1)`.
 * @param v - The value to examine.
 * @param orReal - Whether to accept a purely real number.
 * @returns The real and imaginary components, or `NoMatch` when the expression lacks the required form.
 * @see SymPy `sympy.core.evalf.pure_complex`
 * @example
 * ```ts
 * import { ex, pureComplex } from '@symjs/symjs';
 *
 * pureComplex(ex`I`); // => [0, 1]
 * ```
 */
export function pureComplex(v: ExprLike, orReal = false): [Expr, Expr] | NoMatchResult {
  const e = sympify(v);
  const terms = e instanceof Add ? e.args : [e];
  let real: Expr = S.Zero, imaginary: Expr = S.Zero;
  for (const term of terms) {
    if (term instanceof Rational || term instanceof Float) real = add(real, term);
    else if (term.equals(S.I)) imaginary = add(imaginary, S.One);
    else if (term instanceof Mul && term.args.length === 2) {
      const coefficient = at(term.args, 0);
      if (!(coefficient instanceof Rational || coefficient instanceof Float) || !at(term.args, 1).equals(S.I)) return NoMatch;
      imaginary = add(imaginary, coefficient);
    } else return NoMatch;
  }
  return !imaginary.equals(S.Zero) || orReal ? [real, imaginary] : NoMatch;
}

/**
 * Represents a binary floating-point value as a tuple of sign bit, mantissa, exponent and
 * mantissa bit count.
 */
export type RawMpfTuple = readonly [number, number, number, number];
/** A scaled zero wraps the sign to distinguish it from an ordinary mpf value. */
export type ScaledZero = readonly [readonly [number], number, number, number];

/**
 * Encodes a signed power of two as a scaled zero of unknown precision, or unwraps a scaled zero
 * into its raw tuple.
 *
 * @remarks
 * SymPy displays the unwrapped tuple in the example as `(0, 1, 100, 1)`.
 * @param mag - The binary magnitude exponent or an encoded scaled zero.
 * @param sign - The sign, one or minus one.
 * @returns The scaled-zero and accuracy pair, or the unwrapped raw tuple.
 * @throws RangeError for an invalid magnitude, sign, or scaled zero tuple.
 * @see SymPy `sympy.core.evalf.scaled_zero`
 * @example
 * ```ts
 * import { scaledZero } from '@symjs/symjs';
 *
 * scaledZero([[0], 1, 100, 1]); // => [0, 1, 100, 1]
 * ```
 */
export function scaledZero(mag: number, sign?: number): [ScaledZero, -1];
export function scaledZero(mag: ScaledZero): RawMpfTuple;
export function scaledZero(mag: number | ScaledZero, sign = 1): RawMpfTuple | [ScaledZero, -1] {
  if (typeof mag !== 'number') {
    const items: readonly unknown[] = mag;
    if (!Array.isArray(mag) || items.length !== 4) throw new RangeError('expected a scaled zero tuple');
    const [wrapped, mantissa, exponent, bitCount] = mag;
    const digits: readonly unknown[] = wrapped;
    if (!Array.isArray(wrapped) || digits.length !== 1 || (wrapped[0] !== 0 && wrapped[0] !== 1) ||
        mantissa !== 1 || !Number.isSafeInteger(exponent) || bitCount !== 1) {
      throw new RangeError('expected a scaled zero tuple');
    }
    return [wrapped[0], mantissa, exponent, bitCount];
  }
  if (!Number.isSafeInteger(mag)) throw new RangeError('scaledZero expects an integer magnitude');
  if (sign !== 1 && sign !== -1) throw new RangeError('scaledZero sign must be +/-1');
  return [[[sign === 1 ? 0 : 1], 1, mag, 1], -1];
}

type Compiled = (env: readonly C[]) => C;

type Value = number | C | Expr;

const toC = (v: Value): C => (typeof v === 'number' ? c(v) : v instanceof Expr ? toComplex(v) : v);

const isValueMap = (v: NumericValues): v is ReadonlyMap<Expr | string, Value> => v instanceof Map;

/** Look up the raw value given for a symbol. Matches by name. */
function makeRawLookup(values: NumericValues | undefined): (s: Sym) => Value | undefined {
  if (!values) return () => undefined;
  if (isValueMap(values)) {
    const byKey = new Map<string, Value>();
    for (const [k, v] of values) {
      if (typeof k !== 'string') byKey.set(k.key, v);
    }
    return (s) => byKey.get(s.key) ?? values.get(s.name);
  }
  return (s) => (Object.prototype.hasOwnProperty.call(values, s.name) ? values[s.name] : undefined);
}

/** Look up a numeric value for a symbol. Matches by name. */
function makeLookup(values: NumericValues | undefined): (s: Sym) => C | undefined {
  const raw = makeRawLookup(values);
  return (s) => {
    const v = raw(s);
    return v === undefined ? undefined : toC(v);
  };
}

const FN_NUMERIC1: Partial<Record<Fn['name'], (a: C) => C>> = {
  sin: csin,
  cos: ccos,
  tan: ctan,
  asin: casin,
  acos: cacos,
  atan: catan,
  sinh: csinh,
  cosh: ccosh,
  tanh: ctanh,
  log: clog,
  abs: (a) => c(cabs(a)),
  re: (a) => c(a.re),
  im: (a) => c(a.im),
  arg: (a) => c(carg(a)),
  conjugate: cconj,
};

/** Numeric implementations of functions (multi-argument); functions/special/special.ts registers more. */
export const numericFns: Partial<Record<Fn['name'], (args: C[]) => C>> = Object.fromEntries(
  Object.entries(FN_NUMERIC1).map(([k, f]) => [k, (args: C[]) => f(at(args, 0))]),
);

/** Numeric implementations of extension nodes by node name (the C functions of codegen/cfunctions.ts register theirs). */
export const numericExtensions: Partial<Record<string, (args: C[]) => C>> = {
  // Python's float %: the remainder of the real parts with the sign of the divisor
  Mod: (zs) => c(at(zs, 0).re - at(zs, 1).re * Math.floor(at(zs, 0).re / at(zs, 1).re)),
  // the value of the expression held unevaluated
  UnevaluatedExpr: (zs) => at(zs, 0),
};

const CONSTANT_VALUES: Record<ConstantName, C> = {
  pi: c(Math.PI),
  E: c(Math.E),
  I: c(0, 1),
  EulerGamma: c(0.5772156649015329),
  Catalan: c(0.915965594177219),
  GoldenRatio: c((1 + Math.sqrt(5)) / 2),
  TribonacciConstant: c(1.8392867552141612),
};

/** Replacements of the numeric implementations of nodes (lambdify's namespaces) and Python's float division. */
interface CompileHooks {
  /** A compiled replacement of a node, given a compiler of its arguments, or undefined for the default. */
  readonly node?: (e: Expr, sub: (a: Expr) => Compiled) => Compiled | undefined;
  /** A division by zero throws (Python floats) instead of giving an infinity. */
  readonly strictDivision?: boolean;
  /** Keep real arithmetic in the real domain rather than promoting it to complex values. */
  readonly realDomain?: boolean;
}

/** The names of the extension nodes whose numeric implementation is a truth value (1 or 0). */
export const booleanExtensions = new Set<string>();

/** An if-then-else, of logic (BoolOp) or of values (the ITE gate). */
const isITE = (e: Expr): boolean => (e instanceof BoolOp && e.op === 'ITE') || (e instanceof ExtensionExpr && e.name === 'ITE');

function compile(e: Expr, resolve: (s: Sym) => Compiled, hooks: CompileHooks = {}): Compiled {
  const sub = (a: Expr): Compiled => compile(a, resolve, hooks);
  const hooked = hooks.node?.(e, sub);
  if (hooked) return hooked;
  if (e instanceof Rational) {
    const v = c(e.value);
    return () => v;
  }
  if (e instanceof Float) {
    const v = c(e.value);
    return () => v;
  }
  if (e instanceof Constant) {
    const v = CONSTANT_VALUES[e.name];
    return () => v;
  }
  if (e instanceof Special) {
    const v = { oo: c(Infinity), '-oo': c(-Infinity), zoo: c(Infinity, Infinity), nan: c(NaN) }[e.name];
    return () => v;
  }
  if (e instanceof Concrete) {
    const value = impl.evalConcrete?.(e);
    if (value !== undefined) return sub(value);
  }
  if (e instanceof Sym) return resolve(e);
  if (e instanceof Add) {
    const fs = e.args.map(sub);
    return (env) => fs.reduce((acc, f) => {
      const next = f(env);
      return hooks.realDomain && acc.im === 0 && next.im === 0 ? c(acc.re + next.re) : cadd(acc, next);
    }, c(0));
  }
  if (e instanceof Mul) {
    const fs = e.args.map(sub);
    return (env) => fs.reduce((acc, f) => {
      const next = f(env);
      return hooks.realDomain && acc.im === 0 && next.im === 0 ? c(acc.re * next.re) : cmul(acc, next);
    }, c(1));
  }
  if (e instanceof Pow) {
    const fx = sub(e.exp);
    if (e.base instanceof Constant && e.base.name === 'E') return (env) => {
      const exponent = fx(env);
      return hooks.realDomain && exponent.im === 0 ? c(Math.exp(exponent.re)) : cexp(exponent);
    };
    const fb = sub(e.base);
    return (env) => {
      const [b, x] = [fb(env), fx(env)];
      if (hooks.strictDivision && b.re === 0 && b.im === 0 && x.re < 0) throw new RangeError('division by zero');
      if (hooks.realDomain && b.im === 0 && x.im === 0) return c(Math.pow(b.re, x.re));
      return cpow(b, x);
    };
  }
  if (e instanceof Fn) {
    const fas = e.args.map(sub);
    const op = numericFns[e.name];
    if (!op) throw new TypeError(`Cannot evaluate ${e.name} numerically`);
    return (env) => {
      const values = fas.map((f) => f(env));
      const result = op(values);
      return hooks.realDomain && result.im !== 0 && values.every((value) => value.im === 0) ? c(NaN) : result;
    };
  }
  const extension = e instanceof ExtensionExpr ? numericExtensions[e.name] : undefined;
  if (extension) {
    const op = extension;
    const fas = e.args.map(sub);
    return (env) => op(fas.map((f) => f(env)));
  }
  // a function with a numeric implementation of real arguments (SymPy implemented_function, Mod)
  const real = e instanceof DefinedFunctionCall ? e.definition.evalf : undefined;
  if (real) {
    const fas = e.args.map(sub);
    return (env) => c(real(...fas.map((f) => f(env).re)));
  }
  if (e instanceof Piecewise) {
    const branches = e.pairs.map(([x, cond]) => [sub(x), compileCond(cond, resolve, hooks)] as const);
    return (env) => {
      for (const [f, c] of branches) if (c(env)) return f(env);
      throw new RangeError('Piecewise: no condition is satisfied');
    };
  }
  if (isITE(e)) {
    const [cond, a, b] = [compileCond(at(e.args, 0), resolve, hooks), sub(at(e.args, 1)), sub(at(e.args, 2))];
    return (env) => (cond(env) ? a(env) : b(env));
  }
  throw new TypeError(`Cannot evaluate ${e.toString()}`);
}

function compileCond(e: Expr, resolve: (s: Sym) => Compiled, hooks: CompileHooks = {}): (env: readonly C[]) => boolean {
  if (e instanceof BoolAtom) return () => e.value;
  // a truth value given as an argument, or a function whose numeric implementation is a truth value
  if (e instanceof Sym || (e instanceof ExtensionExpr && booleanExtensions.has(e.name))) {
    const f = compile(e, resolve, hooks);
    return (env) => f(env).re !== 0;
  }
  if (isITE(e)) {
    const [p, q, r] = e.args.map((a) => compileCond(a, resolve, hooks));
    return (env) => (defined(p)(env) ? defined(q)(env) : defined(r)(env));
  }
  if (e instanceof BoolOp) {
    const fs = e.args.map((a) => compileCond(a, resolve, hooks));
    if (e.op === 'And') return (env) => fs.every((f) => f(env));
    if (e.op === 'Or') return (env) => fs.some((f) => f(env));
    if (e.op === 'Not') return (env) => !fs.every((f) => f(env));
    return (env) => fs.filter((f) => f(env)).length % 2 === 1;
  }
  if (e instanceof Rel) {
    const a = compile(e.lhs, resolve, hooks);
    const b = compile(e.rhs, resolve, hooks);
    const tol = 1e-12;
    return (env) => {
      const x = a(env);
      const y = b(env);
      const eq = Math.abs(x.re - y.re) <= tol && Math.abs(x.im - y.im) <= tol;
      switch (e.op) {
        case 'Eq':
          return eq;
        case 'Ne':
          return !eq;
        case 'Lt':
          return x.re < y.re;
        case 'Le':
          return x.re <= y.re;
        case 'Gt':
          return x.re > y.re;
        case 'Ge':
          return x.re >= y.re;
      }
    };
  }
  throw new TypeError(`Cannot evaluate condition ${e.toString()}`);
}

/**
 * Evaluate to a complex number. All free symbols must be given values.
 *
 * @experimental May change in a minor release.
 * @param ex - The expression to transform.
 * @param values - The numerical substitutions for free symbols.
 * @returns The numerical real and imaginary components.
 * @throws TypeError when a free symbol lacks a numerical value.
 */
export function toComplex(ex: ExprLike, values?: NumericValues): C {
  const e = sympify(ex);
  const lookup = makeLookup(values);
  const f = compile(e, (s) => {
    const v = lookup(s);
    if (v === undefined) throw new TypeError(`toComplex: no value for symbol '${s.name}'`);
    return () => v;
  });
  return f([]);
}

/**
 * Evaluates an expression numerically to `n` significant digits (15 by
 * default) in arbitrary precision. Subexpressions with symbols without values
 * stay symbolic. The method `Expr.evalf` takes the same arguments.
 *
 * @param ex - The expression.
 * @param n - The number of significant digits, or the values of symbols.
 * @param opts - See {@link EvalfOptions}.
 * @returns The numerical value.
 * @throws PrecisionExhausted when `strict` is set and the accuracy cannot be reached.
 * @see SymPy `sympy.core.evalf.EvalfMixin.evalf`
 * @example
 * ```ts
 * import { evalf, ex } from '@symjs/symjs';
 *
 * evalf(ex`sqrt(2)`, 20); // => 1.4142135623730950488
 * evalf(ex`x + pi`); // => x + 3.14159265358979
 * evalf(ex`exp(pi*sqrt(163))`, 30); // => 262537412640768743.999999999999
 * ```
 */
export function evalf(ex: ExprLike, n?: number | NumericValues, opts: EvalfOptions = {}): Expr {
  for (const key of Object.keys(opts)) {
    if (key !== 'subs' && key !== 'chop' && key !== 'strict' && key !== 'maxn') {
      throw new TypeError(`unknown evalf keyword ${key}`);
    }
  }
  const dps = typeof n === 'number' ? n : 15;
  const values = typeof n === 'number' || n === undefined ? opts.subs : n;
  const given: unknown = values;
  if (given !== undefined && (typeof given !== 'object' || given === null || Array.isArray(given))) {
    throw new TypeError('evalf substitutions must be a mapping');
  }
  return evalfPrec(sympify(ex), dpsToPrec(dps), values, opts.chop, opts);
}

/** A function application (exp is a power of E here, a function in SymPy). */
const isFunction = (x: Expr): boolean => x instanceof Fn || x instanceof UndefFn || (x instanceof Pow && x.base instanceof Constant && x.base.name === 'E');

/** A single argument that is the number zero. */
const isZeroNumber = (args: readonly Expr[]): boolean => {
  const a = args[0];
  return args.length === 1 && (a instanceof Rational || a instanceof Float) && a.isZero;
};

/** SymPy Float._new of an mpmath component: finf -> oo, fninf -> -oo, fnan -> nan, zero -> 0. */
function specialPart(p: MpPart, prec: number): Expr {
  if (p === 'inf') return S.Infinity;
  if (p === '-inf') return S.NegativeInfinity;
  if (p === 'nan') return S.NaN;
  return F.isZero(p) ? S.Zero : Float.fromPrec(p, prec);
}

/** Evaluates an expression numerically at a target precision of `prec` bits. */
export function evalfPrec(e: Expr, prec: number, values?: NumericValues, chop?: boolean | number, options: Pick<EvalfOptions, 'maxn' | 'strict'> = {}): Expr {
  // The decimal budget excludes the guard bits used for numerical evaluation.
  const maxPrec = options.maxn === undefined ? Infinity : dpsToPrec(options.maxn) + 20;
  const raw = makeRawLookup(values);
  // an exact value is evaluated at the working precision, not the target one
  const lookup = (s: Sym, wp: number): Mpc | undefined => {
    const v = raw(s);
    if (v === undefined) return undefined;
    if (typeof v === 'number') return [F.fromNumber(v), F.ZERO];
    if (v instanceof Special) return undefined;
    if (v instanceof Expr) return evalAdaptive(v, wp);
    return [F.fromNumber(v.re), F.fromNumber(v.im)];
  };
  const noValue = (): Mpc | undefined => undefined;
  /** The value of x when it is a number (every symbol having a value), or undefined. */
  const numeric = (x: Expr, look: (s: Sym, wp: number) => Mpc | undefined): Expr | undefined => {
    let ok = true as boolean; // set inside visit
    const bound = new Set<string>();
    const visit = (y: Expr) => {
      if (y instanceof ExtensionExpr && y.numericValue(5) !== undefined) return;
      // the variable of a definite integral takes the values of the quadrature points
      if (y instanceof Integral && y.args.length === 4 && y.variable instanceof Sym) {
        y.args.slice(2).forEach(visit);
        const wasBound = bound.has(y.variable.key);
        bound.add(y.variable.key);
        visit(y.integrand);
        if (!wasBound) bound.delete(y.variable.key);
        return;
      }
      if (y instanceof Sym && bound.has(y.key)) return;
      if (y instanceof Sym && look(y, prec) === undefined) ok = false;
      else if ((y instanceof Special && y.name === 'zoo') || y instanceof Rel || y instanceof BoolAtom) ok = false;
      else y.args.forEach(visit);
    };
    visit(x);
    if (!ok) return undefined;
    try {
      if (x instanceof Add) {
        const budget = Math.max(prec, Math.floor((options.maxn ?? 100) * Math.log2(10)));
        const limited = limitedSumResidual(x, prec, budget);
        if (limited) {
          if (chop !== undefined && chop !== false && fromMpc([limited.value, F.ZERO], prec, chop) === S.Zero) return S.Zero;
          if (options.strict && limited.accuracy < prec) throw new PrecisionExhausted('could not achieve the requested accuracy');
          return Float.fromPrec(limited.value, Math.max(1, Math.min(prec, limited.accuracy)));
        }
      }
      const accuracy = options.strict === true || options.maxn !== undefined ? { re: prec, im: prec } : undefined;
      const parts = evalAdaptive(x, prec, look, accuracy, maxPrec);
      const result = fromMpc(parts, prec, chop);
      if (options.strict && accuracy !== undefined && chop !== true &&
          (complexAccuracy([...parts, accuracy.re, accuracy.im]) < prec ||
           result === S.Zero && Math.min(accuracy.re, accuracy.im) < prec)) {
        throw new PrecisionExhausted('could not achieve the requested accuracy');
      }
      if (options.maxn !== undefined && result instanceof Float && accuracy?.re === 1) {
        return Float.fromPrec(result.mpf, 1);
      }
      if (x instanceof Add && chop !== true && result !== S.Zero) {
        const budget = Math.max(prec, Math.floor((options.maxn ?? 100) * Math.log2(10)));
        const cancelled = cancelledComplexComponent(x, parts, prec, look, budget);
        if (cancelled && fromMpc([cancelled.bound, F.ZERO], prec, chop) !== S.Zero) {
          const uncertainty = Float.fromPrec(cancelled.bound, 1);
          return add(result, cancelled.component === 0 ? uncertainty : mul(uncertainty, S.I));
        }
      }
      return result;
    } catch (err) {
      // (SymPy raises the ValueError of mpmath)
      if (err instanceof EvalfValueError || err instanceof PrecisionExhausted) throw err;
      // mpmath's inf and nan (SymPy _from_mpmath: Float._new(re) + Float._new(im)*I)
      if (err instanceof MpSpecialValue) return add(specialPart(err.re, prec), mul(specialPart(err.im, prec), S.I));
      // not numerically evaluable
      return undefined;
    }
  };
  /** Evaluates the numeric parts of an expression and preserves the remaining symbolic terms. */
  const go = (x: Expr): Expr => {
    if (x instanceof Integral && isZero(x.integrand) === true) return S.Zero;
    const v = numeric(x, noValue);
    if (v !== undefined) return v;
    // SymPy Function._eval_evalf: a function that is not a number keeps its arguments
    // (f(1).evalf() == f(1), sin(x + 1).evalf() == sin(x + 1), exp(x + 1).evalf() == exp(x + 1))
    if (x.args.length === 0 || isFunction(x)) return x;
    if (x instanceof Piecewise) return rebuild(x, x.pairs.flatMap(([value, condition]) => [go(value), condition]));
    // keep integer exponents exact (SymPy: (x**2).evalf() == x**2)
    if (x instanceof Pow && x.exp instanceof Rational && x.exp.isInteger) return rebuild(x, [go(x.base), x.exp]);
    if (x instanceof Mul && x.args[0] instanceof Rational && x.args[0].p === -1n && x.args[0].q === 1n) {
      return mul(-1, go(mul(...x.args.slice(1))));
    }
    if (x instanceof ExtensionExpr) {
      const own = x.evalfSelf(go, F.precToDps(prec));
      if (own !== undefined) return own;
    }
    if (x instanceof Integral && x.limits && (x.limits[0].equals(x.limits[1]) || !x.integrand.has(x.variable))) {
      const [a, b] = x.limits;
      return go(a.equals(b) ? S.Zero : mul(x.integrand, add(b, mul(-1, a))));
    }
    // SymPy Sum._eval_evalf and Product._eval_evalf: a sum with finite limits is evaluated term by term
    if (x instanceof Concrete) {
      const v = impl.evalConcrete?.(x, prec);
      if (v !== undefined) return go(v);
    }
    if (x instanceof Integral && x.args.length === 4 && x.freeSymbols().size === 0) {
      const value = impl.doit?.(x);
      const result = value === undefined ? undefined : numeric(value, noValue);
      if (result !== undefined) return result;
    }
    return rebuild(x, x.args.map(go));
  };
  if (values === undefined) return go(e);
  const v = numeric(e, lookup);
  if (v !== undefined) return v;
  // SymPy evalf(subs=...) when the value is not a number: the expression with the values
  // substituted is evaluated part by part when it is a sum, product or power; otherwise the
  // expression is returned unchanged (yn(0, x).evalf(subs={x: 0}) == yn(0, x))
  let pole = false as boolean; // set inside sub
  const sub = (x: Expr): Expr => {
    if (x instanceof Sym) {
      const r = raw(x);
      return r === undefined ? x : typeof r === 'number' || r instanceof Expr ? sympify(r) : sympify(r.re).add(sympify(r.im).mul(S.I));
    }
    if (x.args.length === 0) return x;
    const args = x.args.map(sub);
    if (args.every((a, i) => a === x.args[i])) return x;
    // the mpmath value of log(0) is -oo (SymPy log(x).evalf(subs={x: 0}) == -oo)
    if (x instanceof Fn && x.name === 'log' && isZeroNumber(args)) return S.NegativeInfinity;
    const r = rebuild(x, args);
    if (x instanceof Fn && r instanceof Special && !args.some((a) => a instanceof Special)) pole = true;
    return r;
  };
  if (e instanceof Concrete) {
    const replacements = [...e.freeSymbols()].filter(s => s instanceof Sym).map(s => [s, sub(s)] as const);
    return go(e.subs(replacements));
  }
  const e2 = sub(e);
  if (e2 instanceof Special) return pole ? e : e2;
  if (e2.kind === 'Set') return go(e2);
  if (e2 instanceof Add || e2 instanceof Mul || (e2 instanceof Pow && !isFunction(e2))) return go(e2);
  // a node that evaluates its parts itself (SymPy _eval_evalf: vectors evaluate their components)
  const own = e2 instanceof ExtensionExpr ? e2.evalfSelf(go, F.precToDps(prec)) : undefined;
  if (own !== undefined) return own;
  return numeric(e2, noValue) ?? e;
}

const isVector = (a: number | C | readonly (number | C)[]): a is readonly (number | C)[] => Array.isArray(a);

/** A numeric function of {@link lambdify} with the symbols as an array after the expression. */
export type NumericFunction = (...args: (number | C | readonly (number | C)[])[]) => C;

/**
 * Compiles an expression into a numeric function of the symbols, in their order (the symjs form of
 * lambdify): a `DeferredVector` parameter X takes an array, whose k-th entry is the symbol `X[k]`.
 *
 * @internal
 */
export function numericLambdify(first: ExprLike, params: readonly Sym[], opts: { realDomain?: boolean } = {}): NumericFunction {
  const e = sympify(first);
  const index = new Map(params.map((p, i) => [p.name, i]));
  const vectors = new Map(params.flatMap((p, i) => (p instanceof DeferredVector ? [[p.name, i] as const] : [])));
  const slots: [number, number][] = [];
  const f = compile(e, (s) => {
    const m = /^(.*)\[(\d+)\]$/.exec(s.name);
    if (m) {
      const [, base = '', k = ''] = m;
      const vi = vectors.get(base);
      if (vi !== undefined) {
        const slot = params.length + slots.length;
        slots.push([vi, Number(k)]);
        return (env) => at(env, slot);
      }
    }
    const i = index.get(s.name);
    if (i === undefined) throw new TypeError(`lambdify: symbol '${s.name}' is not a parameter`);
    return (env) => at(env, i);
  }, opts);
  return (...args) => {
    if (args.length !== params.length) {
      throw new RangeError(`lambdify: expected ${params.length} arguments, got ${args.length}`);
    }
    const env = args.map((a) => (isVector(a) ? toC(0) : toC(a)));
    for (const [i, k] of slots) {
      const v = args[i];
      if (v === undefined || !isVector(v) || k >= v.length) throw new RangeError(`lambdify: ${at(params, i).name}[${k}] is not given`);
      env.push(toC(at(v, k)));
    }
    return f(env);
  };
}

/** A matrix as {@link lambdify} takes and returns it: its entries and its substitution. */
export interface LambdifyMatrix {
  /**
   * The rows of entries.
   *
   * @returns The rows.
   */
  toArray(): Expr[][];
  /**
   * The matrix with the replacements made in every entry.
   *
   * @param rule - The replacements.
   * @returns The matrix.
   */
  xreplace(rule: Substitution): LambdifyMatrix;
}

/**
 * A value that a function of {@link lambdify} in SymPy's argument order takes or returns: a number, a
 * complex number `{ re, im }`, a truth value, a string, an expression, a matrix, an array (SymPy's lists and tuples)
 * or a `Map` (SymPy's dicts).
 */
export type LambdifyValue = number | boolean | string | C | Expr | LambdifyMatrix | readonly LambdifyValue[] | ReadonlyMap<LambdifyValue, LambdifyValue>;

/** A function made by {@link lambdify} in SymPy's argument order. */
export type LambdifiedFunction = (...args: LambdifyValue[]) => LambdifyValue;

/** An implementation in a namespace of {@link lambdify}: a function of the numeric arguments, or a constant. */
export type LambdifyImplementation = ((...args: LambdifyValue[]) => LambdifyValue) | number | C;

/**
 * A module of {@link lambdify}: `'math'`, `'mpmath'` and `'cmath'` evaluate numerically in double precision by default
 * (`'cmath'` with Python's cmath branch conventions on the cuts), `'sympy'` substitutes the arguments into the
 * expression, and a namespace maps the SymPy names of functions and constants (`sin`, `pi`) to implementations.
 */
export type LambdifyModule = 'math' | 'mpmath' | 'cmath' | 'sympy' | Readonly<Record<string, LambdifyImplementation>>;

/** The options of {@link lambdify} in SymPy's argument order. */
export interface LambdifyOptions {
  /** The modules, the first taking precedence (SymPy `modules`); by default `['math', 'mpmath', 'sympy']`. */
  readonly modules?: LambdifyModule | readonly LambdifyModule[];
  /** Decimal digits for evaluation with the standalone `'mpmath'` module. Results are symbolic numbers. */
  readonly precision?: number;
  /**
   * Whether the arguments are replaced by dummy symbols (SymPy `dummify`); symjs evaluates without
   * generating source, so the result does not depend on it.
   */
  readonly dummify?: boolean;
  /**
   * Whether common subexpressions are computed once (SymPy `cse`); the result does not depend on it.
   */
  readonly cse?: boolean;
  /** Whether the implementations of `implementedFunction` take precedence over the namespaces (SymPy `use_imps`, default true). */
  readonly useImps?: boolean;
}

/**
 * The arguments of {@link lambdify} in SymPy's argument order: a symbol, an applied function, a
 * derivative, an `IndexedBase`, a string of comma-separated names, a matrix of symbols, or an array of
 * arguments (a nested array is unpacked from an array argument).
 */
export type LambdifyArgs = Expr | string | LambdifyMatrix | readonly LambdifyArgs[];

/**
 * The expression of {@link lambdify} in SymPy's argument order: an expression, a string to parse, a matrix,
 * an array (SymPy's lists and tuples) or a `Map` (SymPy's dicts) of them.
 */
export type LambdifyBody = ExprLike | boolean | string | LambdifyMatrix | readonly LambdifyBody[] | ReadonlyMap<LambdifyBody, LambdifyBody>;

const isMatrixLike = (v: unknown): v is LambdifyMatrix =>
  typeof v === 'object' && v !== null && !(v instanceof Expr) && typeof Reflect.get(v, 'toArray') === 'function' && typeof Reflect.get(v, 'xreplace') === 'function';
const isComplexValue = (v: unknown): v is C =>
  typeof v === 'object' && v !== null && !(v instanceof Expr) && typeof Reflect.get(v, 're') === 'number' && typeof Reflect.get(v, 'im') === 'number';

const isModuleList = (m: LambdifyModule | readonly LambdifyModule[]): m is readonly LambdifyModule[] => Array.isArray(m);

/** An argument of the function: a parameter, or an array of them unpacked from an array argument. */
type ArgSpec = Expr | readonly ArgSpec[];

/** The parameters of a lambdify argument list, with the non-symbol arguments to replace by dummies. */
function argSpecs(args: LambdifyArgs, dummies: [Expr, Dummy][], top: boolean): ArgSpec[] | ArgSpec {
  if (typeof args === 'string') {
    const names = args.split(/[\s,]+/).filter(Boolean).map((n) => new Sym(n));
    return names.length === 1 && !args.includes(',') ? at(names, 0) : names;
  }
  if (isMatrixLike(args)) return args.toArray().flat().map((a) => argSpecs(a, dummies, false));
  if (Array.isArray(args)) return args.map((a: LambdifyArgs) => argSpecs(a, dummies, false));
  if (!(args instanceof Expr)) throw new SyntaxError('invalid lambdify argument: not an expression');
  if (args instanceof TupleNode) return args.args.map((a) => argSpecs(a, dummies, false));
  if (args instanceof Sym || (args instanceof ExtensionExpr && args.name === 'IndexedBase')) return top ? [args] : args;
  if (args instanceof Fn || args instanceof UndefFn || args instanceof Derivative || (args instanceof ExtensionExpr && args.args.length > 0 && !(args instanceof Concrete))) {
    const d = new Dummy();
    dummies.push([args, d]);
    return top ? [d] : d;
  }
  throw new SyntaxError(`invalid lambdify argument ${args.toString()}`);
}

/** The parameters of an argument specification, in order. */
const leaves = (spec: ArgSpec): Expr[] => (spec instanceof Expr ? [spec] : spec.flatMap(leaves));

/** The leaves of a body: the expressions (keyed) it evaluates. */
function bodyExprs(body: PreparedBody, out: Expr[]): void {
  if (isBodyMap(body)) {
    for (const [k, v] of body) {
      bodyExprs(k, out);
      bodyExprs(v, out);
    }
  } else if (isBodyList(body)) body.forEach((b) => bodyExprs(b, out));
  else if (isMatrixLike(body)) out.push(...body.toArray().flat());
  else out.push(body);
}

/** The parts of a text between its commas outside brackets. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.filter((p) => p.trim() !== '');
}

/** A body of lambdify with expressions as its leaves. */
type PreparedBody = Expr | LambdifyMatrix | readonly PreparedBody[] | ReadonlyMap<PreparedBody, PreparedBody>;
const isBodyList = (b: PreparedBody): b is readonly PreparedBody[] => Array.isArray(b);
const isInputList = (b: LambdifyBody): b is readonly LambdifyBody[] => Array.isArray(b);
const isBodyMap = (b: PreparedBody): b is ReadonlyMap<PreparedBody, PreparedBody> => b instanceof Map;
const isInputMap = (b: LambdifyBody): b is ReadonlyMap<LambdifyBody, LambdifyBody> => b instanceof Map;

/** The body with strings parsed, Tuple and Dict nodes as arrays and maps, and the dummies replacing the arguments. */
function prepareBody(body: LambdifyBody, dummies: readonly [Expr, Dummy][]): PreparedBody {
  const go = (b: LambdifyBody): PreparedBody => {
    if (typeof b === 'boolean') return b ? S.true : S.false;
    // Python's 'z, y, x' is a tuple
    if (typeof b === 'string') {
      const parts = splitTopLevel(b);
      return parts.length > 1 ? parts.map((part) => go(parse(part))) : go(parse(b));
    }
    if (isInputMap(b)) return new Map([...b].map(([k, v]) => [go(k), go(v)]));
    if (isInputList(b)) return b.map(go);
    if (isMatrixLike(b)) return dummies.length ? b.xreplace(dummies) : b;
    if (typeof b === 'number' || typeof b === 'bigint') return sympify(b);
    if (b instanceof TupleNode) return b.args.map(go);
    if (b instanceof DictNode) return new Map(b.args.map((item) => [go(at(item.args, 0)), go(at(item.args, 1))]));
    return dummies.length ? xreplace(b, dummies) : b;
  };
  return go(body);
}

/** An argument as an expression for the substitution of the 'sympy' module. */
function valueExpr(v: LambdifyValue): Expr {
  if (typeof v === 'boolean') return v ? S.true : S.false;
  if (typeof v === 'number') return sympify(v);
  if (v instanceof Expr) return v;
  if (isComplexValue(v)) return add(sympify(v.re), mul(sympify(v.im), S.I));
  throw new TypeError('lambdify: an array or matrix argument of a symbolic call');
}

/** The numeric result of a compiled expression: a real number, or a complex value. */
const numericResult = (z: C): number | C => (z.im === 0 ? z.re : z);

/** An argument of a numeric call as a complex value; an array argument has none (it is indexed). */
function argumentValue(v: LambdifyValue): C {
  if (typeof v === 'boolean') return c(v ? 1 : 0);
  if (typeof v === 'number') return c(v);
  if (v instanceof Expr) return toComplex(v);
  if (isComplexValue(v)) return v;
  return c(NaN);
}

/** Whether a call can be evaluated numerically: every argument is a number, a truth value or an array of numbers. */
const isNumericValue = (v: LambdifyValue): boolean =>
  typeof v === 'number' || typeof v === 'boolean' || isComplexValue(v) || (v instanceof Expr ? v.freeSymbols().size === 0 && !(v instanceof Rel) : Array.isArray(v) && v.every(isNumericValue));

/** Whether an expression is a truth value: an ITE is when its branches are. */
const isBooleanExpr = (e: Expr): boolean => (isITE(e) ? e.args.slice(1).every(isBooleanExpr)
  : e instanceof Rel || e instanceof BoolAtom || e instanceof BoolOp || (e instanceof ExtensionExpr && booleanExtensions.has(e.name)));

/** Coerce a namespace callback result when it is used in numeric arithmetic. */
function numericImplementationResult(result: LambdifyValue): C {
  if (typeof result === 'boolean') return c(result ? 1 : 0);
  if (typeof result === 'number' || isComplexValue(result) || result instanceof Expr) return toC(result);
  throw new TypeError('lambdify: a namespace function returned a value that is not a number');
}

/** The implementation of a namespace entry as a compiled node. */
function implementationNode(impl: LambdifyImplementation, args: readonly Compiled[]): Compiled {
  if (typeof impl === 'number' || isComplexValue(impl)) {
    const v = toC(impl);
    return () => v;
  }
  return (env) => numericImplementationResult(impl(...args.map((f) => numericResult(f(env)))));
}

/** Python cmath's values on the branch cuts of asin, acos and atanh: the limit from above at a real point x > 1. */
const CMATH_CUTS = new Set(['asin', 'acos', 'atanh']);

/**
 * Compiles an expression into a function in SymPy's argument order (`lambdify(args, expr)`): the arguments
 * may be nested arrays (unpacked from array arguments), applied functions and derivatives, and the expression
 * an array, a `Map`, a matrix or a string. Numeric calls evaluate in double precision and return a number
 * (a real value), a complex value `{ re, im }` or a truth value; with the `'sympy'` module, with symbolic
 * arguments or with free symbols that are not arguments, the arguments are substituted into the expression.
 * An argument that the expression returns as it is passes through unchanged.
 *
 * @param args - The arguments.
 * @param body - The expression, or an array, `Map` or matrix of expressions.
 * @param options - The modules and options.
 * @returns The function.
 * @throws TypeError when the expression is missing, or a call has a wrong number of arguments.
 * @throws SyntaxError when an argument is not a symbol, an applied function or a derivative.
 */
function sympyLambdify(args: LambdifyArgs, body: LambdifyBody | undefined, options: LambdifyOptions): LambdifiedFunction {
  if (body === undefined) throw new TypeError('lambdify requires arguments and an expression');
  const dummies: [Expr, Dummy][] = [];
  const spec = argSpecs(args, dummies, true);
  const top = spec instanceof Expr ? [spec] : spec;
  const params = top.flatMap(leaves);
  const prepared = prepareBody(body, dummies);
  const given = options.modules ?? ['math', 'mpmath', 'sympy'];
  const modules: readonly LambdifyModule[] = isModuleList(given) ? given : [given];
  const precision = options.precision;
  if (precision !== undefined && (modules.length !== 1 || modules[0] !== 'mpmath' ||
      !Number.isSafeInteger(precision) || precision < 1)) {
    throw new RangeError('lambdify: precision requires the standalone mpmath module and positive integer digits');
  }
  const sympyFirst = modules[0] === 'sympy';
  const cmath = modules.includes('cmath');
  const namespace = new Map<string, LambdifyImplementation>();
  for (const m of [...modules].reverse()) if (typeof m === 'object') for (const k of Object.keys(m)) namespace.set(k, defined(m[k]));
  const useImps = options.useImps ?? true;
  const paramKeys = new Map(params.map((p, i) => [p.key, i]));
  const exprs: Expr[] = [];
  bodyExprs(prepared, exprs);
  if (useImps) {
    const implementations = new Map<string, (...args: number[]) => number>();
    for (const expr of exprs) {
      for (const node of preorderTraversal(expr)) {
        if (!(node instanceof DefinedFunctionCall) || !node.definition.evalf) continue;
        const callback = node.definition.evalf;
        const existing = implementations.get(node.name);
        if (existing !== undefined && existing !== callback) {
          throw new RangeError(`lambdify: multiple implementations for ${node.name}`);
        }
        implementations.set(node.name, callback);
      }
    }
  }
  const bound = new Set([...params.map((p) => p.key), ...params.flatMap((p) => (p instanceof ExtensionExpr ? [...p.freeSymbols()].map((s) => s.key) : []))]);
  const vectors = params.filter((p) => p instanceof DeferredVector || (p instanceof ExtensionExpr && p.name === 'IndexedBase'));
  const isComponent = (s: Expr): boolean => (s instanceof Sym && vectors.some((v) => v instanceof Sym && s.name.startsWith(`${v.name}[`)))
    || (s instanceof Indexed && vectors.some((v) => v.key === at(s.args, 0).key));
  const unbound = exprs.some((e) => [...e.freeSymbols()].some((s) => !bound.has(s.key) && !isComponent(s)));
  if (!sympyFirst && !unbound && exprs.some(e => some(e, node => node instanceof Derivative && node.expr instanceof UndefFn))) {
    throw new PrintMethodNotImplementedError('lambdify: the numeric backend cannot evaluate an undefined function derivative');
  }
  let raw: readonly LambdifyValue[] = [];
  /** The arguments of the current call as replacements of the parameters. */
  const substitution = (): [Expr, Expr][] => params.flatMap((p, i): [Expr, Expr][] => (p instanceof Sym ? [[p, valueExpr(at(raw, i))]] : []));
  const hooks: CompileHooks = {
    strictDivision: true,
    node: (e, sub) => {
      // a component X[k] of a DeferredVector argument, or a[i] of an IndexedBase argument
      if (e instanceof Sym) {
        const m = /^(.*)\[(\d+)\]$/.exec(e.name);
        const v = m ? vectors.find((p) => p instanceof Sym && p.name === m[1]) : undefined;
        if (m && v) {
          const i = defined(paramKeys.get(v.key));
          const k = Number(m[2]);
          return () => argumentValue(indexArgument(at(raw, i), [k]));
        }
        return undefined;
      }
      // a sum or product evaluated at the arguments (SymPy prints it as Python's sum over a range)
      if (e instanceof Concrete) return () => toComplex(defined(impl.doit?.(xreplace(e, substitution()))));
      if (e instanceof Indexed) {
        // the base is an argument: an indexed object of another base is a free symbol, evaluated by substitution
        const i = defined(paramKeys.get(at(e.args, 0).key));
        const fs = e.args.slice(1).map(sub);
        return (env) => argumentValue(indexArgument(at(raw, i), fs.map((f) => f(env).re)));
      }
      const name = e instanceof Fn || e instanceof UndefFn || e instanceof ExtensionExpr || e instanceof Constant ? e.name : undefined;
      if (name === undefined) return undefined;
      const own = namespace.get(name);
      if (own !== undefined && !(useImps && e instanceof DefinedFunctionCall && e.definition.evalf)) return implementationNode(own, e.args.map(sub));
      if (e instanceof ExtensionExpr && name === 'Heaviside') {
        const argument = sub(at(e.args, 0));
        const midpoint = sub(at(e.args, 1));
        return (env) => {
          const x = argument(env);
          if (x.im !== 0) throw new TypeError('Heaviside requires a real argument');
          if (x.re === 0) return midpoint(env);
          return c(x.re < 0 ? 0 : x.re > 0 ? 1 : NaN);
        };
      }
      if (cmath && e instanceof Fn && CMATH_CUTS.has(e.name)) {
        const fa = sub(at(e.args, 0));
        const op = defined(numericFns[e.name]);
        return (env) => {
          const z = fa(env);
          const w = op([z]);
          return z.im === 0 && !Object.is(z.im, -0) && z.re > 1 ? cconj(w) : w;
        };
      }
      return undefined;
    },
  };
  const compiled = new Map<string, (env: readonly C[]) => LambdifyValue>();
  const numericLeaf = (e: Expr): ((env: readonly C[]) => LambdifyValue) => {
    const known = compiled.get(e.key);
    if (known) return known;
    // the free symbols are arguments (otherwise the call substitutes)
    const resolve = (s: Sym): Compiled => {
      const i = defined(paramKeys.get(s.key));
      return (env) => at(env, i);
    };
    let f: (env: readonly C[]) => LambdifyValue;
    const own = e instanceof UndefFn ? namespace.get(e.name) : undefined;
    if (e instanceof BoolAtom) f = () => e.value;
    else if (isBooleanExpr(e)) f = compileCond(e, resolve, hooks);
    else if (typeof own === 'function') {
      // A namespace call used as a result can return text without entering numeric arithmetic.
      const args = e.args.map((arg) => compile(arg, resolve, hooks));
      f = (env) => {
        const result = own(...args.map((arg) => numericResult(arg(env))));
        return typeof result === 'string' ? result : numericResult(numericImplementationResult(result));
      };
    }
    else {
      const g = compile(e, resolve, hooks);
      f = (env) => numericResult(g(env));
    }
    compiled.set(e.key, f);
    return f;
  };
  /** Evaluates the body at the arguments; a body that is an argument returns the argument as it is. */
  const evaluate = (b: PreparedBody, leaf: (e: Expr) => LambdifyValue, numeric = false): LambdifyValue => {
    if (isBodyMap(b)) return new Map([...b].map(([k, v]) => [evaluate(k, leaf, numeric), evaluate(v, leaf, numeric)]));
    if (isBodyList(b)) return b.map((x) => evaluate(x, leaf, numeric));
    // a matrix evaluated numerically is the array of its rows (SymPy returns a NumPy array); otherwise the
    // matrix is returned with the arguments substituted into its entries
    if (isMatrixLike(b)) return numeric ? b.toArray().map((row) => row.map((entry) => evaluate(entry, leaf, numeric))) : b.xreplace(substitution());
    const i = paramKeys.get(b.key);
    return i === undefined || precision !== undefined ? leaf(b) : at(raw, i);
  };
  return (...values) => {
    if (values.length !== top.length) throw new TypeError(`lambdify: the function takes ${top.length} positional arguments but ${values.length} were given`);
    const flat: LambdifyValue[] = [];
    const unpack = (s: ArgSpec, v: LambdifyValue): void => {
      if (s instanceof Expr) flat.push(v);
      else if (Array.isArray(v) && v.length === s.length) s.forEach((x, i) => unpack(x, at(v, i)));
      else throw new TypeError(`lambdify: cannot unpack a ${typeof v} argument into ${s.length} values`);
    };
    top.forEach((s, i) => unpack(s, at(values, i)));
    raw = flat;
    if (precision !== undefined) {
      if (!flat.every(isNumericValue)) throw new TypeError('lambdify: mpmath requires numerical arguments');
      const pairs = substitution();
      return evaluate(prepared, (e) => {
        const numeric = xreplace(e, pairs);
        if (numeric.freeSymbols().size !== 0) throw new TypeError('lambdify: mpmath requires a numerical expression');
        return evalf(numeric, precision, { strict: true });
      }, true);
    }
    if (sympyFirst || unbound || !flat.every(isNumericValue)) {
      const symbolic = flat.some((v) => !isNumericValue(v));
      const pairs = substitution();
      const substituted = (e: Expr): Expr => {
        // the functions of the numeric modules take numbers (Python's math.sin(x) raises TypeError)
        if (!sympyFirst && symbolic && some(e, (n) => n instanceof Fn)) throw new TypeError(`lambdify: cannot evaluate ${e.toString()} at symbolic arguments`);
        return xreplace(e, pairs);
      };
      return evaluate(prepared, substituted);
    }
    const env = flat.map(argumentValue);
    return evaluate(prepared, (e) => numericLeaf(e)(env), true);
  };
}

/** The entry of an array argument at integer indices (an IndexedBase or DeferredVector argument). */
function indexArgument(v: LambdifyValue, indices: readonly number[]): LambdifyValue {
  let r = v;
  for (const k of indices) {
    if (!Array.isArray(r) || !Number.isInteger(k) || k < 0 || k >= r.length) throw new RangeError(`lambdify: index ${k} out of range`);
    r = at(r, k);
  }
  return r;
}

/**
 * Compiles an expression into a fast numeric function of the given symbols (the symjs form, with the
 * symbols after the expression). The function takes numbers or complex values `{ re, im }` and returns a
 * complex value `{ re, im }` in double precision; a `DeferredVector` parameter X takes an array, whose k-th
 * entry is the symbol `X[k]`.
 *
 * @param ex - The expression.
 * @param params - The symbols, in the order of the arguments of the function.
 * @returns The numeric function.
 * @throws TypeError when the expression has a symbol that is not a parameter.
 * @see SymPy `sympy.utilities.lambdify.lambdify`
 * @example
 * ```ts
 * import { ex, lambdify, symbols } from '@symjs/symjs';
 *
 * const [x, y] = symbols('x y');
 * const f = lambdify(ex`sin(x) + y`, [x, y]);
 * f(0, 2).re; // => 2
 * lambdify(ex`exp(I*x)`, [x])(Math.PI).re; // => -1
 * ```
 */
export function lambdify(ex: ExprLike, params: readonly Sym[]): NumericFunction;
/**
 * Compiles an expression into a function in SymPy's argument order (`lambdify(args, expr, modules)`).
 * The arguments may be nested arrays (unpacked from array arguments), applied functions, derivatives and
 * `IndexedBase` objects (indexed by array arguments); the expression may be an array, a `Map`, a matrix or
 * a string. A numeric call evaluates in double precision by default and returns a number (a real value),
 * a complex value `{ re, im }` or a truth value, with arrays and maps for SymPy's containers. Pass
 * `{ modules: 'mpmath', precision: digits }` to evaluate closed expressions with symbolic numeric
 * results at the specified decimal precision. With the
 * `'sympy'` module, with symbolic arguments or with free symbols that are not arguments, the arguments are
 * substituted into the expression. An argument that the expression returns as it is passes through
 * unchanged. With one symbol and an array of symbols, the call is the symjs form: write SymPy's list of
 * symbols as `lambdify([x], [y, z])`.
 *
 * @param args - The arguments.
 * @param expr - The expression, or an array, `Map` or matrix of expressions.
 * @param options - The modules (a namespace object maps the SymPy names of functions and constants to
 * implementations) and options.
 * @returns The function.
 * @throws TypeError when the expression is missing, or a call has a wrong number of arguments or symbolic
 * arguments of a function of a numeric module.
 * @throws SyntaxError when an argument is not a symbol, an applied function or a derivative.
 * @throws PrintMethodNotImplementedError when a numeric backend cannot evaluate a derivative of an undefined function.
 * @throws RangeError when a numeric call divides by zero (Python's ZeroDivisionError).
 * @see SymPy `sympy.utilities.lambdify.lambdify`
 * @example
 * ```ts
 * import { ex, lambdify, symbols } from '@symjs/symjs';
 *
 * const [x, y, z] = symbols('x y z');
 * lambdify([x, [y, z]], ex`x + y*z`)(1, [2, 3]); // => 7
 * lambdify([x, y], [y, x])(1, 2); // => [2, 1]
 * String(lambdify(x, ex`sin(x)`, { modules: 'sympy' })(y)); // => sin(y)
 * lambdify(x, ex`sin(x)`, { modules: { sin: () => 1 } })(5); // => 1
 * ```
 */
export function lambdify(args: LambdifyArgs, expr?: LambdifyBody, options?: LambdifyOptions): LambdifiedFunction;
export function lambdify(first: LambdifyArgs | ExprLike, second?: LambdifyBody, options?: LambdifyOptions): NumericFunction | LambdifiedFunction {
  const symjsForm = options === undefined && Array.isArray(second) && second.every((p) => p instanceof Sym) && (typeof first === 'number' || typeof first === 'bigint' || first instanceof Expr);
  if (symjsForm) return numericLambdify(first, second.filter((p) => p instanceof Sym));
  if (typeof first === 'number' || typeof first === 'bigint') throw new TypeError('lambdify requires arguments and an expression');
  return sympyLambdify(first, second, options ?? {});
}

impl.evalf = evalf;
impl.isComparable = isComparable;

impl.toComplex = toComplex;

/** Real and imaginary components of a numerical approximation with their accuracies in bits. */
export type EvalfResult = readonly [Mpf, Mpf, number, number];

type RawPart = Mpf | NoMatchResult;
type RawAccuracy = number | NoMatchResult;
/** A numerical approximation with components represented as raw binary floating-point tuples. */
export type RawEvalfResult = readonly [RawPart, RawPart, RawAccuracy, RawAccuracy];

/**
 * Evaluate a closed number at binary precision and preserve its component accuracies.
 *
 * @param expression - The input expression.
 * @param precision - The precision in bits.
 * @returns The real and imaginary components and their accuracies, or `NoMatch`.
 * @throws RangeError when the binary precision is not a positive integer.
 * @see SymPy `sympy.core.evalf.evalf`
 */
export function evalfRaw(expression: ExprLike, precision: number): RawEvalfResult | NoMatchResult {
  const e = sympify(expression);
  if (!Number.isSafeInteger(precision) || precision < 1) throw new RangeError('precision must be a positive integer');
  if (isZero(e) === true || e instanceof Concrete && isZero(e.function) === true) return [NoMatch, NoMatch, precision, NoMatch];
  const accuracy = { re: precision, im: precision };
  try {
    const [real, imaginary] = evalAdaptive(e, precision, undefined, accuracy);
    if (!(e instanceof Add)) return rawParts(real, imaginary, accuracy.re, accuracy.im);
    // As in evalf_add, retain the relative precision before rounding the reported value.
    const working = precision + 10;
    const terms = e.args.map((term) => evalMp(term, working));
    const estimate = (index: 0 | 1, value: Mpf, fallback: number): number => {
      const parts = terms.map((term) => term[index]).filter((term) => !F.isZero(term));
      if (parts.length < 2 || F.isZero(value)) return fallback;
      const sum = parts.reduce((total, term) => F.add(total, term, working), F.ZERO);
      return Math.min(Math.max(F.mag(sum) + working - Math.max(...parts.map(F.mag)), 1), working + 1);
    };
    return rawParts(real, imaginary, estimate(0, real, accuracy.re), estimate(1, imaginary, accuracy.im));
  } catch {
    return NoMatch;
  }
}

function rawParts(real: Mpf, imaginary: Mpf, realAccuracy: number, imaginaryAccuracy: number): RawEvalfResult {
  const r = F.isZero(real);
  const i = F.isZero(imaginary);
  return [r ? NoMatch : real, i ? NoMatch : imaginary, r && !i ? NoMatch : realAccuracy, i ? NoMatch : imaginaryAccuracy];
}

/**
 * Relative accuracy in bits, using SymPy's maximum-norm error estimate.
 *
 * @param result - The real and imaginary approximations with their precision estimates.
 * @returns The relative accuracy in bits.
 * @throws TypeError when the argument is not an evaluation result.
 * @see SymPy `sympy.core.evalf.complex_accuracy`
 */
export function complexAccuracy(result: EvalfResult | Expr): number {
  if (result === S.ComplexInfinity) return Infinity;
  if (result instanceof Expr) throw new TypeError('expected an evalf result');
  const [re, im, reAccuracy, imAccuracy] = result;
  if (im.man === 0n) return re.man === 0n ? Infinity : reAccuracy;
  if (re.man === 0n) return imAccuracy;
  const size = (x: Mpf): number => Number(x.exp) + (x.man < 0n ? -x.man : x.man).toString(2).length;
  const reSize = size(re), imSize = size(im);
  return Math.max(reSize, imSize) - Math.max(reSize - reAccuracy, imSize - imAccuracy);
}

/**
 * Exact floor/ceiling of the real and imaginary parts; unresolved parts signal failure.
 *
 * @param expr - The input expression.
 * @param direction - One for a ceiling or minus one for a floor.
 * @param options - An empty options map.
 * @param returnInts - Whether to return integer components.
 * @returns The integer components as bigints, or as floating-point components with accuracy information.
 * @throws RangeError when the integer part is undefined, cannot be determined exactly, or the options map is nonempty.
 * @see SymPy `sympy.core.evalf.get_integer_part`
 */
export function getIntegerPart(expr: Expr, direction: 1 | -1, options: ReadonlyMap<string, unknown> = new Map(), returnInts = false): readonly [bigint, bigint] | readonly [Mpf | NoMatchResult, Mpf | NoMatchResult, number | NoMatchResult, number | NoMatchResult] {
  if (expr === S.ComplexInfinity) throw new RangeError('Cannot get integer part of Complex Infinity');
  if (options.size !== 0) throw new RangeError('unsupported integer-part options');
  const round = (part: Expr): bigint => {
    const value = fn(direction === 1 ? 'ceiling' : 'floor', [part]);
    if (!(value instanceof Rational) || value.q !== 1n) throw new RangeError('Cannot determine exact integer part');
    return value.p;
  };
  const [real, imag] = asRealImag(expr);
  const re = round(real), im = round(imag);
  if (returnInts) return [re, im];
  const mpf = (man: bigint): Mpf | NoMatchResult => man === 0n ? NoMatch : fromInt(man);
  return [mpf(re), mpf(im), re === 0n ? NoMatch : Infinity, im === 0n ? NoMatch : Infinity];
}
