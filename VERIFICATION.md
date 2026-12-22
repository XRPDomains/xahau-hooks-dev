# Verification for 1.7.7

The [1.7.7 release report](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.7/release-report-1.7.7.json) ties the packaged commit and ZIP checksum to the Linux run and installation trials. The [pre-release workflow](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50987414755) passed all five jobs, including 207 installed tests with zero skips. The separate dependency-free job passed 133 tests and skipped 60 optional checks.

## Agent decisions and environment readiness

- Codex, Antigravity and Claude Code each answered the same 15 scenarios. All 71 required fields matched for each client. [Reproduction instructions](references/continuous-integration.md#compare-agent-responses) explain the replay. Model versions were unconfirmed. The exercise measured decisions, including when to ask for clarification or avoid deployment. It did not measure independent code generation.
- The Linux container built the owner-setting starter as a non-root user. Online setup and offline replay each passed Guard, six project cases and 30 ledger cases. Both nodes stopped. Hosted Codespaces and native macOS were outside the trial.
- The pinned XahauHooks101 comparison passed Guard for 90 originals and 20 generated copies. The separate reviewed corpus ran on a standalone node with 47 accepts and 63 rollbacks. These results apply to the pinned revision and cannot establish public consensus or equivalence of every rewrite.

## Previous baseline for 1.7.6

The [Linux verification workflow](https://github.com/XRPDomains/xahau-hooks-dev/actions/workflows/linux.yml) runs the complete installed suite and corpus on manual dispatch. Match the run commit to the [1.7.6 release report](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.6/release-report-1.7.6.json) for test totals, the archive checksum and installation trials.

The candidate checks cover repair labels, diff visibility and refusal to prepare or submit marked artifacts. Ledger tests use disposable standalone nodes. Agent evaluation measures three contract responses independently of workspace installation. Installing into a client's folder does not establish how that client behaves.

## Previous baseline for 1.7.5

The [Ubuntu run on the repair implementation](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50740880614) passed 202 installed tests with zero skips. The [release report](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.5/release-report-1.7.5.json) identifies the packaged commit, ZIP checksum and release checks.

## Compatibility and execution

The [pinned XahauHooks101 corpus](https://github.com/Handy4ndy/XahauHooks101/tree/6a5b9b688630796c53d327bba47d304ae5ac713e) contains 110 examples. The default build compiled 92 and passed Guard for 90. CI retained those 90 and rebuilt the remaining 20 from separate candidates. All 20 passed Guard, including 18 compiler repairs and two Guard repairs. This measures build compatibility for that revision.

| Guard repair | Before | After |
|---|---|---|
| Single URI emission | 123,735 estimated instructions | 16,474 |
| Multiple URI emissions | Rejected memcpy import | 23,887 |

Both candidates passed the project pipeline with explicit emitter policies. Eight mock checks tested URI lengths 192, 193, 256 and 257 bytes. A separate standalone run with Remit enabled confirmed six settled mints and checked token ownership and URI bytes. The new length encoding and rejection of oversized inputs require application review.

The full ledger comparison used a separate reviewed copy with seven patched sources. All 110 executions matched expectations, including 47 accepts, 63 rollbacks and 13 settled children. The full ledger result does not establish behavioral equivalence for every generated repair. Review lint findings and project assertions before adoption. See the [CI evidence guide](references/continuous-integration.md).

# Verification for 1.7.4

[PR #4](https://github.com/XRPDomains/xahau-hooks-dev/pull/4) introduced the fixture and coverage changes in commit 12a2c12. The [installed Ubuntu suite](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50569580011) passed all 195 tests, including nested tests, with zero skips. The five previously skipped checks exercised discovery across two emitters, a pinned explorer decoder, native receipt replay, sequence generation and prerequisite generation. The separate source job skips checks requiring dependencies.

| Starter | Baseline | With mock probes | Added cases replayed on original WASM |
| --- | ---: | ---: | ---: |
| shared-state | 21/32 | 32/32 | 11 |
| owner-setting | 14/18 | 18/18 | 4 |
| relay | 20/34 | 34/34 | 15 |

These counts cover the two directions of each measured WASM if and br_if. Synthetic failures can exercise branches that valid ledger transactions cannot reach. The [shared-state ledger check](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50569572343) verified both handlers, 27 cases including seven rollbacks, 61 invariant checks, matching final state and shutdown. The [release report](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.4/release-report-1.7.4.json) records the final commit, test results and ZIP checksum.

# Verification for 1.7.3

[PR #3](https://github.com/XRPDomains/xahau-hooks-dev/pull/3) introduced the new pin in commit 3f1fcff. Its [installed Ubuntu suite](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50489639357) passed 181 tests with five optional fixtures skipped and zero failures. The [PR ledger run](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50489640335) matched the previous version on both WASM hashes, 27 cases, seven rollbacks, 61 invariant checks and final state. Windows with Ubuntu WSL matched those results. Mock coverage remains REVIEW at 29/32 branch directions after additional probes.

See the [1.7.3 release](https://github.com/XRPDomains/xahau-hooks-dev/releases/tag/v1.7.3) for the tagged commit, archive checksum and final test results.

## Node compatibility

The [4453 release](https://github.com/Xahau/xahaud/releases/tag/2026.12.7-release%2B4453) passed a clean archive trial on Ubuntu WSL x86_64 with Node 22.16.0. The Linux binary matched SHA-256 `7a595793b3db47ca2406f69192085f7dd663e03f2781d5b9e3950c93432f3f1c`. The four configured amendments were unchanged. Shared-state passed 27 cases including seven rollbacks on both cold and offline runs. Owner-setting passed 30 cases. Both explicit and discovered relay networks completed three emissions and three callbacks. A forced job failure confirmed shutdown. These checks cover standalone operation only.

# Verification for 1.7.2

[PR #2 on hosted Ubuntu](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50485873124) triggered the ledger job automatically for f17d15f. The source suite passed 124 tests and skipped 57 optional checks. The ledger gate passed 27 cases and 61 invariant checks with both handlers executed, final state matched and the standalone node stopped. Mock branch coverage remains REVIEW at 21/32 directions, rising to 29/32 with extra cases. The pin monitor is reserved for scheduled and manual runs.

## Local rehearsal and agent evaluation

The split pipeline passed the shared-state ledger gate on Ubuntu under WSL with Node 22.16.0 (27 cases and 61 checks). A fresh Codex session received the skill at 6ead97b and three prompts together. Its recorded answers matched 38 of 38 scored fields. This is one sample. The [CI guide](references/continuous-integration.md) explains replay and refresh. The release changes only the version field in SKILL.md. The checker still rejects changes to the instructions.

# Verification for 1.7.1

The [GitHub-hosted Ubuntu run](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50482944583) on candidate aebb662 passed all three jobs. The source suite passed 124 tests and skipped 57 optional checks. The disposable shared-state node verified 27 cases including seven rollbacks, 61 ledger checks and matching final state. Both handlers executed and the node stopped. Mock branch coverage remained REVIEW at 21/32 directions before additional probes and 29/32 after them.

The pin monitor reported a newer upstream release (2026.12.7-release+4453). The tested standalone pin remains 2026.10.13-release+4119 pending compatibility review. The [workflow](https://github.com/XRPDomains/xahau-hooks-dev/actions/workflows/linux.yml) uses Node 24 actions with Node 22.16.0 for the project tests.

## Local Linux rehearsal

The [Linux workflow](references/continuous-integration.md) separates dependency-free tests from scheduled ledger checks. The local rehearsal used Linux Node 22.16.0 on Ubuntu x86_64 under WSL. A fresh shared-state project passed guard, 27 ledger cases and 61 invariant checks. Both handlers ran, state matched and the node stopped. The clean source run passed 124 tests and skipped 57. A separate run on the refactored pipeline with compiler and ledger client installed passed 169 and skipped 14 optional fixture checks. That run preceded the three maintenance tests. The counts overlap. The 1.7.1 scorer tests used hand-authored fixtures.

# Verification for 1.7.0

Use the [archive check](references/release-check.md) on a fresh extraction and the [one-command example](QUICKSTART.md) for a first project. The [release report](release-report.json) records the tested ZIP checksum, host, suite totals and isolated ledger outcomes. Earlier candidate measurements below are historical.

For a repository regression run use Node with --test and the test files under tests. Inspect skipped tests explicitly. Compiler, deployment client and reference fixtures are optional for contributors. A full release run includes the ABI checkout, comparison sources, prior receipts and the pinned standalone binary. These machine-local dependencies stay outside the ZIP.

The tested scope covers CLI entry points on Windows with Ubuntu WSL. Agent GUI discovery, public network deployment, consensus across nodes and independent review of inferred business expectations are separate tasks.

# Verification for 1.7.0-rc.23

On Windows with Ubuntu WSL the [performance trial](references/test-project.md#faster-repeats-and-recovery) used a prepared toolchain and the same shared-state project with --ledger --offline. Each run used a fresh node.

| Mode | Build interval | Total | Cache hits |
|---|---:|---:|---:|
| First compile | 23.74 s | 79.81 s | 0/2 |
| Unchanged repeat | 7.40 s | 52.57 s | 2/2 |
| Forced --no-cache | 25.99 s | 67.53 s | 0/2 |

All three produced identical handler hashes, guard PASS, 27 ledger cases, 61 ledger checks, 21/32 baseline mock branch directions and a stopped node. These are individual observations with variable concurrent load. Reuse does not eliminate guard checks, scenario execution or node startup.

The targeted handler, performance and project suites passed 14 tests with no skips. The three performance tests also passed from a fresh installed package with a stricter policy fixture. The full repository suite was not repeated this round.

The [release check](references/release-check.md) passed from the extracted candidate. It checked the three CLI installation layouts, fresh setup, offline reuse and a source-only network with a second settlement order. Both shared-state runs rechecked guard and policy. All four nodes stopped. Quality findings remain separate from pipeline success.

# Verification for 1.7.0-rc.22

The [release check](references/release-check.md) passed from a fresh archive on Windows with Ubuntu WSL. Codex, Claude Code and Cursor installations matched all 227 manifest files and launched CLI help. The Codex path ran the full starter trials. GUI skill selection was not tested.

Cold setup took 151 seconds and cached offline replay took 71 seconds on this host with concurrent tests. Both produced matching WASM hashes, 27 ledger cases, 7 rollbacks and 61 ledger checks. Source-only payment discovery took 46 seconds. Each of two runs had two installations, three emitted payments across two generations and three callbacks. All four disposable nodes stopped.

An unchanged invoke_parameter_exact.c from Handy4ndy/XahauHooks101 in an otherwise empty project used the local test policy and automatic inputs. The Cursor CLI path exercised 31 cases including 18 rollbacks with 49 ledger checks. Two lint findings and the absence of authored assertions still require review.

An overnight interruption affected the initial install and regression pass (177 of 182 passed). After the source hint changes all five affected test files including generator coverage were run again. All 34 tests passed including the new numeric trigger and SBUF case. These were separate runs. The clean install was repeated in a fresh directory.

# Verification for 1.7.0-rc.21

The configured regression run passed 181 tests without skips. The four [coverage tests](references/test-coverage.md) also passed from the extracted package after the final probe and reporting refinements. Tests cover both conditional opcodes, nonzero and negative predicates, source byte preservation, receipt accounting, replay with existing state, unsupported input and threshold behavior.

A fresh shared-state installation on Windows with Ubuntu WSL confirmed 27 application transactions and 61 ledger checks. Writer executed 27 times and limit executed 24 times. Measured conditional directions rose from 21/32 to 29/32 with eight additional mock observations. The forwarding trial recorded two emissions and two callbacks across two disposable ledgers. It covered 51/116 directions before and 65/116 after additional probes. Both br_table sites are excluded. All nodes reported STOPPED.

An owner-setting trial intentionally missed a 95 percent threshold. A separate test confirmed a 90 percent threshold fails with 14/18 baseline directions even when extra probes reach 17/18. All 25 saved cases across the three trials replayed on the corresponding original artifacts. Branch measurements are offline evidence only.

# Verification for 1.7.0-rc.20

The configured regression run passed 176 tests without skips. After refining amount selection, restricting idempotence checks to self Invoke and adding a payment reduction test, all five [property tests](references/property-testing.md) passed. A separate mock run with seed 2026 added 36 transactions and completed 68 checks across the extended sequence.

A temporary setting writer stored the wrong prefix for one generated input. Seed 42 exposed it, the reducer took a 22-operation input down to one operation, seed 53 replayed the saved failure, and restoring the correct source passed the regression. A separate payment cap example reduced the root amount to one drop in the mock.

A fresh ZIP trial on Windows with Ubuntu WSL installed the tools and ran shared-state with 27 application transactions including seven expected rollbacks. All 61 ledger assertions passed. The relay example tried four amounts and both sibling orders in the mock, then checked four payments and three callbacks on each of two disposable nodes. Each ledger passed 24 assertions. The forwarding example settled 49999 drops from 999999 on the additional node. A prior second startup had encountered a busy WSL port. The runner now waits briefly for port release after confirmed shutdown. Both sequential node trials reported STOPPED.

# Verification for 1.7.0-rc.19

The configured suite passed 171 tests with zero skips. Seven focused checks passed on the extracted package after the emission-count checks and an additional contract mismatch test were added. [Business invariant tests](references/business-invariants.md) include incorrect fees, changed recipients, invalid input, peer state changes, rollback, record layout and sibling totals.

Windows and Ubuntu WSL standalone trials used fresh disposable accounts. The newly extracted shared-state starter installed the pinned tools, ran 4 project cases plus 11 new probes on the ledger, verified 5 expected rollbacks and passed 35 ledger assertions. The relay starter passed 24 ledger assertions on four payments, including three callbacks. The forwarding starter passed four ledger assertions and suggested a 500 basis point root distribution for review. All three nodes stopped.

The owner-setting trial passed 42 ledger assertions over 18 cases. With no declared policy, a separate copy generated a proposed record layout and retained REVIEW_REQUIRED. When a test policy required prefix 02 and the Hook stored 01 the preflight reported both byte strings and blocked deployment before node startup.

# Verification for 1.7.0-rc.18

The configured regression run passed 164 tests without skips. The extracted package passed four focused discovery tests, including an additional pipeline test that reuses the candidate as a project fixture. A one-attempt search stopped before startup or deployment. An authored network remained byte-identical.

With [automatic discovery](references/network-discovery.md) on Windows and Ubuntu WSL, three projects without tests/network.json passed guard, replay and local ledger checks. All reported matching final state and node shutdown.

| Project | Accounts | Installations | Emitted Payments | Callbacks |
|---|---:|---:|---:|---:|
| Clean relay-source starter | 5 | 2 | 3 | 3 |
| Two-module manifest with distinct emitting handlers | 4 | 2 | 2 | 2 |
| Single forwarding module | 3 | 1 | 1 | 1 |

The clean extraction installed dependencies and downloaded the pinned node in one command. Discovery found sibling payments and a second generation from dynamic parameter reads. The manifest run activated both emitters in one chain. The forwarding run also recorded six separate mock scenarios. These observations establish local execution and replay consistency. Business rules still require independent review.

# Verification for 1.7.0-rc.17

The configured suite passed 161 tests with zero skips. After the Windows readiness and input checks changed, all 11 focused tests passed on the extracted package. [Payment network](references/payment-network.md) checks include changes to installation, parent ID, generation, emitter hash, amount, destination, callbacks, duplicate or missing children and account state.

On Windows with Ubuntu WSL, a clean ZIP extraction installed the compiler, checker, ledger client and pinned node with one relay command. Four disposable accounts and two installations produced ten validated transactions including setup. The parent settled at ledger 10, both siblings at 11 and a grandchild at 12. All three callbacks ran. Each child ID ended at 02 in the correct account namespace.

A separate two-module manifest used five accounts, three installations, twelve transactions, two generations and three callbacks. The three-account example from the guide initially encountered a refused connection before deployment. The supervisor now waits for loopback forwarding from Windows. A fresh run passed with one emitted Payment and one callback. All trials used the local standalone node and reported shutdown.

# Verification for 1.7.0-rc.16

The configured suite reported 152 passes, two failures and zero skips. Two build subprocesses returned null status after exceeding their time budgets. A serial rerun of both affected files passed all 21 tests, including the five nested cases missed on the first run. A clean extraction also built and settled the forwarding starter with the pinned binary.

The [managed ledger runner](references/isolated-ledger.md) exercised three fresh standalone databases on Windows with Ubuntu WSL and xahaud 2026.10.13-release+4119. No public network transaction was submitted.

| Starter | Validated transactions including setup | Observations |
|---|---:|---|
| owner-setting | 11 | Eight generated ledger cases, three expected rollbacks and matching final state |
| shared-state | 7 | Clean tool and node installation, four project cases and one expected rollback |
| auto-forward | 5 | One incoming Payment at ledger 7, one emitted Payment with callback at ledger 8 and matching pending and settled state |

All three nodes reported STOPPED. An injected failure after startup also stopped the owned node. Mock-only expiry and retry cases are excluded from the native counts.

## Verification for 1.7.0-rc.15

The configured run passed 152 of 154 tests with two failures caused by a missing warning in the saved report. After moving the write after warning collection, all four pipeline tests passed on rerun. An installed Codex project passed guard, 16 existing contact tests and 18 generated cases from the project root.

A clean copy in a path with spaces created a minimal project, installed compiler dependencies, built the pinned checker in WSL Ubuntu, passed guard and replayed three generated cases. Repeated owner-setting runs preserved separate evidence with six project cases and eight generated cases. A deliberately altered save outcome failed the pipeline with the file, case name and mismatched field even though generated cases still replayed.

The three-handler template passed six existing and 24 generated cases. The pickup run prepared two independent prerequisites and reported no adjacent sequence. The forwarding starter selected the asynchronous runner and recorded six mock scenarios. All these trials used local artifacts. No deployment or live ledger settlement was performed.

## Verification for 1.7.0-rc.14

The configured suite passed 150/150 with zero skips. All four timeline tests passed again after adding callback fault coverage reporting.

The [timeline runner](references/async-testing.md) exercised parent emission, success, failure, expiry, duplicate callback, callback write failure, retry with stale delivery and an emit fault. Additional WASM tests covered reverse settlement order, a module without cbak, a rejecting callback and a late parent rollback that discarded the earlier emission. The shared Payment fixture now encodes sfAmount under field 393217.

The compiled forwarding artifact matched the saved artifact hash. Three parents and their children matched existing standalone evidence at ledgers 63, 64, 67, 68, 71 and 72. The example test separately checked the six state records and partial Payment amounts and destinations. No fresh ledger submission was made. Expiry, duplicate callbacks and write faults used mock inputs.

## Verification for 1.7.0-rc.13

All 33 focused tests passed with no skips. The generator uses buffer sizes for raw inputs and accepts explicit project identifiers through --params. The integration replay tests supplied their own identifiers and matched the saved results.

## Verification for 1.7.0-rc.12

The configured suite passed 145/145 with no skips, including the project-specific replay tests. Automatic selection and explicit targeting of collect generated identical chain files.

The [pickup example](references/prerequisites.md) passed build and guard for all three handlers. The planner found two independent prerequisites in 25 offline probes. Stock and assignment both contributed a key to the incoming collect transaction. Removing stock or assignment produced rollback 3004 or 3005. An alternate sender on the identical prepared snapshot produced 3007. None of these rejected transactions committed changes.

The order workflow also reached dispatch. A one-probe limit returned NO_SETUP_FOUND without publishing a suite.

## Verification for 1.7.0-rc.11

The configured suite passed 137/137 with zero skips. The additional project-specific sequence test passed separately.

The [workflow example](references/sequences.md) compiled and passed guard for all three handlers. Eleven mock probes discovered request, approve and dispatch. The positive suite replayed successfully. Skipping request or approval caused the expected rollback (2002 or 2003) with no committed changes from the rejected transaction.

## Verification for 1.7.0-rc.10

The configured suite passed 129/129 with zero skips. The [generator](references/generate-chain.md) produced 10 shared-state cases and 24 three-handler cases. All 34 matched isolated xahaud 2026.10.13-release+4119 receipts, including 18 rollbacks. The comparisons covered ordered results, state changes and final snapshots. The three-handler run reused only routing from the example suite. The node was stopped after testing.

The shared-state suite was identical with automatic compilation and reused WASM. Holding the suite fixed while lowering the accepted maximum from 9 to 8 caught the changed result at 9.

## Verification for 1.7.0-rc.9

The configured suite passed 123/123 with zero skips. The [generic framework](references/multi-hook-testing.md) exercised three standalone accounts on a local xahaud 2026.10.13-release+4119 ledger configured like rc.8. The node was stopped after testing. All eleven case traces matched mock execution, observed state changes and final snapshots. The generic suites use teaching modules.

| Suite | Cases | Observations |
|---|---:|---|
| Three handlers | 6 | Two successful shared writes, late and early rejection, directed pass-through, Payment selection and a single-record update across ledgers 12–17. |
| Writer and limit | 4 | Read a pending write, reject level 10 with 44e, preserve level 3 and accept 9 across ledgers 22–25. |
| Separate namespaces | 1 | At ledger 30 the limit handler could not see the pending record and rejected with 44d. Both namespaces remained empty. |

The initial read of an uncreated namespace returned namespaceNotFound. The reader now resolves only that specific response to empty state at the requested ledger. The offline regression tests reject mutations to execution order, installation order, validation, ledger index, receipt count and state. No public network or asynchronous settlement was tested.

Earlier rc.7 and rc.8 build results and the optional [integration case study](references/names-chain.md) are archived together.

## Earlier 1.7.0-rc.6 evidence

The configured suite passed 113 tests with zero skips including version validation and a generated standalone reader. The [contact upgrade](references/contact-upgrade.md) used xahaud 2026.10.13-release+4119, SHA-256 `1c5b2988c88c9a49abb95bc8974289f253167cf0b5121d7412b60b37533d0d2a`, on disposable network 2133900 with HooksUpdate2 configured. The node was stopped after testing.

Both contact modules passed 16 cases each, policy and guard (813 bytes and 1807 instructions each). The v1 SHA-256 matches rc.5. The v2 SHA-256 is `3836d84e50822c2faea2347e01025e2977cb0345809755e7b4634af51f830489`. Eight transactions validated successfully. Snapshots at ledgers 8, 9 and 10 had three unchanged v1 records. Ledger 11 changed Alice only. Slot zero retained its hash and both writers used the same contact namespace. A separate offline check accepted the receipts and rejected a copy with Bob's final state changed to 00. No public network or pending callback behavior was tested.

## Earlier 1.7.0-rc.5 evidence

The configured Windows suite passed 110/110 before adding the final migration case. After adding it, the focused build and contact suites passed 7/7 with no skips. The mock transferred three prior keys to a distinct writer. Only the intended record changed after a successful write. The reader remains version 01 only. This does not establish ledger migration readiness.

The contact-book scaffold generated 13 project files. Separate 154-file installations used Windows Node v26.13.1 with Ubuntu WSL and the Codex directory, then Linux Node v22.16.0 inside Ubuntu WSL and the Claude Code directory. Each built the editable C entry, passed its policy, guard and 16 ordered mock cases. No GUI discovery, independent Linux host, network validation or deployment was tested in these runs.

- Cleaned WASM was 813 bytes with SHA-256 `3570bfa7aa5ddf032a362030bd0b0e8054f0088931d57a67eb111bdbe246b0c9`.
- The fixture SHA-256 was `deec710c4da41318af62a8aeb3053c6f25bd56028cd1901b3a54a1cb2023b0ad`. The pinned checker reported 1807 instructions. The observed maxima for the three guard sites were 1, 21 and 29 visits.
- [Scaffold tests](tests/contact-project.test.mjs) check raw state keys and simulate an incorrect expected snapshot for the final replacement.

## Earlier 1.7.0-rc.4 evidence

The configured Windows Node and Ubuntu WSL suite passed 108 tests with zero skips. In an independently installed project with spaces in its path, the first owner build with setup and a repeat without setup both produced 683 bytes, SHA-256 `a55c8567fa57a6236218cd97af7dc80e589af77742c6aa822304d295c321a1fe`, guard count 740 and six passing assertions on outcome, code and state. A deliberate wrong signer return-code expectation stopped the build. Separate guarded runs passed three contact-book cases (813 bytes, count 1807) and three owner state preservation and replacement cases. These are mock results only.

Linux Node v22.16.0 inside Ubuntu WSL used a separate Linux filesystem, empty npm cache, a checksum-verified Node archive and native g++ without --wsl. The setup and repeat runs both matched the Windows SHA-256, 683 bytes, count 740, policy PASS and six passing cases. No independent Linux machine, Docker or macOS host was exercised in this iteration.

## Earlier 1.7.0-rc.3 evidence

The [issue 1 checklist](PLAN.md#step-1--verify-and-report-issue-1) covers the eight feedback areas. The configured Windows/Ubuntu WSL run passed 107 tests with zero skips, including additional decimal truncation vectors and a loopback installation mismatch. That mismatch produced one SetHook submission and no smoke Invoke. A clean Git checkout uses the LF lock hash.

Fresh project exercise on Windows with Ubuntu WSL. An independent agent installed the rc.2 ZIP under a path containing spaces, created an editable owner-setting project, selected the matching policy and ran six offline tests. The same exercise with the new rc.3 template produced the same 683 bytes and SHA-256 `a55c8567fa57a6236218cd97af7dc80e589af77742c6aa822304d295c321a1fe`, structural PASS, 740 worst-case instructions, guard PASS and six successful cases. The test exercised direct scripts and project installation. Host UI discovery was not evaluated.

Seven separate teaching adaptations addressed the remaining five compiler and two guard failures in the rc.2 compatibility benchmark. All seven passed each of the three checker builds and 24 focused mock assertions across the seven examples. The unchanged upstream result remains 105 compiled and 103 guard passes. The adaptations were not deployed. The two URI examples retain lexical review hints for their do/while(0) transaction macros. See [diagnostics](references/build-diagnostics.md).

## Historical verification for 1.7.0-rc.2

Local checks on 2026-12-18 using the same Windows, WSL, corpus and checker revisions as rc.1 below. No Testnet or Mainnet submissions.

| Profile | Compiled | Passed all three checkers | Mock loaded | Behavioral scenarios |
|---|---:|---:|---:|---:|
| Default pinned headers | 92/110 | 90 | 90 | 11 |
| Optional legacy Payment header | 105/110 | 103 | 103 | 11 |

The default and compatibility builds produced identical bytes for the original 92 successful entries. The optional profile recovered 13 additional builds. The remaining five C errors include a second declaration of amount_xfl in Emit_IOU/invoke_multi_iou_emit.c. The same two Remit_URI entries failed guard validation. Loading alone does not verify execution. The additional scenarios check issued XPN serialization and failure handling in a Remit_IOU example. See [reproduction steps](references/batch-build.md).

The disposable standalone node used the [recorded release binary identity](assets/auto-forward-evidence.json), independently rechecked against the upstream release digest. On network 2133900 with HooksUpdate2 enabled, the three-module chain passed installed hash order, two Invoke executions, state creation and directed Invoke preservation. Four mints at URI lengths 8, 192, 193 and 200 matched owner and bytes. The auto-forward probe verified success, tecDST_TAG_NEEDED and successful owner retry with a distinct child. No native expiry or weak callback-write fault was forced. The disposable node was stopped.

## Historical verification for 1.7.0-rc.1

Local Windows Node 26.13.1 and Ubuntu WSL, 2026-12-18. [Workflow and boundaries](references/batch-build.md). The candidate is unpublished.

- Six bundled modules compiled and passed their own structural policies and the pinned checker. Cleaned sizes in sample order were 171, 683, 813, 2209, 984 and 829 bytes. Earlier hashes for modified examples below belong to older sources.
- On XahauHooks101 revision `6a5b9b688630796c53d327bba47d304ae5ac713e`, 105/110 files raised lexical hints, 92 compiled and the same 90 passed three checker builds. Revisions were `5c05e107c0211dcedb7adcf73dab1f6012747fe7`, `22678ca539b5771a90ee84e7278730dfcfa09ad4` and `b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b`. The two December builds had identical binary SHA-256. WSL g++ emitted upstream format warnings while compiling them.
- Fourteen failures referenced older Payment macros. Four other C files failed compilation. Guard failures were Remit_URI/invoke_multi_uri_remit.c (memcpy import) and Remit_URI/invoke_uri_remit.c (123735 worst-case instructions vs checker limit 65535).
- Of the 90, mock loading rose from 32 to 83. Seven Remit_IOU examples still require float_sto. Nine targeted scenarios passed across sender flags, exact incoming XAH and multi-URI Remit. Other loaded examples have no behavioral claim.
- Reported URI, self-routing, HookHash, HookResult, reservation, parameter and lockfile cases are covered offline. The deployment pipeline test used a loopback ledger. No public ledger, native expiry, native weak-phase fault injection or automatic agent UI discovery was tested.

## Historical verification for 1.6.1

Date: 2026-11-01. These are package verification results, not a live deployment certification. Historical release evidence is retained below with its original scope.

## 1.6.1 guard mock and constant codec fixes — 2026-11-01

- Fixed the two reproducible review findings. Successful mocked `_g` calls now return 1, consistent with the pinned node contract; guard overflow still rolls back with code -16. Codec constants are checked against canonical encoded bytes, accepting equivalent hex case/AccountID representations while rejecting actual value differences and unsafe integer inputs. Regenerate previously generated standalone clients to incorporate the fix.
- Added six dependency-free regression groups covering guard return/boolean-loop execution/overflow, byte and account constants, preserved numeric/string semantics and portable generated clients. Against an isolated copy of pre-fix HEAD, five groups fail and the existing numeric/string semantics group passes; all six pass on the fixed code. A separately compiled C guard-return probe (128-byte production WASM) passed the pinned guard checker at 17 instructions and now accepts with return code 42 in the mock, where it previously rolled back 1001. This is mocked execution plus source-contract comparison, not a new native node run.
- **92/92 Node tests PASS, zero skips**, including the pinned optional explorer decoder, plus package syntax/link validation. The patch does not change Hook C production examples, prebuilt bytes, compiler/checker locks or signing/network restrictions. Version is 1.6.1; no release archive was rebuilt.
- The remaining review observations are verification/design boundaries, not closed defects: linter analysis remains lexical, mocks do not emulate consensus/weak execution, native expiry and native weak callback-write fault injection remain NOT_RUN, and formal independent host evaluations remain as previously recorded. They require separate analysis/native fault instrumentation or external host execution; this patch does not replace those missing checks with a PASS or claim production certification.

## Historical 1.6.0 direct-file/source-only follow-up — 2026-10-27

- Added early Grok/file-and-terminal prompts, concise trigger/load guidance and a source-only fallback for failed/slow dependency setup. User-relayed Grok feedback reports real use, but no versioned session transcript/logs were supplied; independent formal Grok evaluation remains **NOT_RUN**. No agent-specific “friendly” certification is inferred.
- `doctor --source-only` reports SOURCE_TOOLS_READY for the supported Node runtime without subprocesses or optional dependency/native probes. An isolated package copy containing only the three doctor/helper modules, no package manifests/dependencies and an empty PATH passed its CLI test. Compiler status is null/NOT_CHECKED there; full doctor reports observed/missing prerequisites separately from actual build execution.
- Rebuilt original minimal.c with the locked compiler, obtaining the same 171-byte SHA-256 `8edda57b05db46e794d11d0843e87551f5dfe13f00715baf3bb0c6463beb3b17`; the pinned production checker through Ubuntu WSL passed at 30 worst-case instructions. The [prebuilt sample](assets/examples/prebuilt/README.md) includes exact bytes, source/header/lock/compiler provenance and an unmodified producer inspection. It is only the pass-through example; consumer guard execution, node acceptance and deployment remain **NOT_RUN**.
- **86/86 Node tests PASS, zero skips**, including the optional pinned explorer decoder. Four added groups cover source-only readiness/isolation/flag conflicts, artifact/provenance/lock integrity and compiler-free inspection/unsigned preparation with stale evidence rejected. A structure-only consumer inspection reports guard NOT_RUN rather than claiming the producer's check as a new local run. Package syntax/local links, skill frontmatter and whitespace checks passed. Package metadata at that verification baseline was 1.6.0.

## 1.6.0 optional explorer ABI integration — 2026-10-27

- Reviewed XRPLWin's ABI skill at `9e0eed4830535ed6b288820fb6aa116e0fd9844e` and its MIT license. Added original optional schema-export/check orchestration, with the upstream parser/validator kept in a separate checkout and hash-pinned before import. Core dependencies and submission behavior are unchanged; package version is 1.6.0.
- **82/82 Node tests PASS, zero skips** with `XAHAU_ABI_UPSTREAM` pointing at that prepared checkout. Four core export groups plus the optional integration group/nine subgroups cover key/version/BE/amount distinctions, unsupported-layout rejection, exclusive output, actual account decoding, overlaps/uncovered/unused projections, namespace fallback, expected-value checks, short-key/AccountID collisions, snapshot metadata, worker deadline and modified-parser rejection. Without the optional checkout, that integration group reports SKIP rather than downloading dependencies.
- Contact-book export from the existing production artifact binds SHA-256 `c2afadd11f7bcecf2c7088c89bf88a4844e00f87b9460a5f86ca2257e8e8b465` separately from calculated HookHash `D1DB5C6BB5393AB2E311271C635FD861264E98B7302C13288F7D35283E8ABD8E`. Its bare ABI and full manifest passed the pinned upstream local validator. Two explicitly synthetic source-layout vectors and a separately supplied saved mocked-WASM state record each passed coverage with correct decoded values. The latter is a file input, not live state evidence.
- Local reports remain under ignored `build/contact-explorer/` and `build/contact-explorer-manifest/`. No public state dump, node installation/HookHash verification, explorer sign-in, upload or published-page comparison was performed: **NOT_RUN**. Package syntax/local links, skill frontmatter and whitespace checks passed. See [explorer ABI integration](references/explorer-abi.md) for reproducible commands and attribution.

## 1.5.0 combined framework work and test robustness

- The combined 1.4/1.5 feature work passed **68/68 Node tests, zero skips**. Package metadata identifies this combined release as 1.5.0; 1.4.0 was not published separately. See [offline framework](references/offline-framework.md) and [auto-forward](references/auto-forward.md) for commands and boundaries.
- Production contact-book WASM is 762 bytes, SHA-256 `c2afadd11f7bcecf2c7088c89bf88a4844e00f87b9460a5f86ca2257e8e8b465`, checker total 1781. Auto-forward WASM is 2209 bytes, SHA-256 `c556dd67da3a945d533563dc9e6557520ec8907c4a2848f48b4c3cd5fd2eea0c`, checker totals 11090 (hook) and 1008 (callback). Both original artifacts passed their exact import/export policies and the pinned checker through WSL.
- A disposable native standalone node verified emitted Payment success, validated `tecDST_TAG_NEEDED`, correlated callback state changes, and bounded owner retry after clearing the destination requirement. [Saved evidence](assets/auto-forward-evidence.json) identifies the binary/revision and artifact. Native expiry, native weak callback state-write faults and public-network deployment remain **NOT_RUN**; corresponding offline branches do not establish native semantics.
- Following reported VM startup timeouts, the remaining 5/10/20-second CLI subprocess ceilings were raised to 60 seconds. The two affected test files passed **8/8 tests, zero skips** after that change. Request-timeout tests, worker execution bounds and production submission logic were not changed. Package syntax/local links and whitespace checks passed.

## Independent 1.3.0 feedback relayed by the user

The user supplied an agent's report of Claude end-to-end use, 56/56 passing tests in a clean container, and independently rebuilt issuer artifacts with matching SHA-256 and guard PASS. This is user-relayed external evidence, not a second run performed by this package's author; raw evaluator logs and transaction hashes were not supplied here. The evaluator attributed earlier VM-only subprocess failures to timeouts; the robustness change above addresses that reported symptom. Independent Cursor evaluation remains **NOT_RUN**. The historical independent-evaluation row below describes the original 1.1.0 baseline only.

## Cursor feedback and Windows onboarding follow-up

The user subsequently supplied a Cursor assessment reporting successful build/test/guard use on the user's machine and identifying discovery/PowerShell onboarding friction. This is **REPORTED_PARTIAL_USE**, with no independently supplied Cursor version, transcript, commands or artifact hashes. It does not establish slash-menu discovery or a complete Cursor install/submit/readback evaluation; formal Cursor end-to-end evaluation remains **NOT_RUN**. The two inspected personal/project `.cursor/skills/xahau-hooks-dev` paths were absent at this follow-up; no Cursor installation or project rule was created by the author.

The [Windows walkthrough](references/windows-first-hook.md) documents explicit Cursor installation, scoped rule guidance and a local-only PowerShell pipeline. Package syntax/links and its pipeline evidence are checked separately from Cursor behavior. This documentation follow-up does not change signing/submission logic or broaden deployment authorization.

The walkthrough's local pipeline block was executed in Windows PowerShell against the existing installed dependencies and Ubuntu checker: lint/build/guard **PASS**, final `LOCAL_VALIDATION_ONLY`, tests and every wallet/ledger stage **NOT_RUN**. Evidence is retained locally under `build/first-hook-9b91dc4196ca401096ed89a1fcbb44f0/evidence.json`. Cursor cloning/discovery, fresh-machine prerequisite installation, funding and submission were not exercised. Package validation passed for 116 files, 140 local links and 55 JavaScript modules; skill frontmatter validation and `git diff --check` passed.

## 1.3.0 agent workflow fixes — 2026-10-26

This update responds to a second agent's reported operational issues. The seed-algorithm default and Self-Invoke restriction were reproduced against the locked Xahau library. PowerShell encoding guidance distinguishes Windows PowerShell 5.1 from newer versions; no live faucet rate/latency constant is assumed.

- **56/56 Node tests PASS, zero skips** across seven test files. Ten workflow groups add both generated seed families/address mismatch, BOM-marked UTF-16 JSON input and direct UTF-8 output, generic Invoke business-field validation, fee/network/trace rejection, journal-before-submit and unknown-outcome handling, account validation latency, cached local faucet identity/cooldown and no-repeat behavior, stopped pipeline evidence and a complete configured pipeline against a local mock ledger.
- The complete mock pipeline uses disposable test-generated keys, real offline signing and exactly two submissions **to a local WebSocket fixture**, then verifies mocked installed identity, execution and state bytes. It does not submit to a real network or read an existing user seed. The test asserts the public evidence/stdout do not contain the generated seed.
- A separate local-only owner-setting pipeline run completed lint, explicitly selected tool tests, npm compilation and pinned production guard-check through WSL Ubuntu. Artifact remained 632 bytes with SHA-256 `74a3ead81a1d305bcd4fa3832d76e8525b6a73d88841aa954d7d350d86fb6f87`; wallet/install/smoke/readback were NOT_RUN in that real-tool run. Local evidence is generated under `build/agent-workflow-local/` and is not packaged as live deployment evidence.
- Funding tests inject a fake faucet transport. No live faucet request, testnet account provisioning or testnet SetHook/Invoke was performed. Exact current reserve calculation, live provider behavior, real cooldown responses, OS credential permissions and application-specific failure recovery still require controlled project verification.
- Report CLI syntax/local links and skill metadata were validated. The source and installed skill are version 1.3.0. No versioned ZIP was rebuilt.

## Historical 1.2.0 environment and issuer updates — 2026-10-26

- **46/46 Node tests PASS, zero skips** across the six documented test files. The ten new groups cover missing/wrong dependency metadata, command failures versus timeouts, Windows npm entrypoint discovery, per-task readiness, real offline Xahau codec plans, saved receipt/readback failures, local WebSocket ledger pinning/pagination/network mismatch, CLI boundaries, and compiled issuer WASM policy branches with mocked hosts.
- `doctor --wsl Ubuntu --guard build/guard/guard_checker` ran on Windows Node 22.17.0/npm 10.9.2 and observed Ubuntu GCC 13.3.0. No packages were installed by doctor. A cold WSL probe initially timed out; diagnostics now retain TIMED_OUT separately from NOT_FOUND, and the explicit recheck observed the installed compiler. Guard file presence remains NOT_RUN for artifact validation.
- Both original cleaned issuer artifacts passed their dedicated import/export policies and the same pinned production checker/WSL route as the 1.1.0 baseline. Compiler locks/header versions are unchanged. The test-only memory-export variants were used only for mocked probes, never as production guard evidence.

| New example | Cleaned bytes | Artifact SHA-256 | Checker worst-case instructions |
|---|---:|---|---:|
| URIToken issuer mint policy | 735 | `26643349c46eff4939fc18a94b256e1ad3b6198049675708f4ec5c81f3736d10` | 949 |
| Issued TST Payment policy | 984 | `09939b7c7ddedb7fa2f72e03c8f2cfba8319a002e9a7d2d351e433708e2beba5` | 1644 |

The mocked XFL hosts exercise integer sample values and API-error branches; they do not validate the native node's decimal/XFL implementation. WebSocket tests use a local mock server, not testnet. Actual fresh-machine OS installation, Docker build/run, target-node acceptance, issuer SetHook, mint/buy/burn, trust lines, issue/transfer/redemption, stakeholder routing and emitted failure recovery remain **NOT_RUN**. No seed read, transaction signing/submission or release ZIP was performed. New package syntax/links and skill frontmatter were also validated locally.

## Included usability and source-review updates — 2026-10-25

These changes respond to a skill-using agent reporting an actual build -> guard -> install -> register -> read -> resolve workflow. That report is operational feedback relayed by the user, separate from the local regression evidence below; its live transactions have not been independently retrieved.

Verified locally on 2026-10-25, after the 1.1.0 baseline below:

- **36/36 Node tests PASS, zero skips**: existing 29 plus seven regression groups in `tests/usability.test.mjs`. Includes actual npm compilation into missing nested parents and refusal to overwrite existing output, HTTP CLI reads against a local mock RPC, URL-vs-file diagnostics, source lint findings/exit codes, variable UTF-8 state, project contract/trace validation, real offline Xahau codec and submitter rejection boundaries from an unrelated cwd.
- Native `variable-state.test.c`: **PASS** with Ubuntu GCC, strict C11 warnings, AddressSanitizer and UndefinedBehaviorSanitizer. C key and URL byte output matches the JS fixture vectors. This validates a native byte codec, not a guarded production Hook or C UTF-8 validation.
- Skill frontmatter validation: **PASS** via `quick_validate.py` in WSL Ubuntu. Package syntax and local links are checked with `node scripts/validate-package.mjs`.
- Project submitter: **offline and pre-submit rejection tests only**. No seed read, signing, live network request, transaction submission, live register/resolve or failure-recovery trial was performed. Fee/submit/poll stages still require controlled testnet verification after project adaptation.
- Source lint is a lexical heuristic with documented false positives/negatives. It does not close every source-audit obligation and is not a replacement for compiler analysis, manual review or production guard checking.
- The skill-using agent's 1112-instruction/on-chain fee observation is documented as agent-reported evidence, with the fee relationship checked against official documentation. No transaction hash was supplied for independent retrieval.

The 1.2.0 source and installed skill were synchronized at that baseline. No versioned ZIP was rebuilt.

## Historical 1.1.0 baseline — 2026-10-25

| Check | Result | Evidence/boundary |
|---|---|---|
| Skill frontmatter | PASS | Official skill-creator `quick_validate.py`, Ubuntu Python/PyYAML |
| Node behavioral tests | PASS | 29 tests across `tools.test.mjs`, `beginner-tools.test.mjs`, `optional-examples.test.mjs`; optional Xahau dependency installed |
| JavaScript syntax/local Markdown links | PASS | `node scripts/validate-package.mjs`; excludes Git and runtime/build caches |
| Decimal/hex/BE C helper tests | PASS | Ubuntu GCC 13.3.0; strict C11 warnings plus AddressSanitizer/UndefinedBehaviorSanitizer |
| Optional npm installation | PASS | `npm ci --ignore-scripts` with separate toolchain and reference signer locks |
| Minimal example compilation | PASS | 171-byte cleaned WASM; artifact SHA-256 below |
| Owner-setting example compilation | PASS | 632-byte cleaned WASM; artifact SHA-256 below |
| Production guard validation | PASS | Both examples, matching import/export policies; native Linux checker through explicit WSL adapter |
| Xahau transaction codec | PASS | Offline serialization round-trip for SetHook and example Invoke with `xahau@4.2.0` |
| Signer boundaries | PASS | Offline review does not connect; mainnet, stale evidence and missing fee caps are rejected before signing/submission |
| Docker build/run | NOT_RUN | Docker Linux daemon unavailable; Dockerfile is a separate unexecuted recipe |
| Target-node artifact validation | NOT_RUN | No assertion that the pinned checker equals every deployed node's current rules |
| Live install/write/readback | NOT_RUN | No wallet seed read, signing or transaction submission in this task |
| Callback / native weak-phase recovery | NOT_RUN | No complete emitted workflow shipped |
| Independent agent evaluation | NOT_RUN | Not performed; instructions were not behaviorally tested in Claude/Cursor |

## Reproducible artifact evidence

Compiler reference: `hooks-compiler@0.2.0`, headers from `@xahau/hooks-cli@3.0.0`, Node 22.17.0. Exact dependencies are in `assets/toolchain/package-lock.json`. Each build also records source/header hashes and compiler metadata. No force-inlining patch was applied.

Checker source: `Xahau/xahaud` revision `5c05e107c0211dcedb7adcf73dab1f6012747fe7`; input checksums in `assets/toolchain/guard-sources.json`. Built with Ubuntu GCC 13.3.0. Both commands exited zero with the explicit success marker:

| Example | Cleaned bytes | Artifact SHA-256 | Checker worst-case instructions |
|---|---:|---|---:|
| minimal | 171 | `8edda57b05db46e794d11d0843e87551f5dfe13f00715baf3bb0c6463beb3b17` | 30 |
| owner-setting | 632 | `74a3ead81a1d305bcd4fa3832d76e8525b6a73d88841aa954d7d350d86fb6f87` | 714 |

Artifact SHA-256 is not ledger HookHash. This evidence does not establish callback behavior, application failure recovery, reserve sufficiency or live acceptance by a different node revision.

## Test scope

Core tests cover exact-length binary decoding, layout overlap/gaps, uint64 precision, wrong/missing network ID, validated-ledger pagination, duplicates/malformed state, timeout/page cap, trace interpretation, artifact policy and checker evidence. Beginner tests add active-high SetHook masking, directional field constraints, unsigned first-install/setting shape, stale evidence, WSL paths, mainnet read permission and exact dependency locks. Optional tests exercise the real Xahau codec and invoke the signer only in offline/pre-submit rejection paths.

The earlier 1.0.0 baseline had 16 Node tests and native helper coverage; production example compilation was not performed then. The 1.1.0 additions close the reproducible npm build/guard gap while leaving network stages explicitly unverified. No release ZIP was rebuilt automatically.
