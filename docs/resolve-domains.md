# resolve-domains

Resolves a list of ANS domains (`.skr`, `.abc`, `.bonk`, ...) to the wallet addresses
that own them.

- **Script:** [`tools/resolve-domains.cjs`](../tools/resolve-domains.cjs)
- **Category:** Naming & identity
- **Input:** a text file you create, e.g. `data/my-domains.txt`
  ([`data/`](../data/) is git-ignored — see [Privacy](#privacy))

## Usage

```bash
npm run resolve-domains -- data/my-domains.txt

# or
node tools/resolve-domains.cjs data/my-domains.txt
```

Output, with placeholder data:

```
RPC: https://api.mainnet-beta.solana.com
Domains: 4

DOMAIN      WALLET
----------  --------------------------------------------
alice.skr   1111111111111111111111111111111111111111111
bob.skr     2222222222222222222222222222222222222222222
carol.skr   NOT FOUND (unregistered)
not-a-name  INVALID (expected name.tld)

Resolved 2/4 | not found: 1 | invalid: 1 | skipped: 0 | errors: 0
```

## Input format

One domain per line. Blank lines and lines starting with `#` are ignored. Lookups are
case-insensitive, so `Alice.SKR` resolves; duplicates are dropped case-insensitively
and reported as `Duplicates ignored: N`.

```
# my list
alice.skr
bob.skr
```

Each entry is exactly `name.tld`. Subdomains are not supported: the underlying library
would read `foo.bar.skr` as `foo` under the TLD `.bar`, so such entries are rejected as
`INVALID` rather than returning a wrong answer.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `RPC_URL` | `https://api.mainnet-beta.solana.com` | RPC endpoint. Use a dedicated RPC (Helius/QuickNode) for long lists — the public one is rate-limited. |
| `DELAY_MS` | `250` | Delay between queries. With a dedicated RPC, `50` is comfortable. A non-numeric or negative value warns and falls back to the default. |

```bash
RPC_URL="https://mainnet.helius-rpc.com/?api-key=..." DELAY_MS=50 \
  node tools/resolve-domains.cjs data/my-domains.txt
```

## Behavior

Every entry lands in exactly one bucket:

| Result | Meaning | Fails the run? |
|---|---|---|
| wallet address | Resolved | no |
| `NOT FOUND (unregistered)` | The domain is not registered | no |
| `SKIPPED (.sol is SNS, not ANS)` | `.sol` belongs to a different name service | no |
| `INVALID (expected name.tld)` | Malformed entry; no RPC call is made | **yes** |
| `ERROR: <message>` | The lookup failed | **yes** |

Transient RPC failures (`429`, timeout, `fetch failed`, `ECONNRESET`, ...) get up to
3 attempts (2 retries) with increasing backoff; other failures are not retried. A bad
entry is recorded and the run continues to the end. The exit code is `1` when any
entry was `INVALID` or `ERROR`, otherwise `0`. An empty input file prints a notice and
exits `0`.

## Privacy

`data/` is git-ignored by design. A list of domains, and the wallets behind them, is a
holder list; publishing one is a different act from the fact that each lookup is
individually public on-chain. Input files stay local.

## Why `@onsol/tldparser` rather than the SNS SDK

`.skr` is a TLD operated by **AllDomains (ANS — Alternative Name Service)**, issued for
the Solana Mobile Seeker. It is a different on-chain program from SNS (Bonfida), which
serves only `.sol`. The SNS SDK cannot resolve `.skr`: it reads `alice.skr` as the
subdomain `alice` under the parent domain `skr.sol`, which does not exist.

To support `.sol` as well, route by TLD — `.sol` to the SNS SDK
(`@bonfida/spl-name-service` or `@solana-name-service/sns-sdk-kit`), everything else to
`@onsol/tldparser`.

### The pinned version

`@onsol/tldparser` is pinned to an exact version. Its `getOwnerFromDomainTld` does not
return `null` for an unregistered domain — it throws while dereferencing the missing
account. This tool recognizes that case by matching the error message, so a patch
release that reworded the error would turn every unregistered domain back into a hard
failure. Re-test the `NOT FOUND` path whenever the version is bumped.

## Using the output for payouts

The returned address is the NFT domain owner at query time. A domain can be sold or
transferred at any moment, so re-resolve immediately before sending funds rather than
working from a cached list.

## Other ANS TLDs

Nothing here is specific to `.skr`. Any TLD managed by AllDomains (`.abc`, `.bonk`,
`.poor`, ...) works — put it in the input file.
