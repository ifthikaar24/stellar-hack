import { useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import type { CSSProperties, PointerEvent } from "react";

const SPRING = { stiffness: 140, damping: 16 };

/**
 * Turns an object toward the pointer. Spread `area` on the element that listens
 * and `style` on the one that turns. The style also carries `--px`, the pointer's
 * horizontal position from 0 to 100, which moves the shine on foil.
 */
export function useTilt(degrees: number, rest: { x: number; y: number } = { x: 0, y: 0 }) {
  const still = useReducedMotion();
  const pointerX = useMotionValue(50);
  const pointerY = useMotionValue(50);
  const px = useSpring(pointerX, SPRING);
  const py = useSpring(pointerY, SPRING);
  const rotateY = useTransform(px, (value) => rest.y + ((value - 50) / 50) * degrees);
  const rotateX = useTransform(py, (value) => rest.x - ((value - 50) / 50) * degrees * 0.7);

  return {
    area: {
      onPointerMove(event: PointerEvent<HTMLElement>) {
        if (still) return;
        const box = event.currentTarget.getBoundingClientRect();
        pointerX.set(((event.clientX - box.left) / box.width) * 100);
        pointerY.set(((event.clientY - box.top) / box.height) * 100);
      },
      onPointerLeave() {
        pointerX.set(50);
        pointerY.set(50);
      },
    },
    style: { rotateX, rotateY, "--px": px } as unknown as CSSProperties,
  };
}
