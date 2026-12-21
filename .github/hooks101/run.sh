#!/usr/bin/env bash
# Run from the skill repository with a fresh, absolute output path outside the checkout.
set -euo pipefail
out=${1:?Usage: bash .github/hooks101/run.sh /absolute/new-directory}
[[ "$out" == /* ]]
mkdir "$out"
scripts="$PWD/.github/hooks101"
revision=6a5b9b688630796c53d327bba47d304ae5ac713e
echo "$revision" > "$out/revision.txt"
git init -q "$out/upstream"
git -C "$out/upstream" fetch --quiet --depth=1 https://github.com/Handy4ndy/XahauHooks101.git "$revision"
test "$(git -C "$out/upstream" rev-parse FETCH_HEAD)" = "$revision"
mkdir "$out/original"
git -C "$out/upstream" archive "$revision" | tar xf - -C "$out/original"
cp -r "$out/original" "$out/adapted"
(cd "$out/adapted" && git apply --unidiff-zero -p2 "$scripts/compat.patch")

# Unchanged upstream has known failures. Verify the counts and per-file results in verify.mjs.
baseline() {
  local name=$1 status=0
  shift
  node scripts/build-hooks.mjs --source "$out/original" --all "$@" --out "$out/$name" || status=$?
  test "$status" = 1 && test -s "$out/$name/batch.json"
}
baseline default
baseline raw --legacy-payment
node "$scripts/automatic.mjs" "$out"
node "$scripts/guard-projects.mjs" "$out"
node "$scripts/cases.mjs" "$out" --guard-repairs
node "$scripts/ledger.mjs" "$out" --guard-repairs
node scripts/build-hooks.mjs --source "$out/adapted" --all --legacy-payment --out "$out/complete"
node scripts/check-corpus.mjs --batch "$out/complete/batch.json" --out "$out/checks.json"
node "$scripts/cases.mjs" "$out"
node "$scripts/ledger.mjs" "$out"
node "$scripts/verify.mjs" "$out"
