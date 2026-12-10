# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Extraction contracts checked against the pinned SymPy reference itself."""

import ast
import base64
import doctest
import copy
import importlib
import json
import signal
import tempfile
import textwrap
import unittest
from pathlib import Path
from unittest.mock import patch

import sympy
from corpus_shards import read_doctest, read_doctest_cases
import extract_doctest as extract


class ExtractTests(unittest.TestCase):
    def test_interleaved_categories_round_trip_without_changing_case_keys(self):
        modules = {"sympy.core.expr": "core", "sympy.matrices.matrixbase": "matrices"}
        cases = [{"module": module, "category": modules[module], "src": str(i), "expected": "α"}
                 for i, module in enumerate([*modules, "sympy.core.expr"])]
        omitted = [{"module": "sympy.core.expr", "src": "x", "reason": "non-call-expression"}]
        corpus = {"sympy": sympy.__version__, "api": [], "cases": cases,
                  "extraction": {"examined": 4, "reasons": {"non-call-expression": 1}, "omitted": omitted}}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(extract.MODULES, modules, clear=True):
            directory = Path(tmp)
            extract.write_corpus(directory, corpus, sorted(modules.values()))
            index = json.loads((directory / "index.json").read_text())
            restored = read_doctest(directory)
            self.assertEqual(restored, corpus)
            self.assertEqual(json.dumps(restored["cases"]), json.dumps(cases))
            self.assertEqual(read_doctest_cases(directory, index, {"core"}), cases[::2])
            for name, summary in index["categories"].items():
                shard, = summary["shards"]
                self.assertEqual(shard["bytes"], (directory / shard["file"]).stat().st_size)
                audit = json.loads((directory / summary["auditFile"]).read_text())
                self.assertEqual(audit["omitted"], omitted if name == "core" else [])

    def test_examples_that_doctest_finder_misses_are_collected_from_the_source(self):
        # dispatch-wrapped functions, dispatcher classes and nested functions keep their docstrings only in the source
        finder = doctest.DocTestFinder(exclude_empty=True)
        expected = {"sympy.calculus.accumulationbounds": {"_eval_is_ge": 3, "_eval_is_le": 3},
                    "sympy.core.kind": {"KindDispatcher": 6}, "sympy.integrals.meijerint": {"_clean": 2}}
        for module, names in expected.items():
            tests = extract.uncollected_doctests(importlib.import_module(module), finder)
            self.assertEqual({t.name.rsplit(".", 1)[1]: sum(bool(e.want.strip()) for e in t.examples) for t in tests}, names)
        self.assertEqual(extract.uncollected_doctests(importlib.import_module("sympy.core.add"), finder), [])

    def test_serializes_hypergeometric_bases_and_differential_operators(self):
        from sympy.simplify.hyperexpand import FormulaCollection, Hyper_Function, G_Function, reduce_order_meijer
        from sympy.functions.special.hyper import HyperRep_power1
        formula = FormulaCollection().lookup_origin(Hyper_Function([1], []))
        data = extract.ser(formula)
        self.assertEqual(data["cls"], "Formula")
        self.assertEqual(data["args"][0]["cls"], "Hyper_Function")
        self.assertEqual(data["args"][2], extract.ser(list(formula.B)))
        self.assertEqual(data["args"][3], extract.ser(list(formula.C)))
        self.assertEqual(data["args"][4], extract.ser(formula.M.tolist()))
        self.assertEqual(extract.ser(HyperRep_power1(-1, sympy.Symbol("z")))["cls"], "HyperRep")
        reduced, operators = reduce_order_meijer(G_Function([3, 4], [5, 6], [3, 4], [1, 8]))
        self.assertEqual(extract.ser(reduced)["cls"], "G_Function")
        self.assertTrue(operators)
        self.assertEqual(extract.ser(operators[0])["cls"], "Operator")

    def test_serializes_expression_domain_elements(self):
        from sympy import EX, sin
        x = sympy.Symbol("x")
        tree = extract.ser(EX(sin(x) / x))
        self.assertEqual(tree["t"], "EXElement")
        self.assertEqual(tree["ex"], extract.ser(sin(x) / x))

    def test_sequence_base_serialization(self):
        from sympy.series.sequences import SeqExpr, SeqExprOp, sequence
        n = sympy.Symbol("n")
        base = SeqExpr(sympy.Tuple(1, 2, 3), sympy.Tuple(n, 0, 10))
        tree = extract.ser(base)
        self.assertEqual(tree["t"], "SeqExpr")
        self.assertEqual(len(tree["gen"]["items"]), 3)
        op = SeqExprOp(sequence(n**2, (n, 0, 10)), sequence((1, 2, 3), (n, 5, 10)))
        self.assertEqual(extract.ser(op)["t"], "SeqExprOp")
        self.assertEqual([a["t"] for a in extract.ser(op)["args"]], ["SeqFormula", "SeqPer"])

    def test_runtime_type_filters_and_callbacks(self):
        import operator
        import types
        self.assertEqual(extract.ser(str), {"t": "Type", "name": "str"})
        self.assertEqual(extract.ser(types.GeneratorType), {"t": "Type", "name": "generator"})
        self.assertEqual(extract.ser(len), {"t": "JsFunc", "name": "builtins.len"})
        self.assertEqual(extract.ser(operator.ge), {"t": "JsFunc", "name": "_operator.ge"})
        self.assertEqual(extract.ser(iter([1])), {"t": "Iterator", "items": [extract.ser(1)]})

    def test_registry_exported_classes_and_complex_operands(self):
        from sympy.assumptions.cnf import CNF
        from sympy.polys.matrices.domainscalar import DomainScalar
        self.assertEqual(extract.ser(sympy.S), {"t": "SingletonRegistry"})
        for cls in (CNF, DomainScalar, sympy.MutableSparseMatrix):
            self.assertEqual(extract.ser(cls), {"t": "Type", "name": cls.__name__})
        with self.assertRaises(extract.Unsupported):
            extract.ser(type("CNF", (), {}))
        for value in (0j, 1j, 4.1j, 2 + 1j):
            self.assertEqual(extract.ser(value), {"t": "NativeComplex", "expr": extract.ser(sympy.sympify(value))})

    def test_callbacks_retain_their_public_function_or_symbolic_body(self):
        from sympy.parsing.sympy_parser import split_symbols, split_symbols_custom
        from operator import lt
        fn = sympy.cos

        def wrapped(x):
            return fn(x)

        def conditional(x):
            return 1 if isinstance(x, sympy.Dummy) else x

        self.assertEqual(extract.ser(split_symbols), {"t": "JsFunc", "name": "split_symbols"})
        self.assertEqual(extract.ser(lt), {"t": "JsFunc", "name": "_operator.lt"})
        self.assertEqual(extract.ser(abs), {"t": "JsFunc", "name": "builtins.abs"})
        tree = extract.ser(wrapped)
        self.assertEqual(tree["body"]["args"], tree["params"])
        self.assertEqual(tree["body"]["name"], "cos")
        for callback in (conditional, split_symbols_custom(lambda s: False)):
            with self.assertRaisesRegex(extract.Unsupported, "function closure"):
                extract.ser(callback)

    def test_structured_operand_state(self):
        from sympy.core.exprtools import Term
        from sympy.plotting.intervalmath.interval_membership import intervalMembership
        from sympy.plotting.series import List2DSeries, ContourSeries
        from sympy.tensor.array.expressions.array_expressions import ArrayElementwiseApplyFunc, ArraySymbol
        x = sympy.Symbol("x")
        term = Term(2 / x)
        self.assertEqual(extract.ser(term)["args"], [extract.ser(v) for v in (term.coeff, term.numer, term.denom)])
        self.assertEqual(extract.ser(sympy.DeferredVector("v"))["args"], [extract.ser("v")])
        ab = sympy.SymmetricDifference(sympy.FiniteSet(1), sympy.FiniteSet(2), evaluate=False)
        self.assertEqual(extract.ser(ab), {"t": "SymmetricDifference", "args": list(map(extract.ser, ab.args))})
        func = ArrayElementwiseApplyFunc(sympy.sin, ArraySymbol("A", (2, 2)))
        self.assertEqual(extract.ser(func)["function"], extract.ser(func.function))
        self.assertEqual(extract.ser(intervalMembership(None, False)), {"t": "IntervalMembership", "value": None, "valid": False})
        series = List2DSeries([1, 2], [3, 4], label="points", is_point=True)
        tree = extract.ser(series)
        self.assertEqual(tree["label"], "points")
        self.assertEqual(tree["options"]["is_point"], extract.ser(True))
        self.assertEqual(len(tree["exprs"][0]["items"]), 2)
        y = sympy.Symbol("y")
        contour = ContourSeries(x*y, (x, -1, 1), (y, -2, 2), clabels=False)
        surface = extract.ser(contour)
        self.assertEqual(surface["ranges"][1], [extract.ser(v) for v in contour.ranges[1]])
        self.assertEqual(surface["options"]["clabels"], extract.ser(False))

    def test_operands_rebuilt_by_their_public_construction(self):
        from sympy.combinatorics.fp_groups import FpGroup
        from sympy.combinatorics.free_groups import free_group
        from sympy.combinatorics.permutations import AppliedPermutation, Permutation
        from sympy.plotting.series import ImplicitSeries
        from sympy.polys.numberfields.utilities import AlgIntPowers
        from sympy.printing.tableform import TableForm
        from sympy.solvers.diophantine.diophantine import BinaryQuadratic
        from sympy.tensor.functions import TensorProduct
        x, y = sympy.symbols("x y")
        f, g = sympy.fps(sympy.exp(x)), sympy.fps(sympy.sin(x))
        self.assertEqual(extract.ser(f.compose(g, x)), {"t": "CompoundFormalSeries", "operation": "FormalPowerSeriesCompose",
                                                         "series": [extract.ser(f), extract.ser(g)]})
        self.assertEqual(extract.ser(f.inverse(x))["series"], [extract.ser(f)])
        finite = sympy.fourier_series(sympy.sin(x))
        self.assertEqual(extract.ser(finite), {"t": "FourierSeries", "f": extract.ser(sympy.sin(x)), "x": extract.ser(x),
                                               "a": extract.ser(-sympy.pi), "b": extract.ser(sympy.pi)})
        F, a, b = free_group("a, b")
        G = FpGroup(F, [a**3, b**3, (a*b)**2])
        system = G._rewriting_system
        self.assertEqual(extract.ser(system)["completed"], False)
        system.make_confluent()
        self.assertEqual(extract.ser(system), {"t": "RewritingSystem", "group": extract.ser(G), "completed": True, "max": 32767})
        system.add_rule(a**2, b)
        # without the recorded calls, the rules added by add_rule cannot be rebuilt
        system.__dict__.pop("_symjs_history", None)
        with self.assertRaisesRegex(extract.Unsupported, "add_rule"):
            extract.ser(system)
        extract.record_rewriting_history()
        G = FpGroup(F, [a**2, b**3, (a*b)**4])
        system = G._rewriting_system
        system.add_rule(a**2, b)
        system.set_max(15)
        with self.assertRaises(RuntimeError):
            system.add_rule(a**-3, b)
        tree = extract.ser(system)
        self.assertEqual(tree["t"], "RewritingSystem")
        self.assertEqual([(s["method"], s["raises"]) for s in tree["steps"]],
                         [("add_rule", False), ("set_max", False), ("add_rule", True)])
        self.assertEqual(tree["steps"][0]["args"], [extract.ser(a**2), extract.ser(b)])
        # a change the recorded calls do not explain leaves the system unserializable
        system.rules[a**5] = b
        with self.assertRaisesRegex(extract.Unsupported, "add_rule"):
            extract.ser(system)
        from sympy.polys.agca.modules import ModuleOrder
        from sympy.polys.orderings import build_product_order, lex, grlex, ProductOrder
        self.assertEqual(extract.ser(ModuleOrder(lex, grlex, True)), {
            "t": "ModuleOrder", "o1": {"t": "MonomialOrder", "name": "lex"},
            "o2": {"t": "MonomialOrder", "name": "grlex"}, "TOP": True})
        y, z = sympy.symbols("y z")
        self.assertEqual(extract.ser(build_product_order((("grlex", x, y), ("lex", z)), [x, y, z]))["parts"],
                         [[{"t": "MonomialOrder", "name": "grlex"}, [0, 1]], [{"t": "MonomialOrder", "name": "lex"}, [2]]])
        with self.assertRaisesRegex(extract.Unsupported, "ProductOrder"):
            extract.ser(ProductOrder((grlex, lambda m: m[:1]), (lex, lambda m: m[1:])))
        for abstract in (sympy.Atom(), sympy.Expr(), sympy.Set(), sympy.NumberSymbol()):
            with self.assertRaisesRegex(extract.Unsupported, "abstract base class has no instances"):
                extract.ser(abstract)
        table = extract.ser(TableForm([[0, x], ["c", 1]], headings=("automatic", None), formats=["(%s)", None]))
        self.assertEqual((table["headings"], table["alignments"], table["formats"]), ([["1", "2"], None], "rll", [extract.ser("(%s)"), None]))
        with self.assertRaisesRegex(extract.Unsupported, "callback"):
            extract.ser(TableForm([[1]], formats=[lambda v, i, j: None]))
        relation = sympy.Eq(sympy.cos(x - y), 0)
        implicit = extract.ser(ImplicitSeries(relation, (x, -1, 1), (y, -1, 1), None))
        self.assertEqual((implicit["exprs"], implicit["label"], implicit["options"]["depth"]), ([extract.ser(relation)], None, extract.ser(0)))
        self.assertEqual(extract.ser(ImplicitSeries(x - y, (x, -1, 1), (y, -1, 1), "line"))["exprs"], [extract.ser(sympy.Eq(x - y, 0))])
        A, B = sympy.MatrixSymbol("A", 2, 2), sympy.MatrixSymbol("B", 2, 2)
        self.assertEqual(extract.ser(TensorProduct(A, B)), {"t": "TensorProduct", "args": [extract.ser(A), extract.ser(B)], "evaluate": True})
        self.assertEqual(extract.ser(TensorProduct(3, 4, evaluate=False))["evaluate"], False)
        p = Permutation([1, 0])
        self.assertEqual(extract.ser(AppliedPermutation(p, x))["args"], [extract.ser(p), extract.ser(x)])
        self.assertEqual(extract.ser(BinaryQuadratic(x**2 - y))["args"], [extract.ser(x**2 - y), extract.ser([x, y])])
        T = sympy.Poly(x**2 + 1)
        self.assertEqual(extract.ser(AlgIntPowers(T, 7))["args"], [extract.ser(T), extract.ser(7)])

    def test_unported_operands_name_why(self):
        from sympy.physics.units import meter
        from sympy.ntheory.factor_ import factor_cache
        import decimal
        with self.assertRaisesRegex(extract.Unsupported, r"Quantity \(sympy.physics.units.quantities\): physics"):
            extract.ser(meter)
        with self.assertRaisesRegex(extract.Unsupported, "global cache"):
            extract.ser(factor_cache)
        with self.assertRaisesRegex(extract.Unsupported, "Python runtime value"):
            extract.ser(decimal.Decimal("0.1"))

    def test_unification_and_trace_operands(self):
        from sympy.physics.quantum.trace import Tr
        from sympy.unify.usympy import deconstruct, Compound
        x, y = sympy.symbols("x y", commutative=False)
        value = Tr(x*y, [1])
        self.assertEqual(extract.ser(value), {"t": "QuantumTrace", "operand": extract.ser(x*y), "indices": [extract.ser(sympy.S.One)]})
        self.assertEqual(extract.ser(deconstruct(x*y)), {"t": "UnificationCompound", "expr": extract.ser(x*y)})
        with self.assertRaisesRegex(extract.Unsupported, "Compound"):
            extract.ser(Compound(lambda a: a, (x,)))

    def test_residue_retains_its_ideal_and_representative(self):
        x = sympy.Symbol("x")
        ring = sympy.QQ.old_poly_ring(x).quotient_ring([x**2 + 1])
        self.assertEqual(extract.ser(ring.convert(x**2 + x)), {
            "t": "QuotientRingElement", "ring": extract.ser(ring), "value": extract.ser(x - 1)})

    def test_complete_symbol_facts_and_python_integer_identity(self):
        for cls in (sympy.Symbol, sympy.Dummy, sympy.Wild):
            for facts in ({"odd": True}, {"even": True}, {"finite": False}, {"real": False},
                          {"prime": True}, {"rational": True}, {"zero": True}):
                with self.subTest(cls=cls, facts=facts):
                    self.assertEqual(extract.ser(cls("x", **facts))["assume"], facts)
        self.assertEqual(extract.ser(1), {"t": "Rational", "p": "1", "q": "1", "py": True})
        self.assertNotIn("py", extract.ser(sympy.Integer(1)))

    def test_rotated_polyhedron_and_indexed_shape_snapshots(self):
        from sympy.combinatorics.polyhedron import Polyhedron
        from sympy.combinatorics import Permutation
        p = Polyhedron(list("ABC"), [], [Permutation([1, 2, 0])])
        p.rotate(0)
        tree = extract.ser(p)
        self.assertEqual(tree["rotation"], [1, 2, 0])
        self.assertEqual([c["name"] for c in tree["corners"]], list("ABC"))
        n = sympy.Symbol("n", integer=True)
        a = sympy.IndexedBase("A", shape=(n, 3))
        i = sympy.Idx("i", n)
        self.assertEqual(extract.ser(a)["shape"], [extract.ser(n), extract.ser(sympy.S(3))])
        self.assertEqual(extract.ser(a[i, 2])["base"], extract.ser(a))
        self.assertNotIn("shape", extract.ser(sympy.IndexedBase("B")))

    def test_callable_effects_and_polynomial_key_dictionary(self):
        import ast
        from sympy.vector import CoordSys3D, Del
        from sympy.strategies.tools import subs
        from sympy.polys.rootoftools import _pure_key_dict
        x, y = sympy.symbols("x y")
        env = {"subs": subs, "mapping": {x: y}}
        data = extract.ser_arg(ast.parse("subs(mapping)", mode="eval").body, env)
        self.assertEqual(data, {"t": "StrategySubs", "mapping": extract.ser({x: y})})
        c = CoordSys3D("C")
        self.assertEqual(extract.ser(c.i & Del()), {"t": "DirectionalDerivative", "vector": extract.ser(c.i)})
        const = extract.ser_arg(ast.parse("lambda i, j: 1", mode="eval").body, {})
        self.assertEqual(const["t"], "JsLambda")
        self.assertEqual(const["body"], extract.ser(sympy.S.One))
        with self.assertRaises(extract.Unsupported):
            extract.ser_arg(ast.parse("lambda i: True", mode="eval").body, {})
        # A runtime lambda is an expression of its parameters, applied to dummies without advancing the Dummy counter.
        count = sympy.Dummy._count
        self.assertEqual(extract.ser(lambda i: 2*i)["t"], "JsLambda")
        self.assertEqual(sympy.Dummy._count, count)
        for function in (lambda i: True, lambda *i: 1, lambda: 1, lambda i: [1][i]):
            with self.assertRaises(extract.Unsupported):
                extract.ser(function)
        def local(i):
            return i
        with self.assertRaises(extract.Unsupported):
            extract.ser(local)
        p = _pure_key_dict()
        p[x] = 1
        self.assertEqual(extract.ser(p), {"t": "PureKeyDict", "items": [[extract.ser(sympy.PurePoly(x)), extract.ser(1)]]})

    def extract_examples(self, source, module="sympy.core.expr"):
        parser = doctest.DocTestParser()
        sources = [source] if isinstance(source, str) else source
        tests = [parser.get_doctest(textwrap.dedent(s), {}, module, None, 0) for s in sources]
        handler = signal.getsignal(signal.SIGALRM)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                target = Path(tmp) / "doctest"
                with patch.dict(extract.MODULES, {module: "test"}, clear=True), \
                        patch.object(extract, "ONLY", []), \
                        patch.object(doctest.DocTestFinder, "find", return_value=tests), \
                        patch.object(extract, "uncollected_doctests", return_value=[]):
                    extract.main(target)
                corpus = read_doctest(target)
        finally:
            signal.signal(signal.SIGALRM, handler)
        self.assertEqual(corpus["extraction"]["examined"],
                         len(corpus["cases"]) + sum(corpus["extraction"]["reasons"].values()))
        return corpus

    def test_number_formats_of_calls_and_python_math_calls(self):
        corpus = self.extract_examples("""
            >>> from sympy import exp, Rational
            >>> '%.0e' % exp(Rational(1, 10)).evalf()
            '1e+00'
            >>> '%.0e' % exp(Rational(1, 10))
            '1e+00'
            >>> from math import log, exp
            >>> log(1 + 1e-99)
            0.0
            >>> exp(1e-99) - 1
            0.0
        """, module="sympy.codegen.cfunctions")
        self.assertEqual([(c["fn"], c.get("pyFormat"), c["expected"], c.get("text")) for c in corpus["cases"]],
                         [(".evalf", "%.0e", "1e+00", True), ("exp", "%.0e", "1e+00", True)])
        self.assertEqual([o["reason"] for o in corpus["extraction"]["omitted"]], ["python-runtime-api", "python-runtime-api"])

    def test_assignment_displays_preserve_function_method_and_unpacking(self):
        corpus = self.extract_examples("""
            >>> from sympy.integrals.quadrature import gauss_chebyshev_t
            >>> x, w = gauss_chebyshev_t(3, 5)
            >>> x
            [0.86602, 0, -0.86602]
            >>> w
            [1.0472, 1.0472, 1.0472]
            >>> A = Matrix([[1, 2], [3, 4]])
            >>> [L, U, perm] = A.LUdecomposition()
            >>> L
            Matrix([[1, 0], [3, 1]])
            >>> U
            Matrix([[1, 2], [0, -2]])
            >>> perm
            []
            >>> answer = factor(12)
            >>> answer
            12
            >>> factor = factor(2)
            >>> factor
            2
        """, "sympy.integrals.quadrature")
        cases = corpus["cases"]
        self.assertEqual([c["src"] for c in cases], ["x", "w", "L", "U", "perm", "answer", "factor"])
        self.assertEqual([c["fn"] for c in cases], ["gauss_chebyshev_t"] * 2 + [".LUdecomposition"] * 3 + ["factor"] * 2)
        self.assertEqual([c.get("pick") for c in cases], [0, 1, 0, 1, 2, None, None])
        self.assertEqual(cases[0]["args"], [extract.ser(3), extract.ser(5)])
        self.assertEqual(cases[0]["args"], cases[1]["args"])
        self.assertEqual(cases[2]["self"], extract.ser(sympy.Matrix([[1, 2], [3, 4]])))
        self.assertEqual(cases[2]["expected"], str(sympy.Matrix([[1, 0], [3, 1]])))
        self.assertNotIn("pick", cases[-1])

        corpus = self.extract_examples("""
            >>> columns = Matrix([[1, 2], [3, 4]]).columnspace()
            >>> columns
            [Matrix([[1], [3]]), Matrix([[2], [4]])]
        """)
        self.assertEqual(corpus["cases"][0]["expected"], str(sympy.Matrix([[1, 2], [3, 4]]).columnspace()))
        self.assertIn("\n", corpus["cases"][0]["expected"])

    def test_modular_gcd_tuple_display_replays_the_saved_call(self):
        corpus = self.extract_examples('''
            >>> from sympy.polys.modulargcd import modgcd_univariate
            >>> from sympy.polys import ring, ZZ
            >>> R, x = ring("x", ZZ)
            >>> h, a, b = modgcd_univariate(x**2 - 1, x - 1)
            >>> h, a, b
            (x - 1, x + 1, 1)
        ''', 'sympy.polys.modulargcd')
        case, = corpus['cases']
        self.assertEqual(case['fn'], 'modgcd_univariate')
        self.assertEqual(case['expected'], '(x - 1, x + 1, 1)')
        self.assertNotIn('pick', case)

    def test_assignment_snapshots_arguments_keywords_and_receiver_before_mutation(self):
        calls = []

        def mutate(a, options):
            calls.append(1)
            a.append(3)
            options.append(4)
            return a, options

        with patch.object(sympy, "factor", mutate):
            corpus = self.extract_examples("""
                >>> a, b = [1], [2]
                >>> x, w = factor(a, options=b)
                >>> x
                [1, 3]
                >>> w
                [2, 4]
                >>> values = [5, 6]
                >>> value = values.pop(0)
                >>> value
                5
            """)
        x, w, value = corpus["cases"]
        self.assertEqual(calls, [1])
        for case in (x, w):
            self.assertEqual(case["args"], [extract.ser([1])])
            self.assertEqual(case["kwargs"], {"options": extract.ser([2])})
        self.assertEqual(x["expected"], "[1, 3]")
        self.assertEqual(w["expected"], "[2, 4]")
        self.assertEqual(value["self"], extract.ser([5, 6]))
        self.assertEqual(value["args"], [extract.ser(0)])

    def test_assignment_displays_share_text_and_unsupported_result_rules(self):
        corpus = self.extract_examples("""
            >>> text = latex(Symbol('x') + 1)
            >>> text  # doctest: +NORMALIZE_WHITESPACE
            'x + 1'
            >>> value = factor(2)
            >>> value
            2
        """)
        self.assertEqual(corpus["cases"][0]["expected"], "x + 1")
        self.assertTrue(corpus["cases"][0]["text"])
        self.assertTrue(corpus["cases"][0]["ws"])
        self.assertNotIn("text", corpus["cases"][1])
        for result, reason in [(object(), "unsupported-result-type"), ([object()], "unstable-result-representation")]:
            with self.subTest(reason=reason), patch.object(sympy, "factor", lambda: result):
                corpus = self.extract_examples(">>> result = factor()\n>>> result\nopaque\n")
            self.assertEqual(corpus["cases"], [])
            self.assertEqual(corpus["extraction"]["reasons"][reason], 1)
        with patch.object(sympy, "factor", lambda arg: 1):
            corpus = self.extract_examples(">>> result = factor(object())\n>>> result\n1\n")
        self.assertEqual(corpus["cases"][0]["unsupportedArg"], "object")

    def test_assignment_displays_preserve_global_assumptions(self):
        from sympy.assumptions import global_assumptions
        before = set(global_assumptions)
        try:
            corpus = self.extract_examples("""
                >>> from sympy.assumptions import global_assumptions
                >>> x = Symbol('x')
                >>> global_assumptions.add(Q.real(x))
                >>> answer = ask(Q.real(x))
                >>> answer
                True
            """)
            case = next(c for c in corpus["cases"] if c["src"] == "answer")
            self.assertEqual(case["assume"], [extract.ser(sympy.Q.real(sympy.Symbol("x")))])
        finally:
            global_assumptions.clear()
            global_assumptions.update(before)

    def test_a_name_keeps_its_call_until_statements_rebind_it(self):
        intervening = [
            "a = 3", "x = 10", "a.append(3)", "del x", "import math",
            "factor(4)\n4", "other\n7", "pass", "raise ValueError()",
            "other  # doctest: +SKIP\n7", "other\nObject(...)",
            "x",  # no expected output: not a display
            "fresh = factor(9)", "x, w = factor(1)",  # failed unpacking
        ]
        for statement in intervening:
            with self.subTest(statement=statement):
                corpus = self.extract_examples(
                    ">>> a, other = [1], 7\n>>> x, w = symbols('x w')\n>>> x\nx\n"
                    f">>> {statement}\n>>> w\nw\n")
                self.assertIn("x", [c["src"] for c in corpus["cases"]])
                case = next(c for c in corpus["cases"] if c["src"] == "w")
                self.assertEqual((case["fn"], case["pick"], case["args"]), ("symbols", 1, [extract.ser("x w")]))
        for statement in ["w = 7", "w = [w]"]:
            with self.subTest(statement=statement):
                corpus = self.extract_examples(
                    ">>> x, w = symbols('x w')\n>>> x\nx\n"
                    f">>> {statement}\n>>> w\nw\n")
                self.assertNotIn("w", [c["src"] for c in corpus["cases"]])
                record = next(r for r in corpus["extraction"]["omitted"] if r["src"] == "w")
                self.assertEqual(record["reason"], "non-call-expression")
                self.assertTrue(record["detail"].startswith("unbound-name: "))

    def test_assignments_do_not_leak_between_doctests_or_without_output(self):
        corpus = self.extract_examples([">>> x = factor(2)\n>>> x\n", ">>> x\nx\n"])
        self.assertEqual(corpus["cases"], [])

    def test_assignment_capture_rejects_unsupported_targets_and_nonpublic_calls(self):
        assignments = [
            "x = factor(2, **{})", "x = int(2)",
            "x = Symbol('x')._hashable_content()", "x = 1 + 2",
            "x = y = factor(2)", "x, *tail = symbols('x y')",
            "(x, (y, z)) = (Symbol('x'), symbols('y z'))",
            "x = factor(2); y = 1", "values[0] = factor(2)",
            "x, x = symbols('x y')",
        ]
        for assignment in assignments:
            with self.subTest(assignment=assignment):
                corpus = self.extract_examples(f">>> values = [0]\n>>> {assignment}\n>>> x\nx\n")
                self.assertEqual(corpus["cases"], [])

    def test_serializes_combinatorial_receivers_and_structured_sets(self):
        from sympy.combinatorics import Subset, GrayCode, Prufer
        self.assertEqual(extract.ser(Subset([2], [1, 2]))["cls"], "Subset")
        self.assertEqual(extract.ser(GrayCode(4, rank=4)), {"t": "GrayCode", "n": 4, "current": "0110"})
        tree = [[0, 2], [0, 1], [1, 3]]
        self.assertEqual(extract.ser(Prufer(tree))["args"], [extract.ser([[sympy.Integer(i) for i in edge] for edge in tree])])
        self.assertEqual(extract.ser(sympy.ProductSet(sympy.S.Integers, sympy.S.Rationals))["cls"], "ProductSet")
        self.assertEqual(extract.ser(sympy.S.Rationals), {"t": "NamedSet", "name": "Rationals"})
        self.assertEqual(extract.ser(slice(None, 5, 2))["start"], {"t": "Js", "v": None})

    def test_sat_serialization_freezes_mutable_search_state(self):
        from sympy.logic.algorithms.dpll2 import SATSolver
        solver = SATSolver([{1}, {-1, 2}], {1, 2}, set())
        before = extract.ser(solver)
        frozen = copy.deepcopy(before)
        solver.clauses[0].append(2)
        solver.variable_set[1] = True
        solver.lit_heap[0] = (17.0, 2)
        solver.var_settings.add(2)
        solver.sentinels[2].add(99)
        solver.lit_scores[2] = 5.0
        self.assertEqual(before, frozen)
        self.assertNotEqual(extract.ser(solver), frozen)

    def test_transform_preserves_symbolic_comparisons_and_rejects_opaque_code(self):
        from sympy.core.rules import Transform
        x = sympy.Symbol("x")
        self.assertEqual(extract.callback_expr(lambda x: x % 2 == 1, x), sympy.Eq(sympy.Mod(x, 2), 1))
        self.assertEqual(extract.callback_expr(lambda x: -x + 1, x), 1 - x)
        transform = extract.ser(Transform(lambda x: x + 1, lambda x: x % 2 == 1))
        self.assertEqual(transform["condition"]["t"], "Rel")
        with self.assertRaises(extract.Unsupported):
            extract.ser(Transform(lambda x: str(x)))
        with self.assertRaises(extract.Unsupported):
            extract.ser(Transform(lambda x: x, lambda x: bool(x)))

    def test_long_ranges_are_not_written_out(self):
        self.assertEqual(extract.ser(range(2))["items"], [extract.ser(0), extract.ser(1)])
        with self.assertRaises(extract.Unsupported):
            extract.ser(range(1000000000000))

    def test_property_receivers_preserve_type_and_metadata(self):
        from sympy.combinatorics.partitions import Partition
        from sympy.polys.agca.extensions import FiniteExtension
        from sympy.stats.frv import FiniteDensity
        x = sympy.Symbol("x")
        self.assertEqual(extract.ser(Partition([1, 2], [3]))["t"], "Partition")
        self.assertEqual(extract.ser(FiniteExtension(sympy.Poly(x**2 + 1, x)))["t"], "FiniteExtension")
        self.assertEqual(extract.ser(FiniteDensity({sympy.S.One: sympy.S.One}))["t"], "FiniteDensity")
        self.assertEqual(extract.ser(sympy.Function("f", nargs=(2, 1)))["nargs"], [1, 2])
        self.assertNotIn("nargs", extract.ser(sympy.Function("f")))
        self.assertTrue(extract.ser(sympy.SparseMatrix([[1]]))["sparse"])
        self.assertNotIn("sparse", extract.ser(sympy.Matrix([[1]])))
        self.assertEqual(extract.ser(sympy.Symbol("i", below_fermi=True))["assume"], {"below_fermi": True})

    def test_public_definitions_need_not_be_top_level_exports(self):
        for module, name in [
            ("sympy.simplify.fu", "TR10"),
            ("sympy.utilities.iterables", "common_prefix"),
            ("sympy.solvers.diophantine.diophantine", "diop_DN"),
            ("sympy.logic.boolalg", "ANFform"),
        ]:
            with self.subTest(module=module, name=name):
                self.assertIn(name, extract.subpackage_public(module))
        names = extract.subpackage_public("sympy.simplify.fu")
        self.assertNotIn("_TR56", names)
        self.assertNotIn("Symbol", names)  # imported helper, not defined here

    def test_external_sampling_remains_outside_the_scope(self):
        self.assertTrue(extract.STATS_SAMPLING.isdisjoint(extract.subpackage_public("sympy.stats.rv")))

    def test_reference_calls_and_multiline_results_are_retained(self):
        x, y = sympy.symbols("x y")
        fu = importlib.import_module("sympy.simplify.fu")
        expected_fu = str(fu.TR10(sympy.sin(x + y)))
        expected_matrix = str(sympy.Matrix([[1, 2], [3, 4]]).columnspace())
        hyperexpand = importlib.import_module("sympy.simplify.hyperexpand")
        operators = str(hyperexpand.reduce_order(hyperexpand.Hyper_Function((1,), (1,))))
        self.assertIn(" object at 0x", operators)
        examples = {
            "sympy.simplify.fu":
                ">>> from sympy.simplify.fu import TR10\n"
                ">>> from sympy.abc import x, y\n"
                f">>> TR10(sin(x + y))\n{expected_fu}\n",
            "sympy.matrices.matrixbase":
                f">>> Matrix([[1, 2], [3, 4]]).columnspace()\n{expected_matrix}\n",
            "sympy.simplify.hyperexpand":
                ">>> from sympy.simplify.hyperexpand import reduce_order, Hyper_Function\n"
                f">>> reduce_order(Hyper_Function((1,), (1,)))\n{operators}\n",
        }
        parser = doctest.DocTestParser()

        def find(module):
            return [parser.get_doctest(examples[module.__name__], {}, module.__name__, None, 0)]

        handler = signal.getsignal(signal.SIGALRM)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                target = Path(tmp) / "doctest"
                with patch.dict(extract.MODULES, {m: "test" for m in examples}, clear=True), \
                        patch.object(extract, "ONLY", []), \
                        patch.object(doctest.DocTestFinder, "find", side_effect=find), \
                        patch.object(extract, "uncollected_doctests", return_value=[]):
                    extract.main(target)
                corpus = read_doctest(target)
                # The normal expansion command uses the destination as its own
                # baseline; loading it before writing must preserve all records.
                with patch.dict(extract.MODULES, {m: "test" for m in examples}, clear=True), \
                        patch.object(extract, "ONLY", []), \
                        patch.object(doctest.DocTestFinder, "find", side_effect=find), \
                        patch.object(extract, "uncollected_doctests", return_value=[]):
                    extract.main(target, target)
                replayed = read_doctest(target)
                self.assertEqual(replayed["cases"], corpus["cases"])
                self.assertEqual(replayed["extraction"]["preservedReferences"], [])
        finally:
            signal.signal(signal.SIGALRM, handler)
        self.assertEqual([c["fn"] for c in corpus["cases"]], ["TR10", ".columnspace"])
        self.assertEqual([c["expected"] for c in corpus["cases"]], [expected_fu, expected_matrix])
        self.assertIn("\n", corpus["cases"][1]["expected"])
        self.assertNotIn("multiline-output", corpus["extraction"]["reasons"])
        self.assertEqual(corpus["extraction"]["reasons"]["unstable-result-representation"], 1)
        self.assertEqual(corpus["extraction"]["examined"],
                         len(corpus["cases"]) + sum(corpus["extraction"]["reasons"].values()))

    def test_reference_version_is_pinned(self):
        with patch.object(sympy, "__version__", "0.0.0"):
            with self.assertRaisesRegex(RuntimeError, "pinned to SymPy 1.14.0"):
                extract.main("unused.json")

    def test_expansion_preserves_anonymous_dummy_inputs(self):
        def record():
            dummy = sympy.Dummy(real=True)
            extract.DUMMY_IDS.clear()
            return {"module": "sympy.core.symbol", "src": "d.is_real", "fn": ".is_real",
                    "self": extract.ser(dummy), "args": [], "kwargs": {}, "expected": str(dummy.is_real)}
        old, fresh = record(), record()
        self.assertNotEqual(old, fresh)
        actual, preserved = extract.preserve_references([fresh], [old])
        self.assertIs(actual[0], old)
        self.assertEqual(len(preserved), 1)
        # The expected value remains part of the matching key.
        with self.assertRaises(ValueError):
            extract.preserve_references([{**fresh, "expected": "False"}], [old])

    def test_expansion_preserves_the_existing_sample_without_accepting_changed_results(self):
        def record(value):
            return {"module": "sympy.stats.rv", "src": "samp in N.pspace.domain.set",
                    "fn": ".__contains__", "self": extract.ser(sympy.S.Reals),
                    "args": [extract.ser(value)], "kwargs": {}, "expected": str(value in sympy.S.Reals)}
        old, fresh = record(1.25), record(2.5)
        snapshot = copy.deepcopy(old)
        actual, preserved = extract.preserve_references([fresh], [old])
        self.assertIs(actual[0], old)
        self.assertEqual(old, snapshot)
        self.assertEqual(len(preserved), 1)
        with self.assertRaises(ValueError):
            extract.preserve_references([{**fresh, "expected": "False"}], [old])

    def test_expansion_retains_occurrences_and_rejects_other_input_changes(self):
        old = {"module": "sympy.functions.elementary.trigonometric", "src": "sin(0)",
               "fn": "sin", "args": [extract.ser(sympy.Integer(0))], "expected": str(sympy.sin(0))}
        extra = {"module": "sympy.functions.elementary.trigonometric", "src": "sin(pi/2)",
                 "fn": "sin", "args": [extract.ser(sympy.pi / 2)], "expected": str(sympy.sin(sympy.pi / 2))}
        actual, preserved = extract.preserve_references([extra, copy.deepcopy(old)], [old])
        self.assertEqual(actual, [old, extra])
        self.assertIs(actual[0], old)
        self.assertEqual(preserved, [])
        with self.assertRaises(ValueError):
            extract.preserve_references([old], [old, old])
        with self.assertRaises(ValueError):
            extract.preserve_references([extra], [old])

    def test_expansion_preserves_legacy_matrix_storage_without_losing_value_checks(self):
        old = {"module": "sympy.matrices.common", "src": "B.has(x)", "fn": ".has",
               "self": extract.ser(sympy.Matrix([[1]])), "args": [extract.ser(sympy.Symbol("x"))],
               "kwargs": {}, "expected": "False"}
        fresh = {**old, "self": extract.ser(sympy.SparseMatrix([[1]]))}
        actual, preserved = extract.preserve_references([fresh], [old])
        self.assertIs(actual[0], old)
        self.assertEqual(len(preserved), 1)
        for changed in [
            {**fresh, "self": extract.ser(sympy.SparseMatrix([[2]]))},
            {**fresh, "expected": "True"}, {**fresh, "args": [extract.ser(sympy.Symbol("y"))]},
        ]:
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                extract.preserve_references([changed], [old])
        # Once storage metadata was recorded, it is part of the contract too.
        with self.assertRaises(ValueError):
            extract.preserve_references([old], [fresh])

    def test_expansion_preserves_legacy_unsupported_dmp_inputs(self):
        from sympy.polys.polyclasses import DMP
        receiver = extract.ser(sympy.Poly(sympy.Symbol("x")**2 + 1))
        old = {"module": "sympy.polys.polytools", "src": "a.per(DMP([ZZ(1), ZZ(1)], ZZ), gens=[y])",
               "fn": ".per", "self": receiver, "unsupportedArg": "DMP_Python",
               "expected": "Poly(y + 1, y, domain='ZZ')"}
        fresh = {k: v for k, v in old.items() if k != "unsupportedArg"}
        fresh.update(args=[extract.ser(DMP([sympy.ZZ(1), sympy.ZZ(1)], sympy.ZZ))],
                     kwargs={"gens": extract.ser([sympy.Symbol("y")])})
        actual, preserved = extract.preserve_references([fresh], [old])
        self.assertIs(actual[0], old)
        self.assertEqual(len(preserved), 1)
        for changed in [
            {**fresh, "self": extract.ser(sympy.Poly(sympy.Symbol("x")**2 + 2))},
            {**fresh, "expected": "Poly(y + 2, y, domain='ZZ')"},
            {**fresh, "src": "another_call()"}, {**fresh, "args": [extract.ser(1)]},
        ]:
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                extract.preserve_references([changed], [old])

    def test_expansion_preserves_legacy_number_index_iterator_and_callable_inputs(self):
        n = sympy.Symbol("n")
        base = {"module": "sympy.example", "src": "f(...)", "fn": "f", "kwargs": {}, "expected": "1"}
        old = {**base, "args": [{"t": "Rational", "p": "3", "q": "1"},
                                {"t": "Indexed", "base": extract.ser(n), "indices": []},
                                {"t": "Tuple", "items": [extract.ser(n)], "list": True}]}
        fresh = {**base, "args": [{"t": "Rational", "p": "3", "q": "1", "py": True},
                                  {"t": "Indexed", "base": {"t": "IndexedBase", "label": extract.ser(n)}, "indices": []},
                                  {"t": "Iterator", "items": [extract.ser(n)]}]}
        actual, preserved = extract.preserve_references([fresh], [old])
        self.assertIs(actual[0], old)
        self.assertEqual(len(preserved), 1)
        with self.assertRaises(ValueError):
            extract.preserve_references([{**fresh, "args": [{"t": "Rational", "p": "4", "q": "1", "py": True}]}], [old])
        legacy = {"module": base["module"], "src": base["src"], "fn": "f", "expected": "1", "args": [], "unsupportedArg": "type"}
        for kwargs in ({"key": {"t": "Type", "name": "int"}}, {"key": {"t": "Type", "name": "int"}, "f": {"t": "JsLambda", "params": [], "body": extract.ser(n)}}):
            actual, _ = extract.preserve_references([{**base, "args": [], "kwargs": kwargs}], [legacy])
            self.assertIs(actual[0], legacy)
        with self.assertRaises(ValueError):
            extract.preserve_references([{**base, "args": [], "kwargs": {"f": {"t": "JsLambda", "params": [], "body": extract.ser(n)}}}], [legacy])
        self.assertIsNone(extract.public_api_reason("prod", {"prod": __import__("math").prod}, set()))
        self.assertEqual(extract.public_api_reason("sqrt", {"sqrt": __import__("math").sqrt}, set()), "python-runtime-api")

    def test_refresh_replaces_reserialized_occurrences_in_place(self):
        base = {"module": "sympy.example", "fn": "f", "kwargs": {}}
        first = {**base, "src": "f(1)", "args": [{"t": "Rational", "p": "1", "q": "1"}], "expected": "1"}
        second = {**base, "src": "f(2)", "args": [extract.ser(sympy.Symbol("x"))], "expected": "x"}
        fresh = {**second, "args": [extract.ser(sympy.Symbol("x", real=True))]}
        extra = {**base, "src": "f(3)", "args": [], "expected": "3"}
        with self.assertRaises(ValueError):
            extract.preserve_references([first, fresh], [first, second])
        actual, preserved = extract.preserve_references([extra, fresh, first], [first, second], refresh=True)
        self.assertEqual(actual, [first, fresh, extra])
        self.assertEqual(preserved, [])
        with self.assertRaises(ValueError):
            extract.preserve_references([first], [first, second], refresh=True)
        omitted = [{"module": "sympy.example", "src": "f(2)", "reason": "private-api"}]
        self.assertEqual(extract.preserve_references([first], [first, second], refresh=True, omitted=omitted)[0], [first])
        # Legacy representations are replaced too.
        legacy = {**base, "src": "f(4)", "args": [{"t": "Rational", "p": "4", "q": "1"}], "expected": "4"}
        current = {**legacy, "args": [{"t": "Rational", "p": "4", "q": "1", "py": True}]}
        self.assertEqual(extract.preserve_references([current], [legacy], refresh=True)[0], [current])
        self.assertEqual(extract.preserve_references([current], [legacy])[0], [legacy])

    def test_expansion_preserves_simultaneous_replacement_map_order_only(self):
        x, y = sympy.symbols("x y")
        old = {"module": "sympy.core.symbol", "src": "eqs.xreplace(mapping)", "fn": ".xreplace",
               "self": extract.ser(x + y), "args": [extract.ser({x: 1, y: 2})], "expected": "3"}
        fresh = {**old, "args": [extract.ser({y: 2, x: 1})]}
        actual, preserved = extract.preserve_references([fresh], [old])
        self.assertIs(actual[0], old)
        self.assertEqual(len(preserved), 1)
        with self.assertRaises(ValueError):
            extract.preserve_references([{**fresh, "args": [extract.ser({y: 1, x: 2})]}], [old])
        # Sequential substitutions must not get the same order-insensitive rule.
        with self.assertRaises(ValueError):
            extract.preserve_references([{**fresh, "fn": ".subs"}], [{**old, "fn": ".subs"}])

    def test_builtin_projections_keep_the_projected_call(self):
        corpus = self.extract_examples('''
            >>> from sympy import primerange, satisfiable, divisors, factorint, SeqFormula
            >>> from sympy.abc import A, B, n
            >>> list(primerange(7, 19))
            [7, 11, 13, 17]
            >>> len(list(primerange(7, 19)))
            4
            >>> sorted(divisors(6, generator=True))
            [1, 2, 3, 6]
            >>> sorted(factorint(12).items())
            [(2, 2), (3, 1)]
            >>> models = satisfiable(A | B, all_models=True)
            >>> len(next(models))
            2
            >>> models = satisfiable(A & B, all_models=True)
            >>> next(models)
            {A: True, B: True}
            >>> next(models)
            Traceback (most recent call last):
            ...
            StopIteration
            >>> s = SeqFormula(n**2, (n, 0, 2))
            >>> n + 1
            n + 1
            >>> list(s)
            [0, 1, 4]
            >>> list(i for i in primerange(7, 19))
            [7, 11, 13, 17]
        ''', 'sympy.ntheory.generate')
        drawn, exhausted = [c for c in corpus['cases'] if c['src'] == 'next(models)']
        cases = {c['src']: c for c in corpus['cases'] if c is not exhausted}
        self.assertEqual((exhausted['fn'], exhausted['iteratorItem'], exhausted['raises']), ('satisfiable', 1, 'StopIteration'))
        self.assertEqual((cases['list(primerange(7, 19))']['fn'], cases['list(primerange(7, 19))']['post']), ('primerange', 'list'))
        self.assertEqual(cases['list(primerange(7, 19))']['expected'], '[7, 11, 13, 17]')
        self.assertEqual(cases['len(list(primerange(7, 19)))']['post'], 'iterated-length')
        self.assertEqual(cases['sorted(divisors(6, generator=True))']['post'], 'sorted')
        self.assertEqual((cases['next(models)']['fn'], cases['next(models)']['iteratorItem']), ('satisfiable', 0))
        self.assertNotIn('post', cases['next(models)'])
        omitted = {o['src']: (o['reason'], o.get('detail')) for o in corpus['extraction']['omitted']}
        self.assertEqual(omitted['sorted(factorint(12).items())'],
                         ('not-exported-api', 'builtins.sorted: Python ordering of items other than integers or strings'))
        self.assertEqual(omitted['len(next(models))'][0], 'not-exported-api')
        self.assertEqual(omitted['list(s)'], ('not-exported-api', 'builtins.list: the operand is a saved object, not the result of a call'))
        self.assertEqual(omitted['list(i for i in primerange(7, 19))'],
                         ('not-exported-api', 'builtins.list: the operand is a Python expression, not the result of a call'))

    def test_consecutive_next_examples_record_the_position_of_the_item(self):
        corpus = self.extract_examples('''
            >>> from sympy.ntheory.continued_fraction import continued_fraction_iterator
            >>> from sympy import Rational
            >>> it = continued_fraction_iterator(Rational(3, 8))
            >>> next(it)
            0
            >>> next(it)
            2
            >>> list(it)
            [1, 2]
        ''', 'sympy.ntheory.continued_fraction')
        self.assertEqual([(c['fn'], c['iteratorItem'], c['expected']) for c in corpus['cases']],
                         [('continued_fraction_iterator', 0, '0'), ('continued_fraction_iterator', 1, '2')])
        omitted, = corpus['extraction']['omitted']
        self.assertEqual(omitted['detail'], 'builtins.list: the iterator was advanced before the call')

    def test_design_differences_and_values_of_private_or_python_calls_are_omitted(self):
        corpus = self.extract_examples('''
            >>> from sympy import Expr, Predicate, Q, Integer, Function, sift, pi, E
            >>> from sympy.utilities.lambdify import implemented_function, _imp_namespace
            >>> from sympy.abc import x
            >>> f = implemented_function(Function('f'), lambda x: x+1)
            >>> namespace = _imp_namespace(f(x))
            >>> sorted(namespace.keys())
            ['f']
            >>> set(sift([Integer(1), pi, E - pi], lambda x: x.is_rational).keys())
            {False, True, None}
            >>> Expr().kind
            UndefinedKind
            >>> Q.P = Predicate("P")
            >>> Q.P.register(Integer)(lambda expr, assump: True)
            Traceback (most recent call last):
              ...
            TypeError: <class 'sympy.assumptions.assume.UndefinedPredicate'> cannot be dispatched.
            >>> namespace = sift([1, 2], lambda x: x > 1)
            >>> sorted(namespace.keys())
            [False, True]
        ''', 'sympy.utilities.iterables')
        omitted = [(o['src'], o['reason'], o.get('detail')) for o in corpus['extraction']['omitted'] if o['reason'] != 'statement-or-setup']
        self.assertEqual(omitted, [
            ('sorted(namespace.keys())', 'private-api', 'sympy.utilities.lambdify._imp_namespace: its result'),
            ('set(sift([Integer(1), pi, E - pi], lambda x: x.is_rational).keys())', 'not-exported-api', 'builtins.dict.keys: a method of a Python dict'),
            ('Expr().kind', 'design-difference', 'Expr (sympy.core.expr): ' + extract.ABSTRACT_DETAIL),
            ('Q.P.register(Integer)(lambda expr, assump: True)', 'design-difference', extract.UNDEFINED_PREDICATE_DETAIL),
            # a name assigned again no longer holds the private result
            ('sorted(namespace.keys())', 'not-exported-api', 'builtins.sorted: Python ordering of items other than integers or strings'),
        ])
        self.assertFalse(extract.undefined_predicate('undefined_name', {}))

    def test_callees_resolve_to_their_defining_module_or_get_a_detail(self):
        corpus = self.extract_examples('''
            >>> from sympy import poly, Function, lambdify, sin, pi
            >>> from sympy.polys.dispersion import dispersion
            >>> from sympy.functions.elementary.trigonometric import _pi_coeff
            >>> from sympy.abc import x
            >>> dispersion(poly(x*(x + 3), x))
            3
            >>> from sympy.core.random import seed
            >>> seed(1)
            >>> _pi_coeff(3*x*pi)
            3*x
            >>> type(sin(x))
            sin
            >>> def twice(e):
            ...     return 2*e
            >>> twice(x)
            2*x
            >>> _x = sin(x)
            >>> _x.is_real
            >>> _x.args
            (x,)
            >>> f = Function('f')
            >>> f(x)
            f(x)
            >>> g = lambdify(x, x**2)
            >>> g(3)
            9
            >>> g(4)
            16
            >>> print(x + x)
            2*x
            >>> print(x)
            x
        ''', 'sympy.polys.polytools')
        cases = {c['src']: c for c in corpus['cases']}
        self.assertEqual(cases['dispersion(poly(x*(x + 3), x))']['fn'], 'dispersion')
        self.assertNotIn('seed', [c['fn'] for c in corpus['cases']])
        self.assertEqual(cases['_x.args']['fn'], '.args')
        self.assertEqual((cases['f(x)']['fn'], cases['f(x)']['self']), ('.__call__', extract.ser(sympy.Function('f'))))
        for src, argument in (('g(3)', 3), ('g(4)', 4)):
            self.assertEqual(cases[src]['fn'], 'lambdify')
            self.assertEqual(cases[src]['resultOperations'], [{'fn': '.__call__', 'args': [extract.ser(argument)], 'kwargs': {}}])
        self.assertEqual((cases['print(x + x)']['fn'], cases['print(x + x)']['text']), ('.__add__', True))
        omitted = {o['src']: (o['reason'], o.get('detail')) for o in corpus['extraction']['omitted']}
        self.assertEqual(omitted['_pi_coeff(3*x*pi)'], ('private-api', 'sympy.functions.elementary.trigonometric._pi_coeff'))
        self.assertEqual(omitted['type(sin(x))'], ('not-exported-api', 'builtins.type'))
        self.assertEqual(omitted['twice(x)'], ('not-exported-api', 'a Python function defined by the example'))
        self.assertEqual(omitted['print(x)'], ('not-exported-api', 'builtins.print: the printed value is not the result of a call'))

    def test_private_functions_with_a_public_counterpart_are_recorded_by_its_name(self):
        corpus = self.extract_examples('''
            >>> from sympy.combinatorics.permutations import _af_rmul, _af_parity, _af_new
            >>> _af_rmul([1, 0, 2], [0, 2, 1])
            [1, 2, 0]
            >>> _af_parity([3, 2, 0, 1])
            1
            >>> _af_new([1, 0])
            Permutation(0, 1)
        ''', 'sympy.combinatorics.permutations')
        self.assertEqual(sorted(c['fn'] for c in corpus['cases']), ['af_parity', 'af_rmul'])
        omitted = {o['src']: o['reason'] for o in corpus['extraction']['omitted']}
        self.assertEqual(omitted['_af_new([1, 0])'], 'private-api')

    def test_documented_domain_linsolve_helpers_are_measured(self):
        names = extract.subpackage_public("sympy.polys.matrices.linsolve")
        for name in ("_linsolve", "_linear_eq_to_dict", "_lin_eq2dict", "sympy_dict_to_dm"):
            self.assertIn(name, names)
            self.assertIsNone(extract.public_api_reason(name, {}, names))
        self.assertNotIn("_linsolve", extract.subpackage_public("sympy.polys.matrices.sdm"))

    def test_underscore_is_the_last_displayed_value_of_the_session(self):
        corpus = self.extract_examples("""
            >>> from sympy import factor, expand, symbols
            >>> x = symbols('x')
            >>> factor(x**2 - 1)
            (x - 1)*(x + 1)
            >>> expand(_)
            x**2 - 1
            >>> print(factor(_))
            (x - 1)*(x + 1)
            >>> expand(_ + 1)
            x**2
            >>> y = x + 2; y
            x + 2
            >>> expand(_**2)
            x**2 + 4*x + 4
        """)
        cases = {c["src"]: c for c in corpus["cases"]}
        # the argument is the value displayed before the example, not the example's own result
        self.assertEqual(cases["expand(_)"]["args"], [extract.ser((sympy.Symbol("x") - 1) * (sympy.Symbol("x") + 1))])
        # print() displays nothing: `_` is still the expanded polynomial
        self.assertEqual(cases["expand(_ + 1)"]["args"], [extract.ser(sympy.Symbol("x")**2)])
        # a statement that ends in an expression displays it
        self.assertEqual(cases["expand(_**2)"]["expected"], "x**2 + 4*x + 4")
        # the statement runs as setup and its last expression is the display
        self.assertEqual((cases["y = x + 2; y"]["fn"], cases["y = x + 2; y"]["expected"]), (".__add__", "x + 2"))
        self.assertEqual(corpus["extraction"]["omitted"], [])

    def test_underscore_does_not_leak_between_docstrings_and_a_global_shadows_it(self):
        corpus = self.extract_examples([">>> factor(4)\n4\n", ">>> factor(_)\n4\n",
                                        ">>> _ = 5\n>>> factor(6)\n6\n>>> factor(_)\n5\n"])
        self.assertEqual([(c["src"], c["expected"]) for c in corpus["cases"]],
                         [("factor(4)", "4"), ("factor(6)", "6"), ("factor(_)", "5")])
        self.assertEqual([(o["src"], o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]],
                         [("factor(_)", "reference-exception",
                           "the reference raises NameError where SymPy documents a result (name '_' is not defined)")])

    def test_documented_tracebacks_are_raising_cases(self):
        corpus = self.extract_examples("""
            >>> from sympy import Poly, Rational, exquo, symbols, sqrt
            >>> x = symbols('x')
            >>> exquo(x**2 + 1, 2*x - 4)
            Traceback (most recent call last):
            ...
            ExactQuotientFailed: 2*x - 4 does not divide x**2 + 1
            >>> Poly(x**2 + 1, x).exquo(Poly(2*x - 4, x))
            Traceback (most recent call last):
            ...
            sympy.polys.polyerrors.ExactQuotientFailed: 2*x - 4 does not divide x**2 + 1
            >>> x + '1'
            Traceback (most recent call last):
            ...
            TypeError: unsupported operand type(s) for +: 'Symbol' and 'str'
            >>> Poly(1/x, x).degree()
            Traceback (most recent call last):
            ...
            PolynomialError: 1/x contains an element of the set of generators.
            >>> Poly(x, x).revert(Poly(1/x, x).degree())
            Traceback (most recent call last):
            ...
            PolynomialError: 1/x contains an element of the set of generators.
            >>> sqrt(x)
            Traceback (most recent call last):
            ...
            TypeError: bad arguments
            >>> exquo(x**2 + 1, 2*x - 4)
            Traceback (most recent call last):
            ...
            ValueError: another error
            >>> (x < 1) and (x < 2)
            Traceback (most recent call last):
            ...
            TypeError: cannot determine truth value of Relational
        """)
        self.assertEqual([(c["src"], c["fn"], c["raises"], c["expected"]) for c in corpus["cases"]], [
            ("exquo(x**2 + 1, 2*x - 4)", "exquo", "ExactQuotientFailed", "None"),
            ("Poly(x**2 + 1, x).exquo(Poly(2*x - 4, x))", ".exquo", "ExactQuotientFailed", "None"),
            ("x + '1'", ".__add__", "TypeError", "None"),
            # the receiver raises by itself: that call is the raising one
            ("Poly(1/x, x).degree()", "Poly", "PolynomialError", "None"),
            ("Poly(x, x).revert(Poly(1/x, x).degree())", "Poly", "PolynomialError", "None"),
        ])
        self.assertEqual(corpus["cases"][1]["self"], extract.ser(sympy.Poly(sympy.Symbol("x")**2 + 1)))
        self.assertEqual([(o["src"], o["reason"], o.get("detail")) for o in corpus["extraction"]["omitted"]], [
            ("sqrt(x)", "reference-did-not-raise", "SymPy documents an exception and the reference returns a value"),
            ("exquo(x**2 + 1, 2*x - 4)", "reference-exception",
             "the reference raises ExactQuotientFailed where SymPy documents ValueError"),
            ("(x < 1) and (x < 2)", "non-call-expression", "the documented exception comes from Python (an operator, a truth test or a name), not from a call"),
        ])

    def test_raising_examples_that_python_decides_are_not_cases(self):
        corpus = self.extract_examples("""
            >>> from sympy import sympify, symbols, Integer
            >>> x = symbols('x')
            >>> class Something: pass
            >>> sympify(Something())
            Traceback (most recent call last):
            ...
            SympifyError: SympifyError: <Something object>
            >>> d = {x: 1}
            >>> d[x + 1]
            Traceback (most recent call last):
            ...
            KeyError: x + 1
        """)
        self.assertEqual(corpus["cases"], [])
        self.assertEqual([(o["src"], o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]], [
            ("sympify(Something())", "python-runtime-api", "an instance of the Python class Something that the docstring defines"),
            ("d[x + 1]", "python-runtime-api", "the documented exception is raised by Python's dict, not by a SymPy operation"),
        ])

    def test_undocumented_exceptions_name_their_cause(self):
        corpus = self.extract_examples("""
            >>> from sympy import factor
            >>> import module_that_is_not_installed as missing
            >>> missing.value
            3
            >>> missing + 1
            3
            >>> factor()
            3
        """)
        self.assertEqual(corpus["cases"], [])
        self.assertEqual([(o["src"], o["detail"]) for o in corpus["extraction"]["omitted"]], [
            ("missing.value", "an earlier statement of the docstring fails in the reference "
                              "(ModuleNotFoundError: No module named 'module_that_is_not_installed')"),
            ("missing + 1",
             "an earlier statement of the docstring fails in the reference "
             "(ModuleNotFoundError: No module named 'module_that_is_not_installed')"),
            ("factor()", "the reference raises TypeError where SymPy documents a result "
                         "(factor() missing 1 required positional argument: 'f')"),
        ])

    def test_results_that_are_not_expressions_are_compared_by_their_str(self):
        def outcome(module, source):
            corpus = self.extract_examples(source, module=module)
            omitted = [(o["reason"], o.get("detail")) for o in corpus["extraction"]["omitted"] if o["reason"] != "statement-or-setup"]
            return [c["expected"] for c in corpus["cases"]], omitted
        self.assertEqual(outcome("sympy.core.expr", """
            >>> from sympy import symbols, Interval, symarray
            >>> x, y = symbols('x y')
            >>> Interval(1, 2).kind
            SetKind(NumberKind)
            >>> (x*y).func
            <class 'sympy.core.mul.Mul'>
            >>> symarray('a', (2, 2))
            [[a_0_0 a_0_1]
             [a_1_0 a_1_1]]
            >>> Interval(1, 2).kind.__class__
            <class 'sympy.sets.sets.SetKind'>
        """), (["SetKind(NumberKind)", "<class 'sympy.core.mul.Mul'>", "[[a_0_0, a_0_1], [a_1_0, a_1_1]]"],
               [("non-call-expression", "private-attribute:__class__")]))
        self.assertEqual(outcome("sympy.core.exprtools", """
            >>> from sympy.core.exprtools import Factors
            >>> from sympy.abc import x, y
            >>> Factors(x**2*y)
            Factors({x: 2, y: 1})
            >>> Factors(x*y).gens
            frozenset({x, y})
        """)[1], [])
        # the class of a matrix argument decides the result of classof and func_name: the trees record it
        corpus = self.extract_examples("""
            >>> from sympy import Matrix, ImmutableMatrix
            >>> from sympy.matrices.matrixbase import classof
            >>> from sympy.utilities.misc import func_name
            >>> classof(Matrix([1]), ImmutableMatrix([1]))
            <class 'sympy.matrices.immutable.ImmutableDenseMatrix'>
            >>> func_name(Matrix.diag(1, cls=ImmutableMatrix))
            'ImmutableDenseMatrix'
        """, module="sympy.matrices.matrixbase")
        self.assertEqual([(c["fn"], c["expected"], [a.get("matrixClass") for a in c["args"]]) for c in corpus["cases"]], [
            ("classof", "<class 'sympy.matrices.immutable.ImmutableDenseMatrix'>", ["MutableDenseMatrix", "ImmutableDenseMatrix"]),
            ("func_name", "ImmutableDenseMatrix", ["ImmutableDenseMatrix"]),
        ])
        # an undefined function displays its name
        self.assertEqual(outcome("sympy.core.function", """
            >>> from sympy import Function
            >>> f = Function('f')
            >>> f
            f
        """), (["f"], []))
        # hyperexpand operators are displayed by their str inside the list of a plan
        self.assertEqual(outcome("sympy.simplify.hyperexpand", """
            >>> from sympy import S
            >>> from sympy.simplify.hyperexpand import devise_plan, Hyper_Function, reduce_order
            >>> devise_plan(Hyper_Function((2,), ()), Hyper_Function((1,), ()), S('z'))
            [<Increment upper 1.>]
            >>> reduce_order(Hyper_Function((1,), (1,)))
            (Hyper_Function((), ()), [<Reduce order by cancelling upper 1 with lower 1.>])
        """), (["[<Increment upper 1.>]", "(Hyper_Function((), ()), [<Reduce order by cancelling upper 1 with lower 1.>])"], []))
        self.assertIsNone(extract.operator_display([1, (2,)]))
        self.assertIsNone(extract.operator_display([object()]))
        self.assertEqual(extract.unverifiable_class_result({"fn": ".func"}, sympy.sets.sets.SetKind),
                         "sympy.sets.sets.SetKind: a class that SymPy does not export")
        self.assertEqual(extract.address_detail(object()), "the result prints with the memory address of an object")
        self.assertFalse(extract.printed_result_type(object()))

    def test_printed_str_and_repr_of_a_call_or_a_saved_result(self):
        corpus = self.extract_examples("""
            >>> import sympy
            >>> from sympy import Interval, Symbol, Function
            >>> from sympy.categories.diagram_drawing import ArrowStringDescription
            >>> x = Symbol('x')
            >>> print(repr(Interval(0, 1)))
            Interval(0, 1)
            >>> astr = ArrowStringDescription(unit="mm", curving=None, curving_amount=None, looping_start=None,
            ...     looping_end=None, horizontal_direction="d", vertical_direction="r", label_position="_", label="f")
            >>> print(str(astr))
            \\ar[dr]_{f}
            >>> astr.label = "g"
            >>> print(str(astr))
            \\ar[dr]_{g}
            >>> print(sympy.srepr(Function('f')(x).func))
            Function('f')
            >>> print(repr(x))
            x
        """, module="sympy.categories.diagram_drawing")
        self.assertEqual([(c["src"], c["fn"], c.get("post"), c["expected"], c.get("text")) for c in corpus["cases"]], [
            ("print(repr(Interval(0, 1)))", "Interval", "repr", "Interval(0, 1)", None),
            ("print(str(astr))", "ArrowStringDescription", "str", "\\ar[dr]_{f}", None),
            ("print(str(astr))", "ArrowStringDescription", "str", "\\ar[dr]_{g}", None),
            ("print(sympy.srepr(Function('f')(x).func))", "srepr", None, "Function('f')", True),
        ])
        self.assertEqual(corpus["cases"][1]["kwargs"]["label"], {"t": "Str", "v": "f"})
        # an attribute assigned after the call is an in-place step of the record
        self.assertEqual(corpus["cases"][2]["resultOperations"], [
            {"fn": ".__setattr__", "args": [{"t": "Str", "v": "label"}, {"t": "Str", "v": "g"}], "kwargs": {}, "inPlace": True}])
        self.assertNotIn("resultOperations", corpus["cases"][1])
        self.assertEqual([(o["src"], o["reason"], o.get("detail")) for o in corpus["extraction"]["omitted"]
                          if o["reason"] == "printing-expression"], [
            ("print(repr(x))", "printing-expression", extract.DETACHED_OBJECT_DETAIL),
        ])
        corpus = self.extract_examples("""
            >>> from sympy.integrals.manualintegrate import integral_steps
            >>> from sympy.abc import x
            >>> print(repr(integral_steps(x, x)))
            PowerRule(integrand=x, variable=x, base=x, exp=1)
        """, module="sympy.integrals.manualintegrate")
        self.assertEqual([(c["fn"], c["post"], c["expected"]) for c in corpus["cases"]],
                         [("integral_steps", "repr", "PowerRule(integrand=x, variable=x, base=x, exp=1)")])
        self.assertEqual([o for o in corpus["extraction"]["omitted"] if o["reason"] != "statement-or-setup"], [])

    def test_integer_sweeps_are_recorded_as_bitmaps(self):
        corpus = self.extract_examples("""
            >>> from sympy.ntheory.primetest import is_euler_pseudoprime, isprime
            >>> for n in range(1, 1200):
            ...     if is_euler_pseudoprime(n, 2) and not isprime(n):
            ...         print(n)
            341
            561
            1105
            >>> for n in range(1, 1200):
            ...     if is_euler_pseudoprime(n, 2) and not isprime(n):
            ...         print(n)
            341
        """, module="sympy.ntheory.primetest")
        rows = [(c["fn"], c["expected"], c["integerInputs"]["position"], c["args"][0]["p"]) for c in corpus["cases"]]
        self.assertEqual(rows, [("is_euler_pseudoprime", "False", 0, "1"), ("is_euler_pseudoprime", "True", 0, "2"),
                                ("isprime", "False", 0, "341"), ("isprime", "True", 0, "2")])

        def integers(case):
            bits = base64.b64decode(case["integerInputs"]["bits"])
            return [case["integerInputs"]["start"] + 8 * i + b for i, byte in enumerate(bits) for b in range(8) if byte >> b & 1]
        true, composite, prime = (integers(corpus["cases"][i]) for i in (1, 2, 3))
        self.assertEqual(composite, [341, 561, 1105])
        self.assertEqual(sorted(composite + prime), true)
        self.assertEqual(len(integers(corpus["cases"][0])) + len(true), 1199)
        # a display that differs from what the loop prints is not a reference
        self.assertEqual([(o["reason"], o.get("detail")) for o in corpus["extraction"]["omitted"] if o["src"].startswith("for")],
                         [("statement-or-setup", "Python control flow or statements compute the printed value")])

    def test_names_bound_by_callable_objects_projections_and_python_classes(self):
        corpus = self.extract_examples("""
            >>> from sympy import GF, symbols
            >>> from sympy.logic.boolalg import truth_table
            >>> x, y = symbols('x y')
            >>> K = GF(5)
            >>> a = K(3)
            >>> a
            3 mod 5
            >>> values = truth_table(x >> y, [y, x], input=False)
            >>> values = list(values)
            >>> values
            [True, False, True, True]
            >>> class Mine:
            ...     def __init__(self, v): self.v = v
            ...     def __repr__(self): return "Mine"
            >>> m = Mine(1)
            >>> m
            Mine
        """, module="sympy.polys.domains.finitefield")
        self.assertEqual([(c["src"], c["fn"], c.get("post"), c["expected"]) for c in corpus["cases"]], [
            ("a", ".__call__", None, "3 mod 5"), ("values", "truth_table", "list", "[True, False, True, True]")])
        self.assertEqual([(o["src"], o["reason"], o.get("detail")) for o in corpus["extraction"]["omitted"] if o["src"] == "m"], [
            ("m", "non-call-expression", "unbound-name: the name holds the result of a Python class defined by the example")])

    def test_stateful_receivers_are_the_call_and_the_operations_that_built_them(self):
        corpus = self.extract_examples("""
            >>> from sympy.solvers.diophantine.diophantine import DiophantineSolutionSet
            >>> from sympy.abc import x, y, t, u
            >>> s1 = DiophantineSolutionSet([x, y], [t, u])
            >>> s1.add((t, u))
            >>> s2 = DiophantineSolutionSet([x, y], [t, u])
            >>> s2.add((3, 4))
            >>> s1.update(*s2)
            >>> s1
            {(3, 4), (t, u)}
            >>> list(s1.dict_iterator())
            [{x: 3, y: 4}, {x: t, y: u}]
            >>> s1(1)
            {(1, u), (3, 4)}
        """, module="sympy.solvers.diophantine.diophantine")
        cases = [c for c in corpus["cases"] if c["fn"] == "DiophantineSolutionSet"]
        self.assertEqual([(c["src"], [step["fn"] for step in c["resultOperations"]], c.get("post")) for c in cases], [
            ("s1", [".add", ".update"], None),
            ("list(s1.dict_iterator())", [".add", ".update", ".dict_iterator"], "list"),
            ("s1(1)", [".add", ".update", ".__call__"], None)])
        self.assertEqual(cases[0]["resultOperations"][1]["args"],
                         [{"t": "Tuple", "items": [{"t": "Rational", "p": "3", "q": "1"}, {"t": "Rational", "p": "4", "q": "1"}]}])
        self.assertEqual(cases[1]["expected"], "[{x: 3, y: 4}, {x: t, y: u}]")
        corpus = self.extract_examples("""
            >>> from sympy.combinatorics import free_group
            >>> from sympy.combinatorics.fp_groups import FpGroup, low_index_subgroups
            >>> F, x, y = free_group("x, y")
            >>> f = FpGroup(F, [x**2, y**3, (x*y)**4])
            >>> L = low_index_subgroups(f, 2)
            >>> for coset_table in L:
            ...     print(coset_table.table)
            [[0, 0, 0, 0]]
            [[1, 1, 0, 0], [0, 0, 1, 1]]
        """, module="sympy.combinatorics.fp_groups")
        self.assertEqual([(c["fn"], c["resultOperations"], c["expected"]) for c in corpus["cases"] if "resultOperations" in c], [
            ("low_index_subgroups", [{"fn": ".table", "pick": 0, "args": [], "kwargs": {}}], "[[0, 0, 0, 0]]"),
            ("low_index_subgroups", [{"fn": ".table", "pick": 1, "args": [], "kwargs": {}}], "[[1, 1, 0, 0], [0, 0, 1, 1]]")])

    def test_product_order_of_python_callables_is_omitted(self):
        corpus = self.extract_examples("""
            >>> from sympy.polys.orderings import lex, grlex, ProductOrder
            >>> P = ProductOrder((lex, lambda m: m[:2]), (grlex, lambda m: m[2:]))
            >>> P((2, 1, 1, 0, 0)) > P((1, 10, 0, 2, 0))
            True
        """, module="sympy.polys.orderings")
        self.assertEqual([(o["reason"], o.get("detail")) for o in corpus["extraction"]["omitted"] if o["src"].startswith("P(")],
                         [("not-exported-api", extract.PRODUCT_ORDER_DETAIL)])

    def test_python_statements_and_code_printers_are_not_cases(self):
        corpus = self.extract_examples("""
            >>> from sympy import symbols, latex, ccode, Add, Expr
            >>> from sympy.core.add import add
            >>> import threading
            >>> x = symbols('x')
            >>> a = [2, 1]
            >>> a.sort()
            >>> d = {}
            >>> d.update({x: 1})
            >>> thread = threading.Thread(target=lambda: None)
            >>> thread.start()
            >>> thread.join()
            >>> class NewAdd(Expr, Add): pass
            >>> add.register_handlerclass((Add, NewAdd), NewAdd)
            >>> print(latex(int))
            \\mathtt{\\text{<class 'int'>}}
            >>> ccode(x + 1)
            'x + 1'
            >>> latex(x)
            'x'
        """)
        self.assertEqual([c["src"] for c in corpus["cases"]],
                         ["latex(x)"])
        self.assertEqual(corpus["extraction"]["reasons"]["python-runtime-api"], 5)
        self.assertEqual([(o["src"], o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]], [
            ("print(latex(int))", "python-runtime-api",
             "the argument is the Python builtin class int: the output is Python's repr of the class"),
            ("ccode(x + 1)", "not-exported-api", "sympy.printing.codeprinter.ccode: " + extract.CODE_GENERATION_DETAIL),
        ])
        self.assertEqual(extract.python_statement_detail({}, ast.parse("add.register_handlerclass((Add,), Add)", mode="eval").body,
                                                         {"add": sympy.core.add.add}, None, False),
                         ("not-exported-api", "sympy.core.operations.AssocOpDispatcher.register_handlerclass: symjs has no "
                                              "dispatcher of handler classes for Add and Mul"))

    def test_in_place_matrix_methods_record_the_receiver_after_the_call(self):
        corpus = self.extract_examples("""
            >>> from sympy import Matrix, ImmutableMatrix, symbols
            >>> x = symbols('x')
            >>> A = Matrix([x**2 - x, 0])
            >>> A.simplify()
            >>> A.simplify() == A.simplify()
            True
            >>> ImmutableMatrix([x**2 - x]).simplify()
            Matrix([[x*(x - 1)]])
        """, module="sympy.matrices.repmatrix")
        self.assertEqual([(c["src"], c["expected"], c.get("selfAfter")) for c in corpus["cases"]], [
            ("A.simplify()", "None", "Matrix([[x*(x - 1)], [0]])"),
            ("A.simplify() == A.simplify()", "None", "Matrix([[x*(x - 1)], [0]])"),
            ("A.simplify() == A.simplify()", "None", "Matrix([[x*(x - 1)], [0]])"),
            ("ImmutableMatrix([x**2 - x]).simplify()", "Matrix([[x*(x - 1)]])", None),
        ])

    def test_members_of_saved_instances_of_private_classes_are_private(self):
        corpus = self.extract_examples("""
            >>> from sympy.polys.rootoftools import _pure_key_dict
            >>> from sympy.abc import x, y
            >>> P = _pure_key_dict()
            >>> P[x] = 1
            >>> P[y]
            1
            >>> x + 1 in P
            False
        """, module="sympy.polys.rootoftools")
        self.assertEqual(corpus["cases"], [])
        self.assertEqual([(o["src"], o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]], [
            ("P[y]", "private-api", "sympy.polys.rootoftools._pure_key_dict.__getitem__"),
            ("x + 1 in P", "private-api", "sympy.polys.rootoftools._pure_key_dict.__contains__"),
        ])

    def test_examples_without_a_reference_say_why(self):
        corpus = self.extract_examples("""
            >>> from sympy import factor
            >>> factor(4)  # doctest: +SKIP
            4
            >>> factor(4)
            Integer(...)
        """)
        self.assertEqual([(o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]],
                         [("upstream-skip", extract.SKIP_DETAIL), ("illustrative-output", extract.ELIDED_DETAIL)])
        corpus = self.extract_examples(">>> from sympy import plot, Symbol\n>>> plot(Symbol('x'))\nPlot object\n",
                                       module="sympy.plotting.plot")
        self.assertEqual([(o["reason"], o["detail"]) for o in corpus["extraction"]["omitted"]],
                         [("rendering-backend-construction", extract.RENDERING_DETAIL)])


if __name__ == "__main__":
    unittest.main()
