import fs from 'node:fs';
import vm from 'node:vm';
import * as sj from '../../packages/symjs/dist/index.js';
import { agrees, display, same } from './support/check.mjs';

// Repair the specific old translator error f(expr)(args) for predicate methods.
// No expected result or original failure record is changed.
function predicates(code) {
  for (const name of ['isPolynomial', 'isRationalFunction', 'isAlgebraicExpr', 'isConstant']) {
    const prefix = `sj.${name}(`;
    const at = code.indexOf(prefix);
    if (at < 0) continue;
    const start = at + prefix.length;
    let depth = 0, quote = '', escaped = false, end = start;
    for (; end < code.length; end++) {
      const c = code[end];
      if (quote) {
        if (escaped) escaped = false;
        else if (c === '\\') escaped = true;
        else if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) break; depth--; }
    }
    if (code[end + 1] === '(') code = code.slice(0, at) + `(${code.slice(start, end)}).${name}` + code.slice(end + 1);
  }
  return code;
}

const root = new URL('../../examples/', import.meta.url);
const rows = JSON.parse(fs.readFileSync(new URL('failures.json', root), 'utf8')).cases;
const location = item => JSON.stringify([item.source, item.block, item.example]);
const freshPath = '/private/tmp/symjs-web-examples/candidates.json';
const refreshed = process.argv.includes('--refresh-inputs') && fs.existsSync(freshPath)
  ? new Map(JSON.parse(fs.readFileSync(freshPath, 'utf8')).filter(item => item.origin === 'published-example').map(item => [location(item), item])) : new Map();
function canonical(reference) {
  if (reference.kind === 'map') return JSON.stringify({ kind: 'map', value: reference.value.map(([a,b]) => [canonical(a), canonical(b)]).sort() });
  if (reference.kind === 'set') return JSON.stringify({ kind: 'set', value: reference.value.map(canonical).sort() });
  return JSON.stringify(reference);
}
const results = [];
for (const [index, item] of rows.entries()) {
  const fresh = refreshed.get(location(item));
  // Only use a new translation when the independently recomputed reference is
  // unchanged. A changed Python state is not evidence that an old failure is fixed.
  const useFresh = fresh !== undefined && canonical(fresh.expected) === canonical(item.expected);
  const setup = useFresh ? fresh.setup : item.setup;
  const javascript = predicates(useFresh ? fresh.javascript : item.javascript).replace(/\bas_Add\s*:/g, 'asAdd:');
  const result = { index, source: item.source, python: item.python, javascript, setup, refreshedInput: useFresh, previousStatus: item.status };
  try {
    const value = new vm.Script(`(() => { ${setup}\nreturn ${javascript}; })()`).runInNewContext({ sj, Map, Set, same }, { timeout: 500 });
    const passed = new vm.Script('agrees(value, expected)').runInNewContext({ agrees, value, expected: item.expected }, { timeout: 500 });
    Object.assign(result, { status: passed ? 'resolved' : 'mismatch', got: display(value) });
    if (passed) result.category = javascript !== item.javascript || setup !== item.setup ? 'translation-fixed'
      : /asIndependent|trailing|eigenvals\(\{/.test(javascript) ? 'api-fixed' : 'comparison-or-existing-support';
  } catch (error) { Object.assign(result, { status: 'error', error: String(error) }); }
  if (item.javascript.includes('.eigenvals()')) result.decision = 'Default list versus multiplicity map is a breaking API decision; unchanged.';
  if (item.javascript.includes('sj.density(')) result.decision = 'Callable distribution versus distribution object requires a public API decision.';
  if (item.javascript.includes('new sj.Poly(')) result.decision = 'Public polynomial constructor versus existing private representation requires API design and migration.';
  results.push(result);
  if ((index + 1) % 250 === 0) console.log(`${index + 1}/${rows.length}: ${results.filter(r => r.status === 'resolved').length} resolved`);
}
const summary = { checkedAt: new Date().toISOString(), branch: 'examples/web-tutorial-compat',
  originalFailures: rows.length, resolved: results.filter(r => r.status === 'resolved').length,
  remaining: results.filter(r => r.status !== 'resolved').length,
  resolvedByCategory: Object.fromEntries(Object.entries(Object.groupBy(results.filter(r => r.status === 'resolved'), r => r.category)).map(([k,v]) => [k,v.length])),
  pendingDecisions: results.filter(r => r.decision).map(({ index, python, source, decision }) => ({ index, python, source, decision })),
  results };
fs.writeFileSync(new URL('failure-review.json', root), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ original: summary.originalFailures, resolved: summary.resolved, remaining: summary.remaining, categories: summary.resolvedByCategory }));
