import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { cardBackPrint, fontsReady } from "../art/print.ts";

/** From left to right. The middle card is drawn last, so it lies on top. */
const SPOTS = [-1, 1, 0];

/** Three cards, face down, for a collection with nothing to show yet. They spread under the pointer. */
export function CardFan() {
  const [picture, setPicture] = useState<string>();
  useEffect(() => {
    void fontsReady.then(() => setPicture(cardBackPrint().toDataURL()));
  }, []);
  return (
    <motion.div className="fan" aria-hidden="true" initial="stacked" animate="fanned" whileHover="spread">
      {SPOTS.map((spot) => (
        <motion.img
          key={spot}
          src={picture}
          alt=""
          variants={{
            stacked: { x: "0%", y: "0%", rotate: 0 },
            fanned: { x: `${spot * 52}%`, y: `${Math.abs(spot) * 7}%`, rotate: spot * 11 },
            spread: { x: `${spot * 68}%`, y: `${Math.abs(spot) * 10}%`, rotate: spot * 15 },
          }}
          transition={{ type: "spring", stiffness: 120, damping: 15 }}
        />
      ))}
    </motion.div>
  );
}
