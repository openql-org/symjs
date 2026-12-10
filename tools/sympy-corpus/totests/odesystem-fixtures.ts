// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly helpers: readonly string[];
  readonly body: string;
}

interface OdeCase {
  readonly module: string;
  readonly test?: string;
  readonly line?: number;
  readonly fn: string;
  readonly expected: string;
}

function subscheckFixture(c: OdeCase): Fixture | undefined {
  if (c.test !== 'test_checkodesol' || c.fn !== 'checkodesol') return undefined;
  if (c.line === 43) {
    return {
      api: ['Expr', 'Sym', 'checkodesol', 'diff', 'expand', 'mul', 'parse', 'pow', 'sub'],
      helpers: ['asInstance', 'asItems', 'at', 'recordCorrectedReference', 'sympyStr'],
      body: `
      const x = new Sym('x', { real: true });
      const read = (s: string) => parse(s, { symbols: { x } });
      const ode = diff(read('x + f(x)**5 + 9*f(x)'), x, 3);
      const result = checkodesol(ode, read('Eq(f(x), x*log(x))'));
      const pair = asItems(result);
      expect(pair).toHaveLength(2);
      expect(at(pair, 0)).toBe(false);
      const residual = asInstance(at(pair, 1), Expr);
      const numerator = read('60*x**4*((log(x) + 1)**2 + log(x))*(log(x) + 1)*log(x)**2 - 5*x**4*log(x)**4 - 9');
      // x is nonzero wherever log(x) is defined, so the numerator gives the same zero test.
      expect(expand(sub(mul(pow(x, 2), residual), numerator)).equals(0)).toBe(true);
      recordCorrectedReference(sympyStr(result, 't'), ${JSON.stringify(c.expected)},
        'The direct residual is the extracted numerator divided by x**2. The residual values differ, though their zero tests agree on the domain of log(x).');
      `,
    };
  }
  if (c.line !== 50 && c.line !== 53) return undefined;
  const set = c.line === 53;
  return {
    api: ['Sym', 'checkodesol', 'parse', ...(set ? ['FiniteSet'] : [])],
    helpers: ['recordCorrectedReference', 'sympyMatches', 'sympyStr'],
    body: `
      const x = new Sym('x', { real: true });
      const read = (s: string) => parse(s, { symbols: { x } });
      const ode = read('Derivative(f(x), (x, 2))');
      const candidates = ['Eq(f(x), C1 + C2*x)', 'Eq(f(x), C2 + C1*x)', 'Eq(f(x), C1*x + C2*x**2)'].map(read);
      const result = checkodesol(ode, ${set ? 'FiniteSet.of(...candidates)' : 'candidates'});
      expect(sympyMatches(result, '${set ? '{(True, 0), (False, 2*C2)}' : '[(True, 0), (True, 0), (False, 2*C2)]'}', '${set ? '' : 'lttt'}')).toBe(true);
      recordCorrectedReference(sympyStr(result${set ? '' : ", 'lttt'"}), ${JSON.stringify(c.expected)},
        'The second derivatives of the two affine candidates are zero, and that of C1*x + C2*x**2 is 2*C2.');
      `,
  };
}

function forcedRankOneFixture(c: OdeCase, count: number, coefficient: string, simplify: boolean): Fixture {
  const names = 'fghk'.slice(0, count).split('');
  const forcing = `${coefficient}*(${names.map((name) => `${name}(x)`).join(' + ')}) + sin(x)`;
  const equations = names.map((name) => `Derivative(${name}(x), x) - (${forcing})`);
  const reference = c.expected.slice(1, -1).split(/(?<=\)), (?=Eq\()/);
  return {
    api: ['E', 'Pow', 'Rel', 'checksysodesol', 'dsolve', 'exp', 'expand', 'mapBottomUp', 'parse', 'powsimp', 'sub',
      ...(simplify ? ['Matrix', 'add', 'diff', 'symbols', 'xreplace'] : [])],
    helpers: ['asInstance', 'asItems', 'at', 'recordEquivalent', 'sympyStr'],
    body: `
      const equations = ${JSON.stringify(equations)}.map((s) => parse(s));
      const reference = ${JSON.stringify(reference)}.map((s) => asInstance(parse(s), Rel));
      const result = asItems(dsolve(equations, undefined, ${simplify ? '{}' : '{ simplify: false, doit: false }'})).map((e) => asInstance(e, Rel));
      expect(result).toHaveLength(reference.length);${simplify ? `
      const constants = symbols('${names.map((_, i) => `C${i + 1}`).join(' ')}');
      const mean = add(...constants).div(constants.length);
      // SymPy uses the mean as the common exponential mode and deviations for the constant modes.
      const images = [...constants.slice(0, -1).map((c) => sub(c, mean)), mean];
      expect(Matrix.fromFunction(constants.length, constants.length,
        (i, j) => diff(at(images, i), at(constants, j))).det().equals(0)).toBe(false);
      const replacements = constants.map((c, i) => [c, at(images, i)] as const);` : ''}
      const normalize = (e: Rel['rhs']) => mapBottomUp(powsimp(e, { deep: true, combine: 'exp' }),
        (node) => node instanceof Pow && node.base.equals(E) ? exp(expand(node.exp)) : node);
      for (const [i, expected] of reference.entries()) {
        const actual = at(result, i);
        expect(actual.lhs.equals(expected.lhs)).toBe(true);
        const rhs = ${simplify ? 'xreplace(actual.rhs, replacements)' : 'actual.rhs'};
        expect(expand(sub(normalize(rhs), normalize(expected.rhs))).equals(0)).toBe(true);
      }
      expect(checksysodesol(equations, result)[0]).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
  };
}

function constantForcingFixture(c: OdeCase, branches: boolean): Fixture {
  return {
    api: ['Rel', 'checksysodesol', 'dsolve', 'parse'],
    helpers: ['asInstance', 'asItems', 'recordCorrectedReference', 'sympyStr'],
    body: `
      const equations = ${branches
        ? "['Derivative(f(t), t)**2 - 2*Derivative(f(t), t) - 3', 'Derivative(g(t), t) - y*f(t)']"
        : "['Derivative(f(t), t)', 'Derivative(g(t), t) - c*f(t) - k2']"}.map((s) => parse(s));
      const result = dsolve(equations);
      const families = ${branches ? 'asItems(result).map(asItems)' : '[asItems(result)]'};
      for (const family of families) {
        expect(checksysodesol(equations, family.map((e) => asInstance(e, Rel)))[0]).toBe(true);
      }
      const printed = sympyStr(result);
      expect(printed).toBe('${branches
        ? '[[Eq(f(t), C1 - t), Eq(g(t), C1*t*y + C2 - t**2*y/2)], [Eq(f(t), C1 + 3*t), Eq(g(t), C1*t*y + C2 + 3*t**2*y/2)]]'
        : '[Eq(f(t), C1), Eq(g(t), C2 + t*(C1*c + k2))]'}');
      recordCorrectedReference(printed, ${JSON.stringify(c.expected)},
        ${JSON.stringify(branches
          ? "The two roots of (f' - 3)*(f' + 1) give both branches. Integration leaves g(0) arbitrary even when y = 0."
          : "Integrating g' = c*f + k2 leaves g(0) arbitrary even when c = 0.")});
      `,
  };
}

interface ConstantSystemCase {
  readonly equations: readonly [string, string];
  readonly assumptions?: string;
  readonly images?: readonly [string, string];
}

const constantSystems: Readonly<Record<number, ConstantSystemCase>> = {
  579: { equations: ['Eq(Derivative(x(t), t), -a*y(t))', 'Eq(Derivative(y(t), t), a*x(t))'] },
  621: { equations: ['Eq(Derivative(x(t), t), a*y(t))', 'Eq(Derivative(y(t), t), a*x(t))'] },
  628: {
    equations: ['Eq(Derivative(x(t), t), a*y(t))', 'Eq(Derivative(y(t), t), b*x(t))'],
    images: ['-C1/sqrt(a*b)', 'C2/sqrt(a*b)'],
  },
  636: {
    equations: ['Eq(Derivative(x(t), t), a*x(t) + b*y(t))', 'Eq(Derivative(y(t), t), c*x(t))'],
    images: ['-2*C2/(a + sqrt(a**2 + 4*b*c))', '-2*C1/(a - sqrt(a**2 + 4*b*c))'],
  },
  646: {
    equations: ['Eq(Derivative(x(t), t), a*y(t) + x(t))', 'Eq(Derivative(y(t), t), a*x(t) - y(t))'],
    images: ['-C2/(sqrt(a**2 + 1) + 1)', 'C1/(sqrt(a**2 + 1) - 1)'],
  },
  836: {
    equations: ['Eq(Derivative(f(t), t), 2*f(t) + g(t))', 'Eq(Derivative(g(t), t), a*f(t))'],
    images: ['-C2/(sqrt(a + 1) + 1)', 'C1/(sqrt(a + 1) - 1)'],
  },
  937: {
    equations: ['Derivative(x(t), t) - a*y(t)', 'Derivative(y(t), t) + a*x(t)'],
    assumptions: "{ a: new Sym('a', { real: true }) }",
  },
  1147: {
    equations: ['Eq(Derivative(y(t), t), x(t))', 'Eq(Derivative(x(t), t), n*(y(t) + 1))'],
    assumptions: "{ n: new Sym('n', { positive: true }) }",
    images: ['-C2/sqrt(n)', 'C1/sqrt(n)'],
  },
};

function solutionEquations(expected: string): string[] {
  return expected.replace(/^[\[{]+|[\]}]+$/g, '').split(/(?<=\)), (?=Eq\()/);
}

function constantSystemFixture(c: OdeCase, { equations, assumptions, images }: ConstantSystemCase): Fixture {
  return {
    api: ['dsolve', 'parse', ...(assumptions ? ['Sym'] : []),
      ...(images ? ['E', 'Matrix', 'Pow', 'Rel', 'cancel', 'diff', 'exp', 'expand', 'mapBottomUp', 'sub', 'symbols', 'xreplace'] : [])],
    helpers: ['sympyStr', ...(images ? ['asInstance', 'asItems', 'at', 'recordEquivalent'] : [])],
    body: `
      const read = (s: string) => parse(s${assumptions ? `, { symbols: ${assumptions} }` : ''});
      const equations = ${JSON.stringify(equations)}.map(read);
      const result = dsolve(equations);${images ? `
      const reference = ${JSON.stringify(solutionEquations(c.expected))}.map((s) => asInstance(read(s), Rel));
      const family = asItems(result).map((e) => asInstance(e, Rel));
      expect(family).toHaveLength(reference.length);
      const constants = symbols('C1 C2');
      const images = ${JSON.stringify(images)}.map(read);
      // An invertible change of mode coefficients wherever the reference's denominators are nonzero.
      const jacobian = Matrix.fromFunction(2, 2, (i, j) => diff(at(images, i), at(constants, j)));
      expect(cancel(jacobian.det()).equals(0)).toBe(false);
      const replacements = constants.map((c, i) => [c, at(images, i)] as const);
      const normalize = (e: Rel['rhs']) => mapBottomUp(e,
        (node) => node instanceof Pow && node.base.equals(E) ? exp(expand(node.exp)) : node);
      for (const [i, expected] of reference.entries()) {
        const actual = at(family, i);
        expect(actual.lhs.equals(expected.lhs)).toBe(true);
        expect(cancel(expand(sub(normalize(xreplace(actual.rhs, replacements)), normalize(expected.rhs)))).equals(0)).toBe(true);
      }
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});` : `
      expect(sympyStr(result)).toBe(${JSON.stringify(c.expected)});`}
      `,
  };
}

function clairautFixture(c: OdeCase): Fixture {
  return {
    api: ['Rel', 'dsolve', 'parse'],
    helpers: ['asInstance', 'asItems', 'sympyMatches'],
    body: `
      const equations = [
        "Eq(x(t), t*Derivative(x(t), t) + Derivative(x(t), t)*Derivative(y(t), t))",
        "Eq(y(t), t*Derivative(y(t), t) + Derivative(y(t), t)**2)",
      ].map((s) => parse(s));
      const result = asItems(dsolve(equations)).map((e) => asInstance(e, Rel));
      expect(sympyMatches(new Set(result), ${JSON.stringify(c.expected)})).toBe(true);
      `,
  };
}

function forcedRotationFixture(c: OdeCase): Fixture {
  return {
    api: ['Rel', 'Sym', 'checksysodesol', 'dsolveSystem', 'expand', 'parse', 'sub'],
    helpers: ['asInstance', 'at', 'recordEquivalent', 'sympyStr'],
    body: `
      const r = new Sym('r', { real: true });
      const read = (s: string) => parse(s, { symbols: { r } });
      const equations = ['Eq(Derivative(f(r), r), r*g(r) + r + f(r))',
        'Eq(Derivative(g(r), r), -r*f(r) + g(r) + log(r))'].map(read);
      const result = dsolveSystem(equations, undefined, undefined, undefined, { simplify: false, doit: false });
      const reference = ${JSON.stringify(solutionEquations(c.expected))}.map((s) => asInstance(read(s), Rel));
      expect(result).toHaveLength(1);
      const family = at(result, 0).map((e) => asInstance(e, Rel));
      expect(family).toHaveLength(reference.length);
      for (const [i, expected] of reference.entries()) {
        const actual = at(family, i);
        expect(actual.lhs.equals(expected.lhs)).toBe(true);
        expect(expand(sub(actual.rhs, expected.rhs)).equals(0)).toBe(true);
      }
      expect(checksysodesol(equations, family)[0]).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
  };
}

const reducedSystems: Readonly<Record<number, readonly [string, string, string, readonly string[]]>> = {
  1690: ['x', '2*x*Derivative(g(x), x) - 2*g(x)', '-2*x*Derivative(f(x), x) + 2*f(x)', ['C4', 'C3', 'C2', 'C1']],
  1701: ['t', '9*t*Derivative(g(t), t) - 9*g(t)', '7*t*Derivative(f(t), t) - 7*f(t)', ['C4', 'C3', 'C2', 'C1']],
  1736: ['x', '2*(x*Derivative(g(x), x) - g(x))/x', '-2*(x*Derivative(f(x), x) - f(x))/x', ['C4', 'C3', '-C2', 'C1']],
  1754: ['t', 't*sin(t)*Derivative(g(t), t) - g(t)*sin(t)', 't*sin(t)*Derivative(f(t), t) - f(t)*sin(t)', ['C4', 'C2', 'C3', 'C1']],
};

function reducedSystemFixture(c: OdeCase, [variable, rhsF, rhsG, images]: NonNullable<typeof reducedSystems[number]>): Fixture {
  const quadrature = c.fn === 'dsolve_system';
  const [f, g] = ['f', 'g'].map((name) => `${name}(${variable})`);
  const equations = [`Eq(Derivative(${f}, (${variable}, 2)), ${rhsF})`, `Eq(Derivative(${g}, (${variable}, 2)), ${rhsG})`];
  return {
    api: ['Matrix', 'Rel', 'cancel', 'checksysodesol', 'diff', 'expand', 'parse', 'sub', 'symbols', 'xreplace',
      ...(quadrature ? ['E', 'Integral', 'Pow', 'dsolveSystem', 'exp', 'mapBottomUp', 'powsimp'] : ['dsolve'])],
    helpers: ['asInstance', 'asItems', 'at', 'recordEquivalent', 'sympyStr'],
    body: `
      const read = (s: string) => parse(s);
      const equations = ${JSON.stringify(equations)}.map(read);
      const result = ${quadrature ? 'dsolveSystem(equations, undefined, undefined, undefined, { simplify: false, doit: false })' : 'dsolve(equations)'};
      ${quadrature ? 'expect(result).toHaveLength(1);\n      const family = at(result, 0)' : 'const family = asItems(result)'}.map((e) => asInstance(e, Rel));
      ${quadrature ? `// The parser accepts indefinite integrals. Attach the recorded upper limits explicitly.
      const readReference = (s: string) => mapBottomUp(read(s.replaceAll('(${variable}_, log(${variable}))', '${variable}_')),
        (node) => node instanceof Integral ? new Integral([node.integrand, at(node.args, 1), read('log(${variable})')]) : node);` : 'const readReference = read;'}
      const reference = ${JSON.stringify(solutionEquations(c.expected))}.map((s) => asInstance(readReference(s), Rel));
      expect(family).toHaveLength(reference.length);
      const constants = symbols('C1 C2 C3 C4');
      const images = ${JSON.stringify(images)}.map(read);
      expect(Matrix.fromFunction(4, 4, (i, j) => diff(at(images, i), at(constants, j))).det().equals(0)).toBe(false);
      const replacements = constants.map((c, i) => [c, at(images, i)] as const);${quadrature ? `
      const [t] = symbols('${variable}');
      const normalize = (e: Rel['rhs']) => mapBottomUp(powsimp(e, { deep: true, combine: 'exp' }),
        (node) => node instanceof Pow && node.base.equals(E) ? exp(expand(node.exp)) : node);` : ''}
      for (const expected of reference) {
        const actual = asInstance(family.find((eq) => eq.lhs.equals(expected.lhs)), Rel);
        const rhs = xreplace(actual.rhs, replacements);${quadrature ? `
        // The chain rule for u = log(t) converts the reference quadrature to the direct one.
        // The arbitrary additive constants of both antiderivatives appear as multiples of t.
        const removeIntegrals = (e: Rel['rhs']) => mapBottomUp(e, (node) => node instanceof Integral ? read('0') : node);
        expect(expand(sub(removeIntegrals(rhs), removeIntegrals(expected.rhs))).equals(0)).toBe(true);
        const velocity = (e: Rel['rhs']) => normalize(expand(diff(expand(e.div(t)), t)));
        expect(cancel(expand(sub(velocity(rhs), velocity(expected.rhs)))).equals(0)).toBe(true);` : `
        expect(cancel(expand(sub(rhs, expected.rhs))).equals(0)).toBe(true);`}
      }
      expect(checksysodesol(equations, family)[0]).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
  };
}

function reciprocalTimeFixture(c: OdeCase): Fixture {
  return {
    api: ['Matrix', 'Rel', 'Sym', 'checksysodesol', 'diff', 'dsolve', 'expand', 'parse', 'simplify', 'sub', 'symbols', 'xreplace'],
    helpers: ['asInstance', 'asItems', 'at', 'recordEquivalent', 'sympyStr'],
    body: `
      const equations = ['Eq(Derivative(f(t), (t, 2)), f(t)/t**4)', 'Eq(Derivative(g(t), (t, 2)), d*g(t)/t**4)'].map((s) => parse(s));
      const result = dsolve(equations);
      const family = asItems(result).map((e) => asInstance(e, Rel));
      const reference = ${JSON.stringify(solutionEquations(c.expected))}.map((s) => asInstance(parse(s), Rel));
      expect(family).toHaveLength(reference.length);
      const constants = symbols('C1 C2 C3 C4');
      const [t] = symbols('t');
      const u = new Sym('u', { positive: true });
      // On either side of t = 0, sqrt(t**2)/t is a constant sign.
      for (const sign of [1, -1]) {
        const images = ['C1', '-C2', 'C3/sqrt(d)', '-C4/sqrt(d)'].map((s) => parse(s).mul(sign));
        expect(Matrix.fromFunction(4, 4, (i, j) => diff(at(images, i), at(constants, j))).det().equals(0)).toBe(false);
        const replacements = constants.map((c, i) => [c, at(images, i)] as const);
        for (const [i, expected] of reference.entries()) {
          const actual = at(family, i);
          expect(actual.lhs.equals(expected.lhs)).toBe(true);
          const delta = sub(xreplace(actual.rhs, replacements), expected.rhs);
          expect(simplify(expand(xreplace(delta, [[t, u.mul(sign)]]))).equals(0)).toBe(true);
        }
      }
      expect(checksysodesol(equations, family)[0]).toBe(true);
      recordEquivalent(sympyStr(result), ${JSON.stringify(c.expected)});
      `,
  };
}

function nonlinearCorrectionFixture(c: OdeCase, autonomous: boolean): Fixture {
  const equations = autonomous
    ? ['Eq(Derivative(x(t), t), x(t)*y(t))', 'Eq(Derivative(y(t), t), x(t)**3)']
    : ['Eq(Derivative(x(t), t), x(t)*y(t)*sin(t)**2)', 'Eq(Derivative(y(t), t), y(t)**2*sin(t)**2)'];
  return {
    api: ['Rel', 'checksysodesol', 'diff', 'dsolve', 'parse', 'sub', 'symbols', 'xreplace'],
    helpers: ['asInstance', 'asItems', 'at', 'recordCorrectedReference', 'sympyStr'],
    body: `
      const read = (s: string) => parse(s);
      const equations = ${JSON.stringify(equations)}.map(read);
      const result = dsolve(equations);
      const families = ${autonomous ? 'asItems(result).map(asItems)' : '[asItems(result)]'};
      expect(families).toHaveLength(${autonomous ? 2 : 1});
      for (const family of families) {
        expect(family).toHaveLength(2);
        expect(checksysodesol(equations, family.map((e) => asInstance(e, Rel)))[0]).toBe(true);
      }
      const reference = ${JSON.stringify(solutionEquations(c.expected))}.map((s) => asInstance(read(s), Rel));
      const [t, C1, C2] = symbols('t C1 C2');
      const x = at(reference, 0).rhs, y = at(reference, 1).rhs;
      const relativeRate = sub(diff(x, t).div(x), ${autonomous ? 'y' : "y.mul(read('sin(t)**2'))"});
      const witness = xreplace(relativeRate, [[t, read('${autonomous ? 'log(2)' : 'pi/2'}')], [C1, read('${autonomous ? '4' : '0'}')], [C2, read('${autonomous ? '0' : '1'}')]]);
      expect(witness.toComplex().re).toBeCloseTo(${autonomous ? '-20/9' : '2/(1 + Math.PI/2)/(Math.PI/2)'}, 10);
      const printed = sympyStr(result);
      expect(printed).toBe(${JSON.stringify(autonomous
        ? '[[Eq(x(t), 2**(2/3)*3**(1/3)*(C1/sinh(3*sqrt(C1)*(C2 + t)/2)**2)**(1/3)/2), Eq(y(t), -sqrt(C1)*coth(3*sqrt(C1)*(C2 + t)/2))], [Eq(x(t), 2**(1/3)*3**(2/3)*((C2 + t)**(-2))**(1/3)/3), Eq(y(t), -2/(3*C2 + 3*t))]]'
        : '[Eq(x(t), exp(C1)/(C2 - t/2 + sin(t)*cos(t)/2)), Eq(y(t), 1/(C2 - t/2 + sin(t)*cos(t)/2))]')});
      recordCorrectedReference(printed, ${JSON.stringify(c.expected)},
        ${JSON.stringify(autonomous
          ? "The recorded square root can give y the opposite sign from x'/x. The corrected families solve the Riccati equation from the first integral y**2 - 2*x**3/3, including the zero-invariant case."
          : "The system requires x/y to be constant on the branch with y nonzero. The independently shifted denominators of the recorded solutions generally violate that condition.")});
      `,
  };
}

export function odeSystemFixture(c: OdeCase): Fixture | undefined {
  if (c.module === 'sympy.solvers.ode.tests.test_subscheck') return subscheckFixture(c);
  if (c.module !== 'sympy.solvers.ode.tests.test_systems') return undefined;
  if (c.fn === 'dsolve_system' && c.line === 1403) return forcedRotationFixture(c);
  const reduced = c.line === undefined ? undefined : reducedSystems[c.line];
  if (reduced && (c.fn === 'dsolve' || c.fn === 'dsolve_system')) return reducedSystemFixture(c, reduced);
  if (c.fn !== 'dsolve') return undefined;
  if (c.line === 1721) return reciprocalTimeFixture(c);
  const constantSystem = c.line === undefined ? undefined : constantSystems[c.line];
  if (constantSystem) return constantSystemFixture(c, constantSystem);
  if (c.test === 'test_nonlinear_2eq_order1') {
    if (c.line === 2479 || c.line === 2484) return nonlinearCorrectionFixture(c, c.line === 2479);
    if (c.line === 2489) return clairautFixture(c);
  }
  if (c.test === 'test_sysode_linear_neq_order1_type4') {
    if (c.line === 1433) return forcedRankOneFixture(c, 3, 'x', true);
    if (c.line === 1478) return forcedRankOneFixture(c, 3, 'log(x)', false);
    if (c.line === 1497) return forcedRankOneFixture(c, 4, 'log(x)', true);
  }
  if (c.test === 'test_sysode_linear_neq_order1_type2') {
    if (c.line === 1127) return constantForcingFixture(c, true);
    if (c.line === 1204) return constantForcingFixture(c, false);
  }
  return undefined;
}
