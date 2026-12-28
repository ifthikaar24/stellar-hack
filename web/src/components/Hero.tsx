import { useReducedMotion, useScroll } from "motion/react";
import { lazy, useRef } from "react";
import { Scene } from "./Scene.tsx";

const HeroScene = lazy(() => import("../three/HeroScene.tsx"));

export function Hero({ onStart, onReady }: { onStart: () => void; onReady: () => void }) {
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end start"] });
  const still = useReducedMotion() ?? false;
  return (
    <section className="hero" ref={section}>
      <Scene flat={null}>
        <HeroScene scroll={scrollYProgress} still={still} onStart={onStart} onReady={onReady} />
      </Scene>
      <div className="hero-text">
        <h1>
          <span>Rip a pack.</span> <span>Pull a stock.</span>
        </h1>
        <p>
          Every card holds a small piece of mock Tesla, Apple or Nvidia stock. Open one and it lands in your Stellar
          testnet wallet. No real money.
        </p>
        <button type="button" className="key key-main" onClick={onStart}>
          Choose a pack
        </button>
      </div>
    </section>
  );
}
