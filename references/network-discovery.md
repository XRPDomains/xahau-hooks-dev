# Automatic network scenario discovery

For a new disposable example run the following command from the skill directory. See [standalone requirements](isolated-ledger.md) for Linux and Windows setup.

```sh
node scripts/test-project.mjs --new relay-source --project ../first-network --ledger
```

This creates the relay source and build policy without a network fixture. The runner discovers account parameters and payments from the compiled Hook, tries placing a second installation on a recipient, then checks the selected tree on the temporary ledger. Expect one root payment, two siblings, one grandchild and three callbacks. The exact recipient aliases are disposable. The relay template without the -source suffix has an authored network for comparison.

For an existing project, omit --new. From the project root with the skill installed for Codex run `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --ledger`. From the skill directory run `node scripts/test-project.mjs --project ../my-project --ledger`.

## Selection and evidence

- An existing tests/network.json selects the [declared network](payment-network.md). It remains unchanged. Ledger fixtures, async suites, custom multi-handler routing, context and retry inputs have separate runners. Synchronous projects retain their usual pipeline.
- With --ledger, the runner looks for an emit import plus a Payment trigger in source, or prepare with no recognized transaction type. Use --discover-network to request discovery explicitly when the trigger is hidden by helpers. Use that flag without --ledger to build and explore locally without starting a node. Explicit discovery rejects conflicting fixtures.
- The runner inspects the C source, ordered handler manifest and WASM imports. It tries an incoming payment, then source-derived parameter examples. When WASM requests a missing 20-byte parameter it can bind a new disposable account to that installation or to the root payment. This is a hypothesis. The entire plan must replay with actual addresses before funding.
- During exploration prepare returns the partial bytes to track which payment is passed to emit. Discovery accepts only unchanged 34-byte partials containing native Payment, Amount and Destination to a known alias. Each new binding or payment triggers a fresh simulation. Only accepted executions contribute children. The ordinary simulator then replays the complete tree with discovery disabled.
- The search tries recipients as possible hosts for remaining handlers and can reuse emitters. It favors distinct active emitters, then depth, then payment count. Every handler must run. A handler that executes can still emit zero children. Check activeEmitters in network-discovery.json.
- The output directory contains network.candidate.json in reusable project format, network.json with synthetic trace and state, and network-discovery.json with search limits, reasons for rejected attempts and coverage. Short final values keyed by a child hash can become candidate state assertions. The runner never writes generated expectations to tests/. Inspect ledger/comparison.json and ledger/receipts.json separately for actual installation, callback and settlement evidence.
- OBSERVED records behavior. A successful replay can reproduce a business logic mistake. Review recipients, routing, amounts and final state against the contract before adopting the candidate as tests/network.json. Do not promote a candidate automatically.

## Bounds and diagnostics

The default root payment is 1000000 drops. Use --payment for 1–9999999 drops. Use --params key=hex for root transaction data and --hook-params key=hex for common deployment parameters. Explicit inputs stay fixed. Leave address parameters unbound for disposable routing.

The default --depth is 2 (1–8) and --budget is 40 attempts (1–128). The [network limits](payment-network.md) still apply. Discovery searches one successful tree from fresh state. It does not infer authorization, expiry, retries, issued assets, arbitrary binary serialization, funded external addresses or prerequisites outside that tree. If no complete replay fits, deployment is blocked. Inspect network-discovery.json, adjust the input or supply a reviewed network. Never present an exhausted search as proof that no route exists.
