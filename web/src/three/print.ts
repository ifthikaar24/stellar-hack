/** Prints as textures, and a few that only 3D needs. */
import { CanvasTexture, SRGBColorSpace } from "three";
import { draw } from "../art/print.ts";

const cache = new Map<HTMLCanvasElement, CanvasTexture>();

export function textureOf(canvas: HTMLCanvasElement, color = true) {
  let texture = cache.get(canvas);
  if (!texture) {
    texture = new CanvasTexture(canvas);
    texture.anisotropy = 8;
    if (color) texture.colorSpace = SRGBColorSpace;
    cache.set(canvas, texture);
  }
  return texture;
}

/** Ridges of the crimped ends, as a height map. */
export const wrapperRelief = () =>
  textureOf(
    draw("relief", 1024, 1592, (ctx) => {
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, 1024, 1592);
      for (const top of [0, 1592 - 104]) {
        for (let x = 0; x < 1024; x += 16) {
          const ridge = ctx.createLinearGradient(x, 0, x + 16, 0);
          ridge.addColorStop(0, "#202020");
          ridge.addColorStop(0.5, "#e8e8e8");
          ridge.addColorStop(1, "#202020");
          ctx.fillStyle = ridge;
          ctx.fillRect(x, top, 16, 104);
        }
      }
    }),
    false,
  );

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
