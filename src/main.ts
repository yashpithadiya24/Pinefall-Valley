import * as THREE from "three";
import "./viewer/viewer.css";
import "./game/drive.css";
import "./game/delivery.css";
import { EventBus, type AppMode } from "./core/EventBus.ts";
import { DriveApp } from "./game/DriveApp.ts";
import { ValleySceneLoader } from "./viewer/ValleySceneLoader.ts";
import { ViewerApp } from "./viewer/ViewerApp.ts";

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

function mountMode(mode: AppMode): void {
  activeApp?.dispose();
  hudRoot!.innerHTML = "";
  const url = new URL(window.location.href);
  if (mode === "viewer") url.searchParams.set("mode", "viewer");
  else url.searchParams.delete("mode");
  window.history.replaceState(null, "", url.toString());

  if (mode === "viewer") {
    activeApp = new ViewerApp(canvas!, hudRoot!, {
      renderer,
      loader,
      onOpenDrive: () => bus.emit("mode:changed", { mode: "drive" }),
    });
  } else {
    activeApp = new DriveApp(hudRoot!, { renderer, loader, bus });
  }
}

bus.on("mode:changed", ({ mode }) => mountMode(mode));

const initialMode: AppMode = new URLSearchParams(window.location.search).get("mode") === "viewer" ? "viewer" : "drive";
mountMode(initialMode);
