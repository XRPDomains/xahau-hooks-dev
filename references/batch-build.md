# Ordered local builds

For named handlers with a shared header tree, individual policies or incremental builds use the [multi-handler workflow](multi-handler.md). This guide covers independent C files.

Use Node 20+ from the installed skill root. Begin with [setup](agent-build.md). On Windows append `--wsl Ubuntu` to guarded build commands. On Linux or within WSL use native g++. Supply a trusted `--guard PATH` for a separately built checker. For compilation only omit checker flags and use `--compile-only`.

```sh
node scripts/build-hook.mjs --example minimal --setup
node scripts/build-hooks.mjs --source assets/examples --manifest assets/examples/build-order.json --out build/examples-01
```

Use a fresh output directory each time. A manifest is a nonempty JSON array of unique C paths relative to the source root. The [sample order](../assets/examples/build-order.json) demonstrates independent builds, not a proposed chain to install. Each C entry and its sibling headers become a separate module. Preserve a project's own build when it combines files, generates headers or defines per-handler flags. Do not compile helper C files as entrypoints. Use `--all` only for collections where each C file represents one Hook. Hidden folders, build, dist, coverage, node_modules and symbolic links are skipped in recursive discovery.

Inspect `batch.json` and each numbered directory. Check `sourceSha256`, artifact/build.json input hashes, artifact/hook.cleaned.wasm, guard.json and evidence.json. A failed entry leaves a nonzero command status while other independent entries continue. Lint findings have a separate count. Batch checks do not enforce a project import/export policy. For every candidate run `node scripts/inspect-artifact.mjs --wasm FILE --policy REVIEWED_POLICY --guard CHECKER` with the same platform options. Rebuild dependent handlers together after changing shared headers.

## Reproduce the issue 1 comparison

Use an unchanged [XahauHooks101 checkout](https://github.com/Handy4ndy/XahauHooks101/tree/6a5b9b688630796c53d327bba47d304ae5ac713e) at `6a5b9b688630796c53d327bba47d304ae5ac713e`. Verify the revision and clean working tree first. Keep the checkout separate from this skill.

```sh
node scripts/build-hooks.mjs --source ../XahauHooks101 --all --out build/andy-01
node scripts/check-corpus.mjs --batch build/andy-01/batch.json --out build/andy-01/probes.json
```

The first command is expected to exit nonzero on this revision. Confirm a complete 110-entry batch before running the second command. Check each build error. The legacy Payment macro hints identify a header compatibility question. Two other examples fail validation because of a memcpy import and an excessive worst-case instruction count. Never relax the checker to improve coverage.

The second command verifies each guard-passing artifact's SHA-256, loads it into the shared mock, and runs eleven checks for four exact paths. Missing fixture imports are reported separately. The command fails on unsupported imports, other load errors, failed assertions or missing scenarios. It targets this particular corpus. It does not certify all loaded modules.

## Optional Payment compatibility

Keep the default report. For missing PREPARE_PAYMENT_SIMPLE or PREPARE_PAYMENT_SIMPLE_TRUSTLINE, run a new build with `--legacy-payment`. The flag is accepted by both build commands. It switches macro.h only when the C entry mentions the supported macro or size constant. It does not rewrite the C file or override an adjacent macro.h. First use downloads the [genesis header](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/hook/genesis/headers/macro.h) under its [upstream license](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/LICENSE.md). The cached bytes at build/payment/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/macro.h are verified against SHA-256 `2c0ea21041ef1ab72a01e446c53fd99a9b218abcecfcf987c44e11ef7d672f09` on every use. Keep the raw LF bytes when provisioning that cache offline. Archive the compatibility record and inspect serialized fields, reserved quota and transaction fees before considering deployment.

```sh
node scripts/build-hooks.mjs --source ../XahauHooks101 --all --legacy-payment --out build/andy-02
node scripts/check-corpus.mjs --batch build/andy-02/batch.json --out build/andy-02/probes.json
```

A nonzero first command is expected for the pinned corpus. Check for five compiler errors and two guard failures. The multi-IOU example still redeclares amount_xfl. Do not silently rewrite application source. Passing guard does not confirm safe buffer usage or delivered payments.

## Native chain check

On a new disposable [standalone node](auto-forward.md#reproduce-locally) with the signer dependencies installed, build the sample manifest above first. The following command funds a fresh in-memory account from the local genesis fixture and installs three Hooks. It is restricted to loopback NetworkID 2133900 and requires standalone ledger advancement. It must not target a persistent ledger.

```sh
node assets/examples/deploy/probe-auto-forward-local.mjs --chain-dir build/examples-01 --out build/chain-evidence.json
```

The check verifies installed hashes, Invoke ordering, explicit acceptance, HookState creation and preservation after a directed Invoke. It then verifies the URI mint handler alone runs and checks the native owner and exact URI bytes for lengths 8, 192, 193 and 200. Inspect AffectedNodes and read state after validation. A HookStateChangeCount of zero alone did not exclude a new HookState on this standalone build. Run the separate auto-forward probe for callback recovery.

## Worked Remit example and recovery

The [two-URI example](https://github.com/Handy4ndy/XahauHooks101/blob/6a5b9b688630796c53d327bba47d304ae5ac713e/Remit_URI/harcoded_multi_uri_remit.c) reserves two emissions. In [the probe](../scripts/check-corpus.mjs), each attempt receives different fixture IDs, explicit placeholder details and fee. Successful parent acceptance means the mock retained child requests. No child mint is confirmed here.

| Emit 1 | Emit 2 | Parent | Retained requests |
|---|---|---|---|
| Queued | Queued | Accept | A and B |
| Error | Queued | Accept | B only |
| Queued | Error | Accept | A only |
| Error | Error | Rollback | None |

For a real multi-handler workflow, preserve the validated parent ID, intended recipient, amount or token ID, operation phase and separate child IDs. Reconcile each child before allowing another attempt. After a partial result never replay both operations blindly. For a callback, match the active child against the stored pending ID, ignore stale and duplicate callbacks, and keep unknown outcomes pending. Check a new retry ID, authority and bounded attempts using the [auto-forward walkthrough](auto-forward.md) and [regressions](../tests/framework.test.mjs). A failed weak-phase state write still needs independent native recovery evidence.

### When both requests queue but only one settles

Consider two Remit requests A and B accepted by emit. Save the parent ID and each returned child ID before accepting the parent. In an offline example, match receipt A to the first ID with validated tesSUCCESS and the expected owner and URI in ledger readback. Mark A complete. Receipt B has a validated non-success engine result and no corresponding token. Mark B failed and keep its intended recipient and URI. An absent or unvalidated receipt instead leaves B pending. The original example's success string alone cannot distinguish these cases.

Only a confirmed failure permits considering an authorized retry of B. Keep A unchanged, replace B's active child ID with the newly queued one, and reject callbacks for obsolete IDs. Do not count the replacement as complete until its receipt and owner readback match. This is a reconciliation walkthrough. The immediate errors above ran in a mock. The native retry test in this package uses an emitted Payment.

## Source contract

The offline adapters use [HookAPI.cpp](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp), [serialization and WASM bindings](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/applyHook.cpp), [result codes](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/include/xrpl/hook/Enum.h) and [native test vectors](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/test/app/HookAPI_test.cpp). Recheck enabled amendments on the selected node. The build checker pin remains independent of this source comparison.
