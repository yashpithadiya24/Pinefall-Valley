const closeTimers = new WeakMap<HTMLElement, number>();

export function openModalEl(el: HTMLElement): void {
  const prev = closeTimers.get(el);
  if (prev !== undefined) {
    window.clearTimeout(prev);
    closeTimers.delete(el);
  }
  el.classList.remove("hidden");
  // Force style flush so transition fires reliably from scale(0.94) opacity:0.
  void el.offsetWidth;
  el.classList.add("is-open");
}

export function closeModalEl(el: HTMLElement, immediate = false): void {
  const prev = closeTimers.get(el);
  if (prev !== undefined) {
    window.clearTimeout(prev);
    closeTimers.delete(el);
  }
  el.classList.remove("is-open");
  if (immediate) {
    el.classList.add("hidden");
    return;
  }
  const timer = window.setTimeout(() => {
    closeTimers.delete(el);
    if (!el.classList.contains("is-open")) el.classList.add("hidden");
  }, 210);
  closeTimers.set(el, timer);
}
