import { Component, type Plugin, type WorkspaceLeaf } from 'obsidian';
import type { Migemo } from './migemo';
import { SearchSession } from './search-session';

const inputSelector = '.global-search-input-container > input';
const competingControls = '[data-advanced-search-controls]';

export function registerGlobalSearch(plugin: Plugin, migemo: Migemo): void {
	const { workspace } = plugin.app;
	const controls = new Map<WorkspaceLeaf, SearchControl>();
	let disposed = false;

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
			const input = leaf.view.containerEl.querySelector<HTMLInputElement>(inputSelector);
			const row = input?.closest<HTMLElement>('.search-row');
			if (input && row) controls.set(leaf, plugin.addChild(new SearchControl(leaf, input, row, migemo)));
		}
	};

	workspace.onLayoutReady(refresh);
	plugin.registerEvent(workspace.on('layout-change', refresh));
	plugin.registerEvent(workspace.on('active-leaf-change', refresh));
	plugin.register(() => {
		disposed = true;
		controls.clear();
	});
}

class SearchControl extends Component {
	private readonly view = this.leaf.view;
	private readonly button: HTMLButtonElement;
	private readonly session: SearchSession;

	constructor(
		private readonly leaf: WorkspaceLeaf,
		private readonly input: HTMLInputElement,
		row: HTMLElement,
		migemo: Migemo,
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
		this.session = new SearchSession(
			leaf, input, input.win, migemo, () => this.isCurrent(), () => input.trigger('input'), () => {
				this.button.setAttribute('aria-pressed', String(this.session.enabled));
				this.button.toggleClass('is-active', this.session.enabled);
			},
		);
	}

	isCurrent(): boolean {
		return this.leaf.view === this.view && this.view.containerEl.contains(this.input);
	}

	checkSearch(): void {
		if (!this.isCurrent()) return;
		this.session.checkForExternalQuery();
		this.updateAvailability();
	}

	onload(): void {
		this.updateAvailability();
		this.registerDomEvent(this.button, 'mousedown', (event) => event.preventDefault());
		this.registerDomEvent(this.button, 'click', () => {
			this.checkSearch();
			if (!this.button.disabled) this.session.toggle();
		});
		this.registerDomEvent(this.input, 'focus', () => this.checkSearch());
		this.registerDomEvent(this.input, 'input', (event) => {
			this.updateAvailability();
			const isComposing = 'isComposing' in event && event.isComposing === true;
			if (this.session.handleInput(isComposing, event.isTrusted)) event.stopImmediatePropagation();
		}, { capture: true });
		this.registerDomEvent(this.input, 'compositionstart', () => this.session.compositionStart());
		this.registerDomEvent(this.input, 'compositionend', () => this.session.compositionEnd());
		this.registerDomEvent(this.input, 'keypress', (event) => {
			if (!event.isComposing && event.key === 'Enter') this.session.nativeSearchRan();
		});
		const host = this.input.parentElement;
		const clear = host?.querySelector<HTMLElement>('.search-input-clear-button');
		const matchCase = host?.querySelector<HTMLElement>('.input-right-decorator');
		if (clear) this.registerDomEvent(clear, 'click', () => this.session.nativeSearchRan(true));
		if (matchCase) this.registerDomEvent(matchCase, 'click', () => this.session.nativeSearchRan());
	}

	onunload(): void {
		this.session.dispose();
		this.button.remove();
	}

	private updateAvailability(): void {
		const competing = Boolean(this.view.containerEl.querySelector(competingControls));
		if (this.button.disabled === competing) return;
		this.button.disabled = competing;
		this.button.title = competing ? 'Advanced search controls are present' : 'Migemo search';
		if (competing) this.session.disable();
	}
}
