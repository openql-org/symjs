import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as sj from '../../packages/symjs/dist/index.js';
import { agrees, display, same } from './support/check.mjs';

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
  const reviewFile = path.join(root, 'examples/failure-review.json');
  const reviewed = !process.argv.includes('--original') && fs.existsSync(reviewFile)
    ? JSON.parse(fs.readFileSync(reviewFile, 'utf8')).results.find(row => row.index === index && row.source === item.source && row.python === item.python) : undefined;
  const setup = reviewed?.setup ?? item.setup;
  const javascript = reviewed?.javascript ?? item.javascript;
  console.log(item.source, '\nPython:', item.python, '\nTranslation:', reviewed ? 'latest reviewed input' : 'original input', '\nJavaScript:\n', setup, '\n', javascript);
  try {
    const value = new vm.Script(`(() => { ${setup}\nreturn ${javascript}; })()`).runInNewContext({ sj, Map, Set, same }, { timeout: 1000 });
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
