# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Per-assertion qualifications for the pinned SymPy 1.14.0 reference."""

# Reasons apply to individual assertions, including unreached siblings in a test.
EXCLUDED = {}


def exclude(module, lines, mark, detail):
    EXCLUDED.update({("sympy." + module, line): ("marked-" + mark, detail) for line in lines})


exclude("integrals.tests.test_meijerint", (359, 366, 368), "slow", "Meijer integration lookup table")
exclude("polys.tests.test_rootoftools", (278, 280, *range(642, 647), *range(651, 656),
        *range(662, 667), *range(671, 676)), "slow", "Root isolation state")
exclude("simplify.tests.test_hyperexpand", (94,), "xfail", "Confirmed failing reference assertions")
exclude("utilities.tests.test_wester", (2442, 2453), "xfail", "Improper integrals at an interior pole")
exclude("core.tests.test_numbers", (1841, 1843, 1845, 1848), "xfail", "mpmath representation")
exclude("assumptions.tests.test_rel_queries", (148,), "xfail",
        "Incorrect reciprocal inequality: a=-1, b=x=1 satisfies the hypotheses")
exclude("functions.elementary.tests.test_exponential", (575,), "xfail",
        "Incorrect log expansion: at x=1, y=2, z=3 the two sides are 3*log(5) and 5*log(5)")
exclude("assumptions.tests.test_query", (1168,), "xfail",
        "Unbounded at x=-pi: sin(x) is zero and its exponent is negative")
exclude("assumptions.tests.test_query", (1169,), "xfail",
        "Unbounded at x=-pi/2: cos(x) is zero and its exponent is negative")
exclude("series.tests.test_residues", (63,), "xfail",
        "Incorrect pole: at a=n=1 the integrand is analytic at I*pi")

exclude("utilities.tests.test_wester", (1449,), "xfail",
        "Incorrect conjugate transpose: the lower left entry is 2-3*I")
exclude("utilities.tests.test_wester", (1866,), "xfail",
        "Missing k=0 term: at n=1 the sum from k=1 is -4+1=-3, while the asserted value is -2")

exclude("printing.tests.test_latex", (433, 435), "xfail",
        "Python structural equality produces False before latex is called; the operand is not an equation")
exclude("solvers.tests.test_solveset", (1311,), "xfail",
        "The LambertW argument is below -1/e, so the claimed real solution is nonreal")

exclude("core.tests.test_assumptions", (1030,), "xfail",
        "Compares the Python classes of x*0 (zero) and 0*oo (nan); one class for both is a design choice, not a value")
exclude("core.tests.test_function", (420,), "xfail",
        "Substituting x for x**2 inverts the square, which has the branches f(sqrt(x)) and f(-sqrt(x))")
exclude("core.tests.test_subs", (710,), "xfail",
        "is_Mul of 2*(x + 1) is the structure of the automatic distribution of a number over a sum, not a value")
exclude("integrals.tests.test_failing_integrals", (69,), "xfail",
        "m and n are unrestricted and the integral diverges for re(m) <= -1, so a correct result keeps an Integral")
exclude("integrals.tests.test_failing_integrals", (96, 101, 106), "xfail",
        "a and b are unrestricted and the integral diverges for re(a) < 0, so a correct result keeps an Integral")
exclude("integrals.tests.test_failing_integrals", (118,), "xfail",
        "k is unrestricted and the integral diverges for re(k) <= 0, so a correct result keeps an Integral")
exclude("integrals.tests.test_failing_integrals", (254,), "xfail",
        "The integral is 13.2075145209219*pi/(0.000871222*(0.000871222*478.515625*pi + 0.995)), about 6577.6*pi,"
        " not 15235.9375*pi")
exclude("integrals.tests.test_failing_integrals", (265,), "xfail",
        "a is only positive: for a >= 1 the integrand has a pole on [0, 2*pi], and for a > 1 the value is imaginary")
exclude("matrices.expressions.tests.test_matexpr", (466,), "xfail",
        "Adds the scalar nan to a 2x2 zero matrix, a sum that is not defined")
exclude("printing.tests.test_tree", (176,), "xfail",
        "The print_tree text lists a fixed selection of assumption keys for MatAdd and its arguments; printer output,"
        " not a value")
exclude("series.tests.test_formal", (399,), "xfail",
        "asech(x) = log(2) - log(x) - x**2/4 - 3*x**4/32 + O(x**6); the x**4 coefficient is not -3/64")
exclude("series.tests.test_gruntz", (399,), "xfail",
        "The set names 1/h, but the constructed expression holds exp(2*x/(1 + exp(-x))) in place of 1/h**2")
exclude("series.tests.test_limits", (400,), "xfail",
        "Expects doit(deep=False) to leave the limit of an indefinite integral unevaluated; an evaluation depth, not a value")
exclude("series.tests.test_limits", (530,), "xfail", "The product of the order term O(x) with oo has no defined value")
exclude("sets.tests.test_sets", (1194,), "xfail",
        "At x = -1, y = 1 the image of [-1, 0] under squaring is [0, 1], while the asserted set is {1}")
exclude("simplify.tests.test_cse", (703,), "xfail", "The matrix product of four copies of A is A**4, not 4*A")
exclude("solvers.diophantine.tests.test_diophantine", (861,), "xfail",
        "The input (26, 1, 11) already satisfies Holzer's bound; the smaller (2, 7, 13) is a preference, not the value")
exclude("solvers.tests.test_inequalities", (372,), "xfail",
        "With t = x**(1/6) > 0 the inequality is t**5 - t**2 + 1 > 0, true for all t > 0; r is negative and the"
        " solution is 0 < x < oo")
exclude("solvers.tests.test_solvers", (1084,), "xfail", "Compares an int with a list, which is never equal")
exclude("solvers.tests.test_solvers", (1424,), "xfail",
        "root is the principal cube root: at x = 1/3 it is 2*exp(I*pi/3)/3, so 1/3 is a root only for the real cube root")
exclude("solvers.tests.test_solveset", (609,), "xfail",
        "The principal cube root of x**3 - 3*x**2 at x = 1/3 is 2*exp(I*pi/3)/3, so 1/3 is not a real solution")
exclude("solvers.tests.test_solveset", (1392,), "xfail",
        "The second element equals a = 6/5 on the principal branch; the other real root, 19.5763..., is on branch -1")
exclude("solvers.tests.test_solveset", (1882,), "xfail",
        "The tuple of independent image sets contains x = 3*pi/2, y = 0, where x + y != pi/2")
exclude("solvers.tests.test_solveset", (2033,), "xfail",
        "Misses x = 2*LambertW(-y/2): at y = 1/2, x = 2*LambertW(-1/4) = -0.7148... is a real solution")
exclude("solvers.tests.test_solveset", (2952,), "xfail",
        "y and z are unrestricted: for y*z = 1 every x solves, and x = 0 solves for y*z > 0")
exclude("solvers.tests.test_solveset", (3009,), "xfail",
        "1 - tanh(x) = 2/(exp(2*x) + 1), so the left side is 0 for every real x and the solution set is the reals")
exclude("solvers.tests.test_solveset", (3011,), "xfail",
        "With u = sqrt(x), 8*u**2 = exp(2)*(u + 1) has the positive root u = (e**2 + sqrt(e**4 + 32*e**2))/16")
exclude("utilities.tests.test_wester", (550,), "xfail",
        "factor works over the rationals, where the factorization is (4*x**2 + 9)*(x**2 + 2*x + 17)")
exclude("utilities.tests.test_wester", (701,), "xfail",
        "The expression is 0/0 for every x; the nan derivative is a convention, not a derivable value")
exclude("utilities.tests.test_wester", (803,), "xfail",
        "The asserted modulus has I/a where 1/a is meant: at a = b = 1 it is 1/sqrt(1 + 2*I), the modulus 1/sqrt(5)")
exclude("utilities.tests.test_wester", (867,), "xfail",
        "Holds only for -pi/2 < x < pi/2: at x = pi the left side is I*pi")
exclude("utilities.tests.test_wester", (888,), "xfail",
        "The functional equation has pi**z, not pi**2: at z = 1/2 + I the asserted difference is nonzero")
exclude("utilities.tests.test_wester", (907,), "xfail",
        "The roots are written with the Python floats 2**(1/3) and 1/2**(2/3), not exact numbers")
exclude("utilities.tests.test_wester", (938,), "xfail",
        "exp(x) = -1 + sqrt(z) or -1 - sqrt(z): at z = 4 the only real solution is 0, and log(3) is not a solution")
exclude("utilities.tests.test_wester", (962,), "xfail",
        "Over the complex numbers (x - 1)*log(x) = 2*pi*I*k has further roots, such as 2.86295 + 3.22327*I")
exclude("utilities.tests.test_wester", (1103,), "xfail", "The root -1.554894 is a truncated decimal, not the exact root")
exclude("utilities.tests.test_wester", (1290,), "xfail",
        "sin(x) = 1 at every pi/2 + 2*pi*k, so the solution set excludes all of them, not only pi/2")
exclude("utilities.tests.test_wester", (1898,), "xfail",
        "Dixon's identity sums over all integers k; from k = 1 at a = b = c = 1 the sum is -1, not 6")
exclude("utilities.tests.test_wester", (2042,), "xfail", "At x = 0 only the term n = k = 0 remains, so the sum is 1, not -1")
exclude("utilities.tests.test_wester", (2434,), "xfail",
        "The antiderivative is log((f - g)/(f + g))/2: for f = x, g = 1 the integrand is 1/(x**2 - 1)")
exclude("utilities.tests.test_wester", (2508,), "xfail",
        "The integrand behaves as 5/x at infinity, so the integral diverges; the value is its principal value")
exclude("utilities.tests.test_wester", (2518,), "xfail",
        "The integral of x/(1 + x + x**2 + x**4) over the reals is -0.341092..., the asserted value 2.390265...")
exclude("utilities.tests.test_wester", (2577,), "xfail", "35/3 is a Python float, so the value is not exact")
exclude("utilities.tests.test_wester", (2751,), "xfail",
        "x==oo is the Python bool False, which is passed as the expansion point")
exclude("utilities.tests.test_wester", (2978,), "xfail",
        "a is only real: for a < 0 every Heaviside term is 1 on t > 0 and the series diverges")
exclude("utilities.tests.test_wester", (3017,), "xfail",
        "The transform is 2**(s - 4)*gamma(s/2)/gamma(4 - s/2): at s = 2 the integral of besselj(3, x)/x**2 is 1/8")
exclude("utilities.tests.test_wester", (3102,), "xfail",
        "The transform of f'' is s**2*F - s*f(0) - f'(0); the asserted value omits the initial values")
exclude("core.tests.test_assumptions", (544,), "xfail",
        "nonzero means real and nonzero: x = I has nonnegative=False, and -x = -I is not real")
exclude("core.tests.test_expr", (2169,), "xfail", "is_Add of x + 0.0 is the structure of the sum, not a value")
exclude("solvers.tests.test_solvers", (1425,), "xfail",
        "The principal fifth root of -1 is exp(I*pi/5), so x = -1 solves only with real roots")
exclude("solvers.tests.test_solveset", (1318,), "xfail",
        "The element is nonreal, -1.8108 - 1.5946*I; 2*t**5 < 6*7**(t + 5) for all t = 3*x + 4, so there is no real root")
exclude("solvers.tests.test_solveset", (1321,), "xfail",
        "The element is nonreal, 0.3665 + 0.2973*I; the minimum of 5*x - 1 + 3*exp(2 - 7*x) is positive")
exclude("solvers.tests.test_solveset", (1333,), "xfail", "a is unrestricted: for nonreal a, exp(a/2) is not a real solution")
exclude("solvers.tests.test_solveset", (1335,), "xfail",
        "Misses the branch -1: at a = 1/2, x = 2*LambertW(-1/4, -1) = -4.3044... is also a real solution")
exclude("solvers.tests.test_solveset", (1337,), "xfail",
        "a is only real: for a < 0 the element is nonreal, and x = 4*LambertW(-sqrt(2*a)/4) is a further real root")
exclude("solvers.tests.test_solveset", (1349,), "xfail",
        "The element is nonreal: the minimum of x*log(x) + 3*x + 1 is 1 - exp(-4) > 0, so there is no real root")
exclude("solvers.tests.test_solveset", (1355,), "xfail",
        "a is only real: for a < 0, log(a**5) is not real and the element is not a real number")
exclude("solvers.tests.test_solveset", (1358,), "xfail",
        "Two of the three elements are nonreal; for p > 0 the only real solution is the third")
exclude("solvers.tests.test_solveset", (1366,), "xfail",
        "a is only real and b unrestricted: for b = -3 the equation is a**(3*x + 5) = 0, which has no solution")
exclude("solvers.tests.test_solveset", (1370,), "xfail",
        "(-1)**(1/3) is the principal root exp(I*pi/3), so the element is nonreal for real a")
exclude("solvers.tests.test_solveset", (1373,), "xfail", "Misses the real root x = 3 of x**3 = 3**x")
exclude("solvers.tests.test_solveset", (2034,), "xfail",
        "The second entry of each solution for (y, x) is written y, where the free x belongs")
exclude("solvers.tests.test_solveset", (2035,), "xfail", "Misses y = -x*exp(x/2)")
exclude("solvers.tests.test_solveset", (2036,), "xfail",
        "The expected value is a set of two numbers, not a set of solution tuples")
exclude("solvers.tests.test_solveset", (2872,), "xfail",
        "Misses z = (log(2) + 2*pi*I*k)/(log(x) + log(y)) for integers k != 0")
exclude("solvers.tests.test_solveset", (2881,), "xfail",
        "With exp(y**2/x) = 1 + 2*n*I*pi/log(2) the power 2**exp(y**2/x) is 2, not -2, and n is a free dummy")
exclude("utilities.tests.test_wester", (1214,), "xfail",
        "x**4 - x + 1 > 1 holds at x = 2 and fails at x = 1/2, so the answer is unknown")

# The precise detail of an omitted assertion, used when it is omitted for the given reason.
DETAILS = {}


def detail(module, lines, reason, text):
    DETAILS.update({("sympy." + module, line): (reason, text) for line in lines})


RUNTIME = "python-runtime-api"
UNSERIALIZABLE = "unserializable-input"
detail("utilities.tests.test_lambdify", (149,), RUNTIME,
       "symjs has no lambdify of a list of expressions: the test lambdifies the list [ae, ae] and pairs its results"
       " with zip; symjs lambdify takes one scalar expression")
detail("utilities.tests.test_lambdify", (602, 603, 609, 610), RUNTIME,
       "symjs has no lambdify of a list of expressions: the test lambdifies the list [cos(x), sin(x)]; symjs"
       " lambdify takes one scalar expression")
detail("core.tests.test_subs", (629, 630), "not-exported-api",
       "sympy.core.basic.Basic.is_same: _aresame of Python objects (the class cos with itself, the Python int 1 with"
       " S.One): Python type identity, which symjs values do not carry")
detail("core.tests.test_function", (973, 978), "not-exported-api",
       "sympy.core.basic.Basic.is_same: symjs has no isSame for matrices (nfloat(A) against a matrix of Floats);"
       " symjs isSame compares expressions")
detail("core.tests.test_function", (951, 956), "not-exported-api",
       "sympy.core.basic.Basic.is_same: _aresame of a Python tuple taken from list(n.items()).pop() of a Python dict"
       " or Dict: Python list and dict operations on the nfloat result, and a Python tuple that the corpus cannot"
       " tell from a Tuple")
detail("core.tests.test_function", (854,), "not-exported-api",
       "sympy.core.basic.Basic.is_same: _aresame of vsort([(x, 1)]) of test_sort_variable, a helper over"
       " Derivative._sort_variable_count, the SymPy-internal canonical order of derivative variables")
detail("core.tests.test_basic", (32,), "not-exported-api",
       "sympy.core.basic.Basic.is_same: _aresame of Basic(Tuple()) and Basic(): the corpus serializes an empty Tuple"
       " argument and a Python tuple alike, so the replay cannot keep the difference the assertion is about")
detail("core.tests.test_args", (576,), UNSERIALIZABLE,
       "symjs has no Polyhedron whose faces are tuples of corner symbols (faces (w, x, y), ...); symjs Polyhedron"
       " takes faces as lists of corner indices")
detail("core.tests.test_args", (1935, 1940, 1945), UNSERIALIZABLE,
       "WildDot, WildPlus and WildStar of sympy.utilities.matchpy_connector need the optional matchpy package;"
       " symjs has no matchpy connector")
detail("core.tests.test_args", (5020,), UNSERIALIZABLE,
       "symjs has no CategoryClass without an object set (Class() with no arguments); symjs CategoryClass takes"
       " the set of its objects")
detail("core.tests.test_args", (5266,), UNSERIALIZABLE,
       "TypeCast of sympy.printing.rust: code generation is outside the base package")
detail("core.tests.test_expr", (2239,), UNSERIALIZABLE,
       "ExprBuilder, a SymPy-internal builder of unevaluated expressions (sympy.core.expr) that symjs does not have")
detail("core.tests.test_singleton", (13,), UNSERIALIZABLE,
       "Python test class MySingleton registered in S by the Singleton metaclass: Python class machinery")
detail("integrals.tests.test_manual", (85,), UNSERIALIZABLE,
       "_parts_rule, a private helper of manualintegrate, returns a tuple holding a ConstantRule step object;"
       " symjs has no manualintegrate rule objects")
detail("integrals.tests.test_manual", (442, 607), UNSERIALIZABLE,
       "symjs has no integral_steps and no manualintegrate rule objects (AlternativeRule, ConstantTimesRule, ...)")
detail("plotting.tests.test_plot", (518, 521, 659), UNSERIALIZABLE,
       "a Plot of the matplotlib backend (MatplotlibBackend, from plot(..., show=False)): symjs plotting has no"
       " rendering backends")
detail("plotting.tests.test_series", (198,), UNSERIALIZABLE,
       "List2DSeries of NumPy ndarray coordinates (np.linspace): NumPy arrays as plot data")
detail("plotting.tests.test_series", (1380, 1388), UNSERIALIZABLE,
       "a Python callback (lambda of np.cos, np.sin) as the plotted expression of a series")
detail("polys.numberfields.tests.test_modules", (704,), UNSERIALIZABLE,
       "ModuleEndomorphism with a Python callback (lambda a: a ** 2) as its mapping")
detail("printing.pretty.tests.test_pretty", (7965,), UNSERIALIZABLE,
       "prettyForm('s', unicode='s') and its .unicode attribute, deprecated since SymPy 1.13; symjs PrettyForm"
       " has no unicode keyword or attribute")
detail("unify.tests.test_unify", (47,), UNSERIALIZABLE,
       "symjs has no sympy.unify.core.unify: the membership is in the results of the test's unify, which passes"
       " its Python predicates is_associative and is_commutative to the core unify")
detail("plotting.tests.test_series", (1437,), "reference-assertion-failed",
       "SymPy 1.14 gives no usable expected value: an XFAIL test whose np.allclose of two adaptive samplings fails,"
       " because SymPy's adaptive sampling is not deterministic")
detail("plotting.tests.test_series", (1583,), "reference-assertion-failed",
       "SymPy 1.14 gives no usable expected value: an XFAIL test whose np.allclose of the end values of an adaptive"
       " and a uniform sampling of abs(sqrt(x)) over a complex range fails in SymPy")
detail("combinatorics.tests.test_partitions", (118,), "non-boolean-assertion",
       "list(ordered([a, b], Set._infimum_key)): the truth of a non-empty Python list, with the private sort key"
       " Set._infimum_key; the assertion verifies only that ordered() returns items")
detail("simplify.tests.test_cse", (606,), "non-boolean-assertion",
       "assert r, e == (...) asserts only the truth of r (the comma makes the comparison the assertion message), and"
       " r comes from cse with the postprocess callback cse_release_variables, which symjs does not export")
detail("strategies.tests.test_tree", (47,), "unstable-result-representation",
       "treeapply(inc, join) == inc: identity of the Python function inc of the test returned unchanged; a"
       " Python callable")
RAISES = "unsupported-raises"
detail("core.tests.test_basic", (191,), RAISES,
       "AttributeError of x._sorted_args, a SymPy-internal attribute that only some classes define")
detail("logic.tests.test_boolalg", (962,), RAISES,
       "TypeError of unary plus (+t) on a Boolean: Python's operator protocol, which JS objects do not have")
detail("utilities.tests.test_iterables", (724, 726), RAISES,
       "RuntimeError of uniq() when the test removes items from the Python list that uniq iterates: Python list"
       " mutation during iteration")
detail("utilities.tests.test_lambdify", (1522,), RAISES,
       "Python eval() of the source text produced by lambdastr with dummify=False")
detail("parsing.tests.test_custom_latex", (43, 60), RAISES,
       "a custom lark LaTeX grammar (LarkLaTeXParser, parse_latex_lark): the LaTeX parser is outside the base package")
detail("utilities.tests.test_wester", (1770,), RAISES,
       "SymPy 1.14 gives no usable expected value: the XFAIL block expects M**S.Half to succeed (assert None then"
       " raises AssertionError), but SymPy raises ValueError for the nilpotent matrix, which has a square root"
       " (the square of a 3x3 Jordan block)")
detail("utilities.tests.test_lambdify", (178,), "unsupported-assertion",
       "symjs has no lambdify backend 'sympy': the bounds are on f(Rational(1, 5)).evalf() of lambdify(x, sin(x),"
       " 'sympy'), whose functions return SymPy expressions; symjs lambdified functions return numbers")
detail("utilities.tests.test_lambdify", (541, 542, 545, 546), "unsupported-assertion",
       "symjs has no lambdify of a list of expressions: the bounds are on the items of the lambdified list"
       " [cos(x), sin(x)]; symjs lambdify takes one scalar expression")
detail("utilities.tests.test_lambdify", (1126,), RUNTIME,
       "symjs has no lambdify over vector base scalars: the test lambdifies over the CoordSys3D base scalars;"
       " symjs lambdify takes a flat list of symbols")
detail("utilities.tests.test_lambdify", (1580, 1585, 1586), RUNTIME,
       "symjs has no lambdify options cse and dummify and no Derivative or applied-function arguments: the test"
       " lambdifies over Derivative and applied-function arguments with these options")
detail("utilities.tests.test_lambdify", (631, 633), RUNTIME,
       "isinstance(f(2), float): Python type introspection of the lambdified result")
detail("utilities.tests.test_lambdify", (1198, 1199, 1200), RUNTIME,
       "isinstance with the mpmath interval type: Python type introspection of a lambdified mpmath result")
detail("utilities.tests.test_lambdify", (1174,), RUNTIME,
       "inspect.getsourcefile of the generated function: Python's registration of the lambdified source")
detail("utilities.tests.test_lambdify", (1244,), RUNTIME,
       "LambdaPrinter text of a sympy.codegen.ast Variable; code generation is outside the base package")
detail("core.tests.test_facts", (309, 310, 311, 312), RUNTIME,
       "full_implications of FactRules, which keeps only the tables derived from its rules")
detail("polys.tests.test_rings", (194, 198, 201, 204, 208, 212, 215), RUNTIME,
       "an int on the left of == or != with a PolyElement: Python's reflected operator dispatch")
detail("polys.matrices.tests.test_ddm", (134, 148), RUNTIME,
       "ZZ(1) + DDM and ZZ(1) - DDM raise TypeError through Python's reflected operator dispatch")
detail("polys.matrices.tests.test_ddm", (171,), RUNTIME,
       "[[1]] * DDM: Python list repetition and reflected operator dispatch")
detail("polys.matrices.tests.test_lll", (43,), RUNTIME, "_ddm_lll is a private function of sympy.polys.matrices.lll")
detail("combinatorics.tests.test_coset_table", (712,), RUNTIME,
       "a Python slice of the table list of a coset table mutated by compress() and standardize()")
detail("combinatorics.tests.test_perm_groups", (437,), RUNTIME,
       "_random_gens after the private _random_pr_init: private state of the product replacement algorithm")
detail("combinatorics.tests.test_subsets", (45, 51), RUNTIME,
       "a Python loop counter of next_lexicographic and prev_lexicographic steps")
detail("combinatorics.tests.test_polyhedron", (57,), RUNTIME,
       "Euler's formula from Python int arithmetic of the lengths of three attributes in a test helper")
detail("discrete.tests.test_recurrences", (17, 18), RUNTIME, "the Python truth value of the int that linrec returns")
detail("ntheory.tests.test_qs", (27, 28), RUNTIME,
       "SievePolynomial (sympy.ntheory.qs): internal to the quadratic sieve and not exported by symjs")
detail("ntheory.tests.test_qs", (95,), RUNTIME,
       "N % factor with Python ints for each factor of qs(N), N reduced by the loop")
detail("ntheory.tests.test_residue", (109, 111), RUNTIME, "entries of a Python defaultdict filled by the test's loop")
detail("ntheory.tests.test_residue", (203, 236), RUNTIME,
       "pow(b, n, p) == a on Python ints, combined with membership by a Python xor")
detail("ntheory.tests.test_residue", (241,), RUNTIME,
       "ans2 in ans: membership of nthroot_mod(a, n, p) in nthroot_mod(a, n, p, True); both calls are measured on"
       " their own lines, and a relation between two results of the port needs a replay of both calls")
detail("ntheory.tests.test_residue", (39,), RUNTIME,
       "li[0] == min(li) of li = list(_primitive_root_prime_iter(p)), a private generator of primitive roots")
detail("ntheory.tests.test_qs", (56,), RUNTIME,
       "a Python slice of _gen_sieve_array, a private quadratic-sieve helper that symjs does not export")
detail("ntheory.tests.test_qs", (76,), RUNTIME,
       "an item of smooth_relation from _trial_division_stage, a private quadratic-sieve helper that symjs does not export")
detail("combinatorics.tests.test_permutations", (75,), RUNTIME,
       "the truth value of the Permutation that Permutation.rmul returns: Python's default object truth, always True")
detail("core.tests.test_relational", (60,), RUNTIME,
       "E[1], an item of the Python list E = [a == b, a != b] of the helper rel_check: Python's structural != of two"
       " objects")
detail("matrices.tests.test_eigen", (107,), RUNTIME,
       "max over the private cache _eigenvects of a Matrix, which symjs does not expose")
detail("solvers.tests.test_solvers", (2140,), RUNTIME,
       "a Python sum of count_ops() over the values of the dict that solve() returns, bounded by 3270: a bound on"
       " the size of SymPy's unsimplified solution, not a value of it")
detail("ntheory.tests.test_factor_", (444,), RUNTIME, "a Python set union of two divisors results")
detail("polys.numberfields.tests.test_primes", (143,), RUNTIME, "d % 8 of the Python loop variable d")
detail("sets.tests.test_sets", (388,), RUNTIME, "a set to the power of a bare Python object()")
detail("simplify.tests.test_cse", (578,), RUNTIME,
       "a Python sum over a generator of count_ops of the substitutions, added to further counts")
detail("solvers.diophantine.tests.test_diophantine", (712,), RUNTIME,
       "a Python running sum of the powers of the parts of each representation")
detail("tensor.tests.test_indexed", (195,), RUNTIME,
       "C[1] of a Python dict literal on the left; the substitution on the right is the measured call")
detail("core.tests.test_assumptions", (733,), RUNTIME,
       "z.is_real in [True, None]: membership of a fuzzy truth value among Python's True and None")
detail("core.tests.test_numbers", (1704,), RUNTIME, "Python string slicing through Integer.__index__")
detail("core.tests.test_truediv", (8,), RUNTIME, "1/2 != 0 on Python numbers, with no SymPy operation")
detail("crypto.tests.test_crypto", (240,), RUNTIME,
       "Python int arithmetic with true division of the decipher_rsa result")
detail("crypto.tests.test_crypto", (458,), RUNTIME,
       "the ElGamal keys are drawn from Python's random generator, and P - 1 is Python int arithmetic on a key")
detail("geometry.tests.test_util", (29,), RUNTIME,
       "True in a Python list of equals() results over the solutions of solve")
detail("logic.tests.test_lra_theory", (313,), RUNTIME,
       "LRASolver (sympy.logic.algorithms.lra_theory): its simplex solver state is not ported")
detail("matrices.tests.test_subspaces", (109,), RUNTIME,
       "rank-nullity: Python int arithmetic of the lengths of nullspace and columnspace, two measured results")
detail("matrices.tests.test_sparse", (577,), RUNTIME,
       "Python int arithmetic of the todok lengths of three measured matrices")
detail("utilities.tests.test_misc", (126,), RUNTIME, "the stderr text of a Python subprocess")
detail("polys.tests.test_orderings", (97,), UNSERIALIZABLE,
       "ProductOrder with the Python callback projections lambda m: m[:2] and lambda m: m[2:]")
detail("polys.tests.test_orderings", (98, 99), UNSERIALIZABLE,
       "symjs has no ProductOrder with None projections (an order applied to all generators); symjs ProductOrder"
       " takes generator positions")
detail("core.tests.test_args", (883, 884), UNSERIALIZABLE,
       "IndexedIntegral (sympy.sandbox.indexed_integrals): the sandbox package is not ported")
detail("matrices.tests.test_matrices", (966,), UNSERIALIZABLE,
       "a Python random.Random generator passed as prng (Python runtime value)")
detail("matrices.tests.test_matrixbase", (1702,), UNSERIALIZABLE,
       "a Python random.Random generator passed as prng (Python runtime value)")
detail("matrices.tests.test_matrices", (3086,), UNSERIALIZABLE,
       "_dotprodsimp_state: a private thread-local flag of SymPy's matrix arithmetic")
detail("matrices.tests.test_matrixbase", (3775,), UNSERIALIZABLE,
       "_dotprodsimp_state: a private thread-local flag of SymPy's matrix arithmetic")
detail("series.tests.test_formal", (238, 241), UNSERIALIZABLE,
       "fps(atan(x), x, 2, full=True) differs from the series without full, an fps option that is not in the port")
detail("sets.tests.test_fancysets", (349, 350), UNSERIALIZABLE, "sympify of a Python range object (Python runtime value)")
detail("core.tests.test_basic", (132,), UNSERIALIZABLE, "a collections.ChainMap mapping (Python runtime value)")
detail("core.tests.test_cache", (84,), UNSERIALIZABLE, "a Python bytes argument (Python runtime value)")
detail("core.tests.test_sympify", (474,), UNSERIALIZABLE, "sympify(None) returns Python None (Python runtime value)")
detail("printing.tests.test_tableform", (167,), UNSERIALIZABLE, "TableForm column formats given as a Python callback")
detail("utilities.tests.test_lambdify", (1963, 1971, 1973), "optional-dependency",
       "symjs has no lambdify of a list of expressions and no cse option: the test's Case helper lambdifies lists of"
       " expressions with cse options and compares them with numpy.allclose")
detail("core.tests.test_numbers", (2171, 2173), "optional-dependency",
       "Float of NumPy scalars (float16, float32, float64, longdouble): the foreign scalar type is the input")
detail("stats.tests.test_rv", (245,), "optional-dependency",
       "E(..., numsamples=3) draws samples through SciPy with the sample iterator (sample_iter); symjs does not"
       " provide stats sampling")
detail("matrices.tests.test_normalforms", (33,), "deprecated-api",
       "a Matrix with Poly entries, deprecated since SymPy 1.9")

# Assertions on values that no public call of the assertion produces. "Python ..." details state
# that only the Python interpreter can verify the assertion.
NCE = "non-call-expression"
SII = "stateful-iterator-input"
# a disjunction or conjunction of conditions
detail("core.tests.test_power", (141, 149), NCE,
       "Python 'or' of not eq.is_Pow and an as_numer_denom comparison: which branch holds depends on the value")
detail("functions.elementary.tests.test_complexes", (329, 335, 437, 443), NCE,
       "Python 'or' of 'f(e).func is f' and 'f(e) == 0' over values of a Python loop: either branch may hold")
detail("functions.elementary.tests.test_exponential", (323,), NCE,
       "Python 'or' of the test helper unchanged() and an identity with zoo")
detail("ntheory.tests.test_factor_", (163, 165), NCE,
       "Python 'and'/'or' of the perfect_power result and the loop's Python int d: which branch holds depends on d")
detail("plotting.tests.test_utils", (75, 76, 90, 91), NCE,
       "the assertion ends in 'or' with a non-empty tuple, so it holds for any result and verifies nothing")
detail("simplify.tests.test_fu", (154,), NCE,
       "Python 'and'/'or' of func identities, verify_numerically and is_Add of a loop's values")
detail("simplify.tests.test_fu", (211, 222), NCE,
       "Python truth value of 'ex - t.expand(trig=True) or t.is_Add' for values of a Python loop")
detail("solvers.diophantine.tests.test_diophantine", (927,), NCE,
       "Python 'or' of the truth value of a set and a Python sum of squares over its tuples")
detail("solvers.ode.tests.test_ode", (640,), NCE, "Python 'and' of has(atan2) on the two parts of a loop's value")
detail("tensor.tests.test_tensor", (916,), NCE,
       "Python 'or' of two printed forms: the order of the contracted dummy indices is not fixed")
detail("tensor.tests.test_tensor", (1094, 1099), NCE, "Python 'or' of the is_up attributes of two tensor indices")
detail("unify.tests.test_unify", (48,), NCE, "Python 'or' of the membership of two dicts in a Python list of unify results")
detail("utilities.tests.test_lambdify", (250,), NCE,
       "membership of a translation key in sympy.__dict__: Python introspection of the module namespace")
detail("matrices.tests.test_eigen", (456, 457), NCE,
       "Python 'or' of isinstance(x, Float) and x == 0 for each entry of the jordan_form result")
detail("core.tests.test_relational", (850, 855), NCE,
       "not any() of a Python 'and' over the lhs and rhs of each relational of a Python tuple")
# lists, sets and counters that the test fills with Python statements
detail("combinatorics.tests.test_partitions", (33, 35), NCE,
       "a Python list of three Partitions sorted in place by list.sort with a default_sort_key key function")
detail("combinatorics.tests.test_permutations", (355,), NCE,
       "a Python list of array forms appended by a loop of next_nonlex steps that ends at None")
detail("core.tests.test_args", (94,), NCE,
       "a Python list of SymPy classes without a test, collected by introspection of the test module")
detail("core.tests.test_basic", (327,), NCE, "a Python list appended by the __init__ of a metaclass the test defines, for a class built by Python exec()")
detail("core.tests.test_cache", (38, 43, 52, 57), NCE, "a Python list appended by a cacheit-decorated Python function of the test")
detail("core.tests.test_random", (32,), NCE, "two Python sums of draws from Python's seeded random module")
detail("core.tests.test_random", (61,), NCE, "three Python lists shuffled by Python's random.shuffle and _assumptions_shuffle")
detail("core.tests.test_traversal", (34,), NCE,
       "a Python list of the items of preorder_traversal, appended by a loop that calls skip() on one item")
detail("functions.combinatorial.tests.test_comb_numbers", (1212,), NCE,
       "a Python list of Python counts of multiset_permutations, appended by a loop over partitions")
detail("logic.tests.test_inference", (304, 312), NCE,
       "a Python list from which list.remove takes each model that satisfiable yields")
detail("matrices.tests.test_matrices", (974,), NCE, "a Python counter of the zero entries of randMatrix results")
detail("matrices.tests.test_matrixbase", (1710,), NCE, "a Python counter of the zero entries of randMatrix results")
detail("ntheory.tests.test_factor_", (218, 222, 224, 234, 237), NCE,
       "the length of factor_cache, the global factorization cache of sympy.ntheory.factor_")
detail("polys.numberfields.tests.test_utilities", (48,), NCE,
       "a Python list of the first 13 items of coeff_search, appended by a loop that stops with break")
detail("strategies.branch.tests.test_core", (100, 103), NCE, "a Python list appended by a Python callback of onaction")
detail("combinatorics.tests.test_perm_groups", (52,), NCE,
       "a Python list of the array forms of a consumed generator, sorted in place by list.sort")
detail("geometry.tests.test_entity", (99,), NCE,
       "the truth value of a Python list from which list.remove takes each reflected vertex that equals one of rpent")
detail("combinatorics.tests.test_permutations", (299, 333), NCE,
       "a Python list of the array_form of unrank results that later statements read again")
detail("combinatorics.tests.test_pc_groups", (72,), NCE,
       "a product built by a Python loop over the exponent vector, compared with a loop variable")
detail("polys.agca.tests.test_modules", (382,), NCE,
       "Python sums over zip() of the relation coefficients and the generators of a module")
# names the test binds to Python literals, Python operations or test-local helpers
detail("combinatorics.tests.test_perm_groups", (1198,), NCE,
       "the Python len() of a literal list compared with the len() of a name bound to conjugacy_classes")
detail("core.tests.test_containers", (27,), NCE, "the Python len() of a Python tuple compared with the len() of Tuple(*t)")
detail("matrices.tests.test_decompositions", (303, 318), NCE,
       "the message of a ValueError raised by a Python callback passed as iszerofunc")
detail("polys.numberfields.tests.test_modules", (745,), NCE,
       "the length of a Python list that find_min_poly fills through its powers argument")
detail("sets.tests.test_fancysets", (39, 78, 112), NCE,
       "a Python tuple of next() items of Python iter() over a set, which the extractor does not bind")
detail("simplify.tests.test_cse", (612,), NCE,
       "a Python list compared with substitutions into the items of a cse result with a Python postprocess callback")
detail("tensor.array.tests.test_immutable_ndim_array", (254, 255), NCE, "two Python lists of Python ints")
detail("tensor.array.tests.test_mutable_ndim_array", (259, 260), NCE, "two Python lists of Python ints")
detail("utilities.tests.test_iterables", (314, 318), NCE,
       "a Python list that the test checks rotate_left and rotate_right did not mutate")
detail("utilities.tests.test_lambdify", (1213,), NCE, "a Python list of mpmath values compared with mpmath.loggamma values")
detail("utilities.tests.test_misc", (72,), NCE, "two Python string literals")
detail("core.tests.test_basic", (169,), NCE, "the Python repr of the singleton registry S")
detail("core.tests.test_equal", (74, 76), NCE, "the class Symbol compared with a Python literal: comparison of a Python type object")
detail("core.tests.test_numbers", (974,), NCE, "nan is nan: identity of one imported singleton with itself")
detail("core.tests.test_power", (318,), NCE, "Python identity of an imported Symbol and the Python bool True")
detail("logic.tests.test_boolalg", (732, 733), NCE,
       "identity of the exported name and the S attribute of one singleton: a Python binding check")
detail("logic.tests.test_boolalg", (734, 735), NCE, "Python identity of a SymPy boolean singleton and a Python bool")
detail("logic.tests.test_boolalg", (736, 737), NCE,
       "the Python truth value (__bool__) of BooleanTrue and BooleanFalse; a JavaScript object has no truth protocol")
detail("logic.tests.test_lra_theory", (304,), NCE,
       "HANDLE_NEGATION, a module flag of sympy.logic.algorithms.lra_theory, which is not ported")
detail("parsing.tests.test_sympy_parser", (335,), NCE,
       "the length of _transformation, the private transformation table of sympy_parser")
detail("integrals.tests.test_risch", (518,), NCE, "_important_attrs, a private attribute of DifferentialExtension")
detail("ntheory.tests.test_qs", (66,), NCE,
       "a Python dict that _trial_division_stage, private to the quadratic sieve, fills through its argument")
detail("printing.tests.test_latex", (2638,), NCE,
       "latex of a sum of TransferFunctionMatrix objects of sympy.physics.control; physics is outside the base package")
detail("solvers.diophantine.tests.test_diophantine", (643, 647), NCE,
       "a Python list of list() of the tuples of a partition generator")
detail("solvers.ode.tests.test_systems", (1784, 1809, 1834, 1874, 1900), NCE,
       "Python sets of the items of _dict2graph, a private helper of sympy.solvers.ode.systems")
detail("solvers.tests.test_solveset", (3063,), NCE, "identities with S.Zero of the items of linear_coeffs over a Python iteration")
detail("tensor.array.expressions.tests.test_array_expressions", (593, 594, 595), NCE,
       "Python lists of the items of _EditArrayContraction, which symjs does not port")
detail("combinatorics.tests.test_permutations", (318,), NCE,
       "two Python sets of tuples of the items of two Python lists filled by loops")
detail("core.tests.test_function", (577, 580), NCE, "a Python set of the .name of each Symbol atom of a series")
detail("logic.tests.test_boolalg", (65,), NCE, "a Python set of And(*p) over the Python permutations of four relations")
detail("logic.tests.test_lra_theory", (102,), NCE,
       "the boundary encoding of LRASolver (sympy.logic.algorithms.lra_theory), which is not ported")
detail("ntheory.tests.test_residue", (174, 176), NCE,
       "a Python set of the ints of a range for which is_nthpow_residue holds, compared with a name the test builds")
detail("solvers.ode.tests.test_systems", (1782, 1807, 1832, 1872, 1898), NCE,
       "Python sets of tuples of the items of _component_division, a private helper of sympy.solvers.ode.systems")
detail("matrices.tests.test_matrices", (1723,), NCE, "_prec, the private precision of each Float of a jordan_form result")
detail("matrices.tests.test_matrixbase", (2457,), NCE, "_prec, the private precision of each Float of a jordan_form result")
detail("parsing.tests.test_sympy_parser", (206,), NCE,
       "a loop's input string compared with str of parse_expr(..., evaluate=False) and str of its doit()")
detail("series.tests.test_fourier", (56,), NCE,
       "items of Python enumerate() over a FourierSeries compared with its subscripts, in a helper's loop")
detail("solvers.tests.test_solveset", (80, 2201), NCE, "the Python len() of the items of two results paired by zip()")
detail("solvers.tests.test_solveset", (2473,), NCE, "the Python len() of each item of the args of a solveset result")
detail("tensor.array.tests.test_arrayop", (331,), NCE, "items of Python enumerate() over a Flatten iterator")
detail("tensor.array.tests.test_immutable_ndim_array", (138,), NCE,
       "the items of a Python for loop over an NDimArray compared with a Python counter")
detail("tensor.array.tests.test_mutable_ndim_array", (117,), NCE,
       "the items of a Python for loop over an NDimArray compared with a Python counter")
detail("core.tests.test_var", (23, 24, 34, 43, 44), NCE, "the value of Python eval() of var(...) in a namespace dict")
detail("integrals.tests.test_risch", (726,), NCE,
       "DE1 = DE2 = DifferentialExtension(...): one object under the two names of a chained assignment")
detail("solvers.tests.test_simplex", (72,), NCE,
       "a name of the chained assignment 'ans = optimum, argmax = lp(...)', which the extractor does not bind")
detail("categories.tests.test_drawing", (632, 636), NCE,
       "str of an ArrowStringDescription after Python attribute assignments to it")
detail("polys.matrices.tests.test_sdm", (48,), NCE, "A[0][0] = ZZ(2): Python item assignment into a row dict of an SDM")
detail("polys.tests.test_densebasic", (199, 208), NCE, "the dup_copy/dmp_copy result changed by Python item assignment, compared with the original list")
detail("core.tests.test_function", (1432,), NCE, "identity with S.One of the argument of a test-defined Function subclass's eval")
detail("matrices.tests.test_matrices", (2602,), NCE, "the parameters of a test-local helper, compared with ==")
detail("matrices.tests.test_matrixbase", (3311,), NCE, "the parameters of a test-local helper, compared with ==")
detail("plotting.tests.test_series", (608, 870), NCE, "the Python len() of the parameters of a test-local helper")
detail("polys.domains.tests.test_domains", (679,), NCE, "the parameters of a test-local conversion helper, compared with ==")
detail("functions.combinatorial.tests.test_comb_numbers", (974,), NCE, "a Python list of _nT values, a private helper")
detail("polys.matrices.tests.test_domainmatrix", (66,), NCE,
       "Python list copies of the rows of a list of lists, compared after DomainMatrix construction")
detail("polys.tests.test_polyroots", (102,), NCE,
       "Python set() of a list of substitutions into the roots_cubic result, compared with set() of another result")
detail("polys.tests.test_rootoftools", (679,), NCE, "str of each item of a Python list of eval_approx results")
detail("solvers.tests.test_solvers", (2280,), NCE, "Python sets of tuples of evalf(2) of the items of three solve results")
detail("matrices.tests.test_matrices", (2891,), NCE, "Python 'and' of == and the Python id() of two matrices")
detail("matrices.tests.test_matrixbase", (3568,), NCE, "Python 'and' of == and the Python id() of two matrices")
detail("polys.matrices.tests.test_domainscalar", (122,), NCE, "unary plus (__pos__) of a DomainScalar: a Python operator")
detail("polys.tests.test_puiseux", (136,), NCE, "unary plus (__pos__) of a PuiseuxPoly: a Python operator")
detail("polys.tests.test_pythonrational", (58, 59), NCE, "unary plus (__pos__) of a PythonMPQ: a Python operator")
detail("combinatorics.tests.test_permutations", (44,), NCE, "the length of a Python set display: Python hashing of SymPy objects")
detail("logic.tests.test_boolalg", (746,), NCE, "the length of a Python set display: Python hashing of SymPy objects")
detail("polys.agca.tests.test_extensions", (72,), NCE, "the length of a Python set display: Python hashing of SymPy objects")
detail("core.tests.test_numbers", (1822,), NCE, "two Python set displays: Python hashing of an Integer and an int")
detail("utilities.tests.test_iterables", (543,), NCE, "the length of a Python set comprehension: Python hashing of Permutations")
detail("combinatorics.tests.test_tensor_can", (13,), NCE, "the truth value of a non-empty Python list literal, which verifies nothing")
detail("solvers.ode.tests.test_riccati", (279,), NCE, "a Python list of loop variables compared with a name unpacked from match_riccati")
detail("utilities.tests.test_wester", (2187,), NCE, "a Python list of two limit calls compared with a Python list")
detail("polys.tests.test_polytools", (886, 887), NCE, "the Python bool() of a Poly compared by identity with True or False")
detail("polys.tests.test_polytools", (2723,), NCE, "Python isinstance of a factor_list item compared by identity with True")
detail("printing.tests.test_repr", (50, 72, 184), NCE, "Python eval() of a srepr string in a namespace dict")
detail("geometry.tests.test_plane", (242,), NCE, "str of a Python list of n(2) of the intersection points")
detail("polys.tests.test_specialpolys", (41,), NCE, "str of Python lists of n(3) of roots, one of them sorted by Python")
detail("solvers.ode.tests.test_ode", (820,), NCE, "the length of a Python list of free symbols whose names start with 'C'")
detail("utilities.tests.test_iterables", (518,), NCE, "the length of a Python list of slices of the items of binary_partitions")
detail("solvers.tests.test_solveset", (316,), NCE, "a Python tuple of subs and simplify over three loop values")
detail("utilities.tests.test_iterables", (379,), NCE, "Python str.join of the parts of each multiset partition of a string")
detail("functions.combinatorial.tests.test_comb_numbers", (473,), NCE, "str of a Python tuple of re and im of a Float")
detail("solvers.tests.test_simplex", (185,), NCE, "a Python tuple of an lpmin item and list() of the values of its dict")
# one-pass iterators and Python iteration builtins
detail("stats.tests.test_stochastic_process", (192, 193, 194, 205, 206, 207, 222, 223, 224, 300, 301, 302), SII,
       "list(zip(*tuples)): Python transposition of the communication_classes result")
detail("functions.combinatorial.tests.test_comb_numbers", (1033, 1067), SII,
       "a Python count, sum(1 for ...), of the items of a generator that satisfy a condition")
detail("functions.combinatorial.tests.test_comb_numbers", (1140,), SII, "a Python sum of the items of _AOP_product, a private helper")
detail("functions.combinatorial.tests.test_comb_numbers", (1210,), SII,
       "a Python count of multiset_permutations compared with len() of a Python list of multiset_derangements")
detail("polys.agca.tests.test_modules", (408,), SII,
       "a Python sum over zip() of the coefficients and generators from the private _groebner_vec")
detail("solvers.diophantine.tests.test_diophantine", (683, 692, 929), SII,
       "a Python sum of the squares of the items of a sum_of_four_squares or sum_of_squares result")
detail("utilities.tests.test_iterables", (831,), SII, "Python counts, sum(1 for ...), of the items of ordered_partitions")
detail("combinatorics.tests.test_polyhedron", (101,), SII, "sorted(map(sorted, faces)): Python sorting of the faces")
detail("ntheory.tests.test_factor_", (480,), SII, "Python sorted() of the items of antidivisors")
detail("polys.matrices.tests.test_xxm", (611, 618), SII, "Python sorted() of the items of iter_values or iter_items")
detail("utilities.tests.test_iterables", (83, 85), SII, "Python sorted() of the items of iproduct")
detail("core.tests.test_singleton", (76,), SII, "any() of identities with the values of a Python namespace dict")
detail("polys.tests.test_polyroots", (596,), SII, "any() over a Python list of numeric substitutions of roots")
detail("simplify.tests.test_cse", (531, 535), SII, "any() of a condition over the substitutions of a cse result")
detail("solvers.tests.test_solvers", (2165,), SII, "any() of ask(Q.real(i)) over the solutions of solve")
detail("utilities.tests.test_wester", (990,), SII, "any() of dummy_eq with one of two alternative unions")
detail("ntheory.tests.test_continued_fraction", (51, 52, 62, 64, 68), SII,
       "take, a test-local helper that applies itertools.islice to an infinite continued fraction iterator")
detail("ntheory.tests.test_qs", (104,), SII, "math.prod of Python powers of the factors of a Python dict")
detail("polys.numberfields.tests.test_primes", (141, 160, 172, 220), SII,
       "math.prod (imported from math) of the powers of the prime ideals of prime_decomp")
detail("printing.pretty.tests.test_pretty", (5303,), SII, "the text that pprint writes to a replaced Python sys.stdout")
detail("utilities.tests.test_iterables", (89, 90, 91, 98), SII,
       "Python 'in' on the infinite iterator of iproduct, which consumes it until a match")
detail("simplify.tests.test_cse", (45, 48, 51), SII, "itertools.islice of the infinite numbered_symbols iterator")
detail("utilities.tests.test_wester", (407, 423), SII, "itertools.islice of an infinite continued fraction iterator")
detail("matrices.tests.test_matrices", (3273,), SII, "not all() of is_zero over the items of a matrix product")
detail("matrices.tests.test_reductions", (137,), SII, "not all() of is_zero over the items of a matrix product")
detail("solvers.tests.test_solvers", (1782, 1784), SII, "all() of the Python truth values of the values of a solve result")
detail("ntheory.tests.test_factor_", (388, 410, 430, 483), SII, "Python type() of a generator result compared with list")
detail("polys.tests.test_partfrac", (202, 208, 216), SII,
       "apart_list with dummies=numbered_symbols('w'), an infinite iterator of symbols")
detail("sets.tests.test_fancysets", (258,), SII, "next() of Python iter() over a Range with an infinite start")
detail("sets.tests.test_sets", (1632,), SII, "next() of an iterator of a DisjointUnion after the loop consumed it")
detail("solvers.diophantine.tests.test_diophantine", (707,), SII, "next() of a power_representation generator in a Python while loop")
detail("logic.tests.test_inference", (303,), SII, "next() of a satisfiable generator after the test consumed it")
detail("core.tests.test_logic", (29, 31), SII, "_torf of a Python generator: a private helper of sympy.core.logic")
detail("matrices.tests.test_eigen", (109,), SII, "max() over the q of the entries of _eigenvects, a private cache")
detail("matrices.tests.test_matrixbase", (1813,), SII, "max() of abs() over the Float atoms of a matrix exponential")
detail("solvers.tests.test_solveset", (1678,), SII, "linsolve with a generator of symbols")
detail("solvers.tests.test_solveset", (1724,), SII, "linsolve with the infinite numbered_symbols iterator as the symbols")
detail("utilities.tests.test_iterables", (87, 88), SII, "iterable() of the iterator that iproduct returns")
detail("polys.tests.test_factortools", (299,), SII, "dmp_zz_wang_lead_coeffs with a Python iterator argument")
detail("sets.tests.test_sets", (1532, 1533), SII, "Union and Intersection of a Python generator of sets")
detail("simplify.tests.test_cse", (173,), SII, "cse of Python reversed() of a list")
detail("utilities.tests.test_iterables", (522,), SII, "len() of Python set() of the items of generate_bell")
detail("utilities.tests.test_iterables", (548,), SII, "Python str.join of the items of generate_derangements")


# Statements of expected-failure tests that the extractor does not run.
UNRUN = {("sympy.series.tests.test_limitseq", 165): "limit_seq does not return within the deadline"}

# A false reference comparison can supply an oracle only with an independent
# justification. The following assertions are independent checks within their
# respective functions and may be visited after an earlier qualified failure.
QUALIFIED = {
    # Strictly positive scaling preserves order, negative scaling reverses it.
    # Negation reverses order. For a <= b < 0 the reciprocal reverses order.
    # Equality permits substitution in prime, real and imaginary predicates (170-172).
    "sympy.assumptions.tests.test_rel_queries": {135, 136, 138, 139, 143, 149, 170, 171, 172},
    # A sum of lower triangular matrices has zeros above the diagonal.
    # A full-rank square matrix is invertible (46).
    "sympy.assumptions.tests.test_matrices": {46, 209, 211, 212},
    # One of y and y+k is even for k odd, and likewise for x and x+k.
    "sympy.core.tests.test_arit": {553, 554, 572, 573},
    "sympy.assumptions.tests.test_query": {1346, 1347, 1855, 1856, 2354},  # acos(0) = pi/2.
    # Dirichlet's test: sin(n) (1161) and exp(2*i*n) (1162) have bounded partial sums and 1/n decreases to zero.
    "sympy.concrete.tests.test_sums_products": {1161, 1162},
    # The base is >= 1, so the extrema occur at the indicated corners. A
    # negative integer exponent reverses the order on the positive axis.
    "sympy.calculus.tests.test_accumulationbounds": {154, 156},
    # Integrate exp(x**2 +/- I*x) by completing the square and applying erfi.
    # An antiderivative of sign(x) is abs(x) (42).
    "sympy.integrals.tests.test_failing_integrals": {42, 183},
    # At u=sqrt(2)-1 the logarithm arguments are u**2 and u**4 (257).
    # The roots of tan(x)=1 or sin(x)=cos(x) are pi/4 + k*pi.
    # The matrix inverse in 1457 follows from its determinant y*(x**2-1).
    # For x>0 the radical in W3-W5 is abs(x-1)/sqrt(x), and the
    # integrand in W6 is abs(sin(x)). The transform of 1 is delta.
    # (3 + sqrt(7))**3 = 90 + 34*sqrt(7), and the principal cube root of a positive number is real (238).
    "sympy.utilities.tests.test_wester": {238, 257, 978, 984, 1457, 2461, 2468, 2475, 2482, 2983},
    # Each of the first three equations has a unique real solution by the
    # definition of W on positive arguments (substitute -x in the last two).
    "sympy.solvers.tests.test_solveset": {1304, 1305, 1306},
    # The last row gives x = 0; then y + z = 100 and 10*y + 5*z = 200 give y = -60, z = 160,
    # which also satisfy 15*y + 10*z = 700.
    "sympy.solvers.tests.test_solvers": {416},
    # Matrix multiplication distributes on both sides without permuting factors.
    "sympy.matrices.expressions.tests.test_matexpr": {365, 366},
    # The support of Uniform(l, l+w) for w > 0 is [l, l+w].
    "sympy.stats.tests.test_continuous_rv": {1258},
    # Cross is alternating in its vector arguments.
    "sympy.vector.tests.test_vector": {41},
    # Printer fixtures specify the font, operation and grouping as literal text.
    "sympy.printing.tests.test_latex": {437, 2435},
    # Principal argument of -1 is pi, so its principal cube root is exp(I*pi/3).
    "sympy.core.tests.test_eval": {62},
    # psi(x+2) - psi(x+1) = 1/(x+1).
    "sympy.functions.combinatorial.tests.test_comb_factorials": {606},
}

# XFAIL expectations whose written values were checked independently.
for module, lines in {
    # det(A*B) = det(A)*det(B) for square A and B, in both directions.
    "sympy.assumptions.tests.test_satask": {94, 95},
    # For x < 2 the power is real only at isolated integers, and it is undefined at x = 2.
    "sympy.calculus.tests.test_util": {149},
    # N + 1 equal terms; the sum of n is N*(N + 1)/2.
    "sympy.concrete.tests.test_sums_products": {1551, 1552},
    # -ix has the unknown sign of ix; -x is nonpositive exactly when x is
    # nonnegative; an integer differs from a noninteger; b*0 is nan for infinite b.
    "sympy.core.tests.test_assumptions": {481, 540, 1033, 1111},
    # x >= floor(x) and x <= ceiling(x) for real x.
    "sympy.core.tests.test_relational": {866, 868},
    # (pi + E*I)*(E + pi*I) = (pi**2 + E**2)*I and (pi + pi*I)**4 = -4*pi**4.
    "sympy.core.tests.test_evalf": {98, 121},
    "sympy.core.tests.test_expr": {2168},  # 0.0*x is 0.0 for finite x.
    # rational=True converts each decimal string to its exact rational.
    "sympy.core.tests.test_sympify": {197, 670},
    # pi**1000 is irrational, so pi**1000 - int(pi**1000) > 0 and equals its absolute value;
    # cos(x)**2 + sin(x)**2 = 1.
    "sympy.functions.elementary.tests.test_complexes": {374, 378, 977, 978, 987},
    "sympy.functions.elementary.tests.test_exponential": {759, 760},  # log(x**i) = i*log(x) for x > 0.
    "sympy.functions.elementary.tests.test_integers": {642, 643, 644},  # y is real and 5 < 3 + E < 6.
    "sympy.functions.elementary.tests.test_trigonometric": {754, 755},  # tan = sin/cos.
    # The delta integral over z is Heaviside(x - y), whose integral over the
    # unit square is 1/2. The remaining integrals have closed forms by Frullani,
    # completing the square, the symmetry x -> a - x, the mean value property
    # of exp(exp(I*x)), sqrt(1 + sinh**2) = cosh, sqrt(2 + 2*sin(x)), the
    # substitution x = h*t, log(1/x)*log(x + 1) - polylog(2, -x), lower gamma,
    # Si and Ci, or elementary antiderivatives.
    "sympy.integrals.tests.test_failing_integrals": {61, 85, 91, 112, 124, 130, 135, 140, 150, 166, 176, 189, 197,
                                                    204, 210, 215, 220, 225, 230, 235, 240, 245, 260, 271, 277},
    "sympy.integrals.tests.test_heurisch": {227, 228, 229},  # The derivatives of f**2/2, f**3/3 and log(f).
    # Row 2*n of [A1; A2] is row n of A2 for n rows in A1.
    "sympy.matrices.expressions.tests.test_indexing": {175},
    "sympy.matrices.expressions.tests.test_slice": {54},  # The transpose of a block of a symmetric matrix.
    "sympy.polys.tests.test_partfrac": {237},  # x/(x + x*y) = 1/(1 + y).
    # The bases grow as 2*n/(r + 1) and n/(r + 1) for p > 0.
    "sympy.series.tests.test_gruntz": {461},
    "sympy.series.tests.test_limits": {531, 593},  # oo/(x**2 - 4) is oo for x > 2.
    # The sums grow as n/log(n) and log(n)**2/2; the dominant terms of the
    # other sums are 2**(n + 1)/n**2, 2**(n + 1)/n, 2**(n + 1)*log(n)/n**2,
    # 2**(2*n)*(2*n)!/(4*n**2), 4**(n + 1)/(3*n**2) and (2*n)!.
    "sympy.series.tests.test_limitseq": {160, 169, 173, 177},
    # The LaTeX applies f and h_{theta} to the written arguments.
    "sympy.parsing.tests.test_latex_lark": {825},
    "sympy.series.tests.test_nseries": {137, 138},  # x = O(x) = O(1) as x -> 0.
    "sympy.sets.tests.test_fancysets": {1240},
    # Both sides are the same sets; [0, 10] and [10, 15] join to [0, 15].
    "sympy.sets.tests.test_sets": {1001, 1244, 1554, 1726, 1728},
    # Each substitution reproduces the input expressions.
    "sympy.simplify.tests.test_cse": {189, 208, 213, 214, 215, 221, 227, 510, 673, 688},
    # x**2.0 = x**2; i = 2*n contradicts i <= 2*n - 1; for integers n = 0 or n >= 1 is n >= 0.
    "sympy.simplify.tests.test_simplify": {576, 577, 1000, 1007},
    "sympy.simplify.tests.test_trigsimp": {446},  # Equal at random points.
    "sympy.solvers.tests.test_constantsimp": {173},  # C1 + C2 is an arbitrary constant.
    "sympy.solvers.tests.test_decompogen": {39, 40, 41, 42},  # Each composition is the input.
    # (n - 1)/3 solves -n*y(n) + (n + 2)*y(n + 1) = n.
    "sympy.solvers.tests.test_recurr": {83},
    # The four roots of the quartic in tanh(x/2) solve sinh(x) + sech(x) = 0.
    "sympy.solvers.tests.test_solvers": {2086},
    # The roots of sin, cos and cos + sin; the solution set as a condition set;
    # 2*(3*x + 4)**5 = 6*7**(3*x + 9), which has no real root, and x**2 = 2**x as
    # condition sets of the same equations; increasing functions with one root;
    # (log(x) + 3*x - c)**2 = 0 and x*exp(x) = LambertW(3) = 3*exp(-LambertW(3));
    # sin(x) = sqrt(3)/2 and sin(y) = 1/2 independently; x = 0 from the first and
    # third equations, then y = z = 0; 2**x = -1, 2**x = 2**(x/3), 2**x = -32,
    # u**2 + u + 1 = 0 for u = 2**x, (4/3)**x = 16/9; u + 1/u = 4 for u = exp(x/2).
    "sympy.solvers.tests.test_solveset": {1292, 1295, 1298, 1319, 1324, 1327, 1343, 1345, 1347, 1352, 1378, 1531, 1891,
                                          2495, 2870, 2874, 2876, 2885, 2892, 2957},
    # Wester's problems with values checked by identities, series coefficients,
    # derivatives of the antiderivatives, or numerical sums, products and integrals.
    "sympy.utilities.tests.test_wester": {352, 357, 362, 423, 511, 650, 663, 673, 678, 684, 876, 881, 1000, 1005, 1010,
                                          1094, 1109, 1213, 1220, 1225, 1231, 1238, 1729, 1744, 1751, 1918, 1938, 1949,
                                          1957, 1965, 1973, 1981, 2010, 2019, 2027, 2082, 2091, 2100, 2110, 2119, 2163,
                                          2169, 2218, 2353, 2360, 2407, 2415, 2427, 2524, 2539, 2549, 2571, 2788, 2816},
}.items():
    QUALIFIED[module] = QUALIFIED.get(module, set()) | lines
