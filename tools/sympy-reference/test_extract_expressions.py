# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Doctest displays that are not one call: their parts, the names they show and their omission details."""

import doctest
import signal
import tempfile
import textwrap
import unittest
from pathlib import Path
from unittest.mock import patch

import sympy
from corpus_shards import read_doctest
import doctest_expressions as expressions
import extract_doctest as extract


def extract_examples(source, module="sympy.core.expr"):
    parser = doctest.DocTestParser()
    tests = [parser.get_doctest(textwrap.dedent(source), {}, module, None, 0)]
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
    extraction = corpus["extraction"]
    assert extraction["examined"] == len(corpus["cases"]) + sum(extraction["reasons"].values()), extraction
    return corpus


class ExpressionTests(unittest.TestCase):
    def cases(self, source, **options):
        corpus = extract_examples(source, **options)
        self.assertEqual(corpus["extraction"]["omitted"], [])
        return corpus["cases"]

    def omission(self, source, **options):
        corpus = extract_examples(source, **options)
        self.assertEqual(corpus["cases"], [])
        record, = corpus["extraction"]["omitted"]
        return record["reason"], record.get("detail")

    def test_statements_before_a_display_run_as_setup(self):
        corpus = extract_examples("""
            >>> x = Symbol('x')
            >>> a = factorial(4); a
            24
            >>> b = (x + 1); b.as_coeff_Add()
            (1, x)
        """)
        first, second = corpus["cases"]
        self.assertEqual((first["fn"], first["args"], first["expected"]), ("factorial", [extract.ser(4)], "24"))
        self.assertEqual((second["fn"], second["expected"]), (".as_coeff_Add", "(1, x)"))
        self.assertEqual(first["src"], "a = factorial(4); a")
        self.assertEqual(corpus["extraction"]["reasons"], {"statement-or-setup": 3})

    def test_a_comprehension_records_every_item(self):
        cases = self.cases("""
            >>> [factorial(n) for n in range(4)]
            [1, 1, 2, 6]
            >>> {i: isprime(i) for i in (4, 5)}
            {4: False, 5: True}
        """)
        self.assertEqual([(c["fn"], c["args"], c["expected"]) for c in cases], [
            *(("factorial", [extract.ser(n)], str(sympy.factorial(n))) for n in range(4)),
            ("isprime", [extract.ser(4)], "False"), ("isprime", [extract.ser(5)], "True")])
        self.assertEqual({c["src"] for c in cases[:4]}, {"[factorial(n) for n in range(4)]"})

    def test_a_condition_of_a_comprehension_is_recorded_for_every_item(self):
        cases = self.cases("""
            >>> [n for n in range(4) if isprime(n)]
            [2, 3]
            >>> [factorial(n) for n in range(5) if isprime(n)]
            [2, 6]
        """)
        self.assertEqual([(c["fn"], c["args"], c["expected"]) for c in cases[:4]],
                         [("isprime", [extract.ser(n)], str(sympy.isprime(n))) for n in range(4)])
        self.assertEqual([(c["fn"], c["expected"]) for c in cases[4:]], [
            ("isprime", "False"), ("isprime", "False"), ("isprime", "True"), ("factorial", "2"),
            ("isprime", "True"), ("factorial", "6"), ("isprime", "False")])

    def test_iterated_results_are_projected_or_drawn_one_by_one(self):
        cases = self.cases("""
            >>> [p for p in primerange(2, 8)]
            [2, 3, 5, 7]
            >>> list(primerange(2, 8))
            [2, 3, 5, 7]
            >>> len(list(primerange(2, 8)))
            4
            >>> sorted(divisors(6, generator=True))
            [1, 2, 3, 6]
            >>> for p in primerange(2, 6):
            ...     print(p)
            2
            3
            5
            >>> len(divisors(6))
            4
        """)
        self.assertEqual([(c["fn"], c.get("post"), c.get("iteratorItem"), c["expected"]) for c in cases], [
            ("primerange", "list", None, "[2, 3, 5, 7]"), ("primerange", "list", None, "[2, 3, 5, 7]"),
            ("primerange", "len", None, "4"), ("divisors", "sorted", None, "[1, 2, 3, 6]"),
            ("primerange", None, 0, "2"), ("primerange", None, 1, "3"), ("primerange", None, 2, "5"),
            ("divisors", "len", None, "4")])
        self.assertEqual(cases[4]["args"], [extract.ser(2), extract.ser(6)])

    def test_an_iterator_that_reuses_its_list_is_drawn_or_omitted(self):
        def reusing(n):
            item = []
            for i in range(n):
                item.append(i)
                yield item

        with patch.object(sympy, "divisors", reusing):
            corpus = extract_examples("""
                >>> for d in divisors(2):
                ...     print(d)
                [0]
                [0, 1]
                >>> [list(d) for d in divisors(2)]
                [[0], [0, 1]]
                >>> [d for d in divisors(2)]
                [[0, 1], [0, 1]]
            """)
        self.assertEqual([(c.get("iteratorItem"), c["expected"]) for c in corpus["cases"]],
                         [(0, "[0]"), (1, "[0, 1]"), (0, "[0]"), (1, "[0, 1]")])
        record, = corpus["extraction"]["omitted"]
        self.assertEqual((record["src"], record["detail"]), ("[d for d in divisors(2)]", expressions.ALIASED))

    def test_a_loop_that_shows_a_call_records_it_for_every_item(self):
        cases = self.cases("""
            >>> x = Symbol('x')
            >>> for f in [Ge, Lt]:
            ...     print(f(x, 2))
            x >= 2
            x < 2
            >>> for n in (3, 4):
            ...     factorial(n)
            6
            24
        """)
        self.assertEqual([(c["fn"], c.get("text"), c["expected"]) for c in cases],
                         [("GreaterThan", True, "x >= 2"), ("StrictLessThan", True, "x < 2"), ("factorial", None, "6"), ("factorial", None, "24")])

    def test_a_tuple_records_each_element_and_skips_the_inputs(self):
        cases = self.cases("""
            >>> n = 4
            >>> n, factorial(n), isprime(n)
            (4, 24, False)
            >>> [(i, factorial(i)) for i in range(2)]
            [(0, 1), (1, 1)]
        """)
        self.assertEqual([(c["fn"], c["expected"]) for c in cases],
                         [("factorial", "24"), ("isprime", "False"), ("factorial", "1"), ("factorial", "1")])

    def test_chained_comparisons_and_boolean_operands_are_recorded_one_by_one(self):
        cases = self.cases("""
            >>> x = Symbol('x', real=True)
            >>> sqrt(x**2) == Abs(x) == Abs(-x)
            True
            >>> x.is_real and x.is_finite
            True
            >>> not isprime(4)
            True
        """)
        self.assertEqual([(c["fn"], c["expected"]) for c in cases],
                         [(".__eq__", "True"), (".__eq__", "True"), (".is_real", "True"), (".is_finite", "True"), ("isprime", "False")])
        self.assertEqual(cases[1]["self"], extract.ser(abs(sympy.Symbol("x", real=True))))

    def test_identity_with_a_named_value_records_the_value(self):
        cases = self.cases("""
            >>> Symbol('x').is_real is None
            True
            >>> sympify(0) is S.Zero
            True
        """)
        self.assertEqual([(c["fn"], c["expected"]) for c in cases], [(".is_real", "None"), ("sympify", "0")])
        self.assertEqual(self.omission(">>> Symbol('x') is Symbol('x')\nTrue\n"), ("non-call-expression", expressions.PYTHON_IDENTITY))

    def test_unpacked_arguments_are_written_out(self):
        cases = self.cases("""
            >>> args = (Symbol('x'), 2)
            >>> Pow(*args)
            x**2
            >>> Add(*args, **dict(evaluate=False))
            x + 2
        """)
        self.assertEqual(cases[0]["args"], [extract.ser(sympy.Symbol("x")), extract.ser(2)])
        self.assertEqual(cases[1]["kwargs"], {"evaluate": extract.ser(False)})
        self.assertEqual(self.omission(">>> Add(*iter([1, 2]))\n3\n")[1], "a call unpacks a Python iterator into its arguments")

    def test_a_comparison_of_python_values_records_the_measured_calls(self):
        cases = self.cases("""
            >>> divisors(6) == [1, 2, 3, 6]
            True
            >>> primefactors(6) == list(primerange(2, 4))
            True
            >>> divisors(6)[1] == 2
            True
        """)
        self.assertEqual([(c["fn"], c.get("post"), c.get("pick"), c["expected"]) for c in cases], [
            ("divisors", None, None, "[1, 2, 3, 6]"), ("primefactors", None, None, "[2, 3]"),
            ("primerange", "list", None, "[2, 3]"), ("divisors", None, 1, "2")])
        self.assertEqual(self.omission(">>> n = 3\n>>> n + 1 == 4\nTrue\n"), ("non-call-expression", expressions.PYTHON_VALUES))

    def test_a_context_manager_body_keeps_its_global_state(self):
        from sympy.assumptions import global_assumptions
        before = set(global_assumptions)
        try:
            cases = self.cases("""
                >>> x = Symbol('x')
                >>> with assuming(Q.integer(x)):
                ...     print(ask(Q.rational(x)))
                True
                >>> with evaluate(False):
                ...     print(x + x)
                x + x
            """)
        finally:
            global_assumptions.clear()
            global_assumptions.update(before)
        x = sympy.Symbol("x")
        self.assertEqual((cases[0]["fn"], cases[0]["assume"], cases[0]["text"]), ("ask", [extract.ser(sympy.Q.integer(x))], True))
        self.assertEqual((cases[1]["fn"], cases[1]["globalEvaluate"], cases[1]["expected"]), (".__add__", False, "x + x"))
        self.assertEqual(self.omission(">>> with distribute(False):\n...     print(2*(Symbol('x') + 1))\n2*(x + 1)\n"),
                         ("statement-or-setup", "a context manager that the replay does not have sets the global state"))

    def test_a_name_keeps_the_call_that_produced_it_while_it_holds_the_same_value(self):
        cases = self.cases("""
            >>> a = factorial(4)
            >>> q, r = div(Symbol('x')**2, Symbol('x'))
            >>> other = [1]
            >>> del other[0]
            >>> a
            24
            >>> r, q
            (0, x)
            >>> c = a
            >>> c
            24
            >>> n = len(divisors(6))
            >>> m = divisors(6)[1]
            >>> n, m
            (4, 2)
        """)
        self.assertEqual([(c["fn"], c.get("pick"), c.get("post"), c["expected"]) for c in cases], [
            ("factorial", None, None, "24"), ("div", 1, None, "0"), ("div", 0, None, "x"), ("factorial", None, None, "24"),
            ("divisors", None, "len", "4"), ("divisors", 1, None, "2")])
        self.assertEqual(cases[0]["args"], [extract.ser(4)])

    def test_in_place_operations_follow_the_producing_call(self):
        cases = self.cases("""
            >>> M = eye(2)
            >>> M[0, 1] = 5
            >>> M.row_swap(0, 1)
            >>> M
            Matrix([
            [0, 1],
            [1, 5]])
            >>> N = eye(2)
            >>> N[:, 0] = [3, 4]
            >>> N
            Matrix([
            [3, 0],
            [4, 1]])
        """)
        first, second = [c for c in cases if c["src"] in ("M", "N")]
        self.assertEqual(first["fn"], "eye")
        self.assertEqual([(s["fn"], s["inPlace"]) for s in first["resultOperations"]], [(".__setitem__", True), (".row_swap", True)])
        self.assertEqual(first["resultOperations"][0]["args"], [extract.ser((0, 1)), extract.ser(5)])
        self.assertEqual(second["resultOperations"][0]["args"], [extract.ser((slice(None, None, None), 0)), extract.ser([3, 4])])

    def test_names_that_no_call_produced_are_omitted_with_the_reason(self):
        details = {
            ">>> a = 3\n>>> b = 1\n>>> a\n3\n": expressions.PYTHON_NAME,
            ">>> a = factorial(3)\n>>> b = a\n>>> a = factorial(4)\n>>> b = 7\n>>> a = b\n>>> a\n7\n": expressions.PYTHON_NAME,
            ">>> a = [factorial(3)]\n>>> b = 1\n>>> a\n[6]\n": expressions.BUILT,
            ">>> a = Symbol('x')._hashable_content()\n>>> b = 1\n>>> a\n('x',)\n":
                "unbound-name: the name holds the result of a private function or method",
            ">>> a = divisors(6)\n>>> del a[0]\n>>> a\n[2, 3, 6]\n":
                "changed-value: Python statements changed the value in place after the call that produced it",
            ">>> a = factorial(3)\n>>> for a in [factorial(4)]:\n...     pass\n>>> a\n24\n":
                "reassigned-name: Python statements rebound the name after the call that produced its value",
            ">>> from sympy.abc import x\n>>> y = 1\n>>> x\nx\n": expressions.IMPORTED,
        }
        for source, detail in details.items():
            with self.subTest(source=source):
                self.assertEqual(self.omission(source), ("non-call-expression", detail))

    def test_an_example_is_all_cases_or_one_omission(self):
        corpus = extract_examples("""
            >>> def local(v):
            ...     return v
            >>> factorial(3), local(2), factorial(4)
            (6, 2, 24)
            >>> a = factorial(3); [a, local(a)]
            [6, 6]
        """)
        self.assertEqual(corpus["cases"], [])
        self.assertEqual([(r["reason"], r["detail"]) for r in corpus["extraction"]["omitted"]], [
            ("non-call-expression", "a part is omitted: not-exported-api"),
            ("statement-or-setup", "a part is omitted: not-exported-api")])
        self.assertEqual(corpus["extraction"]["reasons"], {"statement-or-setup": 3, "non-call-expression": 1})

    def test_python_behaviour_is_omitted_with_its_detail(self):
        details = {
            ">>> Symbol('x')._assumptions\n{}\n": ("non-call-expression", "private-attribute:_assumptions"),
            ">>> S.Pi\npi\n": ("non-call-expression", expressions.SINGLETON_REGISTRY),
            ">>> 3\n3\n": ("non-call-expression", "Constant"),
            ">>> [abs(Integer(n)) for n in (1, 2)]\n[1, 2]\n":
                ("non-call-expression", "the Python builtin abs() computes the displayed value"),
            ">>> from sympy.combinatorics import Permutation\n>>> [n^Permutation(1, 2) for n in (1, 2)]\n[2, 1]\n":
                ("non-call-expression", expressions.REFLECTED),
            ">>> factorial(3) == 6 < 7\nTrue\n": ("non-call-expression", "a Python chained comparison"),
            ">>> isprime(3) in (True, False)\nTrue\n":
                ("non-call-expression", "Python membership (in) of the result in a Python collection of alternatives"),
            ">>> [isprime(n) for n in range(1001)]\n[...]\n": ("non-call-expression", expressions.TOO_MANY),
            ">>> sorted(factorint(12).items())\n[(2, 2), (3, 1)]\n": ("non-call-expression", expressions.PYTHON_METHOD),
            ">>> [sorted(factorint(n).items()) for n in (2, 3)]\n[[(2, 1)], [(3, 1)]]\n": ("non-call-expression", expressions.PYTHON_METHOD),
            ">>> x = Symbol('x') < 1 < 2\nTraceback (most recent call last):\n...\nTypeError: no\n":
                ("statement-or-setup", expressions.NO_REFERENCE),
            ">>> while False:\n...     print(1)\n1\n": ("statement-or-setup", expressions.PYTHON_STATEMENT),
            ">>> it = iter([1])\n>>> for i in range(1):\n...     print(next(it))\n1\n": ("statement-or-setup", expressions.ITERATOR_STATE),
        }
        for source, expected in details.items():
            with self.subTest(source=source):
                self.assertEqual(self.omission(source), expected)

    def test_inputs_that_the_replay_cannot_build_omit_the_display(self):
        source = """
            >>> class Local:
            ...     pass
            >>> [has_dups([v, 1]) for v in (Local(), 1)]
            [False, True]
        """
        self.assertEqual(self.omission(source), ("non-call-expression", "unserializable-input: Local"))

    def test_operators_of_sympy_dicts_and_slices_are_recorded(self):
        cases = self.cases("""
            >>> from sympy.combinatorics import Cycle
            >>> Cycle(1, 2)(2, 3)
            (1 3 2)
            >>> Tuple(1, 2, 3)[1:]
            (2, 3)
            >>> f = Function('f')
            >>> f(1).is_number
            False
        """)
        self.assertEqual([c["fn"] for c in cases], [".__call__", ".__getitem__", ".is_number"])
        self.assertEqual(cases[1]["args"], [extract.ser(slice(1, None, None))])


if __name__ == "__main__":
    unittest.main()
