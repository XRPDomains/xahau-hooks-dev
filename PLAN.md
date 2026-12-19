# Xahau Hooks development roadmap

The goal is an agent that helps a first-time developer describe, build and verify a Hook and can maintain an existing project without discarding its conventions or ledger state. Keep the [verification record](VERIFICATION.md) separate from proposed work. Candidate versions describe code under test. Only an explicit release publishes a version.

## Linux evidence and agent evaluation

Review [CI results and version warnings](references/continuous-integration.md) before releases. The [hosted Ubuntu rehearsal](VERIFICATION.md) covers source tests and the shared-state ledger. Keep that evidence separate from Linux Node on WSL. Refresh blind agent responses when the skill or prompts change. Review ledger results on pipeline and toolchain PRs. A portable offline bundle remains under consideration pending license and platform checks.

## Stable 1.7.0

The [quickstart](QUICKSTART.md) covers a first local ledger run and a repeat after editing. The [archive check](references/release-check.md) verifies the shipped file set, installation layouts and isolated runs. Keep future changes compatible with the one-command path and verify upgrades on existing projects. Earlier iteration notes below describe the scope at the time of each change.

## Step 1 · Verify and report issue 1

The [original feedback](https://github.com/XRPDomains/xahau-hooks-dev/issues/1) covers eight areas. Use the following evidence before updating the reporter. Leave the issue open for independent review.

| Request | Delivered scope | Reproduction or boundary |
|---|---|---|
| XFL | float_set and float_int with exact integer operations, exponent amendment selection and error returns | [Native vectors and regression cases](tests/issue-one.test.mjs). Only issued sfAmount is supported by the additional [float_sto adapter](assets/toolchain/mock-xfl.mjs). |
| Remit | Explicit etxn_details and etxn_fee_base fixtures, distinct child IDs and immediate emission failures | [Worked example](references/batch-build.md#worked-remit-example-and-recovery). Fees are supplied, not calculated. The [native recovery probe](references/auto-forward.md) exercises Payment, not Remit. |
| Account flags | KEYLET_ACCOUNT, explicit slots and integer sfFlags | [Corpus scenarios](scripts/check-corpus.mjs) test clear and high-bit flags. Other keylet types are out of scope. |
| URI | Decode serialized length and check payload size and prefix | [Issuer tests](tests/issuer-examples.test.mjs) and [standalone chain](assets/examples/deploy/probe-chain.mjs), including lengths 192 and 193. |
| Installed identity | Compare SHA-512Half of exact CreateCode with the sole installed hash before smoke. Require matching account, hash, HookResult 3 and return code | [Loopback tests](tests/agent-workflow.test.mjs), including a deliberately different hash. Artifact SHA-256 remains a separate check. |
| Self-Invoke | Both owner-setting and contact-book require absent Destination to mutate | [Owner fixtures](assets/owner-setting.mock.json), [contact tests](tests/framework.test.mjs) and native owner-state readback. |
| Mock errors | Repeated reserve, exhausted quota and empty parameter semantics | [WASM regressions](tests/issue-one.test.mjs). Mock loading never counts as behavioral coverage. |
| LF reproducibility | Track the clean LF lock digest and keep the old producer digest | [Provenance test](tests/prebuilt.test.mjs), clean checkout and unchanged 171-byte module. |

Run the full configured suite, validate the packaged skill, review the publishable diff and push without force. Verify the remote commit before posting a single reply with reproducible commands and remaining limits. Compare the unchanged corpus separately from optional header compatibility and edited examples.

## Steps 2–8 · Product work in order

| Step | Workstream | Next useful increment | Acceptance evidence |
|---|---|---|---|
| 2 | Knowledge base | Connect API return contracts, amendments, routing, XFL and byte layouts to tested examples. Separate node rules from project conventions. | Each rule links to code and a failure case. A new agent can select the correct source for a target revision. |
| 3 | Development environment | Diagnose missing prerequisites and verify clean installation on Windows/WSL, native Linux, macOS and Docker. Keep setup isolated from project dependencies. | Per-host results for installation, build, guard and repeat build. Record unavailable hosts explicitly. |
| 4 | Beginner builder | Turn a plain-language requirement into an operation contract, editable source, activation, policy, fixtures and a local report. | A first-time agent builds a stateful Hook and demonstrates owner, wrong sender, invalid length, directed Invoke and write failure. |
| 5 | Example library | Catalog reviewed examples by level, trigger, dependencies, policy and evidence. Keep the unedited [110-source corpus](references/batch-build.md) separate. | Each listed module has reproducible commands and limits. No unsupported deployment claims. |
| 6 | Automated testing | Derive negative cases from the contract. Combine native helpers, production WASM, mock assertions, guard results and optional standalone receipts. | Failed assertions fail the run. Missing stages remain NOT_RUN. Distinguish late child failure, expiry and missing callback writes. |
| 7 | Audit and debugging | Combine [build diagnostics](references/build-diagnostics.md) with manual authority, amount, state, routing and recovery review. | Each finding names a location, trigger, effect, evidence, correction and regression. A lint-only run cannot pass an audit. |
| 8 | Deployment and maintenance | Inventory ordered handlers, hashes and namespaces. Rehearse upgrade, migration, readback and recovery on an isolated ledger before any public action. | Compare before and after state. Prove old callbacks cannot settle a new operation. Keep signing and public deployment separately authorized. |

## Iteration rule

Pick the first unfinished acceptance criterion. Reproduce it with a small case, change the smallest relevant part, run the focused tests and then the package checks. Record the command, environment, hashes and limitations. If an external host or amendment is unavailable, keep that check open and continue independent local work. Revisit the failed criterion before claiming completion. Do not auto-publish, submit transactions or retry ambiguous writes as part of this loop.

## First iteration after issue 1

[Commit 423df50](https://github.com/XRPDomains/xahau-hooks-dev/commit/423df50ec1522a64363f46590e2f9638c0e3c5ab) and the [reporter reply](https://github.com/XRPDomains/xahau-hooks-dev/issues/1#issuecomment-7831906616) complete step 1's publication work. Independent review remains open.

Steps 2–5 now have a [revision-linked example guide](references/build-contracts.md), a Windows/WSL repeat build and an editable owner contract. Steps 6–8 have [integrated assertions, review and a mock state rehearsal](references/agent-build.md#build-and-test-the-same-bytes). Linux Node 22 inside Ubuntu WSL reproduced the Windows artifact twice. Next verify a separate Linux host, macOS and Docker when available, then extend contract-driven tests beyond the owner example. Cross-host coverage, native migration and pending callback recovery remain open.

## Second iteration after issue 1

The [contact-book project](README.md#build-a-contact-book) extends steps 4–7 with an editable interface, 16 generated regression cases, exact state comparisons and [failure review](references/agent-build.md#review-a-contact-update). Windows Node and Linux Node in Ubuntu WSL reproduced the same artifact through two project installation paths. These are CLI checks only.

A separate [mock rehearsal](tests/contact-project.test.mjs) feeds the old writer's state to a synthetic new writer. Next define mixed-version reader behavior and rehearse a compatible update on an isolated node, checking handler order, namespaces and readback before any public action. The remaining independent-host matrix and native pending callback scenarios are still open.

## Third iteration after issue 1

The [mixed-version rehearsal](references/contact-upgrade.md) passed on an isolated node. It preserved the first slot, replaced the second, kept the contact namespace and changed exactly one record. Readers must accept both versions before the first version 02 write. This is a same-layout upgrade only.

Next prioritize build feedback for a project with multiple dependent handlers. Check shared-header changes, build order and per-handler policies with a repeatable example. Independent Linux, macOS and Docker runs remain open. Track asynchronous callback recovery separately from the contact rehearsal.

## Fourth iteration after issue 1

[Multi-handler builds](references/multi-handler.md) now support ordered targets, transitive shared headers, optional helper inlining, per-module checks, selective rebuilds and grouped lint review. A local build exposed an import difference against earlier WASM. Its trial policy remains separate from project approval.

Next add interaction tests for handlers sharing an Invoke route. Check pass-through order, state preservation and rollback across handlers on an isolated ledger. Keep the project-specific Docker build comparison open until the host is available.

## Fifth iteration after issue 1

A standalone rehearsal covered activation, ordered routing, shared records, rejection at three positions and a successful update after rollback. It used an isolated ledger, a temporary fixture and the reviewed trial configuration from the previous iteration. The fixture does not test original registration or token issuance.

Next make successful and rejected execution traces easier to specify for a different project's manifest. Separate token lifecycle and asynchronous recovery from this synchronous chain test.

## Sixth iteration after issue 1

The [Multi-Hook Testing Framework](references/multi-hook-testing.md) uses the same suite for local mock execution, standalone execution and offline comparison. The shared-state and multi-handler projects exercise shared writes, namespace isolation, routing and rollback. Next evaluate explicit per-handler parameters and project-specific setup fixtures without weakening isolation or evidence checks.

## Seventh iteration after issue 1

The [case generator](references/generate-chain.md) scans C and the ordered manifest, builds or reuses WASM, records mock observations and verifies replay. Keep reviewed suites fixed for future comparisons. Next prioritize project-specific setup and inputs for handlers that the generated cases never reach.

## Eighth iteration after issue 1

[Sequence discovery](references/sequences.md) traces committed state across transactions, searches bounded paths and checks each transition against a missing-step control. Future work can cover prerequisites from multiple earlier transactions and asynchronous events with separate settlement evidence.

## Ninth iteration after issue 1

[Automatic preparation](references/prerequisites.md) explores independent setup transactions, records missing reads and tests the goal from a reusable snapshot. Omission controls check each prerequisite. Incoming goals also run with an alternate sender. Future work can cover settlement over multiple ledgers and callbacks with explicit native evidence.

## Tenth iteration after issue 1

The [timeline runner](references/async-testing.md) tracks parent emissions, simulated child outcomes and callback execution across ledger indices. It replays frozen expectations and compares selected saved receipts. Native expiry, nested emissions and consensus behavior remain separate work.

## Eleventh iteration after issue 1

The [Unified Hook Testing Pipeline](references/test-project.md) selects a builder and applicable test runners, preserves project assertions and reports coverage and missing evidence in a fresh directory. Project-specific deployments and native settlement remain separate.

## Twelfth iteration after issue 1

[Managed standalone testing](references/isolated-ledger.md) adds an explicit --ledger stage after build and mock checks. It verifies the binary and node identity, installs checked artifacts, compares state and receipts, and closes the node. [Payment networks](references/payment-network.md) extend this stage to multiple installations, sibling payments, later generations, callbacks and per-account state assertions. [Automatic network discovery](references/network-discovery.md) uses observed parameter reads and emitted Payment fields to propose a replayable plan. [Business invariant testing](references/business-invariants.md) adds account balance reconciliation, rollback checks, contract probes and reviewable proposals. [Seeded scenario exploration](references/property-testing.md) adds longer stateful sequences, alternative sibling settlement orders and replay of reduced mock failures. [Coverage and quality reports](references/test-coverage.md) measure conditional WASM directions on mock replays and summarize independent ledger and business evidence. Native failure recovery remains open.

## Developer experience and performance

The [pipeline](references/test-project.md#faster-repeats-and-recovery) measures stage intervals, records per-handler compiler cache use and suggests recovery steps. Compare an unchanged repeat with --no-cache on the same inputs. Confirm fresh guard and ledger evidence each time. Use --summary for interactive runs.

## Release readiness

Use the [release check](references/release-check.md) on a fresh archive. Verify all three installation layouts, a cold and cached run with identical artifacts and an automatically discovered network. Repeat on unchanged external sources. A project with no declared expectations still requires human review. Record host details and any interrupted tests alongside the candidate.

## Baseline before the next iteration

Windows Node and Ubuntu WSL have fresh-install evidence, including paths with spaces. Six packaged examples passed build policy and guard. Default headers compiled 92 of 110 unchanged sources, 90 passed guard. With the opt-in Payment header the totals were 105 and 103. Every guard-passing module loaded in the mock. Eleven targeted scenarios exercised four paths. Seven separately edited examples passed the checkers and 24 mock cases. Those edits are excluded from the upstream counts.

Native standalone evidence covers three installed handlers, exact self-write and directed readback, URI mints and Payment recovery. Native expiry, weak-phase write fault injection, public network acceptance, GUI discovery and hosts without a recorded run remain open.
