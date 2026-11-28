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
| **all** | **94.53%** | **94.23%** | 9127 | 29 | 0 | 530 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.51% | 98.51% | 132 | 0 | 0 | 2 | 0 |
| assumptions | 99.47% | 99.38% | 2237 | 2 | 6 | 6 | 0 |
| calculus | 96.78% | 96.60% | 540 | 1 | 4 | 14 | 0 |
| categories | 92.39% | 92.39% | 340 | 0 | 0 | 28 | 0 |
| codegen | 97.18% | 91.55% | 65 | 4 | 0 | 2 | 0 |
| combinatorics | 92.71% | 92.71% | 2074 | 0 | 1 | 162 | 0 |
| concrete | 96.20% | 90.35% | 880 | 57 | 19 | 18 | 0 |
| core | 90.87% | 89.52% | 9998 | 150 | 258 | 762 | 0 |
| crypto | 99.84% | 99.84% | 5062 | 0 | 0 | 8 | 0 |
| diffgeom | 91.43% | 88.57% | 186 | 6 | 0 | 18 | 0 |
| discrete | 100.00% | 99.48% | 191 | 1 | 0 | 0 | 0 |
| functions | 80.63% | 67.76% | 9085 | 1726 | 45 | 2552 | 0 |
| geometry | 95.54% | 95.02% | 1087 | 6 | 4 | 47 | 0 |
| holonomic | 94.74% | 94.74% | 180 | 0 | 0 | 10 | 0 |
| integrals | 85.89% | 81.47% | 1345 | 73 | 5 | 228 | 0 |
| liealgebras | 94.62% | 93.55% | 87 | 1 | 0 | 5 | 0 |
| logic | 98.82% | 98.80% | 7725 | 2 | 3 | 89 | 0 |
| matrices | 94.29% | 93.83% | 4848 | 24 | 10 | 285 | 0 |
| ntheory | 99.98% | 99.98% | 65295 | 0 | 0 | 12 | 0 |
| parsing | 98.27% | 91.01% | 790 | 63 | 0 | 15 | 0 |
| plotting | 26.71% | 26.71% | 113 | 0 | 1 | 309 | 0 |
| polys | 93.53% | 92.82% | 12029 | 92 | 32 | 807 | 0 |
| printing | 96.03% | 96.00% | 3604 | 1 | 19 | 130 | 0 |
| series | 98.58% | 97.34% | 1719 | 22 | 0 | 25 | 0 |
| sets | 97.63% | 97.49% | 2060 | 3 | 0 | 50 | 0 |
| simplify | 95.69% | 93.25% | 1451 | 38 | 2 | 65 | 0 |
| solvers | 94.17% | 92.51% | 4363 | 78 | 21 | 254 | 0 |
| stats | 97.86% | 96.55% | 1985 | 27 | 1 | 43 | 0 |
| strategies | 87.50% | 87.50% | 7 | 0 | 0 | 1 | 0 |
| tensor | 94.57% | 94.57% | 2002 | 0 | 5 | 110 | 0 |
| unify | 88.89% | 88.89% | 16 | 0 | 0 | 2 | 0 |
| utilities | 86.39% | 85.37% | 502 | 6 | 2 | 78 | 0 |
| vector | 90.82% | 90.82% | 653 | 0 | 3 | 63 | 0 |
| **all** | **95.62%** | **94.05%** | 142651 | 2383 | 441 | 6200 | 0 |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65220 assertions on 63763 lines), counted once however often a loop runs it. Omitted: the line has no case, only omitted records (a site with several reasons counts under each). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it). Plan: `extract` for a reason the extractor is to cover, `to decide` for one whose verification by symjs is still to be decided.

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 52142 |
| omitted | 11621 |
| partly omitted | 1369 |
| unrecorded | 0 |

| Omission reason | Plan | Omitted sites | Partly omitted sites |
| --- | --- | ---: | ---: |
| not-exported-api | extract | 2512 | 28 |
| marked-slow | to decide | 1962 | 0 |
| private-api | to decide | 1329 | 10 |
| python-runtime-api | to decide | 1166 | 26 |
| unserializable-input | extract | 948 | 4 |
| optional-dependency | to decide | 923 | 0 |
| non-call-expression | extract | 679 | 34 |
| marked-xfail | to decide | 547 | 0 |
| stateful-iterator-input | extract | 309 | 20 |
| unsupported-assertion | extract | 166 | 22 |
| test-timeout | extract | 160 | 0 |
| not-executed | extract | 137 | 0 |
| test-utility | to decide | 114 | 1 |
| Python test class sympy.matrices.tests.test_matrices.ReductionsOnlyMatrix requires Python method execution | to decide | 81 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.PropertiesOnlyMatrix requires Python method execution | to decide | 61 | 0 |
| non-boolean-assertion | extract | 45 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.OperationsOnlyMatrix requires Python method execution | to decide | 44 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.ArithmeticOnlyMatrix requires Python method execution | to decide | 36 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.ShapingOnlyMatrix requires Python method execution | to decide | 36 | 0 |
| unstable-result-representation | extract | 36 | 0 |
| serialization-error | extract | 34 | 1 |
| test-exception:AttributeError | extract | 26 | 0 |
| upstream-skip | to decide | 24 | 0 |
| Python test class sympy.core.tests.test_expr.NonArithmetic requires Python method execution | to decide | 22 | 0 |
| marked-skip | to decide | 19 | 0 |
| unsupported-raises | extract | 16 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.SpecialOnlyMatrix requires Python method execution | to decide | 15 | 0 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Bar requires Python method execution | to decide | 14 | 0 |
| Python test class sympy.core.tests.test_operations.join requires Python method execution | to decide | 13 | 0 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Foo requires Python method execution | to decide | 11 | 0 |
| Python test class sympy.matrices.tests.test_matrices.SubspaceOnlyMatrix requires Python method execution | to decide | 11 | 0 |
| marked-tooslow | to decide | 9 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolInMulOnce requires Python method execution | to decide | 7 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolInMulOnce requires Python method execution | to decide | 7 | 0 |
| Python test class sympy.core.tests.test_cache.test_cached_property.<locals>.A requires Python method execution | to decide | 6 | 0 |
| deprecated-api | to decide | 5 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.CalculusOnlyMatrix requires Python method execution | to decide | 5 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_ge_le.<locals>.PowTest requires Python method execution | to decide | 4 | 0 |
| Python test class sympy.printing.tests.test_str.test_Mul.<locals>.CustomClass1 requires Python method execution | to decide | 4 | 0 |
| Python test class sympy.utilities.tests.test_decorator.deprecated.<locals>.deprecated_decorator.<locals>.wrapper requires Python method execution | to decide | 4 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Bar requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_basic.test_equality.<locals>.Foo requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_diff.test_diff_no_eval_derivative.<locals>.My requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE2.<locals>.MyInt requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_operations.test_AssocOp_flatten.<locals>.MyAssoc requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_EvalEq.<locals>.PowTest requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_relational.test_is_eq.<locals>.PowTest requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.polys.tests.test_polytools.test_noncommutative.<locals>.foo requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.printing.tests.test_latex.test_print_basic.<locals>.UnimplementedExpr requires Python method execution | to decide | 3 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolRemovesOtherSymbols requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolRemovesOtherSymbols requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_expr.test_non_string_equality.<locals>.BadRepr requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE1.<locals>.MyInt requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.V requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_issue_14719_10150.<locals>.X requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_function.test_unhandled.<locals>.MyExpr requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_singleton.test_singleton_redefinition.<locals>.TestSingleton requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify2.<locals>.A requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.integrals.tests.test_integrals.test_diff_wrt.<locals>.Test requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_commonmatrix.test_non_matmul.<locals>.foo requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index1 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrices.test_issue_3981.<locals>.Index2 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index1 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_issue_3981.<locals>.Index2 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.matrices.tests.test_matrixbase.test_non_matmul.<locals>.foo requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.polys.agca.tests.test_homomorphisms.test_creation.<locals>.dummy requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.printing.tests.test_latex.test_emptyPrinter.<locals>.MyObject requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.printing.tests.test_str.test_Mul.<locals>.CustomClass2 requires Python method execution | to decide | 2 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_flatten.<locals>.MyOp requires Python method execution | to decide | 2 | 0 |
| reference-assertion-failed | extract | 2 | 0 |
| test-exception:TypeError | extract | 2 | 0 |
| Python test class sympy.combinatorics.tests.test_permutations.test_Permutation_subclassing.<locals>.CustomPermutation requires Python method execution | to decide | 1 | 7 |
| reference-exception | extract | 1 | 1 |
| Python test class sympy.assumptions.tests.test_query.test_type_extensibility.<locals>.MyType requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.assumptions.tests.test_refine.test_eval_refine.<locals>.MockExpr requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.assumptions.tests.test_refine.test_func_args.<locals>.MyClass requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_arit.test_issue_3531b.<locals>.Foo requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug1.<locals>.T requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_equal.test_cmp_bug2.<locals>.T requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_expr.SpecialOp requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_extractions.<locals>.sign_invariant requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_is_number.<locals>.A requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_expr.test_SAGE3.<locals>.MySymbol requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_diff_wrt_intlike.<locals>.Two requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_eval_sympified.<locals>.F requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_eval_sympified.<locals>.F2 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_extensibility_eval.<locals>.MyFunc requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_function.test_fdiff_argument_index_error.<locals>.myfunc requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_add_dispatcher.<locals>.NewBase requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_operations.test_mul_dispatcher.<locals>.NewBase requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_singleton.test_Singleton.<locals>.MySingleton_sub requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5b requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_int_float.<locals>.I5c requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_issue_16859.<locals>.no requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify_converter.<locals>.a requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify_converter.<locals>.b requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify_converter.<locals>.c requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify_mro.<locals>.a requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify_mro.<locals>.b requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify_mro.<locals>.c requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify_raises.<locals>.A requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.core.tests.test_sympify.test_sympify4.<locals>.A requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.polys.tests.test_partfrac.test_noncommutative.<locals>.foo requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.C requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.printing.pretty.tests.test_pretty.test_pretty_class.<locals>.D requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.printing.tests.test_mathml.test_print_AssocOp.<locals>.TestAssocOp requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.simplify.tests.test_simplify.test_polymorphism.<locals>.A requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_decorator.test_memoize_property.<locals>.TestMemoize requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test1 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test2 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test3 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test4 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test5 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_iterables.test_iterable.<locals>.Test6 requires Python method execution | to decide | 1 | 0 |
| Python test class sympy.utilities.tests.test_lambdify.test_lambdify_Derivative_custom_printer.<locals>.MyPrinter requires Python method execution | to decide | 1 | 0 |
| test-exception:RecursionError | extract | 1 | 0 |
| duplicate | extract | 0 | 1227 |
