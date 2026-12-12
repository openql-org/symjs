// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * Mathematical equivalence of a symjs result and SymPy's printed result.
 *
 * Both strings are read back as values (expressions, lists, tuples, sets,
 * dicts, matrices). Expressions are equivalent when they agree at independently sampled
 * points (or simplify(a - b) == 0); collections are compared element-wise
 * (sets and solution lists without regard to order). Solutions with constants
 * of integration (C1, C2, ...) are also equivalent when they are the same family
 * with the constants parametrized differently. A result that is still
 * unevaluated (Integral, Limit, Sum, ...) where SymPy computed a value is
 * never equivalent: "cannot compute" is not the same capability.
 */

import { TestRunner } from 'vitest';
import * as sj from '../src';
import { Expr } from '../src';

declare module 'vitest' {
  interface TaskMeta {
    /** Set when the test passed a comparison by equivalence only (the printed forms differ). */
    sympyEquivalent?: { got: string; expected: string };
    sympyReferenceCorrection?: { got: string; expected: string; reason: string };
  }
}

type V =
  | { t: 'expr'; e: Expr }
  | { t: 'list' | 'tuple' | 'set'; items: V[] }
  | { t: 'dict'; entries: [V, V][] }
  | { t: 'matrix'; rows: V[][] }
  | { t: 'raw'; s: string };

/** Split at top-level commas (outside brackets and quotes). */
function splitTop(s: string, sep = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  let quote = '';
  for (const ch of s) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim());
}

const enclosed = (s: string, open: string, close: string) => {
  if (!s.startsWith(open) || !s.endsWith(close)) return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if ('([{'.includes(s[i]!)) depth++;
    if (')]}'.includes(s[i]!)) depth--;
    if (depth === 0 && i < s.length - 1) return false;
  }
  return true;
};

/** Symbols of the case (with their assumptions), used when reading the printed values. */
let symbolTable: Record<string, Expr> = {};

/** Indexed roots in reference output are algebraic numbers, not undefined functions. */
function indexedRoot(poly: Expr, index: Expr): Expr {
  if (!(index instanceof sj.Rational && index.isInteger)) throw new TypeError('Root index must be an integer');
  return sj.CRootOf(poly, index);
}

function parseValue(s0: string): V {
  const s = s0.trim();
  if (s === 'True' || s === 'False' || s === 'None' || s === 'set()' || s === 'EmptySet') return { t: 'raw', s };
  if (enclosed(s, '[', ']')) return { t: 'list', items: splitTop(s.slice(1, -1)).map(parseValue) };
  if (enclosed(s, '{', '}')) {
    const parts = splitTop(s.slice(1, -1));
    if (parts.length && parts.every((p) => splitTop(p, ':').length === 2)) {
      return { t: 'dict', entries: parts.map((p) => splitTop(p, ':').map(parseValue) as [V, V]) };
    }
    return { t: 'set', items: parts.map(parseValue) };
  }
  if (enclosed(s, '(', ')')) {
    const parts = splitTop(s.slice(1, -1));
    if (parts.length === 0 || parts.length > 1 || s.slice(1, -1).trim().endsWith(',')) return { t: 'tuple', items: parts.map(parseValue) };
  }
  if (s.startsWith('Matrix(') && enclosed(s.slice(6), '(', ')')) {
    const inner = parseValue(s.slice(7, -1));
    if (inner.t === 'list' && inner.items.every((r) => r.t === 'list')) {
      return { t: 'matrix', rows: inner.items.map((r) => (r as { items: V[] }).items) };
    }
  }
  // an unevaluated product of an explicit matrix and a scalar (MatMul): the matrix of the scaled entries
  const scaled = /^(Matrix\(\[[\s\S]*\]\))\*(.+)$/.exec(s);
  if (scaled) {
    const matrix = parseValue(scaled[1] ?? '');
    const scalar = parseValue(`1*${scaled[2] ?? ''}`);
    if (matrix.t === 'matrix' && scalar.t === 'expr') {
      return { t: 'matrix', rows: matrix.rows.map((row) => row.map((v): V => (v.t === 'expr' ? { t: 'expr', e: sj.mul(scalar.e, v.e) } : v))) };
    }
  }
  try {
    return { t: 'expr', e: sj.parse(s, { symbols: symbolTable, locals: { CRootOf: indexedRoot, ComplexRootOf: indexedRoot } }) };
  } catch {
    return { t: 'raw', s };
  }
}

const UNEVALUATED = ['Integral', 'Limit', 'Sum', 'Product', 'Derivative', 'Subs', 'RootSum'];

function hasUnevaluated(s: string): Set<string> {
  return new Set(UNEVALUATED.filter((n) => s.includes(`${n}(`)));
}

/**
 * Test values respecting the assumptions: integers for integer symbols,
 * positive/negative/real numbers for such symbols and complex numbers
 * otherwise (so that e.g. Abs(x) and x are told apart).
 */
function trialValue(s: sj.Sym, k: number): Expr {
  // Each symbol has an independent deterministic stream. Name length alone
  // correlated x and y and incorrectly certified x-y == 0.
  let seed = 2166136261;
  for (const ch of `${s.key}:${k}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  // the derived facts (a prime is a positive integer, an even number an integer, ...)
  const facts = sj.assumptions(s);
  const a = { ...s.assumptions, ...Object.fromEntries(facts) } as Record<string, boolean | undefined>;
  const magnitude = 1 + seed % 97;
  const sign = (seed & 256) === 0 ? -1 : 1;
  if (a['prime']) return sj.Rational.of([2, 3, 5, 7, 11, 13, 17, 19, 23, 29][seed % 10] ?? 2);
  if (a['integer']) {
    const parity = (n: number): number => (a['even'] && n % 2 !== 0) || (a['odd'] && n % 2 === 0) ? n + 1 : n;
    if (a['positive'] || a['nonnegative']) return sj.Rational.of(parity(magnitude));
    if (a['negative'] || a['nonpositive']) return sj.Rational.of(-parity(magnitude));
    return sj.Rational.of(sign * parity(magnitude));
  }
  const real = sj.Rational.of(magnitude, 37);
  if (a['positive'] || a['nonnegative']) return real;
  if (a['negative'] || a['nonpositive']) return sj.mul(-1, real);
  // Supplement complex samples with real points in the domain of inequalities.
  if (a['real'] || (k >= 4 && a['real'] !== false && a['imaginary'] !== true && a['extended_real'] !== false && a['extendedReal'] !== false)) return sj.mul(sign, real);
  return sj.add(sj.mul(sign, real), sj.mul(sj.Rational.of(1 + (seed >>> 16) % 89, 41), sj.I));
}

function numericValue(e: Expr, replacements: [Expr, Expr][]): sj.ComplexValue | undefined {
  try {
    const v = sj.evalf(sj.xreplace(e, replacements), 20);
    const c = v.toComplex();
    if (!Number.isFinite(c.re) || !Number.isFinite(c.im)) return undefined;
    return c;
  } catch {
    return undefined;
  }
}

function exprEquivalent(a: Expr, b: Expr): boolean {
  if (a.key === b.key) return true;
  const symbols = new Map([...sj.freeSymbols(a), ...sj.freeSymbols(b)].filter((s) => s instanceof sj.Sym).map((s) => [s.key, s]));
  // Closed algebraic numbers have no independent substitution points. Repeating
  // the same high-precision root evaluation provides no additional evidence.
  // (Max and Min compare their arguments: they take real points as inequalities do)
  const hasOrdering = (e: Expr): boolean =>
    (e instanceof sj.Rel && e.op !== 'Eq' && e.op !== 'Ne') || (e instanceof sj.Fn && (e.name === 'Max' || e.name === 'Min')) || e.args.some(hasOrdering);
  const trials = symbols.size === 0 ? 1 : hasOrdering(a) || hasOrdering(b) ? 8 : 4;
  let agree = 0;
  for (let k = 0; k < trials; k++) {
    const replacements: [Expr, Expr][] = [...symbols.values()].map((s) => [s, trialValue(s, k)]);
    const x = numericValue(a, replacements);
    const y = numericValue(b, replacements);
    if (!x || !y) continue;
    const scale = Math.max(1, Math.hypot(x.re, x.im), Math.hypot(y.re, y.im));
    if (Math.hypot(x.re - y.re, x.im - y.im) > 1e-9 * scale) return false;
    agree++;
  }
  if (agree >= Math.min(2, trials)) return true;
  try {
    // Booleans are not numbers: two conditions agree when they simplify to the same one
    const isBoolean = (e: Expr): boolean => e.kind === 'Bool' || e.kind === 'BoolOp' || e.kind === 'Rel';
    if (isBoolean(a) || isBoolean(b)) return isBoolean(a) && isBoolean(b) && sj.simplify(a).key === sj.simplify(b).key;
    const d = sj.simplify(sj.add(a, sj.mul(-1, b)));
    return d instanceof sj.Rational && d.isZero;
  } catch {
    return false;
  }
}

function valueEquivalent(a: V, b: V, unorderedLists = false): boolean {
  if (a.t === 'raw' || b.t === 'raw') return a.t === 'raw' && b.t === 'raw' && a.s === b.s;
  if (a.t === 'expr' && b.t === 'expr') {
    if (a.e instanceof sj.Rel && b.e instanceof sj.Rel) {
      if (a.e.op !== b.e.op) return false;
      return (
        (exprEquivalent(a.e.lhs, b.e.lhs) && exprEquivalent(a.e.rhs, b.e.rhs)) ||
        exprEquivalent(sj.add(a.e.lhs, sj.mul(-1, a.e.rhs)), sj.add(b.e.lhs, sj.mul(-1, b.e.rhs)))
      );
    }
    return exprEquivalent(a.e, b.e);
  }
  if (a.t === 'matrix' && b.t === 'matrix') {
    return a.rows.length === b.rows.length && a.rows.every((r, i) => r.length === b.rows[i]!.length && r.every((v, j) => valueEquivalent(v, b.rows[i]![j]!)));
  }
  if (a.t === 'tuple' && b.t === 'tuple') return a.items.length === b.items.length && a.items.every((v, i) => valueEquivalent(v, b.items[i]!));
  // JavaScript has only arrays: a list and a tuple of the same items agree (as in the exact comparison)
  if ((a.t === 'tuple' && b.t === 'list') || (a.t === 'list' && b.t === 'tuple')) return a.items.length === b.items.length && a.items.every((v, i) => valueEquivalent(v, b.items[i]!));
  if (a.t === 'list' && b.t === 'list') {
    return unorderedLists ? unorderedEquivalent(a.items, b.items) : a.items.length === b.items.length && a.items.every((v, i) => valueEquivalent(v, b.items[i]!));
  }
  if (a.t === 'set' && b.t === 'set') return unorderedEquivalent(a.items, b.items);
  if (a.t === 'dict' && b.t === 'dict') {
    if (a.entries.length !== b.entries.length) return false;
    return a.entries.every(([k, v]) => b.entries.some(([k2, v2]) => valueEquivalent(k, k2) && valueEquivalent(v, v2)));
  }
  return false;
}

/** The integration constants (C1, C2, ...) in expressions: symbols of that name that the test does not declare. */
function integrationConstants(es: readonly Expr[]): sj.Sym[] {
  const found = new Map<string, sj.Sym>();
  for (const e of es) {
    for (const s of sj.freeSymbols(e)) if (s instanceof sj.Sym && /^C\d+$/.test(s.name) && !(s.name in symbolTable)) found.set(s.name, s);
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The expressions two values of the same shape hold at the same places (the right sides of equations of the same left side). */
function alignedPairs(a: V, b: V): [Expr, Expr][] | undefined {
  if (a.t === 'expr' && b.t === 'expr') {
    if (!(a.e instanceof sj.Rel) && !(b.e instanceof sj.Rel)) return [[a.e, b.e]];
    if (!(a.e instanceof sj.Rel && b.e instanceof sj.Rel) || a.e.op !== b.e.op || a.e.lhs.key !== b.e.lhs.key) return undefined;
    return [[a.e.rhs, b.e.rhs]];
  }
  if ((a.t === 'list' || a.t === 'tuple') && (b.t === 'list' || b.t === 'tuple') && a.items.length === b.items.length) {
    const parts = a.items.map((v, i) => alignedPairs(v, b.items[i]!));
    return parts.every((x) => x !== undefined) ? parts.flat() : undefined;
  }
  return undefined;
}

/** Solve the linear system A d = y (Gaussian elimination with partial pivoting); undefined for a singular matrix. */
function solveLinear(A: number[][], y: number[]): number[] | undefined {
  const n = y.length;
  const M = A.map((row, i) => [...row, y[i]!]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[pivot]![c]!)) pivot = r;
    if (!(Math.abs(M[pivot]![c]!) > 1e-300)) return undefined;
    [M[c], M[pivot]] = [M[pivot]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

/** Minimize the sum of squares of the residuals from a starting point (Levenberg-Marquardt); the point reached. */
function leastSquares(residual: (u: number[]) => number[] | undefined, start: number[]): { u: number[]; r: number[] } | undefined {
  const norm = (r: number[]): number => r.reduce((t, x) => t + x * x, 0);
  let u = start;
  let r = residual(u);
  if (r === undefined) return undefined;
  let lambda = 1e-3;
  for (let iteration = 0; iteration < 40 && norm(r) > 1e-24 && lambda < 1e8; iteration++) {
    const base = r;
    const columns: number[][] = [];
    for (let k = 0; k < u.length; k++) {
      const h = 1e-7 * (1 + Math.abs(u[k]!));
      const shifted = residual(u.map((y, i) => (i === k ? y + h : y)));
      if (shifted === undefined) return { u, r };
      columns.push(shifted.map((v, i) => (v - base[i]!) / h));
    }
    const A = columns.map((ci, i) => columns.map((cj, j) => ci.reduce((t, x, k) => t + x * cj[k]!, 0) * (i === j ? 1 + lambda : 1)));
    const d = solveLinear(A, columns.map((ci) => -ci.reduce((t, x, k) => t + x * base[k]!, 0)));
    const next = d?.map((x, i) => u[i]! + x);
    const rNext = next === undefined ? undefined : residual(next);
    if (next === undefined || rNext === undefined || !(norm(rNext) < norm(base))) lambda *= 10;
    else {
      u = next;
      r = rNext;
      lambda /= 10;
    }
  }
  return { u, r };
}

/**
 * The same family of functions with other integration constants: for values of the constants of `got` there are
 * values of the constants of `expected` (found from sample points of the other symbols) with which both agree at
 * further sample points. Both must have the same number of constants.
 */
function reparametrized(got: V, expected: V): boolean {
  const pairs = alignedPairs(got, expected);
  if (pairs === undefined || !pairs.length) return false;
  const gotConstants = integrationConstants(pairs.map(([g]) => g));
  const constants = integrationConstants(pairs.map(([, e]) => e));
  const n = constants.length;
  if (n === 0 || gotConstants.length !== n) return false;
  const isConstant = new Set([...gotConstants, ...constants].map((c) => c.key));
  const variables = [...new Map(pairs.flatMap(([g, e]) => [...sj.freeSymbols(g), ...sj.freeSymbols(e)]).filter((v) => !isConstant.has(v.key)).map((v) => [v.key, v])).values()];
  const point = (i: number): [Expr, Expr][] => variables.map((v, k): [Expr, Expr] => [v, sj.Rational.of(13 + 7 * i + 3 * k, 10 + k)]);
  const fit = Array.from({ length: n + 2 }, (_, i) => point(i));
  const check = Array.from({ length: 3 }, (_, i) => point(n + 2 + i));
  const complex = (re: number, im: number): Expr => sj.add(new sj.Float(re), sj.mul(new sj.Float(im), sj.I));
  for (let trial = 0; trial < 2; trial++) {
    const values = gotConstants.map((_, k) => (3 + 2 * k + 5 * trial) / (7 + 4 * k));
    const chosen = gotConstants.map((c, k): [Expr, Expr] => [c, new sj.Float(values[k]!)]);
    const targets = (points: [Expr, Expr][][]): (sj.ComplexValue | undefined)[] => points.flatMap((p) => pairs.map(([g]) => numericValue(g, [...p, ...chosen])));
    const residualAt = (points: [Expr, Expr][][], target: (sj.ComplexValue | undefined)[]) => (u: number[]): number[] | undefined => {
      const at = constants.map((c, k): [Expr, Expr] => [c, complex(u[2 * k]!, u[2 * k + 1]!)]);
      const out: number[] = [];
      let i = 0;
      for (const p of points) {
        for (const [, e] of pairs) {
          const v = numericValue(e, [...p, ...at]);
          const t = target[i++];
          if (v === undefined || t === undefined) return undefined;
          const scale = 1 + Math.hypot(t.re, t.im);
          out.push((v.re - t.re) / scale, (v.im - t.im) / scale);
        }
      }
      return out;
    };
    const fitResidual = residualAt(fit, targets(fit));
    const checkResidual = residualAt(check, targets(check));
    // starting points: the chosen values (in each order), simple functions of them and complex points
    const forms: ((x: number) => number)[] = [(x) => x, (x) => 2 * x, (x) => x / 2, (x) => -x, (x) => 4 * x, (x) => x / 4, (x) => 1 / x, (x) => 1 + 1 / x, (x) => x + 1, (x) => x - 1];
    const starts = [
      ...forms.flatMap((f) => [values.map(f), [...values].reverse().map(f)]).map((xs) => xs.flatMap((x) => [x, 0])),
      ...Array.from({ length: 8 }, (_, s) => constants.flatMap((_, k) => [Math.sin(1 + 3 * s + k) * (1 + s), Math.cos(2 + 5 * s + 3 * k) * (s % 2)])),
    ];
    const small = (r: number[] | undefined, tolerance: number): boolean => r !== undefined && r.every((x) => Math.abs(x) < tolerance);
    const distinct = [...new Map(starts.map((start) => [start.join(','), start])).values()];
    const found = distinct.some((start) => {
      const reached = leastSquares(fitResidual, start);
      return reached !== undefined && small(reached.r, 1e-8) && small(checkResidual(reached.u), 1e-6);
    });
    if (!found) return false;
  }
  return true;
}

/** Solutions with integration constants: the same families (each solution with its own constants, in any order). */
function solutionsEquivalent(got: V, expected: V): boolean {
  // a list of solutions that are lists themselves (the solutions of a system): each with its own constants
  const several = got.t === 'list' && got.items.length > 0 && got.items.every((v) => v.t === 'list');
  if (!several) return reparametrized(got, expected);
  if (got.t !== 'list' || expected.t !== 'list' || got.items.length !== expected.items.length) return false;
  const used = new Set<number>();
  return got.items.every((g) => {
    const j = expected.items.findIndex((e, i) => !used.has(i) && (valueEquivalent(g, e) || reparametrized(g, e)));
    if (j >= 0) used.add(j);
    return j >= 0;
  });
}

function unorderedEquivalent(xs: V[], ys: V[]): boolean {
  if (xs.length !== ys.length) return false;
  const used = new Set<number>();
  for (const x of xs) {
    const j = ys.findIndex((y, i) => !used.has(i) && valueEquivalent(x, y));
    if (j < 0) return false;
    used.add(j);
  }
  return true;
}

/** Is the symjs result (printed) mathematically the same as SymPy's printed result? */
/**
 * Functions whose capability is the form of the result (simplification and
 * rewriting): an equal value is not enough, the result must have been
 * transformed (not the input returned unchanged) and be no more complex
 * than SymPy's.
 */
const FORM_FUNCTIONS = new Set([
  'simplify', 'trigsimp', 'nsimplify', 'sqrtdenest', 'radsimp', 'ratsimp', 'factor', 'cancel', 'collect', 'rcollect',
  'together', 'apart', 'expand', 'expand_mul', 'expand_log', 'expand_power_exp', 'expand_power_base', 'expand_trig',
  'expand_complex', 'expand_multinomial', 'expand_func', 'powsimp', 'powdenest', 'logcombine', 'factor_terms', 'gcd_terms',
  'besselsimp', 'exptrigsimp', 'combsimp', 'gammasimp', 'hyperexpand', 'horner', 'signsimp', 'separatevars',
  '.simplify', '.expand', '.factor', '.cancel', '.together', '.apart', '.trigsimp', '.rewrite', '.powsimp', '.radsimp', '.nsimplify',
]);

export type EquivalenceOptions = { fn?: string; input?: string; ray?: 1 | -1 };

/** Bound variables of ConditionSet, ImageSet and Lambda renamed canonically (alpha-equivalence). */
function renameBound(s: string): string {
  let out = s;
  let k = 0;
  for (const m of [...s.matchAll(/(?:ConditionSet|Lambda)\(\(?(_?[A-Za-z]\w*)/g)]) {
    const v = m[1]!;
    out = out.replace(new RegExp(`(?<![\\w.])${v.replace(/[$]/g, '\\$')}(?![\\w(])`, 'g'), `_bound${k++}`);
  }
  return out;
}

export function equivalent(got: string, expected: string, symbols: readonly sj.Sym[] = [], opts: EquivalenceOptions = {}): boolean {
  if (got === expected) return true;
  const result = equivalentForm(got, expected, symbols, opts);
  if (result) recordEquivalent(got, expected);
  return result;
}

/** Record an equivalent result with a different printed representation for the corpus report. */
export function recordEquivalent(got: string, expected: string): void {
  const test = TestRunner.getCurrentTest();
  if (test !== undefined && test.meta.sympyEquivalent === undefined) test.meta.sympyEquivalent = { got, expected };
}

/** Record a passed mathematical check against a documented correction to the extracted reference. */
export function recordCorrectedReference(got: string, expected: string, reason: string): void {
  const test = TestRunner.getCurrentTest();
  if (test !== undefined) test.meta.sympyReferenceCorrection = { got, expected, reason };
}

function equivalentForm(got: string, expected: string, symbols: readonly sj.Sym[], opts: EquivalenceOptions): boolean {
  if (/ConditionSet|Lambda\(/.test(expected) && renameBound(got) === renameBound(expected)) return true;
  if (opts.fn && FORM_FUNCTIONS.has(opts.fn)) {
    // the input came back unchanged: compatible only when SymPy's result is that same expression
    // (printed otherwise: an unevaluated Pow(E, x) is E**x in SymPy and exp(x) here)
    if (opts.input !== undefined && got === opts.input) {
      try {
        symbolTable = Object.fromEntries(symbols.filter((s) => !(s instanceof sj.Dummy)).map((s) => [s.name, s]));
        const g = parseValue(got);
        const e = parseValue(expected);
        return g.t === 'expr' && e.t === 'expr' && g.e.key === e.e.key;
      } catch {
        return false;
      }
    }
    try {
      symbolTable = Object.fromEntries(symbols.filter((s) => !(s instanceof sj.Dummy)).map((s) => [s.name, s]));
      const g = parseValue(got);
      const e = parseValue(expected);
      if (g.t === 'expr' && e.t === 'expr' && sj.countOps(g.e) > sj.countOps(e.e)) {
        // A reciprocal rational base adds a printed division compared to a power with a negative exponent.
        if (opts.fn === '.simplify' && /\(1\/\d+\)\*\*/.test(got) && sj.powsimp(g.e).equals(sj.powsimp(e.e))) return true;
        return false;
      }
    } catch {
      return false;
    }
  }
  symbolTable = Object.fromEntries(symbols.filter((s) => !(s instanceof sj.Dummy)).map((s) => [s.name, s]));
  // an unevaluated object where SymPy has a value (or the other way round) is a different capability
  const ug = hasUnevaluated(got);
  const ue = hasUnevaluated(expected);
  if ([...ug].some((n) => !ue.has(n))) return false;
  // printed object addresses and other non-values cannot be compared
  if (expected.includes(' object at 0x')) return false;
  // reading back a factorial of a huge integer would evaluate it (Mod(factorial(10**9), p) stays unevaluated)
  if (/\b(?:factorial2?|subfactorial|binomial)\(\d{7,}/.test(got)) return false;
  try {
    const g = parseValue(got);
    const e = parseValue(expected);
    if ((opts.fn === '.nseries' || opts.fn === '.truncate') && g.t === 'expr' && e.t === 'expr') {
      const terms = (value: Expr): readonly Expr[] => value instanceof sj.Add ? value.args : [value];
      const left = terms(g.e);
      const right = terms(e.e);
      const leftOrder = left.filter((value) => value instanceof sj.Order);
      const rightOrder = right.filter((value) => value instanceof sj.Order);
      if (leftOrder.length || rightOrder.length) {
        if (leftOrder.length !== 1 || rightOrder.length !== 1 || !leftOrder[0]?.equals(rightOrder[0])) return false;
        const polynomial = (values: readonly Expr[]): Expr => sj.expand(sj.add(...values.filter((value) => !(value instanceof sj.Order))));
        const actual = polynomial(left);
        const reference = polynomial(right);
        if (opts.ray !== undefined) {
          const variable = symbols.find((s) => leftOrder[0]?.has(s));
          if (variable === undefined) return false;
          const radius = new sj.Dummy('radius', { positive: true });
          const logarithm = new sj.Dummy('logRadius');
          const squared = sj.pow(radius, 2);
          const coordinate = sj.mul(opts.ray, squared);
          const onRay = (e: Expr) => {
            const positiveLog = sj.log(squared);
            const negativeLog = sj.log(sj.mul(-1, squared));
            return sj.xreplace(sj.subs(e, [[variable, coordinate]]), [
              [positiveLog, sj.mul(2, logarithm)],
              [sj.log(radius), logarithm],
              [negativeLog, sj.add(sj.mul(2, logarithm), sj.mul(sj.I, sj.pi))],
            ]);
          };
          // A squared positive radius resolves half powers. Compare each
          // coefficient independently, including the constant branch value.
          const residual = sj.expand(onRay(actual).sub(onRay(reference)));
          return sj.Poly.from(residual, [radius, logarithm]).coeffs().every((c) => exprEquivalent(c, sj.S.Zero));
        }
        return opts.fn === '.truncate' ? exprEquivalent(actual, reference) : actual.equals(reference);
      }
    }
    if (valueEquivalent(g, e, ['solve', 'roots', 'solve_poly_system'].includes(opts.fn ?? ''))) return true;
    // solutions of differential equations: the constants of integration may be parametrized differently
    return /\bC\d+\b/.test(got) && /\bC\d+\b/.test(expected) && solutionsEquivalent(g, e);
  } catch {
    return false;
  }
}
