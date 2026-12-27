/** Floating virtual joystick plus drag-to-look. Each finger is tracked by its own pointer id. */
export class TouchControls {
  x = 0; y = 0; active = false;
  onLook: ((dx: number, dy: number) => void) | null = null; onTap: ((x: number, y: number) => void) | null = null;
  private joy = -1; private look = -1; private ox = 0; private oy = 0; private lx = 0; private ly = 0; private moved = 0; private t0 = 0;
  constructor(private zone: HTMLElement, private base: HTMLElement, private knob: HTMLElement, private canvas: HTMLElement) {
    zone.addEventListener('pointerdown', (e) => { if (this.joy >= 0) return; e.preventDefault(); this.joy = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } const r = zone.getBoundingClientRect(), R = 58; this.ox = Math.min(Math.max(e.clientX, r.left + R), r.right - R); this.oy = Math.min(Math.max(e.clientY, r.top + R), r.bottom - R); base.style.left = `${this.ox - r.left}px`; base.style.top = `${this.oy - r.top}px`; base.classList.add('on'); this.active = true; this.move(e); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.joy) this.move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(n, (e) => { if (e.pointerId === this.joy) this.release(); });
    canvas.addEventListener('pointerdown', (e) => { if (this.look >= 0) return; this.look = e.pointerId; this.lx = e.clientX; this.ly = e.clientY; this.moved = 0; this.t0 = e.timeStamp; try { canvas.setPointerCapture(e.pointerId); } catch { /* fine */ } });
    canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== this.look) return; const dx = e.clientX - this.lx, dy = e.clientY - this.ly; this.lx = e.clientX; this.ly = e.clientY; this.moved += Math.abs(dx) + Math.abs(dy); if (this.moved > 6) this.onLook?.(dx, dy); });
    canvas.addEventListener('pointerup', (e) => { if (e.pointerId !== this.look) return; this.look = -1; if (this.moved < 10 && e.timeStamp - this.t0 < 350) this.onTap?.(e.clientX, e.clientY); });
    canvas.addEventListener('pointercancel', () => (this.look = -1));
  }
  private move(e: PointerEvent) { const R = 52; let dx = e.clientX - this.ox, dy = e.clientY - this.oy; const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; } this.knob.style.transform = `translate(${dx}px,${dy}px)`; const k = Math.min(1, d / R), dead = 0.14, m = k < dead ? 0 : (k - dead) / (1 - dead), l = Math.hypot(dx, dy) || 1; this.x = (dx / l) * m; this.y = (-dy / l) * m; }
  release() { this.joy = -1; this.x = this.y = 0; this.active = false; this.knob.style.transform = ''; this.base.classList.remove('on'); this.base.style.left = this.base.style.top = ''; }
  reset() { this.release(); this.look = -1; void this.canvas; void this.zone; }
}
/** Press-and-hold button with a progress ring. Fires only after the full hold; letting go early cancels. */
export function holdButton(el: HTMLElement, ms: number, h: { start?: () => void; cancel?: () => void; done: () => void }) {
  let t = 0, raf = 0, on = false;
  const tick = (now: number) => { if (!on) return; const k = Math.min(1, (now - t) / ms); el.style.setProperty('--hold', String(k)); if (k >= 1) { stop(); h.done(); } else raf = requestAnimationFrame(tick); };
  const stop = () => { on = false; cancelAnimationFrame(raf); el.style.setProperty('--hold', '0'); el.classList.remove('holding'); };
  const begin = () => { if (on || (el as HTMLButtonElement).disabled) return; on = true; t = performance.now(); el.classList.add('holding'); h.start?.(); raf = requestAnimationFrame(tick); };
  const abort = () => { if (on) { stop(); h.cancel?.(); } };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); begin(); });
  for (const n of ['pointerup', 'pointerleave', 'pointercancel'] as const) el.addEventListener(n, abort);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); begin(); } }); el.addEventListener('keyup', abort);
  return { begin, abort };
}
