# Instructions for AI agents

These instructions are for AI coding agents working in this repository. They
add to [CONTRIBUTING.md](CONTRIBUTING.md), which every change follows; read it
first, and read the whole of a section you rely on rather than parts found by
searching. The person who asked for the work is responsible for it, and these
rules keep that person in control.

## What an agent does not do on its own

Only when the person explicitly asks for it, each time:

- push to a remote, open or update a pull request, or comment on an issue or a
  pull request;
- merge into `develop/*` or `main`, or commit on those branches;
- create a tag, publish a package (`npm publish`, `bun publish`) or change the
  version in a `package.json`;
- rewrite history that has been pushed (`git push --force`, rebasing pushed
  commits).

Prepare such steps and show them; the person runs them or tells you to.

## Commits

- Work on `feature/<m.n.p>/<alpha|beta>` (see "Branches and commits" in
  CONTRIBUTING.md).
- Commit messages are in English and state what changed and why, and for
  compatibility work the compatibility and coverage numbers.
- A tool is not an author. Do not add `Co-authored-by:`, `Assisted-by:`,
  "Generated with ..." or any other line crediting an AI tool to commit
  messages. How the change was made is disclosed in the pull request (below).

## Pull requests

- The person writes the pull request description. An agent may draft it, and
  the person reviews and rewrites it before it is submitted.
- Keep every heading of `.github/PULL_REQUEST_TEMPLATE.md`, and fill in the
  "AI disclosure" section as "AI-assisted contributions" in CONTRIBUTING.md
  describes: the tools, a summary of what they were asked to do, the parts of
  the change they produced, how the person reviewed them, and how the change
  was tested.
- Add the `CHANGELOG.md` entry when users can notice the change (see
  "Changelog" in CONTRIBUTING.md).

## Correctness and checks

- Expected values come from running SymPy 1.14.0 (or mpmath 1.3.0), through the
  scripts CONTRIBUTING.md names, which set the environment they need (such as
  `SYMPY_GROUND_TYPES=python` for the corpus); never from what symjs prints and
  never from your own reasoning about what SymPy would print. When SymPy is mathematically
  wrong, keep the correct result and document it as CONTRIBUTING.md describes.
- Run the checks of "Checks every change must pass" that the change touches,
  and report their results as they are: a failure, a skipped check or a check
  you could not run is stated, not hidden.
- Do not make a check pass by weakening it: no coverage-ignore comments, no
  exclusions from coverage, no loosened assertions, no new entries in the
  known-gaps lists for cases that passed before, and no edits to generated
  `*.corpus.test.ts` files, which `bun run corpus:generate` rewrites.
- Tests run on vitest (`bun run test`, `bunx vitest`), never `bun test`.

## Finding and fixing bugs

1. Reproduce the bug with a test before fixing it, and compare with SymPy's
   result. If it cannot be reproduced, stop and say so.
2. Fix it in the module that ports the SymPy code concerned (see "Source
   files" in CONTRIBUTING.md).
3. Keep the reproducing test, run the checks, and drop a fix that does not
   work.
4. Report what could not be done: a fix that could not be tested, a check that
   was not run, a case that still differs from SymPy.

## Code and documents

- Code, comments and documents are in English.
- Comments state facts about the code. They do not describe earlier behavior,
  decisions or their dates; those belong in commit messages and pull requests.
- Do not write numbers that change with the code (test counts, compatibility
  rates, sizes) into README.md or other hand-written documents; the generated
  reports in `docs/` carry them.
- Public names, result types and documentation comments follow
  [docs/api-policy.md](docs/api-policy.md). A change to public exports or to
  the members of public classes (private ones included) can change the recorded
  API: when the API report or scope tests report a difference, regenerate
  `packages/symjs/api-report.md` and `tools/sympy-reference/scope-inventory.json`
  and commit them with the change. Helpers that are not part of the API are
  better written as module-level functions than as class members.
- No file refers to local paths such as a home or temporary directory. Do not
  write personal data, such as the e-mail address of the person you work for,
  into a file unless that person asks for it (for example as a contact address).
