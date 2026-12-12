// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Symbolic differentiation.
 */

import { ArgumentIndexError, NotImplementedError } from '../core/errors';
import { at, first, last } from '../core/guard';
import { isIntegerQ, isNegative, isNonNegative, isPositive, isReal } from '../core/assumptions';
import { Eq, piecewise } from '../core/logic';
import type { Expr, ExprLike } from '../core/nodes';
import { Add, ExtensionExpr, Constant, Derivative, Dummy, Fn, Integral, Mul, Order, Piecewise, Pow, Rational, S, Sym, UndefFn, impl, isNum } from '../core/nodes';
import { derivative, derivativeCount } from '../core/undef';
import { SubsNode } from '../core/subsnode';
import { Concrete } from '../core/concrete';
import { DefinedFunctionCall } from '../core/defun';
import { Indexed } from '../core/indexed';
import { add, mul, pow, sympify } from '../core/ops';
import { mapBottomUp, rebuild, xreplace } from '../core/traverse';
import { conjugate, cos, cosh, fn, im as fnIm, log, re as fnRe, sin, sinh, tan, tanh } from '../functions/elementary/elementary';

/**
 * Partial derivatives of multi-argument functions: fnPartials[name](args, i)
 * is d f(args) / d args[i], or undefined where the function has no derivative
 * formula (the derivative then stays unevaluated). functions/special/special.ts
 * registers entries.
 */
export const fnPartials: Partial<Record<Fn['name'], (args: readonly Expr[], i: number) => Expr | undefined>> = {};

/** Argument positions for which a class's explicit fdiff raises. */
export const unavailablePartials: Partial<Record<string, readonly number[]>> = {};

/**
 * Taylor coefficients at 0 of one-argument functions whose derivatives at 0
 * are 0/0 forms (elliptic_k, elliptic_e): fnTaylorAtZero[name](j) is the
 * coefficient of u**j in f(u); used by the series expansion.
 */
export const fnTaylorAtZero: Partial<Record<Fn['name'], (j: number) => Expr>> = {};

/** Late-bound pieces of higher layers: the reduction of an Order to its leading term (set by series/series.ts). */
export const diffHooks: { order: (e: Expr, variables: readonly Sym[], point: Expr) => Expr; array?: (e: Expr, x: Expr, n: number) => Expr } = { order: orderUnreduced };

/** The Order of e without the reduction to its leading term (when series/series.ts is not loaded). */
export function orderUnreduced(e: Expr, variables: readonly Sym[], point: Expr): Expr {
  return new Order(variables.length ? [e, ...variables, point] : [e]);
}

/** Derivative of f(u) with respect to u, for each known function. */
const fnDerivative: Partial<Record<Fn['name'], (u: Expr) => Expr>> = {
  sin: (u) => cos(u),
  cos: (u) => mul(-1, sin(u)),
  tan: (u) => add(1, pow(tan(u), 2)),
  asin: (u) => pow(add(1, mul(-1, pow(u, 2))), S.NegHalf),
  acos: (u) => mul(-1, pow(add(1, mul(-1, pow(u, 2))), S.NegHalf)),
  atan: (u) => pow(add(1, pow(u, 2)), -1),
  sinh: (u) => cosh(u),
  cosh: (u) => sinh(u),
  tanh: (u) => add(1, mul(-1, pow(tanh(u), 2))),
  log: (u) => pow(u, -1),
};

/**
 * An array or matrix entry as the variable. Both modules build on calculus.
 * An expression may depend on an entry through its parent, as
 * Trace(X) does, so it is not replaced by a dummy.
 */
const isIndexedElement = (x: Expr): x is ExtensionExpr => x instanceof ExtensionExpr && (x.name === 'MatrixElement' || x.name === 'ArrayElement');

/** e may depend on x: it contains x, or the matrix of a matrix element x. */
const dependsOn = (e: Expr, x: Expr): boolean => e.has(x) || (isIndexedElement(x) && e.has(first(x.args)));

function d(e: Expr, x: Expr): Expr {
  if (e.key === x.key) return S.One;
  if (isNum(e) || e instanceof Constant || e instanceof Sym) return S.Zero;
  if (!dependsOn(e, x)) return S.Zero;

  if (e instanceof Add) return add(...e.args.map((a) => d(a, x)));
  if (e instanceof ExtensionExpr) {
    const r = e.diffSelf(x, d);
    if (r !== undefined) return r;
    // SymPy keeps Derivative(Determinant(X), X[0, 0]) unevaluated
    if (isIndexedElement(x)) return derivative(e, [[x, 1]]);
    throw new NotImplementedError(`diff: ${e.name} does not define a derivative`);
  }

  if (e instanceof Mul) {
    const terms: Expr[] = [];
    for (const [i, ai] of e.args.entries()) {
      const di = d(ai, x);
      if (di.key === S.Zero.key) continue;
      terms.push(mul(...e.args.map((a, j) => (j === i ? di : a))));
    }
    return add(...terms);
  }

  if (e instanceof Pow) {
    const [b, n] = e.args;
    const db = d(b, x);
    const dn = d(n, x);
    // d(b^n) = b^n * (n' log b + n b'/b)
    if (dn.key === S.Zero.key) return mul(n, pow(b, add(n, -1)), db);
    if (b instanceof Constant && b.name === 'E') return mul(e, dn);
    return mul(e, add(mul(dn, log(b)), mul(n, db, pow(b, -1))));
  }

  if (e instanceof Fn) {
    const partial = fnPartials[e.name];
    if (partial) {
      const terms: Expr[] = [];
      for (const [i, a] of e.args.entries()) {
        const da = d(a, x);
        if (da.key === S.Zero.key) continue;
        const p = partial(e.args, i);
        if (p === undefined) return derivative(e, [[x, 1]]);
        terms.push(mul(p, da));
      }
      return add(...terms);
    }
    const u = first(e.args);
    if (e.name === 'conjugate' || e.name === 're' || e.name === 'im') {
      const imaginary = (a: Expr): boolean => a instanceof Sym && a.assumptions.imaginary === true;
      const realAxis = isReal(x) === true || e.name !== 'conjugate' && isReal(u) === true;
      if (!realAxis && !imaginary(x) && (e.name === 'conjugate' || !imaginary(u))) return derivative(e, [[x, 1]]);
      const du = d(u, x);
      if (realAxis) return e.name === 'conjugate' ? conjugate(du) : e.name === 're' ? fnRe(du) : fnIm(du);
      if (e.name === 'conjugate') return mul(-1, conjugate(du));
      return mul(-1, S.I, e.name === 're' ? fnIm(du) : fnRe(du));
    }
    const du = d(u, x);
    // SymPy Abs._eval_derivative: sign(conjugate(u))*u' for a real or imaginary u, otherwise
    // (re(u)*re(u)' + im(u)*im(u)')/Abs(u) rewritten with sign
    if (e.name === 'abs') {
      if (isReal(u) === true || isReal(mul(S.I, u)) === true) return mul(du, fn('sign', [conjugate(u)]));
      const [ru, iu] = [fnRe(u), fnIm(u)];
      return mul(add(mul(ru, d(ru, x)), mul(iu, d(iu, x))), fn('sign', [u]), pow(u, -1));
    }
    // arg(u)' = 0 for a real u
    if (e.name === 'arg' && isReal(u)) return S.Zero;
    const f = fnDerivative[e.name];
    // no derivative known (floor, ceiling, sign of a complex argument): SymPy keeps Derivative(floor(x), x);
    // floor and ceiling of another argument follow the chain rule (x*Subs(Derivative(floor(xi), xi), xi, x*y))
    if (!f) {
      if ((e.name === 'floor' || e.name === 'ceiling') && u.key !== x.key) {
        const xi = new Dummy('xi_1');
        return mul(new SubsNode([derivative(fn(e.name, [xi]), [[xi, 1]]), xi, u]), du);
      }
      return derivative(e, [[x, 1]]);
    }
    return mul(f(u), du);
  }
  if (e instanceof UndefFn) {
    // chain rule over the arguments; only direct dependence is represented
    const terms: Expr[] = [];
    for (const [i, a] of e.args.entries()) {
      if (!a.has(x)) continue;
      if (a.key === x.key && !e.args.some((other, j) => j !== i && other.has(a))) terms.push(derivative(e, [[x, 1]], true));
      // f(g(x)): Derivative(f(g(x)), g(x))*Derivative(g(x), x) like SymPy
      else if (a instanceof UndefFn) terms.push(mul(derivative(e, [[a, 1]]), d(a, x)));
      else {
        // f(x + 1): Subs(Derivative(f(xi), xi), xi, x + 1)*d(x + 1)/dx like SymPy
        const xi = new Dummy(`xi_${i + 1}`);
        const at = rebuild(e, e.args.map((b, j) => (j === i ? xi : b)));
        terms.push(mul(new SubsNode([derivative(at, [[xi, 1]]), xi, a]), d(a, x)));
      }
    }
    return add(...terms);
  }
  if (e instanceof Order) {
    // SymPy Order._eval_derivative: O(diff(expr, x), *variables, point), reduced to its leading term
    const de = d(e.expr, x);
    if (de.key === S.Zero.key) return S.Zero;
    const vars = e.args.slice(1, -1).filter((v): v is Sym => v instanceof Sym);
    const point = e.args.length > 1 ? last(e.args) : S.Zero;
    return diffHooks.order(de, vars, point);
  }
  if (e instanceof Derivative) {
    if (e.expr instanceof UndefFn) {
      if (e.variableOrders.some(([v]) => v.equals(x))) return derivative(e, [[x, 1]], true);
      const inner = d(e.expr, x);
      if (inner instanceof Derivative) {
        const orders = [...e.variableOrders, ...inner.variableOrders];
        return derivative(inner.expr, orders, orders.every(([variable]) => !(variable instanceof Dummy)));
      }
      return e.variableOrders.reduce((value, [v, n]) => diff(value, v, n), inner);
    }
    // otherwise x enters through the expression: evaluate the inner derivative first, like SymPy
    // (diff(Derivative(f(x*y), y), x) = x*y*Subs(Derivative(f(xi), (xi, 2)), xi, x*y) + Subs(Derivative(f(xi), xi), xi, x*y))
    const inner = e.doit();
    // a derivative that stays unevaluated (Derivative(floor(x*y), y)) gets x appended
    return inner.key === e.key ? derivative(e, [[x, 1]]) : d(inner, x);
  }
  if (e instanceof Concrete) {
    // SymPy Sum/Product._eval_derivative: peel the outermost limit.
    if (x instanceof Sym && ![...e.freeSymbols()].some((s) => s.key === x.key)) return S.Zero;
    const limits = e.limits;
    const [i, a, b] = last(limits);
    if ([a, b].some((bound) => [...bound.freeSymbols()].some((s) => s.key === x.key))) return derivative(e, [[x, 1]]);
    const f = limits.length === 1 ? e.function : new Concrete(e.kind2, [e.function, ...limits.slice(0, -1).flat()]);
    const df = d(f, x);
    if (e.kind2 === 'Sum') return new Concrete('Sum', [df, i, a, b]);
    const h = new Dummy();
    const before = new Concrete('Product', [f, i, a, add(h, -1)]);
    const after = new Concrete('Product', [f, i, add(h, 1), b]);
    return new Concrete('Sum', [mul(before, after, xreplace(df, [[i, h]])), h, a, b]);
  }
  if (e instanceof Piecewise) return piecewise(...e.pairs.map(([v, c]) => [d(v, x), c] as const));
  if (e instanceof Integral) return diffIntegral(e, x);
  // relations, limits and other objects without a derivative rule stay unevaluated (SymPy Derivative(x < 1, x))
  return derivative(e, [[x, 1]]);
}

/**
 * Derivative of an integral (SymPy Integral._eval_derivative): the integrand
 * for its own variable, and the Leibniz rule f(b)*b' - f(a)*a' +
 * Integral(df/dx) otherwise. A bound variable is not free.
 */
function diffIntegral(e: Integral, x: Expr): Expr {
  const f = e.integrand;
  const v = e.variable;
  const [, , a, b] = e.args;
  if (![...impl.freeSymbols(e)].some((s) => s.key === x.key)) return S.Zero;
  if (a === undefined && v.key === x.key) return f;
  const terms: Expr[] = [];
  // an inner indefinite integral in v at p is the antiderivative there: Integral(g, (v, p))
  const at = (p: Expr) => (f instanceof Integral && f.args.length === 2 && f.variable.key === v.key ? new Integral([f.integrand, v, p]) : impl.subs(f, [[v, p]]));
  // (v, b): the antiderivative at b; (v, a, b): limits a and b
  const upper = b ?? a;
  const lower = b === undefined ? undefined : a;
  if (upper !== undefined) {
    const du = d(upper, x);
    if (du.key !== S.Zero.key) terms.push(mul(at(upper), du));
  }
  if (lower !== undefined) {
    const dl = d(lower, x);
    if (dl.key !== S.Zero.key) terms.push(mul(-1, at(lower), dl));
  }
  if (v.key !== x.key) {
    const df = d(f, x);
    if (df.key !== S.Zero.key) terms.push(new Integral([df, ...e.args.slice(1)]));
  }
  return add(...terms);
}

/** The derivative with respect to a subexpression t, which is treated as a symbol. */
function diffWrtTerm(e: Expr, t: Expr, n: number): Expr {
  const xi = new Dummy('xi');
  const result = diff(xreplace(e, [[t, xi]]), xi, n);
  if (!(t instanceof UndefFn)) return xreplace(result, [[xi, t]]);
  const partials = mapBottomUp(result, (term) => {
    if (term instanceof Derivative && term.expr instanceof UndefFn) {
      const orders = term.variableOrders;
      const partial = orders.find(([v]) => v.equals(xi));
      if (partial !== undefined && orders.some(([v]) => !v.equals(xi) && t.has(v) && term.expr.args.some((arg) => arg.equals(v)))) {
        const bound = new Dummy('xi');
        const body = xreplace(term.expr, [[xi, bound]]);
        const rest = orders.filter(([v]) => !v.equals(xi));
        return new SubsNode([derivative(body, [[bound, partial[1]], ...rest]), bound, t]);
      }
    }
    return term;
  });
  return xreplace(partials, [[xi, t]]);
}

/** The distinct indexed objects with the given base in e. */
function indexedTerms(e: Expr, base: Expr, out = new Map<string, Indexed>()): Map<string, Indexed> {
  if (e instanceof Indexed && e.base.key === base.key) out.set(e.key, e);
  for (const a of e.args) indexedTerms(a, base, out);
  return out;
}

/**
 * SymPy Indexed._eval_derivative: d A[i]/d A[j] = KroneckerDelta(i, j), so the
 * derivative with respect to A[j] adds up d e/d A[k] * KroneckerDelta(k, j) over
 * the A[k] in e.
 */
function diffIndexed(e: Expr, x: Indexed): Expr {
  if (e instanceof Concrete && e.kind2 === 'Sum') {
    if (e.limits.some(([, a, b]) => indexedTerms(a, x.base).size > 0 || indexedTerms(b, x.base).size > 0)) throw new NotImplementedError('diff: derivative of a sum whose limits depend on the variable is not supported');
    return new Concrete('Sum', [diffIndexed(e.function, x), ...e.args.slice(1)]);
  }
  const terms: Expr[] = [];
  for (const t of indexedTerms(e, x.base).values()) {
    if (t.indices.length !== x.indices.length) throw new RangeError(`diff: different number of indices: d(${t.toString()})/d(${x.toString()})`);
    const delta = mul(...t.indices.map((i, k) => fn('KroneckerDelta', [i, at(x.indices, k)])));
    terms.push(mul(diffWrtTerm(e, t, 1), delta));
  }
  return add(...terms);
}

/**
 * The derivative of a symbolic order of a product by the general Leibniz rule (SymPy
 * Mul._eval_derivative_n_times): a sum over the orders k1, ..., k(m-1) of the first factors.
 */
function productDerivative(factors: readonly Expr[], x: Expr, n: Expr): Expr {
  const ks = factors.slice(1).map((_, i) => new Dummy(`k${i + 1}`));
  const klast = add(n, mul(-1, ...ks));
  const coefficient = mul(fn('factorial', [n]), ...ks.map((k) => pow(fn('factorial', [k]), -1)), pow(fn('factorial', [klast]), -1));
  const derivatives = factors.map((f, t) => diff(f, x, t < ks.length ? at(ks, t) : fn('Max', [S.Zero, klast])));
  return new Concrete('Sum', [mul(coefficient, ...derivatives), ...ks.flatMap((k) => [k, S.Zero, n])]);
}

/**
 * Differentiates `ex` with respect to `variable` to the given order, which defaults to one.
 *
 * @see SymPy `sympy.core.function.diff`
 */
export function diff(ex: ExprLike, variable: Expr, order: ExprLike = 1): Expr {
  let x = variable;
  const count = derivativeCount(order);
  let e = sympify(ex);
  if (count === S.Zero) return e;
  // SymPy permits symbols, applied undefined functions and elementary derivatives
  // as scalar variables. Products and evaluated functions are ambiguous variables.
  if (x instanceof Derivative) {
    const evaluated = x.doit();
    if (!(x.expr instanceof UndefFn) || !(evaluated instanceof Derivative)) throw new RangeError(`diff: invalid variable ${x.toString()}`);
    // Mixed symbol partials of an undefined function denote the same coordinate.
    if (e instanceof Derivative && e.expr.equals(x.expr) &&
        e.variableOrders.every(([v]) => v instanceof Sym) && x.variableOrders.every(([v]) => v instanceof Sym) &&
        derivative(e, [], true).equals(evaluated)) x = e;
  } else if (!(x instanceof Sym || x instanceof UndefFn || x instanceof ExtensionExpr)) {
    throw new RangeError(`diff: invalid variable ${x.toString()}`);
  }
  if (!(count instanceof Rational) || count.p > BigInt(Number.MAX_SAFE_INTEGER)) {
    if (!e.has(x) && isPositive(count) === true) return S.Zero;
    if (e instanceof Sym) {
      const cases: [Expr, Expr][] = [[e, Eq(count, S.Zero)]];
      if (e.key === x.key) cases.push([S.One, Eq(count, S.One)]);
      return piecewise(...cases, [S.Zero, S.true]);
    }
    if (!(count instanceof Rational) && e instanceof Pow && e.base.equals(x) && !e.exp.has(x) && !count.has(x) &&
        isIntegerQ(count) === true && isNonNegative(count) === true &&
        isIntegerQ(e.exp) === true && isNonNegative(e.exp) === true) {
      if (e.exp.equals(count)) return fn('factorial', [count]);
      const remaining = add(e.exp, mul(-1, count));
      if (isNegative(remaining) === true) return S.Zero;
      if (isNonNegative(remaining) === true) return mul(fn('ff', [e.exp, count]), pow(x, remaining));
    }
    if (e instanceof Mul && (x instanceof Sym || x instanceof UndefFn)) return productDerivative(e.args, x, count);
    return derivative(e, [[x, count]], true);
  }
  const n = Number(count.p);
  if (x instanceof Indexed) {
    for (let i = 0; i < n; i++) e = diffIndexed(e, x);
    return e;
  }
  if (x instanceof ExtensionExpr && !x.isScalar) {
    if (diffHooks.array) return diffHooks.array(e, x, n);
    if (e.has(x)) return derivative(e, [[x, n]]);
  }
  // differentiate with respect to an expression such as f(x): treat it as a symbol
  if (!(x instanceof Sym) && !isIndexedElement(x)) return diffWrtTerm(e, x, n);
  for (let i = 0; i < n && e !== S.Zero; i++) e = d(e, x);
  return e;
}

impl.diff = diff;

/**
 * The derivative of the function application
 * `f` with respect to its argindex-th argument (1-based), at the arguments:
 * fdiff(DiracDelta(x**2 - 1)) = DiracDelta(x**2 - 1, 1). Where the derivative
 * has no closed form it is Derivative(f(x), x), or
 * Subs(Derivative(f(xi), xi), xi, a) for an argument a that is not a symbol.
 *
 * @param f - The applied function.
 * @param argindex - The one-based index of the argument.
 * @returns The partial derivative evaluated at the arguments of the application.
 * @throws TypeError when the expression is not a function application.
 * @throws ArgumentIndexError when the argument index is outside the arguments the function can be differentiated in.
 * @see SymPy `sympy.core.function.Function.fdiff`
 * @example
 * ```ts
 * import { ex, fdiff, sin } from '@symjs/symjs';
 *
 * fdiff(sin(ex`x`), 1); // => cos(x)
 * ```
 */
export function fdiff(f: ExprLike, argindex = 1): Expr {
  const e = sympify(f);
  if (e instanceof Pow && e.base === S.E) {
    if (argindex !== 1) throw new ArgumentIndexError(`fdiff: invalid argument index ${argindex} of ${e.toString()}`);
    return e;
  }
  if (!(e instanceof Fn || e instanceof UndefFn || e instanceof DefinedFunctionCall)) throw new TypeError(`fdiff: ${e.toString()} is not a function application`);
  if (!Number.isInteger(argindex) || argindex < 1 || argindex > e.args.length) throw new ArgumentIndexError(`fdiff: invalid argument index ${argindex} of ${e.toString()}`);
  if (unavailablePartials[e.name]?.includes(argindex)) throw new ArgumentIndexError(`fdiff: invalid argument index ${argindex} of ${e.toString()}`);
  const i = argindex - 1;
  const a = at(e.args, i);
  if (e instanceof Fn && e.name === 'abs') return fn('sign', [a]);
  const xi = new Dummy(`xi_${argindex}`);
  const dg = diff(rebuild(e, e.args.map((b, j) => (j === i ? xi : b))), xi);
  const unevaluated = (x: Expr): boolean => ((x instanceof Derivative || x instanceof SubsNode) && x.has(xi)) || x.args.some(unevaluated);
  if (!unevaluated(dg)) return xreplace(dg, [[xi, a]]);
  if (a instanceof Sym && !e.args.some((v, j) => j !== i && v.has(a))) return derivative(e, [[a, 1]]);
  return new SubsNode([dg, xi, a]);
}
