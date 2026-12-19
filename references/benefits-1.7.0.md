# What Xahau Hooks Dev 1.7.0 does for you

Xahau Hooks Dev helps you write, build and test C Hooks with an AI coding agent or directly from a terminal. A Hook is a WebAssembly (WASM) program attached to an account. It can accept or reject a transaction, update stored data and generate follow-up transactions.

With one command, you can see how your Hooks behave on a disposable Xahau ledger. The runner creates temporary accounts, installs the compiled Hooks, submits transactions, checks the results and stops the node. You can try changes without a personal wallet, real XAH or a public faucet.

## Start with a rule you can check yourself

Imagine two Hooks on one account. The first writes a setting. The second limits the last byte of that setting to nine. What happens if the first Hook writes ten before the second rejects the transaction?

The `shared-state` starter lets you check the answer. After meeting the [system requirements](isolated-ledger.md), run this from the extracted skill folder. Choose a project directory that does not exist yet.

```sh
node scripts/test-project.mjs --new shared-state --project ../my-first-hook --ledger --summary
```

The first run downloads missing tools, including a 160 MB node. The starter supplies the source, build policies and initial tests. You can begin without writing JSON.

| Action | Expected result | Why it matters |
|---|---|---|
| Set the last byte to nine | The transaction succeeds and stores nine. | The maximum valid value works. |
| Try ten | The second Hook rejects the transaction. | The limit applies even after the first Hook runs. |
| Check the stored record | The previous value is still nine. | A rejected transaction leaves no partial update. |

Checking the rejection alone would miss a partial update. The runner also compares stored state before and after rollback. Apply the same idea to a registration, an account permission or a payment limit by defining what must remain true after each operation.

## Choose a workflow for your project

| Your goal | How the skill helps |
|---|---|
| Build your first Hook | The runner prepares missing compiler tools, compiles C to WASM and checks the artifact and guard. [Start here](../QUICKSTART.md). |
| Test existing code | The [project runner](test-project.md) detects supported single-source layouts and ordered handler manifests, runs existing tests and reports skipped checks. |
| Test several Hooks together | [Sequence discovery](sequences.md) and [prerequisite generation](prerequisites.md) look for earlier transactions that create the state a later operation needs. |
| Follow a payment across accounts | [Network discovery](network-discovery.md) can infer supported native Payment routes. The [network runner](payment-network.md) checks parent transactions, emitted payments, callbacks and final state. |
| Reproduce a failure | [Property-based testing](property-testing.md) varies inputs and transaction order. Keep the seed and inputs. For supported failures the runner can shorten the failing sequence and save it for regression testing. |
| Decide what to test next | The [coverage report](test-coverage.md) identifies untested paths and separates mock observations from verified ledger executions. |

For a second hands-on example, try a payment network without supplying a test plan.

```sh
node scripts/test-project.mjs --new relay-source --project ../my-relay --ledger --summary
```

Open `network.candidate.json` in the evidence directory. Check who received each payment and how much they received. A discovered route shows what the code did. Confirm that it matches your intended payment rules before adopting it as a test.

## Use it with an AI agent

After [installing the skill](agent-build.md) for Codex, Claude Code or Cursor, give the agent a rule and an example of what could go wrong.

> Inspect this project's build instructions and Hook order. Only the owner may change the setting. Test a successful owner update and an attempted update by another account on a disposable local ledger. Show the stored value before and after each transaction. Tell me which checks came from our tests and which you inferred. Keep all transactions local.

For an existing project, run the command below from the skill folder. Replace `../my-project` with your project path. After editing a starter, use its existing path and omit `--new`.

```sh
node scripts/test-project.mjs --project ../my-project --ledger --summary
```

Unchanged Hooks can reuse compiled WASM. The runner repeats the guard and ledger checks on a fresh node. Use `--no-cache` for an independent rebuild, `--offline` after setup to prevent downloads, or omit `--ledger` for build and mock tests only.

## Read the evidence before accepting a change

The terminal prints an **Evidence** directory for each run. Start with three files.

1. **`summary.txt`** — Check the exit code, overall result, `Guard PASS` and `Isolated node STOPPED`. Follow any `Next` guidance on failure.
2. **`report.json`** — Confirm which handlers executed, how many ledger cases ran and whether final state matched. Check that both accepted and rejected cases ran when your rules require both.
3. **`coverage.md`** — Review missing branches and proposed cases. Branch counts come from mock WASM replays. Ledger execution counts come from validated receipts.

In the 1.7.0 shared-state trial, the runner verified **27 ledger cases and 61 ledger checks**. Extra mock probes raised measured branch coverage from 21 of 32 directions to 29 of 32. The run passed and coverage still showed `REVIEW`. Three branch directions remained untested.

## Know what a pass means

A pass means the checks that ran succeeded. A Hook that consistently pays the wrong recipient could reproduce that mistake in every generated test. Give the runner an independent expectation through project tests or [declared business rules](business-invariants.md). Keep a failing example when you fix a bug.

Version 1.7.0 focuses on supported Invoke and native Payment scenarios. Custom build systems, other transaction types and complex protocols may need project-specific fixtures. A standalone node cannot establish multi-validator consensus behavior or readiness for a public deployment. Review the contract, artifact hashes and target network settings separately before release.
