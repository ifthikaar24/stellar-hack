import { Product } from "../../shared/contract.ts";
import { STOCKS, TIERS } from "../../shared/stocks.ts";
import type { CardData } from "./art/print.ts";
import { amountFor } from "./flow.ts";

const pick = <T>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

/** Draws cards in the browser with the contract's odds. Nothing is bought. */
export function sampleCards(product: Product): CardData[] {
  const count = product === Product.Single ? 1 : pick([2, 3]);
  return Array.from({ length: count }, () => {
    const stock = pick(STOCKS);
    let roll = Math.random() * 100;
    const tier = TIERS.find(({ odds }) => (roll -= odds) < 0) ?? TIERS[0];
    return { stock: stock.code, tier: tier.name, amount: amountFor(tier.value, stock.price) };
  });
}
