import { DUTY_TICKS, type MapId, type Mode, type Shift } from '../../shared/rules';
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
import { ProfileStore, type Pending } from '../storage/PlayerProfile';
import { loadSettings, saveSettings } from '../storage/Settings';
import { HUD, toast } from '../ui/HUD';
import { Menu } from '../ui/Menu';
import { bulletin, report, summarise, viewfinder, type Summary } from '../ui/Report';
import { Tutorial } from '../ui/Tutorial';
import { DutyClock } from './DutyClock';
import { World } from './World';

type State = 'menu' | 'loading' | 'duty' | 'paused' | 'ending' | 'report';
interface RunInfo { runId: string; until: number }
interface InstallEvent extends Event { prompt(): Promise<void> }

/** Ties the simulation, renderer, interface, audio, saves and ranking together. */
export class Game {
  readonly settings = loadSettings(); readonly store = new ProfileStore(); readonly renderer: Renderer; readonly audio: AudioManager; readonly voice: VoiceManager; readonly keys: KeyboardControls; readonly hud: HUD; readonly menu: Menu;
  state: State = 'menu'; world!: World; install: InstallEvent | null = null;
  private clock = new DutyClock(); private last = 0; private lastDraw = 0; private menuPos = { x: 0, z: 0, h: 0 }; private shot: Shot = 'menu'; private run: RunInfo | null = null; private practiceRun = false; private tutorial: Tutorial | null = null; private endT = 0; private stage = 0; private capture = false; private summary: Summary | null = null; private flushing: Promise<void> | null = null; private lockFree: (() => void) | null = null; private shiftNo = 1; private ticket = 0;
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
    this.applySettings(); this.applyGear(); this.resize(); this.attract(); this.scene('menu'); this.menu.show(); this.last = performance.now(); requestAnimationFrame((n) => this.loop(n)); void this.flush();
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
    if (!this.profile.name) { this.menu.askName((n) => { this.profile.name = n; this.store.save(); this.beginFromMenu(); }); return; }
    if (!this.profile.tutorial) { this.menu.offerTutorial(() => this.practice(), () => { this.profile.tutorial = true; this.store.save(); void this.start(); }); return; }
    this.shiftNo = 1; void this.start();
  }
  practice() { this.audio.unlock(); if (!this.profile.name) { this.menu.askName((n) => { this.profile.name = n; this.store.save(); this.practice(); }); return; } void this.start({ practice: true }); }
  private pickShift(): Shift { const s = this.settings.shift; return s === 'random' ? this.menu.randomShift() : s; }

  async start(o: { practice?: boolean; shift?: Shift } = {}) {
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
    w.on('mission', (e) => { if (e.phase === 'win') this.cheer(); }); w.on('over', (e) => this.end(e.why));
  }
  private cheer() { const o = this.world.officer; if (this.profile.gear.cheer === 'money') this.renderer.fx.money(o.x, o.z, 60); else this.renderer.fx.confetti(o.x, o.z); }

  // ---------------------------------------------------------------- pausing
  pause() { if (this.state !== 'duty') return; this.state = 'paused'; this.clock.pause(); this.hud.touch.reset(); this.world.cases.fakeHold = false; this.audio.hush(); this.voice.stop(); this.scene('paused'); this.menu.pause(); }
  resume() { if (this.state !== 'paused') return; this.menu.close(); this.state = 'duty'; this.scene('duty'); this.clock.start(performance.now()); this.audio.unlock(); }
  /** Quitting abandons the run: nothing is saved as a result and nothing is submitted. */
  abandon() { this.run = null; this.lockFree?.(); this.toMenu(); }
  toMenu() { this.ticket++; this.tutorial?.stop(); this.tutorial = null; this.hud.detach(); this.audio.hush(); this.voice.stop(); this.state = 'menu'; this.scene('menu'); this.attract(); this.menu.show(); }

  // ---------------------------------------------------------------- ending
  private end(why: 'duty' | 'caught') {
    if (this.state !== 'duty') return; this.state = 'ending'; this.clock.pause(); this.endT = 0; this.stage = 0; this.tutorial?.stop(); this.tutorial = null; this.audio.hush(); this.voice.stop(); this.scene('ending');
    const w = this.world, p = this.profile, best = p.best[w.mode] ?? 0; this.summary = summarise(w, p.name, best); this.hud.detach(); this.renderer.shotT = 0;
    if (why === 'caught') { this.shot = 'news'; viewfinder(w); this.audio.play('shutter'); this.renderer.camera.shake(0.6); }
    else { this.shot = 'face'; this.audio.play('fanfare'); this.cheer(); toast(t('rDone'), 'good'); }
    if (!this.practiceRun) this.record(w);
  }
  private record(w: World) {
    const p = this.profile, r0 = rankOf(p.lifetime), s = w.eligibleScore;
    if (w.over === 'duty') { p.lifetime += s; p.shifts++; if (s > (p.best[w.mode] ?? 0)) p.best[w.mode] = s; if (!p.maps.includes(w.def.id)) p.maps.push(w.def.id); if (this.run && s > 0 && w.tick === DUTY_TICKS) p.pending.push({ runId: this.run.runId, until: this.run.until, score: s, ledger: [...w.engine.ledger], mode: w.mode }); }
    const got = ACHIEVEMENTS.filter((a) => !p.achievements.includes(a.id) && a.test(w, p)); p.achievements.push(...got.map((a) => a.id)); this.store.save();
    setTimeout(() => { for (const a of got.slice(0, 2)) toast(t('achieved', pair(a.n)), 'good'); if (rankOf(p.lifetime) > r0) toast(t('rankUp', pair(RANK_TEXT[rankOf(p.lifetime)])), 'good'); }, 6200);
  }
  private endFrame(dt: number) {
    this.endT += dt; const w = this.world;
    if (w.over === 'caught') {
      if (this.stage === 0 && this.endT > 1.5) { this.stage = 1; this.capture = true; }
      else if (this.stage === 1 && this.endT > 5) this.showReport();
    } else if (this.stage === 0 && this.endT > 2.1) this.showReport();
  }
  /** Runs straight after a draw, while the frame is still in the buffer. */
  private broadcast() { this.capture = false; const img = this.renderer.snapshot(); this.shot = 'face'; this.renderer.shotT = 0; bulletin(this.world, img, this.summary!); this.audio.play('news'); this.voice.say(t('breaking'), 0.9, true); }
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
        const r = await api.score({ runId: x.runId, score: x.score, ledger: x.ledger }), last = x === list[list.length - 1];
        if (r.ok || r.why === 'rejected') p.pending = p.pending.filter((y) => y.runId !== x.runId);
        if (last) on?.(r.ok ? { ok: true, rank: r.data.rank.all ?? r.data.rank.day } : r);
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
    if (a === 'interact' || a === 'case' || a === 'fake' || a === 'release') { this.hud.key(a, down); return; } if (!down) return;
    if (a === 'stop' && !bike) w.send({ k: 'stop' }); else if (a === 'whistle') w.send({ k: 'whistle' }); else if (a === 'bike') w.send({ k: 'mount' }); else if (a === 'siren') w.send({ k: 'siren' }); else if (a === 'tea') this.hud.teaKey(); else if (a === 'camera') this.renderer.camera.mode = ((this.renderer.camera.mode + 1) % 3) as 0;
  }
  private feed(w: World) {
    const i = w.input, k = this.keys.axis(), T = this.hud.touch, H = this.keys.held, bike = w.officer.mode === 'bike', x = clamp(k.x + T.x, -1, 1), y = clamp(k.y + T.y, -1, 1), yaw = this.renderer.camera.yaw; w.aim = bike ? w.bike.h : yaw;
    if (bike) { i.mx = i.mz = 0; i.steer = x; i.throttle = k.y > 0 || H.has('run') || this.hud.runHeld ? 1 : T.y > 0.55 ? T.y : 0; i.brake = k.y < 0 || H.has('stop') || this.hud.brakeHeld || T.y < -0.75; if (i.brake) i.throttle = 0; i.run = false; }
    else { i.mx = Math.sin(yaw) * y - Math.cos(yaw) * x; i.mz = Math.cos(yaw) * y + Math.sin(yaw) * x; i.run = H.has('run') || this.hud.runHeld; i.throttle = 0; i.steer = 0; i.brake = false; }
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
