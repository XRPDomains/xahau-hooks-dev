# Discover transactions that depend on earlier Hooks

Start in the skill directory after [compiler setup](generate-chain.md). Skip the first command for an existing project with ordered handlers. The example models one order with three self-Invoke actions.

```sh
node scripts/init-project.mjs --template workflow --name orders --out ../orders
node scripts/generate-chain.mjs --sequence --project ../orders --out ../trial
```

The generator reads C and the manifest, tries candidate transactions against compiled WASM and saves one observed sequence. It runs offline. A previous batch build can be supplied with `--build DIR`. No handwritten scenario file is needed.

For a consumer that needs multiple independent writes, use [automatic prerequisites](prerequisites.md).

## Review the evidence

- Inspect `analysis.json` for assumed routing. Supply `--routing FILE` with a reviewed hooks array for different namespaces or masks. The default assumes one shared namespace.
- Open `sequence.json` for ordered steps, writer and reader names, namespace and key, execution codes and changes with and without each preceding transaction. Step numbers start at one. Candidate indices start at zero.
- Review `chain.json` and each `without-step-N.json` against the contract. Each control starts from the same initial state, retains the prefix before N, skips N and stops after the challenged transaction. The generator replays each suite separately.
- In the example request writes phase 1, approve reads it and writes phase 2, then dispatch reads phase 2 and writes phase 3. Without request, approve rolls back with decimal code 2002. Without approve, dispatch rolls back with 2003. A dependency can also change committed bytes even when both runs accept.
- Keep reviewed suites fixed. Replay each against the next build with `node scripts/test-chain.mjs --suite ../trial/chain.json --build ../next` and repeat for each control. The generator records behavior. Review business rules independently.

## How discovery works

A bounded depth-first search branches from snapshots of committed state. Each adjacent pair must involve different Hooks. The producer must commit a change or deletion. The consumer must read the same namespace and key before any overwrite in its own transaction. Repeating the consumer without its predecessor must change execution outcomes, return codes or the state delta. The comparison isolates a transaction. If it changed multiple keys, the read list alone cannot prove which individual key caused the difference.

The search stops on the first path of the requested length and otherwise returns the longest path it observed. It avoids expanding repeated snapshots along the current path. Search order and limits affect the result. The default depth is 3 (2–8), with 64 distinct transaction probes (1–512) and 64 candidate inputs (1–100). Replay is separate from the search budget.

```sh
node scripts/generate-chain.mjs --sequence --project ../orders --depth 3 --budget 96 --max-cases 32 --out ../second
```

If no pair qualifies, the command exits unsuccessfully with `NO_SEQUENCE_FOUND` and leaves the analysis and plan for review. A short path or exhausted budget gives partial coverage. Check routing, missing prerequisites and selectors before increasing limits. Use `--params key=hex` to seed shared inputs. Pinning an operation can prevent discovery of other operations.

## Start from existing state

Use `--context FILE` to read initialState, account and peer from an existing suite or the final state of a successful MOCK_ONLY report. Confirm identities separately when using just a state snapshot. Keep snapshots private. State and identifiers are copied into output suites. Native runs require fresh accounts without these overrides.

Only synchronous Invoke and Payment paths supported by the mock are eligible. Emissions, later callbacks, native token ownership, time progression and external accounts require separate evidence. A same-transaction writer and reader can be exercised using [ordinary chain tests](multi-hook-testing.md).

## Project example

The [XahauName rehearsal](names-chain.md) supplied a snapshot after the address update. A two-entry manifest selected set-text and clear-text in installation order, with the shared namespace, sender and Hook account from that rehearsal. The generator proposed the two operations from C. Omitting set-text left clear-text with no matching text to remove. Both successful steps were compared to existing ledger snapshots. This trial assumes ownership was already established. The planner has no dependency on the project adapter.
