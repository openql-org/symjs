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

# These excluded comparisons precede independent assertions in the same function.
INDEPENDENT_SIBLINGS = {("sympy.concrete.tests.test_sums_products", 1161),
                        ("sympy.assumptions.tests.test_rel_queries", 148),
                        ("sympy.simplify.tests.test_hyperexpand", 94),
                        ("sympy.printing.tests.test_latex", 433),
                        ("sympy.printing.tests.test_latex", 435)}
