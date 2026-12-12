// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file The public sympify: numbers to expressions, plus SymPy's hooks for
 * other objects (the _sympy_ method and the converter registry) and
 * containers converted element by element.
 */

import type { ExprLike } from './nodes';
import type { SetExpr } from '../sets/sets';
import { Expr } from './nodes';
import { sympify as toExpr } from './ops';
import { SympifyError } from './errors';
import { isUndefinedFunction, type UndefinedFunction } from './undef';

/**
 * Key of the conversion method (SymPy _sympy_): an object with a method
 * under this key is converted by calling it.
 *
 * @example
 * ```ts
 * import { Matrix, sympify, sympifyMethod } from '@symjs/symjs';
 *
 * class Pair {
 *   [sympifyMethod]() { return Matrix.of([[1], [2]]); }
 * }
 * sympify(new Pair()); // => Matrix([
 * //   [1],
 * //   [2]])
 * ```
 *
 * @experimental May change in a minor release.
 */
export const sympifyMethod: unique symbol = Symbol.for('symjs.sympify');

/** An object converted by its own method (SymPy _sympy_). *
 * @experimental May change in a minor release.
 */
export interface Sympifiable {
  /**
   * Provides a symbolic representation for conversion by `sympify`.
   * @returns A value that can be converted to an expression.
   */
  [sympifyMethod](): unknown;
}

/**
 * The expression form of an object that is not an expression, set by the modules that define such
 * objects (a `Matrix` is an `ImmutableMatrix`, SymPy sympify). Used where an expression is required.
 * @internal
 */
export const exprHooks: {
  fromObject?: (x: Sympifiable) => Expr | undefined;
  fromText?: (text: string) => unknown;
  fromSet?: (items: readonly Expr[]) => SetExpr;
  readonly textNames: Map<string, unknown>;
} = { textNames: new Map() };

/**
 * Conversions for classes that cannot define the method themselves (SymPy
 * sympy.core.sympify.converter), looked up along the prototype chain.
 *
 * @experimental May change in a minor release.
 * @remarks A registered callback takes an instance of its class and returns
 * the converted value.
 * @see SymPy `sympy.core.sympify.converter`
 */
export const converter = new Map<Function, (x: never) => unknown>();

/** Options of {@link sympify}. */
export interface SympifyOptions {
  /** Parse text using the standard expression namespace, including named constructors. */
  parseText?: boolean;
  /** Convert a native set to a symbolic finite set. */
  setAsFiniteSet?: boolean;
  /**
   * Only values with an explicit conversion are accepted: `null` and the containers converted
   * element by element raise SympifyError (SymPy `strict=True`).
   */
  strict?: boolean;
}

/**
 * Converts a value to an expression: numbers (integers exactly, other numbers
 * as `Float`), bigints and Booleans; objects that define `[sympifyMethod]` or
 * are registered in `converter`; arrays, `Set`s and `Map`s element by element.
 * Undefined symbolic function classes are preserved in non-strict mode.
 * Use `parseText: true`, `parse` or the `ex` template for strings. `null` (SymPy's `None`) is returned as it is.
 *
 * @param x - The value.
 * @param options - See {@link SympifyOptions}.
 * @returns The expression, the container of expressions, or `null` for `null`.
 * @throws SympifyError when the value cannot be converted.
 * @see SymPy `sympy.core.sympify.sympify`
 * @example
 * ```ts
 * import { isInteger, sympify } from '@symjs/symjs';
 *
 * isInteger(sympify(2)); // => True
 * sympify(2.5); // => 2.50000000000000
 * sympify([1, 2n]); // => [1, 2]
 * sympify(null); // => null
 * ```
 */
export function sympify(x: Sympifiable, options?: SympifyOptions): unknown;
export function sympify(x: UndefinedFunction, options?: SympifyOptions): UndefinedFunction;
export function sympify<K, V>(x: ReadonlyMap<K, V>, options?: SympifyOptions): Map<unknown, unknown>;
export function sympify<T>(x: ReadonlySet<T>, options: SympifyOptions & { setAsFiniteSet: true }): SetExpr;
export function sympify<T>(x: ReadonlySet<T>, options?: SympifyOptions & { setAsFiniteSet?: false }): Set<unknown>;
export function sympify<T>(x: ReadonlySet<T>, options: SympifyOptions): Set<unknown> | SetExpr;
export function sympify(x: readonly unknown[], options?: SympifyOptions): unknown[];
export function sympify(x: ExprLike, options?: SympifyOptions): Expr;
export function sympify(x: string, options: SympifyOptions & { parseText: true }): unknown;
/**
 * Converts an instance of a class registered in `converter`; `null` is returned as it is.
 *
 * @param x - The object, or `null`.
 * @param options - See {@link SympifyOptions}.
 * @returns What the registered conversion returns, or `null`.
 * @throws SympifyError when no conversion is registered for the object's class, or for `null` and containers when `strict` is set.
 */
export function sympify(x: object | null, options?: SympifyOptions): unknown;
export function sympify(x: unknown, options: SympifyOptions = {}): unknown {
  const strict = options.strict === true;
  if (!strict && options.setAsFiniteSet && x instanceof Set) {
    const items = [...x].map((item) => sympifyAny(item));
    if (!exprHooks.fromSet || !items.every((item): item is Expr => item instanceof Expr)) throw new SympifyError('Cannot convert to a symbolic finite set', x);
    return exprHooks.fromSet(items);
  }
  if (!strict && options.parseText === true && typeof x === 'string') {
    const name = x.trim();
    if (exprHooks.textNames.has(name)) return exprHooks.textNames.get(name);
    if (exprHooks.fromText !== undefined) return exprHooks.fromText(x);
  }
  if (x === null) {
    if (strict) throw new SympifyError('Cannot convert null to an expression', x);
    return null;
  }
  return sympifyAny(x, strict);
}

function sympifyAny(x: unknown, strict = false): unknown {
  if (!strict && isUndefinedFunction(x)) return x;
  if (x instanceof Expr || typeof x === 'number' || typeof x === 'bigint') return toExpr(x);
  if (x !== null && typeof x === 'object') {
    const own = (x as Partial<Sympifiable>)[sympifyMethod];
    if (typeof own === 'function') return own.call(x);
    for (let p = Object.getPrototypeOf(x); p; p = Object.getPrototypeOf(p)) {
      const conv = converter.get(p.constructor);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- converter entries are keyed by class, and x is an instance of that class (found on its prototype chain)
      if (conv) return conv(x as never);
    }
    const item = (v: unknown): unknown => (v instanceof Expr || typeof v === 'number' || typeof v === 'bigint' || (v !== null && typeof v === 'object') ? sympifyAny(v) : v);
    if (!strict) {
      if (Array.isArray(x)) return x.map(item);
      if (x instanceof Map) return new Map([...x].map(([k, v]) => [item(k), item(v)]));
      if (x instanceof Set) return new Set([...x].map(item));
    }
  }
  throw new SympifyError(`Cannot convert ${String(x)} to an expression`, x);
}
