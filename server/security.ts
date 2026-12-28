import { createHash } from 'node:crypto';

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', ...headers } });
export const fail = (status: number, error: string, headers: Record<string, string> = {}) => json({ error }, status, headers);
export const isSecure = (req: Request) => (req.headers.get('x-forwarded-proto') ?? new URL(req.url).protocol.replace(':', '')).startsWith('https');

/** State-changing requests must come from our own page. */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? new URL(req.url).host;
  try { return new URL(origin).host === host; } catch { return false; }
}
/** Room for a very long survival ledger; an ordinary run is a few kilobytes. */
const MAX_BODY = 400_000;
export async function readJson(req: Request): Promise<unknown | undefined> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY || !(req.headers.get('content-type') ?? '').includes('application/json')) return undefined;
  try { const t = await req.text(); return t.length > MAX_BODY ? undefined : (JSON.parse(t) as unknown); } catch { return undefined; }
}
/** Rate-limit bucket for an address. Only a truncated, day-salted hash is ever stored. */
export function ipKey(req: Request, day: string) {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
  return createHash('sha256').update(`${day}|${ip}`).digest('base64url').slice(0, 16);
}
