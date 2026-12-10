// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { polysRemainderFixture } from './polys-remainder-fixtures';

interface Fixture {
  readonly imports: Readonly<Record<string, readonly string[]>>;
  readonly helpers?: readonly string[];
  readonly body: string;
}

function densePairProduct(left: unknown[], right: unknown[], depth: number, expected: unknown[]): Fixture {
  return {
    imports: { index: ['ZZ', 'dmpApplyPairs'] },
    helpers: ['pyEquals'],
    body: `
      const product = dmpApplyPairs(${JSON.stringify(left)}, ${JSON.stringify(right)}, (a, b) => ZZ.convert(a) * ZZ.convert(b), [], ${depth}, ZZ);
      expect(pyEquals(product, ${JSON.stringify(expected)})).toBe(true);
    `,
  };
}

function legacyCoefficient(ground: 'ZZ' | 'QQ', fraction: boolean, reference: string): Fixture {
  return {
    imports: { index: ['DMPJs', 'Poly', ground, 'symbols'] },
    helpers: ['recordEquivalent', 'sympyStr'],
    body: `
      const [x, y] = symbols('x y');
      const ring = ${ground}.oldPolyRing(x);
      const polynomial = ring.fromList([1, 1]);
      const domain = ${fraction ? 'ring.getField()' : 'ring'};
      const coefficient = ${fraction ? 'domain.new(polynomial)' : 'polynomial'};
      const result = Poly.from(coefficient, [y], { domain }).rep;
      const target = ${ground}.${fraction ? 'fracField' : 'polyRing'}(x);
      const expected = new DMPJs([target.convert(coefficient.toSympy())], target, 0);
      expect(result.dom.equals(target) && result.equals(expected)).toBe(true);
      recordEquivalent(sympyStr(result), '${reference}');
    `,
  };
}

function idealCheck(body: string, symbols = 'x y', local = false): Fixture {
  return {
    imports: { index: ['Expr', 'QQ', 'add', 'mul', 'pow', 'symbols', ...(local ? ['PolynomialRingBase'] : [])] },
    helpers: ['asInstance', 'pyEquals'],
    body: `
      const [${symbols.replaceAll(' ', ', ')}] = symbols('${symbols}');
      const ring = ${local ? "new PolynomialRingBase(QQ, [x, y, z], 'ilex')" : `QQ.oldPolyRing(${symbols.replaceAll(' ', ', ')})`};
      ${body.split('\n').join('\n      ')}
    `,
  };
}

function integerDivisionDomain(operation: 'divAuto' | 'rem' | 'quo' | 'exquo'): Fixture {
  return {
    imports: { index: ['Poly', 'Sym', 'ZZ', 'pow'] },
    body: `
      const x = new Sym('x');
      const dividend = Poly.from(pow(x, 2));
      const divisor = Poly.from(x);
      ${operation === 'divAuto' ? 'const [quotient, remainder] = dividend.divAuto(divisor);\n      expect(quotient.getDomain().equals(ZZ) && remainder.getDomain().equals(ZZ)).toBe(true);'
        : `expect(dividend.${operation}(divisor).getDomain().equals(ZZ)).toBe(true);`}
    `,
  };
}

function cancelNoncommutative(input: string, expected: string): Fixture {
  return {
    imports: { index: ['add', 'cancel', 'mul', 'parse'], checks: ['RecordedExtension'] },
    body: `
      const e = parse('x/(x + x*y)');
      const c = parse('1/(1 + y)');
      const foo = (arg: typeof e) => new RecordedExtension('foo', [arg], 'test_noncommutative.<locals>.foo', false);
      expect(cancel(${input}).equals(${expected})).toBe(true);
    `,
  };
}

function groebnerMetadata(property: 'domain' | 'order', expected: 'ZZ' | 'grevlex'): Fixture {
  return {
    imports: { index: ['groebner', 'parse', 'symbols', expected] },
    body: `
      const [x, y] = symbols('x y');
      const basis = groebner([parse('x*y - 2*y'), parse('2*y**2 - x**2')], [x, y], 'grevlex');
      expect(basis.${property}).toBe(String(${expected}));
    `,
  };
}

function complexRootIntervals(coeffs: readonly number[], denominator: number | undefined, expected: readonly string[][][]): Fixture {
  return {
    imports: { index: denominator === undefined ? ['isolateComplexRootsSqf'] : ['isolateComplexRootsSqf', 'rational'] },
    body: `
      const intervals = isolateComplexRootsSqf([${coeffs.map(value => `${value}n`).join(', ')}]${denominator === undefined ? '' : `, { eps: rational(1, ${denominator}) }`});
      const bounds = intervals.map(interval => interval.asTuple().map(point => point.map(String)));
      expect(bounds).toEqual(${JSON.stringify(expected)});
    `,
  };
}

function clonedOptions(
  stage: 'before' | 'original' | 'clone', check: 'domain' | 'order',
): Fixture {
  const clone = stage === 'before' ? '' : stage === 'clone'
    ? "const copy = original.clone({ gens: [x, y], order: 'lex' });"
    : "original.clone({ gens: [x, y], order: 'lex' });";
  const target = stage === 'clone' ? 'copy' : 'original';
  return {
    imports: { index: check === 'domain' ? ['Options', 'ZZ', 'symbols'] : ['Options', 'symbols'] },
    body: `
      const [x, y, z] = symbols('x y z');
      const original = new Options([x, y, z], { domain: 'ZZ' });
      ${clone ? `${clone}\n      ` : ''}${check === 'domain' ? `expect(${target}.domain?.equals(ZZ)).toBe(true);`
        : `expect(${target}.has('order')).toBe(${stage === 'clone'});`}
    `,
  };
}

function namedPolynomialEquality(
  operation: string, args: string, variables: string, expression: string, domain: string,
): Fixture {
  return {
    imports: { index: ['Poly', 'parse', 'symbols', operation] },
    body: `
      const [${variables}] = symbols('${variables.replaceAll(', ', ' ')}');
      const actual = ${operation}(${args}, { polys: true });
      const expected = Poly.from(parse(${JSON.stringify(expression)}), [x], { domain: '${domain}' });
      expect(actual.eq(expected)).toBe(true);
    `,
  };
}

function integerFactorSet(input: string, expected: readonly (readonly [string, number])[]): Fixture {
  return {
    imports: { index: ['PolyRing', 'Sym', 'ZZ', 'parse'] },
    helpers: ['pyEquals'],
    body: `
      const ring = new PolyRing([new Sym('x')], ZZ, 'lex');
      const input = ring.fromExpr(parse(${JSON.stringify(input)}));
      const [, factors] = ring.dupZzFactor(input);
      const expected = [${expected.map(([factor, multiplicity]) =>
        `[ring.fromExpr(parse(${JSON.stringify(factor)})), ${multiplicity}]`).join(', ')}];
      expect(pyEquals(new Set(factors), new Set(expected))).toBe(true);
    `,
  };
}

function sparseStack(
  method: 'hstack' | 'vstack', second: string, rows: number[][],
): Fixture {
  return {
    imports: { index: ['SDM', 'ZZ'] },
    body: `
      const matrix = (rows: number[][]) => SDM.fromList(rows, [rows.length, rows[0]!.length], ZZ);
      const a = matrix([[0, 1], [0, 0]]);
      const expected = ${second ? `matrix(${JSON.stringify(rows)})` : 'a'};
      expect(a.${method}(${second}).equals(expected)).toBe(true);
    `,
  };
}

const unevaluatedCancellation = `(2*1*(x - 1/x)/(x*(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x -
        1/x)) - 2/x)) - 2*1*((x - 1/x)/((x*(x - 1/x)**2)) - 1/(x*(x -
        1/x)))*((-x + 1/x)*((x - 1/x)/((x*(x - 1/x)**2)) - 1/(x*(x -
        1/x)))/(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x - 1/x)) -
        2/x) + 1)*((x - 1/x)/((x - 1/x)**2) - ((x - 1/x)/((x*(x - 1/x)**2)) -
        1/(x*(x - 1/x)))**2/(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x
        - 1/x)) - 2/x) - 1/(x - 1/x))*(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) -
        1/(x**2*(x - 1/x)) - 2/x)/x - 1/x)*(((-x + 1/x)/((x*(x - 1/x)**2)) +
        1/(x*(x - 1/x)))*((-(x - 1/x)/(x*(x - 1/x)) - 1/x)*((x - 1/x)/((x*(x -
        1/x)**2)) - 1/(x*(x - 1/x)))/(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) -
        1/(x**2*(x - 1/x)) - 2/x) - 1 + (x - 1/x)/(x - 1/x))/((x*((x -
        1/x)/((x - 1/x)**2) - ((x - 1/x)/((x*(x - 1/x)**2)) - 1/(x*(x -
        1/x)))**2/(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x - 1/x)) -
        2/x) - 1/(x - 1/x))*(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x
        - 1/x)) - 2/x))) + ((x - 1/x)/((x*(x - 1/x))) + 1/x)/((x*(2*x - (-x +
        1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x - 1/x)) - 2/x))) + 1/x)/(2*x +
        2*((x - 1/x)/((x*(x - 1/x)**2)) - 1/(x*(x - 1/x)))*((-(x - 1/x)/(x*(x
        - 1/x)) - 1/x)*((x - 1/x)/((x*(x - 1/x)**2)) - 1/(x*(x - 1/x)))/(2*x -
        (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x - 1/x)) - 2/x) - 1 + (x -
        1/x)/(x - 1/x))/((x*((x - 1/x)/((x - 1/x)**2) - ((x - 1/x)/((x*(x -
        1/x)**2)) - 1/(x*(x - 1/x)))**2/(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2)
        - 1/(x**2*(x - 1/x)) - 2/x) - 1/(x - 1/x))*(2*x - (-x + 1/x)/(x**2*(x
        - 1/x)**2) - 1/(x**2*(x - 1/x)) - 2/x))) - 2*((x - 1/x)/((x*(x -
        1/x))) + 1/x)/(x*(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x -
        1/x)) - 2/x)) - 2/x) - ((x - 1/x)/((x*(x - 1/x)**2)) - 1/(x*(x -
        1/x)))*((-x + 1/x)*((x - 1/x)/((x*(x - 1/x)**2)) - 1/(x*(x -
        1/x)))/(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x - 1/x)) -
        2/x) + 1)/(x*((x - 1/x)/((x - 1/x)**2) - ((x - 1/x)/((x*(x - 1/x)**2))
        - 1/(x*(x - 1/x)))**2/(2*x - (-x + 1/x)/(x**2*(x - 1/x)**2) -
        1/(x**2*(x - 1/x)) - 2/x) - 1/(x - 1/x))*(2*x - (-x + 1/x)/(x**2*(x -
        1/x)**2) - 1/(x**2*(x - 1/x)) - 2/x)) + (x - 1/x)/((x*(2*x - (-x +
        1/x)/(x**2*(x - 1/x)**2) - 1/(x**2*(x - 1/x)) - 2/x))) - 1/x`;

const fixtures: Readonly<Record<string, Fixture>> = {
  'sympy.polys.tests.test_polytools:test_issue_9585:1634:diff': {
    imports: { index: ['Poly', 'PolyDerivative', 'diff', 'parse', 'symbols'] },
    body: `
      const [x] = symbols('x');
      const input = Poly.from(parse('x**2 + x', { symbols: { x } }), [x]);
      const held = diff(input, x, { evaluate: false });
      expect(held.equals(new PolyDerivative(input, x))).toBe(true);
      expect(String(held)).toBe("Derivative(Poly(x**2 + x, x, domain='ZZ'), x)");
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_add:450:.__add__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ);
      const list = [[2, 3], [3, 4]];
      // @ts-expect-error -- the left operand is intentionally not a DomainMatrix.
      expect(() => DomainMatrix.add(list, matrix)).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_sub:487:.__sub__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ);
      const list = [[2, 3], [3, 4]];
      // @ts-expect-error -- the left operand is intentionally not a DomainMatrix.
      expect(() => DomainMatrix.sub(list, matrix)).toThrow(TypeError);
    `,
  },
  'sympy.polys.domains.tests.test_polynomialring:test_localring:51:.__truediv__': {
    imports: { index: ['DomainScalar', 'PolynomialRingBase', 'QQ', 'symbols'] },
    body: `
      const [x, y] = symbols('x y');
      const ring = new PolynomialRingBase(QQ, [x, y], 'ilex');
      const Y = new DomainScalar(ring.toSympy(ring.convert(y)), ring);
      // @ts-expect-error -- x is passed without conversion to a ring element.
      expect(() => DomainScalar.exquo(x, Y)).toThrow(TypeError);
    `,
  },
  'sympy.polys.domains.tests.test_polynomialring:test_localring:52:.__truediv__': {
    imports: { index: ['DomainScalar', 'PolynomialRingBase', 'QQ', 'symbols'] },
    body: `
      const [x, y] = symbols('x y');
      const ring = new PolynomialRingBase(QQ, [x, y], 'ilex');
      const X = new DomainScalar(ring.toSympy(ring.convert(x)), ring);
      // @ts-expect-error -- y is passed without conversion to a ring element.
      expect(() => DomainScalar.exquo(X, y)).toThrow(TypeError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_cancel:3481:cancel': {
    imports: { index: ['S', 'cancel', 'parse'] },
    body: `
      const input = parse(${JSON.stringify(unevaluatedCancellation)}, { evaluate: false });
      expect(cancel(input, { signsimp: false })).toBe(S.NaN);
    `,
  },
  'sympy.polys.tests.test_polytools:test_primitive:2345:primitive': {
    imports: { index: ['ComputationFailed', 'polyPrimitive'] },
    body: `
      expect(() => polyPrimitive(4)).toThrow(ComputationFailed);
    `,
  },
  'sympy.polys.tests.test_polytools:test_poly_from_domain_element:354:.rep':
    legacyCoefficient('ZZ', false, 'DMP_Python([DMP_Python([1, 1], ZZ)], ZZ[x])'),
  'sympy.polys.tests.test_polytools:test_poly_from_domain_element:356:.rep':
    legacyCoefficient('ZZ', true, 'DMP_Python([DMF(([1, 1], [1]), ZZ)], ZZ(x))'),
  'sympy.polys.tests.test_polytools:test_poly_from_domain_element:359:.rep':
    legacyCoefficient('QQ', false, 'DMP_Python([DMP_Python([MPQ(1,1), MPQ(1,1)], QQ)], QQ[x])'),
  'sympy.polys.tests.test_polytools:test_poly_from_domain_element:361:.rep':
    legacyCoefficient('QQ', true, 'DMP_Python([DMF(([MPQ(1,1), MPQ(1,1)], [MPQ(1,1)]), QQ)], QQ(x))'),
  'sympy.polys.tests.test_polytools:test_poly_from_domain_element:364:.rep': {
    imports: { index: ['DMPJs', 'I', 'Poly', 'QQ', 'Sym'] },
    body: `
      const x = new Sym('x');
      const domain = QQ.algebraicField(I);
      const coefficient = domain.new([1, 1]);
      const result = Poly.from(coefficient, [x], { domain }).rep;
      const expected = new DMPJs([coefficient], domain, 0);
      expect(result.dom.equals(domain) && result.equals(expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polytools:test_intervals:2948:intervals': {
    imports: { index: ['intervals', 'parse'] },
    body: `
      expect(() => intervals([parse('x**2 - 2'), parse('x**2 - 3')], { eps: 10 ** -100000 })).toThrow(RangeError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_gcd_list:2083:gcd_list': {
    imports: { index: ['ComputationFailed', 'gcdList'] },
    body: `
      expect(() => gcdList([], { polys: true })).toThrow(ComputationFailed);
    `,
  },
  'sympy.polys.tests.test_polytools:test_lcm_list:2104:lcm_list': {
    imports: { index: ['ComputationFailed', 'lcmList'] },
    body: `
      expect(() => lcmList([], { polys: true })).toThrow(ComputationFailed);
    `,
  },
  'sympy.polys.tests.test_polytools:test_cancel:3315:cancel': {
    imports: { index: ['Tuple', 'cancel'] },
    body: `
      expect(() => cancel(Tuple(1, 2, 3))).toThrow(RangeError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_Poly__new__:422:.all_coeffs': {
    imports: { index: ['Poly', 'epsilonEq', 'parse'] },
    helpers: ['at'],
    body: `
      const coefficients = Poly.from(parse('3*x**2/5 + 2*x/5 + 1'), undefined, { domain: 'RR' }).allCoeffs();
      const reference = [0.6, 0.4, 1.0];
      expect(coefficients).toHaveLength(reference.length);
      expect(reference.every((value, i) => epsilonEq(at(coefficients, i), value) === true)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polytools:test_Poly_degree_list:1366:degree_list': {
    imports: { index: ['ComputationFailed', 'degreeList'] },
    body: `
      expect(() => degreeList(1)).toThrow(ComputationFailed);
    `,
  },
  'sympy.polys.tests.test_polytools:test_monic:2311:monic': {
    imports: { index: ['ComputationFailed', 'monic'] },
    body: `
      expect(() => monic(4)).toThrow(ComputationFailed);
    `,
  },
  'sympy.polys.tests.test_polytools:test_content:2326:content': {
    imports: { index: ['ComputationFailed', 'content'] },
    body: `
      expect(() => content(4)).toThrow(ComputationFailed);
    `,
  },
  'sympy.polys.tests.test_polytools:test_reduced:3575:reduced': {
    imports: { index: ['ComputationFailed', 'reduced'] },
    body: `
      expect(() => reduced(1, [1])).toThrow(ComputationFailed);
    `,
  },
  'sympy.polys.tests.test_polytools:test_Poly_coeff:1451:.coeff': {
    imports: { index: ['NotImplementedError', 'Poly', 'parse', 'symbols'] },
    body: `
      const [x, y] = symbols('x y');
      const poly = Poly.from(parse('24*x*y*exp(8) + 23*x', { symbols: { x, y } }), [x, y]);
      expect(() => poly.coeff(x)).toThrow(NotImplementedError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_factor:2718:factor': {
    imports: { index: ['FlagError', 'factor', 'parse'] },
    body: `
      // @ts-expect-error -- this flag is intentionally invalid for factor.
      expect(() => factor(parse('x**2 - 1'), { polys: true })).toThrow(FlagError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_all_roots:3107:all_roots': {
    imports: { index: ['allRoots', 'parse'] },
    helpers: ['sympyMatches'],
    body: `
      expect(sympyMatches(allRoots(parse('x**2 - 2'), { multiple: false }), '[(-sqrt(2), 1), (sqrt(2), 1)]', 'ltt')).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polytools:test_reduced:3591:.reduce': {
    imports: { index: ['Poly', 'groebner', 'parse', 'symbols'] },
    body: `
      const [x, y, z] = symbols('x y z');
      const basis = groebner([parse('x**2 + y**2 - 1', { symbols: { x, y } }), parse('x*y - 2', { symbols: { x, y } })], [x, y], { polys: true });
      const input = Poly.from(parse('2*x**3 + y**3 + 3*y', { symbols: { x, y } }), [x, y, z]);
      expect(() => basis.reduce(input)).toThrow(RangeError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_issue_19113:3935:real_roots': {
    imports: { index: ['PolynomialError', 'realRoots', 'parse'] },
    body: `
      expect(() => realRoots(parse('sin(x)**3 - sin(x) + 1'))).toThrow(PolynomialError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_issue_19113:3937:ground_roots': {
    imports: { index: ['PolynomialError', 'groundRoots', 'parse'] },
    body: `
      expect(() => groundRoots(parse('sin(x)**3 - sin(x) + 1'))).toThrow(PolynomialError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_init:59:DomainMatrix': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      // @ts-expect-error -- the format is intentionally invalid.
      expect(() => new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ, { fmt: 'invalid' })).toThrow(RangeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_from_list:114:.shape': {
    imports: { index: ['DomainMatrix', 'GF'] },
    body: `
      const domain = GF((1n << 127n) - 1n);
      const matrix = DomainMatrix.fromList([[1, 2], [3, 4]], domain);
      expect(matrix.shape).toEqual([2, 2]);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_from_list:115:.domain': {
    imports: { index: ['DomainMatrix', 'GF'] },
    body: `
      const domain = GF((1n << 127n) - 1n);
      const matrix = DomainMatrix.fromList([[1, 2], [3, 4]], domain);
      expect(String(matrix.domain)).toBe('GF(170141183460469231731687303715884105727)');
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_eq:203:DomainMatrix': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ);
      expect(matrix.equals([[1n, 2n], [3n, 4n]])).toBe(false);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_add:449:.__add__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ);
      const list = [[2, 3], [3, 4]];
      // @ts-expect-error -- lists are intentionally passed as operands.
      expect(() => matrix.add(list)).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_sub:486:.__sub__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ);
      const list = [[2, 3], [3, 4]];
      // @ts-expect-error -- lists are intentionally passed as operands.
      expect(() => matrix.sub(list)).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_mul:528:.__mul__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ);
      const list = [[1, 2], [3, 4]];
      // @ts-expect-error -- lists are intentionally passed as operands.
      expect(() => matrix.mul(list)).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_mul:529:.__mul__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ);
      const list = [[1, 2], [3, 4]];
      // @ts-expect-error -- lists are intentionally passed as operands.
      expect(() => matrix.rmul(list)).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_applyfunc:1230:.applyfunc': {
    imports: { index: ['DomainMatrix', 'ZZ', 'mul'] },
    body: `
      const matrix = new DomainMatrix([[1, 2]], [1, 2], ZZ);
      const result = matrix.applyfunc(value => mul(2, value));
      expect(result.equals(new DomainMatrix([[2, 4]], [1, 2], ZZ))).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_truediv:1256:.__truediv__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2], [3, 4]], [2, 2], ZZ, { fmt: 'sparse' });
      expect(() => matrix.div(1.5)).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_xxm:test_XXM_constructors:118:SDM': {
    imports: { index: ['DMBadInputError', 'SDM', 'ZZ'] },
    body: `
      // @ts-expect-error -- a dense list is intentionally passed to the sparse constructor.
      expect(() => new SDM([[1, 2], [3, 4], [5, 6]], [3, 2], ZZ)).toThrow(DMBadInputError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_getitem:1282:.__getitem__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2, 3], [4, 5, 6], [7, 8, 9]], [3, 3], ZZ);
      expect(() => matrix.extractSlice(4, [null, -2])).toThrow(RangeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_getitem:1283:.__getitem__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2, 3], [4, 5, 6], [7, 8, 9]], [3, 3], ZZ);
      expect(() => matrix.extractSlice([null, -2], 4)).toThrow(RangeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_getitem:1290:.__getitem__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2, 3], [4, 5, 6], [7, 8, 9]], [3, 3], ZZ);
      expect(() => matrix.getitem(3, 3)).toThrow(RangeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_getitem:1291:.__getitem__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2, 3], [4, 5, 6], [7, 8, 9]], [3, 3], ZZ);
      expect(() => matrix.getitem(1, 4)).toThrow(RangeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_getitem:1292:.__getitem__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix([[1, 2, 3], [4, 5, 6], [7, 8, 9]], [3, 3], ZZ);
      expect(() => matrix.getitem(-1, -4)).toThrow(RangeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainmatrix:test_DomainMatrix_getitem:1300:.__getitem__': {
    imports: { index: ['DomainMatrix', 'ZZ'] },
    body: `
      const matrix = new DomainMatrix(new Map([[1, new Map([[0, 1]])]]), [2, 1], ZZ);
      expect(() => matrix.getitem(3, 0)).toThrow(RangeError);
    `,
  },
  'sympy.polys.tests.test_pythonrational:test_PythonRational__truediv__:113:.__truediv__': {
    imports: { index: ['PythonMPQ'] },
    body: `
      expect(() => new PythonMPQ(1n, 2n).div(new PythonMPQ(0n))).toThrow(RangeError);
    `,
  },
  'sympy.polys.tests.test_pythonrational:test_PythonRational__truediv__:114:.__truediv__': {
    imports: { index: ['PythonMPQ'] },
    body: `
      expect(() => new PythonMPQ(1n, 2n).div(0)).toThrow(RangeError);
    `,
  },
  'sympy.polys.tests.test_polytools:test_div:1900:.is_ZZ': integerDivisionDomain('divAuto'),
  'sympy.polys.tests.test_polytools:test_div:1902:.is_ZZ': integerDivisionDomain('rem'),
  'sympy.polys.tests.test_polytools:test_div:1904:.is_ZZ': integerDivisionDomain('quo'),
  'sympy.polys.tests.test_polytools:test_div:1906:.is_ZZ': integerDivisionDomain('exquo'),
  'sympy.polys.tests.test_polytools:test_div:1910:.is_Frac': {
    imports: { index: ['FractionField', 'Poly', 'add', 'mul', 'symbols'] },
    body: `
      const [x, y] = symbols('x y');
      const dividend = Poly.from(add(x, y), [x]);
      const divisor = Poly.from(add(mul(2, x), y), [x]);
      const [quotient, remainder] = dividend.divAuto(divisor);
      expect(quotient.getDomain() instanceof FractionField && remainder.getDomain() instanceof FractionField).toBe(true);
    `,
  },
  'sympy.polys.agca.tests.test_ideals:test_ideal_operations:20:.__add__':
    idealCheck('const ideal = ring.ideal(x, y);\nexpect(ring.ideal(x).add(ideal).equals(ideal)).toBe(true);'),
  'sympy.polys.agca.tests.test_ideals:test_ideal_operations:29:.__mul__':
    idealCheck('const coefficient = asInstance(ring.convert(x), Expr);\nexpect(ring.ideal(coefficient).mul(ring.ideal(y)).equals(ring.ideal(mul(x, y)))).toBe(true);'),
  'sympy.polys.agca.tests.test_ideals:test_ideal_operations:30:.__mul__':
    idealCheck('const coefficient = asInstance(ring.convert(y), Expr);\nexpect(ring.ideal(x).mul(coefficient).equals(ring.ideal(mul(x, y)))).toBe(true);'),
  'sympy.polys.agca.tests.test_ideals:test_ideal_operations:36:.ideal':
    idealCheck('expect(ring.ideal().equals(ring.ideal(0))).toBe(true);'),
  'sympy.polys.agca.tests.test_ideals:test_ideal_operations:42:.in_terms_of_generators':
    idealCheck('expect(pyEquals(ring.ideal(x, y).inTermsOfGenerators(x), [ring.convert(1), ring.convert(0)])).toBe(true);'),
  'sympy.polys.agca.tests.test_ideals:test_ideal_operations:46:.__pow__':
    idealCheck('expect(ring.ideal(x, y).pow(2).equals(ring.ideal(pow(x, 2), pow(y, 2), mul(x, y)))).toBe(true);'),
  'sympy.polys.agca.tests.test_ideals:test_intersection:110:.intersect':
    idealCheck('const result = ring.ideal(x, y).intersect(ring.ideal(pow(y, 2), z));\nexpect(result.equals(ring.ideal(pow(y, 2), mul(y, z), mul(x, z)))).toBe(true);', 'x y z'),
  'sympy.polys.agca.tests.test_ideals:test_intersection:115:.intersect':
    idealCheck('const other = ring.ideal(add(pow(y, 2), mul(pow(y, 2), z)), add(z, mul(z, pow(x, 3), y)));\nexpect(ring.ideal(x, y).intersect(other).equals(ring.ideal(pow(y, 2), mul(y, z), mul(x, z)))).toBe(true);', 'x y z', true),
  'sympy.polys.agca.tests.test_ideals:test_reduction:130:.reduce_element':
    idealCheck('const value = asInstance(ring.convert(add(pow(x, 3), pow(y, 2))), Expr);\nexpect(ring.ideal(pow(x, 5), y).reduceElement(value).equals(value)).toBe(true);'),
  'sympy.polys.agca.tests.test_ideals:test_reduction:131:.reduce_element':
    idealCheck('const value = asInstance(ring.convert(add(pow(x, 3), pow(y, 2))), Expr);\nexpect(pyEquals(ring.ideal(pow(x, 5), y).reduceElement(value, true), ring.convert(pow(x, 3)))).toBe(true);'),
  'sympy.polys.tests.test_rings:test_PolyElement_sturm:1507:.sturm': {
    imports: { index: ['PolyRing', 'ZZ', 'parse', 'symbols'] },
    helpers: ['pyEquals'],
    body: `
      const [x, t] = symbols('x t');
      const ring = new PolyRing([x], ZZ.fracField(t));
      const input = ring.fromExpr(parse('1024/(15625*t**8)*x**5 - 4096/(625*t**8)*x**4 + 32/(15625*t**4)*x**3 - 128/(625*t**4)*x**2 + x/62500 - 1/625'));
      const expected = [
        'x**3 - 100*x**2 + t**4*x/64 - 25*t**4/16',
        '3*x**2 - 200*x + t**4/64',
        '(-t**4/96 + 20000/9)*x + 25*t**4/18',
        '(-9*t**12 - 11520000*t**8 - 3686400000000*t**4)/(576*t**8 - 245760000*t**4 + 26214400000000)',
      ].map(value => ring.fromExpr(parse(value)));
      expect(pyEquals(input.sturm(), expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_rings:test_issue_18894:1562:sring': {
    imports: { index: ['parse', 'sring'] },
    helpers: ['pyEquals'],
    body: `
      const items = ['3/16 + sqrt(3*sqrt(3)+10)/8', '1/8 + 3*sqrt(3)/16', '1/8 + 3*sqrt(3)/16', '-3/16 + sqrt(3*sqrt(3)+10)/8'].map(item => parse(item));
      const [ring, actual] = sring(items, { extension: true });
      const expected = items.map(item => ring.groundNew(ring.domain.fromSympy(item)));
      expect(pyEquals(actual, expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polyoptions:test_Order_preprocess:115:.preprocess': {
    imports: { index: ['Options', 'lex'] },
    body: `
      expect(Options.optionType('order').preprocess('lex')).toBe(lex);
    `,
  },
  'sympy.polys.tests.test_rings:test_PolyElement_degrees:383:.degrees': {
    imports: { index: ['PolyRing', 'ZZ', 'symbols'] },
    body: `
      const ring = new PolyRing(symbols('x y z'), ZZ);
      expect(ring.ringNew(0).degrees()).toEqual([-Infinity, -Infinity, -Infinity]);
    `,
  },
  'sympy.polys.tests.test_rings:test_PolyElement_tail_degrees:390:.tail_degrees': {
    imports: { index: ['PolyRing', 'ZZ', 'symbols'] },
    body: `
      const ring = new PolyRing(symbols('x y z'), ZZ);
      expect(ring.ringNew(0).tailDegrees()).toEqual([-Infinity, -Infinity, -Infinity]);
    `,
  },
  'sympy.polys.tests.test_rings:test_PolyElement_is_:1343:.is_cyclotomic': {
    imports: { index: ['MultivariatePolynomialError', 'PolyRing', 'ZZ', 'symbols'] },
    body: `
      const [x, y, z] = symbols('x y z');
      const ring = new PolyRing([x, y, z], ZZ);
      expect(() => ring.fromExpr(x).isCyclotomic).toThrow(MultivariatePolynomialError);
    `,
  },
  'sympy.polys.tests.test_rings:test_PolyElement___add__:531:.__add__': {
    imports: { index: ['EX', 'PolyRing', 'pi', 'symbols'] },
    helpers: ['pyEquals'],
    body: `
      const ring = new PolyRing(symbols('x y z'), EX);
      const coefficient = ring.groundNew(pi);
      const product = ring.termNew([1, 1, 1], 1);
      const expected = ring.fromTerms([[[1, 1, 1], 1], [[0, 0, 0], pi]]).toDict();
      expect(pyEquals(coefficient.add(product).toDict(), product.add(coefficient).toDict())).toBe(true);
      expect(pyEquals(product.add(coefficient).toDict(), expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_rings:test_PolyElement___sub__:544:.__add__': {
    imports: { index: ['PolyRing', 'ZZ', 'add', 'mul', 'symbols'] },
    helpers: ['pyEquals'],
    body: `
      const [x, y, z, u, v] = symbols('x y z u v');
      const ring = new PolyRing([x, y, z], ZZ.polyRing(u, v));
      const variable = ring.fromExpr(x);
      const term = variable.mul(ring.groundNew(u));
      const expected = ring.termNew([1, 0, 0], add(1, mul(-1, u))).toDict();
      expect(pyEquals(term.neg().add(variable).toDict(), variable.sub(term).toDict())).toBe(true);
      expect(pyEquals(variable.sub(term).toDict(), expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_rings:test_PolyElement___sub__:560:.__add__': {
    imports: { index: ['EX', 'PolyRing', 'mul', 'pi', 'symbols'] },
    helpers: ['pyEquals'],
    body: `
      const ring = new PolyRing(symbols('x y z'), EX);
      const coefficient = ring.groundNew(pi);
      const product = ring.termNew([1, 1, 1], 1);
      const expected = ring.fromTerms([[[1, 1, 1], 1], [[0, 0, 0], mul(-1, pi)]]).toDict();
      expect(pyEquals(coefficient.neg().add(product).toDict(), product.sub(coefficient).toDict())).toBe(true);
      expect(pyEquals(product.sub(coefficient).toDict(), expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_rings:test_PolyElement___mul__:598:.__mul__': {
    imports: { index: ['EX', 'PolyRing', 'pi', 'symbols'] },
    helpers: ['pyEquals'],
    body: `
      const [x, y, z] = symbols('x y z');
      const ring = new PolyRing([x, y, z], EX);
      const coefficient = ring.groundNew(pi);
      const left = coefficient.mul(ring.fromExpr(x)).mul(ring.fromExpr(y)).mul(ring.fromExpr(z));
      const right = ring.fromExpr(x).mul(ring.fromExpr(y)).mul(ring.fromExpr(z)).mul(coefficient);
      const expected = ring.termNew([1, 1, 1], pi).toDict();
      expect(pyEquals(left.toDict(), right.toDict())).toBe(true);
      expect(pyEquals(right.toDict(), expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polytools:test_Poly_from_list:176:.rep': {
    imports: { index: ['DMPJs', 'Float', 'Poly', 'RR', 'Sym'] },
    body: `
      const x = new Sym('x');
      const polynomial = Poly.fromList([0, new Float(1)], [x]);
      expect(polynomial.rep.equals(new DMPJs([RR.convert(1)], RR))).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polytools:test_Poly_from_list:177:.rep': {
    imports: { index: ['DMPJs', 'Float', 'Poly', 'RR', 'Sym'] },
    body: `
      const x = new Sym('x');
      const polynomial = Poly.fromList([new Float(1), 0], [x]);
      expect(polynomial.rep.equals(new DMPJs([RR.convert(1), RR.convert(0)], RR))).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polytools:test_GroebnerBasis:3731:.domain': groebnerMetadata('domain', 'ZZ'),
  'sympy.polys.tests.test_polytools:test_GroebnerBasis:3732:.order': groebnerMetadata('order', 'grevlex'),
  'sympy.polys.tests.test_polytools:test_noncommutative:3840:cancel': cancelNoncommutative('foo(e)', 'foo(c)'),
  'sympy.polys.tests.test_polytools:test_noncommutative:3841:cancel': cancelNoncommutative('add(e, foo(e))', 'add(c, foo(c))'),
  'sympy.polys.tests.test_polytools:test_noncommutative:3842:cancel': cancelNoncommutative('mul(e, foo(c))', 'mul(c, foo(c))'),
  'sympy.polys.tests.test_factortools:test_dup_zz_factor:237:.dup_zz_factor': {
    imports: { index: ['PolyRing', 'Sym', 'ZZ', 'parse'] },
    helpers: ['pyEquals'],
    body: `
      const ring = new PolyRing([new Sym('x')], ZZ, 'lex');
      const polynomial = ring.fromExpr(parse('x**10 - 1'));
      const [, withCyclotomic] = ring.dupZzFactor(polynomial, { useCyclotomic: true });
      const [, withoutCyclotomic] = ring.dupZzFactor(polynomial, { useCyclotomic: false });
      const factors = ['x - 1', 'x + 1', 'x**4 - x**3 + x**2 - x + 1', 'x**4 + x**3 + x**2 + x + 1'];
      const expected = new Set(factors.map(factor => [ring.fromExpr(parse(factor)), 1]));
      expect(pyEquals(new Set(withCyclotomic), new Set(withoutCyclotomic))).toBe(true);
      expect(pyEquals(new Set(withoutCyclotomic), expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_rootisolation:test_dup_isolate_complex_roots_sqf:776:.dup_isolate_complex_roots_sqf':
    complexRootIntervals([1, -2, 3], undefined, [[['0', '-6'], ['6', '0']], [['0', '0'], ['6', '6']]]),
  'sympy.polys.tests.test_rootisolation:test_dup_isolate_complex_roots_sqf:781:.dup_isolate_complex_roots_sqf':
    complexRootIntervals([1, -2, 3], 10, [[['15/16', '-3/2'], ['33/32', '-45/32']], [['15/16', '45/32'], ['33/32', '3/2']]]),
  'sympy.polys.tests.test_rootisolation:test_dup_isolate_complex_roots_sqf:784:.dup_isolate_complex_roots_sqf':
    complexRootIntervals([1, -2, 3], 100, [
      [['255/256', '-363/256'], ['513/512', '-723/512']], [['255/256', '723/512'], ['513/512', '363/256']],
    ]),
  'sympy.polys.tests.test_rootisolation:test_dup_isolate_complex_roots_sqf:790:.dup_isolate_complex_roots_sqf':
    complexRootIntervals([7, -19, 20, 17, 20], undefined, [
      [['-40/7', '-40/7'], ['0', '0']], [['-40/7', '0'], ['0', '40/7']],
      [['0', '-40/7'], ['40/7', '0']], [['0', '0'], ['40/7', '40/7']],
    ]),
  'sympy.polys.tests.test_rootisolation:test_dup_isolate_real_roots:355:.dup_isolate_real_roots': {
    imports: { index: ['isolateRealRootsList', 'rational'] },
    helpers: ['pyEquals'],
    body: `
      const coeffs = [1, -3, -1, 11, -8, -8, 12, -4, 0, 0, 0, 0].map(value => rational(value));
      const result = isolateRealRootsList([coeffs], {}).map(([interval, multiplicities, basis]) =>
        [interval, multiplicities.get(0), basis]);
      expect(pyEquals(result, [[[-2, -1], 2, [1, 0, -2]], [[0, 0], 4, [1, 0]], [[1, 1], 3, [1, -1]], [[1, 2], 2, [1, 0, -2]]])).toBe(true);
    `,
  },
  'sympy.polys.tests.test_rootisolation:test_dup_isolate_real_roots_sqf:287:.dup_isolate_real_roots_sqf': {
    imports: { index: ['DomainError', 'EX', 'isolateRealRootsSqf'] },
    body: `
      expect(() => isolateRealRootsSqf([1n, 3n], { domain: EX })).toThrow(DomainError);
    `,
  },
  'sympy.polys.tests.test_rootisolation:test_dup_isolate_real_roots_list:428:.dup_isolate_real_roots_list': {
    imports: { index: ['DomainError', 'EX', 'isolateRealRootsList', 'rational'] },
    body: `
      expect(() => isolateRealRootsList([[rational(1), rational(3)]], { domain: EX })).toThrow(DomainError);
    `,
  },
  'sympy.polys.tests.test_polyoptions:test_Options_clone:24:.domain': clonedOptions('before', 'domain'),
  'sympy.polys.tests.test_polyoptions:test_Options_clone:25:.__contains__': clonedOptions('before', 'order'),
  'sympy.polys.tests.test_polyoptions:test_Options_clone:30:.domain': clonedOptions('original', 'domain'),
  'sympy.polys.tests.test_polyoptions:test_Options_clone:31:.__contains__': clonedOptions('original', 'order'),
  'sympy.polys.tests.test_polyoptions:test_Options_clone:34:.domain': clonedOptions('clone', 'domain'),
  'sympy.polys.tests.test_polyoptions:test_Options_clone:35:.__contains__': clonedOptions('clone', 'order'),
  'sympy.polys.tests.test_fields:test_FracField___init__:23:.x': {
    imports: { index: ['FracField', 'ZZ', 'symbols'] },
    helpers: ['at'],
    body: `
      const [x, y, z] = symbols('x y z');
      const first = new FracField([x, y], ZZ, 'lex');
      const third = new FracField([x, y, z], ZZ, 'lex');
      expect(at(first.gens, 0).equals(at(third.gens, 0))).toBe(false);
    `,
  },
  'sympy.polys.tests.test_fields:test_FracField___init__:24:.y': {
    imports: { index: ['FracField', 'ZZ', 'symbols'] },
    helpers: ['at'],
    body: `
      const [x, y, z] = symbols('x y z');
      const first = new FracField([x, y], ZZ, 'lex');
      const third = new FracField([x, y, z], ZZ, 'lex');
      expect(at(first.gens, 1).equals(at(third.gens, 1))).toBe(false);
    `,
  },
  'sympy.polys.tests.test_fields:test_FracElement_copy:68:.__mul__': {
    imports: { index: ['ZZ', 'field'] },
    helpers: ['at'],
    body: `
      const [, ...generators] = field('x,y,z', ZZ);
      const value = at(generators, 0).mul(at(generators, 1)).div(3).mul(at(generators, 2));
      const copy = value.copy();
      copy.numer.set([1, 1, 1], 7);
      expect(value.equals(copy)).toBe(false);
    `,
  },
  'sympy.polys.tests.test_fields:test_FracElement_from_expr:125:.convert': {
    imports: { index: ['FracElement', 'PolyRing', 'Sym', 'ZZ', 'mul', 'pow'] },
    body: `
      const x = new Sym('x');
      const coefficients = new PolyRing([pow(2, x)], ZZ).toField();
      expect(coefficients.fieldNew(pow(2, mul(-1, x)))).toBeInstanceOf(FracElement);
    `,
  },
  'sympy.polys.tests.test_fields:test_FracElement_from_expr:127:.convert': {
    imports: { index: ['FracElement', 'PolyRing', 'Sym', 'ZZ', 'pow'] },
    body: `
      const x = new Sym('x');
      const coefficients = new PolyRing([pow(x, 2)], ZZ).toField();
      expect(coefficients.fieldNew(pow(x, -6))).toBeInstanceOf(FracElement);
    `,
  },
  'sympy.polys.tests.test_fields:test_FracElement_from_expr:129:.convert': {
    imports: { index: ['E', 'FracElement', 'PolyRing', 'ZZ', 'exp', 'rational'] },
    body: `
      const coefficients = new PolyRing([exp(rational(1, 3))], ZZ).toField();
      expect(coefficients.fieldNew(E)).toBeInstanceOf(FracElement);
    `,
  },
  'sympy.polys.tests.test_densebasic:test_dmp_apply_pairs:672:dmp_apply_pairs': densePairProduct([1, 2, 3], [4, 5, 6], 0, [4, 10, 18]),
  'sympy.polys.tests.test_densebasic:test_dmp_apply_pairs:674:dmp_apply_pairs': densePairProduct([2, 3], [4, 5, 6], 0, [10, 18]),
  'sympy.polys.tests.test_densebasic:test_dmp_apply_pairs:675:dmp_apply_pairs': densePairProduct([1, 2, 3], [5, 6], 0, [10, 18]),
  'sympy.polys.tests.test_densebasic:test_dmp_apply_pairs:677:dmp_apply_pairs': densePairProduct([[1, 2], [3]], [[4, 5], [6]], 1, [[4, 10], [18]]),
  'sympy.polys.tests.test_densebasic:test_dmp_apply_pairs:680:dmp_apply_pairs': densePairProduct([[1, 2], [3]], [[4], [5, 6]], 1, [[8], [18]]),
  'sympy.polys.tests.test_densebasic:test_dmp_apply_pairs:682:dmp_apply_pairs': densePairProduct([[1], [2, 3]], [[4, 5], [6]], 1, [[5], [18]]),
  'sympy.polys.tests.test_polyroots:test_nroots1:700:.nroots': {
    imports: { index: ['NoConvergence', 'Sym', 'legendrePoly', 'nroots'] },
    body: `
      const polynomial = legendrePoly(64, new Sym('x'), { polys: true });
      expect(() => nroots(polynomial, 3, undefined, { maxSteps: 5 })).toThrow(NoConvergence);
    `,
  },
  'sympy.polys.tests.test_polyroots:test_roots0:511:roots': {
    imports: { index: ['Sym', 'parse', 'roots'] },
    body: `
      const x = new Sym('x');
      expect(roots(parse('a*b*c*x**3 + 2*x**2 + 4*x + 8'), x, { cubics: true }).size).not.toBe(0);
    `,
  },
  'sympy.polys.tests.test_polyroots:test_roots0:517:roots': {
    imports: { index: ['S', 'Sym', 'isPositive', 'parse', 'roots'] },
    helpers: ['pyEquals'],
    body: `
      const x = new Sym('x');
      const result = roots(parse('(x - 1)*(x + 1)'), x, { predicate: root => isPositive(root) === true });
      expect(pyEquals([...result], [[S.One, 1]])).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polyroots:test_issue_19113:740:roots': {
    imports: { index: ['PolynomialError', 'parse', 'roots'] },
    body: `
      expect(() => roots(parse('cos(x)**3 - cos(x) + 1'))).toThrow(PolynomialError);
    `,
  },
  'sympy.polys.matrices.tests.test_dense:test_ddm_irref:78:ddm_irref': {
    imports: { index: ['ddmIrref'] },
    body: `
      const matrix: never[][] = [];
      ddmIrref(matrix);
      expect(matrix).toEqual([]);
    `,
  },
  'sympy.polys.matrices.tests.test_dense:test_ddm_inv:147:ddm_iinv': {
    imports: { index: ['QQ', 'ddmIinv'] },
    body: `
      const matrix: never[][] = [];
      const inverse: never[][] = [];
      ddmIinv(inverse, matrix, QQ);
      expect(inverse).toEqual(matrix);
    `,
  },
  'sympy.polys.matrices.tests.test_dense:test_ddm_ilu:172:ddm_ilu': {
    imports: { index: ['ddmIlu'] },
    body: `
      const matrix: never[][] = [];
      ddmIlu(matrix);
      expect(matrix).toEqual([]);
    `,
  },
  'sympy.polys.matrices.tests.test_dense:test_ddm_ilu_split:224:ddm_ilu_split': {
    imports: { index: ['QQ', 'ddmIluSplit'] },
    body: `
      const lower: never[][] = [];
      const upper: never[][] = [];
      ddmIluSplit(lower, upper, QQ);
      expect(upper).toEqual([]);
    `,
  },
  'sympy.polys.matrices.tests.test_dense:test_ddm_ilu_split:225:ddm_ilu_split': {
    imports: { index: ['QQ', 'ddmIluSplit'] },
    body: `
      const lower: never[][] = [];
      const upper: never[][] = [];
      ddmIluSplit(lower, upper, QQ);
      expect(lower).toEqual([]);
    `,
  },
  'sympy.polys.matrices.tests.test_dense:test_ddm_ilu_solve:338:ddm_ilu_solve': {
    imports: { index: ['ddmIluSolve'] },
    body: `
      const solution: never[][] = [];
      ddmIluSolve(solution, [], [], [], []);
      expect(solution).toEqual([]);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_getsetitem:37:.getitem': {
    imports: { index: ['DDM', 'ZZ'] },
    body: `
      const matrix = new DDM([[2, 3], [4, 5]], [2, 2], ZZ);
      matrix.setitem(0, 0, ZZ.fromSympy(-1));
      expect(matrix.getitem(0, 0).equals(ZZ.fromSympy(-1))).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_eq:57:.__eq__': {
    imports: { index: ['DDM', 'ZZ'] },
    helpers: ['pyEquals'],
    body: `
      const items = [[0, 1], [2, 3]];
      expect(pyEquals(items, new DDM(items, [2, 2], ZZ))).toBe(false);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_eq:63:.__ne__': {
    imports: { index: ['DDM', 'ZZ'] },
    helpers: ['pyEquals'],
    body: `
      const items = [[0, 1], [2, 3]];
      expect(!pyEquals(items, new DDM(items, [2, 2], ZZ))).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_zeros:85:.zeros': {
    imports: { index: ['DDM', 'QQ'] },
    helpers: ['pyEquals'],
    body: `
      const row = Array.from({ length: 4 }, () => QQ.fromSympy(0));
      expect(pyEquals(DDM.zeros([3, 4], QQ).toList(), [row, row, row])).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_ones:91:.ones': {
    imports: { index: ['DDM', 'QQ'] },
    helpers: ['pyEquals'],
    body: `
      const row = Array.from({ length: 3 }, () => QQ.fromSympy(1));
      expect(pyEquals(DDM.ones([2, 3], QQ).toList(), [row, row])).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_eye:98:.eye': {
    imports: { index: ['DDM', 'QQ'] },
    helpers: ['pyEquals'],
    body: `
      const expected = Array.from({ length: 3 }, (_, i) => Array.from({ length: 3 }, (_, j) => QQ.fromSympy(i === j ? 1 : 0)));
      expect(pyEquals(DDM.eye(3, QQ).toList(), expected)).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_mul:170:.__call__': {
    imports: { index: ['DDM', 'ZZ'] },
    body: `
      const a = new DDM([[1]], [1, 1], ZZ);
      expect(a.rmul(ZZ.fromSympy(2)).equals(new DDM([[2]], [1, 1], ZZ))).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_mul:171:.__mul__': {
    imports: { index: ['DDM', 'ZZ'] },
    body: `
      const a = new DDM([[1]], [1, 1], ZZ);
      expect(() => Reflect.apply(Reflect.get(a, 'rmul'), a, [[[1]]])).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_ddm:test_DDM_applyfunc:253:.applyfunc': {
    imports: { index: ['DDM', 'ZZ', 'mul'] },
    body: `
      const a = new DDM([[1, 2, 3]], [1, 3], ZZ);
      expect(a.applyfunc(value => mul(2, value), ZZ).equals(new DDM([[2, 4, 6]], [1, 3], ZZ))).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_sdm:test_SDM_mul:205:.__call__': {
    imports: { index: ['SDM', 'ZZ'] },
    body: `
      const a = SDM.fromList([[2, 0], [0, 0]], [2, 2], ZZ);
      expect(a.rmul(ZZ.fromSympy(2)).equals(SDM.fromList([[4, 0], [0, 0]], [2, 2], ZZ))).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_sdm:test_SDM_hstack:318:.hstack': sparseStack('hstack', '', []),
  'sympy.polys.matrices.tests.test_sdm:test_SDM_hstack:319:.hstack': sparseStack('hstack', 'a', [[0, 1, 0, 1], [0, 0, 0, 0]]),
  'sympy.polys.matrices.tests.test_sdm:test_SDM_hstack:320:.hstack': sparseStack('hstack', 'matrix([[0, 0], [0, 1]])', [[0, 1, 0, 0], [0, 0, 0, 1]]),
  'sympy.polys.matrices.tests.test_sdm:test_SDM_vstack:328:.vstack': sparseStack('vstack', '', []),
  'sympy.polys.matrices.tests.test_sdm:test_SDM_vstack:329:.vstack': sparseStack('vstack', 'a', [[0, 1], [0, 0], [0, 1], [0, 0]]),
  'sympy.polys.matrices.tests.test_sdm:test_SDM_vstack:330:.vstack': sparseStack('vstack', 'matrix([[0, 0], [0, 1]])', [[0, 1], [0, 0], [0, 0], [0, 1]]),
  'sympy.polys.numberfields.tests.test_modules:test_to_col:20:.is_ZZ': {
    imports: { index: ['ZZ', 'toCol'] },
    body: `
      expect(toCol([1, 2, 3, 4]).domain.equals(ZZ)).toBe(true);
    `,
  },
  'sympy.polys.numberfields.tests.test_modules:test_Module_call:67:.col': {
    imports: { index: ['DomainMatrix', 'Poly', 'PowerBasis', 'Sym', 'ZZ', 'cyclotomicPoly'] },
    body: `
      const x = new Sym('x');
      const basis = new PowerBasis(Poly.from(cyclotomicPoly(5, x)));
      const column = DomainMatrix.eye(4, ZZ).extractSlice([null, null], 2);
      expect(basis.call(column).col.equals(column)).toBe(true);
    `,
  },
  'sympy.polys.numberfields.tests.test_modules:test_ModuleElement_len:501:.__call__': {
    imports: { index: ['Poly', 'PowerBasis', 'Sym', 'cyclotomicPoly'] },
    body: `
      const x = new Sym('x');
      const basis = new PowerBasis(Poly.from(cyclotomicPoly(5, x)));
      expect(basis.call(0).n).toBe(4);
    `,
  },
  'sympy.polys.numberfields.tests.test_modules:test_ModuleElement_column:511:.is_FF': {
    imports: { index: ['FF', 'FiniteField', 'Poly', 'PowerBasis', 'Sym', 'cyclotomicPoly'] },
    body: `
      const x = new Sym('x');
      const basis = new PowerBasis(Poly.from(cyclotomicPoly(5, x)));
      expect(basis.call(0).column(FF(5)).domain).toBeInstanceOf(FiniteField);
    `,
  },
  'sympy.polys.matrices.tests.test_domainscalar:test_DomainScalar___new__:10:DomainScalar': {
    imports: { index: ['DomainScalar', 'QQ', 'ZZ'] },
    body: `
      expect(() => new DomainScalar(ZZ.convert(1), QQ)).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainscalar:test_DomainScalar___new__:11:DomainScalar': {
    imports: { index: ['DomainScalar', 'ZZ'] },
    body: `
      expect(() => Reflect.construct(DomainScalar, [ZZ.convert(1), 1])).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_domainscalar:test_DomainScalar_mul:76:.__mul__': {
    imports: { index: ['DomainScalar', 'QQ'] },
    body: `
      const value = new DomainScalar(QQ.new(2), QQ);
      expect(value.mul(2).equals(new DomainScalar(QQ.new(4), QQ))).toBe(true);
    `,
  },
  'sympy.polys.matrices.tests.test_domainscalar:test_DomainScalar_eq:139:DomainScalar': {
    imports: { index: ['DomainScalar', 'QQ'] },
    body: `
      expect(new DomainScalar(QQ.new(2), QQ).equals([1])).toBe(false);
    `,
  },
  'sympy.polys.tests.test_factortools:test_dup_zz_factor:186:.dup_zz_factor':
    integerFactorSet('x**3 - 6*x**2 + 11*x - 6', [['x - 3', 1], ['x - 2', 1], ['x - 1', 1]]),
  'sympy.polys.tests.test_factortools:test_dup_zz_factor:203:.dup_zz_factor':
    integerFactorSet('-x**6 + x**2', [['x', 2], ['x - 1', 1], ['x + 1', 1], ['x**2 + 1', 1]]),
  'sympy.polys.tests.test_factortools:test_dup_zz_factor:220:.dup_zz_factor': integerFactorSet(
    '-29802322387695312500000000000000000000*x**25 + 2980232238769531250000000000000000*x**20 + 1743435859680175781250000000000*x**15 + 114142894744873046875000000*x**10 - 210106372833251953125*x**5 + 95367431640625',
    [
      ['5*x - 1', 1],
      ['100*x**2 + 10*x - 1', 2],
      ['625*x**4 + 125*x**3 + 25*x**2 + 5*x + 1', 1],
      ['10000*x**4 - 3000*x**3 + 400*x**2 - 20*x + 1', 2],
      ['10000*x**4 + 2000*x**3 + 400*x**2 + 30*x + 1', 2],
    ],
  ),
  'sympy.polys.tests.test_factortools:test_dmp_factor_list:741:.dmp_factor_list': {
    imports: { index: ['PolyRing', 'RR', 'parse', 'symbols'] },
    helpers: ['pyEquals'],
    body: `
      const ring = new PolyRing(symbols('x y'), RR, 'lex');
      const result = ring.dmpFactorList(ring.fromExpr(parse('2.0*x**2 - 8.0*y**2')));
      const expected = [RR.fromSympy(8), [[ring.fromExpr(parse('0.5*x - y')), 1], [ring.fromExpr(parse('0.5*x + y')), 1]]];
      expect(pyEquals(result, expected)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_appellseqs:test_bernoulli_poly:22:bernoulli_poly':
    namedPolynomialEquality('bernoulliPoly', '1, undefined', 'x', 'x - 1/2', 'QQ'),
  'sympy.polys.tests.test_appellseqs:test_bernoulli_c_poly:37:bernoulli_c_poly':
    namedPolynomialEquality('bernoulliCPoly', '1, undefined', 'x', 'x', 'QQ'),
  'sympy.polys.tests.test_appellseqs:test_genocchi_poly:55:genocchi_poly':
    namedPolynomialEquality('genocchiPoly', '2, undefined', 'x', '-2*x + 1', 'ZZ'),
  'sympy.polys.tests.test_appellseqs:test_euler_poly:73:euler_poly':
    namedPolynomialEquality('eulerPoly', '1, undefined', 'x', 'x - 1/2', 'QQ'),
  'sympy.polys.tests.test_appellseqs:test_andre_poly:91:andre_poly':
    namedPolynomialEquality('andrePoly', '1, undefined', 'x', 'x', 'ZZ'),
  'sympy.polys.tests.test_orthopolys:test_jacobi_poly:37:jacobi_poly':
    namedPolynomialEquality('jacobiPoly', '1, a, b, undefined', 'a, b, x', '(a/2 + b/2 + 1)*x + a/2 - b/2', 'ZZ(a,b)'),
  'sympy.polys.tests.test_orthopolys:test_gegenbauer_poly:54:gegenbauer_poly':
    namedPolynomialEquality('gegenbauerPoly', '1, a, undefined', 'a, x', '2*a*x', 'ZZ(a)'),
  'sympy.polys.tests.test_orthopolys:test_chebyshevt_poly:73:chebyshevt_poly':
    namedPolynomialEquality('chebyshevtPoly', '1, undefined', 'x', 'x', 'ZZ'),
  'sympy.polys.tests.test_orthopolys:test_chebyshevu_poly:90:chebyshevu_poly':
    namedPolynomialEquality('chebyshevuPoly', '1, undefined', 'x', '2*x', 'ZZ'),
  'sympy.polys.tests.test_orthopolys:test_hermite_poly:107:hermite_poly':
    namedPolynomialEquality('hermitePoly', '1, undefined', 'x', '2*x', 'ZZ'),
  'sympy.polys.tests.test_orthopolys:test_hermite_prob_poly:124:hermite_prob_poly':
    namedPolynomialEquality('hermiteProbPoly', '1, undefined', 'x', 'x', 'ZZ'),
  'sympy.polys.tests.test_orthopolys:test_legendre_poly:142:legendre_poly':
    namedPolynomialEquality('legendrePoly', '1, undefined', 'x', 'x', 'ZZ'),
  'sympy.polys.tests.test_orthopolys:test_laguerre_poly:167:laguerre_poly':
    namedPolynomialEquality('laguerrePoly', '1, undefined, undefined', 'x', '-x + 1', 'ZZ'),
  'sympy.polys.numberfields.tests.test_minpoly:test_minpoly_fraction_field_slow:407:minimal_polynomial': {
    imports: { index: ['add', 'minimalPolynomial', 'pow', 'rational', 'sqrt', 'symbols'] },
    body: `
      const [x, y, z] = symbols('x y z');
      const root = sqrt(add(pow(x, rational(1, 5)), -1));
      const polynomial = minimalPolynomial(root, y);
      expect(minimalPolynomial(polynomial.subs(y, root), z).equals(z)).toBe(true);
    `,
  },
  'sympy.polys.tests.test_partfrac:test_noncommutative:244:apart': {
    imports: { index: ['Add', 'Mul', 'Pow', 'S', 'add', 'apart', 'pow', 'symbols'], checks: ['RecordedExtension'] },
    body: `
      const [x, y] = symbols('x y');
      const e = new Mul([x, new Pow(new Add([x, new Mul([x, y])]), S.NegOne)]);
      const foo = new RecordedExtension('foo', [], 'test_noncommutative.<locals>.foo', false);
      expect(apart(new Add([e, foo])).equals(add(pow(add(y, 1), -1), foo))).toBe(true);
    `,
  },
  'sympy.polys.tests.test_constructor:test_construct_domain:32:.__getitem__': {
    imports: { index: ['Float', 'RR', 'constructDomain', 'rational'] },
    body: `
      const [, values] = constructDomain([new Float(3.14), 1, rational(1, 2)]);
      expect(values).toEqual([RR.convert(3.14), RR.convert(1), RR.convert(0.5)]);
    `,
  },
  'sympy.polys.tests.test_constructor:test_construct_domain:36:.__getitem__': {
    imports: { index: ['CC', 'Float', 'I', 'constructDomain', 'rational'] },
    body: `
      const [, values] = constructDomain([new Float(3.14), I, rational(1, 2)]);
      expect(values).toEqual([CC.dtype(3.14), CC.dtype(0, 1), CC.dtype(0.5)]);
    `,
  },
  'sympy.polys.tests.test_constructor:test_construct_domain:38:construct_domain': {
    imports: { index: ['CC', 'Float', 'I', 'add', 'constructDomain'] },
    body: `
      const [domain, values] = constructDomain([add(new Float(1), I)]);
      expect(domain).toBe(CC);
      expect(values).toEqual([CC.dtype(1, 1)]);
    `,
  },
  'sympy.polys.tests.test_constructor:test_construct_domain:39:construct_domain': {
    imports: { index: ['CC', 'Float', 'I', 'add', 'constructDomain', 'mul'] },
    body: `
      const [domain, values] = constructDomain([add(new Float(2), mul(new Float(3), I))]);
      expect(domain).toBe(CC);
      expect(values).toEqual([CC.dtype(2, 3)]);
    `,
  },
  'sympy.polys.tests.test_polyfuncs:test_symmetrize:25:symmetrize': {
    imports: { index: ['symmetrizeExpr'] }, helpers: ['pyEquals'],
    body: `
      expect(pyEquals(symmetrizeExpr(1), [1, 0])).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polyfuncs:test_symmetrize:26:symmetrize': {
    imports: { index: ['symmetrize'] }, helpers: ['pyEquals'],
    body: `
      expect(pyEquals(symmetrize(1), [1, 0, []])).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polyfuncs:test_symmetrize:51:symmetrize': {
    imports: { index: ['symmetrizeExpr'] }, helpers: ['pyEquals'],
    body: `
      expect(pyEquals(symmetrizeExpr([1, 2, 3]), [[1, 0], [2, 0], [3, 0]])).toBe(true);
    `,
  },
  'sympy.polys.tests.test_polyfuncs:test_symmetrize:52:symmetrize': {
    imports: { index: ['symmetrize'] }, helpers: ['pyEquals'],
    body: `
      expect(pyEquals(symmetrize([1, 2, 3]), [[[1, 0], [2, 0], [3, 0]], []])).toBe(true);
    `,
  },
  'sympy.polys.tests.test_euclidtools:test_dmp_gcd:546:.dmp_inner_gcd': {
    imports: { index: ['PolyRing', 'ZZ', 'symbols'] },
    helpers: ['at'],
    body: `
      const R = new PolyRing(symbols('x y z u v'), ZZ);
      // The sparse ring form of SymPy's dmp_fateman_poly_F_3.
      const degree = R.ngens;
      const u = R.gens.slice(1).reduce((sum, gen) => sum.add(gen.pow(degree)), R.zero);
      const v = u.add(2);
      const leading = at(R.gens, 0).pow(degree);
      const h = leading.add(u).add(1).pow(2);
      const f = leading.sub(v).pow(2).mul(h);
      const g = leading.add(v).pow(2).mul(h);
      const [H, cff, cfg] = R.dmpInnerGcd(f, g);
      expect(H.equals(h) && R.dmpMul(H, cff).equals(f) && R.dmpMul(H, cfg).equals(g)).toBe(true);
    `,
  },
  'sympy.polys.agca.tests.test_homomorphisms:test_properties:101:.kernel': {
    imports: { index: ['PolynomialRingBase', 'QQ', 'homomorphism', 'mul', 'symbols'] },
    body: `
      const [x, y] = symbols('x y');
      const R = new PolynomialRingBase(QQ, [x, y], 'grevlex');
      const F = R.freeModule(2);
      const h = homomorphism(F, F, [[x, 0], [y, 0]]);
      expect(h.kernel().equals(F.submodule([mul(-1, y), x]))).toBe(true);
    `,
  },
  'sympy.polys.agca.tests.test_extensions:test_FiniteExtension_mod:86:.__mod__': {
    imports: { index: ['FiniteExtension', 'Poly', 'QQ', 'Sym', 'add', 'pow'] },
    body: `
      const x = new Sym('x');
      const K = new FiniteExtension(Poly.from(add(pow(x, 3), 1), [x], { domain: QQ }));
      const xf = K.convert(x);
      // @ts-expect-error -- the public types reject the call as well
      expect(() => xf.rmod([])).toThrow(TypeError);
    `,
  },
  'sympy.polys.matrices.tests.test_normalforms:test_hermite_normal:133:domain_hermite_form': {
    imports: {
      index: ['DM', 'DMDomainError', 'PythonMPQ', 'ZZ'],
      'polys/matrices/normalforms': ['hermiteNormalFormModuloD'],
    },
    body: `
      const m = DM([[2, 7, 17, 29, 41], [3, 11, 19, 31, 43], [5, 13, 23, 37, 47]], ZZ).transpose();
      // @ts-expect-error -- the public types reject the call as well
      expect(() => hermiteNormalFormModuloD(m, new PythonMPQ(96n, 1n))).toThrow(DMDomainError);
    `,
  },
  'sympy.polys.tests.test_orderings:test_lex_order:28:.__ne__': {
    imports: { index: ['grlex', 'lex'] },
    body: `
      expect(lex).not.toStrictEqual(grlex);
    `,
  },
  'sympy.polys.tests.test_orderings:test_monomial_key:109:monomial_key': {
    imports: { index: ['monomialKey'] },
    body: `
      // @ts-expect-error -- the public types reject the call as well
      expect(() => monomialKey(1)).toThrow(RangeError);
    `,
  },
};

export function polysFixture(c: Parameters<typeof polysRemainderFixture>[0]): Fixture | undefined {
  if (c.module === 'sympy.polys.matrices.tests.test_xxm' && c.test === 'test_XXM_applyfunc' &&
      c.line === 751 && c.expected === '[[2, 4, 6], [8, 10, 12]]') {
    return {
      imports: { index: ['DDM', 'ZZ', 'mul'] },
      body: `
      const matrix = new DDM([[1, 2, 3], [4, 5, 6]], [2, 3], ZZ);
      const result = matrix.applyfunc(value => mul(2, value), ZZ);
      expect(result.equals(new DDM([[2, 4, 6], [8, 10, 12]], [2, 3], ZZ))).toBe(true);
      `,
    };
  }
  if (c.module === 'sympy.polys.tests.test_polyroots' && c.test === 'test_nroots1' && c.line === 705) {
    return {
      imports: { index: ['Sym', 'legendrePoly', 'nroots'] },
      helpers: ['strItems', 'sympyStr'],
      body: `
      const x = new Sym('x');
      const polynomial = legendrePoly(64, x, { polys: true });
      expect(sympyStr(strItems(nroots(polynomial, 3)))).toBe(${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.module === 'sympy.polys.domains.tests.test_domains' && c.test === 'test_gaussian_domains') {
    const domain = c.line === 1168 ? c.self?.['name'] : c.line === 1169 ? c.self?.['domain'] : undefined;
    if (domain === 'QQ_I' || domain === 'ZZ_I') {
      const checkGcd = c.line === 1168;
      const variables = checkGcd ? '[, , g]' : '[s, t, g]';
      const actual = checkGcd ? 'domain.gcd(a, b)' : 's.mul(a).add(t.mul(b))';
      return {
        imports: { index: [domain] },
        body: `
          const domain = ${domain};
          const a = domain.new(2, 0);
          const b = domain.new(1, -1);
          const ${variables} = domain.gcdex(a, b);
          expect(g.equals(${actual})).toBe(true);
          expect(g.equals(domain.new(1, 1))).toBe(true);
        `.replaceAll('\n    ', '\n'),
      };
    }
  }
  return fixtures[`${c.module}:${c.test}:${c.line}:${c.fn}`] ?? polysRemainderFixture(c);
}
