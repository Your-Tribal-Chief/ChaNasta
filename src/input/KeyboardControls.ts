export const ACTIONS = ['forward', 'back', 'left', 'right', 'stop', 'interact', 'case', 'fake', 'whistle', 'bike', 'run', 'siren', 'camera', 'tea', 'release', 'baton', 'lookback', 'recenter', 'pause'] as const;
export type Action = (typeof ACTIONS)[number];
export const DEFAULT_KEYS: Record<Action, string> = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', stop: 'Space', interact: 'KeyE', case: 'KeyF', fake: 'KeyG', whistle: 'KeyQ', bike: 'KeyR', run: 'ShiftLeft', siren: 'KeyH', camera: 'KeyC', tea: 'KeyT', release: 'KeyX', baton: 'KeyB', lookback: 'KeyV', recenter: 'KeyZ', pause: 'Escape' };
const ALIAS: Record<string, Action> = { ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right', ShiftRight: 'run' };
export const keyLabel = (c: string) => c.replace(/^Key|^Digit/, '').replace('ShiftLeft', 'Shift').replace('Space', 'Space').replace('Escape', 'Esc').replace('Arrow', '');

export class KeyboardControls {
  readonly held = new Set<Action>();
  used = false;
  onPress: ((a: Action) => void) | null = null; onRelease: ((a: Action) => void) | null = null; onDigit: ((n: number, down: boolean) => void) | null = null;
  /** when set, the next key goes to the remapping screen instead of the game */
  capture: ((code: string) => void) | null = null;
  constructor(private map: () => Record<Action, string>) {
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const f = this.capture; this.capture = null; f(e.code); return; }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = this.action(e.code);
      if (/^Digit[1-8]$/.test(e.code) && !e.repeat) this.onDigit?.(+e.code[5], true);
      if (!a) return;
      if (document.body.dataset.scene === 'duty' && e.code !== 'Escape') e.preventDefault();
      if (e.repeat) return;
      this.used = true; this.held.add(a); this.onPress?.(a);
    });
    addEventListener('keyup', (e) => { if (/^Digit[1-8]$/.test(e.code)) this.onDigit?.(+e.code[5], false); const a = this.action(e.code); if (a) { this.held.delete(a); this.onRelease?.(a); } });
    addEventListener('blur', () => { for (const a of [...this.held]) this.onRelease?.(a); this.held.clear(); });
  }
  private action(code: string): Action | undefined { const m = this.map(); return ACTIONS.find((a) => m[a] === code) ?? ALIAS[code]; }
  axis() { const h = this.held; return { x: (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0), y: (h.has('forward') ? 1 : 0) - (h.has('back') ? 1 : 0) }; }
}
