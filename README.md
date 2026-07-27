# solana-tools

Standalone command-line tools for working with Solana.

Each tool is a single file, runs directly with `node`, and is documented on its own
page in [`docs/`](docs/). This file is the index.

## Install

```bash
npm install
```

Node 18 or newer.

## Tools

### Naming & identity

Resolving on-chain name services to wallet addresses and back.

| Tool | What it does | Docs |
|---|---|---|
| `tools/resolve-domains.cjs` | Resolve a list of ANS domains (`.skr`, `.abc`, `.bonk`, ...) to their owning wallet addresses | [docs/resolve-domains.md](docs/resolve-domains.md) |

<!--
### Wallets & balances
### Tokens & NFTs
### Transactions
Add new categories here as tools are added.
-->

## Layout

```
solana-tools/
├── tools/     one file per tool, runnable with node
│   └── _template.cjs   starting point for a new tool
├── docs/      one page per tool, named after the tool
├── data/      your local input files — git-ignored, never committed
├── CLAUDE.md  rules every tool follows
├── LICENSE    MIT
└── package.json
```

## Conventions

Every tool behaves the same way, so knowing one is knowing all of them.

**Running.** `node tools/<tool>.cjs <input-file>`, or `npm run <tool> -- <input-file>`.

**Input and output.** A tool reads one input file and prints a table plus a summary
line to stdout. Results are never written back to disk.

**Input files** hold one entry per line. Blank lines and lines starting with `#` are
ignored, and duplicate entries are dropped.

**`data/` is git-ignored.** Domain and wallet lists are holder data and stay on your
machine. Put your input files there; nothing in that directory is committed.

**RPC.** Every tool that touches the chain reads two environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `RPC_URL` | `https://api.mainnet-beta.solana.com` | RPC endpoint |
| `DELAY_MS` | `250` | Delay between calls |

The public RPC is rate-limited. Use a dedicated endpoint for large inputs:

```bash
RPC_URL="https://mainnet.helius-rpc.com/?api-key=..." DELAY_MS=50 \
  node tools/<tool>.cjs data/<input>.txt
```

**Resilience.** Transient RPC failures get up to 3 attempts (2 retries) with
increasing backoff. A single bad entry is recorded and the run continues.

**Exit codes.** `1` if any entry was malformed or errored, `0` otherwise. An empty
result — "not found", "skipped" — is an answer, not a failure. Tools are safe to drop
into a CI job or pipeline.

**CommonJS.** These are scripts, not a package: nothing here is published or imported
elsewhere, so there is no ESM API to maintain, and `require()` loads every Solana
package cleanly — including those whose ESM builds Node cannot resolve.

## Adding a new tool

Start from [`tools/_template.cjs`](tools/_template.cjs), which implements the
conventions above.

1. `cp tools/_template.cjs tools/<name>.cjs` and fill it in.
2. Write `docs/<name>.md` covering usage, input format, environment variables,
   behavior, and caveats.
3. Add a row to the table above, under the right category.
4. Add an npm script to `package.json` so it runs as `npm run <name>`.
5. Run it against real data.

[`CLAUDE.md`](CLAUDE.md) holds the full rules.

## License

MIT — see [LICENSE](LICENSE).
