// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Expected values from SymPy 1.14.0 (sympy.polys.constructor doctests and tests/test_constructor.py).

import { describe, expect, it } from 'vitest';
import { Float, I, Rational, Sym, parseExpr as P, sin, sqrt } from '../../src/index';
import { constructDomain } from '../../src/polys/constructor';

const [x, y] = [new Sym('x'), new Sym('y')];
const repr = (v: unknown): string => (Array.isArray(v) ? `[${v.map(repr).join(', ')}]` : typeof v === 'object' && v !== null && 'repr' in v && typeof v.repr === 'function' ? String(v.repr()) : String(v));
const cd = (...a: Parameters<typeof constructDomain>): string => {
  const [d, e] = constructDomain(...a);
  return `(${String(d)}, ${repr(e)})`;
};

describe('constructDomain', () => {
  it('SymPy doctests', () => {
    expect(cd([Rational.of(1n, 2n), Rational.of(3n, 4n)])).toBe('(QQ, [MPQ(1,2), MPQ(3,4)])');
    expect(cd([P('2*x + 1'), Rational.of(3n, 4n)])).toBe('(QQ[x], [2*x + 1, 3/4])');
    expect(cd([P('2*x + 1'), y])).toBe('(ZZ[x,y], [2*x + 1, y])');
    expect(cd([P('y/x'), P('x/(1 - y)')])).toBe('(ZZ(x,y), [y/x, -x/(y - 1)])');
    expect(cd([sqrt(2)])).toBe('(EX, [EX(sqrt(2))])');
  });
  it('numeric, Gaussian and algebraic domains', () => {
    expect(cd([new Float(1.5), 2])).toBe('(RR, [1.50000000000000, 2.00000000000000])');
    expect(cd([I, 2])).toBe('(ZZ_I, [ZZ_I(0, 1), ZZ_I(2, 0)])');
    expect(cd([1, 2])).toBe('(ZZ, [1, 2])');
    expect([cd([2], { field: true }), cd([I], { field: true }), cd([sqrt(2), P('2*sqrt(2)')], { extension: true })]).toEqual(['(QQ, [MPQ(2,1)])', '(QQ_I, [QQ_I(0, 1)])', '(QQ<sqrt(2)>, [ANP([MPQ(1,1), MPQ(0,1)], [MPQ(1,1), MPQ(0,1), MPQ(-2,1)], QQ), ANP([MPQ(2,1), MPQ(0,1)], [MPQ(1,1), MPQ(0,1), MPQ(-2,1)], QQ)])']);
    expect(cd([P('I/2')])).toBe('(QQ_I, [QQ_I(0, 1/2)])');
    expect(cd([P('1.5*I')])).toBe("(CC, [mpc(real='0.0', imag='1.5')])");
    expect(cd([P('1.0 + I'), P('2.0 + 3.0*I')])).toBe("(CC, [mpc(real='1.0', imag='1.0'), mpc(real='2.0', imag='3.0')])");
    expect(cd([P('1 + 2*I'), 2], { field: true })).toBe('(QQ_I, [QQ_I(1, 2), QQ_I(2, 0)])');
    expect(cd([sqrt(2), 1], { extension: true })).toBe('(QQ<sqrt(2)>, [ANP([MPQ(1,1), MPQ(0,1)], [MPQ(1,1), MPQ(0,1), MPQ(-2,1)], QQ), ANP([MPQ(1,1)], [MPQ(1,1), MPQ(0,1), MPQ(-2,1)], QQ)])');
    expect(cd([P('sqrt(2)*(1 + sqrt(3))')], { extension: true })).toBe('(QQ<sqrt(2) + sqrt(3)>, [ANP([MPQ(1,2), MPQ(1,2), MPQ(-9,2), MPQ(-5,2)], [MPQ(1,1), MPQ(0,1), MPQ(-10,1), MPQ(0,1), MPQ(1,1)], QQ)])');
    expect(cd([sqrt(2), new Float(1.5)], { extension: true })).toBe('(EX, [EX(sqrt(2)), EX(1.50000000000000)])');
    expect(cd([new Float(1.5), sqrt(2)], { extension: true })).toBe('(EX, [EX(1.50000000000000), EX(sqrt(2))])');
    expect(cd([P('x**sqrt(2)')], { extension: true })).toBe('(EX, [EX(x**(sqrt(2)))])');
  });
  it('composite domains', () => {
    expect(cd(P('2*x'))).toBe('(ZZ[x], 2*x)');
    expect(cd([x], { extension: true })).toBe('(ZZ[x], [x])');
    expect(cd([x, P('y/2')], { field: true })).toBe('(ZZ(x,y), [x, y/2])');
    expect(cd([x, P('1.5*y')])).toBe('(RR[x,y], [x, 1.5*y])');
    expect(cd([P('I*x')])).toBe('(ZZ_I[x], [I*x])');
    expect(cd([x, P('x + sqrt(2)')])).toBe('(EX, [EX(x), EX(x + sqrt(2))])');
    expect(cd([x, P('sin(x)')])).toBe('(EX, [EX(x), EX(sin(x))])');
    expect(cd([sin(x)])).toBe('(EX, [EX(sin(x))])');
    expect(cd([P('x/2'), x], { composite: false })).toBe('(EX, [EX(x/2), EX(x)])');
    expect(cd([P('x/2'), x], { composite: true })).toBe('(QQ[x], [x/2, x])');
    expect(cd([P('x*y'), P('x**2')], { composite: true })).toBe('(ZZ[x,y], [x*y, x**2])');
  });
});

import { CRootOf, cos, pi, mul } from '../../src';
it('recognizes indexed and trigonometric algebraic coefficients in automatic extensions',()=>{
  const r=CRootOf(P('x**3-x-1'),0),a=cos(mul(pi,Rational.of(1,7)));
  expect(String(constructDomain([r],{extension:true})[0])).toContain('QQ<CRootOf');
  expect(String(constructDomain([a],{extension:true})[0])).toContain('QQ<');
});

it('constructs polynomial and fraction domains over Gaussian and complex coefficients', () => {
  for (const [expressions, name] of [
    [['2*x', 'I'], 'ZZ_I[x]'],
    [['2*x', 'I*y'], 'ZZ_I[x,y]'],
    [['x/2', 'I'], 'QQ_I[x]'],
    [['I*x/2', '1'], 'QQ_I[x]'],
    [['I*x/2', '3.5'], 'CC[x]'],
    [['3.5*x', 'I'], 'CC[x]'],
    [['x/2', '3.5*I*y'], 'CC[x,y]'],
    [['I*x', '1/y'], 'ZZ_I(x,y)'],
    [['I*x/2', '1/y'], 'ZZ_I(x,y)'],
  ] as const) {
    const es = expressions.map(P);
    const [domain, values] = constructDomain(es);
    expect(String(domain)).toBe(name);
    expect(Array.isArray(values)).toBe(true);
    if (!Array.isArray(values)) throw new TypeError('expected coefficient list');
    values.forEach((value, i) => expect(domain.toSympy(value).sub(es[i] ?? 0).expand().equals(0)).toBe(true));
  }
});

import { Poly, polyConstructionHooks } from '../../src/polys/sympoly';
import { ZZ, QQ } from '../../src/polys/domains';
import { AlgebraicField } from '../../src/polys/domains/algebraicfield';
it('registers common domain inference for polynomial construction', () => {
  const infer = polyConstructionHooks.domain;
  const algebraic = polyConstructionHooks.algebraic;
  if (infer === undefined || algebraic === undefined) throw new TypeError('missing polynomial construction hooks');
  expect(String(infer([P('1/2')], { pure: true }))).toBe('QQ');
  expect(String(infer([sqrt(2)], { extension: true }))).toBe('QQ<sqrt(2)>');
  expect(infer([P('1')], { domain: ZZ })).toBe(ZZ);
  const field = new AlgebraicField(QQ, sqrt(2));
  const data = algebraic(field);
  expect(data.generator.equals(sqrt(2))).toBe(true);
  expect(data.minpoly.degree()).toBe(2);
  expect(data.coefficients(P('1 + sqrt(2)')).map(String)).toEqual(['1', '1']);
  expect(algebraic(ZZ).coefficients(I).map(String)).toEqual(['1', '0']);
  expect(Poly.from(P('x + sqrt(2)'), [x], { extension: true }).domain).toBe('QQ<sqrt(2)>');
});

it('constructs algebraic fields of complex roots of unity', () => {
  const w = P('exp(-2*I*pi/3)');
  const [domain, coefficients] = constructDomain([P('exp(2*I*pi/3)'), w, 1], { extension: true });
  expect(String(domain)).toBe('QQ<exp(-2*I*pi/3)>');
  expect(repr(coefficients)).toBe('[ANP([MPQ(-1,1), MPQ(-1,1)], [MPQ(1,1), MPQ(1,1), MPQ(1,1)], QQ), ANP([MPQ(1,1), MPQ(0,1)], [MPQ(1,1), MPQ(1,1), MPQ(1,1)], QQ), ANP([MPQ(1,1)], [MPQ(1,1), MPQ(1,1), MPQ(1,1)], QQ)]');
  expect(String(constructDomain([P('exp(x)')], { extension: true })[0])).toBe('EX');
});

describe('composite domains of sums of fractions (SymPy _construct_composite: as_numer_denom)', () => {
  it('finds a fraction field and cancels the Poly coefficients', () => {
    const a = new Sym('a'), b = new Sym('b'), c = new Sym('c'), x = new Sym('x');
    expect(String(constructDomain([P('a/(a+b) + b/(a+b)'), P('1')])[0])).toBe('ZZ(a,b)');
    const p = Poly.from(P('x**2 + (2*a*b/(a+b) + a*c/(a+b))*x + 1'), [x]);
    expect(p.domain).toBe('ZZ(a,b,c)');
    expect(String(p.coeffs()[1])).toBe('(2*a*b + a*c)/(a + b)');
    expect(Poly.from(P('x**2 + a*x/(a+b) + b*x/(a+b)'), [x]).coeffs().map(String)).toEqual(['1', '1']);
    expect(Poly.from(P('x + sin(a)/(a+b)'), [x]).domain).toBe('EX');
    expect(Poly.from(P('x + a/(2*(a+b))'), [x]).domain).toBe('ZZ(a,b)');
    const q = Poly.from(P('a/2*x + 1/(a+b)'), [x]);
    expect([q.domain, q.coeffs().map(String).join(' ; ')]).toEqual(['ZZ(a,b)', 'a/2 ; 1/(a + b)']);
    expect([a, b, c].length).toBe(3);
  });
});
