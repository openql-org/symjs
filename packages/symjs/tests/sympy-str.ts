// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Prints a result like Python's `str()` of the SymPy result, for the tests generated from
 * SymPy's doctests and unit tests (`*.corpus.test.ts`).
 *
 * Expressions print with symjs's `str`. A JS array stands for a Python list or tuple: `brackets`
 * gives the kind of each array in preorder (`l` list, `t` tuple, `s` set, `f` frozenset; arrays beyond it are lists). A
 * `Map` is a dict, a `Set` a set, `true`/`false` print as `True`/`False`, and the absent results
 * (`'unknown'`, `NoMatch`, `Unsolved`, `null`) as `None`.
 */

import * as sj from '../src';
import { recordEquivalent } from './sympy-equivalent';
import { floatString } from '../src/printing/str';

export { recordCorrectedReference, recordEquivalent } from './sympy-equivalent';

/** The value as an instance of a class (a generated test narrows a broadly typed result to its runtime class). */
export function asInstance<T>(v: unknown, cls: { readonly prototype: T }): T {
  if (!isInstanceOf(v, cls)) throw new TypeError(`asInstance: the value is not an instance of ${String(Reflect.get(cls, 'name'))}`);
  return v;
}

const isInstanceOf = <T>(v: unknown, cls: { readonly prototype: T }): v is T => typeof cls === 'function' && v instanceof cls;

/** The array members of a type (a result typed as an array or an absent result). */
type ItemsOf<T> = [Extract<T, readonly unknown[]>] extends [never] ? readonly unknown[] : Extract<T, readonly unknown[]>;
const isItems = <T>(v: T): v is T & ItemsOf<T> => Array.isArray(v);

/** The map members of a type (a result typed as a map or an absent result). */
type MapOf<T> = [Extract<T, ReadonlyMap<unknown, unknown>>] extends [never] ? ReadonlyMap<unknown, unknown> : Extract<T, ReadonlyMap<unknown, unknown>>;
const isMap = <T>(v: T): v is T & MapOf<T> => v instanceof Map;

/** The value as a map (a generated test narrows a result typed as a map or an absent result). */
export function asMap<T>(v: T): MapOf<T> {
  if (!isMap(v)) throw new TypeError('asMap: the value is not a map');
  return v;
}

/** The value as an array (a generated test narrows a result typed as an array or an absent result). */
export function asItems<T>(v: T): ItemsOf<T> {
  if (!isItems(v)) throw new TypeError('asItems: the value is not an array');
  return v;
}

/** Python math.isclose with its default tolerances for real numeric leaves. */
export function pyIsClose(x: sj.Expr, y: sj.Expr): boolean {
  const a = x.toComplex().re;
  const b = y.toComplex().re;
  return a === b || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b)));
}

/** Items of containers print by their repr where it differs from their str. */
function item(v: unknown, kinds: Kinds): string {
  if (kinds.trimNestedFloats && v instanceof sj.Float) return floatString(v, true);
  if (v instanceof sj.Permutation) return sj.permutationRepr(v);
  if (v instanceof sj.TransitiveSubgroup || v instanceof sj.PrimeIdeal || v instanceof sj.DifferentialExtension) return v.repr();
  if (v instanceof sj.PythonMPQ || v instanceof sj.GaussianElement || v instanceof sj.ModularInteger || v instanceof sj.ANP) return v.repr();
  if (v instanceof sj.DDM || v instanceof sj.SDM) return v.repr();
  return format(v, kinds);
}

class Kinds {
  private next = 0;
  constructor(private readonly kinds: string, readonly trimNestedFloats = false) {}
  take(): string {
    return this.kinds[this.next++] ?? 'l';
  }
}

const symbolName = (s: sj.Expr | undefined): string => (s === undefined ? '' : sj.str(s));

function algebraicPolyElement(v: sj.PolyElement, K: sj.AlgebraicField): string {
  // SymPy prints sparse algebraic coefficients in their ANP representation.
  const terms = v.terms().map(([m, c], i) => {
    const negative = K.isNegative(K.convert(c));
    const monomial = m.flatMap((n, j) => (n === 0 ? [] : [symbolName(v.ring.symbols[j]) + (n === 1 ? '' : `**${n}`)])).join('*');
    const coeff = K.convert(negative && monomial ? sj.neg(c) : c);
    const factor = monomial && coeff.equals(K.one) ? '' : coeff.repr();
    return (i === 0 ? (negative ? '-' : '') : negative ? ' - ' : ' + ') + factor + (factor && monomial ? '*' : '') + monomial;
  });
  return terms.join('') || K.convert(0).repr();
}

function format(v: unknown, kinds: Kinds): string {
  if (v instanceof sj.PolyElement && v.ring.domain instanceof sj.AlgebraicField) return algebraicPolyElement(v, v.ring.domain);
  if (v instanceof sj.Expr) return sj.str(v);
  if (v instanceof sj.AlgebraicNumber) return sj.str(v.asExpr(v.alias));
  if (v === 'unknown' || v === null || v === undefined || sj.isNoMatch(v) || sj.isUnsolved(v)) return 'None';
  if (v instanceof Error) return v.message;
  if (v instanceof sj.ParsedTuple) {
    const items = v.items.map((x) => item(x, kinds));
    return items.length === 1 ? `(${items[0]},)` : `(${items.join(', ')})`;
  }
  if (Array.isArray(v)) {
    const kind = kinds.take();
    const items = v.map((x: unknown) => item(x, kinds));
    if (kind === 'l') return `[${items.join(', ')}]`;
    if (kind === 's') return items.length ? `{${items.join(', ')}}` : 'set()';
    if (kind === 'f') return items.length ? `frozenset({${items.join(', ')}})` : 'frozenset()';
    return items.length === 1 ? `(${items[0]},)` : `(${items.join(', ')})`;
  }
  if (v instanceof Map) return `{${[...v].map(([k, x]) => `${item(k, kinds)}: ${item(x, kinds)}`).join(', ')}}`;
  if (v instanceof Set) return v.size === 0 ? 'set()' : `{${[...v].map((x) => item(x, kinds)).join(', ')}}`;
  if (v === -Infinity) return '-oo';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (typeof v === 'string') return pyStringRepr(v);
  // a function class (expm1, isnan) prints its name, an unapplied predicate (Q.even) its str
  if (typeof v === 'function') {
    const name: unknown = Reflect.get(v, 'functionName');
    if (typeof name === 'string') return name;
    if (typeof Reflect.get(v, 'predicateName') === 'string') return String(v);
  }
  // library objects with their own SymPy-like str (Matrix, Poly, Cycle, DomainMatrix, ...)
  if (typeof v === 'object') {
    const f: unknown = Reflect.get(v, 'toString');
    if (typeof f === 'function' && f !== Object.prototype.toString) {
      const s: unknown = Reflect.apply(f, v, []);
      if (typeof s === 'string') return s;
    }
  }
  throw new TypeError(`sympyStr: no SymPy form for ${Object.prototype.toString.call(v)}`);
}

export function sympyStr(v: unknown, brackets = ''): string {
  return format(v, new Kinds(brackets));
}

/** Formats Expr.as_terms with Python's float coefficients and tuple/list layout. */
export function termsRepr([terms, generators]: ReturnType<typeof sj.asTerms>): string {
  const float = (value: number): string => {
    if (Object.is(value, -0)) return '-0.0';
    const text = String(value);
    return Number.isInteger(value) && !text.includes('e') ? `${text}.0` : text;
  };
  const entries = terms.map(([term, [[real, imag], powers, noncommutative]]) =>
    `(${sympyStr(term)}, ((${float(real)}, ${float(imag)}), ${sympyStr(powers, 't')}, ${sympyStr(noncommutative, 't')}))`);
  return `([${entries.join(', ')}], ${sympyStr(generators, 'l')})`;
}

/** Formats the raw binary components and accuracies as SymPy's evalf tuple. */
export function rawEvalfRepr(value: ReturnType<typeof sj.evalfRaw>): string {
  if (sj.isNoMatch(value)) return 'None';
  const [real, imaginary, realAccuracy, imaginaryAccuracy] = value;
  const part = (component: typeof real): readonly unknown[] | null => {
    if (sj.isNoMatch(component)) return null;
    const mantissa = component.man < 0n ? -component.man : component.man;
    return [component.man < 0n ? 1 : 0, mantissa, component.exp, mantissa.toString(2).length];
  };
  return sympyStr([part(real), part(imaginary), realAccuracy, imaginaryAccuracy], 'ttt');
}

/** The item of a result at an index (a generated test indexes results the way SymPy's tests do). */
export function at<T extends readonly unknown[], I extends number>(items: T, index: I): Exclude<T[I], undefined>;
export function at(items: readonly unknown[], index: number): unknown {
  const v = items[index];
  if (v === undefined) throw new RangeError(`at: no item ${index}`);
  return v;
}

/**
 * The integers of a bitmap: start + i for each bit i that is set (bit i is bit i % 8 of byte i / 8 of the
 * base64 text). A generated test loops over the integers that SymPy's test loops over.
 */
export function integerInputs(start: number, bits: string): number[] {
  const bytes = atob(bits);
  const out: number[] = [];
  for (let byte = 0; byte < bytes.length; byte++) {
    const mask = bytes.charCodeAt(byte);
    for (let bit = 0; bit < 8; bit++) if (mask & (1 << bit)) out.push(start + 8 * byte + bit);
  }
  return out;
}

/** Python's AttributeError on reading an attribute: the property is absent, or reading it throws. */
export function attributeAbsent(v: unknown, name: string): boolean {
  try {
    return Reflect.get(Object(v), name) === undefined;
  } catch {
    return true;
  }
}

/** Python string literal formatting used by repr in containers. */
export function pyStringRepr(value: string): string {
  const quote = value.includes("'") && !value.includes('"') ? '"' : "'";
  const escaped = value.replaceAll('\\', '\\\\').replaceAll(quote, '\\' + quote)
    .replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t');
  return quote + escaped + quote;
}

/** Python's str() of a result: a string is itself, anything else prints like sympyStr. */
export function pyStr(v: unknown, brackets = ''): string {
  return typeof v === 'string' ? v : format(v, new Kinds(brackets, true));
}

/** Python's repr() of a result (strings quoted, domain elements by their repr). */
export function pyRepr(v: unknown, brackets = ''): string {
  return item(v, new Kinds(brackets));
}

/**
 * Python's truth value of a result (`assert f(x)`, `assert not f(x)`): a number is true when nonzero, a
 * container or a set when it has items.
 */
export function pyTruthy(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number' || typeof v === 'bigint') return v !== 0 && v !== 0n;
  if (v instanceof sj.Rational || v instanceof sj.Float) return !v.isZero;
  if (v === sj.EmptySet) return false;
  if (v instanceof sj.FiniteSet || v instanceof sj.TupleNode) return v.args.length > 0;
  if (v instanceof sj.Matrix) return v.rows * v.cols > 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (v instanceof Map || v instanceof Set || v instanceof sj.DictNode) return v.size > 0;
  throw new TypeError(`pyTruthy: no truth value for ${Object.prototype.toString.call(v)}`);
}

/** The items Python iterates in a result (list(...), tuple(...), len(...)). */
export function pyItems(v: unknown): unknown[] {
  if (typeof v === 'string') return Array.from(v);
  if (v instanceof Map) return [...v.keys()];
  // a matrix iterates its entries row by row, a Dict its keys
  if (v instanceof sj.Matrix) return [...v.data];
  if (v instanceof sj.MatrixExpr) return [...v.asExplicit().data];
  if (v instanceof sj.Dict) return [...v.keys()];
  if (typeof v === 'object' && v !== null && Symbol.iterator in v) return [...(v as Iterable<unknown>)];
  throw new TypeError(`pyItems: ${Object.prototype.toString.call(v)} is not iterable`);
}

/** Python's len() of a result. */
export function pyLen(v: unknown): number {
  if (typeof v === 'string' || Array.isArray(v)) return v.length;
  if (v instanceof Map || v instanceof Set) return v.size;
  // Python's len() of an N-dimensional array is the number of its entries; its iteration gives the rows
  if (v instanceof sj.NDimArray) return v.length;
  if (typeof v === 'object' && v !== null && !(Symbol.iterator in v)) {
    const n: unknown = Reflect.get(v, 'length');
    if (typeof n === 'number') return n;
  }
  return pyItems(v).length;
}

/** An integer item as a bigint (Python's sorted() of integers). */
function integerKey(v: unknown): bigint {
  if (v instanceof sj.Rational && v.q === 1n) return v.p;
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isInteger(v)) return BigInt(v);
  throw new TypeError(`pySorted: ${Object.prototype.toString.call(v)} is not an integer`);
}

/** Python's sorted() of a result whose items are all strings or all integers. */
export function pySorted(v: unknown): unknown[] {
  const items = pyItems(v);
  if (items.every((x) => typeof x === 'string')) return items.sort();
  return items.sort((a, b) => {
    const x = integerKey(a);
    const y = integerKey(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

const isScalar = (v: unknown): v is sj.Expr | number | bigint => v instanceof sj.Expr || typeof v === 'number' || typeof v === 'bigint';

/**
 * Python's == of two values: containers item by item, expressions structurally, polynomials and
 * domain elements by their own equality (`eq` or `equals`), numbers by value.
 */
export function pyEquals(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEquals(x, b[i]));
  if (a instanceof Map && b instanceof Map) return a.size === b.size && [...a].every(([k, x]) => [...b].some(([l, y]) => pyEquals(k, l) && pyEquals(x, y)));
  if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every((x) => [...b].some((y) => pyEquals(x, y)));
  if (a instanceof sj.Poly) return (b instanceof sj.Poly || isScalar(b)) && a.eq(b);
  if (a instanceof sj.Expr && b instanceof sj.Expr) return a.equals(b);
  if (a instanceof sj.Expr && !isScalar(b)) return false;
  if (typeof a === 'object' && a !== null) {
    for (const name of ['equals', 'eq']) {
      const m: unknown = Reflect.get(a, name);
      if (typeof m !== 'function') continue;
      const r: unknown = Reflect.apply(m, a, [b]);
      return r === true || (r instanceof sj.Expr && sj.str(r) === 'True');
    }
  }
  if (isScalar(a) && isScalar(b)) return sj.sympify(a).equals(sj.sympify(b));
  return a === b;
}

const pyEqual = pyEquals;

/** Python's set() of a result: its items without repeats, in the order they first appear. */
export function pySet(v: unknown): Set<unknown> {
  const unique: unknown[] = [];
  for (const x of pyItems(v)) if (!unique.some((y) => pyEqual(x, y))) unique.push(x);
  return new Set(unique);
}

/** Python's `item in collection` for a collection that iterates its items. */
export function pyContains(collection: unknown, item: unknown): boolean {
  return pyItems(collection).some((x) => pyEqual(item, x));
}

/** Python's dict() of a result: a map, the terms of a ring element, the rows of a sparse matrix or key and value pairs. */
export function pyDict(v: unknown): Map<unknown, unknown> {
  if (v instanceof sj.PolyElement) return new Map([...v.toDict()].map(([monom, coeff]) => [[...monom], coeff]));
  if (v instanceof sj.SDM) return v.toDod();
  if (v instanceof sj.Dict) return new Map(v.items());
  if (v instanceof Map) return v;
  return new Map(pyItems(v).map((pair) => {
    const items = Array.isArray(pair) ? pair : pair instanceof sj.Expr ? pair.args : [];
    if (items.length !== 2) throw new TypeError('pyDict: an item is not a key and value pair');
    return [items[0], items[1]];
  }));
}

/** The str() of each item of a result ([str(r) for r in result]). */
export function strItems(v: unknown): string[] {
  return pyItems(v).map((x) => pyStr(x));
}

/** Printed text as SymPy's doctest runner compares it: trailing newlines dropped, whitespace normalized on request. */
export function text(s: unknown, normalizeWhitespace = false): string {
  if (typeof s !== 'string') throw new TypeError('expected printed text');
  return normalizeWhitespace ? s.replace(/\s+/g, ' ').trim() : s.replace(/\n+$/, '');
}

function topLevelItems(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s.slice(1, -1)) {
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Set and dict literals at any depth with their items sorted (Python prints them in hash order). */
function normalizeSets(s: string): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '{') {
      out += s[i];
      i++;
      continue;
    }
    let depth = 0;
    let j = i;
    for (; j < s.length; j++) {
      if ('([{'.includes(s.charAt(j))) depth++;
      if (')]}'.includes(s.charAt(j))) depth--;
      if (depth === 0) break;
    }
    out += `{${topLevelItems(s.slice(i, j + 1)).map(normalizeSets).sort().join(', ')}}`;
    i = j + 1;
  }
  return out;
}

/** QQ elements of SymPy's pure Python ground types print as MPQ(p,q). */
const unMPQ = (s: string): string => s.replace(/MPQ\((-?\d+),(\d+)\)/g, (_m, p: string, q: string) => (q === '1' ? p : `${p}/${q}`));
/** Spacing at delimiters, outside quoted strings (SymPy lays out nested matrix reprs on several lines). */
const normalizeLayout = (s: string): string => s.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[^'"]+/g, (part) => (/^["']/.test(part) ? part : part.replace(/\s*([()[\]{},])\s*/g, '$1')));
/** A Python tuple and list of the same items agree (JavaScript has only arrays). */
const asList = (t: string): string => t.replace(/,\)/g, ')').replace(/\(/g, '[').replace(/\)/g, ']');

/** Compares a monomial to the exponent vector in SymPy's tuple or explicit-power representation. */
export function monomialMatches(value: sj.Monomial, expected: string): boolean {
  const tuple = /^(?:Monomial\((\(.*\))\)|(\(.*\)))$/.exec(expected);
  if (tuple) {
    const body = (tuple[1] ?? tuple[2] ?? '').slice(1, -1).trim().replace(/,$/, '');
    if (!body) return value.equals([]);
    const terms = body.split(',').map(term => term.trim());
    return terms.every(term => /^[+-]?\d+$/.test(term)) && value.equals(terms.map(Number));
  }
  const powers = expected.split(/(?<!\*)\*(?!\*)/).map(term => /^[A-Za-z_]\w*\*\*(-?\d+)$/.exec(term));
  return powers.every(term => term !== null) && value.equals(powers.map(term => Number(term?.[1])));
}

/** Compares polynomial coefficients against the reference in its recorded coefficient domain. */
export function printedPolynomialMatches(value: sj.Poly, expected: string): boolean {
  if (!/^(?:Pure)?Poly\(/.test(expected)) return false;
  const [expression, ...fields] = topLevelItems(expected.slice(expected.indexOf('(')));
  if (expression === undefined) return false;
  const domain = fields.find(field => field.startsWith('domain='))?.slice(8, -1);
  try {
    const gens = fields.filter(field => !field.includes('=')).map(field => sj.parse(field));
    const pure = expected.startsWith('PurePoly(');
    const opts = domain === undefined ? {} : { domain };
    const reference = sj.Poly.from(sj.parse(expression), gens, { ...opts, pure });
    if (value.eq(reference)) return true;
    // A pure polynomial's indeterminates are placeholders; its coefficient symbols are preserved.
    return value.pure && gens.length === value.gens.length &&
      sj.Poly.from(value.asExprAt(gens), gens, opts).eq(sj.Poly.from(sj.parse(expression), gens, opts));
  } catch {
    return false;
  }
}

/** Compare number-field coordinates using the library's equality and the actual parent basis. */
export function printedNumberFieldModuleMatches(value: unknown, expected: string): boolean {
  const integers = (text: string): string => text.replace(/-?\d+/g, '"$&"');
  if (value instanceof sj.NumberFieldModuleElement) {
    const match = /^(\[[\d, -]*\])(?:\/(\d+))?$/.exec(expected);
    if (!match) return false;
    try {
      const coordinates = (JSON.parse(integers(at(match, 1))) as string[]).map(BigInt);
      return value.equals(sj.makeModElt(value.module, sj.toCol(coordinates), BigInt(match[2] ?? '1')));
    } catch {
      return false;
    }
  }
  if (value instanceof sj.Submodule) {
    const match = /^Submodule(\[[[\]\d, -]*\])(?:\/(\d+))?$/.exec(expected);
    if (!match) return false;
    try {
      // SymPy prints submodule basis columns as rows.
      const rows = (JSON.parse(integers(at(match, 1))) as string[][])
        .map((row) => row.map((entry) => sj.Rational.of(BigInt(entry))));
      const matrix = rows.length
        ? new sj.DomainMatrix(rows, [rows.length, at(rows, 0).length], sj.ZZ).transpose()
        : sj.DomainMatrix.zeros([value.parent.n, 0], sj.ZZ);
      return value.equals(new sj.Submodule(value.parent, matrix, BigInt(match[2] ?? '1')));
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * The result agrees with SymPy's printed result: the same str(), or the same up to the order of set
 * and dict items, the layout of nested reprs, list or tuple brackets, and MPQ notation.
 */
export function sympyMatches(v: unknown, expected0: string, brackets = ''): boolean {
  const expected = expected0.includes('MPQ(') ? unMPQ(expected0) : expected0;
  const got = expected0.includes('MPQ(') ? unMPQ(sympyStr(v, brackets)) : sympyStr(v, brackets);
  if (got === expected || (expected === 'Interval(-oo, oo)' && got === 'Reals')) return true;
  if (normalizeLayout(got) === normalizeLayout(expected)) return true;
  if (v instanceof sj.Poly && printedPolynomialMatches(v, expected)) return true;
  if (printedNumberFieldModuleMatches(v, expected)) {
    recordEquivalent(got, expected);
    return true;
  }
  if (v instanceof sj.ANP && expected.startsWith('ANP(')) return normalizeLayout(unMPQ(got)) === normalizeLayout(expected);
  if (v instanceof sj.DMPJs && /^DMP_Python\(/.test(expected)) {
    const dense = (text: string): string | undefined => /^DMP_Python\((\[.*\]), (?:ZZ|QQ)\)$/.exec(unMPQ(text))?.[1];
    const reference = dense(expected);
    const actual = dense(got);
    return actual !== undefined && reference !== undefined && normalizeLayout(actual) === normalizeLayout(reference);
  }
  if (v instanceof sj.GroebnerBasis && (expected.startsWith('[') || expected.startsWith('('))) {
    const elements = expected.includes('Poly(') ? v.polys : v.exprs;
    return sympyMatches([...elements], expected, expected.startsWith('[') ? 'l' : 't');
  }
  if (v === -Infinity && expected === '-inf') return true;
  if (got.includes('{') && normalizeSets(got) === normalizeSets(expected)) return true;
  for (const prefix of ["defaultdict(<class 'list'>, ", "defaultdict(<class 'set'>, ", "defaultdict(<class 'int'>, "]) {
    if (expected.startsWith(prefix)) return sympyMatches(v, expected.slice(prefix.length, -1), brackets);
  }
  if ((v instanceof Map || v instanceof Set) && expected.startsWith('{')) {
    const a = topLevelItems(got).sort();
    const b = topLevelItems(expected).sort();
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  // (a matrix inside a list of pairs: both the brackets and the layout of the nested repr differ)
  if (Array.isArray(v)) return asList(got) === asList(expected) || normalizeSets(asList(got)) === normalizeSets(asList(expected)) || asList(normalizeLayout(got)) === asList(normalizeLayout(expected));
  return false;
}
