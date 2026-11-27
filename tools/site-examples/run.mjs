import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '../..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'examples/manifest.json'), 'utf8'));
const files = fs.readdirSync(path.join(root, 'examples')).filter(name => /^\d{3}-.+\.js$/.test(name)).sort();
if (files.length !== 100 || manifest.files.length !== 100) throw new Error(`Expected 100 example files, found ${files.length}`);
const results = [];
let next = 0;
async function worker() {
  while (next < files.length) {
    const file = files[next++];
    const result = await new Promise(resolve => {
      const child = spawn(process.execPath, [path.join(root, 'examples', file)], { cwd: root,
        env: { ...process.env, SYMJS_EXAMPLES_QUIET: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '', stderr = '';
      const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
      child.stdout.on('data', data => { stdout += data; });
      child.stderr.on('data', data => { stderr += data; });
      child.on('error', error => { clearTimeout(timer); resolve({ file, exitCode: null, error: String(error) }); });
      child.on('close', (exitCode, signal) => {
        clearTimeout(timer);
        const last = stdout.split('\n').find(line => line.startsWith('EXAMPLE_RESULT '));
        resolve({ file, exitCode, signal, ...(last ? JSON.parse(last.slice(15)) : { error: stderr || 'No result (possibly timeout)' }) });
      });
    });
    const expected = manifest.files.find(entry => entry.file === file)?.cases;
    if (result.cases !== expected) result.error = `Expected ${expected} cases, ran ${result.cases}`;
    results.push(result);
    console.log(`${result.exitCode === 0 && !result.error ? 'PASS' : 'FAIL'} ${file}: ${result.passed ?? 0}/${expected}`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
results.sort((a, b) => a.file.localeCompare(b.file));
const failed = results.filter(r => r.exitCode !== 0 || r.error);
const summary = { checkedAt: new Date().toISOString(), node: process.version, files: results.length,
  passedFiles: results.length - failed.length, failedFiles: failed.length,
  cases: results.reduce((n, r) => n + (r.cases ?? 0), 0),
  passed: results.reduce((n, r) => n + (r.passed ?? 0), 0), results };
fs.writeFileSync(path.join(root, 'examples/results.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ files: summary.files, passedFiles: summary.passedFiles, cases: summary.cases, passed: summary.passed }));
if (failed.length) process.exitCode = 1;
