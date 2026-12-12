import { describe, expect, it } from 'vitest';
import { symbols, rootsQuintic, Poly, parseExpr, symbol } from '../src';
import { equivalent } from './sympy-equivalent';

describe('mathematical equivalence checks', () => {
  it.each([
    ['x', 'y'], ['x-y', '0'], ['ab', 'cd'], ['x**2', 'y**2'],
    ['x+y', '2*x'], ['x*y', 'x**2'], ['[1,2]', '[2,1]'],
    ['(1,2)', '(2,1)'], ['Integral(x, x)', 'x**2/2'],
    ['()', '[1]'], ['{x: ()}', '{x: [1]}'],
  ])('rejects %s == %s', (a, b) => expect(equivalent(a, b)).toBe(false));
  it.each([
    ['x+x', '2*x'], ['(x+1)**2', 'x**2+2*x+1'],
    ['sin(x)**2+cos(x)**2', '1'], ['{1,2}', '{2,1}'],
    ['[x+x, 1]', '[2*x, 1]'], ['()', '[]'],
    ['{x: (), y: (1,)}', '{y: [1], x: []}'],
  ])('accepts %s == %s', (a, b) => expect(equivalent(a, b)).toBe(true));
  it('preserves independence with symbol assumptions', () => {
    for (const assumptions of [{ real: true }, { positive: true }, { negative: true }, { integer: true }, { integer: true, nonpositive: true }]) {
      expect(equivalent('x', 'y', symbols('x y', assumptions))).toBe(false);
    }
    expect(equivalent('Abs(x)', 'x', symbols('x', { positive: true }))).toBe(true);
    expect(equivalent('Abs(x)', 'x', symbols('x', { real: true }))).toBe(false);
  });
  it('allows unordered solution lists explicitly', () => {
    expect(equivalent('[1,2]', '[2,1]', [], { fn: 'solve' })).toBe(true);
    expect(equivalent('[1,1]', '[1,2]', [], { fn: 'solve' })).toBe(false);
  });
  it('compares algebraic roots with radical solutions and rejects different roots', () => {
    expect(equivalent('-sqrt(2)', 'CRootOf(x**2-2, 0)')).toBe(true);
    expect(equivalent('sqrt(2)', 'ComplexRootOf(x**2-2, 0)')).toBe(false);
    expect(equivalent('sqrt(2)', 'CRootOf(x**2-2, x)')).toBe(false);
    const polynomial = 'x**5-6*x**3-6*x**2+x-6';
    const roots = rootsQuintic(Poly.from(parseExpr(polynomial), [symbol('x')]));
    const expected = `[${Array.from({ length: 5 }, (_, i) => `CRootOf(${polynomial}, ${i})`).join(', ')}]`;
    expect(equivalent(`[${roots.join(', ')}]`, expected, [], { fn: 'solve' })).toBe(true);
    expect(equivalent(`[${Array.from({ length: 5 }, () => roots[0]).join(', ')}]`, expected, [], { fn: 'solve' })).toBe(false);
  });
});


it('compares ordered Piecewise functions at real points while retaining complex probes', () => {
  expect(equivalent('Piecewise((x + x, x < 0), (1, True))', 'Piecewise((2*x, x < 0), (1, True))')).toBe(true);
  expect(equivalent('Piecewise((x, x < 0), (1, True))', 'Piecewise((2*x, x < 0), (1, True))')).toBe(false);
  expect(equivalent('Abs(x)', 'x')).toBe(false);
});

it('accepts solutions whose constants of integration are parametrized differently', () => {
  const x = symbol('x');
  expect(equivalent('[Eq(f(x), (1 - sqrt(C1*x**2 + 4)/2)/x), Eq(f(x), (sqrt(C1*x**2 + 4)/2 + 1)/x)]', '[Eq(f(x), (1 - sqrt(C1*x**2 + 1))/x), Eq(f(x), (sqrt(C1*x**2 + 1) + 1)/x)]', [x], { fn: 'dsolve' })).toBe(true);
  expect(equivalent('Eq(f(x), (-45*C1*x**9 + 4)/(x**2*(9*C1*x**9 + 1)))', 'Eq(f(x), (4*C1 - 5*x**9 - 4)/(x**2*(C1 + x**9 - 1)))', [x], { fn: 'dsolve' })).toBe(true);
  expect(equivalent('Eq(f(x), C1 - sqrt(2)*sqrt(-1/C2)*log(-sqrt(2)*C2*sqrt(-1/C2) + x)/2 + sqrt(2)*sqrt(-1/C2)*log(sqrt(2)*C2*sqrt(-1/C2) + x)/2)', 'Eq(f(x), C1 - sqrt(-1/C2)*log(-C2*sqrt(-1/C2) + x) + sqrt(-1/C2)*log(C2*sqrt(-1/C2) + x))', [x], { fn: 'dsolve' })).toBe(true);
  expect(equivalent('[[Eq(f(x), C1*exp(x) + C2), Eq(g(x), C1*exp(x))], [Eq(f(x), -C1*exp(x) + C2), Eq(g(x), C1*exp(x))]]', '[[Eq(f(x), C1 - C2*exp(x)), Eq(g(x), C2*exp(x))], [Eq(f(x), C1 + C2*exp(x)), Eq(g(x), C2*exp(x))]]', [x], { fn: 'dsolve_system' })).toBe(true);
});

it('rejects other families, other numbers of constants and declared symbols named like constants', () => {
  const x = symbol('x');
  // another family
  expect(equivalent('Eq(f(x), C1*exp(2*x))', 'Eq(f(x), C1*exp(x))', [x])).toBe(false);
  // a system whose equations need different values of one constant
  expect(equivalent('[Eq(f(x), C1*exp(x)), Eq(g(x), C1*exp(x))]', '[Eq(f(x), C1*exp(x)), Eq(g(x), 2*C1*exp(x))]', [x])).toBe(false);
  // the wrong solution of a system printed by SymPy (x' = x*y*sin(t), y' = y**2*sin(t)) is not the right one
  expect(equivalent('[Eq(x(t), exp(C1)/(C2 + cos(t))), Eq(y(t), 1/(C2 + cos(t)))]', '[Eq(x(t), -exp(C1)/(C2*exp(C1) - cos(t))), Eq(y(t), -1/(C1 - cos(t)))]', [symbol('t')])).toBe(false);
  // other numbers of constants, other left sides, other shapes
  expect(equivalent('Eq(f(x), C1*x + C2)', 'Eq(f(x), C1*x)', [x])).toBe(false);
  expect(equivalent('Eq(g(x), 2*C1*x)', 'Eq(f(x), C1*x)', [x])).toBe(false);
  expect(equivalent('Eq(f(x), 2*C1*x)', '2*C1*x', [x])).toBe(false);
  expect(equivalent('[Eq(f(x), 2*C1*x)]', 'Eq(f(x), C1*x)', [x])).toBe(false);
  expect(equivalent('{Eq(f(x), 2*C1*x)}', '{Eq(f(x), C1*x)}', [x])).toBe(false);
  expect(equivalent('[[Eq(f(x), C1*x)], [Eq(f(x), C1*x**2)]]', '[[Eq(f(x), 2*C1*x)], [Eq(f(x), C1*x**3)]]', [x])).toBe(false);
  // a constant the test declares is an ordinary symbol
  expect(equivalent('2*C1*x', 'C1*x', [x, symbol('C1')])).toBe(false);
  expect(equivalent('2*C1*x', 'C1*x', [x])).toBe(true);
}, 120_000);
