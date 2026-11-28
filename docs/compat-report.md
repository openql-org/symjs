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
| core | 90.05% | 90.05% | 914 | 0 | 0 | 101 | 0 |
| crypto | 97.50% | 97.50% | 78 | 0 | 0 | 2 | 0 |
| diffgeom | 93.88% | 91.84% | 90 | 2 | 0 | 6 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 98.71% | 98.22% | 993 | 5 | 0 | 13 | 0 |
| geometry | 97.93% | 97.74% | 519 | 1 | 0 | 11 | 0 |
| holonomic | 100.00% | 100.00% | 38 | 0 | 0 | 0 | 0 |
| integrals | 95.98% | 95.48% | 190 | 1 | 0 | 8 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 92.86% | 92.86% | 195 | 0 | 0 | 15 | 0 |
| matrices | 95.06% | 95.06% | 1040 | 0 | 0 | 54 | 0 |
| ntheory | 98.71% | 98.71% | 229 | 0 | 0 | 3 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 94.50% | 94.44% | 1563 | 1 | 0 | 91 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 90.27% | 90.27% | 102 | 0 | 0 | 11 | 0 |
| sets | 94.86% | 94.86% | 166 | 0 | 0 | 9 | 0 |
| simplify | 95.11% | 95.11% | 292 | 0 | 0 | 15 | 0 |
| solvers | 90.71% | 90.27% | 408 | 2 | 0 | 42 | 0 |
| stats | 97.77% | 95.77% | 430 | 9 | 0 | 10 | 0 |
| strategies | 37.50% | 37.50% | 3 | 0 | 0 | 5 | 0 |
| tensor | 94.31% | 94.31% | 265 | 0 | 0 | 16 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 82.35% | 81.37% | 83 | 1 | 0 | 18 | 0 |
| vector | 84.34% | 84.34% | 140 | 0 | 0 | 26 | 0 |
| **all** | **94.56%** | **94.26%** | 9130 | 29 | 0 | 527 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.50% | 98.50% | 131 | 0 | 0 | 2 | 0 |
| assumptions | 99.47% | 99.38% | 2237 | 2 | 6 | 6 | 0 |
| calculus | 96.78% | 96.60% | 540 | 1 | 4 | 14 | 0 |
| categories | 92.39% | 92.39% | 340 | 0 | 0 | 28 | 0 |
| codegen | 97.18% | 91.55% | 65 | 4 | 0 | 2 | 0 |
| combinatorics | 93.17% | 93.17% | 2072 | 0 | 2 | 150 | 0 |
| concrete | 96.20% | 90.34% | 879 | 57 | 21 | 16 | 0 |
| core | 91.39% | 89.96% | 9968 | 158 | 258 | 696 | 0 |
| crypto | 99.84% | 99.84% | 5059 | 0 | 0 | 8 | 0 |
| diffgeom | 91.43% | 88.57% | 186 | 6 | 0 | 18 | 0 |
| discrete | 100.00% | 99.48% | 191 | 1 | 0 | 0 | 0 |
| functions | 97.91% | 82.28% | 9086 | 1726 | 45 | 186 | 0 |
| geometry | 95.54% | 95.02% | 1087 | 6 | 4 | 47 | 0 |
| holonomic | 95.26% | 95.26% | 181 | 0 | 0 | 9 | 0 |
| integrals | 85.89% | 81.47% | 1345 | 73 | 5 | 228 | 0 |
| liealgebras | 94.62% | 93.55% | 87 | 1 | 0 | 5 | 0 |
| logic | 98.84% | 98.81% | 7724 | 2 | 3 | 88 | 0 |
| matrices | 94.69% | 94.22% | 4844 | 24 | 14 | 259 | 0 |
| ntheory | 99.97% | 99.97% | 45160 | 0 | 0 | 12 | 0 |
| parsing | 98.27% | 91.01% | 790 | 63 | 0 | 15 | 0 |
| plotting | 27.10% | 27.10% | 113 | 0 | 1 | 303 | 0 |
| polys | 94.13% | 93.41% | 12006 | 92 | 29 | 726 | 0 |
| printing | 97.66% | 97.63% | 3588 | 1 | 19 | 67 | 0 |
| series | 98.70% | 97.45% | 1718 | 22 | 0 | 23 | 0 |
| sets | 96.35% | 96.21% | 2030 | 3 | 35 | 42 | 0 |
| simplify | 95.85% | 93.39% | 1440 | 38 | 2 | 62 | 0 |
| solvers | 94.95% | 93.28% | 4357 | 78 | 19 | 217 | 0 |
| stats | 98.43% | 97.11% | 1985 | 27 | 1 | 31 | 0 |
| strategies | 100.00% | 100.00% | 7 | 0 | 0 | 0 | 0 |
| tensor | 95.42% | 95.42% | 2002 | 0 | 5 | 91 | 0 |
| unify | 94.12% | 94.12% | 16 | 0 | 0 | 1 | 0 |
| utilities | 90.18% | 89.11% | 499 | 6 | 1 | 54 | 0 |
| vector | 90.79% | 90.79% | 651 | 0 | 3 | 63 | 0 |
| **all** | **96.93%** | **95.08%** | 122384 | 2391 | 477 | 3469 | 0 |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65220 assertions on 63763 lines), counted once however often a loop runs it. Omitted: every record of the site is an omission (a site with several reasons counts under each). Unrecorded: no record at all (the replay never reached it).

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 51717 |
| omitted | 12046 |
| unrecorded | 0 |

| Omission reason | Sites |
| --- | ---: |
| not-exported-api | 2571 |
| marked-slow | 1962 |
| python-runtime-api | 1333 |
| private-api | 1325 |
| unserializable-input | 944 |
| optional-dependency | 923 |
| non-call-expression | 718 |
| marked-xfail | 547 |
| stateful-iterator-input | 486 |
| unsupported-assertion | 167 |
| test-timeout | 160 |
| not-executed | 137 |
| test-utility | 114 |
| Python test class sympy.matrices.tests.test_matrices.ReductionsOnlyMatrix requires Python method execution | 81 |
| Python test class sympy.matrices.tests.test_commonmatrix.PropertiesOnlyMatrix requires Python method execution | 59 |
| non-boolean-assertion | 44 |
| Python test class sympy.matrices.tests.test_commonmatrix.OperationsOnlyMatrix requires Python method execution | 44 |
| Python test class sympy.matrices.tests.test_commonmatrix.ArithmeticOnlyMatrix requires Python method execution | 36 |
| Python test class sympy.matrices.tests.test_commonmatrix.ShapingOnlyMatrix requires Python method execution | 36 |
| unstable-result-representation | 36 |
| serialization-error | 34 |
| test-exception:AttributeError | 26 |
| upstream-skip | 24 |
| Python test class sympy.core.tests.test_expr.NonArithmetic requires Python method execution | 22 |
| marked-skip | 19 |
| unsupported-raises | 16 |
| Python test class sympy.matrices.tests.test_commonmatrix.SpecialOnlyMatrix requires Python method execution | 15 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Bar requires Python method execution | 14 |
| Python test class sympy.core.tests.test_operations.join requires Python method execution | 13 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Foo requires Python method execution | 11 |
| Python test class sympy.matrices.tests.test_matrices.SubspaceOnlyMatrix requires Python method execution | 11 |
| marked-tooslow | 9 |
| Python test class sympy.core.tests.test_cache.test_cached_property.<locals>.A requires Python method execution | 6 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolInMulOnce requires Python method execution | 6 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolInMulOnce requires Python method execution | 6 |
| deprecated-api | 5 |
| Python test class sympy.matrices.tests.test_commonmatrix.CalculusOnlyMatrix requires Python method execution | 5 |
| Python test class sympy.core.tests.test_relational.test_is_ge_le.<locals>.PowTest requires Python method execution | 4 |
| Python test class sympy.printing.tests.test_str.test_Mul.<locals>.CustomClass1 requires Python method execution | 4 |
| Python test class sympy.utilities.tests.test_decorator.deprecated.<locals>.deprecated_decorator.<locals>.wrapper requires Python method execution | 4 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Bar requires Python method execution | 3 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Foo requires Python method execution | 3 |
| Python test class sympy.core.tests.test_diff.test_diff_no_eval_derivative.<locals>.My requires Python method execution | 3 |
| Python test class sympy.core.tests.test_expr.test_SAGE2.<locals>.MyInt requires Python method execution | 3 |
| Python test class sympy.core.tests.test_operations.test_AssocOp_flatten.<locals>.MyAssoc requires Python method execution | 3 |
| Python test class sympy.core.tests.test_relational.test_EvalEq.<locals>.PowTest requires Python method execution | 3 |
| Python test class sympy.core.tests.test_relational.test_is_eq.<locals>.PowTest requires Python method execution | 3 |
| Python test class sympy.polys.tests.test_polytools.test_noncommutative.<locals>.foo requires Python method execution | 3 |
| Python test class sympy.printing.tests.test_latex.test_print_basic.<locals>.UnimplementedExpr requires Python method execution | 3 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolRemovesOtherSymbols requires Python method execution | 2 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolRemovesOtherSymbols requires Python method execution | 2 |
| Python test class sympy.core.tests.test_expr.test_non_string_equality.<locals>.BadRepr requires Python method execution | 2 |
| Python test class sympy.core.tests.test_expr.test_SAGE1.<locals>.MyInt requires Python method execution | 2 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.V requires Python method execution | 2 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.X requires Python method execution | 2 |
| Python test class sympy.core.tests.test_function.test_unhandled.<locals>.MyExpr requires Python method execution | 2 |
| Python test class sympy.core.tests.test_singleton.test_singleton_redefinition.<locals>.TestSingleton requires Python method execution | 2 |
| Python test class sympy.core.tests.test_sympify.test_sympify2.<locals>.A requires Python method execution | 2 |
| Python test class sympy.integrals.tests.test_integrals.test_diff_wrt.<locals>.Test requires Python method execution | 2 |
| Python test class sympy.matrices.tests.test_commonmatrix.test_non_matmul.<locals>.foo requires Python method execution | 2 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index1 requires Python method execution | 2 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index2 requires Python method execution | 2 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index1 requires Python method execution | 2 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index2 requires Python method execution | 2 |
| Python test class sympy.matrices.tests.test_matrixbase.test_non_matmul.<locals>.foo requires Python method execution | 2 |
| Python test class sympy.polys.agca.tests.test_homomorphisms.test_creation.<locals>.dummy requires Python method execution | 2 |
| Python test class sympy.printing.tests.test_latex.test_emptyPrinter.<locals>.MyObject requires Python method execution | 2 |
| Python test class sympy.printing.tests.test_str.test_Mul.<locals>.CustomClass2 requires Python method execution | 2 |
| Python test class sympy.utilities.tests.test_iterables.test_flatten.<locals>.MyOp requires Python method execution | 2 |
| reference-assertion-failed | 2 |
| test-exception:TypeError | 2 |
| Python test class sympy.assumptions.tests.test_query.test_type_extensibility.<locals>.MyType requires Python method execution | 1 |
| Python test class sympy.assumptions.tests.test_refine.test_eval_refine.<locals>.MockExpr requires Python method execution | 1 |
| Python test class sympy.assumptions.tests.test_refine.test_func_args.<locals>.MyClass requires Python method execution | 1 |
| Python test class sympy.combinatorics.tests.test_permutations.test_Permutation_subclassing.<locals>.CustomPermutation requires Python method execution | 1 |
| Python test class sympy.core.tests.test_arit.test_issue_3531b.<locals>.Foo requires Python method execution | 1 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug1.<locals>.T requires Python method execution | 1 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug2.<locals>.T requires Python method execution | 1 |
| Python test class sympy.core.tests.test_expr.SpecialOp requires Python method execution | 1 |
| Python test class sympy.core.tests.test_expr.test_extractions.<locals>.sign_invariant requires Python method execution | 1 |
| Python test class sympy.core.tests.test_expr.test_is_number.<locals>.A requires Python method execution | 1 |
| Python test class sympy.core.tests.test_expr.test_SAGE3.<locals>.MySymbol requires Python method execution | 1 |
| Python test class sympy.core.tests.test_function.test_diff_wrt_intlike.<locals>.Two requires Python method execution | 1 |
| Python test class sympy.core.tests.test_function.test_eval_sympified.<locals>.F requires Python method execution | 1 |
| Python test class sympy.core.tests.test_function.test_eval_sympified.<locals>.F2 requires Python method execution | 1 |
| Python test class sympy.core.tests.test_function.test_extensibility_eval.<locals>.MyFunc requires Python method execution | 1 |
| Python test class sympy.core.tests.test_function.test_fdiff_argument_index_error.<locals>.myfunc requires Python method execution | 1 |
| Python test class sympy.core.tests.test_operations.test_add_dispatcher.<locals>.NewBase requires Python method execution | 1 |
| Python test class sympy.core.tests.test_operations.test_mul_dispatcher.<locals>.NewBase requires Python method execution | 1 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton requires Python method execution | 1 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton_sub requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5 requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5b requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5c requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_issue_16859.<locals>.no requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify_converter.<locals>.a requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify_converter.<locals>.b requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify_converter.<locals>.c requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify_mro.<locals>.a requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify_mro.<locals>.b requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify_mro.<locals>.c requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify_raises.<locals>.A requires Python method execution | 1 |
| Python test class sympy.core.tests.test_sympify.test_sympify4.<locals>.A requires Python method execution | 1 |
| Python test class sympy.polys.tests.test_partfrac.test_noncommutative.<locals>.foo requires Python method execution | 1 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.C requires Python method execution | 1 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.D requires Python method execution | 1 |
| Python test class sympy.printing.tests.test_mathml.test_print_AssocOp.<locals>.TestAssocOp requires Python method execution | 1 |
| Python test class sympy.simplify.tests.test_simplify.test_polymorphism.<locals>.A requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_decorator.test_memoize_property.<locals>.TestMemoize requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test1 requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test2 requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test3 requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test4 requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test5 requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test6 requires Python method execution | 1 |
| Python test class sympy.utilities.tests.test_lambdify.test_lambdify_Derivative_custom_printer.<locals>.MyPrinter requires Python method execution | 1 |
| reference-exception | 1 |
| test-exception:RecursionError | 1 |
