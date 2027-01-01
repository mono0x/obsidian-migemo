import { Component, type Plugin, type View, type WorkspaceLeaf } from 'obsidian';
import type { Migemo } from './migemo';
import type { SearchPreference } from './search-preference';
import { SearchSession } from './search-session';

const inputSelector = '.global-search-input-container > input';
const competingControls = '[data-advanced-search-controls]';

interface NativeSearchView extends View {
	startSearch(): void;
}

function isNativeSearchView(view: View): view is NativeSearchView {
	return 'startSearch' in view && typeof view.startSearch === 'function';
}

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
			if (!isNativeSearchView(view)) continue;
			const input = view.containerEl.querySelector<HTMLInputElement>(inputSelector);
			const row = input?.closest<HTMLElement>('.search-row');
			if (input && row)
				controls.set(
					leaf,
					plugin.addChild(new SearchControl(leaf, view, input, row, migemo, preference)),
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

	constructor(
		private readonly leaf: WorkspaceLeaf,
		private readonly view: NativeSearchView,
		private readonly input: HTMLInputElement,
		row: HTMLElement,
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
		this.session = new SearchSession(
			leaf,
			input,
			input.win,
			migemo,
			() => this.isCurrent(),
			() => input.trigger('input'),
			() => this.updateButton(),
			() => this.updateAvailability(),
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
			if (this.button.disabled) return;
			this.session.toggle();
			void this.preference.save(this.session.enabled);
		});
		this.registerDomEvent(this.input, 'focus', () => this.checkSearch());
		this.registerDomEvent(this.input, 'input', (event) => {
			if (this.session.enabled) this.updateAvailability();
			this.session.inputChanged('isComposing' in event && event.isComposing === true);
		});
		this.registerDomEvent(this.input, 'compositionstart', () =>
			this.session.compositionStart(),
		);
		this.registerDomEvent(this.input, 'compositionend', () => this.session.compositionEnd());
		this.observeSearchRestarts();
		if (this.preference.enabled && !this.button.disabled) this.session.toggle();
	}

	onunload(): void {
		this.session.dispose();
		this.button.remove();
	}

	private observeSearchRestarts(): void {
		const { view, session } = this;
		const ownMethod = Object.getOwnPropertyDescriptor(view, 'startSearch');
		const startSearch = view.startSearch.bind(view);
		// Reopening Search and changing its options can restart the native query
		// without firing an input event or changing the text in the field.
		function observed(): void {
			session.nativeSearchStarted();
			startSearch();
		}
		view.startSearch = observed;
		this.register(() => {
			if (view.startSearch !== observed) return;
			if (ownMethod) Object.defineProperty(view, 'startSearch', ownMethod);
			else Reflect.deleteProperty(view, 'startSearch');
		});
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
