import { type Keypair, Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";

export const PASSPHRASE = Networks.TESTNET;

/**
 * Inclusion fee in stroops (0.01 test XLM). The minimum of 100 gets outbid when
 * testnet is busy, and the transaction then expires without being included.
 */
export const FEE = "100000";
const LIFETIME_SECONDS = 30;
const MAX_ATTEMPTS = 3;
/** About one ledger, after which the network has caught up with the account's last transaction. */
const RETRY_DELAY_MS = 5000;

type Operation = Parameters<TransactionBuilder["addOperation"]>[0];

interface SubmitOptions {
  /** Contract calls must be simulated first to work out their resources. */
  soroban?: boolean;
}

/**
 * Build, sign, send and confirm a transaction. The first signer pays for it.
 * Resubmits only when the previous attempt was turned away or has expired, so it never runs twice.
 */
export async function submit(
  server: rpc.Server,
  operations: Operation[],
  signers: Keypair[],
  { soroban = false }: SubmitOptions = {},
): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const source = await server.getAccount(signers[0].publicKey());
    const builder = new TransactionBuilder(source, { fee: FEE, networkPassphrase: PASSPHRASE });
    for (const operation of operations) builder.addOperation(operation);
    let tx = builder.setTimeout(LIFETIME_SECONDS).build();
    if (soroban) tx = await server.prepareTransaction(tx);
    tx.sign(...signers);

    const sent = await server.sendTransaction(tx);
    if (isTurnedAway(sent)) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      continue;
    }
    if (sent.status === "ERROR") {
      throw new Error(
        `The network rejected transaction ${sent.hash} (${sent.errorResult?.result.type ?? "no reason"})`,
      );
    }
    // Poll past the expiry time, so NOT_FOUND means it can no longer be included.
    const result = await server.pollTransaction(sent.hash, { attempts: LIFETIME_SECONDS + 15 });
    if (result.status === "SUCCESS") return result;
    if (result.status === "FAILED") throw new Error(`Transaction ${sent.hash} failed on chain`);
  }
  throw new Error("The transaction was never included. Testnet may be busy, so try again in a few minutes.");
}

/** The network is busy, or another transaction took the sequence number. A new attempt can work. */
function isTurnedAway({ status, errorResult }: rpc.Api.SendTransactionResponse): boolean {
  return status === "TRY_AGAIN_LATER" || (status === "ERROR" && errorResult?.result.type === "txBadSeq");
}
