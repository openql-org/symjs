# Contributing to symjs

symjs is a TypeScript port of SymPy (with the mpmath parts it needs). These
rules hold for every change, whether it is written by a person or an agent.

Everyone taking part in the project follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

## Checks every change must pass

The commands use bun (`bun install` first). Tests run on vitest through `bun run test`
or `bunx vitest`; `bun test` is bun's own test runner and is not used.

pnpm can be used to install dependencies and run scripts (`pnpm install` first).
Bun must also be installed for `corpus:generate`, `docs:*` and the category replay
scripts `corpus:compat:doctest` and `corpus:compat:unittest`, which invoke it directly.
Commands can be run through pnpm as follows:

| bun | pnpm |
| --- | --- |
| `bun install` | `pnpm install` |
| `bun run <script>` | `pnpm run <script>` |
| `bunx vitest ...`, `bunx tsc ...` | `pnpm exec vitest ...`, `pnpm exec tsc ...` |
| `bun scripts/<file>.mjs` | `node scripts/<file>.mjs` |

The build and package checks use Node.js; the TypeScript tools listed above use
Bun as their runtime even when started through pnpm. A dependency change updates both
`bun.lock` and `pnpm-lock.yaml` (`bun install` and `pnpm install`), and a new
workspace package matches the `workspaces` field of `package.json` (bun) and
`pnpm-workspace.yaml` (pnpm).

```sh
bun run typecheck                              # tsc --noEmit, no errors
bun run lint                                   # oxlint --type-aware --deny-warnings, no warnings
bun run test                                   # every test passes
bun run coverage                               # 100% coverage (see below)
bun run corpus:compat                          # write replay reports in tools/sympy-corpus/compat/results/
bun run corpus:report                          # corpus tests, writes docs/compat-report.md
bun run docs:coverage                          # writes docs/api-docs-coverage.md; every export and public member documented
bun run build && bun scripts/size.mjs --check  # bundle sizes within budget
bun run test:package                           # built ESM/CJS, minification and consumer type resolution
```

With pnpm:

```sh
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm run coverage
pnpm run corpus:compat
pnpm run corpus:report
pnpm run docs:coverage
pnpm run build && node scripts/size.mjs --check
pnpm run test:package
```

`.github/workflows/verify.yml` runs the static checks in CI on pushes to `main`, `develop/*` and `feature/*`, on pull requests and on
`v*` tags: typecheck, lint, side effects, the package, the bundle sizes (kept as an artifact of the run)
and the HTML API reference (`bun tools/api-docs/generate.ts --check`). A `v*` tag that passes them
publishes the reference to GitHub Pages; the repository's Pages source is GitHub Actions, and the
`github-pages` environment allows deployments from `v*` tags.

`.github/workflows/compat.yml` runs the tests with coverage, `corpus:compat`, `corpus:report` and
`docs:coverage`. It takes about an hour, so it is started by hand (Actions → compat → Run workflow),
with bun, Node.js, Python and SymPy pinned to the versions in the workflow. It fails when the
regenerated reports differ from the committed ones, so the reports in `docs/` and
`tools/sympy-reference/scope-inventory.json` must be regenerated and committed with the change that
moves them. The compatibility reports of `tools/sympy-corpus/compat/results/` and the coverage
summary are kept as artifacts of the run, together with the commit and the tool versions.

## Test coverage: 100%, no exclusions

- Vitest enforces these thresholds per file; a coverage regression fails the command.
- Every source file in `packages/*/src` must reach **100% statements,
  branches, functions and lines** in the full test run (`bun run coverage`).
- Coverage-ignore comments (`/* v8 ignore */`, `c8 ignore`,
  `istanbul ignore`) and excluding files from the coverage configuration
  are not allowed.
- Code that cannot be reached is removed or restructured, not left
  uncovered. Defensive fallbacks for values that always exist use the
  checked helpers of `packages/symjs/src/core/guard.ts` (`at`, `first`,
  `last`, `defined`, `getOrThrow`, `cast`, `expectType`, `pair`), which
  throw `InvariantError` and are covered by their own tests. Say in the
  commit message why removed code could not be reached.
- A branch that only very expensive input reaches (a huge exponent, a
  25-digit factor, ...) is restructured so that a fast test reaches it, for
  example through an internal parameter or threshold. Each test should run
  in under 2 seconds, and no test may hang.
- A branch that needs a capability symjs does not have yet is preferably
  covered by porting that capability from SymPy. Otherwise the test asserts
  the documented current behaviour (left unevaluated, or
  `NotImplementedError`) and gives SymPy's result in a comment.

## Source files

- Outside `core/`, a module ports the SymPy module of the same path: `sympy/<package>/<module>.py`
  is ported in `packages/symjs/src/<package>/<module>.ts`, with the underscores of the module name
  removed (`zeta_functions.py` -> `functions/special/zetafunctions.ts`). New code goes into the file
  of the SymPy module it ports; the mapping, including the files that combine several SymPy modules,
  is in `docs/architecture.md`.

## Test files

- Tests mirror the source tree: the tests of `packages/<pkg>/src/<path>/<name>.ts` are in
  `packages/<pkg>/tests/<path>/<name>.test.ts`. A new test goes into the file of the source it
  exercises; names that describe how a test came about (such as `cov-*`) are not used.
- Aspect suffixes are used only when one file would be too large or must stay separate:
  `<name>.sympy.test.ts` for tables replayed from SymPy's test suites, `<name>.isolated.test.ts` for
  tests that must import only some modules.
- Tests that check the public API as a whole stay at the top of `tests/`: `golden`, `fuzz`,
  `exports`, `entries`, `api-report`, `api`, `api-results`, `results`, `regressions`,
  `sympy-extras`, `misc-compat` and `user-extensions` (and `extension.test.ts` in the extend
  package that builds on the base module).

## Expected values come from SymPy

- The reference is SymPy 1.14.0 (and mpmath 1.3.0 for `numeric/`).
  Expected values in tests are obtained by running SymPy or mpmath, never
  by copying what symjs currently prints. SymPy's own test suites
  (`sympy/*/tests`) are a good source of cases. Scripts that compute
  expected values with SymPy live in `tools/sympy-reference/generators/`
  (`gen_<name>.py`, writing `*.references.json` next to the tests); add a
  new one there rather than elsewhere.
- Results match SymPy's `str()` output. A result in another form counts as
  compatible only when it is mathematically equal (see
  `packages/symjs/tests/sympy-equivalent.ts`). A result left unevaluated where SymPy computes
  a value is a failure.
- **Mathematical correctness wins over SymPy's output.** When SymPy is
  wrong (a wrong value, a wrong sign, a claim that fails for some admissible
  value of a symbol), symjs keeps the correct result. The test states
  SymPy's answer and the counterexample in a comment. A SymPy doctest whose
  printed output is wrong is listed with its reason in `SYMPY_ERRATA` in
  `tools/sympy-corpus/harness.ts`.
- Deliberate differences from SymPy are allowed when they are documented
  the same way.
- SymPy doctests and API names that symjs does not support yet are listed in
  `tools/sympy-corpus/doctest-known-gaps.json`; unit-test gaps are tracked separately
  in `tools/sympy-corpus/unittest-known-gaps.json`. Ordinary implementation changes
  may only shrink these lists: `bun run corpus:compat`
  fails when an unlisted case stops passing and when a listed case starts
  passing. After fixing listed cases, rewrite the list with
  `UPDATE_KNOWN_GAPS=1 bunx vitest run --config tools/sympy-corpus/compat/vitest.config.ts`
  and check that both lists only lost entries.
  Expanding the pinned reference scope or correcting an invalid measurement
  can establish a new baseline; the commit message records the old and new counts.
  Such a migration must distinguish new examples and corrected API-presence
  checks from behavior regressions, and replay the previous corpus without
  losing previously passing results. Ordinary implementation changes still
  only shrink the gap list. An adapter is not evidence of a public API:
  review its execution route in `tools/sympy-corpus/adapter-inventory.json`, and keep
  mathematical work in the library. Unreviewed adapters and translations are
  excluded from the report's verified public-call count.
- Tests are self-contained: expected values are written in the test (or in
  a reference file in the repository). No file in the repository refers to
  local paths such as a home directory or a temporary directory, which can
  contain personal information.

For corpus expansion, use `bun run corpus:expand:doctest` with SymPy 1.14.0 installed.
It retains every existing case (including duplicate documented occurrences),
preserves anonymous Dummy names and the established external-sampler fixture,
and fails if another existing input or result changes or disappears. Public
functions defined in a selected module are measured even if they are not
re-exported at the top level. Multiline results remain measurable; outputs
containing process-local object addresses are recorded as extraction omissions.
When the extractor itself improves (a new serialization or a new omission
rule), `bun run corpus:refresh:doctest` re-extracts every existing example in place: each
occurrence keeps its position and takes the current serialization, an example
the extractor now omits is dropped only with its recorded omission reason, and
any other disappearance still fails.
Run `bun run corpus:test-extract` when changing the extractor. Newly revealed
failures go to `tools/sympy-corpus/doctest-known-gaps.json`; a lower agreement percentage after
adding previously unmeasured behavior is not itself an implementation
regression.

The compatibility command fails on behavior, API, base-scope or ODE regressions.
Its numerical equivalence checks use independent deterministic samples for each
symbol; ordered lists retain their order except for solution-list APIs.

## Code

- The public API uses camelCase names converted from SymPy's
  (`expand_log` -> `expandLog`); classes keep SymPy's names, except SymPy
  names that are JavaScript globals (`Symbol` -> `Sym`, `Number` ->
  `SymNumber`, `Function` -> `SymFunction`, `Array` -> `SymArray`, `Object` -> `SymObject`).
  Each exported name has one definition. See
  [docs/api-policy.md](docs/api-policy.md).
- Public results are never `undefined` or `null`
  ([docs/api-policy.md](docs/api-policy.md)).
- Every export and public class member has a TypeDoc documentation comment with
  its SymPy counterpart in `@see` and examples from the SymPy docstring
  ([docs/api-policy.md](docs/api-policy.md#documentation-comments)).
- Layers and import rules are enforced by Oxlint
  ([docs/architecture.md](docs/architecture.md)): no import cycles, no
  non-null assertions, no unchecked type assertions, no generic `Error`.
- Renaming or removing a public export keeps the old name as a deprecated
  alias until 1.0, and `packages/symjs/api-report.md` is regenerated.
- Code, comments and documentation are written in English.
- Ported code keeps a credit to its source. SymPy and mpmath are under the
  BSD 3-Clause license, whose notices are reproduced in the `LICENSE` files.

## Arbitrary-precision constants

Constants in `numeric/mpconst.ts` are computed by binary splitting. Each
constant has a table from precision to method and leaf size, chosen by
benchmark. Every method is tested against mpmath at the table boundaries.

## Branches and commits

- Work happens on `feature/<m.n.p>/<alpha|beta>` and is merged into
  `develop/<m.n>.x`, then into `main`. Nothing is committed directly to
  `develop/*` or `main`.
- A feature branch is squash-merged into `develop/<m.n>.x`: its commits become
  one commit whose message summarizes the whole change (for several separate
  changes, the message of each under its own heading). `develop/<m.n>.x` is
  merged into `main` through a pull request with a merge commit (not squashed
  or rebased), so that `main` keeps the history of `develop/<m.n>.x` and the
  next pull request shows only the new changes. Releases are tagged on that
  merge commit.
- Commit messages are in English and state what changed, and for
  compatibility work, the compatibility and coverage numbers.

## Changelog

`CHANGELOG.md` follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

- A change that users can notice (a new or changed export, a fixed result, a
  removal or deprecation, a change in the packages or their requirements) adds
  an entry under `## [Unreleased]` in the same pull request, in the section that
  fits: Added, Changed, Deprecated, Removed, Fixed or Security.
- Each entry starts with the package it concerns (`@symjs/symjs` or
  `@symjs/mathjs`) and says what changed for users, in English.
  `@symjs/physics-quantum` is not published yet and has no entries. Internal changes (tests, tools, refactoring) are not listed.
- A release renames `## [Unreleased]` to `## [<version>] - <YYYY-MM-DD>`, with
  the date it is published, adds an empty `## [Unreleased]` above it, updates
  the version links at the end of the file, sets that version in the
  `package.json` of every package and in the `@symjs/symjs` ranges of the
  extend modules (in 0.0.x, `^0.0.1` matches only 0.0.1), and updates
  `bun.lock` and `pnpm-lock.yaml`. These changes reach `main` in the release
  pull request; the merge commit on `main` is tagged `v<version>` and published.

## Publishing

The packages are published with npm or with bun; both give the same package,
because the `package.json` files use plain version ranges and no `workspace:`
ranges (`bun run test:package` checks this). Publish `@symjs/symjs` first, then
`@symjs/mathjs`, which depends on it:

```sh
bun run test:package               # build, then check the built packages
cd packages/symjs && npm publish   # or: bun publish
cd ../mathjs && npm publish        # or: bun publish
```

`@symjs/physics-quantum` is not published yet: its `package.json` is marked
`"private": true`, so `npm publish` and `bun publish` refuse it. It is still
built and checked with the other packages.

`npm pack` and `bun pm pack` write the same archives without publishing, for a
last look at their contents.

## AI-assisted contributions

These rules apply when a meaningful part of a change, its pull request
description or its review comments was produced by a tool rather than written by
the person submitting it. "Tool" includes generative AI, such as large language
models and coding agents, and generators such as code-rewriting scripts.

They do not apply to trivial or mechanical help: spelling and grammar fixes,
identifier completion and boilerplate, purely mechanical renaming, and
formatting. If in doubt, assume they apply.

- **Responsibility.** A person submits every change and is responsible for all
  of it. The submitter is responsible for reviewing what a tool produced, by
  reading it or through tests and checks that cover it, and says in the
  disclosure how it was reviewed. The submitter checks that it can be released
  under the project's licenses (see Copyright below), and must understand the
  change and be able to explain and defend it in review. Do not
  submit what you cannot explain; maintainers may close such a change without a
  detailed review.
- **Authorship.** A tool is not an author. Commits are authored by the person
  who submits them, and do not name a tool as author or co-author
  (`Co-authored-by:`) or carry other trailers or footers crediting it.
- **Disclosure (required).** Describe how the change was made in the "AI
  disclosure" section of the pull request description, not in the commit
  messages:
  - which tools were used;
  - what they were asked to do: the prompts, or for a longer session a summary
    of them and of the help the tools gave;
  - which parts of the change (files, functions, tests, text) they produced;
  - how the submitter reviewed those parts (read, or covered by which tests,
    checks and reports);
  - how the change was tested, and which tools were used for testing;
  - if a tool found the problem the change fixes, say so.

  Write "None" when the rules do not apply. A pull request without the
  disclosure is not reviewed until it is added.
- **Review.** Maintainers may treat a tool-assisted change like any other, ask
  for more tests or a fuller explanation, review it with extra scrutiny or at a
  lower priority, or decline it. The more of a change was generated, the more
  scrutiny to expect.
- **Correctness.** A tool is not a source of expected values. Expected values
  come from running SymPy (see [Expected values come from SymPy](#expected-values-come-from-sympy)),
  and tool-produced code meets every rule in this document, including 100%
  coverage.
- **Copyright.** symjs is released under the MIT License, and code ported from
  SymPy or mpmath keeps their BSD 3-Clause notices in `LICENSE`. You must own the
  copyright of what you submit, or it must come under a license compatible with
  these, with its notice included. Checking that tool-produced code does not copy
  code under other terms is your responsibility; a change whose origin is in
  doubt is not merged.
- **Communication.** Write issues, pull request descriptions and review comments
  yourself. A tool may translate or fix the grammar of what you wrote; say so in
  the disclosure when it translated.

The maintainers develop symjs with AI coding agents as well, and the same rules
apply to their changes.

AI coding agents working in the repository also follow [AGENTS.md](AGENTS.md).

## SymPy unit-test corpus

The independent unit-test corpus covers the base package's 33 top-level SymPy
areas, including their nested test directories. `tools/sympy-reference/extract_unittest.py`
contains file-level scope rules for printing, parsing, categories and utilities;
`tools/sympy-corpus/unittest/index.json` lists excluded files and technical reasons. Optional
dependencies and unsupported test constructs appear in the extraction audit.
The corpus is extracted with Python 3, SymPy 1.14.0, numpy, scipy and matplotlib installed, and
SymPy's python ground types (`SYMPY_GROUND_TYPES=python`, set by the scripts): with python-flint
or gmpy2 as ground types, the polynomial cases are recorded differently.

```sh
bun run corpus:extract:unittest                       # SymPy 1.14.0, four isolated processes
bun run corpus:extract:unittest --only sets,geometry  # replace only these categories
bun run corpus:extract:unittest --only polys --jobs 2 # includes agca/domains/matrices/numberfields
bun run corpus:test-extract
bun run corpus:compat:doctest -- geometry
bun run corpus:compat:unittest -- geometry
UPDATE_KNOWN_GAPS=1 bunx vitest run --config tools/sympy-corpus/compat/vitest.config.ts
```

`tools/sympy-corpus/unittest/index.json` is the manifest. Each category has one or more
case arrays (one case per line, ASCII JSON escapes, no nonfinite JSON numbers,
at most 25 MB per shard) and an audit file containing omitted source locations
and test execution statuses. `--only` accepts comma-separated or repeated
category names, retains the other shards and updates the manifest. `--timeout`
sets the upstream per-test deadline (120 seconds by default). Tests that exceed
it contribute no partial observations. `--baseline <baseline-directory>`
retains existing modules' cases exactly and preserves their audit counts while
extracting new modules, so migration does not discard machine-dependent observations.

Vitest runs one project/test per category with at most two workers. The
runner shares the doctest deserializer and adapters and limits synchronous
replay to 30 seconds per core/polys case and 5 seconds elsewhere. A replay
timeout is a measured failure. Exception class mismatches are counted
separately under the established exception assertion convention.

`tools/sympy-corpus/unittest-known-gaps.json` is the independent unit-test ratchet. Existing
case IDs include the complete record, with its field order, and remain stable
when records move to shards. A full run writes `tools/sympy-corpus/compat/results/unittest-report.md`, the
summary `tools/sympy-corpus/compat/results/unittest-report.json`, and per-category failure details in
`tools/sympy-corpus/compat/results/unittest/*.jsonl`. A single coordinator updates the ratchet after
all categories finish; partial project runs cannot replace the full report or
ratchet. When expanding scope, distinguish newly measured gaps from regressions
in existing cases. The doctest corpus and its ratchet remain independent.

Repeated omission records share a `count` in category audit files. Counts retain
every examined loop observation without repeating identical source metadata.
`bun run corpus:extract:unittest --compact-audits` losslessly repacks these audits
without changing case records or re-executing upstream tests.

Replay deadlines remain in the measured totals and failure groups. The ratchet
stores their IDs in `timeouts` as inconclusive observations. A deadline cannot
establish a correctness regression, and a completed result cannot resolve a
previously unfinished assertion as a confirmed fix. Completed assertions still
use the strict existing regression/fixed-case checks.

## Corpus tests

### From SymPy to vitest

Two tools connect SymPy's own examples to the symjs tests. The extractor runs
SymPy; the converter runs symjs. They exchange only the corpus files:

```
SymPy 1.14.0 (Python)
  │  tools/sympy-reference/extract_doctest.py   doctests in the docstrings
  │  tools/sympy-reference/extract_unittest.py  assertions of SymPy's unit tests
  ▼
tools/sympy-corpus/{doctest,unittest}/*.json
  │  each case: the call (function, serialized arguments), SymPy's printed result
  │
  │  tools/sympy-corpus/totests (bun run corpus:generate)
  │    1. replays the case through harness.ts with the symjs entry points traced
  │    2. prints the public calls that produced the result as TypeScript
  │    3. classifies the case: it / it.fails / it.todo
  ▼
packages/symjs/tests/**/<module>.corpus.test.ts
  │  bun run test, bun run coverage: run with the hand-written tests
  │  bun run corpus:report: rate per corpus and category
  ▼
docs/compat-report.md
```

- The **extractor** (Python) needs SymPy 1.14.0 and runs only when the
  reference changes: a new SymPy area, a fixed extraction rule, or a SymPy
  upgrade. It records what SymPy computes; it knows nothing about symjs.
- The **converter** (TypeScript) needs no Python. It runs after every change
  that alters a case's outcome: an implementation change, a public API change,
  a converter or harness change, or a new extraction. It records how the
  symjs public API reproduces each case.
- The **harness** (`tools/sympy-corpus/harness.ts`) is shared: it turns a
  serialized SymPy call into a symjs call. A case without an adapter becomes
  `it.todo` with the reason `no adapter for ...`.

### Kinds of generated tests

Every case becomes one test in the file of the module it exercises:

- `it`: symjs gives SymPy's result.
- `it.fails`: the case translates to the public API but the result differs.
- `it.todo`: the case does not translate yet; the comment above it holds the
  reason, the SymPy source and SymPy's result.

The generated files are not edited by hand: every run rewrites them. A test
written by hand for a case that the conversion does not write goes into
`tools/sympy-corpus/totests/handwritten-tests.json` (the case id, the imports
by module, the `sympy-str` helpers and the body), or into a fixture function of
`tools/sympy-corpus/totests/*-fixtures.ts`; the generator writes it as `it`.
Cases whose code the public types
reject are recorded in `tools/sympy-corpus/totests/type-errors.json`, and cases
whose generated test disagrees with the replay in
`tools/sympy-corpus/totests/unreproduced.json`; the next run writes both as
`it.todo`. A run prints `type errors: N` and `unreproduced: N`; repeat it until
both are 0. One run takes about ten minutes.

`docs/compat-report.md` gives the compatibility rate per corpus and category:
the share of cases that are `it` and pass. An `it` that fails or an `it.fails`
that passes is listed as stale.

### Procedures

After an implementation change that fixes or breaks cases:

```sh
bun run corpus:report    # stale cases: an it.fails that now passes, an it that now fails
bun run corpus:generate  # rewrite the files; repeat until type errors and unreproduced are 0
bun run corpus:report    # the new rates
```

After re-extracting part of the reference (here SymPy's geometry unit tests):

```sh
bun run corpus:extract:unittest --only geometry  # SymPy 1.14.0 → tools/sympy-corpus/unittest/
bun run corpus:test-extract                   # the extractor's own tests
bun run corpus:generate                       # repeat until type errors and unreproduced are 0
bun run corpus:report
```

Doctests are re-extracted with `bun run corpus:expand:doctest` (new modules) or
`bun run corpus:refresh:doctest` (every existing example).

To look at the conversion of some cases without writing files:

```sh
ONLY=sympy.geometry SHOW=5 bunx vitest run --config tools/sympy-corpus/totests/vitest.config.ts tools/sympy-corpus/totests/generate.test.ts --silent=false
```

After a converter or harness change that may turn recorded cases into tests,
`CORPUS_RECHECK_TYPES=1 bun run corpus:generate` ignores both records and builds
them again.
