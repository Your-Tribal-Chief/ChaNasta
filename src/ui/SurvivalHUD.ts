import { OFFENSES, maskToList } from '../../shared/rules';
import { clamp } from '../core/math';
import { OFFENSE_TEXT, bnDigits, clockText, getLang, group, money, num, t, vehicleName } from '../data/localization';
import type { Vehicle } from '../game/types';
import type { World } from '../game/World';
import type { AudioManager } from '../audio/AudioManager';
import type { Renderer } from '../rendering/Renderer';
import type { Settings } from '../storage/Settings';
import { Focus, type Act, type Now, type Pad } from '../survival/Focus';
import type { DirtyKind, Survival } from '../survival/Survival';
import type { Witness } from '../survival/Witnesses';
import { plateNumber } from '../systems/DocumentSystem';
import { keyLabel } from '../input/KeyboardControls';
import { $, cls, h, icon, setText } from './dom';
import { Notices } from './Notices';

const L = () => (getLang() === 'bn' ? 0 : 1);
/** What the player is trying to beat right now. Every number comes from real data; missing ones are simply not mentioned. */
export interface Goals { best: number; top: number; friend: { name: string; score: number } | null }
interface Host { buzz(ms: number | number[]): void }
const PADS: readonly Pad[] = ['chase', 'tea', 'whistle', 'case'];
/** Shorter than this is a slip of the thumb, not a decision to break the law. */
const ARM = 300, SETTLE = 280;

/**
 * The survival overlay. One objective line, one message at a time under it, four buttons that say exactly what they do,
 * and dialogs that take the buttons away while they are open. What is in focus is decided in survival/Focus.ts.
 */
export class SurvivalHUD {
  readonly root = h('div.svh'); goals: Goals = { best: 0, top: 0, friend: null }; readonly focus: Focus; readonly notes = new Notices(); readonly zone = h('div.sv-zone');
  private e: Record<string, HTMLElement> = {}; private s: Survival; private card: HTMLElement | null = null; private cardKey = ''; private ask: HTMLElement | null = null; private askKey = ''; private askAt = 0; private size: 0 | 1 | 2 = 0; private more = false; private warn: { el: HTMLElement; n: Witness | null }[] = []; private told = new Set<string>(); private quiet = 6; private slow = 0; top = 130; private isModal = false;
  /** who is holding a deal down: a pointer id, -1 for a key, null when nobody has to */
  private held: number | null = null; private arm: { i: number; id: number; t: number; el: HTMLElement } | null = null; private offs: (() => void)[] = [];
  constructor(private w: World, private r: Renderer, private audio: AudioManager, private cfg: () => Settings, private host: Host) {
    this.s = w.sv!; this.focus = new Focus(w); const e = this.e, reg = <T extends HTMLElement>(k: string, el: T) => { e[k] = el; return el; };
    const meter = (k: string, ic: string, label: string) => reg(k, h(`div.sv-m.m-${k}`, { role: 'meter', 'aria-label': t(label) }, icon(ic, 19), h('div', {}, h('small', {}, t(label)), h('div.bar', {}, h('i')))));
    const pad = (k: Pad, ic: string) => { const b = reg(k, h(`button.sv-b.b-${k}`, {}, h('i.fill'), icon(ic, 34), h('b'), h('small'), h('kbd'))); b.dataset.ic = ic; b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.host.buzz(12); b.classList.add('down'); this.press(k, ev.pointerId); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'] as const) b.addEventListener(n, () => b.classList.remove('down')); b.addEventListener('contextmenu', (ev) => ev.preventDefault()); return b; };
    const small = (k: string, ic: string, label: string, f: () => void, c = '') => reg(k, h(`button.sv-s${c}`, { hidden: k !== 'cen', 'aria-label': t(label), onpointerdown: (ev: Event) => { ev.preventDefault(); this.host.buzz(12); f(); } }, icon(ic, k === 'cen' ? 22 : 24), k === 'cen' ? null : t(label)));
    this.zone.append(reg('now', h('div.sv-now', { role: 'status', 'aria-live': 'polite' }, h('b'), h('span.do'), h('div.bar', { hidden: true }, h('i')))), this.notes.el);
    this.root.append(
      h('div.sv-top', {}, h('div.plate.sv-money', {}, h('small', {}, t('svMoney')), reg('score', h('b', {}, '৳০')), reg('best', h('small.b'))), h('div.plate.sv-time', {}, h('small', {}, t('svAlive')), reg('time', h('b', {}, '০০:০০')))),
      h('div.sv-meters', {}, meter('job', 'badge', 'svJob'), meter('heat', 'fire', 'svHeat'), meter('anger', 'crowd', 'svAnger')), this.zone,
      reg('pads', h('div.sv-pads', {}, pad('chase', 'bike'), pad('tea', 'coins'), pad('whistle', 'whistle'), pad('case', 'stamp'))),
      reg('mini', h('div.sv-mini', {}, small('baton', 'baton', 'svBaton', () => w.send({ k: 'baton' }), '.red'), small('siren', 'siren', 'bSiren', () => w.send({ k: 'siren' })), small('gate', 'gate', 'bGate', () => w.send({ k: 'gate' })), small('cen', 'target', 'kRecenter', () => r.camera.recenter(), '.quiet'))),
      h('div.speed'), h('div.sv-vig'),
    );
    for (let i = 0; i < 4; i++) { const el = h('div.sv-warn', { hidden: true }, icon('cam', 20), h('b')); this.warn.push({ el, n: null }); this.root.append(el); }
    // A finger that started a deal may be lifted anywhere, also over a panel that has been redrawn since.
    const on = (n: string, f: (ev: never) => void) => { addEventListener(n, f as EventListener); this.offs.push(() => removeEventListener(n, f as EventListener)); }, up = (ev: PointerEvent) => this.lift(ev.pointerId);
    on('pointerup', up as never); on('pointercancel', up as never); for (const n of ['blur', 'orientationchange', 'pagehide']) on(n, () => this.cancelHold());
  }
  dispose() { this.cancelHold(); for (const f of this.offs) f(); this.offs = []; this.notes.clear(); this.root.remove(); }

  // ------------------------------------------------------------- one meaning per press, for thumbs and keys alike
  get acts(): Record<Pad, Act> { return this.focus.acts(this.size, this.held !== null); }
  /** `id` is the pointer, or -1 for a key. */
  press(k: Pad, id: number) {
    if (this.focus.modal) return; const a = this.acts[k]; if (a.off) { if (k === 'case' || k === 'tea') this.notes.post({ text: t('hNoCar'), p: 2, key: 'why', tone: 'info' }); else if (a.k === 'aNear') this.notes.post({ text: t('hBikeNear'), p: 2, key: 'why', tone: 'info' }); return; }
    if (a.cancel) { this.held = null; this.w.send({ k: 'cancel' }); return; } if (a.hold) { this.hold(a.hold, id); return; } if (a.run) this.w.send(a.run);
  }
  private hold(how: 'bribe' | 'fake', id: number) { if (this.s.act || this.held !== null) return; this.held = id; this.w.send(how === 'bribe' ? { k: 'dirty', how } : { k: 'dirty', how, size: this.size }); }
  /** Letting go is how you get away with it. */
  lift(id: number) { const a = this.arm; if (a && a.id === id) { this.arm = null; a.el.style.setProperty('--fill', '0'); this.notes.post({ text: t('hRiskHold'), p: 2, key: 'why', tone: 'warn' }); } if (this.held !== id) return; this.held = null; this.w.send({ k: 'cancel' }); }
  /** Pause, a phone call from outside, rotation, another tab: no deal is ever finished by a finger that is no longer there. */
  cancelHold() { if (this.arm) { this.arm.el.style.setProperty('--fill', '0'); this.arm = null; } if (this.held !== null) { this.held = null; this.w.send({ k: 'cancel' }); } }
  key(a: string, down: boolean) {
    const w = this.w; if (a === 'fake') { if (down) this.press('tea', -1); else this.lift(-1); return; } if (!down) return; if (a === 'case') this.press('case', -1); else if (a === 'whistle') this.press('whistle', -1); else if (a === 'bike') this.press('chase', -1); if (this.focus.modal || this.s.act) return;
    if (a === 'baton') w.send({ k: 'baton' }); else if (a === 'interact') { if (w.missions.nearGate() >= 0 && !w.cases.focus) w.send({ k: 'gate' }); else if (w.cases.focus && !w.cases.focus.docsSeen) w.send({ k: 'docs' }); } else if (a === 'release' && w.cases.focus) w.send({ k: 'release' });
  }
  digit(n: number, down = true) {
    const p = this.s.prompt; if (p) { const b = this.ask?.querySelectorAll('.o button')[n - 1] as HTMLElement | undefined; if (!down) { this.lift(-2 - n); return true; } if (b && n <= p.opts.length) this.choose(n - 1, -2 - n, b, p.opts[n - 1].tone === 'tea'); return true; }
    if (down && this.s.deal && !this.s.act && n <= 3) { this.size = (n - 1) as 0; this.cardKey = ''; return true; } if (!down) this.lift(-2 - n); return false;
  }
  /** An answer that breaks the law has to be held, like every other crooked deal; the rest are plain taps. */
  private choose(i: number, id: number, el: HTMLElement, risky: boolean) { if (performance.now() - this.askAt < SETTLE || this.arm) return; if (risky) { this.arm = { i, id, t: performance.now(), el }; this.host.buzz(12); return; } this.host.buzz(12); this.w.send({ k: 'choose', i }); }
  /** a panel is open over the middle of the street, so speech goes to the caption line instead of a bubble */
  get panel() { return !!this.card || !!this.ask || this.isModal; }
  relabel() { this.cardKey = ''; this.askKey = ''; }

  // ------------------------------------------------------------- per frame
  frame(dt: number) {
    const s = this.s, w = this.w, e = this.e; this.quiet -= dt; if (this.held !== null && !s.act && !w.cases.focus && !s.prompt && !s.crime.held) this.held = null;
    const g = this.arm; if (g) { const k = (performance.now() - g.t) / ARM; g.el.style.setProperty('--fill', String(Math.min(1, k))); if (!s.prompt) this.arm = null; else if (k >= 1) { this.arm = null; this.held = g.id; w.send({ k: 'choose', i: g.i }); } }
    const a = s.act, dirty = a && a.k !== 'baton' ? a.t / a.len : 0, writing = w.cases.act; e.tea.style.setProperty('--fill', String(dirty)); e.case.style.setProperty('--fill', String(writing ? writing.t / writing.len : 0));
    const n = this.focus.step(this.held !== null), modal = !!this.focus.modal; if (modal !== this.isModal) { this.isModal = modal; const hud = this.root.parentElement; if (hud) cls(hud, 'modal', modal); for (const k of ['pads', 'mini']) e[k].inert = modal; }
    this.line(n); this.notes.frame(dt, this.gate, this.cfg().calm); this.cameras(); this.desk(); this.question(); if ((this.slow -= dt) > 0) return; this.slow = 0.1; this.tick();
  }
  /** The least important kind of message that may appear next to what is in focus. */
  get gate() { const n = this.focus.now; return n.p === 1 ? 1 : this.s.act || n.modal || n.id === 'desk' ? 2 : n.p <= 3 ? 4 : 6; }
  /** The objective: what is going on, then what to do about it. Nothing at all while a dialog is asking. */
  private line(n: Now) {
    const el = this.e.now; if (el.hidden !== !!n.modal) el.hidden = !!n.modal; if (n.modal) return; const far = n.secs !== undefined && (n.k === 'amb' || n.k === 'ambGate' || n.k.startsWith('ev_')) ? t('unit_s', num(Math.max(0, Math.ceil(n.secs)))) : n.m !== undefined ? t('unit_m', num(Math.round(n.m))) : '';
    setText(el.children[0], t(`now_${n.k}`, n.v ? vehicleName(n.v.type, n.v.boss) : '', far).replace(/\s+$/, '')); setText(el.children[1], t(`do_${n.k}`)); const c = `sv-now ${n.tone}`; if (el.className !== c) el.className = c; const bar = n.k === 'recHold' || n.k === 'recTap' ? this.s.witnesses.evidence : n.bar, b = el.children[2] as HTMLElement; if (b.hidden !== (bar === undefined)) b.hidden = bar === undefined; if (bar !== undefined) (b.firstElementChild as HTMLElement).style.width = `${bar * 100}%`;
  }
  private tick() {
    const s = this.s, w = this.w, e = this.e, o = w.officer, ride = o.mode === 'bike', c = w.cases, keys = this.cfg().keys, now = this.focus.now;
    setText(e.time, clockText(w.tick / 60 - 0.5)); setText(e.best, this.goals.best ? `${t('svBest')} ${money(this.goals.best)}` : '');
    for (const [k, v, bad] of [['heat', s.heat, s.heat > 60], ['job', s.job, s.job < 30], ['anger', s.anger, s.anger > 75]] as const) { const m = e[k]; (m.querySelector('.bar i') as HTMLElement).style.width = `${v}%`; cls(m, 'bad', bad); m.setAttribute('aria-valuenow', String(Math.round(v))); }
    e.heat.dataset.l = String(s.level); setText(e.heat.querySelector('small')!, `${L() ? 'Street' : 'এলাকা'}: ${t(`heat${s.level}`)}`); setText(e.job.querySelector('small')!, `${L() ? 'Job' : 'চাকরি'} ${num(Math.round(s.job))}%`); const calm = s.anger < 21 && !s.crowd.chasing; if (e.anger.hidden !== calm) e.anger.hidden = calm;
    for (const [k, a] of [['chase', 'bike'], ['tea', 'fake'], ['whistle', 'whistle'], ['case', 'case']] as const) setText(e[k].querySelector('kbd')!, keyLabel(keys[a]));
    const A = this.acts; for (const k of PADS) { const a = A[k], b = e[k]; setText(b.querySelector('b')!, t(a.k)); setText(b.querySelector('small')!, a.sub ? money(a.sub) : a.hint ? t(a.hint) : ''); cls(b, 'off', !!a.off); cls(b, 'hot', !!a.hot); cls(b, 'next', now.pad === k && !a.off); b.setAttribute('aria-disabled', String(!!a.off)); if (b.dataset.ic !== a.ic) { b.dataset.ic = a.ic; b.querySelector('svg')!.replaceWith(icon(a.ic, 34)); } }
    const mob = s.crowd.stage >= 3 && !ride, near = !ride && s.secs > 30 && now.p >= 4 && !c.focus && w.peds.list.some((x) => !x.kid && !x.hit && Math.hypot(x.x - o.x, x.z - o.z) < 2.6); e.baton.hidden = !(mob || near) || !!s.act; e.siren.hidden = !ride; cls(e.siren, 'on', w.bike.siren); e.gate.hidden = w.missions.nearGate() < 0;
    cls(this.root, 'fast', ride && Math.abs(w.bike.v) > 15 && !this.cfg().reduced); cls(this.root, 'mob', s.crowd.chasing); cls(this.root, 'happy', s.engine.special[0] > w.tick); this.top = this.zone.getBoundingClientRect().bottom + 22;
    this.motivate();
  }
  /** At most a handful of nudges per run, never in the middle of something that needs both thumbs. */
  private motivate() {
    const s = this.s, x = s.engine.score, g = this.goals; if (this.quiet > 0 || this.focus.now.p < 4) return;
    const say = (k: string, text: string, tone = 'good') => { if (this.told.has(k)) return false; this.told.add(k); this.quiet = 14; this.notes.post({ text, tone, p: 5, key: 'goal' }); return true; };
    if (g.best > 0 && x > g.best && !this.told.has('new')) { this.told.add('new'); this.quiet = 14; this.notes.post({ text: t('mvNew'), sub: money(x), tone: 'green', p: 5, key: 'goal' }); this.audio.play('fanfare'); return; }
    if (g.friend) { if (x > g.friend.score) { if (say('won', t('mvFriendWon', g.friend.name))) return; } else if (g.friend.score - x < Math.max(6_000, g.friend.score * 0.22) && x > 0 && say('friend', t('mvFriend', money(g.friend.score - x), g.friend.name), 'info')) return; }
    if (g.best > 0 && x < g.best && g.best - x < Math.max(8_000, g.best * 0.2) && say('best', t('mvBest', money(g.best - x)), 'info')) return;
    if (g.top > 0) { if (x > g.top) say('in', t('mvTopIn')); else if (g.top - x < Math.max(10_000, g.top * 0.3) && x > 0) say('top', t('mvTop', money(g.top - x)), 'info'); }
  }

  // ------------------------------------------------------------- every lens near you
  private cameras() {
    const s = this.s, w = this.w, o = w.officer, act = !!s.risky, l = s.witnesses.list.filter((n) => n.kind !== 'under' && (n.rec || n.st === 'raise') && s.witnesses.dist(n) < 46).sort((a, b) => Number(b.sees) - Number(a.sees) || s.witnesses.dist(a) - s.witnesses.dist(b)), W = innerWidth, H = innerHeight;
    this.warn.forEach((q, i) => {
      const n = l[i] ?? null; if (q.el.hidden === !!n) q.el.hidden = !n; if (!n) return; const p = this.r.project(n.x, n.y + (n.kind === 'drone' ? 0.6 : 0.75), n.z), d = s.witnesses.dist(n); if (q.n !== n) { q.n = n; q.el.querySelector('svg')!.replaceWith(icon(n.kind === 'drone' ? 'drone' : n.kind === 'tv' ? 'cam' : 'phone', 20)); }
      cls(q.el, 'rec', n.rec); cls(q.el, 'sees', n.sees); cls(q.el, 'act', n.sees && act); setText(q.el.lastElementChild!, n.rec ? `${num(Math.round(d))}${L() ? 'm' : 'মি'}` : '…'); let x = p.x, y = p.y - 16; const on = p.ok && p.x > 30 && p.x < W - 30 && p.y > this.top - 14 && p.y < H - 40;
      if (!on) { const rel = Math.atan2(n.x - o.x, n.z - o.z) - this.r.camera.yaw, sx = -Math.sin(rel), sy = -Math.cos(rel), k = Math.min((W / 2 - 50) / Math.max(0.01, Math.abs(sx)), (H / 2 - 64) / Math.max(0.01, Math.abs(sy))); x = W / 2 + sx * k; y = H / 2 + sy * k; } cls(q.el, 'edge', !on);
      q.el.style.transform = `translate(${clamp(x, 36, W - 36)}px,${clamp(y, this.top, H - 30)}px)`;
    });
  }

  // ------------------------------------------------------------- the car in front of you
  private desk() {
    const s = this.s, c = this.w.cases, v = c.focus, d = s.deal, show = !!v && !!d && !this.isModal; if (!show || !v || !d) { if (this.card) { this.card.remove(); this.card = null; this.cardKey = ''; } return; }
    const ev = v.ev & v.off, busy = !!s.act || !!c.act, k = `${v.i}.${v.gen}.${ev}.${v.docsSeen}.${d.offer}.${d.asked}.${d.filming}.${this.size}.${this.more}.${busy}.${getLang()}`; if (k === this.cardKey) return; const fresh = !this.cardKey.startsWith(`${v.i}.${v.gen}.`); this.cardKey = k; this.card?.remove(); this.build(v, ev, busy, fresh);
  }
  private build(v: Vehicle, ev: number, busy: boolean, fresh: boolean) {
    const d = this.s.deal!, w = this.w, list = maskToList(ev);
    this.card = h(`div.sv-card${busy ? '.busy' : ''}${fresh ? '.fresh' : ''}`, {}, h('header', {}, h('b', {}, v.role === 'vip' ? t('beat_vip') : vehicleName(v.type, v.boss)), h('small', {}, v.off & (1 << 16) && ev & (1 << 16) ? '— — —' : `ঢাকা ${bnDigits(plateNumber(v.plate))}`)),
      h('div.sv-info', {}, h('div.sv-off', {}, ...(list.length ? list.map((i) => h('span', {}, OFFENSE_TEXT[OFFENSES[i].id][L()])) : [h('span.none', {}, t(v.docsSeen ? 'pClean' : 'pNone'))])),
        d.offer ? h('p.offer', {}, h('b', {}, t('svOfferL', money(d.offer))), h('span', {}, ` ${t('svOfferH')}`)) : null),
      d.filming ? h('p.bad', {}, t('svFilming')) : d.clue ? h('p.clue', {}, `${t('svClue')}: ${t(d.clue)}`) : null,
      // the sizes take the place of the row they were opened from, so the panel never grows over the street
      this.more ? h('div.sv-fake', {}, ...([0, 1, 2] as const).map((i) => h(`button${i === this.size ? '.on' : ''}`, { disabled: busy, 'aria-pressed': String(i === this.size), onclick: () => { this.size = i; } }, t(`svF${i}`), h('b', {}, `৳${num(group(d.fakes[i]))}`))), h('button.shut', { 'aria-label': t('back'), onclick: () => { this.more = false; } }, icon('x', 18)))
        : h('div.sv-deal', {}, h('button', { disabled: busy || d.asked >= 3, onclick: () => w.send({ k: 'haggle' }) }, icon('hand', 18), t(d.offer ? 'svHaggle' : 'svAsk')), h('button.more', { disabled: busy, onclick: () => { this.more = true; } }, icon('fake', 18), t('svMore'))),
      h('div.sv-law', {}, h('button', { disabled: busy || v.docsSeen, onclick: () => w.send({ k: 'docs' }) }, icon('docs', 18), t('pDocs')), h('button.go', { disabled: busy, onclick: () => w.send({ k: 'release' }) }, icon('go', 18), t('pRelease'))));
    this.root.append(this.card);
  }
  private question() {
    const p = this.s.prompt, k = p ? `${p.id}.${p.max}.${p.x}.${getLang()}` : ''; if (k !== this.askKey) {
      this.askKey = k; this.arm = null; this.ask?.remove(); this.ask = null; if (p) {
        this.askAt = performance.now(); this.ask = h(`div.sv-ask.q-${p.id}`, { role: 'dialog', 'aria-label': t(`p_${p.id}`) }, h('b', {}, t(`p_${p.id}`)), p.info.length ? h('ul', {}, ...p.info.map((x) => h('li', {}, t(x)))) : null,
          h('div.o', {}, ...p.opts.map((o, i) => { const risky = o.tone === 'tea', b = h(`button.btn.${risky ? 'tea' : o.tone ?? 'cream'}${risky ? '.risky' : ''}`, {}, h('i.fill'), h('kbd', {}, num(i + 1)), h('span', {}, t(`o_${o.k}`), risky ? h('small', {}, `${o.k === 'sell' && p.amount ? `≈ ${money(p.amount)}, ` : ''}${t('svHold')}`) : null)); if (risky) { b.addEventListener('pointerdown', (x) => { x.preventDefault(); this.choose(i, x.pointerId, b, true); }); b.addEventListener('contextmenu', (x) => x.preventDefault()); } else b.addEventListener('click', () => this.choose(i, 0, b, false)); return b; })), h('div.bar', {}, h('i'))); this.root.append(this.ask);
      }
    }
    if (p && this.ask) ($('.bar i', this.ask)).style.width = `${(p.t / p.max) * 100}%`;
  }
  /** Which misdeed is under way, for the button art. */
  get doing(): DirtyKind | '' { return this.s.act?.k ?? ''; }
  setScore(text: string) { setText(this.e.score, text); }
  hit() { const b = this.e.score; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); }
}
