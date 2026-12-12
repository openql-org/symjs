// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Two-level minimization of SymPy logic.boolalg: the Quine-McCluskey
 * algorithm with SymPy's prime implicant table heuristic (SOPform, POSform,
 * simplify_logic, to_cnf/to_dnf with simplify), the algebraic normal form
 * from a truth table (ANFform, anf_coeffs), minterms, maxterms and
 * monomials, and bool_map.
 */

import { at, cast, getOrThrow } from '../core/guard';
import type { Expr, RelOp } from '../core/nodes';
import { BoolAtom, Dummy, Rational, Rel, S, Sym, impl } from '../core/nodes';
import { isIntegerQ, isPositive, isReal } from '../core/assumptions';
import type { BoolOp } from '../core/boolalg';
import { ExprMap } from '../core/exprmap';
import { ordered } from '../core/match';
import type { NoMatchResult } from '../core/truth';
import { NoMatch } from '../core/truth';
import { NotImplementedError } from '../core/errors';
import type { BoolLike } from './boolalg';
import {
  andFn,
  boolXreplace,
  collect,
  evalBool,
  findPredicates,
  isBooleanFunction,
  isLiteral,
  isOp,
  notFn,
  orFn,
  relNegated,
  rebuildBool,
  toBool,
  xorFn,
} from './boolalg';
import { distributeAndOverOr, distributeOrOverAnd, eliminateImplications, integerToTerm, isCnf, isDnf, toAnf } from './normalforms';

/** A term of a truth table: 0, 1, or 3 for "don't care" after merging (SymPy's encoding). */
type Term = number[];

/** A minterm given as an integer, a list of bits, or a partial assignment of the variables. */
export type TermSpec = number | readonly number[] | ReadonlyMap<Expr, number>;

/** A string key of a term, for sets of terms. */
const termKey = (t: Term): string => t.join('');
const termKeys = (xs: readonly Term[]): Set<string> => new Set(xs.map(termKey));

/** SymPy _simplified_pairs: merge terms differing in one bit until no more merges are possible. */
function simplifiedPairs(terms: readonly Term[]): Term[] {
  if (!terms.length) return [];
  let simplified: Term[] = [];
  const seen = new Set<string>();
  const todo: (number | null)[] = terms.map((_, i) => i);
  const termdict = new Map<number, number[]>();
  terms.forEach((t, n) => {
    const ones = t.filter((x) => x === 1).length;
    termdict.set(ones, [...(termdict.get(ones) ?? []), n]);
  });
  const nvars = at(terms, 0).length;
  // the terms of each group by key: a term of group k+1 pairs with a term of group k
  // when it equals that term with one non-1 entry set to 1 (SymPy compares every pair)
  const byKey = new Map<string, number[]>();
  terms.forEach((t, n) => {
    const key = termKey(t);
    byKey.set(key, [...(byKey.get(key) ?? []), n]);
  });
  for (let k = 0; k < nvars; k++) {
    for (const i of termdict.get(k) ?? []) {
      const ti = at(terms, i);
      const partners: [number, number][] = [];
      ti.forEach((v, index) => {
        if (v === 1) return;
        const t = [...ti];
        t[index] = 1;
        for (const j of byKey.get(termKey(t)) ?? []) partners.push([j, index]);
      });
      // in the order SymPy visits them (increasing j)
      partners.sort((a, b) => a[0] - b[0]);
      for (const [j, index] of partners) {
        todo[i] = todo[j] = null;
        const newterm = [...ti];
        newterm[index] = 3;
        const key = termKey(newterm);
        if (!seen.has(key)) {
          seen.add(key);
          simplified.push(newterm);
        }
      }
    }
  }
  if (simplified.length) simplified = simplifiedPairs(simplified);
  for (const i of todo) if (i !== null) simplified.push(at(terms, i));
  return simplified;
}

/** SymPy _rem_redundancy: the prime implicant table with row/column dominance and SymPy's heuristic. */
function remRedundancy(l1: readonly Term[], terms: readonly Term[]): Term[] {
  if (!terms.length) return [];
  const nterms = terms.length;
  const nl1 = l1.length;
  const dom = terms.map(() => new Array<number>(nl1).fill(0));
  const colcount = new Array<number>(nl1).fill(0);
  const rowcount = new Array<number>(nterms).fill(0);
  l1.forEach((prime, pi) => {
    terms.forEach((term, ti) => {
      if (prime.every((t, n) => t === 3 || t === term[n])) {
        at(dom, ti)[pi] = 1;
        colcount[pi] = at(colcount, pi) + 1;
        rowcount[ti] = at(rowcount, ti) + 1;
      }
    });
  });
  let changed = true;
  while (changed) {
    changed = false;
    for (let ri = 0; ri < nterms; ri++) {
      if (!rowcount[ri]) continue;
      const row = at(dom, ri);
      for (let r2 = 0; r2 < nterms; r2++) {
        if (ri !== r2 && rowcount[ri] && at(rowcount, ri) <= at(rowcount, r2)) {
          const row2 = at(dom, r2);
          if (row2.every((v, n) => v >= at(row, n))) {
            rowcount[r2] = 0;
            changed = true;
            row2.forEach((p, pi) => {
              if (p) {
                row2[pi] = 0;
                colcount[pi] = at(colcount, pi) - 1;
              }
            });
          }
        }
      }
    }
    const colcache = new Map<number, number[]>();
    const column = (c: number): number[] => {
      let col = colcache.get(c);
      if (!col) {
        col = dom.map((r) => at(r, c));
        colcache.set(c, col);
      }
      return col;
    };
    for (let ci = 0; ci < nl1; ci++) {
      if (!colcount[ci]) continue;
      const col = column(ci);
      for (let c2 = 0; c2 < nl1; c2++) {
        if (ci !== c2 && colcount[c2] && at(colcount, ci) >= at(colcount, c2)) {
          const col2 = column(c2);
          if (col.every((v, n) => v >= at(col2, n))) {
            colcount[c2] = 0;
            changed = true;
            col2.forEach((t, ti) => {
              if (t && at(dom, ti)[c2]) {
                at(dom, ti)[c2] = 0;
                rowcount[ti] = at(rowcount, ti) - 1;
              }
            });
          }
        }
      }
    }
    if (!changed) {
      // heuristically select the prime implicant covering most terms
      let maxterms = 0;
      let best = -1;
      for (let ci = 0; ci < nl1; ci++) {
        if (at(colcount, ci) > maxterms) {
          best = ci;
          maxterms = at(colcount, ci);
        }
      }
      if (best !== -1 && maxterms > 1) {
        const bestcol = column(best);
        for (let pi = 0; pi < nl1; pi++) {
          if (pi === best) continue;
          bestcol.forEach((t, ti) => {
            if (t && at(dom, ti)[pi]) {
              at(dom, ti)[pi] = 0;
              changed = true;
              rowcount[ti] = at(rowcount, ti) - 1;
              colcount[pi] = at(colcount, pi) - 1;
            }
          });
        }
      }
    }
  }
  return l1.filter((_, i) => colcount[i]);
}

function inputToBinlist(inputs: readonly TermSpec[], variables: readonly Expr[]): Term[] {
  const bits = variables.length;
  const out: Term[] = [];
  for (const val of inputs) {
    if (typeof val === 'number') out.push(integerToTerm(val, bits));
    else if (val instanceof Map) {
      const spec = new Map([...val].map(([k, v]) => [toBool(k).key, v] as const));
      const free = variables.filter((v) => !spec.has(v.key));
      for (let k = 0; k < 2 ** free.length; k++) {
        const t = integerToTerm(k, free.length);
        const d = new Map(free.map((v, i) => [v.key, at(t, i)] as const));
        out.push(variables.map((v) => spec.get(v.key) ?? getOrThrow(d, v.key)));
      }
    } else if (Array.isArray(val)) {
      if (val.length !== bits) throw new RangeError(`Each term must contain ${bits} bits as there are ${bits} variables (or be an integer).`);
      out.push([...(val as readonly number[])]);
    } else throw new TypeError('A term list can only contain lists, ints or dicts.');
  }
  return out;
}

const toVarsSOP = (t: Term, vars: readonly Expr[]): Expr => andFn(...t.flatMap((v, n) => (v === 3 ? [] : [v === 1 ? at(vars, n) : notFn(at(vars, n))])));
const toVarsPOS = (t: Term, vars: readonly Expr[]): Expr => orFn(...t.flatMap((v, n) => (v === 3 ? [] : [v === 0 ? at(vars, n) : notFn(at(vars, n))])));
const toVarsANF = (t: Term, vars: readonly Expr[]): Expr => {
  const xs = vars.filter((_, n) => t[n] === 1);
  return xs.length ? andFn(...xs) : S.true;
};

function prepare(variables: readonly BoolLike[], minterms: readonly TermSpec[], dontcares: readonly TermSpec[]): [Expr[], Term[], Term[]] {
  const vars = variables.map(toBool);
  const mins = inputToBinlist(minterms, vars);
  const dcs = inputToBinlist(dontcares, vars);
  const minKeys = termKeys(mins);
  for (const d of dcs) if (minKeys.has(termKey(d))) throw new RangeError(`[${d.join(', ')}] in minterms is also in dontcares`);
  return [vars, mins, dcs];
}

function sopForm(vars: readonly Expr[], minterms: readonly Term[], dontcares: readonly Term[]): Expr {
  const essential = remRedundancy(simplifiedPairs([...minterms, ...dontcares]), minterms);
  return orFn(...essential.map((t) => toVarsSOP(t, vars)));
}

function posForm(vars: readonly Expr[], minterms: readonly Term[], dontcares: readonly Term[]): Expr {
  const maxterms: Term[] = [];
  const taken = termKeys([...minterms, ...dontcares]);
  for (let k = 0; k < 2 ** vars.length; k++) {
    const t = integerToTerm(k, vars.length);
    if (!taken.has(termKey(t))) maxterms.push(t);
  }
  const essential = remRedundancy(simplifiedPairs([...maxterms, ...dontcares]), maxterms);
  return andFn(...essential.map((t) => toVarsPOS(t, vars)));
}

/**
 * The smallest sum-of-products form (an Or of Ands) that is
 * true on the minterms, using the Quine-McCluskey algorithm. Terms are
 * integers, bit lists or partial assignments (Maps); false without minterms.
 *
 * @param variables - The variables in the requested order.
 * @param minterms - The assignments on which the function is true.
 * @param dontcares - The assignments on which the output is immaterial.
 * @returns The smallest sum-of-products form (an Or of Ands) that is true on the minterms, using the Quine-McCluskey algorithm.
 * @see SymPy `sympy.logic.boolalg.SOPform`
 * @example
 * ```ts
 * import { SOPform, ex } from '@symjs/symjs';
 * SOPform([ex`w`, ex`x`, ex`y`, ex`z`], [1, 3, 7, 11, 15], [0, 2, 5]); // => (y & z) | (~w & ~x)
 * ```
 */
export function SOPform(variables: readonly BoolLike[], minterms: readonly TermSpec[], dontcares: readonly TermSpec[] = []): Expr {
  if (!minterms.length) return S.false;
  const [vars, mins, dcs] = prepare(variables, minterms, dontcares);
  return sopForm(vars, mins, dcs);
}

/**
 * The smallest product-of-sums form (an And of Ors) that is
 * true on the minterms, using the Quine-McCluskey algorithm.
 *
 * @param variables - The variables in the requested order.
 * @param minterms - The assignments on which the function is true.
 * @param dontcares - The assignments on which the output is immaterial.
 * @returns A minimized product of sums.
 * @see SymPy `sympy.logic.boolalg.POSform`
 * @example
 * ```ts
 * import { POSform, ex } from '@symjs/symjs';
 * POSform([ex`w`, ex`x`, ex`y`, ex`z`], [1, 3, 7, 11, 15], [0, 2, 5]); // => z & (y | ~w)
 * ```
 */
export function POSform(variables: readonly BoolLike[], minterms: readonly TermSpec[], dontcares: readonly TermSpec[] = []): Expr {
  if (!minterms.length) return S.false;
  const [vars, mins, dcs] = prepare(variables, minterms, dontcares);
  return posForm(vars, mins, dcs);
}

/**
 * The coefficients of the Zhegalkin polynomial of a truth table.
 *
 * @param truthvalues - The truth table in binary input order.
 * @returns The coefficients of the algebraic normal form.
 * @see SymPy `sympy.logic.boolalg.anf_coeffs`
 * @example
 * ```ts
 * import { anfCoeffs } from '@symjs/symjs';
 * anfCoeffs([0, 1, 1, 0, 0, 1, 0, 1]); // => [0, 1, 1, 0, 0, 0, 1, 0]
 * ```
 */
export function anfCoeffs(truthvalues: readonly number[]): number[] {
  const n = truthvalues.length.toString(2).length - 1;
  if (truthvalues.length !== 2 ** n) throw new RangeError(`The number of truth values must be a power of two, got ${truthvalues.length}`);
  let coeffs: number[][] = truthvalues.map((v) => [v]);
  for (let i = 0; i < n; i++) {
    const tmp: number[][] = [];
    for (let j = 0; j < 2 ** (n - i - 1); j++) {
      const a = at(coeffs, 2 * j);
      const b = at(coeffs, 2 * j + 1);
      tmp.push([...a, ...a.map((x, k) => x ^ at(b, k))]);
    }
    coeffs = tmp;
  }
  return at(coeffs, 0);
}

/**
 * Returns the algebraic normal form (Zhegalkin polynomial) of a truth table.
 *
 * @param variables - The variables in the requested order.
 * @param truthvalues - The truth table in binary input order.
 * @returns The algebraic normal form (Zhegalkin polynomial) of a truth table.
 * @see SymPy `sympy.logic.boolalg.ANFform`
 * @example
 * ```ts
 * import { ANFform, ex } from '@symjs/symjs';
 * ANFform([ex`x`], [1, 0]); // => x ^ True
 * ```
 */
export function ANFform(variables: readonly BoolLike[], truthvalues: readonly number[]): Expr {
  const n = variables.length;
  if (truthvalues.length !== 2 ** n) throw new RangeError(`The number of truth values must be equal to 2^${n}, got ${truthvalues.length}`);
  const vars = variables.map(toBool);
  const coeffs = anfCoeffs(truthvalues);
  const terms: Expr[] = [];
  coeffs.forEach((c, i) => {
    if (c === 1) terms.push(toVarsANF(integerToTerm(i, n), vars));
  });
  return xorFn(terms, false);
}

const termOf = (k: number | readonly number[], n: number): Term => (typeof k === 'number' ? integerToTerm(k, n) : [...k]);

/**
 * The k-th minterm (1 = the variable, 0 = its negation).
 *
 * @param k - The index or bit pattern selecting the literals.
 * @param variables - The variables in the requested order.
 * @returns The conjunction selecting one truth assignment.
 * @see SymPy `sympy.logic.boolalg.bool_minterm`
 * @example
 * ```ts
 * import { boolMinterm, ex } from '@symjs/symjs';
 * boolMinterm(6, [ex`x`, ex`y`, ex`z`]); // => x & y & ~z
 * ```
 */
export function boolMinterm(k: number | readonly number[], variables: readonly BoolLike[]): Expr {
  return toVarsSOP(termOf(k, variables.length), variables.map(toBool));
}

/**
 * The k-th maxterm (0 = the variable, 1 = its negation).
 *
 * @param k - The index or bit pattern selecting the literals.
 * @param variables - The variables in the requested order.
 * @returns The disjunction false on one truth assignment.
 * @see SymPy `sympy.logic.boolalg.bool_maxterm`
 * @example
 * ```ts
 * import { boolMaxterm, ex } from '@symjs/symjs';
 * boolMaxterm(6, [ex`x`, ex`y`, ex`z`]); // => z | ~x | ~y
 * ```
 */
export function boolMaxterm(k: number | readonly number[], variables: readonly BoolLike[]): Expr {
  return toVarsPOS(termOf(k, variables.length), variables.map(toBool));
}

/**
 * The k-th Zhegalkin monomial (the conjunction of the variables with bit 1).
 *
 * @param k - The index or bit pattern selecting the literals.
 * @param variables - The variables in the requested order.
 * @returns The product of variables selected by the bit pattern.
 * @see SymPy `sympy.logic.boolalg.bool_monomial`
 * @example
 * ```ts
 * import { boolMonomial, ex } from '@symjs/symjs';
 * boolMonomial(6, [ex`x`, ex`y`, ex`z`]); // => x & y
 * ```
 */
export function boolMonomial(k: number | readonly number[], variables: readonly BoolLike[]): Expr {
  return toVarsANF(termOf(k, variables.length), variables.map(toBool));
}

/** Options of simplifyLogic. */
export interface SimplifyLogicOptions {
  /** 'cnf' or 'dnf' for the simplest form of that kind; otherwise the form with fewer arguments. */
  form?: 'cnf' | 'dnf' | null;
  /** Simplify the relations inside first (default true). */
  deep?: boolean;
  /** Minimize also with more than 8 variables (default false). */
  force?: boolean;
  /** Inputs where this expression is true are don't cares. */
  dontcare?: BoolLike;
}

/**
 * The simplest SOP (DNF) or POS (CNF) form by the
 * Quine-McCluskey algorithm. Relations are treated as variables (a relation
 * and its negation as one variable). With more than 8 variables nothing is
 * minimized unless `force` is set.
 *
 * @param expr - The Boolean expression to examine.
 * @param form - The desired normal form for the result.
 * @param deep - Indicates whether to recursively simplify any non-boolean functions contained within the input.
 * @param force - As the simplifications require exponential time in the number of variables, there is by default a limit on expressions with 8 variables.
 * @param dontcare - Optimize expression under the assumption that inputs where this expression is true are don't care.
 * @returns The simplest SOP (DNF) or POS (CNF) form by the Quine-McCluskey algorithm.
 * @throws RangeError when the requested form is neither CNF nor DNF.
 * @see SymPy `sympy.logic.boolalg.simplify_logic`
 * @example
 * ```ts
 * import { ex, simplifyLogic } from '@symjs/symjs';
 * simplifyLogic(ex`x | y`, { dontcare: ex`y` }); // => x
 * ```
 */
export function simplifyLogic(
  expr: BoolLike,
  form: SimplifyLogicOptions | string | null = null,
  deep = true,
  force = false,
  dontcare?: BoolLike,
): Expr {
  const o = typeof form === 'object' && form !== null ? form : { form, deep, force, dontcare };
  const f = o.form ?? null;
  if (f !== null && f !== 'cnf' && f !== 'dnf') throw new RangeError('form can be cnf or dnf only');
  let e = toBool(expr);
  if (f !== null) {
    const ok = f === 'cnf' ? isCnf(e) : isDnf(e);
    if (ok && e.args.every(isLiteral)) return e;
  }
  const isRel = (x: Expr): boolean => x instanceof Rel;
  if (o.deep ?? true) {
    const rels = collect(e, isRel);
    if (rels.length) e = boolXreplace(e, new Map(rels.map((r) => [r.key, impl.simplify(r)] as const)));
  }
  if (!isBooleanFunction(e)) return e;
  // relations become dummy variables (a relation and its negation share one)
  let dc = o.dontcare === undefined ? undefined : toBool(o.dontcare);
  const repl = new Map<string, Expr>();
  const undo = new Map<string, Expr>();
  const rels = ordered([...collect(e, isRel), ...(dc ? collect(dc, isRel) : [])].filter((r, i, a) => a.findIndex((s) => s.key === r.key) === i));
  const pending = new Map(rels.map((r) => [r.key, r] as const));
  for (const r of rels) {
    if (!pending.has(r.key)) continue;
    pending.delete(r.key);
    const d = new Dummy();
    undo.set(d.key, r);
    repl.set(r.key, d);
    const nr = relNegated(cast(r, Rel));
    if (pending.has(nr.key)) {
      repl.set(nr.key, notFn(d));
      pending.delete(nr.key);
    }
  }
  e = boolXreplace(e, repl);
  if (dc) dc = boolXreplace(dc, repl);
  let variables = findPredicates(e);
  const force0 = o.force ?? false;
  if (!force0 && variables.length > 8) return boolXreplace(e, undo);
  if (dc) {
    const all = new Map(variables.map((v) => [v.key, v] as const));
    for (const v of findPredicates(dc)) all.set(v.key, v);
    variables = [...all.values()];
    if (!force0 && variables.length > 8) {
      variables = findPredicates(e);
      dc = undefined;
    }
  }
  // constants first (as 1 or 0), then the variables in SymPy's order
  const isConst = (x: Expr): boolean => x instanceof BoolAtom || (x instanceof Rational && x.q === 1n && (x.p === 0n || x.p === 1n));
  const sorted = ordered(variables);
  const consts = sorted.filter(isConst);
  const vs = sorted.filter((x) => !isConst(x));
  const allVars = [...consts, ...vs];
  const c = consts.map((x) => (evalBool(x, new Map()) ? 1 : 0));
  let table = truthRows(vs, e, c);
  let dctable: Term[] = [];
  if (dc) {
    dctable = truthRows(vs, dc, c);
    const dcKeys = termKeys(dctable);
    table = table.filter((t) => !dcKeys.has(termKey(t)));
  }
  const big = table.length >= 2 ** (allVars.length - 1);
  const result = f === 'dnf' || (f === null && big) ? sopForm(allVars, table, dctable) : posForm(allVars, table, dctable);
  return boolXreplace(result, undo);
}

/** SymPy _get_truthtable: the assignments (in counting order) where expr is true, prefixed by the constants. */
function truthRows(vars: readonly Expr[], e: Expr, c: readonly number[]): Term[] {
  const out: Term[] = [];
  for (let k = 0; k < 2 ** vars.length; k++) {
    const t = integerToTerm(k, vars.length);
    if (evalBool(e, new Map(vars.map((v, i) => [v.key, t[i] === 1] as const)))) out.push([...c, ...t]);
  }
  // a boolean function has a predicate, so no row is empty (SymPy checks for [[]])
  return out;
}

/** Options of toCnf and toDnf. */
export interface NormalFormOptions {
  /** Returns the simplest form (Quine-McCluskey). */
  simplify?: boolean;
  /** Simplify also with more than 8 variables. */
  force?: boolean;
}

function toForm(expr: BoolLike, form: 'cnf' | 'dnf', simplify: boolean | NormalFormOptions, force: boolean): Expr {
  const o: NormalFormOptions = typeof simplify === 'object' ? simplify : { simplify, force };
  const e = toBool(expr);
  if (!isBooleanFunction(e)) return e;
  if (o.simplify) {
    if (!o.force && findPredicates(e).length > 8) {
      throw new RangeError('To simplify a logical expression with more than 8 variables may take a long time and requires the use of `force=True`.');
    }
    return simplifyLogic(e, form, true, o.force ?? false);
  }
  if (form === 'cnf' ? isCnf(e) : isDnf(e)) return e;
  const x = eliminateImplications(e);
  return form === 'cnf' ? distributeAndOverOr(x) : distributeOrOverAnd(x);
}

/**
 * Conjunctive normal form. With `simplify` the simplest CNF
 * (Quine-McCluskey); more than 8 variables then require `force`.
 *
 * @param expr - The Boolean expression to examine.
 * @param simplify - Whether to simplify the Boolean normal form.
 * @param force - Whether to allow minimization beyond the default variable limit.
 * @returns An equivalent conjunction of clauses.
 * @see SymPy `sympy.logic.boolalg.to_cnf`
 * @example
 * ```ts
 * import { ex, toCnf } from '@symjs/symjs';
 * toCnf(ex`D | ~(A | B)`); // => (D | ~A) & (D | ~B)
 * ```
 */
export function toCnf(expr: BoolLike, simplify: boolean | NormalFormOptions = false, force = false): Expr {
  return toForm(expr, 'cnf', simplify, force);
}

/**
 * Disjunctive normal form. With `simplify` the simplest DNF
 * (Quine-McCluskey); more than 8 variables then require `force`.
 *
 * @param expr - The Boolean expression to examine.
 * @param simplify - Whether to simplify the Boolean normal form.
 * @param force - Whether to allow minimization beyond the default variable limit.
 * @returns An equivalent disjunction of conjunctions.
 * @see SymPy `sympy.logic.boolalg.to_dnf`
 * @example
 * ```ts
 * import { ex, toDnf } from '@symjs/symjs';
 * toDnf(ex`B & (A | C)`); // => (A & B) | (B & C)
 * ```
 */
export function toDnf(expr: BoolLike, simplify: boolean | NormalFormOptions = false, force = false): Expr {
  return toForm(expr, 'dnf', simplify, force);
}

// The three bits describe lhs < rhs, lhs == rhs and lhs > rhs respectively.
const orderMasks: Record<RelOp, number> = { Lt: 1, Eq: 2, Le: 3, Gt: 4, Ne: 5, Ge: 6 };
const orderOps = ['Lt', 'Eq', 'Le', 'Gt', 'Ne', 'Ge'] as const;
type Connective = 'And' | 'Or' | 'Xor';

function combineMasks(op: Connective, a: number, b: number): number {
  return op === 'And' ? a & b : op === 'Or' ? a | b : a ^ b;
}

/** Combine comparisons by partitioning the line at their one or two endpoints. */
function combineRelations(op: Connective, a: Rel, b: Rel): Expr | undefined {
  if (a.lhs.key !== b.lhs.key || [...a.args, b.rhs].some((v) => v instanceof Sym && v.assumptions.real === false)) return undefined;
  const left = orderMasks[a.op], right = orderMasks[b.op];
  if (a.rhs.key === b.rhs.key) {
    const mask = combineMasks(op, left, right);
    if (mask === 0) return S.false;
    if (mask === 7) return S.true;
    return new Rel(at(orderOps, mask - 1), a.lhs, a.rhs);
  }
  const delta = impl.add(b.rhs, impl.mul(-1, a.rhs));
  if (op === 'Or' && isIntegerQ(a.lhs) === true && isIntegerQ(a.rhs) === true && isIntegerQ(b.rhs) === true) {
    if (a.op === 'Eq') {
      if (b.op === 'Ge' && delta.equals(S.One)) return new Rel('Ge', a.lhs, a.rhs);
      if (b.op === 'Le' && delta.equals(S.NegOne)) return new Rel('Le', a.lhs, a.rhs);
    }
  }
  const increasing = isPositive(delta) === true;
  if (!increasing && isPositive(impl.mul(-1, delta)) !== true) return undefined;
  // Below, at, between, at, and above the two endpoints.
  const lower = (m: number) => (m & 3) | ((m & 4) ? 28 : 0);
  const upper = (m: number) => ((m & 1) ? 7 : 0) | ((m & 6) << 2);
  const l = increasing ? lower(left) : upper(left);
  const r = increasing ? upper(right) : lower(right);
  const mask = combineMasks(op, l, r);
  if (!mask) return S.false;
  if (mask === 31) return S.true;
  if (mask === l) return a;
  if (mask === r) return b;
  return undefined;
}

/** Eliminate a symbol fixed by an equality, then simplify the remaining equations again. */
function propagateEqualities(terms: Expr[], simplify: (arg: Expr) => Expr): void {
  const fixed = new Set<string>();
  for (;;) {
    const eq = terms.find((t): t is Rel => t instanceof Rel && t.op === 'Eq' && t.lhs instanceof Sym &&
      !fixed.has(t.lhs.key) && t.rhs.freeSymbols().size === 0);
    if (!eq) break;
    fixed.add(eq.lhs.key);
    for (const [i, t] of terms.entries()) {
      if (t !== eq && t.has(eq.lhs)) terms[i] = simplify(t.subs(eq.lhs, eq.rhs));
    }
  }
  // A real symbolic equality can still make a comparison contradictory.
  for (const eq of terms) {
    if (!(eq instanceof Rel && eq.op === 'Eq' && eq.lhs instanceof Sym &&
      eq.rhs.freeSymbols().size > 0 && !eq.rhs.has(eq.lhs) && isReal(eq.lhs) === true && isReal(eq.rhs) === true)) continue;
    for (const [i, term] of terms.entries()) {
      if (term === eq || !(term instanceof Rel) || !term.has(eq.lhs)) continue;
      const substituted = simplify(term.subs(eq.lhs, eq.rhs));
      if (substituted === S.false) terms[i] = substituted;
    }
  }
}

/**
 * Simplifies the operands of a Boolean expression and reduces combinations of relations in
 * `And`, `Or`, and `Xor`.
 */
export function simplifyBoolean(input: BoolOp, simplify: (arg: Expr) => Expr): Expr {
  const terms = input.args.map(simplify);
  const op = input.op;
  if (op === 'And') {
    // Equal left sides imply equal right sides. Use the latter when it fixes a symbol.
    for (const [i, a] of terms.entries()) {
      if (!(a instanceof Rel && a.op === 'Eq' && a.lhs instanceof Sym)) continue;
      for (const [j, b] of terms.entries()) {
        if (j <= i || !(b instanceof Rel && b.op === 'Eq') || a.lhs.key !== b.lhs.key) continue;
        const eq = simplify(new Rel('Eq', a.rhs, b.rhs));
        if (eq instanceof Rel && eq.lhs instanceof Sym && eq.rhs.freeSymbols().size === 0) terms[j] = eq;
      }
    }
    propagateEqualities(terms, simplify);
  }
  if (op === 'Or' || op === 'And' || op === 'Xor') {
    for (let i = 0; i < terms.length; i++) {
      const a = at(terms, i);
      if (!(a instanceof Rel)) continue;
      for (let j = 0; j < terms.length; j++) {
        const b = at(terms, j);
        if (j === i) continue;
        if (b instanceof Rel) {
          const combined = combineRelations(op, a, b);
          if (combined !== undefined) {
            terms.splice(Math.max(i, j), 1);
            terms[Math.min(i, j)] = combined;
            i = -1;
            break;
          }
        } else if (op === 'Or' && isOp(b, 'And') && b.args.some((t) =>
          t instanceof Rel && combineRelations(op, a, t)?.key === a.key)) {
          terms.splice(j, 1);
          i = -1;
          break;
        }
      }
    }
  }
  const result = rebuildBool(input, terms);
  if (isOp(result, 'Xor')) return toAnf(result);
  return simplifyLogic(result, { deep: false });
}

/** SymPy _finger: a fingerprint of every variable of a simplified (two-level) expression. */
function finger(eq: Expr): Map<string, Expr[]> {
  const syms = collect(eq, (x) => x instanceof Sym);
  type Info = [number, number, number, number, Map<string, number>];
  const d = new Map<string, Info>(syms.map((s) => [s.key, [0, 0, 0, 0, new Map()]] as const));
  const info = (x: Expr): Info => {
    const i = d.get(x.key);
    if (!i) throw new NotImplementedError('unexpected level of nesting');
    return i;
  };
  for (const a of eq.args) {
    if (a instanceof Sym) info(a)[0]++;
    else if (isOp(a, 'Not')) info(at(a.args, 0))[1]++;
    else {
      const o = `${a.args.length},${a.args.filter((x) => isOp(x, 'Not')).length}`;
      for (const ai of a.args) {
        if (ai instanceof Sym) {
          const i = info(ai);
          i[2]++;
          i[4].set(o, (i[4].get(o) ?? 0) + 1);
        } else if (isOp(ai, 'Not')) info(at(ai.args, 0))[3]++;
        else throw new NotImplementedError('unexpected level of nesting');
      }
    }
  }
  const inv = new Map<string, Expr[]>();
  for (const s of ordered(syms)) {
    const [a, b, c, dd, m] = getOrThrow(d, s.key);
    // the (number of arguments, number of negations) counts in a canonical order
    const counts = [...m].map(([k, n]) => `${k},${n}`).sort();
    const key = JSON.stringify([a, b, c, dd, counts]);
    inv.set(key, [...(inv.get(key) ?? []), s]);
  }
  return inv;
}

function matchBool(f1: Expr, f2: Expr): ExprMap<Expr> | false | undefined {
  const cls = (x: Expr): string => 'className' in x && typeof x.className === 'string' ? x.className : x.kind;
  if (cls(f1) !== cls(f2) || f1.kind !== f2.kind) return undefined;
  if (f1.args.length !== f2.args.length) return undefined;
  if (f1 instanceof Sym) return new ExprMap([[f1, f2]]);
  const a = finger(f1);
  const b = finger(f2);
  if (a.size !== b.size) return false;
  const m = new ExprMap<Expr>();
  for (const [k, xs] of a) {
    const ys = b.get(k);
    if (!ys || ys.length !== xs.length) return false;
    xs.forEach((x, i) => m.set(x, at(ys, i)));
  }
  return m;
}

/**
 * The simplified form of bool1 and a mapping of its
 * variables to those of bool2 under which both have the same truth table;
 * false for incompatible fingerprints, NoMatch for incompatible shapes.
 *
 * @remarks SymPy returns `(y & ~z, {y: a, z: b})`.
 *
 * @param bool1 - The source formula.
 * @param bool2 - The formula to match by renaming variables.
 * @returns An equivalent formula and a variable mapping when they exist.
 * @see SymPy `sympy.logic.boolalg.bool_map`
 * @example
 * ```ts
 * import { boolMap, ex } from '@symjs/symjs';
 * boolMap(ex`y & ~z`, ex`a & ~b`); // => [y & ~z, {y: a, z: b}]
 * ```
 */
export function boolMap(bool1: BoolLike, bool2: BoolLike): [Expr, ExprMap<Expr>] | false | NoMatchResult {
  const a = simplifyLogic(bool1);
  const b = simplifyLogic(bool2);
  const m = matchBool(a, b);
  if (m === false) return false;
  if (!m || m.size === 0) return NoMatch;
  const sortedMap = new ExprMap<Expr>(ordered([...m.keys()]).map((k) => [k, getOrThrow(m, k)] as const));
  return [a, sortedMap];
}
