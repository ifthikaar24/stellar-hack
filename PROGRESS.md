# Progress

What is built, what is verified, and what comes next. Update this at the end of every part.
The spec is in [CLAUDE.md](CLAUDE.md). Deadline: 29 Dec 2026, 20:00 UTC.

## Status

| # | Part | Status |
|---|---|---|
| 1 | Pack contract and tests | Done |
| 2 | Testnet setup and deploy script | Not started |
| 3 | Server (faucet, reveal) and end-to-end script | Not started |
| 4 | Web app | Not started |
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

## Decisions

- soroban-sdk 30 and Stellar CLI 30.1.0. Their major versions must match. Rust 1.91 or later is required.
- On Windows without the C++ Build Tools, use the `x86_64-pc-windows-gnu` Rust toolchain.
- Wallets Kit: use the stable `@creit.tech/stellar-wallets-kit` 2.8.0. The new `@stellar-wallets-kit/kit` is still a beta.

## Known limits

- Randomness is `env.prng()`: demo-grade, not a verifiable VRF.
- The admin key triggers reveal, so the server can see an outcome before it settles.
- The contract has no withdraw function. mUSDC it collects stays there, which keeps refunds covered.

## Testnet IDs and transactions

None yet.
