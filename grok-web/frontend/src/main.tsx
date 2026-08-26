import { ProductionRenderer } from "./production/ProductionRenderer";
import { acquireProductionRendererRuntime, mountProductionRenderer, requireProductionRendererMount } from "./production/bootstrap";
import { RootShellErrorBoundary } from "./recovered/features/window-chrome/root-shell-state";
import { installWebRuntime } from "./web/install";
import "./web/web.css";

installWebRuntime();

const mount = requireProductionRendererMount(document.getElementById("root"));
const runtime = acquireProductionRendererRuntime(window);
mountProductionRenderer(mount, <RootShellErrorBoundary><ProductionRenderer {...runtime} /></RootShellErrorBoundary>);

if (import.meta.hot) {
  import.meta.hot.accept();
}
