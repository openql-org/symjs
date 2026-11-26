# SymPy agreement of generated corpus tests (`bun run corpus:report`)

Generated from the `*.corpus.test.ts` files; do not edit.
Rate = cases that give SymPy's result / all cases; Exact rate = cases printed as SymPy prints them / all cases.
Exact: the same `str()` output. Equivalent: a mathematically equal result in another form (listed in [compat-equivalent-cases.md](compat-equivalent-cases.md)).
Fails: translated, the result differs. Todo: not translated yet.

## Doctests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| abc | 0.00% | 0.00% | 0 | 0 | 0 | 3 | 0 |
| algebras | 95.31% | 95.31% | 61 | 0 | 0 | 3 | 0 |
| assumptions | 91.36% | 91.36% | 201 | 0 | 0 | 19 | 0 |
| calculus | 95.73% | 95.73% | 112 | 0 | 0 | 5 | 0 |
| categories | 78.18% | 78.18% | 43 | 0 | 0 | 12 | 0 |
| codegen | 88.89% | 88.89% | 16 | 0 | 0 | 2 | 0 |
| combinatorics | 92.90% | 92.90% | 563 | 0 | 3 | 40 | 0 |
| concrete | 67.25% | 65.50% | 112 | 3 | 0 | 56 | 0 |
| core | 87.08% | 87.08% | 883 | 0 | 0 | 131 | 0 |
| crypto | 97.50% | 97.50% | 78 | 0 | 0 | 2 | 0 |
| diffgeom | 89.80% | 87.76% | 86 | 2 | 0 | 10 | 0 |
| discrete | 100.00% | 100.00% | 58 | 0 | 0 | 0 | 0 |
| functions | 97.53% | 97.03% | 981 | 5 | 0 | 25 | 0 |
| geometry | 85.31% | 85.12% | 452 | 1 | 0 | 78 | 0 |
| holonomic | 94.74% | 94.74% | 36 | 0 | 0 | 2 | 0 |
| integrals | 67.01% | 67.01% | 132 | 0 | 0 | 65 | 0 |
| liealgebras | 97.67% | 97.67% | 42 | 0 | 0 | 1 | 0 |
| logic | 91.43% | 91.43% | 192 | 0 | 0 | 18 | 0 |
| matrices | 92.69% | 92.69% | 1014 | 0 | 0 | 80 | 0 |
| ntheory | 94.83% | 94.83% | 220 | 0 | 0 | 12 | 0 |
| parsing | 86.21% | 75.86% | 22 | 3 | 0 | 4 | 0 |
| plotting | 100.00% | 100.00% | 3 | 0 | 0 | 0 | 0 |
| polys | 90.15% | 90.09% | 1491 | 1 | 0 | 163 | 0 |
| printing | 80.00% | 80.00% | 60 | 0 | 0 | 15 | 0 |
| series | 84.07% | 84.07% | 95 | 0 | 0 | 18 | 0 |
| sets | 89.71% | 89.71% | 157 | 0 | 0 | 18 | 0 |
| simplify | 90.88% | 90.88% | 279 | 0 | 0 | 28 | 0 |
| solvers | 71.46% | 71.02% | 321 | 2 | 0 | 129 | 0 |
| stats | 95.99% | 93.99% | 422 | 9 | 1 | 17 | 0 |
| strategies | 25.00% | 25.00% | 2 | 0 | 0 | 6 | 0 |
| tensor | 88.61% | 88.61% | 249 | 0 | 0 | 32 | 0 |
| unify | 50.00% | 50.00% | 1 | 0 | 0 | 1 | 0 |
| utilities | 80.39% | 79.41% | 81 | 1 | 1 | 19 | 0 |
| vector | 80.12% | 80.12% | 133 | 0 | 0 | 33 | 0 |
| **all** | **89.13%** | **88.85%** | 8598 | 27 | 5 | 1047 | 0 |

## Unit tests

| Category | Rate | Exact rate | Exact | Equivalent | Fails | Todo | Stale |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| algebras | 98.50% | 98.50% | 131 | 0 | 0 | 2 | 0 |
| assumptions | 99.11% | 99.02% | 2223 | 2 | 6 | 14 | 0 |
| calculus | 93.90% | 93.71% | 492 | 1 | 3 | 29 | 0 |
| categories | 72.37% | 72.37% | 241 | 0 | 0 | 92 | 0 |
| codegen | 85.92% | 80.28% | 57 | 4 | 0 | 10 | 0 |
| combinatorics | 91.12% | 91.12% | 2001 | 0 | 1 | 194 | 0 |
| concrete | 81.00% | 75.24% | 705 | 54 | 7 | 171 | 0 |
| core | 91.21% | 89.65% | 8371 | 145 | 34 | 787 | 0 |
| crypto | 99.76% | 99.76% | 5055 | 0 | 1 | 11 | 0 |
| diffgeom | 89.52% | 86.67% | 182 | 6 | 0 | 22 | 0 |
| discrete | 91.15% | 90.63% | 174 | 1 | 0 | 17 | 0 |
| functions | 96.96% | 80.80% | 8604 | 1721 | 20 | 304 | 0 |
| geometry | 87.93% | 87.39% | 963 | 6 | 3 | 130 | 0 |
| holonomic | 90.00% | 90.00% | 171 | 0 | 0 | 19 | 0 |
| integrals | 84.62% | 79.63% | 1134 | 71 | 1 | 218 | 0 |
| liealgebras | 90.32% | 89.25% | 83 | 1 | 0 | 9 | 0 |
| logic | 98.75% | 98.73% | 7511 | 2 | 0 | 95 | 0 |
| matrices | 91.26% | 90.79% | 4624 | 24 | 32 | 413 | 0 |
| ntheory | 99.94% | 99.94% | 45143 | 0 | 8 | 17 | 0 |
| parsing | 90.78% | 83.53% | 725 | 63 | 12 | 68 | 0 |
| plotting | 71.43% | 71.43% | 35 | 0 | 0 | 14 | 0 |
| polys | 87.47% | 86.86% | 10557 | 74 | 183 | 1340 | 0 |
| printing | 95.99% | 95.95% | 2060 | 1 | 2 | 84 | 0 |
| series | 94.32% | 93.01% | 1557 | 22 | 5 | 90 | 0 |
| sets | 88.54% | 88.43% | 1643 | 2 | 13 | 200 | 0 |
| simplify | 93.77% | 91.41% | 1394 | 36 | 0 | 95 | 0 |
| solvers | 87.14% | 86.01% | 3972 | 52 | 37 | 557 | 0 |
| stats | 97.78% | 96.44% | 1953 | 27 | 1 | 44 | 0 |
| strategies | 100.00% | 100.00% | 7 | 0 | 0 | 0 | 0 |
| tensor | 81.72% | 81.72% | 1596 | 0 | 13 | 344 | 0 |
| unify | 68.75% | 68.75% | 11 | 0 | 4 | 1 | 0 |
| utilities | 84.35% | 83.45% | 464 | 5 | 9 | 78 | 0 |
| vector | 81.70% | 81.70% | 567 | 0 | 2 | 125 | 0 |
| **all** | **95.12%** | **93.23%** | 114406 | 2320 | 397 | 5594 | 0 |
