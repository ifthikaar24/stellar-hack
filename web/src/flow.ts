/** Pure rules that decide what the user can do next. */

const UNIT = 10_000_000n;

export const Status = { Pending: 0, Revealed: 1, Refunded: 2 } as const;

export interface Account {
  /** False until the account has some XLM. */
  funded: boolean;
  /** Null when the trustline is missing. */
  usdc: bigint | null;
  stock: bigint | null;
}

export interface Shop {
  price: bigint;
  available: bigint;
  max_payout: bigint;
  refund_timeout: number;
  packs_sold: bigint;
  ledger: number;
}

export interface Pack {
  id: bigint;
  buyer: string;
  status: number;
  tier: number;
  amount: bigint;
  bought_at: number;
}

export type Step = "connect" | "fund" | "trustlines" | "faucet" | "soldOut" | "buy";

export function nextStep(address: string | null, account: Account | null, shop: Shop): Step {
  if (shop.available < shop.max_payout) return "soldOut";
  if (!address || !account) return "connect";
  if (!account.funded) return "fund";
  if (account.usdc === null || account.stock === null) return "trustlines";
  if (account.usdc < shop.price) return "faucet";
  return "buy";
}

/** A pending pack can be opened until the timeout, and only refunded after it. */
export function packAction(pack: Pack, shop: Shop): "open" | "refund" | null {
  if (pack.status !== Status.Pending) return null;
  return shop.ledger >= pack.bought_at + shop.refund_timeout ? "refund" : "open";
}

/** 250000n -> "0.025" */
export function formatAmount(units: bigint): string {
  const fraction = (units % UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  const whole = (units / UNIT).toLocaleString("en-US");
  return fraction ? `${whole}.${fraction}` : whole;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
