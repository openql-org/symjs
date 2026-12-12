// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ArraySymbol, ArrayElement, KroneckerDelta, MatrixSymbol, Sum, Sym, S, add, mul, sin, pow, str, convertIndexedToArray } from '../../../../src/index';
import { NotImplementedError } from '../../../../src/core/errors';
const refs: Record<string, string> = JSON.parse(readFileSync(new URL('./references.json', import.meta.url), 'utf8'));
const A = new ArraySymbol('A', [2, 2]), B = new ArraySymbol('B', [2, 2]);
const M = MatrixSymbol('M', 2, 2), N = MatrixSymbol('N', 2, 2), i = new Sym('i'), j = new Sym('j'), k = new Sym('k');
const cases = [
  ['indexed', A.at(i, j), [i, j]], ['indexed_transpose', A.at(i, j), [j, i]],
  ['indexed_add', add(A.at(i, j), B.at(j, i)), [i, j]], ['indexed_diagonal', A.at(i, i), []],
  ['indexed_trace', Sum(A.at(i, i), [i, 0, 1]), []],
  ['indexed_product', Sum(mul(A.at(i, j), B.at(j, k)), [j, 0, 1]), []],
  ['indexed_reversed', Sum(mul(M.at(i, j), N.at(j, k)), [j, 0, 1]), [k]],
] as const;
for (const [name, value, indices] of cases) it(name, () => expect(str(convertIndexedToArray(value, indices))).toBe(refs[name]));
it('checks summation ranges and unsupported indexed operations', () => {
  expect(() => convertIndexedToArray(A.at(i, j), [i, i])).toThrow(RangeError);
  expect(str(convertIndexedToArray(A.at(0, j)))).toBe('A[0, j]');
  const shifted = A.at(add(i, 1), j);
  expect(convertIndexedToArray(shifted)).toBe(shifted);
  const shiftedSum = Sum(shifted, [i, 0, 0]);
  expect(convertIndexedToArray(shiftedSum)).toBe(shiftedSum);
  expect(() => convertIndexedToArray(new ArrayElement(new Sym('Q'), [i, j]))).toThrow(NotImplementedError);
  expect(str(convertIndexedToArray(add(A.at(i, j), B.at(i, k))))).toBe('ArrayAdd(ArrayTensorProduct(A, OneArray(2)), PermuteDims(ArrayTensorProduct(B, OneArray(2)), (1 2)))');
  expect(() => convertIndexedToArray(Sum(A.at(i, j), [i, 1, 1]))).toThrow(RangeError);
  expect(() => convertIndexedToArray(Sum(A.at(i, j), [i, 0, 2]))).toThrow(RangeError);
  expect(str(convertIndexedToArray(Sum(mul(i, A.at(i, j)), [i, 0, 1])))).toContain('ArrayContraction');
  expect(str(convertIndexedToArray(sin(A.at(i, j))))).toContain('ArrayElementwiseApplyFunc');
  expect(() => convertIndexedToArray(pow(A.at(i, j), 2))).toThrow(NotImplementedError);
  expect(convertIndexedToArray(S.One)).toBe(S.One);
  const scalar = Sum(i, [i, 0, 1]);
  expect(convertIndexedToArray(scalar)).toBe(scalar);
  expect(() => convertIndexedToArray(Sum(A.at(i, j), [k, 0, 1]))).toThrow(RangeError); // SymPy raises IndexError.
});

it('keeps index-dependent weights inside their summation', async () => {
  const { explicitArray } = await import('../../../../src/tensor/array/expressions/arrayexpressions');
  const freeWeighted = convertIndexedToArray(mul(i, A.at(i, j)), [i, j]);
  expect(str(explicitArray(freeWeighted))).toBe('[[0, 0], [A[1, 0], A[1, 1]]]');
  const weighted = convertIndexedToArray(Sum(mul(i, A.at(i, j)), [i, 0, 1]));
  expect(str(explicitArray(weighted))).toBe('[A[1, 0], A[1, 1]]');
  const shiftedWeight = convertIndexedToArray(Sum(mul(add(i, 1), A.at(i, j)), [i, 0, 1]));
  expect(str(explicitArray(shiftedWeight))).toBe('[A[0, 0] + 2*A[1, 0], A[0, 1] + 2*A[1, 1]]');
});

it('does not diagonalize repeated fixed coordinates', () => {
  const a = MatrixSymbol('a', 2, 1), b = MatrixSymbol('b', 2, 1);
  expect(str(convertIndexedToArray(Sum(mul(a.at(i, 0), b.at(i, 0)), [i, 0, 1])))).toBe('ArrayContraction(ArrayTensorProduct(a, b), (0, 2))[0, 0]');
});

it('uses declared dimensions or the complete summation range for indexed bases', async () => {
  const { IndexedBase } = await import('../../../../src');
  const base = new IndexedBase('X', { shape: [3] });
  expect(convertIndexedToArray(base.at(i))).toBe(base);
  const unshaped = new IndexedBase('X').at(i);
  expect(convertIndexedToArray(unshaped)).toBe(unshaped.base);
  expect(() => convertIndexedToArray(Sum(mul(unshaped, new IndexedBase('Y').at(j)), [i, 0, 2]))).toThrow(NotImplementedError);
  expect(str(convertIndexedToArray(Sum(base.at(i), [i, 0, 2])))).toBe('ArrayContraction(X, (0,))');
  expect(() => convertIndexedToArray(Sum(unshaped, [i, 1, 3]))).toThrow(NotImplementedError);
});

it('returns the index labels of converted axes before fixed-coordinate selection', () => {
  const product = Sum(mul(M.at(i, j), N.at(j, k)), [j, 0, 1]);
  const converted = convertIndexedToArray(product, { returnIndices: true });
  expect(converted.indices).toEqual([i, k]);
  expect(converted.expression.equals(convertIndexedToArray(product))).toBe(true);
  expect(convertIndexedToArray(M.at(0, j), { returnIndices: true })).toEqual({ expression: M, indices: [S.Zero, j] });
  expect(() => convertIndexedToArray(M.at(add(i, 1), j), { returnIndices: true })).toThrow(NotImplementedError);
});

it('identifies the indices of Kronecker deltas (SymPy kronecker_delta_repl)', () => {
  const l = new Sym('l'), m = new Sym('m'), n = new Sym('n');
  const K = MatrixSymbol('K', k, k), L = MatrixSymbol('L', k, k);
  const delta = (a: Sym, b: Sym) => KroneckerDelta(a, b);
  const r1 = convertIndexedToArray(mul(delta(i, j), K.at(i, k)), { returnIndices: true });
  expect([str(r1.expression), r1.indices.map(str).join(' ')]).toEqual(['K', '{i, j} k']);
  const r2 = convertIndexedToArray(mul(delta(i, j), delta(j, k), K.at(i, l)), { returnIndices: true });
  expect(r2.indices.map(str).join(' ')).toBe('{i, j, k} l');
  const e = mul(add(mul(K.at(i, j), L.at(k, l)), mul(K.at(k, l), L.at(i, j))), delta(j, k));
  expect(str(convertIndexedToArray(e))).toBe('ArrayAdd(ArrayDiagonal(ArrayTensorProduct(K, L), (1, 2)), ArrayDiagonal(ArrayTensorProduct(L, K), (1, 2)))');
  expect(str(convertIndexedToArray(mul(delta(i, j), K.at(i, k)), [k, j]))).toBe('PermuteDims(K, (0 1))');
  expect(str(convertIndexedToArray(Sum(mul(delta(i, j), K.at(i, m)), [j, 0, add(k, -1)])))).toBe(str(convertIndexedToArray(Sum(K.at(i, m), [i, 0, add(k, -1)]))));
  expect(str(convertIndexedToArray(mul(delta(m, n), K.at(m, 0))))).toBe('K[{m, n}, 0]');
});
