import { type Transition, motion } from "motion/react";
import { StockArt } from "../art/StockArt.tsx";
import { Product } from "../flow.ts";

/** Depths of the sheets that give the wrapper its thickness. */
const SHEETS = [-9, -6, -3, 3, 6];

const TEAR: Transition = { duration: 0.75, ease: [0.3, 0.1, 0.4, 1] };
const FALL: Transition = { duration: 0.8, delay: 1.05, ease: [0.5, 0, 0.9, 0.6] };

interface Props {
  product: Product;
  ripped: boolean;
  /** The cards inside, between the front and back of the wrapper. */
  children?: React.ReactNode;
}

export function FoilPack({ product, ripped, children }: Props) {
  const isPack = product === Product.Pack;
  return (
    <div className={`foil ${isPack ? "foil-pack" : "foil-single"}`}>
      <motion.div
        className="foil-lower"
        // Animating opacity here would flatten the wrapper, and the cards could
        // no longer slide out from between its sides. It falls out of view instead.
        animate={ripped ? { y: "240%", rotateX: -40, transitionEnd: { display: "none" } } : {}}
        transition={FALL}
      >
        {SHEETS.map((z) => (
          <span key={z} className="foil-sheet" style={{ transform: `translateZ(${z}px)` }} />
        ))}
        <span className="foil-face" />
        <span className="foil-title">
          Stock
          <br />
          Packs
        </span>
        <span className="foil-art">
          {isPack && <StockArt stock="mAAPL" />}
          {isPack && <StockArt stock="mNVDA" />}
          <StockArt stock="mTSLA" />
        </span>
        <span className="foil-count">{isPack ? "2 or 3 cards" : "1 card"}</span>
      </motion.div>

      {children}

      <motion.div
        className="foil-upper"
        animate={ripped ? { x: "70%", y: -190, z: 160, rotateZ: 38, rotateY: 70, opacity: [1, 1, 0] } : {}}
        transition={TEAR}
      >
        {SHEETS.map((z) => (
          <span key={z} className="foil-sheet" style={{ transform: `translateZ(${z}px)` }} />
        ))}
        <span className="foil-face" />
      </motion.div>
    </div>
  );
}
