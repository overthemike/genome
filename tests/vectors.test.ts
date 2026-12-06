import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { filter, parseId, structureId, verify } from '../src/protocol'

interface Vector {
	name: string
	input: unknown
	paths: string[]
	expected: {
		base: string
		id: string
		filtered: unknown
		removed: unknown
		skipped: unknown
		restored: unknown
	}
}

// The shared contract: genome-rs and the proxy-analytics SDK run these same vectors.
const { vectors } = JSON.parse(
	readFileSync(new URL('../spec/vectors.json', import.meta.url), 'utf8'),
) as {
	vectors: Vector[]
}

describe('spec/vectors.json', () => {
	it('has vectors', () => expect(vectors.length).toBeGreaterThan(10))

	for (const v of vectors) {
		it(v.name, () => {
			const r = filter(v.input, v.paths)
			// The rebuilt value's structure: the input's, unless a null-or-something field was removed.
			expect(structureId(v.expected.restored)).toBe(v.expected.base)
			expect(r.id).toBe(v.expected.id)
			expect(r.value).toEqual(v.expected.filtered)
			expect(r.removed).toEqual(v.expected.removed)
			expect(r.skipped).toEqual(v.expected.skipped)
			expect(parseId(r.id)).toEqual({ base: v.expected.base, removed: v.expected.removed })
			const back = verify(v.expected.filtered, v.expected.id)
			expect(back.ok && back.value).toEqual(v.expected.restored)
		})
	}

	it('the same items with different lengths share an ID', () => {
		const one = vectors.find((v) => v.name.endsWith('(1 item)'))
		const three = vectors.find((v) => v.name.endsWith('(3 items)'))
		expect(one?.expected.id).toBe(three?.expected.id)
	})
})
