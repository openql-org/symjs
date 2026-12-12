// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { ADAPTERS, JsList, JsTuple, JsPred, deserialize, matches, runCase, solvesDsolveCase } from './harness';
import type { Case } from './harness';
import * as sj from '../../packages/symjs/src';
import { runTestCase, type TestCase } from './unittest-harness';

import { readCases } from './corpus';

const corpus = { cases: [...readCases('doctest')] };

it('converts ground constants to polynomials for dense ring algorithms', () => {
  const cases = JSON.parse(readFileSync(new URL('./unittest/polys.json', import.meta.url), 'utf8')) as TestCase[];
  const selected = cases.filter((c) => ['.dup_zz_heu_gcd', '.dup_rr_prs_gcd', '.dup_factor_list', '.dmp_factor_list'].includes(c.fn)
    && c.args?.every((a) => a.t === 'Rational'));
  expect(selected.length).toBeGreaterThan(20);
  for (const c of selected) expect(runTestCase(c), c.src).toEqual({ status: 'pass' });
});

it('replays rectangular root counts through the public dense root API', () => {
  const cases = JSON.parse(readFileSync(new URL('./unittest/polys.json', import.meta.url), 'utf8')) as TestCase[];
  const selected = cases.filter((c) => c.fn === '.dup_count_complex_roots');
  expect(selected).toHaveLength(105);
  for (const c of selected) expect(runTestCase(c), c.src).toEqual({ status: 'pass' });
});

it('preserves polynomial indices and optional bases in joint real-root isolation', () => {
  const cases = JSON.parse(readFileSync(new URL('./unittest/polys.json', import.meta.url), 'utf8')) as TestCase[];
  const selected = cases.filter((c) => c.fn === '.dup_isolate_real_roots_list');
  expect(selected).toHaveLength(21);
  for (const c of selected) expect(runTestCase(c), c.src).toEqual({ status: 'pass' });
});

it('replays real-root isolation, refinement and counting conventions', () => {
  const cases = JSON.parse(readFileSync(new URL('./unittest/polys.json', import.meta.url), 'utf8')) as TestCase[];
  const names = ['.dup_isolate_real_roots_sqf', '.dup_isolate_real_roots', '.dup_refine_real_root', '.dup_count_real_roots'];
  const selected = cases.filter((c) => names.includes(c.fn));
  expect(selected).toHaveLength(161);
  for (const c of selected) expect(runTestCase(c), c.src).toEqual({ status: 'pass' });
});

it('converts relation constructor keywords and sign-reversal attributes', () => {
  const x = { t: 'Symbol', name: 'x', assume: {} };
  const y = { t: 'Symbol', name: 'y', assume: {} };
  const one = { t: 'Rational', p: '1', q: '1' };
  const base = { module: 'sympy.core.relational', category: 'core', src: '', args: [], kwargs: {} };
  for (const [fn, expected] of [['.reversed', 'y > x'], ['.reversedsign', '-x > -y'], ['.negated', 'x >= y']] as const) {
    expect(runCase({ ...base, fn, self: { t: 'Rel', op: 'StrictLessThan', args: [x, y] }, expected })).toEqual({ status: 'pass' });
  }
  expect(runCase({ ...base, fn: 'Equality', args: [one, one], kwargs: { evaluate: { t: 'Js', v: false } }, expected: 'Eq(1, 1)' })).toEqual({ status: 'pass' });
  expect(runCase({ ...base, fn: 'Equality', args: [one, one], kwargs: { invalid: one }, expected: '' })).toEqual({ status: 'unsupported', reason: 'kwargs invalid' });
  expect(String(deserialize({ t: 'Rel', op: 'Equality', args: [one, one] }))).toBe('Eq(1, 1)');
  expect(runCase({ ...base, fn: 'unchanged', args: [{ t: 'Type', name: 'Equality' }, x, y], expected: 'True' })).toEqual({ status: 'pass' });
  for (const name of ['Eq', 'Equality']) expect(runCase({ ...base, fn: 'unchanged', args: [{ t: 'Type', name }, { t: 'Tuple', items: [one, x] }, { t: 'Tuple', items: [one, one] }], expected: 'True' })).toEqual({ status: 'pass' });
});

it('uses assumption queries for wildcard predicates', () => {
  expect(new JsPred('is_positive').test(sj.S.One)).toBe(true);
  expect(new JsPred('is_positive').test(sj.S.NegOne)).toBe(false);
  expect(new JsPred('is_positive').test(new sj.Sym('x'))).toBe(false);
  expect(new JsPred('is_integer').test(sj.S.One)).toBe(true);
  expect(new JsPred('is_integer').test(sj.Rational.of(1, 2))).toBe(false);
  expect(() => new JsPred('missing').test(sj.S.One)).toThrow('predicate missing');
});

it('unpacks differentiation variable-order pairs', () => {
  const x = new sj.Sym('x'), y = new sj.Sym('y');
  const differentiate = ADAPTERS['.diff'];
  if (differentiate === undefined) throw new TypeError('missing differentiation adapter');
  expect(differentiate([new JsTuple([x, sj.sympify(2)]), x], {}, x.pow(2))).toBe(sj.S.Zero);
  expect(String(differentiate([x, new JsTuple([y, sj.S.Zero])], {}, x.pow(2)))).toBe('2*x');
  expect(String(differentiate([new JsList([x, sj.S.One])], {}, x.pow(2)))).toBe('2*x');
  expect(() => differentiate([new JsTuple([x])], {}, x)).toThrow('diff requires a (variable, order) pair');
  expect(() => differentiate([new JsTuple([x, sj.S.One]), sj.S.Zero], {}, x)).toThrow('diff variable-order pair cannot be followed by a number');
});

it('converts sequence recurrence counts to integer indices', () => {
  const cases = corpus.cases.filter((c) => c.module === 'sympy.series.sequences' && c.fn === '.find_linear_recurrence');
  expect(cases).toHaveLength(8);
  for (const c of cases) expect(['pass', 'equivalent'], c.src).toContain(runCase(c).status);
  const c = cases.find((entry) => entry.src === 'sequence(n**2).find_linear_recurrence(10)');
  const n = c?.args?.[0];
  if (c === undefined || n === undefined) throw new TypeError('missing recurrence fixture');
  expect(runCase({ ...c, args: [], kwargs: { n, d: { t: 'Js', v: null } } }).status).toBe('pass');
});

it('preserves ImageSet representatives and compares sparse rows independently of empty storage', () => {
  for (const c of corpus.cases.filter((c) => (c.module === 'sympy.solvers.solveset' && c.src === 'pprint(sd(f3, x, S.Reals), use_unicode=False)') || (c.module === 'sympy.polys.matrices.sdm' && c.src === 'B'))) expect(runCase(c).status).toBe('pass');
  const m = sj.SDM.fromList([[sj.S.Zero, sj.sympify(2)], [sj.S.Zero, sj.S.Zero]], [2, 2], sj.QQ);
  expect(matches(m.copy(), '{0: {1: 2}, 1: {}}')).toBe(true);
  expect(matches(m.copy(), '{0: {1: 3}, 1: {}}')).toBe(false);
  expect(matches(m.copy(), '{0: {1: 2}, 2: {}}')).toBe(false);
});

it('replays hypergeometric formula bases and parameter objects', () => {
  const cases = corpus.cases.filter((c) => c.module === 'sympy.simplify.hyperexpand');
  expect(cases.some((c) => c.self?.t === 'PublicObject')).toBe(true);
  for (const c of cases) expect(['pass', 'equivalent'], c.src).toContain(runCase(c).status);
});

it('converts trigonometric function hints and nested integral limits', () => {
  const cases = corpus.cases.filter((c) => c.fn === 'trigsimp_groebner' || (c.module === 'sympy.concrete.expr_with_limits' && c.fn === '.limits'));
  expect(cases.length).toBeGreaterThan(8);
  for (const c of cases) expect(['pass', 'equivalent'], c.src).toContain(runCase(c).status);
  const x = sj.symbol('x'), y = sj.symbol('y');
  const nested = new sj.Integral([new sj.Integral([x.mul(y), x, sj.S.Zero, sj.S.One]), y]);
  expect(matches(ADAPTERS['.limits']!([], {}, nested), '((x, 0, 1), (y,))')).toBe(true);
});

it('replays the supported receiver families through the public API', () => {
  const modules = [
    'sympy.combinatorics.subsets', 'sympy.combinatorics.graycode', 'sympy.combinatorics.prufer',
    'sympy.logic.algorithms.dpll2', 'sympy.core.rules', 'sympy.ntheory.ecm', 'sympy.assumptions.wrapper',
  ];
  const tags = new Set(['PublicObject', 'GrayCode', 'SATSolver', 'SATLevel', 'Transform', 'ECMPoint']);
  const cases = corpus.cases.filter((c) => modules.includes(c.module) && c.self !== undefined && tags.has(c.self.t));
  expect(cases.length).toBeGreaterThan(90);
  for (const c of cases) expect(runCase(c), `${c.module}: ${c.src}`).toEqual({ status: 'pass' });
});

it('preserves expression keys in factor dictionaries', () => {
  const one = { t: 'Rational', p: '1', q: '1' };
  const two = { t: 'Rational', p: '2', q: '1' };
  const result = deserialize({ t: 'PublicObject', cls: 'Factors', args: [{ t: 'Dict', items: [[two, one]] }] });
  expect(result).toBeInstanceOf(sj.Factors);
  if (!(result instanceof sj.Factors)) throw new TypeError('Factors expected');
  expect(String(result.asExpr())).toBe('2');
  expect([...result.factors.keys()][0]).toBeInstanceOf(sj.Rational);
});

it('keeps unsupported constructors explicit', () => {
  expect(() => deserialize({ t: 'PublicObject', cls: 'MissingClass', args: [] })).toThrow('class MissingClass');
});

it('selects assignment components before comparing values or text', () => {
  const c: Case = { module: 'sympy.polys.polytools', category: 'polys', src: 'part', fn: 'factor_list', expected: '[2, 3]', pick: 1 };
  const values = [
    new JsTuple([1, new JsList([2, 3])]), new JsList([1, [2, 3]]), [1, [2, 3]],
    (function* () { yield 1; yield [2, 3]; })(), new Set([1, [2, 3]]),
  ];
  const adapter = vi.spyOn(ADAPTERS, 'factor_list');
  try {
    for (const value of values) {
      adapter.mockReturnValueOnce(value);
      expect(runCase(c)).toEqual({ status: 'pass' });
    }
    adapter.mockReturnValueOnce(new JsTuple(['first', 'second']));
    expect(runCase({ ...c, pick: 0, text: true, expected: 'first' })).toEqual({ status: 'pass' });
    expect(adapter).toHaveBeenCalledTimes(values.length + 1);
  } finally {
    adapter.mockRestore();
  }
});

it('reports invalid or unavailable assignment components clearly', () => {
  const c: Case = { module: 'sympy.polys.polytools', category: 'polys', src: 'part', fn: 'factor_list', expected: '1', pick: 0 };
  const adapter = vi.spyOn(ADAPTERS, 'factor_list');
  try {
    for (const value of [sj.Rational.of(1), null, undefined, {}]) {
      adapter.mockReturnValueOnce(value);
      expect(runCase(c)).toEqual({ status: 'error', reason: 'pick 0: call result is not indexable (expected an array, tuple or iterable)' });
    }
    for (const value of [new JsTuple([1]), [1], new Set([1])]) {
      adapter.mockReturnValueOnce(value);
      expect(runCase({ ...c, pick: 1 })).toEqual({ status: 'error', reason: 'pick 1: result has only 1 items' });
    }
    for (const pick of [0.5, NaN, Infinity]) {
      adapter.mockReturnValueOnce([1]);
      expect(runCase({ ...c, pick })).toEqual({ status: 'error', reason: `pick ${pick}: expected a nonnegative integer index` });
    }
    adapter.mockReturnValueOnce([2, 1]);
    expect(runCase({ ...c, pick: -1 })).toEqual({ status: 'pass' });
    adapter.mockReturnValueOnce([1]);
    expect(runCase({ ...c, pick: -2 })).toEqual({ status: 'error', reason: 'pick -1: result has only 1 items' });
  } finally {
    adapter.mockRestore();
  }
});

it('converts matrix dimensions and rational coefficients for the public calls', () => {
  const r = (p: number) => ({ t: 'Rational', p: String(p), q: '1' });
  const list = (...items: unknown[]) => ({ t: 'Tuple', items, list: true });
  const base: Case = { module: 'sympy.polys.matrices.domainmatrix', category: 'polys', src: 'A', fn: '.from_list_sympy',
    self: { t: 'Type', name: 'DomainMatrix' }, args: [r(1), r(2), list(list(r(1), r(2)))],
    expected: 'DomainMatrix([[1, 2]], (1, 2), ZZ)' };
  expect(runCase(base)).toEqual({ status: 'pass' });
  expect(runCase({ module: 'sympy.matrices.expressions.slice', category: 'matrices', src: 'M', fn: 'ImmutableMatrix',
    args: [r(1), r(2), list(r(1), r(2))], expected: 'Matrix([[1, 2]])' })).toEqual({ status: 'pass' });
  const self = { t: 'DomainMatrix', cls: 'DomainMatrix', domain: { t: 'Domain', name: 'QQ' },
    shape: [1, 1], rows: [[r(3)]], fmt: 'dense' };
  expect(runCase({ ...base, fn: '.eval_poly', self, args: [list({ ...r(2), mpq: true }, { ...r(1), mpq: true })],
    expected: 'DomainMatrix([[7]], (1, 1), QQ)' })).toEqual({ status: 'pass' });
});

it('compares nested multiline matrices without erasing meaningful text', () => {
  const c: Case = { module: 'sympy.matrices.expressions.applyfunc', category: 'matrices', src: 'expr', fn: 'ElementwiseApplyFunction',
    args: [{ t: 'FnClass', name: 'exp' }, { t: 'Matrix', rows: [[{ t: 'Rational', p: '1', q: '1' }, { t: 'Rational', p: '0', q: '1' }]], shape: [1, 2] }],
    expected: 'Lambda(_d, exp(_d)).(Matrix([\n[1, 0]]))' };
  expect(runCase(c)).toEqual({ status: 'pass' });
  expect(runCase({ ...c, expected: 'Lambda(_d, exp(_d)).(Matrix([\n[0, 1]]))' }).status).toBe('fail');
  expect(matches('a, b', "'a,b'")).toBe(false);
  expect(matches(new sj.Sym('a b'), 'ab')).toBe(false);
});

it('replays sparse rational row reduction with the explicit coefficient field', () => {
  const r = (p: number) => ({ t: 'Rational', p: String(p), q: '1', mpq: true });
  // Indices are Python ints, while coefficients are MPQ ground elements.
  const index = (p: number) => ({ t: 'Rational', p: String(p), q: '1' });
  const rows = { t: 'Dict', items: [
    [index(0), { t: 'Dict', items: [[index(0), r(1)], [index(1), r(2)]] }],
    [index(1), { t: 'Dict', items: [[index(0), r(3)], [index(1), r(4)]] }],
  ] };
  const c: Case = { module: 'sympy.polys.matrices.sdm', category: 'polys', src: 'Arref', fn: 'sdm_irref',
    args: [rows], pick: 0, expected: '{0: {0: MPQ(1,1)}, 1: {1: MPQ(1,1)}}' };
  expect(runCase(c)).toEqual({ status: 'pass' });
  expect(runCase({ ...c, src: 'pivots', pick: 1, expected: '[0, 1]' })).toEqual({ status: 'pass' });
});

it('preserves solver collection shapes, finite-difference orders and sequence bases', () => {
  const names = new Set(['cornacchia', 'diop_univariate', 'diop_quadratic', 'diop_solve', 'diop_general_sum_of_squares', 'diop_general_sum_of_even_powers', 'prime_as_sum_of_two_squares', 'integer_powers', 'finite_diff_weights']);
  const cases = corpus.cases.filter((c) => names.has(c.fn) || (c.module === 'sympy.series.sequences' && (c.self?.t === 'SeqExpr' || c.self?.t === 'SeqExprOp')));
  expect(cases.length).toBeGreaterThanOrEqual(16);
  for (const c of cases) expect(['pass','equivalent'], c.src).toContain(runCase(c).status);
  const unevaluated = corpus.cases.find((c) => c.src.startsWith('domain_check(Mul'))!;
  expect(runCase(unevaluated)).toEqual({status:'pass'});
});

it('preserves tuples nested in finite sets and table cells', () => {
  const cases = corpus.cases.filter((c) => c.fn === 'TableForm' || c.src === 'pprint(nonlinsolve(system, [a, b, c, d]), use_unicode=False)');
  expect(cases.length).toBeGreaterThan(1);
  for (const c of cases) expect(['pass', 'equivalent'], c.src).toContain(runCase(c).status);
});

it('verifies system ODE families under the same arbitrary-constant convention as dsolve', () => {
  const cases = corpus.cases.filter((c) => c.fn === 'dsolve_system');
  expect(cases.length).toBeGreaterThan(0);
  for (const c of cases) expect(['pass', 'equivalent'], c.src).toContain(runCase(c).status);
});

it('checks every nested ODE family and rejects an invalid alternative', () => {
  const x = sj.symbol('x'), f = sj.SymFunction('f')(x), C1 = sj.symbol('C1');
  const equations = new JsTuple([sj.add(sj.pow(sj.diff(f, x), 2), -4)]);
  const positive = sj.Eq(f, sj.add(C1, sj.mul(2, x)));
  const negative = sj.Eq(f, sj.add(C1, sj.mul(-2, x)));
  expect(solvesDsolveCase(equations, new JsList([new JsList([positive]), new JsList([negative])]))).toBe(true);
  expect(solvesDsolveCase(equations, [[positive], [sj.Eq(f, sj.add(C1, sj.mul(3, x)))]] )).toBe(false);
  expect(solvesDsolveCase(equations, [])).toBe(false);
});

it('replays tensor derivatives, polynomial matrices, resultants and set wrappers', () => {
  const modules = new Set(['sympy.tensor.toperators', 'sympy.polys.polymatrix', 'sympy.polys.multivariate_resultants', 'sympy.sets.setexpr', 'sympy.polys.numberfields.galoisgroups']);
  const cases = corpus.cases.filter((c) => modules.has(c.module));
  expect(cases.length).toBeGreaterThanOrEqual(19);
  for (const c of cases) expect(['pass', 'equivalent'], `${c.module}: ${c.src}`).toContain(runCase(c).status);
});

it('replays serialized assumptions, Python comparisons, rotated solids, shapes and closures', () => {
  const sources: Record<string, string[]> = {
    'sympy.combinatorics.perm_groups': ['P.corners'],
    'sympy.core.symbol': ["_symbol('x', sym, real=False).is_real"],
    'sympy.core.relational': ['1 < x'],
    'sympy.simplify.simplify': ['(-2)**i'],
    'sympy.tensor.indexed': ['A.shape', 'A[i, j, 3].shape', 'A[i, 2, j].shape', 'A[i, j].shape', 'B[i, j].shape', "IndexedBase('A', shape=(x, y)).shape"],
    'sympy.strategies.tools': ['subs(mapping)(expr)'],
    'sympy.vector.vector': ['(C.i & delop)(C.x*C.y*C.z)'],
    'sympy.printing.tree': ['print_tree(y**x)'],
    'sympy.polys.rootoftools': ['P[y]', 'x + 1 in P'],
    'sympy.assumptions.wrapper': ['AssumptionsWrapper(x).is_integer'],
    'sympy.combinatorics.polyhedron': ['tetra.corners', 'tetra.vertices', 'square.corners', 'tetrahedron.array_form', 'T.corners', 'cube.corners', 'h5.corners'],
    'sympy.utilities.iterables': ['is_sequence(generator)'],
  };
  const cases = corpus.cases.filter((c) => sources[c.module]?.includes(c.src) ||
    (['sympy.matrices.matrixbase', 'sympy.matrices.common'].includes(c.module) && c.src === 'm' && c.expected === 'Matrix([[1, 1, 1], [1, 1, 1]])'));
  expect(cases.length).toBeGreaterThanOrEqual(34);
  for (const c of cases) expect(runCase(c), `${c.module}: ${c.src}`).toEqual({ status: 'pass' });
});

it('reflects Python integer comparisons without reflecting SymPy Integer comparisons', () => {
  const x = { t: 'Symbol', name: 'x', assume: {} };
  const one = { t: 'Rational', p: '1', q: '1' };
  for (const [fn, python, symbolic] of [['.__lt__', 'x > 1', '1 < x'], ['.__le__', 'x >= 1', '1 <= x'], ['.__gt__', 'x < 1', '1 > x'], ['.__ge__', 'x <= 1', '1 >= x']]) {
    const c: Case = { module: 'sympy.core.relational', category: 'core', src: 'comparison', fn: fn!, self: one, args: [x], expected: symbolic! };
    expect(runCase(c)).toEqual({ status: 'pass' });
    expect(runCase({ ...c, self: { ...one, py: true }, expected: python! })).toEqual({ status: 'pass' });
  }
});

it('restores rotation through the public Polyhedron API including reset', () => {
  const c = corpus.cases.find((c) => c.module === 'sympy.combinatorics.polyhedron' && c.src === 'tetrahedron.array_form' && c.expected === '[0, 2, 3, 1]')!;
  const p = deserialize(c.self!) as sj.Polyhedron;
  expect(p.arrayForm).toEqual([0, 2, 3, 1]);
  p.reset();
  expect(p.arrayForm).toEqual([0, 1, 2, 3]);
});

it('preserves snake case assumptions on Dummy and Wild symbols', () => {
  for (const t of ['Dummy', 'Wild']) {
    const value = deserialize({ t, name: 'x', index: 0, exclude: [], assume: { extended_real: false, finite: true } });
    expect(value).toBeInstanceOf(sj.Sym);
    expect((value as sj.Sym).assumptions0.get('extended_real')).toBe(false);
    expect((value as sj.Sym).assumptions0.get('finite')).toBe(true);
  }
});
it('converts a Python extension set to a coefficient-generator array',()=>{
  const x={t:'Symbol',name:'x',assume:{}};
  const c:Case={module:'sympy.polys.partfrac',category:'polys',fn:'apart',src:'apart(1/(x**2-2), x, extension={sqrt(2)})',args:[{t:'Pow',args:[{t:'Add',args:[{t:'Pow',args:[x,{t:'Rational',p:'2',q:'1'}]},{t:'Rational',p:'-2',q:'1'}]},{t:'Rational',p:'-1',q:'1'}]},x],kwargs:{extension:{t:'JsSet',items:[{t:'Pow',args:[{t:'Rational',p:'2',q:'1'},{t:'Rational',p:'1',q:'2'}]}]}},expected:'sqrt(2)/(4*(x-sqrt(2)))-sqrt(2)/(4*(x+sqrt(2)))'};
  expect(['pass','equivalent']).toContain(runCase(c).status);
});
