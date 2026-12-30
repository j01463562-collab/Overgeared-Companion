// The Satisfy Record: what the great story has done without the player. One line at the end of a reply, written by the companion itself on the day it
// happens, wherever the player is, and naming who really did it. The line stays in the chat, so the story still knows it when that part of the lorebook
// sleeps. When this chat has changed the event, the story model is asked for the line instead. Pure functions: everything is worked out from the chat.
import { EVENTS, SCENES } from './world-data.js';
import { RECORD } from './story-data.js';
import * as K from './core.js';
import * as W from './world.js';

const norm = K.norm, MARK = 'Satisfy Record', AT_ONCE = 8, ASKS = 3, ASKS_LIVE = 10, FAR = 60000, FAR_N = 40, BACK = 4;
const LINE = /^[ \t>]*(?:\*{1,2}|`)?\[Satisfy Record[ \t]*[|:][ \t]*([^\]\n]+)\](?:\*{1,2}|`)?[ \t]*$/gim, TAIL = /^[ \t]*(?:\*{1,2})?\[(?:LEDGER|VOWS|BONDS)\b/i;
const NR = new Map(EVENTS.map((e, i) => [norm(e[0]), i]));
// A line full of famous names under the newest reply would call every one of them, with all their pages, out of the lorebook, though nobody is there.
// So a new line is veiled: an invisible joint inside each word, which nobody sees and no key matches. One exchange later it's written out plainly.
const JOINT = '\u200c';
export const veil = (s) => s.replace(/(\[Satisfy Record[ \t]*[|:])([^\]\n]*)/g, (_, a, b) => a + b.replace(new RegExp(JOINT, 'g'), '').replace(/The world:|\p{L}{2,}/gu, (w) => (w === 'The world:' ? w : w.length > 5 ? w.replace(/(\p{L}{2})(?=\p{L})/gu, `$1${JOINT}`) : w[0] + JOINT + w.slice(1))));
export const unveil = (s) => String(s ?? '').replace(/\u200c/g, '');
export const veiled = (s) => String(s ?? '').includes(MARK) && String(s).includes(JOINT);
const clean = (s) => String(s ?? '').replace(/[|\]\n[]/g, ' ').replace(/\s+/g, ' ').trim();
/** The record lines of one message. */
export function readRecords(mes) {
  if (!String(mes ?? '').includes(MARK)) return []; const o = [];
  for (const m of unveil(mes).matchAll(LINE)) { const [d, t, x, w] = m[1].split('|').map((s) => s.trim()); if (t && x) o.push({ d, t, x, w: w || '', nr: NR.get(norm(t)) ?? null, raw: m[0] }); }
  return o;
}
export const withoutRecords = (mes) => (String(mes ?? '').includes(MARK) ? String(mes).replace(LINE, '').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '') : mes);
export const lineOf = (i) => { const [x, w] = RECORD[i]; return `[${MARK} | ${W.dateText(EVENTS[i][5])} | ${clean(EVENTS[i][0])} | ${clean(x)}${w ? ` | The world: ${clean(w)}` : ''}]`; };
const HEAD_BRANCH = /^[^\n]*?\bBranch:\s*([^\n]+)/im;

/** What this chat has already changed about an event. '' = nothing: it went as in the books. */
export function touched(i, s) {
  const e = EVENTS[i], who = RECORD[i][2], me = s.me && norm(s.me);
  if (me && who.some((n) => norm(n) === me)) return 'me';
  if (s.heir && who.includes('Grid')) return 'class';
  if (who.some((n) => s.gone.has(norm(n)))) return 'gone';
  if (s.changed && who.concat(e[0]).some((n) => new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(s.changed))) return 'changed';
  return '';
}
/** Was the player with them, or at the place, while it happened? */
function there(i, s) {
  const [, , , , d0, d1] = EVENTS[i], who = new Set(RECORD[i][2].map(norm)), at = SCENES[i]?.[0];
  return s.days.some((h) => h.d >= d0 && h.d <= d1 && (h.cast.some((n) => who.has(n)) || (at && h.spots.has(at))));
}
/** One look at the chat. `day` is today in Satisfy (counted on while the player is outside), `st` and `wd` are what core.js and world.js have read. */
export function readStory(chat, st, wd, day) {
  const C = chat || [], o = { told: new Map(), list: [], due: [], now: null, at: -1, touched: new Map(), s: null }; if (!st?.head) return o;
  let last = C.length - 1; while (last >= 0 && C[last]?.is_system) last--;
  C.forEach((m, i) => { if (!m || m.is_user || i === last) return; for (const r of readRecords(m.mes)) { const k = norm(r.t); if (!o.told.has(k)) { o.told.set(k, i); o.list.push({ ...r, i, hid: !!m.is_system }); } } });
  // a date that has leapt far ahead counts once the next header says so too: one slip of the pen must not tell the end of the world
  let now = day ?? null; const was = st.prev ? W.today(st.prev) : null; if (now != null && was != null && now - was > 60 && !st.head.real && st.head.arc && W.arcOf(W.today(st.head)) !== st.head.arc) now = was;
  o.now = now; const from = o.from = wd?.firstDay; if (now == null || from == null) return o;
  let changed = ''; const lines = [];
  for (let i = C.length - 1, seen = false; i >= 0; i--) { const m = C[i]; if (!m || m.is_user) continue; const t = String(m.mes ?? ''); if (!seen) { const b = t.match(HEAD_BRANCH); if (b) { seen = true; if (/^\s*canon\b/i.test(b[1]) && !/chang/i.test(b[1])) break; changed = b[1]; } } for (const q of t.matchAll(/\[LEDGER[^\n]*/g)) lines.push(q[0]); }
  const s = o.s = { me: st.head.me?.n || st.head.me?.name || (typeof st.head.me === 'string' ? st.head.me : ''), gone: new Set([...(wd.gone?.keys() || [])].map(norm)), changed: changed && [changed, ...lines].join('\n'), heir: false, days: null };
  s.heir = norm(s.me) !== 'grid' && (st.head.classes || []).some((c) => /pagma/i.test(typeof c === 'string' ? c : c?.n || c?.name || ''));
  const m = C[last]; if (!m || m.is_user) o.at = -1; else if (/\[SAVE v\d|^\s*\[OG CATALOG PAGE\]/.test(m.mes ?? '') || !String(m.mes ?? '').trim() || last === 0) o.at = -1; else o.at = last;
  for (let i = 0; i < EVENTS.length; i++) {
    const [t, , , , d0, d1] = EVENTS[i]; if (d0 > now) break; if (d1 > now || (d0 < from && d1 <= from) || o.told.has(norm(t))) continue;
    let why = touched(i, s);
    if (!why) { s.days ??= days(C, d0, from); if (there(i, s)) why = 'there'; }
    o.due.push({ i, why });
  }
  return o;
}
function days(C, d0) {
  const L = []; for (let i = C.length - 1; i >= 0; i--) { const m = C[i]; if (!m || m.is_user || !String(m.mes ?? '').includes('WORLD STATE')) continue; const h = K.readHeader(m.mes); if (!h) continue; const d = W.today(h); if (d == null) continue; if (d < d0) break; if (!h.real) L.push({ d, cast: h.cast.map((c) => norm(c.who?.n || c.name)), spots: W.spots(h) }); }
  return L;
}
/** The newest reply as it should read: every line that's due, once, above the closing lines. The same text comes back when there's nothing to do. */
export function compose(mes, o, w) {
  const text = String(mes ?? ''), have = readRecords(text), off = new Set(w?.recOff || []), mine = [], keep = [];
  const own = new Map(o.due.map((q) => [q.i, q]));
  for (const r of have) {                                                     // what already stands there: the model may have written it, or copied one it has seen
    const k = norm(r.t); if (o.told.has(k) || keep.some((x) => norm(x.t) === k)) continue;
    if (r.nr != null && !own.has(r.nr)) { const e = EVENTS[r.nr]; if (o.now != null && (e[4] > o.now || (o.s && e[5] <= o.now)) && !touched(r.nr, o.s)) continue; }      // not yet, or long before this story began
    if (r.nr != null && own.get(r.nr)?.why === '') continue; keep.push(r);
  }
  for (const q of o.due) if (q.why === '' && !off.has(q.i) && mine.length < AT_ONCE) mine.push(lineOf(q.i));
  if (!have.length && !mine.length) return text;
  const L = [...mine, ...keep.map((r) => r.raw.trim())].map(veil), body = withoutRecords(text).split('\n'); let at = body.length;
  for (let i = body.length - 1; i >= 0; i--) { if (TAIL.test(body[i])) at = i; else if (body[i].trim()) break; }
  if (!L.length) return body.join('\n');
  const a = body.slice(0, at).join('\n').replace(/\s+$/, ''), z = body.slice(at).join('\n');
  return `${a}\n\n${L.join('\n')}${z.trim() ? `\n\n${z}` : ''}`;
}
/** The player has taken a line out by hand: it stays out. */
export function struck(before, after, w) { const now = new Set(readRecords(after).map((r) => norm(r.t))); for (const r of readRecords(before)) if (r.nr != null && !now.has(norm(r.t))) { const L = (w.recOff ??= []); if (!L.includes(r.nr)) L.push(r.nr); } }

const WHY = { me: 'the player plays one of its people', class: "the player holds the class that was Grid's in the books, so Grid never did this with it", gone: 'somebody it needs is dead here', changed: 'the course of this chat has changed', there: 'the player was there' };
/** What the story model needs to know: that these lines are the companion's, which ones it has to write itself, and old ones that matter again. */
export function recordPrompt(o, chat, st, w, turn) {
  if (o.now == null) return ''; const L = [], ask = (w.recAsk ??= {}), off = new Set(w.recOff || []);
  const q = o.due.find((x) => x.why && !off.has(x.i) && ((ask[x.i]?.n || 0) < (x.why === 'there' || x.why === 'me' ? ASKS_LIVE : ASKS) || ask[x.i]?.t === turn));
  if (q) {
    const a = (ask[q.i] ??= { n: 0, t: null }); if (a.t !== turn) { a.t = turn; a.n++; }
    L.push(`WRITE ONE NOW, because ${WHY[q.why]}. Last thing in this reply, above any [LEDGER], [VOWS] and [BONDS]:\n[${MARK} | ${W.dateText(EVENTS[q.i][5])} | ${clean(EVENTS[q.i][0])} | what truly came of it in THIS chat, one sentence, naming who really did it | The world: what people know of it]\nIn the books: ${RECORD[q.i][0]} Go by what this chat has made true; if it couldn't happen, say what came instead.${q.why === 'there' || q.why === 'me' ? " If it's still being played out, leave the line out until it's over." : ''}`);
  }
  if (o.list.length || o.due.length || q) L.unshift(`[${MARK} | …] lines are the system's word to the player alone: true, final, and remembered. No character knows them, or the name in them, unless news or a witness could have brought it.${q ? '' : " They're added by themselves; don't print any."}`);
  if (o.at >= 0 || chat?.at?.(-1)?.is_user) { const m = [...(chat || [])].reverse().find((x) => x && !x.is_user && !x.is_system), N = readRecords(m?.mes); if (N.length) L.push(`JUST NOW, under the last reply: ${N.map((r) => `${r.t}: ${r.x}${r.w ? ` (${r.w})` : ''}`).join(' ')} It happened far off, unless the scene is there: go on with the player's own scene.`); }
  const old = recall(o, chat, st); if (old.length) L.push(`LONG AGO, AND IT MATTERS AGAIN (facts; the same secrecy): ${old.map((r) => `${r.d}, ${r.x}${r.w ? ` (${r.w})` : ''}`).join(' ')}`);
  return L.length ? `[OG-RECORD: ${L.join('\n')}\nNever print this note.]` : '';
}
const low = (x) => String(x ?? '').toLowerCase().replace(/['’]s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();      // plain words, with the gaps between them
const WORDS = (s) => new Set((String(s).match(/[\p{L}][\p{L}'’-]{3,}/gu) || []).map((x) => low(x)));
let HOW = null;   // how many records a name stands in: the rarer, the more it says
const rare = (n) => { if (!HOW) { HOW = new Map(); for (const r of RECORD) for (const x of r[2]) HOW.set(low(x), (HOW.get(low(x)) || 0) + 1); } return 1 / Math.sqrt(HOW.get(n) || 1); };
/** Old lines the story can't see any more, or that lie before this story began, when the player or the scene brings their people or their name up again. */
export function recall(o, chat, st) {
  const C = chat || []; let n = 0, len = 0, edge = C.length; for (let i = C.length - 1; i >= 0; i--) { if (!C[i] || C[i].is_system) continue; n++; len += String(C[i].mes ?? '').length; if (n > FAR_N || len > FAR) break; edge = i; }
  const said = [...C].reverse().find((m) => m?.is_user && !m.is_system)?.mes || ''; if (!said || !st?.head) return [];
  const say = ` ${low(said)} `, words = WORDS(said), cast = new Set((st.head.cast || []).map((c) => low(c.who?.n || c.name))), pool = o.list.filter((r) => r.hid || r.i < edge);
  if (o.s) for (let i = W.era(st.head) === 'W' ? EVENTS.findIndex((e) => e[1] === 51) : 0; i < EVENTS.length && EVENTS[i][5] <= (o.from ?? Infinity) && EVENTS[i][5] <= o.now; i++) if (!o.told.has(norm(EVENTS[i][0])) && !o.due.some((q) => q.i === i) && !touched(i, o.s)) pool.push({ d: W.dateText(EVENTS[i][5]), t: EVENTS[i][0], x: RECORD[i][0], w: RECORD[i][1] && `the world: ${RECORD[i][1]}`, nr: i, i: -1 });
  const asks = /\b(?:what happened|remember|recall|back then|whatever happened|who (?:killed|beat|did|was|saved|made|defeated|won)|how did|since when|did you hear|tell me about|heard (?:of|about))\b/i.test(said);
  const S = pool.map((r) => {
    const who = r.nr != null ? RECORD[r.nr][2] : [], t = ` ${low(r.t)} `; let v = say.includes(t) && t.trim().length > 4 ? 2 : 0, hit = 0;
    for (const p of who) { const k = low(p); if (say.includes(` ${k} `)) { v += 1.2 * rare(k); hit++; } else if (cast.has(k)) v += 0.35 * rare(k); }
    if (r.nr == null) for (const x of WORDS(r.x)) if (words.has(x) && /^[\p{Lu}]/u.test(r.x.match(new RegExp(`\\b${x}`, 'iu'))?.[0] || '')) { v += 0.8; hit++; }
    const place = r.nr != null && SCENES[r.nr]?.[0]; if (place && say.includes(` ${low(place)} `)) v += 0.3;
    if (hit) { const all = WORDS(r.x); for (const x of words) if (x.length > 4 && all.has(x) && !who.some((p) => low(p).includes(x))) v += 0.25; if (asks) v += 0.35; }
    return { r, v };
  }).filter((x) => x.v >= 0.75).sort((a, b) => b.v - a.v || (b.r.nr ?? 0) - (a.r.nr ?? 0)).slice(0, BACK);
  return S.map((x) => x.r).sort((a, b) => (a.nr ?? 999) - (b.nr ?? 999));
}
