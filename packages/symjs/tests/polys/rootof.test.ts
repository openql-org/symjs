// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/polys/rootof.ts: CRootOf; expected values from SymPy 1.14.

import { describe, expect, it, vi } from 'vitest';
import * as sj from '../../src';
import { evalf, parse, Poly, rootOf, solve, symbols } from '../../src';

import rootRefs from './rootof.references.json';
import ciRefs from './rootisolation.references.json';

const [x] = symbols('x');
const P = (s: string) => Poly.from(parse(s), [x]);

describe('CRootOf', () => {
  const f = parse('x**3 - x - 1');
  it('caches the root values of a polynomial and drops the oldest beyond the limit', () => {
    const g = parse('x**5 - x - 7');
    const v = new sj.CRootOf(g, 0).numericValue(15);
    // the same nroots result serves every index of the polynomial
    expect(new sj.CRootOf(g, 0).numericValue(15)).toBe(v);
    expect(String(new sj.CRootOf(g, 4).numericValue(15))).toBe('0.407853675209471 + 1.44155543108039*I');
    for (let k = 0; k <= sj.CRootOf.rootValuesLimit; k++) new sj.CRootOf(parse(`x - ${k}`), 0).numericValue(15);
    // recomputed after eviction: equal, not the same object
    const w = new sj.CRootOf(g, 0).numericValue(15);
    expect(w).not.toBe(v);
    expect(String(w)).toBe(String(v));
  });
  it('evaluates a real root to 1000 digits', () => {
    // mpmath 1.3.0: findroot(4*t**3 - 2*t - 1) to 1000 digits
    const value = String(new sj.CRootOf(parse('4*x**3 - 2*x - 1'), 0).evalf(1000));
    expect(value.slice(0, 32)).toBe('0.884646177119315707620204732167');
    expect(value.slice(-30)).toBe('462533526717851269709146195461');
  });
  it('indices, printing and values', () => {
    const r = sj.rootof(f, 0);
    expect(String(r)).toBe('CRootOf(x**3 - x - 1, 0)');
    expect(sj.latex(r)).toBe('\\operatorname{CRootOf} {\\left(x^{3} - x - 1, 0\\right)}');
    expect(String(sj.rootof(f, -1))).toBe('CRootOf(x**3 - x - 1, 2)');
    expect(String(sj.rootof(sj.Poly.from(f, [x]), 1))).toBe('CRootOf(x**3 - x - 1, 1)');
    // SymPy raises IndexError: root index out of [-3, 2] range, got 3
    expect(() => sj.rootof(f, 3)).toThrow(RangeError);
    expect(() => sj.rootof(f, -4)).toThrow(RangeError);
    expect(String(r.evalf(20))).toBe('1.3247179572447460260');
    expect(String(sj.rootof(f, 1).evalf(15))).toBe('-0.662358978622373 - 0.562279512062301*I');
    expect(String(sj.rootof(f, 2).evalf(15))).toBe('-0.662358978622373 + 0.562279512062301*I');
    const c = new sj.CRootOf(f, sj.Rational.of(1n));
    expect(c.index).toBe(1);
    expect(c.isRealRoot).toBe(false);
    expect(new sj.CRootOf(f, 0).isRealRoot).toBe(true);
    // the root 0 of x**3 - x: CRootOf(x**3 - x, 1).is_real -> True
    expect(new sj.CRootOf(parse('x**3 - x'), 1).isRealRoot).toBe(true);
    // SymPy CRootOf.is_real, and exp(c*log(y)) = y**c for a real root c (exp.eval: c is comparable)
    expect([new sj.CRootOf(f, 0).isRealSelf(), c.isRealSelf(), sj.isReal(new sj.CRootOf(f, 0))]).toEqual([true, false, true]);
    const y = sj.symbols('y')[0] as sj.Sym;
    expect(String(sj.exp(sj.mul(new sj.CRootOf(f, 0), sj.log(y))))).toBe('y**CRootOf(x**3 - x - 1, 0)');
    expect(String(sj.exp(sj.mul(c, sj.log(y))))).toBe('exp(log(y)*CRootOf(x**3 - x - 1, 1))');
    expect(String(sj.exp(sj.mul(sj.re(c), sj.log(y))))).toBe('y**re(CRootOf(x**3 - x - 1, 1))');
    expect(String(c.gen)).toBe('x');
    expect(String(c.poly)).toBe('x**3 - x - 1');
    expect(String(c.withArgs([f, sj.Rational.of(2n)]))).toBe('CRootOf(x**3 - x - 1, 2)');
    expect(() => c.withArgs([f, x])).toThrow('CRootOf index is not a Rational');
  });
});

describe('CRootOf', () => {
  it('all_roots and real_roots order', () => {
    expect(P('x**5 + x + 1').allRoots().map(String)).toEqual([
      'CRootOf(x**3 - x**2 + 1, 0)',
      '-1/2 - sqrt(3)*I/2',
      '-1/2 + sqrt(3)*I/2',
      'CRootOf(x**3 - x**2 + 1, 1)',
      'CRootOf(x**3 - x**2 + 1, 2)',
    ]);
    expect(P('(x**2 - 2)*(x**3 + x + 1)').realRoots().map(String)).toEqual(['-sqrt(2)', 'CRootOf(x**3 + x + 1, 0)', 'sqrt(2)']);
  });
  it('numeric values', () => {
    expect(String(evalf(rootOf(parse('x**3 + x + 1'), 0), 30))).toBe('-0.682327803828019327369483739711');
    expect(String(evalf(rootOf(parse('x**3 + x + 1'), 1)))).toBe('0.34116390191401 - 1.16154139999725*I');
  });
  it('solve falls back to CRootOf', () => {
    expect(solve(parse('x**5 - x - 1'), x).map(String)).toEqual([0, 1, 2, 3, 4].map((i) => `CRootOf(x**5 - x - 1, ${i})`));
    expect(solve(parse('x**3 - x + 1'), x, { cubics: false }).map(String)).toEqual([0, 1, 2].map((i) => `CRootOf(x**3 - x + 1, ${i})`));
  });
  it('keeps the defining polynomial intact when substituting a bound generator', () => {
    const r = rootOf(parse('x**5 - x - 1'), 0);
    expect(r.subs(x, 2)).toBe(r);
    expect(r.subs(new sj.Sym('y'), 2)).toBe(r);
    expect(String(r.subs(r, 2))).toBe('2');
  });
});


describe('evaluated indexed-root constructors', () => {
  for (const row of rootRefs) it(`${row.poly}, radicals=${row.radicals}`, () => {
    expect(row.roots.map((_,i) => String(sj.CRootOf(parse(row.poly),i,{radicals:row.radicals})))).toEqual(row.roots);
  });
  it('keeps raw nodes available and validates evaluated constructors', () => {
    expect(String(sj.ComplexRootOf(parse('x**2-3'),0))).toBe('CRootOf(x**2 - 3, 0)');
    expect(String(sj.RootOf(parse('x**2-3'),0))).toBe('-sqrt(3)');
    expect(String(sj.rootof(parse('x**3-2'),sj.Rational.of(0)))).toBe('2**(1/3)');
    expect(String(sj.rootof(parse('x**2-2.0'),0))).toBe('-sqrt(2)');
    expect(() => sj.CRootOf(parse('x*y+1'),0)).toThrow(sj.PolynomialError);
    expect(() => sj.CRootOf(parse('sin(x)+1'),0)).toThrow(sj.PolynomialError);
    expect(() => sj.CRootOf(Poly.from(1,[x]),0)).toThrow(sj.PolynomialError);
    expect(() => sj.CRootOf(parse('x**2-3'),sj.Rational.of(1,2))).toThrow(RangeError);
    const r = new sj.CRootOf(parse('x**3-x-1'),0);
    expect([...sj.freeSymbols(r)]).toEqual([]);
    expect([...sj.freeSymbols(sj.add(r,x))].map(String)).toEqual(['x']);
    // SymPy gives 1 + r + r**2; compare the exact expression, independent of term order.
    expect(sj.QQ.algebraicField(r).toSympy(sj.QQ.algebraicField(r).new([1,1,1])).equals(sj.add(1,r,sj.pow(r,2)))).toBe(true);
    expect(String(r.evalApprox(2))).toBe('1.3');
    expect(String(r.evalApprox(sj.Rational.of(2)))).toBe('1.3');
    const cached = r.numericValue(15);
    sj.CRootOf.clearCache();
    expect(r.numericValue(15)).not.toBe(cached);
  });
  it('refines certified real intervals to rational approximations', () => {
    sj.CRootOf.clearCache();
    const r=new sj.CRootOf(parse('x**3-x-1'),0);
    expect(String(r.evalRational(undefined,undefined,{n:2}))).toBe('23869/18018');
    const a = r.evalRational(sj.Rational.of(1,10000));
    expect(Math.abs(a.toNumber()-r.evalApprox(15).toNumber())).toBeLessThan(1e-4);
    expect(() => r.evalRational(-1)).toThrow(RangeError);
    expect(() => r.evalRational(x)).toThrow(RangeError);
    expect(() => r.evalRational(undefined,undefined,{n:-1})).toThrow(RangeError);
    // imaginary roots: SymPy refines the imaginary part only (CRootOf(x**2 + 1, i).eval_rational)
    expect(String(new sj.CRootOf(parse('x**2+1'),0).evalRational())).toBe('-288230376151711743*I/288230376151711744');
    expect(String(new sj.CRootOf(parse('x**2+1'),1).evalRational(new sj.Float(1e-3)))).toBe('2047*I/2048');
  });
});


it('handles signed roots, decimal tolerances, default precision and exact intervals', () => {
  // Values independently generated by SymPy 1.14 CRootOf.eval_rational after clear_cache.
  sj.CRootOf.clearCache();
  expect(String(new sj.CRootOf(parse('x**2-2'), 0).evalRational(undefined, undefined, { n: sj.Rational.of(2) }))).toBe('-33461/23660');
  expect(String(new sj.CRootOf(parse('x**3-x-1'), 0).evalRational(new sj.Float(0.01)))).toBe('271/204');
  sj.CRootOf.clearCache();
  expect(String(new sj.CRootOf(parse('x**3-x-1'), 0).evalRational())).toBe('795896198939712001/600804265230223300');
  // Evaluating CRootOf(x, 0) gives 0 in SymPy; the raw AST node can refine its exact interval too.
  expect(new sj.CRootOf(x, 0).evalRational().equals(0)).toBe(true);
});

// Non-real roots: references from SymPy 1.14.0 (tools/sympy-reference/generators/gen_rootisolation.py).
describe('CRootOf of non-real roots (SymPy references)', () => {
  const tol = (v: string | null) => (v === null ? undefined : v.includes('.') || v.includes('e') ? new sj.Float(Number(v)) : parse(v));
  it.each(ciRefs.eval_rational.map((c) => [c.f, c.i, c.calls, c.results] as const))('eval_rational of CRootOf(%s, %i)', (f, i, calls, results) => {
    sj.CRootOf.clearCache();
    const r = new sj.CRootOf(parse(f), i);
    const got = calls.map((c) => {
      const [dx, dy, n] = [c[0] ?? null, c[1] ?? null, c[2] ?? 15] as [string | null, string | null, number];
      return String(r.evalRational(tol(dx), tol(dy), { n }));
    });
    expect(got).toEqual(results);
  });
  it.each(ciRefs.evalf.map((c) => [c.f, c.values] as const))('evalf of the roots of %s', (f, values) => {
    sj.CRootOf.clearCache();
    expect(values.map((_, i) => String(evalf(new sj.CRootOf(parse(f), i), 15)))).toEqual(values);
  });
  it.each(ciRefs.all_roots.map((c) => [c.f, c.radicals, c.crootof, c.real] as const))('all_roots of %s', (f, radicals, crootof, real) => {
    sj.CRootOf.clearCache();
    expect(P(f).allRoots().map(String)).toEqual(radicals);
    expect(P(f).allRoots({ radicals: false }).map(String)).toEqual(crootof);
    expect(P(f).realRoots({ radicals: false }).map(String)).toEqual(real);
  });
  it('a negative leading coefficient', () => {
    sj.CRootOf.clearCache();
    // SymPy normalizes the polynomial (CRootOf(-x**3 - 10*x - 1, 1) is CRootOf(x**3 + 10*x + 1, 1)); the raw node shares its rectangles
    expect(String(new sj.CRootOf(parse('-x**3 - 10*x - 1'), 1).evalRational(parse('1/10')))).toBe('15/256 - 805*I/256');
  });
  it('the cached rectangle is reused and cleared', () => {
    sj.CRootOf.clearCache();
    const t = new sj.CRootOf(parse('x**3 + 10*x + 1'), 1);
    expect(String(t.evalRational(parse('1/10000')))).toBe('6545/131072 - 414645*I/131072');
    // a coarser tolerance keeps the finer rectangle
    expect(String(t.evalRational(parse('1/10')))).toBe('6545/131072 - 414645*I/131072');
    sj.CRootOf.clearCache();
    expect(String(t.evalRational(parse('1/10')))).toBe('15/256 - 805*I/256');
  });
});

import continuationRefs from './continuation.references.json';
for(const row of continuationRefs.roots) it(`preprocesses and orders exact indexed roots: ${row.expr}`,()=>{
  const f=parse(row.expr);
  expect(row.roots.map((_,i)=>String(rootOf(f,i,{radicals:false})))).toEqual(row.roots);
});

import * as nrootsModule from '../../src/polys/nroots';
it('increases approximation precision until a unique complex root lies in the certified rectangle',()=>{
  sj.CRootOf.clearCache();
  const spy=vi.spyOn(nrootsModule,'nroots').mockImplementationOnce(()=>[sj.S.Zero]);
  try {
    const r=new sj.CRootOf(parse('x**3-x-1'),1);
    expect(String(r.numericValue(15))).toBe('-0.662358978622373 - 0.562279512062301*I');
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
  } finally {spy.mockRestore();sj.CRootOf.clearCache();}
});

it('reports indexed-root properties and symbolic-binomial roots', () => {
  const x = new sj.Sym('x');
  const real = new sj.CRootOf(sj.parse('x**3+x+1'), 0);
  expect(real.isNumber && real.isAlgebraic).toBe(true);
  expect(real.isImaginary).toBe(false);
  expect(new sj.CRootOf(sj.parse('x**2+1'), 0).isImaginary).toBe(true);
  expect(sj.CRootOf.realRoots(sj.Poly.from(sj.parse('x**2-1'), [x])).map(String)).toEqual(['-1', '1']);
  expect(String(sj.rootof(sj.Poly.from(sj.parse('x**2-y'), [x]), -1))).toBe('sqrt(y)');
  expect(String(sj.rootof(sj.Poly.from(sj.parse('y*(x**3+x+2)'), [x]), 0))).toBe('-1');
  expect(() => sj.rootof(sj.parse('x**3-x+I'), 0)).toThrow(sj.NotImplementedError);
  expect(() => sj.CRootOf(sj.Poly.from(sj.parse('x**3+a*x+1'), [x]), 0)).toThrow(sj.NotImplementedError);
  const poly = sj.Poly.from(sj.parse('x**3+x+1'), [x]);
  const error = new RangeError('root isolation precision exhausted');
  const allRoots = vi.spyOn(poly, 'allRoots').mockImplementation(() => { throw error; });
  try {
    expect(() => sj.CRootOf(poly, 0)).toThrow(error);
  } finally {
    allRoots.mockRestore();
  }
});

import * as logicModule from '../../src/core/logic';
import * as publicModule from '../../src/core/public';
it('decides Eq of a root and a number (SymPy _eval_is_eq)', () => {
  sj.CRootOf.clearCache();
  const [x] = symbols('x');
  const eq = parse('x**3 + x + 3');
  const [r0, r1, r2] = [new sj.CRootOf(eq, 0), new sj.CRootOf(eq, 1), new sj.CRootOf(eq, 2)];
  const s = parse('-(81/2 + 3*sqrt(741)/2)**(1/3)/3 + (81/2 + 3*sqrt(741)/2)**(-1/3)');
  expect([sj.Eq(r2, r1), sj.Eq(r2, 0), sj.Eq(r2, sj.oo), sj.Eq(r2, sj.I), sj.Eq(r2, s)]).toEqual(Array(5).fill(sj.S.false));
  expect(sj.Eq(r0, s)).toBe(sj.S.true);
  expect(sj.Ne(r0, s)).toBe(sj.S.false);
  expect(sj.Eq(s, r0)).toBe(sj.S.true);
  expect(r2.evalIsEq(r2)).toBe(true);
  expect(r2.evalIsEq(x)).toBe('unknown');
  expect(String(sj.Eq(r2, x))).toBe('Eq(CRootOf(x**3 + x + 3, 2), x)');
  const i0 = new sj.CRootOf(parse('x**2 + 1'), 0);
  expect([sj.Eq(i0, parse('-I')), sj.Eq(i0, sj.I)]).toEqual([sj.S.true, sj.S.false]);
  const q = parse('x**2 - 2');
  expect([sj.Eq(new sj.CRootOf(q, 1), parse('sqrt(2)')), sj.Eq(new sj.CRootOf(q, 0), parse('sqrt(2)'))]).toEqual([sj.S.true, sj.S.false]);
  // undecided comparisons with the isolating interval, and a number of unknown realness
  const spy = vi.spyOn(logicModule, 'rel').mockImplementation((op, a, b) => new sj.Rel(op, sj.sympify(a), sj.sympify(b)));
  try {
    expect(new sj.CRootOf(q, 1).evalIsEq(parse('sqrt(2)'))).toBe('unknown');
    expect(i0.evalIsEq(parse('-I'))).toBe('unknown');
  } finally { spy.mockRestore(); }
  const real = vi.spyOn(publicModule, 'isImaginary').mockReturnValue('unknown');
  try {
    expect(new sj.CRootOf(q, 1).evalIsEq(parse('sqrt(2)'))).toBe(true);
  } finally { real.mockRestore(); }
  // an equality without a root is left to the other relational rules
  expect(sj.Eq(parse('sqrt(2)'), parse('sqrt(3)'))).toBe(sj.S.false);
  sj.CRootOf.clearCache();
});

describe('eval_rational keeps the refinement state of a real root (SymPy test_eval_approx_relative)', () => {
  it('continues the continued fraction refinement of the stored interval', () => {
    sj.CRootOf.clearCache();
    const t = [0, 1, 2].map((i) => new sj.CRootOf(parse('x**3 + 10*x + 1'), i));
    const run = (f: (r: sj.CRootOf) => sj.Expr): string[] => t.map((r) => sj.sstr(f(r)));
    expect(run((r) => r.evalRational(new sj.Float(0.1)))).toEqual(['-21/220', '15/256 - 805*I/256', '15/256 + 805*I/256']);
    expect(run((r) => r.evalRational(new sj.Float(0.1), new sj.Float(0.0001)))[0]).toBe('-21/220');
    expect(run((r) => r.evalRational(new sj.Float(0.0001), new sj.Float(0.0001)))[0]).toBe('-2001/20020');
    expect(run((r) => r.evalRational(undefined, undefined, { n: 2 }))).toEqual(['-202201/2024022', '104755/2097152 - 6634255*I/2097152', '104755/2097152 + 6634255*I/2097152']);
    expect(run((r) => r.evalRational(undefined, undefined, { n: 3 }))[0]).toBe('-202201/2024022');
  });
  it('returns an exact rational root at once', () => {
    expect(sj.sstr(new sj.CRootOf(parse('x**3 - x'), 1).evalRational())).toBe('0');
  });
});

describe('conjugate of CRootOf (SymPy ComplexRootOf._eval_conjugate)', () => {
  it('pairs the nonreal roots and keeps the real ones', () => {
    const f = parse('x**6 - x + 1');
    const rs = Poly.from(f).allRoots();
    expect(rs.map((r) => sj.str(sj.conjugate(r)))).toEqual([1, 0, 3, 2, 5, 4].map((i) => `CRootOf(x**6 - x + 1, ${i})`));
    const real = rootOf(parse('x**3 - x - 1'), 0);
    expect(sj.conjugate(real)).toBe(real);
  });
});

it('countImaginaryRoots needs a nonzero univariate polynomial over ZZ or QQ', () => {
  const [x, y] = symbols('x y');
  for (const p of [Poly.from(parse('x*y + 1'), [x, y]), Poly.from(parse('x**2 + 1.5'), [x]), Poly.from(sj.Rational.of(0), [x])]) {
    expect(() => sj.countImaginaryRoots(p)).toThrow(sj.DomainError);
  }
});
