/**
 * Runs the whole flow on testnet with a new buyer: trustlines, faucet, buy,
 * reveal, and a repeated reveal. It starts its own server on a free port.
 *
 * With `--refund` it leaves the pack unrevealed and refunds it after the
 * timeout instead, which takes about five minutes.
 */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { Address, Contract, Keypair, Operation, rpc, scValToNative } from "@stellar/stellar-sdk";
import { createApp } from "../server/src/app.ts";
import { connect } from "../server/src/chain.ts";
import { config } from "../server/src/config.ts";
import { submit } from "../shared/submit.ts";

const server = new rpc.Server(config.rpcUrl);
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
    [Operation.changeTrust({ asset: config.usdc }), Operation.changeTrust({ asset: config.stock })],
    [buyer],
  );
  const faucet = await post("/api/faucet", { address });
  console.log(`Faucet  ${faucet.txHash}`);
  assert.equal(await chain.balance(address, config.usdc), 1_000_000_000n);

  const packContract = new Contract(config.contractId);
  const buy = packContract.call("buy_pack", new Address(address).toScVal());
  const bought = await submit(server, [buy], [buyer], { soroban: true });
  const packId = String(scValToNative(bought.returnValue!));
  const packIdArg = bought.returnValue!;
  console.log(`Buy     ${bought.txHash} (pack ${packId})`);
  assert.equal(await chain.balance(address, config.usdc), 900_000_000n);

  if (process.argv.includes("--refund")) await checkRefund();
  else await checkReveal();
  console.log("Passed");

  async function checkReveal() {
    const first = await post("/api/reveal", { packId });
    console.log(`Reveal  ${first.txHash} (${first.tier}, ${first.amount} mTSLA)`);
    const held = await chain.balance(address, config.stock);
    assert.equal(held, BigInt(Math.round(Number(first.amount) * 1e7)));

    // The repeat finds the transaction through contract events, not memory.
    assert.deepEqual(await post("/api/reveal", { packId }), first);
    assert.equal(await chain.balance(address, config.stock), held);
    console.log("Repeating the reveal returned the same result and paid nothing more.");
  }

  async function checkRefund() {
    const { refund_timeout } = await chain.info();
    console.log(`Waiting ${refund_timeout} ledgers for the refund to open...`);
    while ((await chain.latestLedger()) < bought.ledger + refund_timeout) {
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
