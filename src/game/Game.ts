import { DUTY_TICKS, RULES_VERSION, SURVIVAL_VERSION, isSurvival, type MapId, type Mode, type Shift } from '../../shared/rules';
import { CHALLENGE_ID, cleanName, unpackChallenge, type Challenge, type ScoreReply } from '../../shared/schemas';
import type { Outcome } from '../../shared/survival';
import { dailySetup } from '../../shared/daily';
import { dhakaDate } from '../../shared/time';
import { AudioManager } from '../audio/AudioManager';
import { VoiceManager } from '../audio/VoiceManager';
import { clamp } from '../core/math';
import { ACHIEVEMENTS, rankOf } from '../data/achievements';
import { RANK_TEXT, num, pair, setLang, t } from '../data/localization';
import { KeyboardControls, type Action } from '../input/KeyboardControls';
import { Renderer, type Shot } from '../rendering/Renderer';
import { api, type Fail } from '../storage/Api';
import { ProfileStore, bestOf, type Pending } from '../storage/PlayerProfile';
import { loadSettings, saveSettings } from '../storage/Settings';
import { HUD, toast } from '../ui/HUD';
import { Menu } from '../ui/Menu';
import { bulletin, report, summarise, viewfinder, type Summary } from '../ui/Report';
import { challengePage, gameOver, looseLink, onAir, runReport, summariseRun, type RunSummary } from '../ui/SurvivalReport';
import { Tutorial } from '../ui/Tutorial';
import { VOICES } from '../data/voices';
import { DutyClock } from './DutyClock';
import type { GameOver } from './types';
import { World } from './World';

type State = 'menu' | 'loading' | 'duty' | 'paused' | 'ending' | 'report';
interface RunInfo { runId: string; until: number }
/** The latest result the server confirmed, shown beside a board that may still be a few seconds behind. */
export interface Confirmed { mode: Mode; score: number; best: number; rank: ScoreReply['rank']; at: number }
interface InstallEvent extends Event { prompt(): Promise<void> }

/** Ties the simulation, renderer, interface, audio, saves and ranking together. */
export class Game {
  readonly settings = loadSettings(); readonly store = new ProfileStore(); readonly renderer: Renderer; readonly audio: AudioManager; readonly voice: VoiceManager; readonly keys: KeyboardControls; readonly hud: HUD; readonly menu: Menu;
  state: State = 'menu'; world!: World; install: InstallEvent | null = null;
  private clock = new DutyClock(); private last = 0; private lastDraw = 0; private menuPos = { x: 0, z: 0, h: 0 }; private shot: Shot = 'menu'; private run: RunInfo | null = null; private practiceRun = false; private tutorial: Tutorial | null = null; private endT = 0; private stage = 0; private capture = false; private summary: Summary | null = null; private flushing: Promise<void> | null = null; private lockFree: (() => void) | null = null; private shiftNo = 1; private ticket = 0;
  private sum2: RunSummary | null = null; private tops = new Map<Mode, { at: number; v: number }>(); private lastRunId = ''; dare: Challenge | null = null; confirmed: Confirmed | null = null; private setRank: (x: string) => void = () => {};
  get profile() { return this.store.profile; }

  constructor(canvas: HTMLCanvasElement) {
    setLang(this.settings.lang);
    this.renderer = new Renderer(canvas); this.audio = new AudioManager(() => this.settings); this.voice = new VoiceManager(() => this.settings, this.audio); this.keys = new KeyboardControls(() => this.settings.keys);
    this.hud = new HUD(this.renderer, this.audio, this.voice, () => this.settings); this.menu = new Menu(this);
    this.hud.onPause = () => this.pause(); this.hud.touch.onLook = (x, y) => this.renderer.camera.drag(x, y);
    this.hud.touch.onTap = (x, y) => { if (this.state !== 'duty') return; const v = this.renderer.pick(this.world, x, y); if (v) { this.world.send({ k: 'select', id: v.i }); this.audio.play('ui'); } };
    this.keys.onPress = (a) => this.key(a, true); this.keys.onRelease = (a) => this.key(a, false); this.keys.onDigit = (n) => { if (this.state === 'duty') this.hud.digit(n); };
    for (const e of ['pointerdown', 'keydown', 'touchend'] as const) addEventListener(e, () => this.audio.unlock(), { capture: true, passive: true });
    addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') this.keys.used = false; this.hud.keyboardMode(this.keys.used); }, { capture: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.state === 'duty') this.pause(); this.audio.suspend(true); this.voice.stop(); } else this.audio.suspend(false); });
    addEventListener('pagehide', () => { if (this.state === 'duty') this.pause(); }); addEventListener('resize', () => this.resize()); window.visualViewport?.addEventListener('resize', () => this.resize());
    addEventListener('online', () => void this.flush()); addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.install = e as InstallEvent; });
    for (const n of ['gesturestart', 'dblclick', 'contextmenu'] as const) document.addEventListener(n, (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }, { passive: false });
    this.renderer.onLost = () => { if (this.state === 'duty') this.pause(); toast(t('glLost'), 'warn'); };
  }

  async boot() {
    await Promise.all([this.store.load(), Promise.race([Promise.all(['800 40px "Baloo Da 2"', '500 20px "Hind Siliguri"', '700 20px "Hind Siliguri"'].map((f) => document.fonts.load(f, 'মামলা Ab ১২'))), new Promise((r) => setTimeout(r, 6000))])]);
    if (this.profile.name && !this.profile.v) this.profile.v = 1;
    this.applySettings(); this.applyGear(); this.resize(); this.attract(); this.scene('menu'); this.menu.show(); void this.openDare(); this.last = performance.now(); requestAnimationFrame((n) => this.loop(n)); void this.flush();
  }
  /** A friend's link. Everything in it is parsed against a strict pattern and only ever shown as text. */
  private async openDare() {
    const q = new URLSearchParams(location.search).get('challenge'); if (q === null) return; try { history.replaceState(null, '', location.pathname); } catch { /* cosmetic */ }
    let c: Challenge | null = null; if (CHALLENGE_ID.test(q)) { const r = await api.challenge(q); if (r.ok) c = { name: cleanName(r.data.name) ?? '?', score: Number(r.data.score) || 0, mode: r.data.mode, verified: true }; } else c = unpackChallenge(q);
    if (this.state !== 'menu') return; if (!c || c.score <= 0) { toast(t('chBad'), 'warn'); return; } const d = c;
    challengePage(d, () => { this.dare = d; this.settings.mode = d.mode; this.saveSettings(); this.beginFromMenu(); }, () => this.menu.show());
  }
  private scene(s: string) { document.body.dataset.scene = s; }
  private resize() { this.renderer.resize(innerWidth, innerHeight); }
  saveSettings() { saveSettings(this.settings); }
  applySettings() { const s = this.settings; this.renderer.configure(s); this.renderer.camera.leftHanded = s.left; this.audio.apply(); this.hud.applySettings(); this.hud.relabel(); document.body.classList.toggle('calm', s.reduced); }
  applyGear() { const g = this.profile.gear; this.renderer.setCosmetics({ cap: g.cap, glasses: g.glasses, coat: g.coat, cup: g.cup, book: g.book }, g.bike); this.audio.whistle = g.whistle; }
  fullscreen() { const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void }, e = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }; try { if (document.fullscreenElement ?? d.webkitFullscreenElement) void (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.()); else { const p = e.requestFullscreen?.() ?? e.webkitRequestFullscreen?.(); void Promise.resolve(p).then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {}); } } catch { /* not offered by this browser */ } }
  promptInstall() { void this.install?.prompt(); this.install = null; }
  closeOverlay() { /* pages replace each other; nothing extra is stacked */ }

  // ---------------------------------------------------------------- menu backdrop
  previewMap() { this.attract(); }
  private attract() {
    const daily = this.settings.mode === 'daily' ? dailySetup(dhakaDate(Date.now())) : null, map = (daily?.map ?? this.settings.map) as MapId, night = (daily?.shift ?? this.settings.shift) === 'night';
    const w = (this.world = new World({ mode: this.settings.mode === 'eid' ? 'eid' : 'classic', map, shift: night ? 'night' : 'day', seed: 4242, attract: true })); for (let i = 0; i < 240; i++) w.step(); if (!night) w.tick = 300 * 60;
    const [sx, sz] = w.def.start, stalls = w.city.props.filter((p) => p.k === 'tea').sort((a, b) => Math.hypot(a.x - sx, a.z - sz) - Math.hypot(b.x - sx, b.z - sz));
    const spot = (p: { x: number; z: number; h: number }, side: number, out: number) => ({ x: p.x + Math.cos(p.h) * side + Math.sin(p.h) * out, z: p.z - Math.sin(p.h) * side + Math.cos(p.h) * out }), room = (q: { x: number; z: number }) => w.city.solids.every((c) => Math.hypot(c.x - q.x, c.z - q.z) > c.r + 0.5);
    const at = stalls.find((p) => room(spot(p, 1.95, 0.35)) && room(spot(p, 3.6, 0.9))) ?? stalls[0] ?? { x: w.officer.x, z: w.officer.z, h: w.officer.h }, me = spot(at, 1.95, 0.35), bk = spot(at, 3.7, 0.9);
    this.menuPos = { ...me, h: at.h }; const h = at.h + 0.9; Object.assign(w.bike, { x: bk.x, z: bk.z, h, px: bk.x, pz: bk.z, ph: h }); Object.assign(w.officer, { x: me.x, z: me.z, px: me.x, pz: me.z }); this.renderer.attach(w); this.shot = 'menu';
  }

  // ---------------------------------------------------------------- starting a duty
  beginFromMenu() {
    this.audio.unlock(); this.audio.play('whistle');
    // survival starts at once: no name, no lesson, no waiting. The report asks for a name if the board needs one.
    if (isSurvival(this.settings.mode as Mode)) { this.shiftNo = 1; void this.start(); return; }
    if (!this.profile.name) { this.menu.askName((n) => { this.profile.name = n; this.store.save(); this.beginFromMenu(); }); return; }
    if (!this.profile.tutorial) { this.menu.offerTutorial(() => this.practice(), () => { this.profile.tutorial = true; this.store.save(); void this.start(); }); return; }
    this.shiftNo = 1; void this.start();
  }
  practice() { this.audio.unlock(); if (!this.profile.name) { this.menu.askName((n) => { this.profile.name = n; this.store.save(); this.practice(); }); return; } void this.start({ practice: true }); }
  private pickShift(): Shift { const s = this.settings.shift; return s === 'random' ? this.menu.randomShift() : s; }

  /** A stable, harmless name until the player picks one. */
  private alias() { return this.profile.name || `${t('defName')} ${num(100 + (parseInt((localStorageGet('cn-alias') ?? newAlias()), 10) % 900))}`; }
  async start(o: { practice?: boolean; shift?: Shift } = {}) {
    if (!o.practice && isSurvival(this.settings.mode as Mode)) { this.launch(); return; }
    if (this.state === 'loading') return; const my = ++this.ticket; this.state = 'loading'; this.scene('loading'); this.menu.loading(); this.hud.detach(); this.audio.hush(); this.run = null; this.practiceRun = !!o.practice;
    const mode = (o.practice ? 'classic' : this.settings.mode) as Mode, day = dailySetup(dhakaDate(Date.now()));
    let map = (mode === 'daily' ? day.map : this.settings.map) as MapId, shift = o.practice ? 'day' : mode === 'daily' ? day.shift : o.shift ?? this.pickShift(), seed = mode === 'daily' ? day.seed : crypto.getRandomValues(new Uint32Array(1))[0], note = o.practice ? '' : 'unranked';
    await new Promise((r) => setTimeout(r, 40));
    if (!o.practice) {
      if (await this.takeLock()) { await this.flush(); const at = Date.now(), r = await api.start({ name: this.profile.name, mode, map, shift }); if (r.ok) { this.run = { runId: r.data.runId, until: at + r.data.expiresIn * 1000 }; map = r.data.map; shift = r.data.shift; seed = r.data.seed; note = 'ranked'; } }
      else note = 'tabBusy';
    }
    if (my !== this.ticket) return;
    const now = new Date(), w = (this.world = new World({ mode, map, shift, seed, today: { year: now.getFullYear(), month: now.getMonth() + 1 } }));
    this.renderer.attach(w); this.wire(w); this.menu.close(); this.hud.attach(w); this.hud.keyboardMode(this.keys.used || matchMedia('(pointer: fine)').matches && !matchMedia('(any-pointer: coarse)').matches);
    this.shot = 'play'; this.stage = 0; this.endT = 0; this.summary = null; this.clock = new DutyClock(); this.state = 'duty'; this.scene('duty'); this.clock.start(performance.now()); this.audio.apply(); this.audio.play('radio'); this.audio.suspend(false);
    if (note) toast(t(note), note === 'ranked' ? 'good' : 'info'); if (mode === 'endless' && this.shiftNo > 1) this.hud.banner(t('shiftN', num(this.shiftNo)), '', 'navy');
    this.tutorial?.stop(); this.tutorial = o.practice ? new Tutorial(w, () => this.keys.used || this.hud.root.classList.contains('keys'), () => { this.profile.tutorial = true; this.store.save(); this.tutorial = null; toast(t('tutDone'), 'good'); }) : null;
  }
  /** Survival: the street is moving before the server has answered. The session attaches itself when it arrives. */
  private launch() {
    if (this.state === 'loading') return; const my = ++this.ticket, mode = this.settings.mode as Mode, day = dailySetup(dhakaDate(Date.now())), map = (mode === 'daily' ? day.map : this.settings.map) as MapId, shift = mode === 'daily' ? day.shift : this.pickShift(), seed = mode === 'daily' ? day.seed : crypto.getRandomValues(new Uint32Array(1))[0], same = this.renderer.holds(map, mode === 'eid');
    this.state = 'loading'; this.hud.detach(); this.audio.hush(); this.voice.stop(); this.run = null; this.lastRunId = ''; this.rankText = ''; this.practiceRun = false; this.tutorial?.stop(); this.tutorial = null; if (!same) { this.scene('loading'); this.menu.loading(); }
    const go = () => {
      if (my !== this.ticket) return; const now = new Date(), w = (this.world = new World({ mode, map, shift, seed, today: { year: now.getFullYear(), month: now.getMonth() + 1 } })), p = this.profile;
      this.hud.goals = { best: bestOf(p, mode), top: this.tops.get(mode)?.v ?? 0, friend: this.dare && this.dare.mode === mode ? { name: this.dare.name, score: this.dare.score } : null }; this.hud.teach = !p.seen2;
      this.renderer.attach(w); this.wire(w); this.menu.close(); this.hud.attach(w); this.hud.keyboardMode(this.keys.used || (matchMedia('(pointer: fine)').matches && !matchMedia('(any-pointer: coarse)').matches));
      this.shot = 'play'; this.stage = 0; this.endT = 0; this.summary = null; this.sum2 = null; this.clock = new DutyClock(); this.state = 'duty'; this.scene('duty'); this.clock.start(performance.now()); this.audio.apply(); this.audio.play('radio'); this.audio.suspend(false);
      void this.enlist(w, my, { mode, map, shift }); setTimeout(() => { if (my === this.ticket) this.voice.warm(VOICES.filter((l) => ['excuse-2', 'excuse-1', 'bribe-1', 'creator-1', 'press-1', 'civ-1', 'crook-1', 'oStop-1', 'v_phone-1', 'go_any-1', 'go_creator-1', 'go_press-1'].includes(l.id))); }, 1200);
    };
    if (same) go(); else setTimeout(go, 30);
  }
  /** Ask for a ranked session in the background. A late answer is only used while the server would still accept it. */
  private async enlist(w: World, my: number, b: { mode: Mode; map: MapId; shift: Shift }) {
    if (!(await this.takeLock())) { if (my === this.ticket) toast(t('tabBusy'), 'info'); return; } void this.flush(); const mode = b.mode;
    for (let i = 0; i < 2; i++) {
      const at = Date.now(), r = await api.start({ name: this.alias(), ...b }); if (my !== this.ticket || this.world !== w) return;
      if (r.ok) { if (r.data.rules !== SURVIVAL_VERSION || w.tick / 60 > 11 || (mode === 'daily' && r.data.seed !== w.cfg.seed)) break; this.run = { runId: r.data.runId, until: at + r.data.expiresIn * 1000 }; this.lastRunId = r.data.runId; if (w.over) this.queue(w); const c = this.tops.get(mode); if (!c || Date.now() - c.at > 300_000) { const q = await api.board(mode, mode === 'daily' ? 'day' : 'week'); if (q.ok) { const v = q.data.rows.length >= 100 ? q.data.rows[99].score : 0; this.tops.set(mode, { at: Date.now(), v }); if (this.world === w) this.hud.goals.top = v; } } return; }
      if (r.why !== 'offline') break; await new Promise((k) => setTimeout(k, 700)); if (w.tick / 60 > 8) break;
    }
    if (my === this.ticket && this.state === 'duty') toast(t('unranked'), 'info');
  }

  /** Only one tab at a time may hold a ranked duty. The browser releases the lock if the tab dies. */
  private takeLock(): Promise<boolean> {
    if (this.lockFree) return Promise.resolve(true); if (!navigator.locks) return Promise.resolve(true);
    return new Promise((ok) => { void navigator.locks.request('chanasta-ranked', { ifAvailable: true }, (l) => { if (!l) { ok(false); return; } return new Promise<void>((free) => { this.lockFree = () => { this.lockFree = null; free(); }; ok(true); }); }).catch(() => ok(true)); });
  }
  private wire(w: World) {
    const r = this.renderer, fx = r.fx, o = w.officer;
    w.on('sound', (e) => this.audio.event(w, e));
    w.on('crash', (e) => { fx.sparks(e.x, e.z); r.camera.shake(1); });
    w.on('case', (e) => { fx.money(o.x, o.z, Math.min(40, 8 + Math.floor(e.delta / 1500))); this.audio.play(e.tier ? 'combo' : 'score'); this.audio.play('money'); if (e.boss >= 0) { this.audio.play('fanfare'); this.cheer(); } r.camera.shake(0.28); });
    w.on('streakBreak', (e) => this.audio.play(e.shielded ? 'ok' : 'broke')); w.on('boss', (e) => { if (e.phase === 'spawn') { r.camera.bossPeek(); r.camera.shake(0.5); } }); w.on('power', () => { fx.confetti(o.x, o.z); });
    w.on('mission', (e) => { if (e.phase === 'win') this.cheer(); }); w.on('over', (e) => this.end(e.why)); if (w.sv) this.wire2(w);
  }
  /** Sounds and sparks for everything the survival season adds. */
  private wire2(w: World) {
    const fx = this.renderer.fx, a = this.audio, cam = this.renderer.camera, B: Record<string, () => void> = { crime: () => a.play('surprise'), vip: () => cam.bossPeek(), grab: () => cam.shake(0.45), arrest: () => { a.play('success'); fx.confetti(w.officer.x, w.officer.z); }, bikeStolen: () => { a.play('surprise'); cam.shake(0.5); }, bikeBack: () => { a.play('fanfare2'); this.cheer(); }, picked: () => a.play('cry'), crowd: () => { a.play('sting'); cam.shake(0.4); }, 'grab!': () => a.play('nervous'), escaped: () => a.play('fanfare2'), cancel: () => a.play('nervous', 0.6), laugh: () => a.play('crowdLaugh'), jobLow: () => a.play('alert'), cup: () => a.play('combo', 0.6), happy: () => fx.confetti(w.officer.x, w.officer.z), saved: () => this.cheer(), vipBooked: () => { a.play('fanfare'); this.cheer(); }, shamBusted: () => { a.play('fanfare'); a.play('laugh'); this.cheer(); }, combo: () => a.play('fanfare2') };
    w.on('beat', (e) => { if (e.id === 'bonk') { fx.stars(e.x ?? w.officer.x, 1.9, e.z ?? w.officer.z); cam.shake(0.3); a.play('crowdLaugh', 0.5); } else B[e.id]?.(); });
    w.on('pop', (e) => { if (e.text === 'wrongVip') a.play('awkward'); });
  }
  private cheer() { const o = this.world.officer; if (this.profile.gear.cheer === 'money') this.renderer.fx.money(o.x, o.z, 60); else this.renderer.fx.confetti(o.x, o.z); }

  // ---------------------------------------------------------------- pausing
  pause() { if (this.state !== 'duty') return; this.state = 'paused'; this.clock.pause(); this.hud.touch.reset(); this.world.cases.fakeHold = false; this.audio.hush(); this.voice.stop(); this.scene('paused'); this.menu.pause(); }
  resume() { if (this.state !== 'paused') return; this.menu.close(); this.state = 'duty'; this.scene('duty'); this.clock.start(performance.now()); this.audio.unlock(); }
  /** Quitting abandons the run: nothing is saved as a result and nothing is submitted. */
  abandon() { this.run = null; this.dare = null; this.lockFree?.(); this.toMenu(); }
  toMenu() { this.ticket++; this.tutorial?.stop(); this.tutorial = null; this.hud.detach(); this.audio.hush(); this.voice.stop(); this.state = 'menu'; this.scene('menu'); this.attract(); this.menu.show(); }

  // ---------------------------------------------------------------- ending
  private end(why: GameOver) {
    if (this.state !== 'duty') return; this.state = 'ending'; this.clock.pause(); this.endT = 0; this.stage = 0; this.tutorial?.stop(); this.tutorial = null; this.audio.hush(); this.voice.stop(); this.scene('ending');
    if (this.world.sv) { this.end2(why as Outcome); return; }
    const w = this.world, p = this.profile, best = p.best[w.mode] ?? 0; this.summary = summarise(w, p.name, best); this.hud.detach(); this.renderer.shotT = 0;
    if (why === 'caught') { this.shot = 'news'; viewfinder(w); this.audio.play('shutter'); this.renderer.camera.shake(0.6); }
    else { this.shot = 'face'; this.audio.play('fanfare'); this.cheer(); toast(t('rDone'), 'good'); }
    if (!this.practiceRun) this.record(w);
  }
  /** Reaction inside the first second, a way straight back in, then the bulletin and the report. */
  private end2(why: Outcome) {
    const w = this.world, p = this.profile, s = (this.sum2 = summariseRun(w, this.alias(), bestOf(p, w.mode))); this.endAt = performance.now(); this.hud.detach(); this.renderer.shotT = 0; this.shot = w.sv!.caughtBy ? 'news' : 'face'; this.audio.play(w.sv!.caughtBy ? 'shutter' : 'sting'); this.renderer.camera.shake(0.6);
    gameOver(w, s, { again: () => this.again(), skip: () => { if (this.state === 'ending') this.showRun(); } });
    const cat = why === 'suspended' ? 'go_job' : why === 'crowd_capture' ? 'go_crowd' : why === 'caught_undercover' ? 'go_under' : why === 'caught_drone' ? 'go_drone' : why === 'caught_civilian' ? 'go_civ' : why === 'caught_journalist' ? 'go_press' : 'go_creator', l = VOICES.filter((x) => x.cat === (s.newBest && Math.random() < 0.6 ? 'go_best' : Math.random() < 0.25 ? 'go_any' : cat)), v = l[Math.floor(Math.random() * l.length)]; if (v) setTimeout(() => { if (this.world === w) this.voice.speak(v.bn, v, { p: 1 }); }, 260);
    const x = w.engine.score, r0 = rankOf(p.lifetime); p.lifetime += x; p.runs2++; p.shifts++; p.seen2 = true; p.longest = Math.max(p.longest, s.secs); if (x > bestOf(p, w.mode)) p.best2[w.mode] = x; if (w.tick >= 7200 && !p.maps.includes(w.def.id)) p.maps.push(w.def.id); this.queue(w);
    const got = ACHIEVEMENTS.filter((a) => !p.achievements.includes(a.id) && a.test(w, p)); p.achievements.push(...got.map((a) => a.id)); this.store.save();
    setTimeout(() => { if (this.world !== w) return; for (const a of got.slice(0, 2)) toast(t('achieved', pair(a.n)), 'good'); if (rankOf(p.lifetime) > r0) toast(t('rankUp', pair(RANK_TEXT[rankOf(p.lifetime)])), 'good'); }, 3600);
  }
  /** Put a finished ranked run in the outbox and try to send it at once. */
  private queue(w: World) {
    const p = this.profile, s = w.engine.score; if (!this.run || !w.over || s <= 0) return; p.pending.push({ runId: this.run.runId, until: this.run.until, score: s, ledger: [...w.engine.ledger], mode: w.mode, version: SURVIVAL_VERSION, ticks: w.tick, outcome: w.over as Outcome }); this.run = null; this.store.save(); this.rankText = t('rkWait');
    const mine = this.world; void this.flush((r) => { if (this.world !== mine) return; this.rankText = r.ok ? `#${num(r.rank ?? '–')}` : t(r.why === 'rejected' ? 'rkFail' : 'rkQueued'); this.setRank(this.rankText); });
  }
  private rankText = ''; private endAt = 0;
  private again() { this.audio.unlock(); this.audio.play('whistle'); this.menu.close(); this.launch(); }
  private showRun() {
    const w = this.world, s = this.sum2!, p = this.profile; this.stage = 2; this.state = 'report'; this.scene('report'); this.audio.play('stamp'); if (!s.photo) this.capture = true;
    const show = () => { const v = runReport(s, { again: () => this.again(), home: () => { this.lockFree?.(); this.dare = null; this.toMenu(); }, board: () => this.menu.board(w.mode, w.mode === 'daily' ? 'day' : 'week', show), rename: p.name ? null : (n) => { const c = cleanName(n); if (!c) return false; void this.flush().then(() => this.rename(c)); p.name = c; this.store.save(); return true; }, link: () => this.dareLink(s), dare: this.hud.goals.friend }); this.setRank = v.setRank; v.setRank(this.rankText || t('rkLocal')); }; show();
  }
  /** A checked link when the server has settled this run, otherwise one that is openly labelled as unchecked. */
  private async dareLink(s: RunSummary) { if (this.lastRunId && this.confirmed?.score === s.score) { const r = await api.makeChallenge(this.lastRunId); if (r.ok) return `${location.origin}/?challenge=${r.data.id}`; } return looseLink(s); }
  private record(w: World) {
    const p = this.profile, r0 = rankOf(p.lifetime), s = w.eligibleScore;
    if (w.over === 'duty') { p.lifetime += s; p.shifts++; if (s > (p.best[w.mode] ?? 0)) p.best[w.mode] = s; if (!p.maps.includes(w.def.id)) p.maps.push(w.def.id); if (this.run && s > 0 && w.tick === DUTY_TICKS) p.pending.push({ runId: this.run.runId, until: this.run.until, score: s, ledger: [...w.engine.ledger], mode: w.mode }); }
    const got = ACHIEVEMENTS.filter((a) => !p.achievements.includes(a.id) && a.test(w, p)); p.achievements.push(...got.map((a) => a.id)); this.store.save();
    setTimeout(() => { for (const a of got.slice(0, 2)) toast(t('achieved', pair(a.n)), 'good'); if (rankOf(p.lifetime) > r0) toast(t('rankUp', pair(RANK_TEXT[rankOf(p.lifetime)])), 'good'); }, 6200);
  }
  private endFrame(dt: number) {
    this.endT += dt; const w = this.world;
    if (w.sv) { this.endT = (performance.now() - this.endAt) / 1000; if (this.stage === 0 && this.endT > 1.15) { this.stage = 1; this.capture = true; } else if (this.stage === 1 && this.endT > 3.3) this.showRun(); return; }
    if (w.over === 'caught') {
      if (this.stage === 0 && this.endT > 1.5) { this.stage = 1; this.capture = true; }
      else if (this.stage === 1 && this.endT > 5) this.showReport();
    } else if (this.stage === 0 && this.endT > 2.1) this.showReport();
  }
  /** Runs straight after a draw, while the frame is still in the buffer. */
  private broadcast() { this.capture = false; const img = this.renderer.snapshot(this.sum2 ? 900 : 640); if (this.sum2) { this.sum2.photo = img; if (this.state === 'ending') { onAir(this.world, this.sum2); this.audio.play('news'); } return; } this.shot = 'face'; this.renderer.shotT = 0; bulletin(this.world, img, this.summary!); this.audio.play('news'); this.voice.say(t('breaking'), 0.9, true); }
  private showReport() {
    this.stage = 2; this.state = 'report'; this.scene('report'); const s = this.summary!, w = this.world, endless = w.mode === 'endless' && !this.practiceRun, ranked = !!this.run && !s.dq && s.score > 0, mode = w.mode;
    this.audio.play('stamp'); const show = () => { const v = report(s, { practice: this.practiceRun, again: () => void this.start({ practice: false }), home: () => { this.lockFree?.(); this.toMenu(); }, board: () => this.menu.board(mode, 'day', show), next: endless ? () => { this.shiftNo++; void this.start({ shift: w.shift === 'day' ? 'night' : 'day' }); } : undefined }); setRank = v.setRank; v.setRank(label); };
    let setRank: (x: string) => void = () => {}, label = t(s.dq ? 'rkNo' : ranked ? 'rkWait' : 'rkLocal'); show(); this.run = null;
    if (ranked) void this.flush((r) => { label = r.ok ? `#${num(r.rank ?? '–')}` : t(r.why === 'rejected' ? 'rkFail' : 'rkRetry'); setRank(label); });
  }
  /** Send finished ranked runs. Safe to repeat: the server settles each run exactly once. */
  private flush(on?: (r: { ok: true; rank: number | null } | Fail) => void): Promise<void> {
    const go = async () => {
      const p = this.profile; p.pending = p.pending.filter((x) => x.until > Date.now()); const list: Pending[] = [...p.pending]; if (!list.length) return;
      for (const x of list) {
        const r = await api.score({ runId: x.runId, score: x.score, ledger: x.ledger, version: x.version ?? RULES_VERSION, ...(x.version === SURVIVAL_VERSION ? { ticks: x.ticks, outcome: x.outcome } : {}) }), last = x === list[list.length - 1];
        if (r.ok || r.why === 'rejected') p.pending = p.pending.filter((y) => y.runId !== x.runId);
        if (r.ok) this.confirmed = { mode: x.mode, score: r.data.score, best: r.data.best, rank: r.data.rank, at: Date.now() };
        if (last) on?.(r.ok ? { ok: true, rank: (x.version === SURVIVAL_VERSION ? r.data.rank.week : r.data.rank.all) ?? r.data.rank.day } : r);
      }
      this.store.save();
    };
    this.flushing = (this.flushing ?? Promise.resolve()).then(go).catch(() => on?.({ ok: false, why: 'offline' })); return this.flushing;
  }
  async rename(n: string) { this.profile.name = n; this.store.save(); await api.rename(n); }
  async resetProfile() { await this.store.reset(); this.applyGear(); this.menu.show(); }

  // ---------------------------------------------------------------- input
  private key(a: Action, down: boolean) {
    this.hud.keyboardMode(true); if (a === 'pause' && down) { if (this.state === 'duty') this.pause(); else if (this.state === 'paused') this.resume(); return; } if (this.state !== 'duty') return; const w = this.world, bike = w.officer.mode === 'bike';
    if (a === 'lookback') { this.renderer.camera.back = down; return; } if (a === 'recenter') { if (down) this.renderer.camera.recenter(); return; }
    if (a === 'interact' || a === 'case' || a === 'fake' || a === 'release' || a === 'baton') { this.hud.key(a, down); return; } if (!down) return;
    if (a === 'stop' && !bike) w.send({ k: 'stop' }); else if (a === 'whistle') w.send({ k: 'whistle' }); else if (a === 'bike') w.send({ k: w.sv ? 'pursue' : 'mount' }); else if (a === 'siren') w.send({ k: 'siren' }); else if (a === 'tea') this.hud.teaKey(); else if (a === 'camera') this.renderer.camera.mode = ((this.renderer.camera.mode + 1) % 3) as 0;
  }
  private feed(w: World) {
    const i = w.input, k = this.keys.axis(), T = this.hud.touch, H = this.keys.held, bike = w.officer.mode === 'bike', x = clamp(k.x + T.x, -1, 1), y = clamp(k.y + T.y, -1, 1), yaw = this.renderer.camera.yaw; w.aim = bike ? w.bike.h : yaw;
    if (bike) { i.mx = i.mz = 0; i.steer = x; i.throttle = k.y > 0 || H.has('run') || this.hud.runHeld ? 1 : w.sv ? (T.y > 0.18 ? Math.min(1, T.y * 1.35) : 0) : T.y > 0.55 ? T.y : 0; i.brake = k.y < 0 || H.has('stop') || this.hud.brakeHeld || T.y < (w.sv ? -0.4 : -0.75); if (i.brake) i.throttle = 0; i.run = false; }
    else { i.mx = Math.sin(yaw) * y - Math.cos(yaw) * x; i.mz = Math.cos(yaw) * y + Math.sin(yaw) * x; i.run = H.has('run') || this.hud.runHeld || (!!w.sv && Math.hypot(T.x, T.y) > 0.9); i.throttle = 0; i.steer = 0; i.brake = false; }
  }

  // ---------------------------------------------------------------- frame loop
  private loop(now: number) {
    requestAnimationFrame((n) => this.loop(n)); const cap = this.settings.fps; if (cap && now - this.lastDraw < 1000 / cap - 2.5) return;
    const ms = now - this.lastDraw; this.lastDraw = now; const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now; if (document.hidden) return; this.frame(now, dt); if (ms < 400) this.renderer.adapt(ms, cap ? 1000 / cap : this.renderer.tier === 'low' ? 30 : 17);
  }
  private frame(now: number, dt: number) {
    const w = this.world; let alpha = 1, vis = dt;
    if (this.state === 'duty') { const n = this.clock.frame(now); this.feed(w); for (let i = 0; i < n && !w.over; i++) w.step(); alpha = w.over ? 1 : this.clock.alpha; this.tutorial?.frame(); }
    else if (this.state === 'menu' || this.state === 'loading') { if (this.state === 'menu') { const n = Math.min(6, Math.round(dt * 60)); for (let i = 0; i < n; i++) w.step(); } }
    else if (this.state === 'ending') this.endFrame(dt); else vis = this.state === 'report' ? dt : 0;
    this.renderer.frame(w, alpha, vis, this.shot, this.menuPos); if (this.capture) this.broadcast(); if (this.state === 'duty') this.hud.frame(dt);
    this.audio.update(this.state === 'duty' || this.state === 'menu' ? w : null, dt, this.state === 'duty');
  }
}

const localStorageGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const newAlias = () => { const v = String(Math.floor(Math.random() * 1e6)); try { localStorage.setItem('cn-alias', v); } catch { /* a new number next time */ } return v; };
