import { MODES, POWERS, type Mode } from '../../shared/rules';
import { cleanName, packChallenge, type Challenge } from '../../shared/schemas';
import type { Outcome } from '../../shared/survival';
import { TICKER } from '../data/dialogues';
import { HEADLINES, REASON, SIN, TITLES2, WHO } from '../data/survivalText';
import { MODE_TEXT, clockText, dayTime, getLang, group, money, num, pair, t } from '../data/localization';
import { mapById } from '../data/maps';
import { CHANNELS } from '../data/signs';
import { minuteOfDay } from '../game/DutyClock';
import type { World } from '../game/World';
import { clear, h, icon } from './dom';
import { toast } from './HUD';
import { newsCard, type CardSize } from './ShareCard';
import { nameNote, syncNote, syncText, syncTone } from './Sync';
import type { Fail } from '../storage/Api';
import type { NameState, Sync } from '../storage/Ranked';

const root = () => document.getElementById('ui')!;
export interface RunSummary {
  /** the attempt this page belongs to; everything it says about the ranking is looked up by this */
  id: string; outcome: Outcome; reason: string; headline: string; title: string; name: string; mode: Mode; map: string; channel: string; secs: number; score: number; gov: number; bank: number; extra: number;
  legit: number; fakes: number; bribes: number; arrests: number; released: number; vipIgnored: number; crowd: number; mult: number; tea: number; best: number; newBest: boolean; photo: string;
}
const fill = (s: string, a: string[]) => s.replace(/\{(\d)\}/g, (_, i) => a[+i] ?? '');
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function summariseRun(w: World, name: string, best: number, id = ''): RunSummary {
  const s = w.sv!, e = s.engine, x = s.stats, out = w.over as Outcome, by = s.caughtBy, secs = Math.floor(w.tick / 60), map = mapById(w.def.id)[getLang()], score = e.score, channel = CHANNELS[(by?.channel ?? 0) % CHANNELS.length][0];
  const who = by ? (by.kind === 'tv' ? `${pair(WHO.tv)} (${channel})` : pair(WHO[by.kind])) : '', vip = e.vip[1] + e.vip[2], tea = e.powers.reduce((a, b) => a + b, 0), dirty = e.fakes + e.bribes + e.released, honest = e.cases + e.arrests;
  const k = score >= 1_000_000 ? 'crore' : x.sleeps >= 2 ? 'sleepy' : dirty === 0 && honest >= 5 ? 'honest' : out === 'crowd_capture' ? 'enemy' : e.arrests >= 5 && e.arrests >= dirty ? 'don' : e.powers[POWERS.indexOf('biryani')] >= 2 ? 'biryani' : out === 'caught_creator' || out === 'caught_vlogger' ? 'viral' : dirty >= 7 ? 'emperor' : e.cases >= 10 ? 'machine' : by ? 'face' : honest + dirty < 3 ? 'fresh' : 'emperor';
  const long = clockText(secs), h2 = score >= 150_000 && Math.random() < 0.6 ? fill(pair(HEADLINES.rich[0]), [map, long, money(score)]) : pair(pick(out === 'crowd_capture' ? HEADLINES.crowd : out === 'suspended' ? (x.bikeLost && Math.random() < 0.5 ? HEADLINES.bike : HEADLINES.job) : HEADLINES[s.lastSin] ?? HEADLINES.bribe));
  return { id, outcome: out, reason: fill(pair(REASON[out]), [who, pair(SIN[s.lastSin] ?? SIN[''])]), headline: h2, title: fill(pair(TITLES2[k]), [map]), name, mode: w.mode, map, channel, secs, score, gov: e.gov, bank: e.bank, extra: e.extra, legit: e.cases, fakes: e.fakes, bribes: e.bribes, arrests: e.arrests, released: e.released, vipIgnored: vip, crowd: x.crowdEscapes, mult: e.maxMult, tea, best: Math.max(best, score), newBest: score > best && score > 0, photo: '' };
}

/** First second: what happened and a way straight back in. The recap that follows can always be skipped. */
export function gameOver(w: World, s: RunSummary, a: { again(): void; skip(): void }) {
  const job = s.outcome === 'suspended', cam = !!w.sv!.caughtBy;
  clear(root()).append(h('div.go2', { role: 'alert', onclick: () => a.skip() }, cam ? h('div.finder', {}, h('b', {}, h('i'), 'REC'), h('time', {}, dayTime(minuteOfDay(w.shift, w.tick)))) : null, h('div.flash'), h('div.go2-t', {}, h('h1', {}, t(job ? 'goHeadJob' : 'goHead')), h('p', {}, s.reason), h('strong', {}, money(s.score)), s.newBest ? h('em', {}, t('rNew')) : null),
    h('div.go2-b', {}, h('button.btn.red', { onclick: (e: Event) => { e.stopPropagation(); a.again(); } }, icon('again', 26), t('goAgain')), h('button.btn.cream', { onclick: (e: Event) => { e.stopPropagation(); a.skip(); } }, t('goSkip')))));
}
/** Swap the freeze-frame for the bulletin without touching the buttons. */
export function onAir(w: World, s: RunSummary) {
  const g = root().querySelector('.go2'); if (!g) return; const L = getLang() === 'bn' ? 0 : 1; g.classList.add('air'); g.querySelector('.finder')?.remove(); g.querySelector('.go2-t')?.remove();
  g.prepend(h('div.news', {}, h('div.shot', {}, h('img', { src: s.photo, alt: '' }), h('span', {}, `${s.map}, ${dayTime(minuteOfDay(w.shift, w.tick))}`)), h('div.live', {}, h('i'), t('live')), h('div.chan', {}, s.channel), h('div.lower', {}, h('em', {}, t('breaking')), h('h1', {}, s.headline)), h('div.ticker', {}, h('span', {}, [s.reason, ...TICKER.map((x) => x[L])].join('   ●   ')))));
}

export interface RunActions {
  again(): void; home(): void; board(): void; named: boolean; rename(n: string): Promise<{ ok: true; name: string } | Fail>; link(): Promise<string>; dare: { name: string; score: number } | null;
  sync(): Sync; name(): NameState; on(f: () => void): () => void; retry(): void; pending(): void;
}
export function runReport(s: RunSummary, a: RunActions) {
  const amount = h('b.sum', {}, money(0)), fact = (k: string, v: string, c = '') => h(`div${c}`, {}, h('dt', {}, t(k)), h('dd', {}, v)), period = s.mode === 'daily' ? 'day' : 'week';
  const send = async (text: string, url: string) => { try { if (navigator.share) { await navigator.share({ title: t('title'), text, url }); return; } } catch (e) { if ((e as Error).name === 'AbortError') return; } await copyText(`${text}\n${url}`); toast(t('chCopied'), 'good'); };
  let busy = false; const dare = async (e: Event) => { if (busy) return; busy = true; const b = e.currentTarget as HTMLButtonElement; b.disabled = true; const url = await a.link(); b.disabled = false; busy = false; await send(t('chText', money(s.score)), url); };

  // where this run is on its way to the ranking
  const online = h('div.sync', { role: 'status' }), paintSync = () => { const x = a.sync(), note = syncNote(x, s.score); online.className = `sync ${syncTone(x)}`; clear(online).append(icon(x.s === 'sent' ? 'check' : x.s === 'local' || x.s === 'failed' ? 'x' : 'again', 20), h('div', {}, h('p.rankline', {}, x.s === 'sent' ? h('span', {}, `${t('sySent')}. `) : null, x.s === 'sent' ? `${t(period === 'day' ? 'lbDay' : 'rRankNow')}: ` : null, h('b', {}, syncText(x, period))), note ? h('small', {}, note) : null), ...(x.s === 'queued' ? [h('button.btn.sm.white', { onclick: a.retry }, t('syRetry'))] : x.s === 'failed' ? [h('button.btn.sm.white', { onclick: a.pending }, t('syPend'))] : [])); };
  // the name on the board: asked once, changed any time, and only ticked when the server has it
  const naming = h('div.naming'), field = () => {
    const i = h('input.field', { type: 'text', maxLength: 60, value: a.named ? s.name : '', placeholder: t('nameHint'), autocomplete: 'nickname' }) as unknown as HTMLInputElement; i.addEventListener('keydown', (e) => e.stopPropagation());
    clear(naming).append(h('form.putname', { onsubmit: (e: Event) => { e.preventDefault(); const n = cleanName(i.value); if (!n) { toast(t('nameBad'), 'warn'); i.focus(); return; } a.named = true; s.name = n; who.textContent = `${n}, ${s.map}`; clear(naming).append(h('p.rankline.nm', {}, `${n} `, h('small', {}, t('nmSaving')))); void a.rename(n).then((r) => { if (r.ok) s.name = r.name; who.textContent = `${s.name}, ${s.map}`; paintName(); }); } }, h('label', {}, t('rNamePut'), i), h('button.btn.sm.green', { type: 'submit' }, icon('check', 18), t('save'))));
  }, paintName = () => { const n = a.name(); if (n.s === 'guest') { field(); return; } if (naming.querySelector('form')) return; clear(naming).append(h('p.rankline.nm', {}, `${n.s === 'saved' ? '✓ ' : ''}${s.name} `, h('small', {}, nameNote(n))), h('button.btn.sm.white', { onclick: field }, t('nmChange'))); };
  const who = h('span', { style: 'font:700 15px var(--body)' }, `${s.name}, ${s.map}`), tip = s.outcome === 'crowd_capture' ? 'tip_crowd' : s.outcome === 'suspended' ? 'tip_job' : 'tip_cam';

  const box = h('div.sheet.slip.run', { style: '--w:940px' }, h('section.paper', { role: 'dialog', 'aria-label': t('rTitle') }, h('header', {}, h('h2', {}, t(s.outcome === 'suspended' ? 'goHeadJob' : 'goHead')), who), h('div.scroll', {}, h('div.cols', {},
    h('div.big', {}, h('div.lab', {}, t('rTotal')), amount, h('div.seal.ok', {}, s.title), s.newBest ? h('p.newb', {}, t('rNew')) : null, h('p.rankline', { style: 'margin:0' }, `${t('rBest')}: `, h('b', {}, money(s.best))), a.dare ? h('p.rankline', {}, s.score > a.dare.score ? t('mvFriendWon', a.dare.name) : `${a.dare.name}: ${money(a.dare.score)}`) : null),
    h('div.side', {}, h('p.why', {}, s.reason), h('p.kept', {}, t('goKept')), online, naming, h('p.tip', {}, h('b', {}, `${t('rTip')}: `), t(tip)))),
    h('details.more', {}, h('summary', {}, t('rMore')), h('dl.facts', {}, fact('rTime', clockText(s.secs), '.w'), fact('rMult', `×${num(s.mult)}`, '.w'), fact('rGov', money(s.gov), '.gov'), fact('rBank', money(s.bank), '.bank'), fact('rExtra', money(s.extra)), fact('rHonest', num(s.legit)), fact('rFakeN', num(s.fakes)), fact('rBribes', num(s.bribes)), fact('rArrest', num(s.arrests)), fact('rFree', num(s.released)), fact('rVipIg', num(s.vipIgnored)), fact('rCrowd', num(s.crowd)), fact('rTeaN', num(s.tea))))),
  h('footer', {}, h('button.btn.red.lead', { onclick: a.again }, icon('again', 24), t('goAgain')), h('button.btn.boardb', { onclick: a.board }, icon('trophy', 22), t('rBoard')), h('button.btn.white', { onclick: dare }, icon('friend', 22), t('chMake')), h('button.btn.white', { onclick: () => shareSheet(s, () => { clear(root()).append(box); }) }, icon('share', 22), t('chShare')), h('button.btn.cream', { onclick: a.home }, icon('home', 22), t('home')))));
  paintSync(); paintName(); clear(root()).append(box); const off = a.on(() => { paintSync(); paintName(); }), watch = setInterval(() => { if (!document.contains(box) && !root().querySelector('.cardpre')) { clearInterval(watch); off(); } }, 2000);
  const t0 = performance.now(), run = () => { const k = Math.min(1, (performance.now() - t0) / 650); amount.textContent = `৳${num(group(s.score * (1 - (1 - k) ** 3)))}`; if (k < 1 && box.isConnected) requestAnimationFrame(run); }; run();
}
export async function copyText(x: string) { try { await navigator.clipboard.writeText(x); } catch { const e = h('textarea', { value: x }) as unknown as HTMLTextAreaElement; document.body.append(e); e.select(); document.execCommand('copy'); e.remove(); } }

/** Pick a size, see the actual card, then share or save it. Everything is drawn on this device. */
function shareSheet(s: RunSummary, back: () => void) {
  let size: CardSize = 'post', file: File | null = null, my = 0; const pre = h('div.cardpre'), bar = h('div.seg');
  const draw = async () => { const k = ++my; file = null; clear(bar).append(...([['post', 'shPost'], ['square', 'shSq'], ['story', 'shStory']] as const).map(([z, l]) => h(`button${z === size ? '.on' : ''}`, { 'aria-pressed': String(z === size), onclick: () => { size = z; void draw(); } }, t(l)))); clear(pre).append(h('div.cupspin', {}, icon('rong', 48))); const b = await newsCard(s, location.origin, size); if (k !== my) return; file = new File([b], `cha-nasta-${size}.png`, { type: 'image/png' }); const u = URL.createObjectURL(b), im = h('img', { src: u, alt: s.headline }) as unknown as HTMLImageElement; im.onload = () => URL.revokeObjectURL(u); clear(pre).append(im); };
  const save = () => { if (!file) return; const u = URL.createObjectURL(file), l = h('a', { href: u, download: file.name }) as unknown as HTMLAnchorElement; l.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); };
  const send = async () => { if (!file) return; const text = `${t('chText', money(s.score))}\n${location.origin}`; try { if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text }); else { save(); await copyText(text); toast(t('copied'), 'good'); } } catch (e) { if ((e as Error).name !== 'AbortError') { save(); toast(t('shareFail'), 'warn'); } } };
  clear(root()).append(h('div.sheet', { style: '--w:620px' }, h('section.paper', { role: 'dialog', 'aria-label': t('chShare') }, h('header', {}, h('button.round', { 'aria-label': t('back'), onclick: back }, icon('back', 24)), h('h2', {}, t('chShare'))), h('div.scroll', {}, h('div.set', {}, t('shPick'), bar), pre), h('footer', {}, h('button.btn.red', { onclick: send }, icon('share', 22), t('shSend')), h('button.btn.white', { onclick: save }, icon('down', 22), t('shSave')))))); void draw();
}

/** Somebody sent a dare. Shown before the menu; the label says whether the number was checked by the server. */
export function challengePage(c: Challenge, go: () => void, skip: () => void) {
  clear(root()).append(h('div.sheet', { style: '--w:560px' }, h('section.paper.dare', { role: 'dialog', 'aria-label': t('chTitle', c.name) }, h('div.scroll', {}, icon('trophy', 64), h('h2', {}, t('chTitle', c.name)), h('p.goal', {}, t('chGoal', money(c.score))), h('p.mode', {}, pair(MODE_TEXT[c.mode].n)), h(`span.tagv${c.verified ? '.ok' : ''}`, {}, t(c.verified ? 'chOk' : 'chLoose'))), h('footer', {}, h('button.btn.red.lead', { onclick: go }, icon('whistle', 28), t('chGo')), h('button.btn.cream', { onclick: skip }, t('chSkip'))))));
}
export const looseLink = (s: RunSummary) => `${location.origin}/?challenge=${encodeURIComponent(packChallenge({ name: s.name, score: s.score, mode: MODES.includes(s.mode) ? s.mode : 'survival' }))}`;
