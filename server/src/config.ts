import { Asset, Keypair } from "@stellar/stellar-sdk";
import { STOCKS } from "../../shared/stocks.ts";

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

const issuer = required("ASSET_ISSUER");

export const config = {
  port: Number(process.env.PORT ?? 3001),
  /** Vercel puts the visitor's address in `X-Forwarded-For`, and overwrites any that the visitor sends. */
  trustProxy: Boolean(process.env.VERCEL),
  rpcUrl: required("STELLAR_RPC_URL"),
  contractId: required("PACK_CONTRACT_ID"),
  usdc: new Asset("mUSDC", issuer),
  /** In the contract's order. */
  stocks: STOCKS.map(({ code }) => new Asset(code, issuer)),
  admin: Keypair.fromSecret(required("ADMIN_SECRET")),
  faucet: Keypair.fromSecret(required("FAUCET_SECRET")),
};

export type Config = typeof config;
