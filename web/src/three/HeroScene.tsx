import { useFrame } from "@react-three/fiber";
import type { MotionValue } from "motion/react";
import { use, useEffect, useRef } from "react";
import { type Group, MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { Product } from "../../../shared/contract.ts";
import { STOCKS, TIERS } from "../../../shared/stocks.ts";
import { cardBackPrint, cardPrint, fontsReady, wrapperPrint } from "../art/print.ts";
import { amountFor } from "../flow.ts";
import { Card } from "./Card.tsx";
import { Breeze } from "./Silk.tsx";
import { Studio, pointer, useIsReady } from "./Studio.tsx";
import { Wrapper } from "./Wrapper.tsx";
import { clamp, smooth } from "./foil.ts";
import { spot } from "./print.ts";

/** Cards hang on the inside of a large ring, with the viewer inside it too. */
const RADIUS = 4.6;
/** The canvas leaves out this share of the hero, at the top. */
const CROP = 0.36;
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
  /** A tap on the pack. */
  onStart: () => void;
  onReady: () => void;
}

/** Draws the prints one per frame, those of the next section too, before anything moves. */
const printed = fontsReady.then(async () => {
  const prints = [
    () => wrapperPrint(Product.Pack),
    () => wrapperPrint(Product.Single),
    cardBackPrint,
    ...CARDS.map((card) => () => cardPrint(card, true)),
  ];
  for (const print of prints) {
    // Reading one pixel makes the browser finish the drawing now, not when a scene first needs it.
    print().getContext("2d")!.getImageData(0, 0, 1, 1);
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
});

export default function HeroScene(props: Props) {
  use(printed);
  return (
    <Studio onReady={props.onReady} shadows={false}>
      <Breeze still={props.still} />
      <Gallery {...props} />
    </Studio>
  );
}

const seen = new Vector3();

function Gallery({ scroll, still, onStart }: Props) {
  const all = useRef<Group>(null);
  const pack = useRef<Group>(null);
  const cards = useRef<(Group | null)[]>([]);
  const age = useRef(0);
  const isReady = useIsReady();
  /** How strongly the pointer pulls on each card, and on the pack. */
  const pulls = useRef(CARDS.map(() => 0));
  const packPull = useRef(0);
  const turn = useRef(0);
  const overPack = useRef(false);
  useEffect(() => () => void (document.body.style.cursor = ""), []);

  useFrame(({ camera, size, gl }, delta) => {
    if (!isReady) return;
    const step = Math.min(delta, 0.05);
    age.current += step;
    const now = still ? 0 : age.current;
    const gone = still ? 0 : scroll.get();
    const ease = still ? 1 : 1 - Math.exp(-step * 4);

    // The text takes nearly the top half of the hero, and the set stands below it.
    const lens = Math.tan(MathUtils.degToRad((camera as PerspectiveCamera).fov / 2));
    const fullHeight = size.height / (1 - CROP);
    const aspect = size.width / fullHeight;
    const tall = aspect < 1;
    const lensCamera = camera as PerspectiveCamera & { manual?: boolean };
    // Otherwise the library resets the proportions when the sharpness changes, which squeezes everything.
    lensCamera.manual = true;
    if (lensCamera.aspect !== aspect || lensCamera.view?.fullHeight !== fullHeight) {
      lensCamera.setViewOffset(size.width, fullHeight, 0, fullHeight * CROP, size.width, size.height);
    }
    camera.position.z = (tall ? 5.1 : 4.5) / 2 / lens;
    all.current!.position.y = tall ? -1.3 : -1;
    all.current!.rotation.y += ((still ? 0 : pointer.x * 0.1) - all.current!.rotation.y) * ease;
    all.current!.rotation.x += ((still ? 0 : -pointer.y * 0.05) - all.current!.rotation.x) * ease;

    // The pointer inside the canvas, from -1 to 1, wherever the page is scrolled to.
    const box = gl.domElement.getBoundingClientRect();
    const px = ((pointer.clientX - box.left) / box.width) * 2 - 1;
    const py = 1 - ((pointer.clientY - box.top) / box.height) * 2;
    const near = still || pointer.clientX < 0 ? 0 : (1 - smooth(0.75, 1.25, py)) * smooth(-1.1, -0.95, py);
    const follow = 1 - Math.exp(-step * 8);
    // The whole gallery turns a little with the pointer.
    turn.current += ((still ? 0 : -pointer.x * 0.16) - turn.current) * ease;
    packPull.current += ((overPack.current && !still ? 1 : 0) - packPull.current) * follow;
    const held = packPull.current;

    const land = still ? 1 : 1 - (1 - clamp(now / 1.3)) ** 3;
    pack.current!.position.set(0, (1 - land) * 0.5 + Math.sin(now * 0.8) * 0.03 + held * 0.06, 0.55 + held * 0.22);
    const sway = -0.2 + Math.sin(now * 0.45) * 0.16;
    pack.current!.scale.setScalar(0.7 + land * 0.3);
    pack.current!.rotation.set(
      -0.04 - held * (py + 0.1) * 0.4,
      MathUtils.lerp(sway, px * aspect * 0.9, held) + (1 - land) * -2.4,
      0.03 * (1 - held),
    );

    CARDS.forEach((_, index) => {
      const card = cards.current[index]!;
      // Drift along the ring and come back in at the other end.
      const along = ((((index * GAP + now * 0.022) % SPAN) + SPAN) % SPAN) - SPAN / 2;
      const open = still ? 1 : 1 - (1 - clamp((now - 0.35) / 1.7)) ** 4;
      // Scrolling gathers the cards behind the pack.
      const angle = (along + turn.current) * open * (1 - smooth(0.05, 0.8, gone));
      const x = Math.sin(angle) * RADIUS;
      const y = 0.16 + Math.sin(now * 0.7 + index * 1.9) * 0.05;
      const z = RADIUS * (1 - Math.cos(angle)) - 1.15 - Math.abs(index - 6) * 0.004;

      // Cards near the pointer come forward and face it, and their neighbours make room.
      const away = (seen.set(x, y, z).applyMatrix4(all.current!.matrixWorld).project(camera).x - px) * aspect;
      const target = near * (1 - held) * Math.exp(-((away / 0.3) ** 2));
      const pull = (pulls.current[index] += (target - pulls.current[index]) * follow);
      const aside = near * (1 - held) * Math.tanh(away * 3) * Math.exp(-((away / 0.6) ** 2)) * 0.22;
      card.position.set(x + aside * (1 - pull), y + pull * 0.16, z + pull * 1.05);
      card.rotation.set(
        -pull * (py + 0.05) * 0.45,
        -angle * (1 - pull * 0.6) - pull * away * 2.2,
        Math.sin(index * 2.4) * 0.04 * (1 - pull),
      );
      card.scale.setScalar(Math.max(0.001, (0.92 + pull * 0.2) * smooth(0, 0.16, SPAN / 2 - Math.abs(along))));
    });
  });

  return (
    <group ref={all}>
      {CARDS.map((card, index) => (
        <Card key={index} {...card} still ref={(group) => void (cards.current[index] = group)} />
      ))}
      <group
        ref={pack}
        onClick={onStart}
        onPointerOver={() => {
          overPack.current = true;
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          overPack.current = false;
          document.body.style.cursor = "";
        }}
      >
        <Wrapper product={Product.Pack} />
      </group>
      <mesh position={[0, -1.08, 0.5]} rotation-x={-1.42}>
        <planeGeometry args={[2.4, 0.9]} />
        <meshBasicMaterial map={spot("84 48 84")} transparent opacity={0.5} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
