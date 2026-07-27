# solana-tools — Agent Guide

The standard for everything in this repo. Follow it exactly.

## What this repo is

A collection of standalone command-line scripts for working with Solana.

It is not a library. Nothing here is published or imported by another project —
`package.json` is `"private": true` and exposes no entry point. Every file is run
directly with `node`. There is no build step, no bundler, no TypeScript: clone,
`npm install`, run.

Scripts are CommonJS (`require`, `.cjs`). With no consumers there is no ESM API to
maintain, and `require()` loads every Solana package cleanly, including those whose
ESM builds Node cannot resolve.

## Language

Everything in this repo is written in English — code, comments, docs, README, commit
messages, console output.

## Layout

```
solana-tools/
├── CLAUDE.md          this file
├── README.md          index: install, tool catalog by category, conventions
├── LICENSE            MIT
├── package.json       one npm script per tool
├── tools/
│   ├── _template.cjs  copy this to start a new tool
│   └── <name>.cjs     one file per tool
├── docs/
│   └── <name>.md      one page per tool, same basename as the script
└── data/              git-ignored — local input files only
    └── .gitkeep
```

Tools live in `tools/` and nowhere else. Every tool has a `docs/<name>.md`.

## Adding a new tool

1. **Copy the template**: `cp tools/_template.cjs tools/<name>.cjs`, then fill it in.
2. **Write `docs/<name>.md`** with these sections, in this order:
   Usage · Input format · Environment variables · Behavior · Caveats.
   Link back to the script. Every example uses fake placeholder data.
3. **Register it in `README.md`** — add a row to the table under the right category
   heading, creating a new heading if none fits.
4. **Add an npm script** in `package.json` so it runs as `npm run <name> -- <args>`.
5. **Run it against real data.** A tool that has never been executed is not finished.

All five steps are part of the work. A tool is not done until every one is complete.

## How a tool behaves

| Rule | Detail |
|---|---|
| Input from a file | Take the input path as `process.argv[2]`. Print a usage line and exit `1` if missing. An unreadable file produces one clear message, never a stack trace. |
| Ignore noise lines | Skip blank lines and lines starting with `#`. Drop duplicate entries case-insensitively and report how many were dropped. |
| Validate before spending an RPC call | Reject malformed entries as `INVALID (expected ...)`. Never hand an entry to a library that would silently interpret it as something else — a wrong answer is worse than an error. |
| Output to stdout | Print a readable table plus a one-line summary. Compute column widths with `reduce`; spreading a large list into `Math.max(...)` overflows the stack. Results are never written to disk unless producing a file is the tool's purpose. |
| `RPC_URL` env var | Default `https://api.mainnet-beta.solana.com`. Every tool that touches the chain honors it. |
| `DELAY_MS` env var | Default `250`, throttling calls against the rate-limited public RPC. A non-numeric or negative value warns and falls back to the default rather than silently disabling the throttle. |
| Retry transient errors | `429` / timeout / `fetch failed` / `ECONNRESET` get 3 attempts total (1 initial + 2 retries) with increasing backoff. Logic errors are not retried. Documentation counts attempts, not retries. |
| Distinguish empty from broken | A missing record is a result, not a failure. Where a library throws instead of returning empty, detect it and report `NOT FOUND` — and confirm that path actually fires. |
| Exit codes | `1` if any entry was malformed or errored, `0` otherwise. `NOT FOUND` and `SKIPPED` are answers and do not fail the run. These scripts run in pipelines. |
| No secrets in code | RPC URLs carrying API keys come from the environment. `.env` is never committed. |
| Keep going on failure | A bad entry is recorded and the run continues. Error text is read as `String(err?.message ?? err)`, so a non-`Error` rejection cannot throw a second time. |
| Fail loudly at the top | `main()` is wrapped in a `.catch()` that prints one line and exits `1`. No unhandled rejections. |

## Data files

Input lives in `data/`, never inline in a script.

`data/` is git-ignored (`data/*` except `.gitkeep`) because domain and wallet lists
are holder data. That ignore rule stays, and input files are never committed.

The same applies to documentation: example output in `docs/` and `README.md` uses
obviously fake placeholders (`alice.skr`, `1111...1111`). A real resolved address
never appears in this repo. Each lookup being individually public on-chain does not
make a curated list public.

## Dependencies

Prefer what is already here over adding a package.

Pin exactly — no `^` — whenever a tool depends on undocumented behavior of a package,
such as parsing an error message to tell "not found" from a real failure. A patch
release can reword that string and break the tool silently. Record the dependency in
the tool's doc and re-test that path when bumping the version.

`package-lock.json` is committed. This is an application, not a library, and the lock
is the reproducibility guarantee.

## Documentation

`README.md` is an index. Shared conventions live there once and per-tool detail never
leaks into it. `docs/<name>.md` holds everything specific to one tool.

A tool's flags, environment variables, and behavior are described exactly as the code
implements them; documentation drifting from the script is a defect, and both change
together.

Where a non-obvious choice was made — picking one SDK over another, pinning a version
— the reasoning belongs in the tool's doc so the dead end is not explored twice.
