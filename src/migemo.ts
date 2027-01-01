import { Dictionary, initSync } from '../.migemo-assets/simd/migemo_query_wasm.js';
import wasm from '../.migemo-assets/simd/migemo_query_wasm_bg.wasm';
import dictionary from '../.migemo-assets/dict/migemo-compact-dict.bin';

export type { Dictionary } from '../.migemo-assets/simd/migemo_query_wasm.js';

export class Migemo {
	dictionary: Dictionary | null = null;
	private loading: Promise<Dictionary | null> | undefined;
	private disposed = false;

	constructor(private readonly onLoadError?: (error: unknown) => void) {}

	load(): Promise<Dictionary | null> {
		if (this.disposed) return Promise.resolve(null);
		return (this.loading ??= this.initialize().catch((error: unknown) => {
			this.loading = undefined;
			if (!this.disposed) this.onLoadError?.(error);
			return null;
		}));
	}

	dispose(): void {
		this.disposed = true;
		this.dictionary?.free();
		this.dictionary = null;
	}

	private async initialize(): Promise<Dictionary | null> {
		const module = await WebAssembly.compile(wasm);
		if (this.disposed) return null;
		initSync({ module });
		return (this.dictionary = new Dictionary(dictionary));
	}
}
