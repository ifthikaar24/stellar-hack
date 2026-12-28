import { UserError } from "./errors.ts";
import type { CardData } from "./art/print.ts";

interface AssetId {
  code: string;
  issuer: string;
}

export interface Config {
  rpcUrl: string;
  networkPassphrase: string;
  contractId: string;
  usdc: AssetId;
  stocks: AssetId[];
}

export interface Reveal {
  packId: string;
  cards: CardData[];
  txHash: string | null;
}

async function request<T>(path: string, body?: object): Promise<T> {
  let response: Response;
  let result;
  try {
    response = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
    result = await response.json();
  } catch {
    throw new UserError("server_unreachable", "The StockPacks server is not responding. Try again in a moment.");
  }
  if (!response.ok) {
    throw new UserError(result.error?.code ?? "unknown", result.error?.message ?? "The server returned an error.");
  }
  return result;
}

const STARTUP_TRIES = 6;

/** Tries again for a few seconds, because `npm run dev` starts the website a moment before the server. */
export async function fetchConfig(): Promise<Config> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request<Config>("/api/config");
    } catch (error) {
      if (attempt === STARTUP_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

export const claimUsdc = (address: string) => request<{ amount: string; txHash: string }>("/api/faucet", { address });
export const revealPack = (packId: string) => request<Reveal>("/api/reveal", { packId });
