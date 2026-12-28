/** The foil wrapper: two sheets sealed at both ends, torn along a line near the top. */
import { BufferGeometry, Float32BufferAttribute } from "three";

export const PACK_WIDTH = 1.3;
export const PACK_HEIGHT = 2.02;
const TEAR = 0.865;
const COLUMNS = 56;

export type Side = 1 | -1;

interface Point {
  /** -1 to 1 across the pack. */
  u: number;
  /** 0 to 1 up the pack. */
  v: number;
  /** Teeth of the crimped edge, in units. */
  tooth: number;
}

export interface Sheet {
  geometry: BufferGeometry;
  points: Point[];
  side: Side;
}

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** The part below the tear line, or the strip above it. */
export function createSheet(part: "body" | "strip", side: Side): Sheet {
  const rows = part === "body" ? 64 : 12;
  const points: Point[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= COLUMNS; column++) {
      const u = (column / COLUMNS) * 2 - 1;
      const tear = TEAR + 0.007 * Math.sin(column * 1.9) + 0.005 * Math.sin(column * 0.7);
      const share = row / rows;
      const v = part === "body" ? share * tear : tear + share * (1 - tear);
      const atEdge = part === "body" ? row === 0 : row === rows;
      const tooth = atEdge && column % 2 ? (part === "body" ? 0.022 : -0.022) : 0;
      points.push({ u, v, tooth });
      uvs.push((u + 1) / 2, v);
      if (row < rows && column < COLUMNS) {
        const a = row * (COLUMNS + 1) + column;
        const c = a + COLUMNS + 1;
        if (side === 1) index.push(a, a + 1, c, a + 1, c + 1, c);
        else index.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(points.length * 3), 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const sheet = { geometry, points, side };
  shapeSheet(sheet, {});
  return sheet;
}

interface Bend {
  /** 0 is sealed, 1 is a mouth wide enough for the cards. */
  mouth?: number;
  /** How far the strip has been torn from left to right, 0 to 1. */
  torn?: number;
}

export function shapeSheet({ geometry, points, side }: Sheet, { mouth = 0, torn = 0 }: Bend) {
  const position = geometry.getAttribute("position");
  // The tear runs past the right edge, so the whole strip ends up curled.
  const front = -PACK_WIDTH / 2 + torn * PACK_WIDTH * 1.25;
  points.forEach(({ u, v, tooth }, i) => {
    const fill = Math.sin(Math.PI * clamp((v - 0.065) / 0.87)) ** 0.5 * (1 - Math.abs(u) ** 2.8) ** 0.75;
    const fromSeal = Math.min(v, 1 - v) - 0.065;
    const gathers = fromSeal > 0 ? Math.exp(-fromSeal * 11) * smooth(0, 0.03, fromSeal) : 0;
    const crinkle =
      gathers * 0.026 * (Math.sin(u * 17 + side) + 0.6 * Math.sin(u * 29 + 2)) +
      fill * 0.011 * (Math.sin(u * 5 + v * 13 + side * 2) + Math.sin(u * 9 - v * 17) * 0.7 + Math.sin(u * 3 + v * 31) * 0.4);
    const gape = mouth * 0.17 * smooth(0.5, TEAR, v) * (1 - u * u) ** 0.5;

    let x = (u * PACK_WIDTH * (1 - 0.035 * fill)) / 2;
    let y = (v - 0.5) * PACK_HEIGHT + tooth;
    let z = side * (0.004 + 0.145 * fill + gape) + crinkle;

    const loose = front - x;
    if (torn > 0 && loose > 0) {
      // Roll the loose end of the strip toward the viewer.
      const radius = 0.2;
      const angle = Math.min(loose / radius, 2.5);
      const rest = loose - angle * radius;
      x = front - radius * Math.sin(angle) - rest * Math.cos(angle) - z * Math.sin(angle) * 0.6;
      z = z * Math.cos(angle) + radius * (1 - Math.cos(angle)) + rest * Math.sin(angle);
      y += loose * 0.28;
    }
    position.setXYZ(i, x, y, z);
  });
  position.needsUpdate = true;
  geometry.computeVertexNormals();
}
