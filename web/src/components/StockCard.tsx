import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { STOCKS, TIERS } from "../../../shared/stocks.ts";
import { type CardData, cardPrint, fontsReady } from "../art/print.ts";
import { useTilt } from "./useTilt.ts";

/** A flat card that turns toward the pointer. */
export function TiltCard(card: CardData) {
  const { stock, tier, amount } = card;
  const tilt = useTilt(14);
  const [picture, setPicture] = useState<string>();
  useEffect(() => {
    void fontsReady.then(() => setPicture(cardPrint({ stock, tier, amount }).toDataURL()));
  }, [stock, tier, amount]);
  const { company } = STOCKS.find(({ code }) => code === stock)!;
  const { value } = TIERS.find(({ name }) => name === tier)!;
  return (
    <div className="tilt-area" {...tilt.area}>
      <motion.div className={`card tier-${tier}`} style={tilt.style}>
        <img src={picture} alt={`${tier}: ${amount} ${stock}, mock ${company}, worth ${value} mUSDC`} />
        <span className="card-shine" />
      </motion.div>
    </div>
  );
}
