#!/usr/bin/env bash
# Publish only the tested remote main. Leave the caller's index and working tree alone.
set -euo pipefail
repo=$(git rev-parse --show-toplevel)
git fetch --no-tags origin '+refs/heads/main:refs/remotes/origin/main'
tmp=$(mktemp -d)
trap 'git -C "$repo" worktree remove --force "$tmp/build" && rmdir "$tmp"' EXIT
git worktree add --detach "$tmp/build" origin/main
cd "$tmp/build"
source_commit=$(git rev-parse HEAD)
npm ci
npm run build
npm test
test -s plugin-orca/orca-plugin.json
test -s plugin-orca/panel.html
node -e "import('./plugin-orca/worker.mjs')"
if command -v orca >/dev/null; then
  orca plugin check plugin-orca
fi

git add -- plugin-orca
tree=$(git write-tree --prefix=plugin-orca/)
git fetch --no-tags origin '+refs/heads/*:refs/remotes/origin/*'
if [[ $(git rev-parse origin/main) != "$source_commit" ]]; then
  echo 'A main mudou durante os testes. Execute novamente.' >&2
  exit 1
fi
parents=()
if git show-ref --verify --quiet refs/remotes/origin/plugin; then
  if [[ $(git rev-parse 'origin/plugin^{tree}') == "$tree" ]]; then
    echo 'Plugin já publicado.'
    exit 0
  fi
  parents=(-p origin/plugin)
fi
commit=$(git commit-tree "$tree" "${parents[@]}" -m "AI Factory · main $source_commit")
git push origin "$commit:refs/heads/plugin"
