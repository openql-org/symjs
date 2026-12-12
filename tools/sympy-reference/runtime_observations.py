"""Record the public operations and the point used in a numerical SymPy assertion."""
import ast
import builtins
import inspect
import sys
from collections import ChainMap
from unittest.mock import patch

import sympy
from sympy import count_ops
from sympy.core import random as random_api
from sympy.core.numbers import all_close

import extract_doctest as extract


# A public constructor or function with the same argument order in the port.
FUNCTIONS = set("""
    _linsolve apart solveset simplify count_ops precedence Sum abs acos add assoc_legendre besselj besseli besselk bessely conjugate cos cosh cdf density diff
    dirichlet_eta elliptic_e elliptic_k exp floor gamma hankel1 hankel2 hn1 hn2 hyper hyperexpand integrate
    jn log lowergamma meijerg meijerint_indefinite polylog Rational sign sin sinh sqrt tan Tuple
    TRpower uppergamma yn zeta Hyper_Function devise_plan reduce_order ShiftA ShiftB UnShiftA UnShiftB ReduceOrder
""".split())
METHODS = {"rewrite", "diff", "evalf", "n", "subs", "conjugate", "doit", "series", "reflect", "perpendicular_segment", "rank", "simplify", "count_ops"}
OPS = {ast.Add: "add", ast.Sub: "sub", ast.Mult: "mul", ast.Div: "div", ast.Pow: "pow", ast.Mod: "mod", ast.BitAnd: "And", ast.BitOr: "Or"}


def operation(name, *args, **options):
    return {"t": "RuntimeOperation", "name": name, "args": list(args), **options}


def literal(value):
    tree = extract.ser(value)
    def validate(data):
        if isinstance(data, dict):
            if data.get("unsupportedClass"):
                raise extract.Unsupported(data["unsupportedClass"])
            for item in data.values():
                validate(item)
        elif isinstance(data, list):
            for item in data:
                validate(item)
    validate(tree)
    return tree


class Formula:
    """Translate a restricted source expression using the live operands of this test."""
    def __init__(self, scope, bindings, required=()):
        self.scope = scope
        self.bindings = bindings
        self.required = required

    def build(self, node):
        if isinstance(node, ast.Name):
            if node.id in self.required:
                if node.id not in self.bindings:
                    raise extract.Unsupported("unrecorded producer for " + node.id)
                tree = self.bindings[node.id]
                if isinstance(tree, str):
                    raise extract.Unsupported(tree)
                return tree
            return literal(self.scope[node.id])
        if isinstance(node, ast.Constant):
            return literal(node.value)
        if isinstance(node, (ast.List, ast.Tuple)):
            return operation("sequence", *map(self.build, node.elts))
        if (isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div)
                and all(isinstance(side, ast.Constant) and type(side.value) in (float, int) for side in (node.left, node.right))):
            return literal(node.left.value / node.right.value)
        if isinstance(node, ast.BinOp) and type(node.op) in OPS:
            return operation(OPS[type(node.op)], self.build(node.left), self.build(node.right))
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Invert):
            return operation("Not", self.build(node.operand))
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
            return operation("neg", self.build(node.operand))
        if isinstance(node, ast.Attribute) and node.attr == "length":
            return operation(".length", self.build(node.value))
        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name) and self.scope.get(node.value.id) is sympy.S:
            return literal(getattr(sympy.S, node.attr))
        if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Constant) and type(node.slice.value) is int:
            return operation("item", self.build(node.value), literal(node.slice.value))
        if isinstance(node, ast.Call):
            return self.call(node)
        raise extract.Unsupported("unported operand " + ast.unparse(node))

    def call(self, node):
        if isinstance(node.func, ast.Call):
            return operation("invoke", self.build(node.func), *map(self.build, node.args))
        if isinstance(node.func, ast.Attribute):
            name = node.func.attr
            if (name == "subs" and len(node.args) == 2 and isinstance(node.func.value, ast.Name)
                    and ast.unparse(node.args[0]) == node.func.value.id + ".atoms(Dummy).pop()"
                    and len(self.scope[node.func.value.id].atoms(sympy.Dummy)) == 1):
                return operation("replace_dummy", self.build(node.func.value), self.build(node.args[1]))
            if name == "apply" and len(node.args) == 2 and self.derivative_action(node.args[1]):
                return operation("operator_action", self.build(node.func.value), self.build(node.args[0]), literal(self.scope["z"]))
            if name == "rewrite" and len(node.args) == 1 and isinstance(node.args[0], ast.Name):
                target = self.scope[node.args[0].id]
                if getattr(sympy, getattr(target, "__name__", ""), None) is target and isinstance(target, type):
                    return operation("rewrite", self.build(node.func.value), literal(target.__name__))
            if name not in METHODS or name == "rewrite" or node.keywords:
                raise extract.Unsupported("unported method " + name)
            return operation("." + name, self.build(node.func.value), *map(self.build, node.args))
        if not isinstance(node.func, ast.Name):
            raise extract.Unsupported("unported callable " + ast.unparse(node.func))
        function = self.scope.get(node.func.id)
        name = getattr(function, "__name__", "")
        module = getattr(function, "__module__", "") or ""
        if measure := self.measure(function):
            return operation(measure, *map(self.build, node.args))
        if function in (abs, complex, float):
            return operation("native_" + function.__name__, *map(self.build, node.args))
        if name == "apply_operators" and module == "sympy.simplify.hyperexpand" and self.derivative_action(node.args[2]):
            return operation("operator_plan", self.build(node.args[0]), self.build(node.args[1]), literal(self.scope["z"]))
        if (name not in FUNCTIONS or not module.startswith("sympy.") or ".tests." in module
                or getattr(sys.modules.get(module), name, None) is not function):
            raise extract.Unsupported("unported callable " + module + "." + name)
        opts = {}
        if node.keywords:
            if (name == "simplify" and len(node.keywords) == 1 and node.keywords[0].arg == "measure"
                    and isinstance(arg := node.keywords[0].value, ast.Name) and (measure := self.measure(self.scope[arg.id]))):
                return operation(name, *map(self.build, node.args), measure=measure)
            if len(node.keywords) != 1 or node.keywords[0].arg not in ("evaluate", "full", "ratio") or not isinstance(node.keywords[0].value, ast.Constant):
                raise extract.Unsupported("unported keywords for " + name)
            opts[node.keywords[0].arg] = node.keywords[0].value.value
        return operation(name, *map(self.build, node.args), **opts)

    @staticmethod
    def measure(function):
        if getattr(function, "__module__", "") != "sympy.simplify.tests.test_simplify":
            return None
        code = getattr(function, "__code__", None)
        for kind, exemplar in (("print_length", lambda expr: len(str(expr))), ("negative_count", lambda expr: -count_ops(expr))):
            other = exemplar.__code__
            if code and (code.co_code, code.co_names, code.co_consts) == (other.co_code, other.co_names, other.co_consts):
                return kind
        return None

    def derivative_action(self, arg):
        if not isinstance(arg, ast.Name):
            return False
        action = self.scope.get(arg.id)
        return (getattr(action, "__module__", None) == "sympy.simplify.tests.test_hyperexpand"
                and action.__qualname__ == "op" and action.__globals__["z"] is self.scope["z"])


def numerical_check(capture, site, function, local, global_, args, kwargs):
    scope = ChainMap(local, global_, vars(builtins))
    test = ast.parse(inspect.cleandoc(capture.sites[site]["src"])).body[0].test
    # Capture draws from the helper itself, including explicit real-axis and branch restrictions.
    points = []
    if function is random_api.verify_numerically:
        sample = random_api.random_complex_number
        def draw(*a, **kw):
            point = sample(*a, **kw)
            points.append(point)
            return point
        with patch.object(random_api, "random_complex_number", draw):
            success = function(*args, **kwargs)
    else:
        success = function(*args, **kwargs)
    if not success:
        capture.omit(site, "reference-assertion-failed")
        return success
    try:
        required = capture.sites[site]["numeric_names"]
        builder = Formula(scope, capture.numeric_bindings, required)
        if (capture.module == "sympy.polys.matrices.tests.test_linsolve"
                and function.__qualname__ == "test__linsolve_float.<locals>.all_close"):
            argspec = inspect.signature(function).bind(*args, **kwargs)
            argspec.apply_defaults()
            operands = [literal(args[0]), builder.build(test.args[1]), literal(argspec.arguments["eps"])]
            name = "close_solution_map"
        elif function is all_close:
            if capture.module.endswith("test_inverse"):
                raise extract.Unsupported("paired entries of five matrix inversions require their individual producers")
            if isinstance(test.args[0], ast.Name) and test.args[0].id not in required:
                raise extract.Unsupported("unrecorded producer for " + test.args[0].id)
            left, right = builder.build(test.args[0]), literal(args[1])
            rtol, atol = inspect.signature(all_close).bind(*args, **kwargs).arguments.get("rtol", 1e-5), kwargs.get("atol", 1e-8)
            operands = [left, right, literal(rtol), literal(atol)]
            name = "structural_close"
        elif function is random_api.verify_numerically:
            if any(isinstance(n, ast.Name) and n.id in ("func1", "func2", "closed_form", "cl", "d1", "d2", "deriv")
                   for arg in test.args[:2] for n in ast.walk(arg)):
                raise extract.Unsupported("formula table, solver or geometry intermediate requires its producer")
            f, g = map(sympy.sympify, args[:2])
            symbols = args[2] if len(args) > 2 else f.free_symbols | g.free_symbols
            symbols = [symbols] if isinstance(symbols, sympy.Symbol) else list(symbols)
            if len(points) != len(symbols):
                raise extract.Unsupported("unmatched substitution variables")
            if capture.module == "sympy.solvers.tests.test_solvers" and ast.unparse(test.args[0]) == "res":
                polynomial, x = literal(scope["f"]), literal(scope["x"])
                index = scope["s"].index(scope["r"])
                root = operation("item", operation("solve_unchecked", polynomial), literal(index))
                left = operation(".n", operation(".subs", polynomial, x, operation(".n", root)))
                sides = [left, literal(0)]
            else:
                sides = list(map(builder.build, test.args[:2]))
            operands = [*sides, literal(list(zip(symbols, points))), literal(kwargs.get("tol", 1e-6))]
            name = "verify_at_point"
        else:
            raise extract.Unsupported("unported numerical helper")
        capture.finish(site, {"fn": name, "args": operands, "kwargs": {}}, "==", True)
    except (extract.Unsupported, extract.PythonRuntime, KeyError, TypeError, ValueError) as error:
        capture.omit(site, "test-utility", str(error))
    return success


def plot_check(capture, site, result, local):
    """Bind each NumPy projection back to the get_data result that supplied it."""
    test = ast.parse(capture.sites[site]["src"]).body[0].test
    series = None

    def array(node):
        nonlocal series
        path = []
        while isinstance(node, ast.Subscript):
            index = ast.literal_eval(node.slice)
            if type(index) is not int:
                raise extract.Unsupported("non-integer sampling index")
            path.insert(0, index)
            node = node.value
        if not isinstance(node, ast.Name) or node.id not in local:
            raise extract.Unsupported("unbound sample array")
        record = capture.binding_record(node.id, local[node.id])
        if record.get("fn") != ".get_data" or record.get("exclusion"):
            raise extract.Unsupported(record.get("detail") or "unported series or sampling options")
        if series is not None and series != record["self"]:
            raise extract.Unsupported("comparison across distinct series")
        series = record["self"]
        if "pick" in record:
            path.insert(0, record["pick"])
        return path

    def view(node):
        try:
            value = ast.literal_eval(node)
            if type(value) in (tuple, int, float, bool):
                return {"literal": value}
        except (TypeError, ValueError):
            pass
        if isinstance(node, ast.Attribute) and node.attr == "shape":
            return {"path": array(node.value), "view": "shape"}
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id == "len":
                return {"path": array(node.args[0]), "view": "length"}
            if isinstance(node.func, ast.Attribute):
                kind, operand = node.func.attr, node.func.value
                if kind in ("min", "max"):
                    return {"path": array(operand), "view": kind}
                if (kind == "any" and isinstance(operand, ast.Call) and isinstance(operand.func, ast.Attribute)
                        and operand.func.attr == "isnan" and len(operand.args) == 1):
                    return {"path": array(operand.args[0]), "view": "hasNaN"}
        return {"path": array(node), "view": "value"}

    if not result:
        capture.omit(site, "reference-assertion-failed")
        return result
    try:
        queries = []
        for check in test.values if isinstance(test, ast.BoolOp) and isinstance(test.op, ast.And) else [test]:
            if isinstance(check, ast.Compare):
                left = view(check.left)
                for op, rhs in zip(check.ops, check.comparators):
                    right = view(rhs)
                    if not isinstance(op, (ast.Eq, ast.Lt, ast.Gt)):
                        raise extract.Unsupported("unported sampling comparison")
                    queries.append([type(op).__name__, left, right])
                    left = right
            else:
                negative = isinstance(check, ast.UnaryOp) and isinstance(check.op, ast.Not)
                queries.append(["Eq", view(check.operand if negative else check), {"literal": not negative}])
        if not series:
            raise extract.Unsupported("missing sampling call")
        capture.finish(site, {"self": series, "fn": ".get_data", "args": [], "kwargs": {}, "sampleChecks": queries}, "==", True)
    except (extract.Unsupported, TypeError, ValueError, KeyError) as error:
        capture.omit(site, "python-runtime-api", str(error))
    return result


def scalar_comparison(capture, site, success, local, global_):
    """Compute the native observations (ranks, counts, printer precedence) again at replay."""
    if not success:
        capture.omit(site, "reference-assertion-failed")
        return success
    test = ast.parse(capture.sites[site]["src"]).body[0].test
    try:
        builder = Formula(ChainMap(local, global_, vars(builtins)), {}, ())
        lhs, rhs = builder.build(test.left), builder.build(test.comparators[0])
        op = type(test.ops[0]).__name__
        capture.finish(site, {"fn": "compare_scalars", "args": [lhs, rhs, literal(op)], "kwargs": {}}, "==", True)
    except (extract.Unsupported, extract.PythonRuntime, KeyError, TypeError, ValueError) as error:
        capture.omit(site, "python-runtime-api", str(error))
    return success


# NumPy functions that the replay computes again on the arrays sampled by symjs.
SAMPLE_FUNCTIONS = {"allclose", "isclose", "all", "any", "count_nonzero", "isnan", "abs", "deg2rad", "ones"}
SAMPLE_OPS = {ast.Add: "add", ast.Sub: "sub", ast.Mult: "mul", ast.Div: "div"}
SAMPLE_COMPARE = {ast.Eq: "Eq", ast.NotEq: "Ne", ast.Lt: "Lt", ast.Gt: "Gt", ast.LtE: "Le", ast.GtE: "Ge"}


def sample_literal(value):
    """A number, truth value or real array that does not depend on sampled data."""
    import math
    numpy = sys.modules.get("numpy")
    if numpy is not None and isinstance(value, numpy.ndarray):
        if value.dtype.kind not in "biuf":
            raise extract.Unsupported("non-real NumPy array operand")
        value = value.tolist()
    if numpy is not None and isinstance(value, numpy.generic):
        value = value.item()
    if isinstance(value, (list, tuple)):
        return [sample_literal(v) for v in value]
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)) and math.isfinite(value):
        return value
    raise extract.Unsupported("operand of type " + type(value).__name__)


def plot_expression(capture, site, result, local, global_):
    """Replay a NumPy assertion on the arrays that one or more series sampled.

    Each array operand is traced by identity to the get_data call that returned it, so the
    replay samples the same series with symjs; operands that no series produced are literals.
    """
    if not result:
        capture.omit(site, "reference-assertion-failed")
        return result
    numpy = sys.modules["numpy"]
    test = ast.parse(capture.sites[site]["src"]).body[0].test
    scope = ChainMap(local, global_, vars(builtins))
    series = []

    def series_index(record):
        if "reason" in record:
            raise extract.Unsupported(record.get("detail") or record["reason"])
        for i, known in enumerate(series):
            if known is record:
                return i
        series.append(record)
        return len(series) - 1

    def evaluate(node):
        code = compile(ast.fix_missing_locations(ast.Expression(node)), "<sample>", "eval")
        return eval(code, dict(global_), dict(local))

    def sampled(name):
        value = local.get(name)
        return id(value) in capture.sampled or id(value) in capture.sampled_series

    def depends(node):
        return any(isinstance(n, ast.Name) and sampled(n.id) for n in ast.walk(node))

    def index_item(node):
        if isinstance(node, ast.Slice):
            return {"slice": [None if part is None else sample_literal(evaluate(part)) for part in (node.lower, node.upper, node.step)]}
        value = evaluate(node)
        if type(value) is not int:
            raise extract.Unsupported("non-integer sampling index")
        return value

    def numpy_call(func, node):
        if any(isinstance(a, ast.Starred) for a in node.args):
            raise extract.Unsupported("starred NumPy argument")
        options = {}
        for keyword in node.keywords:
            if keyword.arg not in ("rtol", "atol", "equal_nan") or func not in ("allclose", "isclose"):
                raise extract.Unsupported("NumPy option " + str(keyword.arg))
            options[keyword.arg] = sample_literal(evaluate(keyword.value))
        tree = {"op": func, "args": [build(a) for a in node.args]}
        if func in ("allclose", "isclose"):
            if len(node.args) != 2:
                raise extract.Unsupported("positional NumPy tolerance")
            tree.update({"rtol": 1e-05, "atol": 1e-08, "equal_nan": False, **options})
        return tree

    def substitute(node, name, value):
        class Replace(ast.NodeTransformer):
            def visit_Name(self, n):
                return value if n.id == name else n
        return Replace().visit(ast.parse(ast.unparse(node), mode="eval").body)

    def build(node):
        if not depends(node):
            return {"literal": sample_literal(evaluate(node))}
        if isinstance(node, ast.Name):
            value = local[node.id]
            if id(value) not in capture.sampled:
                raise extract.Unsupported("plot series used as a value")
            _, record, path = capture.sampled[id(value)]
            return {"data": series_index(record), "path": list(path)}
        if isinstance(node, ast.Subscript):
            items = node.slice.elts if isinstance(node.slice, ast.Tuple) else [node.slice]
            return {"op": "index", "args": [build(node.value)], "index": [index_item(i) for i in items]}
        if isinstance(node, ast.Attribute):
            if node.attr == "shape":
                return {"op": "shape", "args": [build(node.value)]}
            if node.attr == "poles_locations" and isinstance(node.value, ast.Name) and id(local[node.value.id]) in capture.sampled_series:
                return {"op": "poles", "series": series_index(capture.sampled_series[id(local[node.value.id])])}
            raise extract.Unsupported("sampled attribute " + node.attr)
        if isinstance(node, ast.BinOp) and type(node.op) in SAMPLE_OPS:
            return {"op": SAMPLE_OPS[type(node.op)], "args": [build(node.left), build(node.right)]}
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.Not)):
            return {"op": "neg" if isinstance(node.op, ast.USub) else "not", "args": [build(node.operand)]}
        if isinstance(node, ast.BoolOp):
            return {"op": "and" if isinstance(node.op, ast.And) else "or", "args": [build(v) for v in node.values]}
        if isinstance(node, ast.Compare):
            checks, left = [], node.left
            for op, right in zip(node.ops, node.comparators):
                if type(op) not in SAMPLE_COMPARE:
                    raise extract.Unsupported("unported sampling comparison")
                elementwise = any(isinstance(evaluate(side), numpy.ndarray) for side in (left, right))
                checks.append({"op": SAMPLE_COMPARE[type(op)], "elementwise": elementwise, "args": [build(left), build(right)]})
                left = right
            return checks[0] if len(checks) == 1 else {"op": "and", "args": checks}
        if isinstance(node, ast.Call):
            func = node.func
            if isinstance(func, ast.Name) and func.id == "len" and scope.get("len") is builtins.len and len(node.args) == 1:
                return {"op": "len", "args": [build(node.args[0])]}
            if (isinstance(func, ast.Name) and func.id in ("all", "any") and scope.get(func.id) is getattr(builtins, func.id)
                    and len(node.args) == 1 and isinstance(generator := node.args[0], ast.GeneratorExp)
                    and len(generator.generators) == 1 and not generator.generators[0].ifs
                    and isinstance(loop := generator.generators[0], ast.comprehension) and isinstance(loop.target, ast.Name)
                    and isinstance(loop.iter, (ast.List, ast.Tuple)) and loop.iter.elts):
                # all(f(t) for t in [a, b]) over a literal display checks each listed operand
                items = [substitute(generator.elt, loop.target.id, item) for item in loop.iter.elts]
                return {"op": "and" if func.id == "all" else "or", "args": [{"op": "bool", "args": [build(i)]} for i in items]}
            if (isinstance(func, ast.Attribute) and func.attr in ("min", "max", "any", "all") and not node.args
                    and not node.keywords and isinstance(evaluate(func.value), numpy.ndarray)):
                return {"op": func.attr, "args": [build(func.value)]}
            if isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name):
                owner = scope.get(func.value.id)
                if owner is numpy and func.attr in SAMPLE_FUNCTIONS:
                    return numpy_call(func.attr, node)
                if func.attr == "eval_color_func" and id(owner) in capture.sampled_series and not node.keywords:
                    return {"op": "evalColorFunc", "series": series_index(capture.sampled_series[id(owner)]),
                            "args": [build(a) for a in node.args]}
        raise extract.Unsupported("sampling expression " + ast.unparse(node)[:60])

    try:
        tree = build(test)
        if not series:
            raise extract.Unsupported("no operand is an array returned by get_data (the arrays were derived from it by Python statements)")
        first, *others = series
        capture.finish(site, {"self": first["self"], "fn": ".get_data", "args": [r["self"] for r in others],
                              "kwargs": {}, "sampleExpr": tree}, "==", True)
    except (extract.Unsupported, extract.PythonRuntime, TypeError, ValueError, KeyError, NameError, AttributeError) as error:
        capture.omit(site, "python-runtime-api", "Plot series sampling: " + str(error))
    return result
