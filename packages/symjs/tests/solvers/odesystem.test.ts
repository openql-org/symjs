// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/solvers/odesystem.ts: systems of ODEs; expected values from SymPy 1.14.

import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import { add, checkodesol, diff, Dummy, dsolve, Eq, Integral, neg, NotImplementedError, parse, sstr, symbols, SymFunction as Fn, cancel, Rel, UndefFn, xreplace, sub, Rational } from '../../src';
import type { Expr } from '../../src/core/nodes';
import { constantCount, solvesOdeSystem } from '../../../../tools/sympy-corpus/ode-checks';
import { at, cast } from '../../src/core/guard';
import { simpsol } from '../../src/solvers/odesystem';

const [t] = symbols('t');
const f = Fn('f');
const g = Fn('g');
const show = (r: unknown) => (Array.isArray(r) ? `[${r.map(String).join(', ')}]` : String(r));
/** The solution satisfies the system and has two constants, like SymPy's. */
const solves = (...ss: string[]) => {
  const eqs = ss.map((e) => parse(e));
  const r = dsolve(eqs, [f(t), g(t)]) as Expr[];
  return solvesOdeSystem(eqs, t, r) && constantCount(show(r)) === 2;
};
const sys = (...eqs: string[]) => show(dsolve(eqs.map((e) => parse(e)), [f(t), g(t)]));
const h = Fn('h');
const first2 = (r: unknown) => (Array.isArray(r) ? (r[0] as unknown) : r);
const sys2 = (eqs: string[], fs = [f(t), g(t)]) => show(dsolve(eqs.map((e) => parse(e)), fs));

/** Normalize the public union after checking every returned relation. */
function systemFamilies(result: ReturnType<typeof dsolve>): Rel[][] {
  if (!Array.isArray(result)) throw new TypeError('expected system solution relations');
  if (result.some(Array.isArray)) return result.map((family) => {
    if (!Array.isArray(family)) throw new TypeError('expected a complete solution family');
    return family.map((relation) => cast(relation, Rel));
  });
  return [result.map((relation) => cast(relation, Rel))];
}

/** Differentiate every returned relation, then substitute the original vector field and algebraic relations. */
function checkRelations(families: Expr[][], functions: Expr[], velocities: Expr[]): void {
  expect(families.length).toBeGreaterThan(0);
  for (const family of families) {
    expect(family).toHaveLength(functions.length);
    const equations = family.map((e) => cast(e, Rel));
    const explicit = equations.filter((r) => r.lhs instanceof UndefFn).map((r): [Expr, Expr] => [r.lhs, r.rhs]);
    for (const relation of equations) {
      const derivative = diff(sub(relation.lhs, relation.rhs), t);
      const r = cancel(xreplace(xreplace(derivative, functions.map((f, i): [Expr, Expr] => [diff(f, t), at(velocities, i)])), explicit));
      for (const point of [0.23, 0.67, 1.13]) {
        const hundredths = Math.round(point * 100);
        const values: [Expr, Expr][] = [...r.freeSymbols()].map((s, i) => [s, Rational.of(s.key === t.key ? hundredths : 100 * (3 + i) + hundredths, 100)]);
        values.push(...functions.map((f, i): [Expr, Expr] => [f, Rational.of(hundredths + 20 * i, 100)]));
        const value = xreplace(r, values).evalf(40).toComplex();
        expect(Math.hypot(value.re, value.im)).toBeLessThan(1e-10);
      }
    }
  }
}

// expected values from SymPy 1.14 dsolve
describe('dsolve systems', () => {
  it('linear and triangular systems', () => {
    expect(sys('Eq(Derivative(f(t), t), g(t))', 'Eq(Derivative(g(t), t), -f(t))')).toBe('[Eq(f(t), C1*sin(t) + C2*cos(t)), Eq(g(t), C1*cos(t) - C2*sin(t))]');
    // SymPy: [Eq(f(t), C1 + C2*t**2/2 + t), Eq(g(t), C2)], the same up to renaming the constants
    expect(solves('Derivative(f(t), t) - t*g(t) - 1', 'Derivative(g(t), t)')).toBe(true);
    // SymPy: [Eq(f(t), -1/(C2 + t)), Eq(g(t), C1 + log(-1/(C2 + t)))], log(-1) absorbed into the constant here
    expect(solves('Derivative(f(t), t) - f(t)**2', 'Derivative(g(t), t) - f(t)')).toBe(true);
  });
  it('errors', () => {
    // SymPy: ValueError, number of equations and number of functions do not match
    expect(() => dsolve([parse('Derivative(f(t), t) - g(t)')], [f(t), g(t)])).toThrow(RangeError);
    // SymPy: KeyError (the system is not of first order in g)
    expect(() => sys('Derivative(f(t), t) + Derivative(g(t), t)', 'f(t) + g(t)')).toThrow(NotImplementedError);
  });
});

// expected values from SymPy 1.14 dsolve
describe('dsolve systems', () => {
  it('a Jordan block of size 3', () => {
    expect(sys2(['Derivative(f(t), t) - f(t) - g(t)', 'Derivative(g(t), t) - g(t) - h(t)', 'Derivative(h(t), t) - h(t)'], [f(t), g(t), h(t)])).toBe(
      '[Eq(f(t), C1*exp(t) + C2*t*exp(t) + C3*t**2*exp(t)/2), Eq(g(t), C2*exp(t) + C3*t*exp(t)), Eq(h(t), C3*exp(t))]',
    );
  });
  it('complex coefficients keep the complex exponentials', () => {
    expect(sys2(['Derivative(f(t), t) - I*f(t)', 'Derivative(g(t), t) - 2*I*g(t)'])).toBe('[Eq(f(t), C1*exp(I*t)), Eq(g(t), C2*exp(2*I*t))]');
    expect(sys2(['Derivative(f(t), t) - I*f(t) - g(t)', 'Derivative(g(t), t) - I*g(t)'])).toBe('[Eq(f(t), C1*exp(I*t) + C2*t*exp(I*t)), Eq(g(t), C2*exp(I*t))]');
    expect(sys2(['Derivative(f(t), t) + g(t)', 'Derivative(g(t), t) - f(t)'])).toBe('[Eq(f(t), -C1*sin(t) - C2*cos(t)), Eq(g(t), C1*cos(t) - C2*sin(t))]');
  });
  it('triangular nonlinear systems', () => {
    // a second-order equation first: its two constants keep their order
    expect(sys2(['Derivative(f(t), t, 2)*f(t)', 'Derivative(g(t), t) - f(t)**2'])).toBe(
      '[Eq(f(t), C1 + C2*t), Eq(g(t), C1**2*t + C1*C2*t**2 + C2**2*t**3/3 + C3)]',
    );
    // an equation with several solutions gives a solution list for each (SymPy)
    const two = dsolve(['Derivative(f(t), t)**2 - 1', 'Derivative(g(t), t) - f(t)'].map((e) => parse(e)), [f(t), g(t)]) as Expr[][];
    expect(two.map(show)).toEqual(['[Eq(f(t), C1 - t), Eq(g(t), C1*t + C2 - t**2/2)]', '[Eq(f(t), C1 + t), Eq(g(t), C1*t + C2 + t**2/2)]']);
    // SymPy: [[Eq(f(t), C1 - sqrt(C2)*t), Eq(g(t), C2)], [Eq(f(t), C1 + sqrt(C2)*t), Eq(g(t), C2)]] (the constants named in another order)
    const three = dsolve(['Derivative(f(t), t)**2 - g(t)', 'Derivative(g(t), t)'].map((e) => parse(e)), [f(t), g(t)]) as Expr[][];
    expect(three.map(show)).toEqual(['[Eq(f(t), sqrt(C1)*t + C2), Eq(g(t), C1)]', '[Eq(f(t), -sqrt(C1)*t + C2), Eq(g(t), C1)]']);
    // This autonomous system has an algebraic orbit and a valid time quadrature.
    const eqs = ['Derivative(f(t), t) - g(t)**2', 'Derivative(g(t), t) - f(t)**2'].map((e) => parse(e));
    checkRelations(systemFamilies(dsolve(eqs, [f(t), g(t)])), [f(t), g(t)], ['g(t)**2', 'f(t)**2'].map((e) => parse(e)));
  });
  it('A(t) = phi(t)*M with M constant', () => {
    // SymPy: [Eq(f(t), -(C1/2 - C2/2)*exp(-t**2/2) + (C1/2 + C2/2)*exp(t**2/2)),
    //         Eq(g(t), (C1/2 - C2/2)*exp(-t**2/2) + (C1/2 + C2/2)*exp(t**2/2))], the same family
    expect(sys2(['Derivative(f(t), t) - t*g(t)', 'Derivative(g(t), t) - t*f(t)'])).toBe('[Eq(f(t), -C1*exp(-t**2/2) + C2*exp(t**2/2)), Eq(g(t), C1*exp(-t**2/2) + C2*exp(t**2/2))]');
    // SymPy gives the same family with complex exponentials and constants
    expect(sys2(['Derivative(f(t), t) - t*g(t)', 'Derivative(g(t), t) + t*f(t)'])).toBe('[Eq(f(t), C1*sin(t**2/2) + C2*cos(t**2/2)), Eq(g(t), C1*cos(t**2/2) - C2*sin(t**2/2))]');
    expect(solves('Derivative(f(t), t) - t*g(t)', 'Derivative(g(t), t) - t*f(t)')).toBe(true);
  });
  it('variable coefficients that are not a multiple of a constant matrix', () => {
    // SymPy's form in terms of a particular solution x0(t), y0(t)
    expect(show(first2(dsolve(['Derivative(f(t), t) - 12*t*f(t) - 8*g(t)', 'Derivative(g(t), t) - 21*f(t) - 7*t*g(t)'].map((e) => parse(e)), [f(t), g(t)])))).toBe(
      'Eq(f(t), C1*x0(t) + C2*x0(t)*Integral(8*exp(Integral(7*t, t))*exp(Integral(12*t, t))/x0(t)**2, t))',
    );
    // a single equation that is not a differential equation
    expect(() => dsolve(['Derivative(f(t), t)**2 - g(t)', 'g(t)**2 - t'].map((e) => parse(e)), [f(t), g(t)])).toThrow(RangeError);
  });
  it('the unknown functions are those with derivatives', () => {
    // only f has a derivative, so one function for two equations
    expect(() => dsolve([parse('Derivative(f(t), t) - g(t)'), parse('Derivative(f(t), t) + f(t)')])).toThrow(RangeError);
  });
});

describe('systems of linear ODEs', () => {
  it('match SymPy dsolve', async () => {
    const { dsolve } = await import('../../src');
    const t = symbols('t')[0];
    const P = (s: string) => parse(s, { symbols: { t } } as never);
    const show = (eqs: string[]) => (dsolve(eqs.map(P)) as unknown[]).map((e) => sstr(e as never));
    expect(show(['Eq(Derivative(x(t), t), 2*x(t) + y(t))', 'Eq(Derivative(y(t), t), x(t) + 2*y(t))'])).toEqual(['Eq(x(t), -C1*exp(t) + C2*exp(3*t))', 'Eq(y(t), C1*exp(t) + C2*exp(3*t))']);
    expect(show(['Eq(Derivative(x(t), t), y(t))', 'Eq(Derivative(y(t), t), -x(t))'])).toEqual(['Eq(x(t), C1*sin(t) + C2*cos(t))', 'Eq(y(t), C1*cos(t) - C2*sin(t))']);
    expect(show(['Eq(Derivative(x(t), t), x(t) - 2*y(t))', 'Eq(Derivative(y(t), t), 2*x(t) + y(t))'])).toEqual(['Eq(x(t), -C1*exp(t)*sin(2*t) - C2*exp(t)*cos(2*t))', 'Eq(y(t), C1*exp(t)*cos(2*t) - C2*exp(t)*sin(2*t))']);
    expect(show(['Eq(Derivative(x(t), t), 2*x(t) + y(t))', 'Eq(Derivative(y(t), t), 2*y(t))'])).toEqual(['Eq(x(t), C1*exp(2*t) + C2*t*exp(2*t))', 'Eq(y(t), C2*exp(2*t))']);
    // inhomogeneous (variation of parameters); the solution satisfies the system
    const [ex, ey] = dsolve([P('Eq(Derivative(x(t), t), y(t) + exp(t))'), P('Eq(Derivative(y(t), t), x(t))')]) as never as { rhs: never }[];
    const { diff: d, simplify: simp, sub } = await import('../../src');
    expect(sstr(simp(sub(d(ex!.rhs, t), sub(ey!.rhs, P('-exp(t)')))))).toBe('0');
  });
});

describe('checkodesol', () => {
  // expected values from SymPy 1.14 (checkodesol doctests of sympy.solvers.ode.subscheck)
  const [x, t, C1, C2] = symbols('x t C1 C2');
  const f = Fn('f');
  const g = Fn('g');
  const X = Fn('x');
  const Y = Fn('y');
  const L = { f, g } as never;
  const P = (s: string): Expr => parse(s, { locals: L });
  const pair = ([ok, r]: [boolean, Expr | Expr[]]) => `(${ok ? 'True' : 'False'}, ${Array.isArray(r) ? `[${r.map((e) => sstr(e)).join(', ')}]` : sstr(r)})`;
  const show = (r: [boolean, Expr | Expr[]] | [boolean, Expr][]): string => (typeof r[0] === 'boolean' ? pair(r as [boolean, Expr | Expr[]]) : `[${(r as [boolean, Expr][]).map(pair).join(', ')}]`);

  it('checks one equation', () => {
    const fx = f(x!);
    expect(show(checkodesol(diff(fx, x!), Eq(fx, C1!)))).toBe('(True, 0)');
    expect(show(checkodesol(diff(fx, x!), C1!))).toBe('(True, 0)');
    expect(show(checkodesol(diff(fx, x!), x!))).toBe('(False, 1)');
    expect(show(checkodesol(diff(fx, x!, 2), P('x**2')))).toBe('(False, 2)');
    expect(show(checkodesol(P('Derivative(f(x), x) - f(x)'), Eq(P('C1*exp(x)'), fx)))).toBe('(True, 0)');
    expect(show(checkodesol(Eq(diff(fx, x!), fx), Eq(fx, P('C1*exp(x)'))))).toBe('(True, 0)');
    // SymPy: (False, Derivative(g(x), x)), the residual of the last of its methods; the residual of the substitution
    // (SymPy's first method, the only one ported) is its negative
    expect(show(checkodesol(P('Derivative(f(x), x) - Derivative(g(x), x)'), Eq(fx, C1!), fx))).toBe('(False, -Derivative(g(x), x))');
  });

  it('checks systems', () => {
    const eqs = [Eq(diff(f(x!), x!), f(x!)), Eq(diff(g(x!), x!), g(x!))];
    expect(show(checkodesol(eqs, [Eq(f(x!), P('C1*exp(x)')), Eq(g(x!), P('C2*exp(x)'))]))).toBe('(True, [0, 0])');
    expect(show(checkodesol([Eq(diff(f(x!), x!), 0)], Eq(f(x!), C1!)))).toBe('(True, [0])');
    expect(show(checkodesol(eqs, [Eq(f(x!), P('C1*exp(x)')), Eq(g(x!), P('C2*exp(2*x)'))]))).toBe('(False, [0, C2*exp(2*x)])');
    expect(show(checkodesol([Eq(diff(f(x!), x!), g(x!)), Eq(diff(g(x!), x!), neg(f(x!)))], [Eq(f(x!), P('sin(x)')), Eq(g(x!), P('cos(x)'))]))).toBe('(True, [0, 0])');
    const tt = { locals: { x: X, y: Y, C1, C2 }, symbols: { t } } as never;
    const eq2 = [parse('Eq(Derivative(x(t), t), x(t) + y(t) + 17)', tt), parse('Eq(Derivative(y(t), t), -2*x(t) + y(t) + 12)', tt)];
    const sol2 = [parse('Eq(x(t), (C1*sin(sqrt(2)*t) + C2*cos(sqrt(2)*t))*exp(t) - 5/3)', tt), parse('Eq(y(t), (sqrt(2)*C1*cos(sqrt(2)*t) - sqrt(2)*C2*sin(sqrt(2)*t))*exp(t) - 46/3)', tt)];
    expect(show(checkodesol(eq2, sol2))).toBe('(True, [0, 0])');
    // a solution that is a derivative of an unevaluated integral (SymPy's linodesolve output)
    const d = new Dummy('C1');
    expect(show(checkodesol([Eq(diff(f(x!), x!), P('exp(x)*f(x)/f(x) + 0*g(x)')), Eq(diff(g(x!), x!), g(x!))], [Eq(f(x!), add(new Integral([P('exp(x)'), x!]), d)), Eq(g(x!), P('C2*exp(x)'))]))).toBe('(True, [0, 0])');
  });

  it('rejects solutions it cannot use', () => {
    const fx = f(x!);
    expect(() => checkodesol(P('f(x) - g(x)'), Eq(fx, g(x!)))).toThrow('solutions should have one function only');
    expect(() => checkodesol([Eq(diff(fx, x!), fx)], [Eq(fx, g(x!))])).toThrow('solutions should have one function only');
    // SymPy: a solution not solved for f(x) is solved for it, or checked through its derivatives
    expect(show(checkodesol(diff(fx, x!), P('f(x) + g(x)')))).toBe('(False, -Derivative(f(x), x) - Derivative(g(x), x))');
    expect(show(checkodesol(diff(fx, x!), Eq(add(fx, x!), C1!)))).toBe('(False, -1)');
    // a system still needs explicit solutions; the function has one variable
    expect(() => checkodesol([Eq(diff(fx, x!), fx)], [Eq(add(fx, x!), C1!)])).toThrow(NotImplementedError);
    expect(() => checkodesol(diff(fx, x!), Eq(P('f(x, y)'), x!), P('f(x, y)'))).toThrow('func must be a function of one variable');
    // the two solutions of Eq(f(x)**2, x) each give a result
    expect(checkodesol(P('Derivative(f(x), x) - 1/(2*f(x))'), [Eq(P('f(x)**2'), x!)])).toEqual([[true, sj.S.Zero], [true, sj.S.Zero]]);
    expect(() => checkodesol([Eq(diff(fx, x!), fx), Eq(diff(g(x!), x!), g(x!))], [Eq(fx, C1!)])).toThrow('number of solutions provided does not match the number of equations');
    expect(checkodesol(diff(fx, x!), [Eq(fx, C1!)])).toEqual([[true, sj.S.Zero]]);
  });
});

// SymPy test_systems.py test_nonlinear_2eq_order1 (SymPy's flat list of the solution pairs)
describe('nonlinear systems of two first-order equations', () => {
  const X = Fn('x');
  const Y = Fn('y');
  const nl = (a: string, b: string) => show(dsolve([parse(a), parse(b)], [X(t), Y(t)]));
  const q = '(-1/(4*C2 + 4*t))';
  it('type 1: x\' = x**n*f, y\' = g*f', () => {
    expect(nl('Derivative(x(t), t) - x(t)*y(t)**3', 'Derivative(y(t), t) - y(t)**5')).toBe(
      `[Eq(x(t), C1*exp(${q}**(-1/4))), Eq(y(t), -${q}**(1/4)), Eq(x(t), C1*exp(-1/${q}**(1/4))), Eq(y(t), ${q}**(1/4)), Eq(x(t), C1*exp(-I/${q}**(1/4))), Eq(y(t), -I*${q}**(1/4)), Eq(x(t), C1*exp(I/${q}**(1/4))), Eq(y(t), I*${q}**(1/4))]`,
    );
    expect(nl('Derivative(x(t), t) - x(t)**2*y(t)**3', 'Derivative(y(t), t) - y(t)**5')).toBe(
      `[Eq(x(t), 1/(C1 - 1/${q}**(1/4))), Eq(y(t), -${q}**(1/4)), Eq(x(t), 1/(C1 + ${q}**(-1/4))), Eq(y(t), ${q}**(1/4)), Eq(x(t), 1/(C1 + I/${q}**(1/4))), Eq(y(t), -I*${q}**(1/4)), Eq(x(t), 1/(C1 - I/${q}**(1/4))), Eq(y(t), I*${q}**(1/4))]`,
    );
  });
  it('type 2: x\' = exp(n*x)*f, y\' = g*f', () => {
    expect(nl('Derivative(x(t), t) - exp(3*x(t))*y(t)**3', 'Derivative(y(t), t) - y(t)**5')).toBe(
      `[Eq(x(t), -log(C1 - 3/${q}**(1/4))/3), Eq(y(t), -${q}**(1/4)), Eq(x(t), -log(C1 + 3/${q}**(1/4))/3), Eq(y(t), ${q}**(1/4)), Eq(x(t), -log(C1 + 3*I/${q}**(1/4))/3), Eq(y(t), -I*${q}**(1/4)), Eq(x(t), -log(C1 - 3*I/${q}**(1/4))/3), Eq(y(t), I*${q}**(1/4))]`,
    );
  });
  it('type 4: separable f/g', () => {
    // SymPy: {Eq(x(t), -2*exp(C1)/(C2*exp(C1) + t - sin(2*t)/2)), Eq(y(t), -2/(C1 + t - sin(2*t)/2))}, which does
    // not satisfy the system (x/y must be constant): x comes from the first integral x = exp(C1)*y here
    expect(nl('Derivative(x(t), t) - x(t)*y(t)*sin(t)**2', 'Derivative(y(t), t) - y(t)**2*sin(t)**2')).toBe(
      '[Eq(x(t), exp(C1)/(C2 - t/2 + sin(t)*cos(t)/2)), Eq(y(t), 1/(C2 - t/2 + sin(t)*cos(t)/2))]',
    );
    const eqs = ['Derivative(x(t), t) - x(t)*y(t)*sin(t)**2', 'Derivative(y(t), t) - y(t)**2*sin(t)**2'].map((e) => parse(e));
    expect(solvesOdeSystem(eqs, t, dsolve(eqs, [X(t), Y(t)]) as Expr[])).toBe(true);
  });
  it('type 5: Clairaut systems', () => {
    // SymPy: {Eq(x(t), C1*C2 + C1*t), Eq(y(t), C2**2 + C2*t)}
    expect(nl('x(t) - t*Derivative(x(t), t) - Derivative(x(t), t)*Derivative(y(t), t)', 'y(t) - t*Derivative(y(t), t) - Derivative(y(t), t)**2')).toBe(
      '[Eq(x(t), C1*C2 + C1*t), Eq(y(t), C2**2 + C2*t)]',
    );
    // the other sign (SymPy does not finish on this system, whose functions it orders otherwise)
    expect(nl('-x(t) + t*Derivative(x(t), t) + Derivative(y(t), t)**2', '-y(t) + t*Derivative(y(t), t) + Derivative(x(t), t)**2')).toBe(
      '[Eq(x(t), C1*t + C2**2), Eq(y(t), C1**2 + C2*t)]',
    );
  });
  it('other systems', () => {
    // SymPy: NotImplementedError; x' + y' is not of the form x' = f(x, y, t)
    expect(nl('Derivative(x(t), t) + Derivative(y(t), t) - y(t)**2', 'Derivative(y(t), t) - y(t)**2')).toBe('[Eq(x(t), C2), Eq(y(t), -1/(C1 + t))]');
    // SymPy returns three quadratures. One quadrature plus two shared algebraic invariants
    // keeps the phase constants consistent and represents all four square-root branches.
    const Z = Fn('z');
    for (const timeFactor of ['1', 'sin(t)']) {
      const velocities = [`-y(t)*z(t)*${timeFactor}/2`, `x(t)*z(t)*${timeFactor}/3`, `x(t)*y(t)*${timeFactor}/5`].map((e) => parse(e));
      const fs = [X(t), Y(t), Z(t)];
      const solutions = systemFamilies(dsolve(fs.map((f, i) => sub(diff(f, t), at(velocities, i))), fs));
      expect(solutions).toHaveLength(4);
      expect(constantCount(String(solutions))).toBe(3);
      checkRelations(solutions, fs, velocities);
    }
  });
  it('type 3: an autonomous power system, including its zero-invariant family', () => {
    const eqs = ['Derivative(x(t), t) - y(t)*x(t)', 'Derivative(y(t), t) - x(t)**3'].map((e) => parse(e));
    const families = systemFamilies(dsolve(eqs, [X(t), Y(t)]));
    expect(families).toHaveLength(2);
    expect(constantCount(String(families[0]))).toBe(2);
    expect(constantCount(String(families[1]))).toBe(1);
    checkRelations(families, [X(t), Y(t)], ['y(t)*x(t)', 'x(t)**3'].map((e) => parse(e)));
  });
  it('uses an orbit quadrature for a noninteger power without assuming a power identity', () => {
    const fs = [X(t), Y(t)];
    const rhs = ['x(t)*y(t)', 'sqrt(x(t))'].map((e) => parse(e));
    const families = systemFamilies(dsolve(fs.map((f, i) => sub(diff(f, t), at(rhs, i))), fs));
    checkRelations(families, fs, rhs);
  });
  it('keeps input parameters distinct from new integration constants', () => {
    const two = [X(t), Y(t)];
    const velocities = ['C1*x(t)*y(t)', 'x(t)**3'].map((e) => parse(e));
    const result = systemFamilies(dsolve(two.map((f, i) => sub(diff(f, t), at(velocities, i))), two));
    expect([...at(result, 0).flatMap((r) => [...r.freeSymbols()])].map(String)).toContain('C1');
    expect(constantCount(String(at(result, 0)))).toBe(3); // one parameter and two integration constants
    checkRelations(result, two, velocities);
    const three = [...two, Fn('z')(t)];
    const rhs = ['C1*y(t)*z(t)', '2*x(t)*z(t)', '3*x(t)*y(t)'].map((e) => parse(e));
    const families = systemFamilies(dsolve(three.map((f, i) => sub(diff(f, t), at(rhs, i))), three));
    expect(constantCount(String(at(families, 0)))).toBe(4);
    checkRelations(families, three, rhs);
  });
  it('uses the second orbit coordinate when its time equation is invertible', () => {
    const fs = [X(t), Y(t)];
    const rhs = ['y(t)*(x(t)+y(t))', 'y(t)'].map((e) => parse(e));
    const result = systemFamilies(dsolve(fs.map((f, i) => sub(diff(f, t), at(rhs, i))), fs));
    // Integrating dx/dy=x+y gives x=C1*exp(y)-y-1 and y=C2*exp(t).
    expect(constantCount(String(result))).toBe(2);
    checkRelations(result, fs, rhs);
  });
  it('keeps the time quadrature when the orbit cannot be inverted in the first coordinate', () => {
    const fs = [X(t), Y(t)];
    const rhs = ['x(t)+y(t)', '(x(t)+y(t))*(y(t)+log(y(t)))'].map((e) => parse(e));
    const result = systemFamilies(dsolve(fs.map((f, i) => sub(diff(f, t), at(rhs, i))), fs));
    expect(constantCount(String(result))).toBe(2);
    checkRelations(result, fs, rhs);
  });
  it.each([
    ['Derivative(x(t),t)**2-y(t)*z(t)', 'Derivative(y(t),t)-x(t)*z(t)', 'Derivative(z(t),t)-x(t)*y(t)'],
    ['Derivative(x(t),t)+Derivative(y(t),t)-y(t)*z(t)', '2*Derivative(x(t),t)+2*Derivative(y(t),t)-x(t)*z(t)', 'Derivative(z(t),t)-x(t)*y(t)'],
    ['Derivative(x(t),t)-y(t)**2-z(t)', 'Derivative(y(t),t)-x(t)*z(t)', 'Derivative(z(t),t)-x(t)*y(t)'],
    ['Derivative(x(t),t)-y(t)*z(t)', 'Derivative(y(t),t)-t*x(t)*z(t)', 'Derivative(z(t),t)-x(t)*y(t)'],
  ])('does not apply the Euler formula to an unsupported system: %s', (...equations) => {
    // These systems do not meet the Euler reduction's hypotheses. An unsupported
    // valid system raises NotImplementedError, never a malformed solution.
    expect(() => dsolve(equations.map((e) => parse(e)), [X(t), Y(t), Fn('z')(t)])).toThrow(NotImplementedError);
  });
  it('reports an unsupported coupled nonlinear system of four functions', () => {
    const fs = [X(t), Y(t), Fn('z')(t), Fn('w')(t)];
    const rhs = ['y(t)*z(t)', 'z(t)*w(t)', 'w(t)*x(t)', 'x(t)*y(t)'].map((e) => parse(e));
    expect(() => dsolve(fs.map((f, i) => sub(diff(f, t), at(rhs, i))), fs)).toThrow(NotImplementedError);
  });
});


describe('sub_func_doit and checksysodesol (SymPy 1.14)', () => {
  it('substitutes a function and its derivatives', () => {
    const x = sj.symbol('x');
    const y = sj.SymFunction('y');
    expect(sj.str(sj.subFuncDoit(sj.sub(sj.mul(3, sj.Derivative(y(x), x)), 1), y(x), x))).toBe('2');
    const t = sj.symbol('t');
    const [f, g] = [sj.SymFunction('f'), sj.SymFunction('g')];
    const eqs = [sj.Eq(sj.Derivative(f(t), t), g(t)), sj.Eq(sj.Derivative(g(t), t), sj.mul(-1, f(t)))];
    const sols = [sj.Eq(f(t), sj.sin(t)), sj.Eq(g(t), sj.cos(t))];
    expect(sj.checksysodesol(eqs, sols).map(String)).toEqual(['true', '0,0']);
  });
});

it('exposes all system families and applies initial conditions', () => {
  const ft = f(t) as sj.UndefFn, gt = g(t) as sj.UndefFn;
  const equations = [Eq(diff(ft,t),gt), Eq(diff(gt,t),ft)];
  const family = sj.dsolveSystem(equations);
  expect(family).toHaveLength(1);
  expect(solvesOdeSystem(equations,t,family[0]!)).toBe(true);
  const initial = sj.dsolveSystem(equations,[ft,gt],t,new Map([[f(0),1],[g(0),0]]));
  expect(initial[0]!.map(String)).toEqual(['Eq(f(t), exp(t)/2 + exp(-t)/2)','Eq(g(t), exp(t)/2 - exp(-t)/2)']);
  expect(() => sj.dsolveSystem(equations,[ft,gt],new sj.Sym('q'))).toThrow(RangeError);
  // SymPy raises ValueError for equations that are not a list
  expect(() => Reflect.apply(sj.dsolveSystem, undefined, [sj.S.One])).toThrow(RangeError);
  expect(String(sj.dsolve(equations,[ft,gt],{ics:[[f(0),1],[g(0),0]]}))).toBe(String(initial[0]));
});
it('canonicalizes linear and nonlinear systems by their highest derivatives', () => {
  const ft = f(t) as sj.UndefFn, gt = g(t) as sj.UndefFn;
  const equations = [parse('Derivative(f(t),t) - 7*f(t) - 12*g(t)'),parse('Derivative(g(t),t)+g(t)-20*f(t)')];
  expect(sj.canonicalOdes(equations,[ft,gt],t).map((row) => row.map(String))).toEqual([['Eq(Derivative(f(t), t), 7*f(t) + 12*g(t))','Eq(Derivative(g(t), t), 20*f(t) - g(t))']]);
  const nonlinear = [parse('Derivative(f(t),t)**2-2*Derivative(f(t),t)-3'),parse('Derivative(g(t),t)-f(t)')];
  expect(sj.canonicalOdes(nonlinear,[ft,gt],t)).toHaveLength(2);
  expect(() => sj.canonicalOdes([ft],[ft],t)).toThrow(RangeError);
  expect(() => sj.canonicalOdes([new sj.Derivative([ft,new sj.Sym('q'),sj.S.One])],[ft],t)).toThrow(RangeError);
});
it('classifies commuting linear systems and validates their dimensions', () => {
  const A = sj.Matrix.of([[1,1],[2,3]]), B = sj.Matrix.col(1,1);
  const variable = sj.Matrix.of([[1,t],[sj.neg(t),1]]);
  expect(sj.linodesolveType(A,t).get('type_of_equation')).toBe('type1');
  expect(sj.linodesolveType(A,t).get('antiderivative')).toBe(sj.NoMatch);
  expect(sj.linodesolveType(A,t,B).get('type_of_equation')).toBe('type2');
  expect(sj.linodesolveType(variable,t).get('type_of_equation')).toBe('type3');
  expect(sj.linodesolveType(variable,t,B).get('type_of_equation')).toBe('type4');
  expect(String(sj.linodesolveType(variable,t).get('antiderivative'))).toBe('Matrix([[t, t**2/2], [-t**2/2, t]])');
  expect(sj.linodesolveType(A,t,sj.Matrix.col(0,0)).get('type_of_equation')).toBe('type1');
  expect(() => sj.linodesolveType(sj.Matrix.col(1,2),t)).toThrow(RangeError);
  expect(() => sj.linodesolveType(A,t,sj.Matrix.col(1))).toThrow(RangeError);
  expect(() => sj.linodesolveType(A,t,A)).toThrow(RangeError);
  expect(() => sj.linodesolveType(sj.Matrix.of([[t,1],[0,0]]),t)).toThrow(NotImplementedError);
});

it('extracts all derivative matrices with the leading-order sign convention', () => {
  const x = new sj.Sym('x'), f = new sj.UndefFn('f', [x]);
  const d = new sj.Derivative([f, x, sj.S.One]);
  const [matrices, rhs] = sj.linearOdeToMatrix([sj.Eq(d, sj.add(f, 2))], [f], x, 1);
  expect(matrices.map(String)).toEqual(['Matrix([[1]])', 'Matrix([[1]])']);
  expect(String(rhs)).toBe('Matrix([[2]])');
  expect(() => sj.linearOdeToMatrix([d], [f], x, 0)).toThrow(sj.ODEOrderError);
  expect(() => sj.linearOdeToMatrix([sj.pow(f, 2)], [f], x, 0)).toThrow(sj.ODENonlinearError);
  expect(() => sj.linearOdeToMatrix([f], [f], x, -1)).toThrow(RangeError);
  expect(() => sj.linearOdeToMatrix([f], [f], x, 0.5)).toThrow(RangeError);
});

import { readFileSync } from 'node:fs';
import { runTestCase } from '../../../../tools/sympy-corpus/unittest-harness';
import type { TestCase } from '../../../../tools/sympy-corpus/unittest-harness';
const matrixCases: TestCase[] = JSON.parse(readFileSync(new URL('../../../../tools/sympy-corpus/unittest/solvers.json', import.meta.url), 'utf8'));
for (const [i, c] of matrixCases.filter((c) => c.fn === 'linear_ode_to_matrix' || (c.fn === 'matrix_exp' && c.raises === undefined) || (c.fn === 'checksysodesol' && (c.line === 203 || c.line === 2490)) || (c.module.endsWith('test_systems') && [1607,1639,1690,1721,1876,1902,2233,2345].includes(c.line) && ['dsolve', 'dsolve_system'].includes(c.fn)) || (c.fn === 'checkodesol' && c.test === 'test_2nd_nonlinear_autonomous_conserved_integral')).entries()) {
  it(`${c.test}:${c.line} (${i})`, () => expect(['pass', 'equivalent']).toContain(runTestCase(c).status), 120_000);
}

it('handles symbolic Jordan blocks and a triangular symbolic matrix', () => {
  for (const rhs of [['a*f(t)+g(t)','a*g(t)'],['a*f(t)','f(t)+b*g(t)']]) {
    const fs = [f(t),g(t)];
    const eqs = fs.map((v,i) => sj.sub(diff(v,t),parse(at(rhs,i))));
    expect(solvesOdeSystem(eqs,t,at(sj.dsolveSystem(eqs),0))).toBe(true);
  }
  expect(() => sj.dsolveSystem([parse('Derivative(f(t,x),t)')])).toThrow(RangeError);
  expect(() => sj.dsolveSystem([parse('Derivative(f(t),x)')])).toThrow(RangeError);
  expect(() => sj.odeMatrixExp(sj.Matrix.of([[t]]),t)).toThrow(RangeError);
  expect(() => sj.odeMatrixExp(sj.Matrix.col(1,2),t)).toThrow(RangeError);
  expect(String(sj.odeMatrixExp(sj.Matrix.of([[2]]),t).get(0,0))).toBe('exp(2*t)');
});

it('checks the derivative of an implicit quadrature and the order of a Taylor residual', () => {
  const u = new sj.Sym('u'), ft = f(t);
  const velocity = diff(ft, t);
  expect(checkodesol(sub(velocity, 1), Eq(new Integral([sj.S.One,u,ft]),t))[0]).toBe(true);
  // SymPy: (False, 1 - f(t)) from the derivative of the implicit solution
  const [ok, residual] = checkodesol(velocity, Eq(new Integral([t,u,ft]),t)) as [boolean, sj.Expr];
  expect([ok, String(residual)]).toEqual([false, '1 - f(t)']);
  const remainder = new sj.Order([sj.pow(t,4),t,sj.S.Zero]);
  expect(checkodesol(sub(velocity,1),Eq(ft,add(t,remainder)))[0]).toBe(true);
});

it('reduces mixed orders without reusing an existing function name', () => {
  const ft = new UndefFn('f',[t]), other = new UndefFn('f_1',[t]);
  const equations = [sub(diff(ft,t,2),other),sub(diff(other,t),diff(ft,t))];
  const family = at(sj.dsolveSystem(equations,[ft,other]),0);
  expect(sj.checksysodesol(equations,family)[0]).toBe(true);
});

it('rejects a component without distinct derivative owners', () => {
  const ft = f(t), gt = g(t);
  const derivative = diff(ft,t);
  expect(() => sj.dsolveSystem([sub(derivative,sj.mul(ft,gt)),sub(derivative,sj.pow(gt,2))],
    [new UndefFn('f',[t]),new UndefFn('g',[t])])).toThrow();
});

it('keeps forcing in quadrature when requested for a variable matrix', () => {
  const ft = f(t), gt = g(t);
  const eqs = [sub(diff(ft,t),add(sj.mul(t,gt),1)),sub(diff(gt,t),sj.mul(t,ft))];
  for (const simplify of [false,true]) {
    const sol = at(sj.dsolveSystem(eqs,undefined,t,undefined,{ simplify, doit: false }),0);
    expect(String(sol)).toContain('Integral(');
  }
});

it('falls back when second-order modal reduction does not apply', () => {
  const ft = f(t), gt = g(t);
  for (const [a,b] of [['t*f(t)','t**2*g(t)'],['t**3*f(t)','t**3*g(t)']] as const) {
    const eqs = [sub(diff(ft,t,2),parse(a)),sub(diff(gt,t,2),parse(b))];
    expect(String(sj.dsolveSystem(eqs))).toContain('O(t**6)');
  }
  const defective = [sub(diff(ft,t,2),parse('t*(f(t)+g(t))')),sub(diff(gt,t,2),parse('t*g(t)'))];
  expect(() => sj.dsolveSystem(defective)).toThrow(NotImplementedError);
});

it('solves a forced triangular system with noncommuting coefficient matrices', () => {
  const equations = ['Derivative(f(t),t)-f(t)-1','Derivative(g(t),t)-t*g(t)-t**2*f(t)'].map((e) => parse(e));
  expect(at(sj.dsolveSystem(equations),0)).toHaveLength(2);
});

it('handles a constant diagonal matrix with independent symbolic eigenvalues', () => {
  const equations = ['Derivative(f(t),t)-a*f(t)','Derivative(g(t),t)-b*g(t)','Derivative(h(t),t)-c*h(t)'].map((e) => parse(e));
  const sol = at(sj.dsolveSystem(equations),0);
  expect(sj.checksysodesol(equations,sol)[0]).toBe(true);
});

it('checks explicit solutions with constant-order error terms', () => {
  const ft = f(t);
  expect(checkodesol(diff(ft,t), Eq(ft,new sj.Order([sj.S.One])))[0]).toBe(true);
});

it('uses the scalar solver for higher-order and nonlinear triangular components', () => {
  for (const first of ['Derivative(f(t),t)**2-1','Derivative(f(t),t,2)-f(t)']) {
    const equations = [first,'Derivative(g(t),t)-f(t)**2-g(t)'].map((e) => parse(e));
    expect(at(sj.dsolveSystem(equations,undefined,t,undefined,{doit:false}),0)).toHaveLength(2);
  }
});

it('preserves unevaluated forcing in a constant-coefficient system', () => {
  const equations = ['Derivative(f(t),t)-f(t)-t','Derivative(g(t),t)-f(t)'].map((e) => parse(e));
  const solution = at(sj.dsolveSystem(equations,undefined,t,undefined,{doit:false,simplify:false}),0);
  expect(String(solution)).toContain('Integral');
});

it.each([
  [['f(t) + 1', '2*g(t) - 3'], ['C1*exp(t) - 1', 'C2*exp(2*t) + 3/2']],
  [['a*f(t)', '2*a*g(t)', '3*a*h(t)'], ['C1*exp(a*t)', 'C2*exp(2*a*t)', 'C3*exp(3*a*t)']],
  [['f(t) + a*g(t)', '2*g(t)'], ['a*C1*exp(t) + a*C2*exp(2*t)', 'C2*exp(2*t)']],
])('solves the constant coefficient system with velocities %s', (rhs, expected) => {
  const fs = ['f', 'g', 'h'].slice(0, rhs.length).map((name) => new UndefFn(name, [t]));
  const eqs = fs.map((v, i) => sub(diff(v, t), parse(at(rhs, i))));
  const family = at(sj.dsolveSystem(eqs, fs), 0);
  expect(family).toEqual(fs.map((v, i) => Eq(v, parse(at(expected, i)))));
});

it.each([0, 1])('solves a constant acceleration equation with forcing %i', (forcing) => {
  const ft = new UndefFn('f', [t]), eq = diff(ft, t, 2).sub(ft).sub(forcing);
  expect(sj.dsolveSystem([eq], [ft])).toEqual([[Eq(ft, parse('C1*exp(-t) + C2*exp(t)').sub(forcing))]]);
});

// expected values from SymPy 1.14 dsolve
describe('linodesolve with matrix_exp_jordan_form, constant_renumber and simpsol', () => {
  it('a repeated conjugate pair gives the real block of a Jordan chain', () => {
    const ps = (s: string) => sj.parseExpr(s);
    expect(String(dsolve([ps('Eq(Derivative(f(t), t), g(t) + h(t))'), ps('Eq(Derivative(g(t), t), -f(t) + k(t))'), ps('Eq(Derivative(h(t), t), k(t))'), ps('Eq(Derivative(k(t), t), -h(t))')]))).toBe(
      'Eq(f(t), C1*t*sin(t) + C2*t*cos(t) + C3*sin(t) + C4*cos(t)),Eq(g(t), C1*t*cos(t) - C2*t*sin(t) + C3*cos(t) - C4*sin(t)),Eq(h(t), C1*sin(t) + C2*cos(t)),Eq(k(t), C1*cos(t) - C2*sin(t))',
    );
  });
  it('a symbolic multiple of a Jordan matrix and a symbolic constant forcing', () => {
    const ps = (s: string) => sj.parseExpr(s);
    expect(String(dsolve([ps('Eq(Derivative(f(t), t), a*f(t) + a*g(t))'), ps('Eq(Derivative(g(t), t), a*g(t) + a*h(t))'), ps('Eq(Derivative(h(t), t), a*h(t))')]))).toBe(
      'Eq(f(t), C1*exp(a*t) + C2*a*t*exp(a*t) + C3*a**2*t**2*exp(a*t)/2),Eq(g(t), C2*exp(a*t) + C3*a*t*exp(a*t)),Eq(h(t), C3*exp(a*t))',
    );
    // SymPy keeps Piecewise((-exp(-a*t)/a, Ne(a, 0)), (t, True))*exp(a*t) for the forcing
    expect(String(dsolve([ps('Eq(Derivative(f(t), t), a*f(t) + 1)'), ps('Eq(Derivative(g(t), t), a*g(t) + 2)')]))).toBe('Eq(f(t), C1*exp(a*t) - 1/a),Eq(g(t), C2*exp(a*t) - 2/a)');
  });
  it('simpsol collects on the dependence and then on the constants', () => {
    const [C1, C2] = symbols('C1 C2');
    const simp = (rhs: string, wrt2?: readonly Expr[], evaluate = true) => String(simpsol([Eq(f(t), parse(rhs))], [t], wrt2, evaluate));
    expect(simp('C1*(2*t + 2)*exp(t)/(t + 1) + C2*t', [C1, C2])).toBe('Eq(f(t), 2*C1*exp(t) + C2*t)');
    expect(simp('C1*t*exp(t)/(t*exp(t) + exp(t)) + C2*exp(t)', [C1, C2])).toBe('Eq(f(t), C1*t/(t + 1) + C2*exp(t))');
    expect(simp('C1*exp(t) + C2*exp(t)', [C1, C2])).toBe('Eq(f(t), (C1 + C2)*exp(t))');
    expect(simp('C1*Integral(exp(t), t) + C2', [C1, C2])).toBe('Eq(f(t), C1*exp(t) + C2)');
    expect(simp('C1*exp(t)', undefined, false)).toBe('Eq(f(t), C1*exp(t))');
  });
});

describe('the other linear solvers of dsolve systems', () => {
  const ps = (s: string) => sj.parseExpr(s);
  it('variation of parameters for a symbolic coefficient', () => {
    // SymPy: Piecewise((-t*exp(-a*t)/a - exp(-a*t)/a**2, Ne(a**2, 0)), (t**2/2, True))*exp(a*t), the same function
    expect(String(dsolve([ps('Eq(Derivative(f(t), t), a*f(t) + t)'), ps('Eq(Derivative(g(t), t), a*g(t))')]))).toBe(
      'Eq(f(t), C1*exp(a*t) + Piecewise((-t/a - 1/a**2, Ne(a, 0)), (t**2*exp(a*t)/2, True))),Eq(g(t), C2*exp(a*t))',
    );
  });
  it('keeps the solution unsimplified on request', () => {
    const eqs = [ps('Eq(Derivative(f(t), t), a*f(t) + a*g(t))'), ps('Eq(Derivative(g(t), t), a*g(t) + a*h(t))'), ps('Eq(Derivative(h(t), t), a*h(t))')];
    expect(String(sj.dsolveSystem(eqs, undefined, t, undefined, { simplify: false }))).toBe(
      'Eq(f(t), (C1 + C2*a*t + C3*a**2*t**2/2)*exp(a*t)),Eq(g(t), (C2 + C3*a*t)*exp(a*t)),Eq(h(t), C3*exp(a*t))',
    );
  });
  it('the default hint raises NotImplementedError when no method applies', () => {
    expect(() => dsolve(ps('Derivative(f(x), x, 3)**3 + f(x)**4 + sin(x)'), undefined, { hint: 'default' })).toThrow(NotImplementedError);
  });
});

it('variation of parameters keeps its integral form unsimplified on request', () => {
  const ps = (s: string) => sj.parseExpr(s);
  expect(String(sj.dsolveSystem([ps('Eq(Derivative(f(t), t), a*f(t) + t)'), ps('Eq(Derivative(g(t), t), a*g(t))')], undefined, t, undefined, { simplify: false }))).toBe(
    'Eq(f(t), (C1 + Piecewise(((-t/a - 1/a**2)*exp(-a*t), Ne(a, 0)), (t**2/2, True)))*exp(a*t)),Eq(g(t), C2*exp(a*t))',
  );
});

describe('checkodesol with sets and complex residuals', () => {
  const [x] = symbols('x');
  const f = Fn('f');
  const fx = f(x!);
  const P = (s: string): Expr => parse(s, { locals: { f } as never });
  it('takes the empty set and rejects other sets', () => {
    expect(checkodesol(diff(fx, x!), sj.EmptySet)).toBe(sj.EmptySet);
    expect(() => checkodesol(diff(fx, x!), sj.Interval.of(0, 1))).toThrow(NotImplementedError);
  });
  it('keeps a residual with I that does not cancel through exp', () => {
    const [ok, r] = checkodesol(P('Derivative(f(x), x) - f(x)'), Eq(fx, P('I*sin(x)'))) as [boolean, Expr];
    expect(ok).toBe(false);
    expect(sstr(r)).toBe('sqrt(2)*I*cos(x + pi/4)');
  });
});
