import { useFrame } from "@react-three/fiber";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { Color, DoubleSide, type InstancedMesh, Object3D } from "three";

const spot = new Object3D();

interface Props {
  /** Seconds on the shared clock when the flakes fly. */
  start: number;
  clock: RefObject<number>;
  at: [number, number, number];
  colors: string[];
  /** Fixed for the life of the burst, like `speed`. */
  count: number;
  speed?: number;
}

/** Flakes of foil thrown outward that flutter down. */
export function Burst({ start, clock, at, colors, count, speed = 2.6 }: Props) {
  const mesh = useRef<InstancedMesh>(null);
  const [flakes] = useState(() =>
    Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const power = speed * (0.35 + Math.random() * 0.75);
      return {
        x: Math.cos(angle) * power,
        y: Math.sin(angle) * power + 0.9,
        z: Math.random() * 2.2,
        spin: 4 + Math.random() * 9,
        size: 0.5 + Math.random(),
      };
    }),
  );

  useLayoutEffect(() => {
    flakes.forEach((_, i) => mesh.current!.setColorAt(i, new Color(colors[i % colors.length])));
    mesh.current!.instanceColor!.needsUpdate = true;
  }, [flakes, colors]);

  useFrame(() => {
    const t = clock.current - start;
    mesh.current!.visible = t > 0 && t < 2.4;
    if (!mesh.current!.visible) return;
    const drag = (1 - Math.exp(-t * 2.2)) / 2.2;
    flakes.forEach(({ x, y, z, spin, size }, i) => {
      spot.position.set(at[0] + x * drag, at[1] + y * drag - t * t * 0.55, at[2] + z * drag);
      spot.rotation.set(t * spin, t * spin * 0.7, i);
      spot.scale.setScalar(size * Math.min(1, (2.4 - t) * 1.5));
      spot.updateMatrix();
      mesh.current!.setMatrixAt(i, spot.matrix);
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} visible={false} frustumCulled={false}>
      <planeGeometry args={[0.045, 0.03]} />
      <meshStandardMaterial metalness={0.7} roughness={0.25} side={DoubleSide} />
    </instancedMesh>
  );
}
