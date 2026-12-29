# Progress

What is built, what is verified, and what comes next. Update this at the end of every part.
The spec is in [CLAUDE.md](CLAUDE.md). Deadline: 29 Dec 2026, 20:00 UTC.

## Status

| # | Part | Status |
|---|---|---|
| 1 | Pack contract and tests | Done |
| 2 | Testnet setup and deploy script | Done |
| 3 | Server (faucet, reveal) and end-to-end script | Done |
| 4 | Web app with 3D scenes, collection, proof and pitch pages | Done, still to be tried with a real wallet |
| 5 | README, LICENSE, fresh-clone test | Done |
| 6 | Code cleanup, format, lint and CI | Done |
| 7 | Vercel deployment: https://stock-packs.vercel.app | Done |
| 8 | Submission (Official Rules, DoraHacks) | Not started |

## What is built

**Contract** (`contracts/pack/`)
- `buy_pack`, `reveal`, `refund`, `get_pack`, `info`, and the `bought`, `revealed` and `refunded` events.
- Two products: a single card (10 mUSDC) and a pack of 2 or 3 cards (25 mUSDC). Each card holds one of three mock stocks.
- `reveal` transfers all three stocks every time, even zero. Stellar fixes which ledger entries a transaction may touch before the random draw, so touching only the drawn stocks would fail at random.
- Refund timeout is 60 ledgers (about 5 minutes). Reveal works before it, refund from it onward, never both.

**Setup** (`npm run setup`)
- Funds three new accounts, issues the four assets, deploys and stocks the contract, checks it with `info()` and writes `.env`. An existing `.env` is backed up first.

**Server** (`server/`)
- `POST /api/faucet` sends 100 mUSDC. It refuses accounts that already hold 100 or more, and allows 10 requests per IP per hour.
- `POST /api/reveal` is safe to retry: settled packs are read back from the chain, and simultaneous requests share one transaction.
- `GET /api/config`, an addition to the spec: public addresses for the web app, so it needs no variables of its own.

**Shared** (`shared/`)
- `contract.ts`: the contract's types. `stocks.ts`: stocks, demo prices and odds.
- `submit.ts`: sends and confirms transactions. It tries again when the network is busy or another transaction took the sequence number. `rpc.ts` waits when the RPC server is busy.

**Web** (`web/`)
- Four pages with their own addresses: `/`, `/collection`, `/proof` and `/pitch`.
- One main button that always does the next step: connect, get test XLM, accept the assets, get mUSDC, buy.
- Three.js scenes in `web/src/three/`, with no downloaded models. `web/src/art/print.ts` draws the cards and wrappers.
- Scenes load one after another and stop drawing off screen. With reduced motion, results show at once. Without WebGL, flat cards are shown.

**Vercel** (`vercel.json`)
- Two public services: `server` for `/api` and `web` for the rest. No bindings, because only the browser calls the server.
- `vercel dev` looks for a file that imports `express`, so `server/src/index.ts` does, and the routes are in `api.ts`, not `app.ts`.
- On Vercel, several copies of the server can run. Each keeps its own faucet limit.

## What is verified

On 28 Dec 2026, after the cleanup:
- 19 contract tests, 18 server tests and 10 web tests pass, and format, lint, types, clippy and the build are clean.
- A clean copy of the code ran `npm ci`, `npm run check`, `npm run setup` and `npm run test:web -- --refund` on testnet, against its own contract.
- Two copies of `npm run e2e` passed at the same time with one admin account.

On 29 Dec 2026, `vercel dev` ran the pages, the API and four real purchases, and `vercel build` passed. The full browser test, without the refund part, then passed on the live site.

Not yet tested: a real wallet extension.

Not confirmed: the $5 billion figure and the submission rules, because DoraHacks refuses automated reading.

## Decisions

- Setup is a Node script, not Stellar CLI commands as in the spec, so judges need only Node (22.18 or later).
- Three accounts: the issuer key is discarded after setup, the admin only reveals, and the faucet only sends mUSDC. To restock, run setup again.
- Transactions bid 0.01 test XLM. With the minimum fee, one expired without being included.
- The wallet kit loads only Varial, xBull, Albedo, LOBSTR, Rabet and Hana.
- `axios` is overridden to a patched version, because the one the Stellar SDK pins has known vulnerabilities.
- soroban-sdk 30 and Stellar CLI 30.1.0. Their major versions must match. Rust 1.91 or later is required.
- On Windows without the C++ Build Tools, use the `x86_64-pc-windows-gnu` Rust toolchain.
- Wallets Kit: use the stable `@creit.tech/stellar-wallets-kit` 2.8.0. The new `@stellar-wallets-kit/kit` is still a beta.

## Known limits

- Randomness is `env.prng()`: demo-grade, not a verifiable VRF.
- The admin key triggers reveal, so the server can see an outcome before it settles.
- The contract has no withdraw function. mUSDC it collects stays there, which keeps refunds covered.
- Faucet rate limits are kept in memory, so they reset when the server restarts.
- Reveals are sent one at a time from the admin account, about 5 seconds each.
- RPC servers keep about 7 days of events. After that, the proof links open the ledger that contains the reveal instead of its transaction.
- `npm audit` reports vulnerabilities in packages the wallet kit installs, mostly for wallets we do not load.
- The collection shows a user's packs among the 200 most recently sold.

## Testnet IDs and transactions

Deployed 28 Dec 2026 with `npm run setup`.

| What | Contract ID |
|---|---|
| Pack contract | `CB3NXOO7DC2QENONA6EQTFS6YYDT6GHK3IWCYOU7NATG2MCPAAUWIP4Y` |
| mUSDC | `CACCCO2XDARXRXY4SZNFUOXA46Q4YPT3CSTMNTJ6WLVHEIHLUGVK5KT3` |
| mTSLA | `CDTRWJQA7SEAVSRZNSZ3JB2S3PBQPHOEVDDPDKEF7LFUAMR3RNCLDICK` |
| mAAPL | `CA2XSAGPRVVL2TK55WPU6RNW7FMR7E3F7UERGGF6QDQXJMOWK3HKFNGE` |
| mNVDA | `CBG6XX2WY2XS44AIGEP6DWGMLCPMAQXW7OJULSDJZJF2P54FGRB3NEBY` |

| Transaction | Hash |
|---|---|
| Deploy pack contract | `4a60848460f747b146268f5f9668e2ecf405d3186565a5182c4da29d55b11323` |
| Buy a single | `e533f7c7f3d6b2fb6ce12303c96377d449501b0b637570b34249bbe7514b609f` |
| Open it: 1 card | `7969ce6075cdb2d3ff675d6390a8c7768138e46842ee240e2e86c7d96dfa6887` |
| Buy a pack | `ad2793cb3a4e2f2001d4dc0c4817f666c45b66c55c31f2fe23097bcc83c1b43d` |
| Open it: 2 cards | `560f59d70aa0d634a7643f25e1e33a4180ee0af18596dfd2a2e7a7c67aa17e03` |
| Open another: 3 cards | `5e8d261aece48af894f5fd1023b06b72d3d667d97430f9960fb8b5b75ae36313` |

First version, one stock (contract `CDF47TFD7BSWGD6XVKOPZN2AEWUX43RZJKLKECFKDQS4KDDR4UBG3TCT`):

| Transaction | Hash |
|---|---|
| Refund pack 3 | `000bd3368f763d3001b17228c91952a91dfa7fe3596d20cdcb58138271062dc3` |
