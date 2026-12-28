import { MotionConfig } from "motion/react";
import { useState } from "react";
import { formatAmount } from "../../shared/stocks.ts";
import { Collection } from "./components/Collection.tsx";
import { Hero } from "./components/Hero.tsx";
import { Odds } from "./components/Odds.tsx";
import { Steps } from "./components/Steps.tsx";
import { type Pack, Status, shortAddress } from "./flow.ts";
import { useShop } from "./useShop.ts";
import { disconnect } from "./wallet.ts";

type Page = "shop" | "collection";

export function App() {
  const state = useShop();
  const [page, setPage] = useState<Page>("shop");
  const { address, account, opening, packs } = state;
  const waiting = packs.filter((pack) => pack.status === Status.Pending && pack.id !== opening?.packId).length;

  function go(next: Page) {
    setPage(next);
    window.scrollTo(0, 0);
  }

  function openPack(pack: Pack) {
    go("shop");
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
            Collection{waiting > 0 && ` (${waiting} to open)`}
          </button>
        </nav>
        {address && (
          <div className="wallet">
            {account?.usdc != null && <span>{formatAmount(account.usdc)} mUSDC</span>}
            <span title={address}>{shortAddress(address)}</span>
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
        {state.error && (
          <p className="alert" role="alert">
            {state.error}
          </p>
        )}
        {page === "shop" ? (
          <>
            <Hero state={state} />
            <Odds />
            <Steps />
          </>
        ) : (
          <Collection state={state} onOpen={openPack} />
        )}
      </main>

      <footer>
        StockPacks runs on Stellar testnet. mUSDC, mTSLA, mAAPL and mNVDA are mock assets with no value. Not affiliated
        with Tesla, Apple or Nvidia.
      </footer>
    </MotionConfig>
  );
}
