// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Result types of the public computation API (docs/api-policy.md):
 * results are never undefined or null. Three-valued answers are Truth,
 * an expression without the requested form is NoMatch, an equation the
 * methods cannot solve is Unsolved.
 */

/**
 * A three-valued answer (SymPy's True / False / None): 'unknown' when it
 * cannot be decided. 'unknown' is truthy, so test with isTrue/isFalse (the
 * lint rule strict-boolean-expressions rejects `if (truth)`).
 */
export type Truth = boolean | 'unknown';

/**
 * The answer is known to be true.
 *
 * @param t - The truth value to inspect.
 * @returns True only for a known true answer.
 */
export const isTrue = (t: Truth): t is true => t === true;
/**
 * The answer is known to be false.
 *
 * @param t - The truth value to inspect.
 * @returns True only for a known false answer.
 */
export const isFalse = (t: Truth): t is false => t === false;
/**
 * The answer cannot be decided.
 *
 * @param t - The truth value to inspect.
 * @returns True only for an undecidable answer.
 */
export const isUnknown = (t: Truth): t is 'unknown' => t === 'unknown';

/** @internal A Truth from the base module's boolean | undefined. */
export const toTruth = (v: boolean | undefined | null): Truth => (v ?? 'unknown');

/**
 * Negation (unknown stays unknown).
 *
 * @param t - The truth value to inspect.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 */
export const truthNot = (t: Truth): Truth => (t === 'unknown' ? t : !t);
/**
 * Conjunction: false if any is false, unknown if any is unknown, else true.
 *
 * @param ts - The truth values to combine.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 */
export const truthAnd = (...ts: Truth[]): Truth => (ts.includes(false) ? false : ts.includes('unknown') ? 'unknown' : true);
/**
 * Disjunction: true if any is true, unknown if any is unknown, else false.
 *
 * @param ts - The truth values to combine.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 */
export const truthOr = (...ts: Truth[]): Truth => (ts.includes(true) ? true : ts.includes('unknown') ? 'unknown' : false);

/**
 * A fuzzy truth value as SymPy's fuzzy functions take it: a Truth, or null
 * or undefined for SymPy's None (an answer that is not known).
 */
export type FuzzyLike = Truth | null | undefined;

/**
 * True or false for a boolean (or the numbers 1 and
 * 0, which equal Python's True and False), 'unknown' for anything else.
 *
 * @param x - The argument of the function.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 * @see SymPy `sympy.core.logic.fuzzy_bool`
 * @example
 * ```ts
 * import { fuzzyBool } from '@symjs/symjs';
 *
 * fuzzyBool(true); // => True
 * ```
 */
export function fuzzyBool(x: unknown): Truth {
  if (x === true || x === 1) return true;
  if (x === false || x === 0) return false;
  return 'unknown';
}

/**
 * False if any value is false, else 'unknown' if
 * any is not known, else true (also for no values).
 *
 * @param args - The truth values to combine.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 * @see SymPy `sympy.core.logic.fuzzy_and`
 * @example
 * ```ts
 * import { fuzzyAnd } from '@symjs/symjs';
 *
 * fuzzyAnd([false, true]); // => False
 * ```
 */
export function fuzzyAnd(args: Iterable<unknown>): Truth {
  let rv: Truth = true;
  for (const a of args) {
    const v = fuzzyBool(a);
    if (v === false) return false;
    if (rv === true) rv = v;
  }
  return rv;
}

/**
 * True if any value is true, else 'unknown' if any
 * is not known, else false (also for no values).
 *
 * @param args - The truth values to combine.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 * @see SymPy `sympy.core.logic.fuzzy_or`
 * @example
 * ```ts
 * import { fuzzyOr } from '@symjs/symjs';
 *
 * fuzzyOr([true, false]); // => True
 * fuzzyOr([false, false]); // => False
 * ```
 */
export function fuzzyOr(args: Iterable<unknown>): Truth {
  let rv: Truth = false;
  for (const a of args) {
    const v = fuzzyBool(a);
    if (v === true) return true;
    if (rv === false) rv = v;
  }
  return rv;
}

/**
 * The negation, 'unknown' for a value that is not known.
 *
 * @param v - The truth value to inspect.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 * @see SymPy `sympy.core.logic.fuzzy_not`
 * @example
 * ```ts
 * import { fuzzyNot } from '@symjs/symjs';
 *
 * fuzzyNot(true); // => False
 * fuzzyNot(false); // => True
 * ```
 */
export function fuzzyNot(v: FuzzyLike): Truth {
  return v === null || v === undefined || v === 'unknown' ? 'unknown' : !v;
}

/**
 * Whether an odd number of the values is true;
 * 'unknown' when a value is not known.
 *
 * @param args - The truth values to combine.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 * @see SymPy `sympy.core.logic.fuzzy_xor`
 */
export function fuzzyXor(args: Iterable<unknown>): Truth {
  let t = 0;
  for (const a of args) {
    const v = fuzzyBool(a);
    if (v === 'unknown') return v;
    if (v) t++;
  }
  return t % 2 === 1;
}

/**
 * The negation of {@link fuzzyAnd}.
 *
 * @param args - The truth values to combine.
 * @returns The truth value, or `'unknown'` when it cannot be determined.
 * @see SymPy `sympy.core.logic.fuzzy_nand`
 */
export const fuzzyNand = (args: Iterable<unknown>): Truth => fuzzyNot(fuzzyAnd(args));

/** The type of NoMatch. */
export class NoMatchResult {
  /** The node's discriminant. */
  readonly kind = 'NoMatch' as const;
  /**
   * Formats the object as a string.
   *
   * @returns The formatted string.
   */
  toString(): string {
    return 'NoMatch';
  }
}
/**
 * The expression does not have the requested form: a pattern that does
 * not match, a term that cannot be extracted, a function that is not
 * hypergeometric, homogeneous or periodic (SymPy returns None).
 */
export const NoMatch: NoMatchResult = new NoMatchResult();
/**
 * Tests whether the value is the `NoMatch` singleton.
 *
 * @param v - The value to examine.
 * @returns Whether the value is the `NoMatch` singleton.
 */
export const isNoMatch = (v: unknown): v is NoMatchResult => v === NoMatch;

/** The type of Unsolved. */
export class UnsolvedResult {
  /** The node's discriminant. */
  readonly kind = 'Unsolved' as const;
  /**
   * Formats the object as a string.
   *
   * @returns The formatted string.
   */
  toString(): string {
    return 'Unsolved';
  }
}
/**
 * The available methods found no solution in closed form (SymPy returns
 * None); this is not a proof that no solution exists (that is EmptySet).
 */
export const Unsolved: UnsolvedResult = new UnsolvedResult();
/**
 * Tests whether the value is the `Unsolved` singleton.
 *
 * @param v - The value to examine.
 * @returns Whether the value is the `Unsolved` singleton.
 */
export const isUnsolved = (v: unknown): v is UnsolvedResult => v === Unsolved;

/** @internal NoMatch for undefined. */
export const orNoMatch = <T>(v: T | undefined | null): T | NoMatchResult => (v ?? NoMatch);
/** @internal Unsolved for undefined. */
export const orUnsolved = <T>(v: T | undefined | null): T | UnsolvedResult => (v ?? Unsolved);

/** A term of the fact logic of {@link Logic}: a string atom, a truth value or a compound term. */
export type LogicTerm = Logic | string | boolean;

/** The Python type name of a value, as SymPy's `Logic.__cmp__` orders terms of different types. */
function logicTypeName(x: unknown): string {
  if (x instanceof Logic) return `sympy.core.logic.${x.className}`;
  if (typeof x === 'string') return 'str';
  if (typeof x === 'boolean') return 'bool';
  return typeof x === 'number' && !Number.isInteger(x) ? 'float' : 'int';
}

/** The key of a term: equal terms have equal keys. */
const logicKey = (x: LogicTerm): string => (x instanceof Logic ? x.toString() : JSON.stringify(x));

/** Python's ordering of two arguments: -1, 0 or 1. */
function logicCompare(a: LogicTerm, b: LogicTerm): number {
  if (a instanceof Logic) return a.compare(b);
  if (b instanceof Logic) return -b.compare(a);
  const [x, y] = [logicKey(a), logicKey(b)];
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * A compound term of the fuzzy logic of string atoms that the assumption rules are written in
 * (`!a & b | c`): the base class of {@link LogicAnd}, {@link LogicOr} and {@link LogicNot}.
 *
 * @see SymPy `sympy.core.logic.Logic`
 */
export abstract class Logic {
  /** The arguments, in a canonical order. */
  readonly args: readonly LogicTerm[];
  /** The SymPy class name (`And`, `Or` or `Not`). */
  abstract readonly className: 'And' | 'Or' | 'Not';

  /**
   * Builds a term from its arguments without simplifying them.
   *
   * @param args - The arguments of the term.
   */
  protected constructor(args: readonly LogicTerm[]) {
    this.args = args;
  }

  /**
   * The negation of the term with the negation pushed to its atoms.
   *
   * @returns The negated term.
   */
  abstract propagateNot(): LogicTerm;

  /**
   * The structural equality of SymPy's `==`: the same class and the same arguments.
   *
   * @param other - The term to compare with.
   * @returns Whether the terms are equal.
   */
  equals(other: unknown): boolean {
    return other instanceof Logic && other.key === this.key;
  }

  /**
   * A key that equal terms share (SymPy `hash`).
   *
   * @returns The key.
   */
  get key(): string {
    return this.toString();
  }

  /**
   * The ordering of SymPy's `Logic.__cmp__`: terms of one class by their arguments, others by their type names.
   *
   * @param other - The term or value to compare with.
   * @returns -1, 0 or 1.
   */
  compare(other: unknown): number {
    if (!(other instanceof Logic) || other.className !== this.className) {
      const [a, b] = [`<class '${logicTypeName(this)}'>`, `<class '${logicTypeName(other)}'>`];
      return a < b ? -1 : 1;
    }
    for (const [i, a] of this.args.entries()) {
      const b = other.args[i];
      if (b === undefined) return 1;
      const c = logicCompare(a, b);
      if (c) return c;
    }
    return other.args.length > this.args.length ? -1 : 0;
  }

  /**
   * SymPy's `<` of terms.
   *
   * @param other - The term or value to compare with.
   * @returns Whether this term sorts before the other.
   */
  lt(other: unknown): boolean {
    return this.compare(other) === -1;
  }

  /**
   * Formats the term as SymPy does: `And(a, b)`.
   *
   * @returns The formatted string.
   */
  toString(): string {
    return `${this.className}(${this.args.map(String).join(', ')})`;
  }

  /**
   * Parses a term written with spaces around `&` and `|` and none after `!` (`!a & b | c`); the operators
   * apply from left to right.
   *
   * @param text - The text of the term.
   * @returns The term.
   * @throws RangeError when the text is not a well-formed term.
   * @see SymPy `sympy.core.logic.Logic.fromstring`
   * @example
   * ```ts
   * import { Logic } from '@symjs/symjs';
   *
   * String(Logic.fromstring('a & !b')); // => And(a, Not(b))
   * ```
   */
  static fromstring(text: string): LogicTerm {
    let lexpr: LogicTerm | undefined;
    let schedop: '&' | '|' | undefined;
    for (const word of text.split(/\s+/).filter(Boolean)) {
      if (word === '&' || word === '|') {
        if (schedop !== undefined) throw new RangeError(`double op forbidden: "${word} ${schedop}"`);
        if (lexpr === undefined) throw new RangeError(`${word} cannot be in the beginning of expression`);
        schedop = word;
        continue;
      }
      if (word.includes('&') || word.includes('|')) throw new RangeError('& and | must have space around them');
      if (word === '!') throw new RangeError('do not include space after "!"');
      const term = word.startsWith('!') ? LogicNot.of(word.slice(1)) : word;
      if (lexpr === undefined) lexpr = term;
      else if (schedop === undefined) throw new RangeError(`missing op between "${String(lexpr)}" and "${String(term)}"`);
      else {
        lexpr = schedop === '&' ? LogicAnd.of(lexpr, term) : LogicOr.of(lexpr, term);
        schedop = undefined;
      }
    }
    if (schedop !== undefined) throw new RangeError(`premature end-of-expression in "${text}"`);
    if (lexpr === undefined) throw new RangeError(`"${text}" is empty`);
    return lexpr;
  }
}

/** The arguments of a conjunction or disjunction: flattened, without duplicates, in canonical order. */
function andOrArgs(args: readonly LogicTerm[], name: 'And' | 'Or', absorbing: boolean): LogicTerm[] | boolean {
  const flat: LogicTerm[] = [];
  const queue = [...args];
  for (let a = queue.shift(); a !== undefined; a = queue.shift()) {
    if (a === absorbing) return absorbing;
    if (a === !absorbing) continue;
    if (a instanceof Logic && a.className === name) queue.push(...a.args);
    else flat.push(a);
  }
  const unique = new Map(flat.map((a) => [logicKey(a), a]));
  if ([...unique.values()].some((a) => unique.has(logicKey(LogicNot.of(a))))) return absorbing;
  return [...unique.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, a]) => a);
}

/**
 * The conjunction of fact-logic terms.
 *
 * @see SymPy `sympy.core.logic.And`
 */
export class LogicAnd extends Logic {
  /** The SymPy class name. */
  readonly className = 'And' as const;

  /**
   * The conjunction of the terms, simplified as SymPy's constructor does: nested conjunctions are
   * flattened, duplicates removed, `true` dropped, and `false` or a term with its negation give `false`.
   *
   * @param args - The terms.
   * @returns The conjunction, its only term, or a truth value.
   * @see SymPy `sympy.core.logic.And`
   * @example
   * ```ts
   * import { LogicAnd } from '@symjs/symjs';
   *
   * String(LogicAnd.of('b', 'a', true)); // => And(a, b)
   * LogicAnd.of('a', false); // => false
   * ```
   */
  static of(...args: LogicTerm[]): LogicTerm {
    const r = andOrArgs(args, 'And', false);
    if (typeof r === 'boolean') return r;
    const [only] = r;
    if (only === undefined) return true;
    return r.length === 1 ? only : new LogicAnd(r);
  }

  /**
   * The disjunction of the negated terms (De Morgan).
   *
   * @returns The negation.
   */
  propagateNot(): LogicTerm {
    return LogicOr.of(...this.args.map((a) => LogicNot.of(a)));
  }

  /**
   * Distributes the conjunction over the disjunctions among its terms: `(a | b) & c` is `(a & c) | (b & c)`.
   *
   * @returns The expanded term.
   * @see SymPy `sympy.core.logic.And.expand`
   * @example
   * ```ts
   * import { LogicAnd, LogicOr } from '@symjs/symjs';
   *
   * const t = LogicAnd.of(LogicOr.of('a', 'b'), 'c');
   * t instanceof LogicAnd && String(t.expand()); // => Or(And(a, c), And(b, c))
   * ```
   */
  expand(): LogicTerm {
    const i = this.args.findIndex((a) => a instanceof LogicOr);
    const or = this.args[i];
    if (!(or instanceof LogicOr)) return this;
    const rest = this.args.filter((_, j) => j !== i);
    return LogicOr.of(...or.args.map((a) => {
      const t = LogicAnd.of(...rest, a);
      return t instanceof LogicAnd ? t.expand() : t;
    }));
  }
}

/**
 * The disjunction of fact-logic terms.
 *
 * @see SymPy `sympy.core.logic.Or`
 */
export class LogicOr extends Logic {
  /** The SymPy class name. */
  readonly className = 'Or' as const;

  /**
   * The disjunction of the terms, simplified as SymPy's constructor does: nested disjunctions are
   * flattened, duplicates removed, `false` dropped, and `true` or a term with its negation give `true`.
   *
   * @param args - The terms.
   * @returns The disjunction, its only term, or a truth value.
   * @see SymPy `sympy.core.logic.Or`
   * @example
   * ```ts
   * import { LogicOr } from '@symjs/symjs';
   *
   * String(LogicOr.of('b', 'a', false)); // => Or(a, b)
   * LogicOr.of('a', true); // => true
   * ```
   */
  static of(...args: LogicTerm[]): LogicTerm {
    const r = andOrArgs(args, 'Or', true);
    if (typeof r === 'boolean') return r;
    const [only] = r;
    if (only === undefined) return false;
    return r.length === 1 ? only : new LogicOr(r);
  }

  /**
   * The conjunction of the negated terms (De Morgan).
   *
   * @returns The negation.
   */
  propagateNot(): LogicTerm {
    return LogicAnd.of(...this.args.map((a) => LogicNot.of(a)));
  }
}

/**
 * The negation of a string atom of the fact logic.
 *
 * @see SymPy `sympy.core.logic.Not`
 */
export class LogicNot extends Logic {
  /** The SymPy class name. */
  readonly className = 'Not' as const;

  /**
   * The negation of a term: of an atom a `LogicNot`, of a truth value its negation, and of a compound
   * term the term with the negation pushed to its atoms (De Morgan).
   *
   * @param arg - The term.
   * @returns The negated term.
   * @throws RangeError when the argument is not a term.
   * @see SymPy `sympy.core.logic.Not`
   * @example
   * ```ts
   * import { LogicAnd, LogicNot } from '@symjs/symjs';
   *
   * String(LogicNot.of('a')); // => Not(a)
   * String(LogicNot.of(LogicAnd.of('a', 'b'))); // => Or(Not(a), Not(b))
   * ```
   */
  static of(arg: unknown): LogicTerm {
    if (typeof arg === 'string') return new LogicNot(arg);
    if (typeof arg === 'boolean') return !arg;
    if (arg instanceof Logic) return arg.propagateNot();
    throw new RangeError(`Not: unknown argument ${String(arg)}`);
  }

  /** The negated atom. */
  readonly arg: string;

  /**
   * Builds the negation of an atom.
   *
   * @param arg - The atom.
   */
  private constructor(arg: string) {
    super([arg]);
    this.arg = arg;
  }

  /**
   * The atom itself.
   *
   * @returns The atom.
   */
  propagateNot(): LogicTerm {
    return this.arg;
  }
}
