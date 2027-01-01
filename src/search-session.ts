import type { WorkspaceLeaf } from 'obsidian';
import type { Migemo } from './migemo';
import { expandSearchQuery } from './search-query';

type Selection = [number, number, 'forward' | 'backward' | 'none'];

type SearchInput = Pick<HTMLInputElement,
	'value' | 'selectionStart' | 'selectionEnd' | 'selectionDirection' | 'setSelectionRange'>;

export class SearchSession {
	enabled = false;
	private raw = '';
	private applied: string | undefined;
	private pending: string | undefined;
	private composing = false;
	private replayingInput = false;
	private disposed = false;
	private timer: number | undefined;
	private selection: Selection | undefined;

	constructor(
		private readonly leaf: Pick<WorkspaceLeaf, 'getViewState' | 'setViewState'>,
		private readonly input: SearchInput,
		private readonly clock: Pick<Window, 'clearTimeout' | 'setTimeout'>,
		private readonly migemo: Pick<Migemo, 'dictionary' | 'load'>,
		private readonly isCurrent: () => boolean,
		private readonly replayInput: () => void,
		private readonly updateButton: () => void,
	) {}

	toggle(): void {
		if (this.enabled) {
			this.disable();
			return;
		}
		if (this.applied === undefined) this.applied = this.raw = this.input.value;
		this.enabled = true;
		this.updateButton();
		this.schedule();
		void this.migemo.load().then(() => {
			if (this.enabled) this.schedule();
		});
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
		void this.sync();
	}

	compositionStart(): void {
		this.composing = true;
		this.clock.clearTimeout(this.timer);
	}

	compositionEnd(): void {
		this.composing = false;
		this.handleInput(false);
	}

	handleInput(isComposing: boolean, trusted = true): boolean {
		if (this.applied === undefined || this.replayingInput) return false;
		if (!this.composing && !isComposing && (trusted || this.input.value !== this.pending)) {
			this.raw = this.input.value;
			this.selection = this.captureSelection();
			this.schedule();
		}
		return true;
	}

	nativeSearchRan(cleared = false): void {
		if (this.applied === undefined || (!cleared && this.checkForExternalQuery())) return;
		if (cleared) this.raw = this.input.value;
		this.applied = this.input.value;
		this.schedule();
	}

	checkForExternalQuery(): boolean {
		if (this.applied === undefined || this.composing) return false;
		const { value } = this.input;
		if (value === this.raw || value === this.pending) return false;
		this.release();
		return true;
	}

	private schedule(delay = 120, retry = true): void {
		this.clock.clearTimeout(this.timer);
		if (this.composing || (this.disposed && retry)) return;
		this.timer = this.clock.setTimeout(() => { void this.sync(retry); }, delay);
	}

	private async sync(retry = true): Promise<void> {
		if (this.pending !== undefined || this.applied === undefined || this.composing ||
			!this.isCurrent() || this.checkForExternalQuery()) return;

		const state = this.leaf.getViewState();
		if (state.type !== 'search') return;

		const raw = this.raw;
		const enabled = this.enabled;
		const dictionary = this.migemo.dictionary;
		const target = enabled && dictionary ? expandSearchQuery(raw, dictionary) : raw;
		if (target === raw) {
			if (this.applied !== raw) {
				// Replay the native input event even if the field already displays the raw query.
				this.applied = raw;
				this.replayingInput = true;
				try {
					this.replayInput();
				} finally {
					this.replayingInput = false;
				}
			}
			if (!enabled) this.release();
			return;
		}
		if (target === this.applied) return;

		this.selection = this.captureSelection();
		this.pending = target;
		let wrote = false;
		try {
			const writing = this.leaf.setViewState({
				...state,
				active: false,
				state: { ...state.state, query: target },
			});
			wrote = this.restoreVisibleInput(target);
			await writing;
			wrote = this.restoreVisibleInput(target) || wrote;
		} catch (error) {
			console.error('Migemo: could not update the search view', error);
		} finally {
			this.pending = undefined;
		}

		if (this.applied === undefined || !this.isCurrent() || this.checkForExternalQuery()) return;
		if (wrote) this.applied = target;
		if (this.composing) return;

		if (!wrote && retry) {
			this.schedule(120, false);
		} else if (this.raw !== raw || this.enabled !== enabled || this.migemo.dictionary !== dictionary) {
			if (this.disposed) await this.sync(false);
			else this.schedule();
		}
	}

	private captureSelection(): Selection | undefined {
		const { selectionStart, selectionEnd, selectionDirection } = this.input;
		if (selectionStart === null || selectionEnd === null) return;
		return [selectionStart, selectionEnd, selectionDirection ?? 'none'];
	}

	private restoreVisibleInput(target: string): boolean {
		if (this.applied === undefined || !this.isCurrent() || this.input.value !== target) return false;
		if (!this.composing && this.input.value !== this.raw) {
			this.input.value = this.raw;
			if (this.selection) this.input.setSelectionRange(...this.selection);
		}
		return true;
	}

	private release(): void {
		this.clock.clearTimeout(this.timer);
		this.applied = undefined;
		this.enabled = false;
		this.updateButton();
	}
}
