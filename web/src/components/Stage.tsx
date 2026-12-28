import { AnimatePresence, motion } from "motion/react";
import type { Product } from "../flow.ts";
import { FoilPack } from "./FoilPack.tsx";
import { CardBack, type CardData, CardFront } from "./StockCard.tsx";
import { useTilt } from "./useTilt.ts";

/** Where the cards land, in card widths and heights from the middle. */
const SPREAD = {
  row: [[[0, 0]], [[-0.55, 0], [0.55, 0]], [[-1.09, 0.02], [0, -0.02], [1.09, 0.02]]],
  /** Phones have room for two cards side by side. */
  stack: [[[0, 0]], [[-0.53, 0], [0.53, 0]], [[-0.53, -0.53], [0.53, -0.53], [0, 0.53]]],
};

interface Props {
  /** Changes whenever another pack takes the stage. */
  id: string;
  product: Product;
  cards: CardData[] | null;
  ripped: boolean;
  /** True while the draw is happening on the network. */
  waiting: boolean;
  /** True when a tap opens a pack the user bought. */
  ready: boolean;
  label: string;
  onTap?: () => void;
  narrow: boolean;
}

export function Stage({ id, product, cards, ripped, waiting, ready, label, onTap, narrow }: Props) {
  const tilt = useTilt(20, { x: 4, y: -14 });
  const spread = SPREAD[narrow ? "stack" : "row"][(cards?.length ?? 1) - 1];

  return (
    <div className={`stage ${ripped ? "is-ripped" : ""}`} {...tilt.area}>
      <motion.div className="stage-shadow" animate={{ opacity: ripped ? 0.35 : 1, scaleX: ripped ? 2.2 : 1 }} />
      <AnimatePresence mode="popLayout">
        <motion.div
          key={id}
          className="stage-item"
          initial={{ y: -90, rotateY: -150, opacity: 0 }}
          animate={{ y: 0, rotateY: 0, opacity: 1 }}
          exit={{ y: 40, rotateY: 120, opacity: 0, transition: { duration: 0.25 } }}
          transition={{ type: "spring", stiffness: 120, damping: 16 }}
        >
          <motion.div className="turntable" style={ripped ? undefined : tilt.style}>
            <motion.div
              className="turntable"
              animate={
                waiting ? { rotateZ: [-1.6, 1.6, -1.6] } : ready && !ripped ? { y: [0, -12, 0] } : { rotateZ: 0, y: 0 }
              }
              transition={waiting ? { duration: 0.5, repeat: Infinity } : ready ? { duration: 1.6, repeat: Infinity } : {}}
            >
              <FoilPack product={product} ripped={ripped}>
                {ripped &&
                  cards?.map((card, index) => (
                    <motion.div
                      key={index}
                      className="card pulled"
                      style={{ zIndex: index }}
                      initial={{ x: 0, y: "0%", z: 0, rotateY: 180, rotateZ: 0, scale: 0.92 }}
                      // Rise out of the wrapper, spread out, then turn over one by one.
                      animate={{
                        x: ["0%", "0%", `${spread[index][0] * 100}%`, `${spread[index][0] * 100}%`],
                        y: ["0%", "-50%", `${spread[index][1] * 100}%`, `${spread[index][1] * 100}%`],
                        z: [0, 0, 60, 0],
                        rotateY: [180, 180, 180, 0],
                        rotateZ: [0, (index - (cards.length - 1) / 2) * 7, 0, 0],
                        scale: [0.92, 0.96, 1, 1],
                      }}
                      transition={{
                        duration: 2.1 + index * 0.45,
                        times: [0, 0.6 / (2.1 + index * 0.45), 1.45 / (2.1 + index * 0.45), 1],
                        delay: 0.45,
                        ease: "easeInOut",
                      }}
                    >
                      <CardFront {...card} />
                      <CardBack />
                    </motion.div>
                  ))}
              </FoilPack>
            </motion.div>
          </motion.div>
        </motion.div>
      </AnimatePresence>
      {!ripped && <button type="button" className="stage-tap" aria-label={label} onClick={onTap} disabled={!onTap} />}
    </div>
  );
}

/** Seconds until the last of `count` cards has turned over. */
export const ripSeconds = (count: number) => 0.45 + 2.1 + (count - 1) * 0.45;
