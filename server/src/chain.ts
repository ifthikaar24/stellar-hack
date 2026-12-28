import {
  Address,
  type Asset,
  Contract,
  Keypair,
  Operation,
  contract,
  nativeToScVal,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { PatientServer } from "../../shared/rpc.ts";
import { PASSPHRASE, submit } from "../../shared/submit.ts";
import type { Config } from "./config.ts";
import { createQueue } from "./queue.ts";

/** Matches `Status` in the contract. */
export const Status = { Pending: 0, Revealed: 1, Refunded: 2 } as const;

/** Matches `Pack` in the contract. */
export interface Pack {
  buyer: string;
  product: number;
  paid: bigint;
  status: number;
  /** Empty until revealed. A slot with tier 0 holds no card. */
  cards: { stock: number; tier: number; amount: bigint }[];
  bought_at: number;
}

export interface Info {
  single_price: bigint;
  pack_price: bigint;
  cards_available: number;
  refund_timeout: number;
  packs_sold: bigint;
}

interface PackContract {
  get_pack(args: { pack_id: bigint }): Promise<contract.AssembledTransaction<contract.Result<Pack>>>;
  info(): Promise<contract.AssembledTransaction<Info>>;
}

/** Everything the API needs from the network. Tests replace it with a fake. */
export interface Chain {
  info(): Promise<Info>;
  latestLedger(): Promise<number>;
  /** Null when the pack does not exist. */
  getPack(packId: bigint): Promise<Pack | null>;
  /** Balance in units of 10^-7, or null when the account has no trustline. */
  balance(address: string, asset: Asset): Promise<bigint | null>;
  reveal(packId: bigint): Promise<{ pack: Pack; txHash: string }>;
  /** Null when the transaction is older than the RPC server's event history. */
  findRevealTx(packId: bigint, pack: Pack): Promise<string | null>;
  sendUsdc(to: string, amount: string): Promise<string>;
}

export function connect(config: Config): Chain {
  const server = new PatientServer(config.rpcUrl);
  const packContract = new Contract(config.contractId);
  const loadClient = () =>
    contract.Client.from<PackContract>({
      contractId: config.contractId,
      rpcUrl: config.rpcUrl,
      networkPassphrase: PASSPHRASE,
      server,
    });
  let client: ReturnType<typeof loadClient> | undefined;
  /** Loaded on first use, so the server can start before the network answers. */
  function getClient() {
    client ??= loadClient().catch((error) => {
      client = undefined; // Try again on the next call.
      throw error;
    });
    return client;
  }
  const adminQueue = createQueue();
  const faucetQueue = createQueue();

  return {
    async info() {
      return (await (await getClient()).info()).result;
    },

    async latestLedger() {
      return (await server.getLatestLedger()).sequence;
    },

    async getPack(packId) {
      const { result } = await (await getClient()).get_pack({ pack_id: packId });
      return result.isOk() ? result.unwrap() : null;
    },

    async balance(address, asset) {
      const key = xdr.LedgerKey.trustline(
        new xdr.LedgerKeyTrustLine({
          accountId: Keypair.fromPublicKey(address).xdrAccountId(),
          asset: asset.toTrustLineXdrObject(),
        }),
      );
      const [entry] = (await server.getLedgerEntries(key)).entries;
      return entry?.val.type === "trustline" ? BigInt(entry.val.value.balance) : null;
    },

    async reveal(packId) {
      const operation = packContract.call("reveal", nativeToScVal(packId, { type: "u64" }));
      const result = await adminQueue(() => submit(server, [operation], [config.admin], { soroban: true }));
      return { pack: scValToNative(result.returnValue!) as Pack, txHash: result.txHash };
    },

    async findRevealTx(packId, pack) {
      const { refund_timeout } = (await (await getClient()).info()).result;
      const topics = [xdr.ScVal.scvSymbol("revealed"), new Address(pack.buyer).toScVal()];
      try {
        const { events } = await server.getEvents({
          startLedger: pack.bought_at,
          endLedger: pack.bought_at + refund_timeout + 1,
          filters: [
            {
              type: "contract",
              contractIds: [config.contractId],
              topics: [topics.map((topic) => topic.toXdr("base64"))],
            },
          ],
        });
        return events.find((event) => scValToNative(event.value).pack_id === packId)?.txHash ?? null;
      } catch (error) {
        console.warn(`Could not look up the reveal transaction for pack ${packId}:`, error);
        return null;
      }
    },

    async sendUsdc(to, amount) {
      const payment = Operation.payment({ destination: to, asset: config.usdc, amount });
      return (await faucetQueue(() => submit(server, [payment], [config.faucet]))).txHash;
    },
  };
}
