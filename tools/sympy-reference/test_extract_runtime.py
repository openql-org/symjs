"""Regression tests for observations that depend on the original producer and comparator."""
import ast
import textwrap
import unittest
from unittest.mock import patch

import extract_unittest as extract


class RuntimeObservationTests(unittest.TestCase):
    def capture(self, source, group, module="sympy.core.tests.test_runtime_fixture"):
        source = textwrap.dedent(source)
        sites = {(module, n.lineno): group for n in ast.walk(ast.parse(source)) if isinstance(n, ast.Assert)}
        with patch.object(extract, "runtime_groups", return_value=sites):
            events, tests, _ = extract.execute_source(source, module, module.split(".")[1], "<fixture>")
        self.assertEqual([t["status"] for t in tests], ["completed"], tests)
        return events

    def test_tree_paths_and_separate_comparison_printer(self):
        rows = self.capture("""
            from sympy import Symbol
            from sympy.printing.mathml import MathMLContentPrinter
            def test_tree():
                p = MathMLContentPrinter()
                x = Symbol("x")
                root = p._print(x**2)
                children = root.childNodes
                assert len(children) == 3
                assert children[1].nodeName in ["ci", "cn"]
                assert children[2].childNodes[0].nodeValue == "2"
                assert children[1].toxml() == p._print(x).toxml()
        """, "MathML content and presentation", "sympy.printing.tests.test_mathml")
        self.assertEqual([r["mathmlNode"]["path"] for r in rows], [[], [1], [2, 0], [1]])
        self.assertEqual(rows[1]["textOperands"], ["ci", "cn"])
        self.assertEqual(rows[-1]["mathmlNode"]["compare"]["expr"]["name"], "x")

    def test_numeric_sample_preserves_rewrite_and_real_axis(self):
        rows = self.capture("""
            from sympy import Symbol, dirichlet_eta, zeta
            from sympy.core.random import verify_numerically
            def test_identity():
                x = Symbol("x")
                assert verify_numerically(dirichlet_eta(x), dirichlet_eta(x).rewrite(zeta), x, tol=2e-7, a=2, b=0, c=3, d=0)
        """, "Numerical identities")
        r, = rows
        self.assertEqual(r["fn"], "verify_at_point")
        lhs, rhs, points, tolerance = r["args"]
        self.assertEqual(lhs["name"], "dirichlet_eta")
        self.assertEqual(rhs["name"], "rewrite")
        self.assertEqual(rhs["args"][0], lhs)
        variable, point = points["items"][0]["items"]
        self.assertEqual(variable["name"], "x")
        self.assertTrue(2 <= float(point["v"]) <= 3)
        self.assertEqual(float(tolerance["v"]), 2e-7)

    def test_callable_invocation_retains_complex_argument_and_bound(self):
        rows = self.capture("""
            import cmath
            from sympy import Symbol, lambdify, cos
            def test_f():
                x = Symbol("x")
                f = lambdify(x, cos(x), "cmath")
                assert abs(f(1j) - cmath.cos(1j)) < 1e-15
        """, "Lambdified numerical functions")
        case, = rows
        self.assertEqual(case["fn"], "lambdify_at")
        self.assertEqual(case["lambdified"]["values"], [[0, 1]])
        self.assertEqual(case["lambdified"]["tolerance"], 1e-15)
        self.assertEqual(case["args"][1]["name"], "cos")

    def test_host_type_omission_and_real_constructor(self):
        rows = self.capture("""
            from sympy import MatrixSymbol, Adjoint
            def test_head():
                x = MatrixSymbol("X", 2, 2)
                assert isinstance(Adjoint(x), Adjoint)
                assert isinstance([x], list)
        """, "Matrix, tensor and vector result classes")
        self.assertEqual(rows[0]["post"], "class:Adjoint")
        self.assertEqual(rows[1]["reason"], "python-runtime-api")
        self.assertIn("Matrix, tensor and vector", rows[1]["detail"])

    def test_no_implemented_function_without_callback(self):
        rows = self.capture("""
            from sympy.utilities.lambdify import implemented_function
            def test_f():
                f = implemented_function('f', lambda x: x**2)
                assert f(f(2)).evalf() == 16.0
        """, "Computed scalar or symbolic relation")
        self.assertIn("Python callback", rows[0]["detail"])

    def test_out_of_scope_assertion_still_executes(self):
        rows = self.capture("""
            def test_host():
                assert isinstance([1], list)
        """, "Host scalar/container classes")
        self.assertEqual(rows[0]["detail"], "Host scalar/container classes")

    def test_python_operation_on_a_bound_result_is_a_step_of_the_call(self):
        rows = self.capture("""
            from sympy import bernoulli, cse, Symbol
            def test_f():
                b = bernoulli(20)
                assert b.p % 10**3 == 389
                x = Symbol("x")
                substitutions, reduced = cse([x + 1])
                assert len(substitutions) < 1
        """, "Computed scalar or symbolic relation")
        first, second = rows
        self.assertEqual(first["fn"], "bernoulli")
        self.assertEqual([s["fn"] for s in first["resultOperations"]], [".p", ".__mod__"])
        self.assertEqual(second["fn"], "cse")
        step, = second["resultOperations"]
        self.assertEqual((step["fn"], step["post"]), (".__lt__", "len"))

    def test_operand_computed_by_another_call_is_not_a_literal(self):
        rows = self.capture("""
            from sympy import Matrix
            def test_f():
                M = Matrix([[1, 2], [2, 4]])
                assert len(M.nullspace()) + len(M.columnspace()) == M.cols
        """, "Computed scalar or symbolic relation")
        self.assertNotIn("resultOperations", rows[0])
        self.assertEqual(rows[0]["reason"], "python-runtime-api")

    def test_membership_in_a_measured_result_and_entry_of_a_measured_dict(self):
        rows = self.capture("""
            from sympy import Function, Symbol
            from sympy.solvers.ode import classify_ode
            from sympy.core.assumptions import assumptions
            def test_f():
                x = Symbol("x")
                f = Function("f")
                assert 'separable' in classify_ode(f(x).diff(x) - f(x), f(x))
                assert assumptions(1)['positive']
        """, "Collections observing a mathematical result")
        first, second = rows
        self.assertEqual(first["fn"], "classify_ode")
        self.assertEqual(first["resultOperations"][0]["fn"], ".__contains__")
        self.assertEqual(second["fn"], "assumptions")
        self.assertEqual(second["resultOperations"][0]["args"], [{"t": "Str", "v": "positive"}])

    def test_item_of_a_result_holding_a_callable_is_a_pick_of_the_call(self):
        rows = self.capture("""
            from sympy import QQ, ZZ
            from sympy.polys.polyclasses import ANP
            def test_f():
                a = ANP([QQ(1)], [QQ(1), QQ(0), QQ(1)], QQ)
                assert a.unify(a)[0] == QQ
        """, "Arithmetic fixture", "sympy.polys.tests.test_fixture")
        self.assertEqual((rows[0]["fn"], rows[0]["pick"]), (".unify", [0]))

    def test_precise_detail_replaces_the_generic_one(self):
        with patch.dict(extract.DETAILS, {("sympy.core.tests.test_runtime_fixture", 4): (
                "python-runtime-api", "a precise reason")}):
            rows = self.capture("""
                def test_f():
                    a = 1
                    assert (a + 1) % 2 == 0
            """, "Computed scalar or symbolic relation")
        self.assertEqual(rows[0]["detail"], "Computed scalar or symbolic relation: a precise reason")
