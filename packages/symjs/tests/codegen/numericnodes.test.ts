// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { describe, expect, it } from 'vitest';
import { Rational, diff, evalf, rewrite, symbols } from '../../src';
import { cosm1, floatCeiling, floatFloor, logaddexp, logaddexp2, numpyMaximum, numpyMinimum, powm1 } from '../../src/codegen';

const [x, y, z] = symbols('x y z');
const s = (v: unknown) => String(v);

describe('logaddexp', () => {
  it('rewrites, differentiates and evaluates (SymPy numpy_nodes)', () => {
    expect(s(rewrite(logaddexp(x, y), 'log'))).toBe('log(exp(x) + exp(y))');
    expect(s(diff(logaddexp(x, y), x))).toBe('1/(exp(-x + y) + 1)');
    expect(s(diff(logaddexp(x, y), y))).toBe('1/(exp(x - y) + 1)');
    expect(s(evalf(logaddexp(1, 2)))).toBe('2.31326168751822');
  });

  it('works in base two', () => {
    expect(s(rewrite(logaddexp2(x, y), 'log'))).toBe('log(2**x + 2**y)/log(2)');
    expect(s(diff(logaddexp2(x, y), x))).toBe('1/(2**(-x + y) + 1)');
    expect(s(diff(logaddexp2(x, y), y))).toBe('1/(2**(x - y) + 1)');
    expect(s(evalf(logaddexp2(1, 2)))).toBe('2.58496250072116');
  });
});

describe('elementwise extrema', () => {
  it('rewrite to Min and Max and evaluate numerically', () => {
    expect(s(rewrite(numpyMinimum(x, y, z), 'Min'))).toBe('Min(x, y, z)');
    expect(s(rewrite(numpyMaximum(x, y), 'Max'))).toBe('Max(x, y)');
    expect(s(evalf(numpyMinimum(1, 2)))).toBe('1.00000000000000');
    expect(s(evalf(numpyMaximum(1, 2)))).toBe('2.00000000000000');
  });
});

describe('cosm1 and powm1', () => {
  it('rewrite, differentiate and evaluate (SymPy scipy_nodes)', () => {
    expect(s(rewrite(cosm1(x), 'cos'))).toBe('cos(x) - 1');
    expect(s(diff(cosm1(x), x))).toBe('-sin(x)');
    expect(s(evalf(cosm1(Rational.of(1n, 10n))))).toBe('-0.00499583472197423');
    expect(s(rewrite(powm1(x, y), 'Pow'))).toBe('x**y - 1');
    expect(s(diff(powm1(x, y), x))).toBe('x**(y - 1)*y');
    expect(s(diff(powm1(x, y), y))).toBe('x**y*log(x)');
    expect(s(evalf(powm1(2, Rational.of(1n, 2n))))).toBe('0.414213562373095');
    expect(s(evalf(powm1(-2, 2)))).toBe('3.00000000000000');
  });
});

describe('float rounding', () => {
  it('evaluates numerically', () => {
    expect(s(evalf(floatFloor(Rational.of(5n, 2n))))).toBe('2.00000000000000');
    expect(s(evalf(floatCeiling(Rational.of(5n, 2n))))).toBe('3.00000000000000');
  });
});
