import assert from 'node:assert/strict';
import test from 'node:test';
import { Migemo } from '../src/migemo';

void test('the bundled SIMD module expands romaji with the compact dictionary', async () => {
	const migemo = new Migemo();
	try {
		const pending = migemo.load();
		assert.equal(migemo.load(), pending);
		const dictionary = await pending;
		assert.ok(dictionary);
		const query = dictionary.query('kensaku');
		try {
			assert.equal(query.isMatch('全文検索'), true);
			assert.equal(query.isMatch('ケンサク'), true);
			assert.equal(query.isMatch('ordinary text'), false);
			assert.match('全文検索', new RegExp(query.toRegex(), 'u'));
		} finally {
			query.free();
		}
	} finally {
		migemo.dispose();
	}
	assert.equal(migemo.dictionary, null);
	assert.equal(await migemo.load(), null);
});

void test('disposing during compilation prevents dictionary creation', async () => {
	const migemo = new Migemo();
	const pending = migemo.load();
	migemo.dispose();
	assert.equal(await pending, null);
});
