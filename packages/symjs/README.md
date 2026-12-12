# @symjs/symjs

The base module of [symjs](https://github.com/openql-org/symjs): a computer algebra system for TypeScript that aims for result compatibility with [SymPy](https://www.sympy.org/).

See the [compatibility report](https://github.com/openql-org/symjs/blob/main/docs/compat-report.md),
[differences from Python SymPy](https://github.com/openql-org/symjs#differences-from-python-sympy)
and [current limitations](https://github.com/openql-org/symjs#current-limitations)
for measured agreement and known differences.

```sh
npm install @symjs/symjs
# or
bun add @symjs/symjs
```

```ts
import { parse, factor, symbols, diff, sin } from '@symjs/symjs';

const [x] = symbols('x');
factor(parse('x**3 - x')).toString(); // 'x*(x - 1)*(x + 1)'
diff(sin(x).pow(2), x).toString();    // '2*sin(x)*cos(x)'
```

The `ex` tagged template writes expressions with ordinary operators and embeds JavaScript values:

```ts
import { ex, symbols } from '@symjs/symjs';

const [x] = symbols('x', { real: true });
ex`(${x} + 1)^2/2`.toString(); // '(x + 1)**2/2'
```

SymPy's keyword arguments are passed as an options object (`expand(e, trig=True)` in SymPy):

```ts
import { ex, expand, symbols } from '@symjs/symjs';

const [a, b] = symbols('a b');
expand(ex`tan(${a} + ${b})`, { trig: true }).toString();
// 'tan(a)/(-tan(a)*tan(b) + 1) + tan(b)/(-tan(a)*tan(b) + 1)'
```

Differential geometry is available through the `@symjs/symjs/diffgeom` subpath:

```ts
import { rcall } from '@symjs/symjs';
import { Differential, R2 } from '@symjs/symjs/diffgeom';

rcall(Differential(R2.x), R2.eX).toString(); // '1'
```

This subpath exposes manifolds, coordinate charts, fields, tensor and wedge
products, connections, integral curves and curvature. Its names are not
re-exported from the root entry.

See the [repository README](https://github.com/openql-org/symjs#readme) for the feature list, the SymPy compatibility report and the extend modules.

## License

MIT. This package contains code ported from SymPy and mpmath, which is also subject to their BSD 3-Clause licenses; see [LICENSE](LICENSE) for the notices. Not affiliated with or endorsed by the SymPy or mpmath developers.
