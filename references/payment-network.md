# Multi-account and multi-emission testing

From the skill directory with [standalone prerequisites](isolated-ledger.md), choose a new directory and run one command.

```sh
node scripts/test-project.mjs --new relay --project ../my-relay --ledger
```

The starter writes a C Hook, policy and tests/network.json. It creates four disposable accounts and installs the same module with different parameters on two of them. The fixed amounts are for a local exercise only.

```text
payer ── 1000000 drops ──> splitter
                            ├── 100 ──> relay ── 25 ──> recipient
                            └──  50 ─────────────────> recipient
```

The two siblings can settle in either order. Each emitting installation stores 01 against the child ID, then its callback writes 02. Three final-state assertions check the settled values. Expect four payment cases, three emitted children, two generations and three callbacks. Funding and SetHook bring the original transaction count to ten. [Seeded exploration](property-testing.md) checks a second amount on another disposable ledger by default.

## Existing projects

Run `node scripts/test-project.mjs --project ../my-relay --ledger` to repeat. From the project root with the skill installed for Codex, use `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --ledger`. Omit --ledger for local WASM simulation. Each run gets a fresh evidence directory.

When a project has no network plan, try [automatic discovery](network-discovery.md) first. The agent can also prepare tests/network.json from its contract and handler manifest. Confirm the intended recipients, amounts and state transitions with the project owner if unknown. Do not infer authorization or monetary rules from an observed execution. A simple example for a single forwarding module with one parameter follows.

```json
{
  "version": 1,
  "accounts": {
    "customer": [],
    "shop": [{"name": "main", "params": {"savings": "$reserve"}}],
    "reserve": []
  },
  "payments": [
    {"from": "customer", "to": "shop", "amount": "1000000"},
    {"parent": 0, "via": "main", "from": "shop", "to": "reserve", "amount": "50000"}
  ]
}
```

- Use 2–8 account aliases. Each array gives installation order. Use main for a single source or names from hook/config/handlers.json for a batch. Modules can be reused on different accounts. A single account needs distinct hashes. Every built handler and each installation must execute.
- Each installation may specify a 32-byte hex namespace. By default the one-based handler index is padded to 32 bytes. Use the same namespace for shared state on one account. Identical namespaces on different accounts remain independent.
- Installation params and optional first-payment params map UTF-8 keys to hex bytes or $alias values. The runner binds aliases to the disposable 20-byte IDs. Put all inputs in this plan. It takes precedence over automatic generation. Keep tests/ledger.json in a separate run. Other recognized project tests still have to pass.
- Payment zero is signed once. Declare each child after its zero-based parent, with via naming the emitter on from. For one emitter list siblings in emit call order. Children with identical parent, emitter, sender, destination and amount are ambiguous and rejected. Amounts are decimal strings of 1–9999999 drops.
- Optional expectState entries have account, handler, value and either key (32-byte hex) or payment (index whose transaction hash is the key). A null value requires absence. Example for the relay starter is `{"account":"relay","handler":"main","payment":3,"value":"02"}`.

## Evidence and limits

The simulator runs before deployment and again against the fresh account IDs. The probe checks installation and collects validated descendants by parent hash, sending account, HookHash, destination, amount and generation. After shutdown the pipeline rechecks the receipt journal, replays WASM in ledger and transaction order with the real IDs, checks execution order, codes, callback flags and emission counts, and compares every installed namespace on each account. A matching simulation alone cannot establish business correctness.

Read ledger/network.json for inputs, ledger/receipts.json for the signed transaction journal, validated payments and final snapshots, and ledger/comparison.json for the replay and installation hashes. These files contain project data. No private keys are required to review them.

This mode covers one successful native Payment tree per disposable ledger, up to 32 children, eight generations and 16 ledger closes. It models Payment handlers on the sender and destination and the emitting module's callback. It does not model arbitrary host APIs, fee calculation, expiry, retries, issued assets or rejected children. Unsupported behavior or missing receipts fail the run. Use [timeline tests](async-testing.md) for synthetic failure cases.
