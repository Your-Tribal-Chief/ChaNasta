import type { RoadNetwork } from './RoadNetwork';

const GREEN = 9, AMBER = 2, CLEAR = 1.6;
interface Sig { phase: number; t: number; apps: number; over: number; overT: number }

/** One approach is green at a time; an officer can hold any approach open by hand. */
export class SignalSystem {
  private s: Sig[] = [];
  /** lamps dead: traffic crawls through in short turns and nobody can be booked for a red light */
  failed = false;
  constructor(private net: RoadNetwork) {
    this.s = net.nodes.map((n, i) => ({ phase: i % Math.max(1, n.apps.length), t: (i * 3.7) % GREEN, apps: n.gate || n.ring ? 0 : n.apps.length, over: -1, overT: 0 }));
  }
  step(dt: number) {
    for (const s of this.s) {
      if (s.apps < 2) continue;
      if (s.overT > 0) { s.overT -= dt; if (s.overT <= 0) { s.phase = s.over; s.t = GREEN; s.over = -1; } continue; }
      s.t += dt;
      const g = this.failed ? 4.5 : GREEN;
      if (s.t >= g + AMBER + CLEAR) { s.t = 0; s.phase = (s.phase + 1) % s.apps; }
    }
  }
  /** 0 green, 1 amber, 2 red */
  state(node: number, app: number): 0 | 1 | 2 {
    const s = this.s[node];
    if (!s || s.apps < 2) return 0;
    if (s.overT > 0) return s.over === app ? 0 : 2;
    if (s.phase !== app) return 2;
    const g = this.failed ? 4.5 : GREEN;
    return s.t < g ? 0 : s.t < g + AMBER ? 1 : 2;
  }
  controlled(node: number) { return (this.s[node]?.overT ?? 0) > 0; }
  hold(node: number, app: number, t: number) { const s = this.s[node]; if (s.apps >= 2) { s.over = app; s.overT = t; } }
  /** Approach whose traffic is coming from the direction the officer faces. */
  facing(node: number, h: number) {
    let best = 0, bd = -2;
    this.net.nodes[node].apps.forEach((a, i) => { const d = -Math.cos(a.h - h); if (d > bd) { bd = d; best = i; } });
    return best;
  }
}
