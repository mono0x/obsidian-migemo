import type { Dictionary } from './migemo';

interface RegexDictionary {
	query(term: string): Pick<ReturnType<Dictionary['query']>, 'toRegex' | 'free'>;
}

export function expandSearchQuery(raw: string, dictionary: RegexDictionary): string {
	const terms = raw.trim().split(/\s+/u);
	if (
		!terms.every(
			(term) =>
				!term.startsWith('-') &&
				/^[\p{L}\p{M}\p{N}_-]+$/u.test(term) &&
				!/^(?:AND|OR|NOT|TRUE|FALSE|EMPTY)$/u.test(term),
		)
	)
		return raw;

	let expanded = false;
	const clauses = terms.map((term) => {
		if ([...term].length < 2) return term;

		const query = dictionary.query(term);
		try {
			const pattern = forNativeRegex(query.toRegex());
			expanded = true;
			return `/${pattern.replaceAll('/', '\\/')}/`;
		} finally {
			query.free();
		}
	});
	return expanded ? clauses.join(' ') : raw;
}

function forNativeRegex(pattern: string): string {
	// Migemo groups single literal characters into classes. Obsidian's non-u
	// regex needs supplementary characters outside those classes to match pairs.
	return pattern.replace(/\\[\s\S]|\[(?:\\[\s\S]|[^\]\\])*\]/gu, (token) => {
		if (!token.startsWith('[') || !/[\u{10000}-\u{10FFFF}]/u.test(token)) return token;
		const bmp: string[] = [];
		const alternatives: string[] = [];
		for (const character of token.slice(1, -1)) {
			if (character.length === 1) bmp.push(character);
			else alternatives.push(character);
		}
		if (bmp.length) alternatives.unshift(`[${bmp.join('')}]`);
		return `(?:${alternatives.join('|')})`;
	});
}
