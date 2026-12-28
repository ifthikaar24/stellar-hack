import { useFrame } from "@react-three/fiber";
import type { MotionValue } from "motion/react";
import { useRef } from "react";
import { type Group, MathUtils, type PerspectiveCamera } from "three";
import { STOCKS, TIERS } from "../../../shared/stocks.ts";
import { Product, amountFor } from "../flow.ts";
import { Card } from "./Card.tsx";
import { Breeze } from "./Silk.tsx";
import { Studio, pointer } from "./Studio.tsx";
import { Wrapper } from "./Wrapper.tsx";
import { clamp, smooth } from "./foil.ts";
import { spot } from "./print.ts";

/** Cards hang on the inside of a large ring, with the viewer inside it too. */
const RADIUS = 4.6;
const GAP = 0.3;
const TIER_ORDER = [2, 1, 3, 1, 2, 0, 1, 3, 2, 1, 0, 3];
const CARDS = TIER_ORDER.map((tierIndex, index) => {
  const stock = STOCKS[index % STOCKS.length];
  const tier = TIERS[tierIndex];
  return { stock: stock.code, tier: tier.name, amount: amountFor(tier.value, stock.price) };
});
const SPAN = CARDS.length * GAP;

interface Props {
  /** 0 at the top of the page, 1 once the hero has scrolled away. */
  scroll: MotionValue<number>;
  still: boolean;
}

export default function HeroScene(props: Props) {
  return (
    <Studio>
      <Breeze still={props.still} />
      <Gallery {...props} />
    </Studio>
  );
}

function Gallery({ scroll, still }: Props) {
  const all = useRef<Group>(null);
  const pack = useRef<Group>(null);
  const cards = useRef<(Group | null)[]>([]);
  const age = useRef(0);

  useFrame(({ camera, size }, delta) => {
    const step = Math.min(delta, 0.05);
    age.current += step;
    const now = still ? 0 : age.current;
    const gone = still ? 0 : scroll.get();
    const ease = still ? 1 : 1 - Math.exp(-step * 4);

    // The text takes nearly the top half of the hero, and the set stands below it.
    const lens = Math.tan(MathUtils.degToRad((camera as PerspectiveCamera).fov / 2));
    const tall = size.width < size.height;
    camera.position.z = (tall ? 5.1 : 4.5) / 2 / lens;
    all.current!.position.y = tall ? -1.3 : -1;
    all.current!.rotation.y += ((still ? 0 : pointer.x * 0.1) - all.current!.rotation.y) * ease;
    all.current!.rotation.x += ((still ? 0 : -pointer.y * 0.05) - all.current!.rotation.x) * ease;

    const land = still ? 1 : 1 - (1 - clamp(now / 1.3)) ** 3;
    pack.current!.position.set(0, (1 - land) * 1.2 + Math.sin(now * 0.8) * 0.03, 0.55);
    pack.current!.rotation.set(-0.04, -0.2 + Math.sin(now * 0.45) * 0.16 + (1 - land) * -2.4, 0.03);

    CARDS.forEach((_, index) => {
      const card = cards.current[index]!;
      // Drift along the ring and come back in at the other end.
      const along = ((((index * GAP + now * 0.022) % SPAN) + SPAN) % SPAN) - SPAN / 2;
      const open = still ? 1 : 1 - (1 - clamp((now - 0.35) / 1.7)) ** 4;
      // Scrolling gathers the cards behind the pack.
      const angle = along * open * (1 - smooth(0.05, 0.8, gone));
      card.position.set(
        Math.sin(angle) * RADIUS,
        0.16 + Math.sin(now * 0.7 + index * 1.9) * 0.05,
        RADIUS * (1 - Math.cos(angle)) - 1.15 - Math.abs(index - 6) * 0.004,
      );
      card.rotation.set(0, -angle, Math.sin(index * 2.4) * 0.04);
      card.scale.setScalar(Math.max(0.001, 0.92 * smooth(0, 0.16, SPAN / 2 - Math.abs(along))));
    });
  });

  return (
    <group ref={all}>
      {CARDS.map((card, index) => (
        <Card key={index} {...card} ref={(group) => void (cards.current[index] = group)} />
      ))}
      <group ref={pack}>
        <Wrapper product={Product.Pack} />
      </group>
      <mesh position={[0, -1.08, 0.5]} rotation-x={-1.42}>
        <planeGeometry args={[2.4, 0.9]} />
        <meshBasicMaterial map={spot("84 48 84")} transparent opacity={0.5} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
