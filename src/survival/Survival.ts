import { FAKES, OUTCOMES, SV_LIMITS, SurvivalEngine, type Outcome } from '../../shared/survival';
import { clamp } from '../core/math';
import type { Command, Ped, Vehicle } from '../game/types';
import type { World } from '../game/World';
import { Actors, type Actor } from './Actors';
import { Chaos } from './Chaos';
import { Crime } from './Crime';
import { Crowd } from './Crowd';
import { Director } from './Director';
import { Vip } from './Vip';
import { Witnesses, type Witness } from './Witnesses';

export interface Option { k: string; tone?: 'red' | 'green' | 'tea' | 'cream' }
export interface Prompt { id: string; opts: Option[]; t: number; max: number; info: string[]; x?: number; z?: number; amount?: number; pick: (i: number) => void; lapse?: () => void }
export type DirtyKind = 'bribe' | 'fake' | 'release' | 'look' | 'sleep' | 'baton';
/** One satirical misdeed in progress. Cameras must film this very act; footage never carries over to another. */
export interface DirtyAct { id: number; k: DirtyKind; t: number; len: number; v: Vehicle | null; amount: number; size: number; commit: () => void; abort?: () => void }
/** What the driver in front of you is prepared to pay, and what three sizes of invented case would fetch. */
export interface Deal { v: Vehicle; gen: number; offer: number; payer: 0 | 1 | 2; asked: number; fakes: [number, number, number]; clue: string; filming: boolean }

const half = (n: number) => Math.round(n / 500) * 500;

/** Everything that exists only in the survival season: three meters, dirty deals, witnesses, thieves, crowds, VIPs, chaos. */
export class Survival {
  heat = 0; anger = 0; job = 90;
  idle = 0; warned = 0;
  readonly actors: Actors; readonly witnesses: Witnesses; readonly crime: Crime; readonly crowd: Crowd; readonly vip: Vip; readonly chaos: Chaos; readonly director: Director;
  prompt: Prompt | null = null; act: DirtyAct | null = null; deal: Deal | null = null;
  caughtBy: { kind: Witness['kind']; x: number; y: number; z: number; channel: number } | null = null;
  /** which misdeed the final headline is about */
  lastSin = '';
  /** the most recent misdeed begun, for the label on its payout */
  doing: DirtyKind | '' = '';
  readonly stats = { firstTarget: -1, firstScore: -1, firstTemptation: -1, firstWitness: -1, firstDanger: -1, crowdEscapes: 0, vipSeen: 0, crimes: 0, crimesLost: 0, sleeps: 0, bikeLost: 0, encounters: 0, closeCalls: 0, idleMax: 0, haggles: 0, events: 0, opportunities: 0 };
  /** the three snacks offered when the cup is full */
  menu: number[] = [];
  private ids = 0; private calm = 0; private cupFull = false; private quietT = 0;
  constructor(readonly w: World) {
    this.actors = new Actors(w); this.witnesses = new Witnesses(this); this.crime = new Crime(this); this.crowd = new Crowd(this); this.vip = new Vip(this); this.chaos = new Chaos(this); this.director = new Director(this);
  }
  get engine() { return this.w.engine as SurvivalEngine; }
  get level() { return Math.min(5, 1 + Math.floor(this.heat / 20)); }
  get secs() { return this.w.tick / 60; }
  /** The act cameras are looking for right now, or 0. Overcharging counts exactly like an invented case. */
  get risky() { const c = this.w.cases; return this.act?.id ?? (c.act?.k === 'case' && (c.act.charges & ~c.act.v.off) !== 0 ? c.actId : 0); }
  get busy() { return !!this.act && this.act.k !== 'baton'; }
  /** A dialog is open: a question, the papers or a phone call. Only one can be, and the street does not hold the time it takes against anybody. */
  get modal() { return !!this.prompt || !!this.w.cases.docs || !!this.w.cases.phone; }
  /** The player's hands are full. Nobody else may start a conversation now. */
  get taken() { return this.modal || !!this.act || !!this.w.cases.act; }
  /** Room for a stranger's question: hands free, nobody at the kerb, nothing being chased. */
  get listening() { const w = this.w; return !this.taken && !this.deal && !w.cases.focus && !this.crowd.chasing && !this.crime.held && !this.crime.pursuing && !w.chase.engaged; }

  // ---------------------------------------------------------------- meters
  warm(d: number) { this.heat = clamp(this.heat + d * (this.w.live > 0 && d > 0 ? 1.4 : 1), 0, 100); if (d > 0) this.calm = 5; }
  rile(d: number) { this.anger = clamp(this.anger + d * (this.w.live > 0 && d > 0 ? 1.4 : 1), 0, 100); }
  trust(d: number) { const b = this.job; this.job = clamp(this.job + d, 0, 100); if (d <= -4 && b > 30 && this.job <= 30) this.warn(); }
  private warn() { if (this.secs - this.warned < 9) return; this.warned = this.secs; const w = this.w; w.emit('say', { v: null, cat: 'chief', who: 'chief' }); w.emit('sound', { id: 'radio' }); w.emit('beat', { id: 'jobLow' }); }
  /** The player did something that matters. */
  active() { this.stats.idleMax = Math.max(this.stats.idleMax, this.idle); this.idle = 0; }
  seen(k: 'firstTarget' | 'firstScore' | 'firstTemptation' | 'firstWitness' | 'firstDanger') { if (this.stats[k] < 0) this.stats[k] = Math.round(this.secs * 10) / 10; }
  good(heat: number, anger: number, job: number) { this.warm(-heat); this.rile(-anger); this.trust(job); this.active(); }

  step(dt: number) {
    const w = this.w, e = this.engine;
    this.idle += dt; this.calm -= dt; this.quietT -= dt;
    if (w.chase.engaged || this.crime.pursuing || this.crowd.chasing || this.act || w.cases.act || this.modal) this.idle = Math.min(this.idle, 6);
    if (this.calm <= 0) this.heat = Math.max(0, this.heat - 0.42 * dt);
    if (!this.crowd.chasing) this.anger = Math.max(0, this.anger - 0.26 * dt);
    const k = this.director.intensity;
    this.job = clamp(this.job - (0.2 + 0.42 * k + (this.idle > 10 ? 1.7 : 0)) * dt, 0, 100);
    if (this.idle > 10 && this.quietT <= 0) { this.quietT = 7; w.emit('say', { v: null, cat: 'idle', who: 'chief' }); w.emit('toast', { key: 'idle', tone: 'warn' }); }
    if (this.job < 26) this.warn();
    this.actors.step(dt); this.director.step(dt); this.crime.step(dt); this.crowd.step(dt); this.vip.step(dt); this.chaos.step(dt);
    this.witnesses.step(dt); if (w.over) return;
    this.stepAct(dt); if (w.over) return;
    if (this.prompt && (this.prompt.t -= dt) <= 0) { const p = this.prompt; this.close(); p.lapse?.(); }
    if (this.deal && (w.cases.focus !== this.deal.v || this.deal.v.gen !== this.deal.gen)) this.deal = null;
    const full = e.powerReady(); if (full && !this.cupFull) { const bag = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((i) => (i !== 3 && i !== 5 && i !== 11) || w.officer.mode === 'bike' || !!w.chase.v); this.menu = []; while (this.menu.length < 4) this.menu.push(bag.splice(w.rng.int(0, bag.length - 1), 1)[0]); w.emit('beat', { id: 'cup' }); } this.cupFull = full;
    if (this.job <= 0) this.end('suspended');
    else if (w.tick >= SV_LIMITS.maxTicks - 2) this.end('suspended');
  }

  // ---------------------------------------------------------------- questions
  ask(p: Omit<Prompt, 'max' | 'info'> & { info?: string[] }) { if (this.prompt) return false; this.prompt = { ...p, info: p.info ?? [], max: p.t }; this.w.emit('prompt', { on: true }); return true; }
  close() { if (!this.prompt) return; this.prompt = null; this.w.emit('prompt', { on: false }); }
  command(c: Command) {
    switch (c.k) {
      case 'choose': { const p = this.prompt; if (p && p.opts[c.i] && !this.act) { this.close(); this.active(); p.pick(c.i); } break; }
      case 'dirty': { const d = this.deal; if (!d || this.act || this.w.cases.act) break; if (c.how === 'bribe') this.takeBribe(d); else this.inventCase(d, clamp(c.size ?? 0, 0, 2)); break; }
      case 'haggle': this.haggle(); break;
      case 'baton': this.baton(); break;
      case 'pursue': this.pursue(); break;
      default: break;
    }
  }
  /** One button for every kind of chase: get on the bike, call for it, or get off. */
  private pursue() {
    const w = this.w, o = w.officer; if (o.mode === 'bike') { w.player.toggle(); return; }
    if (this.crime.stolen) { w.emit('toast', { key: 'bikeStolen', tone: 'warn' }); return; }
    if (w.player.canMount()) { w.player.toggle(); return; }
    const d = Math.hypot(o.x - w.bike.x, o.z - w.bike.z); if (d > 9 || w.chase.v) w.player.bring(); else w.emit('toast', { key: 'bikeFar', tone: 'info' });
  }

  // ---------------------------------------------------------------- the driver at the kerb
  greet(v: Vehicle) {
    const { rng } = this.w, guilty = v.off !== 0, sham = v.role === 'vip'; this.active(); this.seen('firstTarget');
    const fine = [0, 1, 2].map((i) => half(rng.range(FAKES[i][0], FAKES[i][1]))) as [number, number, number];
    const d: Deal = { v, gen: v.gen, offer: 0, payer: sham ? 2 : guilty ? 0 : 1, asked: 0, fakes: fine, clue: '', filming: false }; this.deal = d;
    if (v.under) { d.offer = half(rng.range(11_000, 14_000)); d.payer = 0; d.clue = rng.pick(['cLens', 'cQuestion', 'cSweat', 'cPhone'] as const); this.w.emit('say', { v, cat: 'under' }); }
    else if (sham) { d.offer = half(rng.range(10_000, 24_000)); this.w.emit('say', { v, cat: 'vip' }); }
    else if (rng.chance(guilty ? 0.62 : 0.34)) { d.offer = half(guilty ? rng.range(2_000, 6_500) + Math.min(5_000, v.spec.l * 500) : rng.range(1_000, 4_500)); this.w.emit('say', { v, cat: 'bribe' }); }
    else this.w.emit('say', { v, cat: guilty ? 'excuse' : 'innocent' });
    this.seen('firstTemptation'); this.stats.opportunities++;
  }
  private haggle() {
    const d = this.deal, w = this.w, { rng } = w; if (!d || this.act || d.asked >= 3) return; d.asked++; this.active(); this.stats.haggles++; w.player.play('ask', 0.7);
    const v = d.v; if (!d.offer) { if (rng.chance(0.66)) { d.offer = half(rng.range(1_500, 5_500)); w.emit('say', { v, cat: 'bribe' }); } else { this.rile(3); w.emit('say', { v, cat: 'refuse' }); } return; }
    if (v.under) { d.offer = Math.min(14_000, d.offer + 1_000); w.emit('say', { v, cat: 'under' }); return; }
    const r = rng.next();
    if (r < 0.54) { d.offer = Math.min(d.payer === 1 ? 9_000 : d.payer === 2 ? 30_000 : 14_000, half(d.offer * rng.range(1.3, 1.75)) + 500); w.emit('say', { v, cat: 'more' }); w.emit('sound', { id: 'money' }); }
    else if (r < 0.72) w.emit('say', { v, cat: 'nomore' });
    else if (r < 0.82) { w.emit('say', { v, cat: 'flee' }); w.cases.dismiss(v); this.rile(3); }
    else if (r < 0.9) { w.emit('say', { v, cat: 'calls' }); w.emit('sound', { id: 'ring' }); this.warm(5); this.trust(-2); }
    else if (r < 0.96) { w.emit('say', { v, cat: 'protest' }); this.rile(9); this.witnesses.rouse(16, 2); }
    else { d.filming = true; w.emit('say', { v, cat: 'reveal' }); w.emit('sound', { id: 'rec' }); }
  }
  private takeBribe(d: Deal) {
    if (!d.offer) { this.haggle(); return; } const v = d.v, amount = d.offer;
    this.begin('bribe', 0.95, v, amount, 0, () => { const r = this.engine.apply([this.w.tick, 'R', amount, d.payer]); this.paid(r.delta, v, false); this.warm(6 + amount / 2_500); this.rile(6.5); this.trust(-2.5); this.w.emit('say', { v, cat: 'bribed' }); this.lastSin = 'bribe'; });
  }
  private inventCase(d: Deal, size: 0 | 1 | 2 | number) {
    const v = d.v, amount = d.fakes[size as 0];
    this.begin('fake', [0.85, 1.15, 1.5][size], v, amount, size, () => { const r = this.engine.apply([this.w.tick, 'F', amount, size]); this.paid(r.delta, v, true); this.warm([7, 11, 17][size]); this.rile([10, 14, 21][size]); this.trust([-3, -4.5, -7][size]); this.w.stats.fakes++; this.w.emit('say', { v, cat: 'fakeAngry' }); this.lastSin = 'fake'; });
  }
  private paid(delta: number, v: Vehicle, stamp: boolean) { const w = this.w; w.emit('case', { delta, mult: this.engine.riskyMult(), charges: 1, boss: -1, streak: this.engine.risk, tier: false, fake: true }); w.emit('sound', { id: stamp ? 'stamp' : 'cash' }); w.player.play(stamp ? 'handover' : 'pocket', 0.9); w.cases.dismiss(v); this.active(); this.seen('firstScore'); }

  // ---------------------------------------------------------------- misdeeds
  begin(k: DirtyKind, len: number, v: Vehicle | null, amount: number, size: number, commit: () => void, abort?: () => void) {
    if (this.act || this.w.cases.act || !this.engine.moneyReady(this.w.tick + Math.round(len * 60))) return false;
    this.doing = k; this.act = { id: ++this.ids * 2 + 1, k, t: 0, len, v, amount, size, commit, abort }; const p = this.w.player;
    p.play({ bribe: 'take', fake: 'write', release: 'take', look: 'lookaway', sleep: 'sleep', baton: 'baton' }[k], len + 0.05); this.w.emit('sound', { id: { bribe: 'rustle', fake: 'pen', release: 'rustle', look: 'hum', sleep: 'snore', baton: 'swing' }[k] }); return true;
  }
  cancel() { const a = this.act; if (!a) return; this.act = null; const o = this.w.officer; o.act = ''; o.actT = 0; if (a.k === 'sleep') this.w.player.play('wake', 0.7); if (this.witnesses.evidence > 0.45) this.stats.closeCalls++; this.witnesses.wipe(); a.abort?.(); this.w.emit('beat', { id: 'cancel' }); }
  private stepAct(dt: number) {
    const a = this.act, w = this.w; if (!a) return; a.t += dt; const v = a.v, o = w.officer;
    if (v && a.k !== 'look' && a.k !== 'sleep') { if (!v.on || v.mode !== 'stopped') { this.cancel(); return; } if (o.mode === 'foot') { const h = Math.atan2(v.x - o.x, v.z - o.z); o.h += Math.atan2(Math.sin(h - o.h), Math.cos(h - o.h)) * 0.2; } }
    if (a.k !== 'baton' && a.t > 0.22 && (Math.hypot(w.input.mx, w.input.mz) > 0.55 || w.input.throttle > 0.6)) { this.cancel(); return; }
    if (a.t >= a.len) { this.act = null; const near = this.witnesses.evidence > 0.45; this.witnesses.wipe(); if (near) this.stats.closeCalls++; a.commit(); this.witnesses.gossip(); }
  }
  private baton() {
    const w = this.w, o = w.officer; if (o.mode !== 'foot' || this.act || w.cases.act || o.act === 'mount') return;
    if (!this.engine.hitReady(w.tick)) return;
    const front = (x: number, z: number, r: number) => { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); return d < r && (d < 1.4 || (dx * Math.sin(w.aim) + dz * Math.cos(w.aim)) / d > -0.2) ? d : 99; };
    const mob = this.crowd.list.filter((m) => m.pose !== 'dizzy' && front(m.x, m.z, 3.3) < 99); let ped: Ped | null = null, bd = 3;
    if (!mob.length) for (const p of w.peds.list) { if (p.kid || p.hit) continue; const d = front(p.x, p.z, 3); if (d < bd) { bd = d; ped = p; } }
    if (!mob.length && !ped) { w.player.play('baton', 0.5); w.emit('sound', { id: 'swing' }); w.emit('toast', { key: 'noOne', tone: 'info' }); return; }
    const p = ped as Ped | null; if (p) p.busy = true;
    this.begin('baton', 0.55, null, 0, 0, () => {
      const r = this.engine.hitReady(w.tick) ? this.engine.apply([w.tick, 'M', 0]) : null; if (r) w.emit('pop', { text: 'batonPay', delta: r.delta, tone: 'info' });
      if (p) { p.hit = true; p.busy = false; w.emit('beat', { id: 'bonk', x: p.x, z: p.z }); this.crowd.flee(p); }
      for (const m of mob.slice(0, 4)) { this.crowd.daze(m); w.emit('beat', { id: 'bonk', x: m.x, z: m.z }); }
      w.emit('sound', { id: 'boing' }); w.emit('say', { v: null, cat: 'bonked' }); this.warm(9); this.rile(mob.length ? 6 : 27); this.trust(-5); this.witnesses.rouse(18, 3); this.lastSin = 'baton'; this.active();
    }, () => { if (p) p.busy = false; });
  }

  // ---------------------------------------------------------------- endings
  /** The attempted reward is never paid; everything earned before stays. */
  caught(by: Witness) {
    const out: Record<Witness['kind'], Outcome> = { tv: 'caught_journalist', invest: 'caught_journalist', vlog: 'caught_vlogger', fb: 'caught_creator', short: 'caught_creator', food: 'caught_creator', civ: 'caught_civilian', shop: 'caught_civilian', under: 'caught_undercover', drone: 'caught_drone' };
    if (this.act) this.lastSin = this.act.k; else if (this.w.cases.act) this.lastSin = 'fake';
    this.caughtBy = { kind: by.kind, x: by.x, y: by.y, z: by.z, channel: by.channel }; this.end(out[by.kind]);
  }
  end(o: Outcome) { if (this.w.over) return; this.w.finish(o); }
  /** Called by World.finish: closes the ledger with the terminal event. */
  seal(o: Outcome) { this.act = null; this.close(); this.stats.idleMax = Math.max(this.stats.idleMax, this.idle); this.engine.apply([this.w.tick, 'Z', OUTCOMES.indexOf(o)]); }
  nearestActor(cast: Actor['cast']) { let b: Actor | null = null, d = 1e9; for (const a of this.actors.list) if (a.cast === cast && this.actors.dist(a) < d) { d = this.actors.dist(a); b = a; } return b; }
}
