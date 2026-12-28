import type { StockCode } from "../../../shared/stocks.ts";
import { Box, LeftFace, RightFace, TopFace } from "./iso.tsx";

const INK = "#1b2740";

function Car() {
  const paint = "#e3402b";
  return (
    <>
      <Box at={[0, 0, 8]} size={[112, 50, 18]} color={paint} />
      <Box at={[26, 5, 26]} size={[54, 40, 17]} color={INK} />
      <Box at={[30, 5, 43]} size={[44, 40, 3]} color={paint} />
      <LeftFace at={[0, 50, 26]}>
        {[24, 88].map((u) => (
          <g key={u}>
            <circle cx={u} cy={18} r={11.5} fill={INK} />
            <circle cx={u} cy={18} r={5} fill="#c9d3de" />
          </g>
        ))}
        <rect x="104" y="4" width="8" height="5" fill="#ffc91f" />
      </LeftFace>
      <RightFace at={[112, 0, 26]}>
        <rect x="4" y="5" width="10" height="5" fill="#fff" />
        <rect x="36" y="5" width="10" height="5" fill="#fff" />
      </RightFace>
    </>
  );
}

function Laptop() {
  const shell = "#aab4c2";
  return (
    <>
      <Box at={[0, 0, 5]} size={[104, 5, 62]} color={shell} />
      <LeftFace at={[0, 5, 67]}>
        <rect x="5" y="5" width="94" height="52" fill={INK} />
        <path d="M12 47 32 34l15 7 20-20 24-9" fill="none" stroke="#ffc91f" strokeWidth="5" />
      </LeftFace>
      <Box at={[0, 5, 0]} size={[104, 66, 5]} color={shell} />
      <TopFace at={[0, 5, 5]}>
        {[8, 17, 26].map((v) => (
          <rect key={v} x="10" y={v} width="84" height="6" fill={INK} />
        ))}
        <rect x="34" y="42" width="36" height="17" fill="#8793a5" />
      </TopFace>
    </>
  );
}

function Chip() {
  const legs = [8, 24, 40, 56, 72];
  return (
    <>
      <Box at={[0, 0, 4]} size={[90, 90, 8]} color="#3f9b46" />
      {legs.map((n) => (
        <Box key={`l${n}`} at={[n, 90, 0]} size={[9, 8, 6]} color="#ffc91f" />
      ))}
      {legs.map((n) => (
        <Box key={`r${n}`} at={[90, n, 0]} size={[8, 9, 6]} color="#ffc91f" />
      ))}
      <Box at={[21, 21, 12]} size={[48, 48, 13]} color={INK} />
      <TopFace at={[21, 21, 25]}>
        <path d="M10 10h28v28H10zM19 19h10v10H19z" fill="none" stroke="#7fd187" strokeWidth="4" />
      </TopFace>
      <Box at={[5, 5, 12]} size={[9, 9, 7]} color="#dbe3ea" />
      <Box at={[5, 74, 12]} size={[9, 9, 7]} color="#dbe3ea" />
      <Box at={[76, 5, 12]} size={[9, 9, 7]} color="#dbe3ea" />
    </>
  );
}

const ART = {
  mTSLA: { Drawing: Car, viewBox: "-52 -46 158 130" },
  mAAPL: { Drawing: Laptop, viewBox: "-68 -72 166 164" },
  mNVDA: { Drawing: Chip, viewBox: "-90 -30 180 132" },
};

export function StockArt({ stock }: { stock: StockCode }) {
  const { Drawing, viewBox } = ART[stock];
  return (
    <svg viewBox={viewBox} aria-hidden="true">
      <Drawing />
    </svg>
  );
}
