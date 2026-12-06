// Regenerates spec/vectors.json from the built protocol module (pnpm vectors).
// Only rerun on purpose: the vectors are the contract other implementations
// (genome-rs, the proxy-analytics SDK) are tested against.
import { writeFileSync } from 'node:fs'
import { filter, parseId, verify } from '../dist/protocol.js'

const cases = [
	{ name: 'one leaf', input: { id: 1, name: 'a', secret: 'x' }, paths: ['secret'] },
	{
		name: 'nested, null and boolean leaves',
		input: { user: { name: 'a', nick: null, admin: false, address: { city: 'b', zip: '0' } } },
		paths: ['user.nick', 'user.admin', 'user.address.zip'],
	},
	{
		name: 'every element of an array',
		input: {
			page: 1,
			items: [
				{ id: 1, sku: 'a' },
				{ id: 2, sku: 'b' },
			],
		},
		paths: ['items[*].sku'],
	},
	{
		name: 'top-level array',
		input: [
			{ id: 1, x: 1.5 },
			{ id: 2, x: 2 },
		],
		paths: ['[*].x'],
	},
	{
		name: 'nested arrays',
		input: {
			grid: [
				[{ v: 1, w: 'a' }],
				[
					{ v: 2, w: 'b' },
					{ v: 3, w: 'c' },
				],
			],
		},
		paths: ['grid[*][*].w'],
	},
	{
		name: 'object keyed by ids',
		input: { byId: { a1: { name: 'x', secret: 's' }, b2: { name: 'y', secret: 't' } } },
		paths: ['byId.{*}.secret'],
	},
	{
		name: 'keys that need quoting and encoding',
		input: { 'a.b': 1, 'x y': { '': 'e' }, 'größe~,:': 2, 名前: 'n', '1st': true, keep: 0 },
		paths: ['["a.b"]', '["x y"][""]', '["größe~,:"]', '["名前"]', '["1st"]'],
	},
	{ name: 'empty containers', input: { meta: {}, tags: [], keep: 1 }, paths: ['meta', 'tags'] },
	{
		name: 'what is kept, and why',
		input: {
			obj: { a: 1 },
			list: [{ x: 1 }, { y: 2 }],
			mixed: [{ v: 1 }, { v: 'one' }],
			empty: [],
		},
		paths: ['obj', 'list[*].x', 'mixed[*].v', 'empty[*].z', 'nope', 'list[*]', '["obj"]'],
	},
	{ name: 'nothing requested', input: { a: 1, b: [1, 2] }, paths: [] },
	{
		name: '__proto__ is an ordinary key',
		input: JSON.parse('{"__proto__":{"x":1},"drop":"z"}'),
		paths: ['drop'],
	},
	{
		name: 'null in some elements, a value first',
		input: {
			items: [
				{ id: 1, restock: '2026-12-10' },
				{ id: 2, restock: null },
			],
		},
		paths: ['items[*].restock'],
	},
	{
		name: 'null in some elements, null first',
		input: {
			items: [
				{ id: 1, restock: null },
				{ id: 2, restock: '2026-12-10' },
			],
		},
		paths: ['items[*].restock'],
	},
	{
		name: 'null and two other types stay',
		input: { items: [{ v: 1 }, { v: 'one' }, { v: null }] },
		paths: ['items[*].v'],
	},
	{
		name: 'array length does not matter (1 item)',
		input: { items: [{ a: 1, b: 'x' }] },
		paths: ['items[*].b'],
	},
	{
		name: 'array length does not matter (3 items)',
		input: {
			items: [
				{ a: 1, b: 'x' },
				{ a: 2, b: 'y' },
				{ a: 3, b: 'z' },
			],
		},
		paths: ['items[*].b'],
	},
]

const vectors = cases.map(({ name, input, paths }) => {
	const r = filter(input, paths)
	const v = verify(r.value, r.id)
	if (!v.ok) throw new Error(`vector "${name}" does not verify`)
	return {
		name,
		input,
		paths,
		expected: {
			base: parseId(r.id).base,
			id: r.id,
			filtered: r.value,
			removed: r.removed,
			skipped: r.skipped,
			restored: v.value,
		},
	}
})

writeFileSync(
	new URL('../spec/vectors.json', import.meta.url),
	`${JSON.stringify({ version: 1, protocol: 'genome/protocol', vectors }, null, '\t')}\n`,
)
console.log(`wrote ${vectors.length} vectors`)
