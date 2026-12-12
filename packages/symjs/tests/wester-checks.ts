// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import * as sj from '../src';

const { S, Sym, add, mul, pow, rational: R, sin, cos, sqrt } = sj;
const x = new Sym('x');
const n = new Sym('n', { integer: true, positive: true });
const k = new Sym('k', { integer: true, positive: true });
const range = (start: number, end: number): number[] => Array.from({ length: end - start + 1 }, (_, i) => start + i);
const expression = (text: string, ...symbols: sj.Sym[]): sj.Expr =>
  sj.parse(text, { symbols: Object.fromEntries(symbols.map(s => [s.name, s])) });
const close = (a: sj.Expr, b: sj.Expr, tolerance = 1e-12): boolean => {
  const delta = sj.evalf(a, 35).sub(sj.evalf(b, 35)).toComplex();
  return Math.hypot(delta.re, delta.im) < tolerance;
};
const zero = (e: sj.Expr): boolean => sj.cancel(sj.expand(e)).equals(S.Zero);

function matchingRoots(actual: readonly sj.Expr[], expected: readonly sj.Expr[]): boolean {
  const remaining = [...expected];
  for (const root of actual) {
    const index = remaining.findIndex(candidate => close(root, candidate, 1e-20));
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  return remaining.length === 0;
}

const checks: Readonly<Record<string, () => boolean>> = {
  'test_C19:238': () => {
    const radicand = add(90, mul(34, sqrt(7)));
    const actual = sj.radsimp(pow(radicand, R(1, 3)));
    const expected = add(3, sqrt(7));
    // The positive cube root is unique, independent of whether the radical is denested.
    return zero(pow(actual, 3).sub(radicand)) && zero(pow(expected, 3).sub(radicand)) &&
      sj.isPositive(actual) === true && sj.isPositive(expected) === true;
  },
  'test_C22:257': () => {
    const input = expression('(32 - 24*sqrt(2) + (3 - 2*sqrt(2))*log(17 - 12*sqrt(2)) + (6 - 4*sqrt(2))*log(3 - 2*sqrt(2)))/(-72 + 48*sqrt(2))');
    return close(sj.simplify(input), expression('(sqrt(2) - log(sqrt(2) - 1))/3'), 1e-25);
  },
  'test_F3:352': () => {
    const input = expression('2**n*factorial(n)*factorial2(2*n - 1)', n);
    // Partition (2n)! into its even and odd factors.
    return range(0, 12).every(i =>
      sj.combsimp(sj.subs(input, [[n, R(i)]])).equals(sj.factorial(2 * i)));
  },
  'test_F4:357': () => {
    const input = mul(pow(2, n), sj.factorial(n), sj.Product(subOdd(k), [k, R(1), n]));
    return range(1, 12).every(i =>
      sj.combsimp(sj.doit(sj.subs(input, [[n, R(i)]]))).equals(sj.factorial(2 * i)));
  },
  'test_H13:511': () => {
    const input = expression('(exp(x) - 1)/(exp(x/2) + 1)', x);
    const t = new Sym('t');
    // Substitute t = exp(x/2) so numerator and denominator share a polynomial generator.
    const result = sj.simplify(input).xreplace([[sj.exp(x), pow(t, 2)], [sj.exp(x.div(2)), t]]);
    return zero(result.sub(t.sub(1)));
  },
  'test_J12:756': () => {
    const t = (degree: number) => sj.chebyshevtPoly(degree, x, { polys: true });
    // Compute the same recurrence in the polynomial domain without serializing three degree-1000 trees.
    return t(1008).sub(t(1007).mul(mul(2, x))).add(t(1006)).isZero;
  },
  'test_L7:876': () => {
    const t = new Sym('t', { positive: true });
    const base = add(1, mul(2, t));
    const radicand = expression('4*t**2 + 4*t + 1', t);
    return zero(radicand.sub(pow(base, 2))) &&
      sj.simplify(sj.log(base.div(sqrt(pow(base, 2))))).equals(S.Zero);
  },
  'test_L8:881': () => {
    const t = new Sym('t', { positive: true });
    const base = add(1, mul(2, t));
    const radicand = expression('4*t**2 + 4*t + 1', t);
    // t = sqrt(x). The base is positive and the exponents of the common base add to one.
    const exponent = mul(2, t).div(base).add(pow(base, -1));
    return zero(radicand.sub(pow(base, 2))) && zero(exponent.sub(1)) &&
      sj.powsimp(mul(pow(base, mul(2, t).div(base)), pow(base, pow(base, -1)))).equals(base);
  },
  'test_M6:911': () => {
    const result = sj.solveset(pow(x, 7).sub(1), x);
    const expected = range(0, 6).map(i => {
      const angle = mul(R(2 * i, 7), S.Pi);
      return add(cos(angle), mul(S.I, sin(angle)));
    });
    return result instanceof sj.FiniteSet && matchingRoots(result.args, expected);
  },
  'test_M7:921': () => {
    const polynomial = expression('x**8 - 8*x**7 + 34*x**6 - 92*x**5 + 175*x**4 - 236*x**3 + 226*x**2 - 140*x + 46', x);
    const offsets = [
      'sqrt(-3 - I*sqrt(3 + 4*sqrt(3)))',
      'sqrt(-3 + I*sqrt(3 + 4*sqrt(3)))',
      'I*sqrt(3 - sqrt(-3 + 4*sqrt(3)))',
      'I*sqrt(3 + sqrt(-3 + 4*sqrt(3)))',
    ].map(text => mul(sqrt(R(1, 2)), expression(text)));
    const expected = offsets.flatMap(offset => [S.One.add(offset), S.One.sub(offset)]);
    return matchingRoots(sj.solve(polynomial, x), expected);
  },
  'test_M13:978': () => {
    const result = sj.solvesetReal(sin(x).sub(cos(x)), x);
    // The two 2π-periodic families together form one π-periodic family.
    return periodicFamilies(result, [R(1, 4), R(5, 4)]);
  },
  'test_M16:1000': () => {
    const result = sj.solveset(sin(x).sub(sj.tan(x)), x, sj.Complexes);
    return periodicFamilies(result, [R(0), R(1)]);
  },
  'test_M38:1189': () => {
    const [a, b, c] = sj.symbols('a b c');
    const variables = range(1, 49).map(i => new Sym(`k${i}`));
    const [k39, k42] = [variables[38]!, variables[41]!];
    const ring = new sj.PolyRing(variables, sj.ZZ.fracField(a, b, c));
    // The full upstream system in expression form (SymPy 1.14.0, BSD 3-Clause).
    const equations = `
        -b*k8/a + c*k8/a, -b*k11/a + c*k11/a, -b*k10/a + c*k10/a + k2, -k3 - b*k9/a + c*k9/a,
        -b*k14/a + c*k14/a, -b*k15/a + c*k15/a, -b*k18/a + c*k18/a - k2, -b*k17/a + c*k17/a,
        -b*k16/a + c*k16/a + k4, -b*k13/a + c*k13/a - b*k21/a + c*k21/a + b*k5/a - c*k5/a,
        b*k44/a - c*k44/a, -b*k45/a + c*k45/a, -b*k20/a + c*k20/a, -b*k44/a + c*k44/a,
        b*k46/a - c*k46/a, b**2*k47/a**2 - 2*b*c*k47/a**2 + c**2*k47/a**2, k3, -k4,
        -b*k12/a + c*k12/a - a*k6/b + c*k6/b, -b*k19/a + c*k19/a + a*k7/c - b*k7/c,
        b*k45/a - c*k45/a, -b*k46/a + c*k46/a, -k48 + c*k48/a + c*k48/b - c**2*k48/(a*b),
        -k49 + b*k49/a + b*k49/c - b**2*k49/(a*c), a*k1/b - c*k1/b, a*k4/b - c*k4/b,
        a*k3/b - c*k3/b + k9, -k10 + a*k2/b - c*k2/b, a*k7/b - c*k7/b, -k9, k11,
        b*k12/a - c*k12/a + a*k6/b - c*k6/b, a*k15/b - c*k15/b, k10 + a*k18/b - c*k18/b,
        -k11 + a*k17/b - c*k17/b, a*k16/b - c*k16/b, -a*k13/b + c*k13/b + a*k21/b - c*k21/b + a*k5/b - c*k5/b,
        -a*k44/b + c*k44/b, a*k45/b - c*k45/b, a*k14/c - b*k14/c + a*k20/b - c*k20/b,
        a*k44/b - c*k44/b, -a*k46/b + c*k46/b, -k47 + c*k47/a + c*k47/b - c**2*k47/(a*b),
        a*k19/b - c*k19/b, -a*k45/b + c*k45/b, a*k46/b - c*k46/b, a**2*k48/b**2 - 2*a*c*k48/b**2 + c**2*k48/b**2,
        -k49 + a*k49/b + a*k49/c - a**2*k49/(b*c), k16, -k17, -a*k1/c + b*k1/c,
        -k16 - a*k4/c + b*k4/c, -a*k3/c + b*k3/c, k18 - a*k2/c + b*k2/c, b*k19/a - c*k19/a - a*k7/c + b*k7/c,
        -a*k6/c + b*k6/c, -a*k8/c + b*k8/c, -a*k11/c + b*k11/c + k17, -a*k10/c + b*k10/c - k18,
        -a*k9/c + b*k9/c, -a*k14/c + b*k14/c - a*k20/b + c*k20/b, -a*k13/c + b*k13/c + a*k21/c - b*k21/c - a*k5/c + b*k5/c,
        a*k44/c - b*k44/c, -a*k45/c + b*k45/c, -a*k44/c + b*k44/c, a*k46/c - b*k46/c,
        -k47 + b*k47/a + b*k47/c - b**2*k47/(a*c), -a*k12/c + b*k12/c, a*k45/c - b*k45/c,
        -a*k46/c + b*k46/c, -k48 + a*k48/b + a*k48/c - a**2*k48/(b*c),
        a**2*k49/c**2 - 2*a*b*k49/c**2 + b**2*k49/c**2, k8, k11, -k15, k10 - k18,
        -k17, k9, -k16, -k29, k14 - k32, -k21 + k23 - k31, -k24 - k30, -k35, k44,
        -k45, k36, k13 - k23 + k39, -k20 + k38, k25 + k37, b*k26/a - c*k26/a - k34 + k42,
        -2*k44, k45, k46, b*k47/a - c*k47/a, k41, k44, -k46, -b*k47/a + c*k47/a,
        k12 + k24, -k19 - k25, -a*k27/b + c*k27/b - k33, k45, -k46, -a*k48/b + c*k48/b,
        a*k28/c - b*k28/c + k40, -k45, k46, a*k48/b - c*k48/b, a*k49/c - b*k49/c,
        -a*k49/c + b*k49/c, -k1, -k4, -k3, k15, k18 - k2, k17, k16, k22, k25 - k7,
        k24 + k30, k21 + k23 - k31, k28, -k44, k45, -k30 - k6, k20 + k32, k27 + b*k33/a - c*k33/a,
        k44, -k46, -b*k47/a + c*k47/a, -k36, k31 - k39 - k5, -k32 - k38, k19 - k37,
        k26 - a*k34/b + c*k34/b - k42, k44, -2*k45, k46, a*k48/b - c*k48/b,
        a*k35/c - b*k35/c - k41, -k44, k46, b*k47/a - c*k47/a, -a*k49/c + b*k49/c,
        -k40, k45, -k46, -a*k48/b + c*k48/b, a*k49/c - b*k49/c, k1, k4, k3, -k8,
        -k11, -k10 + k2, -k9, k37 + k7, -k14 - k38, -k22, -k25 - k37, -k24 + k6,
        -k13 - k23 + k39, -k28 + b*k40/a - c*k40/a, k44, -k45, -k27, -k44, k46,
        b*k47/a - c*k47/a, k29, k32 + k38, k31 - k39 + k5, -k12 + k30, k35 - a*k41/b + c*k41/b,
        -k44, k45, -k26 + k34 + a*k42/c - b*k42/c, k44, k45, -2*k46, -b*k47/a + c*k47/a,
        -a*k48/b + c*k48/b, a*k49/c - b*k49/c, k33, -k45, k46, a*k48/b - c*k48/b,
        -a*k49/c + b*k49/c
    `.split(',').filter(text => text.trim()).map(text => ring.fromExpr(expression(text, a, b, c, ...variables)));
    const result = sj.solveLinSys(equations, ring);
    if (!(result instanceof Map) || result.size !== 46) return false;
    const nonzero = new Map([[23, k39], [26, a.mul(k42).div(c)], [31, k39], [34, b.mul(k42).div(c)]]);
    return variables.every((v, i) => {
      if (i === 38 || i === 41 || i === 42) return !result.has(v);
      const value = result.get(v);
      return value !== undefined && zero(value.sub(nonzero.get(i + 1) ?? S.Zero));
    });
  },
  'test_P22:1572': () => {
    const eigenvalue = S.Two.sub(x);
    const multiplicities = sj.Matrix.eye(100).mul(eigenvalue).eigenvals({ multiple: false });
    return multiplicities.size === 1 && [...multiplicities].every(([value, count]) => value.equals(eigenvalue) && count === 100);
  },
  'test_P34:1729': () => {
    const [a, b, c] = sj.symbols('a b c', { real: true });
    const matrix = new sj.Matrix([[a, 1, 0, 0, 0, 0], [0, a, 0, 0, 0, 0], [0, 0, b, 0, 0, 0],
      [0, 0, 0, c, 1, 0], [0, 0, 0, 0, c, 1], [0, 0, 0, 0, 0, c]]);
    const expected = new sj.Matrix([[sin(a), cos(a), 0, 0, 0, 0], [0, sin(a), 0, 0, 0, 0], [0, 0, sin(b), 0, 0, 0],
      [0, 0, 0, sin(c), cos(c), sin(c).div(-2)], [0, 0, 0, 0, sin(c), cos(c)], [0, 0, 0, 0, 0, sin(c)]]);
    return sj.linalg.analyticFunc(matrix, sin(x), x).equals(expected);
  },
  'test_P35:1744': () => {
    const matrix = new sj.Matrix([[2, 1, 1], [2, 3, 2], [1, 1, 2]]).mul(S.Pi.div(2));
    return sj.linalg.analyticFunc(matrix, sin(x), x).equals(sj.Matrix.eye(3));
  },
  'test_P36:1751': () => {
    const matrix = new sj.Matrix([[10, 7], [7, 17]]);
    const expected = new sj.Matrix([[3, 1], [1, 4]]);
    // A positive definite square root is unique. Compare entries after simplifying radicals.
    const root = matrix.pow(S.Half);
    return sj.isPositive(expected.get(0, 0)) === true && sj.isPositive(expected.det()) === true &&
      expected.mul(expected).equals(matrix) && root.sub(expected).toArray().every(row =>
      row.every(entry => close(entry, S.Zero, 1e-25)));
  },
  'test_R8:1918': () => {
    const summand = mul(pow(k, 2), sj.binomial(n, k));
    return checkFiniteSums(summand, 1, i => i, i => mul(pow(2, i - 2), i, i + 1));
  },
  'test_R10:1938': () => {
    // Vandermonde's convolution and the factorial ratio represent the same binomial coefficient.
    return [2, 5, 8].every(m => [1, 4, 7].every(n => range(0, m + n).every(r => {
      const sum = add(...range(Math.max(0, r - n), Math.min(m, r)).map(i =>
        mul(sj.binomial(m, i), sj.binomial(n, r - i))));
      const factorialRatio = sj.factorial(m + n).div(mul(sj.factorial(r), sj.factorial(m + n - r)));
      return sum.equals(factorialRatio) && sum.equals(sj.binomial(m + n, r));
    })));
  },
  'test_R19:2010': () => {
    // Integrate t**(3k)*(1 - t)**2/2 and sum the geometric series before integration.
    const t = new Sym('t', { positive: true });
    const seriesIntegral = expression('(1-t)/(2*(1+t+t**2))', t);
    const expected = expression('-log(3)/4 + sqrt(3)*pi/12');
    return range(0, 8).every(i => {
      const term = expression(`t**${3 * i}*(1-t)**2/2`, t);
      const denominator = (3 * i + 1) * (3 * i + 2) * (3 * i + 3);
      return sj.integrate(sj.expand(term), t, [0, 1]).equals(R(1, denominator));
    }) && close(sj.integrate(seriesIntegral, t, [0, 1]), expected);
  },
  'test_T9:2163': () => {
    const z = new Sym('z', { positive: true });
    const m = new Sym('k', { positive: true });
    return sj.limit(sj.hyper([1, m], [1], z.div(m)), m, S.Infinity).equals(sj.exp(z));
  },
};

function checkFiniteSums(summand: sj.Expr, start: number, end: (n: number) => number, expected: (n: number) => sj.Expr): boolean {
  return range(1, 12).every(i => {
    const sum = sj.Sum(sj.subs(summand, [[n, R(i)]]), [k, R(start), R(end(i))]);
    return zero(sj.doit(sum).sub(expected(i)));
  });
}

function subOdd(index: sj.Expr): sj.Expr {
  return mul(2, index).sub(1);
}

function periodicFamilies(result: sj.Expr, offsets: readonly sj.Rational[]): boolean {
  const families = result instanceof sj.SetOp && result.op === 'Union' ? result.args : [result];
  const given: sj.Expr[] = [];
  for (const family of families) {
    if (!(family instanceof sj.ImageSet) || family.baseSets.length !== 1 || !family.baseSets[0]!.equals(sj.Integers)) return false;
    const origin = family.lamda.call(0);
    const step = family.lamda.call(1).sub(origin);
    if (!zero(step.sub(mul(2, S.Pi)))) return false;
    given.push(origin);
  }
  return given.length === offsets.length && offsets.every(offset =>
    given.some(origin => sj.isInteger(sj.cancel(origin.div(S.Pi).sub(offset).div(2))) === true));
}

export function westerCheck(name: string): (() => boolean) | undefined {
  return Object.hasOwn(checks, name) ? checks[name] : undefined;
}
