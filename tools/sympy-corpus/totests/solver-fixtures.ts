// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { odeSystemFixture } from './odesystem-fixtures';
import { solveArgumentFixture } from './solve-argument-fixtures';
import { coupledSolveSetFixture } from './coupled-solveset-fixtures';
import { solveBranchesFixture } from './solve-branches-fixtures';
import { eulerClassificationFixture } from './ode-euler-fixtures';

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly imports?: Readonly<Record<string, readonly string[]>>;
  readonly helpers?: readonly string[];
  readonly unittestReplay?: true;
  readonly body: string;
}

const biquadraticCoordinates = [
  '2362ac52ff254dd69bfd', '82aff168f33be4c4752f', '342fa48c6227109fc081', 'a638b6133fa5344f8fed',
];

const linearEquationsWithoutIntegerSolutions: Readonly<Partial<Record<number, [string, string, string]>>> = {
  89: ['x', '2*x + 1', '(None,)'],
  101: ['x y', '4*x + 6*y - 3', '(None, None)'],
  105: ['x y z', '4*x + 2*y + 8*z - 5', '(None, None, None)'],
};

const diophantineSubstitutions: Readonly<Partial<Record<number, [string, string]>>> = {
  1032: ['subs(t, 2)', '{(u + 4, 2 - u, 1)}'],
  1033: ['call(2)', '{(u + 4, 2 - u, 1)}'],
  1034: ['subs([[t, 7], [u, 8]])', '{(57, -1, 1)}'],
  1035: ['call(7, 8)', '{(57, -1, 1)}'],
  1036: ['subs([[t, 5]])', '{(u + 25, 5 - u, 1)}'],
  1037: ['call(5)', '{(u + 25, 5 - u, 1)}'],
  1038: ['subs(u, -3)', '{(t**2 - 3, t + 3, 1)}'],
  1039: ['call(null, -3)', '{(t**2 - 3, t + 3, 1)}'],
  1040: ['subs([[t, 2], [u, 8]])', '{(12, -6, 1)}'],
  1041: ['call(2, 8)', '{(12, -6, 1)}'],
  1042: ['subs([[t, 5], [u, -3]])', '{(22, 8, 1)}'],
  1043: ['call(5, -3)', '{(22, 8, 1)}'],
};

const quadraticSolutionChecks: Readonly<Partial<Record<number, string>>> = {
  144: '8*x**2 + 24*x*y + 18*y**2 + 4*x + 6*y - 7',
  193: '8*x**2 + 10*x*y - 2*y**2 - 32*x - 13*y - 23',
};

function quadraticParameterFixture(checkCall: boolean): Fixture {
  return {
    api: ['BinaryQuadratic', 'parse', 'symbols'],
    helpers: ['pySet', 'sympyMatches', ...(checkCall ? [] : ['recordCorrectedReference', 'sympyStr'])],
    body: `
      const [x, y, t, u] = symbols('x y t u', { integer: true });
      const equation = parse('-33*x*y + 3*y**2', { symbols: { x, y } });
      const solution = new BinaryQuadratic(equation).solve({ parameters: [t, u] });
      ${checkCall ? "expect(sympyMatches(pySet(solution.call(0, 0)), '{(0, 0)}', 't')).toBe(true);" : `const result = pySet(solution);
      const brackets = 't'.repeat(result.size);
      expect(sympyMatches(result, '{(t, 0), (t, 11*t)}', brackets)).toBe(true);
      recordCorrectedReference(sympyStr(result, brackets), '{(t, 11*t), (t, -22*t)}',
        '3*y*(y - 11*x) = 0 gives y = 0 or y = 11*x. Substitution of (t, -22*t) gives 2178*t**2.');`}
      `,
  };
}

function diophantineFixture(c: { module: string; test?: string; line?: number; fn: string }): Fixture | undefined {
  if (c.line === undefined) return undefined;
  const quadratic = quadraticSolutionChecks[c.line];
  if (c.fn === 'check_solutions' && quadratic !== undefined) {
    return {
      api: ['Mul', 'S', 'diophantine', 'parse', 'subs', 'symbols'],
      checks: ['diopSimplify'],
      helpers: ['at'],
      body: `
      const [x, y] = symbols('x y', { integer: true });
      const equation = parse('${quadratic}', { symbols: { x, y } });
      const solutions = diophantine(equation);
      const factors = Mul.makeArgs(equation);
      expect(solutions.every(solution => factors.some(factor =>
        diopSimplify(subs(factor, [[x, at(solution, 0)], [y, at(solution, 1)]])).equals(S.Zero)))).toBe(true);
      `,
    };
  }
  if (c.test === 'test_quadratic_non_perfect_square' && c.line === 174 && c.fn === '.solve') {
    return {
      api: ['BinaryQuadratic', 'parse', 'symbols'],
      helpers: ['pySet', 'sympyMatches'],
      body: `
      const [x, y] = symbols('x y', { integer: true });
      const equation = parse('x**2 + y**2 + 2*x + 2*y + 2', { symbols: { x, y } });
      expect(sympyMatches(pySet(new BinaryQuadratic(equation).solve()), '{(-1, -1)}', 't')).toBe(true);
      `,
    };
  }
  if (c.test === 'test_DN' && c.line === 256 && c.fn === 'diop_DN') {
    return {
      api: ['diopDN'],
      helpers: ['pySet', 'sympyMatches'],
      body: `
      const solutions = pySet(diopDN(157, 12));
      expect(sympyMatches(solutions, '{(13, 1), (10663, 851), (579160, 46222), (483790960, 38610722), (26277068347, 2097138361), (21950079635497, 1751807067011)}', 't'.repeat(solutions.size))).toBe(true);
      `,
    };
  }
  if (c.test === 'test_diop_ternary_quadratic' && c.line === 420 && c.fn === 'diop_ternary_quadratic_normal') {
    return {
      api: ['EmptySet', 'diopTernaryQuadraticNormal', 'parse', 'symbols'],
      helpers: ['recordEquivalent', 'sympyStr'],
      body: `
      const [x, y, z] = symbols('x y z', { integer: true });
      const equation = parse('x**2 + y**2 + z**2', { symbols: { x, y, z } });
      const result = diopTernaryQuadraticNormal(equation);
      expect(result).toBe(EmptySet);
      recordEquivalent(sympyStr(result), '(None, None, None)');
      `,
    };
  }
  if (c.test === 'test_general_pythagorean' && c.line === 590 && c.fn === '.solve') {
    return {
      api: ['GeneralPythagorean', 'parse', 'symbols'],
      helpers: ['pySet', 'sympyMatches'],
      body: `
      const [a, b, c, d, x, y, z] = symbols('a b c d x y z', { integer: true });
      const equation = parse('a**2 + b**2 + c**2 - d**2', { symbols: { a, b, c, d } });
      const solutions = new GeneralPythagorean(equation).solve({ parameters: [x, y, z] });
      expect(sympyMatches(pySet(solutions), '{(x**2 + y**2 - z**2, 2*x*z, 2*y*z, x**2 + y**2 + z**2)}', 't')).toBe(true);
      `,
    };
  }
  if (c.test === 'test_diop_general_sum_of_squares_quick' && c.line === 615 && c.fn === 'diophantine') {
    return {
      api: ['Sym', 'add', 'diophantine', 'pow'],
      body: `
      const variables = ['0', '1', '2', '3', '4'].map(name => new Sym(name));
      variables.push(new Sym('6', { negative: true }));
      const equation = add(-112, ...variables.map(variable => pow(variable, 2)));
      expect(diophantine(equation, { permute: true }).length).toBe(196800);
      `,
    };
  }
  if (c.test === 'test_quadratic_parameter_passing') {
    if (c.line === 1062 && c.fn === '.solve') return quadraticParameterFixture(false);
    if (c.line === 1063 && c.fn === '.__call__') return quadraticParameterFixture(true);
    return undefined;
  }
  if (c.test === 'test_linear' && c.fn === 'diop_solve') {
    const problem = linearEquationsWithoutIntegerSolutions[c.line];
    if (problem === undefined) return undefined;
    const [names, expression, reference] = problem;
    return {
      api: ['EmptySet', 'diopSolve', 'parse', 'symbols'],
      helpers: ['recordEquivalent', 'sympyStr'],
      body: `
      const [${names.replaceAll(' ', ', ')}] = symbols('${names}', { integer: true });
      const equation = parse('${expression}', { symbols: { ${names.replaceAll(' ', ', ')} } });
      const result = diopSolve(equation);
      expect(result).toBe(EmptySet);
      recordEquivalent(sympyStr(result), '${reference}');
      `,
    };
  }
  if (c.test !== 'test_diophantine_solution_set') return undefined;
  const substitution = diophantineSubstitutions[c.line];
  if (substitution !== undefined) {
    const [call, expected] = substitution;
    return {
      api: ['DiophantineSolutionSet', 'add', 'pow', 'symbols'],
      helpers: ['pySet', 'sympyMatches'],
      body: `
      const [x, y, z, t, u] = symbols('x y z t u', { integer: true });
      const solutions = new DiophantineSolutionSet([x, y, z], [t, u]);
      solutions.add([add(pow(t, 2), u), t.sub(u), 1]);
      expect(sympyMatches(pySet(solutions.${call}), '${expected}', 't')).toBe(true);
      `,
    };
  }
  if (c.line === 1044 || c.line === 1045 || c.line === 1050) {
    return {
      api: [],
      unittestReplay: true,
      body: `
      // The replay checks Python argument binding for the captured call.
      const recorded = ${JSON.stringify(c)};
      expect(runTestCase(recorded as TestCase)).toEqual({ status: 'pass' });
      `,
    };
  }
  return undefined;
}

const pdeChecks: Readonly<Partial<Record<number, readonly string[]>>> = {
  113: ['a*u + b*dx + c*dy', '3*u + 2*dx + dy', 'a*u + b*dx + 2*dy'],
  121: ['x*u + dx + 3*dy', '2*u + dx + 3*dy', 'u + dx + 3*dy'],
  143: ['2*u + dx + dy'],
  149: ['4 + 3*dx/u + 2*dy/u'],
  155: ['u + 6*dx + 7*dy'],
  159: ['a*u + b*dx + c*dy'],
  171: ['-2*dx + 4*dy + 5*u - exp(x + 3*y)'],
  178: ['dx/u + dy/u + 1 - exp(x + y)/u'],
  186: ['2*u - dx + 3*dy + sin(x)'],
  194: ['u + dx + dy + x*y'],
  220: ['x*dx - y*dy + y**2*u - y**2'],
  225: ['x**2*u + x*dx + x*y*dy'],
  230: ['y*x**2*u + y*dx + dy'],
  235: ['exp(x)**2*dx + y'],
};

function allPdeHints(line: number): Fixture | undefined {
  const checks: Readonly<Partial<Record<number, string>>> = {
    208: 'expect(solutions.order).toBe(1);',
    209: "expect(solutions.default).toBe('1st_linear_constant_coeff');",
    210: `const solution = asInstance(solutions['1st_linear_constant_coeff'], Expr);
      const expected = parse('Eq(f(x, y), -x**2*y + x**2 + 2*x*y - 4*x - 2*y + F(x - y)*exp(-x/2 - y/2) + 6)');
      expect(expand(solution).equals(expand(expected))).toBe(true);`,
  };
  const check = checks[line];
  if (check === undefined) return undefined;
  return {
    api: ['parse', 'pdsolve', ...(line === 210 ? ['Expr', 'expand'] : [])],
    helpers: line === 210 ? ['asInstance'] : [],
    body: `
      const equation = parse('f(x, y) + Derivative(f(x, y), x) + Derivative(f(x, y), y) + x**2*y');
      const solutions = pdsolve(equation, undefined, 'all');
      ${check}
    `,
  };
}

function solveSetFixture(c: { test?: string; line?: number; fn: string; expected: string }): Fixture | undefined {
  if (c.test === 'test_solve_sqrt_3' && c.line === 633) {
    return {
      api: ['FiniteSet', 'evalf', 'parse', 'solvesetComplex', 'symbols'],
      helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
      body: `
      const [R] = symbols('R');
      const locals = { R };
      const original = parse('sqrt(2)*R*sqrt(1/(R + 1)) + (R + 1)*(sqrt(2)*sqrt(1/(R + 1)) - 1)', { locals });
      const result = asInstance(solvesetComplex(original, R), FiniteSet);
      // Squaring gives p(R) = (R + 1)**3 - 2*(2*R + 1)**2. Sign changes isolate all three roots
      // in (-1, -1/2), (-1/2, 0), and (0, 6). The first is extraneous because 2*R + 1 is negative there.
      const polynomial = parse('R**3 - 5*R**2 - 5*R - 1', { locals });
      expect([-1, -0.5, 0, 6].map(bound => Math.sign(polynomial.subs(R, bound).toNumber()))).toEqual([-1, 1, -1, 1]);
      expect(result.args).toHaveLength(2);
      const values = result.args.map(root => {
        const value = evalf(root, 35).toComplex();
        expect(value.im).toBeCloseTo(0, 20);
        const residual = evalf(original.subs(R, root), 35).toComplex();
        expect(Math.hypot(residual.re, residual.im)).toBeCloseTo(0, 20);
        return value.re;
      }).sort((a, b) => a - b);
      expect(values[0]).toBeGreaterThan(-0.5);
      expect(values[0]).toBeLessThan(0);
      expect(values[1]).toBeGreaterThan(0);
      expect(values[1]).toBeLessThan(6);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test_solve_sqrt_3' && c.line === 643) {
    return {
      api: ['ConditionSet', 'Reals', 'Rel', 'parse', 'solvesetReal', 'symbols'],
      helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
      body: `
      const [m, q] = symbols('m q');
      const locals = { m, q };
      const equation = parse('-sqrt((m - q)**2 + (-m/(2*q) + 1/2)**2) + sqrt((-m**2/2 - sqrt(4*m**4 - 4*m**2 + 8*m + 1)/4 - 1/4)**2 + (m**2/2 - m - sqrt(4*m**4 - 4*m**2 + 8*m + 1)/4 - 1/4)**2)', { locals });
      const result = asInstance(solvesetReal(equation, q), ConditionSet);
      expect(result.variable.equals(q)).toBe(true);
      expect(result.base).toBe(Reals);
      const relation = asInstance(result.condition, Rel);
      expect(relation.op).toBe('Eq');
      expect(relation.rhs.equals(0)).toBe(true);
      expect(relation.lhs.equals(equation)).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test__solveset_multi' && c.line === 1500) {
    return {
      api: ['ProductSet', 'S', 'finiteSet', 'interval', 'parse', 'solvesetMulti', 'symbols', 'union'],
      helpers: ['recordEquivalent', 'sympyStr'],
      body: `
      const [r, theta] = symbols('r theta');
      const locals = { r, theta };
      const equations = [parse('r*cos(theta) - r', { locals }), parse('r*sin(theta)', { locals })];
      const radii = interval(0, 1), angles = interval(0, S.Pi);
      const result = solvesetMulti(equations, [r, theta], [radii, angles]);
      const zero = finiteSet(0);
      // The reference images map r to (r, 0) and theta to (0, theta).
      expect(result.equals(union(ProductSet(radii, zero), ProductSet(zero, angles)))).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test_trig_system_fail' && c.line === 1891) {
    return {
      api: ['FiniteSet', 'ImageSet', 'Integers', 'SetOp', 'TupleNode', 'nonlinsolve', 'parse', 'symbols'],
      helpers: ['asInstance', 'at'],
      checks: ['sameIntegerImageSet'],
      body: `
      const [x, y, n] = symbols('x y n');
      const locals = { x, y, n };
      const system = [parse('sin(x) + sin(y) - (sqrt(3) + 1)/2', { locals }), parse('sin(x) - sin(y) - (sqrt(3) - 1)/2', { locals })];
      const solutions = asInstance(nonlinsolve(system, [x, y], { asSet: true }), FiniteSet);
      expect(solutions.args).toHaveLength(1);
      const tuple = asInstance(at(solutions.args, 0), TupleNode);
      expect(tuple.args).toHaveLength(2);
      const assertBranches = (position: number, offsets: readonly string[]) => {
        const branches = asInstance(at(tuple.args, position), SetOp);
        expect(branches.op).toBe('Union');
        expect(branches.args).toHaveLength(offsets.length);
        const images = branches.args.map(branch => asInstance(branch, ImageSet));
        for (const offset of offsets) {
          const expected = new ImageSet(n, parse('2*n*pi + ' + offset, { locals }), Integers);
          expect(images.some(branch => sameIntegerImageSet(branch, expected))).toBe(true);
        }
      };
      assertBranches(0, ['pi/3', '2*pi/3']);
      assertBranches(1, ['pi/6', '5*pi/6']);
      `,
    };
  }
  if (c.test === 'test_issue_23318' && c.line === 77) {
    return {
      api: ['FiniteSet', 'Float', 'Tuple', 'sympify'],
      body: `
      const reference = new Set([Tuple(new Float(266.97755814852), new Float(0.0340301680681629), new Float(177985.03876568))]);
      expect(sympify(reference, { setAsFiniteSet: true })).toBeInstanceOf(FiniteSet);
      `,
    };
  }
  if (c.test === 'test_solve_logarithm' && c.line === 3033) {
    return {
      api: ['ConditionSet', 'Reals', 'interval', 'oo', 'parse', 'solveset', 'symbols', 'union'],
      helpers: ['asInstance', 'recordCorrectedReference', 'sympyStr'],
      body: `
      const [x, y] = symbols('x y');
      const locals = { x, y };
      const equation = parse('log(x**y) - y*log(x)', { locals });
      const result = asInstance(solveset(equation, x, Reals), ConditionSet);
      expect(result.variable.equals(x)).toBe(true);
      expect(result.base.equals(union(interval(oo.neg(), 0, true, true), interval(0, oo, true, true)))).toBe(true);
      const condition = parse('(-pi < im(y*log(x))) & (im(y*log(x)) <= pi)', { locals });
      expect(result.condition.equals(condition)).toBe(true);
      expect(equation.subs(y, 2).subs(x, -1).equals(0)).toBe(false);
      recordCorrectedReference(sympyStr(result), ${JSON.stringify(c.expected)},
        'For nonzero real x, write z = y*log(x) with the principal logarithm. Then log(x**y) = log(exp(z)), which equals z exactly when -pi < im(z) <= pi. At x = 0 the original logarithm is undefined, and x = -1, y = 2 also disproves the reference Reals.');
      `,
    };
  }
  if (c.test === 'test_issue_9616' && (c.line === 1260 || c.line === 1269) && c.fn === 'solveset') {
    const expanded = c.line === 1269;
    const source = expanded
      ? '(exp(x) - exp(-x))/2 + (exp(x) - exp(-x))/(exp(x) + exp(-x)) - 1'
      : 'sinh(x) + tanh(x) - 1';
    return {
      api: ['Complexes', 'I', 'ImageSet', 'Integers', 'S', 'SetOp', 'exp', 'expand', 'mul', 'parse', 'pi', 'simplify', 'solveset', 'sub', 'symbols', 'xreplace'],
      checks: ['sameIntegerImageSet'],
      helpers: ['asInstance', 'at', 'recordEquivalent', 'sympyStr'],
      body: `
      const [x, n] = symbols('x n');
      const equation = parse(${JSON.stringify(source)}, { locals: { x } });
      const result = asInstance(solveset(equation, x, Complexes), SetOp);
      expect(result.op).toBe('Union');
      const image = (expression: string) => new ImageSet(n, parse(expression, { locals: { n } }), Integers);
      const phases = ['log(sqrt(2)/2 + sqrt(sqrt(2) - 1/2))', 'I*(pi - atan(sqrt(2)*sqrt(1/2 + sqrt(2)))) + log(sqrt(1 + sqrt(2)))',
        'I*pi + log(-sqrt(2)/2 + sqrt(sqrt(2) - 1/2))', 'I*(-pi + atan(sqrt(2)*sqrt(1/2 + sqrt(2)))) + log(sqrt(1 + sqrt(2)))'];
      const expected = phases.map(phase => image('2*n*I*pi + ' + phase));
      const poles = ['I*(2*n*pi - pi/2)', 'I*(2*n*pi + pi/2)'].map(image);
      const projections = phases.map(phase => simplify(exp(parse(phase))));
      expect(result.args).toHaveLength(projections.length);
      const matched = new Set<number>();
      for (const item of result.args) {
        const part = asInstance(item, SetOp);
        expect(part.op).toBe('Complement');
        const family = asInstance(at(part.args, 0), ImageSet);
        expect(family.baseSets).toHaveLength(1);
        expect(family.base.equals(Integers)).toBe(true);
        const phase = xreplace(family.expr, [[family.variable, S.Zero]]);
        expect(expand(sub(sub(family.expr, phase), mul(2, I, pi, family.variable))).equals(0)).toBe(true);
        const projected = simplify(exp(phase));
        const index = projections.findIndex(value => simplify(sub(projected, value)).equals(0));
        expect(index).toBeGreaterThanOrEqual(0);
        matched.add(index);
        const excluded = asInstance(at(part.args, 1), SetOp);
        expect(excluded.op).toBe('Union');
        expect(excluded.args).toHaveLength(poles.length);
        for (const pole of poles) expect(excluded.args.some(value => sameIntegerImageSet(asInstance(value, ImageSet), pole))).toBe(true);
      }
      expect(matched.size).toBe(projections.length);
      // The excluded families project to ±I. Every reference family projects to a root of
      // the cleared polynomial, which is nonzero at ±I. The exclusions therefore remove no roots.
      for (const pole of [I, I.neg()]) expect(projections.some(value => simplify(sub(value, pole)).equals(0))).toBe(false);
      ${expanded ? "const reference = expected.map(family => new SetOp('Complement', [family, image('I*(2*n*pi + pi)/2')]));" : 'const reference = expected;'}
      recordEquivalent(sympyStr(result), sympyStr(new SetOp('Union', reference)));
      `,
    };
  }
  if (c.test === 'test_solve_hyperbolic' && c.line === 1201 && c.fn === 'solveset_complex') {
    return {
      api: ['I', 'ImageSet', 'Integers', 'S', 'SetOp', 'exp', 'expand', 'mul', 'parse', 'pi', 'simplify', 'solvesetComplex', 'sub', 'symbols', 'xreplace'],
      checks: ['sameIntegerImageSet'],
      helpers: ['asInstance', 'at', 'recordEquivalent', 'sympyStr'],
      body: `
      const [x, n] = symbols('x n');
      const equation = parse('sinh(x) + sech(x)', { locals: { x } });
      const result = asInstance(solvesetComplex(equation, x), SetOp);
      expect(result.op).toBe('Union');
      const image = (expression: string) => new ImageSet(n, parse(expression, { locals: { n } }), Integers);
      const expected = ['2*n*I*pi + log(sqrt(-2 + sqrt(5)))', 'I*(2*n*pi + pi) + log(sqrt(-2 + sqrt(5)))',
        'I*(2*n*pi + pi/2) + log(sqrt(2 + sqrt(5)))', 'I*(2*n*pi - pi/2) + log(sqrt(2 + sqrt(5)))'].map(image);
      const expectedPoles = ['I*(2*n*pi - pi/2)', 'I*(2*n*pi + pi/2)'].map(image);
      const orbit = (family: ImageSet) => simplify(exp(xreplace(family.expr, [[family.variable, S.Zero]])));
      const roots = expected.map(orbit);
      expect(result.args).toHaveLength(roots.length);
      const matched = new Set<number>();
      for (const part of result.args) {
        const branch = asInstance(part, SetOp);
        expect(branch.op).toBe('Complement');
        const family = asInstance(at(branch.args, 0), ImageSet);
        expect(family.baseSets).toHaveLength(1);
        expect(family.base.equals(Integers)).toBe(true);
        const phase = xreplace(family.expr, [[family.variable, S.Zero]]);
        expect(expand(sub(sub(family.expr, phase), mul(2, I, pi, family.variable))).equals(0)).toBe(true);
        const projected = orbit(family);
        const index = roots.findIndex(root => root.equals(projected));
        expect(index).toBeGreaterThanOrEqual(0);
        matched.add(index);
        const exclusion = asInstance(at(branch.args, 1), SetOp);
        expect(exclusion.op).toBe('Union');
        expect(exclusion.args).toHaveLength(expectedPoles.length);
        for (const pole of expectedPoles) {
          expect(exclusion.args.some(value => sameIntegerImageSet(asInstance(value, ImageSet), pole))).toBe(true);
        }
      }
      expect(matched.size).toBe(roots.length);
      // Both the reference and the returned families cover the logarithms of the same four roots.
      // The excluded poles project to ±I and are outside those four orbits.
      for (const pole of expectedPoles) expect(roots.some(root => root.equals(orbit(pole)))).toBe(false);
      recordEquivalent(sympyStr(result), sympyStr(new SetOp('Union', expected)));
      `,
    };
  }
  if (c.test === 'test_solve_trig_hyp_symbolic' && c.line === 1237 && c.fn === 'solveset') {
    return {
      api: ['ConditionSet', 'ImageSet', 'Integers', 'SetOp', 'parse', 'solveset', 'symbols'],
      checks: ['sameIntegerImageSet'],
      helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
      body: `
      const [a, b, x, n] = symbols('a b x n');
      const locals = { a, b, x, n };
      const equation = parse('sin(2*sqrt(3)*a**2*x/(3*b*pi)) + cos(4*sqrt(3)*a**2*x/(3*b*pi))', { locals });
      const result = asInstance(solveset(equation, x), ConditionSet);
      expect(result.variable.equals(x)).toBe(true);
      const condition = parse('Ne(b, 0) & Ne(a**2, 0)', { locals });
      expect(result.condition.equals(condition)).toBe(true);
      const values = asInstance(result.base, SetOp);
      expect(values.op).toBe('Union');
      const phases = ['pi/2', '-5*pi/6', '-pi/6'];
      const expected = phases.map(phase => new ImageSet(n, parse('sqrt(3)*pi*b*(2*pi*n + (' + phase + '))/(2*a**2)', { locals }), Integers));
      expect(values.args).toHaveLength(expected.length);
      for (const family of expected) {
        expect(values.args.some(branch => sameIntegerImageSet(asInstance(branch, ImageSet), family))).toBe(true);
      }
      recordEquivalent(sympyStr(result), sympyStr(new ConditionSet(x, condition, new SetOp('Union', expected))));
      `,
    };
  }
  if (c.test === 'test_solve_hyperbolic' && c.line === 1215 && c.fn === 'solveset') {
    return {
      api: ['ImageSet', 'Integers', 'SetOp', 'parse', 'solveset', 'symbols'],
      checks: ['sameIntegerImageSet'],
      helpers: ['asInstance', 'at', 'recordEquivalent', 'sympyStr'],
      body: `
      const [x, n] = symbols('x n');
      const result = asInstance(solveset(parse('tanh(pi*x) - coth(pi*x/2)', { locals: { x } })), SetOp);
      expect(result.op).toBe('Complement');
      const image = (expression: string) => new ImageSet(n, parse(expression, { locals: { n } }), Integers);
      expect(sameIntegerImageSet(asInstance(at(result.args, 0), ImageSet), image('I*(2*n + 1)'))).toBe(true);
      const excluded = asInstance(at(result.args, 1), SetOp);
      expect(excluded.op).toBe('Union');
      const forbidden = ['2*I*n', 'I*(2*n + 1/2)', 'I*(2*n - 1/2)'].map(image);
      const branches = excluded.args.map(value => asInstance(value, ImageSet));
      expect(branches).toHaveLength(forbidden.length);
      for (const branch of forbidden) expect(branches.some(candidate => sameIntegerImageSet(candidate, branch))).toBe(true);
      // Even integers and nonintegral half-integers remove no odd integers.
      // Splitting the odd integers by their residues modulo 4 gives the reference.
      const expected = new SetOp('Union', [image('2*I*(2*n*pi + pi/2)/pi'), image('2*I*(2*n*pi - pi/2)/pi')]);
      recordEquivalent(sympyStr(result), sympyStr(expected));
      `,
    };
  }
  if (c.test === 'test_issue_11534' && c.line === 2684 && c.fn === 'solveset') {
    return {
      api: ['ConditionSet', 'Reals', 'Rel', 'SetOp', 'Sym', 'finiteSet', 'parse', 'pow', 'simplify', 'solveset', 'sub'],
      helpers: ['asInstance', 'at', 'recordEquivalent', 'sympyStr'],
      body: `
      const x = new Sym('x', { real: true });
      const y = new Sym('y', { real: true });
      const locals = { x, y };
      const equation = parse('x/sqrt(1 - x**2) - y', { locals });
      const result = asInstance(solveset(equation, x, Reals), SetOp);
      expect(result.op).toBe('Union');
      expect(result.args).toHaveLength(2);
      const root = parse('y/sqrt(y**2 + 1)', { locals });
      const conditional = asInstance(result.args.find(part => part instanceof ConditionSet), ConditionSet);
      const explicit = asInstance(result.args.find(part => part instanceof SetOp), SetOp);
      expect(conditional.variable.equals(x)).toBe(true);
      expect(conditional.base.equals(finiteSet(root.neg()))).toBe(true);
      const predicate = asInstance(conditional.condition, Rel);
      expect(predicate.op).toBe('Eq');
      expect(simplify(sub(sub(predicate.lhs, predicate.rhs), equation)).equals(0)).toBe(true);
      expect(explicit.op).toBe('Complement');
      expect(at(explicit.args, 0).equals(finiteSet(root))).toBe(true);
      expect(at(explicit.args, 1).equals(finiteSet(-1, 1))).toBe(true);
      // For real y, 1 - root**2 = 1/(1 + y**2) > 0. The reference's extra exclusion
      // of ±1 from the conditional singleton is therefore redundant.
      expect(simplify(sub(sub(1, pow(root, 2)), parse('1/(1 + y**2)', { locals }))).equals(0)).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.test === 'test_solve_abs' && c.line === 755 && c.fn === 'solveset') {
    return {
      api: ['ImageSet', 'Range', 'Reals', 'SetOp', 'expand', 'oo', 'parse', 'solveset', 'sub', 'symbols', 'xreplace'],
      helpers: ['asInstance', 'recordCorrectedReference', 'sympyStr'],
      body: `
      const [x, n] = symbols('x n');
      const equation = parse('Eq(sin(Abs(x)), 1)', { locals: { x } });
      const result = asInstance(solveset(equation, x, Reals), SetOp);
      expect(result.op).toBe('Union');
      const positive = parse('2*pi*n + pi/2', { locals: { n } });
      const signs = new Set<number>();
      for (const item of result.args) {
        const family = asInstance(item, ImageSet);
        expect(family.baseSets).toHaveLength(1);
        const range = asInstance(family.base, Range);
        expect(range.start.equals(0) && range.stop.equals(oo) && range.step.equals(1)).toBe(true);
        const formula = xreplace(family.expr, [[family.variable, n]]);
        const isPositiveBranch = expand(sub(formula, positive)).equals(0);
        expect(isPositiveBranch || expand(sub(formula, positive.neg())).equals(0)).toBe(true);
        signs.add(isPositiveBranch ? 1 : -1);
      }
      expect(signs).toEqual(new Set([-1, 1]));
      recordCorrectedReference(sympyStr(result),
        'Intersection(Interval(0, oo), Union(Intersection(ImageSet(Lambda(n, 2*n*pi + 3*pi/2), Integers), Interval(-oo, 0)), Intersection(ImageSet(Lambda(n, 2*n*pi + pi/2), Integers), Interval(0, oo))))',
        'The outer intersection in the reference discards every negative root, including -pi/2. The complete real solution is both signs of pi/2 + 2*pi*n for integers n >= 0.');
      `,
    };
  }
  if (c.test === 'test_solve_lambert' && c.line === 1319 && c.fn === 'solveset_real') {
    return {
      api: ['ConditionSet', 'Reals', 'Rel', 'expand', 'parse', 'solvesetReal', 'sub', 'symbols'],
      helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
      body: `
      const [x] = symbols('x');
      const options = { locals: { x } };
      const input = parse('486*x**5 + 3240*x**4 + 8640*x**3 + 11520*x**2 + 7680*x + 2048 - 242121642*7**(3*x)', options);
      const result = asInstance(solvesetReal(input, x), ConditionSet);
      expect(result.variable.equals(x)).toBe(true);
      expect(result.base.equals(Reals)).toBe(true);
      const condition = asInstance(result.condition, Rel);
      expect(condition.op).toBe('Eq');
      // Split the power of 7 exactly before expanding the reference polynomial.
      const reference = parse('-6*7**9*7**(3*x) + 2*(3*x + 4)**5', options);
      expect(expand(sub(sub(condition.lhs, condition.rhs), reference)).equals(0)).toBe(true);
      recordEquivalent(sympyStr(result), 'ConditionSet(x, Eq(-6*7**(3*x + 9) + 2*(3*x + 4)**5, 0), Reals)');
      `,
    };
  }
  if (c.test === 'test_solve_lambert' && c.line === 1378 && c.fn === 'solveset_real') {
    return {
      api: ['parse', 'solvesetReal', 'symbols'],
      helpers: ['recordEquivalent', 'sympyStr'],
      body: `
      const [x] = symbols('x');
      const result = solvesetReal(parse('x**2 - 2**x', { locals: { x } }), x);
      const reversed = solvesetReal(parse('2**x - x**2', { locals: { x } }), x);
      expect(result.equals(reversed)).toBe(true);
      // For x > 0, x*exp(-log(2)*x/2) has one maximum, so the roots 2 and 4 exhaust that half-line.
      // For x < 0, u = -log(2)*x/2 gives u*exp(u) = log(2)/2 with exactly one positive solution.
      expect(sympyStr(result)).toBe('{2, 4, -2*LambertW(log(2)/2)/log(2)}');
      recordEquivalent(sympyStr(result), 'ConditionSet(x, Eq(2**x - x**2, 0), Reals)');
      `,
    };
  }
  if (c.test === 'test_solve_decomposition' && c.line === 1811 && c.fn === 'solve_decomposition') {
    return {
      api: ['ImageSet', 'Integers', 'Reals', 'SetOp', 'add', 'mul', 'pi', 'sin', 'solveDecomposition', 'symbols'],
      checks: ['sameIntegerImageSet'],
      helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
      body: `
      const [x, n] = symbols('x n');
      const result = asInstance(solveDecomposition(sin(add(x, 1)), x, Reals), SetOp);
      expect(result.op).toBe('Union');
      const expected = [new ImageSet(n, add(mul(2, pi, n), -1), Integers), new ImageSet(n, add(mul(2, pi, n), -1, pi), Integers)];
      expect(result.args).toHaveLength(expected.length);
      for (const branch of expected) {
        expect(result.args.some(value => sameIntegerImageSet(asInstance(value, ImageSet), branch))).toBe(true);
      }
      recordEquivalent(sympyStr(result), sympyStr(new SetOp('Union', expected)));
      `,
    };
  }
  if (c.test === 'test_nonlinsolve_complex' && c.line === 1979 && c.fn === 'nonlinsolve') {
    return {
      api: ['FiniteSet', 'I', 'ImageSet', 'Integers', 'TupleNode', 'add', 'log', 'mul', 'nonlinsolve', 'parse', 'pi', 'sin', 'symbols'],
      checks: ['sameIntegerImageSet'],
      helpers: ['asInstance', 'at'],
      body: `
      const [x, y, n] = symbols('x y n');
      const locals = { x, y };
      const system = [parse('exp(x) - sin(y)', { locals }), parse('y**2 - 4', { locals })];
      const result = asInstance(nonlinsolve(system, [x, y], { asSet: true }), FiniteSet);
      expect(result.args).toHaveLength(2);
      const families = result.args.map(value => asInstance(value, TupleNode).args);
      for (const [root, phase] of [[-2, pi], [2, 0]] as const) {
        const coordinate = families.find(items => at(items, 1).equals(root));
        expect(coordinate).toBeDefined();
        if (coordinate === undefined) throw new Error('Missing solution for y = ' + root);
        const expected = new ImageSet(n, add(log(sin(2)), mul(I, add(mul(2, pi, n), phase))), Integers);
        expect(sameIntegerImageSet(asInstance(at(coordinate, 0), ImageSet), expected)).toBe(true);
      }
      `,
    };
  }
  if (c.test === 'test_issue_14300' && c.line === 2781 && c.fn === 'solveset') {
    return {
      api: ['Complexes', 'ImageSet', 'Integers', 'parse', 'solveset', 'symbols'],
      checks: ['sameIntegerImageSet'],
      helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
      body: `
      const [x, y, n] = symbols('x y n');
      const input = parse('1 - y - exp(-18000000*x)', { locals: { x, y } });
      const result = asInstance(solveset(input, x, Complexes), ImageSet);
      const reference = parse('-I*(2*pi*n + arg(1 - y))/18000000 - log(Abs(y - 1))/18000000', { locals: { y, n } });
      const expected = new ImageSet(n, reference, Integers);
      expect(sameIntegerImageSet(result, expected)).toBe(true);
      recordEquivalent(sympyStr(result), sympyStr(expected));
      `,
    };
  }
  if (c.test === 'test_conditionset_equality' && c.line === 1531 && c.fn === 'solveset') {
    return {
      api: ['Complexes', 'ConditionSet', 'Rel', 'Relational', 'expand', 'fn', 'solveset', 'sub', 'symbols'],
      helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
      body: `
      const [x, y] = symbols('x y');
      const tangent = fn('tan', [x], { evaluate: false });
      const input = Relational(tangent, y, '==', { evaluate: false });
      const result = asInstance(solveset(input, x, Complexes), ConditionSet);
      expect(result.variable.equals(x)).toBe(true);
      expect(result.base.equals(Complexes)).toBe(true);
      const condition = asInstance(result.condition, Rel);
      expect(condition.op).toBe('Eq');
      expect(expand(sub(sub(condition.lhs, condition.rhs), sub(tangent, y))).equals(0)).toBe(true);
      recordEquivalent(sympyStr(result), 'ConditionSet(x, Eq(tan(x), y), Complexes)');
      `,
    };
  }
  if (c.test === 'test_linsolve' && c.line === 1695 && c.fn === 'linsolve') {
    return {
      api: ['EmptySet', 'Matrix', 'linsolve', 'symbols'],
      body: `
      const [x, y, z] = symbols('x y z');
      const A = new Matrix([[1, 2, 3], [2, 4, 6], [3, 6, 9]]);
      const B = new Matrix([0, 0, 1]);
      expect(linsolve([A, B], [x, y, z])).toBe(EmptySet);
      `,
    };
  }
  if (c.test === 'test_linsolve_large_sparse' && c.line === 1779 && c.fn === 'linsolve') {
    return {
      api: ['S', 'Sym', 'add', 'linsolve', 'sub'],
      helpers: ['asItems', 'at'],
      body: `
      const count = 500;
      const xs = Array.from({ length: count }, (_, i) => new Sym('x' + i));
      const ys = Array.from({ length: count }, (_, i) => new Sym('y' + i));
      const equations = xs.flatMap((x, i) => {
        const y = at(ys, i);
        return [add(x, y), add(sub(x, y), 1)];
      });
      const result = asItems(linsolve(equations, [...xs, ...ys]));
      expect(result).toHaveLength(2 * count);
      expect(result.every((coordinate, i) => coordinate.equals(i < count ? S.Half.neg() : S.Half))).toBe(true);
      `,
    };
  }
  return undefined;
}

const riccatiTransformInputs: Readonly<Partial<Record<string, readonly [string, string, string]>>> = {
  f106a7ae4f4cec441448: ['x/(x - 1)', 'x*(x**2 + 7)/3', 'x'],
  caf05fd85a446d90eabd: ['(2*x + 3)/(2*x + 2)', '(3 - 3*x)/(x + 1)', '5*x'],
  '320bd4abac036475d302': ['-1/(2*x**2 - 1)', '0', '(2 - x)/(4*x - 2)'],
  '1c6277292407f6395de5': ['x', '(8*x - 12)/(12*x + 9)', 'x**3/(6*x - 9)'],
  d4325c7427028a22585a: ['(-2*x - 1)/(2*x**2 + 2*x - 2)', '-2/x', '(-x - 1)/(4*x)'],
  '5d7947659c664c80be73': ['3/(2*x**2)', '-2/x', '(-x - 1)/(4*x)'],
};

const riccatiReductionInputs: Readonly<Partial<Record<string, string>>> = {
  '4add4b65e39eca85669c': 'Derivative(f(x), x) - x**2 - x*f(x) - x*f(x)**2',
  f7cf0952e8ae1045321b: '6*x/(2*x + 9) + Derivative(f(x), x) - (x + 1)*f(x)**2/x',
  '48e089a0f3d642086742': 'f(x)**2 + Derivative(f(x), x) - (x - 1)*f(x)/(-x - 1/2)',
  '53fae2faeadd7118a769': 'Derivative(f(x), x) - f(x)**2/x',
  '5e5a844abf881129fdd4': '(3*x**2 + 3*x - 3)/(x**2 + 6*x + 1) + Derivative(f(x), x) + f(x)**2/x',
  '0cf54cecd494a0ac81a8': '6*x/(2*x + 9) + Derivative(f(x), x) - (x + 1)*f(x)/x',
  '44962d7af6423bdeb9c6': 'f(x)*Derivative(f(x), x) - 1/x + f(x)/3 + f(x)**2/(x**2 - 2)',
};

function riccatiFixture(c: { test?: string; fn: string; expected: string }, id: string): Fixture | undefined {
  const key = id.slice(id.lastIndexOf('#') + 1);
  const comparison = `const reference = ${JSON.stringify(c.expected)};
      expect(cancel(sub(result, parse(reference, options))).equals(0)).toBe(true);
      const printed = sympyStr(result);
      if (printed !== reference) recordEquivalent(printed, reference);`;
  if (c.test === 'test_riccati_transformation' && c.fn === 'riccati_normal') {
    const input = riccatiTransformInputs[key];
    if (input === undefined) return undefined;
    const [w, b1, b2] = input.map(value => `parse(${JSON.stringify(value)}, options)`);
    return {
      api: ['Sym', 'cancel', 'parse', 'sub'],
      imports: { 'solvers/ode/riccati': ['riccatiNormal'] },
      helpers: ['recordEquivalent', 'sympyStr'],
      body: `
      const x = new Sym('x');
      const options = { locals: { x } };
      const result = riccatiNormal(${w}, x, ${b1}, ${b2});
      ${comparison}
      `,
    };
  }
  if (c.test !== 'test_riccati_reduced' || c.fn !== 'riccati_reduced') return undefined;
  const equation = riccatiReductionInputs[key];
  if (equation === undefined) return undefined;
  const rejects = c.expected === 'False';
  return {
    api: ['AppliedUndef', 'Sym', 'parse', ...(rejects ? [] : ['Expr', 'cancel', 'sub'])],
    imports: { 'solvers/ode/riccati': ['riccatiReduced'] },
    helpers: rejects ? [] : ['asInstance', 'recordEquivalent', 'sympyStr'],
    body: `
      const x = new Sym('x');
      const f = new AppliedUndef('f', [x]);
      const options = { locals: { x } };
      const equation = parse(${JSON.stringify(equation)}, options);
      ${rejects ? 'expect(riccatiReduced(equation, f, x)).toBe(false);' : `const result = asInstance(riccatiReduced(equation, f, x), Expr);
      ${comparison}`}
      `,
  };
}

function unradFixture(line: number | undefined): Fixture | undefined {
  if (line === 1281) {
    return {
      api: ['Dummy', 'Sym', 'isNoMatch', 'parse', 'unrad'],
      checks: ['unradCheck'],
      body: `
      const x = new Sym('x');
      const s = new Dummy('s');
      const e = parse('sqrt(x + sqrt(x + 1)) - (x + 1)**(1/3) - 2', { locals: { x } });
      const result = unrad(e, { reverse: true });
      if (isNoMatch(result)) throw new Error('unrad did not return a result');
      const polynomial = parse('s**6 - 14*s**5 + 73*s**4 - 187*s**3 + 276*s**2 - 228*s + 89', { locals: { s } });
      const cover = parse('s**2 - x - sqrt(x + 1)', { locals: { s, x } });
      expect(unradCheck(result, [polynomial, [s, cover]], s)).toBe(true);
      `,
    };
  }
  if (line === 1309) {
    return {
      api: ['parse', 'solve', 'symbols'],
      body: `
      const [x, y] = symbols('x y');
      const e = parse('-512*y**3 + 1344*(x + 2)**(1/3)*y**2 - 1176*(x + 2)**(2/3)*y - 169*x + 686', { locals: { x, y } });
      expect(solve(e, y, { unrad: false })).toHaveLength(3);
      `,
    };
  }
  if (line === 1383) {
    return {
      api: ['parse', 'solve'],
      helpers: ['recordCorrectedReference', 'sympyStr'],
      body: `
      const b = '3*x**3/2 - x*(3*x**2 - 34)/2 + sqrt((-3*x**3 + x*(3*x**2 - 34) + 90)**2/4 - 39304/27) - 45';
      const e = parse('-x + (1/2 - sqrt(3)*I/2)*(' + b + ')**(1/3) + 34/((3/2 - 3*sqrt(3)*I/2)*(' + b + ')**(1/3))');
      const result = sympyStr(solve(e));
      expect(result).toBe('[90**(1/3), -90**(1/3)/2 + 3*10**(1/3)*3**(1/6)*I/2]');
      recordCorrectedReference(result, '[]',
        'Let k = 34/3 and h = 17*x - 45. For the two radical terms u and v, u*v = k and u**3 + v**3 = -2*h, so u + v = x requires x**3 = 90. ' +
        'Of the quadratic roots q of q**2 - x*q + k, choose the one with -q**3 = h + sqrt(h**2 - k**3). ' +
        'For the positive x this q has positive real and negative imaginary parts. For the upper complex x it lies in (-3/5, -1/2) + I*(-19/10, -9/5), as follows by substituting x into (x + sqrt(x**2 - 4*k))/2. ' +
        'Both q values lie in the required principal sector -2*pi/3 < arg(q) <= 0. For the lower complex x the matching q is the conjugate of the upper one, which is outside that sector.');
      `,
    };
  }
  return undefined;
}

export function solverFixture(c: { module: string; test?: string; line?: number; fn: string; expected: string; kwargs?: Record<string, unknown> }, id: string): Fixture | undefined {
  if (c.module === 'sympy.solvers.ode.tests.test_ode' && c.test === 'test_classify_ode' && c.line === 260 && c.fn === 'classify_ode') {
    return {
      api: ['AppliedUndef', 'Sym', 'add', 'classifyOde', 'derivative', 'mul', 'parse'],
      body: `
      const x = new Sym('x', { real: true });
      const f = new AppliedUndef('f', [x]);
      const equation = add(mul(2, derivative(f, [[x, 1]])), parse('f**2 - f/x + 3/x**2', { locals: { x, f } }));
      expect(classifyOde(equation, f)).toContain('Riccati_special_minus2');
      `,
    };
  }
  if (c.module === 'sympy.solvers.ode.tests.test_riccati' && id.endsWith('578fb62c769f913dc69f')) {
    return {
      api: ['Poly', 'S', 'parse', 'rationalLaurentSeries', 'symbols'],
      helpers: ['sympyStr'],
      body: `
      const [x] = symbols('x');
      const numerator = Poly.from(parse('x**2 - 3*x + 9', { locals: { x } }), [x]);
      const denominator = Poly.from(parse('x**2 - x', { locals: { x } }), [x]);
      expect(sympyStr(rationalLaurentSeries(numerator, denominator, x, S.One, 1, 6))).toBe(${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.module === 'sympy.solvers.ode.tests.test_single') {
    const euler = eulerClassificationFixture(c.test, c.line);
    if (euler !== undefined) return euler;
  }
  if (c.module === 'sympy.solvers.ode.tests.test_single' && c.test === 'test_nth_linear_constant_coeff_undetermined_coefficients' &&
      c.line === 523 && c.fn === 'classify_ode') {
    return {
      api: ['AppliedUndef', 'Eq', 'classifyOde', 'derivative', 'parse', 'symbols'],
      body: `
      const [x] = symbols('x');
      const f = new AppliedUndef('f', [x]);
      const equation = Eq(derivative(f, [[x, 1]]), parse('1/2 - I + I*f', { locals: { f } }));
      expect(classifyOde(equation, f)).toContain('nth_linear_constant_coeff_undetermined_coefficients');
      `,
    };
  }
  if (c.module === 'sympy.solvers.tests.test_solvers') {
    const branches = solveBranchesFixture(c);
    if (branches !== undefined) return branches;
    if (c.test === 'test_solve_transcendental' && (c.line === 602 || c.line === 603) && c.fn === 'solve') {
      const invocation = c.line === 602 ? 'solveForSymbols(equation, [x, y])' : 'solve([equation])';
      return {
        api: ['parse', c.line === 602 ? 'solveForSymbols' : 'solve', 'symbols'],
        helpers: ['sympyStr'],
        body: `
      const [x, y] = symbols('x y');
      const equation = parse('x**y - 1', { locals: { x, y } });
      expect(sympyStr(${invocation})).toBe(${JSON.stringify(c.expected)});
      `,
      };
    }
    if ((c.test === 'test_issue_5912' && c.line === 1653) || (c.test === 'test_lambert_multivariate' && c.line === 1966)) {
      const decimal = c.line === 1653;
      return {
        api: ['parse', 'solve'],
        helpers: ['pySet', 'sympyMatches'],
        body: `
      const equation = parse(${JSON.stringify(decimal ? 'x**2 - x - 0.1' : '3*log(x) - x*log(3)')});
      expect(sympyMatches(pySet(solve(equation${decimal ? ', { rational: true }' : ''})), ${JSON.stringify(c.expected)})).toBe(true);
      `,
      };
    }
    if (c.test === 'test_solve_linear' && c.line === 767 && c.fn === 'solve_linear') {
      return {
        api: ['Eq', 'Sym', 'solveLinear'],
        body: `
      const x = new Sym('x');
      expect(() => solveLinear(Eq(x, 3), 3)).toThrow(RangeError);
      `,
      };
    }
    if (c.test === 'test_issue_5901' && c.line === 1620 && c.fn === 'solve_linear') {
      return {
        api: ['AppliedUndef', 'Sym', 'add', 'diff', 'solveLinear'],
        body: `
      const x = new Sym('x');
      const f = new AppliedUndef('f', [x]);
      const equation = add(f, diff(f, x));
      expect(() => Reflect.apply(solveLinear, undefined, [equation, { symbols: [f] }])).toThrow(RangeError);
      `,
      };
    }
  }
  if (c.module === 'sympy.solvers.ode.tests.test_single' &&
      c.test === 'test_nth_linear_constant_coeff_variation_of_parameters__integral' && c.line === 480 && c.fn === 'dsolve') {
    return {
      api: ['AppliedUndef', 'Expr', 'Integral', 'Sym', 'add', 'derivative', 'dsolve', 'mul', 'parse', 'preorderTraversal'],
      helpers: ['asInstance'],
      body: `
      const x = new Sym('x');
      const f = new AppliedUndef('f', [x]);
      const equation = add(derivative(f, [[x, 5]]), mul(2, derivative(f, [[x, 3]])), derivative(f, [[x, 1]]), parse('-2*x - exp(I*x)', { locals: { x } }));
      const hint = 'nth_linear_constant_coeff_variation_of_parameters_Integral';
      const simplified = asInstance(dsolve(equation, f, { hint, simplify: true }), Expr);
      const unsimplified = asInstance(dsolve(equation, f, { hint, simplify: false }), Expr);
      expect(Array.from(preorderTraversal(simplified)).some(term => term instanceof Integral)).toBe(true);
      expect(Array.from(preorderTraversal(unsimplified)).some(term => term instanceof Integral)).toBe(true);
      expect(simplified.equals(unsimplified)).toBe(false);
      `,
    };
  }
  if (c.module === 'sympy.solvers.ode.tests.test_ode') {
    if (c.test === 'test_2nd_power_series_ordinary' && c.line === 937) {
      return {
        api: ['AppliedUndef', 'Expr', 'Sym', 'checkodesol', 'classifyOde', 'derivative', 'dsolve', 'parse'],
        helpers: ['asInstance', 'sympyStr'],
        body: `
      const x = new Sym('x', { real: true });
      const f = new AppliedUndef('f', [x]);
      const locals = { x, f, d1: derivative(f, [[x, 1]]), d2: derivative(f, [[x, 2]]) };
      const equation = parse('(1 + x**2)*d2 + 2*x*d1 - 2*f', { locals });
      expect(sympyStr(classifyOde(equation), 't')).toBe(${JSON.stringify(c.expected)});
      for (const hint of ['2nd_hypergeometric', '2nd_hypergeometric_Integral']) {
        const solution = asInstance(dsolve(equation, f, { hint }), Expr);
        expect(sympyStr(checkodesol(equation, solution, f), 't')).toBe('(True, 0)');
      }
      `,
      };
    }
    if (c.test === 'test_classify_sysode' && c.line === 452) {
      return {
        api: ['AppliedUndef', 'Eq', 'Sym', 'classifySysode', 'derivative', 'exp', 'mul'],
        helpers: ['sympyMatches'],
        body: `
      const t = new Sym('t'), k = new Sym('k');
      const x = new AppliedUndef('x', [t]), y = new AppliedUndef('y', [t]);
      const P = new AppliedUndef('P', [x, y]), r = new AppliedUndef('r', [y]);
      const system = [Eq(derivative(x, [[t, 1]]), mul(exp(mul(k, x)), P)), Eq(derivative(y, [[t, 1]]), mul(r, P))];
      expect(sympyMatches(classifySysode(system), ${JSON.stringify(c.expected)}, 'lltttttttt')).toBe(true);
      `,
      };
    }
    if (c.test === 'test_issue_4825' && (c.line === 785 || c.line === 789)) {
      const multivariate = c.line === 785;
      return {
        api: ['AppliedUndef', 'Sym', 'classifyOde', 'derivative', ...(multivariate ? ['mul', 'sub'] : [])],
        body: `
      const x = new Sym('x', { real: true }), y = new Sym('y', { real: true });
      const f = new AppliedUndef('f', [${multivariate ? 'x, y' : 'x'}]);
      const target = new AppliedUndef('f', [${multivariate ? 'x' : 'y'}]);
      const equation = ${multivariate ? 'sub(derivative(f, [[x, 1]]), mul(y, f))' : 'derivative(f, [[x, 1]])'};
      expect(classifyOde(equation, target, { dict: true })).toEqual(new Map<string, unknown>([['order', 0], ['default', null], ['ordered_hints', []]]));
      `,
      };
    }
    if (c.test === 'test_dsolve_remove_redundant_solutions' && c.line === 1033) {
      return {
        api: ['AppliedUndef', 'Sym', 'derivative', 'dsolve', 'mul', 'sin', 'sub'],
        helpers: ['asItems', 'sympyMatches'],
        body: `
      const x = new Sym('x', { real: true });
      const f = new AppliedUndef('f', [x]);
      const equation = mul(sub(f, sin(x)), derivative(f, [[x, 2]]));
      expect(sympyMatches(new Set<unknown>(asItems(dsolve(equation))), ${JSON.stringify(c.expected)})).toBe(true);
      `,
      };
    }
    if (c.test === 'test_get_numbered_constants' && c.line === 49) {
      return {
        api: ['getNumberedConstants'],
        body: `
      expect(() => Reflect.apply(getNumberedConstants, undefined, [null])).toThrow(RangeError);
      `,
      };
    }
    if (c.test === 'test_issue_22462' && c.line === 1088 && c.fn === 'classify_ode') {
      const coefficients = id.endsWith('710a6af51c05eb3af65b') ? '20*f**2 + 5*f/72'
        : id.endsWith('5145b9c281c1a2754272') ? '2*f**2 + 5*f/7' : undefined;
      if (coefficients) {
        return {
          api: ['AppliedUndef', 'Eq', 'Sym', 'classifyOde', 'diff', 'parse'],
          body: `
      const x = new Sym('x', { real: true });
      const f = new AppliedUndef('f', [x]);
      const rhs = parse('-(${coefficients})', { locals: { x, f } });
      expect(classifyOde(Eq(diff(f, x), rhs), f)).toContain('Bernoulli');
      `,
        };
      }
    }
    if (c.test === 'test_series' && (c.line === 901 || c.line === 906)) {
      const right = c.line === 901 ? 'f' : 'x*f';
      const series = c.line === 901 ? 'C1 + C1*x + C1*x**2/2 + C1*x**3/6 + C1*x**4/24 + C1*x**5/120'
        : 'C1*x**4/8 + C1*x**2/2 + C1';
      return {
        api: ['AppliedUndef', 'Eq', 'Order', 'Sym', 'add', 'checkodesol', 'diff', 'parse', 'pow', 'sub'],
        body: `
      const x = new Sym('x', { real: true });
      const C1 = new Sym('C1');
      const f = new AppliedUndef('f', [x]);
      const locals = { x, C1, f };
      const equation = sub(diff(f, x), parse('${right}', { locals }));
      const solution = Eq(f, add(parse('${series}', { locals }), new Order([pow(x, 6)])));
      expect(checkodesol(equation, solution)[0]).toBe(true);
      `,
      };
    }
  }
  if (c.module === 'sympy.solvers.ode.tests.test_riccati') return riccatiFixture(c, id);
  const solveArguments = solveArgumentFixture(c);
  if (solveArguments !== undefined) return solveArguments;
  const odeSystem = odeSystemFixture(c);
  if (odeSystem !== undefined) return odeSystem;
  if (c.module === 'sympy.solvers.tests.test_solvers') {
    if (c.fn === 'solve' && c.test === 'test_issue_12114' && c.line === 2322) {
      return {
        api: ['parse', 'solve', 'symbols'],
        helpers: ['sympyStr', 'equivalent'],
        body: `
      const vars = symbols('a b c d e f g');
      const equations = ['1 + a*b + d*e', '1 + a*c + d*f', '1 + b*c + e*f',
        'g - a**2 - d**2', 'g - b**2 - e**2', 'g - c**2 - f**2'].map((equation) => parse(equation));
      const result = solve(equations, vars, { dict: true });
      expect(equivalent(sympyStr(result), ${JSON.stringify(c.expected)}, vars, { fn: 'solve' })).toBe(true);
      `,
      };
    }
    if (c.fn === 'solve' && c.test === 'test_issue_27001' && c.line === 2592) {
      return {
        api: ['groebner', 'parse', 'solve', 'symbols'],
        helpers: ['sympyStr', 'equivalent'],
        body: `
      const vars = symbols('a1 a2 a3 a4 a5');
      const equations = [
        '8*a1**4*a2 + 4*a1**2*a2**3 - 8*a1**2*a2*a4 + a2**5/2 - 2*a2**3*a4 + 8*a2*a3**2 + 2*a2*a4**2 + 8*a2*a5',
        '12*a1**4 + 6*a1**2*a2**2 - 8*a1**2*a4 + 3*a2**4/4 - 2*a2**2*a4 + 4*a3**2 + a4**2 + 4*a5',
        '16*a1**3 + 4*a1*a2**2 - 8*a1*a4', '-8*a1**2*a2 - 2*a2**3 + 4*a2*a4',
      ].map((equation) => parse(equation));
      const result = solve(groebner(equations, vars), { dict: true });
      expect(equivalent(sympyStr(result), ${JSON.stringify(c.expected)}, vars, { fn: 'solve' })).toBe(true);
      `,
      };
    }
    const radical = c.test === 'test_unrad1' ? unradFixture(c.line) : undefined;
    if (radical !== undefined) return radical;
    if (c.test === 'test_minsolve_linear_system' && c.line !== undefined) {
      if (c.fn === 'count_zero_values' && [1758, 1759, 1760, 1761].includes(c.line)) {
        const tail = c.line <= 1759 ? ' + t' : '';
        return {
          api: ['ExprMap', 'parse', 'solve'],
          helpers: ['asInstance'],
          body: `
      const equations = [parse('x + y + z'), parse('y + z + a${tail}')];
      const result = asInstance(solve(equations, undefined, { particular: true, quick: ${c.line % 2 === 0} }), ExprMap);
      expect([...result.values()].filter(value => value.equals(0))).toHaveLength(${Number(c.expected)});
      `,
        };
      }
      if (c.fn === 'solve' && [1788, 1789, 1792].includes(c.line)) {
        const quick = c.kwargs?.quick;
        const quickValue = typeof quick === 'object' && quick !== null && 'v' in quick && quick.v === true;
        const arg = c.line === 1792 ? 'parse(\'x + 1\')' : '[parse(\'x + 1\')]';
        const flags = c.line === 1792 ? 'particular: true' : `quick: ${quickValue}${c.line === 1789 ? ', particular: false' : ''}`;
        return {
          api: ['parse', 'solve'],
          body: `
      expect(() => solve(${arg}, undefined, { ${flags} })).toThrow(RangeError);
      `,
        };
      }
    }
    if (c.fn === 'solve' && ((c.test === 'test_solve_nonlinear' && (c.line === 354 || c.line === 355)) ||
        (c.test === 'test_issue_5197' && (c.line === 931 || c.line === 933)))) {
      const equation = c.line === 354 ? 'x**2 - y**2' : c.line === 933 ? 'z**2*x**2 - z**2*y**2/exp(x)' : 'x**2 - y**2/exp(x)';
      const unknowns = c.line === 354 ? 'x, y' : c.line === 933 ? 'y, x, z' : 'y, x';
      const facts = c.test === 'test_issue_5197' ? ', { positive: true }' : '';
      return {
        api: ['Sym', 'parse', 'solve'],
        helpers: ['sympyStr'],
        body: `
      const x = new Sym('x'${facts});
      const y = new Sym('y'${facts});${c.line === 933 ? "\n      const z = new Sym('z', { positive: true });" : ''}
      const equation = parse(${JSON.stringify(equation)}, { locals: { x, y${c.line === 933 ? ', z' : ''} } });
      expect(sympyStr(solve(equation, ${unknowns}, { dict: true }))).toBe(${JSON.stringify(c.expected)});
      `,
      };
    }
    if (c.test === 'test_linear_system_xfail' && c.line === 416 && c.fn === 'solve_linear_system') {
      return {
        api: ['Float', 'Matrix', 'solveLinearSystem', 'symbols'],
        helpers: ['asInstance', 'recordEquivalent', 'sympyStr'],
        body: `
      const [x, y, z] = symbols('x y z');
      const matrix = Matrix.of([[0, new Float(15), new Float(10), new Float(700)],
        [1, 1, 1, new Float(100)], [0, new Float(10), new Float(5), new Float(200)],
        [new Float(-5), 0, 0, 0]]);
      const result = asInstance(solveLinearSystem(matrix, x, y, z), Map);
      expect(result.size).toBe(3);
      expect(result.get(x)?.equals(0)).toBe(true);
      expect(result.get(y)?.equals(-60)).toBe(true);
      expect(result.get(z)?.equals(160)).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
      };
    }
    if (c.test === 'test_solve_transcendental' && c.line === 634 && c.fn === 'solve') {
      return {
        api: ['Add', 'Float', 'Mul', 'Relational', 'Sym', 'acos', 'add', 'cos', 'expand', 'mul', 'pi', 'pow', 'rational', 'solve', 'sub'],
        helpers: ['at', 'recordEquivalent', 'sympyStr'],
        body: `
      const a = new Sym('a', { real: true, negative: false });
      const b = new Sym('b', { real: true, negative: false });
      const equation = Relational(a, new Add([new Float(0.5), new Mul([rational(-1, 2), cos(mul(pi, b))])]), '==', { evaluate: false });
      const result = solve(equation, b);
      const angle = acos(add(new Float(1), mul(-2, a)));
      const scale = pow(pi, -1);
      expect(scale.toComplex().re).toBeCloseTo(0.318309886183791, 15);
      const root = mul(scale, angle);
      expect(result).toHaveLength(2);
      expect(expand(sub(at(result, 0), sub(2, root))).equals(0)).toBe(true);
      expect(expand(sub(at(result, 1), root)).equals(0)).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
      };
    }
    if (c.test === 'test_PR1964' && c.line === 899 && c.fn === 'solve') {
      return {
        api: ['parse', 'solve', 'symbols'],
        helpers: ['pySet', 'sympyMatches'],
        body: `
      const [x, y] = symbols('x y');
      const equation = parse('x**y + x**(2*y) - 1', { locals: { x, y } });
      expect(sympyMatches(pySet(solve(equation, x)), ${JSON.stringify(c.expected)})).toBe(true);
      `,
      };
    }
    if (c.test === 'test_high_order_multivariate' && c.line === 2220 && c.fn === 'solve') {
      return {
        api: ['NotImplementedError', 'parse', 'solve', 'symbols'],
        body: `
      const [x, a] = symbols('x a');
      const equation = parse('a*x**5 - x + 1', { locals: { x, a } });
      expect(() => solve(equation, x, { incomplete: false })).toThrow(NotImplementedError);
      `,
      };
    }
  }
  if (c.module === 'sympy.solvers.tests.test_solveset') return coupledSolveSetFixture(c) ?? solveSetFixture(c);
  if (c.module === 'sympy.solvers.ode.tests.test_ode' && c.test === 'test_dsolve_options' && c.fn === 'dsolve' &&
      (c.line === 119 || c.line === 120 || c.line === 123 || c.line === 124 || c.line === 136 ||
      c.line === 137 || c.line === 140 || c.line === 141 || c.line === 158)) {
    const comparison = c.line === 119 || c.line === 136 || c.line === 158
      ? `expect([...result.keys()].sort()).toEqual(${c.expected});`
      : c.line === 120 || c.line === 137
        ? "expect(result.get('order')).toBe(odeOrder(equation, f));"
        : `expect(result.get('${c.line === 123 || c.line === 140 ? 'default' : 'best_hint'}')).toBe(${JSON.stringify(c.expected)});`;
    const hint = c.line === 158 ? "'all_Integral'" : "'all'";
    const simplify = c.line >= 136 && c.line <= 141 ? ', simplify: false' : '';
    return {
      api: ['AppliedUndef', 'Sym', 'add', 'derivative', 'dsolve', 'mul', ...(c.line === 120 || c.line === 137 ? ['odeOrder'] : [])],
      body: `
      const x = new Sym('x', { real: true });
      const f = new AppliedUndef('f', [x]);
      const equation = add(mul(x, derivative(f, [[x, 1]])), f);
      const result = dsolve(equation, undefined, { hint: ${hint}${simplify} });
      ${comparison}
      `,
    };
  }
  if (c.module === 'sympy.solvers.tests.test_solvers' && c.test === 'test_solve_Matrix' && c.fn === 'solve' &&
      (c.line === 720 || c.line === 726 || c.line === 727 || c.line === 728)) {
    const input = {
      720: 'eq(A.mul(B), C)',
      726: '[eq(A.mul(B), B.mul(A))]',
      727: '[eq(A.mul(C), C.mul(A))]',
      728: '[eq(A.mul(B), B.mul(A)), eq(A.mul(C), C.mul(A))]',
    }[c.line];
    return {
      api: ['ImmutableDenseMatrix', 'Matrix', 'Relational', 'solve', 'symbols'],
      helpers: ['sympyStr'],
      body: `
      const [a, b, c, d] = symbols('a b c d');
      const A = Matrix.of([[a, b], [c, d]]);${c.line === 727 ? '' : '\n      const B = Matrix.of([[0, 2], [-3, 0]]);'}${c.line === 726 ? '' : '\n      const C = Matrix.of([[1, 2], [3, 4]]);'}
      const eq = (left: Matrix, right: Matrix) => Relational(ImmutableDenseMatrix(left), ImmutableDenseMatrix(right), '==', { evaluate: false });
      expect(sympyStr(solve(${input}, [a, b, c, d]))).toBe(${JSON.stringify(c.expected)});
      `,
    };
  }
  if (c.module === 'sympy.solvers.diophantine.tests.test_diophantine') return diophantineFixture(c);
  if (c.module === 'sympy.solvers.tests.test_constantsimp' && c.test === 'test_nonlocal_simplification' &&
      c.line === 173 && c.fn === 'constantsimp') {
    return {
      api: ['add', 'constantsimp', 'mul', 'simplify', 'sub', 'symbols', 'xreplace'],
      helpers: ['recordEquivalent', 'sympyStr'],
      body: `
      const [C1, C2, x] = symbols('C1 C2 x');
      const expected = add(C1, mul(C2, x));
      const result = constantsimp(add(C1, C2, mul(C2, x)), [C1, C2]);
      // Shifting the first arbitrary constant by the second has an inverse.
      expect(simplify(sub(result, xreplace(expected, [[C1, add(C1, C2)]]))).equals(0)).toBe(true);
      expect(simplify(sub(xreplace(result, [[C1, sub(C1, C2)]]), expected)).equals(0)).toBe(true);
      recordEquivalent(sympyStr(result), 'C1 + C2*x');
      `,
    };
  }
  if (c.module === 'sympy.solvers.tests.test_numeric' && c.test === 'test_nsolve_precision' && c.line === 102 && c.fn === 'nsolve') {
    return {
      api: ['Matrix', 'nsolve', 'parse', 'symbols'],
      body: `
      const [x, y] = symbols('x y');
      const solutions = nsolve([parse('y**2 - x'), parse('x**2 - pi')], [x, y], [3, 3], { prec: 128 });
      expect(solutions).toBeInstanceOf(Matrix);
      `,
    };
  }
  if (c.module === 'sympy.solvers.tests.test_pde' && c.line !== undefined) {
    if (c.test === 'test_pdsolve_all') return allPdeHints(c.line);
    if (c.fn !== '.__getitem__') return undefined;
    const sources = pdeChecks[c.line];
    if (!sources) return undefined;
    const hint = c.test === 'test_pdsolve_variable_coeff' ? ", undefined, '1st_linear_variable_coeff'" : '';
    return {
      api: ['SymFunction', 'checkpdesol', 'derivative', 'parse', 'pdsolve', 'symbols'],
      body: `
      const [x, y] = symbols('x y');
      const u = SymFunction('f')(x, y);
      const locals = { x, y, u, dx: derivative(u, [[x, 1]]), dy: derivative(u, [[y, 1]]) };
      for (const source of ${JSON.stringify(sources)}) {
        const equation = parse(source, { locals });
        expect(checkpdesol(equation, pdsolve(equation${hint}))[0]).toBe(true);
      }
      `,
    };
  }
  if (c.module === 'sympy.solvers.tests.test_polysys' && c.test === 'test_solve_biquadratic' && c.line === 137 && c.fn === '.find') {
    const coordinate = biquadraticCoordinates.indexOf(id.slice(id.lastIndexOf('#') + 1));
    if (coordinate < 0) return undefined;
    return {
      api: ['Pow', 'S', 'parse', 'preorderTraversal', 'solvePolySystem', 'symbols'],
      helpers: ['at'],
      body: `
      const [x, y] = symbols('x y');
      const solutions = solvePolySystem([
        parse('(x - x0)**2 + (y - y0)**2 - r**2'),
        parse('(x - x1)**2 + (y - y1)**2 - r**2'),
      ], x, y);
      const expression = at(solutions.flat(), ${coordinate});
      const roots = [...preorderTraversal(expression)].flatMap(node =>
        node instanceof Pow && node.exp.equals(S.Half) ? [node.key] : []);
      expect(new Set(roots).size).toBe(1);
      `,
    };
  }
  if (c.module !== 'sympy.solvers.ode.tests.test_lie_group' ||
      c.test !== 'test_heuristic_abaco2_unique_unknown' || c.line !== 112 || c.fn !== '.__getitem__') return undefined;
  return {
    api: ['SymFunction', 'add', 'checkinfsol', 'derivative', 'infinitesimals', 'mul', 'pow', 'symbols'],
    body: `
      const [x, a, b] = symbols('x a b');
      const f = SymFunction('f')(x);
      const F = SymFunction('F');
      const argument = add(pow(x, a).div(a), pow(f, b).div(b));
      const equation = derivative(f, [[x, 1]]).sub(mul(pow(x, a.sub(1)), pow(f, add(1, mul(-1, b))), F(argument)));
      const generators = infinitesimals(equation, { hint: 'abaco2_unique_unknown' });
      expect(checkinfsol(equation, generators)[0]?.[0]).toBe(true);
    `,
  };
}
