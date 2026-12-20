# Hook test coverage and quality assessment

From the skill folder run one command with the [standalone prerequisites](isolated-ledger.md).

```sh
node scripts/test-project.mjs --new shared-state --project ../coverage-demo --ledger
```

For an existing project omit --new. With the skill installed for Codex run `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --ledger` from the project root. Ordinary mock-only runs also produce coverage after a successful build.

## Read the report

Open coverage.md in the evidence directory shown by the command. Start with the handler rows, the invariant list and the follow-up actions. Use coverage.json for per-handler details. report.json includes a coverage summary.

- Baseline measures the two directions of each compiled WASM if and br_if across unique captured mock inputs. This includes local fixture and generated observations, property trials and fault fixtures. Speculative network discovery is excluded. Identical inputs with the same starting state and result count once per handler.
- With probes adds only new mock observations obtained during the final coverage pass. A retained case must add a conditional direction or a distinct outcome and return code. Its observed result must replay on the original module. Inspect the case before adopting it as an independent expectation.
- Validated executions are counted from completed disposable ledger receipt reviews. The original and optional payment variation are separate ledgerRuns. Each Hook execution is counted, including callbacks. An accept earlier in a chain can precede another handler's rollback. Emission totals count reported emissions. Check the settlement and state evidence for their outcome.
- Entry counts distinguish hook from cbak. Transaction counts identify Invoke, Payment and other recognized types. The source exit list groups literal return codes by accept or rollback and links to their source lines. Duplicate codes cannot prove which line ran. Dynamic expressions need review. Source triggers are hints and may be intentionally disabled by routing.
- Business checks use [invariant evidence](business-invariants.md) from each phase. A successful check applies to the tested inputs only. Review uncovered contract conditions, missing peer routes and absent callbacks separately from the branch percentage.

### Scope of the percentage

The installed CI suite checks full coverage after probes for shared-state (32 directions), owner-setting (18) and relay (34). It replays the saved cases on the original modules. Probes can fail the second field read, toggle a Hook or callback argument, change a record prefix without changing its length, vary a destination or simulate a second-generation payment. Review the saved cases in coverage-cases before adopting them. These synthetic conditions do not increase baseline coverage or prove that a ledger transaction can reach every direction.

The measurement pass creates a temporary WASM copy in memory. Counters preserve the original predicate. The runner checks each replay against the recorded outcome, code, message, state, emissions, host calls and state accesses before counting it. Only the original checked bytes can be installed.

Sites are indexed by WASM function and byte offset within its body. Mask 0 means unseen, 1 true, 2 false and 3 both. Each site contributes two directions to the denominator. Percentages are truncated to two decimals. Compiler optimizations, unconditional branches, select and br_table are outside this metric. Ledger receipts provide no branch trace. A module without measured conditions shows n/a. Unsupported instructions, missing evidence or a truncated capture can make the report incomplete.

### Quality and optional CI threshold

- FAILED indicates a failed run or a missed threshold.
- INCOMPLETE indicates limited evidence or a measurement problem.
- REVIEW indicates remaining follow-up items. The pipeline can pass with review items.
- MEASURED means there are no outstanding automated prompts. Human review of business correctness still applies.

```sh
node scripts/test-project.mjs --project ../my-project --ledger --min-branch-coverage 75 --coverage-budget 24
```

The threshold is optional and ranges from 0 to 100. It checks aggregate baseline directions across the build after test execution. A missing denominator or measurement error fails an explicit threshold. Extra cases cannot satisfy it. A threshold failure can occur after the temporary node has stopped. Choose a target appropriate to the project.

The additional mock budget is 16 attempts per module by default, adjustable from 0 to 64. The runner tries host result fixtures, alternate sender and transaction inputs, and parameter variations. These are direct mock calls. Some simulate conditions that cannot occur on the ledger. They never alter project tests, sign or submit a transaction.

### Replay a proposed case

Use the original cleaned WASM for that handler and the case path from coverage.md. For a batch build insert the handler directory under build. For example, from the skill directory run

```sh
node scripts/mock-hook.mjs --wasm RUN/build/writer/artifact/hook.cleaned.wasm --cases RUN/coverage-cases/writer-1.json
```

Replace RUN and the case filename with actual paths. Each case contains the starting namespace state, fixture and observed results. Keep evidence private. A temporary input journal is removed at the end of the run. Capture is bounded at 8 MiB and 512 distinct inputs per handler. Inspect summary.issues before drawing conclusions.
