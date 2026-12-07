# Demo video script — Longtail Scout (≤ 3 minutes, screen recording)

The listing asks for a demo video of up to 3 minutes (YouTube, Loom or X,
viewable by anyone with the link). **No on-camera presenter is required** —
a screen recording with voiceover is enough. Record on your own machine,
where the browser and terminal are available.

## Before recording

1. In the repo folder, run a fresh scout run so the report is today's:
   `node scout.js` (takes ~2 minutes, no key needed).
2. Open `data/report-YYYY-MM-DD.html` in your browser.
3. Take the two README screenshots while you are here (2 minutes):
   - `screenshots/report-top.png` — the top of the report (title + first memo).
   - `screenshots/report-memo.png` — one full memo card (the top-scored token).
   Save them into the repo, then `git add` + commit + push (see below).

## Shot list (2m30s)

| Time | What to show | What to say |
| --- | --- | --- |
| 0:00–0:15 | Terminal: `node scout.js` running, candidates appearing | "Longtail Scout is a due-diligence agent for long-tail Solana tokens. It runs on its own: it discovers candidates, checks each one onchain, and writes a ranked shortlist." |
| 0:15–0:45 | The run finishing; open the HTML report | "Every token gets a score out of 100 on a published rubric — liquidity, holder concentration, mint and freeze authority, momentum, volume. No number is invented; each one links to its source." |
| 0:45–1:30 | Scroll the top memo (the highest-scored token); click a source link (CoinGecko) and the explorer link | "Here is the top token. Its mint authority is revoked, its freeze authority is none, liquidity is about a million dollars. Click the source and you land on the CoinGecko page the number came from; click the mint and you land on the Solana explorer." |
| 1:30–2:00 | A lower-scored memo (mint authority LIVE) | "And here is one it rejects: the mint authority is still live, so supply can still be inflated. The agent caps it — it can never reach the top of the list." |
| 2:00–2:20 | Terminal: `node scout.js memo <mint>` for one token | "You can also ask about one token by its mint address — same rubric, same evidence links." |
| 2:20–2:30 | README on screen (How CoinGecko API is used / How Solana is used) | "It runs with no API key at all. A CoinGecko key unlocks the onchain endpoints. The repo is public; the README has the setup." |

## After recording

1. Upload to YouTube (unlisted is fine) or Loom; copy the link.
2. Push the repo (see README / handoff) if not already pushed.
3. Submit via the track listing
   https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/
   before **Dec 16 07:59 CST**: repo link + demo video link + short description.
