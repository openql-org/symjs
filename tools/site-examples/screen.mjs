import fs from 'node:fs';
import vm from 'node:vm';
import * as sj from '../../packages/symjs/dist/index.js';
import { agrees, display, same } from './support/check.mjs';

const cache = '/private/tmp/symjs-web-examples';
const candidates = JSON.parse(fs.readFileSync(`${cache}/candidates.json`, 'utf8'));
const key = item => JSON.stringify([item.source, item.block, item.example, item.origin, item.followUp, item.setup, item.javascript, item.expected]);
const previous = process.argv.includes('--reuse') && fs.existsSync(`${cache}/screened.json`)
  ? new Map(JSON.parse(fs.readFileSync(`${cache}/screened.json`, 'utf8')).map(item => [key(item), item])) : new Map();
const result = [];
for (const [index, item] of candidates.entries()) {
  if (previous.has(key(item))) { result.push(previous.get(key(item))); continue; }
  const start = performance.now();
  let evaluated;
  try {
    evaluated = new vm.Script(`(() => { ${item.setup}\nreturn ${item.javascript}; })()`, {
      filename: `website-example-${index}.js`,
    }).runInNewContext({ sj, Map, Set, same }, { timeout: 500 });
    const passed = new vm.Script('agrees(value, expected)').runInNewContext({ agrees, value: evaluated, expected: item.expected }, { timeout: 500 });
    result.push({ ...item, status: passed ? 'passed' : 'mismatch', got: display(evaluated), milliseconds: performance.now() - start });
  } catch (error) {
    result.push({ ...item, status: 'error', error: String(error), milliseconds: performance.now() - start });
  }
  if ((index + 1) % 250 === 0) {
    fs.writeFileSync(`${cache}/screened.json`, JSON.stringify(result));
    console.log(`${index + 1}/${candidates.length}: ${result.filter(x => x.status === 'passed').length} passed`);
  }
}
fs.writeFileSync(`${cache}/screened.json`, JSON.stringify(result));
console.log(JSON.stringify(Object.groupBy(result, x => x.status), (key, value) => key === 'passed' || key === 'mismatch' || key === 'error' ? value.length : value));
