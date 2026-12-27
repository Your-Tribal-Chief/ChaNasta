import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Serves api/*.ts during `npm run dev`, exactly as Vercel will. */
const devApi = (): Plugin => ({
  name: 'dev-api', configureServer(s) {
    s.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`), route = { '/api/leaderboard': 'leaderboard', '/api/score': 'score', '/api/me': 'me', '/api/challenge': 'challenge', '/api/session/start': 'session/start' }[url.pathname];
      if (!route) return next();
      try {
        const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
        const mod = (await s.ssrLoadModule(`/api/${route}.ts`)) as Record<string, (r: Request) => Promise<Response>>, f = mod[req.method ?? 'GET'];
        const out = f ? await f(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body: req.method === 'GET' ? undefined : Buffer.concat(chunks) })) : new Response(null, { status: 405 });
        res.statusCode = out.status; out.headers.forEach((v, k) => res.setHeader(k, v)); res.end(Buffer.from(await out.arrayBuffer()));
      } catch (e) { next(e); }
    });
  },
});
/** Writes the service worker with the exact file list of this build, so every deployment gets its own cache. */
let outDir = 'dist';
const pwa = (): Plugin => ({
  // recordings are fetched when first spoken and kept in their own cache, so installing the game stays light
  name: 'pwa', apply: 'build', configResolved(c) { outDir = c.build.outDir; }, closeBundle() {
    const root = join(process.cwd(), outDir), files: string[] = [], walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f !== 'sw.js' && !f.endsWith('.map') && !f.endsWith('.mp3')) files.push(`/${relative(root, p).replaceAll('\\', '/')}`); } }; walk(root);
    const hash = createHash('sha256'); for (const f of files.sort()) hash.update(f).update(readFileSync(join(root, f)));
    writeFileSync(join(root, 'sw.js'), readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files.filter((f) => f !== '/index.html'))));
  },
});
export default defineConfig({ plugins: [devApi(), pwa()], build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 } });
