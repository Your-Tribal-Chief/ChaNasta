import { BOSSES, DUTY_TICKS, LEGACY_POWERS, OFFENSES, POWERS, TICK_RATE, isSurvival, type MapId, type Mode, type Power, type Shift } from '../../shared/rules';
import { ScoreEngine } from '../../shared/scoring';
import { SurvivalEngine, type Outcome } from '../../shared/survival';
import { approach, clamp, Rng } from '../core/math';
import { Emitter } from '../core/Emitter';
import { mapById, type MapDef } from '../data/maps';
import type { VType } from '../data/vehicles';
import { Survival } from '../survival/Survival';
import { BossSystem } from '../systems/BossSystem';
import { CaseSystem } from '../systems/CaseSystem';
import { ChaseSystem } from '../systems/ChaseSystem';
import { EventSystem, type Obstacle } from '../systems/EventSystem';
import { JournalistSystem } from '../systems/JournalistSystem';
import { MissionSystem } from '../systems/MissionSystem';
import { PlayerSystem } from '../systems/PlayerSystem';
import { CityLayout } from '../world/CityLayout';
import { PedSystem } from '../world/PedSystem';
import { RoadNetwork } from '../world/RoadNetwork';
import { SignalSystem } from '../world/SignalSystem';
import { TrafficSystem } from '../world/TrafficSystem';
import { minuteOfDay } from './DutyClock';
import { emptyInput, type Command, type GameEvents, type GameOver, type Vehicle } from './types';

export interface DutyConfig { mode: Mode; map: MapId; shift: Shift; seed: number; attract?: boolean; today?: { year: number; month: number } }

const cache = new Map<string, { net: RoadNetwork; city: CityLayout }>();
/** Road graph and layout are immutable, so replays reuse them instead of rebuilding. */
export function mapParts(def: MapDef) {
  let c = cache.get(def.id);
  if (!c) { const net = new RoadNetwork(def); cache.set(def.id, (c = { net, city: new CityLayout(net, def) })); }
  return c;
}

/**
 * The complete, renderer-free game simulation. Advances in fixed 1/60 s ticks.
 * Legacy duties end in exactly two ways, 'duty' and 'caught'. Survival runs have no clock and end only through
 * one of the outcomes in shared/survival.ts. Either way `finish` is the single exit.
 */
export class World extends Emitter<GameEvents> {
  readonly def: MapDef; readonly net: RoadNetwork; readonly city: CityLayout;
  readonly rng: Rng; readonly mode: Mode; readonly shift: Shift;
  readonly engine: ScoreEngine;
  /** everything that exists only in the survival season; null in a legacy duty */
  readonly sv: Survival | null;
  readonly signals: SignalSystem; readonly traffic: TrafficSystem; readonly peds: PedSystem; readonly player: PlayerSystem;
  readonly chase: ChaseSystem; readonly cases: CaseSystem; readonly press: JournalistSystem; readonly missions: MissionSystem; readonly bosses: BossSystem; readonly events: EventSystem;
  tick = 0;
  over: GameOver | null = null;
  overAt = 0;
  readonly input = emptyInput();
  /** direction the player is looking, used for targeting */
  aim = 0;
  rep = 60; suspicion = 0;
  rain = 0; rainTo = 0; fog = 0; fogTo = 0; power = true; live = 0;
  readonly obstacles: Obstacle[] = [];
  herd: { shoo: () => void; x: () => number; z: () => number } | null = null;
  breakdown: Vehicle | null = null; breakdownPush = 0;
  schoolAt: { x: number; z: number } | null = null;
  baseDensity = 1; parkBias = 1; fleeBias = 1; phoneBias = 1; wrongBias = 1;
  readonly typeWeights: Partial<Record<VType, number>>;
  readonly today: { year: number; month: number };
  readonly stats = { stops: 0, legit: 0, fakes: 0, phones: 0, press: 0, released: 0, docsRight: 0, docsWrong: 0, crashes: 0, bosses: [] as number[], byOffense: OFFENSES.map(() => 0) };
  private queue: Command[] = [];
  private trafficCd = 0;
  private sirenT = 0;

  constructor(readonly cfg: DutyConfig) {
    super();
    this.mode = cfg.mode; this.shift = cfg.shift; const survival = isSurvival(cfg.mode) && !cfg.attract; this.engine = survival ? new SurvivalEngine() : new ScoreEngine();
    this.def = mapById(cfg.map);
    const p = mapParts(this.def); this.net = p.net; this.city = p.city;
    this.rng = new Rng(cfg.seed);
    this.today = cfg.today ?? { year: 2027, month: 1 };
    this.typeWeights = { ...this.def.weights };
    const night = cfg.shift === 'night';
    if (night) { this.baseDensity = 0.78; for (const k of ['truck', 'coach', 'van'] as const) this.typeWeights[k] = (this.typeWeights[k] ?? 0) * 2 + 1; }
    if (cfg.mode === 'highway') { this.fleeBias = 2.2; this.baseDensity *= 0.85; this.typeWeights.rickshaw = 1; this.typeWeights.fruit = 0; }
    if (cfg.mode === 'vip') { this.phoneBias = 2.6; this.typeWeights.suv = (this.typeWeights.suv ?? 0) * 2.4 + 3; }
    if (cfg.mode === 'eid') { this.baseDensity *= 1.24; }
    this.signals = new SignalSystem(this.net);
    this.traffic = new TrafficSystem(this);
    this.traffic.density = this.baseDensity;
    if (cfg.mode === 'eid') this.traffic.overloadBias = 3;
    this.peds = new PedSystem(this);
    this.player = new PlayerSystem(this);
    this.chase = new ChaseSystem(this); this.cases = new CaseSystem(this); this.press = new JournalistSystem(this); this.missions = new MissionSystem(this); this.bosses = new BossSystem(this); this.events = new EventSystem(this);
    this.sv = survival ? new Survival(this) : null;
    if (this.sv) { this.traffic.sin = 1.55; this.fleeBias *= 0.7; if (this.sv.director.f.fast > 1) { this.typeWeights.sedan = (this.typeWeights.sedan ?? 1) * 1.4; this.typeWeights.moto = (this.typeWeights.moto ?? 1) * 1.4; } }
    this.engine.onExpire = (shielded) => this.emit('streakBreak', { shielded });
    this.aim = this.officer.h;
    this.traffic.populate();
    if (cfg.mode === 'highway') { this.player.officer.x = this.bike.x; this.player.officer.z = this.bike.z; const [x, z, h] = this.net.safeSpot(this.bike.x, this.bike.z, this.bike.h); Object.assign(this.bike, { x, z, h, px: x, pz: z, ph: h, vh: h }); Object.assign(this.officer, { x, z, h, px: x, pz: z, ph: h, mode: 'bike' }); }
  }
  get officer() { return this.player.officer; }
  get bike() { return this.player.bike; }
  get hour() { return minuteOfDay(this.shift, this.tick) / 60; }

  send(c: Command) { if (!this.over) this.queue.push(c); }

  step() {
    if (this.over) { this.overAt++; return; }
    const dt = 1 / TICK_RATE;
    this.tick++;
    this.engine.advance(this.tick);
    this.rain = approach(this.rain, this.rainTo, dt * 0.35); this.fog = approach(this.fog, this.fogTo, dt * 0.25);
    if (this.sv) { this.suspicion = this.sv.heat; this.rep = 100 - this.sv.anger; } else this.suspicion = Math.max(0, this.suspicion - dt * 0.22);
    if (this.live > 0) this.live -= dt;
    this.trafficCd -= dt;
    this.signals.step(dt);
    this.player.step(dt, this.input);
    this.traffic.step(dt);
    if (!this.cfg.attract) {
      for (const c of this.queue) this.run(c);
      this.queue.length = 0;
      this.siren(dt);
      this.peds.step(dt);
      this.press.step(dt);   // cameras update before the case commits…
      this.chase.step(dt);
      this.cases.step(dt);   // …so a verdict always uses this tick's footage
      this.missions.step(dt);
      this.bosses.step(dt);
      this.events.step(dt);
      this.sv?.step(dt);
    } else this.peds.step(dt);
    if (!this.over && !this.sv && this.tick >= DUTY_TICKS && !this.cfg.attract) this.finish('duty');
  }

  /** Single exit point; the first caller wins and nothing can score afterwards. */
  finish(why: GameOver) {
    if (this.over) return;
    this.over = why;
    this.chase.finish(); this.queue.length = 0;
    if (this.sv) this.sv.seal(why as Outcome);
    this.player.play(why === 'duty' ? 'celebrate' : why === 'suspended' ? 'suspended' : why === 'crowd_capture' ? 'mobbed' : 'shame', 60);
    this.emit('over', { why });
  }
  /** Score that may be ranked. Legacy duties are disqualified by a recorded fake; a survival run keeps everything earned before the end. */
  get eligibleScore() { return this.over === 'caught' ? 0 : this.engine.score; }

  private run(c: Command) {
    if (this.sv && this.sv.act && c.k !== 'cancel' && c.k !== 'baton') return;
    switch (c.k) {
      case 'dirty': case 'haggle': case 'choose': case 'baton': case 'pursue': this.sv?.command(c); break;
      case 'cancel': this.sv?.cancel(); this.cases.command(c); break;
      case 'whistle': this.whistle(); break;
      case 'mount': this.player.toggle(); break;
      case 'siren': if (this.officer.mode === 'bike') this.bike.siren = !this.bike.siren; break;
      case 'gate': this.missions.tryGate(); break;
      case 'power': this.drink(c.p); break;
      default: this.cases.command(c);
    }
  }

  private whistle() {
    const o = this.officer;
    if (this.sv) { this.sv.crime.whistled(); if (this.cases.target && !this.cases.focus) this.cases.command({ k: 'stop' }); }
    if (o.mode === 'foot' && !this.cases.locked) this.player.play('whistle', 0.7);
    this.emit('sound', { id: 'whistle' });
    if (this.herd && Math.hypot(this.herd.x() - o.x, this.herd.z() - o.z) < 26) this.herd.shoo();
    this.traffic.near(o.x, o.z, 12, (v) => { if (v.mode === 'drive' && Math.hypot(v.x - o.x, v.z - o.z) < 12) v.sp *= 0.75; });
    if (this.missions.active) { const n = this.traffic.yieldAround(o.x, o.z, 30, 7); if (n) this.emit('toast', { key: 'laneClearing', tone: 'good' }); }
    const n = this.net.nodes.find((k) => !k.gate && !k.ring && k.apps.length > 1 && Math.hypot(k.x - o.x, k.z - o.z) < k.r + 9);
    if (!n) return;
    const amb = this.missions.amb;
    const app = amb && !amb.seg.conn && amb.seg.to === n.i && amb.dir > 0 ? amb.seg.app : this.signals.facing(n.i, this.aim);
    let waiting = 0;
    for (const l of n.apps[app].lanes) for (const v of this.traffic.bySeg[l.i]) if (v.sp < 1 && l.len - v.s < 45) waiting++;
    this.signals.hold(n.i, app, 8);
    this.emit('toast', { key: 'manualSignal', tone: 'info' });
    if (waiting >= (this.sv ? (this.signals.failed ? 2 : 3) : 4) && this.trafficCd <= 0) this.clearedTraffic();
    if (this.schoolAt && Math.hypot(this.schoolAt.x - o.x, this.schoolAt.z - o.z) < 30) this.addRep(1);
  }
  clearedTraffic() {
    this.trafficCd = this.sv ? 11 : 22;
    const r = this.engine.bonus(this.tick, 'traffic');
    this.addRep(3); this.sv?.good(3, 4, 5);
    if (r) this.emit('pop', { text: 'trafficBonus', delta: r.delta, tone: 'good' });
  }
  private siren(dt: number) {
    const b = this.bike;
    if (!b.siren || this.officer.mode !== 'bike') return;
    if ((this.sirenT -= dt) <= 0) { this.sirenT = 0.5; this.traffic.yieldAround(b.x, b.z, 24, 1.6, b.h); }
  }
  private drink(p: Power) {
    const i = POWERS.indexOf(p); if (i < 0 || (!this.sv && i >= LEGACY_POWERS) || !this.engine.canPower()) return;
    this.engine.power(this.tick, p);
    if (p === 'biscuit' || p === 'ada') this.officer.stamina = 100;
    if (p === 'lebu') this.chase.extend();
    if (!this.cases.locked && this.officer.mode === 'foot') this.player.play(['rong', 'dudh', 'malai', 'lebu', 'ada', 'chini', 'tong'].includes(p) ? 'drink' : 'eat', 1.2);
    this.emit('power', { p });
    this.sv?.active();
    this.emit('sound', { id: p === 'rong' || p === 'dudh' || p === 'malai' || p === 'ada' || p === 'chini' || p === 'tong' ? 'pour' : p === 'lebu' ? 'sip' : 'crunch' });
  }

  private gl = { road: 0, s: 0, d: 0, node: 0, over: 0, med: false };
  /** Height of the street surface: footpaths and medians are raised, junctions are flat. */
  groundY(x: number, z: number) {
    const l = this.net.locate(x, z, this.gl), r = this.net.roads[l.road];
    if (l.node >= 0 || l.s < r.s0 || l.s > r.s1) return 0.03;
    return l.d > r.hl || l.d < -r.hr ? 0.16 : l.med && Math.abs(l.d) < 0.7 ? 0.34 : 0.03;
  }
  addRep(d: number) { if (this.sv) { this.sv.rile(-d * 0.9); this.sv.trust(d * 0.35); return; } this.rep = clamp(this.rep + d * (this.live > 0 ? 2 : 1), 0, 100); }
  suspect(d: number) { if (this.sv) { this.sv.warm(d * 0.5); return; } this.suspicion = clamp(this.suspicion + d * (this.live > 0 ? 1.6 : 1), 0, 100); }
  clearObstacles(set: Obstacle[]) { for (const o of set) { const i = this.obstacles.indexOf(o); if (i >= 0) this.obstacles.splice(i, 1); } }
  onVehicleMoved(_v: Vehicle) { /* hook for tests */ }
  onVehicleGone(_v: Vehicle) { /* systems compare generation numbers */ }
  onStopped(v: Vehicle) { if (v.stopReqT) this.emit('sound', { id: 'brake', x: v.x, z: v.z }); }
  bossReward(i: number) { return BOSSES[i].reward; }
}
