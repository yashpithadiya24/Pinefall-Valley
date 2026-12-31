import * as THREE from "three";
import "./viewer/viewer.css";
import "./game/drive.css";
import "./game/delivery.css";
import { EventBus, type AppMode } from "./core/EventBus.ts";
import { LoadingOverlay } from "./game/LoadingOverlay.ts";
import { ValleySceneLoader } from "./viewer/ValleySceneLoader.ts";
import { MountainApp } from "./world/MountainApp.ts";

const canvas = document.getElementById("viewer-canvas") as HTMLCanvasElement | null;
const hudRoot = document.getElementById("hud-root");
if (!canvas || !hudRoot) {
  throw new Error("Viewer canvas or HUD container missing from index.html");
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const loader = new ValleySceneLoader();
const bus = new EventBus();
let activeApp: { dispose(): void } | null = null;
let splash: LoadingOverlay | null = null;
let mountSeq = 0;

function dismissSplash(): void {
  splash?.dismiss();
  splash = null;
}

async function mountMode(mode: AppMode): Promise<void> {
  const seq = ++mountSeq;
  activeApp?.dispose();
  activeApp = null;
  dismissSplash();
  hudRoot!.innerHTML = "";
  const url = new URL(window.location.href);
  if (mode === "viewer") url.searchParams.set("mode", "viewer");
  else url.searchParams.delete("mode");
  window.history.replaceState(null, "", url.toString());

  if (mode === "viewer") {
    const { ViewerApp } = await import("./viewer/ViewerApp.ts");
    if (seq !== mountSeq) return;
    activeApp = new ViewerApp(canvas!, hudRoot!, {
      renderer,
      loader,
      onOpenDrive: () => bus.emit("mode:changed", { mode: "drive" }),
    });
  } else {
    splash = new LoadingOverlay(document.body);
    const valleyFlag = new URLSearchParams(window.location.search).get("mode") === "valley";
    if (valleyFlag) {
      const { DriveApp } = await import("./game/DriveApp.ts");
      if (seq !== mountSeq) return;
      activeApp = new DriveApp(hudRoot!, {
        renderer, loader, bus,
        onLoadProgress: (pct, msg) => splash?.setProgress(pct, msg),
        onLoadReady: () => dismissSplash(),
        onLoadError: (msg) => splash?.setError(msg),
      });
    } else {
      activeApp = new MountainApp(hudRoot!, {
        renderer, loader, bus,
        onLoadProgress: (pct, msg) => splash?.setProgress(pct, msg),
        onLoadReady: () => dismissSplash(),
        onLoadError: (msg) => splash?.setError(msg),
      });
    }
  }
}

bus.on("mode:changed", ({ mode }) => void mountMode(mode));

const initialMode: AppMode = new URLSearchParams(window.location.search).get("mode") === "viewer" ? "viewer" : "drive";
void mountMode(initialMode);
