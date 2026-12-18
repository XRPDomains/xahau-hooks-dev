# Test ten XahauName handlers on one standalone account

Use this project-specific integration test only for a matching checkout. It requires the user's project artifacts and a disposable local node. The skill contains no XahauName handler source or compiled modules. For other contracts first map their manifest, triggers, setup and expected return values. Do not assume ten slots or these operations on another target.

## Inputs and scope

Start with [checked handler builds](multi-handler.md). The test requires a CHECKED handlers.json, per-handler guard and policy passes, matching WASM digests and exact order. Review the policy exceptions and the actual code first. The exercise used an explicit trial allowance for the additional authorization import. Never relax a release policy to make a test pass.

The fixture is a temporary, self-only state writer for this isolated test. It binds alice.xah and bravo.xah to the same test sender and two different native URITokens. The first token belongs to the sender and the second to the Hook account. The ten project handlers replace the fixture before the routing tests. This setup bypasses registration, pricing and mint callbacks. Never use the fixture on a real account.

## Build and run

Run from the skill directory after compiler setup. Use absolute paths or replace the example paths. On Linux Node omit --wsl Ubuntu. Choose fresh outputs.

```sh
node scripts/build-hook.mjs --source assets/name-chain-fixture.c --policy assets/name-chain-policy.json --wsl Ubuntu --out build/names-fixture
npm ci --prefix assets/examples/deploy --ignore-scripts --no-audit --no-fund
```

Use the [standalone node configuration](auto-forward.md) with a new empty database, loopback only, NetworkID 2133900, port 18275 and the following features in the original features section.

```ini
[features]
HooksUpdate2
HookCanEmit
fixGuardDepth32
fix20250131
```

These are the local rules exercised on the recorded node. The default guard checker uses dummy rules and cannot prove ledger acceptance. With only HooksUpdate2 the node returned temDISABLED for HookCanEmit. Adding HookCanEmit alone still yielded temMALFORMED on the ten-module install. The recorded combination passed. This comparison does not isolate either guard fix individually or establish public activation.

Only run the next command for an authorized local rehearsal. It signs disposable transactions and closes ledgers. The endpoint is fixed. A failed run leaves a journal. Check the last transaction by hash before any recovery. Do not resubmit ambiguous writes. Stop the node after testing.

```sh
node assets/examples/deploy/probe-auto-forward-local.mjs --names-dir build/handlers --fixture-dir build/names-fixture --out build/names-receipts.json
```

## Routing and atomicity

The installed order is issuance, set-address, authorization, set-text, clear-text, control, admin, claim, burn and profile. All use one namespace. A plain Payment skips claim and burn. Invoke skips issuance and burn. On successful Invoke check the eight matching execution hashes, indices, HookResult 3 and return code 0. Compare exact namespace bytes after each step including the records index. A Hook reporting accept does not establish a committed write.

| Scenario | Required evidence |
|---|---|
| Other marker | No state change. |
| Address, text and deletion | Only the intended record and index change. |
| Profile with op 06 | set-text passes and profile writes the name. |
| Native owner mismatch | set-address accepts first. authorization rejects with code 12. No address or index persists for bravo. |
| Invalid op 08 | set-address rejects with code 4. No later handler runs. |
| Invalid profile | Seven earlier executions accept. profile rejects with code 3. |
| Valid address update after rollback | Only the existing address changes. |

The three expected rejections must validate as tecHOOK_REJECTED, with the exact rejecting HookResult 2, return code and message. Require unchanged namespace bytes and no committed HookState change in metadata. Transaction fees and sequence numbers are separate from HookState.

## Offline receipt review

```sh
node scripts/check-names-chain.mjs --names-dir build/handlers --fixture-dir build/names-fixture --evidence build/names-receipts.json --out build/names-review.json
```

Keep raw receipts private with the build outputs. They include CreateCode. The review uses local files only, reconstructs the expected calls and compares receipts, module hashes, installation order, execution results and state. It does not authenticate signatures or independently query a ledger. For regression tests point XAHAU_NAMES_REPLAY to a JSON file containing absolute paths in the fields handlers, fixture and evidence. Run `node --test tests/names-chain.test.mjs`. The optional replay test edits temporary copies only.
