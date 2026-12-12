// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

const cases = new Map([
  [597, ['homogeneous', 'd4*t**4 - 13*d2*t**2 + 36*f']],
  [600, ['homogeneous', 'a*f + b*t*d1 + c*t**2*d2']],
  [611, ['nonhomogeneous_undetermined_coefficients', 'x**4*d4 - 13*x**2*d2 + 36*f + x']],
  [614, ['nonhomogeneous_undetermined_coefficients', 'a*x**2*d2 + b*x*d1 + c*f + d*log(x)']],
  [626, ['nonhomogeneous_variation_of_parameters', 'x**2*d2 - 8*x*d1 + 12*f', 'x**2']],
  [629, ['nonhomogeneous_variation_of_parameters', 'a*x**3*d3 + b*x**2*d2 + c*x*d1 + d*f', 'x*log(x)']],
]);

export function eulerClassificationFixture(test?: string, line?: number) {
  if (line === undefined) return undefined;
  const fixture = cases.get(line);
  if (!fixture) return undefined;
  const [hint, lhs, rhs] = fixture;
  if (test !== `test_nth_order_linear_euler_eq_${hint}` || lhs === undefined) return undefined;
  const homogeneous = hint === 'homogeneous';
  const variable = homogeneous ? 't' : 'x';
  const parseExpr = (source: string) => `parse(${JSON.stringify(source)}, { locals })`;
  const derivatives = [...lhs.matchAll(/\bd([1-4])\b/g)].map(([, order]) => `d${order}: derivative(f, [[${variable}, ${order}]]),`);
  const coefficients = /\b[abc]\b/.test(lhs);
  const names = /\bd\b/.test(lhs) ? 'a b c d' : 'a b c';
  const declare = coefficients ? `\n      const [${names.replaceAll(' ', ', ')}] = symbols('${names}'${homogeneous ? '' : ', { integer: true }'});` : '';
  const locals = [variable, 'f', ...(coefficients ? names.split(' ') : [])].join(', ');
  return {
    api: ['AppliedUndef', 'Sym', 'classifyOde', 'derivative', 'parse', ...(coefficients ? ['symbols'] : []), ...(rhs ? ['Eq'] : [])],
    body: `
      const ${variable} = new Sym('${variable}');
      const f = new AppliedUndef('${line === 600 ? 'y' : 'f'}', [${variable}]);${declare}
      const locals = { ${locals}, ${derivatives.join(' ')} };
      const equation = ${rhs ? `Eq(${parseExpr(lhs)}, ${parseExpr(rhs)})` : parseExpr(lhs)};
      expect(classifyOde(equation${homogeneous ? '' : ', f'})).toContain('nth_linear_euler_eq_${hint}');
      `,
  };
}
