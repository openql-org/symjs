import fs from 'node:fs';
import * as sj from '../../packages/symjs/dist/index.js';

fs.writeFileSync('/private/tmp/symjs-web-exports.json', JSON.stringify(Object.fromEntries(
  Object.entries(sj).map(([name, value]) => [name, {
    type: typeof value,
    isClass: typeof value === 'function' && /^class\s/.test(Function.prototype.toString.call(value)),
  }]),
)));
