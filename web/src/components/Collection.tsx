import { Status, formatAmount, packAction } from "../flow.ts";
import { STOCK_PRICE, TIERS } from "../tiers.ts";
import type { ShopState } from "../useShop.ts";

interface Props {
  state: ShopState;
  onOpen: (packId: bigint) => void;
}

export function Collection({ state, onOpen }: Props) {
  const { address, account, packs, shop, busy } = state;
  if (!address) return <p className="empty">Connect your wallet in the shop to see your collection.</p>;
  if (!account || !shop) return <p className="empty">Reading your collection…</p>;

  const stock = account.stock ?? 0n;
  return (
    <section className="collection">
      <dl className="balances">
        <div>
          <dt>Mock Tesla stock</dt>
          <dd>
            {formatAmount(stock)} <span>mTSLA</span>
          </dd>
          <dd className="balance-note">{formatAmount(stock * BigInt(STOCK_PRICE))} mUSDC at the demo price</dd>
        </div>
        <div>
          <dt>Test money</dt>
          <dd>
            {formatAmount(account.usdc ?? 0n)} <span>mUSDC</span>
          </dd>
          <dd className="balance-note">
            <a href={`https://stellar.expert/explorer/testnet/account/${address}`} target="_blank" rel="noreferrer">
              View your account
            </a>
          </dd>
        </div>
      </dl>

      <h2>Your packs</h2>
      {packs.length === 0 ? (
        <p className="empty">No packs yet. Buy one in the shop and its card will show up here.</p>
      ) : (
        <ul className="pack-list">
          {packs.map((pack) => {
            const tier = TIERS.find(({ id }) => id === pack.tier);
            const action = packAction(pack, shop);
            return (
              <li key={pack.id.toString()}>
                <i className={`swatch ${tier ? `card-${tier.name.toLowerCase()}` : "swatch-sealed"}`} />
                <span>Pack {pack.id.toString()}</span>
                <strong>
                  {tier ? tier.name : pack.status === Status.Refunded ? "Refunded" : "Not opened"}
                </strong>
                <span className="pack-list-end">
                  {tier && `${formatAmount(pack.amount)} mTSLA`}
                  {action === "open" && (
                    <button type="button" className="button-quiet" onClick={() => onOpen(pack.id)}>
                      Open
                    </button>
                  )}
                  {action === "refund" && (
                    <button
                      type="button"
                      className="button-quiet"
                      disabled={busy !== null}
                      onClick={() => state.refund(pack.id)}
                    >
                      Refund {formatAmount(shop.price)} mUSDC
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
