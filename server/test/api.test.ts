import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { type TestContext, test } from "node:test";
import { Asset, Keypair } from "@stellar/stellar-sdk";
import { type ContractPack, Product, Status } from "../../shared/contract.ts";
import { STOCKS, formatAmount } from "../../shared/stocks.ts";
import { createApp } from "../src/api.ts";
import type { Chain } from "../src/chain.ts";
import { RateLimiter } from "../src/limiter.ts";
import { createQueue } from "../src/queue.ts";

const issuer = Keypair.random().publicKey();
const buyer = Keypair.random().publicKey();
const config = {
  trustProxy: false,
  rpcUrl: "http://rpc.invalid",
  contractId: "C",
  usdc: new Asset("mUSDC", issuer),
  stocks: STOCKS.map(({ code }) => new Asset(code, issuer)),
};

const pending: ContractPack = {
  buyer,
  product: Product.Pack,
  paid: 250_000_000n,
  status: Status.Pending,
  cards: [],
  bought_at: 100,
};
const revealed: ContractPack = {
  ...pending,
  status: Status.Revealed,
  cards: [
    { stock: 0, tier: 3, amount: 750_000n },
    { stock: 2, tier: 1, amount: 100_000n },
    { stock: 0, tier: 0, amount: 0n },
  ],
};
const cards = [
  { stock: "mTSLA", tier: "Rare", amount: "0.075" },
  { stock: "mNVDA", tier: "Dust", amount: "0.01" },
];

/** A chain with one pending pack that holds two cards. */
function fakeChain(overrides: Partial<Chain> = {}) {
  let pack = pending;
  const calls = { reveal: 0, sendUsdc: 0 };
  const chain: Chain = {
    info: async () => ({
      single_price: 100_000_000n,
      pack_price: 250_000_000n,
      cards_available: 3,
      refund_timeout: 60,
      packs_sold: 1n,
    }),
    latestLedger: async () => 110,
    getPack: async (id) => (id === 1n ? pack : null),
    balance: async () => 0n,
    reveal: async () => {
      calls.reveal++;
      await new Promise((resolve) => setTimeout(resolve, 20));
      pack = revealed;
      return { pack, txHash: "live" };
    },
    findRevealTx: async () => "from-events",
    sendUsdc: async () => {
      calls.sendUsdc++;
      return "paid";
    },
    ...overrides,
  };
  return { chain, calls, setPack: (next: ContractPack) => (pack = next) };
}

async function start(t: TestContext, chain: Chain, overrides: Partial<typeof config> = {}) {
  const listener = createApp({ ...config, ...overrides }, chain).listen(0);
  await new Promise((resolve) => listener.once("listening", resolve));
  t.after(() => listener.close());
  const base = `http://localhost:${(listener.address() as AddressInfo).port}`;
  return async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(base + path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
}

test("reveal returns the cards and transaction, without the empty slot", async (t) => {
  const { chain } = fakeChain();
  const post = await start(t, chain);
  assert.deepEqual(await post("/api/reveal", { packId: "1" }), {
    status: 200,
    body: { packId: "1", cards, txHash: "live" },
  });
});

test("retrying a reveal returns the same outcome without a second transaction", async (t) => {
  const { chain, calls } = fakeChain();
  const post = await start(t, chain);
  await post("/api/reveal", { packId: 1 });
  const again = await post("/api/reveal", { packId: 1 });
  assert.deepEqual(again.body, { packId: "1", cards, txHash: "from-events" });
  assert.equal(calls.reveal, 1);
});

test("simultaneous reveals of one pack share a transaction", async (t) => {
  const { chain, calls } = fakeChain();
  const post = await start(t, chain);
  const results = await Promise.all([1, 2, 3].map(() => post("/api/reveal", { packId: 1 })));
  assert.ok(results.every(({ status, body }) => status === 200 && body.cards.length === 2));
  assert.equal(calls.reveal, 1);
});

test("a reveal that landed but was lost track of still returns the outcome", async (t) => {
  const fake = fakeChain({
    reveal: async () => {
      fake.setPack(revealed);
      throw new Error("connection lost");
    },
  });
  const post = await start(t, fake.chain);
  const { status, body } = await post("/api/reveal", { packId: 1 });
  assert.equal(status, 200);
  assert.equal(body.txHash, "from-events");
});

test("a failed reveal can be retried and hides internal details", async (t) => {
  t.mock.method(console, "error", () => {});
  let fail = true;
  const { chain } = fakeChain();
  const succeed = chain.reveal;
  chain.reveal = async (id) => {
    if (fail) throw new Error("secret detail");
    return succeed(id);
  };
  const post = await start(t, chain);
  const first = await post("/api/reveal", { packId: 1 });
  assert.equal(first.status, 502);
  assert.ok(!JSON.stringify(first.body).includes("secret detail"));
  fail = false;
  assert.equal((await post("/api/reveal", { packId: 1 })).status, 200);
});

test("reveal explains why it cannot proceed", async (t) => {
  const cases: [string, Partial<Chain>, unknown, number, string][] = [
    ["unknown pack", {}, 2, 404, "pack_not_found"],
    ["bad ID", {}, "abc", 400, "invalid_pack_id"],
    ["zero ID", {}, 0, 400, "invalid_pack_id"],
    ["timed out", { latestLedger: async () => 160 }, 1, 409, "reveal_expired"],
    [
      "one trustline missing",
      { balance: async (_, { code }) => (code === "mNVDA" ? null : 0n) },
      1,
      409,
      "missing_trustline",
    ],
    ["refunded", { getPack: async () => ({ ...pending, status: Status.Refunded }) }, 1, 409, "refunded"],
  ];
  for (const [name, overrides, packId, status, code] of cases) {
    const { chain, calls } = fakeChain(overrides);
    const post = await start(t, chain);
    const response = await post("/api/reveal", { packId });
    assert.equal(response.status, status, name);
    assert.equal(response.body.error.code, code, name);
    assert.equal(calls.reveal, 0, name);
  }
});

test("faucet sends mUSDC", async (t) => {
  const { chain } = fakeChain();
  const post = await start(t, chain);
  assert.deepEqual(await post("/api/faucet", { address: buyer }), {
    status: 200,
    body: { amount: "100", txHash: "paid" },
  });
});

test("faucet refuses bad requests without paying", async (t) => {
  const cases: [string, Partial<Chain>, unknown, number, string][] = [
    ["bad address", {}, { address: "nope" }, 400, "invalid_address"],
    ["no body", {}, "", 400, "invalid_address"],
    ["broken JSON", {}, "{", 400, "bad_request"],
    ["no trustline", { balance: async () => null }, { address: buyer }, 409, "missing_trustline"],
    ["rich", { balance: async () => 1_000_000_000n }, { address: buyer }, 429, "balance_too_high"],
  ];
  for (const [name, overrides, body, status, code] of cases) {
    const { chain, calls } = fakeChain(overrides);
    const post = await start(t, chain);
    const response = await post("/api/faucet", body);
    assert.equal(response.status, status, name);
    assert.equal(response.body.error.code, code, name);
    assert.equal(calls.sendUsdc, 0, name);
  }
});

test("faucet is rate limited per IP", async (t) => {
  const { chain, calls } = fakeChain();
  const post = await start(t, chain);
  for (let i = 0; i < 10; i++) assert.equal((await post("/api/faucet", { address: buyer })).status, 200);
  assert.equal((await post("/api/faucet", { address: buyer })).status, 429);
  assert.equal(calls.sendUsdc, 10);
});

test("visitors behind a trusted proxy each have their own faucet limit", async (t) => {
  const claim = async (trustProxy: boolean) => {
    const post = await start(t, fakeChain().chain, { trustProxy });
    const from = (ip: string) => post("/api/faucet", { address: buyer }, { "x-forwarded-for": ip });
    for (let i = 0; i < 10; i++) await from("203.0.113.1");
    return (await from("203.0.113.2")).status;
  };
  assert.equal(await claim(true), 200);
  assert.equal(await claim(false), 429, "an untrusted header must not get around the limit");
});

test("rate limiter resets after its window", () => {
  const limiter = new RateLimiter(1, 1000);
  assert.equal(limiter.allow("a", 0), true);
  assert.equal(limiter.allow("a", 999), false);
  assert.equal(limiter.allow("b", 999), true);
  assert.equal(limiter.allow("a", 1000), true);
});

test("queue runs tasks one at a time and survives failures", async () => {
  const enqueue = createQueue();
  const log: string[] = [];
  const task =
    (name: string, fails = false) =>
    async () => {
      log.push(`start ${name}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.push(`end ${name}`);
      if (fails) throw new Error(name);
    };
  const first = enqueue(task("a", true));
  const second = enqueue(task("b"));
  await assert.rejects(first);
  await second;
  assert.deepEqual(log, ["start a", "end a", "start b", "end b"]);
});

test("amounts are formatted without trailing zeros", () => {
  assert.equal(formatAmount(50_000n), "0.005");
  assert.equal(formatAmount(2_500_000n), "0.25");
  assert.equal(formatAmount(100_000_000n), "10");
  assert.equal(formatAmount(12_345_000_000n), "1,234.5");
  assert.equal(formatAmount(0n), "0");
});
