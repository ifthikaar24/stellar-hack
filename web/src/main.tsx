import "@fontsource-variable/mona-sans/wdth.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles/base.css";
import "./styles/objects.css";
import "./styles/layout.css";
import "./styles/hero.css";
import "./styles/pack-room.css";
import "./styles/odds.css";
import "./styles/proof.css";
import "./styles/steps.css";
import "./styles/collection.css";
import "./styles/responsive.css";
import "./styles/pitch.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
