/**
 * Creates a complete StockPacks deployment on testnet and writes `.env`.
 *
 * Every run makes fresh accounts, so no existing secrets are needed. The issuer
 * key is dropped at the end, which fixes the supply of both mock assets.
 */
import { copyFile, readFile, writeFile } from "node:fs/promises";
import {
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  contract,
  hash,
  rpc,
} from "@stellar/stellar-sdk";

const RPC_URL = process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const ROOT = new URL("../", import.meta.url);

/** One whole token. Stellar assets have 7 decimals. */
const UNIT = 10_000_000n;
const PACK_PRICE = 10n * UNIT;
/** Covers 400 of the largest payouts. */
const STOCK_INVENTORY = 100n * UNIT;
const FAUCET_SUPPLY = "1000000";
/**
 * Inclusion fee in stroops (0.01 test XLM). The minimum of 100 gets outbid when
 * testnet is busy, and the transaction then expires without being included.
 */
const FEE = "100000";
const TX_LIFETIME_SECONDS = 30;
const MAX_ATTEMPTS = 3;

const server = new rpc.Server(RPC_URL);
const transactions: Record<string, string> = {};

type ClassicOperation = Parameters<TransactionBuilder["addOperation"]>[0];

/** Build, sign, send and confirm a transaction. The first signer pays for it. */
async function submit(label: string, operations: ClassicOperation[], signers: Keypair[], soroban = false) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const source = await server.getAccount(signers[0].publicKey());
    const builder = new TransactionBuilder(source, { fee: FEE, networkPassphrase: PASSPHRASE });
    for (const operation of operations) builder.addOperation(operation);
    let tx = builder.setTimeout(TX_LIFETIME_SECONDS).build();
    if (soroban) tx = await server.prepareTransaction(tx);
    tx.sign(...signers);

    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR") throw new Error(`${label}: the network rejected ${sent.hash}`);
    // Poll past the expiry time, so NOT_FOUND means it can no longer be included.
    const result = await server.pollTransaction(sent.hash, { attempts: TX_LIFETIME_SECONDS + 15 });
    if (result.status === "SUCCESS") return report(label, sent.hash);
    if (result.status === "FAILED") throw new Error(`${label}: failed on chain (${sent.hash})`);
    console.log(`  ${label}: expired before it was included, attempt ${attempt} of ${MAX_ATTEMPTS}`);
  }
  throw new Error(`${label}: never included. Testnet may be busy, so try again in a few minutes.`);
}

function report(label: string, txHash: string) {
  transactions[label] = txHash;
  console.log(`  ${label}: ${txHash}`);
}

function clientOptions(signer: Keypair) {
  return {
    rpcUrl: RPC_URL,
    networkPassphrase: PASSPHRASE,
    publicKey: signer.publicKey(),
    signTransaction: new contract.KeypairSigner(signer, PASSPHRASE),
  };
}

async function backUpEnv(path: URL) {
  const backup = new URL(`.env.${Date.now()}.bak`, ROOT);
  try {
    await copyFile(path, backup);
    console.log(`Saved the previous .env as ${backup.pathname.split("/").pop()}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

const issuer = Keypair.random();
const admin = Keypair.random();
const faucet = Keypair.random();
const usdc = new Asset("mUSDC", issuer.publicKey());
const stock = new Asset("mTSLA", issuer.publicKey());
const wasm = await readFile(new URL("wasm/stockpacks.wasm", ROOT));

console.log("Funding three new testnet accounts...");
await Promise.all([issuer, admin, faucet].map((account) => server.fundAddress(account.publicKey())));

// Each account has its own sequence number, so the three can submit at once.
console.log("Issuing mUSDC and mTSLA, and uploading the contract...");
await Promise.all([
  submit(
    "Fund faucet",
    [
      Operation.changeTrust({ asset: usdc, source: faucet.publicKey() }),
      Operation.payment({ destination: faucet.publicKey(), asset: usdc, amount: FAUCET_SUPPLY }),
    ],
    [issuer, faucet],
  ).then(() =>
    submit("Deploy mTSLA", [Operation.createStellarAssetContract({ asset: stock })], [issuer], true),
  ),
  submit("Deploy mUSDC", [Operation.createStellarAssetContract({ asset: usdc })], [faucet], true),
  submit("Upload WASM", [Operation.uploadContractWasm({ wasm })], [admin], true),
]);

console.log("Deploying the pack contract...");
const deployment = await contract.Client.deploy(
  {
    admin: admin.publicKey(),
    usdc: usdc.contractId(PASSPHRASE),
    stock: stock.contractId(PASSPHRASE),
    price: PACK_PRICE,
  },
  { ...clientOptions(admin), wasmHash: hash(wasm), fee: FEE },
);
const deployed = await deployment.signAndSend();
const packId = deployed.result.options.contractId;
report("Deploy pack contract", deployed.sendTransactionResponse!.hash);

console.log("Stocking the contract with mTSLA...");
interface AssetContract {
  mint(
    args: { to: string; amount: bigint },
    options: contract.MethodOptions,
  ): Promise<contract.AssembledTransaction<null>>;
}
const stockClient = await contract.Client.from<AssetContract>({
  ...clientOptions(issuer),
  contractId: stock.contractId(PASSPHRASE),
});
const mint = await (await stockClient.mint({ to: packId, amount: STOCK_INVENTORY }, { fee: FEE })).signAndSend();
report("Stock pack contract", mint.sendTransactionResponse!.hash);

const { result: info } = await server.queryContract<{ price: bigint; available: bigint }>(
  packId,
  "info",
  null,
  PASSPHRASE,
);
if (info.price !== PACK_PRICE || info.available !== STOCK_INVENTORY) {
  throw new Error(`The deployed contract has unexpected values: price ${info.price}, stock ${info.available}`);
}

const envPath = new URL(".env", ROOT);
await backUpEnv(envPath);
await writeFile(
  envPath,
  `# Written by \`npm run setup\`. Testnet only. Do not commit.
STELLAR_RPC_URL=${RPC_URL}
PACK_CONTRACT_ID=${packId}
USDC_ISSUER=${issuer.publicKey()}
STOCK_ISSUER=${issuer.publicKey()}
ADMIN_SECRET=${admin.secret()}
FAUCET_SECRET=${faucet.secret()}
`,
  { mode: 0o600 },
);

console.log(`
Done. Wrote .env

  Pack contract  ${packId}
  mUSDC contract ${usdc.contractId(PASSPHRASE)}
  mTSLA contract ${stock.contractId(PASSPHRASE)}
  Issuer         ${issuer.publicKey()}

  https://stellar.expert/explorer/testnet/contract/${packId}`);
