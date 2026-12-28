import { type Step, formatAmount, nextStep } from "../flow.ts";
import type { ShopState } from "../useShop.ts";
import { connect } from "../wallet.ts";

/** One button that always does the next thing needed to get a pack. */
export function Counter({ state }: { state: ShopState }) {
  const { shop, account, address, busy, opening } = state;
  if (!shop) return <p className="counter-hint">Loading the shop…</p>;
  if (address && !account) return <p className="counter-hint">Reading your balances…</p>;

  const price = formatAmount(shop.price);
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
      label: "Accept mUSDC and mTSLA",
      hint: "Stellar wallets must opt in to each asset. One approval covers both.",
      action: state.addTrustlines,
    },
    faucet: {
      label: "Get 100 test mUSDC",
      hint: `A pack costs ${price} mUSDC. This is free test money.`,
      action: state.claimUsdc,
    },
    soldOut: {
      label: "Sold out",
      hint: "There is not enough mTSLA left to cover a Grail, so sales are paused.",
    },
    buy: { label: `Buy a pack for ${price} mUSDC`, hint: "You approve the payment in your wallet.", action: state.buy },
  };
  const step = steps[nextStep(address, account, shop)];

  return (
    <div>
      <button
        type="button"
        className="button button-main"
        onClick={step.action}
        disabled={!step.action || busy !== null || opening !== null}
      >
        {(!opening && busy) || step.label}
      </button>
      <p className="counter-hint">{opening ? "Open the pack on the table first." : step.hint}</p>
    </div>
  );
}
