/** Asia/Dhaka is UTC+06:00 all year (no daylight saving), so plain arithmetic is exact. */
const OFFSET = 6 * 3600_000;
const DAY = 86_400_000;
const iso = (dayIndex: number) => new Date(dayIndex * DAY).toISOString().slice(0, 10);
export const dhakaDayIndex = (ms: number) => Math.floor((ms + OFFSET) / DAY);
/** Local calendar date in Dhaka, YYYY-MM-DD. */
export const dhakaDate = (ms: number) => iso(dhakaDayIndex(ms));
/** Date of the Friday 00:00 (Dhaka) that opened the current week. 1970-01-01 was a Thursday. */
export const dhakaWeek = (ms: number) => { const d = dhakaDayIndex(ms); return iso(d - ((d + 6) % 7)); };
export const nextDhakaMidnight = (ms: number) => (dhakaDayIndex(ms) + 1) * DAY - OFFSET;
export const nextDhakaFriday = (ms: number) => { const d = dhakaDayIndex(ms); return (d - ((d + 6) % 7) + 7) * DAY - OFFSET; };
