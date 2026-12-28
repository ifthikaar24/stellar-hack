import { useState } from "react";
import { Collection } from "./components/Collection.tsx";
import { Counter } from "./components/Counter.tsx";
import { OddsTable } from "./components/OddsTable.tsx";
import { PackStage } from "./components/PackStage.tsx";
import { Status, formatAmount, shortAddress } from "./flow.ts";
import { useShop } from "./useShop.ts";
import { disconnect } from "./wallet.ts";

type Page = "shop" | "collection";

export function App() {
  const state = useShop();
  const [page, setPage] = useState<Page>("shop");
  const { address, account, opening, packs } = state;
  const waiting = packs.filter((pack) => pack.status === Status.Pending && pack.id !== opening?.packId).length;

  function openPack(packId: bigint) {
    setPage("shop");
    void state.reveal(packId);
  }

  return (
    <>
      <header>
        <span className="wordmark">StockPacks</span>
        <nav>
          {(["shop", "collection"] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-current={page === name ? "page" : undefined}
              onClick={() => setPage(name)}
            >
              {name === "shop" ? "Shop" : "Collection"}
            </button>
          ))}
        </nav>
        {address && (
          <div className="wallet">
            {account?.usdc != null && <span>{formatAmount(account.usdc)} mUSDC</span>}
            <span title={address}>{shortAddress(address)}</span>
            <button type="button" onClick={() => void disconnect()}>
              Disconnect
            </button>
          </div>
        )}
      </header>

      <main>
        {state.loadError && (
          <p className="alert" role="alert">
            {state.loadError}{" "}
            <button type="button" className="button-quiet" onClick={() => void state.refresh()}>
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
          <div className="shop">
            <PackStage
              opening={opening}
              busy={state.busy !== null}
              onRetry={() => void state.reveal(opening!.packId)}
              onDone={state.closePack}
            />
            <div className="counter">
              <h1>Tear a pack. Keep the stock.</h1>
              <p className="lede">Every pack holds one card, and every card is a slice of mock tokenized Tesla stock.</p>
              <Counter state={state} />
              {waiting > 0 && (
                <p className="waiting">
                  You have {waiting === 1 ? "1 unopened pack" : `${waiting} unopened packs`}.{" "}
                  <button type="button" className="button-quiet" onClick={() => setPage("collection")}>
                    Go to collection
                  </button>
                </p>
              )}
              <OddsTable />
            </div>
          </div>
        ) : (
          <Collection state={state} onOpen={openPack} />
        )}
      </main>

      <footer>
        Stellar testnet demo. mUSDC and mTSLA are mock assets with no value. Not affiliated with Tesla, Inc.
      </footer>
    </>
  );
}
