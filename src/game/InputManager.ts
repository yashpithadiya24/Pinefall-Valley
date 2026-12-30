import type { VehicleId } from "../core/EventBus.ts";
import type { DriveInput } from "../physics/VehicleController.ts";

export interface InputCallbacks {
  onHorn(): void;
  onRecover(): void;
  onSwapVehicle(id: VehicleId): void;
  onCycleCamera?(): void;
  onToggleMute?(): void;
  onTogglePause?(): void;
  onUserInteract?(): void;
}

const VEHICLE_HOTKEYS: Record<string, VehicleId> = {
  "1": "trail_pickup",
  "2": "mud_buggy",
  "3": "timber_truck",
};

export class InputManager {
  private readonly keys = new Set<string>();
  private readonly touchState = { left: false, right: false, gas: false, brake: false };
  private hudWinchHeld = false;
  private hudBoostHeld = false;
  private readonly cb: InputCallbacks;
  private readonly cleanups: Array<() => void> = [];

  constructor(cb: InputCallbacks) {
    this.cb = cb;
    const onKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
    const onKeyUp = (e: KeyboardEvent) => this.handleKeyUp(e);
    const onBlur = () => this.resetAll();
    const onInteract = () => this.cb.onUserInteract?.();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", onInteract, { passive: true });
    this.cleanups.push(
      () => window.removeEventListener("keydown", onKeyDown),
      () => window.removeEventListener("keyup", onKeyUp),
      () => window.removeEventListener("blur", onBlur),
      () => window.removeEventListener("pointerdown", onInteract),
    );
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.cb.onUserInteract?.();
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

    const code = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      const swapId = VEHICLE_HOTKEYS[e.key];
      if (swapId) {
        this.cb.onSwapVehicle(swapId);
        return;
      }
      if (code === "KeyH") this.cb.onHorn();
      else if (code === "KeyR") this.cb.onRecover();
      else if (code === "KeyC") this.cb.onCycleCamera?.();
      else if (code === "KeyM") this.cb.onToggleMute?.();
      else if (code === "Escape") this.cb.onTogglePause?.();
    }
    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private resetAll(): void {
    this.keys.clear();
    this.touchState.left = false;
    this.touchState.right = false;
    this.touchState.gas = false;
    this.touchState.brake = false;
  }

  mountTouchControls(container: HTMLElement): void {
    container.innerHTML = `
      <div class="touch-cluster touch-left">
        <button class="touch-btn" data-act="left" aria-label="Steer Left">◀</button>
        <button class="touch-btn" data-act="right" aria-label="Steer Right">▶</button>
        <button class="touch-btn touch-brake" data-act="brake" aria-label="Brake">BRAKE</button>
      </div>
      <div class="touch-cluster touch-right">
        <button class="touch-btn touch-horn" data-act="horn" aria-label="Horn">HORN</button>
        <button class="touch-btn touch-gas" data-act="gas" aria-label="Gas">GAS</button>
      </div>
    `;

    const bindHold = (act: "left" | "right" | "gas" | "brake") => {
      const btn = container.querySelector<HTMLButtonElement>(`[data-act="${act}"]`);
      if (!btn) return;
      const down = (ev: PointerEvent) => {
        ev.preventDefault();
        btn.setPointerCapture(ev.pointerId);
        btn.classList.add("pressed");
        this.touchState[act] = true;
      };
      const up = () => {
        btn.classList.remove("pressed");
        this.touchState[act] = false;
      };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", up);
      btn.addEventListener("lostpointercapture", up);
      this.cleanups.push(
        () => btn.removeEventListener("pointerdown", down),
        () => btn.removeEventListener("pointerup", up),
        () => btn.removeEventListener("pointercancel", up),
        () => btn.removeEventListener("lostpointercapture", up),
      );
    };

    bindHold("left");
    bindHold("right");
    bindHold("gas");
    bindHold("brake");

    const hornBtn = container.querySelector<HTMLButtonElement>(`[data-act="horn"]`);
    if (hornBtn) {
      const onHorn = (ev: PointerEvent) => {
        ev.preventDefault();
        this.cb.onHorn();
      };
      hornBtn.addEventListener("pointerdown", onHorn);
      this.cleanups.push(() => hornBtn.removeEventListener("pointerdown", onHorn));
    }
  }

  mountCameraDrag(target: HTMLElement, cb: { onDrag(dx: number, dy: number): void; onEnd(): void }): void {
    let activeId: number | null = null;
    let lastX = 0;
    let lastY = 0;
    const onDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.button !== 2 && ev.pointerType === "mouse") return;
      activeId = ev.pointerId;
      lastX = ev.clientX;
      lastY = ev.clientY;
    };
    const onMove = (ev: PointerEvent) => {
      if (activeId !== ev.pointerId) return;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      lastX = ev.clientX;
      lastY = ev.clientY;
      cb.onDrag(dx, dy);
    };
    const onUp = (ev: PointerEvent) => {
      if (activeId !== ev.pointerId) return;
      activeId = null;
      cb.onEnd();
    };
    const onCtx = (ev: MouseEvent) => ev.preventDefault();
    target.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    target.addEventListener("contextmenu", onCtx);
    this.cleanups.push(
      () => target.removeEventListener("pointerdown", onDown),
      () => window.removeEventListener("pointermove", onMove),
      () => window.removeEventListener("pointerup", onUp),
      () => window.removeEventListener("pointercancel", onUp),
      () => target.removeEventListener("contextmenu", onCtx),
    );
  }

  setHudWinchHeld(held: boolean): void { this.hudWinchHeld = held; }
  setHudBoostHeld(held: boolean): void { this.hudBoostHeld = held; }

  sample(): DriveInput {
    const fwd = this.keys.has("KeyW") || this.keys.has("ArrowUp") || this.touchState.gas;
    const rev = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft") || this.touchState.left;
    const right = this.keys.has("KeyD") || this.keys.has("ArrowRight") || this.touchState.right;
    const handbrake = this.keys.has("Space") || this.touchState.brake;
    const boost = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.hudBoostHeld;
    const winch = this.keys.has("KeyE") || this.hudWinchHeld;

    return {
      throttle: (fwd ? 1 : 0) - (rev ? 1 : 0),
      steer: (left ? 1 : 0) - (right ? 1 : 0),
      handbrake,
      boost,
      winch,
    };
  }

  dispose(): void {
    this.resetAll();
    for (const fn of this.cleanups) fn();
    this.cleanups.length = 0;
  }
}
