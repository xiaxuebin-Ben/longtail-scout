# Longtail Scout — PLAN

## The track (verified from the official listing page, 2026-12-07 11:42 CST)

- Track: Long Tail: AI Agents with CoinGecko Data (Superteam Earn)
  https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/
- Prizes: 1st $3,000 USDC + 1-yr CoinGecko API Lite ($5,988); 2nd $2,000 + Lite;
  3rd $1,250 + Lite; 4th/5th Analyst plan only (no cash). USDC paid by Superteam
  through Earn. Results Dec 22, 2026.
- Deadline: Dec 16, 2026 07:59 CST (Dec 15 23:59 UTC). Build window Dec 1–15.
- Judging (no weights published — five qualitative criteria):
  Usefulness (real problem, would someone use it next week?) · CoinGecko data at
  work (data drives the product, used well) · Execution (works end to end, a judge
  can run it from the README) · Solana integration (meaningful: onchain data,
  wallets, payments, programs, Actions/Blinks) · Design and demo (clear UX, clear
  3-minute story). Track lens: does it act reliably on its own, and are its
  answers grounded in data?
- Deliverables: live link or repo link; public GitHub repo; demo video ≤3 min
  (YouTube/Loom/X, viewable by link — no on-camera presenter requirement, a screen
  recording suffices); README with setup + .env.example (no real keys), "How
  CoinGecko API is used" + "How Solana is used" sections, 2–4 screenshots/GIFs,
  attribution per the CoinGecko attribution guide.
- Eligibility: individuals and teams worldwide, subject to Superteam Earn terms +
  CoinGecko regional eligibility. **China is NOT on CoinGecko's Excluded Countries
  List** (verified 2026-12-07 from support.coingecko.com/articles/1193865412-excluded-countries-list:
  20 countries + 3 Ukrainian regions; China absent). AI explicitly encouraged
  (CoinGecko MCP, Docs MCP, Agent Skill). Agent need not trade; may move funds.
- API key form: https://tally.so/r/4arjxO, deadline Dec 13 07:59 CST
  (Dec 12 23:59 UTC). Gives an Analyst key (500k calls, 500 RPM) free until
  Dec 31. Missing the form does NOT block submission.
- **Open risk (honest):** Superteam/Solana-sponsored USDC wins normally require
  KYC (Sumsub, inferred) + a payment form, ~7 days. Whether Sumsub accepts China
  residents is UNVERIFIED. It does not block building; it matters only if Ben wins.
- **No discrepancies** with the midday scan findings. One note: the listing's
  "Long Tail Builder Kit" is a reference build — the listing explicitly says a
  template/starter/Builder-Kit recipe with a new skin and little else is NOT
  considered for prizes, so this project does NOT copy it; it is built from
  scratch on Ben's own proven patterns.

## The product — Longtail Scout

One sentence: a Solana long-tail token due-diligence agent that screens newly
active Solana tokens against a published rubric, verifies each one onchain, and
writes a ranked shortlist with one evidence-linked memo per token.

Who it is for: a Solana trader/researcher who wants a daily shortlist of
long-tail tokens worth a closer look, without reading fifty pool pages — and
wants every number traceable to its source, not invented.

How it works (one run, unattended, deterministic given the same data):
1. **Discover** candidates — trending Solana tokens (CoinGecko v3
   /search/trending + /coins/markets, category solana-ecosystem) and newly
   created Solana pools (CoinGecko onchain /onchain/networks/solana/pools/new
   when a key is present; GeckoTerminal public API — CoinGecko's own DEX data
   service, no key — as fallback).
2. **Deep-dive** each candidate — live price/market data (v3), pool liquidity
   and price action (onchain), holder concentration (Solana RPC
   getTokenLargestAccounts), and onchain verification (Solana RPC
   getAccountInfo on the mint: mint authority still live? freeze authority
   still live? supply/decimals).
3. **Score** deterministically on a published 0–100 rubric (liquidity,
   holder concentration, mint/freeze-authority risk, momentum vs category,
   pool age, volume). Every factor names its source. No LLM, no invented
   numbers — the Delphi lesson: a deterministic brain with evidence links.
4. **Report** — a ranked shortlist (top 10) + one short memo per token, as a
   static HTML report and JSON, every figure linked to its CoinGecko /
   GeckoTerminal / Solana explorer source.

## Why this fits the judging

- Usefulness: a specific user, a daily shortlist they would actually read.
- CoinGecko data at work: prices, markets, trending, onchain pools drive every
  decision; the Analyst key (when present) unlocks the onchain megafilter/new
  pools endpoints — the code uses them only when the key exists.
- Execution: `node scout.js` runs from the README with NO key at all
  (unauthenticated v3 + public Solana RPC + GeckoTerminal fallback), so a judge
  can run it immediately; `COINGECKO_API_KEY` (Demo or Analyst) raises limits
  and unlocks onchain endpoints.
- Solana integration: real RPC verification (mint/freeze authority, supply,
  largest holders) + onchain pool data — not decorative.
- Design/demo: one HTML report, one CLI, 3-minute screen-recorded demo.

## Tech

- Node.js (v24 in this VM; requires ≥22), **stdlib only** — global fetch, no
  npm install, no build step. Same pattern as the Delphi evidence miner and the
  Twilio brain: small modules, deterministic rules, honest limits.
- No private keys anywhere. No trading, no fund movement (the track allows it
  but this agent is research-only — safer, and the FAQ says research agents are
  just as welcome).
- Files: scout.js (CLI) · src/coingecko.js · src/geckoterminal.js ·
  src/solana.js · src/score.js · src/scout.js · src/report.js ·
  tests/live.test.mjs (real API, same-day) · tests/score.test.mjs (fixtures).

## Authorship

Designed by Ben (Ben Xia), implemented with assistance from Muse. Ben is
design lead and can explain the product in one paragraph (see README).

## Timeline

- Dec 7: rules verified, design, build, live-data tests.
- Dec 8–9: polish, screenshots, README, demo script.
- Dec 13 07:59 CST: Ben fills the API-key form (Analyst key).
- Dec 13–14: re-test with the Analyst key (onchain endpoints), final report.
- Dec 15: Ben records the ≤3-min demo video; creates the public GitHub repo;
  submits via the track listing by Dec 16 07:59 CST.
- Dec 22: results.

## Ben's to-dos (not mine)

1. API form by Dec 13 07:59 CST: https://tally.so/r/4arjxO (Superteam profile
   link + country = China). Optional: create a free CoinGecko account and put a
   Demo key in .env as COINGECKO_API_KEY before then — the agent runs without
   one, but the key unlocks onchain endpoints and higher limits.
2. Create the empty public GitHub repo (e.g. xiaxuebin-Ben/longtail-scout) and
   tell Muse to push.
3. Record the ≤3-min demo video (screen recording is enough) and submit via the
   track listing by Dec 16 07:59 CST.
