import { Component, type Plugin, type View, type WorkspaceLeaf } from 'obsidian';
import type { Migemo } from './migemo';
import type { SearchPreference } from './search-preference';
import { SearchSession } from './search-session';

const inputSelector = '.global-search-input-container > input';
const competingControls = '[data-advanced-search-controls]';

export async function registerGlobalSearch(
	plugin: Plugin,
	migemo: Migemo,
	preference: SearchPreference,
): Promise<void> {
	const { workspace } = plugin.app;
	const controls = new Map<WorkspaceLeaf, SearchControl>();
	let disposed = false;
	plugin.register(() => {
		disposed = true;
		controls.clear();
	});
	await preference.load();
	if (disposed) return;

	const refresh = () => {
		if (disposed) return;
		const leaves = new Set(workspace.getLeavesOfType('search'));
		for (const [leaf, control] of controls) {
			if (leaves.has(leaf) && control.isCurrent()) {
				control.checkSearch();
				continue;
			}
			plugin.removeChild(control);
			controls.delete(leaf);
		}
		for (const leaf of leaves) {
			if (controls.has(leaf)) continue;
			const view = leaf.view;
			const input = view.containerEl.querySelector<HTMLInputElement>(inputSelector);
			const row = input?.closest<HTMLElement>('.search-row');
			const info = view.containerEl.querySelector<HTMLElement>('.search-info-container');
			if (input && row && info)
				controls.set(
					leaf,
					plugin.addChild(
						new SearchControl(leaf, view, input, row, info, migemo, preference),
					),
				);
		}
	};

	workspace.onLayoutReady(refresh);
	plugin.registerEvent(workspace.on('layout-change', refresh));
	plugin.registerEvent(workspace.on('active-leaf-change', refresh));
}

class SearchControl extends Component {
	private readonly button: HTMLButtonElement;
	private readonly session: SearchSession;
	private readonly observer: MutationObserver;

	constructor(
		private readonly leaf: WorkspaceLeaf,
		private readonly view: View,
		private readonly input: HTMLInputElement,
		row: HTMLElement,
		private readonly info: HTMLElement,
		migemo: Migemo,
		private readonly preference: SearchPreference,
	) {
		super();
		this.button = row.createEl('button', {
			cls: 'clickable-icon migemo-search-toggle',
			text: 'M',
			attr: {
				type: 'button',
				'aria-label': 'Migemo search',
				'aria-pressed': 'false',
				title: 'Migemo search',
			},
		});
		// Search rebuilds its explanation even when the query text stays the same.
		this.observer = new MutationObserver((records) => this.searchInfoChanged(records));
		this.session = new SearchSession(
			leaf,
			input,
			input.win,
			migemo,
			() => this.hasCurrentInput(),
			() => input.trigger('input'),
			() => this.updateButton(),
			() => this.updateAvailability(),
		);
	}

	isCurrent(): boolean {
		return this.hasCurrentInput() && this.view.containerEl.contains(this.info);
	}

	private hasCurrentInput(): boolean {
		return this.leaf.view === this.view && this.view.containerEl.contains(this.input);
	}

	private searchInfoChanged(records: MutationRecord[]): void {
		if (!records.length || !this.isCurrent()) return;
		const rebuilt = records.some(
			(record) => !record.previousSibling && record.removedNodes.length > 0,
		);
		this.session.nativeSearchStarted(rebuilt);
	}

	checkSearch(): void {
		if (!this.isCurrent()) return;
		this.searchInfoChanged(this.observer.takeRecords());
		this.session.checkForExternalQuery();
		this.updateAvailability();
	}

	onload(): void {
		this.updateAvailability();
		this.registerDomEvent(this.button, 'mousedown', (event) => event.preventDefault());
		this.registerDomEvent(this.button, 'click', () => {
			this.checkSearch();
			if (this.button.disabled) return;
			this.session.toggle();
			void this.preference.save(this.session.enabled);
		});
		this.registerDomEvent(this.input, 'focus', () => {
			this.session.allowRestart();
			this.checkSearch();
		});
		this.registerDomEvent(this.input, 'keydown', (event) => {
			if (event.key === 'Enter') this.session.allowRestart();
		});
		this.registerDomEvent(this.input, 'input', (event) => {
			if (this.session.enabled) this.updateAvailability();
			this.session.inputChanged('isComposing' in event && event.isComposing === true);
		});
		this.registerDomEvent(this.input, 'compositionstart', () =>
			this.session.compositionStart(),
		);
		this.registerDomEvent(this.input, 'compositionend', () => this.session.compositionEnd());
		if (this.preference.enabled && !this.button.disabled) this.session.toggle();
	}

	onunload(): void {
		this.observer.disconnect();
		this.session.dispose();
		this.button.remove();
	}

	private updateAvailability(): void {
		const competing = Boolean(this.view.containerEl.querySelector(competingControls));
		if (this.button.disabled === competing) return;
		this.button.disabled = competing;
		if (competing) this.session.disable();
		this.updateButton();
	}

	private updateButton(): void {
		const { enabled, loadFailed } = this.session;
		if (enabled) this.observer.observe(this.info, { childList: true });
		else this.observer.disconnect();
		this.button.setAttribute('aria-pressed', String(enabled));
		this.button.toggleClass('is-active', enabled);
		this.button.title = this.button.disabled
			? 'Advanced search controls are present'
			: enabled && loadFailed
				? 'Dictionary unavailable. Turn off and on to retry.'
				: 'Migemo search';
		this.button.setAttribute('aria-label', this.button.title);
	}
}
