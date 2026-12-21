# Diagnose a C or WASM build

Read the per-entry evidence.json, the compiler log under artifact/ and the guard log under inspection.json or guard.json. The optional diagnostics array extracts locations and hints from known messages. Missing diagnostics do not change a failed status. Compiler paths such as /src/example.c are virtual. Match them to the selected source or header by filename and recorded digest.

## Automatic Compatibility Repair

Run `node scripts/test-project.mjs --project DIR --repair --agent-report`. Add `--ledger` for the disposable ledger or `--dry-run` to preview. Guard is required. Source-only and compile-only modes reject this option. Successful initial builds follow the ordinary pipeline.

After a failed build the planner matches compiler locations to the selected C file and checks the source digest. It can insert a missing semicolon after a standalone guard or trace, correct a one-edit trace macro typo, or reuse an initialized integer with the same type for a narrow set of repeated declarations. Check units, scope and intended values manually. Recognized legacy Payment calls can use the SHA-256 pinned macro.h for affected entries only. Offline runs require a verified cache. A project macro.h is never replaced.

The original build stays under build/. A single uncached retry uses repair/src and repair/build with the same manifest, policies and project tests. A single Hook without a policy gets the bundled local test policy on retry. Review repair.json for original diagnostics, line edits, source hashes and header provenance. Only the copy is exercised after retry. An optional ledger run uses the candidate WASM.

### Review before deployment

Every generated candidate carries **generated repair — review the diff** in `agent-summary.json`. Open the path in the `repair.diff` field (`repair/review.diff` under Evidence). Minus lines show the old code and plus lines show the proposed code or added dependency. Compare state writes, return codes and emitted bytes against your own examples. Keep the diff private if the source is private.

A candidate is for local tests only. The bundled SetHook preparation and testnet example reject marked evidence. Apply only approved edits to your project, then build and test again without `--repair`. Use the new build and inspection for deployment. The labels live in the evidence and repair directory. A detached WASM file alone cannot prove its source history.

- **REVIEW_REQUIRED** means no retry could safely proceed. Resolve unsupported imports, instruction limits, ambiguous code or missing inputs manually.
- **FAILED_CANDIDATE** means a retry or later check failed or remained incomplete. Inspect repair-build.log and report.json.
- **VERIFIED_CANDIDATE** means Guard and the requested pipeline passed on the copy. Review the changes and test business boundaries before adopting them. Re-run without --repair on your edited project. Generated expectations alone cannot establish business correctness.

## Guard-aware repair

The same `--repair` option can act on a real Guard rejection for a generated memcpy import or a reported count above the instruction limit. It never increases a checker limit or grants an import. The project policy still applies. If the sole policy rejection is env.memcpy, inspection also collects Guard evidence. Other policy errors need separate review.

- **fixed-byte-copy** expands one simple forward loop of 2–64 bytes between local byte arrays of sufficient declared size. A volatile destination prevents the compiler from synthesizing another memcpy. Check the returned bytes and any state writes.
- **bounded-vl-output** handles a specific MintURIToken serializer with a 256-byte state prefix and fixed appends. It reads directly into the transaction buffer, computes the suffix size, uses one or two length bytes for both fees and emission, and rejects a URI over 256 bytes. This changes invalid and long-input handling. Test configuration and payment separately at lengths 192, 193, 256 and 257. Check the number, contents and ownership of emitted tokens.

The recognizer matches a narrow C layout. Different syntax, dynamic lengths, aliases or custom serializers may need manual work. A candidate is a proposal, not a proof of equivalence. Check each entry's originalCounts when available and guardRepair.verifiedCounts, wasmSha256 and review in repair.json. The checker may reject an import before reporting an original count.

For emitting projects supply a reviewed protocol/policy.json covering the APIs actually used, and tests/async-input.json or a replay suite with the required setup. A payment before configuration can roll back without creating any children. Do not schedule settlement of a nonexistent child. The bundled local policy does not cover every emitter.

## Diagnostic guide

| Symptom | Action | Verification |
|---|---|---|
| missing-semicolon | Inspect the statement and preceding macro invocation. | Rebuild the same entry and review the next compiler diagnostic. |
| redefinition | Inspect both declarations. Use different names for different units or assets. | For payment limits compare exact drops and test one drop below, at and above the threshold. Avoid binary floating point. |
| undeclared-name | Compare with pinned header declarations. A misspelling such as TRAVCEVAR should be TRACEVAR only when a numeric trace is intended. | Verify the result and confirm accepted imports. |
| legacy-payment | Check the [Payment header profile](batch-build.md#optional-payment-compatibility) before changing source. | Record the header digest and validate serialized fields in a separate fixture. |
| unsupported-import | For memcpy or memset inspect compiler-generated copies, including loops. Prefer a bounded read directly into the final output. | Check the cleaned import list and run the real checker again. |
| instruction-budget | Compare observed and limit from the selected checker. Move repeated setup or copies outside loops. | Prove maximum visits, including the terminating check, before adjusting any guard. Do not edit checker limits. |

## Examples from the seven isolated adaptations

For an issued sfAmount, provide all 49 bytes to float_sto and require a 49-byte result. When a legacy macro expects only the 48-byte payload, pass a pointer to byte one of the allocated buffer. Preserve the field header inside the allocated region.

For sequential URI Remit, read PREFIX directly into the final transaction buffer. Check the stored lengths of COUNT, TOTAL and MINT, then bound the six-digit sequence and the number of emissions. Account for a two-byte VL when the prefix plus suffix exceeds 192 bytes. Rewrite only the sequence digits per item. Test 181- and 182-byte prefixes with the eleven-byte suffix, the maximum prefix and a failed second emit. The teaching adaptation rolls back the entire parent on an immediate enqueue error. Later child failures still need separate confirmation and reconciliation.

The isolated examples were modified outside the upstream corpus. Do not overwrite user files, automatically replace macros or apply an example's policy to another application. Keep baseline and modified results separate.
