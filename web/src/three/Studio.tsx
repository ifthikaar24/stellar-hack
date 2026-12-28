import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useInView } from "motion/react";
import {
  type ReactNode,
  Suspense,
  createContext,
  use,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  BackSide,
  BoxGeometry,
  type Camera,
  type Group,
  Mesh,
  MeshBasicMaterial,
  type MeshPhysicalMaterial,
  NeutralToneMapping,
  type Object3D,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  type Texture,
  Vector4,
  type WebGLRenderer,
} from "three";
import { fontsReady } from "../art/print.ts";

/** Where the pointer is in the window: x and y from -1 to 1 with up positive, and in pixels. */
export const pointer = { x: 0, y: 0, clientX: -1, clientY: -1 };
window.addEventListener(
  "pointermove",
  (event) => {
    if (event.pointerType === "touch") return;
    pointer.clientX = event.clientX;
    pointer.clientY = event.clientY;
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

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** Draws everything, hidden things too, into one pixel. That readies shapes and shadows. */
function drawOnce(gl: WebGLRenderer, scene: Scene, camera: Camera) {
  const hidden: Object3D[] = [];
  scene.traverse((object) => {
    if (!object.visible) hidden.push(object);
  });
  const viewport = gl.getViewport(new Vector4());
  for (const object of hidden) object.visible = true;
  gl.setViewport(0, 0, 1, 1);
  gl.render(scene, camera);
  gl.setViewport(viewport);
  for (const object of hidden) object.visible = false;
}

/**
 * Sends textures and shaders to the graphics chip before anything is shown, a
 * little per frame. Otherwise the first frame that needs them freezes the page.
 */
function Warm({ children, contents, onReady }: { children: ReactNode; contents?: unknown; onReady?: () => void }) {
  const { gl, scene, camera } = useThree();
  const [ready, setReady] = useState(false);
  const group = useRef<Group>(null);
  const first = useRef(true);
  const finish = useEffectEvent(() => {
    setReady(true);
    onReady?.();
  });
  useEffect(() => {
    let stale = false;
    void (async () => {
      const textures = new Set<Texture>();
      scene.traverse((object) => {
        const material = (object as Mesh).material as MeshPhysicalMaterial | undefined;
        if (material?.map) textures.add(material.map);
      });
      for (const texture of textures) {
        if (stale) return;
        gl.initTexture(texture);
        await nextFrame();
      }
      if (stale) return;
      // Materials depend on the visible lights, so show the contents while compiling starts.
      const wasVisible = group.current!.visible;
      group.current!.visible = true;
      const compiled = gl.compileAsync(scene, camera).catch(() => undefined);
      group.current!.visible = wasVisible;
      await compiled;
      if (stale) return;
      if (first.current) {
        first.current = false;
        drawOnce(gl, scene, camera);
      }
      finish();
    })();
    return () => {
      stale = true;
    };
  }, [gl, scene, camera, contents]);
  return (
    <IsReady value={ready}>
      <group ref={group} visible={ready}>
        {children}
      </group>
    </IsReady>
  );
}

const IsReady = createContext(false);
/** False until the scene can be drawn without a stutter. Hold entrances until then. */
export const useIsReady = () => useContext(IsReady);

/** One canvas pixel per screen pixel. Very dense screens do not need all of theirs. */
const NATIVE = Math.min(Math.max(window.devicePixelRatio, 1), 1.75);

/** Gives up some sharpness, but only on computers where motion would be poor otherwise. */
function KeepUp({ sharpness, onChange }: { sharpness: number; onChange: (value: number) => void }) {
  const isReady = useIsReady();
  const sample = useRef({ skip: 60, frames: 0, seconds: 0 });
  useFrame((_, delta) => {
    const w = sample.current;
    // Loading, hidden tabs and the first moments say nothing about drawing speed.
    if (!isReady || delta > 0.1 || w.skip-- > 0) return;
    w.frames++;
    w.seconds += delta;
    if (w.frames < 90) return;
    const rate = w.frames / w.seconds;
    if (rate < 45 && sharpness > 0.8) onChange(Math.max(0.8, sharpness * 0.8));
    sample.current = { skip: 30, frames: 0, seconds: 0 };
  });
  return null;
}

interface StudioProps {
  children: ReactNode;
  /** Changes when the scene gets new things that need warming up. */
  contents?: unknown;
  onReady?: () => void;
  /** Live shadows cost a second pass over everything. */
  shadows?: boolean;
}

/** A canvas with shared lighting. It stops drawing while it is off screen. */
export function Studio({ children, contents, onReady, shadows = true }: StudioProps) {
  const [sharpness, setSharpness] = useState(NATIVE);
  const box = useRef<HTMLDivElement>(null);
  const visible = useInView(box, { margin: "80px" });
  return (
    <div ref={box} className="canvas" aria-hidden="true">
      <Canvas
        shadows={shadows && "percentage"}
        dpr={sharpness}
        onCreated={({ gl }) => {
          // Asking for errors makes the page wait for every shader. Turn it on to debug one.
          gl.debug.checkShaderErrors = false;
        }}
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
          castShadow={shadows}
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
          <AfterFonts>
            <Warm contents={contents} onReady={onReady}>
              <KeepUp sharpness={sharpness} onChange={setSharpness} />
              {children}
            </Warm>
          </AfterFonts>
        </Suspense>
      </Canvas>
    </div>
  );
}
