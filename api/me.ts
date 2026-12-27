import { me } from '../server/handlers.js';
import { getRedis } from '../server/redis.js';
export const GET = (req: Request) => me(req, getRedis());
export const POST = (req: Request) => me(req, getRedis());
