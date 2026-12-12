// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/solvers/ode.ts: the dsolve entry point; expected values from SymPy 1.14.

import { describe, expect, it } from 'vitest';
import { Derivative, dsolve, NotImplementedError, parse, Subs, symbols, SymFunction as Fn } from '../../src';

const [x, y] = symbols('x y');
const f = Fn('f');
const g = Fn('g');
const show = (r: unknown) => (Array.isArray(r) ? `[${r.map(String).join(', ')}]` : String(r));

// expected values from SymPy 1.14 dsolve
describe('dsolve entry point', () => {
  it('initial conditions', () => {
    expect(show(dsolve(parse('Derivative(f(x), x) - f(x)'), f(x), { ics: [[f(0), 2]] }))).toBe('Eq(f(x), 2*exp(x))');
    const d1 = Subs(Derivative(f(x), x), x, 0);
    expect(show(dsolve(parse('Derivative(f(x), x, x) + f(x)'), f(x), { ics: [[f(0), 1], [d1, 0]] }))).toBe('Eq(f(x), cos(x))');
    const ics: [ReturnType<typeof parse>, number][] = [[f(0), 1], [Subs(Derivative(f(x), x), x, 1), 2], [Subs(Derivative(f(x), x, x), x, 0), 3]];
    expect(show(dsolve(parse('Derivative(f(x), x, 3) - Derivative(f(x), x, 2)'), f(x), { ics }))).toBe('Eq(f(x), x*(2 - 3*E) + 3*exp(x) - 2)');
    // Derivative(f(0), (x, 1)) is also read as f'(0)
    expect(show(dsolve(parse('Derivative(f(x), x, x) + f(x)'), f(x), { ics: [[f(0), 0], [Derivative(f(0), x), 1]] }))).toBe('Eq(f(x), sin(x))');
    // f(x).diff(x).subs(x, y) is Derivative(f(y), y)
    expect(show(dsolve(parse('Derivative(f(x), x) - f(x)'), f(x), { ics: [[Derivative(f(y), y), 1]] }))).toBe('Eq(f(x), exp(x)*exp(-y))');
    expect(show(dsolve(parse('(Derivative(f(x), x) - f(x))*(Derivative(f(x), x) - 1)'), f(x), { ics: [[f(0), 1]] }))).toBe('[Eq(f(x), x + 1), Eq(f(x), exp(x))]');
  });
  it('invalid initial conditions raise like SymPy (ValueError)', () => {
    const e = parse('Derivative(f(x), x)');
    expect(() => dsolve(e, f(x), { ics: [[f(0), 1], [f(1), 2]] })).toThrow(RangeError);
    for (const c of [x, g(0), f(x), parse('f(x, 0)')]) expect(() => dsolve(e, f(x), { ics: [[c, 1]] })).toThrow(RangeError);
    expect(() => dsolve(e, f(x), { ics: [[f(0), x]] })).toThrow(RangeError);
    for (const c of [Subs(Derivative(f(x), x), x, x), Subs(Derivative(g(x), x), x, 0), Subs(Derivative(f(x), x), y, 0), Subs(Derivative(parse('f(x)*x'), x), x, 0), Derivative(f(y), y, x), Subs(f(x), x, 0)]) {
      expect(() => dsolve(e, f(x), { ics: [[c, 1]] })).toThrow(RangeError);
    }
    expect(() => dsolve(e, f(x), { ics: [[Subs(Derivative(f(x), x), x, 0), x]] })).toThrow(RangeError);
  });
  it('systems and argument checks', () => {
    const sys = [parse('Derivative(f(x), x) - g(x)'), parse('Derivative(g(x), x) + f(x)')];
    const expected = '[Eq(f(x), C1*sin(x) + C2*cos(x)), Eq(g(x), C1*cos(x) - C2*sin(x))]';
    expect(show(dsolve(sys, [f(x), g(x)]))).toBe(expected);
    expect(show(dsolve(sys))).toBe(expected);
    // SymPy finds the function: dsolve(f(x).diff(x)) is Eq(f(x), C1)
    expect(show(dsolve(parse('Derivative(f(x), x)')))).toBe('Eq(f(x), C1)');
    expect(() => dsolve(parse('Derivative(f(x), x)'), [f(x)])).toThrow(TypeError);
    // SymPy: dsolve() and classify_ode() only work with functions of one variable
    expect(() => dsolve(parse('Derivative(f(x, y), x) - f(x, y)'), parse('f(x, y)'))).toThrow(TypeError);
    expect(() => dsolve(parse('Derivative(f(x), x)'), x)).toThrow(TypeError);
    expect(() => dsolve(parse('Derivative(f(2*x), x)'), f(parse('2*x')))).toThrow(TypeError);
    // no hint matches (SymPy: NotImplementedError)
    expect(() => dsolve(parse('Derivative(f(x), x, 3) + x*f(x)'), f(x))).toThrow(NotImplementedError);
  });
});

describe('dsolve without the unknown function (SymPy _preprocess)', () => {
  it('takes the function whose derivatives the equation contains', () => {
    // SymPy: dsolve(f(x).diff(x, 2)) is Eq(f(x), C1 + C2*x)
    expect(show(dsolve(parse('Derivative(f(x), (x, 2))')))).toBe('Eq(f(x), C1 + C2*x)');
    expect(() => dsolve(parse('Derivative(f(x), x) + Derivative(g(x), x)'))).toThrow('the unknown function f(x) is required');
    expect(() => dsolve(parse('f(x) - 1'))).toThrow('the unknown function f(x) is required');
  });
});

import * as sjClassify from '../../src';
it('classifies differential systems with complete coefficient tables', () => {
  const [t] = sjClassify.symbols('t');
  const x = sjClassify.SymFunction('x')(t) as sjClassify.UndefFn;
  const eqs = ['Derivative(x(t),t)-12*x(t)+6*y(t)','Derivative(y(t),t)-11*x(t)-3*y(t)'].map((e) => sjClassify.parseExpr(e));
  const result = sjClassify.classifySysode(eqs);
  expect(result.get('no_of_equation')).toBe(2);
  expect((result.get('func') as sjClassify.Expr[]).map(String)).toEqual(['x(t)','y(t)']);
  expect([...(result.get('order') as Map<sjClassify.Expr,number>)].map(([f,k]) => [String(f),k])).toEqual([['x(t)',1],['y(t)',1]]);
  expect(result.get('is_linear')).toBe(true);
  expect(result.get('type_of_equation')).toBe(sjClassify.NoMatch);
  expect((result.get('func_coeff') as Map<unknown,sjClassify.Expr>).size).toBe(8);
  expect(sjClassify.classifySysode([sjClassify.parseExpr('Derivative(x(t),t)-x(t)**2')],[x]).get('is_linear')).toBe(false);
  expect(() => sjClassify.classifySysode([1])).toThrow(TypeError);
});

it('counts derivatives of expressions containing the dependent function', async () => {
  const sj = await import('../../src');
  const x = new sj.Sym('x'), f = new sj.UndefFn('f', [x]);
  expect(sj.odeOrder(new sj.Derivative([sj.pow(f, 2), x, sj.Rational.of(2)]), f)).toBe(2);
  const inner = new sj.Derivative([f, x, sj.S.One]);
  expect(sj.odeOrder(new sj.Derivative([sj.add(f, inner), x, sj.Rational.of(2)]), f)).toBe(3);
});

it('validates initial conditions while classifying without solving constants', () => {
  const equation = parse('Derivative(f(x),x)-f(x)');
  const fx = new sjClassify.UndefFn('f', [x]);
  const hints = sjClassify.classifyOde(equation, fx);
  expect(hints).toContain('1st_linear');
  expect(sjClassify.classifyOde(equation, fx, { ics: [[f(0), f(0)]] })).toEqual(hints);
  expect(() => sjClassify.classifyOde(equation, fx, { ics: [[f(x), 1]] })).toThrow(RangeError);
});

it('recognizes separable velocity ratios and autonomous systems', () => {
  const pairs = [
    ['f(x)*g(x)**3', 'g(x)**5', 'type1'],
    ['f(x)**2', 'g(x)', 'type1'],
    ['exp(2*f(x))*P(f(x),g(x))', 'P(f(x),g(x))*g(x)', 'type2'],
    ['f(x)**2 + g(x)/f(x)', 'f(x)/g(x)', 'type3'],
    ['x*f(x)*g(x)', 'x*g(x)**2', 'type4'],
    ['x*f(x)**2', 'g(x)**2', sjClassify.NoMatch],
  ] as const;
  for (const [F,G,type] of pairs) {
    const eqs = [parse('Derivative(f(x),x)'),parse('Derivative(g(x),x)')].map((df,i) => sjClassify.sub(df,parse(i === 0 ? F : G)));
    expect(sjClassify.classifySysode(eqs).get('type_of_equation')).toBe(type);
  }
  expect(sjClassify.classifySysode([parse('Derivative(f(x),x)**2-g(x)'),parse('Derivative(g(x),x)-f(x)')]).get('type_of_equation')).toBe(sjClassify.NoMatch);
  expect(() => sjClassify.classifyOde(parse('Derivative(f(x,y),x)'), new sjClassify.UndefFn('f',[x,y]))).toThrow(RangeError);
});

it('uses the expansion point for both Taylor coefficients and the remainder', () => {
  const ode = parse('Derivative(f(x),x)-sin(x*f(x))');
  const hint = '1st_power_series';
  expect(String(dsolve(ode, f(x), { hint, n: 3, ics: [[f(2),2]] }))).toBe('Eq(f(x), 2 + (x - 2)*sin(4) + (x - 2)**2*(sin(4) + 1)*cos(4) + O((x - 2)**3, (x, 2)))');
  expect(String(dsolve(ode, f(x), { hint, n: 1, x0: 3 }))).toContain('O(x - 3, (x, 3))');
  expect(() => dsolve(ode, f(x), { hint, n: -1 })).toThrow(RangeError);
  expect(() => dsolve(ode, f(x), { hint, ics: [[Subs(Derivative(f(x), x), x, 0), 2]] })).toThrow(RangeError);
  expect(() => dsolve(parse('x*Derivative(f(x),x)-1'),f(x),{ hint })).toThrow(NotImplementedError);
});

it('rejects incompatible conditions on every solution branch', () => {
  expect(() => dsolve(parse('Derivative(f(x),x)**2-1'),f(x),{ics:[[f(0),0],[f(1),5]]})).toThrow('no solution satisfies');
});

it('classifyOde with dict gives the order and the hints of an equation', () => {
  const [s] = sjClassify.symbols('s');
  const h = sjClassify.SymFunction('h')(s) as sjClassify.UndefFn;
  const result = sjClassify.classifyOde(sjClassify.parseExpr('Derivative(h(s), s) - h(s)'), h, { dict: true });
  expect(result.get('order')).toBe(1);
  expect(result.get('default')).toBe('separable');
  expect((result.get('ordered_hints') as readonly string[]).slice(0, 3)).toEqual(['separable', '1st_exact', '1st_linear']);
  const algebraic = sjClassify.classifyOde(sjClassify.parseExpr('h(s) - 1'), h, { dict: true });
  expect(algebraic.get('order')).toBe(0);
  expect(algebraic.get('default')).toBe(null);
});
