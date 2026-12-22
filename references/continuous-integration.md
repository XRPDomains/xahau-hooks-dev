# Linux checks and release evidence

The Linux verification workflow runs on pull requests and pushes to main. The source job uses Node 22.16.0 and runs the following command on Ubuntu without installing optional npm packages.

```sh
node --test --test-reporter=tap tests/*.mjs
```

Inspect the TAP artifact for skipped cases. A green source job cannot establish compiler, guard or ledger behavior. On pull requests, the source job compares the merge result with its first parent. Changes to scripts/, assets/ (including toolchain), tests/, .github/, package-files.txt or .gitattributes enable the ledger job. Deletions and moves out of those paths count. A missing base fails the check. Documentation-only PRs and pushes to main run source only. Nightly at 03:23 UTC and on manual dispatch, ledger, container and pin checks run. The container job builds the repository Dockerfile and runs the online and offline owner-setting trials with a read-only checkout. Manual dispatch also runs the installed regression suite and the pinned example corpus.

* The ledger job installs pinned tools through the normal shared-state starter and verifies two handlers, guard, local installation, the pinned node digest, accepted and reverted cases, final state, invariant checks and node shutdown. It retains only the named reports for 14 days. Review coverage and any missing paths separately.
* The pin job checks the latest upstream stable release tag against the pinned date and build number. A newer or unrecognized tag produces a workflow warning. The release lookup uses the read-only workflow token in this step only. Local checks work without a token. A failed API request fails the job. Neither changes the pin.

To reproduce the ledger gate from the skill directory, choose fresh sibling directories.

```sh
node scripts/test-project.mjs --new shared-state --project ../demo --ledger --out ../evidence --summary
node scripts/check-ledger-run.mjs ../evidence/report.json
```

The second command checks the Linux run on the same Linux host. WSL results must be identified as WSL. Only a completed hosted job establishes a GitHub-hosted runner result. Use the [archive check](release-check.md) separately before publishing.

Manual dispatch runs the installed suite with fresh standalone receipts and checks shutdown recovery. It builds a two-emitter batch, installs the pinned explorer decoder and builds the public ten-handler example at a fixed revision. The fixture script lives in `.github/prepare-fixtures.sh` in the repository checkout. It requires GitHub and npm access. It keeps the integration inputs outside the skill archive. A missing fixture or any skipped test fails this job. Review regression.tap separately from the dependency-free source suite, which still permits skips.

The separate [110-example check](batch-build.md#run-the-110-example-compatibility-check) runs on manual dispatch and on PRs changing the corpus fixtures, compatibility or Guard repair rules, batch builder, corpus checker or standalone runner. The automatic comparison combines unchanged passing entries with freshly checked candidates. The two Guard repairs also run through test-project, eight mock boundary checks and a separate standalone ledger. See automatic.json, guard-projects.json, guard-cases.json and guard-ledger.json. The full reviewed 110-entry ledger run remains a separate baseline. Its job uses an independent Ubuntu runner and uploads comparison and execution reports for 14 days.

## Review the node pin

Review warnings weekly and before each release. Compare upstream release notes and amendment changes with the features in scripts/standalone.py. Check replay compatibility, transaction metadata, guard behavior and the download asset name. Verify the binary checksum against trusted release evidence before updating scripts/standalone.mjs. Test the proposed change in a branch on Linux and Windows with WSL. Run the ledger gate, the relay example and recovery fixtures. Record versions, hashes, amendments and limitations. Keep the previous pin if results diverge until reviewed.

## Compare agent responses

Run `node scripts/eval-contracts.mjs --extended` to print 15 prompts. Omit `--extended` on both commands for the historical three-contract comparison. Send the selected prompts together to a fresh agent with the candidate SKILL.md and no answer key. Save a JSON object keyed by the prompt IDs, each value the agent's flat JSON answer. Run `node scripts/eval-contracts.mjs --extended --answers responses.json`. The exit status is nonzero when required fields are missing or differ. Scores cover routing, authority, layout, failure behavior and allowed effects. Extended checks include ambiguous requirements, rollback, missing tools, isolated ledger evidence and review permissions. The scorer ignores extra fields. Review contradictions and code separately.

Record agent, model, skill commit, prompt IDs, raw outputs and field scores. Compare the same prompts before and after changes. Unit tests use hand-authored answers to check the scorer. In a repository checkout, CI requires Codex, Antigravity and Claude Code records. The workflow summary shows scenario and field scores. CI checks all three rows against the README, which also supplies the website table.

```sh
node .github/evals/check-record.mjs
node scripts/eval-contracts.mjs --extended --answers .github/evals/codex-answers.json
```

The first command detects changes to the skill, prompts or answers. The second scores the recorded answers against current expectations. This replay does not call a model or measure variation between runs. A version-only bump in the skill metadata is allowed. The checker restores the recorded version before comparing the original digest. When instructions or prompts change, repeat the blind exercise and preserve the raw JSON in .github/evals/codex-answers.json. Update record.json with the agent, source commit, method, skillVersion and inputs from `node .github/evals/check-record.mjs --inputs` and SHA-256 of the trimmed UTF-8 answer with LF line endings. Review the new answers and scores before merging. Do not refresh hashes alone.

Before every stable release, collect a fresh blind run even if only the version changed. CI warns on a version-only mismatch and fails on changed guidance, mismatched digests or failed contract checks. For a working tree record the base commit and exact SKILL.md Git blob as `skillBlob`.

To update a required run or add Cursor or Grok, use the same blind procedure in that client. Save both `claude-code-record.json` and `claude-code-answers.json` or the corresponding `cursor-`, `antigravity-` or `grok-` pair in `.github/evals/`. Use the same record fields as Codex with the actual agent and method. Both files are required for each recorded agent. The two optional clients can be absent. The 1.7.7 Claude Code response included seven additional null fields across the first three answers. These were retained and excluded from the required-field scores.

## Trace a pipeline run

Start with `execute()` in scripts/test-project.mjs. The following modules live under scripts/.

| Module | Review here |
| --- | --- |
| pipeline-runtime.mjs | Process logs, stage state and shared run context |
| pipeline-build.mjs | Source discovery, compiler setup, guard and build |
| pipeline-mock.mjs | Fixtures, network scenarios and generated cases |
| pipeline-ledger.mjs | Property runs, invariants and isolated ledger execution |
| pipeline-report.mjs | Coverage, final status and evidence output |

## Restricted networks

For a previously prepared host, keep its trusted skill installation and dependencies, supply the pinned binary via --xahaud FILE if needed and run --offline --ledger --dry-run before an offline rehearsal. The preview checks presence. Actual execution verifies the binary. See [sandbox options](agent-mode.md) for a clean host. A portable air-gapped distribution would also need host-specific Node, npm dependencies, headers, guard and binary provenance, license review and verification without a network. The standard archive does not contain those runtimes.
