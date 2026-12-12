// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file The marker of the classes whose instances are indexable sequences
 * (SymPy: they define `__getitem__`), for modules that cannot import those
 * classes.
 */

/** The static key of a class whose instances are indexable sequences (Matrix). */
export const INDEXABLE: unique symbol = Symbol('indexable');

/**
 * Whether the class of a value carries {@link INDEXABLE}.
 * @param v - The value to test.
 * @returns Whether the value is an instance of an indexable class.
 */
export const isIndexableInstance = (v: unknown): boolean => typeof v === 'object' && v !== null && INDEXABLE in v.constructor;
