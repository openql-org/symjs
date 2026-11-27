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
| diffgeom | 76.53% | 75.51% | 74 | 1 | 0 | 23 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 98.71% | 98.22% | 993 | 5 | 0 | 13 | 0 |
| geometry | 97.93% | 97.74% | 519 | 1 | 0 | 11 | 0 |
| holonomic | 97.37% | 97.37% | 37 | 0 | 0 | 1 | 0 |
| integrals | 95.48% | 94.97% | 189 | 1 | 0 | 9 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 92.38% | 92.38% | 194 | 0 | 0 | 16 | 0 |
| matrices | 94.97% | 94.97% | 1039 | 0 | 0 | 55 | 0 |
| ntheory | 98.71% | 98.71% | 229 | 0 | 0 | 3 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 94.08% | 94.02% | 1556 | 1 | 0 | 98 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 90.27% | 90.27% | 102 | 0 | 0 | 11 | 0 |
| sets | 94.86% | 94.86% | 166 | 0 | 0 | 9 | 0 |
| simplify | 95.11% | 95.11% | 292 | 0 | 0 | 15 | 0 |
| solvers | 90.71% | 90.27% | 408 | 2 | 0 | 42 | 0 |
| stats | 97.55% | 95.55% | 429 | 9 | 1 | 10 | 0 |
| strategies | 37.50% | 37.50% | 3 | 0 | 0 | 5 | 0 |
| tensor | 94.31% | 94.31% | 265 | 0 | 0 | 16 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 80.39% | 79.41% | 81 | 1 | 0 | 20 | 0 |
| vector | 84.34% | 84.34% | 140 | 0 | 0 | 26 | 0 |
| **all** | **93.97%** | **93.68%** | 9074 | 28 | 4 | 580 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.50% | 98.50% | 131 | 0 | 0 | 2 | 0 |
| assumptions | 99.42% | 99.33% | 2230 | 2 | 6 | 7 | 0 |
| calculus | 96.19% | 96.00% | 504 | 1 | 4 | 16 | 0 |
| categories | 72.37% | 72.37% | 241 | 0 | 5 | 87 | 0 |
| codegen | 97.18% | 91.55% | 65 | 4 | 0 | 2 | 0 |
| combinatorics | 93.31% | 93.31% | 2049 | 0 | 1 | 146 | 0 |
| concrete | 97.76% | 91.68% | 859 | 57 | 8 | 13 | 0 |
| core | 93.98% | 92.39% | 8626 | 149 | 37 | 525 | 0 |
| crypto | 99.82% | 99.82% | 5058 | 0 | 1 | 8 | 0 |
| diffgeom | 84.29% | 84.29% | 177 | 0 | 0 | 33 | 0 |
| discrete | 100.00% | 99.48% | 191 | 1 | 0 | 0 | 0 |
| functions | 98.00% | 81.84% | 8715 | 1721 | 22 | 191 | 0 |
| geometry | 95.01% | 94.46% | 1041 | 6 | 3 | 52 | 0 |
| holonomic | 95.26% | 95.26% | 181 | 0 | 0 | 9 | 0 |
| integrals | 95.79% | 90.66% | 1291 | 73 | 3 | 57 | 0 |
| liealgebras | 94.62% | 93.55% | 87 | 1 | 0 | 5 | 0 |
| logic | 98.76% | 98.74% | 7512 | 2 | 0 | 94 | 0 |
| matrices | 94.23% | 93.76% | 4775 | 24 | 38 | 256 | 0 |
| ntheory | 99.94% | 99.94% | 45141 | 0 | 8 | 19 | 0 |
| parsing | 96.89% | 89.63% | 778 | 63 | 12 | 15 | 0 |
| plotting | 71.43% | 71.43% | 35 | 0 | 0 | 14 | 0 |
| polys | 92.39% | 91.68% | 11143 | 86 | 192 | 733 | 0 |
| printing | 97.21% | 97.16% | 2086 | 1 | 3 | 57 | 0 |
| series | 97.91% | 96.42% | 1614 | 25 | 7 | 28 | 0 |
| sets | 96.66% | 96.50% | 1793 | 3 | 22 | 40 | 0 |
| simplify | 95.87% | 93.44% | 1425 | 37 | 0 | 63 | 0 |
| solvers | 94.28% | 92.62% | 4277 | 77 | 39 | 225 | 0 |
| stats | 98.32% | 96.99% | 1964 | 27 | 1 | 33 | 0 |
| strategies | 100.00% | 100.00% | 7 | 0 | 0 | 0 | 0 |
| tensor | 94.21% | 94.21% | 1840 | 0 | 15 | 98 | 0 |
| unify | 68.75% | 68.75% | 11 | 0 | 4 | 1 | 0 |
| utilities | 87.05% | 86.15% | 479 | 5 | 9 | 63 | 0 |
| vector | 90.49% | 90.49% | 628 | 0 | 3 | 63 | 0 |
| **all** | **97.23%** | **95.30%** | 116954 | 2365 | 443 | 2955 | 0 |

## Unit-test extraction by source site

A site is a line of SymPy's test source with assertions (65220 assertions on 63763 lines), counted once however often a loop runs it. Omitted: every record of the site is an omission (a site with several reasons counts under each). Unrecorded: no record at all (the replay never reached it).

| Sites | Count |
| --- | ---: |
| in the test source | 63763 |
| with extracted cases | 46703 |
| omitted | 17060 |
| unrecorded | 0 |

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
