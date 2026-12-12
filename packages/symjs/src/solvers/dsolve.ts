// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Single ODE solvers (port of SymPy solvers/ode/single.py and
 * nonhomogeneous.py): the hints are tried in SymPy's order and the raw
 * general solution is post-processed by odesimp.
 */

import { NotImplementedError } from '../core/errors';
import { isNonZero, isPositive, isReal } from '../core/assumptions';
import type { ExprLike } from '../core/nodes';
import { Add, Derivative, Dummy, Expr, ExtensionExpr, Fn, Integral, Mul, Order, Pow, Rational, Rel, S, Special, Sym, UndefFn } from '../core/nodes';
import { Eq } from '../core/logic';
import { SubsNode } from '../core/subsnode';
import { Unsolved } from '../core/truth';
import { at, cast, defined, expectType, first, getOrThrow } from '../core/guard';
import { add, exp, mul, pow, sqrt, sympify } from '../core/ops';
import { freeSymbols, mapBottomUp, some, subs, xreplace } from '../core/traverse';
import { derivative } from '../core/undef';
import { diff } from '../calculus/diff';
import { evalf } from '../numeric/evalf';
import { abs, cos, fn, im, log, re, sin, tan } from '../functions/elementary/elementary';
import '../functions/special/bessel';
import { hyper } from '../functions/special/hyper';
import { integrate } from '../integrals/integrate';
import { Matrix } from '../matrices/matrix';
import { polyCoefficients, roots } from '../polys/poly';
import { factor, Poly } from '../polys/sympoly';
import { nroots } from '../polys/nroots';
import { CRootOf } from '../polys/rootof';
import { compareKeys, sortKey } from '../printing/sortkey';
import { expand, expandMul } from '../simplify/expand';
import { factorTerms } from '../simplify/exprtools';
import { powsimp } from '../simplify/powsimp';
import { collect } from '../simplify/radsimp';
import { cancel, fraction, together } from '../simplify/rational';
import { separatevars } from '../simplify/separatevars';
import { simplify } from '../simplify/simplify';
import { hyperexpand } from '../simplify/hyperexpand';
import { trigsimp } from '../simplify/trigsimp';
import { odeSolSimplicity, odesimp } from './odesimp';
import { linsolve, solve, solveUndeterminedCoeffs } from './solve';
import { homogeneousOrder } from './homogeneous';
import { odeLieGroup } from './liegroup';
import { nthAlgebraicSolutions } from './ode/single';

const isZeroE = (e: Expr) => e instanceof Rational && e.isZero;

const isZero = (e: Expr) => e instanceof Rational && e.isZero;
/** The terms of a sum (an expression that is not a sum is one term). */
const addTerms = (e: Expr): readonly Expr[] => (e instanceof Add ? e.args : [e]);
/** The factors of a product (an expression that is not a product is one factor). */
const mulFactors = (e: Expr): readonly Expr[] => (e instanceof Mul ? e.args : [e]);
const C = (i: number) => new Sym(`C${i}`);

/** Numerical values of the roots of each polynomial with indexed roots (one nroots per polynomial). */
const indexedRootValues = new Map<string, { re: number; im: number }[]>();
/** The value of an indexed root (CRootOf), computed once for all the roots of its polynomial. */
function indexedRootValue(root: CRootOf): { re: number; im: number } {
  const key = root.poly.key;
  let vs = indexedRootValues.get(key);
  if (!vs) {
    vs = nroots(Poly.from(root.poly, [root.gen]), 15).map((v) => evalf(v, 15).toComplex());
    indexedRootValues.set(key, vs);
  }
  return at(vs, root.index);
}

export interface OdeProblem {
  eq: Expr;
  fx: UndefFn;
  x: Sym;
  order: number;
  /** User-given infinitesimals for the lie_group hint (dsolve's xi and eta). */
  infs?: { xi: ExprLike; eta: ExprLike };
  holdIntegrals?: boolean;
  simplifyIntegrands?: boolean;
  series?: { point: Expr; value: Expr; terms: number };
}

/** d^k f/dx^k (f itself for k = 0). */
const D = (p: OdeProblem, k: number): Expr => (k === 0 ? p.fx : derivative(p.fx, [[p.x, k]], true));

function orderOf(e: Expr, fx: UndefFn): number {
  let n = 0;
  const go = (t: Expr) => {
    if (t instanceof Derivative && t.expr.key === fx.key) n = Math.max(n, t.variableCount.reduce((s, [, k]) => s + k, 0));
    t.args.forEach(go);
  };
  go(e);
  return n;
}

/** e = A + B*f' with A, B free of f' (B != 0), or undefined. */
function firstOrderParts(e: Expr, p: OdeProblem): [Expr, Expr] | undefined {
  const df = D(p, 1);
  const terms = addTerms(e);
  const A: Expr[] = [];
  const B: Expr[] = [];
  for (const t of terms) {
    if (!t.has(df)) {
      A.push(t);
      continue;
    }
    const fs = mulFactors(t);
    const i = fs.findIndex((g) => g.key === df.key);
    if (i < 0) return undefined;
    const c = mul(...fs.filter((_, j) => j !== i));
    if (c.has(df)) return undefined;
    B.push(c);
  }
  // the equations are of first order, so some term has f'
  return [add(...A), add(...B)];
}

/** Coefficients of f^(k) (k = 0..order) and the remaining term (key -1), or undefined if not linear. */
function linearCoefficients(e: Expr, p: OdeProblem): Map<number, Expr> | undefined {
  const ex = expand(e);
  const out = new Map<number, Expr[]>();
  for (let k = -1; k <= p.order; k++) out.set(k, []);
  const ds = Array.from({ length: p.order + 1 }, (_, k) => D(p, k));
  for (const t of addTerms(ex)) {
    const fs = mulFactors(t);
    const hits = fs.map((g, i) => [g, i] as const).filter(([g]) => ds.some((d) => g.has(d) || g.key === d.key));
    if (!hits.length) {
      getOrThrow(out, -1).push(t);
      continue;
    }
    if (hits.length !== 1) return undefined;
    const [g, i] = first(hits);
    const k = ds.findIndex((d) => d.key === g.key);
    if (k < 0) return undefined;
    getOrThrow(out, k).push(mul(...fs.filter((_, j) => j !== i)));
  }
  const r = new Map<number, Expr>();
  for (const [k, v] of out) r.set(k, add(...v));
  return r;
}

type Solver = (p: OdeProblem) => Expr[] | undefined;

const isSepDict = (v: unknown): v is Map<Sym | 'coeff', Expr> => v instanceof Map;

/** separatevars without dict: always an expression. */
const separateExpr = (e: Expr): Expr => cast(separatevars(e), Expr, 'separatevars result');

/** x of f(x). */
const independentVariable = (fx: UndefFn): Sym => cast(first(fx.args), Sym, 'independent variable');

// ---------------------------------------------------------------------------
// first order
// ---------------------------------------------------------------------------

function sepDict(e: Expr, x: Sym, y: Sym): Map<Sym | 'coeff', Expr> | undefined {
  const sv = separateExpr(e);
  const m = separatevars(sv, { dict: true, symbols: [x, y] });
  return m instanceof Map ? m : undefined;
}

/** classify_ode is running the solvers (the Lie group method is not tried). */
let matching = false;

/**
 * e with f(x) for y; an integral in y left unevaluated gets f(x) as its upper
 * limit (SymPy's Integral(g(_y), (_y, f(x)))).
 */
const atFunction = (e: Expr, y: Sym, fx: Expr): Expr => (some(e, (u) => u instanceof Integral && u.variable.key === y.key) ? subs(e, [[y, fx]]) : xreplace(e, [[y, fx]]));

/** Keep an antiderivative in an explicitly requested integral hint. */
const primitive = (p: OdeProblem, e: Expr, x: Sym): Expr => p.holdIntegrals ? new Integral([e, x]) : integrate(e, x);

const separable: Solver = (p) => {
  if (p.order !== 1) return undefined;
  const parts = firstOrderParts(expand(p.eq), p);
  if (!parts) return undefined;
  const [d, e] = parts;
  const y = new Dummy('y');
  const m1 = sepDict(xreplace(d, [[p.fx, y]]), p.x, y);
  const m2 = sepDict(xreplace(e, [[p.fx, y]]), p.x, y);
  if (!m1 || !m2) return undefined;
  // the dict form has an entry for each symbol and the coefficient
  const g = (m: Map<Sym | 'coeff', Expr>, k: Sym | 'coeff') => getOrThrow(m, k);
  const ly = primitive(p, mul(g(m2, 'coeff'), g(m2, y), pow(g(m1, y), -1)), y);
  const lhs = atFunction(ly, y, p.fx);
  const rhs = add(primitive(p, mul(-1, g(m1, 'coeff'), g(m1, p.x), pow(g(m2, p.x), -1)), p.x), C(1));
  return [Eq(lhs, rhs)];
};

/** y' + (y/x) H(x^n y) = 0, reduced by u = x^n y. */
function reducedSeparableMatch(p: OdeProblem): { n: Rational; h: Expr; y: Sym } | undefined {
  if (p.order !== 1) return undefined;
  const parts = firstOrderParts(expand(p.eq), p);
  if (!parts) return undefined;
  const [a, b] = parts, x = p.x, y = new Dummy('y');
  const h = cancel(xreplace(mul(x, a, pow(mul(p.fx, b), -1)), [[p.fx, y]]));
  // A unary function of x^n*y has the same scaling as its argument.
  const [num, den] = fraction(h instanceof Fn && h.args.length === 1 ? first(h.args) : h);
  const terms = [Poly.from(num, [x, y]), Poly.from(den, [x, y])].flatMap((poly) => poly.monoms());
  const reference = first(terms);
  let n: Rational | undefined;
  for (const term of terms) {
    const dx = at(term, 0) - at(reference, 0), dy = at(term, 1) - at(reference, 1);
    if (dy === 0) { if (dx !== 0) return undefined; }
    else {
      const power = Rational.of(dx, dy);
      if (n !== undefined && !n.equals(power)) return undefined;
      n = power;
    }
  }
  if (n === undefined || n.isZero) return undefined;
  // All monomials have the same weight, so H(x, u*x^-n) = H(1, u).
  return { n, h: cancel(xreplace(h, [[x, S.One]])), y };
}

const separableReduced: Solver = (p) => {
  const m = reducedSeparableMatch(p);
  if (!m) return undefined;
  const { n, h, y } = m;
  if (matching) {
    const [a,b] = defined(firstOrderParts(expand(p.eq), p), 'first-order coefficients');
    const [num, den] = fraction(cancel(mul(p.x,a,pow(mul(p.fx,b),-1))));
    const pattern = mul(pow(p.x,n),p.fx);
    const reduced = mul(subs(expand(num), [[pattern,y]]), pow(subs(expand(den), [[pattern,y]]),-1));
    if (!reduced.has(y) || [...reduced.freeSymbols()].some((v) => !v.equals(y))) return undefined;
  }
  const integral = primitive(p, cancel(pow(mul(y, add(n, mul(-1, h))), -1)), y);
  return [Eq(atFunction(integral, y, mul(pow(p.x, n), p.fx)), add(log(p.x), C(1)))];
};

/** Rational Riccati equations with a rational power-law particular solution. */
const rationalRiccati: Solver = (p) => {
  const m = reducedSeparableMatch(p);
  if (!m || !m.n.isInteger) return undefined;
  const { n, h, y } = m;
  const flow = cancel(mul(y, add(n, mul(-1, h))));
  const polynomial = Poly.from(flow, [y]);
  if (polynomial.degree() !== 2) return undefined;
  const stationary = solve(flow, y).filter((r) => r instanceof Rational);
  if (!stationary.length) return undefined;
  // u = c + 1/v makes du/d(log x) = a*u^2 + b*u + d linear in v.
  const root = first(stationary), a = polynomial.nth(2), b = polynomial.nth(1);
  const rate = add(mul(2, a, root), b);
  const factor = pow(p.x, rate);
  const integral = integrate(mul(-1, a, factor, pow(p.x, -1)), p.x);
  const u = add(root, mul(factor, pow(add(C(1), integral), -1)));
  return [Eq(p.fx, factorTerms(cancel(mul(u, pow(p.x, mul(-1, n))))))];
};

const firstExact: Solver = (p) => {
  if (p.order !== 1) return undefined;
  const parts = firstOrderParts(expand(p.eq), p);
  if (!parts) return undefined;
  let m = cancel(parts[0]), n = cancel(parts[1]);
  const y = new Dummy('y');
  m = xreplace(m, [[p.fx, y]]);
  n = xreplace(n, [[p.fx, y]]);
  const num = cancel(add(diff(m, y), mul(-1, diff(n, p.x))));
  if (!isZero(num)) {
    const fn_ = cancel(mul(num, pow(n, -1)));
    const fm = cancel(mul(-1, num, pow(m, -1)));
    let factorE: Expr;
    if (!fn_.has(y)) factorE = exp(integrate(fn_, p.x));
    else if (!fm.has(p.x)) factorE = exp(integrate(fm, y));
    else return undefined;
    m = mul(m, factorE);
    n = mul(n, factorE);
  }
  const Fx = primitive(p, m, p.x);
  const F = add(Fx, primitive(p, add(n, mul(-1, diff(Fx, y))), y));
  if (p.holdIntegrals) return [Eq(new SubsNode([F, y, p.fx]), C(1))];
  return [Eq(atFunction(F, y, p.fx), C(1))];
};

/** f' + P f = Q normalized from the expanded equation. */
function linearFirst(p: OdeProblem): [Expr, Expr] | undefined {
  const parts = firstOrderParts(expand(p.eq), p);
  if (!parts) return undefined;
  const [A, B] = parts;
  const a = expand(B.has(p.fx) ? cancel(mul(A, pow(B, -1))) : mul(A, pow(B, -1)));
  const pc = polyCoefficients(a, p.fx);
  if (!pc || Math.max(...pc.keys()) > 1) return undefined;
  const P = cancel(pc.get(1) ?? S.Zero);
  const Q = cancel(mul(-1, pc.get(0) ?? S.Zero));
  // polynomial coefficients in f(x) are free of f(x)
  return [P, Q];
}

const firstLinear: Solver = (p) => {
  if (p.order !== 1) return undefined;
  const pq = linearFirst(p);
  if (!pq) return undefined;
  const [P, Q] = pq;
  const IP = isZero(P) ? S.Zero : primitive(p, P, p.x);
  return [Eq(p.fx, mul(add(C(1), primitive(p, mul(Q, exp(IP)), p.x)), exp(mul(-1, IP))))];
};

const bernoulli: Solver = (p) => {
  if (p.order !== 1) return undefined;
  const parts = firstOrderParts(expand(p.eq), p);
  if (!parts) return undefined;
  const [A, B] = parts;
  const a = expand(B.has(p.fx) ? cancel(mul(A, pow(B, -1))) : mul(A, pow(B, -1)));
  // P*f - Q*f**n
  let P: Expr = S.Zero;
  let Q: Expr = S.Zero;
  let n: Expr | undefined;
  for (const t of addTerms(a)) {
    const fs = mulFactors(t);
    const i = fs.findIndex((g) => g.key === p.fx.key || (g instanceof Pow && g.base.key === p.fx.key));
    if (i < 0) return undefined;
    const g = at(fs, i);
    const k = g instanceof Pow ? g.exp : S.One;
    const c = mul(...fs.filter((_, j) => j !== i));
    if (c.has(p.fx) || k.has(p.x)) return undefined;
    if (k instanceof Rational && k.isOne) P = add(P, c);
    else if (n === undefined || n.key === k.key) {
      n = k;
      Q = add(Q, mul(-1, c));
    } else return undefined;
  }
  if (n === undefined || isZero(n)) return undefined;
  const IP = isZero(P) ? S.Zero : primitive(p, P, p.x);
  return [
    Eq(
      pow(p.fx, add(1, mul(-1, n))),
      mul(add(C(1), mul(-1, add(n, -1), primitive(p, mul(Q, exp(mul(-1, n, IP)), exp(IP)), p.x))), exp(mul(-1, add(1, mul(-1, n)), IP))),
    ),
  ];
};

const riccatiSpecial: Solver = (p) => {
  if (p.order !== 1) return undefined;
  // a*f' + b*f**2 + c*f/x + d/x**2 with constant a, b != 0
  const e = expand(p.eq);
  let a: Expr = S.Zero;
  let b: Expr = S.Zero;
  let c: Expr = S.Zero;
  let d: Expr = S.Zero;
  const df = D(p, 1);
  const x = p.x;
  for (const t of addTerms(e)) {
    if (t.has(df)) {
      const k = cancel(mul(t, pow(df, -1)));
      if (k.has(x) || k.has(p.fx) || k.has(df)) return undefined;
      a = add(a, k);
    } else if (t.has(p.fx)) {
      const k2 = cancel(mul(t, pow(p.fx, -2)));
      if (!k2.has(x) && !k2.has(p.fx)) {
        b = add(b, k2);
        continue;
      }
      const k1 = cancel(mul(t, x, pow(p.fx, -1)));
      if (!k1.has(x) && !k1.has(p.fx)) {
        c = add(c, k1);
        continue;
      }
      return undefined;
    } else {
      const k0 = cancel(mul(t, pow(x, 2)));
      if (k0.has(x)) return undefined;
      d = add(d, k0);
    }
  }
  if (isZero(a) || isZero(b)) return undefined;
  const mu = sqrt(add(mul(4, d, b), mul(-1, pow(add(a, mul(-1, c)), 2))));
  return [Eq(p.fx, mul(add(a, mul(-1, c), mul(-1, mu, tan(add(mul(mu, pow(mul(2, a), -1), log(x)), C(1))))), pow(mul(2, b, x), -1)))];
};

const nthAlgebraicOneOrder: Solver = (p) => {
  // the equation involves only derivatives of a single order n and x: f = n-fold integral of the roots
  // (order 0, an algebraic equation, as in SymPy's classify_ode)
  const n = p.order;
  const dn = D(p, n);
  const t = new Dummy('t');
  const e = xreplace(p.eq, [[dn, t]]);
  if (e.has(p.fx) || [...Array(n).keys()].some((k) => k > 0 && e.has(D(p, k)))) return undefined;
  let rs: Expr[];
  try {
    rs = solve(e, t);
  } catch {
    return undefined;
  }
  if (!rs.length) return undefined;
  return rs.map((r) => {
    let g = r;
    for (let i = 0; i < n; i++) g = add(isZero(g) ? S.Zero : primitive(p, g, p.x), C(n - i));
    return Eq(p.fx, g);
  });
};

/** SymPy NthAlgebraic: one order of derivatives directly, otherwise differentiation as an invertible function. */
const nthAlgebraic: Solver = (p) => nthAlgebraicOneOrder(p) ?? nthAlgebraicSolutions(p.eq, p.fx, p.x);

// ---------------------------------------------------------------------------
// linear equations with constant coefficients
// ---------------------------------------------------------------------------

type Term = [number, Expr, Expr];

/**
 * All the roots of a characteristic polynomial, the indexed ones in its own variable (SymPy rootof(chareq, k),
 * where Poly.all_roots names the variable x).
 */
function indexedRoots(chareq: Expr, s: Dummy): Expr[] {
  const named = new Sym('x');
  return Poly.from(chareq, [s]).allRoots().map((root) =>
    mapBottomUp(root, (e) => (e instanceof ExtensionExpr && e.name === 'CRootOf' ? e.withArgs([xreplace(at(e.args, 0), [[named, s]]), at(e.args, 1)]) : e)));
}

/** SymPy _get_const_characteristic_eq_sols: homogeneous solutions and collect terms. */
function constCharacteristicSols(r: Map<number, Expr>, p: OdeProblem): [Expr[], Term[]] {
  const s = new Dummy('x');
  const chareq = add(...[...r.entries()].filter(([k]) => k >= 0).map(([k, c]) => mul(c, pow(s, k))));
  // an irreducible factor without a formula: its roots as CRootOf (SymPy Poly.all_roots)
  let rs: Expr[];
  try {
    rs = roots(chareq, s);
  } catch {
    rs = indexedRoots(chareq, s);
  }
  const x = p.x;
  const counts = new Map<string, [Expr, number]>();
  for (const v of rs) counts.set(v.key, [v, (counts.get(v.key)?.[1] ?? 0) + 1]);
  const gensols: Expr[] = [];
  let collectterms: Term[] = [];
  const conj: string[] = [];
  const conjNum: { re: number; im: number }[] = [];
  const done = new Set<string>();
  // complex (or not known real) coefficients: plain exponentials
  const isComplex = [...r.entries()].some(([k, c]) => k >= 0 && isReal(c) !== true);
  for (const root of rs) {
    if (done.has(root.key)) continue;
    done.add(root.key);
    const mult = getOrThrow(counts, root.key)[1];
    for (let i = 0; i < mult; i++) {
      if (isComplex) {
        gensols.push(mul(pow(x, i), exp(mul(root, x))));
        collectterms = [[i, root, S.Zero], ...collectterms];
        continue;
      }
      let reroot = re(root);
      let imroot = im(root);
      let absIm = abs(imroot);
      // an indexed root (CRootOf): real or not, the sign of its imaginary part and its conjugate
      // (another index) are found numerically
      if (root instanceof CRootOf) {
        const c = indexedRootValue(root);
        if (Math.abs(c.im) < 1e-12) [reroot, imroot] = [root, S.Zero];
        absIm = c.im < 0 ? mul(-1, imroot) : imroot;
        if (conjNum.some((d) => Math.abs(d.re - c.re) + Math.abs(d.im + c.im) < 1e-9)) {
          collectterms = [[i, reroot, imroot], ...collectterms];
          continue;
        }
        conjNum.push(c);
      }
      if (conj.includes(root.key)) {
        collectterms = [[i, reroot, imroot], ...collectterms];
        continue;
      }
      if (isZero(imroot)) {
        gensols.push(mul(pow(x, i), exp(mul(reroot, x))));
        collectterms = [[i, reroot, S.Zero], ...collectterms];
        continue;
      }
      conj.push(expand(add(reroot, mul(-1, S.I, imroot))).key);
      gensols.push(mul(pow(x, i), exp(mul(reroot, x)), sin(mul(absIm, x))));
      gensols.push(mul(pow(x, i), exp(mul(reroot, x)), cos(mul(imroot, x))));
      collectterms = [[i, reroot, imroot], ...collectterms];
    }
  }
  return [gensols, collectterms];
}

/** SymPy _get_simplified_sol: collect the homogeneous parts and powsimp. */
function simplifiedSol(sol: Expr, p: OdeProblem, terms: Term[]): Expr {
  const x = p.x;
  // sorted like SymPy's default_sort_key of the tuples (i, re, im), then reversed
  const cmpT = (a: Term, b: Term) => a[0] - b[0] || compareKeys(sortKey(a[1]), sortKey(b[1])) || compareKeys(sortKey(a[2]), sortKey(b[2]));
  const ts = [...terms].sort(cmpT).reverse();
  let e = expandMul(sol);
  for (const [i, rr, ii] of ts) {
    e = collect(e, mul(pow(x, i), exp(mul(rr, x)), sin(mul(abs(ii), x))));
    e = collect(e, mul(pow(x, i), exp(mul(rr, x)), cos(mul(ii, x))));
  }
  for (const [i, rr] of ts) e = collect(e, mul(pow(x, i), exp(mul(rr, x))));
  return powsimp(e);
}

function constantCoeffMatch(p: OdeProblem): Map<number, Expr> | undefined {
  if (p.order < 1) return undefined;
  let r = linearCoefficients(p.eq, p);
  if (!r && p.eq instanceof Add) {
    const parts = firstOrderParts(expand(p.eq), p);
    if (parts?.[1].has(p.fx)) r = linearCoefficients(add(D(p, 1), cancel(mul(parts[0], pow(parts[1], -1)))), p);
  }
  if (!r) return undefined;
  // the remaining term (key -1) is free of f and its derivatives by construction
  for (const [k, c] of r) if (k >= 0 && (c.has(p.x) || c.has(p.fx))) return undefined;
  return r;
}

const nthLinearConstHomogeneous: Solver = (p) => {
  const r = constantCoeffMatch(p);
  if (!r || !isZero(getOrThrow(r, -1))) return undefined;
  const [gensols, terms] = constCharacteristicSols(r, p);
  const sol = add(...gensols.map((g, i) => mul(C(i + 1), g)));
  return [Eq(p.fx, simplifiedSol(sol, p, terms))];
};

/** SymPy _undetermined_coefficients_match: the trial set, or undefined. */
function trialSet(expr0: Expr, x: Sym, homogeneous?: (t: Expr) => boolean): Expr[] | undefined {
  const expr = powsimp(expr0, { combine: 'exp' });
  const linear = (u: Expr) => {
    const pc = polyCoefficients(u, x);
    return !!pc && Math.max(...pc.keys()) <= 1;
  };
  const test = (e: Expr): boolean => {
    if (!e.has(x)) return true;
    if (e instanceof Add) return e.args.every(test);
    if (e instanceof Mul) {
      const trig = e.args.filter((i) => i.has(x) && someFn(i, ['sin', 'cos']));
      if (trig.length > 1) return false;
      return e.args.every(test);
    }
    if (e instanceof Fn) return ['sin', 'cos', 'sinh', 'cosh'].includes(e.name) && linear(first(e.args));
    if (e instanceof Pow && e.base.key === x.key && e.exp instanceof Rational && e.exp.isInteger && !e.exp.isNegative) return true;
    if (e instanceof Pow && freeSymbols(e.base).size === 0) return linear(e.exp);
    return e instanceof Sym || freeSymbols(e).size === 0;
  };
  if (!test(expr)) return undefined;
  const removeCoeff = (e: Expr): Expr => {
    if (e instanceof Mul) return mul(...e.args.filter((i) => i.has(x)));
    return e.has(x) ? e : S.One;
  };
  const getTrial = (e0: Expr, acc: Map<string, Expr>): Map<string, Expr> => {
    const e1 = expandMul(e0);
    if (e1 instanceof Add) {
      for (const term of e1.args) {
        const rc = removeCoeff(term);
        if (!acc.has(rc.key)) {
          acc.set(rc.key, rc);
          getTrial(term, acc);
        }
      }
      return acc;
    }
    let e = e1;
    const tmp = new Map(acc);
    const t0 = removeCoeff(e);
    tmp.set(t0.key, t0);
    for (let guard = 0; guard < 20; guard++) {
      const before = tmp.size;
      e = diff(e, x);
      const term = removeCoeff(e);
      if (term instanceof Add) getTrial(term, tmp);
      else tmp.set(term.key, term);
      if (tmp.size === before) break;
    }
    for (const [k, v] of tmp) acc.set(k, v);
    return acc;
  };
  const out = new Map<string, Expr>();
  for (const i of addTerms(expr)) {
    let act = [...getTrial(i, new Map()).values()];
    if (homogeneous) {
      for (let guard = 0; guard < 10 && act.some(homogeneous); guard++) act = act.map((t) => mul(x, t));
    }
    for (const a of act) out.set(a.key, a);
  }
  return [...out.values()];
}

function someFn(e: Expr, names: string[]): boolean {
  return (e instanceof Fn && names.includes(e.name)) || e.args.some((a) => someFn(a, names));
}

/** Substitute g for f(x) in e and evaluate the derivatives. */
function subFuncDoit(e: Expr, p: OdeProblem, g: Expr): Expr {
  let r = e;
  for (let k = p.order; k >= 1; k--) r = xreplace(r, [[D(p, k), diff(g, p.x, k)]]);
  return xreplace(r, [[p.fx, g]]);
}

const undeterminedCoefficients: Solver = (p) => {
  const r = constantCoeffMatch(p);
  if (!r || isZero(getOrThrow(r, -1))) return undefined;
  const homog = add(...Array.from({ length: p.order + 1 }, (_, k) => mul(getOrThrow(r, k), D(p, k))));
  const trial = trialSet(getOrThrow(r, -1), p.x, (t) => isZero(expand(subFuncDoit(homog, p, t))));
  if (!trial) return undefined;
  // roots() finds all the roots of the characteristic polynomial or throws, so there are p.order solutions
  const [gensols, terms] = constCharacteristicSols(r, p);
  const cs = trial.map((_, i) => new Dummy(`a${i}`));
  const trialfunc = add(...trial.map((t, i) => mul(at(cs, i), t)));
  const eqs = expand(add(subFuncDoit(homog, p, trialfunc), getOrThrow(r, -1)));
  const byTerm = new Map<string, Expr[]>();
  for (const t of addTerms(eqs)) {
    // with the single symbol x the dict form exists and has the entries x and coeff
    const m = expectType(separatevars(t, { dict: true, symbols: [p.x] }), isSepDict, 'separatevars dict');
    const k = getOrThrow(m, p.x).key;
    byTerm.set(k, [...(byTerm.get(k) ?? []), getOrThrow(m, 'coeff')]);
  }
  // the trial set holds every derivative of the right-hand side terms (times x while homogeneous), so the
  // coefficients exist
  const sol = defined(linsolve([...byTerm.values()].map((v) => add(...v)), cs), 'undetermined coefficients');
  const psol = xreplace(trialfunc, cs.map((c, i): [Expr, Expr] => [c, at(sol, i)]));
  const gsol = add(...gensols.map((g, i) => mul(C(i + 1), g)), psol);
  return [Eq(p.fx, simplifiedSol(gsol, p, terms))];
};

function wronskian(fs: Expr[], x: Sym): Expr {
  const n = fs.length;
  if (n === 0) return S.One;
  return Matrix.of(Array.from({ length: n }, (_, i) => fs.map((f) => diff(f, x, i)))).det();
}

const variationOfParameters: Solver = (p) => {
  const r = constantCoeffMatch(p);
  if (!r || isZero(getOrThrow(r, -1))) return undefined;
  const [gensols, terms] = constCharacteristicSols(r, p);
  // the fundamental solutions are linearly independent: the Wronskian is not zero
  const normalize = (expr: Expr): Expr => p.holdIntegrals && p.simplifyIntegrands === false ? expr : trigsimp(simplify(expr));
  const wr = normalize(wronskian(gensols, p.x));
  let psol: Expr = S.Zero;
  let sign = p.order % 2 === 0 ? 1 : -1;
  for (const g of gensols) {
    const others = gensols.filter((h) => h !== g);
    const kernel = mul(wronskian(others, p.x), getOrThrow(r, -1), pow(wr, -1));
    psol = add(psol, mul(sign, primitive(p, p.holdIntegrals ? normalize(kernel) : kernel, p.x), g, pow(getOrThrow(r, p.order), -1)));
    sign = -sign;
  }
  if (!p.holdIntegrals) psol = trigsimp(simplify(psol));
  const gsol = add(...gensols.map((g, i) => mul(C(i + 1), g)), psol);
  return [Eq(p.fx, p.holdIntegrals ? gsol : simplifiedSol(gsol, p, terms))];
};

// ---------------------------------------------------------------------------
// Euler equations
// ---------------------------------------------------------------------------

function eulerMatch(p: OdeProblem): Map<number, Expr> | undefined {
  if (p.order < 1) return undefined;
  const m = linearCoefficients(p.eq, p);
  if (!m) return undefined;
  // f^(n) occurs (n is the order), so its coefficient is not zero
  const lead = getOrThrow(m, p.order);
  const r = new Map<number, Expr>();
  for (const [k, c] of m) r.set(k, cancel(mul(pow(p.x, p.order), pow(lead, -1), c)));
  for (const [k, c] of r) {
    if (k < 0) continue;
    if (isZero(c)) continue;
    const q = cancel(mul(c, pow(p.x, -k)));
    if (q.has(p.x) || q.has(p.fx)) return undefined;
  }
  return r;
}

/**
 * SymPy _get_euler_characteristic_eq_sols: the homogeneous solution. A pair
 * of conjugate roots gives one sin and one cos term (SymPy writes both and
 * constantsimp removes the repeated ones).
 */
function eulerCharacteristicSols(p: OdeProblem, r: Map<number, Expr>): Expr {
  const s = new Dummy('x');
  const x = p.x;
  const chareq = eulerChareq(r, x, s);
  // an irreducible factor without a formula: its roots as CRootOf (SymPy rootof(chareq, k))
  let rs: Expr[];
  try {
    rs = sortRoots(roots(chareq, s));
  } catch {
    rs = indexedRoots(chareq, s);
  }
  const cs = Array.from({ length: rs.length }, (_, i) => C(i + 1)).reverse();
  const counts = new Map<string, [Expr, number]>();
  for (const v of rs) counts.set(v.key, [v, (counts.get(v.key)?.[1] ?? 0) + 1]);
  const conj = new Set<string>();
  let gsol: Expr = S.Zero;
  for (const [root, mult] of counts.values()) {
    if (conj.has(root.key)) continue;
    for (let i = 0; i < mult; i++) {
      // SymPy keeps x**CRootOf(...) for every indexed root, real or not
      if (root.kind === 'Extension' || isReal(root) === true) {
        gsol = add(gsol, mul(pow(log(x), i), pow(x, root), defined(cs.pop(), 'constant')));
      } else {
        const rr = re(root);
        const ii = im(root);
        conj.add(expand(add(rr, mul(-1, S.I, ii))).key);
        gsol = add(gsol, mul(pow(log(x), i), pow(x, rr), add(mul(defined(cs.pop(), 'constant'), sin(mul(abs(ii), log(x)))), mul(defined(cs.pop(), 'constant'), cos(mul(ii, log(x)))))));
      }
    }
  }
  return Eq(p.fx, gsol);
}

/** sum_k (r_k/x**k)*s*(s - 1)*...*(s - k + 1): x**(-s)*L[x**s] for the Euler operator. */
function eulerChareq(r: Map<number, Expr>, x: Sym, s: Sym): Expr {
  let chareq: Expr = S.Zero;
  for (const [k, c] of r) {
    if (k < 0) continue;
    let ff: Expr = S.One;
    for (let j = 0; j < k; j++) ff = mul(ff, add(s, -j));
    chareq = add(chareq, mul(cancel(mul(c, pow(x, -k))), ff));
  }
  return expand(chareq);
}

/** Real roots first in increasing order (like rootof indexing), then complex ones. */
function sortRoots(rs: Expr[]): Expr[] {
  const real = rs.filter((r) => isReal(r) === true);
  const other = rs.filter((r) => isReal(r) !== true);
  real.sort((a, b) => a.toNumber() - b.toNumber());
  return [...real, ...other];
}

const eulerHomogeneous: Solver = (p) => {
  const r = eulerMatch(p);
  if (!r || !isZero(getOrThrow(r, -1))) return undefined;
  return [eulerCharacteristicSols(p, r)];
};

function eulerUndeterminedMatch(p: OdeProblem): { coefficients: Map<number, Expr>; forcing: Expr } | undefined {
  const r = eulerMatch(p);
  if (!r || isZero(getOrThrow(r, -1))) return undefined;
  // x -> exp(x) with x positive (SymPy posify), so that log(exp(x)) = x
  const xp = new Dummy('x', { positive: true });
  const forcing = xreplace(simplify(xreplace(getOrThrow(r, -1), [[p.x, exp(xp)]])), [[xp, p.x]]);
  return trialSet(forcing, p.x) ? { coefficients: r, forcing } : undefined;
}

const eulerUndetermined: Solver = (p) => {
  const matched = eulerUndeterminedMatch(p);
  if (!matched) return undefined;
  // Substitute x = exp(t) to obtain a linear equation with constant coefficients in t.
  const s = new Dummy('x');
  const x = p.x;
  const pc = defined(polyCoefficients(eulerChareq(matched.coefficients, x, s), s), 'characteristic polynomial');
  let eq: Expr = S.Zero;
  for (const [k, c] of pc) eq = add(eq, mul(c, D(p, k)));
  eq = add(eq, matched.forcing);
  const sub: OdeProblem = { eq, fx: p.fx, x, order: p.order };
  // the transformed equation has constant coefficients and the right-hand side passed the trial test
  const sols = defined(undeterminedCoefficients(sub), 'undetermined coefficients solution');
  const s0 = cast(first(sols), Rel, 'solution');
  // CRootOf has no free symbols, so the ordinary exp constructor also
  // rewrites exp(re(root)*log(x)) to x**re(root) during substitution.
  return [Eq(p.fx, expand(xreplace(s0.rhs, [[x, log(x)]])))];
};

/**
 * SymPy nth_linear_euler_eq_nonhomogeneous_variation_of_parameters: the
 * homogeneous solutions of the Euler equation and a particular solution by
 * variation of parameters (SymPy _solve_variation_of_parameters).
 */
const eulerVariation: Solver = (p) => {
  const r = eulerMatch(p);
  if (!r || isZero(getOrThrow(r, -1))) return undefined;
  const hom = eulerCharacteristicSols(p, r).args[1];
  const gensols = Array.from({ length: p.order }, (_, i) => diff(defined(hom, 'homogeneous solution'), C(i + 1)));
  const wr = simplify(wronskian(gensols, p.x));
  // r is scaled so that f^(n) has the coefficient x**n
  const lead = pow(p.x, p.order);
  let psol: Expr = S.Zero;
  let sign = p.order % 2 === 0 ? 1 : -1;
  for (const g of gensols) {
    const others = gensols.filter((h) => h !== g);
    psol = add(psol, mul(sign, g, integrate(simplify(mul(wronskian(others, p.x), getOrThrow(r, -1), pow(mul(wr, lead), -1))), p.x)));
    sign = -sign;
  }
  return [Eq(p.fx, add(defined(hom, 'homogeneous solution'), simplify(psol)))];
};

/**
 * SymPy's classify_ode match of the power series hints: a homogeneous linear
 * second-order equation a3*f'' + b3*f' + c3*f = 0, with x = 0 an ordinary point
 * (b3/a3 and c3/a3 finite there) or a regular singular point (x*b3/a3 and
 * x**2*c3/a3 finite there). The coefficients come from the numerator when they
 * are not polynomials.
 */
function powerSeriesMatch(p: OdeProblem): { kind: 'ordinary' | 'regular'; r: Map<number, Expr> } | undefined {
  if (p.order !== 2) return undefined;
  let r = linearCoefficients(p.eq, p);
  if (r && [...r.values()].some((c) => !polyCoefficients(c, p.x))) r = linearCoefficients(expand(fraction(together(p.eq))[0]), p);
  if (!r || !isZero(getOrThrow(r, -1)) || [0, 1, 2].some((k) => getOrThrow(r, k).has(p.fx))) return undefined;
  const a3 = getOrThrow(r, 2);
  const finite = (e: Expr): boolean => {
    const v = xreplace(e, [[p.x, S.Zero]]);
    const bad = (u: Expr): boolean => u instanceof Special || u.args.some(bad);
    return !bad(v);
  };
  const P = cancel(mul(getOrThrow(r, 1), pow(a3, -1)));
  const Q = cancel(mul(getOrThrow(r, 0), pow(a3, -1)));
  if (finite(P) && finite(Q)) return { kind: 'ordinary', r };
  if (finite(cancel(mul(p.x, P))) && finite(cancel(mul(pow(p.x, 2), Q)))) return { kind: 'regular', r };
  return undefined;
}

/**
 * SymPy almost_linear: a(x)*l(y)' + b(x)*l(y) + c(x) = 0 with y = f(x), a linear
 * equation in l(f(x)): l(f) = (C1 + Integral(cx/ax*exp(Integral(bx/ax)))) * exp(-Integral(bx/ax)).
 */
const almostLinear: Solver = (p) => {
  const y = new Dummy('y');
  const de = firstOrderDE(p, y);
  if (!de) return undefined;
  // f' occurs (the order is 1), so its coefficient a is not zero
  const a = cancel(de[1]);
  const terms = addTerms(de[0]).map((e) => cancel(e));
  const c = add(...terms.filter((t) => !t.has(y)));
  const b = add(...terms.filter((t) => t.has(y)));
  const db = diff(b, y);
  if (isZero(db) || simplify(mul(db, pow(a, -1))).has(y)) return undefined;
  const fb = factorTerms(b);
  const ly = mul(...mulFactors(fb).filter((u) => u.has(y)));
  const x = p.x;
  const ax = mul(a, pow(diff(ly, y), -1));
  const bx = mul(fb, pow(ly, -1));
  const cx = mul(-1, c);
  const ib = integrate(mul(bx, pow(ax, -1)), x);
  const rhs = mul(add(C(1), integrate(mul(cx, pow(ax, -1), exp(ib)), x)), exp(mul(-1, ib)));
  return [Eq(xreplace(ly, [[y, p.fx]]), rhs)];
};

/** The number of terms of the power series solutions (SymPy's default n = 6). */
const SERIES_TERMS = 6;

/**
 * SymPy ode_1st_power_series: f' = h(x, f) expanded at x = 0 with f(0) = C1,
 * the Taylor coefficients from the total derivatives of h; oo when h or a
 * derivative is not finite there.
 */
const firstPowerSeries: Solver = (p) => {
  const y = new Dummy('y');
  const de = firstOrderDE(p, y);
  if (!de || isZero(de[1])) return undefined;
  const x = p.x;
  const h = cancel(mul(-1, de[0], pow(de[1], -1)));
  const { point, value: C1, terms } = p.series ?? { point: S.Zero, value: C(1), terms: SERIES_TERMS };
  const dx = add(x, mul(-1, point));
  if (isZero(h)) return [Eq(p.fx, C1)];
  const at0 = (e: Expr): Expr => xreplace(e, [[x, point], [y, C1]]);
  const bad = (u: Expr): boolean => u instanceof Special || u.args.some(bad);
  let series: Expr = C1;
  let F = h;
  let fact = 1n;
  for (let k = 1; k < terms; k++) {
    if (k > 1) F = add(diff(F, x), mul(diff(F, y), h));
    fact *= BigInt(k);
    const c = at0(F);
    // h or its first derivative not finite at x = 0: the hint does not match (SymPy classify_ode)
    if (bad(c)) return k <= 2 ? undefined : [Eq(p.fx, S.Infinity)];
    series = add(series, mul(factorTerms(mul(c, Rational.of(1n, fact))), pow(dx, k)));
  }
  const remainder = new Order(isZero(point) ? [pow(x, terms)] : [pow(dx, terms), x, point]);
  return [Eq(p.fx, add(series, remainder))];
};

/**
 * SymPy ode_2nd_power_series_ordinary: f = C0 + C1*x + a2*x**2 + ... with the
 * coefficients a2, ..., a(terms - 2) from the recurrence, collected in C0, C1,
 * plus O(x**terms).
 */
const secondPowerSeriesOrdinary: Solver = (p) => {
  const m = powerSeriesMatch(p);
  if (m?.kind !== 'ordinary') return undefined;
  const x = p.x;
  const x0 = p.series?.point ?? S.Zero;
  const terms = p.series?.terms ?? SERIES_TERMS;
  // the coefficients as polynomials in t = x - x0
  const t = new Dummy('t');
  const shifted = [0, 1, 2].map((d) => expand(xreplace(getOrThrow(m.r, d), [[x, add(t, x0)]])));
  const polys: Map<number, Expr>[] = [];
  for (const c of shifted) {
    const pc = polyCoefficients(c, t);
    if (!pc) return undefined;
    polys.push(pc);
  }
  // SymPy's recurrence relates r(n + d - j) for the terms t**j of the coefficient of the d-th derivative
  const offsets = polys.flatMap((c, d) => [...c.entries()].filter(([, v]) => !isZero(v)).map(([j]) => d - j));
  const maxOffset = Math.max(...offsets);
  const startiter = -Math.min(...offsets);
  const [C0, C1] = [C(1), C(2)];
  const coeffs: Expr[] = [C0, C1];
  const coefficient = (k: number): Expr => {
    while (coeffs.length <= k) {
      const n = coeffs.length;
      // the coefficient of t**(n - 2) in a3*f'' + b3*f' + c3*f with f = sum a_j*t**j, a_n unknown
      const a = new Dummy('a');
      const f = add(...[...coeffs, a].map((c, j) => mul(c, pow(t, j))));
      const lhs = expand(add(...[0, 1, 2].map((d) => mul(at(shifted, d), diff(f, t, d)))));
      const eq = getOrThrow(defined(polyCoefficients(lhs, t), 'polynomial in t'), n - 2);
      coeffs.push(expand(mul(-1, xreplace(eq, [[a, S.Zero]]), pow(diff(eq, a), -1))));
    }
    return at(coeffs, k);
  };
  // the coefficient fixed before the recurrence starts, then terms - 3 steps of the recurrence
  const prefilled = maxOffset + startiter - 1;
  const counted = startiter > 0 && prefilled >= 2 && !isZero(coefficient(prefilled)) ? 1 : 0;
  const steps = terms - 3 - counted;
  const highest = Math.max(counted ? prefilled : 1, steps > 0 ? maxOffset + startiter + steps - 1 : 1);
  for (let k = 2; k <= highest; k++) coefficient(k);
  const series = add(...coeffs.slice(0, highest + 1).map((c, j) => mul(c, pow(t, j))));
  const collected = subs(collect(expandMul(series), [C0, C1]), [[t, add(x, mul(-1, x0))]]);
  return [Eq(p.fx, add(collected, new Order([pow(x, terms)])))];
};

/** The Taylor coefficients c_0, ..., c_n of e at x = 0. */
function taylorCoeffs(e: Expr, x: Sym, n: number): Expr[] {
  const out: Expr[] = [];
  let d = e;
  let fact = 1n;
  for (let i = 0; i <= n; i++) {
    if (i > 1) fact *= BigInt(i);
    out.push(cancel(mul(xreplace(d, [[x, S.Zero]]), Rational.of(1n, fact))));
    d = cancel(diff(d, x));
  }
  return out;
}

/**
 * SymPy _frobenius: the coefficients c_1, ..., c_n of the series
 * x**m*(c + c_1*x + ...), or undefined when (for the smaller root m of an
 * integer-spaced pair, at index check - m) no second series exists.
 */
function frobenius(n: number, m: Expr, ps: Expr[], qs: Expr[], c: Expr, check?: Expr): Expr[] | undefined {
  const [p0, q0] = [at(ps, 0), at(qs, 0)];
  const indicial = (d: Expr): Expr => add(mul(d, add(d, -1)), mul(d, p0), q0);
  const out: Expr[] = [];
  for (let i = 1; i <= n; i++) {
    let num = mul(c, add(mul(m, at(ps, i)), at(qs, i)));
    for (let j = 1; j < i; j++) num = add(num, mul(at(out, j - 1), add(mul(add(m, j), at(ps, i - j)), at(qs, i - j))));
    num = expand(num);
    if (check !== undefined && add(check, mul(-1, m)).key === Rational.of(i).key) {
      if (!isZero(num)) return undefined;
      out.push(S.Zero);
    } else out.push(mul(-1, num, pow(expand(indicial(add(m, i))), -1)));
  }
  return out;
}

/** SymPy ode_2nd_power_series_regular: Frobenius series at the regular singular point x = 0. */
const secondPowerSeriesRegular: Solver = (p) => {
  const mt = powerSeriesMatch(p);
  if (mt?.kind !== 'regular') return undefined;
  const x = p.x;
  const a3 = getOrThrow(mt.r, 2);
  const P = cancel(mul(x, getOrThrow(mt.r, 1), pow(a3, -1)));
  const Q = cancel(mul(pow(x, 2), getOrThrow(mt.r, 0), pow(a3, -1)));
  const [C0, C1] = [C(1), C(2)];
  const terms = SERIES_TERMS;
  const P0 = xreplace(P, [[x, S.Zero]]);
  const Q0 = xreplace(Q, [[x, S.Zero]]);
  const mm = new Dummy('m');
  const ms = solve(add(mul(mm, add(mm, -1)), mul(mm, P0), Q0), mm);
  // real rational exponents only (the number of terms depends on them)
  if (!ms.length || !ms.every((v) => v instanceof Rational)) return undefined;
  const rs = ms.filter((v): v is Rational => v instanceof Rational).sort((a, b) => b.value - a.value);
  const m1 = first(rs);
  const nTerms = (m: Rational) => Math.trunc(terms - m.value - 1);
  const ser = (m: Rational, c: Expr, cs: Expr[]) => mul(c, pow(x, m), add(1, ...cs.map((v, i) => mul(factor(cancel(mul(v, pow(c, -1)))), pow(x, i + 1)))));
  // SymPy: Eq(f(x), Order(terms)), which is O(1)
  if (nTerms(m1) <= 0) return [Eq(p.fx, new Order([S.One]))];
  const N = Math.max(...rs.map(nTerms));
  const ps = taylorCoeffs(P, x, N);
  const qs = taylorCoeffs(Q, x, N);
  const s1 = ser(m1, C0, defined(frobenius(nTerms(m1), m1, ps, qs, C0), 'first Frobenius series'));
  let s2: Expr = S.Zero;
  if (rs.length === 2) {
    const m2 = at(rs, 1);
    const integer = (m1.p * m2.q - m2.p * m1.q) % (m1.q * m2.q) === 0n;
    const c2 = frobenius(nTerms(m2), m2, ps, qs, C1, integer ? m1 : undefined);
    if (c2) s2 = ser(m2, C1, c2);
  }
  return [Eq(p.fx, add(collect(add(s1, s2), [C0, C1]), new Order([pow(x, terms)])))];
};

// ---------------------------------------------------------------------------
// second order and reducible equations
// ---------------------------------------------------------------------------

const liouville: Solver = (p) => {
  if (p.order !== 2) return undefined;
  // d*f'' + e*f'**2 + k*f' = 0
  const e0 = expand(p.eq);
  const d2 = D(p, 2);
  const d1 = D(p, 1);
  let dd: Expr = S.Zero;
  let ee: Expr = S.Zero;
  let kk: Expr = S.Zero;
  for (const t of addTerms(e0)) {
    if (t.has(d2)) {
      const c = cancel(mul(t, pow(d2, -1)));
      if (c.has(d2) || c.has(d1)) return undefined;
      dd = add(dd, c);
    } else if (t.has(d1)) {
      const c2 = cancel(mul(t, pow(d1, -2)));
      if (!c2.has(d1)) {
        ee = add(ee, c2);
        continue;
      }
      const c1 = cancel(mul(t, pow(d1, -1)));
      if (c1.has(d1)) return undefined;
      kk = add(kk, c1);
    } else return undefined;
  }
  if (isZero(dd)) return undefined;
  const y = new Dummy('y');
  const g = xreplace(simplify(mul(ee, pow(dd, -1))), [[p.fx, y]]);
  const h = xreplace(simplify(mul(kk, pow(dd, -1))), [[p.fx, y]]);
  if (h.has(y) || g.has(p.x)) return undefined;
  const inner = xreplace(integrate(exp(integrate(g, y)), y), [[y, p.fx]]);
  return [Eq(add(inner, mul(C(1), integrate(exp(mul(-1, integrate(h, p.x))), p.x)), C(2)), S.Zero)];
};

const nthOrderReducible: Solver = (p) => {
  const ords = new Set<number>();
  const walk = (e: Expr) => {
    if (e instanceof Derivative && e.expr.key === p.fx.key) ords.add(e.variableCount.reduce((s, [, k]) => s + k, 0));
    e.args.forEach(walk);
  };
  walk(p.eq);
  if (ords.size < 2) return undefined;
  const n = Math.min(...ords);
  const t = new Dummy('t');
  if (subs(p.eq, [[D(p, n), t]]).has(p.fx)) return undefined;
  const g = new UndefFn('_g', [p.x]);
  let geq = p.eq;
  for (const k of [...ords].sort((a, b) => b - a)) geq = xreplace(geq, [[D(p, k), k === n ? g : derivative(g, [[p.x, k - n]], true)]]);
  const gsol = dsolveRaw(geq, g);
  if (!gsol.length) return undefined;
  const out: Expr[] = [];
  for (const gs of gsol) {
    const gr = cast(gs, Rel, 'solution');
    if (gr.lhs.key !== g.key) return undefined;
    let f = gr.rhs;
    // integrate n times with new constants
    const used = [...freeSymbols(f)].filter((s) => s instanceof Sym).filter((s) => /^C\d+$/.test(s.name)).length;
    for (let i = 0; i < n; i++) f = add(integrate(f, p.x), C(used + i + 1));
    out.push(Eq(p.fx, f));
  }
  return out;
};

/**
 * Basic.compare of two numbers: the singletons One and NegativeOne are classes
 * of their own, ordered before Integer (ordering_of_classes); numbers of one
 * class compare by value.
 */
function numberCompare(a: Rational, b: Rational): number {
  // a term of a sum is never zero, and factor gives integer coefficients: One, NegativeOne or Integer
  const rank = (r: Rational): number => (r.p === 1n ? 1 : r.p === -1n ? 5 : 7);
  const d = rank(a) - rank(b);
  if (d) return d;
  const v = a.p * b.q - b.p * a.q;
  return Number(v > 0n) - Number(v < 0n);
}

const factorable: Solver = (p) => {
  const eq0 = p.eq;
  // (a failure of factor is caught by the driver like any failing solver)
  const eq = fraction(factor(eq0))[0];
  const fs = mulFactors(eq);
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the tuple type is needed by tsc
  const bases = fs.map((f) => (f instanceof Pow ? [f.base, f.exp] : [f, S.One]) as [Expr, Expr]).filter(([b]) => b.args.length !== 0);
  let eqs: Expr[] = [];
  if (bases.length > 1 || (bases[0] && !(bases[0][1] instanceof Rational && bases[0][1].isOne))) {
    eqs = bases.filter(([b]) => b.has(p.fx)).map(([b]) => b);
  }
  if (eqs.length < 2) {
    if (p.order !== 1) return undefined;
    const df = D(p, 1);
    let rs: Expr[] = [];
    try {
      rs = solve(eq0, df);
    } catch {
      rs = [];
    }
    eqs = rs.map((r) => add(df, mul(-1, r)));
    // SymPy Factorable._matches: a single equation f' = r that is the equation itself would recurse
    if (!eqs.length || (eqs.length === 1 && first(eqs).equals(eq0))) return undefined;
  }
  // SymPy iterates the factors in Mul argument order
  const argCmp = (a: Expr, b: Expr): number => {
    // like Basic.compare for sums: the number of terms first, then the (sorted) terms one by one
    const ta = [...addTerms(a)].sort((u, v) => compareKeys(sortKey(u), sortKey(v)));
    const tb = [...addTerms(b)].sort((u, v) => compareKeys(sortKey(u), sortKey(v)));
    if (ta.length !== tb.length) return ta.length - tb.length;
    const cmpTerm = (u: Expr, v: Expr): number => (u instanceof Rational && v instanceof Rational ? numberCompare(u, v) : compareKeys(sortKey(u), sortKey(v)));
    // distinct factors differ in some term
    for (let i = 0; i < ta.length - 1; i++) {
      const c = cmpTerm(at(ta, i), at(tb, i));
      if (c) return c;
    }
    return cmpTerm(at(ta, -1), at(tb, -1));
  };
  eqs = [...eqs].sort(argCmp);
  const sols: Expr[] = [];
  const algebraic: Expr[] = [];
  for (const e of eqs) {
    if (orderOf(e, p.fx) === 0) {
      algebraic.push(...(nthAlgebraicSolutions(e, p.fx, p.x) ?? []));
    } else {
      sols.push(...dsolveRaw(e, p.fx));
    }
  }
  const separate = algebraic.filter((candidate) => !sols.some((family) => {
    if (!(candidate instanceof Rel) || !(family instanceof Rel) || !candidate.lhs.equals(p.fx) || !family.lhs.equals(p.fx)) return false;
    // (a family without constants matches no other solution; an equal one is removed below)
    const constants = [...freeSymbols(family.rhs)].filter((symbol) => !p.eq.has(symbol));
    const difference = add(family.rhs, mul(-1, candidate.rhs));
    return solveUndeterminedCoeffs(difference, constants, [p.x]).some((values) => {
      const assignment = constants.map((constant, i) => [constant, at(values, i)] as const);
      return isZero(simplify(xreplace(difference, assignment)));
    });
  }));
  // (the roots for the derivative can lead to the same family)
  const all = [...sols, ...separate].filter((s, i, list) => list.findIndex((t) => t.equals(s)) === i);
  return all.length ? all : undefined;
};

// ---------------------------------------------------------------------------
// Airy, Bessel and Gauss hypergeometric equations
// ---------------------------------------------------------------------------

/** Move the two simple finite singular points of a Gauss equation to 0 and 1. */
function gaussEquation(p: OdeProblem): { z: Expr; a: Expr; b: Expr; c: Expr; sum: Expr } | undefined {
  if (p.order !== 2) return undefined;
  const coefficients = linearCoefficients(p.eq, p);
  if (!coefficients || !isZero(getOrThrow(coefficients, -1))) return undefined;
  const A = polyCoefficients(getOrThrow(coefficients, 2), p.x);
  const B = polyCoefficients(getOrThrow(coefficients, 1), p.x);
  const C = polyCoefficients(getOrThrow(coefficients, 0), p.x);
  if (!A || !B || !C || Math.max(...A.keys()) !== 2 || Math.max(...B.keys()) > 1 || Math.max(...C.keys()) > 0) return undefined;
  const leading = getOrThrow(A, 2);
  const middle = A.get(1) ?? S.Zero;
  const offset = A.get(0) ?? S.Zero;
  const discriminant = add(pow(middle, 2), mul(-4, leading, offset));
  if (isNonZero(discriminant) !== true) return undefined;
  const separation = mul(sqrt(discriminant), pow(leading, -1));
  const origin = mul(-1, S.Half, add(mul(middle, pow(leading, -1)), separation));
  const slope = B.get(1) ?? S.Zero;
  const sum = mul(slope, pow(leading, -1));
  const product = mul(C.get(0) ?? S.Zero, pow(leading, -1));
  const gap = sqrt(add(pow(add(sum, -1), 2), mul(-4, product)));
  const a = mul(S.Half, add(sum, -1, gap)), b = mul(S.Half, add(sum, -1, gap.neg()));
  const c = simplify(mul(-1, add(B.get(0) ?? S.Zero, mul(slope, origin)), pow(mul(leading, separation), -1)));
  return { z: mul(add(p.x, origin.neg()), pow(separation, -1)), a, b, c, sum };
}

const gaussHypergeometric: Solver = (p) => {
  const match = gaussEquation(p);
  if (!match) return undefined;
  const { z, a, b, c, sum } = match;
  const power = c instanceof Rational && c.isInteger && !c.isPositive ? add(1, c.neg()) : S.Zero;
  const first = mul(pow(z, power), hyperexpand(hyper([add(a, power), add(b, power)], [add(c, mul(2, power))], z)));
  const kernel = cancel(mul(pow(z, c.neg()), pow(add(1, z.neg()), add(c, sum.neg())), pow(first, -2)));
  // Reduction of order also supplies a second solution when the Frobenius exponents differ by an integer.
  return [Eq(p.fx, mul(first, add(C(1), mul(C(2), primitive(p, kernel, p.x)))))];
};

const airy: Solver = (p) => {
  if (p.order !== 2) return undefined;
  const r = linearCoefficients(p.eq, p);
  if (!r || !isZero(getOrThrow(r, -1)) || !isZero(getOrThrow(r, 1)) || isZero(getOrThrow(r, 2))) return undefined;
  const q = cancel(mul(getOrThrow(r, 0), pow(getOrThrow(r, 2), -1)));
  const pc = polyCoefficients(q, p.x);
  if (!pc || Math.max(...pc.keys()) !== 1) return undefined;
  const b = pc.get(0) ?? S.Zero;
  // polynomial coefficients are free of x
  const m = getOrThrow(pc, 1);
  const cbrt = (e: Expr) => pow(e, Rational.of(1, 3));
  const arg =
    m instanceof Rational && m.isPositive
      ? add(mul(-1, b, pow(cbrt(m), -2)), mul(-1, cbrt(m), p.x))
      : add(mul(-1, b, pow(cbrt(mul(-1, m)), -2)), mul(cbrt(mul(-1, m)), p.x));
  return [Eq(p.fx, add(mul(C(1), fn('airyai', [arg])), mul(C(2), fn('airybi', [arg]))))];
};

const bessel: Solver = (p) => {
  if (p.order !== 2) return undefined;
  const r = linearCoefficients(p.eq, p);
  if (!r || !isZero(getOrThrow(r, -1))) return undefined;
  const x = p.x;
  const a3 = getOrThrow(r, 2);
  // a3 = A*x**k
  const pa = polyCoefficients(expand(a3), x);
  if (pa?.size !== 1) return undefined;
  const [k, A] = first([...pa.entries()]);
  if (k === 0 || A.has(x)) return undefined;
  const norm = (e: Expr) => cancel(mul(e, pow(mul(A, pow(x, k - 2)), -1)));
  const b3 = norm(getOrThrow(r, 1));
  const c3 = expand(norm(getOrThrow(r, 0)));
  // b3 = c4*x
  const c4 = cancel(mul(b3, pow(x, -1)));
  if (c4.has(x)) return undefined;
  // c3 = alpha**2*x**(2*d) - n**2
  const terms = addTerms(c3);
  const dep = terms.filter((t) => t.has(x));
  const ind = add(...terms.filter((t) => !t.has(x)));
  if (dep.length !== 1) return undefined;
  const pd = polyCoefficients(first(dep), x);
  if (pd?.size !== 1) return undefined;
  const [e2, alpha2] = first([...pd.entries()]);
  // d may be a half integer (x**2*f'' + x*f' + (x - 4)*f: besselj(4, 2*sqrt(x)))
  const d = Rational.of(e2, 2);
  const alpha = sqrt(alpha2);
  const nsq = mul(-1, ind);
  const n = sqrt(add(nsq, mul(Rational.of(1, 4), pow(add(c4, -1), 2))));
  const argB = mul(alpha, pow(x, d), pow(d, -1));
  const nu = mul(n, pow(d, -1));
  const pre = pow(x, mul(Rational.of(1, 2), add(1, mul(-1, c4))));
  return [Eq(p.fx, mul(pre, add(mul(C(1), fn('besselj', [nu, argB])), mul(C(2), fn('bessely', [nu, argB])))))];
};

// ---------------------------------------------------------------------------
// homogeneous coefficients and linear coefficients (SymPy single.py)
// ---------------------------------------------------------------------------

/** d + e*f' of a first-order equation with f(x) replaced by y (SymPy's wilds match, collected with cancel). */
function deMatch(p: OdeProblem): { d: Expr; e: Expr; y: Dummy } | undefined {
  if (p.order !== 1) return undefined;
  const parts = firstOrderParts(expand(p.eq), p);
  if (!parts) return undefined;
  const y = new Dummy('y');
  const d = cancel(xreplace(parts[0], [[p.fx, y]]));
  // both parts are free of f' (firstOrderParts)
  const e = cancel(xreplace(parts[1], [[p.fx, y]]));
  return { d, e, y };
}

/** d and e are homogeneous of the same order in x and y (SymPy HomogeneousCoeff _verify). */
function sameHomogeneousOrder(d: Expr, e: Expr, x: Sym, y: Dummy): boolean {
  const od = homogeneousOrder(separateExpr(d), x, y);
  const oe = homogeneousOrder(separateExpr(e), x, y);
  return od !== undefined && oe !== undefined && od.key === oe.key;
}

/**
 * SymPy 1st_homogeneous_coeff_subs_dep_div_indep (u = y/x) or
 * _subs_indep_div_dep (u = x/y) before odesimp; the solution is shifted
 * back by (xarg, yarg) for linear coefficients.
 */
function homogeneousSolution(p: OdeProblem, m: { d: Expr; e: Expr; y: Dummy }, dep: boolean, xarg: Expr = S.Zero, yarg: Expr = S.Zero): Expr | undefined {
  const { d, e, y } = m;
  const x = p.x;
  const u1 = new Dummy('u1');
  const integrand = dep ? cancel(subs(mul(-1, e, pow(add(d, mul(u1, e)), -1)), [[x, 1], [y, u1]])) : simplify(subs(mul(-1, d, pow(add(e, mul(u1, d)), -1)), [[x, u1], [y, 1]]));
  if (integrand instanceof Special) return undefined;
  if (p.holdIntegrals && !isZero(integrand)) {
    const arg = dep ? mul(p.fx, pow(x, -1)) : mul(x, pow(p.fx, -1));
    return Eq(log(dep ? x : p.fx), add(C(1), new Integral([integrand, u1, arg])));
  }
  const I = integrate(integrand, u1);
  if (some(I, (t) => t instanceof Integral)) return undefined;
  const lhs = dep ? log(x) : log(p.fx);
  const arg = dep ? mul(p.fx, pow(x, -1)) : mul(x, pow(p.fx, -1));
  // SymPy combines the logs while the integral is still unevaluated, so log(C1) stays apart (constantsimp then makes it C1)
  let sol = Eq(lhs, add(subs(I, [[u1, arg]]), C(1)));
  if (!isZero(xarg) || !isZero(yarg)) {
    const u = new Dummy('u');
    sol = xreplace(sol, [[p.fx, u]]);
    sol = subs(sol, [[u, add(u, mul(-1, yarg))]]);
    sol = subs(sol, [[x, add(x, mul(-1, xarg))]]);
    sol = xreplace(sol, [[u, p.fx]]);
  }
  return sol;
}

/**
 * SymPy ode_sol_simplicity: solved for f(x) first, then shortest (the candidates are free of
 * Integrals: homogeneousSolution gives up on an unevaluated integral).
 */
function solSimplicity(sols: Expr[], fx: Expr): number {
  if (sols.every((s) => s instanceof Rel && s.lhs.key === fx.key && !s.rhs.has(fx))) return -2;
  return sols.map(String).join(', ').length;
}

/** SymPy HomogeneousCoeffBest: both substitutions, the simpler result (after odesimp). */
function homogeneousBest(p: OdeProblem, m: { d: Expr; e: Expr; y: Dummy }, xarg?: Expr, yarg?: Expr): Expr[] | undefined {
  const cands: Expr[][] = [];
  for (const [dep, hint] of [[false, '1st_homogeneous_coeff_subs_indep_div_dep'], [true, '1st_homogeneous_coeff_subs_dep_div_indep']] as const) {
    try {
      const raw = homogeneousSolution(p, m, dep, xarg, yarg);
      if (raw) {
        // Clearing denominators of the homogeneous substitution can introduce
        // constant roots (including the translated origin) that fail the ODE.
        const solutions = odesimp(p.eq, raw, p.fx, hint).filter((s) => !(s instanceof Rel && s.lhs.equals(p.fx) && !s.rhs.has(p.x)) || isZero(simplify(subFuncDoit(p.eq, p, s.rhs))));
        cands.push(solutions);
      }
    } catch {
      // this substitution fails; the other one may work
    }
  }
  if (!cands.length) return undefined;
  return cands.reduce((a, b) => (solSimplicity(b, p.fx) < solSimplicity(a, p.fx) ? b : a));
}

const homogeneousCoeffBest: Solver = (p) => {
  const m = deMatch(p);
  if (!m || !sameHomogeneousOrder(m.d, m.e, p.x, m.y)) return undefined;
  // SymPy HomogeneousCoeffBest._verify: d + u*e at (1, u) and e + u*d at (u, 1) are not zero; d/e is
  // homogeneous of order 0, so both vanish exactly when d/e = -y/x and the first test decides
  const u = new Dummy('u');
  if (isZero(simplify(subs(add(m.d, mul(u, m.e)), [[p.x, 1], [m.y, u]])))) return undefined;
  return homogeneousBest(p, m);
};

/** a*x + b*y + c with rational a, b, c (SymPy _linear_coeff_match abc). */
function linearABC(e: Expr, x: Sym, y: Expr): [Rational, Rational, Rational] | undefined {
  const pe = expand(e);
  const c = subs(pe, [[x, 0], [y, 0]]);
  const a = subs(diff(pe, x), [[y, 0]]);
  const b = subs(diff(pe, y), [[x, 0]]);
  if (!(a instanceof Rational && b instanceof Rational && c instanceof Rational)) return undefined;
  return isZero(expand(add(pe, mul(-1, add(mul(a, x), mul(b, y), c))))) ? [a, b, c] : undefined;
}

const linearCoefficientsSolver: Solver = (p) => {
  const m = deMatch(p);
  if (!m) return undefined;
  const x = p.x;
  const F = cancel(mul(m.d, pow(m.e, -1)));
  const [num, den] = fraction(F);
  const n1 = linearABC(num, x, m.y);
  const n2 = linearABC(den, x, m.y);
  if (!n1 || !n2) return undefined;
  const [a1, b1, c1] = n1;
  const [a2, b2, c2] = n2;
  const det = add(mul(a2, b1), mul(-1, a1, b2));
  if (isZero(det) || (isZero(c1) && isZero(c2))) return undefined;
  const xarg = mul(add(mul(b2, c1), mul(-1, b1, c2)), pow(det, -1));
  const yarg = mul(add(mul(a1, c2), mul(-1, a2, c1)), pow(det, -1));
  // d and e after x -> x + xarg, y -> y + yarg are homogeneous
  const shift = (t: Expr) => cancel(subs(t, [[x, add(x, xarg)], [m.y, add(m.y, yarg)]]));
  const sm = { d: shift(m.d), e: shift(m.e), y: m.y };
  if (!sameHomogeneousOrder(sm.d, sm.e, x, sm.y)) return undefined;
  return homogeneousBest(p, sm, xarg, yarg);
};

/** SymPy LieGroup: the Lie group method for first-order equations (solvers/liegroup.ts). */
const lieGroup: Solver = (p) => {
  // classify_ode decides the other hints without the (slow) Lie group method, which matches every first-order equation
  if (p.order !== 1 || matching) return undefined;
  return odeLieGroup(p.eq, p.fx, (eq, fx) => dsolveRaw(eq, fx), p.infs);
};

/** Hints whose solvers return solutions already simplified by odesimp. */
/** Energy conservation for y'' = F(y): (y')² = C1 + 2 Integral(F(y), y). */
const autonomousConserved: Solver = (p) => {
  if (p.order !== 2) return undefined;
  const acceleration = new Dummy('a'), u = new Dummy('u');
  const coefficients = polyCoefficients(xreplace(p.eq, [[D(p, 2), acceleration], [p.fx, u]]), acceleration);
  if (coefficients === undefined || Math.max(...coefficients.keys()) !== 1) return undefined;
  const force = cancel(mul(-1, coefficients.get(0) ?? S.Zero, pow(getOrThrow(coefficients, 1), -1)));
  if ((matching && isZero(force)) || force.has(p.x)) return undefined;
  if (matching) return [];
  const energy = add(C(1), expandMul(mul(2, integrate(force, u))));
  const quadrature = new Integral([pow(energy, Rational.of(-1, 2)), u, p.fx]);
  return [Eq(quadrature, add(C(2), p.x)), Eq(quadrature, add(C(2), mul(-1, p.x)))];
};

const PRESIMPLIFIED = new Set(['1st_homogeneous_coeff_best', 'linear_coefficients', '2nd_nonlinear_autonomous_conserved']);

// ---------------------------------------------------------------------------
// driver
// ---------------------------------------------------------------------------

// SymPy's dsolve takes the first matching solver in solver_map order (not allhints order)
const HINTS: [string, Solver][] = [
  ['factorable', factorable],
  ['nth_linear_constant_coeff_homogeneous', nthLinearConstHomogeneous],
  ['nth_linear_euler_eq_homogeneous', eulerHomogeneous],
  ['nth_linear_constant_coeff_undetermined_coefficients', undeterminedCoefficients],
  ['nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', eulerUndetermined],
  ['separable', separable],
  ['1st_exact', firstExact],
  ['1st_linear', firstLinear],
  ['Bernoulli', bernoulli],
  ['Riccati_special_minus2', riccatiSpecial],
  ['1st_homogeneous_coeff_best', homogeneousCoeffBest],
  ['almost_linear', almostLinear],
  ['linear_coefficients', linearCoefficientsSolver],
  ['1st_rational_riccati', rationalRiccati],
  ['separable_reduced', separableReduced],
  ['nth_linear_constant_coeff_variation_of_parameters', variationOfParameters],
  ['nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', eulerVariation],
  // SymPy reaches f'' + f'**2 = 0 through factorable/nth_order_reducible before Liouville
  ['nth_order_reducible', nthOrderReducible],
  ['Liouville', liouville],
  ['2nd_nonlinear_autonomous_conserved', autonomousConserved],
  ['2nd_linear_airy', airy],
  ['2nd_linear_bessel', bessel],
  ['nth_algebraic', nthAlgebraic],
  ['2nd_power_series_ordinary', secondPowerSeriesOrdinary],
  ['2nd_power_series_regular', secondPowerSeriesRegular],
  ['2nd_hypergeometric', gaussHypergeometric],
  // SymPy's solver_map ends with lie_group, which matches every first-order equation
  ['lie_group', lieGroup],
  // SymPy's default for a first-order equation is lie_group, which matches before: this one is used on request
  ['1st_power_series', firstPowerSeries],
];

/**
 * Hints whose match is decided without solving (variation of parameters needs
 * Wronskians and integrals, which can be expensive, e.g. with CRootOf roots).
 */
const MATCHERS = new Map<string, (p: OdeProblem) => boolean>([
  ['lie_group', (p) => p.order === 1],
  ['2nd_hypergeometric', (p) => gaussEquation(p) !== undefined],
  ['nth_linear_euler_eq_homogeneous', (p) => {
    const r = eulerMatch(p);
    return r !== undefined && isZero(getOrThrow(r, -1));
  }],
  ['nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', (p) => eulerUndeterminedMatch(p) !== undefined],
  ['nth_linear_constant_coeff_variation_of_parameters', (p) => {
    const r = constantCoeffMatch(p);
    return r !== undefined && !isZero(getOrThrow(r, -1));
  }],
  ['nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', (p) => {
    const r = eulerMatch(p);
    return r !== undefined && !isZero(getOrThrow(r, -1));
  }],
]);

/** The hints with a solver here that match the equation (solver order). */
function solverHints(original: OdeProblem, preprocessed: OdeProblem): string[] {
  matching = true;
  try {
    return HINTS.filter(([h, s]) => {
      try {
        const p = h.startsWith('nth_linear_constant_coeff') ? original : preprocessed;
        const m = MATCHERS.get(h);
        if (m) return m(p);
        return s(p) !== undefined;
      } catch {
        return false;
      }
    }).map(([h]) => h);
  } finally {
    matching = false;
  }
}

function toZeroForm(e: Expr): Expr {
  return e instanceof Rel && e.op === 'Eq' ? add(e.lhs, mul(-1, e.rhs)) : e;
}

/** Solve with the first matching hint (no solution: []); the solutions are post-processed with odesimp. */
export function dsolveRaw(eqIn: Expr, fx: UndefFn, hint?: string, infs?: { xi: ExprLike; eta: ExprLike }, series?: OdeProblem['series'], simplifyIntegrands = true): Expr[] {
  const eq = toZeroForm(eqIn);
  const p: OdeProblem = { eq, fx, x: independentVariable(fx), order: orderOf(eq, fx), simplifyIntegrands, ...(infs ? { infs } : {}), ...(series ? { series } : {}) };
  if (p.order === 0) return [];
  if (hint === 'best') {
    let best: Expr[] = [];
    let score = Infinity;
    for (const [h] of HINTS) {
      const solutions = dsolveRaw(eq, fx, h, infs);
      if (!solutions.length) continue;
      const rank = odeSolSimplicity(solutions.length === 1 ? first(solutions) : solutions, fx);
      const value = typeof rank === 'number' ? rank : Infinity;
      if (!best.length || value < score) { best = solutions; score = value; }
      if (score === -2) break;
    }
    return best;
  }
  if (hint && hint !== 'default' && !ALL_HINTS.includes(hint)) throw new RangeError(`Hint not recognized: ${hint}`);
  const base = hint?.replace(/_Integral$/, '') ?? 'default';
  p.holdIntegrals = hint?.endsWith('_Integral') === true;
  if (base === '1st_homogeneous_coeff_subs_indep_div_dep' || base === '1st_homogeneous_coeff_subs_dep_div_indep') {
    const match = deMatch(p);
    if (!match || !sameHomogeneousOrder(match.d, match.e, p.x, match.y)) return [];
    const sol = homogeneousSolution(p, match, base.endsWith('subs_dep_div_indep'));
    if (!sol) return [];
    return p.holdIntegrals && some(sol, (e) => e instanceof Integral) ? [sol] : odesimp(eq, sol, fx, base);
  }
  if (p.holdIntegrals && !['separable', 'separable_reduced', '1st_exact', '1st_linear', 'Bernoulli', 'nth_algebraic',
    'nth_linear_constant_coeff_variation_of_parameters', '2nd_hypergeometric'].includes(base)) return [];
  for (const [h, s] of HINTS) {
    if (base !== 'default' && h !== base) continue;
    if ((!hint || hint === 'default') && h === '1st_power_series') continue;
    let raw: Expr[] | undefined;
    try {
      raw = s(p);
      if (raw === undefined && base === 'Bernoulli') raw = firstLinear(p);
    } catch {
      raw = undefined;
    }
    if (!raw) continue;
    // like SymPy, a failure of odesimp is not caught
    const out: Expr[] = [];
    if (p.holdIntegrals || PRESIMPLIFIED.has(h) || (series && !isZero(series.point) && h === '1st_power_series')) out.push(...raw);
    else for (const r of raw) out.push(...odesimp(eq, r, fx, h));
    return out;
  }
  return [];
}


// ---- SymPy classify_ode -------------------------------------------------------------

/** SymPy allhints, the order in which classify_ode reports the matching hints. */
const ALL_HINTS = [
  'factorable', 'nth_algebraic', 'separable', '1st_exact', '1st_linear', 'Bernoulli', '1st_rational_riccati', 'Riccati_special_minus2',
  '1st_homogeneous_coeff_best', '1st_homogeneous_coeff_subs_indep_div_dep', '1st_homogeneous_coeff_subs_dep_div_indep', 'almost_linear',
  'linear_coefficients', 'separable_reduced', '1st_power_series', 'lie_group', 'nth_linear_constant_coeff_homogeneous',
  'nth_linear_euler_eq_homogeneous', 'nth_linear_constant_coeff_undetermined_coefficients',
  'nth_linear_euler_eq_nonhomogeneous_undetermined_coefficients', 'nth_linear_constant_coeff_variation_of_parameters',
  'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters', 'Liouville', '2nd_linear_airy', '2nd_linear_bessel', '2nd_hypergeometric',
  '2nd_hypergeometric_Integral', 'nth_order_reducible', '2nd_power_series_ordinary', '2nd_power_series_regular', 'nth_algebraic_Integral',
  'separable_Integral', '1st_exact_Integral', '1st_linear_Integral', 'Bernoulli_Integral', '1st_homogeneous_coeff_subs_indep_div_dep_Integral',
  '1st_homogeneous_coeff_subs_dep_div_indep_Integral', 'almost_linear_Integral', 'linear_coefficients_Integral', 'separable_reduced_Integral',
  'nth_linear_constant_coeff_variation_of_parameters_Integral', 'nth_linear_euler_eq_nonhomogeneous_variation_of_parameters_Integral',
  'Liouville_Integral', '2nd_nonlinear_autonomous_conserved', '2nd_nonlinear_autonomous_conserved_Integral',
];

/** d + e*f'(x) = eq (first order): [d, e] with f(x) replaced by y, or undefined. */
function firstOrderDE(p: OdeProblem, y: Sym): [Expr, Expr] | undefined {
  if (p.order !== 1) return undefined;
  const df = new Derivative([p.fx, p.x, S.One]);
  const ex = expandMul(p.eq);
  const terms = addTerms(ex);
  const e: Expr[] = [];
  const d: Expr[] = [];
  for (const t of terms) {
    if (!t.has(df)) d.push(t);
    else {
      const c = mul(t, pow(df, -1));
      if (c.has(df)) return undefined;
      e.push(c);
    }
  }
  const rep = (u: Expr) => xreplace(u, [[p.fx, y]]);
  return [rep(add(...d)), rep(add(...e))];
}

/** Extra matchers for the hints classify_ode reports without a solver here. */
function classifyExtra(p: OdeProblem): Set<string> {
  const out = new Set<string>();
  const x = p.x;
  const y = new Sym('y_cls');
  const df = new Derivative([p.fx, x, S.One]);
  // factorable (SymPy Factorable._matches): several factors, or solvable for f' with a different equation
  try {
    const [n] = fraction(together(p.eq));
    const fac = factor(n);
    const factors = mulFactors(fac);
    const withF = factors.filter((u) => u.has(p.fx));
    // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- the tuple type is needed by tsc
    const bases = factors.filter((u) => u.args.length).map((u) => (u instanceof Pow && u.exp instanceof Rational ? [u.base, Number(u.exp.p)] : [u, 1]) as [Expr, number]);
    if ((bases.length > 1 || (bases[0] && bases[0][1] > 1)) && withF.length) out.add('factorable');
    else {
      const t = new Dummy('df');
      const roots = solve(xreplace(n, [[df, t]]), t);
      if (roots.length && !(roots.length === 1 && add(df, mul(-1, first(roots))).key === p.eq.key)) out.add('factorable');
    }
  } catch {
    // not decided
  }
  const ps = powerSeriesMatch(p);
  if (ps) out.add(`2nd_power_series_${ps.kind}`);
  const de = firstOrderDE(p, y);
  if (de) {
    const [d, e] = de;
    // Bernoulli: f' + P*f - Q*f**n (linear equations included)
    const rest = expandMul(cancel(mul(d, pow(e, -1))));
    const exps = new Set<string>();
    let bern = !isZeroE(e);
    for (const t of addTerms(rest)) {
      const fs = mulFactors(t);
      const yf = fs.filter((u) => u.has(y));
      if (yf.length > 1) bern = false;
      else if (yf.length === 1) {
        const u = first(yf);
        if (u.key === y.key) exps.add('1');
        else if (u instanceof Pow && u.base.key === y.key && !u.exp.has(x) && !u.exp.has(y)) exps.add(u.exp.key);
        else bern = false;
      } else exps.add('0');
    }
    if (bern && [...exps].filter((k) => k !== '1').length <= 1) out.add('Bernoulli');
    // homogeneous coefficients: d and e homogeneous of the same order
    try {
      const od = homogeneousOrder(separateExpr(d), x, y);
      const oe = homogeneousOrder(separateExpr(e), x, y);
      if (od !== undefined && oe !== undefined && od.key === oe.key) {
        const u = new Sym('u_cls');
        const indep = !isZeroE(simplify(xreplace(add(e, mul(u, d)), [[x, u], [y, S.One]])));
        const dep = !isZeroE(simplify(xreplace(add(d, mul(u, e)), [[x, S.One], [y, u]])));
        if (indep) out.add('1st_homogeneous_coeff_subs_indep_div_dep');
        if (dep) out.add('1st_homogeneous_coeff_subs_dep_div_indep');
        if (indep && dep) out.add('1st_homogeneous_coeff_best');
      }
    } catch {
      // not homogeneous
    }
    // 1st_power_series: d/e and its x-derivative finite at x = 0, f(0) = C1
    try {
      const C1 = new Sym('C1');
      const check = cancel(mul(d, pow(e, -1)));
      const bad = (v: Expr): boolean => v instanceof Special || v.args.some(bad);
      const c1 = xreplace(check, [[x, S.Zero], [y, C1]]);
      const c2 = xreplace(diff(c1, x), [[x, S.Zero], [y, C1]]);
      if (!bad(c1) && !bad(c2)) out.add('1st_power_series');
    } catch {
      // not decided
    }
    out.add('lie_group');
  }
  return out;
}

/**
 * Lists the solution hints that match an ordinary differential equation in solver preference
 * order, including the applicable `_Integral` variants.
 *
 * @see SymPy `sympy.solvers.ode.ode.classify_ode`
 */
export function classifyOde(eqIn: ExprLike, fx: UndefFn): string[] {
  const eq = toZeroForm(sympify(eqIn));
  const p: OdeProblem = { eq, fx, x: independentVariable(fx), order: orderOf(eq, fx) };
  const preprocessed = eq instanceof Pow && isPositive(eq.exp) === true ? eq.base : eq;
  const reduced = { ...p, eq: preprocessed };
  const matched = new Set(solverHints(p, reduced).filter((h) => h !== 'factorable'));
  for (const h of classifyExtra(reduced)) matched.add(h);
  if (!preprocessed.equals(eq)) matched.add('factorable');
  for (const h of [...matched]) if (ALL_HINTS.includes(`${h}_Integral`)) matched.add(`${h}_Integral`);
  return ALL_HINTS.filter((h) => matched.has(h));
}

/** The hints that SymPy's all_Integral leaves out. */
const NO_INTEGRAL_FORM = new Set(['1st_homogeneous_coeff_best', '1st_power_series', 'lie_group', '2nd_power_series_ordinary', '2nd_power_series_regular']);

/**
 * Applies every matching ODE solution hint and returns the results by hint, together with the
 * simplest solution, its hint, the default hint, and the equation's order.
 *
 * @see SymPy `sympy.solvers.ode.ode.dsolve`
 */
export function allOdeHints(eq: Expr, fx: UndefFn, integral = false): Map<string, Expr | Expr[] | string | number | typeof Unsolved> {
  const hints = classifyOde(eq, fx);
  // SymPy all_Integral: the _Integral form of a hint that has one, and no hint whose solution is never an integral
  const applied = integral ? hints.filter((h) => !hints.includes(`${h}_Integral`) && !NO_INTEGRAL_FORM.has(h)) : hints;
  const results = new Map<string, Expr | Expr[] | string | number | typeof Unsolved>();
  let best: Expr | Expr[] | typeof Unsolved = Unsolved;
  let bestHint = '';
  let score = Infinity;
  for (const hint of applied) {
    const solutions = dsolveRaw(eq, fx, hint);
    if (!solutions.length) {
      results.set(hint, Unsolved);
      continue;
    }
    const value = solutions.length === 1 ? first(solutions) : solutions;
    results.set(hint, value);
    const rank = odeSolSimplicity(value, fx, false);
    const numeric = typeof rank === 'number' ? rank : Infinity;
    if (!bestHint || numeric < score) {
      best = value;
      bestHint = hint;
      score = numeric;
    }
  }
  if (!bestHint) throw new NotImplementedError('dsolve: no matching methods returned a solution');
  results.set('best', best);
  results.set('best_hint', bestHint);
  results.set('default', first(hints));
  results.set('order', orderOf(eq, fx));
  return results;
}
