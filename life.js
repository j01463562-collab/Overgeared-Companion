// The life outside: the wallet, the room and its rent day, the job, the plans, and the body that lies in the capsule.
// Everything is read from the chat (the header's Outside and Purse lines and the one-line notes the world prints), so a swipe or a deleted reply puts it right by itself.
import * as K from './core.js';
import { clockOf, minutesOf, span, sameQuest } from './quests.js';
import { isPlayer } from './world.js';

const DAY = 1440, WEEK = 7 * DAY;
export const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const RATE = 1200, FEE = 0.05, LIMIT = 20, LIVING = 70000;     // 100 gold is ₩120,000 (Ch 5), the site keeps 5% (Ch 63), twenty hours a day (Ch 33); food, light and line of a week
const wdOf = (s) => { const m = String(s).match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i); return m ? ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[1].toLowerCase()) : -1; };
const hm = (s) => { const m = String(s).match(/\b(\d{1,2})[:.](\d{2})\b/); return m && Number(m[1]) < 25 ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const wonOf = (s) => { const m = String(s).match(/[₩￦]\s*([\d,.]*\d)\s*(million|m|k|thousand)?\b/i) || String(s).match(/([\d,.]*\d)\s*(million|m|k|thousand)?\s*won\b/i); if (!m) return null; const n = m[2] ? Number(m[1].replace(/,/g, '')) : Number(m[1].replace(/[,.](?=\d{3}\b)/g, '')); return Number.isFinite(n) ? Math.round(n * (/^m/i.test(m[2] || '') ? 1e6 : m[2] ? 1e3 : 1)) : null; };
export const won = (n) => `${n < 0 ? '−' : ''}₩${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
/** The coins in the Purse line, counted in gold. */
export function goldOf(s) { let g = 0; for (const m of String(s).matchAll(/([\d,.]*\d)\s*(k|thousand|million)?\s*(gold|silver|copper)\b/gi)) g += Number(m[1].replace(/[,.](?=\d{3}\b)/g, '')) * ({ k: 1e3, thousand: 1e3, million: 1e6 }[(m[2] || '').toLowerCase()] || 1) * { gold: 1, silver: 0.01, copper: 0.0001 }[m[3].toLowerCase()]; return g; }
/** "₩180,000 · rent ₩110,000 Monday · pay ₩480,000 Friday" */
export function readMoney(s) {
  const P = String(s || '').split(/\s*[·;|]\s*/), o = { won: null, rent: null, pay: null };
  for (const p of P) {
    const n = wonOf(p); if (/^\s*rent\b/i.test(p)) { const w = p.match(/(\d+)\s*(week|day)s?\s*(?:late|overdue|behind)/i); o.rent = { sum: n, wd: wdOf(p.replace(/\bmonth\w*/gi, '')), late: /\b(?:late|overdue|behind|owed?|unpaid)\b/i.test(p), weeks: w ? Number(w[1]) / (/^d/i.test(w[2]) ? 7 : 1) : 0 }; }
    else if (/^\s*(?:pay|wages?|salary)\b/i.test(p)) o.pay = { sum: n, wd: wdOf(p.replace(/^\s*pay ?day/i, '')) };
    else if (n != null && o.won == null) o.won = /^\s*[-−–]/.test(p) || /\bdebt|in the red\b/i.test(p) ? -n : n;
  }
  return o;
}
/** "Mon to Fri 22:00 to 06:00", "weekends, 9:00 to 14:00", "every day from 05:00": days and minutes, or null. */
export function readHours(s) {
  const t = String(s).toLowerCase(), D = new Set(), T = [...t.matchAll(/\b(\d{1,2})[:.](\d{2})\b/g)].map((m) => Number(m[1]) * 60 + Number(m[2])), re = '(sun|mon|tue|wed|thu|fri|sat)[a-z]*';
  let u = t.replace(new RegExp(`\\b${re}\\s*(?:to|-|–|until|through)\\s*${re}\\b`, 'g'), (_, a, b) => { for (let i = wdOf(a), n = 0; n < 7; n++, i = (i + 1) % 7) { D.add(i); if (i === wdOf(b)) break; } return ' '; });
  for (const m of u.matchAll(new RegExp(`\\b${re}\\b`, 'g'))) D.add(wdOf(m[1])); if (/\bweekends?\b/.test(t)) { D.add(0); D.add(6); } if (/\bweekdays?\b/.test(t)) for (let i = 1; i < 6; i++) D.add(i); if (!D.size && T.length) for (let i = 0; i < 7; i++) D.add(i);
  return T.length ? { days: [...D].sort(), from: T[0], len: T.length > 1 ? ((T[1] - T[0] + DAY) % DAY || DAY) : 480 } : null;
}
/** Minutes until the next beginning (negative: it's running, begun so long ago). */
export function shiftIn(j, c) { if (!j?.when || c?.wd == null) return null; let best = null; for (const d of j.when.days) for (const w of [-1, 0, 1]) { const x = (d - c.wd) * DAY + w * WEEK + j.when.from - c.t; if (x > -j.when.len && (best == null || x < best)) best = x; } return best; }
export const BODY = [[0, 'fresh', 'Nothing to report.'], [6, 'a day in there', 'A glass of water wouldn’t hurt.'], [10, 'dry mouth', 'Stiff neck. Drink something, and not in the game.'], [14, 'hungry and slow', 'The hand shakes, sounds come a breath late. Fine work goes wrong.'], [17, 'seeing double', 'SP comes back at half speed. You’re not sure which ceiling is yours.'], [20, 'thrown out', 'The capsule logs you out for your protection. Six hours’ rest before it lets you back in.']];
export const bodyOf = (h) => [...BODY].reverse().find((b) => h >= b[0]) || BODY[0];

/** Walks the chat. null for somebody who was born in there, and as long as there's no header. */
export function readLife(chat, upto = (chat?.length || 0) - 1) {
  const o = { at: 0, wd: null, t: null, in: 0, out: true, money: { won: null, rent: null, pay: null }, was: null, todo: [], done: [], job: null, jobs: [], home: null, dates: [], met: [], gold: 0, passed: null, paid: null, kicked: null, player: false, turns: 0, drift: 0 };
  let c = null, prev = null, said = null, seen = false;
  const cut = (x) => x.split(/\s*\|\s*/).map((y) => y.trim());
  for (let i = 0; i <= upto && i < (chat?.length || 0); i++) {
    const m = chat[i]; if (!m || m.is_system || m.is_user) continue; const text = String(m.mes ?? ''); if (!text.trim() || /^\s*\[OG CATALOG PAGE\]/.test(text)) continue; o.turns++;
    const h = K.readHeader(text);
    if (h) {
      const before = c?.at ?? null, outside = !!o.real && !!h.real; c = clockOf(h, c); o.player = isPlayer(h); o.real = !!h.real; o.gold = goldOf(h.purse);
      // the real clock: weekday and hour as written, the weeks between by the world's own clock
      const wd = wdOf(h.outside), t = hm(h.outside), sat = before == null ? 0 : c.at - before, guess = Math.max(0, sat - (outside ? o.drift * DAY : 0)) / (c.ratio || 4);      // a date that only catches up isn't new time
      let gone = null;
      if (wd >= 0 && t != null && o.wd != null) { gone = (((wd - o.wd) * DAY + t - o.t) % WEEK + WEEK) % WEEK; gone += Math.max(0, Math.round((guess - gone) / WEEK)) * WEEK; if (gone > WEEK - 180 && guess < 180) gone = 0; } else if (before != null) gone = guess;   // a clock put back by an hour or two is a slip, not a week
      o.drift = outside ? Math.max(0, Math.min(400, o.drift + ((gone || 0) * (c.ratio || 4) - sat) / DAY)) : 0;       // the wall clock has gone on, Satisfy's date in the header hasn't
      if (gone != null) gone = Number.isFinite(gone) ? Math.min(gone, 5e8) : 0;      // a mistyped day mustn't cost more than a thousand years
      const from = { wd: o.wd, t: o.t, at: o.at }; o.at += gone || 0;
      if (wd >= 0) o.wd = wd; else if (o.wd != null && gone) o.wd = Math.floor((o.wd * DAY + (o.t || 0) + gone) / DAY) % 7; if (t != null) o.t = t; else if (o.t != null && gone) o.t = (o.t + gone) % DAY;
      // the body: hours in the capsule since the last sleep
      const n = h.outside.match(/(\d+(?:[.,]\d+)?)\s*h(?:ours?)?\s*in\b/i), off = !!h.real || /logged out/i.test(h.outside) || /\(logged out\)/i.test(h.classLine || ''), hrs = (gone || 0) / 60, wasIn = seen && !o.out;
      let at = o.in; if (hrs >= 9 || sat >= 1.5 * DAY) at = off ? 0 : Math.min(at, 1); else if (wasIn && !off) at += hrs; else at = Math.max(0, at - hrs * (hrs >= 5 ? 4 : 2));   // so long a gap has a night in it
      if (n) { const v = Number(n[1].replace(',', '.')); if (v !== said || Math.abs(v - at) < 1.5) at = Math.max(v, Math.abs(v - at) < 1.5 ? at : v); said = v; } else said = null;
      o.in = Math.max(0, Math.min(99, at)); if (!off && o.in >= LIMIT) o.kicked = i; o.fresh = !off && (o.out || !seen); o.out = off; seen = true;
      // a shift that went by while they were in there
      if (o.job?.when && o.wd != null && (wasIn || !off) && gone > 0) { const since = off ? from.at : Math.max(from.at, o.at - o.in * 60); const j = o.job.when; for (let d = Math.max(-1, Math.floor(gone / DAY) - 21); d * DAY < gone + DAY; d++) { const k = (((from.wd + d) % 7) + 7) % 7; if (!j.days.includes(k)) continue; const s = from.at - from.t + d * DAY + j.from, e = s + j.len, a = Math.max(s, since, o.job.since), z = Math.min(e, off ? Math.min(o.at, from.at + gone / 2) : o.at); if (z - a >= Math.min(j.len / 2, 180) && o.missed?.s !== s) o.missed = { s, i: o.turns, n: (o.missed?.n || 0) + 1, from: j.from }; } }
      // the wallet, and the days on which money moves
      const M = readMoney(h.money); if (h.money) { o.was = o.money; o.money = { won: M.won ?? o.money.won, rent: M.rent || (M.won != null && o.home ? o.money.rent : M.rent), pay: M.pay || o.job?.pay || null }; }
      if (!o.money.rent && o.home?.sum) o.money.rent = { sum: o.home.sum, wd: o.home.wd, late: false, weeks: 0 };
      const cross = (d) => d >= 0 && from.wd != null && gone > 0 && ((((d - from.wd) * DAY - from.t) % WEEK + WEEK) % WEEK || WEEK) <= gone;       // midnight at the beginning of that day lies in between
      const rent = o.money.rent; if (rent?.sum && !rent.late && cross(rent.wd)) o.passed = { i: o.turns, sum: rent.sum, had: o.was?.won ?? null }; if (o.money.pay?.sum && cross(o.money.pay.wd)) o.paid = { i: o.turns, sum: o.money.pay.sum, had: o.was?.won ?? null };
      const moved = (o.money.won ?? 0) - (o.was?.won ?? o.money.won ?? 0); if (gone >= 2 * WEEK && moved) o.passed = o.paid = null; if (o.passed && (rent?.late || moved <= -o.passed.sum * 0.9 || o.turns - o.passed.i >= 3)) o.passed = null; if (o.paid && (moved >= o.paid.sum * 0.3 || o.turns - o.paid.i >= 3)) o.paid = null;
      prev = h;
    }
    const now = { at: o.at, day: 0, t: o.t ?? 0, wd: o.wd, date: null, y: 1, ratio: 1 }, by = (x) => { const k = minutesOf(String(x || '').replace(/^\s*(?:by|before|until|till)\s+/i, ''), now); return k == null ? null : o.at + k; };
    for (const x of text.matchAll(/^[ \t>*_]*\[(To[- ]?do|Done|Dropped|Job over|Job|Home|Date over|Date)\s*:\s*([^\]\n]+)\][ \t*_]*$/gim)) {
      const k = x[1].toLowerCase().replace(/[- ]/g, ''), P = cut(x[2]), find = (L) => L.findIndex((q) => sameQuest(q.title, P[0]));
      if (k === 'todo') { const j = find(o.todo), q = { title: P[0], who: (P[1] || '').replace(/^for\s+/i, ''), when: P[2] || '', brings: (P[3] || '').replace(/^brings\s+/i, ''), due: by(P[2]), i }; if (j >= 0) o.todo[j] = { ...o.todo[j], ...Object.fromEntries(Object.entries(q).filter(([, v]) => v != null && v !== '')) }; else o.todo.push(q); }
      else if (k === 'done' || k === 'dropped') { const j = find(o.todo), q = j >= 0 ? o.todo.splice(j, 1)[0] : { title: P[0], who: '' }; o.done.unshift({ ...q, ok: k === 'done', note: P.slice(1).join(' · ') }); }
      else if (k === 'job') { const [n, ...w] = P[0].split(/,\s*/), pay = P[2] ? { sum: wonOf(P[2]), wd: wdOf(P[3] || '') } : null; o.job = { name: n, place: w.join(', '), hours: P[1] || '', pay: pay?.sum ? pay : null, perWeek: /week/i.test(P[2] || '') || !/hour|day|trip|shift|month/i.test(P[2] || ''), text: P[2] || '', when: readHours(P[1] || ''), since: o.at }; if (o.job.pay && o.job.perWeek) o.money.pay ||= o.job.pay; }
      else if (k === 'jobover') { if (o.job) o.jobs.push(o.job.name); o.job = null; o.money.pay = null; o.paid = null; }
      else if (k === 'home') { o.home = { name: P[0], sum: wonOf(P[1] || ''), wd: wdOf(P[2] || '') }; if (o.money.rent && h && /\brent\b/i.test(h.money)) continue; if (o.home.sum) o.money.rent = { sum: o.home.sum, wd: o.home.wd, late: false, weeks: 0 }; else if (P[1]) o.money.rent = null; }
      else if (k === 'date') { const j = find(o.dates), q = { title: P[0], when: P[1] || '', place: P[2] || '', due: by(P[1]), i }; if (j >= 0) o.dates[j] = q; else o.dates.push(q); }
      else { const j = find(o.dates), q = j >= 0 ? o.dates.splice(j, 1)[0] : { title: P[0] }; o.met.unshift({ ...q, note: P.slice(1).join(' · ') }); }
    }
    for (const x of text.matchAll(/\[Your access time for today is over\b/gi)) if (x) { o.out = true; o.kicked = i; }
    o.dates = o.dates.filter((d) => d.due == null || o.at - d.due < 2 * DAY); o.todo = o.todo.filter((q) => q.due == null || o.at - q.due < 5 * DAY); o.last = i;
  }
  if (!prev || !o.player) return null;
  o.head = prev; o.clock = { at: o.at, day: 0, t: o.t ?? 0, wd: o.wd, date: null, y: 1, ratio: 1 }; o.shift = shiftIn(o.job, o.clock);
  const r = o.money.rent; o.rentIn = r?.sum && !r.late && r.wd >= 0 && o.wd != null ? (r.wd - o.wd + 7) % 7 : null; o.short = r?.sum && o.money.won != null ? Math.max(0, r.sum - o.money.won) : 0;
  return o;
}
export const weeks = (n) => { const x = Math.round(n * 10) / 10; return x < 1 ? `${Math.max(1, Math.round(n * 7))} day${Math.round(n * 7) > 1 ? 's' : ''}` : `${x} week${x === 1 ? '' : 's'}`; };
/** Weeks that go by in one line of the player's: what they have done to the account. */
export const billsOf = (o) => (n) => { const r = o?.money.rent?.sum || 0, p = o?.job && o.job.perWeek ? o.money.pay?.sum || 0 : 0, was = o?.money.won; if (was == null || !(r || p)) return ''; const now = was + n * (p - r - LIVING);
  return `In the account ${n} time${n === 1 ? '' : 's'}: rent ${won(r)}, living ${won(LIVING)}${p ? `, pay ${won(p)}` : ', and no pay'}: from ${won(was)} to about ${won(Math.max(0, now))}${now < 0 ? `, so the rent is late, about ${Math.max(1, Math.ceil(-now / (r + LIVING)))} weeks` : ''}, if nothing else came in`; };
const dayWord = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
/** What the story writer should know this turn, and nothing when nothing presses. The words "short", "late" and "capsule" wake the rules for them in the lorebook. */
export function lifePrompt(o) {
  if (!o) return ''; const L = [], M = o.money, r = M.rent;
  if (o.passed) L.push(`rent day has come: take ${won(o.passed.sum)} out of the account${M.won != null && M.won < o.passed.sum ? `. There's only ${won(M.won)}, so the rent is late from now on; write it into Purse and let somebody come about it` : `, and ${won(LIVING)} for food, light and line`}`);
  else if (r?.late && (o.out || o.fresh)) L.push(`the rent is late${r.weeks ? `, ${weeks(r.weeks)}` : ''}${r.sum ? `, ${won(r.sum)} owed` : ''}; the next rung of the ladder comes with its day`);
  else if (o.rentIn != null && o.rentIn <= 1) L.push(`rent ${won(r.sum)} is due ${dayWord(o.rentIn)}${M.won != null ? `, ${won(M.won)} in the account${o.short ? `: short by ${won(o.short)}, and it should be felt` : ''}` : ''}`);
  if (o.paid) L.push(`payday: ${won(o.paid.sum)} comes in, unless they missed shifts`);
  if (!o.out && o.in >= LIMIT - 0.01) L.push(`${Math.floor(o.in)} real hours in the capsule: the limit. It logs them out now, wherever they stand, and stays shut for 6 real hours`);
  else if (!o.out && o.in >= 10) L.push(`${Math.floor(o.in)} real hours in the capsule, body: ${bodyOf(o.in)[1]}; let it show once${o.in >= 17 ? `, ${Math.max(1, Math.round(LIMIT - o.in))} h of access time left` : ''}`);
  else if (o.out && o.kicked != null && o.in > 8) L.push(`the body has had ${Math.round(o.in)} hours of capsule and hasn't slept yet`);
  if (o.shift != null && o.shift <= 120) L.push(o.shift > 0 ? `the shift begins in ${span(o.shift)}${o.out ? '' : ', and they are still in there'}. job: ${o.job.name}` : o.out ? `the shift is on until ${clockText(o.job.when.from + o.job.when.len)}. job: ${o.job.name}` : `the shift began ${span(-o.shift)} ago and they aren't there; the phone rings. job: ${o.job.name}`);
  else if (o.out && o.job) L.push(`works as ${o.job.name}${o.job.place ? `, ${o.job.place}` : ''}, ${o.job.hours}${o.shift != null ? `, next in ${span(o.shift)}` : ''}`);
  if (o.missed && o.turns - o.missed.i < 2) L.push(`the ${clockText(o.missed.from)} shift was missed${o.missed.n > 1 ? `, the ${['', '', 'second', 'third', 'fourth'][o.missed.n] || `${o.missed.n}th`} time` : ''}; it gets noticed`);
  for (const d of o.dates) if (d.due != null) { const n = d.due - o.at; if (n <= 180 && n > 0) L.push(`"${d.title}" in ${span(n)}${d.place ? `, ${d.place}` : ''}`); else if (n <= 0) L.push(`"${d.title}" began ${span(-n)} ago${o.out ? '' : '; somebody is sitting there alone'}`); }
  if (o.out) { const T = o.todo.filter((q) => q.due == null || o.at - q.due < DAY).slice(0, 5).map((q) => `${q.title}${q.due != null ? ` (${q.due > o.at ? `${span(q.due - o.at)} left` : 'time is up'})` : ''}`); if (T.length) L.push(`open out here: ${T.join(', ')}`); }
  else for (const q of o.todo) if (q.due != null && q.due <= o.at && o.at - q.due < DAY) L.push(`outside, time ran out for "${q.title}"`);
  return L.length ? `[OG-LIFE: ${L.join(' · ')}. Silent, from the companion: play it, don't quote it.]` : '';
}
export const clockText = (t) => `${String(Math.floor((t % DAY) / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** Lines for the corner of the screen, each once: key, title, text. */
export function lifeNews(o) {
  if (!o) return []; const L = [], r = o.money.rent, w = Math.floor(o.at / WEEK);
  if (r?.late) L.push([`late${Math.floor(r.weeks)}`, 'The rent is late', `${r.sum ? `${won(r.sum)} owed. ` : ''}It gets worse by the week.`]);
  else if (o.rentIn === 1) L.push([`rent${w}`, 'Rent is due tomorrow', `${won(r.sum)}${o.short ? `. You're short by ${won(o.short)}.` : ', and you have it.'}`]);
  if (!o.out) for (const [n, t] of [[19, 'One hour left in the capsule'], [17, 'You are seeing double'], [12, 'Twelve hours in the capsule']]) if (o.in >= n && o.in < LIMIT) { L.push([`body${n}.${Math.floor((o.at - o.in * 60) / 600)}`, t, bodyOf(o.in)[2]]); break; }
  if (o.shift != null && o.shift > 0 && o.shift <= 90) L.push([`shift${Math.round((o.at + o.shift) / 600)}`, 'Your shift is about to begin', `${o.job.name}, in ${span(o.shift)}.`]);
  for (const d of o.dates) if (d.due != null && d.due > o.at && d.due - o.at <= 120) L.push([`date${K.norm(d.title)}`, d.title, `In ${span(d.due - o.at)}${d.place ? `, ${d.place}` : ''}.`]);
  return L;
}
