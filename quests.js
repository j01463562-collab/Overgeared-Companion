// The quest log: every quest window, every "Quests" line and every answer in the chat, turned into one list that keeps itself.
// A quest comes in when its window opens, stands in the list while it runs, counts its time down on the world's own clock, and leaves when it's cleared, failed, declined or out of time.
// Pure functions like core.js: everything is worked out from the chat, so a swipe or a deleted reply puts the list right by itself.
import * as K from './core.js';
import { ratio, today } from './world.js';

const norm = K.norm, DAY = 1440;
const MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, couple: 2, few: 3, several: 5, half: 0.5 };
const UNIT = { minute: 1, min: 1, hour: 60, hr: 60, h: 60, night: DAY, day: DAY, week: 7 * DAY, fortnight: 14 * DAY, month: 30 * DAY, season: 91 * DAY, year: 365 * DAY };
const HOURS = { dawn: 6, sunrise: 6, daybreak: 6, morning: 8, noon: 12, midday: 12, afternoon: 15, dusk: 19, sunset: 19, sundown: 19, nightfall: 20, evening: 19, tonight: 24, midnight: 24, night: 24 };

/** Where the world's clock stands, in minutes. The header counts days; its written date is the second witness, because a time skip sometimes moves only one of the two. */
export function clockOf(h, was) {
  if (!h) return was || null;
  const n = Number((String(h.day).match(/\d+/) || [])[0]), hm = String(h.time).match(/(\d{1,2})[:.](\d{2})/), t = hm ? Number(hm[1]) * 60 + Number(hm[2]) : was ? was.t : 0;
  const m = String(h.date).toLowerCase().match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\.? (${MON.join('|')})(?:,? (?:in )?year (\\d+))?`)), date = m ? Date.UTC(2000 + Number(m[3] || (was?.y ?? 1)), MON.indexOf(m[2]), Number(m[1])) / 864e5 : null;
  const day = Number.isFinite(n) ? n : was?.day ?? 1, wd = WEEK.findIndex((x) => String(h.date).toLowerCase().includes(x)); let at;
  if (!was) at = day * DAY + t;
  else { const a = day - was.day, b = date != null && was.date != null ? date - was.date : 0, d = a > 0 ? (date != null && was.date != null && b >= 0 && a > b * 1.5 + 60 ? b : a) : b > 0 && b < 4000 ? b : 0; at = Math.max(was.at, was.at - was.t + d * DAY + t); }        // the clock never runs backwards; a slip of the pen isn't time travel
  return { at, day, t, date: date ?? was?.date ?? null, y: m?.[3] ? Number(m[3]) : was?.y ?? 1, wd: wd >= 0 ? wd : null, ratio: ratio(today(h) ?? 1) };
}
const amount = (s) => { const x = String(s).toLowerCase(); return x in WORDS ? WORDS[x] : Number(x.replace(',', '.')); };
/** "three nights", "2 days and 6 hours", "until dawn", "by Friday", "Day 14", "24 hours outside": how many minutes that is from now. null: no limit, or none a clock could keep. */
export function minutesOf(text, c) {
  const s = String(text ?? '').toLowerCase().replace(/[’‘]/g, "'"); if (!s || !c || /\b(?:no|none|without|unlimited|permanent|never|whenever|open[- ]ended|until (?:it's |it is )?(?:cleared|done|beaten|finished|completed))\b/.test(s)) return null;
  const real = /\b(?:real|outside|earth)\b/.test(s) ? c.ratio || 4 : 1; let sum = 0, hit = false, q;
  if ((q = s.match(/\bday (\d+)\b/)) && Number(q[1]) >= c.day) return (Number(q[1]) - c.day + 1) * DAY - c.t;
  for (const m of s.matchAll(new RegExp(`\\b(\\d+(?:[.,]\\d+)?|half an?|(?:a )?(?:${Object.keys(WORDS).join('|')}))(?: of)?[ -]+(?:more |full |in-game |real |whole |satisfy )*(${Object.keys(UNIT).join('|')})s?\\b`, 'g'))) { const n = amount(m[1].replace(/^a (?=\w)/, '').replace(/^half an?$/, 'half')); if (Number.isFinite(n)) { sum += n * UNIT[m[2]]; hit = true; } }
  if (hit) return Math.round(sum * real);
  if (/^\s*(?:one )?hour\b/.test(s)) return 60 * real;
  if ((q = s.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\.? (?:of )?(${MON.join('|')})`))) && c.date != null) { let d = Date.UTC(2000 + c.y, MON.indexOf(q[2]), Number(q[1])) / 864e5 - c.date; if (d < 0) d += 365; return (d + 1) * DAY - c.t; }
  const word = Object.keys(HOURS).find((w) => new RegExp(`\\b${w}\\b`).test(s)), clock = s.match(/\b(\d{1,2}):(\d{2})\b/), hour = clock ? Number(clock[1]) * 60 + Number(clock[2]) : word ? HOURS[word] * 60 : null;
  const wd = WEEK.findIndex((x) => s.includes(x)); if (wd >= 0 && c.wd != null) return (((wd - c.wd + 7) % 7) || 7) * DAY + (hour ?? DAY) - c.t;
  if (/\btomorrow\b/.test(s)) return DAY + (hour ?? DAY) - c.t; if (/\btoday\b/.test(s) && hour == null) return DAY - c.t;
  if (/\bend of the week\b/.test(s)) return (c.wd == null ? 7 : (7 - c.wd) % 7 || 7) * DAY + DAY - c.t; if (/\bend of the month\b/.test(s)) return 30 * DAY;
  return hour != null ? hour - c.t + (hour <= c.t ? DAY : 0) : null;
}
/** "2 days 4 h", "35 min": the largest two parts of a time. */
export function span(min) {
  const m = Math.max(0, Math.round(min)), P = [[30 * DAY, 'month'], [7 * DAY, 'week'], [DAY, 'day'], [60, 'hour'], [1, 'minute']].filter(([u]) => m >= u), one = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`; if (!P.length) return 'less than a minute';
  const i = m >= 60 * DAY ? 0 : m >= 21 * DAY ? P.findIndex(([, w]) => w === 'week') : P.findIndex(([, w]) => w !== 'month' && w !== 'week'), [u, w] = P[Math.max(0, i)], n = Math.floor(m / u), next = { month: [7 * DAY, 'week'], week: [DAY, 'day'], day: [60, 'hour'], hour: [1, 'minute'] }[w], r = next && Math.floor((m - n * u) / next[0]);
  return `${one(n, w)}${r ? ` ${one(r, next[1])}` : ''}`;
}
const bare = (t) => norm(String(t).replace(/^\s*\[[^\]]*\]\s*/, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/["“”*_]/g, '')).replace(/[.!…]+$/, '').replace(/^(?:the|a|an) /, '');
const SMALL = new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in', 'for', 'from', 'with', 'on', 'at', 'is']);
const tokens = (t) => new Set(t.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !SMALL.has(w)));
/** The same quest under a shortened or slightly changed name. */
export function sameQuest(a, b) {
  const x = bare(a), y = bare(b); if (!x || !y) return false; if (x === y || (Math.min(x.length, y.length) > 5 && (x.startsWith(y) || y.startsWith(x)))) return true;
  const A = tokens(x), B = tokens(y), n = [...A].filter((w) => B.has(w)).length; return n >= 2 && n / Math.min(A.size, B.size) >= 0.75 && n / Math.max(A.size, B.size) >= 0.5;
}
const LINE = /^\s*\[([^\]]{1,20})\]\s*(.*)$/;
const GONE = 14;                                               // an offer nobody answers: after so many replies somebody else has taken it
/** One quest in the header's line: "[A] Six graves and a spade (2/5, two nights left)". */
export function readEntry(q) {
  const m = String(q).match(LINE), rest = (m ? m[2] : String(q)).trim(), p = rest.match(/^(.*?)\s*\(([^()]*)\)\s*$/), t = (p ? p[1] : rest).replace(/^["“]|["”]$/g, '').trim(), inf = p ? p[2].trim() : '';
  const parts = inf.split(/\s*[,;·]\s*/), left = parts.find((x) => /\b(?:left|remain\w*|until|by|due|to go)\b/i.test(x) && !/\d+\s*\/\s*\d+/.test(x)) || '';
  return { rank: m ? m[1].trim() : '', title: t, progress: parts.filter((x) => x && x !== left).join(' · '), left };
}
/** How far along, 0 to 1, if the progress has numbers. */
export function share(p) { let m = String(p).match(/(\d+)\s*(?:\/|of)\s*(\d+)/i); if (m && Number(m[2])) return Math.min(1, Number(m[1]) / Number(m[2])); m = String(p).match(/(\d+(?:\.\d+)?)\s*%/); return m ? Math.min(1, Number(m[1]) / 100) : null; }

// ---------------------------------------------------------------- questlines: the plan behind a quest, written once when it's taken on
const MAXSTEPS = 12, tidy = (s, n) => { const t = String(s ?? '').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').replace(/^[\s;,·"“]+|[\s;,·.]+$/g, '').trim(); return /^(?:none|nothing|n\/a|unknown|\.{2,}|[-–—…]*)$/i.test(t) ? '' : t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')}…` : t; };
/** "1. Find the bellows; 2. Ask Khan": numbers count only in their order, so a "7. of May" in step one doesn't cut it. */
function stepsOf(s) {
  const t = String(s ?? ''), cut = []; for (const m of t.matchAll(/(?:^|[\s;,])\(?(\d{1,2})[.)]\s+/g)) if (Number(m[1]) === cut.length + 1) cut.push([m.index, m.index + m[0].length]);
  const L = cut.length ? cut.map(([, a], i) => t.slice(a, cut[i + 1]?.[0])) : t.split(/\s*(?:;|\n|→|->|=>)\s*/); return L.map((x) => tidy(x, 120)).filter(Boolean).slice(0, MAXSTEPS);
}
/** The hidden lines of a reply: [OG-QUESTLINE: name | steps: 1. …; 2. … | secret: … | reward: …] and [OG-STEP: name | 2]. */
export function readPlans(text) {
  const o = [];
  for (const m of String(text ?? '').matchAll(/\[OG-(QUESTLINE|STEP)\s*:\s*([^\]]+)\]/gi)) {
    const P = m[2].split('|').map((x) => x.trim()), title = tidy(P[0].replace(/["“”]/g, ''), 90); if (!title) continue;
    if (/^step$/i.test(m[1])) { const n = Number((String(P[1]).match(/\d+/) || [])[0]); if (n) o.push({ title, step: n }); continue; }
    const f = {}, loose = ['steps', 'secret', 'reward'];
    for (const x of P.slice(1)) { const q = x.match(/^[*_ ]*(steps?|secrets?|truth|rewards?)[*_ ]*:([\s\S]*)$/i), k = q ? (/^st/i.test(q[1]) ? 'steps' : /^r/i.test(q[1]) ? 'reward' : 'secret') : loose.find((y) => !(y in f)); if (k) f[k] = q ? q[2] : x; }
    const steps = stepsOf(f.steps); if (steps.length) o.push({ title, steps, secret: tidy(f.secret, 200), reward: tidy(f.reward, 120) });
  }
  return o;
}

/** Walks the chat. open: running quests; offered: windows without an answer; past: the rest, newest first; clock: now. */
export function questLog(chat, upto = (chat?.length || 0) - 1) {
  const L = []; let c = null, reply = 0;
  const find = (t, live = true) => [...L].reverse().find((q) => (!live || q.state === 'open' || q.state === 'offered') && sameQuest(q.title, t)), start = (q) => { if (q.state !== 'open') { q.state = 'open'; q.from = c?.at ?? null; q.day = c?.day ?? null; q.missed = 0; q.began = reply; if (q.limit && q.due == null) limit(q, q.limit); } };
  const limit = (q, text) => { const n = minutesOf(text, c); q.due = n == null ? null : (c?.at ?? 0) + n; q.whole = n; }, end = (q, s, i) => { q.state = s; q.end = i; q.endDay = c?.day ?? null; };
  const add = (o, i) => { const q = { rank: '', title: '', kind: '', text: '', by: '', aim: '', reward: '', fail: '', limit: '', progress: '', state: 'offered', i, due: null, whole: null, from: null, day: c?.day ?? null, place: '', missed: 0, end: null, seen: reply, ...o }; L.push(q); return q; };
  for (let i = 0; i <= upto && i < (chat?.length || 0); i++) {
    const m = chat[i]; if (!m || m.is_system) continue; const raw = String(m.mes ?? ''), text = m.is_user ? raw : K.openText(raw); if (!text.trim() || /^\s*\[OG CATALOG PAGE\]/.test(text)) continue;
    if (m.is_user) {
      for (const x of text.matchAll(/\bI (accept|take on|take|decline|refuse|give up|abandon|drop) (?:on )?the quest\s*["“]([^"”\n]+)["”]/gi)) { const yes = /^(?:accept|take)/i.test(x[1]), q = find(x[2]) || (yes ? add({ title: x[2].trim() }, i) : null); if (!q) continue; if (/^(?:accept|take)/i.test(x[1])) start(q); else end(q, q.state === 'open' ? 'left' : 'declined', i); }
      if (/^\s*(?:\*?\W?)?(?:I(?:'ll| will)? )?(?:accept|take it|decline|refuse)\b[^\n]{0,24}$/i.test(text)) { const w = L.filter((q) => q.state === 'offered'); if (w.length === 1) { if (/accept|take it/i.test(text)) start(w[0]); else end(w[0], 'declined', i); } }
      continue;
    }
    const h = K.readHeader(text); if (h) c = clockOf(h, c); reply++;
    for (const w of K.readQuests(text)) {                       // the blue window
      const old = find(w.title), o = { rank: w.rank, title: w.title, kind: w.kind, text: w.text, by: w.by, aim: w.aim, reward: w.reward, fail: w.fail, limit: w.limit, i, place: h?.parts?.slice(-1)[0] || '' };
      if (old) { for (const k in o) if (o[k] || k === 'i') old[k] = o[k]; old.seen = reply; if (w.limit && old.state === 'open') limit(old, w.limit); } else add(o, i);
    }
    const done = [];
    for (const x of text.matchAll(/\[((?:Hidden |Class |Chain |Guild |World |Secret )?Quest)(?:\s+(accepted|cleared|completed?|finished|failed|declined|updated|expired|abandoned|has been cleared))?!?\s*:\s*([^\]\n]+)\]/gi)) {
      const word = (x[2] || '').toLowerCase(), P = x[3].split(/\s*\|\s*/), r = P[0].match(LINE), title = (r ? r[2] : P[0]).replace(/^["“']|["”']$/g, '').trim(); if (!title) continue;
      const q = find(title) || (/clear|complet|finish|fail|expir/.test(word) ? find(title, false) : null);
      if (!word || word === 'accepted') start(q || add({ title, rank: r?.[1] || '', kind: x[1].replace(/\s*quest$/i, ''), reward: P[1] || '' }, i));
      else if (word === 'updated') { if (q) { start(q); if (P[1]) { const n = /\b(?:left|more time|extended|until|limit)\b/i.test(P[1]) ? minutesOf(P[1], c) : null; if (n != null) { q.due = c.at + n; q.whole = Math.max(q.whole || 0, n); } else q.progress = P.slice(1).join(' · '); } } }
      else if (q) done.push([q, /declin/.test(word) ? 'declined' : /abandon/.test(word) ? 'left' : /expir/.test(word) ? 'expired' : /fail/.test(word) ? 'failed' : 'done', P.slice(1).join(' · ')]);
    }
    for (const x of text.matchAll(/\[(?:You(?:'ve| have) )?(?:(cleared|completed|failed) )?(?:the )?quest\s*[‘'"“]([^\]\n]+?)[’'"”](?: (?:has been|was|is) (cleared|completed?|failed))?[.!]*\]/gi)) { const q = find(x[2]), w = x[1] || x[3]; if (q && w) done.push([q, /fail/i.test(w) ? 'failed' : 'done', '']); }
    if (h) {
      const now = [];
      for (const e of h.quests.map(readEntry)) {
        if (!e.title) continue; let q = find(e.title);
        if (!q) { const p = find(e.title, false); if (p && (p.state === 'expired' || (p.end != null && p.end >= i - 2)) && !(e.left && minutesOf(e.left, c) != null)) continue; q = add({ rank: e.rank, title: e.title, place: h.parts?.slice(-1)[0] || '', state: 'offered' }, i); }   // a line the header still carries over from a quest that's over doesn't bring it back
        start(q); now.push(q); q.missed = 0; q.progress = e.progress; if (!q.rank) q.rank = e.rank;
        if (e.left) { const n = minutesOf(e.left, c); if (n != null) { q.due = c.at + n; q.whole = Math.max(q.whole || 0, n); q.limit ||= e.left; } }
      }
      for (const q of L) if (q.state === 'open' && !now.includes(q) && q.i < i && ++q.missed >= 2) end(q, 'off', i);      // twice missing from the header: it's settled, whatever the window said
    }
    for (const p of readPlans(raw)) {                           // the hidden plan goes to its quest; under another name, to the only one it can mean
      const run = L.filter((q) => q.state === 'open' && !!q.plan === !p.steps); let q = find(p.title) || (run.length === 1 ? run[0] : null);
      if (!q && p.steps && !find(p.title, false)) start(q = add({ title: p.title }, i)); if (!q) continue;
      if (p.steps) { q.plan = { steps: p.steps, secret: p.secret, reward: p.reward }; q.step = Math.min(q.step || 1, p.steps.length); } else if (q.plan) q.step = Math.min(Math.max(1, p.step), q.plan.steps.length);
    }
    for (const q of L) { if (q.state === 'open' && q.due != null && c && c.at >= q.due) end(q, 'expired', i); if (q.state === 'offered' && reply - q.seen >= GONE) end(q, 'faded', i); }
    for (const [q, s, note] of done) { end(q, s, i); if (note) q.note = note; }                                         // cleared in the last minute is cleared
  }
  const past = L.filter((q) => q.end != null && q.state !== 'open' && q.state !== 'offered').sort((a, b) => b.end - a.end);
  for (const q of L) q.left = q.due == null || !c ? null : Math.max(0, q.due - c.at);
  return { open: L.filter((q) => q.state === 'open').sort((a, b) => (a.left ?? 1e12) - (b.left ?? 1e12)), offered: L.filter((q) => q.state === 'offered'), past, clock: c, last: upto, reply };
}
export const keyOf = (q) => bare(q.title);
/** What the story writer should still know: the terms of quests whose window has long scrolled away, the time left, and which quest has just run out. */
export function questPrompt(log, chat) {
  const n = chat?.length || 0, cut = (s, k) => { const t = String(s).replace(/\s*\n\s*/g, '; ').trim(); return t.length > k ? `${t.slice(0, k).replace(/\s+\S*$/, '')}…` : t; }, end = (s) => s.replace(/[.;,\s]+$/, '');
  const run = log.open.map((q) => { const far = q.i < n - 8 && (q.aim || q.text), t = q.left == null ? '' : `${span(q.left)} left`; return far || t ? `${q.rank ? `[${q.rank}] ` : ''}${q.title}${far ? `: ${end(cut(q.aim || q.text, 170))}${q.by ? `, for ${end(cut(q.by, 40))}` : ''}${q.reward ? `; reward ${end(cut(q.reward, 90))}` : ''}${q.fail ? `; failure ${end(cut(q.fail, 70))}` : ''}` : ''}${t ? ` (${t})` : ''}` : ''; }).filter(Boolean).slice(0, 6);
  const out = log.past.filter((q) => q.state === 'expired' && q.end >= n - 2).slice(0, 2);
  return `${run.length ? `[OG-QUESTS, kept by the companion, silent: ${run.join(' · ')}. Keep them in the Quests line until one is cleared, failed or given up.]` : ''}${out.length ? `${run.length ? '\n' : ''}[OG-QUESTS: time is up for ${out.map((q) => `"${q.title}"${q.fail ? ` (failure: ${end(cut(q.fail, 90))})` : ''}`).join(' and ')}. Take it off the Quests line, print [Quest failed: name] once and let the consequence come.]` : ''}`;
}
/** The plans of the running quests, and a request for one that has just been taken on. Finished quests cost nothing: they only stay in the list. */
export function planPrompt(log) {
  const new1 = (a, b) => (b.began ?? 0) - (a.began ?? 0), run = log.open.filter((q) => q.plan).sort(new1).slice(0, 3), ask = log.open.filter((q) => !q.plan && q.began != null && log.reply - q.began < 3).sort(new1).slice(0, 2), o = [];
  if (run.length) o.push(`[OG-PLANS, silent: ${run.map((q) => { const { steps: s, secret, reward } = q.plan, n = q.step; return `"${q.title}" ${n}/${s.length}: ${s[n - 1]}${s[n] ? `, then ${s[n]}` : ''}${secret ? `; secret: ${secret}` : ''}${n === s.length && reward ? `; reward: ${reward}` : ''}`; }).join(' · ')}. Show it only through clues, never name plan, secret or count; another way is fine. Step done: end with the line [OG-STEP: quest name | next number]. Last one done: [Quest cleared: quest name].]`);
  if (ask.length) o.push(`[OG-PLAN-NEW, silent: ${ask.map((q) => `"${q.title}"`).join(' and ')} ${ask.length > 1 ? 'were' : 'was'} just taken on. End this reply with one plain line${ask.length > 1 ? ' for each' : ''}: [OG-QUESTLINE: quest name | steps: 1. …; 2. … | secret: … | reward: …]. Two to five steps of a few words each, an errand one step and "secret: none", true to its window and the lorebook. Not really taken on: leave it out.]`);
  return o.join('\n');
}
