// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly imports: Readonly<Record<string, readonly string[]>>;
  readonly helpers?: readonly string[];
  readonly body: string;
}

interface FixtureCase {
  readonly module: string;
  readonly test?: string;
  readonly line?: number;
  readonly fn: string;
  readonly expected: string;
  readonly self?: { readonly t: string; readonly [key: string]: unknown };
}

function ringTrigFixture(fn: 'rsCos' | 'rsSin', index: number, expected: string): Fixture {
  return {
    imports: { index: ['QQ', 'parse', 'ring', 'rsCosSin', fn] },
    helpers: ['at', 'pyEquals'],
    body: `
      const [R] = ring('x,y', QQ);
      const x = at(R.gens, 0);
      const p = x.pow(2).add(x).add(1);
      const result = at(rsCosSin(p, x, 5), ${index});
      expect(pyEquals(result, ${fn}(p, x, 5))).toBe(true);
      expect(pyEquals(result, result.ring.fromExpr(parse(${JSON.stringify(expected)})))).toBe(true);
    `,
  };
}

function groebnerFixture(order: 'lex' | 'grlex', expected: string): Fixture {
  return {
    imports: { index: ['PolyRing', 'ZZ', 'ex', 'groebnerInRing', 'symbols'] },
    helpers: ['sympyStr'],
    body: `
      const R = new PolyRing(symbols('x t'), ZZ, '${order}');
      const ideal = [
        R.fromExpr(ex\`9*x**8 + 36*x**7 - 32*x**6 - 252*x**5 - 78*x**4 + 468*x**3 + 288*x**2 - 108*x + 9\`),
        R.fromExpr(ex\`-72*x**7*t - 72*x**7 - 252*x**6*t - 256*x**6 + 192*x**5*t + 192*x**5 + 1260*x**4*t + 1280*x**4 + 312*x**3*t + 312*x**3 - 404*x**2*t - 576*x*t - 576*x + 108*t + 96\`),
      ];
      expect(sympyStr(groebnerInRing(ideal, R, 'buchberger'))).toBe(${JSON.stringify(expected)});
    `,
  };
}

function primeFixture(p: number, operation: 'pow(2)' | 'asSubmodule()', expected: string): Fixture {
  return {
    imports: { index: ['DM', 'Poly', 'PowerBasis', 'Submodule', 'Sym', 'ZZ', 'add', 'pow', 'primeDecomp', 'rational'] },
    helpers: ['at', 'pyEquals', 'sympyMatches'],
    body: `
      const x = new Sym('x');
      const T = Poly.from(add(pow(x, 2), ${p === 2 ? 3 : -21}), [x], { domain: ZZ });
      const ZK = new Submodule(new PowerBasis(T), DM([[2, 1], [0, 1]], ZZ), 2n);
      const p = ${p};
      const P = primeDecomp(p, { T, ZK, dK: rational(${p === 2 ? -3 : 21}) });
      const result = at(P, 0).${operation};
      expect(pyEquals(result, ZK.mul(p))).toBe(true);
      expect(sympyMatches(result, ${JSON.stringify(expected)})).toBe(true);
    `,
  };
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'sympy.polys.tests.test_polymatrix:test_polymatrix_constructor:78:MutablePolyDenseMatrix': {
    imports: { index: ['PolyMatrix', 'PolyMatrixRing', 'QQ', 'symbols'] },
    helpers: ['at'],
    body: `
      const [x, y] = symbols('x y');
      const matrix = new PolyMatrix(1, 2, (_i, j) => at([x, y], j));
      expect(matrix.equals(new PolyMatrix([[x, y]], { ring: new PolyMatrixRing(QQ, [x, y]) }))).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polymatrix:test_polymatrix_arithmetic:141:.__sub__': {
    imports: { index: ['PolyMatrix', 'PolyMatrixRing', 'QQ', 'Sym', 'sub'] },
    body: `
      const x = new Sym('x');
      const M = new PolyMatrix([[1, 2], [3, 4]], { ring: new PolyMatrixRing(QQ, [x]) });
      // @ts-expect-error -- the public types reject the operands as well
      expect(() => sub(1, M)).toThrow(TypeError);
    `,
  },
  'sympy.polys.tests.test_polymatrix:test_polymatrix_arithmetic:148:.__mul__': {
    imports: { index: ['PolyMatrix', 'PolyMatrixRing', 'QQ', 'Sym', 'mul'] },
    body: `
      const x = new Sym('x');
      const M = new PolyMatrix([[1, 2], [3, 4]], { ring: new PolyMatrixRing(QQ, [x]) });
      // @ts-expect-error -- the public types reject the operands as well
      expect(() => mul([], M)).toThrow(TypeError);
    `,
  },
  'sympy.polys.numberfields.tests.test_subfield:test_primitive_element:267:primitive_element': {
    imports: { index: ['Poly', 'Sym', 'pow', 'primitiveElement', 'sqrt', 'sub'] },
    helpers: ['pyEquals'],
    body: `
      const x = new Sym('x');
      const [minimal, coeffs] = primitiveElement([sqrt(2)]);
      const actual = Poly.from(minimal, undefined, { pure: true });
      const expected = Poly.from(sub(pow(x, 2), 2), [x]);
      expect(pyEquals([actual, coeffs], [expected, [1]])).toBe(true);
      expect(actual.domain).toBe('ZZ');
    `,
  },
  'sympy.polys.numberfields.tests.test_subfield:test_issue_27798:317:.__add__': {
    imports: { index: ['CRootOf', 'Poly', 'QQ', 'Sym', 'ex', 'mul'] },
    body: `
      const x = new Sym('x');
      const f = ex\`49*x**3 - 49*x**2 + 14*x - 1\`;
      const f1 = QQ.algebraicField(new CRootOf(f, 2));
      const f2 = QQ.algebraicField(new CRootOf(f, 0));
      const actual = Poly.from(x, [x], { domain: f1 }).add(Poly.from(x, [x], { domain: f2 }));
      const expected = Poly.from(mul(2, x), [x], { domain: f2 });
      expect(actual.eq(expected)).toBe(true);
      expect(actual.domain).toBe(expected.domain);
    `,
  },
  'sympy.polys.tests.test_ring_series:test_cos_sin:407:rs_cos_sin': ringTrigFixture('rsCos', 0,
    '-11/24*(cos(1))*x**4 - (cos(1))*x**3 - 1/2*(cos(1))*x**2 + (cos(1)) + 1/2*x**4*(sin(1)) + 1/6*x**3*(sin(1)) - x**2*(sin(1)) - x*(sin(1))'),
  'sympy.polys.tests.test_ring_series:test_cos_sin:408:rs_cos_sin': ringTrigFixture('rsSin', 1,
    '-1/2*(cos(1))*x**4 - 1/6*(cos(1))*x**3 + (cos(1))*x**2 + (cos(1))*x - 11/24*x**4*(sin(1)) - x**3*(sin(1)) - 1/2*x**2*(sin(1)) + (sin(1))'),
  'sympy.polys.tests.test_ring_series:test_puiseux_algebraic:691:.to_dict': {
    imports: { index: ['PuiseuxRing', 'QQ', 'add', 'ex', 'rational', 'sqrt', 'sub', 'symbols'] },
    helpers: ['pyEquals'],
    body: `
      const sqrt2 = sqrt(2);
      const K = QQ.algebraicField(sqrt2);
      const R = new PuiseuxRing(symbols('x y'), K);
      const p = R.fromExpr(ex\`(1 + sqrt(2))*x**(1/2) + (1 - sqrt(2))*y**(2/3)\`);
      const expected = new Map([
        [[rational(1, 2), rational(0)], K.fromSympy(add(1, sqrt2))],
        [[rational(0), rational(2, 3)], K.fromSympy(sub(1, sqrt2))],
      ]);
      expect(pyEquals(p.toDict(), expected)).toBe(true);
    `,
  },
};

export function polysRemainderFixture(c: FixtureCase): Fixture | undefined {
  const key = `${c.module}:${c.test}:${c.line}:${c.fn}`;
  switch (key) {
    case 'sympy.polys.tests.test_groebnertools:test_benchmark_czichowski_buchberger:260:groebner':
      return groebnerFixture('lex', c.expected);
    case 'sympy.polys.tests.test_groebnertools:test_benchmark_czichowski_buchberger:284:groebner':
      return groebnerFixture('grlex', c.expected);
    case 'sympy.polys.numberfields.tests.test_primes:test_decomp_4:122:.__pow__':
      if (c.self?.['p'] === '3' || c.self?.['p'] === '7') return primeFixture(Number(c.self['p']), 'pow(2)', c.expected);
      return undefined;
    case 'sympy.polys.numberfields.tests.test_primes:test_decomp_5:147:.as_submodule':
      return primeFixture(2, 'asSubmodule()', c.expected);
    default:
      return fixtures[key];
  }
}
