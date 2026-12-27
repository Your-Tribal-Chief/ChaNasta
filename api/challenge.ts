import { challenge } from '../server/handlers.js';
import { getRedis } from '../server/redis.js';
export const GET = (req: Request) => challenge(req, getRedis());
export const POST = (req: Request) => challenge(req, getRedis());
