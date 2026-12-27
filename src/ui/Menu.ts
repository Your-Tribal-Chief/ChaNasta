import { MAP_IDS, MODES, RANKS, type MapId, type Mode, type Shift } from '../../shared/rules';
import { dailySetup } from '../../shared/daily';
import { cleanName, type Period } from '../../shared/schemas';
import { dhakaDate } from '../../shared/time';
import { ACHIEVEMENTS, ITEMS, SLOT_TEXT, rankOf, unlocked, type Slot } from '../data/achievements';
import { MODE_TEXT, RANK_TEXT, dateText, getLang, money, num, pair, setLang, t, type Lang } from '../data/localization';
import { mapById } from '../data/maps';
import { ACTIONS, DEFAULT_KEYS, keyLabel, type Action } from '../input/KeyboardControls';
import type { Settings } from '../storage/Settings';
import { api } from '../storage/Api';
import type { Game } from '../game/Game';
import { clear, h, icon, logo } from './dom';
import { toast } from './HUD';

const L = () => (getLang() === 'bn' ? 0 : 1);
/** A small street plan drawn from the real road data of a map. */
function plan(id: MapId): SVGSVGElement {
  const d = mapById(id), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '-250 -250 500 500'); s.setAttribute('class', 'mapsvg'); s.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  s.innerHTML = `${d.water ? `<polygon points="${d.water.map((p) => p.join()).join(' ')}" fill="#4fa7b8"/>` : ''}${d.roads.map((r) => `<polyline points="${[d.nodes[r.a], ...(r.via ?? []), d.nodes[r.b]].map((p) => p.join()).join(' ')}" fill="none" stroke="#10213a" stroke-width="${10 + (r.n[0] + r.n[1]) * 6}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}${d.metro ? `<polyline points="${d.metro.map((p) => p.join()).join(' ')}" fill="none" stroke="#12b76a" stroke-width="12" stroke-dasharray="26 14"/>` : ''}<circle cx="${d.start[0]}" cy="${d.start[1]}" r="20" fill="#ef3340"/>`;
  return s;
}

/** Main menu and all office paperwork: duty and map choice, ranking, officer, help, settings. */
export class Menu {
  private root = document.getElementById('ui')!;
  constructor(private g: Game) {}
  private sheet(title: string, body: HTMLElement, foot: (HTMLElement | null)[] = [], opt: { w?: number; cls?: string; back?: () => void } = {}) {
    const close = opt.back ?? (() => this.show()), s = h(`div.sheet${opt.cls ? `.${opt.cls}` : ''}`, { style: opt.w ? `--w:${opt.w}px` : '' }, h('section.paper', { role: 'dialog', 'aria-label': title }, h('header', {}, h('button.round', { 'aria-label': t('back'), onclick: () => { this.g.audio.play('ui'); close(); } }, icon('back', 24)), h('h2', {}, title)), h('div.scroll', {}, body), foot.some(Boolean) ? h('footer', {}, ...foot) : null));
    clear(this.root).append(s); return s;
  }
  close() { clear(this.root); }

  show() {
    const g = this.g, s = g.settings, p = g.profile; g.closeOverlay();
    const sign = (ic: string, k: string, f: () => void, y = false) => h(`button.sign${y ? '.y' : ''}`, { onclick: () => { g.audio.play('ui'); f(); } }, h('span', {}, icon(ic, 24), h('span', {}, t(k))));
    const mode = MODE_TEXT[s.mode], daily = s.mode === 'daily' ? dailySetup(dhakaDate(Date.now())) : null, shift = daily ? daily.shift : s.shift;
    clear(this.root).append(h('div.menu', {}, logo() as unknown as HTMLElement, h('p.tag', {}, t('tagline')),
      h('button.btn.go', { onclick: () => g.beginFromMenu() }, icon('whistle', 36), t('start')),
      h('nav.posts', {}, sign('cap', 'mDuty', () => this.duty()), sign('map', 'mMap', () => this.maps()), sign('trophy', 'mBoard', () => this.board(), true), sign('star', 'mOfficer', () => this.officer()), sign('cal', 'mDaily', () => this.daily(), true), sign('help', 'mHelp', () => this.help()), sign('gear', 'mSettings', () => this.settings())),
      h('div.who', {}, h('button.idcard', { onclick: () => this.officer() }, icon(p.gear.badge === 'cup' ? 'rong' : p.gear.badge, 30), h('span', { style: 'min-width:0' }, h('b', {}, p.name || t('title')), h('small', {}, pair(RANK_TEXT[rankOf(p.lifetime)]))))),
      h('div.sel', {}, h('b', {}, mode.n[L()]), h('br'), `${mapById(daily?.map ?? s.map)[getLang()]}, ${t(shift === 'random' ? 'random' : shift)}`)));
  }

  askName(done: (name: string) => void, cancel?: () => void) {
    const inp = h('input.field', { type: 'text', maxLength: 60, value: this.g.profile.name, autocomplete: 'nickname', placeholder: t('nameHint'), 'aria-label': t('nameQ') }) as unknown as HTMLInputElement, err = h('p.note', { style: 'color:#b0101f;min-height:1.4em' });
    const ok = () => { const n = cleanName(inp.value); if (!n) { err.textContent = t('nameBad'); inp.focus(); return; } done(n); };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(); });
    this.sheet(t('nameQ'), h('div', {}, inp, err, h('p.note', {}, t('nameNote'))), [h('button.btn.red', { onclick: ok }, icon('check', 22), t('save')), cancel ? h('button.btn.cream', { onclick: cancel }, t('cancel')) : null], { w: 560, back: cancel ?? (() => this.show()) }); setTimeout(() => inp.focus(), 60);
  }
  offerTutorial(practice: () => void, real: () => void) { this.sheet(t('mHelp'), h('p', { style: 'font-size:19px;margin:6px 0 4px;text-align:center' }, t('tutAsk')), [h('button.btn.red', { onclick: practice }, icon('help', 24), t('tutPractice')), h('button.btn.cream', { onclick: real }, t('tutReal'))], { w: 520 }); }

  duty() {
    const s = this.g.settings, body = h('div');
    const draw = () => { const set = (f: () => void) => () => { f(); this.g.saveSettings(); this.g.audio.play('ui'); draw(); };
      clear(body).append(h('div.picks', {}, ...MODES.map((m) => h(`button.pick${s.mode === m ? '.on' : ''}`, { 'aria-pressed': String(s.mode === m), onclick: set(() => (s.mode = m)) }, h('b', {}, MODE_TEXT[m].n[L()]), h('small', {}, MODE_TEXT[m].d[L()])))),
        h('h3', {}, `${t('day')} / ${t('night')}`), s.mode === 'daily' ? h('p.note', {}, `${dateText()}: ${t(dailySetup(dhakaDate(Date.now())).shift)}`) : h('div.shifts', {}, ...(['day', 'night', 'random'] as const).map((k) => h(`button.pick${s.shift === k ? '.on' : ''}`, { 'aria-pressed': String(s.shift === k), onclick: set(() => (s.shift = k)) }, icon({ day: 'sun', night: 'moon', random: 'dice' }[k], 30), h('b', {}, t(k)), h('small', {}, t(`${k}T`)))))); };
    draw(); this.sheet(t('mDuty'), body, [h('button.btn.red', { onclick: () => this.g.beginFromMenu() }, icon('whistle', 26), t('start')), h('button.btn.cream', { onclick: () => this.maps() }, icon('map', 24), t('mMap'))]);
  }
  maps() {
    const s = this.g.settings;
    this.sheet(t('mMap'), h('div.picks', { style: 'grid-template-columns:repeat(auto-fill,minmax(255px,1fr))' }, ...MAP_IDS.map((id) => { const m = mapById(id), on = s.map === id; return h(`button.pick${on ? '.on' : ''}`, { 'aria-pressed': String(on), onclick: () => { s.map = id; if (s.mode === 'daily') s.mode = 'classic'; this.g.saveSettings(); this.g.audio.play('ui'); this.g.previewMap(); this.show(); } }, h('div.row', {}, plan(id) as unknown as HTMLElement, h('span', {}, h('b', {}, m[getLang()]), h('small', {}, getLang() === 'bn' ? m.blurbBn : m.blurbEn), h('small', { style: 'color:#b0101f' }, '★'.repeat(m.difficulty) + '☆'.repeat(3 - m.difficulty))))); })), [], { w: 900 });
  }
  daily() {
    const d = dailySetup(dhakaDate(Date.now())), m = mapById(d.map), s = this.g.settings;
    this.sheet(t('mDaily'), h('div', { style: 'text-align:center' }, h('p', { style: 'font-size:17px;margin:0' }, dateText()), h('div', { style: 'display:grid;place-items:center;margin:8px' }, plan(d.map) as unknown as HTMLElement), h('b', { style: 'font:800 26px var(--disp)' }, m[getLang()]), h('p', { style: 'margin:2px 0;font-size:17px' }, `${t(d.shift)} (${t(`${d.shift}T`)})`), h('p.note', {}, MODE_TEXT.daily.d[L()])), [h('button.btn.red', { onclick: () => { s.mode = 'daily'; this.g.saveSettings(); this.g.beginFromMenu(); } }, icon('whistle', 26), t('start')), h('button.btn', { onclick: () => this.board('daily') }, icon('trophy', 24), t('board'))], { w: 560 });
  }

  board(mode: Mode = this.g.settings.mode as Mode, period: Period = 'day', back?: () => void) {
    const list = h('div'), me = h('div.mine'), tabs = h('div.tabs'); let ticket = 0;
    const load = async () => {
      const my = ++ticket; clear(list).append(h('p.empty', {}, t('lbLoad'))); const best = this.g.profile.best[mode] ?? 0;
      const local = () => clear(me).append(h('span', {}, `${t('lbLocal')}: `, h('b', {}, money(best)))); local();
      const [b, r] = await Promise.all([api.board(mode, period), api.me(mode)]); if (my !== ticket) return;
      if (r.ok) { const x = r.data.ranks[period]; clear(me).append(h('span', {}, `${t('lbMe')}: `, x ? h('b', {}, `#${num(x.rank)}, ${money(x.score)}`) : t('lbNoRank')), h('span', {}, `${t('rBest')}: `, h('b', {}, money(best)))); }
      if (!b.ok) { clear(list).append(h('div.empty', {}, t(b.why === 'unconfigured' ? 'lbOff' : 'lbErr'), h('div', { style: 'margin-top:14px' }, h('button.btn.sm', { onclick: load }, icon('again', 20), t('retry'))))); return; }
      clear(list).append(b.data.rows.length ? h('ol.lb', {}, ...b.data.rows.map((x) => h('li', {}, h('b', {}, num(x.rank)), h('span', {}, x.name), h('b', {}, money(x.score))))) : h('p.empty', {}, t('lbEmpty')));
    };
    const draw = () => { if (mode === 'daily') period = 'day'; const sel = h('select.selbox', { 'aria-label': t('mDuty'), onchange: (e: Event) => { mode = (e.target as HTMLSelectElement).value as Mode; draw(); } }, ...MODES.map((m) => h('option', { value: m, selected: m === mode }, MODE_TEXT[m].n[L()]))); clear(tabs).append(...(mode === 'daily' ? (['day'] as const) : (['day', 'week', 'all'] as const)).map((p) => h(`button.tab${p === period ? '.on' : ''}`, { onclick: () => { period = p; draw(); } }, t({ day: 'lbDay', week: 'lbWeek', all: 'lbAll' }[p]))), sel); void load(); };
    draw(); this.sheet(t('mBoard'), h('div', {}, tabs, me, list, h('p.note', {}, t('lbNote'))), [], { back });
  }

  officer() {
    const g = this.g, p = g.profile, r = rankOf(p.lifetime), next = RANKS[r + 1], body = h('div');
    const draw = () => clear(body).append(
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;justify-content:space-between' }, h('div', {}, h('b', { style: 'font:800 25px/1.25 var(--disp)' }, p.name || t('title')), h('div', { style: 'font-size:16px' }, `${t('oRank')}: ${pair(RANK_TEXT[r])}`)), h('button.btn.sm', { onclick: () => this.askName((n) => { void g.rename(n); this.officer(); }, () => this.officer()) }, t('oRename'))),
      h('h3', {}, `${t('oLife')}: ${money(p.lifetime)}`), h('div.bar', {}, h('i', { style: `width:${next ? ((p.lifetime - RANKS[r]) / (next - RANKS[r])) * 100 : 100}%` })), h('p.note', {}, `${next ? t('oNext', money(next - p.lifetime)) : t('oMax')} ${t('oShifts')}: ${num(p.shifts)}`),
      h('h3', {}, t('oGear')), h('p.note', { style: 'margin:0 0 8px' }, t('oGearNote')),
      ...(Object.keys(SLOT_TEXT) as Slot[]).map((s) => h('div', { style: 'margin-bottom:10px' }, h('div', { style: 'font-size:15px;margin-bottom:4px' }, pair(SLOT_TEXT[s])), h('div.gear', {}, ...ITEMS.filter((i) => i.slot === s).map((i) => { const ok = unlocked(i, p), why = i.rank !== undefined ? pair(RANK_TEXT[i.rank]) : i.ach ? pair(ACHIEVEMENTS.find((a) => a.id === i.ach)!.n) : ''; return h(`button${p.gear[s] === i.id ? '.on' : ''}`, { disabled: !ok, 'aria-pressed': String(p.gear[s] === i.id), title: why, onclick: () => { p.gear[s] = i.id; g.store.save(); g.applyGear(); g.audio.play(s === 'whistle' ? 'whistle' : 'ui'); draw(); } }, h('i', { style: `background:${i.c}` }, ok ? null : icon('lock', 15)), ok ? pair(i.n) : `${pair(i.n)} (${why})`); })))),
      h('h3', {}, `${t('oAch')} ${num(p.achievements.length)}/${num(ACHIEVEMENTS.length)}`), h('div.ach', {}, ...ACHIEVEMENTS.map((a) => h(`div${p.achievements.includes(a.id) ? '' : '.no'}`, {}, icon(p.achievements.includes(a.id) ? a.icon : 'lock', 30), h('span', {}, h('b', {}, pair(a.n)), h('small', {}, pair(a.d)))))));
    draw(); this.sheet(t('mOfficer'), body, [], { w: 820 });
  }

  help() {
    const S = getLang() === 'bn' ? [['hand', 'রাস্তায় দাঁড়িয়ে গাড়ি থামান। হলুদ তীর যেটার উপর, সেটাই থামবে। গাড়িতে চাপ দিয়েও বাছতে পারেন।'], ['docs', 'থামা গাড়ির কাছে গেলে মামলার টেবিল খুলবে। চোখে পড়া দোষ আগেই টিক দেওয়া থাকে, কাগজ দেখলে লুকানো দোষ বের হয়।'], ['stamp', '১২ সেকেন্ডের মধ্যে পরের মামলা দিলে মামলার ঝড় বাড়ে, ×১০ পর্যন্ত।'], ['fake', 'নির্দোষকে ভুয়া মামলা দিলে টাকা আছে, ঝুঁকিও আছে। সাংবাদিকের ক্যামেরা আধা সেকেন্ড দেখলেই ডিউটি বাতিল। সরে গেলে লেখা থেমে যায়।'], ['cam', 'নিউজ ভ্যানের সামনে আলোর ফালিটাই ক্যামেরার চোখ। বাস বা দেয়ালের আড়ালে থাকলে দেখে না।'], ['bike', 'কেউ পালালে বাইকে ওঠেন। ধাক্কা না দিয়ে পাশে পাশে চালান, সবুজ দাগ ভরলেই ধরা।'], ['rong', 'চায়ের কাপ ভরলে চাপ দিয়ে একটা নাস্তা বাছেন।'], ['whistle', 'মোড়ে বাঁশি দিলে সামনের পাশের গাড়ি ছাড়ে। অ্যাম্বুলেন্স এলে বাঁশি বা সাইরেন দিয়ে রাস্তা খালি করেন।'], ['clock', 'ডিউটি ঠিক ৮ মিনিট। শেষ হয় দুইভাবে: সময় ফুরালে, নয়তো ভুয়া মামলা ক্যামেরায় ধরা পড়লে।']]
      : [['hand', 'Stand at the road and stop vehicles. The yellow arrow shows which one; tap any vehicle to pick it.'], ['docs', 'Walk up to a stopped vehicle to open the case desk. Visible offences are already ticked; papers reveal hidden ones.'], ['stamp', 'Issue the next case within 12 seconds to grow the case storm, up to ×10.'], ['fake', 'Faking a case on an innocent driver pays, but half a second on a journalist camera ends the duty. Move to abort.'], ['cam', 'The pale wedge in front of a news van is what its camera sees. Buses and walls block it.'], ['bike', 'If someone runs, get on the bike. Ride alongside, never ram; when the green bar fills, they are caught.'], ['rong', 'When the tea cup is full, tap it and pick a snack.'], ['whistle', 'Whistle at a junction to release the side you face. Clear the way for ambulances with the whistle or siren.'], ['clock', 'A duty is exactly 8 minutes. It ends in two ways: time runs out, or a fake case is caught on camera.']];
    const k = this.g.settings.keys, keyed = matchMedia('(pointer: fine)').matches;
    this.sheet(t('mHelp'), h('div', {}, h('ul.steps', {}, ...S.map(([i, x]) => h('li', {}, h('span.round', {}, icon(i, 26)), h('span', {}, x)))), keyed ? h('h3', {}, t('sKeys')) : null, keyed ? h('div.keys', {}, ...ACTIONS.map((a) => h('div.set', {}, t(`k${a[0].toUpperCase()}${a.slice(1)}`), h('span.key', {}, keyLabel(k[a]))))) : h('p.note', {}, t('rotate'))), [h('button.btn.red', { onclick: () => this.g.practice() }, icon('hand', 24), t('tutPractice'))], { w: 820 });
  }

  settings(back?: () => void) {
    const g = this.g, s = g.settings, body = h('div'); let armed = false;
    const ch = (f: () => void, redraw = true) => { f(); g.saveSettings(); g.applySettings(); if (redraw) draw(); };
    const seg = <T,>(v: T, o: [T, string][], f: (x: T) => void) => h('div.seg', {}, ...o.map(([x, n]) => h(`button${x === v ? '.on' : ''}`, { 'aria-pressed': String(x === v), onclick: () => { ch(() => f(x)); g.audio.play('ui'); } }, n)));
    const onoff = (v: boolean, f: (x: boolean) => void) => seg(v, [[true, t('on')], [false, t('off')]], f), row = (n: string, c: HTMLElement) => h('div.set', {}, n, c);
    const vol = (n: string, key: 'master' | 'sfx' | 'voice' | 'ambience' | 'music') => row(n, h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(s[key]), 'aria-label': n, oninput: (e: Event) => ch(() => (s[key] = Number((e.target as HTMLInputElement).value)), false), onchange: () => g.audio.play('score') }));
    const draw = () => clear(body).append(h('div.rows', {},
      row(t('sLang'), seg<Lang>(s.lang, [['bn', 'বাংলা'], ['en', 'English']], (x) => { s.lang = x; setLang(x); setTimeout(() => this.settings(back)); })),
      h('h3', {}, t('sSound')), row(t('sMute'), onoff(s.mute, (x) => (s.mute = x))), vol(t('sMaster'), 'master'), vol(t('sSfx'), 'sfx'), vol(t('sVoice'), 'voice'), vol(t('sAmb'), 'ambience'), vol(t('sMusic'), 'music'),
      h('h3', {}, t('sGfx')), row(t('sQual'), seg<Settings['quality']>(s.quality, [['auto', t('auto')], ['low', t('low')], ['medium', t('medium')], ['high', t('high')]], (x) => (s.quality = x))), row(t('sFps'), seg<Settings['fps']>(s.fps, [[0, t('auto')], [30, num(30)], [60, num(60)]], (x) => (s.fps = x))), row(t('sShadow'), seg<Settings['shadows']>(s.shadows, [['auto', t('auto')], ['off', t('off')], ['low', t('low')], ['high', t('high')]], (x) => (s.shadows = x))), row(t('sPart'), seg(s.particles, [[0.25, t('low')], [0.6, t('medium')], [1, t('high')]], (x) => (s.particles = x))), row(t('sDetail'), seg(s.detail, [[0, t('low')], [0.5, t('medium')], [1, t('high')]], (x) => (s.detail = x))), row(t('sShake'), onoff(s.shake, (x) => (s.shake = x))), row(t('sMotion'), onoff(s.reduced, (x) => (s.reduced = x))), h('p.note', {}, t('sGfxNote')),
      h('h3', {}, t('sCtrl')), row(t('sLeft'), onoff(s.left, (x) => (s.left = x))), row(t('sVib'), onoff(s.vibrate, (x) => (s.vibrate = x))), row(t('sMini'), onoff(s.minimap, (x) => (s.minimap = x))), row(t('sFull'), h('button.btn.sm.white', { onclick: () => g.fullscreen() }, icon('full', 20), t('sFull')))),
      h('h3', {}, t('sKeys')), h('div.keys', {}, ...ACTIONS.map((a) => h('div.set', {}, t(`k${a[0].toUpperCase()}${a.slice(1)}`), h('button.key', { onclick: (e: Event) => { const b = e.currentTarget as HTMLElement; b.textContent = t('sKeyWait'); g.keys.capture = (code) => { ch(() => { const clash = (ACTIONS as readonly Action[]).find((o) => o !== a && s.keys[o] === code); if (clash) s.keys[clash] = s.keys[a]; s.keys[a] = code; }); }; } }, keyLabel(s.keys[a]))))), h('p', {}, h('button.btn.sm.white', { onclick: () => ch(() => (s.keys = { ...DEFAULT_KEYS })) }, t('sKeyReset'))),
      h('h3', {}, t('sData')), h('p.note', { style: 'margin:0 0 8px' }, t('nameNote')), g.install ? h('p', {}, h('button.btn.sm.green', { onclick: () => g.promptInstall() }, icon('down', 20), t('sInstall'))) : h('span'), back ? h('span') : h('button.btn.sm.red', { onclick: () => { if (!armed) { armed = true; draw(); return; } void g.resetProfile(); } }, icon('x', 18), t(armed ? 'sResetSure' : 'sReset')));
    draw(); this.sheet(t('mSettings'), body, [], { w: 760, back });
  }

  pause() {
    const g = this.g; let sure = false; const q = h('button.btn.cream', { onclick: () => { if (!sure) { sure = true; q.textContent = t('quitSure'); return; } g.abandon(); } }, t('quit'));
    this.sheet(t('pause'), h('p.note', { style: 'margin:0;font-size:16px' }, t('quitNote')), [h('button.btn.red', { onclick: () => g.resume() }, icon('go', 24), t('resume')), h('button.btn.white', { onclick: () => this.settings(() => this.pause()) }, icon('gear', 22), t('mSettings')), q], { w: 560, back: () => g.resume() });
  }
  loading() { clear(this.root).append(h('div.load', {}, h('div.cupspin', {}, icon('rong', 74)), t('loading'))); }
  fatal(k: string) { clear(this.root).append(h('div.load', {}, icon('rong', 74), t(k))); }
  notice(k: string) { toast(t(k), 'info'); }
  randomShift(): Shift { return Math.random() < 0.5 ? 'day' : 'night'; }
}
