/**
 * Runs the whole flow on testnet with a new buyer: trustlines, faucet, buy,
 * reveal, and a repeated reveal. It starts its own server on a free port.
 *
 * With `--refund` it leaves the pack unrevealed and refunds it after the
 * timeout instead, which takes about five minutes.
 */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { Address, Contract, Keypair, Operation, nativeToScVal, scValToNative } from "@stellar/stellar-sdk";
import { createApp } from "../server/src/app.ts";
import { connect } from "../server/src/chain.ts";
import { config } from "../server/src/config.ts";
import { PatientServer } from "../shared/rpc.ts";
import { submit } from "../shared/submit.ts";

/** Matches `Product` in the contract. */
const Product = { Single: 0, Pack: 1 };

const server = new PatientServer(config.rpcUrl);
const chain = connect(config);
const listener = createApp(config, chain).listen(0);
await new Promise((resolve) => listener.once("listening", resolve));
const base = `http://localhost:${(listener.address() as AddressInfo).port}`;

async function post(path: string, body: object) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, 200, `${path}: ${JSON.stringify(result)}`);
  return result;
}

try {
  const buyer = Keypair.random();
  const address = buyer.publicKey();
  await server.fundAddress(address);
  console.log(`Buyer   ${address}`);

  await submit(
    server,
    [config.usdc, ...config.stocks].map((asset) => Operation.changeTrust({ asset })),
    [buyer],
  );
  const faucet = await post("/api/faucet", { address });
  console.log(`Faucet  ${faucet.txHash}`);
  assert.equal(await chain.balance(address, config.usdc), 1_000_000_000n);

  const packContract = new Contract(config.contractId);
  if (process.argv.includes("--refund")) {
    await checkRefund();
  } else {
    // One single and three packs, because a reveal must work whatever it draws.
    const totals = new Map<string, bigint>();
    for (const product of [Product.Single, Product.Pack, Product.Pack, Product.Pack]) {
      for (const { stock, amount } of await buyAndReveal(product)) {
        totals.set(stock, (totals.get(stock) ?? 0n) + BigInt(Math.round(Number(amount) * 1e7)));
      }
    }
    for (const asset of config.stocks) {
      assert.equal(await chain.balance(address, asset), totals.get(asset.code) ?? 0n, asset.code);
    }
    console.log("The wallet holds exactly what the cards showed");
  }
  console.log("Passed");

  async function buy(product: number) {
    const operation = packContract.call(
      "buy_pack",
      new Address(address).toScVal(),
      nativeToScVal(product, { type: "u32" }),
    );
    const bought = await submit(server, [operation], [buyer], { soroban: true });
    const packId = String(scValToNative(bought.returnValue!));
    console.log(`Buy     ${bought.txHash} (${product === Product.Pack ? "pack" : "single"} ${packId})`);
    return { packId, packIdArg: bought.returnValue!, ledger: bought.ledger };
  }

  async function buyAndReveal(product: number): Promise<{ stock: string; tier: string; amount: string }[]> {
    const { packId } = await buy(product);
    const first = await post("/api/reveal", { packId });
    const shown = first.cards.map((card: any) => `${card.tier} ${card.amount} ${card.stock}`).join(", ");
    console.log(`Reveal  ${first.txHash} (${shown})`);
    assert.ok(product === Product.Pack ? [2, 3].includes(first.cards.length) : first.cards.length === 1);
    // The repeat finds the transaction through contract events, not memory.
    assert.deepEqual(await post("/api/reveal", { packId }), first);
    return first.cards;
  }

  async function checkRefund() {
    const { packId, packIdArg, ledger } = await buy(Product.Pack);
    const { refund_timeout } = await chain.info();
    console.log(`Waiting ${refund_timeout} ledgers for the refund to open...`);
    while ((await chain.latestLedger()) < ledger + refund_timeout) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    const late = await fetch(`${base}/api/reveal`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ packId }),
    });
    assert.equal((await late.json()).error.code, "reveal_expired");

    const refund = await submit(server, [packContract.call("refund", packIdArg)], [buyer], { soroban: true });
    console.log(`Refund  ${refund.txHash}`);
    assert.equal(await chain.balance(address, config.usdc), 1_000_000_000n);
  }
} finally {
  listener.close();
}
