// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Pattern matching with Wild symbols (a port of SymPy's
 * Basic.matches / AssocOp._matches_commutative / Pow.matches), plus
 * replace, find and SymPy's count_ops.
 */

import type { ExprLike, RelOp } from './nodes';
import { Add, Constant, Dummy, Derivative, Expr, ExtensionExpr, Float, Fn, Integral, isAddLike, isMulLike, Mul, Order, Pow, Rational, Rel, S, Special, Sym, UndefFn, Wild, WildFunction, impl } from './nodes';
import { BasicNode } from './basic';
import { BoolOp } from './boolalg';
import { ExprMap } from './exprmap';
import { Concrete } from './concrete';
import { add, mul, pow, splitCoeff, sympify } from './ops';
import { rebuild, xreplace } from './traverse';
import { classKey, compareKeys, sortKey } from '../printing/sortkey';
import { at, defined, expectType, first } from './guard';

/** Match result: wild key -> [wild, value]. */
type Dict = Map<string, readonly [Sym, Expr]>;

const isExpPow = (e: Expr): boolean => e instanceof Pow && e.base instanceof Constant && e.base.name === 'E';

/** The `kind2` (Sum/Product) and `op` (relations, connectives) discriminators of a node, if it has them. */
const kind2Of = (e: Expr): unknown => ('kind2' in e ? e.kind2 : undefined);
const opOf = (e: Expr): unknown => ('op' in e ? e.op : undefined);

/** SymPy _node_count (Floats count 1/2, exp(x) is one node). */
function nodeCount(e: Expr): number {
  if (e instanceof Float) return 0.5;
  if (e instanceof Pow && isExpPow(e)) return 1 + nodeCount(e.exp);
  let n = 1;
  for (const a of e.args) n += nodeCount(a);
  return n;
}

/**
 * Sorts expressions by node count, breaking ties with the default sort key.
 *
 * @param xs - The operands, in order.
 * @returns The expressions in canonical order.
 * @see SymPy `sympy.core.sorting.ordered`
 * @example
 * ```ts
 * import { ex, ordered } from '@symjs/symjs';
 *
 * ordered([ex`x**2`, ex`x`, ex`1`]); // => [1, x, x**2]
 * ```
 */
export function ordered(xs: readonly Expr[]): Expr[] {
  return [...xs].sort((a, b) => nodeCount(a) - nodeCount(b) || compareKeys(sortKey(a), sortKey(b)));
}

const hasWild = (e: Expr): boolean => e instanceof Wild || e.args.some(hasWild);
const applyD = (p: Expr, d: Dict): Expr => (d.size ? xreplace(p, [...d.values()]) : p);
const copy = (d: Dict): Dict => new Map(d);

function wildMatches(w: Wild, e: Expr, d: Dict): Dict | undefined {
  if (w instanceof WildFunction) {
    const isFn = e instanceof Fn || e instanceof UndefFn || isExpPow(e) || e instanceof WildFunction;
    if (!isFn) return undefined;
    const n = e instanceof WildFunction ? 0 : isExpPow(e) ? 1 : e.args.length;
    if (w.nargs && !w.nargs.includes(n)) return undefined;
    const out = copy(d);
    out.set(w.key, [w, e]);
    return out;
  }
  if (w.exclude.some((x) => e.has(x))) return undefined;
  if (!w.properties.every((f) => f(e))) return undefined;
  const out = copy(d);
  out.set(w.key, [w, e]);
  return out;
}

/** Structural Basic.matches. */
function basicMatches(p: Expr, e: Expr, d: Dict, old: boolean): Dict | undefined {
  if (p.key === e.key) return copy(d);
  if (p.args.length === 0 || e.args.length === 0) return undefined;
  if (p.kind !== e.kind) return undefined;
  if (p instanceof Fn && !(e instanceof Fn && e.name === p.name)) return undefined;
  if (p instanceof UndefFn && !(e instanceof UndefFn && e.name === p.name)) return undefined;
  if (isExpPow(p) !== isExpPow(e)) return undefined;
  if (kind2Of(p) !== kind2Of(e)) return undefined;
  // extension nodes of different classes (Heaviside and DiracDelta), And and Or, Lt and Gt do not match
  if (p instanceof ExtensionExpr && (e.constructor !== p.constructor || !(e instanceof ExtensionExpr) || e.name !== p.name)) return undefined;
  if (opOf(p) !== opOf(e)) return undefined;
  if (p.args.length !== e.args.length) return undefined;
  let out: Dict | undefined = copy(d);
  for (let i = 0; i < p.args.length; i++) {
    const a = at(p.args, i);
    const b = at(e.args, i);
    if (a.key === b.key) continue;
    let pattern: Expr;
    try {
      pattern = applyD(a, out);
    } catch (error) {
      if (error instanceof TypeError && a instanceof Rel) return undefined;
      throw error;
    }
    out = matchesImpl(pattern, b, out, old);
    if (!out) return undefined;
  }
  return out;
}

function powMatches(p: Pow, e: Expr, d: Dict, old: boolean): Dict | undefined {
  if (e instanceof Rational && e.isOne) {
    const r = matchesImpl(p.exp, S.Zero, d, old);
    if (r) return r;
  }
  const [b, ex] = e instanceof Pow ? [e.base, e.exp] : [e, S.One];
  const sb = p.base;
  const se = p.exp;
  if (sb instanceof Sym && se instanceof Rational && se.isInteger && !(e instanceof Rational && e.isZero)) {
    if (ex instanceof Rational) return matchesImpl(sb, pow(b, mul(ex, pow(se, -1))), d, old);
    return matchesImpl(sb, pow(e, pow(se, -1)), d, old);
  }
  let r = matchesImpl(p.base, b, copy(d), old);
  if (!r) return undefined;
  const r2 = matchesImpl(applyD(p.exp, r), ex, r, old);
  if (!r2) return basicMatches(p, e, d, old);
  r = r2;
  return r;
}

function asPowersDict(e: Expr): Map<string, [Expr, Expr]> {
  const out = new Map<string, [Expr, Expr]>();
  for (const t of e instanceof Mul ? e.args : [e]) {
    const [b, x] = t instanceof Pow && !isExpPow(t) ? [t.base, t.exp] : [t, S.One];
    const cur = out.get(b.key);
    out.set(b.key, [b, cur ? add(cur[1], x) : x]);
  }
  return out;
}

function mulCombineInverse(lhsIn: Expr, rhsIn: Expr): Expr {
  if (lhsIn instanceof Mul && rhsIn instanceof Mul) {
    const left = lhsIn.args.find((factor) => factor === S.Infinity || factor === S.NegativeInfinity);
    const right = rhsIn.args.find((factor) => factor === S.Infinity || factor === S.NegativeInfinity);
    if (left !== undefined && right !== undefined) {
      const numerator = mul(left === right ? 1 : -1, ...lhsIn.args.filter((factor) => factor !== left));
      return mulCombineInverse(numerator, mul(...rhsIn.args.filter((factor) => factor !== right)));
    }
  }
  let lhs = lhsIn;
  let rhs = rhsIn;
  if (lhs.key === rhs.key) return S.One;
  if ([lhs, rhs].some((i) => i instanceof Pow || i instanceof Mul)) {
    const a = asPowersDict(lhs);
    const b = asPowersDict(rhs);
    const blen = b.size;
    for (const [k, [, v]] of [...b]) {
      const av = a.get(k);
      if (av) {
        const nv = add(av[1], mul(-1, v));
        b.delete(k);
        if (nv instanceof Rational && nv.isZero) a.delete(k);
        else a.set(k, [av[0], nv]);
      }
    }
    if (b.size !== blen) {
      lhs = mul(...[...a.values()].map(([k, v]) => pow(k, v)));
      rhs = mul(...[...b.values()].map(([k, v]) => pow(k, v)));
    }
  }
  return mul(lhs, pow(rhs, -1));
}

const addCombineInverse = (lhs: Expr, rhs: Expr): Expr => (lhs.key === rhs.key ? S.Zero : add(lhs, mul(-1, rhs)));

const makeArgs = (isAdd: boolean, e: Expr): readonly Expr[] => (isAdd ? (e instanceof Add ? e.args : [e]) : e instanceof Mul ? e.args : [e]);
const newRaw = (isAdd: boolean, xs: Expr[]): Expr =>
  xs.length === 0 ? (isAdd ? S.Zero : S.One) : xs.length === 1 ? first(xs) : isAdd ? new Add(xs) : new Mul(xs);

function coeffIsNeg(e: Expr): boolean {
  if (e instanceof Rational || e instanceof Float) return e.isNegative;
  if (isMulLike(e)) {
    const c = first(e.args);
    return (c instanceof Rational || c instanceof Float) && c.isNegative;
  }
  return false;
}

function numberSortKey(x: Expr): number {
  if (x instanceof Mul) {
    const c = first(x.args);
    if (c instanceof Rational || c instanceof Float) return c.value;
  }
  return 0;
}

function commutativeMatches(p: Add | Mul, e: Expr, d: Dict, old: boolean): Dict | undefined {
  const isAdd = p instanceof Add;
  if (p.key === e.key) return copy(d);
  // _matches_simple
  if (isAdd) {
    // a number plus one term (an Add has at least two arguments, so a single term needs a numeric coefficient)
    const [c, term] = p.args;
    if (p.args.length === 2 && (c instanceof Rational || c instanceof Float) && term !== undefined) {
      const r = matchesImpl(term, add(e, mul(-1, c)), d, old);
      if (r) return r;
    }
  } else {
    const [c, rest] = splitCoeff(p);
    const terms = rest instanceof Mul ? rest.args : [rest];
    if (terms.length === 1) {
      const r = matchesImpl(first(terms), mulCombineInverse(e, c), d, old);
      if (r) return r;
    }
  }
  // eliminate the exact part of the pattern
  const wildPart: Expr[] = [];
  const exactPart: Expr[] = [];
  for (const a of p.args) (hasWild(a) && !e.has(a) ? wildPart : exactPart).push(a);
  let wild = wildPart;
  if (exactPart.length) {
    const exact = newRaw(isAdd, exactPart);
    const free = e.freeSymbols();
    if (free.size) {
      for (const s of exact.freeSymbols()) if (![...free].some((f) => f.key === s.key)) return undefined;
    }
    const newexpr = isAdd ? addCombineInverse(e, exact) : mulCombineInverse(e, exact);
    if (!old && (e instanceof Add || e instanceof Mul) && (isAdd || !exact.equals(S.NegOne))) {
      if (countOps(newexpr) > countOps(e)) return undefined;
    }
    return matchesImpl(newRaw(isAdd, wild), newexpr, d, old);
  }
  wild = ordered(wild);
  if (isAdd) wild = [...wild].sort((a, b) => numberSortKey(a) - numberSortKey(b));

  let i = 0;
  const saw = new Set<string>();
  let expr = e;
  while (!saw.has(expr.key)) {
    saw.add(expr.key);
    let args = ordered(makeArgs(isAdd, expr));
    if (isAdd && expr instanceof Add) args = [...args].sort((a, b) => numberSortKey(a) - numberSortKey(b));
    const exprList = [isAdd ? S.Zero : S.One, ...args];
    for (const lastOp of [...exprList].reverse()) {
      for (const w of [...wild].reverse()) {
        const d1 = matchesImpl(w, lastOp, d, old);
        if (d1) {
          const d2 = matchesImpl(applyD(p, d1), expr, d1, old);
          if (d2) return d2;
        }
      }
    }
    if (i === 0) {
      if (!isAdd) {
        if (expr instanceof Pow && expr.exp instanceof Rational && expr.exp.isInteger && !isExpPow(expr)) {
          const b = expr.base;
          expr = expr.exp.isPositive ? new Mul([b, pow(b, add(expr.exp, -1))]) : new Mul([pow(b, -1), pow(b, add(expr.exp, 1))]);
          i += 1;
          continue;
        }
      } else {
        const [c, r] = splitCoeff(expr);
        const cv = c.value;
        if (Math.abs(cv) > 1) {
          expr = cv > 0 ? new Add([r, mul(add(c, -1), r)]) : new Add([mul(-1, r), mul(add(c, 1), r)]);
          i += 1;
          continue;
        }
        // try collection on non-Wild symbols
        const was = expr;
        const did = new Set<string>();
        for (const w of [...wild].reverse()) {
          // every term of wild contains a Wild: only the exact factors of a product are collected on
          const cpart = w instanceof Mul ? mul(...w.args.filter((a) => !hasWild(a))) : S.One;
          const free = [...cpart.freeSymbols()].filter((s) => !did.has(s.key));
          if (free.length) {
            free.forEach((s) => did.add(s.key));
            expr = defined(impl.collect?.(expr, free), 'collect');
          }
        }
        if (expr.key !== was.key) continue;
      }
      break;
    }
    break;
  }
  return undefined;
}

/** Match ordered noncommutative factors; a wildcard consumes a nonempty interval. */
function noncommutativeMatches(p: Mul, e: Expr, d: Dict, old: boolean): Dict | undefined {
  const split = (a: Expr): [Expr, Expr[]] => {
    const factors = a instanceof Mul ? a.args : [a];
    return [mul(...factors.filter((f) => f.isCommutative)), factors.filter((f) => !f.isCommutative).flatMap((f) =>
      f instanceof Pow && f.exp instanceof Rational && f.exp.isInteger && f.exp.isPositive ? Array.from({ length: Number(f.exp.p) }, () => f.base) : [f])];
  };
  const [pc, nodes] = split(p);
  const [ec, targets] = split(e);
  const initial = matchesImpl(pc, ec, d, old);
  if (!initial) return undefined;
  const visit = (i: number, j: number, bindings: Dict): Dict | undefined => {
    if (i === nodes.length) return j === targets.length ? bindings : undefined;
    const node = at(nodes, i);
    const end = node instanceof Wild ? targets.length - (nodes.length - i - 1) : j + 1;
    for (let k = j + 1; k <= end && k <= targets.length; k++) {
      const next = matchesImpl(applyD(node, bindings), mul(...targets.slice(j, k)), bindings, old);
      if (next) {
        const result = visit(i + 1, k, next);
        if (result) return result;
      }
    }
    return undefined;
  };
  return visit(0, 0, initial);
}

function matchesImpl(p: Expr, e: Expr, d: Dict, old: boolean): Dict | undefined {
  if (p instanceof Wild) return wildMatches(p, e, d);
  if (e instanceof ExtensionExpr && e.name === 'Tuple' && (p instanceof Add || p instanceof Mul || p instanceof Pow)) return undefined;
  if (p instanceof Mul) {
    if (p.isCommutative !== e.isCommutative) return undefined;
    if (!p.isCommutative) return noncommutativeMatches(p, e, d, old);
  }
  if (p instanceof Add || p instanceof Mul) return commutativeMatches(p, e, d, old);
  if (p instanceof Pow && !isExpPow(p)) return powMatches(p, e, d, old);
  if (p.args.length === 0) return p.key === e.key ? copy(d) : undefined;
  return basicMatches(p, e, d, old);
}

/** Collect the Wild atoms of a pattern. */
function wilds(p: Expr, out = new Map<string, Wild>()): Map<string, Wild> {
  if (p instanceof Wild) out.set(p.key, p);
  p.args.forEach((a) => wilds(a, out));
  return out;
}

/**
 * Match `expr` against `pattern` (SymPy Basic.match). Returns a map from
 * each Wild to its value, or undefined when there is no match.
 */
export function match(exprIn: ExprLike, patternIn: ExprLike, opts: { old?: boolean } = {}): Map<Sym, Expr> | undefined {
  const expr = sympify(exprIn);
  const pattern = sympify(patternIn);
  const old = opts.old ?? false;
  // SymPy 1.14 Basic.match is pattern.matches(expr): Wilds that the match does not need stay unassigned
  const m = matchesImpl(pattern, expr, new Map(), old);
  if (!m) return undefined;
  return new Map([...m.values()].map(([k, v]) => [k, v] as const));
}

// ---------------------------------------------------------------------------
// replace / find
// ---------------------------------------------------------------------------

function containsWildFunction(e: Expr): boolean {
  return e instanceof WildFunction || e.args.some(containsWildFunction);
}

/** The match of a pattern query: the node's own matching (matchesSelf) or the matching of Wilds. */
function patternMatch(e: Expr, pattern: Expr): ReadonlyMap<Expr, Expr> | undefined {
  const own = pattern instanceof ExtensionExpr ? pattern.matchesSelf(e) : undefined;
  if (own !== undefined) return own === false ? undefined : own;
  if (wilds(pattern).size === 0 && !containsWildFunction(pattern)) {
    return pattern.key === e.key ? new Map() : undefined;
  }
  return match(e, pattern);
}

/** A query for replace/find/atoms: a function name, a node class name, a pattern or a predicate. */
export type Query = { fn: string } | { type: string } | Expr | ((e: Expr) => boolean);
/** The replacement: a function name, a node class name, an expression or a callback. */
export type Replacement = { fn: string } | { type: string } | Expr | ((...args: Expr[]) => Expr);

/** SymPy class name test (isinstance) for a few core classes. */
/** SymPy relational classes and their operators. */
const REL_TYPES: Readonly<Record<string, RelOp>> = {
  Equality: 'Eq', Unequality: 'Ne', LessThan: 'Le', StrictLessThan: 'Lt', GreaterThan: 'Ge', StrictGreaterThan: 'Gt',
};

export function isInstance(e: Expr, type: string): boolean {
  switch (type) {
    case 'Add':
      return isAddLike(e);
    case 'Mul':
      return isMulLike(e);
    case 'Pow':
      return e instanceof Pow && !isExpPow(e);
    case 'Symbol':
      return e instanceof Sym && !(e instanceof Wild);
    case 'Wild':
      return e instanceof Wild;
    case 'Dummy':
      return e instanceof Dummy;
    case 'Number':
      return e instanceof Rational || e instanceof Float || e instanceof Special;
    case 'Integer':
      return e instanceof Rational && e.isInteger;
    case 'Rational':
      return e instanceof Rational;
    case 'Float':
      return e instanceof Float;
    case 'NumberSymbol':
      return e instanceof Constant && e.name !== 'I';
    case 'ImaginaryUnit':
    case 'I':
      return e instanceof Constant && e.name === 'I';
    case 'Function':
      return e instanceof Fn || e instanceof UndefFn || isExpPow(e);
    case 'AppliedUndef':
      return e instanceof UndefFn;
    case 'Derivative':
      return e instanceof Derivative;
    case 'Sum':
    case 'Product':
      return e instanceof Concrete && e.kind2 === type;
    case 'Atom':
      return e.args.length === 0;
    case 'Expr':
    case 'Basic':
      return true;
    case 'exp':
      return isExpPow(e);
    case 'Relational':
      return e instanceof Rel;
  }
  const op = REL_TYPES[type];
  if (op !== undefined) return e instanceof Rel && e.op === op;
  return e.kind === type;
}

/** Does the node apply the named function (SymPy FunctionClass)? */
export function isFunctionOf(e: Expr, name: string): boolean {
  if (name === 'exp') return isExpPow(e);
  if (name === 'sqrt') return e instanceof Pow && e.exp instanceof Rational && e.exp.p === 1n && e.exp.q === 2n;
  const n = name === 'Abs' ? 'abs' : name;
  return (e instanceof Fn && e.name === n) || (e instanceof UndefFn && e.name === name);
}

/** A class of nodes for {@link walk}: a function name, a node class name or a predicate. */
export type WalkTarget = { fn: string } | { type: string } | ((e: Expr) => boolean);

/**
 * Iterate through the nodes that belong to the target classes, each before its arguments;
 * the arguments of a node outside the classes are not traversed.
 *
 * @param eIn - The root of the traversal.
 * @param target - The classes of the nodes that are yielded and descended into.
 * @returns The traversed nodes in preorder.
 * @see SymPy `sympy.core.traversal.walk`
 * @example
 * ```ts
 * import { ex, walk } from '@symjs/symjs';
 *
 * [...walk(ex`Min(x, Max(y, Min(1, z)))`, { fn: 'Min' })]; // => [Min(x, Max(y, Min(1, z)))]
 * [...walk(ex`Min(x, Max(y, Min(1, z)))`, { fn: 'Min' }, { fn: 'Max' })]; // => [Min(x, Max(y, Min(1, z))), Max(y, Min(1, z)), Min(1, z)]
 * ```
 */
export function* walk(eIn: ExprLike, ...target: WalkTarget[]): Generator<Expr> {
  const e = sympify(eIn);
  const selected = target.some((t) => (typeof t === 'function' ? t(e) : 'fn' in t ? isFunctionOf(e, t.fn) : isInstance(e, t.type)));
  if (!selected) return;
  yield e;
  for (const a of e.args) yield* walk(a, ...target);
}

function fnArgs(e: Expr): Expr[] {
  return e instanceof Pow && isExpPow(e) ? [e.exp] : [...e.args];
}

function replaceBottomUp(e: Expr, f: (e: Expr) => Expr, simultaneous: boolean): Expr {
  if (!e.args.length) return f(e);
  const args = e.args.map((a) => replaceBottomUp(a, f, simultaneous));
  const changed = args.map((a, i) => a.key !== at(e.args, i).key);
  if (!changed.some(Boolean)) return f(e);
  const node = e instanceof Order && impl.rebuildOrder ? impl.rebuildOrder(args) : rebuild(e, args);
  if (simultaneous && e.args.some((a, i) => changed[i] === true && node.key === a.key)) return node;
  return f(node);
}

/**
 * Replace matching subexpressions (SymPy Basic.replace), bottom-up.
 * With `map` returns the replaced subexpressions as well.
 *
 * @param exprIn - The input expression.
 * @param query - The pattern, function name, class or predicate to match.
 * @param value - The replacement expression, head or callback.
 * @param opts - `exact` restricts matching, `map` returns the replacements, and `simultaneous` controls revisiting them. `apply` and `applyType` build replacement heads.
 * @returns The transformed expression, with replacement pairs when requested.
 * @throws TypeError when the replacement is incompatible with the query.
 * @see SymPy `sympy.core.basic.Basic.replace`
 * @example
 * ```ts
 * import { ex, replace } from '@symjs/symjs';
 *
 * replace(ex`Heaviside(x, 1/2) + 1`, ex`Heaviside(x, 1/2)`, ex`Heaviside(x, 1)`); // => Heaviside(x, 1) + 1
 * ```
 */
export function replace(
  exprIn: ExprLike,
  query: Query,
  value: Replacement,
  opts: { exact?: boolean; map?: boolean; simultaneous?: boolean; apply?: (name: string, args: Expr[]) => Expr; applyType?: (type: string, args: Expr[]) => Expr } = {},
): Expr | [Expr, Map<Expr, Expr>] {
  const expr = sympify(exprIn);
  const callFn = (name: string, args: Expr[]): Expr => {
    if (!opts.apply) throw new TypeError('replace: no function constructor');
    return opts.apply(name, args);
  };
  const callType = (type: string, args: Expr[]): Expr => {
    if (type === 'Add') return add(...args);
    if (type === 'Mul') return mul(...args);
    if (type === 'Pow') return pow(at(args, 0), at(args, 1));
    if (!opts.applyType) throw new TypeError('replace: no type constructor');
    return opts.applyType(type, args);
  };
  // the rule gives the replacement of a node, or undefined when the query does not select it
  let rule: (e: Expr) => Expr | undefined;
  if (query instanceof Expr) {
    // pattern query: the replacement sees the values of the Wilds
    const exact = opts.exact ?? wilds(query).size > 1;
    const allNonZero = (r: ReadonlyMap<Expr, Expr>) => [...r.values()].every((x) => !(x instanceof Rational && x.isZero));
    let v: (m: ReadonlyMap<Expr, Expr>) => Expr;
    if (value instanceof Expr) v = (m) => impl.subs(value, new Map([...m]));
    else if (typeof value === 'function') {
      // keyword call: values ordered like the Wilds in the pattern (a Wild the match leaves unassigned gets 0)
      const order = [...wilds(query).values()];
      v = (m) => value(...order.map((w) => [...m].find(([k]) => k.key === w.key)?.[1] ?? S.Zero));
    } else throw new TypeError('replace: unsupported replacement');
    rule = (e) => {
      const m = patternMatch(e, query);
      if (!m) return undefined;
      return exact && !allNonZero(m) ? e : v(m);
    };
  } else {
    let test: (e: Expr) => boolean;
    let v: (e: Expr) => Expr;
    if (typeof query === 'function') {
      // predicate query: the replacement sees the node
      test = query;
      if (typeof value === 'function') v = (e) => value(e);
      else if (value instanceof Expr) v = () => value;
      else throw new TypeError('replace: unsupported replacement');
    } else {
      // class query: the replacement is applied to the arguments
      test = 'fn' in query ? (e) => isFunctionOf(e, query.fn) : (e) => isInstance(e, query.type);
      if (value instanceof Expr) v = () => value;
      else if (typeof value === 'function') v = (e) => value(...fnArgs(e));
      else if ('fn' in value) v = (e) => callFn(value.fn, fnArgs(e));
      else v = (e) => callType(value.type, fnArgs(e));
    }
    rule = (e) => (test(e) ? v(e) : undefined);
  }
  const mapping = new ExprMap<Expr>();
  const rv = replaceBottomUp(expr, (e) => {
    const nv = rule(e);
    if (nv !== undefined && nv.key !== e.key) {
      if (opts.map) mapping.set(e, nv);
      return nv;
    }
    return e;
  }, opts.simultaneous !== false);
  return opts.map ? [rv, mapping] : rv;
}

/** All subexpressions satisfying the query (SymPy Basic.find). */
/**
 * The number of subexpressions (with repetition) matching the query.
 *
 * @param exprIn - The input expression.
 * @param query - The pattern, function name, class or predicate to match.
 * @returns The number of matching occurrences.
 * @see SymPy `sympy.core.basic.Basic.count`
 */
export function count(exprIn: ExprLike, query: Query): number {
  const expr = sympify(exprIn);
  const q: (e: Expr) => boolean =
    typeof query === 'function'
      ? query
      : query instanceof Expr
        ? (e) => patternMatch(e, query) !== undefined
        : 'fn' in query
          ? (e) => isFunctionOf(e, query.fn)
          : (e) => isInstance(e, query.type);
  let n = 0;
  const walk = (e: Expr) => {
    if (q(e)) n++;
    e.args.forEach(walk);
  };
  walk(expr);
  return n;
}

/**
 * Finds matching subexpressions, or looks up a free symbol by name in an equation.
 *
 * @param name - The symbolic name or names.
 * @param equation - The expression whose free symbols are searched.
 * @param exprIn - The input expression.
 * @param query - The pattern, function name, class or predicate to match.
 * @returns The matching subexpressions, or the unique symbol in a name lookup.
 * @throws RangeError when the name does not identify exactly one free symbol.
 * @throws TypeError when a name lookup is attempted without an expression.
 * @see SymPy `sympy.core.basic.Basic.find`
 */
export function find(name: string, equation: Expr): Sym;
export function find(exprIn: ExprLike, query: Query): Expr[];
export function find(exprIn: ExprLike | string, query: Query): Expr[] | Sym {
  if (typeof exprIn === 'string') {
    if (!(query instanceof Expr)) throw new TypeError('an equation is required for symbol-name lookup');
    const matches = [...query.freeSymbols()].filter((s): s is Sym => s instanceof Sym && s.name === exprIn);
    if (matches.length !== 1) throw new RangeError(matches.length ? `ambiguous ${exprIn}` : `could not find ${exprIn}`);
    return first(matches);
  }
  const expr = sympify(exprIn);
  const q: (e: Expr) => boolean =
    typeof query === 'function'
      ? query
      : query instanceof Expr
        ? (e) => patternMatch(e, query) !== undefined
        : 'fn' in query
          ? (e) => isFunctionOf(e, query.fn)
          : (e) => isInstance(e, query.type);
  const out = new Map<string, Expr>();
  const go = (e: Expr) => {
    if (q(e)) out.set(e.key, e);
    (e instanceof ExtensionExpr ? e.searchArgs() : e.args).forEach(go);
  };
  go(expr);
  return [...out.values()];
}

// ---------------------------------------------------------------------------
// count_ops
// ---------------------------------------------------------------------------

/** What count_ops counts: an expression, or a list, set or map of them; `null` and booleans have no operations. */
export type CountOpsInput = ExprLike | boolean | null | readonly CountOpsInput[] | ReadonlySet<CountOpsInput> | ReadonlyMap<CountOpsInput, CountOpsInput>;

/**
 * Counts operations under their SymPy names.
 *
 * @param exprIn - The expression to inspect, or a list, set or map (its keys and values) of expressions.
 * @returns The multiplicity of each operation in the expression.
 * @see SymPy `sympy.core.function.count_ops`
 * @example
 * ```ts
 * import { countOpsMap, ex } from '@symjs/symjs';
 *
 * countOpsMap([ex`x + 2`, ex`sin(x)`, null, true]); // => {ADD: 1, SIN: 1}
 * ```
 */
export function countOpsMap(exprIn: CountOpsInput): Map<string, number> {
  const ops = new Map<string, number>();
  const bump = (k: string, n = 1) => ops.set(k, (ops.get(k) ?? 0) + n);
  if (exprIn === null || typeof exprIn === 'boolean') return ops;
  if (!(exprIn instanceof Expr) && typeof exprIn === 'object') {
    const items: readonly CountOpsInput[] = exprIn instanceof Map ? [...exprIn].flat() : [...exprIn];
    for (const item of items) {
      for (const [name, count] of countOpsMap(item)) bump(name, count);
    }
    return ops;
  }
  const root = sympify(exprIn);
  if (root instanceof BasicNode && (root.name === 'Basic' || root.name === 'Atom')) {
    // In a Basic tree SymPy counts each non-leaf head, including containers.
    const pending: Expr[] = [root];
    while (pending.length) {
      const node = defined(pending.pop());
      if (!node.args.length) continue;
      if (node instanceof BoolOp) {
        if (node.args.length > 1) bump(node.op.toUpperCase(), node.args.length - 1);
      } else {
        const [, , name] = expectType(classKey(node), (key): key is [number, number, string] => Array.isArray(key), 'class key');
        bump(name.toUpperCase());
      }
      pending.push(...node.args);
    }
    return ops;
  }
  if (root instanceof Rel || root instanceof BoolOp) {
    bump(root.op.toUpperCase());
    for (const arg of root.args) {
      for (const [name, count] of countOpsMap(arg)) bump(name, count);
    }
    return ops;
  }
  const args: Expr[] = [root];
  while (args.length) {
    let a = defined(args.pop());
    if (a instanceof Rational) {
      if (!a.isOne) {
        if (a.p < 0n) bump('NEG');
        if (a.q !== 1n) bump('DIV');
      }
      continue;
    }
    // SymPy a.is_Mul or a.is_MatMul, a.is_Add or a.is_MatAdd
    if (isMulLike(a)) {
      if (coeffIsNeg(a)) {
        bump('NEG');
        const rest = a.args.slice(1);
        const negOne = a.args[0] instanceof Rational && a.args[0].p === -1n && a.args[0].q === 1n;
        a = !negOne ? mul(-1, a) : a instanceof ExtensionExpr ? (rest.length === 1 ? first(rest) : a.withArgs(rest)) : newRaw(false, rest);
      }
      const [n, dd] = defined(impl.fraction?.(a), 'fraction');
      // a negative numerator was made positive above (the coefficient of a product carries the sign)
      if (n instanceof Rational && n.isInteger) {
        bump('DIV');
        args.push(dd);
        continue;
      } else if (!(dd instanceof Rational && dd.isOne)) {
        if (!(dd instanceof Rational && dd.isInteger)) args.push(dd);
        bump('DIV');
        args.push(n);
        continue;
      }
    } else if (isAddLike(a)) {
      let negs = 0;
      a.args.forEach((ai, i) => {
        if (coeffIsNeg(ai)) {
          negs++;
          args.push(mul(-1, ai));
          if (i > 0) bump('SUB');
        } else {
          args.push(ai);
          if (i > 0) bump('ADD');
        }
      });
      if (negs === a.args.length) bump('NEG');
      else if (coeffIsNeg(first(a.args))) {
        bump('SUB');
        bump('ADD', -1);
      }
      continue;
    }
    if (a instanceof Pow && a.exp instanceof Rational && a.exp.p === -1n && a.exp.q === 1n) {
      bump('DIV');
      args.push(a.base);
      continue;
    }
    if (a instanceof Constant && a.name === 'E') {
      bump('EXP');
      continue;
    }
    if (a instanceof Pow && isExpPow(a)) {
      bump('EXP');
      args.push(a.exp);
      continue;
    }
    // SymPy counts a Mul or a LatticeOp (Max, Min) once per argument after the first
    if (isMulLike(a)) bump(a instanceof ExtensionExpr ? a.name.toUpperCase() : 'MUL', a.args.length - 1);
    else if (a instanceof Fn && (a.name === 'Max' || a.name === 'Min')) bump(a.name.toUpperCase(), a.args.length - 1);
    else if (a instanceof ExtensionExpr && a.name === 'ITE') bump('ITE');
    // and a Pow, a function, a Derivative, an Integral or a Sum (not a Product) once
    else if (a.args.length && (a instanceof Pow || a instanceof Fn || a instanceof UndefFn || a instanceof Derivative || a instanceof Integral || (a instanceof Concrete && a.kind2 === 'Sum'))) {
      const name =
        a instanceof Pow
          ? 'POW'
          : a instanceof Fn
            ? sympyName(a.name).toUpperCase()
            : a instanceof UndefFn
              ? `FUNC_${a.name.toUpperCase()}`
              : a instanceof Derivative
                ? 'DERIVATIVE'
                : a instanceof Integral
                  ? 'INTEGRAL'
                  : 'SUM';
      bump(name);
    }
    if (!(a instanceof Sym)) args.push(...a.args);
  }
  for (const [k, n] of [...ops]) if (n === 0) ops.delete(k);
  return ops;
}

const sympyName = (n: string): string => ({ abs: 'Abs', ff: 'FallingFactorial', rf: 'RisingFactorial' })[n] ?? n;

/**
 * The total number of operations; with
 * `{ visual: true }` the operations as an expression such as 2*ADD + SIN.
 *
 * @param exprIn - The input expression, or a list, set or map (its keys and values) of expressions.
 * @param opts - `visual` returns a symbolic sum of operation names.
 * @returns The operation count or its symbolic decomposition.
 * @see SymPy `sympy.core.function.count_ops`
 * @example
 * ```ts
 * import { countOps, ex } from '@symjs/symjs';
 *
 * countOps(ex`x + y*z`, { visual: true }); // => ADD + MUL
 * countOps([ex`x`, ex`sin(x)`, null, true, ex`x + 2`]); // => 2
 * countOps(new Map([[ex`x`, ex`sin(x)`], [ex`x + 2`, ex`y + 1`]]), { visual: true }); // => 2*ADD + SIN
 * ```
 */
export function countOps(exprIn: CountOpsInput, opts?: { visual?: false }): number;
export function countOps(exprIn: CountOpsInput, opts: { visual: true }): Expr;
export function countOps(exprIn: CountOpsInput, opts: { visual?: boolean } = {}): number | Expr {
  if (opts.visual) return countOpsVisual(exprIn);
  let n = 0;
  for (const v of countOpsMap(exprIn).values()) n += v;
  return n;
}

/**
 * Counts operations by type and expresses the counts symbolically, as in `2*ADD + SIN`.
 *
 * @param exprIn - The input expression, or a list, set or map (its keys and values) of expressions.
 * @returns The symbolic sum of the operation names.
 * @see SymPy `sympy.core.function.count_ops`
 */
export function countOpsVisual(exprIn: CountOpsInput): Expr {
  const terms = [...countOpsMap(exprIn)].map(([k, v]) => mul(v, new Sym(k)));
  return add(...terms);
}
impl.ordered = ordered;
impl.compareSortKey = (a, b) => compareKeys(sortKey(a), sortKey(b));
impl.match = (e, pattern) => match(e, pattern);
