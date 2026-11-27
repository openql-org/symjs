Web examples audit tools
=======================

The generated examples/ directory is intentionally ignored by Git. These tools
read live website HTML, not the existing doctest/unittest corpora. Published
examples and derived follow-up checks are recorded separately. SymPy 1.14.0 is
the independent reference oracle. Keep original failure records unchanged and
write subsequent evaluations to failure-review.json.

Requirements: Bun, Node.js 22+, Python with sympy==1.14.0 and beautifulsoup4.

Generate a new set:
  bun run build
  node tools/site-examples/exports.mjs
  python3 -B tools/site-examples/fetch.py
  python3 -B tools/site-examples/extract.py
  python3 -B tools/site-examples/derive.py
  node tools/site-examples/screen.mjs
  node tools/site-examples/write.mjs
  bun run examples:web

HTML and intermediate files are cached in /private/tmp/symjs-web-examples/.
sources.json records URLs, HTML hashes and fetch failures. Extraction failures,
runtime failures and reference mismatches remain visible in separate records.
The passing collection is selected, so its success rate is not a compatibility
percentage for the entire websites or SymPy.

Review original failures after rebuilding the library:
  node tools/site-examples/review.mjs
  node tools/site-examples/review.mjs --refresh-inputs

--refresh-inputs uses newly extracted inputs only if their location and
independently computed reference result agree with the original observation.
Changed reference results are not counted as fixes of an old failure.

Inspect one failure:
  node tools/site-examples/replay.mjs --list eigenvals
  node tools/site-examples/replay.mjs 5

Replay uses the latest reviewed translation when its source and Python example
match the original record. Add --original to inspect the original translation.
To refresh only one downloaded source without running the whole extraction:
  python3 -B tools/site-examples/extract.py --source gochikika

Check the comparison helper (after building the library):
  node --test tools/site-examples/check.test.mjs
  python3 -B -m unittest discover -s tools/site-examples -p test_extract.py

The comparison helper uses exact structure, exact binary rational conversion,
or symbolic simplification to zero. It does not accept sampled numerical
agreement or replace an unevaluated integral with a computed answer.

Pending public API decisions are kept in failure-review.json. Examples include
changing eigenvals()'s legacy default return type, polynomial constructor design,
and callable probability-distribution objects. No default change is made merely
to increase the passing count.
