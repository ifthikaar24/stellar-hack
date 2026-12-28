import { useReducedMotion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Product } from "../../../shared/contract.ts";
import { STOCKS, TIERS } from "../../../shared/stocks.ts";
import { fontsReady, wrapperPrint } from "../art/print.ts";
import { amountFor } from "../flow.ts";
import type { ShopState } from "../useShop.ts";
import { CardFan } from "./CardFan.tsx";
import { EXPLORER } from "./Proof.tsx";
import { TiltCard } from "./StockCard.tsx";

const REPO = "https://github.com/ifthikaar24/stellar-hack";
const MARKET_SOURCE = "https://cointelegraph.com/news/stellar-tokenized-rwa-market-nears-4b-after-fourfold-2026-growth";

const SLIDES = [
  "StockPacks",
  "The problem",
  "The idea",
  "The cards",
  "How it works",
  "Buyer protection",
  "Proof",
  "The market",
  "What is real",
  "Try it",
];

const FORWARD = ["ArrowRight", "ArrowDown", "PageDown", " "];
const BACK = ["ArrowLeft", "ArrowUp", "PageUp"];

interface Props {
  state: ShopState;
  onShop: () => void;
  onProof: () => void;
}

/** The pitch as full-screen slides. Scroll, use the keys or the dots, or save it as a PDF. */
export function Pitch({ state, onShop, onProof }: Props) {
  const { shop, contractId } = state;
  const deck = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const [current, setCurrent] = useState(0);

  const show = useCallback(
    (index: number) => deck.current?.children[index]?.scrollIntoView({ behavior: still ? "auto" : "smooth" }),
    [still],
  );

  useEffect(() => {
    document.documentElement.classList.add("has-slides");
    return () => document.documentElement.classList.remove("has-slides");
  }, []);

  // The slide that crosses the middle of the window is the current one.
  useEffect(() => {
    const slides = [...deck.current!.children];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) if (isIntersecting) setCurrent(slides.indexOf(target));
      },
      { rootMargin: "-50% 0px" },
    );
    for (const slide of slides) observer.observe(slide);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      // Space presses a focused button.
      if (event.key === " " && (event.target as Element).closest("button, a, input")) return;
      const step = FORWARD.includes(event.key) ? 1 : BACK.includes(event.key) ? -1 : 0;
      const next = current + step;
      if (!step || next < 0 || next >= SLIDES.length) return;
      event.preventDefault();
      show(next);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, show]);

  return (
    <>
      <div className="deck" ref={deck}>
        <Slide>
          <div className="slide-split">
            <div>
              <h1>Rip a pack. Pull a stock.</h1>
              <p className="slide-lead">
                StockPacks turns buying a tokenized stock into opening a pack of cards. It runs on Stellar testnet, with
                mock stocks and no real money.
              </p>
              <button type="button" className="key" onClick={onShop}>
                Open a free sample
              </button>
            </div>
            <CardFan />
          </div>
        </Slide>

        <Slide>
          <h2>A first tokenized stock is hard to get excited about</h2>
          <ul className="slide-points">
            <Point title="It starts with a form">
              Which token, how much, at what price? Newcomers do not know yet.
            </Point>
            <Point title="Then comes the setup">
              A wallet, a network fee and an approval for each asset, before anything happens.
            </Point>
            <Point title="And it ends with a number">
              A balance goes up a little. There is nothing to look forward to or show a friend.
            </Point>
          </ul>
        </Slide>

        <Slide>
          <h2>So we made the purchase a reveal</h2>
          <ol className="slide-points slide-pictures">
            <Point title="Buy" picture={<Wrapper />}>
              Pay 10 mUSDC for a card or 25 for a pack of 2 or 3. mUSDC is our free test money.
            </Point>
            <Point title="Tap" picture={<CardFan />}>
              The contract draws the cards, and the pack tears open.
            </Point>
            <Point title="Keep" picture={<TiltCard stock="mNVDA" tier="Rare" amount={amountFor(30, 200)} />}>
              The stock on each card is a token balance in your own wallet.
            </Point>
          </ol>
        </Slide>

        <Slide>
          <h2>Four kinds of card, three stocks</h2>
          <ul className="slide-cards">
            {TIERS.map(({ name, odds, value }, index) => {
              const { code, price } = STOCKS[index % STOCKS.length];
              return (
                <li key={name}>
                  <TiltCard stock={code} tier={name} amount={amountFor(value, price)} />
                  <strong>{odds}%</strong>
                  <span>
                    {name}, {value} mUSDC
                  </span>
                </li>
              );
            })}
          </ul>
          <p>A card costs 10 mUSDC and is worth 7.9 on average. Most buyers come out behind, and the shop says so.</p>
        </Slide>

        <Slide>
          <h2>Buying and drawing are two transactions</h2>
          <ol className="slide-points">
            <Point title="1. The buyer pays">
              The wallet signs <code>buy_pack</code>. The contract takes the payment and sets aside the best payout for
              every card.
            </Point>
            <Point title="2. The server asks for the draw">
              It signs <code>reveal</code>, which starts the draw. The picking happens in the contract.
            </Point>
            <Point title="3. The contract draws and pays">
              A Soroban contract picks the cards and sends the stock to the buyer in the same transaction.
            </Point>
          </ol>
          <p>
            In one transaction, a buyer could cancel every bad draw. In two, the payment is made before the cards exist.
          </p>
        </Slide>

        <Slide>
          <h2>The contract protects the buyer</h2>
          <ul className="slide-points slide-four">
            <Point title="Every pack is covered">
              It sells a pack only if it could pay the best card in every slot.
            </Point>
            <Point title="Payments never get stuck">
              If a pack is not opened in about 5 minutes, the buyer can take the money back.
            </Point>
            <Point title="One result per pack">A pack is opened once or refunded once, never both.</Point>
            <Point title="Any draw goes through">
              All three stocks move every time, even at zero, so no result can fail for touching the wrong balance.
            </Point>
          </ul>
          <p>19 contract tests cover these rules, including both orders of reveal and refund.</p>
        </Slide>

        <Slide>
          <h2>Every pull can be checked</h2>
          <dl className="slide-numbers">
            <div>
              <dt>packs sold by this contract, including our own tests</dt>
              <dd>{shop ? shop.packs_sold.toString() : "…"}</dd>
            </div>
            <div>
              <dt>more cards it can sell with every payout covered</dt>
              <dd>{shop ? shop.cards_available : "…"}</dd>
            </div>
            <div>
              <dt>databases. The site reads everything from Stellar</dt>
              <dd>0</dd>
            </div>
          </dl>
          <div className="slide-actions">
            <button type="button" className="key" onClick={onProof}>
              See the latest pulls
            </button>
            {contractId && (
              <a href={`${EXPLORER}/contract/${contractId}`} target="_blank" rel="noreferrer">
                View the contract
              </a>
            )}
          </div>
        </Slide>

        <Slide>
          <h2>Tokenized assets are growing fast on Stellar</h2>
          <dl className="slide-numbers">
            <div>
              <dt>of tokenized real-world assets on Stellar in August 2026</dt>
              <dd>Nearly $4 billion</dd>
            </div>
            <div>
              <dt>the level at the end of 2025</dt>
              <dd>Over 4 times</dd>
            </div>
          </dl>
          <p>
            The assets are there. StockPacks is for the people who are not: crypto newcomers who want a first taste of
            tokenized stocks.{" "}
            <a href={MARKET_SOURCE} target="_blank" rel="noreferrer">
              Source: Cointelegraph
            </a>
          </p>
        </Slide>

        <Slide>
          <h2>What is real, and what is next</h2>
          <ul className="slide-points">
            <Point title="Works today">
              Buying, drawing, payouts and refunds, all on testnet. Anyone can deploy a copy with one command.
            </Point>
            <Point title="Mocked for the demo">
              The stocks, the money and the prices. The randomness cannot be verified independently, and our server
              starts each draw.
            </Point>
            <Point title="Needed for a real launch">
              Verifiable randomness, licensed stock tokens and legal advice. After that, packs you can send as a gift.
            </Point>
          </ul>
        </Slide>

        <Slide>
          <div className="slide-split">
            <div>
              <h2 className="slide-title">Open your first pack</h2>
              <p className="slide-lead">The free sample needs no wallet.</p>
              <div className="slide-actions">
                <button type="button" className="key" onClick={onShop}>
                  Go to the shop
                </button>
                <a href={REPO} target="_blank" rel="noreferrer">
                  View the code
                </a>
              </div>
            </div>
            <CardFan />
          </div>
        </Slide>
      </div>

      <div className="deck-controls">
        <ol aria-label="Slides">
          {SLIDES.map((name, index) => (
            <li key={name}>
              <button
                type="button"
                aria-label={name}
                title={name}
                aria-current={index === current ? "true" : undefined}
                onClick={() => show(index)}
              />
            </li>
          ))}
        </ol>
        <button type="button" className="text-button" onClick={() => window.print()}>
          Save as PDF
        </button>
      </div>
    </>
  );
}

function Wrapper() {
  const [picture, setPicture] = useState<string>();
  useEffect(() => {
    void fontsReady.then(() => setPicture(wrapperPrint(Product.Pack).toDataURL("image/webp")));
  }, []);
  return <img className="slide-wrapper" src={picture} alt="" />;
}

function Slide({ children }: { children: ReactNode }) {
  return (
    <section className="slide">
      <div>{children}</div>
    </section>
  );
}

function Point({ title, picture, children }: { title: string; picture?: ReactNode; children: ReactNode }) {
  return (
    <li>
      {picture && <div className="slide-picture">{picture}</div>}
      <h3>{title}</h3>
      <p>{children}</p>
    </li>
  );
}
