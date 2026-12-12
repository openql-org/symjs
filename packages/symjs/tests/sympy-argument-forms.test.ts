// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// SymPy's argument forms across the API: the generators and unknowns of the polynomial and solver
// functions as separate arguments (SymPy's *gens and *symbols), and optional generators. Expected
// values are SymPy 1.14's.

import { describe, expect, it } from 'vitest';
import * as sj from '../src';

const [x, y, z, a, b] = sj.symbols('x y z a b');
const { ex } = sj;
const s = (v: unknown): string => sj.sstr(v as never);

describe('generators as separate arguments', () => {
  it('polynomial functions', () => {
    expect(s(sj.factor(ex`x**2*y - y`, x))).toBe('y*(x - 1)*(x + 1)');
    expect(s(sj.factor(ex`x**2*y - y`, x, { deep: true }))).toBe('y*(x - 1)*(x + 1)');
    expect(s(sj.div(ex`x**2 + y`, ex`x + 1`, x))).toBe('[x - 1, y + 1]');
    expect(s(sj.factorList(ex`2*x**2*y - 2*y`, x))).toBe('[2*y, [[x - 1, 1], [x + 1, 1]]]');
    expect(s(sj.polyFromExpr(ex`x*y + 1`, x)[0])).toBe("Poly(y*x + 1, x, domain='ZZ[y]')");
    expect(s(sj.parallelPolyFromExpr([ex`x*y + 1`, ex`x`], x)[0])).toBe("[Poly(y*x + 1, x, domain='ZZ[y]'), Poly(x, x, domain='ZZ[y]')]");
    expect(s(sj.symmetrize(ex`x**2 + y**2`, x, y))).toBe('[s1**2 - 2*s2, 0, [[s1, x + y], [s2, x*y]]]');
    expect(s(sj.collectConst(ex`2*x + 2*y`, sj.rational(2)))).toBe('2*(x + y)');
  });
  it('Gröbner bases with the order as an option', () => {
    const F = [ex`x*y - 2*y`, ex`-x**2 + 2*y**2`];
    expect(s(sj.groebner(F, x, y).exprs)).toBe('[x**2 - 2*y**2, x*y - 2*y, y**3 - 2*y]');
    expect(s(sj.groebner(F, x, y, { order: 'grevlex' }).exprs)).toBe('[y**3 - 2*y, x**2 - 2*y**2, x*y - 2*y]');
    expect(s(sj.groebner(F, [x, y], 'grevlex').exprs)).toBe('[y**3 - 2*y, x**2 - 2*y**2, x*y - 2*y]');
    expect(s(sj.reduced(ex`2*x**4 - x**2 + y**3 + y**2`, [ex`x**3 - x`, ex`y**3 - y`], x, y))).toBe('[[2*x, 1], x**2 + y**2 + y]');
    expect(sj.isZeroDimensional([ex`x**2 - 1`, ex`y - 1`], x, y)).toBe(true);
  });
  it('solvers', () => {
    expect(s(sj.nonlinsolve([ex`x**2 - 1`, ex`y - x`], x, y))).toBe('[[-1, -1], [1, 1]]');
    expect(s(sj.linearEqToMatrix([ex`x + y - 1`, ex`x - y`], x, y)[0])).toBe(s(sj.Matrix.of([[1, 1], [1, -1]])));
    expect(s(sj.solvePolySystem([ex`x**2 - y`, ex`x - 1`], x, y))).toBe('[[1, 1]]');
    expect(s(sj.solveTriangulated([ex`x**2 + y + z - 1`, ex`x + y**2 + z - 1`, ex`x + y + z**2 - 1`], x, y, z))).toBe('[[0, 0, 1], [0, 1, 0], [1, 0, 0]]');
    expect(s(sj.solveLinearSystem(sj.Matrix.of([[1, 4, 2], [-2, 1, 14]]), x, y))).toBe('{x: -6, y: 2}');
    expect(s(sj.solveUndeterminedCoeffs(ex`a*x + b - 2*x - 3`, [a, b], x))).toBe('[[2, 3]]');
    expect(s(sj.differentiateFinite(ex`x**2`, x).expand())).toBe('2*x');
  });
});

describe('gcd, lcm and cancel in the given generators (SymPy *gens)', () => {
  it('write the result as a polynomial in the generators', () => {
    expect(s(sj.gcd(ex`x*y**2 + x*y`, ex`x*y`, x))).toBe('x*y');
    expect(s(sj.lcm(ex`x*y**2 + x*y`, ex`x*y`, x))).toBe('x*(y**2 + y)');
    expect(s(sj.gcd(ex`x**2*y - y`, ex`x*y - y`, y))).toBe('y*(x - 1)');
    expect(s(sj.lcm(ex`x**2*y - y`, ex`x*y - y`, y))).toBe('y*(x**2 - 1)');
    expect(s(sj.lcm(ex`2*x**2*y + 2*x*y`, ex`4*x*y**2`, y))).toBe('y**2*(4*x**2 + 4*x)');
    expect(s(sj.lcm(ex`2*x**2*y + 2*x*y`, ex`4*x*y**2`, [x]))).toBe('4*x**2*y**2 + 4*x*y**2');
    expect(s(sj.gcd(ex`x**2 - 1`, ex`x - 1`, { domain: 'QQ' }))).toBe('x - 1');
    expect(s(sj.gcdList([ex`x*y`, ex`x**2*y`], x))).toBe('x*y');
    expect(s(sj.lcmList([ex`x*y**2 + x*y`, ex`x*y`], x))).toBe('x*(y**2 + y)');
  });
  it('cancel', () => {
    expect(s(sj.cancel(ex`(x**2*y**2 + 2*x*y**2 + y**2)/(x*y + y)`, y))).toBe('y*(x + 1)');
    expect(s(sj.cancel(ex`(x**2*y - y)/(x + 1)`, y))).toBe('y*(x - 1)');
    expect(s(sj.cancel(ex`(x**2*y - y)/(x + 1)`, x, y))).toBe('x*y - y');
    expect(s(sj.cancel(ex`(2*x*y + 2*y)/(4*y)`, x))).toBe('x/2 + 1/2');
    expect(s(sj.cancel(ex`(2*x + 2*y)/(x*y)`, y))).toBe('(2*x + 2*y)/(x*y)');
    // not a polynomial in the generator: unchanged
    expect(s(sj.cancel(ex`sin(x)/x + 1`, x))).toBe(s(sj.cancel(ex`sin(x)/x + 1`)));
  });
});

describe('optional generators and SymPy argument shapes', () => {
  it('finds the generator of a univariate polynomial', () => {
    expect(s(sj.roots(ex`x**2 - 1`))).toBe('{-1: 1, 1: 1}');
    expect(s(sj.roots(ex`x**2 - 1`, { multiple: true }))).toBe('[-1, 1]');
    expect(() => sj.roots(ex`x**2 - y`)).toThrow(sj.PolynomialError);
    expect(s(sj.resultant(ex`x**2 + 1`, ex`x - 2`))).toBe('5');
    expect(s(sj.discriminant(ex`x**2 + 3*x + 1`))).toBe('5');
  });
  it('imageset of a Lambda and a set', () => {
    expect(s(sj.imageset(sj.Lambda(x, ex`5 - 2*x`), sj.Integers))).toBe('ImageSet(Lambda(x, 2*x + 1), Integers)');
    expect(() => sj.imageset(sj.Lambda([x, y], ex`x + y`), sj.Integers)).toThrow(RangeError);
    const loose = sj.imageset as (...args: unknown[]) => unknown;
    expect(() => loose(x, sj.Integers)).toThrow(TypeError);
  });
});
