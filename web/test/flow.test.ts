import assert from "node:assert/strict";
import { test } from "node:test";
import { type Account, type Pack, type Shop, Status, formatAmount, nextStep, packAction } from "../src/flow.ts";
import { STOCK_PRICE, TIERS } from "../src/tiers.ts";

const shop: Shop = {
  price: 100_000_000n,
  available: 2_500_000n,
  max_payout: 2_500_000n,
  refund_timeout: 60,
  packs_sold: 1n,
  ledger: 159,
};
const account: Account = { funded: true, usdc: 100_000_000n, stock: 0n };
const pack: Pack = { id: 1n, buyer: "G", status: Status.Pending, tier: 0, amount: 0n, bought_at: 100 };

test("each missing requirement has its own step", () => {
  assert.equal(nextStep(null, null, shop), "connect");
  assert.equal(nextStep("G", { funded: false, usdc: null, stock: null }, shop), "fund");
  assert.equal(nextStep("G", { ...account, usdc: null }, shop), "trustlines");
  assert.equal(nextStep("G", { ...account, stock: null }, shop), "trustlines");
  assert.equal(nextStep("G", { ...account, usdc: 99_999_999n }, shop), "faucet");
  assert.equal(nextStep("G", account, shop), "buy");
});

test("sold out wins over every other step", () => {
  const empty = { ...shop, available: 2_499_999n };
  assert.equal(nextStep(null, null, empty), "soldOut");
  assert.equal(nextStep("G", account, empty), "soldOut");
});

test("a pending pack opens before the timeout and refunds from it onward", () => {
  assert.equal(packAction(pack, shop), "open");
  assert.equal(packAction(pack, { ...shop, ledger: 160 }), "refund");
  assert.equal(packAction({ ...pack, status: Status.Revealed }, shop), null);
  assert.equal(packAction({ ...pack, status: Status.Refunded }, shop), null);
});

test("amounts are formatted for reading", () => {
  assert.equal(formatAmount(250_000n), "0.025");
  assert.equal(formatAmount(12_345_000_000n), "1,234.5");
});

test("the odds table is consistent with the stated average", () => {
  assert.equal(TIERS.reduce((sum, tier) => sum + tier.odds, 0), 100);
  for (const tier of TIERS) assert.ok(Math.abs(Number(tier.amount) * STOCK_PRICE - tier.value) < 1e-9);
  assert.equal(TIERS.reduce((sum, tier) => sum + tier.odds * tier.value, 0) / 100, 7.9);
});
