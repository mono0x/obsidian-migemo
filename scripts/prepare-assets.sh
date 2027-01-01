#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

assets=.migemo-assets
wasm_version=0.1.0
wasm_archive=migemo-query-wasm_${wasm_version}.tar.gz
wasm_hash=0e6cd973c8d9aa5e3e75a9818d9d843ef4e76191bfeee0d3859e492a4fca8df3
dict_version=0.20261230.1
dict_archive=migemo-query-dict_${dict_version}.tar.gz
dict_hash=3905115fcdebae2705886a4e046b280138b0da520daaba7f9c8aa9d446ba7299
release_source="$wasm_archive $wasm_hash $dict_archive $dict_hash"

cache_is_current() {
	[ -f "$assets/source" ] || return 1
	cached_source=$(cat "$assets/source")
	[ "$cached_source" = local ] || [ "$cached_source" = "$release_source" ]
}

mode=${1:-}
case "$mode" in
	''|--local|--release) ;;
	*) echo 'Usage: pnpm run assets [--local|--release]' >&2; exit 2 ;;
esac

if [ -z "$mode" ] && cache_is_current; then
	exit 0
fi

temp=$(mktemp -d .migemo-assets.XXXXXXXX)
trap 'rm -rf "$temp"' EXIT
trap 'exit 1' HUP INT TERM
mkdir -p "$temp/assets/simd" "$temp/assets/dict"

download() {
	curl -fLsS --retry 3 \
		"https://github.com/mono0x/$1/releases/download/v$2/$3" -o "$temp/$3"
	printf '%s  %s\n' "$4" "$temp/$3" | shasum -a 256 -c -
}

if [ "$mode" = --local ]; then
	wasm=../migemo-query/pkg/simd
	dict=../migemo-query-dict/dist
	license=../migemo-query/LICENSE
	source=local
else
	download migemo-query "$wasm_version" "$wasm_archive" "$wasm_hash"
	download migemo-query-dict "$dict_version" "$dict_archive" "$dict_hash"
	mkdir "$temp/wasm" "$temp/dict"
	tar -xzf "$temp/$wasm_archive" -C "$temp/wasm"
	tar -xzf "$temp/$dict_archive" -C "$temp/dict"
	wasm=$temp/wasm/pkg/simd
	dict=$temp/dict
	license=$temp/wasm/LICENSE
	source=$release_source
fi

cp "$wasm/migemo_query_wasm.js" "$wasm/migemo_query_wasm.d.ts" \
	"$wasm/migemo_query_wasm_bg.wasm" "$temp/assets/simd/"
cp "$dict/migemo-compact-dict" "$temp/assets/dict/migemo-compact-dict.bin"
cp "$dict/SOURCES.md" "$dict/UniDic-BSD.txt" "$dict/Mozc-LICENSE.txt" \
	"$dict/LICENSE-2.0.txt" "$temp/assets/dict/"
cp "$license" "$temp/assets/migemo-query-LICENSE"
printf '%s\n' "$source" > "$temp/assets/source"

# Directory renames publish a completed asset set. A parallel default invocation
# can reuse the set already installed by the first one.
if [ -z "$mode" ] && cache_is_current; then
	exit 0
fi
if [ -d "$assets" ]; then
	mv "$assets" "$temp/previous"
fi
node --input-type=module -e '
	import { renameSync } from "node:fs";
	const [source, destination, mode] = process.argv.slice(1);
	try {
		renameSync(source, destination);
	} catch (error) {
		if (mode || !["EEXIST", "ENOTEMPTY"].includes(error.code)) throw error;
	}
' "$temp/assets" "$assets" "$mode"
