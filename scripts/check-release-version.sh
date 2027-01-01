#!/bin/sh
set -eu

version=$1
jq -e --arg version "$version" -s '
  .[0].version == $version and
  .[1].version == $version and
  .[1].minAppVersion != null and
  .[2][$version] == .[1].minAppVersion
' package.json manifest.json versions.json >/dev/null || {
  echo "Expected plugin version $version and matching minimum app version" >&2
  exit 1
}
