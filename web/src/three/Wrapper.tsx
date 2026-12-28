import { type Ref, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { DoubleSide, type Group, MeshPhysicalMaterial } from "three";
import type { Product } from "../../../shared/contract.ts";
import { FOIL, wrapperPrint } from "../art/print.ts";
import { PACK_HEIGHT, PACK_WIDTH, type Side, createSheet, shapeSheet } from "./foil.ts";
import { textureOf } from "./print.ts";

const SIDES: Side[] = [1, -1];
const untouchable = () => null;

export interface WrapperHandle {
  /** `torn` runs along the strip, `mouth` opens the rest. Both go from 0 to 1. */
  bend: (torn: number, mouth: number) => void;
  strip: Group;
}

interface Props {
  product: Product;
  /** Starts torn open, without its strip. */
  open?: boolean;
  ref?: Ref<WrapperHandle>;
}

export function Wrapper({ product, open = false, ref }: Props) {
  const strip = useRef<Group>(null);
  const last = useRef([0, 0]);
  const { body, top, front, back } = useMemo(() => {
    const foil = {
      metalness: 0.42,
      roughness: 0.22,
      iridescence: 0.9,
      iridescenceIOR: 1.4,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
      side: DoubleSide,
    };
    return {
      body: SIDES.map((side) => createSheet("body", side)),
      top: SIDES.map((side) => createSheet("strip", side)),
      front: new MeshPhysicalMaterial({ ...foil, map: textureOf(wrapperPrint(product)) }),
      back: new MeshPhysicalMaterial({ ...foil, color: FOIL[product].back }),
    };
  }, [product]);

  useEffect(() => {
    if (open) for (const sheet of body) shapeSheet(sheet, { mouth: 1 });
  }, [open, body]);

  useImperativeHandle(ref, () => ({
    bend(torn, mouth) {
      if (torn !== last.current[0]) for (const sheet of top) shapeSheet(sheet, { torn });
      if (mouth !== last.current[1]) for (const sheet of body) shapeSheet(sheet, { mouth });
      last.current = [torn, mouth];
    },
    strip: strip.current!,
  }));

  return (
    <>
      {/* Unseen, but the pointer finds it much faster than thousands of foil triangles. */}
      <mesh visible={false}>
        <planeGeometry args={[PACK_WIDTH, PACK_HEIGHT]} />
      </mesh>
      {body.map(({ geometry, side }) => (
        <mesh
          key={side}
          geometry={geometry}
          material={side === 1 ? front : back}
          castShadow
          frustumCulled={false}
          raycast={untouchable}
        />
      ))}
      <group ref={strip} visible={!open}>
        {top.map(({ geometry, side }) => (
          <mesh
            key={side}
            geometry={geometry}
            material={side === 1 ? front : back}
            frustumCulled={false}
            raycast={untouchable}
          />
        ))}
      </group>
    </>
  );
}
