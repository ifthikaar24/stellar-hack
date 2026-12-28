import assert from "node:assert/strict";
import { test } from "node:test";
import { STOCKS, TIERS } from "../../shared/stocks.ts";
import { Product, Status } from "../../shared/contract.ts";
import {
  type Account,
  type Pack,
  type Shop,
  amountFor,
  latestPulls,
  nextStep,
  ownedCards,
  packAction,
  timeAgo,
} from "../src/flow.ts";
import { pageAt } from "../src/pages.ts";
import { sampleCards } from "../src/sample.ts";

const shop: Shop = {
  single_price: 100_000_000n,
  pack_price: 250_000_000n,
  cards_available: 3,
  refund_timeout: 60,
  packs_sold: 1n,
  ledger: 159,
};
const account: Account = { funded: true, usdc: 250_000_000n, stocks: [0n, 0n, 0n] };
const pack: Pack = {
  id: 1n,
  buyer: "G",
  product: Product.Pack,
  paid: 250_000_000n,
  status: Status.Pending,
  cards: [],
  bought_at: 100,
  changed_at: 100,
};
const { Single } = Product;

test("each missing requirement has its own step", () => {
  const step = (address: string | null, value: Account | null) => nextStep(address, value, shop, Product.Pack);
  assert.equal(step(null, null), "connect");
  assert.equal(step("G", { funded: false, usdc: null, stocks: [null, null, null] }), "fund");
  assert.equal(step("G", { ...account, usdc: null }), "trustlines");
  assert.equal(step("G", { ...account, stocks: [0n, null, 0n] }), "trustlines");
  assert.equal(step("G", { ...account, usdc: 249_999_999n }), "faucet");
  assert.equal(step("G", account), "buy");
});

test("a single needs less money and less stock than a pack", () => {
  assert.equal(nextStep("G", { ...account, usdc: 100_000_000n }, shop, Single), "buy");
  assert.equal(nextStep("G", account, { ...shop, cards_available: 2 }, Product.Pack), "soldOut");
  assert.equal(nextStep("G", account, { ...shop, cards_available: 2 }, Single), "buy");
  assert.equal(nextStep(null, null, { ...shop, cards_available: 0 }, Single), "soldOut");
});

test("a pending pack opens before the timeout and refunds from it onward", () => {
  assert.equal(packAction(pack, shop), "open");
  assert.equal(packAction(pack, { ...shop, ledger: 160 }), "refund");
  assert.equal(packAction({ ...pack, status: Status.Revealed }, shop), null);
  assert.equal(packAction({ ...pack, status: Status.Refunded }, shop), null);
});

test("latest pulls are opened packs, the last opened first", () => {
  const opened = { ...pack, status: Status.Revealed };
  const packs: Pack[] = [
    { ...opened, id: 1n, changed_at: 130 },
    { ...pack, id: 2n, changed_at: 140 },
    { ...pack, id: 3n, status: Status.Refunded, changed_at: 150 },
    { ...opened, id: 4n, changed_at: 120 },
    { ...opened, id: 5n, changed_at: 130 },
  ];
  assert.deepEqual(
    latestPulls(packs, 2).map(({ id }) => id),
    [5n, 1n],
  );
});

test("time is estimated from ledgers", () => {
  assert.equal(timeAgo(3), "just now");
  assert.equal(timeAgo(12), "about 1 minute ago");
  assert.equal(timeAgo(719), "about 59 minutes ago");
  assert.equal(timeAgo(1440), "about 2 hours ago");
  assert.equal(timeAgo(17_280), "about 1 day ago");
});

test("owned cards come from opened packs, the best tier first", () => {
  const card = (tier: number) => ({ stock: 0, tier, amount: 1n });
  const packs: Pack[] = [
    { ...pack, id: 3n, status: Status.Refunded },
    { ...pack, id: 2n, status: Status.Revealed, cards: [card(1), card(3), card(0)] },
    { ...pack, id: 1n, status: Status.Revealed, cards: [card(4), card(1), card(1)] },
  ];
  const owned = ownedCards(packs).map(({ pack, tier }) => [Number(pack.id), tier]);
  assert.deepEqual(owned, [
    [1, 4],
    [2, 3],
    [2, 1],
    [1, 1],
    [1, 1],
  ]);
});

test("the odds match the stated averages", () => {
  assert.equal(
    TIERS.reduce((sum, tier) => sum + tier.odds, 0),
    100,
  );
  const average = TIERS.reduce((sum, tier) => sum + tier.odds * tier.value, 0) / 100;
  assert.equal(average, 7.9);
  assert.equal(average * 2.5, 19.75);
});

test("most packs are worth less than they cost", () => {
  let behind = 0;
  for (const a of TIERS)
    for (const b of TIERS) {
      const two = (a.odds * b.odds) / 10_000;
      if (a.value + b.value < 25) behind += two / 2;
      for (const c of TIERS) if (a.value + b.value + c.value < 25) behind += (two * c.odds) / 200;
    }
  assert.ok(behind > 0.7, String(behind));
});

test("samples follow the same rules as real packs", () => {
  for (let i = 0; i < 200; i++) {
    assert.equal(sampleCards(Single).length, 1);
    const cards = sampleCards(Product.Pack);
    assert.ok(cards.length === 2 || cards.length === 3);
    for (const card of cards) {
      const { price } = STOCKS.find(({ code }) => code === card.stock)!;
      const { value } = TIERS.find(({ name }) => name === card.tier)!;
      assert.equal(card.amount, amountFor(value, price));
    }
  }
});

test("addresses lead to pages, and unknown ones to the shop", () => {
  const pages = ["/", "/collection", "/proof", "/pitch/", "/nope"].map(pageAt);
  assert.deepEqual(pages, ["shop", "collection", "proof", "pitch", "shop"]);
});
