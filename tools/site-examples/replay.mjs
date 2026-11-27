import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as sj from '../../packages/symjs/dist/index.js';
import { agrees, display } from './support/check.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const rows = JSON.parse(fs.readFileSync(path.join(root, 'examples/failures.json'), 'utf8')).cases;
const argument = process.argv[2];
if (argument === '--list' || argument === undefined) {
  const needle = process.argv[3] ?? '';
  for (const [index, item] of rows.entries()) {
    if (item.python.includes(needle)) console.log(`${index}\t${item.python.replace(/\s+/g, ' ')}\t${item.source}`);
  }
} else {
  const index = Number(argument);
  const item = rows[index];
  if (!Number.isInteger(index) || !item) throw new Error('Specify an index from --list');
  console.log(item.source, '\nPython:', item.python, '\nJavaScript:\n', item.setup, '\n', item.javascript);
  try {
    const value = new vm.Script(`(() => { ${item.setup}\nreturn ${item.javascript}; })()`).runInNewContext({ sj, Map, Set }, { timeout: 1000 });
    const passed = new vm.Script('agrees(value, expected)').runInNewContext({ agrees, value, expected: item.expected }, { timeout: 1000 });
    console.log('Actual:', display(value));
    console.log('Expected:', JSON.stringify(item.expected));
    console.log(passed ? 'PASS (fixed since the initial scan)' : 'FAIL');
    if (!passed) process.exitCode = 1;
  } catch (error) {
    console.error(error.stack);
    process.exitCode = 1;
  }
}
