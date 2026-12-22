---
name: xahau-hooks-dev
description: Design, build, review, test, debug, deploy and upgrade Xahau C/WASM Hooks. Use for account rules, HookState, Invoke, payments, Guard, emitted transactions and callbacks. Excludes editor lifecycle hooks, wallet SDKs and indexers.
metadata:
  version: "1.7.7"
---

# Xahau Hooks development

Inspect the requested project's instructions, protocol, sources, tests and build first. Preserve the user's scope. A review does not authorize edits. Installing a skill grants no permission to sign, submit, deploy or publish. Run bundled commands from the directory containing this file with the intended project path. Read only the references needed for the current operation.

## 1. Start from an idea

Define the operation before coding. Specify trigger, route, authority, allowed effects and failures. Distinguish incoming and outgoing transactions. Self Invoke omits Destination. Check the signer separately. Define state keys, version, total bytes, offsets, widths, byte order and units. Distinguish zero storage from a stored zero. Agree on one accepted and one rejected example and their expected final state. Ask about consequential ambiguities, never invent authority or transfers.

For a beginner, explain the rule in plain language. Start with one [owner setting](references/build-contracts.md). Use the minimal starter for a pass-through request. For a new project only, choose a path that does not exist.

```sh
node scripts/test-project.mjs --new owner-setting --project ../my-first-hook --dry-run
```

## 2. Build and test

Use the project's canonical build for unsupported layouts. For supported existing projects run `node scripts/test-project.mjs --project DIR`. Omit --new on repeats. Add --dry-run to preview tools and downloads, --offline to require cached dependencies or --agent-report for compact JSON. A preview does not prove readiness. In restricted hosts start with `node scripts/doctor.mjs --source-only`. For full host checks use `node scripts/doctor.mjs` (on Windows add `--wsl Ubuntu` for that distribution). Read `checks.ledgerHost` before downloading. Missing tools still allow source review. Report unavailable stages honestly.

Add --ledger for requested local deployment tests. The runner signs with disposable accounts on a loopback standalone node. Check receipts, state and shutdown. This does not verify public consensus. Never use personal wallets for examples. Keep seeds and private caches on the signing machine.

Inspect the final cleaned WASM, its hash, allowed imports and exports, project policy and Guard separately. Flag LOCAL_TEST_DEFAULT. Confirm project assertions ran. Generated observations need independent expectations. Report mock coverage separately from ledger execution. Try --repair only when requested or authorized to attempt fixes. Show the generated repair diff (repair/review.diff) and repair.json. Never deploy a candidate publicly. Retest adopted changes without --repair. A passing candidate leaves the original unchanged.

## 3. Review or debug

Trace each rule to code and evidence. Check signed API results before casting, buffer capacity, exact returned lengths, overflow, not-found versus other errors, failed state writes and deletions. Derive worst-case guard visits including helper reuse and the final condition. Never relax policies or inflate guards to hide failures.

Check HookOn and routing before relying on a Hook for authorization. Distinguish issuer rights from application ownership. Verify rollback across handlers. Track parent, emitted child, settlement and callback separately. Verify runtime metadata before interpreting callback reasons. Reproduce failures, report location, trigger, impact and evidence, then retest authorized fixes.

## Route by task

| Need | Read |
|---|---|
| Setup, sandbox or another agent | [Environment](references/environment-setup.md) · [Agent mode](references/agent-mode.md) |
| Contract, safe C, API behavior | [Architecture](references/architecture.md) · [C](references/c-essentials.md) · [Runtime](references/runtime.md) |
| Builds, retries and failures | [Pipeline](references/test-project.md) · [Diagnostics](references/build-diagnostics.md) |
| Many Hooks or accounts | [Handlers](references/multi-handler.md) · [Shared state](references/multi-hook-testing.md) · [Networks](references/payment-network.md) |
| Rules, callbacks or quality | [Invariants](references/business-invariants.md) · [Async](references/async-testing.md) · [Coverage](references/test-coverage.md) |
| State, activation or migration | [State](references/state.md) · [HookOn](references/hookon.md) · [Deployment](references/deployment.md) |
| Public actions, funding or handoff | [Agent workflow](references/agent-workflow.md) · [Fees](references/funding-and-fees.md) |
| Specialized tools, ABI, issuers and compatibility | [Advanced workflows](references/advanced-workflows.md) |

Before public actions confirm authorization, network, account, amendments, fees, reviewed artifact and recovery plan. Stop on unexplained failures. After an uncertain submission recover by transaction hash and validated ledger evidence. Never silently replay a fee-bearing transaction.

Use the [report template](assets/report-template.md). Separate source review, build, Guard, mock, isolated ledger and validated public outcomes. Include versions, hashes, failed or skipped checks, evidence paths and remaining assumptions.
