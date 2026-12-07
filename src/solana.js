// Solana JSON-RPC client — public mainnet endpoint, no key, no wallet.
// Used for onchain verification: is the mint authority still live? Is there
// a freeze authority? What is the supply, and how concentrated are holders?
// This is the "Solana integration" that actually runs: every figure it
// returns comes from a live RPC call, and the memo links to the explorer.

const DEFAULT_RPC = 'https://api.mainnet-beta.solana.com';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export class SolanaRpc {
  constructor({ url = process.env.SOLANA_RPC_URL || DEFAULT_RPC } = {}) {
    this.url = url;
    this.delayMs = 1000; // public RPC throttles hard; pace gently
    this._lastCall = 0;
    this._id = 0;
  }

  async _call(method, params, attempt = 0) {
    const now = Date.now();
    const wait = this._lastCall + this.delayMs - now;
    if (wait > 0) await sleep(wait);
    this._lastCall = Date.now();
    let res;
    try {
      res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++this._id, method, params }),
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) {
      // Transient network error (proxy/socket close): retry with backoff.
      if (attempt < 5) {
        await sleep(3000 * (attempt + 1));
        return this._call(method, params, attempt + 1);
      }
      throw new Error(`Solana RPC ${method}: network failed after retries (${e.message})`);
    }
    if (res.status === 429 && attempt < 5) {
      // Public RPC rate-limits aggressively; back off and retry.
      const retryAfter = Number(res.headers.get('retry-after') || 0) * 1000;
      await sleep(retryAfter || 3000 * (attempt + 1));
      return this._call(method, params, attempt + 1);
    }
    if (!res.ok) throw new Error(`Solana RPC ${res.status} on ${method}`);
    const json = await res.json();
    if (json.error) throw new Error(`Solana RPC ${method}: ${json.error.message}`);
    return json.result;
  }

  // Mint account, parsed: mintAuthority (null = revoked), freezeAuthority
  // (null = none), supply, decimals. Returns null if the account is not a
  // mint (or does not exist).
  async mintInfo(mint) {
    const result = await this._call('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);
    if (!result || !result.value) return null;
    const parsed = result.value.data?.parsed;
    if (!parsed || parsed.type !== 'mint') return null;
    const info = parsed.info;
    return {
      mint,
      mintAuthority: info.mintAuthority ?? null, // null = revoked (good)
      freezeAuthority: info.freezeAuthority ?? null, // null = no freeze (good)
      supply: Number(info.supply || 0),
      decimals: info.decimals ?? null,
      source: `https://explorer.solana.com/address/${mint}`,
    };
  }

  // Largest token holders. Returns { accounts, top10Share } where top10Share
  // is the fraction of total supply held by the 10 largest accounts (0–1),
  // or null when the supply is unknown.
  // Circuit breaker: if the public RPC throttles this method (persistent
  // 429), further calls in the same run fail fast instead of burning minutes
  // on retries that will not clear.
  async largestHolders(mint, { limit = 20 } = {}) {
    if (this._holdersThrottled) {
      const e = new Error('Solana RPC getTokenLargestAccounts throttled (429) — circuit breaker open for this run');
      e.code = 'THROTTLED';
      throw e;
    }
    let result;
    try {
      result = await this._call('getTokenLargestAccounts', [mint]);
    } catch (e) {
      if (/429/.test(e.message)) this._holdersThrottled = true;
      throw e;
    }
    const accounts = (result?.value || []).slice(0, limit).map((a) => ({
      address: a.address,
      amount: Number(a.amount || 0),
      decimals: a.decimals ?? null,
      uiAmount: Number(a.uiAmount || 0),
    }));
    let top10Share = null;
    if (accounts.length > 0) {
      const supplyResult = await this._call('getTokenSupply', [mint]);
      const supply = Number(supplyResult?.value?.amount || 0);
      if (supply > 0) {
        top10Share = accounts.slice(0, 10).reduce((s, a) => s + a.amount, 0) / supply;
      }
    }
    return {
      accounts,
      top10Share,
      source: `https://explorer.solana.com/address/${mint}#token-holders`,
    };
  }

  // Combined verification for one mint: mint info + largest holders.
  // Sequential (not parallel): the public RPC rate-limits hard.
  // Partial results: if the holders lookup fails (the public endpoint
  // throttles getTokenLargestAccounts from some networks), the mint info
  // — which usually succeeds — is still returned.
  async verifyMint(mint) {
    const info = await this.mintInfo(mint);
    let holders = null;
    let holdersError = null;
    try {
      holders = await this.largestHolders(mint);
    } catch (e) {
      holdersError = e.message;
    }
    return { info, holders, holdersError };
  }
}
