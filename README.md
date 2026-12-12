![NPM Version](https://img.shields.io/npm/v/genome?style=flat-square&color=%23e8b339)
![GitHub Actions Workflow Status](https://img.shields.io/github/actions/workflow/status/overthemike/genome/ci.yml?style=flat-square&color=%23e8b339)
![npm bundle size](https://img.shields.io/bundlephobia/minzip/genome?style=flat-square&color=%23e8b339)
![NPM License](https://img.shields.io/npm/l/genome?style=flat-square&color=%23e8b339)


# genome

A lightweight, robust library for generating unique identifiers for JavaScript/TypeScript objects based on their structure rather than requiring explicit string keys.

## Purpose

This library provides a solution for scenarios where you need to:

- Persist and rehydrate state without requiring explicit string keys
- Identify structurally identical objects across different instances
- Match objects by their shape rather than by identity or manual keys
- Detect circular references safely

## Installation

```bash
pnpm add genome
```

Requires Node.js 20 or later (or any modern browser). Ships ESM and CommonJS builds with types for both.

### Upgrading from 2.x

3.0 changes what IDs look like, so IDs you stored with 2.x won't match new ones:

| 2.x | 3.x |
|---|---|
| `L0:3713-L1:5761-L2:13827` | `g3:L0:3713-L1:5761-L2:13827` (the same hashes, with a version marker) |
| `{}` and `[]` | `g3:{}` and `g3:[]` |
| `getCompactId` → 8 hex characters (xxHash32) | `g3c:` + 16 hex characters (XXH64 of the full ID) |
| `getCompactInfo` changed the cached result of `getStructureInfo` | returns its own copy |
| `genome/protocol` | moved to [`@proxy-analytics/protocol`](https://github.com/overthemike/proxy-analytics-protocol) |

To keep IDs stored by 2.x working, add `g3:` in front of them. Compact IDs have to be
generated again. Exported state (`exportStructureState`) is unchanged and imports as it is.

### Upgrading from 1.x

Versions 1.0.3 to 1.0.13 were an experimental WebAssembly build with a different API. 2.0 is the TypeScript library again, with no `init()` step and no WebAssembly:

| 1.x (WebAssembly) | 2.x |
|---|---|
| `await init()` | not needed |
| `hash(JSON.stringify(value))` | `generateStructureId(value)` |
| `setConfig(newIdOnCollision, ignoreArrayLength, …)` | `setStructureIdConfig({ newIdOnCollision, ignoreArrayLength })` |
| `reset()` | `resetState()` |
| `compare`, `compareValues`, `ignoreValueTypes` | not available in 2.0 |

IDs produced by the 1.x build may differ from 2.x IDs, so don't compare IDs persisted by 1.x with new ones.

## Basic Usage
```typescript
import { generateStructureId, getCompactId } from 'genome';

// Example object
const user = {
  name: 'John',
  age: 30,
  preferences: {
    theme: 'dark',
    notifications: true
  }
}

// Generate a unique ID based on the object structure and its properties' types
const id = generateStructureId(user) // g3:L0:18177904389-L1:8589301314-L2:10

// The same ID, hashed to a fixed length
const compact = getCompactId(user) // g3c:78504b7cb092c733

// Get info on what a structure would be without generating
const {
  id,             // g3:L0:18177904389-L1:8589301314-L2:10
  levels,         // 3
  collisionCount  // 0     ID collisions - same object structure already ran through generator
} = getStructureInfo(user)

// Get info for a compact id
const {
  id,             // g3c:78504b7cb092c733
  levels,         // 3
  collisionCount  // 0
} = getCompactInfo(user)

// get all of the data being stored about the state - debugging info
const allStructureStateData = exportStructureState()
```

## API Reference

### `generateStructureId(obj: Record<string, any>, config?: StructureIdConfig): string`

Generates a unique ID string based on the structure of the provided object.

- **Parameters**:
  - `obj`: The object to generate an ID for.
  - `config` (optional): Configuration options for ID generation.
- **Returns**: A string representing the structure ID.

### `getCompactId(obj, config?): string`

The structure ID hashed to a fixed length: `g3c:` and 16 hex characters, the XXH64 hash
(seed 0) of the full ID. Use it where length matters, such as an HTTP header or a database
key. The full ID shows which nesting level differs between two structures; a compact one
doesn't.

### `compactStructureId(id: string): string`

Turns a full `g3:` ID into its compact form without the object. A compact ID is returned
unchanged; anything else throws a `TypeError`.

### `parseIdVersion(id: string): { version: number; compact: boolean } | undefined`

Reads the version marker: `parseIdVersion('g3c:…')` is `{ version: 3, compact: true }`.
Returns `undefined` for strings without a marker, such as IDs stored by genome 2.

### `getStructureInfo(obj: Record<string, any>, config?: StructureIdConfig): { id: string; levels: number; collisionCount: number; }`

Provides additional information about the object's structure.

- **Parameters**:
  - `obj`: The object to analyze.
  - `config` (optional): Configuration options for ID generation.
- **Returns**: An object containing:
  - `id`: The structure ID.
  - `levels`: The number of nesting levels in the object.
  - `collisionCount`: The number of times this structure has been encountered.

### `setStructureIdConfig(config: StructureIdConfig): void`

Sets global configuration options for structure ID generation.

- **Parameters**:
  - `config`: The configuration object.

### `getStructureIdConfig(): StructureIdConfig`

Gets the current global configuration.

- **Returns**: A copy of the current global configuration object.

### `resetState(): void`

Resets the internal state of the library, clearing all cached property mappings.

**Note**: You typically don't need to call this unless you want to start fresh with property-to-bit mappings.

### Configuration Options

The `StructureIdConfig` object supports the following options:

```typescript
interface StructureIdConfig {
  newIdOnCollision?: boolean;
}
```

#### `newIdOnCollision` (default: `false`)

When set to `true`, each object with the same structure will receive a unique ID. This is useful when you need to distinguish between different object instances that share the same structure.

```typescript
// Generate a unique ID for each object, even with the same structure
const config = { newIdOnCollision: true };

const obj1 = { name: "John", age: 30 };
const obj2 = { name: "Alice", age: 25 };

const id1 = generateStructureId(obj1, config);
const id2 = generateStructureId(obj2, config);

console.log(id1); // "g3:L0:0-L1:5"
console.log(id2); // "g3:L0:1-L1:5"
console.log(id1 === id2); // false (even though structure is identical)
```

You can set this option globally or per call:

```typescript
// Set globally
setStructureIdConfig({ newIdOnCollision: true });

// Will use global config
const id1 = generateStructureId(obj1);
const id2 = generateStructureId(obj2);

// Override for a specific call
const id3 = generateStructureId(obj3, { newIdOnCollision: false });
```

## When to use `genome`

The `genome` library shines in scenarios where you need to identify and match objects based on their structure rather than explicit keys or instance identity. Here are some ideal use cases:

### State Management Without Explicit Keys

When persisting and rehydrating application state, you often need a way to match stored state with the corresponding objects in your application. Instead of manually maintaining string keys for every object, `genome` automatically generates consistent identifiers based on object structure.

```ts
// Instead of this:
const componentKey = "user-preferences-panel";
storeState(componentKey, preferences);
// Later:
const savedState = getState(componentKey);

// You can do this:
const structureId = generateStructureId(preferences);
storeState(structureId, preferences);
// Later:
const savedState = getState(generateStructureId(preferences));
```

### Memoization and Caching

When implementing memoization patterns, you can use structure-based IDs to cache results based on input structure rather than identity:

```ts
const memoizedResults = new Map<string, any>();

function expensiveCalculation(data: SomeComplexObject) {
  const structureId = generateStructureId(data);
  
  if (memoizedResults.has(structureId)) {
    return memoizedResults.get(structureId);
  }
  
  const result = /* complex calculation */;
  memoizedResults.set(structureId, result);
  return result;
}
```

### Normalizing Data for Storage

When storing objects in databases or state management systems, you can use structural IDs to create consistent references:

```ts
function normalizeForStorage(entities: Record<string, unknown>[]) {
  const normalizedEntities: Record<string, any> = {};
  
  for (const entity of entities) {
    const id = generateStructureId(entity);
    normalizedEntities[id] = entity;
  }
  
  return normalizedEntities;
}
```

### Change detection

Detect changes in object structure without relying on reference equality:

```ts
function hasStructuralChanges(oldObj: object, newObj: object): boolean {
  return generateStructureId(oldObj) !== generateStructureId(newObj);
}
```

### Object Deduplication

Efficiently identify and remove duplicate objects with identical structures:

```ts
function deduplicateByStructure<T>(objects: T[]): T[] {
  const uniqueStructures = new Map<string, T>();
  
  for (const obj of objects) {
    const id = generateStructureId(obj as Record<string, unknown>);
    if (!uniqueStructures.has(id)) {
      uniqueStructures.set(id, obj);
    }
  }
  
  return Array.from(uniqueStructures.values());
}
```

### Unique Per-Instance IDs

When you need to uniquely identify each object instance, even if they share the same structure, you can use the `newIdOnCollision` option:

```ts
function assignUniqueIds<T>(objects: T[]): Map<T, string> {
  const idMap = new Map<T, string>();
  const config = { newIdOnCollision: true };
  
  for (const obj of objects) {
    const id = generateStructureId(obj as Record<string, unknown>, config);
    idMap.set(obj, id);
  }
  
  return idMap;
}
```
### Benefits Over Manual Key Management

- Automatic: No need to manually specify and maintain string keys
- Consistent: Same structure always generates the same ID
- Structural: Changes to object structure are automatically reflected in the ID
- Safe: Handles circular references without issues
- Deterministic: Property order doesn't affect the generated ID

## ID versions

Every ID starts with a version marker: `g3:` for a full ID, `g3c:` for a compact one.
genome promises that **the same value gets the same ID for as long as the marker stays
the same**, in any process, on any machine, and across genome releases.

- The marker changes only when the IDs for the same value change. That is always a major
  release of genome.
- A major release that leaves IDs unchanged keeps the marker. genome 4 may still produce
  `g3:` IDs.
- [`spec/ids.json`](spec/ids.json) lists values with their full and compact IDs. The tests
  check every one, so an accidental change fails CI. Another implementation can test
  against the same file; it ships with the package as `genome/spec/ids.json`.

This is what lets two systems on different genome versions compare IDs: if the markers
match, the IDs are comparable. If they don't, `parseIdVersion` tells you why they differ.

## Protocol helpers moved

`genome/protocol` (removing fields from a JSON value in a way the receiver can verify)
moved to [`@proxy-analytics/protocol`](https://github.com/overthemike/proxy-analytics-protocol)
in genome 3. It depends on genome, and genome no longer knows about it.

## How It Works

The library uses a bit-wise approach to generate structure IDs:

1. Each JavaScript type gets a unique bit value (`number`, `string`, `object`, etc.)
2. Each property name gets a bit value from hashing the name (xxHash32), cached the first time it's encountered, so the same name gets the same value in every process
3. These bit values are consistently used for the same types and property names
4. The object is traversed, and hash values are calculated for each level of nesting
5. The final ID is formed by combining these level hashes

This approach ensures:
- Identical structures get identical IDs
- Different structures get different IDs
- The algorithm works correctly with circular references
- Property order doesn't affect the generated ID

## Performance Considerations

- The library maintains a global mapping of property names to bit values, which grows as more unique property names are encountered. Each name is hashed once; after that, IDs are built from cached bit values only
- `getCompactId` hashes the full ID string once with XXH64, which uses BigInt arithmetic. It costs a little more than `generateStructureId`, once per call
- For very large or complex objects, the bit values might become quite large (using BigInt internally)
- Circular references are handled efficiently without stack overflows

## License

MIT
