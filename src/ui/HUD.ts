import { COMBO_TICKS, OFFENSES, POWERS, POWER_TICKS, TICK_RATE, finesFor, maskToList, streakMult, type Power } from '../../shared/rules';
import { clamp } from '../core/math';
import { LIVE_COMMENTS, PHONE_LINES, lineFor } from '../data/dialogues';
import { BOSS_TEXT, EVENT_TEXT, OFFENSE_TEXT, POWER_TEXT, STREAK_TEXT, bnDigits, clockText, dayTime, getLang, group, money, num, pair, t, vehicleName } from '../data/localization';
import { minuteOfDay, remainingSeconds } from '../game/DutyClock';
import type { Vehicle } from '../game/types';
import type { World } from '../game/World';
import { TouchControls, holdButton } from '../input/TouchControls';
import type { Renderer } from '../rendering/Renderer';
import type { Settings } from '../storage/Settings';
import type { AudioManager } from '../audio/AudioManager';
import type { VoiceManager } from '../audio/VoiceManager';
import { $, clear, cls, h, icon, setText } from './dom';
import type { Rank } from './Notices';
import { SurvivalHUD, type Goals } from './SurvivalHUD';
import { CHAOS_TEXT } from '../data/survivalText';
import { keyLabel } from '../input/KeyboardControls';

const L = () => (getLang() === 'bn' ? 0 : 1);
const CUP = '<g class="st" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M28 14c-7-8 6-11 0-20M44 12c-7-9 7-13 0-24"/></g><path d="M72 32c24-4 24 28-4 28" fill="none" stroke="#10213a" stroke-width="15"/><path d="M72 32c24-4 24 28-4 28" fill="none" stroke="#fff" stroke-width="6"/><clipPath id="cupc"><path d="M10 26h62c1 34-9 56-31 56S9 60 10 26z"/></clipPath><path d="M10 26h62c1 34-9 56-31 56S9 60 10 26z" fill="#fff" stroke="#10213a" stroke-width="6"/><g clip-path="url(#cupc)"><g class="liq"><path d="M-10 30q12-7 25 0t25 0 25 0 25 0v70H-10z" fill="#a65324"/><path d="M-10 30q12-7 25 0t25 0 25 0 25 0v6q-12-7-25 0t-25 0-25 0-25 0z" fill="#d98a4a"/></g></g><path d="M10 26h62c1 34-9 56-31 56S9 60 10 26z" fill="none" stroke="#10213a" stroke-width="5"/>';

/** Everything drawn over the street during a duty. Reads the world; talks back only through commands. */
export class HUD {
  readonly root: HTMLElement; readonly touch: TouchControls; w: World | null = null;
  runHeld = false; brakeHeld = false; steerL = false; steerR = false;
  private e: Record<string, HTMLElement> = {}; private desk: HTMLElement | null = null; private deskKey = ''; private picked = 0; private open = false; private tray: HTMLElement | null = null; private docs: HTMLElement | null = null; private call: HTMLElement | null = null; private live: HTMLElement | null = null; private liveT = 0; private viewers = 0;
  private bubbles: { el: HTMLElement; key: unknown; at: () => { x: number; y: number; z: number } | null; t: number }[] = []; sv: SurvivalHUD | null = null; goals: Goals = { best: 0, top: 0, friend: null }; private hints = new Set<string>(); teach = false; private shown = 0; private slow = 0; private banners: (() => void)[] = []; private bannerT = 0; private off: (() => void)[] = []; private subT = 0; private map!: HTMLCanvasElement; private hold: { begin(): void; abort(): void } | null = null; private lastPower: Power = 'biryani';
  onPause: () => void = () => {}; onCamera: () => void = () => {};
  constructor(private r: Renderer, private audio: AudioManager, private voice: VoiceManager, private cfg: () => Settings) {
    this.root = $('#hud'); this.build();
    const base = $('.joy', this.root), knob = $('i', base); this.touch = new TouchControls($('.joyzone', this.root), base, knob, r.canvas);
  }
  private build() {
    const e = this.e, reg = <T extends HTMLElement>(k: string, el: T) => { e[k] = el; return el; };
    const pad = (k: string, ic: string, label: string, key: string, f?: () => void) => { const b = reg(k, h(`button.pad.p-${k}`, { 'aria-label': t(label) }, icon(ic, k === 'stop' ? 38 : 30), h('span.t', {}, t(label)), h('kbd'))); b.dataset.key = key; b.dataset.label = label; if (f) b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); this.buzz(12); f(); }); b.addEventListener('contextmenu', (ev) => ev.preventDefault()); return b; };
    const held = (b: HTMLElement, set: (v: boolean) => void) => { const s = (v: boolean) => { set(v); cls(b, 'down', v); }; b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch { /* ok */ } s(true); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, () => s(false)); return b; };
    const cup = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); cup.setAttribute('viewBox', '-4 -14 104 104'); cup.innerHTML = CUP;
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ring.setAttribute('viewBox', '0 0 68 68'); ring.innerHTML = '<circle cx="34" cy="34" r="29"/><circle cx="34" cy="34" r="29" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>';
    this.map = h('canvas.h-map', { width: 224, height: 224, 'aria-hidden': 'true' }) as unknown as HTMLCanvasElement;
    this.root.append(
      h('div.joyzone', {}, h('div.joy', {}, h('i', {}, icon('move', 30)))),
      reg('money', h('div.plate.h-money', {}, h('small'), h('b', {}, '৳০'))),
      reg('time', h('div.plate.h-time', {}, h('small'), h('b'), h('div', {}, reg('sun', h('span')), reg('now', h('span'))))),
      reg('stam', h('div.stam', {}, h('i'))),
      reg('combo', h('div.h-combo.none', {}, ring as unknown as HTMLElement, h('b', {}, '×১', h('small')))),
      h('button.h-pause', { 'aria-label': t('pause'), onclick: () => this.onPause() }, icon('pause', 24)),
      reg('tea', h('button.h-tea', { 'aria-label': t('hTea'), onclick: () => this.toggleTray() }, cup as unknown as HTMLElement, h('em'))), reg('pow', h('div.h-pow')),
      h('div.h-side', {}, reg('rep', h('div.gauge', {}, icon('heart', 19), h('div.bar', {}, h('i')))), reg('sus', h('div.gauge.sus', {}, icon('eye', 19), h('div.bar', {}, h('i')))), reg('press', h('div.press', { hidden: true }, icon('cam', 21), h('span'), h('i'))), reg('chase', h('div.chase', { hidden: true }, h('div', {}, h('b'), h('span')), h('div.bar', {}, h('i')), h('div.bar.hold', {}, h('i'))))),
      this.map, reg('arrow', h('div.arrow', {}, icon('gas', 56), h('b'))), reg('subs', h('div.subs')),
      h('div.pads', {}, pad('stop', 'hand', 'bStop', 'stop'), pad('whistle', 'whistle', 'bWhistle', 'whistle', () => this.w?.send({ k: 'whistle' })), pad('bike', 'bike', 'bBike', 'bike', () => this.w?.send({ k: 'mount' })), pad('run', 'run', 'bRun', 'run'), pad('siren', 'siren', 'bSiren', 'siren', () => this.w?.send({ k: 'siren' })), pad('gate', 'gate', 'bGate', 'interact', () => this.w?.send({ k: 'gate' }))),
    );
    e.stop.classList.add('big');
    held(e.stop, (v) => { if (this.w?.officer.mode === 'bike') this.brakeHeld = v; else if (v) { this.buzz(12); this.w?.send({ k: 'stop' }); } if (!v) this.brakeHeld = false; });
    held(e.run, (v) => (this.runHeld = v));
    this.relabel();
  }
  relabel() {
    const e = this.e, bike = this.w?.officer.mode === 'bike', keys = this.cfg().keys;
    setText(e.money.firstElementChild!, t('hMoney')); setText(e.time.firstElementChild!, t('hLeft')); setText(e.tea.querySelector('em')!, t('hTea2'));
    for (const k of ['stop', 'whistle', 'bike', 'run', 'siren', 'gate']) { const l = bike && k === 'stop' ? 'bBrake' : bike && k === 'run' ? 'bGo' : bike && k === 'bike' ? 'bOff' : e[k].dataset.label!; setText($('.t', e[k]), t(l)); e[k].setAttribute('aria-label', t(l)); setText($('kbd', e[k]), keyLabel(keys[(bike && k === 'run' ? 'forward' : e[k].dataset.key) as 'stop'])); }
    const swap = (k: string, n: string, s: number) => { if (e[k].dataset.ic !== n) { e[k].dataset.ic = n; e[k].querySelector('svg')!.replaceWith(icon(n, s)); } }; swap('stop', bike ? 'brake' : 'hand', 38); swap('run', bike ? 'gas' : 'run', bike ? 40 : 30);
  }
  private buzz(ms: number | number[]) { if (this.cfg().vibrate) try { navigator.vibrate?.(ms); } catch { /* unsupported */ } }

  attach(w: World) {
    this.detach(); this.w = w; this.root.hidden = false; this.shown = 0; cls(this.root, 'sv', !!w.sv); this.hints.clear();
    if (w.sv) { this.sv = new SurvivalHUD(w, this.r, this.audio, this.cfg, { buzz: (x) => this.buzz(x) }); this.sv.goals = this.goals; this.sv.zone.append(this.e.subs); this.root.prepend(this.sv.root); sink = (text, tone) => this.sv?.notes.post({ text, tone, p: 4 }); }
    this.applySettings(); this.relabel();
    const on = <K extends Parameters<World['on']>[0]>(k: K, f: Parameters<World['on']>[1]) => this.off.push(w.on(k as 'case', f as never));
    on('say', ((p: { v: Vehicle | null; cat: string; who?: string }) => this.say(p.v, p.cat, p.who)) as never);
    if (w.sv) this.listen(w, on as never);
    on('pop', ((p: { text: string; delta?: number; tone: string }) => this.pop(t(p.text), p.delta, p.tone)) as never);
    on('toast', ((p: { key: string; tone: string; a?: string | number }) => { if (w.sv) { const r = TOAST[p.key] ?? (p.key.startsWith('cam_') ? 3 : 4); if (r) this.sv?.notes.post({ text: t(`t_${p.key}`, String(p.a ?? '')), tone: p.tone, p: r, key: p.key.startsWith('cam_') ? 'cam' : p.key }); if (p.key.startsWith('cam_')) this.buzz(30); return; } const a = p.key === 'docsFound' ? String(p.a).split(',').map((k) => OFFENSE_TEXT[k as 'HELMET'][L()]).join(', ') : String(p.a ?? ''); toast(t(`t_${p.key}`, a), p.tone); if (p.key === 'pressNear') this.buzz([40, 60, 40]); }) as never);
    on('case', ((c: { delta: number; mult: number; boss: number; streak: number; tier: boolean; fake: boolean }) => {
      this.pop(c.fake ? t(w.sv && w.sv.doing !== 'fake' ? `pay_${w.sv.doing}` : 'pFake') : c.boss >= 0 ? BOSS_TEXT[c.boss][L() * 2] : c.mult > 1 ? `${t('hStreak')} ×${num(c.mult)}` : '', c.delta, c.boss >= 0 ? 'gold' : c.fake ? 'info' : 'good'); this.buzz(c.fake ? [20, 40, 20] : 35);
      if (c.tier || c.streak === 1 || c.streak === 2) { const s = STREAK_TEXT.find(([n]) => c.streak >= n); if (s && !c.fake && (!w.sv || c.streak >= 3)) this.banner(String(s[1 + L()]), c.streak > 1 ? `×${num(streakMult(c.streak))}` : '', 'green'); }
    }) as never);
    on('streakBreak', ((p: { shielded: boolean }) => { toast(t(p.shielded ? 'shielded' : 'broke'), p.shielded ? 'good' : 'bad'); }) as never);
    on('boss', ((p: { i: number; phase: string }) => { const b = BOSS_TEXT[p.i], k = L() * 2; if (p.phase === 'spawn') this.banner(b[k], b[k + 1], 'red', 4); else if (p.phase === 'caught') this.banner(b[k], t('chaseWin'), 'green'); else toast(t('bossGone'), 'info'); }) as never);
    on('event', ((p: { id: keyof typeof EVENT_TEXT; on: boolean }) => { if (p.on && !(w.sv && ASKED.has(p.id))) { const x = CHAOS_TEXT[p.id] ?? EVENT_TEXT[p.id], k = L() * 2; if (!x) return; this.banner(x[k], x[k + 1], p.id === 'ambulance' ? 'red' : 'navy', 4); } }) as never);
    on('mission', ((p: { phase: string }) => { if (p.phase === 'fail') toast(t('ambFail'), 'bad'); }) as never);
    on('chase', ((p: { phase: string }) => { if (p.phase === 'offer') { if (!w.sv) this.banner(t(w.officer.mode === 'bike' ? 'chaseGo' : 'chaseOffer'), '', 'red'); } else if (p.phase === 'win') toast(t('chaseWin'), 'good'); else if (p.phase === 'fail') toast(t('chaseFail'), 'bad'); }) as never);
    on('live', ((p: { on: boolean }) => { this.live?.remove(); this.live = null; if (p.on) { this.viewers = 4000 + Math.floor(Math.random() * 14000); this.live = h('div.livebox', {}, h('b', {}, '')); this.root.append(this.live); this.liveT = 0; } }) as never);
    on('docs', ((p: { on: boolean }) => { this.docs?.remove(); this.docs = null; if (p.on) this.showDocs(); }) as never);
    on('phone', ((p: { on: boolean }) => { this.call?.remove(); this.call = null; if (p.on) this.showCall(); }) as never);
    on('crash', (() => this.buzz([80, 40, 120])) as never);
  }
  detach() { for (const f of this.off) f(); this.off = []; this.w = null; sink = null; this.lastPop = null; if (this.sv) this.root.append(this.e.subs); setText(this.e.subs, ''); this.subT = 0; this.voice.limit = 9; this.sv?.dispose(); this.sv = null; this.root.hidden = true; for (const x of [this.desk, this.tray, this.docs, this.call, this.live]) x?.remove(); this.desk = this.tray = this.docs = this.call = this.live = null; this.deskKey = ''; for (const b of this.bubbles) b.el.remove(); this.bubbles = []; this.banners = []; this.bannerT = 0; $('#toasts').replaceChildren(); this.root.querySelectorAll('.banner,.pop').forEach((b) => b.remove()); this.root.classList.remove('busy', 'ride', 'modal'); this.touch.reset(); this.runHeld = this.brakeHeld = this.steerL = this.steerR = false; }
  applySettings() { const s = this.cfg(); cls(this.root, 'left', s.left); this.map.hidden = !s.minimap; }
  keyboardMode(on: boolean) { cls(this.root, 'keys', on); }

  // ------------------------------------------------------------- feedback
  private at = performance.now(); private lastPop: { el: HTMLElement; sum: number; at: number; off: number } | null = null;
  pop(text: string, delta: number | undefined, tone: string) {
    const w = this.w; if (!w) return;
    // several payments in the same breath are one payment on screen
    if (w.sv) { const q = this.lastPop; if (q?.el.isConnected && delta && performance.now() - q.at < 1100 && Math.sign(q.sum) === Math.sign(delta)) { q.sum += delta; q.el.firstChild!.textContent = `${q.sum > 0 ? '+' : '−'}৳${num(group(Math.abs(q.sum)))}`; return; } if (!delta) { this.sv?.notes.post({ text, tone, p: 5 }); return; } q?.el.remove(); } const p = this.r.project(w.officer.x, 2.3, w.officer.z), el = h(`div.pop.${tone}`, {}, delta !== undefined && delta !== 0 ? `${delta > 0 ? '+' : '−'}৳${num(group(Math.abs(delta)))}` : text, delta && text ? h('small', {}, text) : null);
    el.style.transform = `translate(${clamp(p.x, 90, innerWidth - 90)}px,${clamp(p.y, this.sv ? this.sv.top + 70 : 130, Math.max(this.sv ? this.sv.top + 70 : 130, innerHeight - 120))}px)`; this.root.append(el); setTimeout(() => el.remove(), 1500); this.lastPop = { el, sum: delta ?? 0, at: performance.now(), off: 0 };
  }
  banner(a: string, b: string, tone: string, p: Rank = 5) { if (this.sv) { this.sv.notes.post({ text: a, sub: b || undefined, tone, p }); return; } this.banners.push(() => { const el = h(`div.banner.${tone}`, {}, h('b', {}, a), b ? h('span', {}, b) : null); this.root.append(el); setTimeout(() => el.remove(), 3400); }); if (this.banners.length > 2) this.banners.splice(1, 1); }
  private bubble(key: unknown, text: string, at: () => { x: number; y: number; z: number } | null, me = false) {
    const old = this.bubbles.findIndex((b) => b.key === key); if (old >= 0) { this.bubbles[old].el.remove(); this.bubbles.splice(old, 1); }
    while (this.bubbles.length > (this.sv ? 0 : 2)) this.bubbles.shift()!.el.remove();
    const el = h(`div.bubble${me ? '.me' : ''}`, {}, text); el.style.transform = 'translate(-999px,0)'; this.root.append(el); this.bubbles.push({ el, key, at, t: 3.2 });
  }
  say(v: Vehicle | null, cat: string, who?: string) {
    const w = this.w; if (!w || (v && Math.hypot(v.x - w.officer.x, v.z - w.officer.z) > 45)) return; const l = lineFor(v, cat); if (!l) return; const text = l.text[L()], o = w.officer;
    if (v && !this.sv?.panel) { const g = v.gen; this.bubble(v, text, () => (v.on && v.gen === g ? { x: v.x, y: v.spec.h + 0.5, z: v.z } : null)); } else if (who === 'officer' && !this.sv?.panel) this.bubble('me', text, () => ({ x: o.x, y: 2.15, z: o.z }), true);
    this.voice.speak(text, l.clip, { pitch: v ? 0.75 + ((v.i * 37) % 10) * 0.09 : 1.4, vol: v ? clamp(1.15 - Math.hypot(v.x - o.x, v.z - o.z) / 60, 0.45, 1) : 1 }); if (!w.sv ? !!l.clip : !v && who !== 'officer' || (!!v && (this.sv?.panel || !this.r.project(v.x, 1.5, v.z).ok))) { setText(this.e.subs, `${who === 'chief' ? (L() ? 'Control: ' : 'কন্ট্রোল: ') : ''}${text}`); this.subT = Math.max(2.6, (l.clip?.sec ?? 2) + 0.8); } if (!w.sv && (['excuse', 'innocent', 'fakeAngry', 'docWrong', 'escaped'].includes(cat) || !v)) { setText(this.e.subs, `${who === 'chief' ? (L() ? 'Control: ' : 'কন্ট্রোল: ') : ''}${text}`); this.subT = 3; }
  }
  /** Somebody on the pavement speaks up. */
  private shout(id: number, cat: string) {
    const w = this.w, l = lineFor(null, cat); if (!w || !l) return; const a = w.sv!.actors.list.find((x) => x.id === id), text = l.text[L()], d = a ? Math.hypot(a.x - w.officer.x, a.z - w.officer.z) : 8; if (d > 48) return;
    if (a && !this.sv?.panel) this.bubble(a, text, () => (a.on ? { x: a.x, y: 2.15, z: a.z } : null)); const said = this.voice.speak(text, l.clip, { vol: clamp(1.15 - d / 55, 0.4, 1) }); if (!a || (said && (this.sv?.panel || !this.r.project(a.x, 1.5, a.z).ok))) { setText(this.e.subs, text); this.subT = Math.max(2.4, (l.clip?.sec ?? 2) + 0.7); }
  }
  /** Reactions that only the survival season produces. */
  private listen(w: World, on: (k: string, f: (p: never) => void) => void) {
    const roll = (p: number, cat: string) => { if (Math.random() < p) this.say(null, cat, 'officer'); };
    on('shout', ((p: { id: number; cat: string }) => this.shout(p.id, p.cat)) as never);
    on('bank', ((p: { amount: number; note: string }) => { this.sv?.notes.post({ text: L() ? `${money(p.amount)} received` : `${money(p.amount)} জমা হয়েছে`, sub: t(p.note), tone: 'bank', p: 2, key: 'bank', wait: 6 }); this.buzz([30, 40, 30]); }) as never);
    on('beat', ((p: { id: string; n?: number }) => {
      // thieves, a stolen bike, the crowd and the happy hour are already the objective line; saying them twice helps nobody
      const B: Record<string, [string, Rank]> = { vip: ['navy', 4], vipBooked: ['green', 5], shamBusted: ['green', 5], combo: ['green', 5], escaped: ['green', 5], jobLow: ['red', 1], cup: ['good', 5] }; if (B[p.id]) this.sv?.notes.post({ text: t(`beat_${p.id}`), tone: B[p.id][0], p: B[p.id][1], key: p.id });
      if (p.id === 'crowd') { roll(1, 'oRun'); this.buzz([60, 40, 60]); } if (p.id === 'bikeStolen' || p.id === 'grab!') this.buzz([80, 40, 80]);
    }) as never);
    on('sound', ((p: { id: string }) => { if (p.id === 'hum') roll(1, 'oLook'); else if (p.id === 'snore') roll(1, 'oSleep'); else if (p.id === 'paper') roll(0.35, 'oDocs'); else if (p.id === 'whistle' && w.cases.target) roll(0.3, 'oStop'); }) as never);
    on('toast', ((p: { key: string }) => { if (p.key.startsWith('cam_')) { if (this.teach && !this.hints.has('hint1')) { this.hints.add('hint1'); this.sv?.notes.post({ text: t('hint1'), tone: 'navy', p: 3, key: 'cam', show: 4 }); } roll(0.2, 'oCam'); } }) as never); on('power', (() => roll(0.6, 'oTea')) as never);
    on('case', ((c: { fake: boolean }) => { this.sv?.hit(); if (!c.fake) roll(0.16, 'oCase'); }) as never);
  }

  // ------------------------------------------------------------- tea tray
  toggleTray() {
    const w = this.w; if (!w) return; if (this.tray) { this.tray.remove(); this.tray = null; return; } if (!w.engine.canPower()) return;
    this.tray = h('div.tray', {}, ...this.snacks(w).map((p) => h('button', { onclick: () => this.drink(p) }, icon(p, 38), pair(POWER_TEXT[p].n), h('small', {}, pair(POWER_TEXT[p].d))))); this.root.append(this.tray);
  }
  private snacks(w: World): readonly Power[] { return w.sv ? w.sv.menu.map((i) => POWERS[i]) : POWERS.slice(0, 8); }
  drink(p: Power) { this.lastPower = p; this.w?.send({ k: 'power', p }); this.tray?.remove(); this.tray = null; this.buzz(25); }
  teaKey() { if (this.tray) this.drink(this.w && this.snacks(this.w).includes(this.lastPower) ? this.lastPower : this.w ? this.snacks(this.w)[0] : this.lastPower); else this.toggleTray(); }
  digit(n: number, down = true) { if (!down) { this.sv?.digit(n, false); return; } if (this.docs && this.w) { this.w.send({ k: 'docpick', i: n <= 5 ? n - 1 : 5 }); return; } if (this.call && n <= 3) { this.w?.send({ k: 'phone', i: (n - 1) as 0 | 1 | 2 }); return; } if (this.tray && this.w) { const p = this.snacks(this.w)[n - 1]; if (p) this.drink(p); return; } this.sv?.digit(n); }

  // ------------------------------------------------------------- case desk
  private updateDesk(w: World) {
    if (w.sv) return;
    const c = w.cases, v = c.focus ?? c.act?.v ?? null, show = !!v && !c.docs && !w.over; cls(this.root, 'busy', !!v || !!c.docs);
    if (!show || !v) { if (this.desk) { this.hold?.abort(); this.desk.remove(); this.desk = null; this.deskKey = ''; } return; }
    if (c.act) {
      const k = `act${c.act.k}${c.act.charges}`; if (this.deskKey !== k) { this.deskKey = k; this.desk?.remove(); const fake = c.act.k === 'fake'; this.desk = h('div.desk', {}, h('div.work', {}, h('span', {}, t(fake ? 'pFaking' : c.act.k === 'docs' ? 'pChecking' : 'pWriting')), h('div.bar', {}, h('i')), fake ? h('button.btn.sm.white', { onclick: () => w.send({ k: 'cancel' }) }, icon('x', 18), t('cancel')) : null)); this.root.append(this.desk); }
      ($('.bar i', this.desk!)).style.width = `${(c.act.t / c.act.len) * 100}%`; return;
    }
    const evid = v.ev & v.off, k = `${v.i}.${v.gen}.${evid}.${v.docsSeen}.${this.picked}.${this.open}.${getLang()}`; if (k === this.deskKey) return;
    if (!this.deskKey.startsWith(`${v.i}.${v.gen}.`)) { this.picked = evid; this.open = false; } else { const before = Number(this.deskKey.split('.')[2]); if (before !== evid && !Number.isNaN(before)) this.picked |= evid; }
    this.deskKey = `${v.i}.${v.gen}.${evid}.${v.docsSeen}.${this.picked}.${this.open}.${getLang()}`; this.renderDesk(w, v, evid);
  }
  private renderDesk(w: World, v: Vehicle, evid: number) {
    this.hold?.abort(); this.desk?.remove(); const sel = this.picked, guess = sel & ~evid, total = finesFor(sel), keys = this.cfg().keys, kb = this.root.classList.contains('keys');
    const chip = (i: number) => { const on = !!(sel & (1 << i)), known = !!(evid & (1 << i)); return h(`button.charge${on ? '.on' : ''}${known ? '' : '.guess'}`, { 'aria-pressed': String(on), onclick: () => { this.picked ^= 1 << i; this.audio.play('ui'); } }, OFFENSE_TEXT[OFFENSES[i].id][L()], h('i', {}, `৳${num(group(OFFENSES[i].fine))}`)); };
    const list = maskToList(evid), rest = this.open ? OFFENSES.map((_, i) => i).filter((i) => !(evid & (1 << i))) : maskToList(sel & ~evid), lab = (s: string, a: keyof Settings['keys']) => (kb ? `${s} (${keyLabel(keys[a])})` : s);
    const caseB = h(`button.btn.${guess ? 'fakeb.hold' : 'red'}`, { disabled: !sel }, icon('stamp', 24), h('span', {}, lab(t('pCase'), 'case'), h('small', { style: 'display:block;font-size:14px;line-height:1.1' }, guess ? t('pHold') : `৳${num(group(total))}`)));
    if (guess) holdButton(caseB, 650, { start: () => (w.cases.fakeHold = true), cancel: () => (w.cases.fakeHold = false), done: () => w.send({ k: 'case', charges: sel }) }); else caseB.addEventListener('click', () => w.send({ k: 'case', charges: sel }));
    const fake = h('button.btn.fakeb.hold', {}, icon('fake', 24), h('span', {}, lab(t('pFake'), 'fake'), h('small', {}, t('pHold')))); this.hold = holdButton(fake, 650, { start: () => { w.cases.fakeHold = true; this.audio.play('tick'); }, cancel: () => (w.cases.fakeHold = false), done: () => w.send({ k: 'fake' }) });
    this.desk = h(`div.desk${this.open ? '.open' : ''}`, {}, h('header', {}, h('span', {}, vehicleName(v.type, v.boss)), h('small', {}, v.off & (1 << 16) && evid & (1 << 16) ? '— — —' : `ঢাকা ${bnDigits(plateOf(v))}`)),
      list.length || rest.length ? h('div.charges', {}, ...list.map(chip), ...rest.map(chip)) : null,
      guess ? h('p.warn', {}, t('pUnproved')) : !list.length ? h('p', {}, t(v.docsSeen ? 'pClean' : 'pNone')) : null,
      h('div.acts', {}, h('button.btn', { disabled: v.docsSeen, onclick: () => w.send({ k: 'docs' }) }, icon('docs', 24), lab(t('pDocs'), 'interact')), caseB, fake, h('button.btn.green', { onclick: () => w.send({ k: 'release' }) }, icon('go', 24), lab(t('pRelease'), 'release'))),
      h('button.more', { onclick: () => (this.open = !this.open) }, t(this.open ? 'pLess' : 'pMore')));
    this.root.append(this.desk);
  }
  /** Keyboard shortcuts for the open desk. */
  key(a: string, down: boolean) {
    const w = this.w; if (!w) return; const f = w.cases.focus;
    if (this.sv) { if (a === 'interact' && this.docs && down) w.send({ k: 'docpick', i: 5 }); else this.sv.key(a, down); return; }
    if (a === 'fake') { if (down) this.hold?.begin(); else this.hold?.abort(); return; } if (!down) return;
    if (a === 'interact') { if (this.docs) w.send({ k: 'docpick', i: 5 }); else if (f) w.send({ k: 'docs' }); else if (w.missions.nearGate() >= 0) w.send({ k: 'gate' }); }
    else if (a === 'case' && f) { const sel = this.picked; if (sel & ~(f.ev & f.off)) toast(t('pUnproved'), 'warn'); else w.send({ k: 'case', charges: sel }); }
    else if (a === 'release' && f) w.send({ k: 'release' });
  }
  private showDocs() {
    const w = this.w!, d = w.cases.docs!; const line = (k: string, v: string) => h('span', { style: 'display:block' }, `${t(k)}: ${v}`), names: [string, string][] = [['মফিজ উদ্দিন', 'Mofiz Uddin'], ['কুদ্দুস মিয়া', 'Kuddus Mia'], ['জরিনা বেগম', 'Jorina Begum'], ['আবুল হাশেম', 'Abul Hashem'], ['রহিমা খাতুন', 'Rahima Khatun'], ['গেদু চাচা', 'Gedu Chacha'], ['পারুল আক্তার', 'Parul Akter'], ['বাদশা মিয়া', 'Badsha Mia'], ['নুরু ভাই', 'Nuru Bhai'], ['শেফালী', 'Shefali'], ['টুকু মিয়া', 'Tuku Mia'], ['মন্টু শেখ', 'Montu Sheikh']], p2 = (n: number) => String(n).padStart(2, '0');
    this.docs = h('div.dossier', {}, h('header', {}, h('h3', {}, t('dTitle')), h('span', {}, `${t('dPlate')}: ঢাকা ${bnDigits(d.plate)}`), h('span', {}, `${t('dClass')}: ${t(d.cls)}`), h('span', {}, `${t('dToday')}: ${num(`${p2(d.month)}/${d.year}`)}`)),
      h('div.papers', {}, ...d.docs.map((x, i) => (x.missing ? h('button.doc.miss', { onclick: () => w.send({ k: 'docpick', i }) }, h('b', {}, t(x.kind)), t('dMissing')) : h('button.doc', { onclick: () => w.send({ k: 'docpick', i }) }, h('b', {}, t(x.kind)), x.kind === 'license' || x.kind === 'registration' ? line('dHolder', pair(names[x.holder])) : null, x.kind === 'license' ? null : line('dReg', bnDigits(x.reg)), x.kind === 'plate' ? null : line('dClass', t(x.cls)), x.kind === 'plate' ? null : line('dUntil', num(`${p2(x.day)}/${p2(x.month)}/${x.year}`)))))),
      h('button.btn.green', { style: 'width:100%', onclick: () => w.send({ k: 'docpick', i: 5 }) }, icon('check', 22), t('dOk')), h('div.bar', { style: 'margin-top:8px;height:8px' }, h('i')));
    this.root.append(this.docs);
  }
  private showCall() { const w = this.w!, l = PHONE_LINES[Math.floor(Math.random() * PHONE_LINES.length)][L()]; this.call = h('div.call', {}, h('small', {}, t('phIn')), h('b', {}, t('phFrom')), h('p', {}, l), ...[0, 1, 2].map((i) => h(`button.btn.${['red', 'green', 'cream'][i]}`, { onclick: () => w.send({ k: 'phone', i: i as 0 | 1 | 2 }) }, t(`ph${i}`))), h('div.bar', {}, h('i'))); this.root.append(this.call); this.voice.say(l, 0.62, true); setText(this.e.subs, `${t('phFrom')}: ${l}`); this.subT = 4; this.buzz([200, 100, 200]); }

  // ------------------------------------------------------------- per frame
  frame(_dt: number) {
    // Words are timed by the clock on the wall. The picture's own time is capped, so on a slow phone messages used to outstay their welcome.
    const w = this.w, at = performance.now(), dt = Math.min(1, Math.max(0, (at - this.at) / 1000)); this.at = at; if (!w) return;
    for (let i = this.bubbles.length - 1; i >= 0; i--) { const b = this.bubbles[i]; b.t -= dt; if (b.t <= 0 || !b.at()) { b.el.remove(); this.bubbles.splice(i, 1); continue; } { const q = b.at()!, p = this.r.project(q.x, q.y, q.z); b.el.style.transform = p.ok ? `translate(${this.sv ? (innerWidth > innerHeight ? clamp(p.x, 180, innerWidth - 450) : clamp(p.x, 12, innerWidth - 235)) : clamp(p.x, 12, innerWidth - 235)}px,${this.sv ? clamp(p.y - 58, this.sv.top, Math.max(this.sv.top, innerWidth > innerHeight ? innerHeight - 110 : innerHeight - 290)) : clamp(p.y - 58, 96, innerHeight - 190)}px)` : 'translate(-999px,0)'; } }
    if ((this.subT -= dt) < 0) setText(this.e.subs, '');
    if ((this.bannerT -= dt) <= 0 && this.banners.length) { this.banners.shift()!(); this.bannerT = 3.2; }
    if (this.shown !== w.engine.score) { const d = w.engine.score - this.shown, s = Math.sign(d) * Math.max(Math.ceil(Math.abs(d) * Math.min(1, dt * 9)), 1); this.shown = Math.abs(s) >= Math.abs(d) ? w.engine.score : this.shown + s; setText(this.e.money.lastElementChild!, money(this.shown)); this.sv?.setScore(money(this.shown)); }
    if (this.docs && w.cases.docs) ($('.bar i', this.docs)).style.width = `${(w.cases.docs.t / 11) * 100}%`; if (this.call && w.cases.phone) ($('.bar i', this.call)).style.width = `${(w.cases.phone.t / 8) * 100}%`;
    this.updateDesk(w); this.sv?.frame(dt);
    // speech is the first thing to go when something matters more, on screen and in the ear
    if (this.sv) { const g = this.sv.gate, off = g < 4 || !!this.sv.notes.showing; if (this.e.subs.hidden !== off) this.e.subs.hidden = off; for (const b of this.bubbles) b.el.hidden = g < 3 || this.sv.panel; this.voice.limit = g === 1 ? 2 : g === 2 ? 4 : this.cfg().calm ? 4 : 9; if (this.tray && this.sv.focus.modal) { this.tray.remove(); this.tray = null; } }
    this.pointer(w);
    if ((this.slow -= dt) > 0) return; this.slow = 0.09; this.tickSlow(w);
  }
  private tickSlow(w: World) {
    const e = this.e, en = w.engine, left = remainingSeconds(w.tick), ride = w.officer.mode === 'bike';
    if (!w.sv) { setText(e.time.children[1], clockText(left)); cls(e.time, 'low', left <= 30); } setText(e.now, dayTime(minuteOfDay(w.shift, w.tick))); if (e.sun.dataset.s !== w.shift) { e.sun.dataset.s = w.shift; clear(e.sun).append(icon(w.shift === 'day' ? 'sun' : 'moon', 15)); }
    if (!w.sv && left <= 10 && left > 0 && Math.ceil(left) !== Number(e.time.dataset.b)) { e.time.dataset.b = String(Math.ceil(left)); this.audio.play('tick'); }
    cls(e.combo, 'none', en.streak === 0); cls(e.combo, 'hot', en.combo < 4 * TICK_RATE); const b = e.combo.querySelector('b')!; setText(b.firstChild as unknown as Element, `×${num(en.combinedMult())}`); setText(b.lastElementChild!, en.streak ? num(en.streak) : ''); e.combo.querySelectorAll('circle')[1].setAttribute('stroke-dashoffset', String(100 - (en.combo / COMBO_TICKS) * 100));
    ($('.liq', e.tea)).style.transform = `translateY(${(1 - en.tea / 100) * 50}px)`; cls(e.tea, 'full', en.canPower()); if (this.tray && !en.canPower()) { this.tray.remove(); this.tray = null; }
    const act = POWERS.filter((p) => en.until[p] > w.tick && POWER_TICKS[p] > 0).concat(en.shield ? ['porota'] : []), key = act.join(); if (e.pow.dataset.k !== key) { e.pow.dataset.k = key; clear(e.pow).append(...act.map((p) => h('div', {}, icon(p, 26), h('span'), h('i')))); }
    act.forEach((p, i) => { const el = e.pow.children[i], l = (en.until[p] - w.tick) / TICK_RATE; if (p === 'porota') { setText(el.children[1], '✓'); (el.children[2] as HTMLElement).style.width = '100%'; } else { setText(el.children[1], num(Math.ceil(l))); (el.children[2] as HTMLElement).style.width = `${((l * TICK_RATE) / POWER_TICKS[p]) * 100}%`; } });
    ($('.bar i', e.rep)).style.width = `${w.rep}%`; ($('.bar i', e.sus)).style.width = `${w.suspicion}%`; e.sus.hidden = w.suspicion < 1;
    const n = w.press.nearest(), near = !w.sv && !!n && n.d < 62; e.press.hidden = !near; if (n && near) { const rec = w.press.watching(); cls(e.press, 'rec', rec); cls(e.press, 'on', n.van.rec && !rec); setText(e.press.children[1], rec ? t('hRec') : `${t('hPress')} ${num(Math.round(n.d))} ${L() ? 'm' : 'মি'}`); }
    const ch = w.chase, am = w.missions; e.chase.hidden = !!w.sv || (!ch.v && !am.active && !w.breakdown); const [hd, bar, hold] = [e.chase.children[0], e.chase.children[1].firstElementChild as HTMLElement, e.chase.children[2] as HTMLElement]; hold.hidden = !ch.engaged && !(w.breakdown && !am.active);
    if (am.active) { setText(hd.children[0], EVENT_TEXT.ambulance[L() * 2].split('!')[0]); setText(hd.children[1], num(Math.ceil(am.left))); bar.style.width = `${(am.left / 30) * 100}%`; }
    else if (ch.v) { setText(hd.children[0], `${ch.engaged ? t('hChase') : t('bBike')} • ${num(Math.round(ch.dist))} ${L() ? 'm' : 'মি'}`); setText(hd.children[1], num(Math.ceil(ch.left))); bar.style.width = `${(ch.left / ch.max) * 100}%`; (hold.firstElementChild as HTMLElement).style.width = `${ch.hold * 100}%`; }
    else if (w.breakdown) { setText(hd.children[0], t('push')); setText(hd.children[1], ''); bar.style.width = '100%'; (hold.firstElementChild as HTMLElement).style.width = `${w.breakdownPush * 100}%`; }
    if (this.root.classList.contains('ride') !== ride) { cls(this.root, 'ride', ride); this.relabel(); this.brakeHeld = false; }
    e.siren.hidden = !ride; cls(e.siren, 'on', w.bike.siren); e.gate.hidden = am.nearGate() < 0; cls(e.bike, 'on', !ride && w.player.canMount()); const st = w.officer.stamina; (e.stam.firstElementChild as HTMLElement).style.width = `${st}%`; e.stam.style.opacity = !ride && st < 97 ? '1' : '0';
    if (this.live) { this.viewers += Math.floor(Math.random() * 60 - 14); setText(this.live.firstElementChild!, t(w.sv ? 'svLiveN' : 'liveOn', num(group(this.viewers)))); if (!w.sv && (this.liveT -= 0.09) <= 0) { this.liveT = 1.5 + Math.random(); const c = LIVE_COMMENTS[Math.floor(Math.random() * LIVE_COMMENTS.length)]; this.live.append(h('div', {}, h('i', {}, ['রনি', 'মিতু', 'শাওন', 'জুঁই', 'বাপ্পি', 'তিশা'][Math.floor(Math.random() * 6)]), c[L()])); while (this.live.children.length > 5) this.live.children[1].remove(); } }
    if (!this.map.hidden) this.drawMap(w);
  }
  /** Screen-edge pointer to the chase target, ambulance, boss or a far-away motorcycle. */
  private pointer(w: World) {
    const a = this.e.arrow, o = w.officer; let tx = 0, tz = 0, on = false, col = '#ef3340';
    if (w.chase.v) { tx = w.chase.v.x; tz = w.chase.v.z; on = true; if (!w.chase.engaged && o.mode === 'foot') { tx = w.bike.x; tz = w.bike.z; col = '#ffd23f'; } } else if (w.missions.amb) { tx = w.missions.amb.x; tz = w.missions.amb.z; on = true; col = '#4fc8ff'; } else if (w.bosses.v?.on) { tx = w.bosses.v.x; tz = w.bosses.v.z; on = true; } else if (w.breakdown) { tx = w.breakdown.x; tz = w.breakdown.z; on = true; col = '#12e07a'; }
    // in survival the arrow always belongs to the objective line, and to nothing else
    if (this.sv) { const m = this.sv.focus.now.at; on = !!m && !this.sv.focus.now.modal; if (m) { tx = m.x; tz = m.z; col = { red: '#ff2a50', amber: '#ffd23f', blue: '#4fc8ff' }[m.tone]; } }
    if (!on) { if (a.style.display !== 'none') a.style.display = 'none'; return; }
    const p = this.r.project(tx, 1.2, tz), d = Math.hypot(tx - o.x, tz - o.z), rel = Math.atan2(tx - o.x, tz - o.z) - this.r.camera.yaw, W = innerWidth, H = innerHeight; if (p.ok && d < 60 && p.y > 90) { a.style.display = 'none'; return; }
    const sx = -Math.sin(rel), sy = -Math.cos(rel), k = Math.min((W / 2 - 74) / Math.max(0.01, Math.abs(sx)), (H / 2 - 92) / Math.max(0.01, Math.abs(sy))); a.style.display = 'grid'; a.style.color = col; a.style.transform = `translate(${W / 2 + sx * k}px,${H / 2 + sy * k}px)`; (a.firstElementChild as SVGElement).style.transform = `rotate(${Math.atan2(sx, -sy)}rad)`; setText(a.lastElementChild!, `${num(Math.round(d))} ${L() ? 'm' : 'মি'}`);
  }
  private drawMap(w: World) {
    const g = this.map.getContext('2d')!, S = 224, k = 1.05, o = w.officer, y = this.r.camera.yaw, c = Math.cos(y), s = Math.sin(y); g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.clip();
    const X = (x: number, z: number) => S / 2 - ((x - o.x) * c - (z - o.z) * s) * k, Y = (x: number, z: number) => S / 2 - ((x - o.x) * s + (z - o.z) * c) * k;
    g.strokeStyle = '#7d8ea6'; g.lineCap = 'round'; for (const r of w.net.roads) { g.lineWidth = (r.hl + r.hr) * k; g.beginPath(); for (let i = 0; i < r.path.x.length; i += 2) { const a = X(r.path.x[i], r.path.z[i]), b = Y(r.path.x[i], r.path.z[i]); if (i) g.lineTo(a, b); else g.moveTo(a, b); } g.lineTo(X(r.path.x[r.path.x.length - 1], r.path.z[r.path.z.length - 1]), Y(r.path.x[r.path.x.length - 1], r.path.z[r.path.z.length - 1])); g.stroke(); }
    const dot = (x: number, z: number, r: number, f: string) => { let a = X(x, z), b = Y(x, z); const d = Math.hypot(a - S / 2, b - S / 2); if (d > S / 2 - 12 && r > 6) { a = S / 2 + ((a - S / 2) / d) * (S / 2 - 12); b = S / 2 + ((b - S / 2) / d) * (S / 2 - 12); } g.fillStyle = f; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); };
    for (const v of w.traffic.list) if (v.on) { const vis = v.ev & v.off && !v.done; if (v.boss < 0 && v.role !== 'news' && v.role !== 'ambulance') dot(v.x, v.z, vis ? 5 : 3.2, vis ? '#ffb400' : '#dfe7f2'); }
    dot(w.bike.x, w.bike.z, 6, '#5fb0ff'); if (w.sv) { for (const a of w.sv.crowd.list) dot(a.x, a.z, 4, '#ff9a3a'); for (const n of w.sv.witnesses.list) if (n.kind !== 'under' && n.kind !== 'tv') dot(n.x, n.z, n.rec ? 6 : 4, n.rec ? '#ff3344' : '#ffffff'); const r = w.sv.crime.runner; if (r) dot(r.a.x, r.a.z, 9, '#ff2a50'); if (w.sv.vip.convoy?.cars[0]) dot(w.sv.vip.convoy.cars[0].v.x, w.sv.vip.convoy.cars[0].v.z, 8, '#ffd23f'); } for (const n of w.press.vans) dot(n.v.x, n.v.z, 7, n.rec ? '#ff3344' : '#ffffff'); if (w.missions.amb) dot(w.missions.amb.x, w.missions.amb.z, 9, '#4fc8ff'); if (w.bosses.v?.on) dot(w.bosses.v.x, w.bosses.v.z, 9, '#ff2a50'); if (w.chase.v) dot(w.chase.v.x, w.chase.v.z, 9, '#ff2a50');
    g.restore(); g.save(); g.translate(S / 2, S / 2); g.rotate(-(o.h - y)); g.fillStyle = '#ffd23f'; g.strokeStyle = '#10213a'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
}
import { plateNumber } from '../systems/DocumentSystem';
const plateOf = (v: Vehicle) => plateNumber(v.plate);
/** During a survival run every message goes through the one queue of that run. */
let sink: ((text: string, tone: string) => void) | null = null;
/** How much each street message matters. 0: the objective line or the panel already says it. */
const TOAST: Record<string, Rank | 0> = { crowdOn: 0, bikeStolen: 0, bikeEyed: 0, docsSame: 0, docsClean: 0, docsFound: 0, laneClearing: 0, noTarget: 2, noOne: 2, noCharge: 2, bikeFar: 2, slowToDismount: 2, idle: 1, inspBad: 1, badCharge: 2, shamFooled: 2, abbuReal: 2, abbuBluffed: 2, ivLie: 3, ivTrue: 5, ivJoke: 5, ivCry: 5, ivSilent: 3, hopped: 3, crookGone: 3, brakesFail: 3, inspIdle: 3, drone: 3, releasedGuilty: 3, releasedInnocent: 5, manualSignal: 5, gateOpen: 5, shooed: 5, phoneDefy: 5, bikeDelivered: 5, bikeNew: 4, busOne: 4 };
const ASKED = new Set<string>(['inspection', 'cow', 'animal', 'protest', 'signal', 'signalfail', 'busrace', 'jackpot', 'happy', 'abbu', 'teabill', 'interview', 'picked', 'brakes', 'triple', 'wrongcar', 'ambulance', 'rain']);
export function toast(text: string, tone = 'info') { if (sink) { sink(text, tone); return; } const r = $('#toasts'), el = h(`div.toast.${tone}`, {}, text); r.append(el); const max = document.querySelector('#hud.sv:not([hidden])') ? 1 : 3; while (r.children.length > max) r.firstElementChild!.remove(); setTimeout(() => el.remove(), 2600); }
