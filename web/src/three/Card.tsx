import type { Ref } from "react";
import {
  ExtrudeGeometry,
  type Group,
  type Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
} from "three";
import type { TierName } from "../../../shared/stocks.ts";
import { type CardData, cardBackPrint, cardPrint } from "../art/print.ts";
import { Silk } from "./Silk.tsx";
import { opal, textureOf } from "./print.ts";

/** Cards are one unit wide. */
const CARD_HEIGHT = 1.42;
const THICKNESS = 0.024;

function rounded(width: number, height: number, radius: number) {
  const [x, y] = [width / 2, height / 2];
  return new Shape()
    .moveTo(-x + radius, -y)
    .lineTo(x - radius, -y)
    .absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0)
    .lineTo(x, y - radius)
    .absarc(x - radius, y - radius, radius, 0, Math.PI / 2)
    .lineTo(-x + radius, y)
    .absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI)
    .lineTo(-x, -y + radius)
    .absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5);
}

const outline = rounded(1, CARD_HEIGHT, 0.075);
const body = new ExtrudeGeometry(outline, {
  depth: THICKNESS - 0.008,
  bevelSize: 0.004,
  bevelThickness: 0.004,
  bevelSegments: 2,
});
body.translate(0, 0, -(THICKNESS - 0.008) / 2);

function panel(shape: Shape, width: number, height: number) {
  const geometry = new ShapeGeometry(shape);
  // Shape geometry uses positions as texture coordinates. Stretch them over the panel.
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / width + 0.5, uv.getY(i) / height + 0.5);
  return geometry;
}
const front = panel(rounded(0.955, 1.375, 0.052), 0.955, 1.375);
/** Covers the metal rim too, so the back does not give the tier away. */
const backPanel = panel(outline, 1, CARD_HEIGHT);

/** The tier is the card's metal: silver, blue, gold, then opal. */
let metals: Record<TierName, Material> | undefined;
const metalOf = (tier: TierName) => {
  metals ??= {
    Dust: new MeshStandardMaterial({ color: "#cfc8d2", roughness: 0.5, metalness: 0.3 }),
    Common: new MeshPhysicalMaterial({ color: "#7ea2e8", roughness: 0.25, metalness: 0.5, clearcoat: 1 }),
    Rare: new MeshStandardMaterial({ color: "#f7c766", roughness: 0.24, metalness: 0.5 }),
    Grail: new MeshPhysicalMaterial({ map: opal(), roughness: 0.18, metalness: 0.3, clearcoat: 1, iridescence: 1 }),
  };
  return metals[tier];
};

interface Props extends CardData {
  /** The ribbons standing out of the card, for animating. */
  silk?: Ref<Group>;
  /** Starts out of sight, until an animation shows it. */
  hidden?: boolean;
  /** For scenes without live shadows, where the back never shows: prints the shadow instead. */
  still?: boolean;
  ref?: Ref<Group>;
}

export function Card({ silk, hidden = false, still = false, ref, ...card }: Props) {
  return (
    <group ref={ref} visible={!hidden}>
      <mesh geometry={body} material={metalOf(card.tier)} castShadow />
      <mesh geometry={front} position-z={THICKNESS / 2 + 0.002} receiveShadow>
        <meshPhysicalMaterial
          map={textureOf(cardPrint(card, still))}
          roughness={0.42}
          clearcoat={0.5}
          envMapIntensity={0.45}
          iridescence={card.tier === "Grail" ? 1 : 0}
        />
      </mesh>
      {!still && (
        <mesh geometry={backPanel} position-z={-THICKNESS / 2 - 0.002} rotation-y={Math.PI}>
          <meshPhysicalMaterial
            map={textureOf(cardBackPrint())}
            roughness={0.3}
            clearcoat={0.8}
            envMapIntensity={0.6}
          />
        </mesh>
      )}
      <group ref={silk} position={[0, 0.18, 0.012]}>
        <Silk stock={card.stock} />
      </group>
    </group>
  );
}
