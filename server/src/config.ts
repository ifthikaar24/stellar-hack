import { Asset, Keypair } from "@stellar/stellar-sdk";

try {
  process.loadEnvFile(new URL("../../.env", import.meta.url));
} catch {
  // No .env file: the variables may still be set in the environment.
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Run \`npm run setup\` first.`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3001),
  rpcUrl: required("STELLAR_RPC_URL"),
  contractId: required("PACK_CONTRACT_ID"),
  usdc: new Asset("mUSDC", required("USDC_ISSUER")),
  stock: new Asset("mTSLA", required("STOCK_ISSUER")),
  admin: Keypair.fromSecret(required("ADMIN_SECRET")),
  faucet: Keypair.fromSecret(required("FAUCET_SECRET")),
};

export type Config = typeof config;
