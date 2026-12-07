// Scoring unit tests — pure functions, fixed fixtures, no network.
// Run: node tests/score.test.mjs
import { scoreToken } from '../src/score.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${extra}`); }
}

const base = {
  liquidityUsd: 600_000, top10Share: 0.15,
  mintAuthorityLive: false, freezeAuthorityLive: false,
  priceChange24hPct: 10, categoryChange24hPct: 2,
  volume24hUsd: 6_000_000, marketCapUsd: 10_000_000,
  sources: {},
};

// 1. Perfect token -> 100, Worth a closer look
{
  const s = scoreToken(base);
  check('perfect token totals 100', s.total === 100, `got ${s.total}`);
  check('perfect token verdict', s.verdict === 'Worth a closer look');
  check('perfect token no flags', s.flags.length === 0, s.flags.join(','));
}

// 2. Mintable + concentrated -> capped at 44
{
  const s = scoreToken({ ...base, mintAuthorityLive: true, freezeAuthorityLive: true, top10Share: 0.6 });
  check('mintable+concentrated capped at 44', s.total === 44, `got ${s.total}`);
  check('cap flag present', s.flags.some((f) => f.includes('hard cap')));
  check('capped verdict is Pass', s.verdict === 'Pass');
}

// 3. All data missing -> 0, Pass, flags
{
  const s = scoreToken({ liquidityUsd: null, top10Share: null, mintAuthorityLive: null, freezeAuthorityLive: null, priceChange24hPct: null, categoryChange24hPct: null, volume24hUsd: null, marketCapUsd: null, sources: {} });
  check('missing data totals 0', s.total === 0, `got ${s.total}`);
  check('missing data verdict Pass', s.verdict === 'Pass');
  check('missing data flagged', s.flags.length >= 4, s.flags.join(','));
}

// 4. Band edges
{
  const s = scoreToken({ ...base, liquidityUsd: 100_000, top10Share: 0.35, volume24hUsd: 2_000_000 });
  // liquidity 18 + concentration 18 + auth 20 + momentum 15 + volume 10 = 81
  check('band edges total 81', s.total === 81, `got ${s.total}`);
  check('band edges verdict', s.verdict === 'Worth a closer look');
}

// 5. Underperforming momentum -> 5 points
{
  const s = scoreToken({ ...base, priceChange24hPct: -10, categoryChange24hPct: 2 });
  const mom = s.factors.find((f) => f.name === 'Momentum vs category');
  check('underperforming momentum scores 5', mom.points === 5, `got ${mom.points}`);
}

// 6. Mint live alone (not concentrated) -> auth 10 of 20, no cap
{
  const s = scoreToken({ ...base, mintAuthorityLive: true });
  const auth = s.factors.find((f) => f.name === 'Mint / freeze authority');
  check('mint live, freeze none scores 10', auth.points === 10, `got ${auth.points}`);
  check('no cap without concentration', s.total === 90, `got ${s.total}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
