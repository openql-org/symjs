import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
fs.mkdirSync(path.join(root, 'examples/_support'), { recursive: true });
fs.writeFileSync(path.join(root, 'examples/_support/check.mjs'),
  fs.readFileSync(new URL('./support/check.mjs', import.meta.url), 'utf8').replace("'../../../packages/symjs/dist/index.js'", "'../../packages/symjs/dist/index.js'"));
const screened = JSON.parse(fs.readFileSync('/private/tmp/symjs-web-examples/screened.json', 'utf8'));
const passing = screened.filter(x => x.status === 'passed' && x.milliseconds < 150);
const published = passing.filter(x => x.origin === 'published-example');
const followups = passing.filter(x => x.origin === 'derived-follow-up');
const count = Math.min(80, Math.floor(passing.length / 100));
if (count < 60) throw new Error(`Need at least 6000 independently checked examples, have ${passing.length}`);
const selected = [...published.slice(0, count * 100), ...followups.slice(0, Math.max(0, count * 100 - published.length))];
selected.sort((a, b) => a.source.localeCompare(b.source) || a.block - b.block || a.example - b.example || a.origin.localeCompare(b.origin));
const manifest = [];
for (let i = 0; i < 100; i++) {
  const cases = selected.slice(i * count, (i + 1) * count);
  const urls = [...new Set(cases.map(x => x.source))];
  const dominant = new URL(cases[0].source);
  const slug = dominant.hostname.includes('gochikika') ? 'gochikika' : dominant.pathname.replace(/.*\/(\w+)\.html$/, '$1').replace(/[^a-zA-Z0-9]+/g, '-');
  const name = `${String(i + 1).padStart(3, '0')}-${slug}.js`;
  const lines = [
    '// SPDX-License-Identifier: MIT',
    '// Website examples translated to the symjs distribution API.',
    '// Published examples and our follow-up checks are labelled separately.',
    '// SymPy reference: 1.14.0. Source HTML hashes: sources.json.',
    ...urls.map(url => `// Source: ${url}`),
    "import * as sj from '../packages/symjs/dist/index.js';",
    "import { suite, same } from './_support/check.mjs';",
    `const { check, finish } = suite(${JSON.stringify(name)});`, '',
  ];
  for (const [index, item] of cases.entries()) {
    const label = `${String(index + 1).padStart(2, '0')} ${item.python}`;
    lines.push(`// ${item.origin}${item.followUp ? ': ' + item.followUp : ''} | ${item.source}`);
    lines.push(`check(${JSON.stringify(label)}, () => {`);
    if (item.setup) lines.push(...item.setup.split('\n').map(line => '  ' + line));
    lines.push(`  return ${item.javascript};`, `}, ${JSON.stringify(item.expected)});`, '');
  }
  lines.push('finish();', '');
  fs.writeFileSync(path.join(root, 'examples', name), lines.join('\n'));
  manifest.push({ file: name, cases: cases.length, published: cases.filter(x => x.origin === 'published-example').length,
    followups: cases.filter(x => x.origin === 'derived-follow-up').length, sources: urls,
    examples: cases.map(({ python, source, origin, block, example, followUp, workflowSource }) => ({ python, source, origin, block, example, followUp, workflowSource })) });
}
const failures = screened.filter(x => x.status !== 'passed' && x.origin === 'published-example');
fs.writeFileSync(path.join(root, 'examples', 'manifest.json'), JSON.stringify({ files: manifest, totalFiles: manifest.length,
  casesPerFile: count, cases: count * 100, published: selected.filter(x => x.origin === 'published-example').length,
  followups: selected.filter(x => x.origin === 'derived-follow-up').length,
  selection: 'All published examples that passed the distribution check within 150ms, followed by explicitly labelled follow-up checks. Untranslated and failing examples are retained separately; this is not a whole-site compatibility percentage.' }, null, 2) + '\n');
fs.writeFileSync(path.join(root, 'examples', 'failures.json'), JSON.stringify({ classification: 'Needs review: includes translation limitations, API differences and mathematical failures; not all are library bugs.', cases: failures }, null, 2) + '\n');
console.log(JSON.stringify({ files: 100, casesPerFile: count, total: count * 100, published: published.length, failures: failures.length }));
