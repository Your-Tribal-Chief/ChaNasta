import { startSession } from '../../server/handlers.js';
import { getRedis } from '../../server/redis.js';
export const POST = (req: Request) => startSession(req, getRedis());
