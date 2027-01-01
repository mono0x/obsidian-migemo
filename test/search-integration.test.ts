import assert from 'node:assert/strict';
import test from 'node:test';
import type { Component, Plugin, ViewState } from 'obsidian';
import { Migemo } from '../src/migemo';
import { registerGlobalSearch } from '../src/search-integration';
import { SearchPreference } from '../src/search-preference';

class SearchInfo {
	notify: (() => void) | undefined;
	records: { previousSibling: null | object; removedNodes: object[] }[] = [];
	attached = true;
	empty = false;

	render(empty = false) {
		const wasEmpty = this.empty;
		this.empty = empty;
		if (this.notify && !(empty && wasEmpty)) {
			this.records.push({ previousSibling: null, removedNodes: wasEmpty ? [] : [{}] });
			queueMicrotask(() => this.notify?.());
		}
	}

	append() {
		this.records.push({ previousSibling: {}, removedNodes: [] });
		this.notify?.();
	}
}

class TestObserver {
	private target?: SearchInfo;

	constructor(private readonly callback: (records: SearchInfo['records']) => void) {}

	observe(target: SearchInfo, options: MutationObserverInit) {
		assert.deepEqual(options, { childList: true });
		this.target = target;
		target.notify = () => {
			const records = this.takeRecords();
			if (records.length) this.callback(records);
		};
	}

	takeRecords() {
		return this.target?.records.splice(0) ?? [];
	}

	disconnect() {
		this.takeRecords();
		if (this.target) this.target.notify = undefined;
		this.target = undefined;
	}
}

Object.assign(globalThis, { MutationObserver: TestObserver });

function setup(enabled = true, hasInfo = true) {
	const migemo = new Migemo();
	const saves: unknown[] = [];
	const preference = new SearchPreference(
		{
			loadData: async () => ({ searchEnabled: enabled }),
			saveData: async (data: unknown) => {
				saves.push(data);
			},
		},
		assert.ifError,
	);
	const attributes = new Map<string, string>();
	const button = Object.assign(new EventTarget(), {
		disabled: false,
		setAttribute: (name: string, value: string) => attributes.set(name, value),
		toggleClass() {},
		remove() {},
	});
	let id = 0;
	let timer: { run: () => void; delay: number } | undefined;
	const input = Object.assign(new EventTarget(), {
		value: 'nihon',
		selectionStart: null,
		selectionEnd: null,
		closest: () => ({ createEl: () => button }),
		win: {
			setTimeout(run: () => void, delay: number) {
				assert.equal(timer, undefined);
				timer = { run, delay };
				return ++id;
			},
			clearTimeout(handle: number) {
				if (handle === id) timer = undefined;
			},
		},
		trigger() {
			replays.push(input.value);
		},
	});
	let competing = false;
	const writes: ViewState[] = [];
	const info = new SearchInfo();
	const startSearch = () => info.render(!input.value.trim());
	const replays: string[] = [];
	const leaf = {
		view: {
			containerEl: {
				contains: (element: unknown) =>
					element === input || (element === info && info.attached),
				querySelector: (selector: string) => {
					if (selector === '.search-info-container') return hasInfo ? info : null;
					return selector.startsWith('.') ? input : competing;
				},
			},
			startSearch,
		},
		getViewState: () => ({ type: 'search' }),
		setViewState: async (state: ViewState) => {
			await Promise.resolve();
			writes.push(state);
			input.value = String(state.state?.query);
			leaf.view.startSearch();
		},
	};
	let registrations = 0;
	const cleanups: (() => void)[] = [];
	const plugin = {
		app: {
			workspace: {
				getLeavesOfType: () => [leaf],
				onLayoutReady(refresh: () => void) {
					registrations++;
					refresh();
				},
				on() {
					registrations++;
				},
			},
		},
		registerEvent() {},
		register(cleanup: () => void) {
			cleanups.push(cleanup);
		},
		addChild(child: Component) {
			child.onload();
			cleanups.push(() => {
				child.onunload();
				child.unload();
			});
			return child;
		},
	} as unknown as Plugin;
	return {
		migemo,
		info,
		view: leaf.view,
		startSearch,
		hasTimer: () => Boolean(timer),
		writes,
		replays,
		saves,
		input,
		button,
		start: () => registerGlobalSearch(plugin, migemo, preference),
		registrations: () => registrations,
		pressed: () => attributes.get('aria-pressed'),
		compete: () => {
			competing = true;
		},
		click: async () => {
			button.dispatchEvent(new Event('click'));
			await Promise.resolve();
		},
		runTimer: async (delay: number) => {
			assert.ok(timer);
			assert.equal(timer.delay, delay);
			const { run } = timer;
			timer = undefined;
			run();
			await Promise.resolve();
			await Promise.resolve();
		},
		close: () => {
			for (const cleanup of cleanups) cleanup();
			migemo.dispose();
		},
	};
}

void test('restored search expands the initial query after the dictionary loads', async (t) => {
	const ui = setup();
	t.after(ui.close);
	await ui.start();
	assert.equal(ui.pressed(), 'true');
	assert.deepEqual(ui.saves, []);
	await ui.runTimer(120);
	await ui.migemo.load();
	await ui.runTimer(0);
	assert.match('日本', new RegExp(String(ui.writes[0]?.state?.query).slice(1, -1)));
	assert.equal(ui.input.value, 'nihon');
});

void test('a new input keeps its debounce when the dictionary finishes loading', async (t) => {
	const ui = setup(false);
	t.after(ui.close);
	await ui.start();
	await ui.click();
	assert.deepEqual(ui.saves, [{ searchEnabled: true }]);
	await ui.runTimer(120);
	ui.input.value = 'kensaku';
	ui.input.dispatchEvent(new Event('input'));
	await ui.migemo.load();
	await ui.runTimer(120);
	assert.match('検索', new RegExp(String(ui.writes[0]?.state?.query).slice(1, -1)));
});

void test('a failed dictionary load still lets the user save off and retry', async (t) => {
	const ui = setup();
	t.after(ui.close);
	const load = t.mock.method(ui.migemo, 'load', async () => null);
	await ui.start();
	await ui.runTimer(120);
	assert.equal(ui.pressed(), 'true');
	assert.deepEqual(ui.saves, []);
	ui.input.dispatchEvent(new Event('input'));
	await ui.runTimer(120);
	assert.equal(load.mock.callCount(), 1);
	await ui.click();
	assert.deepEqual(ui.saves, [{ searchEnabled: false }]);
	assert.equal(ui.pressed(), 'false');
	await ui.click();
	await ui.runTimer(120);
	assert.equal(load.mock.callCount(), 2);
});

void test('late competing controls block expansion without changing the preference', async (t) => {
	const ui = setup();
	t.after(ui.close);
	await ui.start();
	await ui.runTimer(120);
	ui.compete();
	await ui.migemo.load();
	await ui.runTimer(0);
	assert.equal(ui.button.disabled, true);
	assert.deepEqual(ui.writes, []);
	assert.deepEqual(ui.saves, []);
});

void test('unloading during settings load prevents workspace registrations', async () => {
	const ui = setup();
	const started = ui.start();
	ui.close();
	await started;
	assert.equal(ui.registrations(), 0);
});

void test('only enabled searches observe restarts and leave other plugins intact', async () => {
	const ui = setup(false);
	const otherSearch = () => ui.startSearch();
	ui.view.startSearch = otherSearch;
	await ui.start();
	assert.equal(ui.view.startSearch, otherSearch);
	assert.equal(ui.info.notify, undefined);
	await ui.click();
	assert.ok(ui.info.notify);
	assert.equal(ui.view.startSearch, otherSearch);
	await ui.click();
	assert.equal(ui.info.notify, undefined);
	await ui.click();
	ui.view.startSearch = ui.startSearch;
	ui.close();
	assert.equal(ui.info.notify, undefined);
	assert.equal(ui.view.startSearch, ui.startSearch);
});

void test('native restarts reapply the query without observing our own writes as restarts', async (t) => {
	const ui = setup();
	t.after(ui.close);
	await ui.migemo.load();
	await ui.start();
	await ui.runTimer(120);
	assert.equal(ui.hasTimer(), false);
	ui.view.startSearch();
	await Promise.resolve();
	await ui.runTimer(120);
	assert.equal(ui.writes.length, 2);
	assert.equal(ui.writes[1]?.state?.query, ui.writes[0]?.state?.query);
	assert.equal(ui.hasTimer(), false);
	ui.input.value = 'tag:#example';
	ui.view.startSearch();
	ui.input.dispatchEvent(new Event('focus'));
	await ui.runTimer(120);
	assert.equal(ui.pressed(), 'true');
	assert.equal(ui.writes.length, 2);
});

void test('an unknown Search layout leaves the native view untouched', async (t) => {
	const ui = setup(true, false);
	t.after(ui.close);
	await ui.start();
	assert.equal(ui.hasTimer(), false);
	assert.equal(ui.view.startSearch, ui.startSearch);
	assert.equal(ui.info.notify, undefined);
	await ui.click();
	assert.deepEqual(ui.saves, []);
});

void test('decorations and repeated delayed renders cannot start a search loop', async (t) => {
	const ui = setup();
	t.after(ui.close);
	await ui.migemo.load();
	await ui.start();
	await ui.runTimer(120);
	ui.info.append();
	assert.equal(ui.hasTimer(), false);
	ui.view.startSearch();
	await Promise.resolve();
	await ui.runTimer(120);
	ui.view.startSearch();
	await Promise.resolve();
	assert.equal(ui.hasTimer(), false);
	ui.input.dispatchEvent(new Event('focus'));
	ui.view.startSearch();
	await Promise.resolve();
	await ui.runTimer(120);
	assert.equal(ui.writes.length, 3);
});

void test('clearing whitespace with an empty explanation keeps Migemo enabled', async (t) => {
	const ui = setup();
	t.after(ui.close);
	ui.input.value = '  ';
	ui.info.render(true);
	await ui.start();
	ui.input.value = '';
	ui.view.startSearch();
	ui.input.dispatchEvent(new Event('focus'));
	assert.equal(ui.pressed(), 'true');
	assert.deepEqual(ui.saves, []);
});

void test('replacing the explanation still lets the original input restore native search', async (t) => {
	const ui = setup();
	t.after(ui.close);
	await ui.migemo.load();
	await ui.start();
	await ui.runTimer(120);
	ui.info.attached = false;
	ui.info.render();
	await Promise.resolve();
	assert.equal(ui.hasTimer(), false);
	await ui.click();
	await ui.runTimer(0);
	assert.deepEqual(ui.replays, ['nihon']);
	assert.equal(ui.pressed(), 'false');
});

void test('native redraws during IME composition do not replace the applied query', async () => {
	const ui = setup();
	await ui.migemo.load();
	await ui.start();
	await ui.runTimer(120);
	ui.input.dispatchEvent(new Event('compositionstart'));
	ui.info.render();
	await Promise.resolve();
	await ui.click();
	ui.close();
	assert.deepEqual(ui.replays, ['nihon']);
});
