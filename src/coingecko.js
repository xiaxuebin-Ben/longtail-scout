// CoinGecko API client — v3 REST.
// No key needed for core endpoints (unauthenticated, low rate limit).
// With a key: Demo key -> api.coingecko.com (x-cg-demo-api-key);
// Analyst/Pro key -> pro-api.coingecko.com (x-cg-pro-api-key).
// Onchain endpoints REQUIRE a key; without one the caller falls back to
// GeckoTerminal's public API (src/geckoterminal.js).
// Every method returns data plus the source URL it came from, so every
// figure in a memo is traceable.

const DEMO_BASE = 'https://api.coingecko.com/api/v3';
const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export class CoinGecko {
  constructor({ apiKey = process.env.COINGECKO_API_KEY || '', tier = process.env.COINGECKO_API_TIER || 'demo' } = {}) {
    this.apiKey = apiKey.trim();
    // Analyst keys are Pro keys (pro-api base, x-cg-pro-api-key header).
    this.tier = this.apiKey ? (tier === 'pro' || tier === 'analyst' ? 'pro' : 'demo') : 'demo';
    this.base = this.tier === 'pro' ? PRO_BASE : DEMO_BASE;
    this.hasKey = this.apiKey.length > 0;
    // Polite pacing: unauthenticated ~10-30 calls/min, Demo 30/min.
    this.delayMs = this.hasKey ? 300 : 1200;
    this._lastCall = 0;
  }

  async _get(path, params = {}) {
    const now = Date.now();
    const wait = this._lastCall + this.delayMs - now;
    if (wait > 0) await sleep(wait);
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const headers = { Accept: 'application/json' };
    if (this.apiKey) {
      headers[this.tier === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = this.apiKey;
    }
    this._lastCall = Date.now();
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after') || 30) * 1000;
      await sleep(Math.min(retryAfter, 60000));
      return this._get(path, params);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(`CoinGecko ${res.status} on ${path}: ${text.slice(0, 200)}`);
      err.status = res.status;
      err.url = String(url);
      throw err;
    }
    return res.json();
  }

  ping() {
    return this._get('/ping');
  }

  // Trending coins (works without a key).
  async trending() {
    const data = await this._get('/search/trending');
    return { coins: (data.coins || []).map((c) => c.item), source: this.base + '/search/trending' };
  }

  // Market data for a category, e.g. 'solana-ecosystem'. Works without a key.
  async markets({ category = 'solana-ecosystem', perPage = 50, page = 1, order = 'volume_desc' } = {}) {
    const data = await this._get('/coins/markets', {
      vs_currency: 'usd', category, order, per_page: perPage, page,
      price_change_percentage: '24h',
    });
    return { coins: data, source: this.base + '/coins/markets?vs_currency=usd&category=' + category };
  }

  // Full coin detail by id. Works without a key.
  async coin(id) {
    const data = await this._get(`/coins/${encodeURIComponent(id)}`, {
      localization: 'false', tickers: 'false', market_data: 'true',
      community_data: 'false', developer_data: 'false', sparkline: 'false',
    });
    return { coin: data, source: `https://www.coingecko.com/en/coins/${id}` };
  }

  // Coin detail by Solana contract (mint) address. Works without a key.
  async coinByContract(mint) {
    const data = await this._get(`/coins/solana/contract/${mint}`, {
      localization: 'false', tickers: 'false', market_data: 'true',
      community_data: 'false', developer_data: 'false', sparkline: 'false',
    });
    return { coin: data, source: `https://www.coingecko.com/en/coins/${data.id}` };
  }

  // ---- Onchain endpoints (need a key; Demo key unlocks most, Analyst
  // unlocks the megafilter / deeper history). Return null when no key. ----

  // New pools on Solana, most recent first.
  async onchainNewPools({ page = 1 } = {}) {
    if (!this.hasKey) return null;
    const data = await this._get('/onchain/networks/solana/new_pools', { page });
    return { pools: data.data || [], source: this.base + '/onchain/networks/solana/new_pools' };
  }

  // Token info + top pools for a mint address.
  async onchainToken(mint) {
    if (!this.hasKey) return null;
    const data = await this._get(`/onchain/networks/solana/tokens/${mint}`, { include: 'top_pools' });
    return { token: (data.data || {}).attributes || null, pools: (data.included || []).filter((i) => i.type === 'pool'), source: this.base + `/onchain/networks/solana/tokens/${mint}` };
  }

  // Onchain token price (needs key).
  async onchainTokenPrice(mint) {
    if (!this.hasKey) return null;
    const data = await this._get(`/onchain/simple/networks/solana/token_price/${mint}`);
    return { price: (data.data || {}).attributes || null, source: this.base + '/onchain/simple/networks/solana/token_price' };
  }
}
