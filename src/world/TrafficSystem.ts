import { bit, type OffenseId } from '../../shared/rules';
import { approach, clamp, wrap } from '../core/math';
import { PERSONA, SPECS, type Personality, type VType } from '../data/vehicles';
import { PART, type Role, type Vehicle } from '../game/types';
import type { World } from '../game/World';
import { FOOT_W, type Seg } from './RoadNetwork';

const MAX = 110;
const VISIBLE = bit('HELMET') | bit('TRIPLE') | bit('OVERLOAD') | bit('NOPLATE') | bit('PHONE') | bit('WRONGWAY') | bit('FOOTPATH') | bit('PARKING') | bit('BUSSTOP') | bit('AMBULANCE') | bit('REFUSE');
export const HIDDEN = bit('LICENSE') | bit('FITNESS') | bit('DOCMISMATCH');
const q = [0, 0, 0], pj = [0, 0, 0];

export interface SpawnOpts { type?: VType; per?: Personality; role?: Role; boss?: number; dir?: 1 | -1; goal?: number; clean?: boolean }

export class TrafficSystem {
  readonly list: Vehicle[] = [];
  readonly bySeg: Vehicle[][] = [];
  /** multiplies the map's authoritative vehicle count (events) */
  density = 1;
  /** global speed factor (rain, fog, rush) */
  flow = 1;
  overloadBias = 1;
  /** survival fills the street with more to find */
  sin = 1;
  private spawnT = 0;
  private frame = 0;
  private ringLoad = 0;
  private ringCap = 0;
  private cells = new Map<number, Vehicle[]>();
  private pool: Vehicle[][] = [];

  private ring: Seg[];
  constructor(private w: World) {
    // roundabouts lock up if they fill, so entries meter themselves
    this.ring = w.net.laneSegs.filter((s) => w.net.roads[s.road].oneway); this.ringCap = this.ring.length * 1.9;
    for (const s of w.net.segs) this.bySeg[s.i] = [];
    const dummy = w.net.laneSegs[0];
    for (let i = 0; i < MAX; i++) this.list.push({
      i, on: false, gen: 0, type: 'sedan', spec: SPECS.sedan, boss: -1, per: 'lawful', role: '', seg: dummy, s: 0, dir: 1, lat: 0, latTo: 0, sp: 0, acc: 0,
      x: 0, z: 0, h: 0, y: 0, px: 0, pz: 0, ph: 0, py: 0, next: null, goal: -1, mode: 'drive', modeT: 0, off: 0, ev: 0, docsSeen: false, done: false, caseN: 0, parts: 0, color: 0, name: 0, plate: 0,
      brake: false, ind: 0, roll: 0, steer: 0, blocked: 0, laneCd: 0, hold: 0, svc: 0, fastT: 0, footT: 0, yieldT: 0, blockAmb: 0, runRed: false, share: 0, stopReqT: 0, away: 0, life: 0, cruise: 8, curb: -1, crim: -1, under: false, sham: false,
    });
  }
  get target() { return Math.min(MAX - 16, Math.round(this.w.def.traffic * this.density)); }
  count() { let n = 0; for (const v of this.list) if (v.on) n++; return n; }

  populate() {
    const { rng, net } = this.w;
    this.rebucket();
    for (let k = 0, guard = 0; k < this.target && guard < 2500; guard++) {
      const seg = rng.pick(net.laneSegs), s = rng.range(4, Math.max(5, seg.len - 6));
      if (seg.len < 14 || !this.clearAt(seg, s, 8)) continue;
      const v = this.spawn(seg, s, {});
      if (v) { k++; v.sp = v.cruise * 0.6; this.bySeg[seg.i].push(v); }
    }
  }
  private clearAt(seg: Seg, s: number, m: number) { return this.bySeg[seg.i].every((o) => Math.abs(o.s - s) > m + o.spec.l / 2); }

  private pickType(): VType { return this.w.rng.weighted(this.w.typeWeights as Record<VType, number>); }
  private pickPersona(type: VType): Personality {
    if (type === 'fruit' || type === 'rickshaw') return this.w.rng.weighted({ lawful: 5, nervous: 2, slow: 2, distracted: 1, wrongway: 0.7 });
    if (type === 'bus' || type === 'minibus' || type === 'leguna') return this.w.rng.weighted({ lawful: 3, impatient: 4, aggressive: 4, reckless: 2, runner: 1.2, weaver: 2, slow: 0.6 });
    const f = this.w.fleeBias;
    return this.w.rng.weighted({ lawful: 6, nervous: 2, impatient: 2.4, aggressive: 1.6 * f, reckless: 1.5 * f, distracted: 1.8, runner: 1.4 * f, slow: 0.9, weaver: 1.3, wrongway: 0.8 });
  }

  spawn(seg: Seg, s: number, o: SpawnOpts): Vehicle | null {
    const v = this.list.find((x) => !x.on);
    if (!v) return null;
    const { rng } = this.w;
    v.gen++; v.on = true;
    v.type = o.type ?? this.pickType(); v.spec = SPECS[v.type];
    v.boss = o.boss ?? -1; v.role = o.role ?? '';
    v.per = o.per ?? this.pickPersona(v.type);
    v.dir = o.dir ?? 1; v.seg = seg; v.s = s; v.goal = o.goal ?? -1;
    if (v.per === 'wrongway' && !o.dir) v.per = 'lawful'; // only spawns that really face the wrong way keep the label
    v.sp = 0; v.acc = 0; v.y = v.py = 0; v.mode = 'drive'; v.modeT = 0; v.off = 0; v.ev = 0; v.docsSeen = false; v.done = false; v.caseN = 0;
    v.color = rng.int(0, 63); v.name = rng.int(0, 63); v.plate = rng.int(0, 63);
    v.brake = false; v.ind = 0; v.roll = 0; v.steer = 0; v.blocked = 0; v.laneCd = rng.range(1, 4); v.hold = 0; v.svc = rng.range(8, 26); v.fastT = 0; v.footT = 0; v.yieldT = 0; v.blockAmb = 0; v.share = 0; v.stopReqT = 0; v.away = 0; v.life = 0; v.runRed = false; v.curb = -1; v.crim = -1; v.under = false; v.sham = false;
    const p = PERSONA[v.per];
    v.cruise = v.spec.v * p.speed * rng.range(0.92, 1.1);
    v.parts = PART.plate | PART.hair | PART.belt;
    if (rng.chance(0.55)) v.parts |= PART.pax;
    if (v.spec.bike) { v.parts |= PART.helmet; v.parts &= ~PART.hair; if (rng.chance(0.3) && v.type === 'moto') v.parts |= PART.rider2; }
    if (!o.clean && !v.role && v.boss < 0) for (const k in v.spec.off) {
      let pr = (v.spec.off[k as OffenseId] ?? 0) * p.off * this.sin;
      if (k === 'OVERLOAD') pr *= this.overloadBias;
      if (rng.chance(pr)) this.offend(v, k as OffenseId, false);
    }
    if (v.dir < 0) { v.off |= bit('WRONGWAY'); }
    this.applyLooks(v);
    v.lat = v.latTo = this.home(v);
    this.plan(v); this.place(v); v.px = v.x; v.pz = v.z; v.ph = v.h; v.py = v.y;
    return v;
  }
  /** Make the 3D parts match the offence record. */
  applyLooks(v: Vehicle) {
    const has = (id: OffenseId) => (v.off & bit(id)) !== 0;
    if (has('HELMET')) { v.parts &= ~PART.helmet; v.parts |= PART.hair; }
    if (has('TRIPLE')) v.parts |= PART.rider2 | PART.rider3;
    if (has('PHONE')) v.parts |= PART.phone;
    if (has('SEATBELT')) v.parts &= ~PART.belt;
    if (has('NOPLATE')) v.parts &= ~PART.plate;
    if (has('OVERLOAD')) v.parts |= PART.load | PART.pax;
  }
  /** Record an offence. Offences seen near the officer immediately count as evidence. */
  offend(v: Vehicle, id: OffenseId, live = true) {
    const b = bit(id);
    if (v.off & b || v.done) return;
    v.off |= b;
    this.applyLooks(v);
    if (live) { const o = this.w.officer; if (Math.hypot(o.x - v.x, o.z - v.z) < 60) v.ev |= b; }
  }

  private home(v: Vehicle) {
    const w = v.seg.conn ? 3 : v.seg.w, edge = w / 2 - v.spec.w / 2 - 0.2;
    if (v.dir < 0) return edge + 0.35;
    if (v.seg.lane === 0 && (v.type === 'rickshaw' || v.type === 'fruit' || v.type === 'auto')) return edge;
    if (v.spec.bike) return clamp(((v.color % 5) - 2) * 0.35, -edge, edge);
    return 0;
  }

  /** Choose the connector to take at the end of the current lane. */
  plan(v: Vehicle) {
    const { rng, net } = this.w, seg = v.seg;
    if (seg.conn) { v.next = v.dir > 0 ? seg.next[0] : seg.prev[0]; return; }
    const opts = v.dir > 0 ? seg.next : seg.prev;
    const node = v.dir > 0 ? seg.to : seg.from;
    v.next = null;
    if (!opts.length) return;
    if (v.goal >= 0 && v.dir > 0) {
      const road = net.route(node, v.goal);
      if (road >= 0) {
        v.next = opts.find((c) => c.next[0].road === road && c.turn !== 'U') ?? opts.find((c) => c.next[0].road === road) ?? null;
        if (v.next) return;
      }
    }
    const gate = net.nodes[node].gate;
    if (gate) { v.next = v.mode === 'flee' || v.role === 'news' || v.role === 'vlogger' || v.role === 'runaway' || v.role === 'ambulance' ? opts[0] : null; return; }
    let pool = opts.filter((c) => c.turn !== 'U');
    if (v.mode === 'flee' || v.boss >= 0) { const inner = pool.filter((c) => !net.nodes[c.next[0].to].gate); if (inner.length) pool = inner; }
    const u = opts.find((c) => c.turn === 'U');
    if (u && v.dir > 0 && v.spec.l < 6 && !v.role && rng.chance(PERSONA[v.per].uturn * 0.6)) { v.next = u; return; }
    if (!pool.length) pool = opts;
    const ringRoad = net.roads[seg.road].oneway, wt = (c: Seg) => (ringRoad ? (c.turn === 'S' ? 1 : 2.2) : c.turn === 'S' ? 3 : 1);
    const total = pool.reduce((a, c) => a + wt(c), 0);
    let r = rng.next() * total;
    v.next = pool[pool.length - 1];
    for (const c of pool) { r -= wt(c); if (r < 0) { v.next = c; break; } }
    v.runRed = rng.chance(PERSONA[v.per].redRun * 0.55);
  }

  /** Re-attach a vehicle to a segment at its present world position, without a visual jump. */
  rebase(v: Vehicle, seg: Seg, dir: 1 | -1) {
    seg.path.project(v.x, v.z, pj);
    v.seg = seg; v.dir = dir; v.s = clamp(pj[1], 0.01, seg.len - 0.01); v.lat = pj[2]; v.latTo = this.home(v);
    this.plan(v);
  }

  private place(v: Vehicle) {
    v.seg.path.at(clamp(v.s, 0, v.seg.len), q);
    v.x = q[0] + Math.cos(q[2]) * v.lat; v.z = q[1] - Math.sin(q[2]) * v.lat;
    const h = v.dir > 0 ? q[2] : wrap(q[2] + Math.PI);
    const drift = v.sp > 0.4 ? clamp((v.latTo - v.lat) * 0.25, -0.22, 0.22) * v.dir * Math.min(1, v.sp / 4) : 0;
    v.h = wrap(h + drift);
  }

  private rebucket() {
    for (const b of this.bySeg) b.length = 0;
    this.cells.forEach((c) => { c.length = 0; this.pool.push(c); });
    this.cells.clear();
    for (const v of this.list) if (v.on) {
      this.bySeg[v.seg.i].push(v);
      const k = this.key(v.x, v.z);
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = this.pool.pop() ?? []));
      c.push(v);
    }
  }
  private key(x: number, z: number) { return (Math.floor(x / 16) + 64) * 256 + Math.floor(z / 16) + 64; }
  /** Visit vehicles within roughly r metres (broad phase). */
  near(x: number, z: number, r: number, f: (v: Vehicle) => void) {
    const n = Math.ceil(r / 16);
    const cx = Math.floor(x / 16) + 64, cz = Math.floor(z / 16) + 64;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) this.cells.get((cx + i) * 256 + cz + j)?.forEach(f);
  }

  step(dt: number) {
    this.frame++;
    this.rebucket();
    const w = this.w;
    this.ringLoad = 0;
    for (const l of this.ring) this.ringLoad += this.bySeg[l.i].length;
    if ((this.spawnT -= dt) <= 0) { this.spawnT = 0.35; if (this.count() < this.target) this.trySpawn(); }
    for (const v of this.list) if (v.on) {
      v.px = v.x; v.pz = v.z; v.ph = v.h; v.py = v.y;
      if ((this.frame + v.i) % 3 === 0) this.think(v, dt * 3);
      this.move(v, dt);
      if (v.on) w.onVehicleMoved(v);
    }
  }
  private trySpawn() {
    const { rng, net } = this.w;
    if (rng.chance(0.06 * this.w.wrongBias)) {
      const exits = net.laneSegs.filter((s) => net.nodes[s.to].gate && s.lane === 0);
      if (exits.length) { const s = rng.pick(exits); if (this.clearAt(s, s.len - 4, 12)) this.spawn(s, s.len - 3, { dir: -1, per: 'wrongway', type: rng.weighted({ auto: 4, moto: 4, rickshaw: 3, cng: 2, sedan: 1 }) }); }
      return;
    }
    const e = rng.pick(net.entries);
    if (this.clearAt(e, 4, 9)) { const v = this.spawn(e, 3, {}); if (v) v.sp = v.cruise * 0.7; }
  }

  // ------------------------------------------------------------------ driving

  private think(v: Vehicle, dt: number) {
    const w = this.w, p = PERSONA[v.per], seg = v.seg;
    v.life += dt; v.modeT += dt; v.laneCd -= dt;
    if (v.yieldT > 0) v.yieldT -= dt;
    if (v.share > 0) v.share -= dt;
    const flee = v.mode === 'flee', fast = flee || v.role === 'ambulance' || v.role === 'racer' || v.role === 'runaway';
    let v0 = flee ? v.spec.top : v.cruise * this.flow;
    if (v.role === 'racer' || v.role === 'runaway') v0 = v.spec.top * (v.role === 'runaway' ? 0.8 : 1);
    if (!fast && v.boss < 0) v0 = Math.min(v0, seg.limit * (v.per === 'reckless' ? 1.5 : v.per === 'aggressive' ? 1.2 : 1));
    else if (seg.conn) v0 = Math.min(v0, seg.limit * 1.5);
    if (w.rain > 0.3) v0 *= 0.82;
    if (w.fog > 0.3) v0 *= 0.75;
    // slow for the connector ahead
    if (!seg.conn && v.next && v.next.conn) { const left = v.dir > 0 ? seg.len - v.s : v.s, lim = v.next.limit * (fast ? 1.5 : 1); v0 = Math.min(v0, Math.sqrt(lim * lim + 2 * 3.5 * Math.max(0, left))); }

    // --- modes
    if (v.mode === 'pull') {
      this.pullOver(v);
      const inPlace = !seg.conn && (seg.lane === 0 || v.dir < 0) && Math.abs(v.lat - v.latTo) < 0.35;
      if (v.curb >= 0 && !seg.conn && v.dir > 0 && v.curb > v.s - 0.6 && v.modeT < 7) { const left = Math.max(0, v.curb - v.s); v0 = left < 0.7 && Math.abs(v.lat - v.latTo) < 0.9 ? 0 : Math.max(1.4, Math.min(v0, Math.sqrt(2 * 3.4 * left))); } // rolls up to where it was waved
      else v0 = inPlace || v.modeT > 4 ? 0 : Math.min(v0, 4.5);
      if (v.sp < 0.15 && (v0 === 0 || v.modeT > 5)) this.settle(v);
    } else if (v.mode === 'stopped' || v.mode === 'parked') v0 = 0;
    else if (!seg.conn) {
      if (v.yieldT > 0) { if (seg.left && v.laneCd <= 0) this.tryLane(v, seg.left, true); v.latTo = seg.w / 2 - v.spec.w / 2 + (seg.lane === 0 ? 0.7 : 0); v0 = Math.min(v0, seg.lane === 0 ? 3 : 5); }
      else if (v.footT > 0) { v.footT -= dt; v.latTo = seg.w / 2 + 0.4 + FOOT_W * 0.45; v0 = Math.min(v0, 5); }
      else if (v.share <= 0) v.latTo = this.home(v);
    }
    if (v.hold > 0) { v.hold -= dt; v0 = 0; if (v.hold <= 0) v.svc = w.rng.range(16, 34); }

    // --- what is ahead
    const look = 10 + v.sp * 2.4;
    let side = 0, gap = 1e3, lead = v0, who: Vehicle | null = null;
    const see = (g: number, sp: number, o: Vehicle | null) => { if (g < gap) { gap = g; lead = sp; who = o; } };
    let base = 0, cur: Seg | null = seg, s0 = v.s, dir: number = v.dir, hop = 0;
    while (cur && base < look && hop < 4) {
      for (const o of this.bySeg[cur.i]) {
        if (o === v || o.seg !== cur) continue;
        const ds = base + (o.s - s0) * dir;
        if (ds <= 0 && !(hop === 0 && ds > -0.01 && o.i < v.i)) continue;
        if (ds < -1e-3 || ds > look + 12) continue;
        const latO = o.lat, latV = hop === 0 ? v.lat : v.latTo;
        if (Math.abs(latO - latV) > (o.spec.w + v.spec.w) / 2 + 0.12) continue;
        see(ds - (o.spec.l + v.spec.l) / 2, o.dir === v.dir ? o.sp : -o.sp, o);
      }
      base += dir > 0 ? cur.len - s0 : s0;
      const nx: Seg | null = hop === 0 ? v.next : cur.conn ? (dir > 0 ? cur.next[0] : cur.prev[0]) : null;
      cur = nx; s0 = nx ? (dir > 0 ? 0 : nx.len) : 0; hop++;
    }
    // zip-merge: other connectors that feed the same exit lane
    const con = seg.conn ? seg : v.next?.conn ? v.next : null, tl = con ? (v.dir > 0 ? con.next[0] : con.prev[0]) : null;
    if (con && tl) {
      const mine = (seg.conn ? 0 : v.dir > 0 ? seg.len - v.s : v.s) + (seg.conn ? (v.dir > 0 ? con.len - v.s : v.s) : con.len);
      if (mine < look + 10) for (const c of v.dir > 0 ? tl.prev : tl.next) if (c !== con) for (const o of this.bySeg[c.i]) {
        if (o.seg !== c || o.dir !== v.dir) continue;
        const rem = o.dir > 0 ? c.len - o.s : o.s;
        if (rem < mine - 0.01 || (Math.abs(rem - mine) <= 0.01 && o.i < v.i)) see(mine - rem - (o.spec.l + v.spec.l) / 2 + (seg.conn ? 0 : 1), o.sp, o);
      }
    }
    // things that are not on our lane: officer, motorcycle, people, crossing traffic, barriers
    const fX = Math.sin(v.h), fZ = Math.cos(v.h), hl = v.spec.l / 2, hw = v.spec.w / 2;
    const world = (ox: number, oz: number, el: number, ew: number, osp: number, o: Vehicle | null) => {
      const dx = ox - v.x, dz = oz - v.z, f = dx * fX + dz * fZ, sl = dx * fZ - dz * fX, l = Math.abs(sl);
      if (f <= 0 || f > look + 6 || l > hw + ew + 0.2) return;
      if (seg.conn && f > 11) return;
      if (f - hl - el < gap) side = sl;
      see(f - hl - el, osp, o);
    };
    const patience = v.blocked;
    if (patience < 9) this.near(v.x, v.z, 18, (o) => {
      if (o === v || o.seg === seg || o.seg === v.next || (v.next && v.next.conn && o.seg === v.next.next[0])) return;
      if (seg.conn !== o.seg.conn && o.dir > 0 && v.dir > 0) { // lane vs. junction: only relevant right at the mouth
        if (seg.conn ? o.seg.len - o.s < 40 : seg.len - v.s > 9) return;
      }
      if (patience > 4 && o.i > v.i && o.mode === 'drive') return;
      const dh = o.h - v.h, c = Math.cos(dh);
      if (c > 0.7 && !seg.conn && !o.seg.conn) return; // parallel lane
      if (c < -0.7 && !seg.conn && !o.seg.conn) return; // opposite carriageway
      const S = Math.abs(Math.sin(dh)), C = Math.abs(c);
      world(o.x, o.z, (o.spec.l * C + o.spec.w * S) / 2, (o.spec.l * S + o.spec.w * C) / 2, o.sp * c, o);
    });
    const of = w.officer, bk = w.bike;
    if (of.mode === 'foot') world(of.x, of.z, 0.6, 0.7, 0, null);
    if (of.mode === 'foot' || bk.crash > 0) world(bk.x, bk.z, 0.8, 0.5, 0, null);
    else world(bk.x, bk.z, 0.9, 0.45, bk.v * Math.cos(bk.h - v.h), null);
    if (v.boss !== 4) for (const pd of w.peds.list) if (Math.abs(pd.x - v.x) < 16 && Math.abs(pd.z - v.z) < 16 && pd.st === 'cross') world(pd.x, pd.z, 0.4, 0.45, 0, null);
    for (const b of w.obstacles) world(b.x, b.z, b.r, b.r, 0, null);

    // --- signals, and never enter a junction whose exit is full
    let held = false;
    if (!seg.conn && v.dir > 0 && !w.net.nodes[seg.to].gate && v.role !== 'ambulance') {
      const left = seg.len - v.s - hl - 0.6, st = w.signals.state(seg.to, seg.app);
      if (left > -1 && left < look + 8) {
        const canStop = left > (v.sp * v.sp) / 9;
        const dodge = flee || w.net.nodes[seg.to].ring || v.role === 'racer' || v.role === 'runaway' || (v.runRed && !w.signals.failed && !w.signals.controlled(seg.to)) || v.role === 'vip' || v.boss >= 0;
        if ((st === 2 && !dodge) || (st === 1 && canStop && !dodge)) { held = true; see(left, 0, null); }
        else if (!flee && v.next?.conn) {
          const ex = v.next.next[0];
          if (this.w.net.roads[ex.road].oneway && !this.w.net.roads[seg.road].oneway && (this.ringLoad > this.ringCap || this.ringBusy(seg))) { held = true; see(left, 0, null); }
          else for (const o of this.bySeg[ex.i]) if (o.s < v.spec.l + o.spec.l / 2 + 1 && o.sp < 1.2 && o.dir > 0) { held = true; see(left, 0, null); break; }
        }
      }
    }

    // --- overtaking, lane sharing, squeezing past stopped vehicles
    const leader = who as Vehicle | null;
    if (v.mode !== 'stopped' && v.mode !== 'parked' && v.mode !== 'pull' && !seg.conn && v.hold <= 0 && v.yieldT <= 0) {
      const stuck = leader && (leader.mode === 'stopped' || leader.mode === 'parked' || leader.role === 'blocker' || leader.hold > 0);
      const slow = gap < 16 + v.sp && lead < v0 - 1.5 && !held;
      if (slow && v.laneCd <= 0) {
        const itch = stuck || flee ? 1 : p.laneItch;
        if (w.rng.chance(Math.min(1, itch + 0.15))) {
          const first = seg.right ?? seg.left, second = seg.right ? seg.left : null;
          if (!(first && this.tryLane(v, first)) && !(second && this.tryLane(v, second))) v.laneCd = 0.6;
        } else v.laneCd = 1;
      }
      if (slow && leader && v.share <= 0) {
        const room = -(seg.w / 2 + (stuck ? 1.7 : seg.lanes === 1 ? 0.7 : 0.35) - hw), need = leader.lat - (leader.spec.w + v.spec.w) / 2 - 0.25;
        const roomL = seg.w / 2 + 0.3 - hw, needL = leader.lat + (leader.spec.w + v.spec.w) / 2 + 0.25;
        if (need >= room) { v.latTo = need; v.share = 1.2; }
        else if (needL <= roomL) { v.latTo = needL; v.share = 1.2; }
        else if (v.type === 'moto' && v.dir > 0 && seg.lane === 0 && v.sp < 1.5 && gap < 5 && v.blocked > 1.2 && p.redRun > 0.1 && v.footT <= 0) { v.footT = 6; this.offend(v, 'FOOTPATH'); }
      } else if (!leader && gap < 9 && lead < 0.5 && !held && v.blocked > 1.5 && v.share <= 0) {
        // static obstacle: edge around it
        if (!((seg.right && this.tryLane(v, seg.right)) || (seg.left && this.tryLane(v, seg.left)))) v.latTo = v.latTo <= 0 ? -(seg.w / 2 + 1.2 - hw) : seg.w / 2 + 0.4 - hw; v.share = 2;
      }
      if (v.per === 'weaver' && v.laneCd <= 0 && v.sp > 5) { const t = w.rng.chance(0.5) ? seg.left : seg.right; if (t) this.tryLane(v, t); v.laneCd = w.rng.range(2.5, 6); }
      if (v.boss >= 0 && v.laneCd <= 0) { const t = w.rng.chance(0.5) ? seg.left : seg.right; if (t) this.tryLane(v, t); v.laneCd = w.rng.range(1.5, 4); }
      // steer towards the lane the route needs
      if (v.goal >= 0 && v.next && v.laneCd <= 0 && v.dir > 0 && seg.lanes > 1) {
        const road = w.net.route(seg.to, v.goal);
        if (road >= 0 && v.next.next[0].road !== road) { const has = (s: Seg | null) => { for (let t = s; t; t = t.left === s ? null : t.left) if (t.next.some((c) => c.next[0].road === road)) return true; return false; }; const t = seg.left && has(seg.left) ? seg.left : seg.right; if (t) this.tryLane(v, t); }
      }
    }

    if (seg.conn && !leader && gap < 4 && lead < 0.5 && v.blocked > 1.3 && v.mode === 'drive') v.latTo = clamp((side > 0 ? -1 : 1) * v.dir * (2.1 + hw) + side * v.dir, -3.4, 3.4); // roll around someone standing in the junction
    if (v.blocked > 2 && v.blocked < 2 + dt * 1.5) w.emit('sound', { id: 'horn:' + v.type, x: v.x, z: v.z });

    // --- intelligent-driver acceleration
    const gapMin = 1.4, T = p.gap * (fast ? 0.6 : 1), a = v.spec.acc * (fast ? 1.4 : 1), b = 4.2;
    let acc: number;
    if (v0 <= 0.01) acc = v.sp > 0 ? -5 : 0;
    else {
      const sStar = gapMin + Math.max(0, v.sp * T + (v.sp * (v.sp - lead)) / (2 * Math.sqrt(a * b)));
      acc = a * (1 - (v.sp / v0) ** 4 - (gap < 900 ? (sStar / Math.max(0.25, gap)) ** 2 : 0));
    }
    if (gap < 0.35) acc = Math.min(acc, -9);
    v.acc = clamp(acc, w.rain > 0.3 ? -6.5 : -9, a);
    if (v.boss === 4) v.acc = Math.max(v.acc, -2.6); // the brakeless leguna
    v.brake = v.acc < -0.8 || (v.sp < 0.3 && held);
    const idle = v.mode === 'drive' || v.mode === 'flee';
    v.blocked = idle && !held && v.hold <= 0 && v.sp < 0.35 ? v.blocked + dt : Math.max(0, v.blocked - dt * 4);
    if (v.blocked > 9 && gap < 2.5 && v.blocked < 14 && (!leader || leader.seg !== seg)) v.acc = Math.max(v.acc, 0.7); // creep through a tangle
    if (v.blocked > 20 && !v.role && v !== w.chase.v && v !== w.cases.target) { // quietly recycle a hopeless tangle the player is not looking at
      const dx = v.x - of.x, dz = v.z - of.z, d = Math.hypot(dx, dz);
      if (d > 75 || (d > 32 && dx * Math.sin(w.aim) + dz * Math.cos(w.aim) < 0)) this.remove(v);
    }
    v.ind = v.mode === 'stopped' || v.mode === 'parked' || v.mode === 'pull' || v.hold > 0 ? 2 : v.next?.turn === 'L' && !seg.conn && seg.len - v.s < 26 ? 1 : v.next?.turn === 'R' && !seg.conn && seg.len - v.s < 26 ? -1 : 0;

    this.habits(v, dt, held);
    this.observe(v);
  }

  /** Give way to vehicles already circulating. */
  private ringBusy(seg: Seg) {
    const w = this.w;
    for (const a of w.net.nodes[seg.to].apps) if (w.net.roads[a.road].oneway) for (const l of a.lanes) {
      for (const o of this.bySeg[l.i]) if (l.len - o.s < 6 + o.sp * 1.3 && o.sp > 0.8) return true;
      for (const c of l.next) for (const o of this.bySeg[c.i]) if (o.s < c.len * 0.75) return true;
    }
    return false;
  }

  /** Everyday bad behaviour. */
  private habits(v: Vehicle, dt: number, held: boolean) {
    const w = this.w, seg = v.seg;
    if (v.mode === 'drive' && !v.role) {
      if (v.sp > seg.limit * 1.22 && !seg.conn) { v.fastT += dt; if (v.fastT > 1.3) this.offend(v, 'SPEEDING'); } else v.fastT = 0;
      const pub = v.type === 'bus' || v.type === 'minibus' || v.type === 'leguna' || v.boss === 1;
      if (pub && !seg.conn && v.hold <= 0 && !held && (v.svc -= dt) <= 0 && v.s > 12 && v.s < seg.len - 16) {
        const near = w.city.busStops.find((b) => b.road === seg.road && b.dir === seg.dir);
        const legal = near && Math.abs(near.s - v.s) < 13;
        if (legal || w.rng.chance(v.per === 'lawful' ? 0 : 0.5)) { v.hold = w.rng.range(3, 5.5); if (!legal) this.offend(v, 'BUSSTOP'); }
        else v.svc = legal === undefined ? 6 : 1;
      }
      const car = v.type === 'sedan' || v.type === 'micro' || v.type === 'suv' || v.type === 'pickup' || v.type === 'cng' || v.type === 'van';
      if (car && v.boss < 0 && v.per !== 'lawful' && !v.done && v.life > 5 && !seg.conn && seg.lane === 0 && v.dir > 0 && v.s > 20 && v.s < seg.len - 24 && w.rng.chance(0.012 * dt * w.parkBias)) { v.mode = 'pull'; v.modeT = 0; v.away = -1; }
    }
    if (v.mode === 'parked' && v.modeT > 45 && !v.stopReqT) this.release(v);
  }

  /** What can the officer currently see on this vehicle? */
  private observe(v: Vehicle) {
    if (!v.off || v.done) return;
    const o = this.w.officer, d = Math.hypot(o.x - v.x, o.z - v.z);
    const sharp = this.w.engine.until.malai > this.w.tick;
    if (d < (sharp ? 45 : 32)) v.ev |= v.off & VISIBLE;
    if (d < 11 || (sharp && d < 45)) v.ev |= v.off & bit('SEATBELT');
    if (sharp && d < 45) v.ev |= v.off;
  }

  private tryLane(v: Vehicle, to: Seg, polite = false): boolean {
    const k = to.len / v.seg.len, s = v.s * k;
    for (const o of this.bySeg[to.i]) { const d = (o.s - s) * v.dir, m = (o.spec.l + v.spec.l) / 2; if (d > -m - (polite ? 1 : 1.5 + Math.max(0, (o.sp - v.sp) * 1.1)) && d < m + 1.6) return false; }
    const bk = this.w.bike;
    if (this.w.officer.mode === 'bike' && Math.hypot(bk.x - v.x, bk.z - v.z) < 4.5) return false;
    v.lat += to === v.seg.left ? -v.seg.w : v.seg.w;
    const want = v.next?.next[0]?.road;
    v.seg = to; v.s = s; v.laneCd = 3.2; v.share = 0; v.latTo = this.home(v);
    const same = to.next.find((c) => c.next[0]?.road === want);
    if (same && v.dir > 0) v.next = same; else this.plan(v);
    return true;
  }

  private pullOver(v: Vehicle) {
    const seg = v.seg;
    if (seg.conn) { v.curb = -1; return; }
    if (seg.left && v.dir > 0) { if (v.laneCd <= 0 && !this.tryLane(v, seg.left, true)) v.laneCd = 0.3; if (v.seg === seg) return; v.laneCd = 0.4; }
    v.latTo = v.seg.w / 2 - v.spec.w / 2 + 0.45;
  }
  private settle(v: Vehicle) {
    v.sp = 0; v.modeT = 0;
    if (v.away === -1) { v.mode = 'parked'; v.away = 0; this.offend(v, 'PARKING'); } else { v.mode = 'stopped'; v.away = 0; this.w.onStopped(v); }
  }
  /** Let a stopped or parked vehicle go. */
  release(v: Vehicle) { v.curb = -1; v.mode = 'drive'; v.modeT = 0; v.stopReqT = 0; v.away = 0; v.laneCd = 1; v.share = 0; v.latTo = this.home(v); if (!v.next) this.plan(v); }
  remove(v: Vehicle) { v.on = false; this.w.onVehicleGone(v); }

  private move(v: Vehicle, dt: number) {
    v.sp = Math.max(0, v.sp + v.acc * dt);
    if (v.mode === 'stopped' || v.mode === 'parked') v.sp = 0;
    const ds = v.sp * dt;
    v.roll += ds; v.s += ds * v.dir;
    const lr = (v.mode === 'flee' || v.boss >= 0 ? 3 : 1.9) * Math.min(1, (v.seg.conn && v.blocked > 1 ? 0.45 : 0.12) + v.sp / 3.5);
    if (v.mode !== 'stopped' && v.mode !== 'parked') v.lat = approach(v.lat, v.latTo, lr * dt);
    if (v.dir > 0 ? v.s >= v.seg.len : v.s <= 0) this.crossOver(v);
    if (!v.on) return;
    const h0 = v.h;
    this.place(v);
    v.steer += (clamp((wrap(v.h - h0) / Math.max(ds, 0.02)) * v.spec.l * 0.7, -0.5, 0.5) - v.steer) * 0.12;
    const kerb = !v.seg.conn && v.lat + v.spec.w * 0.3 > v.seg.w / 2 + 0.4 && v.seg.lane === 0 ? 0.15 : 0;
    let y = kerb;
    if (v.boss === 1 && v.sp > 6) y += Math.max(0, Math.sin(v.roll * 0.16)) * 0.55;
    v.y += (y - v.y) * 0.2;
  }

  private crossOver(v: Vehicle): void {
    const w = this.w, seg = v.seg, nx = v.next, over = v.dir > 0 ? v.s - seg.len : -v.s;
    if (!nx) {
      if (v.role === 'news' || v.role === 'vlogger' || v.role === 'runaway' || v.role === 'ambulance' || v.mode === 'flee') { this.plan(v); if (v.next) return this.crossOver(v); }
      return this.remove(v);
    }
    if (!seg.conn && v.dir > 0 && !v.role && w.signals.state(seg.to, seg.app) === 2 && !w.signals.failed && !w.signals.controlled(seg.to)) this.offend(v, 'REDLIGHT');
    if (nx.turn === 'U' && nx.conn && !v.role && !w.net.nodes[nx.node].gate) this.offend(v, 'UTURN');
    if (v.dir < 0 && !seg.conn && v.boss < 0) {
      // wrong-side traffic (and an ambulance that used a median gate) rejoins the correct side at the junction
      const road = v.goal >= 0 ? w.net.route(seg.from, v.goal) : -1;
      let best: Seg | null = null, bd = Infinity;
      for (const c of w.net.segs) if (c.conn && c.node === seg.from && c.turn !== 'U' && (road < 0 || c.next[0].road === road)) { c.path.project(v.x, v.z, pj); if (pj[0] < bd) { bd = pj[0]; best = c; } }
      if (best) { this.rebase(v, best, 1); if (v.per === 'wrongway') v.per = 'impatient'; return; }
    }
    // carry any lateral offset over proportionally so nothing snaps sideways
    v.seg = nx; v.s = v.dir > 0 ? over : nx.len - over; v.footT = 0;
    if (nx.conn) v.latTo = clamp(v.latTo, -0.4, 0.4); else { v.latTo = this.home(v); v.runRed = false; }
    this.plan(v);
    if (v.dir > 0 ? v.s >= nx.len : v.s <= 0) this.crossOver(v);
  }

  /** Ask every driver in an area to clear the way. */
  yieldAround(x: number, z: number, r: number, t: number, cone?: number) {
    let n = 0;
    this.near(x, z, r, (v) => {
      if (v.role || v.mode === 'stopped' || v.mode === 'parked' || v.boss >= 0) return;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d > r) return;
      if (cone !== undefined && Math.cos(Math.atan2(v.x - x, v.z - z) - cone) < 0.5) return;
      if (v.mode === 'flee') return;
      v.yieldT = Math.max(v.yieldT, t); v.laneCd = Math.min(v.laneCd, 0); n++;
      if (v.hold > 0) v.hold = 0;
    });
    return n;
  }
}
