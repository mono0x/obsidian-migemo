import type { Dictionary } from './migemo';

export interface FileEntry<T> {
	file: T;
	basename: string;
	aliases: string[];
	path: string;
	recent: number;
}

interface FileMatch<T> {
	entry: FileEntry<T>;
	alias?: string;
	score: number;
}

export function normalize(value: string): string {
	return value.normalize('NFC').toLowerCase();
}

export function searchTerms(input: string): string[] {
	return normalize(input).split(/\s+/u).filter(Boolean);
}

const pathCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function rankFiles<T>(
	entries: FileEntry<T>[],
	input: string,
	dictionary: Dictionary | null,
	limit: number,
): FileMatch<T>[] {
	const terms = searchTerms(input);
	if (!terms.length) {
		return entries
			.filter(({ recent }) => Number.isFinite(recent))
			.sort((left, right) => left.recent - right.recent)
			.slice(0, limit)
			.map((entry) => ({ entry, score: 0 }));
	}

	const queries: ReturnType<Dictionary['query']>[] = [];
	try {
		if (dictionary) {
			for (const term of terms) queries.push(dictionary.query(term));
		}
		const matches: FileMatch<T>[] = [];
		for (const entry of entries) {
			const match: FileMatch<T> = { entry, score: 0 };
			const basename = normalize(entry.basename);
			const path = normalize(entry.path);
			const aliases = entry.aliases.map((alias) => ({
				label: alias,
				value: normalize(alias),
			}));
			for (const [index, term] of terms.entries()) {
				const query = queries[index];
				const nameScore = score(basename, term, query);
				if (Number.isFinite(nameScore)) {
					match.score += nameScore;
					continue;
				}

				let aliasScore = Infinity;
				let matchedAlias: string | undefined;
				for (const alias of aliases) {
					const result = score(alias.value, term, query);
					if (result >= aliasScore) continue;
					aliasScore = result;
					matchedAlias = alias.label;
					if (result === 0) break;
				}
				if (matchedAlias !== undefined) {
					match.score += aliasScore + 4;
					match.alias ??= matchedAlias;
					continue;
				}

				match.score += score(path, term, query) + 8;
				if (!Number.isFinite(match.score)) break;
			}
			if (Number.isFinite(match.score)) matches.push(match);
		}
		return matches
			.sort(
				(left, right) =>
					left.score - right.score ||
					left.entry.recent - right.entry.recent ||
					pathCollator.compare(left.entry.path, right.entry.path),
			)
			.slice(0, limit);
	} finally {
		for (const query of queries) query.free();
	}
}

function score(
	value: string,
	term: string,
	query: ReturnType<Dictionary['query']> | undefined,
): number {
	if (value === term) return 0;
	if (value.startsWith(term)) return 1;
	if (value.includes(term)) return 2;
	return query?.isMatch(value) ? 3 : Infinity;
}
