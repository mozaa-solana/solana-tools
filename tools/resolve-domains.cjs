#!/usr/bin/env node
/**
 * Resolve a list of AllDomains / ANS domains (.skr, .abc, .bonk, ...) to wallet addresses.
 *
 * Usage:
 *   node tools/resolve-domains.cjs data/skr-domains.txt
 *   RPC_URL=https://... DELAY_MS=50 node tools/resolve-domains.cjs data/skr-domains.txt
 *
 * Input file: one domain per line. Blank lines and lines starting with # are ignored.
 * Note: .sol domains belong to SNS, not ANS — they are skipped with a warning.
 */

const fs = require("fs");
const { Connection } = require("@solana/web3.js");
const { TldParser } = require("@onsol/tldparser");

const RPC_URL = process.env.RPC_URL || "https://api.mainnet-beta.solana.com";
const MAX_ATTEMPTS = 3; // total tries per domain: 1 initial + 2 retries

/** `name.tld` only — ANS lookups take exactly two labels, subdomains are not supported. */
const DOMAIN_RE = /^[^.\s]+\.[^.\s]+$/;

/**
 * `getOwnerFromDomainTld` does not return null for an unregistered domain — it
 * dereferences the missing name account and throws. Detect that and report it as
 * "not found" instead of a hard error.
 */
const NOT_FOUND_RE = /reading 'owner'|not found|does not exist|could not find/i;

/** Transient transport failures worth another attempt. */
const RETRYABLE_RE =
  /429|rate|timeout|fetch failed|ECONNRESET|ETIMEDOUT|socket hang up/i;

/** Read DELAY_MS, falling back to the default on anything unusable. */
function readDelayMs() {
  const raw = process.env.DELAY_MS;
  if (raw === undefined || raw === "") return 250;

  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    console.error(
      `Warning: ignoring invalid DELAY_MS=${JSON.stringify(raw)}, using 250ms`
    );
    return 250;
  }
  return value;
}

const DELAY_MS = readDelayMs(); // throttle against public RPC rate limits
const BACKOFF_BASE_MS = Math.max(DELAY_MS, 100); // never back off with a zero delay

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Read the input file, dropping noise lines and case-insensitive duplicates. */
function readDomains(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch (err) {
    throw new Error(`Cannot read input file "${file}": ${err.message}`);
  }

  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  const seen = new Set();
  const domains = [];
  let duplicates = 0;

  for (const line of lines) {
    const key = line.toLowerCase();
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    domains.push(line);
  }

  return { domains, duplicates };
}

/**
 * Resolve one domain. Never throws — a bad entry must not abort the run.
 * @returns {{status: "ok"|"not_found"|"error", value?: string}}
 */
async function resolveOne(parser, domain) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      // ANS domains are case-insensitive on-chain; the parser expects lowercase.
      const owner = await parser.getOwnerFromDomainTld(domain.toLowerCase());
      return owner
        ? { status: "ok", value: owner.toString() }
        : { status: "not_found" };
    } catch (err) {
      const message = String(err?.message ?? err);

      if (NOT_FOUND_RE.test(message)) return { status: "not_found" };

      if (attempt < MAX_ATTEMPTS && RETRYABLE_RE.test(message)) {
        await sleep(BACKOFF_BASE_MS * 4 * attempt);
        continue;
      }
      return { status: "error", value: message };
    }
  }
  return { status: "error", value: "retries exhausted" };
}

/** Classify an entry before spending an RPC call on it. */
function classify(domain) {
  if (domain.toLowerCase().endsWith(".sol")) {
    return { status: "skipped", value: "SKIPPED (.sol is SNS, not ANS)" };
  }
  if (!DOMAIN_RE.test(domain)) {
    return { status: "invalid", value: "INVALID (expected name.tld)" };
  }
  return null;
}

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: node tools/resolve-domains.cjs <domains-file>");
    return 1;
  }

  const { domains, duplicates } = readDomains(file);

  console.log(`RPC: ${RPC_URL}`);
  if (duplicates > 0) console.log(`Duplicates ignored: ${duplicates}`);
  console.log(`Domains: ${domains.length}\n`);

  if (domains.length === 0) {
    console.log(`No domains found in ${file} — add one domain per line.`);
    return 0;
  }

  const parser = new TldParser(new Connection(RPC_URL, "confirmed"));

  // reduce, not Math.max(...list) — spreading a large list overflows the stack.
  const width = domains.reduce((max, d) => Math.max(max, d.length), 6);
  console.log(`${"DOMAIN".padEnd(width)}  WALLET`);
  console.log(`${"-".repeat(width)}  ${"-".repeat(44)}`);

  const counts = { ok: 0, not_found: 0, invalid: 0, skipped: 0, error: 0 };

  for (let i = 0; i < domains.length; i++) {
    const domain = domains[i];
    const rejected = classify(domain);

    if (rejected) {
      counts[rejected.status]++;
      console.log(`${domain.padEnd(width)}  ${rejected.value}`);
      continue; // no RPC call was made, so no need to throttle
    }

    const res = await resolveOne(parser, domain);
    counts[res.status]++;

    const cell =
      res.status === "ok"
        ? res.value
        : res.status === "not_found"
          ? "NOT FOUND (unregistered)"
          : `ERROR: ${res.value}`;
    console.log(`${domain.padEnd(width)}  ${cell}`);

    if (i < domains.length - 1) await sleep(DELAY_MS);
  }

  console.log(
    `\nResolved ${counts.ok}/${domains.length}` +
      ` | not found: ${counts.not_found}` +
      ` | invalid: ${counts.invalid}` +
      ` | skipped: ${counts.skipped}` +
      ` | errors: ${counts.error}`
  );

  // Unregistered and skipped entries are answers, not failures.
  return counts.error > 0 || counts.invalid > 0 ? 1 : 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(String(err?.message ?? err));
    process.exit(1);
  });
