import { describe, it, expect, beforeEach } from 'vitest'
import { generateStructureId, GLOBAL_KEY_MAP, resetState } from '../src/index'
import { generateStructureIdIndexHash } from '../src/id-indexhash'

// Builds a series of arrays with increasing lengths to introduce many
// unique indices and lengths when using the default generator.
function buildSamples(maxLen: number) {
	const samples: Array<unknown> = []
	for (let len = 1; len <= maxLen; len++) {
		const arr = Array.from({ length: len }, (_, i) => i)
		samples.push({ list: arr })
	}
	return samples
}

describe('GLOBAL_KEY_MAP growth: default vs index-hash for arrays', () => {
	// The work grows with MAXLEN² (MAXLEN arrays of up to MAXLEN items). 1000 is
	// plenty for the assertions below (they need > 800 entries) and keeps this
	// file to a few seconds; set GENOME_MAXLEN for heavier local runs.
	const MAXLEN = Number(process.env.GENOME_MAXLEN || 1000)

	beforeEach(() => {
		resetState()
	})

	it('default generator populates GLOBAL_KEY_MAP with index/length strings', () => {
		const samples = buildSamples(MAXLEN)
		for (const s of samples) generateStructureId(s)
		const sizeLex = GLOBAL_KEY_MAP.size
		// Provide visibility in test output
		// eslint-disable-next-line no-console
		console.log('[keymap-size] default/lex size =', sizeLex)
		// Expect many entries (≈ indices 0..MAXLEN-1 + lengths 1..MAXLEN + a few tokens)
		expect(sizeLex).toBeGreaterThan(800)
	})

	it('index-hash variant avoids index/length entries in GLOBAL_KEY_MAP', () => {
		const samples = buildSamples(MAXLEN)
		for (const s of samples) generateStructureIdIndexHash(s)
		const sizeIdx = GLOBAL_KEY_MAP.size
		// eslint-disable-next-line no-console
		console.log('[keymap-size] index-hash size =', sizeIdx)
		// Should be much smaller than the default path for the same data
		expect(sizeIdx).toBeLessThan(100) // property names + a few type tokens
	}, 30000)

	it('index-hash significantly reduces GLOBAL_KEY_MAP vs default', () => {
		// Default path
		const samples = buildSamples(MAXLEN)
		for (const s of samples) generateStructureId(s)
		const sizeLex = GLOBAL_KEY_MAP.size

		// Reset and run index-hash
		resetState()
		for (const s of samples) generateStructureIdIndexHash(s)
		const sizeIdx = GLOBAL_KEY_MAP.size

		// eslint-disable-next-line no-console
		console.log('[keymap-size] delta =', sizeLex - sizeIdx, { sizeLex, sizeIdx })

		// Expect a large reduction (roughly MAXLEN indices + MAXLEN lengths)
		expect(sizeLex - sizeIdx).toBeGreaterThanOrEqual(800)
	}, 60000)

	// Log-only measurement, not a test: run it with GENOME_MAXLEN set.
	it.skipIf(!process.env.GENOME_MAXLEN)('memory usage (log-only) default vs index-hash', () => {
		// Try to GC before measurements when Node is started with --expose-gc
		// @ts-ignore
		if (typeof globalThis.gc === 'function') globalThis.gc()

		const samples = buildSamples(MAXLEN)

		// Default path
		resetState()
		const memStartLex = process.memoryUsage().heapUsed
		for (const s of samples) generateStructureId(s)
		// @ts-ignore
		if (typeof globalThis.gc === 'function') globalThis.gc()
		const memLex = process.memoryUsage().heapUsed

		// Index-hash path
		resetState()
		const memStartIdx = process.memoryUsage().heapUsed
		for (const s of samples) generateStructureIdIndexHash(s)
		// @ts-ignore
		if (typeof globalThis.gc === 'function') globalThis.gc()
		const memIdx = process.memoryUsage().heapUsed

		// eslint-disable-next-line no-console
		console.log('[memory] default bytes =', memLex - memStartLex, ' index-hash bytes =', memIdx - memStartIdx)

		// Non-strict assertion; size assertions above already validate effect
		expect(GLOBAL_KEY_MAP.size).toBeGreaterThanOrEqual(0)
	}, 60000)
})
