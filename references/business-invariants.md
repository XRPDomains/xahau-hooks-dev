# Automatic business invariant testing

From the skill directory, run one command with the [standalone prerequisites](isolated-ledger.md).

```sh
node scripts/test-project.mjs --new shared-state --project ../first-rules --ledger
```

The starter includes a contract, two handlers and four original cases. The writer stores a versioned record and the next handler limits its final byte to nine. The pipeline adds eleven boundary probes. [Seeded exploration](property-testing.md) adds twelve more transactions by default in ledger mode. In particular, setting nine succeeds, setting ten rolls back and the previous value must survive. A different account attempts a directed Invoke. Both directed routes must leave state unchanged.

For an existing project use `node scripts/test-project.mjs --project ../my-project --ledger`. From its root with the Codex skill installed, use `node .agents/skills/xahau-hooks-dev/scripts/test-project.mjs --ledger`. Omit --ledger for project tests and declared mock checks. No wallet is needed.

## How to read a result

- In ledger mode, the runner checks each application transaction's AccountRoot balance deltas using integer drops. A successful native Payment debits amount plus fee and credits the destination. Invoke and rejected payments charge only the fee. No other account may have a nonzero balance delta. Funding and installation are verified separately by the ledger probe.
- Synchronous cases compare complete account namespace snapshots before and after a rollback. Payment networks compare the emission count for each transaction to its settled children. The network runner independently checks parent links, callback execution and final state.
- A project can supply protocol/invariants.json. The runner checks the declared policy during mock replay before starting a node and again against validated ledger evidence. A failure exits nonzero. A ledger invariant failure can occur after successful deployment and shutdown. See invariants-mock.json, invariants-ledger.json and report.json in the run directory.
- DECLARED_CHECKS_PASS covers only the declared rules and executed inputs. MOCK_ONLY means requested ledger checks have not completed. REVIEW_REQUIRED means business rules remain unconfirmed, even when ledger checks pass. OBSERVED indicates that no assertions ran in that phase.
- Without a policy, a self Invoke writing one record that ends in one fixed-width input can suggest a write contract. A unique final-byte limit in the source provides a boundary hint. The runner tries the probes before proposing the rule and records conflicting observations. An explicit tests/ledger.json takes precedence over this inference. A payment tree can suggest an exact root ratio if it is representable in basis points. These proposals are saved only as invariants.candidate.json in the evidence directory. One observed ratio cannot distinguish a flat amount from a proportional one. Check additional amounts and the business contract before adopting any proposal.

## Write contract

Choose one contract type per project. For the two-handler starter, protocol/invariants.json contains the following rule.

```json
{
  "version": 1,
  "write": {
    "handler": "writer",
    "parameter": "setting",
    "bytes": 8,
    "prefix": "01",
    "key": "0000000000000000000000000000000000000000000000000000000000000001",
    "maxLastByte": 9
  }
}
```

Use main for a single source. The handler selects the installed namespace. A valid self Invoke must store prefix followed by the exact input bytes at the given 32-byte key. Only this key may change. The optional prefix defaults to empty. Width is 1–255 bytes, with a total record size up to 256 bytes. The optional maximum applies to the final unsigned byte only. Missing, wrong-width or over-limit inputs must roll back. Incoming and outgoing directed Invoke may accept or reject but cannot change state.

Probes append to the selected synchronous suite in the run directory. They cover zero, both sides of the maximum where representable, omission, wrong lengths, peer and outgoing routes, repeated writes and restoration to zero. The local ledger accepts at most 100 cases. This model is for a single operation with a fixed record layout. Different operations, roles and multi-key state transitions need project-specific expectations.

## Payment contract

For a [payment tree](payment-network.md) with an expected five percent distribution from the root, an example is

```json
{
  "version": 1,
  "payments": {
    "rootBps": 500,
    "maxBps": 10000,
    "maxChildren": 2,
    "maxDepth": 2,
    "requireCallback": true
  }
}
```

Use only the fields justified by the contract. rootBps requires the sum of direct child amounts to equal the root amount multiplied by the rate and rounded down to whole drops. maxBps limits the sum of direct children independently for every parent. Rates range from 0 to 10000 basis points. Fees are separate. maxChildren ranges from 0 to 32, maxDepth from 0 to 8. The root is generation zero. requireCallback requires at least one child and exactly one callback per child. The relay starter uses the cap, depth, count and callback rules without a fixed ratio.

These payment rules operate on [discovered](network-discovery.md) or declared successful native Payment trees. Issued assets, external funding, delayed recovery and arbitrary transaction types require separate tests. Never infer mainnet readiness from a standalone run.
