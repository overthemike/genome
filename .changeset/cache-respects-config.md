---
"genome": patch
---

Cached IDs now respect the options they were computed with: hashing the same object with and without `ignoreArrayLength` no longer returns the other mode's ID, and `getStructureInfo` honours `ignoreArrayLength`. New `cache: false` option hashes an object as it is right now (e.g. after mutating it) without reading or filling the caches.
