import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  type Group,
  MathUtils,
  type Mesh,
  type MeshBasicMaterial,
  type PerspectiveCamera,
  type PointLight,
} from "three";
import { Product } from "../../../shared/contract.ts";
import { type CardData, FOIL } from "../art/print.ts";
import { Burst } from "./Burst.tsx";
import { Card } from "./Card.tsx";
import { Breeze } from "./Silk.tsx";
import { Studio, pointer, useIsReady } from "./Studio.tsx";
import { Wrapper, type WrapperHandle } from "./Wrapper.tsx";
import { PACK_HEIGHT, clamp, smooth } from "./foil.ts";
import { spot } from "./print.ts";

/** When things happen, in seconds after the tap. */
const TEAR = [0.3, 1.05];
const RISE = [1.15, 2];
const FALL = [1.45, 2.5];
const SPREAD = [1.95, 2.6];
const FIRST_FLIP = 2.75;
const FLIP_GAP = 0.6;
const FLIP = 0.6;
const flipAt = (index: number) => FIRST_FLIP + index * FLIP_GAP;
const endOf = (count: number) => flipAt(count - 1) + FLIP + 0.35;

/** Where cards land, in units from the middle of the stage. */
const ROW = [
  [[0, 0]],
  [
    [-0.62, 0],
    [0.62, 0],
  ],
  [
    [-1.2, 0],
    [0, 0],
    [1.2, 0],
  ],
];
/** Narrow stages have room for two cards side by side. */
const STACK = [
  [[0, 0]],
  [
    [-0.56, 0],
    [0.56, 0],
  ],
  [
    [-0.56, 0.76],
    [0.56, 0.76],
    [0, -0.76],
  ],
];

const GLOW = { Dust: "#ffe9dc", Common: "#a9c4ff", Rare: "#ffcf7a", Grail: "#ffc4e4" };
const FLAKES = {
  Dust: [],
  Common: ["#a9c4ff", "#ffffff"],
  Rare: ["#ffcf7a", "#fff3d6", "#f0a860"],
  Grail: ["#ffb3cb", "#ffe3a3", "#b6f0cf", "#a9d4ff", "#ffffff"],
};
const FLAKE_COUNT = { Dust: 0, Common: 24, Rare: 70, Grail: 160 };

const overshoot = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

export interface PackSceneProps {
  /** Changes whenever another pack takes the stage. */
  id: string;
  product: Product;
  /** Shows the other product behind this one. */
  onOther?: () => void;
  cards: CardData[] | null;
  ripped: boolean;
  /** True while the draw is happening on the network. */
  waiting: boolean;
  /** True when a tap opens a pack the user bought. */
  ready: boolean;
  /** Skips to the end of every movement. */
  still: boolean;
  onSettled: () => void;
  onReady: () => void;
}

export default function PackScene(props: PackSceneProps) {
  const { product, onOther, ripped, still } = props;
  return (
    <Studio contents={props.cards} onReady={props.onReady}>
      <Breeze still={still} />
      <Framing ripped={ripped} count={props.cards?.length ?? 1} still={still} />
      <Pack key={props.id} {...props} />
      {onOther && !ripped && (
        <Other key={product} product={product === Product.Pack ? Product.Single : Product.Pack} onPick={onOther} />
      )}
    </Studio>
  );
}

/** The canvas is this many pixels taller than the stage, half above and half below. */
const MARGIN = 224;
const isNarrow = (width: number, height: number) => width < (height - MARGIN) * 1.15;

/** Moves the camera so that the pack, then the cards, fill the stage. */
function Framing({ ripped, count, still }: { ripped: boolean; count: number; still: boolean }) {
  useFrame(({ camera, size }, delta) => {
    const narrow = isNarrow(size.width, size.height);
    const rows = narrow && count === 3 ? 2 : 1;
    const high = (ripped ? (rows === 2 ? 3.2 : 1.95) : 2.5) * (size.height / (size.height - MARGIN));
    const wide = ripped ? (narrow ? Math.min(count, 2) : count) * 1.24 + 0.2 : 1.8;
    const lens = Math.tan(MathUtils.degToRad((camera as PerspectiveCamera).fov / 2));
    const distance = Math.max(high / 2 / lens, wide / 2 / lens / (size.width / size.height)) + 0.4;
    const ease = still ? 1 : 1 - Math.exp(-delta * 2.6);
    camera.position.z += (distance - camera.position.z) * ease;
    camera.position.x += ((still ? 0 : pointer.x * 0.35) - camera.position.x) * ease;
    camera.position.y += ((still ? 0.12 : 0.12 + pointer.y * 0.25) - camera.position.y) * ease;
    camera.lookAt(0, 0, 0);
  });
  return null;
}

function Pack({ product, cards, ripped, waiting, ready, still, onSettled }: PackSceneProps) {
  const pack = useRef<Group>(null);
  const wrapper = useRef<WrapperHandle>(null);
  const light = useRef<PointLight>(null);
  const shadow = useRef<Mesh>(null);
  const halo = useRef<Mesh>(null);
  const holders = useRef<(Group | null)[]>([]);
  const silks = useRef<(Group | null)[]>([]);
  const settled = useRef(false);
  /** Seconds since this pack arrived, and since it was tapped. */
  const age = useRef(0);
  const isReady = useIsReady();
  const clock = useRef(0);
  const pose = useRef({ x: 0, y: 0, shake: 0, hop: 0 });
  const narrow = useThree(({ size }) => isNarrow(size.width, size.height));

  const best = useMemo(() => {
    const order = ["Dust", "Common", "Rare", "Grail"] as const;
    return order.findLast((tier) => cards?.some((card) => card.tier === tier)) ?? "Dust";
  }, [cards]);

  useEffect(() => {
    if (!ripped) return;
    clock.current = 0;
    settled.current = false;
  }, [ripped]);

  useFrame((_, delta) => {
    // A slow frame, such as the first, must not skip part of the show.
    const step = Math.min(delta, 0.05);
    if (!isReady) return;
    age.current += step;
    if (ripped) clock.current += still ? 60 : step;
    const t = clock.current;
    const now = age.current;
    const ease = still ? 1 : 1 - Math.exp(-step * 7);

    // Arrive from above, spinning.
    const arrive = still ? 1 : clamp(now / 0.95);
    const landing = 1 - (1 - arrive) ** 3;
    const drop = (1 - landing) * 2.6 + Math.sin(Math.PI * clamp((arrive - 0.6) / 0.4)) * 0.07;

    const p = pose.current;
    const calm = ripped || still;
    p.x += ((calm ? 0 : -pointer.y * 0.28 + Math.sin(now * 0.9) * 0.05) - p.x) * ease;
    p.y += ((calm ? 0 : pointer.x * 0.6 + Math.sin(now * 0.6) * 0.2) - p.y) * ease;
    p.shake += ((waiting && !still ? 1 : 0) - p.shake) * ease;
    p.hop += ((ready && !calm ? 1 : 0) - p.hop) * ease;

    const windUp = Math.sin(Math.PI * clamp(t / 0.3)) * 0.09;
    const tug = smooth(TEAR[0], TEAR[0] + 0.1, t) * (1 - smooth(TEAR[1] - 0.1, TEAR[1] + 0.15, t));
    const fall = clamp((t - FALL[0]) / (FALL[1] - FALL[0]));
    // Straight down until the cards are out of the wrapper, then back and over.
    const away = smooth(0.5, 1, fall);
    pack.current!.position.set(
      tug * -0.05,
      drop + Math.abs(Math.sin(now * 4.2)) * 0.13 * p.hop - fall ** 2 * 4.2 - windUp,
      -away * 0.9,
    );
    pack.current!.rotation.set(
      p.x - 0.03 + away * 0.7,
      p.y - (1 - landing) * 5 + Math.sin(now * 2.3) * 0.5 * p.shake,
      Math.sin(now * 27) * 0.028 * p.shake + tug * 0.06 + away * 0.35,
    );
    pack.current!.scale.setScalar(1 - windUp * 0.35);
    pack.current!.visible = fall < 1;

    // Tear the strip from left to right, then let it fly.
    const torn = clamp((t - TEAR[0]) / (TEAR[1] - TEAR[0]));
    wrapper.current!.bend(torn * torn * (3 - 2 * torn), smooth(0.85, 1.35, t));
    const free = Math.max(0, t - TEAR[1] + 0.08);
    const { strip } = wrapper.current!;
    strip.position.set(free * 2.4, free * 1.9 - free * free * 3.2, free * 1.5);
    strip.rotation.set(free * 2.2, free * 3, -free * 2.4);
    strip.visible = free < 1.6;

    light.current!.intensity = 1.4 * smooth(0.8, 1.3, t) * (1 - smooth(2.1, 2.9, t));

    // Light spills out of the pack and stays, faintly, behind the cards.
    const shine = smooth(0.7, 1.5, t) * (1 - 0.6 * smooth(2, 3, t));
    (halo.current!.material as MeshBasicMaterial).opacity = shine * 0.75;
    halo.current!.scale.setScalar(0.5 + smooth(0.7, 2.4, t) * 0.5);

    const spread = (narrow ? STACK : ROW)[(cards?.length ?? 1) - 1];
    const rise = smooth(RISE[0], RISE[1], t);
    const fan = smooth(1.75, 2.1, t);
    const part = smooth(SPREAD[0], SPREAD[1], t);
    cards?.forEach((_card, index) => {
      const holder = holders.current[index];
      const silk = silks.current[index];
      if (!holder || !silk) return;
      const turn = clamp((t - flipAt(index)) / FLIP);
      const turned = turn * turn * (3 - 2 * turn);
      const off = index - (cards.length - 1) / 2;
      const [x, y] = spread[index];
      const idle = still ? 0 : smooth(0, 0.8, t - endOf(cards.length));
      holder.visible = ripped && t > RISE[0] - 0.3;
      holder.position.set(
        MathUtils.lerp(off * 0.16 * fan, x, part),
        MathUtils.lerp(-0.16 + rise * 0.62, y, part) + Math.sin(now * 1.3 + index * 1.4) * 0.025 * idle,
        MathUtils.lerp(off * 0.03, 0, part) + Math.sin(Math.PI * turn) * 0.75,
      );
      holder.rotation.set(
        Math.sin(Math.PI * turn) * -0.18 - pointer.y * 0.16 * idle,
        Math.PI * (1 - turned) +
          fan * (1 - part) * Math.sin(t * 5) * 0.12 +
          (pointer.x * 0.3 + Math.sin(now * 0.8 + index) * 0.1) * idle,
        off * -0.13 * fan * (1 - part),
      );
      holder.scale.setScalar(0.94 + 0.06 * part);

      // The ribbons rise out once their card faces the viewer.
      const pop = clamp((t - flipAt(index) - FLIP * 0.55) / 0.7);
      const grown = Math.max(0.001, overshoot(pop));
      silk.scale.set(0.55 + 0.45 * grown, grown, grown);
    });

    // Gone before the falling pack reaches the floor and passes through it.
    shadow.current!.scale.set(1 - fall * 0.2 + drop * 0.15, 1, 1);
    (shadow.current!.material as MeshBasicMaterial).opacity = clamp(1 - drop * 0.45) * clamp(1 - fall * 6);

    if (ripped && cards && !settled.current && t > endOf(cards.length)) {
      settled.current = true;
      onSettled();
    }
  });

  return (
    <>
      <group ref={pack}>
        <Wrapper ref={wrapper} product={product} />
      </group>
      {/* Always present, because adding or removing a light makes every material compile again. */}
      <pointLight ref={light} position={[0, 1.15, 0.5]} color={GLOW[best]} intensity={0} distance={5} />
      <mesh ref={halo} position={[0, 0, -1.6]}>
        <planeGeometry args={[7, 3.6]} />
        <meshBasicMaterial
          map={spot("255 226 196")}
          transparent
          opacity={0}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={shadow} position={[0, -PACK_HEIGHT / 2 - 0.09, 0]} rotation-x={-1.32}>
        <planeGeometry args={[2.1, 1]} />
        <meshBasicMaterial map={spot("84 48 84")} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {cards && (
        <>
          <Burst
            start={TEAR[0] + 0.35}
            clock={clock}
            at={[0.1, 0.8, 0.3]}
            colors={FOIL[product].flakes}
            count={40}
            speed={2}
          />
          {cards.map((card, index) => (
            <group key={index}>
              <Card
                {...card}
                hidden
                ref={(group) => void (holders.current[index] = group)}
                silk={(group) => void (silks.current[index] = group)}
              />
              {FLAKE_COUNT[card.tier] > 0 && (
                <Burst
                  start={flipAt(index) + FLIP * 0.5}
                  clock={clock}
                  at={[...((narrow ? STACK : ROW)[cards.length - 1][index] as [number, number]), 0.3]}
                  colors={FLAKES[card.tier]}
                  count={FLAKE_COUNT[card.tier]}
                />
              )}
            </group>
          ))}
        </>
      )}
    </>
  );
}

/** The product that is not chosen, waiting behind the chosen one. Tap to swap. */
function Other({ product, onPick }: { product: Product; onPick: () => void }) {
  const group = useRef<Group>(null);
  const narrow = useThree(({ size }) => isNarrow(size.width, size.height));
  const side = product === Product.Single ? 1 : -1;
  useFrame(({ clock }) => {
    group.current!.rotation.y = side * -0.5 + Math.sin(clock.elapsedTime * 0.7) * 0.08;
  });
  useEffect(() => () => void (document.body.style.cursor = ""), []);
  return (
    <group
      ref={group}
      position={[side * (narrow ? 1.02 : 1.95), 0.12, narrow ? -2.4 : -1.7]}
      onClick={onPick}
      onPointerOver={() => void (document.body.style.cursor = "pointer")}
      onPointerOut={() => void (document.body.style.cursor = "")}
    >
      <Wrapper product={product} />
      <mesh position={[0, -PACK_HEIGHT / 2 - 0.09, 0]} rotation-x={-1.32}>
        <planeGeometry args={[2.1, 1]} />
        <meshBasicMaterial map={spot("84 48 84")} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
