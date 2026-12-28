import {
  Address,
  Asset,
  Contract,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { PatientServer } from "../../shared/rpc.ts";
import type { Config } from "./api.ts";
import { UserError } from "./errors.ts";
import type { Account, Pack, Product, Shop } from "./flow.ts";
import { sign } from "./wallet.ts";

/** Inclusion fee in stroops (0.01 test XLM), enough to get in when testnet is busy. */
const FEE = "100000";
/** Leaves time to read and approve the transaction in the wallet. */
const LIFETIME_SECONDS = 180;
/** The RPC server returns at most this many ledger entries per request. */
const MAX_ENTRIES = 200;

type ChainOperation = Parameters<TransactionBuilder["addOperation"]>[0];

export type Stellar = ReturnType<typeof createStellar>;

/** `onSigned` runs once the wallet has signed and the network takes over. */
export function createStellar(config: Config, onSigned: () => void) {
  const server = new PatientServer(config.rpcUrl);
  const packContract = new Contract(config.contractId);
  const usdc = new Asset(config.usdc.code, config.usdc.issuer);
  const stocks = config.stocks.map(({ code, issuer }) => new Asset(code, issuer));

  async function send(address: string, operations: ChainOperation[], soroban: boolean) {
    const builder = new TransactionBuilder(await server.getAccount(address), {
      fee: FEE,
      networkPassphrase: config.networkPassphrase,
    });
    for (const operation of operations) builder.addOperation(operation);
    let tx = builder.setTimeout(LIFETIME_SECONDS).build();
    if (soroban) {
      try {
        tx = await server.prepareTransaction(tx);
      } catch (error) {
        throw explainSimulation(error);
      }
    }

    const signed = TransactionBuilder.fromXdr(
      await sign(tx.toXdr(), address, config.networkPassphrase),
      config.networkPassphrase,
    );
    onSigned();
    const sent = await server.sendTransaction(signed);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      throw new UserError("not_sent", "The network did not accept the transaction. Nothing was charged. Try again.");
    }
    const result = await server.pollTransaction(sent.hash, { attempts: 60 });
    if (result.status === "FAILED") {
      throw new UserError("failed", "The transaction failed on the network. Nothing was charged. Try again.");
    }
    if (result.status !== "SUCCESS") {
      throw new UserError(
        "unconfirmed",
        "The network has not confirmed this yet. Wait a few minutes and check your collection before you retry.",
      );
    }
    return result;
  }

  async function readEntry(key: xdr.LedgerKey) {
    return (await server.getLedgerEntries(key)).entries[0]?.val;
  }

  async function trustlineBalance(address: string, asset: Asset): Promise<bigint | null> {
    const entry = await readEntry(
      xdr.LedgerKey.trustline(
        new xdr.LedgerKeyTrustLine({
          accountId: Keypair.fromPublicKey(address).xdrAccountId(),
          asset: asset.toTrustLineXdrObject(),
        }),
      ),
    );
    return entry?.type === "trustline" ? BigInt(entry.value.balance) : null;
  }

  return {
    async shop(): Promise<Shop> {
      const [{ result }, { sequence }] = await Promise.all([
        server.queryContract<Omit<Shop, "ledger">>(config.contractId, "info", null, config.networkPassphrase),
        server.getLatestLedger(),
      ]);
      return { ...result, ledger: sequence };
    },

    async account(address: string): Promise<Account> {
      const accountKey = xdr.LedgerKey.account(
        new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrAccountId() }),
      );
      const [account, usdcBalance, ...stockBalances] = await Promise.all([
        readEntry(accountKey),
        trustlineBalance(address, usdc),
        ...stocks.map((stock) => trustlineBalance(address, stock)),
      ]);
      return { funded: account !== undefined, usdc: usdcBalance, stocks: stockBalances };
    },

    /** The address's packs among the most recent sold, newest first. */
    async packs(address: string, packsSold: bigint): Promise<Pack[]> {
      const oldest = packsSold > MAX_ENTRIES ? packsSold - BigInt(MAX_ENTRIES) + 1n : 1n;
      const keys: xdr.LedgerKey[] = [];
      for (let id = packsSold; id >= oldest; id--) {
        keys.push(
          xdr.LedgerKey.contractData(
            new xdr.LedgerKeyContractData({
              contract: packContract.address().toScAddress(),
              key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Pack"), nativeToScVal(id, { type: "u64" })]),
              durability: xdr.ContractDataDurability.persistent,
            }),
          ),
        );
      }
      if (keys.length === 0) return [];
      const packs: Pack[] = [];
      for (const { val } of (await server.getLedgerEntries(...keys)).entries) {
        if (val.type !== "contractData") continue;
        const [, id] = scValToNative(val.value.key) as [string, bigint];
        const pack = scValToNative(val.value.val) as Omit<Pack, "id">;
        if (pack.buyer === address) packs.push({ ...pack, id });
      }
      return packs.sort((a, b) => Number(b.id - a.id));
    },

    async fund(address: string) {
      await server.fundAddress(address);
    },

    async addTrustlines(address: string) {
      await send(address, [usdc, ...stocks].map((asset) => Operation.changeTrust({ asset })), false);
    },

    /** Returns the new pack's ID. */
    async buyPack(address: string, product: Product): Promise<bigint> {
      const operation = packContract.call(
        "buy_pack",
        new Address(address).toScVal(),
        nativeToScVal(product, { type: "u32" }),
      );
      const { returnValue } = await send(address, [operation], true);
      return scValToNative(returnValue!) as bigint;
    },

    async refund(address: string, packId: bigint) {
      await send(address, [packContract.call("refund", nativeToScVal(packId, { type: "u64" }))], true);
    },
  };
}

/** Turn the contract errors a user can run into into plain language. */
function explainSimulation(error: unknown): unknown {
  const text = String((error as Error)?.message ?? error);
  if (text.includes("Error(Contract, #2)")) {
    return new UserError("sold_out", "Packs just sold out. Nothing was charged.");
  }
  if (text.includes("Error(Contract, #4)")) {
    return new UserError("already_settled", "This pack was already opened or refunded.");
  }
  if (text.includes("Error(Contract, #6)")) {
    return new UserError("refund_too_early", "This pack can still be opened, so it cannot be refunded yet.");
  }
  return error;
}
