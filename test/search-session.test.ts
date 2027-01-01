import assert from 'node:assert/strict';
import test from 'node:test';
import type { ViewState } from 'obsidian';
import { Migemo } from '../src/migemo';
import { SearchSession } from '../src/search-session';

async function setup(dictionaryAvailable = true) {
	const migemo = new Migemo();
	if (dictionaryAvailable) assert.ok(await migemo.load());
	const dictionary = dictionaryAvailable ? migemo : { dictionary: null, load: async () => null };
	const input = {
		value: 'kensaku',
		selectionStart: 2,
		selectionEnd: 4,
		selectionDirection: 'backward' as const,
		setSelectionRange(start: number, end: number) {
			this.selectionStart = start;
			this.selectionEnd = end;
		},
	};
	let time = 0;
	let id = 0;
	const timers = new Map<number, { at: number; run: () => void }>();
	const clock = {
		setTimeout(run: () => void, delay = 0) {
			timers.set(++id, { at: time + delay, run });
			return id;
		},
		clearTimeout(timer?: number) {
			if (timer !== undefined) timers.delete(timer);
		},
	};
	const writes: ViewState[] = [];
	const replays: string[] = [];
	let finish: (() => void) | undefined;
	let postpone = false;
	let current = true;
	let observing = true;
	let matchingCase = true;
	let skipWrite = false;
	const session = new SearchSession(
		{
			getViewState: () => ({ type: 'search', state: { query: input.value, matchingCase } }),
			setViewState: (state) => {
				writes.push(state);
				assert.equal(typeof state.state?.query, 'string');
				if (skipWrite) {
					skipWrite = false;
					return Promise.resolve();
				}
				if (postpone) {
					postpone = false;
					return new Promise<void>((resolve) => {
						finish = () => {
							input.value = String(state.state?.query);
							if (observing) session.nativeSearchStarted();
							resolve();
						};
					});
				}
				input.value = String(state.state?.query);
				session.nativeSearchStarted();
				return Promise.resolve();
			},
		},
		input,
		clock,
		dictionary,
		() => current,
		() => {
			replays.push(input.value);
			session.inputChanged(false);
		},
		() => {},
		() => {},
	);

	return {
		session,
		input,
		writes,
		replays,
		dispose: () => {
			session.dispose();
			migemo.dispose();
		},
		removeView: () => {
			current = false;
		},
		removeObserver: () => {
			observing = false;
		},
		postpone: () => {
			postpone = true;
		},
		skipWrite: () => {
			skipWrite = true;
		},
		changeMatchCase: () => {
			matchingCase = !matchingCase;
			session.nativeSearchStarted();
		},
		finish: async () => {
			assert.ok(finish);
			finish();
			await Promise.resolve();
		},
		tick: async (ms = 120) => {
			await Promise.resolve();
			time += ms;
			for (const [timer, { at, run }] of [...timers]) {
				if (at <= time && timers.delete(timer)) run();
			}
			await Promise.resolve();
		},
	};
}

void test('search state is kept intact and the visible raw query and selection are restored', async () => {
	const ui = await setup();
	try {
		ui.session.toggle();
		await ui.tick(119);
		assert.equal(ui.writes.length, 0);
		await ui.tick(1);
		assert.equal(ui.writes.length, 1);
		assert.match(String(ui.writes[0]?.state?.query), /^\//u);
		assert.equal(ui.writes[0]?.state?.matchingCase, true);
		assert.equal(ui.input.value, 'kensaku');
		assert.equal(ui.input.selectionStart, 2);
		assert.equal(ui.input.selectionEnd, 4);
		ui.session.toggle();
		await ui.tick(0);
		assert.deepEqual(ui.replays, ['kensaku']);
	} finally {
		ui.dispose();
	}
});

void test('edits during a native write are serialized and the latest input wins', async () => {
	const ui = await setup();
	try {
		ui.postpone();
		ui.session.toggle();
		await ui.tick();
		ui.input.value = 'nihon';
		ui.input.selectionStart = 1;
		ui.input.selectionEnd = 3;
		ui.session.inputChanged(false);
		await ui.tick();
		assert.equal(ui.writes.length, 1);
		await ui.finish();
		assert.equal(ui.input.value, 'nihon');
		assert.equal(ui.input.selectionStart, 1);
		assert.equal(ui.input.selectionEnd, 3);
		await ui.tick();
		assert.equal(ui.writes.length, 2);
		assert.match('日本', new RegExp(String(ui.writes[1]?.state?.query).slice(1, -1)));
	} finally {
		ui.dispose();
	}
});

void test('IME composition and foreign native writes prevent scheduled expansion', async () => {
	const ui = await setup();
	try {
		ui.session.toggle();
		ui.session.compositionStart();
		ui.input.value = 'ni';
		ui.session.inputChanged(true);
		await ui.tick();
		assert.equal(ui.writes.length, 0);
		ui.input.value = 'nihon';
		ui.session.compositionEnd();
		await ui.tick();
		assert.equal(ui.writes.length, 1);

		ui.input.value = 'path:inbox';
		assert.equal(ui.session.checkForExternalQuery(), true);
		assert.equal(ui.session.enabled, false);
		ui.session.dispose();
		await ui.tick();
		assert.equal(ui.writes.length, 1);
		assert.equal(ui.input.value, 'path:inbox');
	} finally {
		ui.dispose();
	}
});

void test('unload restores the latest raw query after a pending write', async () => {
	const ui = await setup();
	try {
		ui.postpone();
		ui.session.toggle();
		await ui.tick();
		ui.dispose();
		ui.removeObserver();
		await ui.finish();
		assert.equal(ui.writes.length, 1);
		assert.deepEqual(ui.replays, ['kensaku']);
		assert.equal(ui.input.value, 'kensaku');
	} finally {
		ui.dispose();
	}
});

void test('a skipped native write never retries over a query supplied by another caller', async () => {
	const ui = await setup();
	try {
		ui.skipWrite();
		ui.session.toggle();
		await ui.tick();
		assert.equal(ui.writes.length, 1);
		ui.input.value = 'file:welcome';
		await ui.tick();
		assert.equal(ui.writes.length, 1);
		assert.equal(ui.session.enabled, false);
		assert.equal(ui.input.value, 'file:welcome');
	} finally {
		ui.dispose();
	}
});

void test('a removed Search view is never written to during cleanup', async () => {
	const ui = await setup();
	try {
		ui.session.toggle();
		await ui.tick();
		ui.removeView();
		ui.dispose();
		await ui.tick();
		assert.equal(ui.writes.length, 1);
	} finally {
		ui.dispose();
	}
});

void test('native searches with the same raw input run Migemo again and retain the case option', async () => {
	const ui = await setup();
	try {
		ui.session.toggle();
		await ui.tick();
		const query = ui.writes[0]?.state?.query;

		ui.session.nativeSearchStarted();
		await ui.tick();
		assert.equal(ui.writes[1]?.state?.query, query);

		ui.changeMatchCase();
		await ui.tick();
		assert.equal(ui.writes[2]?.state?.query, query);
		assert.equal(ui.writes[2]?.state?.matchingCase, false);
		assert.equal(ui.input.value, 'kensaku');
	} finally {
		ui.dispose();
	}
});

void test('native tag searches retain Migemo mode and pass the tag query through', async () => {
	const ui = await setup();
	try {
		ui.session.toggle();
		await ui.tick();
		ui.input.value = 'tag:#example';
		ui.session.nativeSearchStarted();
		await ui.tick();
		assert.equal(ui.session.enabled, true);
		assert.equal(ui.input.value, 'tag:#example');
		assert.equal(ui.writes.length, 1);

		ui.input.value = 'nihon';
		ui.session.inputChanged(false);
		await ui.tick();
		assert.equal(ui.writes.length, 2);
		assert.match('日本', new RegExp(String(ui.writes[1]?.state?.query).slice(1, -1)));
	} finally {
		ui.dispose();
	}
});

void test('a dictionary load failure leaves the toggle on and native search available', async () => {
	const ui = await setup(false);
	try {
		ui.session.toggle();
		await ui.tick();
		assert.equal(ui.session.enabled, true);
		assert.equal(ui.session.loadFailed, true);
		assert.equal(ui.input.value, 'kensaku');
		assert.equal(ui.writes.length, 0);
	} finally {
		ui.dispose();
	}
});

void test('restoring Migemo on an empty search defers loading until the first query', async () => {
	const ui = await setup(false);
	try {
		ui.input.value = '';
		ui.session.toggle();
		await ui.tick();
		assert.equal(ui.session.loadFailed, false);
		ui.input.value = 'nihon';
		ui.session.inputChanged(false);
		await ui.tick();
		assert.equal(ui.session.loadFailed, true);
		assert.equal(ui.input.value, 'nihon');
	} finally {
		ui.dispose();
	}
});
