// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { getOrThrow } from '../core/guard';
import { Expr } from '../core/nodes';
import { Poly } from './sympoly';

/** A dictionary keyed by univariate pure polynomials, independent of the generator's name. */
export class PureKeyDict<V> {
  private readonly entries = new Map<string, V>();

  private key(value: unknown): string | undefined {
    const polynomial = value instanceof Poly ? value
      : value instanceof Expr && value.freeSymbols().size === 1 ? Poly.from(value, undefined, { pure: true, expand: false })
      : undefined;
    if (!polynomial?.pure || !polynomial.isUnivariate) return undefined;
    return JSON.stringify([polynomial.domain, polynomial.termList.map(({ monom, coeff }) => [monom, coeff.key])]);
  }

  /**
   * Tests whether a polynomial key is present.
   *
   * @param value - The polynomial key.
   * @returns Whether the key is present.
   */
  has(value: unknown): boolean {
    const key = this.key(value);
    return key !== undefined && this.entries.has(key);
  }

  /**
   * Looks up the entry of a polynomial key.
   *
   * @param value - The polynomial key.
   * @returns The entry, or `undefined` when the key is absent.
   */
  get(value: unknown): V | undefined {
    const key = this.key(value);
    return key === undefined ? undefined : this.entries.get(key);
  }

  /**
   * Looks up the entry of a polynomial key that must be present.
   *
   * @param value - The polynomial key.
   * @returns The entry.
   * @throws RangeError when the key is absent.
   */
  getItem(value: unknown): V {
    const key = this.key(value);
    if (key === undefined || !this.entries.has(key)) throw new RangeError('polynomial key is not in the dictionary');
    return getOrThrow(this.entries, key);
  }

  /**
   * Stores the entry of a univariate polynomial key.
   *
   * @param value - The polynomial key.
   * @param entry - The entry to store.
   * @throws RangeError when the key is not a univariate polynomial.
   */
  set(value: Expr | Poly, entry: V): void {
    const key = this.key(value);
    if (key === undefined) throw new RangeError('expected a univariate polynomial key');
    this.entries.set(key, entry);
  }

  /**
   * Removes every entry.
   */
  clear(): void {
    this.entries.clear();
  }
}
