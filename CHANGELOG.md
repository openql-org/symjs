# Changelog

All notable changes to the published packages of this repository
(`@symjs/symjs` and `@symjs/mathjs`) are recorded in this file. The packages
are released together with the same version number. `@symjs/physics-quantum`
is not published yet.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the packages follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
While the version is 0.x, a minor or patch release may change the public API;
renamed exports keep their old name as a deprecated alias until 1.0.

## [Unreleased]

## [0.0.1] - 2026-12-13

### Added

- `@symjs/symjs`: first release of the TypeScript port of SymPy 1.14.0, with the
  mpmath parts it needs. The README lists what is ported, the differences from
  Python SymPy and the current limitations.
- `@symjs/mathjs`: conversion between symjs and math.js values, expressions and
  matrices, without depending on math.js.

[Unreleased]: https://github.com/openql-org/symjs/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/openql-org/symjs/releases/tag/v0.0.1
