import { createHash, randomBytes } from 'node:crypto';

const COOKIE = 'cn_id', YEAR = 400 * 86400;
export interface Identity { pid: string; token: string; fresh: boolean }
/**
 * The HttpOnly cookie holds a random 256-bit bearer secret. The internal player id is its hash,
 * so knowing an id (or a display name) never lets anyone act as that player, and no device
 * characteristics are involved.
 */
export const pidOf = (token: string) => createHash('sha256').update(`cn1:${token}`).digest('base64url').slice(0, 22);
export function readIdentity(req: Request): Identity | null {
  const m = /(?:^|;\s*)cn_id=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.get('cookie') ?? '');
  return m ? { token: m[1], pid: pidOf(m[1]), fresh: false } : null;
}
export function newIdentity(): Identity { const token = randomBytes(32).toString('base64url'); return { token, pid: pidOf(token), fresh: true }; }
export const identityCookie = (id: Identity, secure: boolean) => `${COOKIE}=${id.token}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
export const randomId = () => randomBytes(16).toString('base64url');
export const randomSeed = () => randomBytes(4).readUInt32BE(0);
