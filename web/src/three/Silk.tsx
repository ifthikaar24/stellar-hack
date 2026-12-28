import { useFrame } from "@react-three/fiber";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, MeshPhysicalMaterial } from "three";
import { STOCKS, type StockCode } from "../../../shared/stocks.ts";
import { PALETTE, chart } from "../art/print.ts";

const LENGTH = 52;
const ACROSS = 7;

interface Band {
  geometry: BufferGeometry;
  material: MeshPhysicalMaterial;
  /** 0 is at the back. */
  layer: number;
}

function createBand(color: string, index: number): Band {
  const geometry = new BufferGeometry();
  const count = (LENGTH + 1) * (ACROSS + 1);
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  const triangles: number[] = [];
  for (let i = 0; i < LENGTH; i++) {
    for (let j = 0; j < ACROSS; j++) {
      const a = i * (ACROSS + 1) + j;
      const b = a + ACROSS + 1;
      triangles.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  geometry.setIndex(triangles);
  const material = new MeshPhysicalMaterial({
    color,
    side: DoubleSide,
    roughness: 0.32,
    metalness: 0.15,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
    iridescence: 0.7,
    iridescenceIOR: 1.35,
  });
  return { geometry, material, layer: index };
}

/** Lays a band along the chart line, from one edge of the card to the other. */
function lay({ geometry, layer }: Band, time: number) {
  const position = geometry.getAttribute("position");
  const shift = layer * 0.85;
  let vertex = 0;
  for (let i = 0; i <= LENGTH; i++) {
    const s = i / LENGTH;
    const x = (s - 0.5) * 0.95;
    const y = (chart(s, shift + Math.sin(time * 0.5 + layer) * 0.3) - 0.5) * 0.52 - layer * 0.085;
    // Leans back and forth without ever turning over.
    const lean = 0.75 + 0.45 * Math.sin(s * 5.2 + shift * 1.6 + time * 0.45);
    const half = 0.17 - layer * 0.025 + 0.03 * Math.sin(s * 4 + shift);
    for (let j = 0; j <= ACROSS; j++) {
      const across = (j / ACROSS) * 2 - 1;
      const fold = (1 - across * across) * 0.05;
      position.setXYZ(
        vertex++,
        x,
        y + across * half * Math.cos(lean),
        0.03 + layer * 0.05 + (1 - across) * half * Math.sin(lean) * 0.42 + fold,
      );
    }
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
}

// Cards of the same stock share their ribbons, so a wall of cards costs three updates a frame.
const bands = Object.fromEntries(STOCKS.map(({ code }) => [code, PALETTE[code].silk.map(createBand)])) as Record<
  StockCode,
  Band[]
>;
for (const set of Object.values(bands)) for (const band of set) lay(band, 0);

/** Keeps every ribbon moving. Use once per scene. */
export function Breeze({ still }: { still: boolean }) {
  useFrame(({ clock }) => {
    if (!still) for (const set of Object.values(bands)) for (const band of set) lay(band, clock.elapsedTime);
  });
  return null;
}

/** The ribbons of one stock, as wide as its card. */
export function Silk({ stock }: { stock: StockCode }) {
  return bands[stock].map(({ geometry, material }, index) => (
    <mesh key={index} geometry={geometry} material={material} castShadow frustumCulled={false} />
  ));
}
