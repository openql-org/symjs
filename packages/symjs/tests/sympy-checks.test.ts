// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/** The helper functions of SymPy's test modules that the generated corpus tests call (tests/sympy-checks.ts). */

import { describe, expect, it } from 'vitest';
import { Ei, Gt, Lt, lerchphi, lowergamma, Predicate, Q, Add, Compound, ImmutableMatrix, Line3D, Matrix, Point3D, shape, DM, Dummy, Float, I, ImageSet, Integers, MathMLContentPrinter, Mul, Poly, QQ, TensorIndexType, TensorManager, TensorSymmetry, Variable, ZZ, add, cos, exp, fn, lambdify, log, mul, pi, pow, rational, sin, sqrt, symbols } from '../src';
import { LineOver1DRangeSeries } from '../src/plotting';
import {
  agreeAt, allClose, applyPairsDoctestH, denseRelations, allRootsInvariant, commutingTensorHead, complexClose, diopSimplify, dumeq, iterdicteq, normalTransformationOk, pellTransformationOk, testUnify, unradCheck, hyperexpandNumerically, hyperexpandsWithoutHyper, isInstanceOf, mathmlDom, mathmlSameXml, meijergExpandNumerically, meijergExpandsWithoutMeijerg, numpySample, pollardRhoDoctestF, pyHas, rrefPivots, sameTree, sampleChecks, termwiseQuotient, NewExpr, addOneInt, basicEq, joinStr, pyFloatFirsts, pyFloatValues, pyLower, pyReplace, rebuildsPredicate,
  argsAreExpressions, branchJump, digammaClosedForm, expansionAgrees, holds, labelHasDummy, parameterBranchJump, polarArgumentAgrees, polygammaClosedForm, remainderDegreeBounded, renderingItems, sameFloatCount, seriesLength,
} from './sympy-checks';

const [x, y, z] = symbols('x y z');
const point = add(rational(1, 3), mul(rational(1, 5), I));

describe('sympy-checks', () => {
  it('joins, replaces and lowers text like Python', () => {
    expect(joinStr([[0, 7], [1, 2]], 't')).toBe('(0, 7)(1, 2)');
    expect(joinStr([1, 2], '', '-')).toBe('1-2');
    expect(pyReplace('aXbXc', 'X', 'YY')).toBe('aYYbYYc');
    expect(pyLower('SymPy')).toBe('sympy');
    expect(addOneInt(2)).toBe(3);
  });

  it('checks the numerical helpers of the special function tests', () => {
    expect(holds(Lt(1, 2))).toBe(true);
    expect(holds(Gt(1, 2))).toBe(false);
    expect(polygammaClosedForm(rational(1), rational(3))).toBe(true);
    expect(digammaClosedForm(rational(1), rational(4))).toBe(true);
    expect(branchJump(Ei, 1.5)).toBe(true);
    expect(parameterBranchJump(lowergamma, rational(1, 3), 2.5)).toBe(true);
    expect(polarArgumentAgrees(Ei, [0.5, 1.5, 2.5, 3.5])).toBe(true);
    expect(() => polarArgumentAgrees(Ei, [0.5])).toThrow(RangeError);
    expect(expansionAgrees(lerchphi(z, 1, rational(1, 2)), [[z, rational(1, 3)]])).toBe(true);
    expect(expansionAgrees(x, [])).toBe(false);
  });

  it('checks polynomials, Floats and arguments', () => {
    expect(remainderDegreeBounded(Poly.from(add(pow(x, 3), 1), [x]), Poly.from(add(x, 2), [x]))).toBe(true);
    expect(sameFloatCount(add(x, Float(0.5)), add(y, Float(1.5)))).toBe(true);
    expect(sameFloatCount(x, Float(0.5))).toBe(false);
    expect(argsAreExpressions(add(x, y))).toBe(true);
  });

  it('reads the series of a plot', () => {
    const series = new LineOver1DRangeSeries(sin(x), [x, -1, 1], 'f', { adaptive: false, n: 5, renderingKw: { color: 'r' } });
    expect(seriesLength(series, 'data')).toBe(2);
    expect(seriesLength(series, 'points')).toBe(2);
    expect(() => seriesLength(series, 'meshes')).toThrow(TypeError);
    expect(labelHasDummy(series)).toBe(false);
    expect(renderingItems(series)).toEqual(new Map([['color', 'r']]));
  });

  it('rebuilds a predicate from its name', () => {
    expect(rebuildsPredicate(Q.real)).toBe(true);
    expect(rebuildsPredicate(Predicate('test'))).toBe(true);
  });

  it('compares objects by class and arguments', () => {
    const p = Point3D(0, 0, 0), q = Point3D(1, 1, 1);
    expect(basicEq(Line3D(p, q), Line3D(q, p))).toBe(false);
    expect(Line3D(p, q).equals(Line3D(q, p))).toBe(true);
    expect(basicEq(Line3D(p, q), Line3D(p, q))).toBe(true);
    expect(basicEq(p, x)).toBe(false);
  });

  it('gives a user class the shape of its argument', () => {
    const e = new NewExpr(ImmutableMatrix(Matrix.of([[1], [2]])));
    expect(shape(e).map(String)).toEqual(['2', '1']);
    expect(shape(e.withArgs(e.args)).map(String)).toEqual(['2', '1']);
    expect(() => e.withArgs([])).toThrow(RangeError);
  });

  it('prints Python floats', () => {
    expect([...pyFloatValues(new Map([[1, -2], [2, 0.5]]))].map(([k, v]) => `${k}: ${String(v)}`)).toEqual(['1: -2.0', '2: 0.5']);
    expect(pyFloatFirsts([[0, 'a'], [-1.25, 'b']]).map(([v, item]) => `${String(v)} ${item}`)).toEqual(['0.0 a', '-1.25 b']);
  });

  it('tests occurrence like has() of expressions, function names and classes', () => {
    expect(pyHas([add(sin(x), y)], [{ fn: 'sin' }])).toBe(true);
    expect(pyHas([add(sin(x), y)], [{ fn: 'cos' }, y])).toBe(true);
    expect(pyHas([cos(x)], [{ fn: 'sin' }, z])).toBe(false);
    expect(pyHas([mul(2, x)], [{ instanceOf: Mul }])).toBe(true);
    expect(pyHas([x], [{ instanceOf: Add }])).toBe(false);
  });

  it('compares classes and trees', () => {
    expect(isInstanceOf(mul(2, x), Mul)).toBe(true);
    expect(isInstanceOf(x, Mul)).toBe(false);
    expect(sameTree(add(x, 1), add(1, x))).toBe(true);
    expect(sameTree(x, y)).toBe(false);
  });

  it('agrees numerically at a drawn point', () => {
    expect(agreeAt(pow(sin(x), 2), add(1, mul(-1, pow(cos(x), 2))), x, [], point, 1e-6)).toBe(true);
    expect(agreeAt(sin(x), cos(x), x, [], point, 1e-6)).toBe(false);
    expect(agreeAt(mul(y, x), mul(x, rational(2)), x, [[y, rational(2)]], point, 1e-6)).toBe(true);
  });

  it('expands hypergeometric functions and Meijer G-functions as can_do and can_do_meijer check', () => {
    expect(hyperexpandsWithoutHyper([], [], z)).toBe(true);
    expect(hyperexpandsWithoutHyper([rational(1, 3)], [rational(1, 7)], z)).toBe(false);
    expect(hyperexpandNumerically([rational(1, 2)], [rational(3, 2)], z, [], point, 1e-6)).toBe(true);
    expect(meijergExpandsWithoutMeijerg([], [], [0], [], z)).toBe(true);
    expect(meijergExpandNumerically([], [], [0], [], z, [], point, 1e-6)).toBe(true);
  });

  it('compares complex values and structures within tolerances', () => {
    expect(complexClose(lambdify(sqrt(x), [x])(2), [1.414, 0], 0.001)).toBe(true);
    expect(complexClose({ re: 1, im: 1 }, [1, 0], 0.5)).toBe(false);
    expect(allClose(add(mul(new Float(1.0000001), x), new Float(2)), add(x, 2))).toBe(true);
    expect(allClose(add(mul(new Float(1.1), x), 2), add(x, 2))).toBe(false);
    expect(allClose(log(x), exp(x))).toBe(false);
  });

  it('checks the order of all_roots', () => {
    const r = [rational(-1), rational(1), add(1, I), add(1, mul(-1, I))];
    expect(allRootsInvariant(r)).toBe(true);
    expect(allRootsInvariant([rational(-1), rational(1), add(1, I), add(2, mul(-1, I))])).toBe(false);
    expect(() => allRootsInvariant([rational(1), rational(-1)])).toThrow(RangeError);
  });

  it('reads the pivots of a reduced row echelon form', () => {
    const [rref] = DM([[1, 2], [2, 4]], ZZ).convertTo(QQ).rref();
    expect(rrefPivots(rref)).toEqual([0]);
  });

  it('reads printed MathML like xml.dom.minidom', () => {
    const printer = new MathMLContentPrinter({});
    const node = printer.print(add(x, 1));
    expect(mathmlDom(node, [], 'nodeName')).toBe('apply');
    expect(mathmlDom(node, [], 'length')).toBe(3);
    expect(mathmlDom(node, [0], 'nodeName')).toBe('plus');
    expect(mathmlDom(node, [0], 'hasChildNodes')).toBe(false);
    expect(mathmlDom(node, [], 'nodeValue')).toBe(null);
    expect(mathmlSameXml(node, [], printer.print(add(x, 1)))).toBe(true);
    expect(mathmlSameXml(node, [0], printer.print(x))).toBe(false);
    expect(() => mathmlDom(node, [9], 'nodeName')).toThrow(RangeError);
  });

  it('compares results up to dummy names as dumeq and dummy_eq', () => {
    const n = new Dummy('n'), k = new Dummy('k');
    const image = (d: Dummy) => new ImageSet(d, mul(2, pi, d), Integers);
    expect(dumeq([x, image(n)], [x, image(k)])).toBe(true);
    expect(dumeq([x, image(n), y], [x, image(k)])).toBe(true);
    expect(dumeq(image(n), [image(k)])).toBe(false);
    expect(() => dumeq([x], x)).toThrow(TypeError);
    expect(dumeq(Poly.from(add(x, 1), [x]), Poly.from(add(x, 1), [x]))).toBe(true);
    expect(dumeq(x, Poly.from(x, [x]))).toBe(false);
    expect(dumeq(rational(1), rational(2))).toBe(false);
  });

  it("checks unrad results as test_unrad1's check", () => {
    const s = new Dummy('s');
    expect(unradCheck([add(x, -1), []], [add(1, mul(-1, x)), []], s)).toBe(true);
    expect(unradCheck([add(x, -1), []], [add(x, -2), []], s)).toBe(false);
    expect(unradCheck([add(x, -1), [x, x]], [add(x, -1), []], s)).toBe(false);
    const d = new Dummy('d');
    expect(unradCheck([add(pow(d, 2), -1), [d, add(pow(d, 2), mul(-1, x))]], [add(1, mul(-1, pow(s, 2))), [s, add(pow(s, 2), mul(-1, x))]], s)).toBe(true);
  });

  it('compares sequences of substitutions as iterdicteq', () => {
    const one = new Map([[x, rational(1)]]), two = new Map([[x, rational(2)]]);
    expect(iterdicteq([one, two], [two, one])).toBe(true);
    expect(iterdicteq([one], [two])).toBe(false);
    expect(iterdicteq([one], [one, two])).toBe(false);
    expect(iterdicteq([new Map([[x, rational(1)], [y, rational(1)]])], [one])).toBe(false);
  });

  it("unifies with the test_unify operators", () => {
    const v = new Variable('x'), w = new Variable('y');
    expect([...testUnify('a', v)].map((m) => [...m])).toEqual([[[v, 'a']]]);
    expect([...testUnify(new Compound('CAdd', [1, 2]), new Compound('CAdd', [v, w]))].length).toBe(2);
    expect([...testUnify(new Compound('Add', [1, 2, 3]), new Compound('Add', [v, w]), new Map())].length).toBe(2);
    expect([...testUnify(new Compound('Other', [1, 2, 3]), new Compound('Other', [v, w]))].length).toBe(0);
  });

  it('creates tensor heads of commutation groups', () => {
    const L = TensorIndexType('L', { dummyName: 'L' });
    const [g, h] = symbols('Gcheck Hcheck');
    commutingTensorHead('G', [L], new TensorSymmetry(1, 0), g, [[h, 0]]);
    expect(TensorManager.getComm(TensorManager.commSymbols2i(g), TensorManager.commSymbols2i(h))).toBe(0);
  });

  it('checks the transformations of diophantine equations', () => {
    const [a, b, c, X, Y] = symbols('a b c X Y');
    expect(diopSimplify(mul(add(a, 1), add(a, -1))).equals(add(pow(a, 2), -1))).toBe(true);
    expect(normalTransformationOk(add(pow(a, 2), mul(3, pow(b, 2)), mul(-100, pow(c, 2))), a, b, c)).toBe(true);
    expect(normalTransformationOk(add(pow(a, 2), mul(23, b, c)), a, b, c)).toBe(true);
    expect(() => normalTransformationOk(a, a, b, c)).toThrow(TypeError);
    expect(pellTransformationOk(add(pow(a, 2), mul(-2, pow(b, 2)), -1), a, b, X, Y)).toBe(true);
    expect(pellTransformationOk(add(pow(a, 2), mul(-3, a, b), mul(-2, pow(b, 2)), -5), a, b, X, Y)).toBe(true);
    expect(() => pellTransformationOk(a, a, b, X, Y)).toThrow(TypeError);
  });

  it('evaluates NumPy expressions of sampled series', () => {
    const series = new LineOver1DRangeSeries(fn('sin', [x]), [x, mul(-1, pi), pi], '', { n: 11, adaptive: false });
    expect(numpySample({ op: 'len', args: [{ data: 0, path: [0] }] }, [series])).toBe(11);
    expect(numpySample({ op: 'not', args: [{ op: 'any', args: [{ op: 'isnan', args: [{ data: 0, path: [1] }] }] }] }, [series])).toBe(true);
    expect(numpySample({ op: 'allclose', args: [{ data: 0, path: [1] }, { data: 0, path: [1] }], rtol: 1e-5, atol: 1e-8, equal_nan: false }, [series])).toBe(true);
    expect(sampleChecks(series, [['Eq', { path: [0], view: 'shape' }, { path: [1], view: 'shape' }], ['Lt', { path: [0], view: 'min' }, { literal: 0 }]])).toBe(true);
    expect(sampleChecks(series, [['Gt', { path: [0], view: 'max' }, { literal: 4 }]])).toBe(false);
  });

  it('provides the functions that doctests define', () => {
    expect(String(termwiseQuotient([1], rational(20)))).toBe('2');
    expect(String(termwiseQuotient([], rational(400)))).toBe('4');
    expect(pollardRhoDoctestF(2n)).toBe(40959n);
    expect(applyPairsDoctestH(1n, 3n, 1n)).toBe(4n);
    expect(String(denseRelations([[y, rational(1)]], [x, y], QQ))).toBe('DMP_Python([[MPQ(1,1), MPQ(0,1)]], QQ),DMP_Python([[MPQ(1,1)]], QQ)');
    expect(() => applyPairsDoctestH(1, 3n, 1n)).toThrow(TypeError);
  });
});
