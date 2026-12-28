import assert from "node:assert/strict";
import { test } from "node:test";
import { Account, Keypair, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { PatientServer } from "../../shared/rpc.ts";
import { PASSPHRASE } from "../../shared/submit.ts";

const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), "1"), {
  fee: "100",
  networkPassphrase: PASSPHRASE,
})
  .addOperation(Operation.bumpSequence({ bumpTo: "2" }))
  .setTimeout(30)
  .build();

test("simulation is retried only while the RPC server is busy", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const answers: unknown[] = [{ code: -32004 }, { code: -32004 }, { code: -32600 }];
  const simulate = t.mock.method(rpc.Server.prototype, "_simulateTransaction", async () => {
    throw answers.shift();
  });
  const result = assert.rejects(new PatientServer("https://rpc.invalid").simulateTransaction(tx), { code: -32600 });
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(1000);
  }
  await result;
  assert.equal(simulate.mock.callCount(), 3);
});
