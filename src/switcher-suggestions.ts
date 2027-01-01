import { type FileEntry, rankFiles } from './file-ranking';
import type { Dictionary } from './migemo';

export function getSwitcherSuggestions<T>(
	entries: FileEntry<T>[],
	input: string,
	dictionary: Dictionary | null,
	limit: number,
) {
	return rankFiles(entries, input, dictionary, limit).map((match) => {
		const { entry } = match;
		const separator = entry.path.lastIndexOf('/');
		const filename = entry.path.slice(separator + 1);
		return {
			...match,
			name: filename.toLowerCase().endsWith('.md') ? entry.basename : filename,
			parent: separator >= 0 ? entry.path.slice(0, separator) : '',
		};
	});
}
