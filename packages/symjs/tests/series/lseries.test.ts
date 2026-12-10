// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/series/lseries.ts.
// Orders, leading terms and the remaining series helpers. Expected values are those of SymPy 1.14.

import inverseLeadingCases from './inverse-leading-cases.json';
import { describe, expect, it } from 'vitest';
import * as sj from '../../src';
import { Sym, parse } from '../../src';
import { Expr } from '../../src/core/nodes';
import { NoMatchResult } from '../../src/core/truth';

// Remaining branches of the limit, series and summation code. Expected values are the str() forms printed by SymPy 1.14
// (p is a positive, q a negative and r a real symbol).

const syms = [new Sym('p', { positive: true }), new Sym('q', { negative: true }), new Sym('r', { real: true })];
const P = (s: string) => parse(s, { symbols: syms });
const V = (s: string): Sym => {
  const v = P(s);
  if (!(v instanceof Sym)) throw new TypeError(s);
  return v;
};
const [x, y, z, n, k, a, b, c, m, t] = [V('x'), V('y'), V('z'), V('n'), V('k'), V('a'), V('b'), V('c'), V('m'), V('t')];
const [pp, qq, rr] = [V('p'), V('q'), V('r')];
const show = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(show).join(', ')}]` : v === undefined ? 'None' : v instanceof Expr || v instanceof NoMatchResult ? v.toString() : typeof v === 'string' ? v : JSON.stringify(v);
const pw = (e: unknown): sj.Piecewise => {
  if (!(e instanceof sj.Piecewise)) throw new TypeError('a Piecewise expected');
  return e;
};
/** The result, or the class name and message of what it throws. */
const run = (f: () => unknown): string => {
  try {
    return show(f());
  } catch (e) {
    return e instanceof Error ? `ERR ${e.constructor.name}: ${e.message}` : 'ERR';
  }
};
const conc = (e: unknown): sj.Concrete => {
  if (!(e instanceof sj.Concrete)) throw new TypeError('a Sum or Product expected');
  return e;
};
const conv = (e: unknown) => sj.isConvergent(conc(e));
const aconv = (e: unknown) => sj.isAbsolutelyConvergent(conc(e));
const moo = P('-oo');
void [x, y, z, n, k, a, b, c, m, t, pp, qq, rr, conv, aconv, moo, pw];

describe('results equal SymPy 1.14', () => {
  const cases: [string, () => unknown, string][] = [
    ["(() => { const it = sj.lseries(P('sqrt(x)*(1 + x)'), x, 0, '-'); const o = []; for (const u of it) { o.push(u); if (o.length >= 2) break; } return o; })()", () => (() => { const it = sj.lseries(P('sqrt(x)*(1 + x)'), x, 0, '-'); const o = []; for (const u of it) { o.push(u); if (o.length >= 2) break; } return o; })(), "[I*sqrt(-x), -I*(-x)**(3/2)]"],
  ];
  it.each(cases)('%s', (_label, f, expected) => {
    expect(run(f)).toBe(expected);
  });
});

// Series, orders and leading terms (series/series.ts, series/more.ts, series/puiseux.ts). Expected values are the str() forms printed by SymPy 1.14
// (p is a positive, q a negative and r a real symbol).

describe('results equal SymPy 1.14', () => {
  const cases: [string, () => unknown, string][] = [
    ["[...sj.lseries(P('x**2 + x'), x, 1)]", () => [...sj.lseries(P('x**2 + x'), x, 1)], "[2, 3*x - 3, (x - 1)**2]"],
    ["(() => { const it = sj.lseries(P('sin(x)'), x); const o = []; for (const u of it) { o.push(u); if (o.length >= 5) break; } return o; })()", () => (() => { const it = sj.lseries(P('sin(x)'), x); const o = []; for (const u of it) { o.push(u); if (o.length >= 5) break; } return o; })(), "[x, -x**3/6, x**5/120, -x**7/5040, x**9/362880]"],
    ["(() => { const it = sj.lseries(P('1/(1 - x)'), x, 0, '-'); const o = []; for (const u of it) { o.push(u); if (o.length >= 4) break; } return o; })()", () => (() => { const it = sj.lseries(P('1/(1 - x)'), x, 0, '-'); const o = []; for (const u of it) { o.push(u); if (o.length >= 4) break; } return o; })(), "[1, x, x**2, x**3]"],
    ["sj.dir(P('sqrt(x)'), x, 1)", () => sj.dir(P('sqrt(x)'), x, 1), "1/2"],
    ["sj.dir(P('x*log(x)'), x, 1)", () => sj.dir(P('x*log(x)'), x, 1), "-oo"],
    ["sj.dir(P('sin(x)/x - 1'), x, 1)", () => sj.dir(P('sin(x)/x - 1'), x, 1), "-1/3"],
    ["sj.dir(P('x**2 + x**3'), x, -1)", () => sj.dir(P('x**2 + x**3'), x, -1), "2"],
    ["sj.dir(P('0'), x, 1)", () => sj.dir(P('0'), x, 1), "0"],
    ["sj.dir(P('x**(3/2)*log(x)'), x, 1)", () => sj.dir(P('x**(3/2)*log(x)'), x, 1), "-oo"],
  ];
  it.each(cases)('%s', (_label, f, expected) => {
    expect(run(f)).toBe(expected);
  });
});

describe('results that differ from SymPy 1.14', () => {
  // [call, symjs result, SymPy 1.14 result]
  const cases: [string, () => unknown, string, string][] = [
    // SymPy 1.14 raises AttributeError for a polynomial
    ["[...sj.lseries(P('x**2'), x)]", () => [...sj.lseries(P('x**2'), x)], "[x**2]", "ERR AttributeError"],
    // AccumBounds are not implemented
    ["sj.dir(P('sqrt(x)*(2 + sin(1/x))'), x, 1)", () => sj.dir(P('sqrt(x)*(2 + sin(1/x))'), x, 1), "Limit((sin(1/x) + 2)/(2*sqrt(x)) - cos(1/x)/x**(3/2), x, 0, dir='+')", "oo*sign(AccumBounds(-1, 1))"],
  ];
  it.each(cases)('%s', (_label, f, expected) => {
    expect(run(f)).toBe(expected);
  });
});

describe('dir when the leading term of a derivative is not found', () => {
  it('takes the limit of the derivative', () => {
    // the derivative is zoo at 0 and gamma(1/x) has an essential singularity there, so the leading term
    // is not found and the limit is taken. Deliberate difference: SymPy evaluates gamma(1/x) at x = 0 and
    // returns zoo*gamma(zoo)*polygamma(0, zoo) + zoo*gamma(zoo) (and zoo*gamma(zoo)*polygamma(0, zoo) + zoo),
    // which is not a direction; the derivatives tend to oo (and -oo) as x -> 0+
    expect(sj.dir(P('log(x)*gamma(1/x)'), x, 1).toString()).toBe('oo');
    expect(sj.dir(P('1/x + gamma(1/x)'), x, 1).toString()).toBe('-oo');
  });
  it('takes the limit when the derivative has a power with an irrational exponent', () => {
    // the expansion of x**sqrt(2) is not found (SymPy 1.14 gives the same limits)
    expect(sj.dir(P('log(x) + x**sqrt(2)'), x, 1).toString()).toBe('oo');
    expect(sj.dir(P('x*log(x) + x**(1 + sqrt(2))'), x, 1).toString()).toBe('-oo');
  });
});

describe('leading terms that depend on the direction (SymPy test_integers, test_trigonometric, test_hyperbolic)', () => {
  const x = new Sym('x');
  const b = sj.symbol('b', { positive: true });
  const lt = (e: string | sj.Expr, cdir?: number): string => sj.sstr(sj.asLeadingTerm(typeof e === 'string' ? parse(e) : e, x, cdir === undefined ? {} : { cdir }));

  it('takes floor and ceiling next to an integer value from the side of approach', () => {
    expect(lt('floor((x**3 + x)/(x**2 - x))', 1)).toBe('-2');
    expect(lt('ceiling((x**3 + x)/(x**2 - x))', -1)).toBe('0');
    expect(lt('floor(sin(x)/x)', 1)).toBe('0');
    expect(lt('floor(sin(x)/x)', -1)).toBe('0');
    expect(lt('ceiling((cos(x) - 1)/x)', 1)).toBe('0');
    expect(lt('ceiling((cos(x) - 1)/x)', -1)).toBe('1');
    expect(lt(sj.floor(sj.mul(x, sj.pow(b, -1))), -1)).toBe('-1');
    expect(lt(sj.floor(sj.mul(x, sj.pow(b, -1))))).toBe('0');
    expect(lt('floor(x + 1/2)')).toBe('0');
    expect(() => lt('floor(1/x)')).toThrow();
    expect(() => lt(sj.floor(sj.mul(x, new Sym('c'))))).toThrow(sj.NotImplementedError);
  });

  it('takes frac from the side of approach', () => {
    expect(lt('frac(x)', -1)).toBe('1');
    expect(lt('frac(x)')).toBe('x');
    expect(lt('frac(-2*x + 1)', 1)).toBe('1');
    expect(lt('frac(-2*x + 1)', -1)).toBe('-2*x');
    expect(lt('frac(sin(x) + 5)', 1)).toBe('x');
    expect(lt('frac(x + 1/2)')).toBe('1/2');
    expect(lt('frac(1/x)')).toBe('AccumBounds(0, 1)');
    expect(lt(sj.frac(sj.mul(x, new Sym('c'))))).toBe('c*x');
    expect(lt(sj.frac(sj.add(x, new Sym('c'))))).toBe('frac(c)');
    expect(lt('frac(sin(x)/x)')).toBe('1');
  });

  it('gives the accumulation intervals and limits of functions of an infinite argument', () => {
    expect(lt('sin(1/x)')).toBe('AccumBounds(-1, 1)');
    expect(lt('tan(1/x)')).toBe('AccumBounds(-oo, oo)');
    expect(lt('sinh(1/x)')).toBe('sinh(1/x)');
    expect(lt('atan(1/x)', 1)).toBe('pi/2');
    expect(lt('atan(1/x)', -1)).toBe('-pi/2');
    expect(lt('atanh(1/x)', 1)).toBe('-I*pi/2');
    expect(lt('atanh(1/x)', -1)).toBe('I*pi/2');
    expect(lt('asec(1/x)')).toBe('pi/2');
    expect(lt('asech(1/x)', 1)).toBe('I*pi/2');
    expect(lt('acot(1/x)')).toBe('x');
    expect(lt('acsc(1/x)')).toBe('x');
    expect(lt('sin(x)')).toBe('x');
    expect(lt('cosh(x)')).toBe('1');
    expect(lt('atan(x)')).toBe('x');
    expect(lt('atanh(x)')).toBe('x');
    expect(lt('asec(x + 2)')).toBe(sj.sstr(sj.asec(2)));
    expect(lt('asech(x + 1/2)')).toBe(sj.sstr(sj.asech(sj.Rational.of(1n, 2n))));
    expect(lt('acot(x + 1)')).toBe('pi/4');
  });
});


describe('inverse function leading terms on both sides of their cuts (SymPy 1.14)', () => {
  it.each(inverseLeadingCases)('%s with cdir=%s', (expression, direction, expected) => {
    if (typeof expression !== 'string' || typeof direction !== 'number' || typeof expected !== 'string') throw new TypeError('invalid leading-term fixture');
    const actual = sj.asLeadingTerm(parse(expression), x, { cdir: direction });
    const reference = parse(expected);
    if (sj.sstr(actual) === sj.sstr(reference)) return;
    const delta = sj.sub(actual, reference).toComplex();
    expect(Math.hypot(delta.re, delta.im)).toBeLessThan(1e-12);
  });
});

describe('unevaluated inverse heads and removable singularities', () => {
  it('keeps a constant head and evaluates removable arguments before selecting a branch', () => {
    const constant = new sj.Fn('asin', [sj.S.One]);
    expect(sj.asLeadingTerm(constant, x)).toBe(constant);
    expect(sj.sstr(sj.asLeadingTerm(parse('asinh(sin(x)/x)'), x))).toBe('log(1 + sqrt(2))');
    const singular = parse('atanh(sin(x)/x)');
    expect(sj.asLeadingTerm(singular, x)).toBe(singular);
    expect(() => sj.asLeadingTerm(parse('asec(exp(1/x))'), x)).toThrow();
  });
  it('selects the branches of raw negative arguments as well as evaluated odd functions', () => {
    const cases = [
      ['asin', '-I*x - 2', '-pi + asin(2)'],
      ['acsc', '-I*x + 1/2', 'pi - acsc(1/2)'],
      ['atanh', '-I*x - 2', '-I*pi - atanh(2)'],
      ['acoth', '-I*x + 1/2', 'I*pi + acoth(1/2)'],
    ] as const;
    for (const [name, arg, expected] of cases) {
      expect(sj.sstr(sj.asLeadingTerm(new sj.Fn(name, [parse(arg)]), x))).toBe(sj.sstr(parse(expected)));
    }
  });
});


it('retains nonzero leading terms when removable arguments tend to a branch point', () => {
  const cases = [
    ['acos(sin(x)/x)', 'sqrt(3)*x/3'],
    ['asec(sin(x)/x)', 'sqrt(3)*I*x/3'],
    ['acosh(sin(x)/x)', 'sqrt(3)*I*x/3'],
    ['asech(sinh(x)/x)', 'sqrt(3)*I*x/3'],
  ] as const;
  for (const [expression, expected] of cases) {
    expect(sj.sstr(sj.asLeadingTerm(parse(expression), x))).toBe(expected);
  }
});

it('takes periodic accumulation intervals from negative directions', () => {
  expect(sj.sstr(sj.asLeadingTerm(parse('sin(1/x)'), x, { cdir: -1 }))).toBe('AccumBounds(-1, 1)');
});

it('uses the derivative limit when a user-defined derivative cannot be expanded', () => {
  const g = sj.SymFunction('g');
  const f = sj.defineFunction('f', { fdiff: ([t]) => t === undefined ? sj.NoMatch : t.mul(g(t)) });
  const e = sj.log(x).add(f(x));
  expect(sj.dir(e, x, 1).key).toBe(sj.limit(sj.diff(e, x), x, 0).key);
});

it('lseries of a derivative in another variable ends with the series of its expression (SymPy Derivative.lseries)', () => {
  const x = new Sym('x');
  const y = new Sym('y');
  const d = new sj.Derivative([sj.mul(sj.pow(x, 2), sj.SymFunction('f')(y)), y]);
  expect([...sj.lseries(d, x)].map(String)).toEqual(['Derivative(x**2*f(y), y)']);
  const it = sj.lseries(new sj.Derivative([sj.mul(sj.sin(x), sj.SymFunction('f')(y)), y]), x);
  expect([it.next().value, it.next().value].map(String)).toEqual(['Derivative(x*f(y), y)', 'Derivative(-x**3*f(y)/6, y)']);
});
