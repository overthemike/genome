import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, test } from 'vitest'
import {
	COMPACT_PREFIX,
	compactStructureId,
	generateStructureId,
	getCompactId,
	getCompactInfo,
	getStructureInfo,
	ID_PREFIX,
	ID_VERSION,
	parseIdVersion,
	resetState,
	setStructureIdConfig,
} from '../src'
import { xxHash64 } from '../src/hash'

interface IdCase {
	name: string
	value: unknown
	ignoreArrayLength?: boolean
	id: string
	compact: string
}

const spec = JSON.parse(readFileSync(new URL('../spec/ids.json', import.meta.url), 'utf8')) as {
	version: number
	cases: IdCase[]
}

beforeEach(() => {
	resetState()
	setStructureIdConfig({ newIdOnCollision: false })
})

describe('spec/ids.json: IDs stay the same within an ID version', () => {
	test('the file is for this ID version', () => {
		expect(spec.version).toBe(ID_VERSION)
	})

	for (const c of spec.cases) {
		test(c.name, () => {
			const config = { ignoreArrayLength: c.ignoreArrayLength ?? false, cache: false }
			expect(generateStructureId(c.value, config)).toBe(c.id)
			expect(getCompactId(c.value, config)).toBe(c.compact)
		})
	}

	test('a fresh process and a warm one agree (key bits are hashed, not counted)', () => {
		const c = spec.cases.find((x) => x.name === 'nested') as IdCase
		generateStructureId({ zebra: 1, apple: { mango: 2 } })
		expect(generateStructureId(c.value, { cache: false })).toBe(c.id)
	})
})

describe('version markers', () => {
	test('prefixes', () => {
		expect(ID_PREFIX).toBe('g3:')
		expect(COMPACT_PREFIX).toBe('g3c:')
	})

	test('every full ID starts with the marker', () => {
		for (const value of [1, 'a', null, undefined, true, {}, [], { a: 1 }, [1, [2]]]) {
			expect(generateStructureId(value)).toMatch(/^g3:/)
		}
	})

	test('getStructureInfo uses the marker too, with and without collision handling', () => {
		expect(getStructureInfo({ a: 1 }).id).toMatch(/^g3:L0:/)
		expect(getStructureInfo({ a: 1 }, { newIdOnCollision: true }).id).toMatch(/^g3:L0:/)
	})

	test('parseIdVersion', () => {
		expect(parseIdVersion('g3:L0:1-L1:1')).toEqual({ version: 3, compact: false })
		expect(parseIdVersion('g3c:ef46db3751d8e999')).toEqual({ version: 3, compact: true })
		expect(parseIdVersion('g12:x')).toEqual({ version: 12, compact: false })
		expect(parseIdVersion('L0:1-L1:1')).toBeUndefined()
		expect(parseIdVersion('{}')).toBeUndefined()
		expect(parseIdVersion('')).toBeUndefined()
	})
})

describe('compact IDs', () => {
	test('g3c: and 16 hex characters, always', () => {
		for (const value of [1, {}, [], { a: 1 }, { deep: { er: { still: [1, 2, 3] } } }]) {
			expect(getCompactId(value)).toMatch(/^g3c:[0-9a-f]{16}$/)
		}
	})

	test('is XXH64 of the full ID', () => {
		const id = generateStructureId({ a: 1 })
		expect(getCompactId({ a: 1 })).toBe(`g3c:${xxHash64(id)}`)
	})

	test('compactStructureId turns a full ID into the compact one', () => {
		const value = { users: [{ id: 1, name: 'a' }] }
		expect(compactStructureId(generateStructureId(value))).toBe(getCompactId(value))
	})

	test('compactStructureId leaves a compact ID alone', () => {
		const compact = getCompactId({ a: 1 })
		expect(compactStructureId(compact)).toBe(compact)
	})

	test('compactStructureId rejects strings that are not g3 IDs', () => {
		expect(() => compactStructureId('L0:1-L1:1')).toThrow(TypeError)
		expect(() => compactStructureId('g2:L0:1')).toThrow(TypeError)
	})

	test('getCompactInfo does not change what getStructureInfo returns', () => {
		const obj = { a: 1, b: 'x' }
		const before = getStructureInfo(obj).id
		const compact = getCompactInfo(obj).id
		expect(compact).toMatch(/^g3c:/)
		expect(getStructureInfo(obj).id).toBe(before)
		expect(getCompactInfo(obj).id).toBe(compact)
	})
})

describe('xxHash64', () => {
	// Reference values from the xxhash C library (python-xxhash 3.x).
	const vectors: Array<[string, bigint, string]> = [
		['', 0n, 'ef46db3751d8e999'],
		['a', 0n, 'd24ec4f1a98c6e5b'],
		['abc', 0n, '44bc2cf5ad770999'],
		['Nobody inspects the spammish repetition', 0n, 'fbcea83c8a378bf1'],
		['x'.repeat(31), 0n, '60dd0d01083b99f0'],
		['y'.repeat(32), 0n, '64da1f1d3495ce66'],
		['0123456789abcdefghijklmnopqrstuvwxyz0123456789', 0n, '4ae5684cd402fbb4'],
		['héllo wörld', 0n, '60041bfec530413c'],
		['', 1n, 'd5afba1336a3be4b'],
		['abc', 1n, 'bea9ca8199328908'],
	]

	for (const [input, seed, want] of vectors) {
		test(`${JSON.stringify(input.slice(0, 16))}${input.length > 16 ? '…' : ''} seed ${seed}`, () => {
			expect(xxHash64(input, seed)).toBe(want)
		})
	}

	test('takes bytes as well as strings', () => {
		expect(xxHash64(new TextEncoder().encode('abc'))).toBe('44bc2cf5ad770999')
	})
})
