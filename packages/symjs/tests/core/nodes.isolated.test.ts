// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { expect, it } from 'vitest';
import { Float } from '../../src/core/nodes';

it('requires numeric initialization to construct a Float from text', () => {
  expect(() => new Float('1.25')).toThrow('Float of a non-number requires the numeric module');
});
