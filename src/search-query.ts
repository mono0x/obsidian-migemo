import type { Dictionary } from './migemo';

interface RegexDictionary {
	query(term: string): Pick<ReturnType<Dictionary['query']>, 'toRegex' | 'free'>;
}

export function expandSearchQuery(raw: string, dictionary: RegexDictionary): string {
	const terms = raw.trim().split(/\s+/u);
	if (!terms.every((term) =>
		/^[\p{L}\p{M}\p{N}_]+$/u.test(term) && !/^(?:AND|OR|NOT|TRUE|FALSE|EMPTY)$/u.test(term),
	)) return raw;

	let expanded = false;
	const clauses = terms.map((term) => {
		if ([...term].length < 2) return term;

		const query = dictionary.query(term);
		try {
			const pattern = query.toRegex();
			// Native Search compiles regex literals without the Unicode flag.
			if (/[\u{10000}-\u{10FFFF}]/u.test(pattern)) return term;
			expanded = true;
			return `/${pattern.replaceAll('/', '\\/')}/`;
		} finally {
			query.free();
		}
	});
	return expanded ? clauses.join(' ') : raw;
}
