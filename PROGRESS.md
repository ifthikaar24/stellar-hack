# Progress

What is built, what is verified, and what comes next. Update this at the end of every part.
The spec is in [CLAUDE.md](CLAUDE.md). Deadline: 29 Dec 2026, 20:00 UTC.

## Status

| # | Part | Status |
|---|---|---|
| 1 | Pack contract and tests | Done |
| 2 | Testnet setup and deploy script | Done |
| 3 | Server (faucet, reveal) and end-to-end script | Done |
| 4 | Web app | Done, still to be tried with a real wallet |
| 5 | README, LICENSE, fresh-clone test | Not started |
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

Not yet tested: a real wallet extension, and refunding from the web page.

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
- RPC servers keep only recent events, so an old pack's reveal may come back without its transaction hash.
- `npm audit` reports vulnerabilities in packages the wallet kit installs, mostly for wallets we do not load.
- The collection shows a user's packs among the 200 most recently sold.

## Testnet IDs and transactions

Deployed 28 Dec 2026 with `npm run setup`.

| What | Contract ID |
|---|---|
| Pack contract | `CDF47TFD7BSWGD6XVKOPZN2AEWUX43RZJKLKECFKDQS4KDDR4UBG3TCT` |
| mUSDC | `CCRMPEAUVGDSXDGXLY5XUQMXY6DFNT5GYKWYVO4NK6EKHZSMNU642AJE` |
| mTSLA | `CBOEKBKEIZKPFCKJE5BQXMLHKOMRABQBUCL46BTF3FXOE6LLABY4SUPB` |

| Transaction | Hash |
|---|---|
| Deploy pack contract | `291a61eba5e03a01ff920d87b97d32c7d2b75b7f6bede414925779fd29ef40dd` |
| Stock it with mTSLA | `9667b2e37e124477bb531b2b0e6c30128c39827e4f6ce0ffbf3c9e30098cec49` |
| Buy pack 1 | `ba466695029dbaed3503605a4a51a2ab7ed4ec820aa62feeab19ac2c3dd7a177` |
| Reveal pack 1 (Dust) | `10cc8a04e2f9c71d7326e0d66787b399b1e946fb13417b6f4137c43075998c06` |
| Refund pack 3 | `000bd3368f763d3001b17228c91952a91dfa7fe3596d20cdcb58138271062dc3` |
