import * as THREE from 'three';
import { BILLBOARDS, BUSES, CHANNELS, MISC, SHOPS } from '../data/signs';
import { MAPS } from '../data/maps';
import { plateNumber } from '../systems/DocumentSystem';
import { bnDigits } from '../data/localization';

/** One 2048² sheet of 256×64 cells holds every sign in the city, so all geometry can share a single material. */
export const COLS = 8, ROWS = 32;
const CW = 256, CH = 64;
export const CELL = { white: 0, shop: 8, bus: 40, channel: 48, misc: 56, landmark: 80, plate: 96, board: 160 } as const;
/** UV of the centre of the plain white cell, used by everything without a sign. */
export const WHITE_UV: [number, number] = [0.5 / COLS, 1 - 0.5 / ROWS];
export function cellUV(cell: number, cw = 1, ch = 1): [u0: number, v0: number, u1: number, v1: number] {
  const c = cell % COLS, r = Math.floor(cell / COLS), px = 0.5 / 2048;
  return [c / COLS + px, 1 - (r + ch) / ROWS + px, (c + cw) / COLS - px, 1 - r / ROWS - px];
}
export const cellShift = (from: number, to: number): [number, number] => [(to % COLS - (from % COLS)) / COLS, (Math.floor(from / COLS) - Math.floor(to / COLS)) / ROWS];
export const boardCell = (i: number) => CELL.board + (i % 4) * 2 + Math.floor((i % 8) / 4) * COLS * 4;

let tex: THREE.CanvasTexture | null = null;
export function atlas(): THREE.CanvasTexture {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 2048;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 2048, 2048);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = (t: string, x: number, y: number, w: number, size: number, weight = 700) => {
    let s = size;
    do g.font = `${weight} ${s}px 'Baloo Da 2','Hind Siliguri',sans-serif`; while (g.measureText(t).width > w && (s -= 2) > 10);
    g.fillText(t, x, y);
  };
  const sign = (i: number, [t, bg, fg]: [string, string, string], border = true) => {
    const x = (i % COLS) * CW, y = Math.floor(i / COLS) * CH;
    g.fillStyle = bg; g.fillRect(x, y, CW, CH);
    if (border) { g.strokeStyle = fg; g.globalAlpha = 0.65; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, CW - 10, CH - 10); g.globalAlpha = 1; }
    g.fillStyle = fg; fit(t, x + CW / 2, y + CH / 2 + 4, CW - 28, 42);
  };
  SHOPS.forEach((s, i) => sign(CELL.shop + i, s));
  BUSES.forEach((s, i) => sign(CELL.bus + i, s, false));
  CHANNELS.forEach((s, i) => sign(CELL.channel + i, s, false));
  MISC.forEach((s, i) => sign(CELL.misc + i, s, i !== 2));
  MAPS.forEach((m, i) => sign(CELL.landmark + i, [m.landmark[0].label, i % 2 ? '#7b0f1b' : '#10213a', '#ffffff']));
  for (let i = 0; i < 64; i++) {
    const n = CELL.plate + i, x = (n % COLS) * CW, y = Math.floor(n / COLS) * CH, com = i % 3 === 0;
    g.fillStyle = com ? '#0d7a43' : '#f7f7f2'; g.fillRect(x, y, CW, CH);
    g.strokeStyle = com ? '#fff' : '#222'; g.lineWidth = 4; g.strokeRect(x + 4, y + 4, CW - 8, CH - 8);
    g.fillStyle = com ? '#fff' : '#111'; fit(`ঢাকা ${bnDigits(plateNumber(i))}`, x + CW / 2, y + CH / 2 + 4, CW - 22, 40);
  }
  BILLBOARDS.forEach((b, i) => {
    const n = boardCell(i), x = (n % COLS) * CW, y = Math.floor(n / COLS) * CH, W = 512, H = 256;
    g.fillStyle = b.bg; g.fillRect(x, y, W, H);
    g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip();
    g.globalAlpha = 0.28; g.strokeStyle = b.ac; g.lineWidth = 16;
    for (let k = 1; k < 8; k++) { g.beginPath(); g.arc(x + W, y + H, k * 58, 0, 7); g.stroke(); }
    g.globalAlpha = 1; g.restore();
    g.fillStyle = b.ac; g.fillRect(x + 28, y + 164, W - 56, 6);
    g.fillStyle = b.fg; fit(b.t, x + W / 2, y + 100, W - 50, 74, 800); fit(b.s, x + W / 2, y + 208, W - 60, 40, 500);
  });
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
