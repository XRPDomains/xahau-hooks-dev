# Diagnose a C or WASM build

Read the per-entry evidence.json, the compiler log under artifact/ and the guard log under inspection.json or guard.json. The optional diagnostics array extracts locations and hints from known messages. Missing diagnostics do not change a failed status. Compiler paths such as /src/example.c are virtual. Match them to the selected source or header by filename and recorded digest.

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
