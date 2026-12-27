import { RANKS } from '../../shared/rules';
import type { World } from '../game/World';
import type { Profile } from '../storage/PlayerProfile';

export interface Achievement { id: string; n: [string, string]; d: [string, string]; icon: string; test: (w: World, p: Profile) => boolean }
/** a full timed duty, or two minutes of survival */
const clean = (w: World) => w.over === 'duty' || (!!w.sv && !!w.over && w.tick >= 120 * 60);
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'firstCase', icon: 'stamp', n: ['প্রথম মামলা', 'First case'], d: ['একটা সঠিক মামলা দেন', 'Issue one correct case'], test: (w) => w.stats.legit > 0 },
  { id: 'firstChase', icon: 'bike', n: ['প্রথম ধাওয়া', 'First chase'], d: ['একটা পালানো গাড়ি ধরেন', 'Catch one runaway'], test: (w) => w.engine.chasesWon > 0 },
  { id: 'firstBoss', icon: 'crown', n: ['বড় মাছ', 'Big fish'], d: ['একটা বিশেষ গাড়িকে মামলা দেন', 'Book a special vehicle'], test: (w) => w.stats.bosses.length > 0 },
  { id: 'streak10', icon: 'fire', n: ['দশে দশ', 'Ten in a row'], d: ['১০ মামলার স্ট্রিক', '10-case streak'], test: (w) => w.engine.maxStreak >= 10 },
  { id: 'streak25', icon: 'fire', n: ['মামলার তুফান', 'Case typhoon'], d: ['২৫ মামলার স্ট্রিক', '25-case streak'], test: (w) => w.engine.maxStreak >= 25 },
  { id: 'perfect', icon: 'star', n: ['নিখুঁত ডিউটি', 'Perfect duty'], d: ['১০+ মামলা, কোনো ভুয়া, দুর্ঘটনা বা ফসকানো ধাওয়া ছাড়া', '10+ cases with no fakes, crashes or lost chases'], test: (w) => clean(w) && w.stats.legit >= 10 && !w.stats.fakes && !w.stats.crashes && w.engine.chases === w.engine.chasesWon },
  { id: 'honest', icon: 'heart', n: ['সৎ মামা', 'Honest mama'], d: ['ভুয়া মামলা ছাড়া ডিউটি শেষ', 'Finish a duty with zero fake cases'], test: (w) => clean(w) && !w.stats.fakes && w.stats.legit >= 3 },
  { id: 'rescue', icon: 'ambulance', n: ['জীবন আগে', 'Life first'], d: ['একটা অ্যাম্বুলেন্স পার করেন', 'Get an ambulance through'], test: (w) => w.missions.won > 0 },
  { id: 'nightOwl', icon: 'moon', n: ['রাতজাগা', 'Night owl'], d: ['একটা রাতের শিফট শেষ করেন', 'Complete a night shift'], test: (w) => clean(w) && w.shift === 'night' },
  { id: 'allMaps', icon: 'map', n: ['ঢাকা ঘোরা শেষ', 'Seen all of Dhaka'], d: ['১২টা ম্যাপেই ডিউটি শেষ করেন', 'Finish a duty on all 12 maps'], test: (_w, p) => p.maps.length >= 12 },
  { id: 'million', icon: 'money', n: ['মিলিয়ন মামা', 'Million mama'], d: ['এক ডিউটিতে ৳১০,০০,০০০', '৳10,00,000 in one duty'], test: (w) => clean(w) && w.engine.score >= 1_000_000 },
  { id: 'thiefCatcher', icon: 'lock', n: ['চোর ধরা মামা', 'Thief catcher'], d: ['এক রানে ৫ চোর গ্রেফতার', 'Arrest 5 criminals in one run'], test: (w) => !!w.sv && w.sv.engine.arrests >= 5 },
  { id: 'survivor', icon: 'clock', n: ['পাঁচ মিনিটের বাঘ', 'Five-minute tiger'], d: ['টিকে থাকেন ৫ মিনিট', 'Survive five minutes'], test: (w) => !!w.sv && !!w.over && w.tick >= 300 * 60 },
  { id: 'napper', icon: 'moon', n: ['ঘুমের অভিনেতা', 'Method sleeper'], d: ['ভিআইপি দেখে ঘুমের ভান করেন', 'Pretend to sleep for a VIP'], test: (w) => !!w.sv && w.sv.stats.sleeps > 0 },
  { id: 'slippery', icon: 'run', n: ['পিছলা মামা', 'Slippery mama'], d: ['রাগী জনতাকে ফাঁকি দেন', 'Shake off an angry crowd'], test: (w) => !!w.sv && w.sv.stats.crowdEscapes > 0 },
];

export type Slot = 'bike' | 'cap' | 'glasses' | 'coat' | 'whistle' | 'cup' | 'book' | 'cheer' | 'badge';
export interface Item { slot: Slot; id: string; n: [string, string]; rank?: number; ach?: string; c: string }
export const SLOT_TEXT: Record<Slot, [string, string]> = { bike: ['বাইক', 'Bike'], cap: ['টুপি ও হেলমেট', 'Hats & helmets'], glasses: ['চশমা', 'Glasses'], coat: ['রেইনকোট', 'Raincoat'], whistle: ['বাঁশি', 'Whistle'], cup: ['চায়ের কাপ', 'Tea cup'], book: ['মামলার বই', 'Ticket book'], cheer: ['উদযাপন', 'Celebration'], badge: ['ব্যাজ', 'Badge'] };
export const ITEMS: Item[] = [
  { slot: 'bike', id: 'classic', n: ['সরকারি সাদা', 'Issue white'], c: '#f4f6f8' }, { slot: 'bike', id: 'rickshaw', n: ['রিকশা আর্ট', 'Rickshaw art'], rank: 1, c: '#d43a4e' }, { slot: 'bike', id: 'tea', n: ['চা রং', 'Tea brown'], rank: 3, c: '#a65324' }, { slot: 'bike', id: 'night', n: ['রাতের বাঘ', 'Night tiger'], ach: 'nightOwl', c: '#14181f' }, { slot: 'bike', id: 'gold', n: ['সোনার হরিণ', 'Golden deer'], rank: 6, c: '#e0b83a' },
  { slot: 'cap', id: 'navy', n: ['নীল টুপি', 'Navy cap'], c: '#10213a' }, { slot: 'cap', id: 'white', n: ['সাদা টুপি', 'White cap'], rank: 1, c: '#f4f4f0' }, { slot: 'cap', id: 'helmet', n: ['হেলমেট', 'Helmet'], ach: 'firstChase', c: '#2a6ab0' }, { slot: 'cap', id: 'gamcha', n: ['গামছা', 'Gamcha'], rank: 2, c: '#ef3340' }, { slot: 'cap', id: 'topi', n: ['সাদা টুপি (গোল)', 'Round topi'], ach: 'honest', c: '#ffffff' }, { slot: 'cap', id: 'crown', n: ['মহারাজের মুকুট', "Maharaja's crown"], rank: 8, c: '#ffd23f' },
  { slot: 'glasses', id: 'none', n: ['খালি চোখ', 'None'], c: '#a06a46' }, { slot: 'glasses', id: 'black', n: ['কালো চশমা', 'Black shades'], ach: 'firstCase', c: '#101216' }, { slot: 'glasses', id: 'gold', n: ['সোনালি ফ্রেম', 'Gold rims'], rank: 4, c: '#d9b84a' }, { slot: 'glasses', id: 'pink', n: ['গোলাপি চশমা', 'Pink shades'], ach: 'streak10', c: '#d6176c' },
  { slot: 'coat', id: 'none', n: ['শুধু ইউনিফর্ম', 'Uniform only'], c: '#9db8cc' }, { slot: 'coat', id: 'rain', n: ['হলুদ রেইনকোট', 'Yellow raincoat'], rank: 1, c: '#f2c21a' },
  { slot: 'whistle', id: 'classic', n: ['লোহার বাঁশি', 'Steel whistle'], c: '#c9ced3' }, { slot: 'whistle', id: 'fair', n: ['মেলার বাঁশি', 'Fairground whistle'], rank: 1, c: '#ff8ab0' }, { slot: 'whistle', id: 'bird', n: ['পাখির ডাক', 'Bird call'], ach: 'rescue', c: '#12b76a' },
  { slot: 'cup', id: 'white', n: ['সাদা কাপ', 'White cup'], c: '#ffffff' }, { slot: 'cup', id: 'clay', n: ['মাটির ভাঁড়', 'Clay cup'], rank: 2, c: '#b5623e' }, { slot: 'cup', id: 'glass', n: ['টং দোকানের গ্লাস', 'Tea-stall glass'], rank: 3, c: '#d8eef0' }, { slot: 'cup', id: 'gold', n: ['সোনার কাপ', 'Golden cup'], ach: 'million', c: '#ffd23f' },
  { slot: 'book', id: 'yellow', n: ['হলুদ বই', 'Yellow book'], c: '#ffd23f' }, { slot: 'book', id: 'red', n: ['লাল বই', 'Red book'], rank: 2, c: '#ef3340' }, { slot: 'book', id: 'green', n: ['সবুজ বই', 'Green book'], ach: 'perfect', c: '#12b76a' },
  { slot: 'cheer', id: 'confetti', n: ['রঙিন কাগজ', 'Confetti'], c: '#ef3340' }, { slot: 'cheer', id: 'money', n: ['টাকার বৃষ্টি', 'Money rain'], ach: 'firstBoss', c: '#12b76a' },
  { slot: 'badge', id: 'cup', n: ['চায়ের কাপ', 'Tea cup'], c: '#a65324' }, { slot: 'badge', id: 'whistle', n: ['বাঁশি', 'Whistle'], rank: 1, c: '#2a6ab0' }, { slot: 'badge', id: 'fire', n: ['আগুন', 'Fire'], ach: 'streak10', c: '#ef3340' }, { slot: 'badge', id: 'crown', n: ['মুকুট', 'Crown'], rank: 7, c: '#ffd23f' }, { slot: 'badge', id: 'map', n: ['ঢাকাইয়া', 'Dhakaiya'], ach: 'allMaps', c: '#12b76a' },
];
export const rankOf = (life: number) => { let r = 0; for (let i = 0; i < RANKS.length; i++) if (life >= RANKS[i]) r = i; return r; };
export const unlocked = (it: Item, p: Profile) => (it.rank === undefined || rankOf(p.lifetime) >= it.rank) && (it.ach === undefined || p.achievements.includes(it.ach));
