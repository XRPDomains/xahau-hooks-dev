# Install and build from a project

Use Node 20+ and npm. From the skill checkout run `node scripts/install-skill.mjs --project "<existing project>" --agent codex`. This copies the files listed in `package-files.txt` only. Maintain that list when adding runtime files, docs or tests. Never copy an existing node_modules, build directory, local configuration or wallet. Installation is exclusive. For an existing installation inspect the version and local edits before choosing an update strategy.

| Agent | Builder relative to project root |
|---|---|
| Codex | `.agents/skills/xahau-hooks-dev/scripts/build-hook.mjs` |
| Claude Code (`--agent claude`) | `.claude/skills/xahau-hooks-dev/scripts/build-hook.mjs` |
| Cursor (`--agent cursor`) | `.cursor/skills/xahau-hooks-dev/scripts/build-hook.mjs` |
| Direct-file agent | Absolute path to `scripts/build-hook.mjs` beside this skill's SKILL.md |

Refresh discovery if needed. An agent with file access can read the installed SKILL.md directly. An example request is “Build my hook/src/hook.c using this skill. Show compiler and guard results. Keep everything local.”

## Choose the build

1. Inspect project instructions, build scripts, pinned headers and handler manifest. Preserve custom source generation, compiler flags and project limits. For a new empty project, start with `--example minimal`. For an editable state-writing example use `node scripts/init-project.mjs --out ../new-hook --name new-hook --template owner-setting` with `protocol/policy.json` and `tests/owner.json`. For the minimal pass-through use `node scripts/init-project.mjs --out ../new-hook --name new-hook` from the skill directory with a fresh destination.
2. Run the installed builder from the project root. On Windows use Windows Node with `--wsl Ubuntu` for g++ and the checker. Select the installed distribution explicitly. Linux or WSL Node uses native g++ without that flag. See [setup](environment-setup.md) for missing tools.
3. First use `--setup` to run npm ci in the skill's toolchain and build the pinned checker. This refreshes the compiler dependencies and checker, requires downloads and leaves the project's own package files alone. Omit it for reuse. To supply a trusted checker instead use `--guard PATH` and verify its origin separately. To compile without g++, use `--compile-only` and omit checker flags.
4. Use one entry per run. The builder includes the C entry and adjacent .h files, with pinned SDK headers. It does not link multiple translation units. For custom source add `--policy path/to/reviewed-policy.json` if available. Without one, structure is NOT_CONFIGURED. Bundled examples select their own policy. List them with `--help`.
5. Read the JSON result and the fresh output folder under build/ or `--out NEW_DIRECTORY`. Report lint separately even if the checker passed. A compiler error stops artifact inspection. On failure keep the logs and choose a fresh output after correction. No live action belongs in this workflow.

| Evidence | Meaning |
|---|---|
| lint.json | Heuristic findings for the entry file, without expanding headers |
| artifact/build.json | Compiler versions, source and header hashes, sizes and lock hash |
| artifact/hook.cleaned.wasm and .wasm.hex | Final local artifact and its hex representation |
| inspection.json | Imports, exports, policy result and raw checker output when run |
| evidence.json | Combined result, artifact hash, sizes and checker execution counts when available |

## Build and test the same bytes

From the owner-setting project root run the following command with Windows Node. Remove `--wsl Ubuntu` on native Linux. Add `--setup` once if required.

```sh
node .agents/skills/xahau-hooks-dev/scripts/build-hook.mjs --source hook/src/hook.c --policy protocol/policy.json --cases tests/owner.json --wsl Ubuntu --out hook/build/owner-01
```

Read the mock status, failed case names and fixture SHA-256 in evidence.json. The builder compares the original module hash in mock.json to the compiler record. A changed input or a failed assertion stops the command. For a runtime error inspect mock.log. Without cases the mock is NOT_RUN. A compile-only run can exercise mocks but leaves guard NOT_RUN.

### Review and rehearse a change

1. Match the [operation and source](build-contracts.md) to the trigger, caller, parameter length, key and state version. Read lint findings, imports and guard counts. A lint pass alone cannot establish correctness.
2. For each mismatch record file and function, triggering fixture, observed effect, expected result, correction and rerun evidence. For example, wrong signer must return 1002 (hex 03ea) from the sender comparison and preserve state. An unrelated rollback is a failed regression.
3. For compatible owner updates repeat the command with `--cases .agents/skills/xahau-hooks-dev/assets/owner-upgrade.mock.json` and a fresh output. The [fixture](../assets/owner-upgrade.mock.json) starts with a previous version-1 value and a second key. Directed Invoke and failed writes must preserve both. Successful replacement must change only the intended record.
4. Compare both mock reports and artifact hashes. This simulation has no account inventory or migration. For a real upgrade record handler order, namespace, pending operations and validated state, then follow the [isolated upgrade review](deployment.md). Leave node validation and deployment NOT_RUN until independently proven.

## Lessons from real builds

- **XahauName**. The [project build](https://github.com/XRPDomains/XahauName/blob/main/scripts/build-hooks.mjs) composes handler inputs with shared headers. Identify the active manifest before choosing handlers. Keep a separate output, hash and checker log per handler. A shared header change requires rebuilding its dependents. The auction work split settlement into Admin to fit the tested configuration. Before splitting, inspect repeated inlining, guard site reuse and the final instruction totals. Preserve handler order, state access and authorization across any split. Never generalize one project's slot count or byte limit.
- **XahauHooks101**. [Issue 1](https://github.com/XRPDomains/xahau-hooks-dev/issues/1) reports 92 builds and 90 guard passes from 110 unchanged examples. Keep compile and guard diagnostics independent of lint. For older Payment macros compare the source with the exact headers listed in build.json. Resolve header compatibility before changing transaction construction. Keep compiler errors separate from guard rejection and unsupported mock imports. Do not silence warnings or replace missing macros with empty definitions.
- **Reproducibility**. Compare the checked-out lockfile with the LF digest in [provenance](../assets/examples/prebuilt/minimal.provenance.json). The earlier CRLF producer digest is retained separately. Compare the final WASM bytes independently. A different compiler or checker revision needs its own evidence. See [build and resource budgets](build.md) for diagnosing a rejected artifact.
