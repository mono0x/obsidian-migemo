import assert from 'node:assert/strict';
import test from 'node:test';
import { Migemo } from '../src/migemo';
import { expandSearchQuery } from '../src/search-query';

void test('plain terms become separate native regex clauses with the real dictionary', async () => {
	const migemo = new Migemo();
	try {
		const dictionary = await migemo.load();
		assert.ok(dictionary);
		const expanded = expandSearchQuery('  kensaku\t nihon  ', dictionary);
		const clauses = [...expanded.matchAll(/\/(.*?)\//gu)];
		assert.equal(clauses.length, 2);
		assert.equal(clauses.map(([literal]) => literal).join(' '), expanded);
		const search = clauses[0]?.[1];
		const japan = clauses[1]?.[1];
		assert.ok(search && japan);
		assert.match('全文検索', new RegExp(search));
		assert.match('日本', new RegExp(japan));
		assert.doesNotMatch('日本', new RegExp(search));
	} finally {
		migemo.dispose();
	}
});

void test('native operators, punctuation, explicit regex and short searches pass through intact', () => {
	const dictionary = { query: () => assert.fail('The dictionary should not be queried') };
	for (const raw of [
		'',
		'  ',
		'a',
		'あ  b',
		'-',
		'-draft',
		'ko-hi- -draft',
		'ko-hi- -',
		'  kensaku path:notes',
		'kensaku -draft',
		'kensaku OR nihon',
		'kensaku AND nihon',
		'kensaku TRUE',
		'file:(kensaku OR nihon)',
		'kensaku [status:open]',
		'kensaku #todo',
		'kensaku "exact phrase"',
		'kensaku /a\\/b/',
		'/kensaku/i',
		'/opening',
		'notes/kensaku',
		'kensaku w/nihon',
	])
		assert.equal(expandSearchQuery(raw, dictionary), raw, raw);
});

void test('hyphens inside and at the end of romaji terms match long vowel marks', async () => {
	const migemo = new Migemo();
	try {
		const dictionary = await migemo.load();
		assert.ok(dictionary);
		const literal = expandSearchQuery('ko-hi-', dictionary);
		assert.match(literal, /^\/.+\/$/u);
		assert.match('コーヒー', new RegExp(literal.slice(1, -1)));
	} finally {
		migemo.dispose();
	}
});

void test('generated slash delimiters are escaped and single characters stay literal', () => {
	let freed = false;
	const dictionary = {
		query: (term: string) => {
			assert.equal(term, 'ab');
			return {
				toRegex: () => 'a/b',
				free: () => {
					freed = true;
				},
			};
		},
	};
	assert.equal(expandSearchQuery('a ab', dictionary), 'a /a\\/b/');
	assert.equal(freed, true);
});

void test('supplementary characters in classes match whole pairs with native regex flags', () => {
	const dictionary = {
		query: () => ({ toRegex: () => '[𠮷吉]', free: () => {} }),
	};
	const literal = expandSearchQuery('yoshi', dictionary);
	const expression = new RegExp(literal.slice(1, -1));
	assert.match('𠮷', expression);
	assert.match('吉', expression);
	assert.doesNotMatch('\uD842', expression);
	assert.doesNotMatch('\uDFB7', expression);
	assert.doesNotMatch('𠮶', expression);
});

void test('broad romaji expansions include common Japanese spellings with native regex flags', async () => {
	const migemo = new Migemo();
	try {
		const dictionary = await migemo.load();
		assert.ok(dictionary);
		for (const input of ['shika', 'shi']) {
			const expression = new RegExp(expandSearchQuery(input, dictionary).slice(1, -1));
			assert.match('鹿', expression);
			assert.match('歯科', expression);
		}
	} finally {
		migemo.dispose();
	}
});
