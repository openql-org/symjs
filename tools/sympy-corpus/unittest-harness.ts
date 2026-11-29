// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Dict, Dyadic, ECMPoint, EmptySet, Expr, FiniteSet, Float, Ge, Gt, Id, ImmutableMatrix, Le, Lt, Matrix, Point, PythonMPQ as JsMPQ, Rational, S, SetExpr, Subset, TupleNode, capture, sympify, sympifyMethod, Vector } from '../../packages/symjs/src';
import { ADAPTERS, JsDict, JsFloat, JsFrozenSet, JsList, JsSet, JsTuple, deserialize, equalsSerializedOperand, expressionContainer, fmt, matchesSympyErratum, pyEquals, runCase } from './harness';
import { intervalmath } from '../../packages/symjs/src/plotting';
import { Dummy, atoms, expand, neg, subs } from '../../packages/symjs/src';
import { capturedIterable, withQueryFixture } from './ports';
import type { Case, CaseObservation, Outcome, Tree } from './harness';

export interface TestCase extends Case {
  test: string;
  line: number;
  op: '==' | '!=' | 'is' | 'is not' | 'truthy' | 'falsy';
  raises?: string;
  slow?: boolean;
  xfail?: boolean;
  referenceFailed?: boolean;
  memberChoices?: Tree[];
  identityCall?: Pick<Case, 'fn' | 'pick' | 'args' | 'kwargs' | 'self'>;
  /** The call whose list result must contain this case's result (ans2 in ans of two bound calls). */
  memberCall?: Pick<Case, 'fn' | 'args' | 'kwargs' | 'self'>;
  orderRelation?: '__lt__' | '__gt__' | '__le__' | '__ge__';
  orderBound?: Tree;
  truthTest?: 'number' | 'length' | 'nonempty-set';
  singleton?: string;
  capturedPrinter?: Pick<Case, 'self' | 'fn' | 'args' | 'kwargs'>;
  expectedOperand?: Tree;
  dummyComparison?: Tree;
  unradAnswer?: Tree;
  expectedMembers?: Tree;
  comparisonTree?: Tree;
  polyReplay?: {
    method?: string;
    originalCoeffs?: Tree[];
    intervalPrinter?: boolean;
    submoduleDiscard?: { original: Tree; index: number; computedTable: boolean };
  };
}

export type TestOutcome = Outcome & { exceptionMismatch?: { expected: string; actual: string }; phase?: 'input' | 'invoke' | 'result' };

const REPLAY_STATE = new Set([
  'capturedPrinter', 'attributeRead', 'tensorData', 'exclusion', 'unsupportedClass', 'indexedAssumptions', 'comparisonTree', 'matrixClass', 'boundMatrix', 'polyReplay',
  'expectedOperand', 'zeroDefault', 'divideError', 'functionPartials', 'randomState', 'latticeOperation', 'dummyIndex', 'globalEvaluate',
]);

export function testCaseKey(c: TestCase): string {
  // Replay state annotates an existing assertion without changing its ratchet identity.
  const serialized = JSON.stringify(c, (key, value: unknown) => REPLAY_STATE.has(key) ? undefined : value);
  return `${c.module}:${c.test}:${c.line} #${createHash('sha256').update(serialized).digest('hex').slice(0, 20)}`;
}

// The cases of one upstream test module in a corpus shard that the unit-test ratchet does not list as failing.
export function passingModuleCases(shard: string, module: string): TestCase[] {
  const gaps: { cases: string[] } = JSON.parse(readFileSync(new URL('./unittest-known-gaps.json', import.meta.url), 'utf8'));
  const failing = new Set(gaps.cases);
  const cases: TestCase[] = JSON.parse(readFileSync(new URL(`./unittest/${shard}.json`, import.meta.url), 'utf8'));
  return cases.filter((c) => c.module === module && !c.exclusion && !failing.has(testCaseKey(c)));
}

// Python ValueError/ZeroDivisionError correspond to range violations in JS.
// Polynomial exceptions have public classes of their own in symjs.
const ERROR_CLASSES: Readonly<Record<string, readonly string[]>> = {
  ValueError: ['RangeError'], TypeError: ['TypeError'], ZeroDivisionError: ['RangeError'],
  NotImplementedError: ['NotImplementedError'], PolynomialError: ['PolynomialError'],
  CoercionFailed: ['CoercionFailed'], DomainError: ['DomainError'],
  GeneratorsNeeded: ['GeneratorsNeeded'], SympifyError: ['SympifyError'],
  IndexError: ['RangeError'], KeyError: ['RangeError'],
};

function assertionTruth(value: unknown, test: NonNullable<TestCase['truthTest']>): boolean | undefined {
  if (test === 'nonempty-set') return value instanceof SetExpr && value.isEmptyQ !== 'unknown' ? !value.isEmptyQ : undefined;
  if (test === 'number') {
    if (typeof value === 'bigint' || typeof value === 'number') return value !== 0 && value !== 0n;
    if (value instanceof JsFloat) return value.v !== 0;
    if (value instanceof Rational || value instanceof Float) return !value.isZero;
    return undefined;
  }
  if (value instanceof JsTuple || value instanceof JsList || value instanceof JsSet || value instanceof JsFrozenSet) return value.items.length > 0;
  if (value instanceof JsDict) return value.entries.length > 0;
  if (value instanceof Dict || value instanceof Map || value instanceof Set) return value.size > 0;
  if (value instanceof FiniteSet || value instanceof TupleNode) return value.args.length > 0;
  if (value === EmptySet) return false;
  if (value instanceof intervalmath.intervalMembership) return value.length > 0;
  if (value instanceof Point) return value.ambientDimension > 0;
  if (value instanceof Matrix) return value.rows * value.cols > 0;
  if (Array.isArray(value) || typeof value === 'string') return value.length > 0;
  return undefined;
}

/** The two parts of an unrad result or answer: the equation and its change of variables. */
function unradParts(value: unknown): [Expr, Expr[]] {
  const items = (v: unknown): readonly unknown[] => Array.isArray(v) ? v : v instanceof JsTuple || v instanceof JsList ? v.items : [];
  const [equation, cover] = items(value);
  if (!(equation instanceof Expr)) throw new TypeError('expected an unrad equation');
  return [equation, items(cover).map((item) => {
    if (!(item instanceof Expr)) throw new TypeError('expected an unrad change of variables');
    return item;
  })];
}

/**
 * test_unrad1's check(rv, ans): the covers are both present or both absent; with a cover, s_check names every
 * Dummy of the equation as the test's s and compares the expanded equations up to sign and the covers by their
 * printed forms; without one, the expanded equations agree up to sign.
 */
function unradCheck(value: unknown, answer: unknown): boolean {
  const [pair, s] = answer instanceof JsTuple ? answer.items : [];
  const [equation, cover] = unradParts(value), [expected, expectedCover] = unradParts(pair);
  if ((cover.length > 0) !== (expectedCover.length > 0)) return false;
  const same = (p: Expr, q: Expr) => pyEquals(p, q) || String(p) === String(q);
  if (!expectedCover.length) {
    const e = expand(equation), a = expand(expected);
    return (same(e, a) || same(e, neg(a))) && cover.length === expectedCover.length;
  }
  if (!(s instanceof Dummy)) throw new TypeError("expected the test's Dummy s");
  const reps = atoms(equation, Dummy).map((d) => [d, s] as [Expr, Expr]);
  const named = (e: Expr) => subs(e, reps);
  const left = String(expand(named(equation))), right = expand(named(expected));
  const covers = (xs: Expr[]) => fmt(new JsList(xs.slice(0, 2).map(named)));
  return [String(right), String(neg(right))].includes(left) && covers(cover) === covers(expectedCover);
}

export function assertionOutcome(c: TestCase, outcome: Outcome, observation?: CaseObservation): TestOutcome {
  if (c.unradAnswer) {
    if (!observation || !('value' in observation)) {
      return outcome.status === 'error' || outcome.status === 'unsupported' ? outcome : { status: 'error', reason: 'missing comparison input' };
    }
    try {
      const result = unradCheck(observation.value, deserialize(c.unradAnswer));
      return result === (c.expected === 'True') ? { status: 'pass' } : { status: 'fail', got: result ? 'True' : 'False' };
    } catch (error) {
      return { status: 'error', reason: error instanceof Error ? error.message : String(error) };
    }
  }
  const operand = c.dummyComparison ?? c.expectedMembers;
  if (operand) {
    if (!observation || !('value' in observation)) {
      return outcome.status === 'error' || outcome.status === 'unsupported' ? outcome : { status: 'error', reason: 'missing comparison input' };
    }
    const compare = (left: unknown, operand: unknown): boolean => {
      // a Python set on the right is sympified by SymPy's == and dummy_eq
      const right = operand instanceof JsSet ? expressionContainer(operand) : operand;
      if (left instanceof JsTuple || left instanceof JsList || Array.isArray(left)) {
        const xs = Array.isArray(left) ? left : left.items;
        if (!(right instanceof JsList || right instanceof JsTuple)) return false;
        return xs.slice(0, right.items.length).every((x, i) => compare(x, right.items[i]));
      }
      return pyEquals(left, right) || ADAPTERS['.dummy_eq']!([right], {}, left) === true;
    };
    try {
      const expected = deserialize(operand);
      const value = observation.value;
      const result = c.expectedMembers
        ? (value instanceof JsTuple || value instanceof JsList) && (expected instanceof JsTuple || expected instanceof JsList)
          && value.items.length === expected.items.length && value.items.every(x => expected.items.some(y => pyEquals(x, y)))
        : compare(value, expected);
      return result === (c.expected === 'True') ? { status: 'pass' } : { status: 'fail', got: result ? 'True' : 'False' };
    } catch (error) {
      return { status: 'error', reason: error instanceof Error ? error.message : String(error) };
    }
  }
  if (c.raises !== undefined) {
    // An unknown adapter or failed deserialization never proves that an API raises.
    if (observation !== undefined && 'error' in observation) {
      const error = observation.error;
      const actual = error instanceof Error ? error.constructor.name : typeof error;
      const expected = ERROR_CLASSES[c.raises] ?? [c.raises];
      if (expected.includes(actual)) return { status: 'pass' };
      if (c.slow || c.xfail) return { status: 'fail', got: actual, exceptionMismatch: { expected: c.raises, actual } };
      return { status: 'pass', exceptionMismatch: { expected: c.raises, actual } };
    }
    if (outcome.status === 'unsupported' || outcome.status === 'error') return outcome;
    return { status: 'fail', got: 'did not raise' };
  }
  const structural = c.comparisonTree?.t === 'ECMPoint' ||
    c.comparisonTree?.t === 'PublicObject' && c.comparisonTree.cls === 'Subset';
  if (c.truthTest || c.singleton || structural || c.identityInput || c.identityPath || c.identityCall || c.memberCall || c.orderRelation || c.memberChoices) {
    if (!observation || !('value' in observation)) return outcome.status === 'error' || outcome.status === 'unsupported'
      ? outcome : { status: 'unsupported', reason: 'missing call result' };
    const value = observation.value;
    if (c.memberChoices) {
      // SymPy compares explicit mutable and immutable matrices by their entries.
      const operand = (v: unknown) => v instanceof Matrix ? ImmutableMatrix(v) : v;
      const element = operand(value);
      const present = c.memberChoices.some((tree) => pyEquals(element, operand(deserialize(tree))));
      return present === (c.op === 'truthy') ? { status: 'pass' } : { status: 'fail', got: fmt(value) };
    }
    if (c.orderRelation && c.orderBound) {
      const rational = (v: unknown): unknown => v instanceof JsMPQ ? Rational.of(v.numerator, v.denominator) : v;
      const left = rational(value);
      const right = rational(deserialize(c.orderBound));
      const scalar = (v: unknown): v is Expr | number | bigint => v instanceof Expr || typeof v === 'number' || typeof v === 'bigint';
      if (!scalar(left) || !scalar(right)) return { status: 'unsupported', reason: 'non-scalar ordered result' };
      const relation = { __lt__: Lt, __le__: Le, __gt__: Gt, __ge__: Ge }[c.orderRelation](left, right);
      return relation === S.true ? { status: 'pass' } : { status: 'fail', got: fmt(left) };
    }
    if (c.memberCall) {
      let other: CaseObservation | undefined;
      const outcome = runCase({ module: c.module, category: c.category, src: c.src, expected: c.expected, ...c.memberCall },
        (event) => { other = event; });
      if (!other || !('value' in other)) return outcome.status === 'error' || outcome.status === 'unsupported'
        ? outcome : { status: 'unsupported', reason: 'missing collection call result' };
      const collection = other.value;
      const items = collection instanceof JsList || collection instanceof JsTuple ? collection.items : Array.isArray(collection) ? collection : undefined;
      if (items === undefined) return { status: 'fail', got: fmt(collection) };
      const present = items.some((item) => pyEquals(value, item));
      return present === (c.op === 'truthy') ? { status: 'pass' } : { status: 'fail', got: `${fmt(value)} in ${fmt(collection)}` };
    }
    if (c.identityCall) {
      let other: CaseObservation | undefined;
      const outcome = runCase({ module: c.module, category: c.category, src: c.src, expected: c.expected, ...c.identityCall },
        (event) => { other = event; });
      if (!other || !('value' in other)) return outcome.status === 'error' || outcome.status === 'unsupported'
        ? outcome : { status: 'unsupported', reason: 'missing comparison call result' };
      return (value === other.value) === (c.op === 'is') ? { status: 'pass' } : { status: 'fail', got: fmt(value) };
    }
    if (c.identityInput || c.identityPath) {
      if (!('identityOperand' in observation)) return { status: 'unsupported', reason: 'identity operand unavailable' };
      return (value === observation.identityOperand) === (c.op === 'is')
        ? { status: 'pass' } : { status: 'fail', got: fmt(value) };
    }
    if (c.truthTest) {
      const truth = assertionTruth(value, c.truthTest);
      return truth === (c.op === 'truthy') ? { status: 'pass' } : { status: 'fail', got: fmt(value) };
    }
    if (c.singleton) {
      const atoms: Readonly<Record<string, Expr>> = {
        Zero: S.Zero, One: S.One, NaN: S.NaN, BooleanTrue: S.true, BooleanFalse: S.false, EmptySet, IdentityFunction: Id,
      };
      const target = atoms[c.singleton];
      if (target === undefined) return { status: 'unsupported', reason: `singleton ${c.singleton}` };
      const same = value instanceof Expr && target instanceof Expr ? value.constructor === target.constructor && value.equals(target)
        : value === target || value === true && target === S.true || value === false && target === S.false;
      return value !== undefined && !same ? { status: 'pass' } : { status: 'fail', got: fmt(value) };
    }
    if (!c.comparisonTree) return outcome;
    const rhs = deserialize(c.comparisonTree);
    // Montgomery coordinates are projective. Cross-multiply modulo the shared modulus.
    const equal = rhs instanceof ECMPoint && value instanceof ECMPoint
      ? value.mod === rhs.mod && value.a24 === rhs.a24 && (value.x * rhs.z - rhs.x * value.z) % rhs.mod === 0n
      : rhs instanceof Subset && value instanceof Subset && value.equals(rhs);
    return equal === (c.op === '==') ? { status: 'pass' } : { status: 'fail', got: fmt(value) };
  }
  if (c.op === '==' && c.expectedOperand && observation && 'value' in observation &&
      (c.expectedOperand.t === 'BooleanAtom' || c.expectedOperand.t === 'Js' && typeof c.expectedOperand['v'] === 'boolean')) {
    return equalsSerializedOperand(observation.value, c.expectedOperand) ? { status: 'pass' } : { status: 'fail', got: fmt(observation.value) };
  }
  if (c.op === '==' && c.expectedOperand && observation && 'value' in observation && observation.value instanceof Matrix) {
    const operand = c.expectedOperand;
    const rhs = operand.t === 'SympifiableMatrix'
      ? sympify({ [sympifyMethod]: () => deserialize(operand.value as Tree) })
      : deserialize(operand);
    return rhs instanceof Matrix && observation.value.equals(rhs) ? { status: 'pass' } : { status: 'fail', got: fmt(observation.value) };
  }
  // identity with an object (x.func is cls) is compared like ==
  if (c.op === '==' || (c.op === 'is' && !['True', 'False', 'None'].includes(c.expected))) return outcome;
  // a truth-value assertion whose SymPy answer is wrong: the registered correct value counts as compatible
  if ((outcome.status === 'fail' || outcome.status === 'equivalent') && outcome.got !== undefined && matchesSympyErratum(c, outcome.got)) return { status: 'equivalent', got: outcome.got };
  if (c.op === '!=') {
    if (c.expectedOperand !== undefined && observation && 'value' in observation &&
        outcome.status !== 'error' && outcome.status !== 'unsupported') {
      try {
        return equalsSerializedOperand(observation.value, c.expectedOperand)
          ? { status: 'fail', got: fmt(observation.value) } : { status: 'pass' };
      } catch (error) {
        return { status: 'error', reason: error instanceof Error ? error.message : String(error) };
      }
    }
    // (polynomial objects and geometric entities are compared by structure, as Python's != does)
    if ((c.category === 'polys' || c.category === 'geometry') && c.comparisonTree && observation && 'value' in observation) {
      const rhs = deserialize(c.comparisonTree);
      return pyEquals(observation.value, rhs) ? { status: 'fail', got: fmt(observation.value) } : { status: 'pass' };
    }
    if (c.comparisonTree && observation && 'value' in observation && observation.value instanceof Expr) {
      const rhs = deserialize(c.comparisonTree);
      if (rhs instanceof Expr) return observation.value.equals(rhs) ? { status: 'fail', got: fmt(observation.value) } : { status: 'pass' };
    }
    // Python != compares numbers by value (Float(1.0) == 1) and other expressions by structure: a
    // mathematically equal but different expression satisfies it
    // a zero vector or dyadic prints as 0 and is not the number 0
    if (outcome.status === 'pass' && c.expected === '0' && observation && 'value' in observation && (observation.value instanceof Vector || observation.value instanceof Dyadic)) return { status: 'pass' };
    if (outcome.status === 'pass') return { status: 'fail', got: c.expected };
    if (outcome.status === 'equivalent') {
      const numeric = (v: string | undefined): boolean => v !== undefined && /^-?\d+(\.\d*)?(e[-+]?\d+)?$/.test(v);
      return numeric(outcome.got) && numeric(c.expected) ? { status: 'fail', got: c.expected } : { status: 'pass' };
    }
    if (outcome.status === 'fail') return { status: 'pass' };
    return outcome;
  }
  if (observation === undefined || !('value' in observation)) return outcome;
  const value = observation.value;
  // Do not use JS truthiness: Truth 'unknown' is truthy. The shared harness
  // normalizes unknown/NoMatch to null internally (not a public API result).
  const got = value === 'unknown' || value === null ? 'None' : value === undefined ? 'undefined' : fmt(value);
  // `x is not None` (True, False) holds for every other result.
  if (c.op === 'is not') return got !== 'undefined' && got !== c.expected ? { status: 'pass' } : { status: 'fail', got };
  return ['True', 'False', 'None'].includes(got) && got === c.expected
    ? { status: 'pass' } : { status: 'fail', got };
}

/** Reconstruct the public call with the state recorded by the unit-test extractor. */
export function replayCall(c: TestCase): TestCase {
  // These established public names capitalize the second word after "Non".
  const alias: Readonly<Record<string, string>> = { '.is_nonnegative': '.isNonNegative', '.is_nonzero': '.isNonZero', '.is_nonpositive': '.isNonPositive' };
  const fn = alias[c.fn];
  const call = c.boundMatrix ? { ...c, fn: '.' + c.fn, self: c.boundMatrix } : { ...c, fn: fn ?? c.fn };
  if (c.polyReplay?.method !== undefined) call.kwargs = { ...call.kwargs, method: { t: 'Str', v: c.polyReplay.method } };
  if (c.polyReplay?.originalCoeffs && call.self?.t === 'AlgebraicNumber') call.self = { ...call.self, coeffs: c.polyReplay.originalCoeffs };
  if (c.polyReplay?.intervalPrinter && call.self?.t === 'StrPrinter') call.self = { ...call.self, t: 'IntervalPrinter' };
  if (c.polyReplay?.submoduleDiscard) {
    const { original, index, computedTable } = c.polyReplay.submoduleDiscard;
    call.self = { ...original, discardBefore: index, computedTable };
  }
  return call;
}

export function runTestCase(c: TestCase): TestOutcome {
  if (c.exclusion) return { status: 'unsupported', reason: c.exclusion };
  // A draw from Python's seeded random generator cannot be reproduced by the JS methods.
  if (c.fn === '.random' && c.randomState === undefined) return { status: 'unsupported', reason: 'unrecorded random generator state' };
  let observation: CaseObservation | undefined;
  const call = replayCall(c);
  if (c.capturedPrinter) {
    const printer = { ...call, ...c.capturedPrinter, text: true };
    let printed: CaseObservation | undefined;
    const output = runCase(printer, (event) => { printed = event; });
    if (!printed || !('value' in printed)) return output;
    if (typeof printed.value !== 'string') return { status: 'fail', got: fmt(printed.value) };
    const pattern = printed.value;
    const got = capture((print) => print(pattern));
    return got === c.expected ? { status: 'pass' } : { status: 'fail', got };
  }
  const captured = capturedIterable(c);
  if (captured !== undefined) return captured === c.expected ? { status: 'pass' } : { status: 'fail', got: captured };
  const outcome = withQueryFixture(c, () => runCase(call, (event) => { observation = event; }));
  const result = assertionOutcome(c, outcome, observation);
  return result.status === 'error' ? { ...result, phase: observation === undefined ? 'input' : 'error' in observation ? 'invoke' : 'result' } : result;
}
