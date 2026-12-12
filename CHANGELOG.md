# genome

## 3.0.0

### Major Changes

- e1d513d: IDs carry a version marker, compact IDs are 64-bit, and the protocol helpers moved out.
  
  - Every structure ID starts with `g3:` (`g3:L0:…-L1:…`, `g3:{}`, `g3:[]`). The hashes after the marker are the same as in 2.x. The marker changes only when IDs for the same value change, so IDs with the same marker can be compared across processes and genome versions. `spec/ids.json` lists golden IDs that the tests check.
  - `getCompactId` returns `g3c:` and 16 hex characters: the XXH64 hash of the full ID. In 2.x it returned an unpadded xxHash32. New: `compactStructureId(id)` compacts an ID you already have, and `parseIdVersion(id)` reads the marker.
  - `getCompactInfo` no longer changes the cached result of `getStructureInfo`.
  - `genome/protocol` and `genome/spec/vectors.json` are removed. The protocol is now `@proxy-analytics/protocol`.

## 2.2.0

### Minor Changes

- 6dcbdc2: `filter` now removes fields that are null in some places and one other type in the rest (a nullable field in a list), with `null` as the placeholder, instead of skipping them as `mixed-types`. For those IDs the structure part describes the rebuilt value (all null), so `verify` passes whichever element comes first. Every other ID is unchanged, and existing receivers verify the new IDs without upgrading.

## 2.1.0

### Minor Changes

- 90096f4: New `genome/protocol` export: `filter`, `verify`, `fill`, `typedPaths`, `structureId`, `formatId` and `parseId` for removing fields from a JSON value in a way the receiver can verify, using IDs of the form `<structure id>~<path>:<type>,…`. Specification in docs/protocol.md; shared test vectors ship as `genome/spec/vectors.json`.

### Patch Changes

- 7f76232: Cached IDs now respect the options they were computed with: hashing the same object with and without `ignoreArrayLength` no longer returns the other mode's ID, and `getStructureInfo` honours `ignoreArrayLength`. New `cache: false` option hashes an object as it is right now (e.g. after mutating it) without reading or filling the caches.

## 2.0.0

### Major Changes

- ac23706: genome is a TypeScript library again. Versions 1.0.3 to 1.0.13 were an experimental WebAssembly build with a different API; 2.0 drops it: no `init()` step, and `generateStructureId(value)`, `getStructureInfo`, `getCompactId` and `setStructureIdConfig` take plain values instead of JSON strings. See "Upgrading from 1.x" in the README. Ships ESM and CommonJS builds, each with matching type declarations, and requires Node.js 20 or later.
