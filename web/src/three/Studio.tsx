import { Canvas, useThree } from "@react-three/fiber";
import { useInView } from "motion/react";
import { type ReactNode, Suspense, use, useEffect, useRef } from "react";
import {
  BackSide,
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PMREMGenerator,
  Scene,
  SphereGeometry,
} from "three";
import { fontsReady } from "../art/print.ts";

/** Where the pointer is in the window, from -1 to 1. Up is positive. */
export const pointer = { x: 0, y: 0 };
window.addEventListener(
  "pointermove",
  (event) => {
    if (event.pointerType === "touch") return;
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = 1 - (event.clientY / window.innerHeight) * 2;
  },
  { passive: true },
);

/** Softboxes around the set. Foil only looks like foil when it has these to reflect. */
function Reflections() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const room = new Scene();
    room.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: "#a08f9d", side: BackSide })));
    const lamp = (size: [number, number, number], at: [number, number, number], color: string, strength: number) => {
      const material = new MeshBasicMaterial({ color });
      material.color.multiplyScalar(strength);
      const box = new Mesh(new BoxGeometry(...size), material);
      box.position.set(...at);
      box.lookAt(0, 0, 0);
      room.add(box);
    };
    lamp([9, 4, 0.1], [0, 11, 5], "#fff4ea", 6);
    lamp([1.4, 12, 0.1], [-9, 2, 7], "#ffd9c4", 7);
    lamp([2.5, 9, 0.1], [11, 1, 4], "#c4d8ff", 5);
    lamp([14, 3, 0.1], [0, -9, 6], "#7a4a6a", 0.4);
    lamp([3, 3, 0.1], [4, 4, 12], "#ffffff", 2.5);
    const generator = new PMREMGenerator(gl);
    const target = generator.fromScene(room, 0.02);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      generator.dispose();
    };
  }, [gl, scene]);
  return null;
}

function AfterFonts({ children }: { children: ReactNode }) {
  use(fontsReady);
  return children;
}

/** A canvas with shared lighting. It stops drawing while it is off screen. */
export function Studio({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const visible = useInView(box, { margin: "80px" });
  return (
    <div ref={box} className="canvas" aria-hidden="true">
      <Canvas
        shadows="percentage"
        dpr={[1, 1.75]}
        frameloop={visible ? "always" : "never"}
        camera={{ fov: 30, position: [0, 0, 8] }}
        gl={{ toneMapping: NeutralToneMapping }}
      >
        <Reflections />
        <hemisphereLight args={["#fff6ef", "#a99ab8", 0.9]} />
        <directionalLight
          position={[-2.5, 4.5, 6]}
          color="#fff1e4"
          intensity={1.9}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-3.5}
          shadow-camera-right={3.5}
          shadow-camera-top={3.5}
          shadow-camera-bottom={-3.5}
          shadow-radius={5}
          shadow-bias={-0.0008}
          shadow-normalBias={0.02}
        />
        <Suspense fallback={null}>
          <AfterFonts>{children}</AfterFonts>
        </Suspense>
      </Canvas>
    </div>
  );
}
