// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const zetaFixtures: Readonly<Record<string, Fixture>> = {
  'test_dirichlet_eta_eval:96': {
    api: ['I', 'dirichletEta'],
    body: `
      const value = dirichletEta(I, I).evalf(10).toComplex();
      // Check the reference's decimal precision without depending on complex-float formatting.
      expect(Math.abs(value.re - 3.462349253)).toBeLessThan(5e-10);
      expect(Math.abs(value.im - 0.220285771)).toBeLessThan(5e-10);
    `,
  },
};

const regularizedBeta = (fromZero: boolean): Fixture => ({
  api: ['Fn', 'betaincRegularized', 'symbols', ...(fromZero ? ['S'] : [])],
  body: `
      const [a, b, x1${fromZero ? '' : ', x2'}] = symbols('a b x1${fromZero ? '' : ' x2'}');
      const args = [a, b, ${fromZero ? 'S.Zero, x1' : 'x1, x2'}] as const;
      const value = betaincRegularized(...args);
      expect(value).toBeInstanceOf(Fn);
      expect(value.key).toBe(new Fn('betainc_regularized', args).key);
    `,
});

const betaFixtures: Readonly<Record<string, Fixture>> = {
  'test_betainc_regularized:79': regularizedBeta(false),
  'test_betainc_regularized:80': regularizedBeta(true),
};

const gammaFixtures: Readonly<Record<string, Fixture>> = {
  'test_loggamma:528': {
    api: ['loggamma'],
    body: `
      expect(() => Reflect.apply(loggamma, undefined, [2, 3])).toThrow(TypeError);
    `,
  },
};

const hyperFixtures: Readonly<Record<string, Fixture>> = {
  'test_hyper:70': {
    api: ['Hyper', 'Sym', 'hyper', 'rational'],
    body: `
      const z = new Sym('z');
      const value = hyper([1, 2], [1], z, { evaluate: false });
      expect(value).toBeInstanceOf(Hyper);
      expect(value.key).toBe(new Hyper([z, rational(1), rational(2), rational(1)], 2).key);
    `,
  },
};

const twoArgumentBesselFunctions = new Set(['besselj', 'bessely', 'besseli', 'besselk', 'hankel1', 'hankel2', 'jn', 'yn']);

function besselFixture(c: { test?: string; line?: number; fn: string }): Fixture | undefined {
  if (c.test === 'test_marcumq' && c.line === 782 && c.fn === '.evalf') {
    return {
      api: ['Float', 'Lt', 'abs', 'marcumq', 'rewrite', 'sub'],
      checks: ['holds'],
      body: `
      const value = rewrite(marcumq(5, -2, 3), 'Integral').evalf(10);
      expect(holds(Lt(abs(sub(value, new Float(0.7905769565))), new Float(0.000001)))).toBe(true);
      `,
    };
  }
  if (c.test === 'test_bessel_twoinputs' && twoArgumentBesselFunctions.has(c.fn) && (c.line === 43 || c.line === 44)) {
    const args = c.line === 43 ? '1' : '1, 2, 3';
    return {
      api: [c.fn],
      body: `
        expect(() => Reflect.apply(${c.fn}, undefined, [${args}])).toThrow(TypeError);
      `,
    };
  }
  return undefined;
}

const errorFunctionInverse = (name: string, inverseName: string): Fixture => ({
  api: ['Sym', 'inverse', name, inverseName],
  body: `
      const x = new Sym('x');
      expect(inverse(${name}(x))).toBe(${inverseName});
    `,
});

const errorFunctionFixtures: Readonly<Record<string, Fixture>> = {
  'test_erf:108': errorFunctionInverse('erf', 'erfinv'),
  'test_erfc:193': errorFunctionInverse('erfc', 'erfcinv'),
  'test_erfinv:336': errorFunctionInverse('erfinv', 'erf'),
  'test_erfcinv:354': errorFunctionInverse('erfcinv', 'erfc'),
  'test_si:658': {
    api: ['Dummy', 'Si', 'Sym', 'dummyEq', 'integral', 'rewrite', 'sinc'],
    body: `
      const x = new Sym('x');
      const t = new Dummy('t');
      expect(dummyEq(rewrite(Si(x), 'sinc'), integral(sinc(t), [t, 0, x]))).toBe(true);
    `,
  },
};

export function specialFunctionsFixture(c: { module: string; test?: string; line?: number; fn: string }): Fixture | undefined {
  const module = c.module;
  const key = `${c.test}:${c.line}`;
  if (module === 'sympy.functions.special.tests.test_zeta_functions') return zetaFixtures[key];
  if (module === 'sympy.functions.special.tests.test_beta_functions') return betaFixtures[key];
  if (module === 'sympy.functions.special.tests.test_gamma_functions') return gammaFixtures[key];
  if (module === 'sympy.functions.special.tests.test_hyper') return hyperFixtures[key];
  if (module === 'sympy.functions.special.tests.test_bessel') return besselFixture(c);
  if (module === 'sympy.functions.special.tests.test_error_functions') return errorFunctionFixtures[key];
  return undefined;
}
