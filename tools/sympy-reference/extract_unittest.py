#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Execute instrumented SymPy 1.14 base-scope unit tests, independently of doctests.

PYTHONHASHSEED=0 python3 -B tools/sympy-reference/extract_unittest.py tools/sympy-corpus/unittest

The audit counts executed assertion instances, including duplicates, plus one
omission for each source site never reached. Test execution has a separate audit.
Timed-out tests are transactional: their partial, machine-dependent observations
are discarded. Nothing is inferred from an unexecuted right-hand side.
"""

import ast
import base64
import builtins
import contextlib
import copy
import dataclasses
import functools
import hashlib
import inspect
import io
import itertools
import json
import numbers
import linecache
import math
import operator
import os
from pathlib import Path
import random
import re
import signal
import sys
import textwrap
import time
import types
import warnings
import weakref
from collections import Counter, defaultdict
from collections.abc import Iterator

import mpmath
import sympy
from sympy.external.pythonmpq import PythonMPQ
from sympy.plotting.intervalmath.interval_membership import intervalMembership
from sympy.ntheory.primetest import is_euler_pseudoprime
from sympy.tensor.array import SparseNDimArray
from corpus_shards import MAX_SHARD_BYTES, json_line, read_cases, write_shards
import extract_doctest as extract
from marked_assertions import DETAILS, EXCLUDED, QUALIFIED, UNRUN
import runtime_observations as runtime
from unittest_witnesses import fixture_tree, hypothesis_examples, matrix_operand, plot_observation, property_call, public_call, reviewed_sites


OPTIONAL = {"numpy", "scipy", "gmpy", "gmpy2", "flint", "matplotlib", "hypothesis",
            "numexpr", "cupy", "jax", "tensorflow", "torch", "sage"}
# Plotting computes its sample meshes with numpy; the reference values are plain numbers.
ALLOWED_OPTIONAL = {"plotting": {"numpy"}}
SKIP_MARKS = {"tooslow", "skip", "SKIP"}
RUN_MARKS = {"slow", "xfail", "XFAIL"}
RESULT_METHODS = {"has", "rewrite", "simplify", "expand", "doit", "is_convergent", "keys",
                  "n", "evalf", "as_real_imag", "epsilon_eq", "dummy_eq", "subs", "combsimp"}
OPS = {"__add__": operator.add, "__sub__": operator.sub, "__mul__": operator.mul,
       "__truediv__": operator.truediv, "__pow__": operator.pow,
       "__floordiv__": operator.floordiv, "__mod__": operator.mod,
       "__matmul__": operator.matmul, "__and__": operator.and_, "__or__": operator.or_,
       "__xor__": operator.xor, "__rshift__": operator.rshift, "__lshift__": operator.lshift,
       "__eq__": operator.eq, "__ne__": operator.ne, "__lt__": operator.lt,
       "__le__": operator.le, "__gt__": operator.gt, "__ge__": operator.ge,
       "__contains__": operator.contains, "__neg__": operator.neg,
       "__invert__": operator.invert, "__getitem__": operator.getitem,
       "__call__": lambda f, *args: f(*args)}


# Top-level package names, not the doctest report's combined calculus/special labels.
CATEGORIES = tuple("core polys assumptions sets logic concrete calculus series simplify solvers integrals functions matrices tensor ntheory combinatorics geometry vector stats discrete holonomic crypto liealgebras algebras categories strategies unify utilities printing parsing diffgeom plotting codegen".split())
EXCLUDED_AREAS = {
    "physics": "Physics belongs to extension packages, not the base symbolic engine.",
    "plotting/backends": "Rendering backends are provided by connector packages.",
    "plotting/pygletplot": "Interactive OpenGL rendering is provided by connector packages.",
    "codegen": "Source-code generation and compiler integration are outside this corpus.",
    "external": "Python bindings to optional external libraries are runtime-specific.",
    "interactive": "Python REPL/session integration is runtime-specific.",
    "testing": "Upstream test runners are infrastructure, not mathematical APIs.",
    "sandbox": "Experimental sandbox APIs are outside the base doctest scope.",
    "multipledispatch": "Python dispatch infrastructure is replaced by TypeScript expression dispatch; no public port.",
    "stats/sampling": "External sampling-library adapters require optional dependencies.",
    "utilities/_compilation": "Compiler and Python-extension build helpers are outside base scope.",
}
# File-level decisions for mixed areas. Every selected file has a technical reason;
# unmatched printing/parsing files are excluded by the defaults below.
FILE_SCOPE = {
    **{f"printing/tests/test_{name}.py": (False, "Code printer or external rendering backend; not a base symbolic display printer in extract.MODULES.")
       for name in ("aesaracode", "c", "codeprinter", "cupy", "cxx", "fortran", "glsl", "gtk", "jax", "jscode",
                    "julia", "lambdarepr", "llvmjit", "maple", "mathematica", "numpy", "octave", "preview",
                    "pycode", "python", "rcode", "rust", "smtlib", "tensorflow", "theanocode", "torch")},
    **{f"parsing/tests/test_{name}.py": (False, "Parser other than sympy_parser or Mathematica (including LaTeX, Autolev and compiler parsers).")
       for name in ("ast_parser", "autolev", "c_parser", "fortran_parser", "maxima", "sym_expr")},
    "parsing/tests/test_latex_deps.py": (False, "Checks the import failure without the ANTLR runtime; the port has no runtime dependency."),
    **{f"printing/tests/test_{name}.py": (True, "Base symbolic display printer or shared display support covered by extract.MODULES.")
       for name in ("str", "repr", "latex", "mathml", "tree", "dot", "tableform", "precedence", "conventions")},
    "printing/pretty/tests/test_pretty.py": (True, "Base ASCII/Unicode pretty printer covered by extract.MODULES."),
    **{f"parsing/tests/test_{name}.py": (True, "Public sympy_parser or Mathematica parser behavior.")
       for name in ("sympy_parser", "implicit_multiplication_application", "mathematica")},
    **{f"parsing/tests/test_{name}.py": (True, "LaTeX parser (ANTLR and Lark grammars) ported as the parsing subpath.")
       for name in ("latex", "latex_lark", "custom_latex")},
    "plotting/tests/test_experimental_lambdify.py": (False, "Python source generation is replaced by symjs numeric evaluation."),
    "codegen/tests/test_cfunctions.py": (True, "The C99 math functions of codegen.cfunctions are base symbolic functions; the rest of codegen generates source code."),
        **{f"utilities/tests/test_{name}.py": (False, reason) for name, reason in {
        "autowrap": "Compiles generated code with external toolchains.",
        "codegen": "Source-code generation is outside this corpus.",
        "codegen_julia": "Julia source-code generation is outside this corpus.",
        "codegen_octave": "Octave source-code generation is outside this corpus.",
        "codegen_rust": "Rust source-code generation is outside this corpus.",
        "matchpy_connector": "Requires the optional matchpy library.",
        "mathml": "XSLT conversion requires optional lxml; MathML printing is measured separately.",
        "xxe": "XML stylesheet processing requires optional lxml.",
        "pickling": "Python pickle persistence is runtime-specific.",
        "source": "Python import and source inspection are runtime-specific.",
        "timeutils": "Python benchmark/timing infrastructure is runtime-specific.",
        "exceptions": "Python warnings machinery has no JavaScript runtime counterpart.",
        "deprecated": "Deprecated Python module import shims are runtime-specific.",
    }.items()},
}
MIXED_DEFAULTS = {
    "printing": "Code printer or external rendering backend; not a base symbolic display printer in extract.MODULES.",
    "parsing": "Parser other than sympy_parser or Mathematica (including LaTeX, Autolev and compiler parsers).",
}


def file_scope(relative):
    name = relative.as_posix()
    if name in FILE_SCOPE:
        return FILE_SCOPE[name]
    for prefix, reason in EXCLUDED_AREAS.items():
        if name.startswith(prefix + "/"):
            return False, reason
    category = relative.parts[0]
    if category in MIXED_DEFAULTS:
        return False, MIXED_DEFAULTS[category]
    return (True, "Base package test directory.") if category in CATEGORIES else (False, "Area outside the base doctest scope.")


def discover(root):
    included = {category: [] for category in CATEGORIES}
    excluded = []
    for path in sorted(root.rglob("test_*.py")):
        relative = path.relative_to(root)
        if "tests" not in relative.parts:
            continue
        keep, reason = file_scope(relative)
        if keep:
            included[relative.parts[0]].append(path)
        else:
            excluded.append({"file": relative.as_posix(), "reason": reason})
    # Preserve the established core/polys top-level order before new subpackages.
    for category in ("core", "polys"):
        included[category].sort(key=lambda p: (p.parent != root / category / "tests", p.as_posix()))
    return included, excluded


class TestDeadline(BaseException):
    """An upstream `except Exception` must not swallow the test's deadline."""


def test_alarm(signum, frame):
    try:
        extract._alarm(signum, frame)
    except extract.Timeout:
        raise TestDeadline(frame) from None


OPERATORS = {"==": operator.eq, "!=": operator.ne, "is": operator.is_, "is not": operator.is_not,
             "truthy": lambda a, b: bool(a), "falsy": lambda a, b: not a}


# A Float's binary precision and mpmath value: symjs exposes them as Float.prec and Float.mpf.
FLOAT_STORAGE = ("_prec", "_mpf_")
# An assertion on every element of a longer comprehension is not expanded into one case per element.
MAX_COMPREHENSION_ITEMS = 1000
# The functions of sympy.polys.matrices.dense whose names start with this prefix write their result into their arguments.
IN_PLACE_PREFIX = "ddm_i"
IN_PLACE_MODULE = "sympy.polys.matrices.dense"


def in_place_function(node, function):
    """function(...) with the names of the arguments an in-place function may write into."""
    names = getattr(node, "in_place_names", None)
    return function if names is None else call_hook("in_place", function, ast.Constant(names))


def call_hook(name, *args):
    return ast.Call(ast.Attribute(ast.Name("_compat_capture", ast.Load()), name, ast.Load()), list(args), [])


def inline_lambdify(func):
    """In lambdify(args, expr)(values), observe the lambdify call that builds the callee."""
    if (isinstance(func, ast.Call) and isinstance(func.func, ast.Name) and func.func.id == "lambdify"
            and not any(isinstance(a, ast.Starred) for a in func.args)):
        return ast.copy_location(ast.Call(call_hook("inline_call", func.func), func.args, func.keywords), func)
    return func


def exception_summary(error):
    return (str(error).splitlines() or [type(error).__name__])[0][:240]


def guard_statements(body, module):
    """Let an expected-failure test go on after an assertion or raises() statement that raises.

    Such a statement binds no name, so the statements after it run on the same
    state. Blocks under `with` are left alone: their context may expect the error.
    A statement listed in UNRUN is not executed; its sites are omitted.
    """
    guarded = []
    for statement in body:
        if isinstance(statement, (ast.For, ast.While, ast.If)):
            statement.body = guard_statements(statement.body, module)
            statement.orelse = guard_statements(statement.orelse, module)
        elif isinstance(statement, ast.Assert) or (isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call)
                                                   and mark_name(statement.value.func) == "raises"):
            span = (ast.Constant(statement.lineno), ast.Constant(statement.end_lineno))
            error = ast.Name("_compat_error", ast.Load())
            handler = ast.ExceptHandler(ast.Name("BaseException", ast.Load()), "_compat_error",
                                        [ast.Expr(call_hook("statement_failed", error, *span))])
            statement = ast.copy_location(ast.Try([statement], [handler], [], []), statement)
            if (module, statement.lineno) in UNRUN:
                statement = ast.copy_location(ast.If(call_hook("unrun", *span), [ast.Pass()], [statement]), statement)
        guarded.append(statement)
    return guarded


def asserted_names(test):
    """The names an assertion reads: G and H in `assert G == H`, `assert len(G) == 2` or `assert not G`."""
    return {n.id for n in ast.walk(test) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)}


def raises_call(node):
    return isinstance(node, ast.Call) and (
        isinstance(node.func, ast.Name) and node.func.id == "raises"
        or isinstance(node.func, ast.Attribute) and node.func.attr == "raises")


# Python builtins applied to a measured value in an assertion (len(f(x)) == 2, str(f(x)) == '...'):
# the case measures the inner call and the replay applies the same projection to its result.
PROJECTIONS = {"len", "list", "tuple", "str", "repr", "set", "dict"}
FRAME_BUILTINS = {"eval", "exec", "locals", "globals", "super", "vars", "dir"}


def needs_caller_frame(call):
    return isinstance(call.func, ast.Name) and call.func.id in FRAME_BUILTINS


def comprehension_projection(node):
    """The iterated node of [str(r) for r in <node>], or None."""
    if not (isinstance(node, ast.ListComp) and len(node.generators) == 1):
        return None
    generator = node.generators[0]
    element = node.elt
    if (generator.ifs or generator.is_async or not isinstance(generator.target, ast.Name)
            or not (isinstance(element, ast.Call) and isinstance(element.func, ast.Name) and element.func.id == "str"
                    and len(element.args) == 1 and not element.keywords
                    and isinstance(element.args[0], ast.Name) and element.args[0].id == generator.target.id)):
        return None
    return generator.iter


def projection(node):
    """(builtin name, projected node) of an assertion side that applies a projection, or None."""
    if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in PROJECTIONS
            and len(node.args) == 1 and not node.keywords and not isinstance(node.args[0], ast.Starred)):
        return node.func.id, node.args[0]
    # The dispersion set consists of integers, so Python's default sort has
    # an exact numerical ordering in the replay, including the empty set.
    if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "sorted"
            and len(node.args) == 1 and not node.keywords and isinstance(node.args[0], ast.Call)
            and mark_name(node.args[0].func) == "dispersionset"):
        return "sorted", node.args[0]
    inner = comprehension_projection(node)
    return ("str-items", inner) if inner is not None else None


def max_abs_bound(node):
    """(relation, max call, atoms call, bound) of max(abs(f) for f in e.atoms(...)) < bound, or None."""
    relations = {ast.Lt: "__lt__", ast.LtE: "__le__"}
    if not (isinstance(node, ast.Compare) and len(node.ops) == 1 and type(node.ops[0]) in relations
            and isinstance(bound := node.comparators[0], ast.Constant) and type(bound.value) in (int, float)):
        return None
    maximum = node.left
    if not (isinstance(maximum, ast.Call) and isinstance(maximum.func, ast.Name) and maximum.func.id == "max"
            and len(maximum.args) == 1 and not maximum.keywords and isinstance(maximum.args[0], ast.GeneratorExp)):
        return None
    generator = maximum.args[0]
    loop = generator.generators[0] if len(generator.generators) == 1 else None
    element = generator.elt
    if not (loop and not loop.ifs and not loop.is_async and isinstance(loop.target, ast.Name)
            and isinstance(element, ast.Call) and isinstance(element.func, ast.Name) and element.func.id == "abs"
            and len(element.args) == 1 and isinstance(element.args[0], ast.Name) and element.args[0].id == loop.target.id):
        return None
    atoms = loop.iter
    if not (isinstance(atoms, ast.Call) and isinstance(atoms.func, ast.Attribute) and atoms.func.attr == "atoms"
            and isinstance(atoms.func.value, ast.Name) and not atoms.keywords
            and all(isinstance(a, (ast.Name, ast.Attribute)) for a in atoms.args)):
        return None
    return relations[type(node.ops[0])], maximum, atoms, bound


def pure_projection(node):
    """str(e) or repr(e) of a name: an operand that reads the same value each time it is evaluated."""
    projected = projection(node)
    return projected is not None and projected[0] in ("str", "repr") and isinstance(projected[1], ast.Name)


def assignment_targets(node):
    """A name or nested sequence of names bound by assignment, excluding starred targets."""
    def target_names(target):
        if isinstance(target, ast.Name):
            return target.id
        if isinstance(target, (ast.Tuple, ast.List)) and target.elts:
            names = tuple(target_names(t) for t in target.elts)
            if None not in names:
                return names
        return None

    return target_names(node.targets[0]) if len(node.targets) == 1 else None


COORDINATE_BOUNDS = ("computed-coordinate-bounds: bounds on the coordinates of a random_point() draw; the port draws "
                     "its own point, so only a property replay (draw in the port, then check the bounds) would verify it")

# Identity checks on an attribute or method of a serialized object, by the measured name.
IDENTITY_OF_STATE = {
    ".module": "identity of an element's module with the module the test built: the case reads .module from the "
               "serialized element, which holds that module by construction; only the producing calls (F.convert, "
               "M.convert, C(0).unify) replayed with the identity taken against their own operands would verify it",
    ".parent": "identity of an element's parent with the extension the test built: the case reads parent() from the "
               "serialized element, which holds that extension by construction; only A.generator replayed with the "
               "identity taken against A would verify it",
    ".alias": "identity of an algebraic number's alias with the field's alias: the case reads .alias from the serialized "
              "number, which holds it by construction; only to_alg_num replayed with the identity taken against the "
              "field's alias would verify it",
    ".to_DM": "M.to_DM() is not M._rep: identity against the private representation _rep of a Matrix, which symjs "
              "does not expose",
}

# Pseudoprime tests whose comprehension sweeps over native integers are recorded as bitmaps.
SWEPT_PREDICATES = {"mr", "is_lucas_prp", "is_strong_lucas_prp", "is_extra_strong_lucas_prp"}


# Statements of a raises() block that no public call expresses, by their form.
RAISING_STATEMENTS = {
    "assignment:Subscript": "assignment:Subscript: Python item assignment (target[key] = value) expected to raise; the "
                            "Python __setitem__ protocol, which symjs objects do not have",
    "assignment:Attribute": "assignment:Attribute: Python attribute assignment (obj.attr = value) expected to raise; "
                            "Python's attribute protocol on an immutable SymPy object",
    "ClassDef": "ClassDef: a Python class definition expected to raise at class creation; the Python class protocol "
                "of the test's own Function subclass",
    "ImportFrom": "ImportFrom: a Python import expected to raise ImportError; Python's import machinery",
}


def literal_operand(node):
    try:
        ast.literal_eval(node)
    except ValueError:
        return False
    return True


def slice_call(node):
    """slice(lower, upper, step) for the ast.Slice of a subscript."""
    parts = [part if part is not None else ast.Constant(None) for part in (node.lower, node.upper, node.step)]
    return ast.Call(ast.Name("slice", ast.Load()), parts, [])


def inline_comprehensions(function):
    """Move `name = [f(t) for t in xs]` into the assertion `name == R` that follows it, as `[f(t) for t in xs] == R`.

    The assertion then checks each item of the comprehension. Only statements that call nothing and do not touch
    the comprehension's names may stand between the two, and the name is not read again before it is reassigned."""
    loads = [n for n in ast.walk(function) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)]
    stores = [n for n in ast.walk(function) if isinstance(n, ast.Name) and isinstance(n.ctx, (ast.Store, ast.Del))]
    for block in [b for n in ast.walk(function) for b in (getattr(n, f, None) for f in ("body", "orelse", "finalbody"))
                  if isinstance(b, list) and b and all(isinstance(s, ast.stmt) for s in b)]:
        for index, statement in enumerate(block):
            if not (isinstance(statement, ast.Assign) and len(statement.targets) == 1 and isinstance(statement.targets[0], ast.Name)
                    and isinstance(statement.value, ast.ListComp) and len(statement.value.generators) == 1
                    and not statement.value.generators[0].ifs):
                continue
            name, comp = statement.targets[0].id, statement.value
            free = {n.id for n in ast.walk(comp) if isinstance(n, ast.Name)}
            following = index + 1
            while (following < len(block) and isinstance(block[following], ast.Assign)
                   and not any(isinstance(n, (ast.Call, ast.NamedExpr)) for n in ast.walk(block[following]))
                   and not ({n.id for n in ast.walk(block[following]) if isinstance(n, ast.Name)} & (free | {name}))):
                following += 1
            if following >= len(block):
                continue
            check = block[following]
            if not (isinstance(check, ast.Assert) and isinstance(check.test, ast.Compare) and len(check.test.ops) == 1
                    and isinstance(check.test.ops[0], ast.Eq) and isinstance(check.test.left, ast.Name)
                    and check.test.left.id == name and name not in {n.id for n in ast.walk(check.test.comparators[0])
                                                                       if isinstance(n, ast.Name)}):
                continue
            if any(isinstance(n, ast.Call) and not (isinstance(n.func, ast.Name) and isinstance(getattr(sympy, n.func.id, None), type))
                   for n in ast.walk(check.test.comparators[0])):
                # row == binomial_coefficients_list(n): the call on the right is the measured value
                continue
            end = check.end_lineno
            # a later read of the name needs the assignment, unless the name is reassigned before it
            if any(n.id == name and n.lineno > end and not any(s.id == name and end < s.lineno <= n.lineno for s in stores)
                   for n in loads):
                continue
            check.test.left = ast.copy_location(comp, check.test.left)
            block[index] = ast.copy_location(ast.Pass(), statement)


# Python iteration helpers: a loop over their result does not iterate one measured call.
ITERATION_BUILTINS = {"range", "enumerate", "zip", "sorted", "reversed", "list", "tuple", "set", "dict", "map", "filter",
                      "iter", "product", "permutations", "combinations", "combinations_with_replacement", "islice",
                      "chain", "items", "keys", "values", "len", "frozenset", "cartes", "variations", "subsets"}


# Module-level calls that only create the test's symbols and functions.
SYMBOL_FACTORIES = {"symbols", "Symbol", "Dummy", "Wild", "Function", "var", "IndexedBase", "Idx", "MatrixSymbol",
                    "Integer", "Rational", "S", "sympify", "Float"}


OUT_OF_SCOPE = {
    "minidom object properties", "CPython metadata, numeric ABCs and caches", "Parser transformation registry",
    "Host scalar/container classes", "Lazy imports and tracing", "Worker-thread isolation", "Default object truth",
    "Comparator self-tests", "Internal Meijer rewrite oracle",
}
# Runtime groups whose Python operation on a measured result is replayed as a step on the port's result.
RESULT_CHAIN_GROUPS = {"Computed scalar or symbolic relation", "Collections observing a mathematical result"}
TEST_UTILITY_GROUPS = {
    "Comparator self-tests", "Internal Meijer rewrite oracle", "Numerical identities",
    "Hypergeometric operators and plans", "Approximate geometry, integrals and solutions",
    "Meijer antiderivative", "Associated Legendre reference values",
}


class Instrument(ast.NodeTransformer):
    """Wrap only the measured expression, leaving Python evaluation/control flow intact."""

    def __init__(self, source, module=None, review=None):
        self.module = module
        self.review = review or {}
        self.source = source
        self.source_lines = source.encode().splitlines(keepends=True)
        self.sites = []
        self.owner = "<module>"
        self.function = None
        self.marked = False
        # Names that assertions of the current function read: only their assignments are bound.
        self.asserted = set()
        self.numeric_names = set()

    def visit_Module(self, node):
        # Module-level assignments are bound for the names that any test asserts on.
        self.tree = copy.deepcopy(node)
        self.originals = {(n.lineno, n.name): n for n in ast.walk(self.tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}
        self.asserted = {name for child in ast.walk(node) if isinstance(child, ast.Assert)
                         for name in asserted_names(child.test)}
        self.generic_visit(node)
        return node

    def bindings_of(self, name, function=False):
        """(kind, node) of each statement of the current test, or else of the module, that binds `name`."""
        found = []
        function = self.function if function is False else function
        for scope in (function, getattr(self, "tree", None)):
            if scope is None:
                continue
            nodes = ast.walk(scope) if scope is function else iter(scope.body)
            for n in nodes:
                if isinstance(n, ast.Assign) and any(isinstance(e, ast.Name) and e.id == name
                                                     for t in n.targets for e in ast.walk(t)):
                    found.append(("assign", n.value))
                elif isinstance(n, ast.AugAssign) and isinstance(n.target, ast.Name) and n.target.id == name:
                    found.append(("accumulated", n.value))
                elif (isinstance(n, ast.Expr) and isinstance(n.value, ast.Call) and isinstance(n.value.func, ast.Attribute)
                      and isinstance(n.value.func.value, ast.Name) and n.value.func.value.id == name
                      and n.value.func.attr in ("append", "extend", "add", "update", "insert", "sort", "remove", "pop")):
                    found.append(("accumulated", n.value))
                elif isinstance(n, (ast.For, ast.comprehension)) and any(isinstance(e, ast.Name) and e.id == name
                                                                       for e in ast.walk(n.target)):
                    found.append(("loop", n.iter))
                elif isinstance(n, ast.arg) and n.arg == name:
                    found.append(("parameter", None))
                elif isinstance(n, ast.withitem) and n.optional_vars is not None and any(
                        isinstance(e, ast.Name) and e.id == name for e in ast.walk(n.optional_vars)):
                    found.append(("context", None))
                elif isinstance(n, (ast.Import, ast.ImportFrom)) and any((a.asname or a.name) == name for a in n.names):
                    found.append(("import", None))
            if found:
                return found
        return found

    def provenance(self, name, function=False):
        """How the test produces the value of a name that no observed call bound, for the omission detail."""
        kinds = []
        for kind, value in self.bindings_of(name, function):
            if kind == "assign":
                kind = ("call" if isinstance(value, ast.Call) else
                        "comprehension" if isinstance(value, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)) else
                        "literal" if isinstance(value, (ast.Constant, ast.List, ast.Tuple, ast.Dict, ast.Set)) else
                        "expression")
            kinds.append(kind)
        return "+".join(dict.fromkeys(kinds)) or "global"

    def constructed(self, node, depth=0):
        """Whether an expression builds its value from literals, imported names and class constructors only."""
        if depth > 8:
            return False
        if isinstance(node, ast.Constant):
            return True
        if isinstance(node, ast.Name):
            bindings = self.bindings_of(node.id)
            return all(kind == "import" or kind in ("assign", "loop") and value is not None and self.constructed(value, depth + 1)
                       for kind, value in bindings)
        if isinstance(node, (ast.Tuple, ast.List, ast.Set)):
            return all(self.constructed(e, depth + 1) for e in node.elts)
        if isinstance(node, ast.Attribute):
            return isinstance(node.value, ast.Name) and node.value.id == "S"
        if isinstance(node, ast.UnaryOp):
            return self.constructed(node.operand, depth + 1)
        if isinstance(node, ast.BinOp):
            return self.constructed(node.left, depth + 1) and self.constructed(node.right, depth + 1)
        if isinstance(node, ast.Call):
            # a class of SymPy's namespace: Pow(1, 2, evaluate=False), Symbol("x")
            head = node.func.id if isinstance(node.func, ast.Name) else None
            return (head is not None and isinstance(getattr(sympy, head, None), type)
                    and all(self.constructed(a, depth + 1) for a in node.args)
                    and all(self.constructed(k.value, depth + 1) for k in node.keywords))
        return False

    def site(self, node):
        index = len(self.sites)
        lines = self.source_lines[node.lineno - 1:node.end_lineno]
        lines[-1] = lines[-1][:node.end_col_offset]
        lines[0] = lines[0][node.col_offset:]
        self.sites.append({"line": node.lineno, "src": b"".join(lines).decode(),
                           "owner": self.owner, "provenance": functools.partial(self.provenance, function=self.function)})
        return ast.Constant(index)

    def visit_FunctionDef(self, node):
        before, asserted, marked, before_names = self.owner, self.asserted, self.marked, self.numeric_names
        if (self.module, node.name) in TOOSLOW_RUNS:
            node.decorator_list = [d for d in node.decorator_list if mark_name(d) != "tooslow"]
            self.marked = True
        xfail = node.name.startswith("test") and any(mark_name(d) in ("xfail", "XFAIL") for d in node.decorator_list)
        if node.name.startswith("test") and any(mark_name(d) in RUN_MARKS for d in node.decorator_list):
            self.marked = True
            # Standalone SymPy decorators wrap the body and turn its exception
            # into XFail/XPass. Other decorators still bind and execute normally.
            node.decorator_list = [d for d in node.decorator_list
                                   if not (isinstance(d, ast.Name) and d.id in ("XFAIL", "slow"))]
        self.owner = node.name
        before_function, self.function = self.function, getattr(self, "originals", {}).get((node.lineno, node.name))
        groups = {runtime_groups().get((self.module, n.lineno)) for n in ast.walk(node) if isinstance(n, ast.Assert)}
        self.numeric_names = set()
        if groups.intersection(TEST_UTILITY_GROUPS - OUT_OF_SCOPE):
            names = {"s", "ops", "h2", "integral", "pdf01", "cdf01", "sol_linsolve", "f_apart", "ret", "e1", "dp", "dr", "sympy_result_integer", "sympy_result_complex"}
            if self.module == "sympy.geometry.tests.test_polygon":
                names.add("r")
            if self.module == "sympy.integrals.tests.test_integrals":
                names.add("g")
            if self.module == "sympy.simplify.tests.test_hyperexpand":
                names.add("h")
            assignments = {n.targets[0].id for n in ast.walk(node) if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name)}
            self.numeric_names = names & assignments
            if self.module == "sympy.simplify.tests.test_hyperexpand" and node.name == "test_reduction_operators":
                self.numeric_names.add("ops")
        inline_comprehensions(node)
        self.asserted = {name for child in ast.walk(node) if isinstance(child, ast.Assert)
                         for name in asserted_names(child.test)}
        # for v in vecs: the items of an asserted loop variable come from the iterated name's call
        self.asserted |= {n.iter.id for n in ast.walk(node) if isinstance(n, ast.For) and isinstance(n.iter, ast.Name)
                          and any(isinstance(t, ast.Name) and t.id in self.asserted for t in ast.walk(n.target))}
        if self.marked and node.name == "test_to_euler":
            self.asserted.add("euler_from_q")
        # raises(StopIteration, lambda: next(it)): the raises check measures the next item of the bound iterator
        self.asserted |= {n.args[0].id for call in ast.walk(node) if raises_call(call)
                          for n in ast.walk(call) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)
                          and n.func.id == "next" and len(n.args) == 1 and isinstance(n.args[0], ast.Name)}
        # Follow local aliases back to the assignment that produced their value.
        aliases = [(n.targets[0].id, n.value.id) for n in ast.walk(node)
                   if isinstance(n, ast.Assign) and len(n.targets) == 1
                   and isinstance(n.targets[0], ast.Name) and isinstance(n.value, ast.Name)]
        # it = iter(S): the items of the iterator come from the call that produced S
        aliases += [(n.targets[0].id, n.value.args[0].id) for n in ast.walk(node)
                    if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name)
                    and isinstance(n.value, ast.Call) and isinstance(n.value.func, ast.Name) and n.value.func.id == "iter"
                    and len(n.value.args) == 1 and not n.value.keywords and isinstance(n.value.args[0], ast.Name)]
        while extra := {source for target, source in aliases if target in self.asserted} - self.asserted:
            self.asserted.update(extra)
        if self.module == LAMBDIFY_TEST_MODULE and node.name == "test_lambdify_cse":
            self.asserted.add("result")
        if xfail:
            node.body = guard_statements(node.body, self.module)
        for call in ast.walk(node):
            # ddm_iadd(a, b) and the other in-place dense matrix functions store their result in their arguments
            if (isinstance(call, ast.Call) and isinstance(call.func, ast.Name) and call.func.id.startswith(IN_PLACE_PREFIX)
                    and any(isinstance(a, ast.Name) for a in call.args)):
                call.in_place_names = tuple(a.id if isinstance(a, ast.Name) else None for a in call.args)
        self.generic_visit(node)
        self.owner, self.asserted, self.marked, self.numeric_names = before, asserted, marked, before_names
        self.function = before_function
        return node

    def visit_Return(self, node):
        if self.module == LAMBDIFY_TEST_MODULE and self.owner == "lambdify":
            node.value = inline_lambdify(node.value)
        return self.generic_visit(node)

    def chained(self, site):
        """Whether a Python operation on a measured result is recorded as a step of the measured call."""
        index = getattr(site, "value", None)
        return self.marked or (index is not None and runtime_groups().get(
            (self.module, self.sites[index]["line"])) in RESULT_CHAIN_GROUPS)

    def measured(self, node, site):
        chained = self.chained(site)
        if (self.marked or getattr(node, "result_chain", False)) and isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            receiver = node.func.value
            if isinstance(receiver, (ast.Call, ast.Name, ast.Subscript, ast.BinOp, ast.UnaryOp)) and node.func.attr in RESULT_METHODS:
                producer = self.observed(receiver, site)
                if producer is not None:
                    follow = call_hook("result_method", site, producer, ast.Constant(node.func.attr))
                    return ast.copy_location(ast.Call(follow, node.args, node.keywords), node)
        if self.marked and isinstance(node, ast.Call) and isinstance(node.func, ast.Call):
            producer = self.measured(node.func, site)
            if producer is not None:
                applied = call_hook("result_method", site, producer, ast.Constant("__call__"))
                return ast.copy_location(ast.Call(applied, node.args, node.keywords), node)
        if isinstance(node, ast.Attribute) and node.attr in FLOAT_STORAGE and isinstance(node.value, (ast.Call, ast.Name)):
            # Float(0.125, 22)._prec: the stored precision of the call's result, not of a serialized Float
            producer = self.observed(node.value, site)
            if producer is not None:
                return ast.copy_location(call_hook("result_attribute", site, producer, ast.Constant(node.attr)), node)
        if self.marked and isinstance(node, ast.Attribute) and isinstance(node.value, ast.Call) and not node.attr.startswith("_"):
            producer = self.measured(node.value, site)
            if producer is not None:
                return ast.copy_location(call_hook("result_attribute", site, producer, ast.Constant(node.attr)), node)
        if (chained and not self.marked and isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name)
                and not node.attr.startswith("_")):
            # b.p of a name bound to a measured call: the attribute of the call's result
            producer = self.observed(node.value, site)
            return ast.copy_location(call_hook("result_attribute", site, producer, ast.Constant(node.attr)), node)
        if chained and isinstance(node, (ast.BinOp, ast.UnaryOp, ast.Compare)):
            operation = self.synthetic(node)
            if operation and operation[0] != "__contains__":
                name, receiver, args = operation
                # An operand computed by another call would enter the case as SymPy's literal value.
                computed = not self.marked and any(isinstance(part, ast.Call) for arg in args for part in ast.walk(arg))
                if any(isinstance(part, ast.Name) for part in ast.walk(receiver)) and not computed:
                    counted = projection(receiver) if not self.marked else None
                    if counted and counted[0] == "len" and (inner := self.observed(counted[1], site)) is not None:
                        # len(result) < 1: the length of the measured result, then the comparison
                        producer = call_hook("project_result", site, ast.Constant("len"), receiver.func, inner)
                    else:
                        producer = self.observed(receiver, site)
                    if producer is not None:
                        return ast.copy_location(call_hook("result_operator", site, producer, ast.Constant(name), *args), node)
        if chained and isinstance(node, ast.Subscript) and not isinstance(node.slice, ast.Slice) and not self.ddm_indices(node):
            producer = self.observed(node.value, site)
            if producer is not None:
                return ast.copy_location(call_hook("item_result", site, producer, node.slice), node)
        if self.ddm_indices(node):
            return call_hook("ddm_read", site, node.value.value, node.value.slice, node.slice)
        if isinstance(node, ast.NamedExpr):
            value = self.measured(node.value, site)
            if value is not None:
                bound = call_hook("bind_result", site, ast.Constant(node.target.id), value)
                return ast.copy_location(ast.NamedExpr(node.target, bound), node)
        if isinstance(node, ast.Call):
            if needs_caller_frame(node):
                return None
            if (isinstance(node.func, ast.Name) and node.func.id == "capture" and len(node.args) == 1
                    and isinstance(node.args[0], ast.Lambda)):
                body = node.args[0].body
                if isinstance(body, ast.Call) and isinstance(body.func, ast.Attribute) and body.func.attr == "print_nonzero":
                    body.func = call_hook("capture_printer", site, body.func.value, ast.Constant(body.func.attr))
            if (isinstance(node.func, ast.Name) and node.func.id == "next" and len(node.args) == 1 and not node.keywords
                    and isinstance(iterated := node.args[0], (ast.Name, ast.Call))):
                # next(e): the next item of an iterator that a measured call produced
                source = iterated if isinstance(iterated, ast.Name) else self.measured(iterated, site)
                if source is not None:
                    name = ast.Constant(iterated.id if isinstance(iterated, ast.Name) else None)
                    return ast.copy_location(call_hook("next_item", site, node.func, name, source), node)
            if isinstance(node.func, ast.Attribute):
                prepared = call_hook("method", site, node.func.value, ast.Constant(node.func.attr))
            else:
                prepared = call_hook("function", site, in_place_function(node, inline_lambdify(node.func)))
            return ast.copy_location(ast.Call(prepared, node.args, node.keywords), node)
        if (isinstance(node, ast.Subscript) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Attribute)
                and isinstance(node.slice, ast.Constant) and type(node.slice.value) is int):
            producer = self.measured(node.value, site)
            if producer is not None:
                return ast.copy_location(call_hook("call_item", site, producer, node.slice), node)
        syn = self.synthetic(node)
        if syn is not None:
            name, receiver, args = syn
            return ast.copy_location(call_hook("synthetic", site, ast.Constant(name), receiver, *args), node)
        return None

    @staticmethod
    def synthetic(node):
        if isinstance(node, ast.Attribute) and node.attr == "_sparse_array":
            return node.attr, node.value, []
        if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Slice):
            return "__getitem__", node.value, [slice_call(node.slice)]
        return extract.synthetic_call(node)

    @staticmethod
    def assigned_call(label, value):
        if isinstance(value.func, ast.Attribute):
            prepared = call_hook("bind_method", label, value.func.value, ast.Constant(value.func.attr))
        else:
            prepared = call_hook("bind_function", label, in_place_function(value, inline_lambdify(value.func)))
        return ast.copy_location(ast.Call(prepared, value.args, value.keywords), value)

    def visit_Assign(self, node):
        value = node.value
        if ("ops" in self.numeric_names and isinstance(node.targets[0], ast.Tuple)
                and isinstance(value, ast.Call) and isinstance(value.func, ast.Name) and value.func.id == "reduce_order"):
            bind = call_hook("numeric_bind", ast.Constant("ops"), ast.Constant(ast.unparse(value) + "[1]"),
                             ast.Call(ast.Name("locals", ast.Load()), [], []), ast.Call(ast.Name("globals", ast.Load()), [], []),
                             ast.Constant(tuple(sorted(self.numeric_names))))
            return [ast.copy_location(ast.Expr(bind), node), self.assigned(node)]
        if (len(node.targets) == 1 and isinstance(node.targets[0], ast.Name) and node.targets[0].id in self.numeric_names):
            label = node.targets[0].id
            bind = call_hook("numeric_bind", ast.Constant(label), ast.Constant(ast.unparse(value)),
                             ast.Call(ast.Name("locals", ast.Load()), [], []),
                             ast.Call(ast.Name("globals", ast.Load()), [], []),
                             ast.Constant(tuple(sorted(self.numeric_names))))
            return [ast.copy_location(ast.Expr(bind), node), self.assigned(node)]
        if (len(node.targets) > 1 and isinstance(node.targets[0], ast.Name) and isinstance(value, ast.Call)
                and all(assignment_targets(ast.Assign([t], value)) is not None for t in node.targets[1:])):
            # a = b = f(...), a = (b, c) = f(...): the first name holds the call's result and every
            # later target is assigned from that name, which binds them to the same object
            first = node.targets[0]
            statements = [ast.copy_location(ast.Assign([first], value), node)]
            statements += [ast.copy_location(ast.Assign([target], ast.Name(first.id, ast.Load())), node)
                           for target in node.targets[1:]]
            return [self.assigned(ast.fix_missing_locations(statement)) for statement in statements]
        return self.assigned(node)

    def assigned(self, node):
        value = node.value
        if self.ddm_indices(target := node.targets[0]):
            return ast.copy_location(ast.Expr(call_hook("ddm_write", value, target.value.value, target.value.slice, target.slice)), node)
        if (len(node.targets) == 1 and isinstance(target, ast.Subscript) and isinstance(target.value, ast.Name)
                and target.value.id in self.asserted):
            # M[i, j] = v: an item assignment that changes the bound value in place
            part = lambda k: slice_call(k) if isinstance(k, ast.Slice) else k
            key = (ast.Tuple([part(k) for k in target.slice.elts], ast.Load()) if isinstance(target.slice, ast.Tuple)
                   else part(target.slice))
            return ast.copy_location(ast.Expr(call_hook("mutation_setitem", ast.Constant(target.value.id), target.value, key,
                                                        self.visit(value))), node)
        if (self.module == "sympy.geometry.tests.test_util" and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name)
                and isinstance(value, ast.Attribute) and value.attr == "coordinates" and isinstance(value.value, ast.Subscript)
                and isinstance(value.value.slice, ast.Constant) and value.value.slice.value == 0
                and isinstance(inner := value.value.value, ast.Call) and isinstance(inner.func, ast.Name) and inner.func.id == "intersection"):
            label = ast.Constant(node.targets[0].id)
            node.value = call_hook("intersection_coordinates", label, inner.func, ast.Tuple(inner.args, ast.Load()),
                                   ast.Dict([ast.Constant(k.arg) for k in inner.keywords], [k.value for k in inner.keywords]))
            return node
        if (self.module == "sympy.printing.tests.test_mathml" and isinstance(value, ast.Call)
                and isinstance(value.func, ast.Attribute) and value.func.attr == "_print"
                and len(value.args) == 1 and not value.keywords):
            node.value = call_hook("mathml_root", value.func.value, value.args[0])
            return node
        names = None if raises_call(node.value) else assignment_targets(node)
        # a lambdified function is observed even when only the results of its calls are asserted
        lambdified = isinstance(value, ast.Call) and isinstance(value.func, ast.Name) and value.func.id == "lambdify"
        node = self.generic_visit(node)
        value = node.value
        # A nested FactKB helper reads its compiled rules through a closure.
        rules_binding = isinstance(value, ast.Call) and isinstance(value.func, ast.Name) and value.func.id == "FactRules"
        if names is None or not (rules_binding or lambdified or any(n.id in self.asserted for n in ast.walk(node.targets[0]) if isinstance(n, ast.Name))):
            return node
        if self.function is None and not (isinstance(value, ast.Call) and mark_name(value.func) not in SYMBOL_FACTORIES):
            # symbols('x y') and literals of the module: names that no test measures as a result
            return node
        label = ast.Constant(names)
        if (self.marked and isinstance(value, ast.Call) and isinstance(value.func, ast.Attribute)
                and value.func.attr in RESULT_METHODS and isinstance(value.func.value, (ast.Call, ast.Subscript))):
            # An assignment has no assertion site. Its pending call becomes the
            # binding for a later assertion, including tuple unpacking indices.
            measured = self.measured(value, ast.Constant(None))
            if measured is not None:
                node.value = call_hook("bind_measured", label, measured)
                return node
        if isinstance(names, str) and isinstance(value, ast.Name):
            node.value = call_hook("bind_alias", label, ast.Constant(value.id), value)
            return node
        projected = projection(value)
        if (isinstance(names, str) and projected and projected[0] in ("list", "tuple")
                and isinstance(projected[1], ast.Call) and not needs_caller_frame(projected[1])):
            builtin, inner = projected
            node.value = call_hook("bind_collection", label, ast.Constant(builtin), value.func,
                                   self.assigned_call(label, inner))
            return node
        if isinstance(value, ast.Call) and needs_caller_frame(value):
            node.value = call_hook("unbind", label, value)
            return node
        if (isinstance(names, str) and isinstance(value, ast.Call) and isinstance(value.func, ast.Name)
                and value.func.id == "iter" and len(value.args) == 1 and not value.keywords
                and isinstance(value.args[0], ast.Name)):
            node.value = call_hook("bind_iterator", label, ast.Constant(value.args[0].id), value.func, value.args[0])
            return node
        if isinstance(value, ast.Call):
            node.value = self.assigned_call(label, value)
            return node
        syn = self.synthetic(value)
        if syn is not None:
            name, receiver, args = syn
            node.value = ast.copy_location(call_hook("bind_synthetic", label, ast.Constant(name), receiver, *args), value)
        else:
            node.value = call_hook("unbind", label, value)
        return node

    def visit_For(self, node):
        """for p in partition(n, k): each item of a measured call's list or iterator is that call's item k."""
        names = assignment_targets(ast.Assign([node.target], node.iter))
        iterated = node.iter
        node = self.generic_visit(node)
        if (names is None or node.orelse or not any(n.id in self.asserted for n in ast.walk(node.target) if isinstance(n, ast.Name))
                or not (isinstance(iterated, ast.Call) and not needs_caller_frame(iterated) and not raises_call(iterated)
                        and mark_name(iterated.func) not in ITERATION_BUILTINS
                        or isinstance(iterated, ast.Name) and iterated.id not in self.numeric_names)):
            return node
        label = f"@iterated{node.lineno}" if isinstance(iterated, ast.Call) else iterated.id
        if isinstance(iterated, ast.Call):
            source = self.assigned_call(ast.Constant(label), node.iter)
        else:
            source = node.iter
        node.iter = call_hook("iterated", ast.Constant(names), ast.Constant(label), source)
        return node

    def visit_Expr(self, node):
        call = node.value
        if isinstance(call, ast.Call) and not raises_call(call):
            # models.remove(next(result)): an item drawn as the argument of a statement call
            # advances the bound iterator, so later next() calls know their position
            for index, argument in enumerate(call.args):
                if (isinstance(argument, ast.Call) and isinstance(argument.func, ast.Name) and argument.func.id == "next"
                        and len(argument.args) == 1 and not argument.keywords and isinstance(argument.args[0], ast.Name)):
                    call.args[index] = ast.copy_location(call_hook("next_item", ast.Constant(None), argument.func,
                                                                   ast.Constant(argument.args[0].id), argument.args[0]), argument)
        if (self.marked and self.owner == "test_coset_enumeration" and isinstance(call, ast.Call)
                and isinstance(call.func, ast.Attribute) and call.func.attr in ("compress", "standardize")
                and isinstance(call.func.value, ast.Name) and not call.args and not call.keywords):
            receiver = call.func.value
            node.value = call_hook("coset_mutation", ast.Constant(receiver.id), receiver, ast.Constant(call.func.attr))
            return node
        if isinstance(call, ast.Call) and not raises_call(call):
            if hasattr(call, "in_place_names"):
                node.value = ast.copy_location(ast.Call(call_hook("mutating_call", in_place_function(call, call.func)),
                                                        call.args, call.keywords), call)
                return node
            if (isinstance(call.func, ast.Attribute) and call.func.attr == "postprocess" and isinstance(call.func.value, ast.Name)
                    and len(call.args) == 1 and not call.keywords and isinstance(call.args[0], ast.Name)
                    and call.args[0].id in self.asserted):
                # Expand.postprocess(opt): an option's postprocessing completes the options dict in place
                node.value = ast.copy_location(ast.Call(call_hook("argument_mutation", ast.Constant(call.args[0].id), call.func.value,
                                                                  ast.Constant(call.func.attr)), call.args, []), call)
                return node
            if (isinstance(call.func, ast.Name) and call.func.id == "next" and len(call.args) == 1 and not call.keywords
                    and isinstance(call.args[0], ast.Name)):
                node.value = call_hook("next_item", ast.Constant(None), call.func, ast.Constant(call.args[0].id), call.args[0])
                return node
            if (isinstance(call.func, ast.Attribute) and isinstance(call.func.value, ast.Name)
                    and call.func.value.id in self.asserted and not call.func.attr.startswith("_")):
                # M.row_op(...): a method that can change the bound value in place
                receiver = call.func.value
                node.value = ast.copy_location(ast.Call(call_hook("mutation_method", ast.Constant(receiver.id), receiver,
                                                                  ast.Constant(call.func.attr)), call.args, call.keywords), call)
                return node
        return self.generic_visit(node)

    def observed(self, node, site):
        group = None if getattr(site, "value", None) is None else runtime_groups().get((self.module, self.sites[site.value]["line"]))
        if self.ddm_indices(node):
            return self.measured(node, site)
        if group and isinstance(node, ast.Subscript) and isinstance(node.slice, (ast.Name, ast.Constant)):
            collection = self.observed(node.value, site)
            if collection is not None:
                return call_hook("project_item", site, collection, node.slice)
        if isinstance(node, ast.Name):
            return call_hook("bound_result", site, ast.Constant(node.id), node)
        return self.measured(node, site)

    def derived(self, lhs, site, op, rhs):
        """A check of a projected call or of a name bound to a measured call, or None."""
        if (op == "truthy" and isinstance(lhs, ast.Compare) and len(lhs.ops) == 1
                and isinstance(lhs.ops[0], ast.Gt) and isinstance(lhs.comparators[0], ast.Constant)
                and type(lhs.comparators[0].value) is int and lhs.comparators[0].value == 0):
            counted = projection(lhs.left)
            if counted and counted[0] == "len" and (measured := self.observed(counted[1], site)) is not None:
                positive = call_hook("positive_length", site, lhs.left.func, measured)
                return call_hook("check", site, ast.Constant(op), positive, rhs)
        if isinstance(lhs, ast.Compare) and len(lhs.ops) == 1 and isinstance(lhs.ops[0], ast.In):
            value, container = lhs.left, lhs.comparators[0]
            if self.chained(site) and isinstance(container, ast.Call):
                if (producer := self.measured(container, site)) is not None:
                    tested = call_hook("contains_result", site, value, producer)
                    return call_hook("check", site, ast.Constant(op), tested, rhs)
            if getattr(lhs, "shared_member", False) and isinstance(container, (ast.List, ast.Tuple)):
                tested = call_hook("member_result", site, self.observed(value, site), container)
                return call_hook("check", site, ast.Constant(op), tested, rhs)
            if (isinstance(container, (ast.List, ast.Tuple)) and isinstance(value, ast.Call)
                    and (measured := self.measured(value, site)) is not None):
                tested = call_hook("text_membership", site, ast.Constant(False), measured, container)
                return call_hook("check", site, ast.Constant(op), tested, rhs)
            if isinstance(value, ast.Constant) and isinstance(value.value, str):
                observed = self.observed(container, site)
                if observed is not None:
                    tested = call_hook("text_membership", site, ast.Constant(True), value, observed)
                    return call_hook("check", site, ast.Constant(op), tested, rhs)
        if (op in ("truthy", "falsy", "==", "!=") and isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name)
                and (self.module, lhs.func.id) in helper_check_names() and not lhs.keywords
                and not any(isinstance(a, ast.Starred) for a in lhs.args)):
            positions = {spec[1] for o, spec in HELPER_CHECKS.items() if o.endswith("." + lhs.func.id) and o.startswith(self.module + ".")}
            allowed = [p for p in (positions.pop() if len(positions) == 1 else ()) if p < len(lhs.args)]
            position = next((p for p in allowed if isinstance(lhs.args[p], ast.Call)), allowed[0] if allowed else None)
            if position is not None:
                # eq([f(x).evalf(10)], [value]): the one call of a list literal is the measured operand
                node = lhs.args[position]
                listed = isinstance(node, ast.List) and len(node.elts) == 1 and isinstance(node.elts[0], ast.Call)
                producer = self.observed(node.elts[0] if listed else node, site)
                if producer is not None:
                    operands = [producer if i == position else a for i, a in enumerate(lhs.args)]
                    checked = call_hook("helper_check", site, lhs.func, ast.Constant(position), ast.Constant(listed), *operands)
                    return call_hook("check", site, ast.Constant(op), checked, rhs)
        if (op in ("truthy", "falsy") and isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name)
                and (lhs.func.id in ("dumeq", "dummy_eq", "iterdicteq")
                     or lhs.func.id == "check" and self.module == "sympy.solvers.tests.test_solvers")
                and len(lhs.args) == 2 and not lhs.keywords and not any(isinstance(a, ast.Starred) for a in lhs.args)):
            producer = self.observed(lhs.args[0], site)
            if producer is not None:
                compared = call_hook("helper_comparison", site, lhs.func, producer, lhs.args[1])
                return call_hook("check", site, ast.Constant(op), compared, rhs)
        projected = projection(lhs)
        if (self.marked and isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name)
                and lhs.func.id == "sorted" and len(lhs.args) == 1 and not lhs.keywords
                and isinstance(lhs.args[0], ast.Call) and mark_name(lhs.args[0].func) == "keys"):
            projected = ("sorted", lhs.args[0])
        builtin, inner = (None, lhs) if projected is None else projected
        builtin_node = ast.Constant(None) if builtin is None else ast.Name("str" if builtin == "str-items" else builtin, ast.Load())
        if builtin == "len" and (collection := projection(inner)) and collection[0] in ("list", "tuple"):
            measured = self.observed(collection[1], site)
            if measured is not None:
                converted = call_hook("project_result", site, ast.Constant(collection[0]), inner.func, measured)
                counted = call_hook("project_result", site, ast.Constant("len"), builtin_node, converted)
                return call_hook("check", site, ast.Constant(op), counted, rhs)
        if (isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name) and lhs.func.id == "isinstance"
                and len(lhs.args) == 2 and not lhs.keywords and (isinstance(lhs.args[1], (ast.Name, ast.Attribute))
                or runtime_groups().get((self.module, self.sites[site.value]["line"])) and isinstance(lhs.args[1], (ast.Call, ast.Tuple)))):
            value, cls = lhs.args
            observed = self.observed(value, site)
            if observed is not None:
                tested = call_hook("instance_result", site, lhs.func, observed, cls)
                return call_hook("check", site, ast.Constant(op), tested, rhs)
        if (builtin is None and isinstance(inner, ast.Subscript) and runtime_groups().get((self.module, self.sites[site.value]["line"]))
                and (measured := self.observed(inner, site)) is not None):
            return call_hook("check", site, ast.Constant(op), measured, rhs)
        if builtin is None and not isinstance(inner, ast.Name):
            return None
        measured = self.observed(inner, site)
        if measured is None:
            return None
        if builtin:
            measured = call_hook("project_result", site, ast.Constant(builtin), builtin_node, measured)
        return call_hook("check", site, ast.Constant(op), measured, rhs)

    def split(self, node, tests):
        """Separate assertions, in order, for the given tests of one assert statement."""
        statements = []
        for test in tests:
            result = self.visit_Assert(ast.copy_location(ast.Assert(ast.copy_location(test, node.test), node.msg), node))
            statements.extend(result if isinstance(result, list) else [result])
        return statements

    def chain(self, node):
        """Split adjacent comparisons while evaluating shared operands only once."""
        tests = []
        left = node.test.left
        for index, (op, right) in enumerate(zip(node.test.ops, node.test.comparators)):
            if isinstance(op, ast.NotEq) and index and pure_projection(left) and isinstance(right, ast.Call):
                # str(e) != str(e.doit()): != is symmetric, and the call on the right is the measured one;
                # e.doit() continues the call bound to e, as str(e) on the left reads that call's result
                left, right = right, left
                inner = projection(left)
                if (inner and isinstance(inner[1], ast.Call) and isinstance(inner[1].func, ast.Attribute)
                        and isinstance(inner[1].func.value, ast.Name) and inner[1].func.attr in RESULT_METHODS):
                    inner[1].result_chain = True
            if index + 1 < len(node.test.ops) and pure_projection(right):
                # case == str(e) != ...: str of a bound name has no effects, so each link reads it on its own
                tests.append(self.chain_link(node, index, left, op, right))
                left = copy.deepcopy(right)
                continue
            if index + 1 < len(node.test.ops):
                # An AST-only identifier cannot collide with a name in Python source.
                name = f"@comparison{len(self.sites)}_{index}"
                target = ast.Name(name, ast.Store())
                value = right
                if isinstance(node.test.ops[index + 1], (ast.Is, ast.IsNot, ast.Eq, ast.NotEq, ast.In, ast.NotIn)):
                    # Retain the producing call for the next assertion on this value.
                    self.asserted.add(name)
                    value = self.visit_Assign(ast.Assign([target], right)).value
                right = ast.NamedExpr(target, value)
            tests.append(self.chain_link(node, index, left, op, right))
            if index + 1 < len(node.test.ops):
                left = ast.Name(name, ast.Load())
        return self.split(node, tests)

    @staticmethod
    def chain_link(node, index, left, op, right):
        link = ast.Compare(left, [op], [right])
        link.chain_link = True
        if index and isinstance(op, (ast.In, ast.NotIn)):
            link.shared_member = True
        if isinstance(op, (ast.Lt, ast.LtE, ast.Gt, ast.GtE)):
            operands = [node.test.left, *node.test.comparators]
            link.bound_names = tuple(o.id if isinstance(o, ast.Name) else None for o in operands[index:index + 2])
            link.coordinate_owners = tuple(o.value.id for o in operands
                                           if isinstance(o, ast.Attribute) and isinstance(o.value, ast.Name))
            link.coordinate_sides = tuple((o.value.id, o.attr) if isinstance(o, ast.Attribute) and isinstance(o.value, ast.Name)
                                          else None for o in operands[index:index + 2])
        return link

    @staticmethod
    def mathml_comparison(test):
        if not isinstance(test, ast.Compare) or len(test.ops) != 1:
            return None
        lhs, rhs = test.left, test.comparators[0]
        if isinstance(lhs, ast.Attribute) and lhs.attr in ("nodeName", "nodeValue"):
            obj, field = lhs.value, lhs.attr
        elif isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name) and lhs.func.id == "len":
            obj, field = lhs.args[0], "length"
        elif isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Attribute) and lhs.func.attr in ("toxml", "hasChildNodes"):
            obj, field = lhs.func.value, lhs.func.attr
        else:
            return None
        if field == "toxml":
            if not (isinstance(rhs, ast.Call) and isinstance(rhs.func, ast.Attribute) and rhs.func.attr == "toxml"
                    and isinstance(inner := rhs.func.value, ast.Call) and isinstance(inner.func, ast.Attribute)
                    and inner.func.attr == "_print" and len(inner.args) == 1):
                return None
            rhs = call_hook("mathml_root", inner.func.value, inner.args[0])
        return [obj, ast.Constant(field), ast.Constant(type(test.ops[0]).__name__), rhs]

    @staticmethod
    def comprehension_form(test):
        """(kind, comprehension, builtin or right-hand side) of an assertion on every element of a
        comprehension: all(c for ...), not any(c for ...), [f(x) for ...] == R or [x for ... if c] == R."""
        if (isinstance(test, ast.Compare) and len(test.ops) == 1 and isinstance(test.ops[0], (ast.Is, ast.Eq))
                and isinstance(test.comparators[0], ast.Constant) and test.comparators[0].value is True):
            test = test.left
        negated = isinstance(test, ast.UnaryOp) and isinstance(test.op, ast.Not)
        inner = test.operand if negated else test
        if (isinstance(inner, ast.Call) and isinstance(inner.func, ast.Name) and inner.func.id == ("any" if negated else "all")
                and len(inner.args) == 1 and not inner.keywords and isinstance(inner.args[0], (ast.GeneratorExp, ast.ListComp))):
            return ("none" if negated else "all"), inner.args[0], inner.func
        if (isinstance(test, ast.Compare) and len(test.ops) == 1 and isinstance(test.ops[0], ast.Eq)
                and isinstance(test.left, ast.ListComp)):
            comp = test.left
            if any(g.ifs for g in comp.generators[:-1]):
                return None
            if not comp.generators[-1].ifs:
                return "map", comp, test.comparators[0]
            names = {n.id for g in comp.generators for n in ast.walk(g.target) if isinstance(n, ast.Name)}
            parts = comp.elt.elts if isinstance(comp.elt, ast.Tuple) else [comp.elt]
            if all(isinstance(p, ast.Name) and p.id in names for p in parts):
                return "filter", comp, test.comparators[0]
        return None

    def plot_assertion(self, node, observation):
        name, index, field, left, expected = observation
        node.test = call_hook("plot_result", self.site(node), ast.Constant(name), ast.Name(name, ast.Load()),
                              ast.Constant(index), ast.Constant(field), left, expected)
        return node

    def comprehension_loop(self, node):
        """A loop asserting the condition of each element of a comprehension assertion, or None.

        The comprehension's own generators (and, except for a filter, its conditions) produce the
        items; each item is then checked by an assertion of its own on the same source line."""
        form = self.comprehension_form(node.test)
        if form is None:
            return None
        kind, comp, operand = form
        if (kind == "map" and isinstance(operand, ast.List) and not operand.elts and len(comp.generators) == 1
                and not comp.generators[0].ifs and not comp.generators[0].is_async and isinstance(comp.generators[0].iter, ast.Call)):
            # [f(i) for i in g(x)] == [] holds exactly when g(x) has no items: list(g(x)) == []
            node.test = ast.copy_location(ast.Compare(ast.Call(ast.Name("list", ast.Load()), [comp.generators[0].iter], []),
                                                      [ast.Eq()], [operand]), node.test)
            return None
        checked = comp.generators[-1].ifs if kind == "filter" else [comp.elt]
        if (kind == "map" and comprehension_projection(comp) is not None
                or not any(isinstance(n, (ast.Call, ast.Attribute, ast.Subscript, ast.BinOp, ast.UnaryOp, ast.Compare, ast.BoolOp))
                           for e in checked for n in ast.walk(e))):
            # [str(r) for r in f(x)] is one case of the call; [i for i in range(2)] checks no SymPy value.
            return None
        if any(g.is_async for g in comp.generators) or any(isinstance(n, (ast.NamedExpr, ast.Await, ast.Yield, ast.YieldFrom))
                                                           for n in ast.walk(comp)):
            return None
        targets = [g.target for g in comp.generators]
        if any(not isinstance(n, (ast.Name, ast.Tuple, ast.List, ast.Starred, ast.Store))
               for t in targets for n in ast.walk(t)):
            return None
        names = list(dict.fromkeys(n.id for t in targets for n in ast.walk(t) if isinstance(n, ast.Name)))
        index = len(self.sites)
        renamed = {name: f"@item{index}_{name}" for name in names}

        def rename(expr):
            expr = copy.deepcopy(expr)
            for n in ast.walk(expr):
                if isinstance(n, ast.Name) and n.id in renamed:
                    n.id = renamed[n.id]
            return expr

        generators = copy.deepcopy(comp.generators)
        condition = None
        if kind == "filter":
            conditions = generators[-1].ifs
            condition = conditions[0] if len(conditions) == 1 else ast.BoolOp(ast.And(), conditions)
            generators[-1].ifs = []
        tuple_of = lambda ids, ctx: (ast.Name(ids[0], ctx()) if len(ids) == 1 else ast.Tuple([ast.Name(i, ctx()) for i in ids], ctx()))
        # Items are drawn one at a time, as the comprehension does: a generator may reuse the object it yields.
        items = ast.GeneratorExp(tuple_of(names, ast.Load), generators)
        counter, expected = f"@item{index}", f"@expected{index}"
        if kind in ("all", "none"):
            builtin, rhs = operand, ast.Constant(None)
        else:
            builtin, rhs = ast.Constant(None), ast.NamedExpr(ast.Name(expected, ast.Store()), operand)
        site = self.site(node)
        if kind == "all":
            body = [ast.Assert(rename(comp.elt), node.msg)]
        elif kind == "none":
            body = [ast.Assert(ast.UnaryOp(ast.Not(), rename(comp.elt)), node.msg)]
        elif kind == "map":
            item = ast.Subscript(ast.Name(expected, ast.Load()), ast.Name(counter, ast.Load()), ast.Load())
            body = [ast.Assert(ast.Compare(rename(comp.elt), [ast.Eq()], [item]), node.msg)]
        else:
            member = ast.Compare(rename(comp.elt), [ast.In()], [ast.Name(expected, ast.Load())])
            body = [ast.If(member, [ast.Assert(rename(condition), node.msg)],
                           [ast.Assert(ast.UnaryOp(ast.Not(), rename(condition)), node.msg)])]
        for statement in body:
            for n in ast.walk(statement):
                if "lineno" in n._attributes and not hasattr(n, "lineno"):
                    ast.copy_location(n, node)
        inner = ast.Constant(())
        loop = ast.For(ast.Tuple([ast.Name(counter, ast.Store()), tuple_of([renamed[n] for n in names], ast.Store)], ast.Store()),
                       call_hook("comprehension_items", site, inner, ast.Constant(kind), builtin, items, rhs), body, [])
        ast.copy_location(loop, node)
        loop = self.visit(loop)
        # The element assertions report for the source line; a branch that no element takes is not a site of its own.
        inner.value = tuple(range(index + 1, len(self.sites)))
        return loop

    def visit_Assert(self, node):
        test = node.test
        if (self.module, node.lineno) in MATRIX_NFLOAT_SITES and self.owner == "test_nfloat":
            site = self.site(node)
            producer = self.observed(test.args[0], site)
            checked = call_hook("helper_check", site, test.func, ast.Constant(0), ast.Constant(False), producer, test.args[1])
            node.test = call_hook("check", site, ast.Constant("truthy"), checked, ast.Constant(True))
            return node
        if self.module == LAMBDIFY_TEST_MODULE and self.owner == "test_namespace_order" and node.lineno == 1014:
            node.test = call_hook("lambdified_namespace_check", self.site(node), ast.Name("if1", ast.Load()),
                                  ast.Tuple(test.left.args, ast.Load()), ast.Name("if2", ast.Load()), test.comparators[0])
            return node
        if self.module == LAMBDIFY_TEST_MODULE and self.owner == "assertAllClose" and node.lineno in (1971, 1973):
            # Keep the original relative/absolute check in Python, with the corresponding error bound for replay.
            args = ast.parse("result, i, r, " + ("abstol" if node.lineno == 1971 else "reltol * abs(r)"), mode="eval").body
            node.test = call_hook("lambdified_result_check", self.site(node), ast.Constant("result"), *args.elts[:2],
                                  ast.Constant(0), *args.elts[2:], ast.Constant("unsupported-assertion"),
                                  ast.Constant("lambdify CSE scalar tolerance"), test)
            return node
        if raises_call(test) and not test.keywords:
            # assert raises(E, f): raises returns its truthy exception info, so the assertion is the raises check
            return self.visit(ast.copy_location(ast.Expr(test), node))
        group = runtime_groups().get((self.module, node.lineno))
        if group in OUT_OF_SCOPE:
            site = self.site(node)
            reason = "test-utility" if group in TEST_UTILITY_GROUPS else "python-runtime-api"
            return [ast.copy_location(ast.Expr(call_hook("omit", site, ast.Constant(reason), ast.Constant(group))), node), node]
        if group in ("Computed scalar or symbolic relation", "Printer output") and isinstance(test, ast.Compare):
            names = {mark_name(n.func) for n in ast.walk(test) if isinstance(n, ast.Call)}
            if names & {"precedence", "rank", "count_ops", "float", "complex", "measure1", "measure2"} and isinstance(test.ops[0], (ast.Lt, ast.Gt, ast.LtE)):
                node.test = call_hook("scalar_comparison", self.site(node), test, ast.Call(ast.Name("locals", ast.Load()), [], []),
                                      ast.Call(ast.Name("globals", ast.Load()), [], []))
                return node
        if (group == "Computed scalar or symbolic relation" and self.module == "sympy.solvers.diophantine.tests.test_diophantine"
                and self.owner in ("test_prime_as_sum_of_two_squares", "test_sum_of_three_squares") and isinstance(test, ast.Compare)):
            squared = isinstance(test.left, ast.BinOp)
            node.test = call_hook("square_components", self.site(node), test, ast.Call(ast.Name("locals", ast.Load()), [], []),
                                  ast.Constant(squared))
            return node
        if group == "Plot series sampling" and self.module == "sympy.plotting.tests.test_series":
            node.test = call_hook("plot_check", self.site(node), test, ast.Call(ast.Name("locals", ast.Load()), [], []))
            return node
        if (group is None and self.module == "sympy.plotting.tests.test_series"
                and any(isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "np" for n in ast.walk(test))):
            node.test = call_hook("plot_expression", self.site(node), test, ast.Call(ast.Name("locals", ast.Load()), [], []),
                                  ast.Call(ast.Name("globals", ast.Load()), [], []))
            return node
        if group == "Plot series sampling" and isinstance(test, ast.Compare):
            # The intervalmath tests measure the endpoints of a fractional power.
            diff = test.left.args[0]
            endpoint = diff.left
            if isinstance(endpoint, ast.Attribute) and endpoint.attr in ("start", "end") and isinstance(endpoint.value, ast.Name):
                node.test = call_hook("interval_bound", self.site(node), ast.Constant(endpoint.value.id), endpoint.value,
                                      ast.Constant(endpoint.attr), diff.right, test.comparators[0])
                return node
        if (group == "Lambdified numerical functions" and isinstance(test, ast.Compare) and len(test.ops) == 1
                and isinstance(test.ops[0], ast.Lt) and isinstance(test.left, ast.Call)
                and isinstance(test.left.func, ast.Name) and test.left.func.id == "abs" and len(test.left.args) == 1):
            diff = test.left.args[0]
            value, ref = (diff.left, diff.right) if isinstance(diff, ast.BinOp) and isinstance(diff.op, ast.Sub) else (diff, ast.Constant(0))
            if isinstance(value, ast.Call) and isinstance(value.func, ast.Name) and not value.keywords:
                node.test = call_hook("lambdified_check", self.site(node), value.func, ast.Constant(value.func.id),
                                      ast.Tuple(value.args, ast.Load()), ref, test.comparators[0])
                return node
            if (bound := lambdified_operand(value)) is not None:
                node.test = call_hook("lambdified_result_check", self.site(node), *bound, ref, test.comparators[0],
                                      ast.Constant("python-runtime-api"), ast.Constant(None))
                return node
        if (group == "Monomial and signature order" and isinstance(test, ast.Compare) and len(test.ops) == 1
                and isinstance(test.ops[0], (ast.Lt, ast.Gt)) and isinstance(test.left, ast.Call)
                and isinstance(right := test.comparators[0], ast.Call) and isinstance(test.left.func, ast.Name)
                and ast.dump(test.left.func) == ast.dump(right.func) and not test.left.keywords and not right.keywords):
            node.test = call_hook("key_comparison", self.site(node), test.left.func, ast.Tuple(test.left.args, ast.Load()),
                                  ast.Tuple(right.args, ast.Load()), ast.Constant(isinstance(test.ops[0], ast.Gt)))
            return node
        if group in TEST_UTILITY_GROUPS - OUT_OF_SCOPE and isinstance(test, ast.Call) and isinstance(test.func, ast.Name):
            site = self.site(node)
            self.sites[site.value]["numeric_names"] = self.numeric_names
            node.test = call_hook("numerical_check", site, test.func, ast.Call(ast.Name("locals", ast.Load()), [], []),
                                  ast.Call(ast.Name("globals", ast.Load()), [], []), ast.Tuple(test.args, ast.Load()),
                                  ast.Dict([ast.Constant(k.arg) for k in test.keywords], [k.value for k in test.keywords]))
            return node
        if group == "MathML content and presentation":
            measured = self.mathml_comparison(test)
            if measured:
                node.test = call_hook("mathml_check", self.site(node), *measured)
                return node
        row = self.review.get(node.lineno)
        if (row and row[0] == "FLINT/GMPY guards on exact domain arithmetic" and isinstance(test, ast.BoolOp)
                and ast.unparse(test).startswith("F3.of_type(a) and a == ")):
            site = self.site(node)
            node.test = call_hook("field_result", site, ast.Name("F3", ast.Load()), ast.Name("a", ast.Load()),
                                  test.values[1].comparators[0], test)
            return node
        recipe = property_call(row[0], test) if row and row[2] else None
        if recipe:
            site = self.site(node)
            operands = [ast.parse(arg, mode="eval").body for arg in recipe[1:]]
            node.test = call_hook("property_check", site, ast.Constant(recipe[0]), test, *operands)
            return node
        if row and row[2] and row[0].startswith("Matplotlib guard on") and (observation := plot_observation(test)):
            # all(callable(t) for t in p[0].expr) reads the series, not each Python item
            if observation[2] == "all-callable":
                return self.plot_assertion(node, observation)
        if (loop := self.comprehension_loop(node)) is not None:
            return loop
        if (isinstance(test, ast.Compare) and len(test.ops) == 1 and isinstance(test.ops[0], ast.Eq)
                and isinstance(test.left, ast.Tuple) and isinstance(test.comparators[0], ast.Tuple)
                and len(test.left.elts) == len(test.comparators[0].elts)
                and not any(isinstance(e, ast.Starred) for e in (*test.left.elts, *test.comparators[0].elts))):
            # (f(x), g(x)) == (a, b) compares the items in order
            return self.split(node, [ast.copy_location(ast.Compare(a, [ast.Eq()], [b]), test)
                                     for a, b in zip(test.left.elts, test.comparators[0].elts)])
        if (isinstance(test, ast.BoolOp) and isinstance(test.op, ast.Or)
                and all(isinstance(v, ast.Compare) and len(v.ops) == 1 and isinstance(v.ops[0], ast.Eq) for v in test.values)
                and len({ast.dump(v.left) for v in test.values}) == 1 and not isinstance(test.values[0].left, ast.Call)
                and not any(isinstance(n, (ast.NamedExpr, ast.Await, ast.Yield, ast.YieldFrom)) for n in ast.walk(test))):
            # J == A or J == B: the value is one of the alternatives
            member = ast.copy_location(ast.Compare(test.values[0].left, [ast.In()],
                                                   [ast.List([v.comparators[0] for v in test.values], ast.Load())]), test)
            member.shared_member = True
            node.test = test = member
        if isinstance(test, ast.BoolOp) and isinstance(test.op, ast.And):
            return self.split(node, test.values)
        if isinstance(test, ast.Compare) and len(test.ops) > 1:
            # A numeric tolerance on computed output needs the computation and its
            # precision/backend, not two comparisons of captured Python numbers.
            tolerance = (isinstance(test.left, ast.UnaryOp) and isinstance(test.left.op, ast.USub)
                         and ast.dump(test.left.operand) == ast.dump(test.comparators[-1])
                         and any(isinstance(n, (ast.Call, ast.Subscript)) for operand in test.comparators[:-1]
                                 for n in ast.walk(operand)))
            if not tolerance and not isinstance(test.ops[0], (ast.In, ast.NotIn)):
                return self.chain(node)
            middle = test.comparators[0]
            value, ref = (middle.left, middle.right) if isinstance(middle, ast.BinOp) and isinstance(middle.op, ast.Sub) else (middle, ast.Constant(0))
            evalf = (self.module == LAMBDIFY_TEST_MODULE and self.owner == "test_sympy_lambda"
                     and isinstance(value, ast.Call) and isinstance(value.func, ast.Attribute)
                     and value.func.attr == "evalf" and not (value.args or value.keywords))
            if evalf:
                value = value.func.value
            if (tolerance and len(test.ops) == 2 and all(isinstance(o, ast.Lt) for o in test.ops)
                    and isinstance(value, ast.Call) and isinstance(value.func, ast.Name) and not value.keywords
                    and not any(isinstance(a, ast.Starred) for a in value.args)
                    and (evalf or not any(isinstance(n, ast.Call) for n in ast.walk(ref)))):
                # -prec < f(a) - ref < prec of a lambdified f is abs(f(a) - ref) < prec
                node.test = call_hook("lambdified_check", self.site(node), value.func, ast.Constant(value.func.id),
                                      ast.Tuple(value.args, ast.Load()), ref, test.comparators[1], ast.Constant(evalf))
                return node
            if (tolerance and len(test.ops) == 2 and all(isinstance(o, ast.Lt) for o in test.ops)
                    and (bound := lambdified_operand(value)) is not None
                    and not any(isinstance(n, ast.Call) for n in ast.walk(ref))):
                # -prec < d[0] + 1 < prec of d = f(a) is abs(d[0] - (-1)) < prec
                node.test = call_hook("lambdified_result_check", self.site(node), *bound, ref, test.comparators[1],
                                      ast.Constant("unsupported-assertion"), ast.Constant("computed-tolerance-bounds"))
                return node
        site = self.site(node)
        row = self.review.get(node.lineno)
        if row and row[2] and row[0].startswith("Matplotlib guard on"):
            if observation := plot_observation(test):
                return self.plot_assertion(node, observation)
            if row[0].endswith("plot arguments"):
                # Some upstream range checks end in "or (y, -10, 10)", a truthy tuple.
                omitted = call_hook("omit", site, ast.Constant("unsupported-assertion"),
                                    ast.Constant("plot argument assertion has no discriminating comparison: it ends in "
                                                 "'or' with a non-empty tuple, so it holds for any series"))
                return [ast.copy_location(ast.Expr(omitted), node), node]
        if getattr(test, "chain_link", False):
            self.sites[site.value]["chain_link"] = True
        if hasattr(test, "bound_names"):
            self.sites[site.value].update(bound_names=test.bound_names, coordinate_owners=test.coordinate_owners,
                                          coordinate_sides=test.coordinate_sides)
        lhs, rhs, op = node.test, ast.Constant(True), "truthy"
        if isinstance(lhs, ast.UnaryOp) and isinstance(lhs.op, ast.Not):
            lhs, rhs, op = lhs.operand, ast.Constant(False), "falsy"
        elif isinstance(lhs, ast.Compare):
            if len(lhs.ops) == 1 and isinstance(lhs.ops[0], (ast.Eq, ast.NotEq)):
                lhs, rhs, op = lhs.left, lhs.comparators[0], "==" if isinstance(lhs.ops[0], ast.Eq) else "!="
            elif len(lhs.ops) == 1 and isinstance(lhs.ops[0], ast.Is):
                # Decide which identities can be replayed after evaluating both sides.
                lhs, rhs, op = lhs.left, lhs.comparators[0], "is"
            elif len(lhs.ops) == 1 and isinstance(lhs.ops[0], ast.IsNot):
                lhs, rhs, op = lhs.left, lhs.comparators[0], "is not"
            elif len(lhs.ops) == 1 and isinstance(lhs.ops[0], (ast.Lt, ast.LtE, ast.Gt, ast.GtE)):
                # an order comparison: the relation itself is measured and must be true
                rhs, op = ast.Constant(True), "truthy"
            elif len(lhs.ops) == 1 and isinstance(lhs.ops[0], ast.In):
                # x in items: the membership is measured and must be true
                rhs, op = ast.Constant(True), "truthy"
            elif len(lhs.ops) == 1 and isinstance(lhs.ops[0], ast.NotIn):
                # x not in items: the membership is measured and must be false
                positive = ast.copy_location(ast.Compare(lhs.left, [ast.In()], lhs.comparators), lhs)
                positive.shared_member = getattr(lhs, "shared_member", False)
                lhs = positive
                rhs, op = ast.Constant(False), "falsy"
            else:
                form = "Compare:" + ",".join(type(o).__name__ for o in lhs.ops)
                if len(lhs.ops) > 1 and isinstance(lhs.left, ast.UnaryOp):
                    form = "computed-tolerance-bounds"
                return [ast.copy_location(ast.Expr(call_hook("omit", site, ast.Constant("unsupported-assertion"), ast.Constant(form))), node), node]
        if op in ("is", "is not") and all(
                isinstance(side, ast.Subscript) and isinstance(side.value, ast.Call) and not needs_caller_frame(side.value)
                and isinstance(side.slice, ast.Constant) and type(side.slice.value) is int for side in (lhs, rhs)):
            sides = [call_hook("identity_item", site, self.measured(side.value, site), side.slice) for side in (lhs, rhs)]
            node.test = call_hook("check_items", site, ast.Constant(op), *sides)
            return node
        if op in ("is", "is not") and isinstance(rhs, ast.Name):
            self.sites[site.value]["identity"] = True
        if (op in ("is", "is not") and isinstance(lhs, ast.Name) and isinstance(rhs, ast.Call)
                and any(isinstance(arg, ast.Name) and arg.id == lhs.id for arg in rhs.args)
                and (measured := self.measured(rhs, site)) is not None):
            self.sites[site.value]["identity"] = True
            node.test = call_hook("check_identity_reversed", site, ast.Constant(op), lhs, measured)
            return node
        # The prime tests compare exhaustive sweeps of native integers. Keep every
        # observed input while sharing the invariant operands and source metadata.
        if (op in ("truthy", "falsy") and isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name)
                and lhs.func.id in SWEPT_PREDICATES and not lhs.keywords
                and len(items := [i for i, a in enumerate(lhs.args) if isinstance(a, ast.Name) and a.id.startswith("@item")]) == 1
                and all(i in items or literal_operand(a) for i, a in enumerate(lhs.args))):
            # pseudoprime tests of each item of a comprehension over native integers: mr(n, [2]) for n in ...
            node.test = call_hook("swept_predicate", site, ast.Constant(op == "truthy"), lhs.func, ast.Constant(items[0]), *lhs.args)
            return node
        reversed_membership = (op == "==" and isinstance(lhs, ast.Compare)
                               and len(lhs.ops) == 1 and isinstance(lhs.ops[0], ast.In))
        predicate, expected = (rhs, lhs) if reversed_membership else (lhs, rhs)
        if (isinstance(predicate, ast.Call) and isinstance(predicate.func, ast.Name)
                and not predicate.keywords and all(isinstance(a, ast.Name) for a in predicate.args)
                and ((predicate is rhs and predicate.func.id == "isprime" and len(predicate.args) == 1)
                     or (op == "truthy" and predicate.func.id == "is_euler_pseudoprime" and len(predicate.args) == 2))):
            node.test = call_hook("prime_check", site, ast.Constant(op), expected, predicate.func, *predicate.args)
            return node
        if (op in ("==", "!=") and isinstance(lhs, ast.Name) and not isinstance(rhs, (ast.Call, ast.BinOp, ast.UnaryOp))
                and not any(isinstance(n, (ast.NamedExpr, ast.Await, ast.Yield, ast.YieldFrom, ast.Lambda)) for n in ast.walk(rhs))):
            # An inequality states the comparison of any two values. An equality states SymPy's == only of values
            # that literals and constructors build, not of a result computed by a call the case would not measure.
            comparable = op == "!=" or self.constructed(lhs) and self.constructed(rhs)
            other = ast.Constant(rhs.id if isinstance(rhs, ast.Name) else None)
            node.test = ast.copy_location(call_hook("check_names", site, ast.Constant(op), self.observed(lhs, site), other, rhs,
                                                    ast.Constant(comparable)), node.test)
            return node
        if (op in ("==", "!=") and isinstance(lhs, ast.Name) and isinstance(rhs, (ast.Call, ast.BinOp, ast.UnaryOp))
                and not (isinstance(rhs, ast.Call) and needs_caller_frame(rhs))
                and not any(isinstance(n, (ast.NamedExpr, ast.Await, ast.Yield, ast.YieldFrom)) for n in ast.walk(rhs))):
            plain = copy.deepcopy(rhs)
            collected = projection(rhs)
            if (collected and collected[0] in ("list", "tuple") and isinstance(collected[1], ast.Call)
                    and not needs_caller_frame(collected[1]) and (inner := self.measured(collected[1], site)) is not None):
                # lines == list(textplot_str(x, -1, 1)): the items of the measured call's result
                right = call_hook("project_result", site, ast.Constant(collected[0]), rhs.func, inner)
            elif pure_projection(rhs) and collected[1].id in self.asserted:
                # case == str(expr): the printed form of the call bound to the name
                right = call_hook("project_result", site, ast.Constant(collected[0]), rhs.func, self.observed(collected[1], site))
            else:
                right = self.measured(rhs, site)
            if right is not None:
                # A name that no measured call produced (a loop variable, a literal) is the expected
                # value of the call on the right: y == f(w) checks f(w) == y.
                node.test = ast.copy_location(call_hook(
                    "check_bound_or_reversed", site, ast.Constant(op), self.observed(lhs, site),
                    ast.Lambda(ast.arguments([], [], None, [], [], None, []), right),
                    ast.Lambda(ast.arguments([], [], None, [], [], None, []), plain)), node.test)
                return node
        if (op in ("==", "!=") and isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name) and lhs.func.id == "sum"
                and len(lhs.args) == 1 and not lhs.keywords and isinstance(lhs.args[0], (ast.GeneratorExp, ast.ListComp))
                and isinstance(rhs, ast.Call) and not needs_caller_frame(rhs)
                and (right := self.measured(rhs, site)) is not None):
            # sum(f(n) for n in ...) == summation(f(n), ...): the Python sum is the expected value of the public call
            node.test = ast.copy_location(call_hook("check_reversed", site, lhs, right, ast.Constant(op)), node.test)
            return node
        if (op in ("truthy", "falsy") and isinstance(lhs, ast.Compare) and len(lhs.ops) == 1 and isinstance(lhs.ops[0], ast.In)
                and isinstance(lhs.left, ast.Name) and isinstance(lhs.comparators[0], ast.Name)
                and lhs.left.id in self.asserted and lhs.comparators[0].id in self.asserted
                and lhs.left.id != lhs.comparators[0].id and not getattr(lhs, "shared_member", False)):
            # ans2 in ans: membership of one bound call's result in the list another bound call returned
            item, collection = lhs.left, lhs.comparators[0]
            node.test = ast.copy_location(call_hook(
                "member_of_call", site, ast.Constant(op), ast.Constant(item.id), item, ast.Constant(collection.id), collection), node.test)
            return node
        if (op == "truthy" and (bounded := max_abs_bound(lhs)) is not None and bounded[2].func.value.id in self.asserted):
            # max(abs(f) for f in Me.atoms(Float)) < 1e3: a bound on the absolute values of the atoms of a bound call
            relation, maximum, atoms, bound = bounded
            node.test = ast.copy_location(call_hook(
                "max_abs_check", site, ast.Constant(relation), maximum.func, maximum.args[0].elt.func,
                self.observed(atoms.func.value, site), ast.Tuple(atoms.args, ast.Load()), bound), node.test)
            return node
        if (isinstance(lhs, ast.Call) and isinstance(lhs.func, ast.Name) and lhs.func.id == "iterable"
                and len(lhs.args) == 1 and not lhs.keywords and isinstance(lhs.args[0], ast.Call)
                and not needs_caller_frame(lhs.args[0]) and (inner := self.measured(lhs.args[0], site)) is not None):
            # iterable(iproduct(S.Integers)): iterable() of the measured call's result
            tested = call_hook("iterable_result", site, lhs.func, inner)
            node.test = ast.copy_location(call_hook("check", site, ast.Constant(op), tested, rhs), node.test)
            return node
        derived = self.derived(lhs, site, op, rhs)
        if derived is not None:
            node.test = ast.copy_location(derived, node.test)
            return node
        projected = projection(lhs)
        measured = None if projected else self.measured(lhs, site)
        if measured is None:
            if (op in ("==", "!=") and isinstance(lhs, (ast.Tuple, ast.List, ast.Constant))
                    and isinstance(rhs, ast.Call)
                    and (right := self.measured(rhs, site)) is not None):
                node.test = ast.copy_location(call_hook("check_reversed", site, lhs, right, ast.Constant(op)), node.test)
                return node
            if (op in ("==", "!=") and isinstance(lhs, (ast.Tuple, ast.List, ast.Constant)) and isinstance(rhs, ast.Name)
                    and not any(isinstance(n, (ast.NamedExpr, ast.Await, ast.Yield, ast.YieldFrom)) for n in ast.walk(lhs))):
                # (H.generators, H.relators) == p1: the call that produced the name on the right
                node.test = ast.copy_location(call_hook("check_reversed_name", site, ast.Constant(op), lhs, ast.Constant(rhs.id), rhs,
                                                        ast.Constant(type(lhs).__name__)), node.test)
                return node
            form = type(lhs).__name__ if not projected else f"{projected[0]}:{type(projected[1]).__name__}"
            if isinstance(lhs, ast.Attribute) and lhs.attr.startswith("_"):
                form = "private-attribute:" + lhs.attr
            elif projected and isinstance(projected[1], ast.Attribute) and projected[1].attr.startswith("_"):
                # list(e._iterate_indices), len(sieve._list): a projection of a private attribute
                form = "private-attribute:" + projected[1].attr
            omitted = call_hook("omit", site, ast.Constant("non-call-expression"), ast.Constant(form))
            return [ast.copy_location(ast.Expr(omitted), node), node]
        node.test = ast.copy_location(call_hook("check", site, ast.Constant(op), measured, rhs), node.test)
        return node

    def ddm_indices(self, node):
        return (self.module == "sympy.polys.matrices.tests.test_ddm" and self.owner == "test_DDM_getsetitem"
                and isinstance(node, ast.Subscript) and isinstance(node.value, ast.Subscript)
                and isinstance(node.value.value, ast.Name) and node.value.value.id == "ddm")

    def raised_operand(self, node, site):
        """Observe eager operands that can raise before their enclosing call starts."""
        if self.ddm_indices(node):
            return self.measured(node, site)
        if isinstance(node, ast.Call):
            if needs_caller_frame(node):
                return node
            if isinstance(node.func, ast.Attribute):
                node.func.value = self.raised_operand(node.func.value, site)
            elif isinstance(node.func, ast.Call):
                node.func = self.raised_operand(node.func, site)
            if (len(node.args) == 1 and isinstance(node.args[0], ast.Starred) and not node.keywords
                    and isinstance(node.args[0].value, ast.Call)):
                starred = node.args[0]
                inner = self.raised_operand(starred.value, site)
                if inner is not starred.value:
                    starred.value = call_hook("starred_operand", site, inner)
            else:
                node.args = [self.raised_operand(arg, site) for arg in node.args]
            for keyword in node.keywords:
                keyword.value = self.raised_operand(keyword.value, site)
        elif isinstance(node, (ast.BinOp, ast.UnaryOp, ast.Subscript, ast.Attribute)):
            for key, value in ast.iter_fields(node):
                if isinstance(value, ast.expr):
                    setattr(node, key, self.raised_operand(value, site))
        elif isinstance(node, ast.Compare) and len(node.ops) == 1:
            node.left = self.raised_operand(node.left, site)
            node.comparators = [self.raised_operand(node.comparators[0], site)]
        else:
            return node
        return self.measured(node, site) or node

    def raised_expression(self, value, site):
        value = copy.deepcopy(value)
        projected = projection(value)
        if projected and projected[0] in ("list", "tuple", "set") and isinstance(projected[1], ast.Call):
            measured = self.raised_operand(projected[1], site)
            if measured is projected[1]:
                return None
            return call_hook("exhaust_for_raises", site, ast.Constant(projected[0]), value.func, measured)
        measured = self.raised_operand(value, site)
        return None if measured is value else measured

    def visit_Call(self, node):
        if not raises_call(node):
            return self.generic_visit(node)
        site = self.site(node)
        if len(node.args) == 2 and not node.keywords and isinstance(node.args[1], ast.Lambda):
            measured = self.raised_expression(node.args[1].body, site)
            if measured is not None:
                callback = ast.Lambda(node.args[1].args, measured)
                return ast.copy_location(call_hook("raises_lambda", site, node.func, node.args[0], callback), node)
        if len(node.args) >= 2 and isinstance(node.args[1], (ast.Name, ast.Attribute)):
            self.sites[site.value]["direct_raises"] = True
            fn = node.args[1]
            if isinstance(fn, ast.Attribute):
                wrapped = call_hook("method", site, fn.value, ast.Constant(fn.attr))
            else:
                wrapped = call_hook("function", site, fn)
            call = call_hook("raises_callable", site, node.func, node.args[0], wrapped, *node.args[2:])
            call.keywords = node.keywords
            return ast.copy_location(call, node)
        form = "arguments"
        if len(node.args) > 1 and isinstance(node.args[1], ast.Lambda):
            body = node.args[1].body
            form = type(body).__name__
            if isinstance(body, ast.UnaryOp):
                form += ":" + type(body.op).__name__
            elif isinstance(body, ast.Attribute):
                form += ":" + body.attr
        call = call_hook("unmeasured_raises", site, ast.Constant(form), node.func, *node.args)
        call.keywords = node.keywords
        return ast.copy_location(call, node)

    def visit_With(self, node):
        if len(node.items) == 1 and raises_call(node.items[0].context_expr):
            context = node.items[0].context_expr
            site = self.site(node)
            # A single expression/assignment is unambiguous; do not guess which
            # call in an arbitrary multi-statement suite is supposed to raise.
            statement = node.body[0] if len(node.body) == 1 else None
            value = statement.value if isinstance(statement, ast.Expr) else None
            if (isinstance(statement, ast.Assign) and all(isinstance(t, ast.Name) for t in statement.targets)
                    or isinstance(statement, ast.AnnAssign) and isinstance(statement.target, ast.Name)):
                value = statement.value
            measured = self.raised_expression(value, site) if value is not None else None
            if len(context.args) == 1 and not context.keywords and measured is not None:
                statement.value = measured
                node.items[0].context_expr = call_hook("raises_context", site, context.func, context.args[0])
                return node
            form = type(statement).__name__ if statement is not None else "multiple-statements"
            if isinstance(statement, ast.Assign):
                form = "assignment:" + type(statement.targets[0]).__name__
            form = RAISING_STATEMENTS.get(form, form)
            omitted = call_hook("omit", site, ast.Constant("unsupported-raises"), ast.Constant(form))
            return [ast.copy_location(ast.Expr(omitted), node), node]
        return self.generic_visit(node)


@functools.lru_cache(None)
def public_names(module):
    return extract.PUBLIC | extract.subpackage_public(module)


def fact_logic_name(function):
    """The corpus name of a constructor or the parser of the fact logic of sympy.core.logic.

    Its And, Or and Not are not boolalg's classes of the same names, so they are recorded as Logic.And,
    Logic.Or and Logic.Not (the symjs LogicAnd, LogicOr and LogicNot).
    """
    from sympy.core import logic
    if any(function is c for c in (logic.And, logic.Or, logic.Not)):
        return "Logic." + function.__name__
    if function is logic.Logic.fromstring:
        return "Logic.fromstring"
    return None


def public_alias(function, module, name):
    """The public name a SymPy module binds to the function when its __name__ was reassigned.

    Importing sympy.physics.quantum sets adjoint.__name__ to "Dagger"; the call is still the public adjoint.
    """
    if not module.startswith("sympy.") or ".tests." in module or name in public_names(module):
        return name
    owner = sys.modules.get(module)
    aliases = sorted(n for n in public_names(module) if getattr(owner, n, None) is function)
    return aliases[0] if len(aliases) == 1 else name


@contextlib.contextmanager
def observed_numeric_check(helper, origin, record):
    """Keep the random values and the points at which a hyperexpand test helper checks its expansion.

    can_do and can_do_meijer replace the free parameters by random complex values and compare both sides
    with verify_numerically at a random point; test_meijerg_confluence's t compares the branches of the
    expansion at a random point and its reciprocal. The case keeps those numbers, so the replay evaluates
    the port's own expansion at the same values. A can_do helper that returns before the check found the
    function unexpanded, which the replay tests without numbers.
    """
    from unittest.mock import patch
    from sympy.core import random as random_api
    module = helper.__globals__
    saved = {"tn": module["tn"], "randcplx": module["randcplx"]}
    observed, draws = [], []

    def check(*args, **kwargs):
        caller = sys._getframe(1)
        repl = dict(caller.f_locals.get("repl", {})) if caller.f_code is helper.__code__ else None
        points = []
        sample = random_api.random_complex_number

        def draw(*a, **kw):
            point = sample(*a, **kw)
            points.append(point)
            return point
        with patch.object(random_api, "random_complex_number", draw):
            success = saved["tn"](*args, **kwargs)
        bound = inspect.signature(saved["tn"]).bind(*args, **kwargs)
        bound.apply_defaults()
        observed.append((repl, points, bound.arguments["tol"]))
        return success

    def parameter(*args, **kwargs):
        value = saved["randcplx"](*args, **kwargs)
        if sys._getframe(1).f_code is helper.__code__:
            draws.append(value)
        return value
    module.update(tn=check, randcplx=parameter)
    try:
        yield
    finally:
        module.update(saved)
    if record["fn"] == "meijerg_confluence_branches":
        if observed or len(draws) != 1:
            record.clear()
            record.update(reason="not-exported-api", detail=origin + ": numerical check not observed")
        else:
            record["args"] += json_numbers([extract.ser(draws[0]/10)])
        return
    unexpanded = {"hyperexpand_numerically": "hyperexpanded_without_hyper",
                  "meijerg_expand_numerically": "meijerg_expanded_without_meijerg"}
    if not observed and record["fn"] in unexpanded:
        record["fn"] = unexpanded[record["fn"]]
        return
    if len(observed) != 1 or observed[0][0] is None or len(observed[0][1]) != 1:
        record.clear()
        record.update(reason="not-exported-api", detail=origin + ": numerical check not observed")
        return
    repl, (point,), tol = observed[0]
    pairs = sympy.Tuple(*[sympy.Tuple(k, v) for k, v in repl.items()])
    record["args"] += json_numbers([extract.ser(pairs), extract.ser(point), extract.ser(tol)])


@contextlib.contextmanager
def observed_randomness(helper):
    """Record the random values a test helper draws, in the order it draws them.

    Each event is a tuple: ("verify", reps, tol) for a verify_numerically call (its points paired with
    the symbols), ("derivative", z0, tol) for test_derivative_numerically, ("complex", value),
    ("uniform", value) and ("randint", value) for a draw outside those checks, and ("subs", pairs) for the
    helper's own substitution dictionary when it returns. The replay evaluates the port at these values.
    """
    import random as stdlib_random
    from sympy.core import random as random_api
    kinds = {random_api.verify_numerically.__code__: "verify",
             random_api.test_derivative_numerically.__code__: "derivative",
             random_api.random_complex_number.__code__: "complex",
             stdlib_random.Random.uniform.__code__: "uniform",
             stdlib_random.Random.randint.__code__: "randint"}
    events, active = [], []

    def profile(frame, event, arg):
        if event == "call" and frame.f_code in kinds:
            active.append(kinds[frame.f_code])
        elif event == "return" and frame.f_code in kinds:
            kind = active.pop()
            values = frame.f_locals
            if kind == "verify" and "reps" in values:
                events.append(("verify", tuple(tuple(pair) for pair in values["reps"]), values["tol"]))
            elif kind == "derivative" and "z0" in values:
                events.append(("derivative", values["z0"], values["tol"]))
            elif kind not in ("verify", "derivative") and arg is not None and not {"verify", "derivative", "complex"} & set(active):
                events.append((kind, arg))
        elif event == "return" and frame.f_code is helper.__code__ and isinstance(frame.f_locals.get("subs"), dict):
            events.append(("subs", tuple(frame.f_locals["subs"].items())))
    previous = sys.getprofile()
    sys.setprofile(profile)
    try:
        yield events
    finally:
        sys.setprofile(previous)


@contextlib.contextmanager
def observed_helper_draws(helper, origin, record):
    """Append the random values of a replayed helper call to its arguments (see observed_randomness)."""
    with observed_randomness(helper) as events:
        yield
    try:
        record["args"] += json_numbers([extract.ser(tuple(events))])
    except (extract.Unsupported, extract.PythonRuntime):
        record.clear()
        record.update(reason="not-exported-api", detail=origin + ": random values not serializable")


# Why an assertion whose call is not public SymPy API stays omitted, by the callable it observed.
NOT_EXPORTED_EXPLANATIONS = {
    "builtins.type": "Python type() of an object: CPython class identity, which the port's classes do not reproduce",
    "builtins.hash": "Python hash() of an object: CPython hashing, not part of the symjs API",
    "builtins.int": "Python int() of a SymPy number (Expr.__int__); symjs has no Python integer conversion of an expression",
    "builtins.float": "Python float() of a SymPy number (Expr.__float__); symjs has no Python float conversion",
    "math.trunc": "Python math.trunc() of a SymPy number (Expr.__trunc__); symjs has no Python integer conversion",
    "builtins.bool": "Python truth value (__bool__) of an object; the port has no Python truth protocol",
    "builtins.round": "Python round() of a SymPy number (Expr.__round__) with Python's result type",
    "builtins.pow": "three-argument Python pow(), modular exponentiation of Python and SymPy integers",
    "builtins.sorted": "Python sorted() of objects by Python ordering or a sort key callable",
    "builtins.dict": "Python dict() of an object that is not a mapping SymPy object (a generator or private helper result)",
    "builtins.str": "Python str() of a value computed outside the observed call",
    "builtins.len": "Python len() of a value computed outside the observed call",
    "builtins.hasattr": "Python attribute introspection (hasattr) of an object",
    "builtins.list": "Python list() of a value computed outside the observed call",
    "builtins.set": "Python set() of a value computed outside the observed call",
    "builtins.sum": "Python sum() over a Python iterable",
    "builtins.max": "Python max() over a Python iterable",
    "builtins.map": "Python map() with a Python callable",
    "builtins.id": "CPython object identity (id)",
    "builtins.callable": "Python callable() introspection",
    "builtins.issubclass": "Python class introspection (issubclass)",
    "builtins.iter": "Python iterator protocol (iter)",
    "builtins.frozenset": "Python frozenset() of a value computed outside the observed call",
    "builtins.tuple": "Python tuple() of a value computed outside the observed call",
    "math.gcd": "Python math.gcd of Python integers",
    "math.isclose": "Python math.isclose of Python floats",
    "random.Random.random": "a draw from Python's random generator",
    "random.Random.randint": "a draw from Python's random generator",
    "copy.copy": "Python copy protocol",
    "_pickle.loads": "Python pickle protocol",
    "inspect.getsource": "Python source introspection",
    "itertools.product": "Python itertools over a Python iterable",
    "mpmath.ctx_mp_python.PythonMPContext.convert": "mpmath conversion of SymPy numbers (the _mpmath_ protocol); mpmath is not part of the port",
    "sympy.multipledispatch.dispatcher.power": "the multipledispatch Dispatcher object behind Pow is SymPy-internal",
    "sympy.core.basic.Basic.is_same": ("structural identity (_aresame) of Python ints, lists, tuples, dict items or classes, of "
                                        "matrices, or of objects that contain a Tuple (the corpus serializes Tuple and Python tuple "
                                        "alike); the port's isSame compares symbolic objects"),
    "sympy.testing.matrices.allclose": "a numerical test utility of SymPy's test suite (sympy.testing.matrices.allclose)",
    "sympy.testing.pytest.raises": "a raises() call used as a value",
    "sympy.stats.rv.sample_stochastic_process": "random sampling of a stochastic process (stats sampling is not in the port)",
    "Python operator and construction dispatch": "Python operator dispatch to a test-defined class",
}


# Test-local helpers that the harness does not replay, with the reason. A key ending in "<lambda>@"
# names every lambda of that test.
HELPER_OMISSIONS = {
    "sympy.core.tests.test_facts.test_deduce_alpha_implications.<locals>.D":
        "deduce_alpha_implications and rules_2prereq, SymPy-internal steps that compile FactRules, are not in the port",
    "sympy.core.tests.test_function.test_sort_variable.<locals>.vsort0":
        "Derivative._sort_variable_count, the SymPy-internal canonical order of derivative variables, is not in the port",
    "sympy.solvers.diophantine.tests.test_diophantine.test_fail_holzer.<locals>.eq":
        "a test lambda of Python integer arithmetic (a*x**2 + b*y**2 - c*z**2 of Python ints), not a SymPy operation",
    "sympy.core.tests.test_cache.test_cacheit_unhashable.<locals>.testit":
        "a Python function of the test decorated with cacheit: the cache of Python callables",
    "sympy.core.tests.test_cache.test_cachit_exception.<locals>.testf":
        "a Python function of the test decorated with cacheit: the cache of Python callables",
    "sympy.core.tests.test_cache.test_cachit_exception.<locals>.testf2":
        "a Python function of the test decorated with cacheit: the cache of Python callables",
    "sympy.core.tests.test_sympify.test_sympifyit.<locals>.add":
        "a Python function of the test decorated with _sympifyit: Python operator-method decoration",
    "sympy.core.tests.test_sympify.test_sympifyit.<locals>.add_raises":
        "a Python function of the test decorated with _sympifyit: Python operator-method decoration",
    "sympy.utilities.tests.test_decorator.test_threaded.<locals>.function":
        "a Python function of the test decorated with threaded",
    "sympy.utilities.tests.test_decorator.test_xthreaded.<locals>.function":
        "a Python function of the test decorated with xthreaded",
    "sympy.utilities.tests.test_decorator.test_deprecated.<locals>.deprecated_function":
        "a Python function of the test decorated with deprecated: Python warning machinery",
    "sympy.core.tests.test_multidimensional.test_vectorize.<locals>.vsin":
        "a Python function of the test decorated with vectorize",
    "sympy.core.tests.test_multidimensional.test_vectorize.<locals>.vdiff":
        "a Python function of the test decorated with vectorize",
    "sympy.core.tests.test_expr.dotest":
        "a test driver that calls a Python callback of the test on every pair of objects",
    "sympy.core.tests.test_truediv.dotest":
        "a test driver that calls a Python callback of the test on every pair of objects",
    "sympy.core.tests.test_args._test_args_PIDController":
        "physics is outside the base package (sympy.physics.control.lti.PIDController)",
    "sympy.solvers.ode.tests.test_single.test_nth_order_reducible.<locals>.F":
        "NthOrderReducible(SingleODEProblem(...))._matches(), a SymPy-internal match of an ODE solver class, is not in the port",
    "sympy.logic.tests.test_inference.test_minisat22_satisfiable.<locals>.minisat22_satisfiable":
        "satisfiable(algorithm='minisat22') runs the python-sat backend, which is not part of the port",
    "sympy.logic.tests.test_inference.test_minisat22_minimal_satisfiable.<locals>.minisat22_satisfiable":
        "satisfiable(algorithm='minisat22') runs the python-sat backend, which is not part of the port",
    "sympy.series.tests.test_gruntz.mrewrite":
        "rewrite(e, Omega, x, w) of the Gruntz algorithm on an mrv result: the SubsSet of Omega is SymPy-internal and not serializable",
    "sympy.integrals.tests.test_meijerint.test_inflate.<locals>.t":
        "_inflate_g, a private helper of meijerint, is not in the port",
    "sympy.tensor.tests.test_tensor.test_valued_components_with_wrong_symmetry.<locals>.assign":
        "Python attribute assignment of the deprecated .data of a tensor head",
    "sympy.tensor.tests.test_tensor._get_valued_base_test_variables":
        "Python attribute assignment of the deprecated .data of tensor heads and index types",
    "sympy.utilities.tests.test_enumerative.compare_multiset_states":
        "the state of MultisetPartitionTraverser (SymPy-internal: f, lpart, pstack) is not in the port",
    "sympy.utilities.tests.test_enumerative.multiset_partitions_baseline":
        "a pure-Python baseline enumeration of the test compared with another Python enumeration",
    "sympy.utilities.tests.test_lambdify.<lambda>@":
        "Python eval() of the source text produced by lambdastr",
    "sympy.parsing.tests.test_mathematica.test_parser_mathematica_exp_alt.<locals>.convert_chain2":
        "private stages of MathematicaParser (SymPy-internal _from_fullform_to_fullformlist and _from_fullformlist_to_fullformsympy)",
    "sympy.parsing.tests.test_mathematica.test_parser_mathematica_exp_alt.<locals>.convert_chain3":
        "private stages of MathematicaParser (SymPy-internal _from_fullformsympy_to_sympy and the stages before it)",
    "sympy.polys.matrices.tests.test_domainmatrix.test_DomainMatrix_setitem.<locals>.setitem":
        "Python item assignment (dM[i, j] = val) on a DomainMatrix: the Python __setitem__ protocol",
    "sympy.polys.tests.test_rootoftools.test_pure_key_dict.<locals>.dont":
        "Python item assignment (p[k] = 2) on a PurePoly-keyed dict: the Python __setitem__ protocol",
    "sympy.tensor.array.tests.test_immutable_ndim_array.test_sparse.<locals>.sparse_assignment":
        "Python item assignment on an immutable array: the Python __setitem__ protocol",
    "sympy.tensor.array.tests.test_immutable_ndim_array.test_equality.<locals>.assignment_attempt":
        "Python item assignment on an immutable array: the Python __setitem__ protocol",
    "sympy.sets.tests.test_sets.test_set_operations_nonsets.<locals>.<lambda>@":
        "a Python binary operator (+, -, *, /, //, |, &, ^) between a Set and a non-set: Python operator dispatch",
    "sympy.printing.pretty.tests.test_pretty.pretty":
        "a Python TypeError for a keyword argument that the test's own helper does not accept",
    "sympy.unify.tests.test_unify.is_commutative":
        "a Python predicate defined by the test (isinstance of Compound and the op name in ('CAdd', 'CMul')), not a SymPy function; Python code of the test",
    "sympy.solvers.tests.test_solveset.dumeq":
        "dumeq(*eq) of operands unpacked from a Python list of the test, built by replace() with Python lambda callbacks (Floats rationalized by limit_denominator), not a measured call",
    "sympy.ntheory.tests.test_factor_.fac_multiplicity":
        "a pure-Python integer helper of the test that computes the expected value",
}


def not_exported_detail(detail):
    """The observed callable with the reason no public symjs call verifies the assertion."""
    if ": " in detail:
        return detail
    lambdas = detail.rsplit("<lambda>@", 1)[0] + "<lambda>@" if "<lambda>@" in detail else None
    if (reason := HELPER_OMISSIONS.get(detail) or HELPER_OMISSIONS.get(lambdas)) is not None:
        return detail + ": " + reason
    if detail in HELPER_CHECKS:
        return detail + (": the operand that the helper checks is a Python value of the test (a Python sum, an item of a"
                         " comprehension or a literal), not the result of a measured call")
    if detail in NOT_EXPORTED_EXPLANATIONS:
        return detail + ": " + NOT_EXPORTED_EXPLANATIONS[detail]
    if detail.startswith("numpy."):
        return detail + ": NumPy array computation on sampled plot data; the replay's sampling checks compare one series with literals"
    if detail.startswith(("_operator.", "builtins.", "math.")):
        return detail + ": a Python builtin applied to an object, a Python protocol with no symjs counterpart"
    if detail.startswith("sympy.strategies.") or detail.startswith("sympy.unify.rewrite."):
        return detail + ": a rule composed from Python callables of the test, called as a Python function"
    if ".tests." in detail:
        return detail + ": a test-local helper whose body is not one public call (several statements, random draws, Python callbacks or SymPy internals)"
    if detail.startswith("sympy."):
        return detail + ": a SymPy-internal callable with no public counterpart"
    return detail + ": a generated or Python callable"


def lambdified_operand(value):
    """The bound name, its value, the item index and the added constant of r, r[i], r + c or r[i] - c (or None)."""
    offset = ast.Constant(0)
    if (isinstance(value, ast.BinOp) and isinstance(value.op, (ast.Add, ast.Sub)) and isinstance(value.right, ast.Constant)
            and type(value.right.value) in (int, float)):
        offset = ast.Constant(value.right.value if isinstance(value.op, ast.Add) else -value.right.value)
        value = value.left
    index = ast.Constant(None)
    if isinstance(value, ast.Subscript) and isinstance(value.slice, ast.Constant) and type(value.slice.value) is int:
        index, value = value.slice, value.value
    if not isinstance(value, ast.Name):
        return None
    return ast.Constant(value.id), value, index, offset


def tolerance_check(source):
    """Whether an assertion bounds abs(...) by an order comparison (abs(a - b) < 1e-10)."""
    try:
        test = ast.parse(textwrap.dedent(source)).body[0].test
    except (SyntaxError, IndexError, AttributeError):
        return False
    return (isinstance(test, ast.Compare) and isinstance(test.ops[0], (ast.Lt, ast.LtE, ast.Gt, ast.GtE))
            and isinstance(test.left, ast.Call) and isinstance(test.left.func, ast.Name) and test.left.func.id == "abs")


def same_absolute_value(value):
    """Whether abs(value) is Abs(value), or both raise the same error."""
    def attempt(operation):
        try:
            return operation(), None
        except Exception as error:
            return None, type(error)
    native, error = attempt(lambda: abs(value))
    public, public_error = attempt(lambda: sympy.Abs(value))
    if error is not None or public_error is not None:
        return error is public_error
    return type(native) is type(public) and bool(native == public)


def same_quotient_pair(a, b):
    """Whether SymPy's divmod(a, b) is (a // b, a % b), or raises the error one of the two raises."""
    def attempt(operation):
        try:
            return operation(), None
        except Exception as error:
            return None, type(error)
    pair, error = attempt(lambda: divmod(a, b))
    quotient, quotient_error = attempt(lambda: a // b)
    remainder, remainder_error = attempt(lambda: a % b)
    if error is not None:
        return error in (quotient_error, remainder_error)
    return (quotient_error is None and remainder_error is None and len(pair) == 2
            and bool(pair[0] == quotient) and bool(pair[1] == remainder))


def sympy_object(value):
    """A SymPy object, including one that subclasses a Python container (Cycle is a dict)."""
    return isinstance(value, sympy.Basic) or extract.is_sympy_operand(value, []) or (
        not isinstance(value, type) and (type(value).__module__ or "").startswith("sympy."))


# Numerical test helpers of SymPy's own test suite, not mathematical API: they are not ported and
# their assertions are omitted with the reason "test-utility".
# Helpers of SymPy's test modules that state a property of the public API: the harness implements each one
# with public calls (_test_args: an expression is rebuilt from its head and arguments).
TEST_PROPERTIES = {"_test_args"}

TEST_UTILITIES = {
    "all_close": "approximate structural comparison used by SymPy's tests (sympy.core.numbers.all_close)",
    "verify_numerically": "random numerical spot check used by SymPy's tests (sympy.core.random.verify_numerically)",
}


# Symbolic type queries implemented by the public isInstance matcher.
ARRAY_TYPES = (sympy.ImmutableSparseNDimArray, sympy.MutableSparseNDimArray,
               sympy.ImmutableDenseNDimArray, sympy.MutableDenseNDimArray)
INSTANCE_CLASSES = frozenset(getattr(sympy, n) for n in (
    "Add", "Mul", "Pow", "Symbol", "Wild", "Dummy", "Number", "Integer", "Rational", "Float",
    "NumberSymbol", "Function", "Derivative", "Atom", "Expr", "Basic", "Equality", "Unequality",
    "LessThan", "GreaterThan", "StrictLessThan", "StrictGreaterThan"))


# These names refer to exported classes (including callableClass proxies).
# Heads implemented as evaluation factories have a separate expression-head query.
RESULT_CLASSES = set("""
    Adjoint ArrayAdd ArrayComprehension ArrayContraction ArrayDerivative ArrayDiagonal ArrayTensorProduct BaseDyadic
    BaseScalar BaseVector BooleanAtom ComplexField CompoundDistribution CompoundPSpace CrossCovarianceMatrix
    Determinant DiagMatrix DyadicAdd DyadicMul DyadicZero EPath ElementwiseApplyFunction Expectation ExpectationMatrix
    FiniteSet FormalPowerSeries FourierSeries FracElement GroebnerBasis HadamardPower HadamardProduct Identity ImageSet
    ImmutableDenseMatrix ImmutableDenseNDimArray ImmutableSparseMatrix ImmutableSparseNDimArray Indexed Integral Interval Inverse
    JointDistributionHandmade KroneckerProduct Limit MatAdd MatMul MatPow MatrixBase MatrixElement MatrixExpr
    MatrixGammaDistribution MatrixSymbol MultivariateLaplaceDistribution MultivariateNormalDistribution
    MutableDenseMatrix MutableDenseNDimArray MutableSparseMatrix MutableSparseNDimArray NDimArray NamedMorphism
    NonElementaryIntegral Permanent PermuteDims Piecewise Poly PolyMatrix PowerBasisElement
    PuiseuxPoly PuiseuxRing RandomIndexedSymbol Range RealField Reshape RootOf RootSum SeqAdd SeqExpr SeqFormula
    SeqMul SeqPer Subs TensAdd TensMul Tensor TensorHead TensorIndex TensorProduct Trace Transpose Tuple UnevaluatedExpr
    VarianceMatrix Vector VectorAdd VectorMul VectorZero ZeroMatrix
""".split())
RESULT_HEADS = set("""
    Abs And DiracDelta FallingFactorial ITE Implies Intersection Li Or Product Sum Xor airyai airyaiprime
    airybi airybiprime assoc_laguerre assoc_legendre bernoulli binomial catalan chebyshevt chebyshevu
    euler floor frac gamma gegenbauer jacobi laguerre legendre li mathieuc mathieucprime mathieus
    mathieusprime meijerg mobius primepi sin sinc stieltjes
""".split())


def iterator_slot(function, args, kwargs):
    """The iterable parameter of public functions that consume it as a sequence."""
    if not (any(isinstance(v, Iterator) for v in args) or any(isinstance(v, Iterator) for v in kwargs.values())):
        return None
    from sympy.crypto.crypto import check_and_join
    from sympy.functions.combinatorial.numbers import nC, nD
    from sympy.logic.algorithms.dpll import find_unit_clause_int_repr, unit_propagate_int_repr
    from sympy.matrices.common import MatrixOperations
    method = getattr(function, "__func__", None)
    if len(args) == 1 and method in (sympy.Basic.subs, sympy.MatrixBase.subs, MatrixOperations.subs):
        keys = ()
    elif method is sympy.Basic.fromiter.__func__ and function.__self__ is sympy.Tuple:
        keys = ("args",)
    elif function is nD:
        keys = ("i", "m")
    elif function is nC:
        keys = ("n",)
    elif function is sympy.Poly:
        keys = ("rep",)
    elif function is sympy.utilities.iterables.take:
        keys = ("iter",)
    elif function is sympy.utilities.iterables.uniq:
        keys = ("seq",)
    elif function is sympy.permutedims and len(args) > 1 and isinstance(args[1], Iterator):
        return 1
    elif function is sympy.linsolve and len(args) == 2 and isinstance(args[1], Iterator) and not kwargs:
        # linsolve(M, numbered_symbols('x')) draws one symbol per column of the coefficients
        return 1
    elif function is sympy.apart_list:
        keys = ("dummies",)
    elif function is sympy.prod:
        keys = ("a",)
    elif function is check_and_join:
        keys = ("phrase",)
    elif function is unit_propagate_int_repr or function is find_unit_clause_int_repr:
        keys = ("clauses",)
    else:
        return None
    if args and isinstance(args[0], Iterator):
        return 0
    return next((key for key in keys if isinstance(kwargs.get(key), Iterator)), None)


def append_iterator_item(record, items, value):
    """Serialize each yielded item before the producer can mutate it, sharing operand Dummy IDs."""
    if len(items) >= extract.MAX_RANGE_ITEMS or contains_iterator(value):
        return False
    previous = extract.DUMMY_IDS
    try:
        extract.DUMMY_IDS = record["_dummyIds"]
        if extract.tensor_state(value) or deprecated_matrix_input(value):
            return False
        tree = json_numbers(extract.ser(value))
        items.append(tree)
        if reason := custom_reason(tree):
            record["exclusion"] = reason
        return True
    except (extract.Timeout, TestDeadline):
        raise
    except Exception:
        return False
    finally:
        extract.DUMMY_IDS = previous


def custom_reason(value):
    if isinstance(value, dict):
        if "unsupportedClass" in value:
            return value["unsupportedClass"]
        return next((reason for item in value.values() if (reason := custom_reason(item))), None)
    if isinstance(value, list):
        return next((reason for item in value if (reason := custom_reason(item))), None)
    return None


def marked_callback_issue(value):
    if isinstance(value, (tuple, list, set, frozenset)):
        return next((issue for item in value if (issue := marked_callback_issue(item))), None)
    if isinstance(value, dict):
        return marked_callback_issue(tuple(value.items()))
    if not isinstance(value, types.FunctionType) or ".tests." not in (value.__module__ or ""):
        return None
    # Arithmetic on the formal parameters has a symbolic Lambda representation.
    # Branches, loads from closures and mutations need the actual Python body.
    pure = {"LOAD_FAST", "LOAD_CONST", "BINARY_OP", "UNARY_NEGATIVE", "RETURN_VALUE", "RETURN_CONST"}
    if value.__name__ == "<lambda>" and all(i.opname in pure for i in extract.callback_instructions(value)):
        return None
    try:
        extract.forwarded_callback(value)
    except extract.Unsupported:
        return "Python callback " + value.__qualname__
    return None


def contains_iterator(value):
    if isinstance(value, Iterator):
        return True
    if isinstance(value, (list, tuple, set, frozenset)):
        return any(contains_iterator(v) for v in value)
    if isinstance(value, dict):
        return any(contains_iterator(k) or contains_iterator(v) for k, v in value.items())
    return False


def deprecated_matrix_input(value):
    """A Matrix built with SymPy's deprecated forms: non-Expr entries (Poly) or a RawMatrix ``ring`` attribute."""
    from sympy.matrices import MatrixBase
    from sympy.polys.polytools import Poly
    if isinstance(value, MatrixBase):
        return getattr(value, "ring", None) is not None or any(isinstance(e, Poly) for e in value)
    if isinstance(value, (list, tuple)):
        return any(deprecated_matrix_input(v) for v in value)
    if isinstance(value, dict):
        return any(deprecated_matrix_input(v) for v in value.values())
    return False


def polynomial_domain_matrix(function, args, kwargs):
    """The arguments of a normal form over K[x] of a Matrix of Poly entries, with each entry as its expression.

    invariant_factors(Matrix([[Poly(x - 1), ...]]), domain=QQ[x]) converts every entry into the polynomial ring
    QQ[x]: a Matrix of the entries' expressions over the same domain poses the same question. Poly entries in a
    Matrix are deprecated since SymPy 1.9, and the port's Matrix holds expressions.
    """
    from sympy.matrices import MatrixBase
    from sympy.matrices.normalforms import invariant_factors, smith_normal_form
    from sympy.polys.domains.polynomialring import PolynomialRing
    from sympy.polys.polytools import Poly
    if not (any(function is f for f in (invariant_factors, smith_normal_form)) and len(args) == 1
            and isinstance(matrix := args[0], MatrixBase) and set(kwargs) == {"domain"}
            and isinstance(domain := kwargs["domain"], PolynomialRing) and getattr(matrix, "ring", None) is None):
        return None
    entries = list(matrix)
    if not any(isinstance(e, Poly) for e in entries) or not all(
            set(e.gens) <= set(domain.symbols) and domain.of_type(domain.convert(e.as_expr())) if isinstance(e, Poly)
            else isinstance(e, sympy.Expr) for e in entries):
        return None
    return (sympy.Matrix(matrix.rows, matrix.cols, [e.as_expr() if isinstance(e, Poly) else e for e in entries]),)


def json_numbers(value):
    """Keep IEEE values JSON-safe and retain the captured arithmetic structure."""
    if isinstance(value, float) and not math.isfinite(value):
        return "NaN" if math.isnan(value) else "Infinity" if value > 0 else "-Infinity"
    if isinstance(value, list):
        return [json_numbers(v) for v in value]
    if isinstance(value, dict):
        result = {k: json_numbers(v) for k, v in value.items()}
        # Re-evaluating a serialized tree loses evaluate=False constructors,
        # duplicate arguments and power towers before the measured call runs.
        if result.get("t") in ("Add", "Mul", "Pow"):
            result["evaluate"] = False
        return result
    return value


# str(x) and repr(x) are replayed by printing the result (str of a SymPy object is sstr, and so is
# its repr, except for classes such as Permutation whose repr is their constructor call).
# Builtin values whose str()/repr() the replay reproduces: containers print their items by repr.
PRINTABLE_BUILTINS = (type(None), bool, int, float, str, list, tuple, dict, set, frozenset)


def python_representation(value):
    """Whether str()/repr() of the value contains Python's own representation of an object that is
    neither a SymPy (or mpmath) value nor a builtin number, string or container."""
    if isinstance(value, (list, tuple, set, frozenset)):
        return any(python_representation(v) for v in value)
    if isinstance(value, dict):
        return any(python_representation(k) or python_representation(v) for k, v in value.items())
    if isinstance(value, PRINTABLE_BUILTINS + (sympy.Basic,)):
        # applied undefined functions are Basic instances of classes created at run time
        return False
    return not (type(value).__module__ or "").startswith(("sympy.", "mpmath."))


def bracket_kinds(value):
    """The kinds of the Python lists ("l") and tuples ("t") in the value, in preorder.

    JavaScript has one array type for both; the replay prints its arrays in this order with the
    brackets Python's str() uses for them.
    """
    kinds = []

    def walk(v):
        if isinstance(v, (list, tuple)):
            kinds.append("l" if isinstance(v, list) else "t")
            for item in v:
                walk(item)
        elif isinstance(v, dict):
            for key, item in v.items():
                walk(key)
                walk(item)
        elif isinstance(v, (set, frozenset)):
            for item in v:
                walk(item)
    walk(value)
    return "".join(kinds)


def tabulated(args):
    """Wrap each lambda argument that is not an expression of its parameters so that its calls are recorded.

    The wrapper is a plain function, like the lambda, and returns the lambda's values unchanged.
    """
    tables, wrapped = {}, list(args)
    for index, value in enumerate(args):
        if not (isinstance(value, types.FunctionType) and value.__name__ == "<lambda>"):
            continue
        try:
            extract.ser_lambda(value)
            continue
        except extract.Unsupported:
            pass
        calls = tables[index] = []

        def recorded(*xs, _f=value, _calls=calls):
            result = _f(*xs)
            _calls.append((xs, result))
            return result
        wrapped[index] = recorded
    return tuple(wrapped), tables


def fill_tables(record, tables):
    """The record with each tabulated lambda as the table of its recorded calls {"t": "JsTable", "entries": [[args, value], ...]}."""
    try:
        extract.DUMMY_IDS.clear()
        entries = {i: [[[extract.ser(x) for x in xs], extract.ser(v)] for xs, v in calls] for i, calls in tables.items()}
    except extract.Unsupported as error:
        return {"reason": "unserializable-input", "detail": str(error)[:120]}
    args = list(record["args"])
    for i, rows in entries.items():
        args[i] = {"t": "JsTable", "entries": json_numbers(rows)}
    return {**record, "args": args}


def held(value):
    """A callable returning the value: a weak reference when the value supports one."""
    try:
        return weakref.ref(value)
    except TypeError:
        return lambda: value


def fingerprint(value):
    """A fingerprint that detects in-place changes of a bound value.

    SymPy Basic objects are immutable; printing one can fill private caches that a test
    then asserts on (Permutation._cyclic_form), so they are identified by identity alone.
    """
    if isinstance(value, sympy.Basic):
        return "<immutable>"
    if extract.large_sparse_array(value):
        return (tuple(value.shape), dict(value._sparse_array))
    try:
        return str(value)
    except Exception:
        return None


def default_truth(value):
    """Python truthiness of an object without __bool__/__len__: always true, not a mathematical result."""
    return not hasattr(type(value), "__bool__") and not hasattr(type(value), "__len__")



def closure_vector(function):
    """The vector of the closure returned by Vector.dot(Del), with the call taking it as its last argument."""
    if getattr(function, "__qualname__", "") != "Vector.dot.<locals>.directional_derivative":
        return None, function
    vector = function.__closure__[function.__code__.co_freevars.index("self")].cell_contents
    return vector, functools.wraps(function)(lambda *args, **kwargs: function(*args[:-1], **kwargs))


@functools.lru_cache(maxsize=1024)
def lambda_label(code):
    """The local binding of a test lambda, or its definition line for anonymous callbacks."""
    try:
        source = linecache.getline(code.co_filename, code.co_firstlineno) or inspect.getsource(code)
        definition, = ast.parse(textwrap.dedent(source)).body
    except (OSError, TypeError, SyntaxError, ValueError, IndexError):
        definition = None
    if (isinstance(definition, ast.Assign) and len(definition.targets) == 1
            and isinstance(definition.targets[0], ast.Name) and isinstance(definition.value, ast.Lambda)):
        return definition.targets[0].id
    return f"<lambda>@{code.co_firstlineno}"


def lambdify_backend(modules):
    """Name a lambdify module argument."""
    if modules.get("t") == "Dict":
        return "namespace of Python callables"
    if modules.get("t") == "Str":
        return repr(modules["v"])
    if modules.get("t") == "Tuple":
        return "list " + ", ".join(lambdify_backend(item) for item in modules["items"])
    return "of Python type " + str(modules.get("t"))


LAMBDIFY_MODULES = ("math", "cmath", "mpmath", "sympy")
LAMBDIFY_TEST_MODULE = "sympy.utilities.tests.test_lambdify"
# numerical array libraries, which are optional dependencies of SymPy and not part of the port
OPTIONAL_LAMBDIFY_MODULES = ("numpy", "scipy", "numexpr", "tensorflow", "cupy", "jax", "numba")


def lambdify_fixture(value, serialize):
    """Encode a namespace lambda that returns a literal string without calling it."""
    if not isinstance(value, types.FunctionType) or value.__name__ != "<lambda>":
        return None
    code = value.__code__
    if code.co_argcount == 0 or code.co_kwonlyargcount or code.co_flags & (inspect.CO_VARARGS | inspect.CO_VARKEYWORDS):
        return None
    ops = extract.callback_instructions(value)
    if len(ops) == 1 and ops[0].opname == "RETURN_CONST":
        body = ops[0].argval
    elif len(ops) == 2 and ops[0].opname == "LOAD_CONST" and ops[1].opname == "RETURN_VALUE":
        body = ops[0].argval
    else:
        return None
    if isinstance(body, str):
        return {"t": "JsLambda", "params": [serialize(sympy.Symbol(n)) for n in code.co_varnames[:code.co_argcount]],
                "body": serialize(body)}


def named_lambdify_modules(args, kwargs):
    """The arguments of a lambdify call with the modules math, cmath and mpmath given by name, as lambdify takes them."""
    def name(module):
        if isinstance(module, types.ModuleType) and module.__name__ in LAMBDIFY_MODULES:
            return module.__name__
        if type(module) in (list, tuple):
            return type(module)(name(m) for m in module)
        return module
    if len(args) > 2:
        args = (*args[:2], name(args[2]), *args[3:])
    if "modules" in kwargs:
        kwargs = {**kwargs, "modules": name(kwargs["modules"])}
    return args, kwargs


def lambdify_module_names(modules):
    """The names of the modules of a serialized lambdify module argument."""
    items = modules["items"] if modules.get("t") == "Tuple" else [modules]
    return {item["v"] for item in items if item.get("t") == "Str"}


def lambdify_missing_module(modules):
    """The module of a serialized lambdify module argument that the port does not have, or None.

    A namespace is a dict of names to numbers or to lambdas whose bodies are expressions.
    """
    items = modules["items"] if modules.get("t") == "Tuple" else [modules]
    for item in items:
        if item.get("t") == "Str" and item["v"] in LAMBDIFY_MODULES:
            continue
        if item.get("t") == "Dict" and all(key.get("t") == "Str" and value.get("t") in ("Rational", "Float", "NativeComplex", "JsLambda")
                                           for key, value in item["items"]):
            continue
        return lambdify_backend(item)
    return None


def implemented_function_call(value):
    """Whether an expression, or a list, tuple or dict of them, applies a function of implemented_function."""
    if isinstance(value, (list, tuple)):
        return any(implemented_function_call(v) for v in value)
    if isinstance(value, dict):
        return any(implemented_function_call(v) for v in (*value.keys(), *value.values()))
    return isinstance(value, sympy.Basic) and any(getattr(type(f), "_imp_", None) for f in value.atoms(sympy.core.function.AppliedUndef))


def lambdify_input_issue(values, *, precise=False):
    """What the port's lambdified functions cannot take among the values of a call, or None.

    They take numbers, truth values, expressions, and lists and tuples of them.
    """
    for value in values:
        if isinstance(value, (list, tuple)):
            if (issue := lambdify_input_issue(value, precise=precise)) is not None:
                return issue
        elif precise and isinstance(value, mpmath.mpf):
            continue
        elif not isinstance(value, (bool, int, float, complex, sympy.Basic, sympy.MatrixBase)):
            return "a " + type(value).__module__ + "." + type(value).__qualname__ + " argument"
    return None


def precise_lambdify_operand(value):
    """Carry the binary value of a real mpmath operand into the symbolic numeric backend."""
    if isinstance(value, mpmath.mpf):
        return sympy.Float(value, precision=mpmath.mp.prec)
    if isinstance(value, (tuple, list)):
        return type(value)(precise_lambdify_operand(item) for item in value)
    return value


def lambdify_result_issue(value):
    """What the port's lambdified functions cannot return of a result, or None."""
    if isinstance(value, (list, tuple)):
        return next((issue for item in value if (issue := lambdify_result_issue(item)) is not None), None)
    if isinstance(value, dict):
        return next((issue for item in (*value.keys(), *value.values()) if (issue := lambdify_result_issue(item)) is not None), None)
    if isinstance(value, (bool, int, float, complex, str, sympy.Basic, sympy.MatrixBase, mpmath.mpf, mpmath.mpc)) or value is None:
        return None
    return "of Python type " + type(value).__module__ + "." + type(value).__qualname__


def callable_detail(function):
    """A stable origin for aliases, nested helpers, callable instances and generated functions."""
    owner = getattr(function, "__self__", None)
    module = getattr(function, "__module__", None)
    if not module and owner is not None:
        module = type(owner).__module__
    if not module and not inspect.isfunction(function):
        module = type(function).__module__
    name = getattr(function, "__qualname__", None) or getattr(function, "__name__", None) or type(function).__qualname__
    if name.endswith("<lambda>") and module and ".tests." in module:
        name = name.removesuffix("<lambda>") + lambda_label(function.__code__)
    return f"{module or '<dynamic>'}.{name}"


# Module-qualified because these aliases (notably F, NS and unify) have unrelated
# meanings in other tests. Each helper is replayed with its original arguments.
REPLAY_CALLS = {
    "sympy.functions.elementary.tests.test_piecewise.test_piecewise_collapse.<locals>.canonical": "canonical_piecewise",
    "sympy.functions.elementary.tests.test_piecewise.test_Piecewise_rewrite_as_ITE.<locals>._ITE": "piecewise_ite",
    "sympy.functions.elementary.tests.test_piecewise.test_piecewise_solve.<locals>.nona": "without_nan",
    "sympy.functions.elementary.tests.test_piecewise.test_piecewise_eval.<locals>.f": "first_piecewise_condition",
    "sympy.functions.elementary.tests.test_piecewise.test_eval_rewrite_as_KroneckerDelta.<locals>.f": "expand_kronecker_piecewise",
    "sympy.functions.special.tests.test_hyper.replace_dummy": "replace_single_dummy",
    "sympy.functions.special.tests.test_zeta_functions.myexpand": "expanded_equals",
    "sympy.integrals.tests.test_integrals.diff_test": "check_integral_derivatives",
    "sympy.printing.tests.test_str.test_issue_21119_21460.<locals>.ss": "printed_unevaluated",
    "sympy.utilities.tests.test_wester.test_P43.<locals>.__my_jacobian": "column_jacobian",
    "sympy.utilities.tests.test_wester.test_P44.<locals>.__my_hessian": "scalar_hessian",
    "sympy.polys.matrices.tests.test_rref._pivots": "rref_pivots",
    "sympy.polys.matrices.tests.test_rref._to_DM": "dense_domain_matrix",
    "sympy.polys.matrices.tests.test_nullspace._to_DM": "dense_domain_matrix",
    "sympy.polys.matrices.tests.test_xxm._DMZ": "integer_domain_matrix_rep",
    "sympy.integrals.tests.test_heurisch.test_pmint_rat.<locals>.drop_const": "drop_const",
    "sympy.integrals.tests.test_transforms.test_fourier_transform.<locals>.simp": "simplify_fourier_transform",
    "sympy.matrices.expressions.tests.test_indexing.test_matrix_expression_to_indices.<locals>.replace_dummies": "replace_named_dummies",
    "sympy.solvers.tests.test_solvers.test_float_handling.<locals>.test": "same_float_count",
    "sympy.solvers.tests.test_solvers.test_minsolve_linear_system.<locals>.count": "count_zero_values",
    "sympy.tensor.tests.test_tensor._is_equal": "tensor_is_equal",
    "sympy.tensor.tests.test_tensor.test_hash.<locals>.check_all": "tensor_args_are_basic",
    "sympy.core.tests.test_symbol.test_symbols.<locals>.sym": "printed_symbols",
    "sympy.polys.matrices.domainmatrix.DomainMatrix.from_dict_sympy": ".from_dict_sympy",
    "sympy.polys.dispersion.dispersionset": "dispersionset",
    "sympy.combinatorics.permutations.Permutation.rmul": "Permutation.rmul",
    "sympy.core.basic.Basic.is_same": "Basic.is_same",
    "sympy.series.tests.test_gruntz.mmrv": "mmrv",
    "sympy.solvers.tests.test_solvers.guess_solve_strategy": "guess_solve_strategy",
    "sympy.solvers.diophantine.tests.test_diophantine.check_solutions": "check_solutions",
    "sympy.solvers.diophantine.tests.test_diophantine.diop_simplify": "diop_simplify",
    "sympy.core.tests.test_evalf.NS": "NS",
    "sympy.integrals.tests.test_integrals.NS": "NS",
    "sympy.core.tests.test_function.test_issue_17382.<locals>.NS": "NS",
    "sympy.concrete.tests.test_sums_products.NS": "NS_str",
    "sympy.core.tests.test_numbers.test_Integer_factors.<locals>.F": "integer_factors",
    "sympy.core.tests.test_numbers.test_Rational_factors.<locals>.F": "rational_factors",
    "sympy.core.tests.test_arit.same_and_same_prec": "same_and_same_prec",
    "sympy.core.tests.test_numbers.same_and_same_prec": "same_and_same_prec",
    "sympy.functions.special.tests.test_gamma_functions.test_polygamma.<locals>.t": "polygamma_closed_form",
    "sympy.functions.special.tests.test_gamma_functions.test_digamma.<locals>.t": "digamma_closed_form",
    "sympy.functions.special.tests.test_bessel.mjn": "expand_jn",
    "sympy.functions.special.tests.test_bessel.myn": "expand_yn",
    "sympy.polys.tests.test_rootoftools.test__imag_count.<locals>.imag_count": "imaginary_root_count",
    "sympy.functions.special.tests.test_error_functions.mytd": "derivative_agrees_numerically",
    "sympy.functions.special.tests.test_error_functions.tn_branch": "branch_jump",
    "sympy.functions.special.tests.test_error_functions.tn_arg": "polar_argument_agrees",
    "sympy.functions.special.tests.test_gamma_functions.tn_branch": "parameter_branch_jump",
    "sympy.functions.special.tests.test_bessel.test_branching.<locals>.tn": "parameter_branch_jump",
    "sympy.core.tests.test_expand.test_issues_5919_6830.<locals>.ok": "multinomial_expansion_agrees",
    "sympy.core.tests.test_relational.rel_check": "relational_consistency",
    "sympy.combinatorics.tests.test_perm_groups.test_presentation.<locals>._test": "presentation_order",
    "sympy.combinatorics.tests.test_perm_groups.test_presentation.<locals>._strong_test": "strong_presentation_order",
    "sympy.ntheory.tests.test_egyptian_fraction.test_egyptian_fraction.<locals>.test_equality": "egyptian_fraction_sum",
    "sympy.functions.elementary.tests.test_trigonometric._check_no_rewrite": "argument_unchanged",
    "sympy.functions.elementary.tests.test_trigonometric._check_even_rewrite": "argument_negated",
    "sympy.functions.elementary.tests.test_trigonometric._check_odd_rewrite": "odd_rewrite_is_mul",
    "sympy.solvers.diophantine.tests.test_diophantine.is_pell_transformation_ok": "pell_transformation_ok",
    "sympy.solvers.diophantine.tests.test_diophantine.is_normal_transformation_ok": "normal_transformation_ok",
    # unify(a, b, s={}) is core.unify with the test's operator predicates (sympy-checks testUnify)
    "sympy.unify.tests.test_unify.unify": "test_unify",
    "sympy.integrals.tests.test_laplace.test_inverse_laplace_transform.<locals>.ILTF": "inverse_laplace_correspondence",
    "sympy.functions.special.tests.test_hyper.test_hyperrep.<locals>.t": "hyperrep_valid",
    "sympy.matrices.tests.test_sparse.test_sparse_matrix.<locals>.sparse_zeros": "sparse_zeros",
    "sympy.matrices.tests.test_sparse.test_sparse_matrix.<locals>.sparse_eye": "sparse_eye",
    "sympy.integrals.tests.test_meijerint.test_probability.<locals>.E": "probability_expectation",
}

# Names of the test that a replayed helper reads (its closure or module globals): their values follow its arguments.
REPLAY_CONTEXT = {
    "sympy.solvers.diophantine.tests.test_diophantine.is_pell_transformation_ok": ("x", "y", "X", "Y"),
    "sympy.solvers.diophantine.tests.test_diophantine.is_normal_transformation_ok": ("x", "y", "z"),
    "sympy.integrals.tests.test_laplace.test_inverse_laplace_transform.<locals>.ILTF": ("s", "t", "f", "F"),
    "sympy.integrals.tests.test_meijerint.test_probability.<locals>.E": ("x", "y", "rate", "mu1", "sigma1"),
}

# Replayed helpers that draw random values: the values are recorded with the call (observed_randomness).
RANDOM_REPLAY_NAMES = {"derivative_agrees_numerically", "branch_jump", "polar_argument_agrees", "parameter_branch_jump",
                       "multinomial_expansion_agrees", "expansion_agrees_numerically", "hyperrep_valid"}

# Test-local helpers applied to the result of a measured call: origin -> (adapter, positions of that
# operand[, constants of the helper's body]). The case is the measured call; the harness applies the
# helper's own check to its result with the helper's other arguments (defaults included), the constants
# and the random values it drew when it draws any. A helper with two positions is symmetric: the
# measured operand is the first one that is a call.
MATRIX_NFLOAT_SITES = {("sympy.core.tests.test_function", line) for line in (973, 978)}

HELPER_CHECKS = {
    "sympy.functions.special.tests.test_error_functions.mytn": ("rewrite_agrees_numerically", (1,)),
    "sympy.functions.elementary.tests.test_complexes.N_equals": ("numerically_close", (0,)),
    "sympy.core.tests.test_function.test_function_evalf.<locals>.eq": ("abs_difference_below", (0,)),
    "sympy.core.tests.test_power.test_negative_real.<locals>.feq": ("abs_difference_below", (0,), (1e-10,)),
    "sympy.geometry.tests.test_polygon.feq": ("strictly_within", (0,), (sympy.Float("1.0E-10"),)),
    "sympy.geometry.tests.test_line.feq": ("strictly_within", (0,), (sympy.Float("1.0E-10"),)),
    "sympy.core.tests.test_numbers.test_Float.<locals>.eq": ("strictly_within", (0,), (sympy.Float("1.0E-15"),)),
    "sympy.functions.special.tests.test_bessel.eq": ("all_within_tolerance", (0,)),
    "sympy.polys.tests.test_polytools._epsilon_eq": ("none_beyond_tolerance", (0,)),
    "sympy.core.tests.test_numbers._strictly_equal": ("strictly_equal_rationals", (1, 0)),
    "sympy.polys.tests.test_polyroots._check": ("all_roots_invariant", (0,)),
    "sympy.integrals.tests.test_transforms.test_inverse_mellin_transform.<locals>.simp_pows": ("simp_pows", (0,)),
    "sympy.integrals.tests.test_meijerint.test_probability.<locals>.mysimp": ("simplify_rewritten_exp", (0,)),
    "sympy.ntheory.tests.test_factor_.multiproduct": ("factor_product", (0,)),
    "sympy.logic.tests.test_boolalg.test_to_int_repr.<locals>.sorted_recursive": ("sorted_recursive", (0,)),
    "sympy.polys.tests.test_polytools._strict_eq": ("strict_poly_equal", (0,)),
    "sympy.simplify.tests.test_trigsimp.test_exptrigsimp.<locals>.valid": ("equal_and_agrees_numerically", (0,)),
    "sympy.functions.special.tests.test_bessel.test_slow_expand.<locals>.check": ("equal_and_agrees_numerically", (0,)),
    "sympy.stats.tests.test_compound_rv.streq": ("same_text_without_spaces", (0,)),
    "sympy.geometry.tests.test_ellipse.test_ellipse_geom.<locals>.line_list_close": ("lines_close_all", (0,)),
}
RANDOM_HELPER_CHECKS = {
    "sympy.functions.special.tests.test_error_functions.mytn",
    "sympy.simplify.tests.test_trigsimp.test_exptrigsimp.<locals>.valid",
    "sympy.functions.special.tests.test_bessel.test_slow_expand.<locals>.check",
}


def helper_check_names():
    """(module, name) of each helper in HELPER_CHECKS, as the assertion's source names it."""
    names = set()
    for origin in HELPER_CHECKS:
        parts = origin.split(".")
        test_module = next(i for i, part in enumerate(parts) if part.startswith("test_") and parts[i - 1] == "tests")
        names.add((".".join(parts[:test_module + 1]), parts[-1]))
    return names


# The polynomial membership helpers close over a particular parent or generator
# order. These objects are serialized alongside the two explicit arguments.
MEMBERSHIP_HELPERS = {
    "sympy.polys.agca.tests.test_ideals.test_nontriv_global.<locals>.contains": ("ideal_contains", "R"),
    "sympy.polys.agca.tests.test_ideals.test_nontriv_local.<locals>.contains": ("ideal_contains", "R"),
    "sympy.polys.agca.tests.test_modules.test_SubModulePolyRing_nontriv_global.<locals>.contains": ("submodule_contains", "F"),
    "sympy.polys.agca.tests.test_modules.test_SubModulePolyRing_nontriv_local.<locals>.contains": ("submodule_contains", "F"),
    "sympy.polys.tests.test_distributedmodules.test_nontrivial.<locals>.contains": ("sdm_contains_lex", "gens"),
    "sympy.polys.tests.test_distributedmodules.test_local.<locals>.contains": ("sdm_contains_igrlex", "gens"),
}

FACT_HELPERS = {f"sympy.core.tests.test_facts.test_FactRules_{test}.<locals>.D"
                for test in ("deduce", "deduce2", "deduce_multiple", "deduce_multiple2")}


def captured_fact_rules(binding, function, facts):
    """Recover the source rules only while they reproduce the helper's live rule table."""
    from sympy.core.facts import FactRules
    rules = inspect.getclosurevars(function).nonlocals["f"]
    if (not binding or binding[2]() is not rules or type(rules) is not FactRules
            or binding[0].get("fn") != "FactRules" or not isinstance(facts, dict)
            or any(type(k) is not str or (v is not None and type(v) is not bool) for k, v in facts.items())):
        return None
    rule_tree, = binding[0]["args"]
    if rule_tree["t"] != "Tuple" or any(v["t"] != "Str" for v in rule_tree["items"]):
        return None
    statements = [v["v"] for v in rule_tree["items"]]

    # Deduction reads the defaultdict tables of the rules, which adds empty entries to them.
    def table(value):
        return {k: v for k, v in value.items() if v} if isinstance(value, dict) else value
    compiled = FactRules(statements)
    same = vars(compiled).keys() == vars(rules).keys() and all(
        table(vars(compiled)[key]) == table(vars(rules)[key]) for key in vars(rules))
    return "\n".join(statements) if same else None


def unify_term(value):
    """A term of sympy.unify.core as the harness's UnifyTerm tree (see unifyTerm in harness.ts)."""
    from sympy.unify.core import Compound, CondVariable, Variable
    if type(value) is str:
        return {"str": value}
    if type(value) is int:
        return {"int": str(value)}
    if type(value) in (tuple, list):
        return {"tuple": [unify_term(v) for v in value]}
    if type(value) is Variable:
        return {"var": unify_term(value.arg)}
    if type(value) is Compound:
        return {"op": unify_term(value.op), "args": [unify_term(v) for v in value.args]}
    if type(value) is dict:
        return {"map": [[unify_term(k), unify_term(v)] for k, v in value.items()]}
    if type(value) is CondVariable:
        raise extract.Unsupported("a CondVariable, whose condition is a Python callable of the test")
    raise extract.Unsupported("a unification term of type " + type(value).__name__)


def replay_name(function, detail, args, kwargs):
    name = REPLAY_CALLS.get(detail)
    if name == "expanded_equals" and len(args) == 2 and args[1] is None and not kwargs:
        return "expansion_agrees_numerically"
    if name == "expanded_equals" and (len(args) != 2 or kwargs):
        return None
    if name == "expand_kronecker_piecewise" and inspect.getclosurevars(function).nonlocals.get("K") is not sympy.KroneckerDelta:
        return None
    if name == "rational_factors" and (len(args) != 2 or kwargs):
        return None
    if name == "Basic.is_same" and (len(args) != 2 or kwargs or
            any(not isinstance(v, sympy.Basic) or isinstance(v, sympy.Tuple)
                for a in args for v in sympy.preorder_traversal(a))):
        return None
    if name == "integer_domain_matrix_rep" and (len(args) != 2 or kwargs or args[1] not in ("DDM", "SDM")):
        # _DMZ(lol, typ) is DM(lol, ZZ).to_ddm() or .to_sdm(); DFM needs python-flint
        return None
    if name == "dense_domain_matrix":
        from sympy.polys.matrices import DomainMatrix
        from sympy.polys.matrices.ddm import DDM
        from sympy.polys.matrices.sdm import SDM
        if len(args) != 2 or not isinstance(args[0], (DomainMatrix, DDM, SDM, sympy.MatrixBase)):
            return None
    if (detail == "sympy.integrals.tests.test_integrals.NS" and kwargs.get("quad") == "osc"
            and not set(kwargs) - {"quad", "n"}):
        return name
    if name in ("NS", "NS_str") and set(kwargs) - {"n", "subs", "chop", "strict", "maxn"}:
        return None
    # This closure only uses the default tokenizer and parser. A parser with
    # custom translations or overridden methods requires its own state.
    if detail == "sympy.parsing.tests.test_mathematica.test_parser_mathematica_tokenizer.<locals>.chain":
        from sympy.parsing.mathematica import MathematicaParser
        parser = inspect.getclosurevars(function).nonlocals.get("parser")
        default = MathematicaParser()
        if type(parser) is MathematicaParser and "_regex_tokenizer" in vars(parser):
            default._get_tokenizer()
        if type(parser) is MathematicaParser and vars(parser) == vars(default):
            return "mathematica_tokenizer_chain"
    return name


def delegated_call(function, args, kwargs):
    """A helper of a test module whose body returns one call of another function, as that call.

    upretty(expr) of the pretty-printing tests is pretty(expr, use_unicode=True, wrap_line=False): the
    case is the public call. Returns (function, receiver, args, kwargs), or None for any other function.
    """
    owner = getattr(function, "__self__", None)
    if (inspect.ismethod(function) and isinstance(owner, sympy.Poly) and not function.__name__.startswith("_")
            and ".tests." not in (type(owner).__module__ or "")):
        # eq = f.same_root; eq(r, r0): a public method of a polynomial, bound to it and called later
        return function, owner, args, kwargs
    if not inspect.isfunction(function) or ".tests." not in (function.__module__ or ""):
        return None
    try:
        tree = ast.parse(textwrap.dedent(inspect.getsource(function)))
    except (OSError, TypeError, SyntaxError):
        return None
    definition = tree.body[0] if tree.body else None
    if isinstance(definition, ast.Assign) and isinstance(definition.value, ast.Lambda) and function.__name__ == "<lambda>":
        call = definition.value.body
        if not (isinstance(call, ast.Call) and isinstance(call.func, ast.Name)
                and function.__globals__.get(call.func.id) in (sympy.simplify, sympy.mathml, sympy.cse)):
            return None
    elif isinstance(definition, ast.FunctionDef) and not definition.decorator_list:
        body = definition.body[int(ast.get_docstring(definition) is not None):]
        call = body[0].value if len(body) == 1 and isinstance(body[0], ast.Return) else None
    else:
        return None
    if not isinstance(call, ast.Call) or any(isinstance(a, ast.Starred) for a in call.args) or any(k.arg is None for k in call.keywords):
        return None
    signature = inspect.signature(function)
    if any(p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD) for p in signature.parameters.values()):
        return None
    try:
        bound = signature.bind(*args, **kwargs)
    except TypeError:
        return None
    bound.apply_defaults()
    closure = {}
    for name, cell in zip(function.__code__.co_freevars, function.__closure__ or ()):
        try:
            closure[name] = cell.cell_contents
        except ValueError:
            pass

    def value(node):
        if isinstance(node, ast.Name) and node.id in bound.arguments:
            return bound.arguments[node.id]
        if isinstance(node, ast.Constant):
            return node.value
        # A SymPy object the helper reads from its test (ILT(g) is inverse_laplace_transform(g, s, t)) is
        # an argument of the call by its value at the time of the call.
        if isinstance(node, ast.Name):
            captured = closure[node.id] if node.id in closure else function.__globals__.get(node.id, LookupError)
            if isinstance(captured, sympy.Basic) and not extract.custom_class_reason(type(captured)):
                return captured
        raise LookupError

    try:
        new_args = [value(a) for a in call.args]
        new_kwargs = {k.arg: value(k.value) for k in call.keywords}
    except LookupError:
        return None
    receiver = None
    if isinstance(call.func, ast.Name) and call.func.id not in bound.arguments and call.func.id not in function.__code__.co_freevars:
        target = function.__globals__.get(call.func.id)
    elif isinstance(call.func, ast.Attribute) and isinstance(call.func.value, ast.Name) and not call.func.attr.startswith("_"):
        receiver = bound.arguments.get(call.func.value.id)
        # Look up ordinary SymPy methods without invoking a property or a
        # test-defined descriptor while observing the call.
        if (not sympy_object(receiver) or extract.custom_class_reason(receiver)
                or not inspect.isfunction(inspect.getattr_static(receiver, call.func.attr, None))):
            return None
        target = getattr(receiver, call.func.attr)
    else:
        return None
    if not callable(target) or target is function:
        return None
    # keyword arguments at the target's defaults are left out (order=None)
    try:
        defaults = {name: p.default for name, p in inspect.signature(target).parameters.items()}
    except (TypeError, ValueError):
        defaults = {}
    new_kwargs = {k: v for k, v in new_kwargs.items() if not (k in defaults and defaults[k] is v)}
    return target, receiver, new_args, new_kwargs


@functools.lru_cache(None)
def runtime_groups():
    """Pinned upstream sites where the Python observation has an explicit replay decision."""
    groups = {}
    for group, modules in json.loads(Path(__file__).with_name("runtime-assertions.json").read_text()).items():
        for module, lines in modules.items():
            for span in lines.split(","):
                first, *last = map(int, span.split("-"))
                for line in range(first, (last or [first])[0] + 1):
                    groups[module, line] = group
    return groups


class Capture:
    def __init__(self, module, category, sites):
        self.module, self.category, self.sites = module, category, sites
        self.review = reviewed_sites().get(module, {})
        self.reviewed_tests = defaultdict(set)
        for site in sites:
            if row := self.review.get(site["line"]):
                if row[2]:
                    self.reviewed_tests[site["owner"]].add(row[0])
        self.test = "<module>"
        self.marked = False
        self.xfail = False
        self.slow = False
        self.events = []
        self.pending = {}
        self.exceptions = {}
        self.bindings = {}
        self.printers = {}
        # (lambdified function, its lambdify record) of every lambdify call observed in the module
        self.lambdified = []
        # (held integral_steps result, the integral_steps record that replays it)
        self.integral_steps_roots = []
        # id of each array or tuple a series' get_data returned -> (value, call record, index path);
        # id of each sampled series -> the record of its latest get_data call
        self.sampled = {}
        self.sampled_series = {}
        self.numeric_bindings = {}
        self.mathml_nodes = {}
        self.ddm_writes = {}
        self.runtime_test = False
        self.identity_inputs = {}
        # the receiver of m.module, i.parent() or beta.alias, and the operands of the call that produced each result
        self.state_receivers = {}
        self.producer_operands = {}
        self.transaction_start = 0
        self.integer_inputs = {}
        self.integer_templates = {}
        self.expanded = set()
        self.in_place_calls = {}
        self.iterator_positions = {}

    def integral_step_producer(self, rule):
        """The integral_steps call whose result reaches the step through a path of step fields, and that path.

        A step reached from no recorded result stands for integral_steps of its own integrand and variable when
        SymPy gives the same steps for them (equal up to the names of the dummy substitution variables, which
        each call creates anew); that result is then the root of the steps read from it.
        """
        from sympy.integrals.manualintegrate import Rule, integral_steps
        for root, record in self.integral_steps_roots:
            queue = [(root(), [])]
            while queue:
                step, path = queue.pop(0)
                if step is rule:
                    return record, path
                if isinstance(step, Rule):
                    queue.extend((getattr(step, f.name), [*path, f.name]) for f in dataclasses.fields(step))
        try:
            if repr(integral_steps(rule.integrand, rule.variable)) != repr(rule):
                return None
            record = {"fn": "integral_steps", "args": [extract.ser(rule.integrand), extract.ser(rule.variable)], "kwargs": {}}
        except (extract.Unsupported, extract.PythonRuntime):
            return None
        self.integral_steps_roots.append((held(rule), record))
        return record, []

    def lambdify_options(self, record, origin):
        """The options of a recorded lambdify call that the port takes, or the reason it has none.

        The port's lambdify takes the arguments and expression of SymPy's call, the modules 'math', 'cmath',
        'mpmath' and 'sympy' and namespaces of numbers and lambdas, and the options dummify, cse (a flag) and
        use_imps. The standalone mpmath module can opt into arbitrary precision.
        """
        options = dict(record["kwargs"])
        if len(record["args"]) == 3:
            options["modules"] = record["args"][2]
        if options.get("modules") == {"t": "Js", "v": None}:
            del options["modules"]
        if len(record["args"]) not in (2, 3):
            return {"reason": "not-exported-api", "detail": origin + ": symjs has no lambdify call form with "
                    + str(len(record["args"])) + " positional arguments"}
        unsupported = sorted(set(options) - {"modules", "dummify", "cse", "use_imps"})
        if options.get("cse", {"t": "Js"}).get("t") != "Js":
            unsupported.append("cse with a callable")
        if unsupported:
            return {"reason": "not-exported-api", "detail": origin + ": symjs has no lambdify options " + ", ".join(unsupported)}
        if "modules" in options and (missing := lambdify_missing_module(options["modules"])):
            if missing.strip("'") in OPTIONAL_LAMBDIFY_MODULES:
                return {"reason": "optional-dependency", "detail": missing.strip("'") + " lambdify backend"}
            return {"reason": "not-exported-api", "detail": origin + ": symjs has no lambdify backend " + missing}
        if "modules" in options and "mpmath" in lambdify_module_names(options["modules"]) and mpmath.mp.prec != 53:
            modules = options["modules"]
            standalone = {"t": "Str", "v": "mpmath"}
            if modules != standalone and modules.get("items") != [standalone]:
                return {"reason": "not-exported-api", "detail": origin + ": arbitrary precision requires standalone mpmath"}
            options["precision"] = extract.ser(mpmath.mp.dps)
        return options

    def lambdified_call(self, function, args, kwargs, *, result=inspect.Parameter.empty):
        """A call of a lambdified function as lambdify(params, expr, **options) called with the same values.

        A function whose lambdify call was not observed is left to the other replay rules (None).
        """
        origin = callable_detail(function)
        record, inputs = next(((r, a) for f, r, a in reversed(self.lambdified) if f is function), (None, ()))
        if record is None or record.get("exclusion"):
            return None
        if "reason" in record:
            return {"reason": record["reason"], "detail": origin + ": its lambdify call: " + (record.get("detail") or record["reason"])}
        options = self.lambdify_options(record, origin)
        if "reason" in options:
            return options
        if kwargs:
            return {"reason": "not-exported-api", "detail": origin + ": keyword arguments of a lambdified function"}
        if implemented_function_call(inputs[1] if len(inputs) > 1 else None):
            return {"reason": "not-exported-api", "detail": origin + ": implemented function requires its Python callback"}
        if (issue := lambdify_input_issue(args, precise="precision" in options)) is not None:
            return {"reason": "not-exported-api", "detail": origin + ": symjs has no lambdified call with " + issue}
        if result is inspect.Parameter.empty:
            try:
                result = function(*args)
            except Exception:
                result = None
        if (issue := lambdify_result_issue(result)) is not None:
            return {"reason": "not-exported-api", "detail": origin + ": symjs has no lambdified result " + issue}
        try:
            body = record["args"][1]
            if "precision" in options:
                args = precise_lambdify_operand(args)
                if isinstance(inputs[1], mpmath.mpf):
                    body = extract.ser(precise_lambdify_operand(inputs[1]))
            values = json_numbers([extract.ser(tuple(args))])
        except (extract.Unsupported, extract.PythonRuntime) as error:
            return {"reason": "unserializable-input", "detail": str(error)[:120]}
        return {**copy.deepcopy(record), "fn": "lambdify_call", "args": copy.deepcopy([record["args"][0], body]) + values,
                "kwargs": copy.deepcopy(options)}

    def lambdified_check(self, site, function, label, args, reference, tolerance, evalf=False):
        value = function(*args)
        if evalf:
            success = abs(value.evalf() - reference) < tolerance
            record = self.lambdified_call(function, args, {}, result=value)
            if not success:
                self.omit(site, "reference-assertion-failed")
            elif record is None or "reason" in record:
                record = record or {"reason": "unsupported-assertion", "detail": "unrecorded lambdified call before evalf"}
                self.omit(site, record["reason"], record.get("detail"))
            else:
                self.finish(site, {**record, "fn": "lambdify_at", "lambdified": {
                    "evalf": True, "reference": [float(reference), 0], "tolerance": tolerance}}, "==", True)
            return success
        success = abs(value - reference) < tolerance
        record = self.binding_record(label, function)
        if not success:
            self.omit(site, "reference-assertion-failed")
        elif record.get("fn") != "lambdify" or record.get("exclusion"):
            self.omit(site, "python-runtime-api", "unrecorded lambdify construction")
        elif "reason" in (options := self.lambdify_options(record, "sympy.utilities.lambdify.lambdify")):
            self.omit(site, options["reason"], options["detail"] + " for this numerical check")
        elif lambdify_input_issue(args, precise="precision" in options) is not None or not isinstance(value, (numbers.Number, mpmath.mpf, mpmath.mpc)):
            self.omit(site, "not-exported-api", "sympy.utilities.lambdify.lambdify: a numerical check of a lambdified"
                      " function at values or with a result other than numbers")
        elif "precision" in options:
            checked = self.lambdified_call(function, args, {}, result=value)
            if checked is None or "reason" in checked:
                checked = checked or {"reason": "unsupported-assertion", "detail": "unrecorded precision call"}
                self.omit(site, checked["reason"], checked.get("detail"))
            else:
                self.finish(site, {**checked, "fn": "lambdify_precise_at", "args": [
                    *checked["args"], extract.ser(precise_lambdify_operand(reference)), extract.ser(tolerance)
                ]}, "==", True)
        else:
            values = [[x.real, x.imag] if isinstance(x, complex) else float(x) for x in args]
            self.finish(site, {**record, "fn": "lambdify_at", "kwargs": options, "lambdified": {
                "values": values, "reference": [complex(reference).real, complex(reference).imag],
                "tolerance": tolerance}}, "==", True)
        return success

    def lambdified_namespace_check(self, site, function, args, later, reference):
        value = function(*args)
        if value != reference:
            self.omit(site, "reference-assertion-failed")
            return False
        record = self.lambdified_call(function, args, {}, result=value)
        construction = self.binding_record("if2", later)
        if record and "reason" not in record and construction.get("fn") == "lambdify" and not construction.get("exclusion"):
            options = self.lambdify_options(construction, "sympy.utilities.lambdify.lambdify")
            if "reason" not in options:
                self.finish(site, {**record, "lambdifyAfter": {"args": construction["args"][:2], "kwargs": options}},
                            "==", reference)
                return True
        self.omit(site, "unsupported-assertion", "unrecorded lambdify namespace construction")
        return True

    def lambdified_result_check(self, site, label, value, index, offset, reference, tolerance, reason, detail, success=None):
        """abs(r[i] + c - ref) < tol of a result r bound to a call of a lambdified function: that call checked
        against ref - c."""
        item = value if index is None else value[index]
        if success is None:
            success = abs(item + offset - reference) < tolerance
        record = self.binding_record(label, value)
        if not success:
            self.omit(site, "reference-assertion-failed")
        elif record.get("fn") != "lambdify_call" or any(key in record for key in ("pick", "post", "resultOperations")):
            if record.get("reason") == "python-runtime-api":
                self.omit(site, record["reason"], record.get("detail"))
            else:
                self.omit(site, reason, detail)
        elif not isinstance(item, (numbers.Number, mpmath.mpf, mpmath.mpc)) or not isinstance(reference, numbers.Number):
            self.omit(site, "not-exported-api", "sympy.utilities.lambdify.lambdify: a numerical check of a lambdified"
                      " result other than a number")
        else:
            target = complex(reference) - offset
            self.finish(site, {**record, "fn": "lambdify_at", "lambdified": {
                **({} if index is None else {"item": index}), "reference": [target.real, target.imag],
                "tolerance": float(tolerance)}}, "==", True)
        return success

    def square_components(self, site, success, local, squared):
        record = self.binding_record("a", local["a"])
        size = {"prime_as_sum_of_two_squares": 2, "sum_of_three_squares": 3}.get(record.get("fn"))
        if success and size and all(self.binding_record(label, local[label]) == {**record, "pick": index}
                                   for index, label in enumerate("abc"[:size])):
            if squared:
                self.finish(site, {k: v for k, v in record.items() if k != "pick"} | {"post": "sum-squares"}, "==", local["i"])
            else:
                self.finish(site, {**record, "orderRelation": "__ge__", "orderBound": extract.ser(0)}, "truthy", True)
        else:
            self.omit(site, "python-runtime-api", "square component lost its producing call")
        return success

    def interval_bound(self, site, name, interval, endpoint, expected, tolerance):
        result = abs(getattr(interval, endpoint) - expected) < tolerance
        record = self.binding_record(name, interval)
        if not result:
            self.omit(site, "reference-assertion-failed")
        elif record.get("fn") == ".__pow__" and record["self"].get("t") == "PlotInterval":
            self.finish(site, {**record, "intervalBound": [endpoint, expected, tolerance]}, "==", True)
        else:
            self.omit(site, "python-runtime-api", "unrecorded interval power")
        return result

    def key_comparison(self, site, function, left, right, greater):
        from sympy.polys import orderings
        from sympy.polys import groebnertools
        result = operator.gt(function(*left), function(*right)) if greater else operator.lt(function(*left), function(*right))
        if not result:
            self.omit(site, "reference-assertion-failed")
            return result
        name = next((s for s in ("lex", "grlex", "grevlex", "ilex", "igrlex")
                     if type(function) is type(getattr(orderings, s)) and function == getattr(orderings, s)), None)
        keys = (groebnertools.sig_key, groebnertools.lbp_key, groebnertools.cp_key)
        if function in keys:
            name = function.__name__
        if type(function) is orderings.ProductOrder and len(function.args) == 2:
            # These are coordinate projections, including the open upper endpoint.
            selectors = (lambda m: m[:2], lambda m: m[2:])
            if all(order is orderings.grlex and inspect.isfunction(fn) and not fn.__closure__
                   and (fn.__code__.co_code, fn.__code__.co_consts) == (sel.__code__.co_code, sel.__code__.co_consts)
                   for (order, fn), sel in zip(function.args, selectors)):
                name = "grlex_product_slices"
        if name is None:
            self.omit(site, "python-runtime-api", "unported monomial order or projection callbacks")
        else:
            try:
                args = [runtime.literal(v) for v in (name, left, right, greater)]
                self.finish(site, {"fn": "compare_order_keys", "args": args, "kwargs": {}}, "==", True)
            except (extract.Unsupported, extract.PythonRuntime) as error:
                self.omit(site, "python-runtime-api", str(error))
        return result

    def numeric_bind(self, name, source, local, global_, required):
        scope = runtime.ChainMap(local, global_, vars(builtins))
        try:
            self.numeric_bindings[name] = runtime.Formula(scope, self.numeric_bindings, required).build(ast.parse(source, mode="eval").body)
        except (extract.Unsupported, extract.PythonRuntime, KeyError, TypeError, ValueError) as error:
            self.numeric_bindings[name] = str(error)

    numerical_check = runtime.numerical_check
    plot_check = runtime.plot_check
    plot_expression = runtime.plot_expression
    scalar_comparison = runtime.scalar_comparison

    def ddm_write(self, value, matrix, row, column):
        original, edits = self.ddm_writes.setdefault(id(matrix), (extract.ser(matrix), []))
        matrix[row][column] = value
        edits.append([row, column, extract.ser(value)])

    def ddm_read(self, site, matrix, row, column):
        original, edits = self.ddm_writes.get(id(matrix), (extract.ser(matrix), []))
        record = {"self": original, "fn": ".getitem", "args": [extract.ser(row), extract.ser(column)], "kwargs": {},
                  "ddmEdits": list(edits)}
        self.pending[site] = record
        try:
            return matrix[row][column]
        except IndexError:
            if self.exceptions.pop(site, None) is IndexError:
                self.finish(site, record, "is", None, raises="IndexError")
            raise

    def intersection_coordinates(self, label, function, args, kwargs):
        value = function(*args, **kwargs)[0].coordinates
        record = self.snapshot(None, "intersection", None, args, kwargs, function=function)
        return self.bind(label, {**record, "_coordinates": True}, value)

    def mathml_root(self, printer, expr):
        from sympy.printing.mathml import MathMLContentPrinter, MathMLPresentationPrinter
        root = printer._print(expr)
        if type(printer) in (MathMLContentPrinter, MathMLPresentationPrinter):
            record = self.snapshot(None, ".doprint", printer, [expr], {})
            def visit(node, path):
                self.mathml_nodes[id(node)] = (node, record, path)
                if node.nodeType == node.ELEMENT_NODE:
                    self.mathml_nodes[id(node.childNodes)] = (node.childNodes, record, path)
                    for index, child in enumerate(node.childNodes):
                        visit(child, [*path, index])
            visit(root, [])
        return root

    def mathml_check(self, site, node, field, op, rhs):
        if field == "toxml":
            value, expected = node.toxml(), rhs.toxml()
        else:
            value = len(node) if field == "length" else node.hasChildNodes() if field == "hasChildNodes" else getattr(node, field)
            expected = rhs
        result = value in expected if op == "In" else value is expected if op == "Is" else value == expected
        entry = self.mathml_nodes.get(id(node))
        other = self.mathml_nodes.get(id(rhs)) if field == "toxml" else None
        if not result:
            self.omit(site, "reference-assertion-failed")
        elif not entry or field == "toxml" and not other:
            self.omit(site, "python-runtime-api", "unbound MathML node")
        elif "reason" in entry[1] or entry[1].get("exclusion"):
            self.omit(site, "python-runtime-api", entry[1].get("exclusion") or entry[1].get("detail"))
        else:
            record = {**entry[1], "fn": ".print", "mathmlNode": {"path": entry[2], "field": field}}
            if other:
                if "reason" in other[1] or other[1].get("exclusion"):
                    self.omit(site, "python-runtime-api", "unserializable comparison printer")
                    return result
                record["mathmlNode"]["compare"] = {"printer": other[1]["self"], "expr": other[1]["args"][0]}
                expected = True
            if op == "In":
                record.update(post="one-of-text", textOperands=list(rhs))
                expected = True
            self.finish(site, record, "is" if op == "Is" else "==", expected)
        return result

    def field_result(self, site, field, value, expected, result):
        record = self.binding_record("a", value)
        if "reason" not in record:
            record = {**record, "fieldResult": [extract.ser(field), extract.ser(expected)]}
        return self.compare(site, "==", record, result, True)

    def property_check(self, site, name, result, *args):
        if result:
            token = extract.FIXTURE_ENCODER.set(fixture_tree)
            try:
                extract.DUMMY_IDS.clear()
                self.finish(site, {"fn": name, "args": [extract.ser(v) for v in args], "kwargs": {}}, "truthy", True)
            except (extract.Unsupported, extract.PythonRuntime) as error:
                self.omit(site, "unserializable-input", str(error))
            finally:
                extract.FIXTURE_ENCODER.reset(token)
        else:
            self.omit(site, "reference-assertion-failed")
        return result

    def prime_check(self, site, op, expected, function, *args):
        actual = function(*args)
        result = bool(actual) if op == "truthy" else expected == actual
        if not result:
            self.omit(site, "reference-assertion-failed")
        elif ((function is sympy.isprime or function is is_euler_pseudoprime) and type(expected) is bool
              and all(type(v) is int and 0 <= v < 2**53 for v in args)):
            # Each bitmap spans at most 65,536 integers, even for widely separated inputs.
            block, offset = divmod(args[-1], 65536)
            key = (site, function, args[:-1], expected, block)
            bits = self.integer_inputs.setdefault(key, bytearray())
            byte, bit = divmod(offset, 8)
            if byte >= len(bits):
                bits.extend(bytes(byte + 1 - len(bits)))
            if bits[byte] & (1 << bit):
                self.omit(site, "duplicate")
            bits[byte] |= 1 << bit
        else:
            self.omit(site, "unsupported-assertion", "non-native integer predicate")
        return result

    def swept_predicate(self, site, expected, function, position, *args):
        """function(*args) is expected (True or False) for the native integer at args[position]."""
        actual = function(*args)
        value = args[position]
        if bool(actual) != expected:
            self.omit(site, "reference-assertion-failed")
        elif type(actual) is not bool or type(value) is not int or not 0 <= value < 2**53:
            self.omit(site, "unsupported-assertion", "non-native integer predicate")
        else:
            others = tuple(a for i, a in enumerate(args) if i != position)
            block, offset = divmod(value, 65536)
            key = (site, function, repr(others), position, expected, block)
            self.integer_templates[key] = others
            bits = self.integer_inputs.setdefault(key, bytearray())
            byte, bit = divmod(offset, 8)
            if byte >= len(bits):
                bits.extend(bytes(byte + 1 - len(bits)))
            if bits[byte] & (1 << bit):
                self.omit(site, "duplicate")
            bits[byte] |= 1 << bit
        return bool(actual) == expected

    def finish_integer_inputs(self):
        for key, bits in self.integer_inputs.items():
            first = next(i * 8 + (v & -v).bit_length() - 1 for i, v in enumerate(bits) if v)
            if len(key) == 5:
                site, function, prefix, expected, block = key
                start = block * 65536
                args, sweep = (*prefix, start + first), {}
            else:
                site, function, _, position, expected, block = key
                start, others = block * 65536, list(self.integer_templates[key])
                args, sweep = tuple([*others[:position], start + first, *others[position:]]), {"position": position}
            record = self.snapshot(site, function.__name__, None, args, {}, function=function)
            self.finish(site, record, "==", expected, integerInputs={
                "start": start, "bits": base64.b64encode(bits).decode("ascii"), **sweep})
        self.integer_inputs.clear()
        self.integer_templates.clear()

    def metadata(self, site):
        return {"module": self.module, "category": self.category, "test": self.test,
                "line": self.sites[site]["line"], "src": self.sites[site]["src"]}

    def omit(self, site, reason, detail=None):
        """An omitted site; `detail` names what was not supported (a Python type, an assertion form)."""
        if site is None:
            return
        reason, detail = EXCLUDED.get((self.module, self.sites[site]["line"]), (reason, detail))
        if reason == "not-exported-api" and detail:
            detail = not_exported_detail(detail)
        group = runtime_groups().get((self.module, self.sites[site]["line"]))
        prefix = ""
        if group and group not in OUT_OF_SCOPE and reason != "duplicate":
            detail = group + (": " + (detail or reason) if detail != group else "")
            reason = "test-utility" if group in TEST_UTILITY_GROUPS else "python-runtime-api"
            prefix = group + ": "
        if detail == "unbound-name" and (name := self.sites[site].get("unbound")):
            # with how the test produced the value: a literal, a loop variable, an import, ...
            detail = f"unbound-name:{self.sites[site]['provenance'](name)}"
        line = self.sites[site]["line"]
        if (precise := DETAILS.get((self.module, line, reason)) or DETAILS.get((self.module, line))) and precise[0] == reason:
            detail = prefix + precise[1]
        if len(self.events) > self.transaction_start and self.events[-1][0] == site:
            last = self.events[-1][1]
            if last.get("reason") == reason and last.get("detail") == detail and last["test"] == self.test:
                last["count"] = last.get("count", 1) + 1
                return
        self.events.append((site, {**self.metadata(site), "reason": reason, **({} if detail is None else {"detail": detail})}))

    def snapshot(self, site, name, receiver, args, kwargs, *, function=None, synthetic=False):
        origin = None
        numeric_check, numeric_observer = None, observed_numeric_check
        from sympy.integrals.manualintegrate import Rule
        if name.startswith(".") and isinstance(receiver, Rule):
            # an attribute or method of a step of integral_steps: the steps replayed and the step reached by its fields
            if (producer := self.integral_step_producer(receiver)) is None:
                return {"reason": "unserializable-input", "detail": "a manualintegrate " + type(receiver).__name__
                        + " that is not reached from the fields of a recorded integral_steps result"}
            record, path = producer
            steps = [{"fn": "." + field, "args": [], "kwargs": {}} for field in path]
            try:
                steps.append({"fn": name, "args": [extract.ser(a) for a in args],
                              "kwargs": {key: extract.ser(v) for key, v in kwargs.items()}})
            except (extract.Unsupported, extract.PythonRuntime) as error:
                return {"reason": "unserializable-input", "detail": str(error)[:120]}
            return {**record, "resultOperations": json_numbers(steps)}
        if sympy.core.parameters.global_parameters.exp_is_pow:
            return {"reason": "private-api", "detail": "a call under SymPy's private _exp_is_pow(True) context, in which exp(x)"
                    " is Pow(E, x): symjs has no such mode"}
        if name == ".__call__" and isinstance(receiver, sympy.core.function.UndefinedFunction):
            if getattr(receiver, "_imp_", None) is not None:
                return {"reason": "python-runtime-api", "detail": "implemented function requires its Python callback"}
            if receiver._kwargs:
                return {"reason": "unserializable-input", "detail": "assumptions of the applied function class"}
            if any(isinstance(a, type) for a in args):
                return {"reason": "python-runtime-api", "detail": "a class as the argument of an applied function "
                        "(a Python type error that the port's types rule out)"}
        if self.marked and (issue := marked_callback_issue((args, kwargs))):
            return {"reason": "unserializable-input", "detail": issue}
        if isinstance(function, sympy.core.function.UndefinedFunction) and getattr(function, "_imp_", None):
            return {"reason": "python-runtime-api", "detail": "implemented function requires its Python callback"}
        if (name == ".__contains__" and type(receiver) in (list, tuple, set)
                and len(args) == 1 and type(args[0]) is int and all(type(i) is int for i in receiver)):
            return {"reason": "python-runtime-api", "detail": "receiver:" + type(receiver).__name__ + name}
        if not name.startswith(".") and (delegated := delegated_call(function, args, kwargs)) is not None:
            if delegated[1] is not None or name == "<lambda>":
                origin = callable_detail(function)
            function, receiver, args, kwargs = delegated
            name = ("." if receiver is not None else "") + getattr(function, "__name__", name)
        from sympy.solvers import simplex
        if function is simplex._lp and len(args) == 3 and not kwargs and any(args[0] is f for f in (max, min)):
            # lpmax(f, constr) and lpmin(f, constr) are defined as _lp(max, f, constr) and _lp(min, f, constr)
            function = simplex.lpmax if args[0] is max else simplex.lpmin
            name, args = function.__name__, tuple(args[1:])
        if receiver is None and inspect.isfunction(function) and function.__name__ == "_lambdifygenerated":
            if (lambdified := self.lambdified_call(function, args, kwargs)) is not None:
                return lambdified
        token = None
        try:
            review = self.review.get(self.sites[site]["line"]) if site is not None else None
            groups = {review[0]} if review and review[2] else self.reviewed_tests.get(self.test, ()) if site is None else ()
            mapped = False
            if "Group certificates" in groups and name == "_verify_bsgs":
                group, base, gens = args
                for record, index, previous, signature in self.bindings.values():
                    candidate = previous()
                    matches = (record.get("fn") == ".schreier_sims_incremental" and index == 1 and candidate is gens
                               or record.get("fn") == ".baseswap" and isinstance(candidate, tuple)
                               and candidate[0] is base and candidate[1] is gens)
                    if matches and record.get("self") == extract.ser(group) and fingerprint(candidate) == signature:
                        return {**record, "fn": "certify_" + record["fn"][1:]}
                return {"reason": "private-api", "detail": "BSGS producer or generating predicate unavailable"}
            if groups:
                token = extract.FIXTURE_ENCODER.set(fixture_tree)
                if name == "sympify" and len(args) == 1 and fixture_tree(args[0], extract.ser):
                    name, mapped = "fixture_sympify", True
                if name == "join" and getattr(function, "__module__", None) == "sympy.core.tests.test_operations":
                    name, mapped = "fixture_join", True
                if (isinstance(function, type) and function.__module__ == "sympy.core.tests.test_function"
                        and function.__qualname__ in ("test_fdiff_argument_index_error.<locals>.myfunc",
                                                     "test_eval_sympified.<locals>.F", "test_eval_sympified.<locals>.F2")):
                    name, mapped = "fixture_function", True
                    args = (function.__name__, *args)
            if groups and any(group.endswith("OnlyMatrix") for group in groups):
                if isinstance(function, type) and matrix_operand(function) is sympy.Matrix:
                    function, name = sympy.Matrix, "MutableDenseMatrix"
                if (name == ".replace" and matrix_operand(receiver) is not receiver
                        and (len(args) > 2 and args[2] or kwargs.get("map"))):
                    raise extract.Unsupported("Python test class " + type(receiver).__qualname__ + ": its replace with map=True"
                                              " maps each entry to a (value, mapping) pair, unlike Matrix.replace")
                receiver, args = matrix_operand(receiver), matrix_operand(args)
            if groups and (witness := public_call(name, receiver, args, kwargs, function)) is not None:
                if isinstance(witness, dict):
                    return witness
                name, receiver, args, kwargs = witness
                mapped = True
            if (logic_name := fact_logic_name(function)) is not None:
                name, mapped = logic_name, True
            if receiver is sympy.S and name == ".__call__" and args:
                if args[0] is None:
                    raise extract.Unsupported("sympify(None)")
                if type(args[0]) is range:
                    raise extract.Unsupported("native range coercion")
            if receiver is sympy.S and name != ".__call__":
                member = getattr(receiver, name[1:])
                if not type(member).__module__.startswith("sympy.") or ".tests." in type(member).__module__:
                    raise extract.Unsupported("custom registry member " + name[1:])
            if not mapped and isinstance(function, type) and (reason := extract.custom_class_reason(function)):
                return {"reason": reason, "detail": function.__qualname__}
            # extract.ser materializes iterators. Before-call capture must never
            # consume the iterator the real test is about to pass to its API.
            if contains_iterator((receiver, args, kwargs)):
                detail = ("iterator-receiver" if isinstance(receiver, Iterator) else
                          "builtin:" + name if getattr(function, "__module__", "") == "builtins" else
                          "iterable-argument:" + name)
                return {"reason": "stateful-iterator-input", "detail": detail}
            if receiver is None and (expressed := polynomial_domain_matrix(function, args, kwargs)) is not None:
                args = expressed
            if deprecated_matrix_input((receiver, args, kwargs)):
                return {"reason": "deprecated-api"}
            if mapped:
                pass
            elif name.startswith("."):
                sparse_storage = name == "._sparse_array" and isinstance(receiver, SparseNDimArray)
                if name[1:].startswith("_") and name not in extract.OPERATOR_FNS and not sparse_storage:
                    return {"reason": "private-api"}
                if not (extract.is_sympy_operand(receiver, args) or sympy_object(receiver)):
                    return {"reason": "python-runtime-api", "detail": "receiver:" + type(receiver).__name__ + name}
            elif name in TEST_UTILITIES:
                return {"reason": "test-utility"}
            elif name in TEST_PROPERTIES and ".tests." in (getattr(function, "__module__", "") or ""):
                pass
            elif function is isinstance:
                # Python type introspection of a result, not a mathematical API.
                return {"reason": "python-runtime-api", "detail": "type-introspection"}
            else:
                module = getattr(function, "__module__", "") or ""
                if module == "sympy.solvers.solveset" and name == "_invert" and len(args) == 3 and not kwargs:
                    name = "invert_complex"
                name = public_alias(function, module, name)
                if (name.startswith("_") and module.startswith("sympy.") and ".tests." not in module
                        and not module.startswith("sympy.testing.")):
                    return {"reason": "private-api"}
                # divmod(a, b) of a SymPy operand is the pair (a // b, a % b) of its own operators
                quotient_pair = (function is divmod and len(args) == 2 and not kwargs
                                 and any(sympy_object(a) for a in args))
                if quotient_pair and not same_quotient_pair(*args):
                    return {"reason": "not-exported-api", "detail": "builtins.divmod: SymPy's divmod of these operands "
                            "is not the pair (a // b, a % b) of its operators"}
                # abs(e) of a SymPy expression is the public Abs(e) wherever SymPy gives both the same value
                if function is abs and len(args) == 1 and not kwargs and sympy_object(args[0]):
                    if site is not None and tolerance_check(self.sites[site]["src"]):
                        return {"reason": "not-exported-api", "detail": "builtins.abs: a numerical tolerance check of "
                                "a value computed before the call"}
                    if not same_absolute_value(args[0]):
                        return {"reason": "not-exported-api", "detail": "builtins.abs: Python abs() of "
                                + type(args[0]).__name__ + " is not SymPy's Abs of it"}
                    name, module, function = "Abs", "sympy.functions.elementary.complexes", sympy.Abs
                if not quotient_pair and (not module.startswith("sympy.") or ".tests." in module
                        or module.startswith("sympy.testing.") or name not in public_names(module)):
                    origin = callable_detail(function)
                    if origin == "sympy.unify.rewrite.rewriterule.<locals>.rewrite_rl":
                        closure = inspect.getclosurevars(function).nonlocals
                        if closure["condition"] is not None or not args or len(args) > 2 or kwargs:
                            return {"reason": "not-exported-api", "detail": origin}
                        name = "apply_rewriterule"
                        args = (closure["source"], closure["target"], closure["variables"], closure["assume"], *args)
                    elif origin in MEMBERSHIP_HELPERS and len(args) == 2 and not kwargs:
                        name, variable = MEMBERSHIP_HELPERS[origin]
                        context = inspect.getclosurevars(function)
                        captured = {**context.globals, **context.nonlocals}[variable]
                        args = (*args, captured)
                    elif origin in FACT_HELPERS and len(args) == 1 and not kwargs:
                        rules = captured_fact_rules(self.bindings.get("f"), function, args[0])
                        if rules is None:
                            return {"reason": "not-exported-api", "detail": origin}
                        name, args = "deduce_facts", (rules, args[0])
                    elif origin == "sympy.integrals.tests.test_meijerint.test_inversion.<locals>.inv":
                        variables = inspect.getclosurevars(function).globals
                        name, args = "fold_meijer_inverse", (*args, variables["s"], variables["t"])
                    elif origin == "sympy.simplify.tests.test_hyperexpand.can_do":
                        bound = inspect.signature(function).bind(*args, **kwargs).arguments
                        z = inspect.getclosurevars(function).globals["z"]
                        if bound.get("numerical") is False:
                            name, args, kwargs = "hyperexpanded_without_hyper", (bound["ap"], bound["bq"], z), {}
                        else:
                            name, args, kwargs = "hyperexpand_numerically", (bound["ap"], bound["bq"], z), {}
                            numeric_check = function
                    elif origin == "sympy.simplify.tests.test_hyperexpand.test_meijerg_confluence.<locals>.u" and not kwargs:
                        z = function.__globals__["z"]
                        name, args, numeric_check = "meijerg_confluence_numerically", (*args, z), function
                    elif (origin == "sympy.simplify.tests.test_hyperexpand.test_meijerg_confluence.<locals>.t"
                          and not kwargs and len(args) == 3 and isinstance(args[0], sympy.meijerg)):
                        z = function.__globals__["z"]
                        name, args, numeric_check = "meijerg_confluence_branches", (*args, z), function
                    elif origin == "sympy.simplify.tests.test_hyperexpand.can_do_meijer":
                        bound = inspect.signature(function).bind(*args, **kwargs).arguments
                        z = inspect.getclosurevars(function).globals["z"]
                        operands = (bound["a1"], bound["a2"], bound["b1"], bound["b2"], z)
                        if bound.get("numeric") is False:
                            name, args, kwargs = "meijerg_expanded_without_meijerg", operands, {}
                        else:
                            name, args, kwargs = "meijerg_expand_numerically", operands, {}
                            numeric_check = function
                    else:
                        name = replay_name(function, origin, args, kwargs)
                        if name is not None and origin in REPLAY_CONTEXT:
                            context = inspect.getclosurevars(function)
                            names = {**context.globals, **context.nonlocals}
                            args = (*args, *[names[n] for n in REPLAY_CONTEXT[origin]])
                        if name in RANDOM_REPLAY_NAMES:
                            numeric_check, numeric_observer = function, observed_helper_draws
                    if name == ".from_dict_sympy":
                        from sympy.polys.matrices import DomainMatrix
                        receiver = function.__self__
                        if receiver is not DomainMatrix:
                            name = None
                    if name is None or contains_iterator((args, kwargs)):
                        return {"reason": "not-exported-api", "detail": origin}
            extract.DUMMY_IDS.clear()
            if name == "test_unify":
                # the terms of sympy.unify.core: Python strings, integers and tuples, Variable, Compound, a dict
                bound = inspect.signature(function).bind(*args, **kwargs)
                bound.apply_defaults()
                predicates = [function.__globals__.get(n) for n in ("is_associative", "is_commutative")]
                if any(getattr(p, "__module__", None) != "sympy.unify.tests.test_unify" for p in predicates):
                    return {"reason": "not-exported-api", "detail": origin + ": operator predicates other than the module's"}
                try:
                    return {"fn": name, "args": [{"t": "UnifyTerm", "term": unify_term(a)} for a in bound.arguments.values()], "kwargs": {}}
                except extract.Unsupported as error:
                    return {"reason": "not-exported-api", "detail": origin + ": " + str(error)}
            if function is sympy.lambdify and token is None:
                token = extract.FIXTURE_ENCODER.set(lambdify_fixture)
            record = {"fn": name, "args": [extract.ser(a) for a in args],
                      "kwargs": {k: extract.ser(v) for k, v in kwargs.items()}}
            if name == "printed_symbols":
                record.update(fn="symbols", post="str")
            if name == "printed_unevaluated":
                record.update(fn="sympify", kwargs={"evaluate": extract.ser(False)}, post="str")
            # LatexPrinter prints a renamed, unapplied FunctionClass by name.
            # Calling an instance of that class can still require Python methods.
            if name == "latex" and len(args) == 1 and record["args"][0].get("t") == "FnClass":
                cls = args[0]
                if (isinstance(cls, type) and issubclass(cls, sympy.Function)
                        and str(cls) == cls.__name__ and not hasattr(sympy, cls.__name__)):
                    record["args"][0].pop("unsupportedClass", None)
            owner = getattr(function, "__self__", None)
            if not name.startswith(".") and isinstance(owner, sympy.MatrixBase):
                record["boundMatrix"] = extract.ser(owner)
            # a call made under `with evaluate(False)` builds its result unevaluated
            if not sympy.core.parameters.global_parameters.evaluate and name in ("Max", "Min", ".__add__", ".__sub__", "parse_latex_lark"):
                record["globalEvaluate"] = False
            matrix_nfloat = (name == "nfloat" and site is not None
                             and (self.module, self.sites[site]["line"]) in MATRIX_NFLOAT_SITES)
            if (matrix_nfloat or self.runtime_test or name in ("classof", "srepr")
                    or (name == "MutableDenseMatrix" and site is not None and self.sites[site].get("identity"))):
                for arg, tree in zip(args, record["args"]):
                    if tree["t"] == "Matrix":
                        tree["matrixClass"] = type(arg).__name__
            if name == "srepr":
                # srepr shows what the corpus trees leave out: the index of a Dummy and an explicit commutative=True
                for arg, tree in zip(args, record["args"]):
                    if isinstance(arg, sympy.Dummy):
                        tree["dummyIndex"] = str(arg.dummy_index)
                    if isinstance(arg, sympy.Symbol) and arg._assumptions_orig.get("commutative") is True:
                        tree["assume"] = {**tree["assume"], "commutative": True}
            if name.startswith("."):
                record["self"] = extract.ser(receiver)
                if self.runtime_test and record["self"]["t"] in ("PlotLineSeries", "PlotSurfaceSeries"):
                    numpy = sys.modules.get("numpy")
                    for axis in ("tx", "ty", "tz", "tp"):
                        transform = getattr(receiver, "_" + axis, None)
                        if transform is None:
                            continue
                        if numpy is not None and transform is numpy.rad2deg:
                            record["self"]["options"][axis] = {"t": "RadiansToDegrees"}
                        else:
                            return {"reason": "python-runtime-api", "detail": "unported sampling transform " + axis}
                if self.runtime_test and isinstance(receiver, sympy.core.function.AppliedUndef):
                    if any(getattr(type(f), "_imp_", None) for f in receiver.atoms(sympy.core.function.AppliedUndef)):
                        return {"reason": "python-runtime-api", "detail": "implemented function requires its Python callback"}
                    if receiver.nargs != sympy.S.Naturals0:
                        record["self"]["nargs"] = sorted(map(int, receiver.nargs))
                if self.runtime_test and record["self"]["t"] == "Matrix":
                    record["self"]["matrixClass"] = type(receiver).__name__
            if self.category == "core" and name == ".diff" and isinstance(receiver, sympy.core.function.AppliedUndef):
                if callable(receiver.func._kwargs.get("fdiff")):
                    variables = [sympy.Dummy(f"arg{index}") for index in range(len(receiver.args))]
                    formal = receiver.func(*variables)
                    record["functionPartials"] = [extract.ser(sympy.Lambda(variables, formal.fdiff(index + 1)))
                                                  for index in range(len(variables))]
            if self.category == "core" and name == ".make_args":
                from sympy.core.operations import LatticeOp
                if isinstance(receiver, type) and issubclass(receiver, LatticeOp):
                    record["latticeOperation"] = [extract.ser(receiver.identity), extract.ser(receiver.zero)]
            if self.category == "core" and name == ".random":
                from sympy.core.random import rng
                _, state, gaussian = rng.getstate()
                record["randomState"] = {"words": state[:-1], "index": state[-1]}
                if gaussian is not None:
                    record["randomState"]["gaussian"] = gaussian
            if self.category == "core" and name == ".__getitem__" and isinstance(receiver, defaultdict) and receiver.default_factory is int:
                record["zeroDefault"] = True
            if self.category == "core" and name == ".__truediv__":
                from sympy.core.numbers import _errdict
                if _errdict["divide"]:
                    record["divideError"] = True
            if self.category == "polys":
                from sympy.polys.numberfields.modules import Submodule
                from sympy.printing.lambdarepr import IntervalPrinter
                if name in ("gf_irreducible_p", "gf_factor", "gf_factor_sqf", "groebner") and "method" not in kwargs:
                    from sympy.polys.polyconfig import query
                    setting = {"gf_irreducible_p": "GF_IRRED_METHOD", "groebner": "GROEBNER"}.get(name, "GF_FACTOR_METHOD")
                    record["polyReplay"] = {"method": query(setting)}
                elif name == ".args" and isinstance(receiver, sympy.AlgebraicNumber):
                    record["polyReplay"] = {"originalCoeffs": [extract.ser(c) for c in receiver.args[1]]}
                elif name == ".doprint" and isinstance(receiver, IntervalPrinter):
                    record["polyReplay"] = {"intervalPrinter": True}
                elif name == ".discard_before" and isinstance(receiver, Submodule):
                    record["polyReplay"] = {"computedTable": receiver._mult_tab is not None}
                elif name == ".mult_tab" and isinstance(receiver, Submodule):
                    for call, _, value, _ in self.bindings.values():
                        if value() is receiver and call.get("fn") == ".discard_before":
                            record["polyReplay"] = {"submoduleDiscard": {"original": call["self"],
                                "index": int(call["args"][0]["p"]), "computedTable": call["polyReplay"]["computedTable"]}}
                            break
            state = extract.tensor_state((receiver, args, kwargs))
            if state:
                record["tensorData"] = state
            reason = custom_reason(record)
            if reason and origin is not None:
                return {"reason": "not-exported-api", "detail": origin}
            if reason:
                record["exclusion"] = reason
            from sympy.assumptions import global_assumptions
            if global_assumptions:
                record["assume"] = [extract.ser(a) for a in sorted(global_assumptions, key=str)]
            # Shared serializer constructors can include mutable Python lists.
            snapshot = {**json_numbers(copy.deepcopy(record)), '_dummyIds': extract.DUMMY_IDS.copy()}
            if numeric_check is not None:
                snapshot["_numericCheck"] = functools.partial(numeric_observer, numeric_check, origin)
            return snapshot
        except (extract.Timeout, TestDeadline):
            raise
        except extract.PythonRuntime:
            if origin is not None:
                return {"reason": "not-exported-api", "detail": origin}
            return {"reason": "python-runtime-api", "detail": "runtime-operand"}
        except extract.Unsupported as error:
            if origin is not None:
                return {"reason": "not-exported-api", "detail": origin}
            if str(error).startswith("Python test class "):
                return {"reason": str(error)}
            return {"reason": "unserializable-input", "detail": str(error)[:120]}
        except Exception as error:
            return {"reason": "serialization-error", "detail": type(error).__name__ + ":" + name}
        finally:
            if token is not None:
                extract.FIXTURE_ENCODER.reset(token)

    def prepare(self, site, name, receiver, function, args, kwargs, tables=()):
        """Observe a one-pass argument only as its documented consumer requests each item."""
        if function is sympy.lambdify:
            args, kwargs = named_lambdify_modules(args, kwargs)
            cse = args[6] if len(args) > 6 else kwargs.get("cse")
            if callable(cse):
                return {"reason": "python-runtime-api", "detail":
                        "lambdify CSE invokes a Python callable to choose temporaries and transformed expressions"}, args, kwargs
        serialized = [None if i in tables else a for i, a in enumerate(args)]
        snapshot = lambda a, kw: self.snapshot(site, name, receiver, a, kw, function=function)
        slot = iterator_slot(function, args, kwargs)
        if slot is None:
            return snapshot(serialized, kwargs), args, kwargs
        kw = dict(kwargs)
        if isinstance(slot, int):
            source = serialized[slot]
            serialized[slot] = []
        else:
            source = kw[slot]
            kw[slot] = []
        if type(source).__module__ not in ("builtins", "itertools"):
            return snapshot(args, kwargs), args, kwargs
        complete = snapshot(serialized, kw)
        if "reason" in complete:
            return complete, args, kwargs
        record = {"reason": "stateful-iterator-input", "detail": "partially-consumed:" + name}
        target = complete["args"][slot] if isinstance(slot, int) else complete["kwargs"][slot]

        from sympy.logic.algorithms.dpll import find_unit_clause_int_repr
        # these functions draw a prefix of an iterator that can be infinite (numbered_symbols)
        partial = any(function is f for f in (sympy.utilities.iterables.take, find_unit_clause_int_repr,
                                              sympy.linsolve, sympy.apart_list))
        if partial or function is sympy.utilities.iterables.uniq:
            target.clear()
            target.update(t="Iterator", items=[])
        mutable = []

        def finish():
            for item, before in mutable:
                after = []
                if not append_iterator_item(complete, after, item) or after[0] != before:
                    record["detail"] = "changed-iterator-item:" + name
                    return
            record.clear()
            record.update(complete)

        if partial:
            # These eager functions can return before requesting StopIteration.
            target["prefix"] = True
            record["_finishIterator"] = finish

        def observed():
            for item in source:
                if not append_iterator_item(complete, target["items"], item):
                    record.pop("_finishIterator", None)
                    record["detail"] = "unrecordable-item:" + name
                    yield item
                    yield from source
                    return
                if not isinstance(item, (sympy.Basic, int, float, complex, str, bytes, type(None))):
                    mutable.append((item, target["items"][-1]))
                yield item
            target.pop("prefix", None)
            record.pop("_finishIterator", None)
            finish()

        actual = list(args)
        if isinstance(slot, int):
            actual[slot] = observed()
        else:
            kw[slot] = observed()
        return record, actual, kw

    def invoke(self, site, name, receiver, function, args, kwargs, *, attribute_read=False):
        if site is not None and name in IDENTITY_OF_STATE:
            self.state_receivers[site] = held(receiver)
        if site is not None and self.sites[site].get("identity"):
            # Keep a reference into the actual call, including a direct Basic operand.
            # Structural equality would lose the idempotence/aliasing requirement.
            inputs = {}
            for root, obj in [("self", receiver), *enumerate(args)]:
                if isinstance(obj, (sympy.Basic, sympy.MatrixBase)):
                    inputs[id(obj)] = (obj, [root])
                    for index, arg in enumerate(obj.args if isinstance(obj, sympy.Basic) else ()):
                        inputs.setdefault(id(arg), (arg, [root, index]))
            self.identity_inputs[site] = inputs
        # A symbolic probe of a local Python callback can take a different
        # branch or mutate its closure. Marked tests must retain its behavior.
        args, tables = (args, {}) if self.marked else tabulated(args)
        record, args, kwargs = self.prepare(site, name, receiver, function, args, kwargs, tables)
        self.pending[site] = record
        try:
            numeric_check = record.pop("_numericCheck", None)
            with numeric_check(record) if numeric_check else contextlib.nullcontext():
                result = function(*args, **kwargs)
            if finish := record.pop("_finishIterator", None):
                finish()
            self.bind_mutated(function, record, args)
            if tables and "reason" not in record:
                self.pending[site] = fill_tables(record, tables)
            if site in self.printers:
                self.pending[site]["capturedPrinter"] = self.printers.pop(site)
            if (record.get("fn") == "lambdify" or function is sympy.lambdify) and callable(result):
                self.lambdified.append((result, record, args))
            return result
        except (extract.Timeout, TestDeadline):
            raise
        except BaseException as error:
            expected = self.exceptions.pop(site, None)
            if expected is not None and isinstance(error, expected):
                if isinstance(expected, tuple):
                    expected = type(error)
                if attribute_read and isinstance(error, AttributeError) and isinstance(receiver, sympy.MatrixBase):
                    record["attributeRead"] = True
                self.finish(site, record, "is", None, raises=expected.__name__)
            else:
                self.omit(site, "reference-exception", type(error).__name__ + ": " + exception_summary(error))
            self.pending.pop(site, None)
            raise

    def sampling_record(self, receiver):
        """The public get_data call of a series as it stands before sampling."""
        try:
            record = {"self": extract.ser(receiver), "fn": ".get_data", "args": [], "kwargs": {}}
        except (extract.Unsupported, extract.PythonRuntime, TypeError, ValueError) as error:
            return {"reason": "unserializable-input", "detail": "series input of Python type " + str(error)}
        if record["self"].get("t") not in ("PlotLineSeries", "PlotSurfaceSeries"):
            return {"reason": "unserializable-input", "detail": "unported series " + type(receiver).__name__}
        if getattr(receiver, "modules", None) is not None:
            return {"reason": "not-exported-api", "detail": f"series evaluation with modules={receiver.modules!r} is not in the port"}
        numpy = sys.modules.get("numpy")
        for axis in ("tx", "ty", "tz", "tp"):
            transform = getattr(receiver, "_" + axis, None)
            if transform is None:
                continue
            if numpy is not None and transform is numpy.rad2deg:
                record["self"]["options"][axis] = {"t": "RadiansToDegrees"}
            else:
                return {"reason": "python-runtime-api", "detail": "sampling transform " + axis + " is a Python callable other than numpy.rad2deg"}
        return record

    def sample(self, receiver, get_data):
        """Remember which series and sampling state produced each array that get_data returns."""
        record = self.sampling_record(receiver)
        result = get_data()
        self.sampled_series[id(receiver)] = record
        self.sampled[id(result)] = (result, record, ())
        for index, item in enumerate(result if isinstance(result, (tuple, list)) else ()):
            self.sampled[id(item)] = (item, record, (index,))
        return result

    def capture_printer(self, site, receiver, name):
        def printed(*args, **kw):
            self.printers[site] = {"self": extract.ser(receiver), "fn": "." + name,
                                   "args": [extract.ser(a) for a in args], "kwargs": {k: extract.ser(v) for k, v in kw.items()}}
            return getattr(receiver, name)(*args, **kw)
        return printed

    def function(self, site, function):
        name = getattr(function, "__name__", "")
        if isinstance(function, sympy.core.function.UndefinedFunction):
            # f(x) of f = Function('f') applies the public function class
            return lambda *args, **kw: self.invoke(site, ".__call__", function, function, args, kw)
        if not name and sympy_object(function):
            return lambda *args, **kw: self.invoke(site, ".__call__", function, function, args, kw)
        vector, call = closure_vector(function)
        if vector is not None:
            return lambda *args, **kw: self.invoke(site, name, None, call, (*args, vector), kw)
        return lambda *args, **kw: self.invoke(site, name, None, function, args, kw)

    def method(self, site, receiver, name):
        try:
            function = getattr(receiver, name)
        except AttributeError as error:
            expected = self.exceptions.pop(site, None)
            if expected and isinstance(error, expected):
                if isinstance(receiver, sympy.Basic) or receiver is sympy.Q:
                    record = self.snapshot(site, "." + name, receiver, [], {})
                    self.finish(site, record, "is", None, memberLookup=True,
                                raises=(type(error) if isinstance(expected, tuple) else expected).__name__)
                else:
                    self.omit(site, "python-runtime-api", "missing-method:" + type(receiver).__name__ + "." + name)
            raise
        if isinstance(receiver, types.ModuleType):
            return self.function(site, function)
        return lambda *args, **kw: self.invoke(site, "." + name, receiver, function, args, kw)

    def coset_mutation(self, label, table, method):
        record = self.binding_record(label, table)
        result = getattr(table, method)()
        if record.get("fn") in ("coset_enumeration_r", "coset_enumeration_c"):
            self.bind(label, {**record, "cosetSteps": [*record.get("cosetSteps", []), method]}, table)
        return result

    def in_place(self, function, names):
        """Remember the argument names of a call of an in-place dense matrix function."""
        if getattr(function, "__module__", None) == IN_PLACE_MODULE:
            self.in_place_calls[id(function)] = (function, names)
        return function

    def bind_mutated(self, function, record, args):
        """Bind each named argument of an in-place call to that call, read back from the argument after it."""
        entry = self.in_place_calls.pop(id(function), None)
        if entry is None or entry[0] is not function:
            return
        for index, (name, value) in enumerate(zip(entry[1], args)):
            if name is None or isinstance(value, sympy.Basic):
                continue
            plain = "reason" in record or any(key in record for key in ("pick", "post", "resultOperations"))
            self.bind(name, record if plain else {**record, "mutatedArgument": index}, value)

    def iterated(self, names, label, value):
        """The items of a loop over a measured call's list, tuple or iterator, each bound to the call and its position."""
        binding = self.bindings.get(label)
        record = self.binding_record(label, value) if binding is not None else {"reason": "non-call-expression"}
        if ("reason" in record or any(key in record for key in ("pick", "post", "resultOperations", "iteratorItem", "mutatedArgument"))
                or not (type(value) in (list, tuple) or inspect.isgenerator(value)
                        and inspect.getgeneratorstate(value) == inspect.GEN_CREATED)):
            yield from value
            return
        for position, item in enumerate(value):
            if not isinstance(names, str):
                self.unbind(names, item)
            self.bind(names, {**record, "iteratorItem": position, "_loopItem": True}, item)
            yield item

    def argument_mutation(self, name, receiver, method):
        """A method of a polynomial option that completes the options dict it is given: the dict is its result."""
        function = getattr(receiver, method)
        if not (isinstance(receiver, type) and issubclass(receiver, sympy.polys.polyoptions.Option)):
            return function

        def call(options):
            record, _, _ = self.prepare(None, "." + method, receiver, function, (options,), {})
            result = function(options)
            self.bind(name, record if "reason" in record else {**record, "mutatedArgument": 0}, options)
            return result
        return call

    def mutating_call(self, function):
        """A call statement of an in-place function: its result is unused, its arguments are rebound."""
        name = getattr(function, "__name__", "")
        return lambda *args, **kw: self.bound_call((), name, None, function, args, kw)

    def mutation_step(self, name, receiver, fn, args, kwargs):
        """The fingerprint of a bound value before an in-place operation, and (binding record, operation) to replay."""
        before = fingerprint(receiver)
        record = self.binding_record(name, receiver)
        public = isinstance(receiver, (sympy.Basic, sympy.MatrixBase)) or type(receiver).__module__.startswith("sympy.")
        if "reason" in record:
            # the binding already has no replay: its reason stays the reason of later assertions
            return before, (record, None, None)
        if record.get("exclusion") or not public or contains_iterator((args, kwargs)) or extract.large_sparse_array(receiver):
            # (a large sparse array is compared by its own __eq__, see compare)
            return before, None
        try:
            extract.DUMMY_IDS.clear()
            extract.DUMMY_IDS.update(record.get("_dummyIds", {}))
            step = {"fn": fn, "args": [extract.ser(a) for a in args],
                    "kwargs": {key: extract.ser(v) for key, v in kwargs.items()}, "inPlace": True}
            if custom_reason(step) or self.marked and marked_callback_issue((args, kwargs)):
                return before, None
            return before, (record, json_numbers(step), extract.DUMMY_IDS.copy())
        except (extract.Timeout, TestDeadline):
            raise
        except Exception:
            return before, None

    def record_mutation(self, name, receiver, before, prepared):
        """Append a replayable in-place operation to the binding of a value it changed."""
        if fingerprint(receiver) == before or prepared is None:
            # unchanged: the binding stays valid; unrecordable: the binding reports a changed value
            return
        record, step, dummies = prepared
        if step is None:
            if record.get("detail") not in ("unbound-name", "reassigned-name", "changed-value"):
                self.bind(name, record, receiver)
            return
        record = dict(record)
        for key in ("pick", "post", "brackets", "textOperands"):
            if key in record:
                step[key] = record.pop(key)
        record["resultOperations"] = [*record.get("resultOperations", []), step]
        record["_dummyIds"] = dummies
        self.bind(name, record, receiver)

    def mutation_method(self, name, receiver, method):
        function = getattr(receiver, method)

        def call(*args, **kwargs):
            before, prepared = self.mutation_step(name, receiver, "." + method, args, kwargs)
            result = function(*args, **kwargs)
            self.record_mutation(name, receiver, before, prepared)
            return result
        return call

    def mutation_setitem(self, name, receiver, key, value):
        before, prepared = self.mutation_step(name, receiver, ".__setitem__", (key, value), {})
        receiver[key] = value
        self.record_mutation(name, receiver, before, prepared)

    def next_item(self, site, builtin, name, iterator):
        """next(e) of an iterator produced by a measured call: that call and the position of the item."""
        if builtin is not builtins.next:
            if site is not None:
                self.pending[site] = {"reason": "non-call-expression", "detail": "shadowed-builtin"}
            return builtin(iterator)
        fresh = inspect.isgenerator(iterator) and inspect.getgeneratorstate(iterator) == inspect.GEN_CREATED
        position, current = None, False
        if name is None:
            record = self.pending.get(site, {"reason": "stateful-iterator-input", "detail": "builtin:next"})
            position = 0 if fresh or isinstance(iterator, Iterator) else None
        else:
            record = self.binding_record(name, iterator)
            current = record.get("detail") not in ("unbound-name", "reassigned-name", "changed-value")
            entry = self.iterator_positions.get(id(iterator))
            position = entry[1] if entry and entry[0]() is iterator else 0 if fresh else None
        if "reason" in record and record.get("detail") != "unbound-name":
            pass
        elif not isinstance(iterator, Iterator):
            record = {"reason": "stateful-iterator-input", "detail": "next of a non-iterator"}
        elif "reason" in record:
            record = {"reason": "stateful-iterator-input", "detail": "builtin:next"}
        elif position is None:
            record = {"reason": "stateful-iterator-input", "detail": "iterator-position"}
        elif "reason" not in record and any(key in record for key in ("pick", "post", "resultOperations", "mutatedArgument", "iteratorItem")):
            record = {"reason": "stateful-iterator-input", "detail": "next item of a projected result"}
        elif "reason" not in record:
            record = {**record, "iteratorItem": position}
        if site is not None:
            self.pending[site] = record
        try:
            return next(iterator)
        except (extract.Timeout, TestDeadline):
            raise
        except BaseException as error:
            expected = self.exceptions.pop(site, None) if site is not None else None
            if expected is not None and isinstance(error, expected):
                self.finish(site, record, "is", None, raises=(type(error) if isinstance(expected, tuple) else expected).__name__)
            elif site is not None:
                self.omit(site, "reference-exception", type(error).__name__ + ": " + exception_summary(error))
            if site is not None:
                self.pending.pop(site, None)
            raise
        finally:
            if position is not None:
                self.iterator_positions[id(iterator)] = (held(iterator), position + 1)
            if name is not None and current and (binding := self.bindings.get(name)) and binding[2]() is iterator:
                # drawing an item is the only change to the bound iterator: its binding stays current
                self.bindings[name] = (*binding[:3], fingerprint(iterator))

    def synthetic(self, site, name, receiver, *args):
        review = self.review.get(self.sites[site]["line"])
        if review and review[0].endswith("OnlyMatrix"):
            for label, (record, _, previous, _) in self.bindings.items():
                if previous() is receiver and record.get("fn") in (".columnspace", ".rowspace", ".nullspace", ".vec"):
                    call = self.binding_record(label, receiver)
                    if "reason" not in call and name == "__getitem__" and len(args) == 1 and type(args[0]) is int:
                        self.pending[site] = {**call, "pick": args[0]}
                        return receiver[args[0]]
                    if "reason" not in call and name == "cols":
                        self.pending[site] = {**call, "post": "matrix-cols"}
                        return receiver.cols
        function = (lambda *a: OPS[name](receiver, *a)) if name in OPS else (lambda: getattr(receiver, name))
        if self.test == "test_coset_enumeration" and name == "table":
            for label in ("C_r", "C_c"):
                record = self.binding_record(label, receiver)
                if record.get("fn") in ("coset_enumeration_r", "coset_enumeration_c"):
                    self.pending[site] = {**record, "cosetResult": "table"}
                    return function()
            self.pending[site] = {"reason": "unserializable-input", "detail": "missing coset enumeration state"}
            return function()
        names = self.sites[site].get("bound_names") if site is not None else None
        if names and len(args) == 1 and all(isinstance(x, (int, float, sympy.Number, PythonMPQ)) for x in (receiver, args[0])):
            if any(name in self.bindings and self.bindings[name][0].get("fn") == ".random_point"
                   for name in self.sites[site]["coordinate_owners"]):
                self.pending[site] = self.coordinate_bound(site, name, receiver, args[0])
                return function(*args)
            for index, label in enumerate(names):
                if label is None:
                    continue
                value, bound = (receiver, args[0]) if index == 0 else (args[0], receiver)
                record = self.binding_record(label, value)
                if "reason" not in record:
                    reverse = {"__lt__": "__gt__", "__le__": "__ge__", "__gt__": "__lt__", "__ge__": "__le__"}
                    self.pending[site] = {**record, "orderRelation": name if index == 0 else reverse[name],
                                          "orderBound": extract.ser(bound)}
                    return function(*args)
        return self.invoke(site, "." + name, receiver, function, args, {}, attribute_read=name not in OPS)

    def coordinate_bound(self, site, name, left, right):
        """p1.x <= p.x of p = s.random_point(): the coordinate of the port's own draw on the same entity, bounded
        by the other operand. The bound holds for every point of the entity, so it verifies any draw."""
        reverse = {"__lt__": "__gt__", "__le__": "__ge__", "__gt__": "__lt__", "__ge__": "__le__"}
        omitted = {"reason": "unsupported-assertion", "detail": COORDINATE_BOUNDS}
        for index, side in enumerate(self.sites[site].get("coordinate_sides") or ()):
            if side is None or side[0] not in self.bindings:
                continue
            owner, attribute = side
            point = self.bindings[owner][2]()
            value, bound = (left, right) if index == 0 else (right, left)
            record = self.binding_record(owner, point)
            if record.get("fn") != ".random_point" or getattr(point, attribute, None) is not value:
                continue
            other = self.sites[site]["coordinate_sides"][1 - index]
            # the other operand is a value the test built, not a second draw
            if (other is not None and other[0] in self.bindings
                    and self.bindings[other[0]][0].get("fn") == ".random_point" or "reason" in record
                    or any(key in record for key in ("post", "pick", "resultOperations", "iteratorItem"))):
                return omitted
            step = {"fn": "." + attribute, "args": [], "kwargs": {}}
            return {**record, "resultOperations": [step], "orderRelation": name if index == 0 else reverse[name],
                    "orderBound": extract.ser(bound)}
        return omitted

    def finish(self, site, record, op, expected, **extra):
        if "reason" in record:
            self.omit(site, record["reason"], record.get("detail"))
            return
        if excluded := EXCLUDED.get((self.module, self.sites[site]["line"])):
            self.omit(site, *excluded)
            return
        if record.get("exclusion") and (self.marked or runtime_groups().get((self.module, self.sites[site]["line"])) or self.sites[site].get("chain_link") or self.sites[site].get("direct_raises")):
            self.omit(site, "unserializable-input", record["exclusion"])
            return
        if (type(expected).__module__ or "").startswith(("_pytest.", "pytest")):
            if (record.get("_coordinates") and op == "==" and type(expected).__name__ == "ApproxSequenceLike"
                    and expected.rel is None and expected.abs is None and not expected.nan_ok):
                case = {k: v for k, v in record.items() if k != "_coordinates"}
                self.finish(site, {**case, "coordinateReference": [float(x) for x in expected.expected]}, "==", True)
                return
            # pytest.approx(...): an approximate comparison helper of the test runner
            self.omit(site, "test-utility")
            return
        if self.test == "test_known_facts_consistent" and self.module == "sympy.assumptions.tests.test_query":
            if record["fn"] == "get_all_known_facts":
                clauses = [" ".join(sorted(("!" if lit.is_Not else "") + str(lit.arg) for lit in clause))
                           for clause in expected]
                expected = "\n".join(sorted(clauses))
            elif record["fn"] == "get_known_facts_dict":
                rows = [[str(k), sorted(map(str, implied)), sorted(map(str, rejected))]
                        for k, (implied, rejected) in expected.items()]
                expected = json.dumps(sorted(rows), separators=(",", ":"))
        if (self.module == "sympy.solvers.diophantine.tests.test_diophantine" and op in ("==", "!=")
                and type(expected) is set and not any(key in record for key in ("post", "pick", "resultOperations"))):
            # a solution set (a Python set, or DiophantineSolutionSet, a set subclass) equals a set literal whatever
            # the hash order of its printed items: Python's set() of the result is compared
            record = {**record, "post": "set"}
        if record.get("fn") == "test_unify" and op in ("==", "!=") and record.get("post") in ("list", "tuple"):
            # Variable and Compound have no stable repr: list(unify(...)) == expected compares the generated
            # substitutions with the expected terms (sympy-checks unifyResultsEqual)
            try:
                operand = {"t": "UnifyTerm", "term": unify_term(expected)}
            except extract.Unsupported as error:
                self.omit(site, "unserializable-result", str(error))
                return
            record = {k: v for k, v in record.items() if k != "post"}
            record["resultOperations"] = [{"fn": "unify_results_equal", "args": [operand], "kwargs": {}}]
            op, expected = "==", op == "=="
        if (self.category == "geometry" and op == "==" and isinstance(expected, sympy.Polygon)
                and not any(key in record for key in ("post", "pick", "resultOperations"))):
            # Polygon.__eq__ compares the vertices up to rotation and direction, which the printed vertices do
            # not show: the case is the public Polygon.equals of the result and the expected polygon
            try:
                operand = json_numbers(extract.ser(expected))
            except (extract.Unsupported, extract.PythonRuntime) as error:
                self.omit(site, "unserializable-result", "the expected polygon: " + str(error)[:80])
                return
            record = {**record, "resultOperations": [{"fn": ".equals", "args": [operand], "kwargs": {}}]}
            expected = True
        review = self.review.get(self.sites[site]["line"])
        if review and review[2] and review[0].endswith("OnlyMatrix") and op in ("==", "!="):
            expected = matrix_operand(expected)
        if isinstance(expected, (int, sympy.Integer)) and not isinstance(expected, bool):
            text = extract.integer_string(expected)
        elif type(expected) is tuple and all(type(x) is int for x in expected):
            text = "(" + ", ".join(map(extract.integer_string, expected)) + ("," if len(expected) == 1 else "") + ")"
        elif extract.large_sparse_array(expected):
            record = {**record, "sparseExpected": extract.ser(expected)}
            text = f"{type(expected).__name__}({dict(expected._sparse_array)}, {tuple(expected.shape)})"
        else:
            try:
                if sympy.core.parameters.global_parameters.evaluate:
                    text = str(expected)
                else:
                    with sympy.evaluate(True):
                        text = str(expected)
            except RecursionError:
                self.omit(site, "unserializable-result", "recursive SymPy printer")
                return
        # Like extract_doctest.py: strings are compared as text, all other values by
        # their str form. Monomials in tuples need str instead of address repr.
        from sympy.polys.monomials import Monomial
        if isinstance(expected, tuple) and any(isinstance(x, Monomial) for x in expected):
            text = "(" + ", ".join(str(x) for x in expected) + ")"
        if re.search(r"<[^<>\n]*\bat 0x[0-9a-fA-F]+>", text):
            from sympy.combinatorics.subsets import Subset
            from sympy.ntheory.ecm import Point
            if op in ("==", "!=") and type(expected) in (Subset, Point):
                try:
                    operand = json_numbers(extract.ser(expected))
                except extract.Unsupported as error:
                    self.omit(site, "unstable-result-representation", str(error))
                    return
                if reason := record.get("exclusion") or custom_reason(operand):
                    self.omit(site, "unserializable-input", reason)
                    return
                extra["comparisonTree"] = operand
                if type(expected) is Subset:
                    text = f"Subset({expected.subset!r}, {expected.superset!r})"
                else:
                    text = f"Point({expected.x_cord}, {expected.z_cord}, {expected.a_24}, {expected.mod})"
            if re.search(r"<[^<>\n]*\bat 0x[0-9a-fA-F]+>", text):
                self.omit(site, "unstable-result-representation", type(expected).__name__)
                return
        if re.search(r"\bat 0x[0-9a-fA-F]+>", text):
            # <...test_x.<locals>.Bar object at 0x...>: the default repr of an object of a class the test defines
            sympified = None
            if self.category == "matrices" and op == "==" and hasattr(expected, "_sympy_"):
                with contextlib.suppress(Exception):
                    sympified = sympy.sympify(expected)
            if not isinstance(sympified, sympy.MatrixBase):
                self.omit(site, "unstable-result-representation", "default repr of the test-defined object " + type(expected).__qualname__)
                return
            # compared through its _sympy_ matrix (expectedOperand below); the address is not part of the text
            text = re.sub(r" at 0x[0-9a-fA-F]+>", ">", text)
        case = {**self.metadata(site), **{k: v for k, v in record.items() if k not in ("_dummyIds", "_loopItem")},
                "expected": text, "op": op, **extra}
        if record.get("self", {}).get("t") == "SingletonRegistry" and op in ("==", "!="):
            if type(expected) is bool:
                case["expectedOperand"] = {"t": "Js", "v": expected}
            elif isinstance(expected, sympy.logic.boolalg.BooleanAtom):
                case["expectedOperand"] = {"t": "BooleanAtom", "v": bool(expected)}
        if self.category == "matrices":
            from sympy.matrices.common import _MinimalMatrix
            if op == "!=" and record["fn"] == ".identity":
                case["expectedOperand"] = extract.ser(expected)
            elif op == "==" and isinstance(expected, _MinimalMatrix):
                case["expectedOperand"] = extract.ser(sympy.Matrix(expected.rows, expected.cols, list(expected)))
            elif op == "==" and ".tests." in type(expected).__module__ and hasattr(expected, "_sympy_"):
                converted = sympy.sympify(expected)
                if isinstance(converted, sympy.MatrixBase):
                    case["expectedOperand"] = {"t": "SympifiableMatrix", "value": extract.ser(converted)}
        if op == "!=" and self.category == "tensor" and isinstance(expected, (sympy.Idx, sympy.Indexed, sympy.IndexedBase, sympy.tensor.tensor.TensorHead)):
            case["comparisonTree"] = extract.ser(expected)
        if op == "!=" and self.category == "polys":
            try:
                comparison = extract.ser(expected)
                if comparison["t"] == "AGCASubModule" and hasattr(expected, "order"):
                    comparison["componentOrder"] = str(expected.order.args[1][0])
                case["comparisonTree"] = comparison
            except (extract.Unsupported, extract.PythonRuntime):
                pass
        # two random symbols of the same name print alike: the right-hand side is kept as a tree
        if op == "!=" and self.category == "stats" and isinstance(expected, sympy.stats.rv.RandomSymbol):
            case["comparisonTree"] = extract.ser(expected)
        if op == "!=" and self.category == "concrete" and isinstance(expected, (sympy.Sum, sympy.Product, sympy.Integral)):
            case["comparisonTree"] = extract.ser(expected)
        # symbols that differ only in their assumptions print alike in a geometric entity as well
        if op == "!=" and self.category == "geometry" and isinstance(expected, sympy.geometry.entity.GeometryEntity):
            case["comparisonTree"] = extract.ser(expected)
        if ported_function_case(case):
            case.pop("exclusion", None)
        if isinstance(expected, str):
            case["text"] = True
        if op in ("==", "!=") and isinstance(expected, sympy.core.logic.Logic):
            # a fact-logic term prints its arguments in the order of their Python hashes
            case["expectedOperand"] = extract.ser(expected)
        if self.category == "core" and op == "!=" and case.get("post") is None and not contains_iterator(expected):
            # Preserve the compared value when two objects print alike.
            prior = extract.DUMMY_IDS.copy()
            extract.DUMMY_IDS.clear()
            extract.DUMMY_IDS.update(record.get("_dummyIds", {}))
            try:
                operand = extract.ser(expected)
            except extract.Unsupported:
                operand = None
            finally:
                extract.DUMMY_IDS.clear()
                extract.DUMMY_IDS.update(prior)
            if operand is not None and operand.get("t") == "UFnClass":
                operand["assume"] = {key: value for key, value in expected._kwargs.items() if isinstance(value, bool)}
            if operand is not None and operand.get("t") in ("Float", "Rational", "Symbol", "Dummy", "Subs", "Mul", "Add", "Pow", "Fn", "UFn", "Lambda", "Str", "UFnClass"):
                case["expectedOperand"] = json_numbers(operand)
        if self.slow:
            case["slow"] = True
        if self.xfail:
            case["xfail"] = True
        self.events.append((site, case))

    def check(self, site, op, lhs, rhs):
        return self.compare(site, op, self.pending.pop(site), lhs, rhs)

    def identity_item(self, site, collection, index):
        return collection[index], {**self.pending.pop(site), "pick": index}

    def check_items(self, site, op, left, right):
        from sympy.combinatorics.free_groups import FreeGroup
        lhs, first = left
        rhs, second = right
        if type(lhs) is not FreeGroup or type(rhs) is not FreeGroup:
            return self.compare(site, op, first, lhs, rhs)
        result = OPERATORS[op](lhs, rhs)
        if not result:
            self.omit(site, "reference-assertion-failed")
        elif reason := next((r for r in (first, second) if "reason" in r or "exclusion" in r), None):
            self.omit(site, reason.get("reason", "unserializable-input"), reason.get("detail") or reason.get("exclusion"))
        else:
            self.finish(site, first, op, rhs, identityCall={k: v for k, v in second.items() if k != "_dummyIds"})
        return result

    def check_identity_reversed(self, site, op, expected, actual):
        return self.check(site, op, actual, expected)

    def check_reversed(self, site, expected, actual, op="=="):
        result = OPERATORS[op](expected, actual)
        record = self.pending.pop(site)
        if not result and self.xfail:
            return self.failed_xfail(site, record, op, expected)
        if not result:
            self.omit(site, "reference-assertion-failed")
        else:
            self.finish(site, record, op, expected)
        return result

    def check_bound_or_reversed(self, site, op, value, measured, plain):
        """Check a bound name against the right-hand side, or the measured right-hand call against an unbound name."""
        record = self.pending[site]
        if (record.get("reason") != "non-call-expression" or record.get("detail") != "unbound-name"
                or type(value) in ARRAY_TYPES):
            # (two arrays are compared by the array's own __eq__, see compare)
            return self.check(site, op, value, plain())
        del self.pending[site]
        return self.check_reversed(site, value, measured(), op)

    def check_names(self, site, op, value, other_name, other, comparable):
        """a == b on a name: the call that produced a, else the call that produced b, else the comparison itself."""
        record = self.pending[site]
        if (other_name is not None and record.get("_loopItem") and other_name in self.bindings
                and "reason" not in (computed := self.binding_record(other_name, other))):
            # for h in G.generate(): ... assert h == h1: the loop item is the input, h1 the value computed from it
            self.pending[site] = computed
            return self.check_reversed(site, value, other, op)
        if (record.get("reason") != "non-call-expression" or record.get("detail") != "unbound-name"
                or type(value) in ARRAY_TYPES):
            return self.check(site, op, value, other)
        if other_name is not None and other_name in self.bindings:
            # b is the measured value and a the expected one: A == B with B = s.subs(a, -3)
            self.pending[site] = self.binding_record(other_name, other)
            return self.check_reversed(site, value, other, op)
        if comparable and sympy_object(value) and not isinstance(value, type) and type(value).__module__ != "builtins":
            # oo != -oo, a != b of two built expressions: SymPy's == or != of the two values
            self.pending[site] = self.snapshot(site, ".__eq__" if op == "==" else ".__ne__", value, [other], {})
            return self.compare(site, "truthy", self.pending.pop(site), OPERATORS[op](value, other), True)
        return self.check(site, op, value, other)

    def check_reversed_name(self, site, op, expected, name, actual, form):
        if name in self.bindings:
            self.pending[site] = self.binding_record(name, actual)
            return self.check_reversed(site, expected, actual, op)
        result = OPERATORS[op](expected, actual)
        self.omit(site, "non-call-expression" if result else "reference-assertion-failed", form if result else None)
        return result

    def starred_operand(self, site, value):
        if type(value) in (sympy.Complement, sympy.SymmetricDifference):
            return self.exhaust_for_raises(site, "tuple", tuple, value)
        return value

    def exhaust_for_raises(self, site, kind, builtin, value):
        try:
            return builtin(value)
        except (extract.Timeout, TestDeadline):
            raise
        except BaseException as error:
            record = self.pending.pop(site)
            expected = self.exceptions.pop(site)
            if not isinstance(error, expected):
                self.omit(site, "reference-exception", type(error).__name__ + ": " + exception_summary(error))
            elif builtin is not getattr(builtins, kind) or not (inspect.isgenerator(value) or type(value) in (sympy.Complement, sympy.SymmetricDifference)):
                self.omit(site, "python-runtime-api", "collection-conversion")
            else:
                self.finish(site, {**record, "post": kind}, "is", None,
                            raises=(type(error) if isinstance(expected, tuple) else expected).__name__)
            raise

    @contextlib.contextmanager
    def expecting(self, site, exception):
        self.exceptions[site] = exception
        try:
            yield
        except BaseException:
            if site in self.pending and site in self.exceptions:
                self.omit(site, "reference-did-not-raise")
            raise
        else:
            if site in self.exceptions:
                self.omit(site, "unsupported-raises", "exception during operand evaluation")
        finally:
            self.exceptions.pop(site, None)
            self.pending.pop(site, None)

    @contextlib.contextmanager
    def raises_context(self, site, raises, exception):
        with self.expecting(site, exception), raises(exception) as context:
            yield context

    def raises_callable(self, site, raises, exception, callback, /, *args, **kwargs):
        # SymPy's standalone helper expects a zero-argument callback. Other
        # helpers, including pytest.raises, forward arguments to the callable.
        from sympy.testing.pytest import raises as sympy_raises
        if raises is sympy_raises:
            return self.raises_lambda(site, raises, exception, lambda: callback(*args, **kwargs))
        with self.expecting(site, exception):
            return raises(exception, callback, *args, **kwargs)

    def raises_lambda(self, site, raises, exception, callback):
        with self.expecting(site, exception):
            return raises(exception, callback)

    def bind(self, names, record, value, path=()):
        """Remember which call and unpacking indices produced each assigned name."""
        if isinstance(names, str):
            index = path[0] if len(path) == 1 else list(path) if path else None
            self.bindings[names] = (record, index, held(value), fingerprint(value))
            return value
        if path and type(value) not in (list, tuple):
            # Nested unpacking can run user code that reads an earlier assignment.
            self.unbind(names, value)
            return value
        items = tuple(itertools.islice(value, len(names) + 1)) if isinstance(value, Iterator) else value
        try:
            values = list(items)
        except TypeError:
            return items
        if len(values) == len(names):
            for i, (name, item) in enumerate(zip(names, values)):
                self.bind(name, record, item, (*path, i))
        return items

    def binding_record(self, name, value):
        binding = self.bindings.get(name)
        if binding is None:
            return {"reason": "non-call-expression", "detail": "unbound-name"}
        record, index, previous, signature = binding
        if previous() is not value:
            return {"reason": "non-call-expression", "detail": "reassigned-name"}
        if signature is None or fingerprint(value) != signature:
            return {"reason": "non-call-expression", "detail": "changed-value"}
        return {**record, "pick": index} if index is not None and "reason" not in record else record

    def unbind(self, names, value):
        if isinstance(names, str):
            self.bindings.pop(names, None)
        else:
            for name in names:
                self.unbind(name, value)
        return value

    def bind_measured(self, names, value):
        return self.bind(names, self.pending.pop(None), value)

    def bind_result(self, site, name, value):
        return self.bind(name, self.pending[site], value)

    def bind_alias(self, target, source, value):
        return self.bind(target, self.binding_record(source, value), value)

    def bind_iterator(self, name, source, builtin, value):
        """it = iter(S) of a set bound to a measured call: the items of that call's set, drawn in order by next()."""
        record = self.binding_record(source, value)
        result = builtin(value)
        if builtin is not builtins.iter or not isinstance(value, sympy.Set):
            record = {"reason": "non-call-expression", "detail": "unsupported-projection"}
        elif "reason" not in record and any(key in record for key in ("pick", "post", "resultOperations", "iteratorItem",
                                                                      "mutatedArgument")):
            record = {"reason": "non-call-expression", "detail": "composed-projection"}
        # a fresh iterator: the next item drawn from it is the set's first
        self.iterator_positions[id(result)] = (held(result), 0)
        return self.bind(name, record, result)

    def bind_collection(self, name, kind, builtin, value):
        record = self.binding_record(name, value)
        result = builtin(value)
        if builtin is not getattr(builtins, kind) or record.get("post"):
            record = {"reason": "non-call-expression", "detail": "unsupported-projection"}
        elif "reason" not in record:
            record = {**record, "post": kind}
        return self.bind(name, record, result)

    def plot_result(self, site, name, plot, index, field, actual, expected):
        record = self.binding_record(name, plot)
        if record.get("fn") in ("plot", "plot_parametric", "plot3d", "plot_contour",
                                "plot3d_parametric_line", "plot3d_parametric_surface"):
            record = {**record, "fn": "plot_series_value",
                      "args": [extract.ser(record["fn"]), extract.ser(index), extract.ser(field), *record["args"]]}
        elif "reason" not in record:
            record = {"reason": "unserializable-input", "detail": "plot constructor or mutation history"}
        return self.compare(site, "==", record, actual, expected)

    def bound_result(self, site, name, value):
        record = self.binding_record(name, value)
        if self.test == "test_coset_enumeration" and name in ("index_r", "index_c"):
            binding = self.bindings.get("C_" + name[-1])
            if binding and binding[0].get("fn") in ("coset_enumeration_r", "coset_enumeration_c"):
                record = {**binding[0], "cosetResult": "index"}
        if (self.module == "sympy.algebras.tests.test_quaternion" and self.test == "test_to_euler"
                and name == "q_back" and record.get("fn") == "simplify"):
            angles = self.bindings["euler_from_q"][0]
            if angles.get("fn") == ".to_euler" and len(angles["args"]) == 1:
                record = {**angles, "fn": "quaternion_euler_round_trip", "args": [angles["self"], *angles["args"]]}
                del record["self"]
            else:
                record = {"reason": "unserializable-input", "detail": "Euler angles require their producing rotation"}
        if isinstance(value, Iterator) and not (
                inspect.isgenerator(value) and inspect.getgeneratorstate(value) == inspect.GEN_CREATED):
            record = {"reason": "stateful-iterator-input", "detail": "iterator-position"}
        if record.get("detail") == "unbound-name" and site is not None:
            self.sites[site]["unbound"] = name
        self.pending[site] = record
        return value

    def result_operation(self, site, name, function, args, kwargs):
        producer = self.pending[site]
        if "reason" not in producer:
            try:
                if issue := marked_callback_issue((args, kwargs)):
                    raise extract.Unsupported(issue)
                if contains_iterator((args, kwargs)):
                    raise extract.Unsupported("one-pass result method argument")
                extract.DUMMY_IDS.clear()
                extract.DUMMY_IDS.update(producer.get("_dummyIds", {}))
                step = {"fn": "." + name, "args": [extract.ser(a) for a in args],
                        "kwargs": {key: extract.ser(v) for key, v in kwargs.items()}}
                if reason := custom_reason(step):
                    raise extract.Unsupported(reason)
                record = producer.copy()
                for key in ("pick", "post", "brackets", "textOperands"):
                    if key in record:
                        step[key] = record.pop(key)
                record["resultOperations"] = [*record.get("resultOperations", []), json_numbers(step)]
                record["_dummyIds"] = extract.DUMMY_IDS.copy()
                self.pending[site] = record
            except (extract.Unsupported, extract.PythonRuntime) as error:
                self.pending[site] = {"reason": "unserializable-input", "detail": str(error)}
        return function(*args, **kwargs)

    def result_method(self, site, receiver, name):
        method = getattr(receiver, name)
        if self.pending[site].get("detail") == "unbound-name":
            return lambda *a, **kw: self.invoke(site, "." + name, receiver, method, a, kw)
        return lambda *a, **kw: self.result_operation(site, name, method, a, kw)

    def member_of_call(self, site, op, item_name, item, collection_name, collection):
        """ans2 in ans of two names bound to measured calls: the replay repeats both calls."""
        member, container = self.binding_record(item_name, item), self.binding_record(collection_name, collection)
        projected = ("post", "pick", "resultOperations", "iteratorItem", "mutatedArgument")
        if (type(collection) not in (list, tuple) or "reason" in member or "reason" in container
                or any(key in record for record in (member, container) for key in projected)):
            # p1 in p2 of SymPy objects, or a name no plain call produced: the container's own __contains__
            return self.check(site, op, self.synthetic(site, "__contains__", collection, item), op == "truthy")
        result = item in collection
        if bool(result) != (op == "truthy"):
            self.omit(site, "reference-assertion-failed")
        else:
            call = {key: value for key, value in container.items() if key in ("fn", "args", "kwargs", "self")}
            self.finish(site, {**member, "memberCall": call}, op, op == "truthy")
        # the assert statement tests this value: true when the membership is the asserted one
        return bool(result) == (op == "truthy")

    def max_abs_check(self, site, relation, maximum, absolute, value, classes, bound):
        """max(abs(f) for f in e.atoms(*classes)) < bound of e bound to a measured call."""
        atoms = value.atoms(*classes)
        result = (operator.lt if relation == "__lt__" else operator.le)(maximum(absolute(f) for f in atoms), bound)
        record = self.pending.get(site, {"reason": "non-call-expression", "detail": "unbound-name"})
        if maximum is not builtins.max or absolute is not builtins.abs:
            self.omit(site, "non-call-expression", "shadowed-builtin")
        elif not result:
            self.omit(site, "reference-assertion-failed")
        elif "reason" in record:
            self.omit(site, record["reason"], record.get("detail"))
        elif any(key in record for key in ("post", "pick", "resultOperations", "iteratorItem", "mutatedArgument")):
            self.omit(site, "non-call-expression", "composed-projection")
        elif not atoms or not all(isinstance(f, sympy.Number) for f in atoms):
            self.omit(site, "non-call-expression", "max-abs of no atoms or of atoms that are not numbers")
        else:
            try:
                step = {"fn": ".atoms", "args": [extract.ser(c) for c in classes], "kwargs": {}}
            except (extract.Unsupported, extract.PythonRuntime):
                self.omit(site, "unserializable-input", "atom classes")
                return bool(result)
            self.finish(site, {**record, "resultOperations": [json_numbers(step)], "post": "max-abs",
                               "orderRelation": relation, "orderBound": extract.ser(bound)}, "truthy", True)
        return bool(result)

    def iterable_result(self, site, function, value):
        """iterable(f(...)): the public iterable() applied to the result of the measured call f(...)."""
        if function is not sympy.utilities.iterables.iterable:
            self.pending[site] = {"reason": "non-call-expression", "detail": "shadowed-builtin"}
            return function(value)
        if not isinstance(value, Iterator):
            # an operand that is not a one-pass iterator is serialized as the argument of iterable()
            return self.invoke(site, "iterable", None, function, (value,), {})
        record = self.pending[site]
        if "reason" not in record and not any(key in record for key in ("post", "pick", "resultOperations")):
            self.pending[site] = {**record, "post": "iterable"}
        elif "reason" not in record:
            self.pending[site] = {"reason": "non-call-expression", "detail": "composed-projection"}
        return function(value)

    def result_attribute(self, site, receiver, name):
        if name in FLOAT_STORAGE and type(receiver) is not sympy.Float and "reason" not in self.pending[site]:
            self.pending[site] = {"reason": "private-api", "detail": f"{type(receiver).__name__}.{name}"}
        return self.result_operation(site, name, lambda: getattr(receiver, name), (), {})

    def result_operator(self, site, receiver, name, *args):
        if self.pending[site].get("detail") == "unbound-name":
            return self.synthetic(site, name, receiver, *args)
        return self.result_operation(site, name, functools.partial(OPS[name], receiver), args, {})

    def item_result(self, site, receiver, key):
        getitem = functools.partial(operator.getitem, receiver)
        return self.result_operation(site, "__getitem__", getitem, (key,), {})

    def contains_result(self, site, item, container):
        contains = functools.partial(operator.contains, container)
        return self.result_operation(site, "__contains__", contains, (item,), {})

    def project_item(self, site, collection, index):
        record = self.pending[site]
        if isinstance(collection, (tuple, list, sympy.Tuple)) and type(index) is int:
            if "reason" in record or record.get("post"):
                if record.get("post"):
                    self.pending[site] = {"reason": "unsupported-assertion", "detail": "index after " + record["post"]}
                return collection[index]
            existing = record.get("pick", [])
            path = existing if isinstance(existing, list) else [existing]
            self.pending[site] = {**record, "pick": [*path, index]}
            return collection[index]
        if type(collection) is dict and type(index) is str and "reason" not in record and not record.get("post"):
            # assumptions(1)['positive']: the entry of a measured dictionary result
            return self.item_result(site, collection, index)
        return self.synthetic(site, "__getitem__", collection, index)

    def call_item(self, site, collection, index):
        """result[i] of a method call: the item of a serializable result, else the call with the item's index."""
        try:
            extract.ser(collection)
        except (extract.Unsupported, extract.PythonRuntime):
            # A result tuple that holds a Python callable (ANP.unify's per) is replayed by the call itself.
            return self.project_item(site, collection, index)
        return self.synthetic(site, "__getitem__", collection, index)

    def member_result(self, site, value, choices):
        result = value in choices
        record = self.pending[site]
        if "reason" not in record:
            if all(isinstance(option, (sympy.Basic, sympy.MatrixBase)) and not extract.custom_class_reason(option) for option in choices):
                try:
                    operands = [json_numbers(extract.ser(option)) for option in choices]
                    if reason := custom_reason(operands):
                        raise extract.Unsupported(reason)
                    self.pending[site] = {**record, "memberChoices": operands}
                except extract.Unsupported as error:
                    self.pending[site] = {"reason": "unsupported-assertion", "detail": "membership:" + str(error)}
            else:
                self.pending[site] = {"reason": "unsupported-assertion", "detail": "membership:runtime-operand"}
        return result

    def text_membership(self, site, contains, value, container):
        record = self.pending[site]
        if ("reason" not in record and "post" not in record and type(value) is str
                and (type(container) is str if contains else all(type(s) is str for s in container))):
            self.pending[site] = {**record, "post": "contains-text" if contains else "one-of-text",
                                  "textOperands": [value] if contains else list(container)}
            return value in container
        return self.synthetic(site, "__contains__", container, value)

    def helper_check(self, site, function, position, listed, *operands):
        """Apply a test helper of HELPER_CHECKS to a measured result: the harness repeats its check.

        With `listed`, the helper's operand is a list of that one result (the step has listed=True).
        """
        origin = callable_detail(function)
        spec = HELPER_CHECKS.get(origin)
        record = self.pending[site]
        matrix_nfloat = ((self.module, self.sites[site]["line"]) in MATRIX_NFLOAT_SITES
                         and function is sympy.Basic.is_same and record.get("fn") == "nfloat"
                         and len(operands) == 2
                         and all(type(a) in (sympy.MutableDenseMatrix, sympy.ImmutableDenseMatrix) for a in operands))
        if matrix_nfloat:
            spec = (".is_same", (0,))
        if listed:
            operands = [[a] if i == position else a for i, a in enumerate(operands)]
        if spec is not None and "reason" in record and record["reason"] != "non-call-expression":
            # the measured call itself is omitted: its reason stands for the assertion
            return function(*operands)
        if spec is None or position not in spec[1] or "reason" in record or record.get("exclusion"):
            return self.function(site, function)(*operands)
        try:
            bound = inspect.signature(function).bind(*operands)
        except TypeError:
            return self.function(site, function)(*operands)
        bound.apply_defaults()
        others = []
        for index, (name, value) in enumerate(bound.arguments.items()):
            if bound.signature.parameters[name].kind is inspect.Parameter.VAR_POSITIONAL:
                others += [v for i, v in enumerate(value, index) if i != position]
            elif index != position:
                others.append(value)
        others += list(spec[2] if len(spec) > 2 else ())
        with observed_randomness(function) if origin in RANDOM_HELPER_CHECKS else contextlib.nullcontext([]) as events:
            result = function(*operands)
        try:
            extract.DUMMY_IDS.clear()
            extract.DUMMY_IDS.update(record.get("_dummyIds", {}))
            arguments = [extract.ser(a) for a in others]
            if matrix_nfloat:
                arguments[0]["matrixClass"] = type(operands[1]).__name__
            if origin in RANDOM_HELPER_CHECKS:
                arguments.append(extract.ser(tuple(events)))
            step = {"fn": spec[0], "args": arguments, "kwargs": {"listed": extract.ser(True)} if listed else {}}
            if custom_reason(step) or contains_iterator(others):
                raise extract.Unsupported("helper operand")
            checked = record.copy()
            for key in ("pick", "post", "brackets", "textOperands"):
                if key in checked:
                    step[key] = checked.pop(key)
            checked["resultOperations"] = [*checked.get("resultOperations", []), json_numbers(step)]
            checked["_dummyIds"] = extract.DUMMY_IDS.copy()
            self.pending[site] = checked
        except (extract.Unsupported, extract.PythonRuntime):
            self.pending[site] = {"reason": "not-exported-api", "detail": origin + ": an operand of the helper is not serializable"}
        return result

    def helper_comparison(self, site, function, value, expected):
        """Retain the measured producer and the operand used by the upstream comparison helper."""
        origin = callable_detail(function)
        membership = origin == "sympy.unify.tests.test_sympy.iterdicteq"
        if origin == "sympy.solvers.tests.test_solvers.test_unrad1.<locals>.check":
            # check(unrad(eq), ans) compares the result with ans up to sign, after s_check names the
            # cover's Dummy as the test's own s
            record = self.pending[site]
            helper = inspect.getclosurevars(function).nonlocals.get("s_check")
            dummy = inspect.getclosurevars(helper).nonlocals.get("s") if helper else None
            if ("reason" in record or record.get("exclusion") or record.get("fn") != "unrad"
                    or not isinstance(dummy, sympy.Dummy) or type(expected) is not tuple):
                self.pending[site] = {"reason": "not-exported-api", "detail": origin}
            else:
                # the answer and the test's s, serialized together so that both name one Dummy
                self.pending[site] = self.compared_result(record, "unrad_check", (expected, dummy), origin)
            return function(value, expected)
        if not membership and origin not in ("sympy.solvers.tests.test_solveset.dumeq",
                                             "sympy.polys.tests.test_partfrac.test_apart_list.<locals>.dummy_eq"):
            return self.function(site, function)(value, expected)
        record = self.pending[site]
        if "reason" in record and record["reason"] != "non-call-expression" and not membership:
            # the compared call itself is omitted: its reason stands for the assertion
            return function(value, expected)
        if ("reason" in record or record.get("exclusion") or contains_iterator(expected) or not isinstance(expected, (list, tuple, set, sympy.Basic))
                or membership and (record["fn"] != "unify" or type(expected) not in (list, tuple))):
            self.pending[site] = {"reason": "not-exported-api", "detail": origin}
        else:
            self.pending[site] = self.compared_result(record, "same_members" if membership else "dummy_comparison", expected, origin)
        return function(value, expected)

    @staticmethod
    def compared_result(record, check, operand, origin):
        """The case with the comparison of a test helper applied to its result as the last result operation.

        The projections of the case (pick, post) come before the comparison, as the helper reads the
        projected result; the operand is serialized with the case's Dummy names.
        """
        previous = extract.DUMMY_IDS
        try:
            extract.DUMMY_IDS = dict(record.get("_dummyIds", {}))
            tree = json_numbers(extract.ser(operand))
            if custom_reason(tree):
                raise extract.Unsupported("custom comparison operand")
            checked = record.copy()
            if check == "same_members" and checked.get("post") in ("tuple", "list"):
                # iterdicteq takes tuple() of its operand itself: the generator is its operand
                del checked["post"]
            step = {"fn": check, "args": [tree]}
            for key in ("pick", "post", "brackets", "textOperands"):
                if key in checked:
                    step[key] = checked.pop(key)
            checked["resultOperations"] = [*checked.get("resultOperations", []), step]
            checked["_dummyIds"] = extract.DUMMY_IDS.copy()
            return checked
        except (extract.Unsupported, extract.PythonRuntime):
            return {"reason": "not-exported-api", "detail": origin}
        finally:
            extract.DUMMY_IDS = previous

    def instance_result(self, site, builtin, value, cls):
        result = builtin(value, cls)
        record = self.pending[site]
        group = runtime_groups().get((self.module, self.sites[site]["line"]))
        module = getattr(cls, "__module__", "") or ""
        name = getattr(cls, "__name__", "")
        is_public_class = (isinstance(cls, type) and module.startswith("sympy.") and ".tests." not in module
                           and getattr(sys.modules.get(module), name, None) is cls)
        if group and "reason" in record:
            return result
        if group and builtin is isinstance and "reason" not in record and "post" not in record:
            from sympy.core.relational import _Inequality
            from sympy.logic.boolalg import Or, Xor
            if cls in (_Inequality, (Or, Xor), sympy.PurePoly, sympy.exp):
                query = {_Inequality: "inequality", (Or, Xor): "or-xor", sympy.PurePoly: "pure-poly", sympy.exp: "isinstance:exp"}[cls]
                self.pending[site] = {**record, "post": query}
                return result
        if group and builtin is isinstance and is_public_class and not record.get("exclusion") and "post" not in record:
            if name in RESULT_CLASSES or name in RESULT_HEADS or name == "Point" and module == "sympy.vector.point":
                if name == "Point" and module == "sympy.vector.point":
                    name = "VectorPoint"
                self.pending[site] = {**record, "post": ("class:" if name in RESULT_CLASSES or name == "VectorPoint" else "head:") + name}
                return result
        if (builtin is isinstance and isinstance(value, sympy.Basic) and isinstance(cls, type)
                and (cls in INSTANCE_CLASSES or self.marked and cls is sympy.BlockMatrix) and "reason" not in record and "post" not in record):
            self.pending[site] = {**record, "post": "isinstance:" + cls.__name__}
        else:
            self.pending[site] = {"reason": "python-runtime-api", "detail": "type-introspection"}
        return result

    def bound_call(self, names, name, receiver, function, args, kwargs):
        if function is builtins.next and len(args) == 1 and not kwargs and isinstance(args[0], Iterator):
            # nxt = next(it): the drawn item advances the iterator that a later next(it) continues
            iterator = args[0]
            entry = self.iterator_positions.get(id(iterator))
            fresh = inspect.isgenerator(iterator) and inspect.getgeneratorstate(iterator) == inspect.GEN_CREATED
            position = entry[1] if entry and entry[0]() is iterator else 0 if fresh else None
            current = {label: binding for label, binding in self.bindings.items()
                       if binding[2]() is iterator and binding[3] == fingerprint(iterator)}
            try:
                return self.bound_call0(names, name, receiver, function, args, kwargs)
            finally:
                if position is not None:
                    self.iterator_positions[id(iterator)] = (held(iterator), position + 1)
                for label, binding in current.items():
                    if self.bindings.get(label) is binding:
                        self.bindings[label] = (*binding[:3], fingerprint(iterator))
        return self.bound_call0(names, name, receiver, function, args, kwargs)

    def bound_call0(self, names, name, receiver, function, args, kwargs):
        record, args, kwargs = self.prepare(None, name, receiver, function, args, kwargs)
        numeric_check = record.pop("_numericCheck", None)
        with numeric_check(record) if numeric_check else contextlib.nullcontext():
            result = function(*args, **kwargs)
        if finish := record.pop("_finishIterator", None):
            finish()
        self.bind_mutated(function, record, args)
        if (record.get("fn") == "lambdify" or function is sympy.lambdify) and callable(result):
            self.lambdified.append((result, record, args))
        for value in (result, *(result if type(result) is tuple else ())):
            # an element whose module or parent a later identity reads (state_replay); other results are not
            # kept, so that a binding does not keep the call's operands alive
            if any(not inspect.isroutine(getattr(value, attribute, None)) and getattr(value, attribute, None) is not None
                   for attribute in ("module", "parent")) or callable(getattr(value, "parent", None)):
                self.producer_operands[id(value)] = (held(value), receiver, args)
        return self.bind(names, record, result)

    def inline_call(self, function):
        """Record a call whose result is called at once, so that the outer call can find its producer."""
        def call(*args, **kwargs):
            record, args, kwargs = self.prepare(None, getattr(function, "__name__", ""), None, function, args, kwargs)
            result = function(*args, **kwargs)
            if (record.get("fn") == "lambdify" or function is sympy.lambdify) and callable(result):
                self.lambdified.append((result, record, args))
            return result
        return call

    def bind_function(self, names, function):
        name = getattr(function, "__name__", "")
        if isinstance(function, sympy.core.function.UndefinedFunction):
            return lambda *args, **kw: self.bound_call(names, ".__call__", function, function, args, kw)
        if not name and sympy_object(function):
            return lambda *args, **kw: self.bound_call(names, ".__call__", function, function, args, kw)
        vector, call = closure_vector(function)
        if vector is not None:
            return lambda *args, **kw: self.bound_call(names, name, None, call, (*args, vector), kw)
        return lambda *args, **kw: self.bound_call(names, name, None, function, args, kw)

    def bind_method(self, names, receiver, name):
        function = getattr(receiver, name)
        if isinstance(receiver, types.ModuleType):
            return self.bind_function(names, function)
        return lambda *args, **kw: self.bound_call(names, "." + name, receiver, function, args, kw)

    def bind_synthetic(self, names, name, receiver, *args):
        function = (lambda *a: OPS[name](receiver, *a)) if name in OPS else (lambda: getattr(receiver, name))
        return self.bound_call(names, "." + name, receiver, function, args, {})

    def positive_length(self, site, builtin, value):
        count = self.project_result(site, "len", builtin, value)
        if self.pending[site].get("post") == "len":
            self.pending[site]["post"] = "positive-length"
        elif "reason" not in self.pending[site]:
            self.pending[site] = {"reason": "non-call-expression", "detail": "composed-projection"}
        return count > 0

    def project_result(self, site, projection, builtin, value):
        record = self.pending[site]
        expected_builtin = getattr(builtins, "str" if projection == "str-items" else projection)
        result = [builtin(item) for item in value] if projection == "str-items" else builtin(value)
        if builtin is not expected_builtin:
            record = {"reason": "non-call-expression", "detail": "shadowed-builtin"}
        elif projection == "sorted" and "reason" not in record and not (
                record.get("resultOperations", [{}])[-1].get("fn") == ".keys" and all(type(k) is str for k in result)) and (
                record["fn"] not in ("dispersionset", ".dispersionset")
                or not all(isinstance(item, (sympy.Integer, int)) for item in result)):
            record = {"reason": "not-exported-api", "detail": "builtins.sorted"}
        elif (record.get("reason") == "non-call-expression" and projection == "str"
                and (isinstance(value, sympy.Basic) and type(value).__str__ is sympy.Basic.__str__
                     # str(lex), str(omega): objects whose own str is the printer's
                     or isinstance(value, (sympy.Basic, sympy.polys.orderings.MonomialOrder)) and sympy.sstr(value) == str(value))):
            record = self.snapshot(site, "sstr", None, [value], {}, function=sympy.sstr)
        elif "reason" not in record:
            if record.get("post"):
                if projection == "len" and record["post"] in ("list", "tuple"):
                    record = {**record, "post": "iterated-length"}
                else:
                    record = {"reason": "non-call-expression", "detail": "composed-projection"}
            elif projection in ("str", "repr") and python_representation(value):
                record = {"reason": "python-object-representation"}
            else:
                record = {**record, "post": projection}
                if projection in ("str", "repr") and (brackets := bracket_kinds(value)):
                    record["brackets"] = brackets
        self.pending[site] = record
        return result

    def statement_sites(self, first, last):
        return [site for site, row in enumerate(self.sites) if row["owner"] == self.test and first <= row["line"] <= last]

    def statement_failed(self, error, first, last):
        if not self.xfail or isinstance(error, (extract.Timeout, TestDeadline, KeyboardInterrupt)):
            raise error
        reason, detail = "test-exception:" + type(error).__name__, exception_summary(error)
        recorded = {site for site, _ in self.events[self.transaction_start:]}
        for site in self.statement_sites(first, last):
            if site in self.pending or site not in recorded:
                self.omit(site, reason, detail)
            self.pending.pop(site, None)
            self.exceptions.pop(site, None)

    def unrun(self, first, last):
        if not self.xfail:
            return False
        for site in self.statement_sites(first, last):
            self.omit(site, "test-timeout", UNRUN[self.module, first])
        return True

    def failed_xfail(self, site, record, op, expected):
        # A failed comparison has no side effect, so the statements after it
        # run on the same state as they would after a passing one.
        line = self.sites[site]["line"]
        if "reason" in record:
            # The call has no public replay, so its expectation is never compared.
            self.omit(site, record["reason"], record.get("detail"))
        elif line in QUALIFIED.get(self.module, ()):
            self.finish(site, record, op, expected, referenceFailed=True)
        elif (self.module == "sympy.simplify.tests.test_hyperexpand"
              and re.match(r"assert can_do(_meijer)?\(", self.sites[site]["src"])):
            self.omit(site, "reference-assertion-failed",
                      "XFAIL closed-form expectation: SymPy's hyperexpand keeps the function, so can_do returns before it"
                      " draws the parameter values and the point of its numerical check, and the written True names no"
                      " closed form to compare with")
        else:
            self.omit(site, "reference-assertion-failed", "XFAIL expectation needs mathematical qualification")
        return True

    def compare(self, site, op, record, projected, rhs):
        identity = self.identity_inputs.pop(site, {}).get(id(rhs))
        if (record.get("reason") == "non-call-expression" and op in ("==", "!=")
                and type(projected) in ARRAY_TYPES and type(rhs) in ARRAY_TYPES):
            name = ".__eq__" if op == "==" else ".__ne__"
            record = self.snapshot(site, name, projected, [rhs], {})
            projected, rhs = OPERATORS[op](projected, rhs), True
            op = "truthy"
        result = OPERATORS[op](projected, rhs)
        if not result and self.xfail:
            return self.failed_xfail(site, record, op, rhs)
        if not result:
            self.omit(site, "reference-assertion-failed")
        elif "reason" in record:
            detail = record.get("detail")
            if not detail and op in ("is", "is not"):
                detail = op + ":" + type(rhs).__name__
            self.omit(site, record["reason"], detail)
        elif record.get("exclusion") and (op in ("is", "is not") or
                op in ("truthy", "falsy") and not isinstance(projected, (bool, sympy.logic.boolalg.BooleanAtom))):
            self.omit(site, "unserializable-input", record["exclusion"])
        elif op in ("truthy", "falsy") and not (projected is None or isinstance(projected, (bool, sympy.logic.boolalg.BooleanAtom))):
            if record.get("kwargs", {}).get("postprocess") == {"t": "JsFunc", "name": "cse_release_variables"}:
                self.omit(site, "non-boolean-assertion", "unported-callback:cse_release_variables")
            elif record.get("fn") == "diop_simplify" and op == "falsy" and projected is sympy.S.Zero:
                self.finish(site, record, "==", sympy.S.Zero)
            elif default_truth(projected):
                detail = ("bound method " + projected.__name__ + " is never called" if inspect.ismethod(projected)
                          and (self.module, self.sites[site]["line"]) in runtime_groups() else "default-object-truth")
                self.omit(site, "python-runtime-api", detail)
            elif record.get("fn") == "ordered" and any(a.get("t") == "JsFunc" and a["name"].startswith("_")
                                                      for a in record["args"]):
                self.omit(site, "non-boolean-assertion", "private-ordering-key")
            elif (type(projected) in (list, tuple, set, frozenset, dict, str, sympy.Tuple, sympy.Dict, sympy.FiniteSet, intervalMembership)
                  or isinstance(projected, (sympy.MatrixBase, sympy.geometry.Point))):
                self.finish(site, record, op, rhs, truthTest="length")
            elif (type(projected) is sympy.ProductSet and all(factor.is_empty is not None for factor in projected.sets)
                  and all(bool(factor) == (not factor.is_empty) for factor in projected.sets)):
                self.finish(site, record, op, rhs, truthTest="nonempty-set")
            elif type(projected) in (int, float, sympy.Float, sympy.Integer, sympy.Rational) or projected is sympy.S.Zero:
                self.finish(site, record, op, rhs, truthTest="number")
            else:
                self.omit(site, "non-boolean-assertion", type(projected).__name__)
        elif op == "is" and isinstance(type(rhs), sympy.core.singleton.Singleton):
            # x is S.NaN: SymPy's singletons are unique, so identity is equality
            self.finish(site, record, "==", rhs)
        elif identity and isinstance(rhs, (sympy.Poly, sympy.Expr, sympy.MatrixBase)):
            self.finish(site, record, op, rhs, identityInput=identity[1])
        elif op in ("is", "is not") and isinstance(rhs, sympy.core.kind.Kind):
            self.finish(site, record, "==" if op == "is" else "!=", rhs)
        elif op == "is not" and record["fn"] == ".func" and isinstance(rhs, sympy.FunctionClass) and rhs.__name__ in extract.PUBLIC:
            self.finish(site, record, op, rhs)
        elif (op == "is not" and (isinstance(projected, sympy.Basic) or type(projected) is int)
              and any(rhs is atom for atom in (sympy.S.Zero, sympy.S.One, sympy.nan, sympy.true, sympy.false,
                                               sympy.S.EmptySet, sympy.S.IdentityFunction))):
            # count_ops(x) is not S.Zero: a native integer result is not the singleton either
            self.finish(site, record, op, rhs, singleton=type(rhs).__name__)
        elif op == "is" and not identity and isinstance(rhs, sympy.Function) and isinstance(projected, sympy.Basic):
            # harmonic(oo, 1 + ip) is zeta(1 + ip): SymPy's cache makes applied functions of equal
            # arguments the same object, so the identity is their equality
            self.finish(site, record, "==", rhs)
        elif (op in ("is", "is not") and record.get("fn") in IDENTITY_OF_STATE
              and not any(rhs is v for v in (True, False, None))):
            # m.module is F, i.parent() is A, M.to_DM() is not M._rep: the identity of a parent or
            # internal object with one the test built is decided by how the objects were produced
            replay = self.state_replay(site, record, rhs)
            if replay is None:
                self.omit(site, "unsupported-assertion", IDENTITY_OF_STATE[record["fn"]])
            elif record["fn"] == ".alias":
                # SymPy caches symbols: the alias is that object exactly when it is the equal symbol
                self.finish(site, replay[0], "==" if op == "is" else "!=", rhs)
            else:
                self.finish(site, replay[0], op, rhs, identityPath=replay[1])
        elif op == "is" and type(rhs) is float and math.isinf(rhs) and type(projected) is float:
            # degree(0) is ninf: the module's -inf float, a number that has no identity of its own in JS
            self.finish(site, record, "==", rhs)
        elif op in ("is", "is not") and not (op == "is" and isinstance(rhs, type)
                                              or any(rhs is v for v in (True, False, None))):
            self.omit(site, "unsupported-assertion", op + ":" + type(rhs).__name__)
        else:
            self.finish(site, record, op, None if op == "falsy" and projected is None else rhs)
        return result

    def state_replay(self, site, record, rhs):
        """(the producing call with the attribute read as its last step, operand path) of m.module is F.

        The element m comes from a call bound to a name (F.convert(...), A.generator, C(0).unify(D(0))). The
        replay repeats that call and reads the attribute of its result; the identity is taken against the
        object reached from the replayed call's own operands by public attributes (F, A, or C(0).module.parent).
        """
        reference = self.state_receivers.pop(site, None)
        receiver = reference() if reference is not None else None
        if receiver is None or len(record.get("args", ())) or record.get("kwargs"):
            return None
        label = next((label for label, binding in self.bindings.items() if binding[2]() is receiver), None)
        producer = self.binding_record(label, receiver) if label is not None else {"reason": "unbound"}
        entry = self.producer_operands.get(id(receiver))
        if entry is not None and entry[0]() is not receiver:
            entry = None
        if ("reason" in producer or entry is None and record["fn"] != ".alias"
                or any(key in producer for key in ("post", "resultOperations", "iteratorItem", "mutatedArgument"))):
            return None
        producer = dict(producer)
        step = {"fn": record["fn"], "args": [], "kwargs": {}}
        if "pick" in producer:
            pick = producer.pop("pick")
            if pick is not None:
                step["pick"] = pick
        producer["resultOperations"] = [step]
        if record["fn"] == ".alias":
            return producer, None
        _, operand_receiver, operand_args = entry
        roots = [("self", operand_receiver)] if operand_receiver is not None else []
        roots += list(enumerate(operand_args))
        pick = step.get("pick")
        if type(pick) is int and 0 <= pick < len(roots):
            # u, v = C(0).unify(D(0)): item i stands for operand i, so its own operand is searched first; the
            # replay deserializes each operand with its own copy of a module that the test shared between them
            roots.insert(0, roots.pop(pick))
        # the receiver's own chain first: eB = eD.to_ancestor(B) is an element of eD.module.parent.parent, which the
        # test built as the same object as the argument B; the replay deserializes them as two equal modules
        for root, operand in roots:
            frontier = [(operand, [])]
            for _ in range(4):
                for value, path in frontier:
                    if value is rhs:
                        return producer, {"root": root, "path": path}
                frontier = [(getattr(value, attribute), [*path, attribute]) for value, path in frontier
                            for attribute in ("module", "parent")
                            if getattr(value, attribute, None) is not None
                            and not inspect.isroutine(getattr(value, attribute))]
        return None

    def comprehension_items(self, site, inner, kind, builtin, items, expected):
        """The (index, item) pairs whose assertions replace one assertion on a whole comprehension."""
        self.expanded.update((site, *inner))
        if kind in ("all", "none") and builtin is not getattr(builtins, "all" if kind == "all" else "any"):
            self.omit(site, "non-call-expression", "shadowed-builtin")
            return
        if kind in ("map", "filter") and type(expected) is not list:
            self.omit(site, "reference-assertion-failed")
            return
        start, count = len(self.events), 0

        def withdraw(reason, detail=None):
            self.events[start:] = [event for event in self.events[start:] if event[0] not in inner]
            self.omit(site, reason, detail)

        def swept():
            # every item so far went into an integer bitmap (swept_predicate), which grows by one bit per item
            return (all(event[0] not in inner for event in self.events[start:])
                    and any(key[0] in inner for key in self.integer_inputs))

        for item in items:
            if count == MAX_COMPREHENSION_ITEMS and not swept():
                withdraw("unsupported-assertion", f"comprehension over more than {MAX_COMPREHENSION_ITEMS} items")
                return
            if kind == "map" and count == len(expected):
                withdraw("reference-assertion-failed")
                return
            yield count, item
            count += 1
        if not count:
            self.omit(site, "unsupported-assertion", "comprehension over no items" + (
                ": all() of an empty iterable holds for any element check, so the assertion verifies only that"
                " producing the items does not raise" if kind in ("all", "none") else ""))
        elif kind == "map" and count != len(expected):
            withdraw("reference-assertion-failed")

    def unmeasured_raises(self, site, form, raises, /, *args, **kwargs):
        self.omit(site, "unsupported-raises", form)
        return raises(*args, **kwargs)


def mark_name(node):
    if isinstance(node, ast.Call):
        return mark_name(node.func)
    return node.id if isinstance(node, ast.Name) else node.attr if isinstance(node, ast.Attribute) else ""


def optional_aliases(tree, optional=OPTIONAL):
    aliases = set(optional)
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            for name in node.names:
                if ((getattr(node, "module", "") or "").split(".")[0] in optional
                        or name.name.split(".")[0] in optional):
                    aliases.add(name.asname or name.name.split(".")[0])
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
            if mark_name(node.value.func) in ("import_module", "importorskip") and node.value.args:
                value = node.value.args[0]
                if isinstance(value, ast.Constant) and str(value.value).split(".")[0] in optional:
                    aliases.update(t.id for t in node.targets if isinstance(t, ast.Name))
    return aliases


def skip_reason(node, aliases, functions, visited=None, optional=OPTIONAL):
    visited = set() if visited is None else visited
    if node.name in visited:
        return None
    visited.add(node.name)
    for decorator in node.decorator_list:
        if mark_name(decorator) in SKIP_MARKS:
            return "marked-" + mark_name(decorator).lower()
    for child in ast.walk(node):
        if isinstance(child, ast.Import) and any(n.name.split(".")[0] in optional for n in child.names):
            return "optional-dependency"
        if isinstance(child, ast.ImportFrom) and (child.module or "").split(".")[0] in optional:
            return "optional-dependency"
        if isinstance(child, ast.Name) and child.id in aliases:
            return "optional-dependency"
        if isinstance(child, ast.Constant) and isinstance(child.value, str) and child.value in optional:
            return "optional-dependency"
        if isinstance(child, ast.Call) and isinstance(child.func, ast.Name) and child.func.id in functions:
            reason = skip_reason(functions[child.func.id], aliases, functions, visited, optional)
            if reason in ("optional-dependency", "marked-tooslow"):
                return reason
    return None


def disabled_test(node, tree):
    """A test renamed to _test_* so that pytest does not collect it: it takes no arguments and nothing calls it."""
    if not node.name.startswith("_test") or node.args.args or node.args.vararg or node.args.kwonlyargs or node.args.kwarg:
        return False
    return not any(isinstance(n, ast.Name) and n.id == node.name for n in ast.walk(tree))


def xfail_mark(marks):
    """Active, unconditional or boolean pytest marks; string conditions need pytest's namespace."""
    for mark in marks:
        if mark.name != "xfail":
            continue
        condition = mark.args[0] if mark.args else mark.kwargs.get("condition", True)
        if isinstance(condition, str):
            return False, "conditional-xfail"
        if condition:
            return True, None if mark.kwargs.get("run", True) else "marked-xfail-no-run"
    return False, None


def parameters(function):
    """Expand ordinary pytest parametrization without using pytest's runner."""
    rows = [{}]
    for mark in getattr(function, "pytestmark", []):
        if mark.name != "parametrize":
            continue
        names, values = mark.args[:2]
        names = [s.strip() for s in names.split(",")] if isinstance(names, str) else names
        additions = []
        for value in values:
            marks = getattr(value, "marks", ())
            reason = next(("marked-" + m.name for m in marks if m.name in SKIP_MARKS), None)
            xfail, xfail_skip = xfail_mark(marks)
            reason = reason or xfail_skip
            value = value.values if hasattr(value, "values") else (value,) if len(names) == 1 else value
            row = dict(zip(names, value))
            if reason:
                row["_compat_skip"] = reason
            if xfail:
                row["_compat_xfail"] = True
            if any(m.name == "slow" for m in marks):
                row["_compat_slow"] = True
            additions.append(row)
        rows = [{**a, **b} for a, b in itertools.product(rows, additions)]
    return rows


def unreached_site(tree, site, skipped):
    """Describe the lexical branch or helper containing an unobserved assertion."""
    line = site["line"]
    detail = "after an earlier return or exception"
    owner = site["owner"]
    for node in ast.walk(tree):
        if not getattr(node, "lineno", line + 1) <= line <= getattr(node, "end_lineno", 0):
            continue
        if isinstance(node, ast.FunctionDef):
            if skipped.get(node.name):
                return skipped[node.name], "enclosing test " + node.name
            if node.name not in skipped:
                detail = "helper " + node.name + " was not reached"
                callers = [f.name for f in tree.body if isinstance(f, ast.FunctionDef)
                           and any(isinstance(c, ast.Call) and isinstance(c.func, ast.Name)
                                   and c.func.id == node.name for c in ast.walk(f))]
                if callers and all(skipped.get(name) for name in callers):
                    return "not-executed", "helper callers: " + ", ".join(f"{n} ({skipped[n]})" for n in callers)
                if node.name == owner and not callers and node in tree.body:
                    return "not-executed", "no test calls helper " + owner
            for statement in node.body:
                if statement.lineno >= line:
                    break
                if isinstance(statement, ast.Return):
                    return "not-executed", f"unconditional return at line {statement.lineno}"
                if isinstance(statement, ast.If) and isinstance(statement.body[-1], ast.Return):
                    detail = "early return if " + ast.unparse(statement.test)
        if isinstance(node, (ast.If, ast.For, ast.Try, ast.While)):
            branch = "else" if node.orelse and node.orelse[0].lineno <= line else "body"
            condition = " (" + ast.unparse(node.test) + ")" if isinstance(node, (ast.If, ast.While)) else ""
            detail = f"{branch} of {type(node).__name__.lower()} at line {node.lineno}{condition}"
    return "not-executed", detail


def sampling_patches(capture):
    """Route every get_data call of the plotting series through the capture, also inside test helpers."""
    from sympy.plotting import series
    patches = []
    for cls in vars(series).values():
        if isinstance(cls, type) and issubclass(cls, series.BaseSeries) and "get_data" in vars(cls):
            method = cls.get_data

            def get_data(self, *args, _method=method, **kwargs):
                if args or kwargs or getattr(capture, "_sampling", False):
                    return _method(self, *args, **kwargs)
                capture._sampling = True
                try:
                    return capture.sample(self, lambda: _method(self))
                finally:
                    capture._sampling = False
            patches.append((cls, method))
            cls.get_data = get_data
    return patches


def execute_source(source, module, category, filename, timeout=extract.ALARM_SECONDS, *, tests=None, selected_tests=None):
    original = ast.parse(source, filename)
    extract.record_rewriting_history()
    functions = {n.name: n for n in original.body if isinstance(n, ast.FunctionDef)}
    optional = OPTIONAL - ALLOWED_OPTIONAL.get(category, set())
    aliases = optional_aliases(original, optional)
    skipped = {name: skip_reason(n, aliases, functions, optional=optional) for name, n in functions.items()
               if name.startswith("test")}
    if module == LAMBDIFY_TEST_MODULE and skipped.get("test_lambdify_cse") == "optional-dependency":
        # The upstream test already skips only its NumPy case when NumPy is absent.
        skipped["test_lambdify_cse"] = None
    skipped.update({name: "not-collected" for name, n in functions.items() if disabled_test(n, original)})
    skipped.update({name: None for name in skipped if skipped[name] == "marked-tooslow" and (module, name) in TOOSLOW_RUNS})
    transform = Instrument(source, module, reviewed_sites().get(module))
    tree = ast.fix_missing_locations(transform.visit(copy.deepcopy(original)))
    by_owner = defaultdict(list)
    for site in transform.sites:
        by_owner[site["owner"]].append(site["line"])
    for name, lines in by_owner.items():
        if name in skipped and not skipped[name] and all((module, line) in EXCLUDED for line in lines):
            skipped[name] = EXCLUDED[module, lines[0]][0]
    if module in ("sympy.ntheory.tests.test_hypothesis", "sympy.polys.tests.test_hypothesis"):
        # Only the example provider is replaced. Execute the original test bodies
        # with concrete members of the same strategies, including a nonzero divisor.
        tree.body = [n for n in tree.body if not (isinstance(n, ast.ImportFrom) and n.module == "hypothesis")]
        for n in tree.body:
            if isinstance(n, ast.FunctionDef):
                n.decorator_list = [d for d in n.decorator_list if mark_name(d) != "given"]
    if module == "sympy.polys.tests.test_densearith":
        for node in tree.body:
            if isinstance(node, ast.FunctionDef) and node.name == "test_dup_ff_div_gmpy2":
                # Only the coefficient constructor and domain provider differ.
                body = next(i for i, n in enumerate(node.body) if isinstance(n, ast.Assign)
                            and isinstance(n.targets[0], ast.Name) and n.targets[0].id == "f")
                node.body = ast.parse("from sympy import QQ\nK = QQ\nmpq = QQ").body + node.body[body:]
    capture = Capture(module, category, transform.sites)
    sampling = []
    originally_optional = {name for name, reason in skipped.items() if reason == "optional-dependency"}
    for name in originally_optional:
        if any(capture.review.get(site["line"], (None, None, False))[1:] == ("optional-dependency", True)
               for site in transform.sites if site["owner"] == name):
            skipped[name] = None
    if module == "sympy.stats.tests.test_discrete_rv":
        optional = optional - {"numpy"}
    if module in ("sympy.stats.tests.test_rv", "sympy.stats.tests.test_stochastic_process"):
        optional = optional - {"numpy", "scipy"}
    if module == "sympy.plotting.tests.test_plot":
        optional = optional - {"matplotlib"}
    if selected_tests is not None:
        skipped = {name: reason for name, reason in skipped.items() if name in selected_tests}
    test_audit = []
    failures = {}
    previous_handler = signal.signal(signal.SIGALRM, test_alarm)
    namespace = {"__name__": module, "__package__": module.rpartition(".")[0],
                 "__file__": filename, "_compat_capture": capture}
    from sympy.assumptions import global_assumptions
    from sympy.core.cache import clear_cache
    saved_assumptions = set(global_assumptions)
    saved_dummy_count = sympy.Dummy._count
    saved_dummy_base = sympy.Dummy._base_dummy_index
    original_import = builtins.__import__
    original_warn = warnings.warn
    original_random = random.Random

    class SeededRandom(original_random):
        """random.Random() without a seed draws one from the OS (randMatrix's default generator)."""

        def seed(self, a=None, version=2):
            super().seed(0 if a is None else a, version)

    def without_optional(name, *args, **kwargs):
        if name.split(".")[0] in optional:
            raise ImportError(f"Optional dependency excluded from the pilot: {name}")
        return original_import(name, *args, **kwargs)

    def warning_at_test(message, category=None, stacklevel=1, source=None, **kwargs):
        # The wrappers introduce frames. Keep upstream warning stacklevel tests
        # pointing to the original call site, with the original warning intact.
        frame = sys._getframe(1)
        level = 1
        remaining = max(0, stacklevel - 1)
        while frame.f_back and (remaining or frame.f_code.co_filename == __file__):
            if frame.f_code.co_filename != __file__:
                remaining -= 1
            frame = frame.f_back
            # warnings.warn skips importlib bootstrap frames when counting levels.
            while (frame.f_back and "importlib" in frame.f_code.co_filename
                   and "_bootstrap" in frame.f_code.co_filename):
                frame = frame.f_back
            level += 1
        return original_warn(message, category, stacklevel=level + 1, source=source, **kwargs)

    try:
        # Dummy identity starts from a random process seed in SymPy. Allocate
        # disjoint deterministic ranges so timeouts cannot shift later names.
        sympy.Dummy._base_dummy_index = 10**15
        sympy.Dummy._count = int.from_bytes(hashlib.sha256(module.encode()).digest()[:6], "big")
        builtins.__import__ = without_optional
        # lambdify keeps the namespace of a backend it has imported once: an earlier lambdify in this process
        # must not make a hidden backend available
        lambdify_module = sys.modules["sympy.utilities.lambdify"]
        for backend, (loaded_names, default_names, *_) in lambdify_module.MODULES.items():
            if backend in optional:
                loaded_names.clear()
                loaded_names.update(default_names)
        warnings.warn = warning_at_test
        random.Random = SeededRandom
        random.seed(0)
        sympy.core.random.seed(0)
        # Importing sympy.physics.quantum renames adjoint to Dagger once per process. A module that uses
        # sympy.physics sees the renamed function, as its own import would leave it; any other module
        # sees SymPy's adjoint.
        if module.startswith("sympy.physics.") or "sympy.physics" in source:
            if "sympy.physics.quantum.dagger" in sys.modules:
                sympy.adjoint.__name__ = "Dagger"
        else:
            sympy.adjoint.__name__ = "adjoint"
        if module == "sympy.plotting.tests.test_series":
            sampling = sampling_patches(capture)
        signal.setitimer(signal.ITIMER_REAL, timeout)
        try:
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                exec(compile(tree, filename, "exec"), namespace)
        except BaseException as error:
            reason = "module-timeout" if isinstance(error, (extract.Timeout, TestDeadline)) else "optional-dependency" if isinstance(error, ImportError) else "module-exception"
            for name in skipped:
                skipped[name] = reason
            test_audit.append({"module": module, "test": "<module>", "status": reason, "error": type(error).__name__})
        finally:
            signal.setitimer(signal.ITIMER_REAL, 0)
        # the calls of the module's own assignments, which every test reads unchanged
        module_bindings = dict(capture.bindings)
        for name, reason in skipped.items():
            if tests is not None and name not in tests:
                continue
            if os.environ.get("EXTRACT_TESTS_PROGRESS"):
                print(f"  {module}:{name}", file=sys.stderr, flush=True)
            function = namespace.get(name)
            if reason or not callable(function):
                test_audit.append({"module": module, "test": name, "status": reason or "not-collected"})
                continue
            test_start = len(test_audit)
            for index, kwargs in enumerate(hypothesis_examples(module, name) or parameters(function)):
                capture.test = name
                marks = {mark_name(d) for d in functions[name].decorator_list}
                function_xfail, xfail_skip = xfail_mark(getattr(function, "pytestmark", ()))
                capture.xfail = kwargs.pop("_compat_xfail", False) or function_xfail or "XFAIL" in marks
                capture.slow = kwargs.pop("_compat_slow", False) or "slow" in marks or "tooslow" in marks
                capture.marked = capture.xfail or capture.slow
                capture.runtime_test = any(s["owner"] == name and (module, s["line"]) in runtime_groups() for s in transform.sites)
                capture.bindings.clear()
                capture.bindings.update(module_bindings)
                capture.mathml_nodes.clear()
                capture.numeric_bindings.clear()
                capture.ddm_writes.clear()
                reason = kwargs.pop("_compat_skip", None) or xfail_skip
                start = capture.transaction_start = len(capture.events)
                sympy.Dummy._count = int.from_bytes(hashlib.sha256(f"{module}:{name}:{index}".encode()).digest()[:6], "big")
                random.seed(0)
                sympy.core.random.seed(0)
                clear_cache()
                global_assumptions.clear()
                global_assumptions.update(saved_assumptions)
                detail = None
                deadline = SLOW_DEADLINES.get((module, name), timeout) if timeout == TEST_SECONDS else timeout
                try:
                    if reason:
                        continue
                    try:
                        inspect.signature(function).bind(**kwargs)
                    except TypeError as error:
                        reason, detail = "requires-fixture", str(error)
                        continue
                    signal.setitimer(signal.ITIMER_REAL, deadline)
                    with warnings.catch_warnings(), contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                        warnings.simplefilter("ignore")
                        function(**kwargs)
                    capture.finish_integer_inputs()
                    reason = "completed"
                except (extract.Timeout, TestDeadline) as error:
                    frame = error.args[0] if isinstance(error, TestDeadline) and error.args else None
                    while frame and frame.f_code.co_filename != filename:
                        frame = frame.f_back
                    detail = f"deadline {deadline:g}s" + (f" at line {frame.f_lineno}" if frame else "")
                    reason = "test-timeout"
                    del capture.events[start:]
                except BaseException as error:
                    capture.finish_integer_inputs()
                    reason = ("optional-dependency" if isinstance(error, ImportError) else
                              "upstream-skip" if type(error).__name__ in ("Skipped", "SkippedException") else
                              "test-exception:" + type(error).__name__)
                    if reason.startswith("test-exception:") or reason == "upstream-skip":
                        detail = (str(error).splitlines() or [type(error).__name__])[0][:240]
                finally:
                    signal.setitimer(signal.ITIMER_REAL, 0)
                    capture.integer_inputs.clear()
                    for site in capture.pending:
                        capture.omit(site, reason, detail)
                    capture.pending.clear()
                    capture.exceptions.clear()
                    capture.identity_inputs.clear()
                    test_audit.append({"module": module, "test": name, "parameter": index, "status": reason,
                                       **({"detail": detail} if detail else {})})
                    if reason != "completed":
                        skipped[name] = reason
                        failures[name] = detail
            if any(t["status"] == "completed" for t in test_audit[test_start:]):
                skipped[name] = None
                failures.pop(name, None)
        seen = {site for site, _ in capture.events} | capture.expanded
        for site, details in enumerate(transform.sites):
            if tests is not None and details["owner"] not in tests and (module, details["line"]) not in runtime_groups():
                continue
            if selected_tests is not None and details["owner"] not in selected_tests:
                continue
            if site not in seen:
                capture.test = details["owner"]
                reason = skipped.get(details["owner"])
                detail = failures.get(details["owner"])
                if detail is None and reason == "not-collected":
                    detail = details["owner"] + " is not named test*: pytest does not collect it and no test calls it"
                elif detail is None and reason == "marked-tooslow":
                    detail = "@tooslow: the upstream suite never runs " + details["owner"]
                    if outcome := TOOSLOW_OUTCOMES.get((module, details["owner"])):
                        detail += "; SymPy 1.14 " + outcome
                if reason is None:
                    reason, detail = unreached_site(original, details, skipped)
                    if module == LAMBDIFY_TEST_MODULE and details["line"] == 1963:
                        reason = "optional-dependency"
                capture.omit(site, reason, detail)
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous_handler)
        global_assumptions.clear()
        global_assumptions.update(saved_assumptions)
        sympy.Dummy._count = saved_dummy_count
        sympy.Dummy._base_dummy_index = saved_dummy_base
        builtins.__import__ = original_import
        warnings.warn = original_warn
        random.Random = original_random
        for cls, method in sampling:
            cls.get_data = method
    events = []
    for _, event in capture.events:
        review = capture.review.get(event["line"])
        if review and not review[2]:
            group, reason, _ = review
            reason = event.get("reason", reason) if reason == "test-class" else reason
            event = {k: event[k] for k in ("module", "category", "test", "line", "src", "count") if k in event}
            event.update(reason=reason, detail=group)
        elif review and review[0] == "NumPy/SciPy as default sample provider":
            event = {k: event[k] for k in ("module", "category", "test", "line", "src")} | {
                "reason": "optional-dependency", "detail": "Public sample iterator and its distribution are not ported"}
        elif event["test"] in originally_optional and (not review or review[1] != "optional-dependency"):
            event = {k: event[k] for k in ("module", "category", "test", "line", "src", "count") if k in event}
            event.update(reason="optional-dependency")
            if (precise := DETAILS.get((module, event["line"]))) and precise[0] == "optional-dependency":
                event["detail"] = precise[1]
        elif review and event.get("exclusion"):
            event = {k: event[k] for k in ("module", "category", "test", "line", "src")} | {
                "reason": "unserializable-input", "detail": event["exclusion"]}
        events.append(event)
    return events, test_audit, len(transform.sites)


def source_line_count(source):
    """The source lines that hold assertion sites (a record names its site by module and line)."""
    transform = Instrument(source)
    transform.visit(ast.parse(source))
    return len({site["line"] for site in transform.sites})


# A loop can run one assertion tens of thousands of times: the first iterations are cases, the rest are recorded
# as omitted, so the count of cases does not grow with the length of a loop.
CASES_PER_SITE = 1000


def corpus_from_events(events, tests, source_sites, categories=None, source_lines=None):
    cases, omitted, seen = [], [], set()
    per_site = Counter()
    for event in events:
        if "reason" in event:
            omitted.append(event)
            continue
        try:
            key = json.dumps(event, sort_keys=True, ensure_ascii=False, allow_nan=False)
        except ValueError:
            # a non-finite Python float (inf, nan) has no JSON form
            omitted.append({k: event[k] for k in ("module", "category", "test", "line", "src")}
                           | {"reason": "serialization-error", "detail": "non-finite float"})
            continue
        if key in seen:
            omitted.append({k: event[k] for k in ("module", "category", "test", "line", "src")} | {"reason": "duplicate"})
        elif len(json_line(event).encode("utf-8")) + 6 > MAX_SHARD_BYTES:
            # a shard holds whole cases, so a case larger than a shard cannot be stored
            omitted.append({k: event[k] for k in ("module", "category", "test", "line", "src") if k in event}
                           | {"reason": "case-size-limit",
                              "detail": f"the serialized case exceeds the {MAX_SHARD_BYTES // 1_000_000} MB shard size"})
        elif per_site[(event.get("module"), event.get("line"))] >= CASES_PER_SITE:
            omitted.append({k: event[k] for k in ("module", "category", "test", "line", "src") if k in event}
                           | {"reason": "case-limit", "detail": f"more than {CASES_PER_SITE} cases on one source line"})
        else:
            seen.add(key)
            per_site[(event.get("module"), event.get("line"))] += 1
            cases.append(event)
    def audit(category=None):
        cs = [c for c in cases if category is None or c["category"] == category]
        os_ = [c for c in omitted if category is None or c["category"] == category]
        # Records retained from an audit file carry the multiplicity of identical omissions.
        reasons = Counter()
        details = defaultdict(Counter)
        for c in os_:
            if "detail" in c:
                details[c["reason"]][c["detail"]] += c.get("count", 1)
            reasons[c["reason"]] += c.get("count", 1)
        return {"examined": len(cs) + sum(reasons.values()), "cases": len(cs),
                "xfailCases": sum(bool(c.get("xfail")) for c in cs),
                "referenceFailures": sum(bool(c.get("referenceFailed")) for c in cs), "reasons": dict(sorted(reasons.items())),
                "details": {k: dict(sorted(v.items())) for k, v in sorted(details.items())}}
    return {"sympy": sympy.__version__, "cases": cases,
            "extraction": {**audit(), "sourceSites": source_sites,
                           **({} if source_lines is None else {"sourceLines": source_lines}),
                           "categories": {c: audit(c) for c in (categories if categories is not None else sorted({e["category"] for e in events}))},
                           "omitted": omitted, "tests": tests,
                           "testStatuses": dict(sorted(Counter(t["status"] for t in tests).items()))}}


def write_category(destination, category, corpus, max_bytes=MAX_SHARD_BYTES):
    shards = write_shards(destination, category, corpus["cases"], max_bytes)
    audit = corpus["extraction"]
    audit_name = write_audit(destination, category, audit["omitted"], audit["tests"])

    return {**{k: v for k, v in audit.items() if k not in ("categories", "omitted", "tests")},
            "shards": shards, "auditFile": audit_name,
            "auditBytes": (destination / audit_name).stat().st_size,
            "modules": sorted({t["module"] for t in audit["tests"]})}



def write_audit(destination, category, omitted, tests):
    # Loop omissions often repeat the same source location hundreds of thousands
    # of times. Keep multiplicities without duplicating identical provenance.
    groups = {}
    for event in omitted:
        details = {k: v for k, v in event.items() if k != "count"}
        key = json_line(details)
        if key not in groups:
            groups[key] = {**details, "count": 0}
        groups[key]["count"] += event.get("count", 1)
    audit_name = f"{category}.audit.json"
    (destination / audit_name).write_text(
        '{"omitted":' + "[\n" + ",\n".join(json_line(v) for v in groups.values()) +
        '\n],"tests":[\n' + ",\n".join(json_line(v) for v in tests) + "\n]}\n", encoding="utf-8")
    return audit_name


def compact_audits(destination, only=()):
    """Repack existing provenance losslessly without re-running upstream tests."""
    destination = Path(destination)
    path = destination / "index.json"
    index = json.loads(path.read_text())
    selected = {c for item in only for c in item.split(",") if c} or set(index["categories"])
    if selected - set(index["categories"]):
        raise ValueError("Unknown categories in audit selection")
    for category in sorted(selected):
        summary = index["categories"][category]
        audit = json.loads((destination / summary["auditFile"]).read_text())
        name = write_audit(destination, category, audit["omitted"], audit["tests"])
        summary["auditBytes"] = (destination / name).stat().st_size
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(index, indent=2, ensure_ascii=True, allow_nan=False) + "\n")
    temporary.replace(path)

# the deadline of one upstream test; instrumented tests run several times slower than plain ones
TEST_SECONDS = 120
SLOW_DEADLINES = {("sympy.calculus.tests.test_util", "test_function_range1"): 240,
                  ("sympy.simplify.tests.test_simplify", "test_issue_17141_slow"): 400,
                  ("sympy.simplify.tests.test_hyperexpand", "test_prudnikov_3_slow"): 400,
                  # the RootOf entries of these pseudoinverses make each observed result large
                  ("sympy.matrices.tests.test_matrices", "test_pinv_rank_deficient_when_diagonalization_fails"): 900,
                  ("sympy.matrices.tests.test_matrixbase", "test_pinv_rank_deficient_when_diagonalization_fails"): 900}
# @tooslow tests that SymPy 1.14 completes (in about a minute): they run like @slow ones.
TOOSLOW_RUNS = {("sympy.simplify.tests.test_hyperexpand", "test_prudnikov_3_slow")}
# What the other @tooslow tests do when SymPy 1.14 runs them without their decorators.
TOOSLOW_OUTCOMES = {
    ("sympy.integrals.tests.test_failing_integrals", "test_issue_3880"): "fails its assertion (XFAIL) after 79 s",
    ("sympy.integrals.tests.test_failing_integrals", "test_issue_4540"): "fails its assertion after 6 s",
    ("sympy.integrals.tests.test_failing_integrals", "test_issue_15227"): "raises RecursionError after 190 s",
    ("sympy.polys.tests.test_constructor", "test_rootof_primitive_element"): "raises CoercionFailed after 54 s",
    ("sympy.polys.tests.test_polytools", "test_Poly_rootof_extension_primitive_element"): "raises CoercionFailed after 53 s",
    ("sympy.solvers.ode.tests.test_systems", "test_linear_new_order1_type2_de_lorentz_slow_check"): "does not finish in 600 s",
    ("sympy.solvers.ode.tests.test_systems", "test_linear_3eq_order1_type4_long_dsolve_slow_xfail"): "fails its assertion (XFAIL) after 8 s",
    ("sympy.solvers.ode.tests.test_systems", "test_linear_3eq_order1_type4_long_dsolve_dotprodsimp"): "fails its assertion after 8 s",
    ("sympy.solvers.ode.tests.test_systems", "test_linear_3eq_order1_type4_long_check"): "fails its assertion after 8 s",
    ("sympy.solvers.ode.tests.test_systems", "test_nonlinear_3eq_order1_type1"): "does not finish in 600 s",
    ("sympy.utilities.tests.test_wester", "test_W24"): "fails its assertion after 2 s",
    ("sympy.utilities.tests.test_wester", "test_W25"): "does not finish in 400 s",
}


def extract_category(category, paths, timeout, baseline):
    from sympy.printing.pretty.pretty_symbology import pretty_use_unicode
    pretty_use_unicode(False)
    root = Path(sympy.__file__).parent
    start = time.monotonic()
    events, tests, source_sites, source_lines = [], [], 0, 0
    retained = set()
    slow_modules = {}
    if baseline:
        directory = Path(baseline)
        if directory.is_dir():
            index = json.loads((directory / "index.json").read_text())
            if index["sympy"] != sympy.__version__:
                raise ValueError("Baseline SymPy version differs from the pinned reference")
            summary = index["categories"].get(category)
            old = {"cases": [], "extraction": {"omitted": [], "tests": []}}
            if summary:
                old = {"cases": read_cases(directory, summary),
                       "extraction": json.loads((directory / summary["auditFile"]).read_text())}
        else:
            old = json.loads(directory.read_text())
        events.extend(c for c in old["cases"] if c["category"] == category)
        events.extend(c for c in old["extraction"]["omitted"] if c["category"] == category)
        tests.extend(t for t in old["extraction"]["tests"] if t["module"].split(".")[1] == category)
        retained = {t["module"] for t in tests}
    for path in paths:
        module = "sympy." + ".".join(path.relative_to(root).with_suffix("").parts)
        source_lines += source_line_count(path.read_text())
        if module in retained:
            transform = Instrument(path.read_text())
            transform.visit(ast.parse(path.read_text()))
            source_sites += len(transform.sites)
            continue
        before = time.monotonic()
        es, ts, count = execute_source(path.read_text(), module, category, str(path), timeout)
        events.extend(es)
        tests.extend(ts)
        source_sites += count
        elapsed = time.monotonic() - before
        if any(event.get("slow") for event in es):
            slow_modules[module] = round(elapsed, 3)
        print(f"{module}: {len(es)} observations, {len(ts)} tests, {elapsed:.2f}s", file=sys.stderr, flush=True)
    corpus = corpus_from_events(events, tests, source_sites, [category], source_lines)
    corpus["extraction"].update(seconds=round(time.monotonic() - start, 3), retainedModules=len(retained))
    if slow_modules:
        corpus["extraction"]["slowModuleSeconds"] = slow_modules
    return corpus


def ported_function_case(case):
    """Function fixtures translated through the public JavaScript function API."""
    return (case.get("module"), case.get("test")) in {
        ("sympy.core.tests.test_function", "test_Function"),
        ("sympy.core.tests.test_function", "test_nargs_inheritance"),
        ("sympy.core.tests.test_function", "test_fdiff_argument_index_error"),
        ("sympy.functions.elementary.tests.test_interface", "test_function_series1"),
        ("sympy.functions.elementary.tests.test_interface", "test_function_series2"),
    }


def without_replay_state(value):
    """The original assertion identity, independent of replay-only state."""
    if isinstance(value, dict):
        return {k: without_replay_state(v) for k, v in value.items()
                if k not in ("tensorData", "exclusion", "unsupportedClass", "indexedAssumptions", "comparisonTree",
                             "matrixClass", "boundMatrix", "capturedPrinter", "attributeRead", "polyReplay", "expectedOperand", "zeroDefault", "divideError",
                             "functionPartials", "randomState", "latticeOperation", "dummyIndex", "globalEvaluate")}
    if isinstance(value, list):
        return [without_replay_state(v) for v in value]
    return value


def refresh_replay_state(destination, timeout=TEST_SECONDS):
    """Re-execute stateful clusters while preserving every existing assertion and shard boundary."""
    if os.environ.get("PYTHONHASHSEED") != "0":
        raise RuntimeError("Run with PYTHONHASHSEED=0 for deterministic reference output")
    destination = Path(destination)
    root = Path(sympy.__file__).parent
    modules = {
        "tensor": ["sympy.tensor.tests.test_tensor", "sympy.tensor.tests.test_indexed"],
        "core": ["sympy.core.tests.test_priority", "sympy.core.tests.test_function"],
        "functions": ["sympy.functions.elementary.tests.test_interface"],
    }
    exclusions = {}
    index_path = destination / "index.json"
    index = json.loads(index_path.read_text())
    for category, names in modules.items():
        observed, omitted = {}, {}
        for module in names:
            path = root.joinpath(*module.split(".")[1:]).with_suffix(".py")
            events, _, _ = execute_source(path.read_text(), module, category, str(path), timeout)
            for event in events:
                key = f"{module}:{event['test']}:{event['line']}: {event['src']}"
                if event.get("reason", "").startswith("Python test class "):
                    exclusions[key] = event["reason"]
                    omitted[key] = event["reason"]
                elif "reason" not in event:
                    observed[json_line(without_replay_state(event))] = event
                    if "exclusion" in event:
                        exclusions[key] = event["exclusion"]
            print(f"{module}: captured {len(events)} observations", file=sys.stderr, flush=True)
        changed = 0
        for shard in index["categories"][category]["shards"]:
            path = destination / shard["file"]
            original = path.read_text()
            cases = json.loads(original)
            for i, case in enumerate(cases):
                if case["module"] not in names:
                    continue
                if category == "tensor" and case["op"] != "!=" and case["module"].endswith("test_tensor") and not any(part in case["test"] for part in ("valued", "TensMul_data", "TensAdd_data", "noncommuting_components")):
                    continue
                replacement = observed.get(json_line(without_replay_state(case)))
                key = f"{case['module']}:{case['test']}:{case['line']}: {case['src']}"
                if replacement is None and key in omitted:
                    replacement = {**case, "exclusion": omitted[key]}
                if replacement is not None and replacement != case:
                    cases[i] = replacement
                    changed += 1
            encoded = "[\n" + ",\n".join(json_line(c) for c in cases) + "\n]\n"
            if encoded != original:
                path.write_text(encoded)
                shard["bytes"] = path.stat().st_size
        print(f"{category}: refreshed {changed} existing assertions", file=sys.stderr, flush=True)
    index_path.write_text(json.dumps(index, indent=2, ensure_ascii=True, allow_nan=False) + "\n")
    Path(__file__).with_name("unittest-exclusions.json").write_text(json.dumps(dict(sorted(exclusions.items())), indent=2) + "\n")


def main(destination, only=(), timeout=TEST_SECONDS, jobs=1, baseline=None):
    if sympy.__version__ != "1.14.0":
        raise RuntimeError("The compatibility reference is pinned to SymPy 1.14.0")
    if os.environ.get("PYTHONHASHSEED") != "0":
        raise RuntimeError("Run with PYTHONHASHSEED=0 for deterministic reference output")
    selected = {c for item in only for c in item.split(",") if c}
    unknown = selected - set(CATEGORIES)
    if unknown:
        raise ValueError(f"Unknown categories: {sorted(unknown)}")
    included, excluded = discover(Path(sympy.__file__).parent)
    destination = Path(destination)
    index_path = destination / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {"sympy": sympy.__version__, "categories": {}}
    start = time.monotonic()
    from concurrent.futures import ProcessPoolExecutor, as_completed
    # Each area gets its own process: upstream module globals cannot leak across areas.
    with ProcessPoolExecutor(max_workers=jobs, max_tasks_per_child=1) as pool:
        pending = {pool.submit(extract_category, c, paths, timeout, baseline): c
                   for c, paths in included.items() if not selected or c in selected}
        for future in as_completed(pending):
            category = pending[future]
            corpus = future.result()
            previous = index["categories"].get(category, {})
            summary = write_category(destination, category, corpus)
            index["categories"][category] = summary
            for shard in previous.get("shards", []):
                if shard["file"] not in {s["file"] for s in summary["shards"]}:
                    (destination / shard["file"]).unlink(missing_ok=True)
            index["categories"] = dict(sorted(index["categories"].items()))
            index.update(excludedFiles=excluded, timeoutSeconds=timeout, jobs=jobs,
                         lastRunSeconds=round(time.monotonic() - start, 3))
            index_path.write_text(json.dumps(index, indent=2, ensure_ascii=True, allow_nan=False) + "\n")
            print(f"{category}: {summary['cases']} cases, {summary['seconds']}s", file=sys.stderr, flush=True)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", nargs="?", default="tools/sympy-corpus/unittest")
    parser.add_argument("--only", action="append", default=[], help="Category names, comma-separated or repeatable; other shards are retained")
    parser.add_argument("--timeout", type=float, default=TEST_SECONDS)
    parser.add_argument("--jobs", type=int, default=4, help="Independent extraction processes")
    parser.add_argument("--baseline", help="Preserve all records/audits from already measured modules in a baseline corpus")
    parser.add_argument("--compact-audits", action="store_true", help="Losslessly combine repeated omission records without re-extraction")
    parser.add_argument("--refresh-state", action="store_true", help="Refresh tensor state and explicit custom-class exclusions in existing shards")
    args = parser.parse_args()
    if args.refresh_state:
        refresh_replay_state(args.destination, args.timeout)
    elif args.compact_audits:
        compact_audits(args.destination, args.only)
    else:
        main(args.destination, args.only, args.timeout, args.jobs, args.baseline)
