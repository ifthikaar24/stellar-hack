# StockPacks (working name)

## What we are building
Trading-card-style pack opening on Stellar **testnet**. A user pays mock USDC (mUSDC), opens a pack, and keeps the mock tokenized Tesla stock (mTSLA) on the card. Mock assets only, no real money. Not affiliated with Tesla, Inc. Do not use FIFA names, logos or card designs.

## Hackathon: Stellar Hacks: Full Orbit
- Deadline: 29 Dec 2026 20:00 UTC (30 Dec, 1:30 AM IST). Confirm on the hackathon page.
- Theme and tech: none required. Testnet is allowed.
- Judging (out of 100): working product 30, innovation 25, market fit 25, code quality 20. Ties go to the higher Working product score. Anything judges cannot confirm counts as not done.
- Required: public open-source repo (GitHub, GitLab or Bitbucket) with full source, a LICENSE file, and a clear README covering what it does, who it is for, and how to run it. Say what is unfinished or mocked.
- Required: contract IDs or a few transaction hashes, testnet is fine.
- Required: a "How to run" section (or AGENTS.md) with setup steps, environment variables (no secrets), and one command that starts the demo. A live link is optional.
- Only work done during the hackathon is scored. (Team rule: use original code and art.)
- Submit the BUIDL on DoraHacks. Demo video is optional.
- Official Rules: not yet read. Check eligibility before submitting.

## Stack
- `contracts/`: Rust, Soroban (`soroban-sdk`)
- `server/`: Node.js, Express, TypeScript, `@stellar/stellar-sdk`
- `web/`: React, Vite, TypeScript, Stellar Wallets Kit (Varial, formerly Freighter)
- `scripts/`: Stellar CLI setup and deploy
- No database. The chain is the source of truth.

Check current official Stellar docs for versions and APIs before writing code. Do not rely on memory.

## Architecture
```
React app --sign buy_pack--> Pack contract (Soroban) --> mUSDC / mTSLA (Stellar Asset Contracts)
    |                              ^
    +--POST /api/reveal--> Express server (admin key) --reveal--+
```

## Contract
- `__constructor(admin, usdc, stock, price)`
- `buy_pack(buyer) -> pack_id`: buyer auth, take payment, reserve the max payout, store a pending pack.
- `reveal(pack_id)`: **admin auth only**, pending only, roll with `env.prng()`, transfer mTSLA, release the reservation.
- `refund(pack_id)`: buyer auth, pending only, after a timeout in ledgers.
- `get_pack(pack_id) -> {buyer, status, tier, amount, bought_at}`
- Events: `bought`, `revealed`, `refunded`.

Rules:
- `buy_pack` fails if the unreserved mTSLA balance is below the max payout.
- Never buy and reveal in one transaction: a buyer could revert bad outcomes.
- A pack settles exactly once. `reveal` works only while the pack is pending and before the refund timeout. `refund` works only while pending and after the timeout. Each path sets a final status and releases the reservation. Test both orders.
- Extend storage TTL.
- Randomness is demo-grade, not a verifiable VRF. The admin key triggers reveal, so the server can see an outcome before it settles. Say both in the README.

## Pack table
Pack price 10 mUSDC. Demo stock price fixed at 400 mUSDC per mTSLA.

| Tier | Odds (of 10,000) | mTSLA | Value |
|---|---|---|---|
| Dust | 6000 | 0.005 | 2 |
| Common | 3000 | 0.025 | 10 |
| Rare | 900 | 0.075 | 30 |
| Grail | 100 | 0.25 | 100 |

Expected value is 7.9 mUSDC per pack, so buyers lose 2.1 on average. Say this plainly in the README. Show the odds in the UI.

## Server
- `POST /api/faucet {address}`: send test mUSDC, rate limited.
- `POST /api/reveal {packId}`: submit `reveal`, return tier, amount and tx hash. Safe to retry.
- Admin secret in `.env` only. Commit `.env.example`.

## Web
Connect wallet → add mUSDC and mTSLA trustlines → get test mUSDC → buy → tear and flip animation → show card and explorer link → holdings page. Handle rejected signature, missing trustline, sold out and reveal failure (retry button).

## Build order (finish and verify each step first)
1. Contract with tests: buy, reveal, double reveal, wrong caller, insufficient inventory, refund, reveal-after-timeout, refund-after-reveal.
2. Deploy script: issue assets, deploy, fund the contract. Write IDs to `.env`.
3. Server endpoints, then one full buy and reveal from a script.
4. Web flow.
5. README: how to run, contract IDs, tx hashes, limits, mocks, innovation, market fit. `npm run dev` starts server and web.

## Innovation and market fit (README sections)
- Innovation: what is new compared with a plain token transfer or a DEX. Turning a tokenized-stock purchase into a reveal is the idea. State it in one or two sentences.
- Market fit: crypto newcomers getting a first taste of tokenized stocks, on testnet. Context from the hackathon page: real-world assets on Stellar grew to more than $5 billion in 2026. Cite that page.

## Submission checklist
- README states what it does, who it is for, and how it fits the innovation and market-fit criteria. It has a "How to run" section.
- `LICENSE` file in the repo (open source).
- `npm run setup` creates and funds fresh testnet accounts, issues assets, deploys and writes `.env`, so judges need none of our secrets. Then `npm run dev` starts everything.
- Test both commands from a fresh clone.
- List environment variables (no secrets), contract IDs and tx hashes.
- README lists mocks and limits: mock USDC and mTSLA, demo randomness, admin-triggered reveal, not affiliated with Tesla.
- Read the Official Rules before submitting.
- Public repo on GitHub.
- Submit the BUIDL on DoraHacks. Demo video is optional.

**Stretch, only after step 5:** gift packs, `buy_pack(buyer, recipient)`, where the recipient receives the stock.
