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
| assumptions | 90.45% | 90.45% | 199 | 0 | 0 | 21 | 0 |
| calculus | 100.00% | 100.00% | 123 | 0 | 0 | 0 | 0 |
| categories | 87.27% | 87.27% | 48 | 0 | 0 | 7 | 0 |
| codegen | 88.89% | 88.89% | 16 | 0 | 0 | 2 | 0 |
| combinatorics | 96.53% | 96.37% | 584 | 1 | 0 | 21 | 0 |
| concrete | 100.00% | 98.25% | 168 | 3 | 0 | 0 | 0 |
| core | 86.60% | 86.60% | 879 | 0 | 0 | 136 | 0 |
| crypto | 97.50% | 97.50% | 78 | 0 | 0 | 2 | 0 |
| diffgeom | 93.88% | 91.84% | 90 | 2 | 0 | 6 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 98.52% | 98.02% | 991 | 5 | 0 | 15 | 0 |
| geometry | 98.87% | 98.68% | 524 | 1 | 0 | 6 | 0 |
| holonomic | 100.00% | 100.00% | 38 | 0 | 0 | 0 | 0 |
| integrals | 96.98% | 96.48% | 192 | 1 | 0 | 6 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 92.86% | 92.86% | 195 | 0 | 0 | 15 | 0 |
| matrices | 96.07% | 96.07% | 1051 | 0 | 0 | 43 | 0 |
| ntheory | 98.71% | 98.71% | 229 | 0 | 0 | 3 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 94.08% | 94.02% | 1556 | 1 | 0 | 98 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 90.27% | 90.27% | 102 | 0 | 0 | 11 | 0 |
| sets | 94.86% | 94.86% | 166 | 0 | 0 | 9 | 0 |
| simplify | 95.44% | 95.44% | 293 | 0 | 0 | 14 | 0 |
| solvers | 88.72% | 88.27% | 399 | 2 | 0 | 51 | 0 |
| stats | 97.77% | 95.77% | 430 | 9 | 0 | 10 | 0 |
| strategies | 37.50% | 37.50% | 3 | 0 | 0 | 5 | 0 |
| tensor | 93.95% | 93.95% | 264 | 0 | 0 | 17 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 81.37% | 80.39% | 82 | 1 | 0 | 19 | 0 |
| vector | 84.94% | 84.94% | 141 | 0 | 0 | 25 | 0 |
| **all** | **94.16%** | **93.86%** | 9091 | 29 | 0 | 566 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.03% | 98.03% | 149 | 0 | 0 | 3 | 0 |
| assumptions | 98.05% | 97.96% | 2208 | 2 | 17 | 27 | 0 |
| calculus | 96.24% | 96.06% | 536 | 1 | 6 | 15 | 0 |
| categories | 92.41% | 92.41% | 341 | 0 | 0 | 28 | 0 |
| codegen | 97.18% | 91.55% | 65 | 4 | 0 | 2 | 0 |
| combinatorics | 91.24% | 91.24% | 2635 | 0 | 0 | 253 | 0 |
| concrete | 95.18% | 89.72% | 986 | 60 | 37 | 16 | 0 |
| core | 91.90% | 90.54% | 12025 | 181 | 56 | 1020 | 0 |
| crypto | 99.70% | 99.70% | 2674 | 0 | 0 | 8 | 0 |
| diffgeom | 91.93% | 89.24% | 199 | 6 | 0 | 18 | 0 |
| discrete | 99.24% | 98.85% | 259 | 1 | 0 | 2 | 0 |
| functions | 96.37% | 84.44% | 12283 | 1736 | 133 | 395 | 0 |
| geometry | 93.86% | 93.38% | 1383 | 7 | 4 | 87 | 0 |
| holonomic | 95.26% | 95.26% | 181 | 0 | 0 | 9 | 0 |
| integrals | 85.93% | 81.36% | 1920 | 108 | 88 | 244 | 0 |
| liealgebras | 94.74% | 93.68% | 89 | 1 | 0 | 5 | 0 |
| logic | 97.41% | 97.41% | 3837 | 0 | 2 | 100 | 0 |
| matrices | 92.06% | 91.61% | 5339 | 26 | 33 | 430 | 0 |
| ntheory | 99.20% | 99.20% | 20162 | 0 | 1 | 162 | 0 |
| parsing | 94.97% | 94.27% | 1069 | 8 | 10 | 47 | 0 |
| plotting | 48.97% | 48.78% | 499 | 2 | 29 | 493 | 0 |
| polys | 91.04% | 90.43% | 13688 | 92 | 13 | 1344 | 0 |
| printing | 96.36% | 96.34% | 3948 | 1 | 10 | 139 | 0 |
| series | 94.46% | 93.31% | 1854 | 23 | 24 | 86 | 0 |
| sets | 97.10% | 96.93% | 2209 | 4 | 3 | 63 | 0 |
| simplify | 95.71% | 94.78% | 3559 | 35 | 72 | 89 | 0 |
| solvers | 86.73% | 85.11% | 4939 | 94 | 165 | 605 | 0 |
| stats | 97.77% | 96.52% | 2162 | 28 | 3 | 47 | 0 |
| strategies | 100.00% | 100.00% | 10 | 0 | 0 | 0 | 0 |
| tensor | 89.08% | 89.00% | 2258 | 2 | 16 | 261 | 0 |
| unify | 94.23% | 94.23% | 49 | 0 | 1 | 2 | 0 |
| utilities | 79.58% | 77.99% | 737 | 15 | 69 | 124 | 0 |
| vector | 82.10% | 82.10% | 633 | 0 | 4 | 134 | 0 |
| **all** | **93.83%** | **91.70%** | 104885 | 2437 | 796 | 6258 | 0 |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65828 assertions on 63763 lines), counted once however often a loop runs it. To extract: the line has no case yet, only omitted records (a site with several reasons counts under each). Waiting for a symjs API: SymPy's public API has the operation or input form the assertion uses and symjs does not yet. Out of scope: the line has no case, and its assertion is about SymPy's internals, Python's runtime or an optional library, which no public symjs call can establish (the groups below). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it).

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 59605 |
| to extract | 0 |
| waiting for a symjs API | 137 |
| out of scope | 4021 |
| partly omitted | 1935 |
| unrecorded | 0 |

| Omission reason | To extract | Waiting for a symjs API | Out of scope | Partly omitted |
| --- | ---: | ---: | ---: | ---: |
| not-exported-api | 0 | 112 | 744 | 74 |
| python-runtime-api | 0 | 9 | 409 | 51 |
| unserializable-input | 0 | 8 | 664 | 3 |
| unsupported-assertion | 0 | 5 | 16 | 3 |
| optional-dependency | 0 | 3 | 385 | 0 |
| private-api | 0 | 0 | 781 | 1069 |
| non-call-expression | 0 | 0 | 313 | 29 |
| not-executed | 0 | 0 | 87 | 257 |
| marked-xfail | 0 | 0 | 86 | 0 |
| stateful-iterator-input | 0 | 0 | 73 | 3 |
| reference-exception | 0 | 0 | 53 | 1 |
| test-utility | 0 | 0 | 51 | 1 |
| reference-assertion-failed | 0 | 0 | 39 | 2 |
| upstream-skip | 0 | 0 | 35 | 0 |
| marked-slow | 0 | 0 | 25 | 0 |
| Python test class sympy.core.tests.test_expr.NonArithmetic requires Python method execution | 0 | 0 | 24 | 0 |
| not-collected | 0 | 0 | 18 | 0 |
| unsupported-raises | 0 | 0 | 17 | 0 |
| marked-skip | 0 | 0 | 16 | 0 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Bar requires Python method execution | 0 | 0 | 16 | 0 |
| test-exception:AssertionError | 0 | 0 | 14 | 0 |
| marked-tooslow | 0 | 0 | 12 | 0 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Foo requires Python method execution | 0 | 0 | 12 | 0 |
| test-exception:TypeError | 0 | 0 | 10 | 0 |
| Python test class sympy.functions.special.tests.test_hyper.test_hyperrep.<locals>.myrep requires Python method execution | 0 | 0 | 8 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolInMulOnce requires Python method execution | 0 | 0 | 7 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolInMulOnce requires Python method execution | 0 | 0 | 7 | 0 |
| unstable-result-representation | 0 | 0 | 7 | 0 |
| Python test class sympy.core.tests.test_cache.test_cached_property.<locals>.A requires Python method execution | 0 | 0 | 6 | 0 |
| reference-did-not-raise | 0 | 0 | 5 | 0 |
| test-exception:AttributeError | 0 | 0 | 5 | 0 |
| test-timeout | 0 | 0 | 5 | 0 |
| deprecated-api | 0 | 0 | 4 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_ge_le.<locals>.PowTest requires Python method execution | 0 | 0 | 4 | 0 |
| Python test class sympy.utilities.tests.test_decorator.deprecated.<locals>.deprecated_decorator.<locals>.wrapper requires Python method execution | 0 | 0 | 4 | 0 |
| test-exception:NotImplementedError | 0 | 0 | 4 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Bar requires Python method execution | 0 | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Foo requires Python method execution | 0 | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE2.<locals>.MyInt requires Python method execution | 0 | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_operations.test_AssocOp_flatten.<locals>.MyAssoc requires Python method execution | 0 | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_EvalEq.<locals>.PowTest requires Python method execution | 0 | 0 | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_eq.<locals>.PowTest requires Python method execution | 0 | 0 | 3 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.OperationsOnlyMatrix requires Python method execution | 0 | 0 | 3 | 0 |
| Python test class sympy.printing.tests.test_latex.test_print_basic.<locals>.UnimplementedExpr requires Python method execution | 0 | 0 | 3 | 0 |
| test-exception:ValueError | 0 | 0 | 3 | 0 |
| non-boolean-assertion | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolRemovesOtherSymbols requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolRemovesOtherSymbols requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug2.<locals>.T requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_expr.test_non_string_equality.<locals>.BadRepr requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_Function.<locals>.myfunc requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.V requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.X requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_singleton_redefinition.<locals>.TestSingleton requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton_sub requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.integrals.tests.test_integrals.test_diff_wrt.<locals>.Test requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.PropertiesOnlyMatrix requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index1 requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index2 requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index1 requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index2 requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.polys.tests.test_partfrac.test_noncommutative_pseudomultivariate.<locals>.foo requires Python method execution | 0 | 0 | 2 | 0 |
| Python test class sympy.printing.tests.test_latex.test_emptyPrinter.<locals>.MyObject requires Python method execution | 0 | 0 | 2 | 0 |
| test-exception:UnhandledInput | 0 | 0 | 2 | 0 |
| Python test class OperationsOnlyMatrix: its replace with map=True maps each entry to a (value, mapping) pair, unlike Matrix.replace | 0 | 0 | 1 | 0 |
| Python test class sympy.assumptions.tests.test_refine.test_eval_refine.<locals>.MockExpr requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_arit.test_issue_3531b.<locals>.Foo requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug1.<locals>.T requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_expr.SpecialOp requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_extractions.<locals>.sign_invariant requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE3.<locals>.MySymbol requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_diff_wrt_intlike.<locals>.Two requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_extensibility_eval.<locals>.MyFunc requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_add_dispatcher.<locals>.NewBase requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_mul_dispatcher.<locals>.NewBase requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5 requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5b requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_issue_16859.<locals>.no requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.plotting.tests.test_plot.DummyBackendNotOk requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.plotting.tests.test_plot.DummyBackendOk requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.C requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.D requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.printing.tests.test_mathml.test_print_AssocOp.<locals>.TestAssocOp requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_decorator.test_memoize_property.<locals>.TestMemoize requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test1 requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test2 requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test3 requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test4 requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test5 requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test6 requires Python method execution | 0 | 0 | 1 | 0 |
| Python test class sympy.utilities.tests.test_lambdify.test_lambdify_Derivative_custom_printer.<locals>.MyPrinter requires Python method execution | 0 | 0 | 1 | 0 |
| test-exception:RecursionError | 0 | 0 | 1 | 0 |
| duplicate | 0 | 0 | 0 | 435 |
| case-limit | 0 | 0 | 0 | 19 |
| Python test class sympy.combinatorics.tests.test_permutations.test_Permutation_subclassing.<locals>.CustomPermutation requires Python method execution | 0 | 0 | 0 | 7 |
| completed | 0 | 0 | 0 | 2 |

| Out-of-scope group | Sites | Why |
| --- | ---: | --- |
| Python builtins and protocols | 1243 | The input is Python code or a Python runtime object that only the Python interpreter can execute |
| SymPy internals that symjs does not port | 499 | The assertion is about a SymPy-internal object or helper that the port does not have; a public result does not establish it |
| Outside the base package | 404 | sympy.physics and sympy.codegen are outside the base package |
| No SymPy reference | 357 | SymPy 1.14 gives no usable expected value: the call raises or does not finish, the written XFAIL value is mathematically wrong, or the line does not run upstream (the detail says which) |
| Canonicalization machinery | 114 | A correct expression does not establish the ordering or internal witness requested here |
| Equation recognition and solver bookkeeping | 100 | Different valid solution algorithms can disagree on every intermediate classification |
| ODE algorithm selection and coefficient data | 92 | Neither a hint nor a solution verifies the intermediate dictionary or trial set |
| Array converter intermediates | 91 | A final matrix can agree with different intermediate index maps |
| Python callables composed into rules | 87 | The rule is built from Python functions of the test and called as a Python function |
| NumPy coercion, arithmetic dispatch and dtype | 79 | The foreign scalar/array type is the stimulus |
| numpy lambdify backend | 53 | Correct JS arithmetic would not verify compilation or execution against this library |
| Host scalar/container classes | 45 | Exclude the native-type assertion itself |
| Default object truth | 44 | An object being truthy supplies no symbolic expected value |
| NumPy, SciPy sparse and mpmath matrix interchange | 40 | Plain arrays would bypass the interoperability regression |
| Generator ordering | 39 | Exclude the standalone sorting service |
| Rewrite and integration machinery | 38 | The intermediate property requires its own interface |
| Unknown-object comparison mocks | 35 | Overriding a JS method would not intercept the upstream language operator |
| Matplotlib axes, figure or backend lifecycle | 34 | Replaying sampled coordinates cannot verify the renderer |
| Group and sieve internals | 31 | The intermediate property requires its own interface |
| Vacuous upstream assertions | 31 | The upstream assertion verifies nothing: a list comprehension asserted for being non-empty, or a conditional expression whose other branch is a truthy constant |
| Polynomial algorithm intermediates | 30 | The intermediate property requires its own interface |
| Python operator and construction dispatch | 29 | A TS subclass alone does not reproduce Python language dispatch |
| FLINT/GMPY storage, conversion and repr | 28 | Different storage is allowed for the same mathematical matrix |
| CPython metadata, numeric ABCs and caches | 27 | Neither the module cache nor the interpreter’s class registration is a symbolic result |
| Matrix storage and construction | 27 | The intermediate property requires its own interface |
| scipy lambdify backend | 27 | Correct JS arithmetic would not verify compilation or execution against this library |
| FLINT-selected DomainMatrix storage | 26 | Domain and entries cannot prove which backend was selected |
| Comparator self-tests | 23 | Calling a test-local matcher would only test the matcher |
| Root isolation state | 22 | Keep the interval/cache implementation assertions separate from numerical accuracy |
| Host representations and storage | 21 | The assertion depends on the host object layout or display protocol |
| Solver and logic internals | 20 | The intermediate property requires its own interface |
| stats sample | 20 | symjs does not provide stats sample() |
| Postprocessor/dispatcher registration | 18 | A hand-built product would skip the registration and precedence being tested |
| NumPy/SciPy and optional PyMC sampling adapters | 17 | A JS draw cannot certify the selected library or its state |
| Descriptors, decorators and metaclasses | 15 | A manually cached TS value would test the fixture implementation |
| Python numeric/index protocols | 15 | Calling an explicit conversion would bypass the protocol being tested |
| tensorflow lambdify backend | 15 | Correct JS arithmetic would not verify compilation or execution against this library |
| Coefficient-preserving construction | 14 | Internal construction switches and their precise tree shape are the assertion |
| Fu rule intermediates | 12 | The private step is independently selectable only inside the port |
| Parser transformation registry | 12 | Parsing an expression cannot certify callback identity |
| Core construction and predicate helpers | 10 | The intermediate property requires its own interface |
| Upstream group-test utilities | 10 | The boolean oracle itself is under test |
| User-defined comparisons | 10 | A hand-computed boolean would bypass dispatch |
| Abstract base constructor round trips | 9 | Upstream explicitly marks these abstract |
| GMPY/FLINT implementation repr | 9 | These strings identify the Python backend |
| Lazy imports and tracing | 9 | These assertions bind to host instrumentation |
| FLINT-dependent modular ordering | 8 | The upstream branches deliberately require different outcomes |
| Random LRA cross-check | 8 | Replaying a SAT boolean drops the conflict/minimality assertions |
| Simplex tableaux and dispatch | 8 | An optimal objective cannot verify the asserted primal/dual basis |
| Host printer and repr fixtures | 6 | Rendering a normal symbolic expression would skip the foreign class or custom printer |
| Iterable marker and exclusion protocols | 6 | The marker/dunder interaction distinguishes these cases |
| numexpr lambdify backend | 6 | Correct JS arithmetic would not verify compilation or execution against this library |
| Plot argument preprocessing and vector kind dispatch | 6 | The intermediate property requires its own interface |
| Z3 backend | 6 | The named external solver is the subject |
| cupy lambdify backend | 5 | Correct JS arithmetic would not verify compilation or execution against this library |
| jax lambdify backend | 5 | Correct JS arithmetic would not verify compilation or execution against this library |
| Python-only strict conversion | 5 | A constructed symbolic complex or Range would bypass the conversion being tested |
| Endpoint helper errors | 4 | Substituting or taking a limit cannot reproduce this private method’s error conditions |
| GMPY2 and python-flint object conversion | 4 | Constructing a JS rational would skip the conversion being asserted |
| Matplotlib-guarded deprecated setters | 4 | The compatibility path itself is the behavior |
| mpmath representation | 4 | These assertions target a foreign runtime representation |
| PyMC sampling | 4 | These checks run through the PyMC integration |
| Foreign library values | 3 | The input is a NumPy value |
| Hanging or recursive Wester cases | 3 | The skipped assertions lack a usable reference result |
| Meijer integration lookup table | 3 | A final antiderivative cannot establish coverage of the rule table |
| Orthogonality validation | 3 | Successful frame construction alone cannot verify the isolated validator |
| RawMatrix ring attribute | 3 | These three sites exercise deprecated ring inference |
| Improper integrals at an interior pole | 2 | Both expectations conflate distinct results |
| NumPy scalar precision in Poisson | 2 | Replacing the foreign scalar loses the constructor regression |
| Worker-thread isolation | 2 | A truthy result in a single thread would skip the isolation check |
| Arbitrary Python tuple return | 1 | A symbolic Tuple changes the native return-type assertion |
| Bare Set construction | 1 | Upstream questions whether this instantiation is meaningful |
| Function implementation details | 1 | The intermediate property requires its own interface |
| Internal Meijer rewrite oracle | 1 | Testing the input against itself or a final antiderivative would lose the rule under test |
| minidom object properties | 1 | A DOM implementation supplies these values independently of the symbolic printer |
| numba lambdify backend | 1 | Correct JS arithmetic would not verify compilation or execution against this library |
| Poly as a Matrix element | 1 | Replacing Poly by an expression removes the regression under test |
| Refine hook mock | 1 | A truthy expression alone does not verify that the mock method ran |
| Unimplemented Shor gate | 1 | Upstream marks the gate unimplemented |
