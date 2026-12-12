// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api?: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

// Translate upstream callbacks, local subclasses and multi-step assertions that the
// recorded call cannot express. The XFAIL ports verify reconstruction or equivalence
// and bound work without requiring SymPy's failing choice of representation.
const fixtures: Readonly<Record<string, Fixture>> = {
  'cse:test_preprocess_for_cse:66': {
    api: ['Expr', 'add', 'preprocessForCse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const opt1 = (e: Expr) => add(e, y);
      expect(preprocessForCse(x, [[opt1, null]]).equals(add(x, y))).toBe(true);
    `,
  },
  'cse:test_preprocess_for_cse:67': {
    api: ['Expr', 'add', 'preprocessForCse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const opt1 = (e: Expr) => add(e, y);
      expect(preprocessForCse(x, [[null, opt1]]).equals(x)).toBe(true);
    `,
  },
  'cse:test_preprocess_for_cse:69': {
    api: ['Expr', 'add', 'mul', 'preprocessForCse', 'symbols'],
    body: `
      const [x, y, z] = symbols('x y z');
      const opt1 = (e: Expr) => add(e, y);
      const opt2 = (e: Expr) => mul(e, z);
      expect(preprocessForCse(x, [[opt1, opt2]]).equals(add(x, y))).toBe(true);
    `,
  },
  'cse:test_preprocess_for_cse:70': {
    api: ['Expr', 'add', 'mul', 'preprocessForCse', 'symbols'],
    body: `
      const [x, y, z] = symbols('x y z');
      const opt1 = (e: Expr) => add(e, y);
      const opt2 = (e: Expr) => mul(e, z);
      expect(preprocessForCse(x, [[opt1, null], [opt2, null]]).equals(mul(add(x, y), z))).toBe(true);
    `,
  },
  'cse:test_postprocess_for_cse:75': {
    api: ['Expr', 'add', 'postprocessForCse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const opt1 = (e: Expr) => add(e, y);
      expect(postprocessForCse(x, [[opt1, null]]).equals(x)).toBe(true);
    `,
  },
  'cse:test_postprocess_for_cse:76': {
    api: ['Expr', 'add', 'postprocessForCse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const opt1 = (e: Expr) => add(e, y);
      expect(postprocessForCse(x, [[null, opt1]]).equals(add(x, y))).toBe(true);
    `,
  },
  'cse:test_postprocess_for_cse:78': {
    api: ['Expr', 'add', 'mul', 'postprocessForCse', 'symbols'],
    body: `
      const [x, y, z] = symbols('x y z');
      const opt1 = (e: Expr) => add(e, y);
      const opt2 = (e: Expr) => mul(e, z);
      expect(postprocessForCse(x, [[opt1, opt2]]).equals(mul(x, z))).toBe(true);
    `,
  },
  'cse:test_postprocess_for_cse:80': {
    api: ['Expr', 'add', 'mul', 'postprocessForCse', 'symbols'],
    body: `
      const [x, y, z] = symbols('x y z');
      const opt1 = (e: Expr) => add(e, y);
      const opt2 = (e: Expr) => mul(e, z);
      expect(postprocessForCse(x, [[null, opt1], [null, opt2]]).equals(add(mul(x, z), y))).toBe(true);
    `,
  },
  'cse:test_non_commutative_cse:189': {
    api: ['Sym', 'cse', 'mul'],
    checks: ['csePreservesExpressions'],
    helpers: ['at'],
    body: `
      const A = new Sym('A', { commutative: false });
      const B = new Sym('B', { commutative: false });
      const C = new Sym('C', { commutative: false });
      const input = [mul(A, B, C), mul(A, B)];
      const result = cse(input);
      expect(csePreservesExpressions(input, result)).toBe(true);
      expect(result[0]).toEqual([]);
      expect(result[1]).toEqual(input);
      expect(at(result[1], 0).equals(mul(B, A, C))).toBe(false);
    `,
  },
  'cse:test_issue_10228:213': {
    api: ['add', 'countOps', 'cse', 'mul', 'pow', 'symbols'],
    checks: ['cseOperationCount', 'csePreservesExpressions'],
    body: `
      // The reference assertion is an upstream XFAIL for an optional extraction.
      const [x, y] = symbols('x y');
      const input = [add(mul(x, pow(y, 2)), mul(x, y))];
      const result = cse(input);
      expect(csePreservesExpressions(input, result)).toBe(true);
      expect(cseOperationCount(result)).toBeLessThanOrEqual(countOps(input));
    `,
  },
  'cse:test_issue_10228:214': {
    api: ['add', 'countOps', 'cse', 'mul', 'symbols'],
    checks: ['cseOperationCount', 'csePreservesExpressions'],
    body: `
      // The reference assertion is an upstream XFAIL for an optional extraction.
      const [x, y] = symbols('x y');
      const input = [add(x, y), add(mul(2, x), y)];
      const result = cse(input);
      expect(csePreservesExpressions(input, result)).toBe(true);
      expect(cseOperationCount(result)).toBeLessThanOrEqual(countOps(input));
    `,
  },
  'cse:test_issue_10228:215': {
    api: ['add', 'countOps', 'cse', 'mul', 'symbols'],
    checks: ['cseOperationCount', 'csePreservesExpressions'],
    body: `
      // The reference assertion is an upstream XFAIL for an optional extraction.
      const [w, x, y, z] = symbols('w x y z');
      const input = [add(w, mul(2, x), y, z), add(w, x, 1)];
      const result = cse(input);
      expect(csePreservesExpressions(input, result)).toBe(true);
      expect(cseOperationCount(result)).toBeLessThanOrEqual(countOps(input));
    `,
  },
  'cse:test_issue_10228:221': {
    api: ['countOps', 'cse', 'mul', 'pow', 'symbols'],
    checks: ['cseOperationCount', 'csePreservesExpressions'],
    body: `
      // The reference assertion is an upstream XFAIL for an optional extraction.
      const [a, b, c, d, f, g, j, m] = symbols('a b c d f g j m');
      const input = [mul(d, pow(g, 2), j, m), mul(4, a, f, g, m), mul(a, b, c, pow(f, 2))];
      const result = cse(input);
      expect(csePreservesExpressions(input, result)).toBe(true);
      expect(cseOperationCount(result)).toBeLessThanOrEqual(countOps(input));
    `,
  },
  'cse:test_powers:227': {
    api: ['add', 'countOps', 'cse', 'mul', 'pow', 'symbols'],
    checks: ['cseOperationCount', 'csePreservesExpressions'],
    helpers: ['at'],
    body: `
      // The reference assertion is an upstream XFAIL for an optional extraction.
      const [x, y] = symbols('x y');
      const input = [add(mul(x, pow(y, 2)), mul(x, y))];
      const result = cse(at(input, 0));
      expect(csePreservesExpressions(input, result)).toBe(true);
      expect(cseOperationCount(result)).toBeLessThanOrEqual(countOps(input));
    `,
  },
  'cse:test_issue_8891:461:class:MutableDenseMatrix': {
    api: ['Matrix', 'MutableDenseMatrix', 'add', 'cse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const sum = add(x, y);
      const m = Matrix.of([[sum, 0], [0, 0]]);
      const [, reduced] = cse([sum, MutableDenseMatrix.from(m)]);
      expect(reduced[1]).toBeInstanceOf(MutableDenseMatrix);
    `,
  },
  'cse:test_issue_8891:461:class:MutableSparseMatrix': {
    api: ['Matrix', 'MutableSparseMatrix', 'add', 'cse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const sum = add(x, y);
      const m = Matrix.of([[sum, 0], [0, 0]]);
      const [, reduced] = cse([sum, new MutableSparseMatrix(m)]);
      expect(reduced[1]).toBeInstanceOf(MutableSparseMatrix);
    `,
  },
  'cse:test_issue_8891:461:class:ImmutableDenseMatrix': {
    api: ['ImmutableDenseMatrix', 'Matrix', 'add', 'cse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const sum = add(x, y);
      const m = Matrix.of([[sum, 0], [0, 0]]);
      const [, reduced] = cse([sum, ImmutableDenseMatrix(m)]);
      expect(reduced[1]).toBeInstanceOf(ImmutableDenseMatrix);
    `,
  },
  'cse:test_issue_8891:461:class:ImmutableSparseMatrix': {
    api: ['ImmutableSparseMatrix', 'Matrix', 'add', 'cse', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const sum = add(x, y);
      const m = Matrix.of([[sum, 0], [0, 0]]);
      const [, reduced] = cse([sum, new ImmutableSparseMatrix(m)]);
      expect(reduced[1]).toBeInstanceOf(ImmutableSparseMatrix);
    `,
  },
  'cse:test_issue_11577:510': {
    api: ['add', 'countOps', 'cse', 'mul', 'pow', 'symbols'],
    checks: ['cseOperationCount', 'csePreservesExpressions'],
    helpers: ['at'],
    body: `
      // The reference assertion is an upstream XFAIL for an optional extraction.
      const [x, y] = symbols('x y');
      const input = [add(mul(pow(x, 5), pow(y, 2)), mul(pow(x, 5), y), pow(x, 5))];
      const result = cse(at(input, 0));
      expect(csePreservesExpressions(input, result)).toBe(true);
      expect(cseOperationCount(result)).toBeLessThan(countOps(input));
      expect(result[0]).toHaveLength(1);
      expect(at(result[0], 0)[1].equals(pow(x, 5))).toBe(true);
    `,
  },
  'cse:test_cse_matrix_nested_matmul_collapsed:673': {
    api: ['ImmutableMatrix', 'MatMul', 'Matrix', 'cse', 'symbols'],
    helpers: ['at'],
    body: `
      const [A0, A1, A2, A3, B0, B1, B2, B3] = symbols('A0 A1 A2 A3 B0 B1 B2 B3');
      const A = ImmutableMatrix(Matrix.of([[A0, A1], [A2, A3]]));
      const B = ImmutableMatrix(Matrix.of([[B0, B1], [B2, B3]]));
      const [replacements, reduced] = cse(MatMul(-1, MatMul(A, B)));
      expect(replacements).toEqual([]);
      expect(at(reduced, 0).equals(MatMul(-1, A, B))).toBe(true);
    `,
  },
  'cse:test_cse_matrix_optimize_out_single_argument_mul_combined:688': {
    api: ['ImmutableMatrix', 'MatAdd', 'MatMul', 'Matrix', 'cse', 'symbols'],
    helpers: ['at'],
    body: `
      const [A0, A1, A2, A3] = symbols('A0 A1 A2 A3');
      const A = ImmutableMatrix(Matrix.of([[A0, A1], [A2, A3]]));
      const [replacements, reduced] = cse(MatAdd(MatMul(MatMul(MatMul(A))), MatMul(MatMul(A)), MatMul(A), A));
      expect(replacements).toEqual([]);
      expect(at(reduced, 0).equals(MatMul(4, A))).toBe(true);
    `,
  },
  'cse:test_cse_matrix_expression_matrix_solve:711': {
    api: ['Matrix', 'MatrixSolve', 'cse', 'symbols'],
    body: `
      const [A0, A1, A2, A3, b0, b1] = symbols('A0 A1 A2 A3 b0 b1');
      const solve = MatrixSolve(Matrix.of([[A0, A1], [A2, A3]]), Matrix.of([[b0], [b1]]));
      const [replacements, reduced] = cse(solve);
      expect(replacements).toEqual([]);
      expect(reduced).toEqual([solve]);
    `,
  },
  'hyperexpand:test_plan:247': {
    api: ['Expr', 'Float', 'Hyper_Function', 'I', 'add', 'comp', 'devisePlan', 'diff', 'evalf', 'hyper', 'mul', 'rational', 'subs', 'symbols'],
    body: `
      const [z] = symbols('z');
      const a1 = add(rational(11, 25), mul(rational(42, 25), I));
      const a2 = add(rational(23, 50), mul(rational(111, 50), I));
      const b1 = add(rational(9, 25), mul(rational(138, 25), I));
      const origin = new Hyper_Function([a1, a2], [b1]);
      const target = new Hyper_Function([a1.add(1), a2.sub(1)], [b1]);
      const operators = devisePlan(target, origin, z);
      expect(operators.length).toBeGreaterThan(0);
      const shifted = operators.reduceRight<Expr>((expression, operator) =>
        operator.apply(expression, e => mul(z, diff(e, z))), hyper(origin.ap, origin.bq, z));
      const point = add(Float.fromPrec({ man: 6372262241215975n, exp: -51n }, 53), mul(Float.fromPrec({ man: 526695970701601n, exp: -49n }, 53), I));
      const atPoint = (e: Expr) => evalf(subs(e, [[z, point]]));
      expect(comp(atPoint(shifted), atPoint(hyper(target.ap, target.bq, z)), 1e-6)).toBe(true);
    `,
  },
  'hyperexpand:test_reduction_operators:291': {
    api: ['Expr', 'Float', 'Hyper_Function', 'I', 'add', 'comp', 'diff', 'evalf', 'hyper', 'mul', 'rational', 'reduceOrder', 'subs', 'symbols'],
    body: `
      const [z] = symbols('z');
      const a1 = add(rational(11, 25), mul(rational(42, 25), I));
      const a2 = add(rational(23, 50), mul(rational(111, 50), I));
      const b1 = add(rational(9, 25), mul(rational(88, 25), I));
      const original = new Hyper_Function([a2.add(4), a1, b1.add(1)], [a2, b1, b1]);
      const [reduced, operators] = reduceOrder(original);
      expect(operators).toHaveLength(2);
      expect(reduced.ap).toEqual([a1]);
      expect(reduced.bq).toEqual([b1]);
      const restored = operators.reduceRight<Expr>((expression, operator) =>
        operator.apply(expression, e => mul(z, diff(e, z))), hyper(reduced.ap, reduced.bq, z));
      const point = add(Float.fromPrec({ man: 624436114892389n, exp: -48n }, 53), mul(Float.fromPrec({ man: -3249133613704679n, exp: -52n }, 53), I));
      const atPoint = (e: Expr) => evalf(subs(e, [[z, point]]));
      expect(comp(atPoint(restored), atPoint(hyper(original.ap, original.bq, z)), 1e-6)).toBe(true);
    `,
  },
  'hyperexpand:test_meijerg_expand:408': {
    api: ['Abs', 'Lt', 'Piecewise', 'S', 'cancel', 'hyperexpand', 'meijerg', 'symbols'],
    helpers: ['asInstance', 'at'],
    body: `
      const [z] = symbols('z');
      const original = meijerg([0, 2], [], [], [-1, 1], z);
      const result = asInstance(hyperexpand(original), Piecewise);
      const domains = [Lt(Abs(z), 1), Lt(Abs(z).pow(-1), 1), S.true];
      expect(result.pairs).toHaveLength(domains.length);
      for (const [i, [, condition]] of result.pairs.entries()) expect(condition.equals(at(domains, i))).toBe(true);
      expect(at(result.pairs, 0)[0].equals(S.Zero)).toBe(true);
      const outer = z.mul(S.One.sub(z.pow(-2))).div(2);
      expect(cancel(at(result.pairs, 1)[0].sub(outer)).equals(S.Zero)).toBe(true);
      expect(at(result.pairs, 2)[0].equals(original)).toBe(true);
    `,
  },
  'hyperexpand:test_meijerg_expand:425': {
    api: ['S', 'hyperexpand', 'meijerg', 'pi', 'sqrt', 'symbols'],
    body: `
      const [z] = symbols('z');
      const f = meijerg([0, 1], [], [S.Half], [0], z.pow(2));
      const expected = sqrt(pi).mul(z).div(sqrt(z.pow(2).add(1)));
      expect(hyperexpand(f, { place: 'zero' }).equals(expected)).toBe(true);
    `,
  },
  'epathtools:test_epath_apply:58': {
    api: ['epath', 'symbols'],
    body: `
      const [x, t, y, z] = symbols('x t y z');
      const input = [[[x, 1, t], 2], [[3, y, 4], z]];
      const visited: unknown[][] = [];
      expect(epath('/*', input, (part: unknown[]) => { visited.push(part); return [...part]; })).toEqual(input);
      expect(visited).toEqual(input);
    `,
  },
  'epathtools:test_epath_apply:60': {
    api: ['epath', 'symbols'],
    body: `
      const [x, t, y, z] = symbols('x t y z');
      const input = [[[x, 1, t], 2], [[3, y, 4], z]];
      const visited: unknown[][] = [];
      expect(epath('/*/[0]', input, (part: unknown[]) => { visited.push(part); return [...part]; })).toEqual(input);
      expect(visited).toEqual(input.map(([items]) => items));
    `,
  },
  'epathtools:test_epath_apply:61': {
    api: ['ExprLike', 'epath', 'pow', 'rational', 'symbols'],
    body: `
      const [x, t, y, z] = symbols('x t y z');
      const input = [[[x, 1, t], 2], [[3, y, 4], z]];
      expect(epath('/*/[1]', input, (part: ExprLike) => pow(part, 2))).toEqual([[[x, 1, t], rational(4)], [[3, y, 4], pow(z, 2)]]);
    `,
  },
  'epathtools:test_epath_apply:64': {
    api: ['epath', 'symbols'],
    body: `
      const [x, t, y, z] = symbols('x t y z');
      const input = [[[x, 1, t], 2], [[3, y, 4], z]];
      expect(epath('/*/[0]/int', input, (part: number) => part ** 2)).toEqual([[[x, 1, t], 2], [[9, y, 16], z]]);
    `,
  },
  'epathtools:test_epath_apply:67': {
    api: ['epath', 'symbols'],
    body: `
      const [x, t, y, z] = symbols('x t y z');
      const input = [[[x, 1, t], 2], [[3, y, 4], z]];
      expect(epath('/*/[0]/int[1:]', input, (part: number) => part ** 2)).toEqual([[[x, 1, t], 2], [[3, y, 16], z]]);
    `,
  },
  'simplify:test_posify:553': {
    api: ['Abs', 'ImmutableMatrix', 'Matrix', 'mul', 'posify', 'symbols'],
    helpers: ['at'],
    body: `
      const [x] = symbols('x');
      const matrix = ImmutableMatrix(Matrix.of([[1, 2, 3], [4, 5, mul(6, Abs(x))]]));
      const [positive, replacements] = posify(matrix);
      expect(replacements.size).toBe(1);
      const [dummy, original] = at([...replacements], 0);
      expect(original.equals(x)).toBe(true);
      expect(positive.equals(matrix.subs(original, dummy))).toBe(true);
    `,
  },
  'simplify:test_polymorphism:685': {
    api: ['rational', 'simplify'],
    checks: ['RecordedExtension'],
    body: `
      const a = new RecordedExtension('A', [rational(5), rational(2)], 'test_polymorphism.<locals>.A', false);
      expect(simplify(a).equals(rational(1))).toBe(true);
    `,
  },
  'simplify:test_simplify_function_inverse:794': {
    api: ['AppliedUndef', 'simplify', 'symbols'],
    checks: ['InvertibleFunction'],
    body: `
      const [x] = symbols('x');
      const f = new InvertibleFunction('f', [new AppliedUndef('g', [x])]);
      expect(simplify(f).equals(f)).toBe(true);
    `,
  },
  'simplify:test_simplify_function_inverse:795': {
    api: ['AppliedUndef', 'inversecombine', 'symbols'],
    checks: ['InvertibleFunction'],
    body: `
      const [x] = symbols('x');
      const f = new InvertibleFunction('f', [new AppliedUndef('g', [x])]);
      expect(inversecombine(f).equals(x)).toBe(true);
    `,
  },
  'simplify:test_simplify_function_inverse:796': {
    api: ['AppliedUndef', 'simplify', 'symbols'],
    checks: ['InvertibleFunction'],
    body: `
      const [x] = symbols('x');
      const f = new InvertibleFunction('f', [new AppliedUndef('g', [x])]);
      expect(simplify(f, { inverse: true }).equals(x)).toBe(true);
    `,
  },
  'simplify:test_simplify_function_inverse:797': {
    api: ['AppliedUndef', 'add', 'cos', 'pow', 'rational', 'simplify', 'sin', 'symbols'],
    checks: ['InvertibleFunction'],
    body: `
      const [x] = symbols('x');
      const f = new InvertibleFunction('f', [new AppliedUndef('g', [add(pow(sin(x), 2), pow(cos(x), 2))])]);
      expect(simplify(f, { inverse: true }).equals(rational(1))).toBe(true);
    `,
  },
  'simplify:test_simplify_function_inverse:798': {
    api: ['AppliedUndef', 'simplify', 'symbols'],
    checks: ['InvertibleFunction'],
    body: `
      const [x, y] = symbols('x y');
      const f = new InvertibleFunction('f', [new AppliedUndef('g', [x, y])]);
      expect(simplify(f, { inverse: true }).equals(f)).toBe(true);
    `,
  },
  'simplify:test_simplify_kroneckerdelta:973': {
    api: ['KroneckerDelta', 'Mul', 'S', 'Sym', 'simplify'],
    body: `
      const n = new Sym('n', { integer: true });
      const product = new Mul([S.Infinity, KroneckerDelta(0, n), KroneckerDelta(1, n)]);
      expect(simplify(product)).toBe(S.NaN);
    `,
  },
  'trigsimp:test_trigsimp_issues:198': {
    api: ['cot', 'exprEquals', 'mul', 'pi', 'rational', 'symbols', 'tan'],
    body: `
      const [x] = symbols('x');
      expect(exprEquals(cot(x).subs(x, mul(pi, rational(1, 6))), tan(x).subs(x, mul(pi, rational(1, 6))))).toBe(false);
    `,
  },
  'trigsimp:test_issue_2827_trigsimp_methods:364': {
    api: ['Matrix', 'add', 'cos', 'mul', 'pow', 'sin', 'sstr', 'symbols', 'trigsimp'],
    body: `
      const [x] = symbols('x');
      const matrix = Matrix.of([[mul(add(x, 1), pow(add(x, pow(sin(x), 2), pow(cos(x), 2)), -1))]]);
      const simplified = matrix.map(e => trigsimp(e, { method: 'fu', measure: e => sstr(e).length }));
      expect(simplified.equals(Matrix.of([[1]]))).toBe(true);
    `,
  },
  'trigsimp:test_issue_2827_trigsimp_methods:365': {
    api: ['Matrix', 'add', 'cos', 'countOps', 'mul', 'pow', 'sin', 'symbols', 'trigsimp'],
    body: `
      const [x] = symbols('x');
      const matrix = Matrix.of([[mul(add(x, 1), pow(add(x, pow(sin(x), 2), pow(cos(x), 2)), -1))]]);
      const simplified = matrix.map(e => trigsimp(e, { method: 'fu', measure: e => -countOps(e) }));
      expect(simplified.equals(Matrix.of([[1]]))).toBe(false);
    `,
  },
  'trigsimp:test_issue_6811_fail:446': {
    api: ['S', 'cancel', 'countOps', 'expand_trig', 'parse', 'symbols', 'trigsimp'],
    body: `
      const [xp, y, x, z] = symbols('xp y x z');
      const variables = { symbols: { xp, y, x, z } };
      const input = parse('4*(-19*sin(x)*y + 5*sin(3*x)*y + 15*cos(2*x)*z - 21*z)*xp/(9*cos(x) - 5*cos(3*x))', variables);
      const target = parse('-2*(2*sin(x)*y + 3*z)*xp/cos(x)', variables);
      const result = trigsimp(input);
      expect(countOps(result)).toBeLessThanOrEqual(countOps(input));
      expect(trigsimp(expand_trig(result.sub(target)), { method: 'groebner', hints: [2] }).equals(S.Zero)).toBe(true);
      const compact = trigsimp(expand_trig(input), { method: 'groebner' });
      expect(cancel(compact.sub(target)).equals(S.Zero)).toBe(true);
      expect(countOps(compact)).toBeLessThan(countOps(input));
    `,
  },
  'fu:test_objective:314': {
    api: ['cos', 'countOps', 'fu', 'mul', 'pow', 'sin', 'symbols', 'tan'],
    body: `
      const [x] = symbols('x');
      const ratio = mul(sin(x), pow(cos(x), -1));
      expect(fu(ratio, { measure: e => countOps(e) }).equals(tan(x))).toBe(true);
    `,
  },
  'fu:test_objective:316': {
    api: ['cos', 'countOps', 'fu', 'mul', 'pow', 'sin', 'symbols'],
    body: `
      const [x] = symbols('x');
      const ratio = mul(sin(x), pow(cos(x), -1));
      expect(fu(ratio, { measure: e => -countOps(e) }).equals(ratio)).toBe(true);
    `,
  },
};

export function simplifyFixture(c: { module: string; test?: string; line?: number; post?: string }): Fixture | undefined {
  const prefix = 'sympy.simplify.tests.test_';
  if (!c.module.startsWith(prefix)) return undefined;
  const key = `${c.module.slice(prefix.length)}:${c.test}:${c.line}`;
  return fixtures[`${key}:${c.post}`] ?? fixtures[key];
}
