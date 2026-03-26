import { bench, describe } from 'vitest'
import { generateStructureId as idLex } from '../src/index'
import { generateStructureIdMultiset as idMulti } from '../src/id-multiset'
import { generateStructureIdMultiset32 as idMulti32 } from '../src/id-multiset32'
import largeObj from './largeobj' // or swap in your own fixtures

const samples = [
	{ a: 1, b: 2, c: { d: 3, e: [1, 2, 3] } },
	{ users: Array.from({ length: 200 }, (_, i) => ({ id: i, name: `u${i}`, active: !!(i % 2) })) },
	largeObj,
]

describe('structure-id generators', () => {
	for (const s of samples) {
		bench('lexicographic (current)', () => {
			idLex(s)
		})
		bench('multiset (order-invariant keys)', () => {
			idMulti(s)
		})
		bench('multiset (order-invariant keys, u32)', () => {
			idMulti32(s)
		})
	}
})
