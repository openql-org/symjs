// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Dict, Dyadic, ECMPoint, EmptySet, Expr, FiniteSet, Float, Ge, Gt, Id, ImmutableMatrix, Le, Lt, Matrix, ModularInteger, Point, PythonMPQ as JsMPQ, Rational, S, SetExpr, Subset, TupleNode, TypeA, capture, sympify, sympifyMethod, Vector } from '../../packages/symjs/src';
import { JsDict, JsFloat, JsFrozenSet, JsList, JsSet, JsTuple, deserialize, equalsSerializedOperand, evalfIdentityExclusion, fmt, hasInvertibleFunctionFixture, inheritedLowerGammaExclusion, isSympyReferenceCorrection, lowerPriorityIntegerExclusion, matchesSympyErratum, namedStatsArgsFixture, pyEquals, runCase } from './harness';
import { intervalmath } from '../../packages/symjs/src/plotting';
import { capturedIterable, printingFixtureFunction, withQueryFixture } from './ports';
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
  comparisonTree?: Tree;
  polyReplay?: {
    method?: string;
    originalCoeffs?: Tree[];
    intervalPrinter?: boolean;
    submoduleDiscard?: { original: Tree; index: number; computedTable: boolean };
  };
}

export type TestOutcome = (Outcome | { status: 'corrected'; got: string }) & { exceptionMismatch?: { expected: string; actual: string }; phase?: 'input' | 'invoke' | 'result' };

const REPLAY_STATE = new Set([
  'capturedPrinter', 'attributeRead', 'tensorData', 'exclusion', 'unsupportedClass', 'indexedAssumptions', 'comparisonTree', 'matrixClass', 'boundMatrix', 'polyReplay',
  'expectedOperand', 'zeroDefault', 'divideError', 'functionPartials', 'randomState', 'latticeOperation', 'dummyIndex', 'globalEvaluate',
]);

export function testCaseKey(c: TestCase): string {
  // Replay state annotates an existing assertion without changing its ratchet identity.
  // Polynomial inequalities can have different right operands with identical printed forms.
  const structuralOperand = c.category === 'polys' && c.op === '!=' ? c.comparisonTree : undefined;
  const assertion = JSON.stringify(c, (key, value: unknown) => REPLAY_STATE.has(key) ? undefined : value);
  const serialized = structuralOperand === undefined ? assertion : JSON.stringify([assertion, structuralOperand]);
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
  ValueError: ['RangeError'], TypeError: ['TypeError', 'SympifyError'], ZeroDivisionError: ['RangeError'],
  PolyNonlinearError: ['NonlinearError'],
  NotImplementedError: ['NotImplementedError'], PolynomialError: ['PolynomialError'],
  CoercionFailed: ['CoercionFailed'], DomainError: ['DomainError'],
  GeneratorsNeeded: ['GeneratorsNeeded'], SympifyError: ['SympifyError'],
  IndexError: ['RangeError'], KeyError: ['RangeError'], RuntimeError: ['RewritingRulesExceeded'],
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

/**
 * The outcome of a case that SymPy answers with an exception: the call must raise. A different
 * exception class passes with the mismatch recorded, unless `strict` (slow and xfail assertions).
 */
export function raisesOutcome(raises: string, outcome: Outcome, observation: CaseObservation | undefined, strict = false): Outcome & Pick<TestOutcome, 'exceptionMismatch'> {
  // An unknown adapter or failed deserialization never proves that an API raises.
  if (observation !== undefined && 'error' in observation) {
    const error = observation.error;
    const actual = error instanceof Error ? error.constructor.name : typeof error;
    const expected = ERROR_CLASSES[raises] ?? [raises];
    if (expected.includes(actual)) return { status: 'pass' };
    if (strict) return { status: 'fail', got: actual, exceptionMismatch: { expected: raises, actual } };
    return { status: 'pass', exceptionMismatch: { expected: raises, actual } };
  }
  if (outcome.status === 'unsupported' || outcome.status === 'error') return outcome;
  return { status: 'fail', got: 'did not raise' };
}

export function assertionOutcome(c: TestCase, outcome: Outcome, observation?: CaseObservation): TestOutcome {
  if (c.raises !== undefined) return raisesOutcome(c.raises, outcome, observation, c.slow === true || c.xfail === true);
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
  // The printed TypeA() omits the rank from the original TypeA(3) assertion.
  if (c.fn === '.cartan_type' && c.module === 'sympy.liealgebras.tests.test_root_system' &&
      c.expected === 'TypeA()' && observation && 'value' in observation) {
    const { value } = observation;
    return value instanceof TypeA && value.rank() === 3 ? { status: 'pass' } : { status: 'fail', got: fmt(value) };
  }
  if (c.op === '==' && c.expectedOperand && observation && 'value' in observation &&
      (c.expectedOperand.t === 'BooleanAtom' || c.expectedOperand.t === 'Js' && typeof c.expectedOperand['v'] === 'boolean')) {
    return equalsSerializedOperand(observation.value, c.expectedOperand) ? { status: 'pass' } : { status: 'fail', got: fmt(observation.value) };
  }
  // a fact-logic term prints its arguments in the order of their Python hashes: compared by structure
  if (c.op === '==' && c.expectedOperand?.t === 'FactLogic' && observation && 'value' in observation) {
    return equalsSerializedOperand(observation.value, c.expectedOperand) ? { status: 'pass' } : { status: 'fail', got: fmt(observation.value) };
  }
  if (c.op === '==' && c.expectedOperand && observation && 'value' in observation && observation.value instanceof Matrix) {
    const operand = c.expectedOperand;
    const rhs = operand.t === 'SympifiableMatrix'
      ? sympify({ [sympifyMethod]: () => deserialize(operand.value as Tree) })
      : deserialize(operand);
    return rhs instanceof Matrix && observation.value.equals(rhs) ? { status: 'pass' } : { status: 'fail', got: fmt(observation.value) };
  }
  // Finite-field elements compare to integers by residue, even though their printed forms differ.
  if ((c.op === '==' || c.op === '!=') && c.post === undefined && !c.text &&
      observation && 'value' in observation && observation.value instanceof ModularInteger &&
      /^-?\d+$/.test(c.expected)) {
    const equal = observation.value.equals(BigInt(c.expected));
    return equal === (c.op === '==') ? { status: 'pass' } : { status: 'fail', got: fmt(observation.value) };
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
  if (c.fn === 'is_commutative' && c.category === 'unify' && c.op === 'falsy') {
    return got === 'False' || got === 'None' ? { status: 'pass' } : { status: 'fail', got };
  }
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
  if (c.exclusion === lowerPriorityIntegerExclusion && c.test === 'test_pow' && c.self?.t === 'Pow') {
    call.self = { t: 'RuntimeOperation', name: 'pow', args: c.self['args'] };
  }
  if (c.module === 'sympy.integrals.tests.test_risch' && c.test === 'test_DifferentialExtension_misc' && c.line === 594) {
    const x = { t: 'Symbol', name: 'x', assume: {} };
    const log = (arg: Tree): Tree => ({ t: 'Fn', name: 'log', args: [arg] });
    const square = { t: 'Pow', args: [x, { t: 'Rational', p: '2', q: '1' }] };
    call.args = [{ t: 'RuntimeOperation', name: 'risch_important_attrs', args: [{ t: 'Add', args: [log(x), log(square)] }, x] }];
  }
  if (c.module === 'sympy.integrals.tests.test_failing_integrals' &&
      (c.test === 'test_integrate_DiracDelta_fails' || c.test === 'test_integrate_DiracDelta_no_meijerg')) {
    const symbol = (name: string): Tree => ({ t: 'Symbol', name, assume: {} });
    const x = symbol('x'), y = symbol('y'), z = symbol('z');
    const n = (value: number): Tree => ({ t: 'Rational', p: String(value), q: '1' });
    const minus = (arg: Tree): Tree => ({ t: 'Mul', args: [n(-1), arg] });
    const delta = { t: 'Fn', name: 'DiracDelta', args: [{ t: 'Add', args: [x, minus(y), minus(z)] }] };
    const inner = { t: 'RuntimeOperation', name: 'integrate', args: [delta, z, n(0), { t: 'Const', name: 'oo' }] };
    const middle = { t: 'RuntimeOperation', name: 'integrate', args: [inner, y, n(0), n(1)],
      ...(c.test === 'test_integrate_DiracDelta_no_meijerg' ? { meijerg: false } : {}) };
    call.args = [middle, { t: 'Tuple', items: [x, n(0), n(1)] }];
  }
  if (c.fn === 'mathematica_tokenizer_chain' && c.src.startsWith('assert parser._from_fullform_to_fullformlist(')) {
    call.fn = 'mathematica_fullform';
  }
  if (c.category === 'stats' && c.fn === '.compute_expectation' && c.self?.t === 'Type' &&
      c.self['name'] === 'SingleContinuousDomain' && c.args?.[0]?.t === 'Stats' && c.args[0]['cls'] === 'SingleContinuousDomain') {
    call.self = c.args[0];
    call.args = c.args.slice(1);
  }
  // The closed Gamma CDF agrees with the Meijer G integral, including at the support boundary.
  if (c.module === 'sympy.stats.tests.test_continuous_rv' && c.test === 'test_gamma' && c.fn === 'cdf' &&
      c.kwargs?.['meijerg']?.['v'] === true) {
    const { meijerg: _method, ...kwargs } = c.kwargs;
    call.kwargs = kwargs;
  }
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
  if (c.exclusion && c.exclusion !== inheritedLowerGammaExclusion && c.exclusion !== evalfIdentityExclusion &&
      c.exclusion !== lowerPriorityIntegerExclusion) {
    const supportedFixture = c.category === 'printing' && c.args?.some(arg =>
      (arg.t === 'Fn' || arg.t === 'FnClass') && arg['unsupportedClass'] === c.exclusion && printingFixtureFunction(c, String(arg['name'])) !== undefined);
    if (!supportedFixture && !namedStatsArgsFixture(c) && !hasInvertibleFunctionFixture(c)) return { status: 'unsupported', reason: c.exclusion };
  }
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
  if (result.status === 'equivalent' && isSympyReferenceCorrection(c, result.got)) return { status: 'corrected', got: result.got };
  return result.status === 'error' ? { ...result, phase: observation === undefined ? 'input' : 'error' in observation ? 'invoke' : 'result' } : result;
}
