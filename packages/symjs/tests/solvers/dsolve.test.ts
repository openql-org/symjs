// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

// Tests of src/solvers/dsolve.ts: dsolve and classify_ode, with their hints; expected values from SymPy 1.14.

import { assert, describe, expect, it } from 'vitest';
import * as sj from '../../src';
import { classifyOde, diff, dsolve, NotImplementedError, parse, symbols, SymFunction as Fn, SymFunction } from '../../src';
import type { UndefFn } from '../../src/core/nodes';

const [x] = symbols('x');
const f = Fn('f');
const fx = f(x) as UndefFn;
const show = (r: unknown) => (Array.isArray(r) ? `[${r.map(String).join(', ')}]` : String(r));

it('solves equations reducible by u = x**n*f(x)', () => {
  for (const [input, hint] of [
    ['(x - x**2*f(x))*Derivative(f(x),x) - f(x)', 'separable_reduced'],
    ['x**3*Derivative(f(x),x) + x**2*f(x) - x**4*f(x)**2 + 20', '1st_rational_riccati'],
    ['x*Derivative(f(x),x) - f(x)**2*x**2', '1st_rational_riccati'],
  ] as const) {
    const eq = parse(input), result = dsolve(eq, fx, { hint });
    const solutions = Array.isArray(result) ? result : [result];
    expect(solutions.length).toBeGreaterThan(0);
    for (const solution of solutions) {
      expect(solution).toBeInstanceOf(sj.Rel);
      if (!(solution instanceof sj.Rel)) throw new TypeError('Expected an equation');
      expect(solution.lhs.equals(fx)).toBe(true);
      const residual = sj.doit(eq.subs([[fx, solution.rhs]]));
      expect(sj.simplify(residual).equals(0), String(residual)).toBe(true);
    }
    expect(classifyOde(eq, fx)).toContain(hint);
  }
});

it('rejects unmatched reduced and rational Riccati equations', () => {
  for (const [eq, hint] of [
    ['Derivative(f(x),x)**2 + f(x)', 'separable_reduced'],
    ['Derivative(f(x),x) + x + f(x) + x*f(x)**2', 'separable_reduced'],
    ['Derivative(f(x),x) + f(x)/x', 'separable_reduced'],
    ['Derivative(f(x),x) + f(x)**2 + f(x)**3', 'separable_reduced'],
    ['Derivative(f(x),x) + x*f(x)**3', '1st_rational_riccati'],
    ['Derivative(f(x),x) + f(x)**3', '1st_rational_riccati'],
  ] as const) expect(() => dsolve(parse(eq), fx, { hint })).toThrow(RangeError);
  // SymPy solves this one with 1st_rational_riccati
  expect(() => dsolve(parse('Derivative(f(x),x) + (x*f(x) + 1/(x*f(x)) + 1)*f(x)/x'), fx, { hint: '1st_rational_riccati' })).toThrow();
});
/** SymPy hints that classifyOde does not report (no matcher here). */
const UNMATCHED = new Set(['1st_rational_riccati', 'separable_reduced', 'separable_reduced_Integral', '2nd_nonlinear_autonomous_conserved', '2nd_nonlinear_autonomous_conserved_Integral']);
// expected values from SymPy 1.14 classify_ode, without the hints in UNMATCHED
const CLASSIFY: [string, string[]][] = [
  ['Derivative(f(x),x,x)*f(x) + x', []],
  ['Derivative(f(x),x) - f(x)**2*sin(x) - f(x)*cos(x)', ['factorable', 'Bernoulli', '1st_power_series', 'lie_group', 'Bernoulli_Integral']],
  ['Derivative(f(x),x,x) + Derivative(f(x),x)*x**2 + f(x)*x', ['factorable', '2nd_power_series_ordinary']],
  ['x*Derivative(f(x),x,x) + Derivative(f(x),x) + f(x)**2', []],
  ['Derivative(f(x),x) + f(x)**2*exp(x) - 2*f(x)', ['factorable', 'Bernoulli', '1st_power_series', 'lie_group', 'Bernoulli_Integral']],
  ['Derivative(f(x),x,x)+f(x)-exp(x)*log(x)', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x) - f(x)**2*x', ['separable', '1st_exact', 'Bernoulli', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'Bernoulli_Integral']],
  ['Derivative(f(x),x) + f(x)/x - x*f(x)**3', ['Bernoulli', 'lie_group', 'Bernoulli_Integral']],
  ['Derivative(f(x),x) - f(x) - x*f(x)**2', ['factorable', 'Bernoulli', '1st_power_series', 'lie_group', 'Bernoulli_Integral']],
  ['Derivative(f(x),x) + f(x)**2 + 2/x**2', ['Riccati_special_minus2', 'lie_group']],
  ['Derivative(f(x),x) - a*f(x)**2 - b/x**2', ['Riccati_special_minus2', 'lie_group']],
  ['Derivative(f(x),x,x) - x*f(x)', ['2nd_linear_airy', '2nd_power_series_ordinary']],
  ['Derivative(f(x),x,x) + 4*x*f(x)', ['2nd_linear_airy', '2nd_power_series_ordinary']],
  ['x**2*Derivative(f(x),x,x) + x*Derivative(f(x),x) + (x**2 - 4)*f(x)', ['factorable', '2nd_linear_bessel', '2nd_power_series_regular']],
  ['x**2*Derivative(f(x),x,x) + x*Derivative(f(x),x) + (x**2 - 1/4)*f(x)', ['factorable', '2nd_linear_bessel', '2nd_power_series_regular']],
  ['Derivative(f(x),x,x) + Derivative(f(x),x)**2/f(x) + Derivative(f(x),x)/x', ['factorable', 'Liouville', 'Liouville_Integral']],
  ['Derivative(f(x),x,x) + 2/f(x)*Derivative(f(x),x)**2', ['factorable', 'Liouville', 'Liouville_Integral']],
  ['Derivative(f(x),x,3) - Derivative(f(x),x,2)/x', ['nth_linear_euler_eq_homogeneous', 'nth_order_reducible']],
  ['x**2*Derivative(f(x),x,x) - 2*f(x) - x**3', ['nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['x**3*Derivative(f(x),x,3) + x*Derivative(f(x),x) - f(x)', ['factorable', 'nth_linear_euler_eq_homogeneous']],
  ['Derivative(f(x),x,x) + f(x) - tan(x)', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) - 2*Derivative(f(x),x) + f(x) - exp(x)/x', ['factorable', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['(x**2 + f(x)**2) - 2*x*f(x)*Derivative(f(x),x)', ['factorable', '1st_exact', 'Bernoulli', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'almost_linear', 'lie_group', '1st_exact_Integral', 'Bernoulli_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral', 'almost_linear_Integral']],
  ['2*x*f(x) + (x**2 + f(x)**2)*Derivative(f(x),x)', ['factorable', '1st_exact', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', '1st_power_series', 'lie_group', '1st_exact_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['cos(f(x)) - x*sin(f(x))*Derivative(f(x),x)', ['factorable', 'separable', '1st_exact', 'almost_linear', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'almost_linear_Integral']],
  ['Derivative(f(x),x) - exp(f(x))*x', ['separable', '1st_exact', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['Derivative(f(x),x)*exp(-f(x)) - x', ['factorable', 'separable', '1st_exact', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['Derivative(f(x),x) - f(x)*log(f(x))/x', ['separable', '1st_exact', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['Derivative(f(x),x) - sin(x)*cos(f(x))', ['separable', '1st_exact', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['f(x)*Derivative(f(x),x) - x', ['factorable', 'separable', '1st_exact', 'Bernoulli', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'Bernoulli_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['Derivative(f(x),x,x)**2 - 1', ['factorable', 'nth_algebraic', 'nth_algebraic_Integral']],
  ['Derivative(f(x),x,x) - exp(x)', ['nth_algebraic', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_algebraic_Integral', 'nth_linear_constant_coeff_variation_of_parameters_Integral', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,3) - x', ['nth_algebraic', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_algebraic_Integral', 'nth_linear_constant_coeff_variation_of_parameters_Integral', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + 3*Derivative(f(x),x) + 2*f(x) - sin(x)*exp(x)', ['factorable', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + f(x) - x*cos(x)', ['nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,4) + 2*Derivative(f(x),x,2) + f(x)', ['nth_linear_constant_coeff_homogeneous']],
  ['Derivative(f(x),x,x) - 4*Derivative(f(x),x) + 13*f(x)', ['factorable', 'nth_linear_constant_coeff_homogeneous', '2nd_power_series_ordinary']],
  ['Derivative(f(x),x,x) - a**2*f(x)', ['nth_linear_constant_coeff_homogeneous', '2nd_power_series_ordinary']],
  ['Derivative(f(x),x,x) + I*f(x)', ['nth_linear_constant_coeff_homogeneous', '2nd_power_series_ordinary']],
  ['Derivative(f(x),x) - a*f(x) - exp(b*x)', ['1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x) + 2*x*f(x) - x', ['factorable', 'separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['Derivative(f(x),x) + f(x)*tan(x) - sin(2*x)', ['1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['Derivative(f(x),x,x) + x*Derivative(f(x),x) + f(x)', ['factorable', '2nd_power_series_ordinary']],
  ['Derivative(f(x),x,x) + Derivative(f(x),x)*f(x)', ['factorable']],
  ['Derivative(f(x),x) - x**2 - f(x)**2', ['1st_power_series', 'lie_group']],
  ['x*Derivative(f(x),x) + f(x) - f(x)**2*log(x)', ['factorable', 'Bernoulli', 'lie_group', 'Bernoulli_Integral']],
  ['Derivative(f(x),x) - 1/(x + f(x))', ['1st_power_series', 'lie_group']],
  ['Derivative(f(x),x) - sin(x + f(x))', ['1st_power_series', 'lie_group']],
  ['Derivative(f(x),x) - f(x)**3*sin(x)', ['separable', '1st_exact', 'Bernoulli', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'Bernoulli_Integral']],
  ['Derivative(f(x),x)*x*log(x) - f(x)', ['factorable', 'separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', 'lie_group', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['x*Derivative(f(x),x) - f(x) - x*exp(f(x)/x)', ['factorable', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'lie_group', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['Derivative(f(x),x) + sin(f(x))', ['separable', '1st_exact', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['Derivative(f(x),x) - 3*f(x)**(2/3)', ['separable', '1st_exact', 'Bernoulli', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'Bernoulli_Integral']],
  ['x**2*Derivative(f(x),x) - f(x)**2 - x*f(x)', ['factorable', 'Bernoulli', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'lie_group', 'Bernoulli_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['Derivative(f(x),x,x) - 1/f(x)**3', []],
  ['f(x)*Derivative(f(x),x,x) - Derivative(f(x),x)**2', ['factorable', 'Liouville', 'Liouville_Integral']],
  ['Derivative(f(x),x,x) + exp(f(x))', []],
  ['Derivative(f(x),x,x,x)*Derivative(f(x),x,x) - 1', ['nth_order_reducible']],
  ['Derivative(f(x),x) - cos(x)*f(x) - cos(x)', ['factorable', 'separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['x*Derivative(f(x),x) + f(x) - x*exp(x)', ['factorable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', 'lie_group', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['Derivative(f(x),x) - x*exp(-f(x))', ['separable', '1st_exact', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['Derivative(f(x),x,x) - x**2*f(x)', ['2nd_power_series_ordinary']],
  ['x**2*Derivative(f(x),x,x) + f(x) - x', ['nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['x**3*Derivative(f(x),x,3) + 3*x**2*Derivative(f(x),x,2) + 2*x*Derivative(f(x),x)', ['factorable', 'nth_linear_euler_eq_homogeneous', 'nth_order_reducible']],
  ['x**2*Derivative(f(x),x,x) - 3*x*Derivative(f(x),x) + 4*f(x) - x**2', ['factorable', 'nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + f(x) - sin(x)/x', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + f(x) - exp(x**2)', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) - f(x) - 1/cosh(x)', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,3) - 3*Derivative(f(x),x,2) + 3*Derivative(f(x),x) - f(x) - exp(x)', ['factorable', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x) - f(x)*x - x*f(x)**2', ['factorable', 'separable', '1st_exact', 'Bernoulli', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'Bernoulli_Integral']],
  ['Derivative(f(x),x) - f(x)**2 - f(x)/x - 1/x**2', ['Riccati_special_minus2', 'lie_group']],
  ['Derivative(f(x),x) + f(x)**2 - 1/x**2', ['Riccati_special_minus2', 'lie_group']],
  ['Derivative(f(x),x,x)*Derivative(f(x),x) - 1', ['factorable', 'nth_order_reducible']],
  ['Derivative(f(x),x,x) - Derivative(f(x),x)/x - x**2*Derivative(f(x),x)**2', ['factorable', 'nth_order_reducible']],
  ['f(x)*Derivative(f(x),x) + x*f(x)**2 - x', ['factorable', 'separable', '1st_exact', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['x*f(x)*Derivative(f(x),x) - f(x)**2 - x**2', ['factorable', '1st_exact', 'Bernoulli', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'almost_linear', 'lie_group', '1st_exact_Integral', 'Bernoulli_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral', 'almost_linear_Integral']],
  ['(x + f(x))*Derivative(f(x),x) + f(x) - x', ['factorable', '1st_exact', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', '1st_power_series', 'lie_group', '1st_exact_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['(2*x + 3*f(x) + 1)*Derivative(f(x),x) - (x - f(x) + 2)', ['factorable', 'linear_coefficients', '1st_power_series', 'lie_group', 'linear_coefficients_Integral']],
  ['(x + f(x) + 1)*Derivative(f(x),x) - (2*x + 2*f(x) - 1)', ['factorable', '1st_power_series', 'lie_group']],
  ['Derivative(f(x),x) - exp(x - f(x))', ['separable', '1st_exact', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['Derivative(f(x),x) - f(x)/(x + f(x)**2)', ['1st_power_series', 'lie_group']],
  ['Derivative(f(x),x) - x**2*exp(-x**3)*f(x)', ['separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['sin(x)*Derivative(f(x),x) + cos(x)*f(x) - 1', ['factorable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', 'lie_group', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['Derivative(f(x),x,x) + exp(x)*f(x)', ['2nd_power_series_ordinary']],
  ['Derivative(f(x),x,x) + a*x*f(x)', ['2nd_linear_airy', '2nd_power_series_ordinary']],
  ['Derivative(f(x),x,x) - (x**2 + 1)*f(x)', ['2nd_power_series_ordinary']],
  ['x*Derivative(f(x),x,x) + 2*Derivative(f(x),x) + x*f(x)', ['factorable', '2nd_linear_bessel', '2nd_power_series_regular']],
  ['x**2*Derivative(f(x),x,x) + x*Derivative(f(x),x) + (4*x**4 - 9)*f(x)', ['factorable', '2nd_linear_bessel', '2nd_power_series_regular']],
  ['Derivative(f(x),x,x) - 2*Derivative(f(x),x) + 2*f(x) - exp(x)*cos(x)', ['factorable', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + f(x) - sin(2*x)*cos(x)', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + 4*f(x) - x**2*exp(x) - sin(x)', ['nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + 4*f(x) - log(x)', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + 4*f(x) - x*sin(x)**2', ['nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x),x,x) + 2*x*Derivative(f(x),x)**2', ['factorable', 'nth_order_reducible']],
  ['x*Derivative(f(x),x,x) + Derivative(f(x),x)**2', ['factorable', 'nth_order_reducible']],
  ['Derivative(f(x),x,4) - Derivative(f(x),x,2)', ['nth_linear_constant_coeff_homogeneous', 'nth_order_reducible']],
  ['Derivative(f(x),x,3) + Derivative(f(x),x)', ['nth_linear_constant_coeff_homogeneous', 'nth_order_reducible']],
  ['Derivative(f(x),x) - f(x)**2 + f(x)*sin(x) - cos(x)', ['1st_power_series', 'lie_group']],
  ['Derivative(f(x),x) + f(x)**2 - 2/x**2 + 1/x', ['lie_group']],
  ['Derivative(f(x),x) - a/x**2 - f(x)**2', ['Riccati_special_minus2', 'lie_group']],
  ['2*x*Derivative(f(x),x) - f(x) - x**2*f(x)**3', ['factorable', '1st_exact', 'Bernoulli', 'lie_group', '1st_exact_Integral', 'Bernoulli_Integral']],
  ['Derivative(f(x),x) - f(x)**(1/2)*x', ['separable', '1st_exact', 'Bernoulli', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', 'Bernoulli_Integral']],
];
// expected values from SymPy 1.14 dsolve
const DSOLVE: [string, string][] = [
  // Euler equations with complex characteristic roots: one sin and one cos term per conjugate pair
  ['x**2*Derivative(f(x),x,x) + f(x)', 'Eq(f(x), sqrt(x)*(C1*sin(sqrt(3)*log(x)/2) + C2*cos(sqrt(3)*log(x)/2)))'],
  ['Derivative(f(x),x,x) + f(x)/x**2', 'Eq(f(x), sqrt(x)*(C1*sin(sqrt(3)*log(x)/2) + C2*cos(sqrt(3)*log(x)/2)))'],
  ['x**2*Derivative(f(x),x,x) + x*Derivative(f(x),x) + f(x)', 'Eq(f(x), C1*sin(log(x)) + C2*cos(log(x)))'],
  ['x**3*Derivative(f(x),x,3) + 3*x**2*Derivative(f(x),x,2) + 2*x*Derivative(f(x),x)', 'Eq(f(x), C1 + C2*sin(log(x)) + C3*cos(log(x)))'],
  ['x**2*Derivative(f(x),x,x) + f(x) - x', 'Eq(f(x), C1*sqrt(x)*sin(sqrt(3)*log(x)/2) + C2*sqrt(x)*cos(sqrt(3)*log(x)/2) + x)'],
  ['Derivative(f(x),x) + f(x)**2 + 2/x**2', 'Eq(f(x), (-sqrt(7)*tan(C1 + sqrt(7)*log(x)/2) + 1)/(2*x))'],
  ['Derivative(f(x),x) - a*f(x)**2 - b/x**2', 'Eq(f(x), -(-sqrt(4*a*b - 1)*tan(C1 + sqrt(4*a*b - 1)*log(x)/2) + 1)/(2*a*x))'],
  ['Derivative(f(x),x,x) - x*f(x)', 'Eq(f(x), C1*airyai(x) + C2*airybi(x))'],
  ['Derivative(f(x),x,x) + 4*x*f(x)', 'Eq(f(x), C1*airyai(-2**(2/3)*x) + C2*airybi(-2**(2/3)*x))'],
  ['x**2*Derivative(f(x),x,x) + x*Derivative(f(x),x) + (x**2 - 4)*f(x)', 'Eq(f(x), C1*besselj(2, x) + C2*bessely(2, x))'],
  ['x**2*Derivative(f(x),x,x) + x*Derivative(f(x),x) + (x**2 - 1/4)*f(x)', 'Eq(f(x), C1*besselj(1/2, x) + C2*bessely(1/2, x))'],
  ['x*Derivative(f(x),x,x) - Derivative(f(x),x)', 'Eq(f(x), C1 + C2*x**2)'],
  ['Derivative(f(x),x,3) - Derivative(f(x),x,2)/x', 'Eq(f(x), C1 + C2*x + C3*x**3)'],
  ['x**3*Derivative(f(x),x,3) + x*Derivative(f(x),x) - f(x)', 'Eq(f(x), x*(C1 + C2*log(x) + C3*log(x)**2))'],
  ['Derivative(f(x),x,x) - 2*Derivative(f(x),x) + f(x) - exp(x)/x', 'Eq(f(x), (C1 + x*(C2 + log(x)))*exp(x))'],
  ['Derivative(f(x),x) - (x + f(x) + 1)/(x - f(x) + 3)', 'Eq(log(x + 2), C1 - log(sqrt(1 + (f(x) - 1)**2/(x + 2)**2)) + atan((f(x) - 1)/(x + 2)))'],
  ['(x**2 + f(x)**2) - 2*x*f(x)*Derivative(f(x),x)', '[Eq(f(x), -sqrt(x*(C1 + x))), Eq(f(x), sqrt(x*(C1 + x)))]'],
  ['cos(f(x)) - x*sin(f(x))*Derivative(f(x),x)', '[Eq(f(x), -acos(C1/x) + 2*pi), Eq(f(x), acos(C1/x))]'],
  ['exp(f(x)) + x*exp(f(x))*Derivative(f(x),x)', 'Eq(f(x), C1 - log(x))'],
  ['Derivative(f(x),x) - f(x)*log(f(x))/x', 'Eq(f(x), exp(C1*x))'],
  ['f(x)*Derivative(f(x),x) - x', '[Eq(f(x), -sqrt(C1 + x**2)), Eq(f(x), sqrt(C1 + x**2))]'],
  ['Derivative(f(x),x)**2 - x**2', '[Eq(f(x), C1 + x**2/2), Eq(f(x), C1 - x**2/2)]'],
  ['(Derivative(f(x),x) - x)*(Derivative(f(x),x) + f(x))', '[Eq(f(x), C1 + x**2/2), Eq(f(x), C1*exp(-x))]'],
  ['Derivative(f(x),x)*(f(x) - 1)**2', 'Eq(f(x), C1)'],
  ['Derivative(f(x),x,x) - exp(x)', 'Eq(f(x), C1 + C2*x + exp(x))'],
  ['Derivative(f(x),x,x) + 3*Derivative(f(x),x) + 2*f(x) - sin(x)*exp(x)', 'Eq(f(x), C1*exp(-2*x) + C2*exp(-x) + (sin(x) - cos(x))*exp(x)/10)'],
  ['Derivative(f(x),x,x) + f(x) - x*cos(x)', 'Eq(f(x), (C1 + x/4)*cos(x) + (C2 + x**2/4)*sin(x))'],
  ['Derivative(f(x),x,4) + 2*Derivative(f(x),x,2) + f(x)', 'Eq(f(x), (C1 + C2*x)*sin(x) + (C3 + C4*x)*cos(x))'],
  ['Derivative(f(x),x,x) - 4*Derivative(f(x),x) + 13*f(x)', 'Eq(f(x), (C1*sin(3*x) + C2*cos(3*x))*exp(2*x))'],
  ['Derivative(f(x),x,x) - a**2*f(x)', 'Eq(f(x), C1*exp(-a*x) + C2*exp(a*x))'],
  ['Derivative(f(x),x,x) + I*f(x)', 'Eq(f(x), C1*exp(-x*sqrt(-I)) + C2*exp(x*sqrt(-I)))'],
  ['Derivative(f(x),x) - a*f(x) - exp(b*x)', 'Eq(f(x), C1*exp(a*x) - exp(b*x)/(a - b))'],
  ['Derivative(f(x),x) - f(x)/x - x**2*sin(x)', 'Eq(f(x), x*(C1 - x*cos(x) + sin(x)))'],
  ['Derivative(f(x),x)*x*log(x) - f(x)', 'Eq(f(x), C1*log(x))'],
  ['Derivative(f(x),x) - 3*f(x)**(2/3)', 'Eq(f(x), C1**3/27 + C1**2*x/3 + C1*x**2 + x**3)'],
  ['x**2*Derivative(f(x),x) - f(x)**2 - x*f(x)', 'Eq(f(x), x/(C1 - log(x)))'],
  ['Derivative(f(x),x) - cos(x)*f(x) - cos(x)', 'Eq(f(x), C1*exp(sin(x)) - 1)'],
  ['x*Derivative(f(x),x) + f(x) - x*exp(x)', 'Eq(f(x), C1/x + exp(x) - exp(x)/x)'],
  ['Derivative(f(x),x) - (f(x) + x)/x', 'Eq(f(x), x*(C1 + log(x)))'],
  ['Derivative(f(x),x) - x*exp(-f(x))', 'Eq(f(x), log(C1 + x**2/2))'],
  ['Derivative(f(x),x,x) + f(x)/x**2', 'Eq(f(x), sqrt(x)*(C1*sin(sqrt(3)*log(x)/2) + C2*cos(sqrt(3)*log(x)/2)))'],
];
const show2 = (r: unknown): string => (Array.isArray(r) ? `[${r.map(show2).join(', ')}]` : String(r));
const ds = (s: string, hint?: string) => show2(dsolve(parse(s), fx, hint ? { hint } : {}));
/** a is a subsequence of b. */
const subsequence = (a: readonly string[], b: readonly string[]) => {
  let j = 0;
  for (const h of a) {
    while (j < b.length && b[j] !== h) j++;
    if (j === b.length) return false;
    j++;
  }
  return true;
};
// SymPy 1.14 classify_ode(eq, f(x)) without 'default' (an error name where it raises): the
// hints matched here are a subsequence (symjs has no matcher for several of SymPy's hints)
const CLASSIFY2: [string, string[] | string][] = [
  ['Derivative(f(x), x)**2 + f(x)', ['factorable', 'lie_group']],
  ['Derivative(f(x), x)*exp(Derivative(f(x), x)) + f(x)', ['factorable', 'lie_group']],
  ['Derivative(f(x), x)', ['nth_algebraic', 'separable', '1st_exact', '1st_linear', 'Bernoulli', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', '1st_power_series', 'lie_group', 'nth_linear_constant_coeff_homogeneous', 'nth_linear_euler_eq_homogeneous', 'nth_algebraic_Integral', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['Derivative(f(x), x)**2 - 4*f(x)', ['factorable', 'lie_group']],
  ['Derivative(f(x), x) + f(x) + x*f(x)**2 + f(x)**2', ['factorable', 'Bernoulli', '1st_rational_riccati', '1st_power_series', 'lie_group', 'Bernoulli_Integral']],
  ['Derivative(f(x), x) + f(x)**2 + f(x)**3', ['factorable', 'separable', '1st_exact', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral']],
  ['Derivative(f(x), x) + x*f(x)', ['separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['Derivative(f(x), x) + f(x)/x', ['separable', '1st_exact', '1st_linear', 'Bernoulli', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'almost_linear', 'lie_group', 'nth_linear_euler_eq_homogeneous', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral', 'almost_linear_Integral']],
  ['Derivative(f(x), x) + exp(Derivative(f(x), x)) + Derivative(f(x), x)**2', 'ERR NotImplementedError'],
  ['exp(Derivative(f(x), x))', 'ERR TypeError'],
  ['Derivative(f(x), x, 5) - Derivative(f(x), x) + f(x)', ['factorable', 'nth_linear_constant_coeff_homogeneous']],
  ['Derivative(f(x), x, 5) - Derivative(f(x), x) + f(x) - x', ['factorable', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x), x, 2) + f(x) - x*sin(x)', ['nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['Derivative(f(x), x, 2)*Derivative(f(x), x) + f(x)', ['factorable']],
  ['Derivative(f(x), x, 2) + Derivative(f(x), x)**3', ['factorable', 'nth_order_reducible']],
  ['(x**2 + 1)*Derivative(f(x), x, 2) + f(x)', ['2nd_hypergeometric', '2nd_hypergeometric_Integral', '2nd_power_series_ordinary']],
  ['x**2*Derivative(f(x), x, 2) + x**2*Derivative(f(x), x) + f(x)', ['factorable', '2nd_power_series_regular']],
  ['x**2*Derivative(f(x), x, 2) + x*Derivative(f(x), x) + (x**2 + x)*f(x)', ['factorable', '2nd_power_series_regular']],
  ['x**2*Derivative(f(x), x, 2) + x*Derivative(f(x), x) + sin(x)*f(x)', ['factorable', '2nd_power_series_regular']],
  ['x**2*Derivative(f(x), x, 2) + x*Derivative(f(x), x) + (x - 4)*f(x)', ['factorable', '2nd_linear_bessel', '2nd_power_series_regular']],
  ['x**2*Derivative(f(x), x, 2) + x*Derivative(f(x), x) + (x**2 - 4)*f(x)', ['factorable', '2nd_linear_bessel', '2nd_power_series_regular']],
  ['Derivative(f(x), x, 2) - x*f(x)', ['2nd_linear_airy', '2nd_power_series_ordinary']],
  ['Derivative(f(x), x) - (x + f(x) + 1)/(x - f(x) - 3)', ['linear_coefficients', '1st_power_series', 'lie_group', 'linear_coefficients_Integral']],
  ['Derivative(f(x), x) - (x + f(x) + 1)*(x**2 + 1)/((x - f(x) - 3)*(x**2 + 2))', ['factorable', '1st_power_series', 'lie_group']],
  ['Derivative(f(x), x) - (f(x)/x)**2 - exp(f(x)/x)', ['1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'lie_group', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['Derivative(f(x), x) - f(x)/x + exp(-f(x)/x)*x/f(x)', ['1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'lie_group', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['x*Derivative(f(x), x) - f(x) - sqrt(x**2 + f(x)**2)', ['factorable', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'lie_group', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral']],
  ['Derivative(f(x), x, 2) + Derivative(f(x), x)**2', ['factorable', 'Liouville', 'nth_order_reducible', 'Liouville_Integral']],
  ['Derivative(f(x), x, 3) - Derivative(f(x), x, 2)**2', ['nth_order_reducible']],
  ['Derivative(f(x), x, 2) - exp(Derivative(f(x), x))', ['factorable', 'nth_order_reducible']],
  ['x**2*Derivative(f(x), x, 2) - 2*x*Derivative(f(x), x) + 2*f(x) - x**3*exp(x)', ['factorable', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['x**2*Derivative(f(x), x, 2) - 2*x*Derivative(f(x), x) + 2*f(x) - log(x)', ['factorable', 'nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['x**2*Derivative(f(x), x, 2) + x*Derivative(f(x), x) - f(x) - 1/x', ['factorable', 'nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral']],
  ['(Derivative(f(x), x) - f(x))*(Derivative(f(x), x) + f(x))', ['factorable', 'lie_group']],
  ['(Derivative(f(x), x) - x)*(Derivative(f(x), x) - 1)*(Derivative(f(x), x) + x**2)', ['factorable', 'nth_algebraic', 'lie_group', 'nth_algebraic_Integral']],
  ['Derivative(f(x), x)**2 - x**2', ['factorable', 'nth_algebraic', 'lie_group', 'nth_algebraic_Integral']],
  ['Derivative(f(x), x)**3 - 1', ['factorable', 'nth_algebraic', 'lie_group', 'nth_algebraic_Integral']],
  ['f(x)*Derivative(f(x), x, 2) + Derivative(f(x), x)**2', ['factorable', 'Liouville', 'Liouville_Integral']],
  ['f(x) - x', ['nth_algebraic', 'nth_algebraic_Integral']],  ['Derivative(f(x), x) - f(x)/x', ['separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', 'lie_group', 'nth_linear_euler_eq_homogeneous', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
  ['Derivative(f(x), x) - (f(x) + 1)/(x + 2)', ['separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', 'linear_coefficients', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral', 'linear_coefficients_Integral']],
  ['x*Derivative(f(x), x, 2) + sin(Derivative(f(x), x, 2)) + Derivative(f(x), x, 3)', ['nth_order_reducible']],
  ['-Derivative(f(x), x, 2)**3 - Derivative(f(x), x, 2)**2 + Derivative(f(x), x, 3)', ['nth_order_reducible']],
  ['(f(x) + Derivative(f(x), x)*Derivative(f(x), x, 2))*(2*f(x) + Derivative(f(x), x)*Derivative(f(x), x, 2))', ['factorable']],
  ['(x + Derivative(f(x), x))*(x + f(x) + Derivative(f(x), x))', ['factorable', 'lie_group']],
  ['-x*exp(x) + f(x) - 2*Derivative(f(x), x) + Derivative(f(x), x, 2)', ['factorable', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters', 'nth_linear_constant_coeff_variation_of_parameters_Integral']],
  ['(x + Derivative(f(x), x))*(x + Derivative(f(x), x)**2 + Derivative(f(x), x))', ['factorable', 'nth_algebraic', 'lie_group', 'nth_algebraic_Integral']],
  ['(x**2 + 1)*(x - f(x) - 3)*Derivative(f(x), x) - (x**2 + 1)*(x + f(x) + 1)', ['factorable', '1st_power_series', 'lie_group']],
  ['(-f(x) + Derivative(f(x), x))**2', ['factorable', 'separable', '1st_exact', '1st_linear', 'Bernoulli', 'almost_linear', '1st_power_series', 'lie_group', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral']],
];
const FORM = ['Derivative(f(x), x) - (x + f(x) + 1)/(x - f(x) - 3)', 'Derivative(f(x), x) - (f(x) + 1)/(x + 2)'];
const solve = (s: string) => show(dsolve(parse(s), f(x)));
const solve2 = (s: string, hint?: string) => {
  const r = sj.dsolve(sj.parse(s), f(x), hint ? { hint } : {});
  return Array.isArray(r) ? r.map(String) : String(r);
};

// expected values from SymPy 1.14
describe('Bessel and Airy functions', () => {
  it('Airy and Bessel equations in dsolve', () => {
    const f = Fn('f');
    expect(String(dsolve(parse('-x*f(x) + Derivative(f(x), x, x)'), f(x)))).toBe('Eq(f(x), C1*airyai(x) + C2*airybi(x))');
    expect(String(dsolve(parse('x**2*Derivative(f(x), x, x) + x*Derivative(f(x), x) + (x**2 - 4)*f(x)'), f(x)))).toBe(
      'Eq(f(x), C1*besselj(2, x) + C2*bessely(2, x))',
    );
  });
});

describe('classify_ode', () => {
  it.each(CLASSIFY)('%s', (eq, hints) => {
    expect(classifyOde(parse(eq), fx).filter((h) => !UNMATCHED.has(h))).toEqual(hints);
  });
});

describe('dsolve', () => {
  it.each(DSOLVE)('%s', (eq, sol) => {
    expect(show(dsolve(parse(eq), fx))).toBe(sol);
  });
});

describe('classify_ode reports hints SymPy reports', () => {
  it.each(CLASSIFY2)('classify_ode(%s)', (src, expected) => {
    const got = classifyOde(parse(src), fx);
    // SymPy raises for these (in the factorable matcher, before LieGroup, which matches every first-order
    // equation): only lie_group matches here
    if (typeof expected === 'string') expect(got).toEqual(['lie_group']);
    // SymPy reports factorable when solve(eq, f') gives f' - root in another form than eq, which
    // depends on the form of the root (here the root of these two keeps another form)
    else if (FORM.includes(src)) expect(subsequence(got, ['factorable', ...expected])).toBe(true);
    else expect(subsequence(got, expected)).toBe(true);
  });
  it('the equation may be an Eq', () => {
    expect(classifyOde(parse('Eq(Derivative(f(x), x), x)'), fx)).toEqual(classifyOde(parse('Derivative(f(x), x) - x'), fx));
  });
});

// expected values from SymPy 1.14 dsolve
describe('dsolve', () => {
  it('Euler equations with a logarithm on the right-hand side (x = exp(t) with t positive)', () => {
    expect(ds('x**2*Derivative(f(x), x, 2) - 2*x*Derivative(f(x), x) + 2*f(x) - log(x)')).toBe('Eq(f(x), C1*x + C2*x**2 + log(x)/2 + 3/4)');
  });
  it('Bessel equations with a half-integer power', () => {
    expect(ds('x**2*Derivative(f(x), x, 2) + x*Derivative(f(x), x) + (x - 4)*f(x)')).toBe('Eq(f(x), C1*besselj(4, 2*sqrt(x)) + C2*bessely(4, 2*sqrt(x)))');
  });
  it('undetermined coefficients with a resonant right-hand side', () => {
    expect(ds('-x*exp(x) + f(x) - 2*Derivative(f(x), x) + Derivative(f(x), x, 2)')).toBe('Eq(f(x), (C1 + x*(C2 + x**2/6))*exp(x))');
  });
  it('factors in Mul argument order', () => {
    // SymPy lists the two branches of the quadratic factor the other way round (its nth_algebraic
    // sorts the solutions it gets from solve for f(x)); the first factor comes first in both
    const r = dsolve(parse('(x + Derivative(f(x), x))*(x + Derivative(f(x), x)**2 + Derivative(f(x), x))'), fx) as unknown[];
    expect(String(r[0])).toBe('Eq(f(x), C1 - x**2/2)');
    expect(r.slice(1).map(String).sort()).toEqual(['Eq(f(x), C1 - x/2 + (1 - 4*x)**(3/2)/12)', 'Eq(f(x), C1 - x/2 - (1 - 4*x)**(3/2)/12)']);
  });
  it('Euler equations with an irreducible quintic: x**CRootOf (SymPy)', () => {
    const q = (k: number) => `x**CRootOf(_x**5 - 10*_x**4 + 35*_x**3 - 50*_x**2 + 24*_x + 1, ${k})`;
    const hom = [0, 1, 2, 3, 4].map((k) => `C${k + 1}*${q(k)}`).join(' + ');
    expect(ds('x**5*Derivative(f(x), x, 5) + f(x)')).toBe(`Eq(f(x), ${hom})`);
    expect(ds('x**5*Derivative(f(x), x, 5) + f(x) - x')).toBe(`Eq(f(x), ${hom} + x)`);
    // complex roots: x**re(r)*sin(log(x)*im(r)) and x**re(r)*cos(log(x)*im(r)) (SymPy)
    const p = '_x**5 - 10*_x**4 + 35*_x**3 - 50*_x**2 + 24*_x + 100';
    const pair = (k: number, c: number) =>
      `C${c}*x**re(CRootOf(${p}, ${k}))*sin(log(x)*im(CRootOf(${p}, ${k}))) + C${c + 1}*x**re(CRootOf(${p}, ${k}))*cos(log(x)*im(CRootOf(${p}, ${k})))`;
    expect(ds('x**5*Derivative(f(x), x, 5) + 100*f(x) - x')).toBe(`Eq(f(x), C1*x**CRootOf(${p}, 0) + ${pair(1, 2)} + ${pair(3, 4)} + x/100)`);
    // SymPy: NotImplementedError (CRootOf is not supported over ZZ[a]) as well
    expect(() => ds('x**5*Derivative(f(x), x, 5) + a*f(x)')).toThrow(NotImplementedError);
    // a symbolic root keeps exp(a*log(x)) (SymPy)
    expect(ds('x**2*Derivative(f(x), x, 2) + x*Derivative(f(x), x) - a**2*f(x) - x')).toBe('Eq(f(x), C1*exp(-a*log(x)) + C2*exp(a*log(x)) - x/(a**2 - 1))');
  });
  it('irreducible quintic characteristic polynomials: CRootOf (SymPy)', () => {
    expect(ds('Derivative(f(x), x, 5) - Derivative(f(x), x) + f(x)')).toBe(
      'Eq(f(x), C5*exp(x*CRootOf(_x**5 - _x + 1, 0)) + (C1*sin(x*im(CRootOf(_x**5 - _x + 1, 1))) + C2*cos(x*im(CRootOf(_x**5 - _x + 1, 1))))*exp(x*re(CRootOf(_x**5 - _x + 1, 1))) + (C3*sin(x*im(CRootOf(_x**5 - _x + 1, 3))) + C4*cos(x*im(CRootOf(_x**5 - _x + 1, 3))))*exp(x*re(CRootOf(_x**5 - _x + 1, 3))))',
    );
    expect(ds('Derivative(f(x), x, 5) - 3*Derivative(f(x), x) + f(x)')).toBe(
      'Eq(f(x), C3*exp(x*CRootOf(_x**5 - 3*_x + 1, 0)) + C4*exp(x*CRootOf(_x**5 - 3*_x + 1, 1)) + C5*exp(x*CRootOf(_x**5 - 3*_x + 1, 2)) + (C1*sin(x*im(CRootOf(_x**5 - 3*_x + 1, 3))) + C2*cos(x*im(CRootOf(_x**5 - 3*_x + 1, 3))))*exp(x*re(CRootOf(_x**5 - 3*_x + 1, 3))))',
    );
  });
  it('the factors of an equation in f\' are ordered like Basic.compare (One before NegativeOne)', () => {
    expect(ds('Derivative(f(x), x)**2 - 1')).toBe('[Eq(f(x), C1 - x), Eq(f(x), C1 + x)]');
    expect(ds('Derivative(f(x), x)**2 - 4')).toBe('[Eq(f(x), C1 + 2*x), Eq(f(x), C1 - 2*x)]');
    expect(ds('Derivative(f(x), x)**2 - 2*Derivative(f(x), x) - 3')).toBe('[Eq(f(x), C1 - x), Eq(f(x), C1 + 3*x)]');
    expect(ds('(Derivative(f(x), x) - 1/2)*(Derivative(f(x), x) - 1/3)')).toBe('[Eq(f(x), C1 + x/2), Eq(f(x), C1 + x/3)]');
    expect(ds('(Derivative(f(x), x) - 1/2)*(Derivative(f(x), x) - 2)')).toBe('[Eq(f(x), C1 + x/2), Eq(f(x), C1 + 2*x)]');
    expect(ds('(Derivative(f(x), x) + x - 1)*(Derivative(f(x), x) - 1)')).toBe('[Eq(f(x), C1 + x), Eq(f(x), C1 - x**2/2 + x)]');
    expect(ds('(Derivative(f(x), x) + x - 1)*(Derivative(f(x), x) + x**2 - 1)')).toBe('[Eq(f(x), C1 - x**2/2 + x), Eq(f(x), C1 - x**3/3 + x)]');
  });
  it('power series hints (SymPy)', () => {
    const h = (e: string, hint: string) => show(dsolve(parse(e), fx, { hint }));
    expect(ds('Derivative(f(x), x, x) + x*Derivative(f(x), x) + f(x)')).toBe('Eq(f(x), C2*(x**4/8 - x**2/2 + 1) + C1*x*(1 - x**2/3) + O(x**6))');
    expect(ds('(1 + x**2)*Derivative(f(x), x, x) + 2*x*Derivative(f(x), x) - 2*f(x)')).toBe('Eq(f(x), C2*(-x**4/3 + x**2 + 1) + C1*x + O(x**6))');
    expect(h('Derivative(f(x), x, x) + f(x)', '2nd_power_series_ordinary')).toBe('Eq(f(x), C2*(x**4/24 - x**2/2 + 1) + C1*x*(1 - x**2/6) + O(x**6))');
    expect(h('Derivative(f(x), x, x) - x*f(x)', '2nd_power_series_ordinary')).toBe('Eq(f(x), C2*(x**3/6 + 1) + C1*x*(x**3/12 + 1) + O(x**6))');
    // a rational coefficient: the numerator is used
    expect(h('Derivative(f(x), x, x) + f(x)/(x + 1)', '2nd_power_series_ordinary')).toBe('Eq(f(x), C2*(-x**4/24 + x**3/6 - x**2/2 + 1) + C1*x*(x**3/12 - x**2/6 + 1) + O(x**6))');
    const reg = (e: string) => h(e, '2nd_power_series_regular');
    expect(reg('x**2*Derivative(f(x), x, x) + x*Derivative(f(x), x) + (x**2 - 1)*f(x)')).toBe('Eq(f(x), C1*x*(x**4/192 - x**2/8 + 1) + O(x**6))');
    expect(reg('2*x**2*Derivative(f(x), x, x) - x*Derivative(f(x), x) + (1 + x)*f(x)')).toBe('Eq(f(x), C2*x*(x**4/22680 - x**3/630 + x**2/30 - x/3 + 1) + C1*sqrt(x)*(x**4/2520 - x**3/90 + x**2/6 - x + 1) + O(x**6))');
    expect(reg('x*Derivative(f(x), x, x) + Derivative(f(x), x) + x*f(x)')).toBe('Eq(f(x), C1*(x**4/64 - x**2/4 + 1) + O(x**6))');
    expect(reg('4*x**2*Derivative(f(x), x, x) + (x**2 + 1)*f(x)')).toBe('Eq(f(x), C1*sqrt(x)*(x**4/1024 - x**2/16 + 1) + O(x**6))');
    expect(reg('x**2*Derivative(f(x), x, x) - 6*f(x)')).toBe('Eq(f(x), C2*x**3 + C1/x**2 + O(x**6))');
    // SymPy raises TypeError (Expected Expr or iterable but got None) for these two
    expect(reg('x**2*Derivative(f(x), x, x) - 42*f(x)')).toBe('Eq(f(x), O(1))');
    expect(() => reg('x**2*Derivative(f(x), x, x) + x*Derivative(f(x), x) + (x**2 + 1)*f(x)')).toThrow(NotImplementedError);
    // an irregular singular point: neither hint (SymPy: ('2nd_linear_bessel',))
    expect(classifyOde(parse('x**3*Derivative(f(x), x, x) + f(x)'), fx).filter((c) => c.includes('power_series'))).toEqual([]);
    // 1st_power_series: f(0) = C1 (SymPy)
    const ps = (e: string) => h(e, '1st_power_series');
    expect(ps('Derivative(f(x), x) - x*f(x)**3 + sin(x)')).toBe('Eq(f(x), x**2*(C1**3 - 1)/2 + x**4*(9*C1**2*(C1**3 - 1) + 1)/24 + C1 + O(x**6))');
    expect(ps('Derivative(f(x), x) - f(x)')).toBe('Eq(f(x), C1 + C1*x + C1*x**2/2 + C1*x**3/6 + C1*x**4/24 + C1*x**5/120 + O(x**6))');
    expect(ps('Derivative(f(x), x)')).toBe('Eq(f(x), C1)');
    // SymPy: Eq(f(x), oo) when a higher derivative is not finite at 0; no match when h or h' is not
    expect(ps('Derivative(f(x), x) - x**(5/2)')).toBe('Eq(f(x), oo)');
    expect(() => ps('Derivative(f(x), x) - 1/x')).toThrow(NotImplementedError);
    expect(() => ps('Derivative(f(x), x) - x*log(x)')).toThrow(NotImplementedError);
  });
  it('separable and 1st_exact keep an integral in f(x) left unevaluated (SymPy)', () => {
    expect(ds('Derivative(f(x), x) - 1/gamma(f(x))', 'separable')).toBe('Eq(Integral(gamma(_y), (_y, f(x))), C1 + x)');
    expect(ds('Derivative(f(x), x) - 1/gamma(f(x))')).toBe('Eq(Integral(gamma(_y), (_y, f(x))), C1 + x)');
    expect(ds('Derivative(f(x), x)*gamma(f(x)) + 2*x')).toBe('Eq(Integral(gamma(_y), (_y, f(x))), C1 - x**2)');
    // SymPy: Eq(x**2 + Piecewise((gamma(f(x)), (Abs(f(x)) < 1) & (1/Abs(f(x)) < 1)), (f(x)*gamma(f(x)), (Abs(f(x)) < 1) |
    // (1/Abs(f(x)) < 1)), (f(x)*meijerg(...)*gamma(f(x)) + ..., True)), C1), which is wrong: its x-derivative on the
    // f(x)*gamma(f(x)) branch is 2*x + (gamma(f) + f*polygamma(0, f)*gamma(f))*f' and not the equation
    expect(ds('Derivative(f(x), x)*gamma(f(x)) + 2*x', '1st_exact')).toBe('Eq(x**2 + Integral(gamma(_y), (_y, f(x))), C1)');
  });
  it('nth_linear_euler_eq_nonhomogeneous_variation_of_parameters (SymPy)', () => {
    const h = (e: string) => show(dsolve(parse(e), fx, { hint: 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters' }));
    expect(h('x**2*Derivative(f(x), x, x) + x*Derivative(f(x), x) - f(x) - x**3')).toBe('Eq(f(x), C1/x + C2*x + x**3/8)');
    // first order (an odd order); SymPy 1.14
    expect(h('x*Derivative(f(x), x) + f(x) - x**2')).toBe('Eq(f(x), (C1 + x**3/3)/x)');
    expect(ds('Derivative(f(x), x) + f(x) - x', 'nth_linear_constant_coeff_variation_of_parameters')).toBe('Eq(f(x), C1*exp(-x) + x - 1)');
    expect(ds('x**2*Derivative(f(x), x, x) - 2*x*Derivative(f(x), x) + 2*f(x) - x**3*exp(x)')).toBe('Eq(f(x), x*(C1 + C2*x + exp(x)))');
  });
  it('almost_linear (SymPy)', () => {
    const h = (e: string) => show(dsolve(parse(e), fx, { hint: 'almost_linear' }));
    expect(h('x*exp(f(x))*Derivative(f(x), x) + exp(f(x)) - x')).toBe('Eq(f(x), log(C1/x + x/2))');
    expect(h('Derivative(f(x), x)*cos(f(x)) + sin(f(x)) - x')).toBe('[Eq(f(x), pi - asin(C1*exp(-x) + x - 1)), Eq(f(x), asin(C1*exp(-x) + x - 1))]');
    expect(h('2*f(x)*Derivative(f(x), x) + f(x)**2/x - x')).toBe('[Eq(f(x), -sqrt(3)*sqrt(C1/x + x**2)/3), Eq(f(x), sqrt(3)*sqrt(C1/x + x**2)/3)]');
    // l(f)' / a is not free of f: SymPy's ValueError for a hint that does not match
    expect(() => h('x*Derivative(f(x), x) + f(x)**2 - x')).toThrow(RangeError);
  });
  it('unsupported equations', () => {
    // SymPy: Integral(1/sin(y)) = log(cos(y) - 1)/2 - log(cos(y) + 1)/2, inverted for f(x)
    expect(ds('Derivative(f(x), x) + sin(f(x))')).toBe('[Eq(f(x), -acos((-C1 - exp(2*x))/(C1 - exp(2*x))) + 2*pi), Eq(f(x), acos((-C1 - exp(2*x))/(C1 - exp(2*x))))]');
    // lie_group (SymPy): Eq(f(x), -x - LambertW(C1*exp(-x - 1)) - 1)
    expect(ds('Derivative(f(x), x) - 1/(x + f(x))')).toBe('Eq(f(x), -x - LambertW(C1*exp(-x - 1)) - 1)');
    // factorable: the separable equation f' = -LambertW(f)
    expect(ds('Derivative(f(x), x)*exp(Derivative(f(x), x)) + f(x)')).toBe('Eq(Integral(1/LambertW(-_y), (_y, f(x))), C1 + x)');
    // lie_group gives the same implicit solution with _r = -_y (a coordinate pair it cannot invert is skipped)
    expect(sj.sstr(dsolve(parse('Derivative(f(x), x)*exp(Derivative(f(x), x)) + f(x)'), undefined, { hint: 'lie_group' }) as sj.Expr)).toBe('Eq(C1 + x - Integral(-1/LambertW(_r), (_r, -f(x))), 0)');
    // SymPy: NotImplementedError as well
    expect(() => ds('Derivative(f(x), x, 2)*Derivative(f(x), x) + f(x)')).toThrow(NotImplementedError);
  });
});

// expected values from SymPy 1.14 dsolve
describe('dsolve hints (SymPy solver_map order and odesimp)', () => {
  it('first order', () => {
    expect(solve('-x*f(x) + Derivative(f(x), x)')).toBe('Eq(f(x), C1*exp(x**2/2))');
    expect(solve('-f(x)**2 + Derivative(f(x), x)')).toBe('Eq(f(x), -1/(C1 + x))');
    expect(solve('-exp(x + f(x)) + Derivative(f(x), x)')).toBe('Eq(f(x), log(-1/(C1 + exp(x))))');
    expect(solve('-2*f(x) - exp(x) + Derivative(f(x), x)')).toBe('Eq(f(x), (C1*exp(x) - 1)*exp(x))');
    expect(solve('f(x)*cos(x) - sin(2*x)/2 + Derivative(f(x), x)')).toBe('Eq(f(x), C1*exp(-sin(x)) + sin(x) - 1)');
    expect(solve('-f(x)**2 + Derivative(f(x), x) + f(x)/x')).toBe('Eq(f(x), 1/(x*(C1 - log(x))))');
    expect(solve('f(x)**2 + Derivative(f(x), x) + 2/x**2')).toBe('Eq(f(x), (-sqrt(7)*tan(C1 + sqrt(7)*log(x)/2) + 1)/(2*x))');
  });
  it('factorable and higher order', () => {
    expect(solve('(-f(x) + Derivative(f(x), x))*(Derivative(f(x), x) - 1)')).toBe('[Eq(f(x), C1 + x), Eq(f(x), C1*exp(x))]');
    expect(solve('2*f(x) - 3*Derivative(f(x), x) + Derivative(f(x), x, x)')).toBe('Eq(f(x), (C1 + C2*exp(x))*exp(x))');
    expect(solve('-x*exp(x) + f(x) - 2*Derivative(f(x), x) + Derivative(f(x), x, x)')).toBe('Eq(f(x), (C1 + x*(C2 + x**2/6))*exp(x))');
    expect(solve('f(x) + Derivative(f(x), x, x) - 1/cos(x)')).toBe('Eq(f(x), (C1 + x)*sin(x) + (C2 + log(cos(x)))*cos(x))');
    expect(solve('x**2*Derivative(f(x), x, x) - x*Derivative(f(x), x) + f(x)')).toBe('Eq(f(x), x*(C1 + C2*log(x)))');
    expect(solve('Derivative(f(x), x)**2 + Derivative(f(x), x, x)')).toBe('Eq(f(x), C1 + log(C2 + x))');
    expect(solve('-Derivative(f(x), x, x) + Derivative(f(x), x, x, x)')).toBe('Eq(f(x), C1 + C2*x + C3*exp(x))');
  });
});

describe('homogeneous and linear coefficients', () => {
  it('1st_homogeneous_coeff_best', () => {
    expect(solve2('Derivative(f(x), x) - (x + f(x))/(x - f(x))')).toBe('Eq(log(x), C1 - log(sqrt(1 + f(x)**2/x**2)) + atan(f(x)/x))');
    expect(solve2('Derivative(f(x),x) - (2*x + f(x))/(x - 2*f(x))')).toBe('Eq(log(x), C1 - log(sqrt(1 + f(x)**2/x**2)) + atan(f(x)/x)/2)');
    expect(solve2('Derivative(f(x), x) - (x + f(x))/(x - f(x))', '1st_homogeneous_coeff_best')).toBe('Eq(log(x), C1 - log(sqrt(1 + f(x)**2/x**2)) + atan(f(x)/x))');
  });
  it('linear_coefficients: shifted to the intersection of the two lines', () => {
    expect(solve2('Derivative(f(x), x) - (x + f(x) - 1)/(x - f(x) + 3)')).toBe('Eq(log(x + 1), C1 - log(sqrt(1 + (f(x) - 2)**2/(x + 1)**2)) + atan((f(x) - 2)/(x + 1)))');
    expect(solve2('Derivative(f(x), x) - (x + f(x) - 1)/(x - f(x) + 3)', 'linear_coefficients')).toBe('Eq(log(x + 1), C1 - log(sqrt(1 + (f(x) - 2)**2/(x + 1)**2)) + atan((f(x) - 2)/(x + 1)))');
  });
  it('does not apply to non-homogeneous or parallel lines', () => {
    expect(() => sj.dsolve(sj.parse('Derivative(f(x), x) - (x + f(x) - 1)/(x + f(x) + 3)'), f(x), { hint: 'linear_coefficients' })).toThrow();
    expect(() => sj.dsolve(sj.parse('Derivative(f(x), x) - (x**2 + f(x))/(x - f(x))'), f(x), { hint: '1st_homogeneous_coeff_best' })).toThrow();
  });
});

describe('classify_ode', () => {
  it('reports the matching hints in SymPy order', async () => {
    const { classifyOde, Eq } = await import('../../src');
    const x = symbols('x')[0];
    const f = SymFunction('f');
    expect(classifyOde(Eq(diff(f(x), x), 0), f(x) as never)).toEqual([
      'nth_algebraic', 'separable', '1st_exact', '1st_linear', 'Bernoulli', '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep',
      '1st_homogeneous_coeff_subs_dep_div_indep', '1st_power_series', 'lie_group', 'nth_linear_constant_coeff_homogeneous', 'nth_linear_euler_eq_homogeneous',
      'nth_algebraic_Integral', 'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral',
      '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral',
    ]);
    expect(classifyOde(parse('Derivative(f(x), x, x) + 3*Derivative(f(x), x) + 2*f(x) - 4'), f(x) as never)).toEqual([
      'factorable', 'nth_linear_constant_coeff_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters',
      'nth_linear_constant_coeff_variation_of_parameters_Integral',
    ]);
  });
});

it('rejects extraneous constant roots introduced by a homogeneous coordinate shift', () => {
  const x = new sj.Sym('x'), f = sj.SymFunction('f');
  const equation = sj.parseExpr('(x + f(x) + 1)*Derivative(f(x),x) + f(x) - 6*x + 1');
  const result = sj.dsolve(equation,f(x),{hint:'linear_coefficients'});
  expect(Array.isArray(result) ? result.map(String) : String(result)).toEqual([
    'Eq(f(x), -x - sqrt(C1 + 7*x**2) - 1)',
    'Eq(f(x), -x + sqrt(C1 + 7*x**2) - 1)',
  ]);
});

it('integrates autonomous acceleration by conservation of energy', () => {
  const hint = '2nd_nonlinear_autonomous_conserved';
  expect(show(dsolve(parse('Derivative(f(x), x, x) - g(f(x))'), fx, { hint }))).toBe('[Eq(Integral(1/sqrt(C1 + 2*Integral(g(_u), _u)), (_u, f(x))), C2 + x), Eq(Integral(1/sqrt(C1 + 2*Integral(g(_u), _u)), (_u, f(x))), C2 - x)]');
  expect(show(dsolve(parse('Derivative(f(x), x, x) - exp(f(x)) + log(f(x))'), fx, { hint }))).toBe('[Eq(Integral(1/sqrt(-2*_u*log(_u) + 2*_u + C1 + 2*exp(_u)), (_u, f(x))), C2 + x), Eq(Integral(1/sqrt(-2*_u*log(_u) + 2*_u + C1 + 2*exp(_u)), (_u, f(x))), C2 - x)]');
  expect(classifyOde(parse('Derivative(f(x), x, x) - g(f(x))'), fx)).toContain(hint);
  for (const eq of ['Derivative(f(x),x)-f(x)', 'Derivative(f(x),x,x)**2-f(x)', 'sin(Derivative(f(x),x,x))-f(x)', 'Derivative(f(x),x,x)-x*f(x)']) {
    expect(() => dsolve(parse(eq), fx, { hint })).toThrow();
  }
  expect(show(dsolve(parse('Derivative(f(x),x,x)'), fx, { hint }))).toContain('sqrt(C1)');
});

it('compares solution families when selecting the simplest hint', () => {
  const solutions = dsolve(parse('Derivative(f(x),x)**2-1'),fx,{hint:'best'});
  expect(Array.isArray(solutions)).toBe(true);
  expect(classifyOde(parse('Derivative(f(x),x)**2'),fx)).toContain('factorable');
});

it('classifies repeated factors and rejects a cancelled leading derivative', () => {
  expect(classifyOde(parse('x*(Derivative(f(x),x) + f(x))**2'),fx)).toContain('factorable');
  const d1 = diff(fx,x), d2 = diff(fx,x,2);
  const equation = new sj.Add([new sj.Mul([sj.S.Zero,d2]),d1]);
  expect(() => dsolve(equation,fx,{hint:'Liouville'})).toThrow(RangeError);
});

it('ranks an implicit energy quadrature when it is the simplest available solution', () => {
  const solution = dsolve(parse('Derivative(f(x),x,2)-exp(f(x)**2)'),fx,{hint:'best'});
  expect(String(solution)).toContain('Integral');
});

it('returns all classified methods, their quadratures and the simplest solution', () => {
  const hints = dsolve(diff(fx,x),fx,{hint:'all'});
  expect(hints.get('order')).toBe(1);
  expect(hints.get('default')).toBe('nth_algebraic');
  expect(hints.get('best_hint')).toBe('nth_algebraic');
  expect(String(hints.get('best'))).toBe('Eq(f(x), C1)');
  expect(String(hints.get('separable_Integral'))).toContain('Integral(1, (_y, f(x)))');
  expect(String(hints.get('1st_exact_Integral'))).toContain('Subs(Integral(0, x) + Integral(1, _y)');
  const multiple = dsolve(parse('Derivative(f(x),x)**2-1'),fx,{hint:'all'});
  expect(multiple.get('nth_algebraic')).toHaveLength(2);
  expect(() => dsolve(parse('Derivative(f(x),x)-exp(x)'),fx,{hint:'1st_homogeneous_coeff_subs_dep_div_indep'})).toThrow(RangeError);
  expect(() => dsolve(parse('x*Derivative(f(x),x)-f(x)'),fx,{hint:'1st_homogeneous_coeff_subs_dep_div_indep'})).toThrow(RangeError);
  expect(() => dsolve(parse('Derivative(f(x),x,3)**3+f(x)**4+sin(x)'),fx,{hint:'all'})).toThrow(NotImplementedError);
  const nonlinear = dsolve(parse('Derivative(f(x),x)-f(x)**2*x+f(x)'),fx,{hint:'all'});
  expect(String(nonlinear.get('Bernoulli_Integral'))).toContain('Integral');
});

it('retains the quadrature for the independent-over-dependent substitution', () => {
  const equation = parse('x*Derivative(f(x),x)+2*f(x)');
  const solution = dsolve(equation,fx,{hint:'1st_homogeneous_coeff_subs_indep_div_dep_Integral'});
  expect(String(solution)).toContain('Eq(log(f(x)), C1 + Integral(');
  expect(() => dsolve(equation,fx,{hint:'unknown_Integral'})).toThrow(RangeError);
});

it('rejects a Liouville integral hint for a first-order equation', () => {
  expect(() => dsolve(diff(fx, x), fx, { hint: 'Liouville_Integral' })).toThrow(RangeError);
});

it('solves with every hint, or with the integral form of each hint (all_Integral)', () => {
  const x = new sj.Sym('x', { real: true });
  const eq = parse('x*Derivative(f(x), x) + f(x)', { symbols: [x] });
  const all = dsolve(eq, undefined, { hint: 'all' });
  expect(all.has('separable')).toBe(true);
  expect(all.has('lie_group')).toBe(true);
  const integral = dsolve(eq, undefined, { hint: 'all_Integral' });
  expect([...integral.keys()].sort()).toEqual(['1st_exact_Integral', '1st_homogeneous_coeff_subs_dep_div_indep_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral', '1st_linear_Integral', 'Bernoulli_Integral', 'almost_linear_Integral', 'best', 'best_hint', 'default', 'factorable', 'nth_linear_euler_eq_homogeneous', 'order', 'separable_Integral']);
  expect(integral.get('best_hint')).toBe('factorable');
  expect(sj.sstr(integral.get('factorable') as sj.Expr)).toBe('Eq(f(x), C1/x)');
});

describe('factorable equations', () => {
  const solve = (e: string) => show(dsolve(parse(e), fx));
  it('keeps the algebraic factors that no family contains', { timeout: 120_000 }, () => {
    expect(solve('(f(x) - 1)*(Derivative(f(x), x) - f(x))')).toBe('[Eq(f(x), C1*exp(x)), Eq(f(x), 1)]');
    expect(solve('f(x)*(Derivative(f(x), x) - f(x))')).toBe('Eq(f(x), C1*exp(x))');
    expect(solve('(f(x) - 2)*(Derivative(f(x), x)*(f(x) + exp(f(x))) - 1)')).toBe('[Eq(-x + f(x)**2/2 + exp(f(x)), C1), Eq(f(x), 2)]');
    // SymPy raises ValueError for the factor that has no algebraic solution
    expect(solve('(f(x) + sin(f(x)) + x)*(Derivative(f(x), x) - 1)')).toBe('Eq(f(x), C1 + x)');
    expect(solve('f(x)*(Derivative(f(x), x) - sqrt(f(x)))')).toBe('[Eq(f(x), C1**2/4 + C1*x/2 + x**2/4), Eq(f(x), 0)]');
  });
  it('gives a family once when both roots for the derivative lead to it', { timeout: 120_000 }, () => {
    expect(solve('f(x) - x*Derivative(f(x), x) - Derivative(f(x), x)**2')).toBe('Eq(f(x), C1*(C1 + 2*x)/4)');
    expect(solve('(f(x) + x**2/4)*(f(x) - x*Derivative(f(x), x) - Derivative(f(x), x)**2)')).toBe('[Eq(f(x), C1*(C1 + 2*x)/4), Eq(f(x), -x**2/4)]');
  });
  it('a Gauss equation with a nonpositive integer c gives the solution z**(1 - c)*F(a - c + 1, b - c + 1; 2 - c; z)', { timeout: 120_000 }, () => {
    // x**2/(1 - x)**3 (SymPy gives C2*x**2 + C1 + O(x**6), which is not a solution)
    expect(solve('x*(1 - x)*Derivative(f(x), x, 2) + (-1 - 3*x)*Derivative(f(x), x) - f(x)')).toBe('Eq(f(x), C1*x**2*(10*x**3 + 6*x**2 + 3*x + 1) + O(x**6))');
  });
});

describe('the 2nd_hypergeometric hint', () => {
  it.each([
    ['x*(1 - x)*Derivative(f(x), x, 2) + (-1 - 3*x)*Derivative(f(x), x) - f(x)', 'Eq(f(x), (C1 + C2*x**2/(2*x**2*log(x) - 3*x**2 + 4*x - 1))*(-9*x/2 + 3/2 + 3*(-2*x - (1 - x)**2 + 1)*log(x)/(1 - x))/(1 - x)**2)'],
    ['x*(1 - x)*Derivative(f(x), x, 2) + (1 - 2*x)*Derivative(f(x), x)', 'Eq(f(x), C1 + C2*(log(x) - log(x - 1)))'],
    // c = -1 at z = 1 - x
    ['x*(1 - x)*Derivative(f(x), x, 2) + (4 - 3*x)*Derivative(f(x), x) - f(x)', 'Eq(f(x), (C1 + C2*(-(3 - 4*x)/(2*(x**2 - 2*x + 1)) - log(x - 1)))*(x - 1)**2/x**3)'],
  ])('solves %s', { timeout: 120_000 }, (e, want) => {
    const solution = dsolve(parse(e), f(x), { hint: '2nd_hypergeometric' });
    assert(!Array.isArray(solution));
    expect(String(solution)).toBe(want);
    expect(sj.checkodesol(parse(e), solution)[0]).toBe(true);
  });
});
