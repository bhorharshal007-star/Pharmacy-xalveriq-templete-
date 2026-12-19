export const TZ = 'Asia/Kolkata';

export function formatDateTime(iso: string | null | undefined, lang: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });
}
export function formatDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: TZ, dateStyle: 'medium' });
}
export function rupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '—';
  return (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** Converts a rupee string typed by the owner into integer paise (exact; no floating point). */
export function toPaise(v: string): number | null | 'invalid' {
  const s = v.replace(/[₹,\s]/g, '');
  if (!s) return null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return 'invalid';
  return parseInt(m[1], 10) * 100 + parseInt((m[2] ?? '0').padEnd(2, '0'), 10);
}
export const AVAILABILITIES = ['in_stock', 'low_stock', 'out_of_stock', 'unknown'] as const;
export type Availability = (typeof AVAILABILITIES)[number];

type HoursRow = { days: string; open: string; close: string; note?: string };
function nowParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hm = `${parts.find((p) => p.type === 'hour')?.value}:${parts.find((p) => p.type === 'minute')?.value}`;
  return { wd, hm };
}
const ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL: Record<string, string> = { monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat', sunday: 'Sun' };

/** Today's hours row (Asia/Kolkata), matched from simple owner-entered day text such as "Monday – Saturday". */
export function todayHours<T extends HoursRow>(hours: T[], now = new Date()): T | null {
  return matchingHours(hours,now)[0] ?? null;
}
function matchingHours<T extends HoursRow>(hours:T[], now:Date):T[] {
  const today = ORDER.indexOf(nowParts(now).wd);
  const date = new Date(now.getTime()+19800000).toISOString().slice(0,10);
  const exceptions = hours.filter(h=>h.days === date);
  if (exceptions.length) return exceptions;
  return hours.filter(h=>{
    const ds = h.days.toLowerCase().match(/monday|tuesday|wednesday|thursday|friday|saturday|sunday|daily|every day/g);
    if (!ds) return false;
    if (ds.includes('daily') || ds.includes('every day')) return true;
    const idx = ds.map(d => ORDER.indexOf(FULL[d]));
    if (idx.length !== 2 || !/–|-|to/i.test(h.days)) return idx.includes(today);
    return (today-idx[0]+7)%7 <= (idx[1]-idx[0]+7)%7;
  });
}
export function openNow(hours:HoursRow[], now=new Date()): boolean | null {
  if (!hours.length) return null;
  const { hm } = nowParts(now);
  const today = matchingHours(hours,now);
  if (today.some(h=>h.open === h.close)) return false;
  return today.some(h=>hm >= h.open && (h.close < h.open || hm < h.close)) ||
    matchingHours(hours,new Date(now.getTime()-86400000)).some(h=>h.close<h.open && hm<h.close);
}

const HI_DAYS: Record<string, string> = {
  monday: 'सोमवार', tuesday: 'मंगलवार', wednesday: 'बुधवार', thursday: 'गुरुवार', friday: 'शुक्रवार', saturday: 'शनिवार', sunday: 'रविवार',
  mon: 'सोम', tue: 'मंगल', wed: 'बुध', thu: 'गुरु', fri: 'शुक्र', sat: 'शनि', sun: 'रवि',
  daily: 'रोज़', 'every day': 'हर दिन',
};
/** Display-only: translates English weekday words in owner-entered hours text when the site is in Hindi. */
export function localiseDays(text: string, lang: string): string {
  if (lang !== 'hi') return text;
  return text.replace(/\b(every day|daily|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/gi, (m) => HI_DAYS[m.toLowerCase()] ?? m);
}
