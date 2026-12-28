import { LEGACY_MODES, MODES, isSurvival, type Mode } from '../../shared/rules';
import type { BoardReply, MeReply, Period } from '../../shared/schemas';
import { MODE_TEXT, clockText, getLang, money, num, t } from '../data/localization';
import type { Game } from '../game/Game';
import { api, type Res } from '../storage/Api';
import { clear, h, icon } from './dom';
import { nameNote, syncText, syncTone, whyText } from './Sync';

const L = () => (getLang() === 'bn' ? 0 : 1);
const PERIOD = { day: 'lbDay', week: 'lbWeek', all: 'lbAll' } as const, RESET = { day: 'lbResetD', week: 'lbResetW', all: 'lbResetA' } as const;
/** Season 1 stays readable, but it is a finished list and always says so. */
const seasonText = (m: Mode, old: boolean) => t(old ? 'lbArchive' : (LEGACY_MODES as readonly string[]).includes(m) ? 'lbClassic' : 'lbSeason');

/**
 * The public ranking. Everybody's list loads and shows first, on its own. The player's own standing is a second, private
 * request that also carries the list as it was in that same instant; when it arrives it replaces the public copy, and only
 * then is a row marked "you". So a slow or failed personal request can never hide the list, and the page can never show a
 * rank next to an empty board. Nothing is ever added to the list on this side.
 */
export function boardPage(g: Game, mode: Mode, period: Period, o: { back?: () => void; outbox: () => void; sheet: (body: HTMLElement, foot: HTMLElement) => void }) {
  const head = h('div.lbhead', { role: 'status' }), tabs = h('div.tabs'), state = h('div.lbstate'), list = h('div.lblist'), reset = h('p.note'), mine = h('div.mine'), root = h('div.lbpage', {}, tabs, head, state, list, reset); let ticket = 0, old = false, fixed = '', seen = g.ranked.last?.id ?? '', name = g.profile.nameSent, asked = 0;

  const scopeText = () => `${MODE_TEXT[mode].n[L()]}, ${t(PERIOD[period])}`;
  const title = (total: number | null) => clear(head).append(h('b', {}, MODE_TEXT[mode].n[L()]), h('span', {}, seasonText(mode, old)), h('span', {}, t(PERIOD[period])), h('em', {}, total === null ? '…' : total === 1 ? t('lbPlayer1') : t('lbPlayers', num(total))));
  /** What the server last confirmed for this very list, if anything. */
  const confirmed = (scope: string) => { const x = g.ranked.last; return x && x.mode === mode && !old && x.reply.scope[period] === scope ? x.reply : null; };
  const paint = (b: BoardReply, me: number | null) => {
    title(b.total); if (!b.rows.length) { clear(list).append(h('div.empty', {}, h('p', {}, t('lbNone', t(PERIOD[period]))), period === 'day' && mode !== 'daily' ? h('button.btn.sm', { onclick: () => { period = 'week'; draw(); } }, icon('trophy', 20), t('lbSeeWeek')) : null)); return; }
    clear(list).append(h('ol.lb', {}, ...b.rows.map((q) => { const self = q.rank === me; return h(`li${self ? '.me' : ''}`, self ? { 'aria-current': 'true' } : {}, h('b', {}, num(q.rank)), h('span', {}, q.name, self ? h('em', {}, t('lbYou')) : null), h('b', {}, money(q.score))); })));
  };
  const strip = (r: Res<MeReply> | null, scope = '') => {
    const x = r?.ok ? r.data.ranks[period] : null, c = r && !(r.ok && r.data.known) && scope ? confirmed(scope) : null, rank = x?.rank ?? c?.rank[period], best = x?.score ?? c?.best;
    clear(mine).append(h('span', {}, `${t('lbMe')}: `, rank && best ? h('b', {}, `#${num(rank)}, ${money(best)}`) : r === null ? t('lbMeWait') : r.ok ? t('lbMeNone') : t('lbMeErr')), h('small', {}, `${g.profile.name || t('nmGuest', g.alias())}${g.ranked.name.s === 'waiting' ? ` (${nameNote(g.ranked.name)})` : ''}`));
  };
  const notes = (sync: 'none' | 'busy' | 'broken' = 'none') => {
    const w = g.ranked.waiting(mode), c = g.ranked.last && g.ranked.last.mode === mode && !old ? g.ranked.last : null, rk = c?.reply.rank[period], x = w[w.length - 1], s = x ? g.ranked.status(x.id) : null;
    clear(state).append(...(sync === 'busy' ? [h('p.wait', {}, icon('again', 18), t('lbSync'))] : sync === 'broken' ? [h('p.bad', {}, icon('x', 18), t('lbBroken'), h('button.btn.sm.white', { onclick: () => void load(true) }, t('syRetry')))] : []),
      ...(x && s ? [h(`p.${syncTone(s)}`, {}, icon('again', 18), h('span', {}, `${t('lbWait', num(w.length))}: ${syncText(s)}`), s.s === 'queued' ? h('button.btn.sm.white', { onclick: () => void g.ranked.flush(true) }, t('syRetry')) : null, h('button.btn.sm.white', { onclick: o.outbox }, t('syPend')))] : []),
      ...(c && rk ? [h('p.ok', {}, icon('check', 18), t('lbJust', money(c.reply.score), `#${num(rk)}`))] : []));
  };

  const load = async (fresh = false) => {
    const my = ++ticket, live = () => my === ticket && root.isConnected; asked = performance.now(); title(null); strip(null); notes(); if (!list.querySelector('.lb') || fixed !== scopeText()) clear(list).append(h('p.empty', { role: 'status' }, t('lbLoad'))); fixed = scopeText(); let own: BoardReply | null = null, scope = '';
    const pub = api.board(mode, period, old, fresh).then((r) => {
      if (!live() || own) return r; if (r.ok) { scope = r.data.scope; const c = confirmed(scope), n = c?.rank[period]; if (n && n <= 100 && r.data.rows.length < n) { notes('busy'); title(null); if (!r.data.rows.length) { clear(list).append(h('p.empty', { role: 'status' }, t('lbSync'))); return r; } } paint(r.data, null); } return r;
    });
    const priv = api.me(mode, period, old).then((r) => {
      if (!live()) return r; if (r.ok && r.data.board) { own = r.data.board; scope = own.scope; const x = r.data.ranks[period]; paint(own, x && own.rows[x.rank - 1]?.score === x.score ? x.rank : null); notes(); } strip(r, scope); return r;
    });
    const [p, m] = await Promise.all([pub, priv]); if (!live() || own) return;
    if (!p.ok) { title(null); clear(list).append(h('div.empty', {}, h('p', {}, t(p.why === 'unconfigured' ? 'lbOff' : p.why === 'offline' && navigator.onLine === false ? 'lbOffline' : 'lbErr')), p.why === 'unconfigured' ? null : h('p.note', {}, whyText(p.why)), h('button.btn.sm', { onclick: () => void load(true) }, icon('again', 20), t('syRetry')))); notes(); return; }
    strip(m, scope); const c = confirmed(scope), n = c?.rank[period]; if (!n || n > 100 || p.data.rows.length >= n) return;
    // The server confirmed a place inside this list, yet the copy we were handed is older. Ask once more, past every cache.
    notes('busy'); const q = await api.board(mode, period, old, true); if (!live()) return; if (q.ok && q.data.scope === scope && q.data.rows.length >= n) { paint(q.data, null); notes(); } else { if (q.ok && q.data.rows.length) paint(q.data, null); else clear(list).append(h('p.empty', {}, t('lbBroken'))); notes('broken'); }
  };
  const recent = () => !!g.ranked.last && g.ranked.last.mode === mode;
  const draw = () => {
    if (mode === 'daily') period = 'day'; if (!isSurvival(mode) || mode === 'survival') old = false;
    const sel = h('select.selbox', { 'aria-label': t('mDuty'), onchange: (e: Event) => { mode = (e.target as HTMLSelectElement).value as Mode; draw(); } }, ...MODES.map((m) => h('option', { value: m, selected: m === mode }, MODE_TEXT[m].n[L()])));
    clear(tabs).append(sel, ...(mode === 'daily' ? (['day'] as const) : (['week', 'day', 'all'] as const)).map((p) => h(`button.tab${p === period ? '.on' : ''}`, { 'aria-pressed': String(p === period), onclick: () => { period = p; draw(); } }, t(PERIOD[p]))), ...(isSurvival(mode) && mode !== 'survival' ? [h('div.seg', {}, ...([false, true] as const).map((x) => h(`button${x === old ? '.on' : ''}`, { 'aria-pressed': String(x === old), onclick: () => { old = x; draw(); } }, t(x ? 'lbOld' : 'lbSeason'))))] : []), h('button.btn.sm.white', { 'aria-label': t('lbRefresh'), onclick: () => { if (performance.now() - asked > 1500) void load(true); } }, icon('again', 18), t('lbRefresh')));
    reset.textContent = `${old ? t('lbArchive') : t(RESET[period])}. ${t('lbSingle')}`; void load(recent());
  };
  o.sheet(root, mine); draw();
  // a run or a name that reaches the server while this page is open shows up by itself
  const off = g.ranked.on(() => { if (!root.isConnected) { off(); return; } const id = g.ranked.last?.id ?? '', n = g.profile.nameSent; if ((id !== seen && recent()) || n !== name) { seen = id; name = n; void load(true); } else notes(); });
}

/** Every run that has not reached the board, with the reason and a way to try again. */
export function outboxPage(g: Game): HTMLElement {
  const root = h('div.outbox'), row = (mode: Mode, score: number, a: string, b: string, tone: string) => h(`div.obrow.${tone}`, {}, h('b', {}, money(score)), h('span', {}, MODE_TEXT[mode].n[L()], h('small', {}, `${a}${b ? `. ${b}` : ''}`)));
  const draw = () => {
    const w = g.ranked.waiting(), l = g.ranked.lost; clear(root).append(
      ...(w.length ? [h('h3', {}, t('obWait')), ...w.map((x) => { const s = g.ranked.status(x.id), left = Math.ceil((x.next - Date.now()) / 1000); return row(x.mode, x.score, syncText(s), `${s.s === 'queued' ? whyText(s.why) : ''}${s.s === 'queued' && !x.stuck && left > 1 ? ` (${clockText(left)})` : ''}`, syncTone(s)); }), h('p', {}, h('button.btn.green', { onclick: () => void g.ranked.flush(true) }, icon('again', 22), t('syRetry')))] : []),
      ...(l.length ? [h('h3', {}, t('obLost')), ...l.map((x) => row(x.mode, x.score, t('syLocal'), whyText(x.why), 'off')), h('p', {}, h('button.btn.sm.white', { onclick: () => g.ranked.clearLost() }, icon('x', 18), t('obClear')))] : []), ...(w.length || l.length ? [] : [h('p.empty', {}, t('obNone'))]));
  };
  draw(); const off = g.ranked.on(() => (root.isConnected ? draw() : off())), id = setInterval(() => { if (!root.isConnected) { clearInterval(id); off(); } else if (g.ranked.waiting().length) draw(); }, 1000); return root;
}
