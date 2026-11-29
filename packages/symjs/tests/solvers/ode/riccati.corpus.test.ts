// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import { passingModuleCases, runTestCase } from '../../../../../tools/sympy-corpus/unittest-harness';

for (const [i, c] of passingModuleCases('solvers', 'sympy.solvers.ode.tests.test_riccati').entries()) {
  it(`${c.test}:${c.line} (${i})`, () => {
    expect(['pass', 'equivalent']).toContain(runTestCase(c).status);
  });
}
