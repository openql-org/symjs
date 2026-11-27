// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/solvers/polysys.ts: polynomial systems (solve_poly_system, factor_system); expected values from SymPy 1.14.

import { describe, expect, it } from 'vitest';
import { NoMatch, factorSystem, factorSystemCond, factorSystemPoly, Poly, NotImplementedError, parse, solvePolySystem, solveTriangulated, symbols } from '../../src';

const [x, y, z] = symbols('x y z');
const P = (ss: string[]) => ss.map((s) => parse(s));
const show = (r: unknown[][]) => `[${r.map((s) => `[${s.map(String).join(', ')}]`).join(', ')}]`;
const show2 = (sols: unknown[][]) => sols.map((s) => `(${s.map(String).join(', ')})`).join(', ');

// expected values from SymPy 1.14 sympy.solvers.polysys (None is [])
describe('factor_system', () => {
  it('factor_system_cond', () => {
    expect(show(factorSystemCond(P(['x*a - a', 'x**2 - 1'])))).toBe('[[x + 1, a], [x - 1]]');
    expect(show(factorSystemCond(P(['x*(x - 1)', '(x - 1)*y'])))).toBe('[[x, y], [x - 1]]');
    expect(show(factorSystemCond(P(['0', 'x - 1'])))).toBe('[[x - 1]]');
    expect(show(factorSystemCond(P(['0'])))).toBe('[[]]');
    // factors with equal leading coefficients are ordered by the next ones
    expect(show(factorSystem(P(['(x - 1)*(x - 2)'])))).toBe('[[x - 1], [x - 2]]');
    expect(show(factorSystem(P(['(x - 1)*(x - 2)*(x - 3)*(x + 5)'])))).toBe('[[x + 5], [x - 1], [x - 2], [x - 3]]');
    expect(show(factorSystem(P(['(x - 1)*(x + 2)', '(y - 1)*(y - 3)'])))).toBe('[[x + 2, y - 1], [x + 2, y - 3], [x - 1, y - 1], [x - 1, y - 3]]');
    expect(show(factorSystemCond(P(['1'])))).toBe('[]');
    expect(show(factorSystemCond(P(['a'])))).toBe('[[a]]');
    expect(show(factorSystemCond(P(['x*y', 'x']), [x]))).toBe('[[x]]');
    expect(show(factorSystemCond(P(['0']), [x]))).toBe('[[]]');
  });
  it('factor_system', () => {
    expect(show(factorSystem(P(['a*(x - 1)', 'x*(y - 2)']), [x, y]))).toBe('[[x - 1, x], [x - 1, y - 2]]');
    expect(show(factorSystem(P(['x**2 - 1', '(x - 1)*(y - 1)*(y + 1)'])))).toBe('[[x + 1, y + 1], [x + 1, y - 1], [x - 1]]');
    expect(show(factorSystem(P(['x - 1', '3'])))).toBe('[]');
  });
});

describe('solve_poly_system', () => {
  it('solutions', () => {
    expect(show(solvePolySystem(P(['x**2 - 2', 'x**3 - 2*x']), [x]))).toBe('[[-sqrt(2)], [sqrt(2)]]');
    expect(show(solvePolySystem(P(['x**2 - 1', 'x - 1', 'x + 1']), [x]))).toBe('[]');
    expect(show(solvePolySystem(P(['x*y - 1', 'x - y']), [x, y]))).toBe('[[-1, -1], [1, 1]]');
    expect(show(solvePolySystem(P(['x**2 + y**2 - 1', 'x - y']), [x, y]))).toBe('[[-sqrt(2)/2, -sqrt(2)/2], [sqrt(2)/2, sqrt(2)/2]]');
    expect(show(solvePolySystem(P(['x - 1', 'x - 2', 'y']), [x, y]))).toBe('[]');
    expect(show(solvePolySystem(P(['x**2 - 2', 'y**2 - x']), [x, y]))).toBe('[[-sqrt(2), -2**(1/4)*I], [-sqrt(2), 2**(1/4)*I], [sqrt(2), -2**(1/4)], [sqrt(2), 2**(1/4)]]');
    expect(show(solvePolySystem(P(['x - sqrt(2)', 'y**2 - x']), [x, y]))).toBe('[[sqrt(2), -2**(1/4)], [sqrt(2), 2**(1/4)]]');
    expect(show(solvePolySystem(P(['x + sqrt(2)*y - 1', 'y**2 - 2']), [x, y]))).toBe('[[-1, sqrt(2)], [3, -sqrt(2)]]');
    expect(show(solvePolySystem(P(['y**2 - sqrt(3)*y', 'x - y']), [x, y]))).toBe('[[0, 0], [sqrt(3), sqrt(3)]]');
  });
  it('algebraic coefficients', () => {
    expect(show(solvePolySystem(P(['x**2 - 2', 'y - sqrt(2)']), [x, y]))).toBe('[[-sqrt(2), sqrt(2)], [sqrt(2), sqrt(2)]]');
    expect(show(solvePolySystem(P(['x - sqrt(2)', 'y**2 - 2', 'x*y - 2']), [x, y]))).toBe('[[sqrt(2), sqrt(2)]]');
    expect(show(solvePolySystem(P(['y - sqrt(2)*x', 'x**2 - 1', 'z - 1']), [x, y, z]))).toBe('[[-1, -sqrt(2), 1], [1, sqrt(2), 1]]');
    expect(show(solvePolySystem(P(['x - y', 'y - z', 'z**2 - sqrt(3)']), [x, y, z]))).toBe('[[-3**(1/4), -3**(1/4), -3**(1/4)], [3**(1/4), 3**(1/4), 3**(1/4)]]');
  });
  it('not zero-dimensional', () => {
    expect(() => solvePolySystem(P(['x**2 - 1']), [x, y])).toThrow(NotImplementedError);
    expect(() => solvePolySystem(P(['x*y', 'x*z']), [x, y, z])).toThrow(NotImplementedError);
  });
});

// expected values from SymPy 1.14 sympy.solvers.polysys
describe('factor_system ordering (SymPy _sort_systems on the dense representation)', () => {
  it('orders systems by degree lists, then by the nested dense coefficient lists', () => {
    expect(show(factorSystem(P(['x*(x-1)', 'y*(y-1)'])))).toBe('[[x - 1, y], [x - 1, y - 1], [x, y], [x, y - 1]]');
    expect(show(factorSystem(P(['(x-3)*(x-2)'])))).toBe('[[x - 2], [x - 3]]');
    expect(show(factorSystem(P(['(x-2)*(x-3)*(x+5)'])))).toBe('[[x + 5], [x - 2], [x - 3]]');
    expect(show(factorSystem(P(['(x-y)*(x+y)'])))).toBe('[[x + y], [x - y]]');
  });
  it('three generators (zero coefficients at an inner level) and systems of different lengths', () => {
    expect(show(factorSystem(P(['x*(x-1)*(x**2+z)', 'y*(y-1)*(y**2+x*z+z)'])))).toBe(
      '[[x**2 + z, x*z + y**2 + z], [x**2 + z, y - 1], [x**2 + z, y], [x*z + y**2 + z, x - 1], [x*z + y**2 + z, x], [x - 1, y - 1], [x - 1, y], [x, y - 1], [x, y]]',
    );
    expect(show(factorSystem(P(['(x**2+z)*(x**2+2*z)', '(y**2 + y + 1)*(y**2 + 2)*(x-1)'])))).toBe(
      '[[x**2 + 2*z, x - 1], [x**2 + z, x - 1], [x**2 + 2*z, y**2 + y + 1], [x**2 + 2*z, y**2 + 2], [x**2 + z, y**2 + y + 1], [x**2 + z, y**2 + 2]]',
    );
    expect(show(factorSystem(P(['(x-1)*(x-2)', '(x-1)*(y-2)', 'x*y*z'])))).toBe(
      '[[x - 2, x, y - 2], [x - 1, x], [x - 2, y - 2, y], [x - 2, y - 2, z], [x - 1, y], [x - 1, z]]',
    );
  });
  it('coefficients: numbers, and polynomials in the parameters (SymPy PolyElement order)', () => {
    expect(show(factorSystem(P(['x*y - sqrt(2)', 'x*y - sqrt(3)'])))).toBe('[[x*y - sqrt(2), x*y - sqrt(3)]]');
    expect(show(factorSystem(P(['x*y - sqrt(3)', 'x*y - 2'])))).toBe('[[x*y - sqrt(3), x*y - 2]]');
    expect(show(factorSystem(P(['x*y - I', 'x*y - 2*I'])))).toBe('[[x*y - I, x*y - 2*I]]');
    expect(show(factorSystem(P(['(x-a)*(x-b)']), [x]))).toBe('[[-a + x], [-b + x]]');
    expect(show(factorSystem(P(['(x-b)*(x-a)']), [x]))).toBe('[[-a + x], [-b + x]]');
    expect(show(factorSystem(P(['(x-a)*(x-2*a)']), [x]))).toBe('[[-a + x], [-2*a + x]]');
    expect(show(factorSystem(P(['(x-a)*(x-a**2)']), [x]))).toBe('[[-a**2 + x], [-a + x]]');
    expect(show(factorSystem(P(['(x-a)*(x+a)']), [x]))).toBe('[[a + x], [-a + x]]');
    expect(show(factorSystem(P(['(x-2)*(x+a)']), [x]))).toBe('[[a + x], [x - 2]]');
    expect(show(factorSystem(P(['(x-a*b)*(x-a-b)*(x-1)*(x-b**2)*x']), [x]))).toBe('[[-a - b + x], [-a*b + x], [-b**2 + x], [x - 1], [x]]');
    expect(show(factorSystem(P(['(x - a)*(y-1)', '(x-1)*(y-b)']), [x, y]))).toBe('[[-a + x, x - 1], [-a + x, -b + y], [x - 1, y - 1], [-b + y, y - 1]]');
    expect(show(factorSystemCond(P(['(x - a)*(y-1)', '(x-1)*(y-b)*a']), [x, y]))).toBe(
      '[[-a + x, x - 1], [-a + x, -b + y], [x - 1, y - 1], [-a + x, a], [-b + y, y - 1], [y - 1, a]]',
    );
  });
});

describe('solve_poly_system', () => {
  it('a substituted root that makes an equation a nonzero constant is dropped', () => {
    expect(show(solvePolySystem(P(['x*y-1', 'y**2-y']), [x, y]))).toBe('[[1, 1]]');
  });
  it('positive-dimensional systems raise NotImplementedError', () => {
    // a single polynomial in the last generator
    expect(() => solvePolySystem(P(['y**2-1']), [x, y])).toThrow(NotImplementedError);
    // y = 1 leaves x free
    expect(() => solvePolySystem(P(['x*(y-1)', 'y*(y-1)']), [x, y])).toThrow(NotImplementedError);
    expect(() => solvePolySystem(P(['y-1', 'z**2-1']), [x, y, z])).toThrow(NotImplementedError);
    expect(() => solvePolySystem(P(['y-sqrt(2)']), [x, y])).toThrow(NotImplementedError);
    // SymPy returns [] for solve_poly_system([0], x), but every x solves 0 = 0
    expect(() => solvePolySystem(P(['0']), [x])).toThrow(NotImplementedError);
  });
  it('algebraic coefficients', () => {
    expect(show(solvePolySystem(P(['x-sqrt(2)*y', 'y**2-2']), [x, y]))).toBe('[[-2, -sqrt(2)], [2, sqrt(2)]]');
    expect(show(solvePolySystem(P(['x**2+y-1', 'y+sqrt(2)']), [x, y]))).toBe('[[-sqrt(1 + sqrt(2)), -sqrt(2)], [sqrt(1 + sqrt(2)), -sqrt(2)]]');
    expect(show(solvePolySystem(P(['x-sqrt(2)', 'y-sqrt(2)']), [x, y]))).toBe('[[sqrt(2), sqrt(2)]]');
    // inconsistent: y = sqrt(3) turns the last equation into 1 = 0 (SymPy: None, no solution)
    expect(show(solvePolySystem(P(['y - sqrt(3)', 'x - sqrt(2)', '(y-sqrt(3))*x + 1']), [x, y]))).toBe('[]');
    // not triangular: sqrt(2) becomes a generator a with a**2 - 2 (SymPy: a Groebner basis over QQ<sqrt(2)>)
    expect(show(solvePolySystem(P(['x-sqrt(2)*y', 'x*y']), [x, y]))).toBe('[[0, 0]]');
    expect(show(solvePolySystem(P(['sqrt(2)*x+y', 'x*y']), [x, y]))).toBe('[[0, 0]]');
    expect(show(solvePolySystem(P(['x*y-sqrt(2)', 'x+y-3']), [x, y]))).toBe('[[3/2 - sqrt(9 - 4*sqrt(2))/2, sqrt(9 - 4*sqrt(2))/2 + 3/2], [sqrt(9 - 4*sqrt(2))/2 + 3/2, 3/2 - sqrt(9 - 4*sqrt(2))/2]]');
    // SymPy: None (no solution, sqrt(2)*x*y = sqrt(3)*x*y = 1 is inconsistent)
    expect(show(solvePolySystem(P(['sqrt(2)*x*y-1', 'sqrt(3)*x*y-1']), [x, y]))).toBe('[]');
    // SymPy: None (x = I*y gives 0 = 1)
    expect(show(solvePolySystem(P(['x**2+y**2-1', 'x-I*y']), [x, y]))).toBe('[]');
    // other irrational numbers: the Gröbner basis over ZZ[pi] (SymPy: [(0, 0)])
    expect(show(solvePolySystem(P(['x-pi*y', 'x*y']), [x, y]))).toBe('[[0, 0]]');
    expect(show(solvePolySystem(P(['x-pi*y', 'x*y-1']), [x, y]))).toBe('[[-sqrt(pi), -1/sqrt(pi)], [sqrt(pi), 1/sqrt(pi)]]');
    expect(show(solvePolySystem(P(['x**2-E', 'y-pi*x']), [x, y]))).toBe('[[-exp(1/2), -pi*exp(1/2)], [exp(1/2), pi*exp(1/2)]]');
  });
  it('rationalOnly keeps rational roots only', () => {
    expect(show(solvePolySystem(P(['x**2-2', 'y**2-3']), [x, y], { rationalOnly: true }))).toBe('[]');
    expect(show(solvePolySystem(P(['x**2-2', 'y-1']), [x, y], { rationalOnly: true }))).toBe('[]');
    expect(show(solvePolySystem(P(['x**2-1', 'y-sqrt(2)']), [x, y], { rationalOnly: true }))).toBe('[]');
    expect(show(solvePolySystem(P(['x**2-1', 'y-1']), [x, y], { rationalOnly: true }))).toBe('[[-1, 1], [1, 1]]');
  });
});

describe('factorSystem (SymPy factor_system)', () => {
  it('splits a system into irreducible factor systems', () => {
    expect(factorSystem([parse('x**2 - 1'), parse('y - 1')]).map((s) => s.map(String))).toEqual([
      ['x + 1', 'y - 1'],
      ['x - 1', 'y - 1'],
    ]);
  });
  it('detects inconsistent and trivial systems', () => {
    expect(factorSystem([x, parse('1')])).toEqual([]);
    expect(factorSystem([parse('0')])).toEqual([[]]);
  });
});

describe('solvePolySystem (SymPy solve_poly_system)', () => {
  it('solves a zero-dimensional system with algebraic solutions', () => {
    expect(show2(solvePolySystem([parse('x*y - 2*y'), parse('2*y**2 - x**2')], [x, y]))).toBe('(0, 0), (2, -sqrt(2)), (2, sqrt(2))');
  });
  it('keeps only rational solutions on request', () => {
    const [a, b, c] = symbols('a b c');
    const F = [parse('a**2 + b + c - 1'), parse('a + b**2 + c - 1'), parse('a + b + c**2 - 1')];
    expect(show2(solvePolySystem(F, [a, b, c], { rationalOnly: true }))).toBe('(0, 0, 1), (0, 1, 0), (1, 0, 0)');
  });
});

describe('factor_system ordering', () => {
  it('orders polynomials whose leading coefficients are equal by the next ones', () => {
    // SymPy factor_system
    expect(show(factorSystem(P(['x**2 + y', 'x**2 - y'])))).toBe('[[x**2 + y, x**2 - y]]');
    expect(show(factorSystem(P(['x**2 - y', 'x**2 + y'])))).toBe('[[x**2 + y, x**2 - y]]');
  });
});

describe('solveTriangulated', () => {
  it('solves zero-dimensional systems from the Groebner basis (SymPy)', () => {
    expect(show(solveTriangulated(P(['x**2 + y + z - 1', 'x + y**2 + z - 1', 'x + y + z**2 - 1']), [x, y, z]))).toBe('[[0, 0, 1], [0, 1, 0], [1, 0, 0]]');
    expect(show(solveTriangulated(P(['x**2 - 1', 'y - x']), [x, y]))).toBe('[[-1, -1], [1, 1]]');
    // a leading coefficient vanishing at a root drops the polynomial (SymPy)
    expect(show(solveTriangulated(P(['x*y - y', 'y**2 - y', 'x**2 - x']), [x, y]))).toBe('[[0, 0], [1, 0], [1, 1]]');
    expect(show(solveTriangulated(P(['x**2*y - y', 'y**2 - y', 'x**3 - x']), [x, y]))).toBe('[[-1, 0], [-1, 1], [0, 0], [1, 0], [1, 1]]');
    // only rational roots (SymPy without extension)
    expect(show(solveTriangulated(P(['x**2 - 2', 'y - 1']), [x, y]))).toBe('[]');
    expect(show(solveTriangulated(P(['x - y', 'y**2 - 4', 'z*y - 2']), [x, y, z]))).toBe('[[-2, -2, -1], [2, 2, 1]]');
  });
});

import { factorSystemBool } from '../../src';
it('expresses factored solution branches as Boolean conditions', () => {
  expect(String(factorSystemBool(P(['x**2 - 1'])))).toBe('Eq(x - 1, 0) | Eq(x + 1, 0)');
  expect(String(factorSystemBool(P(['x**2 - 1', 'y - 1'])))).toBe('(Eq(x - 1, 0) & Eq(y - 1, 0)) | (Eq(x + 1, 0) & Eq(y - 1, 0))');
  expect(String(factorSystemBool(P(['x**2 + 2*x + 1 - (x + 1)**2'])))).toBe('True');
  expect(String(factorSystemBool([1]))).toBe('False');
});

import * as sj from '../../src';
it('solves polynomial objects in the requested order, correcting SymPy biquadratic errata', () => {
  const examples = [['y**2 + x - 4', '2*y + 3*x - 7'], ['x**2 + y - 3', 'x - y - 4']];
  for (const eqs of examples) {
    const [a, b] = eqs.map((e) => sj.Poly.from(parse(e), [y, x]));
    const roots = sj.solveBiquadratic(a!, b!, [x, y]);
    expect(roots).toHaveLength(2);
    // SymPy 1.14's documented tuples mix the polynomial and options generator
    // orders. Verify the actual equations rather than repeating those outputs.
    for (const row of roots) for (const eq of eqs) expect(String(sj.simplify(sj.subs(parse(eq), [[x, row[0]!], [y, row[1]!]])))).toBe('0');
  }
  expect(sj.solveGeneric([sj.Poly.from(parse('x-y+5')), sj.Poly.from(parse('x+y-3'))], [x,y]).map((r) => r.map(String))).toEqual([['-1','4']]);
  expect(() => sj.solveBiquadratic(sj.Poly.from(x), sj.Poly.from(y), [x])).toThrow(RangeError);
  expect(() => sj.solveBiquadratic(sj.Poly.from(parse('x**3')), sj.Poly.from(y), [x,y])).toThrow(RangeError);
  // SymPy test_solve_biquadratic: a system with infinitely many solutions
  for (const [f, g] of [['x*y - y', 'x**2 - x'], ['x*y - x', 'y**2 - y']] as const) {
    expect(() => sj.solveBiquadratic(sj.Poly.from(parse(f), [x, y]), sj.Poly.from(parse(g), [x, y]), [x, y])).toThrow(sj.SolveFailed);
  }
  expect(sj.solveBiquadratic(sj.Poly.from(parse('x**2 + 1'), [x, y]), sj.Poly.from(parse('x**2 - 1'), [x, y]), [x, y])).toEqual([]);
});
it('preserves polynomial generators and coefficient domains while factoring systems', () => {
  const polys = P(['(a-1)*(x-2)', '(b-3)*(x-2)', 'c']).map((e) => sj.Poly.from(e, [x], {domain:'ZZ[a,b,c]'}));
  expect(sj.factorSystemPoly(polys).map((row) => row.map(String))).toEqual([
    ["Poly(x - 2, x, domain='ZZ[a,b,c]')", "Poly(c, x, domain='ZZ[a,b,c]')"],
    ["Poly(a - 1, x, domain='ZZ[a,b,c]')", "Poly(b - 3, x, domain='ZZ[a,b,c]')", "Poly(c, x, domain='ZZ[a,b,c]')"],
  ]);
  expect(sj.factorSystemPoly([])).toEqual([[]]);
  expect(() => sj.factorSystemPoly([sj.Poly.from(x,[x]), sj.Poly.from(y,[y])])).toThrow(TypeError);
  expect(() => sj.factorSystemPoly([sj.Poly.from(x,[x]), sj.Poly.from(x,[x],{domain:'QQ'})])).toThrow(TypeError);
});
it('omits unsolvable factors unless strict completeness is requested', async () => {
  const { UnsolvableFactorError } = await import('../../src');
  expect(solvePolySystem(P(['x**5-x+1']), [x])).toEqual([]);
  expect(show(solvePolySystem(P(['(x-1)*(x**5-x+1)', 'y**2-1']), [x, y]))).toBe('[[1, -1], [1, 1]]');
  expect(() => solvePolySystem(P(['x**5-x+1']), [x], { strict: true })).toThrow(UnsolvableFactorError);
  expect(show(solvePolySystem(P(['x**2-1']), [x], { strict: true }))).toBe('[[-1], [1]]');
});
it('factors systems over algebraic fields and independent function generators', () => {
  expect(show(factorSystem(P(['x**2+1','y**2+1']), [], { gaussian: true }))).toBe('[[x + I, y + I], [x + I, y - I], [x - I, y + I], [x - I, y - I]]');
  expect(show(factorSystem(P(['x**2-2']), [], { extension: parse('sqrt(2)') }))).toBe('[[x + sqrt(2)], [x - sqrt(2)]]');
  expect(show(factorSystemCond(P(['x**2+1']), [], { domain: 'QQ_I' }))).toBe('[[x + I], [x - I]]');
  expect(show(factorSystem(P(['sin(x)**2+cos(x)**2-1', 'x'])))).toBe('[[x, sin(x)**2 + cos(x)**2 - 1]]');
});

it('factors polynomial systems in their coefficient domain', () => {
  const polynomial = Poly.from(parse('x**2 + 1'), [x], { domain: 'QQ_I' });
  expect(factorSystemPoly([polynomial]).map((row) => row.map(String))).toEqual([
    ["Poly(x + I, x, domain='QQ_I')"], ["Poly(x - I, x, domain='QQ_I')"],
  ]);
});

it('factors symbolic parameters in composite coefficient domains', () => {
  const f = P(['a*(x - 1)*(x + 1)', 'b*(x - 1)*(x + 1)']);
  expect(show(factorSystemCond(f, [x], { domain: 'ZZ[a,b]' }))).toBe('[[x + 1], [x - 1], [a, b]]');
});

it('distinguishes a ground basis from a polynomial without radical roots', () => {
  const options = { distinguishInconsistent: true } as const;
  expect(solvePolySystem(P(['y-x', 'y-x-1']), [x, y], options)).toBe(NoMatch);
  expect(solvePolySystem(P(['x**5-x+1']), [x], options)).toEqual([]);
});

it('reads polynomial options and enforces strict radical solutions', () => {
  const [x] = symbols('x');
  expect(sj.solveGeneric([x.sub(1)], new Map([['gens', [x]]])).map((row) => row.map(String))).toEqual([['1']]);
  const y = sj.symbol('y');
  const equation = sj.Poly.from(x, [x, y]);
  expect(() => sj.solveBiquadratic(equation, equation, [x, y])).toThrow(sj.SolveFailed);
  const opts = new Map<string, unknown>([['gens', [x]], ['domain', sj.ZZ]]);
  expect(() => sj.solveGeneric([parse('x**5-x+1')], opts, { strict: true })).toThrow(sj.UnsolvableFactorError);
});
