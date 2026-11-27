# SymPy agreement of generated corpus tests (`bun run corpus:report`)

Generated from the `*.corpus.test.ts` files; do not edit.
Rate = cases that give SymPy's result / all cases; Exact rate = cases printed as SymPy prints them / all cases.
Exact: the same `str()` output. Equivalent: a mathematically equal result in another form (listed in [compat-equivalent-cases.md](compat-equivalent-cases.md)).
Fails: translated, the result differs. Todo: not translated yet.

## Doctests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| abc | 0.00% | 0.00% | 0 | 0 | 0 | 3 | 0 |
| algebras | 96.88% | 96.88% | 62 | 0 | 0 | 2 | 0 |
| assumptions | 91.36% | 91.36% | 201 | 0 | 0 | 19 | 0 |
| calculus | 95.93% | 95.93% | 118 | 0 | 0 | 5 | 0 |
| categories | 76.36% | 76.36% | 42 | 0 | 0 | 13 | 0 |
| codegen | 88.89% | 88.89% | 16 | 0 | 0 | 2 | 0 |
| combinatorics | 92.57% | 92.41% | 560 | 1 | 3 | 42 | 0 |
| concrete | 61.99% | 60.23% | 103 | 3 | 0 | 65 | 0 |
| core | 88.77% | 88.77% | 901 | 0 | 0 | 114 | 0 |
| crypto | 97.50% | 97.50% | 78 | 0 | 0 | 2 | 0 |
| diffgeom | 93.88% | 91.84% | 90 | 2 | 0 | 6 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 96.93% | 96.44% | 975 | 5 | 0 | 31 | 0 |
| geometry | 84.75% | 84.56% | 449 | 1 | 0 | 81 | 0 |
| holonomic | 94.74% | 94.74% | 36 | 0 | 0 | 2 | 0 |
| integrals | 85.43% | 85.43% | 170 | 0 | 0 | 29 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 92.38% | 92.38% | 194 | 0 | 0 | 16 | 0 |
| matrices | 92.87% | 92.87% | 1016 | 0 | 0 | 78 | 0 |
| ntheory | 94.83% | 94.83% | 220 | 0 | 0 | 12 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 91.78% | 91.72% | 1518 | 1 | 0 | 136 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 83.19% | 83.19% | 94 | 0 | 0 | 19 | 0 |
| sets | 88.57% | 88.57% | 155 | 0 | 0 | 20 | 0 |
| simplify | 92.51% | 92.51% | 284 | 0 | 0 | 23 | 0 |
| solvers | 85.18% | 84.73% | 383 | 2 | 0 | 67 | 0 |
| stats | 95.99% | 93.99% | 422 | 9 | 1 | 17 | 0 |
| strategies | 25.00% | 25.00% | 2 | 0 | 0 | 6 | 0 |
| tensor | 87.54% | 87.54% | 246 | 0 | 0 | 35 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 79.41% | 78.43% | 80 | 1 | 0 | 21 | 0 |
| vector | 80.12% | 80.12% | 133 | 0 | 0 | 33 | 0 |
| **all** | **90.46%** | **90.17%** | 8734 | 28 | 4 | 920 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.50% | 98.50% | 131 | 0 | 0 | 2 | 0 |
| assumptions | 99.06% | 98.98% | 2222 | 2 | 6 | 15 | 0 |
| calculus | 93.90% | 93.71% | 492 | 1 | 3 | 29 | 0 |
| categories | 72.07% | 72.07% | 240 | 0 | 0 | 93 | 0 |
| codegen | 83.10% | 77.46% | 55 | 4 | 0 | 12 | 0 |
| combinatorics | 90.89% | 90.89% | 1996 | 0 | 1 | 199 | 0 |
| concrete | 79.62% | 73.85% | 692 | 54 | 7 | 184 | 0 |
| core | 93.03% | 91.43% | 8537 | 149 | 36 | 615 | 0 |
| crypto | 99.76% | 99.76% | 5055 | 0 | 1 | 11 | 0 |
| diffgeom | 91.43% | 88.57% | 186 | 6 | 0 | 18 | 0 |
| discrete | 91.15% | 90.63% | 174 | 1 | 0 | 17 | 0 |
| functions | 97.48% | 81.32% | 8660 | 1721 | 21 | 247 | 0 |
| geometry | 82.30% | 81.76% | 901 | 6 | 3 | 192 | 0 |
| holonomic | 90.00% | 90.00% | 171 | 0 | 0 | 19 | 0 |
| integrals | 93.12% | 88.13% | 1255 | 71 | 1 | 97 | 0 |
| liealgebras | 90.32% | 89.25% | 83 | 1 | 0 | 9 | 0 |
| logic | 98.69% | 98.66% | 7506 | 2 | 0 | 100 | 0 |
| matrices | 90.89% | 90.42% | 4605 | 24 | 32 | 432 | 0 |
| ntheory | 99.94% | 99.94% | 45139 | 0 | 8 | 21 | 0 |
| parsing | 96.89% | 89.63% | 778 | 63 | 12 | 15 | 0 |
| plotting | 67.35% | 67.35% | 33 | 0 | 0 | 16 | 0 |
| polys | 88.79% | 88.10% | 10708 | 84 | 183 | 1179 | 0 |
| printing | 95.99% | 95.95% | 2060 | 1 | 2 | 84 | 0 |
| series | 94.15% | 92.71% | 1552 | 24 | 5 | 93 | 0 |
| sets | 88.54% | 88.43% | 1643 | 2 | 18 | 195 | 0 |
| simplify | 95.61% | 93.25% | 1422 | 36 | 0 | 67 | 0 |
| solvers | 91.79% | 90.17% | 4164 | 75 | 38 | 341 | 0 |
| stats | 97.83% | 96.49% | 1954 | 27 | 1 | 43 | 0 |
| strategies | 100.00% | 100.00% | 7 | 0 | 0 | 0 | 0 |
| tensor | 81.31% | 81.31% | 1588 | 0 | 15 | 350 | 0 |
| unify | 68.75% | 68.75% | 11 | 0 | 4 | 1 | 0 |
| utilities | 85.07% | 84.17% | 468 | 5 | 9 | 74 | 0 |
| vector | 81.70% | 81.70% | 567 | 0 | 2 | 125 | 0 |
| **all** | **95.68%** | **93.76%** | 115055 | 2359 | 408 | 4895 | 0 |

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
