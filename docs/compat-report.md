# SymPy agreement of generated corpus tests (`bun run corpus:report`)

Generated from the `*.corpus.test.ts` files; do not edit.
Rate = cases that give SymPy's result / all cases; Exact rate = cases printed as SymPy prints them / all cases.
Exact: the same `str()` output. Equivalent: a mathematically equal result in another form (listed in [compat-equivalent-cases.md](compat-equivalent-cases.md)).
Fails: translated, the result differs. Todo: not translated yet.

## Doctests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| abc | 0.00% | 0.00% | 0 | 0 | 0 | 3 | 0 |
| algebras | 98.44% | 98.44% | 63 | 0 | 0 | 1 | 0 |
| assumptions | 92.27% | 92.27% | 203 | 0 | 0 | 17 | 0 |
| calculus | 100.00% | 100.00% | 123 | 0 | 0 | 0 | 0 |
| categories | 80.00% | 80.00% | 44 | 0 | 0 | 11 | 0 |
| codegen | 88.89% | 88.89% | 16 | 0 | 0 | 2 | 0 |
| combinatorics | 93.07% | 92.90% | 563 | 1 | 3 | 39 | 0 |
| concrete | 100.00% | 98.25% | 168 | 3 | 0 | 0 | 0 |
| core | 90.05% | 90.05% | 914 | 0 | 0 | 101 | 0 |
| crypto | 97.50% | 97.50% | 78 | 0 | 0 | 2 | 0 |
| diffgeom | 76.53% | 75.51% | 74 | 1 | 0 | 23 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 98.71% | 98.22% | 993 | 5 | 0 | 13 | 0 |
| geometry | 97.93% | 97.74% | 519 | 1 | 0 | 11 | 0 |
| holonomic | 97.37% | 97.37% | 37 | 0 | 0 | 1 | 0 |
| integrals | 95.48% | 94.97% | 189 | 1 | 0 | 9 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 92.38% | 92.38% | 194 | 0 | 0 | 16 | 0 |
| matrices | 94.97% | 94.97% | 1039 | 0 | 0 | 55 | 0 |
| ntheory | 98.71% | 98.71% | 229 | 0 | 0 | 3 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 94.08% | 94.02% | 1556 | 1 | 0 | 98 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 89.38% | 89.38% | 101 | 0 | 0 | 12 | 0 |
| sets | 94.86% | 94.86% | 166 | 0 | 0 | 9 | 0 |
| simplify | 95.11% | 95.11% | 292 | 0 | 0 | 15 | 0 |
| solvers | 90.71% | 90.27% | 408 | 2 | 0 | 42 | 0 |
| stats | 97.77% | 95.77% | 430 | 9 | 0 | 10 | 0 |
| strategies | 37.50% | 37.50% | 3 | 0 | 0 | 5 | 0 |
| tensor | 94.31% | 94.31% | 265 | 0 | 0 | 16 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 80.39% | 79.41% | 81 | 1 | 0 | 20 | 0 |
| vector | 84.34% | 84.34% | 140 | 0 | 0 | 26 | 0 |
| **all** | **93.97%** | **93.68%** | 9074 | 28 | 3 | 581 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.50% | 98.50% | 131 | 0 | 0 | 2 | 0 |
| assumptions | 99.42% | 99.33% | 2230 | 2 | 6 | 7 | 0 |
| calculus | 96.95% | 96.76% | 508 | 1 | 0 | 16 | 0 |
| categories | 73.87% | 73.87% | 246 | 0 | 0 | 87 | 0 |
| codegen | 97.18% | 91.55% | 65 | 4 | 0 | 2 | 0 |
| combinatorics | 93.31% | 93.31% | 2049 | 0 | 1 | 146 | 0 |
| concrete | 98.08% | 92.00% | 862 | 57 | 5 | 13 | 0 |
| core | 93.90% | 92.32% | 8693 | 149 | 11 | 563 | 0 |
| crypto | 99.84% | 99.84% | 5059 | 0 | 0 | 8 | 0 |
| diffgeom | 84.29% | 84.29% | 177 | 0 | 0 | 33 | 0 |
| discrete | 100.00% | 99.48% | 191 | 1 | 0 | 0 | 0 |
| functions | 98.16% | 82.00% | 8732 | 1721 | 3 | 193 | 0 |
| geometry | 95.01% | 94.46% | 1041 | 6 | 3 | 52 | 0 |
| holonomic | 95.26% | 95.26% | 181 | 0 | 0 | 9 | 0 |
| integrals | 96.07% | 90.94% | 1295 | 73 | 0 | 56 | 0 |
| liealgebras | 94.62% | 93.55% | 87 | 1 | 0 | 5 | 0 |
| logic | 98.76% | 98.74% | 7512 | 2 | 0 | 94 | 0 |
| matrices | 94.88% | 94.40% | 4808 | 24 | 6 | 255 | 0 |
| ntheory | 99.96% | 99.96% | 45149 | 0 | 0 | 19 | 0 |
| parsing | 98.27% | 91.01% | 790 | 63 | 0 | 15 | 0 |
| plotting | 71.43% | 71.43% | 35 | 0 | 0 | 14 | 0 |
| polys | 93.91% | 93.23% | 11306 | 83 | 21 | 717 | 0 |
| printing | 89.31% | 89.28% | 2931 | 1 | 209 | 142 | 0 |
| series | 98.15% | 96.71% | 1619 | 24 | 0 | 31 | 0 |
| sets | 97.31% | 97.15% | 1805 | 3 | 10 | 40 | 0 |
| simplify | 95.87% | 93.44% | 1425 | 37 | 0 | 63 | 0 |
| solvers | 94.94% | 93.25% | 4298 | 78 | 8 | 225 | 0 |
| stats | 98.32% | 96.99% | 1964 | 27 | 1 | 33 | 0 |
| strategies | 100.00% | 100.00% | 7 | 0 | 0 | 0 | 0 |
| tensor | 94.78% | 94.78% | 1851 | 0 | 5 | 97 | 0 |
| unify | 93.75% | 93.75% | 15 | 0 | 0 | 1 | 0 |
| utilities | 88.67% | 87.77% | 488 | 5 | 0 | 63 | 0 |
| vector | 90.69% | 90.69% | 643 | 0 | 3 | 63 | 0 |
| **all** | **97.29%** | **95.39%** | 118193 | 2362 | 292 | 3064 | 0 |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65220 assertions on 63763 lines), counted once however often a loop runs it. Omitted: every record of the site is an omission (a site with several reasons counts under each). Unrecorded: no record at all (the replay never reached it).

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 47828 |
| omitted | 15935 |
| unrecorded | 0 |

| Omission reason | Sites |
| --- | ---: |
| not-exported-api | 3546 |
| unserializable-input | 2346 |
| unsupported-assertion | 2107 |
| marked-slow | 1962 |
| private-api | 1325 |
| python-runtime-api | 1230 |
| optional-dependency | 923 |
| non-call-expression | 721 |
| marked-xfail | 547 |
| stateful-iterator-input | 482 |
| test-timeout | 153 |
| not-executed | 136 |
| test-utility | 114 |
| non-boolean-assertion | 44 |
| serialization-error | 41 |
| unstable-result-representation | 36 |
| test-exception:AttributeError | 26 |
| upstream-skip | 24 |
| Python test class sympy.core.tests.test_expr.NonArithmetic requires Python method execution | 22 |
| marked-skip | 19 |
| unsupported-raises | 16 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Bar requires Python method execution | 14 |
| Python test class sympy.core.tests.test_operations.join requires Python method execution | 13 |
| Python test class sympy.core.tests.test_numbers.test_comparisons_with_unknown_type.<locals>.Foo requires Python method execution | 11 |
| marked-tooslow | 9 |
| Python test class sympy.core.tests.test_cache.test_cached_property.<locals>.A requires Python method execution | 6 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SubclassSymbolInMulOnce requires Python method execution | 6 |
| Python test class sympy.core.tests.test_constructor_postprocessor.SymbolInMulOnce requires Python method execution | 6 |
| deprecated-api | 5 |
| Python test class sympy.core.tests.test_relational.test_is_ge_le.<locals>.PowTest requires Python method execution | 4 |
| Python test class sympy.printing.tests.test_str.test_Mul.<locals>.CustomClass1 requires Python method execution | 4 |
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
| Python test class sympy.polys.agca.tests.test_homomorphisms.test_creation.<locals>.dummy requires Python method execution | 2 |
| Python test class sympy.printing.tests.test_latex.test_emptyPrinter.<locals>.MyObject requires Python method execution | 2 |
| Python test class sympy.printing.tests.test_str.test_Mul.<locals>.CustomClass2 requires Python method execution | 2 |
| reference-assertion-failed | 2 |
| test-exception:TypeError | 2 |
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
| reference-exception | 1 |
| test-exception:RecursionError | 1 |
