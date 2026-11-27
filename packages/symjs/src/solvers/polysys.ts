// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file Factoring of polynomial systems (port of SymPy
 * solvers/polysys.py factor_system and factor_system_cond).
 */

import { NoMatch, NoMatchResult } from '../core/truth';
import { NotImplementedError, SolveFailed } from '../core/errors';
import type { ExprLike } from '../core/nodes';
import { Sym } from '../core/nodes';
import { Dummy, Expr, Pow, Rational, S } from '../core/nodes';
import { add, mul, pow, sympify } from '../core/ops';
import { freeSymbols, xreplace } from '../core/traverse';
import { at, cast, defined, expectType, first, getOrThrow, last } from '../core/guard';
import { groebner } from '../polys/groebner';
import { Tuple } from '../core/containers';
import { roots } from '../polys/poly';
import { UnsolvableFactorError } from '../polys/polyerrors';
import { compareKeys, sortKey } from '../printing/sortkey';
import type { PolyConstructionOptions } from '../polys/sympoly';
import { Poly, factorListExpr, sortGens } from '../polys/sympoly';
import { PolynomialRing } from '../polys/domains';
import { Options, preprocessDomain } from '../polys/polyoptions';
import { expand } from '../simplify/expand';
import { radsimp } from '../simplify/sqrtdenest';
import { Eq } from '../core/logic';
import { and, or } from '../core/boolalg';
import { isSym, splitVariadic, type Variadic } from '../core/variadic';

type Factor = { expr: Expr; ground: boolean };

/**
 * Splits each equation into irreducible factors and return the minimal
 * systems (one factor from every equation) whose common zeros give all
 * solutions of the original system, like SymPy factor_system_cond. Systems
 * may contain conditions that involve only the parameters.
 *
 * @param eqs - List of expressions to be factored.
 * @param gens - Generator(s) of the polynomial ring.
 * @param opts - The poly construction settings.
 * @returns The simultaneous factor systems, one list per alternative.
 * @see SymPy `sympy.solvers.polysys.factor_system_cond`
 * @example
 * ```ts
 * import { ex, factorSystemCond } from '@symjs/symjs';
 * factorSystemCond([ex`x**2 - 4`, ex`a*y`, ex`b`], [ex`x`, ex`y`]); // => [[x + 2, y, b], [x - 2, y, b], [x + 2, a, b], [x - 2, a, b]]
 * ```
 */
export function factorSystemCond(eqs: readonly ExprLike[], gens: readonly Expr[] = [], opts: PolyConstructionOptions = {}): Expr[][] {
  return factorSystemRaw(eqs, gens, opts).map((s) => s.map((f) => f.expr));
}

/**
 * Like factorSystemCond but generic systems only (those
 * that need a condition on the parameters alone are dropped).
 *
 * @param eqs - List of expressions to be factored.
 * @param gens - Generator(s) of the polynomial ring.
 * @param opts - The poly construction settings.
 * @returns The simultaneous factor systems, one list per alternative.
 * @see SymPy `sympy.solvers.polysys.factor_system`
 * @example
 * ```ts
 * import { ex, factorSystem } from '@symjs/symjs';
 * factorSystem([ex`x`, 1]); // => []
 * ```
 */
export function factorSystem(eqs: readonly ExprLike[], gens: readonly Expr[] = [], opts: PolyConstructionOptions = {}): Expr[][] {
  return factorSystemRaw(eqs, gens, opts)
    .filter((s) => !s.some((f) => f.ground))
    .map((s) => s.map((f) => f.expr));
}

/**
 * Boolean description of every branch of a factored polynomial system.
 *
 * @param eqs - List of expressions to be factored.
 * @param gens - Generator(s) of the polynomial ring.
 * @returns A Boolean formula describing the union of the factored systems.
 * @see SymPy `sympy.solvers.polysys.factor_system_bool`
 * @example
 * ```ts
 * import { ex, factorSystemBool } from '@symjs/symjs';
 * factorSystemBool([ex`x**2 - 1`]); // => Eq(x - 1, 0) | Eq(x + 1, 0)
 * ```
 */
export function factorSystemBool(eqs: readonly ExprLike[], gens: readonly Expr[] = []): Expr {
  return or(...factorSystemCond(eqs, gens).map((system) => and(...system.map((e) => Eq(e, 0)))));
}

/**
 * Factor a polynomial system while preserving its generators and coefficient domain.
 *
 * @param polys - A list of Poly instances to be factored.
 * @returns The simultaneous factor systems, one list per alternative.
 * @throws TypeError when the polynomials have different generators or coefficient domains.
 * @see SymPy `sympy.solvers.polysys.factor_system_poly`
 * @example
 * ```ts
 * import { Poly, ex, factorSystemPoly, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * factorSystemPoly([Poly.from(ex`x**2 - 1`, [x])]).map(system => system.map(poly => poly.asExpr())); // => [[x + 1], [x - 1]]
 * ```
 */
export function factorSystemPoly(polys: readonly Poly[]): Poly[][] {
  if (!polys.length) return [[]];
  const p = first(polys);
  if (polys.some((q) => q.domain !== p.domain || q.gens.map((g) => g.key).join() !== p.gens.map((g) => g.key).join())) throw new TypeError('factorSystemPoly: polynomials must have the same generators and domain');
  return factorSystemCond(polys.map((q) => q.asExpr()), p.gens, { domain: p.domain }).map((s) => s.map((e) => Poly.from(e, p.gens, { domain: p.domain })));
}

/**
 * Solves polynomial equations in the specified generator order.
 *
 * @param opts - Set strict to require all roots to be expressible in radicals.
 *
 * @param polys - Listing all the polynomial equations that are needed to be solved.
 * @param gens - The ordered polynomial generators.
 * @returns The solution tuples in generator order.
 * @see SymPy `sympy.solvers.polysys.solve_generic`
 * @example
 * ```ts
 * import { Poly, ex, solveGeneric, symbols } from '@symjs/symjs';
 *
 * const [x] = symbols('x');
 * solveGeneric([Poly.from(ex`x**2 - 1`, [x])], [x]); // => [[-1], [1]]
 * ```
 */
export function solveGeneric(polys: readonly (Poly | ExprLike)[], gens: readonly Sym[] | ReadonlyMap<string, unknown>, opts: { strict?: boolean } = {}): Expr[][] {
  const expressions = polys.map((p) => p instanceof Poly ? p.asExpr() : sympify(p));
  if (!('get' in gens)) return solvePolySystem(expressions, gens, opts);
  const options = new Options(null, gens);
  const variables = options.gens.map((g) => cast(g, Sym));
  const domain = options.domain;
  const system = domain ? expressions.map((e) => Poly.from(e, variables, { domain }).asExpr()) : expressions;
  return solvePolySystem(system, variables, opts);
}

/**
 * Solves two polynomials of degree at most two in each of two generators.
 *
 * @param f - The first polynomial of the system.
 * @param g - The second polynomial of the system.
 * @param gens - The ordered polynomial generators.
 * @returns The solution tuples in generator order.
 * @throws RangeError when the input does not consist of two biquadratics in two generators.
 * @throws SolveFailed when the system does not have finitely many solutions given by a Groebner basis of two polynomials.
 * @see SymPy `sympy.solvers.polysys.solve_biquadratic`
 * @example
 * ```ts
 * import { Poly, ex, solveBiquadratic, symbols } from '@symjs/symjs';
 *
 * const [x, y] = symbols('x y');
 * solveBiquadratic(Poly.from(ex`x**2 - 1`, [x, y]), Poly.from(ex`y**2 - 1`, [x, y]), [x, y]); // => [[-1, -1], [-1, 1], [1, -1], [1, 1]]
 * ```
 */
export function solveBiquadratic(f: Poly, g: Poly, gens: readonly Sym[]): Expr[][] {
  if (gens.length !== 2 || [f, g].some((p) => gens.some((x) => Poly.from(p.asExpr(), gens).degree(x) > 2))) throw new RangeError('solveBiquadratic: two generators and biquadratic polynomials required');
  const basis = [...groebner([f.asExpr(), g.asExpr()], [...gens]).exprs].map((e) => Poly.from(e, gens));
  if (basis.length === 1 && first(basis).isGround) return [];
  if (basis.length !== 2) throw new SolveFailed('solveBiquadratic: the Groebner basis does not have two polynomials');
  if (!first(basis).gcd(last(basis)).isGround) throw new SolveFailed('solveBiquadratic: the system is not zero-dimensional');
  // SymPy 1.14's low-level routine can mix Poly.gens with opt.gens and return
  // tuples that do not satisfy either equation. Rebuild by expression in gens.
  return solveGeneric([f, g], gens);
}

function factorSystemRaw(eqsIn: readonly ExprLike[], gensIn: readonly Expr[], opts: PolyConstructionOptions): Factor[][] {
  const eqs = eqsIn.map((e) => expand(sympify(e)));
  const inferred = gensIn.length ? gensIn : sortGens([...new Map(eqs.flatMap((e) => Poly.from(e).gens).map((g) => [g.key, g])).values()]);
  if (inferred.some((g) => !(g instanceof Sym))) {
    const replacements = inferred.map((g, i): [Expr, Expr] => [g, new Dummy(`g${i}`)]);
    const back = replacements.map(([g, d]): [Expr, Expr] => [d, g]);
    return factorSystemRaw(eqs.map((e) => xreplace(e, replacements)), replacements.map(([, d]) => d), opts).map((system) => system.map((f) => ({ ...f, expr: xreplace(f.expr, back) })));
  }
  const all = new Map<string, Sym>();
  for (const e of eqs) for (const s of [...freeSymbols(e)].filter((s) => s instanceof Sym)) all.set(s.key, s);
  // sortGens returns the same Sym instances, looked up again by key to keep their type
  const sortSyms = (xs: Sym[]): Sym[] => sortGens(xs).map((g) => getOrThrow(all, g.key));
  const gens: readonly Expr[] = gensIn.length ? gensIn : sortSyms([...all.values()]);
  const genKeys = new Set(gens.map((g) => g.key));
  if (!gens.length) return eqs.every((e) => e instanceof Rational && e.isZero) ? [[]] : [];
  const vars = [...gens, ...sortSyms([...all.values()].filter((s) => !genKeys.has(s.key)))];
  const hasGen = (e: Expr) => [...freeSymbols(e)].filter((s) => s instanceof Sym).some((s) => genKeys.has(s.key));
  let domain = opts.domain === undefined ? undefined : preprocessDomain(opts.domain);
  // Coefficient-ring generators already promoted to polynomial variables must be removed from the ground domain.
  while (domain instanceof PolynomialRing && domain.symbols.some((s) => vars.some((v) => v.key === s.key))) domain = domain.dom;
  const factorOptions = domain === undefined ? opts : { ...opts, domain };

  const factorSets: Factor[][] = [];
  for (const e of eqs) {
    if (e instanceof Rational && e.isZero) continue;
    const fs: [Expr, unknown][] = Object.keys(factorOptions).length ? Poly.from(e, vars, factorOptions).factorList()[1].map(([p, k]) => [p.asExpr(), k]) : factorListExpr(e, vars)[1];
    const genFactors = fs.filter(([f]) => hasGen(f)).map(([f]) => ({ expr: f, ground: false }));
    const params = fs.filter(([f]) => !hasGen(f)).map(([f]) => f);
    if (!params.length) {
      if (!genFactors.length) return [];
      factorSets.push(genFactors);
    } else {
      factorSets.push([...genFactors, { expr: mul(...params), ground: true }]);
    }
  }
  if (!factorSets.length) return [[]];
  const systems = combineFactorSets(factorSets);
  // the coefficients are polynomials in the generators of the coefficient domain (SymPy ZZ[a, sqrt(a), ...])
  const coeffGens = new Map<string, Expr>();
  for (const f of systems.flat()) for (const c of Poly.from(f.expr, gens).coeffs()) for (const g of Poly.from(c).gens) coeffGens.set(g.key, g);
  const params = sortGens([...coeffGens.values()]);
  const sorted = systems.map((s) => [...s].sort((a, b) => -cmpKey(polyKey(a, gens), polyKey(b, gens), params)));
  return sorted.sort((a, b) => -cmpSysKey(a.map((f) => polyKey(f, gens)), b.map((f) => polyKey(f, gens)), params));
}

/** SymPy _factor_sets: minimal sets hitting every factor list. */
function combineFactorSets(sets: Factor[][]): Factor[][] {
  const result = new Map<string, Factor[]>();
  const has = (s: Factor[], f: Factor) => s.some((g) => g.expr.key === f.expr.key);
  const visit = (remaining: Factor[][], current: Factor[]) => {
    if (!remaining.length) {
      const sorted = [...current].sort((a, b) => (a.expr.key < b.expr.key ? -1 : 1));
      result.set(sorted.map((f) => f.expr.key).join('|'), sorted);
      return;
    }
    const next = remaining.reduce((m, s) => (s.length < m.length ? s : m));
    const rest = remaining.filter((s) => s !== next);
    // the sets containing a chosen factor are dropped, so f is never in current yet
    for (const f of next) visit(rest.filter((s) => !has(s, f)), [...current, f]);
  };
  visit(sets, []);
  const all = [...result.values()];
  const isProperSuperset = (a: Factor[], b: Factor[]) => a.length > b.length && b.every((f) => has(a, f));
  return all.filter((s1) => !all.some((s2) => isProperSuperset(s1, s2)));
}

/** A dense recursive representation (SymPy DMP.to_list): coefficients at the innermost level. */
type Dense = Expr | Dense[];
type Key = [number[], Dense];

/** SymPy dmp_zero(u): the zero polynomial at level u. */
const dmpZero = (u: number): Dense[] => (u === 0 ? [] : [dmpZero(u - 1)]);

/** The dense list of the terms at level u (u + 1 generators left), like SymPy's DMP rep. */
function dense(terms: [number[], Expr][], u: number): Dense[] {
  const d = Math.max(...terms.map(([m]) => first(m)));
  const out: Dense[] = [];
  for (let k = d; k >= 0; k--) {
    const sub = terms.filter(([m]) => first(m) === k).map(([m, c]): [number[], Expr] => [m.slice(1), c]);
    if (u === 0) out.push(sub.length ? at(sub, 0)[1] : Rational.of(0));
    else out.push(sub.length ? dense(sub, u - 1) : dmpZero(u - 1));
  }
  return out;
}

/** SymPy _poly_sort_key: (degree_list, dense representation). */
function polyKey(f: Factor, gens: readonly Expr[]): Key {
  const p = Poly.from(f.expr, gens);
  return [p.degreeList(), dense(p.terms(), gens.length - 1)];
}

/** Python ordering of sequences: elementwise, then by length. */
function cmpSeq<T>(a: readonly T[], b: readonly T[], cmp: (u: T, v: T) => number): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = cmp(at(a, i), at(b, i));
    if (c) return c;
  }
  return a.length - b.length;
}

const cmpNums = (a: readonly number[], b: readonly number[]): number => cmpSeq(a, b, (u, v) => u - v);

/** Python ordering of numbers (exact for rationals). */
function cmpNumber(a: Expr, b: Expr): number {
  if (a instanceof Rational && b instanceof Rational) {
    const d = a.p * b.q - b.p * a.q;
    return d === 0n ? 0 : d < 0n ? -1 : 1;
  }
  return Math.sign(a.toComplex().re - b.toComplex().re);
}

/**
 * Python ordering of coefficients: numbers by value; with generators in the
 * coefficient domain, the coefficients are polynomials in them, ordered like
 * SymPy PolyElement.sort_key (the number of terms, then the terms in lex order).
 */
function cmpCoeff(a: Expr, b: Expr, params: readonly Expr[]): number {
  if (!params.length) return cmpNumber(a, b);
  const terms = (c: Expr) => {
    const p = Poly.from(c, params);
    return p.isZero ? [] : p.terms();
  };
  const [ta, tb] = [terms(a), terms(b)];
  return ta.length - tb.length || cmpSeq(ta, tb, ([ma, ca], [mb, cb]) => cmpNums(ma, mb) || cmpNumber(ca, cb));
}

const isDenseList = (v: unknown): v is Dense[] => Array.isArray(v);

/** Python ordering of (nested) lists. */
function cmpDense(a: Dense, b: Dense, params: readonly Expr[]): number {
  // the keys of one system share the generators, so both are lists or both are coefficients
  if (!Array.isArray(a)) return cmpCoeff(a, cast(b, Expr, 'coefficient'), params);
  return cmpSeq<Dense>(a, expectType(b, isDenseList, 'dense list'), (u, v) => cmpDense(u, v, params));
}

/** SymPy _poly_sort_key order. */
const cmpKey = (a: Key, b: Key, params: readonly Expr[]): number => cmpNums(a[0], b[0]) || cmpDense(a[1], b[1], params);

/** SymPy _sys_sort_key: the degree lists of all members first, then the representations. */
const cmpSysKey = (a: Key[], b: Key[], params: readonly Expr[]): number =>
  cmpSeq(a, b, (u, v) => cmpNums(u[0], v[0])) || cmpSeq(a, b, (u, v) => cmpDense(u[1], v[1], params));

/**
 * Solves a zero-dimensional polynomial system with a lexicographic Gröbner
 * basis. Solutions are tuples in
 * the order of `gens`, sorted like SymPy (default_sort_key). Throws for
 * systems that are not zero-dimensional.
 *
 * @remarks SymPy returns `[(0, 0), (2, -sqrt(2)), (2, sqrt(2))]`.
 *
 * @param eqs - The equations to solve simultaneously.
 * @param gens - Generators of the equations in seq for which we want the solutions.
 * @param opts - `distinguishInconsistent` distinguishes inconsistency, `rationalOnly` restricts roots to rationals, `strict` controls strict.
 * @returns The polynomial solution tuples, with inconsistency distinguished when requested.
 * @see SymPy `sympy.solvers.polysys.solve_poly_system`
 * @example
 * ```ts
 * import { ex, solvePolySystem, symbols } from '@symjs/symjs';
 *
 * const [x, y] = symbols('x y');
 * solvePolySystem([ex`x*y - 2*y`, ex`-x**2 + 2*y**2`], [x, y]); // => [[0, 0], [2, -sqrt(2)], [2, sqrt(2)]]
 * ```
 */
export function solvePolySystem(eqs: readonly ExprLike[], gens: readonly Sym[], opts: { distinguishInconsistent: true; rationalOnly?: boolean; strict?: boolean }): Expr[][] | NoMatchResult;
/**
 * Solves a zero-dimensional polynomial system with a lexicographic Gröbner
 * basis. Solutions are tuples in
 * the order of `gens`, sorted like SymPy (default_sort_key). Throws for
 * systems that are not zero-dimensional.
 *
 * @param eqs - The equations to solve simultaneously.
 * @param gens - Generators of the equations in seq for which we want the solutions.
 * @param opts - `rationalOnly` restricts roots to rationals, `strict` controls strict.
 * @returns The polynomial solution tuples, with inconsistency distinguished when requested.
 * @see SymPy `sympy.solvers.polysys.solve_poly_system`
 */
export function solvePolySystem(eqs: readonly ExprLike[], gens: readonly Sym[], opts?: { rationalOnly?: boolean; strict?: boolean }): Expr[][];
/**
 * Solves a zero-dimensional polynomial system with a lexicographic Gröbner
 * basis. Solutions are tuples in
 * the order of `gens`, sorted like SymPy (default_sort_key). Throws for
 * systems that are not zero-dimensional.
 *
 * @param eqs - The equations to solve simultaneously.
 * @param gens - Generators of the equations in seq for which we want the solutions.
 * @param opts - `distinguishInconsistent` distinguishes inconsistency, `rationalOnly` restricts roots to rationals, `strict` controls strict.
 * @returns The polynomial solution tuples, with inconsistency distinguished when requested.
 * @see SymPy `sympy.solvers.polysys.solve_poly_system`
 */
/**
 * Solves a system of polynomial equations, with the generators as separate arguments (SymPy
 * `solve_poly_system(seq, *gens)`).
 *
 * @param eqs - The equations to solve simultaneously.
 * @param gens - Generators of the equations in seq for which we want the solutions.
 * @returns The solution tuples in generator order.
 * @see SymPy `sympy.solvers.polysys.solve_poly_system`
 */
export function solvePolySystem(eqs: readonly ExprLike[], ...gens: Sym[]): Expr[][];
export function solvePolySystem(eqs: readonly ExprLike[], ...args: Variadic<Sym, { distinguishInconsistent?: boolean; rationalOnly?: boolean; strict?: boolean }>): Expr[][] | NoMatchResult {
  const [gens, opts = {}] = splitVariadic(args, isSym);
  const system = eqs.map((e) => expand(sympify(e))).filter((e) => !(e instanceof Rational && e.isZero));
  const sols = solveReduced(system, gens, opts.rationalOnly ?? false, opts.strict ?? false, true);
  if (sols instanceof NoMatchResult) return opts.distinguishInconsistent ? sols : [];
  return sols.sort((a, b) => cmpSeq(a, b, (u, v) => compareKeys(sortKey(u), sortKey(v))));
}

/** Roots expressible in radicals, with optional completeness enforcement. */
function radicalRoots(f: Expr, x: Sym, strict: boolean): Expr[] {
  const result = roots(f, x, { skipQuintic: true });
  if (strict && result.length < Poly.from(f, [x]).degree()) throw new UnsolvableFactorError('solvePolySystem: not all roots are expressible in radicals');
  return result;
}

function solveReduced(system: Expr[], gens: readonly Sym[], rationalOnly: boolean, strict: boolean): Expr[][];
function solveReduced(system: Expr[], gens: readonly Sym[], rationalOnly: boolean, strict: boolean, entry: true): Expr[][] | NoMatchResult;
function solveReduced(system: Expr[], gens: readonly Sym[], rationalOnly: boolean, strict: boolean, entry = false): Expr[][] | NoMatchResult {
  // no equation left to determine the generators: they are free
  if (!system.length) throw new NotImplementedError('solve_poly_system: only zero-dimensional systems are supported');
  const gen = at(gens, -1);
  const distinctRoots = (f: Expr): Expr[] => {
    const seen = new Map<string, Expr>();
    for (const r of radicalRoots(f, gen, strict)) if (!rationalOnly || r instanceof Rational) seen.set(r.key, r);
    return [...seen.values()];
  };
  if (system.length === 1 && gens.length === 1) return distinctRoots(at(system, 0)).map((z) => [z]);
  if (gens.length === 1) {
    // common roots (works for algebraic coefficients, unlike the Gröbner basis over QQ)
    const [lowest, ...others] = [...system].sort((a, b) => Poly.from(a, [gen]).degree() - Poly.from(b, [gen]).degree());
    return distinctRoots(defined(lowest, 'equation'))
      .filter((z) => others.every((o) => expand(xreplace(o, [[gen, z]])).equals(Rational.of(0))))
      .map((z) => [z]);
  }
  // the Gröbner basis is computed over QQ: algebraic coefficients need a triangular system
  if (system.some(hasIrrational)) {
    try {
      return backSubstitute(system, gens, rationalOnly, strict);
    } catch {
      const ext = algebraicExtension(system, gens, rationalOnly, strict);
      if (ext) return ext;
      // pi, E, ... in the coefficients: the Gröbner basis over their polynomial ring (SymPy ZZ[pi])
    }
  }
  const basis = [...groebner(system, [...gens], 'lex').exprs];
  if (basis.length === 1 && basis[0] instanceof Rational) return entry ? NoMatch : [];
  const others = new Set(gens.slice(0, -1).map((g) => g.key));
  const univariate = basis.filter((b) => ![...freeSymbols(b)].filter((s) => s instanceof Sym).some((s) => others.has(s.key)) && b.has(gen));
  if (univariate.length !== 1) throw new NotImplementedError('solve_poly_system: only zero-dimensional systems are supported');
  const f = at(univariate, 0);
  // a single polynomial in the last generator leaves the others free
  if (basis.length === 1) throw new NotImplementedError('solve_poly_system: only zero-dimensional systems are supported');
  const zeros = distinctRoots(f);
  const out: Expr[][] = [];
  const rest = basis.filter((b) => b !== f);
  for (const z of zeros) {
    // every root of the eliminant extends to a solution (the projection of a finite
    // variety is closed), so no basis element becomes a nonzero constant here
    const sub = rest.map((b) => expand(xreplace(b, [[gen, z]]))).filter((b) => !(b instanceof Rational && b.isZero));
    // irrational coefficients: the lex basis is triangular, so back-substitute instead of a new basis over QQ
    const rationalCoeffs = sub.every((b) => !hasIrrational(b));
    const partial = rationalCoeffs ? solveReduced(sub, gens.slice(0, -1), rationalOnly, strict) : backSubstitute(sub, gens.slice(0, -1), rationalOnly, strict);
    for (const s of partial) out.push([...s, z]);
  }
  return out;
}

/**
 * A system over QQ(sqrt(n1), ..., I) that is not triangular (SymPy computes its
 * Gröbner basis over the algebraic field): each square root (and I) becomes a
 * new last generator a with its minimal polynomial a**2 - n, and the solutions
 * are those with a at its value. undefined when other irrational numbers occur.
 */
function algebraicExtension(system: Expr[], gens: readonly Sym[], rationalOnly: boolean, strict: boolean): Expr[][] | undefined {
  // each algebraic number with its minimal polynomial in a
  const atoms = new Map<string, [Expr, (a: Expr) => Expr]>();
  let other = false as boolean; // set inside walk
  const walk = (e: Expr) => {
    if (e instanceof Pow && e.base instanceof Rational && e.exp instanceof Rational && e.exp.p === 1n && e.exp.q === 2n) {
      const n = e.base;
      atoms.set(e.key, [e, (a) => add(pow(a, 2), mul(-1, n))]);
    } else if (e.key === S.I.key) atoms.set(e.key, [e, (a) => add(pow(a, 2), 1)]);
    else if (e.args.length === 0 && e.freeSymbols().size === 0 && !(e instanceof Rational)) other = true;
    else e.args.forEach(walk);
  };
  system.forEach(walk);
  // pi, E, ...: the Gröbner basis here is over QQ only, without parameters in the coefficients
  if (other) return undefined;
  const reps = [...atoms.values()].map(([v], i): [Expr, Dummy] => [v, new Dummy(`a${i}`)]);
  const minimal = [...atoms.values()].map(([, m], i) => m(at(reps, i)[1]));
  const ext = [...system.map((e) => expand(xreplace(e, reps))), ...minimal];
  const sols = solveReduced(ext, [...gens, ...reps.map(([, d]) => d)], rationalOnly, strict);
  return sols.filter((s) => reps.every(([v], i) => at(s, gens.length + i).key === v.key)).map((s) => s.slice(0, gens.length));
}

/** Does a polynomial have a coefficient that is a number but not rational (sqrt(2), I, ...)? */
const hasIrrational = (e: Expr): boolean => {
  if (e.freeSymbols().size === 0) return !(e instanceof Rational);
  return e.args.some(hasIrrational);
};

/**
 * Solutions of a triangular system with algebraic coefficients: a generator
 * with an equation in it alone (the last such generator) is solved first and
 * substituted into the others.
 */
function backSubstitute(system: Expr[], gens: readonly Sym[], rationalOnly: boolean, strict: boolean): Expr[][] {
  if (!gens.length) return system.every((b) => Math.abs(b.toComplex().re) + Math.abs(b.toComplex().im) < 1e-9) ? [[]] : [];
  const alone = (i: number) => {
    const others = new Set(gens.filter((_, j) => j !== i).map((g) => g.key));
    return system.filter((b) => b.has(at(gens, i)) && ![...freeSymbols(b)].filter((s) => s instanceof Sym).some((s) => others.has(s.key)));
  };
  let idx = gens.length - 1;
  while (idx >= 0 && !alone(idx).length) idx--;
  if (idx < 0) throw new NotImplementedError('solve_poly_system: only zero-dimensional systems are supported');
  const gen = at(gens, idx);
  const uni = alone(idx);
  const [lowest, ...rest] = [...uni].sort((a, b) => Poly.from(a, [gen]).degree() - Poly.from(b, [gen]).degree());
  const vanishes = (e: Expr) => {
    const c = e.toComplex();
    return Math.hypot(c.re, c.im) < 1e-9;
  };
  const seen = new Map<string, Expr>();
  for (const r0 of radicalRoots(defined(lowest, 'equation'), gen, strict)) {
    // roots of polynomials with algebraic coefficients come with radical denominators
    const r = expand(radsimp(r0));
    if (!rationalOnly || r instanceof Rational) seen.set(r.key, r);
  }
  const out: Expr[][] = [];
  const otherGens = gens.filter((_, j) => j !== idx);
  for (const z of seen.values()) {
    if (!rest.every((o) => vanishes(xreplace(o, [[gen, z]])))) continue;
    const sub = system.filter((b) => !uni.includes(b)).map((b) => expand(xreplace(b, [[gen, z]])));
    for (const s of backSubstitute(sub, otherGens, rationalOnly, strict)) out.push([...s.slice(0, idx), z, ...s.slice(idx)]);
  }
  return out;
}

/**
 * The solutions of a zero-dimensional
 * polynomial system with coefficients in the rationals, from its
 * lexicographic Groebner basis (Gianni-Kalkbrenner): the rational roots of
 * the univariate polynomial in the last generator, extended one generator at
 * a time. Solutions are tuples in the order of gens, sorted like SymPy's
 * default_sort_key.
 *
 * @remarks SymPy returns `[(0, 0, 1), (0, 1, 0), (1, 0, 0)]`.
 *
 * @param polys - Listing all the equations that are needed to be solved.
 * @param gensIn - The generators in the desired order, as an array or separate arguments (SymPy `solve_triangulated(polys, *gens)`).
 * @returns The solution tuples in generator order.
 * @see SymPy `sympy.solvers.polysys.solve_triangulated`
 * @example
 * ```ts
 * import { ex, solveTriangulated, symbols } from '@symjs/symjs';
 *
 * const [x, y, z] = symbols('x y z');
 * solveTriangulated([ex`x**2 + y + z - 1`, ex`x + y**2 + z - 1`, ex`x + y + z**2 - 1`], [x, y, z]); // => [[0, 0, 1], [0, 1, 0], [1, 0, 0]]
 * solveTriangulated([ex`x**2 + y + z - 1`, ex`x + y**2 + z - 1`, ex`x + y + z**2 - 1`], x, y, z); // => [[0, 0, 1], [0, 1, 0], [1, 0, 0]]
 * ```
 */
export function solveTriangulated(polys: readonly ExprLike[], ...gensIn: (Sym | readonly Sym[])[]): Expr[][] {
  const gens = gensIn.flat();
  const G = [...groebner(polys, gens).exprs].reverse();
  const rationalRoots = (f: Expr, x: Sym): Expr[] => Poly.from(f, [x]).groundRoots().map(([r]) => r);
  const degreeIn = (f: Expr, x: Sym): number => Poly.from(f, [x]).degree();
  const lastGen = last(gens);
  let solutions: Expr[][] = rationalRoots(first(G), lastGen).map((z) => [z]);
  // SymPy zip(reversed(gens[:-1]), postfixes(gens[1:])): each generator with the ones after it
  for (let k = gens.length - 2; k >= 0; k--) {
    const v = at(gens, k);
    const vars = gens.slice(k + 1);
    const allowed = new Set([v, ...vars].map((s) => s.key));
    const next: Expr[][] = [];
    for (const values of solutions) {
      const mapping = vars.map((s, i): [Expr, Expr] => [s, at(values, i)]);
      const H: Expr[] = [];
      for (const g of G.slice(1)) {
        if (![...freeSymbols(g)].filter((s) => s instanceof Sym).every((s) => allowed.has(s.key)) || degreeIn(g, v) === 0) continue;
        const h = expand(xreplace(g, mapping));
        if (degreeIn(g, v) === degreeIn(h, v)) H.push(h);
      }
      // SymPy min(H, key=degree): the first of least degree (the sort is stable)
      const p = first([...H].sort((a, b) => degreeIn(a, v) - degreeIn(b, v)));
      for (const z of rationalRoots(p, v)) next.push([z, ...values]);
    }
    solutions = next;
  }
  return solutions.sort((a, b) => compareKeys(sortKey(Tuple(...a)), sortKey(Tuple(...b))));
}
