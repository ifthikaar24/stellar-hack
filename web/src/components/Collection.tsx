import { STOCKS, TIERS, formatAmount } from "../../../shared/stocks.ts";
import { type Pack, Product, Status, packAction } from "../flow.ts";
import type { ShopState } from "../useShop.ts";
import { TiltCard } from "./StockCard.tsx";

interface Props {
  state: ShopState;
  onOpen: (pack: Pack) => void;
}

const nameOf = (pack: Pack) => `${pack.product === Product.Single ? "Single" : "Pack"} ${pack.id}`;

export function Collection({ state, onOpen }: Props) {
  const { address, account, packs, shop, busy } = state;
  if (!address) return <p className="empty">Connect your wallet in the shop to see your collection.</p>;
  if (!account || !shop) return <p className="empty">Reading your collection…</p>;

  const worth = STOCKS.reduce((sum, { price }, index) => sum + (account.stocks[index] ?? 0n) * BigInt(price), 0n);
  const pending = packs.filter((pack) => pack.status === Status.Pending);
  const opened = packs.filter((pack) => pack.status === Status.Revealed);
  const refunded = packs.filter((pack) => pack.status === Status.Refunded);

  return (
    <section className="collection">
      <h1>Your collection</h1>
      <p className="collection-worth">
        Worth {formatAmount(worth)} mUSDC at the demo prices.{" "}
        <a href={`https://stellar.expert/explorer/testnet/account/${address}`} target="_blank" rel="noreferrer">
          View your account
        </a>
      </p>
      <dl>
        {STOCKS.map(({ code }, index) => (
          <div key={code}>
            <dt>{code}</dt>
            <dd>{formatAmount(account.stocks[index] ?? 0n)}</dd>
          </div>
        ))}
        <div>
          <dt>mUSDC</dt>
          <dd>{formatAmount(account.usdc ?? 0n)}</dd>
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
      {opened.length === 0 && <p className="empty">No cards yet. Open a pack in the shop and its cards land here.</p>}
      <ul className="binder">
        {opened.flatMap((pack) =>
          pack.cards
            .filter((card) => card.tier > 0)
            .map((card, index) => (
              <li key={`${pack.id}-${index}`}>
                <TiltCard
                  stock={STOCKS[card.stock].code}
                  tier={TIERS[card.tier - 1].name}
                  amount={formatAmount(card.amount)}
                />
                <span>{nameOf(pack)}</span>
              </li>
            )),
        )}
      </ul>
      {refunded.length > 0 && <p>Refunded: {refunded.map(nameOf).join(", ")}</p>}
    </section>
  );
}
