// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

function nonholomorphicPrimitive(input: string, description: string): Fixture {
  return {
    api: ['Sym', 'integral', 'integrate', 'parse'],
    helpers: ['recordCorrectedReference', 'sympyStr'],
    body: `
      const x = new Sym('x');
      const integrand = parse(${JSON.stringify(input)}, { symbols: { x } });
      const result = integrate(integrand, x, undefined, { conds: 'piecewise', heurisch: false });
      expect(result.equals(integral(integrand, x))).toBe(true);
      recordCorrectedReference(sympyStr(result), 'False (contains an Integral)',
        ${JSON.stringify(description + ' The integration variable has no real assumption, so the integral remains formal.')});
    `,
  };
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_integrate_poly:269': {
    api: ['Poly', 'integrate', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const p = Poly.from(x.add(x.pow(2).mul(y)).add(y.pow(3)), [x, y]);
      expect(integrate(p, x)).toBeInstanceOf(Poly);
    `,
  },
  'test_integrate_poly:270': {
    api: ['Poly', 'integrate', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const p = Poly.from(x.add(x.pow(2).mul(y)).add(y.pow(3)), [x, y]);
      expect(integrate(p, y)).toBeInstanceOf(Poly);
    `,
  },
  'test_integrate_poly_definite:289': {
    api: ['Poly', 'integrate', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const p = Poly.from(x.add(x.pow(2).mul(y)).add(y.pow(3)), [x, y]);
      expect(integrate(p, [x, 0, 1])).toBeInstanceOf(Poly);
    `,
  },
  'test_integrate_poly_definite:290': {
    api: ['Poly', 'integrate', 'pi', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const p = Poly.from(x.add(x.pow(2).mul(y)).add(y.pow(3)), [x, y]);
      expect(integrate(p, [y, 0, pi])).toBeInstanceOf(Poly);
    `,
  },
  'test_manual_option:1312': {
    api: ['Sym', 'integrate'],
    body: `
      const x = new Sym('x');
      expect(() => integrate(x.pow(-1), x, { manual: true, meijerg: true })).toThrow(RangeError);
    `,
  },
  'test_meijerg_option:1318': {
    api: ['Sym', 'integrate'],
    body: `
      const x = new Sym('x');
      expect(() => integrate(x.pow(-1), x, { meijerg: true, risch: true })).toThrow(RangeError);
    `,
  },
  'test_heurisch_option:1334': {
    api: ['Sym', 'integrate'],
    body: `
      const x = new Sym('x');
      expect(() => integrate(x.pow(-1), x, { risch: true, heurisch: true })).toThrow(RangeError);
    `,
  },
  'test_risch_option:1325': {
    api: ['Sym', 'integrate', 'log', 'oo'],
    body: `
      const x = new Sym('x');
      expect(() => integrate(log(x).pow(-1), [x, 0, oo], { risch: true })).toThrow(RangeError);
    `,
  },
  'test_as_sum_left:858': {
    api: ['Integral', 'S', 'asSum', 'symbols'],
    checks: ['pyHas'],
    body: `
      const [x, y] = symbols('x y');
      const integral = new Integral([x.add(y).pow(2), x, S.Zero, S.One]);
      expect(pyHas([asSum(integral, 10, 'left', { evaluate: false })], [{ type: 'Sum' }])).toBe(true);
    `,
  },
  'test_integrate_SingularityFunction:620': {
    api: ['Add', 'Mul', 'SingularityFunction', 'integral', 'pow', 'rational', 'symbols', 'type Expr', 'unchanged'],
    body: `
      const [x, y] = symbols('x y');
      const input = new Add([
        new Mul([rational(-10), SingularityFunction(x, rational(-4), rational(7))]),
        new Mul([rational(-2), SingularityFunction(y, rational(10), rational(-2))]),
        new Mul([rational(2), y, pow(x, 2)]),
      ]);
      expect(unchanged(function Integral(body: Expr, variable: Expr) { return integral(body, [variable]); }, input, x)).toBe(true);
    `,
  },
};

export function integralFixture(c: { module: string; test?: string; line?: number }): Fixture | undefined {
  if (c.module === 'sympy.integrals.tests.test_failing_integrals' &&
      (c.test === 'test_integrate_DiracDelta_no_meijerg' && c.line === 53 || c.test === 'test_integrate_DiracDelta_fails' && c.line === 61)) {
    return {
      api: ['DiracDelta', 'S', 'add', 'integrate', 'mul', 'oo', 'symbols'],
      body: `
      const [x, y, z] = symbols('x y z');
      const input = DiracDelta(add(x, mul(-1, y), mul(-1, z)));
      const integrateZ = integrate(input, [z, 0, oo]);
      const integrateY = integrate(integrateZ, [y, 0, 1]${c.line === 53 ? ', { meijerg: false }' : ''});
      expect(integrate(integrateY, [x, 0, 1]).equals(S.Half)).toBe(true);
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_meijerint' && c.test === 'test_probability') {
    if (c.line === 420 || c.line === 422) {
      const constant = c.line === 420 ? 1 : -1;
      return {
        api: ['S', 'Sym', 'add', 'exp', 'integrate', 'mul', 'oo', 'pi', 'pow', 'sqrt', 'symbols'],
        body: `
      const [x, y] = symbols('x y');
      const mu1 = new Sym('mu1', { nonzero: true }), mu2 = new Sym('mu2', { nonzero: true });
      const sigma1 = new Sym('sigma1', { positive: true }), sigma2 = new Sym('sigma2', { positive: true });
      const normal = (v: Sym, mu: Sym, sigma: Sym) => {
        const variance = mul(2, pow(sigma, 2));
        return exp(mul(-1, pow(v.sub(mu), 2), pow(variance, -1))).div(sqrt(mul(pi, variance)));
      };
      const f = mul(add(x, y, ${constant}), normal(x, mu1, sigma1), normal(y, mu2, sigma2));
      expect(integrate(f, [x, S.NegativeInfinity, oo], [y, S.NegativeInfinity, oo], { meijerg: true })
        .equals(add(mu1, mu2, ${constant}))).toBe(true);
    `,
      };
    }
    if (c.line === 531 || c.line === 532) return {
      api: ['Sym', 'exp', 'integrate', 'mul', 'oo', 'pi', 'pow', 'rational', 'rewrite', 'simplify', 'sqrt'],
      body: `
      const x = new Sym('x');
      const lamda = new Sym('lamda', { positive: true }), mu = new Sym('mu', { positive: true });
      const centered = x.sub(mu);
      const density = mul(sqrt(lamda.div(mul(2, pi))), pow(x, rational(-3, 2)),
        exp(mul(-1, lamda, pow(centered, 2), pow(mul(2, x, pow(mu, 2)), -1))));
      const result = integrate(mul(pow(centered, ${c.line === 531 ? 2 : 3}), density), [x, 0, oo]);
      expect(simplify(rewrite(result, 'exp')).equals(${c.line === 531 ? 'pow(mu, 3).div(lamda)' : 'mul(3, pow(mu, 5)).div(pow(lamda, 2))'})).toBe(true);
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_meijerint' && c.test === 'test_inversion_conditional_output') {
    const cases: Readonly<Record<number, string>> = {
      309: `const value = meijerintInversion(input(new Sym('a', { positive: true })), s, t);
      expect(value).toBeInstanceOf(Expr);
      expect(value).not.toBeInstanceOf(Piecewise);`,
      314: `const b = new Sym('b', { real: true });
      expect(meijerintInversion(input(b), s, t)).toBeInstanceOf(Piecewise);`,
      316: `const a = new Sym('a', { positive: true }), b = new Sym('b', { real: true });
      const first = at(asInstance(meijerintInversion(input(b), s, t), Piecewise).pairs, 0)[0];
      const positive = asInstance(meijerintInversion(input(a), s, t), Expr);
      expect(first.equals(subs(positive, [[a, b]]))).toBe(true);`,
      318: `const b = new Sym('b', { real: true });
      const pairs = asInstance(meijerintInversion(input(b), s, t), Piecewise).pairs;
      const last = at(pairs, pairs.length - 1);
      expect(last[1]).toBe(S.true);`,
      320: `const b = new Sym('b', { real: true });
      const f = input(b);
      const pairs = asInstance(meijerintInversion(f, s, t), Piecewise).pairs;
      const last = at(pairs, pairs.length - 1);
      const transform = new InverseLaplaceTransform(f, s, t);
      expect(last[0].equals(transform) || last[0].equals(transform.asIntegral)).toBe(true);`,
    };
    const body = c.line === undefined ? undefined : cases[c.line];
    if (body !== undefined) return {
      api: ['Expr', 'InverseLaplaceTransform', 'Piecewise', 'S', 'Sym', 'exp', 'meijerintInversion', 'mul', 'pi', 'sqrt', 'subs', 'symbols']
        .filter(name => !['Expr', 'InverseLaplaceTransform', 'S', 'subs'].includes(name) || (name === 'S' ? body.includes('S.true') : body.includes(name))),
      helpers: c.line === 316 || c.line === 318 || c.line === 320 ? ['asInstance', 'at'] : [],
      body: `
      const [s, t] = symbols('s t');
      const input = (parameter: Sym) => mul(sqrt(pi.div(parameter)), exp(mul(-2, sqrt(parameter), sqrt(s))));
      ${body}
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_meijerint' && c.test === 'test_expint' && (c.line === 613 || c.line === 615)) {
    const order = c.line === 613 ? -1 : -2;
    const operation = c.line === 613 ? "rewrite(expand(primitive), 'expint')" : "expand(rewrite(primitive, 'expint'))";
    const expected = c.line === 613 ? '-expint(1, x) + I*pi' : 'expint(1, x) - I*pi - exp(-x)/x';
    return {
      api: ['E', 'Mul', 'Pow', 'Sym', 'expand', 'integrate', 'rational', 'rewrite'],
      helpers: ['sympyStr'],
      body: `
      const x = new Sym('x');
      const f = new Mul([new Pow(x, rational(${order})), new Pow(E, new Mul([rational(-1), x]))]);
      const primitive = integrate(f, x, undefined, { meijerg: true });
      expect(sympyStr(${operation})).toBe('${expected}');
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_heurisch' && c.test === 'test_pmint_bessel_products' && (c.line === 319 || c.line === 324)) {
    const family = c.line === 319 ? 'bessely' : 'besselk';
    const expected = c.line === 319
      ? '-2*x*besselj(nu, x)*bessely(nu - 1, 2*x)/3 + x*besselj(nu - 1, x)*bessely(nu, 2*x)/3'
      : '-2*x*besselj(nu, x)*besselk(nu - 1, 2*x)/5 - x*besselj(nu - 1, x)*besselk(nu, 2*x)/5';
    return {
      api: ['fn', 'heurisch', 'mul', 'symbols'],
      helpers: ['sympyStr'],
      body: `
      const [x, nu] = symbols('x nu');
      const expression = mul(x, fn('besselj', [nu, x]), fn('${family}', [nu, mul(2, x)]));
      expect(sympyStr(heurisch(expression, x))).toBe('${expected}');
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_heurisch' && c.test === 'test_heurisch_issue_26930' && c.line === 398) {
    return {
      api: ['Sym', 'fn', 'heurisch', 'mul', 'pow', 'rational'],
      helpers: ['sympyStr'],
      body: `
      const x = new Sym('x');
      const expression = mul(pow(x, rational(4, 3)), fn('log', [x]));
      expect(sympyStr(heurisch(expression, x))).toBe('3*x**(7/3)*log(x)/7 - 9*x**(7/3)/49');
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_risch' && c.test === 'test_DifferentialExtension_extension_flag' && c.line === 565) {
    return {
      api: ['DifferentialExtension', 'symbols'],
      body: `
      const [x, t] = symbols('x t');
      // @ts-expect-error -- the public types reject the call as well
      expect(() => new DifferentialExtension({ T: [x, t] })).toThrow(RangeError);
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_risch' && c.test === 'test_DifferentialExtension_misc' && c.line === 594) {
    return {
      api: ['DifferentialExtension', 'Lambda', 'Poly', 'add', 'log', 'mul', 'symbols'],
      checks: ['rischExtensionAttributes'],
      helpers: ['pyEquals'],
      body: `
      const [x, t0, i] = symbols('x t0 i');
      const extension = new DifferentialExtension(add(log(x), log(x.pow(2))), x);
      const fa = Poly.from(mul(3, t0), [t0]), dx = Poly.from(1, [x]);
      const expected = [
        [fa, Poly.from(2, [t0]), [dx, Poly.from(mul(2, x.pow(-1)), [t0])], [x, t0],
          [Lambda([i], log(i.pow(2)))], [], [null], [], [1], [x.pow(2)]],
        [fa, Poly.from(1, [t0]), [dx, Poly.from(x.pow(-1), [t0])], [x, t0],
          [Lambda([i], log(i))], [], [null, 'log'], [null, x]],
      ];
      expect(expected.some(candidate => pyEquals(rischExtensionAttributes(extension), candidate))).toBe(true);
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_rde' && c.test === 'test_order_at') {
    if (c.line === 35) return {
      api: ['Poly', 'Sym', 'orderAt'],
      body: `
      const t = new Sym('t');
      expect(orderAt(Poly.from(0, [t]), Poly.from(t, [t]), t)).toBe(Infinity);
    `,
    };
    if (c.line === 38) return {
      api: ['Poly', 'Sym', 'orderAtOo'],
      body: `
      const t = new Sym('t');
      expect(orderAtOo(Poly.from(0, [t]), Poly.from(1, [t]), t)).toBe(Infinity);
    `,
    };
  }
  if (c.module === 'sympy.integrals.tests.test_failing_integrals') {
    if (c.test === 'test_issue_4212' && c.line === 42) {
      return nonholomorphicPrimitive('sign(x)', 'Complex sign depends on the modulus and has no holomorphic primitive.');
    }
    if (c.test === 'test_issue_4311_slow' && c.line === 260) {
      return nonholomorphicPrimitive('x*Abs(x**2 - 9)', 'The complex modulus in the integrand makes it nonholomorphic.');
    }
  }
  if (c.module !== 'sympy.integrals.tests.test_integrals') return undefined;
  return fixtures[`${c.test}:${c.line}`];
}
