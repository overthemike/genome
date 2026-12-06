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

// Generate a unique ID based on the object structure and it's properties' types
const id = generateStructureId(user) // L0:3713-L1:5761-L2:13827

// Generate a unique ID and then hash that value
const hashed = getCompactId(user) // cd76ea96

// Get info on what a structure would be without generating
const {
  id,         // L0:541598767187353870402585606-L1:1547425049106725343623905933-L2:10
  levels,     // 3
  collisions  // 0     ID collisions - same object structure already ran through generator
} = getStructureInfo(user)

// Get info for a compact id
const {
  id,         // cd76ea96
  levels,     // 3
  collisions  // 0     ID collisions - same object structure already ran through generator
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

console.log(id1); // "L0:0-L1:5"
console.log(id2); // "L0:1-L1:5"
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

## Protocol helpers: `genome/protocol`

Helpers for removing fields from a JSON value in a way the receiver can verify. A sender (a
proxy, an API) filters a value and labels it with an ID naming exactly what it took out. The
receiver puts typed placeholders back and checks that the result has the original structure.
If it doesn't, it falls back to asking for the full value.

```typescript
import { filter, verify } from 'genome/protocol'

// Sender
const { value, id, skipped } = filter(order, ['items[*].internalCode', 'customer.notes'])
// id: "L0:…-L3:11~customer.notes:z,items[*].internalCode:s"  (plain ASCII, header-safe)
// skipped: paths that couldn't be removed safely, with the reason

// Receiver
const result = verify(value, id)
if (result.ok) use(result.value) // placeholders ('' / 0 / false / null / {} / []) restored
else refetchUnfiltered()
```

| Export | What it does |
|---|---|
| `filter(value, paths)` | Removes the paths that are safe to remove (leaves of one type, or null plus one type, present everywhere the path reaches). Returns `{ value, id, removed, skipped }`. Never modifies the input. |
| `verify(value, id)` | Restores placeholders where keys are missing (real values always win) and checks the structure. Returns `{ ok: true, value, removed }` or `{ ok: false, reason }`. |
| `fill(value, removed)` | Just the placeholder step. |
| `typedPaths(value)` | Every leaf path with its type, sorted. |
| `structureId(value)` | Structure ID with the protocol's options: array length ignored, no caching. |
| `formatId` / `parseId` | Build and read IDs. `parseId` rejects anything malformed or non-canonical. |

Paths use the proxy-analytics syntax: `price`, `items[*].price`, `byId.{*}.name`, `["a.b"]`.
The full rules are in [docs/protocol.md](docs/protocol.md). The shared test vectors ship
with the package as `genome/spec/vectors.json`.

## How It Works

The library uses a bit-wise approach to generate structure IDs:

1. Each JavaScript type gets a unique bit value (`number`, `string`, `object`, etc.)
2. Each property name gets a unique bit value the first time it's encountered
3. These bit values are consistently used for the same types and property names
4. The object is traversed, and hash values are calculated for each level of nesting
5. The final ID is formed by combining these level hashes

This approach ensures:
- Identical structures get identical IDs
- Different structures get different IDs
- The algorithm works correctly with circular references
- Property order doesn't affect the generated ID

## Performance Considerations

- The library maintains a global mapping of property names to bit values, which grows as more unique property names are encountered
- For very large or complex objects, the bit values might become quite large (using BigInt internally)
- Circular references are handled efficiently without stack overflows

## License

MIT
