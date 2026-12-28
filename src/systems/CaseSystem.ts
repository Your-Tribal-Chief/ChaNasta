import { FAKE_MAX, FAKE_MIN, FAKE_STEP, LIMITS, OFFENSES, maskToList } from '../../shared/rules';
import type { SurvivalEngine } from '../../shared/survival';
import { obbPush, wrap } from '../core/math';
import { PERSONA } from '../data/vehicles';
import type { Command, Vehicle } from '../game/types';
import type { World } from '../game/World';
import { HIDDEN } from '../world/TrafficSystem';
import { makeDocs, type DocSet } from './DocumentSystem';

export const FAKE_WRITE = 1.5, CASE_WRITE = 1.05, DOC_CHECK = 0.95;
interface Act { k: 'docs' | 'case' | 'fake'; t: number; len: number; v: Vehicle; charges: number }

/** Targeting, stopping, paperwork, legitimate cases and fake cases. */
export class CaseSystem {
  /** vehicle the stop signal would address */
  target: Vehicle | null = null;
  private lockT = 0;
  /** stopped vehicle within arm's reach; its options panel is open */
  focus: Vehicle | null = null;
  act: Act | null = null;
  docs: DocSet | null = null;
  phone: { v: Vehicle; t: number } | null = null;
  /** true while the player is holding the fake-case button (before it commits) */
  fakeHold = false;
  private lastCommit = -1e9;
  /** identifies the act a camera is filming, so footage can never be reused for another one */
  actId = 0; private serial = 0;
  constructor(private w: World) {}
  get locked() { return !!this.act || !!this.w.sv?.busy; }
  /** The span of time a camera has to capture. */
  get fakeWindow() { return this.act?.k === 'fake' || (this.act?.k === 'case' && (this.act.charges & ~this.act.v.off) !== 0) || (this.fakeHold && !!this.focus); }

  private edge(v: Vehicle) { const o = this.w.officer; return obbPush(o.x, o.z, v.x, v.z, v.spec.l / 2, v.spec.w / 2, v.h)[0]; }
  private reach(v: Vehicle) { const w = this.w; return w.officer.mode === 'foot' ? this.edge(v) < (w.sv ? 4.6 : 3) : this.edge(v) < 4.6 && Math.abs(w.bike.v) < 3.5 && w.bike.crash <= 0; }

  step(dt: number) {
    const w = this.w;
    this.lockT -= dt;
    this.pickTarget();
    // focus
    if (this.focus && (!this.focus.on || this.focus.mode !== 'stopped' || this.focus.done || !this.reach(this.focus))) { if (this.docs) this.endDocs(); this.focus = null; this.fakeHold = false; }
    if (!this.focus && !this.act) w.traffic.near(w.officer.x, w.officer.z, 16, (v) => {
      if (!this.focus && v.mode === 'stopped' && !v.done && (!v.role || (w.sv && (v.role === 'vip' || v.role === 'don' || v.role === 'racer'))) && this.reach(v) && (!w.sv || !w.sv.prompt && !w.sv.crime.held)) { if (v.crim >= 0) { w.sv!.crime.stopped(v); return; } this.focus = v; this.onFocus(v); }
    });
    // stopped drivers do not wait forever
    for (const v of w.traffic.list) if (v.on && v.mode === 'stopped' && v.role !== 'blocker') {
      if (w.sv?.modal && !v.done) { v.modeT -= dt; continue; } // nobody's patience runs out behind a dialog
      if (v.done) { v.away += dt; if (v.away > (w.sv ? 0.5 : 1.6)) w.traffic.release(v); continue; }
      if (v.crim >= 0) { if (v.modeT > 14 && !w.sv?.crime.held) { v.crim = -1; w.sv?.crime.vehicleGone(); w.traffic.release(v); v.done = true; } continue; }
      const far = this.edge(v) > 26;
      v.away = far ? v.away + dt : Math.max(0, v.away - dt);
      if (v.away > (w.sv ? 4 : 7) || v.modeT > (w.sv ? (this.focus === v ? 16 : 11) : 60)) { if (w.sv && v.away <= 4) { if (this.act?.v === v || w.sv.act?.v === v) continue; w.sv.trust(-1.5); v.done = true; } w.traffic.release(v); if (!v.docsSeen) w.addRep(-2); w.emit('say', { v, cat: 'leftAlone' }); }
    }
    if (this.docs && (this.docs.t -= dt) <= 0) this.endDocs();
    if (this.phone && ((this.phone.t -= dt) <= 0 || !this.phone.v.on || this.phone.v.done)) { this.phone = null; w.emit('phone', { on: false }); }
    const a = this.act;
    if (!a) return;
    a.t += dt;
    const o = w.officer;
    if (o.mode === 'foot') o.h = wrap(o.h + wrap(Math.atan2(a.v.x - o.x, a.v.z - o.z) - o.h) * 0.2);
    const bail = Math.hypot(w.input.mx, w.input.mz) > 0.6 || w.input.throttle > 0.6;
    if (!a.v.on || a.v.mode !== 'stopped' || (a.k === 'fake' && a.t > 0.25 && bail)) { this.cancel(); return; }
    if (a.t >= a.len) { this.act = null; if (a.k === 'docs') this.docsDone(a.v); else this.commit(a); }
  }

  private pickTarget() {
    const w = this.w, o = w.officer, foot = o.mode === 'foot', R = foot ? 26 : 22;
    const t = this.target;
    if (t && (!t.on || t.done || Math.hypot(t.x - o.x, t.z - o.z) > R + 14)) { this.target = null; this.lockT = 0; }
    if (this.focus) { this.target = this.focus; return; }
    if (w.chase.v && !foot) { this.target = w.chase.v; return; }
    if (this.lockT > 0 && this.target) return;
    let best: Vehicle | null = null, bs = 1e9;
    w.traffic.near(o.x, o.z, R, (v) => {
      if (v.done || v.role === 'news' || v.role === 'ambulance' || v.role === 'blocker' || v.role === 'vlogger' || v.role === 'runaway' || (w.sv && v.role === 'vip')) return;
      const dx = v.x - o.x, dz = v.z - o.z, d = Math.hypot(dx, dz);
      if (d > R) return;
      const c = (dx * Math.sin(w.aim) + dz * Math.cos(w.aim)) / (d || 1);
      if (c < 0.05 && d > 7) return;
      const s = d + (1 - c) * 14 - (v.ev & v.off ? 9 : 0) - (v.boss >= 0 ? 12 : 0) - (v === this.target ? (w.sv ? 9 : 4) : 0) - (v.mode === 'stopped' ? 6 : 0);
      if (s < bs) { bs = s; best = v; }
    });
    this.target = best;
  }
  select(id: number) { const v = this.w.traffic.list[id]; if (v?.on && !v.done) { this.target = v; this.lockT = 7; } }

  private onFocus(v: Vehicle) {
    const w = this.w;
    if (v.away === -2) return;
    if (w.sv) { w.sv.greet(v); if (v.under || v.role) return; }
    const p = (v.boss === 2 || v.role === 'vip' ? 1 : v.type === 'suv' ? 0.34 : v.type === 'sedan' || v.type === 'micro' ? 0.13 : 0.025) * w.phoneBias;
    if (!this.phone && (w.sv ? !w.sv.modal && w.sv.secs > 25 && w.sv.crowd.stage < 3 && !w.chase.v && !w.missions.active && !w.sv.crime.pursuing : w.stats.phones < 36) && v.caseN === 0 && w.rng.chance(p)) {
      v.caseN = 1;
      this.phone = { v, t: 8 }; w.stats.phones++;
      if (!(v.off & HIDDEN) && v.spec.docs && w.rng.chance(0.5)) w.traffic.offend(v, w.rng.pick(['LICENSE', 'FITNESS', 'DOCMISMATCH'] as const), false);
      w.emit('phone', { on: true }); w.emit('sound', { id: 'ring' });
    } else if (!w.sv) w.emit('say', { v, cat: v.off ? 'excuse' : 'innocent' });
  }

  command(c: Command) {
    const w = this.w, v = this.focus;
    switch (c.k) {
      case 'select': this.select(c.id); break;
      case 'stop': if (c.id !== undefined) this.select(c.id); this.stop(); break;
      case 'docs': if (v && !this.act && !this.docs) this.begin('docs', v, DOC_CHECK * this.pace(0.5), 0); break;
      case 'case': if (v && !this.act) { if (!(c.charges > 0)) { w.emit('toast', { key: 'noCharge', tone: 'info' }); break; } this.begin('case', v, (c.charges & ~v.off) ? FAKE_WRITE * (w.sv ? 0.8 : 1) : CASE_WRITE * this.pace(0.56), c.charges); } break;
      case 'fake': if (w.sv) { w.sv.command({ k: 'dirty', how: 'fake', size: 0 }); break; } if (v && !this.act) this.begin('fake', v, FAKE_WRITE, 0); break;
      case 'cancel': this.cancel(); break;
      case 'release': if (v && !this.act) this.letGo(v); break;
      case 'docpick': this.docPick(c.i); break;
      case 'phone': this.answer(c.i); break;
      default: break;
    }
  }
  /** Paperwork is brisk in survival, brisker still with a cup from the tong. */
  private pace(k: number) { const w = this.w; return w.sv ? k * (w.engine.until.tong > w.tick ? 0.5 : 1) : 1; }
  /** Close the desk and wave the driver off without judging anybody. */
  dismiss(v: Vehicle) { const w = this.w; v.done = true; v.away = 0; if (this.focus === v) this.focus = null; this.docs = null; this.target = null; if (this.phone?.v === v) { this.phone = null; w.emit('phone', { on: false }); } }
  private begin(k: Act['k'], v: Vehicle, len: number, charges: number) {
    const w = this.w;
    if (w.sv) { if (w.sv.act || (k !== 'docs' && !(w.engine as SurvivalEngine).moneyReady(w.tick + Math.round(len * 60)))) return; this.docs = null; this.actId = ++this.serial * 2; this.act = { k, t: 0, len, v, charges }; w.player.play(k === 'docs' ? 'check' : 'write', len); w.emit('sound', { id: k === 'docs' ? 'paper' : 'pen' }); w.sv.active(); return; }
    if (k !== 'docs' && (w.tick - this.lastCommit) + len * 60 < LIMITS.minCaseGapTicks) return;
    if (k !== 'docs' && w.engine.fakes >= LIMITS.maxFakes && (k === 'fake' || charges & ~v.off)) return;
    if (k !== 'docs' && w.engine.ledger.length > LIMITS.maxEvents - 60) return;
    this.docs = null;
    this.act = { k, t: 0, len, v, charges };
    w.player.play(k === 'docs' ? 'check' : 'write', len);
    w.emit('sound', { id: k === 'docs' ? 'paper' : 'pen' });
  }
  cancel() { if (this.act) { this.act = null; const o = this.w.officer; o.act = ''; o.actT = 0; } this.fakeHold = false; }

  private stop() {
    const w = this.w, v = this.target;
    if (this.act) return;
    if (w.officer.mode === 'foot') w.player.play('signal', 0.95);
    w.emit('sound', { id: 'whistleShort' });
    if (!v) { w.emit('toast', { key: 'noTarget', tone: 'info' }); return; }
    if (v.mode === 'stopped' || v.mode === 'pull') return;
    if (v.role === 'ambulance' || v.role === 'news' || (w.sv && (v.role === 'vip' || v.role === 'vlogger' || v.role === 'runaway' || v.crim >= 0 && v.mode !== 'flee'))) return;
    const d = Math.hypot(v.x - w.officer.x, v.z - w.officer.z);
    if (v.mode === 'flee') { if (d < 6 && v.sp < 1.5 && !w.chase.engaged) { w.chase.v = null; v.mode = 'pull'; v.modeT = 2; } return; }
    v.stopReqT = 1;
    if (v.mode === 'parked') { v.mode = 'stopped'; v.modeT = 0; v.away = 0; w.stats.stops++; return; }
    let p = PERSONA[v.per].flee * w.fleeBias + (50 - w.rep) / 260;
    if (!v.off) p *= 0.1;
    if (v.type === 'rickshaw' || v.type === 'fruit') p *= 0.15;
    if (v.role === 'racer') p = 0.45;
    if (v.boss >= 0) p = 1;
    w.stats.stops++;
    if (!w.chase.v && w.rng.chance(p)) w.chase.begin(v);
    else { v.mode = 'pull'; v.modeT = 0; v.hold = 0; v.footT = 0; v.away = 0; if (w.sv) { w.sv.active(); const k = w.sv.director.kerb(); if (k && k.seg.road === v.seg.road && k.seg.dir === v.seg.dir && k.s > v.s + 2 + (v.sp * v.sp) / 8) v.curb = k.s; } w.emit('say', { v, cat: 'stopping' }); }
  }

  private letGo(v: Vehicle) {
    const w = this.w, guilty = (v.ev & v.off) !== 0;
    if (guilty) { w.addRep(-3); w.emit('say', { v, cat: 'thanksGuilty' }); w.emit('toast', { key: 'releasedGuilty', tone: 'warn' }); }
    else if (v.docsSeen) { w.addRep(3); w.sv?.good(1, 2, 1.6); w.engine.bonus(w.tick, 'release'); w.stats.released++; w.emit('say', { v, cat: 'thanks' }); w.emit('toast', { key: 'releasedInnocent', tone: 'good' }); }
    else { w.addRep(-1); w.emit('say', { v, cat: 'thanks' }); }
    if (guilty) w.sv?.trust(-2);
    v.done = true; w.player.play('wave', 0.8);
    w.traffic.release(v); this.focus = null; this.docs = null;
    if (this.phone?.v === v) { this.phone = null; w.emit('phone', { on: false }); }
  }

  // ---------------------------------------------------------------- papers
  private docsDone(v: Vehicle) {
    const w = this.w;
    if (!v.docsSeen && !this.phone && v.spec.docs && !v.under && (w.sv ? !w.sv.modal && w.sv.secs > 25 && w.sv.crowd.stage < 3 && !w.chase.v && !w.missions.active && !w.sv.crime.pursuing : w.engine.bonuses[0] < 88) && w.rng.chance(w.sv ? 0.13 : 0.18)) {
      this.docs = makeDocs(v, w.rng, w.today); w.emit('docs', { on: true }); w.emit('sound', { id: 'paper' });
      return;
    }
    this.reveal(v);
  }
  private reveal(v: Vehicle) {
    const w = this.w, fresh = v.off & ~v.ev;
    v.docsSeen = true; v.ev |= v.off; // the control room confirms anything the officer missed
    w.emit('sound', { id: fresh ? 'alert' : 'ok' });
    w.emit('toast', fresh ? { key: 'docsFound', tone: 'warn', a: maskToList(fresh).map((i) => OFFENSES[i].id).join(',') } : { key: v.off ? 'docsSame' : 'docsClean', tone: v.off ? 'info' : 'good' });
    if (!v.off) w.emit('say', { v, cat: 'innocent' });
  }
  private endDocs() { this.docs = null; this.w.emit('docs', { on: false }); }
  private docPick(i: number) {
    const w = this.w, d = this.docs, v = this.focus;
    if (!d || !v) return;
    const right = i === d.issue || (i === 5 && d.issue < 0);
    this.endDocs();
    if (right) {
      w.stats.docsRight++;
      const r = w.engine.bonus(w.tick, 'doc');
      w.sv?.good(2, 2, 4);
      if (r) w.emit('pop', { text: 'docRight', delta: r.delta, tone: 'good' });
      this.reveal(v);
    } else {
      const r = w.engine.penalty(w.tick, 'wrongdoc');
      w.stats.docsWrong++; w.addRep(-1); v.docsSeen = true;
      w.emit('pop', { text: 'docWrong', delta: r.delta, tone: 'bad' }); w.emit('sound', { id: 'fail' }); w.emit('say', { v, cat: 'docWrong' });
    }
  }

  // ---------------------------------------------------------------- phone
  private defied: Vehicle | null = null;
  private answer(i: 0 | 1 | 2) {
    const w = this.w, p = this.phone;
    if (!p) return;
    this.phone = null; w.emit('phone', { on: false });
    if (i === 0) { this.defied = p.v; w.emit('toast', { key: 'phoneDefy', tone: 'good' }); w.emit('say', { v: p.v, cat: 'phoneDefied' }); }
    else if (i === 1) { if (this.focus === p.v) this.letGo(p.v); }
    else if (this.focus === p.v) { this.docs = null; w.player.play('check', 0.6); this.reveal(p.v); }
  }

  // ---------------------------------------------------------------- the decision itself
  private commit(a: Act) {
    const w = this.w, v = a.v, tick = w.tick;
    const bogus = a.k === 'fake' ? 1 : maskToList(a.charges & ~v.off).length;
    // A recorded fake is settled first and in the same tick, so a run can only ever end once.
    if (bogus && !w.sv && w.press.captured()) { w.stats.fakes++; w.finish('caught'); return; }
    this.lastCommit = tick;
    if (a.k === 'fake') {
      const amt = w.rng.int(FAKE_MIN / FAKE_STEP, FAKE_MAX / FAKE_STEP) * FAKE_STEP;
      const r = w.engine.apply([tick, 'F', amt]);
      w.suspect(22); w.addRep(-7); w.stats.fakes++;
      w.emit('case', { delta: r.delta, mult: r.mult, charges: 1, boss: -1, streak: w.engine.streak, tier: false, fake: true });
      w.emit('say', { v, cat: 'fakeAngry' });
    } else {
      const real = a.charges & v.off;
      if (w.sv && v.role === 'vip' && !bogus) { const r = w.sv.vip.settle(v); if (r) { w.stats.legit++; w.emit('case', { delta: r.delta, mult: 1, charges: 1, boss: -1, streak: w.engine.streak, tier: r.tier, fake: false }); w.emit('say', { v, cat: 'fined' }); w.player.play('handover', 0.8); } }
      else if (bogus) {
        const r = w.engine.apply([tick, 'X', real, w.sv ? firstBits(a.charges & ~v.off, 3) : bogus]);
        if (w.sv) { w.sv.warm(10); w.sv.rile(7); w.sv.trust(-4); w.sv.lastSin = 'fake'; w.sv.witnesses.gossip(); }
        w.suspect(15); w.addRep(-5); w.stats.fakes++;
        w.emit('case', { delta: r.delta, mult: 1, charges: maskToList(real).length, boss: -1, streak: 0, tier: false, fake: true });
        if (r.broke || r.shielded) w.emit('streakBreak', { shielded: r.shielded });
        w.emit('toast', { key: 'badCharge', tone: 'bad' }); w.emit('say', { v, cat: 'fakeAngry' });
      } else {
        const r = w.engine.apply([tick, 'C', real, w.sv && !(w.engine as SurvivalEngine).bossReady(tick) ? -1 : v.boss]);
        if (w.sv) { w.sv.good(2.6, 1.6, 3.6 + maskToList(real).length * 0.7 + (v.boss >= 0 ? 8 : 0)); w.sv.seen('firstScore'); w.sv.chaos.booked(v); }
        w.addRep(2); w.stats.legit++;
        for (const i of maskToList(real)) w.stats.byOffense[i]++;
        if (v.boss >= 0) { w.stats.bosses.push(v.boss); w.emit('boss', { i: v.boss, phase: 'caught' }); }
        w.emit('case', { delta: r.delta, mult: r.mult, charges: maskToList(real).length, boss: v.boss, streak: w.engine.streak, tier: r.tier, fake: false });
        w.emit('say', { v, cat: 'fined' });
        if (this.defied === v) { const b = w.engine.bonus(tick, 'phone'); if (b) { w.addRep(4); w.emit('pop', { text: 'phoneBonus', delta: b.delta, tone: 'gold' }); } }
        if (w.engine.streak && w.engine.streak % 5 === 0) w.player.play('celebrate', 1.1); else w.player.play('handover', 0.8);
      }
    }
    if (bogus) w.player.play('handover', 0.8);
    w.emit('sound', { id: 'stamp' });
    v.done = true; v.away = 0; this.focus = null; this.fakeHold = false; this.defied = null; this.target = null;
    if (this.phone?.v === v) { this.phone = null; w.emit('phone', { on: false }); }
  }
}

/** At most `n` of the set bits, lowest first. */
const firstBits = (m: number, n: number) => { let out = 0; for (let i = 0; i < 31 && n > 0; i++) if (m & (1 << i)) { out |= 1 << i; n--; } return out; };
