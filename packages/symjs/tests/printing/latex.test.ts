// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/printing/latex.ts.

import { describe, expect, it } from 'vitest';
import { passingModuleCases, runTestCase } from '../../../../tools/sympy-corpus/unittest-harness';
import * as sj from '../../src';
import { adjoint, exp, I, mul, pow, rational, sin, sqrt, Sym, symbol, symbols, SymFunction } from '../../src';
import { Add, Float, Fn, Integral, Limit, Mul, Order, Pow, Rational, Rel, S } from '../../src/core/nodes';
import type { FnName } from '../../src/core/nodes';
import { CosineTransform, FourierTransform, InverseLaplaceTransform, InverseSineTransform, LaplaceTransform, MellinTransform } from '../../src/integrals/transforms';
import { DotProduct, MatrixSymbol } from '../../src/matrices/expressions';
import { latex, latexEscape } from '../../src/printing/latex';
import { multilineLatex, printLatex } from '../../src/printing/printers';
import * as Sets from '../../src/sets/sets';

const A = new Sym('A', { commutative: false });
const B = new Sym('B', { commutative: false });
const [j, k, m, x, y, z] = symbols('j k m x y z');
const [, , theta] = symbols('a b theta', { real: true });
const n = sj.symbol('n', { positive: true });
const f = sj.SymFunction('f');
const R = (p: number, q = 1): Rational => Rational.of(BigInt(p), BigInt(q));

describe('adjoint and transpose (SymPy semantics)', () => {
  it('latex', () => {
    expect(latex(adjoint(mul(A, B)))).toBe('B^{\\dagger} A^{\\dagger}');
    expect(latex(adjoint(pow(A, 2)))).toBe('\\left(A^{\\dagger}\\right)^{2}');
  });
});

describe('latex', () => {
  it('prints LaTeX', () => {
    expect(latex(mul(rational(1, 2), sqrt(2)))).toBe('\\frac{\\sqrt{2}}{2}');
    expect(latex(exp(mul(I, theta)))).toBe('e^{i \\theta}');
    expect(latex(pow(sin(x), 2))).toBe('\\sin^{2}{\\left(x \\right)}');
    expect(latex(symbol('phi_1'))).toBe('\\phi_{1}');
  });
});

describe('unevaluated transforms', () => {
  const [t, s, x, k] = symbols('t s x k nu');
  const f = SymFunction('f');

  it('LaTeX like SymPy', () => {
    expect(latex(new LaplaceTransform(f(t), t, s))).toBe('\\mathcal{L}_{t}\\left[f{\\left(t \\right)}\\right]\\left(s\\right)');
    expect(latex(new InverseLaplaceTransform(f(s), s, t))).toBe('\\mathcal{L}^{-1}_{s}\\left[f{\\left(s \\right)}\\right]\\left(t\\right)');
    expect(latex(new MellinTransform(f(x), x, s))).toBe('\\mathcal{M}_{x}\\left[f{\\left(x \\right)}\\right]\\left(s\\right)');
    expect(latex(new FourierTransform(f(x), x, k))).toBe('\\mathcal{F}_{x}\\left[f{\\left(x \\right)}\\right]\\left(k\\right)');
    expect(latex(new InverseSineTransform(f(k), k, x))).toBe('\\mathcal{SIN}^{-1}_{k}\\left[f{\\left(k \\right)}\\right]\\left(x\\right)');
    expect(latex(new CosineTransform(f(x), x, k))).toBe('\\mathcal{COS}_{x}\\left[f{\\left(x \\right)}\\right]\\left(k\\right)');
  });

});

/**
 * Coverage of the LaTeX printer: every expected string was produced by
 * `sympy.latex(expr)` with SymPy 1.14.
 */

describe('latex: symbol names', () => {
  const cases: [string, string][] = [
    ['xmathring', '\\mathring{x}'],
    ['xddddot', '\\ddddot{x}'],
    ['xdddot', '\\dddot{x}'],
    ['xddot', '\\ddot{x}'],
    ['xdot', '\\dot{x}'],
    ['xcheck', '\\check{x}'],
    ['xbreve', '\\breve{x}'],
    ['xacute', '\\acute{x}'],
    ['xgrave', '\\grave{x}'],
    ['xtilde', '\\tilde{x}'],
    ['xhat', '\\hat{x}'],
    ['xbar', '\\bar{x}'],
    ['xvec', '\\vec{x}'],
    ['xprime', "{x}'"],
    ['xprm', "{x}'"],
    ['xbold', '\\boldsymbol{x}'],
    ['xbm', '\\boldsymbol{x}'],
    ['xcal', '\\mathcal{x}'],
    ['xscr', '\\mathscr{x}'],
    ['xfrak', '\\mathfrak{x}'],
    ['xnorm', '\\left\\|{x}\\right\\|'],
    ['xavg', '\\left\\langle{x}\\right\\rangle'],
    ['xabs', '\\left|{x}\\right|'],
    ['xmag', '\\left|{x}\\right|'],
    ['Alpha', '\\mathrm{A}'],
    ['lamda', '\\lambda'],
    ['varphi', '\\varphi'],
    ['aleph', '\\aleph'],
    ['hbar', '\\hbar'],
    ['alphahatdot', '\\dot{\\hat{\\alpha}}'],
    ['x__a', 'x^{a}'],
    ['x__a_b', 'x^{a}_{b}'],
    ['x_a_b', 'x_{a b}'],
    ['x^a', 'x^{a}'],
    ['x_{ab}', 'x_{ab}'],
    ['x1', 'x_{1}'],
    ['Gamma', '\\Gamma'],
    ['Lambda_2', '\\Lambda_{2}'],
    ['dot', 'dot'],
    ['x_2__3', 'x^{3}_{2}'],
    ['x__2__3', 'x^{2 3}'],
  ];
  for (const [name, tex] of cases) it(name, () => expect(latex(sj.symbol(name))).toBe(tex));
});

describe('latex: expressions', () => {
  const cases: [string, () => sj.Expr, string][] = [
    ['re(x)**2', () => sj.pow(sj.re(x), 2), '\\left(\\operatorname{re}{\\left(x\\right)}\\right)^{2}'],
    ['im(x)', () => sj.im(x), '\\operatorname{im}{\\left(x\\right)}'],
    ['im(x)**3', () => sj.pow(sj.im(x), 3), '\\left(\\operatorname{im}{\\left(x\\right)}\\right)^{3}'],
    ['airyai(x)**2', () => sj.pow(sj.airyai(x), 2), 'Ai^{2}\\left(x\\right)'],
    ['airybiprime(x)', () => sj.airybiprime(x), 'Bi^\\prime\\left(x\\right)'],
    ['airyaiprime(x)**2', () => sj.pow(sj.airyaiprime(x), 2), '{Ai^\\prime}^{2}\\left(x\\right)'],
    ['airybi(x)', () => sj.airybi(x), 'Bi\\left(x\\right)'],
    ['besselj(n,x)**2', () => sj.pow(sj.besselj(n, x), 2), 'J^{2}_{n}\\left(x\\right)'],
    ['bessely(1,x)', () => sj.bessely(1, x), 'Y_{1}\\left(x\\right)'],
    ['Abs(x)**2', () => sj.pow(sj.Abs(x), 2), '\\left|{x}\\right|^{2}'],
    ['conjugate(x)**2', () => sj.pow(sj.conjugate(x), 2), '\\overline{x}^{2}'],
    ['adjoint(x)', () => sj.adjoint(x), '\\overline{x}'],
    ['adjoint(x)**2', () => sj.pow(sj.adjoint(x), 2), '\\overline{x}^{2}'],
    ['Float(1.0e20)', () => sj.float('1.0e20'), '1.0 \\cdot 10^{20}'],
    ['Float(1.5e-10)', () => sj.float('1.5e-10'), '1.5 \\cdot 10^{-10}'],
    ['Float(2.5)', () => sj.float('2.5'), '2.5'],
    ['Ne(x,y)', () => sj.Ne(x, y), 'x \\neq y'],
    ['Lt(x,y)', () => sj.Lt(x, y), 'x < y'],
    ['Le(x,y)', () => sj.Le(x, y), 'x \\leq y'],
    ['Gt(x,y)', () => sj.Gt(x, y), 'x > y'],
    ['Ge(x,y)', () => sj.Ge(x, y), 'x \\geq y'],
    ['Eq(x,y)', () => sj.Eq(x, y), 'x = y'],
    ['Piecewise otherwise', () => sj.Piecewise([x, sj.Lt(x, 0)], [y, true]), '\\begin{cases} x & \\text{for}\\: x < 0 \\\\y & \\text{otherwise} \\end{cases}'],
    ['Piecewise conditions', () => sj.Piecewise([x, sj.Lt(x, 0)], [y, sj.Gt(x, 1)]), '\\begin{cases} x & \\text{for}\\: x < 0 \\\\y & \\text{for}\\: x > 1 \\end{cases}'],
    ['Limit(1/x,x,0,-)', () => new Limit([sj.pow(x, -1), x, R(0)], '-'), '\\lim_{x \\to 0^-} \\frac{1}{x}'],
    ['Limit(x,x,0)', () => new Limit([x, x, R(0)]), '\\lim_{x \\to 0^+} x'],
    ['Limit(sin(x)/x,x,0)', () => new Limit([sj.mul(sj.sin(x), sj.pow(x, -1)), x, R(0)]), '\\lim_{x \\to 0^+}\\left(\\frac{\\sin{\\left(x \\right)}}{x}\\right)'],
    ['Limit(x+1,x,0,+-)', () => new Limit([sj.add(x, 1), x, R(0)], '+-'), '\\lim_{x \\to 0}\\left(x + 1\\right)'],
    ['Limit(x,x,0,+-)', () => new Limit([x, x, R(0)], '+-'), '\\lim_{x \\to 0} x'],
    ['Limit(1/x,x,oo)', () => new Limit([sj.pow(x, -1), x, S.Infinity], '-'), '\\lim_{x \\to \\infty} \\frac{1}{x}'],
    ['Limit(x**2,x,-oo)', () => new Limit([sj.pow(x, 2), x, S.NegativeInfinity]), '\\lim_{x \\to -\\infty} x^{2}'],
    ['O(x - 1, (x, 1))', () => sj.O(sj.add(x, -1), x, 1), 'O\\left(x - 1; x\\rightarrow 1\\right)'],
    ['O((x - 1)**2, (x, 1))', () => sj.O(sj.pow(sj.add(x, -1), 2), x, 1), 'O\\left(\\left(x - 1\\right)^{2}; x\\rightarrow 1\\right)'],
    ['O(1)', () => sj.O(1), 'O\\left(1\\right)'],
    ['O(x**2)', () => sj.O(sj.pow(x, 2)), 'O\\left(x^{2}\\right)'],
    ['O(x,(x,oo))', () => new Order([x, x, S.Infinity]), 'O\\left(x; x\\rightarrow \\infty\\right)'],
    ['Derivative(f(x),x)', () => sj.Derivative(f(x), x), '\\frac{d}{d x} f{\\left(x \\right)}'],
    ['Derivative(f(x),x,2)', () => sj.Derivative(f(x), [x, 2]), '\\frac{d^{2}}{d x^{2}} f{\\left(x \\right)}'],
    ['Derivative(f(x,y),x,y)', () => sj.Derivative(f(x, y), x, y), '\\frac{\\partial^{2}}{\\partial y\\partial x} f{\\left(x,y \\right)}'],
    ['Derivative(f(x,y),x,2,y)', () => sj.Derivative(f(x, y), [x, 2], y), '\\frac{\\partial^{3}}{\\partial y\\partial x^{2}} f{\\left(x,y \\right)}'],
    ['Derivative(x*y**2+f(x),x)', () => sj.Derivative(sj.add(sj.mul(x, sj.pow(y, 2)), f(x)), x), '\\frac{\\partial}{\\partial x} \\left(x y^{2} + f{\\left(x \\right)}\\right)'],
    ['Integral(x,(x,0,1))', () => new Integral([x, x, R(0), R(1)]), '\\int\\limits_{0}^{1} x\\, dx'],
    ['Integral(x+1,x)', () => new Integral([sj.add(x, 1), x]), '\\int \\left(x + 1\\right)\\, dx'],
    ['nested Integral', () => new Integral([new Integral([sj.mul(x, y), x, R(0), R(1)]), y, R(0), R(2)]), '\\int\\limits_{0}^{2}\\int\\limits_{0}^{1} x y\\, dx\\, dy'],
    ['f(x)**2', () => sj.pow(f(x), 2), 'f^{2}{\\left(x \\right)}'],
    ['f(x,y)', () => f(x, y), 'f{\\left(x,y \\right)}'],
    ['Float(1.5)**x', () => sj.pow(new Float(1.5), x), '{1.5}^{x}'],
    ['x**(-pi)', () => sj.pow(x, sj.neg(S.Pi)), 'x^{- \\pi}'],
    ['x**(-n)', () => sj.pow(x, sj.neg(n)), 'x^{- n}'],
    ['x**(-1/2)', () => sj.pow(x, R(-1, 2)), '\\frac{1}{\\sqrt{x}}'],
    ['x**(-1/3)', () => sj.pow(x, R(-1, 3)), '\\frac{1}{\\sqrt[3]{x}}'],
    ['x**(1/3)', () => sj.pow(x, R(1, 3)), '\\sqrt[3]{x}'],
    ['-2*x', () => sj.mul(-2, x), '- 2 x'],
    ['-x/y', () => sj.mul(sj.neg(x), sj.pow(y, -1)), '- \\frac{x}{y}'],
    ['-2*x/3', () => sj.mul(R(-2, 3), x), '- \\frac{2 x}{3}'],
    ['2*x/3', () => sj.mul(R(2, 3), x), '\\frac{2 x}{3}'],
    ['y/x**2', () => sj.mul(sj.pow(x, -2), y), '\\frac{y}{x^{2}}'],
    ['sin(x)**2', () => sj.pow(sj.sin(x), 2), '\\sin^{2}{\\left(x \\right)}'],
    ['x**y**z', () => sj.pow(x, sj.pow(y, z)), 'x^{y^{z}}'],
    ['(x+1)**2', () => sj.pow(sj.add(x, 1), 2), '\\left(x + 1\\right)^{2}'],
    ['true', () => S.true, '\\text{True}'],
    ['false', () => S.false, '\\text{False}'],
    ['Catalan', () => S.Catalan, 'G'],
    ['GoldenRatio', () => S.GoldenRatio, '\\phi'],
    ['EulerGamma', () => S.EulerGamma, '\\gamma'],
    ['TribonacciConstant', () => S.TribonacciConstant, '\\text{TribonacciConstant}'],
    ['zoo', () => S.ComplexInfinity, '\\tilde{\\infty}'],
    ['nan', () => S.NaN, '\\text{NaN}'],
    ['-oo', () => S.NegativeInfinity, '-\\infty'],
    ['exp(x)', () => sj.exp(x), 'e^{x}'],
    ['sqrt(x)/y', () => sj.mul(sj.sqrt(x), sj.pow(y, -1)), '\\frac{\\sqrt{x}}{y}'],
    ['x**(-3/2)', () => sj.pow(x, R(-3, 2)), '\\frac{1}{x^{\\frac{3}{2}}}'],
    ['Mul(-1,x+1,evaluate=False)', () => new Mul([R(-1), sj.add(x, 1)]), '- (x + 1)'],
    ['Mul(2,3,evaluate=False)', () => new Mul([R(2), R(3)]), '2 \\cdot 3'],
    ['Add(x,Add(y,z),evaluate=False)', () => new Add([x, new Add([y, z])]), 'x + \\left(y + z\\right)'],
    ['(x+1)*(y+2)', () => sj.mul(sj.add(x, 1), sj.add(y, 2)), '\\left(x + 1\\right) \\left(y + 2\\right)'],
    ['x*(-y)', () => sj.mul(x, sj.neg(y)), '- x y'],
    ['Mul(x,Mul(-1,y),evaluate=False)', () => new Mul([x, new Mul([R(-1), y])]), 'x \\left(- y\\right)'],
    ['Integral(x**2+1,(x,0,1))', () => new Integral([sj.add(sj.pow(x, 2), 1), x, R(0), R(1)]), '\\int\\limits_{0}^{1} \\left(x^{2} + 1\\right)\\, dx'],
    ['Derivative(x**2+f(x),x)', () => sj.Derivative(sj.add(sj.pow(x, 2), f(x)), x), '\\frac{d}{d x} \\left(x^{2} + f{\\left(x \\right)}\\right)'],
    ['Mul(1/2,x,evaluate=False)', () => new Mul([R(1, 2), x]), '\\frac{x}{2}'],
    ['x**(1/y)', () => sj.pow(x, sj.pow(y, -1)), 'x^{\\frac{1}{y}}'],
    ['Pow(x,-y)', () => new Pow(x, sj.neg(y)), 'x^{- y}'],
    ['Mul(2,sqrt(3),evaluate=False)', () => new Mul([R(2), sj.sqrt(3)]), '2 \\sqrt{3}'],
  ];
  for (const [label, build, tex] of cases) it(label, () => expect(latex(build())).toBe(tex));
});

describe('latex: functions with their own SymPy printer', () => {
  const x1 = sj.add(x, 1);
  const y2 = sj.mul(2, y);
  // [name, args, latex(f(args, evaluate=False)), latex(Pow(f(args), 2, evaluate=False))]
  const cases: [FnName, sj.Expr[], string, string][] = [
  ["gamma", [x], "\\Gamma\\left(x\\right)", "\\Gamma^{2}\\left(x\\right)"],
  ["gamma", [x1], "\\Gamma\\left(x + 1\\right)", "\\Gamma^{2}\\left(x + 1\\right)"],
  ["zeta", [x], "\\zeta\\left(x\\right)", "\\zeta^{2}\\left(x\\right)"],
  ["zeta", [x1], "\\zeta\\left(x + 1\\right)", "\\zeta^{2}\\left(x + 1\\right)"],
  ["zeta", [x, y], "\\zeta\\left(x, y\\right)", "\\zeta^{2}\\left(x, y\\right)"],
  ["zeta", [x1, y2], "\\zeta\\left(x + 1, 2 y\\right)", "\\zeta^{2}\\left(x + 1, 2 y\\right)"],
  ["Chi", [x], "\\operatorname{Chi}\\left(x\\right)", "\\operatorname{Chi}^{2}\\left(x\\right)"],
  ["Chi", [x1], "\\operatorname{Chi}\\left(x + 1\\right)", "\\operatorname{Chi}^{2}\\left(x + 1\\right)"],
  ["fresnels", [x], "S\\left(x\\right)", "S^{2}\\left(x\\right)"],
  ["fresnels", [x1], "S\\left(x + 1\\right)", "S^{2}\\left(x + 1\\right)"],
  ["fresnelc", [x], "C\\left(x\\right)", "C^{2}\\left(x\\right)"],
  ["fresnelc", [x1], "C\\left(x + 1\\right)", "C^{2}\\left(x + 1\\right)"],
  ["lowergamma", [x, y], "\\gamma\\left(x, y\\right)", "\\gamma^{2}\\left(x, y\\right)"],
  ["lowergamma", [x1, y2], "\\gamma\\left(x + 1, 2 y\\right)", "\\gamma^{2}\\left(x + 1, 2 y\\right)"],
  ["uppergamma", [x, y], "\\Gamma\\left(x, y\\right)", "\\Gamma^{2}\\left(x, y\\right)"],
  ["uppergamma", [x1, y2], "\\Gamma\\left(x + 1, 2 y\\right)", "\\Gamma^{2}\\left(x + 1, 2 y\\right)"],
  ["mobius", [x], "\\mu\\left(x\\right)", "\\mu^{2}\\left(x\\right)"],
  ["mobius", [x1], "\\mu\\left(x + 1\\right)", "\\mu^{2}\\left(x + 1\\right)"],
  ["bernoulli", [x], "B_{x}", "B_{x}^{2}"],
  ["bernoulli", [x1], "B_{x + 1}", "B_{x + 1}^{2}"],
  ["bernoulli", [x, y], "B_{x}\\left(y\\right)", "B_{x}^{2}\\left(y\\right)"],
  ["bernoulli", [x1, y2], "B_{x + 1}\\left(2 y\\right)", "B_{x + 1}^{2}\\left(2 y\\right)"],
  ["genocchi", [x], "G_{x}", "G_{x}^{2}"],
  ["genocchi", [x1], "G_{x + 1}", "G_{x + 1}^{2}"],
  ["genocchi", [x, y], "G_{x}\\left(y\\right)", "G_{x}^{2}\\left(y\\right)"],
  ["genocchi", [x1, y2], "G_{x + 1}\\left(2 y\\right)", "G_{x + 1}^{2}\\left(2 y\\right)"],
  ["bell", [x], "B_{x}", "B_{x}^{2}"],
  ["bell", [x1], "B_{x + 1}", "B_{x + 1}^{2}"],
  ["bell", [x, y], "B_{x}\\left(y\\right)", "B_{x}^{2}\\left(y\\right)"],
  ["bell", [x1, y2], "B_{x + 1}\\left(2 y\\right)", "B_{x + 1}^{2}\\left(2 y\\right)"],
  ["fibonacci", [x], "F_{x}", "F_{x}^{2}"],
  ["fibonacci", [x1], "F_{x + 1}", "F_{x + 1}^{2}"],
  ["fibonacci", [x, y], "F_{x}\\left(y\\right)", "F_{x}^{2}\\left(y\\right)"],
  ["fibonacci", [x1, y2], "F_{x + 1}\\left(2 y\\right)", "F_{x + 1}^{2}\\left(2 y\\right)"],
  ["tribonacci", [x], "T_{x}", "T_{x}^{2}"],
  ["tribonacci", [x1], "T_{x + 1}", "T_{x + 1}^{2}"],
  ["tribonacci", [x, y], "T_{x}\\left(y\\right)", "T_{x}^{2}\\left(y\\right)"],
  ["tribonacci", [x1, y2], "T_{x + 1}\\left(2 y\\right)", "T_{x + 1}^{2}\\left(2 y\\right)"],
  ["totient", [x], "\\phi\\left(x\\right)", "\\left(\\phi\\left(x\\right)\\right)^{2}"],
  ["totient", [x1], "\\phi\\left(x + 1\\right)", "\\left(\\phi\\left(x + 1\\right)\\right)^{2}"],
  ["reduced_totient", [x], "\\lambda\\left(x\\right)", "\\left(\\lambda\\left(x\\right)\\right)^{2}"],
  ["reduced_totient", [x1], "\\lambda\\left(x + 1\\right)", "\\left(\\lambda\\left(x + 1\\right)\\right)^{2}"],
  ["primenu", [x], "\\nu\\left(x\\right)", "\\left(\\nu\\left(x\\right)\\right)^{2}"],
  ["primenu", [x1], "\\nu\\left(x + 1\\right)", "\\left(\\nu\\left(x + 1\\right)\\right)^{2}"],
  ["primeomega", [x], "\\Omega\\left(x\\right)", "\\left(\\Omega\\left(x\\right)\\right)^{2}"],
  ["primeomega", [x1], "\\Omega\\left(x + 1\\right)", "\\left(\\Omega\\left(x + 1\\right)\\right)^{2}"],
  ["besselj", [x, y], "J_{x}\\left(y\\right)", "J^{2}_{x}\\left(y\\right)"],
  ["besselj", [x1, y2], "J_{x + 1}\\left(2 y\\right)", "J^{2}_{x + 1}\\left(2 y\\right)"],
  ["jn", [x, y], "j_{x}\\left(y\\right)", "j^{2}_{x}\\left(y\\right)"],
  ["jn", [x1, y2], "j_{x + 1}\\left(2 y\\right)", "j^{2}_{x + 1}\\left(2 y\\right)"],
  ["yn", [x, y], "y_{x}\\left(y\\right)", "y^{2}_{x}\\left(y\\right)"],
  ["yn", [x1, y2], "y_{x + 1}\\left(2 y\\right)", "y^{2}_{x + 1}\\left(2 y\\right)"],
  ["log", [x], "\\log{\\left(x \\right)}", "\\log{\\left(x \\right)}^{2}"],
  ["log", [x1], "\\log{\\left(x + 1 \\right)}", "\\log{\\left(x + 1 \\right)}^{2}"],
  ["floor", [x], "\\left\\lfloor{x}\\right\\rfloor", "\\left\\lfloor{x}\\right\\rfloor^{2}"],
  ["floor", [x1], "\\left\\lfloor{x + 1}\\right\\rfloor", "\\left\\lfloor{x + 1}\\right\\rfloor^{2}"],
  ["ceiling", [x], "\\left\\lceil{x}\\right\\rceil", "\\left\\lceil{x}\\right\\rceil^{2}"],
  ["ceiling", [x1], "\\left\\lceil{x + 1}\\right\\rceil", "\\left\\lceil{x + 1}\\right\\rceil^{2}"],
  ["frac", [x], "\\operatorname{frac}{\\left(x\\right)}", "\\operatorname{frac}{\\left(x\\right)}^{2}"],
  ["frac", [x1], "\\operatorname{frac}{\\left(x + 1\\right)}", "\\operatorname{frac}{\\left(x + 1\\right)}^{2}"],
  ["factorial", [x], "x!", "x!^{2}"],
  ["factorial", [x1], "\\left(x + 1\\right)!", "\\left(x + 1\\right)!^{2}"],
  ["factorial2", [x], "x!!", "x!!^{2}"],
  ["factorial2", [x1], "\\left(x + 1\\right)!!", "\\left(x + 1\\right)!!^{2}"],
  ["subfactorial", [x], "!x", "\\left(!x\\right)^{2}"],
  ["subfactorial", [x1], "!\\left(x + 1\\right)", "\\left(!\\left(x + 1\\right)\\right)^{2}"],
  ["catalan", [x], "C_{x}", "C_{x}^{2}"],
  ["catalan", [x1], "C_{x + 1}", "C_{x + 1}^{2}"],
  ["lucas", [x], "L_{x}", "L_{x}^{2}"],
  ["lucas", [x1], "L_{x + 1}", "L_{x + 1}^{2}"],
  ["binomial", [x, y], "{\\binom{x}{y}}", "{\\binom{x}{y}}^{2}"],
  ["binomial", [x1, y2], "{\\binom{x + 1}{2 y}}", "{\\binom{x + 1}{2 y}}^{2}"],
  ["expint", [x, y], "\\operatorname{E}_{x}\\left(y\\right)", "\\operatorname{E}_{x}^{2}\\left(y\\right)"],
  ["expint", [x1, y2], "\\operatorname{E}_{x + 1}\\left(2 y\\right)", "\\operatorname{E}_{x + 1}^{2}\\left(2 y\\right)"],
  ["ff", [x, y], "{\\left(x\\right)}_{y}", "\\left({\\left(x\\right)}_{y}\\right)^{2}"],
  ["ff", [x1, y2], "{\\left(x + 1\\right)}_{\\left(2 y\\right)}", "\\left({\\left(x + 1\\right)}_{\\left(2 y\\right)}\\right)^{2}"],
  ["rf", [x, y], "{x}^{\\left(y\\right)}", "\\left({x}^{\\left(y\\right)}\\right)^{2}"],
  ["rf", [x1, y2], "{\\left(x + 1\\right)}^{\\left(2 y\\right)}", "\\left({\\left(x + 1\\right)}^{\\left(2 y\\right)}\\right)^{2}"],
  ["LambertW", [x], "W\\left(x\\right)", "W^{2}\\left(x\\right)"],
  ["LambertW", [x1], "W\\left(x + 1\\right)", "W^{2}\\left(x + 1\\right)"],
  ["LambertW", [x, y], "W_{y}\\left(x\\right)", "W^{2}_{y}\\left(x\\right)"],
  ["LambertW", [x1, y2], "W_{2 y}\\left(x + 1\\right)", "W^{2}_{2 y}\\left(x + 1\\right)"],
  ["euler", [x], "E_{x}", "E_{x}^{2}"],
  ["euler", [x1], "E_{x + 1}", "E_{x + 1}^{2}"],
  ["euler", [x, y], "E_{x}\\left(y\\right)", "E_{x}^{2}\\left(y\\right)"],
  ["euler", [x1, y2], "E_{x + 1}\\left(2 y\\right)", "E_{x + 1}^{2}\\left(2 y\\right)"],
  ["divisor_sigma", [x, y], "\\sigma_y\\left(x\\right)", "\\sigma^{2}_y\\left(x\\right)"],
  ["divisor_sigma", [x1, y2], "\\sigma_2 y\\left(x + 1\\right)", "\\sigma^{2}_2 y\\left(x + 1\\right)"],
  ["KroneckerDelta", [x, y], "\\delta_{x y}", "\\left(\\delta_{x y}\\right)^{2}"],
  ["Max", [x, y], "\\max\\left(x, y\\right)", "\\max\\left(x, y\\right)^{2}"],
  ["Max", [x1, y2], "\\max\\left(2 y, x + 1\\right)", "\\max\\left(2 y, x + 1\\right)^{2}"],
  ["Min", [x, y], "\\min\\left(x, y\\right)", "\\min\\left(x, y\\right)^{2}"],
  ["Min", [x1, y2], "\\min\\left(2 y, x + 1\\right)", "\\min\\left(2 y, x + 1\\right)^{2}"],
  ["polar_lift", [x], "\\operatorname{polar\\_lift}{\\left(x \\right)}", "\\operatorname{polar\\_lift}^{2}{\\left(x \\right)}"],
  ["polar_lift", [x1], "\\operatorname{polar\\_lift}{\\left(x + 1 \\right)}", "\\operatorname{polar\\_lift}^{2}{\\left(x + 1 \\right)}"],
  ["exp_polar", [x], "e^{x}", "\\left(e^{x}\\right)^{2}"],
  ["exp_polar", [x1], "e^{x + 1}", "\\left(e^{x + 1}\\right)^{2}"],
  ["atan2", [x, y], "\\operatorname{atan}_{2}{\\left(x,y \\right)}", "\\operatorname{atan}_{2}^{2}{\\left(x,y \\right)}"],
  ["atan2", [x1, y2], "\\operatorname{atan}_{2}{\\left(x + 1,2 y \\right)}", "\\operatorname{atan}_{2}^{2}{\\left(x + 1,2 y \\right)}"],
  ["erf2", [x, y], "\\operatorname{erf}_{2}{\\left(x,y \\right)}", "\\operatorname{erf}_{2}^{2}{\\left(x,y \\right)}"],
  ["erf2", [x1, y2], "\\operatorname{erf}_{2}{\\left(x + 1,2 y \\right)}", "\\operatorname{erf}_{2}^{2}{\\left(x + 1,2 y \\right)}"],
  ["polygamma", [x, y], "\\operatorname{polygamma}{\\left(x,y \\right)}", "\\operatorname{polygamma}^{2}{\\left(x,y \\right)}"],
  ["polygamma", [x1, y2], "\\operatorname{polygamma}{\\left(x + 1,2 y \\right)}", "\\operatorname{polygamma}^{2}{\\left(x + 1,2 y \\right)}"],
  ["Si", [x], "\\operatorname{Si}{\\left(x \\right)}", "\\operatorname{Si}^{2}{\\left(x \\right)}"],
  ["Si", [x1], "\\operatorname{Si}{\\left(x + 1 \\right)}", "\\operatorname{Si}^{2}{\\left(x + 1 \\right)}"],
  ["sign", [x], "\\operatorname{sign}{\\left(x \\right)}", "\\operatorname{sign}^{2}{\\left(x \\right)}"],
  ["sign", [x1], "\\operatorname{sign}{\\left(x + 1 \\right)}", "\\operatorname{sign}^{2}{\\left(x + 1 \\right)}"],
  ["harmonic", [x], "\\operatorname{harmonic}{\\left(x \\right)}", "\\operatorname{harmonic}^{2}{\\left(x \\right)}"],
  ["harmonic", [x1], "\\operatorname{harmonic}{\\left(x + 1 \\right)}", "\\operatorname{harmonic}^{2}{\\left(x + 1 \\right)}"],
    ['beta', [x, y], '\\operatorname{B}\\left(x, y\\right)', '\\operatorname{B}^{2}\\left(x, y\\right)'],
    ['beta', [x], '\\operatorname{B}\\left(x, x\\right)', '\\operatorname{B}^{2}\\left(x, x\\right)'],
    // SymPy evaluates divisor_sigma(x) to divisor_sigma(x, 1); its printer's one-argument form
    ['divisor_sigma', [x], '\\sigma\\left(x\\right)', '\\sigma^{2}\\left(x\\right)'],
    ['KroneckerDelta', [x1, y2], '\\delta_{x + 1, 2 y}', '\\left(\\delta_{x + 1, 2 y}\\right)^{2}'],
  ];
  for (const [name, args, tex, tex2] of cases) {
    it(`${name}(${args.map(sj.str).join(', ')})`, () => {
      const e = new Fn(name, args);
      expect(latex(e)).toBe(tex);
      expect(latex(new Pow(e, R(2)))).toBe(tex2);
    });
  }
  // SymPy _print_beta formats the arguments with str (B(x + 1, 2*y))\\; the LaTeX form of the arguments is kept here
  it('beta with compound arguments prints them in LaTeX', () => {
    expect(latex(new Fn('beta', [x1, y2]))).toBe('\\operatorname{B}\\left(x + 1, 2 y\\right)');
  });
});

describe('latex: undefined function names and other forms', () => {
  const cases: [string, () => sj.Expr, string][] = [
    ['f_a(x)', () => sj.SymFunction('f_a')(x), 'f_{a}{\\left(x \\right)}'],
    ['f_a(x)**2', () => sj.pow(sj.SymFunction('f_a')(x), 2), 'f_{a}^{2}{\\left(x \\right)}'],
    ['f__b(x)', () => sj.SymFunction('f__b')(x), 'f^{b}{\\left(x \\right)}'],
    ['f__b(x)**2', () => sj.pow(sj.SymFunction('f__b')(x), 2), '\\left(f^{b}\\right)^{2}{\\left(x \\right)}'],
    ['my_func(x)', () => sj.SymFunction('my_func')(x), '\\operatorname{my}_{func}{\\left(x \\right)}'],
    ['my_func(x)**2', () => sj.pow(sj.SymFunction('my_func')(x), 2), '\\operatorname{my}_{func}^{2}{\\left(x \\right)}'],
    ['Gamma1(x)', () => sj.SymFunction('Gamma1')(x), '\\Gamma_{1}{\\left(x \\right)}'],
    ['alpha(x)', () => sj.SymFunction('alpha')(x), '\\alpha{\\left(x \\right)}'],
    ['f_a__b(x)', () => sj.SymFunction('f_a__b')(x), 'f^{b}_{a}{\\left(x \\right)}'],
    ['xi_1(x, y)', () => sj.SymFunction('xi_1')(x, y), '\\xi_{1}{\\left(x,y \\right)}'],
    ['x__a**2', () => sj.pow(sj.symbol('x__a'), 2), '\\left(x^{a}\\right)^{2}'],
    ['Derivative(f(x__a), (x__a, 2))', () => sj.Derivative(sj.SymFunction('f')(sj.symbol('x__a')), [sj.symbol('x__a'), 2]), '\\frac{d^{2}}{d \\left(x^{a}\\right)^{2}} f{\\left(x^{a} \\right)}'],
    ['y*x**(-n)', () => sj.mul(y, sj.pow(x, sj.neg(n))), 'x^{- n} y'],
    ['y*x**(-pi)', () => sj.mul(y, sj.pow(x, sj.neg(S.Pi))), '\\frac{y}{x^{\\pi}}'],
    ['-2*x*y', () => sj.mul(-2, x, y), '- 2 x y'],
    ['-1/2', () => R(-1, 2), '- \\frac{1}{2}'],
    ['Sum(k, (k, 1, n))', () => sj.Sum(k, [k, 1, m]), '\\sum_{k=1}^{m} k'],
    ['Sum(k + 1, (k, 1, n))', () => sj.Sum(sj.add(k, 1), [k, 1, m]), '\\sum_{k=1}^{m} \\left(k + 1\\right)'],
    ['Sum(k*j, (k, 1, m), (j, 0, 2))', () => sj.Sum(sj.mul(k, j), [k, 1, m], [j, 0, 2]), '\\sum_{\\substack{1 \\leq k \\leq m\\\\0 \\leq j \\leq 2}} j k'],
    ['Product(k, (k, 1, m))', () => sj.Product(k, [k, 1, m]), '\\prod_{k=1}^{m} k'],
    ['Product(k + 1, (k, 1, m), (j, 1, 3))', () => sj.Product(sj.add(k, 1), [k, 1, m], [j, 1, 3]), '\\prod_{\\substack{1 \\leq k \\leq m\\\\1 \\leq j \\leq 3}} \\left(k + 1\\right)'],
  ];
  for (const [label, build, tex] of cases) it(label, () => expect(latex(build())).toBe(tex));
});

describe('latex: sets', () => {
  const I01 = Sets.interval(0, 1);
  const I23 = Sets.interval(2, 3);
  const cases: [string, () => sj.Expr, string][] = [
    ['Interval(0, 1)', () => I01, '\\left[0, 1\\right]'],
    ['Interval.open(0, 1)', () => Sets.openInterval(0, 1), '\\left(0, 1\\right)'],
    ['Interval.Lopen(0, x)', () => Sets.Lopen(0, x), '\\left(0, x\\right]'],
    ['Interval.Ropen(-oo, 1)', () => Sets.Ropen(S.NegativeInfinity, 1), '\\left(-\\infty, 1\\right)'],
    ['Interval(x, x) node', () => new Sets.Interval(x, x, false, false), '\\left\\{x\\right\\}'],
    ['FiniteSet(y, 1, x)', () => Sets.finiteSet(y, 1, x), '\\left\\{1, x, y\\right\\}'],
    ['EmptySet', () => Sets.EmptySet, '\\emptyset'],
    ['UniversalSet', () => Sets.UniversalSet, '\\mathbb{U}'],
    ['Reals', () => Sets.Reals, '\\mathbb{R}'],
    ['Integers', () => Sets.Integers, '\\mathbb{Z}'],
    ['Naturals', () => Sets.Naturals, '\\mathbb{N}'],
    ['Naturals0', () => Sets.Naturals0, '\\mathbb{N}_0'],
    ['Complexes', () => Sets.Complexes, '\\mathbb{C}'],
    ['Union(Interval(2, 3), Interval(0, 1))', () => Sets.union(I23, I01), '\\left[0, 1\\right] \\cup \\left[2, 3\\right]'],
    ['Intersection(Interval(0, x), FiniteSet(y), evaluate=False)', () => new Sets.SetOp('Intersection', [Sets.interval(0, x), Sets.finiteSet(y)]), '\\left[0, x\\right] \\cap \\left\\{y\\right\\}'],
    ['Complement(Interval(0, 1), FiniteSet(x), evaluate=False)', () => new Sets.SetOp('Complement', [I01, Sets.finiteSet(x)]), '\\left[0, 1\\right] \\setminus \\left\\{x\\right\\}'],
    [
      'Intersection(Union(Interval(0, 1), Interval(2, 3)), Interval(x, y), evaluate=False)',
      () => new Sets.SetOp('Intersection', [new Sets.SetOp('Union', [I01, I23]), Sets.interval(x, y)]),
      '\\left(\\left[0, 1\\right] \\cup \\left[2, 3\\right]\\right) \\cap \\left[x, y\\right]',
    ],
    [
      'Complement(S.Reals, Union(FiniteSet(x), Interval(0, 1)), evaluate=False)',
      () => new Sets.SetOp('Complement', [Sets.Reals, new Sets.SetOp('Union', [Sets.finiteSet(x), I01])]),
      '\\mathbb{R} \\setminus \\left(\\left[0, 1\\right] \\cup \\left\\{x\\right\\}\\right)',
    ],
    ['Union(Interval(0, 1), FiniteSet(0, 5), evaluate=False)', () => new Sets.SetOp('Union', [I01, Sets.finiteSet(0, 5)]), '\\left\\{0, 5\\right\\} \\cup \\left[0, 1\\right]'],
    ['ImageSet(Lambda(x, x**2), S.Naturals)', () => new Sets.ImageSet(x, sj.pow(x, 2), Sets.Naturals), '\\left\\{x^{2}\\; \\middle|\\; x \\in \\mathbb{N}\\right\\}'],
    [
      'ConditionSet(x, Eq(sin(x), 0), S.Reals)',
      () => new Sets.ConditionSet(x, sj.Eq(sj.sin(x), 0), Sets.Reals),
      '\\left\\{x\\; \\middle|\\; x \\in \\mathbb{R} \\wedge \\sin{\\left(x \\right)} = 0 \\right\\}',
    ],
    ['ConditionSet(x, x > 0, S.UniversalSet)', () => new Sets.ConditionSet(x, sj.Gt(x, 0), Sets.UniversalSet), '\\left\\{x\\; \\middle|\\; x > 0 \\right\\}'],
  ];
  for (const [label, build, tex] of cases) it(label, () => expect(latex(build())).toBe(tex));

  it('a set or expression class the printer does not know prints as its key', () => {
    class MySet extends Sets.SetExpr {
      readonly args: readonly sj.Expr[] = [];
      get className(): string {
        return 'MySet';
      }
      protected computeKey(): string {
        return 'MySet()';
      }
    }
    // an Expr subclass outside the library's node classes
    class MyExpr extends sj.Expr {
      readonly kind = 'Extension' as const;
      readonly args: readonly sj.Expr[] = [];
      protected computeKey(): string {
        return 'MyExpr()';
      }
    }
    expect(latex(new MySet())).toBe('MySet()');
    expect(latex(new MyExpr())).toBe('MyExpr()');
  });
});

describe('latex and str: factors whose node precedence is below Mul', () => {
  // A, B = MatrixSymbol('A', 3, 1), MatrixSymbol('B', 3, 1)
  const A = MatrixSymbol('A', 3, 1);
  const B = MatrixSymbol('B', 3, 1);
  const cases: [string, () => sj.Expr, string, string][] = [
    ['2*DotProduct(A, A)', () => sj.mul(2, DotProduct(A, A)), '2*DotProduct(A, A)', '2 \\left(A \\cdot A\\right)'],
    ['x*DotProduct(A, B)', () => sj.mul(x, DotProduct(A, B)), 'x*DotProduct(A, B)', 'x \\left(A \\cdot B\\right)'],
    ['-DotProduct(A, B)', () => sj.neg(DotProduct(A, B)), '-DotProduct(A, B)', '- A \\cdot B'],
    ['DotProduct(A, B)**2', () => sj.pow(DotProduct(A, B), 2), 'DotProduct(A, B)**2', '\\left(A \\cdot B\\right)^{2}'],
    ['DotProduct(A, B) + x', () => sj.add(DotProduct(A, B), x), 'x + DotProduct(A, B)', 'x + A \\cdot B'],
    ['2*x*DotProduct(A, B)/3', () => sj.mul(R(2, 3), x, DotProduct(A, B)), '2*x*DotProduct(A, B)/3', '\\frac{2 x \\left(A \\cdot B\\right)}{3}'],
  ];
  for (const [label, build, s, tex] of cases) {
    it(label, () => {
      const e = build();
      expect(sj.str(e)).toBe(s);
      expect(latex(e)).toBe(tex);
    });
  }
});

/**
 * Coverage of the str printer and the printing sort keys: expected
 * values are SymPy 1.14 `str(expr)`, `latex(expr)` and
 * `expr.as_ordered_terms()` / `sorted(..., key=default_sort_key)`.
 */

describe('latex of negative infinity terms', () => {
  it('x - oo', () => expect(latex(sj.add(x, S.NegativeInfinity))).toBe('x - \\infty'));
  it('Add(x, -oo, evaluate=False)', () => expect(latex(new Add([x, S.NegativeInfinity]))).toBe('x - \\infty'));
  it('Pow(-oo, x, evaluate=False)', () => expect(latex(new Pow(S.NegativeInfinity, x))).toBe('\\left(-\\infty\\right)^{x}'));
  it('-oo*x/y', () => expect(latex(sj.mul(S.NegativeInfinity, x, sj.pow(y, -1)))).toBe('- \\frac{\\infty x}{y}'));
  it('Pow(-oo*x, 2, evaluate=False)', () => expect(latex(new Pow(sj.mul(S.NegativeInfinity, x), R(2)))).toBe('\\left(- \\infty x\\right)^{2}'));
  it('-oo*x + y', () => expect(latex(sj.add(sj.mul(S.NegativeInfinity, x), y))).toBe('- \\infty x + y'));
  it('Mul(-oo, x, evaluate=False)', () => expect(latex(new Mul([S.NegativeInfinity, x]))).toBe('- \\infty x'));
});

describe('latex of sequences, Range, singularity and special functions (SymPy 1.14 latex())', () => {
  const v = { a: new Sym('a'), b: new Sym('b'), n: new Sym('n'), x: new Sym('x'), y: new Sym('y'), z: new Sym('z') };
  const cases: [string, () => unknown, string][] = [
    ["SingularityFunction(x, a, n)", () => sj.SingularityFunction(v.x, v.a, v.n), "{\\left\\langle - a + x \\right\\rangle}^{n}"],
    ["SingularityFunction(x, 4, 5) + SingularityFunction(x, -3, 4)", () => sj.add(sj.SingularityFunction(v.x, 4, 5), sj.SingularityFunction(v.x, -3, 4)), "{\\left\\langle x + 3 \\right\\rangle}^{4} + {\\left\\langle x - 4 \\right\\rangle}^{5}"],
    ["SingularityFunction(x, a, n)**3", () => sj.pow(sj.SingularityFunction(v.x, v.a, v.n), 3), "{\\left({\\langle - a + x \\rangle}^{n}\\right)}^{3}"],
    ["SingularityFunction(x, 0, -1)", () => sj.SingularityFunction(v.x, 0, -1), "{\\left\\langle x \\right\\rangle}^{-1}"],
    ["SingularityFunction(x, a, 2)*x", () => sj.mul(sj.SingularityFunction(v.x, v.a, 2), v.x), "x {\\left\\langle - a + x \\right\\rangle}^{2}"],
    ["Range(1, 10)", () => Sets.Range.of(1, 10), "\\left\\{1, 2, \\ldots, 9\\right\\}"],
    ["Range(1, 10, 2)", () => Sets.Range.of(1, 10, 2), "\\left\\{1, 3, \\ldots, 9\\right\\}"],
    ["Range(0, oo, 2)", () => Sets.Range.of(0, S.Infinity, 2), "\\left\\{0, 2, \\ldots\\right\\}"],
    ["Range(-oo, 0)", () => Sets.Range.of(S.NegativeInfinity, 0), "\\left\\{\\ldots, -2, -1\\right\\}"],
    ["Range(-oo, oo)", () => Sets.Range.of(S.NegativeInfinity, S.Infinity), "\\left\\{\\ldots, -1, 0, 1, \\ldots\\right\\}"],
    ["Range(10, 1, -1)", () => Sets.Range.of(10, 1, -1), "\\left\\{10, 9, \\ldots, 2\\right\\}"],
    ["Range(5, 6)", () => Sets.Range.of(5, 6), "\\left\\{5\\right\\}"],
    ["Range(0, 0)", () => Sets.Range.of(0, 0), "\\left\\{\\right\\}"],
    ["Range(0, -10, -3)", () => Sets.Range.of(0, -10, -3), "\\left\\{0, -3, \\ldots, -9\\right\\}"],
    ["SeqFormula(n**2, (n, 0, oo))", () => sj.SeqFormula(sj.pow(v.n, 2), [v.n, 0, S.Infinity]), "\\left[0, 1, 4, 9, \\ldots\\right]"],
    ["SeqFormula(n**2, (n, 0, 5))", () => sj.SeqFormula(sj.pow(v.n, 2), [v.n, 0, 5]), "\\left[0, 1, 4, 9, \\ldots\\right]"],
    ["SeqFormula(n**2, (n, 0, 3))", () => sj.SeqFormula(sj.pow(v.n, 2), [v.n, 0, 3]), "\\left[0, 1, 4, 9\\right]"],
    ["SeqFormula(n**2, (n, -oo, 0))", () => sj.SeqFormula(sj.pow(v.n, 2), [v.n, S.NegativeInfinity, 0]), "\\left[\\ldots, 9, 4, 1, 0\\right]"],
    ["SeqFormula(n**2, (n, a, oo))", () => sj.SeqFormula(sj.pow(v.n, 2), [v.n, v.a, S.Infinity]), "\\left\\{n^{2}\\right\\}_{n=a}^{\\infty}"],
    ["SeqPer((1, 2, 3), (n, 0, oo))", () => sj.SeqPer([1, 2, 3], [v.n, 0, S.Infinity]), "\\left[1, 2, 3, 1, \\ldots\\right]"],
    ["SeqPer((1, 2), (n, 0, 3))", () => sj.SeqPer([1, 2], [v.n, 0, 3]), "\\left[1, 2, 1, 2\\right]"],
    ["SeqAdd(SeqFormula(n**2, (n, 0, oo)), SeqPer((1, 2), (n, 0, oo)))", () => sj.SeqAdd(sj.SeqFormula(sj.pow(v.n, 2), [v.n, 0, S.Infinity]), sj.SeqPer([1, 2], [v.n, 0, S.Infinity])), "\\left[1, 3, 5, 11, \\ldots\\right]"],
    ["SeqMul(SeqFormula(n**2, (n, 0, oo)), SeqPer((1, 2), (n, 0, oo)))", () => sj.SeqMul(sj.SeqFormula(sj.pow(v.n, 2), [v.n, 0, S.Infinity]), sj.SeqPer([1, 2], [v.n, 0, S.Infinity])), "\\left[0, 2, 4, 18, \\ldots\\right]"],
    ["S.EmptySequence", () => sj.EmptySequence, "\\text{EmptySequence}"],
    ["polylog(x, y)", () => sj.polylog(v.x, v.y), "\\operatorname{Li}_{x}\\left(y\\right)"],
    ["polylog(2, x)**3", () => sj.pow(sj.polylog(2, v.x), 3), "\\operatorname{Li}_{2}^{3}\\left(x\\right)"],
    ["lerchphi(x, y, n)", () => sj.lerchphi(v.x, v.y, v.n), "\\Phi\\left(x, y, n\\right)"],
    ["lerchphi(x, y, n)**2", () => sj.pow(sj.lerchphi(v.x, v.y, v.n), 2), "\\Phi^{2}\\left(x, y, n\\right)"],
    ["elliptic_k(x)**2", () => sj.pow(sj.ellipticK(v.x), 2), "K^{2}\\left(x\\right)"],
    ["elliptic_f(x, y)", () => sj.ellipticF(v.x, v.y), "F\\left(x\\middle| y\\right)"],
    ["elliptic_e(x)", () => sj.ellipticE(v.x), "E\\left(x\\right)"],
    ["elliptic_e(x, y)", () => sj.ellipticE(v.x, v.y), "E\\left(x\\middle| y\\right)"],
    ["elliptic_e(x)**2", () => sj.pow(sj.ellipticE(v.x), 2), "E^{2}\\left(x\\right)"],
    ["elliptic_pi(x, y)", () => sj.ellipticPi(v.x, v.y), "\\Pi\\left(x\\middle| y\\right)"],
    ["elliptic_pi(x, y, z)**2", () => sj.pow(sj.ellipticPi(v.x, v.y, v.z), 2), "\\Pi^{2}\\left(x; y\\middle| z\\right)"],
    ["betainc(a, b, x, y)", () => sj.betainc(v.a, v.b, v.x, v.y), "\\operatorname{B}_{(x, y)}\\left(a, b\\right)"],
    ["betainc_regularized(a, b, x, y)**2", () => sj.pow(sj.betaincRegularized(v.a, v.b, v.x, v.y), 2), "\\operatorname{I}_{(x, y)}^{2}\\left(a, b\\right)"],
    ["dirichlet_eta(x)**2", () => sj.pow(sj.dirichletEta(v.x), 2), "\\eta^{2}\\left(x\\right)"],
    ["stieltjes(n)", () => sj.stieltjes(v.n), "\\gamma_{n}"],
    ["stieltjes(n)**2", () => sj.pow(sj.stieltjes(v.n), 2), "\\gamma_{n}^{2}"],
    ["stieltjes(n, x)**2", () => sj.pow(sj.stieltjes(v.n, v.x), 2), "\\gamma_{n}\\left(x\\right)^{2}"],
    ["meijerg(((a,), ()), ((), (b,)), z)", () => sj.meijerg([v.a], [], [], [v.b], v.z), "{G_{1, 1}^{0, 1}\\left(\\begin{matrix} a &  \\\\ & b \\end{matrix} \\middle| {z} \\right)}"],
    ["meijerg(((a,), ()), ((), (b,)), z)**2", () => sj.pow(sj.meijerg([v.a], [], [], [v.b], v.z), 2), "{{G_{1, 1}^{0, 1}\\left(\\begin{matrix} a &  \\\\ & b \\end{matrix} \\middle| {z} \\right)}}^{2}"],
    ["hyper((a, b), (x,), z)", () => sj.hyper([v.a, v.b], [v.x], v.z), "{{}_{2}F_{1}\\left(\\begin{matrix} a, b \\\\ x \\end{matrix}\\middle| {z} \\right)}"],
    ["hyper((a, b), (x,), z)**2", () => sj.pow(sj.hyper([v.a, v.b], [v.x], v.z), 2), "{{{}_{2}F_{1}\\left(\\begin{matrix} a, b \\\\ x \\end{matrix}\\middle| {z} \\right)}}^{2}"],
    ["Heaviside(x, 0)", () => sj.Heaviside(v.x, 0), "\\theta\\left(x, 0\\right)"],
    ["Heaviside(x, S.Half)", () => sj.Heaviside(v.x, S.Half), "\\theta\\left(x\\right)"],
    ["Heaviside(x)**2", () => sj.pow(sj.Heaviside(v.x), 2), "\\left(\\theta\\left(x\\right)\\right)^{2}"],
    ["DiracDelta(x)**2", () => sj.pow(sj.DiracDelta(v.x), 2), "\\left(\\delta\\left(x\\right)\\right)^{2}"],
    ["DiracDelta(x, 2)**2", () => sj.pow(sj.DiracDelta(v.x, 2), 2), "\\left(\\delta^{\\left( 2 \\right)}\\left( x \\right)\\right)^{2}"],
    ["ProductSet(Interval(0, 1), FiniteSet(1, 2))", () => sj.ProductSet(Sets.Interval.of(0, 1), Sets.FiniteSet.of(1, 2)), "\\left[0, 1\\right] \\times \\left\\{1, 2\\right\\}"],
    ["ProductSet(Interval(0, 1), Interval(0, 1), Interval(0, 1))", () => sj.ProductSet(Sets.Interval.of(0, 1), Sets.Interval.of(0, 1), Sets.Interval.of(0, 1)), "\\left[0, 1\\right]^{3}"],
    ["ProductSet(Union(Interval(0, 1), Interval(2, 3)), FiniteSet(1))", () => sj.ProductSet(sj.union(Sets.Interval.of(0, 1), Sets.Interval.of(2, 3)), Sets.FiniteSet.of(1)), "\\left(\\left[0, 1\\right] \\cup \\left[2, 3\\right]\\right) \\times \\left\\{1\\right\\}"],
    ["ComplexRegion(Interval(0, 1)*Interval(0, 2))", () => sj.ComplexRegion(sj.ProductSet(Sets.Interval.of(0, 1), Sets.Interval.of(0, 2))), "\\left\\{x + y i\\; \\middle|\\; x, y \\in \\left[0, 1\\right] \\times \\left[0, 2\\right] \\right\\}"],
    ["ComplexRegion(Interval(0, 1)*Interval(0, 2*pi), polar=True)", () => sj.ComplexRegion(sj.ProductSet(Sets.Interval.of(0, 1), Sets.Interval.of(0, sj.mul(2, S.Pi))), true), "\\left\\{r \\left(i \\sin{\\left(\\theta \\right)} + \\cos{\\left(\\theta \\right)}\\right)\\; \\middle|\\; r, \\theta \\in \\left[0, 1\\right] \\times \\left[0, 2 \\pi\\right) \\right\\}"],
    ["Contains(x, Interval(0, 1))", () => new Sets.Contains(v.x, Sets.Interval.of(0, 1)), "x \\in \\left[0, 1\\right]"],
    ["Permutation([1, 0, 2])", () => new sj.Permutation([1, 0, 2]), "\\left( 0\\; 1\\right)\\left( 2\\right)"],
  ];
  it.each(cases)('%s', (_src, build, expected) => expect(latex(build() as sj.Expr)).toBe(expected));
  it('a Range over all the integers downwards', () => {
    // SymPy latex(Range(oo, -oo, -1))
    expect(latex(Sets.Range.of(S.Infinity, S.NegativeInfinity, -1))).toBe('\\left\\{\\ldots, 1, 0, -1, \\ldots\\right\\}');
  });
  it('dirichlet_eta with two arguments keeps both', () => {
    // SymPy latex(dirichlet_eta(x, y)) is \eta\left(x\right), which drops a, although
    // dirichlet_eta(s, a) differs from dirichlet_eta(s)
    expect(latex(sj.dirichletEta(v.x, v.y))).toBe('\\eta\\left(x, y\\right)');
  });
  it('the functions as function nodes', () => {
    // the same printers for a function node and for a defined function of the same name
    expect(latex(new Fn('SingularityFunction' as FnName, [v.x, v.a, v.n]))).toBe('{\\left\\langle - a + x \\right\\rangle}^{n}');
    expect(latex(new Fn('Heaviside' as FnName, [v.x]))).toBe('\\theta\\left(x\\right)');
    expect(latex(new Fn('Heaviside' as FnName, [v.x, R(1, 2)]))).toBe('\\theta\\left(x\\right)');
    // SymPy latex(mathieuc(a, x, y))
    expect(latex(sj.mathieuc(v.a, v.x, v.y))).toBe('C\\left(a, x, y\\right)');
    // SymPy latex(Heaviside(x, 1)) and latex(Heaviside(x, S(1)/3))
    expect(latex(sj.Heaviside(v.x, 1))).toBe('\\theta\\left(x, 1\\right)');
    expect(latex(sj.Heaviside(v.x, R(1, 3)))).toBe('\\theta\\left(x, \\frac{1}{3}\\right)');
    expect(latex(new Fn('DiracDelta' as FnName, [v.x, R(0)]))).toBe('\\delta\\left(x\\right)');
    expect(latex(new Fn('DiracDelta' as FnName, [v.x, R(1)]))).toBe('\\delta^{\\left( 1 \\right)}\\left( x \\right)');
    // SymPy latex(stieltjes(n, x)), latex(elliptic_k(x))
    expect(latex(sj.stieltjes(v.n, v.x))).toBe('\\gamma_{n}\\left(x\\right)');
    expect(latex(sj.ellipticK(v.x))).toBe('K\\left(x\\right)');
    expect(latex(sj.pow(sj.ellipticF(v.x, v.y), 2))).toBe('F^{2}\\left(x\\middle| y\\right)');
    expect(latex(sj.ellipticPi(v.x, v.y, v.z))).toBe('\\Pi\\left(x; y\\middle| z\\right)');
    expect(latex(sj.pow(sj.ellipticE(v.x, v.y), 2))).toBe('E^{2}\\left(x\\middle| y\\right)');
    expect(latex(sj.pow(sj.ellipticPi(v.x, v.y), 2))).toBe('\\Pi^{2}\\left(x\\middle| y\\right)');
    expect(latex(sj.pow(sj.betainc(v.a, v.b, v.x, v.y), 2))).toBe('\\operatorname{B}_{(x, y)}^{2}\\left(a, b\\right)');
    expect(latex(sj.betaincRegularized(v.a, v.b, v.x, v.y))).toBe('\\operatorname{I}_{(x, y)}\\left(a, b\\right)');
  });
  it('a sequence with a symbolic bound that is not a SeqFormula prints itself', () => {
    // SymPy fails (SeqPer has no formula)
    const s = sj.SeqPer([1, 2], [v.n, v.a, S.Infinity]);
    expect(latex(s)).toBe(s.printLatex(latex));
  });
});

describe('the settings of the LaTeX printer (SymPy latex(expr, **settings))', () => {
  const P = (s: string): sj.Expr => sj.parseExpr(s);
  // expected values from SymPy 1.14 latex(sympify(src), **settings)
  const cases: [string, () => sj.Expr, sj.LatexOptions, string][] = [
    ["3*x**2/y {}", () => P("3*x**2/y"), {}, "\\frac{3 x^{2}}{y}"],
    ["3*x**2/y {\"fold_short_frac\": true}", () => P("3*x**2/y"), { foldShortFrac: true }, "3 x^{2} / y"],
    ["3*x**2/y {\"mode\": \"inline\"}", () => P("3*x**2/y"), { mode: "inline" }, "$3 x^{2} / y$"],
    ["(x + 1)/y {\"fold_short_frac\": true}", () => P("(x + 1)/y"), { foldShortFrac: true }, "\\left(x + 1\\right) / y"],
    ["x/(y*z**2) {\"fold_short_frac\": true}", () => P("x/(y*z**2)"), { foldShortFrac: true }, "\\frac{x}{y z^{2}}"],
    ["x/2 {\"mode\": \"inline\"}", () => P("x/2"), { mode: "inline" }, "$x / 2$"],
    ["-x/2 {\"fold_short_frac\": true}", () => P("-x/2"), { foldShortFrac: true }, "- x / 2"],
    ["x*y*z/(x + 1) {\"long_frac_ratio\": 1}", () => P("x*y*z/(x + 1)"), { longFracRatio: 1 }, "\\frac{x y z}{x + 1}"],
    ["(x + 1)*sin(x)/y {\"long_frac_ratio\": 0}", () => P("(x + 1)*sin(x)/y"), { longFracRatio: 0 }, "\\frac{1}{y} \\left(x + 1\\right) \\sin{\\left(x \\right)}"],
    ["sin(x)/y {\"long_frac_ratio\": 0}", () => P("sin(x)/y"), { longFracRatio: 0 }, "\\frac{1}{y} \\sin{\\left(x \\right)}"],
    ["x*y*sin(z)*cos(x)/(x + 2) {\"long_frac_ratio\": 1}", () => P("x*y*sin(z)*cos(x)/(x + 2)"), { longFracRatio: 1 }, "\\frac{x y}{x + 2} \\sin{\\left(z \\right)} \\cos{\\left(x \\right)}"],
    ["x*(y + 1)*z/x_1 {\"long_frac_ratio\": 0}", () => P("x*(y + 1)*z/x_1"), { longFracRatio: 0 }, "\\frac{1}{x_{1}} x z \\left(y + 1\\right)"],
    ["2*x*y {\"mul_symbol\": \"dot\"}", () => P("2*x*y"), { mulSymbol: "dot" }, "2 \\cdot x \\cdot y"],
    ["2*x*y {\"mul_symbol\": \"times\"}", () => P("2*x*y"), { mulSymbol: "times" }, "2 \\times x \\times y"],
    ["2*x*y {\"mul_symbol\": \"ldot\"}", () => P("2*x*y"), { mulSymbol: "ldot" }, "2 \\,.\\, x \\,.\\, y"],
    ["2*x*y {\"mul_symbol\": \"\\\\,\"}", () => P("2*x*y"), { mulSymbol: "\\," }, "2\\,x\\,y"],
    ["2*x*y {\"mul_symbol\": \" * \"}", () => P("2*x*y"), { mulSymbol: " * " }, "2 * x * y"],
    ["2*3**x {}", () => P("2*3**x"), {}, "2 \\cdot 3^{x}"],
    ["2*3**x {\"mul_symbol\": \"times\"}", () => P("2*3**x"), { mulSymbol: "times" }, "2 \\times 3^{x}"],
    ["2*3**x {\"mul_symbol\": \"\\\\,\"}", () => P("2*3**x"), { mulSymbol: "\\," }, "2 \\cdot 3^{x}"],
    ["2*3**x {\"mul_symbol\": \" * \"}", () => P("2*3**x"), { mulSymbol: " * " }, "2 * 3^{x}"],
    ["1.5e20*x {}", () => P("1.5e20*x"), {}, "1.5 \\cdot 10^{20} x"],
    ["1.5e20*x {\"mul_symbol\": \"times\"}", () => P("1.5e20*x"), { mulSymbol: "times" }, "1.5 \\times 10^{20} \\times x"],
    ["1.5*x {\"decimal_separator\": \"comma\"}", () => P("1.5*x"), { decimalSeparator: "comma" }, "1{,}5 x"],
    ["1.5e-20 {\"decimal_separator\": \"comma\"}", () => P("1.5e-20"), { decimalSeparator: "comma" }, "1{,}5 \\cdot 10^{-20}"],
    ["sqrt(x) {\"root_notation\": false}", () => P("sqrt(x)"), { rootNotation: false }, "x^{\\frac{1}{2}}"],
    ["x**(S(1)/3) {}", () => pow(x, R(1, 3)), {}, "\\sqrt[3]{x}"],
    ["x**(S(1)/3) {\"itex\": true}", () => pow(x, R(1, 3)), { itex: true }, "\\root{3}{x}"],
    ["x**(S(-1)/3) {}", () => pow(x, R(-1, 3)), {}, "\\frac{1}{\\sqrt[3]{x}}"],
    ["x**(S(2)/3) {\"fold_frac_powers\": true}", () => pow(x, R(2, 3)), { foldFracPowers: true }, "x^{2/3}"],
    ["sin(x)**(S(2)/3) {\"fold_frac_powers\": true}", () => pow(sin(x), R(2, 3)), { foldFracPowers: true }, "\\sin^{2/3}{\\left(x \\right)}"],
    ["f(x)**(S(2)/3) {\"fold_frac_powers\": true}", () => pow(f(x), R(2, 3)), { foldFracPowers: true }, "f^{2/3}{\\left(x \\right)}"],
    ["(x + 1)**(S(2)/3) {\"fold_frac_powers\": true}", () => pow(sj.add(x, 1), R(2, 3)), { foldFracPowers: true }, "\\left(x + 1\\right)^{2/3}"],
    ["x_1**(S(2)/3) {\"fold_frac_powers\": true}", () => pow(symbol('x_1'), R(2, 3)), { foldFracPowers: true }, "x_{1}^{2/3}"],
    ["x_1**(S(2)/3) {\"fold_frac_powers\": true, \"parenthesize_super\": false}", () => pow(symbol('x_1'), R(2, 3)), { foldFracPowers: true, parenthesizeSuper: false }, "x_{1}^{2/3}"],
    ["x_1**2 {\"parenthesize_super\": false}", () => P("x_1**2"), { parenthesizeSuper: false }, "x_{1}^{2}"],
    ["sin(x) {\"fold_func_brackets\": true}", () => P("sin(x)"), { foldFuncBrackets: true }, "\\sin {x}"],
    ["sin(2*x) {\"fold_func_brackets\": true}", () => P("sin(2*x)"), { foldFuncBrackets: true }, "\\sin {2 x}"],
    ["sin(x + 1) {\"fold_func_brackets\": true}", () => P("sin(x + 1)"), { foldFuncBrackets: true }, "\\sin{\\left(x + 1 \\right)}"],
    ["sin(x*cos(y)) {\"fold_func_brackets\": true}", () => P("sin(x*cos(y))"), { foldFuncBrackets: true }, "\\sin{\\left(x \\cos {y} \\right)}"],
    ["sin(x**2) {\"fold_func_brackets\": true}", () => P("sin(x**2)"), { foldFuncBrackets: true }, "\\sin {x^{2}}"],
    ["sin((x+1)**2) {\"fold_func_brackets\": true}", () => P("sin((x+1)**2)"), { foldFuncBrackets: true }, "\\sin{\\left(\\left(x + 1\\right)^{2} \\right)}"],
    ["sin(exp(x)) {\"fold_func_brackets\": true}", () => P("sin(exp(x))"), { foldFuncBrackets: true }, "\\sin{\\left(e^{x} \\right)}"],
    ["sin(-1) {\"fold_func_brackets\": true}", () => P("sin(-1)"), { foldFuncBrackets: true }, "- \\sin {1}"],
    ["sin(S(1)/2) {\"fold_func_brackets\": true}", () => sin(R(1, 2)), { foldFuncBrackets: true }, "\\sin {\\frac{1}{2}}"],
    ["sin(pi) {\"fold_func_brackets\": true}", () => P("sin(pi)"), { foldFuncBrackets: true }, "0"],
    ["f(x) {\"fold_func_brackets\": true}", () => P("f(x)"), { foldFuncBrackets: true }, "fx"],
    ["sinh(sin(x)) {\"fold_func_brackets\": true}", () => P("sinh(sin(x))"), { foldFuncBrackets: true }, "\\sinh{\\left(\\sin {x} \\right)}"],
    ["asin(x) {\"inv_trig_style\": \"full\"}", () => P("asin(x)"), { invTrigStyle: "full" }, "\\arcsin{\\left(x \\right)}"],
    ["asinh(x) {\"inv_trig_style\": \"full\"}", () => P("asinh(x)"), { invTrigStyle: "full" }, "\\operatorname{arsinh}{\\left(x \\right)}"],
    ["asin(x) {\"inv_trig_style\": \"power\"}", () => P("asin(x)"), { invTrigStyle: "power" }, "\\sin^{-1}{\\left(x \\right)}"],
    ["acsc(x) {\"inv_trig_style\": \"power\"}", () => P("acsc(x)"), { invTrigStyle: "power" }, "\\csc^{-1}{\\left(x \\right)}"],
    ["asin(x)**2 {\"inv_trig_style\": \"power\"}", () => P("asin(x)**2"), { invTrigStyle: "power" }, "\\sin^{-1}{\\left(x \\right)}^{2}"],
    ["asin(x)**2 {\"inv_trig_style\": \"full\"}", () => P("asin(x)**2"), { invTrigStyle: "full" }, "\\arcsin^{2}{\\left(x \\right)}"],
    ["asin(x) {\"inv_trig_style\": \"power\", \"fold_func_brackets\": true}", () => P("asin(x)"), { invTrigStyle: "power", foldFuncBrackets: true }, "\\sin^{-1} {x}"],
    ["asin(x)**2 {\"inv_trig_style\": \"power\", \"fold_func_brackets\": true}", () => P("asin(x)**2"), { invTrigStyle: "power", foldFuncBrackets: true }, "\\sin^{-1}{\\left(x \\right)}^{2}"],
    ["log(x) {\"ln_notation\": true}", () => P("log(x)"), { lnNotation: true }, "\\ln{\\left(x \\right)}"],
    ["log(x)**2 {\"ln_notation\": true}", () => P("log(x)**2"), { lnNotation: true }, "\\ln{\\left(x \\right)}^{2}"],
    ["re(x) + im(y) {\"gothic_re_im\": true}", () => P("re(x) + im(y)"), { gothicReIm: true }, "\\Re{\\left(x\\right)} + \\Im{\\left(y\\right)}"],
    ["2*I {\"imaginary_unit\": \"j\"}", () => P("2*I"), { imaginaryUnit: "j" }, "2 j"],
    ["2*I {\"imaginary_unit\": \"ri\"}", () => P("2*I"), { imaginaryUnit: "ri" }, "2 \\mathrm{i}"],
    ["2*I {\"imaginary_unit\": \"tj\"}", () => P("2*I"), { imaginaryUnit: "tj" }, "2 \\text{j}"],
    ["2*I {\"imaginary_unit\": \"\\\\iota\"}", () => P("2*I"), { imaginaryUnit: "\\iota" }, "2 \\iota"],
    ["Derivative(f(x), x) {\"diff_operator\": \"rd\"}", () => P("Derivative(f(x), x)"), { diffOperator: "rd" }, "\\frac{\\mathrm{d}}{\\mathrm{d} x} f{\\left(x \\right)}"],
    ["Derivative(f(x), x) {\"diff_operator\": \"td\"}", () => P("Derivative(f(x), x)"), { diffOperator: "td" }, "\\frac{\\text{d}}{\\text{d} x} f{\\left(x \\right)}"],
    ["Derivative(f(x), x) {\"diff_operator\": \"\\\\partial\"}", () => P("Derivative(f(x), x)"), { diffOperator: "\\partial" }, "\\frac{\\partial}{\\partial x} f{\\left(x \\right)}"],
    ["x_1 + alpha {\"disable_split_super_sub\": true}", () => P("x_1 + alpha"), { disableSplitSuperSub: true }, "\\alpha + x\\_1"],
    ["x < y {\"itex\": true}", () => P("x < y"), { itex: true }, "x \\lt y"],
    ["x > y {\"itex\": true}", () => P("x > y"), { itex: true }, "x \\gt y"],
    ["x + 1 {\"mode\": \"equation\"}", () => P("x + 1"), { mode: "equation" }, "\\begin{equation}x + 1\\end{equation}"],
    ["x + 1 {\"mode\": \"equation*\"}", () => P("x + 1"), { mode: "equation*" }, "\\begin{equation*}x + 1\\end{equation*}"],
    ["x + 1 {\"mode\": \"equation\", \"itex\": true}", () => P("x + 1"), { mode: "equation", itex: true }, "$$x + 1$$"],
    ["x + 1 {\"mode\": \"inline\", \"itex\": true}", () => P("x + 1"), { mode: "inline", itex: true }, "$x + 1$"],
    ["x*Integral(x, x) {}", () => P("x*Integral(x, x)"), {}, "x \\int x\\, dx"],
    ["Integral(x, x)*y {}", () => P("Integral(x, x)*y"), {}, "y \\int x\\, dx"],
    ["x*Mod(x, 2) {}", () => mul(x, sj.Mod(x, 2)), {}, "x \\left(x \\bmod 2\\right)"],
    ["x*Piecewise((x, x > 0), (0, True)) {}", () => P("x*Piecewise((x, x > 0), (0, True))"), {}, "x \\left(\\begin{cases} x & \\text{for}\\: x > 0 \\\\0 & \\text{otherwise} \\end{cases}\\right)"],
    ["Mod(x, 2)/y {\"long_frac_ratio\": 0}", () => mul(sj.Mod(x, 2), pow(y, -1)), { longFracRatio: 0 }, "\\frac{1}{y} \\left(x \\bmod 2\\right)"],
  ];
  it.each(cases)('%s', (_label, build, options, expected) => {
    expect(latex(build(), options)).toBe(expected);
  });
  const [A, B] = [new Sym('A', { commutative: false }), new Sym('B', { commutative: false })];
  it('long fractions split their numerator (SymPy long_frac_ratio)', () => {
    expect(latex(P('(x + 1)*y/z'), { longFracRatio: 0 })).toBe('\\frac{1}{z} y \\left(x + 1\\right)');
    expect(latex(P('(x + 1)/y'), { longFracRatio: 0 })).toBe('\\frac{1}{y} \\left(x + 1\\right)');
    expect(latex(mul(A, B, pow(x, -1)), { longFracRatio: 0 })).toBe('\\frac{1}{x} A B');
    expect(latex(mul(x, A, B, pow(y, -1)), { longFracRatio: 1 })).toBe('\\frac{x}{y} A B');
    expect(latex(mul(x, y, A, B, pow(z, -1)), { longFracRatio: 0 })).toBe('\\frac{1}{z} x y A B');
    expect(latex(P('-x*y/z'), { longFracRatio: 0 })).toBe('- \\frac{1}{z} x y');
  });
  it('short fractions (SymPy fold_short_frac)', () => {
    expect(latex(mul(R(-1, 2), x), { foldShortFrac: true })).toBe('- x / 2');
    expect(latex(R(1, 2), { foldShortFrac: true })).toBe('1 / 2');
    expect(latex(R(-3, 4))).toBe('- \\frac{3}{4}');
    expect(latex(pow(x, -1), { foldShortFrac: true })).toBe('1 / x');
  });
  it('folded function brackets (SymPy _needs_function_brackets)', () => {
    expect(latex(sin(pow(x, 2)), { foldFuncBrackets: true, invTrigStyle: 'full' })).toBe('\\sin {x^{2}}');
    expect(latex(pow(sj.asin(x), 2), { invTrigStyle: 'power', foldFuncBrackets: true })).toBe('\\sin^{-1}{\\left(x \\right)}^{2}');
    expect(latex(sj.acoth(x), { invTrigStyle: 'power' })).toBe('\\coth^{-1}{\\left(x \\right)}');
    expect(latex(sj.acoth(x), { invTrigStyle: 'full' })).toBe('\\operatorname{arcoth}{\\left(x \\right)}');
    expect(latex(pow(f(x), 2))).toBe('f^{2}{\\left(x \\right)}');
    expect(latex(sin(mul(x, y)), { foldFuncBrackets: true })).toBe('\\sin {x y}');
    expect(latex(sin(mul(x, exp(y))), { foldFuncBrackets: true })).toBe('\\sin{\\left(x e^{y} \\right)}');
    expect(latex(sin(sqrt(x)), { foldFuncBrackets: true })).toBe('\\sin {\\sqrt{x}}');
    expect(latex(sin(mul(R(1, 2), x)), { foldFuncBrackets: true })).toBe('\\sin {\\frac{x}{2}}');
    expect(latex(sin(mul(-1, x)), { foldFuncBrackets: true })).toBe('- \\sin {x}');
    expect(latex(new Fn('sin', [new Float(-1.5)]), { foldFuncBrackets: true })).toBe('\\sin {-1.5}');
    expect(latex(new Fn('sin', [I]), { foldFuncBrackets: true })).toBe('\\sin {i}');
  });
  it('more settings (SymPy parenthesize_super, inv_trig_style, long_frac_ratio)', () => {
    expect(latex(pow(symbol('x^a'), 2), { parenthesizeSuper: false })).toBe('{x^{a}}^{2}');
    expect(latex(sj.acsch(x), { invTrigStyle: 'power' })).toBe('\\operatorname{csch}^{-1}{\\left(x \\right)}');
    const C = new Sym('C', { commutative: false });
    expect(latex(mul(sj.add(A, B), C, pow(y, -1)), { longFracRatio: 2 })).toBe('\\frac{1}{y} \\left(A + B\\right) C');
    expect(latex(P('x*(y + 1)/z'), { longFracRatio: 1 })).toBe('\\frac{x}{z} \\left(y + 1\\right)');
    // Expr.toLatex is latex with the default settings
    expect(R(1, 2).toLatex()).toBe('\\frac{1}{2}');
  });
  it('floats with all their digits (SymPy full_prec)', () => {
    expect(latex(mul(new Float(1), x), { fullPrec: true })).toBe('1.00000000000000 x');
    expect(latex(mul(new Float(1), x))).toBe('1.0 x');
  });
  it('a relation inside a product is parenthesized', () => {
    expect(latex(new Mul([x, sj.Lt(y, 1)]))).toBe('x \\left(y < 1\\right)');
  });
  it('symbols named by symbolNames (SymPy symbol_names)', () => {
    expect(latex(pow(x, 2), { symbolNames: new Map([[symbol('x'), 'x_i']]) })).toBe('x_i^{2}');
    expect(latex(mul(x, y), { symbolNames: new Map([[x, '\\chi'], [y, 'Y']]) })).toBe('\\chi Y');
  });
  it('lists, dicts, sets, strings, booleans, null, numbers and matrices', () => {
    expect(latex([mul(x, R(1, 2)), y], { decimalSeparator: 'comma' })).toBe('\\left[ \\frac{x}{2}; \\  y\\right]');
    expect(latex([mul(x, R(1, 2)), y], { mode: 'inline' })).toBe('$\\left[ x / 2, \\  y\\right]$');
    expect(latex(new Map<sj.LatexPrintable, sj.LatexPrintable>([[y, 2], [x, 1]]))).toBe('\\left\\{ x : 1, \\  y : 2\\right\\}');
    expect(latex(new Map<sj.LatexPrintable, sj.LatexPrintable>([[y, 2], [x, 1]]), { decimalSeparator: 'comma' })).toBe('\\left\\{ x : 1, \\  y : 2\\right\\}');
    expect(latex(new Map<sj.LatexPrintable, sj.LatexPrintable>([['k', null], [x, true]]))).toBe('\\left\\{ x : \\text{True}, \\  \\mathtt{\\text{k}} : \\text{None}\\right\\}');
    expect(latex(new Set([y, x]))).toBe('\\left\\{x, y\\right\\}');
    expect(latex(new Set([y, x]), { decimalSeparator: 'comma' })).toBe('\\left\\{x; y\\right\\}');
    expect(latex('a_b & {c}~^\\')).toBe('\\mathtt{\\text{a\\_b \\& \\{c\\}\\textasciitilde\\textasciicircum\\textbackslash}}');
    expect(latex('plain % text')).toBe('\\mathtt{\\text{plain \\% text}}');
    expect(latex(true)).toBe('\\text{True}');
    expect(latex(false)).toBe('\\text{False}');
    expect(latex(null)).toBe('\\text{None}');
    expect(latex(2)).toBe('2');
    expect(latex(2n)).toBe('2');
    const M = sj.Matrix.of([[1, 2], [3, 4]]);
    expect(latex(M, { mode: 'inline' })).toBe('$\\left[\\begin{smallmatrix}1 & 2\\\\3 & 4\\end{smallmatrix}\\right]$');
    expect(latex(sj.Matrix.of([[1, 2]]), { matDelim: '' })).toBe('\\begin{matrix}1 & 2\\end{matrix}');
    expect(latex(sj.Matrix.of([[x]]), { matStr: 'pmatrix' })).toBe('\\left[\\begin{pmatrix}x\\end{pmatrix}\\right]');
    expect(latex(sj.Matrix.of([[x]]), { matDelim: '(' })).toBe('\\left(\\begin{matrix}x\\end{matrix}\\right)');
    expect(latex(sj.Matrix.of([Array.from({ length: 11 }, (_, i) => i)]))).toBe('\\left[\\begin{array}{ccccccccccc}0 & 1 & 2 & 3 & 4 & 5 & 6 & 7 & 8 & 9 & 10\\end{array}\\right]');
    expect(sj.Matrix.of([[x]]).toLatex()).toBe('\\left[\\begin{matrix}x\\end{matrix}\\right]');
  });
  it('a print made while printing keeps the settings', () => {
    // a node printing its arguments with the latex function given to it, or with latex itself
    class Wrap extends sj.ExtensionExpr {
      constructor(a: sj.Expr) {
        super('Wrap', [a]);
      }
      withArgs(args: readonly sj.Expr[]): sj.Expr {
        return new Wrap(args[0]!);
      }
      override printLatex(): string {
        return `W(${latex(this.args[0]!)})`;
      }
    }
    expect(latex(new Wrap(R(1, 2)), { foldShortFrac: true })).toBe('W(1 / 2)');
    expect(latex(new Wrap(R(1, 2)))).toBe('W(\\frac{1}{2})');
    // the settings of a print do not leak into the next one
    expect(latex(R(1, 2))).toBe('\\frac{1}{2}');
  });
  it('invalid settings and values throw', () => {
    expect(() => latex(x, { mode: 'display' as 'plain' })).toThrow(RangeError);
    expect(() => latex(x, { decimalSeparator: 'dot' as 'period' })).toThrow(RangeError);
    expect(() => latex({} as sj.LatexPrintable)).toThrow(TypeError);
  });
  it('latexEscape', () => {
    expect(latexEscape('50% of $5 & #1_{x}')).toBe('50\\% of \\$5 \\& \\#1\\_\\{x\\}');
  });
  it('printLatex and multilineLatex take the settings', () => {
    expect(printLatex(R(1, 2), { foldShortFrac: true })).toBe('1 / 2\n');
    // SymPy 1.14 fails to pass the settings on (LatexPrinter(**settings) is a TypeError); here every term gets them
    expect(multilineLatex(x, sj.add(mul(R(1, 2), y), z), { foldShortFrac: true })).toBe('\\begin{align*}\nx = & y / 2 \\\\\n& + z \n\\end{align*}');
    expect(multilineLatex(x, sj.add(y, z), 2)).toBe('\\begin{align*}\nx = & y + z \n\\end{align*}');
  });
});

describe('latex: SymPy 1.14 test_latex cases', () => {
  const a = sj.symbol('a');
  it('function classes (_print_UndefinedFunction, _print_FunctionClass)', () => {
    expect(latex(sj.SymFunction('f'))).toBe('f');
    expect(latex(sj.SymFunction('ab_1'))).toBe('\\operatorname{ab}_{1}');
    expect(latex(sj.SymFunction('Alpha'))).toBe('\\mathrm{A}');
    expect(latex(sj.defineFunction('Li', {}))).toBe('\\operatorname{Li}');
  });
  it('Mod and the brackets of sums', () => {
    expect(latex(sj.Mod(sj.add(x, 1), 7))).toBe('\\left(x + 1\\right) \\bmod 7');
    expect(latex(sj.add(sj.Mod(x, 7), 1))).toBe('\\left(x \\bmod 7\\right) + 1');
    expect(latex(pow(sj.Mod(7, mul(2, x)), n))).toBe('\\left(7 \\bmod 2 x\\right)^{n}');
    expect(latex(new Add([new Rel('Lt', x, y), z]))).toBe('z + \\left(x < y\\right)');
  });
  it('unevaluated products keep their factors', () => {
    expect(latex(new Mul([R(5), R(-5)]))).toBe('5 \\left(-5\\right)');
    expect(latex(new Mul([R(1), R(1, 2)]))).toBe('1 \\cdot \\frac{1}{2}');
    expect(latex(new Mul([pow(x, 3), sj.add(mul(2, x), 1)]))).toBe('x^{3} \\left(2 x + 1\\right)');
  });
  it('integrals (_print_Integral)', () => {
    expect(latex(new Integral([new Integral([mul(x, y), x]), y]))).toBe('\\iint x y\\, dx\\, dy');
    expect(latex(new Integral([x, x, R(0)]))).toBe('\\int\\limits^{0} x\\, dx');
    expect(latex(new Integral([new Integral([x, x, R(0), R(1)]), y]), { mode: 'inline' })).toBe('$\\int\\int_{0}^{1} x\\, dx\\, dy$');
    expect(latex(new Integral([x, x]), { diffOperator: 'rd' })).toBe('\\int x\\, \\mathrm{d}x');
    expect(latex(pow(new Integral([z, z]), 2))).toBe('\\left(\\int z\\, dz\\right)^{2}');
    const five = [x, y, z, a, n].reduce<sj.Expr>((e, v) => new Integral([e, v]), x);
    expect(latex(five)).toBe('\\int\\int\\int\\int\\int x\\, dx\\, dy\\, dz\\, da\\, dn');
  });
  it('limits, sums and derivatives raised to a power', () => {
    expect(latex(pow(new Limit([f(x), x, R(0)], '+'), 2))).toBe('\\left(\\lim_{x \\to 0^+} f{\\left(x \\right)}\\right)^{2}');
    expect(latex(pow(sj.Derivative(f(x), x), 2))).toBe('\\left(\\frac{d}{d x} f{\\left(x \\right)}\\right)^{2}');
    expect(latex(pow(new sj.UnevaluatedExpr(pow(x, -1)), 2))).toBe('\\left(\\frac{1}{x}\\right)^{2}');
    const nint = sj.symbol('N', { integer: true });
    expect(latex(sj.Derivative(sj.mul(x, nint), x))).toBe('\\frac{d}{d x} N x');
  });
  it('powers of one and of unit fractions (issues 9216 and 20252)', () => {
    expect(latex(new Pow(R(1), R(-1)))).toBe('1^{-1}');
    expect(latex(new Pow(R(1), R(-3, 2)))).toBe('1^{-3/2}');
    expect(latex(new Pow(R(1, 3), R(-2)))).toBe('\\frac{1}{(\\frac{1}{3})^{2}}');
    expect(latex(new Pow(R(1, 3), R(-3, 2)))).toBe('\\frac{1}{(\\frac{1}{3})^{3/2}}');
    expect(latex(new Pow(R(1, 100), R(-1)))).toBe('\\frac{1}{\\frac{1}{100}}');
    expect(latex(new Pow(R(3), R(-2)))).toBe('\\frac{1}{9}');
  });
  it('orders of several variables (_print_Order)', () => {
    expect(latex(new Order([x, x, y, R(0)]))).toBe('O\\left(x; \\left( x, \\  y\\right)\\rightarrow \\left( 0, \\  0\\right)\\right)');
    expect(latex(new Order([x, x, S.Infinity]))).toBe('O\\left(x; x\\rightarrow \\infty\\right)');
    expect(latex(new Order([x, x, R(0)]))).toBe('O\\left(x\\right)');
    expect(latex(new Order([x]))).toBe('O\\left(x\\right)');
  });
  it('tuples, sets and floats with the decimal separator', () => {
    expect(latex(sj.Tuple(1, 2.5), { decimalSeparator: 'comma' })).toBe('\\left( 1; \\  2{,}5\\right)');
    expect(latex(sj.Tuple(1))).toBe('\\left( 1,\\right)');
    expect(latex(sj.Tuple(1), { decimalSeparator: 'comma' })).toBe('\\left( 1;\\right)');
    expect(latex(Sets.finiteSet(1, 2.5), { decimalSeparator: 'comma' })).toBe('\\left\\{1; 2{,}5\\right\\}');
    expect(latex(new Float(10000), { min: -2, max: 2 })).toBe('1.0 \\cdot 10^{4}');
    expect(latex(new Float(10000), { max: 6 })).toBe('10000.0');
  });
  it('the order of the terms', () => {
    const e = sj.add(pow(x, 3), mul(x, x, y), mul(3, x, pow(y, 3)), pow(y, 4));
    expect(latex(e, { order: 'lex' })).toBe('x^{3} + x^{2} y + 3 x y^{3} + y^{4}');
    expect(latex(e, { order: 'rev-lex' })).toBe('y^{4} + 3 x y^{3} + x^{2} y + x^{3}');
    expect(latex(new Add([pow(x, 3), new Mul([y, pow(x, 2)])]), { order: 'none' })).toBe('x^{3} + y x^{2}');
    expect(latex(new Mul([y, pow(x, -1), x]), { order: 'none' })).toBe('\\frac{y x}{x}');
  });
  it('unknown settings and objects with their own LaTeX', () => {
    expect(() => latex(x, { method: 'garbage' } as sj.LatexOptions)).toThrow(TypeError);
    expect(latex(new sj.Cycle(1, 2))).toBe('\\left( 1\\; 2\\right)');
    expect(latex({ toLatex: (print: (e: sj.Expr) => string) => `[${print(x)}]` })).toBe('[x]');
    expect(latex(new sj.Permutation([1, 0, 2]), { permCyclic: false })).toBe('\\begin{pmatrix} 0 & 1 & 2 \\\\ 1 & 0 & 2 \\end{pmatrix}');
  });
});

it('prints expression representations of polynomial and field elements', () => {
  const ring = new sj.PolyRing([x, y], sj.ZZ);
  const field = ring.toField();
  expect(latex(ring.fromExpr(sj.add(x, 1)))).toBe('x + 1');
  expect(latex(field.fromExpr(mul(sj.add(x, 1), pow(y, -1))))).toBe('\\frac{x + 1}{y}');
  expect(latex(field.fromExpr(sj.add(x, 1)))).toBe('x + 1');
  const fallback = { asExpr: () => x };
  for (const extra of [{}, { numer: 1 }, { numer: 1, denom: y }, { numer: null, denom: y }, { numer: {}, denom: y }, { numer: fallback, denom: 1 }, { numer: fallback, denom: null }, { numer: fallback, denom: {} }]) {
    expect(latex({ ...fallback, ...extra })).toBe('x');
  }
});

it('prints a bold matrix symbol with an explicit LaTeX name and defaults unknown adjoint styles', () => {
  expect(latex(sj.MatrixSymbol('A{b}', 2, 2), { matSymbolStyle: 'bold' })).toBe('\\mathbf{A{b}}');
  expect(Reflect.apply(latex, undefined, [sj.adjoint(A), { adjointStyle: 'unknown' }])).toBe('A^{\\dagger}');
});

it('prints special builtin function classes with their conventional heads', () => {
  for (const [name, expected] of [['KroneckerDelta', '\\delta'], ['gamma', '\\Gamma'], ['lowergamma', '\\gamma'], ['beta', '\\operatorname{B}'], ['DiracDelta', '\\delta'], ['Chi', '\\operatorname{Chi}']] as const) {
    expect(latex(Object.assign(() => {}, { functionName: name }))).toBe(expected);
  }
});

it('prints symbolic probabilities using their conventional operators', () => {
  expect(latex(new sj.ExpectationNode([x]))).toBe('\\operatorname{E}\\left[x\\right]');
  expect(latex(new sj.ProbabilityNode([x]))).toBe('\\operatorname{P}\\left(x\\right)');
  expect(latex(new sj.VarianceNode([x]))).toBe('\\operatorname{Var}\\left(x\\right)');
  expect(latex(new sj.CovarianceNode([x, y]))).toBe('\\operatorname{Cov}\\left(x, y\\right)');
});

it('separates compound Levi-Civita indices and groups powers', () => {
  expect(latex(sj.LeviCivita(x, y, z))).toBe('\\varepsilon_{x y z}');
  expect(latex(sj.LeviCivita(x, sj.add(y, 1), z))).toBe('\\varepsilon_{x, y + 1, z}');
  expect(latex(pow(sj.LeviCivita(x, y, z), 2))).toBe('\\left(\\varepsilon_{x y z}\\right)^{2}');
});

it('prints symbolic derivative orders in LaTeX', () => {
  const [x, n] = sj.symbols('x n');
  const f = sj.SymFunction('f')(x);
  expect(latex(f.diff([x, n]))).toContain('^{n}');
});

// Replay the serialized algebraic objects that the expression-only test generator cannot reconstruct.
const algebraicCases = new Set(['test_latex_basic', 'test_Modules', 'test_QuotientRing', 'test_PolynomialRingBase', 'test_latex_PolyElement', 'test_latex_FracElement', 'test_latex_Poly', 'test_latex_Poly_order', 'test_latex_numbers', 'test_latex_ordinals', 'test_categories']);
for (const c of passingModuleCases('printing', 'sympy.printing.tests.test_latex').filter((c) => algebraicCases.has(c.test))) {
  it(`${c.test}:${c.line}`, () => expect(runTestCase(c), c.src).toEqual({ status: 'pass' }));
}

it('prints ground domains, zero polynomials and finite ordinal terms', () => {
  expect(latex(sj.ZZ)).toBe('\\mathbb{Z}');
  expect(latex(sj.EX)).toBe('EX');
  expect(latex(new sj.PolyRing([x], sj.ZZ).zero)).toBe('0');
  expect(latex(sj.Poly.from(0, [x], { pure: true }))).toContain('\\operatorname{PurePoly}');
  expect(latex(sj.ord0)).toBe('');
  expect(latex(sj.OmegaPower(0, 4))).toBe('4 \\omega^{ord0}');
  expect(latex(sj.GF(5))).toBe('\\mathbb{F}_{5}');
  expect(latex(new sj.SingleDomain([x, sj.Reals]))).toBe('\\text{Domain: }\\left\\{x\\right\\} \\in \\mathbb{R}');
});

it('prints constant Fourier series and half-infinite symbolic ranges', () => {
  expect(latex(new sj.FourierSeries(S.One, x, S.NegOne, S.One))).toBe('1');
  const k = symbol('k', { integer: true });
  expect(latex(sj.Range.of(S.Infinity, k, -2))).toBe('\\left\\{\\ldots, k + 4, k + 2\\right\\}');
});

it('snapshots global defaults for each printer and supports per-call overrides', () => {
  const { imaginaryUnit } = sj.LatexPrinter.globalSettings;
  const printer = new sj.LatexPrinter();
  try {
    sj.LatexPrinter.setGlobalSettings({ imaginaryUnit: 'j' });
    expect(latex(I)).toBe('j');
    expect(latex(I, { imaginaryUnit: 'ri' })).toBe('\\mathrm{i}');
    expect(printer.doprint(I)).toBe('i');
  } finally {
    sj.LatexPrinter.setGlobalSettings({ imaginaryUnit });
  }
});

it('prints an image set of several variables and a formal power series like SymPy', () => {
  const [x, y] = sj.symbols('x y');
  const image = new sj.ImageSet(sj.Tuple(x, y), sj.add(x, y), sj.finiteSet(1, 2, 3), sj.finiteSet(3, 4));
  expect(sj.latex(image)).toBe('\\left\\{x + y\\; \\middle|\\; x \\in \\left\\{1, 2, 3\\right\\}, y \\in \\left\\{3, 4\\right\\}\\right\\}');
  expect(sj.latex(new sj.ImageSet(x, sj.pow(x, 2), sj.Naturals))).toBe('\\left\\{x^{2}\\; \\middle|\\; x \\in \\mathbb{N}\\right\\}');
  expect(sj.latex(sj.fps(sj.log(sj.add(1, x)), x))).toBe('\\sum_{k=1}^{\\infty} - \\frac{\\left(-1\\right)^{- k} x^{k}}{k}');
});
