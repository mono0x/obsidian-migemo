#!/bin/sh
set -eu

vault=${OBSIDIAN_VAULT:-}
default_path=
if [ -z "$vault" ]; then
	default_path=$(obsidian vault info=path)
	if [ -z "$default_path" ]; then
		echo 'Obsidian CLI returned an empty vault path. Set OBSIDIAN_VAULT to a vault name or ID.' >&2
		exit 1
	fi
	vault=$(basename "$default_path")
fi

vault_path=$(obsidian "vault=$vault" vault info=path)
if [ -n "$default_path" ] && [ "$vault_path" != "$default_path" ]; then
	echo 'Obsidian CLI resolved a different vault. Set OBSIDIAN_VAULT to the intended vault ID.' >&2
	exit 1
fi
if [ -z "$vault_path" ] || [ ! -d "$vault_path/.obsidian" ]; then
	printf 'Expected an existing .obsidian directory in vault "%s".\n' "$vault" >&2
	exit 1
fi

plugin_dir=$vault_path/.obsidian/plugins/migemo
mkdir -p "$plugin_dir"
cp main.js manifest.json styles.css "$plugin_dir/"

enabled=$(obsidian "vault=$vault" plugins:enabled)
if printf '%s\n' "$enabled" | grep -Fxq migemo; then
	obsidian "vault=$vault" plugin:reload id=migemo
else
	echo 'Enable Migemo manually in Settings → Community plugins.'
fi
