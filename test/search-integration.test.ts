import assert from 'node:assert/strict';
import test from 'node:test';
import type { Component, Plugin, ViewState } from 'obsidian';
import { Migemo } from '../src/migemo';
import { registerGlobalSearch } from '../src/search-integration';
import { SearchPreference } from '../src/search-preference';

function setup(enabled = true) {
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
		trigger() {},
	});
	let competing = false;
	const writes: ViewState[] = [];
	const leaf = {
		view: {
			containerEl: {
				contains: () => true,
				querySelector: (selector: string) => (selector.startsWith('.') ? input : competing),
			},
			startSearch() {},
		},
		getViewState: () => ({ type: 'search' }),
		setViewState: async (state: ViewState) => {
			writes.push(state);
			input.value = String(state.state?.query);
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
		writes,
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
