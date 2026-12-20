# Build, install and test on a disposable ledger

Use this mode when the user wants a standalone rehearsal. From the skill directory, run one command for an existing project.

```sh
node scripts/test-project.mjs --project ../my-project --ledger
```

For a first project, choose a path that does not already exist.

```sh
node scripts/test-project.mjs --new owner-setting --project ../my-first-hook --ledger
```

Omit --new when repeating. The shared-state template exercises two handlers and rollback. The auto-forward template exercises one emitted Payment and callback. From a project with the skill installed for Codex, run `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --ledger`.

## Environment

Use Linux x86_64 or Windows with Ubuntu on WSL x86_64. Install Node 20.12+, npm, g++ with C++17 support and Python 3 (g++ and Python inside WSL on Windows). The first run needs a writable skill folder, internet access and temporary disk space for compiler dependencies, the ledger client, a 184 MB node binary, a private copy and a new database.

First use downloads [the pinned Linux release](https://github.com/Xahau/xahaud/releases/tag/2026.12.7-release%2B4453) into build/standalone in the skill. The SHA-256 must match scripts/standalone.mjs. The supervisor verifies the private copy again. Use --xahaud FILE to supply the same verified binary from the host filesystem. Use --offline after setup to prevent downloads. Loopback communication still runs in ledger mode. The binary is excluded from the package.

## Upgrading to 1.7.3

The pin changed from 4119 to 4453. Existing project files and the one-command test entry point stay the same. If you used the default cache, run the usual ledger command once with downloads enabled. The new binary uses a separate version directory. The older cache can remain in place.

On a prepared offline host, transfer the Linux x86_64 binary from the release above. Its SHA-256 must be `7a595793b3db47ca2406f69192085f7dd663e03f2781d5b9e3950c93432f3f1c`. Replace the example paths with the existing project and binary locations.

```sh
node scripts/test-project.mjs --project ../my-project --ledger --offline --xahaud ../xahaud
```

An old binary supplied through --xahaud fails verification. Update that path before retrying. The skill ZIP and the node binary have separate checksums.

## What the runner does

1. Complete the [project pipeline](test-project.md). Resolve build, artifact policy, guard, test failures and incomplete coverage before deployment. A single Hook needs protocol/policy.json. The manifest builder uses per-handler policies. Guard cannot be skipped.
2. Refuse busy loopback ports 18274 and 18275. Start a fresh xahaud with --standalone --start, a private database, NetworkID 2133900 and local features HooksUpdate2, HookCanEmit, fixGuardDepth32 and fix20250131. The feature set is local to this exercise.
3. Confirm that HTTP and WebSocket report the same node public key and pinned version. Confirm network ID and manual ledger advancement before signing. Use only disposable in-memory wallets and the private ledger's genesis funds. No user wallet, remote URL or public network is selected.
4. Fund the test accounts, install the checked artifacts and validate Hook hashes in manifest order. Journal signed hashes before single submission. Inspect validated transactions, return codes and state changes at the transaction ledger index.
5. Stop the owned process and remove its temporary database. Evidence stays under the project run directory. Each new run starts with fresh accounts and empty state. A successful local installation is temporary.

## Which cases reach the ledger

For synchronous runs the priority is tests/ledger.json, then tests/chain.json for multiple handlers, then generated synchronous cases. For a single module the generated inputs and expected state are converted to chain format. Use main as the name for a standalone source. A one-entry manifest uses its handler name. An explicit tests/ledger.json uses the [chain format](multi-hook-testing.md) with 1–100 Invoke or native Payment cases and at least one execution per installed handler. Start from empty state and represent setup with transactions. Mock-only fixture overrides, fixed accounts and seeded state cannot be installed this way. Use deterministic state or supply a compatible native suite.

A hook entry can include hookParameters as an array of hex name and value objects. The mock and SetHook use the same bytes. Synchronous mode disables emissions. The runner verifies each receipt and compares the complete final state with mock replay. For offline rechecking from a run directory, substitute the installed script path.

```sh
node /path/to/skill/scripts/test-chain.mjs --suite ledger/suite.json --build build --replay ledger/receipts.json --compare
```

Without a project plan, eligible Payment emitters use [automatic network discovery](network-discovery.md). A discovered network can include multiple handlers and generations. The original timeline runner remains available for other supported inputs.

For a declared tree of native payments across accounts, use [multi-account and multi-emission testing](payment-network.md). The relay template generates tests/network.json automatically. This file selects the network runner in both mock and ledger mode.

For an automatically generated single-emitter timeline the native stage exercises its first success scenario. It supports one child native Payment settling within eight ledger closes. It binds inferred 20-byte installation parameters to the disposable peer. Explicit --hook-params values remain unchanged. Check these assumptions before interpreting the results. The runner matches the child's parent ID, emitting hash, generation, result and callback executions. It reruns the timeline with the observed account IDs, transaction hashes and ledger indices, then compares pending and settled namespace bytes. Other [timeline scenarios](async-testing.md) stay in the mock. Custom timeline recipes, arbitrary child types and delayed recovery beyond that window need separate native adapters.

[Scenario exploration](property-testing.md) extends synchronous suites. Payment networks can launch a second disposable node after confirmed shutdown to check one additional amount. Keep the two ledgers and their transaction counts separate.

## Read the result

Read [business invariant evidence](business-invariants.md) separately from deployment. Synchronous invariant probes can append cases to the run's suite. AccountRoot deltas are verified after receipt replay.

Check report.json for ledger.source, installHash, cases, finalStateMatches and node STOPPED. Only a verified emitted child sets nativeSettlement to PASS. Inspect ledger/comparison.json and ledger/receipts.json for detailed evidence. Single-emitter timeline runs include the rebound timeline in the receipts file. Network runs put the replay in the comparison file. Keep evidence private because it includes project code and transactions.

If a port is in use, leave the other process alone. Retry when both ports are free. A failed run may already have installed the Hook or submitted a transaction. Check the journal before investigating. The runner never resubmits an ambiguous transaction. If shutdown is unconfirmed, inspect the supervisor diagnostics before attempting another run.
