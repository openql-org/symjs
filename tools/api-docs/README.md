# API documentation tools

Checks of the documentation comments of `packages/symjs/src` against the rules of
[docs/api-policy.md](../../docs/api-policy.md#documentation-comments).

| Script | Purpose | Run with |
|---|---|---|
| `generate.ts` | Builds the offline HTML API reference from the emitted declarations and documentation comments | `bun run docs:build` |
| `coverage.ts` | Emits the declarations with `tsc`, follows every entry point of `package.json` `exports` to the declaration of each export, and reports per source area which exports and public class members have a comment, `@param`/`@returns` for every signature, `@see SymPy` and `@example`. `--json <file>` writes one record per export (source file, members, missing parameters) | `bun run docs:coverage` (writes `docs/api-docs-coverage.md`) |
| `examples.ts` | Extracts the fenced `ts` blocks of `@example`, type-checks them with `tsc` against the sources and runs them with `bun`; a statement followed by `// => result` must give `result` (a string as it is, a number by `String()`, any other value through `sstr`, which prints like SymPy's `str()`). Path arguments restrict the check to files or directories; `--no-run` only type-checks | `bun run docs:examples [paths...]` |

Open `site/api/index.html` in a browser to browse or search the reference.
`bun tools/api-docs/generate.ts --out <dir>` selects another output directory.
`bun tools/api-docs/generate.ts --check` validates the reference in a temporary directory; CI runs
it on every push, and `.github/workflows/verify.yml` publishes `site/api` to GitHub Pages for each
`v*` tag that passes every check. The generated site is not committed.

## Writing a comment

1. Find the export in `bun tools/api-docs/coverage.ts --json <file>` (fields
   `missingParams`, `missingReturns`, `sympy`, `example`, and `members` of classes).
2. Take the SymPy docstring of the counterpart
   (`python3 -c "import sympy; help(sympy.factor)"`) for the description and the
   examples; translate the examples to the public API with `ex` and options objects.
3. Write the summary, `@param`, `@returns`, `@throws`, ``@see SymPy `sympy....` ``
   and `@example` (see `factor` in `packages/symjs/src/polys/sympoly.ts`).
4. Run `bun run docs:examples <file>`. Where symjs's result differs from SymPy's,
   the example shows symjs's result and `@remarks` gives SymPy's.
