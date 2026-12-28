import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Product } from "../flow.ts";
import { sampleCards } from "../sample.ts";
import type { ShopState } from "../useShop.ts";
import { Counter } from "./Counter.tsx";
import { Stage, ripSeconds } from "./Stage.tsx";
import type { CardData } from "./StockCard.tsx";

const phone = window.matchMedia("(max-width: 760px)");
const useNarrow = () =>
  useSyncExternalStore(
    (onChange) => {
      phone.addEventListener("change", onChange);
      return () => phone.removeEventListener("change", onChange);
    },
    () => phone.matches,
  );

/** The headline, the pack between its halves, and the counter that sells it. */
export function Hero({ state }: { state: ShopState }) {
  const { opening } = state;
  const narrow = useNarrow();
  const [product, setProduct] = useState<Product>(Product.Pack);
  const [sample, setSample] = useState<CardData[] | null>(null);
  const [ripped, setRipped] = useState(false);
  /** Goes up after every sample, so a fresh pack drops in. */
  const [round, setRound] = useState(0);

  const packId = opening?.packId;
  useEffect(() => {
    setRipped(false);
    setSample(null);
  }, [packId]);

  const cards = opening ? (opening.reveal?.cards ?? null) : sample;
  const ready = Boolean(opening && cards && !ripped);
  const waiting = Boolean(opening && !cards && !opening.error);

  function tap() {
    if (!opening) setSample(sampleCards(product));
    setRipped(true);
  }

  function finish() {
    setRipped(false);
    setSample(null);
    setRound((n) => n + 1);
    if (opening) state.closePack();
  }

  const label = opening ? (ready ? "Tap to open your pack" : "Your sealed pack") : "Try a free sample pack";

  return (
    <section className="hero">
      <h1 className={ripped ? "is-parted" : ""}>
        <motion.span animate={{ x: ripped ? "-60%" : 0, opacity: ripped ? 0 : 1 }} transition={{ duration: 0.7 }}>
          Rip a pack.
        </motion.span>{" "}
        <motion.span animate={{ x: ripped ? "60%" : 0, opacity: ripped ? 0 : 1 }} transition={{ duration: 0.7 }}>
          Pull stock.
        </motion.span>
      </h1>

      <Stage
        id={opening ? `pack-${opening.packId}` : `shop-${product}-${round}`}
        product={opening?.product ?? product}
        cards={cards}
        ripped={ripped}
        waiting={waiting}
        ready={ready}
        label={label}
        onTap={!opening || ready ? tap : undefined}
        narrow={narrow}
      />

      <div className="hero-foot">
        <AnimatePresence mode="wait" initial={false}>
          {ripped && cards ? (
            <Result key="result" cards={cards} opening={opening} onDone={finish} />
          ) : opening ? (
            <div key="opening" className="notice" aria-live="polite">
              {waiting && <p>Drawing your cards on Stellar. This takes about ten seconds.</p>}
              {ready && <p className="notice-big">Tap the pack to open it</p>}
              {opening.error && (
                <>
                  <p role="alert">{opening.error}</p>
                  <p>Your payment is safe. If the pack cannot be opened within about 5 minutes, you can refund it.</p>
                  <div className="row">
                    <button type="button" className="key" onClick={() => void state.reveal(opening.packId, opening.product)}>
                      Try again
                    </button>
                    <button type="button" className="text-button" onClick={state.closePack}>
                      Open it later
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div key="counter">
              <p className="hero-lede">
                Tap the pack for a free sample. Every card holds mock Tesla, Apple or Nvidia stock on Stellar testnet,
                with no real value.
              </p>
              <Counter state={state} product={product} onProduct={setProduct} />
            </div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

interface ResultProps {
  cards: CardData[];
  opening: ShopState["opening"];
  onDone: () => void;
}

/** Held back until the last card has turned over, so it does not spoil the rip. */
function Result({ cards, opening, onDone }: ResultProps) {
  const button = useRef<HTMLButtonElement>(null);
  const list = cards.map((card) => `${card.amount} ${card.stock}`).join(", ");
  const txHash = opening?.reveal?.txHash;
  return (
    <motion.div
      className="notice"
      initial={{ opacity: 0, visibility: "hidden" }}
      animate={{ opacity: 1, visibility: "visible" }}
      transition={{ delay: ripSeconds(cards.length), duration: 0.25 }}
      onAnimationComplete={() => button.current?.focus({ preventScroll: true })}
    >
      <p className="notice-big" role="status">
        {opening ? `Now in your wallet: ${list}` : "That was a sample. These cards are not yours."}
      </p>
      <div className="row">
        <button type="button" className="key" ref={button} onClick={onDone}>
          {opening ? "Done" : "Back to the shop"}
        </button>
        {txHash && (
          <a href={`https://stellar.expert/explorer/testnet/tx/${txHash}`} target="_blank" rel="noreferrer">
            View the transaction
          </a>
        )}
      </div>
    </motion.div>
  );
}
