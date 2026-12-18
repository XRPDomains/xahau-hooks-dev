# Property-based testing and scenario exploration

Run one command from the skill directory with the [standalone prerequisites](isolated-ledger.md).

```sh
node scripts/test-project.mjs --new shared-state --project ../property-demo --ledger
```

This builds two handlers, runs the project's original tests, adds boundary probes and extends the sequence with 12 seeded transactions. The ledger receives all 27 application transactions in order. The [contract](business-invariants.md) requires the expected record, unchanged state on directed requests, rejection above the maximum last byte and rollback without partial state. Consecutive identical operations on this fixed-record contract must preserve the outcome and state.

For an existing project run `node scripts/test-project.mjs --project ../my-project --ledger`. With the skill installed for Codex the equivalent command from the project root is `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --ledger`. No JSON editing is needed to start.

## Reproduce or expand a run

```sh
node scripts/test-project.mjs --project ../property-demo --seed 42 --runs 36 --ledger
```

- The default seed is 42. Use a decimal unsigned 32-bit integer. The same seed, project, inputs and skill version reproduce the mock input stream. Disposable addresses, ledger transaction IDs and native ordering can vary.
- --runs accepts 0–64. Omit --ledger and supply --runs or --seed to explore in the mock. Zero disables new trials. Saved regressions still run. Use --offline after dependency installation to prevent downloads.
- Synchronous projects default to 12 extra operations, bounded by the total 100-case suite limit. A declared write contract guides byte widths, valid and invalid values, repeated writes and peer routes. Other handlers resample existing transactions, change parameter bytes, switch routes and vary native amounts. Observed output is a comparison baseline. A matching replay cannot establish an unstated business rule.
- With no write contract the runner does not assume repeated operations should leave state unchanged. Incrementing a counter twice can be correct. Declare independent business rules where applicable.

## Multiple accounts and emissions

Try `node scripts/test-project.mjs --new relay --project ../payment-demo --ledger`. A [payment network](payment-network.md) defaults to four root amounts including adjacent drop values. The mock alternates forward and reverse order within a generation. Parents always run before descendants. The runner derives new child amounts from recognized native Payment partials, preserves accounts, recipients and parent links, and checks declared payment rules. Fixed state values from the original amount apply only to that original plan.

The original network runs first. One supported variation runs on another fresh standalone node using the same checked build. Its receipts, actual order, state comparison and accounting are under property-network/. The ledger decides transaction order. Check properties.json for the simulated order and selected amount. Changing child counts is reported as a coverage gap. Unsupported encodings or recipient changes can stop exploration. Custom asynchronous timelines use their own fixtures. Use --runs 0 for only the original ledger scenario.

## Failure and replay

Read properties.json for the seed, generated inputs, successful trials, skipped inputs and failed rule. A reproducible property violation blocks deployment. For synchronous sequences the reducer starts from empty mock state, removes chunks, then tries simpler parameter values. For payment trees it tries smaller root amounts. Each candidate must reproduce the same failed rule at the same labeled step. The budget is 32 reduction attempts. A shorter example is useful even when global minimality is unknown.

A failing run writes counterexample.json inside its evidence directory and saves a separate property-*.json in hook/build/regressions/. Subsequent project tests replay these inputs before new property trials, including when a different seed is used. Clearing the build directory removes the local cache. For durable team coverage, review the saved file and copy it under tests/regressions/ with its generated name. Review old cases when the contract or installation configuration changes. Incompatible cases stop the run.

Reduction applies to reproducible mock property failures. Build errors, original fixture failures, unsupported simulations, standalone startup problems and native-only mismatches keep their own diagnostics. The runner never resubmits a transaction to reduce it. Inspect the original evidence before retrying. Test data can contain project records and should be reviewed before sharing.
