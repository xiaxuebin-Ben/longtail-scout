# Longtail Scout

A Solana long-tail token due-diligence agent. It screens newly active Solana
tokens against a published rubric, verifies each one onchain, and writes a
ranked shortlist with one evidence-linked memo per token — every number
traceable to its source, nothing invented.

**Designed by Ben Xia; implemented with assistance from Muse.**
Ben is the design lead: the concept (a deterministic, evidence-first scout for
long-tail Solana tokens, reusing the evidence-miner pattern from his Delphi
Agent Arena entry), the scoring rubric, and the product decisions are his;
Muse wrote the code from that design.

Built for the **CoinGecko Long Tail: AI Agents** track on Superteam Earn
($3,000 / $2,000 / $1,250 USDC). Submission deadline Dec 16, 2026 07:59 CST.

## What it does

One run, unattended, deterministic given the same live data:

1. **Discover** — trending Solana tokens (CoinGecko `/search/trending` +
   `/coins/markets`, category `solana-ecosystem`) and newly created Solana
   pools (CoinGecko onchain `/onchain/networks/solana/pools/new` when a key
   is set; GeckoTerminal public API otherwise).
2. **Deep-dive** each candidate — live price/market data, pool liquidity and
   price action, and onchain verification via Solana RPC: is the mint
   authority still live? Is there a freeze authority? What is the supply?
   How concentrated are holders?
3. **Score** deterministically, 0–100, on a published rubric (see below).
4. **Report** — a ranked shortlist (top 10) + one memo per token, as a static
   HTML page and JSON. Every figure links to its CoinGecko / GeckoTerminal /
   Solana explorer source.

Scoring rubric (weights sum to 100):

| Factor | Max | Rule |
| --- | --- | --- |
| Liquidity | 25 | Pool liquidity: ≥$500K 25 · ≥$100K 18 · ≥$25K 10 · ≥$5K 5 |
| Holder concentration | 25 | Top-10 holders' share: ≤20% 25 · ≤35% 18 · ≤50% 10 · >50% 0 |
| Mint / freeze authority | 20 | Mint revoked 10 · no freeze authority 10 |
| Momentum vs category | 15 | 24h change vs Solana-category median: outperform >5pp 15 · within ±5pp 10 · underperform >5pp 5 |
| Volume vs market cap | 15 | 24h volume / mcap: ≥0.5 15 · ≥0.2 10 · ≥0.05 5 |

Verdict: ≥70 "Worth a closer look" · 45–69 "Watch" · <45 "Pass".
Hard cap: mint authority live **and** top-10 share >50% caps the total at 44.
Missing data scores 0 on that factor and is flagged — never invented.

## Quick start

Requires Node.js ≥ 22. No dependencies, no build step, no install.

```bash
node scout.js            # full run -> data/report-YYYY-MM-DD.html + .json
node scout.js memo <mint>  # one token memo by Solana mint address
node scout.js --help
```

No API key is needed: the agent runs on unauthenticated CoinGecko v3
endpoints + the public Solana RPC + GeckoTerminal's public API. Optional:

```bash
cp .env.example .env   # then fill in COINGECKO_API_KEY
```

| Variable | What it does |
| --- | --- |
| `COINGECKO_API_KEY` | Demo or Analyst key. Raises rate limits and unlocks CoinGecko onchain endpoints (new pools, token info). Without it, onchain pool discovery falls back to GeckoTerminal's public API. |
| `COINGECKO_API_TIER` | `demo` (default) or `pro`/`analyst` (Analyst keys are Pro keys: pro-api base + `x-cg-pro-api-key` header). |
| `SOLANA_RPC_URL` | Default `https://api.mainnet-beta.solana.com`. Point it at a private RPC (e.g. Helius free tier) if the public endpoint throttles you — see Known limitations. |
| `SCOUT_MAX` | Max deep-dives per run (default 12). |

## How CoinGecko API is used

CoinGecko API data is the core of the product — every scoring decision is
driven by it:

- `/search/trending` and `/coins/markets?category=solana-ecosystem` —
  candidate discovery and live price / market-cap / volume / 24h change.
- `/coins/{id}` and `/coins/solana/contract/{mint}` — token detail and
  Solana mint resolution.
- `/onchain/networks/solana/pools/new` and `/onchain/networks/solana/tokens/{mint}`
  (key required) — newest pools, pool liquidity, token price action.
- When no key is set, onchain pool discovery falls back to GeckoTerminal
  (CoinGecko's own DEX data service, public API, no key) — the CoinGecko v3
  market data above is still the core of every memo.

Attribution: market data is attributed wherever shown ("Data from CoinGecko
API", linked), per the CoinGecko attribution guide.

## How Solana is used

Solana integration is real and runs on every deep-dive, via the Solana
JSON-RPC (public mainnet endpoint, no wallet, no private keys):

- `getAccountInfo` (jsonParsed) on the mint — reads mint authority,
  freeze authority, supply and decimals. A live mint authority (supply can
  still be inflated) or a live freeze authority (balances can be frozen)
  costs points; revoked / none earns them.
- `getTokenLargestAccounts` + `getTokenSupply` — top-10 holders' share of
  supply, the concentration factor.
- Every memo links to the token's Solana explorer page.

No trading, no fund movement: this agent is research-only (the track FAQ
says research agents are just as welcome as trading ones).

## Tests

```bash
node tests/score.test.mjs   # rubric unit tests (fixtures, no network)
node tests/live.test.mjs    # live tests against the real CoinGecko API,
                            # GeckoTerminal and Solana RPC (same-day data)
```

Live tests verify shape + freshness (e.g. newest pool created within 7 days,
wSOL mint authority revoked, USDC freeze authority live) — no mocked prices.

## Screenshots

![Ranked shortlist](screenshots/report-top.png)
![One token memo](screenshots/report-memo.png)

## Known limitations (honest)

- **Holder concentration degrades on throttled public RPC.** The public
  `api.mainnet-beta.solana.com` endpoint throttles `getTokenLargestAccounts`
  from some networks (persistent 429 in this sandbox, even with retries and
  a circuit breaker). When it fails, the memo flags "holder data
  unavailable" and scores 0 on that factor — mint verification, liquidity,
  momentum and volume still work. Fix: set `SOLANA_RPC_URL` to a private
  RPC endpoint, or use a CoinGecko Analyst key (onchain token endpoints).
- **No key = no CoinGecko onchain endpoints.** Without `COINGECKO_API_KEY`,
  new-pool discovery uses GeckoTerminal's public API instead of CoinGecko's
  onchain API. Market data is still CoinGecko v3 throughout.
- **Long-tail data is noisy.** New pools can be minutes old; a high score
  means "worth a closer look", never a recommendation. This report is
  research, not investment advice.

## License

MIT — see LICENSE.
