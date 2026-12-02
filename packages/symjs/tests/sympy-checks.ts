// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file The helper functions of SymPy's test modules, written with the public symjs API, for the tests
 * generated from SymPy's unit tests (`*.corpus.test.ts`).
 *
 * A SymPy test often checks a result through a function of its own test module (`can_do` of
 * test_hyperexpand, `_pivots` of test_rref). The replay calls these functions, so the generated test
 * makes the same check. Random draws of a helper are passed in as the values SymPy drew.
 */

import * as sj from '../src';
import * as plotting from '../src/plotting';
import { pyStr } from './sympy-str';

/** Substitution pairs, as SymPy's `subs({a: v, ...})`. */
export type Pairs = readonly (readonly [sj.Expr, sj.Expr])[];

/** The expression or one of its subexpressions is an instance of the class (SymPy `expr.has(cls)`). */
function hasInstance(e: sj.Expr, cls: abstract new (...args: never[]) => unknown): boolean {
  return e instanceof cls || e.args.some((a) => hasInstance(a, cls));
}

/**
 * SymPy's `_test_args` for a predicate: `Q.real.func(*Q.real.args) == Q.real`. A symjs predicate has no arguments, so it
 * is rebuilt from its name: a predicate of `Q` is the same object, and a user predicate (SymPy `Predicate('test')`, which
 * compares by name) applies as the rebuilt one does.
 */
export function rebuildsPredicate(p: sj.Predicate): boolean {
  if (sj.predicateNamed(p.predicateName) === p) return true;
  const d = sj.Dummy('d');
  return sj.Predicate(p.predicateName)(d).equals(p(d));
}

/** Python's `isinstance(value, classes)` (SymPy `expr.func == Mul`, `expr.is_Piecewise`, `isinstance(r, Piecewise)`). */
export function isInstanceOf(value: unknown, ...classes: Function[]): boolean {
  return classes.some((cls) => value instanceof cls);
}

/** Python's `a == b` of two expressions: structural equality, or the same tree (`srepr`). */
export function sameTree(a: sj.Expr, b: sj.Expr): boolean {
  return a.equals(b) || sj.srepr(a) === sj.srepr(b);
}

/** A pattern of `pyHas` that selects the nodes of a class (SymPy `expr.has(ImageSet)`). */
export interface ClassPattern {
  readonly instanceOf: abstract new (...args: never[]) => unknown;
}

/**
 * SymPy `expr.has(*patterns)` of one or more expressions (the entries of a matrix, a polynomial and its
 * generators): a pattern expression occurs in one of them, or a node that the query (a function name, a
 * node type) or the class selects.
 */
export function pyHas(exprs: readonly sj.Expr[], patterns: readonly (sj.Query | ClassPattern)[]): boolean {
  return patterns.some((p) => exprs.some((e) => {
    if (p instanceof sj.Expr) return e.has(p);
    if (typeof p === 'object' && 'instanceOf' in p) return hasInstance(e, p.instanceOf);
    return sj.find(e, p).length > 0;
  }));
}

/** `f` and `g` agree at `z = point` after the substitutions (SymPy `verify_numerically` at a recorded point). */
export function agreeAt(f: sj.Expr, g: sj.Expr, z: sj.Expr, values: Pairs, point: sj.Expr, tol: number): boolean {
  const valueAt = (e: sj.Expr): sj.Expr => sj.evalf(sj.subs(sj.subs(e, values), [[z, point]]));
  return sj.comp(valueAt(f), valueAt(g), tol);
}

/**
 * test_hyperexpand's `can_do(ap, bq)`: hyperexpand removes the hypergeometric function, and the
 * expansion (with `exp_polar` read as `exp`) agrees with `hyper(ap, bq, z)` at the point that SymPy drew,
 * after its random parameters take the values it drew.
 */
export function hyperexpandNumerically(ap: readonly sj.ExprLike[], bq: readonly sj.ExprLike[], z: sj.Expr, values: Pairs, point: sj.Expr, tol: number): boolean {
  const h = sj.hyper(ap, bq, z);
  const expanded = sj.hyperexpand(h);
  if (hasInstance(expanded, sj.Hyper)) return false;
  const unbranched = sj.replace(expanded, { fn: 'exp_polar' }, { fn: 'exp' }, { apply: (_name, [x]) => sj.exp(x ?? sj.S.Zero) });
  if (!(unbranched instanceof sj.Expr)) return false;
  return agreeAt(h, unbranched, z, values, point, tol);
}

/** test_hyperexpand's `can_do(ap, bq, numerical=False)`: hyperexpand removes the hypergeometric function. */
export function hyperexpandsWithoutHyper(ap: readonly sj.ExprLike[], bq: readonly sj.ExprLike[], z: sj.Expr): boolean {
  return !hasInstance(sj.hyperexpand(sj.hyper(ap, bq, z)), sj.Hyper);
}

/** test_hyperexpand's `can_do_meijer(a1, a2, b1, b2, numeric=False)`: hyperexpand removes the Meijer G-function. */
export function meijergExpandsWithoutMeijerg(a1: readonly sj.ExprLike[], a2: readonly sj.ExprLike[], b1: readonly sj.ExprLike[], b2: readonly sj.ExprLike[], z: sj.Expr): boolean {
  return !hasInstance(sj.hyperexpand(sj.meijerg(a1, a2, b1, b2, z)), sj.MeijerG);
}

/**
 * test_hyperexpand's `can_do_meijer(a1, a2, b1, b2)`: hyperexpand removes the Meijer G-function, and the
 * expansion, unpolarified as the helper does, agrees with `meijerg(a1, a2, b1, b2, z)` at the point that
 * SymPy drew, after its random parameters take the values it drew.
 */
export function meijergExpandNumerically(a1: readonly sj.ExprLike[], a2: readonly sj.ExprLike[], b1: readonly sj.ExprLike[], b2: readonly sj.ExprLike[], z: sj.Expr, values: Pairs, point: sj.Expr, tol: number): boolean {
  const g = sj.meijerg(a1, a2, b1, b2, z);
  const expanded = sj.hyperexpand(g);
  if (hasInstance(expanded, sj.MeijerG)) return false;
  const r = sj.unpolarify(sj.expand(expanded, { force: true, power_base: true, power_exp: false, mul: false, log: false, multinomial: false, basic: false }));
  return agreeAt(g, r, z, values, point, tol);
}

/**
 * test_hyperexpand's `u(an, ap, bm, bq)` of test_meijerg_confluence: the partial expansion (allowing hyper)
 * leaves no Meijer G-function, or is the three-branch Piecewise, and agrees with G at the drawn point.
 */
export function meijergConfluenceNumerically(an: readonly sj.ExprLike[], ap: readonly sj.ExprLike[], bm: readonly sj.ExprLike[], bq: readonly sj.ExprLike[], z: sj.Expr, values: Pairs, point: sj.Expr, tol: number): boolean {
  const g = sj.meijerg(an, ap, bm, bq, z);
  const expanded = sj.hyperexpand(g, { allowHyper: true });
  if (hasInstance(expanded, sj.MeijerG) && !(expanded instanceof sj.Piecewise && expanded.pairs.length === 3)) return false;
  return agreeAt(g, expanded, z, values, point, tol);
}

/**
 * test_hyperexpand's `t(m, a, b)` of test_meijerg_confluence: the expansion of `g` is
 * `Piecewise((a, |z| < 1), (b, |1/z| < 1), (g, True))` (compared by printed form, as the operands keep their
 * unevaluated trees), and its branches agree with `a` and `b` at the drawn point `z0` and at `1/z0`.
 */
export function meijergConfluenceBranches(g: sj.Expr, a: sj.Expr, b: sj.Expr, z: sj.Expr, z0: sj.Expr): boolean {
  const expanded = sj.hyperexpand(g);
  const expected = sj.Piecewise([a, sj.Lt(sj.Abs(z), 1)], [b, sj.Lt(sj.Abs(sj.pow(z, -1)), 1)], [g, sj.S.true]);
  const same = (p: unknown, q: unknown): boolean => String(p) === String(q);
  if (!(expanded instanceof sj.Piecewise) || !same(expanded, expected)) return false;
  if (!(same(expanded.pairs[0]?.[0], a) && same(expanded.pairs[1]?.[0], b))) return false;
  const distance = (p: sj.Expr, q: sj.Expr, value: sj.Expr): number =>
    sj.evalf(sj.Abs(sj.evalf(sj.subs(p, [[z, value]])).sub(sj.evalf(sj.subs(q, [[z, value]]))))).toNumber();
  return distance(expanded, a, z0) <= 1e-10 && distance(expanded, b, sj.pow(z0, -1)) <= 1e-10;
}

/**
 * The complex value a lambdified function returned lies within `tolerance` of the reference `[re, im]`
 * (SymPy's tests compare the numerical results of `lambdify` with `abs(f(x) - reference) < tolerance`).
 */
export function complexClose(value: sj.LambdifyValue, reference: readonly [number, number], tolerance: number): boolean {
  const z = typeof value === 'number' ? { re: value, im: 0 } : value;
  if (typeof z !== 'object' || !('re' in z) || typeof z.re !== 'number' || typeof z.im !== 'number') throw new TypeError('expected a number');
  return Math.hypot(z.re - reference[0], z.im - reference[1]) < tolerance;
}

/**
 * test_polyroots' `_check(roots)`, the invariant of `Poly.all_roots()`: the real roots come first and in
 * order, and each further root is followed by itself or its conjugate.
 */
export function allRootsInvariant(roots: readonly sj.Expr[]): boolean {
  const nreal = roots.filter((r) => sj.isReal(r) === true).length;
  for (let i = 1; i < nreal; i++) {
    const out = sj.Lt(at(roots, i), at(roots, i - 1));
    if (out !== sj.S.false && out !== sj.S.true) throw new TypeError('cannot determine truth value of Relational');
    if (out === sj.S.true) throw new RangeError('the real roots are not sorted');
  }
  for (let i = nreal; i < roots.length; i += 2) {
    const r = at(roots, i), next = roots[i + 1];
    if (next === undefined) throw new RangeError('list index out of range');
    if (!(sameTree(next, r) || sameTree(next, sj.conjugate(r)))) return false;
  }
  return true;
}

/**
 * SymPy `all_close(a, b, rtol, atol)` (sympy.core.numbers): the expressions have the same structure and
 * their numbers agree within `atol + rtol*|b|`.
 */
export function allClose(a: sj.Expr, b: sj.Expr, rtol = 1e-5, atol = 1e-8): boolean {
  const numeric = (v: sj.Expr): v is sj.Rational | sj.Float => v instanceof sj.Rational || v instanceof sj.Float;
  const close = (x: sj.Expr, y: sj.Expr) => numeric(x) && numeric(y) && Math.abs(x.toNumber() - y.toNumber()) <= atol + rtol * Math.abs(y.toNumber());
  const recur = (x: sj.Expr, y: sj.Expr) => allClose(x, y, rtol, atol);
  if (a.equals(b)) return true;
  if (numeric(a) || numeric(b)) return close(a, b);
  if (a instanceof sj.Mul || b instanceof sj.Mul) {
    const [ac, af] = sj.asCoeffMul(a, [], false), [bc, bf] = sj.asCoeffMul(b, [], false);
    if (!close(ac, bc)) return false;
    const unmatched = bf.filter(y => !af.some(x => x.equals(y)));
    for (const x of af.filter(v => !bf.some(y => v.equals(y)))) {
      const [base, power] = x.asBaseExp();
      const i = unmatched.findIndex(y => {
        const [other, exponent] = y.asBaseExp();
        return recur(base, other) && recur(power, exponent);
      });
      if (i < 0) return false;
      unmatched.splice(i, 1);
    }
    return unmatched.length === 0;
  }
  if (a instanceof sj.Add || b instanceof sj.Add) {
    const left = sj.asCoefficientsDict(a), right = sj.asCoefficientsDict(b);
    if (!close(left.get(sj.S.One) ?? sj.S.Zero, right.get(sj.S.One) ?? sj.S.Zero)) return false;
    const residual = [...right].filter(([key]) => !key.equals(sj.S.One));
    for (const [key, coeff] of left) {
      if (key.equals(sj.S.One)) continue;
      const i = residual.findIndex(([k]) => key.equals(k) || recur(key, k));
      if (i < 0 || !close(coeff, at(residual, i)[1])) return false;
      residual.splice(i, 1);
    }
    return residual.length === 0;
  }
  return a.args.length > 0 && sj.funcName(a) === sj.funcName(b) && a.args.length === b.args.length
    && a.args.every((arg, i) => recur(arg, at(b.args, i)));
}

// ---- Python builtins and lambdas that SymPy's doctests pass as callbacks

/** Python `len` of a string or a list. */
export function len(x: string | readonly unknown[]): number {
  return x.length;
}

/** Python `operator.ge` of two numbers. */
export function ge(a: number, b: number): boolean {
  return a >= b;
}

/** `lambda x: x % 2` of a Python int. */
export function modTwo(x: number): number {
  return ((x % 2) + 2) % 2;
}

/** `lambda v: -v` of a Python int. */
export function negative(v: number): number {
  return -v;
}

/** `lambda x: x.is_rational` as a binary key: an expression whose rationality is unknown is not selected. */
export function isRationalKey(x: sj.Expr): boolean {
  return sj.isRational(x) === true;
}

/** `lambda x: x + 1` (sympy.core.rules: `add1 = Transform(lambda x: x + 1)`). */
export function addOne(x: sj.ExprLike): sj.Expr {
  return sj.add(x, 1);
}

/** `lambda x: x % 2 == 1` (sympy.core.rules: the filter of `add1_odd`). */
export function isOdd(x: sj.ExprLike): boolean {
  return sj.Mod(x, 2).equals(1);
}

/** `(c for c in s)`: a generator of the characters of a string. */
export function* charGenerator(s: string): Generator<string, void, undefined> {
  yield* s;
}

/** mpmath `bitcount` (sympy.core.sympify: `exec('from sympy.core.evalf import bitcount', ns)`): the number of bits of |n|. */
export function bitcount(n: sj.Expr): number {
  if (!(n instanceof sj.Rational) || n.q !== 1n) throw new TypeError('bitcount requires an integer');
  return (n.p < 0n ? -n.p : n.p).toString(2).length;
}

/**
 * Python's `'%.Ne' % x`, `'%.NE' % x` and `'%.Nf' % x` of a number (the exponent has at least two digits).
 */
export function pyNumberFormat(format: string, v: sj.Expr): string {
  const m = /^%(?:\.(\d+))?([eEf])$/.exec(format);
  if (!m || !v.isNumber) throw new TypeError(`Python format ${format} of ${sj.str(v)}`);
  const digits = Number(m[1] ?? '6');
  const x = v.toNumber();
  if (m[2] === 'f') return x.toFixed(digits);
  const s = x.toExponential(digits).replace(/e([+-])(\d)$/, (_m, sign: string, d: string) => `e${sign}0${d}`);
  return m[2] === 'E' ? s.toUpperCase() : s;
}

// ---- classes and functions that SymPy's doctests define

/** sympy.core.sympify: `class MyList1` whose `__iter__` yields 1, 2 and whose `_sympy_` returns `Matrix(self)`. */
export class MyList1 {
  *[Symbol.iterator](): Generator<number, void, undefined> {
    yield 1;
    yield 2;
  }
  [sj.sympifyMethod](): sj.Matrix {
    return sj.Matrix.of([...this].map((v) => [v]));
  }
}

/** sympy.core.sympify: `class MyList2` (iterating 1, 2) with `converter[MyList2] = lambda x: Matrix(x)`. */
export class MyList2 {
  *[Symbol.iterator](): Generator<number, void, undefined> {
    yield 1;
    yield 2;
  }
}
sj.converter.set(MyList2, (l: MyList2) => sj.Matrix.of([...l].map((v) => [v])));

/**
 * sympy.core.relational: `class MyBasic(Basic)` with `value = args[0]` and
 * `@dispatch(MyBasic, MyBasic) def _eval_is_eq(a, b): return is_eq(a.value, b.value)`.
 */
export class MyBasic extends sj.ExtensionExpr {
  constructor(arg: sj.ExprLike) {
    super('MyBasic', [sj.sympify(arg)]);
  }
  withArgs(args: readonly sj.Expr[]): sj.Expr {
    return new MyBasic(at(args, 0));
  }
  get value(): sj.Expr {
    return at(this.args, 0);
  }
}
sj.Q.eq.register([MyBasic, MyBasic], (a, b, assumptions) => sj.isEq(a.value, b.value, assumptions));

/**
 * sympy.core.relational: `class MyExpr(Expr)` with `value = args[0]` and
 * `@dispatch(MyExpr, MyExpr) def _eval_is_ge(a, b): return is_ge(a.value, b.value)`.
 */
export class MyExpr extends sj.ExtensionExpr {
  constructor(arg: sj.ExprLike) {
    super('MyExpr', [sj.sympify(arg)]);
  }
  withArgs(args: readonly sj.Expr[]): sj.Expr {
    return new MyExpr(at(args, 0));
  }
  get value(): sj.Expr {
    return at(this.args, 0);
  }
}
sj.Q.ge.register([MyExpr, MyExpr], (a, b, assumptions) => sj.isGe(a.value, b.value, assumptions));

/** sympy.utilities.iterables: `class MyOp(Basic): pass`. */
export class MyOp extends sj.BasicNode {
  constructor(...args: sj.ExprLike[]) {
    super(args.map((a) => sj.sympify(a)), 'MyOp');
  }
}

/**
 * sympy.printing.printer: `class ModOp(Mod)` whose `_latex(self, printer)` prints its arguments with
 * `printer._print`, the printer that prints the whole expression.
 */
export class ModOp extends sj.ExtensionExpr {
  constructor(a: sj.ExprLike, b: sj.ExprLike, name = 'ModOp') {
    super(name, [sj.sympify(a), sj.sympify(b)]);
  }
  withArgs(args: readonly sj.Expr[]): sj.Expr {
    return Reflect.construct(this.constructor, args);
  }
  /** The LaTeX of an argument: `printer._print(arg)`. */
  protected latexOf(arg: sj.Expr, print: (e: sj.Expr) => string): string {
    return print(arg);
  }
  override printLatex(print: (e: sj.Expr) => string): string {
    const [a, b] = this.args.map((arg) => this.latexOf(arg, print));
    return `\\operatorname{Mod}{\\left(${a}, ${b}\\right)}`;
  }
}

/** sympy.printing.printer: `ModOpModeWrong`, whose `_latex` calls `printer.doprint(arg)` (the mode is applied again). */
export class ModOpModeWrong extends ModOp {
  constructor(a: sj.ExprLike, b: sj.ExprLike) {
    super(a, b, 'ModOpModeWrong');
  }
  protected override latexOf(arg: sj.Expr): string {
    return sj.latex(arg, { mode: 'inline' });
  }
}

/** sympy.printing.printer: `ModOpNestedWrong`, whose `_latex` calls `str(arg)`. */
export class ModOpNestedWrong extends ModOp {
  constructor(a: sj.ExprLike, b: sj.ExprLike) {
    super(a, b, 'ModOpNestedWrong');
  }
  protected override latexOf(arg: sj.Expr): string {
    return sj.str(arg);
  }
}

/** sympy.printing.printer: `ModOpSettingsWrong`, whose `_latex` calls `LatexPrinter()._print(arg)` (the settings are lost). */
export class ModOpSettingsWrong extends ModOp {
  constructor(a: sj.ExprLike, b: sj.ExprLike) {
    super(a, b, 'ModOpSettingsWrong');
  }
  protected override latexOf(arg: sj.Expr): string {
    return sj.latex(arg, {});
  }
}

/**
 * sympy.assumptions.wrapper: `class MyAbs(Function)` whose `eval` asks `AssumptionsWrapper(x, assumptions)` and whose
 * `_eval_refine` evaluates again with the assumptions.
 */
export const MyAbs = sj.defineFunction('MyAbs', {
  nargs: 1,
  eval: (a) => (sj.isNonNegative(a) === true ? a : sj.isNegative(a) === true ? sj.neg(a) : undefined),
});

/**
 * sympy.assumptions.relation.binrel: `class MyRel(BinaryRelation)` with `name = "R"`, `is_reflexive = False`, `Q.R = MyRel()`
 * and `@Q.R.register(Number, Number) def _(n1, n2, assumptions): return ask(Q.zero(n1 - n2 - 1), assumptions)`.
 */
export const R: sj.Predicate = sj.BinaryRelation('R', (n1, n2, assumptions) => (sj.isNum(n1) && sj.isNum(n2) ? sj.ask(sj.Q.zero(sj.sub(sj.sub(n1, n2), 1)), assumptions) : 'unknown'), { isReflexive: false });

/**
 * sympy.utilities.memoization: `@recurrence_memo([1]) def factorial(n, prev): return n * prev[-1]` after the
 * doctest's calls `factorial(4)` and `factorial(3)`.
 */
export function memoizedFactorial(): sj.RecurrenceMemo<number> {
  const factorial = sj.recurrenceMemo([1])((n, prev) => n * at(prev, prev.length - 1));
  factorial(4);
  factorial(3);
  return factorial;
}

/** An operand of `dumeq`: an expression, a polynomial, or a tuple or list of operands. */
export type DumeqOperand = sj.Expr | sj.Poly | readonly DumeqOperand[];

/** The expression with the variables that its sets bind renamed to canonical dummies (SymPy `as_dummy`). */
function canonicalDummies(e: sj.Expr): sj.Expr {
  return e instanceof sj.ImageSet || e instanceof sj.ConditionSet || e instanceof sj.SetOp || e instanceof sj.SetExpressionNode ? e.asDummy() : e;
}

/**
 * test_solveset's `dumeq(i, j)` and test_apart_list's `dummy_eq(i, j)`: tuples and lists compare item by item
 * (over the shorter of the two, as `zip`), other values are equal (`i == j`) or equal up to the names of their
 * dummy symbols (`i.dummy_eq(j)`).
 */
export function dumeq(i: DumeqOperand, j: DumeqOperand): boolean {
  const sequence = (v: DumeqOperand): v is readonly DumeqOperand[] => Array.isArray(v);
  if (sequence(i)) {
    if (!sequence(j)) throw new TypeError('zip of a tuple and a value that is not a sequence');
    const n = Math.min(i.length, j.length);
    return i.slice(0, n).every((item, k) => dumeq(item, at(j, k)));
  }
  if (sequence(j)) return false;
  if (i instanceof sj.Poly) return i.eq(j);
  if (j instanceof sj.Poly) return false;
  return i.equals(j) || sj.dummyEq(canonicalDummies(i), canonicalDummies(j));
}

/** An `unrad` result or answer: the equation and its change of variables. */
export type UnradAnswer = readonly [sj.Expr, readonly sj.Expr[]];

/**
 * test_unrad1's `check(rv, ans)`: the changes of variables are both present or both absent. With one,
 * `s_check` names every Dummy of the equation as the test's `s` and compares the expanded equations up to
 * sign and the first two items of the changes of variables by their printed forms; without one, the
 * expanded equations are equal up to sign and the changes of variables are equal.
 */
export function unradCheck(rv: UnradAnswer, ans: UnradAnswer, s: sj.Dummy): boolean {
  const [equation, cover] = rv, [expected, expectedCover] = ans;
  if ((cover.length > 0) !== (expectedCover.length > 0)) return false;
  if (expectedCover.length === 0) {
    const e = sj.expand(equation), a = sj.expand(expected);
    return (e.equals(a) || e.equals(sj.neg(a))) && cover.length === 0;
  }
  const reps = sj.atoms(equation, sj.Dummy).map((d) => [d, s] as [sj.Expr, sj.Expr]);
  const named = (e: sj.Expr): sj.Expr => sj.subs(e, reps);
  const printed = (xs: readonly sj.Expr[]): string => `[${[at(xs, 0), at(xs, 1)].map((x) => sj.str(named(x))).join(', ')}]`;
  const left = sj.str(sj.expand(named(equation))), right = sj.expand(named(expected));
  return [sj.str(right), sj.str(sj.neg(right))].includes(left) && printed(cover) === printed(expectedCover);
}

/**
 * test_unify's `iterdicteq(a, b)` of two sequences of substitutions: they have the same length and every
 * substitution of `a` is one of `b` (Python's `==` of dicts: the same keys with equal values).
 */
export function iterdicteq(a: Iterable<ReadonlyMap<sj.Expr, sj.Expr>>, b: Iterable<ReadonlyMap<sj.Expr, sj.Expr>>): boolean {
  const xs = [...a], ys = [...b];
  const same = (p: ReadonlyMap<sj.Expr, sj.Expr>, q: ReadonlyMap<sj.Expr, sj.Expr>): boolean =>
    p.size === q.size && [...p].every(([k, v]) => [...q].some(([l, w]) => k.equals(l) && v.equals(w)));
  return xs.length === ys.length && xs.every((x) => ys.some((y) => same(x, y)));
}

/**
 * A tensor head of a commutation group, created after the test set the group's commutation with other groups
 * (SymPy `TensorManager.set_comm(group, other, relation)` for each rule, then `TensorHead(name, types,
 * symmetry, group)`). A relation of `null` means the groups do not commute in any sense.
 */
export function commutingTensorHead(name: string, types: readonly sj.TensorIndexType[], symmetry: sj.TensorSymmetry, group: sj.Expr,
  rules: readonly (readonly [sj.Expr, 0 | 1 | null])[]): sj.TensorHead {
  for (const [other, relation] of rules) sj.TensorManager.setComm(group, other, relation);
  return sj.TensorHead(name, [...types], symmetry, group);
}

/**
 * test_Permutation_subclassing's `CustomPermutation`: a permutation that also maps a list of positions to their
 * images (`p([1, 2])` is `[p(1), p(2)]` when the list is not of the permutation's size) and that equals every
 * permutation of the same array form.
 */
export class CustomPermutation extends sj.Permutation {
  override call(i: number | bigint): number;
  override call<T>(seq: readonly T[]): T[];
  override call(seq: string): string[];
  override call(...cycle: (number | bigint)[]): sj.Permutation;
  override call(...i: readonly unknown[]): unknown {
    try {
      return this.baseCall(i);
    } catch (e) {
      if (!(e instanceof TypeError)) throw e;
    }
    const [positions] = i;
    if (!Array.isArray(positions)) throw new TypeError('unrecognized argument');
    const form = this.arrayForm;
    return positions.map((j: unknown) => {
      const k = typeof j === 'bigint' ? Number(j) : j;
      if (typeof k !== 'number' || !Number.isInteger(k)) throw new TypeError('unrecognized argument');
      const image = form[k < 0 ? form.length + k : k];
      if (image === undefined) throw new RangeError('list index out of range');
      return image;
    });
  }

  /** The permutation's own application (SymPy `super().__call__(*i)`). */
  private baseCall(i: readonly unknown[]): unknown {
    const [x] = i;
    if (i.length === 1 && typeof x === 'string') return super.call(x);
    if (i.length === 1 && Array.isArray(x)) return super.call(x);
    const ints = i.filter((v): v is number | bigint => typeof v === 'number' || typeof v === 'bigint');
    if (ints.length !== i.length) throw new TypeError('unrecognized argument');
    const [k] = ints;
    return ints.length === 1 && k !== undefined ? super.call(k) : super.call(...ints);
  }

  override equals(other: sj.ExprLike): boolean {
    if (!(other instanceof sj.Permutation)) return super.equals(other);
    const a = this.arrayForm, b = other.arrayForm;
    return a.length === b.length && a.every((v, k) => v === b[k]);
  }
}

/**
 * testutil's `_verify_normal_closure(group, arg)`: the normal closure of a subgroup, a list of permutations or one
 * permutation is a subgroup of the group generated by the conjugates of its generators by the group's elements.
 */
export function verifyNormalClosure(group: sj.PermutationGroup, arg: sj.PermutationGroup | readonly sj.Permutation[] | sj.Permutation): boolean {
  const closure = group.normalClosure(arg);
  const generators = arg instanceof sj.PermutationGroup ? arg.generators : arg instanceof sj.Permutation ? [arg] : arg;
  const conjugates = [...group.generateDimino()].flatMap((el) => generators.map((gen) => gen.xor(el)));
  return closure.isSubgroup(new sj.PermutationGroup(conjugates));
}

const operatorOf = (x: sj.UnifyTerm, ops: readonly string[]): boolean => x instanceof sj.Compound && typeof x.op === 'string' && ops.includes(x.op);

/**
 * test_unify's `unify(a, b, s={})`: SymPy's core unify with the test's operators, of which `Add`, `Mul`, `CAdd`
 * and `CMul` are associative and `CAdd` and `CMul` commutative (its `is_associative` and `is_commutative`).
 */
export function testUnify(a: sj.UnifyTerm, b: sj.UnifyTerm, s: ReadonlyMap<sj.UnifyTerm, sj.UnifyTerm> = new Map()): Generator<ReadonlyMap<sj.UnifyTerm, sj.UnifyTerm>, void, undefined> {
  return sj.coreUnify(a, b, s, {
    isAssociative: (x) => operatorOf(x, ['Add', 'Mul', 'CAdd', 'CMul']),
    isCommutative: (x) => operatorOf(x, ['CAdd', 'CMul']),
  });
}

/** Python's `==` of unification terms: sequences and dicts item by item, Variable and Compound by structure. */
function unifyTermsEqual(a: sj.UnifyTerm, b: sj.UnifyTerm): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x: sj.UnifyTerm, i) => unifyTermsEqual(x, b[i]));
  }
  if (a instanceof Map || b instanceof Map) {
    return a instanceof Map && b instanceof Map && a.size === b.size
      && [...a].every(([k, v]: [sj.UnifyTerm, sj.UnifyTerm]) => [...b].some(([l, w]: [sj.UnifyTerm, sj.UnifyTerm]) => unifyTermsEqual(k, l) && unifyTermsEqual(v, w)));
  }
  if (a instanceof sj.Compound || a instanceof sj.Variable) return a.equals(b);
  return a === b;
}

/** test_unify's `list(unify(...)) == expected`: the generated substitutions, in order, equal the expected ones. */
export function unifyResultsEqual(results: Iterable<ReadonlyMap<sj.UnifyTerm, sj.UnifyTerm>>, expected: readonly sj.UnifyTerm[]): boolean {
  return unifyTermsEqual([...results], expected);
}

/** test_diophantine's `diop_simplify(eq)`: `_mexpand(powsimp(_mexpand(eq)))`. */
export function diopSimplify(eq: sj.Expr): sj.Expr {
  const mexpand = (e: sj.Expr): sj.Expr => sj.expandMul(sj.expandMultinomial(e));
  return mexpand(sj.powsimp(mexpand(eq)));
}

/**
 * test_diophantine's `is_normal_transformation_ok(eq)`: after the substitution `(x, y, z) -> A*(x, y, z)` of
 * `transformation_to_normal(eq)`, the simplified equation has no term in `X*Y`, `Y*Z` or `X*Z` (the
 * dependent parts of its terms with respect to the new variables `X, Y, Z`).
 */
export function normalTransformationOk(eq: sj.Expr, x: sj.Expr, y: sj.Expr, z: sj.Expr): boolean {
  const A = sj.transformationToNormal(eq);
  if (sj.isNoMatch(A)) throw new TypeError("unsupported operand type(s) for *: 'NoneType' and 'MutableDenseMatrix'");
  const [X, Y, Z] = A.multiply(sj.Matrix.of([[x], [y], [z]])).flat();
  if (X === undefined || Y === undefined || Z === undefined) throw new RangeError('not enough values to unpack');
  const simplified = diopSimplify(sj.subs(eq, [[x, X], [y, Y], [z, Z]]));
  const dependent = simplified.args.map((t) => sj.asIndependent(t, X, Y, Z)[1]);
  return ![sj.mul(X, Y), sj.mul(Y, Z), sj.mul(X, Z)].some((term) => dependent.some((d) => d.equals(term)));
}

/**
 * test_diophantine's `is_pell_transformation_ok(eq)`: after the substitution of `transformation_to_DN(eq)`,
 * the simplified equation has no term in `X*Y`, `X` or `Y`, and the coefficient of `X**2`, when it is not
 * zero, divides those of `Y**2` and of the constant term.
 */
export function pellTransformationOk(eq: sj.Expr, x: sj.Expr, y: sj.Expr, X: sj.Expr, Y: sj.Expr): boolean {
  const transformation = sj.transformationToDN(eq);
  if (sj.isNoMatch(transformation)) throw new TypeError('cannot unpack non-iterable NoneType object');
  const [A, B] = transformation;
  const [u, v] = A.multiply(sj.Matrix.of([[X], [Y]])).add(B).flat();
  if (u === undefined || v === undefined) throw new RangeError('index out of range');
  const simplified = diopSimplify(sj.subs(eq, [[x, u], [y, v]]));
  // dict([reversed(t.as_independent(X, Y)) for t in simplified.args]): the last term of a key wins
  const coeff: [sj.Expr, sj.Expr][] = [];
  for (const t of simplified.args) {
    const [independent, dependent] = sj.asIndependent(t, X, Y);
    const existing = coeff.findIndex(([k]) => k.equals(dependent));
    if (existing >= 0) coeff.splice(existing, 1);
    coeff.push([dependent, independent]);
  }
  const lookup = (term: sj.Expr): sj.Expr | undefined => coeff.find(([k]) => k.equals(term))?.[1];
  if ([sj.mul(X, Y), X, Y].some((term) => lookup(term) !== undefined)) return false;
  const [x2, y2, one] = [sj.pow(X, 2), sj.pow(Y, 2), sj.S.One].map((term) => lookup(term) ?? sj.S.Zero);
  if (x2 === undefined || y2 === undefined || one === undefined) throw new RangeError('not enough values to unpack');
  const divides = (a: sj.Expr, b: sj.Expr): boolean => sj.Mod(a, b).equals(sj.S.Zero);
  return x2.equals(sj.S.Zero) || (divides(y2, x2) && divides(one, x2));
}

/** test_solvers' `guess_solve_strategy(eq, x)`: `solve(eq, x)` returns without TypeError or NotImplementedError. */
export function guessSolveStrategy(eq: sj.ExprLike, x: sj.Expr): boolean {
  try {
    sj.solve(eq, x);
    return true;
  } catch (error) {
    if (error instanceof TypeError || error instanceof sj.NotImplementedError) return false;
    throw error;
  }
}

/**
 * test_distributedmodules' `contains(I, f)`: the normal form of `f` with respect to a Groebner basis (in the
 * order) of the submodule generated by `generators` is zero.
 */
export function sdmContains(generators: readonly sj.ExprLike[], element: sj.ExprLike, gens: readonly sj.Expr[], order: sj.SdmOrder): boolean {
  const opts = { gens: [...gens] };
  const vectors = generators.map((g) => sj.sdmFromVector([g], order, sj.QQ, opts));
  const basis = sj.sdmGroebner(vectors, sj.sdmNfMora, order, sj.QQ);
  const candidate = sj.sdmFromVector([element], sj.lex, sj.QQ, opts);
  return sj.sdmNfMora(candidate, basis, sj.lex, sj.QQ).length === 0;
}

/** test_rref's `_pivots(A_rref)`: the sorted first nonzero column of each nonzero row. */
export function rrefPivots(rref: sj.DomainMatrix): number[] {
  return [...rref.toSdm().toDod().values()].map((row) => Math.min(...row.keys())).sort((a, b) => a - b);
}

/** A field of a node read through xml.dom.minidom, as test_mathml reads the printed MathML. */
export type DomField = 'length' | 'nodeName' | 'nodeValue' | 'hasChildNodes';

/**
 * test_mathml's DOM reads of a printed node (`mml.childNodes[i].childNodes[j].nodeName`): the field of the
 * node at the child path. A text node is named `#text` and has the text as its value; an element has no value.
 */
export function mathmlDom(node: sj.MathMLElement, path: readonly number[], field: 'nodeName'): string;
export function mathmlDom(node: sj.MathMLElement, path: readonly number[], field: 'nodeValue'): string | null;
export function mathmlDom(node: sj.MathMLElement, path: readonly number[], field: 'length'): number;
export function mathmlDom(node: sj.MathMLElement, path: readonly number[], field: 'hasChildNodes'): boolean;
export function mathmlDom(node: sj.MathMLElement, path: readonly number[], field: DomField): string | number | boolean | null;
export function mathmlDom(node: sj.MathMLElement, path: readonly number[], field: DomField): string | number | boolean | null {
  const target = mathmlChild(node, path);
  if (field === 'nodeName') return typeof target === 'string' ? '#text' : target.tag;
  if (field === 'nodeValue') return typeof target === 'string' ? target : null;
  if (typeof target === 'string') throw new TypeError('mathmlDom: a text node has no child nodes');
  return field === 'length' ? target.children.length : target.children.length > 0;
}

/** test_mathml's `mml.childNodes[i].toxml() == other.toxml()`: the node at the child path prints as `other`. */
export function mathmlSameXml(node: sj.MathMLElement, path: readonly number[], other: sj.MathMLElement): boolean {
  const target = mathmlChild(node, path);
  if (typeof target === 'string') throw new TypeError('mathmlSameXml: a text node has no XML form');
  return target.toxml() === other.toxml();
}

function mathmlChild(node: sj.MathMLElement, path: readonly number[]): sj.MathMLElement | string {
  let target: sj.MathMLElement | string = node;
  for (const index of path) {
    if (typeof target === 'string') throw new TypeError('mathmlDom: a text node has no child nodes');
    const child: sj.MathMLElement | string | undefined = target.children[index];
    if (child === undefined) throw new RangeError(`mathmlDom: no child node ${index}`);
    target = child;
  }
  return target;
}

const at = <T>(xs: readonly T[], i: number): T => {
  const x = xs.at(i);
  if (x === undefined) throw new RangeError(`index ${i} out of range (length ${xs.length})`);
  return x;
};

const defined = <T>(v: T | undefined, what: string): T => {
  if (v === undefined) throw new TypeError(`missing ${what}`);
  return v;
};

/**
 * A NumPy expression of test_series and test_plot over the arrays that plot series sample (`np.allclose(xx1, xx2)`,
 * `np.any(np.isnan(yy))`): `{ data: k, path }` is an item of `series[k].get_data()`.
 */
export type SampleExpr =
  | { literal: SampleValue }
  | { data: number; path: number[] }
  | { op: 'poles'; series: number }
  | { op: 'evalColorFunc'; series: number; args: SampleExpr[] }
  | { op: 'index'; args: [SampleExpr]; index: (number | { slice: (number | null)[] })[] }
  | { op: 'Eq' | 'Ne' | 'Lt' | 'Gt' | 'Le' | 'Ge'; elementwise: boolean; args: [SampleExpr, SampleExpr] }
  | { op: 'allclose' | 'isclose'; args: [SampleExpr, SampleExpr]; rtol: number; atol: number; equal_nan: boolean }
  | { op: string; args: SampleExpr[] };
/** A NumPy array or scalar of a sample expression. */
export type SampleValue = number | boolean | SampleValue[];

/** NumPy's broadcasting of an elementwise operation over nested arrays. */
function broadcastSample(a: SampleValue, b: SampleValue, f: (x: number | boolean, y: number | boolean) => SampleValue): SampleValue {
  const rank = (v: SampleValue): number => Array.isArray(v) ? 1 + (v.length ? rank(at(v, 0)) : 0) : 0;
  if (!Array.isArray(a) && !Array.isArray(b)) return f(a, b);
  const ra = rank(a), rb = rank(b);
  if (Array.isArray(a) && ra > rb) return a.map((x) => broadcastSample(x, b, f));
  if (Array.isArray(b) && rb > ra) return b.map((y) => broadcastSample(a, y, f));
  if (!Array.isArray(a) || !Array.isArray(b)) throw new TypeError('sample rank');
  if (a.length === b.length) return a.map((x, i) => broadcastSample(x, at(b, i), f));
  if (a.length === 1) return b.map((y) => broadcastSample(at(a, 0), y, f));
  if (b.length === 1) return a.map((x) => broadcastSample(x, at(b, 0), f));
  throw new TypeError('operands could not be broadcast together');
}

function mapSample(v: SampleValue, f: (x: number | boolean) => SampleValue): SampleValue {
  return Array.isArray(v) ? v.map((x) => mapSample(x, f)) : f(v);
}

function flatSample(v: SampleValue): (number | boolean)[] {
  return Array.isArray(v) ? v.flatMap(flatSample) : [v];
}

/** The value of a NumPy expression of SymPy's plotting tests on the arrays that the series sample. */
export function numpySample(root: SampleExpr, series: readonly plotting.BaseSeries[]): SampleValue {
  const cache = new Map<number, SampleValue>();
  const sampled = (k: number): SampleValue => {
    const cached = cache.get(k);
    if (cached !== undefined) return cached;
    const s = defined(series[k], 'sampled series');
    if (s instanceof plotting.Line2DBaseSeries) s.polesLocations = [];
    const data = s.getData();
    cache.set(k, data as SampleValue);
    return data as SampleValue;
  };
  const num = (x: number | boolean): number => {
    if (typeof x === 'boolean') return Number(x);
    if (typeof x !== 'number') throw new TypeError('non-numeric sample value');
    return x;
  };
  const truthy = (v: SampleValue): boolean => {
    if (Array.isArray(v)) {
      if (v.length !== 1) throw new TypeError('the truth value of an array with more than one element is ambiguous');
      return truthy(at(v, 0));
    }
    return typeof v === 'boolean' ? v : v !== 0;
  };
  const close = (rtol: number, atol: number, equalNaN: boolean) => (x: number | boolean, y: number | boolean): boolean => {
    const a = num(x), b = num(y);
    if (Number.isNaN(a) || Number.isNaN(b)) return equalNaN && Number.isNaN(a) && Number.isNaN(b);
    if (a === b) return true;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    return Math.abs(a - b) <= atol + rtol * Math.abs(b);
  };
  const deepEqual = (a: SampleValue, b: SampleValue): boolean => Array.isArray(a) || Array.isArray(b)
    ? Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, at(b, i)))
    : num(a) === num(b);
  const compare = (op: string) => (x: number | boolean, y: number | boolean): boolean => {
    const a = num(x), b = num(y);
    switch (op) {
      case 'Eq': return a === b;
      case 'Ne': return a !== b;
      case 'Lt': return a < b;
      case 'Gt': return a > b;
      case 'Le': return a <= b;
      default: return a >= b;
    }
  };
  const index = (v: SampleValue, items: (number | { slice: (number | null)[] })[]): SampleValue => {
    if (!items.length) return v;
    if (!Array.isArray(v)) throw new TypeError('too many indices for sample array');
    const [item, ...rest] = items;
    if (typeof item === 'number') return index(defined(v.at(item), 'sample index'), rest);
    const [start, stop, step] = defined(item, 'sample index').slice;
    if (step !== null && step !== undefined && step !== 1) throw new TypeError('strided sample slice');
    return v.slice(start ?? 0, stop ?? v.length).map((x) => index(x, rest));
  };
  const evaluate = (node: SampleExpr): SampleValue => {
    if ('literal' in node) return node.literal;
    if ('data' in node) return node.path.reduce<SampleValue>((v, i) => {
      if (!Array.isArray(v)) throw new TypeError('expected sample array');
      return defined(v.at(i), 'sample');
    }, sampled(node.data));
    const args = 'args' in node ? node.args : [];
    const [a, b] = args;
    switch (node.op) {
      case 'poles': {
        sampled((node as { series: number }).series);
        const s = defined(series[(node as { series: number }).series], 'sampled series');
        if (!(s instanceof plotting.Line2DBaseSeries)) throw new TypeError('poles of a line series');
        return [...s.polesLocations];
      }
      case 'evalColorFunc': {
        const s = defined(series[(node as { series: number }).series], 'sampled series');
        return s.evalColorFunc(...args.map((x) => evaluate(x) as plotting.NumericArray)) as SampleValue;
      }
      case 'index': return index(evaluate(defined(a, 'operand')), (node as { index: (number | { slice: (number | null)[] })[] }).index);
      case 'shape': {
        const shape: number[] = [];
        for (let v = evaluate(defined(a, 'operand')); Array.isArray(v); v = v.length ? at(v, 0) : 0) shape.push(v.length);
        return shape;
      }
      case 'len': {
        const v = evaluate(defined(a, 'operand'));
        if (!Array.isArray(v)) throw new TypeError('len() of a scalar');
        return v.length;
      }
      case 'add': case 'sub': case 'mul': case 'div': {
        const f = { add: (x: number, y: number) => x + y, sub: (x: number, y: number) => x - y, mul: (x: number, y: number) => x * y, div: (x: number, y: number) => x / y }[node.op];
        return broadcastSample(evaluate(defined(a, 'operand')), evaluate(defined(b, 'operand')), (x, y) => f(num(x), num(y)));
      }
      case 'neg': return mapSample(evaluate(defined(a, 'operand')), (x) => -num(x));
      case 'abs': return mapSample(evaluate(defined(a, 'operand')), (x) => Math.abs(num(x)));
      case 'deg2rad': return mapSample(evaluate(defined(a, 'operand')), (x) => num(x) * Math.PI / 180);
      case 'isnan': return mapSample(evaluate(defined(a, 'operand')), (x) => Number.isNaN(num(x)));
      case 'ones': {
        const shape = evaluate(defined(a, 'operand'));
        const dims = Array.isArray(shape) ? shape.map((d) => num(d as number)) : [num(shape)];
        const build = (k: number): SampleValue => k === dims.length ? 1 : Array.from({ length: at(dims, k) }, () => build(k + 1));
        return build(0);
      }
      case 'min': case 'max': {
        const values = flatSample(evaluate(defined(a, 'operand'))).map(num);
        if (!values.length) throw new TypeError('zero-size array reduction');
        return values.some(Number.isNaN) ? NaN : node.op === 'min' ? Math.min(...values) : Math.max(...values);
      }
      case 'all': return flatSample(evaluate(defined(a, 'operand'))).every((x) => num(x) !== 0);
      case 'any': return flatSample(evaluate(defined(a, 'operand'))).some((x) => num(x) !== 0);
      case 'count_nonzero': return flatSample(evaluate(defined(a, 'operand'))).filter((x) => num(x) !== 0).length;
      case 'isclose': case 'allclose': {
        const { rtol, atol, equal_nan: equalNaN } = node as { rtol: number; atol: number; equal_nan: boolean };
        const result = broadcastSample(evaluate(defined(a, 'operand')), evaluate(defined(b, 'operand')), close(rtol, atol, equalNaN));
        return node.op === 'isclose' ? result : flatSample(result).every((x) => x === true);
      }
      case 'not': return !truthy(evaluate(defined(a, 'operand')));
      case 'bool': return truthy(evaluate(defined(a, 'operand')));
      case 'and': {
        let value: SampleValue = true;
        for (const operand of args) if (!truthy(value = evaluate(operand))) return value;
        return value;
      }
      case 'or': {
        let value: SampleValue = false;
        for (const operand of args) if (truthy(value = evaluate(operand))) return value;
        return value;
      }
      case 'Eq': case 'Ne': case 'Lt': case 'Gt': case 'Le': case 'Ge': {
        const left = evaluate(defined(a, 'operand')), right = evaluate(defined(b, 'operand'));
        if ((node as { elementwise: boolean }).elementwise) return broadcastSample(left, right, compare(node.op));
        if (node.op === 'Eq' || node.op === 'Ne') return deepEqual(left, right) === (node.op === 'Eq');
        if (Array.isArray(left) || Array.isArray(right)) throw new TypeError('ordered comparison of sequences');
        return compare(node.op)(left, right);
      }
      default: throw new TypeError(`unported sampling operation ${node.op}`);
    }
  };
  return evaluate(root);
}


/** A view of the sampled arrays of a series (`xx.shape`, `np.isnan(yy).any()`, `xx[0]`), or a literal. */
export type SampleView = { literal: number | boolean | number[] } | { path: number[]; view: 'value' | 'min' | 'max' | 'shape' | 'hasNaN' | 'length' };

/** A comparison of two views of the sampled arrays. */
export type SampleCheck = ['Lt' | 'Gt' | 'Eq', SampleView, SampleView];

/**
 * test_series' comparisons of the arrays that `series.get_data()` samples (`xx.shape == yy.shape`,
 * `xx[0] == -5 and xx[-1] == 4`): every comparison holds.
 */
export function sampleChecks(series: plotting.BaseSeries, checks: readonly SampleCheck[]): boolean {
  const data = series.getData();
  const read = (query: SampleView): unknown => {
    if ('literal' in query) return query.literal;
    let value: unknown = data;
    for (const index of query.path) {
      if (!Array.isArray(value)) throw new TypeError('expected sample array');
      value = defined(value.at(index), 'sample');
    }
    if (query.view === 'value') return value;
    if (!Array.isArray(value)) throw new TypeError('expected sample array');
    if (query.view === 'length') return value.length;
    if (query.view === 'shape') {
      const shape: number[] = [];
      for (let a: unknown = value; Array.isArray(a); a = a[0]) shape.push(a.length);
      return shape;
    }
    const samples: unknown[] = value.flat(Infinity);
    if (query.view === 'hasNaN') return samples.some(Number.isNaN);
    const numbers = samples.map(Number);
    return query.view === 'min' ? Math.min(...numbers) : Math.max(...numbers);
  };
  return checks.every(([op, a, b]) => {
    const left = read(a), right = read(b);
    if (op === 'Eq') return Array.isArray(left) && Array.isArray(right)
      ? left.length === right.length && left.every((x, i) => x === right[i]) : left === right;
    return typeof left === 'number' && typeof right === 'number' && (op === 'Lt' ? left < right : left > right);
  });
}


/** The Expr.diff doctest's `class MyScalar(Expr): _diff_wrt = True`. */
export class MyScalar extends sj.ExtensionExpr {
  constructor() {
    super('MyScalar', []);
  }
  withArgs(): sj.Expr {
    return new MyScalar();
  }
}

/** The Expr.diff doctest's `class MySymbol(Expr): _diff_wrt = True; is_scalar = False`. */
export class MySymbol extends sj.ExtensionExpr {
  constructor() {
    super('MySymbol', []);
  }
  withArgs(): sj.Expr {
    return new MySymbol();
  }
  override get isScalar(): boolean {
    return false;
  }
}

/** `cos(pi/2 - x, evaluate=False)`. */
const shiftedCos = (x: sj.Expr): sj.Expr => sj.fn('cos', [sj.sub(sj.mul(sj.pi, sj.rational(1, 2)), x)], { evaluate: false });

/**
 * The Basic.rewrite doctest's `MySin` with `_eval_rewrite(self, rule, args, **hints)`: `cos(pi/2 - x, evaluate=False)`
 * for the rule `cos` and `sqrt(1 - cos(x)**2)` for the rule `sqrt`.
 */
export class MySin extends sj.ExtensionExpr {
  constructor(arg: sj.ExprLike) {
    super('MySin', [sj.sympify(arg)]);
  }
  withArgs(args: readonly sj.Expr[]): sj.Expr {
    return new MySin(defined(args[0], 'argument'));
  }
  override rewriteSelf(target: string, args: readonly sj.Expr[]): sj.Expr | undefined {
    const x = defined(args[0], 'argument');
    if (target === 'cos') return shiftedCos(x);
    if (target === 'sqrt') return sj.sqrt(sj.sub(1, sj.pow(sj.cos(x), 2)));
    return undefined;
  }
}

/** The Basic.rewrite doctest's second `MySin`, which defines `_eval_rewrite_as_cos(self, *args, **hints)` only. */
export class MySinRewriteAsCos extends sj.ExtensionExpr {
  constructor(arg: sj.ExprLike) {
    super('MySin', [sj.sympify(arg)]);
  }
  withArgs(args: readonly sj.Expr[]): sj.Expr {
    return new MySinRewriteAsCos(defined(args[0], 'argument'));
  }
  override rewriteSelf(target: string, args: readonly sj.Expr[]): sj.Expr | undefined {
    return target === 'cos' ? shiftedCos(defined(args[0], 'argument')) : undefined;
  }
}

/**
 * The expand doctest's `MyClass` with `_eval_expand_double(self, *, force=False, **hints)`: the arguments twice,
 * unless there are more than four of them and `force` is not set.
 */
export class MyClass extends sj.ExtensionExpr {
  constructor(...args: sj.ExprLike[]) {
    super('MyClass', args.map((a) => sj.sympify(a)));
  }
  withArgs(args: readonly sj.Expr[]): sj.Expr {
    return new MyClass(...args);
  }
  override expandSelf(hint: string, hints: Readonly<Record<string, unknown>>): sj.Expr | undefined {
    if (hint !== 'double') return undefined;
    if (hints['force'] !== true && this.args.length > 4) return this;
    return new MyClass(...this.args, ...this.args);
  }
}

/** A Python generator expression over the items (`i for i in range(5)`). */
export function* generatorOf<T>(items: readonly T[]): Generator<T, void, undefined> {
  yield* items;
}

/** Python's `item in container` for a set or list of expressions (`x in I.free_symbols`). */
export function containsExpr(container: Iterable<sj.Expr>, item: sj.Expr): boolean {
  for (const member of container) {
    if (member.equals(item)) return true;
  }
  return false;
}

/** The Basic.replace doctest's query `lambda x: x.is_Pow and x.exp.is_Add and x.exp.args[0] == 1`. */
export function isPowOfOnePlus(e: sj.Expr): boolean {
  return sj.isInstance(e, 'Pow') && e instanceof sj.Pow && sj.isInstance(e.exp, 'Add') && e.exp.args[0]?.equals(sj.S.One) === true;
}

/** The Basic.replace doctest's value `lambda x: x.base**(1 - (x.exp - 1))`. */
export function powOfReflectedExponent(e: sj.Expr): sj.Expr {
  if (!(e instanceof sj.Pow)) throw new TypeError('expected a power');
  return sj.pow(e.base, sj.sub(1, sj.sub(e.exp, 1)));
}

/** The Derivative.as_finite_difference doctest's value `lambda arg: arg.as_finite_difference()`. */
export function derivativeAsFiniteDifference(e: sj.Expr): sj.Expr {
  if (!(e instanceof sj.Derivative)) throw new TypeError('expected a derivative');
  return sj.asFiniteDifference(e);
}

/** Python's `max(*args)` of numbers. */
export function pyMax(...xs: number[]): number {
  return Math.max(...xs);
}

/** Python's `min(*args)` of numbers. */
export function pyMin(...xs: number[]): number {
  return Math.min(...xs);
}

/** The treeapply doctest's `add = lambda *args: sum(args)`. */
export function sumOfArgs(...xs: number[]): number {
  return xs.reduce((total, x) => total + x, 0);
}

/** The treeapply doctest's `mul(*args)`: the product of the arguments. */
export function productOfArgs(...xs: number[]): number {
  return xs.reduce((total, x) => total * x, 1);
}

/** The minimize doctest's `inc = lambda x: x + 1`. */
export function inc(x: sj.Expr): sj.Expr {
  return sj.add(x, 1);
}

/** The minimize doctest's `dec = lambda x: x - 1`. */
export function dec(x: sj.Expr): sj.Expr {
  return sj.sub(x, 1);
}

/** The minimize doctest's objective `lambda x: -x`. */
export function negated(x: sj.Expr): sj.Expr {
  return sj.mul(-1, x);
}

/** The fu doctest's measure `lambda x: -x.count_ops()`. */
export function negatedCountOps(e: sj.Expr): number {
  return -sj.countOps(e);
}

/**
 * The simplify doctest's `my_measure`: `count_ops(expr, visual=True).subs(POW, 10)` with every other operation
 * replaced by 1 (`count.replace(Symbol, type(S.One))`).
 */
export function myMeasure(expr: sj.Expr): sj.Expr {
  const count = sj.subs(sj.countOps(expr, { visual: true }), [[new sj.Sym('POW'), 10]]);
  return sj.xreplace(count, sj.atoms(count, sj.Sym).map((s) => [s, sj.S.One] as const));
}

/** The sqrt doctest's query `lambda i: i.is_Pow and abs(i.exp) is S.Half`. */
export function isPowOfHalf(e: sj.Expr): boolean {
  return sj.isInstance(e, 'Pow') && e instanceof sj.Pow && sj.abs(e.exp).equals(sj.S.Half);
}


/**
 * The function of the doctest of `Poly.termwise`: `def func(k, coeff): k = k[0]; return coeff//10**(2-k)`.
 *
 * @param monom - The exponents of the term.
 * @param coeff - The coefficient of the term.
 * @returns The floor of the coefficient divided by ten to the power two minus the exponent.
 */
export function termwiseQuotient(monom: readonly number[], coeff: sj.Expr): sj.Expr {
  return sj.floor(sj.mul(coeff, sj.pow(10, (monom[0] ?? 0) - 2)));
}

/**
 * The generator of the doctest of `pollard_rho`: `F = lambda x: (2048*pow(x, 2, n) + 32767) % n` with n = 16843009.
 *
 * @param v - The current value of the sequence.
 * @returns The next value of the sequence.
 */
export function pollardRhoDoctestF(v: bigint): bigint {
  const n = 16843009n;
  return (2048n * ((v * v) % n) + 32767n) % n;
}

/**
 * The function of the doctests of `dup_apply_pairs` and `dmp_apply_pairs`: `h = lambda x, y, z: 2*x + y - z` on integers.
 *
 * @param x - A coefficient of the first polynomial.
 * @param y - The coefficient of the second polynomial at the same position.
 * @param z - The additional argument.
 * @returns `2*x + y - z`.
 * @throws TypeError when an argument is not an integer.
 */
export function applyPairsDoctestH(x: unknown, y: unknown, z: unknown): bigint {
  if (typeof x !== 'bigint' || typeof y !== 'bigint' || typeof z !== 'bigint') throw new TypeError('expected integers');
  return 2n * x + y - z;
}

/**
 * The relations of `SubModule.intersect` and `SubModule.module_quotient` as SymPy holds them: elements of the
 * polynomial ring in their dense representation (symjs gives the coefficients as expressions).
 *
 * @param rows - The relations, one row of coefficients per generator.
 * @param symbols - The generators of the polynomial ring.
 * @param K - The ground domain of the ring.
 * @returns The rows with every coefficient as a dense polynomial over the domain.
 */
export function denseRelations(rows: readonly (readonly sj.Expr[])[], symbols: readonly sj.Expr[], K: sj.Domain): sj.DMPJs[][] {
  const R = new sj.PolyRing(symbols, K);
  const dense = (v: readonly unknown[]): unknown[] => v.map((x: unknown) => (Array.isArray(x) ? dense(x) : K.convert(x)));
  return rows.map((row) => row.map((e) => new sj.DMPJs(dense(R.fromExpr(e).toDense()), K)));
}


/** A Python float: it prints as Python's `repr` (`-2.0`, `0.5`), where a JavaScript number prints `-2`. */
export class PyFloat {
  constructor(readonly value: number) {}
  toString(): string {
    return Number.isInteger(this.value) ? this.value.toFixed(1) : String(this.value);
  }
}

/** A dict whose values are Python floats (dpll2 `SATSolver.lit_scores`). */
export function pyFloatValues<K>(scores: ReadonlyMap<K, number>): Map<K, PyFloat> {
  return new Map([...scores].map(([key, value]) => [key, new PyFloat(value)]));
}

/** A list of pairs whose first items are Python floats (dpll2 `SATSolver.lit_heap`). */
export function pyFloatFirsts<T>(pairs: readonly (readonly [number, T])[]): [PyFloat, T][] {
  return pairs.map(([value, item]) => [new PyFloat(value), item]);
}

/** Python's `sep.join(str(x) for x in items)`; `brackets` gives the kinds of the items' arrays (`t`: tuple, `l`: list). */
export function joinStr(items: Iterable<unknown>, brackets = '', sep = ''): string {
  return [...items].map((x) => pyStr(x, brackets)).join(sep);
}

/** Python's `text.replace(old, new)`: every occurrence. */
export function pyReplace(text: string, old: string, replacement: string): string {
  return text.split(old).join(replacement);
}

/** Python's `text.lower()` (a sort key of a doctest: `key=lambda x: x.lower()`). */
export function pyLower(text: string): string {
  return text.toLowerCase();
}

/**
 * Python's `a == b` of two SymPy objects whose class keeps `Basic.__eq__` (a line, a plane): the same class and
 * the same arguments. Their `equals` method is SymPy's `equals`, the test for the same mathematical entity.
 */
export function basicEq(a: sj.Expr, b: sj.Expr): boolean {
  return a.key === b.key;
}

/** The doctest lambda `lambda a: a+1` of ArrayComprehensionMap: a function of a number. */
export function addOneInt(a: number): number {
  return a + 1;
}

/**
 * The doctest class of `sympy.tensor.functions.shape`: `class NewExpr(Expr)` with
 * `@shape.register(NewExpr)` returning the shape of its first argument.
 */
export class NewExpr extends sj.ExtensionExpr {
  constructor(arg: sj.Expr) {
    super('NewExpr', [arg]);
  }
  withArgs(args: readonly sj.Expr[]): sj.Expr {
    const [arg] = args;
    if (arg === undefined) throw new RangeError('NewExpr takes one argument');
    return new NewExpr(arg);
  }
  get shape(): sj.Dimension[] {
    return sj.shape(this.args[0]);
  }
}

/** Python's `bool(rel)` for a relation that the library decides (`assert x < y`, `assert totient(n) <= n`). */
export function holds(rel: sj.Expr): boolean {
  return rel === sj.S.true;
}

/** test_polytools' hypothesis test of `rem`: the remainder has a lower degree than the divisor, or is a constant. */
export function remainderDegreeBounded(f: sj.Poly, g: sj.Poly): boolean {
  const degree = f.rem(g).degree();
  return g.degree() >= degree || degree === 0;
}

/** test_solvers' test_float_handling test(e1, e2): both expressions have the same number of Floats. */
export function sameFloatCount(a: sj.Expr, b: sj.Expr): boolean {
  const count = (e: sj.Expr): number => sj.atoms(e, (node) => node instanceof sj.Float).length;
  return count(a) === count(b);
}

/** test_tensor's test_hash check_all(obj): every argument is an expression (SymPy `isinstance(arg, Basic)`). */
export function argsAreExpressions(obj: sj.Expr): boolean {
  return obj.args.every((arg) => arg instanceof sj.Expr);
}

/** r = f(x) has no f left, and |f(x.n()).n() - r.n()| < 1e-10. */
function closedFormAgrees(f: (x: sj.Expr) => sj.Expr, x: sj.Expr): boolean {
  const r = f(x);
  const head = sj.funcName(f(sj.symbol('t')));
  if (sj.atoms(r, (node) => node instanceof sj.Expr && sj.funcName(node) === head).length) return false;
  return sj.evalf(sj.Abs(sj.evalf(f(sj.evalf(x))).sub(sj.evalf(r)))).toNumber() < 1e-10;
}

/** test_polygamma's t(m, n): polygamma(0, m/n) evaluates in closed form and agrees numerically. */
export function polygammaClosedForm(m: sj.Expr, n: sj.Expr): boolean {
  return closedFormAgrees((x) => sj.polygamma(0, x), m.div(n));
}

/** test_digamma's t(m, n): digamma(m/n) evaluates in closed form and agrees numerically. */
export function digammaClosedForm(m: sj.Expr, n: sj.Expr): boolean {
  return closedFormAgrees((x) => sj.digamma(x), m.div(n));
}

/** A function of SymPy's tests that the branch checks apply (`besselj`, `lowergamma`, `expint`, `Ei`). */
export type BranchFunction = (...args: sj.Expr[]) => sj.Expr;

/**
 * The jump of a function across its branch cut at -c: fn(c*exp_polar(I*pi)) - fn(c*exp_polar(-I*pi)) against
 * side(-c + 1e-15*I) - side(-c - 1e-15*I), within 1e-10.
 */
function branchJumpAgrees(fn: (x: sj.Expr) => sj.Expr, side: (x: sj.Expr) => sj.Expr, c: number): boolean {
  const cut = new sj.Float(c);
  const polar = sj.sub(fn(sj.mul(cut, sj.expPolar(sj.mul(sj.S.I, sj.S.Pi)))), fn(sj.mul(cut, sj.expPolar(sj.mul(-1, sj.S.I, sj.S.Pi)))));
  const eps = sj.mul(new sj.Float(1e-15), sj.S.I);
  const sides = sj.sub(side(sj.add(sj.neg(cut), eps)), side(sj.sub(sj.neg(cut), eps)));
  return holds(sj.Lt(sj.evalf(sj.Abs(sj.sub(sj.evalf(polar), sj.evalf(sides)))), new sj.Float(1e-10)));
}

/** test_error_functions' tn_branch(func, s=None) at the drawn c: the jump of func(x) (or func(s, x)) across its cut. */
export function branchJump(f: BranchFunction, c: number, s?: sj.Expr): boolean {
  const fn = (x: sj.Expr): sj.Expr => (s === undefined ? f(x) : f(s, x));
  return branchJumpAgrees(fn, fn, c);
}

/**
 * test_gamma_functions' tn_branch(s, func) and test_bessel's tn(func, s) at the drawn c: the jump of func(s, x),
 * with the parameter s + 1e-15 on the side of the cut.
 */
export function parameterBranchJump(f: BranchFunction, s: sj.Expr, c: number): boolean {
  const shifted = sj.add(s, new sj.Float(1e-15));
  return branchJumpAgrees((x) => f(s, x), (x) => f(shifted, x), c);
}

/**
 * test_error_functions' tn_arg(func) at the four drawn values v: func(arg*x) at x = v agrees with
 * func(e1*v + e2*1e-15) for the polar arguments exp_polar(±I*pi/2) and exp_polar(±I*pi).
 */
export function polarArgumentAgrees(f: (x: sj.Expr) => sj.Expr, draws: readonly number[]): boolean {
  const x = sj.symbol('x');
  const quarter = sj.mul(sj.S.I, sj.S.Pi, sj.Rational.of(1n, 2n));
  const cases: [sj.Expr, sj.Expr, sj.Expr][] = [
    [sj.expPolar(quarter), sj.S.I, sj.S.One], [sj.expPolar(sj.neg(quarter)), sj.neg(sj.S.I), sj.S.One],
    [sj.expPolar(sj.mul(sj.S.I, sj.S.Pi)), sj.S.NegOne, sj.S.I], [sj.expPolar(sj.mul(-1, sj.S.I, sj.S.Pi)), sj.S.NegOne, sj.neg(sj.S.I)],
  ];
  if (draws.length !== cases.length) throw new RangeError('tn_arg draws one value for each polar argument');
  return cases.every(([arg, e1, e2], i) => {
    const v = new sj.Float(at(draws, i));
    const v1 = sj.evalf(sj.subs(f(sj.mul(arg, x)), [[x, v]]));
    const v2 = sj.evalf(f(sj.add(sj.mul(e1, v), sj.mul(e2, new sj.Float(1e-15)))));
    return holds(sj.Lt(sj.evalf(sj.Abs(sj.sub(v1, v2))), new sj.Float(1e-10)));
  });
}

/**
 * test_zeta_functions' myexpand(func, None) at the drawn values: expand_func changes func, and both agree within
 * 1e-10 (exp_polar read as exp in the expansion).
 */
export function expansionAgrees(func: sj.Expr, values: Pairs): boolean {
  const expanded = sj.expandFunc(func);
  if (sameTree(expanded, func)) return false;
  const unbranched = sj.replace(expanded, { fn: 'exp_polar' }, { fn: 'exp' }, { apply: (_name, args) => sj.exp(at(args, 0)) }) as sj.Expr;
  return holds(sj.Lt(sj.Abs(sj.sub(sj.evalf(sj.subs(func, values)), sj.evalf(sj.subs(unbranched, values)))), new sj.Float(1e-10)));
}

/** test_plot's lengths of a series: `len(s.get_data())`, `len(s.get_points())` and `len(s.get_meshes())`. */
export function seriesLength(series: plotting.BaseSeries, of: 'data' | 'points' | 'meshes'): number {
  if (of === 'data') return series.getData().length;
  if (of === 'points' && series instanceof plotting.Line2DBaseSeries) return series.getPoints().length;
  if (of === 'meshes' && series instanceof plotting.SurfaceBaseSeries) return series.getMeshes().length;
  throw new TypeError(`the series has no ${of}`);
}

/** test_plot's `"Dummy" in s.get_label(False)`. */
export function labelHasDummy(series: plotting.BaseSeries): boolean {
  return series.getLabel(false).includes('Dummy');
}

/** test_plot's `s.rendering_kw`, as the dict SymPy prints. */
export function renderingItems(series: plotting.BaseSeries): Map<string, unknown> {
  return new Map(Object.entries(series.renderingKw));
}

/** test_diophantine's `a**2 + b**2 + c**2` of the items of a result (sum_of_three_squares, prime_as_sum_of_two_squares). */
export function sumOfSquares(items: readonly unknown[]): sj.Expr {
  return sj.add(...items.map((v) => {
    if (typeof v !== 'bigint' && typeof v !== 'number' && !(v instanceof sj.Expr)) throw new TypeError('expected numbers');
    return sj.pow(v, 2);
  }));
}

/** Python's `a < b` (`<=`, `>`, `>=`) of a result that the library decides: `a <= randprime(a, b) < b`. */
export function ordered(relation: 'Lt' | 'Le' | 'Gt' | 'Ge', a: unknown, b: unknown): boolean {
  const operand = (v: unknown): sj.ExprLike => {
    if (typeof v !== 'bigint' && typeof v !== 'number' && !(v instanceof sj.Expr)) throw new TypeError('expected a number');
    return v;
  };
  const compare = { Lt: sj.Lt, Le: sj.Le, Gt: sj.Gt, Ge: sj.Ge }[relation];
  return holds(compare(operand(a), operand(b)));
}
