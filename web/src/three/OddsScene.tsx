import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { type Group, MathUtils, type PerspectiveCamera } from "three";
import { STOCKS, type TierName, TIERS } from "../../../shared/stocks.ts";
import { amountFor } from "../flow.ts";
import { Card } from "./Card.tsx";
import { Breeze } from "./Silk.tsx";
import { Studio, pointer } from "./Studio.tsx";
import { clamp } from "./foil.ts";

/** The three cards of one tier. They turn over when another tier is picked. */
export default function OddsScene({ tier, still }: { tier: TierName; still: boolean }) {
  return (
    <Studio contents={tier}>
      <Breeze still={still} />
      <Cards tier={tier} still={still} />
    </Studio>
  );
}

function Cards({ tier, still }: { tier: TierName; still: boolean }) {
  const cards = useRef<(Group | null)[]>([]);
  const turn = useRef({ tier, since: 9 });
  const { value } = TIERS.find(({ name }) => name === tier)!;

  useFrame(({ camera, size, clock }, delta) => {
    if (turn.current.tier !== tier) turn.current = { tier, since: 0 };
    turn.current.since += Math.min(delta, 0.05);
    const now = still ? 0 : clock.elapsedTime;
    const lens = Math.tan(MathUtils.degToRad((camera as PerspectiveCamera).fov / 2));
    camera.position.z = Math.max(2.1 / 2 / lens, 3.55 / 2 / lens / (size.width / size.height)) + 0.3;
    cards.current.forEach((card, index) => {
      if (!card) return;
      const off = index - 1;
      const t = still ? 1 : clamp((turn.current.since - index * 0.1) / 0.75);
      const spin = 1 - (1 - t) ** 3;
      card.position.set(
        off * 1.1,
        Math.sin(now * 1.1 + index * 1.3) * 0.035,
        (off === 0 ? 0.25 : 0) + Math.sin(Math.PI * t) * 0.4,
      );
      card.rotation.set(
        still ? 0 : -pointer.y * 0.2,
        off * -0.22 + (still ? 0 : pointer.x * 0.45 + Math.sin(now * 0.7 + index) * 0.08) + (spin - 1) * Math.PI * 2,
        0,
      );
    });
  });

  return STOCKS.map(({ code, price }, index) => (
    <group key={code} ref={(group) => void (cards.current[index] = group)}>
      <Card stock={code} tier={tier} amount={amountFor(value, price)} />
    </group>
  ));
}
