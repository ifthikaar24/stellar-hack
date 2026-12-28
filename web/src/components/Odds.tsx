import { useReducedMotion } from "motion/react";
import { lazy, useState } from "react";
import { STOCKS, TIERS, type TierName } from "../../../shared/stocks.ts";
import { amountFor } from "../flow.ts";
import { Scene } from "./Scene.tsx";
import { TiltCard } from "./StockCard.tsx";

const OddsScene = lazy(() => import("../three/OddsScene.tsx"));

/** The odds table doubles as the control for the cards beside it. */
export function Odds({ wait }: { wait: boolean }) {
  const [chosen, setChosen] = useState<TierName>("Rare");
  const still = useReducedMotion() ?? false;
  const tier = TIERS.find(({ name }) => name === chosen)!;
  return (
    <section className="odds-room">
      <div className="odds">
        <h2>What you can pull</h2>
        <div className="shelf">
          <Scene
            flat={
              <div className="flat">
                {STOCKS.map(({ code, price }) => (
                  <TiltCard key={code} stock={code} tier={tier.name} amount={amountFor(tier.value, price)} />
                ))}
              </div>
            }
          >
            {!wait && <OddsScene tier={tier.name} still={still} />}
          </Scene>
        </div>
        <div className="odds-table">
          <table>
            <caption>Odds for each card. Pick a row to see its cards.</caption>
            <thead>
              <tr>
                <th scope="col">Card</th>
                <th scope="col">Chance</th>
                <th scope="col">Worth</th>
              </tr>
            </thead>
            <tbody>
              {TIERS.map(({ name, odds, value }) => (
                <tr key={name} className={name === chosen ? "is-chosen" : ""} onClick={() => setChosen(name)}>
                  <th scope="row">
                    <label>
                      <input type="radio" name="tier" checked={name === chosen} onChange={() => setChosen(name)} />
                      {name}
                    </label>
                  </th>
                  <td>{odds}%</td>
                  <td>{value} mUSDC</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            The three stocks are equally likely, and a pack holds 2 or 3 cards with equal chance. A card is worth 7.9
            mUSDC on average and costs 10. A pack averages 19.75 and costs 25. Most buyers come out behind.
          </p>
          <p>
            Values use fixed demo prices, not market data:{" "}
            {STOCKS.map(({ code, price }) => `${code} ${price}`).join(", ")} mUSDC per share.
          </p>
        </div>
      </div>
    </section>
  );
}
