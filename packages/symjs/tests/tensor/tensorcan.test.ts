// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
// The canonicalize calls of SymPy 1.14 sympy/combinatorics/tests/test_tensor_can.py with their results
// (dummies and msym in list form; generators in array form).
import { expect, it } from 'vitest';
import type { Af } from '../../src/tensor/tensorcan';
import {
  afInvert,
  bsgsDirectProduct,
  bsgsDirectProductAf,
  canonicalFree,
  canonicalize,
  canonicalizeTensor,
  compareLists,
  doubleCosetCanRep,
  dummySgs,
  gensProducts,
  getSymmetricGroupSgs,
  getSymmetricGroupSgsAf,
  getTransversals,
  permAfDirectProduct,
  riemannBsgs,
  schreierSimsIncremental,
  tensorGens,
} from '../../src/tensor/tensorcan';
import { Permutation, permutationRepr } from '../../src/combinatorics/permutations';
import { Sym } from '../../src/core/nodes';

type Component = [number[], Af[], number, 0 | 1 | null];
const CASES: [Af, number[][], (0 | 1 | null)[], Component[], Af | 0][] = [
  [[2,1,3,0,4,5],[[2,3]],[null],[[[],[[0,1,2,3]],2,0]],[3,0,2,1,4,5]],
  [[1,0,2,3],[[0,1]],[0],[[[],[[0,1,2]],2,0]],[0,1,2,3]],
  [[1,3,5,4,2,0,6,7],[[0,1,2,3,4,5]],[0],[[[],[[0,1,2]],6,0]],[0,1,2,3,4,5,6,7]],
  [[1,3,5,4,2,0,6,7],[[0,1,2,3,4,5]],[0],[[[],[[0,1,2]],6,1]],0],
  [[2,1,0,5,4,3,6,7],[[2,3,4,5]],[0],[[[0],[[1,0,2,3]],3,0]],[0,2,1,4,3,5,6,7]],
  [[2,1,4,3,0,5,6,7],[[2,3,4,5]],[0],[[[0],[[1,0,2,3]],2,0],[[0],[[1,0,2,3]],1,0]],[1,2,3,4,0,5,6,7]],
  [[4,2,1,0,5,3,6,7],[[2,3,4,5]],[0],[[[0,1],[[1,0,2,3,4],[0,2,1,3,4]],2,0]],[0,2,4,1,3,5,6,7]],
  [[10,4,8,0,7,9,6,11,1,2,3,5,12,13],[[4,5,6,7,8,9,10,11]],[0],[[[0,1],[[1,0,2,3,4],[0,2,1,3,4]],4,0]],[0,4,6,1,5,8,2,3,10,7,9,11,12,13]],
  [[0,2,4,5,7,3,1,6,8,9],[[0,1,2,3,4,5,6,7]],[0],[[[0,1],[[1,0,2,3,4],[0,2,1,3,4]],2,0],[[0],[[1,0,3,2]],1,0]],0],
  [[0,2,4,5,7,3,1,6,8,9],[[0,1,2,3,4,5,6,7]],[0],[[[0,1],[[1,0,2,3,4],[0,2,1,3,4]],2,1],[[0],[[1,0,3,2]],1,0]],[0,2,4,1,3,6,5,7,8,9]],
  [[0,2,4,5,7,3,1,6,8,9],[[0,1,2,3,4,5,6,7]],[1],[[[0,1],[[1,0,2,3,4],[0,2,1,3,4]],2,1],[[0],[[1,0,3,2]],1,0]],[0,2,4,1,3,6,5,7,9,8]],
  [[0,2,4,5,7,3,1,6,8,9],[[0,1,2,3,4,5,6,7]],[null],[[[0,1],[[1,0,2,3,4],[0,2,1,3,4]],2,1],[[0],[[1,0,3,2]],1,0]],[0,2,4,1,3,7,5,6,8,9]],
  [[3,5,1,4,2,0,6,7],[[2,3,4,5]],[0],[[[0],[[1,0,3,2]],1,null],[[],[[0,1,2]],1,null],[[0,1],[[1,0,2,4,3],[0,2,1,4,3]],1,null]],[2,4,1,0,3,5,7,6]],
  [[5,7,2,1,3,6,4,0,8,9],[[4,5,6,7]],[0],[[[0],[[1,0,3,2]],2,null],[[],[[0,1,2]],1,null],[[0,1],[[1,0,2,4,3],[0,2,1,4,3]],1,null]],[4,6,1,2,3,0,5,7,8,9]],
  [[8,11,5,9,13,7,1,10,3,4,2,12,0,6,14,15],[[0,1,2,3],[4,5,6,7,8,9,10,11,12,13]],[0,0],[[[1],[[0,2,1,4,3]],2,0],[[],[[0,1,2,3]],4,0]],[4,6,8,5,10,12,0,7,1,11,2,9,3,13,15,14]],
  [[2,1,0,3,4],[[]],[0],[[[],[[0,1,2]],3,0]],[0,1,2,3,4]],
  [[2,1,0,3,4],[[]],[0],[[[],[[0,1,2]],3,1]],[0,1,2,4,3]],
  [[1,3,2,0,4,5],[[]],[0],[[[0],[[1,0,2,3]],2,0]],[0,2,1,3,4,5]],
  [[1,3,2,0,4,5],[[]],[0],[[[0],[[1,0,2,3]],2,1]],[0,2,1,3,5,4]],
  [[2,0,1,3,4,5],[[]],[0],[[[0],[[1,0,2,3]],2,1]],[0,2,1,3,4,5]],
  [[1,0,2,3],[[0,1]],[0],[[[],[[0,1,2]],1,0],[[],[[0,1,2]],1,0]],[0,1,2,3]],
  [[1,0,2,3],[[0,1]],[0],[[[],[[0,1,2]],2,null]],[0,1,2,3]],
  [[1,0,2,3],[[0,1]],[1],[[[],[[0,1,2]],1,0],[[],[[0,1,2]],1,0]],[0,1,3,2]],
  [[0,1,2,3],[[]],[0],[[[],[[0,1,2]],1,0],[[],[[0,1,2]],1,0]],[0,1,2,3]],
  [[1,0,2,3],[[]],[0],[[[],[[0,1,2]],1,0],[[],[[0,1,2]],1,0]],[1,0,2,3]],
  [[1,3,2,0,4,5],[[2,3]],[0],[[[0],[[1,0,2,3]],2,0]],[0,2,1,3,4,5]],
  [[1,3,2,0,4,5],[[2,3]],[1],[[[0],[[1,0,2,3]],2,0]],[0,2,1,3,4,5]],
  [[0,3,2,1,4,5],[[2,3]],[1],[[[0],[[1,0,2,3]],2,0]],[0,2,1,3,5,4]],
  [[1,3,2,0,4,5],[[2,3]],[0],[[[0],[[1,0,2,3]],1,0],[[0],[[1,0,2,3]],1,0]],[1,2,0,3,4,5]],
  [[1,3,2,0,4,5],[[2,3]],[1],[[[0],[[1,0,2,3]],1,0],[[0],[[1,0,2,3]],1,0]],[1,2,0,3,5,4]],
  [[2,1,0,3,4,5],[[0,1,2,3]],[0],[[[0],[[1,0,2,3]],1,0],[[],[[0,1,2]],1,0],[[],[[0,1,2]],1,0]],[0,2,1,3,4,5]],
  [[2,1,0,3,4,5],[[0,1,2,3]],[0],[[[],[[0,1,2,3]],1,0],[[],[[0,1,2]],1,0],[[],[[0,1,2]],1,0]],[0,2,3,1,4,5]],
  [[2,1,3,0,4,5],[[0,1,2,3]],[0],[[[],[[0,1,2,3]],1,0],[[],[[0,1,2,3]],1,0]],[0,2,1,3,4,5]],
  [[1,2,3,0,4,5],[[0,1,2,3]],[0],[[[],[[0,1,2,3]],1,0],[[],[[0,1,2,3]],1,0]],[0,2,3,1,4,5]],
  [[4,2,0,3,5,1,6,7],[[2,3,4,5]],[0],[[[],[[0,1,2,3]],1,0],[[],[[0,1,2,3]],1,0],[[],[[0,1,2,3]],1,0]],[2,4,0,5,3,1,6,7]],
  [[4,2,0,3,5,1,6,7],[[2,3,4,5]],[0],[[[0],[[1,0,2,3]],1,0],[[],[[0,1,2,3]],1,0],[[],[[0,1,2,3]],1,0]],[2,4,0,3,5,1,6,7]],
  [[4,2,0,3,5,1,6,7],[[2,3,4,5]],[0],[[[0],[[1,0,2,3]],1,0],[[],[[0,1,2,3]],1,0],[[0],[[1,0,2,3]],1,0]],[2,4,0,3,1,5,6,7]],
  [[4,2,0,3,5,1,6,7],[[2,3,4,5]],[0],[[[0],[[1,0,2,3]],1,0],[[],[[0,1,2,3]],1,0],[[0],[[1,0,3,2]],1,0]],[2,4,0,3,1,5,7,6]],
  [[2,1,0,3,4,5],[[0,1,2,3]],[null],[[[],[[0,1,2,3]],2,0]],[0,3,2,1,4,5]],
  [[2,5,0,7,4,3,6,1,8,9],[[0,1,2,3,4,5,6,7]],[null],[[[],[[0,1,2,3]],4,0]],[0,3,2,1,4,7,6,5,8,9]],
  [[0,5,2,7,6,1,4,3,8,9],[[0,1,2,3,4,5,6,7]],[null],[[[],[[0,1,2,3]],4,0]],[0,3,2,5,4,7,6,1,8,9]],
  [[12,7,10,3,14,13,4,11,6,1,2,9,0,15,8,5,16,17],[[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]],[null],[[[],[[0,1,2,3]],8,0]],[0,3,2,5,4,7,6,1,8,11,10,13,12,15,14,9,16,17]],
  [[0,2,3,1,4,5],[[2,3]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],1,0]],[0,2,1,3,5,4]],
  [[0,2,3,1,4,5],[[2,3]],[0],[[[2,0],[[1,0,2,3,5,4],[2,3,0,1,4,5]],1,0]],[0,2,1,3,5,4]],
  [[23,2,1,10,12,8,0,11,15,5,17,19,21,7,13,9,4,14,22,3,16,18,6,20,24,25],[[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],6,0]],[0,2,4,6,1,3,8,10,5,7,12,14,9,11,16,18,13,15,20,22,17,19,21,23,24,25]],
  [[23,2,1,10,12,8,0,11,15,5,17,19,21,7,13,9,4,14,22,3,16,18,6,20,24,25],[[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]],[0],[[[2,0],[[1,0,2,3,5,4],[2,3,0,1,4,5]],6,0]],[0,2,4,6,1,3,8,10,5,7,12,14,9,11,16,18,13,15,20,22,17,19,21,23,24,25]],
  [[0,2,5,7,4,6,9,11,8,10,13,15,12,14,17,19,16,18,21,23,20,22,25,27,24,26,29,31,28,30,33,35,32,34,37,39,36,38,1,3,40,41],[[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],10,0]],[0,2,4,6,1,3,8,10,5,7,12,14,9,11,16,18,13,15,20,22,17,19,24,26,21,23,28,30,25,27,32,34,29,31,36,38,33,35,37,39,40,41]],
  [[0,1,2,3,4,5],[[2,3]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],1,0]],0],
  [[2,1,0,3,4,5],[[2,3]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],1,0]],[0,2,1,3,5,4]],
  [[4,7,1,3,2,0,5,6,8,9],[[2,3,4,5,6,7]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],2,0]],[0,2,4,6,1,3,5,7,9,8]],
  [[12,10,5,2,8,0,4,6,13,1,7,3,9,11,14,15],[[0,1,2,3,4,5,6,7,8,9,10,11,12,13]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],2,0],[[0],[[1,0,2,3]],3,0]],[0,2,4,6,1,8,10,12,3,9,5,11,7,13,15,14]],
  [[10,0,2,6,8,11,1,3,4,5,7,9,12,13],[[6,7,8,9,10,11]],[0],[[[0,2],[[1,0,2,3,5,4],[0,1,3,2,5,4],[2,3,0,1,4,5]],3,0]],[0,6,2,8,1,3,7,10,4,5,9,11,12,13]],
  [[0,4,3,1,2,5,6,7],[[4,5]],[0],[[[1],[[0,2,1,4,3]],2,0]],[0,3,4,1,2,5,7,6]],
  [[4,2,10,0,11,8,1,9,6,5,7,3,12,13],[[4,5,6,7,8,9,10,11]],[0],[[[1],[[0,2,1,3,4]],4,0]],[0,4,6,1,5,8,10,2,7,11,3,9,12,13]],
  [[4,2,10,0,11,8,1,9,6,5,7,3,12,13],[[4,5],[6,7,8,9,10,11]],[0,0],[[[1],[[0,2,1,3,4]],4,0]],[0,6,8,1,7,10,4,2,9,5,3,11,12,13]],
  [[4,2,10,0,11,8,1,9,6,5,7,3,12,13],[[4,5],[6,7,8,9,10,11]],[0,1],[[[1],[[0,2,1,3,4]],4,0]],[0,6,8,1,7,10,4,2,9,5,3,11,13,12]],
];

it('canonicalizes like SymPy test_tensor_can', () => {
  for (const [g, dummies, msym, v, res] of CASES) expect(canonicalize(g, dummies, msym, ...v)).toEqual(res);
});

it('builds strong generating sets with Schreier-Sims', () => {
  // S4 from a 4-cycle and a transposition; S5 from a 5-cycle and a transposition; a group with a non-minimal base
  const order = (base: number[], gens: Af[]): number => getTransversals(base, gens).reduce((n, t) => n * t.size, 1);
  for (const [gens, n] of [
    [[[1, 2, 3, 0], [1, 0, 2, 3]], 24],
    [[[1, 2, 3, 4, 0], [1, 0, 2, 3, 4]], 120],
    [[[0, 2, 1, 3, 4], [1, 0, 2, 3, 4]], 6],
    [[[1, 0, 3, 2, 4, 5], [2, 3, 0, 1, 4, 5], [0, 1, 2, 3, 5, 4]], 8],
    [[[0, 1, 2]], 1],
    [[[1, 2, 3, 4, 5, 0], [1, 0, 2, 3, 4, 5]], 720],
    [[[1, 2, 0, 3, 4, 5], [0, 1, 2, 4, 5, 3], [3, 4, 5, 0, 1, 2]], 18],
    [[[1, 2, 3, 4, 5, 6, 7, 0], [7, 6, 5, 4, 3, 2, 1, 0]], 16],
    [[[0, 2, 3, 1, 4], [1, 2, 0, 3, 4], [0, 1, 3, 4, 2]], 60],
  ] as [Af[], number][]) {
    const [base, sgs] = schreierSimsIncremental(gens);
    expect(order(base, sgs)).toBe(n);
  }
  expect(schreierSimsIncremental([[0, 1, 2]])).toEqual([[], [[0, 1, 2]]]);
  const [base, sgs] = schreierSimsIncremental([[1, 2, 3, 4, 5, 0], [1, 0, 2, 3, 4, 5]], [3, 4]);
  expect([base.slice(0, 2), order(base, sgs)]).toEqual([[3, 4], 720]);
  expect(schreierSimsIncremental([[0, 2, 1, 3, 4], [1, 0, 2, 3, 4]])[0]).toEqual([1, 0]);
});

it('gives the BSGS of the symmetric groups and of direct products', () => {
  expect(getSymmetricGroupSgsAf(1)).toEqual([[], [[0, 1, 2]]]);
  expect(getSymmetricGroupSgsAf(3)).toEqual([[0, 1], [[1, 0, 2, 3, 4], [0, 2, 1, 3, 4]]]);
  expect(getSymmetricGroupSgsAf(2, true)).toEqual([[0], [[1, 0, 3, 2]]]);
  expect(bsgsDirectProductAf([0], [[1, 0, 2, 3]], [0], [[1, 0, 3, 2]])).toEqual([[0, 2], [[1, 0, 2, 3, 4, 5], [0, 1, 3, 2, 5, 4]]]);
  expect(bsgsDirectProductAf([], [[0, 1, 2]], [], [[0, 1, 2]])).toEqual([[], [[0, 1, 2, 3]]]);
  expect(riemannBsgs()[0]).toEqual([0, 2]);
  expect(dummySgs([1, 2], 0, 4)).toEqual([[0, 2, 1, 3, 4, 5]]);
  expect(dummySgs([2, 3, 4, 5], 1, 8)).toEqual([
    [0, 1, 3, 2, 4, 5, 6, 7, 9, 8],
    [0, 1, 2, 3, 5, 4, 6, 7, 9, 8],
    [0, 1, 4, 5, 2, 3, 6, 7, 8, 9],
  ]);
  expect(() => dummySgs([0, 1, 2, 3, 4], 0, 4)).toThrow('List too large');
  expect(compareLists([1, 2], [1, 2, 0])).toBeLessThan(0);
  expect(afInvert([2, 0, 1])).toEqual([1, 2, 0]);
  expect(canonicalFree([], [[0, 1, 2, 3]], [1, 0, 2, 3], 2)).toEqual([1, 0, 2, 3]);
  expect(doubleCosetCanRep([[0, 1]], [0], [], [[0, 1, 2, 3]], [], [1, 0, 2, 3])).toEqual([0, 1, 2, 3]);
});

it('rejects inconsistent arguments', () => {
  const [b, gs] = getSymmetricGroupSgsAf(1);
  expect(() => canonicalize([1, 0, 2, 3], [[0, 1]], [], [b, gs, 2, 0])).toThrow('same number');
  expect(() => canonicalize([1, 0, 2, 3, 4, 5], [[0, 2]], [0], [b, gs, 4, 0])).toThrow('dummies is not valid');
  expect(() => canonicalize([1, 0, 2, 3], [], [], [b, gs, 3, 0])).toThrow('g has size 4, generators have size 5');
});

it('uses the naive algorithm when Schreier-Sims gives no minimal base', () => {
  // the symmetric and antisymmetric groups of 3 slots generated by (1 2) and (0 1)
  const sym: Af[] = [
    [0, 2, 1, 3, 4],
    [1, 0, 2, 3, 4],
  ];
  const asym: Af[] = [
    [0, 2, 1, 4, 3],
    [1, 0, 2, 4, 3],
  ];
  expect(canonicalize([2, 1, 0, 3, 4], [], [], [[], sym, 1, 0])).toEqual([0, 1, 2, 3, 4]);
  expect(canonicalize([2, 1, 0, 3, 4], [], [], [[], asym, 1, 0])).toEqual([0, 1, 2, 4, 3]);
  expect(canonicalize([1, 0, 2, 3, 4], [[1, 2]], [0], [[], asym, 1, 0])).toBe(0);
  expect(canonicalize([1, 0, 2, 3, 4], [[1, 2]], [null], [[], sym, 1, 0])).toEqual([0, 1, 2, 3, 4]);
});

// the public functions with SymPy's argument and result forms (Permutations), from SymPy 1.14
const reprs = (ps: readonly Permutation[]): string[] => ps.map((p) => permutationRepr(p));
const P = (a: number[]): Permutation => new Permutation(a);

it('gives Permutations like SymPy tensor_can', () => {
  const [b, gs] = bsgsDirectProduct([], [P([0, 1, 2])], [0], [P([1, 0, 2, 3])]);
  expect([b, reprs(gs)]).toEqual([[1], ['Permutation(4)(1, 2)']]);
  const [b2, gs2] = bsgsDirectProduct([0], [[1, 0]], [0], [[1, 0]], false);
  expect([b2, reprs(gs2)]).toEqual([[0, 2], ['Permutation(3)(0, 1)', 'Permutation(2, 3)']]);
  expect(reprs(bsgsDirectProduct([], [[0, 1]], [], [[0, 1]], false)[1])).toEqual(['Permutation(3)']);
  expect(permAfDirectProduct([[1, 0, 2, 3], [0, 1, 3, 2]], [[1, 0]], false)).toEqual([[1, 0, 2, 3, 4, 5], [0, 1, 3, 2, 4, 5], [0, 1, 2, 3, 5, 4]]);
  const [base, gens] = getSymmetricGroupSgs(3);
  expect([base, reprs(gens)]).toEqual([[0, 1], ['Permutation(4)(0, 1)', 'Permutation(4)(1, 2)']]);
  const [n, tb, tg] = tensorGens(base, gens, [[1], [0]]);
  expect([n, tb, reprs(tg)]).toEqual([8, [0, 4], ['Permutation(7)(0, 2)', 'Permutation(7)(4, 5)']]);
  const [n2, pb, pg] = gensProducts([[0], [P([1, 0, 2, 3])], [[1], []], 0], [...getSymmetricGroupSgs(2), [[]], 0]);
  expect([n2, pb, reprs(pg)]).toEqual([8, [2, 4], ['Permutation(7)(2, 3)', 'Permutation(7)(4, 5)']]);
  const g = P([2, 1, 0, 3, 4, 5]);
  expect(canonicalFree([0, 2, 1, 3], [P([1, 0, 2, 3, 5, 4]), P([2, 3, 0, 1, 4, 5]), P([0, 1, 3, 2, 5, 4])], g, 4)).toEqual([0, 3, 1, 2, 5, 4]);
  expect(doubleCosetCanRep([[0, 1]], [0], [], [P([0, 1, 2, 3])], [], P([1, 0, 2, 3]))).toEqual([0, 1, 2, 3]);
});

it('canonicalizes with SymPy argument forms', () => {
  const g = P([1, 3, 0, 5, 4, 2, 6, 7]);
  const t0: [number[], Permutation[], number, 0] = [[0], [P([1, 0, 3, 2])], 1, 0];
  const t1: [number[], Permutation[], number, 1] = [[0], [P([1, 0, 3, 2])], 2, 1];
  const expected = [0, 2, 1, 4, 3, 5, 7, 6];
  // one index type: a flat list of dummies and a scalar metric symmetry
  expect(canonicalizeTensor(g, [0, 1, 2, 3, 4, 5], 0, t0, t1)).toEqual(expected);
  expect(canonicalizeTensor(g, [[0, 1, 2, 3, 4, 5]], 0, t0, t1)).toEqual(expected);
  expect(canonicalizeTensor(g.arrayForm, [[0, 1, 2, 3, 4, 5]], [0], t0, t1)).toEqual(expected);
  expect(canonicalizeTensor(g, [0, 1, 2, 3, 4, 5], [0], t0, t1)).toEqual(expected);
  expect(canonicalizeTensor([1, 0, 2, 3], [], [], [[], [P([0, 1, 2])], 2, 0])).toEqual([0, 1, 2, 3]);
  expect(() => canonicalizeTensor(g, [0, 1], 2 as unknown as 0)).toThrow('msym must be 0, 1 or None');
  expect(() => canonicalizeTensor(g, [[0, 1]], [2 as unknown as 0])).toThrow('msym entries');
  expect(() => canonicalizeTensor(new Sym('x'), [[0, 1]], [0])).toThrow('g must be a Permutation');
});

it('canonicalizes naively and certifies graphs (SymPy combinatorics.testutil)', async () => {
  const { canonicalizeNaive, graphCertificate, getSymmetricGroupSgs: sgs } = await import('../../src/tensor/tensorcan');
  const [base1, gens1] = sgs(1);
  const [base2, gens2] = sgs(2);
  expect(canonicalizeNaive([1, 3, 2, 0, 4, 5], [2, 3], 0, [base2, gens2, 2, 0])).toEqual([0, 2, 1, 3, 4, 5]);
  expect(canonicalizeNaive(new Permutation([1, 3, 5, 4, 2, 0, 6, 7]), [0, 1, 2, 3, 4, 5], 0, [base1, gens1, 6, 1])).toBe(0);
  expect(graphCertificate(new Map([[0, [1]], [1, [0]]]))).toEqual([0, 1, 2, 3]);
  expect(graphCertificate(new Map([[0, [1, 2]], [1, [0, 2]], [2, [0, 1]]]))).toEqual([0, 2, 1, 4, 3, 5, 6, 7]);
  const first = new Map([[0, [1, 2, 3, 5]], [1, [0, 2, 4]], [2, [0, 1, 3, 4]], [3, [0, 2, 4]], [4, [1, 2, 3, 5]], [5, [0, 4]]]);
  const second = new Map([[0, [1, 5]], [1, [0, 2, 3, 4]], [2, [1, 3, 5]], [3, [1, 2, 4, 5]], [4, [1, 3, 5]], [5, [0, 2, 3, 4]]]);
  expect(graphCertificate(first)).toEqual([0, 2, 4, 6, 1, 8, 10, 12, 3, 14, 16, 18, 5, 9, 15, 7, 11, 17, 13, 19, 20, 21]);
  expect(graphCertificate(second)).toEqual(graphCertificate(first));
});

it('finds a minimal BSGS or reports that the incremental base is not minimal (SymPy get_minimal_bsgs)', async () => {
  const { getMinimalBsgs, isNoMatch, Permutation } = await import('../../src');
  const show = (r: ReturnType<typeof getMinimalBsgs>) => isNoMatch(r) ? 'None' : JSON.stringify([r[0], r[1].map((p) => p.arrayForm)]);
  expect(show(getMinimalBsgs([2, 0], [new Permutation([1, 0, 2, 3, 5, 4]), new Permutation([2, 3, 0, 1, 4, 5])])))
    .toBe('[[0,2],[[1,0,2,3,5,4],[2,3,0,1,4,5],[0,1,3,2,5,4]]]');
  expect(show(getMinimalBsgs([0], [[1, 0, 2, 3]]))).toBe('[[0],[[1,0,2,3]]]');
  expect(show(getMinimalBsgs([], [[0, 2, 1, 3], [0, 1, 3, 2]]))).toBe('[[1,2],[[0,2,1,3],[0,1,3,2]]]');
  expect(show(getMinimalBsgs([], [[0, 1, 3, 2, 5, 4], [0, 2, 1, 3, 4, 5]]))).toBe('None');
});
