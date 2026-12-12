// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Expression parser and the `ex` tagged template.
 *
 * Grammar (precedence low -> high):
 *   sum     := product (('+' | '-') product)*
 *   product := unary (('*' | '/') unary)*
 *   unary   := ('-' | '+') unary | power
 *   power   := atom ('!' | '!!')* (('^' | '**') unary)?   (right associative; x! is factorial(x))
 *   atom    := number | name | name '(' args ')' | '(' sum ')' | interpolated value
 *   arg     := sum | '(' sum (',' sum)* ')'       (a tuple, for the limits of Integral, Sum, ...)
 */

import type { Assumptions, ExprLike, FnName, RelOp, SpecialFnName } from '../core/nodes';
import { Add, BoolAtom, Expr, Float, Integral, Limit, Mul, Order, Pow, Rational, Rel, S, Sym, impl } from '../core/nodes';
import { exprHooks, type Sympifiable } from '../core/sympify';
import { ExpressionSyntaxError, NotImplementedError, SympifyError } from '../core/errors';
import { Product, Sum } from '../core/concrete';
import { Subs } from '../core/subsnode';
import { float } from '../numeric/floatctor';
import { BoolOp, and, not, or, xor } from '../core/boolalg';
import { add, div, exp, mul, neg, pow, sqrt, sub, sympify } from '../core/ops';
import { fn } from '../functions/elementary/elementary';
import { at, defined } from '../core/guard';
import { piecewise, rel } from '../core/logic';
import { SymFunction, derivative } from '../core/undef';
import { integer, modInverse } from '../core/numberutils';

/** Names, assumptions and syntax transformations available when parsing an expression. */
export interface ParseOptions {
  /** Predefined symbols (by name). */
  symbols?: Readonly<Record<string, Expr>> | readonly Sym[];
  /** Assumptions for symbols created implicitly by the parser. */
  assumptions?: Assumptions;
  /** `false` to keep arithmetic expressions unevaluated. */
  evaluate?: boolean;
  /** `false` to interpret `^` as logical exclusive OR. By default, `^` denotes exponentiation. */
  convertXor?: boolean;
  /**
   * Selects the syntax transformations used while parsing. The `'implicit'` preset allows
   * multiplication such as `2x`, function application such as `sin x`, and function powers such as
   * `sin**2(x)`. The `'all'` preset also splits unknown names such as `xyz` into one-letter factors,
   * preserving Greek letter names and names with underscores. An array enables individual
   * transformations.
   */
  transformations?: 'standard' | 'implicit' | 'all' | readonly ParseTransformation[];
  /**
   * The names split into one-letter symbols (SymPy split_symbols_custom):
   * a predicate replacing tokenSplittable, which also enables splitting.
   */
  splitSymbols?: (name: string) => boolean;
  /** `true` to parse `=` as an equation, so `1*2 = x` gives `Eq(2, x)`. */
  convertEqualsSigns?: boolean;
  /**
   * Names to use while parsing (SymPy locals / local_dict): an expression
   * replaces the name, a function is called with the parsed arguments, and
   * null makes the name a symbol, or an undefined function when it is applied,
   * in place of a built-in name (the placeholders of sympy.abc._clash); one
   * expression cannot use it both ways.
   */
  locals?: Readonly<Record<string, ExprLike | ((...args: Expr[]) => ExprLike) | null>>;
}

/**
 * The SymPy parse_expr transformations that can be enabled one by one:
 * implicit_multiplication, implicit_application, function_exponentiation and
 * split_symbols.
 */
export type ParseTransformation = 'implicitMultiplication' | 'implicitApplication' | 'functionExponentiation' | 'splitSymbols';

/** Parsed lists are JavaScript arrays; tuples retain their distinct structure. */
export type ParsedValue = Expr | boolean | ParsedValue[] | ParsedTuple;

/** A parsed tuple such as `(1, 2)`, kept apart from a parsed list. */
export class ParsedTuple {
  /**
   * Wraps the parsed items of a tuple.
   *
   * @param items - The items in order.
   */
  constructor(
    /** The items in order. */
    readonly items: readonly ParsedValue[],
  ) {}
}

const missingProduct = 'implicit multiplication is not supported; use *';

type Token =
  | { t: 'num'; v: string; pos: number }
  | { t: 'name'; v: string; pos: number }
  | { t: 'op'; v: string; pos: number }
  | { t: 'value'; v: Expr; pos: number }
  | { t: 'str'; v: string; pos: number }
  | { t: 'end'; pos: number };

/** SymPy repeating decimals: '1.2[3]' = 1.2333... = 37/30. */
function repeatingDecimal(s: string): Rational {
  // the tokenizer only passes strings of this form, so every group is present
  const [, int = '', frac = '', rep = ''] = defined(/^(\d*)\.(\d*)\[(\d+)\]$/.exec(s), 'repeating decimal');
  const fixed = BigInt((int || '0') + frac);
  const scale = 10n ** BigInt(frac.length);
  const nines = 10n ** BigInt(rep.length) - 1n;
  // fixed/scale + rep/(nines*scale)
  return Rational.of(fixed * nines + BigInt(rep), nines * scale);
}

function tokenize(src: string, offset: number, out: Token[]): void {
  const re = /\s*(?:((?:\d(?:_?\d)*)?\.(?:\d(?:_?\d)*)?\[\d(?:_?\d)*\])|((?:0[xX][\da-fA-F](?:_?[\da-fA-F])*|\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?(?:[eE][+-]?\d(?:_?\d)*)?|\.\d(?:_?\d)*(?:[eE][+-]?\d(?:_?\d)*)?)(?:[jJ](?![A-Za-z0-9_]))?)|(Interval\.(?:open|Lopen|Ropen)(?=\s*\()|[A-Za-z_Ͱ-Ͽ][A-Za-z0-9_Ͱ-Ͽ']*)|(\*\*|<=|>=|==|!=|!+|[-+*/^(),&|~<>=[\]])|(?:'([^']*)'|"([^"]*)"))/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) return;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new ExpressionSyntaxError(`Unexpected character '${src[i]?.trim() || src.slice(i).trim()[0]}' at ${offset + i}`);
    const pos = offset + i + (m[0].length - m[0].trimStart().length);
    if (m[1] !== undefined) out.push({ t: 'value', v: repeatingDecimal(m[1].replaceAll('_', '')), pos });
    else if (m[2] !== undefined) out.push({ t: 'num', v: m[2], pos });
    else if (m[3] !== undefined) out.push({ t: 'name', v: m[3], pos });
    else if (m[4] !== undefined) out.push({ t: 'op', v: m[4], pos });
    else out.push({ t: 'str', v: m[5] ?? defined(m[6], 'string token'), pos });
    i = re.lastIndex;
  }
}

const SPECIAL_NAMES: SpecialFnName[] = [
  'factorial',
  'factorial2',
  'binomial',
  'ff',
  'rf',
  'subfactorial',
  'harmonic',
  'catalan',
  'gamma',
  'loggamma',
  'polygamma',
  'lowergamma',
  'uppergamma',
  'beta',
  'zeta',
  'erf',
  'erfc',
  'erfi',
  'erf2',
  'erfinv',
  'erfcinv',
  'erf2inv',
  'Ei',
  'LambertW',
  'besselj',
  'bessely',
  'besseli',
  'besselk',
  'airyai',
  'airybi',
  'airyaiprime',
  'airybiprime',
  'hankel1',
  'hankel2',
  'hn1',
  'hn2',
  'marcumq',
  'Ynm',
  'Znm',
  'mathieus',
  'mathieuc',
  'mathieusprime',
  'mathieucprime',
  'li',
  'Li',
  'Si',
  'Ci',
  'Shi',
  'Chi',
  'expint',
  'fresnels',
  'fresnelc',
  'sign',
  'floor',
  'ceiling',
  'atan2',
  'Min',
  'Max',
  'jacobi',
  'gegenbauer',
  'chebyshevt',
  'chebyshevu',
  'legendre',
  'assoc_legendre',
  'hermite',
  'hermite_prob',
  'laguerre',
  'assoc_laguerre',
  'polylog',
  'lerchphi',
  'dirichlet_eta',
  'riemann_xi',
  'stieltjes',
  'betainc',
  'betainc_regularized',
  'elliptic_k',
  'elliptic_e',
  'elliptic_f',
  'elliptic_pi',
  'appellf1',
  'digamma',
  'trigamma',
  'bernoulli',
  'euler',
  'genocchi',
  'andre',
  'bell',
  'fibonacci',
  'lucas',
  'tribonacci',
  'partition',
  'totient',
  'reduced_totient',
  'mobius',
  'divisor_sigma',
  'udivisor_sigma',
  'legendre_symbol',
  'jacobi_symbol',
  'kronecker_symbol',
  'primenu',
  'primeomega',
  'primepi',
  'multigamma',
  'frac',
  'Rem',
  'jn',
  'yn',
  'KroneckerDelta',
];

/**
 * The argument at index i of a parsed call; a SyntaxError when the call has
 * too few (a call has at least one argument, so only for i > 0).
 */
function argAt(args: readonly Expr[], i: number, name: string): Expr {
  const a = args[i];
  if (a === undefined) throw new ExpressionSyntaxError(`${name}() takes at least ${i + 1} arguments`);
  return a;
}

/** The exact value of a number argument of Rational() (a Float by its binary value, as SymPy's Python floats). */
function exactNumber(e: Expr): Rational {
  if (e instanceof Rational) return e;
  if (e instanceof Float) {
    const { man, exp } = e.mpf;
    return exp >= 0 ? Rational.of(man << BigInt(exp)) : Rational.of(man, 1n << BigInt(-exp));
  }
  throw new TypeError(`invalid input: ${e.toString()}`);
}

/** SymPy Float(num, dps): the precision is a nonnegative integer. */
function floatArgs(args: readonly Expr[]): Expr {
  const [num, dps] = [argAt(args, 0, 'Float'), args[1]];
  if (dps === undefined) return float(num);
  if (!(dps instanceof Rational && dps.isInteger)) throw new TypeError(`Float(): the precision ${dps.toString()} is not an integer`);
  return float(num, Number(dps.p));
}

/** SymPy Integer(x): x truncated toward zero. */
function integerArg(args: readonly Expr[]): Expr {
  return integer(argAt(args, 0, 'Integer'));
}

/** SymPy Rational(p, q) of numbers (Floats are taken exactly). */
function rationalArgs(args: readonly Expr[]): Expr {
  const p = exactNumber(argAt(args, 0, 'Rational'));
  const q = args[1];
  return q === undefined ? p : div(p, exactNumber(q));
}

/** Relationals by SymPy's function and class names. */
const RELATIONS: Record<string, RelOp> = {
  Eq: 'Eq',
  Equality: 'Eq',
  Ne: 'Ne',
  Unequality: 'Ne',
  Lt: 'Lt',
  StrictLessThan: 'Lt',
  Le: 'Le',
  LessThan: 'Le',
  Gt: 'Gt',
  StrictGreaterThan: 'Gt',
  Ge: 'Ge',
  GreaterThan: 'Ge',
};

const UNEVALUATED_FUNCTIONS: Readonly<Record<string, FnName>> = Object.fromEntries(
  (['abs', 'im', 're', 'sign', 'arg', 'conjugate', 'acos', 'acot', 'acsc', 'asec', 'asin', 'atan', 'acosh', 'acoth', 'acsch', 'asech', 'asinh', 'atanh', 'cos', 'cot', 'csc', 'sec', 'sin', 'tan', 'cosh', 'coth', 'csch', 'sech', 'sinh', 'tanh', 'log'] as const).map((name) => [name, name]),
);

const FUNCTIONS: Record<string, (args: Expr[]) => Expr> = {
  sqrt: (args) => sqrt(argAt(args, 0, 'sqrt')),
  cbrt: (args) => pow(argAt(args, 0, 'cbrt'), Rational.of(1, 3)),
  exp: (args) => exp(argAt(args, 0, 'exp')),
  ...Object.fromEntries(
    (['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'log', 'abs', 're', 'im', 'arg', 'conjugate', 'cot', 'sec', 'csc', 'acot', 'asec', 'acsc', 'coth', 'sech', 'csch', 'asinh', 'acosh', 'atanh', 'acoth', 'asech', 'acsch', 'sinc'] as FnName[]).map(
      (n) => [n, (args: Expr[]) => fn(n, args)],
    ),
  ),
  ln: (args) => fn('log', [argAt(args, 0, 'ln')]),
  Abs: (args) => fn('abs', [argAt(args, 0, 'Abs')]),
  ...Object.fromEntries(SPECIAL_NAMES.map((n) => [n, (args: Expr[]) => fn(n, args)])),
  digamma: (args) => fn('polygamma', [0, argAt(args, 0, 'digamma')]),
  trigamma: (args) => fn('polygamma', [1, argAt(args, 0, 'trigamma')]),
  E1: (args) => fn('expint', [1, argAt(args, 0, 'E1')]),
  RisingFactorial: (args) => fn('rf', args),
  // SymPy 1.14 relationals require both sides (Eq(x) is a TypeError)
  ...Object.fromEntries(Object.entries(RELATIONS).map(([n, op]) => [n, (args: Expr[]) => rel(op, argAt(args, 0, n), argAt(args, 1, n))])),
  And: (args) => and(...args),
  Or: (args) => or(...args),
  Not: (args) => not(argAt(args, 0, 'Not')),
  Xor: (args) => xor(...args),
  Float: floatArgs,
  Integer: integerArg,
  Rational: rationalArgs,
  frac: (args) => fn('frac', [argAt(args, 0, 'frac')]),
  FallingFactorial: (args) => fn('ff', args),
  // the Python builtins that parse_expr maps to SymPy functions (abs is above)
  max: (args) => fn('Max', args),
  min: (args) => fn('Min', args),
  pow: pythonPow,
};

/** Python's builtin pow(base, exp) and pow(base, exp, mod) (of integers, a negative exponent through the modular inverse). */
function pythonPow(args: Expr[]): Expr {
  if (args.length === 2) return pow(argAt(args, 0, 'pow'), argAt(args, 1, 'pow'));
  const ints = args.map((a) => {
    if (!(a instanceof Rational && a.isInteger)) throw new TypeError('pow() 3rd argument not allowed unless all arguments are integers');
    return a;
  });
  const [b0, e0, m] = [at(ints, 0), at(ints, 1), at(ints, 2)];
  if (m.isZero) throw new RangeError('pow() 3rd argument cannot be 0');
  let [b, e] = e0.p < 0n ? [modInverse(b0, m).p, -e0.p] : [b0.p, e0.p];
  let r = 1n;
  b %= m.p;
  for (; e > 0n; e >>= 1n) {
    if (e & 1n) r = (r * b) % m.p;
    b = (b * b) % m.p;
  }
  // Python's modulo has the sign of the modulus
  if (r !== 0n && (r < 0n) !== (m.p < 0n)) r += m.p;
  return Rational.of(r);
}

/** A parsed call argument: an expression or a tuple (a, b, ...). */
type Arg = Expr | readonly Expr[];

const isTuple = (a: Arg): a is readonly Expr[] => Array.isArray(a);

/** The arguments of a call that does not take tuples. */
function plainArgs(args: readonly Arg[], name: string): Expr[] {
  return args.map((a) => {
    if (isTuple(a)) throw new ExpressionSyntaxError(`${name}() does not take a tuple argument`);
    return a;
  });
}

/** The first argument (a call has at least one) and the others. */
function splitArgs(args: readonly Arg[], name: string): [Expr, Arg[]] {
  const e = at(args, 0);
  if (isTuple(e)) throw new ExpressionSyntaxError(`${name}() does not take a tuple as its first argument`);
  return [e, args.slice(1)];
}

function asSym(e: Expr, name: string): Sym {
  if (!(e instanceof Sym)) throw new ExpressionSyntaxError(`${name}(): ${e.toString()} is not a symbol`);
  return e;
}

/** The variable of a function of one free symbol (SymPy diff(x**2) is 2*x). */
function onlySymbol(e: Expr, name: string): Sym {
  const syms = [...e.freeSymbols()].filter((s) => s instanceof Sym);
  const [v] = syms;
  if (v === undefined || syms.length > 1) throw new ExpressionSyntaxError(`${name}() takes at least 2 arguments when the expression has not exactly one free symbol`);
  return v;
}

const isCount = (n: Expr | undefined): n is Rational => n instanceof Rational && n.isInteger && n.p >= 0n;

/**
 * SymPy variable_count: Derivative(f, x, y, 2, (z, 3)) has the variables x, y
 * (twice) and z (three times); a variable counted 0 times is dropped.
 */
function variableCounts(e: Expr, args: readonly Arg[], name: string): [Expr, number][] {
  if (!args.length) return [[onlySymbol(e, name), 1]];
  const vc: [Expr, number][] = [];
  for (const a of args) {
    const prev = vc.at(-1);
    if (isTuple(a)) {
      const [v, n] = a;
      if (v === undefined || a.length !== 2 || !isCount(n)) throw new ExpressionSyntaxError(`${name}(): expected (variable, count)`);
      vc.push([v, Number(n.p)]);
    } else if (a instanceof Rational && a.isInteger && prev) {
      if (!isCount(a)) throw new ExpressionSyntaxError(`${name}(): expected (variable, count)`);
      prev[1] += Number(a.p) - 1;
    } else vc.push([a, 1]);
  }
  return vc.filter(([, n]) => n > 0);
}

/** The limits (k, a, b) of Sum and Product. */
function concreteLimits(args: readonly Arg[], name: string): [Sym, Expr, Expr][] {
  if (!args.length) throw new ExpressionSyntaxError(`${name}() needs limits (k, a, b)`);
  return args.map((a) => {
    const t = isTuple(a) ? a : [];
    const [k, lo, hi] = t;
    if (k === undefined || lo === undefined || hi === undefined || t.length !== 3) throw new ExpressionSyntaxError(`${name}(): expected limits (k, a, b)`);
    return [asSym(k, name), lo, hi];
  });
}

/** Integral(f), Integral(f, x), Integral(f, (x,)), Integral(f, (x, a, b)), ...: the innermost first. */
function integral(args: readonly Arg[]): Expr {
  const [f, lims] = splitArgs(args, 'Integral');
  let e = f;
  for (const l of lims.length ? lims : [onlySymbol(f, 'Integral')]) {
    const [v, a, b] = isTuple(l) ? l : [l];
    const n = isTuple(l) ? l.length : 1;
    if (v === undefined || (n !== 1 && n !== 3)) throw new ExpressionSyntaxError('Integral(): expected x, (x,) or (x, a, b)');
    const x = asSym(v, 'Integral');
    e = a !== undefined && b !== undefined ? new Integral([e, x, a, b]) : new Integral([e, x]);
  }
  return e;
}

/**
 * Constructors of higher layers that the parser uses when they are loaded
 * (registered by those modules). @internal
 */
export const parserHooks: {
  /**
   * Constructs an order term from the leading behavior of `e` as the given variables approach the
   * expansion point.
   *
   * @see SymPy `sympy.series.order.Order`
   */
  order?: (e: Expr, variables: readonly Sym[], point: Expr) => Expr;
  /**
   * Evaluates the limit of `e` as `z` approaches `z0` from the direction `dir`.
   *
   * @see SymPy `sympy.series.limits.limit`
   */
  limit?: (e: Expr, z: Sym, z0: Expr, dir: '+' | '-' | '+-') => Expr;
  /** Classes of higher layers called by name, e.g. Quaternion(1, 2, 3, 4) (SymPy sympify of the class name). */
  readonly constructors: Map<string, (args: readonly Expr[]) => Expr>;
  /** Builds a matrix from the rows of a parsed list literal. */
  matrixLiteral?: (rows: readonly (readonly Expr[])[]) => Expr;
  /** Functions of higher layers whose arguments may be tuples, e.g. hyper((1, 2), (3,), x). */
  readonly tupleConstructors: Map<string, (args: readonly (Expr | readonly Expr[])[]) => Expr>;
} = { constructors: new Map(), tupleConstructors: new Map() };

/** O(e), O(e, x), O(e, x, y), O(e, (x, p)), O(e, (x, p), (y, p)). */
function order(args: readonly Arg[]): Expr {
  const [e, rest] = splitArgs(args, 'O');
  const vars: Sym[] = [];
  const points: Expr[] = [];
  for (const a of rest) {
    const [v, p] = isTuple(a) ? a : [a, S.Zero];
    if (v === undefined || p === undefined || (isTuple(a) && a.length !== 2)) throw new ExpressionSyntaxError('O(): expected x or (x, point)');
    vars.push(asSym(v, 'O'));
    points.push(p);
  }
  const point = points[0] ?? S.Zero;
  // SymPy: NotImplementedError for points that differ
  if (points.some((p) => p.key !== point.key)) throw new NotImplementedError('Order at different points for the variables is not supported');
  if (parserHooks.order) return parserHooks.order(e, vars, point);
  // unreduced (SymPy reduces O(x + x**2) to O(x))
  const [v] = vars;
  if (vars.length > 1) return new Order([e, ...vars, point]);
  return v === undefined || (point instanceof Rational && point.isZero) ? new Order([e]) : new Order([e, v, point]);
}

/** Functions taking tuple arguments (the limits of SymPy's Integral, Sum, Derivative, ...). */
const TUPLE_FUNCTIONS: Record<string, (args: readonly Arg[]) => Expr> = {
  Derivative: (args) => {
    const [e, vs] = splitArgs(args, 'Derivative');
    const vc = variableCounts(e, vs, 'Derivative');
    return vc.length ? derivative(e, vc) : e;
  },
  diff: (args) => {
    const [e, vs] = splitArgs(args, 'diff');
    return variableCounts(e, vs, 'diff').reduce((acc, [v, n]) => impl.diff(acc, v, n), e);
  },
  Integral: integral,
  Sum: (args) => {
    const [f, lims] = splitArgs(args, 'Sum');
    return Sum(f, ...concreteLimits(lims, 'Sum'));
  },
  Product: (args) => {
    const [f, lims] = splitArgs(args, 'Product');
    return Product(f, ...concreteLimits(lims, 'Product'));
  },
  Subs: (args) => {
    const [e, [vs, ps, ...more]] = splitArgs(args, 'Subs');
    if (vs === undefined || ps === undefined || more.length) throw new ExpressionSyntaxError('Subs() takes an expression, variables and points');
    return Subs(e, vs, ps);
  },
  O: order,
  Order: order,
  Piecewise: (args) =>
    piecewise(
      ...args.map((a): [Expr, Expr] => {
        const [e, cond, ...more] = isTuple(a) ? a : [];
        if (e === undefined || cond === undefined || more.length) throw new ExpressionSyntaxError('Piecewise(): expected (expression, condition) pairs');
        return [e, cond];
      }),
    ),
};

const GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lamda', 'mu', 'nu', 'xi', 'omicron', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega']);
/**
 * A name of letters only, not the name of a Greek letter.
 *
 * @param name - The symbolic name or names.
 * @returns Whether the identifier may be split into single-letter symbols.
 * @see SymPy `sympy.parsing.sympy_parser._token_splittable`
 */
export const tokenSplittable = (name: string): boolean => name.length > 1 && /^[A-Za-z][A-Za-z0-9]*$/.test(name) && !GREEK.has(name.toLowerCase());

const CONSTANTS: Record<string, Expr> = {
  pi: S.Pi,
  E: S.E,
  I: S.I,
  oo: S.Infinity,
  zoo: S.ComplexInfinity,
  nan: S.NaN,
  EulerGamma: S.EulerGamma,
  Catalan: S.Catalan,
  GoldenRatio: S.GoldenRatio,
  TribonacciConstant: S.TribonacciConstant,
  True: S.true,
  False: S.false,
};

const isSymbolList = (s: ParseOptions['symbols']): s is readonly Sym[] => Array.isArray(s);

function parseNumber(s: string): Expr {
  // SymPy auto_number: a Python imaginary literal (3j) is the number times I
  if (/[jJ]$/.test(s)) return mul(parseNumber(s.slice(0, -1)), S.I);
  // Python digit separators: 123_456
  if (s.includes('_')) return parseNumber(s.replaceAll('_', ''));
  if (/^(?:\d+|0x[\da-f]+)$/i.test(s)) return Rational.of(BigInt(s));
  // SymPy auto_number: Float(s), with at least 15 digits or as many as written
  return float(s);
}

class Parser {
  private i = 0;
  private readonly symbols = new Map<string, Expr>();

  constructor(private readonly tokens: Token[], private readonly opts: ParseOptions, private readonly template = false) {
    const s = opts.symbols;
    if (isSymbolList(s)) for (const sym of s) this.symbols.set(sym.name, sym);
    else if (s) for (const [k, v] of Object.entries(s)) this.symbols.set(k, v);
    for (const [k, v] of Object.entries(opts.locals ?? {})) {
      if (typeof v === 'function') this.localFns.set(k, v);
      else if (v === null) {
        this.clashes.set(k, undefined);
        this.localFns.set(k, (...args: Expr[]) => {
          this.useClash(k, 'function');
          return SymFunction(k)(...args);
        });
      } else {
        this.symbols.set(k, sympify(v));
        this.localValues.add(k);
      }
    }
    if (this.enabled('splitSymbols') || opts.splitSymbols !== undefined) {
      const expanded: Token[] = [];
      for (const token of tokens) {
        if (token.t === 'name' && /\d/.test(token.v) && (opts.splitSymbols ?? tokenSplittable)(token.v) && !this.symbols.has(token.v) && !this.localFns.has(token.v)) {
          for (const part of defined(token.v.match(/[0-9]+|[^0-9]/g), 'split symbol')) expanded.push({ t: /[0-9]/.test(part) ? 'num' : 'name', v: part, pos: token.pos });
        } else expanded.push(token);
      }
      tokens.splice(0, tokens.length, ...expanded);
    }
  }
  private readonly localFns = new Map<string, (...args: Expr[]) => ExprLike>();
  /** The names of the locals that are expressions (calling one is a TypeError, as in Python). */
  private readonly localValues = new Set<string>();

  /** Whether the token at an index is an arithmetic operator. */
  private arithmeticAt(index: number): boolean {
    const t = this.tokens[index];
    return t?.t === 'op' && ['+', '-', '*', '/', '**'].includes(t.v);
  }
  private peek(): Token {
    // the end token stops every rule, so the parser never reads past it
    return at(this.tokens, this.i);
  }
  private next(): Token {
    const t = this.peek();
    this.i++;
    return t;
  }
  private isOp(v: string): boolean {
    const t = this.peek();
    return t.t === 'op' && t.v === v;
  }
  private isKeyword(name: string): boolean {
    const token = this.peek();
    return token.t === 'name' && token.v === name;
  }
  private expectKeyword(name: string): void {
    if (!this.isKeyword(name)) throw new ExpressionSyntaxError(`Expected '${name}' at ${this.peek().pos}`);
    this.next();
  }
  private expect(v: string): void {
    const t = this.next();
    if (t.t !== 'op' || t.v !== v) throw new ExpressionSyntaxError(`Expected '${v}' at ${t.pos}`);
  }

  /** Is the transformation enabled ('implicit' enables all but the splitting of symbols, 'all' every one)? */
  private enabled(t: ParseTransformation): boolean {
    const tr = this.opts.transformations;
    if (tr === 'all') return true;
    if (tr === 'implicit') return t !== 'splitSymbols';
    return tr !== undefined && tr !== 'standard' && tr.includes(t);
  }
  private get raw(): boolean {
    return this.opts.evaluate === false;
  }
  // unevaluated arithmetic (SymPy evaluate=False): nodes built as written, sums and products flattened
  private add2(a: Expr, b: Expr): Expr {
    if (!this.raw) return add(a, b);
    return new Add([...(a instanceof Add ? a.args : [a]), ...(b instanceof Add ? b.args : [b])]);
  }
  private mul2(a: Expr, b: Expr): Expr {
    if (!this.raw) return mul(a, b);
    return new Mul([...(a instanceof Mul ? a.args : [a]), ...(b instanceof Mul ? b.args : [b])]);
  }
  private pow2(a: Expr, b: Expr): Expr {
    return this.raw ? new Pow(a, b) : pow(a, b);
  }

  parse(): Expr {
    const e = this.equation();
    this.expectEnd();
    return e;
  }

  parseValue(): ParsedValue {
    const value = this.value();
    this.expectEnd();
    return value;
  }

  private expectEnd(): void {
    const t = this.peek();
    if (t.t !== 'end') {
      const hint = t.t === 'name' || t.t === 'num' || (t.t === 'op' && t.v === '(') || t.t === 'value' ? ` (${missingProduct})` : '';
      throw new ExpressionSyntaxError(`Unexpected token at ${t.pos}${hint}`);
    }
  }

  private value(): ParsedValue {
    if (this.isOp('[')) return this.sequence('[', ']');
    if (this.startsTuple()) return new ParsedTuple(this.sequence('(', ')'));
    const token = this.peek();
    const next = token.t === 'end' ? token : at(this.tokens, this.i + 1);
    if (token.t === 'name' && (next.t === 'end' || (next.t === 'op' && [',', ')', ']'].includes(next.v)))) {
      if (token.v === 'True' || token.v === 'False') {
        this.next();
        return token.v === 'True';
      }
      // a result is never null (SymPy gives None)
      if (token.v === 'None') throw new SympifyError('Cannot convert None to an expression', token.v);
    }
    return this.equation();
  }

  private startsTuple(): boolean {
    if (!this.isOp('(')) return false;
    const next = at(this.tokens, this.i + 1);
    if (next.t === 'op' && next.v === ')') return true;
    let depth = 0;
    for (let i = this.i + 1; i < this.tokens.length; i++) {
      const token = at(this.tokens, i);
      if (token.t !== 'op') continue;
      if (token.v === ',' && depth === 0) return true;
      if (token.v === ')' && depth === 0) return false;
      if (token.v === '(' || token.v === '[') depth++;
      if (token.v === ')' || token.v === ']') depth--;
    }
    return false;
  }

  private sequence(open: string, close: string): ParsedValue[] {
    this.expect(open);
    const items: ParsedValue[] = [];
    while (!this.isOp(close)) {
      items.push(this.value());
      if (!this.isOp(',')) break;
      this.next();
    }
    this.expect(close);
    return items;
  }

  /** a = b = ... as nested equations (convert_equals_signs), the lowest precedence. */
  private equation(): Expr {
    let e = this.boolOr();
    while (this.opts.convertEqualsSigns === true && this.isOp('=')) {
      this.next();
      const r = this.boolOr();
      // an equation of truth values (Eq(Eq(2, x), False)) stays as written
      const bool = (x: Expr): boolean => x instanceof Rel || x instanceof BoolAtom || x instanceof BoolOp;
      e = bool(e) || bool(r) ? new Rel('Eq', e, r) : rel('Eq', e, r);
    }
    return e;
  }

  // logical operators: | then ^ (Xor, without convert_xor) then & then ~
  private boolOr(): Expr {
    let e = this.boolXor();
    while (this.isOp('|')) {
      this.next();
      e = or(e, this.boolXor());
    }
    return e;
  }
  private boolXor(): Expr {
    let e = this.boolAnd();
    while (this.opts.convertXor === false && this.isOp('^')) {
      this.next();
      e = xor(e, this.boolAnd());
    }
    return e;
  }
  private boolAnd(): Expr {
    let e = this.boolNot();
    while (this.isOp('&')) {
      this.next();
      e = and(e, this.boolNot());
    }
    return e;
  }
  private boolNot(): Expr {
    if (this.isOp('~')) {
      this.next();
      return not(this.boolNot());
    }
    return this.relation();
  }

  /**
   * a < b, a <= b, a > b, a >= b, a == b and a != b; a chain a < b < c is
   * And(a < b, b < c) as in Python. Evaluated, == and != compare the
   * expressions structurally (Python's operators); unevaluated
   * (evaluate=False) every comparison is a relation (Eq, Ne, Lt, ...).
   */
  private relation(): Expr {
    let lhs = this.sum();
    const ops: Record<string, RelOp> = { '<': 'Lt', '<=': 'Le', '>': 'Gt', '>=': 'Ge', '==': 'Eq', '!=': 'Ne' };
    const rels: Expr[] = [];
    for (let t = this.peek(); t.t === 'op' && ops[t.v] !== undefined; t = this.peek()) {
      const op = defined(ops[t.v], 'relational operator');
      this.next();
      const rhs = this.sum();
      if (this.raw) rels.push(new Rel(op, lhs, rhs));
      else if (op === 'Eq' || op === 'Ne') rels.push((lhs.key === rhs.key) === (op === 'Eq') ? S.true : S.false);
      else rels.push(rel(op, lhs, rhs));
      lhs = rhs;
    }
    const next = this.peek();
    if (this.raw && next.t === 'name' && ['is', 'in', 'not'].includes(next.v)) {
      this.next();
      if (next.v === 'not') this.expectKeyword('in');
      else if (next.v === 'is' && this.isKeyword('not')) this.next();
      this.sum();
      throw new RangeError('Membership and identity comparisons cannot be held unevaluated');
    }
    if (rels.length <= 1) return rels[0] ?? lhs;
    if (this.raw) return new BoolOp('And', rels);
    // Python evaluates a chain with the truth value of each comparison
    if (rels.some((r) => !(r instanceof BoolAtom))) throw new TypeError('cannot determine truth value of Relational');
    return and(...rels);
  }

  private sum(): Expr {
    let e = this.product();
    for (;;) {
      if (this.isOp('+')) {
        this.next();
        e = this.add2(e, this.product());
      } else if (this.isOp('-')) {
        this.next();
        const t = this.product();
        e = this.raw ? this.add2(e, this.mul2(Rational.of(-1n), t)) : sub(e, t);
      } else return e;
    }
  }

  /** Can the next token start a factor of an implicit product? */
  private startsFactor(): boolean {
    const t = this.peek();
    return t.t === 'num' || t.t === 'name' || t.t === 'value' || (t.t === 'op' && t.v === '(');
  }

  private product(): Expr {
    let e = this.unary();
    for (;;) {
      if (this.isOp('*')) {
        this.next();
        e = this.mul2(e, this.unary());
      } else if (this.isOp('/')) {
        this.next();
        const d = this.unary();
        e = this.raw ? this.mul2(e, new Pow(d, Rational.of(-1n))) : div(e, d);
      } else if (this.enabled('implicitMultiplication') && this.startsFactor()) {
        e = this.mul2(e, this.unary());
      } else return e;
    }
  }

  private unary(): Expr {
    if (this.isOp('-')) {
      this.next();
      const u = this.unary();
      if (this.raw) return u instanceof Rational || u instanceof Float ? neg(u) : new Mul([Rational.of(-1n), u]);
      return neg(u);
    }
    if (this.isOp('+')) {
      this.next();
      return this.unary();
    }
    return this.power();
  }

  private power(): Expr {
    const base = this.factorials(this.atom());
    if (this.isOp('[')) {
      this.next();
      // A list can itself be used as an index, e.g. 0.1[[1]].
      const list = this.isOp('[');
      if (list) this.next();
      this.equation();
      if (list) this.expect(']');
      this.expect(']');
      throw new TypeError(`${String(base)} is not subscriptable`);
    }
    if (base.isNumber && !this.enabled('implicitMultiplication') && (this.isOp('(') || this.peek().t === 'value')) {
      throw new TypeError(`${String(base)} is not callable (${missingProduct})`);
    }
    if ((this.isOp('^') && this.opts.convertXor !== false) || this.isOp('**')) {
      this.next();
      return this.pow2(base, this.unary());
    }
    return base;
  }

  /** SymPy factorial_notation: x! is factorial(x) and x!! is factorial2(x); more marks are an error. */
  private factorials(e0: Expr): Expr {
    let e = e0;
    for (let t = this.peek(); t.t === 'op' && /^!+$/.test(t.v); t = this.peek()) {
      if (t.v.length > 2) throw new ExpressionSyntaxError(`Unexpected '${t.v}' at ${t.pos}`);
      this.next();
      e = fn(t.v.length === 1 ? 'factorial' : 'factorial2', [e], { evaluate: !this.raw });
    }
    return e;
  }

  /** A call argument: an expression, or a tuple (a, b, ...) in parentheses. */
  private arg(): Arg {
    const start = this.i;
    if (this.isOp('(')) {
      this.next();
      const first = this.boolOr();
      if (this.isOp(',')) {
        const items = [first];
        while (this.isOp(',')) {
          this.next();
          // a trailing comma: (x,)
          if (this.isOp(')')) break;
          items.push(this.boolOr());
        }
        this.expect(')');
        return items;
      }
      // a parenthesized expression: parse the whole argument again
      this.i = start;
    }
    return this.sum();
  }

  /** Limit(e, z, z0[, dir]) and limit(...): the direction is a string, positional or by keyword. */
  private limitCall(name: string): Expr {
    const args: Expr[] = [];
    let dir: string | undefined;
    for (;;) {
      const t = this.peek();
      const after = this.tokens[this.i + 1];
      const keyword = t.t === 'name' && t.v === 'dir' && after?.t === 'op' && after.v === '=';
      if (keyword) this.i += 2;
      const value = this.peek();
      if (value.t === 'str') {
        this.next();
        dir = value.v;
      } else if (keyword) throw new ExpressionSyntaxError(`Expected a string at ${value.pos}`);
      else args.push(this.sum());
      if (!this.isOp(',')) break;
      this.next();
    }
    this.expect(')');
    const [e, z, z0] = args;
    if (e === undefined || z === undefined || z0 === undefined || args.length !== 3) throw new ExpressionSyntaxError(`${name}() takes an expression, a variable, a point and a direction`);
    if (dir !== undefined && dir !== '+' && dir !== '-' && dir !== '+-') throw new RangeError(`direction must be one of '+', '-' or '+-', not ${dir}`);
    if (name === 'limit') return defined(parserHooks.limit, 'limit evaluation')(e, asSym(z, name), z0, dir ?? '+');
    // SymPy: the direction at an infinite point is fixed by the point
    const atInfinity = z0.key === S.Infinity.key ? '-' : z0.key === S.NegativeInfinity.key ? '+' : undefined;
    return new Limit([e, z, z0], atInfinity ?? dir ?? '+');
  }

  /** The symbol (or constant) of a name. */
  /** The use of each null local so far: as a symbol or as a function. */
  private readonly clashes = new Map<string, 'symbol' | 'function' | undefined>();

  private useClash(name: string, use: 'symbol' | 'function'): void {
    const previous = this.clashes.get(name);
    if (previous !== undefined && previous !== use) throw new TypeError(`'${name}' is used both as a symbol and as a function`);
    this.clashes.set(name, use);
  }

  private symbolOf(name: string): Expr {
    if (this.clashes.has(name)) {
      this.useClash(name, 'symbol');
      return new Sym(name);
    }
    const known = this.symbols.get(name) ?? CONSTANTS[name];
    if (known) return known;
    const s = new Sym(name, this.opts.assumptions ?? {});
    this.symbols.set(name, s);
    return s;
  }

  private atom(): Expr {
    const t = this.next();
    switch (t.t) {
      case 'num':
        return parseNumber(t.v);
      case 'value':
        return t.v;
      case 'name': {
        // implicit application: sin x
        const rawName = t.v === 'Abs' ? 'abs' : t.v === 'ln' ? 'log' : t.v;
        const rawFn = UNEVALUATED_FUNCTIONS[rawName];
        const knownFn = this.raw && rawFn
          ? (args: Expr[]) => fn(rawFn, args, { evaluate: false })
          : this.raw && ['sqrt', 'cbrt', 'exp'].includes(t.v)
            ? (args: Expr[]) => t.v === 'exp' ? new Pow(S.E, argAt(args, 0, t.v)) : new Pow(argAt(args, 0, t.v), Rational.of(1, t.v === 'sqrt' ? 2 : 3))
            : FUNCTIONS[t.v] ?? parserHooks.constructors.get(t.v);
        // function exponentiation: sin**2(x) and sin**2 x are sin(x)**2
        if (this.enabled('functionExponentiation') && knownFn && (this.isOp('**') || (this.isOp('^') && this.opts.convertXor !== false))) {
          this.next();
          // the exponent ends at the parenthesis of the argument: sin**y(x) is sin(x)**y
          const nt = this.peek();
          const nameOnly = nt.t === 'name' && at(this.tokens, this.i + 1).t === 'op';
          if (nameOnly) this.next();
          const e = nameOnly ? this.symbolOf(nt.v) : this.atom();
          // without implicit application the argument is in parentheses
          if (!this.isOp('(') && !this.enabled('implicitApplication')) throw new ExpressionSyntaxError(`Expected '(' at ${this.peek().pos}`);
          const arg = this.isOp('(') ? this.atom() : this.power();
          return this.pow2(knownFn([arg]), e);
        }
        // the argument of an implicit application is the whole product that follows (sin 2x y is sin(2*x*y))
        if (this.enabled('implicitApplication') && knownFn && !this.isOp('(') && this.startsFactor()) return knownFn([this.product()]);
        // split_symbols: an unknown name of several letters is a product of one-letter symbols
        const splits = (this.enabled('splitSymbols') || this.opts.splitSymbols !== undefined) && !knownFn && (this.opts.splitSymbols ?? tokenSplittable)(t.v) && !this.symbols.has(t.v) && CONSTANTS[t.v] === undefined;
        if (splits && !this.isOp('(')) return t.v.split('').map((c) => this.symbolOf(c)).reduce((a, b) => this.mul2(a, b));
        // before a parenthesis the letters are multiplied implicitly and the last one applies (ay(x) is a*y*(x), af(x) a*f(x))
        if (splits && this.enabled('implicitMultiplication') && !this.localFns.has(t.v) && TUPLE_FUNCTIONS[t.v] === undefined) {
          this.tokens.splice(this.i - 1, 1, ...t.v.split('').map((c): Token => ({ t: 'name', v: c, pos: t.pos })));
          this.i--;
          return this.atom();
        }
        // a function that is not applied: Python multiplies or raises the function class (sin x, sin**2(x))
        if (knownFn !== undefined && this.enabled('implicitMultiplication') && !this.isOp('(')) {
          if (this.isOp('**') || this.isOp('^')) throw new TypeError(`unsupported operand: the function ${t.v} raised to a power`);
          if (this.startsFactor()) throw new ExpressionSyntaxError(`the function ${t.v} is not applied at ${t.pos}`);
        }
        // with implicit multiplication a known symbol before '(' multiplies (x(y + 1))
        const tupleFn = this.localFns.has(t.v) ? undefined : TUPLE_FUNCTIONS[t.v] ?? parserHooks.tupleConstructors.get(t.v);
        const asSymbol = this.enabled('implicitMultiplication') && !knownFn && !tupleFn && !this.localFns.has(t.v) && this.isOp('(');
        if (this.isOp('(') && !asSymbol) {
          // unknown names applied to arguments are undefined functions (like SymPy's parse_expr)
          const local = this.localFns.get(t.v);
          if (this.localValues.has(t.v)) throw new TypeError(`'${t.v}' is an expression, not a function`);
          const f = local ? (args: Expr[]) => sympify(local(...args)) : (knownFn ?? ((args: Expr[]) => SymFunction(t.v)(...args)));
          this.next();
          if (t.v === 'Matrix' && !local && parserHooks.matrixLiteral && this.isOp('[')) {
            const items = this.sequence('[', ']');
            if (this.isOp(',')) this.next();
            this.expect(')');
            const flat = items.every((item) => item instanceof Expr);
            const rows = items.map((item) => flat ? [item] : item);
            if (!rows.every((row): row is Expr[] => Array.isArray(row) && row.every((item) => item instanceof Expr))) {
              throw new TypeError('Matrix() requires a list of entries or a list of rows');
            }
            return parserHooks.matrixLiteral(rows);
          }
          if ((t.v === 'Limit' || (t.v === 'limit' && parserHooks.limit)) && !local) return this.limitCall(t.v);
          const args: Arg[] = [this.arg()];
          while (this.isOp(',')) {
            this.next();
            args.push(this.arg());
          }
          this.expect(')');
          return tupleFn ? tupleFn(args) : f(plainArgs(args, t.v));
        }
        // a constructor (O, Sum, Integral) that is an operand of arithmetic: Python cannot add or multiply the class (O + 1)
        if (!this.template && tupleFn !== undefined && !this.symbols.has(t.v) && (this.arithmeticAt(this.i) || this.arithmeticAt(this.i - 2))) {
          throw new TypeError(`unsupported operand: ${t.v} is not applied at ${t.pos}`);
        }
        return this.symbolOf(t.v);
      }
      case 'op':
        if (t.v === '(') {
          const e = this.equation();
          this.expect(')');
          return e;
        }
        throw new ExpressionSyntaxError(`Unexpected '${t.v}' at ${t.pos}`);
      case 'str':
        throw new ExpressionSyntaxError(`Unexpected string at ${t.pos}`);
      case 'end':
        throw new ExpressionSyntaxError('Unexpected end of input');
    }
  }
}

/**
 * Parses a string in SymPy's syntax into an expression. Unknown names become
 * symbols (with `assumptions`) or undefined functions when they are called;
 * `^` is a power unless `convertXor` is `false`.
 *
 * @param src - The text of the expression.
 * @param opts - See {@link ParseOptions}.
 * @returns The expression.
 * @throws SyntaxError when the text is not a valid expression.
 * @see SymPy `sympy.parsing.sympy_parser.parse_expr`
 * @example
 * ```ts
 * import { parse, simplify } from '@symjs/symjs';
 *
 * parse('x**2 + 2*x + 1'); // => x**2 + 2*x + 1
 * parse('2*x^3'); // => 2*x**3
 * parse('1 + 2', { evaluate: false }); // => 1 + 2
 * simplify(parse('cos(t/2)^2 + sin(t/2)^2', { assumptions: { real: true } })); // => 1
 * ```
 */
export function parse(src: string, opts: ParseOptions = {}): Expr {
  const tokens: Token[] = [];
  tokenize(src, 0, tokens);
  tokens.push({ t: 'end', pos: src.length });
  return new Parser(tokens, opts).parse();
}

/** Parses an expression, a boolean, or a nested list or tuple literal; `None` raises SympifyError. */
export function parseValue(src: string, opts: ParseOptions = {}): ParsedValue {
  const tokens: Token[] = [];
  tokenize(src, 0, tokens);
  tokens.push({ t: 'end', pos: src.length });
  return new Parser(tokens, opts).parseValue();
}

/** The expression form of an interpolated object (a matrix); throws SympifyError for other objects. */
function interpolated(value: Sympifiable): Expr {
  const v = exprHooks.fromObject?.(value);
  if (v === undefined) throw new SympifyError('Cannot convert the interpolated value to an expression', value);
  return v;
}

/**
 * Tagged template for writing expressions with ordinary operators
 * (`+ - * / ^ **`, function calls, constants such as `pi`, `E`, `I`, `oo`).
 * Interpolated values may be expressions, numbers, bigints or matrices (a
 * `Matrix` becomes an `ImmutableMatrix`, as SymPy's sympify makes it); a bare
 * name in the template refers to an interpolated symbol of the same name, and
 * other names become plain symbols, so a JavaScript variable is used only
 * through `${...}`. The grammar is the one of {@link parse}.
 *
 * @param strings - The literal parts of the template.
 * @param values - The interpolated values.
 * @returns The expression.
 * @throws SyntaxError when the text is not a valid expression.
 * @example
 * ```ts
 * import { ex, isReal, symbols } from '@symjs/symjs';
 *
 * const [t] = symbols('theta', { real: true });
 * ex`cos(${t}/2) - I*sin(${t}/2)`; // => -I*sin(theta/2) + cos(theta/2)
 * ex`${t} + theta`; // => 2*theta
 * isReal(ex`${t}/2 + theta`); // => True
 * isReal(ex`theta`); // => unknown
 * ex`(x + 1)^2/${2n}`; // => (x + 1)**2/2
 * ```
 */
export function ex(strings: TemplateStringsArray, ...values: (ExprLike | Sympifiable)[]): Expr {
  const tokens: Token[] = [];
  const symbols: Record<string, Expr> = {};
  let offset = 0;
  strings.forEach((s, i) => {
    tokenize(s, offset, tokens);
    offset += s.length;
    const value = values[i];
    if (value !== undefined) {
      const v = value instanceof Expr || typeof value === 'number' || typeof value === 'bigint' ? sympify(value) : interpolated(value);
      // bare names in the template refer to the interpolated symbols of the same name
      if (v instanceof Sym) symbols[v.name] = v;
      tokens.push({ t: 'value', v, pos: offset });
    }
  });
  tokens.push({ t: 'end', pos: offset });
  return new Parser(tokens, { symbols }, true).parse();
}
