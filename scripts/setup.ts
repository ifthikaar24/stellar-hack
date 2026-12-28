/**
 * Creates a complete StockPacks deployment on testnet and writes `.env`.
 *
 * Every run makes fresh accounts, so no existing secrets are needed. The issuer
 * key is dropped at the end, which fixes the supply of every mock asset.
 */
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { Address, Asset, Contract, Keypair, Operation, contract, hash, nativeToScVal } from "@stellar/stellar-sdk";
import { PatientServer } from "../shared/rpc.ts";
import { STOCKS, TIERS, UNIT } from "../shared/stocks.ts";
import { FEE, PASSPHRASE, submit } from "../shared/submit.ts";

const RPC_URL = process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const ROOT = new URL("../", import.meta.url);

const SINGLE_PRICE = 10n * UNIT;
const PACK_PRICE = 25n * UNIT;
/** Stock enough of each asset for this many of the best card. */
const CARDS_COVERED = 1000;
const FAUCET_SUPPLY = "1000000";

const server = new PatientServer(RPC_URL);

type SubmitArguments = Parameters<typeof submit> extends [unknown, ...infer Rest] ? Rest : never;

async function step(label: string, ...args: SubmitArguments) {
  report(label, (await submit(server, ...args)).txHash);
}

function report(label: string, txHash: string) {
  console.log(`  ${label}: ${txHash}`);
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
const stocks = STOCKS.map((stock) => ({ ...stock, asset: new Asset(stock.code, issuer.publicKey()) }));
const wasm = await readFile(new URL("wasm/stockpacks.wasm", ROOT));

const deployAsset = (asset: Asset, payer: Keypair) =>
  step(`Deploy ${asset.code}`, [Operation.createStellarAssetContract({ asset })], [payer], { soroban: true });

console.log("Funding three new testnet accounts...");
await Promise.all([issuer, admin, faucet].map((account) => server.fundAddress(account.publicKey())));

// Each account has its own sequence number, so the three can submit at once.
console.log("Issuing the mock assets, and uploading the contract...");
const [tesla, apple, nvidia] = stocks;
await Promise.all([
  step(
    "Fund faucet",
    [
      Operation.changeTrust({ asset: usdc, source: faucet.publicKey() }),
      Operation.payment({ destination: faucet.publicKey(), asset: usdc, amount: FAUCET_SUPPLY }),
    ],
    [issuer, faucet],
  ).then(() => deployAsset(tesla.asset, issuer)),
  deployAsset(usdc, faucet).then(() => deployAsset(apple.asset, faucet)),
  step("Upload WASM", [Operation.uploadContractWasm({ wasm })], [admin], { soroban: true }).then(() =>
    deployAsset(nvidia.asset, admin),
  ),
]);

console.log("Deploying the pack contract...");
const deployment = await contract.Client.deploy(
  {
    admin: admin.publicKey(),
    usdc: usdc.contractId(PASSPHRASE),
    stocks: stocks.map(({ asset, price }) => ({ token: asset.contractId(PASSPHRASE), price: BigInt(price) * UNIT })),
    single_price: SINGLE_PRICE,
    pack_price: PACK_PRICE,
  },
  {
    rpcUrl: RPC_URL,
    networkPassphrase: PASSPHRASE,
    publicKey: admin.publicKey(),
    signTransaction: new contract.KeypairSigner(admin, PASSPHRASE),
    wasmHash: hash(wasm),
    fee: FEE,
  },
);
const deployed = await deployment.signAndSend();
const packContractId = deployed.result.options.contractId;
report("Deploy pack contract", deployed.sendTransactionResponse!.hash);

console.log("Stocking the contract...");
const bestCard = Math.max(...TIERS.map((tier) => tier.value));
for (const { asset, code, price } of stocks) {
  const amount = (BigInt(CARDS_COVERED * bestCard) * UNIT) / BigInt(price);
  const mint = new Contract(asset.contractId(PASSPHRASE)).call(
    "mint",
    new Address(packContractId).toScVal(),
    nativeToScVal(amount, { type: "i128" }),
  );
  await step(`Stock ${code}`, [mint], [issuer], { soroban: true });
}

const { result: info } = await server.queryContract<{ pack_price: bigint; cards_available: number }>(
  packContractId,
  "info",
  null,
  PASSPHRASE,
);
if (info.pack_price !== PACK_PRICE || info.cards_available !== CARDS_COVERED) {
  throw new Error(`The deployed contract has unexpected values: ${info.pack_price}, ${info.cards_available}`);
}

const envPath = new URL(".env", ROOT);
await backUpEnv(envPath);
await writeFile(
  envPath,
  `# Written by \`npm run setup\`. Testnet only. Do not commit.
STELLAR_RPC_URL=${RPC_URL}
PACK_CONTRACT_ID=${packContractId}
ASSET_ISSUER=${issuer.publicKey()}
ADMIN_SECRET=${admin.secret()}
FAUCET_SECRET=${faucet.secret()}
`,
  { mode: 0o600 },
);

console.log(`
Done. Wrote .env

  Pack contract  ${packContractId}
${[usdc, ...stocks.map(({ asset }) => asset)].map((asset) => `  ${asset.code.padEnd(14)} ${asset.contractId(PASSPHRASE)}`).join("\n")}
  Issuer         ${issuer.publicKey()}

  https://stellar.expert/explorer/testnet/contract/${packContractId}`);
