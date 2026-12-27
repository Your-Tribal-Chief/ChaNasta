import type { Power } from '../../shared/rules';
import type { Outcome } from '../../shared/survival';
import type { Personality, VSpec, VType } from '../data/vehicles';
import type { Seg } from '../world/RoadNetwork';

export type VMode = 'drive' | 'pull' | 'stopped' | 'parked' | 'flee';
export type Role = '' | 'news' | 'ambulance' | 'vip' | 'racer' | 'blocker' | 'vlogger' | 'runaway' | 'don';

/** Bits in Vehicle.parts select which optional geometry is visible. */
export const PART = { helmet: 1, hair: 2, rider2: 4, rider3: 8, phone: 16, belt: 32, plate: 64, load: 128, pax: 256, flag: 512 } as const;

export interface Vehicle {
  i: number; on: boolean; gen: number;
  type: VType; spec: VSpec; boss: number; per: Personality; role: Role;
  seg: Seg; s: number; dir: 1 | -1; lat: number; latTo: number; sp: number; acc: number;
  x: number; z: number; h: number; y: number;
  px: number; pz: number; ph: number; py: number;
  next: Seg | null; goal: number;
  mode: VMode; modeT: number;
  /** authoritative offences / what the officer can prove */
  off: number; ev: number; docsSeen: boolean; done: boolean; caseN: number;
  parts: number; color: number; name: number; plate: number;
  brake: boolean; ind: number; roll: number; steer: number;
  blocked: number; laneCd: number; hold: number; svc: number; fastT: number; footT: number; yieldT: number; blockAmb: number;
  runRed: boolean; share: number; stopReqT: number; away: number; life: number; cruise: number;
  /** survival: where along its lane it has been waved to stop (-1 none), who stole it (-1 nobody), camera hidden inside, only pretending to be a VIP */
  curb: number; crim: number; under: boolean; sham: boolean;
}

export interface Officer {
  x: number; z: number; h: number; px: number; pz: number; ph: number; sp: number;
  mode: 'foot' | 'bike'; stamina: number;
  /** current one-shot animation and seconds remaining */
  act: string; actT: number; actLen: number;
  stumble: number;
}
export interface Bike {
  x: number; z: number; h: number; px: number; pz: number; ph: number;
  v: number; vh: number; steer: number; lean: number; plean: number; roll: number;
  throttle: number; brake: boolean; siren: boolean; crash: number; skid: number; bumpCd: number; side: number;
}
export interface Ped {
  x: number; z: number; h: number; px: number; pz: number; ph: number; sp: number;
  road: number; side: number; s: number; dir: number; off: number;
  st: 'walk' | 'wait' | 'cross'; t: number; look: number; kid: boolean; phase: number;
  /** survival: 0 ordinary, 1 raising a phone, 2 filming; frozen while a system is using this person; already bonked once */
  cam: number; busy: boolean; hit: boolean;
}
export interface Input { mx: number; mz: number; run: boolean; throttle: number; brake: boolean; steer: number }
export const emptyInput = (): Input => ({ mx: 0, mz: 0, run: false, throttle: 0, brake: false, steer: 0 });

export type Command =
  | { k: 'stop'; id?: number } | { k: 'whistle' } | { k: 'mount' } | { k: 'siren' }
  | { k: 'docs' } | { k: 'case'; charges: number } | { k: 'fake' } | { k: 'cancel' } | { k: 'release' }
  | { k: 'docpick'; i: number } | { k: 'phone'; i: 0 | 1 | 2 } | { k: 'power'; p: Power } | { k: 'gate' } | { k: 'select'; id: number }
  /** survival */
  | { k: 'dirty'; how: 'bribe' | 'fake'; size?: 0 | 1 | 2 | 3 } | { k: 'haggle' } | { k: 'choose'; i: number } | { k: 'baton' } | { k: 'pursue' };

export interface GameEvents {
  sound: { id: string; x?: number; z?: number; v?: number };
  say: { v: Vehicle | null; cat: string; who?: string };
  pop: { text: string; delta?: number; tone: 'good' | 'bad' | 'gold' | 'info'; x?: number; z?: number };
  toast: { key: string; tone: 'good' | 'bad' | 'warn' | 'info'; a?: string | number };
  case: { delta: number; mult: number; charges: number; boss: number; streak: number; tier: boolean; fake: boolean };
  streakBreak: { shielded: boolean };
  boss: { i: number; phase: 'spawn' | 'caught' | 'left' };
  event: { id: string; on: boolean };
  power: { p: Power };
  mission: { phase: 'start' | 'win' | 'fail' };
  phone: { on: boolean };
  live: { on: boolean };
  docs: { on: boolean };
  crash: { x: number; z: number };
  chase: { phase: 'offer' | 'start' | 'win' | 'fail' };
  over: { why: GameOver };
  prompt: { on: boolean };
  /** something worth a stinger, a shake or an animation */
  beat: { id: string; x?: number; z?: number; n?: number };
  shout: { id: number; cat: string };
  bank: { amount: number; note: string };
}
export type GameOver = 'duty' | 'caught' | Outcome;
