import { MotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatAmount } from "../../shared/stocks.ts";
import { Collection } from "./components/Collection.tsx";
import { Hero } from "./components/Hero.tsx";
import { Odds } from "./components/Odds.tsx";
import { PackRoom } from "./components/PackRoom.tsx";
import { Pitch } from "./components/Pitch.tsx";
import { Proof } from "./components/Proof.tsx";
import { Steps } from "./components/Steps.tsx";
import { type Pack, Status, shortAddress } from "./flow.ts";
import { useShop } from "./useShop.ts";
import { disconnect } from "./wallet.ts";

/** The hero cards spread out first. The next scene loads after that. */
const INTRO_MS = 1800;

type Page = "shop" | "collection" | "proof" | "pitch";

export function App() {
  const state = useShop();
  const [page, setPage] = useState<Page>("shop");
  const { address, account, opening, myPacks } = state;
  const waiting = myPacks.filter((pack) => pack.status === Status.Pending && pack.id !== opening?.packId).length;

  /** How many 3D scenes are ready. They load one after another, so the page never freezes. */
  const [scenes, setScenes] = useState(0);
  const packRoom = useRef<HTMLElement>(null);
  /** Set when the shop should open at the pack instead of at the top. */
  const toPack = useRef(false);
  useEffect(() => {
    if (page === "shop" && toPack.current) packRoom.current?.scrollIntoView();
    toPack.current = false;
  }, [page]);

  function go(next: Page) {
    setPage(next);
    window.scrollTo(0, 0);
  }

  function goToPack() {
    toPack.current = true;
    go("shop");
  }

  function openPack(pack: Pack) {
    goToPack();
    void state.reveal(pack.id, pack.product);
  }

  return (
    <MotionConfig reducedMotion="user">
      <header>
        <span className="wordmark">StockPacks</span>
        <nav>
          <button type="button" aria-current={page === "shop" ? "page" : undefined} onClick={() => go("shop")}>
            Shop
          </button>
          <button type="button" aria-current={page === "collection" ? "page" : undefined} onClick={() => go("collection")}>
            Collection
            {waiting > 0 && (
              <>
                {" "}
                ({waiting}
                <span className="wide-only"> to open</span>)
              </>
            )}
          </button>
          <button type="button" aria-current={page === "proof" ? "page" : undefined} onClick={() => go("proof")}>
            Proof
          </button>
          <button type="button" aria-current={page === "pitch" ? "page" : undefined} onClick={() => go("pitch")}>
            Pitch
          </button>
        </nav>
        {address && (
          <div className="wallet">
            {account?.usdc != null && <span>{formatAmount(account.usdc)} mUSDC</span>}
            <span className="wide-only" title={address}>{shortAddress(address)}</span>
            <button type="button" className="text-button" onClick={() => void disconnect()}>
              Disconnect
            </button>
          </div>
        )}
      </header>

      <main>
        {state.loadError && (
          <p className="alert" role="alert">
            {state.loadError}{" "}
            <button type="button" className="text-button" onClick={() => void state.refresh()}>
              Reload
            </button>
          </p>
        )}
        {state.error && page === "collection" && (
          <p className="alert" role="alert">
            {state.error}
          </p>
        )}
        {page === "pitch" && <Pitch state={state} onShop={goToPack} onProof={() => go("proof")} />}
        {page === "proof" && <Proof state={state} onShop={() => go("shop")} />}
        {page === "collection" && <Collection state={state} onOpen={openPack} onShop={() => go("shop")} />}
        {page === "shop" && (
          <>
            <Hero
              onStart={() => packRoom.current?.scrollIntoView({ behavior: "smooth" })}
              onReady={() => setTimeout(() => setScenes((n) => Math.max(n, 1)), INTRO_MS)}
            />
            <PackRoom state={state} ref={packRoom} wait={scenes < 1} onReady={() => setScenes(2)} />
            <Odds wait={scenes < 2} />
            <Steps />
          </>
        )}
      </main>

      <footer>
        StockPacks runs on Stellar testnet. mUSDC, mTSLA, mAAPL and mNVDA are mock assets with no value. Not affiliated
        with Tesla, Apple or Nvidia.
      </footer>
    </MotionConfig>
  );
}
