// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file The Risch algorithm for transcendental elementary integrands,
 * ported from SymPy's `sympy/integrals/risch.py` (Aaron Meurer,
 * following Bronstein, "Symbolic Integration I: Transcendental
 * Functions"): the construction of the differential extension (the tower
 * of exp and log monomials, with the structure theorems deciding whether a
 * new monomial is needed), the integration of hyperexponential and
 * primitive monomials, and risch_integrate, which either returns an
 * elementary antiderivative or proves that none exists
 * (NonElementaryIntegral).
 *
 * Hypertangent (tan) monomials and the nonlinear cases are not supported,
 * as in SymPy, which raises NotImplementedError for them.
 */

import { at, cast as castTo, defined, expectType } from '../core/guard';
import { NotImplementedError } from '../core/errors';
import type { ExprLike } from '../core/nodes';
import { Constant, Dummy, Expr, Fn, Integral, Pow, Rational, S, Sym } from '../core/nodes';
import { Ne, piecewise } from '../core/logic';
import { add, div, exp, mul, pow, sympify } from '../core/ops';
import { Poly } from '../polys/sympoly';
import { FractionField, QQ } from '../polys/domains';
import { isRationalFunction } from '../core/methods';
import { lcm as ilcm } from '../core/numbers';
import { subs, xreplace } from '../core/traverse';
import { Lambda } from '../core/lambda';
import { compareKeys, sortKey } from '../printing/sortkey';
import { log } from '../functions/elementary/elementary';
import { rewrite } from '../simplify/rewrite';
import { cancel } from '../simplify/rational';
import { rischDEOrNone } from './rde';
import { isDerivK, isLogDerivKTRadical, limitedIntegrate } from './prde';
import type { ExtensionKind } from './rischbase';
import type { LambdaNode } from '../core/lambda';
import {
  DiffExtension,
  NonElementaryIntegral,
  asPoly1t as kAsPoly1t,
  decrementLevel,
  gcdexDiophantine as kGcdexDiophantine,
  canonicalRepresentation as kCanonicalRepresentation,
  derivation as kDerivation,
  derivationBasic as kDerivationBasic,
  hermiteReduce as kHermiteReduce,
  polynomialReduce as kPolynomialReduce,
  residueReduce as kResidueReduce,
  residueReduceDerivation,
  residueReduceToBasic as kResidueReduceToBasic,
  splitfactor as kSplitfactor,
  splitfactorSqf as kSplitfactorSqf,
} from './rischbase';
import { KPoly, exprDiff, fracIn as kFracIn, kCancel } from './rischpoly';

export { NonElementaryIntegral } from './rischbase';

/** The integrator of rational functions used in the base case (set by integrals/integrate). */
export const rischHooks: { integrate?: (f: Expr, x: Sym) => Expr } = {};

const isE = (e: Expr): boolean => e instanceof Constant && e.name === 'E';
const isExp = (e: Expr): e is Pow => e instanceof Pow && isE(e.base);
const isLog = (e: Expr): e is Fn => e instanceof Fn && e.name === 'log';
const TRIG = new Set(['sin', 'cos', 'tan', 'atan', 'asin', 'acos']);

/** Subexpressions satisfying pred, without repetitions. */
function subexprs(e: Expr, pred: (e: Expr) => boolean): Map<string, Expr> {
  const out = new Map<string, Expr>();
  const go = (x: Expr): void => {
    if (pred(x)) out.set(x.key, x);
    x.args.forEach(go);
  };
  go(e);
  return out;
}

const nodes = (e: Expr): number => 1 + e.args.reduce((s, a) => s + nodes(a), 0);

/** SymPy ordered(): by the number of nodes, then by default_sort_key. */
function ordered(es: Iterable<Expr>): Expr[] {
  return [...es].sort((a, b) => nodes(a) - nodes(b) || compareKeys(sortKey(a), sortKey(b)));
}

/**
 * The terms grouped by rational multiples:
 * [(base, [(term, integer multiple)])], ordered by the base.
 *
 * @remarks SymPy returns `[(x/6, [(x, 6), (x/2, 3), (2*x/3, 4)]), (x**2 + 1, [(x**2 + 1, 1)])]`.
 *
 * @param exprs - The expressions to group by rational proportionality.
 * @returns Groups of expressions with their integer exponents relative to a common base.
 * @see SymPy `sympy.integrals.risch.integer_powers`
 * @example
 * ```ts
 * import { ex, integerPowers } from '@symjs/symjs';
 * integerPowers([ex`x`, ex`x/2`, ex`x**2 + 1`, ex`2*x/3`]); // => [[x/6, [[x, 6], [x/2, 3], [2*x/3, 4]]], [x**2 + 1, [[x**2 + 1, 1]]]]
 * ```
 */
export function integerPowers(exprs: readonly Expr[]): [Expr, [Expr, Rational][]][] {
  const terms: [Expr, [Expr, Rational][]][] = [];
  for (const term of exprs) {
    const found = terms.find(([trm]) => cancel(mul(term, pow(trm, -1))) instanceof Rational);
    if (found) found[1].push([term, rat(cancel(mul(term, pow(found[0], -1))))]);
    else terms.push([term, [[term, S.One]]]);
  }
  const out: [Expr, [Expr, Rational][]][] = terms.map(([term, list]) => {
    let den = 1n;
    for (const [, i] of list) den = ilcm(den, i.q);
    const c = Rational.of(den);
    return [mul(term, pow(c, -1)), list.map(([i, j]): [Expr, Rational] => [i, rat(mul(j, c))])];
  });
  return out.sort((a, b) => compareKeys(sortKey(a[0]), sortKey(b[0])));
}

/** A rational multiple (the terms are grouped by rational ratios). */
const rat = (e: Expr): Rational => expectType(e, (v): v is Rational => v instanceof Rational, 'a rational multiple');

/** SymPy update_sets: the old elements still present, plus the new ones satisfying func. */
function updateSets(seq: readonly Expr[], atoms: Map<string, Expr>, func: (e: Expr) => boolean): Expr[] {
  const keep = new Map<string, Expr>();
  for (const s of seq) if (atoms.has(s.key)) keep.set(s.key, s);
  for (const [k, a] of atoms) if (!keep.has(k) && func(a)) keep.set(k, a);
  return [...keep.values()];
}

/**
 * A manually given differential extension (SymPy `DifferentialExtension(extension={...})`): the
 * derivations of the monomials and, optionally, the other attributes of the extension. The
 * attributes T, t, d, cases, case, x and level are derived from D.
 */
export interface DifferentialExtensionSpec {
  /** The derivations Dt of the monomials, each a polynomial in its monomial. */
  D: readonly Poly[];
  /** The monomials (by default the generators of D). */
  T?: readonly Sym[];
  /** The integration variable (by default T[0]). */
  x?: Sym;
  /** The kind of each monomial: 'none' for x, 'exp' or 'log'. */
  exts?: readonly ExtensionKind[];
  /** The argument of each exp or log monomial. */
  extargs?: readonly Expr[];
  /** The functions of x that the monomials above x stand for. */
  Tfuncs?: readonly LambdaNode[];
  /** The integrand. */
  f?: ExprLike;
  /** The integrand in terms of the monomials. */
  newf?: ExprLike;
  /** The numerator of the integrand as a polynomial in the top monomial. */
  fa?: Poly;
  /** The denominator of the integrand as a polynomial in the top monomial. */
  fd?: Poly;
  /** The substitutions applied to the integral after the integration. */
  backsubs?: readonly (readonly [Expr, Expr])[];
}

const isSpec = (f: ExprLike | DifferentialExtensionSpec): f is DifferentialExtensionSpec => typeof f === 'object' && !(f instanceof Expr) && 'D' in f;

/** The generator of a univariate polynomial. */
const symGen = (p: Poly): Sym => expectType(at(p.gens, 0), (g): g is Sym => g instanceof Sym, 'a polynomial in a symbol');

/** A public polynomial as a polynomial in its first generator with expression coefficients. */
const toK = (p: Poly): KPoly => KPoly.of(p.asExpr(), symGen(p));

/** A polynomial with expression coefficients as a public polynomial. */
const fromK = (p: KPoly): Poly => Poly.from(p.asExpr(), [p.gen]);


/** Options of the construction of a differential extension. */
export interface DifferentialExtensionOptions {
  /** Which kind of monomial to look for first: 'log' (default) or 'exp'. */
  handleFirst?: 'log' | 'exp';
  /** Name the monomials with Dummy symbols (risch_integrate does). */
  dummy?: boolean;
  /** Rewrite trigonometric functions in exp and log (default: when the integrand contains I). */
  rewriteComplex?: boolean;
}

/**
 * A differential extension of K(x) containing an integrand (SymPy
 * DifferentialExtension): the monomials T = [x, t0, t1, ...], their
 * derivations D, the integrand as fa/fd in the top monomial, and the back
 * substitutions. A manual extension is given as an `ExtensionSpec`.
 *
 * @see SymPy `sympy.integrals.risch.DifferentialExtension`
 */
export class DifferentialExtension extends DiffExtension {
  /**
   * Determines whether tower generators are distinct dummy symbols.
   *
   * @see SymPy `sympy.integrals.risch.DifferentialExtension.dummy`
   */
  readonly dummy: boolean;
  private ts: Generator<Sym, never>;

  /**
   * Creates a DifferentialExtension instance.
   *
   * @param f - The integrand.
   * @param x - The integration variable.
   * @param opts - The differential extension settings.
   */
  constructor(f: ExprLike | DifferentialExtensionSpec, x?: Sym, opts: DifferentialExtensionOptions = {}) {
    if (!isSpec(f)) {
      const integrand: unknown = f;
      if (integrand === undefined || !(x instanceof Sym)) throw new RangeError('Provide an integrand and variable or a differential extension with derivations');
      const fe = sympify(f);
      const xs = x;
      super({ D: [KPoly.one(xs)] });
      this.dummy = opts.dummy ?? false;
      this.ts = this.symbols();
      this.f = fe;
      this.x = xs;
      this.build(opts.handleFirst ?? 'log', opts.rewriteComplex);
    } else {
      super({ D: f.D.map(toK), T: f.T, x: f.x, exts: f.exts, extargs: f.extargs, Tfuncs: f.Tfuncs });
      this.dummy = opts.dummy ?? false;
      this.ts = this.symbols();
      if (f.f !== undefined) this.f = sympify(f.f);
      if (f.newf !== undefined) this.newf = sympify(f.newf);
      if (f.fa !== undefined) this.kfa = toK(f.fa);
      if (f.fd !== undefined) this.kfd = toK(f.fd);
      if (f.backsubs !== undefined) this.backsubs = f.backsubs.map(([a, b]): [Expr, Expr] => [a, b]);
    }
  }

  /**
   * The derivations of the monomials, each a polynomial in its monomial.
   *
   * @see SymPy `sympy.integrals.risch.DifferentialExtension.D`
   */
  get D(): Poly[] {
    return this.kD.map(fromK);
  }

  /**
   * The derivation of the monomial of the current level.
   *
   * @see SymPy `sympy.integrals.risch.DifferentialExtension.d`
   */
  get d(): Poly {
    return fromK(this.kd);
  }

  /**
   * The numerator of the integrand as a polynomial in the top monomial.
   *
   * @see SymPy `sympy.integrals.risch.DifferentialExtension.fa`
   */
  get fa(): Poly {
    return fromK(this.kfa);
  }

  /**
   * The denominator of the integrand as a polynomial in the top monomial.
   *
   * @see SymPy `sympy.integrals.risch.DifferentialExtension.fd`
   */
  get fd(): Poly {
    return fromK(this.kfd);
  }

  private *symbols(): Generator<Sym, never> {
    for (let i = 0; ; i++) yield this.dummy ? new Dummy(`t${i}`) : new Sym(`t${i}`);
  }

  /** Start over with the current integrand (SymPy reset). */
  private reset(): void {
    this.t = this.x;
    this.T = [this.x];
    this.kD = [KPoly.one(this.x)];
    this.level = -1;
    this.exts = ['none'];
    this.extargs = [S.Zero];
    this.ts = this.symbols();
    this.backsubs = [];
    this.Tfuncs = [];
    this.newf = this.f;
  }

  private hasT(e: Expr): boolean {
    return this.T.some((s) => e.has(s));
  }

  private ratT(e: Expr): boolean {
    return isRationalFunction(e, this.T);
  }

  private build(handleFirst: 'log' | 'exp', rewriteComplexIn: boolean | undefined): void {
    const x = this.x;
    this.reset();
    let expNew: boolean | undefined = true;
    let logNew = true;
    const rewriteComplex = rewriteComplexIn ?? this.f.has(S.I);
    if (rewriteComplex) {
      let g = this.newf;
      for (const name of ['sin', 'cos', 'cot', 'tan', 'sinh', 'cosh', 'coth', 'tanh']) g = rewrite(g, 'exp', { pattern: [name] });
      for (const name of ['asin', 'acos', 'acot', 'atan']) g = rewrite(g, 'log', { pattern: [name] });
      this.newf = cancel(g);
    } else if ([...subexprs(this.f, (e) => e instanceof Fn && TRIG.has(e.name)).values()].some((e) => e.has(x))) {
      throw new NotImplementedError('Trigonometric extensions are not supported (yet!)');
    }
    let exps: Expr[] = [];
    let pows: Expr[] = [];
    let numpows: Expr[] = [];
    let sympows: Expr[] = [];
    let logs: Expr[] = [];
    let symlogs: Expr[] = [];
    for (;;) {
      if (this.ratT(this.newf)) break;
      if (expNew === false && !logNew) {
        throw new NotImplementedError(`Couldn't find an elementary transcendental extension for ${String(this.f)}.  Try using a manual extension with the extension flag.`);
      }
      [exps, pows, numpows, sympows, logNew] = this.rewriteExpsPows(exps, pows, numpows, sympows, logNew);
      [logs, symlogs] = this.rewriteLogs(logs, symlogs);
      if (handleFirst === 'exp' || !logNew) {
        expNew = this.expPart(exps);
        if (expNew === undefined) {
          this.f = this.newf;
          this.reset();
          expNew = true;
          continue;
        }
      }
      if (handleFirst === 'log' || !expNew) logNew = this.logPart(logs);
    }
    [this.kfa, this.kfd] = kFracIn(this.newf, this.t);
    this.autoAttrs();
  }

  private expAtoms(): Map<string, Expr> {
    return subexprs(this.newf, isExp);
  }

  private expFilter = (i: Expr): boolean => isExp(i) && this.ratT(i.exp) && this.hasT(i.exp);

  private rewriteExpsPows(exps0: Expr[], pows0: Expr[], numpows0: Expr[], sympows0: Expr[], logNew0: boolean): [Expr[], Expr[], Expr[], Expr[], boolean] {
    let logNew = logNew0;
    const ratpows = [...subexprs(this.newf, (i) => i instanceof Pow && isExp(i.base) && i.exp instanceof Rational).values()];
    for (const i of ratpows) {
      const p = castTo(i, Pow);
      const repl = exp(mul(p.exp, castTo(p.base, Pow).exp));
      this.backsubs.push([repl, i]);
      this.newf = xreplace(this.newf, [[i, repl]]);
    }
    let exps = updateSets(exps0, this.expAtoms(), this.expFilter);
    const powAtoms = subexprs(this.newf, (i) => i instanceof Pow && !isE(i.base));
    const pows = updateSets(pows0, powAtoms, (i) => i instanceof Pow && this.ratT(i.exp) && this.hasT(i.exp));
    const powMap = new Map(pows.map((p) => [p.key, p]));
    const numpows = updateSets(numpows0, powMap, (i) => !this.hasT(castTo(i, Pow).base));
    const rest = new Map([...powMap].filter(([k]) => !numpows.some((n) => n.key === k)));
    // (the exponents contain a monomial: they are not integers)
    const sympows = updateSets(sympows0, rest, (i) => this.ratT(castTo(i, Pow).base));
    for (const i of ordered(pows)) {
      const p = castTo(i, Pow);
      const old = i;
      const nw = exp(mul(p.exp, log(p.base)));
      let newterm: Expr;
      if (sympows.some((s) => s.key === i.key)) {
        const [basea, based] = kFracIn(p.base, this.t);
        const A = isDerivK(basea, based, this);
        if (A === undefined) {
          this.newf = xreplace(this.newf, [[old, nw]]);
          this.backsubs.push([nw, old]);
          logNew = this.logPart([log(p.base)]);
          exps = updateSets(exps, this.expAtoms(), this.expFilter);
          continue;
        }
        const [, u, cst] = A;
        newterm = exp(mul(p.exp, add(log(cst), u)));
        this.newf = xreplace(this.newf, [[i, newterm]]);
      } else if (!numpows.some((s) => s.key === i.key)) {
        continue;
      } else {
        newterm = nw;
      }
      this.backsubs.push([nw, old]);
      this.newf = xreplace(this.newf, [[old, newterm]]);
      exps.push(newterm);
    }
    return [exps, pows, numpows, sympows, logNew];
  }

  private rewriteLogs(logs0: Expr[], symlogs0: Expr[]): [Expr[], Expr[]] {
    const atoms = subexprs(this.newf, isLog);
    const logs = updateSets(logs0, atoms, (i) => this.ratT(at(i.args, 0)) && this.hasT(at(i.args, 0)));
    const symlogs = updateSets(symlogs0, atoms, (i) => {
      const a = at(i.args, 0);
      return this.hasT(i) && a instanceof Pow && !isE(a.base) && this.ratT(a.base) && !(a.exp instanceof Rational && a.exp.isInteger);
    });
    for (const i of ordered(symlogs)) {
      const a = castTo(at(i.args, 0), Pow);
      const lbase = log(a.base);
      logs.push(lbase);
      const nw = mul(a.exp, lbase);
      this.newf = xreplace(this.newf, [[i, nw]]);
      this.backsubs.push([nw, i]);
    }
    const uniq = new Map(logs.map((l) => [l.key, l]));
    return [[...uniq.values()].sort((a, b) => compareKeys(sortKey(a), sortKey(b))), symlogs];
  }

  /** The derivative of arg = arga/argd as an expression. */
  private dArg(arg: Expr): [KPoly, KPoly] {
    const [arga, argd] = kFracIn(arg, this.t);
    const darga = argd.mul(kDerivation(arga, this)).sub(arga.mul(kDerivation(argd, this)));
    return kCancel(darga, argd.mul(argd));
  }

  private newMonomial(kind: 'exp' | 'log', arg: Expr, D: (t: Sym) => KPoly): Sym {
    const t = this.ts.next().value;
    this.t = t;
    this.T.push(t);
    this.extargs.push(arg);
    this.exts.push(kind);
    this.kD.push(D(t));
    const i = this.dummy ? new Dummy('i') : new Sym('i');
    const ai = xreplace(arg, [[this.x, i]]);
    this.Tfuncs.push(Lambda(i, kind === 'exp' ? exp(ai) : log(ai)));
    return t;
  }

  /** Exponential monomials (SymPy _exp_part); undefined asks for a restart. */
  private expPart(exps: readonly Expr[]): boolean | undefined {
    let newExtension = false;
    const ip = integerPowers(exps.map((i) => castTo(i, Pow).exp));
    for (const [arg, others] of ip) {
      others.sort((a, b) => a[1].toNumber() - b[1].toNumber());
      const [arga, argd] = kFracIn(arg, this.t);
      const A = isLogDerivKTRadical(arga, argd, this);
      if (A !== undefined) {
        // (SymPy also handles n = -1, but n is a positive common denominator)
        const [ans, , n, cst] = A;
        if (n.key === S.One.key) {
          const prod = mul(...ans.map(([b, e]) => pow(b, e)));
          this.newf = xreplace(this.newf, [[exp(arg), mul(exp(cst), prod)]]);
          this.newf = xreplace(
            this.newf,
            others.map(([e, p]): [Expr, Expr] => [exp(mul(p, e)), mul(exp(mul(cst, p)), prod)]),
          );
          continue;
        }
        if (!(cst instanceof Rational && cst.isZero) || ans.length > 1) {
          const rad = mul(...ans.map(([term, power]) => pow(term, mul(power, pow(n, -1)))));
          this.newf = xreplace(
            this.newf,
            others.map(([e, p]): [Expr, Expr] => [exp(mul(p, e)), mul(exp(mul(cst, p)), rad)]),
          );
          this.newf = xreplace(this.newf, this.backSubstitution());
          return undefined;
        }
        throw new NotImplementedError('Cannot integrate over algebraic extensions.');
      }
      const [da, dd] = this.dArg(arg);
      const darg = mul(da.asExpr(), pow(dd.asExpr(), -1));
      const t = this.newMonomial('exp', arg, (tt) => KPoly.of(mul(darg, tt), tt));
      this.newf = xreplace(
        this.newf,
        others.map(([e, p]): [Expr, Expr] => [exp(e), pow(t, p)]),
      );
      newExtension = true;
    }
    return newExtension;
  }

  /** Logarithmic monomials (SymPy _log_part). */
  private logPart(logs: readonly Expr[]): boolean {
    let newExtension = false;
    for (const arg of ordered(logs.map((i) => at(i.args, 0)))) {
      const [arga, argd] = kFracIn(arg, this.t);
      const A = isDerivK(arga, argd, this);
      if (A !== undefined) {
        const [, u, cst] = A;
        this.newf = xreplace(this.newf, [[log(arg), add(log(cst), u)]]);
        continue;
      }
      const [da, dd] = this.dArg(arg);
      const darg = mul(da.asExpr(), pow(dd.asExpr(), -1));
      const t = this.newMonomial('log', arg, (tt) => KPoly.of(cancel(mul(darg, pow(arg, -1))), tt));
      this.newf = xreplace(this.newf, [[log(arg), t]]);
      newExtension = true;
    }
    return newExtension;
  }

  /**
   * Formats this value as a string.
   *
   * @returns The formatted text.
   */
  override toString(): string {
    return `DifferentialExtension({fa=${this.printPoly(this.kfa)}, fd=${this.printPoly(this.kfd)}, D=[${this.kD.map(p => this.printPoly(p)).join(', ')}]})`;
  }

  private printPoly(p: KPoly): string {
    return String(Poly.from(p.asExpr(), [p.gen]));
  }

  /**
   * Formats the ordered attributes of the differential tower.
   *
   * @returns The constructor representation of the extension.
   * @see SymPy `sympy.integrals.risch.DifferentialExtension.__repr__`
   */
  repr(): string {
    const list = (items: readonly unknown[]) => `[${items.map(String).join(', ')}]`;
    const quote = (s: string) => `'${s}'`;
    const fields = {
      f: this.f, x: this.x, T: list(this.T), D: list(this.kD.map(p => this.printPoly(p))),
      fa: this.printPoly(this.kfa), fd: this.printPoly(this.kfd), Tfuncs: list(this.Tfuncs),
      backsubs: list(this.backsubs.map(([from, to]) => `(${String(from)}, ${String(to)})`)),
      exts: list(this.exts.map(k => k === 'none' ? 'None' : quote(k))),
      extargs: list(this.extargs.map((arg, i) => this.exts[i] === 'none' ? 'None' : arg)),
      cases: list(this.cases.map(quote)), case: quote(this.case), t: this.t, d: this.printPoly(this.kd),
      newf: this.newf, level: this.level, dummy: this.dummy ? 'True' : 'False',
    };
    return `DifferentialExtension(dict(${list(Object.entries(fields).map(([k, v]) => `('${k}', ${String(v)})`))}))`;
  }
}

/** [q, remainder, b]: p = Dq + remainder with remainder in k when b (SymPy integrate_primitive_polynomial). */
export function integratePrimitivePolynomial(p0: KPoly, DE: DiffExtension): [KPoly, KPoly, boolean] {
  const t = DE.t;
  let q = KPoly.zero(t);
  let p = p0;
  for (;;) {
    if (!p.has(t)) return [q, p, true];
    const [Dta, Dtb] = kFracIn(DE.kd.asExpr(), at(DE.T, DE.T.length + DE.level - 1));
    // (SymPy catches NonElementaryIntegralException, which limited_integrate does not raise)
    const rv = decrementLevel(DE, () => {
      const [aa, ad] = kFracIn(p.LC(), DE.t);
      return limitedIntegrate(aa, ad, [[Dta, Dtb]], DE);
    });
    if (rv === undefined) return [q, p, false];
    const [[ba, bd], c] = rv;
    const m = p.degree;
    const q0 = KPoly.monomial(mul(at(c, 0), Rational.of(1, m + 1)), m + 1, t).add(KPoly.monomial(mul(ba.asExpr(), pow(bd.asExpr(), -1)), m, t));
    p = p.sub(kDerivation(q0, DE));
    q = q.add(q0);
  }
}

const fracExpr = ([a, d]: readonly [KPoly, KPoly]): Expr => mul(a.asExpr(), pow(d.asExpr(), -1));

/** The derivative of the fraction g as an expression. */
function dFrac([ga, gd]: readonly [KPoly, KPoly], DE: DiffExtension): Expr {
  return mul(gd.mul(kDerivation(ga, DE)).sub(ga.mul(kDerivation(gd, DE))).asExpr(), pow(gd.mul(gd).asExpr(), -1));
}

const subsAll = (e: Expr, s: readonly [Expr, Expr][]): Expr => s.reduce((acc, pr) => xreplace(acc, [pr]), e);

/** The integral of a/d in a primitive monomial (SymPy integrate_primitive): [elementary part, remaining integrand, b]. */
export function kIntegratePrimitive(a: KPoly, d: KPoly, DE: DiffExtension, z: Sym = new Dummy('z')): [Expr, Expr, boolean] {
  const s = DE.backSubstitution();
  const [g1, h, r] = kHermiteReduce(a, d, DE);
  const [g2, b] = kResidueReduce(h[0], h[1], DE, z);
  if (!b) {
    const i = cancel(add(fracExpr([a, d]), mul(-1, dFrac(g1, DE)), mul(-1, residueReduceDerivation(g2, DE, z))));
    return [add(subsAll(fracExpr(g1), s), kResidueReduceToBasic(g2, DE, z)), new NonElementaryIntegral([subsAll(cancel(i), s), DE.x]), b];
  }
  const pe = cancel(add(fracExpr(h), mul(-1, residueReduceDerivation(g2, DE, z)), fracExpr(r)));
  const [q, i, b2] = integratePrimitivePolynomial(KPoly.of(pe, DE.t), DE);
  const ret = add(subsAll(add(fracExpr(g1), q.asExpr()), s), kResidueReduceToBasic(g2, DE, z));
  if (!b2) return [ret, new NonElementaryIntegral([subsAll(cancel(i.asExpr()), s), DE.x]), b2];
  return [ret, cancel(i.asExpr()), b2];
}

/** The derivative of qa/qd for expressions in t and 1/t. */
function dExprFrac(qa: Expr, qd: Expr, DE: DiffExtension): Expr {
  const D = (e: Expr): Expr => add(...DE.T.map((v, k) => mul(at(DE.kD, k).asExpr(), exprDiff(e, v))));
  return mul(add(mul(qd, D(qa)), mul(-1, qa, D(qd))), pow(qd, -2));
}

/** The integral of a Laurent polynomial in a hyperexponential monomial (SymPy integrate_hyperexponential_polynomial). */
export function kIntegrateHyperexponentialPolynomial(pt: KPoly, pz: KPoly, DE: DiffExtension): [Expr, Expr, boolean] {
  const t1 = DE.t;
  const dtt = DE.kd.exquo(KPoly.monomial(1, 1, t1));
  let qa: Expr = S.Zero;
  let qd: Expr = S.One;
  let b = true;
  if (pt.isZero && pz.isZero) return [qa, qd, b];
  const lo = pz.isZero ? 0 : pz.degree;
  const hi = pt.isZero ? 0 : pt.degree;
  decrementLevel(DE, () => {
    for (let i = -lo; i <= hi; i++) {
      if (i === 0) continue;
      const a = i < 0 ? pz.nth(-i) : pt.nth(i);
      const [aa, ad] = kFracIn(a, DE.t, { cancel: true });
      const [iDta, iDtd] = kFracIn(dtt.mulGround(i).asExpr(), DE.t);
      const v = rischDEOrNone(iDta, iDtd, aa, ad, DE);
      if (v === undefined) {
        b = false;
        continue;
      }
      const [va, vd] = kFracIn(v, t1, { cancel: true });
      qa = add(mul(qa, vd.asExpr()), mul(va.asExpr(), pow(t1, i), qd));
      qd = mul(qd, vd.asExpr());
    }
  });
  return [qa, qd, b];
}

/** The integral of a/d in a hyperexponential monomial (SymPy integrate_hyperexponential). */
export function kIntegrateHyperexponential(a: KPoly, d: KPoly, DE: DiffExtension, z: Sym = new Dummy('z'), conds: 'piecewise' | 'none' = 'piecewise'): [Expr, Expr, boolean] {
  const s = DE.backSubstitution();
  const [g1, h, r] = kHermiteReduce(a, d, DE);
  const [g2, b] = kResidueReduce(h[0], h[1], DE, z);
  if (!b) {
    const i = cancel(add(fracExpr([a, d]), mul(-1, dFrac(g1, DE)), mul(-1, residueReduceDerivation(g2, DE, z))));
    return [add(subsAll(fracExpr(g1), s), kResidueReduceToBasic(g2, DE, z)), new NonElementaryIntegral([cancel(subsAll(i, s)), DE.x]), b];
  }
  const p = cancel(add(fracExpr(h), mul(-1, residueReduceDerivation(g2, DE, z)), fracExpr(r)));
  const [pt, pz] = kAsPoly1t(p, DE.t, z);
  const [qa, qd, b2] = kIntegrateHyperexponentialPolynomial(pt, pz, DE);
  const i0 = pt.nth(0);
  let ret = add(subsAll(fracExpr(g1), s), kResidueReduceToBasic(g2, DE, z));
  const qas = subsAll(qa, s);
  const qds = subsAll(qd, s);
  if (conds === 'piecewise' && !qds.has(DE.x)) {
    const other = (): Expr => defined(rischHooks.integrate, 'rischHooks.integrate (integrals/integrate)')(subsAll(xreplace(add(p, mul(-1, i0)), [[DE.t, S.One]]), s), DE.x);
    const cond = Ne(qds, 0);
    ret = add(ret, cond === S.true ? mul(qas, pow(qds, -1)) : piecewise([mul(qas, pow(qds, -1)), cond], [other(), true]));
  } else {
    ret = add(ret, mul(qas, pow(qds, -1)));
  }
  if (!b2) {
    const i = add(p, mul(-1, dExprFrac(qa, qd, DE)));
    return [ret, new NonElementaryIntegral([subsAll(cancel(i), s), DE.x]), b2];
  }
  return [ret, i0, b2];
}

/** Module-level dummies z0, z1, ... of the Laurent series (SymPy `_symbols('z', n)`). */
const laurentDummies: Sym[] = [];

/** The principal parts of the Laurent series of a/d at the zeros of F (SymPy laurent_series for a nonconstant F). */
function kLaurentSeries(a: KPoly, d: KPoly, F: KPoly, n: number, DE: DiffExtension): [KPoly, KPoly, KPoly[]] {
  const t = DE.t;
  while (laurentDummies.length < n) laurentDummies.push(new Dummy(`z${laurentDummies.length}`));
  const z = new Sym('z');
  const Z = [z, ...laurentDummies.slice(0, n)];
  let deltaA = KPoly.zero(t);
  let deltaD = KPoly.one(t);
  const E = d.quo(F.pow(n));
  let ha = a;
  let hd = E.mulGround(pow(z, n));
  const [B] = kGcdexDiophantine(E, F, KPoly.one(t));
  const [C] = kGcdexDiophantine(kDerivation(F, DE), F, KPoly.one(t));
  let Fj = F;
  const V: Expr[] = [];
  const D: KPoly[] = [];
  for (let j = 0; j < n; j++) {
    Fj = kDerivation(Fj, DE);
    V.push(mul(Fj.asExpr(), Rational.of(1, j + 1)));
    D.push(KPoly.of(at(Z, j + 1), at(Z, j)));
  }
  // z is a differential indeterminate: Dz = z0, Dz0 = z1, ...
  const DEz = new DiffExtension({ D });
  const basic = (p: KPoly, de: DiffExtension): KPoly => KPoly.of(kDerivationBasic(p, de), t);
  const H: KPoly[] = [];
  for (let j = 0; j < n; j++) {
    const [Pa, Pd] = kCancel(E.pow(j + 1).mul(ha).mulGround(pow(z, n + j)), hd);
    let Q = Pa.quo(Pd).asExpr();
    for (let i = 0; i <= j; i++) Q = xreplace(Q, [[at(Z, i), at(V, i)]]);
    const Dha = hd.mul(basic(ha, DE)).add(ha.mul(basic(hd, DE))).add(hd.mul(basic(ha, DEz))).add(ha.mul(basic(hd, DEz)));
    hd = hd.mul(hd).mulGround(j + 1);
    ha = Dha;
    const Qt = KPoly.of(Q, t);
    const [Fa, Fd] = kFracIn(F.div(F.gcd(Qt))[0].asExpr(), t);
    if (Fa.degree > Fd.degree) {
      const QBC = Qt.mul(B.pow(j + 1)).mul(C.pow(n + j));
      H.push(QBC);
      const Hr = QBC.mul(Fd).rem(Fa);
      for (const alpha of Poly.from(Fa.asExpr(), [t]).realRoots()) {
        const factor = KPoly.of(pow(add(t, mul(-1, alpha)), n - j), t);
        deltaA = deltaA.mul(factor).add(Hr.eval(alpha));
        deltaD = deltaD.mul(factor);
      }
    }
  }
  return [deltaA, deltaD, H];
}

/** A polynomial in the top monomial of the extension. */
const inT = (p: Poly, DE: DiffExtension): KPoly => KPoly.of(p.asExpr(), DE.t);

/** Options of {@link derivation}. */
export interface DerivationOptions {
  /** Differentiate only the coefficients (the coefficient derivation kappa_D, which treats the top monomial as a constant). */
  coefficientD?: boolean;
  /** Return the derivative as a cancelled expression instead of a polynomial. */
  basic?: boolean;
}

/**
 * Computes the derivative Dp of a polynomial in the top monomial of a differential extension.
 *
 * @param p - The polynomial or expression to differentiate.
 * @param DE - The differential extension.
 * @param opts - `basic: true` returns an expression.
 * @returns The derivative as an expression.
 * @see SymPy `sympy.integrals.risch.derivation`
 * @example
 * ```ts
 * import { DifferentialExtension, Poly, derivation, ex, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])] });
 * derivation(ex`(t + 1)/(t - 1)`, DE, { basic: true }); // => -2*t/(t**2 - 2*t + 1)
 * ```
 */
export function derivation(p: Poly | ExprLike, DE: DifferentialExtension, opts: DerivationOptions & { basic: true }): Expr;
/**
 * Computes the derivative Dp of a polynomial in the top monomial of a differential extension.
 *
 * @param p - The polynomial or expression to differentiate.
 * @param DE - The differential extension.
 * @param opts - `coefficientD` differentiates only the coefficients.
 * @returns The derivative as a polynomial in the top monomial.
 * @see SymPy `sympy.integrals.risch.derivation`
 */
export function derivation(p: Poly | ExprLike, DE: DifferentialExtension, opts?: DerivationOptions & { basic?: false }): Poly;
/**
 * Computes the derivative Dp of a polynomial in the top monomial of a differential extension.
 *
 * @param p - The polynomial or expression to differentiate.
 * @param DE - The differential extension.
 * @param opts - `coefficientD` differentiates only the coefficients and `basic` returns an expression.
 * @returns The derivative, as a polynomial in the top monomial or as an expression.
 * @see SymPy `sympy.integrals.risch.derivation`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, derivation, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])] });
 * derivation(Poly.from(ex`x*t`, [t]), DE); // => Poly((x + 1)*t, t, domain='ZZ[x]')
 * ```
 */
export function derivation(p: Poly | ExprLike, DE: DifferentialExtension, opts: DerivationOptions = {}): Poly | Expr {
  const e = p instanceof Poly ? p.asExpr() : sympify(p);
  if (opts.basic === true) return kDerivationBasic(e, DE, opts.coefficientD);
  return fromK(kDerivation(e, DE, opts.coefficientD));
}

/**
 * Splits a polynomial into its normal and special parts (the splitting factorization).
 *
 * @param p - The polynomial in the top monomial.
 * @param DE - The differential extension.
 * @param opts - `coefficientD` uses the coefficient derivation.
 * @returns The normal part and the special part, whose product is `p`.
 * @remarks The coefficient domains of the polynomials are inferred from their coefficients; SymPy's follow its
 * domain arithmetic (SymPy prints `domain='ZZ(x)'` for both parts in the example).
 * @see SymPy `sympy.integrals.risch.splitfactor`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, splitfactor, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])] });
 * splitfactor(Poly.from(ex`t**2 + x*t`, [t]), DE); // => [Poly(t + x, t, domain='ZZ[x]'), Poly(t, t, domain='ZZ')]
 * ```
 */
export function splitfactor(p: Poly, DE: DifferentialExtension, opts: { coefficientD?: boolean } = {}): [Poly, Poly] {
  const [n, s] = kSplitfactor(inT(p, DE), DE, opts.coefficientD);
  return [fromK(n), fromK(s)];
}

/**
 * Splits the square-free factors of a polynomial into their normal and special parts.
 *
 * @param p - The polynomial in the top monomial.
 * @param DE - The differential extension.
 * @param opts - `coefficientD` uses the coefficient derivation and `z` computes the special parts as polynomials in `z`.
 * @returns The normal and the special square-free factors, each with its multiplicity.
 * @see SymPy `sympy.integrals.risch.splitfactor_sqf`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, splitfactorSqf, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])] });
 * splitfactorSqf(Poly.from(ex`t**2 + x*t`, [t]), DE); // => [[[Poly(t + x, t, domain='ZZ[x]'), 1]], [[Poly(t, t, domain='ZZ'), 1]]]
 * ```
 */
export function splitfactorSqf(p: Poly, DE: DifferentialExtension, opts: { coefficientD?: boolean; z?: Sym } = {}): [[Poly, number][], [Poly, number][]] {
  const [N, Sp] = kSplitfactorSqf(inT(p, DE), DE, opts.coefficientD, opts.z);
  const factors = (fs: [KPoly, number][]): [Poly, number][] => fs.map(([f, i]) => [fromK(f), i]);
  return [factors(N), factors(Sp)];
}

/**
 * Decomposes a/d into a polynomial part and two fractions, one with a special denominator and one with a normal denominator.
 *
 * @param a - The numerator.
 * @param d - The denominator.
 * @param DE - The differential extension.
 * @returns The polynomial part, the special fraction and the normal fraction (each as numerator and denominator).
 * @see SymPy `sympy.integrals.risch.canonical_representation`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, canonicalRepresentation, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])] });
 * canonicalRepresentation(Poly.from(ex`t**2 + 1`, [t]), Poly.from(ex`t**2 + t`, [t]), DE)[0]; // => Poly(1, t, domain='ZZ')
 * ```
 */
export function canonicalRepresentation(a: Poly, d: Poly, DE: DifferentialExtension): [Poly, [Poly, Poly], [Poly, Poly]] {
  const [q, s, n] = kCanonicalRepresentation(inT(a, DE), inT(d, DE), DE);
  const monicScale = Poly.from(pow(d.LC(), -1), [DE.t]).getDomain();
  const denominatorDomain = d.getDomain().unify(monicScale);
  const quotientDomain = a.getDomain().unify(denominatorDomain);
  // A nonconstant special factor comes from exact division over the coefficient field.
  const splitDomain = s[1].degree > 0 ? denominatorDomain.getField() : denominatorDomain;
  const numeratorDomain = QQ.unify(quotientDomain).unify(splitDomain);
  const quotient = fromK(q);
  const asFraction = ([num, den]: [KPoly, KPoly]): [Poly, Poly] => {
    const np = fromK(num), dp = fromK(den);
    return [np.setDomain(numeratorDomain.unify(np.getDomain())), dp.setDomain(splitDomain.unify(dp.getDomain()))];
  };
  return [quotient.setDomain(quotientDomain.unify(quotient.getDomain())), asFraction(s), asFraction(n)];
}

/**
 * Hermite reduction: writes a/d = Dg + h + r with h simple and r reduced.
 *
 * @param a - The numerator.
 * @param d - The denominator.
 * @param DE - The differential extension.
 * @returns The fractions g, h and r, each as numerator and denominator.
 * @remarks The rational function coefficient field of the derivation or shared by the inputs is retained.
 * @see SymPy `sympy.integrals.risch.hermite_reduce`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, hermiteReduce, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(ex`1/x`, [t])] });
 * hermiteReduce(Poly.from(ex`x - t`, [t]), Poly.from(ex`t**2`, [t]), DE)[0]; // => [Poly(-x**2, t, domain='ZZ(x)'), Poly(t, t, domain='ZZ(x)')]
 * ```
 */
export function hermiteReduce(a: Poly, d: Poly, DE: DifferentialExtension): [[Poly, Poly], [Poly, Poly], [Poly, Poly]] {
  const [g, h, r] = kHermiteReduce(inT(a, DE), inT(d, DE), DE);
  const inputDomain = a.domain === d.domain ? a.getDomain() : undefined;
  const derivationDomain = fromK(DE.kd).getDomain();
  const domain = inputDomain instanceof FractionField ? inputDomain : derivationDomain instanceof FractionField
    ? derivationDomain : QQ.unify(a.getDomain()).unify(d.getDomain()).unify(derivationDomain);
  const toPoly = (p: KPoly): Poly => {
    const result = fromK(p);
    return result.setDomain(domain.unify(result.getDomain()));
  };
  return [[toPoly(g[0]), toPoly(g[1])], [toPoly(h[0]), toPoly(h[1])], [toPoly(r[0]), toPoly(r[1])]];
}

/**
 * Polynomial reduction for a nonlinear monomial: writes p = Dq + r with deg(r) < deg(Dt).
 *
 * @param p - The polynomial in the top monomial.
 * @param DE - The differential extension.
 * @returns The polynomials q and r.
 * @see SymPy `sympy.integrals.risch.polynomial_reduce`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, polynomialReduce, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(ex`t**2 + 1`, [t])] });
 * polynomialReduce(Poly.from(ex`1 + x*t + t**2`, [t]), DE); // => [Poly(t, t, domain='ZZ'), Poly(x*t, t, domain='ZZ[x]')]
 * ```
 */
export function polynomialReduce(p: Poly, DE: DifferentialExtension): [Poly, Poly] {
  const [q, r] = kPolynomialReduce(inT(p, DE), DE);
  return [fromK(q), fromK(r)];
}

/**
 * The contribution of the factor F of multiplicity n of d to the full partial fraction decomposition of a/d:
 * the principal parts of the Laurent series of a/d at the zeros of F.
 *
 * @param a - The numerator.
 * @param d - The monic denominator, coprime with `a`.
 * @param F - The factor of multiplicity `n` in the square-free factorization of `d`.
 * @param n - The multiplicity of `F`.
 * @param DE - The differential extension.
 * @returns The numerator and the denominator of the principal parts and the polynomials of the expansion, or 0 when F is constant.
 * @see SymPy `sympy.integrals.risch.laurent_series`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, laurentSeries, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(1, [t])] });
 * laurentSeries(Poly.from(36, [t]), Poly.from(ex`(t - 2)*(t**2 - 1)**2`, [t]), Poly.from(ex`t**2 - 1`, [t]), 2, DE); // => [Poly(-3*t**3 + 3*t**2 - 6*t - 8, t, domain='ZZ'), Poly(t**5 + t**4 - 2*t**3 - 2*t**2 + t + 1, t, domain='ZZ'), [Poly(-3*t**3 - 6*t**2, t, domain='QQ'), Poly(2*t**6 + 6*t**5 - 8*t**3, t, domain='QQ')]]
 * ```
 */
export function laurentSeries(a: Poly, d: Poly, F: Poly, n: number, DE: DifferentialExtension): [Poly, Poly, Poly[]] | Expr {
  const f = inT(F, DE);
  if (f.degree === 0) return S.Zero;
  const [deltaA, deltaD, H] = kLaurentSeries(inT(a, DE), inT(d, DE), f, n, DE);
  return [fromK(deltaA), fromK(deltaD), H.map((h) => Poly.from(h.asExpr(), [h.gen], { field: true }))];
}

/**
 * Decides whether a/d is the derivative of a rational function, using the Laurent series at the zeros of
 * the special factors of the denominator.
 *
 * @param a - The numerator.
 * @param d - The denominator.
 * @param DE - The differential extension.
 * @param z - The variable of the special parts.
 * @returns Whether a/d is the derivative of a rational function.
 * @throws ExactQuotientFailed when the cofactor of a special factor in the denominator is not coprime with it (as in SymPy).
 * @see SymPy `sympy.integrals.risch.recognize_derivative`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, recognizeDerivative, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(ex`1/x`, [t])] });
 * recognizeDerivative(Poly.from(ex`x*t`, [t]), Poly.from(1, [t]), DE); // => True
 * ```
 */
export function recognizeDerivative(a: Poly, d: Poly, DE: DifferentialExtension, z?: Sym): boolean {
  const [ac, dc] = kCancel(inT(a, DE), inT(d, DE));
  const r = ac.div(dc)[1];
  const [, Sp] = kSplitfactorSqf(dc, DE, true, z);
  // a/d is a derivative when the denominator divides the last polynomial of the expansion at each special factor
  return Sp.every(([s], j) => at(kLaurentSeries(r, dc, s, j + 1, DE)[2], -1).rem(dc).isZero);
}

/**
 * Decides whether a/d is the logarithmic derivative Dv/v of an element v of the field: whether all
 * roots of the Rothstein-Trager resultant of its special part are integers.
 *
 * @param a - The numerator.
 * @param d - The denominator.
 * @param DE - The differential extension.
 * @param z - The variable of the resultant.
 * @returns Whether a/d is a logarithmic derivative.
 * @see SymPy `sympy.integrals.risch.recognize_log_derivative`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, recognizeLogDerivative, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x])] });
 * recognizeLogDerivative(Poly.from(1, [x]), Poly.from(ex`x**2 + x`, [x]), DE); // => True
 * ```
 */
export function recognizeLogDerivative(a: Poly, d: Poly, DE: DifferentialExtension, z: Sym = new Dummy('z')): boolean {
  const [ac, dc] = kCancel(inT(a, DE), inT(d, DE));
  const q = ac.div(dc)[1].sub(KPoly.of(z, DE.t).mul(kDerivation(dc, DE)));
  const [r] = dc.resultantPRS(q);
  const [, Sp] = kSplitfactorSqf(KPoly.of(r, z), DE, true, z);
  return Sp.every(([s]) => Poly.from(s.asExpr(), [z]).realRoots().every((root) => root instanceof Rational && root.isInteger));
}

/**
 * The Lazard-Rioboo-Rothstein-Trager resultant reduction of a/d: the logarithmic part of its integral as
 * pairs (s(z), S(z, t)) standing for the sum of alpha*log(S(alpha, t)) over the roots alpha of s.
 *
 * @param a - The numerator.
 * @param d - The denominator.
 * @param DE - The differential extension.
 * @param z - The variable of the resultant.
 * @param opts - `invert: false` keeps the leading coefficients of S unnormalized.
 * @returns The pairs and false when a/d - Dg is not in the polynomial ring for any elementary g.
 * @remarks Residue polynomials are monic over their inferred coefficient fields.
 * @see SymPy `sympy.integrals.risch.residue_reduce`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, residueReduce, symbols } from '@symjs/symjs';
 *
 * const [x, t, z] = symbols('x t z');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])] });
 * residueReduce(Poly.from(t, [t]), Poly.from(ex`t + 1`, [t]), DE, z); // => [[[Poly(z - 1, z, domain='QQ'), Poly(t + 1, t, domain='ZZ')]], True]
 * ```
 */
export function residueReduce(a: Poly, d: Poly, DE: DifferentialExtension, z: Sym = new Dummy('z'), opts: { invert?: boolean } = {}): [[Poly, Poly][], boolean] {
  const [H, b] = kResidueReduce(inT(a, DE), inT(d, DE), DE, z, opts.invert, true);
  const inputDomain = a.getDomain().unify(d.getDomain());
  return [H.map(([s, h]): [Poly, Poly] => {
    const residue = fromK(s).monic();
    const factor = fromK(h);
    if (h.degree === d.degree() && inputDomain instanceof FractionField) {
      return [residue, factor.setDomain(inputDomain)];
    }
    if (opts.invert === false && h.has(z)) {
      const coefficients = factor.getDomain();
      const otherGenerators = coefficients.symbols.filter(g => !g.equals(z));
      return [residue, factor.setDomain(coefficients.dom.fracField(z, ...otherGenerators))];
    }
    return [residue, factor];
  }), b];
}

/**
 * Converts the pairs of {@link residueReduce} to the logarithmic part of the integral as an expression in x.
 *
 * @param H - The pairs (s(z), S(z, t)).
 * @param DE - The differential extension.
 * @param z - The variable of the pairs.
 * @returns The sum of the logarithms, with RootSum for the roots of nonlinear s.
 * @see SymPy `sympy.integrals.risch.residue_reduce_to_basic`
 * @example
 * ```ts
 * import { Lambda, ex, DifferentialExtension, Poly, log, residueReduceToBasic, symbols } from '@symjs/symjs';
 *
 * const [x, t, z, i] = symbols('x t z i');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(ex`1/x`, [t])], Tfuncs: [Lambda(i, log(i))] });
 * residueReduceToBasic([[Poly.from(ex`z - 1`, [z]), Poly.from(ex`t + 1`, [t])]], DE, z); // => log(log(x) + 1)
 * ```
 */
export function residueReduceToBasic(H: readonly (readonly [Poly, Poly])[], DE: DifferentialExtension, z: Sym): Expr {
  return kResidueReduceToBasic(H.map(([s, h]): [KPoly, KPoly] => [KPoly.of(s.asExpr(), z), inT(h, DE)]), DE, z);
}

/**
 * Integrates a/d in a primitive (logarithmic) monomial.
 *
 * @param a - The numerator.
 * @param d - The denominator.
 * @param DE - The differential extension.
 * @param z - The variable of the logarithmic part.
 * @returns The elementary part g, the remaining integrand i and b: when b is true, a/d - Dg = i is in the field below;
 * otherwise i is a `NonElementaryIntegral` and a/d has no elementary integral.
 * @see SymPy `sympy.integrals.risch.integrate_primitive`
 * @example
 * ```ts
 * import { Lambda, ex, DifferentialExtension, Poly, integratePrimitive, log, symbols } from '@symjs/symjs';
 *
 * const [x, t, i] = symbols('x t i');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(ex`1/x`, [t])], Tfuncs: [Lambda(i, log(i))] });
 * integratePrimitive(Poly.from(t, [t]), Poly.from(1, [t]), DE); // => [x*log(x), -1, True]
 * ```
 */
export function integratePrimitive(a: Poly, d: Poly, DE: DifferentialExtension, z?: Sym): [Expr, Expr, boolean] {
  return kIntegratePrimitive(inT(a, DE), inT(d, DE), DE, z);
}

/**
 * Integrates a Laurent polynomial in a hyperexponential monomial t, given as a polynomial in t and z = 1/t.
 *
 * @param p - The polynomial in the top monomial and `z`.
 * @param DE - The differential extension.
 * @param z - The generator standing for 1/t.
 * @returns The numerator and the denominator of q and b: when b is true, p - Dq is in the field below.
 * @see SymPy `sympy.integrals.risch.integrate_hyperexponential_polynomial`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, integrateHyperexponentialPolynomial, symbols } from '@symjs/symjs';
 *
 * const [x, t, z] = symbols('x t z');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])] });
 * integrateHyperexponentialPolynomial(Poly.from(ex`x*t`, [t, z]), DE, z); // => [Poly((x - 1)*t, t, domain='ZZ[x]'), Poly(1, t, domain='ZZ'), True]
 * ```
 */
export function integrateHyperexponentialPolynomial(p: Poly, DE: DifferentialExtension, z: Sym): [Poly, Poly, boolean] {
  const e = p.asExpr();
  const [qa, qd, b] = kIntegrateHyperexponentialPolynomial(KPoly.of(e, DE.t), KPoly.of(e, z), DE);
  return [Poly.from(qa, [DE.t]), Poly.from(qd, [DE.t]), b];
}

/**
 * Integrates a/d in a hyperexponential monomial.
 *
 * @param a - The numerator.
 * @param d - The denominator.
 * @param DE - The differential extension.
 * @param z - The variable of the logarithmic part.
 * @param opts - `conds: 'none'` returns the generic antiderivative without a Piecewise for parameter values.
 * @returns The elementary part g, the remaining integrand i and b: when b is true, a/d - Dg = i is in the field below;
 * otherwise i is a `NonElementaryIntegral` and a/d has no elementary integral.
 * @see SymPy `sympy.integrals.risch.integrate_hyperexponential`
 * @example
 * ```ts
 * import { Lambda, DifferentialExtension, Poly, exp, integrateHyperexponential, symbols } from '@symjs/symjs';
 *
 * const [x, t, i] = symbols('x t i');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(t, [t])], Tfuncs: [Lambda(i, exp(i))] });
 * integrateHyperexponential(Poly.from(t, [t]), Poly.from(1, [t]), DE); // => [exp(x), 0, True]
 * ```
 */
export function integrateHyperexponential(a: Poly, d: Poly, DE: DifferentialExtension, z?: Sym, opts: { conds?: 'piecewise' | 'none' } = {}): [Expr, Expr, boolean] {
  return kIntegrateHyperexponential(inT(a, DE), inT(d, DE), DE, z, opts.conds);
}

/**
 * Integrates a polynomial in a hypertangent monomial t (Dt = a*(t**2 + 1)).
 *
 * @param p - The polynomial in the top monomial.
 * @param DE - The differential extension.
 * @returns q and c such that p - Dq - c*D(t**2 + 1)/(t**2 + 1) is in the field below.
 * @see SymPy `sympy.integrals.risch.integrate_hypertangent_polynomial`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, integrateHypertangentPolynomial, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(ex`t**2 + 1`, [t])] });
 * integrateHypertangentPolynomial(Poly.from(ex`t**2 + x*t + 1`, [t]), DE); // => [Poly(t, t, domain='ZZ'), Poly(x/2, t, domain='QQ[x]')]
 * ```
 */
export function integrateHypertangentPolynomial(p: Poly, DE: DifferentialExtension): [Poly, Poly] {
  const [q, r] = kPolynomialReduce(inT(p, DE), DE);
  const a = DE.kd.exquo(KPoly.fromCoeffs([1, 0, 1], DE.t));
  return [fromK(q), fromK(KPoly.of(mul(r.nth(1), pow(mul(2, a.asExpr()), -1)), DE.t))];
}

/**
 * Integrates a/d in a nonlinear monomial without special polynomials.
 *
 * @param a - The numerator.
 * @param d - The denominator, coprime with `a`.
 * @param DE - The differential extension.
 * @param z - The variable of the logarithmic part.
 * @returns g and b: when b is true, a/d - Dg is in the field below; otherwise a/d - Dg has no elementary integral.
 * @see SymPy `sympy.integrals.risch.integrate_nonlinear_no_specials`
 * @example
 * ```ts
 * import { ex, DifferentialExtension, Poly, integrateNonlinearNoSpecials, symbols } from '@symjs/symjs';
 *
 * const [x, t] = symbols('x t');
 * const DE = new DifferentialExtension({ D: [Poly.from(1, [x]), Poly.from(ex`t**2 + 1`, [t])] });
 * integrateNonlinearNoSpecials(Poly.from(t, [t]), Poly.from(1, [t]), DE); // => [0, False]
 * ```
 */
export function integrateNonlinearNoSpecials(a: Poly, d: Poly, DE: DifferentialExtension, z: Sym = new Dummy('z')): [Expr, boolean] {
  const s = DE.backSubstitution();
  const [g1, h, r] = kHermiteReduce(inT(a, DE), inT(d, DE), DE);
  const [g2, b] = kResidueReduce(h[0], h[1], DE, z);
  if (!b) return [add(subsAll(fracExpr(g1), s), kResidueReduceToBasic(g2, DE, z)), b];
  const p = KPoly.of(cancel(add(fracExpr(h), mul(-1, residueReduceDerivation(g2, DE, z)), fracExpr(r))), DE.t);
  const [q1, q2] = kPolynomialReduce(p, DE);
  return [add(subsAll(cancel(add(fracExpr(g1), q1.asExpr())), s), kResidueReduceToBasic(g2, DE, z)), !q2.has(DE.t)];
}

/** Options of {@link rischIntegrate}. */
export interface RischIntegrateOptions extends DifferentialExtensionOptions {
  /** A differential extension to use instead of building one. */
  extension?: DifferentialExtension;
  /** Return [elementary part, nonelementary integral (or 0)] instead of their sum. */
  separateIntegral?: boolean;
  conds?: 'piecewise' | 'none';
}

/**
 * Finds an elementary antiderivative using the Risch algorithm. A remaining `NonElementaryIntegral` certifies that the corresponding part has no elementary antiderivative.
 *
 * @param f - The integrand.
 * @param x - The integration variable.
 * @param opts - `separateIntegral` separates the nonelementary part.
 * @returns The elementary primitive and any residual nonelementary integral, separated if requested.
 * @see SymPy `sympy.integrals.risch.risch_integrate`
 * @example
 * ```ts
 * import { ex, rischIntegrate, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * rischIntegrate(ex`exp(-x**2)`, x); // => Integral(exp(-x**2), x)
 * ```
 */
export function rischIntegrate(f: ExprLike, x: Sym, opts: RischIntegrateOptions & { separateIntegral: true }): [Expr, Expr];
/**
 * Finds an elementary antiderivative using the Risch algorithm. A remaining `NonElementaryIntegral` certifies that the corresponding part has no elementary antiderivative.
 *
 * @param f - The integrand.
 * @param x - The integration variable.
 * @param opts - The risch integrate settings.
 * @returns The elementary primitive and any residual nonelementary integral, separated if requested.
 * @see SymPy `sympy.integrals.risch.risch_integrate`
 */
export function rischIntegrate(f: ExprLike, x: Sym, opts?: RischIntegrateOptions): Expr;
/**
 * Finds an elementary antiderivative using the Risch algorithm. A remaining `NonElementaryIntegral` certifies that the corresponding part has no elementary antiderivative.
 *
 * @param fIn - The integrand.
 * @param x - The integration variable.
 * @param opts - The risch integrate settings.
 * @returns The elementary primitive and any residual nonelementary integral, separated if requested.
 * @throws NotImplementedError when the integrand requires another type of differential extension.
 * @see SymPy `sympy.integrals.risch.risch_integrate`
 */
export function rischIntegrate(fIn: ExprLike, x: Sym, opts: RischIntegrateOptions = {}): Expr | [Expr, Expr] {
  const f = sympify(fIn);
  const DE = opts.extension ?? new DifferentialExtension(f, x, { handleFirst: opts.handleFirst, dummy: true, rewriteComplex: opts.rewriteComplex });
  let [fa, fd] = [DE.kfa, DE.kfd];
  let result: Expr = S.Zero;
  for (;;) {
    const kase = DE.case;
    if (!fa.has(DE.t) && !fd.has(DE.t) && kase !== 'base') {
      DE.decrementLevel();
      [fa, fd] = kFracIn([fa, fd], DE.t);
      continue;
    }
    [fa, fd] = kCancel(fa.as(DE.t), fd.as(DE.t));
    let ans: Expr;
    let i: Expr;
    let b: boolean;
    if (kase === 'exp') [ans, i, b] = kIntegrateHyperexponential(fa, fd, DE, undefined, opts.conds);
    else if (kase === 'primitive') [ans, i, b] = kIntegratePrimitive(fa, fd, DE);
    else if (kase === 'base') {
      ans = defined(rischHooks.integrate, 'rischHooks.integrate (integrals/integrate)')(fracExpr([fa, fd]), DE.x);
      b = false;
      i = S.Zero;
    } else throw new NotImplementedError('Only exponential and logarithmic extensions are currently supported.');
    result = add(result, ans);
    if (b) {
      DE.decrementLevel();
      [fa, fd] = kFracIn(i, DE.t);
      continue;
    }
    result = subs(result, DE.backsubs);
    if (i instanceof Integral) i = new NonElementaryIntegral([subs(i.integrand, DE.backsubs), ...i.args.slice(1)]);
    if (opts.separateIntegral !== true) return add(result, i);
    return [result, i instanceof NonElementaryIntegral ? i : S.Zero];
  }
}

/**
 * Solves s*a + t*b = c, with degree(s) < degree(b), over the coefficient field.
 *
 * @param a - The coefficient of the first unknown polynomial.
 * @param b - The coefficient of the second unknown polynomial.
 * @param c - The polynomial on the right-hand side.
 * @returns Polynomial coefficients satisfying the Bézout equation.
 * @see SymPy `sympy.integrals.risch.gcdex_diophantine`
 */
export function gcdexDiophantine(a: Poly, b: Poly, c: Poly): [Poly, Poly] {
  const x = expectType(at(a.gens, 0), (g): g is Sym => g instanceof Sym);
  const result = kGcdexDiophantine(KPoly.of(a.asExpr(), x), KPoly.of(b.asExpr(), x), KPoly.of(c.asExpr(), x));
  return [Poly.from(result[0].asExpr(), [x], { field: true }), Poly.from(result[1].asExpr(), [x], { field: true })];
}

/**
 * Numerator and denominator as polynomials in t, optionally cancelling their common factor.
 *
 * @param f - The rational expression to split.
 * @param t - The polynomial generator.
 * @param opts - `cancel` cancels common factors.
 * @returns The numerator and denominator polynomials.
 * @see SymPy `sympy.integrals.risch.frac_in`
 */
export function fracIn(f: ExprLike | Poly | readonly [Poly, Poly], t: Sym, opts: { cancel?: boolean } = {}): [Poly, Poly] {
  const input = isPolyPair(f)
    ? div(f[0].asExpr(), f[1].asExpr())
    : f instanceof Poly ? f.asExpr() : sympify(f);
  const [a, b] = kFracIn(input, t, opts);
  return [Poly.from(a.asExpr(), [t]), Poly.from(b.asExpr(), [t])];
}

/**
 * Writes a Laurent polynomial in t as a polynomial in t and z = 1/t.
 *
 * @param p - The Laurent polynomial.
 * @param t - The original generator.
 * @param z - The generator representing the reciprocal of `t`.
 * @returns The bivariate polynomial in the generator and its reciprocal.
 * @see SymPy `sympy.integrals.risch.as_poly_1t`
 * @example
 * ```ts
 * import { asPoly1t, ex, symbols } from '@symjs/symjs';
 *
 * const [t, z] = symbols('t z');
 * asPoly1t(ex`t + 2/t + 3/t**2`, t, z).asExpr(); // => t + 3*z**2 + 2*z
 * ```
 */
export function asPoly1t(p: ExprLike, t: Sym, z: Sym): Poly {
  const [a, b] = kAsPoly1t(sympify(p), t, z);
  return Poly.from(add(a.asExpr(), b.asExpr()), [t, z]);
}

const isPolyPair = (f: ExprLike | Poly | readonly [Poly, Poly]): f is readonly [Poly, Poly] => Array.isArray(f);
