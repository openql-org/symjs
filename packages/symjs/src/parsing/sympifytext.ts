// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Registers the parser as the text conversion of `sympify(text, { parseText: true })`.
 * The root entry and the parsing entry load this module; the core entry alone does not read
 * text, so a bundle that uses only core leaves the parser out.
 */

import { exprHooks } from '../core/sympify';
import { parseValue } from './parser';

exprHooks.fromText = parseValue;
