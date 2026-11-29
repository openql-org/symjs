# SymPy agreement of generated corpus tests (`bun run corpus:report`)

Generated from the `*.corpus.test.ts` files; do not edit.
Rate = cases that give SymPy's result / all cases; Exact rate = cases printed as SymPy prints them / all cases.
Exact: the same `str()` output. Equivalent: a mathematically equal result in another form (listed in [compat-equivalent-cases.md](compat-equivalent-cases.md)).
Fails: translated, the result differs. Todo: not translated yet.

## Doctests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| abc | 0.00% | 0.00% | 0 | 0 | 0 | 3 | 0 |
| algebras | 100.00% | 100.00% | 64 | 0 | 0 | 0 | 0 |
| assumptions | 92.27% | 92.27% | 203 | 0 | 0 | 17 | 0 |
| calculus | 100.00% | 100.00% | 123 | 0 | 0 | 0 | 0 |
| categories | 87.27% | 87.27% | 48 | 0 | 0 | 7 | 0 |
| codegen | 88.89% | 88.89% | 16 | 0 | 0 | 2 | 0 |
| combinatorics | 96.53% | 96.37% | 584 | 1 | 0 | 21 | 0 |
| concrete | 100.00% | 98.25% | 168 | 3 | 0 | 0 | 0 |
| core | 89.75% | 89.75% | 911 | 0 | 0 | 104 | 0 |
| crypto | 97.50% | 97.50% | 78 | 0 | 0 | 2 | 0 |
| diffgeom | 93.88% | 91.84% | 90 | 2 | 0 | 6 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 98.91% | 98.42% | 995 | 5 | 0 | 11 | 0 |
| geometry | 99.06% | 98.87% | 525 | 1 | 0 | 5 | 0 |
| holonomic | 100.00% | 100.00% | 38 | 0 | 0 | 0 | 0 |
| integrals | 95.98% | 95.48% | 190 | 1 | 0 | 8 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 92.86% | 92.86% | 195 | 0 | 0 | 15 | 0 |
| matrices | 95.06% | 95.06% | 1040 | 0 | 0 | 54 | 0 |
| ntheory | 98.71% | 98.71% | 229 | 0 | 0 | 3 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 94.68% | 94.62% | 1566 | 1 | 0 | 88 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 90.27% | 90.27% | 102 | 0 | 0 | 11 | 0 |
| sets | 94.86% | 94.86% | 166 | 0 | 0 | 9 | 0 |
| simplify | 95.11% | 95.11% | 292 | 0 | 0 | 15 | 0 |
| solvers | 91.15% | 90.71% | 410 | 2 | 0 | 40 | 0 |
| stats | 97.77% | 95.77% | 430 | 9 | 0 | 10 | 0 |
| strategies | 37.50% | 37.50% | 3 | 0 | 0 | 5 | 0 |
| tensor | 93.95% | 93.95% | 264 | 0 | 0 | 17 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 82.35% | 81.37% | 83 | 1 | 0 | 18 | 0 |
| vector | 91.57% | 91.57% | 152 | 0 | 0 | 14 | 0 |
| **all** | **94.78%** | **94.48%** | 9151 | 29 | 0 | 506 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.68% | 98.68% | 150 | 0 | 0 | 2 | 0 |
| assumptions | 98.77% | 98.68% | 2246 | 2 | 15 | 13 | 0 |
| calculus | 96.27% | 96.09% | 541 | 1 | 5 | 16 | 0 |
| categories | 92.14% | 92.14% | 340 | 0 | 0 | 29 | 0 |
| codegen | 97.18% | 91.55% | 65 | 4 | 0 | 2 | 0 |
| combinatorics | 92.60% | 92.60% | 2490 | 0 | 1 | 198 | 0 |
| concrete | 93.51% | 88.21% | 965 | 58 | 43 | 28 | 0 |
| core | 88.79% | 87.49% | 10274 | 153 | 294 | 1022 | 0 |
| crypto | 99.84% | 99.84% | 5062 | 0 | 0 | 8 | 0 |
| diffgeom | 91.47% | 88.63% | 187 | 6 | 0 | 18 | 0 |
| discrete | 100.00% | 99.48% | 191 | 1 | 0 | 0 | 0 |
| functions | 79.95% | 67.56% | 9580 | 1756 | 119 | 2724 | 0 |
| geometry | 94.73% | 94.25% | 1360 | 7 | 14 | 62 | 0 |
| holonomic | 95.26% | 95.26% | 181 | 0 | 0 | 9 | 0 |
| integrals | 82.95% | 78.34% | 1769 | 104 | 72 | 313 | 0 |
| liealgebras | 94.62% | 93.55% | 87 | 1 | 0 | 5 | 0 |
| logic | 99.08% | 99.07% | 15160 | 2 | 45 | 96 | 0 |
| matrices | 91.98% | 91.53% | 5195 | 26 | 27 | 428 | 0 |
| ntheory | 98.79% | 98.79% | 70348 | 0 | 777 | 82 | 0 |
| parsing | 70.42% | 69.95% | 745 | 5 | 6 | 309 | 0 |
| plotting | 46.48% | 46.24% | 387 | 2 | 23 | 425 | 0 |
| polys | 90.98% | 90.35% | 13112 | 92 | 60 | 1249 | 0 |
| printing | 90.04% | 90.02% | 3680 | 1 | 24 | 383 | 0 |
| series | 96.36% | 95.14% | 1802 | 23 | 9 | 60 | 0 |
| sets | 95.43% | 95.30% | 2087 | 3 | 37 | 63 | 0 |
| simplify | 93.82% | 91.52% | 1511 | 38 | 4 | 98 | 0 |
| solvers | 87.65% | 85.97% | 4719 | 92 | 207 | 471 | 0 |
| stats | 95.88% | 94.62% | 2092 | 28 | 3 | 88 | 0 |
| strategies | 90.00% | 90.00% | 9 | 0 | 0 | 1 | 0 |
| tensor | 88.56% | 88.48% | 2236 | 2 | 51 | 238 | 0 |
| unify | 78.95% | 78.95% | 30 | 0 | 1 | 7 | 0 |
| utilities | 75.40% | 74.68% | 519 | 5 | 11 | 160 | 0 |
| vector | 87.96% | 87.96% | 672 | 0 | 4 | 88 | 0 |
| **all** | **93.89%** | **92.50%** | 159792 | 2412 | 1852 | 8695 | 0 |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65211 assertions on 63763 lines), counted once however often a loop runs it. To extract: the line has no case yet, only omitted records (a site with several reasons counts under each). Out of scope: the line has no case, and its assertion is about SymPy's internals, Python's runtime or an optional library, which no public symjs call can establish (the groups below). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it).

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 57887 |
| to extract | 4493 |
| out of scope | 1383 |
| partly omitted | 1441 |
| unrecorded | 0 |

| Omission reason | To extract | Out of scope | Partly omitted |
| --- | ---: | ---: | ---: |
| not-exported-api | 1662 | 0 | 57 |
| unserializable-input | 759 | 0 | 3 |
| non-call-expression | 717 | 0 | 35 |
| stateful-iterator-input | 303 | 0 | 21 |
| python-runtime-api | 242 | 140 | 29 |
| reference-assertion-failed | 183 | 0 | 2 |
| test-exception:AssertionError | 166 | 0 | 0 |
| not-executed | 84 | 0 | 0 |
| private-api | 73 | 676 | 8 |
| unsupported-assertion | 47 | 0 | 4 |
| reference-exception | 29 | 0 | 1 |
| optional-dependency | 25 | 363 | 0 |
| test-utility | 24 | 24 | 1 |
| test-exception:TypeError | 19 | 0 | 0 |
| not-collected | 18 | 0 | 0 |
| unsupported-raises | 18 | 0 | 0 |
| upstream-skip | 17 | 18 | 0 |
| marked-xfail | 16 | 6 | 0 |
| test-exception:NotImplementedError | 16 | 0 | 0 |
| marked-tooslow | 13 | 0 | 0 |
| serialization-error | 12 | 0 | 1 |
| Python test class sympy.functions.special.tests.test_hyper.test_hyperrep.<locals>.myrep requires Python method execution | 8 | 0 | 0 |
| test-exception:AttributeError | 8 | 0 | 0 |
| test-timeout | 6 | 0 | 0 |
| reference-did-not-raise | 4 | 0 | 0 |
| test-exception:Failed | 4 | 0 | 0 |
| Python test class sympy.printing.tests.test_latex.test_print_basic.<locals>.UnimplementedExpr requires Python method execution | 3 | 0 | 0 |
| test-exception:ValueError | 3 | 0 | 0 |
| marked-skip | 2 | 14 | 0 |
| non-boolean-assertion | 2 | 0 | 0 |
| Python test class sympy.core.tests.test_function.test_Function.<locals>.myfunc requires Python method execution | 2 | 0 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.V requires Python method execution | 2 | 0 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.X requires Python method execution | 2 | 0 | 0 |
| Python test class sympy.integrals.tests.test_integrals.test_diff_wrt.<locals>.Test requires Python method execution | 2 | 0 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.PropertiesOnlyMatrix requires Python method execution | 2 | 0 | 0 |
| test-exception:UnhandledInput | 2 | 0 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolInMulOnce requires Python method execution | 1 | 6 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolInMulOnce requires Python method execution | 1 | 6 | 0 |
| deprecated-api | 1 | 4 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton requires Python method execution | 1 | 1 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton_sub requires Python method execution | 1 | 1 | 0 |
| Python test class sympy.plotting.tests.test_plot.DummyBackendNotOk requires Python method execution | 1 | 0 | 0 |
| Python test class sympy.plotting.tests.test_plot.DummyBackendOk requires Python method execution | 1 | 0 | 0 |
| Python test class sympy.polys.tests.test_partfrac.test_noncommutative_pseudomultivariate.<locals>.foo requires Python method execution | 1 | 0 | 0 |
| test-exception:PolynomialError | 1 | 0 | 0 |
| test-exception:RecursionError | 1 | 0 | 0 |
| unstable-result-representation | 1 | 0 | 0 |
| marked-slow | 0 | 25 | 0 |
| Python test class sympy.core.tests.test_expr.NonArithmetic requires Python method execution | 0 | 22 | 0 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Bar requires Python method execution | 0 | 14 | 0 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Foo requires Python method execution | 0 | 11 | 0 |
| Python test class sympy.core.tests.test_cache.test_cached_property.<locals>.A requires Python method execution | 0 | 6 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_ge_le.<locals>.PowTest requires Python method execution | 0 | 4 | 0 |
| Python test class sympy.utilities.tests.test_decorator.deprecated.<locals>.deprecated_decorator.<locals>.wrapper requires Python method execution | 0 | 4 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Bar requires Python method execution | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Foo requires Python method execution | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE2.<locals>.MyInt requires Python method execution | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_operations.test_AssocOp_flatten.<locals>.MyAssoc requires Python method execution | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_EvalEq.<locals>.PowTest requires Python method execution | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_eq.<locals>.PowTest requires Python method execution | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolRemovesOtherSymbols requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolRemovesOtherSymbols requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_expr.test_non_string_equality.<locals>.BadRepr requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_singleton_redefinition.<locals>.TestSingleton requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index1 requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index2 requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index1 requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index2 requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.printing.tests.test_latex.test_emptyPrinter.<locals>.MyObject requires Python method execution | 0 | 2 | 0 |
| Python test class sympy.assumptions.tests.test_refine.test_eval_refine.<locals>.MockExpr requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_arit.test_issue_3531b.<locals>.Foo requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug1.<locals>.T requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug2.<locals>.T requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_expr.SpecialOp requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_extractions.<locals>.sign_invariant requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE3.<locals>.MySymbol requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_diff_wrt_intlike.<locals>.Two requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_extensibility_eval.<locals>.MyFunc requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_add_dispatcher.<locals>.NewBase requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_mul_dispatcher.<locals>.NewBase requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5 requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5b requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_issue_16859.<locals>.no requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.C requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.D requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.printing.tests.test_mathml.test_print_AssocOp.<locals>.TestAssocOp requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_decorator.test_memoize_property.<locals>.TestMemoize requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test1 requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test2 requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test3 requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test4 requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test5 requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test6 requires Python method execution | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_lambdify.test_lambdify_Derivative_custom_printer.<locals>.MyPrinter requires Python method execution | 0 | 1 | 0 |
| duplicate | 0 | 0 | 1291 |
| Python test class sympy.combinatorics.tests.test_permutations.test_Permutation_subclassing.<locals>.CustomPermutation requires Python method execution | 0 | 0 | 7 |

| Out-of-scope group | Reason | Sites | Why |
| --- | --- | ---: | --- |
| Canonicalization machinery | private-api | 114 | A correct expression does not establish the ordering or internal witness requested here |
| Equation recognition and solver bookkeeping | private-api | 100 | Different valid solution algorithms can disagree on every intermediate classification |
| ODE algorithm selection and coefficient data | private-api | 92 | Neither a hint nor a solution verifies the intermediate dictionary or trial set |
| Array converter intermediates | private-api | 91 | A final matrix can agree with different intermediate index maps |
| NumPy coercion, arithmetic dispatch and dtype | optional-dependency | 79 | The foreign scalar/array type is the stimulus |
| numpy lambdify backend | optional-dependency | 53 | Correct JS arithmetic would not verify compilation or execution against this library |
| Host scalar/container classes | python-runtime-api | 45 | Exclude the native-type assertion itself |
| Default object truth | python-runtime-api | 44 | An object being truthy supplies no symbolic expected value |
| NumPy, SciPy sparse and mpmath matrix interchange | optional-dependency | 40 | Plain arrays would bypass the interoperability regression |
| Generator ordering | private-api | 39 | Exclude the standalone sorting service |
| Rewrite and integration machinery | private-api | 38 | The intermediate property requires its own interface |
| Unknown-object comparison mocks | Python test class | 35 | Overriding a JS method would not intercept the upstream language operator |
| Matplotlib axes, figure or backend lifecycle | optional-dependency | 34 | Replaying sampled coordinates cannot verify the renderer |
| Group and sieve internals | private-api | 31 | The intermediate property requires its own interface |
| Polynomial algorithm intermediates | private-api | 30 | The intermediate property requires its own interface |
| Python operator and construction dispatch | Python test class | 29 | A TS subclass alone does not reproduce Python language dispatch |
| FLINT/GMPY storage, conversion and repr | optional-dependency | 28 | Different storage is allowed for the same mathematical matrix |
| CPython metadata, numeric ABCs and caches | python-runtime-api | 27 | Neither the module cache nor the interpreter’s class registration is a symbolic result |
| Matrix storage and construction | private-api | 27 | The intermediate property requires its own interface |
| scipy lambdify backend | optional-dependency | 27 | Correct JS arithmetic would not verify compilation or execution against this library |
| FLINT-selected DomainMatrix storage | optional-dependency | 26 | Domain and entries cannot prove which backend was selected |
| Comparator self-tests | test-utility | 23 | Calling a test-local matcher would only test the matcher |
| Root isolation state | marked-slow | 22 | Keep the interval/cache implementation assertions separate from numerical accuracy |
| Host representations and storage | private-api | 21 | The assertion depends on the host object layout or display protocol |
| Solver and logic internals | private-api | 20 | The intermediate property requires its own interface |
| Postprocessor/dispatcher registration | Python test class | 18 | A hand-built product would skip the registration and precedence being tested |
| NumPy/SciPy and optional PyMC sampling adapters | optional-dependency | 17 | A JS draw cannot certify the selected library or its state |
| Descriptors, decorators and metaclasses | Python test class | 15 | A manually cached TS value would test the fixture implementation |
| Python numeric/index protocols | Python test class | 15 | Calling an explicit conversion would bypass the protocol being tested |
| tensorflow lambdify backend | optional-dependency | 15 | Correct JS arithmetic would not verify compilation or execution against this library |
| Coefficient-preserving construction | private-api | 14 | Internal construction switches and their precise tree shape are the assertion |
| Fu rule intermediates | private-api | 12 | The private step is independently selectable only inside the port |
| Parser transformation registry | python-runtime-api | 12 | Parsing an expression cannot certify callback identity |
| Core construction and predicate helpers | private-api | 10 | The intermediate property requires its own interface |
| Upstream group-test utilities | private-api | 10 | The boolean oracle itself is under test |
| User-defined comparisons | Python test class | 10 | A hand-computed boolean would bypass dispatch |
| Abstract base constructor round trips | marked-skip | 9 | Upstream explicitly marks these abstract |
| GMPY/FLINT implementation repr | optional-dependency | 9 | These strings identify the Python backend |
| Lazy imports and tracing | python-runtime-api | 9 | These assertions bind to host instrumentation |
| FLINT-dependent modular ordering | optional-dependency | 8 | The upstream branches deliberately require different outcomes |
| Random LRA cross-check | upstream-skip | 8 | Replaying a SAT boolean drops the conflict/minimality assertions |
| Simplex tableaux and dispatch | private-api | 8 | An optimal objective cannot verify the asserted primal/dual basis |
| Host printer and repr fixtures | Python test class | 6 | Rendering a normal symbolic expression would skip the foreign class or custom printer |
| Iterable marker and exclusion protocols | Python test class | 6 | The marker/dunder interaction distinguishes these cases |
| numexpr lambdify backend | optional-dependency | 6 | Correct JS arithmetic would not verify compilation or execution against this library |
| Plot argument preprocessing and vector kind dispatch | private-api | 6 | The intermediate property requires its own interface |
| Z3 backend | upstream-skip | 6 | The named external solver is the subject |
| cupy lambdify backend | optional-dependency | 5 | Correct JS arithmetic would not verify compilation or execution against this library |
| jax lambdify backend | optional-dependency | 5 | Correct JS arithmetic would not verify compilation or execution against this library |
| Python-only strict conversion | private-api | 5 | A constructed symbolic complex or Range would bypass the conversion being tested |
| Endpoint helper errors | private-api | 4 | Substituting or taking a limit cannot reproduce this private method’s error conditions |
| GMPY2 and python-flint object conversion | optional-dependency | 4 | Constructing a JS rational would skip the conversion being asserted |
| Matplotlib-guarded deprecated setters | optional-dependency | 4 | The compatibility path itself is the behavior |
| mpmath representation | marked-xfail | 4 | These assertions target a foreign runtime representation |
| PyMC sampling | upstream-skip | 4 | These checks run through the PyMC integration |
| Hanging or recursive Wester cases | marked-skip | 3 | The skipped assertions lack a usable reference result |
| Meijer integration lookup table | marked-slow | 3 | A final antiderivative cannot establish coverage of the rule table |
| Orthogonality validation | private-api | 3 | Successful frame construction alone cannot verify the isolated validator |
| RawMatrix ring attribute | deprecated-api | 3 | These three sites exercise deprecated ring inference |
| Improper integrals at an interior pole | marked-xfail | 2 | Both expectations conflate distinct results |
| NumPy scalar precision in Poisson | optional-dependency | 2 | Replacing the foreign scalar loses the constructor regression |
| Worker-thread isolation | python-runtime-api | 2 | A truthy result in a single thread would skip the isolation check |
| Arbitrary Python tuple return | Python test class | 1 | A symbolic Tuple changes the native return-type assertion |
| Bare Set construction | marked-skip | 1 | Upstream questions whether this instantiation is meaningful |
| Function implementation details | private-api | 1 | The intermediate property requires its own interface |
| Internal Meijer rewrite oracle | test-utility | 1 | Testing the input against itself or a final antiderivative would lose the rule under test |
| minidom object properties | python-runtime-api | 1 | A DOM implementation supplies these values independently of the symbolic printer |
| numba lambdify backend | optional-dependency | 1 | Correct JS arithmetic would not verify compilation or execution against this library |
| Poly as a Matrix element | deprecated-api | 1 | Replacing Poly by an expression removes the regression under test |
| Refine hook mock | Python test class | 1 | A truthy expression alone does not verify that the mock method ran |
| Unimplemented Shor gate | marked-skip | 1 | Upstream marks the gate unimplemented |
