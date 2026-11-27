import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Rational, parse } from '../../packages/symjs/dist/index.js';
import { agrees } from './support/check.mjs';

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
