// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

/**
 * @file A vitest reporter that measures SymPy compatibility from the generated corpus tests.
 *
 * Every case of SymPy's doctests and unit tests is generated into a `*.corpus.test.ts` file as one
 * of three kinds: `it` (symjs gives SymPy's result), `it.fails` (the case translates to the public
 * API but the result differs) and `it.todo` (the case does not translate yet). The compatibility
 * rate of a corpus is the share of its cases that are `it` and pass. A passing case is exact when
 * symjs prints SymPy's `str()` output, and equivalent when it passed only by the mathematical
 * equivalence of `packages/symjs/tests/sympy-equivalent.ts` (the test records that in its meta).
 * The describe group names the SymPy source: `doctests of sympy.<package>.<module>` or
 * `sympy/<package>/.../test_<name>.py`.
 *
 * Usage: `bun run corpus:report` writes `docs/compat-report.md` and lists the equivalent cases in
 * `docs/compat-equivalent-cases.md`.
 *
 * The report also counts the unit-test extraction by source site (an assertion in SymPy's test
 * source, counted once however often a loop runs it): sites with extracted cases, and the sites
 * whose every record is an omission, by reason.
 */

import { writeFileSync } from 'node:fs';
import type { Reporter, TestCase, TestModule } from 'vitest/node';
import { readCases, readCorpusFile, readIndex, type Category } from './corpus';

type Corpus = 'doctests' | 'unit tests';

interface Tally {
  /** Passing cases with SymPy's printed result. */
  exact: number;
  /** Passing cases with an equivalent result in another form. */
  equivalent: number;
  fails: number;
  todo: number;
  /** An `it` that failed or an `it.fails` that passed: the generated file is out of date. */
  stale: number;
}

const empty = (): Tally => ({ exact: 0, equivalent: 0, fails: 0, todo: 0, stale: 0 });
const total = (t: Tally): number => t.exact + t.equivalent + t.fails + t.todo + t.stale;
const percent = (n: number, t: Tally): string => (total(t) === 0 ? '-' : `${((100 * n) / total(t)).toFixed(2)}%`);

interface SiteRecord { module: string; line?: number; reason?: string }

/** The unit-test extraction by source site: extracted sites and the omission reasons of the others. */
/**
 * How each omission reason is handled: `extract` (the extractor is to cover it) or `to decide` (whether symjs should
 * verify it: SymPy-internal and Python-specific behavior, SymPy's own expected failures, optional dependencies).
 */
const OMISSION_PLAN: Readonly<Record<string, string>> = {
  'marked-slow': 'to decide', 'marked-tooslow': 'to decide', 'marked-xfail': 'to decide', 'marked-skip': 'to decide',
  'upstream-skip': 'to decide', 'private-api': 'to decide', 'python-runtime-api': 'to decide', 'optional-dependency': 'to decide',
  'test-utility': 'to decide', 'deprecated-api': 'to decide',
};
const planOf = (reason: string): string => OMISSION_PLAN[reason] ?? (reason.startsWith('Python test class ') ? 'to decide' : 'extract');

function unitSites(): string[] {
  const index = readIndex<{ sympy: string; categories: Record<string, Category & { sourceSites: number; sourceLines: number }> }>('unittest');
  const key = (r: SiteRecord): string => `${r.module}:${r.line ?? ''}`;
  const extracted = new Set<string>();
  for (const c of readCases<SiteRecord>('unittest')) extracted.add(key(c));
  // omitted: lines without any case; partly omitted: lines with cases and omitted records of other inputs
  const omitted = new Map<string, Set<string>>();
  const partly = new Map<string, Set<string>>();
  for (const summary of Object.values(index.categories)) {
    for (const o of readCorpusFile<{ omitted: SiteRecord[] }>('unittest', summary.auditFile).omitted) {
      const reason = o.reason ?? 'unknown';
      const into = extracted.has(key(o)) ? partly : omitted;
      const sites = into.get(reason) ?? new Set<string>();
      into.set(reason, sites);
      sites.add(key(o));
    }
  }
  const assertions = Object.values(index.categories).reduce((n, c) => n + c.sourceSites, 0);
  const sources = Object.values(index.categories).reduce((n, c) => n + c.sourceLines, 0);
  const omittedSites = new Set([...omitted.values()].flatMap((s) => [...s]));
  const partlySites = new Set([...partly.values()].flatMap((s) => [...s]));
  const unrecorded = sources - extracted.size - omittedSites.size;
  const reasons = [...new Set([...omitted.keys(), ...partly.keys()])]
    .sort((a, b) => (omitted.get(b)?.size ?? 0) - (omitted.get(a)?.size ?? 0) || (partly.get(b)?.size ?? 0) - (partly.get(a)?.size ?? 0) || a.localeCompare(b));
  return [
    '', '## Unit-test extraction by source site', '',
    `A site is a line of SymPy's test source with assertions (${assertions} assertions on ${sources} lines), counted once however often a loop runs it. Omitted: the line has no case, only omitted records (a site with several reasons counts under each). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it). Plan: \`extract\` for a reason the extractor is to cover, \`to decide\` for one whose verification by symjs is still to be decided.`, '',
    '| Sites | Count |', '| --- | ---: |',
    `| in the test source | ${sources} |`,
    `| with extracted cases | ${extracted.size} |`,
    `| omitted | ${omittedSites.size} |`,
    `| partly omitted | ${partlySites.size} |`,
    `| unrecorded | ${unrecorded} |`,
    '', '| Omission reason | Plan | Omitted sites | Partly omitted sites |', '| --- | --- | ---: | ---: |',
    ...reasons.map((reason) => `| ${reason} | ${planOf(reason)} | ${omitted.get(reason)?.size ?? 0} | ${partly.get(reason)?.size ?? 0} |`),
  ];
}

function origin(test: TestCase): { corpus: Corpus; category: string } | undefined {
  const group = test.parent.type === 'suite' ? test.parent.name : '';
  const doc = /^doctests of sympy\.(\w+)/.exec(group);
  if (doc) return { corpus: 'doctests', category: doc[1] ?? '' };
  const unit = /^sympy\/(\w+)\/.*\.py$/.exec(group);
  if (unit) return { corpus: 'unit tests', category: unit[1] ?? '' };
  return undefined;
}

/** A table cell: pipes escaped, long values shortened. */
const cell = (s: string): string => (s.length > 200 ? `${s.slice(0, 200)}…` : s).replace(/\|/g, '\\|').replace(/`/g, "'").replace(/\n/g, ' ');

function table(rows: Map<string, Tally>): string[] {
  const lines = ['| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  const all = empty();
  const row = (t: Tally): string => `${percent(t.exact + t.equivalent, t)} | ${percent(t.exact, t)} | ${t.exact} | ${t.equivalent} | ${t.fails} | ${t.todo} | ${t.stale}`;
  for (const [name, t] of [...rows].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`| ${name} | ${row(t)} |`);
    all.exact += t.exact;
    all.equivalent += t.equivalent;
    all.fails += t.fails;
    all.todo += t.todo;
    all.stale += t.stale;
  }
  lines.push(`| **all** | **${percent(all.exact + all.equivalent, all)}** | **${percent(all.exact, all)}** | ${all.exact} | ${all.equivalent} | ${all.fails} | ${all.todo} | ${all.stale} |`);
  return lines;
}

export default class CorpusReport implements Reporter {
  onTestRunEnd(modules: ReadonlyArray<TestModule>): void {
    const tallies = new Map<Corpus, Map<string, Tally>>([['doctests', new Map()], ['unit tests', new Map()]]);
    const stale: string[] = [];
    const equivalents: string[] = [];
    for (const module of modules) {
      if (!module.moduleId.endsWith('.corpus.test.ts')) continue;
      for (const test of module.children.allTests()) {
        const o = origin(test);
        if (o === undefined) continue;
        const byCategory = tallies.get(o.corpus);
        if (byCategory === undefined) continue;
        const t = byCategory.get(o.category) ?? empty();
        byCategory.set(o.category, t);
        const state = test.result().state;
        if (test.options.mode === 'todo') t.todo++;
        else if (state !== 'passed') {
          t.stale++;
          stale.push(`${test.module.relativeModuleId} > ${test.fullName}`);
        } else if (test.options.fails === true) t.fails++;
        else {
          const seen = test.meta().sympyEquivalent;
          if (seen === undefined) t.exact++;
          else {
            t.equivalent++;
            equivalents.push(`| ${o.corpus} | ${test.module.relativeModuleId} > ${test.fullName} | \`${cell(seen.got)}\` | \`${cell(seen.expected)}\` |`);
          }
        }
      }
    }
    const lines = [
      '# SymPy agreement of generated corpus tests (`bun run corpus:report`)',
      '',
      'Generated from the `*.corpus.test.ts` files; do not edit.',
      'Rate = cases that give SymPy\'s result / all cases; Exact rate = cases printed as SymPy prints them / all cases.',
      'Exact: the same `str()` output. Equivalent: a mathematically equal result in another form (listed in [compat-equivalent-cases.md](compat-equivalent-cases.md)).',
      'Fails: translated, the result differs. Todo: not translated yet.',
    ];
    for (const [corpus, rows] of tallies) lines.push('', `## ${corpus[0]?.toUpperCase() ?? ''}${corpus.slice(1)}`, '', ...table(rows));
    lines.push(...unitSites());
    if (stale.length > 0) lines.push('', '## Stale cases', '', ...stale.map((s) => `- ${s}`));
    writeFileSync(new URL('../../docs/compat-report.md', import.meta.url), lines.join('\n') + '\n');
    const listed = [
      '# Generated corpus cases that pass by equivalence only (`bun run corpus:report`)',
      '',
      'Generated from the `*.corpus.test.ts` files; do not edit.',
      'symjs gives a mathematically equal result printed differently from SymPy (`packages/symjs/tests/sympy-equivalent.ts`).',
      '',
      '| Corpus | Case | symjs | SymPy |',
      '| --- | --- | --- | --- |',
      ...equivalents.sort(),
    ];
    writeFileSync(new URL('../../docs/compat-equivalent-cases.md', import.meta.url), listed.join('\n') + '\n');
  }
}
