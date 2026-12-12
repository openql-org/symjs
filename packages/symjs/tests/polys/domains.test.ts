// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// Expected values from SymPy 1.14.0 (polys/domains, old_poly_ring, DMP, DMF).

import { afterEach, describe, expect, it } from 'vitest';
import { Float, Rational, Sym, parseExpr as P, sstr } from '../../src/index';
import { ExactQuotientFailed, NotImplementedError } from '../../src/core/errors';
import { CoercionFailed, DMF, DMP, EX, Expression, ExpressionDomain, FractionField, IntegerRing, PolynomialRing, QQ, RR, RationalField, RealField, ZZ, domainArith, domainNeg, gcdSettings, groundRational, groundToSympy, isDomainElement } from '../../src/polys/domains';
import { PythonMPQ } from '../../src/polys/domains/pythonrational';
import { toRational as exactFloat } from '../../src/numeric/mpf';
import '../../src/polys/domains/algebraicfield';

const x = new Sym('x');
const a = new Sym('a');
const b = new Sym('b');
const s = (e: Parameters<typeof sstr>[0]) => sstr(e);

describe('ground domains', () => {
  it('constructs fraction fields from coefficient-domain names or objects', () => {
    const named = new FractionField('QQ', [x]), supplied = new FractionField(QQ, [x]);
    expect(named.equals(supplied)).toBe(true);
    expect(named.domain).toBe(QQ);
    expect(s(named.fromSympy(P('(x+1)/2')))).toBe('x/2 + 1/2');
    expect(named.fromSympy(P('(x+1)/2')).equals(supplied.fromSympy(P('(x+1)/2')))).toBe(true);
  });
  it('names, fields and unification (SymPy unify)', () => {
    expect([ZZ, QQ, RR].map(String)).toEqual(['ZZ', 'QQ', 'RR']);
    expect(String(QQ.polyRing(a, b))).toBe('QQ[a,b]');
    expect(String(QQ.fracField(a))).toBe('QQ(a)');
    expect(String(ZZ.polyRing(a).getField())).toBe('ZZ(a)');
    expect(String(ZZ.fracField(a))).toBe('ZZ(a)');
    expect(String(QQ.polyRing(a).fracField(b))).toBe('QQ[a](b)');
    expect([ZZ.isField, QQ.isField, RR.isField, QQ.polyRing(a).isField]).toEqual([false, true, true, false]);
    expect(ZZ.getField()).toBe(QQ);
    expect(RR.getField()).toBe(RR);
    expect(QQ.fracField(a).getField().equals(QQ.fracField(a))).toBe(true);
    expect(ZZ.unify(ZZ)).toBe(ZZ);
    expect(ZZ.unify(QQ)).toBe(QQ);
    expect(RR.unify(QQ)).toBe(RR);
    expect(QQ.unify(ZZ)).toBe(QQ);
    expect(String(QQ.fracField(a).unify(RR))).toBe('RR(a)');
    expect(String(QQ.polyRing(a).unify(ZZ.polyRing(a, b)))).toBe('QQ[a,b]');
    expect(String(QQ.polyRing(a).unify(QQ.fracField(b)))).toBe('QQ(a,b)');
    expect(String(QQ.oldPolyRing(x, a))).toBe('QQ[x,a]'); // SymPy 1.14.0
    expect(() => QQ.oldPolyRing()).toThrow(NotImplementedError);
  });
  it('conversions (from_sympy)', () => {
    expect(s(ZZ.fromSympy(3))).toBe('3');
    expect(s(ZZ.fromSympy(new Float(2)))).toBe('2');
    expect(() => ZZ.fromSympy(Rational.of(1n, 2n))).toThrow(CoercionFailed);
    expect(() => ZZ.fromSympy(new Float(2.5))).toThrow(CoercionFailed);
    expect(s(QQ.fromSympy(new Float(1.4)))).toBe('7/5');
    expect(s(QQ.fromSympy(new Float(-1.4)))).toBe('-7/5');
    for (const value of [1e-30, 1 / 45035996273704]) {
      const f = new Float(value);
      expect(QQ.fromSympy(f)).toEqual(Rational.of(...exactFloat(f.mpf)));
    }
    expect(() => QQ.fromSympy(P('sqrt(2)'))).toThrow(CoercionFailed);
    expect(s(RR.fromSympy(Rational.of(1n, 4n)))).toBe('0.250000000000000');
    expect(s(RR.fromSympy(P('pi')))).toBe('3.14159265358979');
    expect(s(RR.fromSympy(Float.fromPrec(1.5, 80)))).toBe('1.50000000000000');
    expect(() => RR.fromSympy(x)).toThrow(CoercionFailed);
    expect(() => RR.fromSympy(P('I'))).toThrow(CoercionFailed);
    const F = QQ.fracField(a);
    expect(s(F.fromSympy(P('(a**2 - 1)/(a + 1)')))).toBe('a - 1');
    expect(() => F.fromSympy(P('sin(a)'))).toThrow(CoercionFailed);
    expect(() => F.fromSympy(P('b'))).toThrow(CoercionFailed);
    expect(s(F.fromSympy(new Float(1.5)))).toBe('3/2');
    expect(s(F.fromSympy(a))).toBe('a');
    expect(s(RR.fracField(a).fromSympy(P('1.5*a')))).toBe('1.5*a');
    const Pa = QQ.polyRing(a);
    expect(s(Pa.fromSympy(P('(a + 1)**2')))).toBe('a**2 + 2*a + 1');
    expect(() => Pa.fromSympy(P('1/a'))).toThrow(CoercionFailed);
    expect(() => ZZ.polyRing(a).fromSympy(P('a/2'))).toThrow(CoercionFailed);
    expect(() => Pa.fromSympy(P('a**(1/2)'))).toThrow(CoercionFailed);
    expect(Pa).toBeInstanceOf(PolynomialRing);
    expect(F).toBeInstanceOf(FractionField);
  });
  it('arithmetic', () => {
    expect(s(QQ.sub(Rational.of(1n, 2n), Rational.of(1n, 3n)))).toBe('1/6');
    expect(s(ZZ.quo(Rational.of(1n), Rational.of(3n)))).toBe('1/3');
    expect(s(RR.quo(Rational.of(1n), new Float(3)))).toBe('0.333333333333333');
    expect(QQ.isNegative(Rational.of(-1n))).toBe(true);
    expect(RR.isNegative(new Float(-1))).toBe(true);
    expect(QQ.fracField(a).isZero(a)).toBe(false);
  });
  it('EX: expressions (SymPy ExpressionDomain)', () => {
    expect([String(EX), EX.isField]).toEqual(['EX', true]);
    expect(EX.getField()).toBe(EX);
    expect(EX.unify(QQ)).toBe(EX);
    expect(QQ.fracField(a).unify(EX)).toBe(EX);
    // SymPy keeps EX(sqrt(2)*(x + sqrt(2))) until an operation, which simplifies with cancel and expand
    expect(s(EX.fromSympy(P('sqrt(2)*(sqrt(2) + x)')))).toBe('sqrt(2)*x + 2');
    expect(s(EX.fromSympy(P('(x**2 - 1)/(x + 1)')))).toBe('x - 1');
    expect(s(EX.mul(P('sqrt(2)*I'), P('sqrt(2)*I')))).toBe('-2');
    expect(EX.isZero(EX.sub(P('(sqrt(2) + 1)*(sqrt(2) - 1)'), Rational.of(1n)))).toBe(true);
  });
});

describe('old polynomial rings (DMP) and their fraction fields (DMF)', () => {
  afterEach(() => {
    gcdSettings.heuristicTries = 6;
  });
  const R = ZZ.oldPolyRing(x);
  const RQ = QQ.oldPolyRing(x);
  it('the ring', () => {
    expect(String(R)).toBe('ZZ[x]');
    expect(R.gens).toEqual([x]);
    expect(String(R.fromList([1, 0, -1]))).toBe('DMP_Python([1, 0, -1], ZZ)');
    expect(String(RQ.fromList([1, 0]))).toBe('DMP_Python([MPQ(1,1), MPQ(0,1)], QQ)');
    expect(R.equals(ZZ.oldPolyRing(new Sym('x')))).toBe(true);
    expect(R.equals(ZZ.oldPolyRing(a))).toBe(false);
    expect(R.equals(RQ)).toBe(false);
    expect(() => R.fromSympy(P('1/x'))).toThrow(CoercionFailed);
    expect(R.zero.degree()).toBe(-Infinity);
    expect(s(R.zero.LC())).toBe('0');
    expect(R.zero.allCoeffs().map(s)).toEqual(['0']);
    expect(R.fromSympy(P('x**2')).toList().map(s)).toEqual(['1', '0', '0']);
  });
  it('gcd and lcm (SymPy: ZZ keeps the content, QQ is monic)', () => {
    const f = R.fromSympy(P('6*x + 6'));
    const g = R.fromSympy(P('4*x**2 - 4'));
    expect(s(f.gcd(g).toSympy())).toBe('2*x + 2');
    expect(s(R.fromSympy(P('2*x + 2')).lcm(g).toSympy())).toBe('4*x**2 - 4');
    expect(s(RQ.fromSympy(P('6*x + 6')).gcd(RQ.fromSympy(P('4*x**2 - 4'))).toSympy())).toBe('x + 1');
    expect(s(RQ.fromSympy(P('2*x + 2')).lcm(RQ.fromSympy(P('4*x**2 - 4'))).toSympy())).toBe('x**2 - 1');
    expect(s(R.zero.gcd(g).toSympy())).toBe('4*x**2 - 4');
    expect(s(g.gcd(R.zero).toSympy())).toBe('4*x**2 - 4');
    expect(R.zero.gcd(R.zero).isZero).toBe(true);
    expect(R.zero.lcm(g).isZero).toBe(true);
    expect(g.lcm(R.zero).isZero).toBe(true);
    expect(R.zero.exquo(g).isZero).toBe(true);
    expect(s(R.fromSympy(3).gcd(g).toSympy())).toBe('1');
    // the Euclidean algorithm after the heuristic
    gcdSettings.heuristicTries = 0;
    expect(s(R.fromSympy(P('(x + 1)*(x**2 + 3)')).gcd(R.fromSympy(P('(x + 1)*(x - 5)'))).toSympy())).toBe('x + 1');
    expect(s(R.fromSympy(P('x - 5')).gcd(R.fromSympy(P('(x + 1)*(x**2 + 3)'))).toSympy())).toBe('1');
  });
  it('the heuristic gcd through the cofactors', () => {
    const f = R.fromSympy(P('(x**3 + 7*x - 1)*(2*x**2 + 1)'));
    const g = R.fromSympy(P('(x**3 + 7*x - 1)*(5*x + 3)'));
    expect(s(f.gcd(g).toSympy())).toBe('x**3 + 7*x - 1');
    expect(s(g.gcd(f).toSympy())).toBe('x**3 + 7*x - 1');
    const p = R.fromList([15, -31, -30, 23, 7]), q = R.fromList([195, -838, 944, -165, -112]);
    expect(p.gcd(q).toList().map(s)).toEqual(['15', '-46', '16', '7']);
    expect(q.gcd(p).toList().map(s)).toEqual(['15', '-46', '16', '7']);
    expect(R.fromList([8, 283, 358, -544]).gcd(R.fromList([1, 43, 306])).toList().map(s)).toEqual(['1', '34']);
    const large = R.fromList([1, -4851]);
    expect(large.gcd(large).equals(large)).toBe(true);
  });
  it('exact division', () => {
    expect(s(R.fromSympy(P('x**2 - 1')).exquo(R.fromSympy(P('x - 1'))).toSympy())).toBe('x + 1');
    expect(() => R.fromSympy(P('x**2')).exquo(R.fromSympy(P('2*x')))).toThrow(ExactQuotientFailed);
    expect(() => R.fromSympy(x).exquo(R.fromList([2, 1]))).toThrow(ExactQuotientFailed);
    expect(() => R.fromSympy(P('x**2')).exquo(R.fromSympy(P('x + 1')))).toThrow(ExactQuotientFailed);
    expect(() => R.fromSympy(P('x')).exquo(R.zero)).toThrow(RangeError);
    expect(() => R.fromSympy(P('x')).exquo(R.fromSympy(P('x**2')))).toThrow(ExactQuotientFailed);
    const RA = QQ.fracField(a).oldPolyRing(x);
    expect(s(RA.fromSympy(P('x**2 - a**2')).exquo(RA.fromSympy(P('x - a'))).toSympy())).toBe('a + x');
    expect(() => RA.fromSympy(P('x**2')).exquo(RA.fromSympy(P('x - a')))).toThrow(ExactQuotientFailed);
    expect(() => RA.fromSympy(P('x')).exquo(RA.zero)).toThrow(RangeError);
  });
  it('polynomials over fraction fields, polynomial rings and RR', () => {
    const RA = QQ.fracField(a).oldPolyRing(x);
    expect(s(RA.fromSympy(P('a*x + a')).gcd(RA.fromSympy(P('x**2 - 1'))).toSympy())).toBe('x + 1');
    expect(s(RA.fromSympy(P('a*x + a')).lcm(RA.fromSympy(P('x - 1'))).toSympy())).toBe('x**2 - 1');
    const RP = ZZ.polyRing(a).oldPolyRing(x);
    expect(s(RP.fromSympy(P('a*x + a')).gcd(RP.fromSympy(P('x**2 - 1'))).toSympy())).toBe('x + 1');
    const RF = RR.oldPolyRing(x);
    expect(s(RF.fromSympy(P('2.0*x + 2.0')).gcd(RF.fromSympy(P('x**2 - 1'))).toSympy())).toBe('1.0*x + 1.0');
    expect(s(RF.fromSympy(P('2.0*x + 2.0')).lcm(RF.fromSympy(P('x - 1'))).toSympy())).toBe('1.0*x**2 - 1.0');
    expect(s(RF.fromSympy(P('x**2 - 1')).exquo(RF.fromSympy(P('2.0*x + 2.0'))).toSympy())).toBe('0.5*x - 0.5');
  });
  it('shift, derivative and equality', () => {
    const p = R.fromSympy(P('x**2'));
    expect(p.degree()).toBe(2);
    expect(p.allCoeffs().map(s)).toEqual(['1', '0', '0']);
    expect(s(p.shift(1).toSympy())).toBe('x**2 + 2*x + 1');
    expect(s(p.diff().toSympy())).toBe('2*x');
    expect(s(p.mulGround(3).toSympy())).toBe('3*x**2');
    expect(p.equals(P('x**2'))).toBe(true);
    expect(p.equals(P('1/x'))).toBe(false);
    expect(p.equals(P('x'))).toBe(false);
  });
  it('fractions (DMF, SymPy dmp_cancel)', () => {
    const K = R.getField();
    expect(String(K)).toBe('ZZ(x)');
    expect(String(K.new([Rational.of(1), Rational.of(0)]).toSympy())).toBe('x');
    const f = K.fromSympy(P('(2*x + 2)/(-4*x**2 + 4)'));
    expect(s(f.numer().toSympy())).toBe('-1');
    expect(s(f.denom().toSympy())).toBe('2*x - 2');
    expect(String(f)).toBe('DMF(([-1], [2, -2]), ZZ)');
    expect(s(f.toSympy())).toBe('-1/(2*x - 2)');
    expect(f.add(f.neg()).isZero).toBe(true);
    expect(s(f.add(R.one).toSympy())).toBe('(2*x - 3)/(2*x - 2)');
    expect(s(f.sub(1).toSympy())).toBe('(1 - 2*x)/(2*x - 2)');
    expect(s(f.mul(P('x - 1')).toSympy())).toBe('-1/2');
    expect(s(f.div(f).toSympy())).toBe('1');
    expect(s(f.diff().toSympy())).toBe('1/(2*x**2 - 4*x + 2)');
    expect(f.equals(P('-1/(2*x - 2)'))).toBe(true);
    expect(f.equals(R.one)).toBe(false);
    expect(K.zero.isZero).toBe(true);
    expect(K.one.equals(1)).toBe(true);
    expect(() => K.frac(R.one, R.zero)).toThrow(RangeError);
    const KQ = RQ.getField();
    expect(s(KQ.fromSympy(P('x/2')).toSympy())).toBe('x/2');
    expect(s(KQ.fromSympy(P('(x/2)/(3*x + 1)')).toSympy())).toBe('x/(6*x + 2)');
    const KR = RR.oldPolyRing(x).getField();
    expect(s(KR.fromSympy(P('(2.0*x + 2.0)/(x**2 - 1)')).toSympy())).toBe('2.0/(1.0*x - 1.0)');
    // SymPy keeps the leading coefficient of the denominator: no monic normalization
    expect(s(KR.fromSympy(P('(3.0*x + 1)/(8.0089*x + 2.83)')).toSympy())).toBe('(3.0*x + 1.0)/(8.0089*x + 2.83)');
    expect(s(KR.fromSympy(P('(2.0*x + 1)/(4.0*x**2 - 1)')).toSympy())).toBe('2.0/(4.0*x - 2.0)');
    expect(s(KR.fromSympy(P('1/(-2.0*x + 1)')).toSympy())).toBe('-1.0/(2.0*x - 1.0)');
    // RR.to_rational keeps the exact value of a tiny coefficient
    expect(s(KR.frac(new DMP([new Float(1e-20), new Float(1)], KR.ring), KR.ring.one).toSympy())).toBe('1.0e-20*x + 1.0');
    expect(s(KR.fromSympy(P('(1e-20*x + 1)/2.0')).toSympy())).toBe('5.0e-21*x + 0.5');
    expect(s(KR.fromSympy(P('(1e-20*x + 1)/(2.0*x + 1)')).toSympy())).toBe('(1.0e-20*x + 1.0)/(2.0*x + 1.0)');
    expect(s(KQ.fromSympy(P('(x/2 + 1)/(x/3 - 1)')).toSympy())).toBe('(3*x + 6)/(2*x - 6)');
    expect(s(KQ.fromSympy(P('1/(-2*x + 4)')).toSympy())).toBe('-1/(2*x - 4)');
    expect(f).toBeInstanceOf(DMF);
    expect(f.numer()).toBeInstanceOf(DMP);
  });
  it('polynomials and fractions over EX', () => {
    const RE = EX.oldPolyRing(x);
    const KE = RE.getField();
    expect(String(KE)).toBe('EX(x)');
    // SymPy: DMF(([EX(sqrt(2)*I), EX(0)], [EX(2)]), EX) and its square DMF(([EX(-2), EX(0), EX(0)], [EX(4)]), EX)
    const f = KE.fromSympy(P('sqrt(2)*I*x/2'));
    expect(s(f.toSympy())).toBe('sqrt(2)*I*x/2');
    expect(s(f.mul(f).toSympy())).toBe('-x**2/2');
    // SymPy: DMF(([EX(1), EX(-sqrt(2))], [EX(sqrt(2))]), EX) = (x - sqrt(2))/sqrt(2)
    expect(s(KE.fromSympy(P('(x**2 - 2)/(sqrt(2)*x + 2)')).toSympy())).toBe('sqrt(2)*(x - sqrt(2))/2');
    const p = RE.fromSympy(P('x**2 - 2'));
    const q = RE.fromSympy(P('sqrt(2)*x + 2'));
    expect(s(p.gcd(q).toSympy())).toBe('x + sqrt(2)');
    expect(s(p.lcm(q).toSympy())).toBe('x**2 - 2');
    expect(s(p.exquo(RE.fromSympy(P('x - sqrt(2)'))).toSympy())).toBe('x + sqrt(2)');
    expect(() => p.exquo(RE.fromSympy(P('x - 1')))).toThrow(ExactQuotientFailed);
  });
});

describe('domain classes', () => {
  it('are exported with SymPy names', () => {
    expect(ZZ).toBeInstanceOf(IntegerRing);
    expect(QQ).toBeInstanceOf(RationalField);
    expect(RR).toBeInstanceOf(RealField);
    expect(EX).toBeInstanceOf(ExpressionDomain);
  });
});

describe('SymPy ground elements (bigint ZZ, PythonMPQ QQ)', () => {
  it('ZZ', () => {
    expect([ZZ.new(2), ZZ.convert(Rational.of(4n)), ZZ.convert(new PythonMPQ(6n, 3n)), ZZ.convert(3, QQ), ZZ.convert(new Float(2))]).toEqual([2n, 4n, 2n, 3n, 2n]);
    expect(() => ZZ.convert(Rational.of(1n, 2n))).toThrow(CoercionFailed);
    expect(() => ZZ.convert('a')).toThrow(CoercionFailed);
    expect([ZZ.ofType(1n), ZZ.ofType(1), ZZ.gcd(4, 6), ZZ.lcm(4, 6), ZZ.div(-7, 2), ZZ.rem(-7, 2), ZZ.exquo(-6, 3), ZZ.log(8, 2), ZZ.log(9, 2), ZZ.log(1000, 10)]).toEqual([true, false, 2n, 12n, [-4n, 1n], 1n, -2n, 3n, 3n, 2n]);
    expect(() => ZZ.exquo(5, 2)).toThrow(ExactQuotientFailed);
    expect(() => ZZ.div(5, 0)).toThrow(RangeError);
    expect([ZZ.getRing(), ZZ.dom, ZZ.ngens]).toEqual([ZZ, ZZ, 0]);
    expect([ZZ.isPositive(2n), ZZ.isPositive(x), ZZ.isNegative(-1), ZZ.isNegative(x), ZZ.isNonnegative(0), ZZ.isNonnegative(x), ZZ.isNonpositive(0), ZZ.isNonpositive(x), ZZ.isOne(1n), ZZ.isZero(0)]).toEqual([true, false, true, false, true, false, true, false, true, true]);
    expect([ZZ.toSympy(3n), ZZ.toSympy(1.5), ZZ.toSympy(new PythonMPQ(1n, 2n))].map(s)).toEqual(['3', '1.50000000000000', '1/2']);
    expect(() => ZZ.toSympy('a')).toThrow(CoercionFailed);
    expect(() => ZZ.toDict(1)).toThrow(NotImplementedError);
  });
  it('QQ', () => {
    expect([QQ.new(1, 2), QQ.new(3), QQ.convert(new Float(0.5)), QQ.convert(2n, ZZ)].map(String)).toEqual(['1/2', '3', '1/2', '2']);
    expect(() => QQ.convert('a')).toThrow(CoercionFailed);
    expect([QQ.ofType(QQ.new(1)), QQ.ofType(1), QQ.getRing() === ZZ].map(String)).toEqual(['true', 'false', 'true']);
    expect([QQ.gcd(Rational.of(2n, 3n), Rational.of(4n, 9n)), QQ.lcm(Rational.of(2n, 3n), Rational.of(4n, 9n)), QQ.exquo(5, 2), QQ.rem(5, 2)].map(String)).toEqual(['2/9', '4/3', '5/2', '0']);
    expect(QQ.div(5, 2).map((e) => e.repr())).toEqual(['MPQ(5,2)', 'MPQ(0,1)']);
    expect(String(QQ.algebraicField(P('sqrt(2)')))).toBe('QQ<sqrt(2)>');
  });
  it('base domain defaults', () => {
    for (const f of ['gcd', 'lcm', 'div', 'exquo', 'rem'] as const) expect(() => RR[f](1, 2)).toThrow(NotImplementedError);
    expect([RR.ofType(new Float(1)), String(RR.new(2)), RR.getRing()]).toEqual([true, '2.00000000000000', RR]);
    expect(() => RR.convert({})).toThrow(CoercionFailed);
    expect(String(QQ.fracField(a).getRing())).toBe('QQ[a]');
  });
  it('arithmetic on elements of any representation', () => {
    expect([domainArith(ZZ, 'add', 2, 3), domainArith(ZZ, 'sub', 2, 3), domainArith(ZZ, 'mul', 2, 3), domainArith(ZZ, 'quo', -7, 2), domainNeg(ZZ, 2)]).toEqual([5n, -1n, 6n, -4n, -2n]);
    expect([domainArith(QQ, 'add', 1, 2), domainArith(QQ, 'quo', 1, 2)].map(String)).toEqual(['3', '1/2']);
    expect([domainArith(RR, 'add', 1, 2), domainArith(RR, 'sub', 1, 2), domainArith(RR, 'mul', 2, 3), domainArith(RR, 'quo', 1, 4)].map(String)).toEqual(['3.00000000000000', '-1.00000000000000', '6.00000000000000', '0.250000000000000']);
    expect([isDomainElement(QQ.new(1)), isDomainElement(x), isDomainElement(null), groundToSympy('a')]).toEqual([true, false, false, 'a']);
    expect(groundRational(x)).toBeUndefined();
  });
  it('EX elements (SymPy ExpressionDomain.Expression)', () => {
    const e = EX.convert(P('sqrt(2)'));
    expect([e.add(1), e.mul(e), e.div(2), e.neg(), e.pow(2), e.sub(1), EX.convert(3), EX.convert(e), EX.convert(QQ.new(1, 2), QQ), new Expression(P('x*(x + 1)'))].map(String)).toEqual(['EX(1 + sqrt(2))', 'EX(2)', 'EX(sqrt(2)/2)', 'EX(-sqrt(2))', 'EX(2)', 'EX(-1 + sqrt(2))', 'EX(3)', 'EX(sqrt(2))', 'EX(1/2)', 'EX(x**2 + x)']);
    expect([e.repr(), e.equals(P('sqrt(2)')), e.equals(e), e.isZero, EX.convert(0).isZero]).toEqual(['EX(sqrt(2))', true, true, false, true]);
    expect([s(EX.toSympy(e)), s(EX.toSympy(2)), EX.ofType(e), EX.ofType(x), EX.isZero(EX.convert(0)), EX.isZero(0)]).toEqual(['sqrt(2)', '2', true, false, true, true]);
  });
  it('polynomial-ring elements from dicts (SymPy PolyElement is a dict)', () => {
    const R = ZZ.polyRing(a, b);
    expect([R.new(new Map([[[1, 0], 2n], [[0, 2], 3n]])), R.new(a), R.convert(new Map([[1, 1]])), R.toSympy(new Map([[[0, 1], 2]]))].map(String)).toEqual(['2*a + 3*b**2', 'a', 'a', '2*b']);
    expect([...R.toDict(P('2*a*b + 3*a*b + a**2 + 0*b'))].map(([m, c]) => `${m.join(',')}:${String(c)}`)).toEqual(['1,1:5', '2,0:1']);
    expect([...R.toDict(new Map([[[1, 0], 2]]))].map(([m, c]) => `${m.join(',')}:${String(c)}`)).toEqual(['1,0:2']);
    expect([R.ngens, R.dom]).toEqual([2, ZZ]);
  });
});

it('reports availability of associated fields', () => {
  expect(ZZ.hasAssocField).toBe(true);
  expect(QQ.hasAssocField).toBe(true);
  expect(RR.hasAssocField).toBe(true);
  expect(QQ.oldPolyRing(x).quotientRing(QQ.oldPolyRing(x).ideal(x)).hasAssocField).toBe(false);
  class BrokenField extends IntegerRing { override getField(): never { throw new TypeError('broken field'); } }
  expect(() => new BrokenField().hasAssocField).toThrow('broken field');
});

it('RealField contexts retain precision and convert their owned elements', () => {
  const field = new RealField(100);
  expect(field.fromSympy(0)).toEqual(Rational.of(0n));
  expect(field.dps).toBe(29);
  expect(field.precision).toBe(100);
  expect(field.toString()).toBe('RR_100');
  expect(field.equals(new RealField(100))).toBe(true);
  expect(field.equals(RR)).toBe(false);
  expect(field.equals(QQ)).toBe(false);
  const element = field.dtype('1.000000000000000001');
  expect(element.parent()).toBe(field);
  expect(field.dtype().isZero).toBe(true);
  expect(field.toSympy(element)).toEqual(element.toSympy());
  const third = field.fromSympy(Rational.of(1n, 3n));
  expect(third).toBeInstanceOf(Float);
  if (third instanceof Float) expect(third.prec).toBe(100);
  expect(field.quo(Rational.of(1n), Rational.of(3n))).toEqual(third);
});

describe('domain properties, membership and unification (SymPy 1.14.0 test_domains)', () => {
  const [y, z] = [new Sym('y'), new Sym('z')];
  it('tests membership by conversion, rejecting nan and the infinities', async () => {
    const { S } = await import('../../src/core/nodes');
    expect(ZZ.contains(P('3'))).toBe(true);
    expect(ZZ.contains(P('1/2'))).toBe(false);
    expect(ZZ.contains(S.Infinity)).toBe(false);
    expect(ZZ.contains(Number.NaN)).toBe(false);
    expect(ZZ.polyRing(x, y).contains(new Float(3))).toBe(true);
    expect(QQ.polyRing(x, y).contains(new Float(3.14))).toBe(true);
    expect(RR.polyRing(x, y).contains(P('sqrt(7)*x + sin(1)'))).toBe(true);
    expect(RR.polyRing(x, y).contains(P('I'))).toBe(false);
    expect(ZZ.polyRing(x).contains(P('(x + 1)**2'))).toBe(true);
    expect(EX.polyRing(x).contains(P('sin(y)*x'))).toBe(true);
    expect(QQ.fracField(P('1/x') as Sym).contains(P('2*x/3'))).toBe(true);
    expect(QQ.fracField(P('1/x') as Sym, P('1/y') as Sym).contains(P('x**2 + y**2'))).toBe(true);
    expect(() => EX.convert(S.NaN)).toThrow(CoercionFailed);
    expect(() => ZZ.contains({ mul: () => { throw new RangeError('boom'); } })).not.toThrow();
  });
  it('reports exactness, characteristic and associated rings', async () => {
    const { GF } = await import('../../src/polys/domains/finitefield');
    expect(ZZ.isExact && QQ.isExact && EX.isExact).toBe(true);
    expect(RR.isExact).toBe(false);
    expect(RR.getExact()).toBe(QQ);
    expect(ZZ.getExact()).toBe(ZZ);
    expect(String(RR.polyRing(x).getExact())).toBe('QQ[x]');
    expect(String(RR.fracField(x).getExact())).toBe('QQ(x)');
    expect([ZZ, QQ, RR, EX].every((K) => K.hasCharacteristicZero && K.characteristic() === 0n)).toBe(true);
    expect(ZZ.polyRing(x).characteristic()).toBe(0n);
    expect(ZZ.polyRing(x).hasCharacteristicZero).toBe(true);
    expect(GF(5).hasCharacteristicZero).toBe(false);
    expect(GF(6).isField).toBe(false);
    const Q = QQ.oldPolyRing(x, y).quotientRing([P('x')]);
    expect(Q.hasCharacteristicZero).toBe(false);
    expect(() => Q.characteristic()).toThrow(NotImplementedError);
    expect([ZZ, QQ, ZZ.polyRing(x), QQ.fracField(x)].every((K) => K.hasAssocRing)).toBe(true);
    expect([RR, EX].some((K) => K.hasAssocRing)).toBe(false);
  });
  it('nests composite domains and sets, injects and drops generators', () => {
    const R = ZZ.polyRing(z).polyRing(x);
    expect(String(R)).toBe('ZZ[z][x]');
    expect(R.symbols.map(String)).toEqual(['z', 'x']);
    expect(s(R.fromSympy(P('(z + x)**2')))).toBe('x**2 + 2*x*z + z**2');
    expect(String(R.getField())).toBe('ZZ[z](x)');
    expect(String(ZZ.polyRing(z).fracField(x).getRing())).toBe('ZZ[z][x]');
    expect(String((R as PolynomialRing).setDomain(QQ))).toBe('QQ[x]');
    expect(String((QQ.fracField(x) as FractionField).setDomain(RR))).toBe('RR(x)');
    expect(String(ZZ.inject(x, y))).toBe('ZZ[x,y]');
    expect(String(ZZ.polyRing(x).inject(y))).toBe('ZZ[x,y]');
    expect(String(ZZ.fracField(x).inject(y))).toBe('ZZ(x,y)');
    expect(() => ZZ.polyRing(x).inject(x)).toThrow();
    expect(ZZ.drop(x)).toBe(ZZ);
    expect(String(ZZ.polyRing(x, y).drop(x))).toBe('ZZ[y]');
    expect(String(ZZ.fracField(x).drop(x))).toBe('ZZ');
    expect(String(R.drop(z))).toBe('ZZ[x]');
  });
  it('finds units, canonical units and square roots', () => {
    expect([-2, -1, 0, 1, 2].map((n) => ZZ.isUnit(n))).toEqual([false, true, false, true, false]);
    expect([-2, 0].map((n) => QQ.isUnit(n))).toEqual([true, false]);
    expect(ZZ.polyRing(x).isUnit(P('-1'))).toBe(true);
    expect(ZZ.polyRing(x).isUnit(P('x'))).toBe(false);
    expect(() => QQ.oldPolyRing(x, y).quotientRing([P('x')]).isUnit(P('1'))).toThrow(NotImplementedError);
    expect(ZZ.canonicalUnit(-2)).toBe(-1n);
    expect(String(QQ.canonicalUnit(2))).toBe('1');
    const K = ZZ.polyRing(x);
    expect(s(K.canonicalUnit(P('-x + 1')) as never)).toBe('-1');
    expect(s(K.canonicalUnit(0) as never)).toBe('1');
    expect(s(ZZ.polyRing(z).polyRing(x).canonicalUnit(P('-z*x + z**2')) as never)).toBe('-1');
    expect(ZZ.exsqrt(4)).toBe(2n);
    expect(ZZ.isSquare(42)).toBe(false);
    expect(ZZ.isSquare(-1)).toBe(false);
    expect(String(QQ.exsqrt(new PythonMPQ(18n, 8n)))).toBe('3/2');
    expect(QQ.isSquare(new PythonMPQ(9n, 5n))).toBe(false);
    expect(s(RR.exsqrt(6.25) as never)).toBe('2.50000000000000');
    expect(RR.isSquare(-1)).toBe(false);
    expect(() => EX.exsqrt(4)).toThrow(NotImplementedError);
    expect(String(ZZ.convertFrom(new PythonMPQ(4n), QQ))).toBe('4');
  });
  it('unifies domains as SymPy unify does', async () => {
    const { CC, ComplexField } = await import('../../src/polys/domains/complexfield');
    const { ZZ_I, QQ_I } = await import('../../src/polys/domains/gaussiandomains');
    const { EXRAW } = await import('../../src/polys/domains/expressionrawdomain');
    const { GF } = await import('../../src/polys/domains/finitefield');
    const { unifyGens } = await import('../../src/polys/domains');
    const u = (A: { unify(B: unknown): unknown }, B: unknown): string => String(A.unify(B));
    expect(u(ZZ, QQ)).toBe('QQ');
    expect(u(QQ, ZZ)).toBe('QQ');
    expect(u(ZZ, ZZ)).toBe('ZZ');
    expect(u(EXRAW, EX)).toBe('EXRAW');
    expect(u(EX, EXRAW)).toBe('EXRAW');
    expect(u(EX, ZZ)).toBe('EX');
    expect(u(ZZ, EX)).toBe('EX');
    expect(u(RR, CC)).toBe('CC');
    expect(u(new RealField(100), CC)).toBe('CC_100');
    expect(u(CC, new ComplexField(80))).toBe('CC_80');
    expect(u(new ComplexField(80), CC)).toBe('CC_80');
    expect(u(CC, ZZ)).toBe('CC');
    expect(u(RR, new RealField(80))).toBe('RR_80');
    expect(u(new RealField(80), RR)).toBe('RR_80');
    expect(u(ZZ_I, RR)).toBe('CC');
    expect(u(RR, QQ)).toBe('RR');
    const alg = QQ.algebraicField(P('sqrt(5)'));
    expect(u(alg, QQ.algebraicField(P('sqrt(7)')))).toBe('QQ<sqrt(5) + sqrt(7)>');
    expect(u(alg, ZZ_I)).toBe('QQ<sqrt(5) + I>');
    expect(u(QQ_I, alg)).toBe('QQ<sqrt(5) + I>');
    expect(u(alg, ZZ)).toBe('QQ<sqrt(5)>');
    expect(u(ZZ_I, QQ)).toBe('QQ_I');
    expect(u(QQ, ZZ_I)).toBe('QQ_I');
    expect(u(ZZ_I, ZZ)).toBe('ZZ_I');
    expect(u(ZZ, QQ_I)).toBe('QQ_I');
    expect(u(ZZ.polyRing(x), QQ.fracField(y))).toBe('ZZ(x,y)');
    expect(u(QQ.fracField(y), ZZ.polyRing(x))).toBe('ZZ(y,x)');
    expect(u(ZZ.polyRing(x), QQ)).toBe('QQ[x]');
    expect(u(QQ, ZZ.polyRing(x))).toBe('QQ[x]');
    expect(u(GF(5), GF(5).polyRing(x))).toBe('GF(5)[x]');
    expect(() => GF(5).unify(ZZ)).toThrow();
    const { PolynomialRingBase } = await import('../../src/polys/domains/oldpolynomialring');
    expect(u(new PolynomialRingBase(ZZ, [x, y]), QQ)).toBe('QQ[x,y]');
    expect(() => QQ.oldPolyRing(x, y).quotientRing([P('x')]).unify(ZZ)).toThrow(NotImplementedError);
    class Other extends RationalField {
      override toString(): string { return 'OTHER'; }
      protected override get unificationKind(): 'other' { return 'other'; }
    }
    class Other2 extends Other {
      override toString(): string { return 'OTHER2'; }
    }
    expect(u(new Other(), new Other2())).toBe('EX');
    expect(() => ZZ.polyRing(x, y).unifyWithSymbols(ZZ, [y, z])).toThrow();
    expect(() => ZZ.unifyWithSymbols(ZZ.polyRing(x, y), [y, z])).toThrow();
    expect(String(ZZ.unifyWithSymbols(QQ, [y]))).toBe('QQ');
    expect(unifyGens([x, y], [y, z]).map(String)).toEqual(['x', 'y', 'z']);
    expect(unifyGens([x], [x]).map(String)).toEqual(['x']);
    expect(() => ZZ.polyRing(x).fracField(y).polyRing(z)).not.toThrow();
  });
  it('converts sparse and dense polynomial elements through their expressions', async () => {
    const { PolyRing } = await import('../../src/polys/rings');
    const R = new PolyRing([x], ZZ);
    expect(ZZ.convert(R.fromExpr(P('x')).sub(R.fromExpr(P('x'))))).toBe(0n);
    expect(s(groundToSympy(new DMP([P('1'), P('0')], QQ.oldPolyRing(x))) as never)).toBe('x');
  });
});

describe('conversion from composite domains (SymPy test_PolynomialRing_from_FractionField)', () => {
  it('converts a fraction with a polynomial value, NoMatch otherwise', async () => {
    const { FracField } = await import('../../src/polys/fields');
    const { PolyRing } = await import('../../src/polys/rings');
    const { isNoMatch } = await import('../../src/core/truth');
    const y = new Sym('y');
    const F = new FracField([x, y], QQ);
    const R = new PolyRing([x, y], QQ);
    const K = QQ.polyRing(x, y);
    expect(s(K.fromFractionField(F.fromExpr(P('(x**2 + y**2)/4')), QQ.fracField(x, y)) as never)).toBe('x**2/4 + y**2/4');
    expect(isNoMatch(K.fromFractionField(F.fromExpr(P('(x**2 + y**2)/(x + 1)')), QQ.fracField(x, y)))).toBe(true);
    expect(s(ZZ.fracField(x, y).fromPolynomialRing(R.fromExpr(P('x**2/3 + y**2/5')), K) as never)).toBe('x**2/3 + y**2/5');
    expect(() => K.fromFractionField({ mul: () => 0, ring: 1, asExpr: () => { throw new RangeError('boom'); } }, QQ.fracField(x, y))).toThrow(RangeError);
  });
});

describe('unification defaults and remaining branches', () => {
  const y = new Sym('y');
  it('uses the defaults of the unification hooks', async () => {
    const { CC } = await import('../../src/polys/domains/complexfield');
    const { sqrt } = await import('../../src/index');
    class FakeReal extends RationalField {
      override toString(): string { return 'FAKE_RR'; }
      protected override get unificationKind(): 'RR' { return 'RR'; }
    }
    class FakeAlgebraic extends RationalField {
      override toString(): string { return 'FAKE_ALG'; }
      protected override get unificationKind(): 'ALG' { return 'ALG'; }
    }
    class FakeComposite extends RationalField {
      override toString(): string { return 'FAKE[x]'; }
      protected override get compositeParts(): readonly [IntegerRing, readonly Sym[]] { return [ZZ, [x]]; }
    }
    expect(String(CC.unify(new FakeReal()))).toBe('CC');
    expect(String(new FakeAlgebraic().unify(QQ.algebraicField(sqrt(2))))).toBe('QQ<sqrt(2)>');
    expect(() => new FakeComposite().unify(QQ)).toThrow(NotImplementedError);
    expect(String(CC.unify(RR))).toBe('CC');
  });
  it('covers membership errors, exactness of composites and lex ties', () => {
    expect(() => ZZ.contains({ ring: 1, asExpr: () => { throw new RangeError('boom'); } })).toThrow(RangeError);
    expect(RR.polyRing(x).isExact).toBe(false);
    expect(QQ.polyRing(x).isExact).toBe(true);
    expect(s(ZZ.polyRing(x, y).canonicalUnit(P('x*y - x')) as never)).toBe('1');
    expect(s(ZZ.polyRing(x, y).canonicalUnit(P('-x*y**2 + x*y')) as never)).toBe('-1');
  });
});

it('keeps expression generators distinct from ground coefficients', () => {
  const t = P('sin(x)');
  const K = QQ.polyRing(t);
  expect(String(K.unify(ZZ.polyRing(t)))).toBe('QQ[sin(x)]');
  expect([...K.toDict(K.fromSympy(t.pow(2).add(3)))].map(([m, c]) => [m, String(c)])).toEqual([[[0], '3'], [[2], '1']]);
  for (const generator of [a.add(b), a.mul(b)]) {
    const ring = ZZ.polyRing(generator);
    expect([...ring.toDict(ring.fromSympy(generator))].map(([m, c]) => [m, String(c)])).toEqual([[[1], '1']]);
  }
  const exponential = P('exp(x)');
  const field = QQ.fracField(exponential);
  expect(field.contains(exponential)).toBe(true);
  const nested = K.polyRing(a);
  const terms = new Map([[[1], t]]);
  expect(String(nested.toSympy(terms))).toBe('a*sin(x)');
  expect([...nested.toDict(nested.toSympy(terms))].map(([m, c]) => [m, String(c)])).toEqual([[[1], 'sin(x)']]);
});

it('converts integer powers of power generators into a fraction field only (SymPy _rebuild_expr)', () => {
  const x = new Sym('x');
  const F = ZZ.fracField(P('x**2'));
  expect(sstr(F.fromSympy(P("x**(-6)")))).toBe('x**(-6)');
  expect(() => F.convert(x)).toThrow(CoercionFailed);
  expect(sstr(ZZ.fracField(P("exp(1/3)")).fromSympy(P("E")))).toBe('E');
  expect(sstr(ZZ.fracField(P("2**x")).fromSympy(P("2**(-x)")))).toBe('2**(-x)');
  expect(() => ZZ.polyRing(P('x**2')).convert(P('x**6'))).toThrow(CoercionFailed);
});

describe('fractions of dense polynomials between fields', () => {
  it('prints the coefficient lists and converts the coefficient domain', async () => {
    const sj = await import('../../src');
    const x = new sj.Sym('x');
    const ring = sj.ZZ.oldPolyRing(x);
    const K = ring.getField();
    const f = K.frac(ring.fromList([sj.rational(1), sj.rational(2)]), ring.fromList([sj.rational(1), sj.rational(1)]));
    expect(String(f)).toBe('DMF(([1, 2], [1, 1]), ZZ)');
    expect(K.fromFractionField(f)).toBe(f);
    const QK = sj.QQ.oldPolyRing(x).getField();
    expect(String(QK.fromFractionField(f))).toBe('DMF(([MPQ(1,1), MPQ(2,1)], [MPQ(1,1), MPQ(1,1)]), QQ)');
    expect(String(sj.QQ.fracField(x).fromFractionField(f, sj.ZZ.fracField(x)))).toBe('DMF(([MPQ(1,1), MPQ(2,1)], [MPQ(1,1), MPQ(1,1)]), QQ)');
    expect(sj.QQ.fracField(x, new sj.Sym('y')).fromFractionField(f, sj.ZZ.fracField(x))).not.toBeInstanceOf(sj.DMF);
    expect(String(sj.QQ.fracField(x).fromFractionField(sj.parse('1/x'), sj.ZZ.fracField(x)))).toBe('1/x');
    const E = sj.EX.oldPolyRing(x).getField();
    expect(String(E.fromSympy(sj.parse('sqrt(2)*x')))).toBe('DMF(([EX(sqrt(2)), EX(0)], [EX(1)]), EX)');
  });
});
