import type { Reveal } from "../api.ts";
import { TIERS } from "../tiers.ts";

/** Bar heights for the chart on the card, from a poor pull to a great one. */
const BARS = {
  Dust: [30, 24, 27, 18, 20, 12],
  Common: [22, 28, 24, 34, 30, 38],
  Rare: [18, 30, 26, 44, 52, 64],
  Grail: [16, 28, 40, 58, 76, 96],
};

export function Card({ reveal }: { reveal: Reveal }) {
  const tier = TIERS.find(({ name }) => name === reveal.tier)!;
  return (
    <div className={`card card-${tier.name.toLowerCase()}`}>
      <div className="card-top">
        <strong>{tier.name}</strong>
        <span>Pack {reveal.packId}</span>
      </div>
      <svg className="card-art" viewBox="0 0 160 110" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
        {BARS[tier.name].map((height, index) => (
          <rect key={index} x={11 + index * 24} y={110 - height} width="18" height={height} />
        ))}
      </svg>
      <p className="card-amount">
        {reveal.amount}
        <span>mTSLA</span>
      </p>
      <p className="card-value">{tier.value} mUSDC at the demo price</p>
    </div>
  );
}
