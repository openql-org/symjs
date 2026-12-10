// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Converts the SymPy doctest and unit-test corpora into symjs tests written with the public API
 * (`packages/symjs/tests/<path>.corpus.test.ts`).
 *
 * Each case is replayed through the harness with the symjs entry points wrapped (trace.ts); the
 * public-API calls it made are printed as the test's code (program.ts) and the assertion compares
 * the result with SymPy's printed output. Every case becomes one test:
 * - `it` when symjs gives SymPy's result,
 * - `it.fails` when the case is written with the public API but symjs does not give SymPy's result yet,
 * - `it.todo` when the case cannot be written with the public API (yet), with its SymPy source.
 * `UPDATE_CORPUS_TESTS=1` writes the files of the shard `CORPUS_SHARD=i/n` and, in `CORPUS_PART`, their
 * case line ranges; `bun run corpus:generate` (generate.ts) runs the shards, type-checks the files and
 * records the cases that do not type-check (type-errors.json, narrowed.json) and the cases whose
 * generated test disagrees with the replay (unreproduced.json) or does not finish (hangs.json); the next
 * round writes those as `it.todo`. Without UPDATE_CORPUS_TESTS the run only prints the tally: `ONLY=<module substring>`
 * selects cases and `SHOW=<n>` prints the first n tests of the first selected file; `TODOS=<path>` writes the cases that are not passing tests and `PROBE=1` writes the selected cases as `<path>.probe.test.ts` files
 * (`PROBE=<path>` also writes their line ranges, and `CORPUS_LISTS=<path>` reads the records from one file).
 * `CORPUS_OUTPUT=<regex>` filters destination paths while keeping all cases for each selected file.
 */

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { readCases } from '../corpus';
import { sumOfSquares } from '../../../packages/symjs/tests/sympy-checks';
import type { Tree } from '../harness';
import type { Expr } from '../../../packages/symjs/src';
import { indexNames, type ResultOf } from './program';
import { simplifyFixture } from './simplify-fixtures';
import { matrixExpressionFixture } from './matrix-expression-fixtures';
import { functionsFixture } from './functions-fixtures';
import { coreValueFixture } from './core-value-fixtures';
import { coreCodegenFixture } from './core-codegen-fixtures';
import { corePhysicsArgsFixture } from './core-physics-args-fixtures';
import { evalfFixture } from './evalf-fixtures';
import { integralFixture } from './integral-fixtures';
import { integralTransformFixture } from './integral-transform-fixtures';
import { matrixFixture } from './matrix-fixtures';
import { specialFunctionsFixture } from './special-functions-fixtures';
import { seriesFixture } from './series-fixtures';
import { plottingFixture } from './plotting-fixtures';
import { westerCheck } from '../../../packages/symjs/tests/wester-checks';
import { utilitiesFixture } from './utilities-fixtures';
import { coreFixture } from './core-fixtures';
import { corePriorityFixture } from './core-priority-fixtures';
import { rdeFixture } from './rde-fixtures';
import { polysFixture } from './polys-fixtures';
import { solverFixture } from './solver-fixtures';
import type { Node as TraceNode } from './trace';

vi.mock('../../../packages/symjs/src', async (orig) => (await import('./trace')).traceModule(await orig(), 'index'));
vi.mock('../../../packages/symjs/src/diffgeom', async (orig) => (await import('./trace')).traceModule(await orig(), 'diffgeom'));
vi.mock('../../../packages/symjs/src/parsing', async (orig) => (await import('./trace')).traceModule(await orig(), 'parsing'));
vi.mock('../../../packages/symjs/src/categories', async (orig) => (await import('./trace')).traceModule(await orig(), 'categories'));
vi.mock(import('../../../packages/symjs/src/combinatorics/generators'), async (orig) => {
  const actual = await orig();
  const { traceModule } = await import('./trace');
  return { ...actual, ...traceModule({ rubik: actual.rubik }, 'combinatorics/generators') };
});
vi.mock('../../../packages/symjs/src/plotting', async (orig) => (await import('./trace')).traceModule(await orig(), 'plotting'));
// the helper functions of SymPy's test modules: a generated test calls them as the replay does
vi.mock('../../../packages/physics-quantum/src', async (orig) => (await import('./trace')).traceModule(await orig(), 'quantum'));
vi.mock('../../../packages/symjs/tests/sympy-checks', async (orig) => (await import('./trace')).traceModule(await orig(), 'checks'));

interface CorpusCase {
  module: string;
  fn: string;
  src: string;
  expected: string;
  test?: string;
  line?: number;
  op?: string;
  /** `assert f(x)` / `assert not f(x)`: the kind of truth value Python takes. */
  truthTest?: string;
  singleton?: string;
  raises?: string;
  divideError?: boolean;
  identityInput?: [number | 'self', number?];
  post?: string;
  text?: boolean;
  pick?: number | number[];
  iteratorItem?: number;
  pyFormat?: string;
  brackets?: string;
  textOperands?: string[];
  mutatedArgument?: number;
  selfAfter?: string;
  category?: string;
  comparisonTree?: Tree;
  fieldResult?: Tree[];
  memberChoices?: Tree[];
  memberCall?: { fn: string; args?: Tree[]; kwargs?: Record<string, unknown>; self?: Tree };
  orderRelation?: '__lt__' | '__gt__' | '__le__' | '__ge__';
  orderBound?: Tree;
  ws?: boolean;
  unsupportedArg?: string;
  integerInputs?: { start: number; bits: string; position?: number };
  expectedOperand?: Tree;
  self?: Tree;
  args?: Tree[];
  kwargs?: Record<string, unknown>;
  resultOperations?: { fn: string; args?: Tree[]; kwargs?: Record<string, unknown> }[];
  sparseExpected?: Tree;
  tensorData?: [Tree, Tree][];
}

type Kind = 'pass' | 'fails' | 'todo';

interface Generated {
  id: string;
  /** describe block: the SymPy source of the cases */
  group: string;
  name: string;
  kind: Kind;
  body: string[];
  /** for it.todo: why the case is not written with the public API */
  reason?: string;
  /** the body lines are written as they are, indentation included (a multi-line string literal keeps its lines) */
  verbatim?: boolean;
  src: string;
  expected: string;
  imports: Map<string, Set<string>>;
  helpers: Set<string>;
}

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SRC = `${ROOT}packages/symjs/src/`;
const TESTS = `${ROOT}packages/symjs/tests/`;
const TYPE_ERRORS = `${ROOT}tools/sympy-corpus/totests/type-errors.json`;
const UNREPRODUCED = `${ROOT}tools/sympy-corpus/totests/unreproduced.json`;
const NARROWED = `${ROOT}tools/sympy-corpus/totests/narrowed.json`;
const HANGS = `${ROOT}tools/sympy-corpus/totests/hangs.json`;
interface Handwritten {
  /** imports by module key, as in Generated.imports */
  imports: Record<string, string[]>;
  /** names imported from sympy-str */
  helpers: string[];
}
/**
 * Tests written by hand for cases the conversion does not write, keyed by case id (the body: the lines inside the
 * it block as they are written), and the helper statements of a test file that they use, keyed by the file (as the
 * keys of the generated files), written after the imports.
 */
const HANDWRITTEN = JSON.parse(readFileSync(`${ROOT}tools/sympy-corpus/totests/handwritten-tests.json`, 'utf8')) as {
  files: Record<string, Handwritten & { lines: string[] }>;
  tests: (Handwritten & { id: string; body: string[] })[];
};
const HEADER = 'Generated by tools/sympy-corpus/totests from the SymPy corpora; do not edit.';
const MODULE_PATHS: Readonly<Record<string, string>> = { index: '', diffgeom: '/diffgeom', parsing: '/parsing', categories: '/categories', plotting: '/plotting' };

const INVENTORY = new Map((JSON.parse(readFileSync(`${ROOT}tools/sympy-reference/scope-inventory.json`, 'utf8')) as { modules: { module: string; sources?: string[] }[] }).modules.map((m) => [m.module, m.sources ?? []]));

/** The symjs source file that ports a SymPy module (the first source of the scope inventory). */
/** The file exists with this exact name (the file system may ignore case). */
function exists(path: string): boolean {
  const slash = path.lastIndexOf('/');
  const dir = path.slice(0, slash + 1);
  return existsSync(path) && readdirSync(dir).includes(path.slice(slash + 1));
}

function sourcePath(module: string): string | undefined {
  const first = INVENTORY.get(module)?.[0];
  if (first !== undefined && exists(`${SRC}${first}`)) return first.replace(/\.ts$/, '');
  const parts = module.replace(/^sympy\./, '').split('.');
  const name = (parts.pop() ?? '').replace(/^_+/, '').replace(/_/g, '');
  const path = [...parts, name].join('/');
  return exists(`${SRC}${path}.ts`) ? path : undefined;
}

/** The test file of a case: doctests by their module, unit tests by the module they test (else their package). */
function testFile(c: CorpusCase): string | undefined {
  const m = /^(sympy(?:\.\w+)*)\.tests\.test_(\w+)$/.exec(c.module);
  if (!m) return sourcePath(c.module);
  return sourcePath(`${m[1]}.${m[2]}`) ?? sourcePath(m[1]!) ?? sourcePath(`${m[1]}.${m[1]!.split('.').pop()}`);
}

/** A test should run in under 2 seconds; the recorded replay is slower than the generated test. */
const SLOW_SECONDS = 4;
/** A serialized case larger than this (a huge matrix or expression) is not written as a test. */
const MAX_CASE_CHARS = 200_000;
/** A test checks at most this many library results that the replay tested on its way to the result. */
const MAX_REPLAY_CHECKS = 50;

/** Python exceptions and the JS errors symjs throws for them. */
/** Python's built-in exceptions as the JavaScript errors symjs throws for them (Exception: any error). */
const RAISES: Readonly<Record<string, string>> = {
  ValueError: 'RangeError', ZeroDivisionError: 'RangeError', IndexError: 'RangeError', KeyError: 'RangeError',
  PolyNonlinearError: 'NonlinearError',
  AttributeError: 'TypeError', AssertionError: 'TypeError', TokenError: 'SyntaxError', Exception: 'Error',
};

const caseId = (c: CorpusCase): string => `${c.module}:${c.test ?? ''}:${c.line ?? ''} #${createHash('sha256').update(JSON.stringify(c)).digest('hex').slice(0, 20)}`;

it('converts the corpora', async () => {
  for (const name of Object.keys(await import('../../../packages/symjs/src'))) indexNames.add(name);
  const H = await import('../harness');
  const T = await import('../unittest-harness');
  const tr = await import('./trace');
  const P = await import('./program');
  const helpers = await import('../../../packages/symjs/tests/sympy-str');
  const { equivalent } = await import('../../../packages/symjs/tests/sympy-equivalent');
  /** The printed input the equivalence check compares against (a form function returning its input is not a result). */
  const inputOf = (c: CorpusCase): string | undefined => tr.quiet(() => {
    const t = (c as { self?: unknown; args?: unknown[] }).self ?? (c as { args?: unknown[] }).args?.[0];
    if (t === undefined) return undefined;
    try {
      return H.fmt(H.deserialize(t as never));
    } catch {
      return undefined;
    }
  });
  const sj = await import('../../../packages/symjs/src');
  const parsingModule = await import('../../../packages/symjs/src/parsing');
  const ERROR_HOMES: readonly (readonly [string, object])[] = [['index', sj], ['parsing', parsingModule]];
  /** The exported classes of the root entry point by their prototypes. */
  const exportedClasses = new Map<object, string>();
  for (const [name, v] of Object.entries(sj)) {
    if (typeof v !== 'function') continue;
    const proto: unknown = Reflect.get(v, 'prototype');
    if (typeof proto !== 'object' || proto === null) continue;
    // a class, or a callable class (Mul) whose prototype is its class's; an alias (RealNumber) gives way to the class's own name
    const isClass = /^class[\s{]/.test(Function.prototype.toString.call(v)) || Object.getPrototypeOf(proto) !== Object.prototype;
    const own = name === Reflect.get(v, 'name') || `${name}Node` === Reflect.get(v, 'name');
    if (isClass && (!exportedClasses.has(proto) || own)) exportedClasses.set(proto, name);
  }
  /** The exported class of the value a node produced (an exported ancestor could be broader than the static type). */
  const classOf = (n: TraceNode): string | undefined => {
    const v = tr.valueAt.get(n);
    if (Array.isArray(v)) return '[]';
    if (v instanceof Map && Object.getPrototypeOf(v) === Map.prototype) return 'Map';
    // the printed callback is its first run: a later run may give a value of another class
    const runs = tr.callbackRuns(n);
    if (runs !== undefined) {
      const classes = new Set((runs ?? []).map((m) => { const x = tr.valueAt.get(m); return x === undefined ? undefined : exportedClasses.get(Object.getPrototypeOf(x) as object); }));
      const [only] = classes;
      if (classes.size === 1 && only !== undefined) return only;
      return v instanceof sj.Expr ? 'Expr' : undefined;
    }
    return v === undefined ? undefined : exportedClasses.get(Object.getPrototypeOf(v) as object);
  };
  /**
   * The type of values: a primitive type, the nearest exported class shared by objects, an array of
   * such a type, or a union of these.
   */
  const typeName = (values: unknown[], tuples = false): string | undefined => {
    const real = values.map((v) => (v instanceof tr.Snap ? tr.valueAt.get(v.node) ?? v : v instanceof P.ResultOf ? valueOf.get(v.node) : tr.unwrap(v)));
    // array literals of one length as tuples (map keys such as ('x', 'y')); a library result is typed as an array
    const length = Array.isArray(real[0]) ? real[0].length : -1;
    if (tuples && values.every((v) => Array.isArray(v)) && length > 0 && length <= 4 && real.every((v) => Array.isArray(v) && v.length === length)) {
      const items = Array.from({ length }, (_, i) => typeName(real.map((v) => (v as unknown[])[i])));
      if (items.every((t) => t !== undefined)) return `[${items.join(', ')}]`;
    }
    if (real.some((v) => v === null || v === undefined || typeof v === 'function' || typeof v === 'symbol')) return undefined;
    const parts = new Set<string>();
    for (const v of real) if (['number', 'bigint', 'string', 'boolean'].includes(typeof v)) parts.add(typeof v);
    const arrays = real.filter((v): v is unknown[] => Array.isArray(v));
    if (arrays.length > 0) {
      const item = typeName(arrays.flat());
      if (item === undefined) return undefined;
      // (a map key array is typed readonly: the library returns monomials as readonly arrays)
      parts.add(`${tuples ? 'readonly ' : ''}${item.includes('|') ? `(${item})[]` : `${item}[]`}`);
    }
    const objects = real.filter((v): v is object => typeof v === 'object' && v !== null && !Array.isArray(v));
    if (objects.length > 0) {
      let shared: string | undefined;
      for (let proto: unknown = Object.getPrototypeOf(objects[0]); typeof proto === 'object' && proto !== null; proto = Object.getPrototypeOf(proto)) {
        const name = exportedClasses.get(proto);
        const p: object = proto;
        if (name !== undefined && objects.every((v) => Object.prototype.isPrototypeOf.call(p, v))) {
          shared = name;
          break;
        }
      }
      if (shared !== undefined) parts.add(shared);
      else {
        // objects of classes without a shared exported class: the union of their own classes
        for (const v of objects) {
          let own: string | undefined;
          for (let proto: unknown = Object.getPrototypeOf(v); own === undefined && typeof proto === 'object' && proto !== null; proto = Object.getPrototypeOf(proto)) own = exportedClasses.get(proto);
          if (own === undefined) return undefined;
          parts.add(own);
        }
      }
    }
    return parts.size > 0 ? [...parts].join(' | ') : undefined;
  };

  const gaps = JSON.parse(readFileSync(`${ROOT}tools/sympy-corpus/unittest-known-gaps.json`, 'utf8')) as { timeouts: string[] };
  const timeouts = new Set(gaps.timeouts);
  // CORPUS_LISTS names one file with the records of an inspection (PROBE) instead of the generator's
  const lists = process.env['CORPUS_LISTS'] ? JSON.parse(readFileSync(process.env['CORPUS_LISTS'], 'utf8')) as { typeErrors?: string[]; unreproduced?: string[]; narrowed?: string[]; rejected?: string[]; numbers?: string[] } : undefined;
  const typeErrors = new Set<string>(lists ? lists.typeErrors ?? [] : existsSync(TYPE_ERRORS) && !process.env['CORPUS_RECHECK_TYPES'] ? JSON.parse(readFileSync(TYPE_ERRORS, 'utf8')) as string[] : []);
  const unreproduced = new Set<string>(lists ? lists.unreproduced ?? [] : existsSync(UNREPRODUCED) && !process.env['CORPUS_RECHECK_TYPES'] ? JSON.parse(readFileSync(UNREPRODUCED, 'utf8')) as string[] : []);
  // source lines whose replay did not finish (generate.ts stops a shard stuck on one case and lists its line)
  const hangs = new Set<string>(existsSync(HANGS) ? JSON.parse(readFileSync(HANGS, 'utf8')) as string[] : []);
  const handwritten = new Map(HANDWRITTEN.tests.map((t) => [t.id, t]));
  // cases whose values are checked against their runtime classes: those that do not type-check otherwise;
  // rejected: the cases expecting an error whose call the public types reject as well (marked @ts-expect-error:
  // a wrong-typed argument that the test passes on purpose)
  // numbers: the cases whose integers are written as number literals (the API takes Python ints as numbers)
  const narrowing = (lists ?? (existsSync(NARROWED) && !process.env['CORPUS_RECHECK_TYPES'] ? JSON.parse(readFileSync(NARROWED, 'utf8')) : {})) as { narrowed?: string[]; rejected?: string[]; numbers?: string[] };
  const narrowed = new Set<string>(narrowing.narrowed ?? []);
  const rejected = new Set<string>(narrowing.rejected ?? []);
  const numbered = new Set<string>(narrowing.numbers ?? []);

  const isJsList = (v: unknown): boolean => v instanceof H.JsList || (v instanceof H.JsTuple && v.isList);
  /** The public value of a harness result and the bracket kinds of its arrays (preorder). */
  const toPublic = (hv: unknown, kinds: string[]): unknown => {
    if (hv instanceof H.JsList || hv instanceof H.JsTuple) {
      kinds.push(isJsList(hv) ? 'l' : 't');
      return hv.items.map((x) => toPublic(x, kinds));
    }
    if (Array.isArray(hv)) {
      kinds.push('t');
      return hv.map((x) => toPublic(x, kinds));
    }
    if (hv instanceof H.JsDict) return new Map(hv.entries.map(([k, x]) => [toPublic(k, kinds), toPublic(x, kinds)]));
    // a set of frozensets that the library gives as an array of arrays (the clauses of a CNF): the kinds 's' and 'f'
    if (hv instanceof H.JsSet && hv.items.length > 0 && hv.items.every((x) => x instanceof H.JsFrozenSet)) {
      kinds.push('s');
      return hv.items.map((x) => toPublic(x, kinds));
    }
    if (hv instanceof H.JsFrozenSet) {
      kinds.push('f');
      return hv.items.map((x) => toPublic(x, kinds));
    }
    if (hv instanceof H.JsSet) return new Set(hv.items.map((x) => toPublic(x, kinds)));
    return hv;
  };
  /** The kinds the harness gives arrays printed by Python's str() (withBrackets: listed kinds, then tuples). */
  const bracketsOf = (hv: unknown, given: string): string => {
    const out: string[] = [];
    let next = 0;
    const walk = (v: unknown): void => {
      if (Array.isArray(v) || v instanceof H.JsList) {
        out.push(given[next++] === 'l' ? 'l' : 't');
        (Array.isArray(v) ? v : v.items).forEach(walk);
      } else if (v instanceof H.JsTuple) {
        next++;
        out.push(v.isList ? 'l' : 't');
        v.items.forEach(walk);
      } else if (v instanceof Map || v instanceof H.JsDict) {
        for (const [a, b] of v instanceof Map ? v : v.entries) { walk(a); walk(b); }
      } else if (v instanceof Set || v instanceof H.JsSet) {
        (v instanceof Set ? [...v] : v.items).forEach(walk);
      }
    };
    walk(hv);
    return out.join('').replace(/l+$/, '');
  };
  const ABSENCE_TESTS = new Set(['isNoMatch', 'isUnsolved']);
  /** Calls the replay makes to compare and print results, not to compute them. */
  const REPLAY_CALLS = new Set(['equals', 'eq', 'pprintUseUnicode', 'dummyEq', 'compare']);
  const calleeName = (n: TraceNode): string => (n.k === 'call' && n.fn.k === 'ref' ? n.fn.name : n.k === 'method' && typeof n.name === 'string' ? n.name : '');
  const isAbsenceTest = (n: TraceNode): boolean => n.k === 'call' && n.fn.k === 'ref' && ABSENCE_TESTS.has(n.fn.name);
  /** The library's EmptySet: the public form of "no solution", where SymPy returns None. */
  const noSolution = (v: unknown): boolean => tr.unwrap(v) === tr.unwrap(sj.EmptySet);
  const absent = (v: unknown): boolean => v === null || v === undefined || v === 'unknown' || noSolution(v) || tr.quiet(() => sj.isNoMatch(v) || sj.isUnsolved(v));
  /** The last library call that returned each value, and the value of each call, for the current recording. */
  let lastCall = new Map<unknown, ResultOf>();
  let lastAbsent: ResultOf | undefined;
  let valueOf = new Map<unknown, unknown>();
  const indexResults = (): void => {
    lastCall = new Map();
    lastAbsent = undefined;
    valueOf = new Map();
    for (const r of tr.results) {
      // the harness's own tests for an absent result are not results of the case
      if (isAbsenceTest(r.node)) continue;
      const v = tr.unwrap(r.value);
      const result = new P.ResultOf(r.node);
      lastCall.set(v, result);
      if (absent(r.value)) lastAbsent = result;
      valueOf.set(r.node, v);
    }
  };
  /** A library value and a public result with the same items (the harness copies arrays, maps and sets). */
  const sameItems = (lib: unknown, pv: unknown): boolean => {
    if (Array.isArray(pv)) return Array.isArray(lib) && lib.length === pv.length && pv.every((x, i) => sameItems(lib[i], x));
    if (pv instanceof Map) {
      if (!(lib instanceof Map) || lib.size !== pv.size) return false;
      const entries = [...lib];
      return [...pv].every(([k, v], i) => { const e = entries[i]; return e !== undefined && sameItems(e[0], k) && sameItems(e[1], v); });
    }
    if (pv instanceof Set) {
      if (!(lib instanceof Set) || lib.size !== pv.size) return false;
      const items = [...lib];
      return [...pv].every((x, i) => sameItems(items[i], x));
    }
    // an absent item of a library container (NoMatch, Unsolved, 'unknown') is None in the harness's copy
    return tr.unwrap(lib) === tr.unwrap(pv) || (pv === null && absent(lib));
  };
  /** The result as library values: objects and primitives are traced back to the call that returned them last. */
  /** The Python function of the case being converted. */
  let caseFn = '';
  /** The index that the case reads from the call's result (`check, T = f(...)`). */
  let casePick: number | undefined;
  /** A library container with the same items as a non-empty public container: a call's result, or a container inside one. */
  const wholeOf = (pv: unknown[] | Map<unknown, unknown> | Set<unknown>): unknown => {
    const size = pv instanceof Map || pv instanceof Set ? pv.size : pv.length;
    if (size === 0) {
      // an empty result: the last call that returned an empty container of its kind
      // (an empty set the replay made of an empty list)
      const empty = (v: unknown): boolean => (Array.isArray(pv) ? Array.isArray(v) && v.length === 0 : pv instanceof Map ? v instanceof Map && v.size === 0 : (v instanceof Set && v.size === 0) || (Array.isArray(v) && v.length === 0));
      const last = [...tr.results].reverse().find((r) => !isAbsenceTest(r.node) && empty(tr.unwrap(r.value)));
      if (last === undefined) return undefined;
      const call = lastCall.get(tr.unwrap(last.value)) ?? new P.ResultOf(last.node);
      return pv instanceof Set && Array.isArray(tr.unwrap(last.value)) ? new P.SetOf(call) : call;
    }
    const inside = (v: unknown, depth: number): unknown => {
      if (depth > 0 && (Array.isArray(v) ? v.length : v instanceof Map ? v.size : -1) === size && sameItems(v, pv)) return v;
      if (depth > 3) return undefined;
      const items = Array.isArray(v) ? v : v instanceof Map ? [...v.values()] : [];
      for (const x of items) {
        const found = (Array.isArray(x) || x instanceof Map) && tr.provenance(x) !== undefined ? inside(x, depth + 1) : undefined;
        if (found !== undefined) return found;
      }
      return undefined;
    };
    for (const r of [...tr.results].reverse()) {
      if (isAbsenceTest(r.node)) continue;
      const v = tr.unwrap(r.value);
      if (sameItems(v, pv)) return lastCall.get(v) ?? new P.ResultOf(r.node);
      // a dict that the replay made of the (key, value) pairs the library returned (ground_roots)
      if (pv instanceof Map && Array.isArray(v) && v.length === pv.size && v.every((x) => Array.isArray(tr.unwrap(x)) && (tr.unwrap(x) as unknown[]).length === 2) && sameItems(v, [...pv])) return new P.MapOf(lastCall.get(v) ?? new P.ResultOf(r.node));
      // a set that the replay made of a list the library returned (atoms, find)
      if (pv instanceof Set && Array.isArray(v) && sameItems(v, [...pv])) return new P.SetOf(lastCall.get(v) ?? new P.ResultOf(r.node));
      const nested = inside(v, 0);
      if (nested !== undefined) return nested;
    }
    // a tuple of primitives that the replay made of the items of an iterable library object (an interval comparison's membership)
    if (Array.isArray(pv) && pv.every((x) => !isObjectLike(x))) {
      const spread = [...tr.results].reverse().find((r) => !isAbsenceTest(r.node) && isSpreadable(tr.unwrap(r.value)) && sameItems([...(tr.unwrap(r.value) as Iterable<unknown>)], pv));
      if (spread !== undefined) return new P.SpreadOf(lastCall.get(tr.unwrap(spread.value)) ?? new P.ResultOf(spread.node));
    }
    return undefined;
  };
  const isObjectLike = (v: unknown): boolean => (typeof v === 'object' && v !== null) || typeof v === 'function';
  /** A library object other than a container whose items iterate. */
  const isSpreadable = (v: unknown): v is Iterable<unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set) && !isIterator(v) && typeof Reflect.get(v, Symbol.iterator) === 'function';
  const fromLibrary = (pv: unknown, outermost = true): unknown => {
    if (pv instanceof Map || pv instanceof Set || Array.isArray(pv)) {
      // the items of a library container already carry their provenance: only the outermost value is matched whole
      const whole = outermost ? wholeOf(pv) : undefined;
      if (whole !== undefined) return whole;
      const item = (x: unknown): unknown => fromLibrary(x, false);
      try {
        if (Array.isArray(pv)) return pv.map(item);
        if (pv instanceof Map) return new Map([...pv].map(([k, v]) => [item(k), item(v)]));
        return new Set([...pv].map(item));
      } catch (e) {
        // a container whose items no call returned one by one: the last call that returned the whole container
        if (!(e instanceof P.Unprintable)) throw e;
        const whole = [...tr.results].reverse().find((r) => sameItems(tr.unwrap(r.value), pv));
        if (whole !== undefined) return new P.ResultOf(whole.node);
        // a container inside a library result (the factor list of a (coefficient, factors) pair)
        const nested = outermost ? undefined : wholeOf(pv);
        if (nested === undefined) throw e;
        return nested;
      }
    }
    const objectLike = (typeof pv === 'object' && pv !== null) || typeof pv === 'function';
    const found = lastCall.get(objectLike ? tr.unwrap(pv) : pv) ?? (!objectLike && absent(pv) ? lastAbsent : undefined);
    if (found !== undefined) return found;
    if (objectLike && tr.provenance(pv) !== undefined) return pv;
    // the harness's undefined function class: the library function of that name
    if (pv instanceof H.UFnClass) {
      const made = [...tr.results].reverse().find((r) => !isAbsenceTest(r.node) && typeof tr.unwrap(r.value) === 'function' && Reflect.get(tr.unwrap(r.value) as object, 'functionName') === pv.name);
      if (made !== undefined) return lastCall.get(tr.unwrap(made.value)) ?? new P.ResultOf(made.node);
    }
    // Python's != on objects without one: the negation of the last equals
    if (typeof pv === 'boolean' && caseFn === '.__ne__') {
      const last = [...tr.results].reverse().find((r) => !isAbsenceTest(r.node));
      if (last?.node.k === 'method' && (last.node.name === 'equals' || last.node.name === 'eq') && last.value === !pv) return new P.Negated(new P.ResultOf(last.node));
    }
    // a primitive item that the case picks from an array the library returned: the item read from the call's result
    if (!objectLike && casePick !== undefined) {
      const index = casePick;
      const whole = [...tr.results].reverse().find((r) => !isAbsenceTest(r.node) && Array.isArray(tr.unwrap(r.value)) && (tr.unwrap(r.value) as unknown[])[index] === pv);
      if (whole !== undefined) {
        const item: TraceNode = { k: 'get', obj: whole.node, name: String(index) };
        valueOf.set(item, pv);
        return new P.ResultOf(item);
      }
    }
    throw new P.Unprintable(objectLike ? 'a result object that did not come from the library' : 'a primitive result that no library call returned');
  };
  /** An expression printed by SymPy, parsed with the declared symbols (by name), and the locals that the test passes. */
  const parsedOperand = (text: string, symbols: { token: string; name: string; assume: Record<string, boolean> }[]): { value: unknown; locals: string } | undefined => {
    if (!symbols.every((s) => /^[A-Za-z_]\w*$/.test(s.name))) return undefined;
    try {
      const value = tr.quiet(() => sj.parse(text, { locals: Object.fromEntries(symbols.map((s) => [s.name, new sj.Sym(s.name, s.assume)])) }));
      return value instanceof sj.Expr ? { value, locals: symbols.map((s) => `${s.name}: ${s.token}`).join(', ') } : undefined;
    } catch {
      return undefined;
    }
  };
  /** The last library result that is the exported class whose name SymPy printed (`<class 'sympy.core.mul.Mul'>`). */
  const returnedClass = (expected: string): { result: ResultOf; name: string } | undefined => {
    const name = /^<class '(?:\w+\.)*(\w+)'>$/.exec(expected)?.[1];
    const exported: unknown = name === undefined ? undefined : tr.unwrap(Reflect.get(sj, name));
    if (name === undefined || typeof exported !== 'function') return undefined;
    // (an exported class that is callable shares its prototype with the class the library returns)
    const prototype: unknown = Reflect.get(exported, 'prototype');
    const last = [...tr.results].reverse().find((r) => { const v: unknown = tr.unwrap(r.value); return !isAbsenceTest(r.node) && typeof v === 'function' && typeof prototype === 'object' && prototype !== null && Reflect.get(v, 'prototype') === prototype; });
    return last === undefined ? undefined : { result: new P.ResultOf(last.node), name };
  };
  /**
   * SymPy's `expr.func == name` (or `is`): the head that the replay read last and the export it is compared with, the
   * function of the printed name or the constructor of the printed class (`<class 'sympy.core.relational.Equality'>` is Eq).
   */
  const comparedHead = (expected: string): { result: ResultOf; name: string; same: boolean } | undefined => {
    const printed = /^(?:<class '(?:\w+\.)*(\w+)'>|(\w+))$/.exec(expected);
    const last = [...tr.results].reverse().find((r) => r.node.k === 'get' && r.node.name === 'func' && typeof tr.unwrap(r.value) === 'function');
    if (printed === null || last === undefined) return undefined;
    const named = printed[1] ?? printed[2] ?? '';
    const constructor = [...H.HEAD_CLASSES].find(([, path]) => path.endsWith(`.${named}`))?.[0];
    const target = tr.quiet(() => tr.unwrap(constructor ?? Reflect.get(sj, named)));
    const name = typeof target === 'function' ? tr.quiet(() => Object.keys(sj).find((k) => tr.unwrap(Reflect.get(sj, k)) === target)) : undefined;
    return name === undefined ? undefined : { result: new P.ResultOf(last.node), name, same: tr.unwrap(last.value) === target };
  };
  /** The diagonalLength that the replay read last, when it is an unevaluated Min (SymPy gives None for it). */
  const undecidedLength = (): ResultOf | undefined => {
    const read = [...tr.results].reverse().map((r) => (r.node.k === 'get' ? r.node.obj : undefined)).find((n) => n?.k === 'get' && n.name === 'diagonalLength');
    const length = read === undefined ? undefined : tr.valueAt.get(read);
    if (read === undefined || !(length instanceof sj.Expr) || tr.quiet(() => sj.funcName(length)) !== 'Min') return undefined;
    valueOf.set(read, length);
    return new P.ResultOf(read);
  };
  /** The projections that iterate the result. */
  const ITERATING = new Set(['list', 'tuple', 'iterated-length', 'sorted', 'set', 'str-items', 'dict']);
  const isIterator = (v: unknown): v is Iterator<unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) && Symbol.iterator in v && typeof Reflect.get(v, 'next') === 'function';
  /**
   * The library call that returned an iterator whose items the replay collected into a list: the last
   * iterator returned, when the replay stepped it to its end and its items are the list's.
   */
  const iteratorList = (pv: unknown[]): ResultOf | undefined => {
    const source = [...tr.results].reverse().find((r) => !isAbsenceTest(r.node) && !(r.node.k === 'method' && r.node.name === 'next') && isIterator(tr.unwrap(r.value)));
    if (source === undefined) return undefined;
    const steps = tr.results.filter((s) => s.node.k === 'method' && s.node.name === 'next' && s.node.obj === source.node).map((s) => tr.unwrap(s.value) as IteratorResult<unknown> | undefined);
    const last = steps.at(-1);
    if (last?.done !== true || steps.slice(0, -1).some((s) => s?.done !== false)) return undefined;
    const items = steps.slice(0, -1).map((s) => s?.value);
    // an iterator that the iteration of a library object made itself (a traversal's generator): the test iterates the object
    return items.length === pv.length && items.every((x, i) => sameItems(x, pv[i])) ? new P.ResultOf(tr.iteratedObject(source.node) ?? source.node) : undefined;
  };
  const deepUnwrap = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(deepUnwrap);
    if (v instanceof Map) return new Map([...v].map(([k, x]) => [deepUnwrap(k), deepUnwrap(x)]));
    if (v instanceof Set) return new Set([...v].map(deepUnwrap));
    if (v instanceof P.ResultOf) return valueOf.get(v.node);
    if (v instanceof P.Negated) return !valueOf.get(v.inner.node);
    if (v instanceof P.SetOf) return new Set(deepUnwrap(v.inner) as unknown[]);
    if (v instanceof P.MapOf) return new Map(deepUnwrap(v.inner) as [unknown, unknown][]);
    if (v instanceof P.SpreadOf) return [...(deepUnwrap(v.inner) as Iterable<unknown>)];
    return tr.unwrap(v);
  };

  /**
   * Assertions of the library results that the replay tested without the generated test using them (a
   * truth value it branched on, a list it inspected): each is checked to be what the replay saw, after the
   * test's own assertion. The test with them, or undefined when they cannot be written.
   */
  const replayChecks = (p: InstanceType<typeof P.Program>, c: CorpusCase, unused: { node: TraceNode; value: unknown }[]): string[] | undefined => {
    // a result made inside a callback (it reads the callback's parameters) is checked by the callback, not here
    const inCallback = (v: unknown, seen: Set<unknown>): boolean => {
      if (typeof v !== 'object' || v === null || seen.has(v)) return false;
      seen.add(v);
      if (v instanceof tr.Snap) return inCallback(v.node, seen);
      if ('k' in v && v.k === 'param') return true;
      return Object.entries(v).some(([k, x]) => k !== 'fn' || !(typeof x === 'object' && x !== null && 'bodies' in x) ? inCallback(x, seen) : false);
    };
    if (unused.length > MAX_REPLAY_CHECKS || unused.some((r) => inCallback(r.node, new Set()))) return undefined;
    const before = p.lines.length;
    // printed in place (not counted): a value that the test's assertion already computed is computed again
    const results = unused.map((r) => new P.ResultOf(r.node));
    try {
      const checks = unused.map((r, i) => {
        const e = p.expr(results[i]);
        const v = tr.unwrap(r.value);
        if (typeof v === 'boolean') return `expect(${e}).toBe(${v});`;
        const shown = tr.quiet(() => helpers.sympyStr(v));
        const adaptive = c.kwargs?.['adaptive'];
        if (c.module === 'sympy.plotting.tests.test_plot' && r.node.k === 'method' && r.node.name === 'getData' &&
            typeof adaptive === 'object' && adaptive !== null && 'v' in adaptive && adaptive.v === true &&
            ((c.test === 'test_issue_17405' && c.line === 589) || (c.test === 'test_issue_11461' && c.line === 648))) {
          return `expect(${p.importName('checks', 'plotSamplesMatch')}(${e}, ${shown})).toBe(true);`;
        }
        return `expect(sympyStr(${e})).toBe(${P.quote(shown)});`;
      });
      return p.extend([...p.lines.slice(before), ...checks]);
    } catch {
      // a result that cannot be printed (or printed as a string) is not checked
      return undefined;
    }
  };

  /**
   * A call that SymPy's test makes for each integer of a bitmap (a loop) and the replay made once per
   * integer: a loop over the integers with the same call. Undefined unless every call is the same but for
   * one argument, that argument runs over the integers and every call gave the expected truth value.
   */
  const integerLoop = (p: InstanceType<typeof P.Program>, c: CorpusCase, own: { node: TraceNode; value: unknown }[]): string[] | undefined => {
    const inputs = c.integerInputs;
    if (inputs === undefined || (c.expected !== 'True' && c.expected !== 'False')) return undefined;
    const expected = c.expected === 'True';
    const values = tr.quiet(() => helpers.integerInputs(inputs.start, inputs.bits));
    const calls = own.filter((r) => r.node.k === 'call' && !isAbsenceTest(r.node)).map((r) => ({ node: r.node as Extract<TraceNode, { k: 'call' }>, value: r.value }));
    const last = calls.at(-1);
    if (last === undefined || calls.length !== values.length || calls.some((r) => r.value !== expected || r.node.fn !== last.node.fn || r.node.args.length !== last.node.args.length)) return undefined;
    // the integer an argument holds (a number, a bigint or a Rational the replay made of a Python int)
    const integer = (a: unknown): number | undefined => {
      if (typeof a === 'number') return a;
      if (typeof a === 'bigint') return Number(a);
      const n = a instanceof tr.Snap ? a.node : undefined;
      return n?.k === 'method' && n.obj.k === 'ref' && n.obj.name === 'Rational' && n.name === 'of' && n.args[1] === 1n && typeof n.args[0] === 'bigint' ? Number(n.args[0]) : undefined;
    };
    const key = (a: unknown): string => JSON.stringify(a, (k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : k === 'fn' && typeof v === 'object' && v !== null && 'bodies' in v ? '<callback>' : v));
    const same = (a: unknown, b: unknown): boolean => key(a) === key(b);
    const index = last.node.args.findIndex((_, i) => calls.every((r, j) => integer(r.node.args[i]) === values[j]));
    if (index < 0 || !calls.every((r) => r.node.args.every((a, i) => i === index || same(a, last.node.args[i])))) return undefined;
    const arg = last.node.args[index];
    const code = typeof arg === 'number' ? 'v0' : typeof arg === 'bigint' ? 'BigInt(v0)' : `${p.importName('index', 'rational')}(v0)`;
    p.helpers.add('integerInputs');
    const call = p.callWith(last.node, index, code);
    return p.finish([...p.lines, `for (const v0 of integerInputs(${inputs.start}, ${P.quote(inputs.bits)})) expect(${call}).toBe(${expected});`]);
  };

  /** A recorded call in brief (TRACE_TODOS). */
  const describe = (n: TraceNode, depth = 0): string => {
    const arg = (a: unknown): string => (a instanceof tr.Snap ? (depth > 2 ? '..' : describe(a.node, depth + 1)) : typeof a === 'function' ? 'fn' : typeof a === 'bigint' ? `${a}n` : typeof a === 'object' && a !== null ? (Array.isArray(a) ? `[${a.map(arg).join(',')}]` : `{${Object.keys(a).join(',')}}`) : String(a));
    switch (n.k) {
      case 'ref': return n.name;
      case 'call': return `${describe(n.fn, depth)}(${n.args.map(arg).join(', ')})`;
      case 'new': return `new ${describe(n.cls, depth)}(${n.args.map(arg).join(', ')})`;
      case 'get': return `${depth > 2 ? '..' : describe(n.obj, depth + 1)}.${String(n.name)}`;
      case 'method': return `${depth > 2 ? '..' : describe(n.obj, depth + 1)}.${String(n.name)}(${n.args.map(arg).join(', ')})`;
      case 'set': return `${depth > 2 ? '..' : describe(n.obj, depth + 1)}.${n.name} = ${arg(n.value)}`;
      default: return `param${n.index}`;
    }
  };
  const describeValue = (v: unknown): string => {
    const u = tr.unwrap(v);
    if (typeof u !== 'object' || u === null) return typeof u === 'function' ? 'function' : `${typeof u} ${String(u)}`;
    return `${(u as object).constructor?.name ?? 'object'} ${tr.quiet(() => { try { return helpers.sympyStr(u).slice(0, 80); } catch { return '?'; } })}`;
  };
  const out = new Map<string, Generated[]>();
  const tally = new Map<string, number>();
  const count = (k: string): void => { tally.set(k, (tally.get(k) ?? 0) + 1); };

  const linsolveComparisons = new Map<string, CorpusCase>();
  const solutionKey = (tree: Tree | undefined): string => JSON.stringify(tree, (key, value: unknown) => key === 'evaluate' ? undefined : value);
  const progress = process.env['CORPUS_PROGRESS'];
  const converted = new Map<string, { again: () => void; raises: boolean }>();
  // CORPUS_SHARD=i/n converts the cases of the test files whose hash is i modulo n
  const [shardIndex, shardCount] = (process.env['CORPUS_SHARD'] ?? '0/1').split('/').map(Number) as [number, number];
  const inShard = (file: string): boolean => [...file].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % shardCount === shardIndex;
  // Filter by destination so files shared by several upstream modules are still rendered in full.
  const output = process.env['CORPUS_OUTPUT'];
  const outputFilter = output === undefined ? undefined : new RegExp(output);
  const convert = (c: CorpusCase, group: string, name: string, unit: boolean): void => {
    const file = testFile(c);
    if (file === undefined) return count('no source file');
    if (!inShard(file) || (outputFilter && !outputFilter.test(file))) return;
    const id = caseId(c);
    const original = c;
    converted.set(id, { again: () => convert(original, group, name, unit), raises: c.raises !== undefined });
    if (c.fn === 'indexed_array_with_indices') c = { ...c, expected: H.indexedArrayReference(c.expected) };
    caseFn = c.fn;
    casePick = typeof c.pick === 'number' ? c.pick : undefined;
    if (progress !== undefined) writeFileSync(progress, `${group} ${name} ${id}\n`);
    const list = out.get(file) ?? [];
    out.set(file, list);
    const base = { id, group, name, src: c.src, expected: c.expected, imports: new Map<string, Set<string>>(), helpers: new Set<string>(), body: [] as string[] };
    const todo = (reason: string): void => {
      count(`todo: ${reason.replace(/\d+/g, 'N').slice(0, 70)}`);
      if (process.env['TRACE_TODOS']) console.log(`--- ${reason}\n${JSON.stringify(c).slice(0, 500)}\n${tr.results.slice(-Number(process.env["TRACE_TODOS"])).map((r) => `  ${describe(r.node)} -> ${describeValue(r.value)}`).join('\n')}`);
      list.push({ ...base, kind: 'todo', reason });
    };
    const written = handwritten.get(id);
    if (written !== undefined) {
      count('it');
      list.push({ ...base, kind: 'pass', body: written.body, verbatim: true, helpers: new Set(written.helpers),
        imports: new Map(Object.entries(written.imports).map(([module, names]) => [module, new Set(names)])) });
      return;
    }
    const plotFixture = unit ? plottingFixture(c) : undefined;
    if (plotFixture) {
      const imports = new Map([['plotting', new Set(plotFixture.plotting ?? ['intervalmath'])]]);
      if (plotFixture.api) imports.set('index', new Set(plotFixture.api));
      count('it');
      list.push({ ...base, kind: 'pass', imports, body: plotFixture.body });
      return;
    }
    const westerName = `${c.test}:${c.line}`;
    if (unit && c.module === 'sympy.utilities.tests.test_wester' && westerCheck(westerName)) {
      const body = [`expect(westerCheck(${P.quote(westerName)})?.()).toBe(true);`];
      count('it');
      list.push({ ...base, kind: 'pass', body, imports: new Map([['wester', new Set(['westerCheck'])]]) });
      return;
    }
    const polys = unit ? polysFixture(c) : undefined;
    const polynomialFixture = polys ?? (unit ? rdeFixture(c) : undefined);
    if (polynomialFixture !== undefined) {
      const imports = new Map(Object.entries(polynomialFixture.imports).map(([key, names]) => [key, new Set(names)]));
      const body = polynomialFixture.body.trimEnd().slice(1).split('\n').map((line) => line.slice(6));
      count('it');
      list.push({ ...base, kind: 'pass', body, imports, helpers: new Set(polys?.helpers) });
      return;
    }
    const physicsFixture = unit ? corePhysicsArgsFixture(c) : undefined;
    const generalFixture = unit ? coreValueFixture(c) ?? corePriorityFixture(c) ?? coreFixture(c) ?? coreCodegenFixture(c) ?? physicsFixture ?? evalfFixture(c) ?? integralFixture(c) ?? integralTransformFixture(c) ??
      matrixFixture(c) ?? matrixExpressionFixture(c) ?? functionsFixture(c) ?? specialFunctionsFixture(c) ??
      seriesFixture(c) ?? simplifyFixture(c) ?? utilitiesFixture(c) : undefined;
    const solver = unit && generalFixture === undefined ? solverFixture(c, id) : undefined;
    const fixture = generalFixture ?? solver;
    if (fixture !== undefined) {
      const imports = new Map(Object.entries(solver?.imports ?? {}).map(([module, names]) => [module, new Set(names)]));
      if (fixture.api) imports.set('index', new Set(fixture.api));
      if (fixture.checks) imports.set('checks', new Set(fixture.checks));
      if ('unittestReplay' in fixture && fixture.unittestReplay) imports.set('unittest-harness', new Set(['runTestCase', 'type TestCase']));
      if (fixture === physicsFixture && physicsFixture.quantum) imports.set('quantum', new Set(physicsFixture.quantum));
      const body = fixture.body.trimEnd().slice(1).split('\n').map((line) => line.slice(6));
      count('it');
      list.push({ ...base, kind: 'pass', body, imports, helpers: new Set(fixture.helpers) });
      return;
    }
    if (c.kwargs && '_random_prec' in c.kwargs) return todo('an upstream private random fixture');
    if (unit && c.fn === '.random') return todo("a draw from Python's seeded random generator");
    if (unit && timeouts.has(T.testCaseKey(c as never))) return todo('the replay exceeds its deadline');
    if (typeErrors.has(id)) return todo('the arguments do not type-check against the public API');
    if (unreproduced.has(id)) return todo('the generated test does not reproduce the replay');
    if (hangs.has(id.split(' #')[0] ?? id)) return todo('the replay does not finish');
    if (JSON.stringify(c).length > MAX_CASE_CHARS) {
      const [inner, outer] = c.args ?? [];
      if (unit && c.module === 'sympy.tensor.array.expressions.tests.test_array_expressions' &&
          c.test === 'test_arrayexpr_nested_permutations' && c.fn === 'evaluated_permute_dims' &&
          inner?.t === 'PermuteDims' && outer?.t === 'Permutation' &&
          tr.quiet(() => T.runTestCase(c as never).status) === 'pass') {
        // Rebuild the explicit 3 × 3 matrices and the tensor product as in the upstream loop.
        const body = [
          "const matrices = ['M', 'N', 'P'].map(name => new ArraySymbol(name, [3, 3]).asExplicit());",
          'const product = tensorproduct(...matrices);',
          `const p1 = new Permutation(${JSON.stringify(inner['permutation']).replaceAll(',', ', ')});`,
          `const p2 = new Permutation(${JSON.stringify(outer['array']).replaceAll(',', ', ')});`,
          'const nested = new PermuteDims(new PermuteDims(product, p1).doit(), p2).doit();',
          'const composed = new PermuteDims(product, p2.mul(p1)).doit();',
          'expect(nested.equals(composed)).toBe(true);',
        ];
        count('it');
        list.push({ ...base, kind: 'pass', body, imports: new Map([['index', new Set(['ArraySymbol', 'Permutation', 'PermuteDims', 'tensorproduct'])]]) });
        return;
      }

      const multiple = c.kwargs?.['multiple'] as Tree | undefined;
      const largeDiagonal = unit && c.fn === '.eigenvals' && c.op === '==' && c.self?.t === 'Matrix' &&
        c.module === 'sympy.matrices.tests.test_eigen' &&
        ((c.post === 'len' && !Object.keys(c.kwargs ?? {}).length) ||
          (c.post === 'set' && multiple?.t === 'Js' && multiple['v'] === true));
      const rows = largeDiagonal ? c.self?.['rows'] as Tree[][] | undefined : undefined;
      // Compact numbered-symbol diagonal fixtures by checking every serialized entry.
      if (!rows?.length || !rows.every((row, i) => row.length === rows.length && row.every((entry, j) =>
        i === j ? entry.t === 'Symbol' && entry['name'] === `x${i}` && Object.keys(entry['assume'] as object ?? {}).length === 0
          : entry.t === 'Rational' && entry['p'] === '0')) ||
        tr.quiet(() => T.runTestCase(c as never).status) !== 'pass') {
        return todo('the case is too large for a generated test');
      }
      const body = [
        `const diagonal = globalThis.Array.from({ length: ${rows.length} }, (_, i) => new Sym(\`x\${i}\`));`,
        'const matrix = Matrix.diag(...diagonal);',
        c.post === 'len' ? `expect(matrix.eigenvals({ multiple: false }).size).toBe(${Number(c.expected)});`
          : 'expect(pyEquals(pySet(matrix.eigenvals({ multiple: true })), pySet(diagonal))).toBe(true);',
      ];
      count('it');
      list.push({ ...base, kind: 'pass', body, imports: new Map([['index', new Set(['Matrix', 'Sym'])]]),
        helpers: new Set(c.post === 'set' ? ['pyEquals', 'pySet'] : []) });
      return;
    }
    tr.resetResults();
    let observation: Record<string, unknown> | undefined;
    const alias: Readonly<Record<string, string>> = { '.is_nonnegative': '.isNonNegative', '.is_nonzero': '.isNonZero', '.is_nonpositive': '.isNonPositive' };
    const fn = alias[c.fn];
    const replay = unit ? T.replayCall(c as never) : fn === undefined ? c : { ...c, fn };
    const textComparison = c.resultOperations?.at(-1);
    const textOperand = textComparison?.fn === 'same_text_without_spaces' && textComparison.args?.length === 1 &&
      textComparison.args[0]?.t === 'Str' ? String(textComparison.args[0]['v']) : undefined;
    const started = performance.now();
    const { value: outcome0 } = tr.record(() => {
      // This upstream fixture clears intervals refined by preceding root tests.
      if (unit && c.module === 'sympy.polys.tests.test_rootoftools' &&
        c.test === 'test_eval_approx_relative' && c.line === 635 && c.self?.['index'] === 0) sj.CRootOf.clearCache();
      return H.runCase(replay as never, (ev) => { observation = ev as Record<string, unknown>; });
    });
    const seconds = (performance.now() - started) / 1000;
    if (seconds > SLOW_SECONDS) return todo(`the case takes more than ${SLOW_SECONDS} seconds`);
    const firstResults = tr.results.length;
    const outcome = unit ? T.assertionOutcome(c as never, outcome0, observation as never) : outcome0;
    // the collection of `x in f(...)` is replayed again when the test is written: the calls of the case come first
    if (c.memberCall !== undefined) tr.results.length = firstResults;
    if (outcome.status === 'unsupported') return todo((outcome as { reason?: string }).reason ?? 'unsupported');
    const equivalentForm = outcome.status === 'equivalent';
    let passing = equivalentForm || outcome.status === 'pass' && !('exceptionMismatch' in outcome && outcome.exceptionMismatch !== undefined);
    if (c.raises !== undefined && !passing && tr.thrown !== undefined) {
      // Python's raises (isinstance) and toThrow (instanceof) accept a subclass of the expected error
      const expectedClass = RAISES[c.raises] ?? c.raises;
      const E: unknown = ['RangeError', 'TypeError', 'SyntaxError', 'Error'].includes(expectedClass) ? globalThis[expectedClass as 'RangeError'] : tr.quiet(() => tr.unwrap(Reflect.get(sj, expectedClass) ?? Reflect.get(parsingModule, expectedClass)));
      if (typeof E === 'function' && tr.thrown.error instanceof E && observation !== undefined && 'error' in observation && observation['error'] === tr.thrown.error) passing = true;
    }
    let realValue: unknown;
    const tensorList = c.tensorData !== undefined && c.post === 'list';
    const scalarTensMul = c.fn === 'TensMul' && c.post === 'class:TensMul';
    if (c.post !== undefined && !tensorList && !scalarTensMul) {
      // the result before Python's str()/len()/list(): replayed without the projection
      realValue = observation && 'value' in observation ? observation['value'] : undefined;
      tr.resetResults();
      observation = undefined;
      const raw = { ...replay, post: undefined, brackets: undefined };
      tr.record(() => H.runCase(raw as never, (ev) => { observation = ev as Record<string, unknown>; }));
    }
    const narrowFactLogic = c.fn === '.expand' && c.self?.t === 'FactLogic';
    const p = new P.Program({ typeName, ...(narrowed.has(id) || narrowFactLogic ? { narrow: classOf } : {}), numbers: numbered.has(id), iteratorItems: (v) => H.ITERATOR_ITEMS.get(v) });
    let body: string[];
    let loweredMatrixNfloat = false;
    try {
      const thrown = tr.thrown;
      const observed = observation?.['value'];
      const libraryError = thrown !== undefined && observation !== undefined && 'error' in observation && observation['error'] === thrown.error;
      const attribute = c.raises === 'AttributeError' && /^\.\w+$/.test(c.fn) && !c.args?.length ? c.fn.slice(1).replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase()) : undefined;
      const floatingSolve = c.fn === 'close_solution_map' ? c
        : c.module === 'sympy.polys.matrices.tests.test_linsolve' && c.test === 'test__linsolve_float' && c.fn === '.keys'
          ? linsolveComparisons.get(solutionKey(c.self)) : undefined;
      const parseExprAdapterError = !libraryError && (c.raises === 'TypeError' || c.raises === 'ValueError');
      const parseExprIdentity = c.expected === 'True' && typeof c.args?.[0]?.['v'] === 'string' && c.args[0]['v'].endsWith(' is None');
      if (unit && c.fn === 'parse_expr' && passing && (parseExprAdapterError || parseExprIdentity)) {
        // Python argument validation and identity tests live in the replay adapter.
        const adapter = p.importName('harness', 'ADAPTERS');
        const deserialize = p.importName('harness', 'deserialize');
        const args = (c.args ?? []).map(tree => tree.t === 'Str' ? P.quote(String(tree['v'])) : `${deserialize}(${JSON.stringify(tree)})`);
        const kwargs = Object.entries(c.kwargs ?? {}).map(([name, tree]) => `${name}: ${deserialize}(${JSON.stringify(tree)})`);
        const call = `${adapter}['parse_expr']!(args, kwargs)`;
        const errorClass = c.raises === 'ValueError' ? 'RangeError' : 'TypeError';
        body = p.finish([
          'const args = [', ...args.map(arg => `  ${arg},`), '];',
          ...(kwargs.length ? ['const kwargs = {', ...kwargs.map(kwarg => `  ${kwarg},`), '};'] : ['const kwargs = {};']),
          parseExprAdapterError ? `expect(() => ${call}).toThrow(${errorClass});` : `expect(${call}).toBe(true);`,
        ]);
      } else if (tensorList) {
        const replacement = tr.results.find(r => r.node.k === 'method' && r.node.name === 'replaceWithArrays');
        if (replacement?.node.k !== 'method') throw new P.Unprintable('missing tensor component substitution');
        const receiver = new P.ResultOf(replacement.node.obj);
        p.count(receiver);
        const tensor = p.importName('index', 'TensExpr');
        const expr = p.expr(receiver);
        const args = replacement.node.args.map(arg => p.expr(arg)).join(', ');
        p.helpers.add('asInstance');
        const result = p.bind(`asInstance(${expr}, ${tensor}).replaceWithArrays(${args})`);
        const array = p.importName('index', 'NDimArray');
        p.helpers.add('sympyStr');
        body = p.finish([...p.lines, `expect(${result} instanceof ${array} && sympyStr([...${result}]) === ${P.quote(c.expected)}).toBe(true);`]);
      } else if (c.category === 'tensor' && c.op === '!=' && c.comparisonTree !== undefined && tr.unwrap(observed) instanceof sj.Expr) {
        const actual = fromLibrary(observed);
        const reference = tr.record(() => H.deserialize(c.comparisonTree!)).value;
        const a = p.expr(actual), b = p.expr(reference);
        body = p.finish([...p.lines, `expect(${a}.equals(${b})).toBe(false);`]);
      } else if (c.self !== undefined && (c.self.t === 'IndexedBase' || c.self.t === 'Indexed') &&
          /^\.is_(real|complex|imaginary|integer)$/.test(c.fn) && ['True', 'False'].includes(c.expected)) {
        const receiver = tr.record(() => H.deserialize(c.self!)).value;
        const expr = p.expr(receiver);
        body = p.finish([...p.lines, `expect(${expr}.assumptions0.get(${P.quote(c.fn.slice(4))})).toBe(${c.expected === 'True'});`]);
      } else if (c.fn === 'tensor_indices' && c.post === 'class:TensorIndex') {
        const call = tr.results.find(r => calleeName(r.node) === 'tensorIndices');
        if (call === undefined) throw new P.Unprintable('missing tensor index construction');
        const indices = new P.ResultOf(call.node);
        p.count(indices);
        const expr = p.expr(indices);
        const ctor = p.importName('index', 'TensorIndex');
        body = p.finish([...p.lines, `expect(${expr}[0]).toBeInstanceOf(${ctor});`]);
      } else if (scalarTensMul) {
        const call = tr.results.find(r => r.node.k === 'new' && r.node.cls.k === 'ref' && r.node.cls.name === 'TensMul');
        if (call === undefined) throw new P.Unprintable('missing scalar TensMul construction');
        const expr = p.expr(new P.ResultOf(call.node));
        const ctor = p.importName('index', 'TensMul');
        body = p.finish([...p.lines, `expect(${expr}).toBeInstanceOf(${ctor});`]);
      } else if (c.self?.t === 'TensorSymmetry' && c.fn === '.generators' && c.expected === '((0 1)(3 4), (1 2)(3 4))') {
        const expr = p.expr(tr.record(() => H.deserialize(c.self!)).value);
        body = p.finish([...p.lines, `expect(${expr}.generators.map(g => g.arrayForm)).toEqual([[1, 0, 2, 4, 3], [0, 2, 1, 4, 3]]);`]);
      } else if (c.fn === '.ranges' && c.self?.t === 'Indexed' && c.expected.includes('(None, None)')) {
        const call = tr.results.find(r => calleeName(r.node) === 'ranges');
        if (call === undefined) throw new P.Unprintable('missing index bounds');
        const bounds = new P.ResultOf(call.node);
        p.count(bounds);
        const expr = p.expr(bounds);
        const noMatch = p.importName('index', 'isNoMatch');
        p.helpers.add('sympyStr');
        body = p.finish([...p.lines, `expect(sympyStr(${expr}.map(r => ${noMatch}(r) ? [null, null] : r), 'ltt')).toBe(${P.quote(c.expected)});`]);
      } else if (c.fn === '.tomatrix' && c.post === 'class:MutableDenseMatrix') {
        const expr = p.expr(fromLibrary(observed));
        const result = p.bind(expr);
        const matrix = p.importName('index', 'Matrix');
        const mutable = p.importName('index', 'MutableDenseMatrix');
        const value = tr.unwrap(observed);
        passing = value instanceof tr.unwrap(sj.MutableDenseMatrix) ||
          typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === tr.unwrap(sj.Matrix).prototype;
        body = p.finish([...p.lines, `expect(${result} instanceof ${mutable} || Object.getPrototypeOf(${result}) === ${matrix}.prototype).toBe(true);`]);
      } else if (c.self?.t === 'ArrayComprehensionMap' && c.fn === '.doit' && c.raises === 'ValueError') {
        const callback = c.self['function'] as Tree;
        const vars = callback['params'] as Tree[];
        const limits = (c.self['limits'] as Tree[]).map(limit => limit['items'] as Tree[]);
        const parts = tr.record(() => ({
          vars: vars.map(H.deserialize), body: H.deserialize(callback['body'] as Tree),
          limits: limits.map(limit => limit.map(H.deserialize)),
        })).value;
        const signature = p.expr(parts.vars);
        const expression = p.expr(parts.body);
        const bounds = parts.limits.map(limit => p.expr(limit));
        const lambda = p.importName('index', 'Lambda');
        const map = p.importName('index', 'ArrayComprehensionMap');
        body = p.finish([...p.lines, `const callback = ${lambda}(${signature}, ${expression});`,
          `const comprehension = ${map}((value: number) => callback.call(value), ${bounds.join(', ')});`,
          'expect(() => comprehension.doit()).toThrow(RangeError);']);
      } else if (c.sparseExpected !== undefined) {
        // Comparing printed arrays would enumerate implicit zero entries.
        const actual = fromLibrary(observed);
        const reference = tr.record(() => H.deserialize(c.sparseExpected!)).value;
        p.count(actual);
        p.count(reference);
        const result = p.bind(p.expr(actual));
        const expected = p.expr(reference);
        const array = p.importName('index', 'NDimArray');
        body = p.finish([...p.lines, `expect(${result} instanceof ${array} && ${result}.equals(${expected})).toBe(true);`]);
      } else if (c.fn === '.__ne__' && c.self?.t === 'NDimArray' && c.args?.[0]?.t === 'NDimArray' &&
          c.self['entries'] !== undefined && c.args[0]['entries'] !== undefined) {
        const equality = tr.results.find(r => r.node.k === 'method' && r.node.name === 'equals');
        if (equality === undefined) throw new P.Unprintable('missing sparse equality comparison');
        const call = p.expr(new P.ResultOf(equality.node));
        body = p.finish([...p.lines, `expect(${call}).toBe(false);`]);
      } else if (floatingSolve !== undefined) {
        const [expected, call, tolerance] = floatingSolve.args ?? [];
        const args = call?.['args'] as Tree[] | undefined;
        if (expected?.t !== 'Dict' || call?.t !== 'RuntimeOperation' || call['name'] !== '_linsolve' ||
          args?.length !== 2 || typeof tolerance?.['v'] !== 'number') {
          throw new P.Unprintable('missing floating-point linear system fixture');
        }
        const reference = H.deserialize(expected);
        if (!(reference instanceof H.JsDict)) throw new P.Unprintable('missing reference solution');
        const [equations, symbols] = args.map((tree) => p.expr(toPublic(H.deserialize(tree), [])));
        const solve = p.importName('index', '_linsolve');
        const map = p.importName('index', 'ExprMap');
        const checks = reference.entries.map(([symbol, value]) => {
          const key = p.expr(symbol);
          if (c.fn === '.keys') return `expect(solution.has(${key})).toBe(true);`;
          const abs = p.importName('index', 'Abs');
          const rhs = p.expr(value instanceof H.JsFloat ? value.v : value);
          return `expect(${abs}(solution.get(${key})!.sub(${rhs})).toNumber()).toBeLessThan(${tolerance['v']});`;
        });
        body = p.finish([...p.lines, `const solution = ${solve}(${equations}, ${symbols});`,
          `if (!(solution instanceof ${map})) throw new Error('Expected a solution map');`,
          `expect(solution.size).toBe(${reference.entries.length});`, ...checks]);
      } else if (attribute !== undefined) {
        // Python's AttributeError on reading an attribute: the property is absent (or its getter throws)
        const last = libraryError ? thrown.node : tr.results.at(-1)?.node;
        const receiver = last?.k === 'get' && last.name === attribute ? last.obj : last;
        if (receiver === undefined) throw new P.Unprintable('no library call');
        const r = new P.ResultOf(receiver);
        p.count(r);
        const e = p.expr(r);
        p.helpers.add('attributeAbsent');
        // the test passes when the attribute is absent, whichever error its getter throws
        const object = tr.valueAt.get(receiver);
        if (object !== undefined) passing = tr.quiet(() => helpers.attributeAbsent(object, attribute));
        body = p.finish([...p.lines, `expect(attributeAbsent(${e}, ${P.quote(attribute)})).toBe(true);`]);
      } else if (passing && c.raises === 'StopIteration' && c.fn === 'itermonomials' && c.iteratorItem !== undefined) {
        const call = tr.results.find(r => calleeName(r.node) === 'itermonomials');
        if (call === undefined) throw new P.Unprintable('no monomial enumeration');
        const result = p.expr(new P.ResultOf(call.node));
        body = p.finish([...p.lines, `expect(${result}.length).toBeLessThanOrEqual(${c.iteratorItem});`]);
      } else if (libraryError && c.fn === 'RootSum' && c.raises === 'ValueError' &&
        c.args?.length === 2 && c.args[1]?.t === 'JsLambda') {
        const callback = H.deserialize(c.args[1]);
        if (!(callback instanceof H.JsLambda) || callback.vars.length !== 1 || !callback.vars[0]?.equals(callback.body)) {
          throw new P.Unprintable('unsupported RootSum callback fixture');
        }
        // The callback must return normally so the test detects accidental callback invocation.
        const poly = p.expr(H.deserialize(c.args[0]!));
        const rootSum = p.importName('index', 'RootSum');
        const expr = p.importName('index', 'Expr');
        body = p.finish([...p.lines, '// @ts-expect-error -- RootSum only accepts a symbolic Lambda',
          `expect(() => ${rootSum}(${poly}, undefined, (value: ${expr}) => value)).toThrow(RangeError);`]);
      } else if (c.raises !== undefined) {
        // the call that is expected to raise: the one that threw, or for a case that did not raise, the last call;
        // an error the replay raised itself (its emulation of Python) has no library call to test
        const replayError = observation !== undefined && 'error' in observation && observation['error'] !== undefined;
        if (!libraryError && replayError) throw new P.Unprintable('the error comes from the replay, not from the library');
        const node = libraryError ? thrown.node : tr.results.at(-1)?.node;
        if (node === undefined) throw new P.Unprintable('no library call');
        const cls = RAISES[c.raises] ?? c.raises;
        const global = ['RangeError', 'TypeError', 'Error', 'SyntaxError', 'ReferenceError'].includes(cls);
        // the entry point that exports the error class (the root first)
        const home = global ? 'index' : ERROR_HOMES.find(([, ns]) => Reflect.get(ns, cls) !== undefined)?.[0];
        if (home === undefined) throw new P.Unprintable(`the error class ${cls} is not public`);
        const r = new P.ResultOf(node);
        p.count(r);
        // the mutating methods (returning nothing) that brought the receiver to its state before the call
        for (const x of tr.results) if (x.node !== node && x.node.k === 'method' && x.value === undefined && p.uses_(x.node.obj)) p.effect(x.node);
        const e = p.expr(r);
        const statement = `expect(() => ${e}).toThrow(${global ? cls : p.importName(String(home), cls)});`;
        const invalidPuiseuxOperand = c.module === 'sympy.polys.tests.test_puiseux' && c.raises === 'TypeError' &&
          [c.self, ...(c.args ?? [])].some(input => input?.t === 'Js' && input['v'] === null);
        const invalidMatrixSet = c.fn === 'MatrixSet' && c.raises === 'TypeError' && c.args?.[2]?.t === 'Tuple';
        const assertion = [...(rejected.has(id) || invalidPuiseuxOperand || invalidMatrixSet ? ['// @ts-expect-error -- the public types reject the call as well'] : []), statement];
        if (c.divideError) {
          const seterr = p.importName('index', 'seterr');
          body = p.finish([...p.lines, `const previous = ${seterr}({ divide: true });`, 'try {',
            ...assertion.map((line) => `  ${line}`), '} finally {', `  ${seterr}(previous);`, '}']);
        } else {
          body = p.finish([...p.lines, ...assertion]);
        }
      } else if (c.fn === 'nfloat' && c.op === 'truthy' && c.post === undefined && c.pick === undefined
          && c.args?.[0]?.t === 'Matrix' && c.args.length === 1
          && Object.keys(c.kwargs ?? {}).length === 0 && c.resultOperations?.length === 1
          && c.resultOperations[0]?.fn === '.is_same'
          && c.resultOperations[0].args?.[0]?.t === 'Matrix'
          && (c.resultOperations[0].args.length === 1 || (c.resultOperations[0].args.length === 2
            && c.resultOperations[0].args[1]?.t === 'Js' && c.resultOperations[0].args[1]['v'] === null))
          && Object.keys(c.resultOperations[0].kwargs ?? {}).length === 0) {
        const input = c.args[0];
        const expected = c.resultOperations[0].args[0];
        const matrixClass = input['matrixClass'];
        if (matrixClass !== expected['matrixClass']
            || (matrixClass !== 'MutableDenseMatrix' && matrixClass !== 'ImmutableDenseMatrix')) {
          throw new P.Unprintable('unsupported nfloat matrix classes');
        }
        const lhs = p.expr(H.deserialize(input));
        const rhs = p.expr(H.deserialize(expected));
        const entry = `(entry) => ${p.importName('index', 'nfloat')}(entry, 15, false)`;
        const immutable = matrixClass === 'ImmutableDenseMatrix';
        const build = immutable ? p.importName('index', 'ImmutableMatrix') : `${p.importName('index', 'MutableDenseMatrix')}.from`;
        const source = immutable ? 'input.asExplicit()' : 'input';
        const comparison = immutable
          ? 'actual.constructor === expected.constructor && actual.asExplicit().isSame(expected.asExplicit())'
          : 'actual.isSame(expected)';
        body = p.finish([...p.lines, `const input = ${lhs};`, `const expected = ${rhs};`,
          `const actual = ${build}(${source}.map(${entry}));`,
          `expect(${comparison}).toBe(${c.expected === 'True'});`]);
        // The explicit assertion already covers the replay's matrix comparison.
        loweredMatrixNfloat = true;
      } else if (c.fn === '.is_same' && c.self && c.args?.[0] && c.args[1]?.t === 'JsFunc') {
        const comparator = c.args[1]['name'];
        if (comparator !== 'equal_valued' && comparator !== 'math.isclose') throw new P.Unprintable('unknown numeric comparison');
        const approx = comparator === 'equal_valued' ? p.importName('index', 'equalValued') : 'pyIsClose';
        if (approx === 'pyIsClose') p.helpers.add(approx);
        const lhs = p.expr(H.deserialize(c.self));
        const rhs = p.expr(H.deserialize(c.args[0]));
        const same = p.importName('index', 'isSame');
        const expected = equivalentForm && outcome.got !== undefined && H.matchesSympyErratum(c as never, outcome.got) ? outcome.got : c.expected;
        body = p.finish([...p.lines, `expect(${same}(${lhs}, ${rhs}, ${approx})).toBe(${expected === 'True'});`]);
      } else if (unit && c.fn === '.cartan_type' && c.module === 'sympy.liealgebras.tests.test_root_system' &&
          c.expected === 'TypeA()' && c.self) {
        const root = p.expr(H.deserialize(c.self));
        const type = p.importName('index', 'TypeA');
        body = p.finish([...p.lines, `expect(${root}.cartanType).toEqual(new ${type}(3));`]);
      } else if (unit && c.fn === 'sympify' && c.op === 'is' && c.args?.[0]?.t === 'UFnClass') {
        const call = tr.results.find((r) => calleeName(r.node) === 'sympify')?.node;
        if (call?.k !== 'call') throw new P.Unprintable('missing symbolic function conversion');
        const input = p.bind(p.expr(call.args[0]));
        const convert = p.importName('index', 'sympify');
        body = p.finish([...p.lines, `expect(${convert}(${input})).toBe(${input});`]);
      } else if (unit && ((c.fn === 'sympify' && c.op === 'is') || (c.fn === 'parse_expr' && c.expected === 'None')) &&
        (c.expected === 'True' || c.expected === 'False' || c.expected === 'None') &&
        c.args?.[0]?.t === 'Str' && c.args[0]['v'] === c.expected) {
        const call = tr.results.find((r) => calleeName(r.node) === 'parseValue');
        if (call === undefined) throw new P.Unprintable('missing literal parser call');
        const result = new P.ResultOf(call.node);
        p.count(result);
        const value = p.expr(result);
        body = p.finish([...p.lines, `expect(${value}).toBe(${c.expected.toLowerCase().replace('none', 'null')});`]);
      } else if (unit && c.self?.t === 'SingletonRegistry' && observed instanceof H.JsList &&
        c.args?.[0]?.t === 'Str' && String(c.args[0]['v']).trimStart().startsWith('[')) {
        const call = tr.results.find((r) => calleeName(r.node) === 'parseValue');
        if (call === undefined) throw new P.Unprintable('missing list parser call');
        const result = new P.ResultOf(call.node);
        p.count(result);
        const value = p.expr(result);
        body = p.finish([...p.lines, `expect(sympyStr(${value})).toBe(${P.quote(c.expected)});`]);
      } else if (unit && c.op === 'is' && (c.fn === 'sympify' || c.fn === 'strict_sympify') &&
        c.identityInput?.length === 1 && c.identityInput[0] === 0 && c.args?.[0]?.t === 'Poly') {
        const input = p.bind(p.expr(H.deserialize(c.args[0])));
        const convert = p.importName('index', 'sympify');
        const opts = c.fn === 'strict_sympify' ? ', { strict: true }' : '';
        body = p.finish([...p.lines, `expect(${convert}(${input}${opts})).toBe(${input});`]);
      } else if (unit && c.fn === 'count_ops' && c.op === 'is not' &&
        (c.singleton === 'Zero' || c.singleton === 'One') && observation && typeof observation['value'] === 'number') {
        // A nonvisual count is a native number, whereas S.Zero and S.One are symbolic atoms.
        const call = tr.results.find((r) => calleeName(r.node) === 'countOps');
        if (call === undefined) throw new P.Unprintable('a count with no countOps call');
        const countValue = p.expr(new P.ResultOf(call.node));
        body = p.finish([...p.lines, `expect(typeof ${countValue}).toBe('number');`]);
      } else if (unit && (c.op === '==' || c.op === '!=') && c.expectedOperand?.t === 'FactLogic' &&
        observation && 'value' in observation) {
        // Python's fact logic compares structure even when the operand order printed by a set differs.
        indexResults();
        const left = fromLibrary(toPublic(observation['value'], []));
        const right = H.deserialize(c.expectedOperand);
        p.count(left);
        p.count(right);
        const lhs = p.expr(left);
        const rhs = p.expr(right);
        p.helpers.add('pyEquals');
        body = p.finish([...p.lines, `expect(pyEquals(${lhs}, ${rhs})).toBe(${c.op === '=='});`]);
      } else if (unit && c.op === '==' && c.expectedOperand?.t === 'Js' && typeof c.expectedOperand['v'] === 'boolean' &&
        observation && observation['value'] instanceof sj.Rational) {
        // Python bools act as integers in a Rational comparison; SymPy Boolean atoms are distinct.
        const left = p.expr(observation['value']);
        const right = Number(c.expectedOperand['v']);
        body = p.finish([...p.lines, `expect(${left}.equals(${right})).toBe(true);`]);
      } else if (c.op === '!=' && c.expectedOperand && observation && 'value' in observation && observation['value'] instanceof sj.Expr && c.expectedOperand.t !== 'SympifiableMatrix') {
        // Python's != compares structure: two objects may print alike (a ring generator and its symbol)
        const left = observation['value'];
        const right = H.deserialize(c.expectedOperand);
        if (!(right instanceof sj.Expr) && typeof right !== 'string') throw new P.Unprintable('an operand that is not an expression or a string');
        passing = !tr.quiet(() => tr.unwrap(left).equals(tr.unwrap(right)));
        const lhs = p.expr(left);
        const rhs = p.expr(right);
        body = p.finish([...p.lines, `expect(${lhs}.equals(${rhs})).toBe(false);`]);
      } else if (c.fieldResult !== undefined && c.post === undefined && observation && typeof observation['value'] === 'boolean') {
        // `F.of_type(a) and a == b`: the element is of the field's type, a ModularInteger, and equal to b
        const last = (name: string): TraceNode | undefined => [...tr.results].reverse().find((r) => r.node.k === 'method' && r.node.name === name)?.node;
        const ofType = last('ofType');
        const equal = last('equals');
        if (ofType?.k !== 'method' || equal?.k !== 'method' || !(ofType.args[0] instanceof tr.Snap) || ofType.args[0].node !== equal.obj) throw new P.Unprintable('a field membership that the replay decided without the library');
        const valueAt = (n: TraceNode): unknown => tr.unwrap([...tr.results].reverse().find((r) => r.node === n)?.value);
        const actual = valueAt(ofType) === true && tr.valueAt.get(equal.obj) instanceof sj.ModularInteger && valueAt(equal) === true;
        if (actual !== observation['value']) throw new P.Unprintable(`the printed result differs (${String(actual)})`);
        const element = new P.ResultOf(equal.obj);
        const checks = [new P.ResultOf(ofType), new P.ResultOf(equal)];
        p.count(element);
        p.count(element);
        checks.forEach((x) => p.count(x));
        const v = p.expr(element);
        const [a, b] = checks.map((x) => p.expr(x));
        body = p.finish([...p.lines, `expect(${a} && ${v} instanceof ${p.importName('index', 'ModularInteger')} && ${b}).toBe(${c.expected === 'True'});`]);
      } else if (unit && passing && H.namedStatsArgsFixture(replay as never)) {
        const named = c.self?.['cls'] === 'Foo';
        const fixture = named ? p.importName('checks', 'NamedStatsArgs') : p.importName('index', 'UnspecifiedDistribution');
        const args = (c.self?.['args'] as Tree[]).map(tree => p.expr(H.deserialize(tree)));
        const receiver = `new ${fixture}([${args.join(', ')}])`;
        const member = c.fn.slice(1);
        if (attribute !== undefined) {
          p.helpers.add('attributeAbsent');
          body = p.finish([...p.lines, `expect(attributeAbsent(${receiver}, ${P.quote(member)})).toBe(true);`]);
        } else {
          body = p.finish([...p.lines, `expect(sympyStr(${receiver}.${member})).toBe(${P.quote(c.expected)});`]);
        }
      } else if (unit && passing && c.module === 'sympy.stats.tests.test_continuous_rv' &&
          c.test === 'test_single_normal' && c.line === 70) {
        indexResults();
        const lhs = p.expr(fromLibrary(observed));
        // The full real interval prints as Reals in symjs, including inside a set operation.
        body = p.finish([...p.lines, `expect(sympyStr(${lhs})).toBe(${P.quote(c.expected.replace('Interval(-oo, oo)', 'Reals'))});`]);
      } else if (passing && textOperand !== undefined && (c.fn === '.rewrite' || c.self?.t === 'Stats' && c.fn === '.__call__')) {
        // Re-emit the call before Python's whitespace-insensitive string comparison.
        tr.resetResults();
        let raw: unknown;
        tr.record(() => H.runCase({ ...replay, resultOperations: replay.resultOperations?.slice(0, -1) } as never,
          event => { if ('value' in event) raw = event.value; }));
        indexResults();
        const lhs = p.expr(fromLibrary(raw));
        const expected = textOperand.replace(/\s+/g, '');
        body = p.finish([...p.lines, `expect(sympyStr(${lhs}).replace(/\\s+/g, '')).toBe(${P.quote(expected)});`]);
      } else if (passing && c.post === 'dict' && c.fn === '.items' && c.self?.t === 'Stats') {
        const law = H.deserialize(c.self);
        if (!(law instanceof sj.SingleFiniteDistribution)) throw new P.Unprintable('expected a finite distribution');
        const lhs = p.expr(law);
        p.helpers.add('sympyMatches');
        body = p.finish([...p.lines, `expect(sympyMatches(${lhs}.dict, ${P.quote(c.expected)})).toBe(true);`]);
      } else if (unit && passing && c.module === 'sympy.stats.tests.test_finite_rv' && c.fn === '.keys' &&
          c.post === 'set' && c.self?.t === 'Dict' && c.src.includes('.subs(') &&
          (c.test === 'test_dice' || c.test === 'test_binomial_symbolic' || c.test === 'test_hypergeometric_symbolic')) {
        // The snapshot starts at keys() on the evaluated table. Rebuild the symbolic law and substitute first.
        for (const name of ['Density', 'FiniteDensity', 'Sym', 'rational', 'subs']) p.importName('index', name);
        p.helpers.add('asInstance');
        p.helpers.add('pySet');
        p.helpers.add('sympyMatches');
        const n = "const n = new Sym('n', { positive: true });";
        const [setup, bindings] = c.test === 'test_dice'
          ? [[n, 'const law = new DieDistribution([n]);'], '[[n, rational(4)]]']
          : c.test === 'test_binomial_symbolic'
            ? [[n, "const p = new Sym('p', { positive: true });", 'const law = new BinomialDistribution([n, p, rational(1), rational(0)]);'], '[[n, rational(4)]]']
            : [[n, "const N = new Sym('N', { positive: true });", "const m = new Sym('m', { positive: true });",
                'const law = new HypergeometricDistribution([N, m, n]);'], '[[N, rational(3)], [m, rational(2)], [n, rational(1)]]'];
        p.importName('index', c.test === 'test_dice' ? 'DieDistribution' :
          c.test === 'test_binomial_symbolic' ? 'BinomialDistribution' : 'HypergeometricDistribution');
        body = p.finish([...setup,
          `const specialized = asInstance(subs(asInstance(law.dict, Density), ${bindings}), Density);`,
          'const masses = asInstance(specialized.compute(), FiniteDensity);',
          `expect(sympyMatches(pySet(masses.keys()), ${P.quote(c.expected)})).toBe(true);`]);
      } else if (passing && c.post === 'set' && c.self?.t === 'Dict' && (c.fn === '.keys' || c.fn === '.items')) {
        const name = c.fn.slice(1);
        const dict = p.expr(H.expressionContainer(H.deserialize(c.self)));
        const output = `${dict}.${name}()`;
        const items = name === 'items' ? `${output}.map(([key, value]) => ${p.importName('index', 'Tuple')}(key, value))` : output;
        p.helpers.add('pySet');
        p.helpers.add('sympyMatches');
        body = p.finish([...p.lines, `expect(sympyMatches(pySet(${items}), ${P.quote(c.expected)})).toBe(true);`]);
      } else if (unit && passing && c.module === 'sympy.core.tests.test_numbers' &&
        (c.fn === '.__eq__' || c.fn === '.__ne__') && c.self && c.args?.[0]?.t === 'FnClass' &&
        typeof c.args[0]['name'] === 'string' && (c.expected === 'True' || c.expected === 'False')) {
        // Compare to the function object, without invoking it or passing a symbolic function application.
        const receiver = H.deserialize(c.self);
        const headName = c.args[0]['name'];
        if (!(receiver instanceof sj.Expr) || typeof Reflect.get(sj, headName) !== 'function') {
          throw new P.Unprintable('no numeric receiver or function head');
        }
        const lhs = p.expr(receiver);
        const head = p.importName('index', headName);
        const comparison = `${c.fn === '.__ne__' ? '!' : ''}${lhs}.equals(${head})`;
        body = p.finish([...p.lines, `expect(${comparison}).toBe(${c.expected === 'True'});`]);
      } else if (passing && observed instanceof sj.Monomial && (c.op === '==' || c.op === '!=')) {
        if (tr.quiet(() => helpers.monomialMatches(tr.unwrap(observed), c.expected)) !== (c.op === '==')) {
          throw new P.Unprintable('the monomial exponents do not reproduce the comparison');
        }
        indexResults();
        const result = p.expr(fromLibrary(observed));
        p.helpers.add('monomialMatches');
        body = p.finish([...p.lines, `expect(monomialMatches(${result}, ${P.quote(c.expected)})).toBe(${c.op === '=='});`]);
      } else if (unit && (c.op === '==' || c.op === '!=') && c.comparisonTree?.t === 'PublicObject' &&
        c.comparisonTree.cls === 'Subset' && observed instanceof sj.Subset) {
        const right = H.deserialize(c.comparisonTree);
        indexResults();
        const left = fromLibrary(observed);
        p.count(left);
        p.count(right);
        const lhs = p.expr(left);
        const rhs = p.expr(right);
        body = p.finish([...p.lines, `expect(${lhs}.equals(${rhs})).toBe(${c.op === '=='});`]);
      } else if (unit && c.op === '!=' && c.module === 'sympy.polys.tests.test_subresultants_qq_zz' &&
        c.comparisonTree?.t === 'Tuple' && observation && 'value' in observation) {
        // The extractor saves the right-hand sequence. Its call uses a prefix of the left-hand arguments.
        const comparison = /^assert (\w+)\(([^()]*)\) != (\w+)\(([^()]*)\)$/.exec(c.src.trim());
        const leftArgs = comparison?.[2]?.split(',').map(arg => arg.trim()) ?? [];
        const rightArgs = comparison?.[4]?.split(',').map(arg => arg.trim()) ?? [];
        const fn = comparison?.[3];
        if (comparison?.[1] !== c.fn || fn === undefined || leftArgs.length !== c.args?.length ||
          rightArgs.length === 0 || !rightArgs.every((arg, i) => arg === leftArgs[i])) {
          throw new P.Unprintable('no shared arguments for the sequence comparison');
        }
        indexResults();
        const left = fromLibrary(toPublic(observation['value'], []));
        let other: Record<string, unknown> | undefined;
        tr.record(() => H.runCase({ ...replay, fn, args: c.args?.slice(0, rightArgs.length) } as never,
          ev => { other = ev as Record<string, unknown>; }));
        if (!other || !('value' in other)) throw new P.Unprintable('no comparison sequence');
        indexResults();
        const right = fromLibrary(toPublic(other['value'], []));
        if (tr.quiet(() => helpers.pyEquals(deepUnwrap(left), deepUnwrap(right)))) {
          throw new P.Unprintable('the two computed sequences are equal');
        }
        p.count(left);
        p.count(right);
        p.helpers.add('pyEquals');
        const lhs = p.expr(left);
        const rhs = p.expr(right);
        body = p.finish([...p.lines, `expect(pyEquals(${lhs}, ${rhs})).toBe(false);`]);
      } else if (unit && c.op === '!=' && c.expectedOperand === undefined && c.comparisonTree && c.post === undefined && (c.category === 'polys' || c.category === 'geometry' || c.category === 'stats' && observed instanceof sj.RandomSymbol) && observation && 'value' in observation) {
        // Python's != of polynomial objects, geometric entities and random symbols: their own equality, not their printed forms
        indexResults();
        const left = fromLibrary(toPublic(observation['value'], []));
        const operand = H.deserialize(c.comparisonTree);
        const right = toPublic(operand instanceof H.JsDomain ? (operand.domain ?? operand) : operand, []);
        const actual = tr.quiet(() => helpers.pyEquals(deepUnwrap(left), tr.unwrap(right)));
        if (passing && actual) throw new P.Unprintable('the printed result differs (true)');
        p.count(left);
        p.count(right);
        p.helpers.add('pyEquals');
        const lhs = p.expr(left);
        const rhs = p.expr(right);
        body = p.finish([...p.lines, `expect(pyEquals(${lhs}, ${rhs})).toBe(false);`]);
      } else if (c.op === '==' && c.expectedOperand && observation && observation['value'] instanceof sj.Matrix) {
        const lhs = p.expr(observation['value']);
        const operand = c.expectedOperand;
        if (operand.t === 'SympifiableMatrix') {
          const rhs = p.expr(H.deserialize(operand['value'] as Tree));
          const convert = p.importName('index', 'sympify');
          const method = p.importName('index', 'sympifyMethod');
          const matrix = p.importName('index', 'Matrix');
          body = p.finish([...p.lines, `const rhs = ${convert}({ [${method}]: () => ${rhs} });`,
            `expect(rhs instanceof ${matrix} && ${lhs}.equals(rhs)).toBe(true);`]);
        } else {
          const rhs = p.expr(H.deserialize(operand));
          body = p.finish([...p.lines, `expect(${lhs}.equals(${rhs})).toBe(true);`]);
        }
      } else if (passing && c.fn === '.unify' && c.self?.t === 'ANP' && Array.isArray(c.pick) && c.pick.length === 1 && c.pick[0] === 0 &&
        (c.expected === 'QQ' || c.expected === 'ZZ')) {
        const method = tr.results.find(r => r.node.k === 'method' && r.node.name === 'unify' && Array.isArray(tr.unwrap(r.value)));
        if (method === undefined) throw new P.Unprintable('no domain unification call');
        const result = new P.ResultOf(method.node);
        p.count(result);
        const value = p.expr(result);
        body = p.finish([...p.lines, `expect(${value}[0]).toBe(${p.importName('index', c.expected)});`]);
      } else if (passing && c.fn === 'gaussian_coordinates') {
        const method = [...tr.results].reverse().find(r => r.node.k === 'method' && r.node.name === 'coordinates');
        if (method === undefined) throw new P.Unprintable('no Gaussian coordinate call');
        const value = p.expr(new P.ResultOf(method.node));
        const rational = p.importName('index', 'rational');
        body = p.finish([...p.lines,
          `expect(sympyStr(${value}.map(x => x === null ? null : ${rational}(x.numerator, x.denominator)), 't')).toBe(${P.quote(c.expected)});`]);
      } else if (unit && passing && c.module.startsWith('sympy.polys.agca.') && c.op === '==' && observation && (
        observation['value'] instanceof sj.Module || observation['value'] instanceof sj.ModuleElement ||
        observation['value'] instanceof sj.ModuleImplementedIdeal ||
        c.fn === '.in_terms_of_generators' || c.post === 'list'
      )) {
        const value = observation['value'];
        indexResults();
        const raw = tr.unwrap(value);
        let left: string;
        let right: string;
        p.helpers.add('pyEquals');
        const emitCoefficient = (coefficient: Expr): string =>
          `${p.importName('index', 'parse')}(${P.quote(tr.quiet(() => sj.str(coefficient)))})`;
        const emitVector = (vector: readonly Expr[]): string => `[${vector.map(emitCoefficient).join(', ')}]`;
        if (raw instanceof sj.Module && c.post === undefined) {
          const expected = tr.quiet(() => H.printedModule(c.expected, raw));
          left = p.expr(fromLibrary(value));
          if (expected === raw.ambient) {
            right = 'actual.ambient';
          } else {
            const generators = expected.gens.map(g => g.data);
            right = `actual.ambient.submodule(${generators.map(emitVector).join(', ')})`;
          }
          body = p.finish([...p.lines, `const actual = ${left};`, `expect(pyEquals(actual, ${right})).toBe(true);`]);
        } else if (raw instanceof sj.ModuleImplementedIdeal) {
          const expected = tr.quiet(() => H.printedModuleItems(c.expected).map(s => H.printedModuleCoefficient(s, raw.module)));
          left = p.expr(fromLibrary(value));
          right = `actual.ring.ideal(${expected.map(emitCoefficient).join(', ')})`;
          body = p.finish([...p.lines, `const actual = ${left};`, `expect(pyEquals(actual, ${right})).toBe(true);`]);
        } else if (raw instanceof sj.ModuleElement) {
          const expected = tr.quiet(() => H.printedModuleVector(c.expected, raw.module));
          if (c.fn === '.__mul__' && c.self?.t === 'DMP') {
            // Python's ring coefficient is dense. The public module takes the corresponding expression.
            const tree = c.self;
            const coefficient = tr.quiet(() => H.printedModuleCoefficient(H.fmt(H.deserialize(tree)), raw.module));
            const method = [...tr.results].reverse().find(r => r.node.k === 'method' && r.node.name === 'mul');
            if (method?.node.k !== 'method') throw new P.Unprintable('no module multiplication');
            left = `${p.expr(new P.ResultOf(method.node.obj))}.mul(${emitCoefficient(coefficient)})`;
          } else {
            left = p.expr(fromLibrary(value));
          }
          if (c.post === 'list') left = `Array.from(${left})`;
          right = Array.isArray(expected) ? emitVector(expected) : emitCoefficient(expected);
          body = p.finish([...p.lines, `expect(pyEquals(${left}, ${right})).toBe(true);`]);
        } else {
          const coefficients = value instanceof H.JsList ? value.items : [];
          const context = coefficients[0];
          if (!(context instanceof H.JsModuleCoefficient)) throw new P.Unprintable('no module coefficient context');
          const expected = tr.quiet(() => H.printedModuleItems(c.expected).map(s => H.printedModuleCoefficient(s, context.module)));
          const method = [...tr.results].reverse().find(r => r.node.k === 'method' && r.node.name === 'inTermsOfGenerators');
          if (method?.node.k !== 'method') throw new P.Unprintable('no module coefficient call');
          const receiver = new P.ResultOf(method.node.obj);
          p.count(receiver);
          const module = p.expr(receiver);
          left = p.expr(new P.ResultOf(method.node));
          right = emitVector(expected);
          body = p.finish([...p.lines, `const canon = (v: ${p.importName('index', 'Expr')}) => ${module}.ring.canon(v);`,
            `expect(pyEquals(${left}.map(canon), ${right}.map(canon))).toBe(true);`]);
        }
      } else if (c.memberCall !== undefined && c.post === undefined && observation !== undefined && 'value' in observation) {
        // `x in f(...)`: the item is among the items of the collection that the other call returns
        indexResults();
        const element = fromLibrary(toPublic(observation['value'], []));
        let other: Record<string, unknown> | undefined;
        const member = { module: c.module, category: Reflect.get(c, 'category') as unknown, src: c.src, expected: c.expected, ...c.memberCall };
        tr.record(() => H.runCase(member as never, (ev) => { other = ev as Record<string, unknown>; }));
        if (other === undefined || !('value' in other)) throw new P.Unprintable('no collection');
        indexResults();
        const collection = fromLibrary(toPublic(other['value'], []));
        const expected = c.op === 'truthy';
        const actual = tr.quiet(() => helpers.pyContains(deepUnwrap(collection), deepUnwrap(element)));
        if (passing && actual !== expected) throw new P.Unprintable(`the printed result differs (${String(actual)})`);
        p.count(element);
        p.count(collection);
        p.helpers.add('pyContains');
        const item = p.expr(element);
        body = p.finish([...p.lines, `expect(pyContains(${p.expr(collection)}, ${item})).toBe(${expected});`]);
      } else if (c.orderRelation !== undefined && c.orderBound !== undefined && c.post === undefined && observation !== undefined && 'value' in observation) {
        // `a <= f(...) < b`: one comparison of the result with a bound, decided by the library's relation
        indexResults();
        const left = fromLibrary(toPublic(observation['value'], []));
        const right = H.deserialize(c.orderBound);
        const name = ({ __lt__: 'Lt', __le__: 'Le', __gt__: 'Gt', __ge__: 'Ge' } as const)[c.orderRelation];
        const relation = tr.quiet(() => tr.unwrap(Reflect.get(sj, name))) as (a: unknown, b: unknown) => unknown;
        const expected = c.op === 'truthy';
        const actual = tr.quiet(() => relation(deepUnwrap(left), tr.unwrap(right)) === sj.S.true);
        if (passing && actual !== expected) throw new P.Unprintable(`the printed result differs (${String(actual)})`);
        p.count(left);
        p.count(right);
        const lhs = p.expr(left);
        body = p.finish([...p.lines, `expect(${p.importName('checks', 'ordered')}(${P.quote(name)}, ${lhs}, ${p.expr(right)})).toBe(${expected});`]);
      } else if (c.op === '==' && c.post === undefined && !libraryError && (c.fn === '.as_terms' ||
          c.fn === 'evalf' && c.args?.length === 3 && c.args[2]?.t === 'Dict')) {
        const raw = c.fn === 'evalf';
        const target = tr.results.find(r => calleeName(r.node) === (raw ? 'evalfRaw' : 'asTerms'));
        if (target === undefined) throw new P.Unprintable('no result for the reference tuple');
        const result = new P.ResultOf(target.node);
        p.count(result);
        const value = p.expr(result);
        const helper = raw ? 'rawEvalfRepr' : 'termsRepr';
        p.helpers.add(helper);
        const actual = tr.quiet(() => {
          const unwrapped = deepUnwrap(target.value);
          return raw ? helpers.rawEvalfRepr(unwrapped as ReturnType<typeof sj.evalfRaw>)
            : helpers.termsRepr(unwrapped as ReturnType<typeof sj.asTerms>);
        });
        passing = actual === c.expected;
        body = p.finish([...p.lines, `expect(${helper}(${value})).toBe(${P.quote(c.expected)});`]);
      } else if (libraryError) {
        if (passing) throw new P.Unprintable('an error for a passing case');
        const r = new P.ResultOf(thrown.node);
        p.count(r);
        const e = p.expr(r);
        body = p.finish([...p.lines, `expect(sympyStr(${e})).toBe(${P.quote(c.expected)});`]);
      } else {
        if (observation === undefined || !('value' in observation)) throw new P.Unprintable(outcome.status === 'error' ? 'an error outside the library' : 'no value');
        const kinds: string[] = [];
        indexResults();
        // A public multiplication table already has the nested Map representation of the Python dict.
        const table = c.fn === '.mult_tab' ? [...tr.results].reverse().find(r => r.node.k === 'method' && r.node.name === 'multTab') : undefined;
        const pub = table === undefined ? toPublic(observation['value'], kinds) : undefined;
        // Python's list(), len(list()), sorted() and set() of an iterator the library returned: the test iterates the iterator itself
        const iterated = c.post !== undefined && ITERATING.has(c.post) && Array.isArray(pub) ? iteratorList(pub) : undefined;
        const fromCase = (): unknown => {
          try {
            return fromLibrary(pub);
          } catch (e) {
            // the items an in-place function wrote into a literal argument: the test reads the argument after the call
            if (e instanceof P.Unprintable && c.mutatedArgument !== undefined && Array.isArray(pub)) return pub;
            throw e;
          }
        };
        // SymPy's None for a diagonal whose length is not decided: the library gives the unevaluated Min of the dimensions
        const undecided = c.fn === '.diagonal_length' && pub === null && c.expected === 'None' && passing ? undecidedLength() : undefined;
        // a method that SymPy runs in place, returning None, and the library answers with the changed object
        // (Matrix.simplify): the test compares the returned object with SymPy's receiver after the call
        const changed = c.selfAfter !== undefined && pub === null && c.expected === 'None'
          ? [...tr.results].reverse().find((r) => r.node.k === 'method' && r.node.name === c.fn.slice(1).replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase()) && isObjectLike(tr.unwrap(r.value))) : undefined;
        const returned = changed === undefined ? undefined : new P.ResultOf(changed.node);
        // a class that the library returned (classof): the exported class of the name SymPy printed
        // (a head that is not the export: the class test below, which compares prototypes)
        const compared = c.fn === '.func' && !c.args?.length && c.post === undefined ? comparedHead(c.expected) : undefined;
        const head = compared?.same === false && (c.op ?? '==') !== '!=' && c.op !== 'is not' ? undefined : compared;
        const classResult = head === undefined && pub instanceof H.TypeRef ? returnedClass(c.expected) : undefined;
        const pv = table !== undefined ? new P.ResultOf(table.node) : head?.result ?? classResult?.result ?? returned ?? undecided ?? iterated ?? fromCase();
        const value = deepUnwrap(iterated !== undefined ? pub : pv);
        const op = c.op ?? '==';
        const positive = !(op === '!=' || op === 'is not');
        const byValue = op === '==' && c.post === undefined && !c.text && value instanceof sj.ModularInteger && /^-?\d{1,15}$/.test(c.expected);
        // the assertion: a helper applied to the result, its printed form and the expected text
        let check: { call: (e: string) => string; actual: () => unknown; expected: unknown };
        const inferredGenerator = (c.self?.t === 'AlgebraicNumber' && (c.fn === '.minpoly' || c.fn === '.as_poly' && !c.args?.length))
          || (c.fn === 'minimal_polynomial' && c.args?.length === 1 && c.kwargs?.['x'] === undefined);
        const univariateReference = inferredGenerator ? /^Poly\((.+), ([A-Za-z_]\w*), domain='(ZZ|QQ)'\)$/.exec(c.expected) : null;
        if (c.post !== undefined) {
          const shown: string[] = [];
          toPublic(realValue, shown);
          const k = bracketsOf(observation['value'], c.brackets ?? '');
          const q = (x: string): string => (x ? `, ${P.quote(x)}` : '');
          const ks = shown.join('').replace(/l+$/, '');
          // a projection that the replay prints as True or False: a test of the result that reads it more than once
          const truth = (): boolean => {
            if (c.expected !== 'True' && c.expected !== 'False') throw new P.Unprintable(`printed with ${c.post}`);
            return c.expected === 'True';
          };
          const flag = (call: (b: string) => string, actual: (v: unknown) => boolean): typeof check => ({ call: (e) => call(p.bind(e)), actual: () => actual(value), expected: truth() });
          const cls = (name: string): string => p.importName('index', name);
          const post = c.post;
          const library = (name: string): unknown => tr.quiet(() => tr.unwrap(Reflect.get(sj, name)));
          const instanceOf = (v: unknown, name: string): boolean => { const C = library(name); return typeof C === 'function' && v instanceof C; };
          if (H.isPlotCoordinateTuple(c)) {
            check = flag((b) => `Array.isArray(${b}) && Object.isFrozen(${b})`, (v) => Array.isArray(v) && Object.isFrozen(tr.unwrap(v)));
          } else if (post.startsWith('class:')) {
            const name = post.slice(6);
            const NODES: Readonly<Record<string, string>> = { ArrayDerivative: 'ArrayDerivativeNode', RootSum: 'RootSumNode', SeqAdd: 'SeqAddNode', SeqExpr: 'SeqExprNode', SeqFormula: 'SeqFormulaNode', SeqMul: 'SeqMulNode', SeqPer: 'SeqPerNode' };
            if (name === 'MutableDenseMatrix') {
              check = flag((b) => `${b} instanceof ${cls('MutableDenseMatrix')} || (${b} instanceof ${cls('Matrix')} && ${b}.constructor === ${cls('Matrix')})`,
                (v) => v instanceof sj.MutableDenseMatrix || (v instanceof sj.Matrix && v.constructor === tr.unwrap(sj.Matrix)));
            } else if (name === 'MatrixBase') {
              check = flag((b) => `${b} instanceof ${cls('Matrix')} || ${b} instanceof ${cls('ImmutableMatrix')}`, (v) => v instanceof sj.Matrix || v instanceof sj.ImmutableMatrix);
            } else {
              const exported = NODES[name] ?? name;
              const C = library(exported);
              if (typeof C !== 'function' || !Reflect.get(C, 'prototype')) throw new P.Unprintable(`printed with ${post}`);
              check = flag((b) => `${b} instanceof ${cls(exported)}`, (v) => instanceOf(v, exported));
            }
          } else if (post.startsWith('head:')) {
            const HEADS: Readonly<Record<string, string>> = { FallingFactorial: 'ff' };
            const name = HEADS[post.slice(5)] ?? post.slice(5);
            check = flag((b) => `${b} instanceof ${cls('Expr')} && !(${b} instanceof ${cls('UndefFn')}) && ${cls('funcName')}(${b}) === ${P.quote(name)}`,
              (v) => v instanceof sj.Expr && !(v instanceof sj.UndefFn) && tr.quiet(() => sj.funcName(v)) === name);
          } else if (post === 'isinstance:BlockMatrix') {
            check = flag((b) => `${b} instanceof ${cls('BlockMatrix')}`, (v) => v instanceof sj.BlockMatrix);
          } else if (post.startsWith('isinstance:')) {
            const name = post.slice('isinstance:'.length);
            if (!(value instanceof sj.Expr)) throw new P.Unprintable(`printed with ${post}`);
            check = flag((b) => `${cls('isInstance')}(${b}, ${P.quote(name)})`, (v) => tr.quiet(() => sj.isInstance(v as never, name)));
          } else switch (post) {
            case 'sum-squares': check = { call: (e) => `sympyStr(${p.importName('checks', 'sumOfSquares')}(pyItems(${e})))`, actual: () => helpers.sympyStr(tr.quiet(() => sumOfSquares(helpers.pyItems(value)))), expected: c.expected }; break;
            case 'iterated-length': check = { call: (e) => `pyItems(${e}).length`, actual: () => helpers.pyItems(value).length, expected: Number(c.expected) }; break;
            case 'positive-length': check = { call: (e) => `pyLen(${e}) > 0`, actual: () => helpers.pyLen(value) > 0, expected: truth() }; break;
            case 'sorted': check = { call: (e) => `sympyStr(pySorted(${e})${q(ks)})`, actual: () => helpers.sympyStr(helpers.pySorted(value), ks), expected: c.expected }; break;
            // Python prints sets and dicts in hash order: the items are compared in any order
            case 'set': {
              if (c.op === 'truthy' || c.op === 'falsy') {
                check = { call: e => `pySet(${e}).size > 0`, actual: () => helpers.pySet(value).size > 0, expected: c.op === 'truthy' };
                break;
              }
              check = { call: (e) => `sympyMatches(pySet(${e}), ${P.quote(c.expected)}${q(ks)})`, actual: () => helpers.sympyMatches(helpers.pySet(value), c.expected, ks), expected: true }; break;
            }
            case 'dict': check = { call: (e) => `sympyMatches(pyDict(${e}), ${P.quote(c.expected)}${q(ks)})`, actual: () => helpers.sympyMatches(helpers.pyDict(value), c.expected, ks), expected: true }; break;
            case 'inequality': check = flag((b) => `${b} instanceof ${cls('Rel')} && ${b}.op !== 'Eq' && ${b}.op !== 'Ne'`, (v) => v instanceof sj.Rel && !['Eq', 'Ne'].includes(v.op)); break;
            case 'or-xor': check = flag((b) => `${b} instanceof ${cls('BoolOp')} && (${b}.className === 'Or' || ${b}.className === 'Xor')`, (v) => v instanceof sj.BoolOp && ['Or', 'Xor'].includes(v.className)); break;
            case 'pure-poly': check = flag((b) => `${b} instanceof ${cls('Poly')} && ${b}.pure`, (v) => v instanceof sj.Poly && v.pure); break;
            case 'iterable': check = { call: (e) => `${cls('iterable')}(${e})`, actual: () => tr.quiet(() => sj.iterable(value)), expected: truth() }; break;
            case 'matrix-cols':
              if (!(value instanceof sj.Matrix)) throw new P.Unprintable(`printed with ${post}`);
              check = { call: (e) => `asInstance(${e}, ${cls('Matrix')}).cols`, actual: () => tr.quiet(() => (value as InstanceType<typeof sj.Matrix>).cols), expected: Number(c.expected) };
              p.helpers.add('asInstance');
              break;
            case 'contains-text': case 'one-of-text': {
              const operands = c.textOperands;
              if (operands === undefined || typeof value !== 'string') throw new P.Unprintable(`printed with ${post}`);
              const [first] = operands;
              if (post === 'contains-text' && first === undefined) throw new P.Unprintable(`printed with ${post}`);
              check = post === 'one-of-text'
                ? { call: (e) => `[${operands.map(P.quote).join(', ')}].includes(${e})`, actual: () => operands.includes(value), expected: truth() }
                : { call: (e) => `${e}.includes(${P.quote(first ?? '')})`, actual: () => value.includes(first ?? ''), expected: truth() };
              break;
            }
            case 'str': check = { call: (e) => `pyStr(${e}${q(k)})`, actual: () => helpers.pyStr(value, k), expected: c.expected }; break;
            case 'repr': check = { call: (e) => `pyRepr(${e}${q(k)})`, actual: () => helpers.pyRepr(value, k), expected: c.expected }; break;
            case 'len': check = { call: (e) => `pyLen(${e})`, actual: () => helpers.pyLen(value), expected: Number(c.expected) }; break;
            case 'str-items': check = { call: (e) => `sympyStr(strItems(${e}))`, actual: () => helpers.sympyStr(helpers.strItems(value)), expected: c.expected }; break;
            case 'list': case 'tuple': {
              // the items are read once: an iterator that the replay did not step is consumed by reading it
              const listed = tr.quiet(() => helpers.pyItems(value));
              if (c.truthTest === 'length' && (op === 'truthy' || op === 'falsy')) {
                check = { call: (e) => `pyItems(${e}).length > 0`, actual: () => listed.length > 0, expected: op === 'truthy' };
                break;
              }
              // the items of an iterator have the brackets SymPy printed (tuples), when the replay recorded none:
              // the kinds are read from the expected text and used only if the result then prints exactly as expected
              const printed = [...c.expected].filter((ch) => ch === '(' || ch === '[').map((ch) => (ch === '[' ? 'l' : 't')).join('').replace(/l+$/, '');
              const exact = (kinds: string): boolean => tr.quiet(() => { try { return helpers.sympyStr(listed, kinds) === c.expected; } catch { return false; } });
              const kindsOfItems = !exact(ks) && exact(printed) ? printed : ks;
              // the same items up to list or tuple brackets and the MPQ notation of rational ground elements
              const alike = passing && !exact(kindsOfItems) && tr.quiet(() => { try { return helpers.sympyMatches(listed, c.expected, ks); } catch { return false; } });
              check = alike
                ? { call: (e) => (p.helpers.add('sympyMatches'), `sympyMatches(pyItems(${e}), ${P.quote(c.expected)}${q(ks)})`), actual: () => helpers.sympyMatches(listed, c.expected, ks), expected: true }
                : { call: (e) => `sympyStr(pyItems(${e})${q(kindsOfItems)})`, actual: () => helpers.sympyStr(listed, kindsOfItems), expected: c.expected };
              break;
            }
            default: throw new P.Unprintable(`printed with ${post}`);
          }
          const HELPERS: Readonly<Record<string, string[]>> = { 'sum-squares': ['pyItems'], str: ['pyStr'], repr: ['pyRepr'], len: ['pyLen'], 'positive-length': ['pyLen'], 'str-items': ['strItems'],
            list: ['pyItems'], tuple: ['pyItems'], 'iterated-length': ['pyItems'], sorted: ['pySorted'], set: ['pySet', 'sympyMatches'], dict: ['pyDict', 'sympyMatches'] };
          for (const h of HELPERS[post] ?? []) p.helpers.add(h);
        } else if (op === '!=' && c.expected === '0' && (value instanceof sj.Vector || value instanceof sj.Dyadic)) {
          const same = p.importName('index', 'isSame');
          const zero = p.importName('index', 'S');
          check = { call: (e) => `${same}(${e}, ${zero}.Zero)`, actual: () => sj.isSame(value, sj.S.Zero), expected: true };
        } else if (unit && c.fn === 'is_commutative' && c.module.startsWith('sympy.unify.') && op === 'falsy') {
          p.helpers.add('pyTruthy');
          check = { call: (e) => `pyTruthy(${e})`, actual: () => helpers.pyTruthy(value), expected: false };
        } else if (byValue) {
          check = { call: (e) => `pyEquals(${e}, ${c.expected})`, actual: () => helpers.pyEquals(value, Number(c.expected)), expected: true };
          p.helpers.add('pyEquals');
        } else if (c.truthTest !== undefined && (c.op === 'truthy' || c.op === 'falsy')) {
          // `assert f(x)` / `assert not f(x)`: Python's truth value of the result
          check = { call: (e) => `pyTruthy(${e})`, actual: () => helpers.pyTruthy(value), expected: c.op === 'truthy' };
          p.helpers.add('pyTruthy');
        } else if (c.text && !(equivalentForm && typeof value !== 'string')) {
          // (print() of a result in an equivalent form is compared as the same statement without print is)
          const ws = Boolean(c.ws);
          if (value === 'unknown' && c.expected === 'None' && pv instanceof P.ResultOf) {
            // print() of a three-valued result that SymPy gives as None: the library's 'unknown'
            check = { call: (e) => e, actual: () => value, expected: 'unknown' };
          } else if (unit && typeof value === 'string' && (c.fn === 'lambdify_call' ||
              c.fn === '.__getitem__' && c.self?.t === 'GrowableGrid')) {
            // The assertion checks a string value directly, without display formatting.
            check = { call: (e) => e, actual: () => value, expected: c.expected };
          } else if (typeof value === 'string') {
            // a result typed as a union with string (a root or a message) is narrowed to the string it is
            const narrow = narrowed.has(id);
            const expected = equivalentForm && outcome.got !== undefined && H.matchesSympyErratum(c as never, outcome.got)
              ? outcome.got : c.expected;
            check = { call: (e) => `text(${narrow ? `String(${e})` : e}${ws ? ', true' : ''})`, actual: () => helpers.text(value, ws), expected: helpers.text(expected, ws) };
          } else {
            // print(obj) of a result that is not text: Python's str() of the result
            // the brackets SymPy printed (a tuple the library gives as an array), when the result then prints exactly as expected
            const recorded = kinds.join('').replace(/l+$/, '');
            const printed = [...c.expected].filter((ch) => ch === '(' || ch === '[').map((ch) => (ch === '[' ? 'l' : 't')).join('').replace(/l+$/, '');
            const shows = (given: string): boolean => tr.quiet(() => { try { return helpers.text(helpers.pyStr(value, given), ws) === helpers.text(c.expected, ws); } catch { return false; } });
            const k = Array.isArray(value) && !shows(recorded) && shows(printed) ? printed : recorded;
            check = { call: (e) => `text(pyStr(${e}${k ? `, ${P.quote(k)}` : ''})${ws ? ', true' : ''})`, actual: () => helpers.text(helpers.pyStr(value, k), ws), expected: helpers.text(c.expected, ws) };
            p.helpers.add('pyStr');
          }
          if (check.call('').startsWith('text(')) p.helpers.add('text');
        } else if (c.op === '==' && (c.fn === '.n' || c.fn === '.evalf') && value instanceof sj.Float &&
          value.prec <= 53 && /^[+-]?\d+\.\d+(?:e[+-]?\d+)?$/i.test(c.expected) && c.src.trimEnd().endsWith(` == ${c.expected}`)) {
          const float = p.importName('index', 'Float');
          p.helpers.add('asInstance');
          check = { call: e => `asInstance(${e}, ${float}).value`, actual: () => value.value, expected: Number(c.expected) };
        } else if (passing && c.op === '==' && /^[+-]?inf$/.test(c.expected) &&
          (typeof value === 'number' || value instanceof sj.Special)) {
          const negative = c.expected.startsWith('-');
          const infinity = negative ? 'NegativeInfinity' : 'Infinity';
          if (typeof value === 'number') {
            const expected = negative ? -Infinity : Infinity;
            const constant = negative ? 'Number.NEGATIVE_INFINITY' : 'Number.POSITIVE_INFINITY';
            check = { call: e => `Object.is(${e}, ${constant})`, actual: () => Object.is(value, expected), expected: true };
          } else {
            const registry = p.importName('index', 'S');
            const reference = tr.quiet(() => tr.unwrap(negative ? sj.S.NegativeInfinity : sj.S.Infinity));
            check = { call: e => `Object.is(${e}, ${registry}.${infinity})`, actual: () => Object.is(value, reference), expected: true };
          }
        } else if (passing && value instanceof sj.Poly && univariateReference !== null) {
          // An inferred polynomial indeterminate can be renamed without changing the coefficients.
          const [, expression, generator, domain] = univariateReference;
          if (expression === undefined || generator === undefined || domain === undefined) throw new P.Unprintable('incomplete minimal polynomial');
          const indeterminate = tr.quiet(() => new sj.Sym(generator));
          const parse = p.importName('index', 'parse');
          const reference = `${parse}(${P.quote(expression)})`;
          const variable = `new ${p.importName('index', 'Sym')}(${P.quote(generator)})`;
          check = {
            call: e => `${p.importName('index', 'Poly')}.from(${e}.asExprAt([${variable}]), [${variable}], { domain: ${P.quote(domain)} }).eq(${reference})`,
            actual: () => sj.Poly.from(value.asExprAt([indeterminate]), [indeterminate], { domain }).eq(sj.parse(expression)),
            expected: true,
          };
        } else if (equivalentForm && outcome.got !== undefined && H.matchesSympyErratum(c as never, outcome.got)) {
          // SymPy's expected value is wrong (SYMPY_ERRATA): the test checks the registered correct value
          const k = kinds.join('').replace(/l+$/, '');
          check = { call: (e) => `sympyStr(${e}${k ? `, ${P.quote(k)}` : ''})`, actual: () => helpers.sympyStr(value, kinds.join('')), expected: outcome.got };
        } else if (equivalentForm) {
          // the same value in another form (equal at sample points, or simplify(a - b) == 0)
          const k = kinds.join('').replace(/l+$/, '');
          const input = inputOf(c);
          const ray = H.nseriesRealRay(c);
          const opts = `{ fn: ${P.quote(c.fn)}${input === undefined ? '' : `, input: ${P.quote(input)}`}${ray === undefined ? '' : `, ray: ${ray}`} }`;
          check = {
            call: (e) => `equivalent(sympyStr(${e}${k ? `, ${P.quote(k)}` : ''}), ${P.quote(c.expected)}, [${p.declaredSymbols().map((x) => x.token).join(', ')}], ${opts})`,
            actual: () => equivalent(helpers.sympyStr(value, kinds.join('')), c.expected, p.declaredSymbols().map((x) => new sj.Sym(x.name, x.assume)), { fn: c.fn, input, ray }),
            expected: true,
          };
          p.helpers.add('equivalent');
        } else {
          const k = kinds.join('').replace(/l+$/, '');
          const exact = classResult === undefined && head === undefined && tr.quiet(() => helpers.sympyStr(value, kinds.join(''))) === c.expected;
          if (head !== undefined) check = { call: (e) => `Object.is(${e}, ${p.importName('index', head.name)})`, actual: () => head.same, expected: true };
          else if (classResult !== undefined) check = { call: (e) => `${e}.prototype === ${p.importName('index', classResult.name)}.prototype`, actual: () => true, expected: true };
          else if (returned !== undefined) check = { call: (e) => `sympyStr(${e})`, actual: () => helpers.sympyStr(value), expected: c.selfAfter };
          else if (undecided !== undefined) check = { call: (e) => `sympyStr(${e})`, actual: () => helpers.sympyStr(value), expected: tr.quiet(() => helpers.sympyStr(value)) };
          // SymPy's None for "no solution" where the library returned EmptySet: the test checks the EmptySet
          else if (c.expected === 'None' && passing && positive && noSolution(value)) check = { call: (e) => `sympyStr(${e})`, actual: () => helpers.sympyStr(value), expected: 'EmptySet' };
          else if (exact || !passing || !positive) check = { call: (e) => `sympyStr(${e}${k ? `, ${P.quote(k)}` : ''})`, actual: () => helpers.sympyStr(value, kinds.join('')), expected: c.expected };
          else {
            // the same result up to the order of set items, list or tuple brackets and layout
            // or, for Python's == of a library object and an expression of another type (a Poly and its expression),
            // the printed right operand parsed with the test's symbols equals the result by the object's own equality
            let operand: { value: unknown; locals: string } | undefined;
            check = {
              call: (e) => {
                p.helpers.add(operand === undefined ? 'sympyMatches' : 'pyEquals');
                if (operand === undefined) return `sympyMatches(${e}, ${P.quote(c.expected)}${k ? `, ${P.quote(k)}` : ''})`;
                return `pyEquals(${e}, ${p.importName('index', 'parse')}(${P.quote(c.expected)}, { locals: { ${operand.locals} } }))`;
              },
              actual: () => {
                if (helpers.sympyMatches(value, c.expected, kinds.join(''))) return true;
                const parsed = op === '==' && c.post === undefined ? parsedOperand(c.expected, p.declaredSymbols()) : undefined;
                if (parsed === undefined || !helpers.pyEquals(value, parsed.value)) return false;
                operand = parsed;
                return true;
              },
              expected: true,
            };
          }
        }
        p.count(pv);
        // a mutating method of an object the test reads, or of an exported class (CRootOf.clearCache())
        // and the steps of an iterator before the step that the test reads (the second next(e))
        const scopedLatexSettings = unit && c.module === 'sympy.printing.tests.test_latex' && 'test' in c && c.test === 'test_global_settings' && 'line' in c && c.line === 3126;
        const latexSetup = scopedLatexSettings ? tr.results.find(r => calleeName(r.node) === 'setGlobalSettings') : undefined;
        const rootCacheFixture = unit && c.module === 'sympy.polys.tests.test_rootoftools' && 'test' in c && c.test === 'test_CRootOf_lazy';
        const read = new Set<TraceNode>();
        const step = (n: TraceNode): boolean => iterated === undefined && n.k === 'method' && n.name === 'next' && !read.has(n.obj) && !(p.used(n) && read.add(n.obj));
        for (const r of tr.results) {
          if (latexSetup !== undefined && r !== latexSetup && calleeName(r.node) === 'setGlobalSettings') continue;
          const fillsRootCache = rootCacheFixture && calleeName(r.node) === 'evalApprox';
          if (r.node.k === 'method' && (step(r.node) || r.value === undefined || fillsRootCache) && (p.uses_(r.node.obj) || r.node.obj.k === 'ref')) p.effect(r.node);
          else if (r.node.k === 'set' && p.uses_(r.node.obj)) p.effect(r.node);
        }
        // an in-place function or method (ddm_irref(a), Option.postprocess(options)) whose result is the argument it wrote into:
        // the call is made first
        let written: string | undefined;
        if (c.mutatedArgument !== undefined) {
          const target = pv instanceof P.ResultOf ? pv.node : tr.provenance(pv);
          const index = c.mutatedArgument;
          // the last call with the argument object the result is, or with a literal argument (a list of lists) of its length
          const writes = (n: TraceNode): boolean => {
            const arg = (n.k === 'call' && !isAbsenceTest(n)) || n.k === 'method' ? n.args[index] : undefined;
            return arg instanceof tr.Snap ? arg.node === target : target === undefined && Array.isArray(arg) && Array.isArray(value) && arg.length === value.length;
          };
          const last = [...tr.results].reverse().find((r) => writes(r.node));
          if (last === undefined) throw new P.Unprintable('an in-place call whose argument the test does not read');
          written = p.effectOn(last.node, index);
        }
        const e = written ?? p.expr(pv);
        const actual = tr.quiet(check.actual);
        // Python's != and `is not` compare structure: a different printed form satisfies them
        if (!positive && !c.text && c.post === undefined && !equivalentForm) passing = actual !== check.expected;
        // Python compares a finite field element with an int by value, which its printed form ("4 mod 7") does not show
        if (byValue || returned !== undefined || classResult !== undefined || (head !== undefined && positive)) passing = actual === check.expected;
        if (passing && (positive ? actual !== check.expected : actual === check.expected)) throw new P.Unprintable(equivalentForm ? 'an equivalent form that the declared symbols do not confirm' : `the printed result differs (${String(actual).slice(0, 40)})`);
        const lit = typeof check.expected === 'number' || typeof check.expected === 'boolean' ? String(check.expected) : P.quote(String(check.expected));
        const assertion = `expect(${check.call(e)})${positive ? '' : '.not'}.toBe(${lit});`;
        if (c.text) {
          const u = p.importName('index', 'pprintUseUnicode');
          const printer = latexSetup === undefined ? undefined : p.importName('index', 'LatexPrinter');
          const save = printer === undefined ? [] : [`const { imaginaryUnit } = ${printer}.globalSettings;`];
          const restore = printer === undefined ? [] : [`  ${printer}.setGlobalSettings({ imaginaryUnit });`];
          body = p.finish([`const unicode = ${u}(false);`, ...save, 'try {', ...p.lines.map((l) => `  ${l}`), `  ${assertion}`, '} finally {', ...restore, `  ${u}(unicode);`, '}']);
        } else body = p.finish([...p.lines, assertion]);
      }
    } catch (e) {
      if (e instanceof P.Unprintable) return todo(e.message);
      return todo(`the conversion failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`);
    }
    // a list or a truth value that the replay computed and then tested itself (hyperexpand removed every hyper)
    // is part of what the replay checks: a test without it would check less (the replay's own comparisons and
    // printer settings are not results)
    if (c.raises === undefined && !loweredMatrixNfloat) {
      const inspected = (v: unknown): boolean => typeof v === 'boolean' || Array.isArray(tr.unwrap(v));
      const own = c.post === undefined ? tr.results.slice(0, firstResults) : tr.results;
      const unused = own.filter((r) => (r.node.k === 'call' || r.node.k === 'method') && !isAbsenceTest(r.node) && !REPLAY_CALLS.has(calleeName(r.node)) && inspected(r.value) && !p.uses_(r.node) && !tr.inCallback(r.node));
      // they are checked only in a test that gives SymPy's result (a failing assertion would hide whether they hold)
      const checked = !unused.length ? [] : !passing ? undefined : integerLoop(p, c, own) ?? replayChecks(p, c, unused);
      if (checked === undefined) return todo('the replay tests a library result that the generated test does not use');
      if (checked.length) body = checked;
    }
    count(passing ? 'it' : 'it.fails');
    list.push({ ...base, kind: passing ? 'pass' : 'fails', body, imports: p.imports, helpers: p.helpers });
  };

  const only = process.env['ONLY'];
  // a test file holds the cases of several corpus modules; writing a subset would drop the others
  if (only && process.env['UPDATE_CORPUS_TESTS']) throw new Error('ONLY selects cases to inspect; UPDATE_CORPUS_TESTS writes every file');
  // CORPUS_KIND=doctest or unittest inspects one corpus
  const kind = process.env['CORPUS_KIND'];
  if (kind && process.env['UPDATE_CORPUS_TESTS']) throw new Error('CORPUS_KIND selects cases to inspect; UPDATE_CORPUS_TESTS writes every file');
  for (const c of kind === 'unittest' ? [] : readCases<CorpusCase>('doctest')) {
    if (only && !c.module.includes(only)) continue;
    convert(c, `doctests of ${c.module}`, (c.src.split('\n')[0] ?? '').slice(0, 100), false);
  }
  if (kind !== 'doctest' && (!only || 'sympy.polys.matrices.tests.test_linsolve'.includes(only))) {
    for (const c of readCases<CorpusCase>('unittest', 'polys')) {
      if (c.fn === 'close_solution_map' && c.module === 'sympy.polys.matrices.tests.test_linsolve') {
        linsolveComparisons.set(solutionKey(c.args?.[0]), c);
      }
    }
  }
  for (const c of kind === 'doctest' ? [] : readCases<CorpusCase>('unittest')) {
    if (only && !c.module.includes(only)) continue;
    convert(c, `${c.module.replace(/\./g, '/')}.py`, `${c.test ?? ''}:${c.line ?? ''}`, true);
  }
  console.log([...tally].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}\t${k}`).join('\n'));

  if (process.env['TODOS']) {
    // the cases that are not passing tests, with their reasons (for inspection)
    const rows = [...out].flatMap(([file, cases]) => cases.filter((c) => c.kind !== 'pass').map((c) => ({ file, kind: c.kind, reason: c.reason, group: c.group, src: c.src, expected: c.expected, id: c.id })));
    writeFileSync(process.env['TODOS'], JSON.stringify(rows, null, 1));
  }
  if (process.env['UPDATE_CORPUS_TESTS']) {
    // this shard's files; generate.ts type-checks all of them and records the cases with a type error
    const ranges: [string, [number, number, string][]][] = [];
    for (const [file, cases] of out) {
      const { text, lines } = render(file, cases);
      const path = `${TESTS}${file}.corpus.test.ts`;
      writeFileSync(path, text);
      ranges.push([path, lines]);
    }
    const raisingCases = [...converted].filter(([, v]) => v.raises).map(([id]) => id);
    writeFileSync(process.env['CORPUS_PART'] ?? `${ROOT}node_modules/.corpus-part.json`, JSON.stringify({ ranges, raisingCases }));
  } else if (process.env['PROBE']) {
    // the files of the selected cases beside the generated ones, to type-check and run them (for inspection)
    const ranges: [string, [number, number, string][]][] = [];
    for (const [file, cases] of out) {
      const { text, lines } = render(file, cases);
      writeFileSync(`${TESTS}${file}.probe.test.ts`, text);
      ranges.push([`${TESTS}${file}.probe.test.ts`, lines]);
    }
    if (process.env['PROBE'] !== '1') writeFileSync(process.env['PROBE'], JSON.stringify({ ranges, raisingCases: [...converted].filter(([, v]) => v.raises).map(([id]) => id) }));
  } else if (process.env['SHOW']) {
    const [file, cases] = [...out][0] ?? [];
    if (file !== undefined && cases !== undefined) console.log(render(file, cases.slice(0, Number(process.env['SHOW']))).text);
  }
  expect(tally.size).toBeGreaterThan(0);
});

function render(file: string, cases: Generated[]): { text: string; lines: [number, number, string][] } {
  const up = '../'.repeat(file.split('/').length);
  const here = up.slice(3) || './';
  const imports = new Map<string, Set<string>>();
  const helpers = new Set<string>();
  const preamble = HANDWRITTEN.files[file];
  for (const c of [...(preamble ? [{ kind: 'pass', body: [], imports: new Map(Object.entries(preamble.imports).map(([m, names]) => [m, new Set(names)])), helpers: new Set(preamble.helpers) }] : []), ...cases]) {
    if (c.kind === 'todo') continue;
    if (c.body.some((l) => l.includes('sympyStr('))) helpers.add('sympyStr');
    for (const [m, names] of c.imports) for (const n of names) {
      const set = imports.get(m) ?? new Set<string>();
      imports.set(m, set);
      set.add(n);
    }
    for (const h of c.helpers) helpers.add(h);
  }
  const hasTests = cases.some((c) => c.kind !== 'todo');
  const lines = [
    '// SPDX-License-Identifier: MIT',
    '// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project',
    '',
    `/** SymPy's doctests and unit tests of this module with SymPy's printed results. ${HEADER} */`,
    '',
    `import { describe, ${hasTests ? 'expect, ' : ''}it } from 'vitest';`,
    ...[...imports].filter(([, names]) => names.size > 0).sort().map(([m, names]) => `import { ${[...names].sort().join(', ')} } from '${m === 'checks' ? `${here}sympy-checks` : m === 'rde-checks' ? `${here}rde-checks` : m === 'wester' ? `${here}wester-checks` : m === 'harness' || m === 'unittest-harness' ? `${up}../../tools/sympy-corpus/${m}` : m === 'quantum' ? `${up}../physics-quantum/src` : `${up}src${MODULE_PATHS[m] ?? `/${m}`}`}';`),
    ...(helpers.size > (helpers.has('equivalent') ? 1 : 0) ? [`import { ${[...helpers].filter((h) => h !== 'equivalent').sort().join(', ')} } from '${here}sympy-str';`] : []),
    ...(helpers.has('equivalent') ? [`import { equivalent } from '${here}sympy-equivalent';`] : []),
    ...(preamble ? ['', ...preamble.lines] : []),
  ];
  const groups = new Map<string, Generated[]>();
  for (const c of cases) {
    const g = groups.get(c.group) ?? [];
    groups.set(c.group, g);
    g.push(c);
  }
  const ranges: [number, number, string][] = [];
  for (const [group, list] of groups) {
    lines.push('', `describe(${JSON.stringify(group)}, () => {`);
    const seen = new Map<string, number>();
    for (const c of list) {
      const n = (seen.get(c.name) ?? 0) + 1;
      seen.set(c.name, n);
      const title = JSON.stringify(n === 1 ? c.name : `${c.name} (${n})`);
      const start = lines.length + 1;
      if (c.kind === 'todo') {
        lines.push(`  // ${(c.reason ?? '').replace(/[\n\r\u2028\u2029]/g, ' ')}`, ...`${c.src}\n=> ${c.expected}`.split(/\r\n|[\n\r\u2028\u2029]/).map((l) => `  //   ${l}`), `  it.todo(${title});`);
      } else {
        lines.push(`  it${c.kind === 'fails' ? '.fails' : ''}(${title}, () => {`, ...(c.verbatim ? c.body : c.body.flatMap((l) => l.split('\n')).map((l) => `    ${l}`)), '  });');
      }
      ranges.push([start, lines.length, c.id]);
    }
    lines.push('});');
  }
  return { text: lines.join('\n') + '\n', lines: ranges };
}
