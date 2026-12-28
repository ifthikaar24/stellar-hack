import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Product, Status } from "../../../shared/contract.ts";
import { STOCKS, TIERS, formatAmount } from "../../../shared/stocks.ts";
import { type Pack, nameOf, ownedCards, packAction } from "../flow.ts";
import type { ShopState } from "../useShop.ts";
import { connect } from "../wallet.ts";
import { CardFan } from "./CardFan.tsx";
import { EXPLORER, ProofLink } from "./Proof.tsx";
import { TiltCard } from "./StockCard.tsx";

interface Props {
  state: ShopState;
  onOpen: (pack: Pack) => void;
  onShop: () => void;
}

/** Tier numbers as the contract stores them, the best first. */
const BEST_FIRST = TIERS.map((tier, index) => ({ ...tier, number: index + 1 })).toReversed();

export function Collection({ state, onOpen, onShop }: Props) {
  /** Null shows every tier. */
  const [chosen, setChosen] = useState<number | null>(null);
  const { address, account, myPacks: packs, shop, busy } = state;
  if (!address || !account || !shop) {
    return (
      <section className="collection collection-start">
        <CardFan />
        <h1>Your collection</h1>
        {address ? (
          <p role="status">{state.loadError ? "Your collection could not be loaded." : "Reading your collection…"}</p>
        ) : (
          <>
            <p>Connect your wallet to see the cards you have pulled and what they are worth.</p>
            <button
              type="button"
              className="key key-main"
              disabled={busy !== null}
              onClick={() => void state.run("Connecting…", connect)}
            >
              {busy ?? "Connect wallet"}
            </button>
          </>
        )}
      </section>
    );
  }

  const worth = STOCKS.reduce((sum, { price }, index) => sum + (account.stocks[index] ?? 0n) * BigInt(price), 0n);
  const pending = packs.filter((pack) => pack.status === Status.Pending);
  const cards = ownedCards(packs);
  const shown = cards.filter((card) => chosen === null || card.tier === chosen);
  const refunded = packs.filter((pack) => pack.status === Status.Refunded);

  return (
    <section className="collection">
      <h1>Your collection</h1>
      <p className="collection-worth">
        Worth {formatAmount(worth)} mUSDC at the demo prices.{" "}
        <a href={`${EXPLORER}/account/${address}`} target="_blank" rel="noreferrer">
          View your account
        </a>
      </p>
      <dl>
        {STOCKS.map(({ code, price }, index) => (
          <div key={code}>
            <dt>{code}</dt>
            <dd>{formatAmount(account.stocks[index] ?? 0n)}</dd>
            <dd>{formatAmount((account.stocks[index] ?? 0n) * BigInt(price))} mUSDC</dd>
          </div>
        ))}
        <div>
          <dt>mUSDC</dt>
          <dd>{formatAmount(account.usdc ?? 0n)}</dd>
          <dd>To spend on packs</dd>
        </div>
      </dl>

      {pending.length > 0 && (
        <>
          <h2>Waiting to be opened</h2>
          <ul className="pending">
            {pending.map((pack) => (
              <li key={pack.id.toString()}>
                <span className={`choice-foil ${pack.product === Product.Pack ? "foil-pack" : "foil-single"}`} />
                <strong>{nameOf(pack)}</strong>
                {packAction(pack, shop) === "open" ? (
                  <button type="button" className="key" onClick={() => onOpen(pack)}>
                    Open
                  </button>
                ) : (
                  <button type="button" className="key" disabled={busy !== null} onClick={() => state.refund(pack.id)}>
                    Refund {formatAmount(pack.paid)} mUSDC
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>Your cards</h2>
      {cards.length === 0 ? (
        <div className="empty">
          <CardFan />
          <p>No cards yet. Open a pack and its cards land here.</p>
          <button type="button" className="key" onClick={onShop}>
            Go to the shop
          </button>
        </div>
      ) : (
        <>
          <div className="tiers" role="group" aria-label="Show cards by tier">
            <button type="button" aria-pressed={chosen === null} onClick={() => setChosen(null)}>
              <strong>{cards.length}</strong>
              <span>All cards</span>
            </button>
            {BEST_FIRST.map(({ name, number, value }) => {
              const count = cards.filter((card) => card.tier === number).length;
              return (
                <button
                  key={name}
                  type="button"
                  className={`tier-${name}`}
                  aria-pressed={chosen === number}
                  disabled={count === 0}
                  onClick={() => setChosen(chosen === number ? null : number)}
                >
                  <strong>{count}</strong>
                  <span>{name}</span>
                  <small>{value} mUSDC each</small>
                </button>
              );
            })}
          </div>
          <ul className="binder">
            <AnimatePresence mode="popLayout" initial={false}>
              {shown.map(({ pack, slot, stock, tier, amount }) => (
                <motion.li
                  key={`${pack.id}-${slot}`}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.3 }}
                >
                  <TiltCard stock={STOCKS[stock].code} tier={TIERS[tier - 1].name} amount={formatAmount(amount)} />
                  <span>{nameOf(pack)}</span>
                  <ProofLink pack={pack} findRevealTx={state.findRevealTx} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}
      {refunded.length > 0 && <p>Refunded: {refunded.map(nameOf).join(", ")}</p>}
    </section>
  );
}
