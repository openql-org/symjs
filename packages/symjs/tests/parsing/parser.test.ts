// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/parsing/parser.ts.

// The expression parser and the ex template tag: errors, unevaluated sums and products, and the deprecated polys
// entry divExact. Expected values are `str(parse_expr(s))` (and `evaluate=False`) of SymPy 1.14.

import { describe, expect, it } from 'vitest';
import { Add, Mul, ex, parse, pow, simplify, sstr, symbol, symbols } from '../../src';
import * as sj from '../../src';
import { parserHooks } from '../../src/parsing/parser';

const [x] = symbols('x y');
const s = (src: string, opts: Parameters<typeof parse>[1] = {}): string => sj.str(parse(src, opts));

describe('parser', () => {
  it('parses expressions', () => {
    expect(parse('x^2 + 2*x + 1').toString()).toBe('x**2 + 2*x + 1');
    expect(parse('-x^2').toString()).toBe('-x**2');
    expect(parse('2^3^2').toString()).toBe('512');
    expect(parse('sqrt(8)/2').toString()).toBe('sqrt(2)');
    expect(parse('exp(I*pi)').toString()).toBe('-1');
    expect(parse('x ** 2').equals(pow(x, 2))).toBe(true);
    expect(() => parse('2x')).toThrow(/implicit multiplication/);
  });

  it('supports the ex template tag', () => {
    const t = symbol('t', { real: true });
    const e = ex`cos(${t}/2)^2 + sin(${t}/2)^2`;
    expect(simplify(e).toString()).toBe('1');
    expect(ex`${t} + t`.toString()).toBe('2*t');
  });
});

describe('parser and assumptions', () => {
  it('repeating decimals', () => {
    expect(['.[3]', '1.2[3]', '0.[142857]', '-1.[3]'].map((s) => sstr(parse(s)))).toEqual(['1/3', '37/30', '1/7', '-4/3']);
  });
});

describe('parser options', () => {
  it('logical operators, Xor, evaluate=False and implicit multiplication', () => {
    expect(sstr(parse('x^y', { convertXor: false }))).toBe('x ^ y');
    expect(sstr(parse('~x | y & x'))).toBe('~x | (x & y)');
    expect(sstr(parse('2**2 / 3 + 5', { evaluate: false }))).toBe('2**2/3 + 5');
    expect(sstr(parse('4/2+7', { evaluate: false }))).toBe('4/2 + 7');
    expect(sstr(parse('2x y + sin x', { transformations: 'all' }))).toBe('2*x*y + sin(x)');
    expect(sstr(parse('x(y+1)', { transformations: 'all' }))).toBe('x*(y + 1)');
  });
});

describe('relations in the parser, Wild collect and piecewise definite integrals', () => {
  it('match SymPy', async () => {
    const { collect, Wild, integrate, Piecewise, Rational, add, pow } = await import('../../src');
    const [x, t, y] = symbols('x t y');
    expect(sstr(parse('x/t < 0'))).toBe('x/t < 0');
    expect(sstr(collect(parse('a*x**y - b*x**y'), [pow(new Wild('w1'), parse('y'))]))).toBe('x**y*(a - b)');
    const p = add(pow(x, 2), Piecewise([0, parse('x/t < 0', { symbols: { x, t } } as never)], [1, true]));
    const r1 = integrate(p, t, [Rational.of(4, 5), 1]);
    // SymPy 1.14 leaves this Integral unevaluated; the conditions are reduced as SymPy's
    // reduce_inequalities writes them
    expect(sstr(r1)).toBe('x**2/5 + Piecewise((0, (x > -oo) & (x < 0)), (1/5, True))');
    expect(sstr(integrate(r1, x, [-1, 1]))).toBe('1/3');
    void y;
  });
});

describe('parse', () => {
  const cases: [string, string][] = [
    ['x + 1   ', 'x + 1'],
    ['ln(x)', 'log(x)'],
    ['digamma(x)', 'polygamma(0, x)'],
    ['trigamma(x)', 'polygamma(1, x)'],
    ['E1(x)', 'expint(1, x)'],
    ['RisingFactorial(x, 3)', 'x*(x + 1)*(x + 2)'],
    ['FallingFactorial(x, 3)', 'x*(x - 2)*(x - 1)'],
    ['diff(x**3, x, 2)', '6*x'],
    ['diff(sin(x), x)', 'cos(x)'],
  ];
  for (const [src, want] of cases) it(src, () => expect(s(src)).toBe(want));

  const raw: [string, string][] = [
    ['x - y', 'x - y'],
    ['-x', '-x'],
    ['+x', 'x'],
    ['-2', '-2'],
    ['x + (y + z)', 'x + y + z'],
    ['x*(y*z)', 'x*y*z'],
    ['x/y', 'x/y'],
    ['(x)', 'x'],
  ];
  for (const [src, want] of raw) it(`${src} (evaluate=False)`, () => expect(s(src, { evaluate: false })).toBe(want));

  it('symbols given as a list', () => {
    const x = sj.symbol('x', { positive: true });
    const e = parse('x + 1', { symbols: [x] });
    expect(e.freeSymbols().has(x)).toBe(true);
  });

  it('syntax errors', () => {
    expect(() => parse('x $ y')).toThrow(SyntaxError);
    // SymPy parse_expr('diff(x)') is 1 (the only free symbol); diff(x*y) is a ValueError
    expect(s('diff(x)')).toBe('1');
    expect(() => parse('diff(x*y)')).toThrow('diff() takes at least 2 arguments');
    expect(() => parse('(x')).toThrow("Expected ')'");
    expect(() => parse('2 x')).toThrow('implicit multiplication is not supported');
    expect(() => parse('*x')).toThrow("Unexpected '*'");
    expect(() => parse('x +')).toThrow('Unexpected end of input');
    expect(() => parse('')).toThrow('Unexpected end of input');
  });

  it('ex with an interpolated number', () => {
    const x = sj.symbol('x');
    expect(sj.str(ex`${2}*${x} + 1`)).toBe('2*x + 1');
  });
});

describe('parse', () => {
  it('explains a missing operator', () => {
    const hint = 'implicit multiplication is not supported; use *';
    expect(() => parse('x 2')).toThrow(hint);
    expect(() => parse('2 (3)')).toThrow(hint);
    expect(() => parse('2 0.[3]')).toThrow(hint);
    expect(() => parse('2 )')).toThrow('Unexpected token at 2');
    expect(() => parse('2 )')).not.toThrow(hint);
  });
  it('needs both sides of Eq', () => {
    // SymPy: Eq(x) is a TypeError (missing rhs)
    expect(() => parse('Eq(x)')).toThrow('Eq() takes at least 2 arguments');
    expect(sstr(parse('Eq(x, 1)'))).toBe('Eq(x, 1)');
  });
  it('flattens unevaluated sums and products', () => {
    // SymPy: parse_expr('(x+y)+z', evaluate=False) has the args (x, y, z)
    const s = parse('(x+y)+z', { evaluate: false });
    expect(s).toBeInstanceOf(Add);
    expect([sstr(s), s.args.length]).toEqual(['x + y + z', 3]);
    const p = parse('(x*y)*z', { evaluate: false });
    expect(p).toBeInstanceOf(Mul);
    expect([sstr(p), p.args.length]).toEqual(['x*y*z', 3]);
  });
});

describe('parse: floats (SymPy auto_number makes Float(s))', () => {
  it('parses decimals as Float with the precision of the digits', () => {
    const prec = (e: sj.Expr) => (e instanceof sj.Float ? e.prec : -1);
    const cases: [string, string, number][] = [
      ['2.0', '2.00000000000000', 53],
      ['1e-3', '0.00100000000000000', 53],
      ['.5', '0.500000000000000', 53],
      ['2.', '2.00000000000000', 53],
      ['1E5', '100000.000000000', 53],
      ['1.5e10', '15000000000.0000', 53],
      ['1e20', '100000000000000000000.', 73],
      ['3.14159265358979323846264338', '3.14159265358979323846264338', 93],
    ];
    for (const [src, want, pr] of cases) {
      const e = parse(src);
      expect([src, s(src), prec(e)]).toEqual([src, want, pr]);
    }
    expect(['1.0*y', '2.0**x', '0.1 + 0.2', '2.0*3', '-2.5', '2.5e-3*x', 'x**0.5', 'x + 1.5'].map((src) => s(src))).toEqual([
      '1.0*y',
      '2.0**x',
      '0.300000000000000',
      '6.00000000000000',
      '-2.50000000000000',
      '0.0025*x',
      'x**0.5',
      'x + 1.5',
    ]);
    // evaluate=False: Float('-2.0'); x - 2.5 is Add(x, Mul(-1, 2.5))
    expect(s('-2.0', { evaluate: false })).toBe('-2.00000000000000');
    expect(s('x - 2.5', { evaluate: false })).toBe('x - 1*2.5');
  });
});

describe('parse: tuple arguments (SymPy parse_expr)', () => {
  it('Derivative and diff', () => {
    expect(s('Derivative(f(x), (x, 2))')).toBe('Derivative(f(x), (x, 2))');
    expect(s('Derivative(f(x), x, 2)')).toBe('Derivative(f(x), (x, 2))');
    expect(s('Derivative(f(x), x, x)')).toBe('Derivative(f(x), (x, 2))');
    expect(s('Derivative(f(x, y), x, (y, 2))')).toBe('Derivative(f(x, y), x, (y, 2))');
    expect(s('Derivative(x**2)')).toBe('Derivative(x**2, x)');
    expect(s('Derivative(x**2*y, x, (y, 0))')).toBe('Derivative(x**2*y, x)');
    expect(s('Derivative(f(x), x, 0)')).toBe('f(x)');
    expect(s('diff(f(x), (x, 2))')).toBe('Derivative(f(x), (x, 2))');
    expect(s('diff(f(x, y), x, y, 2)')).toBe('Derivative(f(x, y), x, (y, 2))');
    expect(s('diff(x**3, x, x)')).toBe('6*x');
    expect(s('diff(x**3, x, 2)')).toBe('6*x');
    expect(s('diff(x**2)')).toBe('2*x');
    expect(() => parse('Derivative(f(x), (x, 2, 3))')).toThrow('expected (variable, count)');
    expect(() => parse('Derivative(f(x), (x, y))')).toThrow('expected (variable, count)');
    expect(() => parse('Derivative(f(x), (x, -1))')).toThrow('expected (variable, count)');
    expect(() => parse('Derivative(f(x), x, -1)')).toThrow('expected (variable, count)');
    expect(() => parse('Derivative((x, 1), x)')).toThrow('does not take a tuple as its first argument');
    expect(() => parse('Derivative(2)')).toThrow('takes at least 2 arguments');
  });
  it('Integral', () => {
    expect(s('Integral(f(x), (x, 0, 1))')).toBe('Integral(f(x), (x, 0, 1))');
    expect(s('Integral(x, x)')).toBe('Integral(x, x)');
    expect(s('Integral(x)')).toBe('Integral(x, x)');
    expect(s('Integral(x, (x, 1, 2), (x,))')).toBe('Integral(x, (x, 1, 2), x)');
    expect(s('Integral(x*y, (x, 0, 1), (y, 0, 2))')).toBe('Integral(x*y, (x, 0, 1), (y, 0, 2))');
    expect(s('Integral(exp(-x), (x, 0, oo))')).toBe('Integral(exp(-x), (x, 0, oo))');
    expect(() => parse('Integral(x, (x, 1))')).toThrow('expected x, (x,) or (x, a, b)');
    expect(() => parse('Integral(x, 2)')).toThrow('2 is not a symbol');
  });
  it('Sum, Product and Subs', () => {
    expect(s('Sum(k, (k, 1, n))')).toBe('Sum(k, (k, 1, n))');
    expect(s('Sum(1/k**2, (k, 1, oo))')).toBe('Sum(k**(-2), (k, 1, oo))');
    expect(s('Product(k, (k, 1, n))')).toBe('Product(k, (k, 1, n))');
    // SymPy: ValueError (Sum requires values for lower and upper bounds)
    expect(() => parse('Sum(k, k)')).toThrow('expected limits (k, a, b)');
    expect(() => parse('Sum(k, (k, 1))')).toThrow('expected limits (k, a, b)');
    expect(() => parse('Product(k)')).toThrow('needs limits (k, a, b)');
    expect(s('Subs(f(x), x, 1)')).toBe('Subs(f(x), x, 1)');
    expect(s('Subs(f(x, y), (x, y), (1, 2))')).toBe('Subs(f(x, y), (x, y), (1, 2))');
    expect(s('Subs(x + y, (x,), (1,))')).toBe('Subs(x + y, x, 1)');
    expect(() => parse('Subs(x, x)')).toThrow('takes an expression, variables and points');
    expect(() => parse('Subs(x, x, 1, 2)')).toThrow('takes an expression, variables and points');
  });
  it('Piecewise and True', () => {
    expect(s('Piecewise((x, x > 0), (0, True))')).toBe('Piecewise((x, x > 0), (0, True))');
    expect(s('True')).toBe('True');
    expect(s('False')).toBe('False');
    expect(() => parse('Piecewise(x, y)')).toThrow('expected (expression, condition) pairs');
  });
  it('O', () => {
    expect(s('O(x**2)')).toBe('O(x**2)');
    expect(s('Order(x)')).toBe('O(x)');
    expect(s('O(x, (x, oo))')).toBe('O(x, (x, oo))');
    expect(s('O(x, (x, 0))')).toBe('O(x)');
    expect(s('O(x*y, x, y)')).toBe('O(x*y, x, y)');
    // SymPy: NotImplementedError for different points
    expect(() => parse('O(x*y, (x, 1), (y, 2))')).toThrow(sj.NotImplementedError);
    expect(() => parse('O(x, (x, 1, 2))')).toThrow('expected x or (x, point)');
    expect(() => parse('O(x, 2)')).toThrow('2 is not a symbol');
  });
  it('O reduced to its leading term by a registered constructor', async () => {
    const { O } = await import('../../src/series/series');
    parserHooks.order = (e, vars, point) => O(e, vars.length ? vars : undefined, point);
    try {
      // SymPy parse_expr
      expect(s('O(x + x**2)')).toBe('O(x)');
      expect(s('O(x**2, (x, 1))')).toBe('O(1, (x, 1))');
      expect(s('O(x*y + x**2*y**2, x, y)')).toBe('O(x*y, x, y)');
      expect(s('O(1/x + 1/x**2, (x, oo))')).toBe('O(1/x, (x, oo))');
    } finally {
      delete parserHooks.order;
    }
  });
  it('O without the series module (the core entry) keeps its argument unreduced', () => {
    const saved = parserHooks.order;
    delete parserHooks.order;
    try {
      // SymPy parse_expr (these arguments are already their leading terms)
      expect(s('O(x**2)')).toBe('O(x**2)');
      expect(s('O(x**2, (x, 0))')).toBe('O(x**2)');
      expect(s('O(x - 1, (x, 1))')).toBe('O(x - 1, (x, 1))');
      expect(s('O(x*y, x, y)')).toBe('O(x*y, x, y)');
    } finally {
      if (saved) parserHooks.order = saved;
    }
  });
  it('tuples elsewhere', () => {
    expect(s('f((x + 1)*2, (x))')).toBe('f(2*x + 2, x)');
    expect(() => parse('sin((x, 1))')).toThrow('sin() does not take a tuple argument');
    expect(() => parse('f((x, 1))')).toThrow('f() does not take a tuple argument');
    expect(() => parse('(x, 1)')).toThrow("Expected ')'");
  });
});

describe('parse: relational, boolean and number constructors (SymPy parse_expr)', () => {
  it('relationals by function and class name', () => {
    expect(s('Ne(x, 1)')).toBe('Ne(x, 1)');
    expect(s('Unequality(x, 1)')).toBe('Ne(x, 1)');
    expect(s('Lt(x, 1)')).toBe('x < 1');
    expect(s('StrictLessThan(x, 1)')).toBe('x < 1');
    expect(s('Le(x, 1)')).toBe('x <= 1');
    expect(s('LessThan(x, 1)')).toBe('x <= 1');
    expect(s('Gt(x, 1)')).toBe('x > 1');
    expect(s('StrictGreaterThan(x, 1)')).toBe('x > 1');
    expect(s('Ge(x, 1)')).toBe('x >= 1');
    expect(s('GreaterThan(x, 1)')).toBe('x >= 1');
    expect(s('Eq(x, 1)')).toBe('Eq(x, 1)');
    expect(s('Equality(x, 1)')).toBe('Eq(x, 1)');
    // SymPy: TypeError (missing rhs)
    expect(() => parse('Ne(x)')).toThrow('Ne() takes at least 2 arguments');
  });
  it('boolean functions', () => {
    expect(s('And(x, y)')).toBe('x & y');
    expect(s('Or(x, y)')).toBe('x | y');
    expect(s('Not(x)')).toBe('~x');
    expect(s('Xor(x, y)')).toBe('x ^ y');
    expect(s('Implies(x, y)')).toBe('Implies(x, y)');
    expect(s('Equivalent(x, y)')).toBe('Equivalent(x, y)');
    expect(s('Nand(x, y)')).toBe('~(x & y)');
    expect(s('Nor(x, y)')).toBe('~(x | y)');
    // Xnor is not in SymPy's namespace: an undefined function
    expect(s('Xnor(x, y)')).toBe('Xnor(x, y)');
    expect(s('ITE(x, y, z)')).toBe('ITE(x, y, z)');
    expect(() => parse('ITE(x, y)')).toThrow('ITE() takes at least 3 arguments');
  });
  it('Float, Rational, Integer and frac', () => {
    expect(s('Float(2)')).toBe('2.00000000000000');
    expect(s('Float(2)**(2**60)')).toBe('5.85492786017126e+347063955532709820');
    expect(s('Float(1, 30)')).toBe('1.00000000000000000000000000000');
    expect(s('Float(1/3)')).toBe('0.333333333333333');
    expect(s('Float(pi, 20)')).toBe('3.1415926535897932385');
    expect(s('Float(oo)')).toBe('oo');
    expect(() => parse('Float(x)')).toThrow('cannot create mpf from x');
    expect(() => parse('Float(2, x)')).toThrow('the precision x is not an integer');
    expect(s('Rational(1, 3)')).toBe('1/3');
    expect(s('Rational(2, 4)')).toBe('1/2');
    expect(s('Rational(3)')).toBe('3');
    expect(s('Rational(0.5)')).toBe('1/2');
    expect(s('Rational(0.1)')).toBe('3602879701896397/36028797018963968');
    expect(s('Rational(0.5, 3)')).toBe('1/6');
    expect(s('Rational(1.5, 0.5)')).toBe('3');
    expect(s('Rational(1, 0)')).toBe('zoo');
    expect(() => parse('Rational(x)')).toThrow('invalid input: x');
    expect(() => parse('Rational(oo)')).toThrow('invalid input: oo');
    expect(s('Integer(5)')).toBe('5');
    expect(s('Integer(2.0)')).toBe('2');
    expect(s('Integer(2.5)')).toBe('2');
    expect(s('Integer(-2.5)')).toBe('-2');
    expect(s('Integer(1/2)')).toBe('0');
    expect(s('Integer(1e20)')).toBe('100000000000000000000');
    expect(() => parse('Integer(x)')).toThrow('Argument of Integer should be of numeric type, got x.');
    expect(s('frac(x)')).toBe('frac(x)');
    expect(s('frac(5/2)')).toBe('1/2');
    expect(s('frac(-5/2)')).toBe('1/2');
  });
});

describe('convert_equals_signs, function exponentiation and split_symbols (SymPy 1.14)', () => {
  const p = (s: string, opts: sj.ParseOptions): string => sj.str(sj.parse(s, opts));
  it('equations', () => {
    expect(p('1*2=x', { convertEqualsSigns: true })).toBe('Eq(2, x)');
    expect(p('(1*2=x)=False', { convertEqualsSigns: true })).toBe('Eq(Eq(2, x), False)');
    expect(p('x=(y=z)', { convertEqualsSigns: true })).toBe('Eq(x, Eq(y, z))');
    expect(() => sj.parse('x=1')).toThrow(SyntaxError);
  });
  it('function exponentiation', () => {
    expect(p('sin**4(x)', { transformations: 'implicit' })).toBe('sin(x)**4');
    expect(p('sin**2 x', { transformations: 'implicit' })).toBe('sin(x)**2');
  });
  it('split symbols', () => {
    expect(p('10sin**2 x**2 + 3xyz + tan theta', { transformations: 'all' })).toBe('3*x*y*z + 10*sin(x**2)**2 + tan(theta)');
    expect(p('x_y z', { transformations: 'all' })).toBe('x_y*z');
    expect(p('xy', { transformations: 'implicit' })).toBe('xy');
    // split_symbols_custom: the predicate selects the names to split
    const canSplit = (name: string) => !['list', 'of', 'unsplittable', 'names'].includes(name) && sj.tokenSplittable(name);
    expect(p('unsplittable', { transformations: 'implicit', splitSymbols: canSplit })).toBe('unsplittable');
    expect(p('xyz + of', { transformations: 'implicit', splitSymbols: canSplit })).toBe('of + x*y*z');
    expect(p('xy', { splitSymbols: () => true })).toBe('x*y');
    expect([sj.tokenSplittable('xy'), sj.tokenSplittable('x'), sj.tokenSplittable('x_y'), sj.tokenSplittable('alpha')]).toEqual([true, false, false, false]);
    expect(p('xy + 1', { transformations: 'all', symbols: [sj.symbol('xy')] })).toBe('xy + 1');
    expect(p('Pi', { transformations: 'all' })).toBe('Pi');
  });
});

describe('parse: SymPy 1.14 sympy_parser cases', () => {
  const [x, a] = symbols('x a');
  const f = sj.SymFunction('f');
  it('factorial notation', () => {
    expect(String(parse('x!'))).toBe('factorial(x)');
    expect(String(parse('x!!'))).toBe('factorial2(x)');
    expect(String(parse('(x + 1)! - 1'))).toBe('factorial(x + 1) - 1');
    expect(String(parse('10!'))).toBe('3628800');
    expect(String(parse('3!', { evaluate: false }))).toBe('factorial(3)');
    expect(() => parse('x!!!')).toThrow(SyntaxError);
  });
  it('Python number literals', () => {
    expect(String(parse('2 + 3j'))).toBe('2 + 3*I');
    expect(String(parse('1.5J'))).toBe('1.5*I');
    expect(String(parse('123_456'))).toBe('123456');
    expect(String(parse('1_0.2_5'))).toBe('10.2500000000000');
  });
  it('comparisons and their chains', () => {
    expect(String(parse('1 < 2', { evaluate: false }))).toBe('1 < 2');
    expect(String(parse('1 != 2', { evaluate: false }))).toBe('Ne(1, 2)');
    expect(String(parse('1 == 2', { evaluate: false }))).toBe('Eq(1, 2)');
    expect(String(parse('1 < 2 <= 3', { evaluate: false }))).toBe('(1 < 2) & (2 <= 3)');
    expect(String(parse('x == x'))).toBe('True');
    expect(String(parse('x != x'))).toBe('False');
    expect(String(parse('x == y'))).toBe('False');
    expect(String(parse('1 < 2 < 3'))).toBe('True');
    expect(String(parse('x < 2'))).toBe('x < 2');
    expect(() => parse('x < y < 3')).toThrow(TypeError);
  });
  it('Python builtins', () => {
    expect(String(parse('max(x, y)'))).toBe('Max(x, y)');
    expect(String(parse('min(x, y)'))).toBe('Min(x, y)');
    expect(String(parse('pow(x, y)'))).toBe('x**y');
    expect(String(parse('pow(38, -1, 97)'))).toBe('23');
    expect(String(parse('pow(3, 4, 5)'))).toBe('1');
    expect(String(parse('pow(3, 1, -5)'))).toBe('-2');
    expect(String(parse('pow(10, 1, 5)'))).toBe('0');
    expect(() => parse('pow(x, 2, 5)')).toThrow(TypeError);
    expect(() => parse('pow(2, 2, 0)')).toThrow(RangeError);
  });
  it('transformations one by one', () => {
    const t = (...names: sj.ParseTransformation[]): sj.ParseOptions => ({ transformations: names });
    expect(String(parse('sin x', t('implicitApplication')))).toBe('sin(x)');
    expect(() => parse('x y', t('implicitApplication'))).toThrow(SyntaxError);
    expect(String(parse('sin**2(x)', t('functionExponentiation')))).toBe('sin(x)**2');
    expect(String(parse('sin^y(x)', t('functionExponentiation')))).toBe('sin(x)**y');
    expect(String(parse('E^y(x)', t('functionExponentiation')))).toBe('exp(y(x))');
    expect(() => parse('sin**2 x', t('functionExponentiation'))).toThrow(SyntaxError);
    expect(String(parse('sin**2 x', t('functionExponentiation', 'implicitApplication')))).toBe('sin(x)**2');
    expect(String(parse('x y', t('implicitMultiplication')))).toBe('x*y');
    expect(String(parse('xy', t('splitSymbols')))).toBe('x*y');
    expect(String(parse('sin 2x y', { transformations: 'implicit' }))).toBe('sin(2*x*y)');
    expect(String(parse('sin x + y', { transformations: 'implicit' }))).toBe('y + sin(x)');
  });
  it('locals', () => {
    expect(String(parse('foo(x)', { locals: { foo: sj.SymFunction('bar') } }))).toBe('bar(x)');
    expect(() => parse('foo(x)', { locals: { foo: a } })).toThrow(TypeError);
    expect(String(parse('foo + 1', { locals: { foo: a } }))).toBe('a + 1');
    // SymPy S('pi(x) + beta(x, y)', locals=_clash2) = beta(x, y) + pi(x); S('gamma + 1', locals=_clash2) has the Symbol gamma
    const clash = { beta: null, gamma: null, pi: null, zeta: null };
    expect(String(parse('pi(x) + beta(x, y)', { locals: clash }))).toBe('beta(x, y) + pi(x)');
    expect(String(parse('gamma + 1', { locals: clash }))).toBe('gamma + 1');
    expect(parse('gamma', { locals: clash })).toBeInstanceOf(sj.Symbol);
    // SymPy: S('pi + pi(x)', locals=_clash2) raises TypeError; len(S('pi + x', locals=_clash2).free_symbols) == 2
    expect(() => parse('pi + pi(x)', { locals: clash })).toThrow(TypeError);
    expect(() => parse('pi(x) + pi', { locals: clash })).toThrow(TypeError);
    expect(parse('pi + x', { locals: clash }).freeSymbols().size).toBe(2);
    expect(() => parse('x y', { transformations: 'standard' })).toThrow(SyntaxError);
    expect(f(x)).toBeTruthy();
  });
});

describe('unevaluated function applications', () => {
  it('preserves elementary calls and root powers', () => {
    for (const name of ['Abs', 'im', 're', 'sign', 'arg', 'conjugate', 'acos', 'acot', 'acsc', 'asec', 'asin', 'atan', 'acosh', 'acoth', 'acsch', 'asech', 'asinh', 'atanh', 'cos', 'cot', 'csc', 'sec', 'sin', 'tan', 'cosh', 'coth', 'csch', 'sech', 'sinh', 'tanh', 'log']) {
      expect(s(`${name}(0)`, { evaluate: false })).toBe(`${name}(0)`);
    }
    expect(s('ln(0)', { evaluate: false })).toBe('log(0)');
    expect(s('sqrt(0)', { evaluate: false })).toBe('sqrt(0)');
    expect(s('cbrt(0)', { evaluate: false })).toBe('0**(1/3)');
    expect(s('exp(0)', { evaluate: false })).toBe('exp(0)');
    expect(s('cbrt(8)')).toBe('2');
    expect(s('sin 0', { evaluate: false, transformations: 'implicit' })).toBe('sin(0)');
    expect(s('sin**2(0)', { evaluate: false, transformations: 'implicit' })).toBe('sin(0)**2');
    expect(s('f(0)', { evaluate: false })).toBe('f(0)');
    expect(s('factorial(3)', { evaluate: false })).toBe('6');
  });
});

it('parses cube roots and Python digit separators in repeating decimals', () => {
  expect(s('exp(0)')).toBe('1');
  expect(s('123_123.123_123[3_4]')).toBe('12189189189211/99000000');
  expect(s('1.2[3_4]')).toBe('611/495');
  expect(s('1.2[012_012]')).toBe('400/333');
  expect(s('.[3_4]')).toBe('34/99');
  expect(s('.1[3_4]')).toBe('133/990');
});

it('splits numeric runs into complete integer factors before parsing powers', () => {
  expect(s('2**n3**n', { transformations: 'all' })).toBe('6**n');
  expect(s('n12n34', { transformations: 'all' })).toBe('408*n**2');
  expect(s('x12', { transformations: 'all', locals: { x12: 5 } })).toBe('5');
  expect(s('f12(x)', { transformations: 'all', locals: { f12: (x) => x } })).toBe('x');
  expect(s('x12', { transformations: 'all', splitSymbols: () => false })).toBe('x12');
  expect(s('x12', { transformations: 'implicit', splitSymbols: () => true })).toBe('12*x');
  expect(s('x12', { transformations: 'standard' })).toBe('x12');
});

it('reads Limit and limit with a direction given as a string (SymPy sympify)', () => {
  const show = (s: string) => String(sj.parse(s));
  expect(show("Limit(1/x, x, oo, dir='-')")).toBe("Limit(1/x, x, oo, dir='-')");
  expect(show('Limit(sin(x)/x, x, 0)')).toBe("Limit(sin(x)/x, x, 0, dir='+')");
  expect(show("Limit(1/x, x, 0, '-')")).toBe("Limit(1/x, x, 0, dir='-')");
  expect(show('Limit(1/x, x, 0, dir="+-")')).toBe("Limit(1/x, x, 0, dir='+-')");
  // the direction at an infinite point is fixed by the point
  expect(show('Limit(x, x, oo)')).toBe("Limit(x, x, oo, dir='-')");
  expect(show("Limit(x, x, -oo, dir='-')")).toBe("Limit(x, x, -oo, dir='+')");
  expect(show('limit(sin(x)/x, x, 0)')).toBe('1');
  expect(show("limit(1/x, x, 0, dir='-')")).toBe('-oo');
  expect(() => sj.parse("Limit(1/x, x, 0, dir='a')")).toThrow(RangeError);
  expect(() => sj.parse('Limit(1/x, x)')).toThrow(SyntaxError);
  expect(() => sj.parse('Limit(1/x, x, 0, dir=2)')).toThrow('Expected a string at 21');
  expect(() => sj.parse("'a' + 1")).toThrow('Unexpected string at 0');
  // a function of that name in the locals is called as given
  expect(String(sj.parse('Limit(x, 2)', { locals: { Limit: (a: sj.Expr, b: sj.Expr) => sj.add(a, b) } }))).toBe('x + 2');
});

describe('SymPy function names in parsed strings', () => {
  it.each([
    ['fibonacci(10)', '55'],
    ['totient(12)', '4'],
    ['bernoulli(4)', '-1/30'],
    ['mobius(6)', '1'],
    ['primepi(10)', '4'],
    ['Rem(7, 3)', '1'],
    ['jn(0, z)', 'jn(0, z)'],
    ['Mod(5, 3)', '2'],
    ['Heaviside(0)', '1/2'],
    ['KroneckerDelta(1, 1)', '1'],
    ['LeviCivita(1, 2, 3)', '1'],
    ['hyper((1, 2), (3,), x)', 'hyper((1, 2), (3,), x)'],
    ['chebyshevt_root(3, 0)', 'sqrt(3)/2'],
    ['motzkin(4)', '4'],
    ['chebyshevu_root(3, 1)', '0'],
    ['adjoint(x)', 'conjugate(x)'],
    ['transpose(x)', 'x'],
  ])('%s', (src, expected) => {
    const e = parse(src);
    expect(e).not.toBeInstanceOf(sj.UndefFn);
    expect(sstr(e)).toBe(expected);
  });
  it('expands the parsed spherical Bessel function', () => {
    expect(sstr(sj.expandFunc(parse('jn(0, z)')))).toBe('sin(z)/z');
    expect(() => parse('hyper((1, 2), (3,), (x, y))')).toThrow(SyntaxError);
    // (SymPy motzkin(n) of a symbol raises; the parse keeps it as a function)
    expect(sstr(parse('motzkin(n)'))).toBe('motzkin(n)');
    // SymPy: TypeError from Tuple(*ap)
    expect(() => parse('hyper((1), (3,), x)')).toThrow(TypeError);
    expect(() => parse('hyper((1, 2), 3, x)')).toThrow(TypeError);
  });
});

describe('ex with interpolated matrices', () => {
  it('turns a Matrix into an ImmutableMatrix, as SymPy sympify does', () => {
    const [x, y] = sj.symbols('x y');
    const m = sj.Matrix.of([[1, x], [y, 1]]);
    expect(sj.sstr(sj.ex`${m} ** 2`)).toBe('Matrix([[x*y + 1, 2*x], [2*y, x*y + 1]])');
    expect(sj.ex`${m} ** 2` instanceof sj.ImmutableMatrix).toBe(true);
    expect(sj.sstr(sj.ex`2*${m} - ${m}`)).toBe(sj.sstr(sj.ImmutableMatrix(m)));
    // a bare name is a symbol: the template cannot see the variable m
    expect(sj.sstr(sj.ex`m ** 2`)).toBe('m**2');
  });
  it('rejects other objects', () => {
    expect(() => sj.ex`${{ [sj.sympifyMethod]: () => 'x' }} + 1`).toThrow(sj.SympifyError);
  });
});

it('distinguishes unsupported comparisons and subscripts from incomplete syntax', () => {
  expect(() => parse('1 not in 2', { evaluate: false })).toThrow(RangeError);
  expect(() => parse('1 not 2', { evaluate: false })).toThrow(SyntaxError);
  expect(() => parse('1 is', { evaluate: false })).toThrow(SyntaxError);
  expect(() => parse('0xff[1 + 2]')).toThrow(TypeError);
  expect(() => parse('1[1 + ]')).toThrow(SyntaxError);
});

describe('split_symbols with implicit multiplication (SymPy test_implicit_multiplication, test_split_symbols_function)', () => {
  const tr = { transformations: ['splitSymbols', 'implicitMultiplication'] as sj.ParseTransformation[] };
  it('splits a name before a parenthesis', () => {
    expect(sstr(parse('ay(x+1)', tr))).toBe('a*y*(x + 1)');
    expect(sstr(parse('af(x+1)', { ...tr, locals: { f: sj.SymFunction('f') } }))).toBe('a*f(x + 1)');
    expect(sstr(parse('xy', tr))).toBe('x*y');
  });
  it('rejects a function that is not applied', () => {
    for (const s of ['sin x', 'cos 2*x', 'sin cos x']) expect(() => parse(s, tr)).toThrow(SyntaxError);
    expect(() => parse('sin**2(x)', tr)).toThrow(TypeError);
    expect(() => parse('sin^2(x)', tr)).toThrow(TypeError);
    expect(sstr(parse('sin(x) + 1', tr))).toBe('sin(x) + 1');
  });
});

describe('errors of sympify for strings', () => {
  it('a syntax error is a SympifyError as well', async () => {
    const sj = await import('../../src');
    expect(() => sj.parse('x***2')).toThrow(sj.SympifyError);
    expect(() => sj.parse('x***2')).toThrow(SyntaxError);
    expect(() => sj.parse('2x+1')).toThrow(sj.SympifyError);
  });
  it('None is not a value (SymPy gives None)', () => {
    expect(() => sj.parseValue('None')).toThrow(sj.SympifyError);
    expect(() => sj.parseValue('[1, None]')).toThrow(sj.SympifyError);
  });
  it('a constructor that is an operand of arithmetic is a TypeError', async () => {
    const sj = await import('../../src');
    expect(() => sj.parse('O + 1')).toThrow(TypeError);
    expect(() => sj.parse('1 + O')).toThrow(TypeError);
    expect(() => sj.parse('2*Sum')).toThrow(TypeError);
    expect(String(sj.parse('O'))).toBe('O');
    expect(String(sj.parse('O + 1', { symbols: { O: new sj.Sym('s') } }))).toBe('s + 1');
    expect(String(sj.parse('beta + 1'))).toBe('beta + 1');
    expect(String(sj.ex`O + 1`)).toBe('O + 1');
  });
});

describe('parseValue tuples, Rational of Floats and Matrix literals', () => {
  const items = (v: unknown): unknown => v instanceof sj.ParsedTuple ? v.items.map(items) : Array.isArray(v) ? v.map(items) : String(v);
  it('reads a tuple only at a top-level comma or as ()', () => {
    expect(items(sj.parseValue('(1, 2)'))).toEqual(['1', '2']);
    expect(items(sj.parseValue('()'))).toEqual([]);
    expect(items(sj.parseValue('((1, 2), [3, (4)])'))).toEqual([['1', '2'], ['3', '4']]);
    expect(items(sj.parseValue('(1 + 2)'))).toBe('3');
    expect(items(sj.parseValue('(f(1, 2))'))).toBe('f(1, 2)');
    expect(() => sj.parseValue('(1')).toThrow(SyntaxError);
    expect(() => sj.parseValue('')).toThrow(SyntaxError);
  });
  it('takes the Floats of Rational exactly (SymPy Rational(2.0) == 2)', () => {
    expect(sstr(parse('Rational(2.0)'))).toBe('2');
    expect(sstr(parse('Rational(6.0, 4)'))).toBe('3/2');
  });
  it('reads Matrix of entries or of rows', () => {
    expect(sstr(parse('Matrix([[1, 2]],)'))).toBe('Matrix([[1, 2]])');
    expect(sstr(parse('Matrix([1, 2])'))).toBe('Matrix([[1], [2]])');
    expect(() => parse('Matrix([1, [2]])')).toThrow(TypeError);
  });
});
