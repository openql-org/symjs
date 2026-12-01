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
| concrete | 96.63% | 91.17% | 1002 | 60 | 21 | 16 | 0 |
| core | 91.97% | 90.61% | 12035 | 180 | 47 | 1020 | 0 |
| crypto | 99.70% | 99.70% | 2674 | 0 | 0 | 8 | 0 |
| diffgeom | 91.93% | 89.24% | 199 | 6 | 0 | 18 | 0 |
| discrete | 99.24% | 98.85% | 259 | 1 | 0 | 2 | 0 |
| functions | 96.98% | 93.00% | 13529 | 579 | 38 | 395 | 6 |
| geometry | 93.86% | 93.38% | 1383 | 7 | 4 | 87 | 0 |
| holonomic | 95.26% | 95.26% | 181 | 0 | 0 | 9 | 0 |
| integrals | 87.33% | 83.69% | 1975 | 86 | 55 | 244 | 0 |
| liealgebras | 94.74% | 93.68% | 89 | 1 | 0 | 5 | 0 |
| logic | 97.46% | 97.46% | 3839 | 0 | 0 | 100 | 0 |
| matrices | 92.38% | 91.94% | 5358 | 26 | 14 | 430 | 0 |
| ntheory | 99.20% | 99.20% | 20162 | 0 | 1 | 162 | 0 |
| parsing | 95.50% | 94.80% | 1075 | 8 | 4 | 47 | 0 |
| plotting | 49.07% | 48.88% | 500 | 2 | 28 | 493 | 0 |
| polys | 91.07% | 90.46% | 13693 | 92 | 8 | 1344 | 0 |
| printing | 96.41% | 96.39% | 3950 | 1 | 8 | 139 | 0 |
| series | 94.51% | 93.36% | 1855 | 23 | 21 | 86 | 2 |
| sets | 97.10% | 96.93% | 2209 | 4 | 3 | 63 | 0 |
| simplify | 97.12% | 96.19% | 3612 | 35 | 19 | 89 | 0 |
| solvers | 87.39% | 85.97% | 4989 | 82 | 126 | 605 | 1 |
| stats | 97.77% | 96.56% | 2163 | 27 | 3 | 47 | 0 |
| strategies | 100.00% | 100.00% | 10 | 0 | 0 | 0 | 0 |
| tensor | 89.32% | 89.24% | 2264 | 2 | 10 | 261 | 0 |
| unify | 94.23% | 94.23% | 49 | 0 | 1 | 2 | 0 |
| utilities | 79.47% | 77.99% | 737 | 14 | 69 | 124 | 1 |
| vector | 82.23% | 82.23% | 634 | 0 | 3 | 134 | 0 |
| **all** | **94.08%** | **92.99%** | 106359 | 1243 | 506 | 6258 | 10 |

## Doctest extraction by example

An example is one `>>>` statement of a SymPy docstring (27077 in the extracted modules). Extracted: the example is a case. The other examples with an output are omitted, each with a reason. To extract: no decision covers the omission yet. Waiting for a symjs API: SymPy's public API has the operation or printed form the example uses and symjs does not yet. Out of scope: the example is about Python's runtime, SymPy's internals or an optional library, which no public symjs call can establish, or SymPy gives no usable expected value for it (the groups below). Without output: setup statements, which only run.

| Examples | Count |
| --- | ---: |
| in the docstrings | 27077 |
| extracted | 11502 |
| to extract | 0 |
| waiting for a symjs API | 0 |
| out of scope | 1077 |
| without output | 14498 |

| Omission reason | To extract | Waiting for a symjs API | Out of scope |
| --- | ---: | ---: | ---: |
| private-api | 0 | 0 | 430 |
| not-exported-api | 0 | 0 | 264 |
| non-call-expression | 0 | 0 | 208 |
| upstream-skip | 0 | 0 | 93 |
| statement-or-setup | 0 | 0 | 40 |
| reference-exception | 0 | 0 | 16 |
| rendering-backend-construction | 0 | 0 | 16 |
| python-runtime-api | 0 | 0 | 5 |
| unsupported-result-type | 0 | 0 | 4 |
| illustrative-output | 0 | 0 | 1 |

| Out-of-scope group | Examples | Why |
| --- | ---: | --- |
| SymPy internals the port does not have | 487 | The example documents a private helper of SymPy (a name with a leading underscore, or a method of a private class); the port has no counterpart with the same contract, so no public symjs call can establish it |
| Python builtins and protocols | 424 | The example calls Python's math module or Python introspection, its outcome is decided by a Python class the docstring defines or by a Python builtin container, or its result is a Python object with no public name to compare (a NumPy function, a class SymPy does not export) |
| No SymPy reference | 106 | SymPy 1.14 gives no usable expected value: the example is marked # doctest: +SKIP and never runs, its written output elides a random value, it does not finish, its docstring fails as written and is not collected by SymPy's doctest run, or it raises or returns against what its docstring documents (the detail says which) |
| Python callables | 26 | The example passes or returns a Python function (a key function, a strategy rule composed from Python callables, the callback of an implemented function, the lambdas that select the exponents of a product order); its outcome is that function's Python behaviour |
| Outside the base package | 17 | Plot rendering backends and external TeX rendering are done by connector packages, and code printers for other programming languages (ccode) belong to code generation; all are outside the base package |
| Optional Python libraries | 10 | The example runs only with python-flint ground types or with TensorFlow; the reference uses Python ground types, and symjs has neither library |
| Nothing to verify | 4 | The example displays a constant of the singleton registry (S.Pi, S.EmptySet); there is no operation whose result could be checked |
| Foreign library values | 3 | The example's input or result is a value of NumPy, mpmath or Python itself, not a SymPy object |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65828 assertions on 63763 lines), counted once however often a loop runs it. To extract: the line has no case yet, only omitted records (a site with several reasons counts under each). Waiting for a symjs API: SymPy's public API has the operation or input form the assertion uses and symjs does not yet. Out of scope: the line has no case, and its assertion is about SymPy's internals, Python's runtime or an optional library, which no public symjs call can establish (the groups below). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it).

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 59739 |
| to extract | 8 |
| waiting for a symjs API | 15 |
| out of scope | 4001 |
| partly omitted | 1933 |
| unrecorded | 0 |

| Omission reason | To extract | Waiting for a symjs API | Out of scope | Partly omitted |
| --- | ---: | ---: | ---: | ---: |
| unserializable-input | 4 | 6 | 666 | 3 |
| optional-dependency | 3 | 0 | 385 | 0 |
| unsupported-assertion | 1 | 0 | 16 | 3 |
| not-exported-api | 0 | 9 | 720 | 69 |
| private-api | 0 | 0 | 781 | 1069 |
| python-runtime-api | 0 | 0 | 410 | 51 |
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
| Python test class sympy.utilities.tests.test_lambdify.test_lambdify_Derivative_custom_printer.<locals>.MyPrinter requires Python method execution | 0 | 0 | 2 | 0 |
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
| test-exception:RecursionError | 0 | 0 | 1 | 0 |
| duplicate | 0 | 0 | 0 | 433 |
| case-limit | 0 | 0 | 0 | 19 |
| Python test class sympy.combinatorics.tests.test_permutations.test_Permutation_subclassing.<locals>.CustomPermutation requires Python method execution | 0 | 0 | 0 | 7 |
| completed | 0 | 0 | 0 | 2 |

| Out-of-scope group | Sites | Why |
| --- | ---: | --- |
| Python builtins and protocols | 1245 | The input is Python code or a Python runtime object that only the Python interpreter can execute |
| SymPy internals that symjs does not port | 477 | The assertion is about a SymPy-internal object or helper that the port does not have; a public result does not establish it |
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

## Stale cases

- packages/symjs/tests/utilities.corpus.test.ts > sympy/utilities/tests/test_wester.py > test_R19:2010
- packages/symjs/tests/series/fourier.corpus.test.ts > sympy/series/tests/test_fourier.py > test_FourierSeries__add__sub:136
- packages/symjs/tests/series/fourier.corpus.test.ts > sympy/series/tests/test_fourier.py > test_FourierSeries__add__sub:138
- packages/symjs/tests/solvers/solveset.corpus.test.ts > sympy/solvers/tests/test_solveset.py > test_issue_5132_1:2243
- packages/symjs/tests/functions/special/errorfunctions.corpus.test.ts > sympy/functions/special/tests/test_error_functions.py > test_ei:427
- packages/symjs/tests/functions/special/errorfunctions.corpus.test.ts > sympy/functions/special/tests/test_error_functions.py > test_expint:480
- packages/symjs/tests/functions/special/errorfunctions.corpus.test.ts > sympy/functions/special/tests/test_error_functions.py > test_expint:483
- packages/symjs/tests/functions/special/errorfunctions.corpus.test.ts > sympy/functions/special/tests/test_error_functions.py > test_expint:485
- packages/symjs/tests/functions/special/zetafunctions.corpus.test.ts > sympy/functions/special/tests/test_zeta_functions.py > test_lerchphi_expansion:215
- packages/symjs/tests/functions/special/zetafunctions.corpus.test.ts > sympy/functions/special/tests/test_zeta_functions.py > test_lerchphi_expansion:225
