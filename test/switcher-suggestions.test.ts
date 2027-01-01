import assert from 'node:assert/strict';
import test from 'node:test';
import { Migemo } from '../src/migemo';
import { getSwitcherSuggestions } from '../src/switcher-suggestions';

const entry = (basename: string, path: string, aliases: string[] = [], recent = 0) => ({
	file: path,
	basename,
	path,
	aliases,
	recent,
});

void test('switcher labels keep attachment extensions and omit the root path', () => {
	const entries = [entry('Guide', 'Guide.md'), entry('Scan', 'Archive/2026/Scan.pdf', [], 1)];
	assert.deepEqual(
		getSwitcherSuggestions(entries, '', null, 10).map(({ name, parent }) => [name, parent]),
		[
			['Guide', ''],
			['Scan.pdf', 'Archive/2026'],
		],
	);
});

void test('switcher labels show the alias selected by ranking', () => {
	const entries = [entry('Guide', 'Docs/Guide.md', ['Reference', 'Handbook'])];
	assert.deepEqual(
		getSwitcherSuggestions(entries, 'handbook', null, 10).map(
			({ name, alias, parent, aliasMatches }) => [name, alias, parent, aliasMatches],
		),
		[['Guide', 'Handbook', 'Docs', [[0, 8]]]],
	);
});

void test('literal highlights merge terms and preserve the original graphemes', () => {
	const name = '👩‍💻Cafe\u0301İx Café';
	const entries = [entry(name, `Notes/${name}.md`)];
	const [match] = getSwitcherSuggestions(entries, '👩 CAFÉ\t fé x', null, 10);
	assert.ok(match);
	assert.deepEqual(match.nameMatches, [
		[0, 10],
		[11, 12],
		[13, 17],
	]);
	assert.deepEqual(
		match.nameMatches.map(([start, end]) => match.name.slice(start, end)),
		['👩‍💻Cafe\u0301', 'x', 'Café'],
	);
});

void test('full path highlights cross the separator and include visible extensions', () => {
	const entries = [entry('Scan', 'Archive/Scan.pdf'), entry('Guide', 'Archive/Guide.md')];
	const [attachment] = getSwitcherSuggestions(entries, 'ive/scan.pdf', null, 10);
	assert.ok(attachment);
	assert.deepEqual(attachment.parentMatches, [[4, 7]]);
	assert.deepEqual(attachment.nameMatches, [[0, 8]]);
	assert.deepEqual(getSwitcherSuggestions(entries, '.pdf', null, 10)[0]?.nameMatches, [[4, 8]]);
	assert.deepEqual(getSwitcherSuggestions(entries, '.md', null, 10)[0]?.nameMatches, []);
});

void test('romaji hyphens match and highlight long vowel marks in switcher suggestions', async () => {
	const migemo = new Migemo();
	try {
		const dictionary = await migemo.load();
		assert.ok(dictionary);
		const name = '週末のレーシング';
		const entries = [entry(name, `Notes/${name}.md`), entry('散歩', 'Notes/散歩.md')];
		for (const [input, highlighted] of [
			['-', 'ー'],
			['re-singu', 'レーシング'],
		] as const) {
			assert.deepEqual(
				getSwitcherSuggestions(entries, input, dictionary, 10).map(
					({ name, nameMatches }) => [
						name,
						nameMatches.map(([start, end]) => name.slice(start, end)),
					],
				),
				[[name, [highlighted]]],
			);
		}
	} finally {
		migemo.dispose();
	}
});

void test('Migemo highlights only ranked suggestions within the limit and frees each query', async (context) => {
	const migemo = new Migemo();
	try {
		const dictionary = await migemo.load();
		assert.ok(dictionary);
		const queryLongest = dictionary.queryLongest.bind(dictionary);
		const found: string[] = [];
		const freed: string[] = [];
		const longest = context.mock.method(dictionary, 'queryLongest', (term: string) => {
			const query = queryLongest(term);
			const findAll = query.findAll.bind(query);
			const free = query.free.bind(query);
			context.mock.method(query, 'findAll', (text: string) => {
				found.push(text);
				return findAll(text);
			});
			context.mock.method(query, 'free', () => {
				free();
				freed.push(term);
			});
			return query;
		});
		const basename = '💡検索と検索';
		const alias = '👩‍💻手引き';
		const first = entry(basename, `Archive/${basename}.md`, [alias]);
		const second = entry(basename, `Archive/Old/${basename}.md`, [alias], 1);
		const [match] = getSwitcherSuggestions(
			[second, first],
			'Kensaku\t tebiki ARCHIVE',
			dictionary,
			1,
		);
		assert.ok(match);
		assert.equal(match.entry, first);
		assert.deepEqual(match.nameMatches, [
			[2, 4],
			[5, 7],
		]);
		assert.deepEqual(match.aliasMatches, [[5, 8]]);
		assert.deepEqual(match.parentMatches, [[0, 7]]);
		assert.deepEqual(
			longest.mock.calls.map(({ arguments: args }) => args),
			[['kensaku'], ['tebiki'], ['archive']],
		);
		assert.equal(found.length, 6);
		assert.deepEqual(new Set(found), new Set([first.path.toLowerCase(), alias]));
		assert.deepEqual(freed, ['kensaku', 'tebiki', 'archive']);
	} finally {
		migemo.dispose();
	}
});
