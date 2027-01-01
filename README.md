# Migemo for Obsidian

Migemo expands romaji into Japanese spellings, including hiragana, katakana, and
dictionary entries. For example, `kensaku` can find `検索`. Use `-` within or at
the end of a romaji term for the long vowel mark `ー`, as in `ko-hi-` for `コーヒー`.

## Quick switcher

Run **Migemo: Open quick switcher** from the command palette. To use it for
Cmd+O on macOS or Ctrl+O on other platforms, assign that shortcut under
**Settings → Hotkeys** and remove it from the built-in **Quick switcher: Open
quick switcher** command.

With an empty query, the switcher shows recently opened files. Type romaji or
Japanese to search basenames, aliases, and vault-relative paths. A standalone
`-` can find `ー`. Every space-separated term must match somewhere in the same
file. Basename matches rank ahead of alias and path matches, with exact matches
ahead of prefixes, substrings, and Migemo matches within each field. Recent
files win ties.
Press **Enter** to open the selection or **Cmd/Ctrl+Enter** to open it in a new tab.

## Content search

Enable Obsidian's **Search** core plugin and open its Search tab. Select **M** next
to the search field, then type a query such as `nihon kensaku`. The terms are
combined with AND. The field keeps your typed query while Obsidian runs the
expanded regular expressions and displays its usual results, context, and
sorting. Select **M** again to run the original query.

Migemo search is off by default. New Search tabs remember the last **M** setting
you selected in this vault, even after restarting Obsidian. The plugin saves
only the toggle state, not your search terms.

Search operators such as `-draft`, quoted phrases, explicit `/regex/`, and other
queries with special syntax go to Obsidian as typed. Single-character terms,
including a standalone `-`, skip Migemo expansion to keep broad searches
responsive. Obsidian's native search runs these regular expressions without the
Unicode flag. Migemo emits characters outside the Basic Multilingual Plane as
full-character alternatives to preserve those matches. Migemo pauses during IME
composition.

Content search depends on the built-in Search tab's internal DOM structure and
the `query` field in its view state. While **M** is on, Migemo watches the
search explanation for changes so it can reapply the query when you change
options such as **Match case**. Obsidian updates may break this integration.
If Migemo cannot find the expected controls, it leaves the Search tab unchanged.
The **M** toggle is disabled in Search views with Advanced search controls.
[Advanced search integration](https://github.com/clingfei/advanced-search/blob/49d3835674f348300c353c98ad7c2c465e11084e/src/search/search-view-integration.ts)

## Install

Copy `main.js`, `manifest.json`, and `styles.css` into
`<vault>/.obsidian/plugins/migemo/`. Reload Obsidian and enable **Migemo** under
**Settings → Community plugins**. Search runs locally with the bundled dictionary.
Migemo requires WebAssembly SIMD support in Obsidian's browser engine. If the
dictionary fails to load, Search keeps **M** on and uses the original query.
Turn **M** off and back on or reopen the quick switcher to retry.

## Build from a clean checkout

Use [mise](https://mise.jdx.dev/) to install the hk, Node.js, and pnpm versions in
`mise.toml`. Activate mise in your shell to use the pinned tools.
The build also requires `curl`, `tar`, and `shasum`.

```sh
mise install hk node pnpm
pnpm install --frozen-lockfile
hk check --all
pnpm test
pnpm run build
```

The first check, test, build, or watch run downloads and verifies these release archives.
The asset cache is local to this checkout and ignored by Git. Build commands
refresh cached release assets when a version or checksum changes. The resulting
`main.js` contains the SIMD WASM module, compact dictionary, and source and license
notices.

| Release                                                                                                   | SHA-256 of the archive                                             |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [migemo-query v0.1.0](https://github.com/mono0x/migemo-query/releases/tag/v0.1.0)                         | `0e6cd973c8d9aa5e3e75a9818d9d843ef4e76191bfeee0d3859e492a4fca8df3` |
| [migemo-query-dict v0.20261230.1](https://github.com/mono0x/migemo-query-dict/releases/tag/v0.20261230.1) | `3905115fcdebae2705886a4e046b280138b0da520daaba7f9c8aa9d446ba7299` |

### Check and format

Run `hk check --all` to check formatting, lint the code, and run TypeScript
type checking through hk. The build only bundles the plugin.
Use `hk fix --all --step oxfmt --no-stage` for oxfmt alone or
`hk fix --all --no-stage` to apply ESLint fixes and format the result.
Neither command stages changes.

To run hk on staged files at commit time, run `hk install --mise` once
unless you already have global hk hooks.

### Deploy to a local vault

Keep Obsidian running with the [Obsidian CLI](https://help.obsidian.md/cli)
enabled and `obsidian` available on your `PATH`. Run `pnpm run deploy` to build
and copy `main.js`, `manifest.json`, and `styles.css` into
`.obsidian/plugins/migemo/`. The vault must already have a `.obsidian` directory.

By default, the CLI uses the vault that contains the working directory or, if
the directory is outside a vault, the most recently focused vault. Select a
specific vault by name or ID with `OBSIDIAN_VAULT`.

```sh
OBSIDIAN_VAULT=Notes pnpm run deploy
```

Deploy reloads Migemo if it is already enabled in the target vault. On first
install, enable **Migemo** under **Settings → Community plugins**.

### Use local upstream builds

With both upstream checkouts next to this repository, build their artifacts,
then select them for this checkout.

```sh
(cd ../migemo-query && mise run wasm)
(cd ../migemo-query-dict && mise exec -- ./build.sh)
pnpm run assets --local
pnpm test
pnpm run build
```

The asset command copies `../migemo-query/pkg/simd` and
`../migemo-query-dict/dist` into the local cache. Run it again after rebuilding
either dependency. Run `pnpm run assets --release` to switch back to the
pinned archives.

The dictionary combines data from UniDic, Mozc, and SudachiDict. The notices
embedded in `main.js` include the upstream dictionary's source URLs, extraction
details, and license texts.

## License

Migemo for Obsidian is available under the [MIT License](LICENSE).
The original [Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin/tree/ee71d2a)
is licensed under 0BSD, copyright 2020–2026 Dynalist Inc.
The bundled WASM module and dictionary retain their own licenses.

## Release

Install the GitHub App on this repository with permission to write contents,
push to `main`, and create release tags. In **Settings → Environments**, create
the `release` environment. Under **Deployment branches and tags**, select
**Selected branches and tags** and add only the `main` branch. This limits
access to the App's private key to workflows running on `main`.

In that environment, set the `RELEASE_APP_CLIENT_ID` variable and the
`RELEASE_APP_PRIVATE_KEY` secret.

1. Wait for **CI** to pass on `main`.
2. Select **Actions → Release → Run workflow** on `main`. Enter a stable
   version such as `0.0.1` without a leading `v`. You can use the current
   version if it has no tag yet.
3. If the version changes, **Release** asks GitHub to sign the version commit
   for the App and checks the signature before pushing the commit and tag
   together. The App needs a bypass for required status checks because CI
   runs after the push. The tag starts **Publish**, which runs **Release build**
   only after CI passes on the tag.
4. Review the draft and its three files in **Releases** before publishing it.

If **Publish** fails temporarily, rerun it on the existing tag. Rerun all
jobs if the build artifacts have expired after seven days.

To verify a downloaded file, replace the version below with its release tag.
Run the same command for `manifest.json` and `styles.css`.

```sh
gh attestation verify main.js --repo mono0x/obsidian-migemo \
  --signer-workflow mono0x/obsidian-migemo/.github/workflows/release-build.yml \
  --source-ref refs/tags/0.0.1
```
