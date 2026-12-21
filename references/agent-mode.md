# Running Hooks in a sandbox or coding agent

A pipeline preview (`--dry-run`) lists missing downloads or offline blockers in `plan.downloads` and `plan.blocked`. Read `plan.warnings` too. A preview never starts WSL. On Windows run `node scripts/doctor.mjs --wsl Ubuntu` for live checks of g++ and Python 3 in that distribution. On Linux run `node scripts/doctor.mjs`. An empty blocker list alone does not prove readiness.

From the skill folder, start with `node scripts/doctor.mjs --source-only`. This checks Node readiness without subprocesses or npm. For an agent with file and terminal access, try one of these prompts after pointing it to SKILL.md.

- “Review this Hook only. Start with doctor --source-only. Report findings by file and line. Do not install tools, change files or submit transactions.”
- “Build and test this Hook on an isolated ledger. Show the agent report and verify node shutdown.”
- “Run the shared-state starter on an isolated ledger in a fresh folder. Explain what happens when the setting changes from nine to ten.”

## Review or preview without writing files

```sh
node scripts/test-project.mjs --project ../my-project --source-only
node scripts/test-project.mjs --new shared-state --project ../first-hook --ledger --dry-run
```

The first command discovers existing entry points and lints their C source. It skips headers, compilation, guard, execution and deployment. A zero exit means the review completed. Inspect findings separately. Use --source-only alone or with --project, --offline, --dry-run or --agent-report.

The second command previews a new project. Remove --dry-run to proceed. It lists likely downloads, steps and the planned evidence path. The UUID is allocated at execution. Supply --out NEW_DIR to preview a specific path. This is a local metadata check. Installed versions and file presence cannot guarantee a working compiler, verified binary, open ports or a successful run. With --offline, missing dependencies appear under blocked and cause exit 1.

For ledger runs the pinned Linux node is about 184 MB. To reuse an existing copy, pass --xahaud FILE. Execution checks the pinned digest. After setup add --offline to prevent downloads. See [supported hosts and ledger limits](isolated-ledger.md). The skill archive excludes the node.

## Exercise a stateful Hook without a compiler

These commands use Node and the bundled owner-setting WASM. The [minimal example](../assets/examples/prebuilt/README.md) is also available.

```sh
node scripts/inspect-artifact.mjs --wasm assets/examples/prebuilt/owner-setting.wasm --policy assets/owner-setting-artifact-policy.json
node scripts/mock-hook.mjs --wasm assets/examples/prebuilt/owner-setting.wasm --cases assets/owner-setting.mock.json --timeout-ms 3000
```

Expect structure PASS, local guard NOT_RUN and six mock cases. The [producer record](../assets/examples/prebuilt/owner-setting.provenance.json) identifies the exact build. Edits to C require recompilation and fresh evidence.

For an optional unsigned exercise, use a writable directory and a fresh output name. This writes a teaching template with an example account and namespace. It never signs or submits.

```sh
node scripts/prepare-sethook.mjs --wasm assets/examples/prebuilt/owner-setting.wasm --evidence assets/examples/prebuilt/owner-setting.inspection.json --account rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh --namespace ABABABABABABABABABABABABABABABABABABABABABABABABABABABABABABABAB --types Invoke --network-id 21338 --out unsigned.json
```

## Read a compact report

```sh
node scripts/test-project.mjs --project ../my-project --ledger --agent-report
```

This executes the pipeline. Add --dry-run for a preview. The CLI writes one JSON object to stdout and sends progress to stderr. Choose either --summary or --agent-report. Completed runs save agent-summary.json alongside report.json even with the default output mode. Preflight errors, previews and source reviews produce no evidence file.

| hook-agent-v1 field | Meaning |
|---|---|
| schema, exit, result | Stable schema identifier, numeric process exit and pipeline outcome. DRY_RUN and SOURCE_ONLY have not tested a Hook. |
| guard, node, additionalNode | Guard and primary and secondary node status. NOT_RUN indicates missing execution evidence. |
| cases.passed, cases.failed | Reported project cases only. Both are null when a failed suite lacks individual outcomes. |
| cases.generated, cases.ledger | Generated inputs and primary ledger case counts. They can overlap. Do not sum them. |
| quality, failedStage, nextAction | Coverage assessment, first recorded failing stage and a suggested next step. Stage and action may be null. REVIEW may accompany PASS. |
| evidence, plan, source | Run directory, preview details or source findings. Inapplicable fields are null. |

Read report.json for additional node cases, rollback totals and warnings. A single local node does not exercise multi-validator consensus. Inferred behavior needs independent review before use as a regression expectation.
