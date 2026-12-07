// Deterministic scoring rubric — Longtail Scout.
// Pure functions, no network, no randomness. Every factor names its source,
// so a memo's score can be re-derived by hand from the data it cites.
//
// Weights (sum 100):
//   Liquidity            25 — pool liquidity in USD (a token you cannot exit is not an opportunity)
//   Holder concentration 25 — top-10 holders' share of supply (concentration = rug/dump risk)
//   Mint / freeze risk   20 — mint authority live = supply can be inflated; freeze authority live = balances can be frozen
//   Momentum             15 — 24h price change vs the Solana category's 24h change
//   Volume               15 — 24h volume relative to market cap (real trading vs wash/quiet)
//
// Verdict bands: >=70 "Worth a closer look" · 45-69 "Watch" · <45 "Pass".
// Hard cap: mint authority live AND top-10 share > 50% caps the total at 44
// ("mintable + concentrated" — the two classic long-tail failure modes together).

export const RUBRIC = {
  liquidity: { max: 25, bands: [[500000, 25], [100000, 18], [25000, 10], [5000, 5], [0, 0]] },
  concentration: { max: 25, bands: [[0.2, 25], [0.35, 18], [0.5, 10], [1.01, 0]] }, // top-10 share, lower is better
  momentum: { max: 15 }, // vs category 24h change: outperform >5pp 15, within ±5pp 10, underperform >5pp 5
  volume: { max: 15, bands: [[0.5, 15], [0.2, 10], [0.05, 5], [0, 0]] }, // 24h volume / market cap
};

function bandScore(value, bands) {
  for (const [threshold, points] of bands) {
    if (value >= threshold) return points;
  }
  return 0;
}

function bandScoreLowerIsBetter(value, bands) {
  // bands are [maxValue, points] ascending by value; first band whose max
  // the value fits wins.
  for (const [maxValue, points] of bands) {
    if (value <= maxValue) return points;
  }
  return 0;
}

// Input: a fact bundle assembled by src/scout.js. Any field may be null
// (missing data scores 0 on that factor and is flagged, never invented).
// {
//   liquidityUsd, top10Share (0-1), mintAuthorityLive (bool), freezeAuthorityLive (bool),
//   priceChange24hPct, categoryChange24hPct, volume24hUsd, marketCapUsd,
//   sources: { liquidity, holders, mint, price, volume } — URLs
// }
export function scoreToken(f) {
  const factors = [];
  const flags = [];

  // 1. Liquidity
  const liq = f.liquidityUsd;
  let liqPts = 0;
  if (liq === null || liq === undefined) flags.push('no pool liquidity data');
  else liqPts = bandScore(liq, RUBRIC.liquidity.bands);
  factors.push({
    name: 'Liquidity', max: 25, points: liqPts,
    detail: liq == null ? 'no pool data found' : `$${fmtUsd(liq)} in the largest pool`,
    source: f.sources?.liquidity || null,
  });

  // 2. Holder concentration
  const top10 = f.top10Share;
  let concPts = 0;
  if (top10 === null || top10 === undefined) flags.push('holder data unavailable');
  else concPts = bandScoreLowerIsBetter(top10, RUBRIC.concentration.bands);
  factors.push({
    name: 'Holder concentration', max: 25, points: concPts,
    detail: top10 == null ? 'largest-holders lookup failed' : `top 10 holders own ${(top10 * 100).toFixed(1)}% of supply`,
    source: f.sources?.holders || null,
  });

  // 3. Mint / freeze authority (10 + 10)
  let authPts = 0;
  let authDetail;
  if (f.mintAuthorityLive === null || f.mintAuthorityLive === undefined || f.freezeAuthorityLive === null || f.freezeAuthorityLive === undefined) {
    flags.push('mint account unverifiable onchain');
    authDetail = 'mint account could not be read onchain';
  } else {
    if (!f.mintAuthorityLive) authPts += 10;
    if (!f.freezeAuthorityLive) authPts += 10;
    authDetail = `mint authority ${f.mintAuthorityLive ? 'LIVE (supply can be inflated)' : 'revoked'}, freeze authority ${f.freezeAuthorityLive ? 'LIVE (balances can be frozen)' : 'none'}`;
  }
  factors.push({ name: 'Mint / freeze authority', max: 20, points: authPts, detail: authDetail, source: f.sources?.mint || null });

  // 4. Momentum vs category
  let momPts = 0;
  let momDetail;
  if (f.priceChange24hPct === null || f.priceChange24hPct === undefined || f.categoryChange24hPct === null || f.categoryChange24hPct === undefined) {
    flags.push('no 24h price data');
    momDetail = '24h price change unavailable';
  } else {
    const diff = f.priceChange24hPct - f.categoryChange24hPct;
    momPts = diff > 5 ? 15 : diff >= -5 ? 10 : 5;
    momDetail = `24h ${pct(f.priceChange24hPct)} vs Solana category ${pct(f.categoryChange24hPct)} (diff ${diff >= 0 ? '+' : ''}${diff.toFixed(1)}pp)`;
  }
  factors.push({ name: 'Momentum vs category', max: 15, points: momPts, detail: momDetail, source: f.sources?.price || null });

  // 5. Volume vs market cap
  let volPts = 0;
  let volDetail;
  if (f.volume24hUsd === null || f.volume24hUsd === undefined || !f.marketCapUsd) {
    flags.push('no volume / market-cap data');
    volDetail = '24h volume or market cap unavailable';
  } else {
    volPts = bandScore(f.volume24hUsd / f.marketCapUsd, RUBRIC.volume.bands);
    volDetail = `24h volume $${fmtUsd(f.volume24hUsd)} on $${fmtUsd(f.marketCapUsd)} market cap (ratio ${(f.volume24hUsd / f.marketCapUsd).toFixed(2)})`;
  }
  factors.push({ name: 'Volume vs market cap', max: 15, points: volPts, detail: volDetail, source: f.sources?.volume || null });

  let total = factors.reduce((s, x) => s + x.points, 0);
  let capped = false;
  if (f.mintAuthorityLive === true && top10 !== null && top10 !== undefined && top10 > 0.5) {
    if (total > 44) { total = 44; capped = true; }
    flags.push('hard cap: mint authority live + top 10 own >50%');
  }

  const verdict = total >= 70 ? 'Worth a closer look' : total >= 45 ? 'Watch' : 'Pass';
  return { total, verdict, factors, flags, capped };
}

export function fmtUsd(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return 'n/a';
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toFixed(0);
}

function pct(n) {
  return `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;
}
