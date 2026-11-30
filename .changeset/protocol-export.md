---
"genome": minor
---

New `genome/protocol` export: `filter`, `verify`, `fill`, `typedPaths`, `structureId`, `formatId` and `parseId` for removing fields from a JSON value in a way the receiver can verify, using IDs of the form `<structure id>~<path>:<type>,…`. Specification in docs/protocol.md; shared test vectors ship as `genome/spec/vectors.json`.
