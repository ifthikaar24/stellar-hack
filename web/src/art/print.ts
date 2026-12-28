/** Everything printed on cards and wrappers, drawn on canvases. Used flat and as 3D textures. */
import { STOCKS, type StockCode, TIERS, type TierName } from "../../../shared/stocks.ts";
import { Product } from "../flow.ts";

export interface CardData {
  stock: StockCode;
  tier: TierName;
  amount: string;
}

const FONT = '"Mona Sans Variable", "Segoe UI", sans-serif';
const INK = "#231a2e";

/** Canvas text silently falls back to another font unless ours has loaded. */
export const fontsReady = Promise.allSettled([document.fonts.load(`500 40px ${FONT}`), document.fonts.load(`600 40px ${FONT}`)]);

const cache = new Map<string, HTMLCanvasElement>();

export function draw(key: string, width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  let canvas = cache.get(key);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext("2d")!);
    cache.set(key, canvas);
  }
  return canvas;
}

/** Each stock is a colour of evening sky, from top to bottom, and a silk that shines from `light` to `deep`. */
export const PALETTE: Record<StockCode, { sky: string[]; light: string; deep: string; silk: string[] }> = {
  mTSLA: { sky: ["#ffeee2", "#ffb797", "#e8617a", "#a82358"], light: "#fff1e6", deep: "#c22a5e", silk: ["#ff7f5e", "#ffc2a1", "#d93b6c"] },
  mAAPL: { sky: ["#fbfaf8", "#d3dff0", "#8ba3cd", "#4a5c94"], light: "#ffffff", deep: "#5b70ad", silk: ["#c9d6ee", "#f6f4f2", "#8199d0"] },
  mNVDA: { sky: ["#fbf9dc", "#b9e3bd", "#4fae9b", "#17665f"], light: "#fbffe6", deep: "#1d7d70", silk: ["#6fcf9f", "#e4f3b4", "#2f9c8c"] },
};

/** The rise and dips of a price chart, from 0 to about 1. The 3D ribbons follow the same line. */
export const chart = (s: number, shift = 0) =>
  0.12 + 0.62 * s ** 1.25 + 0.13 * Math.sin(s * 7.4 + 0.5 + shift) + 0.07 * Math.sin(s * 15 + 1.3 + shift * 1.7);

/** A sheet of silk: many hairlines, each a little further along than the last. */
function silk(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; width: number; height: number },
  from: string,
  to: string,
  strength: number,
) {
  const LINES = 110;
  ctx.save();
  ctx.lineWidth = Math.max(1.4, box.width / 420);
  for (let line = 0; line < LINES; line++) {
    const k = line / LINES;
    const shade = ctx.createLinearGradient(box.x, 0, box.x + box.width, 0);
    shade.addColorStop(0, from);
    shade.addColorStop(0.55, to);
    shade.addColorStop(1, from);
    ctx.strokeStyle = shade;
    ctx.globalAlpha = strength * (0.25 + 0.75 * Math.sin(Math.PI * k) ** 1.5);
    ctx.beginPath();
    for (let step = 0; step <= 90; step++) {
      const s = step / 90;
      const spread = (k - 0.5) * (0.42 + 0.3 * Math.sin(s * 5.2 + 1));
      const y = box.y + box.height * (1 - chart(s, k * 1.5) - spread * 0.8);
      if (step) ctx.lineTo(box.x + s * box.width, y);
      else ctx.moveTo(box.x + s * box.width, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function fillSky(ctx: CanvasRenderingContext2D, colors: string[], width: number, height: number, slant = 0) {
  const gradient = ctx.createLinearGradient(width * (0.5 - slant), 0, width * (0.5 + slant), height);
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

const OPAL = ["#ffd9e4", "#ffe9b8", "#c9f2d9", "#bfe0ff", "#dccbff", "#ffc7dc"];

export function cardPrint({ stock, tier, amount }: CardData) {
  const { company } = STOCKS.find(({ code }) => code === stock)!;
  const { value } = TIERS.find(({ name }) => name === tier)!;
  const { sky, light, deep } = PALETTE[stock];
  return draw(`${stock}-${tier}-${amount}`, 720, 1040, (ctx) => {
    fillSky(ctx, sky, 720, 1040, 0.2);
    if (tier === "Grail") {
      ctx.globalAlpha = 0.85;
      fillSky(ctx, OPAL, 720, 1040, 0.5);
      ctx.globalAlpha = 1;
      const fade = ctx.createLinearGradient(0, 480, 0, 760);
      fade.addColorStop(0, `${sky[3]}00`);
      fade.addColorStop(1, sky[3]);
      ctx.fillStyle = fade;
      ctx.fillRect(0, 480, 720, 560);
    }
    silk(ctx, { x: -60, y: 190, width: 840, height: 520 }, light, deep, tier === "Dust" ? 0.16 : 0.3);
    if (tier === "Rare") silk(ctx, { x: -60, y: 250, width: 840, height: 420 }, "#ffe9b0", "#d99a2b", 0.2);

    ctx.fillStyle = INK;
    ctx.font = `600 46px ${FONT}`;
    ctx.fillText(stock, 48, 94);
    ctx.textAlign = "right";
    ctx.fillText(tier, 672, 94);
    ctx.textAlign = "left";
    ctx.fillStyle = "#fff";
    ctx.font = `500 156px ${FONT}`;
    ctx.fillText(amount, 42, 900, 636);
    ctx.font = `600 44px ${FONT}`;
    ctx.fillText(`mock ${company}, worth ${value} mUSDC`, 48, 976, 628);
  });
}

const EVENING = ["#26224f", "#6b3a66", "#d9705f", "#ffb98a"];

export function cardBackPrint() {
  return draw("back", 720, 1040, (ctx) => {
    fillSky(ctx, EVENING, 720, 1040, 0.15);
    silk(ctx, { x: -80, y: 250, width: 880, height: 560 }, "#ffd9bd", "#8a4a78", 0.2);
    ctx.strokeStyle = "rgb(255 236 220 / 0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(36, 36, 648, 968, 30);
    ctx.stroke();
  });
}

export const FOIL = {
  [Product.Pack]: {
    sky: ["#8fb1e6", "#c9cdf0", "#f6c6cf", "#ffb596", "#f58d7c"],
    light: "#ffffff",
    deep: "#e0607a",
    text: INK,
    back: "#e3bccb",
    flakes: ["#f6c6cf", "#8fb1e6", "#ffffff"],
    label: "2 or 3 cards",
  },
  [Product.Single]: {
    sky: ["#fff0cf", "#ffd59a", "#f9b57e", "#e58b6b"],
    light: "#fffdf2",
    deep: "#d9763f",
    text: INK,
    back: "#f3c191",
    flakes: ["#ffd59a", "#fff0cf", "#ffffff"],
    label: "1 card",
  },
};

export function wrapperPrint(product: Product) {
  const { sky, light, deep, text, label } = FOIL[product];
  return draw(`wrapper-${product}`, 1024, 1592, (ctx) => {
    fillSky(ctx, sky, 1024, 1592, 0.25);
    silk(ctx, { x: -80, y: 560, width: 1184, height: 720 }, light, deep, 0.42);
    ctx.fillStyle = text;
    ctx.textAlign = "center";
    ctx.font = `600 132px ${FONT}`;
    ctx.letterSpacing = "-4px";
    ctx.fillText("StockPacks", 512, 452);
    ctx.letterSpacing = "0px";
    ctx.font = `600 54px ${FONT}`;
    ctx.fillText(label, 512, 1420);
  });
}
