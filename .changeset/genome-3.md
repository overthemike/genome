---
"genome": major
---

IDs carry a version marker, compact IDs are 64-bit, and the protocol helpers moved out.

- Every structure ID starts with `g3:` (`g3:L0:…-L1:…`, `g3:{}`, `g3:[]`). The hashes after the marker are the same as in 2.x. The marker changes only when IDs for the same value change, so IDs with the same marker can be compared across processes and genome versions. `spec/ids.json` lists golden IDs that the tests check.
- `getCompactId` returns `g3c:` and 16 hex characters: the XXH64 hash of the full ID. In 2.x it returned an unpadded xxHash32. New: `compactStructureId(id)` compacts an ID you already have, and `parseIdVersion(id)` reads the marker.
- `getCompactInfo` no longer changes the cached result of `getStructureInfo`.
- `genome/protocol` and `genome/spec/vectors.json` are removed. The protocol is now `@proxy-analytics/protocol`.
