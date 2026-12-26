// What a name is worth, and what it costs: followers and sponsors, infamy, bounties and cells, the body's troubles, studies, and rivals who are getting ready somewhere.
// Read from the one-line notes the world prints, so a swipe or a deleted reply puts it right by itself.
import * as K from './core.js';
import { clockOf, minutesOf } from './quests.js';
import { today, isPlayer, dateOf, dateText, ratio } from './world.js';

const DAY = 1440, norm = K.norm, cut = (x) => x.split(/\s*\|\s*/).map((y) => y.trim());
const LINE = /^[ \t>*_]*\[(Following|Sponsor over|Sponsor|Infamy|Bounty over|Bounty|Jailed|Free|Health over|Health|Studies over|Studies|Rival over|Rival)\s*:\s*([^\]\n]+)\][ \t*_]*$/gim;
const count = (s) => { const m = String(s).match(/([\d.,]*\d)\s*(million|m|k|thousand)?\b/i); if (!m) return null; const u = (m[2] || '').toLowerCase(), n = Number(u ? m[1].replace(/,/g, '') : m[1].replace(/[.,](?=\d{3}\b)/g, '')); return Number.isFinite(n) ? Math.round(n * (u[0] === 'm' ? 1e6 : u ? 1e3 : 1)) : null; };
/** The rungs of infamy, by the card's own rules. */
export const INFAMY = [[250, 'hunted by whole orders'], [100, 'a price on the head'], [50, 'red name'], [20, 'watched at the gates'], [0, 'nothing but a look']];
export const infamyStep = (n) => INFAMY.find(([a]) => (n || 0) >= a)[1];
export const RUNGS = [[1e6, 'a face people turn round for'], [1e5, 'recognised once a week'], [1e4, 'has a nickname'], [1e3, 'the first strangers know the name'], [100, 'friends, a cousin, two bots'], [0, 'nobody yet']];
export const rungOf = (n) => RUNGS.find(([a]) => (n || 0) >= a)[1];
const same = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };
const drop = (L, P, key) => { let j = L.findIndex((q) => P.some((p) => same(q[key], p))); if (j < 0 && L.length === 1) j = 0; return j >= 0 ? L.splice(j, 1)[0] : null; };

/** Walks the chat. lf: what life.js has read, for the clock on the wall. null while there's no header. */
export function readName(chat, lf = null) {
  const o = { follow: null, best: 0, sponsors: [], infamy: null, bounties: [], jail: null, health: [], studies: null, rivals: [], past: [], day: null, before: null, player: true, turns: 0, any: false }; let c = null, h = null, d = null;
  for (const m of chat || []) {
    if (!m || m.is_system) continue; if (m.is_user) { o.turns++; continue; } const s = String(m.mes ?? ''); if (/^\s*\[OG CATALOG PAGE\]/.test(s)) continue;
    const x = K.readHeader(s); if (x) { h = x; c = clockOf(h, c); o.before = d; d = today(h); o.player = isPlayer(h); } if (!c) continue;
    const due = (t, real) => { const k = minutesOf(String(t || '').replace(/^\s*(?:by|before|until|till|about|in about|in)\s+/i, ''), c); return k == null ? null : (d ?? 0) + Math.round((k * (real && o.player && !/\bday \d/i.test(t) ? ratio(d ?? 1) : 1)) / DAY); };   // weeks out there are months in here
    for (const q of s.matchAll(LINE)) {
      const k = q[1].toLowerCase().replace(/\s+/g, ' '), P = cut(q[2]), t = o.turns; o.any = true;
      if (k === 'following') { const n = count(P[0]); if (n != null) { o.follow = { n, was: o.follow?.n ?? null, name: (P[1] || '').replace(/^["“']|["”']$/g, ''), why: P.slice(2).join(' · '), d, t }; o.best = Math.max(o.best, n); } }
      else if (k === 'sponsor') { const j = o.sponsors.findIndex((y) => same(y.name, P[0])), y = { name: P[0], pay: P[1] || '', want: P[2] || '', until: P[3] || '', due: due(P[3], 1), d, t }; if (j >= 0) o.sponsors[j] = y; else o.sponsors.push(y); }
      else if (k === 'sponsor over') { const y = drop(o.sponsors, P.slice(0, 1), 'name'); if (y) o.past.unshift({ k: 'Sponsor', n: y.name, note: P.slice(1).join(' · ') }); }
      else if (k === 'infamy') { const n = count(P[0]); if (n != null) o.infamy = { n, was: o.infamy?.n ?? 0, note: P.slice(1).join(' · '), d, t }; }
      else if (k === 'bounty') { const j = o.bounties.findIndex((y) => same(y.from, P[1])), y = { sum: P[0], from: (P[1] || '').replace(/^from\s+/i, ''), why: (P[2] || '').replace(/^for\s+/i, ''), d, t }; if (j >= 0) o.bounties[j] = { ...y, d0: o.bounties[j].d0 }; else o.bounties.push({ ...y, d0: d }); }
      else if (k === 'bounty over') { const y = drop(o.bounties, P, 'from'); if (y) o.past.unshift({ k: 'Bounty', n: `${y.sum}, ${y.from}`, note: P.join(' · ') }); }
      else if (k === 'jailed') o.jail = { place: P[0], until: P[1] || '', why: P[2] || '', due: due(P[1]), d, t };
      else if (k === 'free') { if (o.jail) o.past.unshift({ k: 'Cell', n: o.jail.place, note: P.join(' · ') }); o.jail = null; }
      else if (k === 'health') { const j = o.health.findIndex((y) => same(y.what, P[0])), y = { what: P[0], long: P[1] || '', doc: P.slice(2).join(' · '), due: due(P[1], 1), d, t }; if (j >= 0) o.health[j] = { ...y, due: y.long && y.long === o.health[j].long ? o.health[j].due : y.due }; else o.health.push(y); }
      else if (k === 'health over') { const y = drop(o.health, P.slice(0, 1), 'what'); if (y) o.past.unshift({ k: 'Health', n: y.what, note: P.slice(1).join(' · ') }); }
      else if (k === 'studies') o.studies = { what: P[0], exams: P[1] || '', fee: P.slice(2).join(' · '), d, t };
      else if (k === 'studies over') o.studies = null;
      else if (k === 'rival') { const j = o.rivals.findIndex((y) => same(y.name, P[0])), y = { name: P[0], who: K.whoIs(P[0]), done: P[1] || '', doing: P[2] || '', when: P[3] || '', due: due(P[3]) ?? (d ?? 0) + 30, d, t }; if (j >= 0) o.rivals[j] = y; else o.rivals.push(y); }
      else if (k === 'rival over') { const y = drop(o.rivals, P.slice(0, 1), 'name'); if (y) o.past.unshift({ k: 'Rival', n: y.name, note: P.slice(1).join(' · ') }); }
    }
  }
  if (!h) return null; o.head = h; o.day = d; o.out = !!h.real || !!lf?.out; return o;
}
/** Nobody has collected it: every two weeks a third on top. */
export const priceNow = (b, day) => { const n = Math.max(0, Math.min(8, Math.floor(((day ?? b.d) - b.d) / 14))), m = String(b.sum).match(/[\d.,]*\d/); if (!n || !m) return b.sum; const v = Number(m[0].replace(/,/g, '')); return Number.isFinite(v) ? b.sum.replace(m[0], Math.round(v * (4 / 3) ** n).toLocaleString('en-US')) : b.sum; };
const HUNT = [[3, 'amateurs with a net and a drawing that has the wrong nose'], [10, 'somebody good, alone, who asks questions first'], [24, 'a team that has watched for days where the player sleeps, eats and has things repaired'], [38, 'somebody who used to be a friend, or who needs the money for something decent']];
const QUARTER = [[25, 3, 'Lady Day: rents and the spring tax'], [24, 6, 'Midsummer: the second quarter'], [1, 8, 'harvest: every pair of hands into the field'], [29, 9, 'Michaelmas: the great reckoning after the harvest'], [25, 12, 'midwinter: the last quarter, and what the winter will cost']];
/** The next day on which the lord's man comes, for somebody born in there. */
export const quarterFrom = (day) => { for (let i = 0; i < 370; i++) { const x = dateOf(day + i), q = QUARTER.find((y) => y[0] === x.d && y[1] === x.m); if (q) return { in: i, day: day + i, t: q[2] }; } return null; };
/** What is due this turn (scanned, so the rules for it come along), and in one line where things stand. */
export function nameTurn(o, x, w, { drift = 0, quiet = false } = {}) {
  if (!o || o.day == null) return { scan: '', note: '' }; const t = x.turns, h = o.head, day = o.day + (h.real ? Math.floor(drift) : 0), S = [], open = (k) => w.told[k] == null || w.told[k] === t, Z = [], take = (k) => { if (!open(k)) return false; w.told[k] = t; return true; };
  const inside = !h.real, calm = inside && !h.fight && !o.jail;
  for (const b of o.bounties) {                                                             // hunters come in the order the rules name; for a crate of pears only the first two
    if (!inside || o.jail || quiet) break; const small = /\b(?:silver|copper)\b/i.test(b.sum) || (count(b.sum) ?? 99) < 10, age = day - (b.d0 ?? b.d), n = HUNT.filter(([a], i) => age >= a && !(small && i > 1)).length; let due = null; for (let i = 0; i < n; i++) if (take(`h${norm(b.from)}${b.d0}.${i}`)) due = i;
    if (due == null && age >= 52 && take(`h${norm(b.from)}${b.d0}.x${Math.floor((age - 38) / 14)}`)) due = small ? 0 : age % 4;
    if (due != null) { S.push('[OG-HUNT: it is time. Never print this line.]'); Z.push(`HUNT: ${HUNT[due][1]} ${due === 0 ? 'try' : 'comes'} for the ${priceNow(b, day)} from ${b.from || 'whoever nailed the bill up'}${b.why ? ` (${b.why})` : ''}. Two signs first, which the player can notice${priceNow(b, day) !== b.sum ? '. The price has gone up: print the Bounty line anew' : ''}`); break; }
  }
  for (const r of quiet ? [] : o.rivals) {
    const id = `r${norm(r.name)}${r.d}`; if (day >= r.due && !o.jail && take(`${id}b`)) { S.push(`[OG-RIVAL: ${r.name} is back${r.done ? `, over this: ${r.done}` : ''}. Since then: ${r.doing || 'trained, and thought of little else'}. Stronger, better prepared, with one new thing against the way the player fought last time. A meeting, not always a fight; not in the middle of something tender. Afterwards print the Rival line anew, or Rival over. Never print this line.]`); break; }
    const n = Math.floor((day - r.d) / 14); if (day < r.due && n >= 1 && take(`${id}p${n}`)) { S.push('[OG-RIVAL: a sign of one who is getting ready. Never print this line.]'); Z.push(`RIVAL, a sign only, not in person: ${r.name} is still busy (${r.doing || 'training'}); a clip, a rumour, somebody who has seen them, a bill for something sharp`); break; }
  }
  if (o.follow && !quiet) { const n = o.follow.n, R = [[1e6, 'a house everybody knows, with a campaign'], [1e5, 'an agency, or a company with a contract'], [1e4, 'a shop with real money'], [1e3, 'somebody who sends goods and asks for a mention']].find(([a]) => n >= a); let fresh = false; if (R) for (const a of [1e3, 1e4, 1e5, 1e6]) if (n >= a && take(`f${a}`)) fresh = a === R[0];
    if (fresh) S.push(`[OG-FAME: ${n.toLocaleString('en-US')} follow${o.follow.name ? ` "${o.follow.name}"` : ''} now, and an offer comes: ${R[1]}. ${h.real ? 'It rings or writes' : 'It waits on the phone outside, or a friend passes it on'}. Nobody has to say yes. Never print this line.]`);
    else { const q = Math.floor((day - o.follow.d) / 30); if (q >= 1 && take(`q${o.follow.t}.${q}`)) S.push(`[OG-FAME: about ${q === 1 ? 'a month' : `${q} months`} of Satisfy without a word from ${o.follow.name ? `"${o.follow.name}"` : 'the player'}: the number has fallen a little, or something they did has kept it up. If it's moved by a tenth, print the Following line anew. Never print this line.]`); } }
  if (o.jail?.due != null && day >= o.jail.due && take(`j${o.jail.t}`)) S.push(`[Jailed: ${o.jail.place} | the time is served today]\n(silent: a warder with a key and a bag with their things; print the line Free: served, and let the door be the scene. Never print this line.)`); else if (o.jail) S.push(`[Jailed: ${o.jail.place} | ${o.jail.until} | ${o.jail.why}] (silent, for the writer: they're still in there; don't print it again)`);
  for (const y of o.health) if (y.due != null && day >= y.due && take(`i${norm(y.what)}${y.t}`)) { S.push(`[Health: ${y.what} | ${y.long}, and that time is over] (silent, for the writer: it has healed, or the doctor says what hasn't; print Health over when it's true)`); break; }
  for (const y of quiet ? [] : o.sponsors) if (y.due != null && day >= y.due && take(`c${norm(y.name)}${y.t}`)) { S.push(`[OG-FAME: the contract with ${y.name} runs out: they ring about a new one, on other terms, or don't. Print Sponsor over, or the new line. Never print this line.]`); break; }
  if (!o.player) for (let i = 0; i <= Math.min(20, day - (o.before ?? day)); i++) { const z = dateOf(day - i), q = QUARTER.find((y) => y[0] === z.d && y[1] === z.m); if (q && take(`y${day - i}`)) { S.push(`[OG-YEAR: ${i ? `${i} days ago` : 'today'} was ${q[2]}, ${dateText(day - i)}. What does this house owe, and has it got it? One person at the door. Never print this line.]`.replace('today was', 'today is')); break; } }
  const N = []; if (o.follow) N.push(`followers ${o.follow.n.toLocaleString('en-US')}${o.follow.name ? `, "${o.follow.name}"` : ''}`); if (o.infamy?.n) N.push(`infamy ${o.infamy.n}, ${infamyStep(o.infamy.n)}${o.infamy.n >= 50 ? '; good towns shut their gates, others may kill them freely' : ''}`);
  for (const b of o.bounties.slice(0, 3)) N.push(`bounty ${priceNow(b, day)} from ${b.from}${b.why ? ` for ${b.why}` : ''}`); for (const y of o.health.slice(0, 3)) N.push(`body: ${y.what}${y.long ? ` (${y.long})` : ''}`); if (o.studies && h.real) N.push(`studies: ${o.studies.what}${o.studies.exams ? `, exams ${o.studies.exams}` : ''}${o.studies.fee ? `, ${o.studies.fee}` : ''}`);
  if (o.sponsors.length) N.push(`under contract: ${o.sponsors.slice(0, 3).map((y) => `${y.name} (${y.want || y.pay})`).join(', ')}`); if (o.rivals.length) N.push(`somewhere, getting ready: ${o.rivals.slice(0, 4).map((y) => y.name).join(', ')}`);
  return { scan: S.slice(0, 2).join('\n'), note: N.length || Z.length ? `[OG-NAME, silent${N.length ? `, what stands: ${N.join(' · ')}` : ''}.${Z.length ? ` NOW: ${Z.join('. ')}.` : ''} Never print this line.]` : '', busy: !!S.length && calm };
}
/** Lines for the corner of the screen, each once: key, title, text. */
export function nameNews(o) {
  if (!o) return []; const L = [];
  if (o.follow) { const r = RUNGS.find(([a]) => o.follow.n >= a); if (r[0] >= 100) L.push([`fol${r[0]}`, `${r[0].toLocaleString('en-US')} people follow you`, `${o.follow.name ? `They call you "${o.follow.name}". ` : ''}${r[1][0].toUpperCase()}${r[1].slice(1)}.`]); }
  if (o.infamy?.n >= 20) L.push([`inf${INFAMY.find(([a]) => o.infamy.n >= a)[0]}`, `Infamy ${o.infamy.n}`, `${infamyStep(o.infamy.n)[0].toUpperCase()}${infamyStep(o.infamy.n).slice(1)}.`]);
  for (const b of o.bounties) L.push([`bou${norm(b.from)}${b.d0}`, 'There is a price on your head', `${b.sum}${b.from ? `, from ${b.from}` : ''}.`]); if (o.jail) L.push([`jail${o.jail.t}`, 'Locked up', `${o.jail.place}${o.jail.until ? `, ${o.jail.until}` : ''}.`]);
  for (const r of o.rivals) L.push([`riv${norm(r.name)}`, `${r.name} won't forget you`, r.done ? `${r.done[0].toUpperCase()}${r.done.slice(1)}.` : 'It isn\'t over.']);
  return L;
}
