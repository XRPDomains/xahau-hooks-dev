# Generate a multi-Hook suite from C

Run commands from the installed skill directory with Node 20.12 or newer. Use a project with at least two ordered names in `hook/config/handlers.json`, matching `hook/src/handlers/NAME.c` files and build policies under `hook/config/policies`. The shared-state starter supplies all three.

```sh
node scripts/init-project.mjs --name levels --template shared-state --out ../levels
npm ci --prefix assets/toolchain --ignore-scripts --no-audit --no-fund
node scripts/generate-chain.mjs --project ../levels --out ../trial
```

Skip initialization for an existing project. Install the compiler once. Generation itself runs offline and uses a fresh output directory. Automatic compilation runs policy checks and skips guard validation. No wallet, deployment or existing test suite is needed.

For a specific target handler or multiple independent conditions, use [automatic prerequisite preparation](prerequisites.md).

Use [sequence discovery](sequences.md) when one transaction must set up the next.

## Choose the inputs

- Add `--source-only` to preview inputs without a compiler. Read `analysis.json` for source locations, unresolved names and assumptions. `candidates.json` contains inputs without expected results.
- Add `--build ../levels/hook/build/first` to reuse a [batch build](batch-build.md). Order, source, header and artifact hashes must agree. Rebuild after source changes.
- Use `--source DIR --manifest FILE --policies DIR` for custom paths. Use `--inline-helpers` only during automatic compilation when the project requires it.
- Add `--params setting=0000000000000003,op=01` to seed parameter bytes. The generator also varies the seeds. Adjust `--max-cases 64` within 1–100. Check warnings about truncation.
- The names alone cannot establish installed routing. Default routing assumes one shared namespace of 32 bytes of 0x71 and uses Invoke or Payment hints from each entry, falling back to Invoke. Confirm with the project owner. Use `--routing ../levels/tests/chain.json` to reuse only the hooks array in manifest order, including types and namespaces.

The scanner looks for literal parameter names, sizes, operation selectors and simple byte boundaries in C and shared headers. It proposes missing, malformed and nearby values where possible. It does not expand arbitrary macros or solve business constraints. Only Invoke and Payment inputs are generated. Review dynamic parameters, prerequisites, callbacks and emissions separately.

## Keep a reviewed baseline

1. Inspect `report.json` for unreached handlers, writes and rollback codes. Check `verification.json` and the observed ordered outcomes in `chain.json` against the specification. A namespace may be represented by the first handler sharing it. Cases run in sequence and share committed state.
2. The mock records a draft in `recorded.json` and repeats it with assertions before producing `chain.json`. A repeated implementation bug can pass both runs. Preserve independently reviewed tests. On failure inspect retained candidates and logs, then retry in a fresh directory.
3. Save the reviewed suite and run it unchanged against a later build. Regenerating expectations can hide regressions.

```sh
node scripts/test-chain.mjs --suite ../trial/chain.json --build ../levels/hook/build/next
```

Use the [Multi-Hook Testing Framework](multi-hook-testing.md) for separate guard, standalone and receipt comparison steps.
