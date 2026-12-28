import { MotionConfig } from "motion/react";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Status } from "../../shared/contract.ts";
import { formatAmount } from "../../shared/stocks.ts";
import { Collection } from "./components/Collection.tsx";
import { Hero } from "./components/Hero.tsx";
import { Odds } from "./components/Odds.tsx";
import { PackRoom } from "./components/PackRoom.tsx";
import { Pitch } from "./components/Pitch.tsx";
import { Proof } from "./components/Proof.tsx";
import { Steps } from "./components/Steps.tsx";
import { type Pack, shortAddress } from "./flow.ts";
import { PATHS, type Page, usePage } from "./pages.ts";
import { useShop } from "./useShop.ts";
import { disconnect } from "./wallet.ts";

/** The hero cards spread out first. The next scene loads after that. */
const INTRO_MS = 1800;

export function App() {
  const state = useShop();
  const [page, go] = usePage();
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
          <PageLink to="shop" current={page} go={go}>
            Shop
          </PageLink>
          <PageLink to="collection" current={page} go={go}>
            Collection
            {waiting > 0 && (
              <>
                {" "}
                ({waiting}
                <span className="wide-only"> to open</span>)
              </>
            )}
          </PageLink>
          <PageLink to="proof" current={page} go={go}>
            Proof
          </PageLink>
          <PageLink to="pitch" current={page} go={go}>
            Pitch
          </PageLink>
        </nav>
        {address && (
          <div className="wallet">
            {account?.usdc != null && <span>{formatAmount(account.usdc)} mUSDC</span>}
            <span className="wide-only" title={address}>
              {shortAddress(address)}
            </span>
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

interface PageLinkProps {
  to: Page;
  current: Page;
  go: (page: Page) => void;
  children: ReactNode;
}

/** A real link, so it can also be copied or opened in a new tab. */
function PageLink({ to, current, go, children }: PageLinkProps) {
  function onClick(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to);
  }
  return (
    <a href={PATHS[to]} aria-current={to === current ? "page" : undefined} onClick={onClick}>
      {children}
    </a>
  );
}
