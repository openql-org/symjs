// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import type { Tree } from '../harness';

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_laplace:test_laplace_transform:433': {
    api: ['DiracDelta', 'laplaceTransform', 'parse', 'symbols'],
    helpers: ['recordCorrectedReference', 'sympyStr'],
    body: `
      const [t, s] = symbols('t s');
      const input = DiracDelta(parse('t*(1 - t)', { symbols: { t } }));
      const result = sympyStr(laplaceTransform(input, t, s, { noconds: false, simplify: false }), 't');
      expect(result).toBe('(1 + exp(-s), -oo, True)');
      recordCorrectedReference(result, '(1 - exp(-s), -oo, True)',
        'Both simple roots of t*(1 - t) have absolute derivative 1, so both deltas contribute with positive weight.');
    `,
  },
  'test_laplace:test_inverse_laplace_transform:585': {
    api: ['Sym', 'inverseLaplaceTransform', 'parse', 'simplify'],
    helpers: ['recordCorrectedReference', 'sympyStr'],
    body: `
      const a = new Sym('a', { positive: true });
      const b = new Sym('b', { positive: true });
      const s = new Sym('s');
      const t = new Sym('t', { real: true });
      const symbols = { a, b, s, t };
      const input = parse('(a - b)*sqrt(s)/((sqrt(s) + sqrt(a))*(s - b))', { symbols });
      const result = inverseLaplaceTransform(input, s, t);
      const expected = parse('(sqrt(a)*sqrt(b)*exp(b*t)*erf(sqrt(b)*sqrt(t)) + a*exp(a*t)*erfc(sqrt(a)*sqrt(t)) - b*exp(b*t))*Heaviside(t)', { symbols });
      expect(simplify(result.sub(expected)).equals(0)).toBe(true);
      recordCorrectedReference(sympyStr(result),
        '(sqrt(a)*sqrt(b)*exp(b*t)*erfc(sqrt(b)*sqrt(t)) + a*exp(a*t)*erfc(sqrt(a)*sqrt(t)) - b*exp(b*t))*Heaviside(t)',
        'Partial fractions in sqrt(s) pair the terms 1/(sqrt(s) - sqrt(b)) and 1/(sqrt(s) + sqrt(b)). Inverting that pair gives erf in the term with coefficient sqrt(a)*sqrt(b).');
    `,
  },
  'test_transforms:test_mellin_transform2:168': {
    api: ['mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'sympyStr'],
    body: `
      const [x, s] = symbols('x s');
      const input = parse('log(x)/(x + 1)', { symbols: { x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(result.slice(1), 'tt')).toBe('((0, 1), True)');
    `,
  },
  'test_transforms:test_mellin_transform2:169': {
    api: ['hyperexpand', 'mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'at', 'sympyStr'],
    checks: ['pyHas'],
    body: `
      const [x, s] = symbols('x s');
      const input = parse('log(x)/(x + 1)', { symbols: { x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(pyHas([hyperexpand(at(result, 0), { allowHyper: true })], [{ fn: 'meijerg' }]))).toBe('False');
    `,
  },
  'test_transforms:test_mellin_transform2:171': {
    api: ['mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'sympyStr'],
    body: `
      const [x, s] = symbols('x s');
      const input = parse('log(x)**2/(x + 1)', { symbols: { x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(result.slice(1), 'tt')).toBe('((0, 1), True)');
    `,
  },
  'test_transforms:test_mellin_transform2:172': {
    api: ['hyperexpand', 'mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'at', 'sympyStr'],
    checks: ['pyHas'],
    body: `
      const [x, s] = symbols('x s');
      const input = parse('log(x)**2/(x + 1)', { symbols: { x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(pyHas([hyperexpand(at(result, 0), { allowHyper: true })], [{ fn: 'meijerg' }]))).toBe('False');
    `,
  },
  'test_transforms:test_mellin_transform2:174': {
    api: ['mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'sympyStr'],
    body: `
      const [x, s] = symbols('x s');
      const input = parse('log(x)/(x + 1)**2', { symbols: { x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(result.slice(1), 'tt')).toBe('((0, 2), True)');
    `,
  },
  'test_transforms:test_mellin_transform2:175': {
    api: ['hyperexpand', 'mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'at', 'sympyStr'],
    checks: ['pyHas'],
    body: `
      const [x, s] = symbols('x s');
      const input = parse('log(x)/(x + 1)**2', { symbols: { x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(pyHas([hyperexpand(at(result, 0), { allowHyper: true })], [{ fn: 'meijerg' }]))).toBe('False');
    `,
  },
  'test_transforms:test_mellin_transform_bessel:213': {
    api: ['mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'sympyStr'],
    body: `
      const [a, x, s] = symbols('a x s');
      const input = parse('besselj(a, sqrt(x))**2 + besselj(-a, sqrt(x))**2', { symbols: { a, x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(result.slice(1), 'tt')).toBe('((Max(-re(a), re(a)), 1/2), True)');
    `,
  },
  'test_transforms:test_mellin_transform_bessel:240': {
    api: ['mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'sympyStr'],
    body: `
      const [a, x, s] = symbols('a x s');
      const input = parse('bessely(a, sqrt(x))**2', { symbols: { a, x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(result.slice(1), 'tt')).toBe('((Max(0, -re(a), re(a)), 1/2), True)');
    `,
  },
  'test_transforms:test_mellin_transform_bessel:270': {
    api: ['mellinTransform', 'parse', 'symbols'],
    helpers: ['asItems', 'sympyStr'],
    body: `
      const [a, x, s] = symbols('a x s');
      const input = parse('exp(-x/2)*besselk(a, x/2)', { symbols: { a, x } });
      const result = asItems(mellinTransform(input, x, s));
      expect(sympyStr(result.slice(1), 'tt')).toBe('((Max(-re(a), re(a)), oo), True)');
    `,
  },
  'test_transforms:test_mellin_transform_bessel:268': {
    api: ['TR8', 'expand', 'expandFunc', 'gammasimp', 'mellinTransform', 'parse', 'symbols', 'trigsimp'],
    helpers: ['asItems', 'at', 'sympyStr'],
    body: `
      const [a, x, s] = symbols('a x s');
      const input = parse('exp(-x/2)*besselk(a, x/2)', { symbols: { a, x } });
      const result = asItems(mellinTransform(input, x, s));
      const expanded = expandFunc(at(result, 0));
      const actual = gammasimp(trigsimp(gammasimp(expanded)));
      const expected = parse('2*pi**(3/2)*cos(pi*s)*gamma(1/2 - s)/((cos(2*pi*a) - cos(2*pi*s))*gamma(-a - s + 1)*gamma(a - s + 1))', { symbols: { a, s } });
      expect(sympyStr(expand(TR8(actual), { mul: true }))).toBe(sympyStr(expand(TR8(expected), { mul: true })));
    `,
  },
  'test_laplace:test_laplace_transform:481': {
    api: ['Matrix', 'exp', 'laplaceTransform', 'mul', 'neg', 'symbols'],
    helpers: ['sympyStr'],
    body: `
      const [t, s] = symbols('t s');
      const diagonal = exp(t), offDiagonal = mul(t, exp(neg(t)));
      const input = Matrix.of([[diagonal, offDiagonal], [offDiagonal, diagonal]]);
      expect(sympyStr(laplaceTransform(input, t, s, { legacyMatrix: true }), 't')).toBe('Matrix([[(1/(s - 1), 1, True), ((s + 1)**(-2), -1, True)], [((s + 1)**(-2), -1, True), (1/(s - 1), 1, True)]])');
    `,
  },
  'test_laplace:test_laplace_transform:484': {
    api: ['Matrix', 'exp', 'laplaceTransform', 'mul', 'neg', 'symbols'],
    helpers: ['sympyStr'],
    body: `
      const [t, s] = symbols('t s');
      const diagonal = exp(t), offDiagonal = mul(t, exp(neg(t)));
      const input = Matrix.of([[diagonal, offDiagonal], [offDiagonal, diagonal]]);
      expect(sympyStr(laplaceTransform(input, t, s, { legacyMatrix: false }), 't')).toBe('(Matrix([[1/(s - 1), (s + 1)**(-2)], [(s + 1)**(-2), 1/(s - 1)]]), 1, True)');
    `,
  },
  'test_laplace:test_laplace_transform:488': {
    api: ['Matrix', 'exp', 'laplaceTransform', 'mul', 'neg', 'symbols'],
    helpers: ['sympyStr'],
    body: `
      const [t, s] = symbols('t s');
      const diagonal = exp(t), offDiagonal = mul(t, exp(neg(t)));
      const input = Matrix.of([[diagonal, offDiagonal], [offDiagonal, diagonal]]);
      expect(sympyStr(laplaceTransform(input, t, s, { legacyMatrix: false, noconds: true }), 't')).toBe('Matrix([[1/(s - 1), (s + 1)**(-2)], [(s + 1)**(-2), 1/(s - 1)]])');
    `,
  },
  'test_laplace:test_inverse_laplace_transform_old:709': {
    api: ['Heaviside', 'S', 'Sym', 'add', 'besselj', 'inverseLaplaceTransform', 'mul', 'neg', 'pow', 'rewrite', 'symbols'],
    body: `
      const [s, t] = symbols('s t');
      const a = new Sym('a', { positive: true });
      const b = new Sym('b', { positive: true });
      const radicand = add(pow(s, 2), pow(a, 2)), root = pow(radicand, S.Half);
      const input = mul(pow(a, b), pow(add(s, root), neg(b)), pow(root, -1));
      const result = rewrite(inverseLaplaceTransform(input, s, t, undefined, { simplify: true }), 'exp', { pattern: [], deep: true, hints: {} });
      expect(result.equals(mul(Heaviside(t), besselj(b, mul(a, t))))).toBe(true);
    `,
  },
  'test_laplace:test_inverse_laplace_transform_old:747:nonreal': {
    api: ['DiracDelta', 'Sym', 'exp', 'inverseLaplaceTransform', 'mul', 'symbols'],
    body: `
      const [s, t] = symbols('s t');
      const z = new Sym('z', { extendedReal: false });
      const [result] = inverseLaplaceTransform(exp(mul(s, z)), s, t, undefined, { noconds: false });
      expect(result.func).not.toBe(DiracDelta(t).func);
    `,
  },
  'test_laplace:test_inverse_laplace_transform_old:747:imaginary': {
    api: ['DiracDelta', 'Sym', 'exp', 'inverseLaplaceTransform', 'mul', 'symbols'],
    body: `
      const [s, t] = symbols('s t');
      const z = new Sym('z', { imaginary: true, zero: false });
      const [result] = inverseLaplaceTransform(exp(mul(s, z)), s, t, undefined, { noconds: false });
      expect(result.func).not.toBe(DiracDelta(t).func);
    `,
  },
};

export function integralTransformFixture(c: { module: string; test?: string; line?: number; self?: Tree }): Fixture | undefined {
  if (!c.module.startsWith('sympy.integrals.tests.')) return undefined;
  const module = c.module.slice('sympy.integrals.tests.'.length);
  const key = `${module}:${c.test}:${c.line}`;
  if (key === 'test_laplace:test_inverse_laplace_transform_old:747') {
    // One upstream assertion is replayed for each set of assumptions on z.
    const receiver = JSON.stringify(c.self);
    if (receiver?.includes('"extended_real":false')) return fixtures[`${key}:nonreal`];
    if (receiver?.includes('"imaginary":true')) return fixtures[`${key}:imaginary`];
  }
  return fixtures[key];
}
