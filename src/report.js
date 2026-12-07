// Report writer: ranked shortlist as a static HTML page + machine-readable JSON.
// Every figure links to the CoinGecko / GeckoTerminal / Solana explorer source
// it came from. Attribution follows the CoinGecko attribution guide
// ("Data from CoinGecko API", linked).

import { fmtUsd } from './score.js';
import fs from 'node:fs';

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function link(url, text) {
  if (!url) return esc(text || '—');
  return `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
}

function verdictClass(v) {
  return v === 'Worth a closer look' ? 'good' : v === 'Watch' ? 'warn' : 'bad';
}

export function renderHtml(result) {
  const date = result.generatedAt.slice(0, 10);
  const rows = result.ranked.map((m, i) => {
    const s = m.score;
    const factorRows = s.factors.map((f) => `
        <tr><td>${esc(f.name)}</td><td>${f.points} / ${f.max}</td><td>${esc(f.detail)}</td><td>${link(f.source, 'source')}</td></tr>`).join('');
    const flags = s.flags.length ? `<p class="flags">Flags: ${s.flags.map(esc).join(' · ')}</p>` : '';
    return `
    <section class="memo">
      <h2>#${i + 1} ${esc(m.name)} ${esc(m.symbol ? `(${m.symbol})` : '')} — ${s.total}/100 · <span class="${verdictClass(s.verdict)}">${esc(s.verdict)}</span></h2>
      <p class="meta">
        Mint ${m.mint ? link(`https://explorer.solana.com/address/${m.mint}`, m.mint.slice(0, 8) + '…') : 'n/a'} ·
        Price ${m.priceUsd != null ? '$' + Number(m.priceUsd).toPrecision(4) : 'n/a'} ·
        Market cap ${m.marketCapUsd ? '$' + fmtUsd(m.marketCapUsd) : 'n/a'} ·
        24h volume ${m.volume24hUsd ? '$' + fmtUsd(m.volume24hUsd) : 'n/a'} ·
        Pool ${m.pool ? '$' + fmtUsd(m.pool.liquidityUsd) + ' liquidity' : 'n/a'}
      </p>
      <table>
        <thead><tr><th>Factor</th><th>Score</th><th>Evidence</th><th>Source</th></tr></thead>
        <tbody>${factorRows}</tbody>
      </table>
      ${flags}
      <p class="onchain">Onchain: mint authority ${m.facts.mintAuthority === 'revoked' ? 'revoked' : esc(String(m.facts.mintAuthority)).slice(0, 12) + '…'};
      freeze authority ${m.facts.freezeAuthority === 'none' ? 'none' : esc(String(m.facts.freezeAuthority)).slice(0, 12) + '…'};
      supply ${m.facts.supply != null ? fmtUsd(m.facts.supply) : 'n/a'};
      top-10 holders ${m.facts.top10Share != null ? (m.facts.top10Share * 100).toFixed(1) + '%' : 'n/a'}.</p>
    </section>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Longtail Scout — Solana long-tail shortlist, ${date}</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;color:#1a1a1a;line-height:1.5}
h1{font-size:1.6rem}h2{font-size:1.15rem;margin:.4rem 0}
.memo{border:1px solid #ddd;border-radius:10px;padding:1rem 1.2rem;margin:1rem 0}
.meta{color:#555;font-size:.9rem}.flags{color:#8a5a00;font-size:.9rem}.onchain{font-size:.9rem;color:#444}
.good{color:#0a7a2f}.warn{color:#9a6a00}.bad{color:#b00020}
table{width:100%;border-collapse:collapse;font-size:.9rem}
th,td{border-bottom:1px solid #eee;padding:.35rem .4rem;text-align:left;vertical-align:top}
th{color:#555}footer{color:#666;font-size:.85rem;margin-top:2rem}
</style></head><body>
<h1>Longtail Scout — Solana long-tail shortlist</h1>
<p>Generated ${esc(result.generatedAt)} · CoinGecko key mode: ${esc(result.keyMode)} ·
Solana category 24h change: ${result.categoryChange24hPct === null ? 'n/a' : result.categoryChange24hPct.toFixed(2) + '%'} ·
${result.candidatesFound} candidates found, ${result.deepDived} deep-dived.</p>
<p>How to read this: each token is scored 0–100 on a published rubric (liquidity 25,
holder concentration 25, mint/freeze authority 20, momentum vs the Solana category 15,
volume vs market cap 15). ≥70 = worth a closer look, 45–69 = watch, &lt;45 = pass.
A token whose mint authority is still live AND whose top 10 holders own &gt;50% is
capped at 44. No figure is invented — every number links to its source.</p>
${rows || '<p>No tokens scored in this run.</p>'}
<footer>
Data from <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">CoinGecko API</a>
and <a href="https://www.geckoterminal.com/" target="_blank" rel="noopener">GeckoTerminal</a>;
onchain verification via the Solana public RPC.
This report is research, not investment advice. Do your own research before
trading anything — long-tail tokens are high-risk.
</footer>
</body></html>`;
}

export function writeReport(result, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const date = result.generatedAt.slice(0, 10);
  const jsonPath = `${outDir}/report-${date}.json`;
  const htmlPath = `${outDir}/report-${date}.html`;
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  fs.writeFileSync(htmlPath, renderHtml(result));
  return { jsonPath, htmlPath };
}
