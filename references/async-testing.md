# Test emitted transactions and callbacks offline

For a live test on a disposable local node see [managed ledger mode](isolated-ledger.md). Use the timeline runner when a Hook calls emit. It runs compiled WASM and supplies explicit child outcomes at later simulated ledgers. It uses no wallet, node or signing API. Treat successful recording as an observation requiring review.

## Generate without handwritten scenarios

From the skill directory after [compiler setup](generate-chain.md), try the bundled [forwarding example](auto-forward.md).

```sh
node assets/toolchain/compile.mjs --source assets/examples/auto-forward.c --out build/forward
node scripts/test-async.mjs --wasm build/forward/hook.cleaned.wasm --generate --payment 1000000 --hook-params savings=2222222222222222222222222222222222222222 --retry-params op=7265747279 --out build/events
node scripts/test-async.mjs --wasm build/forward/hook.cleaned.wasm --suite build/events/suite.json --out build/check
```

Use new output directories. Compilation here skips guard checks. The runner tries success, failure, expiry and an emit fault. A cbak export adds duplicate delivery and a callback state write fault. Supply --retry-params only if a self-Invoke implements recovery. The retry scenario injects a stale callback before settling the replacement. Verify the old callback cannot overwrite the new pending state.

For another project, choose an input that emits exactly one child. The default parent is self-Invoke. Use --params for transaction parameters, --hook-params for installation parameters and --payment DROPS for incoming native Payment. Parameter values are hex. Automatic generation uses a synthetic child ID, a Payment outcome and a placeholder prepare output of 120000. Supply --prepared HEX when your Hook inspects the prepared bytes. Inspect the partial transaction bytes in each trace. A supplied prepare result cannot establish native serialization, fees or validity.

For a [batch build](multi-handler.md), select the emitter by its manifest name. Supply routing with the same hooks array used by the chain runner.

```sh
node scripts/test-async.mjs --build ../project/hook/build/first --emitter notify --routing ../project/tests/chain.json --generate --params action=01 --out ../events
node scripts/test-async.mjs --build ../project/hook/build/next --suite ../events/suite.json --out ../replay
```

Without routing, generation assumes all modules share namespace 71 repeated 32 times and respond to Invoke and Payment. Confirm these assumptions. Generation stops if the requested child never appears. For multiple emitters or custom child fields use the timeline format below.

## Record an explicit timeline

Use --record FILE instead of --generate. A recipe contains version 1 and a scenarios array. Each scenario starts from its own optional account, peer and initialState in [chain format](multi-hook-testing.md). Include hooks for --build and omit hooks for --wasm. This single-module example assumes an Invoke that emits once.

```json
{
  "version": 1,
  "scenarios": [{
    "name": "delayed confirmation",
    "events": [
      {
        "kind": "parent", "ledger": 10,
        "id": "1111111111111111111111111111111111111111111111111111111111111111",
        "transaction": {
          "name": "start", "type": "Invoke", "route": "self", "params": {"action": "01"},
          "fixture": {"preparedHex": "120000", "emittedId": "2222222222222222222222222222222222222222222222222222222222222222"}
        }
      },
      {
        "kind": "settle", "ledger": 13, "type": 0, "result": "00",
        "id": "2222222222222222222222222222222222222222222222222222222222222222"
      }
    ]
  }]
}
```

- Parent transactions use chain inputs without expect. For separate emitters set parent.fixtures keyed by handler name. Each entry accepts hookParameters, preparedHex, emittedId, faults and children. For multiple calls to emit use ordered children with unique id values and optional expectedHex, detailsHex and feeDrops. IDs come from fixtures. Ledger order must be nondecreasing.
- Settlement identifies a committed child by ID. It must occur after its parent. Multiple children may finish out of order. Supply a transaction result byte as two hex digits or expired. Normal delivery calls cbak with argument 0 and metadata field 1048579. Expiry uses argument 1. Child type defaults to Payment (0). Supply numeric type and fields explicitly for other callbacks. The mock does not decode emitted blobs.
- Use repeat with the same id at or after settlement to simulate duplicate callback delivery. It reuses the recorded outcome. This synthetic event never settles the transaction a second time. Use faults on settle or repeat for callback API faults.
- A parent rollback discards all pending writes and emissions from the chain. Each callback runs against the latest committed namespace. A rejected callback discards its own writes and leaves the supplied child result intact. Missing cbak is recorded as ABSENT. Callback emissions, weak consensus rules and native fee calculation are outside this runner.
- A recipe can have 1–64 scenarios and 1–128 events each. Unsettled children, duplicate IDs, callbacks before settlement or traps block a successful baseline. Read report.json and trace-N.json. Check unexercisedCallbackFaults before claiming fault coverage.

## Review and freeze

Inspect ordered outcomes, partial bytes, emitted blob digests, parent links, ledger numbers, state deltas and final state. Check the business invariants independently. Recording repeats each scenario before writing suite.json. Keep the reviewed suite fixed for later --suite runs. PASS means the expected behavior reproduced. It says nothing about native settlement.

## Compare saved receipts

Use --receipts FILE for one scenario with the same transaction IDs, account identities and ledger numbers. The normalized format uses parents and children arrays as in the [saved example](../assets/auto-forward-evidence.json). Each referenced row must be unique and validated. The checker matches parent routes, execution order, Hook hashes, return codes, emission counts, child linkage, generation, supplied payment fields and callback executions. It supports accepted Hook executions and maps tesSUCCESS and tecDST_TAG_NEEDED. Supply a verified resultByte for other non-success results. Expiry and synthetic repeats require separate evidence. This comparison does not authenticate signatures or compare arbitrary ledger state.

```sh
node assets/examples/deploy/forward-timeline.mjs --evidence assets/auto-forward-evidence.json --out build/recorded-events.json
node scripts/test-async.mjs --wasm build/forward/hook.cleaned.wasm --record build/recorded-events.json --receipts assets/auto-forward-evidence.json --out build/receipt-check
```

The example adapter translates only the bundled evidence format and operation. Keep project-specific fields and recovery logic in its own adapter. Use the separate [standalone procedure](auto-forward.md) only for an authorized local rehearsal.
