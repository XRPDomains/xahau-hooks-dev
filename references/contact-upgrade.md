# Replace one contact writer on a disposable ledger

Use this rehearsal for an unchanged contact layout with two accepted version bytes. For incompatible fields, lengths, keys or meanings, write separate decoders and define an explicit migration. The new writer changes the version byte on the next owner write. Untouched records retain their original bytes. This example never deletes a namespace.

## Local build

From the skill directory, with Node 20+ and the [compiler prerequisites](agent-build.md), choose a new output. Omit `--wsl Ubuntu` on Linux. Omit `--setup` when reusing a verified installation.

```sh
node scripts/build-contact-upgrade.mjs --out build/contacts-01 --setup --wsl Ubuntu
node scripts/generate-client.mjs --schema build/contacts-01/v2.json --out build/contacts-01/reader.mjs
```

Inspect minimal, v1 and v2 evidence.json files. Both contact writers must pass guard, policy and 16 ordered mock cases. The generator copies the teaching C source and changes only the initial version byte of the new record. It stops if the source marker changes. It never patches a project file.

In v2.json the contact layout declares `"readVersions": [1, 2]`. The first field must be a uint8 named version with a constant included in that list. New records use the constant 2. Unknown versions, incorrect lengths and attempts to encode version 1 fail. Omitting readVersions keeps the original constant check. Interface schemaVersion remains 1. Deploy compatible readers before any new writer. Preserve them during recovery because the old reader cannot decode records already updated.

## Optional isolated rehearsal

Use only a fresh [standalone configuration](auto-forward.md) with HooksUpdate2 enabled, loopback port 18275, NetworkID 2133900 and the documented node binary. This command signs disposable transactions and advances the isolated ledger. Keep this separate from ordinary builds. Never substitute a public endpoint. Run the probe once per fresh network and use new evidence paths.

```sh
npm ci --prefix assets/examples/deploy --ignore-scripts --no-audit --no-fund
node assets/examples/deploy/probe-auto-forward-local.mjs --upgrade-dir build/contacts-01 --out build/contacts-01/receipts.json
```

On a partial run inspect the last recorded transaction hash and ledger before taking any action. Stop the disposable node after collecting evidence.

## Offline review

```sh
node scripts/check-contact-upgrade.mjs --dir build/contacts-01 --evidence build/contacts-01/receipts.json --out build/contacts-01/review.json
```

The review compares local artifacts, transaction metadata and four snapshots. It assumes one ledger close per submission on the dedicated node. It does not authenticate a remote ledger or verify signatures. Any mismatch exits nonzero.

| Stage | Expected result |
|---|---|
| before | Minimal in slot 0 and the v1 writer in slot 1. Alice, Bob and Carol have version 01. |
| installed | Slot 0 unchanged, slot 1 replaced with override, same contact namespace. No state change. |
| directed | Both expected handlers execute. No contact changes. |
| updated | Only Alice changes to version 02. Bob and Carol remain readable as version 01. |

An unexpected neighbor change requires comparing the actual state key, namespace and prior receipt. Stop if the handler order, activation, return code or state differs. This rehearsal covers self-Invoke and directed routing. It provides no callback, pending payment, rollback-to-old-reader or public deployment evidence.
