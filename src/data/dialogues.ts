import type { VSpec } from './vehicles';
import type { Vehicle } from '../game/types';
import { bit } from '../../shared/rules';
import { draw, hasCat, type VoiceLine } from './voices';

type D = VSpec['dialogue'];
/** Original driver lines, grouped by vehicle, offence and situation. Bangla first, English for the language switch. */
export const EXCUSES: Record<D, [string, string][]> = {
  moto: [
    ['স্যার, বাসা তো এই সামনেই!', 'Sir, my house is right there!'], ['হেলমেট আছে স্যার, বাসায় রাখছি!', 'I do own a helmet, sir. It lives at home!'], ['স্যার, আজকেই প্রথম বের হইছি!', 'First day out, sir!'], ['তিনজনই তো চিকন স্যার!', 'But all three of us are thin, sir!'],
    ['হেলমেট পরলে চুল নষ্ট হয় স্যার!', 'A helmet ruins the hair, sir!'], ['স্যার, বাইক বন্ধুর, দোষও বন্ধুর!', "It's my friend's bike, so it's my friend's fault!"], ['একটু তাড়া ছিল স্যার, পরীক্ষা আছে!', 'Slight hurry sir, I have an exam!'], ['ভাই, আমি তো ভিডিও বানাইতেছিলাম!', 'Bro, I was just making a video!'], ['স্যার, বাইকটা নিজে নিজে জোরে চলে!', 'The bike speeds up by itself, sir!'], ['হেলমেটটা ব্যাগে আছে, ব্যাগটা বাসায়!', 'The helmet is in my bag. The bag is at home!'],
  ],
  bus: [
    ['স্যার, দুইটা প্যাসেঞ্জার নামাইতেছিলাম!', 'Just dropping off two passengers, sir!'], ['ওই বাসটারে আগে ধরেন!', 'Catch that other bus first!'], ['স্যার, মালিকের সাথে কথা বলেন!', 'Talk to the owner, sir!'], ['ব্রেক তো ধরছিলাম স্যার!', 'I did press the brake, sir!'],
    ['ওস্তাদ, হেলপার নতুন, বুঝে নাই!', "Boss, the helper is new, he didn't know!"], ['সিট খালি স্যার, উঠেন নামায় দিমু!', 'Seats available sir, hop in, I will drop you!'], ['গেটলক সার্ভিস স্যার, গেটটা শুধু লক হয় না!', "It's a gate-lock service, sir. The gate just won't lock!"], ['স্যার, পিছনের গাড়ি ধাক্কা দিয়া আগাইছে!', 'The one behind pushed me forward, sir!'], ['ফিটনেস আছে স্যার, আমার নিজের!', 'There is fitness, sir. Mine, personally!'], ['এইটা স্টপেজ না? কাল তো ছিল!', "This isn't a stop? It was yesterday!"],
  ],
  cng: [
    ['মিটারে গেলে পোষায় না স্যার!', "The meter doesn't pay, sir!"], ['খালি গাড়ি স্যার, গ্যারেজে যাই!', 'Empty vehicle sir, heading to the garage!'], ['এই রাস্তা দিয়া তো সবাই যায়!', 'But everyone takes this road!'], ['মিটার তো আছে, খালি ঘুমায়!', "There's a meter, it's just asleep!"],
    ['স্যার, গ্যাস নিতে লাইনে তিন ঘণ্টা!', 'Three hours in the gas queue, sir!'], ['যাত্রী কইছে টান দেন, আমি দিছি!', 'The passenger said go fast, so I did!'], ['স্যার, কাগজ আছে, একটু ভিজা!', 'I have papers sir, just a bit wet!'], ['খাঁচার ভিতরে সিগন্যাল দেখা যায় না!', "You can't see signals from inside this cage!"],
  ],
  car: [
    ['আপনি জানেন আমি কে?', 'Do you know who I am?'], ['আমার আঙ্কেলের সাথে একটু কথা বলেন!', 'Have a word with my uncle!'], ['গুগল ম্যাপ এইদিকে দেখাইছে!', 'The map app told me to come this way!'], ['স্যার, ফোনটা শুধু দেখছিলাম!', 'I was only looking at the phone, sir!'],
    ['এই গাড়ির দাম জানেন?', 'Do you know what this car costs?'], ['ড্রাইভার আজকে ছুটিতে, আমি শিখতেছি!', "My driver is off today, I'm learning!"], ['সিটবেল্টে শার্ট কুঁচকায় যায়!', 'The seat belt wrinkles my shirt!'], ['এক মিনিটের জন্য দাঁড়াইছি ভাই!', 'I only stopped for one minute!'], ['মিটিংয়ে দেরি হয়ে যাচ্ছে, প্লিজ!', "I'm late for a meeting, please!"], ['লালটা তো হলুদের মতো লাগছিল!', 'That red looked a lot like yellow!'], ['লাইসেন্সের ছবি আছে, দেখাই?', 'I have a photo of the license, want to see?'],
  ],
  auto: [
    ['মামা, ব্যাটারি শেষ!', 'Mama, the battery is dead!'], ['এইটা তো মোটরগাড়ি না!', "This isn't even a motor vehicle!"], ['ব্রেক ধরলে গাড়ি বন্ধ হয়ে যায়!', 'If I brake, it switches off!'], ['মামা, চার্জ দিতে যাইতেছি!', "I'm going to charge it, mama!"],
    ['লাইসেন্স? অটোর আবার লাইসেন্স!', 'License? For an auto?'], ['ছয়জনই এক পরিবারের মামা!', 'All six are one family, mama!'], ['উল্টা দিকে গেলে চার্জ কম লাগে!', 'The wrong side uses less charge!'], ['মামা, হর্ন বাজাইলে লাইট নিভা যায়!', 'If I honk, the lights go out!'],
  ],
  truck: [
    ['স্যার, মাল নামায়া আসতেছি!', 'Just unloading, sir!'], ['বেশি না স্যার, মাত্র দুই তলা মাল!', 'Not much sir, only two storeys of cargo!'], ['ওস্তাদ ঘুমায়, আমি হেলপার!', "The driver is asleep, I'm the helper!"], ['কাঁচামাল স্যার, পইচা যাইব!', 'Fresh vegetables sir, they will rot!'], ['ব্রেক একটু লেট করে স্যার!', 'The brakes are just a bit late, sir!'], ['রাস্তা চিপা, গাড়ি না স্যার!', 'The road is narrow, not the truck, sir!'], ['স্যার, কাগজ ড্যাশবোর্ডে, ড্যাশবোর্ড নাই!', 'Papers are on the dashboard. There is no dashboard!'],
  ],
  rickshaw: [
    ['মামা, প্যাডেল মারতে মারতে শ্যাষ!', "I'm worn out from pedalling, mama!"], ['আমি তো রিকশা চালাই, রকেট না!', "It's a rickshaw, not a rocket!"], ['মামা, বেল বাজাইছিলাম তো!', 'I did ring the bell, mama!'], ['যাত্রী কইছে শর্টকাট মারতে!', 'The passenger asked for a shortcut!'], ['গরিব মানুষ মামা, একটু দেখেন!', 'I am a poor man, mama, go easy!'], ['এক কাপ চা খাইয়া যাইতেছি!', 'Just had a cup of tea, moving on!'],
  ],
  leguna: [
    ['আর দুইজন হইলেই ছাইড়া দিমু!', 'Two more and we leave!'], ['ঝুইলা যাওয়া তো ব্যায়াম স্যার!', 'Hanging off the back is exercise, sir!'], ['বারো সিটে আঠারোজন, ভালোবাসা!', 'Eighteen people on twelve seats, that is love!'], ['ওস্তাদ, ডাইনে প্লাস্টিক!', 'Boss, plastic on the right!'], ['স্যার, ভাঙতি নাই বইলা দাঁড়াইছি!', 'I stopped because I have no change, sir!'], ['বয়স কম, কিন্তু হাত পাকা স্যার!', 'Young, but skilled hands, sir!'],
  ],
};
const BY_OFFENCE: [number, [string, string][]][] = [
  [bit('REDLIGHT'), [['লাল বাতি? আমি তো চশমা আনি নাই!', "Red light? I forgot my glasses!"], ['সবাই গেছে, আমিও গেছি স্যার!', 'Everyone went, so I went!']]],
  [bit('WRONGWAY'), [['উল্টা রাস্তা না স্যার, শর্টকাট!', 'Not the wrong way sir, a shortcut!'], ['আমি সোজা, রাস্তাই উল্টা!', "I'm straight, the road is reversed!"]]],
  [bit('FOOTPATH'), [['ফুটপাত তো খালি ছিল স্যার!', 'The footpath was empty, sir!'], ['রাস্তায় জ্যাম, তাই হাঁটতেছিলাম বাইকে!', 'Jam on the road, so I was walking... on a bike!']]],
  [bit('UTURN'), [['বউ ফোন দিছে, ঘুরতেই হইল!', 'My wife called, I had to turn!'], ['ঘুরার জায়গা দেখলে মন মানে না!', 'I see a gap, I cannot resist!']]],
  [bit('PARKING'), [['দুই মিনিটের কাজ স্যার, দুই ঘণ্টা আগে!', 'Two-minute errand, sir. Two hours ago!'], ['পার্কিং কই? দেখায়া দেন!', 'Where is the parking? Show me!']]],
  [bit('NOPLATE'), [['নাম্বারপ্লেট ধুইতে দিছি স্যার!', 'The number plate is in the wash, sir!'], ['নাম্বার মুখস্থ আছে, লাগবে?', 'I know the number by heart, want it?']]],
  [bit('OVERLOAD'), [['মাল না স্যার, ভালোবাসার বোঝা!', 'Not cargo sir, a burden of love!']]],
  [bit('PHONE'), [['স্যার, আম্মার ফোন ছিল!', 'It was my mother calling, sir!'], ['ফোন না, আয়না দেখতেছিলাম!', 'Not a phone, I was checking the mirror!']]],
  [bit('AMBULANCE'), [['সাইরেন শুনি নাই, গান চলতেছিল!', "Didn't hear the siren, music was on!"]]],
  [bit('SPEEDING'), [['স্পিড না স্যার, পেছনের বাতাস!', 'Not speeding sir, tailwind!']]],
];
export const LINES: Record<string, [string, string][]> = {
  innocent: [['স্যার, আমার সব কাগজ ঠিক!', 'Sir, all my papers are fine!'], ['মামলা কিসের স্যার?', 'A case for what, sir?'], ['ক্যামেরা আছে কিন্তু!', 'There are cameras, you know!'], ['একবার ভালো করে দেখেন!', 'Please look carefully once!'], ['আমি তো নিয়ম মাইনা চলি!', 'I always follow the rules!'], ['দেখেন স্যার, সব ফাইল করা!', 'See sir, everything is filed!'], ['হেলমেট, সিটবেল্ট, দোয়া, সব আছে!', 'Helmet, seat belt, prayers, all there!']],
  stopping: [['আইচ্ছা স্যার, সাইড করতেছি!', 'Okay sir, pulling over!'], ['আবার কী হইল?', 'What now?'], ['থামতেছি মামা, থামতেছি!', "Stopping, mama, I'm stopping!"], ['আমারেই পাইলেন স্যার?', 'You had to pick me, sir?'], ['সাইড দেন, মামা ডাকে!', 'Make way, mama is calling!']],
  flee: [['ধরতে পারলে ধরেন!', 'Catch me if you can!'], ['আজকে থামলে শ্যাষ!', "If I stop today, I'm done!"], ['সরি মামা, তাড়া আছে!', 'Sorry mama, in a hurry!'], ['টান দে, টান দে!', 'Go, go, go!'], ['পরে আসতেছি স্যার!', "I'll come back later, sir!"]],
  caught: [['ধুর, ধরা খাইলাম!', 'Damn, caught!'], ['স্যার, আপনার বাইক তো রকেট!', 'Sir, your bike is a rocket!'], ['আচ্ছা আচ্ছা, থামছি!', "Alright, alright, I've stopped!"], ['আমি তো রেস ভাবছিলাম!', 'I thought we were racing!']],
  escaped: [['টা টা মামা!', 'Bye bye, mama!'], ['পরের বার চেষ্টা কইরেন!', 'Better luck next time!'], ['চা খান মামা, আমি গেলাম!', "Have some tea mama, I'm off!"]],
  fined: [['এত টাকা! একটু কমান না স্যার!', 'That much! A small discount, sir?'], ['কিস্তিতে দেওয়া যায় স্যার?', 'Can I pay in instalments, sir?'], ['আজকের কামাই শ্যাষ!', "There goes today's income!"], ['বউরে কী কমু এখন?', 'What do I tell my wife?'], ['ঠিক আছে স্যার, দোষ আমার!', 'Fair enough sir, my fault!'], ['কালকে থেকে ভালো হয়ে যামু!', 'From tomorrow I will be good!'], ['রশিদটা সুন্দর কইরা লেখেন!', 'At least write the slip neatly!']],
  fakeAngry: [['এইটা কেমন বিচার স্যার!', 'What kind of justice is this!'], ['আমি তো কিছুই করি নাই!', "I didn't do anything!"], ['ফেসবুকে দিয়া দিমু কিন্তু!', "I'll post this online!"], ['সাংবাদিক ডাকতেছি!', "I'm calling a journalist!"], ['কাগজ ঠিক, তবু মামলা?', 'Papers are fine, still a case?']],
  thanks: [['ধন্যবাদ স্যার, সালাম!', 'Thank you sir!'], ['আপনি ভালো মানুষ স্যার!', 'You are a good man, sir!'], ['এইরকম পুলিশই তো চাই!', 'This is the police we want!']],
  thanksGuilty: [['বাঁইচা গেলাম!', 'Phew, saved!'], ['আপনার চা আমার তরফ থেকে!', 'Your next tea is on me!'], ['স্যার গ্রেট, স্যার জিন্দাবাদ!', 'Long live sir!']],
  leftAlone: [['মামা ভুইলা গেছে, টান দে!', 'Mama forgot us, go!'], ['আমি তাইলে গেলাম!', "I'll be off then!"]],
  docWrong: [['স্যার, তারিখটা আবার একটু দেখেন!', 'Sir, please check the date again!'], ['চশমাটা মুইছা দেখেন স্যার!', 'Wipe your glasses and look, sir!'], ['ওইটা তো ঠিকই আছে!', 'But that one is fine!']],
  bumped: [['ওই মামা, আস্তে!', 'Hey mama, easy!'], ['পুলিশই ধাক্কা দিল!', 'The police hit me!'], ['রং উঠায় দিলেন তো!', 'You scratched my paint!'], ['মামলা এবার আপনার নামে!', 'This case is on you!']],
  pedJump: [['ও মা গো!', 'Oh my!'], ['ভাই, চোখ কই!', 'Bro, where are your eyes!'], ['বাপরে!', 'Whoa!']],
  phoneDefied: [['বড় ভাইরে মুখের উপর না!', 'Said no to big brother!'], ['এই মামা তো ভয় পায় না!', 'This mama fears nobody!']],
  horn: [['সরেন মামা, সরেন!', 'Move, mama, move!'], ['রাস্তার মাঝখানে কী?', 'Why the middle of the road?']],
};
export const LIVE_COMMENTS: [string, string][] = [
  ['ভাই লাইভটা শেয়ার করেন!', 'Share this live, bro!'], ['ক্যামেরা একটু সামনে নেন!', 'Move the camera closer!'], ['আজকে ধরা খাইছে!', 'Someone got caught today!'], ['এই পুলিশ ভাইরে স্যালুট!', 'Salute to this officer!'], ['কমেন্টে এলাকার নাম বলেন!', 'Drop your area in the comments!'], ['ভাই ভিডিও ক্লিয়ার না!', "The video isn't clear!"], ['মামা চা খাইছেন?', 'Had your tea, mama?'], ['পেছনের বাসটা ধরেন!', 'Get the bus behind you!'],
  ['আমার বাসার সামনে এইটা!', "That's in front of my house!"], ['মামার গোঁফটা দেখছেন?', 'Did you see that moustache?'], ['কে কে অফিস থেকে দেখতেছেন?', "Who's watching from the office?"], ['সিঙ্গারার দোকানটা কই?', 'Where is that singara shop?'], ['লাইভ চলুক, ডাটা যাক!', 'Keep it live, data be damned!'], ['এই জ্যামে আমিও আছি!', "I'm in this jam too!"], ['মামলা দেন মামা, মামলা!', 'Give a case, mama!'],
];
export const PHONE_LINES: [string, string][] = [
  ['হ্যালো, গাড়িটা একটু ছেড়ে দেন তো।', 'Hello, just let that car go.'], ['ভাই, ওইটা আমার ছোট ভাইয়ের গাড়ি।', "That's my little brother's car."], ['চিনেন তো আমারে? এলাকার বড় ভাই!', 'You know me, right? Big brother of the area!'], ['মামলা-টামলা দিয়েন না, চা পাঠায় দিমু।', "No cases please, I'll send tea."], ['গাড়িতে জরুরি মিষ্টি আছে, ছাইড়া দেন।', 'There are urgent sweets in that car, let it go.'],
];
export const NEWS_HEADLINES: [string, string][] = [
  ['ভুয়া মামলা দিতে গিয়ে ক্যামেরায় ধরা!', 'Caught on camera writing a fake case!'], ['চা-নাস্তার হিসাব তদন্তাধীন!', 'Tea-and-snacks account under investigation!'], ['সাংবাদিকের ক্যামেরায় ট্রাফিক মামার কীর্তি!', "Traffic mama's deed, live on our camera!"], ['ভুয়া মামলার সময় হাতেনাতে ধরা!', 'Caught red-handed with a fake case!'],
  ['ক্যামেরা দেখেই চায়ের কাপ উধাও!', 'Tea cup vanishes at the sight of a camera!'], ['ডিউটি শেষ হওয়ার আগেই তদন্ত শুরু!', 'Inquiry opens before the shift even ends!'], ['চা-নাস্তা করতে গিয়ে চাকরি ঝুঁকিতে!', 'A snack too far: job at risk!'], ['কাগজ ঠিক, মামলা ভুল!', 'Papers right, case wrong!'],
];
export const TICKER: [string, string][] = [
  ['সিঙ্গারার দাম নিয়ে টেবিল বৈঠক চলছে', 'Emergency table talks on singara prices'], ['জ্যামে আটকে বিয়ের বর, কনে হেঁটে হাজির', 'Groom stuck in jam, bride arrives on foot'], ['মামার বাঁশি উদ্ধার, পাওয়া গেছে পকেটেই', "Mama's whistle found, in his own pocket"], ['আবহাওয়া: গরম, সাথে হর্নের সম্ভাবনা', 'Weather: hot, with a chance of horns'], ['রিকশা বনাম বাস: ফলাফল ড্র', 'Rickshaw vs bus ends in a draw'],
];

const recent: string[] = [];
const pickFresh = (pool: [string, string][]): [string, string] => {
  const fresh = pool.filter((l) => !recent.includes(l[0])), src = fresh.length ? fresh : pool, l = src[Math.floor(Math.random() * src.length)];
  recent.push(l[0]); if (recent.length > 40) recent.shift();
  return l;
};
/** Pick a line that fits the vehicle, its offence and the moment, avoiding recent repeats. */
export interface Spoken { text: [string, string]; clip: VoiceLine | null }
export function lineFor(v: Vehicle | null, cat: string): Spoken | null {
  // recorded lines first; the older text-only pool still turns up for variety
  if (hasCat(cat) && (!LINES[cat] && cat !== 'excuse' || Math.random() < 0.68)) { const l = draw(cat); if (l) return { text: [l.bn, l.en], clip: l }; }
  const x = written(v, cat); return x && { text: x, clip: null };
}
function written(v: Vehicle | null, cat: string): [string, string] | null {
  if (cat === 'excuse' && v) {
    const special = BY_OFFENCE.filter(([m]) => v.off & m).flatMap(([, l]) => l);
    return pickFresh(special.length && Math.random() < 0.5 ? special : EXCUSES[v.spec.dialogue]);
  }
  const l = LINES[cat];
  return l ? pickFresh(l) : null;
}
export const DRIVER_LINE_COUNT = Object.values(EXCUSES).reduce((n, l) => n + l.length, 0) + BY_OFFENCE.reduce((n, [, l]) => n + l.length, 0) + Object.values(LINES).reduce((n, l) => n + l.length, 0);
