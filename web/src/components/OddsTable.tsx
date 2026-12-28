import { TIERS } from "../tiers.ts";

export function OddsTable() {
  return (
    <div className="odds">
      <table>
        <caption>What is in a pack</caption>
        <thead>
          <tr>
            <th scope="col">Card</th>
            <th scope="col">Odds</th>
            <th scope="col">mTSLA</th>
            <th scope="col">Worth</th>
          </tr>
        </thead>
        <tbody>
          {TIERS.map((tier) => (
            <tr key={tier.id}>
              <th scope="row">
                <i className={`swatch card-${tier.name.toLowerCase()}`} />
                {tier.name}
              </th>
              <td>{tier.odds}%</td>
              <td>{tier.amount}</td>
              <td>{tier.value} mUSDC</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        The average pack is worth 7.9 mUSDC and costs 10, so most buyers come out behind. Values use a fixed demo price
        of 400 mUSDC per mTSLA.
      </p>
    </div>
  );
}
