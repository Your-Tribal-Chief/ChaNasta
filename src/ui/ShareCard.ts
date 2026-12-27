import { bnDigits, dateText, getLang, money, num, t } from '../data/localization';
import type { Summary } from './Report';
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
