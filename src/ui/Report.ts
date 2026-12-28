import type { Mode } from '../../shared/rules';
import { POWERS } from '../../shared/rules';
import { NEWS_HEADLINES, TICKER } from '../data/dialogues';
import { dayTime, getLang, group, money, num, pair, t } from '../data/localization';
import { mapById } from '../data/maps';
import { CHANNELS } from '../data/signs';
import { minuteOfDay } from '../game/DutyClock';
import type { World } from '../game/World';
import { clear, h, icon } from './dom';
import { toast } from './HUD';
import { shareCard } from './ShareCard';

const root = () => document.getElementById('ui')!;
export interface Summary {
  dq: boolean; score: number; cases: number; legit: number; fakes: number; chases: number; streak: number; phones: number; press: number; tea: number; singara: number; amb: number; rep: number; bosses: number; title: string; name: string; mode: Mode; map: string; channel: string; newBest: boolean; best: number;
}
const TITLES: [string, string][] = [['মিরপুরের মামলা মেশিন', 'The case machine'], ['চায়ের কাপের সম্রাট', 'Emperor of the tea cup'], ['ধাওয়ার ডন', 'Don of the chase'], ['কাগজ বিশেষজ্ঞ', 'Paperwork expert'], ['সিগন্যালের সুলতান', 'Sultan of signals'], ['সাংবাদিকের প্রিয় মুখ', "The press's favourite face"], ['সৎ ট্রাফিক মামা', 'Honest traffic mama'], ['গুলিস্তানের গর্জন', 'Roar of Gulistan'], ['ভুয়া মামলার কারিগর', 'Craftsman of fake cases'], ['জীবন বাঁচানো মামা', 'Life-saving mama'], ['ছায়ায় দাঁড়ানো মামা', 'Mama in the shade'], ['বড় মাছের জেলে', 'Fisher of big fish']];

export function summarise(w: World, name: string, best: number): Summary {
  const e = w.engine, s = w.stats, dq = w.over === 'caught', tea = POWERS.reduce((n, p, i) => n + (p === 'rong' || p === 'dudh' || p === 'malai' ? e.powers[i] : 0), 0);
  const k = dq ? 5 : s.fakes > s.legit && s.fakes > 2 ? 8 : s.bosses.length >= 2 ? 11 : e.chasesWon >= 5 ? 2 : w.missions.won >= 2 ? 9 : s.docsRight >= 3 ? 3 : s.legit >= 22 ? (w.def.id === 'gulistan' ? 7 : 0) : e.bonuses[3] >= 5 ? 4 : e.powers.reduce((a, b) => a + b, 0) >= 5 ? 1 : s.legit < 4 ? 10 : !s.fakes ? 6 : 1;
  const van = w.press.vans.find((v) => v.proof) ?? w.press.vans[0];
  return { dq, score: w.eligibleScore, cases: s.legit + s.fakes, legit: s.legit, fakes: s.fakes, chases: e.chasesWon, streak: e.maxStreak, phones: s.phones, press: s.press, tea, singara: e.powers[POWERS.indexOf('singara')], amb: w.missions.won, rep: Math.round(w.rep), bosses: s.bosses.length, title: pair(TITLES[k]), name, mode: w.mode, map: mapById(w.def.id)[getLang()], channel: van ? CHANNELS[van.v.name % 5][0] : CHANNELS[0][0], newBest: !dq && w.eligibleScore > best && w.eligibleScore > 0, best: Math.max(best, w.eligibleScore) };
}

/** Viewfinder overlay while the offence freezes on the journalist's camera. */
export function viewfinder(w: World) { clear(root()).append(h('div.finder', {}, h('b', {}, h('i'), 'REC'), h('time', {}, dayTime(minuteOfDay(w.shift, w.tick)))), h('div.flash')); }
/** The fictional bulletin, around the frame that was actually captured. */
export function bulletin(w: World, shot: string, s: Summary) {
  const L = getLang() === 'bn' ? 0 : 1, head = NEWS_HEADLINES[Math.floor(Math.random() * NEWS_HEADLINES.length)][L];
  clear(root()).append(h('div.news', { role: 'alert' }, h('div.shot', {}, h('img', { src: shot, alt: '' }), h('span', {}, `${s.map}, ${dayTime(minuteOfDay(w.shift, w.tick))}`)), h('div.live', {}, h('i'), t('live')), h('div.chan', {}, s.channel), h('div.lower', {}, h('em', {}, t('breaking')), h('h1', {}, head)), h('div.ticker', {}, h('span', {}, TICKER.map((x) => x[L]).join('   ●   ')))), h('div.flash'));
  return head;
}

export interface ReportActions { again(): void; home(): void; board(): void; next?: () => void; practice: boolean }
export function report(s: Summary, a: ReportActions) {
  const url = location.origin, rank = h('p.rankline', {}, `${t('rRank')}: `, h('b', {}, t(s.dq ? 'rkNo' : a.practice ? 'rkLocal' : 'rkWait')));
  const text = () => `${s.dq ? t('shareDq') : t('shareText', num(s.cases), money(s.score), num(s.tea), num(s.singara))}\n${url}`;
  const card = async () => new File([await shareCard(s, url)], 'chanasta-duty.png', { type: 'image/png' });
  const save = async () => { const f = await card(), l = h('a', { href: URL.createObjectURL(f), download: f.name }) as unknown as HTMLAnchorElement; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 4000); };
  const copy = async () => { try { await navigator.clipboard.writeText(text()); } catch { const x = h('textarea', { value: text() }) as unknown as HTMLTextAreaElement; document.body.append(x); x.select(); document.execCommand('copy'); x.remove(); } toast(t('copied'), 'good'); };
  const share = async () => { try { const f = await card(); if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], text: text() }); else if (navigator.share) await navigator.share({ title: t('title'), text: text(), url }); else await copy(); } catch (e) { if ((e as Error).name !== 'AbortError') toast(t('shareFail'), 'warn'); } };
  const fact = (k: string, v: string) => h('div', {}, h('dt', {}, t(k)), h('dd', {}, v)), amount = h('b', {}, money(0));
  const box = h('div.sheet.slip', { style: '--w:900px' }, h('section.paper', { role: 'dialog', 'aria-label': t('rTitle') }, h('header', {}, h('h2', {}, `${t('rTitle')}`), h('span', { style: 'font:700 15px var(--body)' }, `${s.name}, ${s.map}`)), h('div.scroll', {}, h('div.cols', {},
    h(`div.big${s.dq ? '.dq' : ''}`, {}, h('div', { style: 'font:800 19px/1.35 var(--disp)' }, s.dq ? t('rFine') : t('rDone')), amount, h(`div.seal${s.dq ? '' : '.ok'}`, {}, s.dq ? t('rDq') : s.title), s.dq ? h('p.why', {}, t('rDqWhy', s.channel)) : null, s.newBest ? h('p', { style: 'margin:8px 0 0;font:800 20px var(--disp);color:#b0101f' }, t('rNew')) : null, rank, h('p.rankline', { style: 'margin:0' }, `${t('rBest')}: `, h('b', {}, money(s.best)))),
    h('dl.facts', {}, fact('rCases', num(s.cases)), fact('rFine', money(s.score)), fact('rChase', num(s.chases)), fact('rStreak', num(s.streak)), fact('rLegit', num(s.legit)), fact('rFake', num(s.fakes)), fact('rPhone', num(s.phones)), fact('rPress', num(s.press)), fact('rTea', num(s.tea)), fact('rSing', num(s.singara)), fact('rAmb', num(s.amb)), fact('rBoss', num(s.bosses)), fact('rRep', `${num(s.rep)}%`)))),
  h('footer', {}, a.next ? h('button.btn.red', { onclick: a.next }, icon('go', 24), t('nextShift')) : h('button.btn.red', { onclick: a.again }, icon('again', 24), t(s.dq ? 'instant' : 'again')), a.next ? h('button.btn.cream', { onclick: a.again }, t('again')) : null, h('button.btn', { onclick: share }, icon('share', 22), t('share')), h('button.btn.white', { onclick: save }, icon('down', 22), t('download')), h('button.btn.white', { onclick: copy }, icon('copy', 22), t('copy')), h('button.btn.cream', { onclick: a.board }, icon('trophy', 22), t('board')), h('button.btn.cream', { onclick: a.home }, icon('home', 22), t('home')))));
  clear(root()).append(box);
  const t0 = performance.now(), run = () => { const k = Math.min(1, (performance.now() - t0) / 1100); amount.textContent = `৳${num(group(s.score * (1 - (1 - k) ** 3)))}`; if (k < 1 && box.isConnected) requestAnimationFrame(run); }; run();
  return { setRank: (x: string) => { rank.lastElementChild!.textContent = x; }, alive: () => box.isConnected };
}
