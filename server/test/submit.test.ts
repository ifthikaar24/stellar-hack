import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { Account, Keypair, Operation, type rpc } from "@stellar/stellar-sdk";
import { submit } from "../../shared/submit.ts";

const signer = Keypair.random();
const operation = Operation.bumpSequence({ bumpTo: "2" });

/** A network that answers each send with the next of `answers`. */
function fakeServer(answers: object[], outcome = "SUCCESS") {
  const calls = { sends: 0, polls: 0 };
  const server = {
    getAccount: async (address: string) => new Account(address, "1"),
    sendTransaction: async () => ({ hash: `tx${++calls.sends}`, ...answers.shift() }),
    pollTransaction: async (txHash: string) => {
      calls.polls++;
      return { status: outcome, txHash };
    },
  };
  return { server: server as unknown as rpc.Server, calls };
}

const rejection = (type: string) => ({ status: "ERROR", errorResult: { result: { type } } });

/** Runs `submit` without waiting for its real delays. */
async function run(t: TestContext, server: rpc.Server) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let done = false;
  const result = submit(server, [operation], [signer]).finally(() => (done = true));
  result.catch(() => {}); // Checked by the caller.
  while (!done) {
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(1000);
  }
  return result;
}

test("a transaction the network turned away is sent again", async (t) => {
  const { server, calls } = fakeServer([{ status: "TRY_AGAIN_LATER" }, rejection("txBadSeq"), { status: "PENDING" }]);
  assert.equal((await run(t, server)).txHash, "tx3");
  assert.deepEqual(calls, { sends: 3, polls: 1 });
});

test("any other rejection is final and says why", async (t) => {
  const { server, calls } = fakeServer([rejection("txInsufficientBalance")]);
  await assert.rejects(run(t, server), /txInsufficientBalance/);
  assert.equal(calls.sends, 1);
});

test("a transaction that failed on chain is not repeated", async (t) => {
  const { server, calls } = fakeServer([{ status: "PENDING" }], "FAILED");
  await assert.rejects(run(t, server), /failed on chain/);
  assert.equal(calls.sends, 1);
});

test("submit gives up after three attempts that were never included", async (t) => {
  const pending = { status: "PENDING" };
  const { server, calls } = fakeServer([pending, pending, pending], "NOT_FOUND");
  await assert.rejects(run(t, server), /never included/);
  assert.equal(calls.sends, 3);
});
