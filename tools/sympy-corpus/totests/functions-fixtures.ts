// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_comb_factorials:test_binomial_Mod_slow:547': {
    api: ['Mod', 'binomial', 'rational', 'subs', 'symbols'],
    body: `
      const [n, k] = symbols('n k');
      const modular = Mod(binomial(n, k), 1000000033);
      expect(subs(modular, [[n, rational(33333333)], [k, rational(100003)]]).equals(rational(207696925))).toBe(true);
    `,
  },
  'test_comb_factorials:test_factorial_simplify_fail:606': {
    api: ['S', 'parse', 'simplify'],
    body: `
      const value = parse('x*polygamma(0,x+1) - x*polygamma(0,x+2) + polygamma(0,x+1) - polygamma(0,x+2) + 1');
      expect(simplify(value)).toBe(S.Zero);
    `,
  },
  'test_comb_factorials:test_ff_eval_apply:123': {
    api: ['ff', 'symbols', 'unchanged'],
    body: `
      const [x, y] = symbols('x y');
      expect(unchanged(ff, x, y)).toBe(true);
    `,
  },
  'test_comb_factorials:test_rf_eval_apply:33': {
    api: ['rf', 'symbols', 'unchanged'],
    body: `
      const [x, y] = symbols('x y');
      expect(unchanged(rf, x, y)).toBe(true);
    `,
  },
  'test_comb_factorials:test_rf_eval_apply:48': {
    api: ['Sym', 'rf', 'unchanged'],
    body: `
      const k = new Sym('k', { integer: true });
      expect(unchanged(rf, -3, k)).toBe(true);
    `,
  },
  'test_comb_factorials:test_rf_eval_apply:49': {
    api: ['Sym', 'rf', 'unchanged'],
    body: `
      const x = new Sym('x');
      const k = new Sym('k', { integer: false });
      expect(unchanged(rf, x, k)).toBe(true);
    `,
  },
  'test_comb_numbers:test__nT:977': {
    api: ['nT'],
    body: `
      expect(nT(100, 98)).toBe(2n);
    `,
  },
  'test_comb_numbers:test__nT:978': {
    api: ['nT'],
    body: `
      expect(nT(100, 100)).toBe(1n);
    `,
  },
  'test_comb_numbers:test_bernoulli:58': {
    api: ['Rational', 'bernoulli'],
    helpers: ['asInstance'],
    body: `
      const b = asInstance(bernoulli(1000), Rational);
      const modulus = 10n ** 10n;
      expect((b.p % modulus + modulus) % modulus).toBe(7950421099n);
    `,
  },
  'test_comb_numbers:test_euler:398': {
    api: ['Float', 'evalf', 'fn'],
    body: `
      const e = evalf(fn('euler', [20]), 15);
      expect(e instanceof Float && e.toNumber() === 370371188237525).toBe(true);
    `,
  },
  'test_comb_numbers:test_euler:399': {
    api: ['Float', 'evalf', 'fn'],
    body: `
      const e = evalf(fn('euler', [20], { evaluate: false }), 15);
      expect(e instanceof Float && e.toNumber() === 370371188237525).toBe(true);
    `,
  },
  'test_complexes:test_principal_branch:967': {
    api: ['I', 'Sym', 'principalBranch'],
    body: `
      const x = new Sym('x');
      expect(principalBranch(x, I).func).toBe(principalBranch);
    `,
  },
  'test_complexes:test_principal_branch:968': {
    api: ['Sym', 'principalBranch'],
    body: `
      const x = new Sym('x');
      expect(principalBranch(x, -4).func).toBe(principalBranch);
    `,
  },
  'test_complexes:test_principal_branch:969': {
    api: ['S', 'Sym', 'principalBranch'],
    body: `
      const x = new Sym('x');
      expect(principalBranch(x, S.NegativeInfinity).func).toBe(principalBranch);
    `,
  },
  'test_complexes:test_principal_branch:970': {
    api: ['S', 'Sym', 'principalBranch'],
    body: `
      const x = new Sym('x');
      expect(principalBranch(x, S.ComplexInfinity).func).toBe(principalBranch);
    `,
  },
  'test_delta_functions:test_DiracDelta:35': {
    api: ['DiracDelta'],
    body: `
      expect(DiracDelta(0).func).toBe(DiracDelta);
    `,
  },
  'test_delta_functions:test_DiracDelta:36': {
    api: ['DiracDelta', 'Sym'],
    body: `
      const x = new Sym('x');
      expect(DiracDelta(x).func).toBe(DiracDelta);
    `,
  },
  'test_spec_polynomials:test_hermite_prob:360': {
    api: ['hermiteProb', 'symbols', 'unchanged'],
    body: `
      const [n, x] = symbols('n x');
      expect(unchanged(hermiteProb, n, x)).toBe(true);
    `,
  },
  'test_spec_polynomials:test_hermite_prob:362': {
    api: ['hermiteProb', 'symbols', 'unchanged'],
    body: `
      const [n, x] = symbols('n x');
      expect(unchanged(hermiteProb, n.neg(), x)).toBe(true);
    `,
  },
  'test_interface:test_function_series1:32': {
    api: ['S', 'Sym', 'defineFunction', 'cos', 'sin', 'series'],
    helpers: ['at'],
    body: `
      const x = new Sym('x');
      const custom = defineFunction('my_function', {
        nargs: 1,
        eval(value) { return value.equals(S.Zero) ? S.Zero : undefined; },
        fdiff(args) { const value = at(args, 0); return cos(value); },
      });
      expect(series(custom(x), x, 0, 10).equals(series(sin(x), x, 0, 10))).toBe(true);
    `,
  },
  'test_interface:test_function_series1:33': {
    api: ['S', 'Sym', 'defineFunction', 'cos', 'sin', 'limit'],
    helpers: ['at'],
    body: `
      const x = new Sym('x');
      const custom = defineFunction('my_function', {
        nargs: 1,
        eval(value) { return value.equals(S.Zero) ? S.Zero : undefined; },
        fdiff(args) { const value = at(args, 0); return cos(value); },
      });
      expect(limit(custom(x).div(x), x, 0)).toBe(S.One);
    `,
  },
  'test_interface:test_function_series2:53': {
    api: ['S', 'Sym', 'defineFunction', 'cos', 'sin', 'series'],
    helpers: ['at'],
    body: `
      const x = new Sym('x');
      const custom = defineFunction('my_function2', {
        nargs: 1,
        eval(value) { return value.equals(S.Zero) ? S.One : undefined; },
        fdiff(args) { const value = at(args, 0); return sin(value).neg(); },
      });
      expect(series(custom(x), x, 0, 10).equals(series(cos(x), x, 0, 10))).toBe(true);
    `,
  },
  'test_exponential:test_log_product_simplify_to_sum:759': {
    api: ['Sym', 'Pow', 'Product', 'rational', 'fn', 'simplify', 'expandLog'],
    helpers: ['sympyStr'],
    body: `
      const n = new Sym('n');
      const x = new Sym('x', { positive: true });
      const i = new Sym('i', { positive: true, integer: true });
      const actual = simplify(fn('log', [Product(new Pow(x, i), [i, rational(1), n])], { evaluate: false }), { inverse: false, rational: false, doit: true });
      expect(sympyStr(expandLog(actual))).toBe('Sum(i*log(x), (i, 1, n))');
    `,
  },
  'test_exponential:test_log_product_simplify_to_sum:760': {
    api: ['Sym', 'Pow', 'Product', 'rational', 'fn', 'simplify', 'expandLog', 'symbols', 'Mul'],
    helpers: ['sympyStr'],
    body: `
      const [n, m] = symbols('n m');
      const x = new Sym('x', { positive: true });
      const i = new Sym('i', { positive: true, integer: true });
      const y = new Sym('y', { positive: true });
      const j = new Sym('j', { positive: true, integer: true });
      const actual = simplify(fn('log', [Product(new Mul([new Pow(x, i), new Pow(y, j)]), [i, rational(1), n], [j, rational(1), m])], { evaluate: false }), { inverse: false, rational: false, doit: true });
      expect(sympyStr(expandLog(actual))).toBe('Sum(i*log(x) + j*log(y), (i, 1, n), (j, 1, m))');
    `,
  },
};

const INVERSE_MODULES = new Set(['test_exponential', 'test_hyperbolic', 'test_trigonometric', 'test_complexes']);
const INVERSE_HEADS = new Set([
  'exp', 'log', 'conjugate', 'sin', 'cos', 'tan', 'cot', 'asin', 'acos', 'atan', 'acot',
  'sinh', 'cosh', 'tanh', 'coth', 'asinh', 'acosh', 'atanh', 'acoth', 'sech', 'csch', 'asech', 'acsch',
]);

export function functionsFixture(c: {
  module: string; test?: string; line?: number; fn: string; expected: string; self?: { t: string; [key: string]: unknown };
}): Fixture | undefined {
  if (!c.module.startsWith('sympy.functions.')) return undefined;
  const moduleName = c.module.split('.').at(-1) ?? '';
  const input = c.self?.['name'];
  const args = c.self?.['args'];
  if (c.fn === '.inverse' && INVERSE_MODULES.has(moduleName) && Array.isArray(args) && args.length === 1 &&
    args[0]?.t === 'Symbol' && typeof input === 'string' && INVERSE_HEADS.has(input) && INVERSE_HEADS.has(c.expected)) {
    const applied = input === 'exp' ? 'exp(x)' : `fn('${input}', [x])`;
    const expected = c.expected === 'exp' ? 'exp' : `fn('${c.expected}', [x]).func`;
    return {
      api: ['Sym', 'fn', 'inverse', ...(input === 'exp' || c.expected === 'exp' ? ['exp'] : [])],
      body: `
      const x = new Sym('x');
      expect(inverse(${applied})).toBe(${expected});
    `,
    };
  }
  return fixtures[`${moduleName}:${c.test}:${c.line}`];
}
