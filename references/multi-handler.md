# Build an ordered set of handlers

Use this path when a project has one C entry per handler, flat shared headers, explicit names and a reviewed policy for each module. Check the project build first. Use its own pipeline for generated headers, custom preprocessor definitions, multiple C translation units, nested includes, private headers alongside handlers or different compiler flags. For independent C paths, use [batch builds](batch-build.md).

## Try a new project

Run the first two commands from the skill checkout. Use Node 20.12+ and the [checker prerequisites](environment-setup.md). On Linux or inside WSL omit `--wsl Ubuntu`. Replace the installed path for Claude Code or Cursor.

```sh
node scripts/init-project.mjs --template multi-handler --name three-hooks --out ../three-hooks
node scripts/install-skill.mjs --agent codex --project ../three-hooks
cd ../three-hooks
node .agents/skills/xahau-hooks-dev/scripts/build-hook.mjs --example minimal --setup --wsl Ubuntu --out hook/build/setup
node .agents/skills/xahau-hooks-dev/scripts/build-handlers.mjs --source hook/src --manifest hook/config/handlers.json --policies hook/config/policies --wsl Ubuntu --out hook/build/first
node .agents/skills/xahau-hooks-dev/scripts/review-handlers.mjs --batch hook/build/first/handlers.json --out hook/build/review.json
```

The three entries are independent build targets. They have different Invoke contracts. Before composing any chain, design routing and test that each handler passes unrelated operations. Manifest order alone grants no deployment authority.

## Preview and rebuild

In the sample, edit owner.h under hook/src. Use the last real build as the reference for both commands. Each output must be new.

```sh
node .agents/skills/xahau-hooks-dev/scripts/build-handlers.mjs --source hook/src --manifest hook/config/handlers.json --policies hook/config/policies --previous hook/build/first/handlers.json --plan --out hook/build/preview
node .agents/skills/xahau-hooks-dev/scripts/build-handlers.mjs --source hook/src --manifest hook/config/handlers.json --policies hook/config/policies --previous hook/build/first/handlers.json --wsl Ubuntu --out hook/build/second
node .agents/skills/xahau-hooks-dev/scripts/review-handlers.mjs --batch hook/build/second/handlers.json --previous hook/build/first/handlers.json --out hook/build/review-02.json
```

Expect owner-setting and contact-book to rebuild. Minimal depends on common.h only. A change to common.h reaches all three. A plan needs the installed compiler to fingerprint inputs. It executes no compiler or checker. A plan has no reusable artifacts. For a full rebuild omit --previous.

## Apply to an existing project

1. Read the ordered JSON array of names, for example `["issuance","set-address","admin"]`. A name maps to `hook/src/handlers/NAME.c` and `POLICY_DIR/NAME.json`. Leave unlisted files alone. The builder walks literal header includes recursively under hook/src. It conservatively includes conditional branches even when they are inactive. Review computed, nested or missing headers in the project pipeline.
2. Supply explicit policies with maxBytes and allowed and required imports and exports, using the [sample policy](../assets/minimal-artifact-policy.json) format. If there is no policy, keep the missing-policy failure visible. An older module can establish a comparison baseline. Never approve new imports automatically from a candidate binary.
3. Use `--inline-helpers` only to rehearse the reviewed XahauName-style compiler configuration. It verifies the hooks-compiler 0.2.0 core digest and applies the helper-inlining pass to a disposable copy. A fresh process isolates each compilation. This local approximation does not certify byte equivalence with a project's Docker build. Preserve the project's canonical build for release.
4. Use only trusted local build reports with --previous. The key tracks source and header content, the compiler mode, Node version, compiler assets, lockfile, wrapper and SDK headers. Changed or missing WASM triggers compilation. Policy and guard run again even on reused bytes. Policy changes alone do not require recompilation. Use a fresh full build after any untracked toolchain change.
5. Review each named directory. The staged src directory contains project source, so keep outputs private. Inspect artifact/build.json, artifact/hook.cleaned.wasm, lint.json, policy.json, guard.json and evidence.json. A failing handler returns a nonzero batch status while independent handlers continue. --compile-only omits guard and leaves review blocked. A missing prerequisite can stop the entire run.
6. Report changed hashes separately from compiled names. A comment can trigger compilation with no byte change. Use the review command to see removed handlers, manifest order changes, stage failures and shared lint locations. CHECKED covers artifact checks only. Manually inspect lint findings and test state, routing and handler interactions separately. No command here signs or submits a transaction.

## Example from XahauName

The tested local manifest selected ten handlers. It excluded auction.c. The local issuance source needed auction-config.h in addition to common.h. The older staging script copied only common.h. Inspect the actual checkout before deciding which headers are required. With the conditional paths included, auction-rules.h reached both issuance and admin. A prior binary comparison flagged a new otxn_id import in authorization. Trace it to the call site and have the interface change reviewed before updating any release policy.
