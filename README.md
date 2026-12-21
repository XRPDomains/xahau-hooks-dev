# Xahau Hooks Development

Build and test C/WASM Hooks with **Claude Code, Cursor, Codex** or another agent with local file and terminal access. [Stable **1.7.4**](https://github.com/XRPDomains/xahau-hooks-dev/releases/tag/v1.7.4) uses xahaud `2026.12.7-release+4453` for the [Unified Hook Testing Pipeline](references/test-project.md).

**New in 1.7.4** · The [installed regression suite](references/continuous-integration.md) now requires zero skips. Three starter projects reach 100% of measured WASM branch directions with [additional mock probes](references/test-coverage.md). Reports show baseline coverage and ledger execution separately.

[What the skill does](references/benefits-1.7.0.md) · [First isolated ledger run](QUICKSTART.md) · [Release checks](references/release-check.md)

**In a sandbox?** Start with `node scripts/doctor.mjs --source-only`. [Review source, preview downloads or run six prebuilt mock cases](references/agent-mode.md) without npm setup.

## Build and test with one command

From the extracted skill directory, run the following command to create a new project with two Hooks sharing state. Use a fresh destination.

```sh
node scripts/test-project.mjs --new shared-state --project ../my-first-hook --ledger --summary
```

Add `--dry-run` to preview setup, downloads and evidence paths without creating the project. Replace `--summary` with `--agent-report` for compact JSON.

**Preparing 1.7.5** · For a project that fails to compile, try `node scripts/test-project.mjs --project ../my-first-hook --repair --ledger --agent-report` from this checkout. [Automatic Compatibility Repair](references/build-diagnostics.md#automatic-compatibility-repair) tests a separate candidate and leaves your files unchanged. [Guard-aware repair](references/build-diagnostics.md#guard-aware-repair) also recognizes bounded byte copies and a state-backed Remit URI pattern. Review repair.json before adopting any edit.

## Deploy and test on a disposable ledger

An isolated ledger is a single local standalone node without multi-validator consensus. It can verify Hook logic, rollback, state, emissions and callbacks. Testnet and mainnet behavior requires separate verification.

For an existing project or repeat run, omit --new and use the project directory.

```sh
node scripts/test-project.mjs --project ../my-first-hook --ledger --summary
```

Use Node 20.12+, npm, g++ with C++17 and Python 3 on Linux x86_64 or Windows with Ubuntu on WSL x86_64. On Windows run Node on the host and install g++ and Python in Ubuntu. The first run downloads pinned dependencies and a 184 MB node. The [isolated ledger](references/isolated-ledger.md) uses disposable local accounts. Check the exit code, Guard PASS, Isolated node STOPPED and the Evidence directory. See [timings and recovery](references/test-project.md#faster-repeats-and-recovery) on failure.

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

## Install and use with an agent

| Task | Guide |
|---|---|
| Install for Codex, Cursor or Claude Code | [Installation paths](references/developer-guide.md#installation) |
| Use Grok or a file-based agent | [Direct-file prompts](references/agent-mode.md) |
| Create, review or debug a Hook | [Task examples](references/developer-guide.md#agent-discovery-and-invocation) |
| Browse individual commands and examples | [Tool reference](references/developer-guide.md#bundled-tools) |
| Check release evidence | [1.7.4 checks](VERIFICATION.md) and [ZIP checksum and test report](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.4/release-report-1.7.4.json) |
| Contribute or compare agent outputs | [Linux CI and evaluation guide](references/continuous-integration.md) |

## License

MIT; see [LICENSE](LICENSE). External documentation remains under its respective license and is linked rather than bundled. No third-party Hook source is vendored.
