import { Product } from "../../../shared/contract.ts";
import { formatAmount } from "../../../shared/stocks.ts";
import { type Step, nextStep, priceOf } from "../flow.ts";
import type { ShopState } from "../useShop.ts";
import { connect } from "../wallet.ts";

const CHOICES = [
  { product: Product.Single, name: "Single card", detail: "1 card" },
  { product: Product.Pack, name: "Pack", detail: "2 or 3 cards" },
];

interface Props {
  state: ShopState;
  product: Product;
  onProduct: (product: Product) => void;
}

/** Pick a product, then one button that always does the next step to get it. */
export function Counter({ state, product, onProduct }: Props) {
  const { shop, account, address, busy } = state;
  if (!shop) return <p className="counter-hint">Loading the shop…</p>;

  const steps: Record<Step, { label: string; hint: string; action?: () => void }> = {
    connect: {
      label: "Connect wallet",
      hint: "You need a Stellar wallet such as Varial, set to Testnet.",
      action: () => void state.run("Connecting…", connect),
    },
    fund: {
      label: "Get test XLM",
      hint: "Your account is new. Test XLM activates it and pays network fees.",
      action: state.fund,
    },
    trustlines: {
      label: "Accept the test assets",
      hint: "Stellar wallets opt in to each asset. One approval covers mUSDC and the three stocks.",
      action: state.addTrustlines,
    },
    faucet: {
      label: "Get 100 test mUSDC",
      hint: "This is free test money for buying packs.",
      action: state.claimUsdc,
    },
    soldOut: { label: "Sold out", hint: "Sales are paused, because the shop could not cover the best cards." },
    buy: {
      label: product === Product.Single ? "Buy a single card" : "Buy a pack",
      hint: "You approve the payment in your wallet.",
      action: () => void state.buy(product),
    },
  };
  const loading = address !== null && account === null;
  const step = steps[nextStep(address, account, shop, product)];

  return (
    <div className="counter">
      <fieldset disabled={busy !== null}>
        <legend className="visually-hidden">What do you want to buy?</legend>
        {CHOICES.map((choice) => (
          <label key={choice.product} className="choice">
            <input
              type="radio"
              name="product"
              checked={product === choice.product}
              onChange={() => onProduct(choice.product)}
            />
            <span className={`choice-foil ${choice.product === Product.Pack ? "foil-pack" : "foil-single"}`} />
            <span>
              <strong>{choice.name}</strong>
              {choice.detail}, <b>{formatAmount(priceOf(choice.product, shop))} mUSDC</b>
            </span>
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        className="key key-main"
        onClick={step.action}
        disabled={!step.action || busy !== null || loading}
      >
        {busy ?? (loading ? "Reading balances…" : step.label)}
      </button>
      <p className="counter-hint">{step.hint}</p>
    </div>
  );
}
