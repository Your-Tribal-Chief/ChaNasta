import { t } from '../data/localization';
import type { World } from '../game/World';
import { $, h } from './dom';

/** Six short hands-on steps. Each completes when the player actually does the thing. */
export class Tutorial {
  private el: HTMLElement | null = null; private step = -1; private d = 0; private lx = 0; private lz = 0; private hits = new Set<string>(); private off: (() => void)[] = [];
  constructor(private w: World, private keys: () => boolean, private done: () => void) {
    this.lx = w.officer.x; this.lz = w.officer.z;
    this.off.push(w.on('case', () => this.hits.add('case')), w.on('toast', (e) => { if (e.key.startsWith('docs')) this.hits.add('docs'); if (e.key.startsWith('released')) this.hits.add('case'); }), w.on('sound', (e) => { if (e.id === 'whistle') this.hits.add('whistle'); }), w.on('docs', () => this.hits.add('docs')));
    this.go(0);
  }
  private go(i: number) {
    this.step = i; this.d = 0; if (i > 5) { this.stop(); this.done(); return; }
    if (i === 4) this.hits.delete('whistle'); this.el?.remove();
    this.el = h('div.tut', { role: 'status' }, h('div.dots', {}, ...[0, 1, 2, 3, 4, 5].map((k) => h(`i${k <= i ? '.on' : ''}`))), h('div', {}, t(`tut${i}${this.keys() ? 'k' : ''}`)), h('button', { onclick: () => { this.stop(); this.done(); } }, t('tutSkip'))); $('#hud').append(this.el);
  }
  frame() {
    const w = this.w, o = w.officer; if (this.step < 0 || this.step > 5) return;
    this.d += Math.hypot(o.x - this.lx, o.z - this.lz); this.lx = o.x; this.lz = o.z;
    const ok = [this.d > 5, w.traffic.list.some((v) => v.on && v.mode === 'stopped' && !v.role && v.stopReqT > 0) || !!w.cases.focus || !!w.chase.v, this.hits.has('docs'), this.hits.has('case'), this.hits.has('whistle'), o.mode === 'bike' && this.d > 25][this.step];
    if (this.step === 5 && o.mode !== 'bike') this.d = 0; if (ok) this.go(this.step + 1);
  }
  stop() { this.el?.remove(); this.el = null; this.step = 9; for (const f of this.off) f(); this.off = []; }
}
