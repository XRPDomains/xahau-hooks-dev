# Choose a Hook contract before building

Identify the target node revision and enabled amendments. The native links below refer to xahaud b58cdc9 for comparison. The [guard pin](../assets/toolchain/guard-sources.json) identifies a separate checker. Inspect the project's headers and artifact/build.json for compiler inputs. Do not infer runtime amendments from a checker pass. For a different node follow each linked function in that revision and rerun the boundary case.

| Native entry | Decision in this project | Failure or boundary to reproduce |
|---|---|---|
| [otxn_field](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp#L1601) | [Owner](../assets/examples/owner-setting.c) requires Destination absent and 20 equal sender bytes. A directed Invoke passes through. | [Wrong signer and destination](../assets/owner-setting.mock.json) must preserve the previous record. |
| [otxn_param](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp#L1682) | The owner contract selects exactly eight bytes. [URI](../assets/examples/uritoken-issuer.c) instead consumes a serialized field with a length prefix. | Reject 7 and 9 setting bytes. Verify [192 and 193 byte URI boundaries](../tests/issuer-examples.test.mjs). |
| [float_set](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp#L1054) and [float_int](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp#L1469) | Match the target exponent amendment. Keep XFL and integer units separate. Check errors before interpreting a value. | [Truncation and overflow cases](../tests/issue-one.test.mjs) exercise the mock against selected vectors. |
| [slot_subfield](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp#L2465) | Read AccountRoot flags as an integer in an explicit slot. | Exercise both clear and high-bit flags in [corpus probes](../scripts/check-corpus.mjs). |
| [etxn_reserve](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp#L1001) and [emit](https://github.com/Xahau/xahaud/blob/b58cdc9d7a35f04f0a68e3b85ec7ddf90db6274b/src/xrpld/app/hook/detail/HookAPI.cpp#L538) | Reserve once. Track each child separately. Emission success leaves settlement pending. | [Repeated reserve and quota](../tests/issue-one.test.mjs), [partial Remit and recovery](batch-build.md#worked-remit-example-and-recovery). |

## Example selection

All six entries use the packaged headers and an individual policy selected by the exact example name. Run `node scripts/build-hook.mjs --example NAME --out build/NAME` with the [host setup](agent-build.md). See the [recorded runs](../VERIFICATION.md) before claiming evidence. A fresh build alone verifies no transaction behavior.

| Example | Level and trigger | Additional evidence and limit |
|---|---|---|
| [minimal](../assets/examples/minimal.c) | First build, accepts any routed transaction | [Prebuilt identity](../tests/prebuilt.test.mjs) only covers the recorded artifact. |
| [owner-setting](../assets/examples/owner-setting.c) | Beginner, self Invoke | Add `--cases assets/owner-setting.mock.json` for a stateful sequence. |
| [contact-book](../assets/examples/contact-book.c) | Intermediate, Invoke | Add `--cases assets/contact-book.mock.json`. Check namespace and key ownership separately. |
| [issued-token-issuer](../assets/examples/issued-token-issuer.c) | Intermediate, Payment | [Issuer tests](../tests/issuer-examples.test.mjs) depend on explicit currency and issuer rules. |
| [uritoken-issuer](../assets/examples/uritoken-issuer.c) | Intermediate, URITokenMint | [Chain probe](../assets/examples/deploy/probe-chain.mjs) requires a separate isolated ledger. |
| [auto-forward](../assets/examples/auto-forward.c) | Advanced, Payment, recovery Invoke and callback | [Recovery evidence](auto-forward.md) leaves native expiry and callback write faults open. |
