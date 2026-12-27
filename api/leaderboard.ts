import { leaderboard } from '../server/handlers.js';
import { getRedis } from '../server/redis.js';
export const GET = (req: Request) => leaderboard(req, getRedis());
