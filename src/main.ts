import { Notice, Plugin } from 'obsidian';
import { Migemo } from './migemo';
import { registerGlobalSearch } from './search-integration';
import { SearchPreference } from './search-preference';
import { MigemoSwitcher } from './switcher';

export default class MigemoPlugin extends Plugin {
	async onload(): Promise<void> {
		const preference = new SearchPreference(this, (error) => {
			console.error('Migemo: could not access search settings', error);
			new Notice('Migemo could not read or save the search setting.');
		});

		const migemo = new Migemo((error) => {
			console.error('Migemo: could not load the dictionary', error);
			new Notice('Migemo dictionary could not be loaded.');
		});
		this.register(() => migemo.dispose());

		const switcher = new MigemoSwitcher(this, migemo);
		this.addCommand({
			id: 'open-switcher',
			name: 'Open quick switcher',
			callback: () => switcher.show(),
		});
		await registerGlobalSearch(this, migemo, preference);
	}
}
