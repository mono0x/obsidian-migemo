import assert from 'node:assert/strict';
import test from 'node:test';
import { SearchPreference } from '../src/search-preference';

void test('only a saved boolean true enables Migemo search', async () => {
	for (const data of [null, {}, { searchEnabled: 'true' }, { searchEnabled: false }]) {
		const preference = new SearchPreference(
			{ loadData: async () => data, saveData: async () => assert.fail() },
			assert.ifError,
		);
		await preference.load();
		assert.equal(preference.enabled, false);
	}
});

void test('rapid toggles persist in order and new views see the choice immediately', async () => {
	const writes: unknown[] = [];
	let finish!: () => void;
	const firstWrite = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const storage = {
		loadData: async () => writes[writes.length - 1],
		saveData: async (data: { searchEnabled: boolean }) => {
			if (data.searchEnabled) await firstWrite;
			writes.push(data);
		},
	};
	const preference = new SearchPreference(storage, assert.ifError);
	const enabling = preference.save(true);
	assert.equal(preference.enabled, true);
	const disabling = preference.save(false);
	assert.equal(preference.enabled, false);
	await Promise.resolve();
	assert.deepEqual(writes, []);
	finish();
	await Promise.all([enabling, disabling]);
	assert.deepEqual(writes, [{ searchEnabled: true }, { searchEnabled: false }]);

	const restored = new SearchPreference(storage, assert.ifError);
	await restored.load();
	assert.equal(restored.enabled, false);
	await preference.save(true);
	await restored.load();
	assert.equal(restored.enabled, true);
});

void test('failed reads and writes leave the toggle usable', async () => {
	const failure = new Error('Storage unavailable');
	const errors: unknown[] = [];
	let attempts = 0;
	const preference = new SearchPreference(
		{
			loadData: async () => {
				throw failure;
			},
			saveData: async () => {
				if (++attempts === 1) throw failure;
			},
		},
		(error) => errors.push(error),
	);
	await preference.load();
	assert.equal(preference.enabled, false);
	await preference.save(true);
	assert.equal(preference.enabled, true);
	await preference.save(false);
	assert.equal(attempts, 2);
	assert.deepEqual(errors, [failure, failure]);
});
