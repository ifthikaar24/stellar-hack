# StockPacks

**Rip a pack. Pull a stock.** StockPacks sells packs of trading cards on Stellar testnet. Each card holds a small
piece of mock Tesla, Apple or Nvidia stock. You pay in mock USDC, tap the pack to open it, and the stock tokens land
in your wallet.

**Live demo: [stock-packs.vercel.app](https://stock-packs.vercel.app).** The free sample needs no wallet.

Everything here is a mock with no value. StockPacks is not affiliated with Tesla, Apple or Nvidia.

![The StockPacks home page: a foil pack in front of a row of cards](docs/hero.jpg)

| Open a pack | Check any pull |
|---|---|
| ![Cards from an opened sample pack](docs/cards.jpg) | ![The proof page with recent pulls and their transactions](docs/proof.jpg) |

## Who it is for

People who are new to crypto and curious about tokenized stocks. Buying a fraction of a share on an exchange starts
with an order form. Here it starts with a pack, and the user ends up with the same things: a wallet, a payment they
signed, and stock tokens they hold themselves.

## How to run

You need [Node.js](https://nodejs.org) 22.18 or later and an internet connection. You do not need Rust, the Stellar
CLI, or any keys from us.

```sh
git clone https://github.com/ifthikaar24/stellar-hack.git
cd stellar-hack
npm install
npm run setup
npm run dev
```

- `npm run setup` creates and funds new testnet accounts, issues the mock assets, deploys the contract, fills it with
  stock, and writes `.env`. It takes about a minute. Run it once.
- `npm run dev` starts the demo. Open the address that Vite prints, usually http://localhost:5173.

### Try it

1. **Without a wallet:** tap the pack on the shop page to open a free sample. It uses the real odds, but nothing goes
   on chain.
2. **With a wallet:** install a Stellar wallet such as [Varial](https://varial.app) and switch it to **Testnet**.
   Click **Connect wallet**, then follow the main button. It gives you test XLM, adds the four assets, sends you 100
   mUSDC, and sells you a card or a pack.
3. Tap the pack to open it. **View the transaction** shows the draw on a public explorer.
4. **Collection** shows your cards. **Proof** links each pull to its transaction. **Pitch** explains the project in ten
   slides, which you can save as a PDF. Each page has its own address, such as `/proof` and `/pitch`.

### Environment variables

`npm run setup` writes all of these to `.env`, which Git ignores. See [.env.example](.env.example).

| Variable | Secret | What it is |
|---|---|---|
| `STELLAR_RPC_URL` | No | Testnet RPC server |
| `PACK_CONTRACT_ID` | No | The pack contract |
| `ASSET_ISSUER` | No | Issuer of the four mock assets |
| `ADMIN_SECRET` | Yes | Signs `reveal`. Only the server uses it |
| `FAUCET_SECRET` | Yes | Holds the test mUSDC. Only the server uses it |
| `PORT` | No | Optional. Port of the API server, 3001 by default |

### Deploy on Vercel

[vercel.json](vercel.json) deploys the website and the server as one project. Requests to `/api` go to the server, and
everything else goes to the website.

1. Run `npm run setup` on your computer, if you have not yet.
2. Import the repository on Vercel, and leave the root directory as it is.
3. Add the first five variables above, with the values from your `.env`. Do not add `PORT`.
4. Deploy.

### Tests

| Command | What it checks |
|---|---|
| `npm run check` | Everything that needs no network: format, lint, types, unit tests and the build |
| `npm test` | Only the server and web unit tests |
| `npm run e2e` | Buys and opens four products on testnet, then compares the wallet with the cards. Add `-- --refund` to test a refund, which takes about 5 minutes |
| `npm run test:web` | The whole website in Chrome on testnet, with a stand-in for the wallet extension. Needs Chrome |
| `npm run test:contract` | Contract tests. Needs [Rust](https://rustup.rs) 1.91 or later |

`wasm/stockpacks.wasm` is the prebuilt contract that setup deploys. To rebuild it, install the
[Stellar CLI](https://developers.stellar.org/docs/tools/cli) and run `npm run build:contract`.

### Changing the code

- Run `npm run format`, then `npm run check`. [GitHub Actions](.github/workflows/check.yml) runs the same check and the
  contract tests on every push to `main` and every pull request.
- Stocks, prices and odds are in [shared/stocks.ts](shared/stocks.ts). The contract has its own copy of the odds in
  [lib.rs](contracts/pack/src/lib.rs), so change both. Then rebuild the contract and run `npm run setup` again.
- The contract's types are in [shared/contract.ts](shared/contract.ts), for the server, website and scripts.

## Innovation

A token transfer or a DEX swap gives you exactly what you ordered. StockPacks turns buying a tokenized stock into a
reveal: the contract takes the payment first, draws the cards in a second transaction, and pays out real token
balances instead of collectible pictures.

What makes that work on chain:

- **Every pack is covered.** The contract sells a pack only if it could pay the best card in every slot, in any of the
  three stocks, on top of every pack still waiting to be opened.
- **No cancelling a bad draw.** Buying and drawing are separate transactions. If they were one, a buyer could make it
  fail whenever the cards were bad.
- **No stuck payments.** If a pack is not opened within 60 ledgers (about 5 minutes), only a refund is possible, and
  the buyer can take it without our server.
- **Any draw fits.** Stellar fixes which balances a transaction may touch before the draw happens. So `reveal` moves
  all three stocks every time, even when an amount is zero.

## Market fit

Tokenized real-world assets are growing quickly on Stellar. The hackathon page puts them at more than $5 billion in
2026. Cointelegraph reported
[nearly $4 billion in August, more than four times the level at the end of 2025](https://cointelegraph.com/news/stellar-tokenized-rwa-market-nears-4b-after-fourfold-2026-growth).

Newcomers still need a reason to make their first purchase. Opening packs is a habit that card collectors already
have, and here it teaches the basics along the way: connecting a wallet, accepting an asset, approving a payment and
checking it on an explorer. We have not tested this with users yet.

A version with real assets would need licensed stock tokens, verifiable randomness, and legal advice, because paid
random rewards and securities are both regulated.

## Prices and odds

| Product | Cards | Price | Average value |
|---|---|---|---|
| Single | 1 | 10 mUSDC | 7.9 mUSDC |
| Pack | 2 or 3, equal chance | 25 mUSDC | 19.75 mUSDC |

**On average, a buyer gets back less than they pay.** The website says so next to the odds.

| Card | Chance | Value |
|---|---|---|
| Dust | 60% | 2 mUSDC |
| Common | 30% | 10 mUSDC |
| Rare | 9% | 30 mUSDC |
| Grail | 1% | 100 mUSDC |

Each card is one of the three stocks, with equal chance. Demo prices per share are fixed: mTSLA 400, mAAPL 250 and
mNVDA 200 mUSDC. They are not market prices.

## How it works

```
React app --signs buy_pack--> Pack contract (Soroban) <--> mUSDC, mTSLA, mAAPL, mNVDA
    |                              ^                        (Stellar Asset Contracts)
    +--POST /api/reveal--> Express server --signs reveal--+
```

There is no database. The website reads balances, packs and pulls straight from the network.

| Folder | What is in it |
|---|---|
| [contracts/pack](contracts/pack/src/lib.rs) | The contract in Rust: `buy_pack`, `reveal`, `refund`, `get_pack`, `info` |
| [server](server/src) | Express API: the mUSDC faucet and the reveal endpoint |
| [web](web/src) | React website, with 3D scenes in Three.js and React Three Fiber |
| [shared](shared) | Contract types, stocks, odds and transaction code used by the server, website and scripts |
| [scripts](scripts) | Setup and the end-to-end tests |

| Endpoint | What it does |
|---|---|
| `GET /api/config` | Public addresses for the website |
| `POST /api/faucet {address}` | Sends 100 test mUSDC, rate limited |
| `POST /api/reveal {packId}` | Opens a pack and returns its cards and transaction. Safe to retry |

## On testnet

| Contract | ID |
|---|---|
| Pack contract | [`CB3NXOO7DC2QENONA6EQTFS6YYDT6GHK3IWCYOU7NATG2MCPAAUWIP4Y`](https://stellar.expert/explorer/testnet/contract/CB3NXOO7DC2QENONA6EQTFS6YYDT6GHK3IWCYOU7NATG2MCPAAUWIP4Y) |
| mUSDC | `CACCCO2XDARXRXY4SZNFUOXA46Q4YPT3CSTMNTJ6WLVHEIHLUGVK5KT3` |
| mTSLA | `CDTRWJQA7SEAVSRZNSZ3JB2S3PBQPHOEVDDPDKEF7LFUAMR3RNCLDICK` |
| mAAPL | `CA2XSAGPRVVL2TK55WPU6RNW7FMR7E3F7UERGGF6QDQXJMOWK3HKFNGE` |
| mNVDA | `CBG6XX2WY2XS44AIGEP6DWGMLCPMAQXW7OJULSDJZJF2P54FGRB3NEBY` |

| Transaction | Hash |
|---|---|
| Deploy the pack contract | [`4a608484…`](https://stellar.expert/explorer/testnet/tx/4a60848460f747b146268f5f9668e2ecf405d3186565a5182c4da29d55b11323) |
| Buy a pack | [`ad2793cb…`](https://stellar.expert/explorer/testnet/tx/ad2793cb3a4e2f2001d4dc0c4817f666c45b66c55c31f2fe23097bcc83c1b43d) |
| Open it: 2 cards | [`560f59d7…`](https://stellar.expert/explorer/testnet/tx/560f59d70aa0d634a7643f25e1e33a4180ee0af18596dfd2a2e7a7c67aa17e03) |
| Open another: 3 cards | [`5e8d261a…`](https://stellar.expert/explorer/testnet/tx/5e8d261aece48af894f5fd1023b06b72d3d667d97430f9960fb8b5b75ae36313) |
| Refund a pack that was never opened | [`bf17a5ca…`](https://stellar.expert/explorer/testnet/tx/bf17a5ca61557eda6ace3c0459644965313a35269ab1b824a854cdcc060fa4d1) |

These come from our own tests. `npm run setup` deploys a separate contract for you, so your copy starts with no pulls.

## Mocks and limits

**Mocked**
- mUSDC, mTSLA, mAAPL and mNVDA are test assets that we issued. No shares or dollars back them.
- Share prices are fixed for the demo.

**You have to trust us on**
- **Randomness.** The contract uses Soroban's built-in `env.prng()`. That is fine for a demo, but it is not a
  verifiable random function.
- **The draw.** Our admin key starts each reveal, so the server could see a result before it settles. Proof links show
  that a pull happened and what it paid. They do not show that the draw was fair.

**Unfinished**
- The full flow is tested automatically with a stand-in for the Varial extension, not with the extension itself.
- The contract has no withdraw function, so the mUSDC it earns stays inside.
- Reveals run one at a time, about 5 seconds each.
- Faucet limits are kept in memory and reset when the server restarts.
- The website reads the 200 most recently sold packs. Older ones do not show in Collection or Proof.
- After about 7 days, proof links open the ledger that contains the pull instead of the transaction itself.
- `npm audit` reports issues in packages that the wallet kit installs, mostly for wallets we do not load.

## License

[MIT](LICENSE). The code, cards and 3D models are original. The font is
[Mona Sans](https://github.com/github/mona-sans), under the SIL Open Font License.
