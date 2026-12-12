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

### Added

- `@symjs/symjs`: first release of the TypeScript port of SymPy 1.14.0, with the
  mpmath parts it needs. The README lists what is ported, the differences from
  Python SymPy and the current limitations.
- `@symjs/mathjs`: conversion between symjs and math.js values, expressions and
  matrices, without depending on math.js.
