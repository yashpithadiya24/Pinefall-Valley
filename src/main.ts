import "./viewer/viewer.css";
import { ViewerApp } from "./viewer/ViewerApp.ts";

const canvas = document.getElementById("viewer-canvas") as HTMLCanvasElement | null;
const hudRoot = document.getElementById("hud-root");

if (!canvas || !hudRoot) {
  throw new Error("Viewer canvas or HUD container missing from index.html");
}

new ViewerApp(canvas, hudRoot);
