// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import { DeferredVector } from '../../src/core/classes';

it('preserves the name of a deferred vector in its constructor representation', () => {
  const vector = new DeferredVector('position');
  expect(vector.repr()).toBe("DeferredVector('position')");
  expect(vector.toString()).toBe('position');
});
