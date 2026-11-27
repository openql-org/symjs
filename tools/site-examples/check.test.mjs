import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NoMatch, Rational, SymFunction, parse } from '../../packages/symjs/dist/index.js';
import { agrees, same } from './support/check.mjs';

test('accepts exactly equal binary decimals and rationals', () => {
  assert.equal(agrees(Rational.of(3, 2), { kind: 'scalar', value: '1.5' }), true);
});

test('does not mistake a rounded decimal for an exact rational', () => {
  assert.equal(agrees(Rational.of(1, 3), { kind: 'scalar', value: '0.3333333333333333' }), false);
});

test('does not accept an unevaluated integral as a computed antiderivative', () => {
  assert.equal(agrees(parse('Integral(x, x)'), { kind: 'scalar', value: 'x**2/2' }), false);
});

test('does not conflate unknown results, zero and false', () => {
  assert.equal(agrees(undefined, { kind: 'scalar', value: '0' }), false);
  assert.equal(agrees(undefined, { kind: 'bool', value: false }), false);
});

test('compares dictionaries and tuples structurally instead of sympifying containers', () => {
  assert.equal(same(new Map([[parse('x'), [1, 2]]]), new Map([[parse('x'), [1, 2]]])), true);
  assert.equal(same(new Map([[parse('x'), [1, 2]]]), new Map([[parse('x'), [2, 1]]])), false);
  assert.equal(same([parse('I'), 1], [parse('I'), 1]), true);
  assert.equal(same(new Set([parse('x'), parse('y')]), new Set([parse('y'), parse('x')])), true);
});

test('uses the public undefined-function identity and keeps mismatches distinct', () => {
  assert.equal(same(SymFunction('f'), SymFunction('f')), true);
  assert.equal(same(SymFunction('f'), SymFunction('g')), false);
  assert.equal(same(parse('x'), parse('y')), false);
  assert.equal(same([1], [1, 2]), false);
});

test('recognizes the public NoMatch counterpart of Python None', () => {
  assert.equal(agrees(NoMatch, {kind: 'none'}), true);
  assert.equal(same(NoMatch, null), true);
  assert.equal(agrees(NoMatch, {kind: 'scalar', value: '0'}), false);
  assert.equal(agrees(NoMatch, {kind: 'bool', value: false}), false);
});
