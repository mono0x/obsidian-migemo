import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const directory = await mkdtemp(join(tmpdir(), 'obsidian-migemo-test-'));
try {
	const tests = (await readdir('test')).filter((name) => name.endsWith('.test.ts'));
	await build({
		entryPoints: tests.map((name) => join('test', name)),
		outdir: directory,
		outExtension: { '.js': '.mjs' },
		bundle: true,
		packages: 'external',
		alias: { obsidian: './test/obsidian.ts' },
		platform: 'node',
		format: 'esm',
		loader: { '.wasm': 'binary', '.bin': 'binary' },
	});
	const result = spawnSync(
		process.execPath,
		['--test', ...tests.map((name) => join(directory, name.replace(/\.ts$/, '.mjs')))],
		{ stdio: 'inherit' },
	);
	if (result.error) throw result.error;
	process.exitCode = result.status ?? 1;
} finally {
	await rm(directory, { recursive: true, force: true });
}
