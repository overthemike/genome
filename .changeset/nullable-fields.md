---
"genome": minor
---

`filter` now removes fields that are null in some places and one other type in the rest (a nullable field in a list), with `null` as the placeholder, instead of skipping them as `mixed-types`. For those IDs the structure part describes the rebuilt value (all null), so `verify` passes whichever element comes first. Every other ID is unchanged, and existing receivers verify the new IDs without upgrading.
