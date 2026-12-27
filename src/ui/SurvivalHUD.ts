import { OFFENSES, finesFor, maskToList } from '../../shared/rules';
import { clamp } from '../core/math';
import { OFFENSE_TEXT, bnDigits, clockText, getLang, group, money, num, t, vehicleName } from '../data/localization';
import type { Vehicle } from '../game/types';
import type { World } from '../game/World';
import type { AudioManager } from '../audio/AudioManager';
import type { Renderer } from '../rendering/Renderer';
import type { Settings } from '../storage/Settings';
import type { DirtyKind, Survival } from '../survival/Survival';
import type { Witness } from '../survival/Witnesses';
import { plateNumber } from '../systems/DocumentSystem';
import { keyLabel } from '../input/KeyboardControls';
import { $, cls, h, icon, setText } from './dom';

const L = () => (getLang() === 'bn' ? 0 : 1);
/** What the player is trying to beat right now. Every number comes from real data; missing ones are simply not mentioned. */
export interface Goals { best: number; top: number; friend: { name: string; score: number } | null }
interface Host { toast(text: string, tone?: string): void; banner(a: string, b: string, tone: string): void; buzz(ms: number | number[]): void; hint(k: string): void }

/** The survival overlay: four context buttons, two wallets, three meters, and an honest warning about every lens. */
export class SurvivalHUD {
  readonly root = h('div.svh'); goals: Goals = { best: 0, top: 0, friend: null };
  private e: Record<string, HTMLElement> = {}; private s: Survival; private card: HTMLElement | null = null; private cardKey = ''; private ask: HTMLElement | null = null; private askKey = ''; private size: 0 | 1 | 2 = 0; private held = false; private warn: { el: HTMLElement; n: Witness | null }[] = []; private told = new Set<string>(); private quiet = 0; private slow = 0; private pulse = 0;
  constructor(private w: World, private r: Renderer, private audio: AudioManager, private cfg: () => Settings, private host: Host) {
    this.s = w.sv!; const e = this.e, reg = <T extends HTMLElement>(k: string, el: T) => { e[k] = el; return el; };
    const meter = (k: string, ic: string, label: string) => reg(k, h(`div.sv-m.m-${k}`, { role: 'meter', 'aria-label': t(label) }, icon(ic, 19), h('div', {}, h('small', {}, t(label)), h('div.bar', {}, h('i')))));
    const pad = (k: string, ic: string, f: () => void, up?: () => void) => { const b = reg(k, h(`button.sv-b.b-${k}`, {}, h('i.fill'), icon(ic, 34), h('b'), h('small'), h('kbd'))); b.dataset.ic = ic; b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch { /* ok */ } this.host.buzz(12); b.classList.add('down'); f(); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, () => { b.classList.remove('down'); up?.(); }); b.addEventListener('contextmenu', (ev) => ev.preventDefault()); return b; };
    this.root.append(
      h('div.sv-top', {}, h('div.plate.sv-money', {}, h('small', {}, t('svMoney')), reg('score', h('b', {}, '৳০')), h('div.sv-wal', {}, h('span', { title: t('svGov'), 'aria-label': t('svGov') }, icon('gov', 15), reg('gov', h('i', {}, '৳০'))), h('span.tea', { title: t('svBank'), 'aria-label': t('svBank') }, icon('bank', 15), reg('bank', h('i', {}, '৳০'))))), h('div.plate.sv-time', {}, h('small', {}, t('svAlive')), reg('time', h('b', {}, '০০:০০')), reg('best', h('small.b')))),
      h('div.sv-meters', {}, meter('heat', 'fire', 'svHeat'), meter('job', 'badge', 'svJob'), meter('anger', 'crowd', 'svAnger')),
      reg('ev', h('div.sv-ev', { hidden: true }, h('span'), h('div.bar', {}, h('i')))), reg('grab', h('div.sv-grab', { hidden: true }, icon('crowd', 26), h('span'), h('div.bar', {}, h('i')))),
      reg('pads', h('div.sv-pads', {}, pad('chase', 'bike', () => w.send({ k: 'pursue' })), pad('tea', 'coins', () => this.corrupt(true), () => this.corrupt(false)), pad('whistle', 'whistle', () => w.send({ k: 'whistle' })), pad('case', 'stamp', () => this.lawful()))),
      reg('mini', h('div.sv-mini', {}, reg('baton', h('button.sv-s.red', { hidden: true, onpointerdown: (ev: Event) => { ev.preventDefault(); this.host.buzz(20); w.send({ k: 'baton' }); } }, icon('baton', 24), t('svBaton'))), reg('siren', h('button.sv-s', { hidden: true, onpointerdown: (ev: Event) => { ev.preventDefault(); w.send({ k: 'siren' }); } }, icon('siren', 24), t('bSiren'))), reg('gate', h('button.sv-s', { hidden: true, onpointerdown: (ev: Event) => { ev.preventDefault(); w.send({ k: 'gate' }); } }, icon('gate', 24), t('bGate'))), reg('cen', h('button.sv-s.quiet', { 'aria-label': t('kRecenter'), onpointerdown: (ev: Event) => { ev.preventDefault(); r.camera.recenter(); } }, icon('target', 22))))),
      h('div.speed'), h('div.sv-vig'),
    );
    for (let i = 0; i < 4; i++) { const el = h('div.sv-warn', { hidden: true }, icon('cam', 20), h('b')); this.warn.push({ el, n: null }); this.root.append(el); }
  }
  dispose() { this.root.remove(); }

  // ------------------------------------------------------------- the two big choices
  /** মামলা: book the offence, arrest the thief, stop the convoy. */
  lawful() {
    const s = this.s, c = this.w.cases, p = s.prompt; if (p) { if (p.id !== 'teabill' && p.id !== 'interview') this.w.send({ k: 'choose', i: p.id === 'abbu' ? 2 : 0 }); return; }
    const v = c.focus; if (!v) { this.w.send({ k: 'stop' }); return; } const m = v.ev & v.off; if (m) this.w.send({ k: 'case', charges: m }); else if (!v.docsSeen) this.w.send({ k: 'docs' }); else this.host.toast(t('pClean'), 'info');
  }
  /** চা-নাস্তা: must be held down for the whole deal. Letting go is how you get away with it. */
  corrupt(down: boolean, how?: 'bribe' | 'fake', size: 0 | 1 | 2 = this.size) {
    const s = this.s, d = s.deal; if (!down) { if (this.held) { this.held = false; if (s.act && s.act.k !== 'baton') this.w.send({ k: 'cancel' }); } return; }
    if (s.act) { this.w.send({ k: 'cancel' }); return; }
    if (s.prompt) { const p = s.prompt, i = p.opts.findIndex((o) => o.tone === 'tea'); if (i >= 0) this.w.send({ k: 'choose', i }); return; } if (!d) return;
    this.held = true; const k = how ?? (d.offer ? 'bribe' : 'fake'); this.w.send(k === 'bribe' ? { k: 'dirty', how: 'bribe' } : { k: 'dirty', how: 'fake', size });
  }
  digit(n: number) { const p = this.s.prompt; if (p && n <= p.opts.length) { this.w.send({ k: 'choose', i: n - 1 }); return true; } if (this.s.deal && !this.s.act && n <= 3) { this.size = (n - 1) as 0; this.cardKey = ''; return true; } return false; }
  relabel() { this.cardKey = ''; this.askKey = ''; }

  // ------------------------------------------------------------- per frame
  frame(dt: number) {
    const s = this.s, w = this.w, e = this.e, a = s.act; this.quiet -= dt; this.pulse += dt;
    if (this.held && !a) { /* finished or refused */ if (!w.cases.focus) this.held = false; }
    // the deal in progress, and how much of it somebody has on tape
    const dirty = a && a.k !== 'baton' ? a.t / a.len : -1, writing = w.cases.act; e.tea.style.setProperty('--fill', String(dirty >= 0 ? dirty : 0)); e.case.style.setProperty('--fill', String(writing ? writing.t / writing.len : 0));
    const ev = s.witnesses.evidence, on = dirty >= 0; if (e.ev.hidden === on) e.ev.hidden = !on; if (on) { const hot = ev > 0.02; cls(e.ev, 'hot', hot); setText(e.ev.firstElementChild!, t(hot ? 'svSeen' : s.witnesses.watching() ? 'svEvidence' : 'svSafe')); (e.ev.querySelector('i') as HTMLElement).style.width = `${ev * 100}%`; }
    const cr = s.crowd, g = cr.chasing; if (e.grab.hidden === g) e.grab.hidden = !g; if (g) { setText(e.grab.children[1], t(cr.grab > 0.05 ? 'svCrowd' : 'svCrowdRun')); (e.grab.querySelector('i') as HTMLElement).style.width = `${cr.grab * 100}%`; }
    this.cameras(); this.desk(); this.question(); if ((this.slow -= dt) > 0) return; this.slow = 0.1; this.tick();
  }
  private tick() {
    const s = this.s, w = this.w, e = this.e, en = s.engine, o = w.officer, ride = o.mode === 'bike', c = w.cases, f = c.focus, d = s.deal, p = s.prompt, keys = this.cfg().keys;
    setText(e.time, clockText(w.tick / 60 - 0.5)); setText(e.gov, money(en.gov)); setText(e.bank, money(en.bank)); setText(e.best, this.goals.best ? `${t('svBest')} ${money(this.goals.best)}` : '');
    for (const [k, v, bad] of [['heat', s.heat, s.heat > 60], ['job', s.job, s.job < 30], ['anger', s.anger, s.anger > 75]] as const) { const m = e[k]; (m.querySelector('.bar i') as HTMLElement).style.width = `${v}%`; cls(m, 'bad', bad); m.setAttribute('aria-valuenow', String(Math.round(v))); } e.heat.dataset.l = String(s.level); cls(e.anger, 'idle', s.anger < 12);
    const set = (k: string, label: string, sub: string, o2: { off?: boolean; hot?: boolean; ic?: string } = {}) => { const b = e[k]; setText(b.querySelector('b')!, label); setText(b.querySelector('small')!, sub); cls(b, 'off', !!o2.off); cls(b, 'hot', !!o2.hot); if (o2.ic && b.dataset.ic !== o2.ic) { b.dataset.ic = o2.ic; b.querySelector('svg')!.replaceWith(icon(o2.ic, 34)); } };
    for (const [k, a] of [['chase', 'bike'], ['tea', 'fake'], ['whistle', 'whistle'], ['case', 'case']] as const) setText(e[k].querySelector('kbd')!, keyLabel(keys[a]));
    const m = f ? f.ev & f.off : 0, target = c.target; const clearing = !!w.missions.active || w.signals.failed;
    set('whistle', t(clearing ? 'svClear' : target && !f ? 'svStop' : 'bWhistle'), '', { hot: !!w.missions.active || (!f && !!target && !!(target.ev & target.off)) });
    if (p?.id === 'crook') set('case', t('svArrest'), '', { hot: true, ic: 'lock' }); else if (f) set('case', m ? t('svCase') : t(f.docsSeen ? 'svOk' : 'svDocs'), m ? money(finesFor(m)) : '', { hot: !!m, off: !m && f.docsSeen, ic: m ? 'stamp' : 'docs' }); else set('case', t('svCase'), '', { off: !p, ic: 'stamp' });
    if (s.act && s.act.k !== 'baton') set('tea', t('cancel'), t('svHolding'), { hot: true, ic: 'x' }); else if (p?.id === 'crook') set('tea', t('svTea'), money(p.amount ?? 0), { hot: true, ic: 'coins' }); else if (d) set('tea', t('svTea'), d.offer ? money(d.offer) : `${t('svFakes')} ${money(d.fakes[this.size])}`, { hot: !!d.offer, ic: d.offer ? 'coins' : 'fake' }); else set('tea', t('svTea'), '', { off: !p, ic: 'coins' });
    const run = s.crime.runner, chase = w.chase.v || s.chaos.brakeless, far = Math.hypot(o.x - w.bike.x, o.z - w.bike.z) > 9; set('chase', ride ? t('svOff') : t('svChase'), ride ? '' : s.crime.stolen ? t('svGone') : far ? t('svCall') : '', { hot: !ride && !!chase, off: s.crime.stolen, ic: run && !chase && !ride ? 'run' : 'bike' });
    const mob = s.crowd.stage >= 3 && !ride, near = !ride && !f && !p && w.peds.list.some((x) => !x.kid && !x.hit && Math.hypot(x.x - o.x, x.z - o.z) < 2.6); e.baton.hidden = !(mob || near) || !!s.act; e.siren.hidden = !ride; cls(e.siren, 'on', w.bike.siren); e.gate.hidden = w.missions.nearGate() < 0;
    cls(this.root, 'fast', ride && Math.abs(w.bike.v) > 15 && !this.cfg().reduced); cls(this.root, 'mob', s.crowd.chasing); cls(this.root, 'happy', en.special[0] > w.tick);
    this.motivate();
  }
  /** At most a handful of nudges per run, never in the middle of something that needs both thumbs. */
  private motivate() {
    const s = this.s, w = this.w, x = s.engine.score, g = this.goals; if (this.quiet > 0 || w.chase.v || s.act || s.crowd.chasing || s.prompt || s.crime.pursuing) return;
    const say = (k: string, text: string, tone = 'good') => { if (this.told.has(k)) return false; this.told.add(k); this.quiet = 9; this.host.toast(text, tone); return true; };
    if (g.best > 0 && x > g.best && !this.told.has('new')) { this.told.add('new'); this.quiet = 9; this.host.banner(t('mvNew'), money(x), 'green'); this.audio.play('fanfare'); return; }
    if (g.friend) { if (x > g.friend.score) { if (say('won', t('mvFriendWon', g.friend.name))) return; } else if (g.friend.score - x < Math.max(6_000, g.friend.score * 0.22) && x > 0 && say('friend', t('mvFriend', money(g.friend.score - x), g.friend.name), 'info')) return; }
    if (g.best > 0 && x < g.best && g.best - x < Math.max(8_000, g.best * 0.2) && say('best', t('mvBest', money(g.best - x)), 'info')) return;
    if (g.top > 0) { if (x > g.top) say('in', t('mvTopIn')); else if (g.top - x < Math.max(10_000, g.top * 0.3) && x > 0) say('top', t('mvTop', money(g.top - x)), 'info'); }
  }

  // ------------------------------------------------------------- every lens near you
  private cameras() {
    const s = this.s, w = this.w, o = w.officer, act = !!s.risky, l = s.witnesses.list.filter((n) => n.kind !== 'under' && (n.rec || n.st === 'raise') && s.witnesses.dist(n) < 46).sort((a, b) => Number(b.sees) - Number(a.sees) || s.witnesses.dist(a) - s.witnesses.dist(b)), W = innerWidth, H = innerHeight;
    this.warn.forEach((q, i) => {
      const n = l[i] ?? null; if (q.el.hidden === !!n) q.el.hidden = !n; if (!n) return; const p = this.r.project(n.x, n.y + (n.kind === 'drone' ? 0.6 : 0.75), n.z), d = s.witnesses.dist(n); if (q.n !== n) { q.n = n; q.el.querySelector('svg')!.replaceWith(icon(n.kind === 'drone' ? 'drone' : n.kind === 'tv' ? 'cam' : 'phone', 20)); }
      cls(q.el, 'rec', n.rec); cls(q.el, 'sees', n.sees); cls(q.el, 'act', n.sees && act); setText(q.el.lastElementChild!, n.rec ? `${num(Math.round(d))}${L() ? 'm' : 'মি'}` : '…'); let x = p.x, y = p.y - 16; const on = p.ok && p.x > 30 && p.x < W - 30 && p.y > 70 && p.y < H - 40;
      if (!on) { const rel = Math.atan2(n.x - o.x, n.z - o.z) - this.r.camera.yaw, sx = -Math.sin(rel), sy = -Math.cos(rel), k = Math.min((W / 2 - 50) / Math.max(0.01, Math.abs(sx)), (H / 2 - 64) / Math.max(0.01, Math.abs(sy))); x = W / 2 + sx * k; y = H / 2 + sy * k; } cls(q.el, 'edge', !on);
      q.el.style.transform = `translate(${clamp(x, 36, W - 36)}px,${clamp(y, 84, H - 30)}px)`;
    });
  }

  // ------------------------------------------------------------- the car in front of you
  private desk() {
    const s = this.s, c = this.w.cases, v = c.focus, d = s.deal, show = !!v && !!d && !c.docs && !s.prompt; if (!show || !v || !d) { if (this.card) { this.card.remove(); this.card = null; this.cardKey = ''; } return; }
    const ev = v.ev & v.off, busy = !!s.act || !!c.act, k = `${v.i}.${v.gen}.${ev}.${v.docsSeen}.${d.offer}.${d.asked}.${d.filming}.${this.size}.${busy}.${getLang()}`; if (k === this.cardKey) return; this.cardKey = k; this.card?.remove(); this.build(v, ev, busy);
  }
  private build(v: Vehicle, ev: number, busy: boolean) {
    const d = this.s.deal!, w = this.w, list = maskToList(ev), hold = (b: HTMLElement, how: 'bribe' | 'fake', size: 0 | 1 | 2 = 0) => { b.addEventListener('pointerdown', (x) => { x.preventDefault(); try { b.setPointerCapture(x.pointerId); } catch { /* ok */ } if (how === 'fake') this.size = size; this.host.buzz(12); this.corrupt(true, how, size); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, () => this.corrupt(false)); return b; };
    this.card = h(`div.sv-card${busy ? '.busy' : ''}`, {}, h('header', {}, h('b', {}, v.role === 'vip' ? t('beat_vip') : vehicleName(v.type, v.boss)), h('small', {}, v.off & (1 << 16) && ev & (1 << 16) ? '— — —' : `ঢাকা ${bnDigits(plateNumber(v.plate))}`)),
      h('div.sv-off', {}, ...(list.length ? list.map((i) => h('span', {}, OFFENSE_TEXT[OFFENSES[i].id][L()])) : [h('span.none', {}, t(v.docsSeen ? 'pClean' : 'pNone'))])),
      d.filming ? h('p.bad', {}, t('svFilming')) : d.clue ? h('p.clue', {}, `${t('svClue')}: ${t(d.clue)}`) : null,
      h('div.sv-deal', {}, d.offer ? hold(h('button.tea', { disabled: busy }, icon('coins', 20), h('span', {}, t('svBribe'), h('b', {}, money(d.offer)))), 'bribe') : null, h('button', { disabled: busy || d.asked >= 3, onclick: () => w.send({ k: 'haggle' }) }, icon('hand', 18), t(d.offer ? 'svHaggle' : 'svAsk'))),
      h('div.sv-fake', {}, h('em', {}, t('svFakes')), ...([0, 1, 2] as const).map((i) => hold(h(`button${i === this.size ? '.on' : ''}`, { disabled: busy }, t(`svF${i}`), h('b', {}, `৳${num(group(d.fakes[i]))}`)), 'fake', i))),
      h('div.sv-law', {}, h('button', { disabled: busy || v.docsSeen, onclick: () => w.send({ k: 'docs' }) }, icon('docs', 18), t('pDocs')), h('button.go', { disabled: busy, onclick: () => w.send({ k: 'release' }) }, icon('go', 18), t('pRelease'))));
    this.root.append(this.card);
  }
  private question() {
    const p = this.s.prompt, k = p ? `${p.id}.${p.max}.${p.x}.${getLang()}` : ''; if (k !== this.askKey) { this.askKey = k; this.ask?.remove(); this.ask = null; if (p) { this.ask = h(`div.sv-ask.q-${p.id}`, { role: 'dialog', 'aria-label': t(`p_${p.id}`) }, h('b', {}, t(`p_${p.id}`)), p.info.length ? h('ul', {}, ...p.info.map((x) => h('li', {}, t(x)))) : null, h('div.o', {}, ...p.opts.map((o, i) => h(`button.btn.${o.tone === 'tea' ? 'tea' : o.tone ?? 'cream'}`, { onpointerdown: (x: Event) => { x.preventDefault(); this.host.buzz(12); this.w.send({ k: 'choose', i }); } }, h('kbd', {}, num(i + 1)), h('span', {}, t(`o_${o.k}`), o.k === 'sell' && p.amount ? h('small', {}, `≈ ${money(p.amount)}`) : null)))), h('div.bar', {}, h('i'))); this.root.append(this.ask); } }
    if (p && this.ask) ($('.bar i', this.ask)).style.width = `${(p.t / p.max) * 100}%`;
  }
  /** Which misdeed is under way, for the button art. */
  get doing(): DirtyKind | '' { return this.s.act?.k ?? ''; }
  setScore(text: string) { setText(this.e.score, text); }
  hit() { const b = this.e.score; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
}
