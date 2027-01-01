import type { WorkspaceLeaf } from 'obsidian';
import type { Migemo } from './migemo';
import { expandSearchQuery } from './search-query';

type Selection = [number, number, 'forward' | 'backward' | 'none'];
type SearchInput = Pick<
	HTMLInputElement,
	'value' | 'selectionStart' | 'selectionEnd' | 'selectionDirection' | 'setSelectionRange'
>;

export class SearchSession {
	enabled = false;
	loadFailed = false;
	private raw = '';
	private applied: string | undefined;
	private pending: string | undefined;
	private composing = false;
	private disposed = false;
	private timer: number | undefined;
	private appliedCase = false;
	private restarted = false;
	private selection: Selection | undefined;

	constructor(
		private readonly leaf: Pick<WorkspaceLeaf, 'getViewState' | 'setViewState'>,
		private readonly input: SearchInput,
		private readonly clock: Pick<Window, 'clearTimeout' | 'setTimeout'>,
		private readonly migemo: Pick<Migemo, 'dictionary' | 'load'>,
		private readonly isCurrent: () => boolean,
		private readonly replayInput: () => void,
		private readonly updateButton: () => void,
		private readonly checkAvailability: () => void,
	) {}

	toggle(): void {
		if (this.enabled) {
			this.disable();
			return;
		}
		if (this.applied === undefined) this.applied = this.raw = this.input.value;
		this.loadFailed = false;
		this.allowRestart();
		this.enabled = true;
		this.updateButton();
		this.schedule();
	}

	disable(): void {
		if (!this.enabled) return;
		this.enabled = false;
		this.updateButton();
		this.schedule(0);
	}

	dispose(): void {
		this.disposed = true;
		this.enabled = false;
		if (this.composing) this.raw = this.input.value;
		this.composing = false;
		this.clock.clearTimeout(this.timer);
		void this.sync(false);
	}

	compositionStart(): void {
		this.composing = true;
		this.clock.clearTimeout(this.timer);
	}

	compositionEnd(): void {
		this.composing = false;
		this.inputChanged(false);
	}

	inputChanged(isComposing: boolean): void {
		if (this.applied === undefined || this.composing || isComposing) return;
		this.allowRestart();
		this.applied = this.raw = this.input.value;
		this.captureSelection();
		this.schedule();
	}

	allowRestart(): void {
		this.restarted = false;
	}

	nativeSearchStarted(rebuilt = true): void {
		if (!this.enabled || this.composing) return;
		const { value } = this.input;
		if (this.pending !== undefined && (value === this.pending || value === this.raw)) return;
		if (value !== this.raw) {
			this.allowRestart();
		} else {
			if (!rebuilt || this.applied === value) return;
			const matchingCase = this.leaf.getViewState().state?.matchingCase === true;
			// A delayed redraw can follow every write. Reapply an unchanged search only once.
			const unchanged = matchingCase === this.appliedCase;
			if (unchanged && this.restarted) return;
			this.restarted = unchanged;
		}
		this.applied = this.raw = value;
		this.schedule();
	}

	checkForExternalQuery(): boolean {
		if (this.applied === undefined || this.composing) return false;
		const { value } = this.input;
		if (value === this.raw || value === this.pending) return false;
		if (this.enabled && value === '') {
			this.inputChanged(false);
			return false;
		}
		this.release();
		return true;
	}

	private schedule(delay = 120, retry = true): void {
		this.clock.clearTimeout(this.timer);
		if (this.composing || this.disposed) return;
		this.timer = this.clock.setTimeout(() => {
			if (this.enabled) this.checkAvailability();
			void this.sync(retry);
		}, delay);
	}

	private async sync(retry: boolean): Promise<void> {
		if (
			this.pending !== undefined ||
			this.applied === undefined ||
			this.composing ||
			!this.isCurrent() ||
			this.checkForExternalQuery()
		)
			return;

		const raw = this.raw;
		const dictionary = this.migemo.dictionary;
		if (this.enabled && raw && !dictionary) {
			if (this.loadFailed) return;
			const timer = this.timer;
			const loaded = await this.migemo.load();
			if (!this.enabled) return;
			if (!loaded) {
				this.loadFailed = true;
				this.updateButton();
			} else if (this.timer === timer) {
				this.schedule(0);
			}
			return;
		}
		const target = this.enabled && dictionary ? expandSearchQuery(raw, dictionary) : raw;
		if (target === raw) {
			const needsRefresh = this.applied !== raw;
			if (this.enabled) this.applied = raw;
			else this.release();
			if (needsRefresh) this.replayInput();
			return;
		}
		if (target === this.applied) return;

		const state = this.leaf.getViewState();
		if (state.type !== 'search') return;
		this.appliedCase = state.state?.matchingCase === true;
		this.captureSelection();
		this.pending = target;
		try {
			const write = this.leaf.setViewState({
				...state,
				active: false,
				state: { ...state.state, query: target },
			});
			this.restoreVisibleInput();
			await write;
		} catch (error) {
			console.error('Migemo: could not update the search view', error);
		} finally {
			this.restoreVisibleInput();
			this.pending = undefined;
		}

		if (this.applied === undefined || this.composing) return;
		if (!this.enabled) await this.sync(false);
		else if (this.raw !== raw) this.schedule();
		else if (retry && this.applied !== target) this.schedule(120, false);
	}

	private captureSelection(): void {
		const { selectionStart, selectionEnd, selectionDirection } = this.input;
		this.selection =
			selectionStart === null || selectionEnd === null
				? undefined
				: [selectionStart, selectionEnd, selectionDirection ?? 'none'];
	}

	private restoreVisibleInput(): void {
		if (this.applied === undefined || !this.isCurrent() || this.pending !== this.input.value)
			return;
		this.applied = this.pending;
		if (this.composing || this.input.value === this.raw) return;
		this.input.value = this.raw;
		if (this.selection) this.input.setSelectionRange(...this.selection);
	}

	private release(): void {
		this.clock.clearTimeout(this.timer);
		this.applied = undefined;
		this.enabled = false;
		this.updateButton();
	}
}
