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

const SEED1 = 0x9e3779b1 >>> 0
const SEED2 = 0x85ebca6b >>> 0
const SEED3 = 0xc2b2ae35 >>> 0

const isObj = (x: unknown): x is Record<string, unknown> =>
	typeof x === 'object' && x !== null && !Array.isArray(x)

const tOf = (v: unknown): TypeStr => {
	if (v === null) return 'null'
	if (v === undefined) return 'undefined'
	if (Array.isArray(v)) return 'array'
	return typeof v as TypeStr
}

const h32n = (input: Uint8Array | string, seed = 0): number =>
	parseInt(xxHash32(input as any, seed), 16) >>> 0

const packAndHash = (a: number, b: number, c: number, d: number): number => {
	const buf = new Uint8Array(16)
	const dv = new DataView(buf.buffer)
	dv.setUint32(0, a >>> 0, true)
	dv.setUint32(4, b >>> 0, true)
	dv.setUint32(8, c >>> 0, true)
	dv.setUint32(12, d >>> 0, true)
	return h32n(buf, SEED3)
}

export function generateStructureIdMultiset32(obj: unknown): string {
	if (isObj(obj) && Object.keys(obj).length === 0) return '{}'
	if (Array.isArray(obj) && obj.length === 0) return '[]'

	const levelSum = new Map<number, number>()
	const seen = new WeakMap<object, number>()
	let nextId = 1

	const add = (lvl: number, v: number) => {
		const cur = levelSum.get(lvl) ?? h32n('level:' + lvl, SEED1)
		levelSum.set(lvl, (cur + (v >>> 0)) >>> 0)
	}

	const process = (v: unknown, lvl = 0) => {
		// type contribution (order-invariant)
		add(lvl, h32n('type:' + tOf(v), SEED1))

		const t = tOf(v)
		if (t !== 'object' && t !== 'array') return

		const asObj = v as object
		const seenId = seen.get(asObj)
		if (seenId) {
			add(lvl, h32n('circular:' + seenId, SEED2))
			return
		}
		seen.set(asObj, nextId++)

		if (t === 'object') {
			const rec = v as Record<string, unknown>
			// commutative accumulators for key multiset
			let sum1 = 0 >>> 0
			let sum2 = 0 >>> 0
			let xo = 0 >>> 0
			let cnt = 0 >>> 0

			const keys = Object.keys(rec)
			for (let i = 0; i < keys.length; i++) {
				const k = keys[i]
				const hk = h32n('k:' + k, SEED1)
				const ht = h32n('vt:' + tOf(rec[k]), SEED2)
				const h = (hk ^ ht) >>> 0
				sum1 = (sum1 + h) >>> 0
				sum2 = (sum2 + Math.imul(h, h)) >>> 0
				xo ^= h
				cnt = (cnt + 1) >>> 0
			}

			add(lvl, packAndHash(sum1, sum2, xo, cnt))

			for (let i = 0; i < keys.length; i++) process(rec[keys[i]], lvl + 1)
			return
		}

		const arr = v as unknown[]
		add(lvl, h32n('length:' + arr.length, SEED1))
		for (let i = 0; i < arr.length; i++) process(arr[i], lvl + 1)
	}

	process(obj)

	const parts = [...levelSum.entries()]
		.sort((a, b) => a[0] - b[0])
		.map(([lvl, val]) => `L${lvl}:${val}`)
	return parts.join('-')
}
