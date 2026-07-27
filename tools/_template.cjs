#!/usr/bin/env node
/**
 * TEMPLATE — copy this file to tools/<name>.cjs and fill it in.
 * See CLAUDE.md for the rules every tool must follow.
 *
 * <One line: what this tool does.>
 *
 * Usage:
 *   node tools/<name>.cjs data/<input>.txt
 *   RPC_URL=https://... DELAY_MS=50 node tools/<name>.cjs data/<input>.txt
 *
 * Input file: one item per line. Blank lines and lines starting with # are ignored.
 */

const fs = require("fs");
const { Connection } = require("@solana/web3.js");

const RPC_URL = process.env.RPC_URL || "https://api.mainnet-beta.solana.com";
const MAX_ATTEMPTS = 3; // total tries per item: 1 initial + 2 retries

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
function readItems(file) {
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
  const items = [];
  let duplicates = 0;

  for (const line of lines) {
    const key = line.toLowerCase();
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    items.push(line);
  }

  return { items, duplicates };
}

/**
 * Process one input item. Never throws — a bad entry must not abort the run.
 * @returns {{status: "ok"|"not_found"|"error", value?: string}}
 */
async function processOne(connection, item) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      // TODO: replace with the actual work.
      const result = await Promise.resolve(item);
      return result
        ? { status: "ok", value: String(result) }
        : { status: "not_found" };
    } catch (err) {
      const message = String(err?.message ?? err);

      // TODO: if the library throws instead of returning empty for a missing
      // record, detect that here and return { status: "not_found" }.

      if (attempt < MAX_ATTEMPTS && RETRYABLE_RE.test(message)) {
        await sleep(BACKOFF_BASE_MS * 4 * attempt);
        continue;
      }
      return { status: "error", value: message };
    }
  }
  return { status: "error", value: "retries exhausted" };
}

/**
 * Reject an item before spending an RPC call on it.
 * Return null to accept, or { status, value } to report it as-is.
 */
function classify(item) {
  // TODO: validate the input format, e.g.
  // if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(item)) {
  //   return { status: "invalid", value: "INVALID (expected a base58 address)" };
  // }
  void item;
  return null;
}

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("Usage: node tools/<name>.cjs <input-file>");
    return 1;
  }

  const { items, duplicates } = readItems(file);

  console.log(`RPC: ${RPC_URL}`);
  if (duplicates > 0) console.log(`Duplicates ignored: ${duplicates}`);
  console.log(`Items: ${items.length}\n`);

  if (items.length === 0) {
    console.log(`No items found in ${file} — add one per line.`);
    return 0;
  }

  const connection = new Connection(RPC_URL, "confirmed");

  // reduce, not Math.max(...list) — spreading a large list overflows the stack.
  const width = items.reduce((max, i) => Math.max(max, i.length), 6);
  console.log(`${"INPUT".padEnd(width)}  RESULT`);
  console.log(`${"-".repeat(width)}  ${"-".repeat(44)}`);

  const counts = { ok: 0, not_found: 0, invalid: 0, skipped: 0, error: 0 };

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const rejected = classify(item);

    if (rejected) {
      counts[rejected.status]++;
      console.log(`${item.padEnd(width)}  ${rejected.value}`);
      continue; // no RPC call was made, so no need to throttle
    }

    const res = await processOne(connection, item);
    counts[res.status]++;

    const cell =
      res.status === "ok"
        ? res.value
        : res.status === "not_found"
          ? "NOT FOUND"
          : `ERROR: ${res.value}`;
    console.log(`${item.padEnd(width)}  ${cell}`);

    if (i < items.length - 1) await sleep(DELAY_MS);
  }

  console.log(
    `\nProcessed ${counts.ok}/${items.length}` +
      ` | not found: ${counts.not_found}` +
      ` | invalid: ${counts.invalid}` +
      ` | skipped: ${counts.skipped}` +
      ` | errors: ${counts.error}`
  );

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
