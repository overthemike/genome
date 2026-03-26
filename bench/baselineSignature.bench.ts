import { bench, describe, beforeEach } from "vitest"
import { generateStructureId, resetState } from '../src/index'
import complexNestedObject from "./largeobj"

const testObjects = {
	small: { name: "John", age: 30 },
	medium: {
		name: "John",
		age: 30,
		address: {
			street: "123 Main St",
			city: "Anytown",
			zip: "12345",
		},
		hobbies: ["reading", "coding"],
	},
	large: {
		users: Array.from({ length: 100 }, (_, i) => ({
			id: i,
			name: `User ${i}`,
			email: `user${i}@example.com`,
			profile: {
				age: 20 + (i % 50),
				preferences: {
					theme: i % 2 === 0 ? "dark" : "light",
					notifications: i % 3 === 0,
				},
			},
		})),
	},
	nested: {
		level1: {
			level2: {
				level3: {
					level4: {
						level5: {
							data: "deep nesting",
						},
					},
				},
			},
		},
	},
	array: Array.from({ length: 1000 }, (_, i) => i),
	mixed: {
		string: "hello",
		number: 42,
		boolean: true,
		null: null,
		undefined: undefined,
		array: [1, 2, 3],
		object: { nested: true },
	},
}

function baselineShapeSig(obj: unknown): string {
  const seen = new WeakMap<object, number>();
  let idSeq = 0;

  function sig(x: unknown): string {
    if (x === null) return 'null';
    const t = typeof x;
    if (t !== 'object') return t;

    if (x instanceof Date) return 'Date';
    if (x instanceof Map) return 'Map';
    if (x instanceof Set) return 'Set';
    if (x instanceof RegExp) return 'RegExp';
    if (x instanceof Error) return `Error(${x.name})`;

    const o = x as Record<string, unknown>;
    const seenId = seen.get(o);
    if (seenId !== undefined) return `#${seenId}`;
    seen.set(o, idSeq++);

    if (Array.isArray(o)) return `arr[${o.map(sig).join(',')}]`;

    const keys = Object.keys(o).sort();
    const parts: string[] = [];
    for (const k of keys) parts.push(`${k}:${sig(o[k])}`);
    return `{${parts.join('|')}}`;
  }

  return sig(obj);
}

describe("Hash Function Benchmarks", () => {
	describe("Small Object", () => {
		beforeEach(() => {
			resetState()
		})

		bench("baselineShapeSig", () => {
			baselineShapeSig(testObjects.small)
		})

		bench("generateStructureId", () => {
			generateStructureId(testObjects.small)
		})
	})

	describe("Medium Object", () => {
		beforeEach(() => {
			resetState()
		})

		bench("baselineShapeSig", () => {
			baselineShapeSig(testObjects.medium)
		})

		bench("generateStructureId", () => {
			generateStructureId(testObjects.medium)
		})
	})

	describe("Large Object (100 users)", () => {
		beforeEach(() => {
			resetState()
		})

		bench("baselineShapeSig", () => {
			baselineShapeSig(testObjects.large)
		})

		bench("generateStructureId", () => {
			generateStructureId(testObjects.large)
		})
	})

	describe("Deeply Nested Object", () => {
		beforeEach(() => {
			resetState()
		})

		bench("baselineShapeSig", () => {
			baselineShapeSig(testObjects.nested)
		})

		bench("generateStructureId", () => {
			generateStructureId(testObjects.nested)
		})
	})

	describe("Large Array (1000 items)", () => {
		beforeEach(() => {
			resetState()
		})

		bench("baselineShapeSig", () => {
			baselineShapeSig(testObjects.array)
		})

		bench("generateStructureId", () => {
			generateStructureId(testObjects.array)
		})
	})

	describe("Mixed Types Object", () => {
		beforeEach(() => {
			resetState()
		})

		bench("baselineShapeSig", () => {
			baselineShapeSig(testObjects.mixed)
		})

		bench("generateStructureId", () => {
			generateStructureId(testObjects.mixed)
		})
	})

	describe("Complex nested object", () => {
		bench("baselineShapeSig", () => {
			baselineShapeSig(complexNestedObject)
		})

		bench("generateStructureId", () => {
			generateStructureId(complexNestedObject)
		})
	})
})
