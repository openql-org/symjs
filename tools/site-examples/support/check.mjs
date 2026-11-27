import assert from 'node:assert/strict';
import * as sj from '../../../packages/symjs/dist/index.js';

export function display(value) {
  if (value === undefined || value === null) return 'None';
  if (value === true || value === false) return value ? 'True' : 'False';
  if (Array.isArray(value)) return `[${value.map(display).join(', ')}]`;
  if (value instanceof Map) return `{${[...value].map(([k, v]) => `${display(k)}: ${display(v)}`).join(', ')}}`;
  if (value instanceof Set) return `{${[...value].map(display).join(', ')}}`;
  return String(value);
}

/** Python-style structural equality for translated containers and expression values. */
export function same(left, right) {
  if (left === right) return true;
  if (left == null && sj.isNoMatch(right) || right == null && sj.isNoMatch(left)) return true;
  if (left == null || right == null) return left == null && right == null;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right)
    && left.length === right.length && left.every((value, i) => same(value, right[i]));
  if (left instanceof Map || right instanceof Map) {
    if (!(left instanceof Map && right instanceof Map) || left.size !== right.size) return false;
    const remaining = [...right];
    return [...left].every(([key, value]) => {
      const at = remaining.findIndex(([other, item]) => same(key, other) && same(value, item));
      if (at < 0) return false;
      remaining.splice(at, 1);
      return true;
    });
  }
  if (left instanceof Set || right instanceof Set) {
    if (!(left instanceof Set && right instanceof Set) || left.size !== right.size) return false;
    const remaining = [...right];
    return [...left].every(value => {
      const at = remaining.findIndex(other => same(value, other));
      if (at < 0) return false;
      remaining.splice(at, 1);
      return true;
    });
  }
  if (typeof left.equals === 'function') {
    try { return left.equals(right) === true; } catch { return false; }
  }
  if ((typeof left === 'number' || typeof left === 'bigint') && right instanceof sj.Expr) {
    try { return sj.sympify(left).equals(right); } catch { return false; }
  }
  return false;
}

function exactNumber(value) {
  if (value instanceof sj.Rational) return value;
  if (!(value instanceof sj.Float) || value.mpf.exp < -10000n || value.mpf.exp > 10000n) return undefined;
  const { man, exp } = value.mpf;
  return exp >= 0 ? sj.Rational.of(man << BigInt(exp)) : sj.Rational.of(man, 1n << BigInt(-exp));
}

/** Compare with an independently evaluated SymPy result, never a symjs snapshot. */
export function agrees(value, expected) {
  switch (expected.kind) {
    case 'none': return value === null || value === undefined || sj.isNoMatch(value);
    case 'text': return value === expected.value;
    case 'function': return typeof value === 'function' && value.functionName === expected.value;
    case 'bool': return value === expected.value || display(value) === String(expected.value ? 'True' : 'False');
    case 'float': {
      const number = typeof value === 'number' ? value : value instanceof sj.Expr ? value.toComplex().re : NaN;
      return number === expected.value;
    }
    case 'list': return Array.isArray(value) && value.length === expected.value.length && value.every((v, i) => agrees(v, expected.value[i]));
    case 'matrix': {
      const rows = typeof value?.toArray === 'function' ? value.toArray() : undefined;
      return Array.isArray(rows) && rows.length === expected.value.length && rows.every((row, i) => row.length === expected.value[i].length && row.every((v, j) => agrees(v, expected.value[i][j])));
    }
    case 'map': {
      if (!(value instanceof Map) || value.size !== expected.value.length) return false;
      const remaining = [...value.entries()];
      return expected.value.every(([k, v]) => {
        const i = remaining.findIndex(([a, b]) => agrees(a, k) && agrees(b, v));
        if (i < 0) return false;
        remaining.splice(i, 1);
        return true;
      });
    }
    case 'set': {
      if (!(value instanceof Set) || value.size !== expected.value.length) return false;
      const remaining = [...value];
      return expected.value.every(v => {
        const i = remaining.findIndex(a => agrees(a, v));
        if (i < 0) return false;
        remaining.splice(i, 1);
        return true;
      });
    }
    case 'scalar': {
      const text = display(value);
      if (text === expected.value) return true;
      if (!(value instanceof sj.Expr)) return false;
      // A computed SymPy result must not be accepted as an unevaluated integral,
      // sum, derivative or limit. No sampled numerical equality is used here.
      for (const name of ['Integral', 'Sum', 'Product', 'Derivative', 'Limit']) {
        if (text.includes(`${name}(`) && !expected.value.includes(`${name}(`)) return false;
      }
      try {
        const other = sj.parse(expected.value);
        if (value.equals(other)) return true;
        const a = exactNumber(value), b = exactNumber(other);
        if (a !== undefined && b !== undefined) return a.equals(b);
        // Keep decimal comparisons exact: float subtraction can round away a discrepancy.
        if (/\d\.\d/.test(text + expected.value)) return false;
        return sj.simplify(value.sub(other)).isZero === true;
      } catch { return false; }
    }
    default: throw new Error(`Unknown reference result kind: ${expected.kind}`);
  }
}

export function suite(title) {
  const failures = [];
  let count = 0;
  return {
    check(label, calculate, expected) {
      count++;
      try {
        const value = calculate();
        assert.ok(agrees(value, expected), `${label}: got ${display(value)}; expected ${JSON.stringify(expected)}`);
        if (!process.env.SYMJS_EXAMPLES_QUIET) console.log(`${label} => ${display(value)}`);
      } catch (error) {
        failures.push({ label, error: error.stack ?? String(error) });
        console.error(`${title}: ${label}: ${error.message}`);
      }
    },
    finish() {
      const result = { title, cases: count, passed: count - failures.length, failures };
      console.log(`EXAMPLE_RESULT ${JSON.stringify(result)}`);
      if (failures.length) process.exitCode = 1;
      return result;
    },
  };
}
