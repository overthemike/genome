# genome/protocol: specification

Version 1. Implemented in `src/protocol.ts` and exported as `genome/protocol`. The
cases in [`spec/vectors.json`](../spec/vectors.json) are the contract: every
implementation (this one, genome-rs, the proxy-analytics SDK) must reproduce them exactly.

## What it's for

A sender (a proxy, a server) removes fields from a JSON value it's about to send. The
receiver must be able to tell, without having seen the value before, exactly what was
removed, and check that the two sides agree. If anything doesn't add up, the receiver falls
back to asking for the unfiltered value. The worst case is "not filtered", never "wrong data".

## Structure IDs

All participants compute structure IDs with genome and these options (`PROTOCOL_CONFIG`):

| Option | Value | Why |
|---|---|---|
| `ignoreArrayLength` | `true` | A list of 19 items and one of 20 have the same structure. |
| `newIdOnCollision` | `false` | IDs depend on structure only, never on what was hashed before. |
| `cache` | `false` | Values are hashed as they are, including after placeholders are added. |

Structure IDs never contain `~`.

## Paths

The same syntax as proxy-analytics, so a dashboard field, a filter rule and an ID entry are
the same string.

| Form | Means |
|---|---|
| `price` | the key `price` |
| `vendor.name` | `name` inside `vendor` |
| `items[*].price` | `price` in every element of the array `items` |
| `[*].price` | the same, for a top-level array |
| `byId.{*}.name` | `name` in every value of the object `byId` (objects keyed by IDs) |
| `["a.b"]`, `["x y"][""]` | keys that don't match `^[A-Za-z_$][\w$-]*$` are written as JSON strings in brackets, with no dot before the bracket |

A path has exactly one valid spelling. Non-canonical spellings, such as `["price"]` for
`price`, are rejected. A path to remove must end in a key, not `[*]` or `{*}`.

## Leaf types

Only leaves can be removed: values with no structure inside them. Each has a one-letter code
and a placeholder.

| Type | Code | Placeholder |
|---|---|---|
| string | `s` | `""` |
| number | `n` | `0` |
| boolean | `b` | `false` |
| null | `z` | `null` |
| empty object `{}` | `o` | `{}` |
| empty array `[]` | `a` | `[]` |

## IDs on the wire

```
id      = base [ "~" entries ]
entries = entry *( "," entry )
entry   = encoded-path ":" code
```

- `base` is the structure ID of the value the receiver will rebuild: the **unfiltered**
  value's, except when a null-or-something field was removed (see the sender's rules).
- Entries are sorted (plain string order of the encoded entries) and unique. With nothing
  removed, the ID is just `base`.
- In `encoded-path`, these are percent-encoded as UTF-8 bytes with upper-case hex: `%`, `,`,
  `:`, `~`, space, control characters and every non-ASCII character. Nothing else is encoded.
  The ID is therefore plain printable ASCII and safe in an HTTP header.
- An ID is only valid in its canonical form: parsing it and formatting it again must give
  the same string. Anything else is malformed.

Example: `L0:7773799251-L1:3089145067-L2:12705298399-L3:11~items[*].sku:s`

## Sender: `filter(value, paths)`

For each requested path, in sorted order and without duplicates, in **this** value:

| Outcome | When |
|---|---|
| `invalid-path` | not canonical path syntax, or doesn't end in a key |
| `not-everywhere` | some branch doesn't reach the key: a missing key, an element without it, a non-object where an object was expected |
| `absent` | the path can't occur in this value at all, e.g. the array is empty |
| `not-a-leaf` | the key holds an object or array with contents |
| `mixed-types` | the key holds different leaf types in different places, other than null and one other type |
| removed as null | the key holds null in some places and one other leaf type in the rest |
| removed | otherwise: the key is removed everywhere the path reaches |

Rules:
- A path is removed only if putting a placeholder of one type back everywhere it can occur
  gives a value the field can hold everywhere. That's what the skip reasons protect. A field
  of one type gets its own type back, which restores the original structure exactly.
- A field that is null in some places and one other type in the rest is removed with type
  `null` (`z`): the receiver puts null back everywhere, a value the field already holds. The
  rebuilt value's structure then differs from the input's wherever a value became null, so
  `base` is computed from the rebuilt value: fill the filtered value (as the receiver will)
  and hash that. For every other removal the two are the same, so `base` is the input's
  structure ID.
- Containers left empty by a removal stay in place, as `{}`. They're never pruned.
- The input is never modified. Only containers on the way to a change are copied.
- A key named `__proto__` is an ordinary field: writes use `defineProperty`, never assignment.

The result is the filtered value, its ID (`base` plus the removed entries), the removed paths
and the skipped paths with reasons.

## Receiver: `verify(value, id)`

1. Parse the ID. If it's malformed, fail with `malformed-id`.
2. Fill: at each removed path, wherever the key is **absent**, put the placeholder for its
   type. A value that is present always wins, so an unfiltered value passes through
   unchanged (and fails step 3 if a null-or-something field was removed, since its values
   aren't the nulls `base` describes). An entry with nowhere to go (its parent doesn't exist)
   adds nothing.
3. Hash the filled value. If it isn't `base`, fail with `structure-mismatch`.
4. Otherwise, succeed with the filled value.

**On any failure, request the unfiltered value.** Never use a value that failed verification.

## Not in version 1

- **Removing objects or arrays with contents.** You can only remove their leaves, which
  leaves `{}` behind. Restoring a whole subtree would need its structure in the ID.
- **Values-only encoding** (sending values without keys). It will build on the same paths
  and leaf types: the layout of a filtered value is the layout of `base` minus the removed
  paths.
- With `ignoreArrayLength`, genome takes element value types from the first element of each
  shape, so `[{ "v": 1 }, { "v": null }]` and `[{ "v": null }, { "v": 1 }]` get different
  IDs. Filtering never removes a mixed-type path (`mixed-types`), and a null-or-something
  path is hashed as rebuilt (all null), so this doesn't affect the protocol.

## Test vectors

`spec/vectors.json` holds inputs, requested paths and every expected output: base, ID,
filtered value, removed, skipped and the restored value. Regenerate it only on purpose
(`pnpm vectors`), because other implementations are tested against it. A change to it is a
change to the protocol.
