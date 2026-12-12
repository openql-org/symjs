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
 * whose every record is an omission, by reason. The doctest extraction is counted by example: the examples with a
 * case, and the omitted ones by reason.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import type { Reporter, TestCase, TestModule } from 'vitest/node';
import { doctestExtraction, readCases, readCorpusFile, readIndex, type Category, type DoctestIndex } from './corpus';

type Corpus = 'doctests' | 'unit tests';

interface Tally {
  /** Passing cases that match the expected output or a verified correction. */
  exact: number;
  /** Passing cases with an equivalent result in another form. */
  equivalent: number;
  fails: number;
  todo: number;
  /** An `it` that failed or an `it.fails` that passed: the generated file is out of date. */
  stale: number;
}

const empty = (): Tally => ({ exact: 0, equivalent: 0, fails: 0, todo: 0, stale: 0 });
const passed = (t: Tally): number => t.exact + t.equivalent;
const total = (t: Tally): number => passed(t) + t.fails + t.todo + t.stale;
const percent = (n: number, t: Tally): string => (total(t) === 0 ? '-' : `${((100 * n) / total(t)).toFixed(2)}%`);

interface SiteRecord { module: string; line?: number; reason?: string; detail?: unknown }

interface OutOfScopeGroup { reason: string; group: string; why?: string; status?: string; sites?: Record<string, string> }
interface OutOfScopeRule { group: string; reason: string; detail: string; why: string; status?: string }

/**
 * The omitted records that symjs does not verify (unittest-omission-decisions.json for the unit-test sites,
 * doctest-omission-decisions.json for the doctest examples): an assertion about SymPy's internals, Python's runtime or
 * an optional library, which no public symjs call can establish, or one for which SymPy gives no usable expected
 * value. A group lists its source lines, as ranges per test module; a rule matches the omission reason and detail of a
 * record.
 */
function outOfScope(file: string): (reason: string, site: string, detail: string) => OutOfScopeGroup | undefined {
  const { groups = [], rules } = JSON.parse(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')) as { groups?: OutOfScopeGroup[]; rules: OutOfScopeRule[] };
  const bySite = new Map<string, OutOfScopeGroup>();
  for (const g of groups) {
    for (const [module, spans] of Object.entries(g.sites ?? {})) {
      for (const span of spans.split(',')) {
        const [a = 0, b = a] = span.split('-').map(Number);
        for (let line = a; line <= b; line++) bySite.set(`${g.reason}\t${module}:${line}`, g);
      }
    }
  }
  const matchers = rules.map((r) => ({ reason: new RegExp(r.reason), detail: new RegExp(r.detail), group: { reason: r.reason.replace(/^\^|\$$/g, ''), group: r.group, why: r.why, ...(r.status === undefined ? {} : { status: r.status }) } }));
  // a reason of a test-defined Python class names the class: its line decisions are those of all such classes
  return (reason, site, detail) =>
    bySite.get(`${reason.startsWith('Python test class ') ? 'Python test class' : reason}\t${site}`)
    ?? matchers.find((m) => m.reason.test(reason) && m.detail.test(detail))?.group;
}

/** The unit-test extraction by source site: extracted sites and the omission reasons of the others. */
function unitSites(): string[] {
  const index = readIndex<{ sympy: string; categories: Record<string, Category & { sourceSites: number; sourceLines: number }> }>('unittest');
  const key = (r: SiteRecord): string => `${r.module}:${r.line ?? ''}`;
  const extracted = new Set<string>();
  for (const c of readCases<SiteRecord>('unittest')) extracted.add(key(c));
  const decisionOf = outOfScope('unittest-omission-decisions.json');
  // omitted: lines without any case (to extract, or out of scope); partly omitted: lines with cases and omitted records of other inputs
  const omitted = new Map<string, Set<string>>();
  const excluded = new Map<string, Set<string>>();
  // lines that wait for a public symjs API that SymPy has
  const gaps = new Map<string, Set<string>>();
  const partly = new Map<string, Set<string>>();
  const groupSites = new Map<string, { group: OutOfScopeGroup; sites: Set<string> }>();
  const add = (into: Map<string, Set<string>>, reason: string, site: string): void => {
    const sites = into.get(reason) ?? new Set<string>();
    into.set(reason, sites);
    sites.add(site);
  };
  for (const summary of Object.values(index.categories)) {
    for (const o of readCorpusFile<{ omitted: SiteRecord[] }>('unittest', summary.auditFile).omitted) {
      const reason = o.reason ?? 'unknown';
      const site = key(o);
      if (extracted.has(site)) add(partly, reason, site);
      else {
        const group = decisionOf(reason, site, typeof o.detail === 'string' ? o.detail : '');
        if (group === undefined) add(omitted, reason, site);
        else if (group.status === 'api gap') add(gaps, reason, site);
        else {
          add(excluded, reason, site);
          const entry = groupSites.get(group.group) ?? { group, sites: new Set<string>() };
          groupSites.set(group.group, entry);
          entry.sites.add(site);
        }
      }
    }
  }
  const assertions = Object.values(index.categories).reduce((n, c) => n + c.sourceSites, 0);
  const sources = Object.values(index.categories).reduce((n, c) => n + c.sourceLines, 0);
  const union = (m: Map<string, Set<string>>): Set<string> => new Set([...m.values()].flatMap((s) => [...s]));
  const excludedSites = union(excluded);
  // a line with a reason still to extract is not out of scope, even when another of its reasons is
  const toExtract = union(omitted);
  const gapSites = union(gaps);
  for (const site of toExtract) gapSites.delete(site);
  for (const site of [...toExtract, ...gapSites]) excludedSites.delete(site);
  const partlySites = union(partly);
  const unrecorded = sources - extracted.size - toExtract.size - gapSites.size - excludedSites.size;
  const size = (m: Map<string, Set<string>>, reason: string): number => m.get(reason)?.size ?? 0;
  const reasons = [...new Set([...omitted.keys(), ...gaps.keys(), ...excluded.keys(), ...partly.keys()])]
    .sort((a, b) => size(omitted, b) - size(omitted, a) || size(gaps, b) - size(gaps, a) || size(excluded, b) - size(excluded, a) || size(partly, b) - size(partly, a) || a.localeCompare(b));
  const groups = [...groupSites.values()].sort((a, b) => b.sites.size - a.sites.size || a.group.group.localeCompare(b.group.group));
  return [
    '', '## Unit-test extraction by source site', '',
    `A site is a line of SymPy's test source with assertions (${assertions} assertions on ${sources} lines), counted once however often a loop runs it. To extract: the line has no case yet, only omitted records (a site with several reasons counts under each). Waiting for a symjs API: SymPy's public API has the operation or input form the assertion uses and symjs does not yet. Out of scope: the line has no case, and its assertion is about SymPy's internals, Python's runtime or an optional library, which no public symjs call can establish (the groups below). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it).`, '',
    '| Sites | Count |', '| --- | ---: |',
    `| in the test source | ${sources} |`,
    `| with extracted cases | ${extracted.size} |`,
    `| to extract | ${toExtract.size} |`,
    `| waiting for a symjs API | ${gapSites.size} |`,
    `| out of scope | ${excludedSites.size} |`,
    `| partly omitted | ${partlySites.size} |`,
    `| unrecorded | ${unrecorded} |`,
    '', '| Omission reason | To extract | Waiting for a symjs API | Out of scope | Partly omitted |', '| --- | ---: | ---: | ---: | ---: |',
    ...reasons.map((reason) => `| ${reason} | ${size(omitted, reason)} | ${size(gaps, reason)} | ${size(excluded, reason)} | ${size(partly, reason)} |`),
    '', '| Out-of-scope group | Sites | Why |', '| --- | ---: | --- |',
    ...groups.map(({ group: g, sites }) => `| ${g.group} | ${sites.size} | ${g.why ?? ''} |`),
  ];
}

/** The doctest extraction by example: extracted examples and the omission reasons of the others. */
function doctestExamples(): string[] {
  const index = readIndex<DoctestIndex>('doctest');
  const extraction = doctestExtraction(index);
  const extracted = Object.values(index.categories).reduce((n, c) => n + c.cases, 0);
  const decisionOf = outOfScope('doctest-omission-decisions.json');
  type Counts = { extract: number; gap: number; excluded: number };
  const reasons = new Map<string, Counts>();
  const groups = new Map<string, { group: OutOfScopeGroup; examples: number }>();
  const all: Counts = { extract: 0, gap: 0, excluded: 0 };
  const records: SiteRecord[] = extraction.omitted;
  for (const o of records) {
    const reason = o.reason ?? 'unknown';
    const counts = reasons.get(reason) ?? { extract: 0, gap: 0, excluded: 0 };
    reasons.set(reason, counts);
    const group = decisionOf(reason, o.module, typeof o.detail === 'string' ? o.detail : '');
    const state = group === undefined ? 'extract' : group.status === 'api gap' ? 'gap' : 'excluded';
    counts[state]++;
    all[state]++;
    if (group !== undefined && state === 'excluded') {
      const entry = groups.get(group.group) ?? { group, examples: 0 };
      groups.set(group.group, entry);
      entry.examples++;
    }
  }
  const omitted = all.extract + all.gap + all.excluded;
  const rows = [...reasons].sort(([a, x], [b, y]) => y.extract - x.extract || y.gap - x.gap || y.excluded - x.excluded || a.localeCompare(b));
  const listed = [...groups.values()].sort((a, b) => b.examples - a.examples || a.group.group.localeCompare(b.group.group));
  return [
    '', '## Doctest extraction by example', '',
    `An example is one \`>>>\` statement of a SymPy docstring (${extraction.examined} in the extracted modules). Extracted: the example is a case. The other examples with an output are omitted, each with a reason. To extract: no decision covers the omission yet. Waiting for a symjs API: SymPy's public API has the operation or printed form the example uses and symjs does not yet. Out of scope: the example is about Python's runtime, SymPy's internals or an optional library, which no public symjs call can establish, or SymPy gives no usable expected value for it (the groups below). Without output: setup statements, which only run.`, '',
    '| Examples | Count |', '| --- | ---: |',
    `| in the docstrings | ${extraction.examined} |`,
    `| extracted | ${extracted} |`,
    `| to extract | ${all.extract} |`,
    `| waiting for a symjs API | ${all.gap} |`,
    `| out of scope | ${all.excluded} |`,
    `| without output | ${extraction.examined - extracted - omitted} |`,
    '', '| Omission reason | To extract | Waiting for a symjs API | Out of scope |', '| --- | ---: | ---: | ---: |',
    ...rows.map(([reason, c]) => `| ${reason} | ${c.extract} | ${c.gap} | ${c.excluded} |`),
    '', '| Out-of-scope group | Examples | Why |', '| --- | ---: | --- |',
    ...listed.map(({ group: g, examples }) => `| ${g.group} | ${examples} | ${g.why ?? ''} |`),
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
  const lines = ['| Category | Pass rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |', '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
  const all = empty();
  const counts = (t: Tally): string => `${t.exact} | ${t.equivalent} | ${t.fails} | ${t.todo} | ${t.stale}`;
  for (const [name, t] of [...rows].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`| ${name} | ${percent(passed(t), t)} | ${percent(t.exact, t)} | ${counts(t)} |`);
    all.exact += t.exact;
    all.equivalent += t.equivalent;
    all.fails += t.fails;
    all.todo += t.todo;
    all.stale += t.stale;
  }
  lines.push(`| **all** | **${percent(passed(all), all)}** | **${percent(all.exact, all)}** | ${counts(all)} |`);
  return lines;
}

export default class CorpusReport implements Reporter {
  onTestRunEnd(modules: ReadonlyArray<TestModule>): void {
    const tallies = new Map<Corpus, Map<string, Tally>>([['doctests', new Map()], ['unit tests', new Map()]]);
    const stale: string[] = [];
    const equivalents: string[] = [];
    const corrections: string[] = [];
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
          const meta = test.meta();
          const correction = meta.sympyReferenceCorrection;
          const seen = correction ?? meta.sympyEquivalent;
          if (seen === undefined) t.exact++;
          else {
            const row = `| ${o.corpus} | ${test.module.relativeModuleId} > ${test.fullName} | \`${cell(seen.got)}\` | \`${cell(seen.expected)}\` |`;
            if (correction === undefined) {
              t.equivalent++;
              equivalents.push(row);
            } else {
              t.exact++;
              corrections.push(`${row} ${cell(correction.reason)} |`);
            }
          }
        }
      }
    }
    const lines = [
      '# Pass rates of generated SymPy corpus tests (`bun run corpus:report`)',
      '',
      'Generated from the `*.corpus.test.ts` files; do not edit.',
      'Pass rate = (Exact + Equivalent) / all cases. Exact rate = Exact / all cases.',
      'Exact includes matches to the extracted output and verified corrections to the reference. Equivalent is the same mathematical value in another form. See [compat-equivalent-cases.md](compat-equivalent-cases.md).',
      'Fails: translated, the result differs. Todo: not translated yet.',
    ];
    for (const [corpus, rows] of tallies) lines.push('', `## ${corpus[0]?.toUpperCase() ?? ''}${corpus.slice(1)}`, '', ...table(rows));
    lines.push(...doctestExamples());
    lines.push(...unitSites());
    if (stale.length > 0) lines.push('', '## Stale cases', '', ...stale.map((s) => `- ${s}`));
    writeFileSync(new URL('../../docs/compat-report.md', import.meta.url), lines.join('\n') + '\n');
    const listed = [
      '# Equivalent results and corrected references (`bun run corpus:report`)',
      '',
      'Generated from the `*.corpus.test.ts` files; do not edit.',
      'The first table lists cases counted as Equivalent. These results have the same mathematical meaning and a different printed form.',
      '',
      '| Corpus | Case | symjs | SymPy |',
      '| --- | --- | --- | --- |',
      ...equivalents.sort(),
      '',
      '## Mathematical corrections to the extracted reference',
      '',
      'These cases are counted as Exact. Each test checks the result against the mathematical criterion below and retains the extracted expectation for reference.',
      '',
      '| Corpus | Case | symjs | Extracted SymPy expectation | Mathematical criterion |',
      '| --- | --- | --- | --- | --- |',
      ...corrections.sort(),
    ];
    writeFileSync(new URL('../../docs/compat-equivalent-cases.md', import.meta.url), listed.join('\n') + '\n');
  }
}
