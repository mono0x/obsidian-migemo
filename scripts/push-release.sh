#!/usr/bin/env bash
set -euo pipefail

release_git() {
	git -c credential.helper= -c 'credential.helper=!gh auth git-credential' "$@"
}

commit=$GITHUB_SHA
if ! git diff --quiet "$GITHUB_SHA" -- package.json manifest.json versions.json; then
	api="repos/$GITHUB_REPOSITORY/git"
	tree=$(jq -n --arg base "$(git rev-parse "$GITHUB_SHA^{tree}")" \
		--rawfile package package.json --rawfile manifest manifest.json --rawfile versions versions.json '
		{base_tree: $base, tree: (
			{"package.json": $package, "manifest.json": $manifest, "versions.json": $versions}
			| to_entries | map({path: .key, mode: "100644", type: "blob", content: .value})
		)}' | gh api "$api/trees" --method POST --input - --jq .sha)

	# GitHub signs for the App when it supplies both the author and the committer.
	commit=$(gh api "$api/commits" -f message="Bump version to $RELEASE_TAG" \
		-f tree="$tree" -f "parents[]=$GITHUB_SHA" |
		jq -er 'if .verification.verified == true then .sha else error("Unverified release commit: \(.verification.reason)") end')
	release_git fetch --no-tags origin "$commit"
fi

release_git push --atomic origin "$commit:refs/heads/main" "$commit:refs/tags/$RELEASE_TAG"
