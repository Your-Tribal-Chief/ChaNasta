import { cls, h } from './dom';

/** 1 safety, 2 the result of something you just did, 3 a change that matters soon, 4 a chance, 5 reward or encouragement, 6 flavour. */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6;
export interface Notice { text: string; sub?: string; tone?: string; p: Rank; /** a newer one with the same key replaces the older */ key?: string; /** seconds on screen */ show?: number; /** seconds it may wait before it is old news */ wait?: number }
const SHOW = [0, 2.8, 2.2, 2.6, 2.6, 2, 2], WAIT = [0, 9, 1.2, 5, 4, 2.5, 0.4];

/**
 * One place, one message at a time. More important ones go first, stale ones are dropped rather than shown late, and
 * between two that nobody needed there is a pause. Everything that used to pop up on its own comes through here.
 */
export class Notices {
  readonly el = h('div.sv-note', { hidden: true, role: 'status' }, h('b'), h('span'));
  private q: { n: Notice; t: number }[] = []; private cur: { n: Notice; t: number } | null = null; private rest = 0;
  /** for tests and measurements */
  readonly count = { posted: 0, shown: 0, dropped: 0 };
  post(n: Notice) {
    this.count.posted++; if (n.key) this.q = this.q.filter((x) => x.n.key !== n.key || (this.count.dropped++, false)); if (n.key && this.cur?.n.key === n.key) { this.cur = null; this.rest = 0; }
    this.q.push({ n, t: 0 }); this.q.sort((a, b) => a.n.p - b.n.p); while (this.q.length > 3) { this.q.pop(); this.count.dropped++; }
  }
  /** `gate` is the least important rank that may be seen right now. */
  frame(dt: number, gate: number, quiet: boolean) {
    const top = quiet ? Math.min(gate, 4) : gate; this.rest -= dt; for (const x of this.q) x.t += dt;
    this.q = this.q.filter((x) => { const ok = x.t < (x.n.wait ?? WAIT[x.n.p]); if (!ok) this.count.dropped++; return ok; });
    if (this.cur && ((this.cur.t -= dt) <= 0 || this.cur.n.p > top || (this.q[0] && this.q[0].n.p < this.cur.n.p && this.q[0].n.p <= 2))) { this.rest = this.cur.n.p >= 4 ? 2.2 : 0.25; this.cur = null; }
    const n = this.q[0]; if (!this.cur && n && n.n.p <= top && (this.rest <= 0 || n.n.p <= 2)) { this.q.shift(); this.cur = { n: n.n, t: n.n.show ?? SHOW[n.n.p] }; this.count.shown++; this.el.className = `sv-note ${n.n.tone ?? 'info'}`; this.el.children[0].textContent = n.n.text; this.el.children[1].textContent = n.n.sub ?? ''; cls(this.el, 'two', !!n.n.sub); }
    if (this.el.hidden === !!this.cur) this.el.hidden = !this.cur;
  }
  get showing() { return this.cur?.n ?? null; }
  clear() { this.q = []; this.cur = null; this.el.hidden = true; }
}
