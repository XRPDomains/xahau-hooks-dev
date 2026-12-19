# Xahau Hooks Development

Build and test C/WASM Hooks with **Claude Code, Cursor, Codex** or another agent with local file and terminal access. The **1.7.1-rc.1** preview builds on stable [1.7.0](https://github.com/XRPDomains/xahau-hooks-dev/tree/v1.7.0) and includes the [Unified Hook Testing Pipeline](references/test-project.md).

[What 1.7.0 does for you](references/benefits-1.7.0.md) · [First isolated ledger run](QUICKSTART.md) · [Release checks](references/release-check.md)

**In a sandbox?** Start with `node scripts/doctor.mjs --source-only`. [Review source, preview downloads or run six prebuilt mock cases](references/agent-mode.md) without npm setup.

## Build and test with one command

From the extracted skill directory, run the following command to create a new project with two Hooks sharing state. Use a fresh destination.

```sh
node scripts/test-project.mjs --new shared-state --project ../my-first-hook --ledger --summary
```

Add `--dry-run` to preview setup, downloads and evidence paths without creating the project. Replace `--summary` with `--agent-report` for compact JSON.

## Deploy and test on a disposable ledger

An isolated ledger is a single local standalone node without multi-validator consensus. It can verify Hook logic, rollback, state, emissions and callbacks. Testnet and mainnet behavior requires separate verification.

For an existing project or repeat run, omit --new and use the project directory.

```sh
node scripts/test-project.mjs --project ../my-first-hook --ledger --summary
```

Use Node 20.12+, npm, g++ with C++17 and Python 3 on Linux x86_64 or Windows with Ubuntu on WSL x86_64. On Windows run Node on the host and install g++ and Python in Ubuntu. The first run downloads pinned dependencies and a 160 MB node. The [isolated ledger](references/isolated-ledger.md) uses disposable local accounts. Check the exit code, Guard PASS, Isolated node STOPPED and the Evidence directory. See [timings and recovery](references/test-project.md#faster-repeats-and-recovery) on failure.

Omit --ledger for build and mock checks only. Omit --summary to also print JSON for automated consumers. Both modes save report.json.

Read [coverage.md and coverage.json](references/test-coverage.md) in the displayed run directory for handler execution, measured WASM branches, extra mock cases and verified ledger outcomes. Use --min-branch-coverage for an optional baseline threshold.

[Seeded scenario exploration](references/property-testing.md) runs automatically with --ledger. Use --seed 42 --runs 36 for a longer synchronous sequence. Reproducible property failures are reduced and saved for replay.

To [check business invariants](references/business-invariants.md) on two Hooks sharing state, run `node scripts/test-project.mjs --new shared-state --project ../first-rules --ledger`. Existing projects can supply protocol/invariants.json. Review inferred candidates before adoption.

To [discover a payment network](references/network-discovery.md) directly from a new starter without a test plan, run `node scripts/test-project.mjs --new relay-source --project ../first-network --ledger`.

For a [multi-account payment tree](references/payment-network.md) with two emitting accounts and three callbacks, run `node scripts/test-project.mjs --new relay --project ../my-relay --ledger`.

The pipeline selects [single and multi-Hook cases](references/generate-chain.md), [prerequisites](references/prerequisites.md), [sequences](references/sequences.md) and [asynchronous callbacks](references/async-testing.md) based on the project. Review generated expectations before adopting them as regression tests. See [setup and options](references/test-project.md), [verification](VERIFICATION.md) and the [roadmap](PLAN.md).

It includes direct on-chain reads and transaction-based writes, beginner C guidance, small source examples, diagnostic tools, and evidence templates. It does **not** implement an application SDK, wallet adapter, indexer, or a universal deployment client.

## Test multiple Hooks on one account

Start with `node scripts/init-project.mjs --template shared-state --name levels --out ../levels`. The writer and the limit handler share a key. A rejection by the second handler must discard the first write. Follow the [build, test and compare instructions](references/multi-hook-testing.md) to run the same suite against both WASM mocks and saved standalone evidence.

## Build several Hooks

For a new project use `node scripts/init-project.mjs --template multi-handler --name three-hooks --out ../three-hooks`. The [walkthrough](references/multi-handler.md) covers setup, planning a change and rerunning each module's policy and guard. For an existing project start from the active handler manifest. Inspect the project's compiler configuration and include paths before building.

## Start with an editable Hook

For an owner-only eight-byte setting, run these from the checkout. The project must be new. Windows Node uses Ubuntu WSL for the checker. On Linux or inside WSL omit `--wsl Ubuntu`.

```sh
node scripts/init-project.mjs --out ../my-hook --name my-hook --template owner-setting
node scripts/install-skill.mjs --agent codex --project ../my-hook
cd ../my-hook
node .agents/skills/xahau-hooks-dev/scripts/build-hook.mjs --source hook/src/hook.c --policy protocol/policy.json --cases tests/owner.json --setup --wsl Ubuntu --out hook/build/first
```

Edit `hook/src/hook.c` to change behavior. On subsequent builds omit `--setup`, choose a fresh output directory and inspect `evidence.json` and `mock.json` there. Keep the example assertions and policy aligned with any intentional changes. [Build diagnostics](references/build-diagnostics.md) explain compiler locations and checker evidence.

## Build a contact book

For multiple named records use this sequence from the checkout. Use a new directory. On Linux or inside WSL omit `--wsl Ubuntu`.

```sh
node scripts/init-project.mjs --out ../contacts --name contacts --template contact-book
node scripts/install-skill.mjs --agent codex --project ../contacts
cd ../contacts
node .agents/skills/xahau-hooks-dev/scripts/build-hook.mjs --source hook/src/hook.c --policy protocol/policy.json --cases tests/contacts.json --setup --wsl Ubuntu --out hook/build/first
```

Check `hook/build/first/evidence.json` for structure, guard and mock PASS and 16 cases. The scaffold generates a fixed sequence from the bundled interface. Review the source, protocol/interface.json and tests/contacts.json together when changing the contract. Run in order because later cases check earlier writes. See [reviewing a failed case](references/agent-build.md#review-a-contact-update).

## Install the skill and build a Hook

From this checkout with Node 20+, install into an existing project. Select `codex`, `claude` or `cursor`. The installer refuses to overwrite a previous copy.

```sh
node scripts/install-skill.mjs --agent codex --project "../my-project"
cd "../my-project"
node .agents/skills/xahau-hooks-dev/scripts/build-hook.mjs --example minimal --setup --wsl Ubuntu
node .agents/skills/xahau-hooks-dev/scripts/build-hook.mjs --source hook/src/hook.c --wsl Ubuntu
```

These commands use Windows Node and Ubuntu WSL with g++. On Linux or inside WSL omit `--wsl Ubuntu`. To build without a checker replace that option with `--compile-only` on both commands. The second build needs your own C file. See [agent build workflow](references/agent-build.md) for other agents, supported examples, project-specific builds and troubleshooting.

For older examples using PREPARE_PAYMENT_SIMPLE or PREPARE_PAYMENT_SIMPLE_TRUSTLINE, add `--legacy-payment` to a local build. The first matching build downloads a pinned macro.h, verifies its SHA-256 and caches it locally. This changes the header profile for matching entries. See [compatibility and native checks](references/batch-build.md) before using the results.

## Quick start for Grok and other file-based agents

Clone/extract the complete folder into a readable location; native skill discovery is optional. Start with this direct-file prompt (replace both paths):

```text
Read /path/to/xahau-hooks-dev/SKILL.md and follow it.
From the skill folder, start with node scripts/doctor.mjs --source-only.
Task: review /path/to/project/hook.c for pointer/length safety and guard budget.
Only load the references needed for this review. Do not edit, sign or deploy.
Use source-only mode if the compiler/checker is unavailable.
Report findings with file/line, trigger, evidence and unverified stages.
```

With Node 20+, the first terminal command can be `node scripts/doctor.mjs --source-only` from the skill root. It requires no npm install, native compiler, Docker or WSL and spawns no tool probes. For permitted lint/scaffold/layout/unsigned work, follow [source-only mode](references/environment-setup.md#source-only-mode-no-compiler-required). Without Node, source/protocol review still works; executable checks remain NOT_RUN. A chat-only Grok session cannot execute these tools without host-provided file/terminal access.

For compiler-free WASM inspection and unsigned first-install practice, use the [prebuilt minimal Hook](assets/examples/prebuilt/README.md), with a recorded producer guard PASS and source/build provenance. It verifies only that bundled pass-through example, not a modified project.

Prefer one relevant reference initially: [C essentials](references/c-essentials.md) for pointer/length review; [State](references/state.md) for binary layouts; [Environment setup](references/environment-setup.md) for missing tools. Expand only when a finding or next stage needs it. Example trigger phrases: “review this Xahau hook.c”, “check Hook guards”, “decode HookState”, “prepare an unsigned SetHook”. Agent lifecycle hooks and a general wallet adapter are different tasks.

**New to Hooks? Start with [QUICKSTART.md](QUICKSTART.md)**: install the optional compiler, build and guard-check a small hook, prepare a testnet install, explicitly sign/submit, write a setting and read its state back. Optional examples are restricted to a fresh testnet installation; they never automatically deploy an existing project.

**Windows / Cursor:** [First Hook on Windows](references/windows-first-hook.md) starts with a PowerShell local build + guard pipeline, before wallets or deployment. It also explains Cursor discovery, an optional scoped project rule and how to interpret fresh-output errors.

If the machine lacks Node/npm, compiler dependencies or a checker, start with [environment setup](references/environment-setup.md). For NFT and issued-currency issuers, use the [issuer examples](references/issuer-examples.md): small C policy Hooks, offline transaction plans, negative cases and validated readback. Live issuance and asset transfers require project-specific verification.

The [agent workflow](references/agent-workflow.md) adds cached testnet wallet/funding, both seed algorithms, generic unsigned Invoke payloads, direct UTF-8 reports and a configured lint/test/build/guard/install/smoke/readback pipeline. Local validation is the default; live steps require explicit submission options and a reviewed project contract.

The [offline framework](references/offline-framework.md) adds a shared WASM mock runner, a schema-driven standalone codec/unsigned Invoke generator, a matching contact-book C example, and guard diagnostics combining declared budgets, observed visits and real checker totals. The [auto-forward example](references/auto-forward.md) demonstrates emitted Payment, correlated callback and bounded owner retry, with saved standalone-node success/failure/recovery evidence. Native expiry and weak state-write fault injection remain unverified.

[Optional explorer ABI integration](references/explorer-abi.md), informed by XRPLWin's ABI skill, exports fixed-layout state projections and checks them with a separately obtained pinned explorer decoder. It complements the unsigned client schema, including negative overlap/endian tests; publication and installed-Hook identity need their own evidence.

## Installation

Clone this repository, download its source, or extract a release archive. Install the **whole skill folder**, named `xahau-hooks-dev`, at one of the locations below. Project paths are relative to the project where you want to use the skill; personal paths are relative to your home directory.

| Agent | Project installation | Personal installation | Explicit invocation |
|---|---|---|---|
| Claude Code | `.claude/skills/xahau-hooks-dev/` | `~/.claude/skills/xahau-hooks-dev/` | `/xahau-hooks-dev` |
| Cursor | `.cursor/skills/xahau-hooks-dev/` | `~/.cursor/skills/xahau-hooks-dev/` | Type `/` in Agent chat and select `xahau-hooks-dev` |
| Codex | `.agents/skills/xahau-hooks-dev/` | `~/.agents/skills/xahau-hooks-dev/` | `$xahau-hooks-dev` |
| Grok / other file-and-terminal agents | Clone/extract into a readable directory | No special discovery path assumed | [Short prompts for review or ledger tests](references/agent-mode.md) |

Choose one installation per agent/scope to avoid conflicting copies. Some existing Codex installations also use `~/.codex/skills/`; keep a working installation there if your host discovers it. Do not assume one agent reads another agent's directories.

The installed structure should look like:

```text
xahau-hooks-dev/
    SKILL.md
    README.md
    agents/
    references/
    scripts/
    assets/
    tests/
```

On Windows, `~` normally corresponds to `%USERPROFILE%`; for example, Claude Code's personal installation is `%USERPROFILE%\.claude\skills\xahau-hooks-dev`. Refresh/restart the agent session if the skill does not appear. Check your host's current documentation for custom directories, managed installations, or remote environments.

For example, to install directly from GitHub for Claude Code on macOS/Linux:

```sh
mkdir -p ~/.claude/skills
git clone https://github.com/XRPDomains/xahau-hooks-dev.git ~/.claude/skills/xahau-hooks-dev
```

For Cursor or Codex, use the corresponding destination from the table. Run this only when the destination does not exist. Review and pin a trusted revision when reproducibility matters; cloning the default branch is not a version pin.

Installation paths and invocation are documented by [Claude Code](https://code.claude.com/docs/en/skills), [Cursor](https://cursor.com/docs/skills), and [Codex](https://learn.chatgpt.com/docs/build-skills). These are installation instructions, not a claim that this release has been behaviorally tested in all three agents.

The skill is portable: it contains no project addresses, seeds, RPC presets, private environment files, or dependencies on a particular repository. Keep the `references`, `assets`, and `scripts` directories alongside `SKILL.md` when moving it.

## Agent discovery and invocation

`SKILL.md` is the shared entrypoint: its name and description help compatible hosts select the skill, and its body routes the agent to relevant references. `agents/openai.yaml` is optional Codex-specific metadata; other hosts do not need it to follow the shared instructions. Discovery and permission behavior remain controlled by each host.

Use your agent's invocation from the table, followed by the task. The task prompts below deliberately avoid host-specific command syntax. Without native skill discovery, use the [direct-file prompt above](#quick-start-for-grok-and-other-file-based-agents), specifying your project and permitted actions.

Replace the paths and task fields before sending. The agent must be able to read the skill and project directories. Running the bundled tools requires a terminal with Node.js 20+; compiling and deploying Hooks requires the project's separate toolchain and network access. A chat-only agent can discuss the instructions but cannot verify local builds or submit transactions without those capabilities.

For repeated use, add a short pointer to the project's supported instruction file, such as `CLAUDE.md`, `AGENTS.md`, or a Cursor project rule:

```text
For Xahau C/WASM Hook tasks, read /path/to/xahau-hooks-dev/SKILL.md first.
Load only the references needed for the task. Follow this project's protocol
and respect the network actions explicitly authorized for the current task.
```

Installing or invoking the skill does not authorize deployment, signing, or spending funds. Xahau blockchain Hooks in this package are unrelated to agent lifecycle hooks provided by coding tools.

### Create a hook

```text
Use the xahau-hooks-dev skill to create a minimal owner-controlled settings hook.
Project: /path/to/project. Target: my configured Xahau test network.
I am new to C: explain buffer lengths and API return checks beside the code.
Define operations, state layout, errors and invariants first; implement and test.
Build and validate the production artifact if the required tools are available.
Do not deploy or submit transactions. Report unverified assumptions explicitly.
```

### Review and fix

```text
Use the xahau-hooks-dev skill to review hook/ against protocol/.
Focus on authorization, pointer/length safety, guard budgets, state cleanup,
weak execution, pending/refund recovery, and production-WASM behavior.
Reproduce each actionable finding before fixing it where feasible.
Changes may touch hook/ and tests/; do not change the protocol or deploy.
Report severity, trigger, impact, location, evidence and remaining gaps.
```

### Investigate a build failure

```text
Use the xahau-hooks-dev skill to diagnose the guard-check failure in this build log.
Inspect the exact cleaned artifact and pinned compiler/checker versions.
Do not weaken validation, arbitrarily raise guards, or assume exported helpers
are accepted by production. Propose or implement the smallest verified fix.
```

### Read and write a hook

```text
Use the xahau-hooks-dev skill to document and demonstrate direct RPC reads and writes
for the operations defined in this project's protocol. Show key derivation,
byte decoding, Invoke or Payment fields, and transaction result interpretation.
Use my explicit endpoint/network configuration. Prepare unsigned writes only.
Do not create an SDK or indexer and do not sign or submit transactions.
```

### Deploy or upgrade

```text
Use the xahau-hooks-dev skill to deploy the reviewed artifact to the test network
specified in config, using the signer already configured for this task.
Verify network identity, artifact/checker evidence, hook configuration and fees.
Preserve existing state. Submit once, verify installed hashes, run the documented
bootstrap and smoke checks, and report transaction hashes and state readback.
Stop on unexplained failure; do not deploy mainnet or print signing secrets.
```

These are prompts, not permissions granted by installing the skill. Adapt paths, scope, target network, and desired outcome before use.

## Contents and learning path

1. [Architecture](references/architecture.md): operations, roles, state machines, project organization.
2. [C essentials](references/c-essentials.md): pointers, lengths, integers, binary data, lifetime.
3. [Runtime/API contracts](references/runtime.md): return values, routing, slots, execution phases.
4. [Build/resources](references/build.md): guards, inlining, memory, reproducible toolchains.
5. [State](references/state.md): layouts, key derivation, inventories, migration.
6. [Emit/recovery](references/emit.md): asynchronous outcomes and idempotent compensation.
7. [Read/write](references/read-write.md): RPC, unsigned transaction construction, result handling.
8. [Deployment](references/deployment.md): install, bootstrap, smoke and upgrade.
9. [Testing/debugging](references/testing.md): probes, failure injection, troubleshooting.
10. [Compatibility/sources](references/compatibility.md): authoritative references and version boundaries.

First-run guides: [toolchain setup](references/toolchain-setup.md), [HookOn calculator](references/hookon.md), [funding/fees/reserve](references/funding-and-fees.md), [common errors](references/first-run-errors.md), and [testnet signing references](assets/examples/deploy/README.md).

Beginners should start with C essentials, then [examples](assets/examples/README.md). References are loaded on demand rather than injected together.

## Bundled tools

Requires Node.js **20+**. Core scripts have no third-party npm dependencies. The optional compiler and signing/WebSocket examples have their own exact dependency versions and locks; see [toolchain setup](references/toolchain-setup.md) and [the deployment reference](assets/examples/deploy/README.md). Run commands from this skill directory or use absolute script paths.

```sh
node scripts/doctor.mjs
node scripts/lint-source.mjs --source /path/to/hook.c
node scripts/doctor.mjs --docker
node scripts/doctor.mjs --docker --image xahau-hooks-dev-toolchain:1.1
node scripts/hookon.mjs --types Payment,Invoke
node scripts/init-project.mjs --out /new/project/path --name my-hook
node scripts/inspect-artifact.mjs --wasm /path/to/final.wasm --policy assets/minimal-artifact-policy.json
node scripts/inspect-artifact.mjs --wasm /path/to/final.wasm --policy /path/to/project-policy.json --guard /path/to/guard_checker
node scripts/decode-state.mjs --layout assets/state-layout.example.json --hex 01000000000000002A
node scripts/read-state.mjs --config /path/to/network.json --account rAddress --namespace HEX64 --out snapshot.json
node scripts/summarize-tx.mjs --file /path/to/tx-response.json
node --test tests/tools.test.mjs tests/beginner-tools.test.mjs tests/optional-examples.test.mjs tests/usability.test.mjs tests/environment.test.mjs tests/issuer-examples.test.mjs tests/agent-workflow.test.mjs
node scripts/validate-package.mjs
```

- Artifact inspection without a guard checker reports **NOT_RUN** for the guard stage. A structural PASS is not a deployment PASS. Without a policy it reports observations and exits 2.
- Source lint emits heuristic review findings with line numbers; it does not preprocess C or prove return checking, memory safety or guard correctness. `NO_FINDINGS` is not an audit PASS. See [testing](references/testing.md).
- Project initialization creates only a new source/documentation layout. Its parent must exist; an existing destination is refused. It does not install a toolchain, initialize Git or touch a network.
- The sample artifact policy accepts only the minimal pass-through example. Derive other policies from reviewed source and the target API; do not expand the policy just to silence an unknown import/export.
- `read-state` requires an explicit **HTTP(S)** JSON-RPC endpoint and expected network ID. The optional `assets/examples/deploy/read-state-websocket.mjs` supports WS(S) using the locked Xahau library. Both pin validated reads and check network identity; neither signs or subscribes. Use the appropriate transport rather than passing a WebSocket URL to the HTTP reader.
- `read-state --config` expects a JSON file with `endpoint` and `networkId`; alternatively use `--endpoint URL --network-id ID`. For custom application writes see the [project submitter template](references/deployment.md#project-submitter-template); for strings/URLs see [variable-length state](references/state.md#variable-length-state-example).
- `summarize-tx` accepts a saved JSON `tx` response. `tesSUCCESS` alone does not prove the hook ran or that an emitted workflow completed.
- Commands emit JSON, errors to stderr, and nonzero exit codes on failure. The optional testnet submission reference requires `--submit`, a matching signer, explicit fee cap and new journal; no helper automatically resubmits a transaction. Network writes require authorization for the current task.

The external guard checker must be executable in Node's operating environment, or use the explicit Windows `--wsl DISTRO` adapter for a Linux checker. No arbitrary shell commands are passed. The success marker matches the reviewed checker family; a different checker output format needs an explicit reviewed adapter, not a false PASS. Import/export inspection checks names and kinds, not function signatures; the production validator remains required.

See [asset formats](assets/README.md) for configuration details. Tool tests use local fixtures and mock HTTP/WebSocket servers, never a live network. Optional codec/signer/issuer tests report SKIP when their npm dependencies are absent; install the relevant lock to exercise them. Issuer WASM probes also require the optional npm compiler, build fresh production artifacts and instrument only test copies for memory access; guard validation is a separate command.

## Evidence and compatibility

Use [the report template](assets/report-template.md). Keep compilation, static guard validation, native tests, mocked probes, node validation, live transactions, and recovery tests separate. Unavailable tools or untested phases remain **NOT_RUN**, not PASS.

The release checks cover project-local CLI installation, fresh and cached builds, guard, isolated ledger receipts and native Payment callbacks. A passing run can still have quality findings. Review generated expectations and coverage against your project contract. Public network behavior, GUI discovery and custom runtimes need separate verification.

See [release verification](VERIFICATION.md) for the actual checks and untested stages of this release.

Network capabilities and APIs evolve. The skill is not a frozen protocol specification: record the exact target headers, validator, amendments, toolchain, dependencies, artifact hashes and test evidence in each project. Consult [compatibility](references/compatibility.md) before adopting an example. A successful testnet deployment or review is not a mainnet certification.

## Maintenance and contributing

Add a rule when a reproducible failure demonstrates its value. Include symptom, cause, applicable versions, fix and regression coverage. Distinguish official rules from observed toolchain behavior. Avoid copying application-specific roles, constants or state keys into general guidance.

For changes, run the tool tests, validate local Markdown links and skill frontmatter, and execute any changed example at its claimed verification level. Never publish secrets, wallet seeds, real signing fixtures or private incident logs. Release archives should contain the skill folder, not runtime caches, `node_modules`, build outputs or local credentials.

## License

MIT; see [LICENSE](LICENSE). External documentation remains under its respective license and is linked rather than bundled. No third-party Hook source is vendored.
