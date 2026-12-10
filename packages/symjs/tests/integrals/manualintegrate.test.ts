// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/integrals/manualintegrate.ts (SymPy manualintegrate, integral_steps and sqrt_quadratic_rule). Expected values are those of SymPy 1.14
// manualintegrate.

import { describe, expect, it } from 'vitest';
import { Sym, manualintegrate, parse, sstr } from '../../src';
import { elementaryRules, sqrtQuadraticRule } from '../../src/integrals/manualintegrate';

const x = new Sym('x');
const M = (s: string): string => {
  const r = sqrtQuadraticRule(parse(s), x);
  return r === undefined ? 'None' : sstr(r);
};

describe('sqrt_quadratic_rule', () => {
  it.each([
    ['sqrt(x**2+a*x+b)', '(a/4 + x/2)*sqrt(a*x + b + x**2) + (-a**2/8 + b/2)*Piecewise((log(a + 2*x + 2*sqrt(a*x + b + x**2)), Ne(a**2/4 - b, 0)), ((a/2 + x)*log(a/2 + x)/sqrt((a/2 + x)**2), True))'],
    ['x*sqrt(x**2+a*x+b)', '(-a*b/12 - a*(-a**2/8 + b/3)/2)*Piecewise((log(a + 2*x + 2*sqrt(a*x + b + x**2)), Ne(a**2/4 - b, 0)), ((a/2 + x)*log(a/2 + x)/sqrt((a/2 + x)**2), True)) + sqrt(a*x + b + x**2)*(-a**2/8 + a*x/12 + b/3 + x**2/3)'],
    ['x*sqrt(a*x**2+b*x+c)', 'Piecewise(((-b*c/(12*a) - b*(c/3 - b**2/(8*a))/(2*a))*Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + b*x + c) + 2*a*x + b)/sqrt(a), Ne(c - b**2/(4*a), 0)), ((x + b/(2*a))*log(x + b/(2*a))/sqrt(a*(x + b/(2*a))**2), True)) + (x**2/3 + b*x/(12*a) + (c/3 - b**2/(8*a))/a)*sqrt(a*x**2 + b*x + c), Ne(a, 0)), (2*(-c*(b*x + c)**(3/2)/3 + (b*x + c)**(5/2)/5)/b**2, Ne(b, 0)), (sqrt(c)*x**2/2, True))'],
    ['sqrt(a*x**2+b*x+c)', 'Piecewise(((c/2 - b**2/(8*a))*Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + b*x + c) + 2*a*x + b)/sqrt(a), Ne(c - b**2/(4*a), 0)), ((x + b/(2*a))*log(x + b/(2*a))/sqrt(a*(x + b/(2*a))**2), True)) + (x/2 + b/(4*a))*sqrt(a*x**2 + b*x + c), Ne(a, 0)), (2*(b*x + c)**(3/2)/(3*b), Ne(b, 0)), (sqrt(c)*x, True))'],
    ['(x**2+1)*sqrt(a*x**2+b*x+c)', 'Piecewise(((c - b*(b - b*c/(12*a) - 3*b*(a + c/4 - 5*b**2/(48*a))/(4*a))/(2*a) - c*(a + c/4 - 5*b**2/(48*a))/(2*a))*Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + b*x + c) + 2*a*x + b)/sqrt(a), Ne(c - b**2/(4*a), 0)), ((x + b/(2*a))*log(x + b/(2*a))/sqrt(a*(x + b/(2*a))**2), True)) + sqrt(a*x**2 + b*x + c)*(x**3/4 + b*x**2/(24*a) + x*(a + c/4 - 5*b**2/(48*a))/(2*a) + (b - b*c/(12*a) - 3*b*(a + c/4 - 5*b**2/(48*a))/(4*a))/a), Ne(a, 0)), (2*(-2*c*(b*x + c)**(5/2)/(5*b**2) + (b**2 + c**2)*(b*x + c)**(3/2)/(3*b**2) + (b*x + c)**(7/2)/(7*b**2))/b, Ne(b, 0)), (sqrt(c)*(x**3/3 + x), True))'],
    ['x**2/sqrt(x**2+a*x+b)', '(-3*a/4 + x/2)*sqrt(a*x + b + x**2) + (3*a**2/8 - b/2)*Piecewise((log(a + 2*x + 2*sqrt(a*x + b + x**2)), Ne(a**2/4 - b, 0)), ((a/2 + x)*log(a/2 + x)/sqrt((a/2 + x)**2), True))'],
    ['x**3/sqrt(a*x**2+b*x+c)', 'Piecewise(((-b*(-2*c/(3*a) + 5*b**2/(8*a**2))/(2*a) + 5*b*c/(12*a**2))*Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + b*x + c) + 2*a*x + b)/sqrt(a), Ne(c - b**2/(4*a), 0)), ((x + b/(2*a))*log(x + b/(2*a))/sqrt(a*(x + b/(2*a))**2), True)) + (x**2/(3*a) + (-2*c/(3*a) + 5*b**2/(8*a**2))/a - 5*b*x/(12*a**2))*sqrt(a*x**2 + b*x + c), Ne(a, 0)), (2*(-c**3*sqrt(b*x + c) + c**2*(b*x + c)**(3/2) - 3*c*(b*x + c)**(5/2)/5 + (b*x + c)**(7/2)/7)/b**4, Ne(b, 0)), (x**4/(4*sqrt(c)), True))'],
    ['(2*x+a)*sqrt(x**2+a*x+b)', '(2*a*x/3 + 2*b/3 + 2*x**2/3)*sqrt(a*x + b + x**2)'],
    ['sqrt(2*x**2+a*x+b)', '(a/8 + x/2)*sqrt(a*x + b + 2*x**2) + (-a**2/16 + b/2)*Piecewise((sqrt(2)*log(a + 4*x + 2*sqrt(2)*sqrt(a*x + b + 2*x**2))/2, Ne(a**2/8 - b, 0)), (sqrt(2)*(a/4 + x)*log(a/4 + x)/(2*sqrt((a/4 + x)**2)), True))'],
    ['x*sqrt(x**2+a*x)', 'a**3*Piecewise((log(a + 2*x + 2*sqrt(a*x + x**2)), Ne(a**2, 0)), ((a/2 + x)*log(a/2 + x)/sqrt((a/2 + x)**2), True))/16 + sqrt(a*x + x**2)*(-a**2/8 + a*x/12 + x**2/3)'],
    ['x*sqrt(a*x**2+2*x)', 'Piecewise((sqrt(a*x**2 + 2*x)*(x**2/3 + x/(6*a) - 1/(2*a**2)) + Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + 2*x) + 2*a*x + 2)/sqrt(a), Ne(1/a, 0)), ((x + 1/a)*log(x + 1/a)/sqrt(a*(x + 1/a)**2), True))/(2*a**2), Ne(a, 0)), (2*sqrt(2)*x**(5/2)/5, True))'],
    ['sqrt(a*x**2+2*x+b)', 'Piecewise(((b/2 - 1/(2*a))*Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + b + 2*x) + 2*a*x + 2)/sqrt(a), Ne(b - 1/a, 0)), ((x + 1/a)*log(x + 1/a)/sqrt(a*(x + 1/a)**2), True)) + (x/2 + 1/(2*a))*sqrt(a*x**2 + b + 2*x), Ne(a, 0)), ((b + 2*x)**(3/2)/3, True))'],
  ])('%s', (f, want) => expect(M(f)).toBe(want));

  it('applies to symbolic coefficients with b != 0 and odd powers 1 and -1 only', () => {
    // SymPy integrate: sqrt(a)*x*sqrt(1 + x**2/a)/2 + a*asinh(x/sqrt(a))/2 (meijerint before manualintegrate)
    expect(M('sqrt(x**2+a)')).toBe('None');
    // real coefficients: SymPy chooses asinh (integrate handles them itself)
    expect(M('sqrt(x**2+x+1)')).toBe('None');
    // a numerator of degree below 2 under 1/sqrt (SymPy: inverse_trig_rule)
    expect(M('1/sqrt(x**2+a*x+b)')).toBe('Piecewise((log(a + 2*x + 2*sqrt(a*x + b + x**2)), Ne(a**2/4 - b, 0)), ((a/2 + x)*log(a/2 + x)/sqrt((a/2 + x)**2), True))');
    expect(M('(x**2+a*x+b)**(3/2)')).toBe('None');
    expect(M('x*sqrt(x**3+a)')).toBe('None');
    expect(M('sin(x)*sqrt(x**2+a*x+1)')).toBe('None');
    expect(M('exp(x)')).toBe('None');
  });
});

import * as sj from '../../src';
it('exposes elementary manual integration through the calculus entry', () => {
  for (const [input, expected] of [
    ['1/x', 'log(x)'], ['log(x)', 'x*log(x) - x'],
    ['exp(x)/(1 + exp(2*x))', 'atan(exp(x))'],
    ['cos(x)**4*sin(x)', '-cos(x)**5/5'],
    ['cos(x)**4*sin(x)**3', 'cos(x)**7/7 - cos(x)**5/5'],
    ['tan(x)', '-log(cos(x))'],
  ]) {
    const primitive = sj.manualintegrate(parse(input!), x);
    expect(String(primitive)).toBe(expected);
    expect(String(sj.trigsimp(sj.simplify(sj.sub(sj.diff(primitive, x), parse(input!)))))).toBe('0');
  }
  expect(String(sj.manualintegrate(sj.tan(sj.pow(x, 2)), x))).toContain('Integral');
});

it('retains the constant-radicand case when a quadratic coefficient vanishes', () => {
  const r = sqrtQuadraticRule(parse('1/sqrt(a*x**2 + 1)'), x);
  expect(String(r)).toBe('Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + 1) + 2*a*x)/sqrt(a), Ne(a, 0)), (x, True))');
});

it.each([
  ['(x + 2)**3', '(x + 2)**4/4'],
  ['(3*x + 4)**2', '(3*x + 4)**3/9'],
  ['sec(x)', 'log(tan(x) + sec(x))'],
  ['csc(x)', '-log(cot(x) + csc(x))'],
  ['sec(x)**2', 'tan(x)'],
  ['csc(x)**2', '-cot(x)'],
  ['x*sec(x**2)', 'log(tan(x**2) + sec(x**2))/2'],
  ['cos(x)*csc(sin(x))', '-log(cot(sin(x)) + csc(sin(x)))'],
  ['cot(x)', 'log(sin(x))'],
  ['coth(x)', 'log(sinh(x))'],
  ['sech(x)', '2*atan(tanh(x/2))'],
  ['csch(x)', 'log(tanh(x/2))'],
  ['exp(2*x)/x', 'Ei(2*x)'],
  ['sin(3*x + 2)/x', 'sin(2)*Ci(3*x) + cos(2)*Si(3*x)'],
  ['cos(2*x - 3)/x', 'cos(3)*Ci(2*x) + sin(3)*Si(2*x)'],
  ['sinh(3*x - 2)/x', '-sinh(2)*Chi(3*x) + cosh(2)*Shi(3*x)'],
  ['cosh(x/2)/x', 'Chi(x/2)'],
  ['cos(x**2)/x', 'Ci(x**2)/2'],
  ['sin(x**2)/x', 'Si(x**2)/2'],
  ['sinh(x**2)/x', 'Shi(x**2)/2'],
  ['cosh(x**2)/x', 'Chi(x**2)/2'],
  ['1/log(2*x + 1)', 'li(2*x + 1)/2'],
  ['polylog(2, 5*x)/x', 'polylog(3, 5*x)'],
  ['5/sqrt(3 - 2*sin(x)**2)', '5*sqrt(3)*elliptic_f(x, 2/3)/3'],
  ['sqrt(9*sin(x)**2 + 4)', '2*elliptic_e(x, -9/4)'],
  ['exp(x**2)', 'sqrt(pi)*erfi(x)/2'],
  ['exp(-x**2)', 'sqrt(pi)*erf(x)/2'],
  ['sqrt(x**(5/3))', '6*x*sqrt(x**(5/3))/11'],
  ['x*sqrt(x**(-4))', 'x**2*sqrt(x**(-4))*log(x)'],
])('manual rule for %s', (input, expected) => {
  expect(String(sj.manualintegrate(parse(input), x))).toBe(expected);
});

it('removes one occurrence of the integration variable from a derivative', () => {
  const y = new Sym('y');
  const f = sj.sin(x);
  expect(sj.manualintegrate(new sj.Derivative([f, x, sj.S.One]), x)).toBe(f);
  expect(String(sj.manualintegrate(new sj.Derivative([f, x, sj.S.Two, y, sj.S.One]), x)))
    .toBe('Derivative(sin(x), x, y)');
  expect(String(sj.manualintegrate(new sj.Derivative([sj.fn('sin', [y]), y, sj.S.One]), x)))
    .toBe('x*Derivative(sin(y), y)');
});

it('substitutes logarithms with their inverse without replacing unrelated logarithms', () => {
  const y = new Sym('y');
  expect(String(sj.manualSubs(parse('exp(x) + log(x)'), sj.log(x), y))).toBe('y + exp(exp(y))');
  expect(String(sj.manualSubs(parse('exp(x) + log(x)'), sj.exp(x), y))).toBe('y + log(x)');
  expect(String(sj.manualSubs(parse('x**2 + log(x)'), new Map([[sj.log(x), y]])))).toBe('y + exp(2*y)');
  expect(String(sj.manualSubs(x, [[x, y]]))).toBe('y');
  expect(() => sj.manualSubs(x, x)).toThrow(RangeError);
  expect(() => sj.manualSubs(x, x, x, y)).toThrow(RangeError);
});

it('finds derivative-dividing substitutions', () => {
  const u = new Sym('u');
  expect(sj.findSubstitutions(parse('(cot(x)**2 + 1)**2*csc(x)**2*cot(x)**2'), x, u).map((r) => r.map(String)))
    .toEqual([['cot(x)', '1', '-u**6 - 2*u**4 - u**2']]);
  expect(sj.findSubstitutions(parse('(sec(x)**2 + tan(x)*sec(x))/(sec(x) + tan(x))'), x, u).map((r) => r.map(String)))
    .toEqual([['tan(x) + sec(x)', '1', '1/u']]);
  expect(sj.findSubstitutions(sj.sin(x), x, u)).toEqual([]);
});

it('subtracts the Heaviside boundary value', () => {
  expect(String(sj.manualintegrate(sj.Heaviside(x), x))).toBe('x*Heaviside(x)');
  expect(String(sj.manualintegrate(sj.mul(x, sj.Heaviside(sj.neg(x))), x))).toBe('x**2*Heaviside(-x)/2');
  expect(String(sj.manualintegrate(sj.mul(sj.sin(sj.add(x, 7)), sj.Heaviside(sj.add(sj.mul(3, x), -7))), x)))
    .toBe('(-cos(x + 7) + cos(28/3))*Heaviside(3*x - 7)');
});

it.each([
  ['x + sin(x)', 'x**2/2 - cos(x)'],
  ['cosh(x + 1)/x', 'cosh(1)*Chi(x) + sinh(1)*Shi(x)'],
  ['sin(x**2 + 4*x + 1)', 'sqrt(2)*sqrt(pi)*(-sin(3)*fresnelc(sqrt(2)*(2*x + 4)/(2*sqrt(pi))) + cos(3)*fresnels(sqrt(2)*(2*x + 4)/(2*sqrt(pi))))/2'],
  ['cos(x**2)', 'sqrt(2)*sqrt(pi)*fresnelc(sqrt(2)*x/sqrt(pi))/2'],
  ['x**(1/3)*exp(-x/8)', '-16*uppergamma(4/3, x/8)'],
  ['(5*x**3 + 4)/sqrt(3*x + 2)', '10*(3*x + 2)**(7/2)/567 - 4*(3*x + 2)**(5/2)/27 + 40*(3*x + 2)**(3/2)/81 + 136*sqrt(3*x + 2)/81'],
  ['sqrt(x)', '2*x**(3/2)/3'],
])('preserves the manual rule form for %s', (input, expected) => {
  expect(String(sj.manualintegrate(parse(input), x))).toBe(expected);
});

it('leaves unsupported special-function and nonlinear substitutions unevaluated', () => {
  for (const input of ['1/log(x**2+1)', 'polylog(2, x+1)/x', 'gamma(x)/x', 'exp(x**3)', 'sin(sin(x))', 'x**x', 'exp(x)*x**2', 'exp(x)*x**a', 'exp(x)*sin(x)**a', 'sqrt(sin(x)**2)', 'sqrt(2-2*sin(x)**2)', '(x+sin(x))/sqrt(x+1)']) {
    expect(sj.manualintegrate(parse(input), x)).toBeInstanceOf(sj.Expr);
  }
  expect(String(sj.manualintegrate(sj.mul(sj.sin(x), sj.Heaviside(sj.sin(x))), x))).toContain('Integral');
  expect(sj.manualintegrate(sj.sin(sj.add(x, sj.tan(new Sym('y')))), x)).toBeInstanceOf(sj.Expr);
  const derivative = new sj.Derivative([sj.sin(x), new Sym('y'), sj.S.One]);
  expect(sj.manualintegrate(derivative, x)).toBeInstanceOf(sj.Expr);
});

it('validates substitution argument shapes and accepts numeric replacements', () => {
  expect(sj.manualSubs(x, x, 2)).toEqual(sj.sympify(2));
  expect(sj.manualSubs(x, x, 3n)).toEqual(sj.sympify(3));
  expect(() => sj.manualSubs(x, new Map(), x)).toThrow(RangeError);
  expect(sj.findSubstitutions(new sj.Pow(x, sj.S.Zero), x, new Sym('u'))).toEqual([]);
});

it('selects inverse hyperbolic, inverse circular and logarithmic quadratic rules', () => {
  expect(M('x**2/sqrt(x**2+1)')).toBe('x*sqrt(x**2 + 1)/2 - asinh(x)/2');
  expect(M('x**2/sqrt(1-x**2)')).toBe('-x*sqrt(1 - x**2)/2 + asin(x)/2');
  expect(M('x**2/sqrt(c*x**2+1)')).toContain('log(');
  expect(M('x**2/sqrt(-x**2-1)')).toBe('None');
});

it('integrates affine delta distributions with a zero-slope fallback', () => {
  const a = new Sym('a'), b = new Sym('b');
  expect(String(sj.manualintegrate(sj.DiracDelta(sj.add(sj.mul(3, x), 2)), x))).toBe('Heaviside(3*x + 2)/3');
  expect(String(sj.manualintegrate(sj.DiracDelta(sj.add(a, sj.mul(b, x)), 1), x)))
    .toBe('Piecewise((DiracDelta(a + b*x)/b, Ne(b, 0)), (x*DiracDelta(a, 1), True))');
  expect(sj.manualintegrate(sj.DiracDelta(sj.sin(x)), x)).toBeInstanceOf(sj.Integral);
});

it('uses parts for polynomial multiples of trigonometric and unevaluated derivatives', () => {
  expect(String(sj.manualintegrate(parse('x*sec(x)*tan(x)'), x))).toBe('x*sec(x) - log(tan(x) + sec(x))');
  expect(String(sj.manualintegrate(parse('x*sec(x)**2'), x))).toBe('x*tan(x) + log(cos(x))');
  const f = sj.SymFunction('f')(x);
  const derivative = new sj.Derivative([f, x, sj.sympify(4)]);
  expect(String(sj.manualintegrate(sj.mul(sj.pow(x, 3), derivative), x)))
    .toBe('x**3*Derivative(f(x), (x, 3)) - 3*x**2*Derivative(f(x), (x, 2)) + 6*x*Derivative(f(x), x) - 6*f(x)');
  expect(String(sj.manualintegrate(parse('(exp(x) - exp(-x))/x'), x))).toBe('-Ei(-x) + Ei(x)');
  expect(String(sj.manualintegrate(parse('(2*x+1)*exp(x**2+x)'), x))).toBe('exp(x**2 + x)');
});

it('handles symbolic affine nested powers and zero assumptions', () => {
  const a = new Sym('a'), b = new Sym('b'), c = new Sym('c'), d = new Sym('d'), e = new Sym('e');
  const f = sj.pow(sj.mul(c, sj.pow(sj.add(a, sj.mul(b, x)), d)), e);
  expect(String(sj.manualintegrate(f, x)))
    .toBe('Piecewise((Piecewise(((c*(a + b*x)**d)**e*(a/b + x)/(d*e + 1), Ne(d*e, -1)), ((c*(a + b*x)**d)**e*(a/b + x)*log(a/b + x), True)), Ne(b, 0)), (x*(a**d*c)**e, True))');
  expect(String(sj.manualintegrate(sj.pow(sj.add(new Sym('y', { zero: true }), 1), x), x))).toBe('x');
  expect(sj.manualintegrate(parse('(sin(x)*cos(x))**a'), x)).toBeInstanceOf(sj.Integral);
});

it('retains affine-power fallbacks and quadratic degeneracies', () => {
  const a = new Sym('a'), b = new Sym('b');
  expect(String(elementaryRules(parse('1/(1+x**2)'), x))).toBe('atan(x)');
  expect(String(elementaryRules(parse('1/(1-x**2)'), x))).toBe('-log(x - 1)/2 + log(x + 1)/2');
  expect(String(elementaryRules(parse('1/(x**2+x+1)'), x))).toBe('2*sqrt(3)*atan(2*sqrt(3)*x/3 + sqrt(3)/3)/3');
  const negativeA = new Sym('a', { negative: true });
  expect(String(elementaryRules(sj.pow(sj.add(negativeA, sj.mul(b, sj.pow(x, 2))), -1), x))).toBe('atan(x/sqrt(a/b))/(b*sqrt(a/b))');
  expect(String(elementaryRules(parse('sqrt(a+c*x**2)'), x))).toContain('Ne(c, 0)');
  for (const input of ['((1+x)*sin(x))**a', '((1+x)**x)**a', '(c*(x + x**2)**d)**e']) {
    expect(String(elementaryRules(parse(input), x))).toBe(`Integral(${String(parse(input))}, x)`);
  }
  expect(String(elementaryRules(sj.pow(sj.mul(a, sj.pow(sj.mul(b, x), a)), b), x))).toContain('Ne(b, 0)');
  expect(String(elementaryRules(new sj.Pow(sj.pow(x, 2), sj.S.NegHalf), x))).toContain('log(x)');
  expect(String(elementaryRules(sj.DiracDelta(sj.mul(3, x)), x))).toBe('Heaviside(3*x)/3');
});

it('substitutes powers into Gaussians and exponential quadratic radicals', () => {
  for (const [source, expected] of [
    ['x*exp(x**4)', '-I*sqrt(pi)*erf(I*x**2)/4'],
    ['exp(x)*sqrt(1+exp(2*x))', 'exp(x)*sqrt(1+exp(2*x))/2+asinh(exp(x))/2'],
    ['x/(x**2+1)', 'log(x**2+1)/2'],
    ['1/(x*log(x))', 'log(log(x))'],
  ] as const) expect(elementaryRules(parse(source), x).equals(parse(expected))).toBe(true);
});

it('retains unresolved substitutions when the change of variable still depends on x', () => {
  for (const source of [
    '1/sqrt(1+sqrt(x**2+1))', 'sqrt(1+sin(x)+sqrt(x+2))',
    'exp(x*log(x))', 'exp(x**2)*sqrt(1+exp(x**2))', 'sin(x)/log(x)',
  ]) {
    const f = parse(source);
    expect(elementaryRules(f, x).equals(sj.integral(f, x))).toBe(true);
  }
});

it('reduces quadratic denominators with vanishing coefficients', () => {
  for (const [source, expected] of [
    ['x/(x**2+x)', 'log(x+1)'],
    ['x/(x**2+2)', 'log(x**2+2)/2'],
  ] as const) expect(elementaryRules(parse(source), x).equals(parse(expected))).toBe(true);
});

it('preserves radicals outside the quadratic substitution and secants without a multiple angle', () => {
  for (const f of [parse('sec(x)*sin(x)')]) {
    expect(elementaryRules(f, x).equals(sj.integral(f, x))).toBe(true);
  }
});

it('distinguishes a held constant logarithm from a dilogarithm derivative', () => {
  const two = new sj.Add([x, x.neg(), sj.S.Two]);
  const f = new sj.Mul([new sj.Fn('log', [two]), sj.pow(x, -1)]);
  expect(elementaryRules(f,x).equals(parse('log(2)*log(x)'))).toBe(true);
});

it('uses a common radical only when the change of variable is rational', () => {
  const f = parse('sqrt(3*x)/(1+(2*x)**(1/3))');
  const primitive = elementaryRules(f, x);
  expect(sj.diff(primitive, x).subs(x, 2).toNumber()).toBeCloseTo(f.subs(x, 2).toNumber(), 12);
  const withSine = parse('sin(x)*sqrt(3*x)/((2*x)**(1/3)+1)');
  expect(String(elementaryRules(withSine, x))).toBe('sqrt(3)*Integral(sqrt(x)*sin(x)/(2**(1/3)*x**(1/3) + 1), x)');
});

it('distributes an affine numerator over a repeated shifted quadratic after trying substitution', () => {
  const q = parse('x**2-2*x+2'), den = sj.expand(sj.pow(q, 2));
  const primitive = elementaryRules(sj.mul(sj.sub(x, 3), sj.pow(q, -2)), x);
  expect(primitive.equals(sj.sub(sj.integral(sj.mul(x, sj.pow(den, -1)), x), sj.mul(3, sj.integral(sj.pow(den, -1), x))))).toBe(true);
  expect(elementaryRules(sj.mul(sj.sub(x, 1), sj.pow(q, -2)), x).equals(sj.mul(sj.S.NegHalf, sj.pow(q, -1)))).toBe(true);
});

it('retains the tangent substitution for a centered repeated quadratic', () => {
  expect(elementaryRules(parse('1/(x**2+1)**2'), x).equals(parse('x/(2*x**2+2)+atan(x)/2'))).toBe(true);
});

it('substitutes with a separate case for a symbolic denominator that may vanish (SymPy substitution_rule)', () => {
  expect(sstr(elementaryRules(parse('sqrt(1+sqrt(x))'), x))).toBe('4*(sqrt(x) + 1)**(5/2)/5 - 4*(sqrt(x) + 1)**(3/2)/3');
  expect(sstr(elementaryRules(parse('sqrt(1+sqrt(a*x+1))'), x))).toBe('Piecewise((2*(2*(sqrt(a*x + 1) + 1)**(5/2)/5 - 2*(sqrt(a*x + 1) + 1)**(3/2)/3)/a, Ne(a, 0)), (sqrt(2)*x, True))');
});

it('skips nonzero denominator factors when specializing a substitution', () => {
  const a = new Sym('a');
  const b = new Sym('b', { nonzero: true });
  const integrand = sj.sqrt(sj.add(1, sj.sqrt(sj.add(1, sj.mul(a, b, x)))));
  const primitive = elementaryRules(integrand, x);
  expect(String(primitive)).toContain('Ne(a, 0)');
  expect(primitive.subs(a, 0).equals(sj.mul(sj.sqrt(2), x))).toBe(true);
});

it('distinguishes unsupported scalar derivatives from errors in a substitution rule', () => {
  const u = new Sym('u');
  const unsupported = sj.defineFunction('unsupported', { fdiff() { throw new TypeError('non-scalar derivative'); } });
  const invalid = sj.defineFunction('invalid', { fdiff() { throw new RangeError('invalid derivative'); } });
  expect(sj.findSubstitutions(unsupported(x), x, u)).toEqual([]);
  expect(sj.findSubstitutions(invalid(x), x, u)).toEqual([]);
});

describe('manualintegrate rules (SymPy integral_steps)', () => {
  // SymPy 1.14 manualintegrate; 1/cos(x), sqrt(16*x**2 - 9)/x and 1/(x*sqrt(x**2 - 1)) differ: SymPy leaves
  // the first unevaluated and restricts the others to the interval where their square roots are imaginary
  it.each([
    ["y", "x*y"],
    ["x**3", "x**4/4"],
    ["x**a", "Piecewise((x**(a + 1)/(a + 1), Ne(a, -1)), (log(x), True))"],
    ["1/x", "log(x)"],
    ["2**x", "2**x/log(2)"],
    ["a**x", "Piecewise((a**x/log(a), Ne(log(a), 0)), (x, True))"],
    ["exp(x)", "exp(x)"],
    ["jacobi(n, a, b, x)", "Piecewise((2*jacobi(n + 1, a - 1, b - 1, x)/(a + b + n), Ne(a + b + n, 0)), (x, Eq(n, 0)), (x**2*(a + b + 2)/4 + x*(a - b)/2, Eq(n, 1)))"],
    ["gegenbauer(n, a, x)", "Piecewise((gegenbauer(n + 1, a - 1, x)/(2*a - 2), Ne(a, 1)), (chebyshevt(n + 1, x)/(n + 1), Ne(n, -1)), (0, True))"],
    ["chebyshevt(n, x)", "Piecewise((chebyshevt(n + 1, x)/(2*(n + 1)) - chebyshevt(n - 1, x)/(2*(n - 1)), Ne(Abs(n), 1)), (x**2/2, True))"],
    ["chebyshevu(n, x)", "Piecewise((chebyshevt(n + 1, x)/(n + 1), Ne(n, -1)), (0, True))"],
    ["legendre(n, x)", "(-legendre(n - 1, x) + legendre(n + 1, x))/(2*n + 1)"],
    ["hermite(n, x)", "hermite(n + 1, x)/(2*n + 2)"],
    ["laguerre(n, x)", "laguerre(n, x) - laguerre(n + 1, x)"],
    ["assoc_laguerre(n, a, x)", "-assoc_laguerre(n + 1, a - 1, x)"],
    ["exp(2*x+1)/x", "E*Ei(2*x)"],
    ["cos(2*x+1)/x", "cos(1)*Ci(2*x) - sin(1)*Si(2*x)"],
    ["cosh(x)/x", "Chi(x)"],
    ["sin(x)/x", "Si(x)"],
    ["sinh(x)/x", "Shi(x)"],
    ["1/log(2*x+1)", "li(2*x + 1)/2"],
    ["exp(x**2)", "sqrt(pi)*erfi(x)/2"],
    ["exp(-x**2+x)", "sqrt(pi)*exp(1/4)*erf(x - 1/2)/2"],
    ["exp(a*x**2)", "sqrt(pi)*erfi(sqrt(a)*x)/(2*sqrt(a))"],
    ["sin(x**2)", "sqrt(2)*sqrt(pi)*fresnels(sqrt(2)*x/sqrt(pi))/2"],
    ["cos(x**2+x)", "sqrt(2)*sqrt(pi)*(cos(1/4)*fresnelc(sqrt(2)*(2*x + 1)/(2*sqrt(pi))) + sin(1/4)*fresnels(sqrt(2)*(2*x + 1)/(2*sqrt(pi))))/2"],
    ["x**y*exp(2*x)", "x**y*uppergamma(y + 1, -2*x)/(2*(-2*x)**y)"],
    ["polylog(3, 2*x)/x", "polylog(4, 2*x)"],
    ["1/sqrt(4 - 2*sin(x)**2)", "elliptic_f(x, 1/2)/2"],
    ["sqrt(4 - 2*sin(x)**2)", "2*elliptic_e(x, 1/2)"],
    ["((2*x+1)**3)**(1/3)", "(x + 1/2)*((2*x + 1)**3)**(1/3)/2"],
    ["1/sqrt(1-x**2)", "asin(x)"],
    ["1/sqrt(x**2+2*x+5)", "asinh(x/2 + 1/2)"],
    ["1/sqrt(a*x**2+1)", "Piecewise((log(2*sqrt(a)*sqrt(a*x**2 + 1) + 2*a*x)/sqrt(a), Ne(a, 0)), (x, True))"],
    ["sqrt(1-x**2)", "x*sqrt(1 - x**2)/2 + asin(x)/2"],
    ["1/sqrt(x**2-2*x+1)", "(x - 1)*log(x - 1)/sqrt((x - 1)**2)"],
    ["x*exp(x)", "x*exp(x) - exp(x)"],
    ["log(x)", "x*log(x) - x"],
    ["atan(x)", "x*atan(x) - log(x**2 + 1)/2"],
    ["x*sin(x)", "-x*cos(x) + sin(x)"],
    ["exp(x)*sin(x)", "exp(x)*sin(x)/2 - exp(x)*cos(x)/2"],
    ["x*log(x)", "x**2*log(x)/2 - x**2/4"],
    ["x**2*cos(x)", "x**2*sin(x) + 2*x*cos(x) - 2*sin(x)"],
    ["exp(x)*cos(2*x)", "2*exp(x)*sin(2*x)/5 + exp(x)*cos(2*x)/5"],
    ["sin(x)", "-cos(x)"],
    ["cos(x)", "sin(x)"],
    ["tan(x)", "-log(cos(x))"],
    ["cot(x)", "log(sin(x))"],
    ["sec(x)", "log(tan(x) + sec(x))"],
    ["csc(x)", "-log(cot(x) + csc(x))"],
    ["sec(x)**2", "tan(x)"],
    ["csc(x)**2", "-cot(x)"],
    ["sec(x)*tan(x)", "sec(x)"],
    ["csc(x)*cot(x)", "-csc(x)"],
    ["sin(x)**2*cos(x)**2", "x/8 - sin(4*x)/32"],
    ["sin(x)**3", "cos(x)**3/3 - cos(x)"],
    ["cos(x)**3*sin(x)**2", "-sin(x)**5/5 + sin(x)**3/3"],
    ["tan(x)**3*sec(x)", "sec(x)**3/3 - sec(x)"],
    ["tan(x)**2", "-x + tan(x)"],
    ["sec(x)**4", "tan(x)**3/3 + tan(x)"],
    ["cot(x)**3*csc(x)", "-csc(x)**3/3 + csc(x)"],
    ["csc(x)**4", "-cot(x)**3/3 - cot(x)"],
    ["sin(2*x)*cos(x)", "-2*cos(x)**3/3"],
    ["sin(x)*cos(2*x)", "-2*cos(x)**3/3 + cos(x)"],
    ["1/cos(x)", "log(tan(x) + sec(x))"],
    ["sinh(x)", "cosh(x)"],
    ["cosh(x)", "sinh(x)"],
    ["tanh(x)", "log(cosh(x))"],
    ["coth(x)", "log(sinh(x))"],
    ["sech(x)", "2*atan(tanh(x/2))"],
    ["csch(x)", "log(tanh(x/2))"],
    ["1/(x**2+1)", "atan(x)"],
    ["1/(x**2-2)", "sqrt(2)*(log(x - sqrt(2)) - log(x + sqrt(2)))/4"],
    ["1/(a*x**2+b)", "Piecewise((atan(x/sqrt(b/a))/(a*sqrt(b/a)), Ne(b, 0)), (-1/(a*x), True))"],
    ["1/(x**2+2*x+3)", "sqrt(2)*atan(sqrt(2)*(x + 1)/2)/2"],
    ["(2*x+1)/(x**2+x+1)", "log(x**2 + x + 1)"],
    ["(x+3)/(x**2+2*x+5)", "log(x**2 + 2*x + 5)/2 + atan(x/2 + 1/2)"],
    ["sqrt(x+1)*x", "2*(x + 1)**(5/2)/5 - 2*(x + 1)**(3/2)/3"],
    ["x/sqrt(2*x+1)", "(2*x + 1)**(3/2)/6 - sqrt(2*x + 1)/2"],
    ["sqrt(a*x+b)*x", "Piecewise((2*(-b*(a*x + b)**(3/2)/3 + (a*x + b)**(5/2)/5)/a**2, Ne(a, 0)), (sqrt(b)*x**2/2, True))"],
    ["Heaviside(x)*x", "x**2*Heaviside(x)/2"],
    ["Heaviside(2*x+1)", "(x + 1/2)*Heaviside(2*x + 1)"],
    ["DiracDelta(2*x+1)", "Heaviside(2*x + 1)/2"],
    ["DiracDelta(x, 1)", "DiracDelta(x)"],
    ["DiracDelta(a*x+1)", "Piecewise((Heaviside(a*x + 1)/a, Ne(a, 0)), (0, True))"],
    ["1/(x**4*sqrt(25-x**2))", "Piecewise((-sqrt(1 - x**2/25)/(125*x) - (1 - x**2/25)**(3/2)/(15*x**3), (x > -5) & (x < 5)))"],
    ["sqrt(16*x**2-9)/x", "sqrt(16*x**2 - 9) - 3*atan(sqrt(16*x**2 - 9)/3)"],
    ["x*exp(x**2)", "exp(x**2)/2"],
    ["sin(x)*cos(x)", "-cos(x)**2/2"],
    ["exp(x)/(1+exp(x))", "log(exp(x) + 1)"],
    ["cos(log(x))/x", "sin(log(x))"],
    ["x*exp(a*x**2)", "Piecewise((exp(a*x**2)/(2*a), Ne(a, 0)), (x**2/2, True))"],
    ["1/(x**2-1)", "log(x - 1)/2 - log(x + 1)/2"],
    ["(x+1)/(x*(x-1))", "-3*log(2/x)/2 + 3*log(-2 + 2/x)/2 + log(-1/x + x**(-2))/2"],
    ["(x**2-1)/(x-1)", "x**2/2 + x"],
    ["(x+1)**3", "(x + 1)**4/4"],
    ["exp(x**3)", "Integral(exp(x**3), x)"],
    ["x*acot(x)", "x**2*acot(x)/2 + x/2 - atan(x)/2"],
    ["log(x)**2", "x*log(x)**2 - 2*x*log(x) + 2*x"],
    ["x**2*exp(x)", "x**2*exp(x) - 2*x*exp(x) + 2*exp(x)"],
    ["sqrt(x)/(1+x)", "2*sqrt(x) - 2*atan(sqrt(x))"],
    ["1/(x*sqrt(x**2-1))", "atan(sqrt(x**2 - 1))"],
    ["x**2/sqrt(4-x**2)", "-x*sqrt(4 - x**2)/2 + 2*asin(x/2)"],
    ["sqrt(x**2+4)", "x*sqrt(x**2 + 4)/2 + 2*asinh(x/2)"],
    ["x/sqrt(x**2+a)", "sqrt(a + x**2)"],
    ["sec(x)**3", "Integral(sec(x)**3, x)"],
    ["tan(x)**4", "Integral(tan(x)**4, x)"],
    ["exp(2*x)*sin(3*x)", "2*exp(2*x)*sin(3*x)/13 - 3*exp(2*x)*cos(3*x)/13"],
    ["asin(x)", "x*asin(x) + sqrt(1 - x**2)"],
    ["x*atan(x)", "x**2*atan(x)/2 - x/2 + atan(x)/2"],
    ["1/(1+sqrt(x))", "2*sqrt(x) - 2*log(sqrt(x) + 1)"],
    ["x*sqrt(x**2+2*x)", "sqrt(x**2 + 2*x)*(x**2/3 + x/6 - 1/2) + log(2*x + 2*sqrt(x**2 + 2*x) + 2)/2"],
  ])('%s', (f, want) => expect(sstr(manualintegrate(parse(f), x))).toBe(want));
});

describe('manual integration steps (SymPy integral_steps and the rule classes)', () => {
  it.each([
    ['(2*x+1)/sqrt(x**2+x+1)', '2*sqrt(x**2 + x + 1)'],
    ['x/sqrt(x**2+x+1)', 'sqrt(x**2 + x + 1) - asinh(2*sqrt(3)*(x + 1/2)/3)/2'],
    ['(2*x+2)/sqrt(x**2+x+1)', '2*sqrt(x**2 + x + 1) + asinh(2*sqrt(3)*(x + 1/2)/3)'],
    ['hermite_prob(n, x)', 'Integral(hermite_prob(n, x), x)'],
    ['Derivative(f(x, y), y)', 'Integral(Derivative(f(x, y), y), x)'],
    ['sqrt(x**2-1)/x**3', 'atan(sqrt(x**2 - 1))/2 - sqrt(x**2 - 1)/(2*x**2)'],
    ['sqrt(x**2-4)/x**4', '(x**2 - 4)**(3/2)/(12*x**3)'],
  ])('%s', (f, want) => expect(sstr(manualintegrate(parse(f), x))).toBe(want));

  it('gives rules with structural keys and unknown parts', () => {
    for (const s of ['x**3', '2**x', '((2*x+1)**3)**(1/3)', 'Heaviside(x)*x', 'DiracDelta(2*x+1)', 'legendre(n, x)', 'x*exp(x)', 'exp(x)*sin(x)', 'sin(x)*cos(x)', '1/(x**2-2)']) {
      const step = sj.integralSteps(parse(s), x);
      expect(step.key.length).toBeGreaterThan(0);
      expect(step.containsDontKnow()).toBe(false);
    }
    const unknown = sj.integralSteps(parse('Heaviside(x)*exp(x**3)'), x);
    expect(unknown).toBeInstanceOf(sj.HeavisideRule);
    expect(unknown.containsDontKnow()).toBe(true);
    expect(sj.integralSteps(parse('exp(x**3)'), x)).toBeInstanceOf(sj.DontKnowRule);
    expect(() => new sj.DerivativeRule(x, x).eval()).toThrow(TypeError);
  });

  it('finds substitutions only through differentiable subterms', () => {
    const u = new Sym('u');
    const unsupported = sj.defineFunction('unsupported2', { fdiff() { throw new TypeError('non-scalar derivative'); } });
    const invalid = sj.defineFunction('invalid2', { fdiff() { throw new RangeError('invalid derivative'); } });
    expect(sj.findSubstitutions(sj.mul(x, unsupported(x)), x, u)).toEqual([]);
    expect(() => sj.findSubstitutions(sj.mul(x, invalid(x)), x, u)).toThrow('invalid derivative');
    expect(sj.findSubstitutions(parse('exp(y)*exp(x)'), x, u).map(([a, b, c]) => sstr(sj.Tuple(a, b, c)))).toEqual(['(exp(x), exp(y), 1)']);
  });
});

describe('the heuristic rules that integrate tries around the manual rules', () => {
  const derivativeAt = (f: string, point: number): [number, number] => {
    const e = parse(f);
    const primitive = elementaryRules(e, x);
    return [sj.diff(primitive, x).subs(x, point).toNumber(), e.subs(x, point).toNumber()];
  };
  it.each([
    'sec(x)*sin(3*x)', 'sec(x)*cos(2*x)', 'sin(x)**3/cos(x)', 'x/sqrt(x**2+3)', 'x**3/sqrt(x**2+3)', '1/(x*sqrt(x**2-4))',
    '1/(x**4*sqrt(x**2+4))', 'cot(x)', 'csc(x)', 'csc(x)**2', 'tanh(x)', '1/log(2*x+1)', 'polylog(2, 3*x)/x',
    'sin(x**2)/x', 'cos(x**3)/x', 'sinh(x**2)/x', 'cosh(x**2)/x', 'exp(2*x+1)/x', 'sin(2*x+1)/x', 'cos(2*x+1)/x',
    'sinh(2*x+1)/x', 'cosh(2*x+1)/x', 'sin(x**2+x)', 'cos(x**2)', 'exp(-x**2+x)', 'sqrt(x)*exp(2*x)', 'sqrt(4 - 2*sin(x)**2)',
    '1/sqrt(4 - 2*sin(x)**2)', 'exp(x)/(1+exp(2*x))',
  ])('%s', (f) => {
    const [got, want] = derivativeAt(f, f === '1/(x*sqrt(x**2-4))' ? 3 : 0.2);
    expect(got).toBeCloseTo(want, 8);
  });
  it('keeps the cases of the delta and step functions and of derivatives', () => {
    const y = new Sym('y', { zero: true });
    expect(sstr(elementaryRules(sj.mul(x, sj.add(y, 1)), x))).toBe('x**2/2');
    expect(sstr(elementaryRules(sj.DiracDelta(sj.mul(2, x), 1), x))).toContain('DiracDelta(2*x)');
    expect(sstr(elementaryRules(parse('x*Heaviside(x**2)'), x))).toContain('Heaviside');
    expect(sstr(elementaryRules(parse('Derivative(f(x, y), y)'), x))).toBe('Integral(Derivative(f(x, y), y), x)');
    expect(sstr(elementaryRules(parse('sqrt(x**2-4)/x'), x))).toBe('sqrt(x**2 - 4) - 2*atan(sqrt(x**2 - 4)/2)');
    expect(sstr(elementaryRules(parse('1/(x+tan(1))**2'), x))).toBe('-1/(x + tan(1))');
    expect(sstr(elementaryRules(parse('1/log(x**2+1)'), x))).toBe('Integral(1/log(x**2 + 1), x)');
    expect(sstr(elementaryRules(parse('polylog(2, x**2)/x'), x))).toBe('polylog(3, x**2)/2');
    expect(sstr(elementaryRules(parse('cot(x)*csc(x)**2'), x))).toBe('-csc(x)**2/2');
    for (const s of ['x*sqrt(2*x)', '1/(x**3+tan(1))', 'sqrt(-sin(x)**2)']) expect(elementaryRules(parse(s), x)).toBeInstanceOf(sj.Expr);
    expect(sstr(elementaryRules(parse('sqrt(sqrt(x) + x)'), x))).toBe('sqrt(sqrt(x) + x)*(sqrt(x)/6 + 2*x/3 - 1/4) + log(2*sqrt(x) + 2*sqrt(sqrt(x) + x) + 1)/8');
  });
});

it('skips substitution candidates without a derivative and passes other errors on', () => {
  const x = new Sym('x');
  class Opaque extends sj.ExtensionExpr {
    constructor(...args: sj.ExprLike[]) {
      super('Opaque', args.map((a) => sj.sympify(a)));
    }
    withArgs(args: readonly sj.Expr[]): sj.Expr {
      return new Opaque(...args);
    }
  }
  class Broken extends Opaque {
    override withArgs(args: readonly sj.Expr[]): sj.Expr {
      return new Broken(...args);
    }
    override diffSelf(): sj.Expr | undefined {
      throw new RangeError('broken derivative');
    }
  }
  expect(sstr(sj.integrate(new Opaque(x), x))).toBe('Integral(Opaque(x), x)');
  expect(() => sj.integrate(new Broken(x), x)).toThrow(RangeError);
});

describe('the printed form of the rules (SymPy dataclass repr)', () => {
  // repr(integral_steps(f, x)) of SymPy 1.14
  it.each([
    ['sin(x)', 'SinRule(integrand=sin(x), variable=x)'],
    ['3*x**2', 'ConstantTimesRule(integrand=3*x**2, variable=x, constant=3, other=x**2, substep=PowerRule(integrand=x**2, variable=x, base=x, exp=2))'],
    ['exp(x)/(1 + exp(2*x))', 'URule(integrand=exp(x)/(exp(2*x) + 1), variable=x, u_var=_u, u_func=exp(x), substep=ArctanRule(integrand=1/(_u**2 + 1), variable=_u, a=1, b=1, c=1))'],
    ['x**2*exp(x)', 'PartsRule(integrand=x**2*exp(x), variable=x, u=x**2, dv=exp(x), v_step=ExpRule(integrand=exp(x), variable=x, base=E, exp=x), second_step=PartsRule(integrand=2*x*exp(x), variable=x, u=2*x, dv=exp(x), v_step=ExpRule(integrand=exp(x), variable=x, base=E, exp=x), second_step=ConstantTimesRule(integrand=2*exp(x), variable=x, constant=2, other=exp(x), substep=ExpRule(integrand=exp(x), variable=x, base=E, exp=x))))'],
    ['exp(x)*sin(x)', 'CyclicPartsRule(integrand=exp(x)*sin(x), variable=x, parts_rules=[PartsRule(integrand=None, variable=None, u=sin(x), dv=exp(x), v_step=ExpRule(integrand=exp(x), variable=x, base=E, exp=x), second_step=None), PartsRule(integrand=None, variable=None, u=cos(x), dv=exp(x), v_step=ExpRule(integrand=exp(x), variable=x, base=E, exp=x), second_step=None)], coefficient=-1)'],
    ['a**x', 'PiecewiseRule(integrand=a**x, variable=x, subfunctions=[(ExpRule(integrand=a**x, variable=x, base=a, exp=x), Ne(log(a), 0)), (ConstantRule(integrand=1, variable=x), True)])'],
    ['x**2/sqrt(x**2 + a*x + b)', 'SqrtQuadraticDenomRule(integrand=x**2/sqrt(a*x + b + x**2), variable=x, a=b, b=a, c=1, coeffs=[1, 0, 0])'],
    ['Heaviside(x)*exp(x**3)', 'HeavisideRule(integrand=exp(x**3)*Heaviside(x), variable=x, harg=x, ibnd=0, substep=DontKnowRule(integrand=exp(x**3), variable=x))'],
    ['DiracDelta(2*x+1)', 'DiracDeltaRule(integrand=DiracDelta(2*x + 1), variable=x, n=0, a=1, b=2)'],
    ['jacobi(n, a, b, x)', 'JacobiRule(integrand=jacobi(n, a, b, x), variable=x, n=n, a=a, b=b)'],
    ['assoc_laguerre(n, a, x)', 'AssocLaguerreRule(integrand=assoc_laguerre(n, a, x), variable=x, n=n, a=a)'],
    ['gegenbauer(n, a, x)', 'GegenbauerRule(integrand=gegenbauer(n, a, x), variable=x, n=n, a=a)'],
    ['exp(-x**2+x+1)', 'ErfRule(integrand=exp(-x**2 + x + 1), variable=x, a=-1, b=1, c=1)'],
    ['sqrt(x)*exp(2*x)', 'UpperGammaRule(integrand=sqrt(x)*exp(2*x), variable=x, a=2, e=1/2)'],
    ['sqrt(4 - 3*sin(x)**2)', 'EllipticERule(integrand=sqrt(4 - 3*sin(x)**2), variable=x, a=4, d=3)'],
    ['Derivative(f(x, y), x, y)', 'DerivativeRule(integrand=Derivative(f(x, y), x, y), variable=x)'],
    ['((2*x+1)**3)**(1/3)', 'NestedPowRule(integrand=((2*x + 1)**3)**(1/3), variable=x, base=x + 1/2, exp=1)'],
    ['1/sqrt(x**2+x+1)', 'CompleteSquareRule(integrand=1/sqrt(x**2 + x + 1), variable=x, rewritten=1/sqrt((x + 1/2)**2 + 3/4), substep=URule(integrand=1/sqrt((x + 1/2)**2 + 3/4), variable=x, u_var=_u, u_func=2*sqrt(3)*(x + 1/2)/3, substep=ArcsinhRule(integrand=1/sqrt(_u**2 + 1), variable=_u)))'],
    ['exp(2*x+1)/x', 'EiRule(integrand=exp(2*x + 1)/x, variable=x, a=2, b=1)'],
    ['1/(x**2+4)**(3/2)', 'AlternativeRule(integrand=(x**2 + 4)**(-3/2), variable=x, alternatives=[RewriteRule(integrand=(x**2 + 4)**(-3/2), variable=x, rewritten=1/(x**2*sqrt(x**2 + 4) + 4*sqrt(x**2 + 4)), substep=TrigSubstitutionRule(integrand=1/(x**2*sqrt(x**2 + 4) + 4*sqrt(x**2 + 4)), variable=x, theta=_theta, func=2*tan(_theta), rewritten=cos(_theta)/4, substep=ConstantTimesRule(integrand=cos(_theta)/4, variable=_theta, constant=1/4, other=cos(_theta), substep=CosRule(integrand=cos(_theta), variable=_theta)), restriction=True)), RewriteRule(integrand=(x**2 + 4)**(-3/2), variable=x, rewritten=1/(x**2*sqrt(x**2 + 4) + 4*sqrt(x**2 + 4)), substep=TrigSubstitutionRule(integrand=1/(x**2*sqrt(x**2 + 4) + 4*sqrt(x**2 + 4)), variable=x, theta=_theta, func=2*tan(_theta), rewritten=cos(_theta)/4, substep=ConstantTimesRule(integrand=cos(_theta)/4, variable=_theta, constant=1/4, other=cos(_theta), substep=CosRule(integrand=cos(_theta), variable=_theta)), restriction=True))])'],
    ['x + sin(x)', 'AddRule(integrand=x + sin(x), variable=x, substeps=[PowerRule(integrand=x, variable=x, base=x, exp=1), SinRule(integrand=sin(x), variable=x)])'],
    ['sinh(x)', 'SinhRule(integrand=sinh(x), variable=x)'],
    ['cosh(x)', 'CoshRule(integrand=cosh(x), variable=x)'],
    ['sec(x)**2', 'Sec2Rule(integrand=sec(x)**2, variable=x)'],
    ['csc(x)**2', 'Csc2Rule(integrand=csc(x)**2, variable=x)'],
    ['sec(x)*tan(x)', 'SecTanRule(integrand=tan(x)*sec(x), variable=x)'],
    ['csc(x)*cot(x)', 'CscCotRule(integrand=cot(x)*csc(x), variable=x)'],
    ['1/x', 'ReciprocalRule(integrand=1/x, variable=x, base=x)'],
    ['1/sqrt(1 - x**2)', 'ArcsinRule(integrand=1/sqrt(1 - x**2), variable=x)'],
    ['hermite(n, x)', 'HermiteRule(integrand=hermite(n, x), variable=x, n=n)'],
    ['cos(2*x+1)/x', 'CiRule(integrand=cos(2*x + 1)/x, variable=x, a=2, b=1)'],
    ['sin(2*x+1)/x', 'SiRule(integrand=sin(2*x + 1)/x, variable=x, a=2, b=1)'],
    ['1/log(2*x+1)', 'LiRule(integrand=1/log(2*x + 1), variable=x, a=2, b=1)'],
    ['legendre(n, x)', 'LegendreRule(integrand=legendre(n, x), variable=x, n=n)'],
    ['laguerre(n, x)', 'LaguerreRule(integrand=laguerre(n, x), variable=x, n=n)'],
    ['cosh(2*x+1)/x', 'ChiRule(integrand=cosh(2*x + 1)/x, variable=x, a=2, b=1)'],
    ['sinh(2*x+1)/x', 'ShiRule(integrand=sinh(2*x + 1)/x, variable=x, a=2, b=1)'],
    ['chebyshevt(n, x)', 'ChebyshevTRule(integrand=chebyshevt(n, x), variable=x, n=n)'],
    ['chebyshevu(n, x)', 'ChebyshevURule(integrand=chebyshevu(n, x), variable=x, n=n)'],
    ['sin(x**2)', 'FresnelSRule(integrand=sin(x**2), variable=x, a=1, b=0, c=0)'],
    ['polylog(2, 3*x)/x', 'PolylogRule(integrand=polylog(2, 3*x)/x, variable=x, a=3, b=2)'],
    ['cos(2*x**2+x+1)', 'FresnelCRule(integrand=cos(2*x**2 + x + 1), variable=x, a=2, b=1, c=1)'],
    ['1/sqrt(4 - 3*sin(x)**2)', 'EllipticFRule(integrand=1/sqrt(4 - 3*sin(x)**2), variable=x, a=4, d=3)'],
    ['sqrt(x**2+4)', 'SqrtQuadraticRule(integrand=sqrt(x**2 + 4), variable=x, a=4, b=0, c=1)'],
    ['1/sqrt(x**2-4)', 'ReciprocalSqrtQuadraticRule(integrand=1/sqrt(x**2 - 4), variable=x, a=-4, b=0, c=1)'],
  ])('%s', (f, want) => expect(sj.integralSteps(parse(f), x).toString()).toBe(want));

  it('prints the steps of a sum in the order they are stored', () => {
    const [x2, x4] = [sj.pow(x, 2), sj.pow(x, 4)];
    const sum = parse('x**4 + 6*x**2 + 9');
    const steps = new sj.AddRule(sum, x, [
      new sj.PowerRule(x4, x, x, sj.Rational.of(4)),
      new sj.ConstantTimesRule(sj.mul(6, x2), x, sj.Rational.of(6), x2, new sj.PowerRule(x2, x, x, sj.Rational.of(2))),
      new sj.ConstantRule(sj.Rational.of(9), x),
    ]);
    expect(String(new sj.RewriteRule(parse('(x**2 + 3)**2'), x, sum, steps))).toBe('RewriteRule(integrand=(x**2 + 3)**2, variable=x, rewritten=x**4 + 6*x**2 + 9, substep=AddRule(integrand=x**4 + 6*x**2 + 9, variable=x, substeps=[PowerRule(integrand=x**4, variable=x, base=x, exp=4), ConstantTimesRule(integrand=6*x**2, variable=x, constant=6, other=x**2, substep=PowerRule(integrand=x**2, variable=x, base=x, exp=2)), ConstantRule(integrand=9, variable=x)]))');
  });

  it('prints the restriction of a trigonometric substitution', () => {
    const step = sj.integralSteps(parse('1/(x**2*sqrt(x**2-9))'), x);
    if (!(step instanceof sj.TrigSubstitutionRule)) throw new TypeError('expected a trigonometric substitution');
    const restricted = new sj.TrigSubstitutionRule(step.integrand, x, step.theta, step.func, step.rewritten, step.substep, parse('(x > -3) & (x < 3)'));
    expect(restricted.toString()).toBe('TrigSubstitutionRule(integrand=1/(x**2*sqrt(x**2 - 9)), variable=x, theta=_theta, func=3*sec(_theta), rewritten=cos(_theta)/9, substep=ConstantTimesRule(integrand=cos(_theta)/9, variable=_theta, constant=1/9, other=cos(_theta), substep=CosRule(integrand=cos(_theta), variable=_theta)), restriction=(x > -3) & (x < 3))');
  });
});

describe('AddRule substeps', () => {
  it('follow the order of the terms (SymPy as_ordered_terms)', async () => {
    const sj = await import('../../src');
    const x = new sj.Sym('x');
    const rule = sj.integralSteps(sj.parse('x**4 + 6*x**2 + 9'), x) as unknown as { substeps: { integrand: unknown }[] };
    expect(rule.substeps.map((s) => String(s.integrand))).toEqual(['x**4', '6*x**2', '9']);
  });
});

describe('rules that leave an integral or stop a cycle', () => {
  const x = new Sym('x');
  it('manualintegrate (SymPy manualintegrate)', () => {
    expect(String(sj.manualintegrate(parse('log(x)/(x + 1)'), x))).toBe('Integral(log(x)/(x + 1), x)');
    expect(String(sj.manualintegrate(parse('sin(x)*cos(x)'), x))).toBe('-cos(x)**2/2');
    expect(String(sj.manualintegrate(parse('sinh(x)*cosh(x)'), x))).toBe('cosh(x)**2/2');
    expect(String(sj.manualintegrate(parse('atan(x + 1)/x'), x))).toBe('Integral(atan(x + 1)/x, x)');
    expect(String(sj.manualintegrate(parse('exp(x)*sin(x)*cos(x)'), x))).toBe('exp(x)*sin(x)*cos(x) + Integral(exp(x)*sin(x)**2, x) - Integral(exp(x)*cos(x)**2, x)');
  });
  it('elementaryRules for f(a*x + b)/x and an odd sine power over a cosine', () => {
    expect(String(elementaryRules(parse('exp(2*x)/x'), x))).toBe('Ei(2*x)');
    expect(String(elementaryRules(parse('sin(2*x)/x'), x))).toBe('Si(2*x)');
    expect(String(elementaryRules(parse('tan(2*x)/x'), x))).toBe('Integral(tan(2*x)/x, x)');
    expect(String(elementaryRules(parse('sin(x)**3/cos(x)**2'), x))).toBe('cos(x) + 1/cos(x)');
    expect(String(elementaryRules(parse('sin(x**2)**3/cos(x**2)'), x))).toBe('Integral(sin(x**2)**3/cos(x**2), x)');
  });
});
