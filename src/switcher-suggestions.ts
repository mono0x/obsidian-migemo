/// <reference lib="es2022.intl" />

import type { SearchMatches } from 'obsidian';
import { type FileEntry, normalize, rankFiles, searchTerms } from './file-ranking';
import type { Dictionary } from './migemo';

type Query = ReturnType<Dictionary['queryLongest']>;

const graphemes = new Intl.Segmenter();

export function getSwitcherSuggestions<T>(
	entries: FileEntry<T>[],
	input: string,
	dictionary: Dictionary | null,
	limit: number,
) {
	const matches = rankFiles(entries, input, dictionary, limit);
	if (!matches.length) return [];
	const terms = [...new Set(searchTerms(input))];
	const queries: Query[] = [];
	try {
		if (dictionary) {
			for (const term of terms) queries.push(dictionary.queryLongest(term));
		}
		return matches.map((match) => {
			const { entry, alias } = match;
			const nameStart = entry.path.lastIndexOf('/') + 1;
			const filename = entry.path.slice(nameStart);
			const name = filename.toLowerCase().endsWith('.md') ? entry.basename : filename;
			const parent = entry.path.slice(0, Math.max(0, nameStart - 1));
			const pathMatches = findMatches(entry.path, terms, queries);
			return {
				...match,
				name,
				parent,
				nameMatches: clipMatches(pathMatches, nameStart, name.length),
				parentMatches: clipMatches(pathMatches, 0, parent.length),
				aliasMatches: alias ? findMatches(alias, terms, queries) : [],
			};
		});
	} finally {
		for (const query of queries) query.free();
	}
}

function findMatches(text: string, terms: string[], queries: Query[]): SearchMatches {
	if (!terms.length) return [];
	const normalized = normalize(text);
	const ranges: SearchMatches = [];
	for (const term of terms) {
		for (
			let start = normalized.indexOf(term);
			start >= 0;
			start = normalized.indexOf(term, start + 1)
		) {
			ranges.push([start, start + term.length]);
		}
	}
	for (const query of queries) {
		const offsets = query.findAll(normalized);
		for (let index = 0; index < offsets.length; index += 2) {
			const start = offsets[index];
			const end = offsets[index + 1];
			if (start !== undefined && end !== undefined && start < end) ranges.push([start, end]);
		}
	}
	if (!ranges.length) return [];
	return originalRanges(text, ranges);
}

function originalRanges(text: string, ranges: SearchMatches): SearchMatches {
	const originalStarts: number[] = [];
	const originalEnds: number[] = [];
	for (const { segment, index } of graphemes.segment(text)) {
		const length = normalize(segment).length;
		for (let offset = 0; offset < length; offset++) {
			originalStarts.push(index);
			originalEnds.push(index + segment.length);
		}
	}
	const merged: SearchMatches = [];
	for (const [start, end] of ranges.sort(([left], [right]) => left - right)) {
		const from = originalStarts[start];
		const to = originalEnds[end - 1];
		if (from === undefined || to === undefined) continue;
		const previous = merged[merged.length - 1];
		if (previous && from <= previous[1]) previous[1] = Math.max(previous[1], to);
		else merged.push([from, to]);
	}
	return merged;
}

function clipMatches(matches: SearchMatches, offset: number, length: number): SearchMatches {
	return matches.flatMap(([start, end]) => {
		const from = Math.max(0, start - offset);
		const to = Math.min(length, end - offset);
		return from < to ? [[from, to]] : [];
	});
}
