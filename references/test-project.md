# Unified Hook Testing Pipeline

For compiler failures add `--repair` to the same command. [Automatic Compatibility Repair](build-diagnostics.md#automatic-compatibility-repair) can retry once for a single Hook or an ordered handler manifest. If agent-summary.json contains a repair field, report the original failure and the candidate status separately. A passing candidate still needs review.

See [agent options](agent-mode.md) for --dry-run, --source-only, --agent-report and the agent-summary.json schema.

[Coverage and quality reports](test-coverage.md) are automatic after build. Add --coverage-budget 0 to disable extra mock probes, or --min-branch-coverage N for an explicit baseline threshold.

[Property-based testing](property-testing.md) runs by default with --ledger. Set --runs 0 to disable new variations, or pass --seed and --runs without --ledger for mock-only exploration.

[Business invariant checks](business-invariants.md) use protocol/invariants.json when present. Ledger runs include independent fee and balance checks for supported application transactions.

From the skill directory, point the runner at an existing project.

```sh
node scripts/test-project.mjs --project ../my-project
```

To start without any files, choose a new directory. This one command creates a working example, builds the WASM, checks guard and runs the tests.

```sh
node scripts/test-project.mjs --new owner-setting --project ../my-first-hook
```

On the next run omit --new. A project with the skill installed locally can use `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs` from the project root. Other agents can locate the script relative to SKILL.md. An agent can run the command for you.

For an explicitly requested [standalone deployment and test](isolated-ledger.md), add --ledger. This separate stage starts and stops a disposable node after local checks. Eligible emitters without a network fixture use [automatic network discovery](network-discovery.md). Use --new relay-source to try it.

## Faster repeats and recovery

Use the same command after editing. Add --summary to keep the human summary on stderr and omit the full JSON on stdout. Both modes save report.json and summary.txt. A nonzero exit still requires attention. Look at nextSteps and the failed stage first. Omit --new when retrying an existing starter and choose a fresh --out if you supplied one.

The skill stores one compiler result per project and source or handler in build/compile-cache inside the skill folder. The key covers C and header contents, entry name, compiler fingerprint, runtime and helper mode. HIT reuses WASM. MISS and CHANGED compile from source. An INVALID entry is rebuilt. UNCACHED indicates a storage problem. Use --no-cache to bypass reads and writes, including on an untrusted cache or to verify a release. Checksums detect accidental corruption. Treat this directory as trusted local build data and keep it out of version control.

Lint, policy, guard when requested, mocks and isolated deployments run again. Each ledger starts fresh. The runner never reuses a previous test verdict. Inspect artifacts[].cache and performance in report.json. Each stages[].elapsedMs measures the interval since the previous stage finished, including intervening setup. The first interval includes starter creation. totalMs ends before writing the final reports. Compare the same project, options and machine load. Ledger startup and tests can dominate even with all cache hits.

## First run

Use Node 20.12 or newer, npm and g++ with C++17 support. On Windows install g++ inside Ubuntu on WSL. The runner uses the recorded distribution or Ubuntu by default. Set --wsl DISTRO for another distribution. Run only one initial setup per writable skill installation.

Missing compiler dependencies are installed from the skill lockfile with npm ci and scripts disabled. Missing guard tools are built from pinned, checksum-verified sources. First setup needs network access. The runner never installs system packages or executes project npm scripts. The default mode performs no signing, funding or submission.

- Use --offline after setup to prevent downloads. Missing dependencies are reported.
- Use --compile-only to request build and mock tests without guard. This mode reports COMPILED_AND_TESTED and guard NOT_RUN on success.
- If guard setup fails, compilation and mock tests can still run. The default command exits unsuccessfully until guard is available. Review [environment setup](environment-setup.md) for recovery.

## What runs

| Detected input | Action |
|---|---|
| hook/config/handlers.json | Build the ordered list using hook/src/handlers/NAME.c, shared headers and hook/config/policies/NAME.json. Missing policies block the batch. |
| Single source | Look for hook/src/hook.c, src/hook.c or hook.c in order. A unique C file directly in those three directories also works. Apply protocol/policy.json when present. For property or ledger tests without one, apply the [local test policy](../assets/local-test-policy.json) and mark LOCAL_TEST_DEFAULT. This fixed 16 KiB allowlist covers common Hook functions. Unsupported imports fail the build. Review the project contract before adding your own policy. No policy file is written into the project. |
| tests/*.json | Replay recognized mock cases, chain suites and asynchronous suites before generation. Plain mock cases are for a single module. An async recipe without expected results is recorded separately. |
| Single synchronous module | Try source-derived parameters and routes and replay observed outcomes, return codes and state. |
| Multiple synchronous modules | [Generate cases](generate-chain.md). When local state reads and writes are present, try [prerequisite setup](prerequisites.md) and [ordered sequences](sequences.md) independently. |
| WASM imports emit | Use [async testing](async-testing.md) with a supplied recipe or suite. Otherwise try a single emitter and an inferred Invoke or incoming Payment. Existing synchronous tests still run. |

Start with --new minimal, owner-setting, contact-book, shared-state, multi-handler, workflow, pickup, auto-forward or [relay](payment-network.md). Use a fresh directory for each starter. The pickup example has independent prerequisites. The workflow example has sequential ones.

## Read the result

The command prints progress and a summary on stderr and JSON on stdout. Open summary.txt in the displayed hook/build/test-* directory, then inspect report.json and individual stage logs. Use --out NEW_DIR to choose a fresh location. Runs preserve prior evidence and never replace project tests. Outputs may contain source code, test identities and state. Keep them private.

- PASS means selected checks completed. OBSERVED cases reproduce the current code. Review business rules independently. Preserve approved tests in tests/ and keep them fixed across builds.
- Project case totals count authored or previously saved assertions. Generated totals count main cases and async scenarios. Controls and callbacks are reported separately. Reached module counts indicate execution, not branch coverage.
- NO_SETUP_FOUND and NO_SEQUENCE_FOUND describe bounded searches. An independent setup can succeed even when no adjacent chain exists. Exhausted budgets, a missing requested prerequisite or unreached modules cause INCOMPLETE.
- FAIL or INCOMPLETE returns a nonzero exit status. A failed project assertion stays failed even if all generated observations replay. Inspect the named file and case in the summary. Guard, policy, lint and native settlement have separate statuses.

## Adapt an existing project

Use the project's canonical build for composed sources, custom SDKs or unsupported headers. Use --inline-helpers only for a reviewed batch configuration. Explicit routing in tests/routing.json takes priority over a chain suite's hooks. Without routing the generator estimates activation and assumes one namespace. For setup and sequence searches supply tests/context.json or an initial state in tests/chain.json.

Use --params key=hex to seed transaction inputs. Use --target NAME for a specific prerequisite consumer. Tune --max-cases (default 32), --depth (3) and --budget (64). For a single Hook or emitter, --hook-params key=hex overrides inferred 20-byte installation values. Check the ABI before trusting any inferred input. Use --payment DROPS for incoming async Payment or --retry-params key=hex for a reviewed owner retry. Multiple emitters, special child fields and custom outcomes require tests/async-input.json or a frozen tests/async.json. No asynchronous settlement is inferred from a parent accept.
