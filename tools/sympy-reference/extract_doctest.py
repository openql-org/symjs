#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# SPDX-FileCopyrightText: Copyright 2026 OpenQL Project
"""Extract a SymPy compatibility corpus from SymPy's own doctests.

For every doctest example in the in-scope modules whose source is a single
call ``f(args...)`` or method call ``obj.m(args...)``, the arguments are
evaluated in the doctest namespace and serialized to a JSON tree. The
expected output is ``str()`` of the result computed by the installed SymPy.

Usage: PYTHONHASHSEED=0 python3 tools/sympy-reference/extract_doctest.py tools/sympy-corpus/doctest
(the fixed hash seed keeps the order of printed sets reproducible)
"""

import os

os.environ.setdefault("MPLBACKEND", "Agg")  # doctests that plot must not open windows

import ast
import builtins
import contextlib
import io
import types
import re
import doctest
import signal
import importlib
import functools
import inspect
import json
import math
import random
import sys
import threading
import warnings
from itertools import groupby
from contextvars import ContextVar
from pathlib import Path
from corpus_shards import read_doctest_cases, write_shards
from doctest_expressions import Deriver
from collections import Counter, defaultdict

import sympy
from sympy import Basic, MatrixBase, NDimArray

# module -> category
MODULES = {
    "sympy.diffgeom": "diffgeom",
    "sympy.diffgeom.diffgeom": "diffgeom",
    "sympy.diffgeom.rn": "diffgeom",
    # Category theory and previously unmeasured mathematical modules remain in
    # the denominator even while their implementations are incomplete.
    "sympy.categories.baseclasses": "categories",
    "sympy.categories.diagram_drawing": "categories",
    "sympy.plotting.series": "plotting",
    "sympy.plotting.plot": "plotting",
    "sympy.plotting.plot_implicit": "plotting",
    "sympy.plotting.plotgrid": "plotting",
    "sympy.plotting.textplot": "plotting",
    "sympy.plotting.utils": "plotting",
    "sympy.plotting.intervalmath.interval_arithmetic": "plotting",
    "sympy.plotting.intervalmath.interval_membership": "plotting",
    "sympy.plotting.intervalmath.lib_interval": "plotting",

    "sympy.polys.numberfields.subfield": "polys",
    "sympy.combinatorics.perm_groups": "combinatorics",
    "sympy.combinatorics.named_groups": "combinatorics",
    "sympy.tensor.tensor": "tensor",
    "sympy.solvers.pde": "pde",
    # core
    "sympy.core.add": "core",
    "sympy.core.mul": "core",
    "sympy.core.power": "core",
    "sympy.core.expr": "core",
    "sympy.core.basic": "core",
    "sympy.core.function": "core",
    "sympy.core.numbers": "core",
    "sympy.core.symbol": "core",
    "sympy.core.relational": "core",
    "sympy.core.evalf": "core",
    "sympy.core.exprtools": "core",
    "sympy.core.sympify": "core",
    "sympy.core.intfunc": "core",
    # elementary functions
    "sympy.functions.elementary.complexes": "functions",
    "sympy.functions.elementary.exponential": "functions",
    "sympy.functions.elementary.trigonometric": "functions",
    "sympy.functions.elementary.hyperbolic": "functions",
    "sympy.functions.elementary.miscellaneous": "functions",
    "sympy.functions.elementary.integers": "functions",
    "sympy.functions.elementary.piecewise": "functions",
    # C99 math functions of codegen (symbolic functions, not code generation)
    "sympy.codegen.cfunctions": "functions",
    # simplification
    "sympy.simplify.simplify": "simplify",
    "sympy.simplify.radsimp": "simplify",
    "sympy.simplify.trigsimp": "simplify",
    "sympy.simplify.powsimp": "simplify",
    "sympy.simplify.ratsimp": "simplify",
    "sympy.simplify.sqrtdenest": "simplify",
    "sympy.polys.rationaltools": "simplify",
    "sympy.polys.partfrac": "simplify",
    # polynomials
    "sympy.polys.polytools": "polys",
    "sympy.polys.polyroots": "polys",
    "sympy.polys.polyfuncs": "polys",
    # solvers
    "sympy.solvers.solvers": "solvers",
    "sympy.solvers.solveset": "solvers",
    "sympy.solvers.ode.ode": "ode",
    "sympy.solvers.recurr": "solvers",
    "sympy.solvers.polysys": "solvers",
    "sympy.solvers.inequalities": "solvers",
    # calculus
    "sympy.integrals.integrals": "calculus",
    "sympy.series.limits": "calculus",
    "sympy.series.series": "calculus",
    "sympy.series.order": "calculus",
    "sympy.concrete.summations": "calculus",
    "sympy.concrete.products": "calculus",
    "sympy.calculus.util": "calculus",
    "sympy.calculus.singularities": "calculus",
    # linear algebra
    "sympy.matrices.matrixbase": "matrices",
    "sympy.matrices.dense": "matrices",
    "sympy.matrices.eigen": "matrices",
    "sympy.matrices.decompositions": "matrices",
    "sympy.matrices.solvers": "matrices",
    "sympy.matrices.determinant": "matrices",
    "sympy.matrices.reductions": "matrices",
    "sympy.matrices.subspaces": "matrices",
    "sympy.matrices.inverse": "matrices",
    # combinatorial / special functions (second tier)
    "sympy.functions.combinatorial.factorials": "special",
    "sympy.functions.combinatorial.numbers": "special",
    "sympy.functions.special.gamma_functions": "special",
    "sympy.functions.special.error_functions": "special",
    # general-purpose packages that many SymPy packages depend on (base candidates)
    "sympy.logic.boolalg": "logic",
    "sympy.logic.inference": "logic",
    "sympy.tensor.array.dense_ndim_array": "tensor",
    "sympy.tensor.array.ndim_array": "tensor",
    "sympy.tensor.array.arrayop": "tensor",
    "sympy.tensor.array.array_derivatives": "tensor",
    "sympy.tensor.indexed": "tensor",
    "sympy.ntheory.factor_": "ntheory",
    "sympy.ntheory.primetest": "ntheory",
    "sympy.ntheory.generate": "ntheory",
    "sympy.ntheory.residue_ntheory": "ntheory",
    "sympy.ntheory.continued_fraction": "ntheory",
    "sympy.ntheory.partitions_": "ntheory",
    "sympy.ntheory.modular": "ntheory",
    "sympy.ntheory.multinomial": "ntheory",
    "sympy.ntheory.digits": "ntheory",
    "sympy.ntheory.egyptian_fraction": "ntheory",
    "sympy.assumptions.ask": "assumptions",
    "sympy.assumptions.refine": "assumptions",
    "sympy.assumptions.assume": "assumptions",
    "sympy.utilities.iterables": "utilities",
    "sympy.combinatorics.permutations": "combinatorics",
    "sympy.printing.pretty.pretty": "printing",
    "sympy.integrals.transforms": "calculus",
    "sympy.integrals.laplace": "calculus",
    "sympy.calculus.accumulationbounds": "calculus",
    "sympy.matrices.expressions.matexpr": "matrices",
    "sympy.matrices.expressions.matmul": "matrices",
    "sympy.matrices.expressions.matadd": "matrices",
    "sympy.matrices.expressions.inverse": "matrices",
    "sympy.matrices.expressions.trace": "matrices",
    "sympy.matrices.expressions.determinant": "matrices",
    "sympy.matrices.expressions.blockmatrix": "matrices",
    "sympy.matrices.expressions.transpose": "matrices",
    # sets
    "sympy.sets.sets": "sets",
    "sympy.sets.fancysets": "sets",
    "sympy.sets.conditionset": "sets",
    "sympy.sets.contains": "sets",
    # special
    "sympy.functions.special.bessel": "special",
    "sympy.functions.special.zeta_functions": "special",
    "sympy.functions.special.hyper": "special",
    "sympy.functions.special.polynomials": "special",
    "sympy.functions.special.delta_functions": "special",
    "sympy.functions.special.beta_functions": "special",
    "sympy.functions.special.elliptic_integrals": "special",
    "sympy.functions.special.spherical_harmonics": "special",
    "sympy.functions.special.tensor_functions": "special",
    "sympy.functions.special.singularity_functions": "special",
    "sympy.functions.special.mathieu_functions": "special",
    # printing
    "sympy.printing.latex": "printing",
    "sympy.printing.str": "printing",
    # core
    "sympy.core.mod": "core",
    "sympy.core.containers": "core",
    "sympy.core.traversal": "core",
    "sympy.core.sorting": "core",
    # simplify
    "sympy.simplify.fu": "simplify",
    "sympy.simplify.cse_main": "simplify",
    "sympy.simplify.hyperexpand": "simplify",
    "sympy.simplify.combsimp": "simplify",
    "sympy.simplify.gammasimp": "simplify",
    "sympy.simplify.epathtools": "simplify",
    # polys
    "sympy.polys.orthopolys": "polys",
    "sympy.polys.specialpolys": "polys",
    "sympy.polys.numberfields.minpoly": "polys",
    "sympy.polys.polyutils": "polys",
    # solvers
    "sympy.solvers.diophantine.diophantine": "solvers",
    # ode
    "sympy.solvers.deutils": "ode",
    "sympy.solvers.ode.systems": "ode",
    # calculus
    "sympy.series.formal": "calculus",
    "sympy.series.fourier": "calculus",
    "sympy.series.limitseq": "calculus",
    "sympy.series.sequences": "calculus",
    "sympy.series.series_class": "calculus",
    "sympy.series.residues": "calculus",
    "sympy.concrete.gosper": "calculus",
    "sympy.concrete.delta": "calculus",
    "sympy.calculus.euler": "calculus",
    "sympy.calculus.finite_diff": "calculus",
    "sympy.integrals.manualintegrate": "calculus",
    "sympy.integrals.meijerint": "calculus",
    "sympy.integrals.heurisch": "calculus",
    "sympy.integrals.risch": "calculus",
    "sympy.integrals.rationaltools": "calculus",
    "sympy.integrals.singularityfunctions": "calculus",
    "sympy.integrals.trigonometry": "calculus",
    "sympy.integrals.deltafunctions": "calculus",
    # matrices
    "sympy.matrices.expressions.hadamard": "matrices",
    "sympy.matrices.expressions.kronecker": "matrices",
    "sympy.matrices.expressions.matpow": "matrices",
    "sympy.matrices.expressions.special": "matrices",
    "sympy.matrices.expressions.diagonal": "matrices",
    "sympy.matrices.expressions.funcmatrix": "matrices",
    "sympy.matrices.expressions.fourier": "matrices",
    "sympy.matrices.expressions.permutation": "matrices",
    "sympy.matrices.expressions.dotproduct": "matrices",
    "sympy.matrices.expressions.adjoint": "matrices",
    "sympy.matrices.expressions.slice": "matrices",
    "sympy.matrices.expressions.companion": "matrices",
    "sympy.matrices.sparse": "matrices",
    "sympy.matrices.immutable": "matrices",
    "sympy.matrices.normalforms": "matrices",
    # logic
    "sympy.logic.algorithms.dpll2": "logic",
    # combinatorics
    "sympy.combinatorics.partitions": "combinatorics",
    "sympy.combinatorics.subsets": "combinatorics",
    "sympy.combinatorics.graycode": "combinatorics",
    "sympy.combinatorics.prufer": "combinatorics",
    # ntheory
    "sympy.ntheory.qs": "ntheory",
    "sympy.ntheory.ecm": "ntheory",
    "sympy.ntheory.bbp_pi": "ntheory",
    # utilities
    "sympy.utilities.lambdify": "utilities",
    "sympy.utilities.misc": "utilities",
    "sympy.utilities.enumerative": "utilities",
    # tensor
    "sympy.tensor.array.mutable_ndim_array": "tensor",
    "sympy.tensor.array.sparse_ndim_array": "tensor",
    "sympy.tensor.index_methods": "tensor",
    # packages ported to the base module later
    "sympy.discrete.transforms": "discrete",
    "sympy.discrete.convolutions": "discrete",
    "sympy.discrete.recurrences": "discrete",
    "sympy.algebras.quaternion": "algebras",
    "sympy.strategies.core": "strategies",
    "sympy.strategies.rl": "strategies",
    "sympy.strategies.tools": "strategies",
    "sympy.strategies.traverse": "strategies",
    "sympy.strategies.tree": "strategies",
    "sympy.strategies.util": "strategies",
    "sympy.strategies.branch.core": "strategies",
    "sympy.strategies.branch.tools": "strategies",
    "sympy.strategies.branch.traverse": "strategies",
    "sympy.unify.core": "unify",
    "sympy.unify.rewrite": "unify",
    "sympy.unify.usympy": "unify",
    "sympy.geometry.entity": "geometry",
    "sympy.geometry.point": "geometry",
    "sympy.geometry.line": "geometry",
    "sympy.geometry.plane": "geometry",
    "sympy.geometry.polygon": "geometry",
    "sympy.geometry.ellipse": "geometry",
    "sympy.geometry.curve": "geometry",
    "sympy.geometry.parabola": "geometry",
    "sympy.geometry.util": "geometry",
    "sympy.geometry.exceptions": "geometry",
    "sympy.vector.basisdependent": "vector",
    "sympy.vector.coordsysrect": "vector",
    "sympy.vector.deloperator": "vector",
    "sympy.vector.dyadic": "vector",
    "sympy.vector.functions": "vector",
    "sympy.vector.implicitregion": "vector",
    "sympy.vector.integrals": "vector",
    "sympy.vector.kind": "vector",
    "sympy.vector.operators": "vector",
    "sympy.vector.orienters": "vector",
    "sympy.vector.parametricregion": "vector",
    "sympy.vector.point": "vector",
    "sympy.vector.scalar": "vector",
    "sympy.vector.vector": "vector",
    # sympy.stats, part 1: random symbols and the single-variable distributions
    "sympy.stats.rv": "stats",
    "sympy.stats.rv_interface": "stats",
    "sympy.stats.crv": "stats",
    "sympy.stats.crv_types": "stats",
    "sympy.stats.drv": "stats",
    "sympy.stats.drv_types": "stats",
    "sympy.stats.frv": "stats",
    "sympy.stats.frv_types": "stats",
    "sympy.stats.compound_rv": "stats",
    "sympy.stats.error_prop": "stats",
    "sympy.stats.symbolic_probability": "stats",
    # sympy.stats, part 2: joint, matrix and random-matrix distributions, stochastic processes and the
    # symbolic multivariate probability nodes
    "sympy.stats.joint_rv": "stats",
    "sympy.stats.joint_rv_types": "stats",
    "sympy.stats.matrix_distributions": "stats",
    "sympy.stats.random_matrix": "stats",
    "sympy.stats.random_matrix_models": "stats",
    "sympy.stats.stochastic_process": "stats",
    "sympy.stats.stochastic_process_types": "stats",
    "sympy.stats.symbolic_multivariate_probability": "stats",
    # printing: the symbolic printers and the printer framework
    "sympy.printing.repr": "printing",
    "sympy.printing.tree": "printing",
    "sympy.printing.tableform": "printing",
    "sympy.printing.dot": "printing",
    "sympy.printing.mathml": "printing",
    "sympy.printing.precedence": "printing",
    "sympy.printing.printer": "printing",
    "sympy.printing.conventions": "printing",
    "sympy.printing.defaults": "printing",
    "sympy.printing.pretty.pretty_symbology": "printing",
    "sympy.printing.pretty.stringpict": "printing",
    # utilities usable in JavaScript
    "sympy.utilities.decorator": "utilities",
    "sympy.utilities.memoization": "utilities",
    # polys and matrices: the user-level modules, the low-level representation modules, domains,
    # DomainMatrix, agca and numberfields (packages themselves are not selected: api_inventory() would
    # re-attribute the names of their submodules)
    "sympy.matrices.common": "matrices",
    "sympy.matrices.matrices": "matrices",
    "sympy.matrices.repmatrix": "matrices",
    "sympy.matrices.graph": "matrices",
    "sympy.matrices.kind": "matrices",
    "sympy.matrices.exceptions": "matrices",
    "sympy.matrices.utilities": "matrices",
    "sympy.matrices.sparsetools": "matrices",
    "sympy.matrices.expressions.applyfunc": "matrices",
    "sympy.matrices.expressions.factorizations": "matrices",
    "sympy.matrices.expressions.sets": "matrices",
    "sympy.matrices.expressions._shape": "matrices",
    "sympy.polys.appellseqs": "polys",
    "sympy.polys.constructor": "polys",
    "sympy.polys.dispersion": "polys",
    "sympy.polys.fglmtools": "polys",
    "sympy.polys.fields": "polys",
    "sympy.polys.groebnertools": "polys",
    "sympy.polys.heuristicgcd": "polys",
    "sympy.polys.modulargcd": "polys",
    "sympy.polys.monomials": "polys",
    "sympy.polys.multivariate_resultants": "polys",
    "sympy.polys.orderings": "polys",
    "sympy.polys.polyclasses": "polys",
    "sympy.polys.polyconfig": "polys",
    "sympy.polys.polyerrors": "polys",
    "sympy.polys.polymatrix": "polys",
    "sympy.polys.polyoptions": "polys",
    "sympy.polys.polyquinticconst": "polys",
    "sympy.polys.puiseux": "polys",
    "sympy.polys.ring_series": "polys",
    "sympy.polys.rings": "polys",
    "sympy.polys.rootoftools": "polys",
    "sympy.polys.solvers": "polys",
    "sympy.polys.subresultants_qq_zz": "polys",
    "sympy.polys.compatibility": "polys",
    "sympy.polys.domainmatrix": "polys",
    "sympy.polys.densearith": "polys",
    "sympy.polys.densebasic": "polys",
    "sympy.polys.densetools": "polys",
    "sympy.polys.galoistools": "polys",
    "sympy.polys.sqfreetools": "polys",
    "sympy.polys.factortools": "polys",
    "sympy.polys.distributedmodules": "polys",
    "sympy.polys.domains.domain": "polys",
    "sympy.polys.domains.domainelement": "polys",
    "sympy.polys.domains.ring": "polys",
    "sympy.polys.domains.field": "polys",
    "sympy.polys.domains.simpledomain": "polys",
    "sympy.polys.domains.compositedomain": "polys",
    "sympy.polys.domains.characteristiczero": "polys",
    "sympy.polys.domains.integerring": "polys",
    "sympy.polys.domains.rationalfield": "polys",
    "sympy.polys.domains.realfield": "polys",
    "sympy.polys.domains.complexfield": "polys",
    "sympy.polys.domains.mpelements": "polys",
    "sympy.polys.domains.algebraicfield": "polys",
    "sympy.polys.domains.finitefield": "polys",
    "sympy.polys.domains.modularinteger": "polys",
    "sympy.polys.domains.gaussiandomains": "polys",
    "sympy.polys.domains.expressiondomain": "polys",
    "sympy.polys.domains.expressionrawdomain": "polys",
    "sympy.polys.domains.polynomialring": "polys",
    "sympy.polys.domains.fractionfield": "polys",
    "sympy.polys.domains.old_polynomialring": "polys",
    "sympy.polys.domains.old_fractionfield": "polys",
    "sympy.polys.domains.quotientring": "polys",
    "sympy.polys.matrices.domainmatrix": "polys",
    "sympy.polys.matrices.domainscalar": "polys",
    "sympy.polys.matrices.ddm": "polys",
    "sympy.polys.matrices.sdm": "polys",
    "sympy.polys.matrices.dense": "polys",
    "sympy.polys.matrices.eigen": "polys",
    "sympy.polys.matrices.exceptions": "polys",
    "sympy.polys.matrices.linsolve": "polys",
    "sympy.polys.matrices.lll": "polys",
    "sympy.polys.matrices.normalforms": "polys",
    "sympy.polys.matrices.rref": "polys",
    "sympy.polys.agca.extensions": "polys",
    "sympy.polys.agca.homomorphisms": "polys",
    "sympy.polys.agca.ideals": "polys",
    "sympy.polys.agca.modules": "polys",
    "sympy.polys.numberfields.basis": "polys",
    "sympy.polys.numberfields.exceptions": "polys",
    "sympy.polys.numberfields.galois_resolvents": "polys",
    "sympy.polys.numberfields.modules": "polys",
    "sympy.polys.numberfields.primes": "polys",
    "sympy.polys.numberfields.resolvent_lookup": "polys",
    "sympy.polys.numberfields.utilities": "polys",
    # core, assumptions, sets, logic, concrete, crypto, liealgebras, parsing and the other mathematical modules
    "sympy.abc": "core",
    "sympy.core.operations": "core",
    "sympy.core.parameters": "core",
    "sympy.core.random": "core",
    "sympy.core.rules": "core",
    "sympy.core.singleton": "core",
    "sympy.core.facts": "core",
    "sympy.assumptions.cnf": "assumptions",
    "sympy.assumptions.facts": "assumptions",
    "sympy.assumptions.lra_satask": "assumptions",
    "sympy.assumptions.predicates.calculus": "assumptions",
    "sympy.assumptions.predicates.common": "assumptions",
    "sympy.assumptions.predicates.matrices": "assumptions",
    "sympy.assumptions.predicates.ntheory": "assumptions",
    "sympy.assumptions.predicates.order": "assumptions",
    "sympy.assumptions.predicates.sets": "assumptions",
    "sympy.assumptions.relation.binrel": "assumptions",
    "sympy.assumptions.relation.equality": "assumptions",
    "sympy.assumptions.satask": "assumptions",
    "sympy.assumptions.sathandlers": "assumptions",
    "sympy.assumptions.wrapper": "assumptions",
    "sympy.combinatorics.coset_table": "combinatorics",
    "sympy.combinatorics.free_groups": "combinatorics",
    "sympy.combinatorics.fp_groups": "combinatorics",
    "sympy.combinatorics.rewritingsystem": "combinatorics",
    "sympy.combinatorics.group_numbers": "combinatorics",
    "sympy.combinatorics.homomorphisms": "combinatorics",
    "sympy.combinatorics.pc_groups": "combinatorics",
    "sympy.combinatorics.schur_number": "combinatorics",
    "sympy.combinatorics.galois": "combinatorics",
    "sympy.concrete.expr_with_intlimits": "calculus",
    "sympy.concrete.expr_with_limits": "calculus",
    "sympy.concrete.guess": "calculus",
    "sympy.crypto.crypto": "crypto",
    "sympy.functions.elementary._trigonometric_special": "functions",
    "sympy.integrals": "calculus",
    "sympy.integrals.intpoly": "calculus",
    "sympy.integrals.quadrature": "calculus",
    "sympy.liealgebras.cartan_matrix": "liealgebras",
    "sympy.liealgebras.cartan_type": "liealgebras",
    "sympy.liealgebras.dynkin_diagram": "liealgebras",
    "sympy.liealgebras.root_system": "liealgebras",
    "sympy.liealgebras.type_a": "liealgebras",
    "sympy.liealgebras.type_b": "liealgebras",
    "sympy.liealgebras.type_c": "liealgebras",
    "sympy.liealgebras.type_d": "liealgebras",
    "sympy.liealgebras.type_e": "liealgebras",
    "sympy.liealgebras.type_f": "liealgebras",
    "sympy.liealgebras.type_g": "liealgebras",
    "sympy.liealgebras.weyl_group": "liealgebras",
    "sympy.logic.algorithms.dpll": "logic",
    "sympy.logic.algorithms.lra_theory": "logic",
    "sympy.logic.utilities.dimacs": "logic",
    "sympy.ntheory.elliptic_curve": "ntheory",
    "sympy.parsing.sympy_parser": "parsing",
    "sympy.parsing.mathematica": "parsing",
    'sympy.parsing.latex': "parsing",
    'sympy.parsing.latex._parse_latex_antlr': "parsing",
    'sympy.parsing.latex.errors': "parsing",
    'sympy.parsing.latex.lark': "parsing",
    'sympy.parsing.latex.lark.latex_parser': "parsing",
    'sympy.parsing.latex.lark.transformer': "parsing",
    "sympy.series.acceleration": "calculus",
    "sympy.series.approximants": "calculus",
    "sympy.series.kauers": "calculus",
    "sympy.sets.ordinals": "sets",
    "sympy.sets.powerset": "sets",
    "sympy.sets.setexpr": "sets",
    "sympy.solvers": "solvers",
    "sympy.solvers.bivariate": "solvers",
    "sympy.solvers.decompogen": "solvers",
    "sympy.solvers.simplex": "solvers",
    "sympy.solvers.ode.nonhomogeneous": "ode",
    "sympy.solvers.ode.single": "ode",
    "sympy.solvers.ode.subscheck": "ode",
    "sympy.stats": "stats",
    "sympy.tensor.array": "tensor",
    "sympy.tensor.array.array_comprehension": "tensor",
    "sympy.tensor.array.expressions": "tensor",
    "sympy.tensor.array.expressions.array_expressions": "tensor",
    "sympy.tensor.array.expressions.conv_array_to_indexed": "tensor",
    "sympy.tensor.array.expressions.from_array_to_indexed": "tensor",
    "sympy.tensor.array.expressions.utils": "tensor",
    "sympy.tensor.array.expressions.from_array_to_matrix": "tensor",
    "sympy.tensor.array.expressions.from_indexed_to_array": "tensor",
    "sympy.tensor.functions": "tensor",
    # previously unselected modules with a source counterpart (2026-11-11)
    "sympy.polys.euclidtools": "polys",
    "sympy.polys.rootisolation": "polys",
    "sympy.holonomic.holonomic": "holonomic",
    "sympy.holonomic.recurrence": "holonomic",
    "sympy.combinatorics.polyhedron": "combinatorics",
    "sympy.combinatorics.tensor_can": "combinatorics",
    "sympy.combinatorics.util": "combinatorics",
    "sympy.combinatorics.generators": "combinatorics",
    "sympy.combinatorics.group_constructs": "combinatorics",
    "sympy.core.assumptions": "core",
    "sympy.core.kind": "core",
    "sympy.core.logic": "core",
    "sympy.solvers.ode.lie_group": "ode",
    # Mathematical base modules are measured even before their implementation.
    "sympy.functions.special.bsplines": "special",
    "sympy.polys.numberfields.galoisgroups": "polys",
    "sympy.tensor.toperators": "tensor",
}


# names of sympy.stats that need an external sampling library (numpy, scipy, pymc): out of scope
STATS_SAMPLING = {"sample", "sample_iter", "sampling_density", "sample_stochastic_process"}


# an input class that symjs has no instances of (the reason recorded for such an input)
ABSTRACT_DETAIL = "the abstract base class has no instances in symjs"
# a method that SymPy defines to raise for an object that symjs makes usable: Q.P = Predicate("P") is an
# UndefinedPredicate in SymPy, which cannot dispatch, and a symjs predicate that takes registered methods
UNDEFINED_PREDICATE_DETAIL = ("sympy.assumptions.assume.UndefinedPredicate.register: a symjs Predicate(name) takes "
                              "registered methods")


def stats_public():
    """The public names of sympy.stats defined in the in-scope stats modules (MODULES), without the
    sampling functions."""
    import sympy.stats as _stats
    return {n for n in _stats.__all__ if getattr(getattr(_stats, n), "__module__", "") in MODULES and n not in STATS_SAMPLING}

# subpackages whose public names are not top-level sympy names (sympy.discrete.linrec,
# sympy.strategies.rm_id, sympy.unify.unify, ...): calls of them count as public API calls in
# the modules of that subpackage
# modules whose own public definitions are API of that module (not top-level sympy names): the newly
# selected core/assumptions/logic/... modules and modules whose documented functions live in the module only
# (deltasummation, gosper_sum, dpll_satisfiable, finite_diff, compogen, groups_count, ...)
LOCAL_PUBLIC = {
    "sympy.codegen.cfunctions",
    "sympy.categories.diagram_drawing", "sympy.plotting.textplot", "sympy.plotting.plot",
    "sympy.abc", "sympy.assumptions.assume", "sympy.assumptions.cnf", "sympy.assumptions.facts",
    "sympy.assumptions.lra_satask", "sympy.assumptions.predicates.calculus", "sympy.assumptions.predicates.common",
    "sympy.assumptions.predicates.matrices", "sympy.assumptions.predicates.ntheory",
    "sympy.assumptions.predicates.order", "sympy.assumptions.predicates.sets", "sympy.assumptions.relation.binrel",
    "sympy.assumptions.relation.equality", "sympy.assumptions.satask", "sympy.assumptions.sathandlers",
    "sympy.assumptions.wrapper", "sympy.calculus.accumulationbounds", "sympy.calculus.singularities",
    "sympy.calculus.util", "sympy.combinatorics.coset_table", "sympy.combinatorics.fp_groups",
    "sympy.combinatorics.free_groups", "sympy.combinatorics.galois",
    "sympy.combinatorics.group_numbers", "sympy.combinatorics.homomorphisms", "sympy.combinatorics.pc_groups",
    "sympy.combinatorics.schur_number", "sympy.concrete.delta", "sympy.concrete.expr_with_intlimits",
    "sympy.concrete.expr_with_limits", "sympy.concrete.gosper", "sympy.concrete.guess", "sympy.concrete.products",
    "sympy.core.exprtools", "sympy.core.facts", "sympy.core.intfunc", "sympy.core.mod",
    "sympy.core.operations", "sympy.core.parameters", "sympy.core.random",
    "sympy.core.rules", "sympy.core.singleton", "sympy.core.sorting", "sympy.crypto.crypto",
    "sympy.functions.combinatorial.factorials", "sympy.functions.elementary._trigonometric_special",
    "sympy.functions.elementary.integers", "sympy.functions.elementary.miscellaneous",
    "sympy.functions.elementary.piecewise", "sympy.functions.special.beta_functions",
    "sympy.functions.special.delta_functions", "sympy.functions.special.singularity_functions", "sympy.integrals",
    "sympy.integrals.intpoly", "sympy.integrals.laplace", "sympy.integrals.quadrature",
    "sympy.integrals.transforms", "sympy.liealgebras.cartan_matrix", "sympy.liealgebras.cartan_type",
    "sympy.liealgebras.dynkin_diagram", "sympy.liealgebras.root_system", "sympy.liealgebras.type_a",
    "sympy.liealgebras.type_b", "sympy.liealgebras.type_c", "sympy.liealgebras.type_d", "sympy.liealgebras.type_e",
    "sympy.liealgebras.type_f", "sympy.liealgebras.type_g", "sympy.liealgebras.weyl_group",
    "sympy.logic.algorithms.dpll", "sympy.logic.algorithms.dpll2", "sympy.logic.algorithms.lra_theory",
    "sympy.logic.utilities.dimacs", "sympy.ntheory.bbp_pi", "sympy.ntheory.continued_fraction",
    "sympy.ntheory.egyptian_fraction", "sympy.ntheory.elliptic_curve", "sympy.ntheory.residue_ntheory",
    'sympy.parsing.latex', 'sympy.parsing.latex._parse_latex_antlr', 'sympy.parsing.latex.errors', 'sympy.parsing.latex.lark', 'sympy.parsing.latex.lark.latex_parser', 'sympy.parsing.latex.lark.transformer',
    "sympy.parsing.mathematica", "sympy.parsing.sympy_parser", "sympy.series.acceleration",
    "sympy.series.approximants", "sympy.series.kauers", "sympy.series.order", "sympy.sets.conditionset",
    "sympy.sets.contains", "sympy.sets.fancysets", "sympy.sets.ordinals", "sympy.sets.powerset",
    "sympy.sets.setexpr", "sympy.simplify.combsimp", "sympy.solvers", "sympy.solvers.bivariate",
    "sympy.solvers.decompogen", "sympy.solvers.deutils", "sympy.solvers.ode.nonhomogeneous",
    "sympy.solvers.ode.single", "sympy.solvers.ode.subscheck", "sympy.solvers.simplex", "sympy.stats",
    "sympy.tensor.array", "sympy.tensor.array.array_comprehension", "sympy.tensor.array.array_derivatives",
    "sympy.tensor.array.dense_ndim_array", "sympy.tensor.array.expressions",
    "sympy.tensor.array.expressions.array_expressions", "sympy.tensor.array.expressions.from_array_to_matrix",
    "sympy.tensor.array.expressions.conv_array_to_indexed", "sympy.tensor.array.expressions.from_array_to_indexed",
    "sympy.tensor.array.expressions.utils",
    "sympy.tensor.array.expressions.from_indexed_to_array", "sympy.tensor.array.mutable_ndim_array",
    "sympy.tensor.array.sparse_ndim_array", "sympy.tensor.functions", "sympy.tensor.indexed",
    "sympy.combinatorics.tensor_can", "sympy.combinatorics.util", "sympy.core.assumptions", "sympy.core.kind", "sympy.core.logic", "sympy.holonomic.holonomic", "sympy.holonomic.recurrence", "sympy.solvers.ode.lie_group", "sympy.integrals.deltafunctions", "sympy.integrals.heurisch", "sympy.integrals.meijerint", "sympy.integrals.rationaltools", "sympy.integrals.trigonometry", "sympy.ntheory.digits", "sympy.ntheory.ecm", "sympy.ntheory.modular", "sympy.ntheory.qs", "sympy.polys.orthopolys", "sympy.printing.conventions", "sympy.printing.pretty.pretty_symbology", "sympy.printing.pretty.stringpict", "sympy.stats.error_prop", "sympy.strategies.tree", "sympy.unify.rewrite", "sympy.unify.usympy", "sympy.utilities.decorator", "sympy.utilities.misc", "sympy.matrices.kind",
}

# the low-level polys modules: their module-level functions (gf_add, dup_strip, monomial_mul, dispersion,
# sdm_add, rs_series, solve_lin_sys, smith_normal_form, round_two, ...) are their public API
INTERNAL_PUBLIC = {
    "sympy.combinatorics.coset_table", "sympy.combinatorics.fp_groups", "sympy.combinatorics.free_groups",
    "sympy.combinatorics.homomorphisms", "sympy.combinatorics.pc_groups",
    "sympy.matrices.expressions._shape", "sympy.matrices.expressions.companion",
    "sympy.matrices.expressions.fourier", "sympy.matrices.kind", "sympy.matrices.normalforms",
    "sympy.matrices.sparsetools", "sympy.polys.agca.extensions", "sympy.polys.agca.homomorphisms",
    "sympy.polys.agca.ideals", "sympy.polys.appellseqs", "sympy.polys.constructor", "sympy.polys.densearith",
    "sympy.polys.densebasic", "sympy.polys.densetools", "sympy.polys.dispersion", "sympy.polys.distributedmodules",
    "sympy.polys.domains.domain", "sympy.polys.factortools", "sympy.polys.galoistools", "sympy.polys.groebnertools",
    "sympy.polys.heuristicgcd", "sympy.polys.matrices.ddm", "sympy.polys.matrices.dense",
    "sympy.polys.matrices.domainmatrix", "sympy.polys.matrices.linsolve", "sympy.polys.matrices.normalforms",
    "sympy.polys.matrices.sdm", "sympy.polys.modulargcd", "sympy.polys.monomials", "sympy.polys.numberfields.basis",
    "sympy.polys.numberfields.galois_resolvents", "sympy.polys.numberfields.modules",
    "sympy.polys.numberfields.primes", "sympy.polys.numberfields.utilities", "sympy.polys.orderings",
    "sympy.polys.polyoptions", "sympy.polys.puiseux", "sympy.polys.ring_series", "sympy.polys.solvers",
    "sympy.polys.sqfreetools",
    "sympy.polys.euclidtools",
    "sympy.polys.rootisolation",
}

SUBPACKAGE_PUBLIC = {
    "sympy.diffgeom": ("sympy.diffgeom",),
    "sympy.crypto.": ("sympy.crypto",),
    "sympy.liealgebras.": ("sympy.liealgebras",),
    "sympy.categories.": ("sympy.categories",),
    "sympy.combinatorics.": ("sympy.combinatorics",),
    "sympy.tensor.tensor": ("sympy.tensor.tensor",),
    "sympy.discrete.": ("sympy.discrete", "sympy.discrete.recurrences"),
    "sympy.strategies.branch.": ("sympy.strategies.branch",),
    "sympy.strategies.": ("sympy.strategies",),
    "sympy.unify.": ("sympy.unify",),
    # sympy.vector exports orthogonalize only from sympy.vector.functions
    "sympy.vector.": ("sympy.vector", "sympy.vector.functions"),
}


def subpackage_public(modname):
    """Public definitions of a selected module and its subpackage exports."""
    # A documented public function/class belongs to the selected module's API
    # even when it is not re-exported by sympy.__init__. Imported helpers and
    # private definitions do not become public merely by appearing in dir().
    mod = importlib.import_module(modname)
    names = {n for n, v in vars(mod).items()
             if not n.startswith("_") and callable(v)
             and getattr(v, "__module__", None) == modname}
    if modname == "sympy.polys.matrices.linsolve":
        names |= {"_linsolve", "_linear_eq_to_dict", "_lin_eq2dict"}
    if modname.startswith("sympy.stats."):
        names -= STATS_SAMPLING
        names |= set(stats_public())
        if modname not in LOCAL_PUBLIC:
            return names
    pkgs_all = []
    if modname in LOCAL_PUBLIC:
        # the module's own public definitions are API of that module (not top-level sympy names)
        pkgs_all.append((modname,))
    for prefix, pkgs in SUBPACKAGE_PUBLIC.items():
        if modname.startswith(prefix):
            pkgs_all.append(pkgs)
            break
    for pkgs in pkgs_all:
        for pkg in pkgs:
            m = importlib.import_module(pkg)
            # a package's __all__, or the public functions a module defines
            names |= set(getattr(m, "__all__", None) or [n for n in dir(m) if not n.startswith("_") and getattr(getattr(m, n), "__module__", None) == pkg])
    if modname in INTERNAL_PUBLIC:
        # the module's own public functions are its API (SymPy does not re-export them at top level)
        mod = importlib.import_module(modname)
        names |= {n for n, v in vars(mod).items() if not n.startswith("_") and callable(v) and getattr(v, "__module__", None) == modname}
    return names

def symbol_assumptions(symbol):
    """Constructor facts, including False; inferred facts are rebuilt by the API."""
    return {k: v for k, v in symbol._assumptions_orig.items()
            if isinstance(v, bool) and not (k == "commutative" and v)}


DUMMY_IDS = {}

# a Python range is written out item by item; longer ones are not serialized
MAX_RANGE_ITEMS = 10000


class Unsupported(Exception):
    pass


class PythonRuntime(Exception):
    pass


class NotSympy(Exception):
    pass


def is_sympy_operand(receiver, args):
    """Whether an operator, attribute or subscript expression involves a SymPy object (not a module,
    the S registry or plain Python values)."""
    from sympy.core.singleton import SingletonRegistry
    if isinstance(receiver, (types.ModuleType, SingletonRegistry)):
        return False
    def sympy_object(v):
        mod = type(v).__module__ or ""
        return (isinstance(v, Basic) or mod.startswith(("sympy.", "mpmath."))
                or (isinstance(v, type) and (v.__module__ or "").startswith("sympy.")))
    def sympy_value(v, objects):
        # a SymPy object that is a dict (Cycle, a polynomial ring element) counts as an object, not as its items
        if objects and sympy_object(v):
            return True
        if isinstance(v, (list, tuple, set, frozenset)):
            return any(sympy_value(i, objects) for i in v)
        if isinstance(v, dict):
            return any(sympy_value(k, objects) or sympy_value(i, objects) for k, i in v.items())
        return sympy_object(v)
    # a Python number or string does not dispatch to such an object on its right (4 - p is p.__rsub__(4))
    scalar = type(receiver) in (int, float, complex, bool, str)
    return sympy_value(receiver, True) or any(sympy_value(a, not scalar) for a in args)


def _same_series(diff):
    """The series rebuilt from its function has the same leading terms."""
    try:
        return diff().expand() == 0
    except Exception:
        return False


def callback_expr(callback, variable):
    """Translate a unary arithmetic Python callback without evaluating its comparisons."""
    import dis
    import operator
    arithmetic = {"+": operator.add, "-": operator.sub, "*": operator.mul,
                  "/": operator.truediv, "**": operator.pow, "%": sympy.Mod}
    comparisons = {"==": sympy.Eq, "!=": sympy.Ne, "<": sympy.Lt,
                   "<=": sympy.Le, ">": sympy.Gt, ">=": sympy.Ge}
    stack = []
    for instruction in dis.get_instructions(callback):
        op = instruction.opname
        if op in ("RESUME", "CACHE", "NOP"):
            continue
        if op in ("LOAD_FAST", "LOAD_FAST_BORROW") and instruction.arg == 0:
            stack.append(variable)
        elif op in ("LOAD_CONST", "LOAD_SMALL_INT", "RETURN_CONST"):
            if not isinstance(instruction.argval, (int, float, bool)):
                raise Unsupported("Transform callback")
            value = sympy.sympify(instruction.argval)
            if op == "RETURN_CONST":
                return value
            stack.append(value)
        elif op in ("BINARY_OP", "COMPARE_OP") and len(stack) >= 2:
            operators = arithmetic if op == "BINARY_OP" else comparisons
            f = operators.get(instruction.argrepr)
            if f is None:
                raise Unsupported("Transform callback")
            right, left = stack.pop(), stack.pop()
            stack.append(f(left, right))
        elif op == "UNARY_NEGATIVE" and stack:
            stack[-1] = -stack[-1]
        elif op == "RETURN_VALUE" and len(stack) == 1:
            return stack[0]
        else:
            raise Unsupported("Transform callback")
    raise Unsupported("Transform callback")


def custom_class_reason(o):
    """Identify test-defined behavior which a class name cannot reproduce."""
    cls = o if isinstance(o, type) else type(o)
    for base in getattr(cls, "__mro__", ()):
        if ".tests." in (getattr(base, "__module__", "") or ""):
            return f"Python test class {base.__module__}.{base.__qualname__} requires Python method execution"
    return None


def integer_string(value):
    """Exact decimal digits of reference integers, including large number-theory fixtures."""
    try:
        return str(value)
    except ValueError:
        # Split large reference integers into printable decimal chunks without
        # changing the process-wide integer/string conversion limit.
        n = int(value)
        width = max(1, abs(n).bit_length() * 3 // 20)
        upper, lower = divmod(abs(n), 10**width)
        return ("-" if n < 0 else "") + integer_string(upper) + integer_string(lower).zfill(width)


def large_sparse_array(value):
    return isinstance(value, sympy.tensor.array.SparseNDimArray) and len(value) > MAX_RANGE_ITEMS


def record_rewriting_history():
    """Record the public calls that change a RewritingSystem (add_rule, set_max, make_confluent).

    Each system keeps the calls made on it from outside its own methods, in order, as
    [name, args, kwargs, raised]: the serializer replays them on a fresh system of the same group.
    """
    from sympy.combinatorics.rewritingsystem import RewritingSystem
    if getattr(RewritingSystem, "_symjs_recorded", False):
        return
    RewritingSystem._symjs_recorded = True

    def wrap(name, recorded):
        method = getattr(RewritingSystem, name)

        @functools.wraps(method)
        def wrapper(self, *args, **kwargs):
            depth = self.__dict__.get("_symjs_depth", 0)
            entry = None
            if recorded and depth == 0:
                entry = [name, args, kwargs, None]
                self.__dict__.setdefault("_symjs_history", []).append(entry)
            self.__dict__["_symjs_depth"] = depth + 1
            try:
                return method(self, *args, **kwargs)
            except Exception as error:
                if entry is not None:
                    entry[3] = type(error).__name__
                raise
            finally:
                self.__dict__["_symjs_depth"] = depth
        setattr(RewritingSystem, name, wrapper)

    wrap("__init__", False)
    for name in ("add_rule", "set_max", "make_confluent"):
        wrap(name, True)
    # reductions and the confluence property read the rules, but run the methods that change them
    for name in ("reduce", "reduce_using_automaton", "construct_automaton", "_check_confluence"):
        wrap(name, False)


def rewriting_state(system):
    return (system.rules, system.maxeqns, system._is_confluent, system._max_exceeded)


def rewriting_steps(system):
    """The recorded calls on system as replayable steps, or None when they do not rebuild its state."""
    from sympy.combinatorics.rewritingsystem import RewritingSystem
    history = system.__dict__.get("_symjs_history")
    if not history:
        return None
    rebuilt, steps = RewritingSystem(system.group), []
    for name, args, kwargs, raised in history:
        if raised not in (None, "RuntimeError") or set(kwargs) - {"check"}:
            return None
        try:
            getattr(rebuilt, name)(*args, **kwargs)
        except RuntimeError:
            if raised is None:
                return None
        else:
            if raised is not None:
                return None
        values = [*args, *kwargs.values()]
        steps.append({"method": name, "args": [ser(v) for v in values], "raises": raised is not None})
    return steps if rewriting_state(rebuilt) == rewriting_state(system) else None


# An optional, dynamically scoped encoder for the unit-test fixtures. Recursive
# operands use the same encoder, including classes nested inside sums or tuples.
FIXTURE_ENCODER = ContextVar("fixture_encoder", default=None)


def ser(o):
    """Keep an explicit marker when legacy serialization erases custom behavior."""
    if type(o) is sympy.NumberSymbol:
        raise Unsupported("NumberSymbol (sympy.core.numbers): " + ABSTRACT_DETAIL)
    encoder = FIXTURE_ENCODER.get()
    if encoder is not None and (tree := encoder(o, ser)) is not None:
        return tree
    reason = custom_class_reason(o)
    try:
        tree = _ser(o)
    except Unsupported as error:
        if reason:
            raise Unsupported(reason) from error
        raise
    if reason:
        tree["unsupportedClass"] = reason
    return tree


def tensor_state(values):
    """Snapshot head components, metrics and special metric-head signatures from inputs."""
    from sympy.tensor.tensor import TensorHead, TensorIndexType, TensorIndex, Tensor
    from sympy.tensor.tensor import _tensor_data_substitution_dict as state
    heads, types, seen = set(), set(), set()
    signatures = {}
    def visit(value):
        if id(value) in seen:
            return
        seen.add(id(value))
        if isinstance(value, TensorHead):
            heads.add(value)
            for index_type in value.index_types:
                visit(index_type)
        elif isinstance(value, TensorIndexType):
            types.add(value)
        elif isinstance(value, dict):
            for key, item in value.items():
                visit(key)
                visit(item)
        elif isinstance(value, (tuple, list)):
            for item in value:
                visit(item)
        elif isinstance(value, sympy.Basic):
            if isinstance(value, Tensor):
                signatures.setdefault(value.component, tuple(i.is_up for i in value.get_indices()))
            for item in value.args:
                visit(item)
    visit(values)
    entries = []
    for index_type in sorted(types, key=str):
        metric = state._substitutions_dict.get(index_type)
        if metric is not None:
            # Ordinary heads lower indices with the stored metric. Special metric
            # heads keep their independently stored signature instead.
            entries.append([ser(index_type), ser(metric)])
            heads.add(index_type.metric)
    for head in sorted(heads, key=str):
        signature = signatures.get(head, (True,) * len(head.index_types))
        data = state._substitutions_dict_tensmul.get((head,) + signature)
        if data is None:
            signature = (True,) * len(head.index_types)
            data = state._substitutions_dict.get(head)
        if data is None:
            continue
        indices = [TensorIndex(f"component_{i}", t, signature[i]) for i, t in enumerate(head.index_types)]
        entries.append([ser(Tensor(head, indices)), ser(data)])
    return entries


UNPORTED_MODULES = {
    "sympy.physics.": "physics is outside the base package",
    "sympy.codegen.": "code generation is outside the base package",
    "sympy.logic.algorithms.lra_theory": "its simplex solver state is not ported",
}


UNPORTED_CLASSES = {
    ("sympy.ntheory.factor_", "FactorCache"): "a global cache filled by earlier add or factorint calls",
    ("sympy.core.facts", "FactRules"): "keeps only the tables derived from its rules, so the public constructor cannot rebuild it",
    ("sympy.ntheory.qs", "SievePolynomial"): "internal to the quadratic sieve and not exported by symjs",
    ("sympy.polys.rootisolation", "RealInterval"): "an isolating interval held by the private root cache",
    ("sympy.polys.numberfields.modules", "Module"): ABSTRACT_DETAIL,
    ("sympy.core.basic", "Atom"): ABSTRACT_DETAIL,
    ("sympy.core.expr", "Expr"): ABSTRACT_DETAIL,
    ("sympy.core.expr", "AtomicExpr"): ABSTRACT_DETAIL,
    ("sympy.logic.boolalg", "Boolean"): ABSTRACT_DETAIL,
    ("sympy.sets.sets", "Set"): ABSTRACT_DETAIL,
    ("sympy.tensor.array.expressions.array_expressions", "_EditArrayContraction"): "a private editing helper with no public counterpart",
    ("sympy.tensor.tensor", "_TensorManager"): "the global registry, mutated by earlier set_comm calls",
}


def unported_type(o):
    """The detail of a value whose class has no counterpart the replay could build."""
    cls = o if isinstance(o, type) else type(o)
    module = getattr(cls, "__module__", "") or ""
    if cls is not o and (why := UNPORTED_CLASSES.get((module, cls.__name__))):
        return f"{cls.__name__} ({module}): {why}"
    for prefix, why in UNPORTED_MODULES.items():
        if module.startswith(prefix) and not module.startswith("sympy.codegen.cfunctions"):
            return f"{'class ' if cls is o else ''}{cls.__name__} ({module}): {why}"
    if cls is not o and (module in ("decimal", "fractions", "_frozen_importlib_external") or cls.__name__ == "dict_items"):
        return f"{cls.__name__} ({module}): a Python runtime value with no symjs counterpart"
    return type(o).__name__


def _ser(o):
    """Serialize a SymPy object (or Python value) into a JSON tree."""
    from sympy import Float, Integer, Rational, Symbol, Tuple
    from sympy.core.relational import Relational

    if o is sympy.S:
        return {"t": "SingletonRegistry"}
    if type(o) is complex:
        # These operands undergo SymPy's complex coercion, including its binary64 coefficients.
        return {"t": "NativeComplex", "expr": ser(sympy.sympify(o))}
    if isinstance(o, type):
        from sympy.assumptions.cnf import CNF
        from sympy.polys.matrices.domainscalar import DomainScalar
        if any(o is cls for cls in (CNF, DomainScalar, sympy.MutableSparseMatrix)):
            return {"t": "Type", "name": o.__name__}

    # Charts carry identity and relation data beyond their ordinary Expr args.
    from sympy.diffgeom import diffgeom, rn
    if type(o).__module__ == diffgeom.__name__:
        for name in rn.__all__:
            if o is getattr(rn, name):
                return {"t": "Diffgeom", "ref": name}
        if isinstance(o, diffgeom.CoordinateSymbol):
            args = [o.coord_sys, o.index]
        elif isinstance(o, diffgeom.CoordSystem):
            args = [str(o.name), o.patch, o.args[2], o.relations]
        elif isinstance(o, diffgeom.Manifold):
            args = [str(o.name), int(o.dim)]
        elif isinstance(o, diffgeom.Patch):
            args = [str(o.name), o.manifold]
        else:
            args = o.args
        return {"t": "Diffgeom", "cls": type(o).__name__, "args": [ser(a) for a in args]}
    from sympy.core.symbol import Str
    if isinstance(o, Str):
        return ser(str(o))

    if o is None or isinstance(o, bool):
        return {"t": "Js", "v": o}
    # Constructor data for objects outside the usual Basic expression tree. Keep
    # stateful objects explicit: their args alone do not describe the receiver.
    def public_object(name, *args):
        return {"t": "PublicObject", "cls": name, "args": [ser(a) for a in args]}

    from sympy.plotting.intervalmath import interval
    from sympy.plotting.intervalmath.interval_membership import intervalMembership
    if type(o) is intervalMembership:
        return {"t": "IntervalMembership", "value": o[0], "valid": o[1]}
    if isinstance(o, interval):
        # The interval API uses double endpoints, including unbounded intervals.
        return {"t": "PlotInterval", "start": repr(float(o.start)), "end": repr(float(o.end)),
                "valid": o.is_valid}

    from sympy.plotting.experimental_lambdify import Lambdifier
    if isinstance(o, Lambdifier):
        params = [sympy.Symbol(n) for n in inspect.signature(o.lambda_func).parameters]
        try:
            expr = o(*params)
        except Exception:
            raise Unsupported("non-symbolic plotting callable") from None
        if not isinstance(expr, Basic):
            raise Unsupported("non-symbolic plotting callable")
        return {"t": "PlotLambda", "params": [ser(p) for p in params], "body": ser(expr)}

    from sympy.plotting.series import (LineOver1DRangeSeries, Parametric2DLineSeries, Parametric3DLineSeries,
                                       List2DSeries, SurfaceOver2DRangeSeries, ParametricSurfaceSeries, ContourSeries)
    surfaces = (SurfaceOver2DRangeSeries, ParametricSurfaceSeries, ContourSeries)
    from sympy.plotting.series import ImplicitSeries
    if type(o) is ImplicitSeries:
        # The constructor turns an expression into Eq(expr, 0); an automatic label names the given form.
        relation, expr = o._adaptive_expr, o._non_adaptive_expr
        given = expr if o._label == str(expr) and o._label != str(relation) else relation
        options = {k: ser(getattr(o, k)) for k in ("n", "adaptive", "line_color", "show_in_legend")
                   if getattr(o, k, None) is not None}
        # the constructor adds 4 to the given depth
        options["depth"] = ser(o.depth - 4)
        for key, scale in zip(("xscale", "yscale"), o._scales):
            if scale != "linear":
                options[key] = ser(scale)
        return {"t": "PlotSurfaceSeries", "cls": "ImplicitSeries", "exprs": [ser(given)],
                "ranges": [[ser(v) for v in r] for r in o.ranges],
                "label": None if o._label == str(given) and o._latex_label == sympy.latex(given) else o._label,
                "options": options}
    if type(o) in (LineOver1DRangeSeries, Parametric2DLineSeries, Parametric3DLineSeries, List2DSeries, *surfaces):
        if type(o) in (List2DSeries, *surfaces) and o.modules is not None:
            raise Unsupported("custom plotting evaluation modules")
        keys = ("n", "xscale", "yscale", "zscale", "params", "rendering_kw", "adaptive", "depth",
                "only_integers", "use_cm", "is_polar", "is_point", "is_filled", "show_in_legend",
                "steps", "detect_poles", "eps", "exclude", "unwrap", "line_color", "color_func",
                "tx", "ty", "tz", "tp", "_return", "_force_real_eval")
        options = {k.lstrip("_"): ser(getattr(o, k)) for k in keys if getattr(o, k, None) is not None}
        if type(o) in surfaces:
            exprs = o.expr if type(o) is ParametricSurfaceSeries else (o.expr,)
            if o.surface_color is not None:
                options["surface_color"] = ser(o.surface_color)
            if type(o) is ContourSeries:
                options["clabels"] = ser(o.show_clabels)
            for key, scale in zip(("xscale", "yscale"), o._scales):
                if scale != "linear":
                    options[key] = ser(scale)
            label = o.get_label(False)
            if label == str(o.expr) and o._latex_label == sympy.latex(o.expr):
                label = None
            return {"t": "PlotSurfaceSeries", "cls": type(o).__name__, "exprs": [ser_plot_expression(e) for e in exprs],
                    "ranges": [[ser(v) for v in r] for r in o.ranges], "label": label, "options": options}
        if type(o) is List2DSeries:
            coordinates = [list(a.tolist() if hasattr(a, "tolist") else a) for a in (o.list_x, o.list_y)]
            return {"t": "PlotLineSeries", "cls": "List2DSeries", "exprs": [ser(a) for a in coordinates],
                    "label": o.get_label(False), "options": options, "poles": [float(p) for p in o.poles_locations]}
        exprs = (o.expr,) if isinstance(o, LineOver1DRangeSeries) else o.expr
        return {"t": "PlotLineSeries", "cls": type(o).__name__, "exprs": [ser_plot_expression(e) for e in exprs],
                "range": [ser(v) for v in o.ranges[0]],
                "label": None if o.get_label(False) == str(o.var if len(exprs) > 1 and o.use_cm else o.expr) else o.get_label(False),
                "options": options, "poles": [float(p) for p in o.poles_locations]}

    from sympy.printing.mathml import MathMLContentPrinter, MathMLPresentationPrinter
    if isinstance(o, (MathMLContentPrinter, MathMLPresentationPrinter)):
        options = {k: ser(v) for k, v in o._settings.items() if v != o._default_settings[k]}
        return {"t": "MathMLPrinter", "cls": type(o).__name__, "settings": options}
    if (type(o).__module__, type(o).__qualname__) == (
            "sympy.printing.mathml", "MathMLPrinterBase.__init__.<locals>.RawText"):
        return {"t": "MathMLText", "data": o.data}

    from sympy.polys.polyoptions import Options, OptionType
    if isinstance(o, OptionType) and Options.__options__.get(o.option) is o:
        return {"t": "PolyOption", "name": o.option}
    from sympy.polys.monomials import Monomial
    if isinstance(o, Monomial):
        return {"t": "Monomial", "exponents": list(map(int, o.exponents)), "gens": [ser(g) for g in o.gens or ()]}
    from sympy.polys.polyclasses import DMF
    if isinstance(o, DMF):
        return {"t": "DMF", "num": ser(o.num), "den": ser(o.den), "domain": ser(o.dom), "level": o.lev}

    from sympy.core.logic import And as FactAnd, Or as FactOr, Not as FactNot
    if isinstance(o, (FactAnd, FactOr, FactNot)):
        return {"t": "FactLogic", "op": type(o).__name__, "args": [ser(a) for a in o.args]}

    from sympy.categories.diagram_drawing import _GrowableGrid
    if isinstance(o, _GrowableGrid):
        return {"t": "GrowableGrid", "width": o.width,
                "cells": [[ser(o[i, j]) for j in range(o.width)] for i in range(o.height)]}

    from sympy.integrals.risch import DifferentialExtension
    if isinstance(o, DifferentialExtension):
        # A manual extension may have no integrand. Snapshot its actual tower
        # and cursor, including substitutions accumulated during integration.
        def poly(p):
            return {"gen": ser(p.gen), "coeffs": [ser(c) for c in reversed(p.all_coeffs())]}
        funcs = [f if isinstance(f, sympy.Lambda) else sympy.Lambda(o.x, f(o.x))
                 for f in o.Tfuncs or ()]
        state = {"t": "DifferentialExtension", "x": ser(o.x), "T": [ser(x) for x in o.T],
                 "D": [poly(p) for p in o.D], "level": o.level, "dummy": bool(o.dummy),
                 "exts": [k or "none" for k in o.exts or ()],
                 "extargs": [ser(x if x is not None else sympy.S.Zero) for x in o.extargs or ()],
                 "Tfuncs": [ser(f) for f in funcs],
                 "backsubs": [[ser(a), ser(b)] for a, b in o.backsubs or ()]}
        for key in ("f", "newf", "fa", "fd"):
            value = getattr(o, key)
            if value is not None:
                state[key] = poly(value) if key in ("fa", "fd") else ser(value)
        return state

    from sympy.tensor.toperators import PartialDerivative
    from sympy.polys.polymatrix import MutablePolyDenseMatrix
    from sympy.polys.multivariate_resultants import DixonResultant, MacaulayResultant
    from sympy.sets.setexpr import SetExpr as ArithmeticSetExpr
    from sympy.combinatorics.galois import (S1TransitiveSubgroups, S2TransitiveSubgroups,
        S3TransitiveSubgroups, S4TransitiveSubgroups, S5TransitiveSubgroups, S6TransitiveSubgroups)
    if isinstance(o, PartialDerivative):
        return public_object("PartialDerivative", *o.args)
    from sympy.combinatorics.permutations import AppliedPermutation as _AppliedPermutation
    from sympy.solvers.diophantine.diophantine import DiophantineEquationType as _DiophantineType
    from sympy.polys.numberfields.utilities import AlgIntPowers as _AlgIntPowers
    if type(o) is _AlgIntPowers:
        # the table of powers grows on demand from T and the modulus
        return public_object("AlgIntPowers", o.T, *([] if o.modulus is None else [o.modulus]))
    if type(o) is _AppliedPermutation:
        return public_object("AppliedPermutation", *o.args)
    if isinstance(o, _DiophantineType) and type(o).__module__ == _DiophantineType.__module__:
        # the equation class built from the expanded equation and its ordered unknowns
        return public_object(type(o).__name__, o.equation, list(o.free_symbols))
    from sympy.tensor.functions import TensorProduct as _TensorProduct
    if type(o) is _TensorProduct:
        # an unevaluated product keeps its factors as given
        return {"t": "TensorProduct", "args": [ser(a) for a in o.args], "evaluate": _TensorProduct(*o.args) == o}
    if isinstance(o, MutablePolyDenseMatrix):
        return {"t": "PolyMatrix", "rows": o.rows, "cols": o.cols, "entries": ser(o.to_Matrix().tolist()), "ring": ser(o.ring)}
    if isinstance(o, (DixonResultant, MacaulayResultant)):
        return public_object(type(o).__name__, o.polynomials, o.variables)
    if isinstance(o, ArithmeticSetExpr):
        return public_object("SetExpression", o.set)
    if isinstance(o, (S1TransitiveSubgroups, S2TransitiveSubgroups, S3TransitiveSubgroups,
                      S4TransitiveSubgroups, S5TransitiveSubgroups, S6TransitiveSubgroups)):
        return {"t": "TransitiveSubgroup", "degree": int(type(o).__name__[1]), "name": o.name}

    from sympy.combinatorics.subsets import Subset
    from sympy.combinatorics.graycode import GrayCode
    from sympy.combinatorics.prufer import Prufer
    from sympy.combinatorics.perm_groups import Coset
    from sympy.core.exprtools import Factors, Term
    from sympy.core.rules import Transform
    from sympy.core.parameters import _global_parameters
    from sympy.core.containers import TupleKind
    from sympy.core.kind import Kind
    from sympy.assumptions.assume import Predicate
    from sympy.assumptions.wrapper import AssumptionsWrapper
    from sympy.utilities.enumerative import PartComponent
    if isinstance(o, Subset):
        return public_object("Subset", o.subset, o.superset)
    if isinstance(o, GrayCode):
        return {"t": "GrayCode", "n": int(o.n), "current": o.current}
    if isinstance(o, Prufer):
        # Preserve the original edge order, as well as sequence-based inputs.
        return public_object("Prufer", o.args[0].tolist() if hasattr(o.args[0], "tolist") else list(o.args[0]))
    if isinstance(o, (Coset, sympy.UnevaluatedExpr, AssumptionsWrapper)):
        return public_object(type(o).__name__, *o.args)
    if type(o) is Term:
        return public_object("Term", o.coeff, o.numer, o.denom)
    if type(o) is sympy.DeferredVector:
        return public_object("DeferredVector", o.name)
    if type(o) is sympy.SymmetricDifference:
        return {"t": "SymmetricDifference", "args": [ser(arg) for arg in o.args]}
    if isinstance(o, Factors):
        return public_object("Factors", o.factors)
    if isinstance(o, (sympy.ProductSet, sympy.DisjointUnion)):
        return public_object(type(o).__name__, *o.args)
    if isinstance(o, sympy.ComplexRegion) and o is not sympy.S.Complexes:
        return public_object(type(o).__name__, o.sets)
    if isinstance(o, Predicate):
        return {"t": "Predicate", "name": str(o.name)}
    if isinstance(o, TupleKind):
        return public_object("TupleKind", *o.element_kind)
    if isinstance(o, Kind):
        return {"t": "Kind", "name": str(o)}
    if isinstance(o, _global_parameters):
        return {"t": "GlobalParameters", "evaluate": o.evaluate, "distribute": o.distribute, "expIsPow": o.exp_is_pow}
    if isinstance(o, slice):
        return {"t": "Slice", "start": ser(o.start), "stop": ser(o.stop), "step": ser(o.step)}
    if isinstance(o, Transform):
        # Python == tests structural equality on a dummy. Interpret only a
        # straight-line arithmetic callback so x % 2 == 1 stays a predicate.
        x = sympy.Dummy("transform_arg")
        return {"t": "Transform", "var": ser(x), "body": ser(callback_expr(o._transform, x)),
                "condition": ser(callback_expr(o._filter, x))}
    if isinstance(o, PartComponent):
        return {"t": "PartComponent", "c": int(o.c), "u": int(o.u), "v": int(o.v)}
    from sympy.logic.algorithms.dpll2 import SATSolver, Level
    if isinstance(o, Level):
        return {"t": "SATLevel", "decision": int(o.decision), "flipped": bool(o.flipped), "settings": sorted(o.var_settings)}
    if isinstance(o, SATSolver):
        return {"t": "SATSolver", "clauses": [list(c) for c in o.clauses], "variables": len(o.variable_set) - 1,
                "settings": sorted(o.var_settings), "variableSet": list(o.variable_set),
                "sentinels": [[int(k), sorted(v)] for k, v in sorted(o.sentinels.items())],
                "scores": [[int(k), v] for k, v in sorted(o.lit_scores.items())], "heap": [list(pair) for pair in o.lit_heap],
                "learned": o.num_learned_clauses, "levels": [ser(l) for l in o.levels],
                "queue": list(o._unit_prop_queue), "unsatisfied": bool(o.is_unsatisfied)}
    from sympy.ntheory.ecm import Point as ECMPoint
    if isinstance(o, ECMPoint):
        return {"t": "ECMPoint", "coords": [str(v) for v in (o.x_cord, o.z_cord, o.a_24, o.mod)]}
    from sympy.simplify.hyperexpand import Hyper_Function, G_Function, Formula, Operator
    from sympy.functions.special.hyper import HyperRep
    if isinstance(o, Hyper_Function):
        return {"t": "PublicObject", "cls": "Hyper_Function", "args": [ser(o.ap), ser(o.bq)]}
    if isinstance(o, G_Function):
        return {"t": "PublicObject", "cls": "G_Function", "args": [ser(v) for v in (o.an, o.ap, o.bm, o.bq)]}
    if isinstance(o, Formula):
        return {"t": "PublicObject", "cls": "Formula", "args": [ser(v) for v in (o.func, o.z, list(o.B), list(o.C), o.M.tolist())]}
    if isinstance(o, Operator):
        return {"t": "PublicObject", "cls": "Operator", "args": [ser(o._poly.as_expr()), ser(o._poly.gen)]}
    if isinstance(o, HyperRep):
        return {"t": "PublicObject", "cls": "HyperRep", "args": [ser(type(o).__name__.removeprefix("HyperRep_")), ser(o.args)]}
    from sympy.polys.agca.extensions import ExtensionElement
    from sympy.polys.polyclasses import DMP
    if isinstance(o, ExtensionElement):
        return {"t": "ExtensionElement", "modulus": ser(o.ext.modulus), "expr": ser(o.as_expr())}
    if isinstance(o, DMP):
        return {"t": "DMP", "coeffs": ser(o.to_list()), "level": o.lev, "domain": ser(o.dom)}
    from sympy.polys.agca.modules import FreeModule, SubModule, QuotientModule, FreeModuleElement, QuotientModuleElement
    from sympy.polys.agca.ideals import ModuleImplementedIdeal
    from sympy.polys.agca.homomorphisms import ModuleHomomorphism
    from sympy.polys.domains.quotientring import QuotientRing, QuotientRingElement
    from sympy.polys.domains.old_polynomialring import PolynomialRingBase
    from sympy.holonomic.holonomic import HolonomicFunction as _HF, DifferentialOperator as _DO, DifferentialOperatorAlgebra as _DOA
    from sympy.holonomic.recurrence import HolonomicSequence as _HS, RecurrenceOperator as _RO, RecurrenceOperatorAlgebra as _ROA
    if isinstance(o, (_DOA, _ROA)):
        return {"t": "DifferentialOperatorAlgebra" if isinstance(o, _DOA) else "RecurrenceOperatorAlgebra",
                "base": ser(o.base.dom), "x": ser(o.base.gens[0]), "gen": str(o.gen_symbol)}
    if isinstance(o, (_DO, _RO)):
        return {"t": "DifferentialOperator" if isinstance(o, _DO) else "RecurrenceOperator", "parent": ser(o.parent),
                "coeffs": [ser(o.parent.base.to_sympy(p)) for p in o.listofpoly]}
    if isinstance(o, _HF):
        return {"t": "HolonomicFunction", "op": ser(o.annihilator), "x": ser(o.x), "x0": ser(o.x0), "y0": ser(o.y0)}
    if isinstance(o, _HS):
        return {"t": "HolonomicSequence", "op": ser(o.recurrence), "u0": ser(o.u0)}
    if isinstance(o, PolynomialRingBase):
        return {"t": "Domain", "name": str(o), "base": ser(o.dom), "symbols": [ser(s) for s in o.gens], "order": str(o.order), "oldPolyRing": True}
    if isinstance(o, QuotientRingElement):
        return {"t": "QuotientRingElement", "ring": ser(o.ring), "value": ser(o.ring.ring.to_sympy(o.data))}
    if isinstance(o, QuotientRing):
        return {"t": "AGCAQuotientRing", "ring": ser(o.ring), "ideal": ser(o.base_ideal)}
    if isinstance(o, ModuleImplementedIdeal):
        return {"t": "AGCAIdeal", "ring": ser(o.ring), "gens": [ser(o.ring.to_sympy(g)) for g in o.gens]}
    if isinstance(o, ModuleHomomorphism):
        return {"t": "AGCAHomomorphism", "domain": ser(o.domain), "codomain": ser(o.codomain), "matrix": [ser(g) for g in o.matrix]}
    if isinstance(o, (FreeModuleElement, QuotientModuleElement)):
        data = o.data.data if isinstance(o, QuotientModuleElement) else o.data
        return {"t": "AGCAElement", "module": ser(o.module), "data": [ser(o.module.ring.to_sympy(g)) for g in data]}
    if isinstance(o, FreeModule):
        return {"t": "AGCAFreeModule", "ring": ser(o.ring), "rank": o.rank}
    if isinstance(o, QuotientModule):
        return {"t": "AGCAQuotientModule", "base": ser(o.base), "killed": ser(o.killed_module)}
    if isinstance(o, SubModule):
        # Store generator coordinates, not elements carrying the same module.
        return {"t": "AGCASubModule", "container": ser(o.container), "gens": [ser(g) for g in o.gens]}
    from sympy.polys.matrices.ddm import DDM as _DDM0
    from sympy.polys.matrices.sdm import SDM as _SDM0
    if isinstance(o, (_DDM0, _SDM0)):
        # DDM is a list and SDM a dict: serialized as matrices before the containers
        K = o.domain
        return {"t": "DomainMatrix", "cls": type(o).__name__, "domain": ser(K), "shape": list(o.shape),
                "rows": [[ser(K.to_sympy(e)) for e in r] for r in o.to_list()],
                "fmt": "dense" if isinstance(o, _DDM0) else "sparse"}
    from sympy.assumptions.assume import AssumptionsContext as _AC
    from sympy.assumptions.ask import AssumptionKeys as _AK
    if isinstance(o, _AC):
        return {"t": "AssumptionsContext", "items": [ser(a) for a in o]}
    if isinstance(o, _AK):
        return {"t": "QKeys"}
    from sympy.polys.rootisolation import ComplexInterval as _ComplexInterval
    if isinstance(o, _ComplexInterval):
        # the rectangle of the root above the real axis and the polynomial f(x) = Re f(x + I*y) at y = 0
        from sympy.polys.densetools import dmp_eval_in
        from sympy.polys.densebasic import dup_strip
        f = dup_strip(dmp_eval_in(o.f1, o.dom.zero, 1, 1, o.dom))
        return {"t": "ComplexInterval", "coeffs": [ser(o.dom.to_sympy(c)) for c in f],
                "a": [ser(o.dom.to_sympy(c)) for c in o.a], "b": [ser(o.dom.to_sympy(c)) for c in o.b], "conj": bool(o.conj)}
    from sympy.ntheory.generate import Sieve as _Sieve
    if isinstance(o, _Sieve):
        return {"t": "Sieve"}
    from sympy.solvers.ode.single import SingleODEProblem as _SODEP, SingleODESolver as _SODES
    if isinstance(o, _SODEP):
        return {"t": "SingleODEProblem", "eq": ser(o.eq), "func": ser(o.func), "sym": ser(o.sym)}
    if isinstance(o, _SODES):
        return {"t": "SingleODESolver", "cls": type(o).__name__, "problem": ser(o.ode_problem)}
    from sympy.combinatorics.partitions import IntegerPartition as _IntegerPartition, Partition as _Partition
    from sympy.printing.str import StrPrinter as _StrPrinter
    if isinstance(o, _IntegerPartition):
        return {"t": "IntegerPartition", "parts": list(o.partition)}
    if isinstance(o, _Partition):
        return {"t": "Partition", "blocks": [[ser(e) for e in block] for block in o.args]}
    if isinstance(o, _StrPrinter):
        return {"t": "StrPrinter", "settings": ser(o._settings)}
    from sympy.printing.tableform import TableForm as _TableForm
    if type(o) is _TableForm:
        # rebuilt by the constructor from its padded entries, numbered headings and per-column alignments
        def column_format(f):
            if f is None:
                return None
            if isinstance(f, str) and f.count("%") == 1 and "%s" in f:
                return ser(f)
            raise Unsupported("TableForm column format callback")
        alignments = ([o._head_align] if o._headings[0] else []) + list(o._alignments)
        return {"t": "TableForm", "rows": [[ser(x) for x in line] for line in o._lines],
                "headings": [None if not h else [str(v) for v in h] for h in o._headings],
                "alignments": "".join(alignments), "formats": [column_format(f) for f in o._column_formats],
                "wipeZeros": bool(o._wipe_zeros)}
    from sympy.combinatorics import Permutation as _Perm
    from sympy.combinatorics.perm_groups import PermutationGroup as _PermGroup
    from sympy.combinatorics.permutations import Cycle as _Cycle
    from sympy.categories import Object as _CatObject, Category as _Category, Diagram as _Diagram, Morphism as _Morphism
    from sympy.categories.baseclasses import Class as _Class
    from sympy.categories.diagram_drawing import DiagramGrid as _DiagramGrid, XypicDiagramDrawer as _XypicDrawer
    if isinstance(o, _DiagramGrid):
        return {"t": "DiagramGrid", "morphisms": ser(o.morphisms), "cells": [[ser(o[i, j]) for j in range(o.width)] for i in range(o.height)]}
    if isinstance(o, _XypicDrawer):
        def formatter_state(f):
            if f is None:
                return None
            from sympy.categories.diagram_drawing import ArrowStringDescription
            a = ArrowStringDescription("@unit@", "@curving@", 0, "@looping_start@", "@looping_end@", "@horizontal_direction@", "@vertical_direction@", "@label_position@", "@label@")
            a.label_displacement = "@label_displacement@"
            a.arrow_style = "@arrow_style@"
            before = vars(a).copy()
            f(a)
            return {k: v for k, v in vars(a).items() if v != before[k]}
        return {"t": "XypicDiagramDrawer", "unit": o.unit, "amount": o.default_curving_amount,
                "step": o.default_curving_step, "defaultFormatter": formatter_state(o.default_arrow_formatter),
                "formatters": {k: formatter_state(f) for k, f in o.arrow_formatters.items()}}
    if isinstance(o, _CatObject):
        return {"t": "CategoryObject", "name": o.name}
    if isinstance(o, _Class):
        return {"t": "CategoryClass", **({"objects": ser(o.args[0])} if o.args else {})}
    if isinstance(o, _Category):
        return {"t": "Category", "name": o.name, "objects": ser(o.objects.args[0]), "diagrams": [ser(d) for d in o.commutative_diagrams]}
    if isinstance(o, _Diagram):
        return {"t": "Diagram", "premises": ser(dict(o.premises)), "conclusions": ser(dict(o.conclusions))}
    if isinstance(o, _Morphism):
        from sympy.core.symbol import Str
        return {"t": "Morphism", "cls": type(o).__name__, "args": [ser(a.name if isinstance(a, Str) else a) for a in o.args]}
    if isinstance(o, _Perm):
        return {"t": "Permutation", "array": [int(i) for i in o.array_form]}
    from sympy.combinatorics.free_groups import FreeGroup as _FreeGroup, FreeGroupElement as _FGE
    from sympy.combinatorics.fp_groups import FpGroup as _FpGroup, FpSubgroup as _FpSubgroup
    from sympy.combinatorics.coset_table import CosetTable as _CosetTable
    from sympy.combinatorics.pc_groups import Collector as _Collector, PolycyclicGroup as _PcGroup
    from sympy.combinatorics.homomorphisms import GroupHomomorphism as _GroupHom
    if isinstance(o, _FreeGroup):
        return {"t": "FreeGroup", "symbols": [ser(sym) for sym in o.symbols]}
    if isinstance(o, _FGE):
        return {"t": "FreeGroupElement", "group": ser(o.group), "array": [[ser(sym), int(e)] for sym, e in o.array_form]}
    if isinstance(o, _FpGroup):
        return {"t": "FpGroup", "free": ser(o.free_group), "relators": [ser(r) for r in o.relators]}
    from sympy.combinatorics.rewritingsystem import RewritingSystem as _RewritingSystem
    if type(o) is _RewritingSystem:
        # the system of the group's relators, completed by make_confluent when its rules are the completed ones
        rebuilt, completed = _RewritingSystem(o.group), False
        if rebuilt.rules != o.rules:
            rebuilt.make_confluent()
            completed = True
        if rebuilt.rules != o.rules:
            steps = rewriting_steps(o)
            if steps is None:
                raise Unsupported("RewritingSystem with rules added by add_rule")
            # the calls on the group's fresh system, in order, rebuild the same rules
            return {"t": "RewritingSystem", "group": ser(o.group), "steps": steps}
        return {"t": "RewritingSystem", "group": ser(o.group), "completed": completed, "max": int(o.maxeqns)}
    if isinstance(o, _FpSubgroup):
        return {"t": "FpSubgroup", "parent": ser(o.parent), "generators": [ser(g) for g in o.generators], "normal": bool(o.normal)}
    if isinstance(o, _CosetTable):
        # the state of a coset table: the table, the coset classes p and the deduction stack
        return {"t": "CosetTable", "group": ser(o.fp_group), "subgroup": [ser(h) for h in o.subgroup],
                "maxCosets": int(o.coset_table_limit), "table": [[None if v is None else int(v) for v in row] for row in o.table],
                "p": [int(v) for v in o.p], "deductions": [[int(a), ser(x)] for a, x in o.deduction_stack],
                # the Reidemeister-Schreier state left by define_schreier_generators and reidemeister_relators
                **({"schreier": {"free": ser(o._schreier_free_group), "generators": [ser(g) for g in o._schreier_generators],
                                 "relators": [ser(r) for r in getattr(o, "_reidemeister_relators", [])],
                                 "hasRelators": hasattr(o, "_reidemeister_relators"),
                                 "P": [[None if v is None else ser(v) for v in row] for row in o.P]}}
                   if hasattr(o, "_schreier_free_group") else
                   # the modified coset table (modified_define, modified_scan, ...): words in the subgroup generators
                   {"modified": {"P": [[None if v is None else ser(v) for v in row] for row in o.P],
                                 "pP": [[int(k), ser(v)] for k, v in sorted(o.p_p.items())]}}
                   if any(v is not None for row in o.P for v in row) or o.p_p else {})}
    if isinstance(o, _Collector):
        return {"t": "Collector", "pcgs": [ser(g) for g in o.pcgs], "series": [ser(g) for g in o.pc_series],
                "relativeOrder": [int(r) for r in o.relative_order]}
    if isinstance(o, _PcGroup):
        return {"t": "PolycyclicGroup", "pcgs": [ser(g) for g in o.pcgs], "series": [ser(g) for g in o.pc_series],
                "relativeOrder": [int(r) for r in o.relative_order]}
    from sympy.polys.numberfields.modules import PowerBasis as _PB, Submodule as _Sub, ModuleElement as _ME
    from sympy.polys.numberfields.primes import PrimeIdeal as _PI
    if isinstance(o, _PB):
        # the power basis of a polynomial, or of the primitive element of a number field
        return {"t": "PowerBasis", "T": ser(o.T), "field": None if o.K is None else ser(o.K)}
    if isinstance(o, _Sub):
        return {"t": "Submodule", "parent": ser(o.parent), "matrix": ser(o.matrix), "denom": str(o.denom)}
    if isinstance(o, _ME):
        # integers as strings (they may exceed the double range)
        return {"t": "ModuleElement", "module": ser(o.module), "col": [str(c) for c in o.coeffs], "denom": str(o.denom)}
    from sympy.polys.numberfields.modules import InnerEndomorphism as _IE, EndomorphismRing as _ER
    if type(o) is _IE:
        # multiplication by an element on a module (EndomorphismRing.inner_endomorphism)
        return {"t": "InnerEndomorphism", "domain": ser(o.domain), "multiplier": ser(o.multiplier)}
    if type(o) is _ER:
        return {"t": "EndomorphismRing", "domain": ser(o.domain)}
    if isinstance(o, _PI):
        return {"t": "PrimeIdeal", "ZK": ser(o.ZK), "p": str(o.p), "alpha": ser(o.alpha), "f": int(o.f), "e": int(o.e)}
    if isinstance(o, _GroupHom):
        return {"t": "GroupHomomorphism", "domain": ser(o.domain), "codomain": ser(o.codomain),
                "images": [[ser(k), ser(v)] for k, v in o.images.items()]}
    if isinstance(o, _PermGroup):
        return {"t": "PermutationGroup", "generators": [ser(g) for g in o.generators]}
    if isinstance(o, _Cycle):
        return {"t": "Cycle", "cycles": [[int(i) for i in c] for c in (_Perm(o).cyclic_form if o else [])], "size": int(o.size)}
    from sympy.tensor.array import NDimArray as _NDA
    from sympy.tensor.array.expressions import array_expressions as _AE
    if type(o) is _AE.ArrayElementwiseApplyFunc:
        return {"t": "ArrayElementwiseApplyFunc", "function": ser(o.function), "expr": ser(o.expr)}
    if isinstance(o, _AE.ArraySymbol):
        return {"t": "ArraySymbol", "name": str(o.name), "shape": [ser(d) for d in o.shape]}
    if isinstance(o, _AE.ArrayElement):
        return {"t": "ArrayElement", "parent": ser(o.name), "indices": [ser(i) for i in o.indices]}
    if isinstance(o, (_AE.ArrayTensorProduct, _AE.ArrayAdd, _AE.ZeroArray, _AE.OneArray)):
        return {"t": "ArrayExpression", "cls": type(o).__name__, "args": [ser(a) for a in o.args]}
    if isinstance(o, (_AE.ArrayContraction, _AE.ArrayDiagonal)):
        return {"t": "ArrayAxes", "cls": type(o).__name__, "expr": ser(o.expr), "axes": [list(map(int, g)) for g in o.args[1:]]}
    if isinstance(o, _AE.PermuteDims):
        return {"t": "PermuteDims", "expr": ser(o.expr), "permutation": list(o.permutation.array_form)}
    if isinstance(o, _AE.Reshape):
        return {"t": "Reshape", "expr": ser(o.expr), "shape": [ser(d) for d in o.shape]}
    from sympy.tensor.tensor import TensorIndexType as _TIT, TensorIndex as _TI, TensorHead as _TH, TensorSymmetry as _TS, Tensor as _Tensor, TensMul as _TensMul
    from sympy.tensor.tensor import TensAdd as _TensAdd, TensorElement as _TE, WildTensorHead as _WTH, WildTensor as _WT, WildTensorIndex as _WTI
    from sympy.combinatorics.polyhedron import Polyhedron as _Polyhedron
    from sympy.combinatorics.perm_groups import SymmetricPermutationGroup as _SymPermGroup
    if isinstance(o, _SymPermGroup):
        return {"t": "SymmetricPermutationGroup", "deg": int(o.degree)}
    if isinstance(o, _Polyhedron):
        # rebuilt by the constructor from its corners, faces and the permutations of its group
        return {"t": "Polyhedron", "corners": [ser(c) for c in o.args[0]],
                "faces": [[int(i) if isinstance(i, sympy.Integer) else ser(i) for i in f] for f in o.args[1]],
                "pgroup": [ser(g) for g in o.args[2]], "rotation": list(o.array_form)}
    if isinstance(o, _WTI):
        return {"t": "WildTensorIndex", "name": o.name, "type": ser(o.tensor_index_type), "up": bool(o.is_up), "ignoreUpdown": bool(o.ignore_updown)}
    if isinstance(o, _WTH):
        if o.comm != 0 or o.symmetry != _TS.no_symmetry(len(o.index_types)):
            raise Unsupported('WildTensorHead with a symmetry or commutation group')
        return {"t": "WildTensorHead", "name": o.name, "types": [ser(t) for t in o.index_types], "unordered": bool(o.unordered_indices)}
    if isinstance(o, _WT):
        return {"t": "WildTensor", "head": ser(o.component), "indices": [ser(i) for i in o.get_indices()]}
    if isinstance(o, _TensAdd):
        return {"t": "TensAdd", "args": [ser(a) for a in o.args]}
    if isinstance(o, _TE):
        return {"t": "TensorElement", "expr": ser(o.expr), "indexMap": ser(dict(o.index_map))}
    if isinstance(o, _TIT):
        tree = {"t": "TensorIndexType", "name": o.name, "dim": ser(o.dim), "dummyName": o.dummy_name}
        if o.args[3] != o.dim:
            tree["epsDim"] = ser(o.args[3])
        if o.args[4] != 1:
            tree["metricSymmetry"] = None if o.args[4] is None else int(o.args[4])
        if str(o.args[5]) != "metric":
            tree["metricName"] = str(o.args[5])
        return tree
    if isinstance(o, _TI):
        return {"t": "TensorIndex", "name": o.name, "type": ser(o.tensor_index_type), "up": bool(o.is_up)}
    if isinstance(o, _TS):
        for sign, candidate in [(0, _TS.no_symmetry(o.rank)), (1, _TS.fully_symmetric(o.rank)), (-1, _TS.fully_symmetric(-o.rank))]:
            if o == candidate:
                return {"t": "TensorSymmetry", "rank": o.rank, "sign": sign}
        # a general slot symmetry by its base and strong generating set
        return {"t": "TensorSymmetry", "base": [int(b) for b in o.base], "generators": [ser(g) for g in o.generators]}
    if isinstance(o, _TH):
        head = {"t": "TensorHead", "name": o.name, "types": [ser(t) for t in o.index_types], "symmetry": ser(o.symmetry)}
        if o.comm != 0:
            from sympy.tensor.tensor import TensorManager
            head["comm"] = ser(o.args[3])
            if o.comm > 2:
                head["rules"] = [[ser(symbol), TensorManager.get_comm(o.comm, group)]
                                 for symbol, group in TensorManager._comm_symbols2i.items()]
        return head
    if isinstance(o, _Tensor):
        return {"t": "Tensor", "head": ser(o.component), "indices": [ser(i) for i in o.get_indices()]}
    if isinstance(o, _TensMul):
        return {"t": "TensMul", "args": [ser(a) for a in o.args]}
    from sympy.tensor.array.array_comprehension import ArrayComprehension as _ACo, ArrayComprehensionMap as _ACM
    if isinstance(o, _ACM):
        # the lambda of the map (with no or one argument) applied to a dummy
        f = o._lambda
        ds = [sympy.Dummy("x") for _ in range(f.__code__.co_argcount)]
        return {"t": "ArrayComprehensionMap", "function": {"t": "JsLambda", "params": [ser(d) for d in ds], "body": ser(sympy.sympify(f(*ds)))},
                "limits": [ser(tuple(l)) for l in o.limits]}
    if isinstance(o, _ACo):
        return {"t": "ArrayComprehension", "function": ser(o.function), "limits": [ser(tuple(l)) for l in o.limits]}
    if large_sparse_array(o):
        return {"t": "NDimArray", "cls": type(o).__name__, "shape": list(map(int, o.shape)),
                "entries": [[int(index), ser(value)] for index, value in sorted(o._sparse_array.items())]}
    if isinstance(o, _NDA):
        return {"t": "NDimArray", "cls": type(o).__name__, "shape": [int(k) for k in o.shape], "flat": [ser(i) for i in o._array] if hasattr(o, "_array") else [ser(o[i]) for i in __import__("itertools").product(*[range(k) for k in o.shape])]}
    if isinstance(o, sympy.Idx):
        return {"t": "Idx", "label": ser(o.label), "lower": ser(o.lower) if o.lower is not None else None, "upper": ser(o.upper) if o.upper is not None else None}
    from sympy.logic.inference import PropKB as _PropKB
    if isinstance(o, _PropKB):
        return {"t": "PropKB", "clauses": [ser(c) for c in sorted(o.clauses, key=sympy.default_sort_key)]}
    if isinstance(o, (sympy.Not, sympy.Xor, sympy.Implies, sympy.Equivalent, sympy.Nand, sympy.Nor, sympy.logic.boolalg.Xnor, sympy.ITE)):
        return {"t": "Logic", "op": type(o).__name__, "args": [ser(i) for i in o.args]}
    from sympy.liealgebras.cartan_type import Standard_Cartan as _SC
    from sympy.liealgebras.root_system import RootSystem as _RS
    from sympy.liealgebras.weyl_group import WeylGroup as _WG
    if isinstance(o, _SC):
        return {"t": "CartanType", "series": o.series, "n": int(o.n)}
    if isinstance(o, (_RS, _WG)):
        return {"t": type(o).__name__, "cartanType": ser(o.cartan_type)}
    from sympy.polys.domains.modularinteger import ModularInteger as _ModInt
    if isinstance(o, _ModInt):
        # an element of GF(p) (the LFSR sequences of sympy.crypto, galoistools): its value and the modulus
        return {"t": "FFElement", "v": int(o.val) % int(o.mod), "mod": int(o.mod), "symmetric": bool(o.sym)}
    from sympy.core.sympify import CantSympify as _CantSympify
    if (isinstance(o, _CantSympify) and isinstance(o, (int, float, complex, str))
            and (".tests." in (type(o).__module__ or "") or not (type(o).__module__ or "").startswith("sympy."))):
        # a test's own subclass of a Python number or string that sympify must reject
        raise Unsupported(f"CantSympify value of type {type(o).__name__}")
    if isinstance(o, int):
        return {"t": "Rational", "p": integer_string(o), "q": "1", "py": True}
    if isinstance(o, float):
        return {"t": "Float", "v": o, "py": True}
    if isinstance(o, str):
        return {"t": "Str", "v": o}
    import types as _types
    if isinstance(o, type) and o in (str, int, float, bool, list, tuple, dict, _types.GeneratorType):
        return {"t": "Type", "name": o.__name__}
    if isinstance(o, (_types.GeneratorType, zip, map, filter)) or type(o).__name__.endswith("iterator"):
        # Snapshot the values while preserving that this is an iterator, not a sequence.
        return {"t": "Iterator", "items": [ser(i) for i in list(o)]}
    if isinstance(o, (_types.FunctionType, _types.BuiltinFunctionType)):
        # a library function passed as an argument (equal_valued, factor, math.isclose, ...)
        mod = getattr(o, "__module__", "") or ""
        if mod == "sympy.vector.vector" and o.__qualname__ == "Vector.dot.<locals>.directional_derivative":
            return {"t": "DirectionalDerivative", "vector": ser(inspect.getclosurevars(o).nonlocals["self"])}
        from sympy.parsing.sympy_parser import split_symbols
        if o is split_symbols:
            return {"t": "JsFunc", "name": "split_symbols"}
        if o in (abs, pow, min, max):
            return {"t": "JsFunc", "name": "builtins." + o.__name__}
        if o.__name__ == "<lambda>":
            return ser_lambda(o)
        # A closure is not a module-level function bearing its local name.
        if "<locals>" in getattr(o, "__qualname__", ""):
            return forwarded_callback(o)
        if mod.startswith("sympy") or mod == "math":
            return {"t": "JsFunc", "name": ("math." if mod == "math" else "") + o.__name__}
        if (mod, o.__name__) in (("builtins", "len"), ("_operator", "ge"), ("_operator", "lt")):
            return {"t": "JsFunc", "name": mod + "." + o.__name__}
        raise Unsupported("function")
    from sympy.calculus.accumulationbounds import AccumulationBounds as _AB
    if isinstance(o, _AB):
        return {"t": "AccumBounds", "min": ser(o.min), "max": ser(o.max)}
    if (type(o).__module__ or "").startswith("sympy.vector."):
        return ser_vector(o)
    if (type(o).__module__ or "").startswith("sympy.stats.") and isinstance(o, Basic):
        # rebuilt by the class constructor from its arguments
        # (a sympy Dict argument, the density of a finite distribution, as a dict)
        return {"t": "Stats", "cls": type(o).__name__, "args": [ser(dict(a) if isinstance(a, sympy.Dict) else a) for a in o.args]}
    from sympy.geometry.entity import GeometryEntity as _GE
    if isinstance(o, _GE):
        # rebuilt by the class constructor from its arguments
        return {"t": "Geom", "cls": type(o).__name__, "args": [ser(a) for a in o.args]}
    if isinstance(o, sympy.Indexed):
        return {"t": "Indexed", "base": ser(o.base), "indices": [ser(i) for i in o.indices]}
    if isinstance(o, sympy.IndexedBase):
        extra = {k: v for k, v in o._assumptions.generator.items() if o.label.assumptions0.get(k) != v}
        return {"t": "IndexedBase", "label": ser(o.label),
                **({"indexedAssumptions": extra} if extra else {}),
                **({"shape": [ser(d) for d in o.shape]} if o.shape is not None else {})}
    from sympy.polys.rootoftools import _pure_key_dict
    if isinstance(o, _pure_key_dict):
        return {"t": "PureKeyDict", "items": [[ser(k), ser(v)] for k, v in o._dict.items()]}
    if isinstance(o, sympy.CRootOf):
        return {"t": "CRootOf", "poly": ser(o.expr), "index": int(o.index)}
    if isinstance(o, sympy.RootSum):
        return {"t": "RootSum", "poly": ser(o.expr), "fun": ser(o.fun), "var": ser(o.poly.gen)}
    if isinstance(o, sympy.MatrixSymbol):
        return {"t": "MatrixSymbol", "name": o.name, "rows": ser(o.shape[0]), "cols": ser(o.shape[1])}
    if (isinstance(o, sympy.MatrixExpr) or (type(o).__module__ or "").startswith("sympy.matrices.expressions")) and not isinstance(o, MatrixBase):
        name = type(o).__name__
        if name == "MatrixSlice":
            sl = lambda t: [ser(t[0]), ser(t[1]), ser(t[2])]
            return {"t": "MatExpr", "cls": name, "args": [ser(o.args[0])], "slices": [sl(o.args[1]), sl(o.args[2])]}
        return {"t": "MatExpr", "cls": name, "args": [ser(a) for a in o.args]}
    # polynomial-ring elements are dicts: serialized with their ring before the dict branch
    from sympy.polys.rings import PolyElement as _PolyEl0
    from sympy.polys.fields import FracElement as _FracEl0
    from sympy.polys.puiseux import PuiseuxRing as _PuiR, PuiseuxPoly as _PuiP
    from sympy.polys.domains.mpelements import RealElement as _RealEl
    if isinstance(o, _PolyEl0):
        return {"t": "PolyElement", "ring": ser(o.ring), "expr": ser(o.as_expr())}
    if isinstance(o, _FracEl0):
        return {"t": "FracElement", "field": ser(o.field), "numer": ser(o.numer.as_expr()), "denom": ser(o.denom.as_expr())}
    if o is _PuiP:
        return {"t": "Type", "name": "PuiseuxPoly"}
    if isinstance(o, _PuiR):
        return {"t": "PuiseuxRing", "symbols": [ser(s) for s in o.symbols], "domain": ser(o.domain)}
    if isinstance(o, _PuiP):
        K = o.ring.domain
        return {"t": "PuiseuxPoly", "ring": ser(o.ring),
                "terms": [[[ser(sympy.Rational(int(e.numerator), int(e.denominator))) for e in m], ser(K.to_sympy(c))] for m, c in o.terms()]}
    if isinstance(o, _RealEl):
        return ser(sympy.Float(o))
    if isinstance(o, (set, frozenset)):
        return {"t": "JsSet", "items": [ser(i) for i in o]}
    if isinstance(o, list):
        return {"t": "Tuple", "items": [ser(i) for i in o], "list": True}
    if isinstance(o, range) and len(o) > MAX_RANGE_ITEMS:
        raise Unsupported("range with more items than are written out")
    if isinstance(o, range) or type(o).__name__ in ("dict_keys", "dict_values"):
        return {"t": "Tuple", "items": [ser(i) for i in o], "list": True}
    if isinstance(o, (tuple, Tuple)):
        return {"t": "Tuple", "items": [ser(i) for i in o]}
    from sympy.stats.frv import FiniteDensity as _FiniteDensity
    if isinstance(o, _FiniteDensity):
        return {"t": "FiniteDensity", "items": [[ser(k), ser(v)] for k, v in o.items()]}
    if isinstance(o, dict):
        return {"t": "Dict", "items": [[ser(k), ser(v)] for k, v in o.items()]}
    if isinstance(o, sympy.Dict):
        # a SymPy Dict (Diagram.premises, ...): printed like a dict
        return {"t": "Dict", "items": [[ser(k), ser(v)] for k, v in o.items()]}
    if isinstance(o, MatrixBase):
        sparse = isinstance(o, sympy.matrices.sparse.SparseRepMatrix)
        return {"t": "Matrix", "rows": [[ser(o[i, j]) for j in range(o.cols)] for i in range(o.rows)], "shape": [o.rows, o.cols], **({"sparse": True} if sparse else {})}
    from sympy.core.function import UndefinedFunction as _UF
    if isinstance(o, _UF):
        return {"t": "UFnClass", "name": o.__name__, **({"nargs": sorted(int(n) for n in o.nargs)} if o.nargs != sympy.S.Naturals0 else {})}
    if isinstance(o, sympy.polys.polytools.GroebnerBasis):
        return {"t": "Groebner", "exprs": [ser(e) for e in o.exprs], "gens": [ser(g) for g in o.gens], "order": str(o.order),
                **({"polys": True} if o._options.polys else {})}
    if isinstance(o, sympy.Poly):
        return {"t": "Poly", "expr": ser(o.as_expr()), "gens": [ser(g) for g in o.gens], "domain": str(o.get_domain()), "pure": isinstance(o, sympy.PurePoly)}
    if isinstance(o, type) and issubclass(o, Basic) and not isinstance(o, sympy.FunctionClass):
        return {"t": "Type", "name": o.__name__}
    if isinstance(o, type) and o.__name__ in ("Matrix", "MutableDenseMatrix", "ImmutableMatrix", "ImmutableDenseMatrix"):
        return {"t": "Type", "name": "Matrix"}
    if isinstance(o, type) and o.__module__ in ("sympy.polys.matrices.domainmatrix", "sympy.polys.matrices.ddm", "sympy.polys.matrices.sdm") and o.__name__ in ("DomainMatrix", "DDM", "SDM"):
        # the DomainMatrix classes, whose classmethods (eye, diag, zeros, ...) the doctests call
        return {"t": "Type", "name": o.__name__}
    if isinstance(o, type) and o.__module__ == "sympy.polys.polymatrix":
        # PolyMatrix, whose classmethods (eye, zeros, from_Matrix) the tests call
        return {"t": "Type", "name": "PolyMatrix"}
    if isinstance(o, type) and issubclass(o, NDimArray):
        # the N-dimensional array classes, whose classmethods (zeros) the doctests call
        return {"t": "Type", "name": o.__name__}
    if isinstance(o, type) and o.__module__.startswith("sympy.combinatorics."):
        # combinatorics classes whose classmethods the doctests call (Subset.bitlist_from_subset, ...)
        return {"t": "Type", "name": o.__name__}
    from sympy.core.function import WildFunction as _WF
    if isinstance(o, sympy.FunctionClass) and not isinstance(o, _UF):
        return {"t": "FnClass", "name": o.__name__}
    from sympy.polys.domains.domain import Domain as _Domain
    from sympy.polys.agca.extensions import MonogenicFiniteExtension as _FiniteExtension
    if isinstance(o, _FiniteExtension):
        return {"t": "FiniteExtension", "modulus": ser(o.modulus)}
    from sympy.polys.rings import PolyRing as _PolyRing, PolyElement as _PolyElement
    from sympy.polys.fields import FracField as _FracField, FracElement as _FracElement
    from sympy.polys.matrices import DomainMatrix as _DM
    from sympy.polys.matrices.ddm import DDM as _DDM
    from sympy.polys.matrices.sdm import SDM as _SDM
    from sympy.polys.matrices.domainscalar import DomainScalar as _DS
    from sympy.polys.orderings import MonomialOrder as _MO
    if type(o).__name__ in ("PythonMPQ", "mpq"):
        # a QQ element (the ground type of QQ)
        return {"t": "Rational", "p": str(o.numerator), "q": str(o.denominator), "mpq": True}
    from sympy.polys.domains.gaussiandomains import GaussianElement as _GE
    from sympy.polys.polyclasses import ANP as _ANP
    if isinstance(o, _GE):
        # an element x + y*I of ZZ_I or QQ_I
        return {"t": "GaussianElement", "domain": str(o.parent()), "x": ser(o.x), "y": ser(o.y)}
    from sympy.polys.domains.expressiondomain import ExpressionDomain as _ExpressionDomain
    if isinstance(o, _ExpressionDomain.Expression):
        # an element of EX: the wrapped expression
        return {"t": "EXElement", "ex": ser(o.ex)}
    if isinstance(o, _ANP):
        # an element of an algebraic number field: coefficients in the primitive element, its minimal polynomial
        return {"t": "ANP", "rep": [ser(c) for c in o.to_list()], "mod": [ser(c) for c in o.mod_to_list()], "dom": ser(o.dom)}
    if isinstance(o, _Domain):
        d = {"t": "Domain", "name": str(o)}
        if o.is_FiniteField:
            d.update(mod=int(o.mod), symmetric=bool(o.sym))
        elif o.is_AlgebraicField:
            d.update(base=ser(o.dom), ext=ser(o.ext.as_expr()), gens=[ser(e) for e in o.orig_ext])
            if o.ext.is_aliased or o.ext.root.is_Symbol:
                # a primitive element given by its minimal polynomial (a symbol root, or an alias such as
                # zeta or theta): the field is rebuilt from the polynomial
                d.update(minpoly=ser(o.ext.minpoly_of_element()), alias=str(o.ext.alias) if o.ext.is_aliased else None)
        elif o.is_PolynomialRing or o.is_FractionField:
            # The legacy fraction field stores dense fractions and has no order attribute.
            d.update(base=ser(o.domain), symbols=[ser(s) for s in o.symbols], order=str(getattr(o, "order", "lex")))
        elif o.is_RealField or o.is_ComplexField:
            d.update(prec=int(o.precision))
        return d
    if isinstance(o, _MO):
        from sympy.polys.agca.modules import ModuleOrder as _ModuleOrder, _subs0
        from sympy.polys.orderings import ProductOrder as _ProductOrder, _ItemGetter
        if type(o) is _ModuleOrder and len(o.args) == 2:
            # ModuleOrder(o1, o2, TOP): SymPy's own projections onto the module index and the exponents
            top = o.args[0][1] is not _subs0
            o1, o2 = (o.args[1][0], o.args[0][0]) if top else (o.args[0][0], o.args[1][0])
            return {"t": "ModuleOrder", "o1": ser(o1), "o2": ser(o2), "TOP": top}
        if type(o) is _ProductOrder and all(key is None or isinstance(key, _ItemGetter) for _, key in o.args):
            # build_product_order: each component order applies to fixed generator positions; a None
            # projection applies the order to the whole monomial
            return {"t": "ProductOrder", "parts": [[ser(order), None if key is None else list(key.seq)] for order, key in o.args]}
        if str(o) not in ("lex", "grlex", "grevlex", "ilex", "igrlex", "igrevlex"):
            raise Unsupported("ProductOrder")
        return {"t": "MonomialOrder", "name": str(o)}
    if isinstance(o, (_PolyRing, _FracField)):
        return {"t": type(o).__name__, "symbols": [ser(s) for s in o.symbols], "domain": ser(o.domain), "order": str(o.order)}
    if isinstance(o, _PolyElement):
        return {"t": "PolyElement", "ring": ser(o.ring), "expr": ser(o.as_expr())}
    if isinstance(o, _FracElement):
        return {"t": "FracElement", "field": ser(o.field), "numer": ser(o.numer.as_expr()), "denom": ser(o.denom.as_expr())}
    if isinstance(o, (_DM, _DDM, _SDM)):
        K = o.domain
        return {"t": "DomainMatrix", "cls": type(o).__name__, "domain": ser(K), "shape": list(o.shape),
                "rows": [[ser(K.to_sympy(e)) for e in r] for r in o.to_list()],
                "fmt": o.rep.fmt if isinstance(o, _DM) else ("dense" if isinstance(o, _DDM) else "sparse")}
    if isinstance(o, _DS):
        return {"t": "DomainScalar", "domain": ser(o.domain), "element": ser(o.domain.to_sympy(o.element))}
    from sympy.assumptions.cnf import CNF as _CNF, EncodedCNF as _ECNF, Literal as _Lit
    if isinstance(o, _Lit):
        return {"t": "CNFLiteral", "lit": ser(o.lit), "isNot": bool(o.is_Not)}
    if isinstance(o, _CNF):
        # clauses and literals in a deterministic order (they are sets)
        return {"t": "CNF", "clauses": sorted([sorted([ser(l) for l in c], key=json.dumps) for c in o.clauses], key=json.dumps)}
    if isinstance(o, _ECNF):
        return {"t": "EncodedCNF", "data": [sorted(int(i) for i in c) for c in o.data],
                "encoding": [[ser(k), int(v)] for k, v in o.encoding.items()]}
    from sympy.utilities.enumerative import MultisetPartitionTraverser as _MPT
    if type(o) is _MPT:
        # a stateless helper object: constructed anew
        return {"t": "New", "cls": "MultisetPartitionTraverser"}
    from sympy.ntheory.elliptic_curve import EllipticCurve as _EC, EllipticCurvePoint as _ECP
    if isinstance(o, _EC):
        to = o._domain.to_sympy
        return {"t": "EllipticCurve", "coeffs": [ser(to(a)) for a in (o._a4, o._a6, o._a1, o._a2, o._a3)], "modulus": int(o.modulus)}
    if isinstance(o, _ECP):
        to = o._domain.to_sympy
        return {"t": "EllipticCurvePoint", "coords": [ser(to(a)) for a in (o.x, o.y, o.z)], "curve": ser(o._curve)}
    import mpmath as _mpmath
    from mpmath.ctx_mp_python import _mpf, _mpc
    # Cloned mpmath contexts (including RR and CC) create distinct concrete
    # classes. Keep their binary payloads and working precision independently.
    if isinstance(o, (_mpf, _mpc)) and not isinstance(o, _mpmath.ctx_mp_python._constant):
        def mp_part(raw):
            sign, man, exp, bits = raw
            if bits < 0:
                return repr(float(_mpmath.mp.make_mpf(raw)))
            return {"man": str(-man if sign else man), "exp": str(exp)}
        parts = [mp_part(raw) for raw in o._mpc_] if isinstance(o, _mpc) else [mp_part(o._mpf_)]
        return {"t": "MPNumber", "parts": parts, "prec": o.context.prec, "pretty": o.context.pretty}
    if isinstance(o, (_mpmath.mpf, _mpmath.ctx_mp_python._constant)):
        # an mpmath real (mpf, or a constant such as mpmath.pi): the Float of its value at the working precision
        return ser(sympy.Float(o))
    from sympy.unify import usympy
    if type(o) is usympy.Compound:
        def symbolic_term(term):
            if type(term) is usympy.Compound:
                return (any(term.op is op for op in (Basic, sympy.Add, sympy.Mul, sympy.Pow))
                        and type(term.args) in (tuple, sympy.Tuple) and all(map(symbolic_term, term.args)))
            return isinstance(term, Basic) and term.is_Atom and not custom_class_reason(term)
        if symbolic_term(o):
            expr = usympy.construct(o)
            if usympy.deconstruct(expr) == o:
                return {"t": "UnificationCompound", "expr": ser(expr)}
        raise Unsupported("Compound")
    if not isinstance(o, Basic):
        raise Unsupported(unported_type(o))
    from sympy.algebras.quaternion import Quaternion as _Q
    if isinstance(o, _Q):
        return {"t": "Quaternion", "args": [ser(a) for a in o.args], "realField": bool(o.real_field),
                "norm": None if o._norm is None else ser(o._norm)}
    from sympy.sets.ordinals import Ordinal as _Ordinal, OmegaPower as _OmegaPower
    if isinstance(o, _Ordinal):
        return {"t": "Ordinal", "terms": [ser(t) for t in o.terms]}
    if isinstance(o, _OmegaPower):
        return {"t": "OmegaPower", "exp": ser(o.exp), "mult": str(o.mult)}
    if isinstance(o, sympy.PowerSet):
        return {"t": "PowerSet", "set": ser(o.args[0])}
    # Importing sympy.physics.quantum renames adjoint to Dagger for every printer, so the serializer only
    # recognizes a quantum trace when its module has already been imported.
    trace = sys.modules.get("sympy.physics.quantum.trace")
    if trace is not None and type(o) is trace.Tr:
        return {"t": "QuantumTrace", "operand": ser(o.args[0]), "indices": [ser(i) for i in o.args[1]]}
    if type(o) is Basic:
        # a bare Basic node (the strategies and unify doctests build trees of them)
        return {"t": "Basic", "args": [ser(a) for a in o.args]}
    from sympy.series.fourier import FourierSeries as _FS
    from sympy.series.formal import FormalPowerSeries as _FPS
    from sympy.series import formal as _formal, fourier as _fourier
    if type(o) in (_formal.FormalPowerSeriesProduct, _formal.FormalPowerSeriesCompose, _formal.FormalPowerSeriesInverse):
        # rebuilt by the product, compose or inverse method of its operand series
        return {"t": "CompoundFormalSeries", "operation": type(o).__name__, "series": [ser(s) for s in o.args]}
    if type(o) is _fourier.FiniteFourierSeries:
        # rebuilt by fourier_series(f, (x, a, b)), which finds the same finite expansion
        x, a, b = o.args[1]
        if sympy.fourier_series(o.function, (x, a, b)) != o:
            raise Unsupported("FiniteFourierSeries")
        return {"t": "FourierSeries", "f": ser(o.function), "x": ser(x), "a": ser(a), "b": ser(b)}
    if type(o) is _FS:
        x, a, b = o.args[1]
        return {"t": "FourierSeries", "f": ser(o.function), "x": ser(x), "a": ser(a), "b": ser(b),
                "coefficients": [ser(o.a0), ser(o.an), ser(o.bn)]}
    if type(o) is _FPS:
        # rebuilt by fps(f, x, x0, dir)
        if not _same_series(lambda: sympy.fps(o.function, o.x, o.x0, o.dir).polynomial(8) - o.polynomial(8)):
            raise Unsupported("FormalPowerSeries")
        return {"t": "FormalPowerSeries", "f": ser(o.function), "x": ser(o.x), "x0": ser(o.x0), "dir": "+" if o.dir == 1 else "-"}
    from sympy.series import sequences as _seqs
    if o is sympy.S.EmptySequence:
        return {"t": "EmptySequence"}
    if type(o) is _seqs.SeqExpr:
        return {"t": "SeqExpr", "gen": ser(o.gen), "limits": ser(o.args[1])}
    if type(o) is _seqs.SeqExprOp:
        return {"t": "SeqExprOp", "args": [ser(a) for a in o.args]}
    if type(o) in (_seqs.SeqFormula, _seqs.SeqPer):
        x, start, stop = o.args[1]
        items = [ser(i) for i in o.periodical] if type(o) is _seqs.SeqPer else [ser(o.formula)]
        return {"t": type(o).__name__, "items": items, "x": ser(x), "start": ser(start), "stop": ser(stop)}
    if type(o) in (_seqs.SeqAdd, _seqs.SeqMul):
        return {"t": "SeqOp", "op": type(o).__name__, "args": [ser(a) for a in o.args]}
    if type(o) is _seqs.RecursiveSeq:
        return {"t": "RecursiveSeq", "recurrence": ser(o.args[0]), "yn": ser(o.yn), "n": ser(o.n),
                "initial": [ser(i) for i in o.initial], "start": ser(o.start)}
    if isinstance(o, sympy.ImageSet):
        return {"t": "ImageSet", "lamda": ser(o.lamda), "sets": [ser(i) for i in o.base_sets]}
    if isinstance(o, sympy.ConditionSet):
        return {"t": "ConditionSet", "sym": ser(o.sym), "condition": ser(o.condition), "base": ser(o.base_set)}
    if isinstance(o, sympy.AlgebraicNumber):
        return {"t": "AlgebraicNumber", "root": ser(o.root), "coeffs": [ser(c) for c in o.coeffs()],
                **({"alias": ser(o.alias)} if o.is_aliased else {})}
    if isinstance(o, sympy.Interval):
        return {"t": "Interval", "a": ser(o.start), "b": ser(o.end), "lo": bool(o.left_open), "ro": bool(o.right_open)}
    if isinstance(o, sympy.FiniteSet):
        return {"t": "FiniteSet", "items": [ser(i) for i in o.args]}
    if isinstance(o, sympy.Range):
        return {"t": "Range", "start": ser(o.start), "stop": ser(o.stop), "step": ser(o.step)}
    if isinstance(o, sympy.Contains):
        # an unevaluated Contains(x, set) (a condition of sympy.stats stochastic processes)
        return {"t": "Contains", "x": ser(o.args[0]), "set": ser(o.args[1])}
    if isinstance(o, (sympy.Union, sympy.Intersection, sympy.Complement)):
        return {"t": "SetOp", "op": type(o).__name__, "args": [ser(i) for i in o.args]}
    named_sets = {sympy.S.Reals: "Reals", sympy.S.Integers: "Integers", sympy.S.Naturals: "Naturals",
                  sympy.S.Naturals0: "Naturals0", sympy.S.Complexes: "Complexes", sympy.S.EmptySet: "EmptySet",
                  sympy.S.UniversalSet: "UniversalSet", sympy.S.Rationals: "Rationals"}
    for k, v in named_sets.items():
        if o is k:
            return {"t": "NamedSet", "name": v}
    if isinstance(o, (sympy.And, sympy.Or)):
        return {"t": "BoolOp", "op": type(o).__name__, "args": [ser(i) for i in o.args]}
    if isinstance(o, sympy.Not) and isinstance(o.args[0], sympy.AppliedPredicate):
        return {"t": "BoolOp", "op": "Not", "args": [ser(o.args[0])]}
    if isinstance(o, sympy.AppliedPredicate):
        return {"t": "Pred", "name": str(o.function).removeprefix("Q."), "args": [ser(a) for a in o.arguments]}
    if isinstance(o, sympy.Wild):
        props = []
        for f in o.properties:
            # only predicates of the form lambda k: k.is_X
            names = getattr(getattr(f, "__code__", None), "co_names", ())
            if len(names) != 1 or not names[0].startswith("is_"):
                raise Unsupported("Wild properties")
            props.append(names[0])
        a = symbol_assumptions(o)
        return {"t": "Wild", "name": o.name, "exclude": [ser(e) for e in o.exclude], "assume": a, "props": props}
    if isinstance(o, _WF):
        nargs = o.nargs
        lst = None if nargs == sympy.S.Naturals0 else sorted(int(n) for n in nargs)
        return {"t": "WildFunction", "name": o.name, "nargs": lst}
    if isinstance(o, sympy.Dummy):
        a = symbol_assumptions(o)
        # indices are renumbered per case so that the corpus is reproducible
        idx = DUMMY_IDS.setdefault(o.dummy_index, len(DUMMY_IDS))
        # a default name carries the global index, which depends on what ran before
        name = f"Dummy_{idx}" if o.name == f"Dummy_{o.dummy_index}" else o.name
        return {"t": "Dummy", "name": name, "index": idx, "assume": a}
    if o.is_Symbol and type(o) is Symbol:
        a = symbol_assumptions(o)
        return {"t": "Symbol", "name": o.name, "assume": a}
    if isinstance(o, (Integer, Rational)) and o.is_Rational:
        return {"t": "Rational", "p": integer_string(o.p), "q": integer_string(o.q)}
    if isinstance(o, Float):
        sgn, man, exp, _bc = o._mpf_
        return {"t": "Float", "v": float(o), "man": str(-man if sgn else man), "exp": int(exp), "prec": int(o._prec)}
    named = {sympy.pi: "pi", sympy.E: "E", sympy.I: "I", sympy.oo: "oo", -sympy.oo: "-oo", sympy.zoo: "zoo", sympy.nan: "nan",
             sympy.EulerGamma: "EulerGamma", sympy.Catalan: "Catalan", sympy.GoldenRatio: "GoldenRatio",
             sympy.TribonacciConstant: "TribonacciConstant"}
    for k, v in named.items():
        if o == k and type(o) is type(k):
            return {"t": "Const", "name": v}
    from sympy.core.function import AppliedUndef, UndefinedFunction
    if isinstance(o, UndefinedFunction):
        return {"t": "UFnClass", "name": o.__name__, **({"nargs": sorted(int(n) for n in o.nargs)} if o.nargs != sympy.S.Naturals0 else {})}
    if isinstance(o, AppliedUndef):
        # the facts the function class was declared with (Function('f', positive=True)), when there are any
        facts = {k: v for k, v in getattr(type(o), "_kwargs", {}).items() if isinstance(v, bool) and not (k == "commutative" and v)}
        return {"t": "UFn", "name": type(o).__name__, "args": [ser(a) for a in o.args], **({"assume": facts} if facts else {})}
    if isinstance(o, sympy.Subs):
        return {"t": "Subs", "expr": ser(o.expr), "vars": [ser(v) for v in o.variables], "point": [ser(p) for p in o.point]}
    if isinstance(o, sympy.Derivative):
        return {"t": "Derivative", "expr": ser(o.expr), "vc": [[ser(v), int(n) if isinstance(n, sympy.Integer) else ser(n)] for v, n in o.variable_count]}
    if o is sympy.true or o is sympy.false:
        return {"t": "Js", "v": bool(o)}
    if isinstance(o, Relational):
        return {"t": "Rel", "op": type(o).__name__, "args": [ser(a) for a in o.args]}
    name = type(o).__name__
    if o.is_Add or o.is_Mul or o.is_Pow:
        return {"t": name, "args": [ser(a) for a in o.args]}
    if isinstance(o, sympy.exp):
        return {"t": "Fn", "name": "exp", "args": [ser(a) for a in o.args]}
    if isinstance(o, (sympy.Sum, sympy.Product)):
        return {"t": "Fn", "name": name, "args": [ser(o.function)] + [ser(tuple(l)) for l in o.limits]}
    if o.is_Function or name in ("Piecewise", "Integral", "NonElementaryIntegral", "Derivative", "Limit", "Order", "Sum", "Product"):
        return {"t": "Fn", "name": name, "args": [ser(a) for a in o.args]}
    raise Unsupported(unported_type(o))


def ser_vector(o):
    """Serialize a sympy.vector object: rebuilt by its class constructor from its arguments."""
    from sympy.core.symbol import Str
    name = type(o).__name__
    if name == "CoordSys3D":
        tr = o._transformation
        tr = {"t": "Str", "v": tr.name} if isinstance(tr, Str) else ser(tr)
        return {"t": "Vec", "cls": name, "name": o._name, "transformation": tr,
                "parent": None if o._parent is None else ser(o._parent),
                "vectorNames": list(o._vector_names), "variableNames": list(o._variable_names)}
    if name == "Del":
        return {"t": "Vec", "cls": name, "args": []}
    return {"t": "Vec", "cls": name, "args": [{"t": "Str", "v": a.name} if isinstance(a, Str) else ser(a) for a in o.args]}


import sympy.combinatorics as _combinatorics
PUBLIC = set(sympy.__all__) | {"Permutation", "Cycle"}
setattr(sympy, "Permutation", _combinatorics.Permutation)
setattr(sympy, "Cycle", _combinatorics.permutations.Cycle)


def api_inventory():
    """In-scope public API: top-level names from the in-scope modules plus public Expr/Matrix methods."""
    out = []
    for name in sorted(PUBLIC):
        obj = getattr(sympy, name)
        mod = getattr(obj, "__module__", None) or ""
        cat = MODULES.get(mod)
        if cat is None:
            # also accept submodules of an in-scope package (e.g. sympy.solvers.ode.*)
            for m, c in MODULES.items():
                if mod.startswith(m + "."):
                    cat = c
        if cat:
            out.append({"name": name, "category": cat})
    import sympy.vector as _vector
    for name in sorted(_vector.__all__):
        # sympy.vector is a subpackage whose names are not top-level sympy names
        out.append({"name": name, "category": "vector"})
    import sympy.categories as _categories
    for name in _categories.__all__:
        if name != 'preview_diagram':
            out.append({"name": name, "category": "categories"})
    for name in sorted(_combinatorics.__all__):
        obj = getattr(_combinatorics, name)
        if getattr(obj, "__module__", "") in MODULES and not any(a["name"] == name and a["category"] == "combinatorics" for a in out):
            out.append({"name": name, "category": "combinatorics"})
    from sympy.tensor.tensor import TensorIndexType, TensorIndex, TensorHead, TensorSymmetry, tensor_indices, tensor_heads, canon_bp, contract_metric
    for obj in (TensorIndexType, TensorIndex, TensorHead, TensorSymmetry, tensor_indices, tensor_heads, canon_bp, contract_metric):
        out.append({"name": obj.__name__, "category": "tensor"})
    for pkg, cat in (("sympy.crypto", "crypto"), ("sympy.liealgebras", "liealgebras"),
                     ("sympy.diffgeom", "diffgeom")):
        # subpackages whose names are not top-level sympy names
        m = importlib.import_module(pkg)
        for name in sorted(m.__all__):
            out.append({"name": name, "category": cat})
    for name in sorted(stats_public()):
        # sympy.stats is a subpackage too (only the names of the in-scope modules, see stats_public)
        out.append({"name": name, "category": "stats"})
    owners = ((sympy.Expr, "core"), (sympy.Matrix, "matrices"), (sympy.ImmutableDenseNDimArray, "tensor"),
              (_combinatorics.Permutation, "combinatorics"), (sympy.MatrixExpr, "matrices"))
    for cls, cat in owners:
        for name in sorted(dir(cls)):
            if name.startswith("_"):
                continue
            attr = getattr(cls, name, None)
            if callable(attr):
                out.append({"name": "." + name, "category": cat, "owner": cls.__name__})
    return out


class Timeout(Exception):
    pass


def ser_plot_expression(expr):
    """Capture NumPy scalar callbacks using their symbolic elementary functions."""
    try:
        return ser(expr)
    except Unsupported:
        if not inspect.isfunction(expr) or expr.__name__ != "<lambda>":
            raise

    class PlotVariable(sympy.Symbol):
        def __array_ufunc__(self, ufunc, method, *args, **kwargs):
            functions = {"sin": sympy.sin, "cos": sympy.cos, "tan": sympy.tan,
                         "exp": sympy.exp, "log": sympy.log, "sqrt": sympy.sqrt}
            if method != "__call__" or kwargs or ufunc.__name__ not in functions:
                return NotImplemented
            return functions[ufunc.__name__](*args)

    names = tuple(inspect.signature(expr).parameters)
    params = [sympy.Symbol(n) for n in names]
    placeholders = [PlotVariable(n) for n in names]
    try:
        body = expr(*placeholders).xreplace(dict(zip(placeholders, params)))
    except Exception:
        raise Unsupported("non-symbolic plot expression") from None
    return {"t": "JsLambda", "params": [ser(p) for p in params], "body": ser(body)}


# Python 3.14 names some instructions differently; they are read as the earlier ones
INSTRUCTION_ALIASES = {"LOAD_FAST_BORROW": "LOAD_FAST", "LOAD_SMALL_INT": "LOAD_CONST",
                       "LOAD_FAST_BORROW_LOAD_FAST_BORROW": "LOAD_FAST_LOAD_FAST"}


def callback_instructions(function):
    import dis
    return [i._replace(opname=INSTRUCTION_ALIASES.get(i.opname, i.opname)) for i in dis.get_instructions(function)
            if i.opname not in {"RESUME", "CACHE", "COPY_FREE_VARS", "PRECALL", "PUSH_NULL", "NOP"}]


def forwarded_callback(function):
    """A unary wrapper that only calls a public symbolic function on its argument."""
    ops = callback_instructions(function)
    code = function.__code__
    if (len(ops) == 4 and ops[0].opname in ("LOAD_GLOBAL", "LOAD_DEREF")
            and ops[1].opname == "LOAD_FAST" and ops[1].arg == 0
            and ops[2].opname == "CALL" and ops[2].arg == 1 and ops[3].opname == "RETURN_VALUE"
            and code.co_argcount == 1 and not code.co_kwonlyargcount and not function.__defaults__
            and not code.co_flags & (inspect.CO_VARARGS | inspect.CO_VARKEYWORDS)):
        bindings = inspect.getclosurevars(function)
        name = ops[0].argval
        target = {**bindings.globals, **bindings.nonlocals}.get(name)
        if isinstance(target, sympy.FunctionClass) and getattr(sympy, target.__name__, None) is target:
            return ser_lambda(function)
    raise Unsupported(f"function closure {function.__qualname__}: Python code, not a public symbolic call")


def ser_lambda(function):
    """A Python lambda as {"t": "JsLambda", params, body}: its body applied to dummies must be an expression."""
    code = function.__code__
    if code.co_flags & (inspect.CO_VARARGS | inspect.CO_VARKEYWORDS) or code.co_kwonlyargcount or not code.co_argcount:
        raise Unsupported("function")
    if code.co_argcount == 1:
        ops = callback_instructions(function)
        if (len(ops) == 3 and ops[0].opname == "LOAD_FAST" and ops[1].opname == "LOAD_ATTR"
                and ops[1].argval == "is_positive" and ops[2].opname == "RETURN_VALUE"):
            return {"t": "JsPred", "attr": ops[1].argval}
    # Probing must not advance the Dummy counter that the measured computation continues to use.
    count = sympy.Dummy._count
    try:
        ds = [sympy.Dummy(n) for n in code.co_varnames[:code.co_argcount]]
        try:
            body = function(*ds)
        except Exception:
            raise Unsupported("function") from None
    finally:
        sympy.Dummy._count = count
    if isinstance(body, (int, float)) and not isinstance(body, bool):
        body = sympy.sympify(body)
    if not isinstance(body, Basic) or isinstance(body, sympy.logic.boolalg.BooleanAtom):
        raise Unsupported("function")
    return {"t": "JsLambda", "params": [ser(d) for d in ds], "body": ser(body)}


def ser_arg(node, globs):
    """Serialize a call argument; a lambda whose body evaluates to an expression
    when applied to dummies becomes {"t": "JsLambda", params, body}."""
    if isinstance(node, ast.Call):
        factory = eval(compile(ast.Expression(node.func), "<factory>", "eval"), globs)
        from sympy.strategies.tools import subs as strategy_subs
        if factory is strategy_subs and len(node.args) == 1 and not node.keywords:
            return {"t": "StrategySubs", "mapping": ser_arg(node.args[0], globs)}
    if isinstance(node, ast.Lambda) and not node.args.vararg and not node.args.kwonlyargs and not node.args.kwarg:
        names = [a.arg for a in node.args.args]
        b = node.body
        if (len(names) == 1 and isinstance(b, ast.Attribute) and isinstance(b.value, ast.Name)
                and b.value.id == names[0] and b.attr.startswith("is_")):
            # a predicate such as lambda e: e.is_Mul
            return {"t": "JsPred", "attr": b.attr}
        ds = [sympy.Dummy(n) for n in names]
        loc = dict(globs)
        loc.update(zip(names, ds))
        try:
            body = eval(compile(ast.Expression(node.body), "<lambda>", "eval"), loc)
        except Exception:
            raise Unsupported("function")
        if isinstance(body, (int, float)) and not isinstance(body, bool):
            body = sympy.sympify(body)
        if not isinstance(body, Basic) or isinstance(body, sympy.logic.boolalg.BooleanAtom):
            raise Unsupported("function")
        return {"t": "JsLambda", "params": [ser(d) for d in ds], "body": ser(body)}
    return ser(eval(compile(ast.Expression(node), "<a>", "eval"), globs))


# functions that mutate their arguments (besides the ddm_i* ones): their arguments are serialized before the call
MUTATING_FUNCTIONS = {"define_schreier_generators", "reidemeister_relators", "elimination_technique_2"}


# the number-field doctests print their modules, elements and ideals (print(A)) and combine them with
# operators (e + f, e ** 2, f // g): these are recorded as the special methods __str__, __add__, ...
VALUE_EXAMPLE_MODULES = {"sympy.polys.numberfields.modules", "sympy.polys.numberfields.primes"}
# These examples display the complete tuple produced by a saved public call.
TUPLE_ASSIGNMENT_MODULES = {"sympy.polys.modulargcd"}
_VALUE_OPS = {ast.Add: "__add__", ast.Sub: "__sub__", ast.Mult: "__mul__", ast.Pow: "__pow__",
              ast.FloorDiv: "__floordiv__", ast.Mod: "__mod__"}


def value_example(node, globs):
    """The record of print(<name or attribute>) or of <a> <op> <b> for a number-field object a, or None."""
    from sympy.polys.numberfields.modules import Module, ModuleElement
    from sympy.polys.numberfields.primes import PrimeIdeal
    objects = (Module, ModuleElement, PrimeIdeal)
    ev = lambda n: eval(compile(ast.Expression(n), "<a>", "eval"), globs)
    DUMMY_IDS.clear()
    try:
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "print" and len(node.args) == 1
                and not node.keywords and isinstance(node.args[0], (ast.Name, ast.Attribute))):
            v = ev(node.args[0])
            if isinstance(v, objects):
                return {"fn": ".__str__", "self": ser(v), "args": [], "kwargs": {}, "text": True, "expected": str(v)}
        if isinstance(node, ast.BinOp) and type(node.op) in _VALUE_OPS:
            a = ev(node.left)
            if isinstance(a, objects):
                return {"fn": "." + _VALUE_OPS[type(node.op)], "self": ser(a), "args": [ser(ev(node.right))], "kwargs": {},
                        "expected": str(ev(node))}
    except Exception:
        return None
    return None


# Python operators, comparisons, attribute reads and subscripts of SymPy objects in a doctest
# (g * f, a == b, D.diagonal_length, a[0, 0], Cycle(1, 2)(2, 3)): recorded as calls of the special methods
# (__mul__, __eq__, __getitem__, __call__) or of the attribute (".diagonal_length" with no arguments)
OPERATOR_FNS = {".__add__", ".__sub__", ".__mul__", ".__truediv__", ".__pow__", ".__floordiv__", ".__mod__",
                ".__matmul__", ".__and__", ".__or__", ".__xor__", ".__rshift__", ".__lshift__", ".__eq__", ".__ne__",
                ".__lt__", ".__le__", ".__gt__", ".__ge__", ".__contains__", ".__neg__", ".__invert__", ".__getitem__",
                ".__call__"}
_SYN_BINOPS = {ast.Add: "__add__", ast.Sub: "__sub__", ast.Mult: "__mul__", ast.Div: "__truediv__", ast.Pow: "__pow__",
               ast.FloorDiv: "__floordiv__", ast.Mod: "__mod__", ast.MatMult: "__matmul__", ast.BitAnd: "__and__",
               ast.BitOr: "__or__", ast.BitXor: "__xor__", ast.RShift: "__rshift__", ast.LShift: "__lshift__"}
_SYN_CMPOPS = {ast.Eq: "__eq__", ast.NotEq: "__ne__", ast.Lt: "__lt__", ast.LtE: "__le__", ast.Gt: "__gt__", ast.GtE: "__ge__"}
_SYN_UNOPS = {ast.USub: "__neg__", ast.Invert: "__invert__"}


def synthetic_call(node):
    """An equivalent call (method name, receiver node, argument nodes) of an operator, comparison,
    attribute read or subscript expression, or None."""
    if isinstance(node, ast.Attribute) and not node.attr.startswith("_"):
        return node.attr, node.value, []
    if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Slice):
        # s[:6]: the slice as slice(None, 6, None)
        position = {"lineno": node.lineno, "col_offset": node.col_offset}
        bounds = [b if b is not None else ast.Constant(None, **position) for b in (node.slice.lower, node.slice.upper, node.slice.step)]
        return "__getitem__", node.value, [ast.copy_location(ast.Call(ast.Name("slice", ast.Load(), **position), bounds, [], **position), node)]
    if isinstance(node, ast.Subscript):
        return "__getitem__", node.value, [node.slice]
    if isinstance(node, ast.BinOp) and type(node.op) in _SYN_BINOPS:
        if isinstance(node.left, ast.Constant) and isinstance(node.left.value, str):
            # Python string formatting ('%s' % x)
            return None
        return _SYN_BINOPS[type(node.op)], node.left, [node.right]
    if isinstance(node, ast.UnaryOp) and type(node.op) in _SYN_UNOPS:
        return _SYN_UNOPS[type(node.op)], node.operand, []
    if isinstance(node, ast.Compare) and len(node.ops) == 1:
        op = node.ops[0]
        if type(op) in _SYN_CMPOPS:
            return _SYN_CMPOPS[type(op)], node.left, [node.comparators[0]]
        if isinstance(op, ast.In):
            return "__contains__", node.comparators[0], [node.left]
    if (isinstance(node, ast.Call) and not isinstance(node.func, (ast.Name, ast.Attribute))
            and not any(isinstance(a, ast.Starred) for a in node.args) and not node.keywords):
        return "__call__", node.func, list(node.args)
    return None


# per-example limit, generous so that the corpus does not depend on the machine load
ALARM_SECONDS = 30


def _alarm(signum, frame):
    raise Timeout()


# keep printed text output (print(f(...)), pprint(...), print_tree(...), srepr(...)) as text cases
TEXT_OUTPUT = os.environ.get("TEXT_OUTPUT", "1") == "1"
# measure only these modules (comma-separated prefixes) when set
ONLY = [m for m in os.environ.get("ONLY_MODULES", "").split(",") if m]


# Python's numeric modules: a doctest comparing with them (from math import log) calls Python, not SymPy
PYTHON_NUMERIC_MODULES = {"math", "cmath"}


def is_python_numeric(node, globs):
    """Whether an expression calls a function of Python's math or cmath module."""
    return any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name)
               and getattr(globs.get(n.func.id), "__module__", None) in PYTHON_NUMERIC_MODULES
               for n in ast.walk(node))


# a %-format of a number ('%.0e' % expm1(1e-99).evalf()): the call's value as Python formats it
PY_NUMBER_FORMAT = re.compile(r"%(\.\d+)?[eEf]")


RENDERING_DETAIL = "plot rendering is done by connector packages, outside the base package"
SKIP_DETAIL = "marked # doctest: +SKIP upstream: SymPy does not run the example, so its written output is not a verified reference"
ELIDED_DETAIL = "the documented output elides the value (a random result shown as Class(...))"
OPERAND_RAISES_DETAIL = "the documented exception is raised while an operand of the call is evaluated, not by the call"


def run_statement(src, globs):
    """Execute a statement example as the interactive session does; the value it displays last, or None."""
    shown = []
    hook = sys.displayhook
    sys.displayhook = lambda value: shown.append(value) if value is not None else None
    try:
        exec(compile(src + "\n", "<doctest>", "single"), globs)
    finally:
        sys.displayhook = hook
    return shown[-1] if shown else None


def raising_operand(call, globs, error):
    """The innermost call among the receiver and arguments of a raising call that raises the same
    exception class by itself, or None when the call raises with its operands evaluated."""
    found = None
    node = call
    while isinstance(node, ast.Call):
        operands = [*node.args, *(k.value for k in node.keywords)]
        if isinstance(node.func, ast.Attribute):
            operands.insert(0, node.func.value)
        for operand in operands:
            if isinstance(operand, ast.Starred):
                operand = operand.value
            try:
                eval(compile(ast.Expression(operand), "<operand>", "eval"), globs)
            except error:
                break
            except Exception:
                return None
        else:
            return found
        if not (isinstance(operand, ast.Call) and isinstance(operand.func, (ast.Name, ast.Attribute))
                and not any(isinstance(a, ast.Starred) for a in operand.args) and all(k.arg for k in operand.keywords)):
            return None
        found = node = operand
    return found


def python_raise_detail(record, call, globs):
    """Why a raising call is Python's behaviour and not a SymPy operation, or None: the exception comes
    from a Python builtin value (a missing dict key), or an operand is an instance of a class that the
    docstring defines, whose Python methods decide the outcome."""
    try:
        values = [eval(compile(ast.Expression(n), "<operand>", "eval"), globs)
                  for n in [*call.args, *(k.value for k in call.keywords)]]
        if "selfSrc" in record:
            receiver = eval(record["selfSrc"], globs)
            if record.get("synthetic") and type(receiver).__module__ == "builtins":
                return f"the documented exception is raised by Python's {type(receiver).__name__}, not by a SymPy operation"
            values.insert(0, receiver)
    except Exception:
        return None
    while values:
        value = values.pop()
        if isinstance(value, (list, tuple, set, frozenset)):
            values.extend(value)
        elif type(value) is dict:
            values.extend([*value, *value.values()])
        for base in type(value).__mro__:
            if base.__module__ == "builtins" and globs.get(base.__name__) is base:
                return f"an instance of the Python class {base.__name__} that the docstring defines"
    return None


# the modules of SymPy's code printers for other programming languages (ccode, fcode, jscode, ...)
CODE_PRINTER_MODULES = {"sympy.printing." + name for name in (
    "codeprinter", "c", "cxx", "fortran", "glsl", "jscode", "julia", "maple", "octave", "rcode", "rust", "smtlib")}
CODE_GENERATION_DETAIL = "code generation for other programming languages is outside the base package"
PRINTING_FUNCTIONS = {"latex", "print_latex", "pretty", "pprint", "sstr", "sstrrepr", "srepr", "mathml", "print_mathml"}


def python_statement_detail(record, call, globs, result, has_output):
    """(reason, detail) of a call that is not an operation of the base package, or None.

    A statement without output whose receiver is a Python value: a method of a builtin container that
    returns None (list.sort, dict.update), a thread, a function of another library's module, the show()
    or save() of a plot. The registration of handler classes in an operation dispatcher. With output: a
    code printer for another programming language, and a printing function applied to a Python builtin
    class."""
    if not isinstance(call, ast.Call):
        return None
    if isinstance(call.func, ast.Name):
        callee = globs.get(call.func.id)
        module = getattr(callee, "__module__", None)
        if isinstance(callee, types.FunctionType) and module in CODE_PRINTER_MODULES:
            return "not-exported-api", f"{module}.{callee.__name__}: {CODE_GENERATION_DETAIL}"
        if call.func.id in PRINTING_FUNCTIONS and (module or "").startswith("sympy.printing.") and call.args:
            try:
                first = eval(compile(ast.Expression(call.args[0]), "<operand>", "eval"), globs)
            except Exception:
                return None
            if isinstance(first, type) and first.__module__ == "builtins" and getattr(builtins, first.__name__, None) is first:
                return ("python-runtime-api", f"the argument is the Python builtin class {first.__name__}: "
                        "the output is Python's repr of the class")
        return None
    receiver_node = call.func.value if isinstance(call.func, ast.Attribute) else None
    node = receiver_node
    while isinstance(node, ast.Attribute):
        node = node.value
    if not isinstance(node, ast.Name) or result is not None or has_output:
        return None
    try:
        receiver = eval(compile(ast.Expression(receiver_node), "<receiver>", "eval"), globs)
    except Exception:
        return None
    method = call.func.attr
    kind = type(receiver)
    if kind in (list, dict, set):
        return "python-runtime-api", (f"builtins.{kind.__name__}.{method}: a method of a Python builtin container that "
                                      "returns None, not a SymPy operation")
    if isinstance(receiver, threading.Thread):
        return "python-runtime-api", f"threading.Thread.{method}: a Python thread, not a SymPy operation"
    if isinstance(receiver, types.ModuleType) and receiver.__name__.split(".")[0] not in ("sympy", "mpmath"):
        return "python-runtime-api", f"{receiver.__name__}.{method}: a function of another Python library, not a SymPy operation"
    from sympy.plotting.plot import Plot
    if isinstance(receiver, Plot) and method in ("show", "save"):
        return "rendering-backend-object", RENDERING_DETAIL
    from sympy.core.operations import AssocOpDispatcher
    if isinstance(receiver, AssocOpDispatcher) and method == "register_handlerclass":
        return "not-exported-api", ("sympy.core.operations.AssocOpDispatcher.register_handlerclass: symjs has no "
                                    "dispatcher of handler classes for Add and Mul")
    return None


def receiver_after(call, globs, result):
    """str() of the mutable matrix that a method returning None changed in place (M.simplify()), or None:
    the value that the call leaves in the receiver."""
    if (result is not None or not isinstance(call, ast.Call) or not isinstance(call.func, ast.Attribute)
            or not isinstance(call.func.value, ast.Name)):
        return None
    receiver = globs.get(call.func.value.id)
    from sympy.matrices.repmatrix import MutableRepMatrix
    # (a property that is None, such as is_hermitian, changes nothing)
    method = isinstance(getattr(type(receiver), call.func.attr, None), types.FunctionType)
    return str(receiver) if method and isinstance(receiver, MutableRepMatrix) else None


def printed_result_type(result):
    """Whether a result that is not a Basic is a value of the public API that its str() identifies:
    kinds, classes, Factors, CNF literals and clauses, elliptic curves and their points, frozensets,
    arrays of symbols, array iterators and mpmath numbers."""
    from sympy.core.kind import Kind
    from sympy.core.exprtools import Factors
    from sympy.assumptions.cnf import AND, OR, Literal
    from sympy.ntheory.elliptic_curve import EllipticCurve, EllipticCurvePoint
    from sympy.tensor.array.arrayop import Flatten
    from sympy.core.function import UndefinedFunction
    if isinstance(result, UndefinedFunction):
        return True
    if isinstance(result, type):
        return (result.__module__ or "").startswith("sympy.")
    if isinstance(result, (Kind, Factors, AND, OR, Literal, EllipticCurve, EllipticCurvePoint, Flatten, frozenset)):
        return True
    return type(result).__module__ in ("numpy", "mpmath.ctx_mp_python") and type(result).__name__ in ("ndarray", "mpf")


def unverifiable_class_result(record, result):
    """Why a result that is a class cannot be compared, or None."""
    from sympy.core.function import UndefinedFunction
    if not isinstance(result, type) or isinstance(result, UndefinedFunction):
        return None
    name = f"{result.__module__}.{result.__qualname__}"
    if record["fn"] == "classof":
        return None
    if getattr(sympy, result.__name__, None) is not result:
        return f"{name}: a class that SymPy does not export"
    return None


PYTHON_MATH_DETAIL = "a function of Python's math or cmath module, not a SymPy operation"


def printed_projection(node, globs):
    """The operand and the projection of print(str(<operand>)) or print(repr(<operand>)), where the
    operand is a direct call or a name; or None."""
    if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "print"
            and len(node.args) == 1 and not node.keywords):
        return None
    inner = node.args[0]
    if not (isinstance(inner, ast.Call) and isinstance(inner.func, ast.Name) and inner.func.id in ("str", "repr")
            and inner.func.id not in globs and len(inner.args) == 1 and not inner.keywords):
        return None
    operand = inner.args[0]
    if isinstance(operand, ast.Name) or (isinstance(operand, ast.Call) and isinstance(operand.func, (ast.Name, ast.Attribute))
                                         and not any(isinstance(a, ast.Starred) for a in operand.args)):
        return operand, inner.func.id
    return None


DETACHED_OBJECT_DETAIL = "the printed variable is not the unchanged result of the call just before it: other statements ran in between"
DID_NOT_RAISE_DETAIL = "SymPy documents an exception and the reference returns a value"
PRINTED_VALUE_DETAIL = "the printed value is not the text of one public call"


def operator_display(result):
    """The display of a result that holds hyperexpand operators, which SymPy's doctests show by their str
    (<Increment upper 1.>) inside lists and tuples; None for any other result."""
    from sympy.simplify.hyperexpand import Operator
    found = []

    def show(value):
        if isinstance(value, Operator):
            found.append(value)
            return str(value)
        if type(value) is list:
            return "[" + ", ".join(show(item) for item in value) + "]"
        if type(value) is tuple:
            return "(" + ", ".join(show(item) for item in value) + ("," if len(value) == 1 else "") + ")"
        return repr(value)
    text = show(result)
    return text if found and " object at 0x" not in text else None


def address_detail(result):
    """The omission detail of a result whose str() shows object addresses."""
    return "the result prints with the memory address of an object"


def documented_exception(ex, error):
    """The class name a raises-case records for an example that raised, or None with the omission detail.

    An example whose documented output is a traceback is an error case when the reference raises the
    documented class (or a subclass of it); any other exception leaves the example without a reference."""
    raised = type(error).__name__
    if ex.exc_msg is None:
        return None, f"the reference raises {raised} where SymPy documents a result ({' '.join(str(error).split())[:120]})"
    documented = ex.exc_msg.split(":", 1)[0].strip().rsplit(".", 1)[-1]
    if documented not in [base.__name__ for base in type(error).__mro__]:
        return None, f"the reference raises {raised} where SymPy documents {documented}"
    return documented, None


def public_api_reason(fn, globs, extra_public):
    """The ordinary-call public API filter, also used for saved assignments."""
    value = globs.get(fn)
    # math.prod multiplies SymPy objects exactly as sympy.prod does.
    if not fn.startswith(".") and getattr(value, "__module__", None) in PYTHON_NUMERIC_MODULES and value is not math.prod:
        return "python-runtime-api"
    if isinstance(value, sympy.Expr) and type(value).__module__ == "sympy.diffgeom.diffgeom" and callable(value):
        return None
    if fn.startswith("."):
        if fn[1:].startswith("_") and fn not in OPERATOR_FNS:
            return "private-api"
    elif ((fn not in PUBLIC and fn not in extra_public)
          or fn in globs and (getattr(globs[fn], "__module__", None) or "__").startswith("__")):
        return "not-exported-api"
    return None


# Python builtins that project the result of a call (list(f(x)), len(g.m()), next(it)): the case keeps the
# call and the projection
PROJECTIONS = {"list", "tuple", "set", "dict", "len", "sorted", "next"}


def is_builtin(name, globs):
    """Whether the name is the Python builtin of that name in the doctest namespace."""
    return hasattr(builtins, name) and globs.get(name, getattr(builtins, name)) is getattr(builtins, name)


def builtin_projection(node, globs):
    """(projection, operand node) of a builtin projection of one operand, or None."""
    if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in PROJECTIONS
            and len(node.args) == 1 and not node.keywords and not isinstance(node.args[0], ast.Starred)
            and is_builtin(node.func.id, globs)):
        return None
    kind, operand = node.func.id, node.args[0]
    if kind == "len":
        inner = builtin_projection(operand, globs)
        if inner is not None and inner[0] in ("list", "tuple"):
            return "iterated-length", inner[1]
    return kind, operand


def projection_name(projection):
    return "builtins." + ("len" if projection[0] == "iterated-length" else projection[0])


def private_receiver(source, globs):
    """Whether the receiver expression starts at a private SymPy function or class (not at a saved object
    whose variable name merely starts with an underscore)."""
    match = re.match(r"_[A-Za-z]\w*", source)
    if match is None:
        return False
    value = globs.get(match.group(0))
    return isinstance(value, (type, types.FunctionType, types.MethodType)) or match.group(0) not in globs


def private_results(src, globs):
    """The names that a statement assigns (and, of those, the ones it assigns the result of a private SymPy
    function to, with that function: namespace = _imp_namespace(e))."""
    try:
        tree = ast.parse(src, mode="exec")
    except SyntaxError:
        return set(), {}
    assigned, private = set(), {}
    for node in ast.walk(tree):
        targets = node.targets if isinstance(node, ast.Assign) else [node.target] if isinstance(node, (ast.AugAssign, ast.AnnAssign, ast.For)) else []
        names = [n.id for t in targets for n in ast.walk(t) if isinstance(n, ast.Name)]
        assigned.update(names)
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name):
            fn = node.value.func.id
            value = globs.get(fn)
            if (re.match(r"_[A-Za-z]", fn) and isinstance(value, types.FunctionType)
                    and (getattr(value, "__module__", None) or "").startswith("sympy.")):
                private.update({name: callable_origin(value) for name in names})
    return assigned, private


def undefined_predicate(source, globs):
    """Whether the receiver is a predicate made by Predicate(name) (SymPy UndefinedPredicate)."""
    from sympy.assumptions.assume import UndefinedPredicate
    try:
        return isinstance(eval(source, globs), UndefinedPredicate)
    except Exception:
        return False


def private_instance(source, globs):
    """Whether the receiver is a saved instance of a private SymPy class (P = _pure_key_dict())."""
    value = globs.get(source) if source.isidentifier() else None
    cls = type(value)
    if (value is None or isinstance(value, type) or not (cls.__module__ or "").startswith("sympy.")
            or re.match(r"_[A-Za-z]", cls.__name__) is None):
        return False
    # a public singleton of its module (global_parameters, TensorManager) is public
    module = sys.modules.get(cls.__module__)
    return not any(not name.startswith("_") and item is value for name, item in vars(module).items())


# public SymPy functions and methods that the paths opened by resolve_callee and the projections reach and
# that symjs does not have or that take Python callables
UNREPLAYED_CALLS = {
    "greedy": "sympy.strategies.tree.greedy: a rule composed from Python callables",
}


def replay_gap(record, call, globs, result):
    """Why a call that the corpus could record is not replayed through the public symjs API, or None."""
    from sympy.solvers.diophantine.diophantine import DiophantineSolutionSet
    if record["fn"] in UNREPLAYED_CALLS:
        return UNREPLAYED_CALLS[record["fn"]]
    callee = globs.get(call.func.id) if isinstance(call, ast.Call) and isinstance(call.func, ast.Name) else None
    if "resultOperations" in record:
        origin = callable_origin(callee)
        if "unsupportedArg" in record:
            return f"{origin}: an input the corpus does not serialize ({record['unsupportedArg']})"
        if any(isinstance(v, types.FunctionType) and v.__globals__ is globs for v in callee.__globals__.values()):
            return origin + ": implemented function requires its Python callback"
        return None
    try:
        operands = [eval(compile(ast.Expression(a), "<a>", "eval"), globs) for a in call.args]
    except Exception:
        operands = []
    if record["fn"] == "ordered" and (len(operands) > 1 or any(k.arg == "keys" for k in call.keywords)):
        return "sympy.core.sorting.ordered: key functions are Python callables"
    if "selfSrc" in record:
        try:
            receiver = eval(record["selfSrc"], globs)
        except Exception:
            return None
        if isinstance(receiver, DiophantineSolutionSet):
            return ("sympy.solvers.diophantine.diophantine.DiophantineSolutionSet: the corpus records the solution set "
                    "without its symbols and parameters")
        if type(receiver) in (set, frozenset, list, tuple, str, int, dict, defaultdict) and not record.get("synthetic"):
            kind = "dict" if isinstance(receiver, dict) else type(receiver).__name__
            return f"builtins.{kind}{record['fn']}: a method of a Python {kind}"
    if isinstance(result, (list, tuple)) and "DMP_Python(" in repr(result):
        return "builtins.list: the items print as SymPy's internal DMP representation"
    return None


PRODUCT_ORDER_DETAIL = "sympy.polys.orderings.ProductOrder: a product order whose components select exponents with Python callables"


def unserialized_detail(subject, error):
    """The omission detail of a call with an input that the corpus does not serialize."""
    if str(error) == "ProductOrder" and subject.endswith("ProductOrder.__call__"):
        return PRODUCT_ORDER_DETAIL
    return f"{subject}: an input the corpus does not serialize ({str(error) or type(error).__name__})"


def projection_omission(kind, result, position):
    """Why the projection of a call result is not replayed, or None."""
    name = "len" if kind == "iterated-length" else kind
    if kind == "next":
        if position is None:
            return "builtins.next: the position of the iterator is not known"
        return None
    if position != 0:
        return f"builtins.{name}: the iterator was advanced before the call"
    if kind == "sorted" and not (all(type(i) is str for i in result)
                                 or all(isinstance(i, (int, sympy.Integer)) and not isinstance(i, bool) for i in result)):
        return "builtins.sorted: Python ordering of items other than integers or strings"
    return None


def iterator_position(value, drawn):
    """The number of items drawn from a saved iterator (0 for a collection), or None when it is not known."""
    from collections.abc import Iterator
    if not isinstance(value, Iterator):
        return 0
    if id(value) in drawn and drawn[id(value)][0] is value:
        return drawn[id(value)][1]
    if inspect.isgenerator(value) and inspect.getgeneratorstate(value) == inspect.GEN_CREATED:
        return 0
    return None


def callable_origin(value):
    """module.qualname of a function or class, or of the type of a callable object."""
    if not isinstance(value, (type, types.FunctionType, types.BuiltinFunctionType, types.MethodType, functools.partial)):
        value = type(value)
    if isinstance(value, functools.partial):
        value = value.func
    module = getattr(value, "__module__", None) or "<dynamic>"
    return f"{module}.{getattr(value, '__qualname__', None) or getattr(value, '__name__', None) or type(value).__qualname__}"


module_public = functools.lru_cache(None)(subpackage_public)


# the modules of the corpus, whichever of them a run selects
CORPUS_MODULES = frozenset(MODULES)


def in_scope_module(module):
    return module in CORPUS_MODULES or any(module.startswith(m + ".") for m in CORPUS_MODULES)

# Private SymPy functions with a public symjs counterpart of the same signature and result: origin -> public name.
PRIVATE_COUNTERPARTS = {
    "sympy.combinatorics.permutations._af_rmul": "af_rmul",
    "sympy.combinatorics.permutations._af_parity": "af_parity",
    "sympy.combinatorics.permutations._af_invert": "af_invert",
    "sympy.combinatorics.permutations._af_pow": "af_pow",
    "sympy.combinatorics.permutations._af_commutes_with": "af_commutes_with",
}


def resolve_callee(fn, globs):
    """How a call by a name outside the top-level and module-level public names is recorded: {"fn": name} for
    a public function of the in-scope module that defines it, {"call": True} for a callable SymPy object, or
    the reason and detail of its omission."""
    from sympy.core.function import UndefinedFunction
    if fn == "print" and is_builtin(fn, globs):
        return {"reason": "not-exported-api", "detail": "builtins.print: the printed value is not the result of a call"}
    if fn not in globs or is_builtin(fn, globs):
        return {"reason": "not-exported-api", "detail": f"builtins.{fn}"}
    value = globs[fn]
    module = getattr(value, "__module__", None) or ""
    plain = isinstance(value, (type, types.FunctionType, types.BuiltinFunctionType, types.MethodType, functools.partial))
    if isinstance(value, UndefinedFunction) or not plain and (type(value).__module__ or "").startswith("sympy."):
        return {"call": True}
    if isinstance(value, types.FunctionType) and value.__globals__ is globs:
        return {"reason": "not-exported-api", "detail": "a Python function defined by the example"}
    if isinstance(value, type) and module in ("builtins", "__main__", ""):
        return {"reason": "not-exported-api", "detail": "a Python class defined by the example"}
    origin = callable_origin(value)
    if origin in PRIVATE_COUNTERPARTS:
        return {"fn": PRIVATE_COUNTERPARTS[origin]}
    name = getattr(value, "__name__", fn)
    if isinstance(value, types.MethodType) and module.startswith("sympy.") and name.startswith("_"):
        return {"reason": "private-api", "detail": origin}
    if isinstance(value, types.FunctionType) and not module:
        if name == "_lambdifygenerated":
            return {"reason": "not-exported-api", "detail": "<dynamic>._lambdifygenerated: a returned function that is "
                    "not the saved result of a public call"}
        return {"reason": "not-exported-api", "detail": "a Python function defined by the example"}
    if not module.startswith("sympy.") or not isinstance(value, (type, types.FunctionType)):
        return {"reason": "not-exported-api", "detail": origin}
    if "<locals>" in origin:
        return {"reason": "not-exported-api", "detail": origin + ": a returned function that is not the saved result "
                "of a public call"}
    if name.startswith("_"):
        return {"reason": "private-api", "detail": origin}
    if not in_scope_module(module):
        return {"reason": "not-exported-api", "detail": origin + ": outside the modules of the corpus"}
    if name in PUBLIC or name in module_public(module):
        return {"fn": name}
    return {"reason": "not-exported-api", "detail": origin}


def private_member_detail(record, globs):
    """Class.member of a private method or attribute, or of a member of a private class."""
    source = record.get("selfSrc", "")
    leading = re.match(r"_[A-Za-z]\w*", source)
    if leading is not None and isinstance(globs.get(leading.group(0)), (type, types.FunctionType, types.MethodType)):
        return callable_origin(globs[leading.group(0)])
    try:
        receiver = eval(source, globs)
    except Exception:
        return record["fn"]
    if isinstance(receiver, types.ModuleType):
        return receiver.__name__ + record["fn"]
    owner = receiver if isinstance(receiver, type) else type(receiver)
    return f"{owner.__module__}.{owner.__qualname__}{record['fn']}"


def expand_starred(call, globs):
    """The call with each *argument that is a tuple or list replaced by its items (X[0], X[1], ...)."""
    args = []
    for a in call.args:
        if not isinstance(a, ast.Starred):
            args.append(a)
            continue
        try:
            value = eval(compile(ast.Expression(a.value), "<starred>", "eval"), globs)
        except Exception:
            return call
        if not isinstance(value, (tuple, list)):
            return call
        args.extend(ast.Subscript(value=a.value, slice=ast.Constant(i), ctx=ast.Load()) for i in range(len(value)))
    return ast.fix_missing_locations(ast.Call(func=call.func, args=args, keywords=call.keywords))


# functions whose result is, or names, the class of a matrix argument
MATRIX_CLASS_FUNCTIONS = {"classof", "func_name"}


def serialize_call(record, call, globs, assumed, pre_args=None, printed=False):
    """Freeze a call's receiver, arguments and assumptions at the current state."""
    DUMMY_IDS.clear()
    name = record['fn']
    value = globs.get(name)
    if isinstance(value, sympy.Expr) and type(value).__module__ == "sympy.diffgeom.diffgeom" and callable(value):
        record['fn'] = '.__call__'
        record['selfSrc'] = name
    if "selfSrc" in record:
        receiver_src = record.pop("selfSrc")
        receiver = eval(receiver_src, globs)
        if record.pop("synthetic", False) and not is_sympy_operand(
                receiver, [eval(compile(ast.Expression(a), "<a>", "eval"), globs) for a in call.args]):
            raise PythonRuntime(PYTHON_MATH_DETAIL) if is_python_numeric(call, globs) else NotSympy()
        if printed and isinstance(receiver, types.ModuleType):
            raise PythonRuntime("the printed value of a call through a Python module object")
        record["self"] = ser_arg(ast.parse(receiver_src, mode="eval").body, globs) if callable(receiver) else ser(receiver)
    record["args"] = pre_args if pre_args is not None else [ser_arg(a, globs) for a in call.args]
    record["kwargs"] = {k.arg: ser_arg(k.value, globs) for k in call.keywords}
    if name in MATRIX_CLASS_FUNCTIONS and pre_args is None:
        # the result depends on the class of a matrix argument, which the matrix tree does not record otherwise
        for node, tree in zip(call.args, record["args"]):
            if tree.get("t") == "Matrix":
                tree["matrixClass"] = type(eval(compile(ast.Expression(node), "<a>", "eval"), globs)).__name__
    if assumed:
        record["assume"] = [ser(a) for a in assumed]


def assignment_bindings(src, globs, extra_public):
    """Capture one direct call before assignment execution, for consecutive displays.

    Nested/starred targets and multiple statements cannot be replayed by one
    optional result index. Unsupported inputs stay measurable, as for calls.
    """
    tree = ast.parse(src, mode="exec")
    if len(tree.body) != 1 or not isinstance(tree.body[0], ast.Assign):
        return {}
    assignment = tree.body[0]
    if len(assignment.targets) != 1 or not isinstance(assignment.value, ast.Call):
        return {}
    target, call = assignment.targets[0], assignment.value
    if isinstance(target, ast.Name):
        names = [target.id]
        unpacked = False
    elif isinstance(target, (ast.Tuple, ast.List)) and all(isinstance(t, ast.Name) for t in target.elts):
        names = [t.id for t in target.elts]
        unpacked = True
    else:
        return {}
    if len(set(names)) != len(names) or any(isinstance(a, ast.Starred) for a in call.args) or any(k.arg is None for k in call.keywords):
        return {}
    if isinstance(call.func, ast.Name):
        record = {"fn": call.func.id}
    elif isinstance(call.func, ast.Attribute):
        record = {"fn": "." + call.func.attr, "selfSrc": ast.unparse(call.func.value)}
    else:
        return {}
    if public_api_reason(record["fn"], globs, extra_public):
        return {}
    from sympy.assumptions import global_assumptions
    try:
        serialize_call(record, call, globs, list(global_assumptions))
    except Unsupported as err:
        record.pop("selfSrc", None)
        record["unsupportedArg"] = str(err)
    return {name: {**record, **({"pick": i} if unpacked else {})} for i, name in enumerate(names)}


# Inputs older corpora could not serialize, with the reason they recorded instead.
LEGACY_UNSUPPORTED = {"DMP": "DMP_Python", "JsLambda": "function", "Type": "type"}


def preserve_references(cases, baseline, refresh=False, omitted=()):
    """Keep established inputs when an expansion changes incidental reference state.

    Anonymous Dummy names contain a process-global counter, while their serialized
    index is the actual identity. One existing membership example uses an external
    random sampler. Neither is a reason to replace an established reference input.
    Older corpora omitted sparse storage metadata and Python number markers,
    recorded indexed bases as their label and iterators as lists, and could not
    serialize DMP, callable or type inputs. Match their original representation
    too, without changing any value they did record. Other changes or missing
    occurrences remain errors.
    """
    def canonical(value):
        if isinstance(value, list):
            return [canonical(v) for v in value]
        if isinstance(value, dict):
            result = {k: canonical(v) for k, v in value.items()}
            if result.get("t") == "Dummy" and re.fullmatch(r"Dummy_\d+", str(result.get("name", ""))):
                result["name"] = "anonymous:" + str(result["index"])
            # Dummy hashes can change a map built from a set's insertion order.
            # xreplace is simultaneous: its mapping order has no semantics.
            if result.get("fn") == ".xreplace":
                args = result.get("args", [])
                if len(args) == 1 and args[0].get("t") == "Dict":
                    args[0]["items"].sort(key=lambda pair: json.dumps(pair, sort_keys=True))
            # Preserve this fixture's original sampled real value. The operation,
            # set, result and all other input properties must still match.
            if (result.get("module"), result.get("src")) == ("sympy.stats.rv", "samp in N.pspace.domain.set"):
                args = result.get("args", [])
                if len(args) == 1 and args[0].get("t") == "Float":
                    args[0]["v"] = "recorded real sample"
            return result
        return value

    key = lambda c: json.dumps(c, sort_keys=True, ensure_ascii=False)

    def legacy_serialization(case):
        def tree(value):
            if isinstance(value, list):
                return [tree(v) for v in value]
            if isinstance(value, dict):
                kind = value.get("t")
                if kind in LEGACY_UNSUPPORTED:
                    raise Unsupported(LEGACY_UNSUPPORTED[kind])
                if kind == "Iterator":
                    return {"t": "Tuple", "items": tree(value["items"]), "list": True}
                if kind == "IndexedBase" and set(value) == {"t", "label"}:
                    return tree(value["label"])
                return {k: tree(v) for k, v in value.items()
                        if not (kind == "Matrix" and k == "sparse") and not (kind in ("Rational", "Float") and k == "py")}
            return value

        # Serialization stops at the first unsupported input, retaining only
        # previously completed fields. Reproduce precisely that legacy shape.
        inputs = ("self", "args", "kwargs", "assume")
        result = {k: v for k, v in case.items() if k not in inputs}
        try:
            for field in inputs:
                if field in case:
                    result[field] = tree(case[field])
        except Unsupported as err:
            if "unsupportedArg" not in case:
                result["unsupportedArg"] = str(err)
        return result

    available = defaultdict(list)
    for index, case in enumerate(baseline):
        available[key(canonical(case))].append(index)
    def take(indices):
        return indices.pop(0) if indices else None
    result, preserved, added = [], [], []
    for case in cases:
        match = take(available.get(key(canonical(case)), []))
        reason = "Preserve established anonymous Dummy names, simultaneous replacement-map order or the recorded external real sample."
        if match is None and not refresh:
            match = take(available.get(key(canonical(legacy_serialization(case))), []))
            reason = ("Preserve established inputs from before sparse-matrix metadata, Python number markers, IndexedBase, "
                      "iterator, callable, type and DMP serialization.")
        if match is not None:
            original = baseline[match]
            if case != original:
                preserved.append({"module": case["module"], "src": case["src"],
                                  "reason": reason})
            # Keep key order too: compatibility case hashes use JSON.stringify.
            result.append(original)
        else:
            result.append(case)
            added.append(case)
    if refresh:
        # The same example (module, source and occurrence) as the current extractor serializes it, or
        # dropped when the current extractor omits it with a recorded reason.
        pending = defaultdict(list)
        for index in sorted(i for indices in available.values() for i in indices):
            pending[(baseline[index]["module"], baseline[index]["src"])].append(index)
        replaced, remaining = {}, []
        for case in added:
            slots = pending.get((case["module"], case["src"]))
            if slots:
                replaced[slots.pop(0)] = case
            else:
                remaining.append(case)
        reasons = {(o["module"], o["src"]): o["reason"] for o in omitted}
        dropped = {i for slots in pending.values() for i in slots if (baseline[i]["module"], baseline[i]["src"]) in reasons}
        baseline = [replaced.get(i, c) for i, c in enumerate(baseline) if i not in dropped]
        added = remaining
    missing = Counter(key(c) for c in baseline) - Counter(key(c) for c in result)
    if missing:
        labels = sorted({f"{json.loads(k)['module']}: {json.loads(k)['src']}" for k in missing})
        raise ValueError(f"Expansion lost or changed {sum(missing.values())} baseline cases: " + "; ".join(labels))
    # Append new examples after the unchanged baseline. This keeps old corpus
    # diffs small and avoids interleaving additions from concurrent worktrees.
    return list(baseline) + added, preserved


def write_corpus(dst, corpus, categories):
    destination = Path(dst)
    manifest = destination / "index.json"
    previous = json.loads(manifest.read_text())["categories"] if manifest.exists() else {}
    extraction = corpus["extraction"]
    index = {"sympy": corpus["sympy"], "api": corpus["api"],
             "extraction": {k: v for k, v in extraction.items() if k not in ("omitted", "preservedReferences")},
             "caseOrder": [[name, sum(1 for _ in group)] for name, group in
                           groupby(corpus["cases"], key=lambda c: c["category"])],
             "categories": {}}
    for category in categories:
        cases = [c for c in corpus["cases"] if c["category"] == category]
        shards = write_shards(destination, category, cases)
        audit = {key: [r for r in extraction[key] if MODULES[r["module"]] == category]
                 for key in ("omitted", "preservedReferences") if key in extraction}
        audit_file = destination / f"{category}.audit.json"
        audit_file.write_text(json.dumps(audit, indent=1) + "\n")
        index["categories"][category] = {"cases": len(cases), "shards": shards, "auditFile": audit_file.name,
                                         "auditBytes": audit_file.stat().st_size}
    temporary = manifest.with_suffix(".tmp")
    temporary.write_text(json.dumps(index, indent=2) + "\n")
    temporary.replace(manifest)
    def files(summaries):
        return {name for entry in summaries.values()
                for name in [entry["auditFile"], *(shard["file"] for shard in entry["shards"])]}
    for obsolete in files(previous) - files(index["categories"]):
        (destination / obsolete).unlink(missing_ok=True)


def uncollected_doctests(mod, finder):
    """Docstring examples that DocTestFinder does not collect (functions replaced by a dispatch
    decorator, dispatcher classes, functions defined inside functions), parsed from the source so that
    every example with output in the module is extracted."""
    try:
        tree = ast.parse(inspect.getsource(mod))
    except (OSError, TypeError, SyntaxError):
        return []
    # a docstring counts as collected when its examples are (a generated docstring can differ in its text)
    collected = {(ex.source, ex.want) for t in finder.find(mod) for ex in t.examples}
    parser = doctest.DocTestParser()
    out = []
    for node in ast.walk(tree):
        if not isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        doc = ast.get_docstring(node) or ""
        examples = parser.get_examples(doc) if doc else []
        if not any(ex.want.strip() for ex in examples) or all((ex.source, ex.want) in collected for ex in examples):
            continue
        out.append(parser.get_doctest(doc, {}, f"{mod.__name__}.{node.name}", getattr(mod, "__file__", None), node.lineno))
    return out


def main(dst, baseline_path=None, refresh=False, only=()):
    selected = {c for item in only for c in item.split(",") if c}
    categories = selected or set(MODULES.values())
    if categories - set(MODULES.values()):
        raise ValueError(f"Unknown categories: {sorted(categories - set(MODULES.values()))}")
    index_path = Path(dst) / "index.json"
    if selected and index_path.exists() and set(json.loads(index_path.read_text())["categories"]) - selected:
        raise ValueError("Use a separate destination for a category extraction to retain the whole-corpus audit")
    if sympy.__version__ != "1.14.0":
        raise RuntimeError("The compatibility reference is pinned to SymPy 1.14.0")
    import random
    from sympy.plotting.backends.base_backend import unset_show
    unset_show()  # Rendering is outside the numeric-data compatibility scope.
    # SymPy's doctest runner prints in ASCII (pprint_use_unicode(False)); so do the corpus cases
    from sympy.printing.pretty.pretty_symbology import pretty_use_unicode
    pretty_use_unicode(False)
    random.seed(0)  # randMatrix and friends: keep the corpus reproducible
    warnings.filterwarnings("ignore")
    signal.signal(signal.SIGALRM, _alarm)
    finder = doctest.DocTestFinder(exclude_empty=True)
    cases = []
    skipped = {}
    extraction = {"examined": 0, "reasons": {}, "omitted": []}
    def omit(reason, modname, ex, detail=None):
        extraction["reasons"][reason] = extraction["reasons"].get(reason, 0) + 1
        if ex.want.strip():
            extraction["omitted"].append({"module": modname, "src": ex.source.strip(), "reason": reason}
                                         | ({"detail": detail} if detail else {}))
    derive = Deriver(sys.modules[__name__], cases, extraction)
    def doctests():
        # The examples DocTestFinder misses run after every collected one: SymPy's doctests do not run
        # them, and some change global state (AssocOpDispatcher registers an Add handler).
        uncollected = []
        for modname, category in MODULES.items():
            if category not in categories:
                continue
            if ONLY and not any(modname.startswith(m) for m in ONLY):
                continue
            try:
                mod = importlib.import_module(modname)
            except Exception:
                continue
            yield modname, category, mod, finder.find(mod)
            uncollected.append((modname, category, mod, uncollected_doctests(mod, finder)))
        yield from (item for item in uncollected if item[3])
    for modname, category, mod, tests in doctests():
        extra_public = subpackage_public(modname)
        for test in tests:
            # randomized algorithms (Schreier-Sims, random group elements) give reproducible receivers
            random.seed(0)
            sympy.core.random.seed(0)
            globs = {}
            exec("from sympy import *", globs)
            # the interactive session of a docstring: `_` is the last displayed value, found after the globals
            session = globs["__builtins__"] = dict(vars(builtins))
            displayed = None
            failed_setup = None
            bindings = {}
            # the saved results of private functions: name -> the function
            private_saved = {}
            # iterators that consecutive next(saved) examples drew from: id -> (iterator, items drawn)
            drawn = {}
            for ex in derive.examples(test, modname, globs, extra_public):
                if hasattr(ex, "redisplay"):
                    # the value `_` reads after a display that was recorded part by part
                    displayed = ex.redisplay
                    continue
                extraction["examined"] += 1
                if displayed is not None and not getattr(ex, "continued", False):
                    # the value the previous example displayed, once that example is serialized
                    session["_"] = displayed
                    displayed = None
                src = ex.source.strip()
                if getattr(ex, "omission", None):
                    bindings = {}
                    omit(*ex.omission[:1], modname, ex, ex.omission[1])
                    continue
                if modname == "sympy.categories.diagram_drawing" and test.name.endswith("preview_diagram"):
                    omit("external-TeX-rendering", modname, ex)
                    continue
                if modname.startswith("sympy.plotting") and re.search(r"\b(plot|plot3d|plot_parametric|plot_contour|plot_implicit|plot3d_parametric_line|plot3d_parametric_surface|PlotGrid)\s*\(", src):
                    bindings = {}
                    omit("rendering-backend-construction", modname, ex, RENDERING_DETAIL)
                    continue
                if modname.startswith("sympy.plotting") and ("Plot object containing:" in ex.want or "PlotGrid object containing:" in ex.want or re.search(r"\.(show|save)\(", src)):
                    bindings = {}
                    omit("rendering-backend-object", modname, ex, RENDERING_DETAIL)
                    continue
                if ex.options.get(doctest.SKIP):
                    bindings = {}
                    omit("upstream-skip", modname, ex, SKIP_DETAIL)
                    # SymPy does not run these either (random or illustrative output)
                    continue
                if re.fullmatch(r"[\w.]+\(\.\.\.\)", ex.want.strip()):
                    bindings = {}
                    omit("illustrative-output", modname, ex, ELIDED_DETAIL)
                    # only the class of the result is shown (random output elided with ELLIPSIS)
                    continue
                # a setup statement or a measured expression that a display was split into
                statement = getattr(ex, "statement", None)
                try:
                    if statement is not None:
                        raise SyntaxError
                    tree = getattr(ex, "tree", None) or ast.parse(src, mode="eval")
                except SyntaxError:
                    bindings = {}
                    omit("statement-or-setup", modname, ex, getattr(ex, "detail", None))
                    assigned, private = private_results(statement or src, globs)
                    private_saved = {k: v for k, v in private_saved.items() if k not in assigned} | private
                    # statements (assignments, imports): just execute
                    try:
                        signal.alarm(ALARM_SECONDS)
                        try:
                            bindings = assignment_bindings(statement or src, globs, extra_public)
                        except Exception:
                            # An unserializable setup still has to execute.
                            bindings = {}
                        signal.alarm(ALARM_SECONDS)
                        displayed = run_statement(statement or src, globs)
                        ex.executed = True
                    except (Exception, Timeout) as err:
                        bindings = {}
                        failed_setup = failed_setup or f"{type(err).__name__}: {' '.join(str(err).split(' (/')[0].split())}"[:120]
                    finally:
                        signal.alarm(0)
                    continue
                call = tree.body
                # print(repr(f(...))), print(str(G)): the call or the saved result, compared by that text
                post = None
                projected = printed_projection(call, globs) if TEXT_OUTPUT and ex.want.strip() else None
                # print(str(name)) after in-place operations on the name: the call that produced it, then the operations
                detached = None
                if projected and isinstance(projected[0], ast.Name) and projected[0].id not in bindings:
                    detached = derive.record_of(projected[0].id)
                    if detached is not None and not detached.get("resultOperations"):
                        detached = None
                if projected and (isinstance(projected[0], ast.Call) or projected[0].id in bindings or detached is not None):
                    call, post = projected
                    tree = ast.Expression(call)
                # print(G) of a name saved from a call: the printed text of the saved result
                printed_name = (TEXT_OUTPUT and modname not in VALUE_EXAMPLE_MODULES and isinstance(call, ast.Call) and isinstance(call.func, ast.Name) and call.func.id == "print"
                                and len(call.args) == 1 and not call.keywords and isinstance(call.args[0], ast.Name)
                                and call.args[0].id in bindings and ex.want.strip())
                if printed_name:
                    call = call.args[0]
                    tree = ast.Expression(call)
                # list(f(x)), len(saved), next(saved): the projected call (the whole expression is evaluated)
                projection = None if printed_name else builtin_projection(call, globs)
                if projection is not None:
                    call = projection[1]
                if projection is None or projection[0] != "next" or not isinstance(call, ast.Name):
                    drawn.clear()
                bound = bindings.get(call.id) if isinstance(call, ast.Name) and ex.want.strip() else None
                if detached is not None:
                    bound = detached
                if modname in TUPLE_ASSIGNMENT_MODULES and isinstance(call, ast.Tuple) and ex.want.strip():
                    saved = [bindings.get(n.id) if isinstance(n, ast.Name) else None for n in call.elts]
                    if saved and all(r is not None and r.get("pick") == i for i, r in enumerate(saved)):
                        records = [{k: v for k, v in r.items() if k != "pick"} for r in saved]
                        if all(r == records[0] for r in records) and len(saved) == len(bindings):
                            bound = records[0]
                # f(2) of f = lambdify(x, x**2), rl(z + 3) of rl = rewriterule(...): the saved public call, then the call
                # of the Python function it returned
                producer = None
                if (bound is None and isinstance(call, ast.Call) and isinstance(call.func, ast.Name)
                        and "pick" not in bindings.get(call.func.id, {"pick": 0})
                        and isinstance(globs.get(call.func.id), types.FunctionType)
                        and not any(isinstance(a, ast.Starred) for a in call.args)):
                    producer = bindings[call.func.id]
                if bound is None and producer is None:
                    bindings = {}
                    # a name bound earlier, with the record of its call
                    bound = getattr(ex, "bound", None)
                if getattr(ex, "measured", None) is not None:
                    call = ex.measured
                if modname in VALUE_EXAMPLE_MODULES and projection is None:
                    record = value_example(call, globs)
                    if record is not None:
                        record.update({"category": category, "module": modname, "src": src})
                        cases.append(record)
                        continue
                record = dict(bound) if bound is not None else None
                # print(f(...)): the printed text of the inner call is the expected output
                printed = (TEXT_OUTPUT and projection is None and isinstance(call, ast.Call) and isinstance(call.func, ast.Name) and call.func.id == "print"
                           and len(call.args) == 1 and not call.keywords and isinstance(call.args[0], ast.Call))
                if printed:
                    call = call.args[0]
                    tree = ast.Expression(call)
                # print(a * b), print(m.rank): the printed text of an operator, attribute or subscript expression
                printed_value = (TEXT_OUTPUT and projection is None and bound is None and not printed
                                 and isinstance(call, ast.Call) and isinstance(call.func, ast.Name)
                                 and call.func.id == "print" and is_builtin("print", globs) and len(call.args) == 1
                                 and not call.keywords and synthetic_call(call.args[0]) is not None)
                if printed_value:
                    call = call.args[0]
                    tree = ast.Expression(call)
                # '%.0e' % f(...): the call, its value formatted like Python (the whole expression is evaluated)
                py_format = None
                if (TEXT_OUTPUT and isinstance(call, ast.BinOp) and isinstance(call.op, ast.Mod)
                        and isinstance(call.left, ast.Constant) and isinstance(call.left.value, str)
                        and PY_NUMBER_FORMAT.fullmatch(call.left.value) and isinstance(call.right, ast.Call)):
                    py_format = call.left.value
                    call = call.right
                printed = printed or bool(printed_name)
                # sympy.srepr(...): a public function called through the module is that function
                if (call is tree.body and isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute)
                        and isinstance(call.func.value, ast.Name) and globs.get(call.func.value.id) is sympy
                        and call.func.attr in PUBLIC and globs.get(call.func.attr) is getattr(sympy, call.func.attr, None)):
                    call = ast.fix_missing_locations(ast.Call(func=ast.Name(id=call.func.attr, ctx=ast.Load()),
                                                              args=call.args, keywords=call.keywords))
                    tree = ast.Expression(call)
                # a computed callable applied to unpacked arguments (R.root_lambdas[0](*X)): the arguments one by one
                if (bound is None and projection is None and isinstance(call, ast.Call)
                        and not isinstance(call.func, (ast.Name, ast.Attribute))):
                    call = expand_starred(call, globs)
                    tree = ast.Expression(call)
                if isinstance(call, ast.Call) and not any(isinstance(a, ast.Starred) for a in call.args):
                    if isinstance(call.func, ast.Name):
                        record = {"fn": call.func.id}
                    elif isinstance(call.func, ast.Attribute):
                        record = {"fn": "." + call.func.attr, "selfSrc": ast.unparse(call.func.value)}
                if record is None and not printed:
                    syn = synthetic_call(call)
                    if syn is not None:
                        name, receiver, arg_nodes = syn
                        record = {"fn": "." + name, "selfSrc": ast.unparse(receiver), "synthetic": True}
                        call = ast.Call(func=ast.Attribute(value=receiver, attr=name, ctx=ast.Load()), args=arg_nodes, keywords=[])
                printed = printed or printed_value
                position = 0
                if projection is not None and isinstance(projection[1], ast.Name):
                    position = iterator_position(globs.get(projection[1].id), drawn)
                from sympy.assumptions import global_assumptions as _ga
                assumed = list(_ga)
                raises = None
                # the in-place functions of sympy.polys.matrices.dense (ddm_iadd, ddm_idet, ...) mutate their
                # arguments: these are serialized as they are before the call
                pre_args = None
                if bound is None and record is not None and (record["fn"].startswith("ddm_i") or record["fn"] in MUTATING_FUNCTIONS):
                    try:
                        pre_args = [ser_arg(a, globs) for a in call.args]
                    except Exception:
                        pre_args = None
                try:
                    signal.alarm(ALARM_SECONDS)
                    _out = io.StringIO()
                    with contextlib.redirect_stdout(_out):
                        result = eval(compile(tree, "<doctest>", "eval"), globs)
                    ex.executed = True
                except Timeout:
                    bindings = {}
                    omit("reference-timeout", modname, ex, f"the example does not finish in {ALARM_SECONDS} seconds")
                    continue
                except Exception as err:
                    bindings = {}
                    raises, detail = documented_exception(ex, err)
                    if raises is None:
                        if isinstance(err, NameError) and failed_setup:
                            detail = f"an earlier statement of the docstring fails in the reference ({failed_setup})"
                        omit("reference-exception", modname, ex, detail)
                        continue
                    result = None
                    inner = raising_operand(call, globs, type(err))
                    if inner is not None:
                        # the documented exception comes from an operand: that call is the one that raises
                        call, record, printed = inner, None, False
                        if isinstance(call.func, ast.Name):
                            record = {"fn": call.func.id}
                        elif isinstance(call.func, ast.Attribute):
                            record = {"fn": "." + call.func.attr, "selfSrc": ast.unparse(call.func.value)}
                finally:
                    signal.alarm(0)
                if result is not None and not printed and post is None:
                    displayed = result
                if raises is None and ex.exc_msg is not None:
                    omit("reference-did-not-raise", modname, ex, DID_NOT_RAISE_DETAIL)
                    continue
                if projection is not None and isinstance(projection[1], ast.Name):
                    operand = globs.get(projection[1].id)
                    drawn[id(operand)] = (operand, position + 1 if projection[0] == "next" and position is not None else None)
                    if record is None:
                        omit("not-exported-api", modname, ex, projection_name(projection)
                             + ": the operand is a saved object, not the result of a call")
                        continue
                if projection is not None and record is None:
                    omit("not-exported-api", modname, ex, projection_name(projection)
                         + ": the operand is a Python expression, not the result of a call")
                    continue
                # a projected result that shows Python behaviour (an iterator reusing its list)
                problem = ex.check(result) if raises is None and getattr(ex, "check", None) else None
                if problem:
                    omit("non-call-expression", modname, ex, problem)
                    continue
                # text output: a printed call, a printing function (pprint, print_tree, ...) or a call returning a str
                text = None
                if TEXT_OUTPUT and raises is None and post is None and record is not None and record["fn"] not in ("str", "repr"):
                    if py_format is not None:
                        text = result
                        record["pyFormat"] = py_format
                    elif printed:
                        text = str(result)
                    elif result is None and _out.getvalue() and ("print" in record["fn"] or record["fn"] == "textplot"):
                        text = _out.getvalue()[:-1] if _out.getvalue().endswith("\n") else _out.getvalue()
                    elif isinstance(result, str):
                        text = result
                    elif (type(result).__module__ or "").startswith("sympy.printing.") and not isinstance(result, Basic):
                        # a printing object (TableForm): the doctest shows its str
                        text = str(result)
                if text is None and (record is None or raises is None and (printed or "print" in record["fn"] or record["fn"] in ("str", "srepr", "latex", "repr"))):
                    if record is not None:
                        omit("printing-expression", modname, ex, DETACHED_OBJECT_DETAIL if projected else PRINTED_VALUE_DETAIL)
                        continue
                    omit("non-call-expression", modname, ex, derive.detail(ex))
                    continue
                outside = python_statement_detail(record, call, globs, result, bool(ex.want.strip())) if raises is None and bound is None else None
                if outside is not None:
                    omit(outside[0], modname, ex, outside[1])
                    continue
                fn = record["fn"]
                # only the public API: top-level sympy names and public methods
                reason = public_api_reason(fn, globs, extra_public) if bound is None else None
                detail = None
                # the wording of an omission on the paths that only resolve_callee and the projections open
                subject = projection_name(projection) if projection is not None else "builtins.print" if printed_value else None
                if reason in ("not-exported-api", "private-api") and not fn.startswith("."):
                    resolved = resolve_callee(fn, globs)
                    if producer is not None and not resolved.get("call"):
                        subject = callable_origin(globs[fn])
                        if projection is not None and projection[0] == "next":
                            reason, detail = "not-exported-api", subject + ": next() of the result of a returned function"
                        else:
                            try:
                                step = {"fn": ".__call__", "args": [ser_arg(a, globs) for a in call.args],
                                        "kwargs": {k.arg: ser_arg(k.value, globs) for k in call.keywords}}
                                record = bound = {**producer, "resultOperations": [step]}
                                reason = None
                            except Exception as e:
                                reason = "not-exported-api"
                                detail = unserialized_detail(subject, e)
                    elif "fn" in resolved:
                        # a public function of another in-scope module (dispersion in the polytools examples)
                        record["fn"] = resolved["fn"]
                        subject = subject or callable_origin(globs[fn])
                        reason = None
                    elif resolved.get("call"):
                        # a saved callable SymPy object (f = Function('f'); f(x))
                        record = {"fn": ".__call__", "selfSrc": fn}
                        subject = subject or callable_origin(globs[fn]) + ".__call__"
                        reason = None
                    else:
                        reason, detail = resolved["reason"], resolved["detail"]
                elif reason == "private-api":
                    detail = private_member_detail(record, globs)
                if reason is None and bound is None and private_receiver(record.get("selfSrc", ""), globs):
                    # a method of a private class (_TensorDataLazyEvaluator.parse_data) or of a private call's result
                    reason = "private-api"
                    detail = private_member_detail(record, globs)
                if reason is None and bound is None and private_instance(record.get("selfSrc", ""), globs):
                    # a method or item of a saved instance of a private class (P = _pure_key_dict(); P[y])
                    reason = "private-api"
                    detail = private_member_detail(record, globs)
                saved = re.match(r"\w+", record.get("selfSrc", ""))
                if reason is None and bound is None and saved is not None and saved.group(0) in private_saved:
                    # a method or item of the saved result of a private function
                    reason = "private-api"
                    detail = private_saved[saved.group(0)] + ": its result"
                if reason is None and subject is None and re.match(r"_[A-Za-z]", record.get("selfSrc", "")):
                    subject = private_member_detail(record, globs)
                if reason is None and projection is not None:
                    detail = projection_omission(projection[0], result, position)
                    if detail is not None:
                        reason = "not-exported-api"
                if reason is None and subject is not None:
                    # a call that shows no output (seed(1)) is setup
                    stateful = derive.stateful(record, call) if ex.want.strip() and raises is None else None
                    if stateful is not None:
                        record = bound = stateful
                    else:
                        detail = replay_gap(record, call, globs, result) if ex.want.strip() else subject + ": no output"
                    if detail is not None:
                        reason = "not-exported-api"
                if reason == "python-runtime-api":
                    omit(reason, modname, ex, PYTHON_MATH_DETAIL)
                    continue
                if reason:
                    omit(reason, modname, ex, detail)
                    continue
                if raises is not None and record.get("fn") == ".register" and undefined_predicate(record.get("selfSrc", ""), globs):
                    omit("design-difference", modname, ex, UNDEFINED_PREDICATE_DETAIL)
                    continue
                if raises is not None and (detail := python_raise_detail(record, call, globs)):
                    omit("python-runtime-api", modname, ex, detail)
                    continue
                try:
                    if bound is None:
                        serialize_call(record, call, globs, assumed, pre_args, printed)
                    elif "unsupportedArg" in record:
                        skipped[record["unsupportedArg"]] = skipped.get(record["unsupportedArg"], 0) + 1
                except (PythonRuntime, NotSympy) as e:
                    if subject is not None:
                        omit("not-exported-api", modname, ex, subject + ": the operand is a Python value, not a SymPy object")
                    elif isinstance(e, PythonRuntime):
                        omit("python-runtime-api", modname, ex, str(e))
                    else:
                        detail = derive.not_sympy(ex)
                        if detail is not None:
                            omit("non-call-expression", modname, ex, detail)
                    continue
                except Unsupported as e:
                    if subject is not None:
                        omit("not-exported-api", modname, ex, unserialized_detail(subject, e))
                        continue
                    if str(e).endswith(ABSTRACT_DETAIL):
                        omit("design-difference", modname, ex, str(e))
                        continue
                    # keep the case (it counts as a failure) so the rate is not inflated
                    skipped[str(e)] = skipped.get(str(e), 0) + 1
                    record.pop("selfSrc", None)
                    record["unsupportedArg"] = str(e)
                except Exception as error:
                    if raises is not None:
                        omit("reference-exception", modname, ex, OPERAND_RAISES_DETAIL)
                    elif subject is not None:
                        omit("not-exported-api", modname, ex,
                             f"{subject}: an input the corpus does not serialize ({type(error).__name__})")
                    else:
                        omit("serialization-error", modname, ex, f"{type(error).__name__} while serializing the inputs of the call")
                    continue
                in_place = raises is None and bound is None and text is None and not printed and not record.get("synthetic")
                after = receiver_after(call, globs, result) if in_place else None
                if after is not None:
                    record["selfAfter"] = after
                if post is not None and raises is None:
                    record.update({"category": category, "module": modname, "src": src, "post": post,
                                   "expected": (repr if post == "repr" else str)(result)})
                    cases.append(record)
                    continue
                if raises is not None:
                    # an example whose documented output is a traceback: the case is that the call raises
                    # (next(it) of an exhausted iterator: drawing the item at that position raises)
                    if projection is not None and projection[0] == "next":
                        record["iteratorItem"] = position
                    record.update({"category": category, "module": modname, "src": src, "expected": "None", "raises": raises})
                    cases.append(record)
                    continue
                if projection is not None and projection[0] == "next":
                    record["iteratorItem"] = position
                elif projection is not None:
                    record["post"] = projection[0]
                from sympy.polys.monomials import Monomial as _Monomial
                if text is not None:
                    # compared as text (whitespace-normalized where the doctest says NORMALIZE_WHITESPACE)
                    record["text"] = True
                    if ex.options.get(doctest.NORMALIZE_WHITESPACE):
                        record["ws"] = True
                    record.update({"category": category, "module": modname, "src": src, "expected": text.rstrip("\n"),
                                   **getattr(ex, "fields", {})})
                    cases.append(record)
                    continue
                if isinstance(result, (MatrixBase, NDimArray)):
                    # matrices and (mutable) N-dimensional arrays print their entries
                    expected = str(result)
                elif isinstance(result, tuple) and any(isinstance(i, _Monomial) for i in result):
                    # a Monomial's repr is its address; its str is x**2*y**0
                    expected = "(" + ", ".join(str(i) for i in result) + ")"
                elif isinstance(result, (Basic, list, tuple, dict, set, int, float, bool)) or result is None:
                    expected = str(result)
                elif (type(result).__module__ or "").startswith("sympy.combinatorics.") and " object at 0x" not in str(result):
                    # free and finitely presented group objects (words, groups, coset tables): compared by str()
                    expected = str(result)
                elif ((type(result).__module__ or "").startswith(("sympy.polys", "sympy.matrices", "sympy.external", "sympy.holonomic"))
                        or type(result).__name__ in ("mpq", "mpz")):
                    # polynomial-ring elements (PolyElement prints as x**2 + 1/2*y), domains (QQ<sqrt(2)>, GF(5)),
                    # DomainMatrix/DDM/SDM, DMP, ANP, ground elements (MPQ(1,2)), holonomic functions and
                    # operators: compared by str()
                    expected = str(result)
                elif printed_result_type(result):
                    if detail := unverifiable_class_result(record, result):
                        omit("unsupported-result-type", modname, ex, detail)
                        continue
                    # a NumPy array of symbols is compared as its nested list: symjs has no NumPy arrays
                    expected = str(result.tolist() if type(result).__name__ == "ndarray" else result)
                elif subject is not None:
                    omit("not-exported-api", modname, ex,
                         f"{subject}: the result is a {type(result).__name__}, which the corpus does not compare")
                    continue
                else:
                    omit("unsupported-result-type", modname, ex, f"{type(result).__module__}.{type(result).__qualname__}")
                    continue
                if re.search(r"<[^<>\n]*\bat 0x[0-9a-fA-F]+>", expected) and (operator_display(result) or "").split() == ex.want.split():
                    expected = operator_display(result)
                if re.search(r"<[^<>\n]*\bat 0x[0-9a-fA-F]+>", expected):
                    # Object identities are process-local, not mathematical
                    # reference values (for example hypergeometric operators).
                    if subject is not None:
                        omit("not-exported-api", modname, ex, subject + ": the result prints a Python object identity")
                    else:
                        omit("unstable-result-representation", modname, ex, address_detail(result))
                    continue
                # Multiline str() output is still a result: matrices nested in
                # lists/tuples and module homomorphisms must remain measurable.
                record.update({"category": category, "module": modname, "src": src, "expected": expected,
                               **getattr(ex, "fields", {})})
                cases.append(record)
    if baseline_path is not None:
        directory = Path(baseline_path)
        baseline = json.loads(((directory / "index.json") if directory.is_dir() else directory).read_text())
        if baseline["sympy"] != sympy.__version__:
            raise ValueError("Baseline SymPy version differs from the pinned reference")
        previous = (read_doctest_cases(directory, baseline, selected or baseline["categories"]) if directory.is_dir() else
                    [c for c in baseline["cases"] if not selected or c["category"] in selected])
        cases, extraction["preservedReferences"] = preserve_references(cases, previous, refresh, extraction["omitted"])
    api = [a for a in api_inventory() if not selected or a["category"] in selected]
    write_corpus(dst, {"sympy": sympy.__version__, "api": api, "cases": cases, "extraction": extraction},
                 sorted(categories | {a["category"] for a in api}))
    by_cat = {}
    for c in cases:
        by_cat[c["category"]] = by_cat.get(c["category"], 0) + 1
    print(f"TOTAL {len(cases)} cases", by_cat, file=sys.stderr)
    print("skipped (unsupported arg types):", dict(sorted(skipped.items(), key=lambda kv: -kv[1])[:15]), file=sys.stderr)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination")
    parser.add_argument("--baseline", help="Preserve every existing case while expanding this corpus")
    parser.add_argument("--refresh", action="store_true",
                        help="With --baseline, replace an example whose inputs the current extractor serializes differently")
    parser.add_argument("--only", action="append", default=[], help="Extract selected categories to a separate directory")
    args = parser.parse_args()
    main(args.destination, args.baseline, args.refresh, args.only)
