import {
	Keymap,
	parseFrontMatterAliases,
	Plugin,
	renderMatches,
	SuggestModal,
	TFile,
} from 'obsidian';
import type { FileEntry } from './file-ranking';
import type { Migemo } from './migemo';
import { getSwitcherSuggestions } from './switcher-suggestions';

type Match = ReturnType<typeof getSwitcherSuggestions<TFile>>[number];

export class MigemoSwitcher extends SuggestModal<Match> {
	private entries: FileEntry<TFile>[] = [];
	private showing = false;
	private composing = false;

	constructor(
		plugin: Plugin,
		private readonly migemo: Migemo,
	) {
		super(plugin.app);
		this.setPlaceholder('Search files');
		this.inputEl.setAttribute('aria-label', 'Search files');
		this.setInstructions([
			{ command: '↑ ↓', purpose: 'Navigate' },
			{ command: 'Enter', purpose: 'Open' },
			{ command: 'Mod + Enter', purpose: 'Open in new tab' },
		]);
		this.scope.register(['Mod'], 'Enter', (event) => {
			if (this.composing || event.isComposing) return;
			this.selectActiveSuggestion(event);
			return false;
		});
		plugin.registerDomEvent(this.inputEl, 'compositionstart', () => {
			this.composing = true;
		});
		plugin.registerDomEvent(
			this.inputEl,
			'input',
			(event) => {
				if (this.composing) event.stopImmediatePropagation();
			},
			{ capture: true },
		);
		plugin.registerDomEvent(this.inputEl, 'compositionend', () => {
			this.composing = false;
			this.refreshSuggestions();
		});
		plugin.register(() => {
			if (this.showing) this.close();
		});
	}

	show(): void {
		if (this.showing) this.inputEl.focus();
		else this.open();
	}

	override onOpen(): void {
		const { metadataCache, vault, workspace } = this.app;
		const recent = new Map(workspace.getLastOpenFiles().map((path, index) => [path, index]));
		this.entries = vault.getFiles().map((file) => ({
			file,
			basename: file.basename,
			path: file.path,
			aliases:
				parseFrontMatterAliases(metadataCache.getFileCache(file)?.frontmatter ?? null) ??
				[],
			recent: recent.get(file.path) ?? Infinity,
		}));
		this.showing = true;
		void super.onOpen();
		if (!this.migemo.dictionary) void this.loadDictionary();
	}

	override onClose(): void {
		this.showing = false;
		this.composing = false;
		this.entries = [];
		void super.onClose();
	}

	getSuggestions(query: string): Match[] {
		return getSwitcherSuggestions(this.entries, query, this.migemo.dictionary, this.limit);
	}

	renderSuggestion(match: Match, el: HTMLElement): void {
		const { entry, name, alias, parent, nameMatches, aliasMatches, parentMatches } = match;
		const row = el.createDiv({ cls: 'migemo-switcher-row', attr: { title: entry.path } });
		renderMatches(row.createSpan('migemo-switcher-name'), name, nameMatches);
		if (alias) renderMatches(row.createSpan('migemo-switcher-alias'), alias, aliasMatches);
		if (parent) {
			const path = row.createSpan('migemo-switcher-path');
			renderMatches(path.createEl('bdi', { attr: { dir: 'ltr' } }), parent, parentMatches);
		}
	}

	onChooseSuggestion({ entry: { file } }: Match, event: MouseEvent | KeyboardEvent): void {
		if (this.app.vault.getFileByPath(file.path) !== file) return;
		const leaf = this.app.workspace.getLeaf(Keymap.isModEvent(event));
		void leaf.openFile(file);
	}

	private async loadDictionary(): Promise<void> {
		if (await this.migemo.load()) this.refreshSuggestions();
	}

	private refreshSuggestions(): void {
		if (!this.showing || this.composing || !this.inputEl.value) return;
		this.inputEl.trigger('input');
	}
}
