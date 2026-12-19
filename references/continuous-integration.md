# Linux checks and release evidence

The Linux verification workflow runs on pull requests and pushes to main. The source job uses Node 22.16.0 and runs the following command on Ubuntu without installing optional npm packages.

```sh
node --test --test-reporter=tap tests/*.mjs
```

Inspect the TAP artifact for skipped cases. A green source job cannot establish compiler, guard or ledger behavior. Nightly at 03:23 UTC and on manual dispatch, two additional jobs run independently.

* The ledger job installs pinned tools through the normal shared-state starter and verifies two handlers, guard, local installation, the pinned node digest, accepted and reverted cases, final state, invariant checks and node shutdown. It retains only the named reports for 14 days. Review coverage and any missing paths separately.
* The pin job checks the latest upstream stable release tag against the pinned date and build number. A newer or unrecognized tag produces a workflow warning. A failed API request fails the job. Neither changes the pin.

To reproduce the ledger gate from the skill directory, choose fresh sibling directories.

```sh
node scripts/test-project.mjs --new shared-state --project ../demo --ledger --out ../evidence --summary
node scripts/check-ledger-run.mjs ../evidence/report.json
```

The second command checks the Linux run on the same Linux host. WSL results must be identified as WSL. Only a completed hosted job establishes a GitHub-hosted runner result. Use the [archive check](release-check.md) separately before publishing.

## Review the node pin

Review warnings weekly and before each release. Compare upstream release notes and amendment changes with the features in scripts/standalone.py. Check replay compatibility, transaction metadata, guard behavior and the download asset name. Verify the binary checksum against trusted release evidence before updating scripts/standalone.mjs. Test the proposed change in a branch on Linux and Windows with WSL. Run the ledger gate, the relay example and recovery fixtures. Record versions, hashes, amendments and limitations. Keep the previous pin if results diverge until reviewed.

## Compare agent responses

Run `node scripts/eval-contracts.mjs` to print three operation prompts. Send each prompt to a fresh agent with the candidate SKILL.md and no answer key. Save a JSON object keyed by the prompt IDs, each value the agent's flat JSON answer. Run `node scripts/eval-contracts.mjs --answers responses.json`. The exit status is nonzero when required fields are missing or differ. Scores cover routing, authority, layout, failure behavior and allowed effects. The scorer ignores extra fields. Review contradictions and code separately.

Record agent, model, skill commit, prompt IDs, raw outputs and field scores. Compare the same prompts before and after changes. The CI tests use hand-authored answers to check the scorer. They do not measure live agent quality.

## Restricted networks

For a previously prepared host, keep its trusted skill installation and dependencies, supply the pinned binary via --xahaud FILE if needed and run --offline --ledger --dry-run before an offline rehearsal. The preview checks presence. Actual execution verifies the binary. See [sandbox options](agent-mode.md) for a clean host. A portable air-gapped distribution would also need host-specific Node, npm dependencies, headers, guard and binary provenance, license review and verification without a network. The standard archive does not contain those runtimes.
