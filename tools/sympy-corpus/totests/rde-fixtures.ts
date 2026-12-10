// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly imports: Readonly<Record<string, readonly string[]>>;
  readonly body: string;
}

function replay(module: 'rde' | 'prde', operation: string, body: string, {
  api = ['parse', 'symbols'],
  result = true,
  extension = ['DiffExtension'],
}: { api?: string[]; result?: boolean; extension?: string[] } = {}): Fixture {
  return {
    imports: {
      index: api,
      [`integrals/${module}`]: [operation],
      'integrals/rischbase': extension,
      'integrals/rischpoly': ['KPoly'],
      ...(result ? { 'rde-checks': ['rdeResult'] } : {}),
    },
    body,
  };
}

const weakCases = [
  { line: 50, dt: 't', denominator: 't**2 - 1', q: 't**4 - 2*t**2 + 1', a: '-3*t**2 + 1', d: 't**2 - 1' },
  { line: 54, dt: '1 + t**2', denominator: 't', q: 't', a: '0', d: '1' },
];

const weak = Object.fromEntries(weakCases.flatMap(({ line, dt, denominator, q, a, d }) =>
  [false, true].map(again => [`test_weak_normalizer:${line + Number(again)}`, replay('rde', 'weakNormalizer', `
      const [x, t, z] = symbols('x t z');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(parse('${dt}'), t)] });
      const r = weakNormalizer(KPoly.of(parse('1 + t**2'), t), KPoly.of(parse('${denominator}'), t), DE, z);
      expect(rdeResult(${again ? 'weakNormalizer(r[1][0], r[1][1], DE, z)' : 'r'})).toEqual([
        "Poly(${again ? '1' : q}, t, domain='ZZ')",
        ["Poly(${a}, t, domain='ZZ')", "Poly(${d}, t, domain='ZZ')"],
      ]);
  `)])));

const weakOverRing = Object.fromEntries([45, 48].map(line => [`test_weak_normalizer:${line}`, {
  imports: { index: ['parse', 'Poly', 'symbols'], 'integrals/rde': ['weakNormalizer'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
  body: `
      const [x, t, z] = symbols('x t z');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(t, t)] });
      const a = Poly.from(parse('(1 + x)*t**5 + 4*t**4 + (-1 - 3*x)*t**3 - 4*t**2 + (-2 + 2*x)*t'), [t]);
      const d = Poly.from(parse('t**4 - 3*t**2 + 2'), [t]);
      const r = weakNormalizer(a, d, DE, z);
      expect(rdeResult(${line === 48 ? 'weakNormalizer(r[1][0], r[1][1], DE)' : 'r'})).toEqual([
        "${line === 48 ? "Poly(1, t, domain='ZZ')" : "Poly(t**5 - t**4 - 4*t**3 + 4*t**2 + 4*t - 4, t, domain='ZZ[x]')"}",
        ["Poly((x + 1)*t**2 + x*t, t, domain='ZZ[x]')", "Poly(t + 1, t, domain='ZZ[x]')"],
      ]);
  `,
}]));


// The setup below mirrors the corresponding assertions in SymPy's test_rde.py.
function rdePolynomial(
  operation: string, derivatives: readonly [string, string][], args: string, assertion: string,
): Fixture {
  const names = [...new Set(derivatives.map(([, gen]) => gen))];
  const declarations = names.length === 1
    ? `const ${names[0]} = new Sym('${names[0]}');`
    : `const [${names.join(', ')}] = symbols('${names.join(' ')}');`;
  const D = derivatives.map(([expr, gen]) => `P('${expr}', ${gen})`).join(', ');
  return replay('rde', operation, `
      ${declarations}
      const P = (expr: string, gen = ${names.at(-1)}) => KPoly.of(parse(expr), gen);
      const DE = new DiffExtension({ D: [${D}] });
      ${assertion.replace('CALL', `${operation}(${args})`)}
    `, {
    api: [names.length === 1 ? 'Sym' : 'symbols', 'parse'],
    result: assertion.includes('rdeResult'),
    extension: assertion.includes('NonElementaryIntegralException')
      ? ['DiffExtension', 'NonElementaryIntegralException'] : ['DiffExtension'],
  });
}

const base: [string, string][] = [['1', 'x']];
const exp: [string, string][] = [...base, ['t', 't']];
const tan: [string, string][] = [...base, ['1 + t**2', 't']];
const primitive: [string, string][] = [...base, ['1/x', 't']];
const tower: [string, string][] = [...base, ['t0/x**2', 't0'], ['1/x', 't']];

const rdeSolvers: Readonly<Record<string, Fixture>> = {
  'test_bound_degree_fail:103': rdePolynomial('boundDegree', tower,
    "P('t**2'), P('-(1/x**2*t**2 + 1/x)'), P('(2*x - 1)*t**4 + (t0 + x)/x*t**3 - (t0 + 4*x**2)/2*x*t**2 + x*t'), DE",
    'expect(CALL).toBe(3);'),
  'test_bound_degree:111': rdePolynomial('boundDegree', base, "P('1'), P('-2*x'), P('1'), DE", 'expect(CALL).toBe(0);'),
  'test_bound_degree:123': rdePolynomial('boundDegree', tan, "P('t'), P('(t - 1)*(t**2 + 1)'), P('1'), DE", 'expect(CALL).toBe(0);'),
  'test_spde:128': rdePolynomial('spde', tan, "P('t'), P('(t - 1)*(t**2 + 1)'), P('1'), 0, DE",
    'expect(() => CALL).toThrow(NonElementaryIntegralException);'),
  'test_spde:146': rdePolynomial('spde', [...base, ['1', 't']], "P('(t - 1)*(t**2 + 1)**2'), P('(t - 1)*(t**2 + 1)'), P('1'), 0, DE",
    'expect(() => CALL).toThrow(NonElementaryIntegralException);'),
  'test_solve_poly_rde_no_cancel:156': rdePolynomial('solvePolyRde', tan, "P('t**2 + 1'), P('t**3 + (x + 1)*t**2 + t + x + 2'), Infinity, DE",
    `expect(rdeResult(CALL)).toBe("Poly(t + x, t, domain='ZZ[x]')");`),
  'test_solve_poly_rde_no_cancel:160': rdePolynomial('solvePolyRde', base, "P('0'), P('x/2 - 1/4'), Infinity, DE",
    `expect(rdeResult(CALL)).toBe("Poly(1/4*x**2 - 1/4*x, x, domain='QQ')");`),
  'test_solve_poly_rde_no_cancel:167': rdePolynomial('noCancelEqual', tan, "P('1 - t'), P('t**3 + t**2 - 2*x*t - 2*x'), Infinity, DE",
    `expect(rdeResult(CALL)).toEqual(["Poly(t**2, t, domain='ZZ')", 1, "Poly((-2*x - 2)*t - 2*x, t, domain='ZZ[x]')"]);`),
  'test_solve_poly_rde_cancel:175': rdePolynomial('cancelExp', exp, "P('2*x'), P('2*x'), 0, DE",
    `expect(rdeResult(CALL)).toBe("Poly(1, t, domain='ZZ')");`),
  'test_solve_poly_rde_cancel:177': rdePolynomial('cancelExp', exp, "P('2*x'), P('(1 + 2*x)*t'), 1, DE",
    `expect(rdeResult(CALL)).toBe("Poly(t, t, domain='ZZ')");`),
  'test_solve_poly_rde_cancel:186': rdePolynomial('cancelPrimitive', primitive, "P('1'), P('t'), Infinity, DE",
    'expect(() => CALL).toThrow(NonElementaryIntegralException);\n      expect(DE.t).toBe(t);\n      expect(DE.level).toBe(-1);'),
  'test_solve_poly_rde_cancel:188': rdePolynomial('cancelPrimitive', primitive, "P('1'), P('t + 1/x'), 2, DE",
    `expect(rdeResult(CALL)).toBe("Poly(t, t, domain='ZZ')");`),
  'test_solve_poly_rde_cancel:190': rdePolynomial('cancelPrimitive', primitive, "P('4*x'), P('4*x*t**2 + 2*t/x'), 3, DE",
    `expect(rdeResult(CALL)).toBe("Poly(t**2, t, domain='ZZ')");`),
  'test_rischDE:200': rdePolynomial('rischDE', exp, "P('-2*x', x), P('1', x), P('1 - 2*x - 2*x**2', x), P('1', x), DE",
    `DE.decrementLevel();\n      expect(rdeResult(CALL)).toEqual(["Poly(x + 1, x, domain='ZZ')", "Poly(1, x, domain='ZZ')"]);`),
};

function structure(
  operation: string, derivatives: readonly [string, string][], args: readonly string[],
  assertion: string, exts?: readonly string[], extargs?: readonly (string | null)[],
): Fixture {
  const names = derivatives.map(([, gen]) => gen);
  const declarations = names.length === 1 ? "const x = new Sym('x');" : `const [${names.join(', ')}] = symbols('${names.join(' ')}');`;
  const D = derivatives.map(([expr, gen]) => `P('${expr}', ${gen})`).join(', ');
  const metadata = exts === undefined ? '' : `, exts: ${JSON.stringify(exts)}, extargs: [${extargs?.map(arg => arg === null ? 'S.Zero' : `parse('${arg}')`).join(', ')}]`;
  return replay('prde', operation, `
      ${declarations}
      const P = (expr: string, gen = ${names.at(-1)}) => KPoly.of(parse(expr), gen);
      const DE = new DiffExtension({ D: [${D}]${metadata} });
      ${assertion.replace('CALL', `${operation}(${args.map(arg => `P('${arg}')`).join(', ')}, DE)`)}
    `, { api: [names.length === 1 ? 'Sym' : 'symbols', 'parse', ...(exts ? ['S'] : [])], result: assertion.includes('rdeResult') });
}

const prdeStructure: Readonly<Record<string, Fixture>> = {
  'test_is_log_deriv_k_t_radical:256': structure('isLogDerivKTRadical', base, ['2*x', '1'],
    'expect(CALL).toBeUndefined();', ['none'], [null]),
  'test_is_log_deriv_k_t_radical:260': structure('isLogDerivKTRadical', [...base, ['2*t1', 't1'], ['1/x', 't2']], ['x + t2/2', '1'],
    "expect(rdeResult(CALL)).toEqual([[['t1', '1'], ['x', '1']], 't1*x', '2', '0']);", ['none', 'exp', 'log'], [null, '2*x', 'x']),
  'test_is_log_deriv_k_t_radical:266': structure('isLogDerivKTRadical', [...base, ['t0', 't0'], ['1/x', 't']], ['x + t/2 + 3', '1'],
    "expect(rdeResult(CALL)).toEqual([[['t0', '2'], ['x', '1']], 't0**2*x', '2', '3']);", ['none', 'exp', 'log'], [null, 'x', 'x']),
  'test_is_deriv_k:273': structure('isDerivK', [...base, ['1/x', 't1'], ['1/(x + 1)', 't2']], ['2*x**2 + 2*x', '1'],
    "expect(rdeResult(CALL)).toEqual([[['t1', '1'], ['t2', '1']], 't1 + t2', '2']);", ['none', 'log', 'log'], [null, 'x', 'x + 1']),
  'test_is_deriv_k:278': structure('isDerivK', [...base, ['1/x', 't1'], ['t2', 't2']], ['x**2*t2**3', '1'],
    "expect(rdeResult(CALL)).toEqual([[['x', '3'], ['t1', '2']], '2*t1 + 3*x', '1']);", ['none', 'log', 'exp'], [null, 'x', 'x']),
  'test_is_deriv_k:284': structure('isDerivK', [...base, ['2/x', 't1']], ['x', '1'],
    "expect(rdeResult(CALL)).toEqual([[['t1', '1/2']], 't1/2', '1']);", ['none', 'log'], [null, 'x**2']),
  'test_is_deriv_k:289': structure('isDerivK', [...base, ['2/(1 + x)', 't0']], ['1 + x', '1'],
    "expect(rdeResult(CALL)).toEqual([[['t0', '1/2']], 't0/2', '1']);", ['none', 'log'], [null, 'x**2 + 2*x + 1']),
  'test_is_deriv_k:296': structure('isDerivK', [...base, ['-1/x', 't']], ['1', 'x'],
    "expect(rdeResult(CALL)).toEqual([[['t', '1']], 't', '1']);", ['none', 'log'], [null, '1/x']),
  'test_is_log_deriv_k_t_radical_in_field:303': structure('isLogDerivKTRadicalInField', primitive, ['5*t + 1', '2*t*x'],
    "expect(rdeResult(CALL)).toEqual(['2', 't*x**5']);"),
  'test_is_log_deriv_k_t_radical_in_field:305': structure('isLogDerivKTRadicalInField', primitive, ['2 + 3*t', '5*x*t'],
    "expect(rdeResult(CALL)).toEqual(['5', 't**2*x**3']);"),
  'test_is_log_deriv_k_t_radical_in_field:309': structure('isLogDerivKTRadicalInField', [...base, ['-t/x**2', 't']], ['-(1 + 2*t)', '2*x**2 + 2*x**2*t'],
    "expect(rdeResult(CALL)).toEqual(['2', 't**2 + t']);"),
  'test_is_log_deriv_k_t_radical_in_field:312': structure('isLogDerivKTRadicalInField', [...base, ['-t/x**2', 't']], ['-1', 'x**2'],
    "expect(rdeResult(CALL)).toEqual(['1', 't']);"),
  'test_is_log_deriv_k_t_radical_in_field:314': structure('isLogDerivKTRadicalInField', [...base, ['-t/x**2', 't']], ['1', '2*x**2'],
    "expect(rdeResult(CALL)).toEqual(['2', '1/t']);"),
  'test_parametric_log_deriv:320': structure('parametricLogDerivHeu', primitive, ['5*t**2 + t - 6', '2*x*t**2', '-1', 'x*t**2'],
    "expect(rdeResult(CALL)).toEqual(['2', '6', 't*x**5']);"),
};


function prdePolyFixture(operation: string, body: string, api = ['parse', 'Poly', 'symbols'], result = true): Fixture {
  return {
    imports: {
      index: api,
      'integrals/prde': [operation],
      'integrals/rischbase': ['DiffExtension'],
      'integrals/rischpoly': ['KPoly'],
      ...(result ? { 'rde-checks': ['rdeResult'] } : {}),
    },
    body,
  };
}

const prdeMatrices: Readonly<Record<string, Fixture>> = {
  'test_prde_linear_constraints:74': prdePolyFixture('prdeLinearConstraints', `
      const x = new Sym('x');
      const P = (expr: string) => Poly.from(parse(expr), [x]);
      const DE = new DiffExtension({ D: [KPoly.one(x)] });
      const G: [Poly, Poly][] = [[P('2*x**3 + 3*x + 1'), P('x**2 - 1')], [P('1'), P('x - 1')], [P('1'), P('x + 1')]];
      expect(rdeResult(prdeLinearConstraints(P('1'), P('0'), G, DE))).toEqual([
        ["Poly(2*x, x, domain='QQ')", "Poly(0, x, domain='QQ')", "Poly(0, x, domain='QQ')"],
        "PolyMatrix([\\n[1, 1, -1],\\n[5, 1,  1]], ring=QQ[x])",
      ]);
    `, ['parse', 'Poly', 'Sym']),
  'test_prde_linear_constraints:79': prdePolyFixture('prdeLinearConstraints', `
      const [x, t] = symbols('x t');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(t, t)] });
      const G: [Poly, Poly][] = [[P('t'), P('1')], [P('t**2'), P('1')], [P('t**3'), P('1')]];
      expect(rdeResult(prdeLinearConstraints(P('t + 1'), P('t**2'), G, DE))).toEqual([
        ["Poly(t, t, domain='QQ')", "Poly(t**2, t, domain='QQ')", "Poly(t**3, t, domain='QQ')"],
        "PolyMatrix(0, 3, [], ring=QQ[t])",
      ]);
    `),
  'test_prde_linear_constraints:84': prdePolyFixture('prdeLinearConstraints', `
      const [x, t] = symbols('x t');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(x.pow(-1), t)] });
      const G: [Poly, Poly][] = [[P('2*x'), P('t')], [P('-x'), P('t')]];
      expect(rdeResult(prdeLinearConstraints(P('1'), P('0'), G, DE))).toEqual([
        ["Poly(0, t, domain='QQ[x]')", "Poly(0, t, domain='QQ[x]')"],
        "PolyMatrix([[2*x, -x]], ring=ZZ(x)[t])",
      ]);
    `),
  'test_constant_system:95': prdePolyFixture('constantSystem', `
      const [x, t] = symbols('x t');
      const A = new PolyMatrix([[parse('-(x + 3)/(x - 1)'), parse('(x + 1)/(x - 1)'), 1],
        [parse('-x - 3'), parse('x + 1'), parse('x - 1')], [parse('2*(x + 3)/(x - 1)'), 0, 0]], t);
      const u = new PolyMatrix([[parse('(x + 1)/(x - 1)')], [parse('x + 1')], [0]], t);
      const DE = new DiffExtension({ D: [KPoly.one(x)] });
      expect(rdeResult(constantSystem(A, u, DE))).toEqual([
        "PolyMatrix([\\n[1, 0, 0],\\n[0, 1, 0],\\n[0, 0, 0],\\n[0, 0, 1]], ring=QQ(x)[t])",
        "PolyMatrix([\\n[0],\\n[1],\\n[0],\\n[0]], ring=QQ(x)[t])",
      ]);
    `, ['parse', 'PolyMatrix', 'symbols']),
  ...Object.fromEntries([
    [115, '1', 'x**2', 2, 'x**2 - 2*x + 2', '1', 'PolyMatrix([\\n[1, 0, -1,  0],\\n[0, 1,  0, -1]], ring=QQ[x])'],
    [118, '1', 'x**3', 3, 'x**3 - 3*x**2 + 6*x - 6', '1', 'PolyMatrix([\\n[1, 0, -1,  0],\\n[0, 1,  0, -1]], ring=QQ[x])'],
    [121, 'x', 'x**2', 1, 'x', '0', 'PolyMatrix([\\n[1, -1,  0,  0],\\n[1,  0, -1,  0],\\n[0,  1,  0, -1]], ring=QQ[x])'],
  ].map(([line, b, q, n, h0, h1, matrix]) => [`test_prde_no_cancel:${line}`,
    prdePolyFixture('prdeNoCancelBLarge', `
      const x = new Sym('x');
      const P = (expr: string) => Poly.from(parse(expr), [x]);
      const DE = new DiffExtension({ D: [KPoly.one(x)] });
      expect(rdeResult(prdeNoCancelBLarge(P('${b}'), [P('${q}'), P('1')], ${n}, DE))).toEqual([
        ["Poly(${h0}, x, domain='ZZ')", "Poly(${h1}, x, domain='ZZ')"],
        "${matrix}",
      ]);
    `, ['parse', 'Poly', 'Sym']),
  ])),
};


function spdeFixture(
  derivatives: readonly [string, string][], inputs: readonly string[], bound: number | 'n',
  expected: readonly (number | string)[],
): Fixture {
  const names = derivatives.map(([, gen]) => gen);
  const symbolsIn = [...names, ...(bound === 'n' ? ['n'] : [])];
  const declarations = symbolsIn.length === 1 ? "const x = new Sym('x');" : `const [${symbolsIn.join(', ')}] = symbols('${symbolsIn.join(' ')}');`;
  const D = derivatives.map(([expr, gen]) => `KPoly.of(parse('${expr}'), ${gen})`).join(', ');
  return {
    imports: { index: ['parse', 'Poly', symbolsIn.length === 1 ? 'Sym' : 'symbols'], 'integrals/rde': ['spde'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
    body: `
      ${declarations}
      const P = (expr: string) => Poly.from(parse(expr), [${names.at(-1)}]);
      const DE = new DiffExtension({ D: [${D}] });
      expect(rdeResult(spde(${inputs.map(expr => `P('${expr}')`).join(', ')}, ${bound}, DE))).toEqual(${JSON.stringify(expected)});
    `,
  };
}

const rdeSpde = {
  'test_spde:130': spdeFixture(exp, ['t**2 + x*t*2 + x**2', 't**2/x**2 + (2/x - 1)*t', 't**2/x**2 + (2/x - 1)*t'], 0,
    ["Poly(0, t, domain='ZZ')", "Poly(0, t, domain='ZZ')", 0, "Poly(0, t, domain='ZZ')", "Poly(1, t, domain='ZZ(x)')"]),
  'test_spde:134': spdeFixture(tower, ['t**2', '-t**2/x**2 - 1/x', '(2*x - 1)*t**4 + (t0 + x)/x*t**3 - (t0 + 4*x**2)/(2*x)*t**2 + x*t'], 3,
    ["Poly(0, t, domain='ZZ')", "Poly(0, t, domain='ZZ')", 0, "Poly(0, t, domain='ZZ')", "Poly((t0/2 + x**2)*t**2 - x**2*t, t, domain='ZZ(x,t0)')"]),
  ...Object.fromEntries([139, 142].map(line => [`test_spde:${line}`, spdeFixture(base,
    ['x**2 + x + 1', '-2*x - 1', 'x**5/2 + 3*x**4/4 + x**3 - x**2 + 1'], line === 139 ? 4 : 'n',
    ["Poly(0, x, domain='QQ')", "Poly(1/2*x - 1/4, x, domain='QQ')", line === 139 ? 2 : 'n - 2', "Poly(x**2 + x + 1, x, domain='ZZ')", "Poly(5/4*x, x, domain='QQ')"])])),
  'test_spde:148': spdeFixture(base, ['x**2 - x', '1', '9*x**4 - 10*x**3 + 2*x**2'], 4,
    ["Poly(0, x, domain='ZZ')", "Poly(0, x, domain='ZZ')", 0, "Poly(0, x, domain='ZZ')", "Poly(3*x**3 - 2*x**2, x, domain='QQ')"]),
  'test_spde:150': spdeFixture(base, ['x**2 - x', 'x**2 - 5*x + 3', 'x**7 - x**6 - 2*x**4 + 3*x**3 - x**2'], 5,
    ["Poly(1, x, domain='QQ')", "Poly(x + 1, x, domain='QQ')", 1, "Poly(x**4 - x**3, x, domain='ZZ')", "Poly(x**3 - x**2, x, domain='QQ')"]),
};


const prdeSolvers: Readonly<Record<string, Fixture>> = {
  'test_prde_no_cancel:133': prdePolyFixture('prdeNoCancelBSmall', `
      const [x, t] = symbols('x t');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(parse('t**3 + 1'), t)] });
      const G = ['t**6', 'x*t**5', 't**3', 'x*t**2', '1 + x'].map(P);
      expect(rdeResult(prdeNoCancelBSmall(P('x*t'), G, 4, DE))).toEqual([
        ["Poly(1/4*t**4 - x/12*t**3 + x**2/24*t**2 + (-x**3/24 - 11/12)*t + x/24, t, domain='QQ[x]')",
          "Poly(x/3*t**3 - x**2/6*t**2 + (x**3/6 - 1/3)*t - x/6, t, domain='QQ[x]')",
          "Poly(t, t, domain='ZZ')", "Poly(0, t, domain='ZZ')", "Poly(0, t, domain='ZZ')"],
        "PolyMatrix([\\n[1, 0,   -1, 0, 0,  0,  0,  0,  0,  0],\\n[0, 1, -1/4, 0, 0,  0,  0,  0,  0,  0],\\n[0, 0,    0, 0, 0,  0,  0,  0,  0,  0],\\n[0, 0,    0, 1, 0,  0,  0,  0,  0,  0],\\n[0, 0,    0, 0, 1,  0,  0,  0,  0,  0],\\n[1, 0,    0, 0, 0, -1,  0,  0,  0,  0],\\n[0, 1,    0, 0, 0,  0, -1,  0,  0,  0],\\n[0, 0,    1, 0, 0,  0,  0, -1,  0,  0],\\n[0, 0,    0, 1, 0,  0,  0,  0, -1,  0],\\n[0, 0,    0, 0, 1,  0,  0,  0,  0, -1]], ring=QQ(x)[t])",
      ]);
    `),
  'test_prde_cancel_liouvillian:171': prdePolyFixture('prdeCancelLiouvillian', `
      const [x, t] = symbols('x t');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(x.pow(-1), t)] });
      const [h] = prdeCancelLiouvillian(P('-1/(x - 1)'), [P('-x + 1'), P('1')], 1, DE);
      const p0 = "Poly(0, t, domain='QQ')";
      const p1 = "Poly((x - 1)*t, t, domain='ZZ(x)')";
      const p2 = "Poly(x - 1, t, domain='ZZ(x)')";
      const p3 = "Poly(-x**2 + x, t, domain='ZZ(x)')";
      expect(rdeResult(h)).toEqual([p0, p0, p1, p0, p0, p0, p0, p0, p0, p0, p2, p3, p0, p0, p0, p0]);
    `),
  'test_prde_cancel_liouvillian:179': prdePolyFixture('prdeCancelLiouvillian', `
      const [x, t] = symbols('x t');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(t.neg(), t)] });
      const b = Poly.from(0, [t], { domain: 'QQ[x]' });
      const q = Poly.from(1, [t], { domain: 'QQ(x)' });
      expect(rdeResult(prdeCancelLiouvillian(b, [q], 0, DE))).toEqual([
        ["Poly(1, t, domain='QQ')", "Poly(x, t, domain='ZZ(x)')"], "PolyMatrix([[-1, 0, 1]], ring=QQ[t])",
      ]);
    `, ['Poly', 'symbols']),
  'test_param_rischDE:212': prdePolyFixture('paramRischDE', `
      const x = new Sym('x');
      const DE = new DiffExtension({ D: [KPoly.one(x)] });
      const P = (expr: string) => Poly.from(parse(expr), [x], { field: true });
      const p1 = P('1');
      const px = P('x');
      const [h] = paramRischDE(P('-1'), P('x**2'), [[p1, px], [p1, p1], [px, p1]], DE);
      expect(h).toHaveLength(3);
    `, ['parse', 'Poly', 'Sym'], false),
  'test_param_rischDE:225': prdePolyFixture('paramRischDE', `
      const [x, t] = symbols('x t');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(t, t)] });
      const P = (expr: string) => Poly.from(parse(expr), [t], { field: true });
      const q = Poly.from(t.add(x), [t], { domain: 'ZZ(x)' });
      const zero = Poly.from(0, [t], { domain: 'QQ' });
      const one = Poly.from(1, [t], { domain: 'QQ' });
      const [h] = paramRischDE(P('-t - 1'), P('t + x'), [[q, one], [zero, one]], DE);
      expect(h).toHaveLength(5);
    `, ['parse', 'Poly', 'symbols'], false),
  'test_limited_integrate_reduce:236': prdePolyFixture('limitedIntegrateReduce', `
      const [x, t] = symbols('x t');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(x.pow(-1), t)] });
      expect(rdeResult(limitedIntegrateReduce(P('x'), P('t**2'), [[P('x'), P('t')]], DE))).toEqual([
        "Poly(t, t, domain='ZZ')", "Poly(-1/x, t, domain='ZZ(x)')", "Poly(t, t, domain='ZZ')", 1,
        ["Poly(x, t, domain='ZZ[x]')", "Poly(1, t, domain='ZZ[x]')"], [["Poly(-x*t, t, domain='ZZ[x]')", "Poly(1, t, domain='ZZ[x]')"]],
      ]);
    `),
  'test_limited_integrate:245': prdePolyFixture('limitedIntegrate', `
      const x = new Sym('x');
      const P = (expr: string) => Poly.from(parse(expr), [x]);
      const DE = new DiffExtension({ D: [KPoly.one(x)] });
      expect(rdeResult(limitedIntegrate(P('-(1 + x + 5*x**2 - 3*x**3)'), P('1 - x - x**2 + x**3'), [[P('x'), P('x + 1')]], DE))).toEqual([
        ["Poly(x**2 - x + 2, x, domain='ZZ')", "Poly(x - 1, x, domain='QQ')"], ['2'],
      ]);
    `, ['parse', 'Poly', 'Sym']),
  'test_limited_integrate:249': prdePolyFixture('limitedIntegrate', `
      const x = new Sym('x');
      const P = (expr: string) => Poly.from(parse(expr), [x]);
      const DE = new DiffExtension({ D: [KPoly.one(x)] });
      expect(rdeResult(limitedIntegrate(P('5*x**2'), P('3'), [[P('1'), P('x')]], DE))).toEqual([
        ["Poly(5/9*x**3, x, domain='QQ')", "Poly(1, x, domain='QQ')"], ['0'],
      ]);
    `, ['parse', 'Poly', 'Sym']),
};

const fixtures: Readonly<Record<string, Readonly<Record<string, Fixture>>>> = {
  'sympy.integrals.tests.test_rde': {
    ...weak,
    ...weakOverRing,
    ...rdeSolvers,
    ...rdeSpde,
    'test_solve_poly_rde_no_cancel:163': {
      imports: { index: ['parse', 'Poly', 'symbols'], 'integrals/rde': ['solvePolyRde'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
      body: `
      const [x, t] = symbols('x t');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(t.pow(2).add(1), t)] });
      expect(rdeResult(solvePolyRde(Poly.from(2, [t]), Poly.from(parse('t**2 + 2*t + 3'), [t]), 1, DE))).toBe("Poly(t + 1, t, x, domain='ZZ')");
    `,
    },
    'test_normal_denom:60': replay('rde', 'normalDenom', `
      const x = new Sym('x');
      const one = KPoly.one(x);
      const DE = new DiffExtension({ D: [one] });
      expect(() => normalDenom(one, one, one, KPoly.of(x, x), DE)).toThrow(NonElementaryIntegralException);
    `, { api: ['Sym'], result: false, extension: ['DiffExtension', 'NonElementaryIntegralException'] }),
    'test_normal_denom:65': replay('rde', 'normalDenom', `
      const [x, t] = symbols('x t');
      const fa = KPoly.of(t.pow(2).add(1), t);
      const one = KPoly.one(t);
      const DE = new DiffExtension({ D: [KPoly.one(x), fa] });
      expect(rdeResult(normalDenom(fa, one, one, KPoly.of(t.pow(2), t), DE))).toEqual([
        "Poly(t, t, domain='ZZ')",
        ["Poly(t**3 - t**2 + t - 1, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"],
        ["Poly(1, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"],
        "Poly(t, t, domain='ZZ')",
      ]);
    `, { api: ['symbols'] }),
    'test_special_denom:73': replay('rde', 'specialDenom', `
      const [x, t] = symbols('x t');
      const one = KPoly.one(t);
      const p = KPoly.of(t, t);
      const DE = new DiffExtension({ D: [KPoly.one(x), p] });
      expect(rdeResult(specialDenom(one, p.pow(2), one, p.pow(2).sub(1), p, DE))).toEqual([
        "Poly(1, t, domain='ZZ')", "Poly(t**2 - 1, t, domain='ZZ')", "Poly(t**2 - 1, t, domain='ZZ')", "Poly(t, t, domain='ZZ')",
      ]);
    `, { api: ['symbols'] }),
    'test_special_denom:84': {
      imports: { index: ['parse', 'Poly', 'symbols'], 'integrals/rde': ['specialDenom'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
      body: `
      const [x, t0, t1] = symbols('x t0 t1');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(parse('-2*x*t0'), t0), KPoly.of(parse('I*k*t1'), t1)] });
      DE.decrementLevel();
      const one = Poly.from(1, [t0]);
      expect(rdeResult(specialDenom(one, Poly.from(parse('I*k'), [t0]), one, Poly.from(t0, [t0]), one, DE))).toEqual([
        "Poly(1, t0, domain='ZZ')", "Poly(I*k, t0, domain='ZZ_I[k,x]')", "Poly(t0, t0, domain='ZZ')", "Poly(1, t0, domain='ZZ')",
      ]);
      `,
    },
    'test_special_denom:90': {
      imports: { index: ['parse', 'Poly', 'symbols'], 'integrals/rde': ['specialDenom'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
      body: `
      const [x, t, t0, t1] = symbols('x t t0 t1');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(parse('-2*x*t0'), t0), KPoly.of(parse('I*k*t1'), t1)] });
      DE.decrementLevel();
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      expect(rdeResult(specialDenom(P('1'), P('t**2'), P('1'), P('t**2 - 1'), P('t'), DE, 'tan'))).toEqual([
        "Poly(1, t, t0, domain='ZZ')", "Poly(t**2, t0, t, domain='ZZ[x]')", "Poly(t, t, t0, domain='ZZ')", "Poly(1, t0, domain='ZZ')",
      ]);
      `,
    },
    'test_special_denom:95': replay('rde', 'specialDenom', `
      const [x, t, t0, t1] = symbols('x t t0 t1');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(parse('-2*x*t0'), t0), KPoly.of(parse('I*k*t1'), t1)] });
      DE.decrementLevel();
      const one = KPoly.one(t);
      const p = KPoly.of(t, t);
      expect(() => specialDenom(one, p.pow(2), one, p.pow(2).sub(1), p, DE, 'unrecognized_case')).toThrow(RangeError);
    `, { result: false }),
  },
  'sympy.integrals.tests.test_prde': {
    ...prdeStructure,
    ...prdeMatrices,
    ...prdeSolvers,
    'test_prde_spde:106': prdePolyFixture('prdeSpde', `
      const [x, t, n] = symbols('x t n');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(x.pow(-1), t)] });
      expect(rdeResult(prdeSpde(P('t'), P('-1/x'), [P('x'), P('-x*t')], n, DE))).toEqual([
        "Poly(t, t, domain='ZZ')", "Poly(0, t, domain='ZZ(x)')",
        ["Poly(2*x, t, domain='ZZ(x)')", "Poly(-x, t, domain='ZZ(x)')"],
        ["Poly(-x**2, t, domain='ZZ(x)')", "Poly(0, t, domain='ZZ(x)')"], 'n - 1',
      ]);
    `),
    'test_prde_normal_denom:27': {
      imports: { index: ['parse', 'Poly', 'symbols'], 'integrals/prde': ['prdeNormalDenom'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
      body: `
      const [x, t] = symbols('x t');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(t.pow(2).add(1), t)] });
      const G: [Poly, Poly][] = [[P('t'), P('1 + t**2')], [P('1'), P('x + x*t**2')]];
      expect(rdeResult(prdeNormalDenom(P('1'), P('x'), G, DE))).toEqual([
        "Poly(x, t, domain='ZZ(x)')", ["Poly(1, t, domain='ZZ(x)')", "Poly(1, t, domain='ZZ(x)')"],
        [["Poly(x*t, t, domain='ZZ(x)')", "Poly(t**2 + 1, t, domain='ZZ(x)')"], ["Poly(1, t, domain='ZZ(x)')", "Poly(t**2 + 1, t, domain='ZZ(x)')"]],
        "Poly(1, t, domain='ZZ(x)')",
      ]);
    `,
    },
    'test_prde_normal_denom:35': {
      imports: { index: ['parse', 'Poly', 'symbols'], 'integrals/prde': ['prdeNormalDenom'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
      body: `
      const [x, t] = symbols('x t');
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(t, t)] });
      const d = P('t**2 + 2*t + 1');
      const G: [Poly, Poly][] = [[P('t'), d], [P('x*t'), d], [P('x*t**2'), d]];
      expect(rdeResult(prdeNormalDenom(P('x'), P('1'), G, DE))).toEqual([
        "Poly(t + 1, t, domain='ZZ')", ["Poly((x - 1)*t + x, t, domain='ZZ[x]')", "Poly(1, t, domain='ZZ[x]')"],
        [["Poly(t, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"], ["Poly(x*t, t, domain='ZZ[x]')", "Poly(1, t, domain='ZZ[x]')"], ["Poly(x*t**2, t, domain='ZZ[x]')", "Poly(1, t, domain='ZZ[x]')"]],
        "Poly(t + 1, t, domain='ZZ')",
      ]);
    `,
    },
    'test_prde_special_denom:47': replay('prde', 'prdeSpecialDenom', `
      const [x, t] = symbols('x t');
      const one = KPoly.one(t);
      const p = KPoly.of(t, t);
      const DE = new DiffExtension({ D: [KPoly.one(x), p] });
      const G: [KPoly, KPoly][] = [[p, one], [p.pow(2), one], [p.pow(3), one]];
      expect(rdeResult(prdeSpecialDenom(p.add(1), p.pow(2), one, G, DE))).toEqual([
        "Poly(t + 1, t, domain='ZZ')", "Poly(t**2, t, domain='ZZ')",
        [["Poly(t, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"], ["Poly(t**2, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"], ["Poly(t**3, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"]],
        "Poly(1, t, domain='ZZ')",
      ]);
    `, { api: ['symbols'] }),
    'test_prde_special_denom:51': replay('prde', 'prdeSpecialDenom', `
      const [x, t] = symbols('x t');
      const one = KPoly.one(t);
      const p = KPoly.of(t, t);
      const DE = new DiffExtension({ D: [KPoly.one(x), p] });
      expect(rdeResult(prdeSpecialDenom(one, p.pow(2), one, [[p, one], [one, p]], DE))).toEqual([
        "Poly(1, t, domain='ZZ')", "Poly(t**2 - 1, t, domain='ZZ')",
        [["Poly(t**2, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"], ["Poly(1, t, domain='ZZ')", "Poly(1, t, domain='ZZ')"]],
        "Poly(t, t, domain='ZZ')",
      ]);
    `, { api: ['symbols'] }),
    'test_prde_special_denom:57': {
      imports: { index: ['parse', 'Poly', 'symbols'], 'integrals/prde': ['prdeSpecialDenom'], 'integrals/rischbase': ['DiffExtension'], 'integrals/rischpoly': ['KPoly'], 'rde-checks': ['rdeResult'] },
      body: `
      const [x, t, t0] = symbols('x t t0');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(parse('-2*x*t0'), t0)] });
      DE.decrementLevel();
      const P = (expr: string) => Poly.from(parse(expr), [t]);
      const G: [Poly, Poly][] = [[P('t'), P('t**2')], [P('2*t'), P('t')]];
      expect(rdeResult(prdeSpecialDenom(P('5*x*t + 1'), P('t**2 + 2*x**3*t'), P('t**3 + 2'), G, DE))).toEqual([
        "Poly(5*x*t + 1, t, domain='ZZ[x]')", "Poly(0, t, domain='ZZ[x]')",
        [["Poly(t, t, domain='ZZ')", "Poly(t**2, t, domain='ZZ')"], ["Poly(2*t, t, domain='ZZ')", "Poly(t, t, domain='ZZ')"]],
        "Poly(1, x, domain='ZZ')",
      ]);
      `,
    },
    ...Object.fromEntries([62, 65].map(line => [`test_prde_special_denom:${line}`, prdePolyFixture('prdeSpecialDenom', `
      const [x, t] = symbols('x t');
      const DE = new DiffExtension({ D: [KPoly.one(x), KPoly.of(parse('(t**2 + 1)*2*x'), t)] });
      const P = (expr: string, gen = t) => Poly.from(parse(expr), [gen]);
      const G: [Poly, Poly][] = [[P('t + x'), P('t*x')], [P('2*t'), P('x**2', x)]];
      expect(rdeResult(prdeSpecialDenom(P('${line === 62 ? '5*x*t + 1' : 't + 1'}'), P('${line === 62 ? 't**2 + 2*x**3*t' : 't**2'}'), P('t**3'), G, DE))).toEqual([
        "${line === 62 ? "Poly(5*x*t + 1, t, domain='ZZ[x]')" : "Poly(t + 1, t, domain='ZZ')"}", "Poly(0, t, domain='ZZ[x]')",
        [["Poly(t + x, t, domain='ZZ[x]')", "Poly(x*t, t, domain='ZZ[x]')"], ["Poly(2*t, t, x, domain='ZZ')", "Poly(x**2, t, x, domain='ZZ')"]],
        "Poly(1, t, domain='ZZ')",
      ]);
    `)])),
  },
};

export function rdeFixture(c: { module: string; test?: string; line?: number }): Fixture | undefined {
  return fixtures[c.module]?.[`${c.test}:${c.line}`];
}
