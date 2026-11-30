import { defineConfig } from 'tsup'

export default defineConfig((options) => ({
	entry: { index: 'src/index.ts', protocol: 'src/protocol.ts' },
	format: ['esm', 'cjs'],
	// Emits index.d.ts and index.d.cts, so CommonJS consumers get CommonJS types.
	dts: true,
	sourcemap: true,
	clean: !options.watch,
	target: 'es2020',
	treeshake: true,
}))
