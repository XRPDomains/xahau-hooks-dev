# Prepare data and prerequisites for a target Hook

Run from the skill directory after [compiler setup](generate-chain.md). Use Node 20.12 or newer. The first command creates an example project. For an existing project, skip it and replace collect with the handler name from the manifest.

```sh
node scripts/init-project.mjs --template pickup --name pickup --out ../pickup
node scripts/generate-chain.mjs --prepare --target collect --project ../pickup --out ../trial
```

Preparation works offline on a single account with at least two handlers. It compiles the project or reuses a matching `--build DIR`. It needs no wallet or handwritten tests. The generated suites include mock identities and belong in the offline runner. Automatic compilation skips guard validation.

## Review the result

The pickup starter needs stock and a permit. Separate self-Invoke calls stock the item and assign the recipient. The recipient then sends an incoming Invoke to collect. Neither setup action needs the other.

| File | Check |
|---|---|
| prerequisites.json | Review each writer, reader, namespace and key. Steps start at one. A missing read can also mean successful first-time initialization. |
| setup.json | Replay the transactions that create prerequisites. |
| prepared-state.json | Reuse the resulting bytes and identities with --context. Keep project snapshots private. |
| goal.json | Run only the target on the prepared snapshot. Compare its result with the last step of chain.json. |
| without-step-N.json | Replay all remaining transactions after removing step N. For pickup, missing stock gives 3004 and missing assignment gives 3005. |
| alternate-peer.json | For an incoming goal, only the sender changes. The pickup example expects 3007 and no committed changes. |
| report.json | Inspect search limits, roles, assumed routing and unsupported phases. Rollback counts cover the main path only. See each control's verification file separately. |

Replay the whole sequence after source changes and a fresh build. Preserve the reviewed expectations. A snapshot alone will skip regressions in setup.

```sh
node scripts/test-chain.mjs --suite ../trial/chain.json --build ../next
node scripts/test-chain.mjs --suite ../trial/without-step-1.json --build ../next
node scripts/test-chain.mjs --suite ../trial/alternate-peer.json --build ../next
```

## Adapt to another project

- Omit `--target` to find a qualifying consumer automatically. With a target, the named handler must read state changed by an earlier transaction. The planner requires at least one dependency between different handlers. A read is evidence of data flow. Review the business outcome separately.
- Use `--routing FILE` for explicit types and namespaces. Otherwise the generator assumes a shared namespace and guesses transaction types from source. Use `--context FILE` for a known initial snapshot, account and peer as described in [sequence discovery](sequences.md).
- The mock supplies a Hook account, an external sender and, for an incoming goal, an alternate sender. For raw parameters with capacity 20 the planner tries the peer AccountID. Check the ABI and override guesses with `--params key=hex`. These public identifiers cannot sign transactions.
- The search explores distinct committed states breadth first. It prioritizes retries of transactions that previously rolled back after reading state. It uses source-derived inputs and skips boundary mutations. Each setup step must affect the final execution trace or state delta when omitted. A difference does not prove which individual key caused it.
- Defaults are 3 total transactions, 64 probes and 64 inputs. Adjust `--depth` (2–8), `--budget` (1–512) or `--max-cases` (1–100). Replay and alternate sender checks run outside the probe budget. The first qualifying path is returned. Use `--sequence` separately to explore adjacent transitions.
- If no setup qualifies, the command exits with status 1 and writes `NO_SETUP_FOUND`. Check exhausted, missingReads, input hints, selected target and namespaces. Supply a trusted snapshot or add the actual producer if the manifest omits it. No successful baseline is generated for an unresolved goal.
- Only synchronous Invoke and Payment paths are modeled. Source hints for emissions and callbacks are reported separately. Emitted transaction settlement, token creation, callbacks and real account funding need independent evidence. Unsupported execution can stop the run with INCOMPLETE.

In the XahauName trial the two text handlers alone could not create a registered owner. Both read the same absent root key. Starting with a saved ownership snapshot allowed set-text to prepare the records index for clear-text. The planner contains no project-specific state layout.
