import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fill, filter, formatId, parseId, structureId, typedPaths, verify } from '../src/protocol'

const deepFreeze = <T>(value: T): T => {
	if (typeof value === 'object' && value !== null) {
		for (const child of Object.values(value)) deepFreeze(child)
		Object.freeze(value)
	}
	return value
}

const product = () => ({
	id: 7,
	name: 'Lamp',
	price: { amount: 19.99, currency: 'USD' },
	vendor: { name: 'Acme', internalCode: 'X-1', notes: null },
	tags: ['home', 'light'],
	meta: {},
})

describe('typedPaths', () => {
	it('lists every leaf with its type, sorted', () => {
		expect(typedPaths(product())).toEqual([
			{ path: 'id', type: 'number' },
			{ path: 'meta', type: 'emptyObject' },
			{ path: 'name', type: 'string' },
			{ path: 'price.amount', type: 'number' },
			{ path: 'price.currency', type: 'string' },
			{ path: 'tags[*]', type: 'string' },
			{ path: 'vendor.internalCode', type: 'string' },
			{ path: 'vendor.name', type: 'string' },
			{ path: 'vendor.notes', type: 'null' },
		])
	})

	it('merges array elements and lists a path once per type it has', () => {
		expect(typedPaths([{ a: 1 }, { a: null, b: true }])).toEqual([
			{ path: '[*].a', type: 'null' },
			{ path: '[*].a', type: 'number' },
			{ path: '[*].b', type: 'boolean' },
		])
	})

	it('quotes keys that are not simple identifiers', () => {
		expect(
			typedPaths({ 'a.b': 1, 'x y': { '': 2 }, '1st': 3, ok_$: 4 }).map((p) => p.path),
		).toEqual(['["1st"]', '["a.b"]', '["x y"][""]', 'ok_$'])
	})
})

describe('filter', () => {
	it('removes leaves and labels the value with what it removed', () => {
		const input = deepFreeze(product()) // filter must not modify its input
		const r = filter(input, ['vendor.internalCode', 'vendor.notes'])
		expect(r.value).toEqual({ ...product(), vendor: { name: 'Acme' } })
		expect(r.removed).toEqual([
			{ path: 'vendor.internalCode', type: 'string' },
			{ path: 'vendor.notes', type: 'null' },
		])
		expect(r.id).toBe(`${structureId(product())}~vendor.internalCode:s,vendor.notes:z`)
		expect(r.skipped).toEqual([])
	})

	it('reaches into every array element', () => {
		const list = { items: [product(), product(), product()] }
		const r = filter(list, ['items[*].vendor.internalCode'])
		expect(
			(r.value as { items: { vendor: object }[] }).items.every(
				(p) => !('internalCode' in p.vendor),
			),
		).toBe(true)
		expect(r.removed).toEqual([{ path: 'items[*].vendor.internalCode', type: 'string' }])
	})

	it('reaches into every entry of an object keyed by IDs', () => {
		const byId = { byId: { a1: { name: 'x', secret: 's' }, b2: { name: 'y', secret: 't' } } }
		const r = filter(byId, ['byId.{*}.secret'])
		expect(r.value).toEqual({ byId: { a1: { name: 'x' }, b2: { name: 'y' } } })
		expect(verify(r.value, r.id).ok).toBe(true)
	})

	it('keeps what it cannot safely remove, and says why', () => {
		const r = filter(
			{
				obj: { a: 1 },
				list: [{ x: 1 }, { y: 2 }],
				mixed: [{ v: 1 }, { v: 'one' }],
				empty: [],
			},
			['obj', 'list[*].x', 'mixed[*].v', 'empty[*].z', 'nope', 'list[*]', 'not a path!'],
		)
		expect(r.removed).toEqual([])
		expect(Object.fromEntries(r.skipped.map((s) => [s.path, s.reason]))).toEqual({
			obj: 'not-a-leaf',
			'list[*].x': 'not-everywhere',
			'mixed[*].v': 'mixed-types',
			'empty[*].z': 'absent',
			nope: 'not-everywhere',
			'list[*]': 'invalid-path',
			'not a path!': 'invalid-path',
		})
	})

	it('only accepts the canonical spelling of a path', () => {
		expect(filter({ a: 1 }, ['["a"]']).skipped).toEqual([{ path: '["a"]', reason: 'invalid-path' }])
	})

	it('gives the same ID whatever order or duplication the paths come in', () => {
		const a = filter(product(), ['vendor.notes', 'id', 'vendor.notes'])
		const b = filter(product(), ['id', 'vendor.notes'])
		expect(a.id).toBe(b.id)
	})

	it('treats a "__proto__" key as an ordinary field', () => {
		const input = JSON.parse('{"__proto__": {"x": 1}, "keep": "y", "drop": "z"}')
		const r = filter(input, ['drop'])
		const out = r.value as Record<string, unknown>
		expect(Object.getPrototypeOf(out)).toBe(Object.prototype)
		expect(Object.hasOwn(out, '__proto__')).toBe(true)
		expect(verify(out, r.id).ok).toBe(true)
	})
})

describe('IDs', () => {
	it('are plain ASCII even for non-ASCII and special keys', () => {
		const r = filter({ 'größe~,:': 1, 名前: 'x', ok: true }, ['["größe~,:"]', '["名前"]'])
		expect(r.id).toMatch(/^[\x20-\x7e]+$/)
		expect(parseId(r.id)?.removed).toEqual(r.removed)
	})

	it('without removals are just the structure ID', () => {
		expect(filter(product(), []).id).toBe(structureId(product()))
		expect(parseId(structureId(product()))).toEqual({ base: structureId(product()), removed: [] })
	})

	it('reject anything malformed or non-canonical', () => {
		const base = structureId(product())
		for (const bad of [
			'',
			`${base}~`,
			`~a:s`,
			`${base}~a`,
			`${base}~a:q`,
			`${base}~:s`,
			`${base}~b:s,a:s`, // not sorted
			`${base}~a:s,a:s`, // duplicate
			`${base}~%E0%A4%A:s`, // bad percent-encoding
		]) {
			expect(parseId(bad), bad).toBeUndefined()
		}
		expect(
			formatId(base, [
				{ path: 'b', type: 'string' },
				{ path: 'a', type: 'string' },
			]),
		).toBe(`${base}~a:s,b:s`)
	})
})

describe('verify', () => {
	it('restores the structure of the unfiltered value', () => {
		const r = filter(product(), ['vendor.internalCode', 'meta', 'price.currency'])
		const v = verify(r.value, r.id)
		expect(v.ok).toBe(true)
		if (v.ok) {
			expect(v.value).toEqual({
				...product(),
				vendor: { name: 'Acme', notes: null, internalCode: '' },
				price: { amount: 19.99, currency: '' },
			})
		}
	})

	it('lets real values win: an unfiltered value with a suffixed ID passes unchanged', () => {
		const original = product()
		const { id } = filter(original, ['vendor.internalCode'])
		const v = verify(original, id)
		expect(v.ok && v.value).toBe(original)
	})

	it('fails on a wrong type or a missing entry', () => {
		const r = filter(product(), ['vendor.internalCode', 'id'])
		const base = structureId(product())
		expect(verify(r.value, `${base}~id:s,vendor.internalCode:s`)).toEqual({
			ok: false,
			reason: 'structure-mismatch',
		})
		expect(verify(r.value, `${base}~vendor.internalCode:s`)).toEqual({
			ok: false,
			reason: 'structure-mismatch',
		})
		expect(verify(r.value, 'garbage~~')).toEqual({ ok: false, reason: 'malformed-id' })
	})

	it('ignores an entry with nowhere to go: the structure still has to match', () => {
		const r = filter(product(), ['id'])
		const base = structureId(product())
		const v = verify(r.value, `${base}~id:n,nothing.here:s`)
		expect(v.ok).toBe(true)
		// ...but a placeholder for it never appears out of thin air
		expect(v.ok && (v.value as Record<string, unknown>).nothing).toBeUndefined()
	})

	it('does not depend on array length', () => {
		const a = filter({ items: [product()] }, ['items[*].vendor.internalCode'])
		const b = filter({ items: [product(), product(), product()] }, ['items[*].vendor.internalCode'])
		expect(a.id).toBe(b.id)
		expect(verify(b.value, a.id).ok).toBe(true)
	})

	it('handles a field that is null in this response but a string elsewhere', () => {
		const r = filter({ nick: null, name: 'a' }, ['nick'])
		expect(r.id.endsWith('~nick:z')).toBe(true)
		expect(verify(r.value, r.id).ok).toBe(true)
	})

	it('removes a field that is null in some elements and a value in others, as null', () => {
		const valueFirst = {
			items: [
				{ id: 1, restock: '2026-12-10' },
				{ id: 2, restock: null },
			],
		}
		const nullFirst = {
			items: [
				{ id: 1, restock: null },
				{ id: 2, restock: '2026-12-10' },
			],
		}
		const a = filter(valueFirst, ['items[*].restock'])
		const b = filter(nullFirst, ['items[*].restock'])
		expect(a.removed).toEqual([{ path: 'items[*].restock', type: 'null' }])
		expect(a.skipped).toEqual([])
		expect(a.value).toEqual({ items: [{ id: 1 }, { id: 2 }] })
		// Whichever comes first, the receiver rebuilds the same thing and it verifies.
		expect(a.id).toBe(b.id)
		for (const r of [a, b]) {
			const v = verify(r.value, r.id)
			expect(v.ok && v.value).toEqual({
				items: [
					{ id: 1, restock: null },
					{ id: 2, restock: null },
				],
			})
		}
	})

	it('hashes what the receiver rebuilds, only when nulls replace values', () => {
		const input = {
			items: [
				{ restock: '2026-12-10', sku: 'a' },
				{ restock: null, sku: 'b' },
			],
		}
		const r = filter(input, ['items[*].restock', 'items[*].sku'])
		const v = verify(r.value, r.id)
		expect(v.ok).toBe(true)
		expect(parseId(r.id)?.base).toBe(structureId(v.ok ? v.value : undefined))
		expect(parseId(r.id)?.base).not.toBe(structureId(input))
		// One type everywhere: the input's own structure, as always.
		const plain = filter(input, ['items[*].sku'])
		expect(parseId(plain.id)?.base).toBe(structureId(input))
	})

	it('still skips a field with null and two other types', () => {
		const r = filter({ items: [{ v: 1 }, { v: 'one' }, { v: null }] }, ['items[*].v'])
		expect(r.removed).toEqual([])
		expect(r.skipped).toEqual([{ path: 'items[*].v', reason: 'mixed-types' }])
	})

	it('fills nulls into empty objects and arrays too', () => {
		const r = filter({ items: [{ meta: {} }, { meta: null }] }, ['items[*].meta'])
		expect(r.removed).toEqual([{ path: 'items[*].meta', type: 'null' }])
		expect(verify(r.value, r.id).ok).toBe(true)
	})

	it('fill never modifies its input', () => {
		const filtered = deepFreeze({ vendor: { name: 'Acme' } })
		expect(() => fill(filtered, [{ path: 'vendor.code', type: 'string' }])).not.toThrow()
	})
})

/** Whether a removal put nulls where the input had other values (a null-or-something field). */
const replacesValues = (
	value: unknown,
	removed: readonly { path: string; type: string }[],
): boolean => {
	const found = typedPaths(value)
	return removed.some(
		({ path, type }) => type === 'null' && found.some((p) => p.path === path && p.type !== 'null'),
	)
}

describe('properties (random JSON)', () => {
	const json = fc.letrec((tie) => ({
		value: fc.oneof(
			{ depthSize: 'small', withCrossShrink: true },
			fc.oneof(
				fc.string(),
				fc.integer(),
				fc.double({ noNaN: true, noDefaultInfinity: true }),
				fc.boolean(),
				fc.constant(null),
			),
			tie('array'),
			tie('object'),
		),
		array: fc.array(tie('value'), { maxLength: 4 }),
		object: fc.dictionary(fc.string({ maxLength: 6 }), tie('value'), { maxKeys: 5 }),
	})).value

	it('whatever is removed, the receiver restores the original structure', () => {
		fc.assert(
			fc.property(json, fc.infiniteStream(fc.boolean()), (value, picks) => {
				const candidates = [...new Set(typedPaths(value).map((p) => p.path))].filter(
					() => picks.next().value,
				)
				const r = filter(value, candidates)
				const v = verify(r.value, r.id)
				expect(v.ok).toBe(true)
				// and nothing that was removed is still there
				for (const { path } of r.removed)
					expect(typedPaths(r.value).some((p) => p.path === path)).toBe(false)
			}),
			{ numRuns: 500 },
		)
	})

	it('an unfiltered value verifies against its own filtered ID, unless nulls replaced values', () => {
		fc.assert(
			fc.property(json, (value) => {
				const r = filter(
					value,
					typedPaths(value).map((p) => p.path),
				)
				if (replacesValues(value, r.removed)) return
				const v = verify(value, r.id)
				expect(v.ok && v.value).toBe(value)
			}),
			{ numRuns: 300 },
		)
	})

	it('IDs always round-trip through parseId, carrying the rebuilt structure', () => {
		fc.assert(
			fc.property(json, (value) => {
				const r = filter(
					value,
					typedPaths(value).map((p) => p.path),
				)
				const base = structureId(fill(r.value, r.removed))
				expect(parseId(r.id)).toEqual({ base, removed: r.removed })
				if (!replacesValues(value, r.removed)) expect(base).toBe(structureId(value))
			}),
			{ numRuns: 300 },
		)
	})

	// Lists of records whose field is sometimes null: the case random JSON rarely makes.
	const nullableList = fc
		.array(
			fc.record({
				id: fc.integer(),
				v: fc.oneof(fc.constant(null), fc.string()),
				w: fc.oneof(fc.constant(null), fc.integer()),
			}),
			{ minLength: 1, maxLength: 6 },
		)
		.map((items) => ({ items }))

	it('null-or-something fields always verify, in any order', () => {
		fc.assert(
			fc.property(nullableList, (value) => {
				const r = filter(value, ['items[*].v', 'items[*].w'])
				expect(r.skipped).toEqual([])
				const v = verify(r.value, r.id)
				expect(v.ok).toBe(true)
				const reversed = filter({ items: [...value.items].reverse() }, ['items[*].v', 'items[*].w'])
				expect(reversed.id).toBe(r.id)
			}),
			{ numRuns: 300 },
		)
	})
})
