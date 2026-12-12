// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api?: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

function cmathSinh(input: string, reference: number): Fixture {
  return {
    api: ['lambdify', 'sinh', 'Sym'],
    checks: ['complexClose'],
    body: `
      const x = new Sym('x');
      const f = lambdify(x, sinh(x), { modules: 'cmath' });
      // Permit one ULP of variation between the JS and Python math libraries.
      const reference = ${reference};
      expect(complexClose(f(${input}), [reference, 0], Number.EPSILON * Math.abs(reference))).toBe(true);
    `,
  };
}

function piecewiseInfinity(input: string, expected: number): Fixture {
  return {
    api: ['isinf', 'lambdify', 'mul', 'piecewise', 'sign', 'Sym'],
    body: `
      const x = new Sym('x');
      const expression = piecewise([mul(7, sign(x)), isinf(x)], [3, true]);
      const f = lambdify(x, expression, { modules: 'math' });
      expect(f(${input})).toBe(${expected});
    `,
  };
}

const lambdifyFixtures: Readonly<Record<string, Fixture>> = {
  'test_cmath_sinh:326': cmathSinh('Math.PI', 11.548739357257746),
  'test_cmath_sinh:327': cmathSinh('-Math.PI', -11.548739357257746),
  'test_imps:1036': {
    api: ['implementedFunction', 'lambdify', 'Sym'],
    body: `
      const x = new Sym('x');
      const f = implementedFunction('f', x => x + 1);
      const f2 = implementedFunction('f', x => x + 2);
      expect(() => lambdify(x, f(f2(x)))).toThrow(RangeError);
    `,
  },
  'test_Piecewise:2248': piecewiseInfinity('Infinity', 7),
  'test_Piecewise:2249': piecewiseInfinity('-Infinity', -7),
};

const westerIntegralFixtures: Readonly<Record<string, Fixture>> = {
  'test_V5:2353': {
    api: ['S', 'Sym', 'cancel', 'diff', 'integrate', 'parse'],
    body: `
      const x = new Sym('x');
      const integrand = parse('(3*x - 5)**2/(2*x - 1)**(7/2)', { symbols: { x } });
      const primitive = integrate(integrand, x);
      expect(cancel(diff(primitive, x).sub(integrand)).equals(S.Zero)).toBe(true);
    `,
  },
  'test_V6:2360': {
    api: ['S', 'Sym', 'cancel', 'diff', 'integrate', 'parse'],
    body: `
      const x = new Sym('x');
      const m = new Sym('m', { integer: true, nonzero: true });
      const integrand = parse('1/(2*exp(m*x) - 5*exp(-m*x))', { symbols: { x, m } });
      const primitive = integrate(integrand, x);
      expect(cancel(diff(primitive, x).sub(integrand)).equals(S.Zero)).toBe(true);
    `,
  },
  'test_V13:2407': {
    api: ['Sym', 'evalf', 'integrate', 'parse', 'rational', 'subs'],
    body: `
      const x = new Sym('x', { real: true });
      const integrand = parse('1/(6 + 3*cos(x) + 4*sin(x))', { symbols: { x } });
      const reference = parse('2*sqrt(11)*atan(sqrt(11)*(3*tan(x/2) + 4)/11)/11', { symbols: { x } });
      const difference = integrate(integrand, x).sub(reference);
      // The continuous primitive adds the period integral when crossing a tangent pole.
      for (const [point, periods] of [[-6, -2], [-4, -2], [-2, -1], [0, -1], [2, -1], [4, 0], [6, 0]] as const) {
        expect(evalf(subs(difference, [[x, rational(point)]]), 20).toNumber()).toBeCloseTo(periods * 2 * Math.PI / Math.sqrt(11), 12);
      }
    `,
  },
};

export function utilitiesFixture(c: { module: string; test?: string; line?: number }): Fixture | undefined {
  const key = `${c.test}:${c.line}`;
  if (c.module === 'sympy.utilities.tests.test_lambdify') return lambdifyFixtures[key];
  if (c.module === 'sympy.utilities.tests.test_wester') return westerIntegralFixtures[key];
  return undefined;
}
