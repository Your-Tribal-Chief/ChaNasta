import { LEGACY_MODES, MAP_IDS, MODES, RANKS, isSurvival, type MapId, type Mode, type Shift } from '../../shared/rules';
import { dailySetup } from '../../shared/daily';
import { cleanName, type Period } from '../../shared/schemas';
import { dhakaDate } from '../../shared/time';
import { ACHIEVEMENTS, ITEMS, SLOT_TEXT, rankOf, unlocked, type Slot } from '../data/achievements';
import { MODE_TEXT, RANK_TEXT, dateText, getLang, money, num, pair, setLang, t, type Lang } from '../data/localization';
import { mapById } from '../data/maps';
import { ACTIONS, DEFAULT_KEYS, keyLabel, type Action } from '../input/KeyboardControls';
import type { Settings } from '../storage/Settings';
import { api } from '../storage/Api';
import { bestOf } from '../storage/PlayerProfile';
import { RECORDED } from '../data/voices';
import { TAGLINES } from '../data/survivalText';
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
    clear(this.root).append(h('div.menu', {}, logo() as unknown as HTMLElement, this.tag(),
      h('button.btn.go', { onclick: () => g.beginFromMenu() }, icon('whistle', 36), t('start')),
      h('nav.posts', {}, sign('cap', 'mDuty', () => this.duty()), sign('map', 'mMap', () => this.maps()), sign('trophy', 'mBoard', () => this.board(), true), sign('star', 'mOfficer', () => this.officer()), sign('cal', 'mDaily', () => this.daily(), true), sign('help', 'mHelp', () => this.help()), sign('gear', 'mSettings', () => this.settings())),
      h('div.who', {}, h('button.idcard', { onclick: () => this.officer() }, icon(p.gear.badge === 'cup' ? 'rong' : p.gear.badge, 30), h('span', { style: 'min-width:0' }, h('b', {}, p.name || t('title')), h('small', {}, pair(RANK_TEXT[rankOf(p.lifetime)]))))),
      h('div.sel', {}, h('b', {}, mode.n[L()]), h('br'), `${mapById(daily?.map ?? s.map)[getLang()]}, ${t(shift === 'random' ? 'random' : shift)}`)));
  }

  /** The main line first, then the others take turns while the menu is open. */
  private tag() {
    const el = h('p.tag', {}, t('tagline')); let i = 0; const id = setInterval(() => { if (!el.isConnected) { clearInterval(id); return; } i = (i + 1) % TAGLINES.length; el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); el.textContent = pair(TAGLINES[i]); }, 4200); return el;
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
      clear(body).append(h('div.picks', {}, ...MODES.map((m) => h(`button.pick${s.mode === m ? '.on' : ''}`, { 'aria-pressed': String(s.mode === m), onclick: set(() => (s.mode = m)) }, h('b', {}, MODE_TEXT[m].n[L()], (LEGACY_MODES as readonly string[]).includes(m) ? h('em', {}, t('legacy')) : null), h('small', {}, MODE_TEXT[m].d[L()])))),
        h('h3', {}, `${t('day')} / ${t('night')}`), s.mode === 'daily' ? h('p.note', {}, `${dateText()}: ${t(dailySetup(dhakaDate(Date.now())).shift)}`) : h('div.shifts', {}, ...(['day', 'night', 'random'] as const).map((k) => h(`button.pick${s.shift === k ? '.on' : ''}`, { 'aria-pressed': String(s.shift === k), onclick: set(() => (s.shift = k)) }, icon({ day: 'sun', night: 'moon', random: 'dice' }[k], 30), h('b', {}, t(k)), h('small', {}, t(`${k}T`)))))); };
    draw(); this.sheet(t('mDuty'), body, [h('button.btn.red', { onclick: () => this.g.beginFromMenu() }, icon('whistle', 26), t('start')), h('button.btn.cream', { onclick: () => this.maps() }, icon('map', 24), t('mMap'))]);
  }
  maps() {
    const s = this.g.settings;
    this.sheet(t('mMap'), h('div.picks', { style: 'grid-template-columns:repeat(auto-fill,minmax(255px,1fr))' }, ...MAP_IDS.map((id) => { const m = mapById(id), on = s.map === id; return h(`button.pick${on ? '.on' : ''}`, { 'aria-pressed': String(on), onclick: () => { s.map = id; if (s.mode === 'daily') s.mode = 'survival'; this.g.saveSettings(); this.g.audio.play('ui'); this.g.previewMap(); this.show(); } }, h('div.row', {}, plan(id) as unknown as HTMLElement, h('span', {}, h('b', {}, m[getLang()]), h('small', {}, getLang() === 'bn' ? m.blurbBn : m.blurbEn), h('small', { style: 'color:#b0101f' }, '★'.repeat(m.difficulty) + '☆'.repeat(3 - m.difficulty))))); })), [], { w: 900 });
  }
  daily() {
    const d = dailySetup(dhakaDate(Date.now())), m = mapById(d.map), s = this.g.settings;
    this.sheet(t('mDaily'), h('div', { style: 'text-align:center' }, h('p', { style: 'font-size:17px;margin:0' }, dateText()), h('div', { style: 'display:grid;place-items:center;margin:8px' }, plan(d.map) as unknown as HTMLElement), h('b', { style: 'font:800 26px var(--disp)' }, m[getLang()]), h('p', { style: 'margin:2px 0;font-size:17px' }, `${t(d.shift)} (${t(`${d.shift}T`)})`), h('p.note', {}, MODE_TEXT.daily.d[L()])), [h('button.btn.red', { onclick: () => { s.mode = 'daily'; this.g.saveSettings(); this.g.beginFromMenu(); } }, icon('whistle', 26), t('start')), h('button.btn', { onclick: () => this.board('daily') }, icon('trophy', 24), t('board'))], { w: 560 });
  }

  board(mode: Mode = this.g.settings.mode as Mode, period: Period = isSurvival(mode) && mode !== 'daily' ? 'week' : 'day', back?: () => void) {
    const list = h('div'), me = h('div.mine'), tabs = h('div.tabs'), state = h('div.lbstate'); let ticket = 0, old = false;
    const load = async (fresh = false) => {
      const my = ++ticket, g = this.g, best = isSurvival(mode) && !old ? bestOf(g.profile, mode) : g.profile.best[mode] ?? 0; clear(list).append(h('p.empty', { role: 'status' }, t('lbLoad')));
      const mineBox = (r: { rank: number; score: number } | null, online: boolean) => clear(me).append(h('span', {}, `${t('lbMe')}: `, r ? h('b', {}, `#${num(r.rank)}, ${money(r.score)}`) : online ? t('lbNoRank') : '…'), h('span', {}, `${t('lbLocal')}: `, h('b', {}, money(best)))); mineBox(null, false);
      const [b, r] = await Promise.all([api.board(mode, period, old, fresh), api.me(mode, old)]); if (my !== ticket) return;
      const wait = g.profile.pending.filter((p) => p.mode === mode).length, done = g.confirmed?.mode === mode && !old && Date.now() - g.confirmed.at < 180_000 ? g.confirmed : null, dr = done?.rank[period];
      clear(state).append(...(wait ? [h('p.wait', {}, icon('again', 18), t('lbWait', num(wait)))] : []), ...(done && dr ? [h('p.ok', {}, icon('check', 18), t('lbJust', money(done.score), `#${num(dr)}`))] : []));
      const x = r.ok ? r.data.ranks[period] : null; mineBox(x, r.ok);
      if (!b.ok) { clear(list).append(h('div.empty', {}, t(b.why === 'unconfigured' ? 'lbOff' : navigator.onLine === false ? 'lbOffline' : 'lbErr'), h('div', { style: 'margin-top:14px' }, h('button.btn.sm', { onclick: () => load(true) }, icon('again', 20), t('retry'))))); return; }
      // the public list may be a few seconds old; our own row is only marked where the list really has it
      let seen = false; const rows = b.data.rows.map((q) => { const mine = !!x && !seen && q.rank === x.rank && q.score === x.score; if (mine) seen = true; return h(`li${mine ? '.me' : ''}`, mine ? { 'aria-current': 'true' } : {}, h('b', {}, num(q.rank)), h('span', {}, q.name, mine ? h('em', {}, t('lbYou')) : null), h('b', {}, money(q.score))); });
      if (x && !seen && rows.length) rows.push(h('li.me.off', {}, h('b', {}, num(x.rank)), h('span', {}, r.ok ? r.data.name ?? g.profile.name : g.profile.name, h('em', {}, t('lbYou'))), h('b', {}, money(x.score))));
      clear(list).append(rows.length ? h('ol.lb', {}, ...rows) : h('p.empty', {}, t('lbEmpty')));
    };
    const draw = () => {
      const s2 = isSurvival(mode); if (mode === 'daily') period = 'day'; if (!s2 || mode === 'survival') old = false; const sel = h('select.selbox', { 'aria-label': t('mDuty'), onchange: (e: Event) => { mode = (e.target as HTMLSelectElement).value as Mode; draw(); } }, ...MODES.map((m) => h('option', { value: m, selected: m === mode }, MODE_TEXT[m].n[L()])));
      clear(tabs).append(...(mode === 'daily' ? (['day'] as const) : (['week', 'day', 'all'] as const)).map((p) => h(`button.tab${p === period ? '.on' : ''}`, { 'aria-pressed': String(p === period), onclick: () => { period = p; draw(); } }, t({ day: 'lbDay', week: 'lbWeek', all: 'lbAll' }[p]))), sel, s2 && mode !== 'survival' ? h('div.seg', {}, ...([false, true] as const).map((o) => h(`button${o === old ? '.on' : ''}`, { onclick: () => { old = o; draw(); } }, t(o ? 'lbOld' : 'lbSeason')))) : h('span'), h('button.btn.sm.white', { 'aria-label': t('lbRefresh'), onclick: () => load(true) }, icon('again', 18), t('lbRefresh'))); void load();
    };
    draw(); this.sheet(t('mBoard'), h('div', {}, tabs, state, me, list, h('p.note', {}, `${t('lbSingle')} ${t(period === 'week' ? 'lbResetW' : 'lbResetD')}`)), [], { back });
  }

  officer() {
    const g = this.g, p = g.profile, r = rankOf(p.lifetime), next = RANKS[r + 1], body = h('div');
    const draw = () => clear(body).append(
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;justify-content:space-between' }, h('div', {}, h('b', { style: 'font:800 25px/1.25 var(--disp)' }, p.name || t('title')), h('div', { style: 'font-size:16px' }, `${t('oRank')}: ${pair(RANK_TEXT[r])}`)), h('button.btn.sm', { onclick: () => this.askName((n) => { void g.rename(n); this.officer(); }, () => this.officer()) }, t('oRename'))),
      h('div.career', {}, h('div', {}, h('small', {}, t('oBest2')), h('b', {}, money(bestOf(p, 'survival')))), h('div', {}, h('small', {}, t('oLife2')), h('b', {}, money(p.lifetime)))), h('div.bar', {}, h('i', { style: `width:${next ? ((p.lifetime - RANKS[r]) / (next - RANKS[r])) * 100 : 100}%` })), h('p.note', {}, `${next ? t('oNext', money(next - p.lifetime)) : t('oMax')} ${t('oShifts')}: ${num(p.shifts)}`),
      h('h3', {}, t('oGear')), h('p.note', { style: 'margin:0 0 8px' }, t('oGearNote')),
      ...(Object.keys(SLOT_TEXT) as Slot[]).map((s) => h('div', { style: 'margin-bottom:10px' }, h('div', { style: 'font-size:15px;margin-bottom:4px' }, pair(SLOT_TEXT[s])), h('div.gear', {}, ...ITEMS.filter((i) => i.slot === s).map((i) => { const ok = unlocked(i, p), why = i.rank !== undefined ? pair(RANK_TEXT[i.rank]) : i.ach ? pair(ACHIEVEMENTS.find((a) => a.id === i.ach)!.n) : ''; return h(`button${p.gear[s] === i.id ? '.on' : ''}`, { disabled: !ok, 'aria-pressed': String(p.gear[s] === i.id), title: why, onclick: () => { p.gear[s] = i.id; g.store.save(); g.applyGear(); g.audio.play(s === 'whistle' ? 'whistle' : 'ui'); draw(); } }, h('i', { style: `background:${i.c}` }, ok ? null : icon('lock', 15)), ok ? pair(i.n) : `${pair(i.n)} (${why})`); })))),
      h('h3', {}, `${t('oAch')} ${num(p.achievements.length)}/${num(ACHIEVEMENTS.length)}`), h('div.ach', {}, ...ACHIEVEMENTS.map((a) => h(`div${p.achievements.includes(a.id) ? '' : '.no'}`, {}, icon(p.achievements.includes(a.id) ? a.icon : 'lock', 30), h('span', {}, h('b', {}, pair(a.n)), h('small', {}, pair(a.d)))))));
    draw(); this.sheet(t('mOfficer'), body, [], { w: 820 });
  }

  help() {
    const S = getLang() === 'bn' ? [['clock', 'সময় শেষ হয় না। ধরা না খাওয়া পর্যন্ত টিকে থাকেন। ধরা খাইলে শেষ দানটা বাতিল, আগের কামাই থাকে।'], ['whistle', 'বাঁশি দিলে সামনের গাড়ি থামে। মোড়ে বাঁশি দিলে জ্যাম ছুটে, চোরের কাছে দিলে হোঁচট খায়।'], ['stamp', 'মামলা: আসল দোষে সৎ কামাই। চাকরি বাড়ে, এলাকা ঠান্ডা থাকে, টানা সৎ থাকলে গুণ বাড়ে।'], ['coins', 'চা-নাস্তা: চেপে ধরে রাখেন। টাকা বেশি, কিন্তু ওই সময় ক্যামেরা দেখলেই শেষ। ছেড়ে দিলেই বাতিল।'], ['cam', 'মাটিতে আলোর ফালি মানে ক্যামেরার চোখ। সাদা: তাকিয়ে আছে, কমলা: আপনাকে দেখছে, লাল: প্রমাণ জমছে। বাস বা দেয়ালের আড়াল কাজে লাগান।'], ['bike', 'ধাওয়া: বাইকে ওঠেন বা ডাকেন। জয়স্টিক সামনে ঠেললেই টান, পেছনে ব্রেক। গাড়ির পাশে পাশে থাকলে ধরা।'], ['lock', 'চোর ধরলে গ্রেফতার করেন, নয়তো টাকা নিয়ে ছাড়েন। ছাড়া চোর কিন্তু ফিরে আসে।'], ['crowd', 'জনতার রাগ ১০০ হলে ধাওয়া দেয়। ঘিরে ফেলার আগেই দৌড়ান বা বাইকে পালান।'], ['badge', 'চাকরির অবস্থা শূন্য হলে বরখাস্ত। কাজ করলে, চোর ধরলে আর অ্যাম্বুলেন্স পার করলে বাড়ে।'], ['rong', 'চায়ের কাপ ভরলে একটা নাস্তা বাছেন।']]
      : [['clock', 'There is no clock. Last until you are caught: the final deal is void, everything earned before it stays.'], ['whistle', 'Whistle to stop the vehicle ahead. At a junction it clears a jam, and it makes a nearby thief stumble.'], ['stamp', 'Case: honest money for real offences. It lifts job security, cools the street and builds a multiplier.'], ['coins', 'Cha-nasta: press and hold. It pays more, but one camera watching ends the run. Let go to cancel.'], ['cam', 'The wedge on the ground is what a camera sees. White is watching, orange sees you, red is collecting evidence. Hide behind buses and walls.'], ['bike', 'Chase: get on the bike or call it. Push the stick to ride, pull back to brake. Stay alongside to stop a car.'], ['lock', 'Arrest a thief, or take money and let him go. The ones you free come back.'], ['crowd', 'At 100 the angry crowd chases you. Run or ride away before they surround you.'], ['badge', 'If job security reaches zero you are suspended. Work, arrests and ambulances raise it.'], ['rong', 'When the tea cup is full, pick a snack.']];
    const k = this.g.settings.keys, keyed = matchMedia('(pointer: fine)').matches;
    this.sheet(t('mHelp'), h('div', {}, h('ul.steps', {}, ...S.map(([i, x]) => h('li', {}, h('span.round', {}, icon(i, 26)), h('span', {}, x)))), keyed ? h('h3', {}, t('sKeys')) : null, keyed ? h('div.keys', {}, ...ACTIONS.map((a) => h('div.set', {}, t(`k${a[0].toUpperCase()}${a.slice(1)}`), h('span.key', {}, keyLabel(k[a]))))) : h('p.note', {}, t('rotate'))), [h('button.btn.red', { onclick: () => this.g.practice() }, icon('hand', 24), t('tutPractice'))], { w: 820 });
  }

  settings(back?: () => void) {
    const g = this.g, s = g.settings, body = h('div'); let armed = false;
    const ch = (f: () => void, redraw = true) => { f(); g.saveSettings(); g.applySettings(); if (redraw) draw(); };
    const seg = <T,>(v: T, o: [T, string][], f: (x: T) => void) => h('div.seg', {}, ...o.map(([x, n]) => h(`button${x === v ? '.on' : ''}`, { 'aria-pressed': String(x === v), onclick: () => { ch(() => f(x)); g.audio.play('ui'); } }, n)));
    const onoff = (v: boolean, f: (x: boolean) => void) => seg(v, [[true, t('on')], [false, t('off')]], f), row = (n: string, c: HTMLElement) => h('div.set', {}, n, c);
    const vol = (n: string, key: 'master' | 'sfx' | 'voice' | 'ambience' | 'music' | 'meme' | 'vehicle') => row(n, h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(s[key]), 'aria-label': n, oninput: (e: Event) => ch(() => (s[key] = Number((e.target as HTMLInputElement).value)), false), onchange: () => g.audio.play('score') }));
    const draw = () => clear(body).append(h('div.rows', {},
      row(t('sLang'), seg<Lang>(s.lang, [['bn', 'বাংলা'], ['en', 'English']], (x) => { s.lang = x; setLang(x); setTimeout(() => this.settings(back)); })),
      h('h3', {}, t('sSound')), row(t('sMute'), onoff(s.mute, (x) => (s.mute = x))), vol(t('sMaster'), 'master'), vol(t('sVoice'), 'voice'), vol(t('sMeme'), 'meme'), vol(t('sVehicle'), 'vehicle'), vol(t('sSfx'), 'sfx'), vol(t('sAmb'), 'ambience'), vol(t('sMusic'), 'music'), h('p.note', { style: 'margin:0' }, t('sClips', num(RECORDED))),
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
