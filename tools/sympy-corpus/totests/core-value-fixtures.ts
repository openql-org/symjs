// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_expr:test_basic_nostr:438': {
    api: ['S', 'mul'],
    body: `
      expect(mul(S.Two, '1')).toBe('11');
    `,
  },
  'test_sympify:test_sympify_text:225': {
    api: ['Poly', 'sympify'],
    body: `
      expect(sympify('Poly', { parseText: true })).toBe(Poly);
    `,
  },
  'test_relational:test_issue_8444_nonworkingtests:866': {
    api: ['Lt', 'S', 'Sym', 'fn'],
    body: `
      const x = new Sym('x');
      expect(Lt(x, fn('floor', [x]))).toBe(S.false);
    `,
  },
  'test_relational:test_issue_8444_nonworkingtests:868': {
    api: ['Gt', 'S', 'Sym', 'fn'],
    body: `
      const x = new Sym('x');
      expect(Gt(x, fn('ceiling', [x]))).toBe(S.false);
    `,
  },
  'test_numbers:test_zoo:1771': {
    api: ['Mul', 'S'],
    body: `
      expect(Mul.flatten([S.NegOne, S.Infinity, S.Zero])).toEqual([[S.NaN], [], null]);
    `,
  },
  'test_assumptions:test_symbol_infinitereal_mul:481': {
    api: ['Mul', 'S', 'Sym', 'isExtendedPositive'],
    body: `
      const ix = new Sym('ix', { infinite: true, extendedReal: true });
      expect(isExtendedPositive(new Mul([S.NegOne, ix]))).toBe('unknown');
    `,
  },
  'test_assumptions:test_ask_shuffle:1335': {
    api: ['I', 'Perm', 'PermutationGroup', 'rng', 'seed', 'simplify'],
    body: `
      const group = PermutationGroup([new Perm([2, 0, 1, 3]), new Perm([0, 3, 1, 2])]);
      const state = rng.getState();
      try {
        seed(123);
        const first = group.random();
        seed(123);
        simplify(I);
        expect(group.random().equals(first)).toBe(true);
        seed(123);
        simplify(I.neg());
        expect(group.random().equals(first)).toBe(true);
      } finally {
        rng.setState(state);
      }
    `,
  },
  'test_facts:test_apply_beta_to_alpha_route:86': {
    api: ['FactRules'],
    body: `
      const alpha = new Map([['x', new Set(['a'])]]);
      expect(FactRules.applyBetaToAlphaRoute(alpha, [[['a', '!x'], 'b']])).toEqual(new Map([
        ['x', [new Set(['a']), []]], ['a', [new Set(), [0]]], ['!x', [new Set(), [0]]],
      ]));
    `,
  },
  'test_facts:test_apply_beta_to_alpha_route:135': {
    api: ['FactRules'],
    body: `
      const alpha = new Map([['x', new Set(['a', 'b'])]]);
      expect(FactRules.applyBetaToAlphaRoute(alpha, [[['a', '!b'], 'c']])).toEqual(new Map([
        ['x', [new Set(['a', 'b']), []]], ['a', [new Set(), [0]]], ['!b', [new Set(), [0]]],
      ]));
    `,
  },
  'test_facts:test_apply_beta_to_alpha_route:141': {
    api: ['FactRules'],
    body: `
      const alpha = new Map([['!x', new Set(['!a', '!b'])]]);
      expect(FactRules.applyBetaToAlphaRoute(alpha, [[['!a', 'b'], 'c']])).toEqual(new Map([
        ['!x', [new Set(['!a', '!b']), []]], ['!a', [new Set(), [0]]], ['b', [new Set(), [0]]],
      ]));
    `,
  },
  'test_containers:test_Tuple_concatenation:65': {
    api: ['Tuple', 'TupleNode'],
    body: `
      class Tuple2 extends TupleNode {
        override rconcat(left: TupleNode): TupleNode { return super.rconcat(left.concat(left)); }
      }
      const left = Tuple(1, 2);
      const right = Tuple(3, 4);
      expect(left.concat(new Tuple2(right.args)).equals(Tuple(1, 2, 1, 2, 3, 4))).toBe(true);
    `,
  },
  'test_containers:test_Tuple_concatenation:66': {
    api: ['Tuple', 'TupleNode'],
    body: `
      class Tuple2 extends TupleNode {
        override rconcat(left: TupleNode): TupleNode { return super.rconcat(left.concat(left)); }
      }
      const left = Tuple(1, 2);
      const right = Tuple(3, 4);
      expect(new Tuple2(left.args).concat(right).equals(Tuple(1, 2, 3, 4))).toBe(true);
    `,
  },
  'test_expr:test_as_leading_term_stub:526': {
    api: ['Sym', 'asLeadingTerm', 'defineFunction'],
    body: `
      const x = new Sym('x');
      const foo = defineFunction('foo', { nargs: 1 });
      const value = foo(x.pow(-1));
      expect(asLeadingTerm(value, x).equals(value)).toBe(true);
    `,
  },
  'test_expr:test_as_leading_term_stub:527': {
    api: ['S', 'Sym', 'asLeadingTerm', 'defineFunction'],
    body: `
      const x = new Sym('x');
      const foo = defineFunction('foo', { nargs: 1 });
      const value = foo(S.One);
      expect(asLeadingTerm(value, x).equals(value)).toBe(true);
    `,
  },
  'test_expr:test_as_leading_term_stub:528': {
    api: ['NotImplementedError', 'Sym', 'asLeadingTerm', 'defineFunction'],
    body: `
      const x = new Sym('x');
      const foo = defineFunction('foo', { nargs: 1 });
      const value = foo(x);
      expect(() => asLeadingTerm(value, x)).toThrow(NotImplementedError);
    `,
  },
  'test_expr:test_SAGE1:720': {
    api: ['Expr', 'S', 'rational', 'sympify'],
    checks: ['SympifyValueFixture'],
    body: `
      const value = sympify(new SympifyValueFixture(rational(5)));
      if (!(value instanceof Expr)) throw new TypeError('Expected an expression');
      expect(S.Two.mul(value).equals(10)).toBe(true);
    `,
  },
  'test_expr:test_SAGE1:722': {
    api: ['SympifyError', 'sympify'],
    checks: ['SympifyValueFixture'],
    body: `
      expect(() => Reflect.apply(sympify, undefined, [SympifyValueFixture, { strict: true }])).toThrow(SympifyError);
    `,
  },
  'test_basic:test_literal_evalf_is_number_is_zero_is_comparable:231': {
    api: ['SymFunction'],
    body: `
      expect(SymFunction('f').isNumber).toBe(false);
    `,
  },
  'test_numbers:test_lshift_Integer:1305': {
    api: ['Float', 'Rational'],
    body: `
      expect(() => Reflect.apply(Reflect.get(Rational.prototype, 'lshift'), new Float(0), [Rational.of(2)])).toThrow(TypeError);
    `,
  },
  'test_numbers:test_rshift_Integer:1335': {
    api: ['Float', 'Rational'],
    body: `
      expect(() => Reflect.apply(Reflect.get(Rational.prototype, 'rshift'), new Float(0), [Rational.of(2)])).toThrow(TypeError);
    `,
  },
  'test_numbers:test_Rational_gcd_lcm_cofactors:1598': {
    api: ['gcd', 'lcm', 'rational'],
    body: `
      const a = rational(720n ** 99911n);
      const b = rational(480n ** 12342n);
      const common = gcd(a, b);
      expect(lcm(a, b).mul(common).equals(a.mul(b))).toBe(true);
    `,
  },
  'test_traversal:test_preorder_traversal:25': {
    api: ['preorderTraversal'],
    body: `
      const root = ['abc', ['d', 'ef']] as const;
      expect([...preorderTraversal(root)]).toEqual([root, 'abc', root[1], 'd', 'ef']);
    `,
  },
  'test_traversal:test_preorder_traversal:38': {
    api: ['add', 'mul', 'preorderTraversal', 'symbols'],
    body: `
      const [w, x, y, z] = symbols('w x y z');
      const sum = add(x, y);
      const product = mul(w, sum);
      const expr = add(product, z);
      const root = [expr];
      expect([...preorderTraversal(root, true)]).toEqual([root, expr, z, product, w, sum, x, y]);
    `,
  },
  'test_match:test_derivative2:344': {
    api: ['NoMatch', 'Sym', 'SymFunction', 'Wild', 'derivative', 'match'],
    body: `
      const x = new Sym('x');
      const fx = SymFunction('f')(x);
      const a = new Wild('a', { exclude: [fx, x] });
      const b = new Wild('b', { exclude: [fx] });
      const value = derivative(fx, [[x, 1]]).add(x.pow(2));
      const pattern = a.mul(derivative(fx, [[x, 2]])).add(b);
      expect(match(value, pattern)).toBe(NoMatch);
    `,
  },
  'test_match:test_derivative2:346': {
    api: ['NoMatch', 'Sym', 'SymFunction', 'Wild', 'derivative', 'match'],
    body: `
      const x = new Sym('x');
      const fx = SymFunction('f')(x);
      const a = new Wild('a', { exclude: [fx, x] });
      const b = new Wild('b', { exclude: [fx] });
      const value = derivative(fx, [[x, 2]]).add(x.pow(2));
      const pattern = a.mul(derivative(fx, [[x, 1]])).add(b);
      expect(match(value, pattern)).toBe(NoMatch);
    `,
  },
  'test_sympify:test_evaluate_false:447:7': {
    api: ['Sym', 'integrate', 'parse'],
    body: `
      const x = new Sym('x');
      const value = parse('1 + 2 + 3 + 5*3 + integrate(x)', { evaluate: false, symbols: { x }, locals: { integrate: (expr) => integrate(expr, x) } });
      expect(sympyStr(value)).toBe('x**2/2 + 1 + 2 + 3 + 5*3');
      expect(value.args).toHaveLength(5);
    `,
  },
  'test_exprtools:test_factor_nc:383': {
    api: ['Sym', 'factorNc', 'symbols'],
    checks: ['secondQuantCommutator'],
    body: `
      const [m, n] = symbols('m n', { commutative: false });
      const x = new Sym('x');
      const mn = secondQuantCommutator(m, n);
      const value = x.mul(mn).add(1);
      expect(factorNc(value).equals(value)).toBe(true);
    `,
  },
  'test_exprtools:test_factor_nc:385': {
    api: ['Sym', 'factor', 'symbols'],
    checks: ['secondQuantCommutator'],
    body: `
      const [m, n, o] = symbols('m n o', { commutative: false });
      const x = new Sym('x');
      const mn = secondQuantCommutator(m, n);
      const mo = secondQuantCommutator(m, o);
      const value = x.mul(mn).add(x.mul(mo).mul(mn));
      expect(factor(value).equals(x.mul(mo.add(1)).mul(mn))).toBe(true);
    `,
  },
  'test_arit:test_issue_3531:1641': {
    api: ['Expr', 'S', 'divide', 'rightDivideMethod'],
    body: `
      class MightyNumeric extends globalThis.Array<number> {
        [rightDivideMethod](dividend: Expr): string {
          if (!dividend.equals(1)) throw new RangeError('Expected a unit dividend');
          return 'something';
        }
      }
      expect(divide(S.One, new MightyNumeric(1, 2))).toBe('something');
    `,
  },
  'test_args:test_sympy__codegen__fnodes__FFunction:5207': {
    api: ['FFunction', 'Sym', 'rebuild'],
    body: `
      const input = new Sym('f');
      const value = FFunction(input);
      expect(value.args).toEqual([input]);
      expect(FFunction.requiredStandard).toBe(77);
      expect(FFunction.isApplied(rebuild(value, value.args))).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_args:test_sympy__codegen__fnodes__F95Function:5212': {
    api: ['F95Function', 'Sym', 'rebuild'],
    body: `
      const input = new Sym('f');
      const value = F95Function(input);
      expect(value.args).toEqual([input]);
      expect(F95Function.requiredStandard).toBe(95);
      expect(F95Function.isApplied(rebuild(value, value.args))).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_args:test_sympy__codegen__fnodes__kind:5232': {
    api: ['Sym', 'kind', 'rebuild'],
    body: `
      const input = new Sym('x');
      const value = kind(input);
      expect(value.args).toEqual([input]);
      expect(kind.requiredStandard).toBe(77);
      expect(kind.isApplied(rebuild(value, value.args))).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_expr:test_eval_interval:1824': {
    api: ['Heaviside', 'S', 'limit', 'mul', 'neg', 'sub', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const expr = mul(-1, y, Heaviside(sub(x, y)));
      expect(sub(limit(expr, x, S.Infinity), limit(expr, x, S.NegativeInfinity)).equals(neg(y))).toBe(true);
    `,
  },
  'test_expr:test_eval_interval:1825': {
    api: ['Heaviside', 'S', 'limit', 'mul', 'sub', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const expr = mul(-1, y, Heaviside(sub(x, y)));
      expect(sub(limit(expr, x, S.NegativeInfinity), limit(expr, x, S.Infinity)).equals(y)).toBe(true);
    `,
  },
  'test_operations:test_lattice_shortcircuit:34': {
    api: ['LatticeOp'],
    body: `
      const join = LatticeOp('join', 1, 0);
      expect(Reflect.apply(join, undefined, [0, {}]).equals(0)).toBe(true);
    `,
  },
  'test_operations:test_lattice_make_args:43': {
    api: ['LatticeOp'],
    body: `
      expect([...LatticeOp('join', 1, 0).makeArgs(0)].map(term => term.toNumber())).toEqual([0]);
    `,
  },
  'test_symbol:test_Str:18:2': {
    api: ['Str'],
    body: `
      const first = new Str('a');
      expect(first.equals(new Str('a'))).toBe(true);
      expect(first.equals(new Str('b'))).toBe(false);
    `,
  },
  'test_symbol:test_Str:19': {
    api: ['Str'],
    body: `
      expect(() => Reflect.construct(Str, [])).toThrow(TypeError);
    `,
  },
  'test_symbol:test_Symbol:38': {
    api: ['Dummy', 'symbols'],
    body: `
      const values = symbols('d', { cls: Dummy });
      expect(values[0]).toBeInstanceOf(Dummy);
    `,
  },
  'test_symbol:test_Symbol:40': {
    api: ['Dummy', 'symbols'],
    body: `
      const values = symbols('c,d', { cls: Dummy });
      expect(values[0]).toBeInstanceOf(Dummy);
    `,
  },
  'test_symbol:test_Symbol:41': {
    api: ['Dummy', 'symbols'],
    body: `
      const values = symbols('c,d', { cls: Dummy });
      expect(values[1]).toBeInstanceOf(Dummy);
    `,
  },
  'test_symbol:test_Symbol:42': {
    api: ['Sym'],
    body: `
      expect(() => Reflect.construct(Sym, [])).toThrow(TypeError);
    `,
  },
  'test_symbol:test_unicode:350': {
    api: ['Sym'],
    body: `
      expect(() => Reflect.construct(Sym, [1])).toThrow(TypeError);
    `,
  },
  'test_symbol:test_symbols_become_functions_issue_3539:338': {
    api: ['Sym'],
    body: `
      const symbol = new Sym('beta');
      expect(() => Reflect.apply(symbol as never, undefined, [2])).toThrow(TypeError);
    `,
  },
  'test_symbol:test_symbols_become_functions_issue_3539:339': {
    api: ['Sym'],
    body: `
      const symbol = new Sym('beta');
      expect(() => Reflect.apply(symbol as never, undefined, [2.5])).toThrow(TypeError);
    `,
  },
  'test_symbol:test_symbols_become_functions_issue_3539:340': {
    api: ['Sym'],
    body: `
      const symbol = new Sym('phi');
      expect(() => Reflect.apply(symbol as never, undefined, [2.5])).toThrow(TypeError);
    `,
  },
  'test_symbol:test_symbols_become_functions_issue_3539:341': {
    api: ['Sym'],
    body: `
      const symbol = new Sym('alpha');
      expect(() => Reflect.apply(symbol as never, undefined, [2.5])).toThrow(TypeError);
    `,
  },
  'test_symbol:test_symbols_become_functions_issue_3539:342': {
    api: ['Sym'],
    body: `
      const symbol = new Sym('phi');
      expect(() => Reflect.apply(symbol as never, undefined, [new Sym('t')])).toThrow(TypeError);
    `,
  },
  'test_assumptions:test_inconsistent:1057': {
    api: ['InconsistentAssumptions', 'Sym'],
    body: `
      expect(() => new Sym('x', { real: true, commutative: false })).toThrow(InconsistentAssumptions);
    `,
  },
  'test_assumptions:test_issue_9165:1158': {
    api: ['S', 'Sym'],
    body: `
      const z = new Sym('z', { zero: true });
      expect(S.Zero.div(z)).toBe(S.NaN);
    `,
  },
  'test_assumptions:test_issue_9165:1159': {
    api: ['S', 'Sym', 'mul', 'pow'],
    body: `
      const z = new Sym('z', { zero: true });
      expect(mul(0, pow(z, -1))).toBe(S.NaN);
    `,
  },
  'test_assumptions:test_issue_9165:1160': {
    api: ['S', 'Sym', 'mul'],
    body: `
      const f = new Sym('f', { finite: false });
      expect(mul(0, f)).toBe(S.NaN);
    `,
  },
  'test_assumptions:test_assumptions_copy:1237': {
    api: ['assumptions'],
    body: `
      expect(assumptions(1).get('positive')).toBe(true);
    `,
  },
  'test_assumptions:test_check_assumptions:1284': {
    api: ['Sym', 'checkAssumptions', 'mul'],
    body: `
      const x = new Sym('x', { positive: true });
      expect(() => Reflect.apply(checkAssumptions, undefined, [mul(2, x), x, { positive: true }])).toThrow(RangeError);
    `,
  },
  'test_containers:test_iterable_is_sequence:148:3': {
    api: ['Matrix', 'isSequence'],
    body: `
      expect(isSequence(Matrix.of([[]]))).toBe(true);
      expect([...Matrix.of([[1, 2], [3, 4]])].map(entry => entry.toNumber())).toEqual([1, 2, 3, 4]);
    `,
  },
  'test_containers:test_iterable_is_sequence:150:3': {
    api: ['Matrix', 'iterable'],
    body: `
      expect(iterable(Matrix.of([[]]))).toBe(true);
      expect([...Matrix.of([[1, 2], [3, 4]])].map(entry => entry.toNumber())).toEqual([1, 2, 3, 4]);
    `,
  },
  'test_containers:test_Dict:183': {
    api: ['Dict', 'Tuple', 'symbols'],
    body: `
      const [x, y, z] = symbols('x y z');
      const entries = Tuple(Tuple(x, 1), Tuple(y, 2), Tuple(z, 3));
      expect(() => Reflect.apply(Dict, undefined, [entries])).toThrow(TypeError);
    `,
  },
  'test_expr:test_has_free:1651': {
    api: ['hasFree', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      expect(() => Reflect.apply(hasFree, undefined, [x, new Set([x, y])])).toThrow(TypeError);
    `,
  },
  'test_expr:test_has_free:1656': {
    api: ['hasFree', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      expect(() => Reflect.apply(hasFree, undefined, [x, y, []])).toThrow(TypeError);
    `,
  },
  'test_expr:test_has_xfree:1663': {
    api: ['Sym', 'hasXfree'],
    body: `
      const x = new Sym('x');
      expect(() => Reflect.apply(hasXfree, undefined, [x, x])).toThrow(TypeError);
    `,
  },
  'test_expr:test_has_xfree:1664': {
    api: ['Sym', 'hasXfree'],
    body: `
      const x = new Sym('x');
      expect(() => Reflect.apply(hasXfree, undefined, [x, [x], { strict: true }])).toThrow(TypeError);
    `,
  },
  'test_assumptions:test_issue_6275:1033': {
    api: ['S', 'Sym', 'isZero', 'mul'],
    body: `
      const b = new Sym('b', { finite: undefined });
      const product = mul(b, 0);
      expect(isZero(product)).toBe('unknown');
      expect(product.subs(b, 2).equals(0)).toBe(true);
      expect(product.subs(b, S.Infinity)).toBe(S.NaN);
    `,
  },
  'test_expr:test_as_ordered_terms:1805': {
    api: ['Sym', 'asTerms'],
    body: `
      const k = new Sym('k');
      expect(asTerms(k)).toEqual([[[k, [[1, 0], [1], []]]], [k]]);
    `,
  },
  'test_basic:test_as_Basic:255': {
    api: ['SympifyError', 'sympify'],
    body: `
      expect(() => sympify([], { strict: true })).toThrow(SympifyError);
    `,
  },
  'test_basic:test_replace_exceptions:299': {
    api: ['Sym', 'replace', 'sin'],
    body: `
      const x = new Sym('x');
      expect(() => Reflect.apply(replace, undefined, [sin(x), { fn: 'sin' }, 2])).toThrow(TypeError);
    `,
  },
  'test_rules:test_Transform:8': {
    api: ['Transform'],
    body: `
      expect(new Transform((x: number) => x + 1).at(1)).toBe(2);
    `,
  },
  'test_rules:test_Transform:10': {
    api: ['Transform'],
    body: `
      expect(new Transform((x: number) => x + 1).get(1)).toBe(2);
    `,
  },
  'test_traversal:test_use:59': {
    api: ['factor', 'parse', 'use'],
    body: `
      const f = parse('(x**2 + 1)**2 - 1');
      const result = use(f, (expr, options) => factor(expr, options), 0, { kwargs: new Map([['gaussian', true]]) });
      expect(result.equals(parse('x**2*(x**2 + 2)'))).toBe(true);
    `,
  },
  'test_traversal:test_use:60': {
    api: ['factor', 'parse', 'use'],
    body: `
      const f = parse('(x**2 + 1)**2 - 1');
      const result = use(f, (expr, options) => factor(expr, options), 1, { kwargs: new Map([['gaussian', true]]) });
      expect(result.equals(parse('(x + I)**2*(x - I)**2 - 1'))).toBe(true);
    `,
  },
  'test_traversal:test_use:61': {
    api: ['factor', 'parse', 'use'],
    body: `
      const f = parse('(x**2 + 1)**2 - 1');
      const result = use(f, (expr, options) => factor(expr, options), 2, { kwargs: new Map([['gaussian', true]]) });
      expect(result.equals(parse('(x + I)**2*(x - I)**2 - 1'))).toBe(true);
    `,
  },
  'test_traversal:test_use:62': {
    api: ['factor', 'parse', 'use'],
    body: `
      const f = parse('(x**2 + 1)**2 - 1');
      const result = use(f, (expr, options) => factor(expr, options), 3, { kwargs: new Map([['gaussian', true]]) });
      expect(result.equals(parse('(x**2 + 1)**2 - 1'))).toBe(true);
    `,
  },
  'test_sorting:test_ordered:20': {
    api: ['orderedValues'],
    body: `
      const short = new Map([[1, 3]]);
      const long = new Map([[1, 3], [2, 4], [9, 10]]);
      expect(orderedValues([long, short])).toEqual([short, long]);
    `,
  },
  'test_sorting:test_ordered:24': {
    api: ['orderedValues'],
    body: `
      expect(orderedValues([1, 1])).toEqual([1, 1]);
    `,
  },
  'test_sorting:test_ordered:26': {
    api: ['orderedValues'],
    body: `
      expect(orderedValues([[2], [1], [1]])).toEqual([[1], [1], [2]]);
    `,
  },
};

export function coreValueFixture(c: { module: string; test?: string; line?: number; expected: string; args?: readonly unknown[] }): Fixture | undefined {
  if (!c.module.startsWith('sympy.core.tests.')) return undefined;
  const module = c.module.split('.').at(-1);
  const key = `${module}:${c.test}:${c.line}`;
  if (c.test === 'test_evaluate_false' && c.line === 447 && c.expected === 'x**2/2 + 1 + 2 + 3 + 5*3') return fixtures[`${key}:7`];
  if (c.test === 'test_Str' && c.line === 18 && c.expected === 'b') return fixtures[`${key}:2`];
  if (c.test === 'test_iterable_is_sequence' && (c.line === 148 || c.line === 150)) {
    const first = c.args?.[0];
    if (typeof first === 'object' && first !== null && 't' in first && first.t === 'Matrix') return fixtures[`${key}:3`];
    return undefined;
  }
  return fixtures[key];
}
