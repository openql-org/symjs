// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Prints recorded public-API calls (trace.ts) as TypeScript statements.
 */

import { gcd } from '../../../packages/symjs/src/core/numbers';
import { callbackInfo, globalConstructors, provenance, results, Snap, type CallbackInfo, type Node } from './trace';

export class Unprintable extends Error {}

/** A primitive result, printed as the library call that returned it. */
export class ResultOf {
  constructor(readonly node: Node) {}
}

/** The negation of a boolean result (Python's `!=` computed as the negation of `equals`). */
export class Negated {
  constructor(readonly inner: ResultOf) {}
}

/** The set of the items of an array result (Python's set of a list that SymPy returns as a set). */
export class SetOf {
  constructor(readonly inner: ResultOf) {}
}

/** The map of the (key, value) pairs of an array result (Python's dict of the pairs that SymPy returns as a dict). */
export class MapOf {
  constructor(readonly inner: ResultOf) {}
}

/** The items of an iterable result (Python's tuple of an intervalMembership), spread into an array. */
export class SpreadOf {
  constructor(readonly inner: ResultOf) {}
}

/** Code printed as it is (a constant the program declared). */
class Code {
  constructor(readonly text: string) {}
}

const IDENT = /^[A-Za-z_$][\w$]*$/;
const RESERVED = new Set(['break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield', 'let', 'static', 'implements', 'interface', 'package', 'private', 'protected', 'public', 'await']);

/** Functions whose arguments accept plain numbers for integers (ExprLike). */
const EXPR_LIKE = new Set(['add', 'mul', 'pow', 'sub', 'div', 'neg', 'sqrt', 'exp', 'log', 'sin', 'cos', 'tan', 'Eq', 'Ne', 'Lt', 'Le', 'Gt', 'Ge', 'rel']);

const isObjectLike = (v: unknown): v is object => (typeof v === 'object' && v !== null) || typeof v === 'function';

/** The names the package entry exports: another entry's export of the same name is imported under an alias. */
export const indexNames = new Set<string>();

/** A program under construction: the imports it needs and its statements. */
export class Program {
  readonly imports = new Map<string, Set<string>>();
  readonly lines: string[] = [];
  /** Helpers of tests/sympy-str.ts that the program uses. */
  readonly helpers = new Set<string>();
  private readonly names = new Map<Node, string>();
  private readonly uses = new Map<Node, number>();
  private readonly params = new Map<CallbackInfo, string[]>();
  private counter = 0;
  private readonly active = new Set<Node>();
  private readonly symbols = new Map<string, { token: string; name: string; assume: Record<string, boolean> }>();
  private indent = '';
  /** The depth of node-constructor operands being printed. */
  private inNew = 0;

  /**
   * `narrow` names the exported class to check a library value against (its runtime class), or `[]`
   * for an array (`Map` for a map); `typeName` gives the type of values (the items of a map literal);
   * `numbers` writes integers as number literals (Python ints that the public API takes as numbers);
   * `iteratorItems` gives the items of an iterator that the replay made (written as an array's iterator).
   */
  constructor(private readonly options: { narrow?: (n: Node) => string | undefined; typeName?: (values: unknown[], tuples?: boolean) => string | undefined; numbers?: boolean; iteratorItems?: (v: object) => readonly unknown[] | undefined } = {}) {}

  /** Count how often each node is referenced from the values that will be printed. */
  count(v: unknown, seen = new Set<unknown>()): void {
    if (v instanceof Negated || v instanceof SetOf || v instanceof SpreadOf || v instanceof MapOf) return this.count(v.inner, seen);
    const n = v instanceof ResultOf || v instanceof Snap ? v.node : provenanceOf(v);
    if (n !== undefined) {
      this.countNode(n, seen);
      return;
    }
    if (Array.isArray(v)) v.forEach((x) => this.count(x, seen));
    else if (v instanceof Map) for (const [a, b] of v) { this.count(a, seen); this.count(b, seen); }
    else if (v instanceof Set) for (const a of v) this.count(a, seen);
    else if (isPlain(v)) Object.values(v).forEach((x) => this.count(x, seen));
  }

  private countNode(n: Node, seen: Set<unknown>): void {
    this.uses.set(n, (this.uses.get(n) ?? 0) + 1);
    // a property read is printed in place: another use of it is another use of its object
    if (seen.has(n)) {
      if (n.k === 'get') this.countNode(n.obj, seen);
      return;
    }
    seen.add(n);
    switch (n.k) {
      case 'call': this.countNode(n.fn, seen); n.args.forEach((a) => this.count(a, seen)); break;
      case 'new': this.countNode(n.cls, seen); n.args.forEach((a) => this.count(a, seen)); break;
      case 'get': this.countNode(n.obj, seen); break;
      case 'method': this.countNode(n.obj, seen); n.args.forEach((a) => this.count(a, seen)); break;
      default: break;
    }
  }

  /** A node whose object the printed values use (directly or through a property). */
  uses_(n: Node): boolean {
    for (let m: Node | undefined = n; m !== undefined; m = m.k === 'get' || m.k === 'method' ? m.obj : undefined) {
      if ((this.uses.get(m) ?? 0) > 0) return true;
    }
    return false;
  }

  /** A node that the printed values use itself. */
  used(n: Node): boolean {
    return (this.uses.get(n) ?? 0) > 0;
  }

  /** A call made for its effect on an object the program uses (a mutating method returning nothing). */
  /** The calls written for their effects. */
  private readonly effects = new Set<Node>();

  effect(n: Node): void {
    if (n.k === 'set') {
      // an assignment to an attribute of an object the program uses
      this.uses.set(n.obj, (this.uses.get(n.obj) ?? 0) + 2);
      this.count(n.value);
      this.lines.push(`${this.indent}${member(this.node(n.obj), n.name)} = ${this.expr(n.value)};`);
      return;
    }
    if (n.k !== 'method' || this.effects.has(n)) return;
    this.effects.add(n);
    // the receiver is bound to a constant so that the effect applies to the same object
    this.uses.set(n.obj, (this.uses.get(n.obj) ?? 0) + 2);
    n.args.forEach((a) => this.count(a));
    this.lines.push(`${this.indent}${this.nodeText(n)};`);
  }

  /** A function call made for its effect on its argument at `index` (an in-place function such as ddmIrref). */
  effectOn(n: Node, index: number): string | undefined {
    if (n.k !== 'call' && n.k !== 'method') throw new Unprintable('an in-place operation that is not a function or method call');
    const target = n.args[index];
    if (n.k === 'method' && !(target instanceof Snap)) throw new Unprintable('an in-place method call on a literal argument');
    this.uses.set(n, (this.uses.get(n) ?? 0) + 1);
    this.countNode(n.k === 'call' ? n.fn : n.obj, new Set());
    n.args.forEach((a) => this.count(a));
    if (target instanceof Snap) {
      // the argument is bound to a constant so that the effect applies to the object the test then reads
      this.uses.set(target.node, (this.uses.get(target.node) ?? 0) + 2);
      // (a method call made for its effect on its receiver is written once)
      if (!this.effects.has(n)) this.lines.push(`${this.indent}${this.nodeText(n)};`);
      this.effects.add(n);
      return undefined;
    }
    // a literal argument (a list of lists) is bound to a constant, which the test reads after the call
    const name = `v${++this.counter}`;
    this.lines.push(`${this.indent}const ${name} = ${this.expr(target)};`);
    const args = n.args.map((a, i) => (i === index ? new Code(name) : a));
    if (n.k !== 'call') throw new Unprintable('an in-place method call on a literal argument');
    this.lines.push(`${this.indent}${this.callee(n.fn)}(${this.args(args)});`);
    return name;
  }

  /** The expression of a value; nodes used more than once are bound to constants first. */
  expr(v: unknown): string {
    if (v instanceof Code) return v.text;
    // the items are not typed: a result typed as a union of arrays (Expr[][] | Expr[]) is not one iterable type
    if (v instanceof SetOf) return `new Set<unknown>(${this.expr(v.inner)})`;
    if (v instanceof SpreadOf) return `[...${this.expr(v.inner)}]`;
    if (v instanceof MapOf) return `new Map(${this.expr(v.inner)})`;
    if (v instanceof Negated) return `!${this.expr(v.inner)}`;
    const n = v instanceof ResultOf || v instanceof Snap ? v.node : provenanceOf(v);
    if (n !== undefined) return this.node(n);
    return this.literal(v);
  }

  private literal(v: unknown): string {
    if (v === undefined) return 'undefined';
    if (v === null) return 'null';
    if (typeof v === 'boolean') return String(v);
    if (typeof v === 'bigint') {
      const digits = String(v);
      return digits.length > 100 && /^10+$/.test(digits) ? `(10n ** ${digits.length - 1}n)` : `${digits}n`;
    }
    if (typeof v === 'number') {
      if (Number.isNaN(v)) return 'NaN';
      if (v === Infinity) return 'Infinity';
      if (v === -Infinity) return '-Infinity';
      if (Object.is(v, -0)) return '-0';
      return String(v);
    }
    if (typeof v === 'string') return quote(v);
    if (Array.isArray(v)) return `[${v.map((x) => this.expr(x)).join(', ')}]`;
    if (v instanceof Map) {
      // TypeScript infers a map's key and value types from its first entry: items of several classes are typed
      const k = v.size > 1 ? this.options.typeName?.([...v.keys()], true) : undefined;
      const x = k !== undefined ? this.options.typeName?.([...v.values()]) : undefined;
      // the class names in a type (Expr[][] | Sym) are imported
      const type = (t: string): string => t.replace(/[A-Za-z_$][\w$]*/g, (name) => (['number', 'bigint', 'string', 'boolean', 'readonly'].includes(name) ? name : this.ref('index', name)));
      // a map from classes to functions (the joins of a strategy tree): the classes have no common instance type
      const callable = (a: unknown): boolean => typeof a === 'function' || (a instanceof Snap && (a.node.k === 'ref' || a.node.k === 'get'));
      const callables = v.size > 1 && [...v.keys()].some((a) => typeof a === 'function') && [...v].every(([a, b]) => callable(a) && callable(b));
      const types = k !== undefined && x !== undefined ? `<${type(k)}, ${type(x)}>` : callables ? '<abstract new (...args: never[]) => unknown, (...args: never[]) => unknown>' : '';
      return `new Map${types}(${v.size ? `[${[...v].map(([a, b]) => `[${this.expr(a)}, ${this.expr(b)}]`).join(', ')}]` : ''})`;
    }
    if (v instanceof Set) return `new Set(${v.size ? `[${[...v].map((a) => this.expr(a)).join(', ')}]` : ''})`;
    if (typeof v === 'function') {
      if (globalConstructors.has(v)) return v.name;
      const info = callbackInfo(v);
      if (info !== undefined) return this.callback(info);
      // the JavaScript array class (a container type of a strategy tree)
      if (v === Array) return 'Array';
      throw new Unprintable('a function that did not come from the library');
    }
    if (isPlain(v)) {
      const entries = Object.entries(v).filter(([, x]) => x !== undefined);
      return entries.length ? `{ ${entries.map(([k, x]) => `${IDENT.test(k) ? k : quote(k)}: ${this.expr(x)}`).join(', ')} }` : '{}';
    }
    const items = this.options.iteratorItems?.(v as object);
    if (items !== undefined) return `[${items.map((x) => this.literal(x)).join(', ')}].values()`;
    throw new Unprintable(`a value without provenance (${Object.prototype.toString.call(v)} ${(v as object).constructor?.name ?? ''})`);
  }

  private node(n: Node): string {
    const bound = this.names.get(n);
    if (bound !== undefined) return bound;
    if (n.k === 'ref') return this.ref(n.module, n.name);
    if (n.k === 'param') {
      // the callback itself, passed to the library again
      if (n.index < 0) return this.callback(n.fn);
      const ps = this.params.get(n.fn);
      if (ps === undefined) throw new Unprintable('a callback parameter outside its callback');
      return ps[n.index] ?? 'undefined';
    }
    if (this.active.has(n)) throw new Unprintable('a value that depends on itself');
    this.active.add(n);
    let text: string;
    try {
      text = this.nodeText(n);
    } finally {
      this.active.delete(n);
    }
    // a value typed more broadly than its class (an Expr that is a Sum) is checked against its class
    // (Rational.of is typed precisely)
    const narrow = (n.k === 'call' || n.k === 'get' || (n.k === 'method' && !(n.obj.k === 'ref' && n.obj.name === 'Rational'))) && this.construction(n) === undefined;
    const cls = narrow ? this.options.narrow?.(n) : undefined;
    if (cls === '[]') {
      this.helpers.add('asItems');
      text = `asItems(${text})`;
    } else if (cls === 'Map') {
      this.helpers.add('asMap');
      text = `asMap(${text})`;
    } else if (cls !== undefined) {
      this.helpers.add('asInstance');
      text = `asInstance(${text}, ${this.ref('index', cls)})`;
    }
    if ((this.uses.get(n) ?? 0) > 1 && n.k !== 'get') {
      const name = `v${++this.counter}`;
      this.lines.push(`${this.indent}const ${name} = ${text};`);
      this.names.set(n, name);
      return name;
    }
    return text;
  }

  /** Some expression factories can also return a simplified scalar. */
  private instance(n: Node, cls: string): string {
    this.helpers.add('asInstance');
    return `asInstance(${this.node(n)}, ${this.ref('index', cls)})`;
  }

  private nodeText(n: Node): string {
    const special = this.construction(n);
    if (special !== undefined) return special;
    switch (n.k) {
      case 'call': {
        const fn = this.callee(n.fn);
        const [arg] = n.args;
        if ((fn === 'isConvergent' || fn === 'isAbsolutelyConvergent') && arg instanceof Snap) {
          return `${fn}(${this.instance(arg.node, 'Concrete')})`;
        }
        // The upstream arity test deliberately passes a fourth operand in the options slot.
        if (fn === 'ITE' && n.args[3] instanceof Snap) return `Reflect.apply(${fn}, undefined, [${this.args(n.args)}])`;
        return `${fn}(${this.args(n.args, n.fn.k === 'ref' && EXPR_LIKE.has(n.fn.name))})`;
      }
      case 'new': {
        // the operands of a node constructor (new Add([...])) are expressions, not numbers
        this.inNew++;
        try {
          return `new ${this.callee(n.cls)}(${this.args(n.args)})`;
        } finally {
          this.inNew--;
        }
      }
      case 'get':
        if (typeof n.name === 'string' && /^\d+$/.test(n.name)) {
          this.helpers.add('at');
          return `at(${this.node(n.obj)}, ${n.name})`;
        }
        return member(this.node(n.obj), n.name);
      case 'method': {
        const factory = n.obj.k === 'call' && n.obj.fn.k === 'ref' ? n.obj.fn.name : undefined;
        const cls = factory === 'O' ? 'Order' : factory === 'AccumBounds' ? 'AccumBoundsNode' : undefined;
        const obj = n.name === 'contains' && cls ? this.instance(n.obj, cls) : this.node(n.obj);
        return `${member(obj, n.name)}(${this.args(n.args)})`;
      }
      default: throw new Unprintable(n.k);
    }
  }

  /** Symbols and numbers as they are written in tests (`x`, `rational(1, 2)`). */
  private construction(n: Node, exprLike = false): string | undefined {
    if (n.k === 'new' && n.cls.k === 'ref' && n.cls.name === 'Sym' && typeof n.args[0] === 'string' && n.args.length <= 2) {
      const assume = n.args[1] ?? {};
      if (!isPlain(assume) || Object.values(assume).some((v) => typeof v !== 'boolean')) return undefined;
      return this.symbol(n.args[0], assume as Record<string, boolean>);
    }
    // Rational.of(p, q) and Rational.of(p, q, { gcd: 1n }) (a reduced fraction)
    const reduced = (o: unknown): boolean => isPlain(o) && Object.keys(o).length === 1 && o['gcd'] === 1n;
    if (n.k === 'method' && n.obj.k === 'ref' && n.obj.name === 'Rational' && n.name === 'of' && (n.args.length === 2 || (n.args.length === 3 && reduced(n.args[2]))) && n.args.slice(0, 2).every((a) => typeof a === 'bigint')) {
      const [p, q] = n.args as [bigint, bigint];
      if (n.args.length === 3 && gcd(p, q) > 1n) return undefined;
      const lit = (v: bigint): string => (v >= -(2n ** 53n) && v <= 2n ** 53n ? String(v) : `${v}n`);
      if (q === 1n && (exprLike || (this.options.numbers === true && this.inNew === 0 && p >= -(2n ** 53n) && p <= 2n ** 53n))) return lit(p);
      return `${this.ref('index', 'rational')}(${q === 1n ? lit(p) : `${lit(p)}, ${lit(q)}`})`;
    }
    return undefined;
  }

  private symbol(name: string, assume: Record<string, boolean>): string {
    const key = `${name}\u0000${JSON.stringify(Object.entries(assume).sort())}`;
    let s = this.symbols.get(key);
    if (s === undefined) {
      s = { token: `\u0001${this.symbols.size}\u0001`, name, assume };
      this.symbols.set(key, s);
    }
    return s.token;
  }

  /** The symbols the program declares: their names in the code and how to rebuild them. */
  declaredSymbols(): { token: string; name: string; assume: Record<string, boolean> }[] {
    return [...this.symbols.values()];
  }

  /** The statements of the test: symbol declarations first, then the program with the symbols named. */
  finish(statements: string[]): string[] {
    const taken = new Set<string>([...this.imports.values()].flatMap((set) => [...set].map((n) => n.split(' as ').pop() ?? n)));
    const plain: string[] = [];
    const named = new Map<string, string>();
    const decls: string[] = [];
    for (const s of this.symbols.values()) {
      let v = IDENT.test(s.name) && !RESERVED.has(s.name) ? s.name : `sym${named.size}`;
      while (taken.has(v) || /^v\d+$/.test(v) || v === 'sympyStr' || v === 'p0') v = `${v}_`;
      taken.add(v);
      named.set(s.token, v);
      const entries = Object.entries(s.assume);
      if (!entries.length && v === s.name && !/[\s,:]/.test(s.name)) plain.push(v);
      else decls.push(`const ${v} = new ${this.ref('index', 'Sym')}(${quote(s.name)}${entries.length ? `, { ${entries.map(([k, b]) => `${k}: ${b}`).join(', ')} }` : ''});`);
    }
    if (plain.length === 1) decls.unshift(`const ${plain[0]} = new ${this.ref('index', 'Sym')}(${quote(plain[0]!)});`);
    else if (plain.length > 1) decls.unshift(`const [${plain.join(', ')}] = ${this.ref('index', 'symbols')}(${quote(plain.join(' '))});`);
    const fill = (line: string): string => line.replace(/\u0001\d+\u0001/g, (t) => named.get(t) ?? t);
    this.finished = statements;
    return [...decls, ...statements.map(fill)];
  }

  /** A call printed with its argument at `index` replaced by code (a loop variable). */
  callWith(n: Node, index: number, code: string): string {
    if (n.k !== 'call' && n.k !== 'method') throw new Unprintable('a loop over a value that is not a call');
    return this.nodeText({ ...n, args: n.args.map((a, i) => (i === index ? new Code(code) : a)) });
  }

  /** The statements that finish was given last. */
  private finished: string[] | undefined;

  /** The test with more statements after those that finish was given last (the symbols they use declared too). */
  extend(statements: string[]): string[] {
    if (this.finished === undefined) throw new Unprintable('a test that is not finished');
    return this.finish([...this.finished, ...statements]);
  }

  private callee(n: Node): string {
    const s = this.node(n);
    return n.k === 'ref' || n.k === 'get' || n.k === 'param' || /^v\d+$/.test(s) ? s : `(${s})`;
  }

  private args(args: unknown[], exprLike = false): string {
    const out = args.map((a) => this.argExpr(a, exprLike));
    while (out.length && out[out.length - 1] === 'undefined') out.pop();
    return out.join(', ');
  }

  /** Bind an expression to a new constant (a value that the assertion reads more than once). */
  bind(text: string): string {
    if (IDENT.test(text)) return text;
    const name = `v${++this.counter}`;
    this.lines.push(`${this.indent}const ${name} = ${text};`);
    return name;
  }

  importName(module: string, name: string): string {
    return this.ref(module, name);
  }

  private argExpr(a: unknown, exprLike: boolean): string {
    if (exprLike && a instanceof Snap && this.names.get(a.node) === undefined) {
      const c = this.construction(a.node, true);
      if (c !== undefined) return c;
    }
    return this.expr(a);
  }

  private ref(module: string, name: string): string {
    let set = this.imports.get(module);
    if (set === undefined) this.imports.set(module, (set = new Set()));
    if (module === 'index' || !indexNames.has(name)) {
      set.add(name);
      return name;
    }
    const alias = `${module}${name.charAt(0).toUpperCase()}${name.slice(1)}`;
    set.add(`${name} as ${alias}`);
    return alias;
  }

  private callback(info: CallbackInfo): string {
    let body = info.bodies[0];
    // the callback is printed from its first invocation: invocations with other primitive results are not that callback,
    // unless every invocation returned what the same library call on its parameters returned (isInstance(p0, 'Symbol'))
    const primitive = (v: unknown): boolean => v === null || (typeof v !== 'object' && typeof v !== 'function');
    if (body !== undefined && primitive(body.result) && info.bodies.some((b) => primitive(b.result) && b.result !== body?.result)) {
      // with an invocation whose arguments are all objects other than exports (which the calls read as parameters), the
      // callback is printed from it, and a primitive argument of another invocation (a number item of a list) is that
      // parameter in the comparison
      const objects = info.bodies.find((b) => b.exported === undefined && b.primitives?.every((a) => a === undefined));
      const shapeOf = (b: CallbackInfo['bodies'][number]): string | undefined => (b.from === undefined ? undefined : shape(new Snap(b.from), info, b.exported, objects && b.primitives));
      const first = shapeOf(body);
      body = objects ?? body;
      const from = body.from;
      if (from === undefined || first === undefined || info.bodies.some((b) => shapeOf(b) !== first)) {
        if (process.env['TRACE_TODOS']) console.log(`callback bodies: ${info.bodies.map((b) => `${String(b.result)} from ${shapeOf(b) ?? (b.from === undefined ? 'no call' : 'no shape')}`).join(' | ').slice(0, 1500)}`);
        throw new Unprintable('a callback whose invocations return different values');
      }
      body = { ...body, result: new ResultOf(from) };
    }
    const names = Array.from({ length: info.params }, (_, i) => `p${i}`);
    this.params.set(info, names);
    if (body !== undefined) primitiveParameters(info, names);
    // a callback the library did not call: a call would throw (its type is any function's)
    if (body === undefined) return `(${names.map((n) => `_${n}`).join(', ')}) => { throw new RangeError('not called in the replay'); }`;
    const saved = this.indent;
    const savedLines = this.lines.length;
    this.indent += '  ';
    const sub = new Set<unknown>();
    this.count(body.result, sub);
    // a call of a function parameter that returns nothing is made for its effect (the print function of capture)
    const effects = body.created.filter((n) => n.k === 'call' && n.fn.k === 'param' && n.fn.fn === info && results.some((r) => r.node === n && r.value === undefined));
    for (const n of effects) {
      if (n.k !== 'call') continue;
      // a text argument is the library call of the callback that returned it (print(pretty(e)))
      const made = (a: unknown): unknown => {
        const from = typeof a === 'string' ? results.find((r) => r.value === a && body?.created.includes(r.node)) : undefined;
        return from === undefined ? a : new ResultOf(from.node);
      };
      const call: Node = { ...n, args: n.args.map(made) };
      call.args.forEach((a) => this.count(a, sub));
      this.lines.push(`${this.indent}${this.nodeText(call)};`);
    }
    const result = this.expr(body.result);
    const inner = this.lines.splice(savedLines);
    this.indent = saved;
    if (effects.length && body.result === undefined) return `(${names.join(', ')}) => {\n${inner.join('\n')}\n${saved}}`;
    // a parameter the body does not read is marked unused
    const text = [result, ...inner].join('\n');
    const params = names.map((n) => (new RegExp(`\\b${n}\\b`).test(text) ? n : `_${n}`)).join(', ');
    if (!inner.length) return `(${params}) => ${result.startsWith('{') ? `(${result})` : result}`;
    return `(${params}) => {\n${inner.join('\n')}\n${saved}  return ${result};\n${saved}}`;
  }
}

/**
 * The integers that a callback is given (the index a matrix callback gets with each entry) have no provenance: the
 * first invocation's calls hold the first invocation's integers. Where the invocations make the same calls but for
 * integers that are, in every invocation, its argument at one position, the integer of the first invocation is
 * replaced by that parameter. Nothing is replaced when the invocations differ in any other way.
 */
function primitiveParameters(info: CallbackInfo, names: readonly string[]): void {
  const bodies = info.bodies;
  const [first] = bodies;
  if (first === undefined || bodies.length < 2 || bodies.some((b) => b.primitives === undefined)) return;
  const integer = (v: unknown): v is number | bigint => typeof v === 'bigint' || (typeof v === 'number' && Number.isInteger(v));
  const sites: { container: unknown[] | Record<string, unknown>; key: number | string; param: number }[] = [];
  const parameter = (values: unknown[]): number => {
    if (!values.every((v) => integer(v) && typeof v === typeof values[0])) return -1;
    for (let i = 0; i < info.params; i++) {
      if (bodies.every((b, k) => { const given = b.primitives?.[i]; return integer(given) && BigInt(given) === BigInt(values[k] as number | bigint); })) return i;
    }
    return -1;
  };
  const seen = new Set<Node>();
  const same = (values: unknown[]): boolean => values.every((v) => v === values[0]);
  const items = (containers: (unknown[] | Record<string, unknown>)[], keys: (number | string)[]): boolean => keys.every((key) => {
    const values = containers.map((c) => (Array.isArray(c) ? c[key as number] : c[key as string]));
    if (values.every((v) => !isObjectLike(v))) {
      if (same(values)) return true;
      const param = parameter(values);
      const [container] = containers;
      if (param < 0 || container === undefined) return false;
      sites.push({ container, key, param });
      return true;
    }
    return walk(values);
  });
  const nodes = (ns: Node[]): boolean => {
    const [n] = ns;
    if (n === undefined || same(ns) || seen.has(n)) return true;
    if (ns.some((m) => m.k !== n.k)) return false;
    seen.add(n);
    switch (n.k) {
      case 'ref': return ns.every((m) => m.k === 'ref' && m.name === n.name && m.module === n.module);
      case 'param': return ns.every((m) => m.k === 'param' && m.index === n.index && m.fn === n.fn);
      case 'call': return nodes(ns.map((m) => (m as typeof n).fn)) && walk(ns.map((m) => (m as typeof n).args));
      case 'new': return nodes(ns.map((m) => (m as typeof n).cls)) && walk(ns.map((m) => (m as typeof n).args));
      case 'get': return ns.every((m) => (m as typeof n).name === n.name) && nodes(ns.map((m) => (m as typeof n).obj));
      case 'method': return ns.every((m) => (m as typeof n).name === n.name) && nodes(ns.map((m) => (m as typeof n).obj)) && walk(ns.map((m) => (m as typeof n).args));
      default: return false;
    }
  };
  const walk = (values: unknown[]): boolean => {
    if (same(values)) return true;
    if (values.every((v) => v instanceof Snap)) return nodes(values.map((v) => (v as Snap).node));
    const [v] = values;
    if (Array.isArray(v)) return values.every((x) => Array.isArray(x) && x.length === v.length) && items(values as unknown[][], v.map((_, i) => i));
    if (isPlain(v)) {
      const keys = Object.keys(v);
      return values.every((x) => isPlain(x) && Object.keys(x).length === keys.length) && items(values as Record<string, unknown>[], keys);
    }
    return false;
  };
  if (!walk(bodies.map((b) => b.result))) return;
  for (const { container, key, param } of sites) {
    const literal: unknown = Array.isArray(container) ? container[key as number] : container[key as string];
    const code = new Code(typeof literal === 'bigint' ? `BigInt(${names[param]})` : names[param] ?? '');
    if (Array.isArray(container)) container[key as number] = code;
    else container[key as string] = code;
  }
}

/** The structure of a value made in a callback: its parameters by position, library objects by the calls that made them. */
function shape(v: unknown, info: CallbackInfo, exported?: ReadonlyMap<Node, number>, primitives?: readonly unknown[]): string | undefined {
  const node = v instanceof Snap ? v.node : isObjectLike(v) ? provenance(v) : undefined;
  const all = (xs: unknown[]): string | undefined => {
    const parts = xs.map((x) => shape(x, info, exported, primitives));
    return parts.every((x) => x !== undefined) ? parts.join(',') : undefined;
  };
  const of = (n: Node): string | undefined => shape(new Snap(n), info, exported, primitives);
  const join = (...parts: (string | undefined)[]): string | undefined => (parts.every((x) => x !== undefined) ? parts.join('') : undefined);
  if (node !== undefined) {
    switch (node.k) {
      case 'ref': {
        const index = exported?.get(node);
        return index === undefined ? `${node.module}.${node.name}` : `p${index}`;
      }
      case 'param': return node.fn === info ? `p${node.index}` : undefined;
      case 'call': return join(of(node.fn), '(', all(node.args), ')');
      case 'new': return join('new ', of(node.cls), '(', all(node.args), ')');
      case 'get': return join(of(node.obj), `.${String(node.name)}`);
      case 'method': return join(of(node.obj), `.${String(node.name)}(`, all(node.args), ')');
      default: return undefined;
    }
  }
  if (Array.isArray(v)) return join('[', all(v), ']');
  // an options object: its entries by name
  if (isPlain(v)) return join('{', all(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).flat()), '}');
  if (isObjectLike(v)) return undefined;
  const parameter = primitives?.findIndex((a) => a !== undefined && a === v) ?? -1;
  return parameter >= 0 ? `p${parameter}` : `${typeof v}:${String(v)}`;
}

function provenanceOf(v: unknown): Node | undefined {
  return isObjectLike(v) ? provenance(v) : undefined;
}

/** An object literal, or a dictionary without a prototype (written as an object literal). */
function isPlain(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function member(objIn: string, name: string | symbol): string {
  if (typeof name === 'symbol') throw new Unprintable('symbol property');
  // a number literal as a receiver: (1).div
  const obj = /^-?[\d.]+n?$/.test(objIn) ? `(${objIn})` : objIn;
  if (/^\d+$/.test(name)) return `${obj}[${name}]`;
  return IDENT.test(name) && !RESERVED.has(name) ? `${obj}.${name}` : `${obj}[${quote(name)}]`;
}

export function quote(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/[\u0000-\u001f\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}'`;
}
