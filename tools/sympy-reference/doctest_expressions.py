# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Doctest examples that are not one call: the measured parts of a display, and the names it shows.

`Deriver.examples` stands between a doctest and the extractor's loop. An example that is a single
call, operator or attribute read passes through unchanged. Any other example is replaced by parts,
each of which the loop records like an example of its own:

- `a = f(x); a`: the statements run as setup, the last expression is the display
- `[f(i) for i in range(4)]`, `{i: f(i) for i in s}`: f(i) for every item
- `for p in f(n): print(p)`, `[p for p in f(n)]`: list(f(n))
- `for i in items: print(f(i))`: f(i) for every item, as printed text
- `f(x), g(x)`: every element of the tuple
- `a == b == c`, `p and q`: every comparison and every operand
- `f(x) is None`: f(x), whose value the doctest names
- `len(name)`, `list(name)`: the projection of the call that produced the name
- `f(*args)`: the call with the items of the tuple or list
- `f(x) == [1, 2]` between Python values: f(x), with the value SymPy returns
- `with assuming(Q.real(x)): print(ask(...))`: the body under the same assumptions

A displayed name is the call that produced its value, followed by the in-place operations applied
to it since (`M[0, 1] = 2`, `M.row_swap(0, 1)`), as long as the name still holds that object and
the object prints as it did after the last recorded operation.

An example yields either all of its parts as cases or one omission with a `detail`: when a part
cannot be recorded, the cases of the other parts are withdrawn.
"""

import ast
import base64
import builtins
import contextlib
import io
import re
import signal

import sympy

# Python builtins that the extractor's loop records as a projection of their operand.
PROJECTIONS = {"len", "list", "tuple", "set", "sorted", "dict"}
# A display expands to at most this many cases.
MAX_PARTS = 1000
# Contexts whose body is replayed under the same global state, with the fields of their cases.
CONTEXTS = {"assuming": {}, "evaluate": {"globalEvaluate": False}}
MISSING = object()

NO_REFERENCE = "SymPy 1.14 gives no usable expected value: the example raises"
PYTHON_VALUES = "Python operators, comparisons or attributes of Python values, not a SymPy operation"
PYTHON_IDENTITY = "Python identity (is) of two objects"
PYTHON_STATEMENT = "Python control flow or statements compute the printed value"
PYTHON_LITERAL = "Constant"
SINGLETON_REGISTRY = "an attribute of the singleton registry S names a constant: no operation to verify"
TOO_MANY = f"the display expands to more than {MAX_PARTS} cases"
ITERATOR_STATE = "next() draws from a Python iterator whose position earlier statements set"
PYTHON_NAME = "unbound-name: the name holds a Python value"
BUILT = "unbound-name: the name holds a value that Python statements build"
IMPORTED = "unbound-name: the name is imported or injected into the namespace, not bound by a call of the doctest"
ALIASED = "the iterator reuses the object it yields: the display shows the same Python object several times"
PYTHON_METHOD = "a method of a Python value (str, list, dict, set) computes the displayed value"
REFLECTED = "reflected operator dispatch: Python calls the reflected method of the right operand"
STATEFUL_RECEIVER = "the receiver is an object whose state the corpus does not serialize (a coset table, a Diophantine solution set)"
SAVED_OBJECT = "a Python builtin projects a saved SymPy object, not the result of a call"
RAISING_OPERATOR = "the documented exception comes from Python (an operator, a truth test or a name), not from a call"
NOT_AN_OPERATION = "a Python expression that is not a call, operator or attribute read"


class Omit(Exception):
    """The example, or a part of it, is not recorded; str() is the detail."""


class Part:
    """A piece of a doctest example that the extractor's loop records like an example."""

    def __init__(self, example, **attributes):
        self.source = example.source
        self.want = example.want
        self.options = example.options
        self.exc_msg = example.exc_msg
        self.__dict__.update(attributes)


class Value:
    """An argument of an in-place step given by its value instead of by an expression."""

    def __init__(self, value):
        self.value = value


class Binding:
    """A name, the record of the call that produced its value, and the value as it printed."""

    def __init__(self, record, value):
        self.record = record
        self.value = value
        self.text = printed(value)


class Unbound:
    """A name whose value no recorded call produced, with the reason."""

    def __init__(self, detail, value):
        self.detail = detail
        self.value = value


def printed(value):
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            return str(value)
    except Exception:
        return MISSING


def is_python_value(value):
    """Whether a value holds no SymPy object."""
    if isinstance(value, (list, tuple, set, frozenset)) and type(value).__module__ == "builtins":
        return all(is_python_value(v) for v in value)
    if isinstance(value, dict) and type(value).__module__ in ("builtins", "collections"):
        return all(is_python_value(k) and is_python_value(v) for k, v in value.items())
    module = type(value).__module__ or ""
    return not isinstance(value, sympy.Basic) and not module.startswith(("sympy", "mpmath")) and not (
        isinstance(value, type) and (value.__module__ or "").startswith("sympy"))


def aliasing_check(result):
    """ALIASED when a list or tuple of an iterator's items holds the same mutable object several times."""
    mutable = [item for item in result if isinstance(item, (list, dict, set))]
    return ALIASED if len({id(item) for item in mutable}) < len(mutable) else None


def target_names(target, path=()):
    """{name: index path} of an assignment target of names and nested tuples, or None."""
    if isinstance(target, ast.Name):
        return {target.id: path}
    if isinstance(target, (ast.Tuple, ast.List)) and target.elts:
        names = {}
        for index, element in enumerate(target.elts):
            inner = target_names(element, (*path, index))
            if inner is None or set(inner) & set(names):
                return None
            names.update(inner)
        return names
    return None


def printed_argument(node):
    """The argument of print(value), or the node itself."""
    if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "print"
            and len(node.args) == 1 and not node.keywords and not isinstance(node.args[0], ast.Starred)):
        return node.args[0]
    return node


def calls_next(node):
    return any(isinstance(n, ast.Name) and n.id == "next" for n in ast.walk(node))


def has_unpacking(call):
    return any(isinstance(a, ast.Starred) for a in call.args) or any(k.arg is None for k in call.keywords)


def display_names(node):
    """The names whose values a display shows, compares or projects."""
    names = set()

    def visit(part):
        if isinstance(part, ast.Name):
            names.add(part.id)
        elif isinstance(part, (ast.Tuple, ast.List)):
            for element in part.elts:
                visit(element)
        elif isinstance(part, ast.BoolOp):
            for value in part.values:
                visit(value)
        elif isinstance(part, ast.Compare):
            for operand in (part.left, *part.comparators):
                visit(operand)
        elif isinstance(part, ast.UnaryOp):
            visit(part.operand)
        elif isinstance(part, ast.Call) and isinstance(part.func, ast.Name) and len(part.args) == 1:
            if part.func.id in PROJECTIONS or part.func.id in ("print", "str", "repr"):
                visit(part.args[0])
    visit(node)
    return names


def shown_names(examples):
    """The names that the displays of a doctest show."""
    names = set()
    for example in examples:
        if not example.want.strip():
            continue
        try:
            statements = ast.parse(example.source.strip(), mode="exec").body
        except SyntaxError:
            continue
        if statements and isinstance(statements[-1], ast.Expr):
            names |= display_names(statements[-1].value)
        if len(statements) == 1 and item_member(statements[0]) is not None:
            names.add(statements[0].iter.id)
    return names


def item_member(statement):
    """The member of for item in name: print(item.member) or print(item.method(...)), or None."""
    if not (isinstance(statement, ast.For) and not statement.orelse and isinstance(statement.iter, ast.Name)
            and isinstance(statement.target, ast.Name) and len(statement.body) == 1 and isinstance(statement.body[0], ast.Expr)):
        return None
    shown = printed_argument(statement.body[0].value)
    member = shown.func if isinstance(shown, ast.Call) else shown
    if shown is statement.body[0].value or not (isinstance(member, ast.Attribute) and isinstance(member.value, ast.Name)
                                               and member.value.id == statement.target.id and not member.attr.startswith("_")):
        return None
    if isinstance(shown, ast.Call) and (has_unpacking(shown) or any(
            isinstance(n, ast.Name) and n.id == statement.target.id for a in [*shown.args, *shown.keywords] for n in ast.walk(a))):
        return None
    return shown


def read_back(examples):
    """The examples whose displayed value a later example reads as `_`."""
    kept, last = set(), None
    for example in examples:
        try:
            tree = ast.parse(example.source.strip(), mode="exec")
        except SyntaxError:
            continue
        if last is not None and any(isinstance(n, ast.Name) and n.id == "_" for n in ast.walk(tree)):
            kept.add(id(last))
        if example.want.strip() and example.exc_msg is None:
            last = example
    return kept


class Deriver:
    def __init__(self, extractor, cases, extraction):
        self.x = extractor
        self.cases = cases
        self.extraction = extraction
        self.fallback = None

    # ---- the loop's side -------------------------------------------------------------------------

    def examples(self, test, modname, globs, extra_public):
        """The examples of a doctest, with the displays that are not one call replaced by their parts."""
        self.modname, self.globs, self.extra_public = modname, globs, extra_public
        self.names = {}
        self.loop_names = set()
        self.shown = shown_names(test.examples)
        whole = read_back(test.examples)
        derivable = not modname.startswith("sympy.plotting")
        for example in test.examples:
            source = example.source.strip()
            self.want = example.want
            try:
                statements = ast.parse(source, mode="exec").body
            except SyntaxError:
                yield example
                continue
            try:
                node = ast.parse(source, mode="eval").body
            except SyntaxError:
                node = None
            wanted = (bool(example.want.strip()) and derivable and not example.options.get(self.x.doctest.SKIP)
                      and not re.fullmatch(r"[\w.]+\(\.\.\.\)", example.want.strip())
                      and (node is None or example.exc_msg is None))
            if not wanted:
                if node is not None and example.exc_msg is not None:
                    example.detail = RAISING_OPERATOR
                yield from self.setup(example, statements)
            elif node is None:
                yield from self.transaction(example, "statement-or-setup", lambda: self.statement(example, statements))
            else:
                pending = self.mutating(node) if isinstance(node, ast.Call) else None
                derived = False
                for part in self.transaction(example, "non-call-expression", lambda: self.display(example, node)):
                    derived = derived or part is not example
                    yield part
                if pending is not None and getattr(example, "executed", False):
                    pending()
                if derived and id(example) in whole:
                    # a later example reads `_`: the value of the whole display, which was recorded part by part
                    value, _ = self.guarded(lambda: [self.eval(node)])
                    if value is not None:
                        yield Part(example, redisplay=value[0])

    def detail(self, example):
        """The detail of a display the loop cannot record."""
        return getattr(example, "detail", None) or NOT_AN_OPERATION

    def not_sympy(self, example):
        """The detail of an operator, attribute or subscript of Python values; None when the measured
        operands are recorded instead."""
        if getattr(example, "detail", None):
            return example.detail
        if getattr(example, "fields", None) or getattr(example, "measured", None) is not None:
            return PYTHON_VALUES
        source = getattr(example, "tree", None)
        source = source.body if source is not None else ast.parse(example.source.strip(), mode="eval").body
        if isinstance(source, ast.Attribute):
            return self.attribute_detail(source)
        if getattr(example, "final", False):
            return PYTHON_VALUES
        if isinstance(source, ast.BinOp) and not calls_next(source) and self.is_reflecting(source.right):
            return REFLECTED
        plan = None
        try:
            if isinstance(source, ast.Compare) and len(source.ops) == 1 and not isinstance(source.ops[0], (ast.In, ast.NotIn)):
                plans = [self.operand(operand) for operand in (source.left, source.comparators[0])]
                if any(p[0] != "skip" for p in plans):
                    plan = ("seq", plans)
            elif isinstance(source, ast.Subscript):
                inner = self.operand(source)
                if inner[0] == "call":
                    plan = inner
        except Omit as error:
            return str(error)
        if plan is None or calls_next(source):
            return PYTHON_VALUES
        self.fallback = plan
        self.extraction["examined"] -= 1
        return None

    # ---- transactions ----------------------------------------------------------------------------

    def transaction(self, example, reason, parts):
        """Yield the parts of one example. The example ends as the cases of all its parts or as one
        omission: when a part is omitted, the cases of the other parts are withdrawn."""
        extraction = self.extraction
        cases, omitted, reasons, examined = len(self.cases), len(extraction["omitted"]), dict(extraction["reasons"]), extraction["examined"]
        count = setups = 0
        detail = None
        derived = False
        try:
            for part in parts():
                count += 1
                derived = derived or part is not example
                setups += getattr(part, "statement", None) is not None
                if count - setups > MAX_PARTS:
                    raise Omit(TOO_MANY)
                if count > 1 and part is not example:
                    # the parts of one example read the same `_`
                    part.continued = True
                yield part
                while self.fallback is not None:
                    plan, self.fallback = self.fallback, None
                    derived, recorded = True, count
                    for extra in self.run(example, plan):
                        count += 1
                        extra.final = extra.continued = True
                        if count - setups > MAX_PARTS:
                            raise Omit(TOO_MANY)
                        yield extra
                    if count == recorded:
                        count += 1
                        raise Omit(PYTHON_VALUES)
            if count == 0:
                raise Omit(PYTHON_VALUES)
        except Omit as error:
            detail = str(error)
            if count == 0:
                # nothing ran: the loop evaluates the example as it is and records the omission
                example.detail = detail
                yield example
                return
        records = extraction["omitted"][omitted:]
        unbuilt = [c["unsupportedArg"] for c in self.cases[cases:]
                   if "unsupportedArg" in c and (derived or c["fn"] in self.x.OPERATOR_FNS - {".__call__", ".__getitem__"})]
        if detail is None and unbuilt and not records:
            detail = "unserializable-input: " + unbuilt[0]
        if detail is None and (not records or (len(records) == 1 and len(self.cases) == cases)):
            return
        if detail is None:
            first = records[0]
            same = all((r["reason"], r.get("detail")) == (first["reason"], first.get("detail")) for r in records)
            if same and first.get("detail"):
                reason, detail = first["reason"], first["detail"]
            else:
                detail = "a part is omitted: " + first["reason"] + (": " + first["detail"] if first.get("detail") else "")
        del self.cases[cases:]
        del extraction["omitted"][omitted:]
        extraction["reasons"].clear()
        extraction["reasons"].update(reasons)
        if setups:
            extraction["reasons"]["statement-or-setup"] = extraction["reasons"].get("statement-or-setup", 0) + setups
        extraction["examined"] = examined + setups
        yield Part(example, omission=(reason, detail))

    # ---- statements ------------------------------------------------------------------------------

    def setup(self, example, statements):
        """Run an example without output, keeping track of the names it binds and changes in place."""
        pending = self.before(statements[0]) if len(statements) == 1 else None
        yield example
        if pending is not None and getattr(example, "executed", False):
            pending()

    def statement(self, example, statements):
        """The parts of a statement that prints."""
        if example.exc_msg is not None:
            raise Omit(NO_REFERENCE)
        simple = (ast.Assign, ast.AugAssign, ast.AnnAssign, ast.Expr, ast.Import, ast.ImportFrom, ast.Delete, ast.Pass)
        if len(statements) > 1 and isinstance(statements[-1], ast.Expr) and all(isinstance(s, simple) for s in statements):
            for statement in statements[:-1]:
                yield from self.setup(Part(example, want="", statement=ast.unparse(statement)), [statement])
            yield from self.run(example, self.plan(statements[-1].value, top=True))
            return
        statement = statements[0] if len(statements) == 1 else None
        if isinstance(statement, ast.With):
            yield from self.context(example, statement)
            return
        if isinstance(statement, ast.For) and not statement.orelse and len(statement.body) == 1 and isinstance(statement.body[0], ast.Expr):
            body = statement.body[0].value
            shown = printed_argument(body)
            same = isinstance(shown, ast.Name) and isinstance(statement.target, ast.Name) and shown.id == statement.target.id
            if calls_next(statement):
                raise Omit(ITERATOR_STATE)
            if same and shown is not body:
                # for p in f(n): print(p) shows the items as the iterator yields them
                yield from self.run(example, ("loop", statement.target, statement.iter, [], ("drawn", self.iterated(statement.iter)), True))
                return
            member = item_member(statement)
            record = self.item_record(statement.iter, member) if member is not None else None
            if record is not None:
                yield from self.run(example, ("loop", statement.target, statement.iter, [], ("member", member, record), True))
                return
            if not same:
                yield from self.run(example, ("loop", statement.target, statement.iter, [], self.shown_plan(body), True))
                return
        if (isinstance(statement, ast.For) and not statement.orelse and len(statement.body) == 1
                and isinstance(statement.body[0], ast.If) and not statement.body[0].orelse and len(statement.body[0].body) == 1
                and isinstance(statement.body[0].body[0], ast.Expr) and isinstance(statement.target, ast.Name)
                and not calls_next(statement)):
            shown = printed_argument(statement.body[0].body[0].value)
            if shown is not statement.body[0].body[0].value and isinstance(shown, ast.Name) and shown.id == statement.target.id:
                test = statement.body[0].test
                swept = self.sweep(example, statement.target, statement.iter, test)
                if swept is not None:
                    yield from swept
                    return
                condition = self.plan(test)
                if condition[0] in ("call", "seq"):
                    yield from self.run(example, ("loop", statement.target, statement.iter, [(test, condition)], ("skip",), True))
                    return
        raise Omit(PYTHON_STATEMENT)

    def sweep(self, example, target, iterable, test):
        """for n in range(...): if f(n, 2) and not g(n): print(n), over more integers than a display has parts:
        each predicate with the integers it returned True for and those it returned False for, as bitmaps. None
        when the loop is not of this form."""
        source, _ = self.guarded(lambda: [self.eval(iterable)])
        if source is None or not isinstance(source[0], range):
            return None
        values = source[0]
        operands = test.values if isinstance(test, ast.BoolOp) and isinstance(test.op, ast.And) else [test]
        if len(values) * len(operands) <= MAX_PARTS or values[0] < 0 or values[-1] < 0 or max(values[0], values[-1]) >= 2**53:
            return None
        predicates = []
        for operand in operands:
            negated = isinstance(operand, ast.UnaryOp) and isinstance(operand.op, ast.Not)
            call = operand.operand if negated else operand
            if not (isinstance(call, ast.Call) and isinstance(call.func, ast.Name) and not call.keywords):
                return None
            positions = [i for i, a in enumerate(call.args) if isinstance(a, ast.Name) and a.id == target.id]
            if len(positions) != 1 or not all(isinstance(a, ast.Constant) for i, a in enumerate(call.args) if i != positions[0]):
                return None
            predicates.append((call, negated, positions[0]))
        bitmaps, selected = {}, []
        codes = [compile(ast.fix_missing_locations(ast.Expression(call)), "<sweep>", "eval") for call, _, _ in predicates]
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                for value in values:
                    self.globs[target.id] = value
                    for index, (_, negated, _) in enumerate(predicates):
                        result = eval(codes[index], self.globs)
                        if type(result) is not bool:
                            raise Omit(PYTHON_STATEMENT)
                        block, offset = divmod(value, 65536)
                        bits = bitmaps.setdefault((index, result, block), bytearray())
                        byte, bit = divmod(offset, 8)
                        if byte >= len(bits):
                            bits.extend(bytes(byte + 1 - len(bits)))
                        bits[byte] |= 1 << bit
                        if result is negated:
                            break
                    else:
                        selected.append(value)
        except Omit:
            raise
        except Exception:
            raise Omit(NO_REFERENCE)
        if [str(v) for v in selected] != example.want.split():
            raise Omit(PYTHON_STATEMENT)
        return self.swept(example, predicates, bitmaps)

    def swept(self, example, predicates, bitmaps):
        """The parts of a sweep: each predicate at the lowest integer of a bitmap, with the bitmap."""
        for (index, _, block), bits in sorted(bitmaps.items(), key=lambda item: item[0]):
            call, _, position = predicates[index]
            start = block * 65536
            lowest = next(i * 8 + (v & -v).bit_length() - 1 for i, v in enumerate(bits) if v)
            args = [ast.Constant(start + lowest) if i == position else a for i, a in enumerate(call.args)]
            tree = ast.fix_missing_locations(ast.Expression(ast.Call(call.func, args, [])))
            yield Part(example, tree=tree, fields={"integerInputs": {
                "start": start, "bits": base64.b64encode(bytes(bits)).decode("ascii"), "position": position}})

    def iterated(self, source):
        """The measured expression whose items a loop draws: a call, an attribute or a bound name."""
        if isinstance(source, ast.Name) or (isinstance(source, ast.Attribute) and not source.attr.startswith("_")):
            return source
        if isinstance(source, ast.Call) and self.is_measured_call(source):
            return self.unstarred(source) if has_unpacking(source) else source
        raise Omit(PYTHON_STATEMENT)

    def shown_plan(self, body):
        """The plan of a statement that shows a value: print(f(x)) records f(x) as printed text."""
        shown = printed_argument(body)
        plan = self.plan(shown)
        if (shown is not body and plan[0] == "call" and plan[1] is shown and plan[2] is None and not plan[3]
                and isinstance(shown, ast.Call) and isinstance(shown.func, (ast.Name, ast.Attribute))):
            return ("call", body, None, {})
        return plan

    def context(self, example, statement):
        """with assuming(...): print(f(x)): the body under the same global state."""
        body = statement.body[0].value if len(statement.body) == 1 and isinstance(statement.body[0], ast.Expr) else None
        if body is None or len(statement.items) != 1 or statement.items[0].optional_vars is not None:
            raise Omit(PYTHON_STATEMENT)
        manager = statement.items[0].context_expr
        name = manager.func.id if isinstance(manager, ast.Call) and isinstance(manager.func, ast.Name) else None
        if name not in CONTEXTS or self.globs.get(name) is not getattr(sympy, name, MISSING):
            if name is not None and name.startswith("_"):
                raise Omit("a private context manager sets the global state")
            raise Omit("a context manager that the replay does not have sets the global state")
        if name == "evaluate" and not (len(manager.args) == 1 and isinstance(manager.args[0], ast.Constant)
                                      and manager.args[0].value is False):
            raise Omit(PYTHON_STATEMENT)
        plan = self.shown_plan(body)
        if plan[0] != "call":
            raise Omit(PYTHON_STATEMENT)
        plan = (*plan[:3], {**plan[3], **CONTEXTS[name]})
        with eval(compile(ast.Expression(manager), "<context>", "eval"), self.globs):
            yield from self.run(example, plan)

    def before(self, statement):
        """What a setup statement does to the names a later display shows: a function to call once it has run."""
        globs, names = self.globs, self.names
        if isinstance(statement, ast.Assign) and len(statement.targets) == 1:
            target, value = statement.targets[0], statement.value
            if isinstance(target, ast.Subscript) and isinstance(target.value, ast.Name):
                return self.in_place(target.value.id, ".__setitem__", [self.key(target.slice), value], [])
            if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name) and not target.attr.startswith("_"):
                return self.in_place(target.value.id, ".__setattr__", [ast.Constant(target.attr), value], [])
            targets = target_names(target)
            if targets is None or not set(targets) & self.shown:
                return self.mutating(value) if isinstance(value, ast.Call) else None
            if isinstance(target, ast.Name) and isinstance(value, ast.Name):
                source = names.get(value.id)

                def alias():
                    if source is not None and globs.get(target.id, MISSING) is source.value:
                        names[target.id] = source
                    else:
                        names.pop(target.id, None)
                return alias
            record, failure = self.guarded(lambda: self.producer(value))
            written = self.mutating(value) if isinstance(value, ast.Call) else None

            def bind():
                if written is not None:
                    written()
                for name, path in targets.items():
                    current = globs.get(name, MISSING)
                    if current is MISSING:
                        names.pop(name, None)
                    elif record is None:
                        # a literal list of results is not a Python value
                        names[name] = Unbound(BUILT if failure == PYTHON_NAME and not is_python_value(current) else failure, current)
                    elif path and "pick" in record:
                        names[name] = Unbound(BUILT, current)
                    else:
                        names[name] = Binding({**record, "pick": path[0] if len(path) == 1 else list(path)} if path else dict(record), current)
            return bind
        if isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
            call = statement.value
            if isinstance(call.func, ast.Attribute) and isinstance(call.func.value, ast.Name):
                if has_unpacking(call):
                    args = self.set_items(call)
                    return None if args is None else self.in_place(call.func.value.id, "." + call.func.attr, args, [])
                return self.in_place(call.func.value.id, "." + call.func.attr, call.args, call.keywords)
            return self.mutating(call)
        return None

    def guarded(self, compute):
        """(result, None) of a step that evaluates the doctest's expressions, or (None, detail)."""
        try:
            signal.alarm(self.x.ALARM_SECONDS)
            with contextlib.redirect_stdout(io.StringIO()):
                return compute(), None
        except Omit as error:
            return None, str(error)
        except (Exception, self.x.Timeout):
            return None, BUILT
        finally:
            signal.alarm(0)

    def key(self, node):
        """The subscript of an item assignment as an expression (a slice becomes slice(...))."""
        def convert(part):
            if isinstance(part, ast.Slice):
                bounds = [b if b is not None else ast.Constant(None) for b in (part.lower, part.upper, part.step)]
                return ast.Call(ast.Name("slice", ast.Load()), bounds, [])
            return part
        if isinstance(node, ast.Tuple):
            return ast.Tuple([convert(e) for e in node.elts], ast.Load())
        return convert(node)

    def serialized(self, node):
        return self.x.ser_arg(ast.fix_missing_locations(ast.Expression(node)).body, self.globs)

    def in_place(self, name, fn, args, keywords):
        """A method or item assignment that changes a bound name in place: a step of its record."""
        binding = self.names.get(name)
        if not isinstance(binding, Binding) or self.globs.get(name, MISSING) is not binding.value:
            return None
        if fn[1:].startswith("_") and fn not in (".__setitem__", ".__setattr__"):
            return None
        from sympy.polys.matrices import DomainMatrix
        from sympy.polys.matrices.ddm import DDM
        from sympy.polys.matrices.sdm import SDM
        assignable = isinstance(binding.value, (sympy.MatrixBase, sympy.NDimArray, DomainMatrix, DDM, SDM))

        def step():
            self.x.DUMMY_IDS.clear()
            return {"fn": fn, "args": [self.x.ser(a.value) if isinstance(a, Value) else self.serialized(a) for a in args],
                    "kwargs": {k.arg: self.serialized(k.value) for k in keywords}, "inPlace": True}
        operation, _ = self.guarded(step)
        before = binding.text

        def record():
            after = printed(binding.value)
            if after == before:
                # the call changed nothing that the name shows
                return
            if operation is None or (fn == ".__setitem__" and not assignable) \
                    or any(key in binding.record for key in ("mutatedArgument", "pick", "post", "unsupportedArg")):
                binding.text = MISSING
                return
            binding.record = {**binding.record, "resultOperations": [*binding.record.get("resultOperations", []), operation]}
            binding.text = after
        return record

    def set_items(self, call):
        """The arguments of s.update(*other) where the unpacked names hold sets: their items, whose order the
        call does not depend on; None for any other unpacking."""
        args = []
        for argument in call.args:
            if not isinstance(argument, ast.Starred):
                args.append(argument)
                continue
            value = self.safe_value(argument.value)
            if not isinstance(value, (set, frozenset)) or call.func.attr != "update":
                return None
            args.extend(Value(item) for item in sorted(value, key=str))
        return None if call.keywords else args

    def record_of(self, name):
        """The record of the call and the in-place operations that produced the value of a name, or None."""
        if name not in self.names:
            return None
        return self.guarded(lambda: self.lookup(name))[0]

    def stateful(self, record, call):
        """s(2, 3), s.dict_iterator() of a name that holds a Diophantine solution set: the call that built the
        set, the in-place operations applied to it, then this method. None when the name is not such a set or
        its state is not recorded."""
        from sympy.solvers.diophantine.diophantine import DiophantineSolutionSet
        source = record.get("selfSrc", "")
        if not source.isidentifier() or not isinstance(self.globs.get(source), DiophantineSolutionSet) or has_unpacking(call):
            return None
        bound = self.record_of(source)
        if bound is None or any(key in bound for key in ("pick", "post", "mutatedArgument", "unsupportedArg", "iteratorItem")):
            return None

        def step():
            self.x.DUMMY_IDS.clear()
            return {"fn": record["fn"], "args": [self.serialized(a) for a in call.args],
                    "kwargs": {k.arg: self.serialized(k.value) for k in call.keywords}}
        operation, _ = self.guarded(step)
        if operation is None:
            return None
        return {**bound, "resultOperations": [*bound.get("resultOperations", []), operation]}

    def item_record(self, iterable, member):
        """for item in name: print(item.table), where the name holds a list of coset tables that a recorded
        call returned: the record of that call, to which each part adds the member of one item. None when the
        loop is not of this form."""
        from sympy.combinatorics.coset_table import CosetTable
        if member is None:
            return None
        value = self.globs.get(iterable.id)
        if not isinstance(value, (list, tuple)) or not value or not all(isinstance(item, CosetTable) for item in value):
            return None
        bound = self.record_of(iterable.id)
        if bound is None or any(key in bound for key in ("pick", "post", "resultOperations", "mutatedArgument", "unsupportedArg", "iteratorItem")):
            return None
        return bound

    def mutating(self, call):
        """ddm_iadd(a, b) writes into an argument: a name passed to it reads the argument back."""
        globs, names = self.globs, self.names
        if not (isinstance(call.func, ast.Name) and (call.func.id.startswith("ddm_i") or call.func.id in self.x.MUTATING_FUNCTIONS)):
            return None
        written = [a.id if isinstance(a, ast.Name) and a.id in self.shown else None for a in call.args]
        if not any(written) or has_unpacking(call):
            return None
        if self.x.public_api_reason(call.func.id, globs, self.extra_public):
            return None

        def snapshot():
            self.x.DUMMY_IDS.clear()
            return {"fn": call.func.id, "args": [self.x.ser_arg(a, globs) for a in call.args],
                    "kwargs": {k.arg: self.x.ser_arg(k.value, globs) for k in call.keywords}}
        record, _ = self.guarded(snapshot)
        texts = [printed(globs.get(name, MISSING)) if name else MISSING for name in written]

        def bind():
            for index, name in enumerate(written):
                if name and name in globs and printed(globs[name]) != texts[index]:
                    names[name] = Binding({**record, "mutatedArgument": index}, globs[name]) if record else Unbound(BUILT, globs[name])
        return bind

    # ---- expressions -----------------------------------------------------------------------------

    def display(self, example, node):
        """The parts of a displayed expression; the example itself when the loop records it as it is."""
        plan = self.plan(node, top=True)
        if plan[0] == "name" and len(plan) == 4:
            # len(name): the loop projects the bound call, or omits the projection of a saved object
            record, _ = self.guarded(lambda: self.lookup(plan[1]))
            if record is not None and self.projectable(plan[1], record):
                example.bound = record
            yield example
        elif isinstance(node, ast.Name):
            record, example.detail = self.guarded(lambda: self.lookup(plan[1]))
            if record is not None:
                example.bound = record
            yield example
        elif plan[0] == "call" and plan[1] is node and plan[2] is None and not plan[3]:
            yield example
        else:
            yield from self.run(example, plan)

    def projectable(self, name, record):
        """Whether len(name), list(name) project the Python collection or iterator that a call returned."""
        from collections.abc import Iterator
        value = self.globs.get(name)
        return (isinstance(value, (list, tuple, set, frozenset, dict, Iterator)) and type(value).__module__ in ("builtins", "itertools")
                and not any(key in record for key in ("post", "mutatedArgument", "unsupportedArg")))

    def eval(self, node):
        return eval(compile(ast.fix_missing_locations(ast.Expression(node)), "<part>", "eval"), self.globs)

    def safe_value(self, node):
        """The value of a name, constant or attribute chain of names; MISSING for anything that computes."""
        probe = node
        while isinstance(probe, ast.Attribute):
            probe = probe.value
        if not isinstance(probe, (ast.Name, ast.Constant)):
            return MISSING
        try:
            return self.eval(node)
        except Exception:
            return MISSING

    def is_python_node(self, node):
        """Whether an expression evaluates to a value that holds no SymPy object."""
        value = self.safe_value(node)
        if value is MISSING:
            value = self.guarded(lambda: [self.eval(node)])[0]
            if value is None:
                return False
            value = value[0]
        return is_python_value(value)

    def is_reflecting(self, node):
        """Whether the right operand of a Python value is a SymPy object other than an expression or a matrix."""
        value = self.safe_value(node)
        if value is MISSING:
            value = self.guarded(lambda: [self.eval(node)])[0]
            if value is None:
                return False
            value = value[0]
        return not is_python_value(value) and not isinstance(value, (sympy.Expr, sympy.MatrixBase))

    def plan(self, node, top=False):
        """How an expression is recorded:

        ("call", evaluated node, measured node or None, fields), ("name", id[, projection, node]),
        ("skip",), ("seq", plans) or ("loop", target, iterable, conditions, element plan, keep)."""
        if isinstance(node, ast.Constant):
            if top:
                raise Omit(PYTHON_LITERAL)
            return ("skip",)
        if isinstance(node, ast.Name):
            return ("name", node.id)
        if isinstance(node, (ast.Tuple, ast.List)):
            if top and self.modname in self.x.TUPLE_ASSIGNMENT_MODULES:
                raise Omit(BUILT)
            plans = [("name", element.id, None, None, True) if isinstance(element, ast.Name) else self.plan(element)
                     for element in node.elts]
            if all(plan[0] == "skip" for plan in plans):
                if top:
                    raise Omit(PYTHON_LITERAL)
                return ("skip",)
            return ("seq", plans)
        if isinstance(node, (ast.ListComp, ast.SetComp, ast.GeneratorExp, ast.DictComp)):
            return self.comprehension(node)
        if isinstance(node, ast.Call):
            return self.call(node, top)
        if isinstance(node, ast.Compare):
            return self.comparison(node)
        if isinstance(node, ast.BoolOp):
            plans = [self.plan(value) for value in node.values]
            if any(plan[0] == "skip" for plan in plans):
                raise Omit(PYTHON_VALUES)
            return ("seq", plans)
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            return self.plan(node.operand)
        if isinstance(node, ast.Attribute):
            if node.attr.startswith("_"):
                raise Omit(self.attribute_detail(node))
            return ("call", node, None, {})
        if isinstance(node, ast.Subscript):
            if (isinstance(node.slice, ast.Slice) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name)
                    and node.value.func.id in ("list", "tuple") and self.is_builtin(node.value.func.id)):
                raise Omit("a Python slice of the Python list of a result")
            return ("call", node, None, {})
        if isinstance(node, ast.BinOp) and isinstance(node.left, ast.Constant) and isinstance(node.left.value, str):
            if top and isinstance(node.right, ast.Call):
                return ("call", node, None, {})
            raise Omit("Python string formatting of several values")
        if isinstance(node, (ast.BinOp, ast.UnaryOp)):
            return ("call", node, None, {})
        raise Omit(f"a Python {type(node).__name__} expression")

    def is_builtin(self, name):
        return name not in self.globs and name not in self.loop_names and hasattr(builtins, name)

    def is_measured_call(self, node):
        """Whether a call names a function or method of the doctest's namespace (not a Python builtin)."""
        if isinstance(node.func, ast.Attribute):
            receiver = self.safe_value(node.func.value)
            return receiver is MISSING or not is_python_value(receiver) or isinstance(receiver, type)
        if isinstance(node.func, ast.Name):
            return not self.is_builtin(node.func.id)
        return isinstance(node.func, ast.Call)

    def call(self, node, top):
        name = node.func.id if isinstance(node.func, ast.Name) else None
        builtin = name is not None and self.is_builtin(name)
        if builtin and name in PROJECTIONS and len(node.args) == 1 and not node.keywords and not isinstance(node.args[0], ast.Starred):
            inner = node.args[0]
            # len(list(f(x))): the length of what f(x) iterates
            while (name == "len" and isinstance(inner, ast.Call) and isinstance(inner.func, ast.Name)
                   and inner.func.id in ("list", "tuple") and self.is_builtin(inner.func.id)
                   and len(inner.args) == 1 and not inner.keywords):
                inner = inner.args[0]
            if isinstance(inner, ast.Call) and self.is_measured_call(inner) and not has_unpacking(inner):
                return ("call", node, None, {})
            if isinstance(inner, ast.Attribute) and not inner.attr.startswith("_"):
                return ("call", node, None, {})
            if isinstance(inner, ast.Name) and node.args[0] is inner:
                return ("name", inner.id, name, node)
            raise Omit(f"Python {name}() of a value that Python statements build")
        if builtin and name == "print":
            if top:
                return ("call", node, None, {})
            raise Omit(PYTHON_STATEMENT)
        if builtin and name == "next":
            if top:
                return ("call", node, None, {})
            raise Omit(ITERATOR_STATE)
        if builtin and not top:
            raise Omit(f"the Python builtin {name}() computes the displayed value")
        if not top and isinstance(node.func, ast.Attribute) and not self.is_measured_call(node):
            raise Omit(PYTHON_VALUES)
        if has_unpacking(node) and isinstance(node.func, (ast.Name, ast.Attribute)):
            return ("call", self.unstarred(node), None, {})
        return ("call", node, None, {})

    def unstarred(self, call):
        """f(*args, **options) with the items of the tuple, list or dict written out."""
        args, keywords = [], []
        for argument in call.args:
            if not isinstance(argument, ast.Starred):
                args.append(argument)
                continue
            if isinstance(argument.value, (ast.Tuple, ast.List)):
                args.extend(argument.value.elts)
                continue
            value = self.safe_value(argument.value)
            if value is MISSING and not calls_next(argument.value):
                # e.args[1:], P(...).vertices: the tuple or list that the expression computes
                value = self.guarded(lambda: self.eval(argument.value))[0]
            if not isinstance(value, (tuple, list, sympy.Tuple)):
                raise Omit("a call unpacks a Python iterator into its arguments")
            args.extend(ast.Subscript(argument.value, ast.Constant(i), ast.Load()) for i in range(len(value)))
        for keyword in call.keywords:
            if keyword.arg is not None:
                keywords.append(keyword)
                continue
            literal = keyword.value
            if (isinstance(literal, ast.Call) and isinstance(literal.func, ast.Name) and literal.func.id == "dict"
                    and not literal.args and all(k.arg is not None for k in literal.keywords)):
                keywords.extend(literal.keywords)
                continue
            value = self.safe_value(literal)
            if not isinstance(value, dict) or not all(isinstance(k, str) for k in value):
                raise Omit("a call unpacks a Python mapping into its keywords")
            keywords.extend(ast.keyword(k, ast.Subscript(literal, ast.Constant(k), ast.Load())) for k in value)
        return ast.fix_missing_locations(ast.Call(call.func, args, keywords))

    def comprehension(self, node):
        if len(node.generators) != 1 or node.generators[0].is_async or target_names(node.generators[0].target) is None:
            raise Omit("a Python comprehension with several loops")
        loop = node.generators[0]
        if calls_next(node):
            raise Omit(ITERATOR_STATE)
        element = node.value if isinstance(node, ast.DictComp) else node.elt
        same = isinstance(element, ast.Name) and isinstance(loop.target, ast.Name) and element.id == loop.target.id
        conditions = [self.plan(condition) for condition in loop.ifs]
        if any(plan[0] not in ("call", "seq") for plan in conditions):
            raise Omit("a Python condition selects the items of the comprehension")
        if same and not conditions:
            if not isinstance(node, ast.ListComp):
                raise Omit(PYTHON_VALUES)
            # [p for p in f(n)]: list(f(n))
            plan = self.plan(ast.Call(ast.Name("list", ast.Load()), [loop.iter], []))
            if plan[0] != "call":
                raise Omit(PYTHON_VALUES)
            return plan
        copied = (isinstance(element, ast.Call) and isinstance(element.func, ast.Name) and element.func.id in ("list", "tuple")
                  and self.is_builtin(element.func.id) and len(element.args) == 1 and not element.keywords
                  and isinstance(element.args[0], ast.Name) and isinstance(loop.target, ast.Name)
                  and element.args[0].id == loop.target.id)
        if copied and not conditions and isinstance(node, ast.ListComp) and isinstance(loop.iter, ast.Call):
            return ("loop", loop.target, loop.iter, [], ("drawn", self.iterated(loop.iter)), False)
        inner = ("skip",) if same else self.plan(element)
        if inner[0] == "skip" and not conditions:
            raise Omit(PYTHON_VALUES)
        return ("loop", loop.target, loop.iter, list(zip(loop.ifs, conditions)), inner, False)

    def comparison(self, node):
        operands = [node.left, *node.comparators]
        if len(node.ops) == 1 and isinstance(node.ops[0], (ast.Is, ast.IsNot)):
            value = self.safe_value(node.comparators[0])
            from sympy.core.singleton import Singleton
            named = value is None or isinstance(value, bool) or isinstance(type(value), Singleton)
            if isinstance(node.ops[0], ast.Is) and named and self.want.strip() == "True":
                # f(x) is None: the doctest names the value of f(x)
                plan = self.plan(node.left)
                if plan[0] == "call" or (plan[0] == "name" and self.guarded(lambda: self.lookup(plan[1]))[0] is not None):
                    return plan
            raise Omit(PYTHON_IDENTITY)
        if len(node.ops) == 1:
            if isinstance(node.ops[0], (ast.In, ast.NotIn)) and isinstance(node.comparators[0], (ast.Tuple, ast.List, ast.Set)):
                raise Omit("Python membership (in) of the result in a Python collection of alternatives")
            return ("call", node, None, {})
        if not all(isinstance(op, ast.Eq) for op in node.ops) or self.want.strip() != "True":
            raise Omit("a Python chained comparison")
        # a == b == c: a == b and b == c
        return ("seq", [("call", ast.Compare(left, [ast.Eq()], [right]), None, {}) for left, right in zip(operands, operands[1:])])

    def operand(self, node):
        """An operand of Python values: its measured call, or nothing to record."""
        if isinstance(node, ast.Name):
            # a name is recorded when a call of the doctest produced its value
            return ("name", node.id, None, None, "operand")
        if isinstance(node, ast.Call) and (self.is_measured_call(node) or isinstance(node.func, ast.Name)):
            plan = self.plan(node)
            return plan if plan[0] == "call" else ("skip",)
        if isinstance(node, ast.Attribute) and not node.attr.startswith("_"):
            return ("call", node, None, {})
        if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Constant) and type(node.slice.value) is int:
            # f(x)[0], p.array_form[1]: the item of the measured result
            inner = self.operand(node.value) if isinstance(node.value, (ast.Call, ast.Attribute)) else ("skip",)
            if inner[0] == "call" and not inner[3]:
                return ("call", node, inner[2] if inner[2] is not None else inner[1], {"pick": node.slice.value})
        return ("skip",)

    def attribute_detail(self, node):
        if node.attr.startswith("_"):
            return f"private-attribute:{node.attr}"
        from sympy.core.singleton import SingletonRegistry
        if isinstance(self.safe_value(node.value), SingletonRegistry):
            return SINGLETON_REGISTRY
        return PYTHON_VALUES

    def run(self, example, plan):
        """Yield the parts of a plan."""
        kind = plan[0]
        if kind == "call":
            plan = self.named(plan)
            measured = plan[2] if plan[2] is not None else plan[1]
            checks = []
            projected = self.x.builtin_projection(measured, self.globs) if plan[2] is None else None
            if projected is not None:
                # list(f(x)): the loop records the projection, the receiver of f is checked here
                if projected[0] in ("list", "tuple"):
                    checks.append(aliasing_check)
                measured = projected[1]
            receiver = measured.func.value if isinstance(measured, ast.Call) and isinstance(measured.func, ast.Attribute) else (
                measured.value if isinstance(measured, (ast.Attribute, ast.Subscript)) else None)
            if receiver is not None:
                if isinstance(measured, ast.Call) and not self.is_measured_call(measured):
                    raise Omit(PYTHON_METHOD)
                from sympy.combinatorics.coset_table import CosetTable
                from sympy.solvers.diophantine.diophantine import DiophantineSolutionSet
                if isinstance(self.safe_value(receiver), (CosetTable, DiophantineSolutionSet)):
                    raise Omit(STATEFUL_RECEIVER)
                if isinstance(measured, ast.Call) and self.safe_value(receiver) is MISSING and not calls_next(receiver):
                    # f(x).items(): a method of the Python value that f returns
                    checks.append(lambda result: PYTHON_METHOD if self.is_python_node(receiver) else None)
            if isinstance(measured, ast.BinOp):
                reflected = lambda: self.is_python_node(measured.left) and self.is_reflecting(measured.right)
                if self.safe_value(measured.left) is MISSING and not calls_next(measured):
                    checks.append(lambda result: REFLECTED if reflected() else None)
                elif reflected():
                    raise Omit(REFLECTED)
            check = (lambda result: next((d for d in (c(result) for c in checks) if d), None)) if checks else None
            yield Part(example, tree=ast.fix_missing_locations(ast.Expression(plan[1])), measured=plan[2], fields=plan[3], check=check)
        elif kind == "drawn":
            # the item that the loop just drew from the iterator of a measured call
            item = ast.Name(plan[2], ast.Load())
            tree = ast.fix_missing_locations(ast.Expression(item))
            if plan[4] is not None:
                yield Part(example, tree=tree, bound={**plan[4], "iteratorItem": plan[3]})
            else:
                yield Part(example, tree=tree, measured=plan[1], fields={"iteratorItem": plan[3]})
        elif kind == "name":
            record, detail = self.guarded(lambda: self.lookup(plan[1]))
            name = ast.Name(plan[1], ast.Load())
            if record is None and len(plan) == 5 and (plan[4] == "operand" or detail == PYTHON_NAME or plan[1] in self.loop_names):
                # an input of the doctest shown next to its results
                return
            if len(plan) == 2 or plan[2] is None:
                # the loop also knows the name of the assignment just before
                yield Part(example, tree=ast.fix_missing_locations(ast.Expression(name)), bound=record, detail=detail)
                return
            # len(name), list(name): the loop projects the result of the bound call
            if record is None:
                raise Omit(detail)
            if not self.projectable(plan[1], record):
                raise Omit(SAVED_OBJECT)
            yield Part(example, tree=ast.fix_missing_locations(ast.Expression(plan[3])), bound=record)
        elif kind == "seq":
            for inner in plan[1]:
                yield from self.run(example, inner)
        elif kind == "loop":
            yield from self.loop(example, *plan[1:])

    def named(self, plan):
        """The plan with a loop variable that holds a function replaced by the name of the function."""
        wrapped = plan[1]
        node = plan[2] if plan[2] is not None else printed_argument(wrapped)
        if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in self.loop_names):
            return plan
        function = self.globs.get(node.func.id)
        name = getattr(function, "__name__", None)
        if not isinstance(name, str) or self.globs.get(name, MISSING) is not function:
            return plan
        call = ast.fix_missing_locations(ast.Call(ast.Name(name, ast.Load()), node.args, node.keywords))
        if plan[2] is None and wrapped is node:
            return ("call", call, None, plan[3])
        if plan[2] is None:
            return ("call", ast.fix_missing_locations(ast.Call(wrapped.func, [call], [])), None, plan[3])
        return plan

    def loop(self, example, target, iterable, conditions, inner, keep):
        globs = self.globs
        names = list(target_names(target))
        saved = {name: globs.get(name, MISSING) for name in names}
        outer = set(self.loop_names)
        self.loop_names |= set(names)
        bound = None
        if inner[0] == "drawn" and isinstance(inner[1], ast.Name):
            # the items of a name that a call of the doctest produced
            bound = self.lookup(inner[1].id)
            if any(key in bound for key in ("pick", "post", "resultOperations", "mutatedArgument", "unsupportedArg", "iteratorItem")):
                raise Omit(BUILT)

        source, _ = self.guarded(lambda: [self.eval(iterable)])
        if source is not None and isinstance(source[0], range) and len(source[0]) > MAX_PARTS:
            raise Omit(TOO_MANY)
        iterator, _ = self.guarded(lambda: iter(source[0]))
        if iterator is None:
            raise Omit(NO_REFERENCE)
        assign = compile(ast.fix_missing_locations(ast.Module(
            [ast.Assign([target], ast.Name("__item__", ast.Load()))], [])), "<loop>", "exec")
        count = 0
        position = -1
        try:
            while True:
                # the items are drawn one by one: an iterator may reuse the object it yields
                drawn, _ = self.guarded(lambda: [next(iterator, MISSING)])
                if drawn is None:
                    raise Omit(NO_REFERENCE)
                if drawn[0] is MISSING:
                    break
                globs["__item__"] = drawn[0]
                position += 1
                exec(assign, globs)
                for name in names:
                    self.names.pop(name, None)
                selected = True
                for node, plan in conditions:
                    count += 1
                    yield from self.run(example, plan)
                    selected = selected and bool(self.guarded(lambda: self.eval(node))[0])
                if selected and inner[0] == "drawn":
                    yield from self.run(example, ("drawn", inner[1], names[0], count, bound))
                    count += 1
                elif selected and inner[0] == "member":
                    # item.member of the item at this position of the list that the recorded call returned
                    member, record = inner[1], inner[2]
                    call = member if isinstance(member, ast.Call) else None
                    self.x.DUMMY_IDS.clear()
                    step = {"fn": "." + (call.func if call else member).attr, "pick": position,
                            "args": [self.serialized(a) for a in call.args] if call else [],
                            "kwargs": {k.arg: self.serialized(k.value) for k in call.keywords} if call else {}}
                    count += 1
                    yield Part(example, tree=ast.fix_missing_locations(ast.Expression(member)),
                               bound={**record, "resultOperations": [step]})
                elif selected and inner[0] != "skip":
                    count += 1
                    yield from self.run(example, inner)
        finally:
            self.loop_names = outer
            globs.pop("__item__", None)
            if not keep:
                for name, value in saved.items():
                    if value is MISSING:
                        globs.pop(name, None)
                    else:
                        globs[name] = value
        if not count:
            raise Omit("comprehension over no items")

    # ---- names -----------------------------------------------------------------------------------

    def producer(self, node):
        """The record of the call, operator, attribute or item that produces a value."""
        x, globs = self.x, self.globs
        if calls_next(node):
            raise Omit(ITERATOR_STATE)
        pick = post = None
        if (isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Constant) and type(node.slice.value) is int
                and isinstance(node.value, ast.Call) and self.is_measured_call(node.value)):
            pick, node = node.slice.value, node.value
        elif (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in PROJECTIONS and self.is_builtin(node.func.id)
              and len(node.args) == 1 and not node.keywords and isinstance(node.args[0], ast.Call) and self.is_measured_call(node.args[0])):
            post, node = node.func.id, node.args[0]
        elif (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in PROJECTIONS and self.is_builtin(node.func.id)
              and len(node.args) == 1 and not node.keywords and isinstance(node.args[0], ast.Name) and node.args[0].id in self.names):
            # values = list(values): the projection of the call that produced the name
            record = self.lookup(node.args[0].id)
            if not self.projectable(node.args[0].id, record) or "pick" in record or "resultOperations" in record:
                raise Omit(SAVED_OBJECT)
            if x.iterator_position(globs[node.args[0].id], {}) != 0:
                raise Omit(ITERATOR_STATE)
            return {**record, "post": node.func.id}
        if isinstance(node, ast.Call) and has_unpacking(node):
            node = self.unstarred(node)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            record, call = {"fn": node.func.id}, node
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            record, call = {"fn": "." + node.func.attr, "selfSrc": ast.unparse(node.func.value)}, node
        else:
            synthetic = x.synthetic_call(node)
            if synthetic is None:
                value = self.safe_value(node)
                if isinstance(node, (ast.Constant, ast.List, ast.Tuple, ast.Dict, ast.Set)) or (value is not MISSING and is_python_value(value)):
                    raise Omit(PYTHON_NAME)
                raise Omit(BUILT)
            name, receiver, arguments = synthetic
            record = {"fn": "." + name, "selfSrc": ast.unparse(receiver), "synthetic": True}
            call = ast.fix_missing_locations(ast.Call(ast.Attribute(receiver, name, ast.Load()), arguments, []))
        reason = x.public_api_reason(record["fn"], globs, self.extra_public)
        if reason is None and re.match(r"_[A-Za-z]", record.get("selfSrc", "")):
            reason = "private-api"
        if reason == "private-api" or (reason and record["fn"].lstrip(".").startswith("_")):
            raise Omit("unbound-name: the name holds the result of a private function or method")
        if reason == "not-exported-api" and not record["fn"].startswith("."):
            # a public function of another in-scope module, or a saved callable SymPy object (K = GF(5); K(3))
            resolved = x.resolve_callee(record["fn"], globs)
            if "fn" in resolved:
                record["fn"], reason = resolved["fn"], None
            elif resolved.get("call"):
                record, reason = {"fn": ".__call__", "selfSrc": record["fn"]}, None
            elif resolved["reason"] == "private-api":
                raise Omit("unbound-name: the name holds the result of a private function or method")
            else:
                raise Omit("unbound-name: the name holds the result of " + resolved["detail"])
        if reason == "not-exported-api":
            raise Omit("unbound-name: the name holds the result of a function that SymPy does not export")
        if reason:
            raise Omit(PYTHON_NAME)
        from sympy.assumptions import global_assumptions
        try:
            x.serialize_call(record, call, globs, list(global_assumptions))
        except x.Unsupported as error:
            record.pop("selfSrc", None)
            record["unsupportedArg"] = str(error)
        except (x.PythonRuntime, x.NotSympy):
            raise Omit(PYTHON_NAME)
        record.pop("synthetic", None)
        if pick is not None:
            record["pick"] = pick
        if post is not None:
            record["post"] = post
        return record

    def lookup(self, name):
        """The record of the call that produced the value a name shows."""
        current = self.globs.get(name, MISSING)
        binding = self.names.get(name)
        if current is MISSING:
            raise Omit(NO_REFERENCE)
        if binding is None:
            raise Omit(PYTHON_NAME if is_python_value(current) else IMPORTED)
        if binding.value is not current:
            raise Omit("reassigned-name: Python statements rebound the name after the call that produced its value")
        if isinstance(binding, Unbound):
            raise Omit(binding.detail)
        if binding.text is MISSING or printed(current) != binding.text:
            raise Omit("changed-value: Python statements changed the value in place after the call that produced it")
        return dict(binding.record)
