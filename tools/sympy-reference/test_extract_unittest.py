# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Execution and accounting contracts of the independent unit-test extractor."""

import base64
import linecache
import sys
import os
import json
import textwrap
import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

from corpus_shards import write_array
import extract_unittest as unit
import sympy


class UnitTestExtractorTests(unittest.TestCase):
    def extract(self, source, timeout=2):
        source = "from sympy import *\nfrom sympy.testing.pytest import raises, XFAIL, slow, SKIP\n" + textwrap.dedent(source)
        events, tests, sites = unit.execute_source(source, "sympy.core.tests.test_fixture", "core", "test_fixture.py", timeout)
        result = unit.corpus_from_events(events, tests, sites)
        audit = result["extraction"]
        self.assertEqual(audit["examined"], len(result["cases"]) + sum(audit["reasons"].values()))
        self.assertEqual(audit["categories"]["core"]["examined"], audit["examined"])
        return result

    def test_reviewed_series_call_preserves_order_logarithm_and_direction(self):
        src = "from sympy import *\ndef test_series():\n x,z=symbols('x z')\n assert log(x)._eval_nseries(x, 3, z, cdir=-1) == z\n"
        module = "sympy.core.tests.test_fixture"
        with patch.object(unit, "reviewed_sites", return_value={module: {4: ("Series", "private-api", True)}}):
            events, tests, _ = unit.execute_source(src, module, "core", "test_fixture.py")
        self.assertEqual(tests[0]["status"], "completed")
        case, = events
        self.assertEqual(case["fn"], ".nseries")
        self.assertEqual([v.get("p", v.get("name")) for v in case["args"]], ["x", "0", "3"])
        self.assertEqual((case["kwargs"]["cdir"]["p"], case["kwargs"]["logx"]["name"]), ("-1", "z"))

    def test_reviewed_omission_preserves_group_and_foreign_class(self):
        src = "from sympy import Symbol\nclass Foreign(Symbol): pass\ndef test_foreign():\n assert Foreign('a').is_real is None\n"
        module = "sympy.core.tests.test_fixture"
        with patch.object(unit, "reviewed_sites", return_value={module: {4: ("Foreign dispatch", "test-class", False)}}):
            events, _, _ = unit.execute_source(src, module, "core", "test_fixture.py")
        self.assertEqual(events[0]["detail"], "Foreign dispatch")
        self.assertIn("reason", events[0])

    def test_plot_projection_captures_constructor_and_selected_series(self):
        import ast
        from unittest_witnesses import plot_observation
        for expr, expected in [("p[1].get_label(False) == 'red'", "label"),
                               ("p[1].ranges[0][1:] == (-10, 10)", "ranges[0][1:]"),
                               ("all(callable(t) for t in p[1].expr)", "all-callable")]:
            result = plot_observation(ast.parse(expr, mode="eval").body)
            self.assertEqual(result[:3], ("p", 1, expected))
        self.assertIsNone(plot_observation(ast.parse("p[0].ranges[0] == (x,0,1) or (y,0,1)", mode="eval").body))

    def test_raises_observes_the_first_throwing_operand(self):
        corpus = self.extract("""
            from sympy.polys.matrices import DomainMatrix
            from sympy.polys.matrices.exceptions import DMBadInputError
            def test_errors():
                x = Symbol('x')
                visits = []
                def value():
                    visits.append(1)
                    return x
                raises(AttributeError, lambda: x.missing(value()))
                raises(TypeError, lambda: sin(value(), x).args)
                raises(DMBadInputError, DomainMatrix.from_list_flat, [1], (2, 2), ZZ)
                raises(TypeError, lambda: FiniteSet(*Complement(Interval(1, 3), FiniteSet(2), evaluate=False)))
                raises(TypeError, lambda: list(eval("Integer(2)")))
                assert visits == [1]
        """)
        cases = corpus["cases"]
        self.assertEqual(corpus["extraction"]["testStatuses"], {"completed": 1})
        self.assertEqual([(c["fn"], c["raises"]) for c in cases], [
            (".missing", "AttributeError"), ("sin", "TypeError"),
            (".from_list_flat", "DMBadInputError"), ("Complement", "TypeError")])
        self.assertTrue(cases[0]["memberLookup"])
        self.assertEqual(cases[3]["post"], "tuple")
        self.assertEqual(cases[3]["kwargs"]["evaluate"]["v"], False)

    def test_positive_length_checks_the_original_collection(self):
        corpus = self.extract("""
            def test_length():
                assert len(FiniteSet(1, 2)) > 0
        """)
        case, = corpus["cases"]
        self.assertEqual((case["fn"], case["post"], case["expected"]), ("FiniteSet", "positive-length", "True"))

    def test_frame_sensitive_calls_and_reference_printing(self):
        corpus = self.extract("""
            def test_eval():
                from sympy import Add as local_add
                a = eval("local_add(2, 3)")
                assert eval("a") == 5
                assert 5 == eval("a")
                with evaluate(False):
                    expr = Add(1, I)
                    assert Add(1, I) == expr
                    assert Add(1, 0).args == (1, 0)
                assert Integer(7) == 7
        """)
        self.assertEqual(corpus["extraction"]["testStatuses"], {"completed": 1})
        self.assertEqual(corpus["cases"][-1]["expected"], "7")

    def test_exhaustive_predicates_keep_exact_observed_inputs(self):
        corpus = self.extract("""
            from sympy.ntheory.primetest import is_euler_pseudoprime
            def test_sweep():
                primes = {3, 65537}
                for n in [0, 3, 8, 65537, 3]:
                    assert (n in primes) == isprime(n)
                for p, a in [(5, 2), (13, 1)]:
                    assert is_euler_pseudoprime(p, a)
        """)
        calls = set()
        for c in corpus["cases"]:
            sweep = c["integerInputs"]
            prefix = tuple(int(arg["p"]) for arg in c["args"][:-1])
            for byte, mask in enumerate(base64.b64decode(sweep["bits"])):
                for bit in range(8):
                    if mask & (1 << bit):
                        calls.add((c["fn"], (*prefix, sweep["start"] + 8 * byte + bit), c["expected"]))
        self.assertEqual(calls, {
            ("isprime", (0,), "False"), ("isprime", (8,), "False"),
            ("isprime", (3,), "True"), ("isprime", (65537,), "True"),
            ("is_euler_pseudoprime", (5, 2), "True"), ("is_euler_pseudoprime", (13, 1), "True")})
        self.assertEqual(corpus["extraction"]["reasons"], {"duplicate": 1})

    def test_large_sparse_arrays_preserve_shape_entries_and_mutation(self):
        corpus = self.extract("""
            def test_sparse():
                a = MutableSparseNDimArray({40001: 3}, (10000, 20000))
                b = MutableSparseNDimArray({40001: 3}, (10000, 20000))
                assert 2*a == MutableSparseNDimArray({40001: 6}, (10000, 20000))
                a[2, 1] = 1
                assert a != b
                assert len(a._sparse_array) == 1
        """)
        product, changed, storage = corpus["cases"]
        self.assertEqual(product["sparseExpected"]["shape"], [10000, 20000])
        self.assertEqual(product["sparseExpected"]["entries"], [[40001, {"t": "Rational", "p": "6", "q": "1", "py": True}]])
        self.assertEqual(changed["fn"], ".__ne__")
        self.assertEqual(changed["self"]["entries"][0][1]["p"], "1")
        self.assertEqual(storage["post"], "len")

    def test_fourier_serialization_preserves_bound_formulas_without_truncation(self):
        import sympy
        from sympy.series.fourier import FourierSeries
        x, k = sympy.symbols("x k")
        series = sympy.fourier_series(x, (x, -sympy.pi, sympy.pi))
        zero = sympy.SeqFormula(0, (k, 1, sympy.oo))
        with patch.object(FourierSeries, "truncate", side_effect=AssertionError):
            self.assertEqual(unit.extract.ser(series)["t"], "FourierSeries")
            explicit = unit.extract.ser(FourierSeries(x, series.args[1], (0, zero, zero)))
            self.assertEqual(explicit["coefficients"][1:], [unit.extract.ser(zero)] * 2)
            self.assertNotEqual(explicit, unit.extract.ser(series))

    def test_unreached_helpers_branches_and_fixture_binding(self):
        corpus = self.extract("""
            import pytest
            @slow
            def test_slow():
                def helper():
                    assert Integer(1) == 1
                helper()
            def test_branch():
                if False:
                    assert Integer(2) == 2
            @pytest.mark.parametrize('value', [1])
            def test_error(value):
                raise TypeError('inside the test')
                assert Integer(3) == 3
            def test_fixture(missing):
                assert Integer(4) == 4
        """)
        self.assertEqual([(e["reason"], e["detail"]) for e in corpus["extraction"]["omitted"]], [
            ("not-executed", "body of if at line 11 (False)"),
            ("test-exception:TypeError", "inside the test"), ("requires-fixture", "missing a required argument: 'missing'")])

    def test_a_helper_returning_one_call_is_recorded_as_that_call(self):
        import linecache
        source = textwrap.dedent('''
            from sympy import *
            from sympy.printing.pretty import pretty as xpretty
            x = Symbol("x")
            def upretty(expr, order=None):
                """Unicode pretty-printing"""
                return xpretty(expr, order=order, use_unicode=True, wrap_line=False)
            def twice(expr):
                y = expr
                return xpretty(y)
            def test_pretty():
                assert upretty(x) == "x"
                assert twice(x) == "x"
        ''')
        filename = "/fixture/sympy/printing/tests/test_fixture.py"
        linecache.cache[filename] = (len(source), None, source.splitlines(True), filename)
        try:
            events, tests, sites = unit.execute_source(source, "sympy.printing.tests.test_fixture", "printing", filename, 2)
        finally:
            linecache.cache.pop(filename, None)
        cases = [e for e in events if "reason" not in e]
        self.assertEqual([(c["fn"], c["kwargs"]) for c in cases], [("pretty", {"use_unicode": {"t": "Js", "v": True}, "wrap_line": {"t": "Js", "v": False}})])
        self.assertEqual([e["reason"] for e in events if "reason" in e], ["not-exported-api"])

    def test_not_exported_detail_follows_the_called_object(self):
        corpus = self.extract("""
            def test_aliases():
                alias = hash
                assert alias(3) == 3
                def mmrv(x):
                    return x
                assert mmrv(2) == 2
        """)
        self.assertEqual([(o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]], [
            ("not-exported-api", "builtins.hash: Python hash() of an object: CPython hashing, not part of the symjs API"),
            ("not-exported-api", "sympy.core.tests.test_fixture.test_aliases.<locals>.mmrv: a test-local helper whose body "
             "is not one public call (several statements, random draws, Python callbacks or SymPy internals)"),
        ])

    def test_internal_calls_preserve_the_receiver_projection_and_precision(self):
        corpus = self.extract("""
            from sympy.polys.dispersion import dispersionset
            from sympy.polys.domains.tests.test_domains import unify
            from sympy.series.tests.test_gruntz import mmrv
            def test_calls():
                x = Symbol("x")
                assert unify(ZZ, QQ) == QQ
                assert sorted(dispersionset(Poly(x**2 - 9, x))) == [0, 6]
                assert mmrv(x, x) == {x}
                same = Basic.is_same
                assert not same(Basic(1.0), Basic(Float(1)))
        """)
        domain, dispersion, mrv = corpus["cases"]
        self.assertEqual((domain["fn"], domain["self"]["name"], domain["args"][0]["name"]), (".unify", "ZZ", "QQ"))
        self.assertEqual((dispersion["fn"], dispersion["post"], dispersion["args"][0]["t"]), ("dispersionset", "sorted", "Poly"))
        self.assertEqual(mrv["fn"], "mmrv")
        self.assertEqual([o["detail"].split(": ")[0] for o in corpus["extraction"]["omitted"]], ["sympy.core.basic.Basic.is_same"])

    def test_dummy_comparison_retains_the_solver_call(self):
        corpus = self.extract("""
            from sympy.solvers.tests.test_solveset import dumeq
            def test_solver():
                x = Symbol("x")
                assert dumeq(solveset(x - 2, x), FiniteSet(2))
        """)
        case, = corpus["cases"]
        self.assertEqual((case["fn"], case["op"]), ("solveset", "truthy"))
        step, = case["resultOperations"]
        self.assertEqual((step["fn"], step["args"][0]["t"]), ("dummy_comparison", "FiniteSet"))

    def test_dummy_comparison_sympifies_a_python_set(self):
        corpus = self.extract("""
            from sympy.solvers.tests.test_solveset import dumeq
            def test_solver():
                x, y = symbols("x y")
                assert dumeq(nonlinsolve([x - 1, y - 2], [x, y]), {(1, 2)})
        """)
        case, = corpus["cases"]
        self.assertEqual((case["fn"], case["resultOperations"][-1]["fn"], case["resultOperations"][-1]["args"][0]["t"]),
                         ("nonlinsolve", "dummy_comparison", "JsSet"))

    def test_helper_check_applies_the_helper_to_the_measured_call_with_its_random_values(self):
        source = textwrap.dedent('''
            from sympy import Symbol, sin, exp, I
            from sympy.core.random import verify_numerically, random_complex_number
            x, y = Symbol('x'), Symbol('y')
            def mytn(expr1, expr2, expr3, x, d=0):
                subs = {}
                for a in expr1.free_symbols:
                    if a != x:
                        subs[a] = random_complex_number()
                return expr2 == expr3 and verify_numerically(expr1.subs(subs), expr2.subs(subs), x, d=d)
            def test_rewrite():
                assert mytn(y*sin(x), (y*sin(x)).rewrite(exp), -I*y*(exp(I*x) - exp(-I*x))/2, x)
        ''')
        events, _, _ = unit.execute_source(source, "sympy.functions.special.tests.test_error_functions", "functions", "test_fixture.py", 10)
        case, = events
        self.assertEqual(case["fn"], ".rewrite")
        step, = case["resultOperations"]
        self.assertEqual(step["fn"], "rewrite_agrees_numerically")
        expr1, expr3, variable, d, draws = step["args"]
        self.assertEqual((variable["name"], d["p"]), ("x", "0"))
        kinds = [event["items"][0]["v"] for event in draws["items"]]
        self.assertEqual(kinds, ["complex", "verify", "subs"])
        verify = draws["items"][1]["items"]
        self.assertEqual(verify[1]["items"][0]["items"][0]["name"], "x")
        substitution = draws["items"][2]["items"][1]["items"][0]["items"]
        self.assertEqual(substitution[0]["name"], "y")

    def test_replayed_helper_records_its_uniform_draws(self):
        source = textwrap.dedent('''
            from sympy import exp_polar, I, pi, Ei
            def tn_branch(func, s=None):
                from sympy.core.random import uniform
                def fn(x):
                    if s is None:
                        return func(x)
                    return func(s, x)
                c = uniform(1, 5)
                expr = fn(c*exp_polar(I*pi)) - fn(c*exp_polar(-I*pi))
                eps = 1e-15
                expr2 = fn(-c + eps*I) - fn(-c - eps*I)
                return abs(expr.n() - expr2.n()).n() < 1e-10
            def test_ei():
                assert tn_branch(Ei)
        ''')
        events, _, _ = unit.execute_source(source, "sympy.functions.special.tests.test_error_functions", "functions", "test_fixture.py", 10)
        case, = events
        self.assertEqual(case["fn"], "branch_jump")
        func, draws = case["args"]
        self.assertEqual(func["t"], "FnClass")
        (kind, value), = [event["items"] for event in draws["items"]]
        self.assertEqual(kind["v"], "uniform")
        self.assertTrue(1 <= value["v"] <= 5)

    def test_helper_without_a_replay_names_its_reason(self):
        source = textwrap.dedent('''
            from sympy import Symbol, Derivative
            def test_sort_variable():
                x, y = Symbol('x'), Symbol('y')
                vsort = Derivative._sort_variable_count
                def vsort0(*v, reverse=False):
                    return [i[0] for i in vsort([(i, 0) for i in (reversed(v) if reverse else v)])]
                assert vsort0(y, x) == [x, y]
        ''')
        events, _, _ = unit.execute_source(source, "sympy.core.tests.test_function", "core", "test_fixture.py", 10)
        omitted, = events
        self.assertEqual(omitted["reason"], "not-exported-api")
        self.assertIn("Derivative._sort_variable_count", omitted["detail"])

    def test_fact_helper_tolerates_the_entries_that_deduction_adds(self):
        source = textwrap.dedent('''
            from sympy.core.facts import FactRules, FactKB
            def test_FactRules_deduce():
                f = FactRules(['a -> b', 'b -> c', 'b -> d', 'c -> e'])
                def D(facts):
                    kb = FactKB(f)
                    kb.deduce_all_facts(facts)
                    return kb
                assert D({'d': True}) == {'d': True}
                assert D({'e': True}) == {'e': True}
                assert D({'a': None}) == {'a': None}
        ''')
        events, _, _ = unit.execute_source(source, "sympy.core.tests.test_facts", "core", "test_fixture.py", 10)
        first, second, unknown = events
        self.assertEqual((first["fn"], second["fn"]), ("deduce_facts", "deduce_facts"))
        self.assertEqual(unknown["fn"], "deduce_facts")
        self.assertEqual(unknown["args"][1],
                         {"t": "Dict", "items": [[{"t": "Str", "v": "a"}, {"t": "Js", "v": None}]]})
        self.assertEqual(unknown["expected"], "{'a': None}")

    def test_fact_helper_preserves_the_original_compiled_rules(self):
        source = textwrap.dedent('''
            from sympy.core.facts import FactRules, FactKB
            def test_FactRules_deduce():
                f = FactRules(['p -> q'])
                def D(facts):
                    kb = FactKB(f)
                    kb.deduce_all_facts(facts)
                    return kb
                assert D({'p': True}) == {'p': True, 'q': True}
                f.full_implications['p', True] = set()
                assert D({'p': True}) == {'p': True}
        ''')
        events, _, _ = unit.execute_source(source, "sympy.core.tests.test_facts", "core", "test_fixture.py", 2)
        first, changed = events
        self.assertEqual((first["fn"], first["args"][0]), ("deduce_facts", {"t": "Str", "v": "p -> q"}))
        self.assertEqual((changed["reason"], changed["detail"].split(": ")[0]),
                         ("not-exported-api", "sympy.core.tests.test_facts.test_FactRules_deduce.<locals>.D"))

    def test_rewrite_closures_keep_patterns_variables_and_assumptions(self):
        corpus = self.extract("""
            from sympy.unify.rewrite import rewriterule
            def test_rewrite():
                x, y = symbols('x y')
                rule = rewriterule(x**2, x**3, [x])
                assert list(rule(y**2)) == [y**3]
                conditional = rewriterule(x, x + 1, [x], lambda t: t > 2)
                assert list(conditional(1)) == []
        """)
        case, = corpus["cases"]
        self.assertEqual((case["fn"], case["post"]), ("apply_rewriterule", "list"))
        self.assertEqual([a["t"] for a in case["args"]], ["Pow", "Pow", "Tuple", "Js", "Pow"])
        omitted, = corpus["extraction"]["omitted"]
        self.assertEqual(omitted["detail"].split(": ")[0], "sympy.unify.rewrite.rewriterule.<locals>.rewrite_rl")

    def test_unsupported_member_receiver_retains_its_origin(self):
        corpus = self.extract("""
            from sympy.combinatorics import Permutation
            def test_custom():
                class CustomPermutation(Permutation):
                    pass
                rmul = Permutation.rmul
                p = CustomPermutation([1, 0])
                assert rmul(p, p) == p**2
        """)
        self.assertEqual(corpus["cases"], [])
        omitted, = corpus["extraction"]["omitted"]
        self.assertEqual((omitted["reason"], omitted["detail"].split(": ")[0]), ("not-exported-api", "sympy.combinatorics.permutations.Permutation.rmul"))

    def test_parser_helper_preserves_the_default_tokenizer_across_calls(self):
        from sympy.parsing.mathematica import MathematicaParser
        parser = MathematicaParser()
        def make_chain(parser):
            return lambda expr: parser._from_tokens_to_fullformlist(parser._from_mathematica_to_tokens(expr))
        chain = make_chain(parser)
        origin = "sympy.parsing.tests.test_mathematica.test_parser_mathematica_tokenizer.<locals>.chain"
        self.assertEqual(unit.replay_name(chain, origin, ("x",), {}), "mathematica_tokenizer_chain")
        chain("x")
        self.assertEqual(unit.replay_name(chain, origin, ("x",), {}), "mathematica_tokenizer_chain")
        parser.translations = {}
        self.assertIsNone(unit.replay_name(chain, origin, ("x",), {}))

    def test_membership_and_singleton_identity_are_recorded(self):
        corpus = self.extract('''
            def test_f():
                x = Symbol("x", real=True)
                assert x in S.Reals
                assert (x - x) is S.Zero
                assert oo - oo is S.NaN
        ''')
        self.assertEqual([(c["src"], c["op"]) for c in corpus["cases"]],
                         [("assert x in S.Reals", "truthy"), ("assert (x - x) is S.Zero", "=="), ("assert oo - oo is S.NaN", "==")])

    def test_chains_preserve_single_evaluation_short_circuit_and_call_provenance(self):
        corpus = self.extract('''
            calls = []
            def middle():
                calls.append(1)
                return 2
            def test_chain():
                assert Integer(1) < Integer(middle()) < Integer(3)
                assert Integer(2) == Integer(middle()) != Integer(3)
                assert Integer(2) < Integer(1) < Integer(middle())
        ''')
        self.assertEqual([c["fn"] for c in corpus["cases"]], [".__lt__", ".__lt__", "Integer", "Integer"])
        self.assertEqual(corpus["extraction"]["testStatuses"], {"test-exception:AssertionError": 1})
        # If a middle operand runs twice or the tail after a failure runs, the final check fails.
        corpus = self.extract('''
            def test_counts():
                calls = []
                def next_value():
                    calls.append(1)
                    return len(calls)
                assert Integer(0) < Integer(next_value()) < Integer(2)
                try:
                    assert Integer(2) < Integer(1) < Integer(next_value())
                except AssertionError:
                    pass
                assert Integer(len(calls)) == 1
        ''')
        self.assertEqual(corpus["extraction"]["testStatuses"], {"completed": 1})

    def test_bounds_replay_the_bound_producer_and_draw_a_sampled_coordinate_in_the_port(self):
        corpus = self.extract('''
            def test_bounds():
                n = Integer(2)
                assert 1 < n <= 3
                segment = Segment(Point(0, 0), Point(2, 2))
                point = segment.random_point()
                low, high = Point(0, 0), Point(2, 2)
                assert low.x <= point.x <= high.x
                other = segment.random_point()
                assert point.y <= other.y or True
                assert other.x <= point.x <= 2
        ''')
        rows = [(c["fn"], c["orderRelation"], c["orderBound"]["p"], [s["fn"] for s in c.get("resultOperations", [])])
                for c in corpus["cases"] if "orderRelation" in c]
        self.assertEqual(rows, [("Integer", "__gt__", "1", []), ("Integer", "__le__", "3", []),
                                (".random_point", "__ge__", "0", [".x"]), (".random_point", "__le__", "2", [".x"]),
                                (".random_point", "__le__", "2", [".x"])])
        # a bound by a second draw is not a value the test built
        self.assertEqual(corpus["extraction"]["details"]["unsupported-assertion"], {unit.COORDINATE_BOUNDS: 1})

    def test_chained_membership_replays_the_middle_call(self):
        corpus = self.extract('''
            def test_members():
                assert Integer(1) == Integer(1) in (S.Zero, S.One)
        ''')
        equality, membership = corpus["cases"]
        self.assertEqual((equality["fn"], membership["fn"]), ("Integer", "Integer"))
        self.assertEqual([option["p"] for option in membership["memberChoices"]], ["0", "1"])

    def test_kind_and_reference_identity_have_distinct_replay_contracts(self):
        corpus = self.extract('''
            from sympy.core.kind import NumberKind
            def test_identity():
                x = Symbol('x')
                a = MatrixSymbol('A', 2, 2)
                assert x.kind is NumberKind
                assert Trace(a).arg is a
                assert Float(0)**2 is not S.Zero
                assert float('-inf') is not float('-inf')
        ''')
        kind, arg, zero = corpus["cases"]
        self.assertEqual((kind["op"], kind["expected"]), ("==", "NumberKind"))
        self.assertEqual((arg["op"], arg["identityInput"]), ("is", ["self", 0]))
        self.assertEqual((zero["op"], zero["singleton"]), ("is not", "Zero"))

    def test_group_cache_compares_both_calls_and_preserves_generator_order(self):
        corpus = self.extract('''
            from sympy.combinatorics.free_groups import free_group
            def test_groups():
                assert free_group("a,b")[0] is free_group("a,b")[0]
                assert free_group("a,b")[0] is not free_group("b,a")[0]
        ''')
        same, different = corpus["cases"]
        self.assertEqual((same["fn"], same["pick"]), ("free_group", 0))
        self.assertEqual(same["args"], same["identityCall"]["args"])
        self.assertNotEqual(different["args"], different["identityCall"]["args"])

    def test_structural_reference_and_sized_truth(self):
        corpus = self.extract('''
            from sympy.combinatorics import Subset
            from sympy.ntheory.ecm import Point
            def test_values():
                assert Subset([1], [1, 2]).next_binary() == Subset([1, 2], [1, 2])
                p = Point(10, 17, 3, 101)
                assert p.double() == p.double()
                assert Tuple(3)
                assert not Matrix([])
                assert not Float(0)
        ''')
        subset, point, *truths = corpus["cases"]
        self.assertEqual(subset["comparisonTree"]["cls"], "Subset")
        self.assertEqual(point["comparisonTree"]["t"], "ECMPoint")
        self.assertNotIn("0x", str(corpus["cases"]))
        self.assertEqual([c["truthTest"] for c in truths], ["length", "length", "number"])

    def test_direct_raises_and_unsupported_assignment_details(self):
        corpus = self.extract('''
            from sympy.polys.matrices import DomainMatrix
            from sympy.polys.matrices.exceptions import DMBadInputError
            def test_forms():
                raises(DMBadInputError, DomainMatrix.from_list_flat, [ZZ(1)], (2, 3), ZZ)
                with raises(TypeError):
                    ImmutableMatrix([[1]])[0, 0] = 2
        ''')
        case, = corpus["cases"]
        self.assertEqual((case["fn"], case["self"]["name"], case["raises"]),
                         (".from_list_flat", "DomainMatrix", "DMBadInputError"))
        self.assertEqual(corpus["extraction"]["details"]["unsupported-raises"], {unit.RAISING_STATEMENTS["assignment:Subscript"]: 1})

    def test_symbolic_orders_empty_cycles_and_large_integers_are_lossless(self):
        import sympy
        from sympy.combinatorics import Cycle
        x, n = sympy.symbols("x n")
        tree = unit.extract.ser(sympy.Derivative(x, (x, n)))
        self.assertEqual(tree["vc"][0][1], unit.extract.ser(n))
        self.assertEqual(unit.extract.ser(Cycle()), {"t": "Cycle", "cycles": [], "size": 0})
        self.assertEqual(unit.extract.ser(10**5000)["p"], "1" + "0" * 5000)

    def test_tensor_state_is_captured_before_mutation(self):
        corpus = self.extract('''
            from sympy.tensor.tensor import TensorIndexType, TensorHead, tensor_indices
            from sympy.testing.pytest import warns_deprecated_sympy
            def test_components():
                with warns_deprecated_sympy():
                    L = TensorIndexType('Snapshot', dim=2)
                    L.data = [1, -1]
                    i = tensor_indices('i', L)
                    A = TensorHead('A', [L])
                    A.data = [2, 3]
                    assert A(-i)[1] == -3
                    A.data = [5, 7]
                    assert A(-i)[1] == -7
        ''')
        first, second = corpus['cases']
        self.assertEqual(first['fn'], '.__getitem__')
        state = first['tensorData']
        self.assertEqual(state[0][0]['t'], 'TensorIndexType')
        self.assertEqual([x['p'] for x in state[0][1]['flat']], ['1', '0', '0', '-1'])
        self.assertEqual([x['p'] for x in state[1][1]['flat']], ['2', '3'])
        self.assertEqual([x['p'] for x in second['tensorData'][1][1]['flat']], ['5', '7'])
        self.assertEqual(unit.without_replay_state(first).keys(), first.keys() - {'tensorData'})

    def test_indexed_comparison_keeps_base_assumptions_and_bounds(self):
        source = """from sympy import *
def test_indices():
    i = Symbol("i", integer=True)
    a = Symbol("a")
    A = IndexedBase(a, positive=True)
    assert A[i] != Indexed(a, i)
    assert Idx(i) != Idx(i, 1)
"""
        cases, _, _ = unit.execute_source(source, "sympy.tensor.tests.test_fixture", "tensor", "test_fixture.py", 2)
        entry, index = cases
        self.assertEqual(entry["self"]["indexedAssumptions"], {"positive": True})
        self.assertNotIn("indexedAssumptions", entry["comparisonTree"]["base"])
        self.assertEqual(index["comparisonTree"]["upper"]["p"], "0")
        original = unit.without_replay_state(entry)
        self.assertNotIn("comparisonTree", original)
        self.assertNotIn("indexedAssumptions", original["self"])

    def test_replay_metadata_from_both_categories_preserves_assertion_identity(self):
        value = {"t": "Rational", "p": "1", "q": "1"}
        original = {"fn": "Integer", "args": [value], "expected": "1"}
        tagged = {
            **original, "args": [{**value, "matrixClass": "MutableDenseMatrix", "indexedAssumptions": {"integer": True}}],
            "comparisonTree": value, "expectedOperand": value, "polyReplay": {"method": "buchberger"},
            "boundMatrix": {"t": "Matrix", "rows": [[value]]}, "divideError": True,
        }
        self.assertEqual(unit.without_replay_state(tagged), original)

    def test_custom_class_behavior_is_explicit_and_undefined_functions_are_preserved(self):
        corpus = self.extract('''
            def test_custom():
                class Local(Function):
                    @classmethod
                    def eval(cls, x):
                        if x == 0:
                            return 1
                x = Symbol('x')
                assert Local(x).diff(x) == Derivative(Local(x), x)
                assert Function('ordinary')(x).diff(x) == Derivative(Function('ordinary')(x), x)
        ''')
        custom, ordinary = corpus['cases']
        self.assertIn('Python test class', custom['exclusion'])
        self.assertIn('Local', custom['exclusion'])
        self.assertIn('unsupportedClass', custom['self'])
        self.assertNotIn('exclusion', ordinary)
        self.assertNotIn('unsupportedClass', ordinary['self'])

    def test_ported_function_fixture_is_replayable_and_keeps_its_identity(self):
        source = """from sympy import *
def test_Function():
    class myfunc(Function):
        @classmethod
        def eval(cls):
            return
    assert myfunc.nargs == FiniteSet(0)
"""
        events, _, _ = unit.execute_source(source, "sympy.core.tests.test_function", "core", "test_function.py", 2)
        case = events[0]
        self.assertNotIn("exclusion", case)
        self.assertIn("unsupportedClass", case["self"])
        self.assertTrue(unit.ported_function_case(case))
        self.assertFalse(unit.ported_function_case({**case, "test": "test_other"}))

    def test_latex_of_unapplied_function_subclass(self):
        source = r"""from sympy import Symbol, gamma, latex
def test_print():
    class mygamma(gamma):
        pass
    assert latex(mygamma) == r"\operatorname{mygamma}"
    assert latex(mygamma(Symbol('x'))) == r"\operatorname{mygamma}{\left(x \right)}"
"""
        cases, _, _ = unit.execute_source(source, "sympy.printing.tests.test_latex", "printing", "test_latex.py", 5)
        self.assertEqual(cases[0]["args"], [{"t": "FnClass", "name": "mygamma"}])
        self.assertNotIn("exclusion", cases[0])
        self.assertIn("exclusion", cases[1])

    def test_refresh_state_preserves_unrelated_records_and_records_exclusions(self):
        original = {"module": "sympy.core.tests.test_function", "category": "core",
                    "test": "test_custom", "line": 1, "src": "assert f(x).diff(x) == 1",
                    "fn": ".diff", "args": [], "kwargs": {}, "self": {"t": "Fn", "name": "f", "args": []},
                    "expected": "1", "op": "=="}
        reason = "Python test class sympy.core.tests.test_function.Local requires Python method execution"
        modified = {**original, "self": {**original['self'], "unsupportedClass": reason}, "exclusion": reason}
        unrelated = {**original, "module": "sympy.core.tests.test_other"}
        omitted = {**original, "test": "test_constructor", "reason": reason}
        def execute(source, module, category, filename, timeout):
            return ([modified, omitted] if module == original['module'] else []), [], 0
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory)
            index = {"categories": {}}
            for category in ('tensor', 'core', 'functions'):
                shard = destination / f"{category}.json"
                write_array(shard, [original, unrelated] if category == 'core' else [])
                index['categories'][category] = {"shards": [{"file": shard.name, "cases": 2 if category == 'core' else 0, "bytes": shard.stat().st_size}]}
            (destination / 'index.json').write_text(json.dumps(index))
            manifest = destination / 'unittest-exclusions.json'
            with patch.dict(os.environ, {'PYTHONHASHSEED': '0'}), patch.object(unit, 'execute_source', side_effect=execute), patch.object(unit, '__file__', str(destination / 'extract_unittest.py')):
                unit.refresh_replay_state(destination)
                first = (destination / 'core.json').read_bytes()
                unit.refresh_replay_state(destination)
            self.assertEqual((destination / 'core.json').read_bytes(), first)
            cases = json.loads(first)
            self.assertEqual(len(cases), 2)
            self.assertEqual(cases[0], modified)
            self.assertEqual(unit.without_replay_state(cases[0]), original)
            self.assertEqual(cases[1], unrelated)
            self.assertEqual(len(json.loads(manifest.read_text())), 2)

    def test_metric_state_keeps_nondiagonal_metric_and_special_signatures(self):
        corpus = self.extract('''
            from sympy.tensor.tensor import TensorIndexType, tensor_indices
            from sympy.testing.pytest import warns_deprecated_sympy
            def test_metric():
                with warns_deprecated_sympy():
                    L = TensorIndexType('MetricSnapshot', dim=2)
                    L.data = [[1, 2], [2, 3]]
                    i, j = tensor_indices('i j', L)
                    assert L.metric(i, j).data == Array([[1, 2], [2, 3]])
                    assert L.metric(-i, -j).data == Array([[-3, 2], [2, -1]])
                    assert L.delta(i, -j)[0, 0] == 1
        ''')
        metric, head = corpus['cases'][0]['tensorData']
        self.assertEqual([x['p'] for x in metric[1]['flat']], ['1', '2', '2', '3'])
        self.assertEqual(head[0]['head']['name'], 'metric')
        self.assertEqual([x['p'] for x in head[1]['flat']], ['1', '2', '2', '3'])
        lower = corpus['cases'][1]['tensorData'][1]
        self.assertEqual([i['up'] for i in lower[0]['indices']], [False, False])
        self.assertEqual([x['p'] for x in lower[1]['flat']], ['-3', '2', '2', '-1'])
        delta = corpus['cases'][2]['tensorData'][1]
        self.assertEqual(delta[0]['head']['name'], 'KD')
        self.assertEqual([i['up'] for i in delta[0]['indices']], [True, True])
        self.assertEqual([x['p'] for x in delta[1]['flat']], ['-3', '2', '2', '-1'])

    def test_calls_operators_attributes_subscripts_and_boolean_forms(self):
        corpus = self.extract('''
            def test_forms():
                x = Symbol('x', positive=True)
                assert expand((x + 1)**2) == x*x + 2*x + 1
                assert Integer(2) != Integer(3)
                assert x.is_positive is True
                assert x.is_integer is None
                assert x.is_real
                assert not x.is_negative
                assert x + 1 == Add(x, 1)
                assert Tuple(x, 2)[0] == x
                assert x.diff(x) == Integer(1)
        ''')
        self.assertEqual([c["op"] for c in corpus["cases"]], ['==', '!=', 'is', 'is', 'truthy', 'falsy', '==', '==', '=='])
        self.assertEqual(corpus["cases"][3]["expected"], 'None')
        self.assertEqual(corpus["cases"][-2]["fn"], '.__getitem__')
        self.assertTrue(all(c['line'] > 2 and c['test'] == 'test_forms' for c in corpus['cases']))

    def test_order_identity_membership_and_undecided_forms(self):
        corpus = self.extract('''
            def test_forms():
                x = Symbol('x')
                assert abs(Float(2) - 2) < 1e-10
                assert sin(x).func is sin
                assert sin(x) not in (False, True)
                assert not x.is_positive
                assert Integer(2) >= 3
        ''')
        self.assertEqual([(c["fn"], c["op"], c["expected"]) for c in corpus["cases"]],
                         [(".__lt__", "truthy", "True"), (".func", "is", "sin"), (".__contains__", "falsy", "False"), (".is_positive", "falsy", "None")])
        self.assertEqual(corpus["extraction"]["reasons"], {"reference-assertion-failed": 1})

    def test_each_operand_is_evaluated_once_before_mutation(self):
        corpus = self.extract('''
            def test_mutation():
                calls = []
                m = Matrix([[1, 2]])
                def receiver():
                    calls.append(1)
                    return m
                assert receiver().row_del(0) is None
                assert len(calls) == 1
                assert m.rows == 0
        ''')
        case = corpus['cases'][0]
        self.assertEqual(case['fn'], '.row_del')
        self.assertIn('2', str(case['self']))
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})

    def test_assertions_about_names_assigned_from_calls(self):
        corpus = self.extract('''
            from sympy.polys.numberfields.galoisgroups import _galois_group_degree_3
            def test_bound():
                x = Symbol('x')
                q, r = div(x**2 + 1, x)
                assert q == x
                assert r == 1
                e = expand((x + 1)**2)
                assert e == x**2 + 2*x + 1
                e = 5
                assert e == 5
                m = Matrix([[1, 2]])
                m[0, 0] = 3
                assert m == Matrix([[3, 2]])
                assert _galois_group_degree_3(Poly(x**3 - 2)) is not None
                assert Integer(2).is_even is (1 == 1)
                assert Integer(2).is_even is not False
                assert Integer(2) is Integer(2)
        ''')
        cases = corpus['cases']
        self.assertEqual([(c['fn'], c.get('pick'), c['op'], c['expected']) for c in cases], [
            ('div', 0, '==', 'x'), ('div', 1, '==', '1'), ('expand', None, '==', 'x**2 + 2*x + 1'),
            ('MutableDenseMatrix', None, '==', 'Matrix([[3, 2]])'),
            ('.is_even', None, 'is', 'True'), ('.is_even', None, 'is not', 'False')])
        self.assertEqual(cases[3]['resultOperations'][0]['fn'], '.__setitem__')
        self.assertEqual(corpus['extraction']['reasons'], {
            'non-call-expression': 1, 'private-api': 1, 'unsupported-assertion': 1})

    def test_loops_helpers_and_full_record_deduplication(self):
        corpus = self.extract('''
            def check(i):
                assert Integer(i) == i
            def test_loop():
                for i in [1, 2, 1]:
                    check(i)
        ''')
        self.assertEqual(len(corpus['cases']), 2)
        self.assertEqual(corpus['extraction']['reasons'], {'duplicate': 1})
        self.assertTrue(all(c['test'] == 'test_loop' for c in corpus['cases']))

    def test_both_exception_forms_and_aliases(self):
        corpus = self.extract('''
            from sympy import Integer as Int
            import sympy as sp
            def test_errors():
                raises(ValueError, lambda: Int('invalid'))
                with raises(ValueError):
                    sp.Integer('invalid')
                with raises(TypeError):
                    value = Symbol()
        ''')
        self.assertEqual([c['raises'] for c in corpus['cases']], ['ValueError', 'ValueError', 'TypeError'])
        self.assertEqual([c['fn'] for c in corpus['cases']], ['Integer', 'Integer', 'Symbol'])
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})

    def test_omissions_and_unreached_sites_are_accounted_for(self):
        corpus = self.extract('''
            def test_omitted():
                a = 1
                assert a == 1
                assert 1 < 2 < 3
                assert [1][0] == 1
                assert Symbol('x')
                assert Tuple(1)
                if False:
                    assert Integer(3) == 3
        ''')
        self.assertEqual(corpus['extraction']['reasons'], {
            'non-call-expression': 1, 'python-runtime-api': 4, 'not-executed': 1})
        self.assertEqual(corpus["cases"][0]["truthTest"], "length")

    def test_bound_names_projections_and_split_assertions(self):
        corpus = self.extract('''
            def _test_disabled():
                assert Integer(4) == 4
            def test_bound():
                x = Symbol('x')
                q, r = div(Poly(x**2 + 1, x), Poly(x, x))
                assert q == Poly(x, x)
                assert [str(c) for c in r.all_coeffs()] == ['1']
                assert len(Tuple(1, 2)) == 2
                assert list(Tuple(1, 2)) == [1, 2]
                assert str(Integer(5)) == '5'
                assert repr(Integer(5)) == '5'
                e = expand((x + 1)**2)
                e2 = e
                assert e2 == x**2 + 2*x + 1
                assert e and Integer(1) == 1
                assert Integer(1) == 1 and [1][0] == 1 and e
                assert Integer(1) == Integer(1) != Integer(2)
                assert Tuple(1, 2, 3)[:2] == Tuple(1, 2)
                m = Matrix([[1]])
                m[0, 0] = 2
                assert m == Matrix([[2]])
                n = Integer(2)
                n = 3
                assert n == 3
                s = Symbol('s')
                assert s
                f = lambda t: 2*t
                assert Lambda(x, f(x))(1) == 2
        ''')
        cases = corpus['cases']
        self.assertEqual(corpus["extraction"]["testStatuses"]["not-collected"], 1)
        self.assertEqual([(c['fn'], c.get('pick'), c.get('post')) for c in cases], [
            ('div', 0, None), ('.all_coeffs', None, 'str-items'), ('Tuple', None, 'len'), ('Tuple', None, 'list'),
            ('Integer', None, 'str'), ('Integer', None, 'repr'), ('expand', None, None), ('Integer', None, None), ('Integer', None, None),
            ('Integer', None, None), ('Integer', None, None), ('.__getitem__', None, None), ('MutableDenseMatrix', None, None),
            ('.__call__', None, None)])
        self.assertEqual(cases[1]['expected'], "['1']")
        self.assertTrue(cases[4]['text'])
        self.assertEqual(cases[-3]['args'][0]['t'], 'Slice')
        self.assertEqual(corpus['extraction']['reasons'], {'non-call-expression': 1, 'not-collected': 1, 'python-runtime-api': 4})

    def test_str_and_repr_are_replayed_as_printed_text(self):
        corpus = self.extract('''
            from sympy.combinatorics import Permutation, Cycle
            def test_printed():
                x = Symbol('x')
                p = Permutation(1, 2)
                assert str(p) == '(1 2)'
                assert repr(p) == 'Permutation(1, 2)'
                assert str(Cycle(1, 2)(4, 5)) == '(1 2)(4 5)'
                assert str(Tuple(Float(0.5), Symbol("a"))) == "(0.5, a)"
                assert str([Integer(1)]) == '[1]'
                assert str(Poly(x**2 - 1).factor_list()) == "(1, [(Poly(x - 1, x, domain='ZZ'), 1), (Poly(x + 1, x, domain='ZZ'), 1)])"
                assert repr(Rational(1, 2)) == '1/2'
                assert str(expand((x + 1)**2)) != 'x'
                assert str(Integer(1).as_coeff_Mul) != ''
                assert str(Integer(2)) == '3'
        ''')
        cases = corpus['cases']
        self.assertEqual([(c['fn'], c.get('post'), c['op'], c['expected'], c.get('text')) for c in cases], [
            ('Permutation', 'str', '==', '(1 2)', True), ('Permutation', 'repr', '==', 'Permutation(1, 2)', True),
            ('.__call__', 'str', '==', '(1 2)(4 5)', True), ('Tuple', 'str', '==', '(0.5, a)', True),
            ('.factor_list', 'str', '==', "(1, [(Poly(x - 1, x, domain='ZZ'), 1), (Poly(x + 1, x, domain='ZZ'), 1)])", True),
            ('Rational', 'repr', '==', '1/2', True), ('expand', 'str', '!=', 'x', True)])
        self.assertEqual(cases[4]['brackets'], 'tltt')
        self.assertNotIn('brackets', cases[0])
        self.assertEqual(corpus['extraction']['reasons'], {
            'python-object-representation': 1, 'non-call-expression': 1, 'reference-assertion-failed': 1})

    def test_bindings_neither_print_nor_retain_their_values(self):
        corpus = self.extract('''
            import gc, weakref
            import pytest
            from sympy.combinatorics import Permutation
            def test_cache():
                p = Permutation([(0, 3, 1, 2), (4, 5)])
                assert p._cyclic_form is None
                assert p.size == 6
            def test_collected():
                f = Lambda(Symbol('x'), Symbol('x') + 1)
                assert f(1) == 2
                r = weakref.ref(f)
                del f
                gc.collect()
                assert r() is None
            def test_approx():
                c = Point2D(0.5, 0.25).coordinates
                assert c == pytest.approx((0.5, 0.25))
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 3})
        self.assertEqual(corpus['extraction']['reasons'].get('test-utility'), 1)

    def test_lambda_arguments_are_expressions_or_recorded_tables(self):
        corpus = self.extract('''
            def test_callbacks():
                x, y = symbols('x y')
                assert Matrix([[1, 2]]).applyfunc(lambda e: 2*e) == Matrix([[2, 4]])
                assert Matrix(1, 2, lambda i, j: [x, y][j]) == Matrix([[x, y]])
        ''')
        cases = corpus['cases']
        self.assertEqual(cases[0]['args'][0]['t'], 'JsLambda')
        table = cases[1]['args'][2]
        self.assertEqual(table['t'], 'JsTable')
        self.assertEqual([[a['p'] for a in args] for args, _ in table['entries']], [['0', '0'], ['0', '1']])
        self.assertEqual([value['name'] for _, value in table['entries']], ['x', 'y'])
        self.assertEqual(corpus['extraction']['reasons'], {})
        self.assertEqual(unit.fill_tables({'args': [None]}, {0: [((object(),), 1)]}), {'reason': 'unserializable-input', 'detail': 'object'})

    def test_decorators_dependencies_and_timeouts(self):
        corpus = self.extract('''
            @XFAIL
            def test_xfail():
                assert Integer(1) == 2
            @slow
            def test_slow():
                assert Integer(1) == 1
            @SKIP('reason')
            def test_skip():
                assert Integer(1) == 1
            def test_numpy():
                import numpy as np
                assert Integer(1) == 1
            def test_timeout():
                assert Integer(1) == 1
                while True:
                    try:
                        while True:
                            pass
                    except Exception:
                        pass
            def test_after():
                assert Integer(2) == 2
        ''', timeout=0.05)
        self.assertEqual([c["test"] for c in corpus["cases"]], ["test_slow", "test_after"])
        self.assertEqual(corpus['extraction']['reasons'], {'reference-assertion-failed': 1, 'marked-skip': 1,
                                                         'optional-dependency': 1, 'test-timeout': 1})

    def test_marked_cases_keep_oracle_and_composed_calls(self):
        corpus = self.extract("""
            from sympy.testing.pytest import tooslow
            @XFAIL
            def test_membership():
                assert S.Reals not in PowerSet(FiniteSet(1)).rewrite(FiniteSet)
            @slow
            @tooslow
            def test_both():
                raise RuntimeError('must stay skipped')
                assert Integer(0) == 0
        """)
        case, = corpus["cases"]
        self.assertTrue(case["xfail"])
        self.assertNotIn("referenceFailed", case)
        self.assertEqual((case["fn"], case["op"], case["expected"]), ("PowerSet", "falsy", "False"))
        self.assertEqual([s["fn"] for s in case["resultOperations"]], [".rewrite", ".__contains__"])
        self.assertEqual(corpus["extraction"]["reasons"], {"marked-tooslow": 1})

    def test_expected_failures_do_not_stop_the_test(self):
        corpus = self.extract("""
            @XFAIL
            def test_continues():
                assert Integer(1) == 2
                assert sympify("1 +") == 1
                raises(ValueError, lambda: Integer(1))
                assert Integer(3) == 3
                for value in (4, 5):
                    assert sympify("(") == value
                    assert Integer(value) == value
            def test_unmarked():
                assert sympify("1 +") == 1
                assert Integer(6) == 6
        """)
        self.assertEqual([(c["line"], c["expected"]) for c in corpus["cases"]], [(9, "3"), (12, "4"), (12, "5")])
        self.assertEqual([(o["reason"], o["detail"].split(":")[0]) for o in corpus["extraction"]["omitted"]
                          if o["reason"] == "reference-exception"], [("reference-exception", "SympifyError")] * 4)
        self.assertEqual(corpus["extraction"]["reasons"], {
            "reference-assertion-failed": 1, "reference-exception": 4, "reference-did-not-raise": 1,
            "test-exception:SympifyError": 1})

    def test_unrun_statements_and_unreached_sites_of_a_failed_statement(self):
        with patch.dict(unit.UNRUN, {("sympy.core.tests.test_fixture", 7): "does not return"}):
            corpus = self.extract("""
                @XFAIL
                def test_unrun():
                    assert Integer(1) == 1
                    assert Integer(2) == 2
                    assert Integer(1) == Integer(1).foo()
                    assert Integer(3) == 3
            """)
        self.assertEqual([c["line"] for c in corpus["cases"]], [6, 9])
        self.assertEqual([(o["line"], o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]], [
            (7, "test-timeout", "does not return"),
            (8, "test-exception:AttributeError", "'One' object has no attribute 'foo'")])

    def test_unreplayable_expected_failures_keep_their_reason(self):
        corpus = self.extract("""
            @XFAIL
            def test_helper():
                def helper(value):
                    return value
                assert helper(Integer(1)) == 2
        """)
        self.assertEqual([o["reason"] for o in corpus["extraction"]["omitted"]], ["not-exported-api"])

    def test_failed_expectations_require_qualification(self):
        with patch.dict(unit.QUALIFIED, {"sympy.core.tests.test_fixture": {7}}):
            corpus = self.extract("""
                @XFAIL
                def test_assumptions():
                    assert (Symbol("x", integer=True)*Symbol("x", integer=True)**2).is_integer is True
                    assert ask(Q.positive(acos(Symbol("x"))), Q.zero(Symbol("x"))) is True
                    assert Integer(1) == 2
            """)
        self.assertEqual([(c["expected"], c.get("referenceFailed", False)) for c in corpus["cases"]],
                         [("True", False), ("True", True)])
        self.assertEqual(corpus["extraction"]["reasons"], {"reference-assertion-failed": 1})

    def test_marked_parameter_rows_and_callback_state(self):
        corpus = self.extract("""
            import pytest
            @pytest.mark.parametrize("value", [
                pytest.param(1, marks=pytest.mark.xfail),
                pytest.param(2, marks=pytest.mark.xfail(False)),
                pytest.param(3, marks=pytest.mark.xfail(run=False)),
                pytest.param(4, marks=[pytest.mark.xfail, pytest.mark.tooslow])
            ])
            def test_rows(value):
                assert Integer(value) == value
            @slow
            def test_callback():
                values = []
                def visit(x):
                    values.append(x)
                    return x
                assert Matrix([[1, 2]]).applyfunc(visit) == Matrix([[1, 2]])
                assert len(values) == 2
            @slow
            def test_custom():
                class Positive(Symbol):
                    is_positive = True
                assert simplify(Positive("x")) == Positive("x")
        """)
        audit = corpus["extraction"]
        self.assertEqual(audit["xfailCases"], 1)
        self.assertEqual(audit["referenceFailures"], 0)
        self.assertEqual([c.get("xfail", False) for c in corpus["cases"] if c["test"] == "test_rows"], [True, False])
        self.assertEqual(audit["testStatuses"]["marked-tooslow"], 1)
        self.assertEqual(audit["testStatuses"]["marked-xfail-no-run"], 1)
        self.assertTrue(any("Python callback" in o.get("detail", "") for o in audit["omitted"]))
        self.assertFalse(any(c["test"] == "test_custom" for c in corpus["cases"]))

    def test_marked_projection_uses_the_bound_solver_call(self):
        corpus = self.extract("""
            @slow
            def test_system():
                x = Symbol("x")
                roots = solve(x**2 - 1, x)
                assert roots[0] == -1
        """)
        case, = corpus["cases"]
        self.assertEqual((case["fn"], case["expected"]), ("solve", "-1"))
        self.assertEqual([s["fn"] for s in case["resultOperations"]], [".__getitem__"])

    def test_projection_of_unpacked_approximation_keeps_precision(self):
        corpus = self.extract("""
            @slow
            def test_roots():
                x = Symbol("x")
                re, im = rootof(x**3 + x + 3, 1).evalf(n=20).as_real_imag()
                assert re.epsilon_eq(Float("0.60670583138111481707"))
        """)
        case, = corpus["cases"]
        self.assertEqual(case["fn"], "rootof")
        self.assertTrue(case["slow"])
        steps = case["resultOperations"]
        self.assertEqual([s["fn"] for s in steps], [".evalf", ".as_real_imag", ".epsilon_eq"])
        self.assertEqual(steps[0]["kwargs"]["n"]["p"], "20")
        self.assertEqual(steps[-1]["pick"], 0)

    def test_coset_mutations_apply_to_the_enumerated_group(self):
        corpus = self.extract("""
            from sympy.combinatorics.coset_table import coset_enumeration_c
            from sympy.combinatorics.free_groups import free_group
            from sympy.combinatorics.fp_groups import FpGroup
            @slow
            def test_coset_enumeration():
                F, x, y = free_group("x,y")
                G = FpGroup(F, [x**3, y**3, x**-1*y**-1*x*y])
                C_c = coset_enumeration_c(G, [x])
                C_c.compress()
                C_c.standardize()
                assert C_c.table == [[0, 0, 1, 2], [1, 1, 2, 0], [2, 2, 0, 1]]
        """)
        case, = corpus["cases"]
        self.assertEqual(case["fn"], "coset_enumeration_c")
        self.assertEqual(case["cosetResult"], "table")
        self.assertEqual(case["cosetSteps"], ["compress", "standardize"])
        self.assertNotIn("self", case)

    def test_optional_imports_reached_indirectly_are_blocked(self):
        corpus = self.extract('''
            def dependency():
                return __import__('num' + 'py')
            def test_dependency():
                dependency()
                assert Integer(1) == 1
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'optional-dependency': 1})
        self.assertEqual(corpus['extraction']['reasons'], {'optional-dependency': 1})

    def test_iterator_inputs_are_not_consumed_by_capture(self):
        corpus = self.extract('''
            def test_iterators():
                assert Tuple.fromiter(x for x in range(3)) == Tuple(0, 1, 2)
                x, y = symbols('x y')
                assert x.subs(reversed([(x, y)])) == y
                matrix = Matrix([x, y]).subs(zip((x, y), (1, 2)))
                assert matrix == Matrix([1, 2])
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})
        self.assertEqual(corpus['extraction']['reasons'], {})
        fromiter, subs, matrix = corpus['cases']
        self.assertEqual((matrix['fn'], matrix['self']['t']), ('.subs', 'Matrix'))
        self.assertEqual(len(matrix['args'][0]['items']), 2)
        self.assertEqual((fromiter['fn'], subs['fn']), ('.fromiter', '.subs'))
        self.assertEqual([x['p'] for x in fromiter['args'][0]['items']], ['0', '1', '2'])
        self.assertTrue(subs['args'][0]['list'])
        self.assertEqual([x['name'] for x in subs['args'][0]['items'][0]['items']], ['x', 'y'])

    def test_iterators_are_observed_once_at_their_current_position(self):
        corpus = self.extract('''
            from itertools import count
            from sympy.functions.combinatorial.numbers import nD
            def test_inputs():
                visits = []
                def items():
                    for i in range(4):
                        visits.append(i)
                        yield i
                it = items()
                next(it)
                alias = Tuple.fromiter(it)
                assert alias == Tuple(1, 2, 3)
                assert visits == [0, 1, 2, 3]
                assert nD(m=(i for i in range(4))) == 3
                never = count()
                assert next(never) == 0
                assert next(never) == 1
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})
        observed, count = corpus['cases']
        self.assertEqual([x['p'] for x in observed['args'][0]['items']], ['1', '2', '3'])
        self.assertEqual([x['p'] for x in count['kwargs']['m']['items']], ['0', '1', '2', '3'])
        # next() of an iterator a non-public call produced reports that producer
        self.assertEqual(corpus['extraction']['details']['not-exported-api'], {'itertools.count: a generated or Python callable': 2})

    def test_take_records_only_requested_items_and_keeps_the_live_cursor(self):
        corpus = self.extract('''
            from itertools import count
            from sympy.utilities.iterables import take
            def test_take():
                stream = count(7)
                assert take(stream, 2) == [7, 8]
                assert take(stream, 0) == []
                assert take(stream, 1) == [9]
                assert take(iter([3]), 2) == [3]
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})
        trees = [c['args'][0] for c in corpus['cases']]
        self.assertEqual([t['t'] for t in trees], ['Iterator'] * 4)
        self.assertEqual([[v['p'] for v in t['items']] for t in trees], [['7', '8'], [], ['9'], ['3']])
        self.assertEqual([t.get('prefix', False) for t in trees], [True, True, True, False])

    def test_short_circuit_clause_lookup_preserves_the_unread_tail(self):
        corpus = self.extract('''
            from sympy.logic.algorithms.dpll import find_unit_clause_int_repr
            def test_clauses():
                clauses = map(set, [[2, 3], [-1], [4]])
                assert find_unit_clause_int_repr(clauses, {}) == (1, False)
                assert next(clauses) == {4}
        ''')
        case, = corpus['cases']
        stream = case['args'][0]
        self.assertTrue(stream['prefix'])
        self.assertEqual(len(stream['items']), 2)
        self.assertEqual(stream['items'][1], unit.extract.ser({-1}))
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})

    def test_public_call_projections_and_local_bindings(self):
        corpus = self.extract('''
            def test_projections():
                source = divisors(12, generator=True)
                assert len(list(source)) == 6
                values = list(divisors(10, generator=True))
                intermediate = values
                saved = intermediate
                assert len(saved) == 4
                assert saved == [1, 2, 5, 10]
                values.pop()
                assert saved == [1, 2, 5]
                assert set(divisors(9, generator=True)) == {1, 3, 9}
                x = Symbol('x')
                assert isinstance(expand((x + 1)**2), Add)
                assert not isinstance(x, Integer)
                assert isinstance(x.name, str)
                assert str(pi) == 'pi'
                assert (1, 2) == Tuple(1, 2)
                def f():
                    return 1
                assert f() == 1
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})
        self.assertEqual([(c['fn'], c.get('post')) for c in corpus['cases']], [
            ('divisors', 'iterated-length'), ('divisors', 'iterated-length'), ('divisors', 'list'),
            ('divisors', 'set'), ('expand', 'isinstance:Add'), ('Symbol', 'isinstance:Integer'),
            ('sstr', None), ('Tuple', None)])
        self.assertEqual(corpus['extraction']['details']['non-call-expression'], {'changed-value': 1})
        self.assertEqual(corpus['extraction']['details']['python-runtime-api'], {'type-introspection': 1})

    def test_membership_of_public_printer_output(self):
        corpus = self.extract('''
            def test_text():
                x = Symbol("x")
                assert latex(x) in ["x", "X"]
                rendered = sstr(x + 1)
                assert "x" in rendered
                assert "y" not in rendered
                assert Integer(1) in [0, 1]
        ''')
        choices, substring, missing, ordinary = corpus['cases']
        self.assertEqual((choices['fn'], choices['post'], choices['textOperands']), ('latex', 'one-of-text', ['x', 'X']))
        self.assertEqual((substring['fn'], substring['post'], substring['textOperands']), ('sstr', 'contains-text', ['x']))
        self.assertEqual((missing['op'], missing['textOperands']), ('falsy', ['y']))
        self.assertEqual(ordinary['fn'], '.__contains__')

    def test_nested_unpacking_records_each_component_path(self):
        corpus = self.extract('''
            def test_nested():
                replacements, (expr,) = cse([42])
                assert len(replacements) == 0
                saved = expr
                assert saved == 42
        ''')
        self.assertEqual([(c['fn'], c['pick'], c.get('post')) for c in corpus['cases']],
                         [('cse', 0, 'len'), ('cse', [1, 0], None)])

    def test_assignment_expression_preserves_producer_and_reassignment(self):
        corpus = self.extract('''
            def test_walrus():
                assert (pair := Tuple(1, 2)) == (1, 2)
                assert len(pair) == 2
                n = len(pair)
                n = 2
                assert n == 2
        ''')
        self.assertEqual([(c['fn'], c.get('post')) for c in corpus['cases']], [('Tuple', None), ('Tuple', 'len')])
        self.assertEqual(corpus['extraction']['details'], {'non-call-expression': {'unbound-name:call+literal': 1}})

    def test_iterators_yielding_mutable_or_nested_iterators(self):
        corpus = self.extract('''
            def test_mutated():
                x = Symbol('x')
                def replacements():
                    item = [x, 1]
                    yield item
                    item[1] = 2
                    yield item
                assert x.subs(replacements()) == 1
                child = iter([2])
                assert next(iter([child])) is child
                assert next(child) == 2
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})
        self.assertEqual(corpus['extraction']['details']['stateful-iterator-input'],
                         {'changed-iterator-item:.subs': 1, 'builtin:iter': 1})

    def test_projection_evaluation_order_and_shadowing(self):
        corpus = self.extract('''
            def test_shadowed():
                def list(value):
                    return 7
                assert list(Tuple(1, 2)) == 7
            def test_order():
                it = divisors(6, generator=True)
                assert len(list(it)) == 4 + len(list(it))
            def test_advanced():
                it = divisors(6, generator=True)
                next(it)
                assert list(it) == [2, 3, 6]
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 3})
        self.assertEqual(corpus['extraction']['details'], {
            'stateful-iterator-input': {'iterator-position': 1}, 'non-call-expression': {'shadowed-builtin': 1}})
        self.assertEqual(corpus['cases'][0]['post'], 'iterated-length')

    def test_partial_and_oversize_streams_keep_original_execution(self):
        with patch.object(unit.extract, 'MAX_RANGE_ITEMS', 2):
            corpus = self.extract('''
                def test_public_calls():
                    x = Symbol('x')
                    pairs = iter([1, (x, 2)])
                    raises(TypeError, lambda: x.subs(pairs))
                    assert next(pairs) == (x, 2)
                    assert Tuple.fromiter(iter(range(3))) == (0, 1, 2)
                    f = Function('f')
                    assert f(x).diff(x) == Derivative(f(x), x)
            ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 1})
        self.assertEqual([c['fn'] for c in corpus['cases']], ['.diff'])
        self.assertEqual(corpus['extraction']['details']['stateful-iterator-input'],
                         {'partially-consumed:.subs': 1, 'unrecordable-item:.fromiter': 1})

    def test_generator_exception_during_projection(self):
        corpus = self.extract('''
            from sympy.polys.monomials import itermonomials
            def test_monomials():
                raises(ValueError, lambda: set(itermonomials([], -1)))
                with raises(ValueError):
                    list(itermonomials([], -1))
                raises(TypeError, lambda: list(Integer(1)))
        ''')
        self.assertEqual([(c['fn'], c['post'], c['raises']) for c in corpus['cases']],
                         [('itermonomials', 'set', 'ValueError'), ('itermonomials', 'list', 'ValueError')])
        self.assertEqual(corpus['extraction']['details'], {'python-runtime-api': {'collection-conversion': 1}})

    def test_unmeasured_expression_details_and_repeated_sites(self):
        corpus = self.extract('''
            def test_python():
                for value in [1, 2, 3]:
                    assert value == value
                assert [i for i in range(2)] == [0, 1]
                assert [1].count(1) == 1
                assert Symbol('x')
        ''')
        details = {'non-call-expression': {'unbound-name:loop': 3, 'ListComp': 1},
                   'python-runtime-api': {'receiver:list.count': 1, 'default-object-truth': 1}}
        self.assertEqual(corpus['extraction']['details'], details)
        self.assertEqual(corpus['extraction']['categories']['core']['details'], details)

    def test_deprecated_matrix_inputs_are_omitted(self):
        corpus = self.extract('''
            from sympy.testing.pytest import warns_deprecated_sympy
            from sympy.matrices.normalforms import invariant_factors
            def test_deprecated():
                x = Symbol('x')
                with warns_deprecated_sympy():
                    m = Matrix([[Poly(x), Poly(1, x)]])
                assert invariant_factors(m, domain=QQ[x]) == (1,)
                n = Matrix([[2, 4]])
                setattr(n, 'ring', ZZ)
                assert invariant_factors(n) == (2,)
                assert invariant_factors(Matrix([[2, 4]])) == (2,)
        ''')
        # Poly entries of a matrix over the polynomial domain are the entries' expressions over that domain
        self.assertEqual(corpus['extraction']['reasons'], {'deprecated-api': 1})
        self.assertEqual([c['fn'] for c in corpus['cases']], ['invariant_factors', 'invariant_factors'])
        self.assertEqual([e['t'] for e in corpus['cases'][0]['args'][0]['rows'][0]], ['Symbol', 'Rational'])

    def test_nonfinite_inputs_are_valid_json_and_warnings_keep_their_call_site(self):
        corpus = self.extract('''
            from sympy.testing.pytest import warns_deprecated_sympy
            def test_nonfinite():
                assert sympify(float('inf')) == oo
            def test_warning():
                x = Symbol('x')
                with warns_deprecated_sympy():
                    assert x.expr_free_symbols == {x}
        ''')
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 2})
        self.assertEqual(corpus['cases'][0]['args'][0]['v'], 'Infinity')
        json.dumps(corpus, allow_nan=False)

    def test_parametrization_runs_every_row_and_preserves_skip_marks(self):
        corpus = self.extract('''
            import pytest
            @pytest.mark.parametrize('i', [1, 2, pytest.param(3, marks=pytest.mark.skip)])
            @pytest.mark.parametrize('j', [4, 5])
            def test_parameters(i, j):
                assert Integer(i) + j == i + j
        ''')
        self.assertEqual(len(corpus['cases']), 4)
        self.assertEqual(corpus['extraction']['testStatuses'], {'completed': 4, 'marked-skip': 2})

    def test_private_unserializable_and_failed_references(self):
        corpus = self.extract('''
            def test_private():
                assert Symbol('x')._hashable_content() == ('x', ('commutative', True))
            def test_bad_input():
                assert sympify(object(), strict=False) is None
            def test_bad_reference():
                assert Integer(1) == 2
            def test_cant_sympify():
                from sympy.core.sympify import CantSympify
                class no(float, CantSympify):
                    pass
                raises(SympifyError, lambda: sympify(no(1.2)))
        ''')
        self.assertEqual(len(corpus['cases']), 0)
        self.assertGreater(corpus['extraction']['examined'], 0)
        reasons = corpus['extraction']['reasons']
        self.assertEqual(sum(count for reason, count in reasons.items() if reason.startswith('Python test class ') and 'no' in reason), 1)
        # the records cross process boundaries during a full extraction
        import pickle
        pickle.dumps(corpus)

    def test_hash_seed_and_version_are_required(self):
        with patch.object(unit.sympy, '__version__', '0'):
            with self.assertRaisesRegex(RuntimeError, 'pinned'):
                unit.main('unused')
        with patch.dict(os.environ, {'PYTHONHASHSEED': '1'}):
            with self.assertRaisesRegex(RuntimeError, 'PYTHONHASHSEED'):
                unit.main('unused')

    def test_repeat_extraction_is_identical(self):
        source = '''
            def test_deterministic():
                assert Integer(2) == 2
                assert Symbol('x').is_real is None
                assert Dummy().dummy_index != 0
            def test_unseeded_generator():
                m = randMatrix(3)
                assert m.det() != Rational(1, 2)
        '''
        first = self.extract(source)
        self.assertEqual(first, self.extract(source))
        self.assertEqual(sum(c['fn'] == '.det' for c in first['cases']), 1)

    def test_comprehension_assertions_check_each_element(self):
        corpus = self.extract("""
            from sympy.polys.densebasic import dup_degree, ninf
            def test_elements():
                x, y = symbols('x y')
                i = 7
                assert [fibonacci(n) for n in range(3)] == [0, 1, 1]
                assert [binomial(n, k) for n in range(2) for k in range(n + 1)] == [1, 1, 1]
                assert all(diff(f(x), x) == g(x) for f, g in ((sin, cos), (exp, exp)))
                assert not any(i.is_Integer for i in (x, S.Half))
                assert [n for n in range(6) if isprime(n)] == [2, 3, 5]
                assert all(isprime(n) for n in [])
                assert i == 7
                assert dup_degree([]) is ninf
                raises(TypeError, lambda: -S.true)
        """)
        self.assertEqual(corpus["extraction"]["testStatuses"], {"completed": 1})
        cases = corpus["cases"]
        rows = [(c["line"], c["fn"], c["op"], c["expected"]) for c in cases if c["line"] < 16]
        self.assertEqual(rows, [
            (8, "fibonacci", "==", "0"), (8, "fibonacci", "==", "1"), (8, "fibonacci", "==", "1"),
            (9, "binomial", "==", "1"), (9, "binomial", "==", "1"), (9, "binomial", "==", "1"),
            (10, "diff", "==", "cos(x)"), (10, "diff", "==", "exp(x)"),
            (11, ".is_Integer", "falsy", "False"), (11, ".is_Integer", "falsy", "False"),
            *[(12, "isprime", "truthy" if n in (2, 3, 5) else "falsy", str(n in (2, 3, 5))) for n in range(6)],
            (15, "dup_degree", "==", "-inf")])
        self.assertEqual([[a.get("p") for a in c["args"]] for c in cases if c["line"] == 9], [["0", "0"], ["1", "0"], ["1", "1"]])
        self.assertEqual([c["fn"] for c in cases if c["line"] == 16], [".__neg__"])
        self.assertEqual(corpus["extraction"]["details"]["unsupported-assertion"], {"comprehension over no items: all() of an empty iterable holds for any element check, so the assertion"
                          " verifies only that producing the items does not raise": 1})
        self.assertNotIn(14, [c["line"] for c in cases])

    def test_comprehension_limits_and_mismatches_are_omitted(self):
        with patch.object(unit, "MAX_COMPREHENSION_ITEMS", 2):
            corpus = self.extract("""
                def test_limits():
                    assert [fibonacci(n) for n in range(3)] == [0, 1, 1]
                    assert all(isprime(n) for n in (2, 3))
            """)
        self.assertEqual(corpus["extraction"]["details"]["unsupported-assertion"], {"comprehension over more than 2 items": 1})
        self.assertEqual([c["line"] for c in corpus["cases"]], [6, 6])
        events, _, _ = unit.execute_source(
            "from sympy import *\nall = lambda xs: True\ndef test_shadowed():\n assert all(isprime(n) for n in (4,))\n",
            "sympy.core.tests.test_fixture", "core", "test_fixture.py")
        self.assertEqual([(e["reason"], e["detail"]) for e in events], [("non-call-expression", "shadowed-builtin")])

    def test_pseudoprime_sweeps_are_integer_bitmaps(self):
        with patch.object(unit, "MAX_COMPREHENSION_ITEMS", 5):
            corpus = self.extract("""
                from sympy.ntheory.primetest import mr, is_extra_strong_lucas_prp
                def test_sweep():
                    odd = [n for n in range(1, 3000) if n % 2 and not isprime(n)]
                    assert [n for n in odd if mr(n, [2])] == [2047]
                    assert not any(mr(n, [5, 7]) for n in odd[:40])
                    assert [n for n in odd if is_extra_strong_lucas_prp(n)] == [989]
            """)
        rows = sorted((c["line"], c["fn"], c["expected"], c["integerInputs"]["position"]) for c in corpus["cases"])
        self.assertEqual(rows, [(7, "mr", "False", 0), (7, "mr", "True", 0), (8, "mr", "False", 0),
                                (9, "is_extra_strong_lucas_prp", "False", 0), (9, "is_extra_strong_lucas_prp", "True", 0)])
        sweep = next(c for c in corpus["cases"] if c["line"] == 7 and c["expected"] == "True")
        bits = base64.b64decode(sweep["integerInputs"]["bits"])
        self.assertEqual([i for i in range(len(bits) * 8) if bits[i // 8] >> (i % 8) & 1], [2047])
        self.assertEqual(sweep["args"][1], {"t": "Tuple", "items": [{"t": "Rational", "p": "2", "q": "1", "py": True}], "list": True})
        self.assertNotIn("unsupported-assertion", corpus["extraction"]["reasons"])

    def test_empty_map_comprehension_is_an_empty_list_of_the_iterable(self):
        corpus = self.extract("""
            from sympy.utilities.iterables import multiset_combinations
            def test_empty():
                assert [''.join(i) for i in multiset_combinations('aab', 5)] == []
        """)
        self.assertEqual([(c["fn"], c.get("post"), c["expected"]) for c in corpus["cases"]], [("multiset_combinations", "list", "[]")])

    def test_raises_as_value_and_cached_identity(self):
        corpus = self.extract("""
            def test_forms():
                x = Symbol('x')
                assert raises(TypeError, lambda: I < 1)
                assert count_ops(x) is not S.Zero
                n = Symbol("n", integer=True, positive=True)
                assert harmonic(oo, 1 + n) is zeta(1 + n)
                from sympy.polys.agca.extensions import FiniteExtension
                A = FiniteExtension(Poly(x**2 + 1, x))
                i = A.generator
                assert i.parent() is A
        """)
        rows = [(c["line"], c["op"], c.get("raises"), c.get("singleton")) for c in corpus["cases"]]
        self.assertEqual(rows, [(6, "is", "TypeError", None), (7, "is not", None, "Zero"), (9, "==", None, None),
                                (13, "is", None, None)])
        # i.parent() is A: A.generator replayed, then parent() of its result against the replayed A
        parent = corpus["cases"][3]
        self.assertEqual((parent["fn"], parent["resultOperations"], parent["identityPath"]),
                         (".generator", [{"fn": ".parent", "args": [], "kwargs": {}}], {"root": "self", "path": []}))

    def test_lambdified_tolerance_bounds(self):
        corpus = self.extract("""
            def test_bounds():
                x = Symbol('x')
                f = lambdify(x, sin(x), 'math')
                assert -1e-15 < f(0.2) - 0.19866933079506122 < 1e-15
                g = lambdify(x, sin(x), 'sympy')
                assert -1e-15 < g(Rational(1, 5)).evalf() - Float('0.19866933079506122') < 1e-15
        """)
        lambdified = [c for c in corpus["cases"] if c["fn"] == "lambdify_at"]
        self.assertEqual([(c["line"], c["lambdified"]["values"], c["lambdified"]["tolerance"]) for c in lambdified], [(7, [0.2], 1e-15)])
        self.assertEqual(corpus["extraction"]["details"]["unsupported-assertion"], {"computed-tolerance-bounds": 1})

    def test_raising_statements_name_their_python_protocol(self):
        corpus = self.extract("""
            def test_statements():
                with raises(AttributeError):
                    S.true.is_real = 1
                with raises(ImportError):
                    from sympy import Pi
        """)
        self.assertEqual(corpus["extraction"]["details"]["unsupported-raises"], {
            unit.RAISING_STATEMENTS["assignment:Attribute"]: 1, unit.RAISING_STATEMENTS["ImportFrom"]: 1})

    def test_non_finite_lambdified_inputs_are_json_safe(self):
        corpus = self.extract("""
            def test_inf():
                x = Symbol('x')
                f = lambdify(x, Piecewise((7.0, x > 0), (3.0, True)), 'math')
                assert f(float('inf')) == 7.0
        """)
        self.assertNotIn("serialization-error", corpus["extraction"]["reasons"])
        self.assertEqual([c["args"][-1] for c in corpus["cases"] if c["line"] == 7],
                         [{"t": "Tuple", "items": [{"t": "Float", "v": "Infinity", "py": True}]}])

    def test_comprehension_items_are_drawn_one_at_a_time(self):
        corpus = self.extract("""
            def reused():
                item = [0]
                for k in range(3):
                    item[0] = k
                    yield item
            def test_lazy():
                assert [factorial(i[0]) for i in reused()] == [1, 1, 2]
                assert [fibonacci(n) for n in range(3)] == [0, 1]
        """)
        self.assertEqual([c["expected"] for c in corpus["cases"]], ["1", "1", "2"])
        self.assertEqual(corpus["extraction"]["reasons"], {"reference-assertion-failed": 1})

    def test_literal_operands_float_storage_and_tuples(self):
        corpus = self.extract("""
            def test_operands():
                assert 4 != factorial(3)
                assert (factorial(3), factorial(4)) == (6, 24)
                assert Float(.125, 22)._prec == 76
                a = Float(2)**Float(3)
                assert a._mpf_ == (0, 1, 3, 1)
                assert Integer(3)._prec == -1
        """)
        rows = [(c["fn"], c["op"], c["expected"], [s["fn"] for s in c.get("resultOperations", [])]) for c in corpus["cases"]]
        self.assertEqual(rows, [("factorial", "!=", "4", []), ("factorial", "==", "6", []), ("factorial", "==", "24", []),
                                ("Float", "==", "76", ["._prec"]), (".__pow__", "==", "(0, 1, 3, 1)", ["._mpf_"])])
        self.assertEqual(corpus["extraction"]["details"], {"private-api": {"Integer._prec": 1}})

    def test_selected_tooslow_tests_run_as_slow_ones(self):
        src = ("from sympy import *\nfrom sympy.testing.pytest import tooslow\n"
               "@tooslow\ndef test_run():\n assert factorial(3) == 6\n@tooslow\ndef test_skipped():\n assert factorial(4) == 24\n")
        module = "sympy.core.tests.test_fixture"
        with (patch.object(unit, "TOOSLOW_RUNS", {(module, "test_run")}),
              patch.object(unit, "TOOSLOW_OUTCOMES", {(module, "test_skipped"): "fails its assertion after 2 s"})):
            events, tests, sites = unit.execute_source(src, module, "core", "test_fixture.py")
        self.assertEqual([(e["line"], e.get("slow"), e.get("reason"), e.get("detail")) for e in events], [
            (5, True, None, None), (8, None, "marked-tooslow",
                                   "@tooslow: the upstream suite never runs test_skipped; SymPy 1.14 fails its assertion after 2 s")])

    def test_unbound_name_is_the_expected_value_of_the_call_on_the_right(self):
        corpus = self.extract("""
            def test_reversed():
                x = Symbol('x')
                for n in range(2):
                    row = [binomial(n, k) for k in range(n + 1)]
                    assert row == binomial_coefficients_list(n)
                expected = 3*x**2
                assert expected != diff(x**2, x)
                d = diff(x**2, x)
                assert d == expand(2*x)
                for i in [ImmutableDenseNDimArray([1, 2])]:
                    assert i == ImmutableDenseNDimArray([1, 2])
        """)
        rows = [(c["line"], c["fn"], c["op"], c["expected"]) for c in corpus["cases"]]
        self.assertEqual(rows, [(8, "binomial_coefficients_list", "==", "[1]"), (8, "binomial_coefficients_list", "==", "[1, 1]"),
                                (10, ".__mul__", "!=", "2*x"), (12, "diff", "==", "2*x"), (14, ".__eq__", "truthy", "True")])


class CategoryShardTests(unittest.TestCase):
    def test_pinned_printing_and_parsing_files_have_explicit_scope_decisions(self):
        root = Path(unit.sympy.__file__).parent
        for category in ('printing', 'parsing'):
            for path in (root / category).rglob('test_*.py'):
                self.assertIn(path.relative_to(root).as_posix(), unit.FILE_SCOPE)

    def test_plotting_may_use_numpy_but_not_matplotlib(self):
        source = '''
import numpy as np
from sympy.external import import_module
matplotlib = import_module('matplotlib')

def test_numpy():
    assert np.sqrt(4) == 2

def test_matplotlib():
    if not matplotlib:
        return
    assert matplotlib is not None
'''
        tree = unit.ast.parse(source)
        functions = {n.name: n for n in tree.body if isinstance(n, unit.ast.FunctionDef)}
        for category, numpy_reason in (('plotting', None), ('core', 'optional-dependency')):
            optional = unit.OPTIONAL - unit.ALLOWED_OPTIONAL.get(category, set())
            aliases = unit.optional_aliases(tree, optional)
            self.assertEqual(unit.skip_reason(functions['test_numpy'], aliases, functions, optional=optional), numpy_reason)
            self.assertEqual(unit.skip_reason(functions['test_matplotlib'], aliases, functions, optional=optional), 'optional-dependency')

    def test_discovery_includes_nested_areas_and_excludes_mixed_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            names = ["polys/tests/test_z.py", "polys/agca/tests/test_a.py",
                     "tensor/array/expressions/tests/test_array.py", "solvers/ode/tests/test_ode.py",
                     "strategies/branch/tests/test_core.py", "functions/special/tests/test_gamma.py",
                     "printing/tests/test_str.py", "printing/pretty/tests/test_pretty.py",
                     "printing/tests/test_c.py", "parsing/tests/test_latex.py",
                     "parsing/tests/test_mathematica.py", "parsing/tests/test_sympy_parser.py",
                     "stats/sampling/tests/test_sample.py", "utilities/_compilation/tests/test_build.py",
                     "categories/tests/test_drawing.py", "physics/tests/test_units.py",
                     "multipledispatch/tests/test_core.py"]
            for name in names:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.touch()
            included, excluded = unit.discover(root)
            self.assertEqual([p.relative_to(root).as_posix() for p in included['polys']], names[:2])
            self.assertEqual(len(included['printing']), 2)
            self.assertEqual(len(included['parsing']), 3)
            self.assertEqual(len(included['categories']), 1)
            self.assertEqual(len(excluded), 5)
            self.assertEqual(sum(map(len, included.values())) + len(excluded), len(names))
            self.assertTrue(all(e['reason'] for e in excluded))

    def test_audit_uses_top_level_category_and_includes_empty_areas(self):
        events = [{"category": "tensor", "module": "sympy.tensor.array.tests.test_x", "reason": "non-call-expression"}]
        corpus = unit.corpus_from_events(events, [], 1, ['tensor', 'unify'])
        self.assertEqual(set(corpus['extraction']['categories']), {'tensor', 'unify'})
        self.assertEqual(corpus['extraction']['categories']['tensor']['examined'], 1)
        self.assertEqual(corpus['extraction']['categories']['unify']['examined'], 0)

    def test_a_source_line_keeps_at_most_the_case_limit(self):
        site = {"category": "ntheory", "module": "sympy.ntheory.tests.test_x", "test": "test_loop", "line": 3, "src": "assert f(n) == n"}
        events = [{**site, "args": [n]} for n in range(unit.CASES_PER_SITE + 2)] + [{**site, "line": 4, "args": [0]}]
        corpus = unit.corpus_from_events(events, [], 2, ['ntheory'])
        self.assertEqual(sum(c["line"] == 3 for c in corpus["cases"]), unit.CASES_PER_SITE)
        self.assertEqual(sum(c["line"] == 4 for c in corpus["cases"]), 1)
        limited = [o for o in corpus["extraction"]["omitted"] if o["reason"] == "case-limit"]
        self.assertEqual(len(limited), 2)
        self.assertEqual({o["line"] for o in limited}, {3})

    def test_a_case_larger_than_a_shard_is_omitted(self):
        site = {"category": "matrices", "module": "sympy.matrices.tests.test_x", "test": "test_big", "line": 3, "src": "assert f(a) == a"}
        events = [{**site, "args": ["x" * 40]}, {**site, "args": ["y" * 200]}]
        with patch.object(unit, "MAX_SHARD_BYTES", 200):
            corpus = unit.corpus_from_events(events, [], 1, ['matrices'])
        self.assertEqual([c["args"] for c in corpus["cases"]], [["x" * 40]])
        [omitted] = corpus["extraction"]["omitted"]
        self.assertEqual((omitted["reason"], omitted["line"]), ("case-size-limit", 3))

    def test_shards_round_trip_record_order_ascii_and_byte_boundaries(self):
        cases = [{"category": "sets", "expected": value} for value in ['α', '\ud800', 'x' * 60, 'z']]
        corpus = unit.corpus_from_events(cases, [], 4, ['sets'])
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            summary = unit.write_category(directory, 'sets', corpus, max_bytes=130)
            restored = []
            for shard in summary['shards']:
                path = directory / shard['file']
                self.assertLessEqual(path.stat().st_size, 130)
                text = path.read_text(encoding='ascii')
                restored.extend(json.loads(text))
                self.assertEqual(len(text.splitlines()), shard['cases'] + 2)
            self.assertEqual(restored, cases)
            self.assertEqual(summary['cases'], len(cases))
            self.assertEqual(json.loads((directory / summary['auditFile']).read_text()), {'omitted': [], 'tests': []})
            with self.assertRaisesRegex(ValueError, 'Single sets case'):
                unit.write_category(directory, 'sets', corpus, max_bytes=20)

    def test_nonfinite_json_is_rejected_and_other_category_files_are_retained(self):
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            retained = directory / 'core.json'
            retained.write_bytes(b'[1]\n')
            corpus = unit.corpus_from_events([], [], 0, ['sets'])
            unit.write_category(directory, 'sets', corpus)
            self.assertEqual(retained.read_bytes(), b'[1]\n')
            self.assertEqual(json.loads((directory / 'sets.json').read_text()), [])
            with self.assertRaises(ValueError):
                unit.json_line({'bad': float('nan')})

    def test_legacy_migration_keeps_cases_and_omissions_without_execution(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path = root / 'core/tests/test_legacy.py'
            path.parent.mkdir(parents=True)
            path.write_text('def test_legacy():\n    assert Integer(1) == 1\n')
            case = {'module': 'sympy.core.tests.test_legacy', 'category': 'core', 'test': 'test_legacy',
                    'line': 2, 'src': 'assert Integer(1) == 1', 'fn': 'Integer', 'args': [],
                    'kwargs': {}, 'expected': '1', 'op': '=='}
            tests = [{'module': case['module'], 'test': case['test'], 'status': 'completed'}]
            baseline = root / 'baseline.json'
            baseline.write_text(json.dumps(unit.corpus_from_events([case], tests, 1)))
            with patch.object(unit.sympy, '__file__', str(root / '__init__.py')), patch.object(unit, 'execute_source') as execute:
                corpus = unit.extract_category('core', [path], 1, baseline)
            execute.assert_not_called()
            self.assertEqual(corpus['cases'], [case])
            self.assertEqual(list(corpus['cases'][0]), list(case))
            self.assertEqual(corpus['extraction']['sourceSites'], 1)
            self.assertEqual(corpus['extraction']['sourceLines'], 1)
            self.assertEqual(corpus['extraction']['retainedModules'], 1)

    def test_a_case_with_a_non_finite_float_is_omitted(self):
        event = {'module': 'sympy.core.tests.test_fixture', 'category': 'core', 'test': 'test_f', 'line': 2,
                 'src': 'assert f(x) == oo', 'fn': 'f', 'args': [], 'kwargs': {}, 'expected': 'oo', 'reference': float('inf')}
        corpus = unit.corpus_from_events([event], [], 1)
        self.assertEqual(corpus['cases'], [])
        self.assertEqual([(o['reason'], o['detail']) for o in corpus['extraction']['omitted']], [('serialization-error', 'non-finite float')])

    def test_source_lines_count_the_lines_of_assertion_sites(self):
        source = 'def test_f():\n    assert 1 == 1; assert 2 == 2\n    assert 3 == 3\n'
        self.assertEqual(unit.source_line_count(source), 2)

    def test_repeated_omissions_are_losslessly_compacted_and_repacking_is_idempotent(self):
        event = {'module': 'sympy.ntheory.tests.test_digits', 'category': 'ntheory',
                 'line': 1, 'src': 'assert f(n) == n', 'reason': 'duplicate'}
        corpus = unit.corpus_from_events([event, event, event], [], 1, ['ntheory'])
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            summary = unit.write_category(directory, 'ntheory', corpus)
            path = directory / summary['auditFile']
            audit = json.loads(path.read_text())
            self.assertEqual(audit['omitted'], [{**event, 'count': 3}])
            self.assertEqual(summary['examined'], 3)
            (directory / 'index.json').write_text(json.dumps({'categories': {'ntheory': summary}}))
            before = path.read_bytes()
            cases = (directory / 'ntheory.json').read_bytes()
            unit.compact_audits(directory, ['ntheory'])
            self.assertEqual(path.read_bytes(), before)
            self.assertEqual((directory / 'ntheory.json').read_bytes(), cases)

    def test_codegen_measures_only_the_c_math_functions(self):
        self.assertIn('codegen', unit.CATEGORIES)
        self.assertTrue(unit.file_scope(Path('codegen/tests/test_cfunctions.py'))[0])
        for name in ('codegen/tests/test_ast.py', 'codegen/tests/test_rewriting.py', 'codegen/tests/test_approximations.py'):
            keep, reason = unit.file_scope(Path(name))
            self.assertFalse(keep)
            self.assertEqual(reason, unit.EXCLUDED_AREAS['codegen'])

    def test_diffgeom_is_a_regular_base_category(self):
        self.assertIn('diffgeom', unit.CATEGORIES)
        self.assertNotIn('diffgeom', unit.EXCLUDED_AREAS)
        self.assertTrue(unit.file_scope(Path('diffgeom/tests/test_diffgeom.py'))[0])
        source = """
from sympy.diffgeom import Differential
from sympy.diffgeom.rn import R2

def test_field():
    assert R2.e_x(R2.x) == 1
    assert Differential(R2.x).rcall(R2.e_x) == 1
"""
        events, tests, sites = unit.execute_source(
            source, 'sympy.diffgeom.tests.test_fixture', 'diffgeom', 'test_fixture.py')
        corpus = unit.corpus_from_events(events, tests, sites, ['diffgeom'])
        self.assertEqual(len(corpus['cases']), 2)
        self.assertTrue(all(c['category'] == 'diffgeom' for c in corpus['cases']))
        self.assertTrue(all(c['self']['t'] == 'Diffgeom' for c in corpus['cases']))

    def test_unknown_categories_are_rejected(self):
        with patch.dict(os.environ, {'PYTHONHASHSEED': '0'}):
            with self.assertRaisesRegex(ValueError, 'Unknown categories'):
                unit.main('unused', only=['calculus,typo'])


class PublicCounterpartTests(unittest.TestCase):
    extract = UnitTestExtractorTests.extract
    def run_module(self, source, module="sympy.core.tests.test_fixture", category="core"):
        source = "from sympy import *\nfrom sympy.testing.pytest import raises\n" + textwrap.dedent(source)
        filename = "/fixture/" + module.replace(".", "/") + ".py"
        linecache.cache[filename] = (len(source), None, source.splitlines(True), filename)
        try:
            events, _, _ = unit.execute_source(source, module, category, filename, 20)
        finally:
            linecache.cache.pop(filename, None)
        return events

    def test_a_renamed_public_function_keeps_its_public_name(self):
        import sympy.physics.quantum  # an earlier module renamed adjoint.__name__ to Dagger
        events = self.run_module("""
            def test_adjoint():
                x = Symbol("x", commutative=False)
                assert adjoint(x + 1) == adjoint(x) + 1
                adjoint.__name__ = "Dagger"
                assert adjoint(x) == adjoint(x)
        """)
        first, renamed = events
        self.assertEqual((first["fn"], first["expected"]), ("adjoint", "1 + adjoint(x)"))
        self.assertEqual(renamed["fn"], "adjoint")
        sympy.adjoint.__name__ = "adjoint"

    def test_abs_bounded_by_a_tolerance_is_not_the_public_abs(self):
        self.assertTrue(unit.tolerance_check("assert abs(f(x) - 1) < 1e-10"))
        self.assertFalse(unit.tolerance_check("assert abs(x) == Abs(x)"))
        self.assertFalse(unit.tolerance_check("assert (x"))

    def test_closed_form_gamma_helpers_replay_with_their_arguments(self):
        events = self.run_module("""
            def test_polygamma():
                def t(m, n):
                    x = S(m)/n
                    r = polygamma(0, x)
                    if r.has(polygamma):
                        return False
                    return abs(polygamma(0, x.n()).n() - r.n()).n() < 1e-10
                assert t(1, 2)
        """, "sympy.functions.special.tests.test_gamma_functions", "functions")
        case, = events
        self.assertEqual((case["fn"], [a["p"] for a in case["args"]]), ("polygamma_closed_form", ["1", "2"]))

    def test_the_serializer_leaves_the_quantum_module_unimported(self):
        import subprocess
        script = ("import sys; sys.path.insert(0, 'tools/sympy-reference'); import extract_doctest as e, sympy; "
                  "e.ser(sympy.Basic()); print('sympy.physics.quantum' in sys.modules)")
        output = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True, check=True).stdout
        self.assertEqual(output.strip(), "False")

    def test_a_helper_reading_test_symbols_is_its_public_call(self):
        events = self.run_module("""
            s, t = symbols("s t")
            def ILT(g):
                return inverse_laplace_transform(g, s, t)
            def test_ilt():
                assert ILT(1/s) == Heaviside(t)
        """, "sympy.integrals.tests.test_fixture", "integrals")
        case, = events
        self.assertEqual((case["fn"], [a["name"] for a in case["args"][1:]]), ("inverse_laplace_transform", ["s", "t"]))

    def test_divmod_and_abs_are_the_public_operations_only_where_sympy_agrees(self):
        events = self.run_module("""
            def test_numbers():
                assert divmod(S(12), S(8)) == Tuple(1, 4)
                assert divmod(oo, 1) == (S.NaN, S.NaN)
                assert abs(-S(3)) == 3
                assert abs(Matrix([[-1]])) == Matrix([[1]])
        """)
        self.assertEqual(events[0]["fn"], "divmod")
        self.assertEqual(events[1]["reason"], "not-exported-api")
        self.assertTrue(events[1]["detail"].startswith("builtins.divmod: SymPy's divmod"))
        self.assertEqual(events[2]["fn"], "Abs")
        self.assertTrue(events[3]["detail"].startswith("builtins.abs: Python abs() of MutableDenseMatrix"))

    def test_dict_of_a_ring_element_projects_its_producer(self):
        events = self.run_module("""
            from sympy.polys.rings import ring
            R, x, y = ring("x,y", ZZ)
            def test_terms():
                assert dict(x + 3*y) == {(1, 0): 1, (0, 1): 3}
        """, "sympy.polys.tests.test_fixture", "polys")
        case, = events
        self.assertEqual((case["fn"], case["post"]), (".__add__", "dict"))

    def test_a_lambdified_function_is_called_through_lambdify(self):
        events = self.run_module("""
            def test_lambdified():
                x, y = symbols("x y")
                f = lambdify([x, y], x + y, "math")
                assert f(1, 2.5) == 3.5
                g = lambdify((x, (y,)), x + y)
                assert g(1, (2,)) == 3
                h = lambdify(x, x + 1, dummify=False)
                assert h(1) == 2
        """, "sympy.utilities.tests.test_fixture", "utilities")
        case, nested, option = events
        self.assertEqual((case["fn"], case["args"][2]["t"], case["kwargs"]), ("lambdify_call", "Tuple", {"modules": {"t": "Str", "v": "math"}}))
        self.assertEqual((nested["fn"], nested["args"][0]["items"][1]["t"]), ("lambdify_call", "Tuple"))
        self.assertEqual((option["fn"], option["kwargs"]), ("lambdify_call", {"dummify": {"t": "Js", "v": False}}))

    def test_an_inline_lambdify_call_complex_result_and_arity_error_are_replayed(self):
        events = self.run_module("""
            def test_lambdified():
                x, y = symbols("x y")
                assert lambdify((x, y), Min(x, y))(1, 2) == 1
                value = lambdify(x, x + 1)(2)
                assert value == 3
                f = lambdify(x, sqrt(x), "cmath")
                assert f(-1) == 1j
                g = lambdify([], 1)
                raises(TypeError, lambda: g(-1))
                assert g() == 1
                h = lambdify(x, Tuple(x, x))
                assert h(1) == (1, 1)
        """, "sympy.utilities.tests.test_fixture", "utilities")
        inline, assigned, complex_result, arity, nullary, pair = events
        self.assertEqual([e.get("fn") for e in events], ["lambdify_call"] * 6)
        self.assertEqual(inline["args"][1]["t"], "Fn")
        self.assertEqual((complex_result["expected"], complex_result["kwargs"]["modules"]["v"]), ("1j", "cmath"))
        self.assertEqual((arity["raises"], arity["args"][2]["items"][0]["p"]), ("TypeError", "-1"))
        self.assertEqual((pair["args"][1]["t"], pair["expected"]), ("Tuple", "(1, 1)"))

    def test_lambdify_gaps_name_the_precision_the_backend_and_the_callback(self):
        events = self.run_module("""
            import math
            import mpmath
            def test_lambdified():
                x = symbols("x")
                g = lambdify(x, sin(x), "mpmath")
                mpmath.mp.dps = 50
                try:
                    assert g(0) == 0
                finally:
                    mpmath.mp.dps = 15
                h = lambdify(x, sin(x), {"sin": lambda t: 1})
                assert h(5) == 1
                k = lambdify(x, sin(x), math)
                assert k(0) == 0.0
        """, "sympy.utilities.tests.test_fixture", "utilities")
        precision, namespace, module = events
        record = {"fn": "lambdify", "args": [{"t": "Symbol", "name": "x"}, {"t": "Symbol", "name": "x"}, {"t": "Str", "v": "numpy"}], "kwargs": {}}
        self.assertEqual(unit.Capture.lambdify_options(None, record, "f"), {"reason": "optional-dependency", "detail": "numpy lambdify backend"})
        printer = {**record, "args": record["args"][:2], "kwargs": {"printer": {"t": "JsFunc", "name": "P"}}}
        self.assertEqual(unit.Capture.lambdify_options(None, printer, "f")["detail"], "f: symjs has no lambdify options printer")
        self.assertIn("mpmath precision mp.dps 50", precision["detail"])
        self.assertEqual((namespace["fn"], namespace["kwargs"]["modules"]["items"][0][1]["t"]), ("lambdify_call", "JsLambda"))
        self.assertEqual((module["fn"], module["kwargs"]["modules"]), ("lambdify_call", {"t": "Str", "v": "math"}))

    def test_a_bound_result_of_a_lambdified_list_is_checked_by_item(self):
        events = self.run_module("""
            def test_trig():
                x = symbols("x")
                f = lambdify([x], [cos(x), sin(x)], 'math')
                d = f(pi)
                prec = 1e-11
                assert -prec < d[0] + 1 < prec
        """, "sympy.utilities.tests.test_fixture", "utilities")
        case, = events
        self.assertEqual((case["fn"], case["lambdified"]["item"], case["lambdified"]["reference"]), ("lambdify_at", 0, [-1.0, 0.0]))
        self.assertEqual((case["args"][1]["t"], case["args"][2]["items"][0]["name"]), ("Tuple", "pi"))

    def test_fact_logic_terms_are_logic_calls_compared_by_structure(self):
        events = self.run_module("""
            from sympy.core.logic import And, Not, Logic
            def test_logic():
                assert And('a', Not('b')) == And(Not('b'), 'a')
                assert Logic.fromstring('a & b') == And('a', 'b')
                raises(ValueError, lambda: Not(1))
        """)
        term, parsed, error = events
        self.assertEqual((term["fn"], term["expectedOperand"]["t"]), ("Logic.And", "FactLogic"))
        self.assertEqual((parsed["fn"], parsed["args"]), ("Logic.fromstring", [{"t": "Str", "v": "a & b"}]))
        self.assertEqual((error["fn"], error["raises"]), ("Logic.Not", "ValueError"))

    def test_integral_steps_fields_are_read_from_the_replayed_steps(self):
        events = self.run_module("""
            from sympy.integrals.manualintegrate import integral_steps
            def test_steps():
                x = symbols("x")
                assert not integral_steps(sin(x)*exp(x), x).contains_dont_know()
                steps = integral_steps(tan(x), x)
                step = steps.substep.substep
                assert step.integrand == step.constant * step.other
        """, "sympy.integrals.tests.test_fixture", "integrals")
        dont_know, field = events
        self.assertEqual((dont_know["fn"], dont_know["resultOperations"][0]["fn"], dont_know["op"]),
                         ("integral_steps", ".contains_dont_know", "falsy"))
        self.assertEqual([step["fn"] for step in field["resultOperations"]][-1], ".integrand")

    def test_numpy_assertions_on_sampled_series_keep_each_series_and_the_tolerance(self):
        events = self.run_module("""
            import numpy as np
            from sympy.plotting.series import LineOver1DRangeSeries, List2DSeries

            def check(data1, data2):
                for d1, d2 in zip(data1, data2):
                    assert np.allclose(d1, d2)

            def test_sampling():
                x = Symbol("x")
                s1 = LineOver1DRangeSeries(cos(x), (x, -2, 2), adaptive=False, n=10)
                s2 = LineOver1DRangeSeries(cos(x), (x, -2, 2), adaptive=False, n=10, tx=np.rad2deg)
                x1, y1 = s1.get_data()
                x2, y2 = s2.get_data()
                assert np.allclose(x1, np.deg2rad(x2)) and not np.allclose(x1, x2, rtol=0.5)
                assert np.isclose(x1[1] - x1[0], x1[-1] - x1[-2])
                assert np.all(y1 <= 1) and xx.shape == (10,) if (xx := x1) is not None else False
                assert all(not np.isnan(t).any() for t in [y1, y2])
                check(s1.get_data(), LineOver1DRangeSeries(cos(x), (x, -2, 2), adaptive=False, n=10).get_data())
                s3 = LineOver1DRangeSeries(cos(x), (x, -2, 2), adaptive=False, n=10, ty=lambda v: 2 * v)
                x3, y3 = s3.get_data()
                assert np.allclose(y3, 2 * y1)
                u = np.linspace(0, 1, 5)
                xs, ys = List2DSeries(u, u).get_data()
                assert np.allclose(xs, u)
        """, "sympy.plotting.tests.test_series", "plotting")
        both, spacing, walrus, generator, first, second, callback, listed = events
        self.assertEqual(both["fn"], ".get_data")
        self.assertEqual((both["self"]["cls"], both["args"][0]["options"]["tx"]), ("LineOver1DRangeSeries", {"t": "RadiansToDegrees"}))
        closeness, distinct = both["sampleExpr"]["args"]
        self.assertEqual((closeness["op"], closeness["rtol"], closeness["atol"]), ("allclose", 1e-05, 1e-08))
        self.assertEqual(closeness["args"], [{"data": 0, "path": [0]}, {"op": "deg2rad", "args": [{"data": 1, "path": [0]}]}])
        self.assertEqual(distinct["args"][0]["rtol"], 0.5)
        self.assertEqual(spacing["sampleExpr"]["args"][0]["args"][0]["index"], [1])
        self.assertEqual((walrus["reason"], walrus["detail"][:41]), ("python-runtime-api", "Plot series sampling: sampling expression"))
        self.assertEqual([check["op"] for check in generator["sampleExpr"]["args"]], ["bool", "bool"])
        self.assertEqual((first["sampleExpr"]["args"][0]["path"], second["sampleExpr"]["args"][1]["path"]), ([0], [1]))
        self.assertIn("is a Python callable other than numpy.rad2deg", callback["detail"])
        self.assertEqual(listed["sampleExpr"]["args"][1], {"literal": [0.0, 0.25, 0.5, 0.75, 1.0]})

    def test_an_undefined_function_call_is_the_public_function_class(self):
        events = self.run_module("""
            from sympy.utilities.lambdify import implemented_function
            def test_applied():
                x = Symbol("x")
                f = Function("f")
                g = implemented_function(Function("g"), lambda t: t + 1)
                h = Function("h", real=True)
                fx = f(x)
                assert str(fx) == "f(x)"
                assert f(x) != h(x)
                assert str(g(x)) == "g(x)"
                assert str(h(x)) == "h(x)"
        """)
        bound, distinct, implemented, assumed = events
        self.assertEqual((bound["fn"], bound["self"], bound["post"]), (".__call__", {"t": "UFnClass", "name": "f"}, "str"))
        self.assertEqual((distinct["op"], distinct["expectedOperand"]["assume"]["real"]), ("!=", True))
        self.assertEqual(implemented["detail"], "implemented function requires its Python callback")
        self.assertEqual(assumed["detail"], "assumptions of the applied function class")

    def test_can_do_keeps_the_values_of_its_numerical_check(self):
        events = self.run_module("""
            from sympy.core.random import verify_numerically as tn
            from sympy.core.random import random_complex_number as randcplx
            z = Symbol("z")
            def can_do(ap, bq, numerical=True, div=1, lowerplane=False):
                r = hyperexpand(hyper(ap, bq, z))
                if r.has(hyper):
                    return False
                if not numerical:
                    return True
                repl = {}
                for n, ai in enumerate(r.free_symbols - {z}):
                    repl[ai] = randcplx(n)/div
                return tn(hyper(ap, bq, z).subs(repl), r.replace(exp_polar, exp).subs(repl), z)
            def test_expand():
                a = Symbol("a")
                assert can_do([a], [])
                assert can_do([1], [2], numerical=False)
        """, "sympy.simplify.tests.test_hyperexpand", "simplify")
        numeric, exact = events
        self.assertEqual(numeric["fn"], "hyperexpand_numerically")
        self.assertEqual([a["t"] for a in numeric["args"][3:]], ["Tuple", "Add", "Float"])
        self.assertEqual(exact["fn"], "hyperexpanded_without_hyper")

    def test_unrad_check_keeps_the_answer_and_the_test_dummy(self):
        events = self.run_module("""
            from sympy.solvers.solvers import unrad
            def test_unrad1():
                x = Symbol("x")
                s = symbols("s", cls=Dummy)
                def check(rv, ans):
                    if ans[1]:
                        return s_check(rv, ans)
                    return rv[0].expand() in [ans[0].expand(), -ans[0].expand()]
                def s_check(rv, ans):
                    return str(s) == str(s)
                assert check(unrad(sqrt(x) + 1), (x - 1, []))
        """, "sympy.solvers.tests.test_solvers", "solvers")
        case, = events
        self.assertEqual(case["fn"], "unrad")
        step, = case["resultOperations"]
        self.assertEqual((step["fn"], [a["t"] for a in step["args"][0]["items"]]), ("unrad_check", ["Tuple", "Dummy"]))

    def test_iterdicteq_compares_the_generator_of_substitutions(self):
        events = self.run_module("""
            from sympy.unify.usympy import unify
            def iterdicteq(a, b):
                a = tuple(a)
                b = tuple(b)
                return len(a) == len(b) and all(x in b for x in a)
            def test_unify():
                a, b = symbols("a b")
                result = tuple(unify(Basic(S(1), S(2)), Basic(a, b), {}, variables=(a, b)))
                assert iterdicteq(result, [{a: 1, b: 2}])
                assert iterdicteq(unify(Basic(S(1), S(2)), Basic(a, b), {}, variables=(a, b)), [{a: 1, b: 2}])
        """, "sympy.unify.tests.test_sympy", "unify")
        self.assertEqual([(c["fn"], "post" in c, [s["fn"] for s in c["resultOperations"]], "post" in c["resultOperations"][-1])
                          for c in events], [("unify", False, ["same_members"], False)] * 2)

    def test_a_call_under_exp_is_pow_is_omitted(self):
        corpus = self.extract("""
            from sympy.core.parameters import _exp_is_pow
            def test_exp():
                x = Symbol("x")
                with _exp_is_pow(True):
                    assert str(exp(x)) == "E**x"
                assert str(exp(x)) == "exp(x)"
        """)
        self.assertEqual([c["fn"] for c in corpus["cases"]], ["exp"])
        omitted, = corpus["extraction"]["omitted"]
        self.assertIn("_exp_is_pow(True)", omitted["detail"])

    def test_private_witnesses_stand_for_a_site_only_with_the_same_result(self):
        from sympy.solvers.inequalities import _solve_inequality
        from unittest_witnesses import public_call
        x, r = sympy.Symbol("x"), sympy.Symbol("r", real=True)
        self.assertEqual(public_call("_solve_inequality", None, (sympy.Eq(x, 3), x), {}, _solve_inequality)[0], "solve_univariate_inequality")
        omitted = public_call("_solve_inequality", None, (x + 3 < 5, x), {}, _solve_inequality)
        self.assertEqual(omitted["reason"], "private-api")
        self.assertIn("gives x < 2 here", omitted["detail"])
        image = sympy.imageset(x, (x, x), sympy.S.Reals)
        self.assertEqual(public_call("._contains", image, ((1, 2),), {}, None)[:2], (".contains", image))
        self.assertIn("gives None here", public_call("._contains", image, ((1, r),), {}, None)["detail"])



class ReplayStateTests(unittest.TestCase):
    """In-place calls, mutation histories, iterator positions and alternative values."""
    extract = UnitTestExtractorTests.extract

    def test_in_place_dense_functions_read_back_their_arguments(self):
        corpus = self.extract("""
            from sympy.polys.matrices.dense import ddm_iadd, ddm_ilu
            def test_dense():
                a = [[1, 2], [3, 4]]
                ddm_iadd(a, [[5, 6], [7, 8]])
                assert a == [[6, 8], [10, 12]]
                A = [[QQ(0), QQ(2)], [QQ(3), QQ(4)]]
                swaps = ddm_ilu(A)
                assert A == [[QQ(3), QQ(4)], [QQ(0), QQ(2)]]
                assert swaps == [(0, 1)]
        """)
        rows = [(c["line"], c["fn"], c.get("mutatedArgument"), c["args"][0]["items"][0]["items"][0]["p"]) for c in corpus["cases"]]
        self.assertEqual(rows, [(8, "ddm_iadd", 0, "1"), (11, "ddm_ilu", 0, "0"), (12, "ddm_ilu", None, "0")])

    def test_mutations_of_a_bound_value_are_replayed_in_order(self):
        corpus = self.extract("""
            def test_mutation():
                x = Symbol('x')
                M = Matrix([[x, 0], [0, 1]])
                M[0, 1] = 5
                M.row_op(1, lambda r, j: r + j)
                assert M == Matrix([[x, 5], [0, 2]])
                M.row_swap(0, 0)
                L = [1, 2]
                L.append(3)
                assert len(L) == 3
        """)
        case = next(c for c in corpus["cases"] if c["line"] == 9)
        self.assertEqual(case["fn"], "MutableDenseMatrix")
        self.assertEqual([(s["fn"], s["inPlace"]) for s in case["resultOperations"]], [(".__setitem__", True), (".row_op", True)])
        self.assertEqual(corpus["extraction"]["details"]["non-call-expression"], {"unbound-name:literal+accumulated": 1})

    def test_next_items_record_their_iterator_position(self):
        corpus = self.extract("""
            def test_next():
                x = Symbol('x')
                e = sin(x).lseries(x)
                assert next(e) == x
                next(e)
                assert next(e) == x**5/120
                assert next(exp(x).lseries(x)) == 1
                raises(StopIteration, lambda: next(iter([])))
        """)
        rows = [(c["line"], c["fn"], c["iteratorItem"], c["expected"]) for c in corpus["cases"]]
        self.assertEqual(rows, [(7, ".lseries", 0, "x"), (9, ".lseries", 2, "x**5/120"), (10, ".lseries", 0, "1")])

    def test_alternatives_and_python_sums_are_compared_with_the_measured_call(self):
        corpus = self.extract("""
            def test_alternatives():
                x, n = symbols('x n')
                J = Matrix([[1, 0], [0, 2]]).jordan_form()[1]
                assert J == Matrix([[1, 0], [0, 2]]) or J == Matrix([[2, 0], [0, 1]])
                assert sum(x**n for n in range(1, 4)) == summation(x**n, (n, 1, 3))
        """)
        cases = {c["line"]: c for c in corpus["cases"]}
        self.assertEqual(len(cases[7]["memberChoices"]), 2)
        self.assertEqual((cases[8]["fn"], cases[8]["expected"]), ("summation", "x**3 + x**2 + x"))

    def test_test_defined_object_addresses_are_not_expected_values(self):
        corpus = self.extract("""
            def test_foreign():
                class Foo:
                    def __eq__(self, other):
                        return True
                assert Integer(2) == Foo()
        """)
        self.assertEqual(corpus["cases"], [])
        self.assertEqual(corpus["extraction"]["details"]["unstable-result-representation"],
                         {"default repr of the test-defined object test_foreign.<locals>.Foo": 1})


class UnboundValueTests(unittest.TestCase):
    """Values that no call of the assertion produces: names, loops, comprehensions and mutated arguments."""
    extract = UnitTestExtractorTests.extract

    def test_comparisons_of_names_measure_a_bound_side_or_the_comparison(self):
        corpus = self.extract("""
            def test_names():
                x, a = symbols('x a')
                s = x + a
                A = 0
                A += 3
                B = s.subs(a, 3).subs(x, 0)
                assert A == B
                p, q = (Pow(1, 2, evaluate=False), S.One)
                assert p != q
                assert oo != 1
                assert zoo == -zoo
                v = [x, 1]
                assert v != [1, x]
                assert true == True
        """)
        rows = [(c["line"], c["fn"], c["op"], c["expected"]) for c in corpus["cases"]]
        self.assertEqual(rows, [(10, ".subs", "==", "3"), (12, ".__ne__", "truthy", "True"), (13, ".__ne__", "truthy", "True"),
                                (14, ".__neg__", "==", "zoo"), (17, ".__eq__", "truthy", "True")])
        self.assertEqual(corpus["cases"][1]["self"]["evaluate"], False)
        self.assertEqual(corpus["extraction"]["details"]["non-call-expression"], {"unbound-name:literal": 1})

    def test_an_equality_of_a_result_computed_elsewhere_is_not_a_comparison_case(self):
        corpus = self.extract("""
            def test_loop():
                x = Symbol('x')
                for e in [sin(x).diff(x)]:
                    assert e == cos(x)
        """)
        self.assertEqual([(c["fn"], c["expected"]) for c in corpus["cases"]], [("cos", "cos(x)")])

    def test_option_postprocessing_completes_its_dict_argument(self):
        corpus = self.extract("""
            from sympy.polys.polyoptions import Gaussian
            def test_postprocess():
                opt = {'gaussian': True}
                Gaussian.postprocess(opt)
                assert opt == {'gaussian': True, 'domain': QQ_I}
        """)
        case, = corpus["cases"]
        self.assertEqual((case["fn"], case["self"], case["mutatedArgument"]), (".postprocess", {"t": "PolyOption", "name": "gaussian"}, 0))
        self.assertEqual(case["args"][0]["t"], "Dict" if case["args"][0]["t"] == "Dict" else "JsDict")
        self.assertEqual(case["expected"], "{'gaussian': True, 'domain': QQ_I}")

    def test_a_comprehension_bound_to_a_name_is_checked_item_by_item(self):
        corpus = self.extract("""
            def test_items():
                x = Symbol('x')
                vals = [e.expand() for e in [(x + 1)**2, (x - 1)**2]]
                expected = [1, 2]
                assert vals == [x**2 + 2*x + 1, x**2 - 2*x + 1]
                kept = [e.expand() for e in [(x + 1)**2]]
                assert kept == [x**2 + 2*x + 1]
                assert kept[0] != x
        """)
        rows = [(c["line"], c["fn"], c["expected"]) for c in corpus["cases"]]
        self.assertEqual(rows[:2], [(8, ".expand", "x**2 + 2*x + 1"), (8, ".expand", "x**2 - 2*x + 1")])
        self.assertNotIn(10, [c["line"] for c in corpus["cases"]])

    def test_loop_items_of_a_measured_call_are_its_items(self):
        corpus = self.extract("""
            def test_loop():
                for i, (k, v) in enumerate([(1, 2)]):
                    assert k == 1
                M = Matrix([[1, 0], [0, 2]])
                vecs = M.eigenvects()
                for val, mult, vec_list in vecs:
                    assert len(vec_list) == 1
        """)
        rows = [(c["line"], c["fn"], c.get("iteratorItem"), c.get("pick"), c.get("post")) for c in corpus["cases"]]
        self.assertEqual(rows, [(10, ".eigenvects", 0, 2, "len"), (10, ".eigenvects", 1, 2, "len")])
        self.assertFalse(any("_loopItem" in c for c in corpus["cases"]))

    def test_a_value_computed_from_a_loop_item_is_the_measured_side(self):
        corpus = self.extract("""
            from sympy.combinatorics import Permutation, PermutationGroup
            def test_rank():
                G = PermutationGroup([Permutation([1, 0, 2])])
                for h in G.generate():
                    h1 = G.coset_unrank(G.coset_rank(h))
                    assert h == h1
        """)
        self.assertEqual([c["fn"] for c in corpus["cases"]], [".coset_unrank", ".coset_unrank"])

    def test_a_literal_on_the_left_is_the_expected_value_of_a_bound_name(self):
        corpus = self.extract("""
            def test_reversed():
                x = Symbol('x')
                p1 = factor_list(x**2 - 1)
                assert (1, [(x - 1, 1), (x + 1, 1)]) == p1
                q = [x]
                assert [x] == q
        """)
        self.assertEqual([(c["line"], c["fn"]) for c in corpus["cases"]], [(7, "factor_list")])
        self.assertEqual(corpus["extraction"]["details"]["non-call-expression"], {"List": 1})

    def test_module_assignments_bind_their_calls(self):
        corpus = self.extract("""
            from sympy.combinatorics.free_groups import free_group
            F, a, b = free_group('a, b')
            x = Symbol('x')
            def test_module():
                assert len(F) == 2
                assert x == Symbol('x')
        """)
        rows = [(c["line"], c["fn"], c.get("pick"), c.get("post")) for c in corpus["cases"]]
        self.assertEqual(rows[0], (8, "free_group", 0, "len"))

    def test_identity_of_state_follows_the_operands_of_the_producing_call(self):
        corpus = self.extract("""
            from sympy.polys.numberfields.modules import PowerBasis
            from sympy.polys.matrices import DomainMatrix
            def test_state():
                x = Symbol('x')
                A = PowerBasis(Poly(cyclotomic_poly(5, x)))
                B = A.submodule_from_matrix(2 * DomainMatrix.eye(4, ZZ))
                C = B.submodule_from_matrix(3 * DomainMatrix.eye(4, ZZ))
                D = B.submodule_from_matrix(5 * DomainMatrix.eye(4, ZZ))
                u, v = C(0).unify(D(0))
                assert u.module is B and v.module is B
                alpha = AlgebraicNumber(sqrt(2), alias='alpha')
                k = QQ.algebraic_field(alpha)
                beta = k.to_alg_num(k([1, 2, 3]))
                assert beta.alias is alpha.alias
        """)
        rows = [(c["fn"], c["op"], c["resultOperations"], c.get("identityPath")) for c in corpus["cases"]]
        self.assertEqual(rows, [
            (".unify", "is", [{"fn": ".module", "args": [], "kwargs": {}, "pick": 0}], {"root": "self", "path": ["module", "parent"]}),
            # v stands for the argument D(0): its own operand's parent
            (".unify", "is", [{"fn": ".module", "args": [], "kwargs": {}, "pick": 1}], {"root": 0, "path": ["module", "parent"]}),
            # cached symbols: the alias is identical exactly when it is the equal symbol
            (".to_alg_num", "==", [{"fn": ".alias", "args": [], "kwargs": {}}], None)])

    def test_chained_assignment_binds_every_name_to_the_call(self):
        corpus = self.extract("""
            from sympy.solvers.simplex import _lp as lp
            def test_chained():
                x = Symbol('x')
                P1 = P2 = Poly(x + 1)
                assert P1 == P2
                ans = optimum, argmax = lp(max, x, [x <= 1, x >= 0])
                assert ans == (1, {x: 1})
                assert optimum == 1
        """)
        rows = [(c["line"], c["fn"]) for c in corpus["cases"]]
        # _lp(max, f, constr) is the definition of the public lpmax(f, constr)
        self.assertEqual(rows, [(8, "Poly"), (10, "lpmax")])

    def test_next_items_drawn_by_statements_keep_the_iterator_position(self):
        corpus = self.extract("""
            def test_iter():
                s = FiniteSet(1, 2, 3)
                it = iter(s)
                first = next(it)
                seen = []
                seen.append(next(it))
                seen.append(next(it))
                raises(StopIteration, lambda: next(it))
                assert first == 1
        """)
        stop = [c for c in corpus["cases"] if c.get("raises") == "StopIteration"]
        self.assertEqual([(c["fn"], c["iteratorItem"]) for c in stop], [("FiniteSet", 3)])

    def test_infinite_symbol_iterators_record_the_drawn_prefix(self):
        corpus = self.extract("""
            def test_prefix():
                x = Symbol('x')
                w0 = Symbol('w0')
                assert apart_list(2/(x**2 - 2), x, dummies=numbered_symbols('w'))
                M = Matrix([[1, 0, 2], [0, 1, 3]])
                assert linsolve(M, numbered_symbols('y')) == FiniteSet((2, 3))
                raises(ValueError, lambda: linsolve([x], (i for i in (x, x))))
        """)
        dummies = corpus["cases"][0]["kwargs"]["dummies"]
        self.assertEqual(([i["name"] for i in dummies["items"]], dummies["prefix"]), (["w0"], True))
        symbols = corpus["cases"][1]["args"][1]
        self.assertEqual(([i["name"] for i in symbols["items"]], symbols["prefix"]), (["y0", "y1"], True))
        # the generator is refused before linsolve draws from it
        self.assertEqual(corpus["extraction"]["reasons"], {"stateful-iterator-input": 1})

    def test_projections_of_bound_and_measured_calls(self):
        corpus = self.extract("""
            from sympy.utilities.iterables import iproduct, iterable
            def test_projections():
                assert iterable(iproduct(S.Integers)) is True
                t = Symbol('t')
                Me = Matrix([[Float(0.5)*t]]).exp()
                assert max(abs(f) for f in Me.atoms(Float)) < 1e3
                for case in ['Abs(0)']:
                    expr = Abs(0, evaluate=False)
                    assert case == str(expr) != str(expr.doit())
                for a in range(2, 4):
                    ans = nthroot_mod(a, 2, 7, True)
                    ans2 = nthroot_mod(a, 2, 7)
                    assert ans2 in ans
        """)
        rows = [(c["fn"], c.get("post"), c["op"], [s["fn"] for s in c.get("resultOperations", [])]) for c in corpus["cases"]]
        self.assertEqual(rows, [
            ("iproduct", "iterable", "is", []), (".exp", "max-abs", "truthy", [".atoms"]),
            ("Abs", "str", "==", []), ("Abs", "str", "!=", [".doit"]), ("nthroot_mod", None, "truthy", [])])
        self.assertEqual((corpus["cases"][1]["orderRelation"], corpus["cases"][1]["orderBound"]["v"]), ("__lt__", 1000.0))
        self.assertEqual(corpus["cases"][4]["memberCall"]["args"][3], {"t": "Js", "v": True})

    def test_membership_of_names_in_a_set_uses_the_set_contains(self):
        corpus = self.extract("""
            def test_contains():
                S1 = FiniteSet(1, 2)
                one, three = Integer(1), Integer(3)
                assert one in S1
                assert three not in S1
                assert Integer(2) == 2
        """)
        self.assertEqual([(c["fn"], c["op"]) for c in corpus["cases"]], [(".__contains__", "truthy"), (".__contains__", "falsy"),
                                                                        ("Integer", "==")])
        self.assertEqual(corpus["extraction"]["testStatuses"], {"completed": 1})


if __name__ == '__main__':
    unittest.main()
