/**
 * Test-only bridge: speaks Upstash's REST protocol on one side and drives a real redis-server on the
 * other, so the production client, commands and Lua scripts run unmodified against real Redis.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { connect } from 'node:net';

function client(port) {
  const s = connect(port, '127.0.0.1'), wait = []; let buf = Buffer.alloc(0);
  const line = (o) => { const i = buf.indexOf('\r\n', o); return i < 0 ? null : [buf.toString('utf8', o, i), i + 2]; };
  const parse = (o) => {
    const l = line(o); if (!l) return null; const [t, n] = l, k = t[0], v = t.slice(1);
    if (k === '+') return [v, n]; if (k === '-') return [new Error(v), n]; if (k === ':') return [Number(v), n];
    if (k === '$') { const len = Number(v); if (len < 0) return [null, n]; if (buf.length < n + len + 2) return null; return [buf.toString('utf8', n, n + len), n + len + 2]; }
    if (k === '*') { const c = Number(v); if (c < 0) return [null, n]; const a = []; let p = n; for (let i = 0; i < c; i++) { const r = parse(p); if (!r) return null; a.push(r[0]); p = r[1]; } return [a, p]; }
    throw new Error('resp');
  };
  s.on('data', (d) => { buf = Buffer.concat([buf, d]); for (;;) { const r = buf.length ? parse(0) : null; if (!r) break; buf = buf.subarray(r[1]); wait.shift()(r[0]); } });
  return { cmd: (a) => new Promise((ok) => { wait.push(ok); s.write(`*${a.length}\r\n${a.map((x) => `$${Buffer.byteLength(String(x))}\r\n${x}\r\n`).join('')}`); }), end: () => s.destroy(), ready: new Promise((ok, no) => { s.once('connect', ok); s.once('error', no); }) };
}
export async function startRedis({ redisPort = 6399, httpPort = 6398, token = 'test-token' } = {}) {
  const proc = spawn('redis-server', ['--port', String(redisPort), '--save', '', '--appendonly', 'no', '--bind', '127.0.0.1'], { stdio: 'ignore' });
  let c; for (let i = 0; i < 50; i++) { try { c = client(redisPort); await c.ready; break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const state = { down: false, commands: 0 };
  const srv = createServer(async (req, res) => {
    const ch = []; for await (const x of req) ch.push(x); const send = (code, b) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (state.down) return send(500, { error: 'ERR max daily request limit exceeded' }); if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: 'WRONGPASS' });
    const body = JSON.parse(Buffer.concat(ch).toString() || '[]'), run = async (a) => { state.commands++; const r = await c.cmd(a); return r instanceof Error ? { error: r.message } : { result: r }; };
    if (req.url === '/pipeline' || req.url === '/multi-exec') return send(200, await Promise.all(body.map(run))); const r = await run(body); send(r.error ? 400 : 200, r);
  });
  await new Promise((r) => srv.listen(httpPort, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${httpPort}`, token, state, cmd: (...a) => c.cmd(a), stop: () => { c.end(); srv.close(); srv.closeAllConnections?.(); proc.kill(); } };
}
if (process.argv[1]?.endsWith('upstash-shim.mjs')) { const r = await startRedis({ redisPort: 6397, httpPort: 6396 }); console.log(r.url); }
