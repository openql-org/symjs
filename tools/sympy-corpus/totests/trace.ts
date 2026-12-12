// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Records the public-API calls that a replayed case makes.
 *
 * The exports of the symjs entry points are wrapped in proxies. Every call,
 * construction, method call and property read that goes through them becomes
 * a node of a program; objects that come out of the library are wrapped as
 * well, so later calls on them are recorded too. `program.ts` prints the nodes
 * that a result depends on as TypeScript.
 */

export type Node =
  | { k: 'ref'; module: string; name: string }
  | { k: 'call'; fn: Node; args: unknown[] }
  | { k: 'new'; cls: Node; args: unknown[] }
  | { k: 'get'; obj: Node; name: string | symbol }
  | { k: 'method'; obj: Node; name: string | symbol; args: unknown[] }
  | { k: 'set'; obj: Node; name: string; value: unknown }
  | { k: 'param'; fn: CallbackInfo; index: number };

/** A function that the replay passed into the library (a callback). */
export interface CallbackInfo {
  params: number;
  /**
   * The nodes created while the library ran the callback, by invocation, and its result; `from` is the
   * last library call or property read inside the callback, when it returned the callback's primitive result;
   * `primitives` are the arguments of the invocation that are not objects, by position.
   */
  bodies: { created: Node[]; result: unknown; from?: Node; exported?: Map<Node, number>; primitives?: unknown[] }[];
}

/** An argument as it was when the call was made: the node that last produced the object. */
export class Snap {
  constructor(readonly node: Node) {}
}

const nodeOf = new WeakMap<object, Node>();
const targetOf = new WeakMap<object, object>();
const proxyOf = new WeakMap<object, object>();
const callbackOf = new WeakMap<Function, CallbackInfo>();
const sourceOf = new WeakMap<Function, Function>();

// Function sources are read for parameter names; a wrapper reports the source of what it wraps.
const toSource = Function.prototype.toString;
Function.prototype.toString = function (this: Function): string {
  return toSource.call(sourceOf.get(this) ?? (targetOf.get(this) as Function | undefined) ?? this);
};

let log: Node[] | undefined;
let depth = 0;

/** The node that produced a value, if the value came out of the library. */
export function provenance(v: unknown): Node | undefined {
  return (typeof v === 'object' && v !== null) || typeof v === 'function' ? nodeOf.get(v as object) : undefined;
}

export function unwrap<T>(v: T): T {
  if ((typeof v === 'object' && v !== null) || typeof v === 'function') {
    const t = targetOf.get(v as object);
    if (t !== undefined) return t as T;
  }
  return v;
}

const madeInCallback = new WeakMap<Node, CallbackInfo>();

/** The library call was made by a callback the replay passed in (the printed callback makes it again). */
export function inCallback(n: Node): boolean {
  return madeInCallback.has(n);
}

/** The library calls of each run of a callback, in order. */
const runsOf = new WeakMap<CallbackInfo, Node[][]>();

/**
 * For a library call made by a callback that the library ran more than once: the calls at the same place in every
 * run (each run may give a value of another class), or `null` when the runs made different numbers of calls.
 * Undefined for any other node.
 */
export function callbackRuns(n: Node): Node[] | null | undefined {
  const info = madeInCallback.get(n);
  const runs = info === undefined ? undefined : runsOf.get(info);
  if (runs === undefined || runs.length < 2) return undefined;
  const place = runs.find((run) => run.includes(n))?.indexOf(n) ?? -1;
  const [first] = runs;
  if (place < 0 || first === undefined || runs.some((run) => run.length !== first.length)) return null;
  return runs.map((run) => run[place] as Node);
}

export function callbackInfo(f: Function): CallbackInfo | undefined {
  return callbackOf.get(f);
}

/** Run f without recording (the generator's own uses of the library). */
export function quiet<T>(f: () => T): T {
  depth++;
  try {
    return f();
  } finally {
    depth--;
  }
}

/** Run f and return the nodes recorded while it ran (only the outermost recording collects). */
export function record<T>(f: () => T): { value: T; nodes: Node[] } {
  const saved = log;
  log = [];
  try {
    return { value: f(), nodes: log };
  } finally {
    log = saved;
  }
}

function note(n: Node): Node {
  if (depth === 0) log?.push(n);
  return n;
}

const isObjectLike = (v: unknown): v is object => (typeof v === 'object' && v !== null) || typeof v === 'function';
const isFunctionValue = (v: unknown): boolean => typeof v === 'function' && Object.getOwnPropertyNames(v).some((k) => k !== 'length' && k !== 'name' && k !== 'prototype');
const isClass = (v: unknown): boolean => typeof v === 'function' && /^class[\s{]/.test(toSource.call(v));

/** The object that each node produced (its runtime class narrows the printed program's types). */
export const valueAt = new WeakMap<Node, object>();

/** Values the library returns to the replay are wrapped so that later uses are recorded. */
function wrapOut(v: unknown, n: Node): unknown {
  if (!isObjectLike(v)) return v;
  valueAt.set(n, targetOf.get(v) ?? v);
  if (targetOf.has(v)) return v;
  // an array is wrapped so that the objects read from it are wrapped too; a map is left as it is;
  // the items of both are registered by identity
  if (Array.isArray(v)) {
    registerItems(v, n);
    const p = arrayProxyFor(v);
    setProvenance(p, n);
    return p;
  }
  if (isPlainMap(v)) {
    registerItems(v, n);
    return v;
  }
  if (v instanceof Promise || v instanceof Set || v instanceof WeakMap || v instanceof RegExp) return v;
  // the items of a library class derived from Map (an ExprMap of angles) are reached from it too
  if (v instanceof Map) registerItems(v, n);
  const p = proxyFor(v);
  setNode(v, n);
  return p;
}

/** A Map that is only a container: a library class derived from Map (polynomial Options) is traced as an object. */
const isPlainMap = (v: unknown): v is Map<unknown, unknown> => v instanceof Map && Object.getPrototypeOf(v) === Map.prototype;

/** A plain container and its items, nested containers included, get the node that reaches them. */
function registerItems(v: unknown[] | Map<unknown, unknown>, n: Node): void {
  setProvenance(v, n);
  const item = (x: unknown, m: Node): void => {
    if (!isObjectLike(x)) return;
    valueAt.set(m, targetOf.get(x) ?? x);
    if ((Array.isArray(x) || isPlainMap(x)) && !targetOf.has(x)) registerItems(x, m);
    else setNode(x, m);
  };
  if (Array.isArray(v)) v.forEach((x, i) => item(x, { k: 'get', obj: n, name: String(i) }));
  else for (const [key, x] of v) item(x, { k: 'method', obj: n, name: 'get', args: [snap(key)] });
}

/** An array result whose object items come out wrapped, with the node of the item (later calls on them are recorded). */
function arrayProxyFor(v: unknown[]): unknown[] {
  const cached = proxyOf.get(v);
  if (cached !== undefined) return cached as unknown[];
  const p = new Proxy(v, arrayHandler);
  proxyOf.set(v, p);
  targetOf.set(p, v);
  return p;
}

const arrayHandler: ProxyHandler<unknown[]> = {
  get(target, prop) {
    const v: unknown = Reflect.get(target, prop);
    if (depth > 0 || typeof prop !== 'string' || !/^\d+$/.test(prop)) return v;
    // an item of a frozen array is the value itself (a proxy may not return another)
    const own = Reflect.getOwnPropertyDescriptor(target, prop);
    if (own !== undefined && !own.configurable && own.writable === false) return v;
    const self = nodeOf.get(target);
    // a primitive item (the flag of a (group, flag) pair) read from a library result is a result too
    if (!isObjectLike(v) && v !== undefined && self !== undefined) results.push({ node: { k: 'get', obj: self, name: prop }, value: v });
    if (!isObjectLike(v) || targetOf.has(v)) return v;
    if (self === undefined) return v;
    const known = nodeOf.get(v);
    if (known === undefined) return wrapOut(v, { k: 'get', obj: self, name: prop });
    // an item keeps the provenance it has (reading it again does not make this array its source)
    if (!Array.isArray(v)) return proxyOf.get(v) ?? wrapOut(v, known);
    const p = arrayProxyFor(v);
    if (nodeOf.get(p) === undefined) setProvenance(p, known);
    return p;
  },
};

function proxyFor(v: object): object {
  const cached = proxyOf.get(v);
  if (cached !== undefined) return cached;
  const p = new Proxy(v, handler);
  proxyOf.set(v, p);
  targetOf.set(p, v);
  return p;
}

/** An object that comes out of the library again gets the newer provenance (exports keep their name). */
function setNode(item: object, n: Node): void {
  const t = targetOf.get(item) ?? item;
  if (nodeOf.get(t)?.k === 'ref') return;
  setProvenance(t, n);
  const p = proxyOf.get(t);
  if (p !== undefined) setProvenance(p, n);
}

/** The provenance writes made while the arguments of a callback are wrapped, with the values they replace. */
let journal: [object, Node | undefined][] | undefined;

function setProvenance(o: object, n: Node): void {
  journal?.push([o, nodeOf.get(o)]);
  nodeOf.set(o, n);
}

/** The arguments of a call as they are now: library objects become snapshots of their provenance. */
function snap(v: unknown): unknown {
  if (typeof v === 'function' && callbackOf.has(v)) return v;
  if (isObjectLike(v)) {
    const n = nodeOf.get(v);
    if (n !== undefined && !Array.isArray(v) && !isPlainMap(v)) return new Snap(n);
    if (Array.isArray(v)) return n !== undefined && targetOf.has(v) ? new Snap(n) : v.map(snap);
    if (v instanceof Map) return new Map([...v].map(([a, b]) => [snap(a), snap(b)]));
    if (v instanceof Set) return new Set([...v].map(snap));
    if (Object.getPrototypeOf(v) === Object.prototype) {
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) o[k] = snap(x);
      return o;
    }
  }
  return v;
}

/** JavaScript's global constructors passed as type arguments (isSequence(x, String)): values, not callbacks. */
export const globalConstructors: ReadonlySet<unknown> = new Set([String, Number, Boolean, BigInt, Array, Map, Set, Object]);

/** Arguments the replay passes into the library are unwrapped; callbacks are recorded. */
function unwrapIn(v: unknown): unknown {
  // a class (a signature of predicate.register, a key of converter) is a value, not a callback
  if (typeof v === 'function' && (globalConstructors.has(v) || (!targetOf.has(v) && isClass(v)))) return v;
  if (typeof v === 'function' && !targetOf.has(v)) return traceCallback(v as (...a: unknown[]) => unknown);
  if (Array.isArray(v)) {
    const t = targetOf.get(v);
    if (t !== undefined) return t;
    // an array whose items pass unchanged is passed itself: an in-place function writes into the caller's array
    const items = v.map(unwrapIn);
    return items.every((x, i) => x === v[i]) ? v : items;
  }
  // a dict passes its entries unwrapped too (an option compared by identity: domain === EX)
  if (isPlainMap(v) && !targetOf.has(v)) {
    const entries = [...v].map(([k, x]) => [unwrapIn(k), unwrapIn(x)] as const);
    return [...v].every(([k, x], i) => entries[i]?.[0] === k && entries[i]?.[1] === x) ? v : new Map(entries);
  }
  if (isObjectLike(v)) {
    const t = targetOf.get(v);
    if (t !== undefined) return t;
    if (Object.getPrototypeOf(v) === Object.prototype) {
      const o: Record<PropertyKey, unknown> = {};
      for (const k of Reflect.ownKeys(v)) o[k] = unwrapIn(Reflect.get(v, k));
      return o;
    }
  }
  return v;
}

function traceCallback(f: (...a: unknown[]) => unknown): (...a: unknown[]) => unknown {
  const info: CallbackInfo = { params: f.length, bodies: [] };
  const g = function (this: unknown, ...args: unknown[]): unknown {
    const savedDepth = depth;
    const savedLog = log;
    depth = 0;
    const created: Node[] = [];
    log = created;
    // an argument, an item of it or an object read from it is a parameter only inside the callback: afterwards every
    // object has its earlier provenance again
    const earlier: [object, Node | undefined][] = [];
    const savedJournal = journal;
    journal = earlier;
    const start = results.length;
    // a function taking its arguments as a rest parameter (a Python lambda the replay interprets) has the parameters it is given
    info.params = Math.max(info.params, args.length);
    try {
      // the last argument first: an object that is an argument and an item of a later one (Array.map's element and array)
      // is the earlier parameter
      const wrapped = args.map((a, i) => [a, i] as const).reverse().map(([a, i]) => wrapOut(a, { k: 'param', fn: info, index: i })).reverse();
      const result = f.apply(this, wrapped);
      for (let i = start; i < results.length; i++) madeInCallback.set((results[i] as { node: Node }).node, info);
      const run = results.slice(start).map((r) => r.node);
      runsOf.set(info, [...(runsOf.get(info) ?? []), run]);
      // the last library result inside the callback, when the callback returned it
      const last = results.length > start ? results[results.length - 1] : undefined;
      const from = !isObjectLike(result) && last !== undefined && last.value === result ? last.node : undefined;
      // the arguments that are exports keep their names: they are parameters of this invocation all the same
      const exported = new Map<Node, number>();
      args.forEach((a, i) => { const n = isObjectLike(a) ? nodeOf.get(a) : undefined; if (n?.k === 'ref') exported.set(n, i); });
      const primitives = args.map((a) => (isObjectLike(a) ? undefined : a));
      info.bodies.push({ created, result: snap(result), ...(from === undefined ? {} : { from }), ...(exported.size ? { exported } : {}), primitives });
      return unwrapIn(result);
    } finally {
      depth = savedDepth;
      log = savedLog;
      journal = savedJournal;
      for (const [o, n] of earlier.reverse()) {
        if (n === undefined) nodeOf.delete(o);
        else nodeOf.set(o, n);
      }
    }
  };
  Object.defineProperty(g, 'length', { value: f.length });
  Object.defineProperty(g, 'name', { value: f.name });
  sourceOf.set(g, f);
  callbackOf.set(g, info);
  nodeOf.set(g, { k: 'param', fn: info, index: -1 });
  return g;
}

/** Run a library call and copy what it wrote into the unwrapped copies of array arguments back into the caller's arrays. */
function withWriteBack<T>(args: unknown[], real: unknown[], run: () => T): T {
  try {
    return run();
  } finally {
    args.forEach((a, i) => writeBack(a, real[i]));
  }
}

function writeBack(original: unknown, copy: unknown): void {
  if (!Array.isArray(original) || !Array.isArray(copy) || original === copy || targetOf.has(original)) return;
  for (let i = 0; i < copy.length; i++) {
    const x: unknown = copy[i];
    const o: unknown = original[i];
    if (Array.isArray(x) && Array.isArray(o) && x !== o) writeBack(o, x);
    else if (Array.isArray(x) ? x !== o : unwrap(o) !== x) original[i] = isObjectLike(x) ? proxyOf.get(x) ?? x : x;
  }
  original.length = copy.length;
}

function argsIn(args: unknown[]): unknown[] {
  return args.map(unwrapIn);
}

/** The arguments with the replay's functions replaced by their recorded wrappers. */
function withCallbacks(args: unknown[], real: unknown[]): unknown[] {
  return args.map((a, i) => withCallback(a, real[i]));
}

/** A value with its functions, in plain objects and arrays too, replaced by the wrappers that unwrapIn made for them. */
function withCallback(a: unknown, real: unknown): unknown {
  if (typeof a === 'function') return targetOf.has(a) ? a : real;
  if (Array.isArray(a) && Array.isArray(real) && !targetOf.has(a) && a.length === real.length && a.some((x) => typeof x === 'function' || isPlainObject(x))) {
    return a.map((x, i) => withCallback(x, real[i]));
  }
  if (isPlainObject(a) && isPlainObject(real) && Object.values(a).some((x) => typeof x === 'function' || Array.isArray(x) || isPlainObject(x))) {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(a)) o[k] = withCallback(x, real[k]);
    return o;
  }
  return a;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;

function recorded(args: unknown[]): unknown[] {
  return args.map(snap);
}

/** The library calls of the current recording with their results, in order. */
export const results: { node: Node; value: unknown }[] = [];
/** The library call that threw last, with its error. */
export let thrown: { node: Node; error: unknown } | undefined;

export function resetResults(): void {
  results.length = 0;
  thrown = undefined;
}

function invoke<T>(n: Node, run: () => T): unknown {
  // calls made by the library itself are not part of the program
  depth++;
  let out: T;
  try {
    out = run();
  } catch (e) {
    depth--;
    if (depth === 0) thrown = { node: n, error: e };
    throw e;
  }
  depth--;
  note(n);
  if (depth === 0) results.push({ node: n, value: out });
  return wrapOut(out, n);
}

const onTargetOf = new WeakMap<object, Map<PropertyKey, Function>>();

/** A method of a traced object that runs with the object itself as `this` when it is called on the proxy. */
function onTarget(target: object, prop: PropertyKey, method: (...a: unknown[]) => unknown): Function {
  let methods = onTargetOf.get(target);
  if (methods === undefined) onTargetOf.set(target, (methods = new Map()));
  const known = methods.get(prop);
  if (known !== undefined && sourceOf.get(known) === method) return known;
  const f = function (this: unknown, ...args: unknown[]): unknown {
    return Reflect.apply(method, this === proxyOf.get(target) ? target : this, args);
  };
  Object.defineProperty(f, 'name', { value: method.name });
  Object.defineProperty(f, 'length', { value: method.length });
  sourceOf.set(f, method);
  methods.set(prop, f);
  return f;
}

/** The exports that stand for an absent value (SymPy's None). */
const ABSENT_EXPORTS: ReadonlySet<string> = new Set(['NoMatch', 'Unsolved']);

const privateRead =(e: unknown): boolean => e instanceof TypeError && e.message.includes('private member');

const innerIterators = new WeakMap<Node, Node>();

/**
 * For an iterator that the iteration of a library object made by calling one of the object's own methods (a
 * traversal's generator): the node of that object, which a test iterates itself.
 */
export function iteratedObject(n: Node): Node | undefined {
  return innerIterators.get(n);
}

/** The iteration of a traced object: through the proxy, or again on the object itself when its first step reads a private field. */
function iterateOn(target: object, method: () => Iterator<unknown>): () => Iterator<unknown> {
  return function (this: unknown): Iterator<unknown> {
    const first = results.length;
    // the built-in iteration of a class derived from Map reads its internal slots: it runs on the object itself
    let it = Reflect.apply(method, target instanceof Map ? target : this, []) as Iterator<unknown>;
    let started = this !== proxyOf.get(target);
    const step: Iterator<unknown> = {
      next: (...a: [] | [unknown]) => {
        try {
          const fresh = !started;
          const r = it.next(...a);
          started = true;
          const self = fresh ? nodeOf.get(target) : undefined;
          if (self !== undefined) {
            for (const made of results.slice(first)) {
              const v = unwrap(made.value);
              if (made.node.k === 'method' && made.node.obj === self && isObjectLike(v) && typeof Reflect.get(v, 'next') === 'function') innerIterators.set(made.node, self);
            }
          }
          return r;
        } catch (e) {
          if (started || !privateRead(e)) throw e;
          started = true;
          it = Reflect.apply(method, target, []) as Iterator<unknown>;
          return it.next(...a);
        }
      },
      return: (value?: unknown) => it.return?.(value) ?? { done: true, value },
    };
    return Object.assign(step, { [Symbol.iterator]: () => step });
  };
}

/** The property is an accessor of the object or of its prototypes. */
function isGetter(target: object, prop: PropertyKey): boolean {
  for (let o: object | null = target; o !== null; o = Reflect.getPrototypeOf(o)) {
    const d = Reflect.getOwnPropertyDescriptor(o, prop);
    if (d !== undefined) return d.get !== undefined;
  }
  return false;
}

const handler: ProxyHandler<object> = {
  get(target, prop) {
    const self = nodeOf.get(target);
    let v: unknown;
    try {
      v = Reflect.get(target, prop, target);
    } catch (error) {
      if (depth === 0 && self !== undefined && typeof prop !== 'symbol') {
        thrown = { node: { k: 'get', obj: self, name: prop }, error };
      }
      throw error;
    }
    // a read-only property that cannot be reconfigured is the value itself (a proxy may not return another)
    const own = Reflect.getOwnPropertyDescriptor(target, prop);
    if (own !== undefined && !own.configurable && own.writable === false && typeof v === 'function') return v;
    // a method that library code reads from a traced object runs on the object itself (its private fields)
    if (depth > 0 && typeof v === 'function' && typeof target !== 'function' && !isClass(v)) return onTarget(target, prop, v as (...a: unknown[]) => unknown);
    // the iteration of a library object that is not itself an iterator reads it through the proxy (its items are
    // recorded), or the object itself when it reads its private fields (a solution set's items)
    if (prop === Symbol.iterator && typeof v === 'function' && typeof Reflect.get(target, 'next') !== 'function') return iterateOn(target, v as () => Iterator<unknown>);
    if (self === undefined || depth > 0 || !Reflect.has(target, prop) || prop === 'then' || typeof prop === 'symbol' || prop === 'prototype' || prop === 'constructor') return v;
    if (typeof v === 'function') {
      // an export reached as a member of a namespace (intpoly.polytopeIntegrate) is the traced export
      const exported = proxyOf.get(v as object);
      if (exported !== undefined && nodeOf.get(exported)?.k === 'ref') {
        // an export that a getter returns (expr.func is Mul) is a result read from the object
        if (isGetter(target, prop)) results.push({ node: { k: 'get', obj: self, name: prop }, value: exported });
        return exported;
      }
      // a class reached as a member of a namespace (intervalmath.interval) is constructed, not called as a method
      // so is a function value with properties of its own (the predicate Q.even, a function class): it is passed on as a value
      // (a proxy made inside a callback has lost its provenance after it: it is reached from the object again)
      if ((isClass(v) || isFunctionValue(v)) && !targetOf.has(v as object)) return exported !== undefined && nodeOf.has(exported) ? exported : wrapOut(v, { k: 'get', obj: self, name: prop });
      if (exported !== undefined || targetOf.has(v as object)) return v;
      const method = v as (...a: unknown[]) => unknown;
      // classes stored as properties (S.Integers is an object, Q.even a function) keep their identity
      const bound = function (this: unknown, ...args: unknown[]): unknown {
        const real = argsIn(args);
        return invoke({ k: 'method', obj: self, name: prop, args: recorded(withCallbacks(args, real)) }, () => withWriteBack(args, real, () => method.apply(target, real)));
      };
      Object.defineProperty(bound, 'name', { value: method.name });
      Object.defineProperty(bound, 'length', { value: method.length });
      sourceOf.set(bound, method);
      return bound;
    }
    if (!isObjectLike(v)) {
      // a primitive attribute (is_integer, p, name) read from a library object
      results.push({ node: { k: 'get', obj: self, name: prop }, value: v });
      return v;
    }
    const known = nodeOf.get(v);
    const n: Node = { k: 'get', obj: self, name: prop };
    if (known?.k === 'ref') {
      // an attribute of a library object that is absent (the lower bound of an Idx without a range) is a result
      if (ABSENT_EXPORTS.has(known.name) && self.k !== 'ref') results.push({ node: n, value: v });
      return wrapOut(v, known);
    }
    // a container attribute (shape, coeffs, a density's dict) is a result as a whole: the harness copies it item by item
    if (Array.isArray(v) || v instanceof Map || v instanceof Set) results.push({ node: n, value: v });
    // the item of an iterator step is a result too: the test reads it from the step, not from where it was made
    if (prop === 'value' && typeof Reflect.get(target, 'done') === 'boolean') results.push({ node: n, value: v });
    return wrapOut(v, n);
  },
  set(target, prop, value) {
    // an attribute that the replay assigns to a library object (astr.labelDisplacement = '>') is an effect on it
    const self = nodeOf.get(target);
    const done = Reflect.set(target, prop, unwrap(value), target);
    if (done && self !== undefined && self.k !== 'ref' && depth === 0 && typeof prop === 'string') results.push({ node: note({ k: 'set', obj: self, name: prop, value: snap(value) }), value: undefined });
    return done;
  },
  apply(target, thisArg, args) {
    const self = nodeOf.get(target);
    if (isClass(target)) return handler.construct!(target, args, target as Function);
    if (self === undefined || depth > 0) return Reflect.apply(target as (...a: unknown[]) => unknown, unwrap(thisArg), argsIn(args));
    const real = argsIn(args);
    return invoke({ k: 'call', fn: self, args: recorded(withCallbacks(args, real)) }, () => withWriteBack(args, real, () => Reflect.apply(target as (...a: unknown[]) => unknown, unwrap(thisArg), real)));
  },
  construct(target, args, newTarget) {
    const self = nodeOf.get(target);
    const real = argsIn(args);
    const nt = newTarget === proxyOf.get(target) ? target : newTarget;
    // the construction of a subclass that the replay defined (a test's own class) is not a library call
    if (self === undefined || depth > 0 || nt !== target) return Reflect.construct(target as new (...a: unknown[]) => object, real, nt as new (...a: unknown[]) => object);
    return invoke({ k: 'new', cls: self, args: recorded(withCallbacks(args, real)) }, () => Reflect.construct(target as new (...a: unknown[]) => object, real, nt as new (...a: unknown[]) => object)) as object;
  },
};

/** The exports of an entry point, each wrapped so that its uses are recorded. */
export function traceModule(ns: Record<string, unknown>, module: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, v] of Object.entries(ns)) {
    if (!isObjectLike(v)) {
      out[name] = v;
      continue;
    }
    const ref: Node = { k: 'ref', module, name };
    const cached = proxyOf.get(v);
    if (cached !== undefined) {
      out[name] = cached;
      continue;
    }
    const p = new Proxy(v, handler);
    proxyOf.set(v, p);
    targetOf.set(p, v);
    nodeOf.set(p, ref);
    nodeOf.set(v, ref);
    out[name] = p;
  }
  // the replay looks names up dynamically; a missing name reads as undefined like a namespace object's
  return new Proxy(out, { has: () => true, get: (t, k) => Reflect.get(t, k) });
}
