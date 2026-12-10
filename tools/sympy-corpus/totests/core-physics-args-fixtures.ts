// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import type { Tree } from '../harness';

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly quantum?: readonly string[];
  readonly body: string;
}

const curves: ReadonlySet<string> = new Set([
  'TendonForceLengthDeGroote2016',
  'TendonForceLengthInverseDeGroote2016',
  'FiberForceLengthPassiveDeGroote2016',
  'FiberForceLengthPassiveInverseDeGroote2016',
  'FiberForceLengthActiveDeGroote2016',
  'FiberForceVelocityDeGroote2016',
  'FiberForceVelocityInverseDeGroote2016',
]);

const reconstruction = (name: string): string => `
      const value = new ${name}(...args);
      expect(value.args).toHaveLength(args.length);
      expect(value.args.every((arg, i) => arg instanceof Expr && arg.equals(args[i]))).toBe(true);
      const rebuilt = value.func(...value.args);
      expect(rebuilt).toBeInstanceOf(${name});
      expect(rebuilt.equals(value)).toBe(true);
    `;

export function corePhysicsArgsFixture(c: { module: string; test?: string; fn: string; args?: readonly Tree[] }): Fixture | undefined {
  if (c.module !== 'sympy.core.tests.test_args' || c.fn !== '_test_args' || c.args?.length !== 1) return undefined;
  const [call] = c.args;
  const name = call?.['name'];
  if (call?.t !== 'Fn' || typeof name !== 'string' || !Array.isArray(call['args'])) return undefined;
  const args = call['args'] as Tree[];
  if (curves.has(name) && c.test === `test_sympy__physics__biomechanics__curve__${name}`) {
    if (!args.every(arg => arg.t === 'Symbol' && typeof arg['name'] === 'string' &&
      Object.keys(arg['assume'] ?? {}).length === 0)) return undefined;
    return {
      api: ['Expr', 'symbols', name],
      body: `
      const args = symbols('${args.map(arg => arg['name']).join(' ')}');${reconstruction(name)}`,
    };
  }
  if (name === 'Wavefunction' && c.test === 'test_sympy__physics__quantum__state__Wavefunction') {
    return {
      api: ['Expr', 'Gt', 'Lt', 'Or', 'pi', 'piecewise', 'sin', 'sqrt', 'symbol'],
      quantum: [name],
      body: `
      const x = symbol('x');
      const g = piecewise([0, Or(Gt(x, 1), Lt(x, 0))], [sqrt(2).mul(sin(pi.mul(x))), true]);
      const args = [g, x] as const;${reconstruction(name)}`,
    };
  }
  if (name === 'Wigner3j' && c.test === 'test_sympy__physics__wigner__Wigner3j') {
    if (args.length !== 6 || !args.every(arg => arg.t === 'Rational' && arg['p'] === '0' && arg['q'] === '1')) return undefined;
    return {
      api: ['Expr'],
      quantum: [name],
      body: `
      const args = [0, 0, 0, 0, 0, 0] as const;${reconstruction(name)}`,
    };
  }
  return undefined;
}
