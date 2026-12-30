// Reading the chat and keeping the player's build. Pure functions: no page access, so they can be tested alone.
import { CLASSES, CAST, PLACES, ARCS, BEASTS, ITEMS, GUILDS, GTREE } from './data.js';
import { SPELLS } from './world-data.js';

export const stripMd = (s) => String(s ?? '')
  .replace(/\*\*|__/g, '')
  .replace(/(?<![\p{L}\d])\*([^*\n]+)\*(?![\p{L}\d])/gu, '$1')
  .replace(/`([^`\n]+)`/g, '$1');
export const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’`´]/g, "'").replace(/[‐-―]/g, '-').toLowerCase().replace(/\s+/g, ' ').trim();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (k) => new RegExp(`(?:^|[^a-z0-9])${escRe(k)}(?![a-z0-9])`);
const byLen = (a, b) => b[0].length - a[0].length;

// ---------------------------------------------------------------- people, places, beasts
const NAMES = new Map();
CAST.forEach((c, i) => NAMES.set(norm(c.n), i));   // full names first, so a nickname never beats them
CAST.forEach((c, i) => { for (const a of [c.n, ...c.k]) { const k = norm(a); if (k.length > 1 && !NAMES.has(k)) NAMES.set(k, i); } });
const PEOPLE = [...NAMES].sort(byLen).map(([k, i]) => [word(k), i, k]);
/** "Khan (tired)" -> Khan. A person has to stand at the front of the text; "a friend of Khan" is nobody we know. */
const KNOWN = new Map();
export function whoIs(text) {
  const k = String(text ?? ''); if (KNOWN.has(k)) return KNOWN.get(k); if (KNOWN.size > 5000) KNOWN.clear();      // the same few names stand in every header of a long chat
  const r = findWho(text); KNOWN.set(k, r); return r;
}
function findWho(text) {
  const same = NAMES.get(norm(text)); if (same != null) return CAST[same];
  const raw = norm(String(text ?? '').replace(/\([^)]*\)?/g, ' ')); if (NAMES.has(raw)) return CAST[NAMES.get(raw)];
  const s = raw.replace(/^(?:the|lady|lord|sir|king|queen|pope|duke|earl|commander|master|young|old|little) (?=\S)/, '');
  if (!s) return null;
  if (NAMES.has(s)) return CAST[NAMES.get(s)];
  for (const [re, i] of PEOPLE) { const m = s.match(re); if (!m || m.index !== 0) continue; if (/^'s?\s+\S/.test(s.slice(m[0].length))) break; return CAST[i]; }
  const job = String(text).match(/^\s*(?:the\s+)?((?:[a-z-]+\s+){1,2})([A-Z][\s\S]*)$/); if (job && !/\b(?:of|to|from|with|for|by|and|or|near|behind|beside|no|not|like|as|at|in|on)\b/.test(job[1])) return whoIs(job[2]);   // "the farmer Piaro"
  const own = String(text).replace(/\([^)]*\)?/g, ' ').match(/['’‘`´]s?\s+(?:[^A-Z]*\s)?([A-Z][\s\S]*)$/); return own ? whoIs(own[1]) : null;   // "Brock's six friends" aren't Brock, "Grid's sister Sehee" is Sehee
}
/** The name to put under a face: the one the header uses, if it's another name of the same person ("Shin Youngwoo", "Erina"). */
export function shown(text, who) {
  if (!who) return String(text ?? ''); const t = String(text ?? '').replace(/\([^)]*\)?/g, ' ').trim(), a = [who.n, ...who.k].filter((k) => norm(k) === norm(t.slice(0, k.length)) && !/^[\p{L}\p{N}]/u.test(t.slice(k.length))).sort((x, y) => y.length - x.length)[0];
  if (!a) return who.n; const N = norm(who.n).split(' '); return norm(a).split(' ').some((w) => N.includes(w)) ? who.n : t.slice(0, a.length);
}
const PNAMES = new Map(PLACES.map((p, i) => [`${p.e || ''}|${norm(p.n)}`, i]));
const PKEYS = PLACES.flatMap((p, i) => [p.n, ...p.k].map((k) => [norm(k), i])).filter(([k, i]) => (PNAMES.get(`${PLACES[i].e || ''}|${k}`) ?? i) === i).filter(([k]) => k.length > 2).sort(byLen).map(([k, i]) => [word(k), i]);
/** "Yura's home" means another house in another arc: such names only count in the arcs they belong to. */
const GKEYS = PLACES.flatMap((p, i) => (p.g || []).map((k) => [word(norm(k)), i]));
const REALWORLD = /real world|\bjapan\b|\btokyo\b|\bkorea\b|\bseoul\b|outside the game/i;
/** Reads "Satisfy → West Continent → Winston → East Street" from the smallest part to the largest. */
/** The arcs after the hammer: 'W' the copied worlds (arc 51), 'R' two hundred years later, on an Earth with gates (52 and on). '' = the story everybody knows. */
export const eraOf = (arc) => (arc >= 52 ? 'R' : arc === 51 ? 'W' : '');
export function readPlace(line, arc = null) {
  const parts = String(line ?? '').replace(/^\[|\]$/g, '').split(/\s*(?:→|->|›|»)\s*/).filter(Boolean);
  const later = eraOf(arc) === 'R', real = !later && REALWORLD.test(parts.slice(0, 3).join(' '));
  let strong = null, weak = null;
  for (const seg of [...parts].reverse()) {
    const s = norm(seg);
    for (const [re, i] of PKEYS) {
      const p = PLACES[i];
      if (!!p.e !== later || (!later && (p.m !== 'satisfy') !== real) || !re.test(s)) continue;
      if (p.w) weak ??= p; else { strong = p; break; }
    }
    if (!strong && real) for (const [re, i] of GKEYS) if (re.test(s) && (!arc || (arc >= PLACES[i].a[0] && arc <= PLACES[i].a[1]))) { strong = PLACES[i]; break; }
    if (strong) break;
  }
  const all = norm(line);
  const fallback = PLACES.find((p) => p.n === (later ? 'Pearl Island' : real ? 'Two worlds' : /\bhell\b/.test(all) ? 'Hell' : /asgard|heaven/.test(all) ? 'Asgard' : /\beast\b/.test(all) ? 'Red ships and tea roads' : 'Village square'));
  return { parts, real, place: strong || weak || fallback, known: !!strong, map: (strong || weak || fallback).m };
}
export function beastPic(name) { const s = norm(name); const k = Object.keys(BEASTS).sort((a, b) => b.length - a.length).find((b) => s.includes(norm(b))); return k ? BEASTS[k] : null; }
export const arcByNo = (n) => ARCS.find((a) => a[0] === n) || null;
/** The picture that fits the arc; clothes from the real world are used only out there. */
export function chooseLook(person, arc, real) {
  const f = person?.f || []; if (!f.length) return null;
  const a = arc || 1, fits = (x) => a >= x[0] && a <= x[1], gap = (x) => (x[1] < a ? a - x[1] : 100 + x[0] - a);   // an older picture before a later one
  const pool = f.filter((x) => !!x[2] === !!real), use = pool.length ? pool : f;
  return use.filter(fits).pop() || [...use].sort((x, y) => gap(x) - gap(y))[0];
}
/** Which of the looks by arc fits now: its place in the list. */
export const lookIdx = (person, arc) => { const L = person?.looks || [], a = arc || 1, i = L.findIndex((l) => a >= l[0] && a <= l[1]); return i >= 0 ? i : L.length && a > L[L.length - 1][1] ? L.length - 1 : 0; };
/** What somebody carries in this arc, and how they fight with it. Nothing for arcs in which nobody knows. */
export const gearNow = (person, arc) => (person?.gr || []).find((g) => (arc || 1) >= g[0] && (arc || 1) <= g[1]) || null;
export const lookText = (person, arc) => person?.looks?.[lookIdx(person, arc)]?.[2] || '';
/** Every era of a person: the picture that belongs to it, or else the nearest one from an earlier arc, or a later one. */
export function eraLooks(person) {
  const L = person?.looks || [], F = (person?.f || []).filter((x) => !x[2]);
  return L.map((l, i) => {
    const mine = F.filter((x) => (x[0] >= l[0] && x[0] <= l[1]) || (i === 0 && x[0] <= l[0]));
    return { from: l[0], to: l[1], text: l[2], body: l[3] || '', pic: mine.pop() || chooseLook({ f: F }, l[0], false) };
  });
}

// ---------------------------------------------------------------- header
const field = (h, label) => { const m = h.match(new RegExp(`^[ \\t>*_]*(?:${label})[ \\t*_]*:[ \\t*_]*(.+)$`, 'im')); return m ? m[1].replace(/\*\*|__/g, '').trim() : ''; };
const HEADER_FIELD_RE = /^[ \t>*_]*(?:Day\s+\d+|◆|Arc|Source|Objective|Identity|Class|Level|Lv|Vitals|Stats|Special\s*Stats?|Special\s*Traits?|Skills?|Gear|Bag|Titles?|Purse|Quests?|Party|Guild|Crafts?|Standing|Cast|Threads?|Modes?|Holdings?)\b[ \t*_]*[:|]/i;
/** Reads a header field that may wrap onto continuation lines before the next header label (e.g. a long Skills line). */
function multiField(h, label) {
  const lines = String(h ?? '').split('\n');
  const re = new RegExp(`^[ \\t>*_]*(?:${label})[ \\t*_]*:[ \\t*_]*(.*)$`, 'i');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    const parts = [m[1].replace(/\*\*|__/g, '').trim()];
    for (let j = i + 1; j < lines.length; j++) {
      const raw = lines[j].replace(/^[ \t>*_]+/, '').trim();
      if (!raw || /^\*{3}|^###/.test(raw) || HEADER_FIELD_RE.test(lines[j]) || /^[A-Za-z][A-Za-z ]{1,22}:\s/.test(raw)) break;
      const hasFieldAfter = lines.slice(j + 1).some((l) => HEADER_FIELD_RE.test(l));
      const prevEndedSep = /[·•,;|]\s*$/.test(parts[parts.length - 1] || '');
      const startsSep = /^[·•,;|]/.test(raw);
      if (!hasFieldAfter && !prevEndedSep && !startsSep) break;
      parts.push(raw.replace(/\*\*|__/g, '').trim());
    }
    return parts.filter(Boolean).join(' ').trim();
  }
  return '';
}
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const num = (s) => Number(String(s).replace(/[−–]/g, '-'));
const EMPTY = /^(?:none|no class|classless|undecided|unclassed|unassigned|undiscovered|unknown|nothing|nobody|no one|alone|empty|[–—-]|n\/a)\b/i;
const list = (s, by = /\s*[,;]\s*|\s+·\s+/) => (!s || EMPTY.test(s) ? [] : splitOut(s, by).map((x) => x.trim()).filter(Boolean));
/** Splits at commas, but not inside brackets. */
function splitOut(s, by) { const keep = []; const t = s.replace(/\([^)]*\)|\[[^\]]*\]/g, (m) => `${m[0] === '[' ? '\u0003' : ''}\u0001${keep.push(m) - 1}\u0002`); return t.split(by).map((x) => x.replace(/\u0003?\u0001(\d+)\u0002/g, (_, i) => keep[i])); }
/**
 * The things on a line: skills, gear, the bag, titles. Some stories part them with a dot, and then a comma belongs to a name ("Dry Bread · Sky, Folded (Rare)").
 * Others part them with commas: there only the names the chat has shown whole (`whole`) stay in one piece.
 */
export function things(s, whole = null) {
  if (!s || EMPTY.test(s)) return [];
  const keep = [], hide = (m) => `\u0001${keep.push(m) - 1}\u0002`, show = (x) => { while (x.includes('\u0001')) x = x.replace(/\u0001(\d+)\u0002/g, (_, i) => keep[i]); return x.trim(); };
  const P = (whole ? s.replace(whole, hide) : s).replace(/\([^)]*\)|\[[^\]]*\]/g, hide).split(/\s*[;·•|]\s*/).map((x) => x.trim()).filter(Boolean);
  const dots = P.filter((x) => !/^\p{L}[\p{L} '’]{2,23}:\s/u.test(x)).length > 1;                       // "A, B, C · Warehouse: D, E" is a list with commas
  return P.flatMap((x) => {
    const C = x.split(/\s*,(?!\d{3}\b)\s*/).filter(Boolean);
    return !dots || C.length !== 2 || /(?:[x×]\s?\d+|\u0002)$/i.test(C[0]) || C.some((y) => /^\d+\s?[x×]\s/i.test(y)) ? C : [x];
  }).map(show).filter(Boolean);
}
const bareName = (x) => x.replace(/\s*\([^)]*\)\s*$/, '').trim();
/** Notes names with a comma in them where the chat shows them whole: at the head of a window, or in bold in front of their rating. */
function learnNames(names, text) {
  const t = String(text ?? ''); if (!t.includes(',')) return;
  for (const re of [/\[[ \t*_]*(?:Skill (?:created|awakened|unlocked|fused|learn(?:ed|t)|acquired)|Spell learn(?:ed|t)|Titles?(?: acquired| gained| earned)?|Loot|Crafted|Item|Appraised|Drop|Acquired|Obtained|Won|Recovered)[ \t*_]*:[ \t*_]*([^|\]\n]*,[^|\]\n]*)\|/gi, /\*\*([^*\n]{2,60})\*\*\s*\((?:Normal|Common|Uncommon|Rare|Epic|Unique|Legendary|Myth|Growth|Secret)\b/gi]) for (const m of t.matchAll(re)) learnName(names, m[1]);
}
function learnName(names, x) { const n = bareName(stripMd(x)); if (n.includes(',') && n.length < 61 && !/[()\[\]·;]|[x×]\s?\d|\d\s?[x×]\s/i.test(n)) names.set(norm(n), n); }
/** One pattern that finds them all, the longest first. */
const wholeOf = (names) => (names.size ? new RegExp(`(?<![\\p{L}\\d])(?:${[...names.values()].sort((a, b) => b.length - a.length).map((n) => n.split(/\s*,\s*/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*,\\s*')).join('|')})(?![\\p{L}\\d])`, 'giu') : null);
/** "1,204" and "1.204" are thousands, "31,5" is thirty-one and a half; "−3" is minus three. */
const figure = (s) => { const t = String(s ?? '').trim().replace(/^[−–]/, '-'); return /^-?\d{1,3}(?:[.,]\d{3})+$/.test(t) ? Number(t.replace(/[.,]/g, '')) : parseFloat(t.replace(',', '.')); };
/** "73 → -1" says what it was and what it is: only what it is counts. */
const settled = (s) => { let t = String(s ?? ''), u; do { u = t; t = t.replace(/[-−–+]?\d[\d.,]*\s*%?\s*(?:→|->|➜|=>)\s*(?=(?:Lv\.?\s*)?[-−–+]?\d)/gi, '').replace(/\bLv\.?\s*(?=Lv\b)/gi, ''); } while (t !== u); return t; };
function gauge(line, label) {
  const m = settled(line).match(new RegExp(`\\b(?:${label})\\s*:?\\s*([-−–]?\\d[\\d.,]*)\\s*(?:%|\\/\\s*(\\d[\\d.,]*))?`, 'i'));
  if (!m) return null;
  const n = (x) => figure(x.replace(/[.,]+$/, '')), a = n(m[1]), b = m[2] && n(m[2]);
  return clamp(Math.round(b ? a / b * 100 : a), 0, 100);
}
/** A level as the header writes it: "Lv 73", "Lv. −1", "Level 0". Levels below one exist: a failed quest takes them, and Pagma's Book starts there. */
const LV = /\b(?:Lvl?\.?|Level)\s*:?\s*([-−–]?\d[\d,]*)/i, LVCUT = /\b(?:Lvl?\.?|Level)\s*:?\s*[-−–]?\d.*$/i;
const level = (s) => { const m = settled(s).match(LV); return m ? Number(m[1].replace(/,/g, '').replace(/^[−–]/, '-')) : null; };
const gauges = (s) => ({ hp: gauge(s, 'HP'), mp: gauge(s, 'MP|Mana'), sp: gauge(s, 'SP|Stamina') });
export const BASE_STATS = ['STR', 'AGI', 'STA', 'INT', 'DEX'];
export const STATS = ['STR', 'AGI', 'STA', 'INT', 'DEX', 'LUK'];
export const STATINFO = { STR: ['Strength', 'Heavier blows, heavier gear, heavier doors.'], AGI: ['Agility', 'You go first, dodge more and arrive on time.'], STA: ['Stamina', 'Longer SP bar, thicker skin, fewer naps.'], INT: ['Intelligence', 'Longer MP bar, stronger magic, better questions.'], DEX: ['Dexterity', 'Better crafting ratings, aim, traps and stitches.'], LUK: ['Luck', 'Rarer loot, odd meetings, coins on the ground.'] };
/** Special stats from Satisfy: earned through deeds, titles, and classes — shown, never bought with free stat points. */
export const SPECIAL_INFO = {
  Composure: ['CMP', 'Bad states catch less often and pass sooner.'],
  Indomitable: ['IND', 'Part of a blow may not count, likelier at low HP.'],
  Dignity: ['DIG', 'Presence others cannot push down; lesser foes yield.'],
  Insight: ['INS', 'Finds the weak point, smells risk, reads people.'],
  Persistence: ['PER', 'Tires late, carries more, stays steady under strain.'],
  'Fighting Spirit': ['FSP', 'The lower the health, the harder the blow and clearer the head.'],
  'Good Luck': ['GLK', 'Fortune beyond plain luck; bends events once it climbs high.'],
  Courage: ['CRG', 'Attack and defence rise together; fear fails to stick.'],
  Charm: ['CHM', 'People lean in, doors open easier, first impressions hold.'],
  Nobility: ['NOB', 'High society listens; blood and standing carry weight.'],
  'Demonic Power': ['DEM', 'Beasts of hell know your voice and draw nearer.'],
  Goodness: ['GOD', 'Healing reaches further; lies come out crooked.'],
  Dominance: ['DOM', 'Authority over the dead and bound spirits.'],
  'Political Power': ['POL', 'Land, trade and ministers run cleaner under your hand.'],
  'Super Sensitivity': ['SEN', 'Senses every move within ten metres a breath ahead.'],
  Deity: ['DEI', 'Divine authority; every ten points awakens a power.'],
  'Fighting Energy': ['FEN', 'Builds in combat from 10 to 100, raising body stats with it.'],
  Willpower: ['WIL', 'Will that bends the world and strikes past resistance.'],
  Prayer: ['PRY', 'Strength answered from believers’ faith.'],
};
export const SPECIAL_NAMES = Object.keys(SPECIAL_INFO);
const SPECIAL_MAP = new Map([
  ...SPECIAL_NAMES.map((n) => [norm(n), n]),
  ['divinity', 'Deity'],
  ['good fortune', 'Good Luck'],
]);
const NON_SPECIAL_RE = /^(?:str|agi|sta|int|dex|luk|strength|agility|stamina|intelligence|dexterity|luck|free|free points?|free stat points?|points?|stat points?|skill points?|unspent|unspent points?|available|remaining|left|total|sum|bonus|base|max|hp|mp|sp|ap|cp|dp|atk|def|exp|xp|lv|lvl|level|rank|gold|silver|copper|stats?|special|special stats?|special traits?|none|n\/a)$/i;
export function canonSpecial(name) {
  const clean = stripMd(name).replace(/^(?:special\s+(?:stats?|traits?)|special)\s*:\s*/i, '').replace(/[.!]+$/, '').trim();
  if (!clean || clean.length > 36 || NON_SPECIAL_RE.test(clean)) return '';
  return SPECIAL_MAP.get(norm(clean)) || clean;
}
const SPECIAL_KNOWN_RE = new RegExp(`^(${[...SPECIAL_MAP.keys()].sort((a, b) => b.length - a.length).map(escRe).join('|')})(?:\\s+stat)?\\s*(?:(?::\\s*)?([-−–]?\\d+)\\s*(?:→|->|➜|=>)\\s*([-−–]?\\d+)|(?:has\\s+(?:risen|increased|grown|dropped|fallen)|rose|increased|gained|lost)\\s+(?:by\\s+)?([+\\-−–]?\\d+)|([+\\-−–]\\s*\\d+)|:\\s*([-−–]?\\d+))$`, 'i');
function parseSpecialLine(line, allowUnknown = true) {
  const out = {};
  if (!line || EMPTY.test(line)) return out;
  const clean = settled(String(line).replace(/(\d)[,.](?=\d{3}\b)/g, '$1'));
  for (const seg of clean.split(/\s*[·|;,]\s*/)) {
    const s = seg.replace(/\([^)]*\)/g, '').replace(/^(?:special\s+(?:stats?|traits?)|special)\s*:\s*/i, '').trim();
    if (!s) continue;
    const m = s.match(/^([A-Za-z][A-Za-z '’-]{1,32}?)\s*:?\s*([-−–]?\d+)(?:\s*\/\s*\d+)?$/);
    if (!m) continue;
    const raw = m[1].trim(), hit = SPECIAL_MAP.get(norm(raw));
    if (hit) { out[hit] = num(m[2]); continue; }
    if (allowUnknown && !NON_SPECIAL_RE.test(raw)) {
      const c = canonSpecial(raw);
      if (c) out[c] = num(m[2]);
    }
  }
  return out;
}

export function readFight(text) {
  const t = String(text ?? '').replace(/\r/g, '');
  const at = t.search(/###[ \t]*⚔\uFE0F?[ \t]*COMBAT(?![\s\S]*###[ \t]*⚔\uFE0F?[ \t]*COMBAT)/i);
  if (at < 0) return null;
  const rows = t.slice(at).split(/\n[ \t]*\*{3}[ \t]*(?:\n|$)/)[0].split('\n').slice(1).map((l) => l.replace(/^[ \t>*_-]+|\*\*/g, '').trim()).filter(Boolean);
  const out = { rows: [], notes: [] };
  for (const l of rows) {
    const m = l.match(/^(.{1,60}?)\s*(?:[—–|]|:|\s-\s|·)\s*(.*\bHP\b.*)$/i);
    if (m) out.rows.push({ name: m[1].trim(), who: whoIs(m[1]), beast: beastPic(m[1]), ...gauges(m[2]), note: m[2].split(/\s*[·|—]\s*/).filter((x) => x && !/\b(?:HP|MP|SP)\b/.test(x)).join(' · ') });
    else out.notes.push(l);
  }
  return out;
}
const GNAMES = GUILDS.map((g) => [norm(g.n), g]).flatMap(([k, g]) => (/ (?:guild|army)$/.test(k) ? [[k, g], [k.replace(/ (?:guild|army)$/, ''), g]] : [[k, g]]));
export const findGuild = (name) => { const s = norm(name).replace(/^the /, '').replace(/ guild$/, ''); return GNAMES.find(([k]) => k === s || k === norm(name))?.[1] || null; };
export const GSKILLS = new Map(GTREE.flatMap(([b, L]) => L.map(([n, e]) => [norm(n), { n, e, b }])));
export const MOODS = ['splitting', 'sour', 'fair', 'warm', 'glowing'];
/** "Guild: Third Shift · Lv 2 (40%) · recruit · members 44 · funds 3 weeks · mood warm · Rally, Good Beds" */
export function readGuild(line) {
  if (!line || EMPTY.test(line) || /^[–—-]/.test(line)) return null;
  const P = splitOut(line, /\s*[·|]\s*/).map((x) => x.trim()).filter(Boolean), g = { name: P.shift(), lv: 1, xp: 0, rank: '', members: '', funds: '', mood: '', skills: [], other: [] };
  const own = g.name.match(/^(.*?)\s*\(([^)]*)\)$/); if (own) { g.name = own[1]; P.push(own[2]); }
  for (const x of P) {
    let q;
    if ((q = x.match(/^(?:Lv\.?|Level)\s*(\d+)\D*(\d+(?:\.\d+)?)?/i))) { g.lv = clamp(Number(q[1]), 1, 10); g.xp = clamp(Number(q[2] || 0), 0, 100); }
    else if (/\bmembers?\b/i.test(x) && /\d/.test(x)) g.members = (x.match(/\d[\d,.]*/) || [''])[0];
    else if (/\bfunds?\b|treasury|\bweeks?\b/i.test(x)) g.funds = x.replace(/^(?:funds?|treasury)\s*:?\s*(?:for\s+)?/i, '').trim();
    else if ((q = MOODS.find((m) => new RegExp(`\\b${m}\\b`, 'i').test(x))) || /^mood/i.test(x)) g.mood = q || x.replace(/^mood\s*:?\s*/i, '');
    else {
      const L = splitOut(x.replace(/^(?:guild )?skills?\s*:?\s*/i, ''), /\s*[,;]\s*/).map((s) => s.trim()).filter(Boolean), hit = L.filter((s) => GSKILLS.has(norm(s.replace(/\s*\([^)]*\)$/, ''))));
      if (hit.length) g.skills.push(...L.map((s) => s.replace(/\s*\([^)]*\)$/, ''))); else if (/^(?:guild )?skills?\b/i.test(x)) { if (!EMPTY.test(L[0] || 'none')) g.skills.push(...L); } else if (!g.rank) g.rank = x.replace(/^rank\s*:?\s*/i, ''); else g.other.push(x);
    }
  }
  g.who = findGuild(g.name); return g;
}
// ---------------------------------------------------------------- what's yours, how the world is set, how far above the ground you stand
const KINDS = [['pet', /\b(?:pet|familiar|hatchling|kitten|cat|dog|owl)\b/i], ['mount', /\b(?:mount|horse|mule|pony|camel|lizard|griffon|wyvern|skiff|steed|wolf|hart|airship|ship|boat|carriage|cart)\b/i], ['shop', /\b(?:shop|store|smithy|forge|workshop|stall|tavern|inn|restaurant|clinic|bakery|studio|caf[eé])\b/i], ['land', /\b(?:land|village|town|city|barony|county|earldom|duchy|kingdom|empire|fort|castle|territory|island)\b/i], ['home', /\b(?:home|house|room|flat|apartment|cottage|tower|villa|hut|hall|cellar|capsule)\b/i]];
/** "The Crooked Nail (shop: Winston, open, spoken of) · Grey (mount: griffon, fed)" */
export function readHoldings(line) {
  return list(line, /\s*[·;|]\s*/).map((x) => {
    const m = x.match(/^(.*?)\s*\(([^)]*)\)\s*$/), n = (m ? m[1] : x).trim(), d = (m ? m[2] : '').trim(), k = d.match(/^(shop|home|land|mount|pet)\s*[:,]\s*/i);
    return { n, k: (k ? k[1].toLowerCase() : (KINDS.find(([, re]) => re.test(d)) || KINDS.find(([, re]) => re.test(n)) || ['home'])[0]), d: k ? d.slice(k[0].length).trim() : d };
  }).filter((x) => x.n);
}
export const SETTING = { people: ['off', 'low', 'medium', 'high'], contact: ['off', 'low', 'medium', 'high'], news: ['low', 'medium', 'high'], quests: ['low', 'medium', 'high'], story: ['far', 'near', 'centre'], danger: ['soft', 'fair', 'brutal', 'nightmare', 'hell'], levels: ['satisfy', 'quick', 'free'], romance: ['off', 'slow', 'open'] };
export const SETDEF = { people: 'medium', contact: 'medium', news: 'medium', quests: 'medium', story: 'near', danger: 'fair', levels: 'satisfy', romance: 'open' };
/** Single-choice option axes from the card's [MODE] entries and page 12. */
export const MODE_SELECT = {
  tone: { def: 'dub', opts: ['dub', 'slapstick', 'serious', 'drama'], tokens: { slapstick: 'Slapstick', serious: 'Serious', drama: 'Drama' } },
  mouth: { def: 'normal', opts: ['clean', 'normal', 'unhinged'], tokens: { clean: 'Clean', unhinged: 'Unhinged' } },
  agency: { def: 'balanced', opts: ['strict', 'balanced', 'storyteller'], tokens: { strict: 'Strict', storyteller: 'Storyteller' } },
  pov: { def: 'standard', opts: ['standard', 'first'], tokens: { first: 'First person' } },
  length: { def: 'normal', opts: ['normal', 'short'], tokens: { short: 'Short' } },
  syswin: { def: 'standard', opts: ['standard', 'quiet'], tokens: { quiet: 'Quiet system' } },
  meters: { def: 'always', opts: ['always', 'quiet'], tokens: { quiet: 'quiet meters' } },
  track: { def: 'linked', opts: ['linked', 'isolated'], tokens: { isolated: 'isolated' } },
};
/** Combinable multi-select modes from the card's [MODE] entries and page 12. */
export const MODE_FLAGS = {
  cowriter: { g: 'play', tok: 'Co-writer', rx: /\bco-?writer\b/i },
  duo: { g: 'play', tok: 'Duo', rx: /\b(?:duo|party|group play)\b/i },
  watch: { g: 'play', tok: 'Watch', rx: /\b(?:watch|theatre|theater)\b/i },
  observer: { g: 'play', tok: 'Observer', rx: /\bobserver\b/i },
  reader: { g: 'who', tok: 'Reader', rx: /\b(?:reader|from our world|isekai)\b/i },
  npc: { g: 'who', tok: 'NPC', rx: /\bnpc\b(?!\s*[:=]?\s*(?:off|low|medium|high)\b)/i },
  possession: { g: 'who', tok: 'Possession', rx: /\bpossession\b/i },
  monster: { g: 'who', tok: 'Monster', rx: /\b(?:monster|demon|dragon|vampire)\b/i },
  boss: { g: 'who', tok: 'Boss', rx: /\b(?:boss|dungeon master|dungeon)\b/i },
  ego: { g: 'who', tok: 'Ego weapon', rx: /\b(?:ego weapon|voice)\b/i },
  loop: { g: 'who', tok: 'Loop', rx: /\bloop\b/i },
  trapped: { g: 'who', tok: 'No logout', rx: /\b(?:no logout|trapped)\b/i },
  producer: { g: 'about', tok: 'Producer', rx: /\b(?:producer|crafter|smithy)\b/i },
  guild: { g: 'about', tok: 'Guild', rx: /\b(?:guild|kingdom|lord)\b/i },
  sandbox: { g: 'about', tok: 'Sandbox', rx: /\bsandbox\b/i },
  slowburn: { g: 'about', tok: 'Slow burn', rx: /\bslow burn\b|(?<!\bno\s)\bromance\b(?!\s*[:=]?\s*(?:off|slow|open)\b)/i },
  realworld: { g: 'about', tok: 'Real World', rx: /\b(?:real world|outside)\b/i },
  history: { g: 'about', tok: 'History', rx: /\b(?:history|legends['’]? age)\b/i },
};
export const MODEDEF = {
  ...Object.fromEntries(Object.entries(MODE_SELECT).map(([k, v]) => [k, v.def])),
  ...Object.fromEntries(Object.keys(MODE_FLAGS).map((k) => [k, false])),
};
/** Ready-made mode mixtures from Page 12 of the card. */
export const MODE_PRESETS = [
  { id: 'reader', name: 'Isekai Reader', desc: 'You know the novel; foreknowledge ages as canon bends.', modes: { reader: true } },
  { id: 'monster', name: 'Monster Run', desc: 'Play on the other side — lair, instinct, food chain.', modes: { monster: true } },
  { id: 'loop', name: 'Brutal Loop', desc: 'Return on death with harsh odds and a twist every 5th loop.', modes: { loop: true }, set: { danger: 'brutal' } },
  { id: 'cozy', name: 'Cozy Crafter', desc: 'Sandbox workshop life, short turns, no main quest.', modes: { sandbox: true, producer: true, length: 'short' } },
  { id: 'deathgame', name: 'No Logout', desc: 'Lids stay shut, serious tone, Nightmare stakes.', modes: { trapped: true, tone: 'serious' }, set: { danger: 'nightmare' } },
  { id: 'slowburn', name: 'Slow Burn', desc: 'Adult romance focus, drama pacing, open hearts.', modes: { slowburn: true, tone: 'drama' }, set: { romance: 'open' } },
];
/** The settings a Modes line names, also in the words of version 4 and [MODE] Difficulty. */
export function readSet(modes) {
  const s = String(modes ?? '').toLowerCase().replace(/center/g, 'centre').replace(/\bnpcs?\b/g, 'people').replace(/\bletters?\b/g, 'contact'), o = {};
  for (const [k, L] of Object.entries(SETTING)) { const m = s.match(new RegExp(`\\b${k}\\s*[:=]?\\s*(${L.join('|')})\\b`)); if (m) o[k] = m[1]; }
  if (!o.people) { const m = s.match(/\b(closed|lonely|busy) roads\b/); if (m) o.people = { closed: 'off', lonely: 'low', busy: 'high' }[m[1]]; }
  if (!o.danger) {
    if (/\bhell mode\b/.test(s)) o.danger = 'hell';
    else if (/\bnightmare\b/.test(s)) o.danger = 'nightmare';
    else { const m = s.match(/\b(easy|hard)\b/); if (m) o.danger = m[1] === 'easy' ? 'soft' : 'brutal'; }
  }
  if (!o.romance) { const m = s.match(/\b(no romance|slow vows)\b/); if (m) o.romance = m[1] === 'no romance' ? 'off' : 'slow'; }
  return o;
}
/** The play, tone, premise, and focus modes a Modes line names. */
export function readModes(modes) {
  const s = String(modes ?? '').trim(), o = {};
  if (!s || /^(?:none|default|normal|clear)$/i.test(s)) return o;
  if (/\bslapstick\b/i.test(s)) o.tone = 'slapstick';
  else if (/\bserious\b/i.test(s)) o.tone = 'serious';
  else if (/\bdrama\b/i.test(s)) o.tone = 'drama';
  if (/\b(?:clean|no swearing)\b/i.test(s)) o.mouth = 'clean';
  else if (/\b(?:unhinged|feral)\b/i.test(s)) o.mouth = 'unhinged';
  if (/\bstrict\b/i.test(s)) o.agency = 'strict';
  else if (/\bstoryteller\b/i.test(s)) o.agency = 'storyteller';
  if (/\bfirst[- ]person\b/i.test(s)) o.pov = 'first';
  if (/\bshort\b/i.test(s)) o.length = 'short';
  if (/\bquiet system\b/i.test(s)) o.syswin = 'quiet';
  if (/\bquiet meters\b/i.test(s)) o.meters = 'quiet';
  if (/\bisolated\b/i.test(s)) o.track = 'isolated';
  else if (/\blinked\b/i.test(s)) o.track = 'linked';
  for (const [k, def] of Object.entries(MODE_FLAGS)) if (def.rx.test(s)) o[k] = true;
  return o;
}
/** The settings a player writes: a line of its own ("NPCs: high"), a Modes line, or a plain "set danger to soft". */
export function readAsk(text) {
  const s = String(text ?? ''), names = 'people|npcs?|contact|letters?|news|quests|story|danger|difficulty|levels|romance', vals = [...new Set(Object.values(SETTING).flat())].join('|') + '|center|easy|hard|hell mode', o = {};
  for (const m of s.matchAll(new RegExp(`(?:^|\\n)[ \\t>*-]*(${names})\\s*[:=]\\s*(${vals})\\b[^\\n]*`, 'gi'))) Object.assign(o, readSet(`${/^difficulty$/i.test(m[1]) ? 'danger' : m[1]} ${m[2]}`));
  for (const m of s.matchAll(/(?:^|\n)[ \t]*Modes?\s*:([^\n]*)/gi)) Object.assign(o, readSet(m[1]));
  for (const m of s.matchAll(new RegExp(`\\b(?:set|turn|put|make)\\s+(?:the\\s+)?(${names})\\s+(?:to\\s+)?(${vals})\\b`, 'gi'))) Object.assign(o, readSet(`${/^difficulty$/i.test(m[1]) ? 'danger' : m[1]} ${m[2]}`));
  return o;
}
/** The modes a player writes in chat: "Modes: Slapstick, Reader", "Modes: none", "Tone: Serious", or "Track Mode: isolated". */
export function readAskModes(text) {
  const s = String(text ?? ''), o = {};
  let clear = false;
  for (const m of s.matchAll(/(?:^|\n)[ \t>*-]*Modes?\s*:([^\n]*)/gi)) {
    const v = m[1].trim();
    if (/^(?:none|clear|default)$/i.test(v)) clear = true;
    else Object.assign(o, readModes(v));
  }
  for (const m of s.matchAll(/(?:^|\n)[ \t>*-]*Tone\s*[:=]\s*(dub|default|slapstick|serious|drama)\b/gi)) {
    const v = m[1].toLowerCase();
    o.tone = v === 'default' ? 'dub' : v;
  }
  for (const m of s.matchAll(/\bTrack\s+Mode\s*[:=]\s*(linked|isolated)\b/gi)) o.track = m[1].toLowerCase();
  return { modes: o, clear };
}
/** Legend, transcendent, half a god, god: read from the titles and the identity line. */
export function readDivine(s) {
  const big = (m) => { if (!m) return 0; const v = m[1].trim(), u = (m[2] || '').toLowerCase(), k = /^m/.test(u) ? 1e6 : /^(?:k|t)/.test(u) ? 1e3 : 1; return Math.round(k > 1 ? Number(v.replace(',', '.')) * k : Number(v.replace(/\D/g, ''))) || 0; };
  const t = String(s), at = '(?:^|[·,;|:(]\\s*)(?:an? |the )?', end = '\\s*(?=$|[·,;|()])', is = (w) => new RegExp(at + w + end, 'i').test(t);
  const o = { epics: Number(t.match(/\bEpics?:?\s*(\d+)/i)?.[1] || 0), believers: big(t.match(/\bBelievers:?\s*(\d[\d,.]*)\s*(million|m\b|thousand|k\b)?/i) || t.match(/(\d[\d,.]*)\s*(million|m|thousand|k)?\s+believers\b/i)), step: '' };
  o.step = is('(?:half[- ](?:an? )?god|demigod)') ? 'half a god' : o.believers || is('(?:god|goddess|deity)(?: of [^·,;|()]+)?') ? 'god' : is('transcendent') ? 'transcendent' : is('(?:living |\\d+(?:st|nd|rd|th) )?legend') || /\b(?:became|become|now) a legend\b/i.test(t) ? 'legend' : ''; return o;
}
export const guildPoints = (g) => Math.max(0, g.lv - g.skills.length);
const ID_META = /^(?:original|oc|custom|player|new\s+player|npc|native|born\s+here|human|elf|dwarf|orc|demon|vampire|dragon|male|female|man|woman|boy|girl|m|f|nb|non-?binary|unknown|none|n\/a|\d+\s*(?:y\/?o|yrs?|years?\s+old)?|age\s*\d+)$/i;
const ID_HANDLE_PRE = /^(?:known\s+(?:here\s+)?as|in\s+satisfy|satisfy|ign|player\s*id|game\s*id|id|handle|alias|aka)\s*:?\s+(.+)$/i;
const ID_OUTSIDE_PRE = /^(?:outside(?:\s+the\s+game)?|real(?:\s+name)?|irl)\s*:\s*(.+)$/i;
/** Resolves real name vs Satisfy handle from a header's Identity line (`RealName (Handle)`, `Grid (as Grid; outside: Shin Youngwoo)`, etc.). */
export function playerIdentity(h, fallbackName = '') {
  const fb = String(fallbackName || '').trim();
  const raw = String(h?.name || '').trim();
  const baseRaw = raw.replace(/\s*\([^)]*\)/g, '').trim();
  const parens = [...raw.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].trim()).filter(Boolean);
  const isYou = !baseRaw || /^you$/i.test(baseRaw);
  const canonName = h?.me?.n || '';
  const canonAliases = new Set((h?.me ? [h.me.n, ...(h.me.k || [])] : []).map(norm));

  let handle = '', outside = '';
  for (const parenRaw of parens) {
    const segs = parenRaw.split(/\s*[;,]\s*/).map((s) => s.trim()).filter(Boolean);
    const hasMetaSeg = segs.some((s) => ID_META.test(s) || /^\d+\b/.test(s));
    for (const seg of segs) {
      let q;
      if ((q = seg.match(ID_OUTSIDE_PRE))) { outside = q[1].trim(); continue; }
      if ((q = seg.match(ID_HANDLE_PRE))) { handle = q[1].trim(); continue; }
      if (/^as\s+\S/i.test(seg) || ID_META.test(seg) || /^\d+\b/.test(seg)) continue;
      if (segs.length > 1 && hasMetaSeg) continue;
      if (seg.split(/\s+/).length > 4) continue;
      if (canonName && canonAliases.has(norm(seg)) && norm(seg) !== norm(canonName)) {
        if (!outside) outside = seg;
      } else if (!handle) {
        handle = seg;
      }
    }
  }

  const base = canonName || (isYou ? fb || 'You' : baseRaw);
  const inGame = handle || base;
  const realWorld = outside || (isYou ? (fb && !/^you$/i.test(fb) ? fb : inGame) : base);
  const hud = h?.real ? realWorld : inGame;
  const other = h?.real ? inGame : realWorld;
  const sub = other && norm(other) !== norm(hud) && !/^you$/i.test(other) ? other : '';
  const rank = inGame || 'You';
  const aliasSet = new Set();
  for (const s of [baseRaw, base, handle, outside, inGame, realWorld, canonName, ...(h?.me?.k || [])]) {
    const k = norm(s);
    if (k && k !== 'you') aliasSet.add(k);
  }
  return { base, handle: handle || (canonName && outside ? canonName : ''), outside: realWorld, hud, sub, rank, aliases: [...aliasSet] };
}
/** Everything one message says about the world, or null if it carries no header. */
const HMEMO = new Map();
/** Reading a header costs a little; a long chat is read again at every turn, so each text is read once. */
export function readHeader(text, whole = null) {
  const s = String(text ?? ''), names = whole && s.search(whole) >= 0 ? whole : null, k = names ? `${s}\u0000${names.source}` : s;
  if (HMEMO.has(k)) return HMEMO.get(k);
  const h = parseHeader(s, names); if (HMEMO.size > 1500) HMEMO.clear(); HMEMO.set(k, h); return h;
}
/** Before 7.0 the card wrote OG-51 for "after the story"; the copied worlds always carry their name. */
const arcNo = (s) => { const n = Number((s.match(/OG-0?(\d+)/) || [])[1]) || null; return n === 51 && !/worlds without|cop(?:y|ies)|spin-?off/i.test(s) ? 50 : n; };
function parseHeader(text, whole = null) {
  const t = text.replace(/\r/g, '');
  if (/^\s*\[OG CATALOG PAGE\]/.test(t)) return null;
  const at = t.search(/###\s*WORLD\s*STATE\s*###(?![\s\S]*###\s*WORLD\s*STATE\s*###)/i);
  if (at < 0) return null;
  const h = t.slice(at).split(/\n[ \t]*\*{3}[ \t]*(?:\n|$)|\n###\s*⚔/)[0].slice(0, 8000);
  const lines = h.split('\n').slice(1).map((l) => l.replace(/^[ \t>*_]+/, '').trim()).filter(Boolean);
  const pl = lines.find((l) => l.startsWith('◆'));
  if (!pl) return null;
  const o = { place: pl.replace(/^◆\uFE0F?\s*/, ''), when: lines[0]?.startsWith('◆') ? '' : lines[0] || '', raw: lines };
  Object.assign(o, readPlace(o.place, arcNo(field(h, 'Arc'))), { line: o.place }); o.where = o.parts; 
  const w = o.when.split(/\s*\|\s*/); o.day = w[0] || ''; o.date = w[1] || ''; o.time = (w[2] || '').replace(/\s*in Satisfy/i, ''); o.outside = (w[3] || '').replace(/^Outside:\s*/i, '');
  const arc = field(h, 'Arc'); o.arc = arcNo(arc); o.arcName = arc.replace(/^OG-\w+\s*/, '');
  o.source = field(h, 'Source').replace(/^\[|\].*$/g, ''); o.objective = field(h, 'Objective');
  const id = field(h, 'Identity').split(/\s*·\s*/); o.name = (id[0] || '').trim(); o.about = id.slice(1).join(' · ');
  const isOrig = /\(\s*(?:original|oc|custom)\b/i.test(o.name);
  o.canon = !isOrig && (/\bas\s+\S/i.test(o.name) || (!/^you$/i.test(o.name) && !!whoIs(o.name))); o.me = o.canon ? whoIs(o.name) : null;
  const cl = settled(field(h, 'Class')).replace(/^.*(?:→|->|➜|=>)\s*/, ''), clClean = cl.replace(/\[[^\]]*\]/g, ''); o.classLine = cl;          // "Warrior → Pagma's Successor": the second one is the class
  o.lv = level(clClean) ?? level(field(h, 'Level|Lv')) ?? 1; o.noLv = level(clClean) == null && level(field(h, 'Level|Lv')) == null; o.xp = clamp(Number((clClean.match(/(\d+(?:\.\d+)?)\s*%/) || [])[1] ?? 0), 0, 100);
  o.classes = clClean.replace(/\([^)]*\)/g, '').split(/\s*(?:·|\+|\/|,|;)\s*/).map((x) => x.replace(LVCUT, '').replace(/^\s*second(?: class)?:?\s*/i, '').replace(/\s+/g, ' ').trim()).filter((x) => x && !EMPTY.test(x));
  const v = field(h, 'Vitals'); Object.assign(o, gauges(v)); o.cond = (v.match(/\s[—–]\s*(.+)$/) || [])[1] || '';
  const st = settled(field(h, 'Stats').replace(/(\d)[,.](?=\d{3}\b)/g, '$1')); o.stats = {}; for (const k of STATS) { const m = st.match(new RegExp(`\\b${k}\\s*:?\\s*([-−–]?\\d+)`, 'i')); if (m) o.stats[k] = num(m[1]); }
  o.specials = { ...parseSpecialLine(st, true), ...parseSpecialLine(field(h, 'Special\\s*Stats?|Special\\s*Traits?'), true) };
  o.free = Number((st.match(/\bFree\s*:?\s*(\d+)/i) || [])[1] ?? NaN); if (Number.isNaN(o.free)) o.free = null;
  const sk = multiField(h, 'Skills'); o.points = (settled(sk).match(/\b(?:Skill\s+)?Points?\s*:?\s*(\d+)/i) || [])[1]; o.points = o.points == null ? null : Number(o.points);
  o.skills = things(sk.replace(/\s*(?:[·•|;,—–-]\s*)?\b(?:Skill\s+)?Points?\s*:?\s*\d+.*$/i, ''), whole).map((x) => {
    const p = parseSkillEntry(x);
    const nm = p.name || x.replace(/\s*\([^)]*\)$/, '').trim();
    const k = norm(nm);
    if (k && p.lv != null) (o.skillLv ??= {})[k] = Math.max(o.skillLv[k] || 1, p.lv);
    if (k && (p.kind || p.cost)) {
      const prev = (o.skillMeta ??= {})[k] || {};
      o.skillMeta[k] = { kind: p.kind || prev.kind || '', cost: p.cost || prev.cost || '' };
    }
    return nm;
  }).filter((nm) => nm && !/^(?:skill\s+)?points?\b/i.test(nm));
  o.gear = things(field(h, 'Gear'), whole).reduce((L, x) => { const i = L.length - 1; if (i >= 0 && /^[a-z].*\)$/.test(x) && !/\)$/.test(L[i])) L[i] += `, ${x}`; else L.push(x); return L; }, []);      // "Linen Shirt, wet (Normal)" is one thing
  const bag = field(h, 'Bag').split(/\s*·\s*Titles?\s*:\s*/i); o.bag = things(bag[0], whole); o.titles = things(bag[1] || field(h, 'Titles?'), whole);
  const pu = field(h, 'Purse').split(/\s*·\s*Outside\s*:\s*/i); o.purse = pu[0] || ''; o.money = pu[1] || '';
  o.quests = list(field(h, 'Quests'), /\s*;\s*|\s+·\s+(?=\u0003)|,\s*(?=\u0003)/);
  o.party = list(field(h, 'Party')).map((x) => ({ name: x.replace(/\s*\(.*$/, ''), who: whoIs(x), ...gauges(x) }));
  o.guild = readGuild(field(h, 'Guild'));
  o.crafts = list(field(h, 'Crafts'), /\s*[·;|]\s*/).map((x) => { const m = x.match(/^(.*?)[\s:(]+(Beginner|Intermediate|Advanced|Craftsman|Legendary)\b\D*(\d{1,3})?/i); return m ? { n: m[1].trim(), r: m[2][0].toUpperCase() + m[2].slice(1).toLowerCase(), p: clamp(Number(m[3] || 0), 0, 100) } : null; }).filter(Boolean);
  const sd = list(field(h, 'Standing'), /\s*[·;|]\s*/); o.standing = sd.map((x) => { const m = x.match(/^(.*?)[\s:(]+(hunted|disliked|unknown|known|trusted|honou?red)\b/i); return m ? { t: m[1].trim(), v: m[2].toLowerCase() } : null; }).filter(Boolean); o.rankLine = sd.find((x) => /world rank|anonymous \d/i.test(x)) || '';
  o.cast = list(field(h, 'Cast')).map((x) => ({ name: x, who: whoIs(x) })).filter((x, i, L) => L.findIndex((y) => (x.who ? y.who === x.who : norm(y.name) === norm(x.name))) === i);
  o.threads = list(field(h, 'Threads'), /\s*;\s*/); o.modes = field(h, 'Modes').replace(/\s*·?\s*Branch:.*$/i, ''); 
  o.fight = readFight(t.slice(at)); o.holdings = readHoldings(field(h, 'Holdings')); o.set = readSet(o.modes); o.modeState = readModes(o.modes); o.divine = readDivine(`${o.about} · ${field(h, 'Bag').split(/\bTitles?:/i).slice(1).join(' ')} · ${field(h, 'Titles?')}`);
  return o;
}
// ---------------------------------------------------------------- the two meters
/** The names of the steps, from the card's own scale. */
export const FRIEND = [[100, 'would jump into a fire for you'], [90, 'close, the rare kind'], [68, 'trusts you with the keys'], [50, 'friend'], [30, 'friendly'], [10, 'knows you'], [0, 'stranger'], [-50, 'holds a grudge'], [-100, 'enemy']];
export const HEARTS = [[100, 'for life'], [85, 'devoted'], [70, 'in love'], [55, 'falling'], [40, 'drawn to you'], [25, 'curious'], [10, 'noticed you'], [0, 'a flutter']];
export const stepOf = (L, n) => (L.find(([a]) => n >= a) || L[L.length - 1])[1];
const lastLine = (text, tag) => [...String(text ?? '').matchAll(new RegExp(`^[ \\t>*_]*\\[${tag}\\][ \\t*_]*(.+)$`, 'gim'))].pop()?.[1].replace(/\*\*|__/g, '').trim() ?? null;
/** "[BONDS] Khan ◆62+2 · Irene ◆71 ♥44" -> a list, or null if the message has no such line. */
export function readBonds(text) {
  const l = lastLine(text, 'BONDS'); if (l == null) return null;
  return l.split(/\s*[·;|]\s*/).map((x) => {
    const m = x.match(/^(.+?)\s*◆\uFE0F?\s*([-−–]?\d+)\s*(★)?\s*\(?([+\-−–]\d+)?\)?\s*(★)?\s*(?:[♥❤]\uFE0F?\s*(\d+)\s*\(?([+\-−–]\d+)?\)?)?/);
    if (!m) return null;
    return { name: m[1].trim(), who: whoIs(m[1]), d: clamp(num(m[2]), -100, 100), dd: m[4] ? num(m[4]) : 0, star: !!(m[3] || m[5]), h: m[6] == null ? null : clamp(num(m[6]), 0, 100), hd: m[7] ? num(m[7]) : 0 };
  }).filter(Boolean);
}
/** "[VOWS] Irene · wed Day 41 · ring on · contentment · last night Day 41 · next from Day 71", spouses parted by | */
export function readVows(text) {
  const l = lastLine(text, 'VOWS'); if (l == null || EMPTY.test(l)) return l == null ? null : [];
  return l.split(/\s*\|\s*/).map((s) => {
    const [name, ...P] = s.split(/\s*·\s*/), o = { name: name.trim(), who: whoIs(name), wed: null, ring: null, mood: '', last: null, next: null }; let q;
    for (const p of P) {
      if ((q = p.match(/^wed\D*(\d+)/i))) o.wed = Number(q[1]); else if ((q = p.match(/^last\D*(\d+)/i))) o.last = Number(q[1]); else if ((q = p.match(/^next\D*(\d+)/i))) o.next = Number(q[1]);
      else if (/\bring\b/i.test(p)) o.ring = !/\b(?:off|lost|sold|away|not)\b/i.test(p); else if (!o.mood && /^[a-z ]{3,30}$/i.test(p)) o.mood = p.trim();
    }
    return o;
  }).filter((o) => o.name && o.who?.h?.[0] !== 'P');           // the wedding rules bind NPCs; between two game players there's nothing to count
}
export const bondOf = (st, person) => (person && st?.bonds?.get(norm(person.n ?? person))) || null;
/** Closest first: hearts, then friends, then grudges. */
export const bondList = (st) => [...(st?.bonds?.values() || [])].sort((a, b) => (b.h ?? -1) - (a.h ?? -1) || b.d - a.d);

const cap1 = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase();
const QLABEL = /^(Difficulty|Given by|Story|Details|(?:Quest )?Clear conditions?|Conditions?|Objectives?|(?:Clear |Quest )?Rewards?|(?:Quest )?Failure(?: penalty)?|Quest failure|Penalty|Time limit|Deadline)\s*:\s*(.*)$/i;
const QKEY = [[/^diff/i, 'hard'], [/^given/i, 'by'], [/^(?:story|details)/i, 'text'], [/reward/i, 'reward'], [/fail|penalty/i, 'fail'], [/time|deadline/i, 'limit'], [/./, 'aim']];
/** The blue quest windows of a message. */
export function readQuests(text) {
  const o = []; for (const m of String(text ?? '').replace(/([^\s#])[ \t]*(#{2,4}[ \t]*(?:\w+[ \t]+)?QUEST[ \t]*#{2,4}[ \t]*\r?\n)/g, '$1\n$2').matchAll(/(?:^|\n)[ \t]*#{2,4}[ \t]*(?:(\w+)[ \t]+)?QUEST[ \t]*#{0,4}[ \t]*\r?\n+[ \t]*(?:\*\*)?\[([^\]\n]{1,14})\][ \t]*(?:\*\*)?([^\n]*?)(?:\*\*)?[ \t]*\r?\n([\s\S]*?)(?:\r?\n[ \t]*(?:\*\*\*|---|___)[ \t]*(?=\r?\n|$)|\r?\n[ \t]*(?=\r?\n)(?!\s*(?:\*\*)?(?:Given by|Story|Details|(?:Quest )?Clear|Rewards?|Quest failure|Time limit|Difficulty|\*\*\*|---))|(?![\s\S]))/g)) {
    const F = { text: [] }; let at = 'text';
    for (const l of m[4].split(/\r?\n/)) { const x = l.replace(/\*\*|__/g, '').trim(), q = x.match(QLABEL); if (q) { at = QKEY.find(([re]) => re.test(q[1]))[1]; (F[at] ??= []); if (q[2]) F[at].push(q[2].trim()); } else if (x) F[at].push(x.replace(/^[-•*▫]\s*/, '')); }
    const f = (k) => (F[k] || []).join('\n');
    o.push({ kind: m[1] || '', rank: m[2].trim(), title: m[3].replace(/\*\*|__/g, '').trim().replace(/^["“]|["”]$/g, '').trim(), text: f('text'), by: f('by'), aim: f('aim'), reward: f('reward'), fail: f('fail'), limit: f('limit'), hard: f('hard') });
  } return o;
}
/** "Craftsmanship · Appraisal (Lv 2), Breath." -> the names alone. */
const names = (s) => things(String(s).split(/\s*\|\s*/)[0]).map((x) => x.replace(/\s*\([^)]*\)\s*$/, '').replace(/[.!]+$/, '').trim()).filter((x) => x.length > 1 && x.length < 61 && !EMPTY.test(x));
const HURT = /\b(?:STR|AGI|STA|INT|DEX|LUK|strength|agility|stamina|intelligence|dexterity|luck|stats?)\b[^|]{0,40}?(?:\s[-−–]\s?\d|\b(?:lost|loses?|drops?|dropped|falls?|fell|drained|halved|reduced|decreased|cursed|down)\b)|\b(?:curse|drain)\w*\b[^|]{0,40}\b(?:stats?|strength|agility|stamina|intelligence|dexterity|luck)\b/i;
/** Reads one skill entry from a header or window ("Blades (Lv 9 → 10)", "Fear (MAX)", "Haste [Lv 4]", "Iron Wall Lv 3", "Fireball (MP 15)"). */
export function parseSkillEntry(raw) {
  const cleaned = settled(stripMd(raw)).replace(/[-−–+]?\d[\d.,]*\s*%?\s*(?:→|->|➜|=>)\s*(?=(?:Lv\.?\s*)?(?:max|master(?:ed)?)\b)/gi, '').trim();
  if (!cleaned) return { name: '', lv: null, kind: '', cost: '' };
  let name = cleaned, lv = null, kind = '', skCost = '';
  const leadKind = name.match(/^(Active|Passive|Ultimate)(?:\s+skills?)?\s*:\s+(.+)$/i);
  if (leadKind) { kind = cap1(leadKind[1]); name = leadKind[2].trim(); }
  const pickLv = (s) => {
    const lm = s.match(/\b(?:Lv|Lvl|Level|Rank)\.?\s*:?\s*(\d{1,2})\b/i);
    if (lm) return clamp(Number(lm[1]), 1, 10);
    if (/^(?:Lv\.?\s*)?(?:MAX|Master(?:ed)?)(?:\s*\/\s*10)?$/i.test(s) || /\b(?:Lv\.?\s*MAX|MAX\s*Lv\.?|Lv\.?\s*Master)\b/i.test(s)) return 10;
    const bare = s.match(/^\s*(\d{1,2})(?:\s*\/\s*10)?\s*$/);
    return bare ? clamp(Number(bare[1]), 1, 10) : null;
  };
  let m;
  while ((m = name.match(/^(.*?)\s*(?:\(([^()]*)\)|\[([^\[\]]*)\])\s*$/))) {
    const inner = (m[2] ?? m[3] ?? '').trim();
    const found = pickLv(inner);
    if (found != null && lv == null) lv = found;
    for (const seg of inner.split(/\s*[,;·|]\s*/).map((x) => x.trim()).filter(Boolean)) {
      if (!kind && /^(?:Active|Passive|Ultimate)(?:\s+skill)?$/i.test(seg)) kind = cap1(seg.split(/\s+/)[0]);
      else if (!skCost && COST_RE.test(seg) && !/^(?:Active|Passive|Ultimate)$/i.test(seg)) skCost = seg.replace(/^(MP|HP|SP)(\d)/i, '$1 $2');
    }
    name = m[1].trim();
  }
  if ((m = name.match(/^(.*?)(?:\s*[—–:|·]\s*|\s+)(?:Lv|Lvl|Level|Rank)\.?\s*:?\s*(\d{1,2}|MAX|Master(?:ed)?)\s*$/i))) {
    name = m[1].trim();
    if (lv == null) lv = /^\d+$/.test(m[2]) ? clamp(Number(m[2]), 1, 10) : 10;
  }
  if (!skCost && kind === 'Passive') skCost = 'Passive';
  return { name: name.replace(/[.!]+$/, '').trim(), lv, kind, cost: skCost };
}
/** Reads "[Skill up: Blades Lv 9 → 10]", "[Skill level up: Blades (MAX)]", "[Skill mastered: Blades]". */
export function parseSkillUp(s) {
  const t = settled(stripMd(s)).replace(/[-−–+]?\d[\d.,]*\s*%?\s*(?:→|->|➜|=>|\bto\b)\s*(?=(?:Lv\.?\s*)?(?:\d|max\b|master(?:ed)?\b))/gi, '').replace(/\bLv\.?\s*(?=Lv\b)/gi, '').trim();
  let q;
  if ((q = t.match(/^Skill\s+mastered\s*:\s*([^|]+?)(?:\s*\|.*)?$/i))) {
    const { name } = parseSkillEntry(q[1]);
    return name ? { name, lv: 10 } : null;
  }
  if ((q = t.match(/^Skill(?:\s+level)?\s+up\s*:\s*(.+)$/i))) {
    const segs = q[1].split(/\s*\|\s*/).map((x) => x.trim()).filter(Boolean);
    if (!segs.length) return null;
    const first = parseSkillEntry(segs[0]);
    let lv = first.lv;
    if (lv == null) {
      for (const seg of segs.slice(1)) {
        const lm = seg.match(/\b(?:Lv|Lvl|Level|Rank)\.?\s*:?\s*(\d{1,2})\b/i);
        if (lm) { lv = clamp(Number(lm[1]), 1, 10); break; }
        if (/^(?:Lv\.?\s*)?(?:MAX|Master(?:ed)?)(?:\s*\/\s*10)?$/i.test(seg)) { lv = 10; break; }
        const bare = seg.match(/^(\d{1,2})(?:\s*\/\s*10)?$/);
        if (bare) { lv = clamp(Number(bare[1]), 1, 10); break; }
      }
    }
    if (lv == null) {
      const m = segs[0].match(/^(.*?)\s+(\d{1,2})\s*$/);
      if (m && m[1].trim()) return { name: parseSkillEntry(m[1]).name, lv: clamp(Number(m[2]), 1, 10) };
    }
    return first.name && lv != null ? { name: first.name, lv } : null;
  }
  return null;
}
/** What a window wipes: "Stats reset to 10", "All skills and stats have been reset", "Old class tree deleted". */
const WIPE = 'reset|deleted|purged|wiped|erased|initiali[sz]ed|stripped|lost|gone|taken away';
const OTHER_SUBJ = /\b(?:enemy|enemies|foe|foes|target|targets|opponent|opponents|monster|monsters|boss|bosses|their|his|her)\b/i;
const NON_RESET_WIN = /^(?:Skill\s+(?:created|unlocked|awakened|learn(?:ed|t)|up|level\s+up|mastered)|Spell\s+learn(?:ed|t)|New\s+skill|Skill\s*:|(?:(?:New|Hidden|Secret|Unique|Legendary|Special)\s+)?Titles?\b|Loot|Crafted|Won|Item|Appraised|Drop|Acquired|Obtained|Unidentified|Compensation\s+parcel|Secret\s+Gear|Reward|(?:Hidden\s+|Class\s+|Chain\s+|Secret\s+)?Quest|Guild\s+(?:founded|Quest|Level\s+up|War|skill)|Alliance|Kill\s+Order|Achievement|World\s+message|Region\s+news|Whisper|Guild\s+chat|Phone|Invitation|Letter|Discovered|Address|Ranking|Reputation|Sold|Given|[•●▪◦‣·▫▸►\-*]\s)/i;
export function resetOf(s) {
  const o = {}; if (/\b(?:quest|cooldown|bond|reputation|affinity|durability|timer|dungeon|instance|spawn)s?\b/i.test(s)) return o;
  for (const x of String(s).split(/\s*[|;]\s*|\.\s+/)) {
    if (/\b(?:not|never|no longer|can(?:'|’)?t|would|could|if)\b/i.test(x) || OTHER_SUBJ.test(x) || !new RegExp(`\\b(?:${WIPE})\\b`, 'i').test(x)) continue; const hard = /\b(?:reset|purged|wiped|erased|initiali[sz]ed|deleted|stripped)\b/i.test(x), all = /\ball\b/i.test(x);
    if (hard && /\blevels?\b/i.test(x)) o.level = true;
    if ((hard || all) && /\bstats?\b/i.test(x)) { o.stats = true; const n = x.match(/\bstats?\b[^\d]{0,30}\bto\s+([-−–]?\d+)/i); if (n) o.to = num(n[1]); }
    if ((hard || all) && /\b(?:skills|(?:class|skill|old)\s+trees?)\b/i.test(x)) o.skills = true;
  } return o;
}
/** "Level up: 62 → 67", "Level reset: 73 → -1", "Lv 300 → 299", "You are now level -1", "Your level has dropped by 2": { from, to } or { by }. */
export function levelOf(s, was) {
  const N = '([-−–]?\\d{1,4})', t = String(s); let q; if (/\b(?:skill|guild|spell|craft|enemy|foe|target|boss|monster|pet|mount|item|weapon|gear|mastery|proficiency)\b[^|]{0,40}\b(?:up|Lv|level)\b/i.test(t) || /\b(?:required?|requires|needs?|minimum|if you|would|or higher|average)\b/i.test(t)) return null;
  if ((q = t.match(new RegExp(`\\b(?:Level(?:\\s+(?:up|down|reset|drop(?:ped)?|lost|change[ds]?))?|Lvl?\\.?)\\s*!?\\s*:?\\s*(?:Lv\\.?\\s*)?${N}\\s*(?:→|->|➜|=>|to)\\s*(?:Lv\\.?\\s*)?${N}`, 'i')))) return { from: num(q[1]), to: num(q[2]) };
  if ((q = t.match(new RegExp(`\\b(?:now|to) (?:at )?(?:level|Lv\\.?) ${N}\\b`, 'i')) || t.match(new RegExp(`\\blevel (?:has been |was |is )?(?:reset|dropped|fallen|fell|reduced|set)(?: back)? to (?:level )?${N}\\b`, 'i')) || t.match(new RegExp(`^Level (?:reset|down|up)!?\\s*:?\\s*(?:Lv\\.?\\s*)?${N}(?!\\s*%)\\b`, 'i')))) return { from: was?.from ?? null, to: num(q[1]) };
  if ((q = t.match(/\blevels? (?:has |have )?(?:dropped|fallen|fell|been reduced|decreased|gone down)(?: by (\d{1,3}))?/i)) || (q = t.match(/\blost (\d{1,3}|a|one|two|three) levels?\b/i))) { const n = { a: 1, one: 1, two: 2, three: 3 }[String(q[1]).toLowerCase()] || Number(q[1]); if (n) return was?.to != null ? { from: was.from, to: was.to - n } : { by: -n + (was?.by || 0) }; }
  return null;
}
/** Windows the story prints: discoveries, created skills, loot. */
/** Senders that are no person: what they push onto the phone is news, and nobody can write back to it. */
const NEWSDESK = /^(?:satisfy(?: news| support)?|world message|ranking|breaking|live\b.*|trending\b.*|og post|every channel|everyone|s\.a\. group|update|interview|market|betting desk|tv tonight|clip of the week|commercial|press|rumou?r|advertisement|business|city desk|games|shop|paris|property page|farming board|hunters' board|fan clubs?|a board called .*)$/i;
const COST_RE = /^(?:(?:(?:SP|MP|HP|Mana|Stamina)\s*:?\s*\d+\s*%?(?:\s*\/\s*\w+)?|\d+\s*%?\s*(?:SP|MP|HP|Mana|Stamina))(?:\s*(?:[\/+,]|and)?\s*(?:(?:SP|MP|HP|Mana|Stamina)\s*:?\s*\d*\s*%?|\d+\s*(?:SP|MP|HP|Mana|Stamina)|cost))*|Passive|No cost|Toggle|Cooldown[: ]+.*)$/i;
const INLINE_COST_RE = /(?<!(?:restores?|recovers?|regens?|regenerates?|gains?|heals?)\s+)\b((?:SP|MP|HP)\s*:?\s*\d+%?|\d+\s*(?:SP|MP|HP)(?!\s*\/\s*\d*\s*s\b)|Passive)\b/i;
const ITEM_RARITY_RE = /^(?:(?:Rank|Rating|Class)\s*:\s*)?(?:Normal|Common|Uncommon|Rare|Epic|Unique|Legendary|Myth|Growth|Secret|Unidentified|\?{2,})$/i;
const ITEM_DESC_RE = /\b(?:Flaw|Req|Requirement|Durability|Set Effect|Equipment|Weight|Rating)\s*:/i;
const ITEM_SKILL_RE = /\b(?:active\s+skill|passive\s+skill|skill|ability|active|power)\s*:\s*([^|.;,(\n]{2,50})(?:\s*\(([^)]{1,24})\))?/i;
const SPELL_LOOKUP = new Map();
for (const [school, , tiers] of SPELLS) {
  for (const [tier, tierList] of tiers) {
    for (const [name, lv, spellCost, desc] of tierList) {
      SPELL_LOOKUP.set(norm(name), { name, school, tier, lv, cost: String(spellCost || '').replace(/^(MP|HP|SP)(\d)/i, '$1 $2'), desc });
    }
  }
}
function parseCreatedSkill(raw) {
  const cleaned = stripMd(raw).replace(/^<([^<>\n]{2,80})>(?=\s*(?:\||$|\(|[—–:]))/, '$1');
  const b = cleaned.split(/\s*[|·]\s*/).map((x) => x.trim()).filter(Boolean);
  const head = parseSkillEntry((b[0] || '').replace(/[.!]+$/, '').trim());
  const n = head.name;
  if (!n) return null;
  let branch = '', skCost = '', item = '', kind = '', rest = [];
  if (b.length >= 4 && COST_RE.test(b[2])) {
    const im = b[1].match(/^(?:Item|Gear|Weapon|Equipment|From)\s*:\s*(.+)$/i);
    if (/^(?:Active|Passive|Ultimate)(?:\s+skill)?$/i.test(b[1])) kind = cap1(b[1].split(/\s+/)[0]);
    else if (im) item = im[1].trim();
    else branch = b[1];
    skCost = b[2]; rest = b.slice(3);
  } else {
    for (const seg of b.slice(1)) {
      const im = seg.match(/^(?:Item|Gear|Weapon|Equipment|From)\s*:\s*(.+)$/i);
      if (im && !item) { item = im[1].trim(); continue; }
      if (!skCost && COST_RE.test(seg)) { skCost = seg; continue; }
      if (!kind && /^(?:Active|Passive|Ultimate)(?:\s+skill)?$/i.test(seg)) { kind = cap1(seg.split(/\s+/)[0]); continue; }
      rest.push(seg);
    }
    if (!branch && rest.length > 1 && rest[0].length <= 28 && !/[.!?]$/.test(rest[0])) branch = rest.shift();
  }
  const e = rest.join(' · ');
  if (!skCost) {
    const cm = e.match(INLINE_COST_RE);
    if (cm) skCost = cm[1].replace(/\s+/g, ' ');
  }
  if (!kind) kind = /^passive$/i.test(skCost) ? 'Passive' : 'Active';
  if (!skCost && kind === 'Passive') skCost = 'Passive';
  return { n, e, cost: skCost, branch, item, kind, ...(head.lv != null ? { initLv: head.lv } : {}) };
}
function parseListSkill(body, hasCtx) {
  const pm = body.match(/^([^|—–:(]{1,80}?)\s*\(((?:MP|SP|HP|Mana|Stamina|Lv|Level|Cost|Passive|Active|Toggle)\b[^()\n]{0,28})\)\s*(?:(?:\||[—–]|:\s*)\s*(.*))?$/i);
  if (pm) {
    const name = pm[1].trim(), paren = pm[2].trim(), tail = (pm[3] || '').trim();
    const parts = [name];
    if (COST_RE.test(paren) || /^(?:Passive|Active|Toggle)$/i.test(paren)) parts.push(paren);
    if (tail) parts.push(...tail.split(/\s*\|\s*/));
    return parseCreatedSkill(parts.join(' | '));
  }
  if (body.includes('|')) return parseCreatedSkill(body);
  if (/\s+[—–]\s+|:\s+/.test(body)) {
    const segs = body.split(/\s+[—–]\s+|:\s+/).map((x) => x.trim()).filter(Boolean);
    if (segs.length >= 2 && (hasCtx || segs.slice(1).some((x) => COST_RE.test(x)) || SPELL_LOOKUP.has(norm(segs[0])))) {
      return parseCreatedSkill(segs.join(' | '));
    }
  }
  return hasCtx ? parseCreatedSkill(body) : null;
}
function parseItemWindow(source, raw) {
  const b = String(raw ?? '').split(/\s*\|\s*/).map((x) => x.trim()).filter(Boolean);
  if (!b.length) return null;
  const first = b[0].replace(/^<([^<>\n]{2,80})>/, '$1'), rIn = first.match(/\(([^)]*(?:Normal|Common|Uncommon|Rare|Epic|Unique|Legendary|Myth|Growth|Secret|Unidentified|\?{2,})[^)]*)\)/i);
  const name = first.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (!name || name.length > 80) return null;
  const rRaw = (b[1] || '').replace(/^(?:Rank|Rating|Class)\s*:\s*/i, '').trim();
  let rating = (rRaw.match(/\b(Normal|Common|Uncommon|Rare|Epic|Unique|Legendary|Myth|Growth|Secret|Unidentified)\b/i)?.[1]) || (/^\?{2,}$/.test(rRaw) ? 'Unidentified' : '') || (rIn?.[1]?.match(/\b(Normal|Common|Uncommon|Rare|Epic|Unique|Legendary|Myth|Growth|Secret|Unidentified)\b/i)?.[1]) || '';
  if (/^unidentified$/i.test(source)) rating ||= 'Unidentified';
  let kind = '', effect = '', flaw = '', quote = '';
  if (source === 'Secret Gear') {
    rating = b[1] || 'Secret'; kind = b[2] || ''; effect = b[3] || ''; flaw = b[4] || ''; quote = b[5] || '';
  } else if (source === 'Crafted') {
    effect = b[2] || (b.length === 2 && !rating ? b[1] : ''); flaw = b[3] || '';
  } else {
    const tail = b.slice(rating && b[1] && b[1].length < 36 ? 2 : 1);
    effect = tail.join(' · ');
    if (!effect && /—|--|:/.test(first)) {
      const m = first.match(/\s(?:—|--|:)\s+(.+)$/);
      if (m) effect = m[1].trim();
    }
  }
  const skills = [];
  for (const part of [effect, flaw]) {
    const sm = part && part.match(ITEM_SKILL_RE);
    if (sm) skills.push({ name: sm[1].trim(), cost: (sm[2] || '').trim(), desc: effect });
  }
  return { name, rating, kind, effect, flaw, quote, source, skills };
}
export function readWindows(text) {
  const o = { found: [], lost: [], made: [], unlocked: [], loot: [], itemMeta: [], quests: [], guild: [], places: [], homes: [], post: [], specials: [], skillUp: {}, buzz: 0, deaths: 0, gift: [0, 0], forgot: [], level: null, reset: {}, hurt: false };
  for (const q of readQuests(text)) o.quests.push([`${q.kind ? `${cap1(q.kind)} ` : ''}Quest`, `[${q.rank}] ${q.title}${q.reward ? ` | ${q.reward.replace(/\n/g, '; ')}` : ''}`]);
  let acquireCtx = null;
  for (const m of String(text ?? '').matchAll(/\[((?:[^\[\]\n]|\[[^\[\]\n]*\])+)\]/g)) {
    if (m[1].length < 4 || m[1].length > 1400) continue;
    const s = stripMd(m[1]).trim(); let q;
    if (!/level up|\b(?:accepted|offered|unspent|left|remaining|would|if you)\b/i.test(s)) for (const g of s.matchAll(/\+\s?(\d{1,3})\s+(?:(?:free|bonus|extra|additional)\s+)*(stat(?:us)?|attribute|ability|skill)\s+points?\b/gi)) o.gift[/^skill/i.test(g[2]) ? 1 : 0] += Number(g[1]);   // a quest, a title or an achievement pays in points; a level does its own counting
    const su = parseSkillUp(s);
    if (su) { const sk = norm(su.name); if (su.lv > (o.skillUp[sk] || 1)) o.skillUp[sk] = su.lv; }
    if (!NON_RESET_WIN.test(s)) { Object.assign(o.reset, resetOf(s)); const lv = levelOf(s, o.level); if (lv) o.level = lv; }
    if (HURT.test(s)) o.hurt = true;
    if ((q = s.match(/^Class discovered\s*:\s*(.+?)(?:\s*[[(·|,].*)?$/i))) { acquireCtx = null; o.found.push(q[1].replace(/^<|>$/g, '').replace(/[.!]+$/, '').trim()); }
    else if ((q = s.match(/^Class changed\s*:\s*(.+?)\s*(?:→|->|to)\s*(.+?)(?:\s*[[(·|].*)?$/i))) { acquireCtx = null; o.lost.push(q[1].replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/^<|>$/g, '').trim()); o.found.push(q[2].replace(/^<|>$/g, '').replace(/[.!]+$/, '').trim()); }
    else if ((q = s.match(/^Skill created\s*:\s*(.+)$/i))) { acquireCtx = null; const sk = parseCreatedSkill(q[1]); if (sk) { o.made.push(sk); if (sk.initLv > 1) o.skillUp[norm(sk.n)] = Math.max(o.skillUp[norm(sk.n)] || 1, sk.initLv); } }
    else if ((q = s.match(/^(?:Skill (?:unlocked|awakened|learn(?:ed|t))|Spell learn(?:ed|t)|New skill)\s*:\s*(.+)$/i))) {
      acquireCtx = null;
      const sk = parseCreatedSkill(q[1]);
      if (sk) { o.unlocked.push(sk.n); if (sk.e || sk.cost || sk.item || sk.branch) o.made.push(sk); if (sk.initLv > 1) o.skillUp[norm(sk.n)] = Math.max(o.skillUp[norm(sk.n)] || 1, sk.initLv); }
    }
    else if ((q = s.match(/^Skill\s*:\s*(.+)$/i)) && (q[1].includes('|') || INLINE_COST_RE.test(q[1]))) {
      acquireCtx = null;
      const sk = parseCreatedSkill(q[1]);
      if (sk) { o.unlocked.push(sk.n); o.made.push(sk); if (sk.initLv > 1) o.skillUp[norm(sk.n)] = Math.max(o.skillUp[norm(sk.n)] || 1, sk.initLv); }
    }
    else if ((q = s.match(/^(?:[•●▪◦‣·▫▸►\-*]\s+)(.+)$/))) {
      const body = q[1].trim();
      const segs = body.split(/\s*[|·]\s*/).map((x) => x.trim()).filter(Boolean);
      const looksLikeItem = !acquireCtx && (segs.slice(1).some((x) => ITEM_RARITY_RE.test(x)) || ITEM_DESC_RE.test(body));
      if (!looksLikeItem) {
        const sk = parseListSkill(body, !!acquireCtx);
        if (sk && (acquireCtx || sk.cost || SPELL_LOOKUP.has(norm(sk.n)))) {
          if (acquireCtx?.branch && !sk.branch) sk.branch = acquireCtx.branch;
          o.made.push(sk);
        }
      }
      continue;
    }
    else if ((q = s.match(/^(?:Magic|Spells?|Skills?|Techniques?|Abilities|Arts)\s+(?:acquired|learned|learnt|unlocked|gained|obtained)(?:\s+(?:from|via|through)\s+([^:(\n]+?))?(?:\s*\(([^)\n]+)\))?\s*:\s*$/i))) {
      const src = (q[1] || '').trim(), sub = (q[2] || '').trim();
      acquireCtx = { source: src, branch: [src, sub].filter(Boolean).join(' · ').slice(0, 64) || 'Magic' };
      continue;
    }
    else if (/:\s*$/.test(s) && /\b(?:magic|spells?|skills?|techniques?|abilities|arts)\b/i.test(s) && !/\b(?:loot|item|gear|bag|quest|recipe|lost|forgot|deleted|sealed)\b/i.test(s)) {
      const label = s.replace(/:\s*$/, '').trim();
      acquireCtx = { source: label, branch: label.slice(0, 64) || 'Skills' };
      continue;
    }
    else if ((q = s.match(/^(?:Magic|Spells?|Skills?|Techniques?|Abilities|Arts)\s+(?:acquired|learned|learnt|gained|obtained)(?:\s+(?:from|via|through)\s+([^:(\n]+?))?(?:\s*\(([^)\n]+)\))?\s*:\s*(.+)$/i))) {
      const src = (q[1] || '').trim(), sub = (q[2] || '').trim(), tail = q[3].trim();
      const branch = [src, sub].filter(Boolean).join(' · ').slice(0, 64);
      if (tail.includes('|')) {
        const sk = parseCreatedSkill(tail);
        if (sk) { if (branch && !sk.branch) sk.branch = branch; o.made.push(sk); }
      } else {
        o.unlocked.push(...names(tail));
      }
      acquireCtx = null;
      continue;
    }
    acquireCtx = null;
    if ((q = s.match(/^(?:Lost skills?|Skills? (?:lost|deleted|forgotten|removed|sealed|gone))\s*:\s*(.+)$/i))) o.forgot.push(...names(q[1]));
    else if ((q = s.match(/^(?:New skills?|(?:You have )?(?:acquired|learned|learnt) (?:the )?(?:skills?|spells?|magic)|Skills? opened)\s*:\s*(.+)$/i))) o.unlocked.push(...names(q[1]));
    else if ((q = s.match(/^Discovered\s*:\s*(.+)$/i))) { const b = q[1].split(/\s*\|\s*/); o.places.push({ n: b[0].trim(), what: b[1] || '', how: b.slice(2).join(' · ') }); }
    else if ((q = s.match(/^Address\s*:\s*(.+)$/i))) { const b = q[1].split(/\s*\|\s*/), n = b[0].replace(/[.!]+$/, '').trim(), p = PLACES.find((x) => norm(x.n) === norm(n)) || PLACES.find((x) => x.h && [...(x.k || []), ...(x.g || [])].some((k) => norm(k) === norm(n))); if (n && !/^(?:name|none|unknown)\b/i.test(n)) o.homes.push({ n: p?.n || n, where: b[1] || '', how: b.slice(2).join(' · ') }); }
    else if ((q = s.match(/^(Whisper|Guild chat|Phone|Invitation|Letter)(?:\s*,\s*|\s+(?:from|to)\s+|\s*:\s*)([^:|]{2,48}?)\s*:\s*(.+)$/i))) NEWSDESK.test(q[2]) && /^phone/i.test(q[1]) ? o.buzz++ : o.post.push({ k: q[1].toLowerCase(), n: q[2].trim(), t: q[3].trim() });
    else if (/^You(?:['’]ve| have)? died\b/i.test(s)) o.deaths++;
    else if ((q = s.match(/^(Loot|Crafted|Won|Item|Appraised|Drop|Acquired|Obtained|Unidentified(?: item)?|Compensation parcel)\s*:\s*(.+)$/i)) || (q = s.match(/^(Reward)\s*:\s*(.+\|.+)$/i))) {
      o.loot.push(q[2]);
      const im = parseItemWindow(cap1(q[1]), q[2]);
      if (im && (im.effect || im.flaw || im.rating || im.skills.length)) o.itemMeta.push(im);
    }
    else if (s.includes('|') && /\bsecret\b/i.test(s.split('|')[1] || '') && s.split('|').length >= 4) {
      o.loot.push(s);
      const im = parseItemWindow('Secret Gear', s);
      if (im) o.itemMeta.push(im);
    }
    else if ((q = s.match(/^(?:(?:Special|Hidden|Unique|Custom|New|Bonus)\s+(?:stat|trait)(?:\s+(?:opened|unlocked|created|acquired|gained|awakened))?|Stat\s+(?:opened|unlocked|created|acquired|gained|awakened))\s*:\s*(.+)$/i))) {
      const parts = q[1].split(/\s*\|\s*/).map((x) => x.trim()).filter(Boolean), head = parts[0] || '';
      const pm = head.match(/^([A-Za-z][A-Za-z '’-]{1,32}?)\s*(?:(?::\s*)?([-−–]?\d+)\s*(?:→|->|➜|=>)\s*([-−–]?\d+)|([+\-−–]\s*\d+)|:?\s*([-−–]?\d+))?$/);
      if (pm) {
        const name = canonSpecial(pm[1]);
        if (name) {
          const desc = (parts[1] && !/^[+\-−–]?\d+$/.test(parts[1]) ? parts[1] : parts[2] || '').slice(0, 160);
          if (pm[3] != null) o.specials.push({ name, set: num(pm[3]), desc });
          else if (pm[4] != null) o.specials.push({ name, delta: num(pm[4].replace(/\s+/g, '')), desc });
          else if (pm[5] != null) o.specials.push({ name, set: num(pm[5]), desc });
          else if (parts[1] && /^[+\-−–]\d+$/.test(parts[1])) o.specials.push({ name, delta: num(parts[1]), desc });
          else if (parts[1] && /^\d+$/.test(parts[1])) o.specials.push({ name, set: num(parts[1]), desc });
          else o.specials.push({ name, open: true, desc });
        }
      }
    }
    else if ((q = s.match(SPECIAL_KNOWN_RE))) {
      const name = canonSpecial(q[1]);
      if (name) {
        if (q[3] != null) o.specials.push({ name, set: num(q[3]) });
        else if (q[4] != null) o.specials.push({ name, delta: /\b(?:dropped|fallen|lost)\b/i.test(s) ? -Math.abs(num(q[4])) : num(q[4]) });
        else if (q[5] != null) o.specials.push({ name, delta: num(q[5].replace(/\s+/g, '')) });
        else if (q[6] != null) o.specials.push({ name, set: num(q[6]) });
      }
    }
    else if ((q = s.match(/^(Guild founded|Guild Quest|Guild Level up|Guild War|Guild skill|Alliance|Kill Order)\s*:\s*(.+)$/i))) o.guild.push([q[1], q[2]]);
    else if ((q = s.match(/^((?:Hidden |Class |Chain |Secret )?Quest)\s*:\s*(.+)$/i))) o.quests.push([q[1], q[2]]);
  }
  return o;
}
// ---------------------------------------------------------------- lines only the companion reads
/** A questline's plan and its steps are left in the reply for the companion alone. Nothing else may read them: a promised reward isn't a reward, and a secret place isn't a place on the map. */
export const openText = (s) => String(s ?? '').replace(/[ \t>*_]*\[OG-(?:QUESTLINE|STEP)\b[^\]]*\][ \t*_]*/gi, '');
/** The chat without the hidden plans and without the companion's own record lines, which tell of people who aren't here. */
const RECORDS = /^[ \t>]*(?:\*{1,2}|`)?\[Satisfy Record[ \t]*[|:][^\]\n]*\](?:\*{1,2}|`)?[ \t]*$/gim;
export const openChat = (chat) => (chat || []).map((m) => (m && !m.is_user && /\[(?:OG-(?:QUESTLINE|STEP)\b|Satisfy Record)/i.test(m.mes ?? '') ? { ...m, mes: openText(m.mes).replace(RECORDS, '') } : m));

// ---------------------------------------------------------------- titles: a table of all of them, and the one that's worn
const TALLY = /^(?:epics?|believers)\b[\s:]*\d/i;                  // "Epic 1", "Believers 212": a count in the Titles line, nothing to wear
export const isTally = (x) => TALLY.test(x);
export const titleKey = (n) => norm(String(n ?? '').replace(/\s*\[[^\]\n]*\]?\s*$/, '')).replace(/^(?:the|a|an) /, '');
const titleName = (s) => stripMd(String(s)).replace(/^[\s"“'‘<]+|[\s"”'’>.!]+$/g, '').trim();
/** The title windows of a message, in order: got (with its effect), worn, off, lost. */
export function readTitles(text) {
  const o = [];
  for (const m of String(text ?? '').matchAll(/\[[ \t*_]*(?:(?:New|Hidden|Secret|Unique|Legendary|Special) )?Title(?: (acquired|gained|earned|obtained|awarded|unlocked|updated|equipped|worn|changed|switched|unequipped|removed|taken off|lost|revoked|stripped))?[ \t*_]*:[ \t*_]*((?:[^\[\]\n]|\[[^\[\]\n]*\])+)\]/gi)) {
    const w = (m[1] || '').toLowerCase(), P = splitOut(m[2], /\s*\|\s*/); let n = P[0].replace(/^.*(?:→|->|➜|=>)\s*/, ''), fx = P.slice(1).filter(Boolean).join(' · '), q;
    if (!fx && (q = n.match(/^([^[\n]{2,80}?)(?:\s+[—–-]\s+|\s*:\s+)(.+)$/) || n.match(/^(.{2,80}?)\s*\(([^)]+)\)\s*$/))) { n = q[1]; fx = q[2]; }
    n = titleName(n); if (!n || n.length > 100 || /^(?:none|nothing|n\/a|[-–—…. ]*)$/i.test(n) || isTally(n)) continue;
    o.push({ t: /^(?:equipped|worn|changed|switched)$/.test(w) ? 'worn' : /^(?:unequipped|removed|taken off)$/.test(w) ? 'off' : /^(?:lost|revoked|stripped)$/.test(w) ? 'lost' : 'got', n, fx: stripMd(fx).replace(/\s+/g, ' ').trim().slice(0, 240) });
  }
  return o;
}
/** "I put on the title Beast Hunter": the key of an owned title, '' for taking it off, null for neither. */
export function titleSaid(text, table) {
  const s = norm(text); if (!table.size || !/\btitles?\b/.test(s)) return null;
  for (const m of s.matchAll(/\b(?:equip|wear|put on|(?:switch|change|swap)\b[^.!?\n]{0,40}?\bto)\b([^.!?\n]{0,120})/g)) {
    if (/\b(?:not|never|don't|won't|can't|if i|should i|could i)\s+(?:\w+\s+)?$/.test(s.slice(0, m.index))) continue;
    const hit = [...table.values()].filter((x) => !x.lost && word(x.k).test(m[1])).sort((a, b) => b.k.length - a.k.length)[0]; if (hit) return hit.k;
  }
  return /\b(?:i|i'll) (?:\w+ )?(?:take off|remove|unequip|stop wearing)\b[^.!?\n]{0,60}\btitle\b/.test(s) ? '' : null;
}
/** One message into the table. The header may bring a title in, but never one back that a window took away. */
function noteTitles(o, h, text, i) {
  const T = o.titles, day = o.head?.day || '';
  for (const x of h?.titles || []) { const n = titleName(bareName(x)), k = titleKey(n); if (n && !isTally(x) && !T.has(k)) T.set(k, { k, n, fx: '', i, day }); }
  for (const e of readTitles(text)) {
    const k = titleKey(e.n), was = T.get(k);
    if (e.t === 'lost') { if (was) was.lost = true; if (o.titleWorn?.k === k) o.titleWorn = null; continue; }
    if (e.t === 'off') { o.titleWorn = { k: '', i }; continue; }
    T.set(k, { k, n: was?.n || e.n, fx: e.fx || was?.fx || '', i: was && !was.lost ? was.i : i, day: was && !was.lost ? was.day : day }); if (e.t === 'worn') o.titleWorn = { k, i };
  }
}
/** The table as it stands: every title owned, newest first, and the worn one. The player's own click counts until the story says something newer; with no word at all it's the first one earned. */
export function titlesOf(st, b) {
  const L = [...(st?.titles?.values() || [])].filter((x) => !x.lost), c = b?.worn, w = st?.titleWorn, k = c && !(w && w.i >= c.at) ? c.k : w ? w.k : null;
  return { list: [...L].reverse(), worn: k === '' ? null : L.find((x) => x.k === k) || L[0] || null };
}
export function wearTitle(b, k, at) { b.worn = { k: k || '', at }; }
/** Only the worn title goes to the story writer, however many there are. */
export function titlePrompt(T, h) {
  const w = T.worn; if (!T.list.length) return '';                  // nothing owned, nothing said
  const fx = w?.fx.replace(/[.\s]+$/, '');
  return `[Titles, silent. ${w ? `Worn: "${w.n}"${fx ? `, ${fx}` : `. Settle its effect: [Title updated: ${w.n} | effect]`}` : 'None worn'}. Only a worn title works; the header's Titles names just that one${(h?.titles || []).some(isTally) ? ' and the counts' : ''}.]`;
}
const STEPS_UP = ['', 'legend', 'transcendent', 'half a god', 'god'];
/** The header names only the worn title now; what the others say about being a legend or a god still holds. */
export function keepDivine(st) {
  const h = st?.head; if (!h?.divine || !st.titles.size) return; const d = readDivine([...st.titles.values()].filter((x) => !x.lost).map((x) => x.n).join(' · '));
  if (STEPS_UP.indexOf(d.step) > STEPS_UP.indexOf(h.divine.step)) h.divine = { ...h.divine, step: d.step };
}
const classKey = (n) => findClass(n)?.id || norm(n);
/** A header against the one before it and the windows printed under it. The header stands on top, so a level, a reset or a class can change after it was written. */
function settle(h0, was, w) {
  if (!h0) return null; const h = { ...h0 }; if (w.specials?.length) h.winSpecials = w.specials; if (w.skillUp && Object.keys(w.skillUp).length) { h.skillLv = { ...(h.skillLv || {}) }; for (const [k, v] of Object.entries(w.skillUp)) if (v > (h.skillLv[k] || 1)) h.skillLv[k] = v; } if (h.noLv && was) h.lv = was.lv; if (!was && !w.level) return h;
  const v = w.level, stale = !was || h.lv === was.lv;
  if (v?.to != null && v.to !== h.lv && (v.from != null ? v.from === h.lv : stale)) { h.lv = v.to; h.xp = 0; h.late = true; } else if (v?.by && was && stale) { h.lv += v.by; h.xp = 0; h.late = true; }
  if (!was) return h;
  const same = (a, b) => STATS.every((k) => a.stats[k] === b.stats[k]), sum = (x) => STATS.reduce((a, k) => a + (x.stats[k] ?? 10), 0), S = new Set(was.skills.map(norm));
  const big = h.lv < was.lv && (w.reset.level || was.lv - h.lv >= 10), stats = !!w.reset.stats || (big && sum(h) < sum(was) * 0.7), skills = !!w.reset.skills || (big && S.size > 0 && !h.skills.some((x) => S.has(norm(x))));
  if (w.reset.stats && same(h, was)) h.stats = Object.fromEntries(STATS.map((k) => [k, w.reset.to ?? 10]));
  if (w.reset.stats && h.free === was.free) h.free = 0; if (skills && h.points === was.points) h.points = 0;
  if (skills) h.skills = h.skills.filter((x) => !S.has(norm(x)) || !(w.reset.skills && h.skills.length === was.skills.length));
  if (big || stats || skills) h.wipe = { stats, skills };
  if (w.forgot.length) h.forgot = w.forgot; h.hurt = w.hurt || h.lv < was.lv;
  const A = was.classes, B = h.classes; if (!w.lost.length && A.length === 1 && B.length === 1 && classKey(A[0]) !== classKey(B[0]) && (big || (findClass(A[0]) && findClass(B[0])))) h.swapped = A[0];   // one class gave way to another without a window
  if (w.lost.length) h.classes = B.filter((x) => !w.lost.some((y) => classKey(y) === classKey(x)));
  return h;
}
/** Walks the chat up to a message: newest header plus every window on the way. */
export function readChat(chat, upto = (chat?.length || 0) - 1) {
  const o = { head: null, first: null, at: -1, last: -1, prev: null, listed: [], lost: [], found: [], made: [], unlocked: [], loot: [], itemDetails: new Map(), windows: [], guild: [], visited: new Set(), bonds: new Map(), vows: [], met: 0, places: [], homes: [], post: [], deaths: 0, gift: [0, 0], titles: new Map(), titleWorn: null, skillLv: {}, skillMeta: {} }, commas = new Map(); let whole = null;
  for (let i = 0; i <= upto && i < (chat?.length || 0); i++) {
    const m = chat[i]; if (!m || m.is_system) continue; const known = commas.size; learnNames(commas, m.mes); if (commas.size > known) whole = wholeOf(commas); if (m.is_user) { const k = titleSaid(m.mes, o.titles); if (k != null) o.titleWorn = { k, i }; continue; }
    if (String(m.mes ?? '').trim() && !/^\s*\[OG CATALOG PAGE\]/.test(m.mes)) o.last = i;
    const w = readWindows(String(m.mes ?? '').replace(/^\s*\[OG CATALOG PAGE\][\s\S]*/, '')), h = settle(readHeader(m.mes, whole), o.head, w), begun = !!o.first; if (h) for (const x of [...h.skills, ...h.gear, ...h.bag, ...h.titles]) learnName(commas, x); if (commas.size > known) whole = wholeOf(commas);
    for (const n of w.lost) { const k = classKey(n); o.found = o.found.filter((x) => classKey(x) !== k); o.listed = o.listed.filter((x) => classKey(x) !== k); }
    if (h) { o.prev = o.head; o.head = h; o.first ??= h; if (h.swapped) { o.lost.push(h.swapped); o.listed = o.listed.filter((x) => classKey(x) !== classKey(h.swapped)); } for (const n of [...h.classes, ...w.found]) if (h.swapped !== n && !w.lost.some((x) => classKey(x) === classKey(n))) { if (w.found.includes(n) || h.swapped) o.lost = o.lost.filter((x) => classKey(x) !== classKey(n)); } o.listed.push(...h.classes); o.at = i; if (h.known) o.visited.add(h.place.n ?? h.place); }
    if (h?.wipe?.skills || (!h && w.reset.skills)) { o.unlocked = []; o.made = []; o.skillLv = {}; o.skillMeta = {}; }                         // what was learnt before the reset is gone
    if (w.forgot.length) { const F = new Set(w.forgot.map(norm)); o.unlocked = o.unlocked.filter((x) => !F.has(norm(x))); o.made = o.made.filter((x) => !F.has(norm(x.n))); for (const k of F) { delete o.skillLv[k]; delete o.skillMeta[k]; } }
    for (const map of [h?.skillLv, w.skillUp]) for (const [k, v] of Object.entries(map || {})) if (v > (o.skillLv[k] || 1)) o.skillLv[k] = v;
    for (const [k, v] of Object.entries(h?.skillMeta || {})) { const prev = o.skillMeta[k] || {}; o.skillMeta[k] = { kind: v.kind || prev.kind || '', cost: v.cost || prev.cost || '' }; }
    noteTitles(o, h, String(m.mes ?? '').replace(/^\s*\[OG CATALOG PAGE\][\s\S]*/, ''), i);
    const page = /^\s*\[OG CATALOG PAGE\]/.test(m.mes ?? ''), L = page ? null : readBonds(m.mes);
    if (L) { o.met = i; for (const x of o.bonds.values()) { x.dd = x.hd = 0; x.on = false; } for (const x of L) if (!o.head?.me || x.who !== o.head.me) o.bonds.set(norm(x.who?.n ?? x.name), { ...x, at: i, on: true }); const v = readVows(m.mes); o.vowGap = v ? 0 : (o.vowGap || 0) + 1; if (v) o.vows = v; else if (o.vowGap > 2) o.vows = []; }
    for (const k of ['found', 'lost', 'made', 'unlocked', 'loot']) o[k].push(...w[k]);
    for (const im of w.itemMeta || []) { const k = norm(im.name); if (k) { const prev = o.itemDetails.get(k); o.itemDetails.set(k, prev ? { ...prev, ...im, effect: im.effect || prev.effect, flaw: im.flaw || prev.flaw, rating: im.rating || prev.rating, skills: [...(prev.skills || []), ...(im.skills || [])] } : im); } }
    o.windows.push(...w.quests); o.guild.push(...w.guild); o.deaths += w.deaths; if (begun) { o.gift[0] += w.gift[0]; o.gift[1] += w.gift[1]; } for (const x of w.places) o.places.push({ ...x, at: o.head?.place, map: o.head?.map, i }); for (const x of w.homes) o.homes.push({ ...x, i }); for (const x of w.post) o.post.push({ ...x, i, who: whoIs(x.n), day: o.head?.date || '' });
  }
  return o;
}

/** The newest reply came without its header, or it was cut off. The model gets the last one back, and the lorebook goes on reading place, arc and cast from it. */
export function headPrompt(st) {
  if (!st?.head || st.last <= st.at || !st.head.raw?.length) return '';
  return `[OG-STATE: the last reply came without its header. This is how things stood before it. Bring it up to date with what has happened since and set it, complete, at the top of the next reply. Don't mention it.]\n### WORLD STATE ###\n${st.head.raw.join('\n').slice(0, 6000)}\n***`;
}

// ---------------------------------------------------------------- classes and the build
const CN = new Map(CLASSES.map((c) => [norm(c.n), c]));
export const classById = new Map(CLASSES.map((c) => [c.id, c]));
export function findClass(name) { const s = norm(name).replace(/^(?:the|a|an) /, '').replace(/ class$/, ''); return CN.get(s) || [...CN].sort(byLen).find(([k]) => k.length > 5 && word(k).test(s))?.[1] || null; }
const cost = (kind) => (kind === 'U' ? 3 : 1);
export const newBuild = () => ({ v: 1, rk: {}, rkHand: {}, w: null, classes: [], own: {}, skills: {}, made: [], lv0: null, sig: '', byHand: [], pts0: 0, spent: 0, base: null, free0: 0, add: {}, special: {}, specialDesc: {}, specialGone: [], gone: [], back: [], gift: [0, 0], gift0: [0, 0], lvAt: null, said: {}, saidPts: [], log: [], auto: { on: true, way: '', got: {} } });
/** A saved build, brought up to date. A chat from before version 5.2 keeps its open points until the player says otherwise. */
export function openBuild(saved) {
  if (saved?.v !== 1) return newBuild();
  const b = { ...newBuild(), ...structuredClone(saved) };
  b.rk = b.rk && typeof b.rk === 'object' ? b.rk : {};
  b.rkHand = b.rkHand && typeof b.rkHand === 'object' ? b.rkHand : {};
  b.special = b.special && typeof b.special === 'object' ? b.special : {};
  b.specialDesc = b.specialDesc && typeof b.specialDesc === 'object' ? b.specialDesc : {};
  b.specialGone = Array.isArray(b.specialGone) ? b.specialGone : [];
  b.saidPts = Array.isArray(b.saidPts) ? b.saidPts : [];
  if (b.auto && !BASE_STATS.includes(b.auto.way)) b.auto.way = '';
  if (!('log' in saved)) { b.auto.on = false; b.gift0 = null; b.old = true; }
  return b;
}
const isHudSkillName = (n) => {
  const s = String(n ?? '').trim();
  return s.length >= 2 && s.length <= 64 && !EMPTY.test(s) && !/^(?:skill\s+)?points?\b/i.test(s) && /^[\p{L}\d]/u.test(s) && /\p{L}/u.test(s) && !/[\[\]\n|]/.test(s);
};
/** Syncs every skill listed in the World State HUD Skills line (no cap), recording additions on the log entry so swipes/edits rewind cleanly. */
function syncHudSkills(b, st, h, logEntry = null, news = null) {
  if (!h?.skills?.length) return;
  const backSet = new Set((b.back || []).map(norm));
  const forgotSet = new Set((h.forgot || []).map(norm));
  const known = new Set(openSkills(b).map(norm));
  const told = new Set([...(st?.unlocked || []), ...(st?.made || []).map((x) => x.n)].map(norm));
  for (const n of h.skills) {
    const k = norm(n);
    if (!k || known.has(k) || backSet.has(k) || forgotSet.has(k)) continue;
    const id = b.classes.find((c) => classById.get(c)?.b.some((x) => x[1].some((s) => norm(s[0]) === k)));
    if (id) {
      const s = classById.get(id).b.flatMap((x) => x[1]).find((x) => norm(x[0]) === k);
      known.add(k);
      (b.skills[id] ??= []).push(s[0]);
      if (logEntry) (logEntry.sk ??= []).push([id, s[0]]);
      if (news && !told.has(k)) news.push(['skill', s[0]]);
    } else if (!told.has(k) && isHudSkillName(n)) {
      known.add(k);
      const meta = h.skillMeta?.[k] || st?.skillMeta?.[k];
      b.made.push({ n: n.slice(0, 60), e: '', cost: (meta?.cost || '').slice(0, 32), kind: meta?.kind || '', lv: h.lv, told: true });
      if (logEntry) (logEntry.made ??= []).push(k);
      if (news) news.push(['skill', n]);
    }
  }
  noteRanks(b, st?.skillLv, h.skillLv);
}
export const ownId = (name) => `own:${norm(name)}`;
/** Brings the saved build in line with the story. Returns a list of news for the player. */
export function sync(b, st) {
  const news = [], h = st.head; if (!h) return news;
  const f = st.first || h, sig = JSON.stringify([f.name, f.classLine, f.lv, f.stats, f.free, f.skills.flatMap((x) => x.split(/\s*,\s*/)), f.points]);
  let savedName = ''; try { savedName = JSON.parse(b.sig)[0] || ''; } catch { /* empty or old sig */ }
  const sameHero = typeof b.sig === 'string' && (b.sig.startsWith(`[${JSON.stringify(f.name)},${JSON.stringify(f.classLine)},${JSON.stringify(f.lv)},`) || (h !== f && !!f.name && norm(savedName) === norm(f.name)));
  if (b.lv0 != null && b.sig !== sig && !sameHero && !b.old) { const { byHand, own, auto } = b; Object.assign(b, newBuild(), { byHand, own, w: null, auto: { ...auto, got: {} } }); for (const id of byHand) { b.classes.push(id); b.skills[id] = []; } }   // another opening was picked, so this is another hero
  b.sig = sig; b.low ??= {}; if (b.lv0 != null) rewind(b, st); const before = b.lv0 == null ? null : snap(b);
  const idOf = (n) => findClass(n)?.id || ownId(n), lost = new Set(st.lost.map(idOf));
  const told = new Set([...st.listed, ...st.found].map(idOf));
  for (const id of [...b.classes]) if (lost.has(id) || (!told.has(id) && !b.byHand.includes(id))) dropClass(b, id);   // replaced in the story, or its reply was swiped away
  cleanMade(b, st);
  b.made = b.made.filter((m) => m.told || st.made.some((x) => norm(x.n) === norm(m.n)) || st.unlocked.some((x) => norm(x) === norm(m.n)));
  const have = (id) => b.classes.includes(id);
  for (const n of [...f.classes, ...st.found, ...h.classes]) {
    const c = findClass(n), id = c ? c.id : ownId(n);
    if (have(id) || b.gone.includes(id) || lost.has(id)) continue;
    if (!c) b.own[id] = { n: n.slice(0, 40) };
    b.classes.push(id); b.skills[id] ??= []; news.push(['class', c ? c.n : n]);
  }
  if (b.lv0 == null) {                                       // first header of this chat: take over what it says
    b.lv0 = b.lvAt = f.lv; b.pts0 = f.points ?? f.lv; b.free0 = f.free ?? 0;
    b.base = Object.fromEntries(STATS.map((k) => [k, f.stats[k] ?? 10]));
    b.special = {}; b.specialDesc = {}; applySpecials(b, f);
    for (const s of f.skills) take(b, s, true);
    noteRanks(b, st.skillLv || f.skillLv); b.log = [{ i: h === f ? st.at : -1, s: headKey(f) }]; say(b, f);
  } else if (b.old) { delete b.old; b.lvAt = h.lv; applySpecials(b, h); b.log = [{ i: st.at, s: headKey(h) }]; syncHudSkills(b, st, h, b.log[0]); say(b, h); }   // the version before has read this header already
  b.gift0 ??= [...st.gift]; b.gift = st.gift.map((x, i) => Math.max(0, x - b.gift0[i]));
  if (b.log[b.log.length - 1]?.i !== st.at) adopt(b, st, news, before);
  else {                                                     // already logged this header (e.g. after updating): pick up any custom special stats & HUD skills not yet in the sheet
    for (const [k, v] of Object.entries(h.specials || {})) {
      const c = canonSpecial(k);
      if (c && !(c in (b.special || {})) && !(b.specialGone || []).includes(c)) (b.special ??= {})[c] = clamp(Math.round(Number(v) || 0), 0, 99999);
    }
    const top = b.log[b.log.length - 1];
    syncHudSkills(b, st, h, top);
    if (!b.saidPts?.length && h.points != null && h.points > pointsLeft(b, h) && h.points !== st.prev?.points && !top?.auto?.sp && !top?.sp && !Object.keys(b.rkHand || {}).length) {
      const gain = h.points - pointsLeft(b, h);
      b.pts0 += gain;
      if (top) top.pts = (top.pts || 0) + gain;
      say(b, h);
    }
  }
  for (const s of st.unlocked) if (!b.back.includes(norm(s)) && take(b, s, false)) news.push(['skill', s]);
  const madeByKey = new Map();
  for (const s of st.made) {
    const k = norm(s.n);
    if (!k) continue;
    const prev = madeByKey.get(k);
    madeByKey.set(k, prev ? {
      n: s.n || prev.n,
      e: s.e || prev.e,
      cost: s.cost || prev.cost,
      branch: s.branch || prev.branch,
      item: s.item || prev.item,
      kind: (s.cost || (s.kind && s.kind !== 'Active')) ? s.kind : (prev.kind || s.kind),
    } : { ...s });
  }
  for (const s of madeByKey.values()) {
    const existing = b.made.find((x) => norm(x.n) === norm(s.n));
    if (!existing) {
      b.made.push({ n: s.n.slice(0, 60), e: (s.e || '').slice(0, 240), cost: (s.cost || '').slice(0, 32), branch: (s.branch || '').slice(0, 64), item: (s.item || '').slice(0, 60), kind: s.kind || '', lv: h.lv });
      news.push(['made', s.n]);
    } else {
      existing.n = s.n.slice(0, 60);
      existing.e = (s.e || '').slice(0, 240);
      existing.cost = (s.cost || '').slice(0, 32);
      existing.branch = (s.branch || '').slice(0, 64);
      existing.item = (s.item || '').slice(0, 60);
      existing.kind = s.kind || '';
    }
  }
  // Enrich any HUD/story skills with inline kind/cost metadata seen in the World State HUD
  for (const m of b.made) {
    const meta = h.skillMeta?.[norm(m.n)] || st.skillMeta?.[norm(m.n)];
    if (!meta) continue;
    if (!m.cost && meta.cost) m.cost = meta.cost.slice(0, 32);
    if ((!m.kind || (m.kind === 'Active' && meta.kind === 'Passive')) && meta.kind) m.kind = meta.kind;
  }
  joinHalves(b, st);
  return news;
}
/** Strips leftover markdown or "(Lv N)" from saved prompt skills, merges duplicates keeping ranks, and heals misparsed item bullets. */
function cleanMade(b, st = null) {
  if (!b.made?.length) return;
  const realSkills = new Set([
    ...(st?.head?.skills || []),
    ...(st?.first?.skills || []),
    ...(st?.made || []).map((x) => x.n),
    ...(st?.unlocked || []),
  ].map((x) => norm(parseSkillEntry(x).name || x)).filter(Boolean));
  const out = [], seen = new Map();
  for (const m of b.made) {
    const parsed = parseSkillEntry(m.n);
    const clean = parsed.name || stripMd(m.n).trim();
    if (!clean) continue;
    const oldK = norm(m.n), newK = norm(clean);
    if (!realSkills.has(newK) && (ITEM_RARITY_RE.test(m.branch || '') || ITEM_DESC_RE.test(m.e || ''))) {
      const oldRank = b.rk?.[oldK] || 1;
      if (oldRank > 1) b.spent = Math.max(0, b.spent - (oldRank - 1));
      delete b.rk?.[oldK];
      delete b.rkHand?.[oldK];
      continue;
    }
    const hit = seen.get(newK);
    if (oldK !== newK) {
      const oldRank = Math.max(b.rk?.[oldK] || 1, parsed.lv || 1);
      if (oldRank > 1) {
        const curRank = b.rk?.[newK] || 1;
        if (hit) {
          const maxRank = Math.max(curRank, oldRank), refund = Math.min(curRank, oldRank) - 1;
          if (maxRank > 1) (b.rk ??= {})[newK] = maxRank;
          if (refund > 0) b.spent = Math.max(0, b.spent - refund);
        } else {
          (b.rk ??= {})[newK] = Math.max(curRank, oldRank);
        }
        delete b.rk[oldK];
      }
      if (b.rkHand?.[oldK]) {
        (b.rkHand ??= {})[newK] = (b.rkHand[newK] || 0) + b.rkHand[oldK];
        delete b.rkHand[oldK];
      }
      for (const e of b.log || []) {
        if (e.made) e.made = e.made.map((x) => (x === oldK ? newK : x));
        for (const p of [e, e.auto]) if (p?.rk?.[oldK]) {
          if (hit) p.sp = Math.max(0, (p.sp || 0) - p.rk[oldK]);
          else p.rk[newK] = (p.rk[newK] || 0) + p.rk[oldK];
          delete p.rk[oldK];
        }
      }
    }
    if (hit) {
      if (m.e && !hit.e) hit.e = m.e;
      if (m.cost && !hit.cost) hit.cost = m.cost;
      if (m.branch && !hit.branch) hit.branch = m.branch;
      if (m.item && !hit.item) hit.item = m.item;
      if (m.kind && !hit.kind) hit.kind = m.kind;
    } else {
      m.n = clean;
      seen.set(newK, m);
      out.push(m);
    }
  }
  b.made = out;
}
/** "Secret Tactics, Strike Without Killing" used to be read as two skills more, and the companion put points in them. The halves go, and their points come back. */
function joinHalves(b, st) {
  const all = [...st.head.skills, ...st.first.skills, ...st.made.map((x) => x.n), ...st.unlocked], named = new Set(all.map(norm)), half = new Set(all.filter((n) => n.includes(',')).flatMap((n) => n.split(/\s*,\s*/)).map(norm).filter((k) => !named.has(k)));
  for (const { n } of b.made.filter((m) => m.told && !m.e && half.has(norm(m.n)))) {
    const k = norm(n); b.made = b.made.filter((m) => norm(m.n) !== k); b.spent = Math.max(0, b.spent - (rankOf(b, n) - 1)); delete b.rk[k];
    for (const e of b.log) { if (e.made) e.made = e.made.filter((x) => x !== k); for (const p of [e, e.auto]) if (p?.rk?.[k]) { p.sp = Math.max(0, (p.sp || 0) - p.rk[k]); delete p.rk[k]; } }
  }
}
const SNAP = ['lv0', 'pts0', 'free0', 'base', 'add', 'special', 'specialDesc', 'skills', 'made', 'rk', 'rkHand', 'back', 'spent', 'classes', 'byHand', 'own'];
const snap = (b) => ({ ...structuredClone(Object.fromEntries(SNAP.map((k) => [k, b[k]]))), got: { ...b.auto.got } });
function applySpecials(b, h, prev = null) {
  b.special ??= {}; b.specialDesc ??= {};
  const setVal = (name, val, desc = '') => {
    const c = canonSpecial(name); if (!c) return;
    if (prev && !(c in prev)) prev[c] = c in b.special ? b.special[c] : null;
    b.special[c] = clamp(Math.round(Number(val) || 0), 0, 99999);
    if (desc) b.specialDesc[c] = desc;
  };
  for (const [k, v] of Object.entries(h?.specials || {})) setVal(k, v);
  for (const ev of h?.winSpecials || []) {
    const c = canonSpecial(ev.name); if (!c) continue;
    const cur = c in b.special ? b.special[c] : null;
    if (ev.set != null) setVal(c, ev.set, ev.desc);
    else if (ev.delta != null) { if (!(c in (h?.specials || {}))) setVal(c, (cur ?? 0) + ev.delta, ev.desc); else if (ev.desc) b.specialDesc[c] = ev.desc; }
    else if (ev.open) { if (cur == null) setVal(c, 1, ev.desc); else if (ev.desc) b.specialDesc[c] = ev.desc; }
  }
}
/** A new start: the level, and with it the stats or the skills, begin where the story says. */
function restart(b, h) {
  const free = h.free ?? (h.wipe.stats ? 0 : freeLeft(b, h)), pts = h.points ?? (h.wipe.skills ? 0 : pointsLeft(b, h)), put = () => Object.values(b.add).reduce((a, x) => a + x, 0);
  if (h.wipe.stats) { b.base = Object.fromEntries(STATS.map((k) => [k, h.stats[k] ?? 10])); b.add = {}; b.special = {}; applySpecials(b, h); b.auto.got = {}; }
  if (h.wipe.skills) { b.skills = Object.fromEntries(b.classes.map((id) => [id, []])); b.made = []; b.rk = {}; b.rkHand = {}; b.back = []; b.spent = 0; }
  b.lv0 = h.lv; b.free0 = free - (b.gift?.[0] || 0) + put(); b.pts0 = pts - (b.gift?.[1] || 0) + b.spent;
  for (const s of h.skills) take(b, s, true); noteRanks(b, h.skillLv);
}
/** Takes skills away that the story has taken. */
function forget(b, L) { for (const n of L.map(norm)) { for (const id in b.skills) b.skills[id] = b.skills[id].filter((x) => norm(x) !== n); b.made = b.made.filter((x) => norm(x.n) !== n); delete b.rk[n]; } }
const headKey = (h) => { let n = 5381; for (const c of (h.raw || []).join('|') + (h.wipe || h.forgot || h.late ? JSON.stringify([h.lv, h.wipe, h.forgot]) : '')) n = (n * 33 ^ c.charCodeAt(0)) >>> 0; return n; };
/** Every value the model has read since the last header. One of them coming back is a copy, not a gift. */
function say(b, h) {
  for (const k of STATS) { const L = (b.said[k] ??= []); for (const v of [h?.stats?.[k], statOf(b, k)]) if (v != null && !L.includes(v)) L.push(v); if (L.length > 12) L.splice(0, L.length - 12); if (b.low?.[k] != null) b.said[k] = L.filter((v) => v !== b.low[k]); }
  if (b.lv0 != null && (h != null || b.lvAt != null)) {
    const P = (b.saidPts ??= []);
    const cur = pointsLeft(b, h || { lv: b.lvAt ?? b.lv0 ?? 1 });
    for (const v of [h?.points, cur]) if (v != null && !P.includes(v)) P.push(v);
    if (P.length > 12) P.splice(0, P.length - 12);
  }
}
/** Takes back what one step has changed: a header's own changes, or the points the companion placed after it. */
function undo(b, e) {
  if (e.snap) { const { got, ...x } = structuredClone(e.snap); Object.assign(b, x); b.auto.got = got; b.low = {}; return; }
  for (const k in e.base) b.base[k] -= e.base[k];
  for (const k in e.add) b.add[k] = Math.max(0, (b.add[k] || 0) - e.add[k]);
  if (e.spPrev) for (const k in e.spPrev) { if (e.spPrev[k] == null) delete b.special[k]; else b.special[k] = e.spPrev[k]; }
  for (const [id, n] of e.sk || []) if (b.skills[id]) b.skills[id] = b.skills[id].filter((x) => x !== n);
  for (const k in e.rk) { b.rk[k] = (b.rk[k] || 1) - e.rk[k]; if (b.rk[k] < 2) delete b.rk[k]; }
  if (e.made) b.made = b.made.filter((m) => !e.made.includes(norm(m.n)));
  if (e.pts) b.pts0 -= e.pts;
  b.spent = Math.max(0, b.spent - (e.sp || 0));
}
const unplace = (b, e) => { undo(b, e.auto); for (const k in e.auto.add) b.auto.got[k] = Math.max(0, (b.auto.got[k] || 0) - e.auto.add[k]); delete e.auto; };
/** A reply was swiped, edited or deleted: whatever its header had changed goes with it. */
function rewind(b, st) {
  const s = headKey(st.head), L = b.log; let n = 0;
  while (L.length && (L[L.length - 1].i > st.at || (L[L.length - 1].i === st.at && L[L.length - 1].s !== s))) { const e = L.pop(); if (e.auto) unplace(b, e); undo(b, e); if (e.lv != null) b.lvAt = e.lv; n++; }
  if (n) { b.said = {}; b.saidPts = []; say(b, st.prev); }
}
/** Reads a new header against the sheet: what the story gave, what it paid with the player's points, and what is only a copy. */
function adopt(b, st, news, before) {
  { const h = st.head; if (h.wipe) { b.log.push({ i: st.at, s: headKey(h), lv: b.lvAt, snap: before }); if (b.log.length > 16) b.log.shift(); restart(b, h); b.lvAt = h.lv; b.low = {}; b.said = {}; b.saidPts = []; say(b, h); news.push(['reset', String(h.lv)]); return; } }
  const h = st.head, e = { i: st.at, s: headKey(h), lv: b.lvAt, base: {}, add: {}, spPrev: {}, sk: [], made: [], rk: {}, sp: 0, pts: 0 }, up = Math.max(0, h.lv - (b.lvAt ?? h.lv)), rise = {};
  for (const k of STATS) { const v = h.stats[k], L = b.said[k]?.length ? b.said[k] : [statOf(b, k)]; if (v == null) continue; if (L.includes(v)) { delete b.low[k]; continue; } if (v < Math.min(...L)) { if (h.hurt || (b.low[k] != null && v <= b.low[k])) { e.base[k] = v - statOf(b, k); b.base[k] += e.base[k]; delete b.low[k]; } else b.low[k] = v; continue; } delete b.low[k];   // a stat that falls: at once if a window or a lost level says why, else when the next header still says so
    const from = Math.max(...L.filter((x) => x < v)); if (Number.isFinite(from)) rise[k] = v - from; }
  const free = freeLeft(b, h), have0 = pointsLeft(b, h), K = Object.keys(rise).sort((x, y) => rise[y] - rise[x]);
  let pay = h.free == null ? (up ? free : 0) : Math.max(0, free - h.free);
  for (const k of K) {
    if (!BASE_STATS.includes(k)) { b.base[k] += rise[k]; e.base[k] = rise[k]; continue; }   // LUK is a special stat: story gains never spend free stat points
    const p = Math.min(pay, rise[k]), g = rise[k] - p; pay -= p; if (p) { b.add[k] = (b.add[k] || 0) + p; e.add[k] = p; } if (g) { b.base[k] += g; e.base[k] = g; }
  }   // open points first; what is left over was a title or an elixir
  applySpecials(b, h, e.spPrev);
  const ptsSeen = b.saidPts?.length ? b.saidPts : [have0, ...(st.prev?.points != null ? [st.prev.points] : [])];
  if (h.points != null && h.points > have0 && !ptsSeen.includes(h.points)) {
    const gain = h.points - have0;
    b.pts0 += gain;
    e.pts = gain;
  }
  const have = pointsLeft(b, h);
  let purse = up > 2 ? have : h.points == null ? 0 : Math.max(0, have - h.points);
  const backSet = new Set((b.back || []).map(norm)), forgotSet = new Set((h.forgot || []).map(norm));
  const known = new Set(openSkills(b).map(norm)), told = new Set([...st.unlocked, ...st.made.map((x) => x.n)].map(norm)), charge = (c) => { purse -= c; b.spent += c; e.sp += c; };
  for (const n of h.skills) {
    const k = norm(n); if (!k || known.has(k) || backSet.has(k) || forgotSet.has(k)) continue;
    const id = b.classes.find((c) => classById.get(c)?.b.some((x) => x[1].some((s) => norm(s[0]) === k)));
    if (id) {
      const s = classById.get(id).b.flatMap((x) => x[1]).find((x) => norm(x[0]) === k);
      if (cost(s[2]) <= purse) charge(cost(s[2]));
      known.add(k);
      (b.skills[id] ??= []).push(s[0]); e.sk.push([id, s[0]]); if (!told.has(k)) news.push(['skill', s[0]]);
    } else if (!told.has(k) && isHudSkillName(n)) {
      known.add(k);
      const meta = h.skillMeta?.[k] || st.skillMeta?.[k];
      b.made.push({ n: n.slice(0, 60), e: '', cost: (meta?.cost || '').slice(0, 32), kind: meta?.kind || '', lv: h.lv, told: true });
      e.made.push(k); news.push(['skill', n]);
    }
  }
  for (const [k, v] of Object.entries(h.skillLv || {})) { const r = b.rk[k] || 1; if (v > r) { charge(Math.min(purse, v - r)); b.rk[k] = v; e.rk[k] = v - r; } }
  if (h.forgot) { e.snap = before; forget(b, h.forgot); }
  b.lvAt = h.lv; for (const k of ['base', 'add', 'spPrev', 'sk', 'made', 'rk', 'sp', 'pts']) if (!e[k] || (typeof e[k] === 'object' && !Object.keys(e[k]).length)) delete e[k];
  b.log.push(e); if (b.log.length > 16) b.log.shift(); b.said = {}; b.saidPts = []; say(b, h);
}

// ---------------------------------------------------------------- "Spend my points for me"
const WAYS = { STR: { STR: 50, STA: 25, AGI: 15, DEX: 10 }, AGI: { AGI: 45, STR: 25, STA: 20, DEX: 10 }, STA: { STA: 45, STR: 30, AGI: 15, INT: 10 }, INT: { INT: 65, STA: 20, AGI: 10, DEX: 5 }, DEX: { DEX: 55, AGI: 30, STA: 15 }, CRAFT: { DEX: 55, STR: 25, STA: 20 }, LUK: { DEX: 35, AGI: 30, STA: 20, STR: 15 }, NONE: { STA: 25, STR: 25, AGI: 20, DEX: 20, INT: 10 } };
/** How the points fall, in percent: by the classes, or by the one stat the player asked for (base stats only; LUK is non-allocatable). */
export function wayOf(b) {
  if (BASE_STATS.includes(b.auto.way) && WAYS[b.auto.way]) return WAYS[b.auto.way];
  const L = b.classes.map((id) => { const c = classById.get(id), n = c?.n || b.own[id]?.n || ''; return isCrafter({ classes: [id], own: b.own }) && (!c || c.st === 'DEX') ? WAYS.CRAFT : WAYS[c?.st] || (/mage|magic|wizard|witch|priest|saint|summon|necro/i.test(n) ? WAYS.INT : /archer|bow|gun|shoot/i.test(n) ? WAYS.DEX : /thief|assassin|sword|dancer|scout/i.test(n) ? WAYS.AGI : /knight|guard|shield|monk/i.test(n) ? WAYS.STA : /warrior|berserk|fighter|brawler|axe|giant/i.test(n) ? WAYS.STR : WAYS.NONE); });
  if (!L.length) return WAYS.NONE; return Object.fromEntries(BASE_STATS.map((k) => [k, L.reduce((a, w) => a + (w[k] || 0), 0) / L.length]));
}
/** Nobody without a class spends blindly in the first levels: the class decides what the points are good for. */
export const waiting = (b, h) => b.auto.on && !b.classes.length && (h?.lv ?? 1) < 10;
/** From now on the points lean on one base stat, or on the class again (''). */
export function setWay(b, way) { if (b.auto.way === way) return; b.auto.way = BASE_STATS.includes(way) ? way : ''; b.auto.got = {}; delete b.auto.wild; }
/** "I'll place my own points", said in the chat, stands in the header's Modes line: it turns the switch off, and on again when it goes. Returns true if the switch moved. */
export function ownWord(b, h) {
  const own = /\bown points\b/i.test(h?.modes || ''), was = b.auto.on; if (!h || own === !!b.auto.own) return false;
  if (own) { b.auto.own = was ? 'said' : 'was off'; b.auto.on = false; } else { if (b.auto.own === 'said') b.auto.on = true; delete b.auto.own; }
  return b.auto.on !== was;
}
/** Places every open point: base stats by the class, new skills first, then the level of the ones already known. Returns what it did, or null. */
export function spendAll(b, h) {
  if (!h || b.lv0 == null || !b.auto.on || waiting(b, h)) return null;
  if (b.auto.wild && b.classes.length) { for (const k in b.auto.got) b.add[k] = Math.max(0, (b.add[k] || 0) - b.auto.got[k]); for (const x of b.log) if (x.auto) x.auto.add = {}; b.auto.got = {}; delete b.auto.wild; }   // placed before there was a class: laid out again, to suit it
  if (!b.classes.length) b.auto.wild = true;
  const e = { add: {}, sk: [], rk: {}, sp: 0, lv: h.lv }, w = wayOf(b), G = b.auto.got; let sum = Object.values(G).reduce((a, x) => a + x, 0);
  for (let n = freeLeft(b, h); n > 0; n--) { sum++; const k = BASE_STATS.reduce((a, x) => ((w[x] || 0) / 100 * sum - (G[x] || 0) > (w[a] || 0) / 100 * sum - (G[a] || 0) + 1e-9 ? x : a)); G[k] = (G[k] || 0) + 1; b.add[k] = (b.add[k] || 0) + 1; e.add[k] = (e.add[k] || 0) + 1; }
  const all = b.classes.flatMap((id) => (classById.get(id)?.b || []).flatMap((x) => x[1]).map((s) => [id, s])).sort((x, y) => x[1][1] - y[1][1]), kind = new Map(all.map(([, s]) => [norm(s[0]), s[2]]));
  for (let p; (p = pointsLeft(b, h)) > 0;) {
    const next = all.find(([id, s]) => skillState(b, h, id, s) === 'ready' && !b.back.includes(norm(s[0])));
    if (next) { const [id, s] = next; unlock(b, h, id, s[0]); e.sk.push([id, s[0]]); e.sp += cost(s[2]); continue; }
    if (all.some(([id, s]) => !b.skills[id]?.includes(s[0]) && !b.back.includes(norm(s[0])) && cost(s[2]) > 1 && p + Math.max(0, s[1] - h.lv) <= cost(s[2]))) break;      // saving up for an ultimate that opens now or soon
    const L = openSkills(b).filter((n) => rankOf(b, n) < 10).sort((x, y) => rankOf(b, x) - rankOf(b, y) || (kind.get(norm(x)) === 'P') - (kind.get(norm(y)) === 'P')), n = L[0];
    if (!n || !sharpen(b, h, n)) break; e.rk[norm(n)] = (e.rk[norm(n)] || 0) + 1; e.sp++;
  }
  if (!Object.keys(e.add).length && !e.sp) return null;
  const top = b.log[b.log.length - 1]; if (top) { if (top.auto) for (const k of ['add', 'rk']) for (const x in top.auto[k]) e[k][x] = (e[k][x] || 0) + top.auto[k][x]; if (top.auto) { e.sk.unshift(...top.auto.sk); e.sp += top.auto.sp; } top.auto = e; }
  say(b, h); return e;
}
/** The last points the companion placed, for the line under "Stats". */
export const lastPlaced = (b) => [...b.log].reverse().find((e) => e.auto)?.auto || null;
export function placedText(b, e) {
  const n = Object.values(e.rk).reduce((a, x) => a + x, 0), name = (k) => openSkills(b).find((s) => norm(s) === k) || k, r = Object.keys(e.rk);
  return [STATS.filter((k) => e.add[k]).map((k) => `${k} +${e.add[k]}`).join(', '), e.sk.length > 3 ? `${e.sk.length} new skills` : e.sk.map(([, s]) => s).join(', '), n ? (r.length < 3 ? r.map((k) => `${name(k)} Lv ${b.rk[k] || 1}`).join(', ') : `${n} skill levels`) : ''].filter(Boolean).join(' · ');
}
/** The player wants to do it alone: the last points come back and the switch goes off. */
export function takeBack(b) { const e = [...b.log].reverse().find((x) => x.auto); b.auto.on = false; if (!e) return false; unplace(b, e); say(b); return true; }
/** Points out of a stat again, if they were put there by hand or by the companion. */
export function subStat(b, k, n = 1) { const amt = Math.max(1, Math.floor(Number(n) || 1)), d = Math.min(amt, b.add[k] || 0); if (d > 0) { b.add[k] -= d; b.auto.on = false; say(b); } return d; }
/** Ordered list of Special Stats (Luck always first, plus any unlocked special stats). Non-allocatable. */
export function specialList(b) {
  const out = [{ key: 'LUK', code: 'LUK', name: STATINFO.LUK[0], desc: STATINFO.LUK[1], value: statOf(b, 'LUK'), isLuck: true }];
  for (const [k, v] of Object.entries(b?.special || {})) {
    const info = SPECIAL_INFO[k];
    const code = info ? info[0] : k.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'SPC';
    const desc = b?.specialDesc?.[k] || info?.[1] || 'Special stat earned through deeds and titles.';
    out.push({ key: k, code, name: k, desc, value: Number(v) || 0, isLuck: false });
  }
  return out;
}
/** Adds, updates, or removes a non-Luck special stat (for manual sheet correction). */
export function setSpecial(b, name, value, desc = '') {
  const c = canonSpecial(name); if (!c) return false;
  b.special ??= {}; b.specialDesc ??= {}; b.specialGone ??= [];
  if (value == null || value === '') { delete b.special[c]; delete b.specialDesc[c]; if (!b.specialGone.includes(c)) b.specialGone.push(c); return true; }
  const v = clamp(Math.round(Number(value)), 0, 99999);
  if (Number.isNaN(v)) return false;
  b.specialGone = b.specialGone.filter((x) => x !== c);
  b.special[c] = v;
  if (desc) b.specialDesc[c] = desc;
  return true;
}
/** The player corrects the sheet: a stat, a special stat, the open stat points or the open skill points. */
export function setSheet(b, h, k, v) {
  if (typeof k === 'string' && k.startsWith('sp:')) return setSpecial(b, k.slice(3), v);
  v = clamp(Math.round(Number(v)), 0, 99999); if (Number.isNaN(v) || b.lv0 == null) return false;
  if (k === 'free') b.free0 += v - openFree(b, h); else if (k === 'points') { b.pts0 += v - openPoints(b, h); say(b, h); } else if (STATS.includes(k)) { b.base[k] = v - (b.add[k] || 0); say(b); } else return false;
  return true;
}
/** Opens a skill for free, when the story or the starting header says it is known. */
function take(b, name, told) {
  const s = norm(name); if (!s) return false;
  for (const id of b.classes) for (const [, L] of classById.get(id)?.b || []) for (const k of L) if (norm(k[0]) === s) { b.skills[id] ??= []; if (b.skills[id].includes(k[0])) return false; b.skills[id].push(k[0]); return true; }
  if (b.made.some((x) => norm(x.n) === s)) return false;
  b.made.push({ n: name.slice(0, 60), e: '', lv: 1, told: !!told }); return true;
}
/** The level of a single skill, 1 to 10: what the story printed, or what was paid for here, whichever is more. */
export const rankOf = (b, name) => clamp(b.rk?.[norm(name)] || 1, 1, 10);
export function noteRanks(b, ...maps) { b.rk ??= {}; for (const m of maps) for (const [k, v] of m instanceof Map ? m : Object.entries(m || {})) if (v > (b.rk[k] || 1)) b.rk[k] = clamp(v, 1, 10); }
export function sharpen(b, h, name, { manual = false } = {}) {
  const k = norm(name), r = rankOf(b, name);
  if (!k || r >= 10 || pointsLeft(b, h) < 1 || !openSkills(b).some((s) => norm(s) === k)) return false;
  say(b, h);
  (b.rk ??= {})[k] = r + 1;
  b.spent += 1;
  if (manual) {
    (b.rkHand ??= {})[k] = (b.rkHand[k] || 0) + 1;
    b.auto.on = false;
  }
  say(b, h);
  return true;
}
export function unsharpen(b, h, name) {
  const k = norm(name), r = rankOf(b, name), hand = b.rkHand?.[k] || 0;
  if (!k || r <= 1 || hand <= 0) return false;
  say(b, h);
  if (r - 1 < 2) delete b.rk[k];
  else b.rk[k] = r - 1;
  if (hand - 1 <= 0) delete b.rkHand[k];
  else b.rkHand[k] = hand - 1;
  b.spent = Math.max(0, b.spent - 1);
  b.auto.on = false;
  say(b, h);
  return true;
}
/** Takes a class away and gives its points back. */
export function dropClass(b, id) { for (const n of [...(b.skills[id] || [])]) { const s = classById.get(id)?.b.flatMap((x) => x[1]).find((x) => x[0] === n); if (s) b.spent -= Math.min(b.spent, cost(s[2])); } b.classes = b.classes.filter((x) => x !== id); b.byHand = b.byHand.filter((x) => x !== id); delete b.skills[id]; }
const openPoints = (b, h) => b.pts0 + (b.gift?.[1] || 0) + Math.max(0, (h?.lv ?? 1) - (b.lv0 ?? 1)) - b.spent, openFree = (b, h) => b.free0 + (b.gift?.[0] || 0) + 5 * Math.max(0, (h?.lv ?? 1) - (b.lv0 ?? 1)) - Object.values(b.add).reduce((a, x) => a + x, 0);
export const pointsLeft = (b, h) => Math.max(0, openPoints(b, h));
export const freeLeft = (b, h) => Math.max(0, openFree(b, h));
export const statOf = (b, k) => (b.base?.[k] ?? 10) + (b.add[k] || 0);
export function skillState(b, h, id, s) {
  if (b.skills[id]?.includes(s[0])) return 'open';
  if ((h?.lv ?? 1) < s[1]) return 'low';
  return pointsLeft(b, h) >= cost(s[2]) ? 'ready' : 'poor';
}
export const skillCost = (s) => cost(s[2]);
export function unlock(b, h, id, name) {
  const s = classById.get(id)?.b.flatMap((x) => x[1]).find((x) => x[0] === name);
  if (!s || skillState(b, h, id, s) !== 'ready') return false;
  say(b, h);
  (b.skills[id] ??= []).push(name); b.back = b.back.filter((x) => x !== norm(name)); b.spent += cost(s[2]); say(b, h); return true;
}
export function relearn(b, h, id, name) {                    // take a point back
  const s = classById.get(id)?.b.flatMap((x) => x[1]).find((x) => x[0] === name), i = b.skills[id]?.indexOf(name) ?? -1;
  if (!s || i < 0) return false;
  say(b, h);
  b.skills[id].splice(i, 1); if (!b.back.includes(norm(name))) b.back.push(norm(name)); const c = Math.min(b.spent, cost(s[2])); b.spent -= c; b.pts0 += cost(s[2]) - c; say(b, h); return true;
}
export function canonLoadout(b, h) { let n = 0; for (const id of b.classes) for (const [, L] of classById.get(id)?.b || []) for (const s of L) if (s[1] <= h.lv && !b.skills[id].includes(s[0])) { b.skills[id].push(s[0]); n++; } return n; }
export function addStat(b, h, k, n = 1) { const amt = Math.floor(Number(n)), f = freeLeft(b, h), d = Math.min(amt, f); if (!Number.isFinite(amt) || d <= 0 || !BASE_STATS.includes(k)) return 0; b.add[k] = (b.add[k] || 0) + d; say(b); return d; }
export const openSkills = (b) => [...b.classes.flatMap((id) => b.skills[id] || []), ...b.made.map((m) => m.n)];
/** MP for magic, SP for muscle and craft. Nobody without a class carries an MP bar for nothing. */
export function barsOf(b) {
  const s = new Set(b.classes.flatMap((id) => classById.get(id)?.bars || ['SP', 'MP']));
  if ((b.made || []).some((m) => /\bMP\b/i.test(m.cost || '') || SPELL_LOOKUP.has(norm(m.n)))) s.add('MP');
  if (!s.size) s.add('SP');
  return s;
}

// ---------------------------------------------------------------- what the model is told
export function rng(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 | 0; h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
export const RATINGS = ['Normal', 'Rare', 'Epic', 'Unique', 'Legendary'];
/** Luck and skill shift the odds gently: 100 points more double the good end. Growth slows down on purpose. */
export function odds(stat, bonus = 0) { const f = 1 + Math.log2(1 + Math.max(0, stat - 10) / 60) + bonus; const w = [70, 22 * Math.sqrt(f), 6 * f, 1.7 * f, 0.3 * f]; const t = w.reduce((a, x) => a + x, 0); return w.map((x) => x / t * 100); }
const pick = (o, r) => { let x = r * 100; for (let i = 0; i < o.length; i++) { x -= o[i]; if (x < 0) return RATINGS[i]; } return RATINGS[0]; };
export const isCrafter = (b) => b.classes.some((id) => /smith|craft|tailor|cook|chef|alchem|enchant|jewel|machin|engineer|pagma|farmer|carpenter/i.test(`${id} ${classById.get(id)?.n || b.own[id]?.n || ''}`));
export function fate(seed, b) { const r = rng(seed); const loot = pick(odds(statOf(b, 'LUK')), r()), craft = pick(odds(statOf(b, 'DEX'), isCrafter(b) ? 0.6 : 0), r()); const secret = r() < 0.012 * Math.min(3, 1 + Math.log2(1 + Math.max(0, statOf(b, 'LUK') - 10) / 90)); return { loot, craft, secret, d: 1 + Math.floor(r() * 100) }; }
export function hudPrompt(b, h, f, st, more = '') {
  if (!h || b.lv0 == null) return '';
  const cls = b.classes.map((id) => classById.get(id)?.n || b.own[id]?.n).filter(Boolean), sk = openSkills(b);
  const spExtra = Object.entries(b.special || {}).map(([k, v]) => `${k} ${v}`).join(' · ');
  let t = `[HUD, kept by the player's companion and binding. Class: ${cls.join(' · ') || 'none yet'}. Unlocked skills: ${sk.map((s) => (rankOf(b, s) > 1 ? `${s} (Lv ${rankOf(b, s)})` : s)).join(', ') || 'none'}. Copy them into the Skills line with "Points ${pointsLeft(b, h)}". Another skill of the class isn't learned yet: only tried, it goes wrong; written by the player as working, it works and awakens, with [Skill awakened: name]. Ordinary things anyone can do. Stats: ${STATS.map((k) => `${k} ${statOf(b, k)}`).join(' · ')} · Free ${freeLeft(b, h)}.${spExtra ? ` Special: ${spExtra}.` : ''} LUK and special stats grow by deeds, never by points. A new level adds 5 Free and 1 Points, once; the sheet places them, so leave the stats and the skill list as they are unless a title, an elixir, a loss or the player's own words change them. A reset, a lost level or a new class that swallows the old one goes into the header at once, minus levels too: Lv -1.${more} Never print this line.]`;
  if (f) t += `\n[Fate, silent: if something is looted in this reply, the best piece is ${f.loot}. If the player finishes a craft, it turns out ${f.craft}. Luck of the moment ${f.d} of 100, high is good.${f.secret ? ' A SECRET QUEST may show its first small sign now, if the scene has room for it.' : ''} No loot and no craft: ignore. Never print this line.]`;
  const off = bondList(st).filter((x) => !x.on).slice(0, 16);   // people the last line had no room for: their numbers aren't lost
  if (off.length) t += `\n[Bonds kept from earlier, not in the last BONDS line. If one of them turns up, go on from here: ${off.map((x) => `${x.who?.n ?? x.name} ◆${x.d}${x.star ? '★' : ''}${x.h == null ? '' : ` ♥${x.h}`}`).join(' · ')}. Never print this line.]`;
  return t;
}
export const itemInfo = (name) => { const s = name.replace(/\s*\([^)]*\)\s*$/, '').trim(); const i = ITEMS[s] || ITEMS[Object.keys(ITEMS).find((k) => norm(k) === norm(s))]; return { n: s, r: (name.match(/\b(Normal|Rare|Epic|Unique|Legendary|Myth|Growth|Secret)\b/i) || [])[1] || (i && (i[1].match(/Normal|Rare|Epic|Unique|Legendary|Myth|Growth|Secret/) || [])[0]) || '', i }; };
const KIND_LABEL = { A: 'Active', P: 'Passive', U: 'Ultimate' };
const WEAPON_LINK = [
  [/\b(?:sword|blade|slash|greatsword|katana|sabre|saber|cleave|sword dance|pinnacle|kill|link|transcend|wave|revolve|drop)\b/i, /sword|blade|greatsword|katana|sabre|saber|iyarugt|failure|dainsleif|enlightenment|dagger/i],
  [/\b(?:smith|forge|hammer|anvil|craft|temper|apprais|repair|melt|smelt)\b/i, /hammer|anvil|bellows|tongs|apron|smith|forge/i],
  [/\b(?:bow|arrow|snipe|shot|shoot|volley|quiver)\b/i, /bow|quiver|arrow|crossbow/i],
  [/\b(?:spear|lance|thrust|halberd|polearm)\b/i, /spear|lance|halberd|pole/i],
  [/\b(?:shield|guard|bash|parry|bulwark|aegis)\b/i, /shield|buckler|aegis/i],
  [/\b(?:staff|spell|magic|bolt|fireball|missile|mana|enchant|rune|meteor|curse|heal|blessing)\b/i, /staff|wand|orb|rod|book|grimoire|tome|ring|amulet/i],
  [/\b(?:dagger|stealth|backstab|assassinate|poison|shadow)\b/i, /dagger|knife|cloak|mask|boots/i],
  [/\b(?:farm|plow|hoe|scythe|harvest|seed|crop)\b/i, /plow|hoe|scythe|sickle|spade|rake/i],
];
/** Rich metadata for a worn or bagged item: rarity, catalog type, crafted/secret effect, flaw, and item-granted skills. */
export function gearDetails(rawItem, st = null, b = null) {
  const raw = String(rawItem ?? '').trim();
  const info = itemInfo(raw);
  const k = norm(info.n);
  const meta = st?.itemDetails?.get?.(k) || null;
  const paren = (raw.match(/\(([^)]*)\)\s*$/) || [])[1] || '';
  const parenNotes = paren
    .split(/\s*[,;·—]\s*/)
    .map((x) => x.trim())
    .filter((x) => x && !/^(?:Normal|Rare|Epic|Unique|Legendary|Myth|Growth|Secret)$/i.test(x));
  const effect = meta?.effect || parenNotes.join(' · ') || (info.i ? `${info.i[0]} (${info.i[1]})` : '');
  const rarity = meta?.rating || info.r || '';
  const skills = [...(meta?.skills || [])];
  for (const m of b?.made || []) {
    if (m.item && (norm(m.item) === k || k.includes(norm(m.item)) || norm(m.item).includes(k))) {
      if (!skills.some((x) => norm(x.name) === norm(m.n))) skills.push({ name: m.n, cost: m.cost || '', desc: m.e || '' });
    }
  }
  const inlineSk = paren.match(ITEM_SKILL_RE);
  if (inlineSk && !skills.some((x) => norm(x.name) === norm(inlineSk[1]))) {
    skills.push({ name: inlineSk[1].trim(), cost: (inlineSk[2] || '').trim(), desc: effect });
  }
  return {
    name: info.n || raw,
    raw,
    rarity,
    type: meta?.kind || info.i?.[0] || '',
    chapter: info.i?.[2] || null,
    effect,
    flaw: meta?.flaw || '',
    quote: meta?.quote || '',
    source: meta?.source || (info.i ? 'Catalog' : 'Equipped'),
    skills,
  };
}
/** Unified skills + equipped gear & item abilities view parsed from the prompt and story. */
export function skillCatalog(b, h, st = null) {
  const gearList = (h?.gear || []).map((g) => gearDetails(g, st, b));
  const matchGear = (skillName, desc) => {
    const text = `${skillName} ${desc}`;
    for (const g of gearList) {
      if (g.skills.some((s) => norm(s.name) === norm(skillName))) return g;
    }
    for (const [sRe, gRe] of WEAPON_LINK) {
      if (!sRe.test(text)) continue;
      const found = gearList.find((g) => gRe.test(`${g.name} ${g.type} ${g.effect}`));
      if (found) return found;
    }
    return null;
  };
  const groups = b.classes.map((id) => {
    const c = classById.get(id);
    const unlocked = new Set(b.skills[id] || []);
    const skills = [];
    for (const [branch, list] of c?.b || []) {
      for (const s of list) {
        if (!unlocked.has(s[0])) continue;
        const linked = matchGear(s[0], s[4]);
        skills.push({
          name: s[0],
          unlockLv: s[1],
          kindCode: s[2],
          kind: KIND_LABEL[s[2]] || 'Active',
          cost: s[3] || (s[2] === 'P' ? 'Passive' : 'No cost'),
          desc: s[4] || '',
          branch,
          rank: rankOf(b, s[0]),
          handRank: b.rkHand?.[norm(s[0])] || 0,
          canRaise: true,
          color: c.c,
          classId: id,
          className: c.n,
          hasCost: !!s[3],
          hasDesc: !!s[4],
          item: linked ? `${linked.name}${linked.rarity ? ` (${linked.rarity})` : ''}` : '',
          source: 'class',
        });
      }
    }
    return { id, name: c?.n || b.own[id]?.n || 'Own class', color: c?.c || '#c77dff', knownClass: !!c, skills };
  });
  const custom = (b.made || []).map((m) => {
    const sp = SPELL_LOOKUP.get(norm(m.n));
    const linked = m.item ? null : matchGear(m.n, m.e || sp?.desc || '');
    const kind = m.kind || (/^passive$/i.test(m.cost || '') ? 'Passive' : 'Active');
    const skCost = m.cost || sp?.cost || (/^passive$/i.test(kind) ? 'Passive' : 'Story cost');
    const desc = m.e || sp?.desc || 'Learned or created in this story.';
    const branch = m.branch || (sp ? `${sp.school} · Tier ${sp.tier}` : '');
    return {
      name: m.n,
      kind,
      cost: skCost,
      hasCost: !!(m.cost || sp?.cost || /^passive$/i.test(kind)),
      desc,
      hasDesc: !!(m.e || sp?.desc),
      branch,
      school: sp?.school || '',
      tier: sp?.tier || '',
      unlockLv: sp?.lv || 0,
      rank: rankOf(b, m.n),
      handRank: b.rkHand?.[norm(m.n)] || 0,
      canRaise: true,
      color: m.item ? '#ffd166' : sp ? '#7ec8ff' : '#c77dff',
      item: m.item || (linked ? `${linked.name}${linked.rarity ? ` (${linked.rarity})` : ''}` : ''),
      source: m.item ? 'item' : sp ? 'spell' : 'made',
    };
  });
  // Also include item-granted skills discovered from crafted/looted equipped gear not already in B.made
  const seenCustom = new Set(custom.map((x) => norm(x.name)));
  for (const g of gearList) {
    for (const sk of g.skills) {
      if (seenCustom.has(norm(sk.name))) continue;
      seenCustom.add(norm(sk.name));
      custom.push({
        name: sk.name,
        kind: 'Item Skill',
        cost: sk.cost || 'Item power',
        hasCost: !!sk.cost,
        desc: sk.desc || g.effect || `Ability granted by ${g.name}.`,
        hasDesc: !!(sk.desc || g.effect),
        branch: g.source,
        rank: rankOf(b, sk.name),
        handRank: 0,
        canRaise: false,
        color: '#ffd166',
        item: `${g.name}${g.rarity ? ` (${g.rarity})` : ''}`,
        source: 'item',
      });
    }
  }
  return { groups, custom, gear: gearList };
}
