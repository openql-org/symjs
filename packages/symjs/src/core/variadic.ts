// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file SymPy's `*args` followed by keyword options in JavaScript: the items are given as one array
 * or as separate arguments, and an options object may follow them
 * (`groebner(F, [x, y], opts)`, `groebner(F, x, y)`, `groebner(F, x, y, opts)`).
 */

import { Expr, Sym } from './nodes';

/** The arguments after the fixed ones: an array of items and options, or the items themselves followed by options. */
export type Variadic<T, O> = [items?: readonly T[] | undefined, options?: O] | T[] | [...items: T[], options: O];

const isList = <T>(v: unknown): v is readonly T[] => Array.isArray(v);

/**
 * The items and the options of variadic arguments.
 *
 * @param args - The arguments after the fixed ones.
 * @param isItem - Tests whether an argument is an item.
 * @returns The items, and the options when given.
 * @throws TypeError when an argument is neither an item nor the final options.
 */
export function splitVariadic<T, O extends object>(args: Variadic<T, O>, isItem: (v: T | readonly T[] | O) => v is T): [T[], O | undefined] {
  const items: T[] = [];
  let options: O | undefined;
  const list: readonly (T | readonly T[] | O | undefined)[] = args;
  list.forEach((v, i) => {
    if (v === undefined) return;
    if (isItem(v)) items.push(v);
    else if (isList<T>(v)) items.push(...v);
    else if (i === list.length - 1) options = v;
    else throw new TypeError('options must come after the items');
  });
  return [items, options];
}

/** An expression item of variadic arguments. */
export const isExpr = (v: unknown): v is Expr => v instanceof Expr;

/** A symbol item of variadic arguments. */
export const isSym = (v: unknown): v is Sym => v instanceof Sym;
