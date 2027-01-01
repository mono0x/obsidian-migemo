import assert from 'node:assert/strict';
import test from 'node:test';
import { type FileEntry, rankFiles } from '../src/file-ranking';
import { Migemo } from '../src/migemo';

const entry = (
	basename: string,
	aliases: string[] = [],
	path = `${basename}.md`,
	recent = Infinity,
): FileEntry<string> => ({ file: path, basename, aliases, path, recent });

void test('blank input shows recent files in workspace order and respects the limit', () => {
	const older = entry('Older', [], 'Older.md', 3);
	const newer = entry('Newer', [], 'Newer.md', 0);
	assert.deepEqual(
		rankFiles([older, entry('Unopened'), newer], '  ', null, 1).map(({ entry }) => entry),
		[newer],
	);
});

void test('literal ranking prefers the basename and uses recency to break ties', () => {
	const exact = entry('Cafe\u0301');
	const prefix = entry('CAFÉ menu');
	const substring = entry('A café');
	const alias = entry('Menu', ['Café']);
	const path = entry('Index', [], 'cafÉ/Index.md');
	const recent = entry('café', [], 'Recent/café.md', 0);
	assert.deepEqual(
		rankFiles([path, alias, substring, prefix, exact, recent], 'CAFÉ', null, 10).map(
			({ entry, alias }) => [entry, alias],
		),
		[
			[recent, undefined],
			[exact, undefined],
			[prefix, undefined],
			[substring, undefined],
			[alias, 'Café'],
			[path, undefined],
		],
	);
});

void test('whitespace AND can combine a Migemo basename, alias, and path', async () => {
	const migemo = new Migemo();
	try {
		const dictionary = await migemo.load();
		assert.ok(dictionary);
		const matching = entry('検索', ['手引き'], 'archive/検索.md');
		const missesPath = entry('検索', ['手引き'], 'current/検索.md');
		const missesAlias = entry('検索', [], 'archive/notes/検索.md');
		const matches = rankFiles(
			[missesPath, matching, missesAlias],
			'Kensaku\t tebiki  ARCHIVE',
			dictionary,
			10,
		);
		assert.deepEqual(
			matches.map(({ entry, alias }) => [entry, alias]),
			[[matching, '手引き']],
		);
	} finally {
		migemo.dispose();
	}
});
