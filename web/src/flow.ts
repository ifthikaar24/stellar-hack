/** Pure rules that decide what the user can do next. */
import { UNIT, formatAmount } from "../../shared/stocks.ts";

export const Status = { Pending: 0, Revealed: 1, Refunded: 2 } as const;

/** Matches `Product` in the contract. */
export const Product = { Single: 0, Pack: 1 } as const;
export type Product = (typeof Product)[keyof typeof Product];

export interface Account {
  /** False until the account has some XLM. */
  funded: boolean;
  /** Null when the wallet has not accepted the asset yet. */
  usdc: bigint | null;
  /** In the order of `STOCKS`. */
  stocks: (bigint | null)[];
}

export interface Shop {
  single_price: bigint;
  pack_price: bigint;
  cards_available: number;
  refund_timeout: number;
  packs_sold: bigint;
  ledger: number;
}

export interface Pack {
  id: bigint;
  buyer: string;
  product: Product;
  paid: bigint;
  status: number;
  /** Empty until revealed. A slot with tier 0 holds no card. */
  cards: { stock: number; tier: number; amount: bigint }[];
  bought_at: number;
  /** Ledger of the purchase, or of the reveal or refund that settled it. */
  changed_at: number;
}

export type Step = "connect" | "fund" | "trustlines" | "faucet" | "soldOut" | "buy";

export const priceOf = (product: Product, shop: Shop) =>
  product === Product.Single ? shop.single_price : shop.pack_price;

export function nextStep(address: string | null, account: Account | null, shop: Shop, product: Product): Step {
  if (shop.cards_available < (product === Product.Single ? 1 : 3)) return "soldOut";
  if (!address || !account) return "connect";
  if (!account.funded) return "fund";
  if (account.usdc === null || account.stocks.includes(null)) return "trustlines";
  if (account.usdc < priceOf(product, shop)) return "faucet";
  return "buy";
}

/** A pending pack can be opened until the timeout, and only refunded after it. */
export function packAction(pack: Pack, shop: Shop): "open" | "refund" | null {
  if (pack.status !== Status.Pending) return null;
  return shop.ledger >= pack.bought_at + shop.refund_timeout ? "refund" : "open";
}

/** Every card from opened packs, the best tier first and then the newest. */
export function ownedCards(packs: Pack[]) {
  return packs
    .filter((pack) => pack.status === Status.Revealed)
    .flatMap((pack) => pack.cards.filter((card) => card.tier > 0).map((card, slot) => ({ ...card, pack, slot })))
    .sort((a, b) => b.tier - a.tier || Number(b.pack.id - a.pack.id) || a.slot - b.slot);
}

/** The packs opened last, newest first. */
export function latestPulls(packs: Pack[], count: number): Pack[] {
  return packs
    .filter((pack) => pack.status === Status.Revealed)
    .sort((a, b) => b.changed_at - a.changed_at || Number(b.id - a.id))
    .slice(0, count);
}

export const nameOf = (pack: Pack) => `${pack.product === Product.Single ? "Single" : "Pack"} ${pack.id}`;

const LEDGER_SECONDS = 5;

/** Roughly how long ago something happened, from the ledgers closed since. */
export function timeAgo(ledgers: number): string {
  const minutes = Math.floor((ledgers * LEDGER_SECONDS) / 60);
  if (minutes < 1) return "just now";
  const [count, unit] =
    minutes < 60 ? [minutes, "minute"] : minutes < 1440 ? [Math.floor(minutes / 60), "hour"] : [Math.floor(minutes / 1440), "day"];
  return `about ${count} ${unit}${count === 1 ? "" : "s"} ago`;
}

/** Shares worth `value` mUSDC at `price` mUSDC each. */
export const amountFor = (value: number, price: number) => formatAmount((BigInt(value) * UNIT) / BigInt(price));

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
