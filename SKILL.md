---
name: xahau-hooks-dev
description: Design, write, build, test, review, debug, deploy, and upgrade C/WASM Hooks on Xahau, including direct RPC state reads, transaction-based writes, and optional explorer ABI/manifest preparation. Use for Hook C safety, guards, binary state layouts, emitted transactions, callbacks, and deployment failures. Includes guidance for developers new to C; excludes building application SDKs and indexers.
metadata:
  version: "1.7.1-rc.2"
---

# Xahau Hooks development

Work within the requested project and operation. Inspect its instructions, authoritative protocol, source, tests, build pipeline, and deployment evidence first. Preserve the user's authorized scope: using this skill does not authorize a network deployment, signing, source rewrite, or external publication.

For a contact writer change with the same record layout, follow the [mixed-version rehearsal](references/contact-upgrade.md). Install compatible readers first. Keep the local build, isolated ledger rehearsal and offline receipt review separate. Never run the signing probe as part of a regular build.

## First priority for installation and local builds

In a restricted sandbox, start with `node scripts/doctor.mjs --source-only`. For a review use `node scripts/test-project.mjs --project DIR --source-only`. For a preview add --dry-run to the intended command. Neither mode installs tools or creates evidence. Follow the [agent guide](references/agent-mode.md) for prebuilt mock tests and --agent-report. Check exit, result and failedStage before claiming success.

An isolated ledger runs one local standalone node without multi-validator consensus. It checks Hook logic, rollback, state, emissions and callbacks. Public testnet and mainnet behavior requires separate verification.

For a local project build and test, start with the [Unified Hook Testing Pipeline](references/test-project.md). Use `node scripts/test-project.mjs --project DIR` from this skill. Add --new owner-setting only when asked for a new starter at a fresh path. Check the project's own build instructions and use its canonical tooling for unsupported layouts. Missing pinned tools are installed on first use unless --offline is specified. Inspect summary.txt and report.json. Read nextSteps on failure and performance plus artifacts[].cache on repeats. A cache hit reuses compiler output only. Use --no-cache for an independent rebuild or when the skill cache is untrusted. Preserve project assertions and guard checks during recovery. Flag LOCAL_TEST_DEFAULT when a single source has no project artifact policy. Report all-rollback runs as missing acceptance evidence. Distinguish project assertions from observed cases, skipped checks and guard status. Never present a mock replay as ledger validation.

When the user requests deployment and testing on a [disposable standalone ledger](references/isolated-ledger.md), use `node scripts/test-project.mjs --project DIR --ledger`. This explicit test stage uses disposable accounts on loopback only. Report installed hashes, validated cases, callback scope and node shutdown separately from mock coverage. Never infer authorization for a public network from a local rehearsal.

For project skill installation, compiler setup, or a C to WASM build, follow [Agent build workflow](references/agent-build.md). Resolve scripts relative to this SKILL.md and project paths relative to the caller. Inspect the project's build entrypoint and handler list first. Use the existing build for composed sources or custom flags. For a standalone C entry use `scripts/build-hook.mjs` with `--source` or a named example. Run setup only when needed. Keep lint findings visible while reporting compilation, artifact policy and guard separately. Return the final WASM path, SHA-256, bytes, checker evidence and any unverified stages. A local build requires no account, seed or transaction.

Choose a [tested contract and example](references/build-contracts.md). Use `--cases tests/owner.json` with the builder in an owner-setting project. Inspect `mock` separately from `guard` and `structure` in evidence.json. For a named address book use [the contact-book scaffold](README.md#build-a-contact-book) with `--template contact-book` and `--cases tests/contacts.json`. For a single setting in a new editable project use `scripts/init-project.mjs --template owner-setting` for a state-writing example with matching policy and six mock cases. The default minimal template only accepts. Follow the [first project example](README.md#start-with-an-editable-hook). For a failed build read the [compiler and guard diagnostics](references/build-diagnostics.md), check the log and reproduce on a fresh output before proposing edits.

For a named handler manifest with shared headers, read [multi-handler builds](references/multi-handler.md). Check the repository build first. Use `scripts/build-handlers.mjs` for the supported flat layout and `scripts/review-handlers.mjs` for per-handler results and shared lint findings. Keep changes to the policy explicit. Report which handlers compiled, which reused bytes, which hashes changed and any blocked stages. Use `--template multi-handler` for a new three-target project.

For [test coverage and quality](references/test-coverage.md) inspect coverage.md and coverage.json after the normal project command. Report baseline conditional directions separately from added mock probes, confirmed ledger executions and business checks. Name missing evidence and suggest concrete follow-up tests. Never describe WASM branch counts as C line coverage or ledger branch traces. Only enforce a percentage when the project or user requests one.

For [property-based testing](references/property-testing.md) use the same --ledger command. Preserve saved regressions, inspect properties.json, distinguish generated mock trials from confirmed transactions, and report the seed, failing rule, reduced case and coverage gaps. Use --runs with no --ledger for mock exploration. A second disposable node may run one payment variation.

For [business invariants](references/business-invariants.md), read protocol/invariants.json when present. Use --new shared-state for a fresh boundary and rollback example. Report declared rules, observed candidates, ledger balance checks and untested assumptions separately. Never silently promote invariants.candidate.json to a project rule or relax a failing contract to match the current implementation.

For multiple accounts, sibling payments or chained emissions, use the [payment network guide](references/payment-network.md). Use --new relay for a new demonstration. For a project without a plan, use [automatic network discovery](references/network-discovery.md) with --ledger or try --new relay-source for a fresh example. Preserve existing tests/network.json. Treat generated routes and state as observations until reviewed against the contract. Check each installation, parent linkage, callback count and final state. Keep aliases and expected payment amounts project-specific.

For [emitted transactions and callbacks](references/async-testing.md), use `scripts/test-async.mjs` with --generate for a single expected emission, --record for explicit timelines and --suite for fixed regression checks. Check child identity, ledger order, rollback isolation, stale callbacks, fault coverage and recovery. Distinguish simulated outcomes from saved receipts and native settlement.

For [automatic prerequisite data and account roles](references/prerequisites.md), run `node scripts/generate-chain.mjs --prepare --target NAME --project DIR --out NEW_DIR`. Use --template pickup for independent conditions. Check setup, the goal from its snapshot, omitted steps and alternate sender. Report missing keys and unresolved external prerequisites. Keep mock activity separate from emission settlement and callback evidence.

For [dependent transactions across Hooks](references/sequences.md), run `node scripts/generate-chain.mjs --sequence --project DIR --out NEW_DIR` after compiler setup. Start with --template workflow for a three-step example. Verify the namespace, writer, reader and omitted-step controls. Report observed depth, search limits and missing prerequisites. Never infer an entire lifecycle from a partial path.

When asked to test multiple Hooks without writing JSON, [generate cases from C and the ordered manifest](references/generate-chain.md) with `node scripts/generate-chain.mjs --project DIR --out NEW_DIR`. Use --source-only for a preview. Supply project-specific identifiers through --params. Confirm routing and review observed outcomes against the specification. Keep reviewed expectations fixed across builds.

For multi-Hook testing on one account use the [Multi-Hook Testing Framework](references/multi-hook-testing.md). Start from `--template shared-state` or `multi-handler`, or adapt tests/chain.json to the project's real manifest. Run `scripts/test-chain.mjs --suite FILE --build DIR` offline first. Check the exact namespace changes and ordered outcomes. Use --replay FILE --compare for a saved generic standalone run. Never infer chain success from individual guard passes.

For interactions on a single account, separate installation order from transaction-specific execution order. Check the trigger masks, shared namespace, operation discriminator, expected return codes and exact state before and after each transaction. A successful earlier handler can be rolled back by a later one. Prefer offline receipt review when evidence already exists. Keep ordinary build commands unsigned.

For multiple independent C entries use [ordered builds and compatibility](references/batch-build.md). Keep handler order explicit. For missing PREPARE_PAYMENT_SIMPLE or its trustline variant use the opt-in --legacy-payment workflow in that guide. Verify the header SHA-256, preserve local headers and keep compatibility results separate from the default baseline. Inspect each failed build, even after another passes. Use [offline fixtures](references/offline-framework.md) for focused probes. For self-only writes validate the absence of Destination. Decode serialized VL fields before matching content. Compare SHA-512Half of the actual CreateCode bytes with the installed HookHash before smoke testing. Require HookResult 3 on the matching execution as well as the configured return code.

## Quick path for agents without native skill discovery

For Grok or another file/terminal-enabled host, read this file directly; no special installation directory is required. Load one task reference first, then expand as needed: C essentials for pointer/length review, State for codecs, Environment setup for missing tools. A useful request is: `Read SKILL.md. Review hook.c for pointer/length safety and guard budget. Do not deploy. Report findings with evidence.`

Start with `node scripts/doctor.mjs --source-only`. Local-only helpers include `lint-source.mjs`, `hookon.mjs`, fixed-layout decoding and schema codecs. `init-project.mjs` creates a fresh scaffold when requested; unsigned preparation writes drafts without signing or RPC. Source review and planning do not require a compiler. See [source-only commands and readiness](references/environment-setup.md#source-only-mode-no-compiler-required), or the [prebuilt minimal sample](assets/examples/prebuilt/README.md) for compiler-free artifact inspection. Keep compile/guard NOT_RUN for the user's source until actually executed; sample producer evidence does not verify modified project code.

## Agents in sandboxed environments

Cowork, Claude Code and other agent hosts may run in containers/VMs with an outbound allowlist: npm/GitHub can work while the intended RPC or faucet (for example `xahau-test.net`) is unreachable. Check the actual host restrictions and bounded connection result; do not spend repeated turns retrying a denied endpoint or label it a Hook defect. With available local dependencies, continue lint/source review, tests, production WASM build/guard and unsigned transaction/contract preparation. If downloads are also blocked, use trusted existing tools with recorded provenance or mark the missing stage NOT_RUN.

For live steps, hand off the exact artifact, hashes, inspection evidence, public network/account configuration, reviewed project contract and unsigned transactions to an authorized machine with node access and a funded disposable wallet. Keep seeds/private caches on the signing machine. “One command” covers configured local build/guard/review; live deploy additionally requires connectivity, funding, project assertions and submission authorization. Follow [sandbox and connected-machine handoff](references/agent-workflow.md#agents-in-sandboxed-environments); report network stages BLOCKED/NOT_RUN until actual validated evidence is returned.

## Establish the target

Record network identity, node/API capabilities, enabled amendments, headers, compiler/optimizer/cleaner versions, validator revision, and final artifact hash. Treat RPC URLs and protocol limits as configuration, not universal constants. Read [compatibility and sources](references/compatibility.md) when selecting tools or resolving conflicting documentation.

Distinguish protocol requirements, project conventions, and locally observed workarounds. Never turn a workaround from one compiler or application into a universal rule.

## Route by task

Read only relevant references:

| Task | Reference |
|---|---|
| New project, operations, authorization, state machine | [Architecture](references/architecture.md) |
| First working build/install/write/readback | [Quickstart](QUICKSTART.md) |
| Windows PowerShell, Cursor discovery, first local build + guard | [First Hook on Windows](references/windows-first-hook.md) |
| Cached testnet wallet, custom Invoke, UTF-8 reports or configured pipeline | [Agent workflow](references/agent-workflow.md) |
| No Node/npm, missing dependencies, restricted/offline machine | [Environment setup](references/environment-setup.md) |
| Missing compiler/cleaner/checker; npm, Docker or WSL setup | [Toolchain setup](references/toolchain-setup.md) |
| C beginner, pointer/length, overflow, byte handling | [C essentials](references/c-essentials.md) |
| Hook API return values, invocation, accept/rollback, slots | [Runtime and API contracts](references/runtime.md) |
| Compiler, guards, memory, block nesting, performance | [Build and resources](references/build.md) |
| Key derivation, binary layout, deletion, migration | [State](references/state.md) |
| Emission, callback, pending, failure and recovery | [Emit and recovery](references/emit.md) |
| RPC reads, Invoke/Payment writes, result interpretation | [Read and write](references/read-write.md) |
| SetHook, bootstrap, smoke, state-preserving upgrade | [Deployment](references/deployment.md) |
| Activation masks and directional fields | [HookOn](references/hookon.md) |
| Testnet funding, fee quotes, reserve, mainnet boundaries | [Funding and fees](references/funding-and-fees.md) |
| NFT/URIToken or issued-currency issuer policy and readback | [Issuer examples](references/issuer-examples.md) |
| First-run failure symptoms | [First-run errors](references/first-run-errors.md) |
| Audit, regression, fault injection, error investigation | [Testing and debugging](references/testing.md) |
| Offline WASM fixtures, schema codecs, generated unsigned Invoke, guard diagnostics | [Offline framework](references/offline-framework.md) |
| Explorer-readable HookState ABI/manifest, exact-once projections and publication handoff | [Optional explorer ABI](references/explorer-abi.md) |
| Runtime-pinned emitted Payment, callback, confirmed-failure retry | [Auto-forward walkthrough](references/auto-forward.md) |

For a beginner, start with C essentials and the minimal examples in [examples](assets/examples/README.md). Explain the relevant C concept alongside each fix; avoid an unrelated C course.

## Essential invariants

- Account for every pointer's capacity and every API's returned byte count. An error must never become an unsigned length. Validate input before irreversible workflow transitions.
- Define byte order, lengths, units, key preimages, and schema versions explicitly. Check every significant state write and deletion; distinguish not-found from other failures.
- Derive guard budgets from worst-case invocation counts including helper reuse. Validate the cleaned production WASM; probe exports and mocked hosts are not production validation. Do not weaken the checker or inflate guards to hide a failure.
- Only use exports, imports, helper calls, and APIs accepted by the selected validator and network. Adding WASM helper exports is not a default solution to excessive inlining.
- Model originating transaction, emitted transaction, callback, and business completion separately. Inspect the actual runtime's callback contract; do not assume `reason` is an engine result or that an ordinary transaction slot contains result metadata.
- Resolve asset rights from protocol semantics. An issuer's ledger-level authority can differ from application ownership. State checks alone may not constrain transactions that never trigger the hook.
- A lost connection after submission is an unknown outcome, not permission to replay a payment. Recover by transaction hash and ledger evidence.

## Deterministic helpers

Node.js 20+; core scripts have no third-party dependencies. The optional compiler and signing/WebSocket references have separate pinned npm locks; install them only for those tasks. Run commands with `--help` after installing a reference's required dependencies.

- `scripts/doctor.mjs`: `--source-only` reports Node-based source readiness without subprocesses or dependency/native probes; unexamined compile tools are null/NOT_CHECKED. Full mode reports npm, local compilers and optional dependency metadata; WSL probes only with `--wsl DISTRO`, Docker daemon only with `--docker`. Prerequisite readiness is not build/validation evidence. Follow [environment setup](references/environment-setup.md).
- `scripts/lint-source.mjs`: lexical C review hints for discarded API results, direct unsigned API conversions and loops without recognized local guards. No preprocessing, type or control-flow proof; no findings is not an audit PASS. See [testing](references/testing.md).
- `scripts/mock-hook.mjs`: worker-isolated offline WASM fixtures with bounded memory, timeout, state overlay, guards and fault injection. Unsupported imports fail; prepare/emit are explicit fixture adapters, callback tests do not simulate native weak semantics.
- `scripts/generate-client.mjs`: package-specific schema v1 -> standalone byte codec and unsigned Invoke builder. No RPC/signing; independently verify schema against C, version and production artifact hash. This narrow helper does not extend scope to application SDK development.
- `scripts/profile-guards.mjs`: source budgets/lines, input-specific mock visits and optional real checker totals. No exact per-loop instruction cost or automatic guard reduction.
- `scripts/export-explorer-abi.mjs`: export supported fixed state layouts from our interface schema to optional XahauWin projections/manifest drafts. `scripts/check-explorer-abi.mjs` uses a separately installed pinned upstream decoder to check exact-once coverage and expected values. Inventory all state writers/namespaces, verify endian/padding and actual HookHash, and keep synthetic/offline/published evidence separate; no automatic publication.
- `scripts/init-project.mjs`: create a new project source layout from the teaching example and contract template; refuse an existing destination. Does not install tools or create a deployment.
- `scripts/inspect-artifact.mjs`: WASM structure, exact imports/exports policy, byte budget, SHA-256; optionally execute a supplied guard checker without a shell. Does not implement a replacement guard checker.
- `scripts/decode-state.mjs`: validate a fixed binary layout and decode bytes/BE unsigned integers. Does not discover unknown state keys or verify project C layouts automatically.
- `scripts/read-state.mjs`: read-only HTTP JSON-RPC via `--config FILE` or `--endpoint URL --network-id ID`; verify network ID, pin a validated ledger, paginate a namespace, reject repeated markers. Never signs or submits.
- `scripts/summarize-tx.mjs`: summarize a saved `tx` response with validated status and HookExecutions. Does not infer completion of emitted workflows.
- `scripts/hookon.mjs`: calculate masks with the active-high SetHook exception; validate directional field combinations for HookOnV2_1.
- `scripts/setup-guard.mjs`: download/checksum pinned checker sources, then build using the existing C++ compiler or explicit WSL distribution.
- `scripts/prepare-sethook.mjs` and `scripts/prepare-setting.mjs`: generate offline unsigned first-install/example-write transactions.
- `scripts/agent-pipeline.mjs`: lint, explicit tests, compile and guard-check with evidence; optionally perform a fresh testnet install and self-Invoke/readback using a reviewed JSON contract. Offline by default; never invent an arbitrary hook's smoke input or replay an existing work directory.

For beginner builds use `assets/toolchain/compile.mjs` and [setup](references/toolchain-setup.md). Optional `assets/examples/deploy/` provides a restricted testnet signer and WebSocket state reader, not a project SDK. Its signing path refuses mainnet, existing-hook replacement, deletion flags and unrelated writes; it needs explicit submit authorization, fee cap and new journal. Never silently expand it to deploy an existing multi-hook application. Core read-only tools may read an explicitly configured mainnet; local doctor has no RPC target.

Policy/layout examples are under [assets](assets/README.md). Require explicit project-specific values; the supplied artifact policy is only for the minimal pass-through example.

For application writes beyond the teaching setting, adapt the separate [project Invoke submitter](references/deployment.md#project-submitter-template). For strings/URLs, use the [variable-length state example](references/state.md#variable-length-state-example) and native round-trip template. These examples need project protocol checks and do not certify application correctness.

For arbitrary codec-valid Invoke payloads use the [generic Invoke path](references/agent-workflow.md). Self-Invoke omits Destination. Load existing testnet seeds with the wrapper that checks algorithm/address. Use CLI `--out` for JSON reports rather than shell redirection; directory-generating commands retain their directory `--out` semantics.

## Evidence and completion

Use [the report template](assets/report-template.md). Label static inspection, native helper tests, mocked WASM probes, node validation, live validated transactions, and failure recovery separately. Record commands, versions, artifact hashes, and untested paths. Compile or static PASS never means production readiness.

For a fix, reproduce the narrow failure, patch its cause, run meaningful regressions, and report remaining limits. For deploy, stop on an unexplained compile/checker/SetHook/bootstrap failure instead of continuing with an uncertain artifact. Resume only after the cause is understood and the task still authorizes it. Never silently retry a fee-bearing submission.
