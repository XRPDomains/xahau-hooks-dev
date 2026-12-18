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

## Historical integration evidence

The [project build](https://github.com/XRPDomains/XahauName/blob/main/scripts/build-hooks.mjs) was one source of shared-header build examples. Starting with rc.13 the integration test supplies its record identifiers through --params. The general generator derives operations from C.

In rc.12 the text pair reported the same missing root key from empty state. With the saved snapshot after set-address, setup and goal matched the previously recorded standalone text operations. Registration and token ownership setup remained external. No new ledger submission, emission settlement or callback was performed.

The rc.11 test used two matching WASM hashes and the previously recorded snapshot after set-address. Seven probes discovered incoming set-text and clear-text. Both parameter sets, the selected execution results and complete post-state snapshots matched saved standalone ledgers 48 and 49. The missing-step control accepted with an empty delta. No fresh ledger transactions, registration, minting or full ten-handler discovery were performed.

To repeat, set XAHAU_NAMES_REPLAY to the existing replay descriptor and XAHAU_NAMES_SOURCE to the matching C source directory with handlers and shared headers. Run `node --test tests/names-sequence.test.mjs`. Private inputs stay outside the package.

The rc.10 source-only trial scanned ten entries and eight headers and retained 64 candidate inputs. These inputs have no execution or business-rule verification.

## Earlier 1.7.0-rc.8 evidence

The configured suite passed 120/120 tests with zero skips. The offline regression accepted the recorded run and rejected six changed copies covering state, execution order, rejection code, namespace, unvalidated results and missing Payment execution.

A local chain run installed all ten rc.7 handler artifacts on one standalone account. The earlier trial policy for authorization was used. The fixture was replaced before testing. No project sources or handler binaries are packaged. The recorded node was xahaud 2026.10.13-release+4119 on network 2133900 with HooksUpdate2, HookCanEmit, fixGuardDepth32 and fix20250131 explicitly configured. The node was stopped after use.

The final run validated 17 transactions including seven setup transactions, a plain Payment and nine Invokes. The plain Payment and successful Invokes each executed eight handlers with different activation sets. Recorded ledgers 46–54 include rejected transactions at 51, 52 and 53. The native-owner mismatch showed set-address accepting before authorization rejected with code 12. Invalid operation and conflicting profile masks rejected at the first and eighth active handlers with codes 4 and 3. All three left the complete namespace unchanged. A subsequent update changed only the address. The offline reviewer matched saved artifacts and receipts. No public network, production deployment, burn, original registration flow or asynchronous callback was exercised.

## Earlier 1.7.0-rc.7 evidence

Local Windows Node with Ubuntu WSL. A copied working tree subset included uncommitted source changes. The current manifest selected ten handlers. No project files were edited. The skill used an isolated compiler process per target with helper inlining and the pinned checker. These checks cannot establish equivalence to the canonical Docker build or deployment readiness.

- All ten compiled and passed guard. Nine matched the previous import/export baseline. Authorization used an additional env.otxn_id import at authorization.c line 26. A separate trial policy that required this import passed across the set. The earlier policy still blocked authorization when all ten artifacts were reused. No release policy was changed.
- A repeat reused all ten WASM modules and reran both checks. A profile.c string change rebuilt only profile and changed just its artifact. A comment in auction-rules.h rebuilt issuance and admin and left every artifact hash unchanged. Planning a change to auction-recovery-hook.h selected only admin. Planning a common.h change selected all ten.
- Review grouped 287 lexical hints into 44 source locations and rules. These remain for manual review. The new three-handler scaffold passed compilation, policy and guard for all three entries.
- The configured suite passed 116/116 without skips before adding the separate review grouping test. All four focused tests then passed with zero skips.
