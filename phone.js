// The phone outside: Satisfy goes on without the player, and tells them so.
// What the whole world saw comes as a push message as soon as its day is reached, whether they're at a till, asleep, or haven't logged in for a month.
// Pure functions: the feed follows from the date alone; which message has already been printed is kept by turn, so a swipe or a deleted reply takes it back.
import { PHONE } from './world-data.js';
import { today, dateText, arcOf, ratio, feastAt } from './world.js';
import * as K from './core.js';

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, couple: 2, few: 3, several: 5, half: 0.5 };
const UNIT = { night: 1, day: 1, week: 7, fortnight: 14, month: 30, year: 365 }, N = `(\\d+|half an?|(?:an? )?(?:${Object.keys(WORDS).join('|')}))(?: of)?[ -]+(?:more |whole |full |real |long |entire )*(${Object.keys(UNIT).join('|')})s?`;
const LATER = new RegExp(`\\b${N}\\b(?=,? (?:later|pass(?:es|ed)?\\b|go(?:es)? by|went by|on\\b))`, 'i'), SKIP = new RegExp(`\\b(?:skip|jump|fast[- ]forward|time ?skip|wait|let)\\b[^.!?\\n]{0,40}?\\b${N}\\b`, 'i'), AFTER = new RegExp(`(?:^|[.!?\\n]\\s*)after (?:about )?${N}\\b`, 'i');
const STAY = new RegExp(`\\b(?:don'?t|do not|won'?t|not|stop|without|quit|take|need|work|works|stay|rest|spend|keep|study|live|train|leave|away|off|break|avoid)\\b[^.!?\\n]{0,60}?\\b(?:for|over)? ?(?:the next |another |at least |about |around )?${N}\\b`, 'i');
const PAST = /\b(?:ago|have been|has been|had been|for the (?:last|past)|the (?:last|past)|used to|since)\b/i, WANT = /\b(?:want|would like|plan|think about|thinking about|maybe|could|should|if)\b/i;
/** "Two weeks later", "I don't touch the game for a month": how many days of the real world the player lets go by. 0: none. */
export function skipDays(text) {
  const s = String(text ?? '').replace(/[’‘]/g, "'").replace(/["“][^"”\n]*["”]/g, ' '); if (!s.trim()) return 0;
  for (const [re, soft] of [[LATER], [SKIP], [AFTER], [STAY, 1]]) {
    const m = s.match(re); if (!m) continue; const i = s.search(re), from = Math.max(s.lastIndexOf('.', i), s.lastIndexOf('\n', i), -1) + 1, line = s.slice(from).split(/[.!?\n]/)[0] || ''; if (PAST.test(line) || (soft && WANT.test(line))) continue;
    const w = m[1].toLowerCase().replace(/^an? (?=\w)/, '').replace(/^half.*/, 'half'), n = w in WORDS ? WORDS[w] : Number(w); if (Number.isFinite(n)) return Math.min(1100, Math.round(n * UNIT[m[2].toLowerCase()]));
  }
  return 0;
}
export const LOGOUT = /\b(?:log(?:s|ged|ging)? (?:out|off)|(?:take|pull|lift)s? (?:off )?(?:the |my )?(?:helmet|headset)|(?:climb|get|step|crawl)s? out of (?:the |my )?capsule|(?:stop|quit) playing|(?:don'?t|won'?t|not) (?:play|log in|touch (?:the game|satisfy)))\b/i;
export const LOGIN = /\b(?:log(?:s|ged|ging)? (?:back )?(?:in|on)(?:to)?|(?:get|go|dive|lie|climb|step|sink)s? (?:back |down )?(?:in|into|in to) (?:the |my )?(?:capsule|game|satisfy)|(?:enter|start|put on|connect to) (?:the |my )?(?:capsule|game|satisfy|helmet)|back (?:in|into|to) (?:satisfy|the game))\b/i;
/** So many real days, counted in Satisfy's: four to one, then three, then eight. */
export function ahead(day, real) { let n = day; for (let left = real; left > 0; left--) n += ratio(n) * Math.min(1, left); return Math.floor(n); }

const WEIGHT = { 'World message': 3, Breaking: 3, 'Every channel': 3, Everyone: 3, 'Satisfy News': 2, 'OG Post': 0, Rumour: 0, Shop: 0, Advertisement: 0 }, heavy = (p) => WEIGHT[p[2]] ?? 1;
/** Everything the phone has said between two days, newest first. Headlines about the one the player is, or about people this story has already buried, stay out of the list. */
export function feed(from, now, { me = null, gone = null } = {}) {
  if (now == null) return []; const no = [me?.n, ...(gone ? gone.keys() : [])].filter(Boolean).map((n) => n.toLowerCase().split(' ')[0]).filter((n) => n.length > 2);
  const L = []; for (let i = 0; i < PHONE.length; i++) { const p = PHONE[i]; if (p[0] > now) break; if (p[0] < from) continue; const t = p[3].toLowerCase(); if (no.length && no.some((n) => new RegExp(`\\b${n.replace(/[^\p{L}\p{N}]/gu, '.')}\\b`).test(t))) continue; L.push({ i, d: p[0], ch: p[1], s: p[2], t: p[3], m: p[4] }); }
  return L.reverse();
}
const line = (p) => `[Phone, ${p[2]}: ${p[3]}]${p[4] ? ` (${p[4].replace(/\.$/, '')})` : ''}`;
/** What the phone does in this turn, or null. text: the player's message. drift: so many days of Satisfy the header's date has fallen behind the clock on the wall. */
export function phoneTurn(st, x, w, { text = '', drift = 0, bills = null } = {}) {
  const h = st.head, day = today(h), t = x.turns; if (!h || day == null || K.eraOf(h.arc) === 'R') return null;
  const s = String(text).replace(/[’‘]/g, "'"), leaving = !h.real && LOGOUT.test(s), into = h.real && LOGIN.test(s) && !/\b(?:don'?t|won'?t|not|never|before i|without) (?:\w+ )?(?:log|get|go|dive)/i.test(s); if (!h.real && !leaving) return null;
  const from = w.from ?? day, behind = Math.floor(drift), here = day + behind, skip = into && !LATER.test(s) ? 0 : skipDays(s), now = skip ? ahead(here, skip) : here, since = x.lastIn ?? from;
  const open = (k) => w.told[k] == null || w.told[k] === t, New = []; let seen = null;
  for (let i = 0; i < PHONE.length; i++) {
    const p = PHONE[i]; if (p[0] > now) break; if (p[0] < from || !open(`p${i}`)) continue; w.told[`p${i}`] = t;
    if (p[0] >= since) New.push(p); else if (p[0] > since - 14) seen = p;                                   // it happened while they were still inside: only the last of it, as somebody else's news
  }
  if (!New.length && seen && !into) New.push(seen);
  const arc = `OG-${String(arcOf(now)).padStart(2, '0')}`, r = ratio(now), when = `${dateText(now)}, arc ${arc}`;
  if (into) {
    const away = now - (x.lastIn ?? now), all = PHONE.filter((p) => p[0] > (x.lastIn ?? now) && p[0] <= now), top = [...all].sort((a, b) => heavy(b) - heavy(a) || b[0] - a[0]).slice(0, 4).sort((a, b) => a[0] - b[0]); if (away < 3) return null;
    return { d: now, n: 0, scan: `[OG-PHONE: back in after ${away} days away, ${Math.max(1, Math.round(away / r))} outside. In Satisfy it's ${when}; the header follows. Show it by what has changed here. Never print this line.]`, note: `[OG-NEWS, silent, while they were away: ${top.length ? top.map((p) => p[3].replace(/[.!?]$/, '')).join(' · ') : 'nothing the whole world has heard of; seasons, prices, people'}. Never print this line.]` };
  }
  const f = !New.length && now - Math.max(since, day) < 12 ? [...Array(Math.max(1, Math.min(12, now - day + 1)))].map((_, i) => [now - i, feastAt(now - i, arcOf(now - i))]).find(([d, y]) => y && open(`pf${d}`)) : null; if (f) { w.told[`pf${f[0]}`] = t; New.push([f[0], 0, 'Trending', `${f[1][2]} in Satisfy. Every second picture is ${f[1][6]}`, 'whoever is logged in is dancing; whoever isn\'t scrolls']); }
  const jump = now - day > 20, max = jump ? 5 : 3, pick = [...New].sort((a, b) => heavy(b) - heavy(a) || b[0] - a[0]).slice(0, max).sort((a, b) => b[0] - a[0]), more = New.length - pick.length;
  if (!pick.length && !skip && behind < 1) return null;
  const L = [];
  L.push(skip ? `${skip === 1 ? 'One real day goes' : `${skip} real days go`} by, that's ${now - here} in there: Satisfy's date becomes ${when}; write it into the header, with Arc and Source${skip >= 7 && bills ? `. ${bills(Math.floor(skip / 7))}` : ''}` : behind >= 1 ? `the header's date has fallen behind the clock on the wall: in Satisfy it's ${when} by now; write it so` : `in Satisfy it's ${when}`);
  if (pick.length) L.push(`${leaving ? 'The phone has been waiting beside the capsule' : 'The phone buzzes'}, with ${pick.length} new line${pick.length > 1 ? 's' : ''}`);
  const note = pick.length ? `[OG-NEWS, for the phone in this reply: print ${pick.length > 1 ? `these ${pick.length} lines, newest on top,` : 'this line,'} each alone on its line, without what stands in round brackets (that's what people make of it, for the scene). It happened without the player; reword what this branch has changed. Then one person reacts, and the scene goes on.]\n${pick.map(line).join('\n')}${more > 0 ? `\n(and under them: ${more} more)` : ''}` : '';
  return { d: now, n: pick.length, scan: `[OG-PHONE: ${L.join('. ')}. Never print this line.]`, note };
}
