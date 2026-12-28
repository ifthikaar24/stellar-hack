import { type Asset, Keypair, rpc, xdr } from "@stellar/stellar-sdk";

/** What the public testnet RPC server answers when it has too much to do. */
const BUSY = -32004;
const DELAYS_MS = [1000, 2000, 4000, 8000];

/** An RPC server that waits and retries when it is too busy to simulate. */
export class PatientServer extends rpc.Server {
  override async _simulateTransaction(...args: Parameters<rpc.Server["_simulateTransaction"]>) {
    for (const delay of DELAYS_MS) {
      try {
        return await super._simulateTransaction(...args);
      } catch (error) {
        if ((error as { code?: number }).code !== BUSY) throw error;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    return super._simulateTransaction(...args);
  }
}

/** Balance in units of 10^-7, or null when the account has no trustline for the asset. */
export async function trustlineBalance(server: rpc.Server, address: string, asset: Asset): Promise<bigint | null> {
  const key = xdr.LedgerKey.trustline(
    new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(address).xdrAccountId(),
      asset: asset.toTrustLineXdrObject(),
    }),
  );
  const [entry] = (await server.getLedgerEntries(key)).entries;
  return entry?.val.type === "trustline" ? BigInt(entry.val.value.balance) : null;
}
