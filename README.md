# symjs

A computer algebra system (CAS) for TypeScript that aims for result compatibility with [SymPy](https://www.sympy.org/).
It is intended as a general-purpose symbolic engine for polynomial and symbolic computation.

- Results and string/LaTeX output are checked against SymPy (golden tests and SymPy's own doctests and unit tests, see below)
- **Expressions**: immutable trees with SymPy's automatic evaluation, `oo`/`zoo`/`nan`, assumptions (real, positive, nonnegative, integer), undefined functions `SymFunction('f')` (SymPy `Function('f')`) and `Derivative`
- **Manipulation**: `expand` (with SymPy's hints), `factor` (multivariate), `simplify`, `trigsimp`, `powsimp`, `radsimp`, `collect`, `together`, `cancel` (multivariate), algebraic `subs`, `xreplace`, and `Expr` methods such as `coeff`, `asIndependent`, `asContentPrimitive`, `primitive`, `isPolynomial`
- **Functions**: elementary functions plus special/combinatorial functions (`gamma`, `polygamma`, `erf`, `Ei`, `Si`, `zeta`, `factorial`, `binomial`, `harmonic`, ...)
- **Calculus**: `diff`, `integrate` (indefinite and definite, including infinite limits), `limit`, `series`/`O`, `Sum`/`Product`/`summation`
- **Equations**: `solve`, `linsolve`, `nonlinsolve`, `solveLinear`, `solveUndeterminedCoeffs`, `nsolve`, `dsolve` (first-order linear/separable, constant-coefficient linear ODEs of any order, undetermined coefficients, initial conditions, systems of linear first-order ODEs with constant coefficients)
- **Polynomials**: `Poly` with SymPy's generators/domains/printing, multivariate `gcd`/`lcm`/division, `roots`, `resultant`, `discriminant`, `interpolate`, `horner`
- **Statistics**: random symbols of continuous, discrete and finite distributions (SymPy `sympy.stats`), probabilities, expectations, densities, cumulative distribution and characteristic functions, moments, conditional distributions; joint distributions and marginals, matrix distributions, random matrix ensembles, stochastic processes (Markov chains, Bernoulli, Poisson, Wiener and gamma processes) and the expectation, variance and cross-covariance of random vectors
- **Linear algebra**: symbolic `Matrix` with determinant, inverse, `rref`, rank, null/column/row spaces, eigenvalues/eigenvectors, diagonalization, LU/QR/Cholesky/LDL, norms, singular values, pseudo-inverse, Kronecker product
- Numeric evaluation (`toComplex` / `evalf` / `lambdify`), a parser and the `ex` tagged template

## Installation

```sh
npm install @symjs/symjs
# or
bun add @symjs/symjs
```

The package contains ES modules, CommonJS and type declarations, and has no runtime dependencies.

## Usage

```ts
import { symbols, sin, cos, simplify, ex, expand, factor, latex, parse, diff, roots } from '@symjs/symjs';

const [theta, phi] = symbols('theta phi', { real: true });
const [x] = symbols('x');

simplify(sin(theta).pow(2).add(cos(theta).pow(2))).toString();                 // '1'
simplify(ex`cos(${theta})*cos(${phi}) - sin(${theta})*sin(${phi})`).toString(); // 'cos(phi + theta)'
expand(parse('(x + 1)**3')).toString();      // 'x**3 + 3*x**2 + 3*x + 1'
factor(parse('x**3 - x')).toString();        // 'x*(x - 1)*(x + 1)'
latex(parse('sin(x)**2/2'));                 // '\\frac{\\sin^{2}{\\left(x \\right)}}{2}'
diff(parse('x**x'), x).toString();           // 'x**x*(log(x) + 1)'
roots(parse('x**2 + x + 1'), x);             // Map { -1/2 - sqrt(3)*I/2 => 1, -1/2 + sqrt(3)*I/2 => 1 }
```

### Writing expressions with operators: the `ex` tagged template

JavaScript has no operator overloading, so `x + 1` on an expression does not build an expression.
The `ex` tagged template lets you write formulas with ordinary operators and embed JavaScript values with `${...}`:

```ts
import { ex, symbols, rational, diff } from '@symjs/symjs';

const [x, y] = symbols('x y', { real: true });

ex`(${x} + 1)^2/2 - ${rational(1, 3)}*${y}`.toString(); // '-y/3 + (x + 1)**2/2'
ex`x**2 + 3*x - 1`;                                     // bare names refer to interpolated symbols of the same name...
ex`x + ${x}`.toString();                                // '2*x' (...so this x is the real symbol above)
diff(ex`sin(${x})^2`, x).toString();                    // '2*sin(x)*cos(x)'
```

- Operators: `+ - * /`, `^` and `**` for powers (right associative), `!` for factorial, unary `-`, parentheses.
- Function calls and constants use SymPy's names (`sin`, `exp`, `sqrt`, `pi`, `E`, `I`, `oo`, ...).
- Interpolated values may be expressions, `number`s (integers become exact rationals, non-integers `Float`s) or `bigint`s.
- A bare name refers to an interpolated symbol of the same name in the same template; other names become plain symbols without assumptions.
- Numbers written inside the template are exact (`1/3` is the rational one third).
- The grammar is the one of `parse`; use `parse(src, options)` for a string built at runtime or for parser options.

### Passing hints and keyword arguments

SymPy's keyword arguments (`expand(e, trig=True)`) are passed as an options object in the last argument.
Writing `trig=True` in JavaScript is an assignment to a variable, not a keyword argument, and throws `ReferenceError: True is not defined`.

```ts
import { ex, expand, factor, symbols } from '@symjs/symjs';

const [a, b] = symbols('a b');
const [x, y] = symbols('x y', { positive: true });

expand(ex`tan(${a} + ${b})`, { trig: true }).toString();
// 'tan(a)/(-tan(a)*tan(b) + 1) + tan(b)/(-tan(a)*tan(b) + 1)'
expand(ex`log(${x}*${y}^2)`, { log: true }).toString();               // 'log(x) + 2*log(y)'
expand(ex`exp(${a} + ${b})*(${a} + 1)`, { mul: false }).toString();   // '(a + 1)*exp(a)*exp(b)'
expand(ex`(${a} + 1)^2/(${b} + 1)^2`, { frac: true }).toString();     // '(a**2 + 2*a + 1)/(b**2 + 2*b + 1)'
expand(ex`(3*${a} + 2)^2`, { modulus: 5 }).toString();                // '4*a**2 + 2*a + 4'
factor(ex`${a}^2 + 1`, { gaussian: true }).toString();                // '(a - I)*(a + I)'
```

- For `expand`, hint names keep SymPy's spelling (`power_exp`, `power_base`, `multinomial`, ...); `True`/`False` become `true`/`false`. Other APIs generally use camelCase option names; consult each function's options type.
- Options left out take SymPy's defaults, so `{ mul: false }` turns off one hint and keeps the others on.
- The accepted options of each function are listed in its type (`ExpandHints` for `expand`).

### Differences from Python SymPy

SymPy code mostly carries over, but JavaScript reads some of it differently, often without an error:

| SymPy (Python) | In JavaScript | symjs |
|---|---|---|
| `x + 1`, `x**2`, `a * b` | operators convert the objects first: `+` to strings (`x + 1` is `'x1'`), `* - / **` and `< >` to doubles (`factorial2(50) * factorial2(49)` is `3.0414093201713376e+64`, so `Eq(factorial(50), ...)` is `False`) | `x.add(1)`, `add(x, 1)`, `mul(a, b)`, `a.mul(b)`, or ``ex`${a} * ${b}` `` |
| `a == b` (structural equality) | `==` and `===` compare object identity: `factorial(10) == product(x, [x, 1, 10])` is `false` | `a.equals(b)` (`true`), or `Eq(a, b)` for the relation |
| `summation(x, (x, 1, 10))` | `(x, 1, 10)` is the comma operator and evaluates to `10` | `summation(x, [x, 1, 10])` or `summation(x, x, [1, 10])`; tuples are arrays |
| `expand(e, trig=True)` | an assignment to a variable `trig` | `expand(e, { trig: true })` |
| `x + S(1)/2`, `Rational(1, 2)` | `1/2` is the double `0.5`, so `add(x, 1/2)` is `x + 0.5` | `rational(1, 2)`, or ``ex`${x} + 1/2` `` |
| `-oo`, `-x` | unary `-` converts to a double: `-oo` is `-Infinity`, and `-x` throws a `TypeError` | `-oo` works as an argument (`integrate(f, [x, -oo, oo])`, `Interval.of(-oo, 0)`) because numbers are converted with `Infinity` as `oo`; for an expression use `oo.neg()`, `x.neg()` or `S.NegativeInfinity` |
| `parse_expr('m**2', {'m': M})` | a template cannot see JavaScript variables: ``ex`m ** 2` `` is the symbol `m` squared | ``ex`${M} ** 2` ``; an interpolated `Matrix` becomes an `ImmutableMatrix`, so this is the matrix power |
| `if x.is_positive:` (`None` is falsy) | the undecided answer `'unknown'` is a non-empty string, so it is truthy | `isTrue(isPositive(x))`, `isFalse(...)` |
| `Symbol`, `Function`, `Set` | the names of JavaScript globals | `Sym`, `SymFunction`, `SetExpr` |
| `d[1]` on a dict result | `d[1]` reads a property | `d.get(1)` on the `ExprMap` (keys compare structurally) |

## Packages: base and extend modules

symjs is a bun workspace monorepo. The general-purpose CAS is the **base module**; functionality for a specific application domain is published as separate **extend module** packages, so applications install only what they use:

| Package | Directory | Contents |
|---|---|---|
| [`@symjs/symjs`](packages/symjs) | `packages/symjs/` | Base module: expressions, numbers, printing and parsing, functions, simplification, polynomials, calculus, equation solving, matrices, sets |
| [`@symjs/physics-quantum`](packages/physics-quantum) | `packages/physics-quantum/` | Extend module for quantum physics (SymPy `sympy.physics.quantum`); not published yet |
| [`@symjs/mathjs`](packages/mathjs) | `packages/mathjs/` | Extend module: conversion to and from math.js (math.js is not a dependency) |

Extend modules depend only on the public API of the base module, which they declare as a peer dependency (`@symjs/symjs`), so every extend module installed in an application shares one copy of the base module.

```ts
import { Matrix } from '@symjs/symjs';
import { gates } from '@symjs/physics-quantum';

gates.H().mul(gates.H()).equals(Matrix.eye(2)); // true
```

`@symjs/physics-quantum` is not published to npm yet: it holds provisional gate matrices and a few expression types (`Commutator`, `Tr`, `Wavefunction`, `Wigner3j`), and is used from this repository until `sympy.physics.quantum` is ported.

### Entry points and bundle size

`@symjs/symjs` re-exports every feature entry except `diffgeom`, `parsing` and `plotting`, which are available through dedicated subpaths. Each feature area is also an entry point of its own, so that a bundler includes only what an application uses:

| Entry point | Contents |
|---|---|
| `@symjs/symjs/core` | Expressions, numbers and assumptions, symbols and undefined functions, elementary functions, substitution and matching, `diff`, `expand`, `evalf`, parsing, `str` and `latex` |
| `@symjs/symjs/parsing` | `parseLatex`, `parseLatexLark`, `LarkLaTeXParser`, `TransformToSymPyExpr`, `LaTeXParsingError`; hand-written ANTLR and Lark LaTeX grammars |
| `@symjs/symjs/special` | Special and combinatorial functions (Gamma, zeta, error functions, Bessel and Airy functions, ...) |
| `@symjs/symjs/simplify` | `simplify`, `trigsimp`, `powsimp`, `radsimp`, `together`, `cancel`, `rewrite`, ... |
| `@symjs/symjs/polys` | Polynomials: `factor`, `roots`, `CRootOf`, `groebner`, `apart`, `primitiveElement`, `toNumberField`, ... |
| `@symjs/symjs/calculus` | `integrate`, `limit`, `series`, `Sum`, `Product`, ... |
| `@symjs/symjs/solvers` | `solve`, `solveset`, `nonlinsolve`, `rsolve`, `dsolve`, `pdsolve`, `checkpdesol`, inequalities |
| `@symjs/symjs/combinatorics` | Permutations, permutation groups, stabilizer chains, named finite groups, polyhedra and group constructions |
| `@symjs/symjs/tensor` | N-dimensional arrays, abstract tensors (indices, slot symmetries, sums and products, Butler–Portugal canonicalization, metric contraction, component arrays, wild tensors) |
| `@symjs/symjs/categories` | `SymObject`, morphisms, composition, categories and diagrams |
| `@symjs/symjs/sets` | Intervals, finite sets, image and condition sets |
| `@symjs/symjs/matrices` | `Matrix` and linear algebra; also loads the matrix handlers of `ask` |
| `@symjs/symjs/geometry` | Points, lines, planes, polygons, ellipses, curves and parabolas, `intersection`, `convexHull`, ... |
| `@symjs/symjs/diffgeom` | Manifolds, coordinate charts, scalar/vector fields, differential forms, tensor/wedge products, connections, integral curves and curvature (subpath only) |
| `@symjs/symjs/vector` | `CoordSys3D`, vectors and dyadics, `Del`, `gradient`, `divergence`, `curl`, `express`, parametric and implicit regions, `vectorIntegrate`, ... |
| `@symjs/symjs/stats` | Random symbols (`Normal`, `Exponential`, `Poisson`, `Die`, `Binomial`, ... and handmade distributions), `P`, `expectation` (SymPy `E`), `density`, `given`, `where`, `cdf`, `variance`, `moment`, `covariance`, `median`, the `Probability`/`Expectation`/`Variance`/`Covariance` nodes, joint distributions (`MultivariateNormal`, `Dirichlet`, `Multinomial`, `JointRV`, `marginalDistribution`, ...), matrix distributions (`Wishart`, `MatrixNormal`, ...), random matrices (`GaussianUnitaryEnsemble`, `CircularEnsemble`, ...), stochastic processes (`DiscreteMarkovChain`, `ContinuousMarkovChain`, `PoissonProcess`, `WienerProcess`, ...), `ExpectationMatrix`, `VarianceMatrix`, `CrossCovarianceMatrix`, ... |
| `@symjs/symjs/crypto` | Classical ciphers (shift, affine, Vigenère, Hill, Bifid, rail fence, ...), Morse code, linear feedback shift registers, RSA, ElGamal, Diffie–Hellman, Goldwasser–Micali and Blum–Goldwasser |
| `@symjs/symjs/liealgebras` | `CartanType`, `CartanMatrix`, `DynkinDiagram`, `RootSystem` and `WeylGroup` of the simple Lie algebras |
| `@symjs/symjs/codegen` | The C99 math functions of `sympy.codegen.cfunctions`: `expm1`, `log1p`, `exp2`, `log2`, `fma`, `log10`, `Sqrt`, `Cbrt`, `hypot`, `isnan`, `isinf` |

Differential geometry mirrors `sympy.diffgeom`: import its names from `@symjs/symjs/diffgeom`. Its doctests and unit assertions are included in the [base compatibility reports](tools/sympy-corpus/README.md#harness-replay).

LaTeX parsing is imported separately:

```ts
import { parseLatex, parseLatexLark, LarkLaTeXParser } from '@symjs/symjs/parsing';

parseLatex(String.raw`\frac{1}{2}x`); // ANTLR semantics: preserves unevaluated arithmetic
parseLatexLark(String.raw`\frac{1}{2}x`); // Lark semantics: evaluates arithmetic
parseLatex('x +', { strict: true }); // throws LaTeXParsingError
const parser = new LarkLaTeXParser({ transform: false });
parser.doparse('f(x)'); // explicit ambiguity tree: function application or multiplication
```

`LarkLaTeXParser` accepts a `transformer` subclass and a `grammar` object with
`decimalSeparator`, `multiplicationSymbols`, and `divisionSymbols` terminal overrides.
These options implement the custom grammar examples without loading grammar files or
using a parser-generator runtime. `debug` receives the syntax tree as a callback.
`parseExpr` remains in `core`; `parseMathematica` remains in `simplify`.

Category objects use `SymObject` to avoid the JavaScript `Object` global. Apply an abstract tensor head with `head.at(...indices)` and reverse index variance with `index.neg()`. The supported mathematical conditions are listed in [tools/sympy-reference/capabilities.json](tools/sympy-reference/capabilities.json).

Every entry point includes the core. The core does not depend on the other areas: methods such as `expr.simplify()` or `expr.integrate(x)` work once the area that implements them has been imported (from its entry point, or from the root, whose bundled named imports include the entry points of the names used), and otherwise throw an error naming the entry point to import. The modules that register implementations on load are listed in the `sideEffects` field of `package.json` (kept up to date by `bun scripts/side-effects.mjs`, checked by the tests). `bun scripts/size.mjs --check` (after `bun run build`) measures the minified bundle of typical imports against size budgets; the measured sizes and budgets are printed by `bun scripts/size.mjs`.

### Repository layout

```
packages/
  symjs/                @symjs/symjs (base module)
    src/                core/ numeric/ printing/ parsing/ functions/ simplify/ polys/
                        calculus/ series/ integrals/ solvers/ matrices/ concrete/ sets/
                        (outside core/, the paths follow SymPy's module tree, see docs/architecture.md)
    tests/              unit tests mirroring src/ (tests/<path>/<name>.test.ts for src/<path>/<name>.ts), cross-cutting tests and SymPy golden tests at the top
  mathjs/               @symjs/mathjs (extend module)
    src/  tests/
  physics-quantum/      @symjs/physics-quantum (extend module, not published yet)
    src/  tests/
tools/
  sympy-reference/      SymPy scope inventory, public API snapshot, case extractors and the
                        generators of expected values from SymPy (generators/, Python)
  sympy-corpus/         extracted SymPy cases, replay harness, converter to *.corpus.test.ts
    compat/             doctest and unit-test replay; reports in compat/results/ (not committed)
docs/                   generated corpus test and API documentation coverage reports, API policy and architecture
scripts/                package build steps and checks (declarations, bundle sizes, side effects, built files)
```

To add an extend module, create `packages/<name>/` with its own `package.json` (`@symjs/symjs` as a peer dependency with a plain version range such as `^0.0.1`, so that both `npm publish` and `bun publish` publish it as written), `tsup.config.ts` (with `@symjs/symjs` as external) and `tsconfig.build.json`, and import the base module only through `@symjs/symjs`.

## SymPy compatibility

Compatibility has separate measurements; none is a whole-SymPy completion percentage:

- The pinned [scope inventory](tools/sympy-reference/scope-inventory.json) lists **every production module of SymPy 1.14.0**, including complete, partial, unassessed, extend (planned for an extend package such as physics) and explicitly excluded modules. Complete modules have every public export and class member except Python-specific ones (operator dunders and class type flags such as `is_Add`) and names SymPy deprecates or keeps internal (see [docs/api-policy.md](docs/api-policy.md)), passing doctest and unit-test evidence with only explicitly allowed omissions, and no recorded limitation (a module without an upstream SymPy test file has no applicable unit-test criterion and relies on the per-file 100% coverage of its own tests); partial modules list the criteria that fail.
- **Corpus result agreement** measures extracted examples. The [compatibility report](docs/compat-report.md#unit-test-extraction-by-source-site) records the unit-test lines whose assertions are omitted and the reasons.
- **Verified public-call results** count automatic public API calls and reviewed conversion adapters. Mathematical computations remaining in the harness and unreviewed translations are reported separately, even when their results match. These counts are in the doctest replay report generated by `corpus:compat` in `tools/sympy-corpus/compat/results/doctest-report.md` (not committed); see [harness replay](tools/sympy-corpus/README.md#harness-replay).
- **API presence** requires an actual exported function or member, with its concrete path recorded. It does not establish behavior or completeness. An adapter alone does not count as an API. The doctest replay report gives the measurement, and its companion `doctest-report.json` records the concrete paths; the [API snapshot](tools/sympy-reference/api-members.json) records exports and class members by entry point.
- [Capability conditions](tools/sympy-reference/capabilities.json) link direct public-API tests to their mathematical conditions and remaining limitations.
- Unit coverage must reach 100% of statements, branches, functions and lines. This is a code-test metric, not SymPy compatibility.

The [compatibility report](docs/compat-report.md) gives the current counts of the doctests and unit-test assertions extracted from SymPy, as generated tests.
Doctest gaps and API names without a verified public counterpart are tracked in
`tools/sympy-corpus/doctest-known-gaps.json`; unit-test gaps are tracked independently
in `tools/sympy-corpus/unittest-known-gaps.json`. Ordinary implementation changes
must shrink these gap lists; scope expansion and measurement corrections follow
the baseline migration rules in [CONTRIBUTING.md](CONTRIBUTING.md#expected-values-come-from-sympy).
Doctest cases include an input/output digest so that repeated source lines with
different inputs remain distinct.

```sh
bun run corpus:compat  # tests with coverage, then replay reports in tools/sympy-corpus/compat/results/
bun run corpus:extract:doctest # regenerate the doctest category shards from SymPy
bun run corpus:extract:unittest --only geometry # regenerate one unit-test category
bun run corpus:compat:doctest -- geometry
bun run corpus:compat:unittest -- geometry
UPDATE_KNOWN_GAPS=1 bunx vitest run --config tools/sympy-corpus/compat/vitest.config.ts
```

The extracted cases also run as vitest tests of the public API
(`packages/symjs/tests/**/*.corpus.test.ts`): `bun run corpus:generate` converts
the corpora and `bun run corpus:report` writes the rates per corpus and category to
[docs/compat-report.md](docs/compat-report.md). How the extractor and the
converter connect, and the procedures, are in
[CONTRIBUTING.md](CONTRIBUTING.md#corpus-tests).

## API design

- Operations are available both as fluent methods (`x.add(1).pow(2)`) and as functions (`add(x, 1)`, `pow(x, 2)`).
- Expressions are immutable. Equality is structural (`a.equals(b)`); `==` and `===` compare object identity.
- `symbols('x y')` infers a tuple type of the right length from a string literal.
- SymPy tuples are arrays, in arguments and results: `summation(x, [x, 1, 10])` for SymPy's `summation(x, (x, 1, 10))`; `integrate`, `summation` and `product` also take `x, [1, 10]`. Written with parentheses, `(x, 1, 10)` is JavaScript's comma operator and evaluates to `10`.
- Numbers may be given as `number` (integers become exact rationals, non-integers become `Float`) or `bigint`. Use `rational(1, 3)` for exact fractions.
- Results are never `undefined` or `null`: undecidable answers are `'unknown'` (`Truth`), a missing form is `NoMatch`, no closed form is `Unsolved`, no solution is `EmptySet` (see [docs/api-policy.md](docs/api-policy.md)).
- Names follow SymPy, converted to camelCase (`expand_log` -> `expandLog`); classes keep SymPy's names (`Derivative`, `Piecewise`, `Interval`, ...; `Sym` for `Symbol`). Results that are dicts in SymPy are `ExprMap`s, `Map`s whose expression keys compare structurally (`roots(f, x).get(1)`). See [docs/api-policy.md](docs/api-policy.md) and the generated [API report](packages/symjs/api-report.md) for the stability level of every export; renamed exports keep their old name as a deprecated alias during 0.x.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for the rules every change follows (100% test coverage, expected values from SymPy, mathematical correctness over SymPy's output, branches and commits, disclosure of AI use). Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md), changes for users are recorded in [CHANGELOG.md](CHANGELOG.md), and AI coding agents also follow [AGENTS.md](AGENTS.md).

Development uses [bun](https://bun.sh/) for installing dependencies and running scripts, and Node.js for the published packages. [pnpm](https://pnpm.io/) works as well: the workspace is also declared in `pnpm-workspace.yaml`, `pnpm-lock.yaml` pins the same versions as `bun.lock`, and scripts can be started through pnpm. Bun must also be installed for `corpus:generate`, `docs:*` and the category replay scripts `corpus:compat:doctest` and `corpus:compat:unittest`, which invoke it directly. The tests run on vitest: use `bun run test` (or `bunx vitest`), not `bun test`, which is bun's own test runner and cannot measure the branch coverage the project requires.

```sh
bun install
bun run test                  # vitest (all packages; extend modules use the base module from source)
bun run docs:build            # generate the API reference in site/api/
bun run typecheck             # tsc --noEmit
bun run lint                  # oxlint with type-aware rules (see docs/api-policy.md)
bun run build                 # every package: ESM/CJS and matching .d.ts/.d.cts declaration graphs
bun run test:package          # built packages, all entry points, minification, NodeNext/Bundler consumers
bun scripts/size.mjs --check  # bundle sizes of typical imports against budgets
bun run golden                # regenerate the SymPy expectations of the golden tests
```

With pnpm, the same commands are:

```sh
pnpm install
pnpm run test                 # or pnpm exec vitest
pnpm run typecheck
pnpm run lint
pnpm run build
pnpm run test:package
node scripts/size.mjs --check
pnpm run golden
```

## Custom expression nodes in extend modules

An extend module defines its own node types by subclassing `ExtensionExpr`
from `@symjs/symjs`. Implement `withArgs` (used by `subs`, `xreplace` and
other traversals) and override `printStr`, `printLatex`, `diffSelf`,
`adjointSelf`, `conjugateSelf` or `transposeSelf` as needed. Override
`isCommutative` to return `false` for operators and states. The hooks
`rewriteSelf` (SymPy `_eval_rewrite`), `expandSelf` (SymPy
`_eval_expand_<hint>`, called by `expand(e, { hint: true })`) and `isScalar`
cover the remaining customizations of a SymPy `Expr` subclass.

## User-defined functions

`defineFunction` is the counterpart of subclassing SymPy's `Function`:

```ts
import { cos, defineFunction, diff, fn, pi, rewrite, sub, symbols } from '@symjs/symjs';

const [x] = symbols('x');
const mysin = defineFunction('mysin', {
  eval: (a) => (a.equals(0) ? 0 : undefined),           // SymPy eval
  fdiff: ([a]) => cos(a!),                              // SymPy fdiff
  rewrite: { cos: (a) => fn('cos', [sub(pi.div(2), a)], { evaluate: false }) },
  evalf: Math.sin,                                      // numeric value
});
diff(mysin(x.pow(2)), x);   // 2*x*cos(x**2)
rewrite(mysin(x), 'cos');   // cos(-x + pi/2)
```

`implementedFunction(name, f)` attaches a numeric implementation to a
symbolic function (SymPy `implemented_function`). Objects of your own classes
are converted by `sympify` when they define a `[sympifyMethod]()` method or
are registered in `converter` (SymPy `_sympy_` and `converter`), and `parse`
accepts `locals` with values and functions by name.

## Current limitations

See [docs/compat-report.md](docs/compat-report.md) for the measured compatibility. Notable gaps:

- `simplify` is a lighter heuristic than SymPy's; results can differ in form
- Definite integration splits at polynomial singularities using one-sided limits; when their locations cannot be resolved, the integral is left unevaluated.
- Integration uses the parts of the Risch algorithm that SymPy implements, the Meijer G method, `manualintegrate` and `heurisch`; an integral that none of them solves is left unevaluated
- ODE solving follows SymPy's single-equation hints (separable, exact, linear, Bernoulli, Riccati special, homogeneous coefficients, linear coefficients, constant and Euler linear equations, undetermined coefficients, variation of parameters, Liouville, reducible order, Airy, Bessel); systems are solved when linear and first order (constant coefficients in closed form, 2x2 variable coefficients in terms of a particular solution like SymPy) or triangular (solved one function at a time); individual supported hints are recorded in the ODE checks
- `pdsolve` solves first-order linear equations with constant or variable coefficients, as SymPy does, and `pdeSeparate` separates variables; higher-order equations and boundary conditions are not supported
- `sympy.stats`: `JointDistribution.cdf` (which fails for every input in SymPy) is not ported
- Asymptotic series of nested exponentials (`aseries` of `exp(sin(1/x + exp(-x)) - sin(1/x))`) are not implemented
- Intentional differences: where SymPy's result is mathematically wrong symjs returns the correct one, e.g. `dsolve([x' = x*y*sin(t), y' = y**2*sin(t)])` (SymPy's solution fails `checkodesol`); `rsolve` returns `Unsolved` instead of an incomplete solution when the hypergeometric solutions found do not span the solution space and no initial values fix it (SymPy returns e.g. `0` for `y(n+2) - n*y(n+1) - y(n)`)

## Not ported (out of scope)

Runtime-specific backends, source-code generation for other languages and parsers for other input languages are excluded; other mathematical modules remain in the inventory even when not implemented:

- Sampling of random variables in `sympy.stats` (`sample`, `sample_iter`, `sampling_density`, `sample_stochastic_process`, `numsamples=`, the `sample` methods of distributions, spaces and processes; `sympy/stats/sampling/`), which draws samples with numpy, scipy or pymc
- Rendering of plots and diagrams: the plotting backends (Matplotlib, pyglet), `show`/`save`, and `preview_diagram`; `@symjs/symjs/plotting` computes the plot data and `categories` produces the Xy-pic text for connector packages
- The TensorFlow back end of `lambdify`
- Printers and wrappers that generate or compile Python code: `pycode`, the NumPy printer, `lambdarepr`, the `python` printer and `autowrap`
- Source-code generation for other languages: the code printers (C, C++, Fortran, Rust, Octave, Julia, Maple, Mathematica, GLSL, R, SMT-LIB and their `codeprinter` base), `sympy.codegen` (including `rewriting`, `approximations` and `algorithms`; the math functions of `sympy.codegen.cfunctions` are ported as `@symjs/symjs/codegen`) and `sympy.utilities.codegen`
- Parsers for other input languages: Maxima, Autolev, C and Fortran, and `sympy.parsing.sym_expr`
- Python-runtime tooling without mathematical content: test runners and test helpers, caching and dispatch decorators, compilation helpers, package metadata, the gmpy2/python-flint ground-type back ends, bindings to external SAT solvers (MiniSat, pycosat, Z3), typing protocols, REPL and display helpers

## Planned

Modules that are not ported yet but stay in scope:

- `sympy.physics`: extend packages per field; `sympy.physics.quantum` goes into the existing `@symjs/physics-quantum`, which is partial and not published yet

## License

MIT (see [LICENSE](LICENSE)). symjs is a port of [SymPy](https://www.sympy.org) and, for arbitrary-precision numerics, of [mpmath](https://mpmath.org); the ported code is also subject to their BSD 3-Clause licenses, whose notices are reproduced in the LICENSE file of each package that contains such code (`@symjs/symjs`: SymPy and mpmath; `@symjs/physics-quantum`: SymPy). symjs is an independent project and is not affiliated with or endorsed by the SymPy or mpmath developers.
