import { bit } from '../../shared/rules';
import type { Vehicle } from '../game/types';
import type { Rng } from '../core/math';

export const DOC_KINDS = ['license', 'registration', 'fitness', 'tax', 'plate'] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export type DocIssue = 'expired' | 'mismatch' | 'missing' | 'category' | 'baddate' | 'wrongplate';
export interface Doc { kind: DocKind; missing: boolean; holder: number; reg: string; cls: 'light' | 'heavy' | 'bike' | 'three'; day: number; month: number; year: number }
export interface DocSet { docs: Doc[]; issue: number; why: DocIssue | null; plate: string; cls: Doc['cls']; year: number; month: number; t: number }

export const vehicleClass = (v: Vehicle): Doc['cls'] => (v.spec.bike ? 'bike' : v.type === 'cng' || v.type === 'auto' || v.type === 'boss0' ? 'three' : v.spec.l > 6 ? 'heavy' : 'light');
export const plateNumber = (n: number) => `${11 + ((n * 7) % 48)}-${1000 + ((n * 613 + 271) % 8999)}`;

/** Build a fictional set of papers whose single flaw (if any) matches the vehicle's true record. */
export function makeDocs(v: Vehicle, rng: Rng, today: { year: number; month: number }): DocSet {
  const plate = plateNumber(v.plate), cls = vehicleClass(v), holder = rng.int(0, 11);
  const docs = DOC_KINDS.map((kind): Doc => ({ kind, missing: false, holder, reg: plate, cls, day: rng.int(1, 28), month: rng.int(1, 12), year: today.year + rng.int(1, 3) }));
  let issue = -1, why: DocIssue | null = null;
  const lapse = (d: Doc) => { d.year = today.year - rng.int(1, 4); };
  if (v.off & bit('LICENSE')) { issue = 0; if (rng.chance(0.5)) { why = 'missing'; docs[0].missing = true; } else { why = 'expired'; lapse(docs[0]); } }
  else if (v.off & bit('FITNESS')) { issue = 2; if (rng.chance(0.65)) { why = 'expired'; lapse(docs[2]); } else { why = 'baddate'; docs[2].month = 13; docs[2].day = 32; } }
  else if (v.off & bit('DOCMISMATCH')) {
    const k = rng.int(0, 3);
    if (k === 0) { issue = 1; why = 'mismatch'; docs[1].reg = plateNumber(v.plate + 17); }
    else if (k === 1) { issue = 1; why = 'category'; docs[1].cls = cls === 'heavy' ? 'bike' : 'heavy'; }
    else if (k === 2) { issue = 3; why = 'expired'; lapse(docs[3]); }
    else { issue = 4; why = 'wrongplate'; docs[4].reg = plateNumber(v.plate + 23); }
  }
  return { docs, issue, why, plate, cls, year: today.year, month: today.month, t: 11 };
}
