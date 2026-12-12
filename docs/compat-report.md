# Pass rates of generated SymPy corpus tests (`bun run corpus:report`)

Generated from the `*.corpus.test.ts` files; do not edit.
Pass rate = (Exact + Equivalent) / all cases. Exact rate = Exact / all cases.
Exact includes matches to the extracted output and verified corrections to the reference. Equivalent is the same mathematical value in another form. See [compat-equivalent-cases.md](compat-equivalent-cases.md).
Fails: translated, the result differs. Todo: not translated yet.

## Doctests

| Category | Pass rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| abc | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| algebras | 100.00% | 100.00% | 66 | 0 | 0 | 0 | 0 |
| assumptions | 100.00% | 100.00% | 236 | 0 | 0 | 0 | 0 |
| calculus | 100.00% | 100.00% | 131 | 0 | 0 | 0 | 0 |
| categories | 100.00% | 100.00% | 66 | 0 | 0 | 0 | 0 |
| codegen | 100.00% | 100.00% | 18 | 0 | 0 | 0 | 0 |
| combinatorics | 100.00% | 99.88% | 821 | 1 | 0 | 0 | 0 |
| concrete | 100.00% | 98.40% | 184 | 3 | 0 | 0 | 0 |
| core | 100.00% | 99.92% | 1205 | 1 | 0 | 0 | 0 |
| crypto | 100.00% | 100.00% | 113 | 0 | 0 | 0 | 0 |
| diffgeom | 100.00% | 98.06% | 101 | 2 | 0 | 0 | 0 |
| discrete | 100.00% | 100.00% | 80 | 0 | 0 | 0 | 0 |
| functions | 100.00% | 99.63% | 1334 | 5 | 0 | 0 | 0 |
| geometry | 100.00% | 99.82% | 570 | 1 | 0 | 0 | 0 |
| holonomic | 100.00% | 100.00% | 38 | 0 | 0 | 0 | 0 |
| integrals | 100.00% | 99.51% | 202 | 1 | 0 | 0 | 0 |
| liealgebras | 100.00% | 97.73% | 43 | 1 | 0 | 0 | 0 |
| logic | 100.00% | 100.00% | 232 | 0 | 0 | 0 | 0 |
| matrices | 100.00% | 100.00% | 1217 | 0 | 0 | 0 | 0 |
| ntheory | 100.00% | 100.00% | 331 | 0 | 0 | 0 | 0 |
| parsing | 100.00% | 90.63% | 29 | 3 | 0 | 0 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 100.00% | 99.60% | 1970 | 8 | 0 | 0 | 0 |
| printing | 100.00% | 100.00% | 76 | 0 | 0 | 0 | 0 |
| series | 100.00% | 100.00% | 127 | 0 | 0 | 0 | 0 |
| sets | 100.00% | 100.00% | 197 | 0 | 0 | 0 | 0 |
| simplify | 100.00% | 100.00% | 341 | 0 | 0 | 0 | 0 |
| solvers | 100.00% | 98.90% | 538 | 6 | 0 | 0 | 0 |
| stats | 100.00% | 98.04% | 450 | 9 | 0 | 0 | 0 |
| strategies | 100.00% | 100.00% | 9 | 0 | 0 | 0 | 0 |
| tensor | 100.00% | 100.00% | 324 | 0 | 0 | 0 | 0 |
| unify | 100.00% | 100.00% | 23 | 0 | 0 | 0 | 0 |
| utilities | 100.00% | 98.02% | 198 | 4 | 0 | 0 | 0 |
| vector | 100.00% | 99.43% | 175 | 1 | 0 | 0 | 0 |
| **all** | **100.00%** | **99.60%** | 11451 | 46 | 0 | 0 | 0 |

## Unit tests

| Category | Pass rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 100.00% | 100.00% | 152 | 0 | 0 | 0 | 0 |
| assumptions | 100.00% | 99.91% | 2252 | 2 | 0 | 0 | 0 |
| calculus | 100.00% | 99.82% | 557 | 1 | 0 | 0 | 0 |
| categories | 100.00% | 100.00% | 369 | 0 | 0 | 0 | 0 |
| codegen | 100.00% | 94.37% | 67 | 4 | 0 | 0 | 0 |
| combinatorics | 100.00% | 100.00% | 2888 | 0 | 0 | 0 | 0 |
| concrete | 100.00% | 94.54% | 1039 | 60 | 0 | 0 | 0 |
| core | 100.00% | 98.55% | 13160 | 194 | 0 | 0 | 0 |
| crypto | 100.00% | 100.00% | 2682 | 0 | 0 | 0 | 0 |
| diffgeom | 100.00% | 97.31% | 217 | 6 | 0 | 0 | 0 |
| discrete | 100.00% | 99.62% | 261 | 1 | 0 | 0 | 0 |
| functions | 100.00% | 95.91% | 13952 | 595 | 0 | 0 | 0 |
| geometry | 100.00% | 99.53% | 1474 | 7 | 0 | 0 | 0 |
| holonomic | 100.00% | 100.00% | 190 | 0 | 0 | 0 | 0 |
| integrals | 100.00% | 96.36% | 2278 | 86 | 0 | 0 | 0 |
| liealgebras | 100.00% | 98.95% | 94 | 1 | 0 | 0 | 0 |
| logic | 100.00% | 100.00% | 3939 | 0 | 0 | 0 | 0 |
| matrices | 100.00% | 99.54% | 5801 | 27 | 0 | 0 | 0 |
| ntheory | 100.00% | 100.00% | 20325 | 0 | 0 | 0 | 0 |
| parsing | 100.00% | 99.29% | 1126 | 8 | 0 | 0 | 0 |
| plotting | 100.00% | 99.22% | 1015 | 8 | 0 | 0 | 0 |
| polys | 100.00% | 99.27% | 15040 | 110 | 0 | 0 | 0 |
| printing | 100.00% | 99.98% | 4097 | 1 | 0 | 0 | 0 |
| series | 100.00% | 98.49% | 1957 | 30 | 0 | 0 | 0 |
| sets | 100.00% | 99.82% | 2275 | 4 | 0 | 0 | 0 |
| simplify | 100.00% | 99.04% | 3719 | 36 | 0 | 0 | 0 |
| solvers | 100.00% | 97.02% | 5630 | 173 | 0 | 0 | 0 |
| stats | 100.00% | 98.71% | 2211 | 29 | 0 | 0 | 0 |
| strategies | 100.00% | 100.00% | 10 | 0 | 0 | 0 | 0 |
| tensor | 100.00% | 99.92% | 2535 | 2 | 0 | 0 | 0 |
| unify | 100.00% | 100.00% | 52 | 0 | 0 | 0 | 0 |
| utilities | 99.54% | 96.02% | 1037 | 38 | 5 | 0 | 0 |
| vector | 100.00% | 99.48% | 767 | 4 | 0 | 0 | 0 |
| **all** | **100.00%** | **98.75%** | 113168 | 1427 | 5 | 0 | 0 |

## Doctest extraction by example

An example is one `>>>` statement of a SymPy docstring (27077 in the extracted modules). Extracted: the example is a case. The other examples with an output are omitted, each with a reason. To extract: no decision covers the omission yet. Waiting for a symjs API: SymPy's public API has the operation or printed form the example uses and symjs does not yet. Out of scope: the example is about Python's runtime, SymPy's internals or an optional library, which no public symjs call can establish, or SymPy gives no usable expected value for it (the groups below). Without output: setup statements, which only run.

| Examples | Count |
| --- | ---: |
| in the docstrings | 27077 |
| extracted | 11497 |
| to extract | 0 |
| waiting for a symjs API | 0 |
| out of scope | 1082 |
| without output | 14498 |

| Omission reason | To extract | Waiting for a symjs API | Out of scope |
| --- | ---: | ---: | ---: |
| private-api | 0 | 0 | 432 |
| not-exported-api | 0 | 0 | 265 |
| non-call-expression | 0 | 0 | 208 |
| upstream-skip | 0 | 0 | 93 |
| statement-or-setup | 0 | 0 | 40 |
| reference-exception | 0 | 0 | 16 |
| rendering-backend-construction | 0 | 0 | 16 |
| python-runtime-api | 0 | 0 | 5 |
| unsupported-result-type | 0 | 0 | 4 |
| design-difference | 0 | 0 | 2 |
| illustrative-output | 0 | 0 | 1 |

| Out-of-scope group | Examples | Why |
| --- | ---: | --- |
| SymPy internals the port does not have | 489 | The example documents a private helper of SymPy (a name with a leading underscore, or a method of a private class); the port has no counterpart with the same contract, so no public symjs call can establish it |
| Python builtins and protocols | 425 | The example calls Python's math module or Python introspection, its outcome is decided by a Python class the docstring defines or by a Python builtin container, or its result is a Python object with no public name to compare (a NumPy function, a class SymPy does not export) |
| No SymPy reference | 106 | SymPy 1.14 gives no usable expected value: the example is marked # doctest: +SKIP and never runs, its written output elides a random value, it does not finish, its docstring fails as written and is not collected by SymPy's doctest run, or it raises or returns against what its docstring documents (the detail says which) |
| Python callables | 26 | The example passes or returns a Python function (a key function, a strategy rule composed from Python callables, the callback of an implemented function, the lambdas that select the exponents of a product order); its outcome is that function's Python behaviour |
| Outside the base package | 17 | Plot rendering backends and external TeX rendering are done by connector packages, and code printers for other programming languages (ccode) belong to code generation; all are outside the base package |
| Optional Python libraries | 10 | The example runs only with python-flint ground types or with TensorFlow; the reference uses Python ground types, and symjs has neither library |
| Nothing to verify | 4 | The example displays a constant of the singleton registry (S.Pi, S.EmptySet); there is no operation whose result could be checked |
| Foreign library values | 3 | The example's input or result is a value of NumPy, mpmath or Python itself, not a SymPy object |
| symjs design differences | 2 | The example shows behaviour that symjs replaces by design: an instance of an abstract base class (Expr(), Atom()), which symjs does not construct, or a predicate made by Predicate(name), which takes registered methods in symjs where SymPy raises |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65828 assertions on 63763 lines), counted once however often a loop runs it. To extract: the line has no case yet, only omitted records (a site with several reasons counts under each). Waiting for a symjs API: SymPy's public API has the operation or input form the assertion uses and symjs does not yet. Out of scope: the line has no case, and its assertion is about SymPy's internals, Python's runtime or an optional library, which no public symjs call can establish (the groups below). Partly omitted: the line has cases, and other inputs of it are omitted. Unrecorded: no record at all (the replay never reached it).

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 59759 |
| to extract | 0 |
| waiting for a symjs API | 0 |
| out of scope | 4004 |
| partly omitted | 1927 |
| unrecorded | 0 |

| Omission reason | To extract | Waiting for a symjs API | Out of scope | Partly omitted |
| --- | ---: | ---: | ---: | ---: |
| private-api | 0 | 0 | 781 | 1069 |
| not-exported-api | 0 | 0 | 722 | 69 |
| unserializable-input | 0 | 0 | 670 | 3 |
| python-runtime-api | 0 | 0 | 407 | 45 |
| optional-dependency | 0 | 0 | 386 | 0 |
| non-call-expression | 0 | 0 | 313 | 29 |
| not-executed | 0 | 0 | 88 | 257 |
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
| unsupported-assertion | 0 | 0 | 16 | 3 |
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
| case-size-limit | 0 | 0 | 2 | 0 |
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
| test-timeout | 0 | 0 | 1 | 0 |
| duplicate | 0 | 0 | 0 | 433 |
| case-limit | 0 | 0 | 0 | 19 |
| Python test class sympy.combinatorics.tests.test_permutations.test_Permutation_subclassing.<locals>.CustomPermutation requires Python method execution | 0 | 0 | 0 | 7 |
| completed | 0 | 0 | 0 | 2 |

| Out-of-scope group | Sites | Why |
| --- | ---: | --- |
| Python builtins and protocols | 1243 | The input is Python code or a Python runtime object that only the Python interpreter can execute |
| SymPy internals that symjs does not port | 476 | The assertion is about a SymPy-internal object or helper that the port does not have; a public result does not establish it |
| Outside the base package | 404 | sympy.physics and sympy.codegen are outside the base package |
| No SymPy reference | 354 | SymPy 1.14 gives no usable expected value: the call raises or does not finish, the written XFAIL value is mathematically wrong, or the line does not run upstream (the detail says which) |
| Canonicalization machinery | 114 | A correct expression does not establish the ordering or internal witness requested here |
| Equation recognition and solver bookkeeping | 100 | Different valid solution algorithms can disagree on every intermediate classification |
| ODE algorithm selection and coefficient data | 92 | Neither a hint nor a solution verifies the intermediate dictionary or trial set |
| Array converter intermediates | 91 | A final matrix can agree with different intermediate index maps |
| Python callables composed into rules | 87 | The rule is built from Python functions of the test and called as a Python function |
| NumPy coercion, arithmetic dispatch and dtype | 79 | The foreign scalar/array type is the stimulus |
| numpy lambdify backend | 54 | Correct JS arithmetic would not verify compilation or execution against this library |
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
| MatchPy connector classes | 3 | The assertions reconstruct MatchPy's WildDot, WildPlus and WildStar connector classes. They require the optional Python MatchPy library and do not exercise the native symbolic matching API. |
| Meijer integration lookup table | 3 | A final antiderivative cannot establish coverage of the rule table |
| Orthogonality validation | 3 | Successful frame construction alone cannot verify the isolated validator |
| RawMatrix ring attribute | 3 | These three sites exercise deprecated ring inference |
| Cases larger than a corpus shard | 2 | The serialized operands exceed the 25 MB shard of the corpus files (the RootOf entries of a rank-deficient 6x6 pseudoinverse) |
| Improper integrals at an interior pole | 2 | Both expectations conflate distinct results |
| NumPy scalar precision in Poisson | 2 | Replacing the foreign scalar loses the constructor regression |
| Test-local numerical comparison | 2 | The test defines its own allclose, which replaces the RootOf entries of the pseudoinverse by approximations before comparing; like sympy.testing.matrices.allclose it is a test utility, not a SymPy operation, and AAp.H == AAp of the same test is a case larger than a corpus shard |
| Worker-thread isolation | 2 | A truthy result in a single thread would skip the isolation check |
| Arbitrary Python tuple return | 1 | A symbolic Tuple changes the native return-type assertion |
| Bare Set construction | 1 | Upstream questions whether this instantiation is meaningful |
| Deprecated pretty-printing compatibility | 1 | The test explicitly checks the deprecated Python unicode keyword and attribute under a SymPy deprecation-warning context. The supported pretty-printing API uses the picture text. |
| Function implementation details | 1 | The intermediate property requires its own interface |
| Internal Meijer rewrite oracle | 1 | Testing the input against itself or a final antiderivative would lose the rule under test |
| minidom object properties | 1 | A DOM implementation supplies these values independently of the symbolic printer |
| numba lambdify backend | 1 | Correct JS arithmetic would not verify compilation or execution against this library |
| Poly as a Matrix element | 1 | Replacing Poly by an expression removes the regression under test |
| Refine hook mock | 1 | A truthy expression alone does not verify that the mock method ran |
| Unimplemented Shor gate | 1 | Upstream marks the gate unimplemented |
