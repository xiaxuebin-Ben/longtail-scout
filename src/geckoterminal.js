// GeckoTerminal public API (CoinGecko's own DEX data service).
// No API key needed. Used ONLY as the fallback for onchain pool discovery
// when no CoinGecko API key is set — the CoinGecko onchain endpoints in
// src/coingecko.js are preferred whenever a key exists.
// Docs: https://www.geckoterminal.com/api (same data as CoinGecko onchain).

const BASE = 'https://api.geckoterminal.com/api/v2';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export class GeckoTerminal {
  constructor() {
    this.delayMs = 1200;
    this._lastCall = 0;
  }

  async _get(path, params = {}) {
    const now = Date.now();
    const wait = this._lastCall + this.delayMs - now;
    if (wait > 0) await sleep(wait);
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    this._lastCall = Date.now();
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`GeckoTerminal ${res.status} on ${path}: ${text.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  // Newest pools on Solana, most recent first.
  async newPools({ page = 1 } = {}) {
    const data = await this._get('/networks/solana/new_pools', { page });
    return { pools: data.data || [], source: BASE + '/networks/solana/new_pools' };
  }

  // Token detail + its top pools, by mint address.
  async token(mint) {
    const data = await this._get(`/networks/solana/tokens/${mint}`, { include: 'top_pools' });
    const attrs = (data.data || {}).attributes || null;
    const pools = (data.included || []).filter((i) => i.type === 'pool');
    return { token: attrs, pools, source: `https://www.geckoterminal.com/solana/pools/${pools[0]?.attributes?.address || ''}` };
  }

  // A pool by address.
  async pool(address) {
    const data = await this._get(`/networks/solana/pools/${address}`);
    return { pool: (data.data || {}).attributes || null, source: `https://www.geckoterminal.com/solana/pools/${address}` };
  }
}

// Normalise a GeckoTerminal pool record to the shape the scorer uses.
// The base-token mint lives in relationships.base_token.data.id
// ("solana_<mint>"), not in attributes.
export function normalizePool(p) {
  const a = p.attributes || {};
  const baseId = p.relationships?.base_token?.data?.id || '';
  return {
    address: a.address || p.id || '',
    name: a.name || '',
    baseMint: baseId.replace(/^solana_/, ''),
    priceUsd: Number(a.base_token_price_usd || 0),
    liquidityUsd: Number(a.reserve_in_usd || 0),
    fdvUsd: Number(a.fdv_usd || a.market_cap_usd || 0),
    volume24hUsd: Number((a.volume_usd || {}).h24 || 0),
    priceChange24hPct: Number((a.price_change_percentage || {}).h24 || 0),
    createdAt: a.pool_created_at || null,
    source: `https://www.geckoterminal.com/solana/pools/${a.address || ''}`,
  };
}
