import { describe, expect, it } from 'vitest';
import { MAP_IDS, MODES, POWERS, bit, isSurvival, sec, type MapId, type Mode } from '../../shared/rules';
import type { LedgerEvent } from '../../shared/scoring';
import { CRIMES, OUTCOMES, SurvivalEngine, VIPS, replaySurvival } from '../../shared/survival';
import { packChallenge, unpackChallenge } from '../../shared/schemas';
import { RECORDED, VOICES, clipUrl, draw } from '../../src/data/voices';
import { CHAOS_TEXT, S } from '../../src/data/survivalText';
import { hasText } from '../../src/data/localization';
import type { Vehicle } from '../../src/game/types';
import { World } from '../../src/game/World';
import { CHAOS, type ChaosId } from '../../src/survival/Chaos';
import type { WitnessKind } from '../../src/survival/Witnesses';
import { WITNESS } from '../../src/survival/Witnesses';
import { STRATEGIES, SurvivalBot } from '../helpers/survivalBot';
import { log, quiet, run, stopped } from '../helpers/scene';
import { existsSync, statSync } from 'node:fs';

const sv = (o: Partial<{ mode: Mode; map: MapId; seed: number; shift: 'day' | 'night' }> = {}) => new World({ mode: 'survival', map: 'mirpurroad', shift: 'day', seed: 11, ...o });
/** A quiet street with no director, so that one scenario can be looked at on its own. */
const stage = (w = sv()) => { quiet(w); w.sv!.director.step = () => {}; w.bosses.step = () => {}; w.peds.list.length = 0; return w; };
const cash = (w: World) => { const v = stopped(w); Object.assign(w.sv!.deal!, { offer: 3_000, payer: 1 }); return v; };
/** A standing camera a few metres away, already pointed at the officer. */
const lens = (w: World, kind: WitnessKind = 'short', d = 8, rec = true) => { const o = w.officer, a = w.sv!.actors.add('short', o.x + d, o.z, { ghost: true }), n = w.sv!.witnesses.add(kind, { a }); n.st = rec ? 'record' : 'idle'; n.rec = rec; n.cool = 99; n.t = 0; n.yaw = Math.atan2(o.x - a.x, o.z - a.z); w.sv!.witnesses.step = w.sv!.witnesses.step.bind(w.sv!.witnesses); return n; };
const E = (...ev: LedgerEvent[]) => { const e = new SurvivalEngine(); for (const x of ev) e.apply(x); return e; };

describe('two wallets, one score', () => {
  it('base money lands in one wallet and multipliers in bonuses, never twice', () => {
    const e = E([sec(1), 'C', bit('HELMET'), -1], [sec(2), 'R', 3_000, 0], [sec(3), 'F', 8_000, 1], [sec(4), 'A', 2], [sec(8), 'V', 0]); expect(e.gov).toBe(1_000 + 10_000 + 30_000); expect(e.bank).toBe(11_000); expect(e.extra).toBe(e.score - e.gov - e.bank); expect(e.score).toBe(e.gov + e.bank + e.extra); expect(e.extra).toBeGreaterThan(0);
  });
  it('the ledger alone reproduces the score', () => { const w = sv({ seed: 5 }), b = new SurvivalBot(w, 'mixed'); while (!w.over && w.tick < sec(120)) { b.act(); w.step(); } const e = w.engine as SurvivalEngine, r = replaySurvival([...e.ledger]); expect([r.score, r.gov, r.bank, r.extra]).toEqual([e.score, e.gov, e.bank, e.extra]); }, 30_000);
  it('refuses invented or impossible entries', () => { for (const bad of [[[sec(1), 'F', 7_777, 0]], [[sec(1), 'F', 50_000, 2]], [[sec(1), 'R', 90_000, 0]], [[sec(1), 'A', 99]], [[sec(1), 'V', 7]], [[sec(1), 'P', 4]], [[sec(1), 'L', 100_000, 0]], [[60, 'R', 3_000, 0], [62, 'R', 3_000, 0]], [[60, 'A', 0], [90, 'A', 0]], [[60, 'V', 2], [200, 'V', 2]], [[60, 'S', 500]], [[60, 'Z', 0], [90, 'R', 3_000, 0]], [[60, 'W', 0], [120, 'W', 0]]] as LedgerEvent[][]) expect(() => replaySurvival(bad), JSON.stringify(bad)).toThrow(); });
  it('listed rewards match the brief', () => { expect(CRIMES.map((c) => [c.arrest, c.bribe])).toContainEqual([50_000, 100_000]); expect(VIPS.map((v) => v.gov + v.bank)).toEqual([30_000, 20_000, 50_000, 15_000]); });
  it('five new snacks work, and the shield saves a streak once', () => { const e = new SurvivalEngine(); let t = 60; for (const p of ['ada', 'chini', 'tong', 'somucha', 'freebis'] as const) { e.advance(t); e.tea = 100; e.apply([t, 'P', POWERS.indexOf(p)]); t += sec(9); } expect(e.shield).toBe(true); e.apply([t, 'C', bit('HELMET'), -1]); expect(e.apply([t + 30, 'K', 0]).shielded).toBe(true); expect(e.streak).toBe(1); });
});

describe('endless survival', () => {
  it('is the default mode, has no clock, and the old modes still end at eight minutes', () => { expect(MODES[0]).toBe('survival'); const w = stage(); w.sv!.trust(99); w.tick = sec(481); w.sv!.job = 100; run(w, 2); expect(w.over).toBeNull(); expect(MODES.filter((m) => !isSurvival(m))).toEqual(['classic', 'endless']); });
  it('the first car is already waiting and offers a decision at once, on every map', () => { for (const map of MAP_IDS) { const w = sv({ map, seed: 21 }); run(w, 2); expect(w.sv!.stats.firstTarget, map).toBeGreaterThanOrEqual(0); expect(w.sv!.stats.firstTarget, map).toBeLessThan(5); expect(w.cases.focus ?? w.traffic.list.find((v) => v.on && v.mode === 'stopped'), map).toBeTruthy(); } });
  it('doing nothing costs the job, with warnings first', () => { const w = sv({ seed: 3 }), said = log(w, 'say'), t = log(w, 'toast'); while (!w.over && w.tick < sec(200)) w.step(); expect(w.over).toBe('suspended'); expect(w.tick).toBeGreaterThan(sec(35)); expect(said.some((s) => s.cat === 'chief')).toBe(true); expect(t.some((x) => x.key === 'idle')).toBe(true); });
});

describe('being caught', () => {
  it('a filmed bribe ends the run, keeps earlier money and cancels that one reward', () => {
    const w = stage(); w.engine.apply([w.tick, 'C', bit('REDLIGHT'), -1]); const before = w.engine.score, over = log(w, 'over'); cash(w); lens(w); w.send({ k: 'dirty', how: 'bribe' }); run(w, 2.5);
    expect(w.over).toBe('caught_creator'); expect(over).toEqual([{ why: 'caught_creator' }]); expect(w.engine.score).toBe(before); expect(w.eligibleScore).toBe(before); expect((w.engine as SurvivalEngine).bribes).toBe(0); const L = w.engine.ledger; expect(L[L.length - 1]).toEqual([w.tick, 'Z', OUTCOMES.indexOf('caught_creator')]); const n = L.length; run(w, 1); expect(L.length).toBe(n);
  });
  it('the same bribe with nobody watching pays', () => { const w = stage(); cash(w); w.send({ k: 'dirty', how: 'bribe' }); run(w, 1.4); expect(w.over).toBeNull(); expect((w.engine as SurvivalEngine).bank).toBe(3_000); });
  it('every kind of witness maps to its own ending', () => { const want: Record<WitnessKind, string> = { tv: 'caught_journalist', invest: 'caught_journalist', vlog: 'caught_vlogger', fb: 'caught_creator', short: 'caught_creator', food: 'caught_creator', civ: 'caught_civilian', shop: 'caught_civilian', under: 'caught_undercover', drone: 'caught_drone' }; for (const k of Object.keys(WITNESS) as WitnessKind[]) { const w = stage(); const n = lens(w, k); w.sv!.caught(n); expect(w.over, k).toBe(want[k]); } });
  it('letting go in time escapes the lens; footage never carries over to the next deal', () => {
    const w = stage(); cash(w); const n = lens(w); w.send({ k: 'dirty', how: 'bribe' }); run(w, 0.55); expect(w.sv!.witnesses.evidence).toBeGreaterThan(0.3); w.send({ k: 'cancel' }); run(w, 0.1); expect(w.sv!.act).toBeNull(); expect(w.over).toBeNull(); expect(n.film).toBe(0); w.send({ k: 'dirty', how: 'bribe' }); run(w, 0.4); expect(w.over).toBeNull(); expect(w.sv!.witnesses.evidence).toBeLessThan(0.8);
  });
  it('an honest case in front of a camera is always safe', () => { const w = stage(), v = stopped(w, ['HELMET']); lens(w); w.send({ k: 'case', charges: v.off }); run(w, 3); expect(w.over).toBeNull(); expect((w.engine as SurvivalEngine).gov).toBe(1_000); });
  it('a wall or a bus hides the deal', () => { const w = stage(); cash(w); const n = lens(w, 'fb', 12), o = w.officer, b = w.traffic.spawn(w.cases.focus!.seg, 4, { type: 'bus', clean: true })!; b.role = 'blocker'; const st = w.traffic.step.bind(w.traffic), put = () => { b.mode = 'stopped'; b.x = (o.x + n.x) / 2; b.z = (o.z + n.z) / 2; b.h = 0; }; w.traffic.step = (d) => { st(d); put(); }; put(); run(w, 0.2); w.send({ k: 'dirty', how: 'bribe' }); run(w, 1.4); expect(w.over).toBeNull(); expect((w.engine as SurvivalEngine).bribes).toBe(1); });
  it('crashes, lost chases, wrong papers, stolen bikes and empty stamina never end a run', () => { const w = stage(); w.sv!.job = 100; w.officer.stamina = 0; w.engine.penalty(w.tick, 'crash'); w.engine.penalty(w.tick, 'wrongdoc'); w.sv!.crime.vehicleGone(); run(w, 2); expect(w.over).toBeNull(); });
  it('a run can only end once', () => { const w = stage(), over = log(w, 'over'); w.sv!.end('suspended'); w.sv!.end('crowd_capture'); w.finish('caught_drone'); run(w, 1); expect(over).toHaveLength(1); expect(w.over).toBe('suspended'); });
});

describe('heat, anger and the crowd', () => {
  it('dirty money warms the street, honest work cools it', () => { const w = stage(); cash(w); w.send({ k: 'dirty', how: 'fake', size: 2 }); run(w, 2); const h = w.sv!.heat; expect(h).toBeGreaterThan(10); const v = stopped(w, ['HELMET', 'PHONE']); w.send({ k: 'case', charges: v.off }); run(w, 1); expect(w.sv!.heat).toBeLessThan(h); });
  it('cameras gather as the heat rises', () => { const n = (heat: number) => { let c = 0; for (const seed of [1, 2, 3]) { const w = sv({ seed, map: 'farmgate' }); for (let i = 0; i < sec(40) && !w.over; i++) { w.sv!.heat = heat; w.sv!.job = 100; w.step(); } c += w.sv!.witnesses.count(48); } return c; }; expect(n(95)).toBeGreaterThan(n(0) * 1.4); });
  it('a furious crowd chases, and surrounding a standing officer ends the run', () => { const w = stage(sv({ map: 'gulistan' })); w.sv!.job = 100; for (let i = 0; i < sec(40) && !w.over; i++) { w.sv!.anger = 100; w.sv!.job = 100; w.step(); } expect(w.over).toBe('crowd_capture'); });
  it('riding away shakes the crowd off and pays', () => { const w = stage(sv({ map: 'uttara' })), s = w.sv!; s.anger = 100; for (let i = 0; i < sec(9) && !s.crowd.chasing; i++) { s.anger = 100; w.step(); } expect(s.crowd.chasing).toBe(true); const o = w.officer; o.x += 200; o.px = o.x; for (let i = 0; i < sec(8) && s.crowd.chasing; i++) w.step(); expect(s.crowd.chasing).toBe(false); expect(s.stats.crowdEscapes).toBe(1); expect(w.over).toBeNull(); });
  it('the baton never targets a child', () => { const w = quiet(sv({ map: 'gulistan' })), o = w.officer; w.sv!.director.step = () => {}; run(w, 0.1); w.peds.list.length = Math.min(1, w.peds.list.length); const p = w.peds.list[0]; expect(p).toBeTruthy(); p.kid = true; o.x = o.px = p.x + 1; o.z = o.pz = p.z; w.send({ k: 'baton' }); run(w, 1); expect((w.engine as SurvivalEngine).misconduct).toBe(0); });
});

describe('thieves, VIPs and street trouble', () => {
  const caught = () => { const w = stage(sv({ map: 'uttara', seed: 8 })), s = w.sv!; expect(s.crime.commit('bag')).toBe(true); const c = s.crime.list[0]; for (let i = 0; i < 60 && !s.prompt; i++) { w.officer.x = w.officer.px = c.a.x; w.officer.z = w.officer.pz = c.a.z; w.step(); } expect(s.prompt?.id).toBe('crook'); return w; };
  it('arresting pays the treasury, returns the goods and helps the job', () => { const w = caught(), e = w.engine as SurvivalEngine; w.sv!.job = 50; w.send({ k: 'choose', i: 0 }); run(w, 0.3); expect(e.arrests).toBe(1); expect(e.gov).toBe(10_000 + 2_000); expect(w.sv!.job).toBeGreaterThan(55); });
  it('selling him pays the bank, angers the street and he remembers', () => { const w = caught(), e = w.engine as SurvivalEngine, a = w.sv!.anger; w.send({ k: 'choose', i: 1 }); run(w, 1.6); expect(e.released).toBe(1); expect(e.bank).toBeGreaterThanOrEqual(9_000); expect(w.sv!.anger).toBeGreaterThan(a + 5); expect(w.sv!.crime.released).toHaveLength(1); expect(w.sv!.crime.comeback()).toBe(true); });
  it('the police motorcycle can be stolen, chased and recovered', () => { const w = stage(sv({ map: 'uttara', seed: 4 })), s = w.sv!; s.job = 100; const b = w.bike, a = s.actors.add('rider', b.x, b.z); s.crime.bike = { a, st: 'kick', t: 1.05, seg: null, s: 0, stall: 0, sp: 0 }; w.officer.x = b.x + 20; run(w, 1); expect(s.crime.stolen).toBe(true); expect(w.player.canMount()).toBe(false); for (let i = 0; i < 10 && s.crime.bike; i++) { w.officer.x = w.officer.px = b.x; w.officer.z = w.officer.pz = b.z; w.step(); } expect(s.crime.bike).toBeNull(); expect((w.engine as SurvivalEngine).extras[9]).toBe(1); });
  const convoy = (sham: boolean) => { for (let seed = 1; seed < 30; seed++) { const w = stage(sv({ map: 'dhanmondi27', seed })); w.sv!.job = 100; if (!w.sv!.vip.motorcade(sham)) continue; for (let i = 0; i < sec(40) && !w.sv!.prompt; i++) { w.sv!.job = 100; w.step(); } if (w.sv!.prompt?.id === 'vip') return w; } throw new Error('no convoy'); };
  it('looking away and sleeping pay 20,000 and 50,000 with a bank message', () => { for (const [i, pay] of [[1, 20_000], [2, 50_000]] as const) { const w = convoy(false), sms = log(w, 'bank'); w.send({ k: 'choose', i }); run(w, 3); expect((w.engine as SurvivalEngine).bank).toBe(pay); expect(sms).toHaveLength(1); } });
  it('a fake VIP pays nothing for silence, and accusing a real one costs money', () => { const w = convoy(true); w.send({ k: 'choose', i: 2 }); run(w, 3); expect(w.engine.score).toBe(0); const r = convoy(false); r.engine.apply([r.tick, 'R', 8_000, 0]); r.send({ k: 'choose', i: 3 }); run(r, 0.3); expect(r.engine.score).toBe(3_000); });
  it('stopping the convoy books 30,000 for the treasury', () => { const w = convoy(false), e = w.engine as SurvivalEngine; w.send({ k: 'choose', i: 0 }); for (let i = 0; i < sec(14) && !e.vip[0]; i++) { const v = w.traffic.list.find((x) => x.on && x.role === 'vip' && x.mode === 'stopped') as Vehicle | undefined; if (v) { w.officer.x = v.x + Math.cos(v.h) * 1.9; w.officer.z = v.z - Math.sin(v.h) * 1.9; if (w.cases.focus) w.send({ k: 'case', charges: v.ev & v.off }); } w.step(); } expect(e.vip[0]).toBe(1); expect(e.gov).toBe(30_000); });
  it('all eighteen events can start, run and clean up after themselves', () => {
    const missing: ChaosId[] = []; for (const id of CHAOS) { let ok = false; for (let seed = 1; seed < 26 && !ok; seed++) { const w = sv({ seed, map: MAP_IDS[seed % 12] }), s = w.sv!; s.director.step = () => {}; run(w, 6); if (id === 'picked') (w.engine as SurvivalEngine).apply([w.tick, 'R', 9_000, 1]); if (id === 'abbu') { s.close(); stopped(w); w.sv!.close(); } if (id === 'wrongcar') { for (let i = 0; i < 40 && !w.chase.v; i++) { s.crime.commit('car'); run(w, 0.5); } if (!w.chase.v) continue; w.officer.mode = 'bike'; w.chase.onMounted(); } ok = s.chaos.start(id); if (ok) { for (let i = 0; i < sec(50) && !w.over; i++) { s.job = 100; s.anger = Math.min(s.anger, 40); w.step(); } expect(s.chaos.has(id), id).toBe(false); expect(w.over, id).toBeNull(); } } if (!ok) missing.push(id); } expect(missing).toEqual([]);
  }, 120_000);
  it('an autorickshaw protest can be talked down and leaves the road clear', () => { for (let seed = 1; seed < 20; seed++) { const w = stage(sv({ seed, map: MAP_IDS[seed % 12] })); run(w, 0.2); if (!w.sv!.chaos.start('protest')) continue; w.sv!.job = 100; const b = w.obstacles[0]; w.officer.x = b.x + 3; w.officer.z = b.z; run(w, 3.5); expect(w.obstacles).toHaveLength(0); return; } throw new Error('never started'); });
});

describe('challenge links, words and recordings', () => {
  it('links survive a round trip and reject everything else', () => { const c = { name: 'সাজিদ <3', score: 250_000, mode: 'survival' as const }, x = unpackChallenge(packChallenge(c)); expect(x).toEqual({ name: 'সাজিদ 3', score: 250_000, mode: 'survival', verified: false }); for (const bad of ['', 'x', 'survival.zzzzzzzzzz.A', 'nope.5.A', 'survival.0.A', 'survival.5.', '<script>.5.A', 'survival.-5.A', 'a'.repeat(500), null, 7]) expect(unpackChallenge(bad)).toBeNull(); expect(unpackChallenge(`survival.5.${encodeURIComponent('<img src=x onerror=alert(1)>')}`)!.name).not.toMatch(/[<>]/); });
  it('at least 150 original lines, every one with a real recording on disk', () => { expect(VOICES.length).toBeGreaterThanOrEqual(150); expect(new Set(VOICES.map((v) => v.bn)).size).toBe(VOICES.length); expect(new Set(VOICES.map((v) => v.id)).size).toBe(VOICES.length); let n = 0; for (const v of VOICES) { const f = `public${clipUrl(v)}`; if (v.sec) { expect(existsSync(f), f).toBe(true); expect(statSync(f).size, f).toBeGreaterThan(2_500); n++; } expect(v.p).toBeGreaterThanOrEqual(1); expect(v.p).toBeLessThanOrEqual(6); } expect(n).toBe(RECORDED); expect(n).toBeGreaterThanOrEqual(40); });
  it('a shuffle bag uses every line before repeating one', () => { const n = VOICES.filter((v) => v.cat === 'excuse').length, seen = Array.from({ length: n }, () => draw('excuse')!.id); expect(new Set(seen).size).toBe(n); expect(draw('excuse')!.id).not.toBe(seen[n - 1]); });
  it('every category, notice and event the simulation emits has words', async () => {
    const { readFileSync, readdirSync } = await import('node:fs'), src = readdirSync('src/survival').map((f) => readFileSync(`src/survival/${f}`, 'utf8')).join('\n'), { LINES } = await import('../../src/data/dialogues'), cats = new Set(VOICES.map((v) => v.cat));
    for (const m of src.matchAll(/cat: '([a-zA-Z]+)'/g)) expect(cats.has(m[1]) || !!LINES[m[1]] || m[1] === 'excuse', m[1]).toBe(true); for (const m of src.matchAll(/'toast', \{ key: '([a-zA-Z_]+)'/g)) expect(hasText(`t_${m[1]}`), m[1]).toBe(true); for (const m of src.matchAll(/'pop', \{ text: '([a-zA-Z]+)'/g)) expect(hasText(m[1]), m[1]).toBe(true); for (const c of CHAOS) expect(CHAOS_TEXT[c], c).toBeTruthy(); for (const c of CRIMES) if (c.id !== 'don' && c.id !== 'bikethief') expect(cats.has(`v_${c.id}`), c.id).toBe(true); for (const k in WITNESS) expect(S[`t_cam_${k}`], k).toBeTruthy();
  });
});

describe('whole runs by nine scripted temperaments', () => {
  for (const [i, k] of STRATEGIES.entries()) it(`${k} on ${MAP_IDS[(i * 5) % 12]}`, () => {
    const w = sv({ seed: 300 + i, map: MAP_IDS[(i * 5) % 12], shift: i % 2 ? 'night' : 'day', mode: (['survival', 'survival', 'highway', 'daily', 'vip', 'eid'] as const)[i % 6] }), b = new SurvivalBot(w, k); while (!w.over && w.tick < sec(240)) { b.act(); w.step(); if (w.tick % 300 === 0) for (const v of w.traffic.list) if (v.on) expect(Number.isFinite(v.x + v.z + v.sp)).toBe(true); }
    const e = w.engine as SurvivalEngine; expect(replaySurvival([...e.ledger]).score).toBe(e.score); expect(e.gov + e.bank + e.extra).toBe(e.score); if (w.over) expect(OUTCOMES).toContain(w.over); if (k === 'idle') { expect(w.over).toBe('suspended'); expect(e.score).toBe(0); }
  }, 60_000);
});
