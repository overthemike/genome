# genome

## 2.1.0

### Minor Changes

- 90096f4: New `genome/protocol` export: `filter`, `verify`, `fill`, `typedPaths`, `structureId`, `formatId` and `parseId` for removing fields from a JSON value in a way the receiver can verify, using IDs of the form `<structure id>~<path>:<type>,…`. Specification in docs/protocol.md; shared test vectors ship as `genome/spec/vectors.json`.

### Patch Changes

- 7f76232: Cached IDs now respect the options they were computed with: hashing the same object with and without `ignoreArrayLength` no longer returns the other mode's ID, and `getStructureInfo` honours `ignoreArrayLength`. New `cache: false` option hashes an object as it is right now (e.g. after mutating it) without reading or filling the caches.

## 2.0.0

### Major Changes

- ac23706: genome is a TypeScript library again. Versions 1.0.3 to 1.0.13 were an experimental WebAssembly build with a different API; 2.0 drops it: no `init()` step, and `generateStructureId(value)`, `getStructureInfo`, `getCompactId` and `setStructureIdConfig` take plain values instead of JSON strings. See "Upgrading from 1.x" in the README. Ships ESM and CommonJS builds, each with matching type declarations, and requires Node.js 20 or later.
