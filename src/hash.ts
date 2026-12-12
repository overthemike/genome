/**
 * @fileoverview Fast, non-cryptographic hash functions for structure ID generation
 * @module @synpatico/genome/hash
 */

/**
 * Available hash function implementations
 */
export const hashFunction = {
	MURMUR: murmurHash3,
	XXHASH: xxHash32,
} as const

/**
 * Type representing available hash functions
 */
export type HashFunction = (typeof hashFunction)[keyof typeof hashFunction]

/**
 * Options for hash function selection
 */
type HashFunctionProps = {
	/** Built-in hash function to use */
	type?: HashFunction
	/** Custom hash function implementation */
	custom?: (str: string) => string
}

/**
 * Generates a hash from a string using the specified algorithm.
 * Defaults to xxHash32 for optimal performance.
 * 
 * @param str - The string to hash
 * @param options - Optional hash function configuration
 * @returns A hexadecimal hash string
 * 
 * @example
 * ```javascript
 * // Using default xxHash32
 * const h1 = hash("hello"); // "884863d4"
 * 
 * // Using MurmurHash3
 * const h2 = hash("hello", { type: hashFunction.MURMUR }); // "613cae7d"
 * 
 * // Using custom function
 * const h3 = hash("hello", { custom: (s) => s.length.toString() }); // "5"
 * ```
 */
export const hash = (str: string, options?: HashFunctionProps): string => {
	if (options) {
		if (options.custom !== undefined && typeof options.custom === "function") {
			return options.custom(str)
		}
		if (options.type) {
			return options.type(str)
		}
	}
	return hashFunction.XXHASH(str) // default hashing function
}

/**
 * MurmurHash3 implementation - fast non-cryptographic hash function.
 * Provides good distribution and collision resistance for hash tables.
 * 
 * @param str - The string to hash
 * @returns A hexadecimal hash string
 * 
 * @example
 * ```javascript
 * const hash = murmurHash3("hello world");
 * console.log(hash); // "5e928f0f"
 * ```
 */
export function murmurHash3(str: string): string {
	const seed = 0
	const c1 = 0xcc9e2d51
	const c2 = 0x1b873593
	const r1 = 15
	const r2 = 13
	const m = 5
	const n = 0xe6546b64

	let hash = seed

	// Convert string to UTF-8 bytes
	const data = new TextEncoder().encode(str)
	const len = data.length
	const nblocks = Math.floor(len / 4)

	// Process blocks of 4 bytes
	for (let i = 0; i < nblocks; i++) {
		let k = data[i * 4] | (data[i * 4 + 1] << 8) | (data[i * 4 + 2] << 16) | (data[i * 4 + 3] << 24)

		k = Math.imul(k, c1)
		k = (k << r1) | (k >>> (32 - r1))
		k = Math.imul(k, c2)

		hash ^= k
		hash = (hash << r2) | (hash >>> (32 - r2))
		hash = Math.imul(hash, m) + n
	}

	// Process remaining bytes
	let k = 0
	const remaining = len - nblocks * 4
	const offset = nblocks * 4

	if (remaining === 3) {
		k ^= data[offset + 2] << 16
	}
	if (remaining >= 2) {
		k ^= data[offset + 1] << 8
	}
	if (remaining >= 1) {
		k ^= data[offset]
		k = Math.imul(k, c1)
		k = (k << r1) | (k >>> (32 - r1))
		k = Math.imul(k, c2)
		hash ^= k
	}

	// Finalize
	hash ^= len
	hash ^= hash >>> 16
	hash = Math.imul(hash, 0x85ebca6b)
	hash ^= hash >>> 13
	hash = Math.imul(hash, 0xc2b2ae35)
	hash ^= hash >>> 16

	return (hash >>> 0).toString(16)
}

/**
 * xxHash32 - An extremely fast non-cryptographic hash algorithm
 *
 * This is a rewritten/refactored implementation based on Jason Dent's TypeScript version:
 * https://github.com/Jason3S/xxhash/blob/main/src/xxHash32.ts
 *
 * Original algorithm by Yann Collet: https://github.com/Cyan4973/xxHash
 *
 * Jason Dent's implementation is MIT licensed.
 * Yann Collet's xxHash is BSD-2 licensed.
 */

const PRIME32_1 = 2654435761
const PRIME32_2 = 2246822519
const PRIME32_3 = 3266489917
const PRIME32_4 = 668265263
const PRIME32_5 = 374761393

let encoder: TextEncoder | undefined

/**
 *
 * @param input - byte array or string
 * @param seed - optional seed (32-bit unsigned);
 */
export function xxHash32(input: Uint8Array | string, seed = 0): string {
	const buffer =
		typeof input === "string"
			? // biome-ignore lint/suspicious/noAssignInExpressions: allow
				(encoder ??= new TextEncoder()).encode(input)
			: input
	const b = buffer

	/*
        Step 1. Initialize internal accumulators
        Each accumulator gets an initial value based on optional seed input. Since the seed is optional, it can be 0.

        ```
            u32 acc1 = seed + PRIME32_1 + PRIME32_2;
            u32 acc2 = seed + PRIME32_2;
            u32 acc3 = seed + 0;
            u32 acc4 = seed - PRIME32_1;
        ```
        Special case : input is less than 16 bytes
        When input is too small (< 16 bytes), the algorithm will not process any stripe. Consequently, it will not
        make use of parallel accumulators.

        In which case, a simplified initialization is performed, using a single accumulator :

        u32 acc  = seed + PRIME32_5;
        The algorithm then proceeds directly to step 4.
    */

	let acc = (seed + PRIME32_5) & 0xffffffff
	let offset = 0

	if (b.length >= 16) {
		const accN = [
			(seed + PRIME32_1 + PRIME32_2) & 0xffffffff,
			(seed + PRIME32_2) & 0xffffffff,
			(seed + 0) & 0xffffffff,
			(seed - PRIME32_1) & 0xffffffff,
		]

		/*
            Step 2. Process stripes
            A stripe is a contiguous segment of 16 bytes. It is evenly divided into 4 lanes, of 4 bytes each.
            The first lane is used to update accumulator 1, the second lane is used to update accumulator 2, and so on.

            Each lane read its associated 32-bit value using little-endian convention.

            For each {lane, accumulator}, the update process is called a round, and applies the following formula :

            ```
            accN = accN + (laneN * PRIME32_2);
            accN = accN <<< 13;
            accN = accN * PRIME32_1;
            ```

            This shuffles the bits so that any bit from input lane impacts several bits in output accumulator.
            All operations are performed modulo 2^32.

            Input is consumed one full stripe at a time. Step 2 is looped as many times as necessary to consume
            the whole input, except the last remaining bytes which cannot form a stripe (< 16 bytes). When that
            happens, move to step 3.
        */

		const b = buffer
		const limit = b.length - 16
		let lane = 0
		for (offset = 0; (offset & 0xfffffff0) <= limit; offset += 4) {
			const i = offset
			const laneN0 = b[i + 0] + (b[i + 1] << 8)
			const laneN1 = b[i + 2] + (b[i + 3] << 8)
			const laneNP = laneN0 * PRIME32_2 + ((laneN1 * PRIME32_2) << 16)
			let acc = (accN[lane] + laneNP) & 0xffffffff
			acc = (acc << 13) | (acc >>> 19)
			const acc0 = acc & 0xffff
			const acc1 = acc >>> 16
			accN[lane] = (acc0 * PRIME32_1 + ((acc1 * PRIME32_1) << 16)) & 0xffffffff
			lane = (lane + 1) & 0x3
		}

		/*
            Step 3. Accumulator convergence
            All 4 lane accumulators from previous steps are merged to produce a single remaining accumulator
            of same width (32-bit). The associated formula is as follows :

            ```
            acc = (acc1 <<< 1) + (acc2 <<< 7) + (acc3 <<< 12) + (acc4 <<< 18);
            ```
        */
		acc =
			(((accN[0] << 1) | (accN[0] >>> 31)) +
				((accN[1] << 7) | (accN[1] >>> 25)) +
				((accN[2] << 12) | (accN[2] >>> 20)) +
				((accN[3] << 18) | (accN[3] >>> 14))) &
			0xffffffff
	}

	/*
        Step 4. Add input length
        The input total length is presumed known at this stage. This step is just about adding the length to
        accumulator, so that it participates to final mixing.

        ```
        acc = acc + (u32)inputLength;
        ```
    */
	acc = (acc + buffer.length) & 0xffffffff

	/*
        Step 5. Consume remaining input
        There may be up to 15 bytes remaining to consume from the input. The final stage will digest them according
        to following pseudo-code :
        ```
        while (remainingLength >= 4) {
            lane = read_32bit_little_endian(input_ptr);
            acc = acc + lane * PRIME32_3;
            acc = (acc <<< 17) * PRIME32_4;
            input_ptr += 4; remainingLength -= 4;
        }
        ```
        This process ensures that all input bytes are present in the final mix.
    */

	const limit = buffer.length - 4
	for (; offset <= limit; offset += 4) {
		const i = offset
		const laneN0 = b[i + 0] + (b[i + 1] << 8)
		const laneN1 = b[i + 2] + (b[i + 3] << 8)
		const laneP = laneN0 * PRIME32_3 + ((laneN1 * PRIME32_3) << 16)
		acc = (acc + laneP) & 0xffffffff
		acc = (acc << 17) | (acc >>> 15)
		acc = ((acc & 0xffff) * PRIME32_4 + (((acc >>> 16) * PRIME32_4) << 16)) & 0xffffffff
	}

	/*
        ```
        while (remainingLength >= 1) {
            lane = read_byte(input_ptr);
            acc = acc + lane * PRIME32_5;
            acc = (acc <<< 11) * PRIME32_1;
            input_ptr += 1; remainingLength -= 1;
        }
        ```
    */

	for (; offset < b.length; ++offset) {
		const lane = b[offset]
		acc = acc + lane * PRIME32_5
		acc = (acc << 11) | (acc >>> 21)
		acc = ((acc & 0xffff) * PRIME32_1 + (((acc >>> 16) * PRIME32_1) << 16)) & 0xffffffff
	}

	/*
        Step 6. Final mix (avalanche)
        The final mix ensures that all input bits have a chance to impact any bit in the output digest,
        resulting in an unbiased distribution. This is also called avalanche effect.
        ```
        acc = acc xor (acc >> 15);
        acc = acc * PRIME32_2;
        acc = acc xor (acc >> 13);
        acc = acc * PRIME32_3;
        acc = acc xor (acc >> 16);
        ```
    */

	acc = acc ^ (acc >>> 15)
	acc = (((acc & 0xffff) * PRIME32_2) & 0xffffffff) + (((acc >>> 16) * PRIME32_2) << 16)
	acc = acc ^ (acc >>> 13)
	acc = (((acc & 0xffff) * PRIME32_3) & 0xffffffff) + (((acc >>> 16) * PRIME32_3) << 16)
	acc = acc ^ (acc >>> 16)

	// turn any negatives back into a positive number;
	return acc < 0 ? (acc + 4294967296).toString(16) : acc.toString(16)
}

const MASK64 = 0xffffffffffffffffn
const PRIME64_1 = 0x9e3779b185ebca87n
const PRIME64_2 = 0xc2b2ae3d27d4eb4fn
const PRIME64_3 = 0x165667b19e3779f9n
const PRIME64_4 = 0x85ebca77c2b2ae63n
const PRIME64_5 = 0x27d4eb2f165667c5n

const rotl64 = (x: bigint, r: bigint): bigint => ((x << r) | (x >> (64n - r))) & MASK64

const read64 = (b: Uint8Array, i: number): bigint =>
	BigInt(b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) & 0xffffffffn |
	((BigInt(b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) & 0xffffffffn) << 32n)

const read32 = (b: Uint8Array, i: number): bigint =>
	BigInt((b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0)

const round64 = (acc: bigint, lane: bigint): bigint =>
	(rotl64((acc + lane * PRIME64_2) & MASK64, 31n) * PRIME64_1) & MASK64

const mergeRound64 = (acc: bigint, val: bigint): bigint =>
	(((acc ^ round64(0n, val)) * PRIME64_1) + PRIME64_4) & MASK64

/**
 * XXH64, as specified by xxHash (https://github.com/Cyan4973/xxHash/blob/dev/doc/xxhash_spec.md).
 * Matches every other XXH64 implementation, so another language can produce the
 * same value. Strings are hashed as UTF-8.
 *
 * Uses BigInt for exact 64-bit arithmetic, which is slower than xxHash32; genome
 * only calls it once per compact ID, on the full structure ID string.
 *
 * @param input - byte array or string
 * @param seed - optional 64-bit unsigned seed
 * @returns 16 lowercase hex characters, zero-padded
 *
 * @example
 * ```javascript
 * xxHash64("") // "ef46db3751d8e999"
 * xxHash64("abc") // "44bc2cf5ad770999"
 * ```
 */
export function xxHash64(input: Uint8Array | string, seed: bigint = 0n): string {
	const b =
		typeof input === "string"
			? // biome-ignore lint/suspicious/noAssignInExpressions: allow
				(encoder ??= new TextEncoder()).encode(input)
			: input
	const len = b.length
	const s = seed & MASK64
	let offset = 0
	let h: bigint

	if (len >= 32) {
		let v1 = (s + PRIME64_1 + PRIME64_2) & MASK64
		let v2 = (s + PRIME64_2) & MASK64
		let v3 = s
		let v4 = (s - PRIME64_1) & MASK64
		const limit = len - 32
		for (; offset <= limit; offset += 32) {
			v1 = round64(v1, read64(b, offset))
			v2 = round64(v2, read64(b, offset + 8))
			v3 = round64(v3, read64(b, offset + 16))
			v4 = round64(v4, read64(b, offset + 24))
		}
		h = (rotl64(v1, 1n) + rotl64(v2, 7n) + rotl64(v3, 12n) + rotl64(v4, 18n)) & MASK64
		h = mergeRound64(h, v1)
		h = mergeRound64(h, v2)
		h = mergeRound64(h, v3)
		h = mergeRound64(h, v4)
	} else {
		h = (s + PRIME64_5) & MASK64
	}

	h = (h + BigInt(len)) & MASK64

	for (; offset + 8 <= len; offset += 8) {
		h ^= round64(0n, read64(b, offset))
		h = (rotl64(h, 27n) * PRIME64_1 + PRIME64_4) & MASK64
	}
	if (offset + 4 <= len) {
		h ^= (read32(b, offset) * PRIME64_1) & MASK64
		h = (rotl64(h, 23n) * PRIME64_2 + PRIME64_3) & MASK64
		offset += 4
	}
	for (; offset < len; offset++) {
		h ^= (BigInt(b[offset]) * PRIME64_5) & MASK64
		h = (rotl64(h, 11n) * PRIME64_1) & MASK64
	}

	h ^= h >> 33n
	h = (h * PRIME64_2) & MASK64
	h ^= h >> 29n
	h = (h * PRIME64_3) & MASK64
	h ^= h >> 32n

	return h.toString(16).padStart(16, "0")
}
