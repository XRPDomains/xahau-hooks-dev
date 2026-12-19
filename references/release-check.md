# Verify a release archive

From a clean extracted package without installed dependencies or local edits on a [supported host](isolated-ledger.md), use a fresh sibling directory. This maintainer check downloads dependencies and starts isolated nodes. Run it alone while the local ledger ports are free.

```sh
node scripts/release-check.mjs --out ../release-trial
```

The runner compares the archive to package-files.txt, rejects duplicates and local build data, checks the README and skill versions, then fingerprints the sorted file names and contents. It checks the original folder again after the trial. The content fingerprint in release.json covers unpacked files. Use the separate ZIP checksum to verify a download.

The runner checks package links and JavaScript syntax. It compares every manifest file with its project-local installation for Codex, Claude Code and Cursor and starts each CLI with --help. This checks paths and bytes. GUI discovery remains unverified.

The Codex path then runs a two-handler project from a directory containing a space. A second run with --offline checks cached setup, fresh evidence paths, compiler cache hits for all handlers, repeated policy and guard checks, identical WASM hashes, baseline branch counts and ledger case counts. A source-only relay starter runs with --new, --ledger and --summary. The runner reads its saved report and checks shutdown in summary.txt. This exercises automatic network discovery and a second settlement order. Each node must stop with matching final state. The check requires measured branches, handler execution and guard success.

Inspect release.json in the chosen directory for timings, outcomes and evidence paths. Timings include setup on first use. A nonzero exit needs investigation. A passing trial can still contain quality REVIEW items. Check coverage.md and run the repository regression suite separately before publishing. No publication is performed.
