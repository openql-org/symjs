# SymPy agreement of generated corpus tests (`bun run corpus:report`)

Generated from the `*.corpus.test.ts` files; do not edit.
Rate = cases that give SymPy's result / all cases; Exact rate = cases printed as SymPy prints them / all cases.
Exact: the same `str()` output. Equivalent: a mathematically equal result in another form (listed in [compat-equivalent-cases.md](compat-equivalent-cases.md)).
Fails: translated, the result differs. Todo: not translated yet.

## Doctests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| abc | 0.00% | 0.00% | 0 | 0 | 0 | 3 | 0 |
| algebras | 98.44% | 98.44% | 63 | 0 | 0 | 1 | 0 |
| assumptions | 92.27% | 92.27% | 203 | 0 | 0 | 17 | 0 |
| calculus | 100.00% | 100.00% | 123 | 0 | 0 | 0 | 0 |
| categories | 80.00% | 80.00% | 44 | 0 | 0 | 11 | 0 |
| codegen | 88.89% | 88.89% | 16 | 0 | 0 | 2 | 0 |
| combinatorics | 93.07% | 92.90% | 563 | 1 | 3 | 39 | 0 |
| concrete | 100.00% | 98.25% | 168 | 3 | 0 | 0 | 0 |
| core | 90.05% | 90.05% | 914 | 0 | 0 | 101 | 0 |
| crypto | 97.50% | 97.50% | 78 | 0 | 0 | 2 | 0 |
| diffgeom | 93.88% | 91.84% | 90 | 2 | 0 | 6 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 98.71% | 98.22% | 993 | 5 | 0 | 13 | 0 |
| geometry | 97.93% | 97.74% | 519 | 1 | 0 | 11 | 0 |
| holonomic | 94.74% | 94.74% | 36 | 0 | 0 | 2 | 0 |
| integrals | 95.48% | 94.97% | 189 | 1 | 0 | 9 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 92.38% | 92.38% | 194 | 0 | 0 | 16 | 0 |
| matrices | 94.42% | 94.42% | 1033 | 0 | 0 | 61 | 0 |
| ntheory | 94.83% | 94.83% | 220 | 0 | 0 | 12 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 93.47% | 93.41% | 1546 | 1 | 0 | 108 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 86.73% | 86.73% | 98 | 0 | 0 | 15 | 0 |
| sets | 90.86% | 90.86% | 159 | 0 | 0 | 16 | 0 |
| simplify | 95.11% | 95.11% | 292 | 0 | 0 | 15 | 0 |
| solvers | 90.49% | 90.04% | 407 | 2 | 0 | 43 | 0 |
| stats | 97.55% | 95.55% | 429 | 9 | 1 | 10 | 0 |
| strategies | 37.50% | 37.50% | 3 | 0 | 0 | 5 | 0 |
| tensor | 91.81% | 91.81% | 258 | 0 | 0 | 23 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 80.39% | 79.41% | 81 | 1 | 0 | 20 | 0 |
| vector | 84.34% | 84.34% | 140 | 0 | 0 | 26 | 0 |
| **all** | **93.68%** | **93.38%** | 9045 | 29 | 4 | 608 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.50% | 98.50% | 131 | 0 | 0 | 2 | 0 |
| assumptions | 99.15% | 99.06% | 2224 | 2 | 6 | 13 | 0 |
| calculus | 96.19% | 96.00% | 504 | 1 | 3 | 17 | 0 |
| categories | 72.37% | 72.37% | 241 | 0 | 5 | 87 | 0 |
| codegen | 97.18% | 91.55% | 65 | 4 | 0 | 2 | 0 |
| combinatorics | 93.31% | 93.31% | 2049 | 0 | 1 | 146 | 0 |
| concrete | 97.65% | 91.57% | 858 | 57 | 8 | 14 | 0 |
| core | 94.00% | 92.41% | 8628 | 149 | 37 | 523 | 0 |
| crypto | 99.82% | 99.82% | 5058 | 0 | 1 | 8 | 0 |
| diffgeom | 91.43% | 88.57% | 186 | 6 | 0 | 18 | 0 |
| discrete | 100.00% | 99.48% | 191 | 1 | 0 | 0 | 0 |
| functions | 97.99% | 81.83% | 8714 | 1721 | 21 | 193 | 0 |
| geometry | 95.01% | 94.46% | 1041 | 6 | 3 | 52 | 0 |
| holonomic | 90.00% | 90.00% | 171 | 0 | 0 | 19 | 0 |
| integrals | 95.72% | 90.59% | 1290 | 73 | 3 | 58 | 0 |
| liealgebras | 94.62% | 93.55% | 87 | 1 | 0 | 5 | 0 |
| logic | 98.76% | 98.74% | 7512 | 2 | 0 | 94 | 0 |
| matrices | 93.11% | 92.64% | 4718 | 24 | 38 | 313 | 0 |
| ntheory | 99.94% | 99.94% | 45139 | 0 | 8 | 21 | 0 |
| parsing | 96.89% | 89.63% | 778 | 63 | 12 | 15 | 0 |
| plotting | 71.43% | 71.43% | 35 | 0 | 0 | 14 | 0 |
| polys | 91.83% | 91.13% | 11076 | 85 | 190 | 803 | 0 |
| printing | 96.79% | 96.74% | 2077 | 1 | 3 | 66 | 0 |
| series | 97.49% | 96.00% | 1607 | 25 | 7 | 35 | 0 |
| sets | 89.45% | 89.34% | 1660 | 2 | 22 | 174 | 0 |
| simplify | 95.61% | 93.25% | 1422 | 36 | 0 | 67 | 0 |
| solvers | 94.17% | 92.49% | 4271 | 78 | 39 | 230 | 0 |
| stats | 97.98% | 96.64% | 1957 | 27 | 1 | 40 | 0 |
| strategies | 100.00% | 100.00% | 7 | 0 | 0 | 0 | 0 |
| tensor | 92.06% | 92.06% | 1798 | 0 | 15 | 140 | 0 |
| unify | 68.75% | 68.75% | 11 | 0 | 4 | 1 | 0 |
| utilities | 85.79% | 84.89% | 472 | 5 | 9 | 70 | 0 |
| vector | 90.06% | 90.06% | 625 | 0 | 3 | 66 | 0 |
| **all** | **96.95%** | **95.02%** | 116603 | 2369 | 439 | 3306 | 0 |

## Unit-test extraction by source site

A site is an assertion in SymPy's test source, counted once however often a loop runs it. Omitted: every record of the site is an omission (a site with several reasons counts under each).

| Sites | Count |
| --- | ---: |
| in the test source | 65220 |
| with extracted cases | 46703 |
| omitted | 17060 |

| Omission reason | Sites |
| --- | ---: |
| not-exported-api | 4813 |
| unserializable-input | 2400 |
| unsupported-assertion | 2102 |
| marked-slow | 1962 |
| private-api | 1325 |
| python-runtime-api | 1231 |
| optional-dependency | 923 |
| non-call-expression | 723 |
| marked-xfail | 547 |
| stateful-iterator-input | 482 |
| test-timeout | 140 |
| not-executed | 136 |
| test-utility | 114 |
| non-boolean-assertion | 44 |
| serialization-error | 38 |
| unstable-result-representation | 36 |
| upstream-skip | 24 |
| marked-skip | 19 |
| unsupported-raises | 16 |
| marked-tooslow | 9 |
| deprecated-api | 4 |
| reference-assertion-failed | 2 |
| test-exception:TypeError | 2 |
| reference-exception | 1 |
| test-exception:RecursionError | 1 |
