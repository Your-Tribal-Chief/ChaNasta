import type { Period } from '../../shared/schemas';
import { hasText, money, num, t } from '../data/localization';
import type { Why } from '../storage/Api';
import type { NameState, Sync } from '../storage/Ranked';

export const whyText = (w?: Why) => (w && hasText(`why_${w}`) ? t(`why_${w}`) : '');
/** One short line about where a run is on its way to the board. Never says "submitted" unless the server said so. */
export function syncText(s: Sync, period: Period = 'week'): string {
  if (s.s === 'sent') { const r = s.reply.rank[period] ?? s.reply.rank.day; return r ? `#${num(r)}` : t('sySent'); }
  return t({ joining: 'syJoin', sending: 'sySend', queued: s.s === 'queued' && s.why === 'offline' ? 'syNet' : 'syQueue', local: 'syLocal', failed: 'syFail' }[s.s]);
}
export const syncTone = (s: Sync) => (s.s === 'sent' ? 'ok' : s.s === 'failed' ? 'bad' : s.s === 'local' ? 'off' : 'wait');
/** The second line: a reason, or what the number means. */
export function syncNote(s: Sync, score: number): string {
  if (s.s !== 'sent') return s.s === 'local' || s.s === 'failed' || s.s === 'queued' ? (s.s === 'queued' && s.why === 'offline' ? '' : whyText(s.why)) : ''; return s.reply.best > score ? t('syBetter', money(s.reply.best)) : '';
}
export const nameNote = (n: NameState) => (n.s === 'saved' ? t('nmSaved') : n.s === 'waiting' ? (n.why === 'cookies' || n.why === 'origin' ? whyText(n.why) : t(n.why ? 'nmWait' : 'nmFirst')) : '');
