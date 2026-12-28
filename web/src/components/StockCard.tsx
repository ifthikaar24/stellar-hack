import { motion } from "motion/react";
import { STOCKS, type StockCode, TIERS, type TierName } from "../../../shared/stocks.ts";
import { StockArt } from "../art/StockArt.tsx";
import { useTilt } from "./useTilt.ts";

export interface CardData {
  stock: StockCode;
  tier: TierName;
  amount: string;
}

/** The printed side of a card. Its parts float at different depths. */
export function CardFront({ stock, tier, amount }: CardData) {
  const { company } = STOCKS.find(({ code }) => code === stock)!;
  const { value } = TIERS.find(({ name }) => name === tier)!;
  return (
    <div className={`card-front stock-${stock} tier-${tier}`}>
      <div className="card-stock" />
      <div className="card-window" />
      <span className="card-tier">{tier}</span>
      <div className="card-art">
        <StockArt stock={stock} />
      </div>
      <div className="card-text">
        <strong>{amount}</strong>
        <span>
          {stock} <i>mock {company}</i>
        </span>
        <span>Worth {value} mUSDC</span>
      </div>
      <div className="card-shine" />
    </div>
  );
}

export function CardBack() {
  return (
    <div className="card-back">
      <span>SP</span>
    </div>
  );
}

/** A card that turns toward the pointer. */
export function TiltCard({ rest, ...card }: CardData & { rest?: { x: number; y: number } }) {
  const tilt = useTilt(16, rest);
  return (
    <div className="tilt-area" {...tilt.area}>
      <motion.div className="card" style={tilt.style}>
        <CardFront {...card} />
      </motion.div>
    </div>
  );
}
