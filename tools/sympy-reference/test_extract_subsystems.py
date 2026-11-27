"""Serialization of polynomial, tensor and set-arithmetic receivers."""
import unittest
import sympy as s
import extract_doctest as extract
from sympy.tensor.tensor import TensorIndexType, TensorHead
from sympy.tensor.toperators import PartialDerivative
from sympy.polys.polymatrix import PolyMatrix
from sympy.polys.multivariate_resultants import DixonResultant, MacaulayResultant
from sympy.combinatorics.galois import S4TransitiveSubgroups, S6TransitiveSubgroups
from sympy.sets.setexpr import SetExpr


class SubsystemSerialization(unittest.TestCase):
    def test_tensor_derivative(self):
        L = TensorIndexType('L')
        A = TensorHead('A', [L])
        i = s.Symbol('i')
        value = PartialDerivative(A(i), A(i))
        tree = extract.ser(value)
        self.assertEqual(tree['cls'], 'PartialDerivative')
        self.assertEqual(tree['args'], [extract.ser(a) for a in value.args])
        self.assertEqual(tree['args'][0]['indices'][0]['name'], 'L_0')

    def test_polynomial_matrix_ring_and_entries(self):
        x = s.Symbol('x')
        matrix = PolyMatrix([[s.Poly(x, x), s.Poly(0, x)]])
        tree = extract.ser(matrix)
        self.assertEqual(tree['t'], 'PolyMatrix')
        self.assertEqual(tree['ring'], extract.ser(s.ZZ.poly_ring(x)))
        self.assertEqual(tree['entries'], extract.ser([[x, s.Integer(0)]]))

    def test_resultants_preserve_polynomial_order(self):
        x, y = s.symbols('x y')
        for cls, polys in [(DixonResultant, [x+y, x-y, x*y]),
                           (MacaulayResultant, [x+y, x-y])]:
            tree = extract.ser(cls(polys, [x,y]))
            self.assertEqual(tree['cls'], cls.__name__)
            self.assertEqual(tree['args'], [extract.ser(polys), extract.ser([x,y])])

    def test_set_wrapper_and_named_groups(self):
        wrapped = SetExpr(s.Interval(0, 1))
        self.assertEqual(extract.ser(wrapped), {'t':'PublicObject', 'cls':'SetExpression',
                                               'args':[extract.ser(wrapped.set)]})
        for name, degree in [(S4TransitiveSubgroups.V, 4), (S6TransitiveSubgroups.C6, 6)]:
            self.assertEqual(extract.ser(name), {'t':'TransitiveSubgroup', 'degree':degree, 'name':name.name})

    def test_plotting_interval_and_line_state(self):
        import json
        from sympy.plotting.intervalmath import interval
        from sympy.plotting.series import Parametric2DLineSeries
        tree = extract.ser(interval(-float("inf"), 2, is_valid=None))
        self.assertEqual(json.loads(json.dumps(tree, allow_nan=False)),
                         {"t": "PlotInterval", "start": "-inf", "end": "2.0", "valid": None})
        x, u = s.symbols("x u")
        line = Parametric2DLineSeries(u*x, x**2, (x, -1, 2), None, params={u: 2}, n=17)
        tree = extract.ser(line)
        self.assertEqual(tree["exprs"], [extract.ser(u*x), extract.ser(x**2)])
        self.assertEqual(tree["range"], list(map(extract.ser, (x, s.Integer(-1), s.Integer(2)))))
        self.assertEqual(tree["options"]["params"], extract.ser(line.params))
        self.assertEqual(tree["options"]["n"], extract.ser(line.n))
        self.assertIsNone(tree["label"])

    def test_symbolic_plot_callbacks(self):
        from sympy.plotting.experimental_lambdify import experimental_lambdify
        from sympy.external import import_module
        x = s.Symbol("x")
        tree = extract.ser(experimental_lambdify((x,), x > 2))
        self.assertEqual(tree["t"], "PlotLambda")
        self.assertEqual(tree["body"]["args"][0], tree["params"][0])
        np = import_module("numpy")
        if np is not None:
            tree = extract.ser_plot_expression(lambda x: np.cos(x))
            self.assertEqual(tree["body"], {"t": "Fn", "name": "cos", "args": tree["params"]})

    def test_differential_extension_active_level(self):
        from sympy.integrals.risch import DifferentialExtension
        x = s.Symbol("x")
        extension = DifferentialExtension(s.exp(x), x)
        extension.decrement_level()
        tree = extract.ser(extension)
        self.assertEqual(tree["level"], -2)
        self.assertEqual(tree["exts"], ["none", "exp"])
        self.assertEqual(tree["D"][1]["coeffs"], list(map(extract.ser, (s.S.Zero, s.S.One))))
        self.assertEqual(tree["Tfuncs"], list(map(extract.ser, extension.Tfuncs)))
        self.assertEqual(tree["fa"]["gen"], extract.ser(extension.T[-1]))

    def test_mathml_text_and_printer_settings(self):
        from sympy.printing.mathml import MathMLContentPrinter, MathMLPresentationPrinter
        for cls in (MathMLContentPrinter, MathMLPresentationPrinter):
            p = cls({"disable_split_super_sub": True})
            self.assertEqual(extract.ser(p), {"t": "MathMLPrinter", "cls": cls.__name__,
                                               "settings": {"disable_split_super_sub": extract.ser(True)}})
            self.assertEqual(extract.ser(p.dom.createTextNode("α<&")),
                             {"t": "MathMLText", "data": "α<&"})

    def test_polynomial_inputs(self):
        from sympy.polys.polyoptions import Expand
        from sympy.polys.polyclasses import DMF
        from sympy.polys.monomials import Monomial
        x, y = s.symbols("x y")
        self.assertEqual(extract.ser(Expand), {"t": "PolyOption", "name": "expand"})
        self.assertEqual(extract.ser(Monomial((0, 3), (x, y))),
                         {"t": "Monomial", "exponents": [0, 3], "gens": list(map(extract.ser, (x, y)))})
        old_field = s.QQ.old_frac_field(x, y)
        self.assertEqual(extract.ser(old_field)["symbols"], list(map(extract.ser, (x, y))))
        f = DMF(([[1, 2], [3]], [[1, 2, 3]]), s.ZZ)
        self.assertEqual(extract.ser(f), {"t": "DMF", "domain": extract.ser(s.ZZ), "level": 1,
                                          "num": extract.ser(f.num), "den": extract.ser(f.den)})

    def test_mpmath_cloned_context(self):
        import mpmath
        mp = mpmath.mp.clone()
        mp.prec = 180
        value = mp.mpc(-mp.pi, mp.inf)
        real = extract.ser(value.real)
        sign, man, exp, _ = value.real._mpf_
        self.assertEqual(real["parts"], [{"man": str(-man if sign else man), "exp": str(exp)}])
        self.assertEqual(extract.ser(value), {**real, "parts": [real["parts"][0], "inf"]})
        self.assertEqual(real["prec"], 180)
        mp.prec = 20
        self.assertEqual(extract.ser(value)["prec"], 20)
        self.assertEqual(extract.ser(value)["parts"], [real["parts"][0], "inf"])

    def test_grid_shape_and_cells(self):
        from sympy.categories.diagram_drawing import _GrowableGrid
        grid = _GrowableGrid(2, 1)
        grid[0, 1] = s.Symbol("A")
        self.assertEqual(extract.ser(grid), {"t": "GrowableGrid", "width": 2,
                         "cells": [[extract.ser(None), extract.ser(s.Symbol("A"))]]})

    def test_tensor_commutation_and_array_shape(self):
        from sympy.tensor.array.expressions.array_expressions import OneArray
        L = TensorIndexType("L")
        A = TensorHead("A", [L], comm=1)
        self.assertEqual(extract.ser(A)["comm"], extract.ser(s.S.One))
        typ = TensorIndexType("S", dim=4, eps_dim=3, metric_symmetry=None, metric_name="spin")
        info = extract.ser(typ)
        self.assertEqual(info["metricName"], "spin")
        self.assertIsNone(info["metricSymmetry"])
        self.assertEqual(info["epsDim"], extract.ser(s.Integer(3)))
        from sympy.tensor.tensor import TensorManager
        a, b = s.symbols("serialized_a serialized_b")
        TensorManager.set_comm(a, b, 1)
        try:
            named = extract.ser(TensorHead("B", [L], comm=a))
            self.assertEqual(named["comm"], extract.ser(a))
            self.assertIn([extract.ser(b), 1], named["rules"])
        finally:
            TensorManager.set_comm(a, b, None)
        n = s.Symbol("n")
        self.assertEqual(extract.ser(OneArray(2, n)), {"t": "ArrayExpression", "cls": "OneArray",
                         "args": [extract.ser(s.Integer(2)), extract.ser(n)]})

    def test_core_logic_string_atoms(self):
        from sympy.core.logic import And, Not
        condition = And("x", Not("y"))
        tree = extract.ser(condition)
        self.assertEqual(tree, {"t": "FactLogic", "op": "And", "args": list(map(extract.ser, condition.args))})
        self.assertIn({"t": "FactLogic", "op": "Not", "args": [extract.ser("y")]}, tree["args"])
