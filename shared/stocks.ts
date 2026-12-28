/**
 * The mock stocks cards can hold. The order must match the contract's list,
 * because cards refer to stocks by index. Setup passes this list to it.
 * Prices are fixed for the demo, in mUSDC per share. They are not market data.
 */
export const STOCKS = [
  { code: "mTSLA", company: "Tesla", price: 400 },
  { code: "mAAPL", company: "Apple", price: 250 },
  { code: "mNVDA", company: "Nvidia", price: 200 },
] as const;

export type StockCode = (typeof STOCKS)[number]["code"];

/** Odds in percent and card values in mUSDC. The contract's `Tier` is this index plus one. */
export const TIERS = [
  { name: "Dust", odds: 60, value: 2 },
  { name: "Common", odds: 30, value: 10 },
  { name: "Rare", odds: 9, value: 30 },
  { name: "Grail", odds: 1, value: 100 },
] as const;

export type TierName = (typeof TIERS)[number]["name"];

/** Whole tokens to the network's units of 10^-7. */
export const UNIT = 10_000_000n;

/** 250000n -> "0.025" */
export function formatAmount(units: bigint): string {
  const fraction = (units % UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  const whole = (units / UNIT).toString().replace(/\B(?=(\d{3})+$)/g, ",");
  return fraction ? `${whole}.${fraction}` : whole;
}
