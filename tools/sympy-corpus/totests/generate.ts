// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * Generate the corpus and verify the emitted tests in successive Vitest runs, until every emitted
 * test type-checks and reproduces its replay (the cases that do not are written as it.todo by the
 * next round).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const args = process.argv.slice(2);
if (!args.some(arg => /^--maxWorkers(?:=|$)/.test(arg))) args.push('--maxWorkers=2');
const vitest = `${root}node_modules/.bin/vitest`;
const TYPE_ERRORS = `${root}tools/sympy-corpus/totests/type-errors.json`;
const UNREPRODUCED = `${root}tools/sympy-corpus/totests/unreproduced.json`;
const ROUNDS = 4;
const count = (path: string): number => (JSON.parse(readFileSync(path, 'utf8')) as unknown[]).length;

/** One round: generate, then run the tests. Returns how many new cases failed to type-check or reproduce. */
function round(recheck: boolean): number {
  const env: Record<string, string | undefined> = { ...process.env, UPDATE_CORPUS_TESTS: '1' };
  if (!recheck) delete env['CORPUS_RECHECK_TYPES'];
  const typeErrorsBefore = recheck ? 0 : count(TYPE_ERRORS);
  const generate = spawnSync(vitest, ['run', '--config', 'tools/sympy-corpus/totests/vitest.config.ts',
    'tools/sympy-corpus/totests/generate.test.ts', '--silent=false', ...args],
  { cwd: root, stdio: 'inherit', env });
  if (generate.status !== 0) process.exit(generate.status ?? 1);
  const newTypeErrors = count(TYPE_ERRORS) - typeErrorsBefore;

  const rangesFile = `${root}node_modules/.corpus-ranges.json`;
  const ranges = new Map<string, [number, number, string][]>(JSON.parse(readFileSync(rangesFile, 'utf8')));
  rmSync(rangesFile);
  const report = `${root}node_modules/.corpus-tests.json`;
  rmSync(report, { force: true });
  spawnSync(vitest, ['run', '--reporter=json', `--outputFile=${report}`, '--includeTaskLocation',
    '.corpus.test.ts', ...args], { cwd: root, stdio: 'inherit' });
  const unreproduced: string[] = recheck ? [] : JSON.parse(readFileSync(UNREPRODUCED, 'utf8'));
  const results = JSON.parse(readFileSync(report, 'utf8')) as { testResults: { name: string; message?: string; assertionResults: { status: string; location?: { line: number } }[] }[] };
  rmSync(report);
  const stale = new Set<string>();
  const failedFiles: string[] = [];
  for (const file of results.testResults) {
    if (file.message) failedFiles.push(`${file.name}: ${file.message.split('\n')[0] ?? ''}`);
    for (const a of file.assertionResults) {
      if (a.status !== 'failed') continue;
      const line = a.location?.line ?? 0;
      const hit = ranges.get(file.name)?.find(([x, y]) => line >= x && line <= y);
      if (hit) stale.add(hit[2]);
      else failedFiles.push(`${file.name}:${line}`);
    }
  }
  if (failedFiles.length > 0) {
    console.log(`failures outside the cases:\n${failedFiles.join('\n')}`);
    process.exit(1);
  }
  writeFileSync(UNREPRODUCED, JSON.stringify([...new Set([...unreproduced, ...stale])].sort(), null, 1) + '\n');
  console.log(`new type errors: ${newTypeErrors}, unreproduced: ${stale.size}`);
  return newTypeErrors + stale.size;
}

let pending = round(Boolean(process.env['CORPUS_RECHECK_TYPES']));
for (let i = 1; i < ROUNDS && pending > 0; i++) pending = round(false);
if (pending > 0) {
  console.log(`not settled after ${ROUNDS} rounds`);
  process.exit(1);
}
