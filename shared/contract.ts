/** The pack contract's types, as the SDK decodes them. Keep in step with `contracts/pack/src/lib.rs`. */

export const Status = { Pending: 0, Revealed: 1, Refunded: 2 } as const;
export type Status = (typeof Status)[keyof typeof Status];

export const Product = { Single: 0, Pack: 1 } as const;
export type Product = (typeof Product)[keyof typeof Product];

interface ContractCard {
  /** Index in `STOCKS`. */
  stock: number;
  /** Index in `TIERS` plus one, or 0 for a slot that holds no card. */
  tier: number;
  /** Shares, in units of 10^-7. */
  amount: bigint;
}

export interface ContractPack {
  buyer: string;
  product: Product;
  paid: bigint;
  status: Status;
  /** Empty until revealed. */
  cards: ContractCard[];
  /** Ledger of the purchase. */
  bought_at: number;
}

export interface ContractInfo {
  single_price: bigint;
  pack_price: bigint;
  /** How many more cards the contract could pay out if all of them were the best one. */
  cards_available: number;
  /** Ledgers after the purchase from which a pack can be refunded, and no longer revealed. */
  refund_timeout: number;
  packs_sold: bigint;
}
