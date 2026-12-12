// SPDX-License-Identifier: MIT
// SPDX-FileCopyrightText: Copyright 2026 OpenQL Project

interface Fixture {
  readonly api: readonly string[];
  readonly checks?: readonly string[];
  readonly helpers?: readonly string[];
  readonly body: string;
}

function complexPower(exponent: 2 | 4, digits: 8 | 12, expected: string): Fixture {
  const shortPrecision = digits === 8 ? 8 : 4;
  const realPrecision = exponent === 2 ? shortPrecision : 15;
  const imagPrecision = exponent === 4 ? shortPrecision : 15;
  return {
    api: ['im', 'parse', 're', 'sstr'],
    body: `
      const actual = parse('(pi + 1/10**${digits} + pi*I)**${exponent}').evalf(15);
      // SymPy prints fewer significant digits for the component that nearly cancels.
      const real = sstr(re(actual).evalf(${realPrecision}), { fullPrec: true });
      const imag = sstr(im(actual).evalf(${imagPrecision}), { fullPrec: true });
      expect(real + ' + ' + imag + '*I').toBe('${expected}');
    `,
  };
}

function exactCancellation(input: string, digits: number, analytic: string, reference: string, reason: string): Fixture {
  return {
    api: ['parse', 'sstr'],
    helpers: ['recordEquivalent'],
    body: `
      const result = parse(${JSON.stringify(input)}).evalf(${digits}, {});
      const exact = parse(${JSON.stringify(analytic)}).evalf(${digits});
      // ${reason}
      expect(result.equals(exact)).toBe(true);
      recordEquivalent(sstr(result, { fullPrec: true }), ${JSON.stringify(reference)});
    `,
  };
}

const fixtures: Readonly<Record<string, Fixture>> = {
  'test_evalf_complex_bug:98': exactCancellation("(pi+E*I)*(E+pi*I)", 15, "I*(E**2 + pi**2)", "[\"0.e-15 + 17.25866050002*I\",\"0.e-17 + 17.25866050002*I\",\"-0.e-17 + 17.25866050002*I\"]", "Expansion cancels the real parts exactly and leaves I*(E**2 + pi**2)."),
  'test_evalf_complex_powers_bug:121': exactCancellation("(pi + pi*I)**4", 15, "-4*pi**4", "-389.63636413601 + 0.e-14*I", "(1 + I)**4 = -4, so the imaginary component is exactly zero."),
  'test_issue_4956_5204:444': exactCancellation("(-27*12**(1/3)*sqrt(31)*I + 27*2**(2/3)*3**(1/3)*sqrt(31)*I)/(-2511*2**(2/3)*3**(1/3) + (29*18**(1/3) + 9*2**(1/3)*3**(2/3)*sqrt(31)*I + 87*2**(1/3)*3**(1/6)*I)**2)", 1, "0", "0.e-118 - 0.e-118*I", "The numerator vanishes by 12**(1/3) = 2**(2/3)*3**(1/3), and the denominator has nonzero imaginary part."),
  'test_evalf_integer_parts:279': {
    api: ['fn', 'parse', 'rational', 'sstr'],
    helpers: ['recordCorrectedReference'],
    body: `
      const result = fn('floor', [parse('log(8)/log(2) - exp(-1000)')], { evaluate: false }).evalf(15, {});
      expect(result.equals(rational(2).evalf(15))).toBe(true);
      recordCorrectedReference(sstr(result, { fullPrec: true }), '3.0',
        'log(8)/log(2) is 3 and 0 < exp(-1000) < 1, so the floor is 2.');
    `,
  },
  'test_cancellation:68': {
    api: ['Add', 'Mul', 'pi', 'rational', 'sstr'],
    body: `
      const tiny = rational(1, 10n ** 1000n);
      const value = new Add([pi, tiny, new Mul([rational(-1), pi])]);
      expect(sstr(value.evalf(15, { maxn: 1200 }), { fullPrec: true })).toBe('1.00000000000000e-1000');
    `,
  },
  'test_evalf_complex_powers:108': complexPower(2, 8, '6.2831853e-8 + 19.7392088650106*I'),
  'test_evalf_complex_powers:110': complexPower(2, 12, '6.283e-12 + 19.7392088021850*I'),
  'test_evalf_complex_powers:112': complexPower(4, 8, '-389.636366616512 + 2.4805021e-6*I'),
  'test_evalf_complex_powers:114': complexPower(4, 12, '-389.636364136258 + 2.481e-10*I'),
  'test_evalf_logs:164': {
    api: ['parse', 'sstr'],
    body: `
      const value = parse('-2*I*log(-(-1)**(S(1)/9))', { locals: { S: (value) => value } });
      expect(sstr(value.evalf(15), { fullPrec: true })).toBe('-5.58505360638185');
    `,
  },
  'test_evalf_near_integers:190': {
    api: ['fibonacci', 'parse', 'sstr', 'sub'],
    body: `
      const value = sub(parse('(1 + sqrt(5))**5000 / (2**5000 * sqrt(5))'), fibonacci(5000));
      expect(sstr(value.evalf(10, { maxn: 1500 }), { fullPrec: true })).toBe('5.156009964e-1046');
    `,
  },
  'test_evalf_bugs:216': {
    api: ['Sym', 'parse', 'rational', 'sstr'],
    body: `
      const x = new Sym('x');
      const value = parse('(sin(x)-x)/x**3', { symbols: { x } });
      expect(sstr(value.evalf(15, { subs: new Map([[x, rational(1, 10n ** 50n)]]) }), { fullPrec: true })).toBe('-0.166666666666667');
    `,
  },
  'test_evalf_bugs:228': {
    api: ['add', 'mul', 'pi', 'sstr'],
    body: `
      const value = add(pi.evalf(69), mul(-1, pi));
      expect(sstr(value.evalf(15), { fullPrec: true })).toBe('-4.43863937855894e-71');
    `,
  },
  'test_evalf_trig_zero_detection:320': {
    api: ['Float', 'Lt', 'S', 'abs', 'fn', 'mul', 'pi', 'rational'],
    helpers: ['asInstance'],
    body: `
      const value = fn('sin', [mul(160, pi)], { evaluate: false });
      const actual = asInstance(value.evalf(15, { maxn: 100 }), Float);
      expect(Lt(abs(actual), rational(1, 10n ** 100n))).toBe(S.true);
      expect(actual.prec).toBeLessThan(2);
    `,
  },
  'test_AssocOp_Function:569': {
    api: ['parse'],
    body: `
      expect(() => parse(
        'Min(-sqrt(3)*cos(pi/18)/6 + re(1/((-1/2 - sqrt(3)*I/2)*(1/6 + sqrt(3)*I/18)**(1/3)))/3 + sin(pi/18)/2 + 2' +
        '+ I*(-cos(pi/18)/2 - sqrt(3)*sin(pi/18)/6 + im(1/((-1/2 - sqrt(3)*I/2)*(1/6 + sqrt(3)*I/18)**(1/3)))/3),' +
        're(1/((-1/2 + sqrt(3)*I/2)*(1/6 + sqrt(3)*I/18)**(1/3)))/3 - sqrt(3)*cos(pi/18)/6 - sin(pi/18)/2 + 2' +
        '+ I*(im(1/((-1/2 + sqrt(3)*I/2)*(1/6 + sqrt(3)*I/18)**(1/3)))/3 - sqrt(3)*sin(pi/18)/6 + cos(pi/18)/2))',
      )).toThrow(RangeError);
    `,
  },
};

export function evalfFixture(c: { module: string; test?: string; line?: number }): Fixture | undefined {
  return c.module === 'sympy.core.tests.test_evalf' ? fixtures[`${c.test}:${c.line}`] : undefined;
}
