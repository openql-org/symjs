// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * JavaScript translations of SymPy doctests whose setup is Python code that
 * the extractor cannot serialize: user-defined classes (Expr subclasses,
 * _sympy_, converter), Python lambdas and functions passed as arguments,
 * and SymPy-internal containers. Each entry is keyed by
 * "<module>:<doctest source>" and does with the symjs public API what the
 * doctest (with its preceding setup lines) does in Python; the result is
 * compared with SymPy's output like any other case.
 */

import { readCases } from './corpus';
import * as sj from '../../packages/symjs/src';
import * as checks from '../../packages/symjs/tests/sympy-checks';
import { parseLatex } from '../../packages/symjs/src/parsing';
import { Expr } from '../../packages/symjs/src';
import { withPermCyclic } from '../../packages/symjs/src/printing/str';
import type { Case } from './harness';
import { fmt, JsDict, JsList, JsSet, JsTuple } from './harness';
import { DifferentialExtension } from '../../packages/symjs/src/integrals/risch';
import { partition as unifyPartition } from '../../packages/symjs/src/unify/core';

const sym = (names: string, assumptions?: sj.Assumptions) => sj.symbols(names, assumptions) as sj.Sym[];
const [x, y, z] = sym('x y z') as [sj.Sym, sj.Sym, sj.Sym];
const half = sj.Rational.of(1n, 2n);

// ---- sympy.core.expr: Expr._diff_wrt ------------------------------------------------

/** class MyScalar(Expr): _diff_wrt = True */
class MyScalar extends sj.ExtensionExpr {
  constructor() {
    super('MyScalar', []);
  }
  withArgs(): Expr {
    return new MyScalar();
  }
}
/** class MySymbol(Expr): _diff_wrt = True; is_scalar = False */
class MySymbol extends sj.ExtensionExpr {
  constructor() {
    super('MySymbol', []);
  }
  withArgs(): Expr {
    return new MySymbol();
  }
  override get isScalar(): boolean {
    return false;
  }
}

// ---- sympy.core.basic: Basic.rewrite ---------------------------------------------------

/**
 * class MySin(Expr):
 *     def _eval_rewrite(self, rule, args, **hints):
 *         if rule == cos: return cos(pi/2 - x, evaluate=False)
 *         if rule == sqrt: return sqrt(1 - cos(x)**2)
 */
class MySin extends sj.ExtensionExpr {
  constructor(arg: Expr) {
    super('MySin', [arg]);
  }
  withArgs(args: readonly Expr[]): Expr {
    return new MySin(args[0]!);
  }
  override rewriteSelf(target: string, [a]: readonly Expr[]): Expr | undefined {
    if (target === 'cos') return sj.fn('cos', [sj.sub(sj.mul(sj.pi, half), a!)], { evaluate: false });
    if (target === 'sqrt') return sj.sqrt(sj.sub(1, sj.pow(sj.cos(a!), 2)));
    return undefined;
  }
}
/** The second MySin of the doctest only defines _eval_rewrite_as_cos. */
class MySinCos extends sj.ExtensionExpr {
  constructor(arg: Expr) {
    super('MySin', [arg]);
  }
  withArgs(args: readonly Expr[]): Expr {
    return new MySinCos(args[0]!);
  }
  override rewriteSelf(target: string, [a]: readonly Expr[]): Expr | undefined {
    return target === 'cos' ? sj.fn('cos', [sj.sub(sj.mul(sj.pi, half), a!)], { evaluate: false }) : undefined;
  }
}

// ---- sympy.core.function: expand ----------------------------------------------------------

/**
 * class MyClass(Expr):
 *     def _eval_expand_double(self, *, force=False, **hints):
 *         if not force and len(self.args) > 4: return self
 *         return self.func(*(self.args + self.args))
 */
class MyClass extends sj.ExtensionExpr {
  constructor(...args: sj.ExprLike[]) {
    super('MyClass', args.map((a) => sj.sympify(a)));
  }
  withArgs(args: readonly Expr[]): Expr {
    return new MyClass(...args);
  }
  override expandSelf(hint: string, hints: Readonly<Record<string, unknown>>): Expr | undefined {
    if (hint !== 'double') return undefined;
    if (!hints['force'] && this.args.length > 4) return this;
    return new MyClass(...this.args, ...this.args);
  }
}
const myA = () => new MyClass(1, 2, new MyClass(3, 4));
const myB = () => new MyClass(1, 2, 3, 4, 5);

// ---- sympy.core.sympify ---------------------------------------------------------------------

/** ns = {}; exec('from sympy.core.evalf import bitcount', ns) */
const ns: Record<string, sj.ExprLike | ((...args: Expr[]) => sj.ExprLike)> = { bitcount: checks.bitcount };

// ---- sympy.simplify.simplify -------------------------------------------------------------

/**
 * def my_measure(expr):
 *     count = count_ops(expr, visual=True).subs(POW, 10)
 *     count = count.replace(Symbol, type(S.One))
 */
function myMeasure(e: Expr): Expr {
  const count = sj.subs(sj.countOps(e, { visual: true }), [[new sj.Sym('POW'), 10]]);
  return sj.replace(count, (u) => u instanceof sj.Sym, () => sj.S.One) as Expr;
}

/** A port, or one port per occurrence of a doctest source that occurs after different setup lines. */
/** The simplify docstring example with a custom measure that penalizes powers. */
function simplifyWithMeasure(): unknown {
  const [a, b] = sym('a b', { positive: true });
  const g = sj.add(sj.log(a!), sj.log(b!), sj.mul(sj.log(a!), sj.log(sj.pow(b!, -1))));
  return sj.simplify(g, { measure: myMeasure });
}

// ---- sympy.tensor.tensor: dict updates and commutation groups ------------------------

/** Lorentz, i0, i1 and repl = {Lorentz: diag(1, -1, -1, -1)} of the TensorHead docstring. */
function lorentzRepl() {
  const Lorentz = sj.TensorIndexType('Lorentz', { dummyName: 'L' });
  const [i0, i1] = sj.tensorIndices('i0:2', Lorentz) as [sj.TensorIndex, sj.TensorIndex];
  const repl = new Map<Expr, sj.ArrayInput>([[Lorentz, sj.Matrix.diag(1, -1, -1, -1)]]);
  return { Lorentz, i0, i1, repl };
}
/** G and GH do not commute with themselves and commute with each other (the TensorManager.set_comm docstring). */
function commSetup() {
  const Lorentz = sj.TensorIndexType('Lorentz');
  const [i0, i1] = sj.tensorIndices('i0:5', Lorentz) as [sj.TensorIndex, sj.TensorIndex];
  const A = sj.TensorHead('A', [Lorentz]);
  const G = sj.TensorHead('G', [Lorentz], sj.TensorSymmetry.noSymmetry(1), 'Gcomm');
  const GH = sj.TensorHead('GH', [Lorentz], sj.TensorSymmetry.noSymmetry(1), 'GHcomm');
  sj.TensorManager.setComm('Gcomm', 'GHcomm', 0);
  return { i0, i1, A, G, GH };
}

// ---- sympy.printing.printer: ModOp and the three wrong ways of printing its arguments
const [px, pm] = sym('x m') as [sj.Sym, sj.Sym];

/** The local R subclasses in the upstream printer tests implement the active printer's hook. */
class PrinterHookFixture extends sj.ExtensionExpr {
  constructor(args: readonly Expr[], private readonly showArgument: boolean) { super('R', args); }
  withArgs(args: readonly Expr[]): Expr { return new PrinterHookFixture(args, this.showArgument); }
  override printStr(print: (e: Expr) => string): string { return this.showArgument ? `foo(${print(this.args[0]!)})` : 'foo'; }
  override printLatex(print: (e: Expr) => string): string { return this.printStr(print); }
  printRepr(print: (e: Expr) => string): string { return this.printStr(print); }
}

/** The low- and high-precedence infix functions in test_precedence.py. */
class InfixFixture extends sj.DefinedFunctionCall {
  constructor(name: string, args: readonly Expr[]) { super(name, args, {}); }
  withArgs(args: readonly Expr[]): Expr { return new InfixFixture(this.name, args); }
  strPrecedence(): number { return this.name === 'LowPrecedenceF' ? sj.PRECEDENCE.Mul - 5 : sj.PRECEDENCE.Func; }
  override printStr(print: (e: Expr) => string): string { return this.args.map(print).join(' F '); }
}

/** Reconstruct locally defined classes using the enclosing test, before invoking the normal adapter. */
export function printingFixtureFunction(c: Case, name: string): ((args: Expr[]) => Expr) | undefined {
  if (!('test' in c)) return;
  if (c.test === 'test_printmethod' && name === 'R' && 'line' in c) {
    return (args) => new PrinterHookFixture(args, c.line !== 67 && c.line !== 115);
  }
  if (c.test === 'test_custom_function_precedence_comparison' && ['LowPrecedenceF', 'HighPrecedenceF'].includes(name)) {
    return (args) => new InfixFixture(name, args);
  }
  if (c.test === 'test_function_subclass_different_name' && name === 'mygamma') {
    const mygamma = sj.defineFunction(name, { eval: (a) => {
      const value = sj.gamma(a);
      return value instanceof sj.Fn && value.name === 'gamma' ? undefined : value;
    } });
    return (args) => mygamma(...args);
  }
  return undefined;
}

/** The upstream permutation tests temporarily set Permutation.print_cyclic to False. */
export function withPrintingContext<T>(c: Case, run: () => T): T {
  if (!('test' in c) || !('line' in c)) return run();
  if (c.test === 'test_global_settings' && c.line === 3126) {
    const { imaginaryUnit } = sj.LatexPrinter.globalSettings;
    try {
      sj.LatexPrinter.setGlobalSettings({ imaginaryUnit: 'j' });
      return run();
    } finally {
      sj.LatexPrinter.setGlobalSettings({ imaginaryUnit });
    }
  }
  const arrayForm = c.test === 'test_pretty_Permutation' && (c.line === 417 || c.line === 420)
    || c.test === 'test_latex_permutation' && c.line === 336
    || c.test === 'test_Permutation_Cycle' && c.line === 396
    || c.test === 'test_Permutation' && c.fn === 'srepr';
  return arrayForm ? withPermCyclic(false, run) : run();
}

// ---- sympy.assumptions.relation.binrel: class MyRel(BinaryRelation): name = "R"; is_reflexive = False; Q.R = MyRel()
// with @Q.R.register(Number, Number) def _(n1, n2, assumptions): return ask(Q.zero(n1 - n2 - 1), assumptions)
export const PORTS: Record<string, (() => unknown) | readonly (() => unknown)[]> = {
  'sympy.parsing.latex:expr.evalf(4, subs=dict(a=5, b=2))': () =>
    parseLatex(String.raw`\frac {1 + \sqrt {\a}} {\b}`).evalf(4, { subs: new Map([['a', 5], ['b', 2]]) }),
  'sympy.parsing.latex:func.evalf(subs={"alpha": 2})': () => {
    const integral = parseLatex(String.raw`\int_1^\alpha \dfrac{\mathrm{d}t}{t}`, { backend: 'lark' });
    if (!(integral instanceof Expr)) throw new TypeError('Expected an unambiguous integral');
    // SymPy Integral.evalf evaluates the integral; symjs exposes that step as doit.
    return sj.doit(sj.subs(integral, [[sj.symbol('alpha'), 2]])).evalf(15);
  },
  'sympy.assumptions.relation.binrel:Q.R(2, 1)': () => checks.R(2, 1),
  'sympy.assumptions.relation.binrel:ask(Q.R(2, 1))': () => sj.ask(checks.R(2, 1)),
  'sympy.assumptions.relation.binrel:ask(Q.R(1, 2))': () => sj.ask(checks.R(1, 2)),
  'sympy.assumptions.relation.binrel:ask(Q.R(x, x))': () => sj.ask(checks.R(x, x)),
  // ---- sympy.assumptions.wrapper: class MyAbs(Function) whose eval uses AssumptionsWrapper(x, assumptions) and
  // whose _eval_refine calls eval with the assumptions; refine re-evaluates with the assumed facts
  'sympy.assumptions.wrapper:MyAbs(x).refine(Q.positive(x))': () => sj.refine(checks.MyAbs(sj.symbol('x', { even: true })), sj.Q.positive(sj.symbol('x', { even: true }))),
  // ---- sympy.core.rules: add1 = Transform(lambda x: x + 1); add1_odd = Transform(lambda x: x + 1, lambda x: x%2 == 1)
  'sympy.core.rules:add1[1]': () => new sj.Transform(checks.addOne).at(1),
  'sympy.core.rules:add1[x]': () => new sj.Transform(checks.addOne).at(x),
  'sympy.core.rules:2 in add1_odd': () => new sj.Transform(checks.addOne, checks.isOdd).has(2),
  'sympy.core.rules:add1_odd.get(2, 0)': () => new sj.Transform(checks.addOne, checks.isOdd).get(2, 0),
  'sympy.core.rules:3 in add1_odd': () => new sj.Transform(checks.addOne, checks.isOdd).has(3),
  'sympy.core.rules:add1_odd[3]': () => new sj.Transform(checks.addOne, checks.isOdd).at(3),
  'sympy.core.rules:add1_odd.get(3, 0)': () => new sj.Transform(checks.addOne, checks.isOdd).get(3, 0),
  // ---- sympy.core.relational: MyBasic and MyExpr with their dispatched _eval_is_eq and _eval_is_ge; a = MyBasic(1), b = MyBasic(1)
  'sympy.core.relational:is_eq(a, b)': () => sj.isEq(new checks.MyBasic(1), new checks.MyBasic(1)),
  'sympy.core.relational:is_neq(a, b)': () => sj.isNeq(new checks.MyBasic(1), new checks.MyBasic(1)),
  // a = MyExpr(1), b = MyExpr(2)
  'sympy.core.relational:is_ge(b, a)': () => sj.isGe(new checks.MyExpr(2), new checks.MyExpr(1)),
  'sympy.core.relational:is_le(a, b)': () => sj.isLe(new checks.MyExpr(1), new checks.MyExpr(2)),
  // ---- sympy.core.logic: syms = [Dummy(commutative=False), Dummy()]
  'sympy.core.logic:fuzzy_and(s.is_commutative for s in syms)': () => sj.fuzzyAnd([new sj.Dummy('', { commutative: false }), new sj.Dummy('')].map((d) => d.isCommutative)),
  // ---- sympy.utilities.iterables: Python builtins and lambdas as callbacks
  'sympy.utilities.iterables:sift(range(5), lambda x: x % 2)': () => sj.sift([0, 1, 2, 3, 4], checks.modTwo),
  'sympy.utilities.iterables:sift(range(4), lambda x: x % 2, binary=True)': () => new JsTuple(sj.sift([0, 1, 2, 3], checks.modTwo, { binary: true }).map((part) => new JsList(part))),
  'sympy.utilities.iterables:sift(Tuple(1, pi), lambda x: x.is_rational, binary=True)': () => new JsTuple(sj.sift([sj.S.One, sj.pi], checks.isRationalKey, { binary: true }).map((part) => new JsList(part))),
  'sympy.utilities.iterables:topological_sort((V, E), key=lambda v: -v)': () =>
    new JsList(sj.topologicalSort([[2, 3, 5, 7, 8, 9, 10, 11], [[7, 11], [7, 8], [5, 11], [3, 8], [3, 10], [11, 2], [11, 9], [11, 10], [8, 9]]], checks.negative)),
  "sympy.utilities.iterables:is_sequence('abc', include=str)": () => sj.isSequence('abc', String),
  'sympy.utilities.iterables:is_sequence(generator)': () => sj.isSequence(checks.charGenerator('abc')),
  'sympy.utilities.iterables:is_sequence(generator, include=(str, GeneratorType))': () => sj.isSequence(checks.charGenerator('abc'), [String, sj.GeneratorType]),
  'sympy.utilities.iterables:iterable({}, exclude=str)': () => sj.iterable(new Map(), String),
  'sympy.utilities.iterables:iterable("no", exclude=str)': () => sj.iterable('no', String),
  "sympy.utilities.iterables:minlex(('bb', 'aaa', 'c', 'a'), key=len)": () => new JsTuple(sj.minlex(['bb', 'aaa', 'c', 'a'], { key: checks.len })),
  'sympy.utilities.iterables:runs([0, 1, 2, 2, 1, 4, 3, 2, 2], op=ge)': () => new JsList(sj.runs([0, 1, 2, 2, 1, 4, 3, 2, 2], checks.ge).map((run) => new JsList(run))),
  // e = parse_mathematica("F[7,5,3]")
  'sympy.parsing.mathematica:e.replace(Function("F"), lambda *x: Max(*x)*Min(*x))': () =>
    sj.replace(sj.parseMathematica('F[7,5,3]'), { fn: 'F' }, (...args: Expr[]) => sj.mul(sj.Max(...args), sj.Min(...args))),
  // ---- sympy.matrices.sparsetools: s = lambda d: (1 + d)**2, a function of the position on the diagonal
  'sympy.matrices.sparsetools:banded(5, {0: s, 2: s, -2: 2})': () => {
    const s = (d: number) => sj.pow(sj.add(1, d), 2);
    return sj.banded(5, new Map<number, sj.BandedValue>([[0, s], [2, s], [-2, 2]]));
  },
  // ---- sympy.printing.printer: custom LaTeX of a node (SymPy's _latex(self, printer)); the subcomponents printed with
  // the printer (ok), anew with the settings (doprint: the mode applied again), as str, or with a fresh printer (settings lost)
  'sympy.printing.printer:print_latex(ModOp(x, m))': () => sj.printLatex(new checks.ModOp(px, pm)),
  "sympy.printing.printer:print_latex(ModOp(x, m), mode='inline')  # ok": () => sj.printLatex(new checks.ModOp(px, pm), { mode: 'inline' }),
  "sympy.printing.printer:print_latex(ModOpModeWrong(x, m), mode='inline')  # bad": () => sj.printLatex(new checks.ModOpModeWrong(px, pm), { mode: 'inline' }),
  'sympy.printing.printer:print_latex(ModOp(ModOp(x, m), Integer(7)))  # ok': () => sj.printLatex(new checks.ModOp(new checks.ModOp(px, pm), 7)),
  'sympy.printing.printer:print_latex(ModOpNestedWrong(ModOpNestedWrong(x, m), Integer(7)))  # bad': () => sj.printLatex(new checks.ModOpNestedWrong(new checks.ModOpNestedWrong(px, pm), 7)),
  'sympy.printing.printer:print_latex(ModOp(Float(1) * x, m), full_prec=True)  # ok': () => sj.printLatex(new checks.ModOp(sj.mul(new sj.Float(1), px), pm), { fullPrec: true }),
  'sympy.printing.printer:print_latex(ModOpSettingsWrong(Float(1) * x, m), full_prec=True)  # bad': () => sj.printLatex(new checks.ModOpSettingsWrong(sj.mul(new sj.Float(1), px), pm), { fullPrec: true }),
  // ---- sympy.printing.tableform: a TableForm object (t = TableForm([[5, 7], [4, 2], [10, 3]]), headings='automatic' for as_matrix)
  'sympy.printing.tableform:print(t.as_latex())': () => new sj.TableForm([[5, 7], [4, 2], [10, 3]]).asLatex(),
  'sympy.printing.tableform:t.as_matrix()': () => new sj.TableForm([[5, 7], [4, 2], [10, 3]], { headings: 'automatic' }).asMatrix(),
  // Symbol('') has no counterpart (a symbol has a name); a blank prints the same
  "sympy.printing.tableform:TableForm([[Symbol('.'*(j if not i%2 else 1)) for i in range(3)]\n           for j in range(4)], alignments='rcl')": () =>
    new sj.TableForm([0, 1, 2, 3].map((j) => [0, 1, 2].map((i) => new sj.Sym('.'.repeat(i % 2 ? 1 : j) || ' '))), { alignments: 'rcl' }),
  // ---- sympy.utilities.memoization: @recurrence_memo([1]) def factorial(n, prev): return n * prev[-1]; factorial(4); factorial(3)
  'sympy.utilities.memoization:factorial.cache_length() # cache length can be obtained': () => checks.memoizedFactorial().cacheLength(),
  'sympy.utilities.memoization:factorial.fetch_item(slice(2, 4))': () => checks.memoizedFactorial().fetchItem(2, 4),
  // ---- sympy.utilities.iterables: capture(lambda: pprint(2/x)) prints through the print function capture hands over
  'sympy.utilities.iterables:capture(lambda: pprint(2/x))': () => sj.capture((print) => print(sj.pretty(sj.mul(2, sj.pow(x, -1)), { useUnicode: false }))),
  // ---- sympy.tensor.tensor: Python dict updates (they return None) and the commutation groups of TensorManager
  // F = TensorHead('F', [Lorentz, Lorentz], TensorSymmetry.fully_symmetric(-2)) with the field-strength components
  'sympy.tensor.tensor:repl.update({F(-i0, -i1): [\n[0, Ex/c, Ey/c, Ez/c],\n[-Ex/c, 0, -Bz, By],\n[-Ey/c, Bz, 0, -Bx],\n[-Ez/c, -By, Bx, 0]]})': () => {
    const { Lorentz, i0, i1, repl } = lorentzRepl();
    const [Ex, Ey, Ez, Bx, By, Bz] = sym('E_x E_y E_z B_x B_y B_z') as [sj.Sym, sj.Sym, sj.Sym, sj.Sym, sj.Sym, sj.Sym];
    const [c] = sym('c', { positive: true }) as [sj.Sym];
    const F = sj.TensorHead('F', [Lorentz, Lorentz], sj.TensorSymmetry.fullySymmetric(-2));
    const e = (v: Expr) => sj.mul(v, sj.pow(c, -1));
    const neg = (v: Expr) => sj.neg(v);
    repl.set(F.at(i0.neg(), i1.neg()), [
      [0, e(Ex), e(Ey), e(Ez)],
      [neg(e(Ex)), 0, neg(Bz), By],
      [neg(e(Ey)), Bz, 0, neg(Bx)],
      [neg(e(Ez)), neg(By), Bx, 0],
    ]);
    return null;
  },
  // P = TensorHead('P', [Lorentz], TensorSymmetry.no_symmetry(1)); E, px, py, pz positive
  'sympy.tensor.tensor:repl.update({P(i0): [E, px, py, pz]})': () => {
    const { Lorentz, i0, repl } = lorentzRepl();
    const P = sj.TensorHead('P', [Lorentz], sj.TensorSymmetry.noSymmetry(1));
    const [E, px, py, pz] = sym('E p_x p_y p_z', { positive: true }) as [sj.Sym, sj.Sym, sj.Sym, sj.Sym];
    repl.set(P.at(i0), [E, px, py, pz]);
    return null;
  },
  "sympy.tensor.tensor:TensorManager.set_comm('Gcomm', 'GHcomm', 0)": () => (sj.TensorManager.setComm('Gcomm', 'GHcomm', 0), null),
  'sympy.tensor.tensor:(GH(i1)*G(i0)).canon_bp()': () => {
    const { i0, i1, G, GH } = commSetup();
    return sj.canonBp(sj.mul(GH.at(i1), G.at(i0)));
  },
  'sympy.tensor.tensor:(G(i1)*G(i0)).canon_bp()': () => {
    const { i0, i1, G } = commSetup();
    return sj.canonBp(sj.mul(G.at(i1), G.at(i0)));
  },
  'sympy.tensor.tensor:(G(i1)*A(i0)).canon_bp()': () => {
    const { i0, i1, A, G } = commSetup();
    return sj.canonBp(sj.mul(G.at(i1), A.at(i0)));
  },
  'sympy.core.expr:MyScalar().diff(MyScalar())': () => sj.diff(new MyScalar(), new MyScalar()),

  // DE = DifferentialExtension(log(x) + exp(x), x, handle_first='exp')
  "sympy.integrals.risch:DE.indices('log')": () => new JsList(new DifferentialExtension(sj.add(sj.log(x), sj.exp(x)), x, { handleFirst: 'exp' }).indices('log').map((i) => sj.Rational.of(i))),
  "sympy.integrals.risch:DE.indices('exp')": () => new JsList(new DifferentialExtension(sj.add(sj.log(x), sj.exp(x)), x, { handleFirst: 'exp' }).indices('exp').map((i) => sj.Rational.of(i))),

  // the parameter objects of hyperexpand (SymPy-internal classes, ported as experimental ones)
  'sympy.simplify.hyperexpand:Hyper_Function(ap, bq).build_invariants()': () => {
    const [g, a, b] = new sj.Hyper_Function([half, sj.Rational.of(1n, 3n), sj.Rational.of(-1n, 2n), -2], [1, 2]).buildInvariants();
    const tr = (l: [Expr, number][]) => new JsTuple(l.map(([m, n]) => new JsTuple([m, sj.Rational.of(n)])));
    return new JsTuple([sj.Rational.of(g), tr(a), tr(b)]);
  },
  'sympy.simplify.hyperexpand:G_Function(a, b, [2], [y]).compute_buckets()': () => {
    const t = sj.Rational.of(3n, 2n);
    const bs = new sj.G_Function([1, 3, 2, t], [sj.add(1, y), y, 2, sj.add(y, 3)], [2], [y]).computeBuckets();
    return new JsTuple(bs.map((m) => new JsDict([...m].map(([k, v]) => [k, new JsList(v)] as const))));
  },
  // op = Operator(); op._poly = Poly(x**2 + z*x + y, x)
  'sympy.simplify.hyperexpand:op.apply(z**7, lambda f: f.diff(z))': () =>
    new sj.Operator(sj.add(sj.pow(x, 2), sj.mul(z, x), y), x).apply(sj.pow(z, 7), (f) => sj.diff(f, z)),
  // inc = lambda x: x + 1; dec = lambda x: x - 1
  // rl = minimize(inc, dec); rl(4) and rl = minimize(inc, dec, objective=lambda x: -x); rl(4)
  'sympy.strategies.core:rl(4)': [
    () => sj.minimize((v: Expr) => sj.add(v, 1), (v: Expr) => sj.sub(v, 1))(sj.Rational.of(4)),
    () => sj.minimize((v: Expr) => sj.add(v, 1), (v: Expr) => sj.sub(v, 1), { objective: (v: Expr) => sj.mul(-1, v) })(sj.Rational.of(4)),
  ],
  // tree = [(3, 2), (4, 1)]: a Python list is an array, a tuple a TreeTuple, and the types are the join keys
  'sympy.strategies.tree:treeapply(tree, {list: max, tuple: min})': () =>
    sj.tree.treeapply([new sj.tree.TreeTuple(3, 2), new sj.tree.TreeTuple(4, 1)], new Map<sj.tree.TreeContainer, sj.tree.TreeFunction>([[Array, Math.max], [sj.tree.TreeTuple, Math.min]])),
  // add = lambda *args: sum(args); def mul(*args): (the product of args)
  'sympy.strategies.tree:treeapply(tree, {list: mul, tuple: add})': () =>
    sj.tree.treeapply(
      [new sj.tree.TreeTuple(3, 2), new sj.tree.TreeTuple(4, 1)],
      new Map<sj.tree.TreeContainer, sj.tree.TreeFunction>([
        [Array, (...a: number[]) => a.reduce((p, q) => p * q, 1)],
        [sj.tree.TreeTuple, (...a: number[]) => a.reduce((p, q) => p + q, 0)],
      ]),
    ),
  // key = lambda x: x.as_coeff_Mul()[1]; count = lambda x: x.as_coeff_Mul()[0]
  // combine = lambda cnt, arg: cnt * arg; rl = glom(key, count, combine)
  'sympy.strategies.rl:rl(Add(x, -x, 3*x, 2, 3, evaluate=False))': () =>
    sj.glom(
      (v) => sj.splitCoeff(v)[1],
      (v) => sj.splitCoeff(v)[0],
      (cnt, arg) => sj.mul(cnt, arg),
    )(new sj.Add([x, sj.mul(-1, x), sj.mul(3, x), sj.Rational.of(2), sj.Rational.of(3)])),
  // from sympy.unify.core import partition (an internal helper of the unification algorithm)
  'sympy.unify.core:partition((10, 20, 30, 40), [[0, 1, 2], [3]])': () =>
    new JsTuple(unifyPartition([10, 20, 30, 40].map((i) => sj.Rational.of(i)), [[0, 1, 2], [3]]).map((p) => new JsTuple(p))),
  'sympy.core.expr:MySymbol().diff(MySymbol())': () => sj.diff(new MySymbol(), new MySymbol()),

  // eye(1) is a mutable matrix, S(eye(1)) its immutable copy
  'sympy.core.basic:Basic.is_same(eye(1), S(eye(1)))': () => sj.isSame(sj.MutableDenseMatrix.eye(1), sj.sympify(sj.MutableDenseMatrix.eye(1))),
  'sympy.core.basic:Basic(a + x, x).matches(Basic(a + b + c, b + c))': () => {
    const [a, b, c] = sym('a b c');
    const w = new sj.Wild('x');
    const m = sj.match(sj.Basic(sj.add(a!, b!, c!), sj.add(b!, c!)), sj.Basic(sj.add(a!, w), w));
    return m instanceof Map ? new JsDict([...m]) : null;
  },
  'sympy.core.basic:(x*y).replace(Mul, lambda *args: sin(2*Mul(*args)))': () =>
    sj.replace(sj.mul(x, y), { type: 'Mul' }, (...args: Expr[]) => sj.sin(sj.mul(2, sj.mul(...args)))),
  'sympy.core.basic:(1 + x**(1 + y)).replace(\nlambda x: x.is_Pow and x.exp.is_Add and x.exp.args[0] == 1,\nlambda x: x.base**(1 - (x.exp - 1)))': () =>
    sj.replace(
      sj.add(1, sj.pow(x, sj.add(1, y))),
      (e) => e instanceof sj.Pow && e.exp instanceof sj.Add && e.exp.args[0]!.key === sj.S.One.key,
      (e) => sj.pow((e as sj.Pow).base, sj.sub(1, sj.sub((e as sj.Pow).exp, 1))),
    ),
  'sympy.core.basic:MySin(MySin(x)).rewrite(cos)': () => sj.rewrite(new MySin(new MySin(x)), 'cos'),
  'sympy.core.basic:MySin(x).rewrite(sqrt)': () => sj.rewrite(new MySin(x), 'sqrt'),
  'sympy.core.basic:MySin(x).rewrite(cos)': () => sj.rewrite(new MySinCos(x), 'cos'),

  'sympy.core.function:(1 + 42**f(x).diff(x)).replace(lambda arg: arg.is_Derivative,\n    lambda arg: arg.as_finite_difference())': () => {
    const f = sj.SymFunction('f');
    return sj.replace(
      sj.add(1, sj.pow(42, sj.diff(f(x), x))),
      (e) => e instanceof sj.Derivative,
      (e) => sj.asFiniteDifference(e as sj.Derivative),
    );
  },
  // the combined series objects of sympy.series.formal (FormalPowerSeriesProduct, ...Compose, ...Inverse)
  'sympy.series.formal:f1.product(f2, x).truncate(4)': () => sj.fps(sj.sin(x), x).product(sj.fps(sj.exp(x), x), x).truncate(4),
  'sympy.series.formal:f1.compose(f2, x).truncate()': () => sj.fps(sj.exp(x), x).compose(sj.fps(sj.sin(x), x), x).truncate(),
  'sympy.series.formal:f1.compose(f2, x).truncate(8)': () => sj.fps(sj.exp(x), x).compose(sj.fps(sj.sin(x), x), x).truncate(8),
  'sympy.series.formal:f1.inverse(x).truncate()': () => sj.fps(sj.exp(x), x).inverse().truncate(),
  'sympy.series.formal:f2.inverse(x).truncate(8)': () => sj.fps(sj.cos(x), x).inverse().truncate(8),
  // s = fourier_series(x**2, (x, -pi, pi)): a series with the argument shifted or scaled is not one of a function
  'sympy.series.fourier:s.shiftx(1).truncate()': () => sj.fourierSeries(sj.pow(x, 2), x).shiftx(1).truncate(),
  'sympy.series.fourier:s.scalex(2).truncate()': () => sj.fourierSeries(sj.pow(x, 2), x).scalex(2).truncate(),

  'sympy.core.function:a.expand(double=True)': () => sj.expand(myA(), { double: true }),
  'sympy.core.function:a.expand(double=True, deep=False)': () => sj.expand(myA(), { double: true, deep: false }),
  'sympy.core.function:b.expand(double=True)': () => sj.expand(myB(), { double: true }),
  'sympy.core.function:b.expand(double=True, force=True)': () => sj.expand(myB(), { double: true, force: true }),

  'sympy.core.exprtools:Factors((x*y**2).as_powers_dict()).as_expr()': () => new sj.Factors(sj.asPowersDict(sj.mul(x, sj.pow(y, 2)))).asExpr(),
  'sympy.core.exprtools:a.div(a)': () => {
    const a = new sj.Factors(sj.asPowersDict(sj.mul(x, sj.pow(y, 2))));
    return a.div(a);
  },
  'sympy.core.exprtools:a.div(x*z)': () => new sj.Factors(sj.asPowersDict(sj.mul(x, sj.pow(y, 2)))).div(sj.mul(x, z)),
  'sympy.core.exprtools:a.div(x/z)': () => new sj.Factors(sj.asPowersDict(sj.mul(x, sj.pow(y, 2)))).div(sj.mul(x, sj.pow(z, -1))),
  'sympy.core.exprtools:Factors(2**(2*x + 2)).div(S(8))': () => new sj.Factors(sj.pow(2, sj.add(sj.mul(2, x), 2))).div(8),

  // class Something(dict): pass
  'sympy.core.sympify:sympify(Something())': () => {
    class Something extends Map<unknown, unknown> {}
    return sj.sympify(new Something());
  },
  'sympy.core.sympify:sympify(s, locals=ns)': () => sj.parse('bitcount(42)', { locals: ns }),
  'sympy.core.sympify:ns.update(dict(O=Symbol("O")))  # method 3': () => {
    Object.assign(ns, { O: new sj.Sym('O') });
    return undefined;
  },
  'sympy.core.sympify:sympify("O + 1", locals=ns)': () => sj.parse('O + 1', { locals: { ...ns, O: new sj.Sym('O') } }),
  'sympy.core.sympify:sympify(MyList1())': () => sj.sympify(new checks.MyList1()),
  'sympy.core.sympify:sympify(MyList2())': () => sj.sympify(new checks.MyList2()),

  'sympy.functions.elementary.miscellaneous:(x + 1/sqrt(x)).find(lambda i: i.is_Pow and abs(i.exp) is S.Half)': () =>
    new JsSet(sj.find(sj.add(x, sj.pow(sj.sqrt(x), -1)), (e) => e instanceof sj.Pow && sj.abs(e.exp).key === half.key)),

  'sympy.simplify.simplify:simplify(g, measure=my_measure)': () => simplifyWithMeasure(),
  // the docstring of simplify, repeated in BasisDependent.simplify
  'sympy.vector.basisdependent:simplify(g, measure=my_measure)': () => simplifyWithMeasure(),

  // DMP([ZZ(1), ZZ(1)], ZZ) is the dense representation [1, 1]
  'sympy.polys.polytools:a.per(DMP([ZZ(1), ZZ(1)], ZZ), gens=[y])': () => sj.Poly.from(sj.add(sj.pow(x, 2), 1)).per([1, 1], { gens: [y] }),
  // def func(k, coeff): k = k[0]; return coeff//10**(2-k)
  'sympy.polys.polytools:Poly(x**2 + 20*x + 400).termwise(func)': () =>
    sj.Poly.from(sj.add(sj.pow(x, 2), sj.mul(20, x), 400)).termwise((k, coeff) => sj.floor(sj.mul(coeff, sj.pow(10, -(2 - k[0]!))))),
  // class SexyPrimePredicate(Predicate): name = "sexyprime"; registered for (Integer, Integer)
  'sympy.assumptions.assume:ask(Q.sexyprime(5, 11))': () => {
    const sexyprime = sj.Predicate('sexyprime', (_e, assumptions, [a, b]) =>
      a instanceof sj.Rational && b instanceof sj.Rational && a.q === 1n && b.q === 1n
        ? sj.ask(sj.Q.prime(a), assumptions) === true && sj.ask(sj.Q.prime(b), assumptions) === true && (b.p - a.p === 6n || a.p - b.p === 6n)
        : 'unknown',
    );
    return sj.ask(sexyprime(5, 11));
  },
  // Q.P = Predicate("P")
  'sympy.assumptions.assume:Q.P(1)': () => sj.Predicate('P')(1),
  // class MyOp(Basic): pass
  'sympy.utilities.iterables:flatten([MyOp(S(1), MyOp(S(2), S(3)))], cls=MyOp)': () => sj.flatten([new checks.MyOp(1, new checks.MyOp(2, 3))], { cls: checks.MyOp }),
  // sift(..., lambda x: x.as_base_exp()[0]); the dict is a defaultdict(list)
  'sympy.utilities.iterables:sift([sqrt(x), exp(x), (y**x)**2],\n     lambda x: x.as_base_exp()[0])': () =>
    sj.sift([sj.sqrt(x), sj.exp(x), sj.pow(sj.pow(y, x), 2)], (e: Expr) => sj.asBaseExp(e)[0]),
  // F = lambda x: (2048*pow(x, 2, n) + 32767) % n
  'sympy.parsing.sympy_parser:parse_expr(\'unsplittable\', transformations=standard_transformations +\n(transformation, implicit_multiplication))': () =>
    sj.parseExpr('unsplittable', { transformations: 'implicit', splitSymbols: (name) => !['list', 'of', 'unsplittable', 'names'].includes(name) && sj.tokenSplittable(name) }),
  'sympy.ntheory.factor_:pollard_rho(n, F=F)': () => {
    const n = 16843009n;
    return sj.pollardRho(n, { F: (v: bigint) => (2048n * ((v * v) % n) + 32767n) % n });
  },
  // Permutation.from_sequence('SymPy', key=lambda x: x.lower())
  "sympy.combinatorics.permutations:Permutation.from_sequence('SymPy', key=lambda x: x.lower())": () =>
    sj.Permutation.fromSequence('SymPy', (c: string) => c.toLowerCase()),
  // G = PermutationGroup(Cycle(2, 3)(4, 5), Cycle(1, 2, 3, 4, 5)); p2 = Permutation(Cycle(1, 2, 3))
  'sympy.combinatorics.permutations:G.contains(p2,strict=False)': () => {
    const gens = [new sj.Permutation(new sj.Cycle(2, 3).call(4, 5) as sj.Cycle), new sj.Permutation(new sj.Cycle(1, 2, 3, 4, 5))];
    const degree = Math.max(...gens.map((g) => g.size));
    const key = (q: sj.Permutation) => new sj.Permutation(q, { size: degree }).arrayForm.join(',');
    const seen = new Map<string, sj.Permutation>([[key(new sj.Permutation([], { size: degree })), new sj.Permutation([], { size: degree })]]);
    const queue = [...seen.values()];
    while (queue.length) {
      const q = queue.pop()!;
      for (const g of gens) {
        const r = q.mul(g);
        if (!seen.has(key(r))) {
          seen.set(key(r), r);
          queue.push(r);
        }
      }
    }
    // strict=False: the permutation is resized to the degree of the group
    return seen.has(key(new sj.Permutation(new sj.Cycle(1, 2, 3))));
  },

  // ---- combinatorics: objects the extractor cannot serialize ----
  'sympy.combinatorics.partitions:IntegerPartition([1]*3 + [2] + [3]*4).as_dict()': () => new sj.IntegerPartition([1, 1, 1, 2, 3, 3, 3, 3]).asDict(),
  // superset = [1, 3, 2, 5, 4]
  'sympy.combinatorics.subsets:Subset.subset_indices([3, 2, 1], superset)': () => sj.Subset.subsetIndices([3, 2, 1], [1, 3, 2, 5, 4]),
  'sympy.combinatorics.subsets:Subset.subset_indices([1, 6], superset)': () => sj.Subset.subsetIndices([1, 6], [1, 3, 2, 5, 4]),
  'sympy.combinatorics.subsets:Subset.subset_indices([], superset)': () => sj.Subset.subsetIndices([], [1, 3, 2, 5, 4]),
  // a = Prufer([[0, 1], [0, 2], [0, 3]])
  'sympy.combinatorics.prufer:a.prufer_rank()': () =>
    new sj.Prufer([
      [0, 1],
      [0, 2],
      [0, 3],
    ]).pruferRank(),

  // ---- sympy.simplify.epathtools: EPath methods ----
  // path = EPath("/*/[0]/Symbol"); expr = [((x, 1), 2), ((3, y), z)]
  'sympy.simplify.epathtools:path.apply(expr, lambda expr: expr**2)': () =>
    sj.epath('/*/[0]/Symbol').apply(
      [
        [[x, 1], 2],
        [[3, y], z],
      ],
      (e: Expr) => sj.pow(e, 2),
    ),
  // path = EPath("/*/*/Symbol"); expr = t + sin(x + 1) + cos(x + y + E)
  'sympy.simplify.epathtools:path.apply(expr, lambda expr: 2*expr)': () =>
    sj.epath('/*/*/Symbol').apply(sj.add(new sj.Sym('t'), sj.sin(sj.add(x, 1)), sj.cos(sj.add(x, y, sj.E))), (e: Expr) => sj.mul(2, e)),
  // the two occurrences follow the two setups above
  'sympy.simplify.epathtools:path.select(expr)': [
    () =>
      sj.epath('/*/[0]/Symbol').select([
        [[x, 1], 2],
        [[3, y], z],
      ]),
    () => sj.epath('/*/*/Symbol').select(sj.add(new sj.Sym('t'), sj.sin(sj.add(x, 1)), sj.cos(sj.add(x, y, sj.E)))),
  ],

  // ---- sympy.polys.numberfields.minpoly: the domain QQ.algebraic_field(sqrt(2)) ----
  'sympy.polys.numberfields.minpoly:minimal_polynomial(sqrt(2), x, domain=QQ.algebraic_field(sqrt(2)))': () => sj.minimalPolynomial(sj.sqrt(2), x, { domain: 'QQ<sqrt(2)>' }),

  // ---- sympy.simplify.fu: a measure given as a lambda ----
  'sympy.simplify.fu:fu(sin(x)/cos(x), measure=lambda x: -x.count_ops()) # maximize op count': () =>
    sj.fu(sj.mul(sj.sin(x), sj.pow(sj.cos(x), -1)), { measure: (e: Expr) => -sj.countOps(e) }),

  // ---- sympy.sets: Range and DisjointUnion objects (the extractor does not serialize them) ----
  'sympy.sets.fancysets:Range(0, 10, 2).intersect(Interval(3, 7))': () => sj.Intersection(sj.Range.of(0, 10, 2), sj.Interval.of(3, 7)),
  'sympy.sets.fancysets:Range(3).intersect(Interval(4, oo))': () => sj.Intersection(sj.Range.of(0, 3), sj.Interval.of(4, sj.oo)),
  'sympy.sets.fancysets:Range(3).intersect(Range(4, oo))': () => sj.Intersection(sj.Range.of(0, 3), sj.Range.of(4, sj.oo)),
  // A = FiniteSet(1, 2, 3); B = Interval(0, 5); C = FiniteSet(x, y, z)
  'sympy.sets.sets:DisjointUnion(A, B).rewrite(Union)': () => sj.DisjointUnion(sj.FiniteSet.of(1, 2, 3), sj.Interval.of(0, 5)).rewriteAsUnion(),
  'sympy.sets.sets:DisjointUnion(C, C).rewrite(Union)': () => sj.DisjointUnion(sj.FiniteSet.of(x, y, z), sj.FiniteSet.of(x, y, z)).rewriteAsUnion(),

  // ---- sympy.core.containers: D = Dict({1: 'one', 2: 'two'}) (strings are sympified to symbols) ----
  "sympy.core.containers:D.has(Symbol('one')) # searches keys and values": () =>
    sj.Dict(new Map<sj.ExprLike, sj.ExprLike>([[1, sj.symbol('one')], [2, sj.symbol('two')]])).has(sj.symbol('one')),

  // ---- sympy.solvers.diophantine.diophantine: equation-type objects and DiophantineSolutionSet ----
  ...diophantinePorts(),

  // ---- sympy.polys.numberfields.galois_resolvents: R = Resolvent(F, X, s); its conjugates are Python lambdas ----
  ...Object.fromEntries([0, 1, 2].map((i) => [`sympy.polys.numberfields.galois_resolvents:R.root_lambdas[${i}](*X)`, () => {
    const X = ['X0', 'X1', 'X2', 'X3'].map((n) => sj.symbol(n));
    const [X0, X1, X2, X3] = X as [sj.Sym, sj.Sym, sj.Sym, sj.Sym];
    const s = [[0, 1, 2, 3], [1, 0, 2, 3], [3, 1, 2, 0]].map((a) => new sj.Permutation(a));
    const R = new sj.Resolvent(sj.add(sj.mul(X0, X2), sj.mul(X1, X3)), X, s);
    return R.rootLambdas[i]!(...X);
  }])),
};

/** The doctests of the Diophantine equation classes, with the objects their setup lines create. */
function diophantinePorts(): Record<string, () => unknown> {
  const m = 'sympy.solvers.diophantine.diophantine:';
  const P = (s: string) => sj.parse(s);
  const [t, u] = sym('t u');
  const pq = (a: sj.ExprLike, b: sj.ExprLike) => [a, b];
  // s1 = DiophantineSolutionSet([x, y], [t, u]) and so on
  const dss = () => new sj.DiophantineSolutionSet([x, y], [t!, u!]);
  const s3 = () => {
    const s = dss();
    s.add([sj.pow(t!, 2), sj.add(t!, u!)]);
    return s;
  };
  return Object.fromEntries(
    Object.entries({
      'b1.matches()': () => new sj.BinaryQuadratic(P('x**3 + y**2 + 1')).matches(),
      'b2.matches()': () => new sj.BinaryQuadratic(P('x**2 + y**2 + 2*x + 2*y + 2')).matches(),
      'b2.solve()': () => new sj.BinaryQuadratic(P('x**2 + y**2 + 2*x + 2*y + 2')).solve(),
      'c1.matches()': () => new sj.CubicThue(P('x**3 + y**2 + 1')).matches(),
      's1.add((2, 3))': () => dss().add(pq(2, 3)),
      's1.add((-1, u))': () => dss().add(pq(-1, u!)),
      's2.add((3, 4))': () => dss().add(pq(3, 4)),
      's3.add((t**2, t + u))': () => s3().add([sj.pow(t!, 2), sj.add(t!, u!)]),
      's3.subs({t: 2, u: 3})': () => s3().subs(new Map([[t!, 2], [u!, 3]])),
      's3.subs(t, -1)': () => s3().subs(t!, -1),
      's3.subs(t, 3)': () => s3().subs(t!, 3),
      'GeneralPythagorean(a**2 + b**2 + c**2 - d**2).solve()': () => new sj.GeneralPythagorean(P('a**2 + b**2 + c**2 - d**2')).solve(),
      'GeneralPythagorean(9*a**2 - 4*b**2 + 16*c**2 + 25*d**2 + e**2).solve(parameters=[x, y, z, t])': () =>
        new sj.GeneralPythagorean(P('9*a**2 - 4*b**2 + 16*c**2 + 25*d**2 + e**2')).solve({ parameters: [x, y, z, t!] }),
      'GeneralSumOfEvenPowers(a**4 + b**4 - (2**4 + 3**4)).solve()': () => new sj.GeneralSumOfEvenPowers(P('a**4 + b**4 - (2**4 + 3**4)')).solve(),
      'GeneralSumOfSquares(a**2 + b**2 + c**2 + d**2 + e**2 - 2345).solve()': () => new sj.GeneralSumOfSquares(P('a**2 + b**2 + c**2 + d**2 + e**2 - 2345')).solve(),
      'HomogeneousTernaryQuadratic(x**2 + y**2 - 3*z**2 + x*y).solve()': () => new sj.HomogeneousTernaryQuadratic(P('x**2 + y**2 - 3*z**2 + x*y')).solve(),
      'HomogeneousTernaryQuadratic(3*x**2 + y**2 - 3*z**2 + 5*x*y + y*z).solve()': () => new sj.HomogeneousTernaryQuadratic(P('3*x**2 + y**2 - 3*z**2 + 5*x*y + y*z')).solve(),
      'HomogeneousTernaryQuadraticNormal(4*x**2 - 5*y**2 + z**2).solve()': () => new sj.HomogeneousTernaryQuadraticNormal(P('4*x**2 - 5*y**2 + z**2')).solve(),
      'l1.matches() # is this equation linear': () => new sj.Linear(P('2*x - 3*y - 5')).matches(),
      'l1.solve() # solves equation 2*x - 3*y - 5 == 0': () => new sj.Linear(P('2*x - 3*y - 5')).solve(),
      'Linear(2*x - 3*y - 4*z -3).solve()': () => new sj.Linear(P('2*x - 3*y - 4*z -3')).solve(),
      'Univariate((x - 2)*(x - 3)**2).solve() # solves equation (x - 2)*(x - 3)**2 == 0': () => new sj.Univariate(P('(x - 2)*(x - 3)**2')).solve(),
    }).map(([k, f]) => [m + k, f]),
  );
}

// ---- sympy.crypto.crypto: round_trip is a Python lambda of the doctest (decipher_bifid5 of encipher_bifid5)
PORTS['sympy.crypto.crypto:round_trip(msg.replace("J", j), key).replace(j, "J")'] = () => sj.decipherBifid5(sj.encipherBifid5('JOSIE'.replace('J', 'QIQ'), 'a'), 'a').replace('QIQ', 'J');

// ---- sympy.combinatorics.permutations: the transpositions printed by a Python generator expression
PORTS["sympy.combinatorics.permutations:print(''.join(str(c) for c in t))"] = () =>
  new sj.Permutation([[1, 2, 3], [0, 4, 5, 6, 7]]).transpositions().map((c) => `(${c.join(', ')})`).join('');

// ---- sympy.tensor.functions: class NewExpr(Expr) with shape registered as the shape of its first argument
class NewExpr extends sj.ExtensionExpr {
  constructor(arg: Expr) {
    super('NewExpr', [arg]);
  }
  withArgs(args: readonly Expr[]): Expr {
    return new NewExpr(args[0]!);
  }
  /** @shape.register(NewExpr): the shape of expr.args[0] */
  get shape(): sj.Dimension[] {
    return sj.shape(this.args[0]);
  }
}
PORTS['sympy.tensor.functions:shape(NewExpr(M))'] = () => sj.shape(new NewExpr(sj.ImmutableMatrix(sj.Matrix.of([[1], [2]]))));

// ---- sympy.polys.orderings: O = build_product_order(...) is called as a function
PORTS['sympy.polys.orderings:O((1, 2, 3, 4))'] = () => {
  const [a, b, c, d] = sym('x y z t') as [sj.Sym, sj.Sym, sj.Sym, sj.Sym];
  return sj.buildProductOrder([['grlex', a, b], ['grlex', c, d]], [a, b, c, d]).key([1, 2, 3, 4]);
};

// ---- sympy.polys.densebasic: h = lambda x, y, z: 2*x + y - z
{
  const h = (u: unknown, v: unknown, w: unknown): unknown => sj.add(sj.mul(2, u as Expr), v as Expr, sj.mul(-1, w as Expr));
  const n = (k: number): Expr => sj.Rational.of(k);
  PORTS['sympy.polys.densebasic:dup_apply_pairs([1, 2, 3], [3, 2, 1], h, (1,), ZZ)'] = () => sj.dupApplyPairs([n(1), n(2), n(3)], [n(3), n(2), n(1)], h, [n(1)], sj.ZZ);
  PORTS['sympy.polys.densebasic:dmp_apply_pairs([[1], [2, 3]], [[3], [2, 1]], h, (1,), 1, ZZ)'] = () => sj.dmpApplyPairs([[n(1)], [n(2), n(3)]], [[n(3)], [n(2), n(1)]], h, [n(1)], 1, sj.ZZ);
}

// ---- sympy.polys.polyclasses: the multivariate DMP methods, through the dense functions they call
{
  const n = (k: number): Expr => sj.Rational.of(k);
  const show = (v: unknown): string => (Array.isArray(v) ? `[${v.map(show).join(', ')}]` : String(v));
  const dmp = (rep: unknown): { toString(): string } => ({ toString: () => `DMP_Python(${show(rep)}, ZZ)` });
  const m = 'sympy.polys.polyclasses:';
  PORTS[`${m}DMP([[[ZZ(1)]], [[ZZ(1)], [ZZ(2)]]], ZZ).exclude()`] = () => {
    const [J, f] = sj.dmpExclude([[[n(1)]], [[n(1)], [n(2)]]], 2, sj.ZZ);
    return [J, dmp(f)];
  };
  const f = [[[n(2)], [n(1), n(0)]], [[]]];
  PORTS[`${m}DMP([[[ZZ(2)], [ZZ(1), ZZ(0)]], [[]]], ZZ).permute([1, 0, 2])`] = () => dmp(sj.dmpPermute(f, [1, 0, 2], 2, sj.ZZ));
  PORTS[`${m}DMP([[[ZZ(2)], [ZZ(1), ZZ(0)]], [[]]], ZZ).permute([1, 2, 0])`] = () => dmp(sj.dmpPermute(f, [1, 2, 0], 2, sj.ZZ));
}

// Function subclass fixtures from the upstream unit tests.
const functionTestModule = 'sympy.core.tests.test_function';
const argumentCounts = (f: (...args: never[]) => unknown): unknown => {
  const counts = sj.arity(f);
  return sj.isNoMatch(counts) ? sj.Naturals0 : sj.finiteSet(...(typeof counts === 'number' ? [counts] : counts));
};
const zeroArgumentFunction = sj.defineFunction('myfunc', { eval: () => undefined });
const oneArgumentFunction = sj.defineFunction('myfunc', { eval: (_x) => undefined });
const variadicFunction = sj.defineFunction('myfunc', { eval: (..._args) => undefined });
for (const [line, f, applied, args] of [
  [143, zeroArgumentFunction, false, []], [144, zeroArgumentFunction, true, []],
  [152, oneArgumentFunction, false, [x]], [153, oneArgumentFunction, true, [x]],
  [161, variadicFunction, false, [x]], [162, variadicFunction, true, [x]],
] as const) {
  const src = `assert myfunc${applied ? `(${args.length ? 'x' : ''})` : ''}.nargs == ${line < 150 ? 'FiniteSet(0)' : line < 160 ? 'FiniteSet(1)' : 'S.Naturals0'}`;
  PORTS[`${functionTestModule}:${line}:${src}`] = () => {
    return argumentCounts(applied ? sj.func(f(...args)) : f);
  };
}
const f1: sj.FunctionDefinition = { nargs: 2 };
const f2: sj.FunctionDefinition = { ...f1 };
const f3: sj.FunctionDefinition = { ...f2 };
const f4: sj.FunctionDefinition = { ...f3, nargs: [1, 2] };
const f5: sj.FunctionDefinition = { ...f4 };
const f6: sj.FunctionDefinition = { ...f5 };
const f7: sj.FunctionDefinition = { ...f6, nargs: undefined };
const f8: sj.FunctionDefinition = { ...f7 };
const f9: sj.FunctionDefinition = { ...f8 };
const f10: sj.FunctionDefinition = { ...f9, nargs: 1 };
const f11: sj.FunctionDefinition = { ...f10 };
[f1, f2, f3, f4, f5, f6, f7, f8, f9, f10, f11].forEach((definition, i) => {
  const name = `f${i + 1}`;
  const expected = i < 3 ? 'FiniteSet(2)' : i < 6 ? 'FiniteSet(1, 2)' : i < 9 ? 'S.Naturals0' : 'FiniteSet(1)';
  PORTS[`${functionTestModule}:assert ${name}.nargs == ${expected}`] = () => argumentCounts(sj.defineFunction(name, definition));
});
PORTS[`${functionTestModule}:assert mf.diff(x) == Derivative(mf, x)`] = () => sj.diff(sj.defineFunction('myfunc', { nargs: 1, fdiff: () => sj.NoMatch })(x), x);
const myFunction = sj.defineFunction('my_function', {
  eval: (arg) => arg.equals(0) ? 0 : undefined,
  fdiff: (args) => sj.cos(args[0] ?? sj.S.Zero),
});
const myFunction2 = sj.defineFunction('my_function2', {
  eval: (arg) => arg.equals(0) ? 1 : undefined,
  fdiff: (args) => sj.mul(-1, sj.sin(args[0] ?? sj.S.Zero)),
});
const interfaceModule = 'sympy.functions.elementary.tests.test_interface';
PORTS[`${interfaceModule}:assert my_function(x).series(x, 0, 10) == sin(x).series(x, 0, 10)`] = () => sj.series(myFunction(x), x, 0, 10);
PORTS[`${interfaceModule}:assert limit(my_function(x)/x, x, 0) == 1`] = () => sj.limit(sj.mul(myFunction(x), sj.pow(x, -1)), x, 0);
PORTS[`${interfaceModule}:assert my_function2(x).series(x, 0, 10) == cos(x).series(x, 0, 10)`] = () => sj.series(myFunction2(x), x, 0, 10);

// Local predicates and print callbacks from test_query.py and test_iterables.py.
class MyAskHandler extends sj.AskHandler {
  static Symbol(): sj.Truth { return true; }
}

class MersenneHandler extends sj.AskHandler {
  static Integer(expr: Expr): sj.Truth {
    return sj.ask(sj.Q.integer(sj.log(sj.add(expr, 1), 2))) === true ? true : 'unknown';
  }
  static Symbol(expr: Expr, assumptions: Expr): sj.Truth {
    return sj.conjuncts(assumptions).some((a) => a.equals(expr)) ? true : 'unknown';
  }
}

function sexyPrimes(args: sj.Rational[], assumptions: Expr): boolean {
  const sorted = args.sort((a, b) => Number(a.p - b.p));
  return sorted.every((a, i) => {
    const previous = sorted[i - 1];
    return sj.ask(sj.Q.prime(a), assumptions) === true && (!previous || a.sub(previous).equals(6));
  });
}

const queryFixtures: Record<string, (p: sj.Predicate) => void> = {
  'test_key_extensibility:my_key': (p) => sj.registerHandler(p, MyAskHandler),
  'test_key_extensibility:MyPredicate': (p) => p.register([sj.Sym], MyAskHandler.Symbol),
  'test_custom_AskHandler:mersenne': (p) => sj.registerHandler(p, MersenneHandler),
  'test_custom_AskHandler:MersennePredicate': (p) => {
    p.register(['Integer'], MersenneHandler.Integer);
    p.register([sj.Sym], MersenneHandler.Symbol);
  },
  'test_polyadic_predicate:SexyPredicate': (p) => {
    p.register(['Integer', 'Integer'], (a, b, assumptions) => sexyPrimes([a, b], assumptions));
    p.register(['Integer', 'Integer', 'Integer'], (a, b, c, assumptions) => sexyPrimes([a, b, c], assumptions));
  },
};

/** Install the predicate under its serialized name while the normal ask adapter replays the assertion. */
export function withQueryFixture<T>(c: Case & { test: string }, run: () => T): T {
  if (c.module !== 'sympy.assumptions.tests.test_query') return run();
  const name = c.args?.[0]?.name;
  if (typeof name !== 'string') return run();
  const setup = queryFixtures[`${c.test}:${name}`];
  if (!setup) return run();
  const previous = sj.Q[name];
  try {
    const predicate = sj.Predicate(name);
    sj.Q[name] = predicate;
    setup(predicate);
    return run();
  } finally {
    if (previous) sj.Q[name] = previous;
    else delete sj.Q[name];
  }
}

function printBins(values: number[]): string {
  return sj.capture((print) => {
    for (const ordered of [null, 0, 1, 10, 11]) {
      print('ordered =', ordered ?? 'None');
      for (const bins of sj.kbins(values, 2, ordered)) print('   ', fmt(new JsList(bins.map((bin) => new JsList(bin)))));
    }
  });
}

export function capturedIterable(c: Case & { test: string; line: number }): string | undefined {
  if (c.module !== 'sympy.utilities.tests.test_iterables' || c.fn !== 'capture') return;
  if (c.test === 'test_kbins' && c.line === 741) return printBins([0, 0, 1]);
  if (c.test === 'test_kbins' && c.line === 770) return printBins([0, 1, 2]);
  if (c.test === 'test_multiset_permutations' && c.line === 425) {
    return sj.capture((print) => {
      for (let i = 1; i <= 6; i++) {
        print(i);
        for (const permutation of sj.multisetPermutations([0, 0, 1, 0, 1], i)) print(fmt(new JsList(permutation)));
      }
    });
  }
  return undefined;
}

/** Repeated sources can have a different translation for each preceding setup. */
export function portFor(c: Case): (() => unknown) | undefined {
  const entry = PORTS[`${c.module}:${'line' in c ? c.line : ''}:${c.src}`] ?? PORTS[`${c.module}:${c.src}`];
  if (typeof entry === 'function' || entry === undefined) return entry;
  let cases = occurrenceCases.get(c.category);
  if (!cases) {
    cases = [...readCases('doctest', c.category)];
    occurrenceCases.set(c.category, cases);
  }
  const same = cases.filter((d) => d.module === c.module && d.src === c.src);
  return entry[Math.max(0, same.findIndex((d) => d.expected === c.expected))];
}
const occurrenceCases = new Map<string, Case[]>();
