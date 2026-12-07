// Scout pipeline: discover candidates -> deep-dive each one -> score -> memo.
// Deterministic given the same live data snapshot. No LLM, no invented
// figures: every number in a memo carries its source URL.

import { CoinGecko } from './coingecko.js';
import { GeckoTerminal, normalizePool } from './geckoterminal.js';
import { SolanaRpc } from './solana.js';
import { scoreToken } from './score.js';

const LONGTAIL = { minMcapUsd: 100_000, maxMcapUsd: 50_000_000, minVolume24hUsd: 10_000 };
const MAX_DEEP_DIVES = 12;

export class Scout {
  constructor({ apiKey, tier, rpcUrl, log = () => {} } = {}) {
    this.cg = new CoinGecko({ apiKey, tier });
    this.gt = new GeckoTerminal();
    this.rpc = new SolanaRpc({ url: rpcUrl });
    this.log = log;
    this.keyMode = this.cg.hasKey ? (this.cg.tier === 'pro' ? 'Analyst/Pro key' : 'Demo key') : 'no key (public endpoints + GeckoTerminal fallback)';
  }

  // ---- Discovery ----

  // Solana-ecosystem tokens from CoinGecko markets, long-tail only.
  // NOTE: /coins/markets does NOT return contract addresses, so each
  // candidate's Solana mint is resolved with one /coins/{id} call.
  async discoverFromMarkets() {
    const { coins, source } = await this.cg.markets({ category: 'solana-ecosystem', perPage: 50, order: 'volume_desc' });
    const out = [];
    for (const c of coins) {
      const mcap = c.market_cap || 0;
      const vol = c.total_volume || 0;
      if (mcap < LONGTAIL.minMcapUsd || mcap > LONGTAIL.maxMcapUsd) continue;
      if (vol < LONGTAIL.minVolume24hUsd) continue;
      if (['usdt', 'usdc', 'sol', 'wsteth', 'jito', 'jup', 'ray', 'bonk', 'wif'].includes((c.symbol || '').toLowerCase())) continue; // majors/stablecoins out
      let mint = null;
      try {
        const { coin } = await this.cg.coin(c.id);
        mint = coin.platforms?.solana || null;
      } catch (e) {
        this.log(`  mint lookup failed for ${c.id}: ${e.message}`);
      }
      if (!mint) continue; // no Solana contract: cannot verify onchain
      out.push({
        id: c.id, symbol: (c.symbol || '').toUpperCase(), name: c.name,
        mint,
        priceUsd: c.current_price, marketCapUsd: mcap, volume24hUsd: vol,
        priceChange24hPct: c.price_change_percentage_24h,
        marketCapRank: c.market_cap_rank,
        source,
      });
    }
    return out;
  }

  // Newest Solana pools. CoinGecko onchain when a key exists, else GeckoTerminal.
  async discoverFromNewPools() {
    let pools = [];
    let source = '';
    if (this.cg.hasKey) {
      try {
        const r = await this.cg.onchainNewPools({ page: 1 });
        if (r) {
          pools = (r.pools || []).map((p) => {
            const a = p.attributes || {};
            const rel = (p.relationships?.base_token?.data?.id || '').replace(/^solana_/, '');
            return {
              address: a.address || '', name: a.name || '', baseMint: rel,
              priceUsd: Number(a.base_token_price_usd || 0),
              liquidityUsd: Number(a.reserve_in_usd || 0),
              fdvUsd: Number(a.fdv_usd || a.market_cap_usd || 0),
              volume24hUsd: Number((a.volume_usd || {}).h24 || 0),
              priceChange24hPct: Number((a.price_change_percentage || {}).h24 || 0),
              createdAt: a.pool_created_at || null,
              source: `https://www.geckoterminal.com/solana/pools/${a.address || ''}`,
            };
          });
          source = r.source;
        }
      } catch (e) {
        this.log(`CoinGecko onchain new-pools failed (${e.message}); falling back to GeckoTerminal`);
      }
    }
    if (pools.length === 0) {
      const r = await this.gt.newPools({ page: 1 });
      pools = (r.pools || []).map(normalizePool);
      source = r.source;
    }
    return pools
      .filter((p) => p.baseMint && p.fdvUsd >= 10_000 && p.fdvUsd <= 10_000_000)
      .map((p) => ({ ...p, poolSource: source }));
  }

  // Category 24h change, for the momentum factor: the median 24h change
  // across the Solana-ecosystem coins fetched in discovery. (The
  // /coins/categories endpoint returns null for this category's 24h change,
  // so the baseline is computed live from the same markets data.)
  categoryChangeFromMarkets(coins) {
    const changes = (coins || [])
      .map((c) => c.price_change_percentage_24h ?? c.priceChange24hPct)
      .filter((v) => typeof v === 'number' && Number.isFinite(v))
      .sort((a, b) => a - b);
    if (changes.length === 0) return null;
    const mid = Math.floor(changes.length / 2);
    return changes.length % 2 ? changes[mid] : (changes[mid - 1] + changes[mid]) / 2;
  }

  async solanaCategoryChange() {
    try {
      const { coins } = await this.cg.markets({ category: 'solana-ecosystem', perPage: 50, order: 'volume_desc' });
      return this.categoryChangeFromMarkets(coins);
    } catch {
      return null;
    }
  }

  // ---- Deep dive ----

  // One candidate -> scored memo. `candidate` comes from either discovery path.
  async deepDive(candidate, categoryChange24hPct) {
    const mint = candidate.mint || candidate.baseMint;
    const name = candidate.name || candidate.symbol || mint || 'unknown';
    // Pool candidates carry a name like "BI / SOL" and no symbol.
    const symbol = candidate.symbol || (name.includes(' / ') ? name.split(' / ')[0].trim() : '');
    const memo = {
      name, symbol, mint,
      priceUsd: candidate.priceUsd ?? null,
      marketCapUsd: candidate.marketCapUsd ?? candidate.fdvUsd ?? null,
      volume24hUsd: candidate.volume24hUsd ?? null,
      priceChange24hPct: candidate.priceChange24hPct ?? null,
      pool: null, mintInfo: null, holders: null,
      sources: {},
      facts: {},
      score: null,
      error: null,
    };

    try {
      // Pool + market data for this token.
      if (mint) {
        if (this.cg.hasKey) {
          try {
            const r = await this.cg.onchainToken(mint);
            if (r?.token) {
              const t = r.token;
              memo.pool = {
                liquidityUsd: Number(t.reserve_in_usd || 0),
                volume24hUsd: Number((t.volume_usd || {}).h24 || memo.volume24hUsd || 0),
                priceChange24hPct: Number((t.price_change_percentage || {}).h24 || memo.priceChange24hPct || 0),
              };
              memo.sources.pool = r.source;
            }
          } catch { /* onchain token lookup failed; keep market data */ }
        }
        if (!memo.pool) {
          try {
            const r = await this.gt.token(mint);
            const top = (r.pools || [])[0];
            if (top) {
              const p = normalizePool(top);
              memo.pool = { liquidityUsd: p.liquidityUsd, volume24hUsd: p.volume24hUsd, priceChange24hPct: p.priceChange24hPct };
              memo.sources.pool = p.source;
            }
            if (r.token) {
              memo.priceUsd = memo.priceUsd ?? (Number(r.token.base_token_price_usd || 0) || null);
              memo.marketCapUsd = memo.marketCapUsd ?? (Number(r.token.market_cap_usd || r.token.fdv_usd || 0) || null);
            }
          } catch { /* pool lookup failed */ }
        }
        // CoinGecko market data by contract, for price/market-cap when the
        // candidate came from new pools.
        if (!memo.marketCapUsd || memo.priceChange24hPct === null || memo.priceChange24hPct === undefined) {
          try {
            const { coin, source } = await this.cg.coinByContract(mint);
            const md = coin.market_data || {};
            memo.priceUsd = memo.priceUsd ?? md.current_price?.usd ?? null;
            memo.marketCapUsd = memo.marketCapUsd ?? md.market_cap?.usd ?? null;
            memo.volume24hUsd = memo.volume24hUsd ?? md.total_volume?.usd ?? null;
            memo.priceChange24hPct = memo.priceChange24hPct ?? md.price_change_percentage_24h ?? null;
            memo.sources.coin = source;
            memo.name = coin.name || memo.name;
            memo.symbol = (coin.symbol || memo.symbol || '').toUpperCase();
          } catch { /* not listed on CoinGecko yet — pool data only */ }
        }
        // Onchain verification via Solana RPC (always runs, no key needed).
        try {
          const { info, holders, holdersError } = await this.rpc.verifyMint(mint);
          memo.mintInfo = info;
          memo.holders = holders;
          if (holdersError) memo.facts.holdersError = holdersError;
        } catch (e) {
          memo.facts.rpcError = e.message;
        }
      }

      // Score it.
      const f = {
        liquidityUsd: memo.pool?.liquidityUsd ?? null,
        top10Share: memo.holders?.top10Share ?? null,
        mintAuthorityLive: memo.mintInfo ? memo.mintInfo.mintAuthority !== null : null,
        freezeAuthorityLive: memo.mintInfo ? memo.mintInfo.freezeAuthority !== null : null,
        priceChange24hPct: memo.pool?.priceChange24hPct ?? memo.priceChange24hPct ?? null,
        categoryChange24hPct,
        volume24hUsd: memo.pool?.volume24hUsd ?? memo.volume24hUsd ?? null,
        marketCapUsd: memo.marketCapUsd ?? null,
        sources: {
          liquidity: memo.sources.pool || null,
          holders: memo.holders?.source || null,
          mint: memo.mintInfo?.source || null,
          price: memo.sources.coin || memo.sources.pool || null,
          volume: memo.sources.coin || memo.sources.pool || null,
        },
      };
      memo.score = scoreToken(f);
      memo.facts = {
        liquidityUsd: f.liquidityUsd,
        top10Share: f.top10Share,
        mintAuthority: memo.mintInfo ? (memo.mintInfo.mintAuthority ?? 'revoked') : 'unknown',
        freezeAuthority: memo.mintInfo ? (memo.mintInfo.freezeAuthority ?? 'none') : 'unknown',
        supply: memo.mintInfo?.supply ?? null,
        decimals: memo.mintInfo?.decimals ?? null,
      };
    } catch (e) {
      memo.error = e.message;
    }
    return memo;
  }

  // ---- Full run ----

  async run({ maxDeepDives = MAX_DEEP_DIVES } = {}) {
    const startedAt = new Date().toISOString();
    this.log(`Longtail Scout — CoinGecko key mode: ${this.keyMode}`);
    const fromMarkets = await this.discoverFromMarkets().catch((e) => { this.log(`markets discovery failed: ${e.message}`); return []; });
    this.log(`markets discovery: ${fromMarkets.length} long-tail candidates`);
    const categoryChange = this.categoryChangeFromMarkets(fromMarkets);
    this.log(`Solana category 24h change (median of ${fromMarkets.length} coins): ${categoryChange === null ? 'n/a' : categoryChange.toFixed(2) + '%'}`);
    const fromPools = await this.discoverFromNewPools().catch((e) => { this.log(`new-pools discovery failed: ${e.message}`); return []; });
    this.log(`new-pools discovery: ${fromPools.length} long-tail candidates`);

    // Merge, de-duplicated by mint, markets first (they have richer data).
    const seen = new Set();
    const candidates = [];
    for (const c of [...fromMarkets, ...fromPools]) {
      const key = c.mint || c.baseMint || c.id;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      candidates.push(c);
    }
    this.log(`${candidates.length} unique candidates; deep-diving up to ${maxDeepDives}`);

    const memos = [];
    for (const c of candidates.slice(0, maxDeepDives)) {
      const memo = await this.deepDive(c, categoryChange);
      memos.push(memo);
      this.log(`  ${memo.symbol || memo.name}: score ${memo.score ? memo.score.total : 'error'} (${memo.score?.verdict || memo.error || ''})`);
    }

    const ranked = memos
      .filter((m) => m.score)
      .sort((a, b) => b.score.total - a.score.total);
    return {
      generatedAt: startedAt,
      keyMode: this.keyMode,
      categoryChange24hPct: categoryChange,
      candidatesFound: candidates.length,
      deepDived: memos.length,
      ranked,
      failed: memos.filter((m) => !m.score).map((m) => ({ name: m.name, mint: m.mint, error: m.error })),
    };
  }
}
