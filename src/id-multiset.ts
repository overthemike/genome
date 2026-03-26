// Order-invariant (per-object) structure ID generation for benchmarking.
// Keeps array order intact; only object key order is made order-invariant.
import { xxHash32 } from './hash'

type TypeStr =
	| 'null'
	| 'undefined'
	| 'array'
	| 'object'
	| 'number'
	| 'string'
	| 'boolean'
	| 'bigint'
	| 'symbol'

const SEED1 = 0x9e3779b1 // fixed seeds for determinism
const SEED2 = 0x85ebca6b
const SEED3 = 0xc2b2ae35

const isObject = (x: unknown): x is Record<string, unknown> =>
	typeof x === 'object' && x !== null && !Array.isArray(x)

const getType = (v: unknown): TypeStr => {
	if (v === null) return 'null'
	if (v === undefined) return 'undefined'
	if (Array.isArray(v)) return 'array'
	const t = typeof v
	return t as TypeStr
}

const h32 = (s: string, seed = 0): bigint => BigInt('0x' + xxHash32(s, seed))

export function generateStructureIdMultiset(obj: unknown): string {
	// Special cases match existing API
	if (isObject(obj) && Object.keys(obj).length === 0) return '{}'
	if (Array.isArray(obj) && obj.length === 0) return '[]'

	const levelHashes = new Map<number, bigint>()
	const seen = new Map<object, string>() // cycle detection

	const add = (level: number, v: bigint) => {
		if (!levelHashes.has(level)) levelHashes.set(level, 1n << BigInt(level))
		levelHashes.set(level, (levelHashes.get(level) as bigint) + v)
	}

	const process = (value: unknown, level = 0, path: string[] = []) => {
		// seed level + type contribution (order-invariant)
		const t = getType(value)
		add(level, h32('type:' + t, SEED1))

		if (t !== 'object' && t !== 'array') return

		const asObj = value as object

		// cycle handling
		const nodeSig = path.join('.')
		if (seen.has(asObj)) {
			add(level, h32('circular:' + (seen.get(asObj) as string), SEED2))
			return
		}
		seen.set(asObj, nodeSig)

		if (t === 'object') {
			const rec = value as Record<string, unknown>
			// Order-invariant accumulators for the set of keys
			let sum1 = 0n
			let sum2 = 0n
			let x = 0n
			let count = 0n

			const keys = Object.keys(rec) // order does not matter with commutative folding
			for (const k of keys) {
				// Per-key token includes key name and value type
				const ht = h32('k:' + k, SEED1) ^ h32('vt:' + getType(rec[k]), SEED2)
				sum1 = (sum1 + ht) & 0xffff_ffffn
				sum2 = (sum2 + ht * ht) & 0xffff_ffffn
				x ^= ht
				count += 1n
			}

			// Mix the object-level multiset into this level’s accumulator
			const mix = h32(
				`${sum1.toString(16)}:${sum2.toString(16)}:${x.toString(16)}:${count.toString(16)}`,
				SEED3,
			)
			add(level, mix)

			// Recurse children (structure depth still matters)
			for (const k of keys) process(rec[k], level + 1, [...path, k])
			return
		}

		// arrays: keep order-sensitive semantics; encode length and recurse
		const arr = value as unknown[]
		add(level, h32('length:' + arr.length, SEED1))
		for (let i = 0; i < arr.length; i++) process(arr[i], level + 1, [...path, `[${i}]`])
	}

	process(obj)

	// Emit hierarchical ID, same format: L0:...-L1:...
	const parts = [...levelHashes.entries()]
		.sort((a, b) => a[0] - b[0])
		.map(([lvl, v]) => `L${lvl}:${v}`)
	return parts.join('-')
}

// Convenience wrapper mirroring getStructureInfo shape
export function getStructureInfoMultiset(obj: unknown): { id: string; levels: number } {
	const id = generateStructureIdMultiset(obj)
	return { id, levels: id.split('-').length }
}
