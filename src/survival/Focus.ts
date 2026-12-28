import { finesFor } from '../../shared/rules';
import type { Command, Vehicle } from '../game/types';
import type { World } from '../game/World';

export type Pad = 'chase' | 'tea' | 'whistle' | 'case';
export interface Mark { x: number; z: number; tone: 'red' | 'amber' | 'blue' }
/**
 * The one thing the player should be thinking about. `p` is its place in the queue for attention:
 * 1 about to be caught, 2 a decision, 3 a pursuit, rescue or case under way, 4 an optional chance, 5 the ordinary next step.
 */
export interface Now { k: string; id: string; p: 1 | 2 | 3 | 4 | 5; tone: 'red' | 'amber' | 'blue' | 'plain'; v?: Vehicle; m?: number; secs?: number; bar?: number; pad?: Pad; at?: Mark; /** a dialog is already asking; no second line may compete with it */ modal?: boolean }
/** What a button would really do if it were pressed now. The label, the tap and the key all come from this one place. */
export interface Act { k: string; sub?: number; hint?: string; off?: boolean; hot?: boolean; ic: string; run?: Command; /** must be held for the whole deal */ hold?: 'bribe' | 'fake'; cancel?: boolean }

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
/** Street events that ask something of the player, in the order they deserve attention. The rest only change the scenery. */
const ASKS = ['inspection', 'cow', 'protest', 'signal', 'busrace', 'jackpot', 'happy'] as const;

/** Decides what is in focus. Reads the world, changes nothing, and knows no words: the screen turns `k` into a sentence. */
export class Focus {
  now: Now = { k: 'none', id: 'none', p: 5, tone: 'plain' };
  private kept = '';
  constructor(private w: World) {}
  /** a question, the papers, or a phone call: exactly one of them can be open */
  get modal(): 'prompt' | 'docs' | 'phone' | null { const w = this.w; return w.sv!.prompt ? 'prompt' : w.cases.docs ? 'docs' : w.cases.phone ? 'phone' : null; }

  step(held: boolean): Now {
    const w = this.w, s = w.sv!, o = w.officer, ride = o.mode === 'bike', c = w.cases; let n: Now | null = null;
    if (s.act && s.act.k !== 'baton') {
      const seen = s.witnesses.evidence > 0.02, near = seen || s.witnesses.watching();
      n = { k: seen ? (held ? 'recHold' : 'recTap') : near ? (held ? 'nearHold' : 'nearTap') : held ? 'hold' : 'wait', id: `act${s.act.id}`, p: near ? 1 : 2, tone: seen ? 'red' : near ? 'amber' : 'plain', bar: Math.min(1, s.act.t / s.act.len), pad: 'tea' };
    } else if (s.crowd.chasing) n = { k: ride ? 'mobRide' : 'mobRun', id: 'mob', p: 1, tone: 'red', bar: s.crowd.grab };
    else if (this.modal) n = { k: this.modal, id: this.modal, p: 2, tone: 'plain', modal: true };
    else if (c.act) n = { k: c.act.k === 'docs' ? 'reading' : 'writing', id: 'desk', p: 2, tone: 'plain', bar: c.act.t / c.act.len, v: c.act.v };
    else if (c.focus && s.deal) { const v = c.focus, m = v.ev & v.off; n = { k: m ? 'guilty' : v.docsSeen ? 'clean' : 'papers', id: `car${v.i}.${v.gen}`, p: 2, tone: 'plain', v, pad: 'case' }; }
    else n = this.job() ?? this.chance() ?? this.next();
    return (this.now = n);
  }
  /** Something already under way. The one being worked on stays until it is over; a second one waits its turn. */
  private job(): Now | null {
    const w = this.w, s = w.sv!, o = w.officer, ride = o.mode === 'bike', l: Now[] = [], far = flat(o, w.bike) > 9, up: Partial<Now> = { pad: 'chase', at: far ? undefined : { x: w.bike.x, z: w.bike.z, tone: 'amber' } };
    const B = s.crime.bike, ch = w.chase, R = s.chaos.brakeless, r = s.crime.runner, am = w.missions.amb;
    if (B?.st === 'ride') l.push({ k: 'myBike', id: 'myBike', p: 3, tone: 'red', m: flat(o, w.bike), at: { x: w.bike.x, z: w.bike.z, tone: 'red' }, pad: 'whistle' });
    if (ch.v) l.push(ch.engaged || ride ? { k: ch.v.crim >= 0 ? 'chaseThief' : 'chase', id: `chase${ch.v.gen}`, p: 3, tone: 'red', v: ch.v, m: ch.dist, secs: ch.left, bar: ch.hold > 0 ? ch.hold : undefined, at: { x: ch.v.x, z: ch.v.z, tone: 'red' } } : { k: far ? 'callBike' : 'mount', id: `chase${ch.v.gen}`, p: 3, tone: 'red', v: ch.v, m: flat(o, ch.v), secs: ch.left, ...up });
    if (r) l.push({ k: r.st === 'lurk' && r.carries ? 'extort' : ride ? 'thiefRide' : 'thief', id: `crook${r.a.id}`, p: 3, tone: 'red', m: flat(o, r.a), at: { x: r.a.x, z: r.a.z, tone: 'red' } });
    if (R) l.push(ride ? { k: 'brakes', id: `run${R.gen}`, p: 3, tone: 'red', v: R, m: flat(o, R), bar: s.chaos.brakeHold || undefined, at: { x: R.x, z: R.z, tone: 'red' } } : { k: far ? 'callBike' : 'mount', id: `run${R.gen}`, p: 3, tone: 'red', v: R, m: flat(o, R), ...up });
    if (am) l.push({ k: w.missions.nearGate() >= 0 ? 'ambGate' : 'amb', id: 'amb', p: 3, tone: 'blue', secs: w.missions.left, m: flat(o, am), pad: 'whistle', at: { x: am.x, z: am.z, tone: 'blue' } });
    if (B && B.st !== 'ride' && B.st !== 'sneak') l.push({ k: 'bikeEyed', id: 'myBike', p: 3, tone: 'amber', m: flat(o, w.bike), at: { x: w.bike.x, z: w.bike.z, tone: 'amber' } });
    const n = l.find((x) => x.id === this.kept) ?? l[0] ?? null; this.kept = n?.id ?? ''; return n;
  }
  /** Worth a look, never a duty. */
  private chance(): Now | null {
    const w = this.w, s = w.sv!, o = w.officer, V = s.vip.convoy, b = w.bosses.v, K = w.breakdown;
    if (V && V.st === 'coming' && V.cars[0]) { const L = V.cars[0].v, d = flat(o, L); if (d < 90) return { k: 'vipNear', id: 'vip', p: 4, tone: 'amber', m: d, at: { x: L.x, z: L.z, tone: 'amber' } }; }
    if (b?.on && !b.done && flat(o, b) < 70) return { k: flat(o, b) < 24 ? 'bossStop' : 'boss', id: `boss${b.gen}`, p: 4, tone: 'amber', v: b, m: flat(o, b), pad: flat(o, b) < 24 ? 'whistle' : undefined, at: { x: b.x, z: b.z, tone: 'amber' } };
    const target = w.cases.target, easy = target && !!(target.ev & target.off); if (easy) return null; // a certain case beats an uncertain errand
    if (K && flat(o, K) < 45) return { k: 'push', id: 'push', p: 4, tone: 'blue', m: flat(o, K), bar: w.breakdownPush || undefined, at: { x: K.x, z: K.z, tone: 'blue' } };
    for (const id of ASKS) { const r = s.chaos.active.find((x) => x.id === id); if (r) return { k: `ev_${id}`, id: `ev_${id}`, p: 4, tone: 'blue', secs: r.t, pad: id === 'cow' || id === 'signal' || id === 'busrace' || id === 'jackpot' ? 'whistle' : undefined }; }
    return null;
  }
  private next(): Now {
    const w = this.w, o = w.officer, v = w.cases.target; if (!v) return { k: 'none', id: 'none', p: 5, tone: 'plain' }; const m = flat(o, v), at: Mark = { x: v.x, z: v.z, tone: 'amber' };
    if (v.mode === 'stopped') return { k: 'walk', id: `t${v.i}.${v.gen}`, p: 5, tone: 'plain', v, m, at }; if (v.mode === 'pull') return { k: 'pulling', id: `t${v.i}.${v.gen}`, p: 5, tone: 'plain', v, m, at };
    return { k: v.ev & v.off ? 'stopBad' : 'stop', id: `t${v.i}.${v.gen}`, p: 5, tone: 'plain', v, m, pad: 'whistle', at };
  }

  // ---------------------------------------------------------------- the four buttons
  acts(size: 0 | 1 | 2, held: boolean): Record<Pad, Act> {
    const w = this.w, s = w.sv!, o = w.officer, c = w.cases, f = c.focus, d = s.deal, ride = o.mode === 'bike', far = flat(o, w.bike) > 9, m = f ? f.ev & f.off : 0, t = c.target, dirty = !!s.act && s.act.k !== 'baton', busy = dirty || !!c.act;
    const chase: Act = ride ? { k: 'aOff', ic: 'bike', run: { k: 'pursue' } } : s.crime.stolen ? { k: 'aStolen', ic: 'bike', off: true } : w.player.canMount() ? { k: 'aMount', ic: 'bike', run: { k: 'pursue' }, hot: !!w.chase.v || !!s.chaos.brakeless } : far || w.chase.v ? { k: 'aCall', ic: 'bike', run: { k: 'pursue' }, hot: !!w.chase.v || !!s.chaos.brakeless } : { k: 'aNear', ic: 'bike', off: true };
    const stop = !!t && !f && t.mode !== 'stopped' && t.mode !== 'pull', road = !!w.missions.active || w.signals.failed, whistle: Act = { k: road ? 'aClear' : stop ? 'aStop' : 'aWhistle', ic: 'whistle', run: { k: 'whistle' }, hot: !!w.missions.active || (stop && !!(t!.ev & t!.off)) };
    const kase: Act = !f ? { k: 'aCase', ic: 'stamp', off: true } : m ? { k: 'aCase', sub: finesFor(m), ic: 'stamp', hot: true, run: { k: 'case', charges: m } } : !f.docsSeen ? { k: 'aPapers', ic: 'docs', run: { k: 'docs' } } : { k: 'aFree', ic: 'go', run: { k: 'release' } };
    const tea: Act = dirty ? { k: 'aCancel', hint: held ? 'aLetGo' : 'aTapStop', ic: 'x', hot: true, cancel: true } : !d ? { k: 'aTea', ic: 'coins', off: true } : d.offer ? { k: 'aTea', sub: d.offer, hint: 'aHold', ic: 'coins', hold: 'bribe', hot: true } : { k: 'aFake', sub: d.fakes[size], hint: 'aHold', ic: 'fake', hold: 'fake' };
    if (busy) { kase.off = whistle.off = chase.off = true; kase.hot = whistle.hot = chase.hot = false; if (!dirty) { tea.off = true; tea.hot = false; } } return { chase, tea, whistle, case: kase };
  }
}
