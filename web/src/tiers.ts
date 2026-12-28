/** The contract's pack table. `id` matches its `Tier` values. */
export const TIERS = [
  { id: 1, name: "Dust", odds: 60, amount: "0.005", value: 2 },
  { id: 2, name: "Common", odds: 30, amount: "0.025", value: 10 },
  { id: 3, name: "Rare", odds: 9, amount: "0.075", value: 30 },
  { id: 4, name: "Grail", odds: 1, amount: "0.25", value: 100 },
] as const;

export type TierName = (typeof TIERS)[number]["name"];

/** Fixed demo price, in mUSDC per mTSLA. */
export const STOCK_PRICE = 400;
