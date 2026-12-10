// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project


interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const functionFixtures: Readonly<Record<string, Fixture>> = {
  'test_diff_symbols:131': {
    api: ['Derivative', 'cos', 'diff', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const held = diff(cos(x), [x, y]);
      expect(held).toBeInstanceOf(Derivative);
      if (!(held instanceof Derivative)) throw new TypeError('expected a held derivative');
      expect(held.variableOrders).toEqual([[x, y]]);
      expect(() => held.variables).toThrow(TypeError);
    `,
  },
  'test_arity:221': {
    api: ['NoMatch', 'arity'],
    body: `
      expect(arity((...args: unknown[]) => args)).toBe(NoMatch);
    `,
  },
  'test_Lambda:233': {
    api: ['Lambda'],
    body: `
      expect(Lambda([], 42).equals(Lambda([], 43))).toBe(false);
    `,
  },
  'test_Lambda:239': {
    api: ['Lambda', 'symbol'],
    body: `
      const x = symbol('x');
      expect(Lambda(x, x.pow(2)).equals(Lambda(x, x.pow(2).add(1)))).toBe(false);
    `,
  },
  'test_Lambda:240': {
    api: ['Lambda', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const first = Lambda([x, y], x.pow(y));
      const renamed = Lambda([y, x], y.pow(x));
      expect(first.equals(renamed)).toBe(false);
      expect(first.call(2, 3).equals(renamed.call(2, 3))).toBe(true);
    `,
  },
  'test_Lambda:241': {
    api: ['Lambda', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      expect(Lambda([x, y], x.pow(y)).equals(Lambda([x, y], y.pow(x)))).toBe(false);
    `,
  },
  'test_Lambda:262': {
    api: ['Lambda', 'symbol'],
    body: `
      const x = symbol('x');
      const twice = Lambda(x, x.mul(2));
      expect([Lambda(x, x)].some(candidate => candidate.equals(twice))).toBe(false);
    `,
  },
  'test_Lambda_equality:324': {
    api: ['Lambda', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      expect(Lambda(x, x.mul(2)).equals(Lambda([x, y], x.mul(2)))).toBe(false);
    `,
  },
  'test_Lambda_equality:334': {
    api: ['Lambda', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const first = Lambda(x, x.mul(2));
      const renamed = Lambda(y, y.mul(2));
      expect(first.equals(renamed)).toBe(false);
      expect(first.call(3).equals(renamed.call(3))).toBe(true);
    `,
  },
  'test_function__eval_nseries:559': {
    api: ['O', 'acos', 'nseries', 'sqrt', 'symbol'],
    body: `
      const x = symbol('x');
      const actual = nseries(acos(x.pow(2).neg().add(1)), x, 0, 2, { dir: '+' });
      // On the positive ray, sqrt(x**2) = x.
      expect(actual.equals(x.mul(sqrt(2)).add(O(x.pow(2), x)))).toBe(true);
    `,
  },
  'test_function__eval_nseries:564': {
    api: ['I', 'O', 'acos', 'nseries', 'rational', 'sqrt', 'symbol'],
    body: `
      const x = symbol('x');
      const actual = nseries(acos(x.add(1)), x, 0, 2, { dir: '+' });
      // Principal powers on the negative real axis give (+i, -i) for the two half-integer terms.
      const leading = I.mul(sqrt(2)).mul(sqrt(x));
      const cubic = I.neg().mul(sqrt(2)).mul(x.pow(rational(3, 2))).div(12);
      expect(actual.equals(leading.add(cubic).add(O(x.pow(2), x)))).toBe(true);
    `,
  },
  'test_function__eval_nseries:565': {
    api: ['O', 'log', 'loggamma', 'nseries', 'symbol'],
    body: `
      const x = symbol('x');
      const inverse = x.pow(-1);
      const actual = nseries(loggamma(inverse), x, 0, 0, { dir: '+' });
      const expected = inverse.neg().sub(log(x).mul(inverse)).add(log(x).div(2)).add(O(1));
      expect(actual.equals(expected)).toBe(true);
    `,
  },
  'test_subs_in_derivative:764': {
    api: ['S', 'SymFunction', 'derivative', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const value = SymFunction('f')(x, y);
      const xy = derivative(value, [[x, 1], [y, 1]]);
      const yx = derivative(value, [[y, 1], [x, 1]]);
      expect(xy.diff(yx)).toBe(S.One);
      expect(xy.diff(yx, 2)).toBe(S.Zero);
    `,
  },
  'test_undefined_function_eq:1223': {
    api: ['SymFunction'],
    body: `
      expect(SymFunction('f').equals(SymFunction('f', { assumptions: { real: true } }))).toBe(false);
    `,
  },
  'test_function_assumptions:1234': {
    api: ['SymFunction'],
    body: `
      const f = SymFunction('f');
      const real = SymFunction('f', { assumptions: { real: true } });
      expect(f.functionName).toBe(real.functionName);
      expect(f.equals(real)).toBe(false);
    `,
  },
  'test_function_assumptions:1239:name': {
    api: ['Sym', 'SymFunction', 'isReal'],
    body: `
      const source = new Sym('f', { real: true });
      const inherited = SymFunction(source.name, { assumptions: source.assumptions });
      expect(isReal(inherited(new Sym('x')))).toBe(true);
      expect(inherited.functionName).toBe('f');
    `,
  },
  'test_Derivative__new__:1337': {
    api: ['SymFunction', 'diff', 'symbol'],
    body: `
      const x = symbol('x');
      const value = SymFunction('f')(x);
      expect(diff(value, [x, 0])).toBe(value);
      expect(() => Reflect.apply(diff, undefined, [value, [x, 2], 0])).toThrow(RangeError);
    `,
  },
  'test_issue_15360:1384': {
    api: ['SymFunction'],
    body: `
      expect(SymFunction('f').functionName).toBe('f');
    `,
  },
  'test_issue_17382:1424': {
    api: ['ImageSet', 'Integers', 'Reals', 'SetOp', 'cos', 'mul', 'solveset', 'symbol'],
    body: `
      const x = symbol('x');
      const equation = mul(2, cos(x), cos(x.mul(2))).sub(1);
      const result = solveset(equation, x, Reals).evalf(15);
      expect(result).toBeInstanceOf(SetOp);
      expect(result.args).toHaveLength(2);
      const residues = result.args.map(branch => {
        if (!(branch instanceof ImageSet)) throw new TypeError('expected an integer image set');
        expect(branch.base.equals(Integers)).toBe(true);
        const origin = branch.lamda.call(0);
        const period = branch.lamda.call(1).sub(origin).toComplex();
        expect(period.im).toBe(0);
        expect(period.re).toBeCloseTo(2 * Math.PI, 13);
        const point = origin.toComplex();
        expect(point.im).toBe(0);
        expect(2 * Math.cos(point.re) * Math.cos(2 * point.re) - 1).toBeCloseTo(0, 13);
        return (point.re + 2 * Math.PI) % (2 * Math.PI);
      }).sort((a, b) => a - b);
      expect(residues[0]).toBeCloseTo(0.485061711258717, 13);
      expect(residues[1]).toBeCloseTo(5.79812359592087, 13);
    `,
  },
  'test_eval_sympified:1435': {
    api: ['S', 'defineFunction'],
    body: `
      const f = defineFunction('F', { eval: (x) => {
        expect(x.equals(S.One)).toBe(true);
        return 1;
      } });
      expect(f(1).equals(S.One)).toBe(true);
    `,
  },
};

function unhandledDerivative(line: number | undefined): Fixture | undefined {
  if (line !== 910 && line !== 911) return undefined;
  return {
    api: ['Dummy', 'Expr', 'ExtensionExpr', 'SymFunction', 'derivative', 'diff', 'symbols'],
    body: `
      class MyExpr extends ExtensionExpr {
        constructor(args: readonly Expr[]) { super('MyExpr', args); }
        withArgs(args: readonly Expr[]): Expr { return new MyExpr(args); }
        override diffSelf(variable: Expr): Expr {
          // A derivative rule can explicitly keep the unsupported partial held.
          return variable instanceof Dummy && variable.name.startsWith('xi')
            ? derivative(this, [[variable, 1]]) : this;
        }
      }
      const [x, y, z] = symbols('x y z');
      const fx = SymFunction('f')(x);
      const equation = new MyExpr([fx, y, z]);
      // SymPy evaluates the symbol derivatives before the applied-function derivative.
      expect(diff(equation, ${line === 910 ? 'x, y, z' : 'x'}, fx).equals(derivative(equation, [[fx, 1]]))).toBe(true);
    `,
  };
}

const arithmeticFixtures: Readonly<Record<string, Fixture>> = {
  'test_arit:test_Mod_Pow:2020': {
    api: ['Mod', 'Pow', 'rational'],
    body: `
      const exponent = new Pow(rational(9), rational(1_000_000));
      const value = new Pow(rational(32131231232n), exponent);
      // Keep the integer exponent as a power tree so modular reduction can work on it directly.
      expect(Mod(value, 10n ** 12n).equals(269131231232n)).toBe(true);
    `,
  },
  'test_arit:test_issue_6611a:2234': {
    api: ['Pow', 'isCommutative', 'mul', 'pow', 'rational'],
    body: `
      const third = rational(1, 3);
      const twoThirds = rational(2, 3);
      const product = mul(pow(3, third), new Pow(rational(-1, 9), twoThirds));
      expect(product.equals(mul(third, pow(-1, twoThirds)))).toBe(true);
      expect(isCommutative(product)).toBe(true);
    `,
  },
  'test_equal:test_cmp_issue_4357:73': {
    api: ['Symbol', 'isSame'],
    body: `
      expect(isSame(Symbol, 1)).toBe(false);
    `,
  },
  'test_equal:test_cmp_issue_4357:75': {
    api: ['Symbol', 'isSame'],
    body: `
      expect(isSame(Symbol, 'x')).toBe(false);
    `,
  },
  'test_priority:test_mod:137': {
    api: ['Mod', 'S', 'symbol'],
    body: `
      const x = symbol('x');
      const residue = Mod(x, S.NegOne);
      expect(residue.subs(x, 1.5).toNumber()).toBe(-0.5);
      expect(residue.subs(x, 2).equals(0)).toBe(true);
    `,
  },
  'test_priority:test_mod:138': {
    api: ['Mod', 'S', 'symbol'],
    body: `
      const x = symbol('x');
      const residue = Mod(S.NegOne, x);
      expect(residue.subs(x, 3).equals(2)).toBe(true);
      expect(residue.subs(x, -3).equals(-1)).toBe(true);
    `,
  },
  'test_priority:test_floordiv:144': {
    api: ['S', 'floor', 'symbol'],
    body: `
      const x = symbol('x');
      const quotient = floor(x.div(S.NegOne));
      expect(quotient.equals(floor(x.neg()))).toBe(true);
      expect(quotient.subs(x, 1.5).equals(-2)).toBe(true);
    `,
  },
  'test_priority:test_floordiv:145': {
    api: ['S', 'floor', 'symbol'],
    body: `
      const x = symbol('x');
      const quotient = floor(S.NegOne.div(x));
      expect(quotient.equals(floor(x.pow(-1).neg()))).toBe(true);
      expect(quotient.subs(x, 2).equals(-1)).toBe(true);
    `,
  },
};

const argumentHeads: Readonly<Record<string, readonly [head: string, symbolic: boolean]>> = {
  test_sympy__core__function__Application: ['Application', false],
  test_sympy__core__function__DefinedFunction: ['DefinedFunction', false],
  test_sympy__functions__combinatorial__factorials__MultiFactorial: ['MultiFactorial', true],
  test_sympy__functions__combinatorial__numbers__carmichael: ['carmichael', true],
  test_sympy__logic__boolalg__BooleanFunction: ['BooleanFunction', false],
};

function baseArguments([head, symbolic]: readonly [string, boolean]): Fixture {
  return {
    api: [head, 'Expr', 'rebuild', ...(symbolic ? ['Sym'] : [])],
    body: `
      const value = ${head}(${symbolic ? "new Sym('x')" : '1, 2, 3'});
      expect(${head}.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  };
}

export function coreFixture(c: { module: string; test?: string; line?: number; fn?: string }): Fixture | undefined {
  if (c.module === 'sympy.core.tests.test_args' && c.fn === '_test_args' && c.test !== undefined) {
    if (c.test === 'test_sympy__stats__stochastic_process_types__MarkovProcess') return {
      api: ['Expr', 'MarkovProcess', 'Sym', 'finiteSet', 'rebuild'],
      body: `
        const value = new MarkovProcess([new Sym('Y'), finiteSet(1, 2, 3)]);
        expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
        expect(rebuild(value, value.args).equals(value)).toBe(true);
      `,
    };
    const input = argumentHeads[c.test];
    if (input !== undefined) return baseArguments(input);
  }
  const arithmetic = arithmeticFixtures[`${c.module.slice('sympy.core.tests.'.length)}:${c.test}:${c.line}`];
  if (c.module.startsWith('sympy.core.tests.') && arithmetic !== undefined) return arithmetic;
  if (c.module !== 'sympy.core.tests.test_function') return undefined;
  if (c.test === 'test_unhandled') return unhandledDerivative(c.line);
  const suffix = c.line === 1239 ? (c.fn === '.name' ? ':name' : ':application') : '';
  return functionFixtures[`${c.test}:${c.line}${suffix}`];
}
