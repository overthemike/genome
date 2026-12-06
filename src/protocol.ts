/**
 * genome/protocol: removing fields from a JSON value in a way the receiver
 * can verify.
 *
 * The sender filters a response and labels it with an ID that names exactly
 * what it removed:
 *
 *   <structure ID of the unfiltered value>~<path>:<type>,<path>:<type>
 *
 * The receiver puts a placeholder of the right type back at each removed path
 * and hashes the result. If that equals the structure ID before the `~`, both
 * sides agree on what was removed and the value is safe to use. Anything that
 * doesn't add up (a malformed ID, a wrong type, a missing entry) fails
 * verification, and the caller falls back to an unfiltered response.
 *
 * Paths use the same syntax as proxy-analytics, so a dashboard field, a filter
 * rule and an ID entry are the same string:
 *
 *   price             a key
 *   items[*].price    a key in every element of an array
 *   byId.{*}.name     a key in every value of an object (keys used as IDs)
 *   ["a.b"]           keys that aren't simple identifiers are JSON-quoted
 *
 * See docs/protocol.md for the full specification.
 */

import { generateStructureId, type StructureIdConfig } from './index'

/** A value that can be removed and put back as a typed placeholder. */
export type LeafType = 'string' | 'number' | 'boolean' | 'null' | 'emptyObject' | 'emptyArray'

/** A path and the type of the value found there. */
export interface TypedPath {
	readonly path: string
	readonly type: LeafType
}

/** Why a requested path was left in the response. */
export type SkipReason =
	/** Not valid path syntax, or doesn't end in a key. */
	| 'invalid-path'
	/** Nothing at this path in this value (e.g. an empty array). */
	| 'absent'
	/** Present in some elements or entries but not all: putting it back would add it where it wasn't. */
	| 'not-everywhere'
	/** Holds an object or array with contents: only leaves can be removed. */
	| 'not-a-leaf'
	/**
	 * Different types in different elements (other than null and one type: see
	 * `filter`): one placeholder type can't restore them all.
	 */
	| 'mixed-types'

export interface FilterResult {
	/** The value with the removable fields taken out. The input is never modified. */
	readonly value: unknown
	/**
	 * Structure ID of the value the receiver will rebuild, plus the removed
	 * paths: send this with the value. The structure ID is the unfiltered
	 * value's, except where a field that is null in some places was removed.
	 */
	readonly id: string
	/** What was removed, in canonical order. */
	readonly removed: readonly TypedPath[]
	/** Requested paths that were kept, and why. */
	readonly skipped: readonly { readonly path: string; readonly reason: SkipReason }[]
}

export type VerifyResult =
	| { readonly ok: true; readonly value: unknown; readonly removed: readonly TypedPath[] }
	| { readonly ok: false; readonly reason: 'malformed-id' | 'structure-mismatch' }

/**
 * Structure ID options every protocol participant uses: array length ignored
 * (a list of 19 and 20 items has one structure), no collision counters, and no
 * caching (values are hashed as they are, including after placeholders go in).
 */
export const PROTOCOL_CONFIG: Readonly<StructureIdConfig> = Object.freeze({
	newIdOnCollision: false,
	ignoreArrayLength: true,
	cache: false,
})

/** Structure ID of a value under the protocol's options. */
export const structureId = (value: unknown): string => generateStructureId(value, PROTOCOL_CONFIG)

// ---------------------------------------------------------------------------
// Paths

type Segment =
	| { readonly kind: 'key'; readonly key: string }
	| { readonly kind: 'star' }
	| { readonly kind: 'any' }

const SIMPLE_KEY = /^[A-Za-z_$][\w$-]*$/
const SIMPLE_KEY_AT = /[A-Za-z_$][\w$-]*/y
const STAR = '[*]'
const ANY = '{*}'

const formatSegment = (segment: Segment, first: boolean): string => {
	if (segment.kind === 'star') return STAR
	if (segment.kind === 'any') return first ? ANY : `.${ANY}`
	if (SIMPLE_KEY.test(segment.key)) return first ? segment.key : `.${segment.key}`
	return `[${JSON.stringify(segment.key)}]`
}

const formatPath = (segments: readonly Segment[]): string =>
	segments.map((segment, i) => formatSegment(segment, i === 0)).join('')

/** Reads a JSON string literal starting at `start` (a `"`); returns it and the index after it. */
const readQuoted = (path: string, start: number): [string, number] | undefined => {
	for (let i = start + 1; i < path.length; i++) {
		if (path[i] === '\\') {
			i++
			continue
		}
		if (path[i] === '"') {
			try {
				const key: unknown = JSON.parse(path.slice(start, i + 1))
				return typeof key === 'string' ? [key, i + 1] : undefined
			} catch {
				return undefined
			}
		}
	}
	return undefined
}

/** Parses a path in canonical form; anything else (including non-canonical spellings) is undefined. */
const parsePath = (path: string): Segment[] | undefined => {
	const segments: Segment[] = []
	let i = 0
	while (i < path.length) {
		if (path.startsWith(STAR, i)) {
			segments.push({ kind: 'star' })
			i += STAR.length
			continue
		}
		if (path.startsWith('["', i)) {
			const quoted = readQuoted(path, i + 1)
			if (quoted === undefined || path[quoted[1]] !== ']') return undefined
			segments.push({ kind: 'key', key: quoted[0] })
			i = quoted[1] + 1
			continue
		}
		if (segments.length > 0) {
			if (path[i] !== '.') return undefined
			i++
		}
		if (path.startsWith(ANY, i)) {
			segments.push({ kind: 'any' })
			i += ANY.length
			continue
		}
		SIMPLE_KEY_AT.lastIndex = i
		const match = SIMPLE_KEY_AT.exec(path)
		if (match === null) return undefined
		segments.push({ kind: 'key', key: match[0] })
		i += match[0].length
	}
	// Only the canonical spelling is accepted, so one path has one string.
	return segments.length > 0 && formatPath(segments) === path ? segments : undefined
}

// ---------------------------------------------------------------------------
// Values

type JsonObject = Record<string, unknown>

const isPlainObject = (value: unknown): value is JsonObject => {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
	const proto = Object.getPrototypeOf(value)
	return proto === Object.prototype || proto === null
}

/** The leaf type of a value, or undefined when it holds more structure (or isn't JSON). */
const leafType = (value: unknown): LeafType | undefined => {
	if (value === null) return 'null'
	switch (typeof value) {
		case 'string':
			return 'string'
		case 'number':
			return 'number'
		case 'boolean':
			return 'boolean'
	}
	if (Array.isArray(value)) return value.length === 0 ? 'emptyArray' : undefined
	if (isPlainObject(value)) return Object.keys(value).length === 0 ? 'emptyObject' : undefined
	return undefined
}

const placeholder = (type: LeafType): unknown => {
	switch (type) {
		case 'string':
			return ''
		case 'number':
			return 0
		case 'boolean':
			return false
		case 'null':
			return null
		case 'emptyObject':
			return {}
		case 'emptyArray':
			return []
	}
}

/**
 * Every leaf path in a value with its type, sorted by path then type. Array
 * elements and the values of `{*}`-style objects are not merged: keys are
 * listed as they are. A path whose type differs between array elements is
 * listed once per type.
 */
export function typedPaths(value: unknown): TypedPath[] {
	const seen = new Map<string, TypedPath>()
	const walk = (node: unknown, segments: Segment[]): void => {
		const type = leafType(node)
		if (type !== undefined) {
			if (segments.length > 0) {
				const path = formatPath(segments)
				seen.set(`${path}\u0000${type}`, { path, type })
			}
			return
		}
		if (Array.isArray(node)) {
			for (const element of node) walk(element, [...segments, { kind: 'star' }])
		} else if (isPlainObject(node)) {
			for (const key of Object.keys(node)) walk(node[key], [...segments, { kind: 'key', key }])
		}
	}
	walk(value, [])
	return [...seen.values()].sort(compareTypedPaths)
}

const compareTypedPaths = (a: TypedPath, b: TypedPath): number =>
	a.path < b.path ? -1 : a.path > b.path ? 1 : a.type < b.type ? -1 : a.type > b.type ? 1 : 0

/**
 * Finds every object a path's last key lives in. `missing` is set when some
 * branch doesn't reach the key (a shorter element, a non-object), which makes
 * the path unsafe to remove: putting it back would add it where it wasn't.
 */
const locate = (value: unknown, segments: readonly Segment[]) => {
	const holders: JsonObject[] = []
	let missing = false
	const last = segments[segments.length - 1]
	const go = (node: unknown, depth: number): void => {
		const segment = segments[depth]
		if (segment === undefined || last === undefined || last.kind !== 'key') return
		if (segment.kind === 'star') {
			if (!Array.isArray(node)) {
				missing = true
				return
			}
			for (const element of node) go(element, depth + 1)
			return
		}
		if (!isPlainObject(node)) {
			missing = true
			return
		}
		if (segment.kind === 'any') {
			for (const key of Object.keys(node)) go(node[key], depth + 1)
			return
		}
		if (!Object.hasOwn(node, segment.key)) {
			missing = true
			return
		}
		if (depth === segments.length - 1) holders.push(node)
		else go(node[segment.key], depth + 1)
	}
	go(value, 0)
	return { holders, missing }
}

// ---------------------------------------------------------------------------
// Rewriting: one pass over the value for any number of paths, copying only the
// containers on the way to a change. The input is never modified.

interface PathTree {
	readonly keys: Map<string, PathTree>
	star: PathTree | undefined
	any: PathTree | undefined
	/** Keys handled at this level, with the type of their placeholder. */
	readonly leaves: Map<string, LeafType>
}

const emptyTree = (): PathTree => ({
	keys: new Map(),
	star: undefined,
	any: undefined,
	leaves: new Map(),
})

const buildTree = (
	paths: readonly { segments: readonly Segment[]; type: LeafType }[],
): PathTree => {
	const root = emptyTree()
	for (const { segments, type } of paths) {
		let node = root
		for (let i = 0; i < segments.length - 1; i++) {
			const segment = segments[i] as Segment
			if (segment.kind === 'star') {
				node.star ??= emptyTree()
				node = node.star
			} else if (segment.kind === 'any') {
				node.any ??= emptyTree()
				node = node.any
			} else {
				let child = node.keys.get(segment.key)
				if (child === undefined) {
					child = emptyTree()
					node.keys.set(segment.key, child)
				}
				node = child
			}
		}
		const last = segments[segments.length - 1]
		if (last?.kind === 'key') node.leaves.set(last.key, type)
	}
	return root
}

type Mode = 'remove' | 'fill'

/**
 * Defines rather than assigns, so a JSON key named "__proto__" stays an
 * ordinary field instead of replacing the object's prototype.
 */
const setOwn = (target: JsonObject, key: string, value: unknown): void => {
	Object.defineProperty(target, key, {
		value,
		writable: true,
		enumerable: true,
		configurable: true,
	})
}

const rewrite = (value: unknown, tree: PathTree, mode: Mode): unknown => {
	if (Array.isArray(value)) {
		if (tree.star === undefined) return value
		const star = tree.star
		let changed = false
		const next = value.map((element) => {
			const out = rewrite(element, star, mode)
			if (out !== element) changed = true
			return out
		})
		return changed ? next : value
	}
	if (!isPlainObject(value)) return value

	let copy: JsonObject | undefined
	const current = (): JsonObject => copy ?? value
	const writable = (): JsonObject => {
		copy ??= { ...value }
		return copy
	}

	for (const [key, type] of tree.leaves) {
		if (mode === 'remove') {
			if (Object.hasOwn(current(), key)) delete writable()[key]
		} else if (!Object.hasOwn(current(), key)) {
			// Real values always win: a placeholder only fills a gap.
			setOwn(writable(), key, placeholder(type))
		}
	}
	for (const [key, child] of tree.keys) {
		const source = current()
		if (!Object.hasOwn(source, key)) continue
		const out = rewrite(source[key], child, mode)
		if (out !== source[key]) setOwn(writable(), key, out)
	}
	if (tree.any !== undefined) {
		const any = tree.any
		for (const key of Object.keys(current())) {
			const source = current()
			const out = rewrite(source[key], any, mode)
			if (out !== source[key]) setOwn(writable(), key, out)
		}
	}
	return copy ?? value
}

// ---------------------------------------------------------------------------
// IDs

const TYPE_CODES: Readonly<Record<LeafType, string>> = {
	string: 's',
	number: 'n',
	boolean: 'b',
	null: 'z',
	emptyObject: 'o',
	emptyArray: 'a',
}

const CODE_TYPES: ReadonlyMap<string, LeafType> = new Map(
	(Object.entries(TYPE_CODES) as [LeafType, string][]).map(([type, code]) => [code, type]),
)

/** Separates the structure ID from the removed-path list. Never appears in a structure ID. */
const SUFFIX = '~'

const utf8 = new TextEncoder()

/**
 * Percent-encodes (as UTF-8) only what would clash with the ID format or
 * isn't printable ASCII: `%`, `,`, `:`, `~`, space, control characters and
 * anything non-ASCII. Everything else stays readable: `items[*].sku`.
 */
const encodePath = (path: string): string => {
	let out = ''
	for (const char of path) {
		const code = char.codePointAt(0) ?? 0
		if (
			code > 0x20 &&
			code < 0x7f &&
			char !== '%' &&
			char !== ',' &&
			char !== ':' &&
			char !== '~'
		) {
			out += char
		} else {
			for (const byte of utf8.encode(char))
				out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`
		}
	}
	return out
}

/** Canonical encoding of one removed path plus its type code. */
const encodeEntry = ({ path, type }: TypedPath): string => `${encodePath(path)}:${TYPE_CODES[type]}`

/**
 * The ID to send with a filtered value: the unfiltered value's structure ID,
 * then `~` and the removed paths (sorted, de-duplicated). With nothing
 * removed it's just the structure ID. Plain ASCII, safe for an HTTP header.
 */
export function formatId(base: string, removed: readonly TypedPath[]): string {
	if (removed.length === 0) return base
	const entries = [...new Set(removed.map(encodeEntry))].sort()
	return `${base}${SUFFIX}${entries.join(',')}`
}

/** Splits an ID into its structure ID and removed paths. Undefined if malformed or non-canonical. */
export function parseId(id: string): { base: string; removed: TypedPath[] } | undefined {
	const at = id.indexOf(SUFFIX)
	if (at === -1) return id === '' ? undefined : { base: id, removed: [] }
	const base = id.slice(0, at)
	const list = id.slice(at + 1)
	if (base === '' || list === '') return undefined
	const removed: TypedPath[] = []
	for (const entry of list.split(',')) {
		const colon = entry.lastIndexOf(':')
		if (colon <= 0) return undefined
		const type = CODE_TYPES.get(entry.slice(colon + 1))
		if (type === undefined) return undefined
		let path: string
		try {
			path = decodeURIComponent(entry.slice(0, colon))
		} catch {
			return undefined
		}
		if (parsePath(path) === undefined) return undefined
		removed.push({ path, type })
	}
	// Reject anything that wouldn't round-trip: one value, one ID.
	if (formatId(base, removed) !== id) return undefined
	return { base, removed: removed.sort(compareTypedPaths) }
}

// ---------------------------------------------------------------------------
// The two sides

/**
 * Sender side: removes the requested paths that can be removed safely, and
 * returns the filtered value with the ID to send alongside it.
 *
 * A path is removed only if, in this value, it holds a leaf (a primitive, null,
 * `{}` or `[]`) of one type everywhere it can occur, or null in some places and
 * one other type in the rest. Otherwise it stays, and `skipped` says why. The
 * input is never modified.
 *
 * A null-or-something field is removed as null: the receiver puts null back
 * everywhere, a value the field already holds. The ID then carries the
 * structure of that rebuilt value, not the input's, so the receiver's check
 * compares like with like.
 */
export function filter(value: unknown, paths: readonly string[]): FilterResult {
	let lossy = false
	const removable: { segments: Segment[]; type: LeafType; path: string }[] = []
	const skipped: { path: string; reason: SkipReason }[] = []

	for (const path of [...new Set(paths)].sort()) {
		const segments = parsePath(path)
		if (segments === undefined || segments[segments.length - 1]?.kind !== 'key') {
			skipped.push({ path, reason: 'invalid-path' })
			continue
		}
		const last = segments[segments.length - 1] as { kind: 'key'; key: string }
		const { holders, missing } = locate(value, segments)
		if (missing) {
			skipped.push({ path, reason: 'not-everywhere' })
			continue
		}
		if (holders.length === 0) {
			skipped.push({ path, reason: 'absent' })
			continue
		}
		const types = new Set(holders.map((holder) => leafType(holder[last.key])))
		if (types.has(undefined)) {
			skipped.push({ path, reason: 'not-a-leaf' })
			continue
		}
		const nullable = types.size === 2 && types.has('null')
		if (types.size > 1 && !nullable) {
			skipped.push({ path, reason: 'mixed-types' })
			continue
		}
		removable.push({ segments, type: nullable ? 'null' : ([...types][0] as LeafType), path })
		if (nullable) lossy = true
	}

	const removed = removable.map(({ path, type }) => ({ path, type }))
	const filtered = removable.length === 0 ? value : rewrite(value, buildTree(removable), 'remove')
	return {
		value: filtered,
		// Placeholders of the field's own type rebuild the input's structure, so
		// its ID serves. Nulls put back where a value was don't: hash what the
		// receiver will rebuild instead.
		id: formatId(lossy ? structureId(fill(filtered, removed)) : structureId(value), removed),
		removed: [...removed].sort(compareTypedPaths),
		skipped,
	}
}

/**
 * Puts a placeholder of the recorded type at each removed path where nothing
 * is present. Real values always win, so an unfiltered value passes through
 * unchanged. The input is never modified.
 */
export function fill(value: unknown, removed: readonly TypedPath[]): unknown {
	const paths: { segments: Segment[]; type: LeafType }[] = []
	for (const { path, type } of removed) {
		const segments = parsePath(path)
		if (segments !== undefined && segments[segments.length - 1]?.kind === 'key')
			paths.push({ segments, type })
	}
	return paths.length === 0 ? value : rewrite(value, buildTree(paths), 'fill')
}

/**
 * Receiver side: fills the placeholders the ID describes and checks the result
 * has the unfiltered value's structure. On success, `value` is the filled value
 * to hand to the app; on failure, fall back to requesting the full response.
 */
export function verify(value: unknown, id: string): VerifyResult {
	const parsed = parseId(id)
	if (parsed === undefined) return { ok: false, reason: 'malformed-id' }
	const filled = fill(value, parsed.removed)
	if (structureId(filled) !== parsed.base) return { ok: false, reason: 'structure-mismatch' }
	return { ok: true, value: filled, removed: parsed.removed }
}
