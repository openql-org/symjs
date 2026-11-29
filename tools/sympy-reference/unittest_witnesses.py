# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Public call translations for the reviewed SymPy 1.14 assertion sites."""

from collections import defaultdict
import functools
import inspect
import json
from pathlib import Path

import sympy


@functools.cache
def reviewed_sites():
    sites = defaultdict(dict)
    groups = json.loads(Path(__file__).with_name("unittest-reviewed-sites.json").read_text())
    for group, row in groups.items():
        for module, spans in row["modules"].items():
            for span in spans.split(","):
                ends = list(map(int, span.split("-")))
                for line in range(ends[0], ends[-1] + 1):
                    sites[module][line] = (group, row["reason"], row["extract"])
    return sites


def matrix_operand(value):
    """The empty mixin fixtures implement the same entry and shape contract as Matrix."""
    cls = value if isinstance(value, type) else type(value)
    if (cls.__module__ in ("sympy.matrices.tests.test_commonmatrix", "sympy.matrices.tests.test_matrices")
            and cls.__name__ in ("ReductionsOnlyMatrix", "SubspaceOnlyMatrix", "PropertiesOnlyMatrix",
                                 "OperationsOnlyMatrix", "ShapingOnlyMatrix", "ArithmeticOnlyMatrix",
                                 "SpecialOnlyMatrix", "CalculusOnlyMatrix")):
        return sympy.Matrix if isinstance(value, type) else sympy.Matrix(value.rows, value.cols, list(value))
    if type(value) in (list, tuple):
        return type(value)(matrix_operand(v) for v in value)
    return value


def call_outcome(call):
    """The value of a call, or the class of the exception it raises."""
    try:
        return "value", call()
    except Exception as error:  # noqa: BLE001 - the class of any error is the outcome compared
        return "error", type(error)


def same_outcome(private, public):
    """Both calls give equal values (Python ==), or raise the same exception class."""
    (kind, value), (other_kind, other) = call_outcome(private), call_outcome(public)
    if kind != other_kind:
        return False
    if kind == "error":
        return value is other
    try:
        return bool(value == other)
    except Exception:  # noqa: BLE001 - a comparison that cannot be decided is not the same result
        return False


def outcome_text(call):
    kind, value = call_outcome(call)
    return value.__name__ if kind == "error" else sympy.sstr(value)


# Private operations whose public counterpart differs in general (Set.contains wraps an undecided
# membership in Contains, solve_univariate_inequality and convert_array_to_matrix do more than one
# step, doit evaluates the arguments first): the public call stands for the private one only at a
# site where both give the same result in SymPy. name -> (public name, public call, owner of the private name).
CHECKED_WITNESSES = {
    "._contains": (".contains", lambda receiver, args, kw: receiver.contains(*args, **kw), "Set"),
    "._canonicalize": (".doit", lambda receiver, args, kw: receiver.doit(*args, **kw), "the array expression"),
    "_solve_inequality": ("solve_univariate_inequality",
                          lambda receiver, args, kw: sympy.solve_univariate_inequality(*args, **kw), "sympy.solvers.inequalities"),
    "_array2matrix": ("convert_array_to_matrix", lambda receiver, args, kw: __import__(
        "sympy.tensor.array.expressions.from_array_to_matrix", fromlist=["convert_array_to_matrix"]).convert_array_to_matrix(*args, **kw),
        "sympy.tensor.array.expressions.from_array_to_matrix"),
}


def checked_witness(name, receiver, args, kw, function):
    """The public call of a CHECKED_WITNESSES entry, or the omission when its SymPy result differs."""
    public_name, public, owner = CHECKED_WITNESSES[name]
    private = (lambda: getattr(receiver, name[1:])(*args, **kw)) if name.startswith(".") else (lambda: function(*args, **kw))
    if same_outcome(private, lambda: public(receiver, args, kw)):
        return public_name, receiver if name.startswith(".") else None, args, kw
    return {"reason": "private-api", "detail": (
        f"{owner} {name.lstrip('.')} gives {outcome_text(private)[:80]} here, where the public "
        f"{public_name.lstrip('.')} gives {outcome_text(lambda: public(receiver, args, kw))[:80]}: no public call has the private result")}


def public_call(name, receiver, args, kw, function):
    """Return the public operation with its own signature, or leave the call omitted.

    A dict is the omission record of a private call whose public counterpart gives another result.
    """
    if name in CHECKED_WITNESSES and not (name == "_solve_inequality" and kw):
        return checked_witness(name, receiver, args, kw, function)
    if name == "._eval_nseries":
        params = inspect.signature(function).bind(*args, **kw).arguments
        cdir = params.get("cdir", 0)
        if cdir in (-1, 0, 1, sympy.I, -sympy.I):
            return ".nseries", receiver, [params["x"], 0, params["n"]], {"logx": params["logx"], "cdir": cdir}
    if name == "._eval_as_leading_term":
        params = dict(inspect.signature(function).bind(*args, **kw).arguments)
        return ".as_leading_term", receiver, [params.pop("x")], params
    if name.startswith("_discrete_log_") and set(kw) <= {"rseed"}:
        return "discrete_log", None, args, {}
    if name in ("_solve_exponential", "_solve_logarithm") and len(args) == 4:
        lhs, rhs, x, domain = args
        return "solveset", None, [lhs - rhs, x], {"domain": domain}
    if name == "_binomial_mod_prime_power":
        n, k, p, power = args
        return "binomial_mod", None, [n, k, p**power], {}
    if name == "_nthroot_mod_prime_power":
        a, n, p, k = args
        return "nthroot_mod", None, [a, n, p**k, True], {}
    if name == "_minpoly_groebner" and len(args) == 3 and args[2] is sympy.Poly:
        return "minimal_polynomial", None, args[:2], {"compose": False}
    if name == "_forward_jacobian":
        return ".jacobian", args[0], args[1:], kw
    if name == "_is_positive_semidefinite_cholesky":
        return ".is_positive_semidefinite", args[0], [], {}
    if name.startswith("_eval_det_") and len(args) == 1:
        method = name.removeprefix("_eval_det_")
        return ".det", args[0], [], {"method": method}
    if name == "._matrix_pow_by_jordan_blocks":
        return ".pow", receiver, args, {"method": "jordan"}
    # the naive check is deterministic; is_alt_sym is a Monte Carlo test, so only the flagged forms have a counterpart
    if name == "._eval_is_alt_sym_naive" and (kw.get("only_alt") or kw.get("only_sym")):
        return ".is_alternating" if kw.get("only_alt") else ".is_symmetric", receiver, args, {}
    if name == "_ddm_lll":
        method = "ddm_lll_transform" if kw.get("return_transform") else "ddm_lll"
        return method, None, args, {k: v for k, v in kw.items() if k != "return_transform"}
    if name in ("_hermite_normal_form", "_hermite_normal_form_modulo_D"):
        return "domain_hermite_form", None, args, kw
    if name == "_diop_ternary_quadratic_normal":
        variables, coefficients = args
        eq = sum(k*v for k, v in coefficients.items())
        if tuple(sorted(eq.free_symbols, key=sympy.default_sort_key)) == tuple(variables):
            return "ternary_quadratic_solution_set", None, [eq], {}
    if name == "_invert" and getattr(function, "__module__", "") == "sympy.solvers.solvers":
        return "invert_equation", None, args, kw
    if name == "_mexpand" and args[0] is not None:
        return "expand_mul_multinomial", None, args, kw
    if name == "_create_ranges":
        return "create_plot_ranges", None, [list(args[0]), *args[1:]], kw
    if name in ("_verify_centralizer", "_verify_normal_closure") and len(args) == 2:
        return name[1:], None, args, kw
    if name == ".__len__" and isinstance(receiver, sympy.ProductSet):
        return "product_set_size", None, [receiver], {}
    if name == "divmod" and any(type(v).__module__ == "sympy.polys.domains.gaussiandomains" for v in args):
        return "gaussian_divmod", None, args, kw
    if name == "._get_xy" and type(receiver).__module__ == "sympy.polys.domains.gaussiandomains":
        return "gaussian_coordinates", None, [receiver, *args], {}
    if name == "_lucas_lehmer_primality_test":
        return "is_mersenne_prime", None, [(1 << args[0]) - 1], {}
    if name == "._eval_interval" and len(args) == 3:
        return "endpoint_difference", None, [receiver, *args], {}
    if name == "_solveset_multi" and len(args) == 3:
        return "solve_system_in_domains", None, args, kw
    if name == "_sqrt_numeric_denest":
        a, b, r, discriminant = args
        if sympy.expand(a*a - b*b*r - discriminant) == 0:
            return "sqrtdenest", None, [sympy.sqrt(a + b*sympy.sqrt(r))], {}
    if name in (".__repr__", ".__str__"):
        return "sstr", None, [receiver], {}
    if name == "_transolve":
        return "solveset", None, args, kw
    if name == "_perfect_power":
        return "perfect_power", None, args[:1], {}
    if name in (".__radd__", ".__rsub__", ".__rmod__"):
        return name.replace("__r", "__"), args[0], [receiver], {}
    if name == "._generic_mul":
        return ".__mul__", args[0], [args[1]], {}
    if name == "._entry" and len(args) == 2:
        return ".__getitem__", receiver, [tuple(args)], {}
    if name == "_invert" and getattr(function, "__module__", "") == "sympy.solvers.solveset":
        if len(args) == 3 or len(args) == 4 and args[3] in (sympy.S.Reals, sympy.S.Complexes):
            return ("invert_real" if len(args) == 4 and args[3] is sympy.S.Reals else "invert_complex"), None, args[:3], kw
    if name == "_sympify" and not any(isinstance(v, (list, complex, range)) for v in args):
        return "strict_sympify", None, args, kw
    names = {
        "._expand_partial_derivative": ".expand_partial_derivative", "._perform_derivative": ".perform_derivative",
        "._eval_is_meromorphic": ".is_meromorphic", "._eval_derivative": ".diff",
        "._eval_is_commutative": ".is_commutative", "._eval_is_extended_negative": ".is_extended_negative",
        "._eval_terms": ".polynomial", "._eval_term": ".term",
        "_partition_rec": "partition", "_partition": "partition", "_divisor_sigma": "divisor_sigma",
        "_convert_indexed_to_array": "indexed_array_with_indices",
        "_lucas_lehmer_primality_test": "lucas_lehmer", "_galois_group_degree_4_root_approx": "named_galois_group",
        "_galois_group_degree_5_hybrid": "named_galois_group", "._eval_is_alt_sym_monte_carlo": ".is_alt_sym",
        "_primepi": "primepi", "_nT": "nT", "_linsolve": "_linsolve",
        "_af_parity": "af_parity", "_af_rmul": "af_rmul", "_af_rmuln": "af_rmuln",
        "._eval_matrix_exp_jblock": ".exp", "._eval_matrix_log_jblock": ".log",
        "._extract_data": ".extract_data",
        "._do_poly_distance": ".distance", "._pow_multinomial": ".__pow__",
        "._from_fullform_to_fullformlist": "mathematica_tokenizer_chain",
        "_array_tensor_product": "evaluated_array_product", "_array_diagonal": "evaluated_array_diagonal",
        "_array_contraction": "evaluated_array_contraction", "_permute_dims": "evaluated_permute_dims",
        "_array_add": "evaluated_array_add",
    }
    if name in names:
        return names[name], None if name == "._from_fullform_to_fullformlist" else receiver, args, kw
    return None


def plot_observation(test):
    """Identify the public series projection on the left, including its plot and series index."""
    import ast
    import re
    equality = isinstance(test, ast.Compare) and len(test.ops) == 1 and isinstance(test.ops[0], ast.Eq)
    left = test.left if equality else test
    text = ast.unparse(left)
    match = re.search(r"\b(p\w*)\[(\d+)\]", text)
    if not match:
        return None
    expression = text.replace(match[0], "series")
    fields = {"series.expr": "expressions", "series.ranges": "ranges", "series.rendering_kw": "rendering",
              "series.get_label(False)": "label", "callable(series.expr)": "callable",
              "all((callable(t) for t in series.expr))": "all-callable",
              "'Dummy' in series.get_label(False)": "label-has-dummy",
              "series.end": "end", "series.start": "start"}
    field = fields.get(expression)
    if not field and re.fullmatch(r"series.ranges\[[01]\](\[1:\])?", expression):
        field = expression.removeprefix("series.")
    if not field and re.fullmatch(r"isinstance\(series, (LineOver1DRangeSeries|Parametric[23]DLineSeries|SurfaceOver2DRangeSeries|ParametricSurfaceSeries)\)", expression):
        field = expression.removeprefix("isinstance(series, ")[:-1]
    if not field and re.fullmatch(r"len\(series.get_(points|meshes|data)\(\)\)", expression):
        field = expression.removeprefix("len(series.get_").removesuffix("())") + "-length"
    if expression == "len(series.get_data()[0]) >= 30":
        field = "at-least-30-samples"
    if field:
        return match[1], int(match[2]), field, left, test.comparators[0] if equality else ast.Constant(True)
    return None


# Each entry identifies the actual class that supplies the hook. An unknown
# subclass with the same short name must still go through the ordinary exclusion.
def fixture_tree(value, serialize):
    cls = value if isinstance(value, type) else type(value)
    module, name = cls.__module__ or "", cls.__qualname__
    if value is object:
        return {"t": "NativeObjectConstructor"}
    if module == "sympy.core.tests.test_sympify":
        test, _, local = name.partition(".<locals>.")
        if test in ("test_sympify_mro", "test_sympify_converter") and local in ("a", "b", "c"):
            return {"t": "ConversionFixture", "family": test, "cls": local}
        if (test, local) in {("test_sympify2", "A"), ("test_sympify4", "A"), ("test__sympify", "A"),
                             ("test_sympify_raises", "A")} or local == "I5c":
            return {"t": "ConversionFixture", "family": test, "cls": local}
    if module == "sympy.core.tests.test_operations" and name == "join":
        return {"t": "LatticeFixture", "cls": isinstance(value, type), "args": [] if isinstance(value, type)
                else [serialize(a) for a in value.args]}
    if module == "sympy.core.tests.test_expr" and name == "test_SAGE1.<locals>.MyInt":
        return {"t": "ConversionFixture", "family": "test_SAGE1", "cls": "type" if isinstance(value, type) else "MyInt"}
    if module == "sympy.polys.agca.tests.test_homomorphisms" and name.endswith(".<locals>.dummy"):
        return {"t": "InvalidModuleFixture"}
    if module == "sympy.assumptions.tests.test_query" and name == "test_type_extensibility.<locals>.MyType":
        return {"t": "PrimePredicateFixture"}
    if isinstance(value, sympy.Basic) and ".tests." in module:
        if name in ("test_polymorphism.<locals>.A", "test_diff_no_eval_derivative.<locals>.My",
                    "test_unhandled.<locals>.MyExpr", "test_is_number.<locals>.A",
                    "test_Mul.<locals>.CustomClass1", "test_Mul.<locals>.CustomClass2",
                    "test_noncommutative.<locals>.foo", "test_non_matmul.<locals>.foo",
                    "test_unimplemented_expr.<locals>.UnimplementedExpr", "test_flatten.<locals>.MyOp"):
            return {"t": "ExtensionFixture", "name": cls.__name__, "fixture": name,
                    "commutative": value.is_commutative, "args": [serialize(a) for a in value.args]}
    return None


def hypothesis_examples(module, test):
    if module == "sympy.ntheory.tests.test_hypothesis":
        return [{"n": n} for n in (1, 2, 9, 12, 97, 10**10)]
    if module != "sympy.polys.tests.test_hypothesis":
        return None
    x = sympy.Symbol("x")
    domain = "QQ" if test.endswith("rationals") else "ZZ"
    half = sympy.S.Half if domain == "QQ" else 2
    rows = []
    for a, b in ((0, 1), (x**2 - 1, x - 1), (half*x + 1, 3*x**2 - half), (x**3, -2)):
        f, g = [sympy.Poly(v, x, domain=domain) for v in (a, b)]
        if test == "test_gcd_hypothesis":
            rows.append(dict(f=f, g=g, r=sympy.Poly(x + 1, x)))
        else:
            suffix = "q" if domain == "QQ" else "z"
            rows.append({"f_" + suffix: f, "g_" + suffix: g})
    return rows


def property_call(group, test):
    """Public checks which need more than one operation from the same input."""
    import ast
    form = ast.unparse(test)
    if group == "Sparse polynomial vectors and linear solutions" and "._vector_to_sdm(" in form:
        lhs, rhs = test.left, test.comparators[0]
        return ("sparse_vector_roundtrip", "list(R.symbols)", "R.domain", "str(R.order)",
                "list(map(R.to_sympy, " + ast.unparse(lhs.args[0].args[0]) + "))", ast.unparse(lhs.args[1]),
                "list(map(R.to_sympy, " + ast.unparse(rhs) + "))")
    if group == "Hypothesis input generation":
        recipes = {
            "is_square(n) == (tau_n % 2 == 1)": ("square_divisor_parity", "n"),
            "n * tau_n == sum(mul)": ("divisor_convolution", "n"),
            "totient(n) <= n": ("totient_upper_bound", "n"),
            "n == sum(totients)": ("totient_divisor_sum", "n"),
            "gcd_1 == gcd_2": ("gcd_symmetric", "f", "g"),
            "gcd_1 == gcd_3": ("gcd_add_multiple", "f", "g", "r"),
        }
        for suffix in ("z", "q"):
            recipes[f"g_{suffix}.degree() >= remainder_{suffix}.degree() or remainder_{suffix}.degree() == 0"] = (
                "remainder_degree", "f_" + suffix, "g_" + suffix)
        return recipes.get(form)
    if group == "Registered predicate on a new class":
        return ("registered_prime", "MyType()")
    if group == "Permutation subclass" and form == "p == q":
        return ("permutation_subclass_equality", "p.array_form", "q")
    if group == "Coordinate transformations":
        if "._parent_rotation_matrix" in form or "._inverse_rotation_matrix()" in form:
            call = test.left
            return ("rotation_equation_check", ast.unparse(call.func.value),
                    str("._inverse_rotation_matrix()" in form), ast.unparse(test.comparators[0]))
    if group == "Object-supplied symbolic conversion" and form.startswith("a == "):
        return ("hook_equality", "a", ast.unparse(test.comparators[0]))
    if group == "Symbolic extension nodes" and form == "x.my_member == refine(x).my_member":
        return ("refine_preserves_member", "x.my_member")
    return None
