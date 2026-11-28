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

A site is a line of SymPy's test source with assertions (65211 assertions on 63763 lines), counted once however often a loop runs it. Omitted: the line has no case, only omitted records (a site with several reasons counts under each). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it). Plan: `extract` for a reason the extractor is to cover, `to decide` for one whose verification by symjs is still to be decided.

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 57887 |
| omitted | 5876 |
| partly omitted | 1441 |
| unrecorded | 0 |

| Omission reason | Plan | Omitted sites | Partly omitted sites |
| --- | --- | ---: | ---: |
| not-exported-api | extract | 1662 | 57 |
| unserializable-input | extract | 759 | 3 |
| private-api | to decide | 749 | 8 |
| non-call-expression | extract | 717 | 35 |
| optional-dependency | to decide | 388 | 0 |
| python-runtime-api | to decide | 382 | 29 |
| stateful-iterator-input | extract | 303 | 21 |
| reference-assertion-failed | extract | 183 | 2 |
| test-exception:AssertionError | extract | 166 | 0 |
| not-executed | extract | 84 | 0 |
| test-utility | to decide | 48 | 1 |
| unsupported-assertion | extract | 47 | 4 |
| upstream-skip | to decide | 35 | 0 |
| reference-exception | extract | 29 | 1 |
| marked-slow | to decide | 25 | 0 |
| marked-xfail | to decide | 22 | 0 |
| Python test class sympy.core.tests.test_expr.NonArithmetic requires Python method execution | to decide | 22 | 0 |
| test-exception:TypeError | extract | 19 | 0 |
| not-collected | extract | 18 | 0 |
| unsupported-raises | extract | 18 | 0 |
| marked-skip | to decide | 16 | 0 |
| test-exception:NotImplementedError | extract | 16 | 0 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Bar requires Python method execution | to decide | 14 | 0 |
| marked-tooslow | to decide | 13 | 0 |
| serialization-error | extract | 12 | 1 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Foo requires Python method execution | to decide | 11 | 0 |
| Python test class sympy.functions.special.tests.test_hyper.test_hyperrep.<locals>.myrep requires Python method execution | to decide | 8 | 0 |
| test-exception:AttributeError | extract | 8 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolInMulOnce requires Python method execution | to decide | 7 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolInMulOnce requires Python method execution | to decide | 7 | 0 |
| Python test class sympy.core.tests.test_cache.test_cached_property.<locals>.A requires Python method execution | to decide | 6 | 0 |
| test-timeout | extract | 6 | 0 |
| deprecated-api | to decide | 5 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_ge_le.<locals>.PowTest requires Python method execution | to decide | 4 | 0 |
| Python test class sympy.utilities.tests.test_decorator.deprecated.<locals>.deprecated_decorator.<locals>.wrapper requires Python method execution | to decide | 4 | 0 |
| reference-did-not-raise | extract | 4 | 0 |
| test-exception:Failed | extract | 4 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Bar requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Foo requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE2.<locals>.MyInt requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_operations.test_AssocOp_flatten.<locals>.MyAssoc requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_EvalEq.<locals>.PowTest requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_eq.<locals>.PowTest requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.printing.tests.test_latex.test_print_basic.<locals>.UnimplementedExpr requires Python method execution | to decide | 3 | 0 |
| test-exception:ValueError | extract | 3 | 0 |
| non-boolean-assertion | extract | 2 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolRemovesOtherSymbols requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolRemovesOtherSymbols requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_expr.test_non_string_equality.<locals>.BadRepr requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_Function.<locals>.myfunc requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.V requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.X requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_singleton_redefinition.<locals>.TestSingleton requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton_sub requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.integrals.tests.test_integrals.test_diff_wrt.<locals>.Test requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.PropertiesOnlyMatrix requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index1 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index2 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index1 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index2 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.printing.tests.test_latex.test_emptyPrinter.<locals>.MyObject requires Python method execution | to decide | 2 | 0 |
| test-exception:UnhandledInput | extract | 2 | 0 |
| Python test class sympy.assumptions.tests.test_refine.test_eval_refine.<locals>.MockExpr requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_arit.test_issue_3531b.<locals>.Foo requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug1.<locals>.T requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug2.<locals>.T requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_expr.SpecialOp requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_extractions.<locals>.sign_invariant requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE3.<locals>.MySymbol requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_diff_wrt_intlike.<locals>.Two requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_extensibility_eval.<locals>.MyFunc requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_add_dispatcher.<locals>.NewBase requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_mul_dispatcher.<locals>.NewBase requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5b requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_issue_16859.<locals>.no requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.plotting.tests.test_plot.DummyBackendNotOk requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.plotting.tests.test_plot.DummyBackendOk requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.polys.tests.test_partfrac.test_noncommutative_pseudomultivariate.<locals>.foo requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.C requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.D requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.printing.tests.test_mathml.test_print_AssocOp.<locals>.TestAssocOp requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_decorator.test_memoize_property.<locals>.TestMemoize requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test1 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test2 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test3 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test4 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test5 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test6 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_lambdify.test_lambdify_Derivative_custom_printer.<locals>.MyPrinter requires Python method execution | to decide | 1 | 0 |
| test-exception:PolynomialError | extract | 1 | 0 |
| test-exception:RecursionError | extract | 1 | 0 |
| unstable-result-representation | extract | 1 | 0 |
| duplicate | extract | 0 | 1291 |
| Python test class sympy.combinatorics.tests.test_permutations.test_Permutation_subclassing.<locals>.CustomPermutation requires Python method execution | to decide | 0 | 7 |
