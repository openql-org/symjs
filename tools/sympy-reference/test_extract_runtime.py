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
