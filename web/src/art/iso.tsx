/** Small isometric drawing kit: everything on the cards is built from boxes. */

const COS = Math.cos(Math.PI / 6);

export function project(x: number, y: number, z: number): [number, number] {
  return [(x - y) * COS, (x + y) / 2 - z];
}

const points = (...corners: [number, number, number][]) =>
  corners.map((corner) => project(...corner).map((n) => n.toFixed(1)).join(",")).join(" ");

const lighter = (color: string) => `color-mix(in oklab, ${color}, white 32%)`;
const darker = (color: string) => `color-mix(in oklab, ${color}, black 32%)`;

interface BoxProps {
  /** Nearest-to-origin corner. x runs right, y runs left, z runs up. */
  at: [number, number, number];
  size: [number, number, number];
  color: string;
}

export function Box({ at: [x, y, z], size: [w, d, h], color }: BoxProps) {
  return (
    <>
      <polygon
        fill={lighter(color)}
        points={points([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h])}
      />
      <polygon
        fill={color}
        points={points([x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h])}
      />
      <polygon
        fill={darker(color)}
        points={points([x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h])}
      />
    </>
  );
}

interface FaceProps {
  at: [number, number, number];
  children: React.ReactNode;
}

/** Draws flat shapes onto the left-facing side: u runs along x, v runs down. */
export function LeftFace({ at, children }: FaceProps) {
  const [x, y] = project(...at);
  return <g transform={`matrix(${COS} 0.5 0 1 ${x} ${y})`}>{children}</g>;
}

/** Draws flat shapes onto the right-facing side: u runs along y, v runs down. */
export function RightFace({ at, children }: FaceProps) {
  const [x, y] = project(...at);
  return <g transform={`matrix(${-COS} 0.5 0 1 ${x} ${y})`}>{children}</g>;
}

/** Draws flat shapes onto a top side: u runs along x, v runs along y. */
export function TopFace({ at, children }: FaceProps) {
  const [x, y] = project(...at);
  return <g transform={`matrix(${COS} 0.5 ${-COS} 0.5 ${x} ${y})`}>{children}</g>;
}
