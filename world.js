// The moving world: the calendar, story events on their dates, who's at the bar at this hour, chance meetings, letters, weather, feasts,
// oddities, raid phases, the unified ranking, traces, achievements.
// Pure functions like core.js: everything is worked out from the chat, a seed and a small saved note, so it can be tested alone.
import { ROAM, EVENTS, ARCDAY, DAYS, ERAS, HIDDEN, MONSTERS, TOWNS, DUNGEONS, SHOPS, SCENES, REGULARS, RAIDS, PEOPLES, SECRETPLACES, SIDE, SECRETS, FEASTS } from './world-data.js';
import * as K from './core.js';

const norm = K.norm, clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY = 864e5, Z = Date.UTC(2001, 2, 2);                 // day 1 is 2 March of year 1
export const dayOf = (d, m, y) => Math.round((Date.UTC(2000 + y, m - 1, d) - Z) / DAY) + 1;
export const dateOf = (n) => { const t = new Date(Z + (Math.round(n) - 1) * DAY); return { d: t.getUTCDate(), m: t.getUTCMonth() + 1, y: t.getUTCFullYear() - 2000 }; };
export const dateText = (n) => { const x = dateOf(n); return `${x.d} ${MON[x.m - 1]} year ${x.y}`; };
export const aboutDate = (n) => { const x = dateOf(n); return `${x.d < 11 ? 'early' : x.d < 21 ? 'mid' : 'late'} ${MON[x.m - 1]} year ${x.y}`; };
const SEASON = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
export const season = (n) => SEASON[dateOf(n).m - 1];
export const ratio = (n) => (n < DAYS[160] ? 4 : n < DAYS[1955] ? 3 : 8);
export const chapterOf = (n) => { let a = 0, b = DAYS.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (DAYS[m] <= n) a = m; else b = m - 1; } return a; };
export const arcOf = (n) => { let a = 1; for (const [k, d] of ARCDAY) if (d <= n) a = k; return a; };
export const arcSpan = (a) => { const i = ARCDAY.findIndex(([k]) => k === a); return i < 0 ? null : [ARCDAY[i][1], (a === 50 ? DAYS[2061] + 1 : ARCDAY[i + 1]?.[1] ?? ARCDAY[i][1] + 200) - 1]; };
/** 'W' in the copied worlds, 'R' two hundred years later, '' in the story everybody knows. */
export const era = (h) => K.eraOf(h?.arc);
/** Whose neighbours live here: a copy keeps the people of the earliest arcs, and Grid was never among them. */
const folkArc = (h) => (era(h) === 'W' ? 3 : h.arc || 1), noGrid = (h, n) => era(h) === 'W' && n === 'Grid';

/** The day the header stands on, counted from the day Grid opened the book. The written date first, else the chapter. */
export function today(h) {
  if (!h) return null;
  const ch = Number((String(h.source).match(/Ch\.?\s*(\d+)/i) || [])[1]), byCh = Number.isFinite(ch) && ch >= 0 && ch < DAYS.length ? DAYS[ch] : null, span = h.arc ? arcSpan(h.arc) : null;
  const m = String(h.date || h.when || '').match(new RegExp(`(\\d{1,2})\\.? (${MON.join('|')}),? (?:in )?year (\\d{1,3})`, 'i'));
  if (m) {
    const n = dayOf(Number(m[1]), MON.findIndex((x) => x.toLowerCase() === m[2].toLowerCase()) + 1, Number(m[3]));
    if (!span || (n >= span[0] - 3 && n <= span[1] + 500)) return n;             // a date before its own arc is a slip; the calendar never runs backwards
  }
  if (byCh != null) return span ? clamp(byCh, span[0], span[1]) : byCh;
  return span ? span[0] : null;
}

// ---------------------------------------------------------------- what the chat has seen
const INTIMATE = /\b(?:kiss(?:es|ed|ing)?|undress\w*|in bed|bedroom|sob(?:s|bing)?|weep(?:s|ing)?|funeral|bury|burial|grave|confess\w*|proposal|propose[sd]?|dying|last breath)\b/i;
const COMMAND = /^\s*(?:\(|\[?OOC\b|SAVE GAME|LOAD GAME|STATUS\b|INVENTORY\b|SKILL TREE|LEADERBOARD|CALENDAR|MAP\b|RECAP|CONTINUITY|DEEP DIVE|WHAT IF|help\s*$|Overgeared_|\[SAVE)/i;
const ARRIVE = /\b(?:arriv\w+|enter(?:s|ed|ing)?|reach(?:es|ed)?|(?:walk|ride|go|head|come|get|step|stroll|wander)(?:s|es|ing)? (?:in|into|to|through|back to|around)|through the gate|look around|explor\w+)\b/i;
const newWorld = () => ({ v: 1, meets: [], told: {}, traces: {}, calls: [], odd: [], set: {}, modes: {}, pub: null, anon: 0, rank: null, from: null, now: null });
export const world = (b) => { const w = (b.w ??= newWorld()); w.calls ??= []; w.odd ??= []; w.set ??= {}; w.modes ??= {}; return w; };
// ---------------------------------------------------------------- the player's dials & modes
/** What holds now. The last word wins: a tap in the panel, or what the story's Modes line has said since. */
export function settingsOf(h, w, base = {}) {
  const o = { ...K.SETDEF, ...base }, said = h?.set || {};
  for (const k of Object.keys(K.SETTING)) { const p = w?.set?.[k]; if (p && (said[k] ?? '') === p.h) o[k] = p.v; else if (said[k]) o[k] = said[k]; else if (p) o[k] = p.v; }
  return o;
}
export function choose(h, w, k, v) {
  if (!K.SETTING[k]?.includes(v)) return false;
  const sh = h?.set?.[k] ?? '';
  if (h && (sh || K.SETDEF[k]) === v) { delete w.set?.[k]; }
  else { (w.set ??= {})[k] = { v, h: sh }; }
  w.now = null;
  return true;
}
/** What modes hold now: single-choice axes + combinable flags, reconciled between panel taps and the header's Modes line. */
export function modesOf(h, w) {
  const o = { ...K.MODEDEF }, said = h?.modeState || {};
  for (const k of Object.keys(K.MODEDEF)) {
    const p = w?.modes?.[k], sv = k in said ? said[k] : K.MODEDEF[k];
    if (p && sv === p.h) o[k] = p.v;
    else if (k in said) o[k] = said[k];
    else if (p) o[k] = p.v;
  }
  return o;
}
export function chooseMode(h, w, k, v) {
  if (K.MODE_SELECT[k]) { if (!K.MODE_SELECT[k].opts.includes(v)) return false; }
  else if (K.MODE_FLAGS[k]) { v = !!v; }
  else return false;
  const sh = h?.modeState && k in h.modeState ? h.modeState[k] : K.MODEDEF[k];
  if (h && sh === v) { delete w.modes?.[k]; }
  else { (w.modes ??= {})[k] = { v, h: sh }; }
  w.now = null;
  return true;
}
export function clearModes(h, w) {
  for (const k of Object.keys(K.MODEDEF)) chooseMode(h, w, k, K.MODEDEF[k]);
  w.now = null;
  return true;
}
export function applyPreset(h, w, id) {
  const p = K.MODE_PRESETS.find((x) => x.id === id);
  if (!p) return false;
  clearModes(h, w);
  for (const [k, v] of Object.entries(p.modes || {})) chooseMode(h, w, k, v);
  for (const [k, v] of Object.entries(p.set || {})) choose(h, w, k, v);
  w.now = null;
  return true;
}
export const settingToken = (k, v) => (k === 'danger' ? (v === 'nightmare' ? 'Nightmare' : v === 'hell' ? 'Hell mode' : `danger ${v}`) : `${k} ${v}`);
export const modeToken = (k, v) => (K.MODE_SELECT[k] ? (K.MODE_SELECT[k].tokens[v] || '') : K.MODE_FLAGS[k] ? (v ? K.MODE_FLAGS[k].tok : '') : '');
export function activeModeList(h, w) {
  const m = modesOf(h, w), out = [];
  for (const [k, v] of Object.entries(m)) {
    const tok = modeToken(k, v);
    if (tok) out.push({ k, v, tok });
  }
  return out;
}
/** Told to the story only while the header doesn't carry it yet (including turning off modes that still sit in the header). */
export function setPrompt(h, w, base) {
  const setNow = settingsOf(h, w, base), modeNow = modesOf(h, w);
  const changed = [], allActive = [];
  let removed = false;
  for (const k of Object.keys(K.SETTING)) {
    const nv = setNow[k], hv = h?.set?.[k] ?? K.SETDEF[k], def = K.SETDEF[k];
    if (nv !== def) allActive.push(settingToken(k, nv));
    if (nv !== hv) {
      if (nv !== def) changed.push(settingToken(k, nv));
      if (hv !== def) removed = true;
    }
  }
  for (const k of Object.keys(K.MODEDEF)) {
    const nv = modeNow[k], hv = h?.modeState && k in h.modeState ? h.modeState[k] : K.MODEDEF[k], def = K.MODEDEF[k];
    const tok = modeToken(k, nv);
    if (tok) allActive.push(tok);
    if (nv !== hv) {
      if (tok) changed.push(tok);
      if (hv !== def) removed = true;
    }
  }
  if (!changed.length && !removed) return '';
  const isoNote = modeNow.track === 'isolated' && (removed ? allActive.includes('isolated') : changed.includes('isolated'))
    ? '\nCanon stays separate from this corner (isolated).' : '';
  if (removed) {
    if (!allActive.length) {
      return "[OG-SET, the player's choice: clear all chosen modes and return the world to defaults (write Modes: none or omit it, keeping unrelated flags).\nNever print this line.]";
    }
    return `[OG-SET, the player's choice: update the Modes line of the header to hold only these choices (drop any earlier mode not listed, keeping unrelated flags) and keep to them.\nModes: ${allActive.join(', ')}${isoNote}\nNever print this line.]`;
  }
  return `[OG-SET, the player's choice: write it into the Modes line of the header and keep to it.\nModes: ${changed.join(', ')}${isoNote}\nNever print this line.]`;
}
/** The hour on the clock that counts where the player stands: Satisfy's, or the one outside. */
export function hourOf(h) { const m = String((h?.real ? h.outside || h.time : h?.time) || '').match(/(\d{1,2})[:.](\d\d)\s*([ap]\.?m)?/i); if (!m) return null; let n = Number(m[1]) % 24; if (/^p/i.test(m[3] || '') && n < 12) n += 12; if (/^a/i.test(m[3] || '') && n === 12) n = 0; return n; }
/** One walk through the chat for the things core.js doesn't count: who was seen where and when, news, sales, deeds, names that fell. */
export function readWorld(chat) {
  const o = { met: new Map(), news: [], traces: [], gone: new Map(), deeds: 0, big: [], ach: [], craft: new Map(), rankMoves: [], rep: [], turns: 0, last: null, spelt: [], text: '', lastText: '', firstTurn: 0, skill: new Map(), firstDay: null, lastIn: null };
  const T = [];
  for (let i = 0; i < (chat?.length || 0); i++) {
    const m = chat[i]; if (!m || m.is_system) continue;
    if (m.is_user) { o.turns++; continue; }
    const s = String(m.mes ?? ''); if (/^\s*\[OG CATALOG PAGE\]/.test(s)) continue;
    const h = K.readHeader(s), d = h ? today(h) : o.last;
    if (h) { o.last = d; if (!h.real) o.lastIn = d; if (o.firstDay == null) { o.firstDay = d; o.firstTurn = o.turns; } for (const c of h.cast) { const n = c.who?.n || c.name, x = o.met.get(n) || { n, who: c.who, first: d, times: 0 }; Object.assign(x, { last: d, turn: o.turns, place: h.place.n, spot: h.parts?.[h.parts.length - 1] || '' }); x.times++; (x.where ??= new Set()).add(h.place.n); o.met.set(n, x); } }
    T.push(s); o.lastText = s.slice(-700);
    for (const q of s.matchAll(/^[ \t>]*(?:[-•][ \t]+)?(?:\*{1,3}|_{1,2}|`)?\[((?:[^\[\]\n]|\[[^\[\]\n]*\])+)\](?:\*{1,3}|_{1,2}|`)?[ \t]*$/gm)) {
      if (q[1].length < 4 || q[1].length > 1400) continue;
      const t = K.stripMd(q[1]).trim(); let k;
      if ((k = t.match(/^(World message|Region news)([^:]*):\s*(.+)$/i))) o.news.push({ wide: /^world/i.test(k[1]), at: k[2].replace(/^,\s*/, ''), t: k[3], d });
      else if ((k = t.match(/^(Sold|Given)\s*:\s*(.+)$/i))) { const [a, b2, c] = k[2].split(/\s*\|\s*/); o.traces.push({ n: a, to: b2 || '', p: c || '', d, turn: o.turns }); }
      else if ((k = t.match(/^Ranking\s*:\s*(.+?)\s+([\d,.]+)\s*(?:→|->|to)\s*([\d,.]+)/i))) o.rankMoves.push({ n: k[1], a: Number(k[2].replace(/\D/g, '')), b: Number(k[3].replace(/\D/g, '')), arc: h?.arc });
      else if ((k = t.match(/^Reputation\s*:\s*(.+)$/i))) o.rep.push(k[1]);
      else if ((k = t.match(/^Achievement\s*:\s*(.+)$/i))) o.ach.push(k[1].split(/\s*\|\s*/));
      else if ((k = K.parseSkillUp(t))) { const sk = norm(k.name); if (k.lv > (o.skill.get(sk) || 1)) o.skill.set(sk, k.lv); }
      else if (/^(?:Title|Advancement|Class discovered|Class changed)\s*:/i.test(t) || /^Quest cleared\s*:.*\[?\b(?:A|S{1,3})\b\]?/.test(t) || /^Guild (?:founded|War)\s*:/i.test(t)) o.big.push(t);
    }
    for (const q of s.matchAll(/\[LEDGER[^\]\n]*\][^\n]*/g)) { const k = q[0].match(/\]?\s*([^:[\]]{2,40}):[^\n]*(?:→|->)[^\n]*\b(?:dead|killed|gone for good|executed|slain)\b/i); if (k) { const w = K.whoIs(k[1].replace(/^.*\d\]?\s*/, '')); if (w) o.gone.set(w.n, d); } }
  }
  o.text = T.join('\n'); return o;
}

// ---------------------------------------------------------------- chance meetings
const HELLISH = /\bhell\b/i, SEA = /\b(?:sea|ocean|ship|deck|on board|strait|reef|sail)\b/i, SKY = /\b(?:sky|airship|clouds?|asgard)\b/i, ROAD = /in transit|\b(?:road|highway|pass|bridge|trail|caravan|coach)\b/i;
const DEEP = /\b(?:dungeon|cave|cavern|crypt|tomb|mine|labyrinth|vault|catacombs?|sewers?|underground|depths?|floor \d+|\w+ floor|lair|cellar)\b/i, WILD = /\b(?:forest|woods?|mountains?|snowfields?|fields?|canyon|desert|swamp|fen|moor|island|shore|beach|hills?|valley|river|lake|wilds?|glacier|steppe|jungle|ruins?|plains?)\b/i;
const TOWNISH = /\b(?:inn|tavern|market|square|street|gate|smithy|forge|shop|hall|palace|castle|temple|quarter|ward|row|harbou?r|city|town|village|capital|district)\b/i;
export function ground(h) {
  const last = (h.parts || []).slice(-2).join(' '), all = (h.parts || []).join(' ');
  if (h.real) return 'seoul'; if (/in transit/i.test(all)) return SEA.test(all) ? 'sea' : 'road';
  if (DEEP.test(last) && !TOWNISH.test((h.parts || []).slice(-1)[0] || '')) return 'deep';
  if (HELLISH.test(all)) return 'hell'; if (SEA.test(last)) return 'sea'; if (SKY.test(last)) return 'sky';
  if (TOWNISH.test(last)) return 'town'; if (ROAD.test(last)) return 'road'; if (WILD.test(last)) return 'wild';
  return h.known ? 'town' : 'wild';
}
const BASE = { town: 0.14, road: 0.085, wild: 0.06, deep: 0.04, sea: 0.06, hell: 0.055, sky: 0.055, seoul: 0.06 };
export const RATES = { off: 0, low: 0.42, medium: 1, high: 2.6, rare: 0.42, normal: 1, lively: 2.6 };       // the last three are version 4's names
const pickW = (L, r) => { const t = L.reduce((a, x) => a + x[1], 0); let x = r * t; for (const [v, w] of L) { x -= w; if (x < 0) return v; } return L[L.length - 1]?.[0]; };
const of = (L, r) => L[Math.floor(r * L.length) % L.length];
const TOWNKEY = TOWNS.map((t) => t[0]);
/** All the names a spot answers to in the list of who's where. */
export function spots(h) {
  const S = new Set([h.place?.n]), all = norm((h.parts || []).join(' '));
  if (/\bpenan\b/.test(all)) S.add('Penan'); if (/\btitan\b/.test(all)) S.add('Titan and the Saharan Empire'); if (/\bhell\b/.test(all)) { S.add('Hell'); S.add('Hell for beginners'); }
  if (/\b(?:rolling|vatican)\b/.test(all)) { S.add('Rolling'); S.add('Rolling and the Vatican'); } for (const t of TOWNKEY) if (all.includes(norm(t))) S.add(t);
  S.delete(undefined); return S;
}
const STR = {
  who: ['a carter with a goat on the seat', "a boy selling yesterday's news as tomorrow's", "two sisters who finish each other's lies", 'a retired watchman who counts strangers', 'a debt collector on his day off', "a priest who's lost a wager", 'a girl with a caged moth', 'a drunk with excellent manners', "a tailor following somebody's coat", 'a widow choosing a hat', 'a courier with the wrong address', 'a street cook with one ladle and four jobs', 'an old player who only comes for the soup', 'a player on day two under an enormous pack', 'a player couple having the same argument as last week', 'a knife grinder with a cough and a theory', 'a midwife going home the wrong way', 'a chess player looking for a loser'],
  say: ['takes the player for somebody else', "doesn't look up", 'asks the way and then explains it', 'wants an opinion', "is simply in the way", "knows a rumour, and half of it's true", 'needs two hands for a minute', 'overcharges, sweetly', "has been crying and says it's onions", 'offers a bite', 'wants to be left alone, loudly', 'has a bet running that involves the next stranger'],
  pn: [
    // Ordinary & international names (~35%)
    'Kenta', 'Marisol', 'Tarek', 'Sora', 'Bela', 'Kamil', 'Dario', 'Jihoon', 'Freya', 'Tomasz',
    'Noor', 'Arjun', 'Rina', 'Caleb', 'Yusuf', 'Ingrid', 'Wenling', 'Femi', 'Amara', 'Sunhee',
    'Oleg', 'Okafor', 'Pavel', 'Hana', 'Mateo', 'Nadia', 'Maren', 'Seojun',
    // Discovered tactile single words & historical/craft nouns (~20%)
    'Quarry', 'Rivet', 'Marrow', 'Tarn', 'Cairn', 'Salvo', 'Corbel', 'Tercio',
    'Keel', 'Cask', 'Pelt', 'Silt', 'Vellum', 'Furlong', 'Plumb', 'Tallow',
    // Phonetic coinages & organic altered spellings (~17.5%)
    'Kovak', 'Tepra', 'Orlo', 'Ravelo', 'Crallers', 'Mirek', 'Lorka', 'Solvik',
    'kuro', 'flint', 'rook', 'voss', 'knox', 'sol',
    // Dry idioms & understated human humor (~15%)
    'Lowball', 'Halfpast', 'SpareKey', 'ShortStraw', 'Deadpan', 'NoReceipt',
    'WrongDoor', 'Sugarzero', 'Katliente', 'RentDueFriday', 'PotionDebt', 'TwoHoursSleep',
    // Rare deadpan literal handles & personal nicknames (~12.5%)
    'WashingMachine', '2014 Hyundai Avante', 'Unpaid Intern', 'A Stray Goat', 'Not A Mimic',
    'Local Taxman', 'Free Soup', 'Bobby Biscuits', 'Quiet Tim', 'Old Man Park',
  ],
  cl: ['swordsman', 'priestess', 'spearman', 'fire magician', 'archer', 'thief who says scout', 'miner', 'shieldman without a party', 'bard, sadly', 'hunter', 'alchemist', 'berserker, polite', 'explorer', 'summoner with a small something', 'paladin on leave', 'cook with a cleaver', 'necromancer who apologises for the smell', 'merchant, lost', 'martial artist', "holder of a class nobody's heard of"],
  mood: ['nods and goes on', "hasn't noticed anybody", 'notices, and decides not to have', 'asks for a potion, and pays', 'thinks this is their spot', "is out of food and too proud to say so", "talks, because it's been six hours", 'warns of something further in, truthfully', "warns of something further in; it's a lie", 'offers to share the fire', 'is recording', 'mistakes the player for a monster, briefly', "would rather be alone", 'needs somebody to hold a rope', 'has found something and hides it badly', "looks at the player's gear, then at the player", 'ignores the player completely', 'sizes up the player by gear and stance, since Satisfy shows no floating level bars', 'asks if they want to party up for a quick clear', 'warns about a dark gamer spotted nearby', 'complains about potion prices and enhancement odds'],
  town: ['shouting for a healer or tank by the square fountain', 'comparing weapon stats outside a smithy window', 'slumped by the forge after an enhancement failed and dropped three grades', 'showing off a faintly glowing +6 blade to two guildmates', 'haggling with an NPC shopkeeper who calls them "Traveler"', 'checking whispers near the notice board while waiting for a party', 'buying stacks of red potions before heading out the gate', 'hurrying out of the temple after respawning, wary of a second death in 24 hours', 'watching an OGC Station broadcast crew set up nearby', 'arguing over a dungeon drop table over cheap tavern stew', 'sizing up passing players by their armor and footwork', 'pitching a mid-tier guild recruit slot near the square'],
  road: ['sitting on a milestone', 'mending a wheel', 'walking the other way', 'asleep against a tree', "leading a horse that's leading them", 'counting coins behind a hedge', 'singing badly on purpose', 'escorting a cart for too little money', 'arguing with a map'],
  wild: ['grinding the same three beasts', 'resting, back to a rock', 'skinning something', 'up a tree', 'following tracks with a frown', 'cooking something doubtful', 'training one single swing', 'picking herbs in full plate', 'running from something, conversationally'],
  deep: ['with a lamp nearly out', 'drawing the map on their sleeve', "sitting outside a door they can't open", 'carrying somebody', 'fighting two halls away, the echo comes first', 'eating lunch among bones', 'on their eleventh try', "picking up a dead party's arrows", 'asleep in an alcove, trap line round one ankle'],
  sea: ['on another deck, waving', 'adrift on a door', 'hauling nets in the wrong direction', 'selling fish from boat to boat', 'repairing a sail with a shirt', 'under a hat in a rowing boat, sound asleep'],
  hell: ['reading a contract by the light of something burning', 'queueing', 'counting heads, theirs included', "carrying water nobody asked for", 'sharing a bench with a demon', 'looking for a name on a wall'],
  sky: ['hanging from a line, whistling', 'arguing with a griffon', 'delivering post', 'falling, slowly, glider half open', "fishing off an island's edge"],
  night: ['a watchman with a lantern and a theory about boots', 'a baker outside his door, white to the elbows', 'a midwife going home the wrong way', 'two people carrying a chair, quickly', 'a lamplighter who has lost count', 'a drunk with excellent manners', "a boy who should've been in bed at nine", 'a gambler walking home without his coat', 'a nun with a ladder', 'a widow feeding somebody else\'s cat', 'a thief on his night off, or so he says', 'a cat with a fish that was somebody\'s supper'],
  seoul: ['a woman with a capsule-hair crease on one cheek', 'a delivery rider who knows every lift in the district', 'a schoolboy in an Overgeared cap', 'an old man doing pull-ups in the park', 'a man in a suit asleep standing up', 'a former classmate, richer or thinner', 'a neighbour with one box of kimchi too many', 'a grandmother with a shopping cart who asks whether that game pays', 'somebody whose voice is familiar from a dungeon'],
};
/** How far the player's name has gone: 0 nobody to 5 legend. */
export function fame(st, w, rank) {
  const h = st.head, hid = w.pub === false; let f = rank == null ? 0 : rank <= 10 ? 5 : rank <= 100 ? 4 : rank <= 1000 ? 3 : rank <= 10000 ? 2 : 0; if (hid) f = Math.max(0, f - 3);
  const here = spots(h), r = (h.standing || []).find((x) => [...here].some((s) => norm(s).includes(norm(x.t)) || norm(x.t).includes(norm(s))));
  if (r) f = Math.max(f, { known: 1, trusted: 2, honoured: 3, honored: 3, hunted: 2, disliked: 1 }[norm(r.v)] || 0);
  if (h.me && /^(?:S)$/.test(h.me.t) && h.arc >= 18) f = Math.max(f, 4); return f;
}
/** Decides whether somebody crosses the player's path this turn. Same turn, same answer, so a swipe doesn't roll again. */
export function meet(seed, st, x, w, { rate = 'medium', text = '', rank = null, skip = [] } = {}) {
  const h = st.head, mul = RATES[rate] ?? 1; if (!h || !mul) return null;
  const turn = x.turns;
  const reply = String(text); if (h.fight || COMMAND.test(reply) || INTIMATE.test(reply) || INTIMATE.test(x.lastText)) return null;
  if (/logged out/i.test(h.classLine) && !h.real) return null;
  const last = w.meets[w.meets.length - 1], quiet = turn - (last ? last.t : x.firstTurn - 3); if (quiet < (mul > 2 ? 2 : mul < 1 ? 7 : 3)) return null;
  const hr = hourOf(h), late = hr != null && (hr >= 23 || hr < 5);
  const r = K.rng(`${seed}|meet`), g = ground(h), came = (st.prev && st.prev.place !== h.place) || ARRIVE.test(reply), big = g === 'town';
  let p = BASE[g] * mul * (big && came ? 2.7 : came ? 1.4 : 1) * clamp((quiet - 1) / 6, 0.3, 1) * (quiet > 24 ? 1.8 : 1) * (late && big ? 0.45 : 1) * (skip.length > 1 ? 0.5 : 1);
  if (r() >= Math.min(0.6, p)) return null;
  const arc = folkArc(h), S = spots(h), day = today(h), busy = new Set([...h.cast, ...h.party].map((c) => c.who?.n || c.name).concat(skip)); if (h.me) busy.add(h.me.n);
  const recent = new Set(w.meets.slice(-12).map((m) => m.n)), C = [];
  for (const [n, [m, E, doing, who]] of Object.entries(ROAM)) {
    if (busy.has(n) || recent.has(n) || x.gone.has(n) || noGrid(h, n) || (m === 'A' && era(h) === 'W')) continue;
    const e = E.find(([a, z]) => arc >= a && arc <= z); if (!e) continue;
    const at = e[2].some((q) => S.has(q)), k = x.met.get(n), long = k && day != null && k.last != null && (day - k.last > 14 || !k.where.has(h.place.n)), player = m === 'A';
    let q = 0;
    if (g === 'seoul') q = at ? 3 : 0;
    else if (at) q = m === 'G' ? 0.35 : m === 'R' ? 2.2 : m === 'A' ? 1.6 : m === 'S' ? 1 : 2.6;
    else if (h.real) q = 0;
    else if (m === 'A') q = g === 'town' || g === 'road' ? 0.16 : 0.13; else if (m === 'R') q = g === 'road' ? 0.5 : g === 'town' ? 0.12 : 0.08;
    if (!q) continue;
    if (h.known && !at && g === 'town' && player === false && m !== 'R') continue;
    if (at && (m === 'T' || m === 'S') && g !== 'town' && g !== 'hell' && g !== 'sky' && g !== 'seoul') q = 0.3;       // townsfolk leave their street, but not often
    if (late && (m === 'T' || m === 'S' || m === 'G')) q *= 0.25;                                                  // good people are asleep
    if (long) q *= mul > 2 ? 4 : 3.2; else if (k && !long) q *= 0.4;
    C.push([{ n, m, doing, who, again: long ? k : null }, q]);
  }
  const castW = C.reduce((a, x) => a + x[1], 0);
  const baseStr = { town: 28, road: 24, wild: 26, deep: 26, sea: 16, hell: 8, sky: 12, seoul: 14 }[g];
  const share = { town: 0.72, road: 0.9, wild: 1.1, deep: 1.2, sea: 0.8, hell: 0.45, sky: 0.55, seoul: 0.8 }[g] || 0.7;
  const strangers = Math.max(baseStr, castW * share) * (mul > 2 ? 0.9 : mul < 1 ? 1.4 : 1); C.push([null, strangers]);
  const c = pickW(C, r()), f = fame(st, w, rank), known = r() < [0.02, 0.12, 0.25, 0.5, 0.75, 0.95][f];
  const kind = c?.m === 'G' ? 'afar' : pickW(c?.again ? [['pass', 15], ['words', 35], ['meet', 35], ['want', 15]] : [['pass', 44], ['words', 30], ['meet', 15], ['want', 11]], r());
  const o = { t: turn, d: day, p: h.place.n, g, kind, known, n: c?.n || '' };
  if (c) { if (c.again) o.again = { p: c.again.place, d: c.again.last, times: c.again.times }; o.doing = c.doing; o.who = c.who; }
  else if (g === 'seoul') { o.who = of(STR.seoul, r()); o.doing = of(STR.say, r()); }
  else if (g === 'town' && r() < 0.32) { o.who = of(late ? STR.night : STR.who, r()); o.doing = of(STR.say, r()); }
  else { const lv = Math.max(3, Math.round((h.lv || 1) * (0.6 + r() * 0.9) + (r() < 0.12 ? 100 : 0))); o.n = of(STR.pn, r()); o.pl = true; o.who = `a player nobody knows, ${of(STR.cl, r())}, Lv ${lv}`; o.doing = `${of(STR[g] || STR.road, r())}; ${of(STR.mood, r())}`; }
  w.meets.push(o); if (w.meets.length > 60) w.meets.splice(0, w.meets.length - 60); return o;
}
const HOW = { pass: "They pass. A detail, half a look, gone; the player may call after them.", words: 'A small exchange if it happens at all: two lines, a joke, a price.', meet: 'A real meeting: they stay a while, for a reason of their own.', want: 'They want something, small and exact, and could ask anybody.', afar: 'Only from afar: a glimpse, a silence going round, other people reacting.' };
export function meetPrompt(m, day) {
  if (!m) return '[OG-MEET, nobody in particular this turn; background people as the place would have them. Never print this line.]';
  const ago = m.again && day != null && m.again.d != null ? Math.round(day - m.again.d) : null;
  const span = ago == null ? '' : ago < 14 ? 'some days ago' : ago < 60 ? `${Math.round(ago / 7)} weeks ago` : ago < 700 ? `${Math.round(ago / 30)} months ago` : `${Math.round(ago / 365)} years ago`;
  return `[OG-MEET: somebody crosses the player's path.\nCast: ${m.n || 'somebody without a name yet'}\nPassing: ${[m.who, m.doing, m.again && `last seen in ${m.again.p}`].filter(Boolean).join('; ')}.\nHOW: ${HOW[m.kind]}${m.again ? ` A REUNION: they and the player have met before${span ? `, ${span}` : ''}. They've lived on since; let them remember something small, perhaps wrong.` : m.known ? " They've heard of the player, and got part of it wrong." : " They've never heard of the player and don't care yet."}${m.pl ? ' A player like any other: nobody sees a level over their head, only gear and how they move.' : ''} If the moment has no room for it, a fight, a closed room, an open heart, leave it out. They were busy before the player came and go on being so. Never print this line.]`;
}

// ---------------------------------------------------------------- who's at the bar at this hour
const RX = new Map(), rx = (s) => RX.get(s) || RX.set(s, new RegExp(s, 'i')).get(s);
const inHours = (s, hr) => { const [a, b] = s.split('-').map(Number); return hr == null || b - a >= 24 || (a < b ? hr >= a && hr < b : hr >= a || hr < b); };
const inArcs = (s, arc) => { if (!s) return true; const [a, b] = s.split('-').map(Number); return arc >= a && arc <= (b || a); };
const GOTO = '(?:to|into|in|at|inside|through|towards?|enter(?:s|ing)?|visit(?:s|ing)?|reach(?:es)?|find|by|open|past)\\s+(?:the\\s+|a\\s+|an\\s+|my\\s+|our\\s+|that\\s+|his\\s+|her\\s+)?(?:\\S+\\s+){0,2}';
const LEAVE = /\b(?:leave|leaving|left|exit|walk out|step out|storm out|get out of|out of) (?:the|this|that|of)\b/i;
/** The spot of the town the player walks into with this message, or is standing in. */
export function spotAt(h, text = '') {
  if (!h) return null; const T = REGULARS.filter((r) => !!r[9] === !!h.real && (era(h) !== 'R' || /^(?:5[2-9]|6\d)/.test(r[8])) && rx(r[1]).test(h.line)); if (!T.length) return null;
  const t = norm(text), last = norm((h.parts || []).slice(-1)[0]), two = norm((h.parts || []).slice(-2).join(' ')), esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let key = '';                                                                       // the word that hit; a spot whose own name it is wins over one that only answers to it
  const best = (f) => { let b = null, n = 0; for (const r of T) for (const w of r[3]) { const k = norm(w), v = f(k) && f(k) + (norm(r[2]).replace(/^the /, '') === k ? 0.5 : 0); if (v > n) { n = v; b = r; key = k; } } return b; };
  const go = t ? best((k) => (t.includes(k) && new RegExp(`\\b${GOTO}${esc(k)}\\b`).test(t) ? k.length + (k.includes(' ') ? 20 : 0) : 0)) : null;
  if (!go && LEAVE.test(text)) return null;
  const at = go || best((k) => { const re = new RegExp(`\\b${esc(k)}\\b`); return re.test(last) ? 100 + k.length : re.test(two) ? k.length : 0; });
  return at ? { town: at[0], spot: at[2], came: !!go, rows: T.filter((r) => r[0] === at[0] && (r[2] === at[2] || key.includes(' ') && r[3].some((w) => norm(w) === key))) } : null;
}
const CHANCE = { a: 0.97, o: 0.62, s: 0.16 };
/** People who belong to this spot, and are in at this hour. The same all evening; another evening may differ. */
export function here(seed, st, x, w, { text = '', people = 'medium' } = {}) {
  const h = st.head; if (!h || people === 'off' || h.fight || COMMAND.test(text) || INTIMATE.test(text) || INTIMATE.test(x.lastText)) return null;
  const at = spotAt(h, text); if (!at) return null;
  const hr = hourOf(h), day = today(h), arc = folkArc(h), block = hr == null ? 'x' : Math.floor(((hr + 24 - 5) % 24) / 6), cast = new Set(h.cast.map((c) => c.who?.n || c.name)), party = new Set(h.party.map((c) => c.who?.n || c.name));
  const all = at.rows.filter((r) => inArcs(r[8], arc) && !noGrid(h, r[4]) && !x.gone.has(r[4]) && r[4] !== h.me?.n && !party.has(r[4])); if (!all.length) return null;
  const up = all.filter((r) => inHours(r[5], hr)), inn = up.filter((r) => cast.has(r[4]) || K.rng(`${seed}|${day}|${block}|${r[4]}|${at.spot}`)() < CHANCE[r[7]]);
  const L = inn.sort((a, b) => cast.has(b[4]) - cast.has(a[4]) || 'aos'.indexOf(a[7]) - 'aos'.indexOf(b[7])).filter((r, i, A) => A.findIndex((q) => q[4] === r[4]) === i).slice(0, 3);
  const keeper = all.filter((r) => r[7] === 'a'), shut = !up.some((r) => r[7] === 'a') && keeper.length && !L.length ? Math.min(...keeper.map((r) => (Number(r[5].split('-')[0]) + 24 - hr) % 24)) + hr : null;
  return { spot: at.spot, town: at.town, hr, in: L.map((r) => ({ n: r[4], does: r[6], k: r[7] })), out: up.filter((r) => r[7] === 'a' && !L.includes(r)).map((r) => r[4]), shut: shut == null ? null : shut % 24 };
}
export function herePrompt(o) {
  if (!o) return '';
  const w = `${o.spot}, ${o.town}${o.hr == null ? '' : `, about ${o.hr}:00`}`;
  if (o.in.length) return `[OG-HERE: ${w}. These belong here and are in at this hour.\nCast: ${o.in.map((p) => p.n).join(', ')}\nPassing: ${o.in.map((p) => `${p.n}, ${p.does}`).join('; ')}.\nThey were here before the player and would be without. Show one or two where the scene has room, in the middle of their own evening; the rest, and everybody else the hour would bring, are background.${o.out.length ? ` Out today: ${o.out.join(', ')}; somebody else minds the place.` : ''} Never print this line.]`;
  return o.shut != null ? `[OG-HERE: ${w}. Shut until ${o.shut}:00, the shutters down, whoever keeps it asleep or at supper. Knocking wakes somebody. Never print this line.]` : `[OG-HERE: ${w}. The usual faces are out just now; other people as the hour would have them. Never print this line.]`;
}
/** For the panel: everybody who belongs to the spot, with their hours. */
export const usual = (h, text = '') => { const at = spotAt(h, text); return at ? { ...at, rows: at.rows.filter((r) => inArcs(r[8], folkArc(h))) } : null; };

// ---------------------------------------------------------------- word from people who aren't here
const KIN = { Grid: [['Sehee', 1, 50], ['Khan', 2, 13], ['Huroi', 3, 50], ['Irene', 4, 50], ['Jishuka', 6, 50], ['Lauel', 8, 50], ['Piaro', 9, 50]] };
const WHY = {
  friend: ['needs a second pair of hands by nightfall', 'has heard something about the player and wants it denied', "has found a thing that's the player's", 'asks for nothing, twice', 'wants a bet settled', "is proud of something small and can't tell anybody else", "can't sleep", 'warns of a name', 'wants advice and will ignore it', 'invites: a place, a day, an hour', 'wants a repair and mentions a discount', 'is lost and pretends to be exploring', 'has seen somebody who looked like the player from behind', 'has news of somebody they both know', 'owes money and pays with a story', "is bored on a watch, a road, a throne", 'has quarrelled and wants to be told who was right', 'has cooked far too much', 'needs an alibi, a harmless one', 'wants to know when the player will be back'],
  heart: ['has written it three times; what arrives is about the weather', 'asks when the player will be back, as if for no reason', 'returns something the player forgot, and keeps something else', 'is angry about a thing that is not the thing', "tells one true sentence and signs with the wrong name", 'has seen something the player would like', 'heard they were hurt and asks nothing about it', 'only wanted to see whether the line works'],
  foe: ['a challenge, with a place and an hour', 'a bill, itemised', 'a flower and no note', "an apology that isn't one", 'an offer that smells', 'a finger pointed at somebody the player likes'],
  guild: ['somebody needs three people and a ladder', 'the board has a new slip nobody wants', 'who ate it, who paid it, who did it', 'a raid at nine, two places left', 'the roof', 'a recruit has asked a question nobody can answer', 'congratulations to somebody, sarcastic and meant'],
  buyer: ['the thing they bought works; that is the problem', 'wants another, for a cousin', 'wants the money back and describes why, at length', 'has been offered three times the price and asks whether to sell', 'says thank you; it held', 'has broken it, politely'],
};
const CALLS = { off: [0, 99], low: [0.02, 8], medium: [0.06, 5], high: [0.16, 3] };
const isPC = (n, who) => ROAM[n]?.[0] === 'A' || who?.h?.[0] === 'P';
/** Somebody thinks of the player from afar. Only people who know them write; a nobody gets no post. */
export function call(seed, st, x, w, { contact = 'medium', text = '' } = {}) {
  const h = st.head, [p0, gap] = CALLS[contact] || CALLS.medium; if (!h || !p0) return null;
  if (h.fight || COMMAND.test(text) || INTIMATE.test(text) || INTIMATE.test(x.lastText) || x.turns < 3) return null;
  const last = w.calls[w.calls.length - 1], quiet = x.turns - (last ? last.t : x.firstTurn - 1); if (quiet < gap) return null;
  const r = K.rng(`${seed}|call`), hr = hourOf(h), late = hr != null && (hr >= 23 || hr < 6), g = ground(h); if (r() >= p0 * (late ? 0.4 : 1) * (quiet > 30 ? 2 : 1)) return null;
  const arc = h.arc || 1, day = today(h), near = new Set([...h.cast, ...h.party].map((c) => c.who?.n || c.name)); if (h.me) near.add(h.me.n);
  const recent = new Set(w.calls.slice(-5).map((c) => c.n)), C = new Map(), put = (n, who, why, q) => { if (!n || near.has(n) || x.gone.has(n)) return; const o = C.get(n); if (!o || o.q < q) C.set(n, { n, who, why, q: q * (recent.has(n) ? 0.15 : 1) }); };
  for (const b of st.bonds.values()) { const n = b.who?.n || b.name; if (b.d <= -50) put(n, b.who, 'foe', 1.2); else if (b.h >= 25) put(n, b.who, 'heart', 5); else if (b.d >= 68) put(n, b.who, 'friend', 4); else if (b.d >= 30) put(n, b.who, 'friend', 2.2); else if (b.d >= 12) put(n, b.who, 'friend', 0.5); }
  for (const [n, a, z] of KIN[h.me?.n] || []) if (arc >= a && arc <= z) put(n, K.whoIs(n), 'friend', 1.6);
  for (const m of x.met.values()) if (m.times > 1 && day != null && day - m.last > 15) put(m.n, m.who, 'friend', 0.8);
  for (const q of x.traces.slice(-6)) if (q.to && q.to.length < 40 && day != null && day - (q.d ?? day) > 4) put(q.to.replace(/\s*\(.*$/, ''), K.whoIs(q.to), 'buyer', 1);
  if (h.guild) for (const n of h.guild.who ? Object.keys(ROAM).filter((k) => K.whoIs(k)?.g === h.guild.who.n) : []) put(n, K.whoIs(n), 'guild', 0.7);
  const me = isPlayer(h), L = [...C.values()].filter((o) => { const pc = isPC(o.n, o.who); return h.real ? pc || o.who?.n === 'Sehee' : pc && me ? true : g !== 'deep' && o.n !== 'Sehee'; }); if (!L.length) return null;
  const c = pickW(L.map((o) => [o, o.q]), r()), pc = isPC(c.n, c.who), why = of(WHY[c.why], r()), k = h.real || era(h) === 'R' ? 'Phone' : c.why === 'guild' ? 'Guild chat' : pc && me ? 'Whisper' : 'Letter';
  const o = { t: x.turns, d: day, n: c.n, k, why, rel: c.why }; w.calls.push(o); if (w.calls.length > 40) w.calls.splice(0, w.calls.length - 40); return o;
}
const FORMS = { Phone: 'the phone buzzes', Whisper: 'a whisper out of nowhere, player to player', 'Guild chat': 'a line in the guild chat, then two more voices', Letter: 'a letter, by courier, bird or somebody\'s child' };
export function callPrompt(o) { return o ? `[OG-CALL: word from somebody who isn't here, if the scene has a free breath.\nCast: ${o.n}\nPassing: ${o.n}; ${FORMS[o.k]}; ${o.why}.\nPrint it as one line of its own, one to four sentences in their own hand and spelling: ${o.k === 'Letter' ? `[Letter from ${o.n}: …]` : `[${o.k}, ${o.n}: …]`}. They stay where they are. It may be left unread, and nobody nags. Never print this line.]` : ''; }

// ---------------------------------------------------------------- sky, feasts, small stories, oddities
const SKIES = {
  mild: { winter: 'snow4 cloud4 clear3 fog2 rain2 wind2', spring: 'rain4 clear5 cloud3 petals2 fog1 wind1', summer: 'clear6 heat2 storm2 cloud2 rain2', autumn: 'rain3 leaves3 fog3 cloud3 clear3 wind2 storm1' },
  cold: { winter: 'snow6 blizzard3 clear3 wind2 fog1', spring: 'snow3 clear3 wind2 rain2 cloud2', summer: 'clear4 cloud3 rain2 fog2', autumn: 'snow3 rain3 wind3 cloud3 clear2' },
  desert: { winter: 'clear6 wind2 sand2 cloud2', all: 'clear5 heat5 sand3 wind1' }, sea: { all: 'clear4 wind3 fog2 storm2 rain2 cloud3' }, hell: { all: 'ash5 embers4 dusk3' }, sky: { all: 'clear4 cloud4 wind3 storm1' },
  east: { winter: 'clear4 snow2 fog2 cloud2', spring: 'petals4 rain3 clear4 fog1', summer: 'rain4 storm3 heat2 clear3', autumn: 'leaves4 fog3 clear3 rain2' }, city: { winter: 'clear6 cloud2 snow1 rain1', spring: 'petals3 rain3 clear4 cloud2', summer: 'rain4 heat4 storm2 clear2', autumn: 'clear4 rain3 leaves2 wind1' },
};
export const SKYTEXT = { clear: 'a clear sky', cloud: 'low cloud', rain: 'rain', storm: 'a thunderstorm', snow: 'snow', blizzard: 'a blizzard', fog: 'fog', wind: 'a hard wind', heat: 'white heat', sand: 'blowing sand', ash: 'falling ash', embers: 'embers on the wind', dusk: 'a red dusk without a sun', petals: 'petals on the wind', leaves: 'leaves on the wind' };
export const climate = (h) => { const s = (h.parts || []).join(' '), g = ground(h); return g === 'deep' ? null : h.real ? 'city' : /\bhell\b|third circle|talima/i.test(s) ? 'hell' : g === 'sky' || /asgard/i.test(s) ? 'sky' : g === 'sea' || /siren|archipelago|\bisland/i.test(s) ? 'sea' : /winston|\bnorth|frontier|frostlight|snow|glacier|bairan/i.test(s) ? 'cold' : /reidan|desert|kesan|beldon|canyon|\bdune/i.test(s) ? 'desert' : /\beast\b|xing|pangea|hwan|kaya|\bpa kingdom|\bcho\b|zodiac/i.test(s) ? 'east' : 'mild'; };
/** Under a roof: by the word for the room, by a named inn or shop, or because the people who sit there know it as one. */
export const spotWords = (h) => [...new Set((spotAt(h)?.rows || []).flatMap((r) => r[3]))].join(' ');
const SHOPNAMES = new Set(SHOPS.filter((s) => !/\b(?:market|stall|ring|fair|docks?|quay|ferry|cart|wagon|garden|yard|terrace|steps|landing|boat|bench)\b/i.test(s[0])).map((s) => norm(s[0]).replace(/^the /, '')));
const roofed = (h) => { const last = (h?.parts || []).slice(-1)[0] || ''; return ROOF.test(last) || SHOPNAMES.has(norm(last).replace(/^the /, '')) || ROOF.test(spotWords(h)); };
const ROOF = /\b(?:inn|tavern|shop|smithy|forge|hall|room|house|palace|office|library|temple|church|clinic|kitchen|cellar|theatre|bath ?house|tea ?house|chapel|studio|capsule|apartment|penthouse|caf[eé]|warehouse|barracks|tower|throne)\b/i;
/** The weather of this town on this day. It holds for hours, and it's the same whoever asks. */
export function weather(seed, h, day) {
  if (!h) return null; const c = climate(h); if (!c || day == null) return null;
  const hr = hourOf(h) ?? 12, L = (SKIES[c][season(day)] || SKIES[c].all).split(' ').map((s) => { const m = s.match(/^([a-z]+)(\d+)$/); return [m[1], Number(m[2])]; }), id = `${seed}|sky|${day}|${h.place?.n}`;
  const base = pickW(L, K.rng(id)()), r = K.rng(`${id}|${Math.floor(hr / 6)}`), k = r() < 0.66 ? base : pickW(L, r());
  return { k, t: SKYTEXT[k], hr, night: hr >= 21 || hr < 5, roof: roofed(h), c };
}
const TOLD = [['blizzard', /\b(?:blizzard|snowstorm)\b/i], ['storm', /\b(?:thunderstorm|storm (?:breaks|broke|rages|raged|rolls|rolled)|thunder (?:rolls|rolled|growls|growled|cracks|cracked))\b/i], ['snow', /\b(?:it(?:'s| is| was|'d been| keeps| kept| starts| started| begins| began)(?: still| on)? snowing|it snow(?:s|ed)|still snowing|snow(?:fall|flakes?)? (?:falls?|fell|falling|drifts?|drifted|is coming down|comes down|keeps falling|begins)|falling snow|snowflakes?)\b/i], ['rain', /\b(?:it(?:'s| is| was|'d been| keeps| kept| starts| started| begins| began)(?: still| on)? raining|it rain(?:s|ed)|still raining|rain(?:drops?)? (?:falls?|fell|falling|hammers?|drums?|drummed|patters?|pours?|poured|runs?|ran|comes down|is coming down|on the (?:roof|shutters|window|cobbles))|in the rain|the rain(?:['’]s)?(?! (?:has |had |is |was )?(?:stop(?:s|ped)?|end(?:s|ed)|over|barrel|gone)\b)|(?:a bit of|light|heavy|cold|warm|thin|fine|pouring|steady|driving) rain|downpour|drizzl(?:e|es|ing))\b/i], ['fog', /\b(?:(?:fog|mist) (?:hangs?|hung|rolls?|rolled|lies|lay|creeps?|crept|sits|drifts?)|thick (?:fog|mist)|in the fog)\b/i], ['sand', /\bsandstorm\b/i]];
/** If the story itself has just named a sky, that one counts. */
const SAIDNOW = [['rain', /\bit(?:['’]s| is)(?: still)? (?:raining|pouring)\b/i], ['snow', /\bit(?:['’]s| is)(?: still)? snowing\b/i]], SPOKEN = /"[^"\n]*"|“[^”\n]*”/g;
export const skyOf = (text) => {
  const s = String(text ?? '').replace(/\r/g, '').replace(/^[\s\S]*?\n[ \t]*\*{3}[ \t]*\n/, '').replace(/\b(?:after|before|since|like|until|when|if|than) (?:the |it )?(?:last |next )?(?:rain|storm|fog|mist|snow)\w*\b/gi, ' ');
  const said = (s.match(SPOKEN) || []).join(' '), told = s.replace(SPOKEN, ' '); return TOLD.find(([, re]) => re.test(told))?.[0] || SAIDNOW.find(([, re]) => re.test(said))?.[0] || null;   // what somebody remembers aloud isn't today's weather
};
export const feastAt = (n, arc) => { if (n == null || arc >= 52) return null; const x = dateOf(n); return FEASTS.find((f) => f[0] === x.d && f[1] === x.m && (arc || 1) >= f[3]) || null; };
export function feastSoon(n, arc, days = 9) { for (let i = 1; i <= days; i++) { const f = feastAt(n + i, arc); if (f) return { f, in: i }; } return null; }
/** Small stories that ran to their end without the player, told where they happened; now and then one that's running somewhere else. */
function small(seed, st, x, w, now, news) {
  const h = st.head, turn = x.turns, ok = (k) => w.told[k] == null || w.told[k] === turn;
  for (let i = 0; i < SIDE.length; i++) {
    const s = SIDE[i]; if (s[2] >= now || s[2] < (w.from ?? 0) || !rx(s[4]).test(h.line) || !ok(`s${i}e`)) continue;
    w.told[`s${i}e`] = turn; if (x.text.includes(s[0]) || s[5].filter((n) => x.met.get(n)?.first >= s[1] - 2 && x.met.get(n).first <= s[2]).length > 1) continue;                  // they were in it
    return `WHILE THE PLAYER WAS ELSEWHERE "${s[0]}" ran its course here: ${s[7][Math.floor(K.rng(`${seed}|side`)() * s[7].length)]}. What stayed: ${s[8]} Let it show, or let somebody tell it`;
  }
  const L = SIDE.map((s, i) => [s, i]).filter(([s, i]) => s[1] <= now && s[2] >= now && !rx(s[4]).test(h.line) && ok(`s${i}n`)); if (!L.length || h.real) return '';
  const old = L.find(([, i]) => w.told[`s${i}n`] === turn), r = K.rng(`${seed}|far`); if (!old && r() >= { low: 0, medium: 0.03, high: 0.07 }[news]) return '';
  const [s, i] = old || L[Math.floor(r() * L.length)]; w.told[`s${i}n`] = turn; return `HEARSAY, if anybody's talking: in ${s[3]} they speak of nothing else than "${s[0]}"; ${s[5].slice(0, 2).join(' and ')} are in it up to the neck`;
}
const LURK = { 'The Lamp at No. 9': 'town', 'The Tune in Three Towns': 'town', 'Forty Stones and One': 'road', 'The Doll Who Writes Home': 'town', "The Emperor's Food Taster": 'town/titan', "The Cartographer's Error": 'town', 'The Weight of One Coin': 'town road', 'What Pip Dropped': 'town', 'The Other Player': 'wild deep', 'Nine Teas': 'town', 'The Knight Who Was Late': 'road wild', "The Fishmonger's Oracle": 'town sea', 'The Chair by the Forge': 'town/22', 'The Beta Tester': 'town road wild', 'Three Straw Hats and a Fourth': 'wild/9', 'The Last Page': 'town/30' };
/** One strange thing in the corner of an eye: how a long secret or a hidden place begins. */
export function oddity(seed, st, x, w, { news = 'medium', text = '' } = {}) {
  const h = st.head, p = { low: 0, medium: 0.035, high: 0.07 }[news]; if (!h || !p || h.fight || COMMAND.test(text) || INTIMATE.test(text) || INTIMATE.test(x.lastText)) return null;
  const last = w.odd[w.odd.length - 1]; if (x.turns - (last ? last.t : x.firstTurn) < (news === 'high' ? 14 : 25)) return null;
  const r = K.rng(`${seed}|odd`); if (r() >= p) return null; const g = ground(h), arc = h.arc || 1, had = new Set(w.odd.map((o) => o.n)), C = [];
  if (!h.real) for (const s of SECRETS) { const [gr, more] = (LURK[s[0]] || 'town').split('/'); if (had.has(s[0]) || x.text.includes(s[0]) || !gr.split(' ').includes(g) || (/^\d+$/.test(more || '') ? arc < Number(more) : more && !norm(h.line).includes(more))) continue; C.push([{ n: s[0], x: s[3] }, 1]); }
  for (const s of SECRETPLACES) if (!had.has(s[0]) && !x.text.includes(s[0]) && s[3] !== '.' && rx(s[3]).test(h.line)) C.push([{ n: s[0], x: `Somebody says: ${s[7]}` }, 3]);
  if (!C.length || era(h) === 'R') return null; const o = { t: x.turns, ...pickW(C, r()) }; w.odd.push(o); return o;
}

// ---------------------------------------------------------------- blood and raids
const BLOOD = [...PEOPLES].sort((a, b) => b[1].length - a[1].length);
export const peopleOf = (h) => { const s = norm(h?.about); return s ? BLOOD.find((p) => new RegExp(`\\b${norm(p[1])}s?\\b`).test(s)) || null : null; };
export const GIFTAT = [1, 50, 150, 300];
export const giftsOf = (p, lv) => (p ? p[6].filter((_, i) => (lv || 1) >= GIFTAT[i]) : []);
export const bloodLine = (h) => { const p = peopleOf(h), L = giftsOf(p, h?.lv); return L.length ? ` By blood, ${p[0].toLowerCase()}: ${L.join('; ')}.` : ''; };
/** The raid boss in the fight, and the phase its health says. */
export function raidOf(h) {
  for (const r of h?.fight?.rows || []) {
    const n = norm(r.name), b = RAIDS.find((z) => z[1].some((k) => n.includes(norm(k)))); if (!b || (h.me && r.who === h.me) || h.party.some((p) => p.who && p.who === r.who)) continue;
    const P = b[7], T = P.map((p) => { const a = p.match(/^(\d+) to (\d+)%/), u = p.match(/^under (\d+)%/); return a ? Number(a[2]) : u ? 0 : null; }), said = Number((`${r.note}`.match(/\bphase (\d)/i) || [])[1]) || 0;
    let i = said ? said - 1 : r.hp == null ? 0 : T.every((z) => z != null) ? T.findIndex((z) => r.hp > z) : Math.floor((100 - r.hp) / 100 * P.length); if (i < 0) i = P.length - 1; i = Math.min(P.length - 1, i);
    return { b, r, i, n: P.length, text: P[i].replace(/^(?:\d+ to \d+%|under \d+%):\s*/, '') };
  }
  return null;
}
export function raidLine(h, seed) { const o = raidOf(h); if (!o) return ''; const s = o.b[8][Math.floor(K.rng(`${seed}|tell`)() * o.b[8].length)]; return ` Raid: ${o.b[0]}${o.r.hp == null ? '' : ` at ${o.r.hp}%`}, phase ${o.i + 1} of ${o.n}: ${dot(o.text)}${s ? ` Its next great blow is seen a breath early: ${s[0]}; then ${s[1]}.` : ''}`; }

// ---------------------------------------------------------------- the story on its dates
/** What the calendar brings this turn. Events before the campaign's first day count as past. */
export function clock(st, x, w, { ahead = 0, phone = false, isolated = false } = {}) {
  const h = st.head, day = today(h), now = day == null ? null : day + ahead; if (!h || now == null) return null;
  w.from ??= now; if (Math.abs((x.firstDay ?? w.from) - w.from) > 1) { w.from = x.firstDay; w.told = {}; }     // another opening was picked
  const turn = x.turns, o = { now, arc: arcOf(now), due: null, next: null, live: [] };
  if (isolated) return o;
  const fresh = (k) => w.told[k] == null || w.told[k] === turn;
  for (let i = 0; i < EVENTS.length; i++) {
    const [t, a, , , d0, d1] = EVENTS[i]; if (d1 < w.from) continue;
    if (d0 > now) { if (K.eraOf(a) === era(h)) o.next ??= { i, t, a, in: d0 - now }; break; }
    if (d0 >= w.from && !o.due && fresh(`${i}b`)) o.due = { i, end: false };
    else if (d1 <= now && !o.due && fresh(`${i}e`)) o.due = { i, end: true };
    if (phone) { o.due = null; for (const [k, d] of [[`${i}b`, d0], [`${i}e`, d1]]) if (d <= now && d >= w.from) w.told[k] ??= turn; }      // out there it comes over the phone, and only what everybody saw
    if (d0 <= now && d1 > now) o.live.push(i);
  }
  if (o.due) {
    const e = EVENTS[o.due.i];
    if (!o.due.end && e[5] < now - 20) { w.told[`${o.due.i}b`] = turn; o.due.end = true; o.due.both = true; }   // a long skip: begin and end in one line
    w.told[`${o.due.i}${o.due.end ? 'e' : 'b'}`] = turn;
  }
  return o;
}
const dot = (s) => (/[.!?)”"]$/.test(s) ? s : `${s}.`);
const NEWS = { W: 'Print it once, inside the story, as its own line: [Phone, Breaking news: …], or on a screen in the street', R: 'Print it once as [Phone, Hunters\' board: …] if it would be heard here, else let somebody bring it', F: 'It has no headline: a rumour at the next table, a line on the board', S: 'Nobody is told. At most one small odd sign, far off' };
const FORM = { W: 'Print it once, inside the story, as its own line: [World message: …]', R: 'Print it once as [Region news, place: …] if it would be heard here, else let somebody bring it', F: 'It has no window: a forum headline, a rumour at the next table', S: 'Nobody is told. At most one small odd sign, far off' };
export function clockPrompt(c, st, x, w, seed, more = {}) {
  if (!c) return '';
  const h = st.head, L = [`${h.real ? 'In Satisfy it is' : 'Today is'} ${dateText(c.now)}, ${season(c.now)}, by the ${era(h) ? 'story\'s own' : 'canon'} calendar arc OG-${String(c.arc).padStart(2, '0')}${h.arc && h.arc !== c.arc ? ` (the header says OG-${String(h.arc).padStart(2, '0')}; let the Arc line follow the date)` : ''}${era(h) === 'R' ? '; the real world, two hundred years after the hammer' : `; ${ratio(c.now)} days here are one outside`}`];
  if (more.sky) L.push(`Sky, unless the scene has already said otherwise: ${more.sky.t}${more.sky.roof ? ', heard from indoors' : ''}`);
  if (more.feast) L.push(`TODAY IS A FEAST, ${more.feast[2]}: ${more.feast[5]}. Eaten: ${more.feast[6]}`); else if (more.soon) L.push(`${more.soon.f[2]} is ${more.soon.in === 1 ? 'tomorrow' : `in ${more.soon.in} days`}; people are getting ready`);
  if (c.due) {
    const e = EVENTS[c.due.i], t = dot(c.due.end ? e[8] : e[7]);
    L.push(`${c.due.end ? 'NOW IT ENDS' : 'NOW IT BEGINS'}, "${e[0]}" (${era({ arc: e[1] }) === 'R' ? 'Sequel' : era({ arc: e[1] }) ? 'Spin-off' : 'Ch'} ${e[2]}): ${t} ${(SCENES[c.due.i] && spots(h).has(SCENES[c.due.i][0]) && e[6] !== 'S') ? 'It happens HERE, where the player is. ' : more.story === 'far' && e[6] !== 'S' ? 'The player hears of it late and from the third mouth. ' : more.story === 'centre' && e[6] !== 'S' ? `One of its people looks for the player over it (${(SCENES[c.due.i]?.[1] || []).filter((n) => n !== h.me?.n).slice(0, 2).join(' or ')}). ` : ''}${c.due.end && w.rec ? 'The player gets the bare fact as a [Satisfy Record] line, so print no system line for it: at most somebody here has heard something, true or not' : (era(h) === 'R' ? NEWS : FORM)[e[6]]}. Change the wording to what's true in this chat; if the player has already taken away its cause, tell what happens instead${c.due.end ? '' : `. The player could: ${e[9]}, or not`}`);
    const tr = x.traces.filter((q) => q.to && c.now - (q.d ?? c.now) > 5); if (c.due.end && tr.length && K.rng(`${seed}|ripple`)() < 0.3) { const q = tr[Math.floor(K.rng(`${seed}|which`)() * tr.length)]; L.push(`RIPPLE: the player's ${q.n}, last with ${q.to}, may have been in it and changed how it went`); }
  } else if (c.live.length) L.push(`Under way elsewhere: ${c.live.slice(0, 2).map((i) => `"${EVENTS[i][0]}"`).join(' and ')}`);
  if (!c.due && c.next) L.push(c.next.in > 21 ? `Nothing of the great story for about ${c.next.in > 60 ? `${Math.round(c.next.in / 30)} months` : `${c.next.in} days`}: ordinary days, and they belong to the player` : `Next, narrator only: "${c.next.t}" in ${c.next.in} day${c.next.in === 1 ? '' : 's'}; don't hurry to it`);
  if (!c.due && x.traces.length) {                                                   // now and then something the player let go of comes back
    const r = K.rng(`${seed}|trace`), can = x.traces.map((q, i) => [q, i]).filter(([q, i]) => c.now - (q.d ?? c.now) >= 12 && x.turns - (w.traces[i] ?? -99) > 25 || w.traces[i] === x.turns);
    if (can.length && (can.some(([, i]) => w.traces[i] === x.turns) || r() < 0.05)) { const [q, i] = can.find(([, j]) => w.traces[j] === x.turns) || can[Math.floor(r() * can.length)]; w.traces[i] = x.turns; L.push(`A TRACE may turn up: ${q.n}, which went to ${q.to || 'somebody'}; seen, heard of, or in another hand by now`); }
  }
  if (more.small) L.push(more.small); if (more.odd) L.push(`AN ODDITY, in passing, half a sentence and no comment: ${more.odd.x} Whoever asks gets one honest detail more; nobody asks, it's gone, and waits`);
  return `[OG-CLOCK, silent: ${L.map((s) => s.replace(/\.$/, '')).join('. ')}. Never print this line.]`;
}

/** Everything that's decided for one turn, once: asked again (a swipe, a redraw) it gives the same answer. Another text is another turn. */
export function decide(seed, st, x, w, opt = {}) {
  const h = st.head, text = opt.text || '', id = opt.chat ?? String(seed).split('|')[0], k = `${x.turns}|${Math.floor(K.rng(text)() * 1e9)}`;
  if (w.now?.t === x.turns && (w.now.k == null || w.now.k === k)) return w.now;
  const back = (L) => L.filter((m) => m.t < x.turns); w.meets = back(w.meets); w.calls = back(w.calls ?? []); w.odd = back(w.odd ?? []); for (const o of [w.told, w.traces]) for (const q of Object.keys(o)) if (o[q] >= x.turns) delete o[q];   // turns taken back
  const set = settingsOf(h, w, opt.base), modes = modesOf(h, w), rate = opt.rate ?? set.people, off = RATES[rate] === 0, rank = h.real && x.lastIn == null && !(h.classes || []).length ? null : myRank(st, x, w), day = today(h);
  let c = opt.clock === false ? null : clock(st, x, w, { ahead: h.real ? Math.floor(opt.drift || 0) : 0, phone: !!h.real, isolated: modes.track === 'isolated' });
  const more = opt.more?.(c) || {}; if (c && more.day > c.now) c = clock(st, x, w, { ahead: more.day - day, phone: true, isolated: modes.track === 'isolated' });          // the player lets time go by: the whole line speaks of the day it leads to
  const at = here(id, st, x, w, { text, people: off ? 'off' : 'medium' }), m = meet(seed, st, x, w, { rate, text, rank, skip: at?.in.map((p) => p.n) || [] });
  const mail = m || c?.due || more.busy || opt.calls === false ? null : call(seed, st, x, w, { contact: set.contact, text }), arc = h.arc || 1, feast = h.real ? null : feastAt(day, arc), sky = weather(id, h, day);
  const quiet = c && !c.due && !m && !mail, bit = quiet ? small(seed, st, x, w, c.now, set.news) : '', odd = quiet && !bit ? oddity(seed, st, x, w, { news: set.news, text }) : null;
  const ev = c?.due && !c.due.end ? `\n[Event: ${EVENTS[c.due.i][0]}]` : '', fe = feast && ground(h) === 'town' ? `\n[OG-CLOCK, a feast today: ${feast[2]}. Never print this line.]` : '';
  const rk = rank == null || opt.clock === false ? '' : ` [OG-RANK, silent: the player's world rank is ${rank.toLocaleString('en-US')}, ${w.pub === false ? `shown to everybody as Anonymous ${anonNo(w, id)}; nobody knows it's them` : 'shown under their name'}. It goes into the Standing line and moves only when this number does. Never print this line.]`;
  const scan = [setPrompt(h, w, opt.base), meetPrompt(m, day) + ev, herePrompt(at), callPrompt(mail), more.scan].filter(Boolean).join('\n') + fe;
  return (w.now = { t: x.turns, k, m, at, mail, odd: odd?.n || null, due: c?.due ? { i: c.due.i, end: c.due.end } : null, scan, note: clockPrompt(c, st, x, w, seed, { sky, feast, soon: feast || h.real ? null : feastSoon(day, arc, 4), small: bit, odd, story: set.story }) + rk, aside: more.note || '' });
}
// ---------------------------------------------------------------- the unified ranking
export const eraOf = (arc) => ERAS.find(([a, z]) => arc >= a && arc <= z) || ERAS[0];
/** Place for a level, from the rows the novel gives and a long tail below them. */
export function placeFor(lv, arc) {
  const R = eraOf(arc)[3], top = R[0]; if (lv > top[2]) return 1;
  for (let i = 1; i < R.length; i++) { const a = R[i - 1], b = R[i]; if (lv > b[2]) { const t = a[2] === b[2] ? 0 : (a[2] - lv) / (a[2] - b[2]); return Math.max(a[0] + 1, Math.round(Math.exp(Math.log(a[0]) + t * (Math.log(b[0]) - Math.log(a[0]))))); } }
  const z = R[R.length - 1], k = 11 * Math.max(1, z[2] / 225), p = z[0] * Math.exp((z[2] - lv) / k); return Math.round(Math.min(p, 1.94e9 - lv * 3e6));
}
const ROUND = [1e9, 5e8, 1e8, 5e7, 1e7, 5e6, 1e6, 5e5, 1e5, 5e4, 1e4, 5000, 1000, 500, 100, 50, 10, 3, 1];
/** The next round place above a rank: { p, lv: the level that is good for it, from: the level the stretch begins at }. Null for the first. */
export function nextPlace(lv, rank, arc) {
  const i = ROUND.findIndex((p) => p < rank); if (i < 0) return null;
  const need = (p) => { let l = 1; while (l < 2000 && placeFor(l, arc) > p) l++; return l; };
  return { p: ROUND[i], lv: need(ROUND[i]), from: i ? need(ROUND[i - 1]) : 1 };
}
export const isPlayer = (h) => !!h && !/\bnpc\b|\b(?:demon|dragon|god|goddess|spirit|beast|elf|orc|vampire) (?:born|native|by birth)|\bborn (?:inside|here|in there|in Satisfy)\b|\bone life\b/i.test(`${h.about} ${h.classLine}`) && !(h.me && h.me.h && h.me.h[0] === 'N');
const cleanN = (n) => n.replace(/ the ranker$/, '');
/** The saved place moves only after something that would be told: a story checkpoint, a great deed, ten levels. */
export function myRank(st, x, w) {
  const h = st.head; if (!h || !isPlayer(h) || era(h)) return null;          // the copies have no ranking, and two hundred years later nobody keeps one
  const key = [h.arc, Math.floor(h.lv / 10), x.big.length, Object.keys(w.told).filter((k) => k.endsWith('e')).length].join('|');
  if (!w.rank || w.rank.key !== key || Math.abs(h.lv - w.rank.lv) >= 10) { const own = h.me && eraOf(h.arc)[3].find((r) => cleanN(r[1]) === h.me.n), r = own ? own[0] : placeFor(h.lv, h.arc || 1); w.rank = { key, lv: h.lv, r, was: w.rank && w.rank.r !== r ? w.rank.r : w.rank?.was ?? null }; }
  return w.rank.r;
}
export const anonNo = (w, seed) => (w.anon ||= 100 + Math.floor(K.rng(`${seed}|anon`)() * 899));
/** The rows to show: the great ones of the era, the player among them, moves the story printed. */
export function board(st, x, w, me = '') {
  const h = st.head, arc = h?.arc || 1, era = eraOf(arc), r0 = K.rng(`board|${arc}`), L = era[3].map((r) => ({ p: r[0], n: cleanN(r[1]), lv: r[2], f: r[3] }));
  for (let i = 10; i + 1 < L.length && L[i + 1].p <= 20; i++) if (L[i].f === 'o' && L[i + 1].f === 'o' && r0() < 0.35) { const a = L[i], b = L[i + 1];[a.n, b.n] = [b.n, a.n]; i++; }   // small changes from arc to arc
  for (const m of x.rankMoves) if (m.arc >= era[0] && m.arc <= era[1]) { const a = L.find((r) => norm(r.n) === norm(m.n)); if (a) { const b = L.find((r) => r.p === m.b); if (b && b !== a) { b.p = a.p; } a.was ??= m.a; a.p = m.b; } }
  const rank = myRank(st, x, w);
  if (rank != null && !L.some((r) => r.n === (h.me?.n || '\0'))) { for (const r of L) if (r.p >= rank && rank <= 1000) r.p++; L.push({ p: rank, n: w.pub === false ? `Anonymous ${w.anon}` : me || h.name || 'You', lv: h.lv, me: true }); }
  else { const y = L.find((r) => r.n === h?.me?.n); if (y) y.me = true; }
  return { talk: era[2], rows: L.sort((a, b) => a.p - b.p), rank, span: [era[0], era[1]] };
}
export const behind = (n) => { const k = String(n).match(/^Anonymous (\d+)$/); return k ? HIDDEN[k[1]] || null : null; };

// ---------------------------------------------------------------- small counts
const NOTBEAST = [...DUNGEONS, ...SHOPS].map((d) => norm(d[0])).filter((n) => n.includes(' '));
/** Creatures the story has named; a cellar called after geese isn't a goose. */
export const seenBeasts = (x) => { let t = norm(x.text); for (const n of NOTBEAST) if (t.includes(n)) t = t.split(n).join(' '); return new Set(MONSTERS.filter((m) => { const n = norm(m[0].split(',')[0]), [a, b] = n.split('/'); if (b) return new RegExp(`(?:^|[^a-z])(?:${a}(?:/|,? (?:the |a )?)${b}|${b},? ${a})(?![a-z])`).test(t); return t.includes(n) && new RegExp(`(?:^|[^a-z])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?(?![a-z])`).test(t); }).map((m) => m[0])); };
export const seenNames = (x, L) => { const t = norm(x.text); return new Set(L.filter((n) => t.includes(norm(n)))); };

// ---------------------------------------------------------------- the map that starts nearly empty
/** Names of places the player may know: been there, heard of it in the story, next door to where they started, and the four names everybody knows. */
export function knownPlaces(PLACES, st, x) {
  const later = !!era(st.head) && era(st.head) === 'R', o = new Set(st.visited), t = norm(x.text), from = st.first?.place, WORLDKNOWN = /^(?:Patrian|Winston|Reinhardt|Titan|Rolling and the Vatican|Two worlds|Gangnam|Incheon Airport)$/, told = new Set((st.homes || []).map((x) => norm(x.n)));
  for (const p of PLACES) { if (o.has(p.n) || !!p.e !== later) continue; if (p.h && !p.pub) { if (told.has(norm(p.n))) o.add(p.n); continue; } if (WORLDKNOWN.test(p.n) || (from && p.m === from.m && Math.hypot(p.x - from.x, (p.y - from.y) * 0.75) < (p.m === 'satisfy' ? 9 : p.m === 'world' ? 2 : 14))) o.add(p.n); else for (const k of [p.n, ...(p.k || [])]) { const q = norm(k); if (q.length > 3 && t.includes(q) && new RegExp(`(?:^|[^a-z])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`).test(t)) { o.add(p.n); break; } } }
  return o;
}
