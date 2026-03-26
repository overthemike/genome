import { bench, describe } from 'vitest'
import { generateStructureId as idLex } from '../src/index'
import { generateStructureIdIndexHash as idIdx } from '../src/id-indexhash'
import largeObj from './largeobj'

// Array-heavy fixtures to stress index/length handling
const arrayHeavy = {
  list: Array.from({ length: 2000 }, (_, i) => ({ i, even: (i & 1) === 0, label: `item-${i}` })),
}

const nestedArrays = Array.from({ length: 200 }, (_, i) =>
  Array.from({ length: 20 }, (__, j) => ({ i, j, v: (i * 31 + j) % 7 })),
)

const smallObj = { foo: 'x', bar: 1, baz: true }

describe('structure-id (lexicographic vs index-hash for arrays)', () => {
  bench('lexicographic (current) - smallObj', () => { idLex(smallObj) })
  bench('index-hash         - smallObj', () => { idIdx(smallObj) })

  bench('lexicographic (current) - largeObj', () => { idLex(largeObj) })
  bench('index-hash         - largeObj', () => { idIdx(largeObj) })

  bench('lexicographic (current) - arrayHeavy', () => { idLex(arrayHeavy) })
  bench('index-hash         - arrayHeavy', () => { idIdx(arrayHeavy) })

  bench('lexicographic (current) - nestedArrays', () => { idLex(nestedArrays) })
  bench('index-hash         - nestedArrays', () => { idIdx(nestedArrays) })
})

