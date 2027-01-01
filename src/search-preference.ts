import type { Plugin } from 'obsidian';

type Storage = Pick<Plugin, 'loadData' | 'saveData'>;

export class SearchPreference {
	enabled = false;
	private pending = Promise.resolve();

	constructor(
		private readonly storage: Storage,
		private readonly onError: (error: unknown) => void,
	) {}

	async load(): Promise<void> {
		try {
			const data: unknown = await this.storage.loadData();
			this.enabled =
				typeof data === 'object' &&
				data !== null &&
				'searchEnabled' in data &&
				data.searchEnabled === true;
		} catch (error) {
			this.onError(error);
		}
	}

	save(enabled: boolean): Promise<void> {
		this.enabled = enabled;
		this.pending = this.pending
			.then(() => this.storage.saveData({ searchEnabled: enabled }))
			.catch(this.onError);
		return this.pending;
	}
}
