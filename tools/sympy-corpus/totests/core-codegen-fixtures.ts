// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_sympy__codegen__numpy_nodes__logaddexp': {
    api: ['Expr', 'logaddexp', 'rebuild', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const value = logaddexp(x, y);
      expect(logaddexp.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__numpy_nodes__logaddexp2': {
    api: ['Expr', 'logaddexp2', 'rebuild', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const value = logaddexp2(x, y);
      expect(logaddexp2.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__numpy_nodes__minimum': {
    api: ['Expr', 'numpyMinimum', 'rebuild', 'symbols'],
    body: `
      const [x, y, z] = symbols('x y z');
      const value = numpyMinimum(x, y, z);
      expect(numpyMinimum.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__numpy_nodes__maximum': {
    api: ['Expr', 'numpyMaximum', 'rebuild', 'symbols'],
    body: `
      const [x, y, z] = symbols('x y z');
      const value = numpyMaximum(x, y, z);
      expect(numpyMaximum.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__scipy_nodes__cosm1': {
    api: ['Expr', 'cosm1', 'rebuild', 'symbols'],
    body: `
      const [x] = symbols('x');
      const value = cosm1(x);
      expect(cosm1.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__scipy_nodes__powm1': {
    api: ['Expr', 'powm1', 'rebuild', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const value = powm1(x, y);
      expect(powm1.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__fnodes__isign': {
    api: ['Expr', 'isign', 'rebuild', 'symbols'],
    body: `
      const [x] = symbols('x');
      const value = isign(1, x);
      expect(isign.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__fnodes__dsign': {
    api: ['Expr', 'dsign', 'rebuild', 'symbols'],
    body: `
      const [x] = symbols('x');
      const value = dsign(1, x);
      expect(dsign.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__fnodes__cmplx': {
    api: ['Expr', 'cmplx', 'rebuild', 'symbols'],
    body: `
      const [x, y] = symbols('x y');
      const value = cmplx(x, y);
      expect(cmplx.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__codegen__fnodes__merge': {
    api: ['Eq', 'Expr', 'merge', 'rebuild', 'symbols'],
    body: `
      const [x] = symbols('x');
      const value = merge(1, 2, Eq(x, 0));
      expect(merge.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__printing__rust__float_floor': {
    api: ['Expr', 'floatFloor', 'rebuild', 'symbols'],
    body: `
      const [x] = symbols('x');
      const value = floatFloor(x);
      expect(floatFloor.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
  'test_sympy__printing__rust__float_ceiling': {
    api: ['Expr', 'floatCeiling', 'rebuild', 'symbols'],
    body: `
      const [x] = symbols('x');
      const value = floatCeiling(x);
      expect(floatCeiling.isApplied(value)).toBe(true);
      expect(value.args.every(arg => arg instanceof Expr)).toBe(true);
      expect(rebuild(value, value.args).equals(value)).toBe(true);
    `,
  },
};

export function coreCodegenFixture(c: { module: string; test?: string; fn?: string }): Fixture | undefined {
  if (c.module !== 'sympy.core.tests.test_args' || c.fn !== '_test_args' || c.test === undefined) return undefined;
  return fixtures[c.test];
}
