# Public API policy of `@symjs/symjs`

Status: implemented.

## Conventions

1. **Names are camelCase.** SymPy functions keep their SymPy name converted mechanically from snake_case (`factor_list` -> `factorList`, `expand_log` -> `expandLog`). A SymPy name that is a JavaScript reserved word keeps its name as the export name, which JavaScript allows (`public` of `sympy.utilities.decorator`: `import { public as markPublic }` or `sj.public`).
2. **Classes use SymPy's names** (`Integer`, `Rational`, `Float`, `Add`, `Mul`, `Pow`, `Derivative`, `Integral`, `Piecewise`, `Interval`, `FiniteSet`, `And`, ...), **except names that are JavaScript globals**, which would shadow the global wherever they are imported: SymPy `Symbol` is `Sym`, `Number` is `SymNumber`, `Function` is `SymFunction`, `Array` is `SymArray` and `Set` is `SetExpr`. The SymPy spellings `Symbol`, `Number`, `Function` and `Array` remain as deprecated aliases during 0.x and are removed in 1.0.
3. **Functions are primary; methods are thin aliases.** `subs(e, ...)`, `expand(e)`, ... are the API. `e.subs(...)`, `e.expand()` call the same functions, so unused features stay out of bundles.
4. **Keyword arguments are a trailing options object** with camelCase keys (`factor(e, { deep: true })`, `solve(e, x, { cubics: false })`). Positional arguments follow SymPy's order.
5. **Inputs accept `ExprLike`** (expressions, numbers, bigints, strings parsed like `sympify`). **A SymPy tuple argument is an array:** `summation(f, [k, 1, n])` for `summation(f, (k, 1, n))`, `integrate(f, [x, 0, 1])`, `Subs(e, [x, y], [1, 2])`. `integrate`, `summation` and `product` also take the variable followed by its range: `integrate(f, x, [0, 1])`, `summation(f, k, [1, n])`. In JavaScript, `(k, 1, n)` is the comma operator and evaluates to `n` alone; TypeScript rejects it where an array is expected.
6. **Results have SymPy's structure:** lists are arrays, tuples are fixed-length arrays, dicts are `Map`s keyed by expressions, sets are `SetExpr`. Where SymPy returns either one value or a list (`dsolve`), symjs does the same.
7. **Failures behave like SymPy:** an error where SymPy raises, an unevaluated object where SymPy returns one (`Integral`, `ConditionSet`, ...).
8. **Mathematical correctness wins** where SymPy's output is wrong; such cases are documented.
9. **Results are never `undefined` or `null`** (see below).
10. **Python-specific names have no counterpart.** Operator and protocol dunders (`__floordiv__`, `__rmod__`, `__eq__`, ...) correspond to public functions (`Mod`, `Eq`, `And`, ...), since JavaScript has no operator overloading, and class type flags (`is_Add`, `is_Matrix`, ...) to `instanceof`. Names SymPy deprecates (`expr_free_symbols`, ...) or keeps for its internals (`default_assumptions`, `class_key`) have no counterpart either, nor does the `eval` hook a SymPy `Function` subclass overrides: symjs takes it as `defineFunction(name, { eval })`. A module whose only missing names are of these kinds is complete; the scope inventory lists them as `pythonSpecificNames` and `internalNames`. Assumption queries (`is_integer`, `is_positive`, ...) and the other SymPy members are neither. Since `==` and `===` compare object identity, SymPy's structural `==` is `a.equals(b)` and the relation is `Eq(a, b)`; the README lists such differences from Python SymPy.
11. **One definition per name.** A name means the same function or class in every entry point that exports it. Where SymPy has one name in two modules (`is_palindromic` of an integer in `ntheory` and of a sequence in `utilities.iterables`, `connected_components` of a graph and the `Matrix` method), the one function accepts both forms. `factorint` is exported by `ntheory` and the root entry only (the core entry keeps the deprecated `factorInt`).

SymPy's `sympy.sets.setexpr.SetExpr` is exported as `SetExpression`, the pointwise set-arithmetic wrapper. `SetExpr` remains the base class of sets; these are distinct types with distinct names.

## Results of the public computation API

The public computation API of symjs does not represent a missing result with `undefined` or `null`. An unevaluated computation is kept as an expression; an undecidable answer, a mismatch and the absence of a solution each have a type with a meaning. Invalid input is reported as a clear error according to the contract of each API.

symjs keeps SymPy's mathematical meaning while letting TypeScript handle the state of a result explicitly.

| Situation | SymPy | symjs |
|---|---|---|
| A computation that cannot be carried out | an unevaluated object | the unevaluated expression (`Integral`, `Limit`, `ConditionSet`, ...) |
| An undecidable predicate (`is_positive`, `ask`, `is_convergent`, `is_subset`, ...) | `None` | `Truth`: `true`, `false` or `'unknown'` |
| The expression does not have the requested form (`match`, `extract_additively`, `as_coefficient`, `hypersimp`, `homogeneous_order`, `periodicity`, ...) | `None` | `NoMatch` |
| The methods find no solution in closed form (`rsolve`, ...) | `None` | `Unsolved` (not a proof that none exists) |
| No solution exists (`linsolve`, `solveset`, ...) | `EmptySet` | `EmptySet` |
| Valid input that the implemented methods cannot handle (an ODE `dsolve` cannot solve, an equation `solve` cannot solve, ...) | `NotImplementedError` | a thrown `NotImplementedError` |
| Invalid input (a nonlinear system for `linear_eq_to_matrix`, a value that cannot be sympified, ...) | an exception | a thrown error (`NonlinearError`, `SympifyError`, `RangeError`, ...) |

`'unknown'` is truthy: test a `Truth` with `isTrue`, `isFalse` or `isUnknown` (or compare with `=== true`), never with `if (truth)`. `truthNot`, `truthAnd` and `truthOr` combine answers with three-valued logic.

Exceptions, which follow other contracts: the hooks of `Expr` and `ExtensionExpr` (`evaluateBinaryOperator`, `diffSelf`, `rewriteSelf`, ...) that subclasses and extension authors implement, where `undefined` means "no override"; `ExprMap.get`, which keeps the standard `Map` contract; functions returning `void`.

The policy is enforced by:

- `tsconfig.json`: `strict` (including `strictNullChecks`), `noImplicitReturns`, `noUncheckedIndexedAccess`.
- `bun run lint` (Oxlint with type-aware rules): `explicit-module-boundary-types` (exported functions declare their return type), `strict-boolean-expressions` (no truthiness test of a `Truth`), `switch-exhaustiveness-check`.
- `packages/symjs/tests/api-results.test.ts`: no public function or method of the base module or the extend modules has `undefined` or `null` in its return type.

## Stability levels

- **stable**: documented and covered by semantic versioning from 1.0 on.
- **experimental**: exported, but may change in a minor release (marked `@experimental`).
- **internal**: implementation details; to be removed from the public entry point.
- **deprecated**: kept as an alias of the new name during 0.x, removed in 1.0.

Renamed exports keep their old name as a `@deprecated` alias during 0.x; exports classified as internal are likewise deprecated during 0.x and removed from the entry points in 1.0. The public API is recorded in [packages/symjs/api-report.md](../packages/symjs/api-report.md) (every export of every entry point with its kind and level, from the `@experimental` and `@deprecated` JSDoc tags), generated and checked by `tests/api-report.test.ts`; changes to it are reviewed with every change.

The scope inventory uses [tools/sympy-reference/api-members.json](../tools/sympy-reference/api-members.json),
generated from every package entry point by `tools/sympy-reference/api-members.ts`. It records
exports, inherited prototype members, accessors and static members without
constructing objects or invoking getters. Regenerate it with
`UPDATE_API_MEMBERS=1 bunx vitest run tools/sympy-reference/scope.test.ts -t 'generates a deterministic'`,
then run `python3 tools/sympy-reference/inventory.py`. The scope tests check both artifacts for
staleness. The harness's `PUBLIC_ALIASES`, `MEMBER_FUNCTIONS`,
`MATRIX_MEMBER_ALIASES` and `ATTRIBUTE_FUNCTIONS` tables specify the documented
function-first counterparts for expression and matrix methods and attributes;
an unrelated export with the same name does not establish a class member.
Python protocol hooks are excluded from the inventory contract except for
arithmetic and comparison operators mapped by the harness. Doctest and unit-test
omission allowlists are explicit in `tools/sympy-reference/inventory.py`; unrecognized reasons
prevent a module from being complete. `tools/sympy-reference/capabilities.json` associates each
remaining limitation with explicit module names or package prefixes.

Notes on the implementation:

- Introspection follows the function-first convention: `canonicalRelation(r)` is `Relational.canonical`; `ranges(indexed)` is `Indexed.ranges`; `nargs(f)` returns the set of allowed argument counts; `variables(e)`, `hasFiniteLimits(e)` and `hasReversedLimits(e)` inspect sums, products and integrals. `SymFunction('f', { nargs: [1, 2] })` enforces its declared arities. Keeping the `nargs` set construction in the sets entry avoids importing sets into the core.
- Matrix definiteness and diagonal-dominance predicates are functions of a matrix. Bessel `order` and `argument`, Kronecker-delta Fermi predicates and index selectors, and module `identityHom`, `inclusionHom` and `quotientHom` likewise use the canonical function form. Symbols accept `aboveFermi` and `belowFermi`; `assumptions0` preserves SymPy's string keys in its `Map`.

- `Derivative` and `Piecewise` are the node classes and can also be called like SymPy's constructors (`Derivative(f(x), x, [y, 2])`, `Piecewise([x, Lt(x, 0)], [0, true])`).
- Results that are dicts in SymPy are `ExprMap`s: `Map`s whose expression keys compare structurally. `roots(f, x)` returns root -> multiplicity; `roots(f, x, { multiple: true })` returns the list.
- `div` is SymPy's polynomial division; the former arithmetic helper `div(a, b)` is `a.div(b)` (or `mul(a, pow(b, -1))`).
- `expandMul` is SymPy's `expand_mul`.
- `intersection` is SymPy's top-level `intersection` of geometric entities (`sympy.geometry.util`), exported by `@symjs/symjs/geometry`; given only sets it returns their `Intersection` (one function for both forms). The former deprecated set alias `intersection` of `@symjs/symjs/sets` is removed: SymPy's name for it is the class `Intersection`.
- `ECMPoint` is SymPy's `sympy.ntheory.ecm.Point`, the projective Montgomery-curve point used by ECM; the top-level `Point` remains the geometric point. Its coordinates are `xCord` and `zCord`.
- `Logic`, `LogicAnd`, `LogicOr` and `LogicNot` are SymPy's `sympy.core.logic.Logic`, `And`, `Or` and `Not`, the fuzzy-logic terms of string atoms (`Logic.fromstring('a & !b')`): SymPy's top-level `And`, `Or` and `Not` are the Boolean functions of `sympy.logic.boolalg`. The terms are built with `LogicAnd.of(...)`, `LogicOr.of(...)` and `LogicNot.of(...)`, which simplify as SymPy's constructors do and may return a string atom or a truth value.
- `lambdify` takes SymPy's argument order, `lambdify(args, expr, { modules, dummify, cse, useImps })`, with nested argument arrays, applied functions, derivatives and `IndexedBase` arguments, and array, `Map` and matrix expressions (SymPy's lists and tuples are arrays, its dicts `Map`s); a numeric call returns a number, a complex value `{ re, im }` or a truth value, and the `'sympy'` module or symbolic arguments substitute the arguments. The symjs form `lambdify(expr, [x, y])`, with the symbols after the expression, returns the complex value `{ re, im }`.
- `VectorPoint` is SymPy's `sympy.vector.Point` (`@symjs/symjs/vector`): SymPy's top-level `Point` is the geometric point, so the point of the vector package has a name of its own (its str form is the point's name, as in SymPy).
- `dot` and `cross` of `@symjs/symjs/matrices` are also SymPy's `sympy.vector.dot` and `cross`: given two vectors of `@symjs/symjs/vector` they compute the vector products (one function for both forms; the vector entry re-exports them).
- Vectors and dyadics are expression nodes: `add`, `mul`, `sub` and the fluent `v.add(w)`, `v.mul(3)`, `v.div(2)` build `VectorAdd`/`VectorMul` like SymPy's operators. SymPy's operators `&`, `^` and `|` are the methods `dot`, `cross` and `outer`; a `Del` operator is applied with `delop.gradient(f)` (SymPy `delop(f)`), `delop.dot(v)` and `delop.cross(v)`. The base vectors and scalars of a `CoordSys3D` are the getters `C.i`, `C.j`, `C.k`, `C.x`, `C.y`, `C.z` and `C.attr(name)` for custom names (SymPy attribute access). `integrate(v, x)` of a vector gives the unevaluated integral of each component, as SymPy does; `doit` evaluates them. `kindOf(v)` (`@symjs/symjs/tensor`) is SymPy's `v.kind`.
- `expectation` is SymPy's `sympy.stats.E` (`@symjs/symjs/stats`): SymPy's top-level `E` is Euler's number, and `expectation` is the name of the function in `sympy.stats.rv` (`E = expectation`). `P` and `H` keep SymPy's names (`H` is also exported as `entropy`, as in SymPy).
- `ChiRV` is SymPy's `sympy.stats.Chi` (the chi distribution): SymPy's top-level `Chi` is the hyperbolic cosine integral. The name follows SymPy's own `ContinuousRV`, `DiscreteRV` and `FiniteRV`.
- Random symbols (`Normal('X', 0, 1)`, `Die('D')`, ...) are symbols (`Sym`) that carry their probability space: they print as their name, compare structurally with their space and can be used in any expression; `x > 3` and `x == 5` of Python are `Gt(X, 3)` and `Eq(X, 5)`. SymPy's distribution, space and domain classes are exported with SymPy's names and are constructed from their arguments (`new NormalDistribution([mu, sigma])`); the distributions are applied with `dist.pdf(x)` (SymPy `dist(x)`). A density is a distribution, a `Lambda` (`d.call(x)`, SymPy `d(x)`) or, for a finite space, a `FiniteDensity` (a `Map` from values to probabilities, `d.call(v)`).
- The unevaluated `Probability`, `Expectation`, `Variance`, `Covariance`, `Moment` and `CentralMoment` are expression nodes (`ExpectationNode`, ...) that can also be called like SymPy's constructors; `e.doit({ deep: false })`, `expand(e)` and `rewrite(e, 'Integral')` behave like SymPy's methods, and `e.evaluateIntegral()` is SymPy's `evaluate_integral`. Keyword arguments of SymPy (`evaluate=False`, `check=False`) are trailing options objects.
- Joint random symbols and discrete-time stochastic processes are indexed with `X.at(i)` (SymPy `X[i]`), continuous-time processes are applied with `X.call(t)` (SymPy `X(t)`); joint distributions are applied with `dist.call(x1, x2, ...)`. The stochastic processes, `TransitionMatrixOf`, `GeneratorMatrixOf`, `StochasticStateSpaceOf`, `ExpectationMatrix`, `VarianceMatrix` and `CrossCovarianceMatrix` are node classes `...Node` that can also be called like SymPy's constructors. A parameter named `n` in SymPy is not a getter of the same name (`n` is evalf): Wishart's degrees of freedom are `dof`.
- Sampling (`sample`, `sample_iter`, `sampling_density`, `sample_stochastic_process`, and `numsamples=` of the probability functions) needs numpy, scipy or pymc and is not ported.
- `sympify(null)` and `sympify(undefined)` throw `SympifyError`. SymPy's `sympify(None)` returns `None`, which would be a `null` result (rule 9); this is a deliberate difference, and the doctest `print(sympify(None))` is recorded in `tools/sympy-reference/doctest-exclusions.json`. For the same reason `parseValue('None')` throws `SympifyError`, where SymPy's `parse_expr('None')` returns `None`.
- SymPy's context manager `with evaluate(False): ...` is `evaluate(false, () => ...)`: the callback runs with automatic evaluation of `add`, `mul` and `pow` switched off (`globalParameters` holds the flags). SymPy's `distribute` context manager is not ported (the name is the strategies rule `distribute`).
- `intpoly` (`@symjs/symjs/calculus`) is the namespace of the helpers of `sympy.integrals.intpoly` (`intpoly.decompose`, `intpoly.norm`, `intpoly.intersection`, `intpoly.pointSort`, ...), whose names collide with other SymPy functions; `polytopeIntegrate`, the only one SymPy exports at top level, is also exported by itself.
- `styleof` returns a `Map` of Graphviz attributes, following the dictionary policy. `attrprint` and style inputs also accept records for compatibility. `purestr` accepts `{ withArgs: true }` to return the expression string and its argument strings.
- `translate(name)` translates LaTeX symbol modifiers; with additional arguments it performs the character/subsequence translation of `utilities.misc.translate`. Both forms share one public definition.
- `sstr` is SymPy's `sstr`: the `str` form of an expression or of a container of them, with the option `fullPrec`; it is no longer an alias of `str`.
- `Curve` is SymPy's geometric `Curve` (`@symjs/symjs/geometry`), an expression node; `lineIntegrate` takes any curve with `functions` and `limits` (the `ParametricCurve` type of `@symjs/symjs/calculus`), so the calculus entry no longer exports a `Curve` class of its own.

## Documentation comments

Every export of every entry point, and every public member of an exported class, has a documentation comment. The comments are written for TypeDoc, which generates the API reference from them.

- **Tags.** Only tags that TypeDoc understands are used:
  - descriptions: the summary (the first paragraph) and `@remarks`;
  - signatures: `@param`, `@typeParam`, `@returns`, `@throws` and `@defaultValue`;
  - examples and references: `@example`, `@see` and `{@link}`;
  - stability: `@deprecated`, `@experimental` and `@internal`;
  - grouping: `@category`, and `@module` in the comment of an entry point.
- **Signatures.** A function or method documents each parameter with `@param` and its result with `@returns`. The keys of an options object are documented on the properties of its options type. `@throws` names the errors of the API's contract (`NotImplementedError`, `NonlinearError`, ...).
- **SymPy counterpart.** `@see` gives the full dotted path of the SymPy object that the export ports, in the form ``@see SymPy `sympy.polys.polytools.factor_list` ``. A method gives the method's path (`sympy.core.expr.Expr.as_coefficient`). An export without a SymPy counterpart has no such `@see`. A deprecated alias names its replacement in `@deprecated` with `{@link}`.
- **Examples.** `@example` holds a fenced `ts` block. The example imports what it uses from the root or from the entry points that export the names (`import { ex, factorList } from '@symjs/symjs';`), so it is self-contained and type-checks with TypeScript 7 `tsc` against the published declarations. An export with a SymPy counterpart carries the examples of its SymPy docstring (its cases in the doctest corpus `tools/sympy-corpus/doctest`), translated to the public API; the `ex` tagged template writes SymPy's expressions with free symbols as they are (`` factor(ex`x**2 - 1`) ``). The expected result is SymPy's `str()` output, written in a comment that starts with `// =>` after the expression statement it belongs to; continuation lines of a multiline result start with `//   `. Where symjs deliberately differs from SymPy's output (a mathematically corrected result, or an equivalent form accepted by the doctest comparison), the example shows symjs's result and a `@remarks` paragraph gives SymPy's.
- **Checks.** `bun run docs:examples` type-checks and runs every `@example` and compares the `// =>` results; `bun run docs:coverage` writes [api-docs-coverage.md](api-docs-coverage.md), the coverage of the comments per source area (see [tools/api-docs](../tools/api-docs/README.md)).

## Entry points and tree-shaking

- The package has one entry point per feature area: `core`, `special`, `simplify`, `polys`, `calculus`, `solvers`, `sets`, `matrices`; the root `@symjs/symjs` re-exports these areas. LaTeX parsing is available only from `@symjs/symjs/parsing`. Every export belongs to exactly one entry point.
- **The core does not import the other areas** (checked by `tests/entries.test.ts`). Where the core needs a feature of another area (`expr.simplify()`, `expr.integrate()`, `expr.series()`, `expr.rewrite()`), it calls a late-bound implementation that the area registers when loaded; without it the call throws an error naming the entry point to import. Core functions that merely use another area when available (for example `isConstant` simplifying a derivative) fall back to working without it.
- **Importing an entry point makes everything it contains available**, including late-bound implementations: entry points are listed as having side effects, and every entry point imports the core.
- The root only re-exports the entry points and is side-effect free: a bundle of named imports from the root includes the entry points those names belong to (all of them for `import * as`), so `import { Rational } from '@symjs/symjs'` costs what the core entry costs, and `import { integrate } from '@symjs/symjs'` brings the calculus entry. Without a bundler, importing the root loads every entry point.
- An engine that registers itself on load but that most uses of its entry point do not need (the sparse domain matrices `SDM` of the polys entry) is re-exported through a side-effect-free module: a bundle includes it when one of its exports is used or a module that uses it is included (`DomainMatrix` and the rref algorithms import it). `DDM.toSdm()` of a bundle that uses neither throws an error naming the module. The orders and prime ideals of number fields follow the same rule: `AlgebraicField.maximalOrder`, `discriminant`, `integralBasis` and `primesAbove` are registered by the modules behind `roundTwo` and `primeDecomp`, so a bundle that calls them imports one of those functions.
- Matrices call `simplify` late-bound (`inv`, `pow` with a negative exponent, `eigenvals`, `simplify`, `equalsSimplified`, `isSymmetric`, the zero tests of `rref` and `nullspace` on symbolic entries, ...): the matrices entry loads the simplify area, so these work whenever `Matrix` comes from the matrices entry or the root. The number fields, Lie algebras, ciphers and quaternions use matrices of numbers without loading the simplification engine.
- Modules with top-level side effects (registrations into the core registries) are listed in `sideEffects` in `package.json`, generated by `scripts/side-effects.mjs`; all other modules are side-effect free. New registrations must live in such a module and the list must be regenerated (the tests fail otherwise).
- Conditional exports select ESM `.d.ts` or CommonJS `.d.cts` declarations with explicit relative extensions. `bun run test:package` checks the published files with NodeNext and Bundler resolution, and executes ESM/CJS and minified consumers.
- The build keeps one output file per source module (ESM `.js` and CommonJS `.cjs`), so consumers' bundlers can drop unused modules and every entry point shares one copy of the classes and registries.
- Size budgets for typical imports are checked by `scripts/size.mjs --check`; a budget is raised only together with the change that needs it.

## Inventory (461 exports)

| Group | Count | Treatment |
|---|---:|---|
| Same name as a SymPy public name | 194 | stable |
| SymPy name after camelCase conversion | 53 | stable |
| SymPy method as a function | 62 | stable |
| symjs-specific or internal | 154 | classified below |

## Classification of symjs-specific and internal exports

| Export | Level | New name | Note |
|---|---|---|---|
| `Sym` | stable |  | SymPy `Symbol` (renamed: `Symbol` is a JavaScript global) |
| `Constant` | stable | `NumberSymbol` | pi, E, ... (SymPy NumberSymbol) |
| `Fn` | experimental | `AppliedFunction` | node class of known functions |
| `BoolAtom` | stable | `BooleanAtom` | SymPy class name |
| `Special` | internal |  | oo, zoo, nan are reached through S |
| `UndefFn` | stable | `AppliedUndef` | SymPy class name |
| `S` | stable |  | SymPy singleton registry |
| `compareExpr` | internal |  | use ordered/sortKey |
| `isRational` | stable |  | SymPy is_Rational |
| `isFloat` | stable |  | SymPy is_Float |
| `isSymbol` | stable |  | SymPy is_Symbol |
| `isAdd` | stable |  | SymPy is_Add |
| `isMul` | stable |  | SymPy is_Mul |
| `isPow` | stable |  | SymPy is_Pow |
| `isFn` | stable | `isFunction` | SymPy is_Function |
| `isInteger` | stable |  | SymPy is_Integer (type guard) |
| `isNum` | stable | `isNumber` | SymPy is_Number |
| `ExtensionExpr` | stable |  | base class for extend modules |
| `CFunction`, `CBooleanFunction` | experimental |  | base classes of the applications of the C99 math function classes (`expm1`, ..., `isnan`, `isinf`; SymPy `Function` and `BooleanFunction`) |
| `mul` | stable |  | arithmetic helper (SymPy Mul) |
| `sub` | stable |  | arithmetic helper |
| `neg` | stable |  | arithmetic helper |
| `rational` | deprecated | `Rational.of` |  |
| `splitCoeff` | internal |  | use asCoeffMul |
| `isReal` | stable |  | assumption query (SymPy is_real) |
| `isPositive` | stable |  | assumption query |
| `isNegative` | stable |  | assumption query |
| `isNonNegative` | stable |  | assumption query |
| `isNonZero` | stable |  | assumption query |
| `isZero` | stable |  | assumption query |
| `isIntegerQ` | stable | `isIntegerValued` | assumption query (SymPy is_integer) |
| `keepCoeff` | internal |  | SymPy _keep_coeff (private) |
| `argsCncSplit` | internal |  | use argsCnc |
| `asTwoTerms` | stable |  | SymPy as_two_terms |
| `freeSymbols` | stable |  | SymPy free_symbols |
| `mapBottomUp` | stable | `bottomUp` | SymPy bottom_up |
| `rebuild` | experimental |  | func(*args) for extension authors |
| `ordered` | stable |  | SymPy ordered |
| `countOpsVisual` | internal |  | countOps(e, { visual: true }) |
| `isInstance` | internal |  |  |
| `fn` | experimental |  | build a known function by name |
| `abs` | stable | `Abs` | SymPy class name (abs kept as alias) |
| `dagger` | experimental |  | SymPy physics Dagger |
| `beta` | stable |  | SymPy beta |
| `zeta` | stable |  | SymPy zeta |
| `besselj` | stable |  | SymPy besselj |
| `bessely` | stable |  | SymPy bessely |
| `besseli` | stable |  | SymPy besseli |
| `besselk` | stable |  | SymPy besselk |
| `airyai` | stable |  | SymPy airyai |
| `airybi` | stable |  | SymPy airybi |
| `airyaiprime` | stable |  | SymPy airyaiprime |
| `airybiprime` | stable |  | SymPy airybiprime |
| `functions` | internal |  | symbols(..., { cls: SymFunction }) |
| `derivative` | stable | `Derivative` | SymPy class name |
| `transformIntegral` | stable |  | Integral.transform |
| `principalValue` | stable |  | Integral.principal_value |
| `doitConcrete` | internal |  | use doit |
| `reverseOrder` | stable |  | Sum.reverse_order |
| `Concrete` | experimental |  | node class of Sum/Product |
| `rel` | internal |  | use Eq, Lt, ... |
| `piecewise` | stable | `Piecewise` | SymPy class name |
| `registerRewrite` | experimental |  | rewrite rules for extend modules |
| `rewriteRules` | internal |  |  |
| `keepCoeffSympy` | internal |  |  |
| `unevaluatedAdd` | internal |  |  |
| `rewriteExp` | internal |  | rewrite(e, 'exp') |
| `rewriteTrig` | internal |  | rewrite(e, 'cos') |
| `expsimp` | internal |  |  |
| `exptotrig` | internal |  |  |
| `combineExp` | internal |  |  |
| `UPoly` | internal |  | use Poly |
| `polyCoefficients` | internal |  | use Poly |
| `factorPoly` | internal |  | use factorList |
| `PolificationFailed` | stable |  | SymPy exception |
| `polyDiv` | stable | `div` | SymPy div |
| `sortGens` | internal |  |  |
| `mgcd` | internal |  | use gcd |
| `mlcm` | internal |  | use lcm |
| `divExact` | internal |  | use exquo |
| `CRootOf` | stable |  | SymPy CRootOf |
| `rootOf` | stable | `rootof` | SymPy rootof |
| `asEquation` | internal |  |  |
| `invertEquation` | internal |  | SymPy _invert (private) |
| `odeOrder` | stable |  | SymPy ode_order |
| `piecewiseIntegrate` | internal |  | integrate handles Piecewise |
| `sumIsConvergent` | stable | `isConvergent` | Sum.is_convergent |
| `sumIsAbsolutelyConvergent` | stable | `isAbsolutelyConvergent` | Sum.is_absolutely_convergent |
| `symmetrizeExpr` | internal |  | use symmetrize |
| `evalfPrec` | internal |  | evalf with a binary precision |
| `toComplex` | experimental |  | double-precision value |
| `lambdify` | stable |  | SymPy lambdify |
| `float` | stable |  | Float constructor helper |
| `precToDps` | stable |  | mpmath prec_to_dps |
| `dpsToPrec` | stable |  | mpmath dps_to_prec |
| `str` | stable | `sstr` | SymPy sstr (str kept as alias) |
| `orderedTerms` | stable | `asOrderedTerms` | SymPy as_ordered_terms |
| `orderedFactors` | stable | `asOrderedFactors` | SymPy as_ordered_factors |
| `compareKeys` | internal |  |  |
| `latex` | stable |  | SymPy latex |
| `parse` | stable | `parseExpr` | SymPy parse_expr (parse kept as alias) |
| `ex` | stable |  | tagged template parser |
| `matrixExp` | stable |  | Matrix.exp |
| `matrixLog` | stable |  | Matrix.log |
| `ldl` | stable | `LDLdecomposition` | Matrix.LDLdecomposition |
| `luDecomposition` | stable | `LUdecomposition` | Matrix.LUdecomposition |
| `qrDecomposition` | stable | `QRdecomposition` | Matrix.QRdecomposition |
| `blockDiag` | stable |  | SymPy block_diag |
| `permanent` | stable |  | Matrix.permanent |
| `rationalFromFloat` | internal |  | Rational.fromFloat |
| `rationalFromString` | internal |  | Rational.fromString |
| `expandSymbolNames` | internal |  | symbols() parsing |
| `limitDenominator` | stable |  | Rational.limit_denominator |
| `factorInt` | stable | `factorint` | SymPy factorint |
| `extractLeadingOrder` | internal |  |  |
| `finiteDiffWeights` | stable |  | SymPy finite_diff_weights |
| `asFiniteDifference` | stable |  | Derivative.as_finite_difference |
| `SetExpr` | stable |  | SymPy Set (JavaScript Set is taken) |
| `Interval` | stable |  | SymPy Interval |
| `FiniteSet` | stable |  | SymPy FiniteSet |
| `SetOp` | internal |  | Union/Intersection/Complement nodes |
| `ImageSet` | stable |  | SymPy ImageSet |
| `ConditionSet` | stable |  | SymPy ConditionSet |
| `imageSet` | stable | `imageset` | SymPy imageset |
| `EmptySet` | stable |  | SymPy EmptySet |
| `Reals` | stable |  | SymPy Reals |
| `Integers` | stable |  | SymPy Integers |
| `Naturals` | stable |  | SymPy Naturals |
| `Naturals0` | stable |  | SymPy Naturals0 |
| `Complexes` | stable |  | SymPy Complexes |
| `interval` | deprecated | `Interval.of` |  |
| `openInterval` | deprecated | `Interval.open` | SymPy Interval.open |
| `Lopen` | deprecated | `Interval.Lopen` | SymPy Interval.Lopen |
| `Ropen` | deprecated | `Interval.Ropen` | SymPy Interval.Ropen |
| `finiteSet` | deprecated | `FiniteSet.of` |  |
| `union` | stable | `Union` | SymPy class name |
| `intersection` | stable |  | SymPy geometry `intersection` (`@symjs/symjs/geometry`); sets are intersected with `Intersection` |
| `complement` | stable | `Complement` | SymPy class name |
| `contains` | stable |  | Set.contains |
| `containsQ` | internal |  |  |
| `isSubset` | stable |  | Set.is_subset |
| `asRelational` | stable |  | Set.as_relational |
| `inf` | stable |  | Set.inf |
| `sup` | stable |  | Set.sup |
| `BoolOp` | internal |  | And/Or/Not nodes |
| `and` | stable | `And` | SymPy class name |
| `or` | stable | `Or` | SymPy class name |
| `not` | stable | `Not` | SymPy class name |
| `asExprSetPairs` | stable |  | Piecewise.as_expr_set_pairs |
| `isprime` | stable |  | SymPy isprime |
| `firstMotzkins` | experimental |  | motzkin.find_first_n_motzkins |
| `motzkinNumbersInRange` | experimental |  | motzkin.find_motzkin_numbers_in_range |
| `isMotzkin` | experimental |  | motzkin.is_motzkin |
| `factorSystemCond` | stable |  | SymPy factor_system_cond |
| `symbol` | stable |  | Symbol constructor helper |
| `expand_mul` | stable | `expandMul` | camelCase |
| `expand_multinomial` | stable | `expandMultinomial` | camelCase |
| `expand_power_exp` | stable | `expandPowerExp` | camelCase |
| `expand_power_base` | stable | `expandPowerBase` | camelCase |
| `expand_log` | stable | `expandLog` | camelCase |
| `expand_trig` | stable | `expandTrig` | camelCase |
| `expand_complex` | stable | `expandComplex` | camelCase |

## Differential geometry subpath

`@symjs/symjs/diffgeom` exposes SymPy's differential-geometry namespace,
including `Point`, `TensorProduct`, `WedgeProduct`, and `Commutator`. Its `Point`
is distinct from the Euclidean `Point` in `@symjs/symjs/geometry`. Names in this
namespace are qualified by the subpath and are not re-exported from the root entry. Evaluating constructors (`Differential`,
`TensorProduct`, `WedgeProduct`, `Commutator`, `LieDerivative`) are factory calls
returning expressions, including zero or scalar results. Use the base `rcall`
to apply them and expressions containing them. `rcall` accepts null input slots
for partial contractions; its result is always an expression. The public names
and their stability levels are listed in the base API report.

Predefined charts follow the same camelCase conversion: `R2_r` becomes `R2R`,
`R2_origin` becomes `R2Origin`, and `e_x` becomes `eX`. Coordinate relations are
Maps keyed by `[sourceName, targetName]`. Series keyword arguments are the
trailing `{ coordSys, coeffs }` object.
