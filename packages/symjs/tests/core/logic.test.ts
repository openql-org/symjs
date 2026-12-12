// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/core/logic.ts.
// Relations and Piecewise. Expected values are SymPy 1.14's (sympy.core.tests.test_relational).

import { describe, expect, it, vi } from 'vitest';
import * as sj from '../../src';
import { and } from '../../src/core/boolalg';
import { Eq, Ge, Gt, Le, Lt, Ne, numericSign, piecewise, rel } from '../../src/core/logic';
import { Add, Expr, Rational, S, impl } from '../../src/core/nodes';
import { add, mul, pow, sub } from '../../src/core/ops';

const [x, y, z] = sj.symbols('x y z');

const { oo, zoo, nan, pi } = sj;

const s = (e: Expr): string => e.toString();
const R = (p: number, q = 1) => Rational.of(p, q);
const negOo = mul(-1, oo);

it('uses bounded index endpoints when deciding relations', () => {
  const k = sj.Idx('k', [1, 3]);
  expect(Lt(k, 4)).toBe(S.true);
  expect(Lt(k, 0)).toBe(S.false);
});

it('canonicalizes Boolean and evaluated branch conditions', () => {
  expect(piecewise([1, 0], [2, true]).equals(R(2))).toBe(true);
  expect(s(piecewise([1, Eq(x, S.true)], [0, true]))).toBe('Piecewise((1, Eq(x, True)), (0, True))');
  expect(piecewise([1, new sj.Rel('Lt', R(1), R(2))], [0, true]).equals(R(1))).toBe(true);
});

it('keeps a Piecewise geometric sum stable when evaluated again', () => {
  const series = sj.doit(sj.Sum(sj.pow(y, x), [x, -1, S.Infinity]));
  expect(String(series)).toBe('Piecewise((1/(y*(1 - y)), Abs(y) < 1), (Sum(y**x, (x, -1, oo)), True))');
  expect(sj.doit(series).equals(series)).toBe(true);
  const condition = Lt(sj.abs(y), 1);
  const partial = piecewise([1, condition]);
  expect(piecewise([3, condition], [partial, true]).subs(y, 2)).toBe(S.NaN);
});

it('keeps a relational condition when the folding dispatcher is unavailable', () => {
  const fold = impl.piecewiseFold;
  delete impl.piecewiseFold;
  try {
    const value = piecewise([1, Gt(x, 0)], [2, true]);
    const condition = new sj.Rel('Lt', value, y);
    const result = piecewise([x, condition]);
    expect(result instanceof sj.Piecewise && result.pairs[0]?.[1] instanceof sj.Rel).toBe(true);
  } finally {
    if (fold) impl.piecewiseFold = fold;
  }
});

describe('relations (SymPy test_relational)', () => {
  it('compares numeric root expressions', () => {
    const root = sj.rootof(sj.parse('x**3 + x + 1'), 0);
    const complex = new Add([S.One, S.I]);
    expect(Eq(root, complex)).toBe(S.false);
    expect(Ne(complex, root)).toBe(S.true);
    // a real multiple of the root, which has no numerical value here, and an imaginary number
    expect(Eq(mul(2, root), S.I)).toBe(S.false);
    expect(Ne(S.I, mul(2, root))).toBe(S.true);
    // a number not known to be real with no imaginary part is compared further
    expect(Eq(mul(2, root), sj.parse('li(2)'))).toBe(S.false);
    const close = new Add([S.One, mul(R(1, 10 ** 12), S.I)]);
    expect(Eq(root, close)).toBe(S.false);
    const complexPower = new sj.Pow(new Add([R(3), mul(-1, S.I)]), S.Two);
    expect(Eq(new Add([S.I, mul(S.Half, complexPower)]), 0)).toBeInstanceOf(sj.Rel);
    expect(Eq(x.add(S.I.div(10 ** 12)), x)).toBe(S.false);
    const error = sj.abs(sub(new sj.Float(0.8660254037844386), mul(R(1, 2), sj.sqrt(3))));
    expect(Lt(error, new sj.Float(1e-12))).toBe(S.true);
    const evalf = vi.spyOn(impl, 'evalf').mockReturnValue(S.Zero);
    try {
      expect(Lt(error, new sj.Float(2e-12))).toBeInstanceOf(sj.Rel);
    } finally {
      evalf.mockRestore();
    }
    const index = sj.Idx('i', [2, 4]);
    expect(Lt(index, 5)).toBe(S.true);
    expect(Lt(index, 1)).toBe(S.false);
    expect(Gt(5, index)).toBe(S.true);
  });
  it('compares with nan', () => {
    // SymPy: Eq(nan, nan) = False, Ne(nan, 1) = True, Lt(nan, 1) raises TypeError
    expect(Eq(nan, nan)).toBe(S.false);
    expect(Ne(nan, 1)).toBe(S.true);
    expect(Eq(nan, x)).toBe(S.false);
    expect(() => Lt(nan, 1)).toThrow('Invalid NaN comparison');
    expect(() => Lt(x, nan)).toThrow(TypeError);
  });
  it('compares infinities', () => {
    // SymPy: Eq(oo, oo) = True, Ne(oo, oo) = False, Le(oo, oo) = True, Lt(oo, oo) = False
    expect(Eq(oo, oo)).toBe(S.true);
    expect(Ne(oo, oo)).toBe(S.false);
    expect(Le(oo, oo)).toBe(S.true);
    expect(Lt(oo, oo)).toBe(S.false);
    // SymPy: Lt(-oo, oo) = True, Gt(oo, 1) = True, Eq(oo, 1) = False, Ne(-oo, 2) = True
    expect(Lt(negOo, oo)).toBe(S.true);
    expect(Gt(oo, 1)).toBe(S.true);
    expect(Ge(negOo, 1)).toBe(S.false);
    expect(Eq(oo, 1)).toBe(S.false);
    expect(Ne(negOo, 2)).toBe(S.true);
  });
  it('compares with zoo', () => {
    // SymPy: Eq(zoo, 1) = False, Ne(zoo, 1) = True, Eq(zoo, zoo) = True, Eq(zoo, oo) = False
    expect(Eq(zoo, 1)).toBe(S.false);
    expect(Ne(zoo, 1)).toBe(S.true);
    expect(Eq(zoo, zoo)).toBe(S.true);
    expect(Eq(zoo, oo)).toBe(S.false);
    // SymPy: Lt(zoo, 1) and Le(zoo, zoo) raise TypeError
    expect(() => Lt(zoo, 1)).toThrow('Invalid comparison of non-real zoo');
    expect(() => Le(zoo, zoo)).toThrow(TypeError);
  });
  it('compares numbers', () => {
    // SymPy: Lt(Float(1.5), 2) = True, Ne(pi, 3) = True
    expect(Lt(1.5, 2)).toBe(S.true);
    expect(Ne(pi, 3)).toBe(S.true);
    expect(Eq(pi, 3)).toBe(S.false);
    // (SymPy leaves Eq(sin(pi/7)**2 + cos(pi/7)**2, 1) unevaluated; the difference evaluates to 0 at every precision)
    const t = mul(pi, R(1, 7));
    expect(Eq(add(pow(sj.sin(t), 2), pow(sj.cos(t), 2)), 1)).toBe(S.true);
    expect(s(rel('Le', x, y))).toBe('x <= y');
  });
  it('finds the sign of a number only when two precisions agree on its magnitude', () => {
    expect(numericSign(sj.parse('exp(pi*sqrt(163)) - 262537412640768744'))).toBe(-1);
    expect(numericSign(sj.parse('sqrt(2)*sqrt(3) - sqrt(6)'))).toBe(0);
    expect(numericSign(sj.parse('sin(1)**2 + cos(1)**2 - 1'))).toBe(0);
    // (rounding noise of the same sign whose magnitude follows the precision)
    expect(numericSign(sj.parse('sin(sqrt(2))**2 + cos(sqrt(2))**2 - 1'))).toBeUndefined();
  });
});

describe('Piecewise (SymPy Piecewise.eval)', () => {
  it('drops False conditions and gives nan when none is left', () => {
    // SymPy: Piecewise((x, False), (1, True)) = 1; Piecewise((x, False)) = nan
    expect(s(piecewise([x, false], [1, true]))).toBe('1');
    expect(piecewise([x, false])).toBe(nan);
    expect(piecewise([x, S.false], [y, false])).toBe(nan);
  });
  it('turns a boolean Piecewise condition into ITE', () => {
    // SymPy: Piecewise((1, Piecewise((True, x > 0), (And(y > 0, z > 0), True))), (0, True))
    //   = Piecewise((1, ITE(x > 0, True, (y > 0) & (z > 0))), (0, True))
    const inner = piecewise([S.true, Gt(x, 0)], [and(Gt(y, 0), Gt(z, 0)), true]);
    expect(s(piecewise([1, inner], [0, true]))).toBe('Piecewise((1, ITE(x > 0, True, (y > 0) & (z > 0))), (0, True))');
    // SymPy: Piecewise((1, Piecewise((Lt(2, y), x > 0), (Lt(3, z), True))), (0, True))
    //   = Piecewise((1, ITE(x > 0, y > 2, z > 3)), (0, True))
    const inner2 = piecewise([Lt(2, y), Gt(x, 0)], [Lt(3, z), true]);
    expect(s(piecewise([1, inner2], [0, true]))).toBe('Piecewise((1, ITE(x > 0, y > 2, z > 3)), (0, True))');
  });
});

describe('a nonpositive value is not positive (SymPy is_gt)', () => {
  it('decides v > 0', () => {
    const v = new sj.Sym('v', { nonpositive: true });
    expect(sj.str(Gt(v, 0))).toBe('False');
    expect(sj.str(Gt(new sj.Sym('w'), 0))).toBe('w > 0');
  });
});

describe('ordering relations decided like SymPy (is_lt, is_le, is_gt, is_ge)', () => {
  const s = (e: Expr): string => String(e);
  it('by the assumptions of the difference', () => {
    const p = new sj.Sym('p', { positive: true });
    const n = new sj.Sym('n', { nonnegative: true });
    const q = new sj.Sym('q', { negative: true });
    const x = new sj.Sym('x');
    expect([Gt(p, 0), Ge(p, 0), Lt(p, 0), Le(p, 0)].map(s)).toEqual(['True', 'True', 'False', 'False']);
    expect([Gt(q, 0), Ge(q, 0), Lt(q, 0), Le(q, 0)].map(s)).toEqual(['False', 'False', 'True', 'True']);
    expect([Ge(n, 0), Lt(n, 0)].map(s)).toEqual(['True', 'False']);
    expect([Le(mul(-1, n), 0), Gt(mul(-1, n), 0)].map(s)).toEqual(['True', 'False']);
    expect([Gt(x, 0), Le(x, 0)].map(s)).toEqual(['x > 0', 'x <= 0']);
  });
  it('numerically for real numbers', () => {
    const r = (t: string): Expr => sj.parse(t);
    expect([Lt(r('sqrt(2)'), 2), Le(r('sqrt(2)'), 1), Gt(r('pi'), 3), Ge(r('E'), 3)].map(s)).toEqual(['True', 'False', 'True', 'False']);
    const e1 = r('sqrt(2) + sqrt(3)');
    expect([Ge(e1, r('pi')), Gt(e1, r('pi')), Le(e1, r('pi')), Lt(e1, r('pi'))].map(s)).toEqual(['True', 'True', 'False', 'False']);
    const c1 = r('cos(1)');
    expect([Ge(c1, S.Half), Gt(c1, S.Half), Le(c1, S.Half), Lt(c1, S.Half)].map(s)).toEqual(['True', 'True', 'False', 'False']);
    // A real algebraic zero is decided exactly.
    expect(s(Lt(r('I*x'), 2))).toBe('I*x < 2');
    expect(s(Lt(r('sqrt(2) + sqrt(3)'), r('sqrt(5 + 2*sqrt(6))')))).toBe('False');
    expect(s(Lt(r('f(1)'), 2))).toBe('f(1) < 2');
    expect(s(Lt(r('oo'), 2))).toBe('False');
  });
});

describe('Piecewise conditions made canonical and collapsed (SymPy Piecewise.eval, _piecewise_collapse_arguments)', () => {
  it('keeps unevaluated conditions after dropping false and unreachable branches', () => {
    const unevaluated = new sj.Rel('Eq', sj.S.One, x);
    const expr = piecewise([1, unevaluated], [0, false], [2, true], [3, true], { evaluate: false });
    expect(s(expr)).toBe('Piecewise((1, Eq(1, x)), (2, True))');
    expect(piecewise([x, 1])).toBe(x);
    expect(() => piecewise([x, 2])).toThrow(TypeError);
  });
  const [x, y] = [new sj.Sym('x'), new sj.Sym('y')];
  const a = new sj.Sym('a', { positive: true });
  const s = (e: Expr): string => sj.str(e);
  const neg = (e: Expr): Expr => mul(-1, e);
  it('canonical relations', () => {
    expect(s(piecewise([0, Lt(x, a)], [1, true]))).toBe('Piecewise((0, a > x), (1, True))');
    expect(s(piecewise([0, sj.or(Lt(neg(x), -1), Gt(y, 2))], [1, true]))).toBe('Piecewise((0, (x > 1) | (y > 2)), (1, True))');
    expect(s(piecewise([0, Lt(neg(x), y)], [1, true]))).toBe('Piecewise((0, x > -y), (1, True))');
    expect(s(piecewise([0, Eq(neg(x), y)], [1, true]))).toBe('Piecewise((0, Eq(x, -y)), (1, True))');
    expect(s(piecewise([0, Gt(add(mul(2, x), 1), 3)], [1, true]))).toBe('Piecewise((0, x > 1), (1, True))');
    expect(s(piecewise([0, Gt(add(mul(-2, x), 1), 3)], [1, true]))).toBe('Piecewise((0, x < -1), (1, True))');
  });
  it('repeated and redundant conditions', () => {
    expect(s(piecewise([0, Lt(x, 1)], [1, Lt(x, 1)], [2, true]))).toBe('Piecewise((0, x < 1), (2, True))');
    expect(s(piecewise([0, Lt(x, 1)], [1, and(Lt(x, 1), Gt(y, 0))], [2, true]))).toBe('Piecewise((0, x < 1), (2, True))');
    expect(s(piecewise([0, Lt(x, 1)], [1, and(Ge(x, 1), Gt(y, 0))], [2, true]))).toBe('Piecewise((0, x < 1), (1, y > 0), (2, True))');
    expect(s(piecewise([0, Le(x, 1)], [1, and(Lt(x, 1), Gt(y, 0))], [2, true]))).toBe('Piecewise((0, x <= 1), (2, True))');
    expect(s(piecewise([0, Lt(x, 1)], [1, Ge(x, 1)]))).toBe('Piecewise((0, x < 1), (1, True))');
    expect(s(piecewise([0, Eq(x, 1)], [1, Ne(x, 1)]))).toBe('Piecewise((0, Eq(x, 1)), (1, True))');
  });
  it('more canonical forms (SymPy)', () => {
    expect(s(piecewise([0, Eq(y, neg(x))], [1, true]))).toBe('Piecewise((0, Eq(x, -y)), (1, True))');
    const z = new sj.Sym('z');
    expect(s(piecewise([0, Eq(z, neg(x))], [1, true]))).toBe('Piecewise((0, Eq(x, -z)), (1, True))');
    expect(s(piecewise([0, Lt(z, neg(x))], [1, true]))).toBe('Piecewise((0, x < -z), (1, True))');
    expect(s(piecewise([0, Lt(add(1, mul(-2, x)), 0)], [1, true]))).toBe('Piecewise((0, x > 1/2), (1, True))');
    // a negative coefficient that remains after the rational term is taken out reverses the relation
    const q = sub(1, mul(R(1, 4), pow(x, -1)));
    expect(s(piecewise([1, Ne(q, 0)], [2, true]))).toBe('Piecewise((1, Ne(1/x, 4)), (2, True))');
    expect(s(piecewise([1, Lt(q, 0)], [2, true]))).toBe('Piecewise((1, 1/x > 4), (2, True))');
    expect(s(piecewise([1, Gt(sub(2, mul(3, x, pow(y, -1))), 0)], [2, true]))).toBe('Piecewise((1, x/y < 2/3), (2, True))');
    expect(s(piecewise([0, and(Gt(x, 1), Lt(y, 2))], [1, true]))).toBe('Piecewise((0, (x > 1) & (y < 2)), (1, True))');
    expect(s(piecewise([0, Lt(add(3, mul(-2, x)), y)], [1, true]))).toBe('Piecewise((0, y > 3 - 2*x), (1, True))');
    expect(s(piecewise([0, Gt(add(1, mul(-2, x)), y)], [1, true]))).toBe('Piecewise((0, y < 1 - 2*x), (1, True))');
    expect(s(piecewise([0, Lt(add(mul(-2, x), y), 1)], [1, true]))).toBe('Piecewise((0, 2*x - y > -1), (1, True))');
    expect(s(piecewise([0, Gt(add(mul(-2, x), y), 3)], [1, true]))).toBe('Piecewise((0, 2*x - y < -3), (1, True))');
    expect(s(piecewise([0, Lt(x, 1)], [1, and(Gt(x, 1), sj.or(Lt(y, 0), Gt(y, 2)))], [2, true]))).toBe('Piecewise((0, x < 1), (1, (x > 1) & ((y > 2) | (y < 0))), (2, True))');
  });
  it('successive pairs with the same expression or condition', () => {
    expect(s(piecewise([0, Lt(x, 1)], [0, Gt(x, 2)], [1, sj.or(Gt(x, 2), Lt(x, 1))], [2, true]))).toBe('Piecewise((0, (x > 2) | (x < 1)), (2, True))');
    expect(s(piecewise([0, Lt(x, 1)], [0, Gt(x, 2)], [1, true]))).toBe('Piecewise((0, (x > 2) | (x < 1)), (1, True))');
    expect(s(piecewise([0, Lt(x, 1)], [1, Gt(x, 2)], [1, Gt(x, 3)], [2, true]))).toBe('Piecewise((0, x < 1), (1, (x > 2) | (x > 3)), (2, True))');
  });
});

describe('relations decided by the assumptions (SymPy is_eq, real values are finite)', () => {
  const a = new sj.Sym('a', { positive: true });
  const r = new sj.Sym('r', { real: true });
  const x = new sj.Sym('x');
  const s = (e: Expr): string => sj.str(e);
  it('equality by is_zero of the difference', () => {
    expect(s(Eq(a, 0))).toBe('False');
    expect(s(Ne(a, mul(-1, a)))).toBe('True');
    expect(s(Eq(a, 1))).toBe('Eq(a, 1)');
    expect(s(Ne(mul(sj.sqrt(sj.pi), a), 0))).toBe('True');
  });
  it('a real value against oo and -oo', () => {
    expect(s(Ge(r, S.NegativeInfinity))).toBe('True');
    expect(s(Lt(r, S.Infinity))).toBe('True');
    expect(s(Gt(r, S.Infinity))).toBe('False');
    expect(s(Le(S.NegativeInfinity, r))).toBe('True');
    expect(s(Eq(r, S.Infinity))).toBe('False');
    // 1/r may be infinite, x may be complex (SymPy keeps both)
    expect(s(Ge(pow(r, -1), S.NegativeInfinity))).toBe('1/r >= -oo');
    expect(s(Ge(x, S.NegativeInfinity))).toBe('x >= -oo');
  });
});

describe('relations between oo and -oo (SymPy)', () => {
  it('the difference is infinite', () => {
    expect(Lt(S.NegativeInfinity, S.Infinity)).toBe(S.true);
    expect(Gt(S.Infinity, S.NegativeInfinity)).toBe(S.true);
    expect(Ge(S.NegativeInfinity, S.Infinity)).toBe(S.false);
  });
});

describe('a relation as a side of an equality (SymPy)', () => {
  it('stays unevaluated', () => {
    const [x, y, z] = sj.symbols('x y z');
    expect(String(Eq(Eq(x, y), z))).toBe('Eq(Eq(x, y), z)');
    expect(String(Ne(Eq(x, y), z))).toBe('Ne(Eq(x, y), z)');
    expect(String(Eq(z, Eq(x, y)))).toBe('Eq(z, Eq(x, y))');
  });
});

it('canonicalizes nested relations before comparing them', async () => {
  const a = await import('../../src');
  const [x,y] = a.symbols('x y');
  expect(a.canonicalRelation(new a.Rel('Eq',new a.Rel('Lt',x!,y!),new a.Rel('Gt',y!,x!)))).toBe(a.S.true);
});

it('orders accumulation intervals only when their endpoints determine the relation', () => {
  const a = sj.AccumBounds(1,3), b = sj.AccumBounds(4,5);
  expect(Lt(a,4)).toBe(S.true);
  expect(Lt(a,-1)).toBe(S.false);
  expect(Lt(a,2)).toBeInstanceOf(sj.Rel);
  expect(Gt(4,a)).toBe(S.true);
  expect(Ge(-1,a)).toBe(S.false);
  expect(Le(2,a)).toBeInstanceOf(sj.Rel);
  expect(Lt(a,b)).toBe(S.true);
  expect(Ge(a,b)).toBe(S.false);
  expect(Ge(a,2)).toBeInstanceOf(sj.Rel);
});

describe('relations decided by the function on the left', () => {
  it('falls back to the generic rules when no function rules are registered', async () => {
    const { impl } = await import('../../src/core/nodes');
    const saved: unknown = Reflect.get(impl, 'relational');
    delete impl.relational;
    try {
      const y = sj.symbol('y', { real: true });
      expect(sj.sstr(Lt(sj.floor(y), y))).toBe('floor(y) < y');
    } finally {
      Reflect.set(impl, 'relational', saved);
    }
    expect(Le(sj.floor(sj.symbol('y', { real: true })), sj.symbol('y', { real: true }))).toBe(S.true);
  });
});

describe('order of a sum of nonpositive terms', () => {
  it('is not positive', () => {
    const np = sj.symbol('np', { nonpositive: true });
    const np2 = sj.symbol('np2', { nonpositive: true });
    expect(Gt(add(np, np2), 0)).toBe(S.false);
    // Min(np, r) is not positive but its sign is not known
    expect(Gt(sj.Min(np, sj.symbol('r', { real: true })), 0)).toBe(S.false);
  });
});

it('orders tiny floating values using their exact binary significands', () => {
  const tiny = new sj.Float({ man: 1n, exp: -2000n });
  const twice = new sj.Float({ man: 1n, exp: -1999n });
  expect(Lt(0, tiny)).toBe(S.true);
  expect(Lt(tiny, twice)).toBe(S.true);
  expect(Gt(twice, tiny)).toBe(S.true);
  expect(Le(tiny, tiny)).toBe(S.true);
  expect(Eq(new sj.Float(1.1), 2)).toBe(S.false);
  expect(Ne(new sj.Float(2.1), 1)).toBe(S.true);
  expect(Eq(new sj.Sym('zero', { zero: true }), 0)).toBe(S.true);
  expect(Lt(x, y).func).toBe(Lt);
  expect(Eq(pow(2, x), 0)).toBe(S.false);
});


describe('inequality operand validation', () => {
  it('rejects known non-real operands before comparing identical sides', () => {
    const imaginary = sj.symbol('imaginary', { imaginary: true });
    const nonreal = sj.symbol('nonreal', { extendedReal: false });
    const nonzero = sj.symbol('nonzero', { real: true, nonzero: true });
    for (const compare of [Lt, Le, Gt, Ge]) {
      for (const operand of [sj.I, imaginary, nonreal, mul(sj.I, nonzero), mul(2, sj.I)]) {
        expect(() => compare(operand, operand)).toThrow(TypeError);
        expect(() => compare(x, operand)).toThrow(TypeError);
        expect(() => compare(operand, 0)).toThrow(TypeError);
      }
      for (const operand of [S.true, sj.and(x, y), new sj.Rel('Lt', x, y)]) {
        expect(() => compare(operand, 1)).toThrow(TypeError);
        expect(() => compare(x, operand)).toThrow(TypeError);
      }
      expect(compare(x, y)).toBeInstanceOf(sj.Rel);
      expect(compare(sj.symbol('possiblyInfinite', { real: false }), 0)).toBeInstanceOf(sj.Rel);
    }
    expect(Eq(sj.I, sj.I)).toBe(S.true);
    expect(sj.Relational(sj.I, sj.I, '<', { evaluate: false })).toBeInstanceOf(sj.Rel);
  });
});

it('keeps a symbolic leading coefficient in Piecewise conditions', () => {
  expect(String(piecewise([1, Lt(mul(x, y), 2)], [0, true]))).toBe('Piecewise((1, x*y < 2), (0, True))');
});

it('retains undecidable inequalities for overlapping index ranges', () => {
  const a = sj.Idx('a', [1, 4]), b = sj.Idx('b', [3, 5]);
  for (const op of [sj.Lt, sj.Le, sj.Gt, sj.Ge]) expect(op(a, b)).toBeInstanceOf(sj.Rel);
  expect(sj.Lt(a, x)).toBeInstanceOf(sj.Rel);
});

it('compares Boolean atoms and uses exact facts about finite floats', () => {
  expect(Eq(S.true, S.true)).toBe(S.true);
  expect(Ne(S.true, S.false)).toBe(S.true);
  expect(Eq(S.true, S.false)).toBe(S.false);
  const irrational = sj.symbol('u', { irrational: true });
  const noninteger = sj.symbol('v', { integer: false });
  expect(Eq(irrational, new sj.Float(0.5))).toBe(S.false);
  expect(Ne(new sj.Float(2), noninteger)).toBe(S.true);
  expect(Eq(noninteger, new sj.Float(0))).toBe(S.false);
  expect(Eq(noninteger, new sj.Float(0.5))).toBeInstanceOf(sj.Rel);
  expect(() => Gt(sj.add(sj.symbol('r', { real: true }), sj.I), 0)).toThrow(TypeError);
});

it('compares a bounded index against disjoint numeric bounds', () => {
  const i = sj.Idx('i', [1, 3]);
  expect(Lt(i, 5)).toBe(S.true);
  expect(Lt(i, 0)).toBe(S.false);
});

it('checks realness before ordering identical expressions and bounds factorials', () => {
  const x = sj.symbol('u');
  const n = sj.symbol('n', { integer: true, nonnegative: true });
  const r = sj.symbol('r', { real: true });
  expect(Lt(x, x)).toBeInstanceOf(sj.Rel);
  expect(Le(r, r)).toBe(S.true);
  const f = new sj.Fn('factorial', [n]);
  const g = new sj.Fn('factorial', [n.add(2)]);
  expect(Ge(f, 1)).toBe(S.true);
  expect(Lt(f, 1)).toBe(S.false);
  expect(Gt(g, 1)).toBe(S.true);
  expect(Lt(1, g)).toBe(S.true);
  expect(Gt(f, 2)).toBeInstanceOf(sj.Rel);
});

it('leaves a factorial comparison undecided when the argument can be negative', () => {
  const x = sj.symbol('x', { integer: true });
  expect(Ge(new sj.Fn('factorial', [x]), 1)).toBeInstanceOf(sj.Rel);
});

it('distinguishes the two Boolean atoms in equality and inequality', () => {
  expect(Eq(sj.S.true, sj.S.false)).toBe(sj.S.false);
  expect(Ne(sj.S.true, sj.S.false)).toBe(sj.S.true);
});

it('keeps undecided integral Float comparisons and evaluates Cartesian numeric inequalities', () => {
  const integer = new sj.Sym('n', { integer: true });
  expect(Eq(integer, new sj.Float(1))).toBeInstanceOf(sj.Rel);
  expect(Ne(new sj.Float(1), integer)).toBeInstanceOf(sj.Rel);
  expect(Eq(sj.add(1, sj.I), 0)).toBe(S.false);
  expect(Eq(new sj.Add([sj.I, sj.mul(sj.S.Half, new sj.Pow(sj.add(3, sj.neg(sj.I)), sj.S.Two))]), 0)).toBeInstanceOf(sj.Rel);
});

describe('relations of infinite and assumed symbols (SymPy is_eq, is_ge)', () => {
  const xp = sj.symbol('xp', { extendedPositive: true, infinite: true });
  const xn = sj.symbol('xn', { extendedNegative: true, infinite: true });
  const xr = sj.symbol('xr', { extendedReal: true, infinite: true });
  const xi = sj.symbol('xi', { infinite: true });
  const xc = sj.symbol('xc', { infinite: true, extendedReal: false });
  const f = sj.symbol('f', { finite: true });
  it('orders infinite symbols against numbers and each other', () => {
    expect(Ge(xp, 1)).toBe(S.true);
    expect(Gt(1, xp)).toBe(S.false);
    expect(Lt(xn, xp)).toBe(S.true);
    expect(Le(xp, oo)).toBe(S.true);
    // the difference decides it, or nothing does
    expect(Ge(xr, 1)).toBeInstanceOf(sj.Rel);
    expect(Ge(xi, 1)).toBeInstanceOf(sj.Rel);
    expect(Ge(xr, x)).toBeInstanceOf(sj.Rel);
  });
  it('equates infinite symbols by their realness and sign', () => {
    expect(Eq(xp, oo)).toBe(S.true);
    expect(Eq(xp, xn)).toBe(S.false);
    expect(Eq(f, xi)).toBe(S.false);
    expect(Eq(xr, xc)).toBe(S.false);
    expect(Eq(xr, xp)).toBeInstanceOf(sj.Rel);
    expect(Eq(xp, xr)).toBeInstanceOf(sj.Rel);
    expect(Eq(add(1, mul(sj.I, oo)), add(1, mul(sj.I, xp)))).toBe(S.true);
    expect(Eq(add(1, mul(sj.I, oo)), add(1, mul(sj.I, xn)))).toBe(S.false);
    // xr may be oo
    expect(Eq(add(1, mul(sj.I, oo)), add(1, mul(sj.I, xr)))).toBeInstanceOf(sj.Rel);
    expect(Ge(new sj.Fn('atan', [xp]), 2)).toBeDefined();
    // the real and imaginary parts, then the arguments
    expect(Eq(add(1, mul(oo, sj.I)), add(2, mul(sj.I, xr)))).toBe(S.false);
    expect(Eq(zoo, add(sj.sqrt(2), mul(oo, sj.I)))).toBe(S.false);
    expect(Eq(xi, x)).toBeInstanceOf(sj.Rel);
    expect(Eq(xi, zoo)).toBe(S.false);
    const saved = impl.fn;
    try {
      delete impl.fn;
      expect(Eq(xi, xc)).toBeInstanceOf(sj.Rel);
    } finally {
      impl.fn = saved;
    }
  });
  it('decides an equality from the numerator and the denominator of the difference', () => {
    const p = sj.symbol('p', { positive: true });
    const zero = sj.symbol('z0', { zero: true });
    const nz = sj.symbol('nz', { zero: false, finite: true });
    expect(Eq(pow(add(1, pow(f, -1)), -1), 1)).toBe(S.false);
    expect(Eq(mul(zero, pow(nz, -1)), 0)).toBe(S.true);
    expect(Eq(mul(f, pow(xi, -1)), 0)).toBe(S.true);
    expect(Eq(mul(p, pow(add(p, -1), -1)), 1)).toBe(S.false);
    expect(Eq(add(xi, p), p)).toBe(S.false);
    expect(Eq(mul(zero, pow(add(x, 1), -1)), 0)).toBeInstanceOf(sj.Rel);
    expect(Eq(mul(xi, pow(x, -1)), 1)).toBe(S.false);
    expect(Ne(mul(xi, pow(x, -1)), 1)).toBe(S.true);
    expect(Eq(mul(f, pow(add(xp, x), -1)), 0)).toBeDefined();
    expect(Eq(mul(p, x), 1)).toBeInstanceOf(sj.Rel);
    expect(Eq(mul(f, pow(sj.symbol('g', { finite: true }), -1)), 1)).toBeInstanceOf(sj.Rel);
    expect(Eq(add(sj.symbol('r', { real: true }), mul(sj.I, oo)), add(1, mul(sj.I, oo)))).toBeInstanceOf(sj.Rel);
    const saved = impl.asNumerDenom;
    try {
      delete impl.asNumerDenom;
      expect(Eq(mul(p, x), 1)).toBeInstanceOf(sj.Rel);
    } finally {
      impl.asNumerDenom = saved;
    }
  });
  it('compares close numbers at higher precision and only Booleans with Booleans', () => {
    expect(Lt(sj.rational(905502432259640373n, 288230376151711744n), pi)).toBe(S.false);
    expect(Eq(sj.log(add(pow(sj.cos(2), 2), pow(sj.sin(2), 2))), 0)).toBe(S.true);
    expect(Eq(S.true, 1)).toBe(S.false);
    expect(Ne(sj.not(x), 0)).toBe(S.true);
    expect(Eq(x, S.true)).toBeInstanceOf(sj.Rel);
  });
});

describe('relations between tuples', () => {
  const [x, y] = sj.symbols('x y');
  it('compares elementwise', () => {
    expect(String(rel('Lt', sj.Tuple(x, 1), sj.Tuple(y, 2)))).toBe('(x, 1) < (y, 2)');
    expect(rel('Ne', sj.Tuple(1, x), sj.Tuple(2, x))).toBe(S.true);
    expect(rel('Ne', sj.Tuple(1), sj.Tuple(1, 2))).toBe(S.true);
    expect(rel('Ne', sj.Tuple(1, 2), sj.Tuple(1, 2))).toBe(S.false);
    expect(String(rel('Ne', sj.Tuple(x), sj.Tuple(y)))).toBe('Ne((x,), (y,))');
  });
});
