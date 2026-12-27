/** Serves dist/ plus the API routes locally, the way Vercel does. Usage: npm run build && npm run preview */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { tsImport } from 'tsx/esm/api';

const PORT = Number(process.env.PORT ?? 4173), root = join(process.cwd(), process.env.DIST ?? 'dist'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const routes = {}; for (const [p, f] of [['/api/leaderboard', 'leaderboard'], ['/api/score', 'score'], ['/api/me', 'me'], ['/api/challenge', 'challenge'], ['/api/session/start', 'session/start']]) routes[p] = await tsImport(`../api/${f}.ts`, import.meta.url);
createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`), mod = routes[url.pathname];
  try {
    if (mod) { const chunks = []; for await (const c of req) chunks.push(c); const f = mod[req.method], out = f ? await f(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'GET' ? undefined : Buffer.concat(chunks) })) : new Response(null, { status: 405 }); res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(Buffer.from(await out.arrayBuffer())); return; }
    const p = normalize(url.pathname === '/' ? '/index.html' : url.pathname); if (p.includes('..')) throw new Error('path'); const body = await readFile(join(root, p));
    res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'cache-control': p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }); res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));
