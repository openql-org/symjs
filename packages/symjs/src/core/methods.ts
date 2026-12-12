// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Structural Expr methods ported from SymPy (coeff, as_independent,
 * as_coeff_add/mul, primitive, as_content_primitive, extract_*, is_polynomial, ...).
 */

import { isIntegerQ, isNegative as isNegativeQ, isPositive, isReal, isZero as isZeroQ } from './assumptions';
import type { ExprLike, FnName } from './nodes';
import { Add, Constant, Derivative, Dummy, Expr, ExtensionExpr, Float, Fn, Integral, Mul, Order, Piecewise, Pow, Rational, Rel, S, Special, Sym, UndefFn, asRational, impl, isAddLike, isMulLike, isNum } from './nodes';
import { gcd, lcm } from './numbers';
import { numAdd, numNeg } from './num';
import { add, asBaseExp, couldExtractMinusSign, mul, pow, splitCoeff, sympify } from './ops';
import { ExprMap } from './exprmap';
import { boundSymbols, freeSymbols, mapBottomUp as mapBottomUpM, rebuild as rebuildM, some, subs as subsM, xreplace as xreplaceM } from './traverse';
import { Eq, piecewise } from './logic';
import { iterArgs, traversalArgs } from './containers';
import { SubsNode } from './subsnode';
import { BasicNode } from './basic';
import { SymFunction } from './undef';
import { Indexed } from './indexed';
import { at, getOrThrow } from './guard';
import { ordered } from './match';
import type { Truth } from './truth';
import { InvariantError } from './errors';

// Higher layers are reached through impl (docs/architecture.md: the core imports no other layer)
const diff = (e: Expr, x: Expr): Expr => impl.diff(e, x, 1);
const applyFn = (name: FnName) => (a: Expr): Expr => {
  if (impl.fn === undefined) throw new InvariantError('function constructors are not registered');
  return impl.fn(name, [a]);
};
const abs = applyFn('abs');
const arg = applyFn('arg');
const im = applyFn('im');
const log = applyFn('log');
const re = applyFn('re');
const expandMul = (e: Expr): Expr => {
  if (impl.expandMul === undefined) throw new InvariantError('expandMul is not registered');
  return impl.expandMul(e);
};
const asRealImagExpand = (e: Expr): [Expr, Expr] => {
  if (impl.asRealImagExpand === undefined) throw new InvariantError('asRealImagExpand is not registered');
  return impl.asRealImagExpand(e);
};

const isOne = (e: Expr) => e instanceof Rational && e.isOne;
const isZeroE = (e: Expr) => e instanceof Rational && e.isZero;
// SymPy Add.make_args / Mul.make_args: the terms of a sum and the factors of a product (MatAdd, MatMul included)
const addArgs = (e: Expr): readonly Expr[] => (isAddLike(e) ? e.args : [e]);
const mulArgs = (e: Expr): readonly Expr[] => (isMulLike(e) ? e.args : [e]);

/** Multiplies a coefficient by the remaining factors, keeping a rational coefficient outside a sum. */
export function keepCoeff(coeffIn: Expr, factorsIn: Expr): Expr {
  let coeff = coeffIn;
  let factors = factorsIn;
  if (!isNum(coeff)) {
    if (isNum(factors)) [coeff, factors] = [factors, coeff];
    else return mul(coeff, factors);
  }
  if (isOne(factors)) return coeff;
  if (isOne(coeff)) return factors;
  if (coeff instanceof Rational && coeff.p === -1n && coeff.q === 1n) return mul(-1, factors);
  if (factors instanceof Add) return new Mul([coeff, factors]);
  if (factors instanceof Mul) {
    const margs = [...factors.args];
    if (isNum(at(margs, 0))) {
      margs[0] = mul(at(margs, 0), coeff);
      if (isOne(margs[0])) margs.shift();
    } else margs.unshift(coeff);
    return margs.length === 1 ? at(margs, 0) : new Mul(margs);
  }
  const m = mul(coeff, factors);
  if (isNum(m) && !isNum(factors)) return new Mul([coeff, factors]);
  return m;
}

/**
 * Lists the commutative factors of the expression. By default, a negative leading coefficient
 * contributes a factor of minus one.
 *
 * @remarks
 * For `(-oo).args_cnc() # -oo is a singleton`, SymPy displays `[[-1, oo], []]`. For `(-2*x*y).args_cnc()`, SymPy displays `[[-1, 2, x, y], []]`.
 * @param e - The input expression.
 * @param split1 - Whether to split a negative coefficient into its magnitude and a factor of minus one.
 * @returns The commutative factors.
 * @see SymPy `sympy.core.expr.Expr.args_cnc`
 * @example
 * ```ts
 * import { argsCnc, ex } from '@symjs/symjs';
 *
 * argsCnc(ex`-oo`); // => [-1, oo]
 * argsCnc(ex`-2*x*y`); // => [-1, 2, x, y]
 * ```
 */
export function argsCnc(e: Expr, split1 = true): Expr[] {
  return argsCncSplit(e, split1)[0];
}

/**
 * Separates commutative and noncommutative factors into two lists, preserving the order of the
 * noncommutative factors.
 *
 * @see SymPy `sympy.core.expr.Expr.args_cnc`
 */
export function argsCncSplit(e: Expr, split1 = true, unique = false): [Expr[], Expr[]] {
  const all = [...mulArgs(e)];
  const nc = all.filter((a) => !a.isCommutative);
  const c = argsCncCommutative(all.filter((a) => a.isCommutative), split1);
  if (unique && new Set(c.map(a => a.key)).size !== c.length) throw new RangeError('repeated commutative arguments');
  return [c, nc];
}

function argsCncCommutative(c: Expr[], split1: boolean): Expr[] {
  const first = c[0];
  if (split1 && first !== undefined) {
    if (isNum(first) && first.isNegative && !(first instanceof Rational && first.p === -1n && first.q === 1n)) {
      c.splice(0, 1, S.NegOne, mul(-1, first));
    } else if (first instanceof Special && first.name === '-oo') {
      c.splice(0, 1, S.NegOne, S.Infinity);
    }
  }
  return c;
}

/**
 * Finds the coefficient of a given power in the expression.
 *
 * @param eIn - The input expression.
 * @param xIn - The factor whose power to collect.
 * @param n - The exponent whose coefficient to extract.
 * @param right - Whether to extract the coefficient on the right in a noncommutative product.
 * @param first - Whether to try extracting a common factor on the initial call.
 * @returns The coefficient of a given power in the expression.
 * @see SymPy `sympy.core.expr.Expr.coeff`
 * @example
 * ```ts
 * import { coeff, ex } from '@symjs/symjs';
 *
 * coeff(ex`x + 2*y`, 1); // => x
 * coeff(ex`-x + 2*y`, -1); // => x
 * ```
 */
export function coeff(eIn: ExprLike, xIn: ExprLike, n = 1, right = false, first = true): Expr {
  const e = sympify(eIn);
  let x = sympify(xIn);
  if (isZeroE(x)) return S.Zero;
  if (x.key === e.key) return n === 1 ? S.One : S.Zero;
  if (isOne(x)) {
    const co = addArgs(e).filter((a) => isOne(splitCoeff(a)[0]));
    return co.length ? add(...co) : S.Zero;
  }
  if (n === 0) {
    if (x instanceof Add && e instanceof Add) {
      const c = coeff(e, x, 1, right);
      if (isZeroE(c)) return S.Zero;
      return add(e, mul(-1, add(...addArgs(c).map((a) => (right ? mul(x, a) : mul(a, x))))));
    }
    return asIndependent(e, [x], { asAdd: true })[0];
  }
  x = pow(x, n);
  const selfC = e.isCommutative;
  const xC = x.isCommutative;
  if (selfC && !xC) return S.Zero;
  const same = (a: readonly Expr[], b: readonly Expr[]) => a.length === b.length && a.every((t, i) => t.key === at(b, i).key);
  if (first && e instanceof Add && !selfC && !xC) {
    // the part that depends on x exactly
    const xargs = [...mulArgs(x)];
    const d = add(...addArgs(e).filter((i) => xargs.every((xi) => [...mulArgs(i)].some((m) => m.key === xi.key))));
    const rv = coeff(d, x, 1, right, false);
    if (!(rv instanceof Add) || !right) return rv;
    const parts = rv.args.map((i) => argsCncSplit(i));
    const c0 = at(parts, 0)[0];
    if (parts.some(([c]) => !same(c, c0))) return rv;
    return add(...parts.map(([, nc]) => mul(...nc)));
  }
  const oneC = selfC || xC;
  const [xcList, nx] = argsCncSplit(x);
  const xargs = new Map(xcList.map((a) => [a.key, a]));
  const co2: Expr[] = [];
  const co: [Expr[], Expr[]][] = [];
  for (const a of addArgs(e)) {
    const [mc, nc] = argsCncSplit(a);
    const margs = new Map(mc.map((m) => [m.key, m]));
    if (xargs.size > margs.size) continue;
    const resid = [...margs.values()].filter((m) => !xargs.has(m.key));
    if (resid.length + xargs.size === margs.size) {
      if (oneC) co2.push(mul(...resid, ...nc));
      else co.push([resid, nc]);
    }
  }
  if (oneC) return co2.length ? add(...co2) : S.Zero;
  // both non-commutative: compare the non-commutative parts
  if (!co.length) return S.Zero;
  const find = (l: readonly Expr[], sub: readonly Expr[], fromLeft: boolean): number | undefined => {
    // sub is the noncommutative part of x, which is not empty here
    if (sub.length > l.length) return undefined;
    const k = sub.length;
    const L = fromLeft ? l : [...l].reverse();
    const T = fromLeft ? sub : [...sub].reverse();
    for (let i = 0; i <= L.length - k; i++) {
      if (T.every((t, j) => at(L, i + j).key === t.key)) return fromLeft ? i : L.length - (i + k);
    }
    return undefined;
  };
  const incommon = (l1: readonly Expr[], l2: readonly Expr[]): Expr[] => {
    if (!l1.length || !l2.length) return [];
    const m = Math.min(l1.length, l2.length);
    for (let i = 0; i < m; i++) if (at(l1, i).key !== at(l2, i).key) return l1.slice(0, i);
    return [...l1];
  };
  const fromLeft = !right;
  if (co.every(([, nc]) => same(nc, at(co, 0)[1]))) {
    const ii = find(at(co, 0)[1], nx, fromLeft);
    if (ii !== undefined) {
      if (!right) return mul(add(...co.map(([r]) => mul(...r))), mul(...at(co, 0)[1].slice(0, ii)));
      return mul(...at(co, 0)[1].slice(ii + nx.length));
    }
  }
  const beg = co.map(([, nc]) => nc).reduce((a, b) => incommon(a, b));
  if (beg.length) {
    const ii = find(beg, nx, fromLeft);
    if (ii !== undefined) {
      if (!right) {
        let gcdc = at(co, 0)[0];
        for (let i = 1; i < co.length && gcdc.length; i++) gcdc = gcdc.filter((g) => at(co, i)[0].some((h) => h.key === g.key));
        return mul(...gcdc, ...beg.slice(0, ii));
      }
      const m = ii + nx.length;
      return add(...co.map(([r, nc]) => mul(...r, ...nc.slice(m))));
    }
  }
  const end = co.map(([, nc]) => [...nc].reverse()).reduce((a, b) => incommon(a, b)).reverse();
  if (end.length) {
    const ii = find(end, nx, fromLeft);
    if (ii !== undefined) {
      if (!right) return add(...co.map(([r, nc]) => mul(...r, ...nc.slice(0, -end.length + ii))));
      return mul(...end.slice(ii + nx.length));
    }
  }
  // a single match
  let hit: [number, Expr[], Expr[]] | undefined;
  for (const [r, nc] of co) {
    const ii = find(nc, nx, fromLeft);
    if (ii !== undefined) {
      if (hit) return S.Zero;
      hit = [ii, r, nc];
    }
  }
  if (hit) {
    const [ii, r, nc] = hit;
    return right ? mul(...nc.slice(ii + nx.length)) : mul(...r, ...nc.slice(0, ii));
  }
  return S.Zero;
}

/**
 * [independent, dependent].
 *
 * @param eIn - The input expression.
 * @param dependencies - The expressions that the independent part must be free of (each one or a list),
 *   optionally followed by options: `asAdd` requests additive separation when true and multiplicative
 *   separation when false.
 * @returns The independent part followed by the dependent part.
 * @remarks SymPy returns the tuple `(2*y, x)` for the example below.
 * @see SymPy `sympy.core.expr.Expr.as_independent`
 * @example
 * ```ts
 * import { asIndependent, ex } from '@symjs/symjs';
 *
 * asIndependent(ex`2*x*y`, [ex`x`]); // => [2*y, x]
 * ```
 */
export function asIndependent(eIn: ExprLike, ...dependencies: (Expr | readonly Expr[] | { asAdd?: boolean })[]): [Expr, Expr] {
  const deps: Expr[] = [];
  let opts: { asAdd?: boolean } = {};
  const isList = (value: Expr | readonly Expr[] | { asAdd?: boolean }): value is readonly Expr[] => Array.isArray(value);
  for (const dependency of dependencies) {
    if (dependency instanceof Expr) deps.push(dependency);
    else if (isList(dependency)) deps.push(...dependency);
    else opts = dependency;
  }
  const e = sympify(eIn);
  if (isZeroE(e)) return [e, e];
  // SymPy isinstance(self, Add); a MatAdd or MatMul is then not split (SymPy compares func with Add and Mul)
  const wantAdd = opts.asAdd ?? isAddLike(e);
  const syms = deps.filter((d): d is Sym => d instanceof Sym);
  const other = deps.filter((d) => !(d instanceof Sym));
  const has = (x: Expr): boolean => {
    if (other.some((o) => x.has(o))) return true;
    if (syms.length === 0) return false;
    const fs = freeSymbols(x);
    return syms.some((s) => [...fs].some((f) => f.key === s.key));
  };
  const isWant = wantAdd ? e instanceof Add : e instanceof Mul;
  if (!isWant) {
    const identity = wantAdd ? S.Zero : S.One;
    return has(e) ? [identity, e] : [e, identity];
  }
  const args = e.args;
  if (e instanceof Mul && !e.isCommutative) {
    // non-commutative factors: everything from the first dependent one on is dependent
    const [c, nc] = argsCncSplit(e, false);
    const depend = c.filter(has);
    const indep = c.filter((a) => !has(a));
    const i = nc.findIndex(has);
    if (i >= 0) depend.push(...nc.slice(i));
    indep.push(...nc.slice(0, i >= 0 ? i : nc.length));
    return [mul(...indep), mul(...depend)];
  }
  const depend = args.filter(has);
  const indep = args.filter((a) => !has(a));
  if (e instanceof Add) return [add(...indep), depend.length === 0 ? S.Zero : depend.length === 1 ? at(depend, 0) : new Add(depend)];
  return [mul(...indep), depend.length === 0 ? S.One : depend.length === 1 ? at(depend, 0) : new Mul(depend)];
}

/**
 * Splits a sum into an independent coefficient and its remaining terms.
 *
 * @remarks
 * For `(S(3)).as_coeff_add()`, SymPy displays `(3, ())`. For `(3 + x).as_coeff_add()`, SymPy displays `(3, (x,))`.
 * @param eIn - The input expression.
 * @param deps - The expressions that the independent part must be free of.
 * @returns The additive coefficient and the remaining terms.
 * @see SymPy `sympy.core.expr.Expr.as_coeff_add`
 * @example
 * ```ts
 * import { asCoeffAdd, ex } from '@symjs/symjs';
 *
 * asCoeffAdd(3); // => [3, []]
 * asCoeffAdd(ex`x + 3`); // => [3, [x]]
 * ```
 */
export function asCoeffAdd(eIn: ExprLike, deps: readonly Expr[] = []): [Expr, Expr[]] {
  const e = sympify(eIn);
  if (deps.length) {
    if (!isAddLike(e)) return deps.some((d) => e.has(d)) ? [S.Zero, [e]] : [e, []];
    const dep = e.args.filter((a) => deps.some((d) => a.has(d)));
    const ind = e.args.filter((a) => !deps.some((d) => a.has(d)));
    return [add(...ind), dep];
  }
  if (e instanceof Rational) return [e, []];
  if (isAddLike(e) && at(e.args, 0) instanceof Rational) return [at(e.args, 0), [...e.args.slice(1)]];
  return [S.Zero, [...addArgs(e)]];
}

/**
 * Splits a product into an independent coefficient and its remaining factors.
 *
 * @remarks
 * For `(S(3)).as_coeff_mul()`, SymPy displays `(3, ())`. For `(3*x*y).as_coeff_mul()`, SymPy displays `(3, (x, y))`.
 * @param eIn - The input expression.
 * @param deps - The expressions that the independent part must be free of.
 * @param rational - Whether to extract only rational coefficients.
 * @returns The multiplicative coefficient and the remaining factors.
 * @see SymPy `sympy.core.expr.Expr.as_coeff_mul`
 * @example
 * ```ts
 * import { asCoeffMul, ex } from '@symjs/symjs';
 *
 * asCoeffMul(3); // => [3, []]
 * asCoeffMul(ex`3*x*y`); // => [3, [x, y]]
 * ```
 */
export function asCoeffMul(eIn: ExprLike, deps: readonly Expr[] = [], rational = true): [Expr, Expr[]] {
  const e = sympify(eIn);
  if (deps.length) {
    if (!isMulLike(e)) return deps.some((d) => e.has(d)) ? [S.One, [e]] : [e, []];
    const dep = e.args.filter((a) => deps.some((d) => a.has(d)));
    const ind = e.args.filter((a) => !deps.some((d) => a.has(d)));
    return [mul(...ind), dep];
  }
  if (!rational) {
    if (e instanceof Float || e instanceof Special) return [e, []];
    if (isMulLike(e) && isNum(at(e.args, 0))) return [at(e.args, 0), [...e.args.slice(1)]];
  }
  if (e instanceof Rational) return [e, []];
  if (isMulLike(e) && at(e.args, 0) instanceof Rational) return [at(e.args, 0), [...e.args.slice(1)].sort((a, b) => Number(b instanceof Special) - Number(a instanceof Special))];
  const args = [...mulArgs(e)];
  const first = at(args, 0);
  if ((first instanceof Float && first.isNegative) || (first instanceof Special && first.name === '-oo')) return [S.NegOne, [mul(-1, first), ...args.slice(1)]];
  return [S.One, args];
}

/**
 * [content, primitive] with rational content.
 *
 * @remarks
 * For `(3*(x + 1)**2).primitive()`, SymPy displays `(3, (x + 1)**2)`. For `(2*x + 4*y).primitive()`, SymPy displays `(2, x + 2*y)`.
 * @param eIn - The input expression.
 * @returns The content and the remaining primitive expression.
 * @see SymPy `sympy.core.expr.Expr.primitive`
 * @example
 * ```ts
 * import { ex, primitive } from '@symjs/symjs';
 *
 * primitive(ex`3*(x + 1)**2`); // => [3, (x + 1)**2]
 * primitive(ex`2*x + 4*y`); // => [2, x + 2*y]
 * ```
 */
export function primitive(eIn: ExprLike): [Rational, Expr] {
  const e = sympify(eIn);
  if (e instanceof Add) {
    const terms = e.args.map((a) => {
      const [c, m] = splitCoeff(a);
      return c instanceof Rational ? { p: c.p, q: c.q, m } : { p: 1n, q: 1n, m: a };
    });
    let ngcd = 0n;
    let dlcm = 1n;
    for (const t of terms) {
      ngcd = gcd(ngcd, t.p);
      dlcm = lcm(dlcm, t.q);
    }
    if (ngcd === 1n && dlcm === 1n) return [S.One, e];
    const newTerms = terms.map((t) => keepCoeff(Rational.of((t.p / ngcd) * (dlcm / t.q)), t.m));
    return [Rational.of(ngcd, dlcm), add(...newTerms)];
  }
  if (isZeroE(e)) return [S.One, S.Zero];
  let [c, r] = splitCoeff(e);
  if (!(c instanceof Rational)) return [S.One, e];
  if (c.isNegative) {
    c = Rational.of(-c.p, c.q);
    r = mul(-1, r);
  }
  return [c, r];
}

/**
 * Extracts positive rational content recursively from an expression.
 *
 * @remarks
 * For `(x/2 + y).as_content_primitive()`, SymPy displays `(1/2, x + 2*y)`. For `((2 + 6*x)**2).as_content_primitive()`, SymPy displays `(4, (3*x + 1)**2)`.
 * @param eIn - The input expression.
 * @param opts - `clear` permits clearing rational denominators and `radical` extracts common radical factors.
 * @returns The content and the remaining primitive expression.
 * @see SymPy `sympy.core.expr.Expr.as_content_primitive`
 * @example
 * ```ts
 * import { asContentPrimitive, ex } from '@symjs/symjs';
 *
 * asContentPrimitive(ex`x/2 + y`); // => [1/2, x + 2*y]
 * asContentPrimitive(ex`(6*x + 2)**2`); // => [4, (3*x + 1)**2]
 * ```
 */
export function asContentPrimitive(eIn: ExprLike, opts: { clear?: boolean; radical?: boolean } = {}): [Rational, Expr] {
  const e = sympify(eIn);
  const clear = opts.clear ?? true;
  if (e instanceof Rational) {
    if (e.isZero) return [S.One, e];
    return e.isPositive ? [e, S.One] : [Rational.of(-e.p, e.q), S.NegOne];
  }
  if (e instanceof Add) {
    const inner = add(...e.args.map((a) => keepCoeff(...asContentPrimitive(a, opts))));
    let [con, prim] = primitive(inner);
    if (!clear && !con.isInteger && prim instanceof Add) {
      const d = Rational.of(con.q);
      const p2 = mul(prim, pow(d, -1));
      if (addArgs(p2).some((a) => { const c = splitCoeff(a)[0]; return c instanceof Rational && c.isInteger; })) {
        prim = p2;
        con = Rational.of(con.p);
      }
    }
    if (opts.radical && prim instanceof Add) prim = extractCommonRadical(prim);
    return [con, prim];
  }
  if (isMulLike(e)) {
    let coef: Rational = S.One;
    const args: Expr[] = [];
    for (const a of e.args) {
      const [c, p] = asContentPrimitive(a, opts);
      coef = asRational(mul(coef, c));
      if (!isOne(p)) args.push(p);
    }
    return [coef, mul(...args)];
  }
  if (e instanceof Pow) {
    const [b0, x0] = e.args;
    const b = keepCoeff(...asContentPrimitive(b0, opts));
    const [ce, pe] = asContentPrimitive(x0, opts);
    if (b instanceof Rational && !b.isZero) {
      // b**(ce*(h + t)) = b**iceh * b**(ce*t + r/ceh.q) with ce*h = iceh + r/ceh.q
      const [h, t] = splitAddRational(pe);
      const ceh = asRational(mul(ce, h));
      const direct = pow(b, ceh);
      let c: Rational;
      let r: Expr = S.Zero;
      if (direct instanceof Rational) c = direct;
      else {
        const iceh = ceh.p / ceh.q - (ceh.p % ceh.q !== 0n && ceh.p < 0n ? 1n : 0n);
        r = Rational.of(ceh.p - iceh * ceh.q);
        // an integer power of a nonzero rational
        c = asRational(pow(b, Rational.of(iceh)));
      }
      return [c, pow(b, keepCoeff(ce, add(t, mul(r, pow(ce, -1), Rational.of(1n, ceh.q)))))];
    }
    const ex = keepCoeff(ce, pe);
    if (ex instanceof Rational && b instanceof Mul) {
      const [h, t] = asContentPrimitive(b, opts);
      const cm = pow(h, ex);
      const [c, m] = splitCoeff(cm);
      if (c instanceof Rational && (isOne(m) || (m instanceof Pow && m.exp.key === ex.key))) {
        const mb = m instanceof Pow ? m.base : m;
        return [c, pow(keepCoeff(mb, t), ex)];
      }
    }
    return [S.One, pow(b, ex)];
  }
  return [S.One, e];
}

function splitAddRational(e: Expr): [Rational, Expr] {
  if (e instanceof Rational) return [e, S.Zero];
  if (e instanceof Add && e.args[0] instanceof Rational) return [e.args[0], add(...e.args.slice(1))];
  return [S.Zero, e];
}

/**
 * Extracts `cIn` as a factor of `eIn` when possible. For example, extracting 2 from `6*x` gives
 * `3*x`, while extracting 4 would introduce a fractional coefficient and fails.
 *
 * @see SymPy `sympy.core.expr.Expr.extract_multiplicatively`
 */
export function extractMultiplicatively(eIn: ExprLike, cIn: ExprLike): Expr | undefined {
  const e = sympify(eIn);
  let c = sympify(cIn);
  if (e instanceof Special && e.name === 'nan') return undefined;
  if (isOne(c)) return e;
  if (c.key === e.key) return S.One;
  if (c instanceof Add) {
    const [cc, pc] = primitive(c);
    if (!cc.isOne) c = new Mul([cc, pc]);
  }
  if (c instanceof Mul) {
    const a = at(c.args, 0);
    const rest = c.args.slice(1);
    const b = rest.length === 1 ? at(rest, 0) : new Mul(rest);
    const x = extractMultiplicatively(e, a);
    return x === undefined ? undefined : extractMultiplicatively(x, b);
  }
  const quotient = mul(e, pow(c, -1));
  if (isNum(e)) {
    if (e instanceof Rational) {
      if (!(quotient instanceof Rational)) return undefined;
      if (e.isInteger && !quotient.isInteger) return undefined;
      if (e.isPositive && quotient.isNegative) return undefined;
      return quotient;
    }
    if (!(quotient instanceof Float)) return undefined;
    if (e.isPositive && quotient.isNegative) return undefined;
    return quotient;
  }
  if (e instanceof Special) {
    if (e.name === 'oo') return isPositive(c) === true ? S.Infinity : undefined;
    // (zoo is not a Number in SymPy, so its quotient is not extracted)
    if (e.name === '-oo') return isNegativeQ(c) === true ? S.Infinity : isPositive(c) === true ? S.NegativeInfinity : undefined;
    return undefined;
  }
  if (e instanceof Sym || e instanceof Constant) {
    if (quotient instanceof Mul && quotient.args.length === 2) {
      const [q0, q1] = quotient.args;
      if (q0 instanceof Rational && q0.isInteger && q0.isPositive && q1?.key === e.key) return quotient;
    }
    // (SymPy also accepts an Integer quotient for a Number c, which cannot happen: c is neither e nor a product)
    return undefined;
  }
  if (e instanceof Add) {
    const [cs, ps] = primitive(e);
    if (isNum(c) && !(c instanceof Rational && c.p === -1n && c.q === 1n)) {
      if (!cs.isOne) {
        let xc: Expr | undefined;
        if (c.isNegative) {
          xc = extractMultiplicatively(cs, mul(-1, c));
          if (xc !== undefined) xc = mul(-1, xc);
        } else xc = extractMultiplicatively(cs, c);
        if (xc !== undefined) return mul(xc, ps);
      }
      return undefined;
    }
    if (c.key === ps.key) return cs;
    const newargs: Expr[] = [];
    for (const arg of addArgs(ps)) {
      const n = extractMultiplicatively(arg, c);
      if (n === undefined) return undefined;
      newargs.push(n);
    }
    if (!cs.isOne) return new Add(newargs.map((t) => mul(cs, t)));
    return add(...newargs);
  }
  if (isMulLike(e)) {
    const args = [...e.args];
    for (let i = 0; i < args.length; i++) {
      const n = extractMultiplicatively(at(args, i), c);
      if (n !== undefined) {
        args[i] = n;
        return mul(...args);
      }
    }
    return undefined;
  }
  if (e instanceof Pow) {
    const [sb, se] = e.args;
    const [cb, ce] = c instanceof Pow ? c.args : [c, S.One];
    if (cb.key === sb.key) {
      const ne = extractAdditively(se, ce);
      if (ne !== undefined) return pow(sb, ne);
    } else if (c.key === sb.key) {
      const ne = extractAdditively(se, S.One);
      if (ne !== undefined) return pow(sb, ne);
    }
  }
  return undefined;
}


/**
 * Subtracts `cIn` from `eIn` when the matching numeric coefficients move toward zero without
 * changing sign.
 *
 * @see SymPy `sympy.core.expr.Expr.extract_additively`
 */
export function extractAdditively(eIn: ExprLike, cIn: ExprLike): Expr | undefined {
  const e = sympify(eIn);
  const c = sympify(cIn);
  if (e instanceof Special && e.name === 'nan') return undefined;
  if (isZeroQ(c) === true) return e;
  if (c.key === e.key) return S.Zero;
  if (isZeroE(e)) return undefined;
  if (isNum(e)) {
    if (!isNum(c)) return undefined;
    const d = numAdd(e, numNeg(c));
    // SymPy: co > 0 and diff >= 0 and diff < co, or co < 0 and diff <= 0 and diff > co (diff - co = -c)
    const co = e;
    if ((co.isPositive && !d.isNegative && c.isPositive) || (co.isNegative && !d.isPositive && c.isNegative)) return d;
    return undefined;
  }
  if (isNum(c)) {
    const [co, t] = splitAddRational(e);
    const xa = extractAdditively(co, c);
    return xa === undefined ? undefined : add(xa, t);
  }
  if (c instanceof Add && isNum(at(c.args, 0))) {
    const co = coeff(e, c);
    // (the scalar is tested before it multiplies c: 0 times a matrix is a zero matrix, not 0)
    const times = extractAdditively(co, 1) ?? S.Zero;
    const xa0 = mul(times, c);
    if (!isZeroE(times)) {
      // e - c = (co - 1)*c + diff (SymPy adds diff.extract_additively(c) or diff, which takes c off twice
      // when diff contains it: ((y + 2)*(x + 1) + x + 1 + z).extract_additively(x + 1) = z + (x + 1)*(y + 1))
      return add(xa0, add(e, mul(-1, co, c)));
    }
    const [h, t] = splitAddRational(c);
    const [sh, st] = splitAddRational(e);
    const xa = extractAdditively(sh, h);
    if (xa === undefined) return undefined;
    const xa2 = extractAdditively(st, t);
    if (xa2 === undefined) return undefined;
    return add(xa, xa2);
  }
  // corem: e = co*c + diff
  const coTerms: Expr[] = [];
  const diffTerms: Expr[] = [];
  for (const term of addArgs(e)) {
    const ci = coeff(term, c);
    if (isZeroE(ci)) diffTerms.push(term);
    else coTerms.push(ci);
  }
  const co = add(...coTerms);
  const diff_ = add(...diffTerms);
  const times = extractAdditively(co, 1) ?? S.Zero;
  const xa0 = mul(times, c);
  // e - c = (co - 1)*c + diff, as above
  if (!isZeroE(times)) {
    const remainder = extractAdditively(diff_, c);
    return add(xa0, remainder === undefined || isZeroE(remainder) ? diff_ : remainder);
  }
  let self = e;
  const coeffs: Expr[] = [];
  for (const a of addArgs(c)) {
    const [ac, aRest] = splitCoeff(a);
    const co2 = coeff(self, aRest);
    if (isZeroE(co2)) return undefined;
    const [coc, cot] = splitAddRational(co2);
    const xa = extractAdditively(coc, ac);
    if (xa === undefined) return undefined;
    self = add(self, mul(-1, co2, aRest));
    coeffs.push(mul(add(cot, xa), aRest));
  }
  coeffs.push(self);
  return add(...coeffs);
}

/**
 * Finds the nonzero coefficient independent of `x` when the whole expression can be written as that
 * coefficient times `x`.
 *
 * @see SymPy `sympy.core.expr.Expr.as_coefficient`
 */
export function asCoefficient(e: ExprLike, x: ExprLike): Expr | undefined {
  const r = extractMultiplicatively(e, x);
  if (r !== undefined && !isZeroE(r) && !r.has(sympify(x))) return r;
  return undefined;
}

function symsOrAll(e: Expr, syms: readonly Expr[]): Expr[] {
  return syms.length ? [...syms] : [...freeSymbols(e)];
}

/**
 * Tests whether an expression is polynomial in the specified generators.
 *
 * @param eIn - The input expression.
 * @param generators - The generators to consider.
 * @returns True if an expression is polynomial in the specified generators, otherwise false.
 * @see SymPy `sympy.core.expr.Expr.is_polynomial`
 * @example
 * ```ts
 * import { ex, isPolynomial } from '@symjs/symjs';
 *
 * isPolynomial(ex`(x**2 + 1)**4`); // => True
 * ```
 */
export function isPolynomial(eIn: ExprLike, ...generators: (Expr | readonly Expr[])[]): boolean {
  const syms = generators.flatMap(generator => generator instanceof Expr ? [generator] : [...generator]);
  const e = sympify(eIn);
  const s = symsOrAll(e, syms);
  if (s.length === 0) return true;
  const inSyms = (x: Expr) => s.some((y) => y.key === x.key);
  const hasAny = (x: Expr) => s.some((y) => x.has(y));
  const go = (x: Expr): boolean => {
    if (inSyms(x)) return true;
    if (!hasAny(x)) return true;
    if (isAddLike(x) || isMulLike(x)) return x.args.every(go);
    if (x instanceof Pow) {
      if (hasAny(x.exp)) return false;
      return go(x.base) && x.exp instanceof Rational && x.exp.isInteger && !x.exp.isNegative;
    }
    return false;
  };
  return go(e);
}

/**
 * Tests whether an expression is a quotient of polynomials in the generators.
 *
 * @param eIn - The input expression.
 * @param generators - The generators to consider.
 * @returns True if an expression is a quotient of polynomials in the generators, otherwise false.
 * @see SymPy `sympy.core.expr.Expr.is_rational_function`
 * @example
 * ```ts
 * import { ex, isRationalFunction } from '@symjs/symjs';
 *
 * isRationalFunction(ex`x/y`); // => True
 * isRationalFunction(ex`x**2`); // => True
 * ```
 */
export function isRationalFunction(eIn: ExprLike, ...generators: (Expr | readonly Expr[])[]): boolean {
  const syms = generators.flatMap(generator => generator instanceof Expr ? [generator] : [...generator]);
  const e = sympify(eIn);
  // A symbol's metadata, such as a random variable's support, is not part of the rational function.
  const nonfinite = (x: Expr): boolean => x instanceof Special || (!(x instanceof Sym) && x.args.some(nonfinite));
  if (nonfinite(e)) return false;
  const s = symsOrAll(e, syms);
  if (s.length === 0) return true;
  const inSyms = (x: Expr) => s.some((y) => y.key === x.key);
  const hasAny = (x: Expr) => s.some((y) => x.has(y));
  const go = (x: Expr): boolean => {
    if (inSyms(x) || !hasAny(x)) return true;
    if (isAddLike(x) || isMulLike(x)) return x.args.every(go);
    if (x instanceof Pow) {
      if (hasAny(x.exp)) return false;
      return go(x.base) && x.exp instanceof Rational && x.exp.isInteger;
    }
    return false;
  };
  return go(e);
}

const knownZeroExpression = (e: Expr): boolean => isZeroQ(e) === true
  || e instanceof Add && e.args.every(knownZeroExpression)
  || e instanceof Mul && e.args.every((factor) => factor instanceof Rational || factor instanceof Sym && factor.assumptions0.get('finite') === true) && e.args.some(knownZeroExpression);

/**
 * Tests constancy with respect to the specified variables.
 *
 * @param eIn - The input expression.
 * @param wrt - The variable or variables with respect to which to perform the operation.
 * @returns True if constancy can be established.
 * @see SymPy `sympy.core.expr.Expr.is_constant`
 * @example
 * ```ts
 * import { ex, isConstant } from '@symjs/symjs';
 *
 * isConstant(2); // => True
 * isConstant(ex`x`); // => False
 * ```
 */
export function isConstant(eIn: ExprLike, wrt: readonly Sym[] = []): boolean {
  const e = sympify(eIn);
  const free = [...freeSymbols(e)];
  const vars = wrt.length ? free.filter((f) => wrt.some((w) => w.key === f.key)) : free;
  if (vars.length === 0 || knownZeroExpression(e)) return true;
  if (e instanceof Sym) return false;
  for (const v of vars) {
    let d: Expr;
    try {
      // simplify is late-bound so that the core does not depend on the simplification modules
      d = diff(e, v);
      try {
        d = impl.simplify(d);
      } catch {
        // simplification not loaded: decide on the derivative as it is
      }
    } catch {
      return false;
    }
    if (!isZeroE(d)) return false;
  }
  return true;
}

/**
 * Tests whether an expression is constant with respect to the specified variables, or all its free
 * symbols by default. A possible zero denominator can leave a derivative-based test inconclusive.
 *
 * @param eIn - The input expression.
 * @param wrt - The variable or variables with respect to which to perform the operation.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 * @see SymPy `sympy.core.expr.Expr.is_constant`
 * @example
 * ```ts
 * import { ex, isConstantTruth } from '@symjs/symjs';
 *
 * isConstantTruth(2); // => True
 * isConstantTruth(ex`x`); // => False
 * ```
 */
export function isConstantTruth(eIn: ExprLike, wrt: readonly Sym[] = []): Truth {
  const e = sympify(eIn);
  const free = freeSymbols(e);
  if (!free.size || wrt.length > 0 && !wrt.some((x) => [...free].some((v) => v.key === x.key))) return true;
  if (!isConstant(e, wrt)) return false;
  if (knownZeroExpression(e)) return true;
  let result: Truth = true;
  some(e, (term) => {
    if (term instanceof Pow && term.exp instanceof Rational && term.exp.isNegative) {
      const zero = isZeroQ(term.base);
      if (zero === true) {
        result = false;
        return true;
      }
      if (zero === undefined) result = 'unknown';
    }
    return false;
  });
  return result;
}


/**
 * Separates the real and imaginary parts of an expression.
 *
 * @remarks
 * For `(z + w*I).as_real_imag()`, SymPy displays `(re(z) - im(w), re(w) + im(z))`. For `exp(1).as_real_imag()`, SymPy displays `(E, 0)`.
 * @param eIn - The input expression.
 * @returns The real and imaginary components, in that order.
 * @see SymPy `sympy.core.expr.Expr.as_real_imag`
 * @example
 * ```ts
 * import { asRealImag, ex } from '@symjs/symjs';
 *
 * asRealImag(ex`I*w + z`); // => [re(z) - im(w), re(w) + im(z)]
 * asRealImag(ex`E`); // => [E, 0]
 * ```
 */
export function asRealImag(eIn: ExprLike): [Expr, Expr] {
  const e0 = sympify(eIn);
  if (e0 instanceof Special && e0.name === 'nan') return [S.NaN, S.NaN];
  const own = e0 instanceof ExtensionExpr ? e0.asRealImagSelf() : undefined;
  if (own) return own;
  if (e0 instanceof Fn && e0.name === 'log') {
    const a = at(e0.args, 0);
    return [log(abs(a)), arg(a)];
  }
  if ((e0 instanceof Pow && e0.base instanceof Constant && e0.base.name === 'E') || e0 instanceof Fn) {
    return asRealImagExpand(e0);
  }
  if (e0 instanceof Mul && e0.isCommutative && e0.args.some((a) => a instanceof Sym && a.assumptions.imaginary)) {
    let real: Expr = S.One;
    let imag: Expr = S.Zero;
    for (const factor of e0.args) {
      const a = re(factor);
      const b = im(factor);
      [real, imag] = [add(mul(real, a), mul(-1, imag, b)), add(mul(real, b), mul(imag, a))];
    }
    return [real, imag];
  }
  // SymPy Pow.as_real_imag splits a rational power without expanding it first
  if (e0 instanceof Pow && e0.exp instanceof Rational) return impl.powRealImag?.(e0) ?? [re(e0), im(e0)];
  const e = expandMul(e0);
  return [re(e), im(e)];
}

/**
 * Separates an expression into a numerator and a denominator.
 *
 * @param eIn - The input expression.
 * @returns The numerator and denominator, in that order.
 * @see SymPy `sympy.core.expr.Expr.as_numer_denom`
 */
export function asNumerDenom(eIn: ExprLike): [Expr, Expr] {
  const e = sympify(eIn);
  // SymPy Mul.as_numer_denom of a MatMul: the products of the numerators and of the denominators
  if (!e.isCommutative && !isMulLike(e)) return [e, S.One];
  if (e instanceof Rational) return [Rational.of(e.p), Rational.of(e.q)];
  if (isMulLike(e)) {
    const ns: Expr[] = [];
    const ds: Expr[] = [];
    for (const f of e.args) {
      const [ni, di] = asNumerDenom(f);
      ns.push(ni);
      ds.push(di);
    }
    return [mul(...ns), mul(...ds)];
  }
  if (e instanceof Pow) {
    let ex = e.exp;
    const base = e.base;
    if (base instanceof Constant && base.name === 'E') {
      // SymPy ExpBase.as_numer_denom: a negative exponent goes to the denominator, as does one that
      // could extract a minus sign unless -ex is known negative (exp(-x - 1) = 1/exp(x + 1))
      const neg = isNegativeQ(ex) === true || (isNegativeQ(mul(-1, ex)) !== true && couldExtractMinusSign(ex));
      return neg ? [S.One, pow(base, mul(-1, ex))] : [e, S.One];
    }
    let [n, d] = asNumerDenom(base);
    let negExp = isNegativeQ(ex) === true;
    if (ex instanceof Mul && !negExp && isPositive(ex) !== true) negExp = couldExtractMinusSign(ex);
    const intExp = isIntegerQ(ex) === true;
    if (!(isReal(d) === true || intExp)) {
      n = base;
      d = S.One;
    }
    const dnonpos = (d instanceof Sym && d.assumptions.nonpositive === true) || isNegativeQ(d) === true || isZeroQ(d) === true ? true : isPositive(d) === true ? false : undefined;
    if (dnonpos === true) {
      n = mul(-1, n);
      d = mul(-1, d);
    } else if (dnonpos === undefined && !intExp) {
      n = base;
      d = S.One;
    }
    if (negExp) {
      [n, d] = [d, n];
      ex = mul(-1, ex);
    }
    return [pow(n, ex), pow(d, ex)];
  }
  if (e instanceof Add) {
    // the primitive part of a sum is a sum (numbers distribute over it)
    const [content, expr] = primitive(e);
    const ncon = Rational.of(content.p);
    const dcon = Rational.of(content.q);
    const nd = new Map<string, [Expr, Expr[]]>();
    for (const f of addArgs(expr)) {
      const [ni, di] = asNumerDenom(f);
      const cur = nd.get(di.key);
      if (cur) cur[1].push(ni);
      else nd.set(di.key, [di, [ni]]);
    }
    const groups = [...nd.values()];
    if (groups.length === 1) {
      const [d, ns] = at(groups, 0);
      return [add(...ns.map((ni) => keepCoeff(ncon, ni))), keepCoeff(dcon, d)];
    }
    const denoms = groups.map(([d]) => d);
    const numers = groups.map(([, ns]) => (ns.length === 1 ? at(ns, 0) : add(...ns)));
    const n = add(...numers.map((ni, i) => mul(...denoms.slice(0, i), ni, ...denoms.slice(i + 1))));
    return [keepCoeff(ncon, n), keepCoeff(dcon, mul(...denoms))];
  }
  return [e, S.One];
}

/** A constructor, representative atom, or a predicate selecting atomic leaves. */
export type AtomFilter = Expr | ((a: Expr) => unknown) | { readonly prototype: Expr } | typeof SymFunction | undefined;

/**
 * Atoms of the expression, optionally filtered by a predicate.
 *
 * @remarks
 * For `(1 + x + 2*sin(y + I*pi)).atoms()`, SymPy displays `{1, 2, pi, y, x, I}`.
 *
 * A filter is a class or an instance standing for its SymPy class: `0`, `1`, `-1` and `1/2` select themselves
 * (the classes Zero, One, NegativeOne and Half), another integer selects the integers, and the class
 * `NumberSymbol` selects the number symbols other than the imaginary unit.
 * @param eIn - The input expression.
 * @param predicate - The predicate that selects matching expressions.
 * @returns The distinct matching atoms.
 * @see SymPy `sympy.core.basic.Basic.atoms`
 * @example
 * ```ts
 * import { NumberSymbol, S, SymNumber, atoms, ex } from '@symjs/symjs';
 *
 * atoms(ex`x + 2*sin(y + I*pi) + 1`); // => [1, x, 2, y, I, pi]
 * atoms(ex`x + 2*sin(y + I*pi) + 1`, SymNumber, NumberSymbol); // => [1, 2, pi]
 * atoms(ex`x + 2*sin(y + I*pi) + 1`, S.One); // => [1]
 * ```
 */
export function atoms(eIn: ExprLike, predicate: (atom: Expr) => boolean): Expr[];
/** Collect atoms selected by constructors or representative instances; without filters, collect leaves. */
export function atoms(eIn: ExprLike, ...filters: AtomFilter[]): Expr[];
export function atoms(eIn: ExprLike, ...filters: AtomFilter[]): Expr[] {
  const e = sympify(eIn);
  const out = new Map<string, Expr>();
  const accepts = (x: Expr, filter: AtomFilter): boolean => {
    if (filter === undefined) return x.args.length === 0;
    if (filter instanceof Expr) {
      if (filter instanceof Rational && (filter.q === 1n ? filter.p >= -1n && filter.p <= 1n : filter.p === 1n && filter.q === 2n)) return x.key === filter.key;
      if (filter instanceof Rational && filter.isInteger) return x instanceof Rational && x.isInteger;
      if (filter instanceof Constant) return x instanceof Constant && x.name === filter.name;
      return Object.getPrototypeOf(filter).isPrototypeOf(x);
    }
    if (typeof filter !== 'function') throw new TypeError('atoms requires a type, representative atom or predicate');
    if (filter === SymFunction) return x instanceof Fn || x instanceof UndefFn;
    const cls: unknown = filter;
    if (cls === Constant) return x instanceof Constant && x.name !== 'I';
    if (filter.prototype instanceof Expr || filter.prototype === Expr.prototype || Object.hasOwn(filter, Symbol.hasInstance)) return x instanceof filter;
    return x.args.length === 0 && Reflect.apply(filter, undefined, [x]) === true;
  };
  const go = (x: Expr) => {
    if (filters.length ? filters.some(filter => accepts(x, filter)) : x.args.length === 0) out.set(x.key, x);
    x.args.forEach(go);
  };
  go(e);
  return [...out.values()];
}


/**
 * Tests whether a symbol, a named function application or another subexpression occurs free in the
 * expression.
 *
 * @param eIn - The input expression.
 * @param patterns - The expressions to search for.
 * @returns True if any pattern occurs outside the scope of a binding.
 * @see SymPy `sympy.core.basic.Basic.has_free`
 * @example
 * ```ts
 * import { ex, hasFree } from '@symjs/symjs';
 *
 * hasFree(ex`x + y + 1`, ex`y + 1`); // => True
 * ```
 */
export function hasFree(eIn: ExprLike, ...patterns: (ExprLike | { fn: string })[]): boolean {
  const e = sympify(eIn);
  const free = freeSymbols(e);
  return patterns.some((p) => {
    if (typeof p === 'object' && !(p instanceof Expr)) {
      const pattern: unknown = p;
      if (pattern === null || typeof p.fn !== 'string') throw new TypeError('hasFree patterns must be expressions or function names');
      const name = p.fn;
      const go = (x: Expr): boolean => (x instanceof UndefFn && x.name === name) || x.args.some(go);
      return go(e);
    }
    const q = sympify(p);
    if (q.kind === 'Symbol') {
      // has_free is a structural query: differentiation variables occur freely,
      // although they are not members of Derivative.free_symbols.
      const differentiationVariable = (node: Expr): boolean => {
        if (boundSymbols(node).some((v) => v.has(q))) return false;
        if (node instanceof Derivative && node.args.slice(1).some((v) => v.has(q))) return true;
        return node.args.some(differentiationVariable);
      };
      return [...free].some((s) => s.key === q.key) || differentiationVariable(e);
    }
    if (e.key === q.key) return true;
    const masked = mapBottomUpM(e, (node) => {
      if (node.kind !== 'Integral' || node.args.length < 3) return node;
      const dummy = new Dummy();
      return rebuildM(node, [xreplaceM(at(node.args, 0), [[at(node.args, 1), dummy]]), dummy, ...node.args.slice(2)]);
    });
    return masked.has(q);
  });
}

/** Factor a common positive radical from the terms of a sum. */
function extractCommonRadical(e: Add): Expr {
  const unitRadical = (f: Expr): f is Pow & { base: Rational; exp: Rational } =>
    f instanceof Pow && f.base instanceof Rational && f.base.isInteger && f.exp instanceof Rational && f.exp.p === 1n && !f.exp.isInteger;
  const candidates = mulArgs(at(e.args, 0)).filter(unitRadical);
  for (const root of candidates) {
    const terms = e.args.map((t) => mulArgs(t));
    const common = terms.map((args) => args.find((f): f is Pow & { base: Rational; exp: Rational } =>
      unitRadical(f) && f.exp.key === root.exp.key));
    if (!common.every((f) => f !== undefined)) continue;
    const radicand = common.reduce((g, f) => gcd(g, f.base.p), 0n);
    if (radicand <= 1n) continue;
    const inner = terms.map((args, i) => {
      const selected = at(common, i);
      return mul(...args.map((f) => f === selected ? pow(Rational.of(selected.base.p / radicand), selected.exp) : f));
    });
    return mul(pow(Rational.of(radicand), root.exp), add(...inner));
  }
  return e;
}

/**
 * [c, e] with self = c*x**e and c free of x, else [self, 0].
 *
 * @param eIn - The input expression.
 * @param x - The factor whose power to collect.
 * @returns The coefficient and exponent relative to the requested base.
 * @see SymPy `sympy.core.expr.Expr.as_coeff_exponent`
 */
export function asCoeffExponent(eIn: ExprLike, x: Expr): [Expr, Expr] {
  const e = sympify(eIn);
  if (e instanceof Add) {
    const terms = e.args.map((t) => asCoeffExponent(t, x));
    const exponent = at(terms, 0)[1];
    return terms.every(([, p]) => p.key === exponent.key) ? [add(...terms.map(([c]) => c)), exponent] : [e, S.Zero];
  }
  const cs: Expr[] = [];
  const es: Expr[] = [];
  for (const f of mulArgs(e)) {
    if (f.key === x.key) es.push(S.One);
    else if (f instanceof Pow && f.base.key === x.key && !f.exp.has(x)) es.push(f.exp);
    else if (f.has(x)) return [e, S.Zero];
    else cs.push(f);
  }
  return [mul(...cs), add(...es)];
}

/**
 * Maps each base in a product to the sum of its exponents.
 *
 * @param eIn - The input expression.
 * @returns A map from bases to exponents.
 * @see SymPy `sympy.core.expr.Expr.as_powers_dict`
 */
export function asPowersDict(eIn: ExprLike): ExprMap<Expr> {
  const e = sympify(eIn);
  const out = new ExprMap<Expr>();
  for (const f of mulArgs(e)) {
    const [b, x] = f instanceof Pow ? [f.base, f.exp] : [f, S.One];
    out.set(b, add(out.get(b) ?? S.Zero, x));
  }
  return out;
}

/**
 * Maps the terms of an expression to their coefficients, optionally collecting factors independent of
 * the given generators into the coefficients.
 *
 * @remarks
 * For `(3*a*x).as_coefficients_dict()`, SymPy displays `defaultdict(<class 'int'>, {a*x: 3})`.
 * @param eIn - The input expression.
 * @param syms - The generators to consider.
 * @returns A map from terms to coefficients.
 * @see SymPy `sympy.core.expr.Expr.as_coefficients_dict`
 * @example
 * ```ts
 * import { asCoefficientsDict, ex } from '@symjs/symjs';
 *
 * asCoefficientsDict(ex`3*a*x`); // => {a*x: 3}
 * ```
 */
export function asCoefficientsDict(eIn: ExprLike, syms: readonly Expr[] = []): ExprMap<Expr> {
  const e = sympify(eIn);
  const out = new Map<string, [Expr, Expr[]]>();
  const put = (k: Expr, v: Expr) => {
    const cur = out.get(k.key);
    if (cur) cur[1].push(v);
    else out.set(k.key, [k, [v]]);
  };
  if (!syms.length) {
    // the terms of a sum have distinct non-numeric parts
    return new ExprMap(addArgs(e).map((a) => {
      const [c, m] = splitCoeff(a);
      return [m, c];
    }));
  }
  const [ind, dep] = asIndependent(e, syms, { asAdd: true });
  for (const i of dep instanceof Add ? dep.args : [dep]) {
    if (isZeroE(i)) continue;
    if (i instanceof Mul) {
      const c = mul(...i.args.filter((a) => !syms.some((s) => a.has(s))));
      const x = i.args.filter((a) => syms.some((s) => a.has(s)));
      if (c instanceof Rational && c.isOne) put(i, c);
      else put(x.length === 1 ? at(x, 0) : new Mul(x), c);
    } else put(i, S.One);
  }
  const res = new ExprMap<Expr>([...out.values()].map(([k, v]) => [k, add(...v)]));
  if (!isZeroE(ind)) res.set(S.One, ind);
  return res;
}

/**
 * (head, tail) of an Add or Mul.
 *
 * @remarks
 * For `(3*x - 2*y + 5).as_two_terms()`, SymPy displays `(5, 3*x - 2*y)`. For `(3*x*y).as_two_terms()`, SymPy displays `(3, x*y)`.
 * @param eIn - The input expression.
 * @returns The head and tail of the sum or product.
 * @see SymPy `sympy.core.add.Add.as_two_terms`
 * @example
 * ```ts
 * import { asTwoTerms, ex } from '@symjs/symjs';
 *
 * asTwoTerms(ex`3*x - 2*y + 5`); // => [5, 3*x - 2*y]
 * asTwoTerms(ex`3*x*y`); // => [3, x*y]
 * ```
 */
export function asTwoTerms(eIn: ExprLike): [Expr, Expr] {
  const e = sympify(eIn);
  if (e instanceof Add) return [at(e.args, 0), add(...e.args.slice(1))];
  if (e instanceof Mul) return [at(e.args, 0), mul(...e.args.slice(1))];
  return [S.One, e];
}

/**
 * Tests whether any of the supplied expressions matches a node of the expression tree exactly.
 *
 * @param eIn - The input expression.
 * @param items - The expressions to search for.
 * @param options - Require a set with `strict`, matching SymPy's container requirement.
 * @returns True if any requested expression occurs exactly as a node.
 * @see SymPy `sympy.core.basic.Basic.has_xfree`
 * @example
 * ```ts
 * import { ex, hasXfree } from '@symjs/symjs';
 *
 * hasXfree(ex`x + 1`, [ex`x`]); // => True
 * ```
 */
export function hasXfree(eIn: ExprLike, items: ReadonlySet<Expr>, options: { strict: true }): boolean;
export function hasXfree(eIn: ExprLike, items: readonly Expr[] | ReadonlySet<Expr>, options?: { strict?: boolean }): boolean;
export function hasXfree(eIn: ExprLike, items: readonly Expr[] | ReadonlySet<Expr>, options?: { strict?: boolean }): boolean {
  if (options?.strict && !(items instanceof Set)) throw new TypeError('hasXfree: expected a set');
  const e = sympify(eIn);
  const keys = new Set([...items].map((i) => i.key));
  for (const node of iterFreeArgs(e)) if (keys.has(node.key)) return true;
  return false;
}

/**
 * Tests whether the expression is built from the given generators and independent coefficients using
 * addition, multiplication and rational powers.
 *
 * @param eIn - The input expression.
 * @param syms - The generators to consider.
 * @returns Whether the expression is algebraic in the specified generators.
 * @see SymPy `sympy.core.expr.Expr.is_algebraic_expr`
 * @example
 * ```ts
 * import { isAlgebraicExpr } from '@symjs/symjs';
 *
 * isAlgebraicExpr(1); // => True
 * ```
 */
export function isAlgebraicExpr(eIn: ExprLike, syms: readonly Expr[] = []): boolean {
  const e = sympify(eIn);
  const s = syms.length ? [...syms] : [...freeSymbols(e)];
  const go = (x: Expr): boolean => {
    if (!s.some((y) => x.has(y))) return true;
    if (s.some((y) => y.key === x.key)) return true;
    if (isAddLike(x) || isMulLike(x)) return x.args.every(go);
    if (x instanceof Pow) return x.exp instanceof Rational && go(x.base);
    return false;
  };
  return go(e);
}

/**
 * Compares two expressions after normalizing bound indices and, when possible, matching a free dummy to
 * a single symbol.
 *
 * @param aIn - The first operand.
 * @param bIn - The second operand.
 * @param symbol - The free symbol to match to a dummy.
 * @returns Whether the expressions agree after renaming dummy symbols.
 * @see SymPy `sympy.core.basic.Basic.dummy_eq`
 * @example
 * ```ts
 * import { Dummy, dummyEq, ex } from '@symjs/symjs';
 *
 * dummyEq(Dummy('x'), ex`y`); // => True
 * ```
 */
export function dummyEq(aIn: ExprLike, bIn: ExprLike, symbol?: Expr): boolean {
  const a0 = sympify(aIn);
  const b0 = sympify(bIn);
  // asDummy does not rename the variables bound by sets (ImageSet, ConditionSet), and freeSymbols
  // reports them: such expressions also compare by renaming the one dummy to the one unmatched symbol
  if ((containsSet(a0) || containsSet(b0)) && renamedDummyEq(a0, b0, symbol)) return true;
  const a = asDummy(a0);
  const b = asDummy(b0);
  const dummies = [...freeSymbols(a)].filter((s) => s instanceof Dummy);
  if (dummies.length !== 1) return a.key === b.key;
  const d = at(dummies, 0);
  let target = symbol;
  if (!target) {
    const cand = [...freeSymbols(b)];
    if (cand.length !== 1) return a.key === b.key;
    target = at(cand, 0);
  }
  const fresh = new Dummy();
  return xreplaceM(a, [[d, fresh]]).key === xreplaceM(b, [[target, fresh]]).key;
}

const containsSet = (e: Expr): boolean => e.kind === 'Set' || e.args.some(containsSet);

function renamedDummyEq(a: Expr, b: Expr, symbol?: Expr): boolean {
  const dummies = [...freeSymbols(a)].filter((s) => s instanceof Dummy);
  if (dummies.length === 0) return a.key === b.key;
  if (dummies.length > 1) return false;
  const d = at(dummies, 0);
  let target = symbol;
  if (!target) {
    const cand = [...freeSymbols(b)].filter((s) => ![...freeSymbols(a)].some((t) => t.key === s.key));
    if (cand.length !== 1) return false;
    target = at(cand, 0);
  }
  // Renaming a bound variable can change the canonical operand order of a union or intersection.
  const setKey = (e: Expr): string => mapBottomUpM(e, (v) => v.kind === 'Set' && 'op' in v && (v.op === 'Union' || v.op === 'Intersection')
    ? rebuildM(v, [...v.args].sort((u, w) => u.key.localeCompare(w.key))) : v).key;
  return setKey(xreplaceM(a, [[d, target]])) === setKey(b);
}

/**
 * Singular points of one-argument functions (SymPy Function._singularities;
 * 'zoo' stands for the point at infinity). sinh, cosh and erf are entire,
 * which SymPy leaves undecided.
 */
const SINGULARITIES: Record<string, (() => Expr)[] | undefined> = {
  log: [() => S.Zero, () => S.ComplexInfinity],
  sin: [() => S.ComplexInfinity],
  cos: [() => S.ComplexInfinity],
  tan: [() => S.ComplexInfinity],
  cot: [() => S.ComplexInfinity],
  gamma: [() => S.ComplexInfinity],
  atan: [() => S.I, () => mul(-1, S.I)],
  sinh: [() => S.ComplexInfinity],
  cosh: [() => S.ComplexInfinity],
  erf: [() => S.ComplexInfinity],
};

const NOWHERE_HOLOMORPHIC = new Set(['abs', 're', 'im', 'arg', 'conjugate', 'sign']);

/** Is e zero: exact for numbers, decided numerically for other constants (a nonzero value), else assumptions. */
function isZeroValue(e: Expr): boolean | undefined {
  if (isZeroE(e)) return true;
  if (freeSymbols(e).size === 0 && !(e instanceof Special)) {
    const c = e.toComplex();
    if (c.re !== 0 || c.im !== 0) return false;
  }
  return isZeroQ(e);
}

/**
 * Tests whether an expression is meromorphic in `x` at the point `a`.
 *
 * @see SymPy `sympy.core.expr.Expr.is_meromorphic`
 */
export function isMeromorphic(eIn: ExprLike, x: Expr, a: ExprLike): boolean | undefined {
  const e = sympify(eIn);
  const point = sympify(a);
  const subsAt = (t: Expr) => xreplaceM(t, [[x, point]]);
  const isZoo = (t: Expr) => t instanceof Special && (t.name === 'zoo' || t.name === 'oo' || t.name === '-oo');
  const go = (t: Expr): boolean | undefined => {
    if (!t.has(x)) return true;
    if (t.key === x.key) return true;
    if (t instanceof Piecewise) {
      if (isReal(point) !== true) return undefined;
      for (const [value, condition] of t.pairs) {
        if (some(condition, (part) => part instanceof Rel && part.has(x) && Eq(subsAt(part.lhs), subsAt(part.rhs)) !== S.false)) return undefined;
        const holds = subsAt(condition);
        if (holds === S.true) return go(value);
        if (holds !== S.false) return undefined;
      }
      return undefined;
    }
    if (isAddLike(t) || isMulLike(t)) {
      const rs = t.args.map(go);
      if (rs.some((r) => r === false)) return false;
      return rs.every((r) => r === true) ? true : undefined;
    }
    if (t instanceof Pow) {
      const baseM = go(t.base);
      const expInt = t.exp instanceof Rational && t.exp.isInteger;
      if (expInt) return baseM;
      const expM = go(t.exp);
      if (baseM === false) return expM ? false : undefined;
      if (baseM === undefined) return undefined;
      const b = subsAt(t.base);
      if ((b instanceof Rational && b.isZero) || isZoo(b)) return false;
      if (b.freeSymbols().size) return undefined;
      if (!expM) return expM;
      return !isZoo(subsAt(t.exp));
    }
    if (t instanceof Fn) {
      if (BESSEL_FUNCTIONS.has(t.name)) {
        const order = at(t.args, 0), argument = at(t.args, 1);
        if (order.has(x)) return false;
        if (go(argument) !== true) return undefined;
        const value = subsAt(argument);
        if (isZoo(value)) return false;
        const zero = isZeroValue(value);
        if (isIntegerQ(order) === true && BESSEL_INTEGER_MEROMORPHIC.has(t.name)) return true;
        return zero === undefined ? undefined : !zero;
      }
      // SymPy lowergamma._eval_is_meromorphic: lowergamma(s, z) = z**s*gamma(s)*gammastar(s, z) with
      // gammastar entire, so the singularities are z = 0 and the poles of gamma(s)
      if (t.name === 'lowergamma' && t.args.length === 2) {
        const [s, z] = [at(t.args, 0), at(t.args, 1)];
        const merom = [go(z), go(s)];
        if (merom.includes(false)) return false;
        if (merom.includes(undefined)) return undefined;
        const z0 = subsAt(z);
        const finite = (v: Expr): boolean | undefined => (isZoo(v) ? false : v.isNumber ? true : undefined);
        if (isIntegerQ(s) === true) {
          const positive = s instanceof Rational ? s.isPositive : undefined;
          return positive === false || finite(z0) === false ? false : positive === true && finite(z0) === true ? true : undefined;
        }
        const s0 = subsAt(s);
        const zero = isZeroValue(z0);
        if (finite(s0) === false || finite(z0) === false || zero === true) return false;
        return finite(s0) === true && finite(z0) === true && zero === false ? true : undefined;
      }
      if (t.args.slice(1).some((u) => u.has(x))) return false;
      const arg0 = at(t.args, 0);
      if (!go(arg0)) return undefined;
      // not holomorphic anywhere (SymPy _singularities = True)
      if (NOWHERE_HOLOMORPHIC.has(t.name)) return false;
      const sing = SINGULARITIES[t.name];
      if (!sing) return undefined;
      // SymPy is_singular: fuzzy_or over the singular points, negated
      const v = subsAt(arg0);
      let unknown = false;
      for (const s of sing.map((p) => p())) {
        const hit = s instanceof Special ? (isZoo(v) ? true : freeSymbols(v).size === 0 ? false : undefined) : isZeroValue(add(v, mul(-1, s)));
        if (hit === true) return false;
        if (hit !== false) unknown = true;
      }
      return unknown ? undefined : true;
    }
    return undefined;
  };
  return go(e);
}

const BESSEL_FUNCTIONS = new Set(['besselj', 'bessely', 'besseli', 'besselk', 'hankel1', 'hankel2', 'jn', 'yn', 'hn1', 'hn2']);
const BESSEL_INTEGER_MEROMORPHIC = new Set(['besselj', 'besseli', 'jn', 'yn', 'hn1', 'hn2']);

/**
 * Tests for structural equality, using `approx` to compare numbers when supplied. Objects such as
 * matrices can provide their own `isSame` method.
 *
 * @param a - The first operand.
 * @param b - The second operand.
 * @param approx - An optional numerical equality predicate.
 * @returns Whether the structures match under the requested numeric comparison.
 * @see SymPy `sympy.core.basic.Basic.is_same`
 * @example
 * ```ts
 * import { ex, isSame } from '@symjs/symjs';
 *
 * isSame(ex`1/2`, ex`1/2`); // => True
 * ```
 */
export function isSame(a: unknown, b: unknown, approx?: (x: Expr, y: Expr) => boolean): boolean {
  if (a instanceof Expr && b instanceof Expr) {
    const same = (x: Expr, y: Expr): boolean =>
      isNum(x) && isNum(y) && x.args.length === 0 && y.args.length === 0 && approx
        ? approx(x, y)
        : x.kind === y.kind && x.args.length === y.args.length && (x.args.length ? x.args.every((u, i) => same(u, at(y.args, i))) : x.key === y.key);
    return same(a, b);
  }
  if (typeof a === 'object' && a !== null && 'isSame' in a && typeof a.isSame === 'function') return Boolean(a.isSame(b, approx));
  return a === b;
}

/** The exact value of a Rational or Float as a Rational, else undefined. */
function exactRational(e: Expr): Rational | undefined {
  if (e instanceof Rational) return e;
  if (e instanceof Float) {
    const { man, exp } = e.mpf;
    return exp >= 0 ? Rational.of(man << BigInt(exp)) : Rational.of(man, 1n << BigInt(-exp));
  }
  return undefined;
}

/**
 * Tests for exact numerical equality across representations, so a float and an integer can have the
 * same value.
 *
 * @param x - The argument of the function.
 * @param y - The second argument.
 * @returns Whether the two numerical values are exactly equal.
 * @see SymPy `sympy.core.numbers.equal_valued`
 * @example
 * ```ts
 * import { equalValued } from '@symjs/symjs';
 *
 * equalValued(1, 2); // => False
 * equalValued(1, 1); // => True
 * ```
 */
export function equalValued(x: ExprLike, y: ExprLike): boolean {
  const a = sympify(x);
  const b = sympify(y);
  const ra = exactRational(a);
  const rb = exactRational(b);
  return ra !== undefined && rb !== undefined ? ra.key === rb.key : a.key === b.key;
}

/** Decompose a power into a base and an exact integer exponent. */
export function decomposePower(e: Expr): readonly [Expr, bigint] {
  const [base, exponent] = asBaseExp(e);
  if (exponent instanceof Rational) {
    return [exponent.isInteger ? base : pow(base, Rational.of(1n, exponent.q)), exponent.p];
  }
  const [coefficient, rest] = splitCoeff(exponent);
  if (coefficient instanceof Rational && !coefficient.isOne) {
    return [pow(base, mul(Rational.of(1n, coefficient.q), rest)), coefficient.p];
  }
  return [e, 1n];
}

/**
 * The terms with their complex coefficient
 * [re, im], exponent vector over the generators and noncommutative part,
 * and the sorted generators.
 *
 * @param eIn - The input expression.
 * @returns The term decompositions and the corresponding list of generators.
 * @see SymPy `sympy.core.expr.Expr.as_terms`
 */
export function asTerms(eIn: ExprLike): [[Expr, [[number, number], number[], Expr[]]][], Expr[]] {
  const e = sympify(eIn);
  const gens: Expr[] = [];
  const terms: [Expr, [number, number], Map<string, [Expr, number]>, Expr[]][] = [];
  for (const term of addArgs(e)) {
    const [c0, rest] = splitCoeff(term);
    let coeff = { re: c0.toNumber(), im: 0 };
    const cpart = new Map<string, [Expr, number]>();
    const nc: Expr[] = [];
    if (!(rest instanceof Rational && rest.p === 1n && rest.q === 1n)) {
      for (const f of mulArgs(rest)) {
        if (impl.freeSymbols(f).size === 0) {
          try {
            const v = f.toComplex();
            coeff = { re: coeff.re * v.re - coeff.im * v.im, im: coeff.re * v.im + coeff.im * v.re };
            continue;
          } catch {
            // not a numeric value: kept as a generator
          }
        }
        if (f.isCommutative) {
          const [b, k] = decomposePower(f);
          cpart.set(b.key, [b, Number(k)]);
          if (!gens.some((g) => g.key === b.key)) gens.push(b);
        } else nc.push(f);
      }
    }
    terms.push([term, [coeff.re, coeff.im], cpart, nc]);
  }
  const sorted = ordered(gens);
  const index = new Map(sorted.map((g, i) => [g.key, i]));
  const out = terms.map(([term, coeff, cpart, nc]) => {
    const monom = sorted.map(() => 0);
    for (const [k, [, ex]] of cpart) monom[getOrThrow(index, k)] = ex;
    return [term, [coeff, monom, nc]] as [Expr, [[number, number], number[], Expr[]]];
  });
  return [out, sorted];
}

// ---------------------------------------------------------------------------
// Basic and Expr methods without structure of their own
// ---------------------------------------------------------------------------

/**
 * The expression with the variables bound by each object
 * (integrals, sums, lambdas, ...) replaced by the canonical symbols `_0`,
 * `_1`, ... within that object; a symbol gives a new Dummy of the same name
 * (keeping only its commutativity).
 *
 * @param eIn - The input expression.
 * @returns The expression with canonical dummy variables.
 * @see SymPy `sympy.core.basic.Basic.as_dummy`
 * @example
 * ```ts
 * import { asDummy, ex } from '@symjs/symjs';
 *
 * asDummy(ex`x + 1`); // => x + 1
 * ```
 */
export function asDummy(eIn: ExprLike): Expr {
  const e = sympify(eIn);
  if (e instanceof Sym) return new Dummy(e.name, e.isCommutative ? {} : { commutative: false });
  if (atoms(e, (a) => a instanceof Sym).length === 0) return e;
  const visit = (node: Expr): Expr => {
    if (node instanceof Integral) return canonicalIntegral(node, visit);
    if (node.args.length === 0) return node;
    const args = node.args.map(visit);
    const rebuilt = args.some((a, i) => a !== node.args[i]) ? rebuildM(node, args) : node;
    return boundSymbols(rebuilt).length ? canonicalBound(rebuilt) : rebuilt;
  };
  return visit(e);
}

/** Nested integral nodes represent one list of limits, with the innermost limit first. */
function integralBindings(e: Integral): Expr[] {
  const variables: Expr[] = [];
  let body: Expr = e;
  while (body instanceof Integral) {
    if (body.args.length >= 3) variables.unshift(body.variable);
    body = body.integrand;
  }
  return variables;
}

function canonicalIntegral(e: Integral, visit: (subtree: Expr) => Expr): Expr {
  const canonical = canonicalVariables(e);
  const rename = (node: Integral, scope: readonly (readonly [Expr, Expr])[]): Expr => {
    const variable = canonical.get(node.variable);
    const bounds = node.args.slice(2).map((bound) => visit(xreplaceM(bound, scope)));
    const inner = variable === undefined ? scope : [...scope.filter(([v]) => v.key !== node.variable.key), [node.variable, variable] as const];
    const integrand = node.integrand instanceof Integral ? rename(node.integrand, inner) : visit(xreplaceM(node.integrand, inner));
    return new Integral([integrand, variable ?? node.variable, ...bounds]);
  };
  return rename(e, []);
}

/** SymPy as_dummy `can`: the bound symbols of x replaced by its canonical variables. */
function canonicalBound(xIn: Expr): Expr {
  const bound = boundSymbols(xIn);
  const isBound = (s: Expr) => bound.some((b) => b.key === s.key);
  // mask the free occurrences of bound symbols
  const masks: [Expr, Expr][] = [...freeSymbols(xIn)].filter(isBound).map((s) => [s, new Dummy()]);
  let x = masks.length ? subsM(xIn, masks) : xIn;
  // SymPy canonical_variables: _0, _1, ... avoiding the names of the other symbols (here also those
  // of nested objects, whose canonical symbols are ordinary symbols)
  const names = new Set(atoms(x, (a) => !isBound(a)).filter((a): a is Sym => a instanceof Sym).map((a) => a.name));
  let i = 0;
  const reps: [Expr, Expr][] = bound.map((b) => {
    let name = `_${i++}`;
    while (names.has(name)) name = `_${i++}`;
    return [b, new Sym(name)];
  });
  x = xreplaceM(x, reps);
  return xreplaceM(x, masks.map(([s, d]) => [d, s]));
}

/**
 * Each variable bound by the expression (an integral, a sum, a
 * lambda) mapped to the symbols `_0`, `_1`, ... that do not clash with its free symbols; empty for
 * an expression that binds nothing.
 *
 * @param eIn - The input expression.
 * @returns A map from bound variables to collision-free canonical symbols.
 * @see SymPy `sympy.core.expr.Expr.canonical_variables`
 * @example
 * ```ts
 * import { canonicalVariables, ex, integral, symbols } from '@symjs/symjs';
 *
 * canonicalVariables(integral(ex`x`, [symbols('x')[0], 0, 1])).size; // => 1
 * ```
 */
export function canonicalVariables(eIn: ExprLike): Map<Expr, Sym> {
  const e = sympify(eIn);
  const bound = e instanceof Integral ? integralBindings(e) : boundSymbols(e);
  const names = new Set([...freeSymbols(e)].filter((s): s is Sym => s instanceof Sym && !bound.some((b) => b.key === s.key)).map((s) => s.name));
  const reps = new Map<Expr, Sym>();
  let i = 0;
  for (const b of bound) {
    let name = `_${i++}`;
    while (names.has(name)) name = `_${i++}`;
    reps.set(b, new Sym(name));
  }
  return reps;
}

/**
 * Visit free subexpressions breadth first, masking the variables bound by an enclosing expression.
 *
 * @param e - The input expression.
 * @returns An iterable visiting the selected expressions in breadth-first order.
 * @see SymPy `sympy.core.traversal.iterfreeargs`
 * @example
 * ```ts
 * import { ex, iterFreeArgs } from '@symjs/symjs';
 *
 * [...iterFreeArgs(ex`x + 1`)]; // => [x + 1, 1, x]
 * ```
 */
export function* iterFreeArgs(e: Expr): Generator<Expr, void, undefined> {
  const queue = [e];
  for (const node of queue) {
    yield node;
    if (canonicalVariables(node).size === 0) {
      queue.push(...traversalArgs(node));
      continue;
    }
    const masked = asDummy(node);
    const variables = masked instanceof Integral ? integralBindings(masked) : boundSymbols(masked);
    const args = iterArgs(masked);
    args.next(); // the binder itself was already yielded
    for (const arg of args) if (!variables.some((v) => arg.has(v))) yield arg;
  }
}

/**
 * The deprecated SymPy Expr.expr_free_symbols query, limited to expression nodes.
 *
 * @param eIn - The input expression.
 * @returns The free symbols in the expression.
 * @see SymPy `sympy.core.expr.Expr.expr_free_symbols`
 * @example
 * ```ts
 * import { ex, exprFreeSymbols } from '@symjs/symjs';
 *
 * exprFreeSymbols(ex`x`).size; // => 1
 * ```
 */
export function exprFreeSymbols(eIn: ExprLike): Set<Expr> {
  const e = sympify(eIn);
  const collect = (node: Expr): Expr[] => {
    if (node instanceof BasicNode || ['Set', 'Rel', 'Bool', 'BoolOp'].includes(node.kind)) return [];
    if (node instanceof Indexed) return [node];
    if (node instanceof SubsNode) return collect(node.expr).filter((a) => !node.variables.some((v) => v.key === a.key));
    if (node instanceof ExtensionExpr && ['Tuple', 'Dict', 'Str'].includes(node.name)) return [];
    if (node.args.length === 0) return [node];
    if (node instanceof Integral) return collect(node.integrand);
    return node.args.flatMap(collect);
  };
  return new Set(new Map(collect(e).map((value) => [value.key, value] as const)).values());
}

/**
 * The assumptions a symbol was created with and those they imply (a Map
 * from the fact name to its value); empty for any other expression.
 *
 * @remarks
 * For `x.assumptions0`, SymPy displays `{'commutative': True}`.
 * @param eIn - The input expression.
 * @returns The known facts keyed by their SymPy names.
 * @see SymPy `sympy.core.expr.Expr.assumptions0`
 * @example
 * ```ts
 * import { assumptions0, ex } from '@symjs/symjs';
 *
 * assumptions0(ex`x`); // => {commutative: True}
 * ```
 */
export function assumptions0(eIn: ExprLike): Map<string, boolean> {
  const e = sympify(eIn);
  return e instanceof Sym ? e.assumptions0 : new Map();
}

/**
 * True for an ordinary expression, false for a matrix expression or tensor.
 *
 * @param eIn - The input expression.
 * @returns Whether the expression has scalar values.
 * @see SymPy `sympy.core.expr.Expr.is_scalar`
 */
export function isScalar(eIn: ExprLike): boolean {
  const e = sympify(eIn);
  return e instanceof ExtensionExpr ? e.isScalar : true;
}

/**
 * The expression itself (Poly.asExpr converts a polynomial).
 *
 * @param e - The input expression.
 * @param _gens - Optional generators for compatibility with polynomial expressions.
 * @returns The expression itself.
 * @see SymPy `sympy.core.expr.Expr.as_expr`
 * @example
 * ```ts
 * import { asExpr, ex } from '@symjs/symjs';
 *
 * asExpr(ex`sin(x)`); // => sin(x)
 * ```
 */
export function asExpr(e: ExprLike, ..._gens: readonly Expr[]): Expr {
  return sympify(e);
}

/**
 * Returns the expression itself because expressions are immutable. Numeric inputs are converted to
 * expressions.
 *
 * @param e - The input expression.
 * @returns The expression itself.
 * @see SymPy `sympy.core.basic.Basic.copy`
 */
export function copy(e: ExprLike): Expr {
  return sympify(e);
}

/**
 * Finds the additive order term `O(...)` in a series expression when present.
 *
 * @see SymPy `sympy.core.expr.Expr.getO`
 */
export function getO(eIn: ExprLike): Expr | undefined {
  const e = sympify(eIn);
  if (e instanceof Order) return e;
  const orders = e instanceof Add ? e.args.filter((a) => a instanceof Order) : [];
  return orders.length ? add(...orders) : undefined;
}

/**
 * Removes the additive order term from an expression.
 *
 * @param eIn - The input expression.
 * @returns The expression with its additive order term removed.
 * @see SymPy `sympy.core.expr.Expr.removeO`
 */
export function removeO(eIn: ExprLike): Expr {
  const e = sympify(eIn);
  if (e instanceof Order) return S.Zero;
  return e instanceof Add ? add(...e.args.filter((a) => !(a instanceof Order))) : e;
}

/**
 * Reconstructs the quotient of the numerator and denominator, keeping a numeric denominator's
 * reciprocal as a coefficient.
 *
 * @param eIn - The input expression.
 * @returns The quotient reconstructed from the numerator and denominator.
 * @see SymPy `sympy.core.expr.Expr.normal`
 */
export function normal(eIn: ExprLike): Expr {
  const [n, d] = asNumerDenom(sympify(eIn));
  if (isOne(d)) return n;
  // SymPy _unevaluated_Mul(n, 1/d): the coefficient is not distributed over a sum
  return isNum(d) ? keepCoeff(pow(d, -1), n) : mul(n, pow(d, -1));
}

/**
 * SymPy `nseries(x, x0, n)`: the series expansion about x0 up to O((x - x0)**n).
 * Without x the expansion is in the only free symbol (an expression without
 * free symbols, or not containing x, is returned unchanged). symjs computes it
 * with `series`, which gives exactly the terms below the order (SymPy's
 * _eval_nseries may give fewer).
 */
type NseriesOptions = { dir?: '+' | '-'; logx?: Expr; cdir?: ExprLike; n?: number; x0?: ExprLike };

/**
 * Expands an expression as a truncated series around the specified point.
 *
 * @param eIn - The input expression.
 * @param variable - The expansion variable.
 * @param x0 - The point about which to expand or differentiate.
 * @param n - The truncation order.
 * @param directionOrOptions - The side of approach, or the series options.
 * @param options - `logx` supplies a symbol to stand for the logarithm of the expansion variable.
 * @returns The truncated series with its order term.
 * @throws RangeError when a multivariate expression needs an explicit expansion variable.
 * @see SymPy `sympy.core.expr.Expr.nseries`
 * @example
 * ```ts
 * import { ex, nseries, symbols } from '@symjs/symjs';
 *
 * nseries(ex`x**y`, symbols('x')[0], 0, 2); // => x**y
 * nseries(ex`sin(x)`, symbols('x')[0], 0, 6); // => x - x**3/6 + x**5/120 + O(x**6)
 * ```
 */
export function nseries(
  eIn: ExprLike, variable?: Sym | NseriesOptions, x0: ExprLike | NseriesOptions = 0, n: number | NseriesOptions = 6,
  directionOrOptions: '+' | '-' | NseriesOptions = '+', options: { logx?: Expr } = {},
): Expr {
  const inherited = typeof directionOrOptions === 'string' ? { ...options, dir: directionOrOptions } : directionOrOptions;
  if (variable !== undefined && !(variable instanceof Sym)) return nseries(eIn, undefined, variable.x0 ?? 0, variable.n ?? 6, { ...inherited, ...variable });
  if (typeof x0 === 'object' && !(x0 instanceof Expr)) return nseries(eIn, variable, x0.x0 ?? 0, x0.n ?? 6, { ...inherited, ...x0 });
  if (typeof n === 'object') return nseries(eIn, variable, n.x0 ?? x0, n.n ?? 6, { ...inherited, ...n });
  const opts = typeof directionOrOptions === 'string' ? { ...options, dir: directionOrOptions } : directionOrOptions;
  const e = sympify(eIn);
  const fs = [...freeSymbols(e)].filter((s) => s instanceof Sym);
  let x = variable;
  if (x === undefined) {
    if (fs.length > 1) throw new RangeError('x must be given for multivariate functions.');
    if (fs.length === 0) return e;
    x = at(fs, 0);
  }
  if (!fs.some((s) => s.key === x.key)) return e;
  if (e instanceof Piecewise && sympify(x0).equals(S.Zero)) {
    return piecewise(...e.pairs.map(([value, condition]) => [nseries(value, x, x0, n, opts), condition] as const));
  }
  const cdir = sympify(opts.cdir ?? 0);
  // a direction with a nonzero real part chooses the side of approach (a direction along the imaginary axis does not)
  const side = cdir.isNumber ? Math.sign(cdir.toComplex().re) : 0;
  const dir = side === 0 ? opts.dir : side < 0 ? '-' : '+';
  const result = impl.series(e, x, x0, n, dir, { logx: opts.logx, local: variable !== undefined && opts.dir !== '-' });
  // (SymPy _eval_nseries of the inverse functions and log: the side of a branch cut)
  const branch = sympify(x0).equals(S.Zero) ? impl.nseriesBranch?.(e, x, result, cdir) : undefined;
  return branch ?? result;
}

/** An expression that can be applied to arguments (a Lambda, a random process, ...: SymPy callable()). */
const isCallableExpr = (e: Expr): e is Expr & { call(...args: (ExprLike | null)[]): Expr } => 'call' in e && typeof e.call === 'function';

/**
 * Applies the callable parts of an expression to `args`. For example, `rcall(x + Lambda(y, 2*y), z)`
 * gives `x + 2*z`. A null argument leaves the corresponding tensor slot uncontracted for callables that
 * support partial contraction.
 *
 * @param eIn - The input expression.
 * @param args - The arguments in positional order.
 * @returns The expression with its callable parts applied to the arguments.
 * @see SymPy `sympy.core.basic.Basic.rcall`
 * @example
 * ```ts
 * import { Lambda, ex, rcall, symbols } from '@symjs/symjs';
 *
 * rcall(Lambda(symbols('x')[0], ex`2*x`), ex`y`); // => 2*y
 * ```
 */
export function rcall(eIn: ExprLike, ...args: (ExprLike | null)[]): Expr {
  const e = sympify(eIn);
  if (isCallableExpr(e)) return e.call(...args);
  if (e.args.length === 0) return e;
  return rebuildM(e, e.args.map((a) => rcall(a, ...args)));
}

/**
 * Multiplies `start` by every factor in the iterable.
 *
 * @param a - The iterable of factors.
 * @param start - The initial multiplicative factor.
 * @returns The product including the initial factor.
 * @see SymPy `sympy.core.mul.prod`
 * @example
 * ```ts
 * import { prod } from '@symjs/symjs';
 *
 * prod([2, 3]); // => 6
 * prod([0, 1, 2]); // => 0
 * ```
 */
export function prod(a: Iterable<ExprLike>, start: ExprLike = 1): Expr {
  return mul(start, ...a);
}

impl.coeff = (e, x, n, right) => coeff(e, x, n, right);
impl.asNumerDenom = (e) => asNumerDenom(e);
