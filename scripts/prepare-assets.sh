#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

assets=.migemo-assets
mode=${1:-}
case "$mode" in
	'') [ ! -d "$assets" ] || exit 0 ;;
	--local|--release) ;;
	*) echo 'Usage: npm run assets -- [--local|--release]' >&2; exit 2 ;;
esac

temp=$(mktemp -d .migemo-assets.XXXXXXXX)
trap 'rm -rf "$temp"' EXIT
trap 'exit 1' HUP INT TERM
mkdir -p "$temp/assets/simd" "$temp/assets/dict"

download() {
	curl -fLsS --retry 3 -H 'Accept: application/octet-stream' \
		"https://api.github.com/repos/mono0x/$1/releases/assets/$2" -o "$temp/$3"
	printf '%s  %s\n' "$4" "$temp/$3" | shasum -a 256 -c -
}

if [ "$mode" = --local ]; then
	wasm=../migemo-query/pkg/simd
	dict=../migemo-query-dict/dist
	license=../migemo-query/LICENSE
else
	# migemo-query v0.1.0 and migemo-query-dict v0.20261230.1
	download migemo-query 972388938 migemo-query-wasm_0.1.0.tar.gz \
		0e6cd973c8d9aa5e3e75a9818d9d843ef4e76191bfeee0d3859e492a4fca8df3
	download migemo-query-dict 971581755 migemo-query-dict_0.20261230.1.tar.gz \
		3905115fcdebae2705886a4e046b280138b0da520daaba7f9c8aa9d446ba7299
	mkdir "$temp/wasm" "$temp/dict"
	tar -xzf "$temp/migemo-query-wasm_0.1.0.tar.gz" -C "$temp/wasm"
	tar -xzf "$temp/migemo-query-dict_0.20261230.1.tar.gz" -C "$temp/dict"
	wasm=$temp/wasm/pkg/simd
	dict=$temp/dict
	license=$temp/wasm/LICENSE
fi

cp "$wasm/migemo_query_wasm.js" "$wasm/migemo_query_wasm.d.ts" \
	"$wasm/migemo_query_wasm_bg.wasm" "$temp/assets/simd/"
cp "$dict/migemo-compact-dict" "$temp/assets/dict/migemo-compact-dict.bin"
cp "$dict/SOURCES.md" "$dict/UniDic-BSD.txt" "$dict/Mozc-LICENSE.txt" \
	"$dict/LICENSE-2.0.txt" "$temp/assets/dict/"
cp "$license" "$temp/assets/migemo-query-LICENSE"

# Directory renames publish a completed asset set. A parallel default invocation
# can reuse the set already installed by the first one.
if [ -z "$mode" ] && [ -d "$assets" ]; then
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
