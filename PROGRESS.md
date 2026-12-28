# Progress

What is built, what is verified, and what comes next. Update this at the end of every part.
The spec is in [CLAUDE.md](CLAUDE.md). Deadline: 29 Dec 2026, 20:00 UTC.

## Status

| # | Part | Status |
|---|---|---|
| 1 | Pack contract and tests | Done |
| 2 | Testnet setup and deploy script | Done |
| 3 | Server (faucet, reveal) and end-to-end script | Done |
| 4 | Web app | Done, then redesigned in part 4b |
| 4b | Single cards, packs of 2 or 3, three stocks, 3D redesign | Done, visuals replaced in part 4c |
| 4c | Real 3D scenes, pack opening in its own section | Done, still to be tried with a real wallet |
| 5 | README, LICENSE, fresh-clone test | Done |
| 6 | Submission (Official Rules, public repo, DoraHacks) | Not started |

## Part 1: Pack contract

Built in `contracts/pack/`:
- `buy_pack`, `reveal`, `refund`, `get_pack`, and the `bought`, `revealed` and `refunded` events.
- `info()`, an addition to the spec: price, unreserved stock, refund timeout and packs sold, for the web app.
- Refund timeout is 60 ledgers (about 5 minutes). Reveal works before it, refund from it onward, never both.

Verified: 15 unit tests pass, clippy is clean, and the WASM builds.

Run the tests: `cargo test --lib`
Build the contract: `stellar contract build`

## Part 2: Testnet setup

Built:
- `npm run setup` (`scripts/setup.ts`) funds three new accounts, issues mUSDC and mTSLA, deploys the pack contract, stocks it with 100 mTSLA, checks it with `info()` and writes `.env`. An existing `.env` is backed up first.
- `wasm/stockpacks.wasm`, the prebuilt contract. Rebuild it with `npm run build:contract` after any contract change.
- `.env.example`.

Verified: setup ran on testnet from this folder and from a clean copy after `npm ci`. Types check and `npm audit` is clean.

## Part 3: Server

Built in `server/`:
- `POST /api/faucet {address}` sends 100 mUSDC. It refuses accounts that already hold 100 or more, and allows 10 requests per IP per hour.
- `POST /api/reveal {packId}` returns the tier, amount and transaction hash. It is safe to retry: settled packs are read back from the chain, and simultaneous requests share one transaction.
- `GET /api/config`, an addition to the spec: public addresses for the web app, so it needs no variables of its own.
- `npm run e2e` (`scripts/e2e.ts`): a new buyer runs trustlines, faucet, buy, reveal and a repeated reveal on testnet.
- `shared/submit.ts`: sending, confirming and retrying transactions, shared by setup and the server.

Verified: 12 server tests pass, and the end-to-end script passed on testnet, also against a new deployment in a clean copy.

`npm run e2e -- --refund` checks a real refund. It passed on testnet: reveal was refused after the timeout and the buyer got 10 mUSDC back.

Commands: `npm run server`, `npm test`, `npm run e2e`, `npm run typecheck`

## Part 4: Web app

Built in `web/`:
- One main button that always does the next step: connect, get test XLM, accept both assets, get mUSDC, buy.
- Pack opening: tear, card flip, explorer link. A failed reveal offers Retry.
- Collection: balances, and every pack with Open or Refund when it is still pending. It is read from the contract, so it survives a reload.
- Messages for a declined signature, wrong network, sold out, server down and unconfirmed transactions.
- `npm run dev` starts the server and the web app.

Verified: 5 unit tests pass. `npm run test:web` drives Chrome through the whole flow on testnet, with a stand-in for the wallet extension. `npm run dev` starts from a clean install.

Not yet tested: a real wallet extension.

## Part 4b: Three stocks and 3D redesign

This replaces parts of 1 to 4 above.

Contract and server:
- Two products: a single card (10 mUSDC) and a pack of 2 or 3 cards (25 mUSDC). Each card holds mock Tesla, Apple or Nvidia stock.
- `reveal` transfers all three stocks every time, even zero. Stellar fixes which ledger entries a transaction may touch before the random draw, so touching only the drawn stocks would fail at random.
- `shared/stocks.ts` holds the stocks, demo prices and odds for setup, server and web.
- `shared/rpc.ts` waits and retries when the public testnet RPC server is too busy.
- `.env` changed: run `npm run setup` again if yours has `USDC_ISSUER`.

Web:
- Hero "Rip a pack. Pull stock." with a foil pack between the two halves of the headline.
- Tap the pack to open it: the top tears off, the cards rise out, spread and flip. Without a purchase, the tap opens a free sample, labelled as one.
- 3D foil and cards in CSS, animated with Motion, turning toward the pointer. The toy car, laptop and chip are original drawings.
- Pick a tier in the odds table to see its three cards.

Verified: 19 contract tests, 13 server tests and 6 web tests pass. `npm run e2e` opened a single and three packs on testnet, and the wallet held exactly what the cards showed. `npm run test:web` covers the sample, a pack, a single opened later from the collection, a declined signature and failed draws. With `-- --refund` it also gets a real refund from the web page. Setup and `npm run e2e` also passed from a clean copy.

## Part 4c: Real 3D and the "Dusk" theme

This replaces the look and the CSS 3D of part 4b.

- Theme: a clear evening in apricot, shell pink and sky blue, which turns into a sunset while a pack is open. One typeface, Mona Sans.
- `web/src/three/`: Three.js scenes with React Three Fiber. Foil, cards and ribbons are original and built in code, with no downloaded files.
- Each stock is a silk ribbon shaped like a price chart: coral for mTSLA, silver blue for mAAPL, jade for mNVDA. `web/src/art/print.ts` draws the cards and wrappers, for the 3D scenes and for the flat cards in the collection.
- Hero: headline, short description and a pack in front of a curved gallery of cards. Scrolling gathers the cards behind the pack.
- Pack section: both products stand on the stage. A tap peels the strip off, the cards rise out, spread and flip, and their ribbons rise.
- The odds section shows 3D cards that turn over when another tier is picked.
- The hero cards come forward and turn when the pointer is near, and the pack follows it. Clicking the pack goes to the pack section.
- Collection: counts per tier that also filter, the best cards first, and the worth of each balance.
- Collection without a wallet, while loading or without cards: a fan of face-down cards and the button for the next step.
- Proof page, in the menu beside Shop and Collection: the ten latest pulls (your own with a wallet connected, otherwise everyone's), read by the browser from the Stellar network, each with a link to its transaction on stellar.expert. Every card in the collection has the same link.
- Pitch page: ten full-screen slides with keys, dots and "Save as PDF". The two contract numbers are read live.
- Wrapper print with clean layered waves at 1536 by 2388 pixels, a finer foil shape with exact normals, and a glossy finish.
- Smooth motion: scenes load one after another, everything is sent to the graphics chip before it is shown, ribbons bend in a shader, and sharpness drops on computers that cannot keep up.
- Scenes load after the page and stop drawing off screen. With reduced motion, results show at once. Without WebGL, flat cards are shown.

Verified: 13 server tests, 9 web tests, types and the build pass. `npm run test:web -- --refund` passed on testnet with the new pages, including a refund. Layout checked at 390, 820, 1280 and 1920 pixels, with reduced motion, and without WebGL. Not yet tested: a real wallet extension.

## Part 5: README, LICENSE and fresh-clone test

- `README.md` with screenshots in `docs/`, and `LICENSE` (MIT).
- The website retries for about 5 seconds at startup, because `npm run dev` starts it a moment before the server.

Verified: a fresh clone from GitHub ran `npm install`, `npm run setup` and `npm run dev` on testnet in under two minutes. In that copy, against its own contract, unit tests, `npm run e2e` and `npm run test:web` passed. The 19 contract tests pass.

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
