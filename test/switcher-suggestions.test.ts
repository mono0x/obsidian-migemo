import assert from 'node:assert/strict';
import test from 'node:test';
import { getSwitcherSuggestions } from '../src/switcher-suggestions';

const entry = (basename: string, path: string, aliases: string[] = [], recent = 0) => ({
	file: path, basename, path, aliases, recent,
});

void test('switcher labels keep attachment extensions and omit the root path', () => {
	const entries = [entry('Guide', 'Guide.md'), entry('Scan', 'Archive/2026/Scan.pdf', [], 1)];
	assert.deepEqual(
		getSwitcherSuggestions(entries, '', null, 10).map(({ name, parent }) => [name, parent]),
		[['Guide', ''], ['Scan.pdf', 'Archive/2026']],
	);
});

void test('switcher labels show the alias selected by ranking', () => {
	const entries = [entry('Guide', 'Docs/Guide.md', ['Reference', 'Handbook'])];
	assert.deepEqual(
		getSwitcherSuggestions(entries, 'handbook', null, 10).map(({ name, alias, parent }) => [name, alias, parent]),
		[['Guide', 'Handbook', 'Docs']],
	);
});
