import './ui/styles.css';
import { Game } from './game/Game';
import { t, setLang } from './data/localization';

const boot = document.getElementById('boot')!;
try {
  const g = new Game(document.getElementById('view') as HTMLCanvasElement);
  // Automated tests get a handle; production builds contain no debug hook at all.
  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') (window as unknown as { __cn: Game }).__cn = g;
  if (import.meta.env.MODE === 'e2e') void import('../tests/helpers/bot').then((m) => ((window as unknown as { __Bot: unknown }).__Bot = m.Bot));
  if (import.meta.env.MODE === 'e2e') void import('../tests/helpers/survivalBot').then((m) => ((window as unknown as { __SBot: unknown }).__SBot = m.SurvivalBot));
  void g.boot().then(() => { boot.classList.add('gone'); setTimeout(() => boot.remove(), 500); });
} catch (e) { console.error(e); setLang('bn'); boot.textContent = t('noGl'); boot.style.cssText += 'padding:24px;text-align:center;font-size:19px'; }

if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => {
  void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((r) => { const check = () => void r.update().catch(() => {}); if (navigator.serviceWorker.controller) check(); setInterval(check, 30 * 60_000); }).catch(() => { /* the game works without it */ });
});
