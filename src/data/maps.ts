import type { MapId } from '../../shared/rules';
import type { VType } from './vehicles';

export type P2 = [number, number];
export interface RoadDef {
  a: string; b: string;
  /** lanes in the a→b and b→a directions; [n,0] is one-way */
  n: [number, number];
  med?: boolean;
  via?: P2[];
  /** fraction along the road of an emergency median gate */
  gate?: number;
  limit?: number;
}
export interface MapDef {
  id: MapId; bn: string; en: string; blurbBn: string; blurbEn: string;
  difficulty: 1 | 2 | 3;
  nodes: Record<string, P2>;
  roads: RoadDef[];
  /** authoritative vehicle count */
  traffic: number;
  peds: number;
  weights: Partial<Record<VType, number>>;
  style: 'block' | 'market' | 'leafy' | 'old' | 'highrise' | 'highway';
  palette: { walls: number[]; ground: number; foot: number; tree: number };
  trees: number;
  metro?: P2[];
  flyovers?: P2[][];
  bridges?: P2[];
  water?: P2[];
  ringIsland?: number;
  landmark: { kind: 'metro' | 'cinema' | 'monument' | 'stadium' | 'bridge' | 'lake' | 'market' | 'airport' | 'interchange' | 'gate' | 'fort' | 'clock'; at: P2; label: string }[];
  /** relative likelihood of events on this map */
  events: Record<string, number>;
  start: P2;
}

const W = {
  mixed: { auto: 7, rickshaw: 8, cng: 9, bus: 8, coach: 2, minibus: 4, leguna: 5, sedan: 9, suv: 4, micro: 4, moto: 13, delivery: 5, pickup: 3, truck: 2, van: 3, tea: 1, fruit: 1 },
  highway: { cng: 7, bus: 11, coach: 8, minibus: 5, leguna: 4, sedan: 13, suv: 7, micro: 7, moto: 13, delivery: 4, pickup: 5, truck: 6, van: 5, tea: 1 },
  posh: { rickshaw: 9, cng: 7, minibus: 2, sedan: 20, suv: 11, micro: 6, moto: 10, delivery: 9, auto: 2, van: 2, tea: 1, fruit: 1, bus: 3 },
  narrow: { rickshaw: 24, auto: 9, cng: 8, sedan: 4, moto: 15, delivery: 6, pickup: 4, van: 2, fruit: 5, tea: 3, leguna: 2 },
} satisfies Record<string, Partial<Record<VType, number>>>;

export const MAPS: MapDef[] = [
  {
    id: 'mirpur10', bn: 'মিরপুর ১০', en: 'Mirpur 10', difficulty: 2,
    blurbBn: 'গোলচত্বর, মেট্রোর নিচে জ্যাম', blurbEn: 'Roundabout jam under the metro',
    nodes: { rn: [0, -32], re: [32, 0], rs: [0, 32], rw: [-32, 0], n1: [0, -135], e1: [135, 0], s1: [0, 135], w1: [-135, 0], gn: [0, -240], ge: [240, 12], gs: [0, 240], gw: [-240, -12] },
    roads: [
      { a: 'rn', b: 're', n: [2, 0], via: [[16.5, -27.5], [27.5, -16.5]], limit: 7 }, { a: 're', b: 'rs', n: [2, 0], via: [[27.5, 16.5], [16.5, 27.5]], limit: 7 },
      { a: 'rs', b: 'rw', n: [2, 0], via: [[-16.5, 27.5], [-27.5, 16.5]], limit: 7 }, { a: 'rw', b: 'rn', n: [2, 0], via: [[-27.5, -16.5], [-16.5, -27.5]], limit: 7 },
      { a: 'rn', b: 'n1', n: [2, 2], med: true }, { a: 're', b: 'e1', n: [2, 2], med: true }, { a: 'rs', b: 's1', n: [2, 2], med: true }, { a: 'rw', b: 'w1', n: [2, 2], med: true, gate: 0.5 },
      { a: 'n1', b: 'gn', n: [2, 2], med: true }, { a: 'e1', b: 'ge', n: [2, 2], med: true }, { a: 's1', b: 'gs', n: [2, 2], med: true }, { a: 'w1', b: 'gw', n: [2, 2], med: true },
      { a: 'n1', b: 'e1', n: [1, 1], via: [[70, -125], [122, -72]] }, { a: 's1', b: 'w1', n: [1, 1], via: [[-70, 125], [-122, 72]] },
    ],
    traffic: 62, peds: 34, weights: W.mixed, style: 'block', trees: 0.35, ringIsland: 22,
    palette: { walls: [0xd9a066, 0xc96f53, 0xe6d3a3, 0x9fb8ad, 0xb7c4cf, 0xd8c3b0], ground: 0x9a8f76, foot: 0xb9ab95, tree: 0x3f7d3a },
    metro: [[0, -260], [0, 260]],
    landmark: [{ kind: 'metro', at: [0, -92], label: 'মিরপুর ১০ মেট্রো স্টেশন' }],
    events: { rain: 2, rush: 3, busrace: 2, blockage: 2, signalfail: 2, ambulance: 3, construction: 2 }, start: [40, -36],
  },
  {
    id: 'technical', bn: 'টেকনিক্যাল মোড় থেকে সনি সিনেমা হল', en: 'Technical to Sony Cinema Hall', difficulty: 2,
    blurbBn: 'লম্বা বাঁকা রাস্তা, মিডিয়ান গেট', blurbEn: 'Long curves and median gates',
    nodes: { t: [-185, 115], m: [-55, 40], s: [95, -45], p: [-85, -95], gs: [-195, 240], gw: [-300, 75], gm: [-30, 175], gn: [130, -175], ge: [235, -5], gp: [-200, -140] },
    roads: [
      { a: 't', b: 'm', n: [2, 2], med: true, via: [[-125, 95]], gate: 0.5 }, { a: 'm', b: 's', n: [2, 2], med: true, via: [[25, 15]], gate: 0.5 },
      { a: 't', b: 'gs', n: [2, 2], med: true }, { a: 't', b: 'gw', n: [2, 2] }, { a: 'm', b: 'gm', n: [2, 2] }, { a: 'm', b: 'p', n: [1, 1] },
      { a: 'p', b: 's', n: [1, 1], via: [[5, -120]] }, { a: 's', b: 'gn', n: [2, 2], med: true }, { a: 's', b: 'ge', n: [2, 2], med: true }, { a: 'p', b: 'gp', n: [1, 1] },
    ],
    traffic: 58, peds: 30, weights: { ...W.mixed, bus: 12, coach: 6 }, style: 'block', trees: 0.5,
    palette: { walls: [0xc9b28f, 0xb5654a, 0xdedad0, 0x8fa3a8, 0xd6a85c], ground: 0x938a70, foot: 0xb3a68e, tree: 0x4a8040 },
    landmark: [{ kind: 'cinema', at: [95, -45], label: 'সোনালি সিনেমা হল' }],
    events: { ambulance: 5, busrace: 3, rain: 2, blockage: 3, construction: 2, rush: 2 }, start: [-40, 58],
  },
  {
    id: 'farmgate', bn: 'ফার্মগেট', en: 'Farmgate', difficulty: 3,
    blurbBn: 'তিনকোনা মোড়, ওভারব্রিজ আর বাসের রেস', blurbEn: 'Triangle junction, footbridge, bus races',
    nodes: { a: [0, 70], b: [0, -65], c: [115, -5], gs: [5, 220], gw: [-170, 105], gn: [15, -225], gv: [-170, -90], ge: [250, -25] },
    roads: [
      { a: 'a', b: 'b', n: [3, 3], med: true }, { a: 'a', b: 'c', n: [2, 2], via: [[65, 48]] }, { a: 'b', b: 'c', n: [2, 2], via: [[65, -48]] },
      { a: 'a', b: 'gs', n: [3, 3], med: true }, { a: 'a', b: 'gw', n: [2, 2] }, { a: 'b', b: 'gn', n: [3, 3], med: true }, { a: 'b', b: 'gv', n: [2, 2] }, { a: 'c', b: 'ge', n: [2, 2], med: true },
    ],
    traffic: 66, peds: 40, weights: { ...W.mixed, bus: 16, minibus: 7, rickshaw: 3 }, style: 'highrise', trees: 0.25,
    palette: { walls: [0xc8ccd0, 0xa7b3bd, 0xd9b48a, 0xb06a4f, 0xe7e0cf], ground: 0x8f8872, foot: 0xaea593, tree: 0x41753b },
    metro: [[-24, -260], [-24, 260]], bridges: [[0, 5]],
    landmark: [{ kind: 'monument', at: [58, -4], label: 'ফার্মগেট পার্ক' }],
    events: { busrace: 5, rush: 4, rain: 2, blockage: 2, ambulance: 2, live: 1 }, start: [14, 44],
  },
  {
    id: 'gulistan', bn: 'গুলিস্তান', en: 'Gulistan', difficulty: 3,
    blurbBn: 'পাঁচমাথার মোড়, হকার আর হট্টগোল', blurbEn: 'Five-way chaos and street hawkers',
    nodes: { c: [0, 0], n: [0, -125], e: [122, -35], f: [80, 110], w: [-75, 115], v: [-125, -30], gn: [-5, -235], ge: [235, -60], gf: [150, 215], gw: [-135, 225], gv: [-240, -45] },
    roads: [
      { a: 'c', b: 'n', n: [2, 2], med: true }, { a: 'c', b: 'e', n: [2, 2] }, { a: 'c', b: 'f', n: [2, 2], med: true }, { a: 'c', b: 'w', n: [2, 2] }, { a: 'c', b: 'v', n: [2, 2], med: true },
      { a: 'n', b: 'e', n: [1, 1], via: [[75, -112]] }, { a: 'f', b: 'w', n: [1, 1], via: [[0, 138]] }, { a: 'v', b: 'n', n: [1, 1], via: [[-85, -108]] },
      { a: 'n', b: 'gn', n: [2, 2], med: true }, { a: 'e', b: 'ge', n: [2, 2] }, { a: 'f', b: 'gf', n: [2, 2] }, { a: 'w', b: 'gw', n: [2, 2] }, { a: 'v', b: 'gv', n: [2, 2] },
    ],
    traffic: 68, peds: 46, weights: { ...W.mixed, bus: 14, rickshaw: 12, fruit: 4, leguna: 8 }, style: 'market', trees: 0.12,
    palette: { walls: [0xd98e4a, 0xc2563f, 0xe0c987, 0x7fa39a, 0xa88f6f], ground: 0x8c7f66, foot: 0xa89a82, tree: 0x4c7a3a },
    landmark: [{ kind: 'stadium', at: [60, -80], label: 'গুলিস্তান স্টেডিয়াম মার্কেট' }],
    events: { nightmarket: 4, rush: 3, signalfail: 3, loadshed: 3, busrace: 2, animal: 1, ambulance: 2 }, start: [16, 20],
  },
  {
    id: 'hatirjheel', bn: 'হাতিরঝিল', en: 'Hatirjheel', difficulty: 1,
    blurbBn: 'ঝিলের চারপাশে লম্বা টান, স্পিডের লোভ', blurbEn: 'Fast lakeside loop with bridges',
    nodes: { w: [-185, 0], a: [-65, -85], b: [75, -83], e: [185, 0], d: [65, 85], f: [-75, 84], gw: [-300, 5], ge: [300, -8], gb: [85, -200], gf: [-85, 200] },
    roads: [
      { a: 'w', b: 'a', n: [2, 2], via: [[-165, -48], [-120, -74]] }, { a: 'a', b: 'b', n: [2, 2], via: [[5, -92]] }, { a: 'b', b: 'e', n: [2, 2], via: [[128, -70], [168, -44]] },
      { a: 'e', b: 'd', n: [2, 2], via: [[166, 46], [122, 74]] }, { a: 'd', b: 'f', n: [2, 2], via: [[-5, 92]] }, { a: 'f', b: 'w', n: [2, 2], via: [[-128, 72], [-168, 44]] },
      { a: 'a', b: 'f', n: [1, 1] }, { a: 'b', b: 'd', n: [1, 1] },
      { a: 'w', b: 'gw', n: [2, 2], med: true }, { a: 'e', b: 'ge', n: [2, 2], med: true }, { a: 'b', b: 'gb', n: [2, 2] }, { a: 'f', b: 'gf', n: [2, 2] },
    ],
    traffic: 50, peds: 24, weights: { ...W.posh, moto: 18, rickshaw: 2, bus: 2 }, style: 'leafy', trees: 0.9,
    palette: { walls: [0xdfe3e6, 0xc3cdd4, 0xe3d3bd, 0xa9bcc4], ground: 0x7f9a62, foot: 0xc3b8a6, tree: 0x3a8a45 },
    water: Array.from({ length: 40 }, (_, i): P2 => { const t = (i / 40) * Math.PI * 2; return [Math.cos(t) * 158, Math.sin(t) * 64]; }),
    landmark: [{ kind: 'lake', at: [0, 0], label: 'হাতিরঝিল' }],
    events: { rain: 3, fog: 2, live: 2, ambulance: 2, animal: 1, vip: 1 }, start: [-52, -70],
  },
  {
    id: 'dhanmondi27', bn: 'ধানমন্ডি ২৭', en: 'Dhanmondi 27', difficulty: 1,
    blurbBn: 'স্কুল ছুটি, বড়লোকের গাড়ি, গাছের ছায়া', blurbEn: 'School runs, posh cars, tree shade',
    nodes: { a: [-130, 0], b: [0, 0], c: [130, 0], d: [-130, -115], e: [0, -120], f: [130, -115], gw: [-245, 0], ge: [245, 0], gd: [-135, -225], gf: [135, -225], gs: [0, 150] },
    roads: [
      { a: 'gw', b: 'a', n: [2, 2], med: true }, { a: 'a', b: 'b', n: [2, 2], med: true }, { a: 'b', b: 'c', n: [2, 2], med: true }, { a: 'c', b: 'ge', n: [2, 2], med: true },
      { a: 'a', b: 'd', n: [1, 1] }, { a: 'b', b: 'e', n: [1, 1] }, { a: 'c', b: 'f', n: [1, 1] }, { a: 'd', b: 'e', n: [1, 1] }, { a: 'e', b: 'f', n: [1, 1] },
      { a: 'd', b: 'gd', n: [1, 1] }, { a: 'f', b: 'gf', n: [1, 1] }, { a: 'b', b: 'gs', n: [2, 2] },
    ],
    traffic: 54, peds: 32, weights: W.posh, style: 'leafy', trees: 0.95,
    palette: { walls: [0xf0e6d6, 0xcfd8dc, 0xd7a98c, 0xb98c6b, 0xe9d9b8], ground: 0x86985f, foot: 0xbfae98, tree: 0x3d8b40 },
    water: [[-215, 28], [-60, 26], [-28, 60], [-40, 120], [-150, 130], [-215, 100]],
    landmark: [{ kind: 'lake', at: [-120, 75], label: 'ধানমন্ডি লেক' }],
    events: { school: 6, vip: 2, rain: 2, live: 2, ambulance: 2, construction: 2 }, start: [14, 14],
  },
  {
    id: 'newmarket', bn: 'নিউমার্কেট', en: 'New Market', difficulty: 2,
    blurbBn: 'কেনাকাটার ভিড়, ফুটপাতে বাইক', blurbEn: 'Shopping crowds, bikes on the footpath',
    nodes: { n: [0, -120], m: [0, 10], s: [0, 130], e: [115, 90], gn: [0, -240], gs: [-5, 245], g1: [150, -130], g2: [-155, 15], g3: [225, 85], g4: [-150, 140] },
    roads: [
      { a: 'gn', b: 'n', n: [2, 2], med: true }, { a: 'n', b: 'm', n: [2, 2], med: true }, { a: 'm', b: 's', n: [2, 2], med: true }, { a: 's', b: 'gs', n: [2, 2], med: true },
      { a: 'n', b: 'g1', n: [2, 2] }, { a: 'm', b: 'g2', n: [2, 2] }, { a: 'm', b: 'e', n: [1, 1], via: [[62, 28]] }, { a: 's', b: 'e', n: [1, 1] }, { a: 'e', b: 'g3', n: [1, 1] }, { a: 's', b: 'g4', n: [1, 1] },
    ],
    traffic: 60, peds: 48, weights: { ...W.mixed, rickshaw: 16, moto: 18, fruit: 4 }, style: 'market', trees: 0.2,
    palette: { walls: [0xe8d9b5, 0xd46a4c, 0x8fb0a5, 0xc7a06a, 0xb7564a], ground: 0x92866d, foot: 0xb4a489, tree: 0x47803d },
    bridges: [[0, -50]],
    landmark: [{ kind: 'market', at: [-60, 75], label: 'নতুন বাজার' }],
    events: { nightmarket: 5, rush: 2, eid: 1, rain: 2, animal: 1, loadshed: 2, ambulance: 2 }, start: [15, 24],
  },
  {
    id: 'uttara', bn: 'উত্তরা', en: 'Uttara', difficulty: 2,
    blurbBn: 'ছয় লেনের হাইওয়ে, পাশে সেক্টর', blurbEn: 'Six-lane highway beside the sectors',
    nodes: { a: [0, -130], b: [0, 15], c: [0, 150], d: [-120, -130], e: [-120, 15], f: [-120, 150], gn: [0, -270], gs: [0, 275], gw: [-235, 15], ge: [160, 15] },
    roads: [
      { a: 'gn', b: 'a', n: [3, 3], med: true, limit: 16 }, { a: 'a', b: 'b', n: [3, 3], med: true, limit: 16 }, { a: 'b', b: 'c', n: [3, 3], med: true, limit: 16 }, { a: 'c', b: 'gs', n: [3, 3], med: true, limit: 16 },
      { a: 'a', b: 'd', n: [1, 1] }, { a: 'b', b: 'e', n: [2, 2] }, { a: 'c', b: 'f', n: [1, 1] }, { a: 'd', b: 'e', n: [1, 1] }, { a: 'e', b: 'f', n: [1, 1] }, { a: 'e', b: 'gw', n: [2, 2] }, { a: 'b', b: 'ge', n: [2, 2], med: true },
    ],
    traffic: 62, peds: 24, weights: W.highway, style: 'highrise', trees: 0.6,
    palette: { walls: [0xe4e8ea, 0xbfcad1, 0xd8c6a8, 0xa5b4bd, 0xcf8f63], ground: 0x8b9668, foot: 0xc0b6a5, tree: 0x44883f },
    metro: [[-150, -280], [-150, 280]],
    landmark: [{ kind: 'airport', at: [120, -70], label: 'আকাশবন্দর' }],
    events: { busrace: 3, vip: 3, fog: 3, construction: 3, ambulance: 3, rain: 2 }, start: [18, 34],
  },
  {
    id: 'kuril', bn: 'কুড়িল বিশ্বরোড', en: 'Kuril Bishwa Road', difficulty: 3,
    blurbBn: 'ফ্লাইওভারের প্যাঁচ, দূরপাল্লার বাস', blurbEn: 'Flyover loops and long-haul buses',
    nodes: { a: [0, -120], b: [0, 0], c: [-5, 125], e: [140, -5], gn: [5, -265], gs: [-25, 265], ge: [290, 15], gw: [-190, -10] },
    roads: [
      { a: 'gn', b: 'a', n: [3, 3], med: true, limit: 16 }, { a: 'a', b: 'b', n: [3, 3], med: true, limit: 16 }, { a: 'b', b: 'c', n: [3, 3], med: true, limit: 16 }, { a: 'c', b: 'gs', n: [3, 3], med: true, limit: 16 },
      { a: 'a', b: 'e', n: [2, 2], via: [[78, -108], [128, -62]] }, { a: 'c', b: 'e', n: [2, 2], via: [[78, 108], [128, 56]] }, { a: 'b', b: 'e', n: [2, 2], med: true }, { a: 'e', b: 'ge', n: [3, 3], med: true, limit: 16 }, { a: 'b', b: 'gw', n: [2, 2] },
    ],
    traffic: 64, peds: 22, weights: { ...W.highway, coach: 12, truck: 9 }, style: 'highway', trees: 0.45,
    palette: { walls: [0xc4cbd0, 0xd9c7a6, 0xa9b3ae, 0xb5724f], ground: 0x909468, foot: 0xb6ac9a, tree: 0x4b8742 },
    flyovers: [[[-60, -250], [-34, -120], [30, -58], [150, -46], [290, -40]], [[-52, 250], [-30, 110], [40, 52], [150, 42], [290, 60]]],
    landmark: [{ kind: 'interchange', at: [70, 0], label: 'কুড়িল বিশ্বরোড' }],
    events: { busrace: 4, blockage: 3, fog: 3, construction: 2, vip: 2, ambulance: 3, rain: 1 }, start: [18, 18],
  },
  {
    id: 'jahangir', bn: 'জাহাঙ্গীর গেট', en: 'Jahangir Gate', difficulty: 1,
    blurbBn: 'চওড়া পরিষ্কার রাস্তা, ভিআইপি চলাচল', blurbEn: 'Wide clean avenue, VIP movement',
    nodes: { a: [0, -100], b: [12, 70], c: [135, -45], gn: [-65, -255], gs: [-50, 250], ge: [205, 120], gw: [-190, -70], gc: [255, -90] },
    roads: [
      { a: 'gn', b: 'a', n: [3, 3], med: true, via: [[-22, -170]], limit: 15 }, { a: 'a', b: 'b', n: [3, 3], med: true, via: [[14, -15]], limit: 15 }, { a: 'b', b: 'gs', n: [3, 3], med: true, via: [[-8, 155]], limit: 15 },
      { a: 'a', b: 'c', n: [2, 2] }, { a: 'c', b: 'b', n: [2, 2], via: [[90, 30]] }, { a: 'b', b: 'ge', n: [2, 2], med: true }, { a: 'a', b: 'gw', n: [2, 2], med: true }, { a: 'c', b: 'gc', n: [2, 2] },
    ],
    traffic: 52, peds: 16, weights: { ...W.posh, bus: 7, coach: 4, rickshaw: 0, auto: 1 }, style: 'leafy', trees: 1,
    palette: { walls: [0xefe9dc, 0xd2dad6, 0xc9b79a, 0xb0c0b4], ground: 0x6f9a57, foot: 0xcabfae, tree: 0x2f8040 },
    landmark: [{ kind: 'gate', at: [-60, -98], label: 'জাহাঙ্গীর গেট' }],
    events: { vip: 7, ambulance: 2, rain: 2, fog: 2, live: 2 }, start: [28, 78],
  },
  {
    id: 'puran', bn: 'পুরান ঢাকা', en: 'Old Dhaka', difficulty: 3,
    blurbBn: 'চিপা গলি, রিকশার সাগর, তারের জঙ্গল', blurbEn: 'Narrow lanes, rickshaws, tangled wires',
    nodes: { a: [-105, -95], b: [0, -105], c: [110, -88], d: [-115, 5], m: [5, 5], f: [105, 15], g: [-98, 105], h: [12, 110], i: [115, 100], g1: [-205, -125], g2: [205, -115], g3: [-195, 135], g4: [215, 120], g5: [12, -205], g6: [0, 210] },
    roads: [
      { a: 'a', b: 'b', n: [1, 1] }, { a: 'b', b: 'c', n: [1, 1], via: [[58, -92]] }, { a: 'm', b: 'f', n: [1, 1] }, { a: 'g', b: 'h', n: [1, 1], via: [[-45, 116]] }, { a: 'h', b: 'i', n: [1, 1] },
      { a: 'a', b: 'd', n: [1, 1] }, { a: 'd', b: 'g', n: [1, 1] }, { a: 'b', b: 'm', n: [1, 1], via: [[-8, -50]] }, { a: 'm', b: 'h', n: [1, 1] }, { a: 'c', b: 'f', n: [1, 1] }, { a: 'f', b: 'i', n: [1, 1] },
      { a: 'a', b: 'g1', n: [1, 1] }, { a: 'c', b: 'g2', n: [1, 1] }, { a: 'g', b: 'g3', n: [1, 1] }, { a: 'i', b: 'g4', n: [1, 1] }, { a: 'b', b: 'g5', n: [1, 1] }, { a: 'h', b: 'g6', n: [1, 1] },
    ],
    traffic: 60, peds: 46, weights: W.narrow, style: 'old', trees: 0.08,
    palette: { walls: [0xc98a5a, 0xb35c44, 0xd8b277, 0x8d9f8a, 0x9c7356, 0xcfa58a], ground: 0x857860, foot: 0xa39278, tree: 0x4f7a3c },
    landmark: [{ kind: 'fort', at: [-55, -45], label: 'লাল কেল্লা' }],
    events: { animal: 4, loadshed: 4, nightmarket: 3, blockage: 2, rain: 2, school: 1, ambulance: 2 }, start: [14, 16],
  },
  {
    id: 'mirpurroad', bn: 'মিরপুর রোড', en: 'Mirpur Road', difficulty: 2,
    blurbBn: 'সোজা রাস্তা, সিগন্যালের পর সিগন্যাল', blurbEn: 'A straight run of signal after signal',
    nodes: { a: [-20, -135], b: [0, 0], c: [12, 130], d: [115, -115], e: [125, -5], gn: [-45, -270], gs: [5, 270], g1: [-165, -155], g2: [-150, 145], g3: [240, 5], g4: [170, -215] },
    roads: [
      { a: 'gn', b: 'a', n: [3, 3], med: true }, { a: 'a', b: 'b', n: [3, 3], med: true, gate: 0.5 }, { a: 'b', b: 'c', n: [3, 3], med: true, gate: 0.5 }, { a: 'c', b: 'gs', n: [3, 3], med: true },
      { a: 'a', b: 'g1', n: [2, 2] }, { a: 'c', b: 'g2', n: [2, 2] }, { a: 'a', b: 'd', n: [1, 1] }, { a: 'd', b: 'e', n: [1, 1] }, { a: 'b', b: 'e', n: [2, 2] }, { a: 'e', b: 'g3', n: [2, 2] }, { a: 'd', b: 'g4', n: [1, 1] },
    ],
    traffic: 64, peds: 32, weights: { ...W.mixed, bus: 14, coach: 4 }, style: 'highrise', trees: 0.4,
    palette: { walls: [0xd3c7b0, 0xb9654c, 0xaebdc6, 0xe2d2a4, 0x8c9da5], ground: 0x8e8a6c, foot: 0xb5a993, tree: 0x427c3c },
    bridges: [[-8, -70]],
    landmark: [{ kind: 'clock', at: [46, 52], label: 'আসাদ চত্বর' }],
    events: { ambulance: 5, busrace: 3, signalfail: 3, rush: 3, construction: 2, rain: 2 }, start: [20, 18],
  },
];
export const mapById = (id: string) => MAPS.find((m) => m.id === id) ?? MAPS[0];
