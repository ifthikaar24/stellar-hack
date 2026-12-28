import { useReducedMotion } from "motion/react";
import { type Ref, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Product } from "../../../shared/contract.ts";
import type { CardData } from "../art/print.ts";
import { sampleCards } from "../sample.ts";
import type { ShopState } from "../useShop.ts";
import { Counter } from "./Counter.tsx";
import { EXPLORER } from "./Proof.tsx";
import { Scene } from "./Scene.tsx";
import { TiltCard } from "./StockCard.tsx";

const PackScene = lazy(() => import("../three/PackScene.tsx"));

/** The result shows after this long even if the animation never finishes. */
const SETTLE_LIMIT_MS = 12_000;

interface Props {
  state: ShopState;
  /** Holds back the 3D stage while another scene is getting ready. */
  wait: boolean;
  onReady: () => void;
  ref: Ref<HTMLElement>;
}

/** Choose a pack, buy it, tap it open. */
export function PackRoom({ state, wait, onReady, ref }: Props) {
  const { opening } = state;
  const still = useReducedMotion() ?? false;
  const [product, setProduct] = useState<Product>(Product.Pack);
  const [ripped, setRipped] = useState(false);
  /** True once every card has turned over. */
  const [settled, setSettled] = useState(false);
  /** Goes up after every sample, so a fresh pack drops in. */
  const [round, setRound] = useState(0);
  /** Drawn before the tap, so its cards are ready to show without a stutter. */
  const [sample, setSample] = useState<CardData[]>(() => sampleCards(product));

  function choose(next: Product) {
    if (next === product) return;
    setProduct(next);
    setSample(sampleCards(next));
  }

  const packId = opening?.packId;
  useEffect(() => {
    setRipped(false);
    setSettled(false);
  }, [packId]);

  const settle = useCallback(() => setSettled(true), []);
  useEffect(() => {
    if (!ripped) return;
    const timer = setTimeout(settle, SETTLE_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [ripped, settle]);

  const cards = opening ? (opening.reveal?.cards ?? null) : sample;
  const ready = Boolean(opening && cards && !ripped);
  const waiting = Boolean(opening && !cards && !opening.error);

  function finish() {
    setRipped(false);
    setSettled(false);
    setRound((n) => n + 1);
    setSample(sampleCards(product));
    if (opening) state.closePack();
  }

  const shown = opening?.product ?? product;
  const label = opening ? (ready ? "Tap to open your pack" : "Your sealed pack") : "Try a free sample pack";

  return (
    <section className={`pack-room ${opening || ripped ? "is-dusk" : ""}`} ref={ref}>
      <div className="pack-room-head">
        <h2>{opening ? "Your pack" : ripped ? "Free sample" : "Pick your pack"}</h2>
        <p>
          {opening
            ? "Paid for, and sealed until you tap it."
            : ripped
              ? "Drawn in your browser with the real odds."
              : "Tap the pack to open a free sample. Buy one to keep the cards."}
        </p>
      </div>

      <div className="stage" data-cards={ripped ? cards?.length : 0}>
        <Scene flat={<FlatStage product={shown} cards={ripped ? cards : null} onSettled={settle} />}>
          {!wait && (
            <PackScene
              id={opening ? `pack-${opening.packId}` : `shop-${product}-${round}`}
              product={shown}
              onOther={opening ? undefined : () => choose(product === Product.Pack ? Product.Single : Product.Pack)}
              cards={cards}
              ripped={ripped}
              waiting={waiting}
              ready={ready}
              still={still}
              onSettled={settle}
              onReady={onReady}
            />
          )}
        </Scene>
        {!ripped && (
          <button
            type="button"
            className="stage-tap"
            aria-label={label}
            onClick={() => setRipped(true)}
            disabled={Boolean(opening) && !ready}
          />
        )}
      </div>

      <div className="pack-room-foot">
        {ripped && cards ? (
          settled && <Result cards={cards} opening={opening} onDone={finish} />
        ) : opening ? (
          <div className="notice" aria-live="polite">
            {waiting && <p>Drawing your cards on Stellar. This takes about ten seconds.</p>}
            {ready && <p className="notice-big">Tap the pack to open it</p>}
            {opening.error && (
              <>
                <p role="alert">{opening.error}</p>
                <p>Your payment is safe. If the pack cannot be opened within about 5 minutes, you can refund it.</p>
                <div className="row">
                  <button
                    type="button"
                    className="key"
                    onClick={() => void state.reveal(opening.packId, opening.product)}
                  >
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
          <>
            {state.error && (
              <p className="alert" role="alert">
                {state.error}
              </p>
            )}
            <Counter state={state} product={product} onProduct={choose} />
          </>
        )}
      </div>
    </section>
  );
}

/** Stands in for the 3D stage in browsers without WebGL. */
function FlatStage({
  product,
  cards,
  onSettled,
}: {
  product: Product;
  cards: CardData[] | null;
  onSettled: () => void;
}) {
  useEffect(() => {
    if (cards) onSettled();
  }, [cards, onSettled]);
  return (
    <div className="flat">
      {cards ? (
        cards.map((card, index) => <TiltCard key={index} {...card} />)
      ) : (
        <span className={`choice-foil ${product === Product.Pack ? "foil-pack" : "foil-single"}`} />
      )}
    </div>
  );
}

interface ResultProps {
  cards: CardData[];
  opening: ShopState["opening"];
  onDone: () => void;
}

function Result({ cards, opening, onDone }: ResultProps) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  const list = cards.map((card) => `${card.amount} ${card.stock}`).join(", ");
  const txHash = opening?.reveal?.txHash;
  return (
    <div className="notice">
      <p className="notice-big" role="status">
        {opening ? `Now in your wallet: ${list}` : "That was a sample. These cards are not yours."}
      </p>
      <div className="row">
        <button type="button" className="key" ref={button} onClick={onDone}>
          {opening ? "Done" : "Back to the shop"}
        </button>
        {txHash && (
          <a href={`${EXPLORER}/tx/${txHash}`} target="_blank" rel="noreferrer">
            View the transaction
          </a>
        )}
      </div>
    </div>
  );
}
