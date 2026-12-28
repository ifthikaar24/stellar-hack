import { useFrame } from "@react-three/fiber";
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  type Material,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  RGBADepthPacking,
} from "three";
import { STOCKS, type StockCode } from "../../../shared/stocks.ts";
import { PALETTE } from "../art/print.ts";

const LENGTH = 56;
const ACROSS = 8;

/**
 * Three flat sheets in one shape, so that a card's ribbons take a single draw.
 * x runs 0 to 1 along a ribbon, y -1 to 1 across it, and z is its layer. The
 * graphics chip bends them.
 */
function createSheets(colors: string[]) {
  const positions: number[] = [];
  const tints: number[] = [];
  const triangles: number[] = [];
  colors.forEach((name, layer) => {
    const color = new Color(name);
    for (let i = 0; i <= LENGTH; i++) {
      for (let j = 0; j <= ACROSS; j++) {
        const a = positions.length / 3;
        const b = a + ACROSS + 1;
        positions.push(i / LENGTH, (j / ACROSS) * 2 - 1, layer);
        tints.push(color.r, color.g, color.b);
        if (i < LENGTH && j < ACROSS) triangles.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(new Float32Array(positions.length), 3));
  geometry.setAttribute("color", new Float32BufferAttribute(tints, 3));
  geometry.setIndex(triangles);
  return geometry;
}

/** Lays each sheet along the same chart line as `chart` in art/print.ts, from one edge of the card to the other. */
const LAY = /* glsl */ `
  uniform float uTime;
  float chartLine(float s, float shift) {
    return 0.12 + 0.62 * pow(max(s, 0.0), 1.25) + 0.13 * sin(s * 7.4 + 0.5 + shift) + 0.07 * sin(s * 15.0 + 1.3 + shift * 1.7);
  }
  vec3 lay(vec3 point) {
    float s = point.x;
    float across = point.y;
    float layer = point.z;
    float shift = layer * 0.85;
    float y = (chartLine(s, shift + sin(uTime * 0.5 + layer) * 0.3) - 0.5) * 0.52 - layer * 0.085;
    // Leans back and forth without ever turning over.
    float lean = 0.75 + 0.45 * sin(s * 5.2 + shift * 1.6 + uTime * 0.45);
    float width = 0.17 - layer * 0.025 + 0.03 * sin(s * 4.0 + shift);
    float fold = (1.0 - across * across) * 0.05;
    return vec3(
      (s - 0.5) * 0.95,
      y + across * width * cos(lean),
      0.03 + layer * 0.05 + (1.0 - across) * width * sin(lean) * 0.42 + fold
    );
  }
`;

const time = { value: 0 };

function bend<T extends Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${LAY}`)
      .replace(
        "#include <beginnormal_vertex>",
        `vec3 along = lay(position + vec3(0.004, 0.0, 0.0)) - lay(position - vec3(0.004, 0.0, 0.0));
         vec3 over = lay(position + vec3(0.0, 0.02, 0.0)) - lay(position - vec3(0.0, 0.02, 0.0));
         vec3 objectNormal = normalize(cross(along, over));`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = lay(position);");
  };
  return material;
}

const satin = bend(
  new MeshPhysicalMaterial({
    vertexColors: true,
    side: DoubleSide,
    roughness: 0.32,
    metalness: 0.15,
    clearcoat: 0.5,
    clearcoatRoughness: 0.25,
    iridescence: 0.7,
    iridescenceIOR: 1.35,
  }),
);
/** Shadows need the same bend. */
const shadow = bend(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }));

const sheets = Object.fromEntries(STOCKS.map(({ code }) => [code, createSheets(PALETTE[code].silk)])) as Record<
  StockCode,
  BufferGeometry
>;

/** Keeps every ribbon moving. Use once per scene. */
export function Breeze({ still }: { still: boolean }) {
  useFrame(() => {
    // One clock for all scenes, because they share the ribbons.
    if (!still) time.value = (performance.now() / 1000) % 1000;
  });
  return null;
}

const untouchable = () => null;

/** The ribbons of one stock, as wide as its card. */
export function Silk({ stock }: { stock: StockCode }) {
  return (
    <mesh
      geometry={sheets[stock]}
      material={satin}
      customDepthMaterial={shadow}
      castShadow
      frustumCulled={false}
      raycast={untouchable}
    />
  );
}
