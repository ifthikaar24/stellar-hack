/** Prints as textures, and a few that only 3D needs. */
import { CanvasTexture, SRGBColorSpace } from "three";
import { draw } from "../art/print.ts";

const cache = new Map<HTMLCanvasElement, CanvasTexture>();

export function textureOf(canvas: HTMLCanvasElement) {
  let texture = cache.get(canvas);
  if (!texture) {
    texture = new CanvasTexture(canvas);
    texture.anisotropy = 16;
    texture.colorSpace = SRGBColorSpace;
    cache.set(canvas, texture);
  }
  return texture;
}

export const opal = () =>
  textureOf(
    draw("opal", 512, 512, (ctx) => {
      const gradient = ctx.createLinearGradient(0, 0, 512, 512);
      ["#ff9fbd", "#ffd98a", "#9fe8bd", "#8fc8ff", "#c9a8ff", "#ff9fbd"].forEach((color, index) =>
        gradient.addColorStop(index / 5, color),
      );
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 512, 512);
    }),
  );

/** A soft round spot: a shadow on the floor, or light in the air. */
export const spot = (color: string) =>
  textureOf(
    draw(`spot-${color}`, 256, 256, (ctx) => {
      const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      for (let stop = 0; stop <= 8; stop++) {
        gradient.addColorStop(stop / 8, `rgb(${color} / ${(1 - stop / 8) ** 2})`);
      }
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 256, 256);
    }),
  );
