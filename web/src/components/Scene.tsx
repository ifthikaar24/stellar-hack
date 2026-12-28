import { Component, type ReactNode, Suspense } from "react";

const supported = (() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return gl !== null;
})();

/** Shows a 3D scene, or `flat` where the browser cannot draw it. */
export class Scene extends Component<{ children: ReactNode; flat: ReactNode }, { broken: boolean }> {
  state = { broken: !supported };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    return this.state.broken ? this.props.flat : <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
