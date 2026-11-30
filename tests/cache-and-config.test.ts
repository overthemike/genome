import { beforeEach, describe, expect, it } from 'vitest'
import { generateStructureId, getStructureInfo, resetState } from '../src/index'

beforeEach(() => resetState())

describe('caching respects the options asked for', () => {
	it('hashing one object in both array modes gives each mode its own ID', () => {
		const obj = { items: [1, 2, 3] }
		const byLength = generateStructureId(obj)
		const byShape = generateStructureId(obj, { ignoreArrayLength: true })
		expect(byShape).toBe(generateStructureId({ items: [9] }, { ignoreArrayLength: true }))
		expect(byLength).toBe(generateStructureId({ items: [7, 8, 9] }))
		expect(byShape).not.toBe(byLength)
		// and asking again (now cached) still gives the right one per mode
		expect(generateStructureId(obj)).toBe(byLength)
		expect(generateStructureId(obj, { ignoreArrayLength: true })).toBe(byShape)
	})

	it('getStructureInfo honours ignoreArrayLength', () => {
		const a = getStructureInfo({ items: [1, 2, 3] }, { ignoreArrayLength: true })
		const b = getStructureInfo({ items: [1] }, { ignoreArrayLength: true })
		expect(a.id).toBe(b.id)
		expect(getStructureInfo({ items: [1, 2, 3] }).id).not.toBe(getStructureInfo({ items: [1] }).id)
	})

	it('cache: false hashes the object as it is now, after a mutation', () => {
		const obj: Record<string, unknown> = { a: 1 }
		const before = generateStructureId(obj)
		obj.b = 'added'
		expect(generateStructureId(obj)).toBe(before) // cached, by design
		const fresh = generateStructureId(obj, { cache: false })
		expect(fresh).not.toBe(before)
		expect(fresh).toBe(generateStructureId({ a: 2, b: 'x' }))
	})

	it('cache: false neither reads nor fills the caches', () => {
		const obj = { a: 1 }
		const uncached = generateStructureId(obj, { cache: false })
		;(obj as Record<string, unknown>).b = true
		// Nothing was cached by the first call, so the default call sees the mutation.
		expect(generateStructureId(obj)).not.toBe(uncached)
	})
})
