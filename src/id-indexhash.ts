/**
 * Order-preserving structure ID generator that avoids GLOBAL_KEY_MAP growth
 * from array indices and lengths by hashing numeric values directly.
 *
 * This mirrors the current generateStructureId algorithm with one change:
 * - For arrays, we compute index/length contributions via numeric hashing
 *   (fixed seeds) instead of storing strings like "[i]" and "length:n"
 *   in GLOBAL_KEY_MAP. Property names still use GLOBAL_KEY_MAP.
 */

import { xxHash32 } from "./hash"
import {
  GLOBAL_KEY_MAP,
  STRUCTURE_HASH_COUNTER,
  OBJECT_ID_CACHE,
  OBJECT_SIGNATURE_CACHE,
  STRUCTURE_INFO_CACHE,
  type StructureIdConfig,
} from "./index"

// Type bits copied to match existing algorithm semantics
const TYPE_BITS: Record<string, bigint> = {
  root: BigInt(0),
  number: BigInt(1),
  string: BigInt(2),
  boolean: BigInt(4),
  bigint: BigInt(8),
  null: BigInt(16),
  undefined: BigInt(32),
  symbol: BigInt(64),
  object: BigInt(128),
  array: BigInt(256),
}

const isObject = (x: unknown): x is object =>
  typeof x === "object" && x !== null && !Array.isArray(x)

// Local getBit that reuses GLOBAL_KEY_MAP for property names and string tokens
const getBit = (key: string): bigint => {
  if (!GLOBAL_KEY_MAP.has(key)) {
    const hashResult = xxHash32(key)
    const deterministicBit = BigInt(`0x${hashResult}`)
    GLOBAL_KEY_MAP.set(key, deterministicBit)
  }
  return GLOBAL_KEY_MAP.get(key) as bigint
}

// Numeric hashing for indices and lengths (no GLOBAL_KEY_MAP usage)
const INDEX_SEED = 0x27d4eb2d >>> 0
const LENGTH_SEED = 0x165667b1 >>> 0

const u32HashToBigInt = (input: number, seed: number): bigint => {
  const buf = new Uint8Array(4)
  const dv = new DataView(buf.buffer)
  dv.setUint32(0, input >>> 0, true)
  return BigInt("0x" + xxHash32(buf, seed))
}

const getIndexBit = (i: number): bigint => u32HashToBigInt(i, INDEX_SEED)
const getLengthBit = (n: number): bigint => u32HashToBigInt(n, LENGTH_SEED)

// Helpers copied to mirror existing behavior
const getType = (value: unknown): string => {
  if (value === null) return "null"
  if (value === undefined) return "undefined"
  if (Array.isArray(value)) return "array"
  return typeof value
}

const calculateIdLevels = (id: string): number => id.split("-").length

const getObjectSignature = (obj: object, path: string[]): string => {
  const type = Array.isArray(obj) ? "array" : "object"
  if (type === "object") {
    const keys = Object.keys(obj).sort().join(",")
    return `${path.join(".")}.{${keys}}`
  }
  return `${path.join(".")}.[${(obj as unknown[]).length}]`
}

/**
 * Generate a structure ID while avoiding GLOBAL_KEY_MAP growth from array indices/lengths.
 * Property names still use GLOBAL_KEY_MAP like the current implementation.
 */
export const generateStructureIdIndexHash = (
  obj: unknown,
  config?: StructureIdConfig,
): string => {
  const emptyObj = isObject(obj) && Object.keys(obj).length === 0
  const emptyArr = Array.isArray(obj) && (obj as unknown[]).length === 0

  if (emptyObj) return "{}"
  if (emptyArr) return "[]"

  const effectiveConfig = config || { newIdOnCollision: false }

  if (typeof obj !== "object" || obj === null) {
    return `L0:${TYPE_BITS[typeof obj] || BigInt(0)}-L1:${TYPE_BITS[typeof obj] || BigInt(0)}`
  }

  if (!effectiveConfig?.newIdOnCollision && OBJECT_ID_CACHE.has(obj)) {
    return OBJECT_ID_CACHE.get(obj) as string
  }

  const objectMap = new Map<object, string>()
  const levelHashes: Record<number, bigint> = {}

  const processStructure = (value: unknown, level = 0, path: string[] = []): void => {
    if (!levelHashes[level]) {
      levelHashes[level] = BigInt(1) << BigInt(level)
    }

    const type = getType(value)
    levelHashes[level] += TYPE_BITS[type] || BigInt(0)

    if (type !== "object" && type !== "array") {
      return
    }

    if (isObject(value) || Array.isArray(value)) {
      const objValue = value as object
      const objSig = getObjectSignature(objValue, path)

      if (objectMap.has(objValue)) {
        const circularPath = objectMap.get(objValue)
        levelHashes[level] += getBit(`circular:${circularPath}`)
        return
      }

      objectMap.set(objValue, objSig)

      const objTypeBit = getBit(`type:${type}`)
      levelHashes[level] += objTypeBit

      const isRootLevel = level === 0
      const isEmpty =
        (isObject(value) && Object.keys(value as object).length === 0) ||
        (Array.isArray(value) && (value as unknown[]).length === 0)

      if (!isRootLevel || !isEmpty) {
        if (type === "object") {
          const rec = value as Record<string, unknown>
          const keys = Object.keys(rec).sort()
          let multiplier = BigInt(1)
          for (const key of keys) {
            const propType = getType(rec[key])
            const keyBit = getBit(key)
            levelHashes[level] += keyBit * multiplier
            levelHashes[level] += (TYPE_BITS[propType] || BigInt(0)) * multiplier
            multiplier++
            processStructure(rec[key], level + 1, [...path, key])
          }
        } else if (type === "array") {
          const arrayValue = value as unknown[]
          // Use numeric hashing for array length and indices
          const lengthBit = getLengthBit(arrayValue.length)
          levelHashes[level] += lengthBit
          let multiplier = BigInt(1)
          for (let i = 0; i < arrayValue.length; i++) {
            const itemType = getType(arrayValue[i])
            const indexBit = getIndexBit(i)
            levelHashes[level] += indexBit * multiplier
            levelHashes[level] += (TYPE_BITS[itemType] || BigInt(0)) * multiplier
            multiplier++
            processStructure(arrayValue[i], level + 1, [...path, `[${i}]`])
          }
        }
      }
    }
  }

  processStructure(obj)

  const structureLevels = Object.entries(levelHashes)
    .filter(([level]) => Number(level) > 0)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([level, hash]) => `L${level}:${hash}`)

  const structureSignature = structureLevels.join("-")

  if (typeof obj === "object" && obj !== null) {
    OBJECT_SIGNATURE_CACHE.set(obj, structureSignature)
  }

  const collisionCount = STRUCTURE_HASH_COUNTER.get(structureSignature) || 0

  if (effectiveConfig?.newIdOnCollision) {
    levelHashes[0] = BigInt(collisionCount)
    STRUCTURE_HASH_COUNTER.set(structureSignature, collisionCount + 1)
  }

  const idParts = Object.entries(levelHashes)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([level, hash]) => `L${level}:${hash}`)

  const finalId = idParts.join("-")

  if (!effectiveConfig?.newIdOnCollision && typeof obj === "object" && obj !== null) {
    OBJECT_ID_CACHE.set(obj, finalId)
  }

  if (typeof obj === "object" && obj !== null && STRUCTURE_INFO_CACHE.has(obj)) {
    STRUCTURE_INFO_CACHE.delete(obj)
  }

  return finalId
}

export function getStructureInfoIndexHash(
  obj: unknown,
  config?: StructureIdConfig,
): { id: string; levels: number; collisionCount: number } {
  const id = generateStructureIdIndexHash(obj, config)
  return {
    id,
    levels: calculateIdLevels(id),
    collisionCount:
      typeof obj === "object" && obj !== null && OBJECT_SIGNATURE_CACHE.has(obj)
        ? STRUCTURE_HASH_COUNTER.get(OBJECT_SIGNATURE_CACHE.get(obj) as string) || 0
        : 0,
  }
}

