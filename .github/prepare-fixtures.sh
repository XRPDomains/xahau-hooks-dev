# Sourced by the installed Linux suite after the local relay project has run.
set -euo pipefail
export XAHAU_DISCOVERY_BATCH="$RUNNER_TEMP/batch"
export XAHAU_ABI_UPSTREAM="$RUNNER_TEMP/decoder"
export XAHAU_NAMES_SOURCE="$RUNNER_TEMP/example/hook/src"
export XAHAU_NAMES_REPLAY="$RUNNER_TEMP/names.json"

# Fetch only the public revisions reviewed for these tests. Never execute project build scripts.
checkout_revision() {
  local url=$1 sha=$2 dest=$3
  git init -q "$dest"
  git -C "$dest" fetch --quiet --depth=1 "$url" "$sha"
  git -C "$dest" checkout --quiet --detach "$sha"
  test "$(git -C "$dest" rev-parse HEAD)" = "$sha"
}
checkout_revision https://github.com/XRPLWin/xahau-hooks-abi-skill.git \
  "$(node -p "require('./assets/explorer-abi-upstream.json').revision")" "$XAHAU_ABI_UPSTREAM"
npm ci --ignore-scripts --no-audit --no-fund --prefix "$XAHAU_ABI_UPSTREAM/scripts"
checkout_revision https://github.com/XRPDomains/XahauName.git \
  acf7d1ec023fb77071f979dc99d3f4ee20fb61e7 "$RUNNER_TEMP/example"

mkdir -p "$RUNNER_TEMP/emitters/handlers" "$RUNNER_TEMP/emitters/policies"
for name in relay auto-forward; do
  cp "assets/examples/$name.c" "$RUNNER_TEMP/emitters/handlers/$name.c"
done
cp "$RUNNER_TEMP/relay/protocol/policy.json" "$RUNNER_TEMP/emitters/policies/relay.json"
cp assets/auto-forward-artifact-policy.json "$RUNNER_TEMP/emitters/policies/auto-forward.json"
echo '["relay","auto-forward"]' > "$RUNNER_TEMP/emitters/order.json"
node scripts/build-handlers.mjs --source "$RUNNER_TEMP/emitters" --manifest "$RUNNER_TEMP/emitters/order.json" \
  --policies "$RUNNER_TEMP/emitters/policies" --out "$XAHAU_DISCOVERY_BATCH" > "$RUNNER_TEMP/emitters-build.json"
node .github/prepare-chain.mjs
