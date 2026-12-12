// Prints the current IDs for spec/ids.json's inputs. Run it only when the ID
// format changes on purpose (a new ID_VERSION), then review the diff:
//   pnpm ids
import { readFileSync, writeFileSync } from 'node:fs'
import { generateStructureId, getCompactId, resetState } from '../dist/index.js'

const file = new URL('../spec/ids.json', import.meta.url)
const spec = JSON.parse(readFileSync(file, 'utf8'))
for (const c of spec.cases) {
	resetState()
	const config = { ignoreArrayLength: c.ignoreArrayLength ?? false, cache: false }
	c.id = generateStructureId(c.value, config)
	c.compact = getCompactId(c.value, config)
}
writeFileSync(file, `${JSON.stringify(spec, null, '\t')}\n`)
