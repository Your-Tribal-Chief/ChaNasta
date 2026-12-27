import { bnDigits, clockText, dateText, getLang, money, num, t } from '../data/localization';
import type { Summary } from './Report';
import type { RunSummary } from './SurvivalReport';
import { logo } from './dom';

const W = 1080, H = 1350;
/** Renders the 1080×1350 score card entirely on this device. */
export async function shareCard(s: Summary, url: string): Promise<Blob> {
  await Promise.all(['800 40px "Baloo Da 2"', '700 30px "Hind Siliguri"', '500 30px "Hind Siliguri"'].map((f) => document.fonts.load(f, 'মামলা ০১২ Abc')));
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  const D = "'Baloo Da 2','Hind Siliguri',sans-serif", B = "'Hind Siliguri','Baloo Da 2',sans-serif", navy = '#10213a';
  // rickshaw-panel frame
  g.fillStyle = s.dq ? '#3a0a14' : '#c21f35'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 27; i++) for (const y of [26, H - 26]) { g.fillStyle = ['#ffd23f', '#12b76a', '#fff2d5'][i % 3]; g.beginPath(); g.arc(20 + i * 40, y, 13, 0, 7); g.fill(); }
  for (let i = 1; i < 33; i++) for (const x of [26, W - 26]) { g.fillStyle = ['#ffd23f', '#12b76a', '#fff2d5'][i % 3]; g.beginPath(); g.arc(x, 26 + i * 40.6, 13, 0, 7); g.fill(); }
  g.fillStyle = '#fff2d5'; g.fillRect(56, 56, W - 112, H - 112); g.strokeStyle = navy; g.lineWidth = 8; g.strokeRect(56, 56, W - 112, H - 112);
  const text = (x: string, px: number, py: number, size: number, col = navy, font = D, weight = 800, max = W - 200) => { let z = size; do g.font = `${weight} ${z}px ${font}`; while (g.measureText(x).width > max && (z -= 2) > 14); g.fillStyle = col; g.fillText(x, px, py); };
  // wordmark: the same vector logo as the menu, with the title drawn in the page's own font
  const sv = logo(); sv.querySelectorAll('text').forEach((e) => e.remove()); sv.querySelectorAll('.lg-steam path').forEach((p) => { p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#a65324'); p.setAttribute('stroke-width', '9'); }); sv.setAttribute('width', '600'); sv.setAttribute('height', '230');
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(sv))}`; try { await img.decode(); g.drawImage(img, 240, 78, 600, 230); } catch { /* the lettering below still identifies the game */ }
  g.textAlign = 'center'; g.lineJoin = 'round'; g.font = `800 142px ${D}`; for (const [dx, dy, st, lw] of [[5, 13, navy, 28], [0, 0, navy, 24], [0, 0, '#ef3340', 10]] as const) { g.strokeStyle = st; g.lineWidth = lw; g.strokeText('চা-নাস্তা', 484 + dx, 236 + dy); } g.fillStyle = '#ffd23f'; g.fillText('চা-নাস্তা', 484, 236);
  text(t('tagline'), W / 2, 350, 40, '#a65324');
  g.fillStyle = navy; g.fillRect(100, 384, W - 200, 78); text(s.name, W / 2, 440, 50, '#fff');
  text(`${s.map}, ${dateText()}`, W / 2, 506, 31, '#5a4632', B, 700);
  text(t('rFine'), W / 2, 580, 40); text(money(s.score), W / 2, 708, 138, s.dq ? '#8a7a68' : '#ef3340');
  if (!s.dq) { g.save(); g.translate(W / 2, 790); g.rotate(-0.035); g.font = `800 48px ${D}`; const w = Math.min(780, g.measureText(s.title).width + 70); g.strokeStyle = '#0c7a47'; g.lineWidth = 7; g.strokeRect(-w / 2, -48, w, 74); text(s.title, 0, 7, 48, '#0c7a47', D, 800, 720); g.restore(); }
  const f: [string, string][] = [['rCases', num(s.cases)], ['rStreak', num(s.streak)], ['rChase', num(s.chases)], ['rBoss', num(s.bosses)], ['rTea', num(s.tea)], ['rSing', num(s.singara)], ['rAmb', num(s.amb)], ['rFake', num(s.fakes)]];
  f.forEach(([k, v], i) => { const x = 104 + (i % 2) * 446, y = 858 + Math.floor(i / 2) * 82; g.fillStyle = i % 4 === 0 || i % 4 === 3 ? '#ffe39a' : '#fff'; g.fillRect(x, y, 426, 68); g.strokeStyle = navy; g.lineWidth = 4; g.strokeRect(x, y, 426, 68); g.textAlign = 'left'; text(t(k), x + 18, y + 45, 31, navy, B, 700, 280); g.textAlign = 'right'; text(v, x + 406, y + 48, 42, '#c21f35'); g.textAlign = 'center'; });
  text(url.replace(/^https?:\/\//, ''), W / 2, 1246, 38, '#1c4fae', B, 700);
  if (s.dq) { g.save(); g.translate(W / 2, 660); g.rotate(-0.2); g.globalAlpha = 0.94; g.fillStyle = '#ef3340'; g.fillRect(-440, -86, 880, 172); g.strokeStyle = '#fff'; g.lineWidth = 9; g.strokeRect(-424, -70, 848, 140); text(getLang() === 'bn' ? 'ডিউটি বাতিল!' : 'DISQUALIFIED', 0, 34, 108, '#fff'); g.restore(); }
  void bnDigits; return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('png'))), 'image/png'));
}

// ---------------------------------------------------------------- survival season: the front page
export type CardSize = 'post' | 'square' | 'story';
const SIZES: Record<CardSize, [number, number]> = { post: [1080, 1350], square: [1080, 1080], story: [1080, 1920] };
/** The fictional newspaper's front page, set in the game's own fonts and drawn entirely on this device. */
export async function newsCard(s: RunSummary, url: string, size: CardSize): Promise<Blob> {
  await Promise.all(['800 40px "Baloo Da 2"', '700 30px "Hind Siliguri"', '500 30px "Hind Siliguri"'].map((f) => document.fonts.load(f, 'মামলা ০১২ Abc')));
  const [CW, CH] = SIZES[size], c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d')!, D = "'Baloo Da 2','Hind Siliguri',sans-serif", B = "'Hind Siliguri','Baloo Da 2',sans-serif", ink = '#1a1713', red = '#c8102e', m = 48;
  g.fillStyle = '#f3ead6'; g.fillRect(0, 0, CW, CH); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,70,40,${Math.random() * 0.05})`; g.fillRect(Math.random() * CW, Math.random() * CH, 1 + Math.random() * 3, 1 + Math.random() * 2); } // newsprint
  const font = (z: number, f = D, w = 800) => (g.font = `${w} ${z}px ${f}`), line = (x: string, px: number, py: number, z: number, o: { c?: string; f?: string; w?: number; max?: number; al?: CanvasTextAlign } = {}) => { let q = z; do font(q, o.f, o.w); while (g.measureText(x).width > (o.max ?? CW - m * 2) && (q -= 2) > 16); g.fillStyle = o.c ?? ink; g.textAlign = o.al ?? 'center'; g.fillText(x, px, py); return q; };
  const wrapText = (x: string, z: number, max: number, rows: number, f = D, w = 800) => { let q = z; for (;;) { font(q, f, w); const out: string[] = []; let cur = ''; for (const word of x.split(' ')) { const n = cur ? `${cur} ${word}` : word; if (g.measureText(n).width > max && cur) { out.push(cur); cur = word; } else cur = n; } out.push(cur); if ((out.length <= rows && out.every((r) => g.measureText(r).width <= max)) || q < 26) return { q, out }; q -= 4; } };
  const rule = (y: number, h2 = 4) => { g.fillStyle = ink; g.fillRect(m, y, CW - m * 2, h2); };
  // masthead
  line(t('paper'), CW / 2, 122, 104, { c: red }); rule(146, 6); line(dateText(), m, 184, 26, { f: B, w: 700, al: 'left', max: 330 }); line(t('paperSub'), CW / 2, 184, 25, { f: B, w: 500, max: 380 }); line(s.map, CW - m, 184, 26, { f: B, w: 700, al: 'right', max: 300 }); rule(200);
  // headline
  const hl = wrapText(s.headline, size === 'square' ? 78 : 92, CW - m * 2, 2); let y = 206; for (const r of hl.out) { y += hl.q * 1.1; line(r, CW / 2, y, hl.q); } y += 26;
  // the picture: the actual frame from the run
  const foot = size === 'square' ? 372 : size === 'post' ? 566 : 740, ph = CH - foot - y, img = new Image(); let ok = false; if (s.photo) { img.src = s.photo; try { await img.decode(); ok = img.width > 0; } catch { /* the page still works without it */ } }
  g.save(); g.beginPath(); g.rect(m, y, CW - m * 2, ph); g.clip(); g.fillStyle = '#2a3a52'; g.fillRect(m, y, CW - m * 2, ph); if (ok) { const k = Math.max((CW - m * 2) / img.width, ph / img.height), iw = img.width * k, ih = img.height * k; g.drawImage(img, CW / 2 - iw / 2, y - Math.max(0, ih - ph) * (ih > iw ? 0.3 : 0.5), iw, ih); } g.restore(); g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(m, y, CW - m * 2, ph);
  g.save(); g.translate(CW - m - 22, y + 34); g.textAlign = 'right'; font(26, B, 700); const chan = `${s.channel}`; const cw = g.measureText(chan).width + 26; g.fillStyle = red; g.fillRect(-cw, -26, cw, 40); g.fillStyle = '#fff'; g.fillText(chan, -13, 4); g.restore(); // credit, not a watermark
  y += ph + 34; line(s.reason, m, y, 27, { f: B, w: 500, al: 'left' }); y += 16; rule(y, 3);
  // the numbers
  const big = size === 'square' ? 112 : 138; y += big * 0.98; line(money(s.score), m, y, big, { c: red, al: 'left', max: 620 }); g.save(); g.translate(CW - m - 160, y - big * 0.42); g.rotate(-0.07); const st = wrapText(s.title, 42, 270, 2); const bh = st.out.length * st.q * 1.12 + 34; g.strokeStyle = '#0c7a47'; g.lineWidth = 6; g.strokeRect(-154, -bh / 2, 308, bh); st.out.forEach((r, i) => line(r, 0, -bh / 2 + 17 + st.q * 0.86 + i * st.q * 1.12, st.q, { c: '#0c7a47', max: 280 })); g.restore();
  y += 44; line(`${s.name}  |  ${t('svAlive')} ${clockText(s.secs)}`, m, y, 36, { al: 'left', max: CW - m * 2 }); y += 20; rule(y, 3); y += 14;
  const f: [string, string][] = [['rGov', money(s.gov)], ['rBank', money(s.bank)], ['rHonest', num(s.legit)], ['rBribes', num(s.bribes + s.fakes)], ['rArrest', num(s.arrests)], ['rTeaN', num(s.tea)]], cols = size === 'square' ? 3 : 3, show = size === 'square' ? 3 : 6, cwid = (CW - m * 2) / cols;
  if (size !== 'square') f.slice(0, show).forEach(([k, v], i) => { const x = m + (i % cols) * cwid, yy = y + Math.floor(i / cols) * 84; if (i % cols) { g.fillStyle = 'rgba(26,23,19,.3)'; g.fillRect(x - 1, yy + 6, 2, 68); } line(t(k), x + (i % cols ? 18 : 0), yy + 30, 25, { f: B, w: 500, al: 'left', max: cwid - 30, c: '#5a4632' }); line(v, x + (i % cols ? 18 : 0), yy + 70, 40, { al: 'left', max: cwid - 30 }); });
  // foot: the game's own wordmark and where to play
  const fy = CH - 40; g.fillStyle = ink; g.fillRect(0, CH - 92, CW, 92); g.textAlign = 'left'; g.lineJoin = 'round'; font(58); g.strokeStyle = red; g.lineWidth = 9; g.strokeText('চা-নাস্তা', m, fy + 8); g.fillStyle = '#ffd23f'; g.fillText('চা-নাস্তা', m, fy + 8); line(url.replace(/^https?:\/\//, ''), CW - m, fy + 4, 34, { f: B, w: 700, al: 'right', c: '#fff', max: 640 });
  if (size === 'story') line(t('chGoal', money(s.score)), CW / 2, CH - 134, 54, { c: '#1c4fae' });
  return new Promise((done, no) => c.toBlob((b) => (b ? done(b) : no(new Error('png'))), 'image/png'));
}
