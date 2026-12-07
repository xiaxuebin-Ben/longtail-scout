#!/usr/bin/env node
// Longtail Scout — Solana long-tail token due-diligence agent.
//   node scout.js              full run: discover, deep-dive, score, report
//   node scout.js memo <mint>  one token memo (Solana mint address)
//   node scout.js --help
//
// No API key needed: unauthenticated CoinGecko v3 + public Solana RPC +
// GeckoTerminal fallback. Set COINGECKO_API_KEY (Demo or Analyst) to raise
// limits and unlock CoinGecko onchain endpoints; COINGECKO_API_TIER=pro for
// Analyst/Pro keys (default demo). SOLANA_RPC_URL overrides the public RPC.

import { Scout } from './src/scout.js';
import { writeReport } from './src/report.js';
import fs from 'node:fs';

const log = (m) => console.log(m);

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`Longtail Scout — Solana long-tail token due-diligence agent.

Usage:
  node scout.js              full run (writes data/report-YYYY-MM-DD.json + .html)
  node scout.js memo <mint>  score one Solana token by mint address
  node scout.js --help

Env (all optional):
  COINGECKO_API_KEY   Demo or Analyst key (unlocks onchain endpoints, higher limits)
  COINGECKO_API_TIER  demo (default) or pro/analyst
  SOLANA_RPC_URL      default https://api.mainnet-beta.solana.com
  SCOUT_MAX           max deep-dives per run (default 12)`);
    return;
  }

  const scout = new Scout({ log });
  const maxDeepDives = Number(process.env.SCOUT_MAX || 12);

  if (args[0] === 'memo' && args[1]) {
    const mint = args[1];
    const categoryChange = await scout.solanaCategoryChange();
    const memo = await scout.deepDive({ mint, name: mint.slice(0, 8) + '…' }, categoryChange);
    console.log(JSON.stringify(memo, null, 2));
    return;
  }

  const result = await scout.run({ maxDeepDives });
  const { jsonPath, htmlPath } = writeReport(result, 'data');
  log(`\nTop ${Math.min(10, result.ranked.length)} of ${result.ranked.length} scored:`);
  for (const m of result.ranked.slice(0, 10)) {
    log(`  ${String(m.score.total).padStart(3)}  ${m.symbol || m.name} — ${m.score.verdict}`);
  }
  if (result.failed.length) log(`Failed: ${result.failed.map((f) => f.name).join(', ')}`);
  log(`\nReport: ${htmlPath}\nData:   ${jsonPath}`);
}

main().catch((e) => {
  console.error('scout failed:', e.message);
  process.exit(1);
});
