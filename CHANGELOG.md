# genome

## 2.0.0

### Major Changes

- ac23706: genome is a TypeScript library again. Versions 1.0.3 to 1.0.13 were an experimental WebAssembly build with a different API; 2.0 drops it: no `init()` step, and `generateStructureId(value)`, `getStructureInfo`, `getCompactId` and `setStructureIdConfig` take plain values instead of JSON strings. See "Upgrading from 1.x" in the README. Ships ESM and CommonJS builds, each with matching type declarations, and requires Node.js 20 or later.
