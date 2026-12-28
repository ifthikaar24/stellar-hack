import { useEffect, useState } from "react";
import { STOCKS, TIERS, formatAmount } from "../../../shared/stocks.ts";
import { type Pack, latestPulls, nameOf, shortAddress, timeAgo } from "../flow.ts";
import type { ShopState } from "../useShop.ts";

/** A public explorer that StockPacks does not run. */
export const EXPLORER = "https://stellar.expert/explorer/testnet";

const SHOWN = 10;

/** Recent pulls, each with a link to check it outside this site. */
export function Proof({ state, onShop }: { state: ShopState; onShop: () => void }) {
  const { shop, packs, contractId, address } = state;
  const pulls = latestPulls(packs ?? [], SHOWN);
  return (
    <section className="proof">
      <div className="proof-text">
        <h1>Check any pull yourself</h1>
        <p>The stocks are mock, but every pull is a real transaction on Stellar testnet.</p>
        <p>
          To check one, open its transaction and press the double arrow beside “invoked contract”. The lines that say
          “credited to account” show the tokens reaching the buyer. Cards of the same stock are added together.
        </p>
        <p>Your browser reads this list from the Stellar network, and we do not run the explorer.</p>
        {contractId && (
          <a href={`${EXPLORER}/contract/${contractId}`} target="_blank" rel="noreferrer">
            View the contract
          </a>
        )}
      </div>
      {!shop || !packs ? (
        <p>{state.loadError ? "The latest pulls could not be loaded." : "Reading the latest pulls…"}</p>
      ) : pulls.length === 0 ? (
        <div>
          <p>No packs have been opened yet. The first one will show up here.</p>
          <button type="button" className="key" onClick={onShop}>
            Go to the shop
          </button>
        </div>
      ) : (
        <ul className="pulls" aria-label="Latest pulls">
          {pulls.map((pack) => (
            <li key={pack.id.toString()}>
              <div>
                <strong>{nameOf(pack)}</strong>
                <span>{pack.buyer === address ? "You" : shortAddress(pack.buyer)}</span>
                <span>{timeAgo(shop.ledger - pack.changed_at)}</span>
              </div>
              <ul>
                {pack.cards
                  .filter((card) => card.tier > 0)
                  .map(({ stock, tier, amount }, slot) => (
                    <li key={slot} className={`tier-${TIERS[tier - 1].name}`}>
                      {formatAmount(amount)} {STOCKS[stock].code}, {TIERS[tier - 1].name}
                    </li>
                  ))}
              </ul>
              <ProofLink pack={pack} findRevealTx={state.findRevealTx} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface ProofLinkProps {
  pack: Pack;
  findRevealTx: ShopState["findRevealTx"];
}

/**
 * Links to the transaction that opened a pack. The network forgets which one it
 * was after about a week, so older packs link to the ledger that contains it.
 */
export function ProofLink({ pack, findRevealTx }: ProofLinkProps) {
  /** Undefined while looking, null when the network no longer knows. */
  const [txHash, setTxHash] = useState<string | null>();
  const { id, changed_at } = pack;
  useEffect(() => {
    let current = true;
    void findRevealTx(id, changed_at).then((found) => current && setTxHash(found));
    return () => {
      current = false;
    };
  }, [id, changed_at, findRevealTx]);
  if (txHash === undefined) return <span className="proof-wait">Finding…</span>;
  return (
    <a
      href={txHash ? `${EXPLORER}/tx/${txHash}` : `${EXPLORER}/ledger/${changed_at}`}
      aria-label={`View ${txHash ? "transaction" : "ledger"} for ${nameOf(pack)}`}
      target="_blank"
      rel="noreferrer"
    >
      {txHash ? "View transaction" : "View ledger"}
    </a>
  );
}
