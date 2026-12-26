// Overgeared Companion for SillyTavern.
// Reads the WORLD STATE header of the Overgeared Living World card, draws a game HUD from it and keeps your skill trees and stats.
// It never calls a model by itself. It adds short notes to the prompt (your build, the calendar, who's here, who writes) that you can switch off.
import { CLASSES, CAST, PLACES, ARCS, GUILDS, GTREE, GLEVELS, LIVES } from './data.js';
import { mountGlobe, fogField } from './globe.js';
import { crestSvg } from './crest.js';
import * as K from './core.js';
import * as W from './world.js';
import * as Stage from './stage.js';
import { makeFrame, makeWindow } from './win.js';
import * as Q from './quests.js';
import * as Life from './life.js';
import * as Phone from './phone.js';
import * as Name from './name.js';
import * as Sound from './sound.js';
import * as Music from './music.js';
import { TRACKS } from './music-data.js';
import * as Setup from './setup.js';
import { EVENTS, ERAS, MONSTERS, SPELLS, TRADES, DUNGEONS, SHOPS, TOWNS, ACHIEVE, SETS, SCENES, SCENEART, MOUNTS, HOMES, RAIDS, PEOPLES, SECRETPLACES, FEASTS, ARENAS } from './world-data.js';

const HERE = new URL('.', import.meta.url).href;
const pic = (kind, f) => `${HERE}images/${kind}/${f}.webp`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const ctx = () => globalThis.SillyTavern?.getContext?.();
const MAPNAME = { satisfy: 'Satisfy', korea: 'Korea', seoul: 'Seoul', world: 'The world' };
const RC = { normal: '#b9c0cc', rare: '#5aa9e6', epic: '#b98cff', unique: '#ffd166', legendary: '#ff9d3c', myth: '#ff6b8b' };

// ------------------------------------------------------------------ settings (this browser) and build (this chat)
const KEY = 'og_companion', DEF = { open: true, small: null, fold: false, tab: 'scene', hud: true, fate: true, strip: true, size: 1, spoil: false, clock: true, book: 'monsters', bg: true, sky: true, cards: true, sound: true, mus: true, fx: true, amb: true, vmus: 0.5, vfx: 0.35, vamb: 0.3, geo: {}, fog: true, brief: true, auto: true, qfold: true };
let S = { ...DEF }; try { S = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* first run */ }
if ('vol' in S) { S.vfx = S.vamb = S.vol; delete S.vol; } if (S.pos && !S.geo?.wide) S.geo = { ...S.geo, wide: { x: S.pos[0], y: S.pos[1] } }; delete S.pos;                       // from version 5.0
const base = () => (S.meet && S.meet !== 'normal' ? { people: { off: 'off', rare: 'low', lively: 'high' }[S.meet] || 'medium' } : {});   // a choice made in version 4 still counts
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* blocked */ } };
let wd = null, cal = null, bookAt = null, st = { head: null }, B = K.newBuild(), F = null, card, over, bubble, news = [], sheet = null, treeId = null, node = null, mapId = null, mapPin = null, picAt = 0, lookAt = null, drawn = '', gsel = null, gview = 'house', find = '', pshow = 'here', backTo = null, ytab = 'home', undoNote = null, turnSeen = null, known = null, sky = null;
const chatId = () => { const c = ctx(); return String(c?.getCurrentChatId?.() ?? c?.chatId ?? ''); };
const ours = () => { const c = ctx(); return /overgeared|\bsatisfy\b/i.test(`${c?.name2 || ''} ${c?.characters?.[c?.characterId]?.name || ''}`) || !!(st.head && st.head.arc); };

function loadBuild() {
  const b = ctx()?.chatMetadata?.og_companion; B = K.openBuild(b); if (b?.v !== 1) B.auto.on = S.auto;
}
function saveBuild() {
  const c = ctx(); if (!c?.chatMetadata) return;
  const now = JSON.stringify(B); if (JSON.stringify(c.chatMetadata.og_companion ?? null) === now) return;
  c.chatMetadata.og_companion = JSON.parse(now); (c.saveMetadataDebounced || c.saveMetadata)?.call(c);
}
/** One pass: read the chat, update the build, tell the model, redraw. */
let deciding = false;
function refresh() {
  const c = ctx(); if (!c) return;
  st = K.readChat(c.chat || []);
  wd = W.readWorld(c.chat || []); ql = Q.questLog(c.chat || []); lf = Life.readLife(c.chat || []); nm = Name.readName(c.chat || [], lf);
  if (st.head) { for (const n of K.sync(B, st)) { news.push(n); toast(n); } K.noteRanks(B, wd.skill); if (K.ownWord(B, st.head)) toast(['own', [B.auto.on ? 'Your points are placed for you again' : 'You place your points yourself now', 'The switch is under Stats.']]); const put = ours() && S.hud && !/companion off/i.test(st.head.modes) && K.spendAll(B, st.head); if (put) toast(['placed', K.placedText(B, put)]); }
  const w = W.world(B), seed = `${chatId()}|${wd.turns}`, last = (c.chat || []).filter((m) => !m.is_system).pop();
  if (ours() && last?.is_user) { const ask = K.readAsk(last.mes), k = `${wd.turns}|${JSON.stringify(ask)}`; if (Object.keys(ask).length && w.asked !== k) { w.asked = k; for (const [q, v] of Object.entries(ask)) W.choose(st.head, w, q, v); if (!st.head) saveBuild(); } }   // typed settings count at once, whatever the model does with them
  if (st.head && ours() && (deciding || last?.is_user)) W.decide(seed, st, wd, w, { base: base(), chat: chatId(), text: (c.chat || []).filter((m) => m.is_user).pop()?.mes || '', clock: S.clock, drift: lf?.drift || 0, more: () => { const text = (c.chat || []).filter((m) => m.is_user).pop()?.mes || '', p = lf && S.clock ? Phone.phoneTurn(st, wd, w, { text, drift: lf.drift, bills: Life.billsOf(lf) }) : null, n = Name.nameTurn(nm, wd, w, { drift: lf?.drift || 0, quiet: !!p }); return { scan: [p?.scan, n.scan].filter(Boolean).join('\n'), note: [p?.note, n.note].filter(Boolean).join('\n'), busy: !!p || n.busy, day: p?.d }; } });
  if (st.head) { questNews(); lifeNews(); saveBuild(); }
  F = K.fate(`${chatId()}|${(c.chat || []).filter((m) => m.is_user).length}`, B);
  known = null; tell(); around(); draw(); news5(c);
}
/** What has changed in the quest list since the last look: a line in the corner, and nothing at all when an old chat is opened. */
let lf = null, nm = null, pastOpen = false, ql = { open: [], offered: [], past: [], clock: null }, qOpen = '';
function questNews() {
  const all = [...ql.open, ...ql.offered, ...ql.past.slice(0, 12)], now = {}; for (const q of all) now[Q.keyOf(q)] ??= q.state; const was = B.q; B.q = now; if (!was || !ours()) return;
  const say = { open: ['📜 Quest accepted', 'It stands in your quest tab.'], done: ['✔ Quest done', 'It has left your list.'], failed: ['✖ Quest failed', 'It has left your list.'], expired: ['⌛ Time is up', 'This quest has run out.'] };
  for (const q of all) { const k = Q.keyOf(q); if (now[k] !== q.state || was[k] === q.state || (!was[k] && q.end != null)) continue; if (say[q.state]) toast(['own', [q.title, `${say[q.state][0]}. ${say[q.state][1]}`]]); if (q.state === 'open') (B.qnew ??= {})[k] = 1; }
  const soon = ql.open.find((q) => q.whole && q.left != null && q.left <= Math.min(1440, q.whole / 4) && !B.qsoon?.includes(Q.keyOf(q))); if (soon) { (B.qsoon ??= []).push(Q.keyOf(soon)); if (B.qsoon.length > 20) B.qsoon.shift(); toast(['own', [soon.title, `⏳ Only ${Q.span(soon.left)} left.`]]); }
}
/** Rent day, a shift, a date, the hours in the capsule: one line in the corner each, once. */
function lifeNews() {
  const L = [...Life.lifeNews(lf), ...Name.nameNews(nm), ...phoneNews()], was = B.ln; B.ln = [...(was || []), ...L.map((x) => x[0]).filter((k) => !was?.includes(k))].slice(-90); if (!was || !ours()) return;
  for (const [k, a, b] of L) if (a && !was.includes(k)) toast(['own', [a, b]]);
}
/** What Satisfy has done without the player, as the phone tells it: everything the whole world saw, up to today. */
const worldDay = () => { const d = W.today(st.head); return d == null ? null : d + (st.head.real ? Math.floor(lf?.drift || 0) : 0); };
const awayFor = () => { const d = worldDay(); return wd?.lastIn == null || d == null ? 0 : d - wd.lastIn; };
const phoneFeed = () => (lf && st.head && S.clock ? Phone.feed(wd?.firstDay ?? worldDay() ?? 1, worldDay(), { me: st.head.me, gone: wd?.gone }) : []);
/** It buzzes only while they're outside. After a long time away the newest two, and how many more. */
function phoneNews() {
  if (!lf?.out) return []; const L = phoneFeed().slice(0, 40).filter((p) => p.d >= (wd?.lastIn ?? 0) && !B.ln?.includes(`p${p.i}`)); if (!L.length) return []; const rest = L.length - 2;
  return L.map((p, i) => (i < 2 ? [`p${p.i}`, `📱 ${p.s}`, `${p.t}${i === 1 && rest > 0 ? ` And ${rest} more, under Life.` : ''}`] : [`p${p.i}`, '', '']));
}
function tell() {
  const c = ctx(); if (!c?.setExtensionPrompt) return;
  const on = ours() && S.hud && st.head && !/companion off/i.test(st.head.modes);
  const now = B.w?.now, live = ours() && st.head && !/companion off/i.test(st.head.modes) && now?.t === wd?.turns;
  c.setExtensionPrompt(`${KEY}_world`, live ? [S.clock ? now.note : '', now.aside].filter(Boolean).join('\n') : '', 1, 1, false, 0);
  c.setExtensionPrompt(`${KEY}_meet`, ours() && st.head ? (live ? now.scan : [W.setPrompt(st.head, W.world(B), base()), W.meetPrompt(null)].filter(Boolean).join('\n')) : '', 1, 1, true, 0);   // scanned by the lorebook: the name brings that person's whole record
  c.setExtensionPrompt(`${KEY}_quests`, on ? Q.questPrompt(ql, (c.chat || []).filter((m) => !m.is_system)) : '', 1, 1, false, 0);   // terms and time of the running quests
  c.setExtensionPrompt(`${KEY}_life`, on ? Life.lifePrompt(lf) : '', 1, 1, true, 0);   // rent, shift, dates, the body; scanned, so that the rules for them come along
  c.setExtensionPrompt(`${KEY}_head`, ours() ? K.headPrompt(st) : '', 1, 1, true, 0);   // a reply without its header: the old one steps in, scanned like the header itself
  c.setExtensionPrompt(KEY, on ? K.hudPrompt(B, st.head, S.fate ? F : null, st, W.bloodLine(st.head) + W.raidLine(st.head, `${chatId()}|${wd?.turns}`)) : '', 1, 1, false, 0);   // in chat, one message up, as system
}
// ------------------------------------------------------------------ what's around you: the place behind the chat, the sky, the sounds
const SKYICON = { clear: '☀️', cloud: '☁️', rain: '🌧', storm: '⛈', snow: '🌨', blizzard: '❄️', fog: '🌫', wind: '🌬', heat: '🔆', sand: '🏜', ash: '🌋', embers: '🔥', dusk: '🌆', petals: '🌸', leaves: '🍂' };
function skyNow() {
  const h = st.head; if (!h) return null; const s = W.weather(chatId(), h, W.today(h)); if (!s) return null;
  const told = W.skyOf((ctx()?.chat || []).filter((m) => !m.is_user && !m.is_system).pop()?.mes); if (told && told !== s.k && W.SKYTEXT[told]) { s.k = told; s.t = W.SKYTEXT[told]; } return s;
}
const seedOf = (s) => { let n = 7; for (const c of String(s)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n; };
/** The scene as the soundtrack needs it: who stands against you, how far a boss is gone, where you are, what kind of moment it is. */
function musicOf(h, o) {
  const c = ctx(), L = (c?.chat || []).filter((m) => !m.is_system), i = L.length - 1, m = L[i]?.is_user ? L[i - 1] : L[i], text = String(m?.mes || ''), told = text.replace(/<[^>]+>/g, ' '), body = told.slice(Math.max(0, told.search(/\n\s*\*{3}\s*\n/)));
  const mine = (r) => (h.me && r.who === h.me) || /^(?:you|me)$/i.test(r.name) || h.party.some((p) => (p.who && p.who === r.who) || K.norm?.(p.n) === K.norm?.(r.name)) || /\b(?:ally|allies|party|your side|with you|summon(?:ed)? by you|pet)\b/i.test(r.note || '');
  const foes = (h.fight?.rows || []).filter((r) => !mine(r)), raid = W.raidOf(h), before = st.prev, wasBig = before?.fight && (W.raidOf(before) || Music.state().scene.match(/^(?:boss|yatan|servant)/));
  return { ...o, fight: !!h.fight && !/\b(?:fight|combat|raid) (?:is )?(?:over|won|ended)\b/i.test(text), foes: foes.map((r) => `${r.name} ${r.note || ''}`), person: foes.length === 1 && !!foes[0].who, hp: foes[0]?.hp, raid: raid && { name: raid.b[0], i: raid.i, n: raid.n }, arena: /\barena|colosseum|stadium|duel/i.test(o.spot),
    won: !h.fight && !!wasBig && !/\[You have died\b/i.test(text), dead: /\[You have died\b/i.test(text), said: L[i]?.is_user ? String(L[i].mes || '') : L[i - 1]?.is_user ? String(L[i - 1].mes || '') : '', feast: !!W.feastAt(W.today(h), h.arc), real: !!h.real, place: h.place?.n || '', parts: (h.parts || []).join(' · '), region: h.place?.rg || '', climate: W.climate(h), text: body };
}
function around() {
  const h = st.head; if (!ours() || !h) { sky = null; Stage.clear(); Sound.scene({}, ours() ? false : null); return; }
  sky = skyNow(); const L = h.place.i || [], f = L.length ? L[(picAt + L.length * 99) % L.length] : null, hour = W.hourOf(h);
  Stage.place(f ? pic('places', f) : '', hour, S.bg); Stage.weather(sky && !sky.roof ? sky.k : '', S.sky);
  const spot = `${h.parts?.slice(-1)[0] || ''} ${W.spotWords(h)}`, o = { ground: W.ground(h), roof: sky?.roof, sky: sky?.k, hour, fight: !!h.fight, spot };
  Sound.scene(o, musicOf(h, o), seedOf(`${chatId()}|${h.place?.n}|${h.when}`));
}
const seenKey = (c) => { const L = c.chat || [], m = L[L.length - 1]; return { i: L.length - 1, m, k: `${L.length - 1}|${String(m?.mes ?? '').length}` }; };
/** Signals and title cards for a reply that has just arrived. Opening an old chat makes no noise. */
function news5(c) {
  const s = seenKey(c); if (turnSeen == null || !ours()) { turnSeen = s; return; }
  if (s.i <= turnSeen.i || !s.m || s.m.is_user || s.m.is_system) { if (s.i < turnSeen.i) turnSeen = s; return; }
  if (c.streamingProcessor && !c.streamingProcessor.isFinished && c.isGenerating?.()) return;                                                              // still being written
  turnSeen = s; const w = W.world(B), h = K.readHeader(s.m.mes), text = String(s.m.mes), win = K.readWindows(text), has = (re) => re.test(text);
  const cues = [has(/\[You have died\b/i) && 'death', has(/\[Level up\b/i) && 'level', has(/###\s*(?:SECRET|HIDDEN)\s+QUEST/i) && 'secret', has(/###\s*(?:\w+\s+)?QUEST\s*###/i) && 'quest', (win.found.length || has(/\[(?:Skill (?:created|awakened)|Title|Advancement)\b/i)) && 'skill', (win.places.length || win.homes.length) && 'found', has(/\[World message\b/i) && 'world', (win.post.length || win.buzz) && (win.post[0]?.k === 'whisper' ? 'whisper' : 'letter'), has(/\[(?:Loot|Sold|Won|Crafted)\b/i) && 'coin'].filter(Boolean);
  cues.slice(0, 2).forEach((k, i) => setTimeout(() => Sound.cue(k), i * 700)); if (!S.cards || !h) return;
  const was = st.prev, due = w.now?.due, a = K.arcByNo(h.arc), art = (m) => (SCENEART[m] != null ? { img: pic('scenes', m), by: SCENEART[m] ? `Picture by ${esc(SCENEART[m])}` : '' } : {});
  const faces = (L) => L.map((n) => K.whoIs(n)).filter(Boolean).slice(0, 5).map((p) => face(p, p.n, 'mid')).join('');
  if (was?.arc && h.arc && h.arc > was.arc && a) { const i = EVENTS.findIndex((e) => e[1] === h.arc), sc = SCENES[i]; Stage.title({ over: `Arc ${a[0]}`, name: esc(a[1]), sub: esc(W.aboutDate(W.today(h) ?? 1)), faces: sc ? faces(sc[1]) : '', ...art(sc?.[2]) }); Sound.cue('world'); }
  else if (due && !due.end && EVENTS[due.i][6] !== 'S' && W.settingsOf(h, w, base()).story !== 'far') { const e = EVENTS[due.i], sc = SCENES[due.i]; Stage.title({ over: W.spots(h).has(sc[0]) ? 'Here and now' : `Somewhere in Satisfy: ${esc(sc[0])}`, name: esc(e[0]), faces: faces(sc[1]), ...art(sc[2]) }); }
  else if (feastCard(h, was)) { const f = W.feastAt(W.today(h), h.arc); Stage.title({ over: 'A feast today', name: esc(f[2].split(',')[0]), sub: esc(`On the table: ${f[6]}`), ...art(FEASTART[FEASTS.indexOf(f)]) }); Sound.cue('found'); }
  else if (win.places.length) { const p = win.places[0]; Stage.title({ small: true, over: 'Discovered', name: esc(p.n), sub: esc(p.what), ...(h.place.i?.[0] ? { img: pic('places', h.place.i[0]) } : {}) }); }
  else if (win.homes.length) { const p = win.homes[0], q = PLACES.find((x) => x.n === p.n); Stage.title({ small: true, over: 'Address learned', name: esc(p.n), sub: esc(p.where), ...(q?.i?.[0] ? { img: pic('places', q.i[0]) } : {}) }); }
  else if (h.known && was && was.place !== h.place && !visitedBefore(c, h.place.n, s.i)) Stage.title({ small: true, over: esc(h.where.slice(0, -1).slice(-2).join(' › ')), name: esc(h.place.n), ...(h.place.i?.[0] ? { img: pic('places', h.place.i[0]) } : {}) });
}
/** One motif a feast, in the almanac's order. */
export const FEASTART = ['fireworks', 'banquet', 'cat', 'field', 'festival', 'emptyforge', 'light', 'fireworks', 'stars', 'fireworks', 'river', 'harvest', 'army', 'harvest', 'woods', 'soul', 'banquet', 'vampire', 'smithy'];
const feastCard = (h, was) => { const f = h && !h.real && !h.fight && W.feastAt(W.today(h), h.arc); return !!f && f !== (was && W.feastAt(W.today(was), was.arc)) && W.ground(h) === 'town'; };
const visitedBefore = (c, n, upto) => (c.chat || []).slice(0, upto).some((m) => !m.is_user && K.readHeader(m.mes)?.place?.n === n);
/** SillyTavern's own settings: what belongs to this card is done quietly, the rest waits for one tap. */
let holds = [], fixing = false;
/** Up to 1000 px SillyTavern turns into a phone page and the chat fills the screen. There the panel waits behind its round button, unless a setting needs a tap first. */
const narrow = () => innerWidth <= 1000, shown = () => (narrow() ? S.small ?? holds.some((x) => x.fix) : S.open), show = (v) => { if (narrow()) S.small = v; else S.open = v; keep(); };
function look() { const c = ctx(); holds = ours() && c && !c.lumi ? Setup.check(c).filter((x) => !x.ok) : []; return holds; }
async function plugIn(all) {
  const c = ctx(); if (!c || fixing) return; fixing = true; draw();
  try { const r = await Setup.fixAll(c, all ? null : (x) => x.own); if (r.before && all) undoNote = r.before; if (r.done.length) globalThis.toastr?.success(esc(r.done.join(', ')), 'Satisfy is plugged in'); if (r.failed.length) globalThis.toastr?.warning(esc(r.failed.join(', ')), "Couldn't change"); } finally { fixing = false; look(); draw(); }
}
/** The card's own lorebook and windows, when SillyTavern has been told not to ask about them: then nobody else would link them. */
let askedFor = '';
function selfPlug() {
  const c = ctx(), ch = c?.characters?.[c?.characterId]; if (!ch || !ours() || fixing || askedFor === ch.avatar || Setup.asking()) return;
  const L = look().filter((x) => x.own && x.fix); if (!L.length) return; const p = c.powerUserSettings || {}; askedFor = ch.avatar;
  if (p.world_import_dialog === false && L.some((x) => x.id === 'book')) plugIn(false); else draw();
}
function toast([kind, name]) {
  const t = { own: name, class: ['🌳 Class discovered', `${name}. Open your skill tree.`], skill: ['✨ Skill unlocked', name], made: ['✨ A skill of your own', name], reset: ['⏪ A new start', `Level ${name}. The sheet has been set back with you.`], placed: ['⬆ Points placed for you', `${name}${S.autoTold ? '' : '. You can take them back under Stats.'}`] }[kind]; if (kind === 'placed' && !S.autoTold) { S.autoTold = true; keep(); }
  try { globalThis.toastr?.[String(t[0]).startsWith('📱') ? 'info' : 'success'](esc(t[1]), t[0]); } catch { /* no toast here */ }
}
function type(text) {
  if (ctx()?.ogType) { ctx().ogType(text); return; }                                                                             // the edition for Tavo
  const box = document.querySelector('#send_textarea'); if (!box) return;
  box.value = box.value ? `${box.value.replace(/\s+$/, '')} ${text}` : text; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus();
}

// ------------------------------------------------------------------ small pieces
const TINTS = ['#f0a33a', '#5aa9e6', '#e0564a', '#7bd389', '#b98cff', '#ff8fab', '#4fd1c5', '#e6c35c'];
const tint = (n) => TINTS[[...String(n)].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];
function face(who, name, cls = '', look) {
  const l = look || K.chooseLook(who, st.head?.arc, st.head?.real);
  const label = who?.n || name || '?';
  const box = (inner, c = '') => `<span class="og-face ${cls}${c}" style="--c:${tint(label)}" ${c ? `role="img" aria-label="${esc(label)}"` : ''}>${inner}</span>`;
  if (l) return box(`<img src="${pic('faces', l[3])}" alt="${esc(label)}" loading="lazy" draggable="false">`);
  return box(esc(who?.em || label.replace(/^(?:the|a|an) /i, '')[0]?.toUpperCase() || '?'), ' og-letter');
}
const crest = (g, cls = '') => { const h = [...String(g?.n || g?.name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0), c = g?.c || g?.who?.c || [['#7b2d3b', '#2f5d73', '#5b4a8a', '#7a5a2c'][h % 4], ['#1d1a22', '#d8cfb8', '#a77f2e'][h % 3], '🏰', h % 5]; return `<span class="og-crest ${cls}">${crestSvg(...c)}</span>`; };
const userPic = () => { const i = ctx()?.lumi ? ctx().lumi.userPic() : document.querySelector('#chat .mes[is_user="true"] .avatar img'); return i ? `<span class="og-face big" style="--c:#f0a33a"><img src="${esc(i.src)}" alt="You" draggable="false"></span>` : face(null, ctx()?.name1 || 'You', 'big'); };
const BARS = { hp: ['HP', '❤'], mp: ['MP', '🔷'], sp: ['SP', '🟢'], xp: ['EXP', '⭐'] };
function bar(k, v, old, extra = '') {
  const d = old == null || v == null ? 0 : v - old;
  return `<div class="og-bar ${k} ${k === 'hp' && v != null ? (v > 50 ? '' : v > 20 ? 'half' : 'low') : ''}"><span class="og-bl">${BARS[k][0]}</span><span class="og-track" role="meter" aria-label="${BARS[k][0]}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v ?? 0}"><i style="width:${v ?? 0}%"></i></span><b>${v == null ? '–' : `${v}%`}</b>${d ? `<em class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</em>` : ''}${extra}</div>`;
}
const tiny = (k, v) => (v == null ? '' : `<span class="og-tiny ${k}" title="${BARS[k][0]} ${v}%"><i style="width:${v}%"></i></span>`);
const KIT = [[/dagger|knife|cleaver/i, '🗡'], [/greatsword|sword|blade|saber|sabre|katana|iyarugt/i, '⚔'], [/bow|arrow|quiver/i, '🏹'], [/axe|hatchet/i, '🪓'], [/hammer|mallet|anvil/i, '⚒'], [/spear|lance|staff|wand|rod|pole/i, '🪄'], [/shield/i, '🛡'], [/helm|hat|cap|crown|hood|mask|circlet/i, '🪖'], [/boots?|shoes?|greaves|sandals?/i, '🥾'], [/gloves?|gauntlets?/i, '🧤'], [/armou?r|mail|plate|robe|coat|cloak|apron|shirt|clothes|vest|trousers|pants/i, '🧥'], [/ring|necklace|amulet|earring|bracelet|pendant/i, '💍'], [/potion|elixir|flask|vial|ointment|tea/i, '🧪'], [/scroll|book|letter|map|note|contract|recipe|blueprint/i, '📜'], [/ore|ingot|mithril|iron|steel|adamantium|pavranium|orichalcum|metal|mineral|coal/i, '⛏'], [/stone|gem|crystal|ruby|sapphire|pearl|jewel/i, '💎'], [/bread|stew|meat|fish|cheese|apple|soup|cake|meal|ration|food|potato|onion/i, '🍲'], [/herb|flower|seed|root|leaf/i, '🌿'], [/fang|claw|horn|scale|hide|fur|bone|feather|heart/i, '🦴'], [/key/i, '🗝'], [/coin|gold|silver|purse/i, '🪙'], [/hands?|puppet|doll|golem/i, '🤖']];
const kit = (n, t) => (KIT.find(([re]) => re.test(n)) || KIT.find(([re]) => re.test(t || '')) || [0, '◆'])[1];
const itemChip = (g) => { const i = K.itemInfo(g); const c = RC[i.r.toLowerCase()] || '#b9c0cc'; return `<span class="og-item" style="--r:${c}" title="${esc([i.r, i.i?.[0], i.i ? `first seen in chapter ${i.i[2]}` : ''].filter(Boolean).join(' · '))}"><i class="og-kit">${kit(i.n, i.i?.[0])}</i>${esc(i.n)}${i.r ? `<small>${esc(i.r)}</small>` : ''}</span>`; };
const none = (t) => `<p class="og-none">${t}</p>`;
const clsName = (id) => K.classById.get(id)?.n || B.own[id]?.n || 'Own class';
const clsColor = (id) => K.classById.get(id)?.c || '#c77dff';

/** Friend and heart, small, under a face. */
const mini2 = (b) => (b ? `<span class="og-mini2" title="Friend ${b.d}${b.h == null ? '' : `, heart ${b.h}`}">${`<i class="${b.d < 0 ? 'bad' : 'fr'}"><u style="width:${Math.abs(b.d)}%"></u></i>`}${b.h == null ? '' : `<i class="he"><u style="width:${b.h}%"></u></i>`}</span>` : '');
function meter(kind, v, d, star) {
  const heart = kind === 'he', bad = v < 0, n = heart ? 'Heart' : bad ? 'Grudge' : 'Friend';
  return `<div class="og-meter ${bad ? 'bad' : kind}"><span class="og-ic">${heart ? '♥' : '◆'}</span><span class="og-track" role="meter" aria-label="${n}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.abs(v)}"><i style="width:${Math.abs(v)}%"></i>${(heart ? [25, 40, 55, 70, 85] : bad ? [50] : [30, 50, 68, 90]).map((x) => `<s style="left:${x}%"></s>`).join('')}</span><b>${v}${star ? '★' : ''}</b>${d ? `<em class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</em>` : ''}<small>${esc(star ? 'beyond what the game counts' : K.stepOf(heart ? K.HEARTS : K.FRIEND, v))}</small></div>`;
}
const meters = (b) => `${meter('fr', b.d, b.dd, b.star)}${b.h == null ? '' : meter('he', b.h, b.hd)}`;
const MOOD = { happiness: '😊', joy: '😄', contentment: '🙂', normal: '😐', dissatisfaction: '😕', depression: '😞', hate: '💢' };
/** Marriage with an NPC, by the novel's rules: ring, mood and the month. */
function vowBox(v) {
  const today = Number((st.head?.day.match(/\d+/) || [])[0]) || null, next = v.next ?? (v.last ? v.last + 30 : null), left = next && today ? Math.max(0, next - today) : null;
  return `<div class="og-vow">${v.who ? `<button data-a="who" data-n="${esc(v.who.n)}">${face(v.who, v.name, 'mid')}</button>` : face(null, v.name, 'mid')}<div><b>💍 Married to ${esc(v.who?.n || v.name)}</b><small>${esc([v.wed && `since Day ${v.wed}`, v.ring == null ? '' : v.ring ? 'ring on' : 'ring off, careful', v.mood && `${MOOD[v.mood.toLowerCase()] || ''} ${v.mood}`.trim()].filter(Boolean).join(' · '))}</small>${left == null ? '' : `<span class="og-month" role="meter" aria-label="The month between nights" aria-valuemin="0" aria-valuemax="30" aria-valuenow="${30 - Math.min(30, left)}"><i style="width:${(30 - Math.min(30, left)) / 30 * 100}%"></i></span><small>${left ? `The month between nights: ${left} day${left === 1 ? '' : 's'} left, until Day ${next}` : 'The month is over'}</small>`}</div></div>`;
}

// ------------------------------------------------------------------ the card
function miniMap(h) {
  const p = h.place, z = p.m === 'seoul' ? 1.5 : p.m === 'world' ? 3.4 : 2.3, w = 118, H = w * .75, I = w * z * (p.m === 'world' ? .5 : .75);
  const L = Math.min(0, Math.max(w - w * z * 1, w / 2 - p.x / 100 * w * z)), T = Math.min(0, Math.max(H - I, H / 2 - p.y / 100 * I));
  return `<button class="og-mini" data-a="map" title="Open the map" aria-label="Open the map"><span style="width:${w * z}px;height:${I}px;left:${L}px;top:${T}px"><img src="${pic('maps', `${p.m}_s`)}" alt="" draggable="false"><i class="og-dot" style="left:${p.x}%;top:${p.y}%"></i></span><em>${MAPNAME[p.m]}</em></button>`;
}
function hero(h) {
  const L = h.place.i || [], n = L.length ? (picAt + L.length * 99) % L.length : 0, f = L[n];
  const parts = h.where, last = parts[parts.length - 1] || h.place.n, up = parts.slice(0, -1).slice(-3).join(' › '), a = K.arcByNo(h.arc), fe = !h.real && W.feastAt(W.today(h), h.arc), out = h.real && String(h.outside || '').match(/^\s*([A-Za-z]*)[^\d]*(\d{1,2}[:.]\d\d)/);      // out here the big clock is the one on the wall
  return `<div class="og-hero" ${f ? `style="background-image:url('${pic('places', f)}')"` : ''}><div class="og-shade"></div>
    <div class="og-clock" title="${esc(h.when)}"><b>${esc(out ? out[2] : h.time || h.day)}</b><span>${esc(out ? out[1] || 'out here' : [h.day, h.date].filter(Boolean).join(' · '))}</span>${out ? `<span>⚔ in Satisfy ${esc([h.day, h.time].filter(Boolean).join(', '))}</span>` : h.outside ? `<span>⌂ outside ${esc(h.outside)}</span>` : ''}${sky ? `<span>${sky.k === 'clear' && sky.night ? '🌙' : SKYICON[sky.k] || ''} ${esc(sky.t.replace(/^an? /, ''))}</span>` : ''}${fe ? `<span class="og-feast">🏮 ${esc(fe[2])}</span>` : ''}</div>
    ${L.length > 1 ? '<button class="og-turn" data-a="pic" title="Another picture" aria-label="Another picture">⟳</button>' : ''}
    <div class="og-where"><small>${esc(up)}</small><h3 title="${esc(cap(last))}">${esc(cap(last))}</h3>${a ? `<span class="og-arc">Arc ${a[0]} · ${esc(a[1])}</span>` : ''}</div>${miniMap(h)}</div>`;
}
let pen = false;                                               // the player corrects the numbers by hand
const autoSwitch = () => `<label class="og-set og-auto"><input type="checkbox" data-mine ${B.auto.on ? 'checked' : ''}><span><b>Spend my points for me</b><small>Stat points go where your class needs them, skill points into new skills first and then into better ones. Off: you tap.</small></span></label>`;
/** The switch counts for this chat at once, and for every new one. */
function mine(on) { S.auto = B.auto.on = on; keep(); if (on) B.back = []; refresh(); saveBuild(); draw(); }
const alone = () => { if (B.auto.on) { B.auto.on = false; try { globalThis.toastr?.info('The switch is under Stats.', 'You place your points yourself now'); } catch { /* no toast here */ } } };
function me(h) {
  const bars = K.barsOf(B), p = st.prev, pts = K.pointsLeft(B, h), free = K.freeLeft(B, h), blood = W.peopleOf(h);
  const nm = h.me ? h.me.n : /^you$/i.test(h.name) || !h.name ? ctx()?.name1 || 'You' : h.name.replace(/\s*\(.*$/, '');
  const badges = B.classes.map((id) => `<button class="og-class" style="--c:${clsColor(id)}" data-a="tree" data-id="${esc(id)}" title="Open the skill tree"><i>🌳</i>${esc(clsName(id))}</button>`).join('') || `<span class="og-class off" title="Say what you are in the story, or just do it: the tree appears by itself">${h.lv > 30 ? 'Class: up to you' : 'No class yet'}</span>`;
  return `<section class="og-me"><div class="og-who">${h.me ? `<button class="og-plain" data-a="who" data-n="${esc(h.me.n)}">${face(h.me, h.name, 'big')}</button>` : userPic()}
      <div class="og-name"><h4>${esc(nm)}</h4><small>${esc(cap(h.about) || 'Player')}</small><div class="og-classes">${badges}${blood ? `<button class="og-class" style="--c:#8fb7a0" data-a="book" data-v="peoples" data-n="${esc(blood[0])}" title="What your blood gives you"><i>🧬</i>${esc(blood[0])}</button>` : ''}${h.divine?.step ? `<span class="og-class" style="--c:#ffd166"><i>✶</i>${esc(cap(h.divine.step))}${h.divine.epics ? ` · Epic ${h.divine.epics}` : ''}${h.divine.believers ? ` · ${nf(h.divine.believers)} believers` : ''}</span>` : ''}</div></div>
      <div class="og-lv"><small>LV</small><b>${h.lv}</b></div></div>
    ${bar('hp', h.hp, p?.hp)}${bars.has('MP') ? bar('mp', h.mp, p?.mp) : ''}${bars.has('SP') ? bar('sp', h.sp, p?.sp) : ''}${bar('xp', h.xp, p && p.lv === h.lv ? p.xp : null)}
    ${h.cond ? `<p class="og-cond">${esc(cap(h.cond))}</p>` : ''}
    ${pts && B.classes.length || free ? `<div class="og-give">${B.classes.length && pts ? `<button data-a="tree">🌳 ${pts} skill point${pts === 1 ? '' : 's'}</button>` : ''}${free ? `<button data-a="tab" data-t="stats">⬆ ${free} stat point${free === 1 ? '' : 's'}</button>` : ''}</div>` : ''}</section>`;
}
const TABS = [['scene', 'Scene'], ['world', 'World'], ['bonds', 'Bonds'], ['skills', 'Skills'], ['stats', 'Stats'], ['quests', 'Quests'], ['bag', 'Bag'], ['guild', 'Guild']], LIFETAB = ['life', 'Life'];
const tabs = () => (lf ? [...TABS.slice(0, 6), LIFETAB, ...TABS.slice(6)] : TABS);
const guildNews = () => (st.guild.length ? `<details class="og-fold"><summary>Guild news in this chat (${st.guild.length})</summary><ul>${st.guild.slice(-15).reverse().map(([k, x]) => `<li><b>${esc(k)}</b> ${esc(x)}</li>`).join('')}</ul></details>` : '');
function moodBar(g) { const i = K.MOODS.indexOf(String(g.mood).toLowerCase()); return g.mood ? `<div class="og-mood" title="Mood of the house"><small>Mood</small><span>${K.MOODS.map((m, j) => `<i class="${j <= i ? 'on' : ''}" style="--m:${['#e0564a', '#e08a3a', '#d9c04a', '#7bd389', '#ffd166'][Math.max(0, i)]}"></i>`).join('')}</span><b>${esc(cap(g.mood))}</b></div>` : ''; }
const TAB = {
  bonds() {
    const L = K.bondList(st), G = [['Hearts', L.filter((b) => b.h != null)], ['Friends', L.filter((b) => b.h == null && b.d >= 0)], ['Grudges', L.filter((b) => b.h == null && b.d < 0)]];
    if (!L.length) return none('Nobody knows you yet. ◆ is how much somebody likes you, ♥ appears when a heart has moved. Both show what they feel, never what you feel.');
    const row = (b) => `<${b.who ? `button data-a="who" data-n="${esc(b.who.n)}"` : 'div'} class="og-bond">${face(b.who, b.name, 'mid')}<span><b>${esc(b.who?.n || b.name)}</b>${meters(b)}</span></${b.who ? 'button' : 'div'}>`;
    return `${st.vows.map(vowBox).join('')}${G.filter(([, x]) => x.length).map(([t, x]) => `<h5>${t}</h5>${x.map(row).join('')}`).join('')}<p class="og-none">◆ from 68 an NPC would hear a proposal. ♥ needs a reason, not a gift. Game players have both meters and no wedding rules.</p>`;
  },
  guild(h) {
    const g = h.guild;
    if (!g) return `${none('You belong to no guild. Join one, or found your own: fifteen names, 300 gold and one honest sentence.')}<div class="og-give"><button class="og-main" data-a="guilds" data-v="list">🏰 Look at the guilds</button><button data-a="say" data-x="I go to the Guild Association and ask what it takes to found a guild.">Found one</button></div>${guildNews()}`;
    const p = K.guildPoints(g);
    return `<div class="og-ghead">${crest(g, 'mid')}<div><h4>${esc(g.name)}</h4><small>${esc([cap(g.rank), g.members && `${g.members} members`].filter(Boolean).join(' · '))}</small></div><div class="og-lv"><small>LV</small><b>${g.lv}</b></div></div>
      ${bar('xp', g.xp, st.prev?.guild?.lv === g.lv && st.prev?.guild?.name === g.name ? st.prev.guild.xp : null)}${moodBar(g)}${g.funds ? `<div class="og-purse"><span>💰 Funds: ${esc(g.funds)}</span></div>` : ''}
      <h5>Guild skills<button data-a="guilds" data-v="tree">${p ? `Choose, ${p} open` : 'Open tree'}</button></h5>${g.skills.map((s) => { const k = K.GSKILLS.get(K.norm(s)); return `<div class="og-gs"><b>${esc(s)}</b><small>${esc(k ? k.e : 'made in this story')}</small></div>`; }).join('') || none('None yet. Every guild level brings one.')}
      ${g.lv < 10 ? `<p class="og-odds">Next level: ${esc(GLEVELS[g.lv])}</p>` : ''}
      <div class="og-give"><button data-a="say" data-x="I look at the guild board. What does the house need?">📜 Guild board</button><button data-a="say" data-x="I sit down at the long table and ask how everybody's doing.">🍲 Long table</button><button data-a="guilds" data-v="${g.who ? 'house' : 'list'}" ${g.who ? `data-n="${esc(g.who.n)}"` : ''}>${g.who ? 'About the house' : 'Other guilds'}</button></div>${guildNews()}`;
  },
  scene(h) {
    let o = '';
    const f = h.fight;
    const rd = W.raidOf(h); if (rd) o += `<div class="og-raid"><b>${esc(rd.b[0])}</b><span class="og-pips5">${Array.from({ length: rd.n }, (_, i) => `<i class="${i < rd.i ? 'gone' : i === rd.i ? 'on' : ''}"></i>`).join('')}</span><small>Phase ${rd.i + 1} of ${rd.n}. ${esc(cap(rd.text))}</small>${S.spoil ? rd.b[8].map(([a, b]) => `<small>👁 ${esc(a)} → ${esc(b)}</small>`).join('') : ''}</div>`;
    if (f) o += `<h5>⚔ Fight</h5><div class="og-fight">${f.rows.map((r) => `<div class="og-foe">${r.who ? face(r.who, r.name) : r.beast ? `<span class="og-face" style="--c:#e0564a"><img src="${pic('beasts', r.beast)}" alt=""></span>` : face(null, r.name)}<div><b>${esc(r.name)}</b>${tiny('hp', r.hp)}${tiny('mp', r.mp)}${tiny('sp', r.sp)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</div></div>`).join('')}${f.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>`;
    if (h.objective && !/^none/i.test(h.objective)) o += `<p class="og-goal">🎯 ${esc(cap(h.objective))}</p>`;
    if (h.party.length) o += `<h5>Party</h5><div class="og-party">${h.party.map((p) => `<button ${p.who ? `data-a="who" data-n="${esc(p.who.n)}"` : 'disabled'}>${face(p.who, p.name)}<span><b>${esc(p.who?.n || p.name)}</b>${tiny('hp', p.hp)}${tiny('mp', p.mp)}${tiny('sp', p.sp)}</span></button>`).join('')}</div>`;
    if (h.cast.length) o += `<h5>Here now<button data-a="people">All people</button></h5><div class="og-cast">${h.cast.map((p) => `<button ${p.who ? `data-a="who" data-n="${esc(p.who.n)}"` : 'disabled'} title="${esc(p.name)}">${face(p.who, p.name, 'mid')}${mini2(K.bondOf(st, p.who || p.name))}<small>${esc(K.shown(p.name, p.who))}</small></button>`).join('')}</div>`;
    o += keepers(h);
    const p = h.place, inf = h.known ? p.inf : [];
    if (inf.length) o += `<details class="og-fold"><summary>About ${esc(p.n)}</summary>${inf.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('')}${p.sec.length ? `<details class="og-spoil"><summary>Secrets and later days (spoilers)</summary>${p.sec.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('')}</details>` : ''}</details>`;
    if (h.threads.length && !/^none/i.test(h.threads[0])) o += `<h5>Loose ends</h5><ul>${h.threads.map((t) => `<li>${esc(cap(t))}</li>`).join('')}</ul>`;
    return o || none('A quiet moment.');
  },
  skills(h) {
    if (!B.classes.length && !B.made.length) return `${none('You have no class yet, so there is no tree to show. Find one: play somebody who has it, build a hero with it, finish its quest, or trip over it.')}`;
    const row = (n, e, c, tag = '') => `<button class="og-skill" style="--c:${c}" data-a="use" data-n="${esc(n)}" title="Write it into the message box"><b>${esc(n)}</b>${tag ? `<em>${esc(tag)}</em>` : ''}<small>${esc(e)}</small></button>`;
    const lv = (n) => (K.rankOf(B, n) > 1 ? `Lv ${K.rankOf(B, n)}` : '');
    return `${B.classes.map((id) => { const c = K.classById.get(id), L = (c?.b || []).flatMap((x) => x[1]).filter((s) => B.skills[id]?.includes(s[0])); return `<h5 style="color:${clsColor(id)}">${esc(clsName(id))}<button data-a="tree" data-id="${esc(id)}">Open tree</button></h5>${L.map((s) => row(s[0], s[4], c.c, [lv(s[0]), s[3]].filter(Boolean).join(' · '))).join('') || none(c ? 'Nothing unlocked yet.' : 'This class is yours alone. Its skills appear here when the story creates them.')}`; }).join('')}${B.made.length ? `<h5>Skills of your own</h5>${B.made.map((m) => row(m.n, m.e, '#c77dff', lv(m.n))).join('')}` : ''}${crafts(h)}<div class="og-give"><button data-a="book" data-v="spells">📖 Spellbook</button><button data-a="book" data-v="trades">🍲 Trades and recipes</button></div>`;
  },
  stats(h) {
    const f = K.freeLeft(B, h), p = K.pointsLeft(B, h), L = K.odds(K.statOf(B, 'LUK')), D = K.odds(K.statOf(B, 'DEX'), K.isCrafter(B) ? .6 : 0), sum = (o) => Math.round(o[2] + o[3] + o[4]), on = B.auto.on, last = on && K.lastPlaced(B);
    const box = (k, v, t) => `<input type="number" inputmode="numeric" min="0" max="99999" value="${v}" data-fix="${k}" aria-label="${t}">`;
    const give = (k) => `${B.add[k] && !on ? `<button class="less" data-a="sub" data-k="${k}" aria-label="One point back out of ${K.STATINFO[k][0]}">−1</button>` : ''}${f ? `<button data-a="add" data-k="${k}" aria-label="One point into ${K.STATINFO[k][0]}">+1</button>${f >= 10 ? `<button data-a="add" data-k="${k}" data-c="10">+10</button>` : ''}` : ''}`;
    return `<p class="og-goal">${f ? `⬆ ${f} free point${f === 1 ? '' : 's'}. ` : on ? '' : 'No free points. '}${K.waiting(B, h) ? 'They wait until you have a class, or level 10.' : on ? 'Five stat points and one skill point come with each level and place themselves.' : 'Five come with each level.'}</p>
      ${autoSwitch()}${on ? `<div class="og-lean"><small>Lean on</small>${[['', 'My class'], ...K.STATS.map((k) => [k, k])].map(([k, t]) => `<button data-a="lean" data-v="${k}" class="${B.auto.way === k ? 'on' : ''}" aria-pressed="${B.auto.way === k}">${t}</button>`).join('')}</div>` : ''}${last ? `<div class="og-last"><span><small>Last time, at level ${last.lv}</small>${esc(K.placedText(B, last))}</span><button data-a="untake">Take back</button></div>` : ''}
      ${K.STATS.map((k) => `<div class="og-stat"><b>${k}</b><span><strong>${K.STATINFO[k][0]}</strong><small>${K.STATINFO[k][1]}</small></span>${pen ? box(k, K.statOf(B, k), K.STATINFO[k][0]) : `<i>${K.statOf(B, k)}</i>${give(k)}`}</div>`).join('')}
      ${pen ? `<div class="og-stat"><b>⬆</b><span><strong>Free stat points</strong></span>${box('free', f, 'Free stat points')}</div><div class="og-stat"><b>🌳</b><span><strong>Skill points</strong></span>${box('points', p, 'Skill points')}</div>` : ''}
      <div class="og-give"><button data-a="pen">${pen ? 'Done' : '✎ Correct the numbers'}</button></div>
      <p class="og-odds">Best piece of loot is Epic or better about <b>${sum(L)}%</b> of the time (luck). A finished craft is Epic or better about <b>${sum(D)}%</b> of the time (dexterity${K.isCrafter(B) ? ' and your trade' : ''}).</p>`;
  },
  quests() {
    const past = ql.past.filter((q) => q.state !== 'declined' && q.state !== 'faded'), END = { done: '✔ done', failed: '✖ failed', expired: '⌛ out of time', left: 'given up', off: 'settled' }; B.qnew = {};
    const lines = (t) => t.split('\n').filter(Boolean), face1 = (n) => { const w = K.whoIs(n); return w ? `<button class="og-qby" data-a="who" data-n="${esc(w.n)}">${face(w, n)}<b>${esc(n)}</b></button>` : `<b>${esc(n)}</b>`; };
    const time = (q) => (q.left != null ? `<div class="og-qtime ${q.whole && q.left < q.whole / 4 ? 'late' : ''}"><span>⏳ ${esc(Q.span(q.left))} left</span><i><u style="width:${q.whole ? Math.max(2, Math.min(100, q.left / q.whole * 100)) : 100}%"></u></i></div>` : '');
    const card1 = (q) => {
      const k = Q.keyOf(q), on = qOpen === k, secret = /secret|hidden/i.test(q.kind) || /secret|hidden|\?{2,}/i.test(q.rank), sh = Q.share(q.progress), end = q.end != null;
      const body = !on ? '' : `<div class="og-qbody">${q.text ? `<p>${esc(q.text).replace(/\n/g, '<br>')}</p>` : ''}${q.by ? `<div class="og-qrow"><small>Given by</small>${face1(q.by)}</div>` : ''}
        ${q.aim ? `<div class="og-qrow"><small>What to do</small><ul>${lines(q.aim).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${q.progress ? `<div class="og-qrow"><small>So far</small><b>${esc(q.progress)}</b></div>` : ''}
        ${q.reward ? `<div class="og-qrow good"><small>Reward</small><span>${esc(q.reward).replace(/\n/g, '<br>')}</span></div>` : ''}${q.fail ? `<div class="og-qrow bad"><small>If it fails</small><span>${esc(q.fail).replace(/\n/g, '<br>')}</span></div>` : ''}
        <div class="og-qrow"><small>Time</small><span>${esc(q.left != null ? `${Q.span(q.left)} left${q.limit ? `, out of: ${q.limit}` : ''}` : q.limit && !/^(?:none|no\b|-|–|—)/i.test(q.limit) ? q.limit : 'No limit. It stays until you beat it.')}</span></div>
        ${q.day != null ? `<div class="og-qrow"><small>${q.state === 'offered' ? 'Offered' : 'Taken on'}</small><span>${esc(`Day ${q.day}${q.place ? `, ${q.place}` : ''}`)}</span></div>` : ''}${q.note ? `<div class="og-qrow"><small>In the end</small><span>${esc(q.note)}</span></div>` : ''}
        ${!q.aim && !q.text && !end ? '<p class="og-none">The story has not opened a window for this one yet. Ask about it and it will.</p>' : ''}
        ${end ? '' : `<div class="og-give">${q.state === 'offered' ? `<button class="og-main" data-a="say" data-x="${esc(`I accept the quest "${q.title}". `)}">Accept</button><button data-a="say" data-x="${esc(`I decline the quest "${q.title}". `)}">Decline</button>` : `<button data-a="say" data-x="${esc(q.aim || q.text ? `I think about the quest "${q.title}": what do I know so far, and where would I go next? ` : `I open the quest window of "${q.title}" and read all of it. `)}">${q.aim || q.text ? 'What next?' : 'Read the window'}</button><button data-a="say" data-x="${esc(`I give up the quest "${q.title}". `)}">Give up</button>`}</div>`}</div>`;
      return `<div class="og-qcard ${secret ? 'secret' : ''} ${on ? 'on' : ''} ${end ? 'end' : ''}"><button class="og-quest ${secret ? 'secret' : ''}" data-a="quest" data-n="${esc(k)}" aria-expanded="${on}"><em>${esc(q.rank || '·')}</em><span><b>${esc(q.title)}</b>${end ? `<small>${END[q.state] || ''}</small>` : q.progress && !on ? `<small>${esc(q.progress)}</small>` : ''}</span><i>${on ? '▴' : '▾'}</i></button>${end ? '' : `${sh != null ? `<div class="og-qprog"><u style="width:${Math.round(sh * 100)}%"></u></div>` : ''}${q.state === 'open' ? time(q) : ''}`}${body}</div>`;
    };
    return `${ql.offered.length ? `<h5>Waiting for your answer</h5>${ql.offered.map(card1).join('')}` : ''}${ql.open.length ? `${ql.offered.length ? '<h5>Running</h5>' : ''}${ql.open.map(card1).join('')}` : ql.offered.length ? '' : none('No open quest. Ask around, read a board, or be kind to somebody strange.')}<div class="og-give"><button data-a="say" data-x="I look for work and ask who needs help.">📜 Look for a quest</button></div>${past.length ? `<details class="og-fold" data-k="past" ${pastOpen ? 'open' : ''}><summary>Behind you (${past.length})</summary>${past.slice(0, 30).map(card1).join('')}</details>` : ''}`;
  },
  bag(h) {
    return `<div class="og-purse"><span>🪙 ${esc(h.purse || '–')}</span><span>⌂ ${esc(h.money || '–')}</span></div><h5>Worn</h5>${h.gear.map(itemChip).join('') || none('Nothing worth naming.')}<h5>Bag</h5>${h.bag.map(itemChip).join('') || none('Air and hope.')}<h5>Yours<button data-a="yours">${h.holdings?.length ? 'Open' : 'What you could own'}</button></h5>${h.holdings?.length ? `<div class="og-own">${h.holdings.map((x) => `<button data-a="yours" data-v="${x.k}"><i>${OWN[x.k][0]}</i><span><b>${esc(x.n)}</b><small>${esc(x.d)}</small></span></button>`).join('')}</div>` : none('No roof, no shop, no horse. Yet.')}${h.titles.length ? `<h5>Titles</h5>${h.titles.map((t) => `<span class="og-item" style="--r:#ffd166">${esc(t)}</span>`).join('')}` : ''}${st.loot.length ? `<details class="og-fold"><summary>Found and made in this chat (${st.loot.length})</summary><ul>${st.loot.slice(-25).reverse().map((l) => `<li>${esc(l)}</li>`).join('')}</ul></details>` : ''}`;
  },
};
// ------------------------------------------------------------------ the life outside: body, wallet, room, job, plans
const lifeMark = () => lf && ((lf.out && phoneFeed().some((p) => p.d > (wd?.lastIn ?? 1e9) && !(B.pr >= p.d))) || lf.money.rent?.late || (lf.rentIn != null && lf.rentIn <= 1 && lf.short > 0) || (!lf.out && lf.in >= 14));
TAB.life = () => {
  if (lf?.out) B.pr = worldDay() ?? B.pr;                                   // seen
  const o = lf, M = o.money, r = M.rent, b = Life.bodyOf(o.in), say = (x, t, main = '') => `<button ${main ? 'class="og-main" ' : ''}data-a="say" data-x="${esc(x)}">${t}</button>`, wd = (n) => (n >= 0 ? Life.WD[n] : ''), when = (q) => (q.due == null ? esc(q.when || '') : q.due > o.at ? `${esc(q.when)} · ${esc(Q.span(q.due - o.at))} left` : `${esc(q.when)} · time is up`);
  const sale = o.gold * Life.RATE * (1 - Life.FEE), need = (r?.sum || 0) + Life.LIVING, col = o.in >= 17 ? '#e0564a' : o.in >= 14 ? '#e08a3a' : o.in >= 10 ? '#d9c04a' : '#7bd389', pc = Math.min(100, o.in / Life.LIMIT * 100);
  const line = (a, x, y = '', cls = '') => `<div class="og-lrow ${cls}"><small>${a}</small><span><b>${x}</b>${y ? `<em>${y}</em>` : ''}</span></div>`;
  const F = phoneFeed(), day = worldDay(), back = awayFor(), H = nm?.health || [], U = nm?.studies, ago = (d) => (day - d < 1 ? 'now' : day - d < 60 ? `${day - d} d` : `${Math.round((day - d) / 30)} mo`);
  const row = (p) => `<li><b>${esc(p.s)}</b> ${esc(p.t)} <small>${ago(p.d)}</small></li>`, phone = !F.length ? '' : `<h5>📱 Phone${o.out ? say('I look at my phone. What has happened in Satisfy? ', 'Look at it') : ''}</h5>${o.out && back >= 2 ? `<p class="og-none">In Satisfy it’s ${esc(W.dateText(day))}. ${back} days have gone by in there without you.</p>` : ''}<ul class="og-news og-phone">${F.slice(0, 5).map(row).join('')}</ul>${F.length > 5 ? `<details class="og-fold" data-k="phone"><summary>Older (${F.length - 5})</summary><ul class="og-news og-phone">${F.slice(5, 45).map(row).join('')}</ul></details>` : ''}`;
  const log = o.out ? say('I lie down in the capsule and log in. ', 'Log in') : say('I log out. ', 'Log out');
  return `${o.out ? phone : ''}<h5>Your body${log}</h5><div class="og-lbody"><div class="og-lmeter" role="meter" aria-label="Real hours in the capsule" aria-valuemin="0" aria-valuemax="20" aria-valuenow="${Math.round(o.in)}"><i style="width:${pc}%;background:${col}"></i>${[10, 14, 17].map((x) => `<u style="left:${x * 5}%"></u>`).join('')}</div><p><b style="color:${col}">${Math.round(o.in * 10) / 10} of 20 hours</b> ${o.out ? 'You’re out of the capsule. ' : ''}${esc(cap(b[1]))}. ${esc(b[2])}</p></div>${H.map((y) => line('🩹 Health', esc(cap(y.what)), esc([y.long, y.doc].filter(Boolean).join(' · ')), 'bad')).join('')}
    <h5>Money<button data-a="say" data-x="I look at what I've got in there and put gold up on the item trading site: ">Sell gold</button></h5>
    ${line('In the account', M.won == null ? 'not said yet' : esc(Life.won(M.won)), '', M.won != null && r?.sum && M.won < r.sum ? 'bad' : '')}
    ${r?.sum ? line('Rent', `${esc(Life.won(r.sum))}${r.late ? `, ${r.weeks ? `${Life.weeks(r.weeks)} ` : ''}late` : r.wd >= 0 ? `, ${wd(r.wd)}` : ''}`, r.late ? (r.weeks >= 4 ? 'There\'s a new lock on the door by now.' : 'The landlord, then line and light, then a new lock.') : o.rentIn != null ? `${o.rentIn === 0 ? 'Due today' : o.rentIn === 1 ? 'Due tomorrow' : `In ${o.rentIn} days`}${M.won == null ? '' : o.short ? `. Short by ${esc(Life.won(o.short))}` : '. You have it'}` : '', r.late || o.short ? 'bad' : 'good') : ''}
    ${line('A week costs', esc(Life.won(need)), 'rent, food, light, line and the game’s fee')}
    ${line('Gold in the game', `${esc(nf(Math.floor(o.gold * 100) / 100))} gold`, o.gold >= 0.5 ? `worth ${esc(Life.won(sale))} after the site’s 5%. 100 gold is ₩120,000` : '100 gold is ₩120,000. The site keeps 5%')}
    ${o.home ? `<h5>Home</h5>${line('You live in', esc(o.home.name), o.home.sum ? `${esc(Life.won(o.home.sum))}${o.home.wd >= 0 ? `, ${wd(o.home.wd)}s` : ''}` : '')}` : ''}
    <h5>Work${o.job ? '' : say('Outside, I look for a job: ', 'Look for work')}</h5>${o.job ? `${line(esc(o.job.place || 'Job'), esc(o.job.name), [o.job.hours, o.job.text, o.money.pay?.wd >= 0 ? `paid on ${wd(o.money.pay.wd)}s` : ''].filter(Boolean).map(esc).join(' · '))}${o.shift != null ? line('Next shift', o.shift > 0 ? `in ${esc(Q.span(o.shift))}` : o.out ? 'on now' : 'on now, without you', '', o.shift <= 0 && !o.out ? 'bad' : '') : ''}` : none('No job. You can live off the game, off a job, or off both.')}
    ${U ? `<h5>Studies</h5>${line('You study', esc(cap(U.what)), esc([U.exams, U.fee].filter(Boolean).join(' · ')))}` : ''}
    ${o.dates.length ? `<h5>Plans</h5>${o.dates.map((d) => line(d.place ? esc(d.place) : 'Date', esc(cap(d.title)), when(d))).join('')}` : ''}
    <h5>To do${say('I look around out here: does anybody need something? ', 'Ask around')}</h5>${o.todo.map((q) => line(q.who ? `for ${esc(q.who)}` : '·', esc(cap(q.title)), [when(q), q.brings ? `brings ${esc(q.brings)}` : ''].filter(Boolean).join(' · '))).join('') || none('Nothing promised to anybody. Neighbours, notice boards and strangers know more.')}
    ${o.done.length || o.met.length ? `<details class="og-fold" data-k="lifepast"><summary>Behind you (${o.done.length + o.met.length})</summary><ul>${[...o.done.map((q) => [q.ok ? '✔' : '✖', q]), ...o.met.map((q) => ['·', q])].slice(0, 30).map(([a, q]) => `<li>${a} <b>${esc(cap(q.title))}</b>${q.note ? ` ${esc(q.note)}` : ''}</li>`).join('')}</ul></details>` : ''}${o.out ? '' : phone}`;
};
// ------------------------------------------------------------------ the moving world: crafts, news, ranking, calendar, books
const RKC = { Beginner: '#9fb0c4', Intermediate: '#5aa9e6', Advanced: '#7bd389', Craftsman: '#ffd166', Legendary: '#ff9d3c' };
const crafts = (h) => (h.crafts?.length ? `<h5>Trades</h5>${h.crafts.map((c) => `<button class="og-craft" data-a="book" data-v="trades" data-n="${esc(TRADES.find((t) => K.norm(t[0]).includes(K.norm(c.n)) || K.norm(c.n).includes(K.norm(t[0].split(' ')[0])))?.[0] || '')}"><b>${esc(c.n)}</b><em style="color:${RKC[c.r]}">${c.r}</em><span class="og-track"><i style="width:${c.p}%"></i></span><small>${c.p}%</small></button>`).join('')}` : '');
const nf = (n) => Number(n).toLocaleString('en-US');
/** What the player's name is worth and what it costs: followers, contracts, infamy, prices, cells, rivals; and the quarter day of somebody born in there. */
function nameBox(h) {
  const o = nm, day = worldDay(); if (!o || day == null) return ''; const f = o.follow, L = [], line = (a, x, y = '', cls = '') => `<div class="og-lrow ${cls}"><small>${a}</small><span><b>${x}</b>${y ? `<em>${y}</em>` : ''}</span></div>`;
  if (f) { const a = Name.RUNGS.find(([n]) => f.n >= n)[0], up = [...Name.RUNGS].reverse().find(([n]) => n > f.n)?.[0], p = up ? Math.round((f.n - a) / (up - a) * 100) : 100; L.push(`${line('👥 Following', `${nf(f.n)}${f.was != null && f.was !== f.n ? ` <i class="${f.n > f.was ? 'og-up' : 'og-down'}">${f.n > f.was ? '+' : '−'}${nf(Math.abs(f.n - f.was))}</i>` : ''}`, esc([f.name && `“${f.name}”`, f.why || Name.rungOf(f.n)].filter(Boolean).join(' · ')))}<div class="og-qprog" title="${up ? `To the next step: ${nf(up)}` : 'The top'}"><u style="width:${Math.max(2, p)}%"></u></div>`); }
  for (const y of o.sponsors) L.push(line('🤝 Contract', esc(y.name), esc([y.pay, y.want, y.until].filter(Boolean).join(' · ')), 'good'));
  if (o.infamy?.n) L.push(line('🩸 Infamy', `${nf(o.infamy.n)}, ${esc(Name.infamyStep(o.infamy.n))}`, esc(K.norm(o.infamy.note) === Name.infamyStep(o.infamy.n) ? '' : o.infamy.note), o.infamy.n >= 20 ? 'bad' : ''));
  for (const y of o.bounties) L.push(line('📜 Bounty', esc(Name.priceNow(y, day)), esc([y.from && `from ${y.from}`, y.why].filter(Boolean).join(' · ')), 'bad'));
  if (o.jail) L.push(line('⛓ In a cell', esc(o.jail.place), esc([o.jail.until, o.jail.why, o.jail.due != null && o.jail.due > day ? `${o.jail.due - day} days left` : ''].filter(Boolean).join(' · ')), 'bad'));
  if (!lf) for (const y of o.health) L.push(line('🩹 Health', esc(cap(y.what)), esc([y.long, y.doc].filter(Boolean).join(' · ')), 'bad'));
  const q = !o.player && Name.quarterFrom(day); if (q) L.push(line('🐴 Quarter day', q.in ? `in ${q.in} day${q.in === 1 ? '' : 's'}` : 'today', esc(q.t)));
  const R = o.rivals.map((y) => { const p = K.whoIs(y.name); return `<${p ? `button data-a="who" data-n="${esc(p.n)}"` : 'div'} class="og-bond">${face(p, y.name, '')}<span><b>${esc(y.name)}</b><small>${esc([y.done, S.spoil ? y.doing : 'getting ready somewhere'].filter(Boolean).join(' · '))}</small></span></${p ? 'button' : 'div'}>`; }).join('');
  const past = o.past.length ? `<details class="og-fold" data-k="namepast"><summary>Behind you (${o.past.length})</summary><ul>${o.past.slice(0, 20).map((y) => `<li>${esc(y.k)}: <b>${esc(y.n)}</b> ${esc(y.note)}</li>`).join('')}</ul></details>` : '';
  return L.length || R || past ? `${L.length ? `<h5>Your name</h5>${L.join('')}` : ''}${R ? `<h5>They won't forget you</h5>${R}` : ''}${past}` : '';
}
TAB.world = (h) => {
  const w = W.world(B), now = W.today(h), arc = now == null ? h.arc : W.arcOf(now), span = W.arcSpan(arc), a = K.arcByNo(arc), next = now == null ? null : EVENTS.find((e) => e[4] > now), live = now == null ? [] : EVENTS.filter((e) => e[4] <= now && e[5] > now && e[4] >= (w.from ?? 0)), R = W.myRank(st, wd, w), at = W.spots(h), town = TOWNS.find((t) => at.has(t[0]));
  const part = span && now != null ? Math.round((now - span[0]) / Math.max(1, span[1] - span[0]) * 100) : 0;
  const ago = (d) => (d == null || now == null ? '' : now - d < 1 ? 'today' : now - d < 45 ? `${now - d} days ago` : `${Math.round((now - d) / 30)} months ago`);
  const met = w.meets.filter((m) => m.t <= wd.turns).slice(-8).reverse();
  return `<div class="og-date"><b>${now == null ? esc(h.date) : W.dateText(now)}</b><small>${now == null ? '' : `${W.season(now)} · ${W.ratio(now)} days here are one outside`}</small>${a ? `<span class="og-track" role="meter" aria-label="How far the arc has gone" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${part}"><i style="width:${part}%"></i></span><small>Arc ${a[0]} · ${esc(a[1])}, until ${span ? W.aboutDate(span[1]) : 'later'}</small>` : ''}</div>
    ${live.length ? `<p class="og-goal">⚡ Under way: ${live.slice(0, 3).map((e) => esc(e[0])).join(', ')}</p>` : ''}
    ${next ? `<p class="og-none">${S.spoil ? `Next: <b>${esc(next[0])}</b>, ${W.aboutDate(next[4])}, in about ${next[4] - now} days.` : next[4] - now < 30 ? 'Something is brewing within the month.' : 'Quiet on the great stage. These days are yours.'}</p>` : ''}
    <div class="og-give"><button data-a="cal">🗓 Calendar</button><button data-a="rank">👑 Leaderboard</button><button data-a="book">📚 Books</button></div>
    ${(() => { const s = W.feastAt(now, h.arc) ? { f: W.feastAt(now, h.arc), in: 0 } : W.feastSoon(now ?? 1, h.arc, 21); return s ? `<p class="og-none">🏮 <b>${esc(s.f[2])}</b> ${s.in ? `in ${s.in} day${s.in === 1 ? '' : 's'}` : 'is today'}</p>` : ''; })()}
    ${st.post.length ? `<h5>Post<button data-a="post">All (${st.post.length})</button></h5>${st.post.slice(-2).reverse().map(postRow).join('')}` : ''}
    ${R != null ? `<div class="og-rankme"><span>World rank</span><b>${nf(R)}</b><small>${w.pub === false ? `shown as Anonymous ${w.anon}` : 'shown under your name'}</small></div>` : ''}
    ${nameBox(h)}
    ${h.standing?.length ? `<h5>What towns think of you</h5><div class="og-reps">${h.standing.map((s) => `<span class="og-rep ${esc(s.v.replace('honored', 'honoured'))}"><b>${esc(s.t)}</b>${esc(s.v)}</span>`).join('')}</div>` : ''}
    ${town ? `<details class="og-fold"><summary>Board and counters of ${esc(town[0])}</summary><p><b>Bed</b> ${esc(town[1])}</p><p><b>On the counters</b> ${esc(town[2])}</p><p><b>Service</b> ${esc(town[4])}</p>${town[3].split(/;\s*/).map((j) => `<button class="og-quest" data-a="say" data-x="${esc(`At the job board I take the slip: ${j.replace(/[.]$/, '')}. `)}"><em>📌</em><span>${esc(cap(j))}</span></button>`).join('')}</details>` : ''}
    <h5>News of the world</h5>${wd.news.length ? `<ul class="og-news">${wd.news.slice(-8).reverse().map((n) => `<li class="${n.wide ? 'wide' : ''}">${n.wide ? '🌐' : '📯'} ${n.at ? `<b>${esc(n.at)}</b> ` : ''}${esc(n.t)} <small>${ago(n.d)}</small></li>`).join('')}</ul>` : none('Nothing has reached you yet. The world sends a line when something great happens.')}
    ${met.length ? `<h5>Crossed your path</h5>${met.map((m) => { const p = m.n ? K.whoIs(m.n) : null; return `<${p ? `button data-a="who" data-n="${esc(p.n)}"` : 'div'} class="og-bond">${face(p, m.n || '?', '')}<span><b>${esc(m.n || cap(m.who))}</b><small>${esc([m.p, ago(m.d), m.again ? 'met again' : ''].filter(Boolean).join(' · '))}</small></span></${p ? 'button' : 'div'}>`; }).join('')}` : ''}
    ${wd.traces.length ? `<details class="og-fold"><summary>Things of yours out in the world (${wd.traces.length})</summary><ul>${wd.traces.slice(-20).reverse().map((t) => `<li>${esc(t.n)}${t.to ? ` → ${esc(t.to)}` : ''} <small>${ago(t.d)}</small></li>`).join('')}</ul></details>` : ''}`;
};
// ------------------------------------------------------------------ who belongs here, what's yours, your post
const clockText = (s) => { const f = (n) => ({ 0: 'midnight', 24: 'midnight', 12: 'noon' }[n] || `${n}:00`), [a, b] = s.split('-').map(Number); return b - a >= 24 ? 'always' : `${f(a)} to ${f(b)}`; };
function keepers(h) {
  const u = W.usual(h); if (!u) return ''; const at = B.w?.now?.at, hr = W.hourOf(h), inn = new Map((at?.spot === u.spot ? at.in : []).map((p) => [p.n, p])), cast = new Set(h.cast.map((c) => c.who?.n)), R = u.rows.filter((r) => K.whoIs(r[4]));
  if (!R.length) return ''; const on = (r) => { const [a, b] = r[5].split('-').map(Number); return hr == null || b - a >= 24 || (a < b ? hr >= a && hr < b : hr >= a || hr < b); };
  return `<h5>${esc(cap(u.spot))}: who belongs here</h5>${R.slice(0, 6).map((r) => { const p = K.whoIs(r[4]), y = inn.has(r[4]) || cast.has(p.n); return `<button class="og-keep ${y ? 'in' : ''}" data-a="who" data-n="${esc(p.n)}">${face(p, p.n)}<span><b>${esc(p.n)}</b><small>${y ? `in: ${esc(r[6])}` : `${on(r) ? { a: 'nearly always', o: 'often', s: 'now and then' }[r[7]] : 'not at this hour'}, ${clockText(r[5])}`}</small></span></button>`; }).join('')}`;
}
const OWN = { home: ['🏠', 'Home'], shop: ['🏪', 'Shop'], land: ['🏰', 'Land'], mount: ['🐎', 'Mounts'], pet: ['🐾', 'Pets'] };
const LEVELWORD = [[/\b(?:starving|empty|broken|hated|ruined|gone|none|lost)\b/i, 1], [/\b(?:thin|poor|low|cold|weak|scarce|sick|hungry|sad|tired)\b/i, 2], [/\b(?:great|glowing|overflowing|sung|splendid|devoted|legend\w*)\b/i, 5], [/\b(?:good|warm|full|strong|rich|fed|happy|healthy|landmark)\b/i, 4]];
const levelOf = (s) => (LEVELWORD.find(([re]) => re.test(s)) || [0, 3])[1];
const paceOf = (s) => s.replace(/^([\d.]+)/, '$1 times a walk');
const FAME = ['unknown', 'spoken of', 'sought out', 'landmark', 'legend'];
function yours() {
  const h = st.head, L = h?.holdings || [], my = L.filter((x) => x.k === ytab), like = (T, x, i = 0) => T.find((r) => K.norm(`${x.n} ${x.d}`).includes(K.norm(r[i]).split(' ').slice(-1)[0]));
  const row = (t, v) => (v ? `<p><b>${t}</b> ${esc(cap(v))}</p>` : ''), say = (x, t, m) => `<button ${m ? 'class="og-main"' : ''} data-a="say" data-x="${esc(x)}">${t}</button>`, chips = (d) => d.split(/\s*,\s*/).filter(Boolean).map((c) => `<span class="og-item">${esc(c)}</span>`).join('');
  const near = h ? [...W.spots(h)].map(K.norm) : [], here = (s) => near.some((p) => p && (K.norm(s).includes(p) || p.includes(K.norm(s).split(/[,;]/)[0])));
  const CARD = {
    home: (x) => { const r = like(HOMES, x); return `${chips(x.d)}${r ? `${row('Rooms', r[3])}${row('It gives you', r[4])}${row("What's wrong with it", r[5])}` : ''}<div class="og-give">${say(`I go home to ${x.n}. `, 'Go home', 1)}${say(`At home in ${x.n} I cook something and see who turns up. `, 'Cook')}${say(`I change something about ${x.n}: `, 'Rebuild')}</div>`; },
    shop: (x) => { const i = FAME.findIndex((f) => K.norm(x.d).includes(f)), S2 = wd?.traces.slice(-8).reverse() || []; return `${chips(x.d)}<div class="og-needles"><div><b>Name in town</b><span class="og-pips5">${FAME.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</span><small>${FAME[Math.max(0, i)]}</small></div></div>${S2.length ? `<h5>Sold, and where it went</h5><ul>${S2.map((t) => `<li>${esc(t.n)}${t.to ? ` → ${esc(t.to)}` : ''}${t.p ? `, ${esc(t.p)}` : ''}</li>`).join('')}</ul>` : ''}<div class="og-give">${say(`I open ${x.n} for the day. `, 'Open for the day', 1)}${say(`I go through the books and the stock of ${x.n}. `, 'Books and stock')}${say(`I look for a helper for ${x.n}. `, 'Hire')}</div>`; },
    land: (x) => { const N = [['food', '🌾'], ['coin', '🪙'], ['order', '⚖️'], ['faith', '🕯'], ['walls', '🧱']].map(([k, i]) => { const m = x.d.match(new RegExp(`\\b${k}\\s*:?\\s*([a-z ]+)`, 'i')); return m ? [k, i, m[1].trim()] : null; }).filter(Boolean); return `${N.length ? `<div class="og-needles">${N.map(([k, i, v]) => `<div><b>${i} ${cap(k)}</b><span class="og-pips5">${[1, 2, 3, 4, 5].map((j) => `<i class="${j <= levelOf(v) ? 'on' : ''}"></i>`).join('')}</span><small>${esc(v)}</small></div>`).join('')}</div>` : chips(x.d)}<div class="og-give">${say(`I hold a petition day in ${x.n}. `, 'Petition day', 1)}${say(`I have the steward of ${x.n} tell me how things stand. `, 'Ask the steward')}${say(`In ${x.n} I give the order to build: `, 'Build')}</div>`; },
    mount: (x) => { const r = like(MOUNTS, x); return `${chips(x.d)}${r ? `${row('Pace', paceOf(r[1]))}${row('Its virtue', r[4])}${row("What it won't admit", r[5])}` : ''}<div class="og-give">${say(`I ride ${x.n}. `, 'Ride', 1)}${say(`I groom and feed ${x.n}. `, 'Feed and groom')}</div>`; },
    pet: (x) => `${chips(x.d)}<div class="og-give">${say(`I call ${x.n}. `, 'Call', 1)}${say(`I feed ${x.n} and see what mood it's in. `, 'Feed')}${say(`I try to teach ${x.n} something: `, 'Teach')}</div>`,
  };
  const offer = ytab === 'mount' ? MOUNTS.map((r) => [r[0], `${r[2]} · ${r[3]}`, [row('Pace', paceOf(r[1])), row('Virtue', r[4]), row('Lie', r[5])], r[3], `I ask about buying a ${r[0].toLowerCase()}. `]) : ytab === 'home' ? HOMES.map((r) => [r[0], `${r[2]} · ${r[1]}`, [row('Rooms', r[3]), row('Gives', r[4]), row('Wrong with it', r[5])], r[1], `I ask about ${/^[aeiou]/i.test(r[0]) ? 'an' : 'a'} ${r[0].toLowerCase()} that's said to be for sale. `]) : [];
  const HOW = { shop: 'A stall costs 5 silver a week, a room on a side street 3 gold a month, a corner on the square 30, and somebody has to retire. Then a licence, a sign and a bell.', land: 'A village comes by gift, purchase, conquest, or because nobody else would. A lord with a problem is a good start.', pet: "Pets can't be bought. They're found, hatched, won over, or they follow you home and explain themselves." }[ytab];
  return `<div class="og-ttabs">${Object.entries(OWN).map(([k, [i, n]]) => `<button class="${k === ytab ? 'on' : ''}" data-a="yours" data-v="${k}">${i} ${n}${L.filter((x) => x.k === k).length ? ` (${L.filter((x) => x.k === k).length})` : ''}</button>`).join('')}</div>
    ${my.map((x) => `<section class="og-hold"><h3>${OWN[x.k][0]} ${esc(x.n)}</h3>${CARD[x.k](x)}</section>`).join('') || none(`Nothing here yet. ${HOW || 'Below is what this world has for sale.'}`)}
    ${my.length && HOW ? '' : ''}${offer.length ? `<h5>To be had</h5><div class="og-book">${offer.sort((a, b) => here(b[3]) - here(a[3])).map(([n, sub, b, w, x]) => `<details class="og-page ${here(w) ? 'mine' : ''}"><summary><b>${esc(n)}</b> <small>${esc(sub)}${here(w) ? ' · here' : ''}</small></summary>${b.join('')}<div class="og-give">${say(x, 'Ask about it')}</div></details>`).join('')}</div>` : ''}`;
}
const POST = { whisper: '💬', letter: '✉️', 'guild chat': '🏰', phone: '📱', invitation: '🎟' };
const postRow = (p) => `<div class="og-post">${face(p.who, p.n)}<span><b>${POST[p.k]} ${esc(p.who?.n || p.n)}</b><q>${esc(p.t)}</q></span><button data-a="say" data-x="${esc(p.k === 'letter' ? `I write back to ${p.n}: "` : p.k === 'phone' ? `I answer ${p.n}: "` : p.k === 'guild chat' ? 'I write in the guild chat: "' : `I whisper back to ${p.n}: "`)}">Answer</button></div>`;
const postPage = () => `<h2 class="og-h2">✉️ Your post</h2><p class="og-none">People write by themselves when they think of you. How often is a dial in the settings. Nothing here has to be answered.</p>${st.post.slice(-60).reverse().map(postRow).join('') || none('Nobody has written yet. For that, somebody has to know you.')}`;
function ranking() {
  const w = W.world(B), h = st.head; if (!h) return none('The board lights up with the first scene.');
  const b = W.board(st, wd, w, h.me?.n || (/^you$/i.test(h.name) ? ctx()?.name1 : h.name.replace(/\s*\(.*$/, ''))), an = W.anonNo(w, chatId());
  let prev = 0;
  return `<h2 class="og-h2">👑 Unified ranking</h2><p class="og-none">${esc(b.talk)}</p><ol class="og-board">${b.rows.map((r) => { const gap = r.p > prev + 1 && prev ? '<li class="gap">⋯</li>' : ''; prev = r.p; const hid = W.behind(r.n), p = !hid && !r.me ? K.whoIs(r.n) : r.me ? h.me : null, tag = r.p <= 3 ? ['', 'gold', 'silver', 'bronze'][r.p] : '';
    return `${gap}<li class="${tag} ${r.me ? 'me' : ''} ${/^Anonymous/.test(r.n) ? 'anon' : ''}"><b>${nf(r.p)}</b>${/^Anonymous/.test(r.n) ? '<span class="og-face og-letter">?</span>' : face(p, r.n, '')}<${p ? `button class="og-link" data-a="who" data-n="${esc(p.n)}"` : 'span'}>${esc(r.n)}${r.me ? ' (you)' : ''}</${p ? 'button' : 'span'}>${hid && S.spoil ? `<small>${esc(hid[0])}: ${esc(hid[1])}</small>` : ''}<em>Lv ${r.lv}</em></li>`; }).join('')}</ol>
    ${b.rank == null ? '<p class="og-none">NPCs aren\'t ranked. The board counts players only.</p>' : `<div class="og-give"><span>Your name on the board:</span><button class="${w.pub !== false ? 'og-main' : ''}" data-a="pub" data-v="1">Show it</button><button class="${w.pub === false ? 'og-main' : ''}" data-a="pub" data-v="0">Anonymous ${an}</button></div><p class="og-none">Shown names get fame, gifts, sponsors and envy. Anonymous ones get peace.</p>`}
    <p class="og-none">Places move after great deeds and turns of the story, not with every message. Levels the novel doesn't state are our estimate.${S.spoil ? '' : ' <button class="og-link" data-a="spoil">Who hides behind the numbers? (spoiler)</button>'}</p>`;
}
function calendar() {
  const h = st.head, now = h ? W.today(h) : 1, w = W.world(B), arcNow = W.arcOf(now), from = w.from ?? 1, L = EVENTS.map((e, i) => [e, i]), show = L.filter(([e]) => S.spoil ? e[1] >= arcNow - 1 && e[1] <= arcNow + 2 : e[4] <= now && e[1] >= arcNow - 2);
  const by = new Map(); for (const [e] of show) (by.get(e[1]) || by.set(e[1], []).get(e[1])).push(e);
  return `<h2 class="og-h2">🗓 ${W.dateText(now)}</h2><p class="og-none">${cap(W.season(now))}. Day 1 is the day a certain book was opened. The novel counts in weeks, months and birthdays and names no dates; these are our reckoning from its time skips.</p>
    ${[...by].map(([a, E]) => { const s = W.arcSpan(a), n = K.arcByNo(a); return `<h5>Arc ${a} · ${esc(n?.[1] || '')}<small> ${W.aboutDate(s[0])} to ${W.aboutDate(s[1])}</small></h5><ul class="og-cal">${E.map((e) => { const past = e[5] <= now, on = e[4] <= now && !past; return `<li class="${past ? 'past' : on ? 'on' : 'soon'}"><b>${W.aboutDate(e[4])}</b> ${esc(e[0])}${past && e[4] >= from ? ` <small>${esc(e[8])}</small>` : on ? ' <em>now</em>' : ''}${S.spoil && !past ? `<small>${esc(e[7])}</small>` : ''}</li>`; }).join('')}</ul>`; }).join('') || none('Nothing has happened yet that anybody would write down.')}
    <h5>Feasts of the year</h5><ul class="og-cal og-feasts">${FEASTS.filter((f) => arcNow >= f[3]).map((f) => { let d = null; for (let i = 0; i < 366 && d == null; i++) if (W.feastAt(now + i, arcNow) === f) d = i; return [f, d ?? 999]; }).sort((a, b) => a[1] - b[1]).map(([f, d]) => `<li class="${d === 0 ? 'on' : 'soon'}"><b>${d === 0 ? 'Today' : `${f[0]} ${W.dateText(now + d).split(' ')[1]}`}</b> 🏮 ${esc(f[2])} <small>${esc(f[4])}. ${esc(cap(f[5]))}. Eaten: ${esc(f[6])}. ${d > 0 && d < 60 ? `In ${d} days.` : ''}</small></li>`).join('')}</ul>
    ${S.spoil ? '' : '<div class="og-give"><button data-a="spoil">Show what is coming (spoilers)</button></div>'}`;
}
const BOOKS = [['monsters', '🐾 Monsters'], ['raids', '👹 Raid bosses'], ['peoples', '🧬 Peoples'], ['arenas', '🏟 Arenas'], ['spells', '📖 Spells'], ['trades', '🍲 Trades'], ['shops', '🏪 Shops'], ['dungeons', '🕯 Dungeons'], ['sets', '🧥 Gear sets'], ['ach', '🏅 Achievements'], ['log', '📦 Collection']];
function book() {
  const h = st.head, lv = h?.lv || 1, q = K.norm(find), has = (...s) => !q || K.norm(s.join(' ')).includes(q), k = S.book, here = h ? W.spots(h) : new Set(), line = (t, v) => (v ? `<p><b>${t}</b> ${esc(v)}</p>` : '');
  const item = (id, title, sub, body, cls = '') => `<div class="og-page ${cls} ${bookAt === id ? 'on' : ''}"><button data-a="book" data-n="${esc(id)}"><b>${esc(title)}</b><small>${esc(sub)}</small></button>${bookAt === id ? `<div>${body}</div>` : ''}</div>`;
  let o = '', note = '';
  if (k === 'monsters') {
    const seen = W.seenBeasts(wd || { text: '' }), L = MONSTERS.filter((m) => has(m[0], m[2])).sort((a, b) => parseInt(a[1], 10) - parseInt(b[1], 10)); note = `${seen.size} of ${MONSTERS.length} met. A page fills when you've met the creature.`;
    o = L.map((m) => { const s = seen.has(m[0]) || S.spoil; return item(m[0], s ? m[0] : '???', `Lv ${m[1]} · ${m[2]}`, s ? `${line('Look', m[3])}${line('Before it strikes', m[4])}${line('Weak to', m[5])}${line('Drops', m[6])}${line('Bigger cousin', m[7])}${line('Its own day', m[8])}` : '<p>Not met yet.</p>', s ? '' : 'shut'); }).join('');
  } else if (k === 'raids') {
    const t = K.norm(wd?.text || ''), seen = (r) => r[1].some((q) => t.includes(K.norm(q))); note = `${RAIDS.filter(seen).length} of ${RAIDS.length} heard of. How one fights is found out by watching, asking or losing.`;
    o = RAIDS.filter((r) => has(r[0], r[3])).map((r) => { const s = seen(r) || S.spoil; return item(r[0], s ? r[0] : '???', `Lv ${r[2]} · ${s ? r[3] : 'somewhere'}`, s ? `${line('For how many', r[5])}${line('Look', r[6])}<ol class="og-phases">${r[7].map((p) => `<li>${esc(cap(p))}</li>`).join('')}</ol>${r[8].map(([a, b]) => line(`👁 ${esc(a)}`, b)).join('')}${line('Weak point', r[9])}${line('Rage', r[10])}<details class="og-spoil"><summary>A plan that works (spoiler)</summary><p>${esc(r[11])}</p></details>${line('Spoils', r[12])}${line('Afterwards', r[13])}<div class="og-give"><button data-a="say" data-x="${esc(`I ask around who'd come along against ${r[0]}. `)}">Gather a party</button></div>` : '<p>Nobody has told you about it yet.</p>', s ? '' : 'shut'); }).join('');
  } else if (k === 'peoples') {
    const me = W.peopleOf(h); note = 'Eighteen peoples. Each has a gift, a flaw and four skills that wake at levels 1, 50, 150 and 300.';
    o = [...PEOPLES].sort((a, b) => (b === me) - (a === me)).filter((p) => has(p[0], p[2])).map((p) => item(p[0], p[0], `${p[2]}${p === me ? ' · you' : ''}`, `${line('Look', p[3])}${line('Gift', p[4])}${line('Flaw', p[5])}<h5>In the blood</h5>${p[6].map((s, i) => `<p class="${p === me && lv >= W.GIFTAT[i] ? 'og-ok' : ''}"><b>${p === me && lv >= W.GIFTAT[i] ? '✔' : '○'} Lv ${W.GIFTAT[i]}</b> ${esc(s)}</p>`).join('')}${line('How others see them', p[7])}${line('Everyday life', p[8])}${line('Becoming one', p[9])}`, p === me ? 'mine' : '')).join('');
  } else if (k === 'arenas') {
    note = 'Six yards, twenty regulars. Every rung is a person who had plans for tonight.'; const t = K.norm(wd?.text || '');
    o = ARENAS.filter((a) => has(a[0], ...a[1].map((x) => x[1]))).map((a) => item(a[0], a[0], `${a[1].length} fighters`, a[1].map((x) => { const s = S.spoil || t.includes(K.norm(x[1])); return `<div class="og-fighter"><b>${esc(x[1])}</b><em>${esc(x[0])} · Lv ${esc(x[2])}</em><small>${esc(cap(x[3]))}.</small>${s ? `<small>Trick: ${esc(x[4])}. Fears ${esc(x[5])}. Here tonight for: ${esc(x[6])}.</small>` : '<small>Trick, fear and reason: watch one fight first.</small>'}</div>`; }).join('') + `<div class="og-give"><button data-a="say" data-x="${esc(`I go to the arena, ${a[0]}, and put my name on the board. `)}">Sign up</button><button data-a="say" data-x="${esc(`I go to the arena, ${a[0]}, to watch and to bet. `)}">Watch</button></div>`)).join('');
  } else if (k === 'spells') {
    const known = new Set(K.openSkills(B).map(K.norm)); note = 'Sixteen schools, four tiers. A spell needs a teacher, a tower or a book; tick marks show what you can do.';
    o = SPELLS.filter((s) => has(s[0], ...s[2].flatMap(([, L]) => L.map((x) => x[0])))).map((s) => item(s[0], s[0], `${s[2].reduce((a, [, L]) => a + L.length, 0)} spells`, `<p>${esc(s[1])}</p>${s[2].map(([t, L]) => `<h5>Tier ${t}</h5><div class="og-spells">${L.filter((x) => !q || K.norm(x[0]).includes(q) || K.norm(s[0]).includes(q)).map((x) => `<button class="${known.has(K.norm(x[0])) ? 'known' : x[1] > lv ? 'low' : ''}" data-a="use" data-n="${esc(x[0])}"><b>${known.has(K.norm(x[0])) ? '✔ ' : ''}${esc(x[0])}</b><em>Lv ${x[1]} · ${esc(x[2])}</em><small>${esc(x[3])}</small></button>`).join('')}</div>`).join('')}`)).join('');
  } else if (k === 'trades') {
    note = 'Anybody can learn a trade. Better rank, better pieces; the secrets have to be found.'; const mine = new Map((h?.crafts || []).map((c) => [K.norm(c.n), c]));
    o = TRADES.filter((t) => has(t[0], ...t[5])).map((t) => { const c = [...mine].find(([n]) => K.norm(t[0]).includes(n) || n.includes(K.norm(t[0].split(' ')[0])))?.[1]; return item(t[0], t[0], c ? `${c.r} ${c.p}%` : 'not learnt', `${line('How', t[1])}${line('Goes wrong by', t[2])}${line('Teachers', t[3])}<h5>Ranks</h5>${t[4].map((r, i) => `<p class="${c && Object.keys(RKC).indexOf(c.r) >= i ? 'og-ok' : ''}"><b style="color:${Object.values(RKC)[i]}">${Object.keys(RKC)[i]}</b> ${esc(r)}</p>`).join('')}<h5>Table</h5><ul>${t[5].map((r) => `<li>${esc(r)}</li>`).join('')}</ul><details class="og-spoil"><summary>The secret (spoiler)</summary><p>${esc(t[6])}</p></details>`, c ? 'mine' : ''); }).join('');
  } else if (k === 'shops') {
    const near = (s) => [...here].some((p) => p && K.norm(p).includes(K.norm(s[1])) || K.norm(s[1]).includes(K.norm(p || '-'))); note = 'Shops of this town first.';
    o = [...SHOPS].filter((s) => has(...s)).sort((a, b) => near(b) - near(a)).map((s) => item(s[0], s[0], `${s[1]}${near(s) ? ' · here' : ''}`, `${line('Behind the counter', s[2])}${line('Sells', s[3])}${line('Special', s[4])}<div class="og-give"><button data-a="say" data-x="${esc(near(s) ? `I go to ${s[0]} and look at what's on sale. ` : `I set out for ${s[1]}, to a shop called ${s[0]}. `)}">Go there</button></div>`, near(s) ? 'mine' : '')).join('');
  } else if (k === 'dungeons') {
    const seen = W.seenNames(wd || { text: '' }, DUNGEONS.map((d) => d[0])); note = 'Heard-of places show their name; what waits inside stays a surprise until you have been there.';
    o = DUNGEONS.filter((d) => has(d[0], d[2])).sort((a, b) => parseInt(a[1], 10) - parseInt(b[1], 10)).map((d) => { const s = seen.has(d[0]) || S.spoil; return item(d[0], d[0], `Lv ${d[1]} · near ${d[2]}`, `${line('What it is', d[3])}${s ? `${line('Floors', d[4])}${line('Traps', d[5])}${line('Boss', d[6])}${line('Loot', d[7])}${line('Comes back', d[8])}` : '<p>Nobody you know has been inside.</p>'}<div class="og-give"><button data-a="say" data-x="${esc(`I ask around about ${d[0]} and how to get there. `)}">Ask about it</button></div>`, s ? '' : 'shut'); }).join('');
  } else if (k === 'sets') {
    const own = K.norm([...(h?.gear || []), ...(h?.bag || []), ...st.loot].join(' | ')); note = 'Pieces worn together wake something.';
    o = SETS.filter((s) => has(...s)).map((s) => { const P = s[2].split(/,\s*/), n = P.filter((p) => own.includes(K.norm(p.replace(/^(?:the|a) /i, '')))).length; return item(s[0], s[0], `${s[1]}${n ? ` · ${n} of ${P.length}` : ''}`, `${line('Pieces', s[2])}${line('Found', s[3])}${line('Two', s[4])}${line('Four', s[5])}${line('Whole', s[6])}${line('The catch', s[7])}`, n ? 'mine' : ''); }).join('');
  } else if (k === 'ach') {
    const got = new Set([...(wd?.ach || []).map((a) => K.norm(a[0]))]); note = `${got.size} earned in this story. The system hands them out itself; a few never stand in any list.`;
    const extra = (wd?.ach || []).filter((a) => !ACHIEVE.some((x) => K.norm(x[1]) === K.norm(a[0])));
    o = `${extra.length ? `<h5>Of your own making</h5>${extra.map((a) => `<div class="og-ach on"><b>🏅 ${esc(a[0])}</b><small>${esc(a.slice(1).join(' · '))}</small></div>`).join('')}` : ''}${[...new Set(ACHIEVE.map((a) => a[0]))].map((g) => `<h5>${esc(g)}</h5>${ACHIEVE.filter((a) => a[0] === g && has(a[1], a[2])).map((a) => { const y = got.has(K.norm(a[1])), hid = /hidden/i.test(g) && !y && !S.spoil; return `<div class="og-ach ${y ? 'on' : ''}"><b>${y ? '🏅' : '○'} ${hid ? '???' : esc(a[1])}</b><small>${hid ? 'Hidden' : `${esc(a[2])} · ${esc(a[3])}`}</small></div>`; }).join('')}`).join('')}`;
  } else {
    const all = [...new Map([...st.loot, ...(h?.gear || []), ...(h?.bag || [])].map((x) => { const i = K.itemInfo(String(x).split(/\s*[|·]\s*/).slice(0, 2).join(' (').replace(/ \(([^)]*)$/, ' ($1)')); return [K.norm(i.n), i]; })).values()].filter((i) => i.n); note = `${all.length} things have passed through your hands.`;
    o = ['Myth', 'Legendary', 'Unique', 'Epic', 'Rare', 'Normal', ''].map((r) => { const L = all.filter((i) => (r ? K.norm(i.r) === K.norm(r) : !/^(?:myth|legendary|unique|epic|rare|normal)$/i.test(i.r))).filter((i) => has(i.n)); return L.length ? `<h5 style="color:${RC[r.toLowerCase()] || '#b9c0cc'}">${r || 'Other things'}</h5>${L.map((i) => `<span class="og-item" style="--r:${RC[r.toLowerCase()] || '#b9c0cc'}"><i class="og-kit">${kit(i.n, i.i?.[0])}</i>${esc(i.n)}</span>`).join('')}` : ''; }).join('') || none('Nothing yet. What you find and make is kept here.');
  }
  return `<div class="og-ttabs">${BOOKS.map(([b, n]) => `<button class="${b === k ? 'on' : ''}" data-a="book" data-v="${b}">${n}</button>`).join('')}</div><input class="og-find" data-f placeholder="Search this book" value="${esc(find)}" aria-label="Search this book"><p class="og-none">${esc(note)}</p><div class="og-book ${k}">${o || none('Nothing by that word.')}</div>${['monsters', 'dungeons', 'ach', 'raids', 'arenas'].includes(k) && !S.spoil ? '<div class="og-give"><button data-a="spoil">Show every page (spoilers)</button></div>' : ''}`;
}
/** Accept and Decline in the blue window write your answer; the message box stays yours. */
function onQuest(e) {
  const at = e.composedPath?.()[0] || e.target, b = at.closest?.('[data-og-quest]');
  if (!b) { const box = at.closest?.('[data-og="quest"]'); if (box?.classList.contains('og-done') && box.firstElementChild?.contains(at) && box.querySelector('[data-og-state]')) { box.dataset.ogLong = box.dataset.ogLong === '1' ? '' : '1'; questButtons(); } return; } e.preventDefault(); e.stopPropagation();
  const box = b.closest('[data-og="quest"]'), t = box?.querySelector('b')?.textContent.trim() || 'the quest'; if (box?.classList.contains('og-done')) return;
  type(b.dataset.ogQuest === 'accept' ? `I accept the quest "${t}". ` : `I decline the quest "${t}". `);
}
function questButtons() {
  const chat = ctx()?.chat || []; if (!ours()) return;
  const all = [...ql.open, ...ql.offered, ...ql.past], WORD = { open: 'Accepted', done: 'Done', failed: 'Failed', expired: 'Out of time', left: 'Given up', off: 'Settled', declined: 'Declined', faded: 'Gone' };
  for (const box of ctx()?.lumi ? ctx().lumi.findAll('[data-og="quest"]') : document.querySelectorAll('#chat [data-og="quest"]')) {
    const t = box.querySelector('b')?.textContent || '', q = all.find((x) => Q.sameQuest(x.title, t)), s = q ? WORD[q.state] || '' : ''; box.classList.toggle('og-done', !!s);
    const f = box.querySelector('[data-og-quest]')?.parentElement; if (f) { if (s) f.dataset.s = s; else delete f.dataset.s; }
    const shut = !!s && S.qfold && box.dataset.ogLong !== '1', body = box.querySelector('[data-og="qbody"]'), head = box.firstElementChild; if (body) body.style.display = shut ? 'none' : ''; if (f) f.style.display = shut ? 'none' : f.dataset.d || ''; if (!head) continue;
    let n = head.querySelector('[data-og-state]'); if (s && S.qfold) { if (!n) { n = document.createElement('span'); n.dataset.ogState = ''; n.style.cssText = 'margin-left:auto;flex:none;font-size:.78em;opacity:.8;text-align:right'; head.append(n); head.style.cursor = 'pointer'; } const x = `${s} ${shut ? '▾' : '▴'}`; if (n.textContent !== x) n.textContent = x; } else n?.remove();
  }
}
const DIALS = {
  people: ['NPCs who turn up', 'How often somebody crosses your path by chance'], contact: ['Letters and whispers', 'How often people write or call first'], news: ['News and rumours', 'How much the world talks'], quests: ['Quests', 'How often one finds you by itself'],
  story: ['The great story', 'How near it passes you'], danger: ['Danger', 'How hard what you only try can go wrong'], levels: ['Levels', 'How dear a level is'], romance: ['Romance', 'Whether hearts can move, and how fast'],
};
const DIALWORD = { satisfy: 'as in Satisfy', centre: 'in the middle' };
function dials() {
  const w = W.world(B), s = W.settingsOf(st.head, w, base());
  return `<h5>This world</h5>${Object.entries(DIALS).map(([k, [t, d]]) => `<div class="og-dial"><span><b>${t}</b><small>${d}</small></span><div role="group" aria-label="${t}">${K.SETTING[k].map((v) => `<button data-a="dial" data-k="${k}" data-v="${v}" class="${s[k] === v ? 'on' : ''}" aria-pressed="${s[k] === v}">${esc(cap(DIALWORD[v] || v))}</button>`).join('')}</div></div>`).join('')}<p class="og-none">Saved with this chat. Whatever they say: what you write as done is done. You're the game master.</p>`;
}
function plugged() {
  if (ctx()?.lumi) return '';
  const L = Setup.check(ctx()), bad = L.filter((x) => !x.ok), fix = bad.filter((x) => x.fix), a = loaded;
  if (ctx()?.ogHost === 'tavo') return '';
  return `<h5>SillyTavern</h5>${L.map((x) => `<div class="og-check ${x.ok ? 'ok' : 'bad'}"><i>${x.ok ? '✓' : '!'}</i><span><b>${esc(x.title)}</b><small>${esc(x.now)}${x.ok ? '' : ` → ${esc(x.want)}. ${esc(x.why)}`}</small></span></div>`).join('') || none('Open the Overgeared card first.')}
    ${fix.length ? `<div class="og-give"><button class="og-main" data-a="plug">${fixing ? 'Working…' : 'Fix it all'}</button></div>${fix.some((x) => !x.own) ? '<p class="og-none">Some of these count for your other chats too. One tap puts them back.</p>' : ''}` : L.length ? '<p class="og-none">Everything fits.</p>' : ''}${undoNote ? '<div class="og-give"><button data-a="unplug">Put my old settings back</button></div>' : ''}
    ${a ? `<p class="og-none">Last turn: ${a.pages} pages of the world, about ${nf(a.tokens)} tokens.${a.missing.length ? ` <b>Not loaded: ${a.missing.map(esc).join(', ')}.</b>${a.over ? ' The room for the lorebook was full.' : ''}` : a.whole.length ? ` Whole in the scene: ${a.whole.map(esc).join(', ')}.` : ''}</p>` : ''}`;
}
const SOUNDS = [['mus', 'Music', 'A piece for the place, the fight and the boss'], ['fx', 'Sound effects', 'Signals: a level, a letter, a secret quest'], ['amb', 'Ambience', 'Rain, taverns, wind, crickets']];
const mixer = () => SOUNDS.filter(([k]) => k !== 'mus' || !Music.state().bare).map(([k, t, d]) => `<label class="og-set og-mix"><input type="checkbox" data-s="${k}" ${S[k] && S.sound ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span><input type="range" min="0" max="1" step="0.05" value="${S[`v${k}`]}" data-r="v${k}" aria-label="${t}, loudness"></label>`).join('');
const KINDS = [['boss', 'Bosses'], ['fight', 'Fights'], ['place', 'Places'], ['mood', 'Moments']];
const clock = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
function playing() {
  const m = Music.state(), off = !S.sound || !S.mus, why = m.radio ? 'Radio: every piece, shuffled' : m.held ? 'Chosen by you' : 'Chosen by the scene';
  if (m.bare) return '<div><i>♪</i><span><b>Light edition, without the music</b><small>Copy the music folder from the full companion into this one and it plays</small></span></div>';
  return `<div><i>♪</i><span><b>${off ? 'The music is off' : m.now ? esc(m.title) : 'Starts with your next tap'}</b><small>${off ? 'Tick Music to hear it' : m.now ? `${why}${m.paused ? ', paused' : ''}` : '&nbsp;'}</small></span></div>${off ? '' : `
    <label class="og-seek"><small data-at>${clock(m.at)}</small><input type="range" min="0" max="${Math.max(1, Math.round(m.len))}" step="1" value="${Math.round(m.at)}" data-seek aria-label="Where in the piece" ${m.now ? '' : 'disabled'}><small>${clock(m.len)}</small></label>
    <div class="og-deck"><button data-a="prev" title="From the start, or the piece before" aria-label="Back">⏮</button><button data-a="pause" class="big" title="${m.paused ? 'Go on' : 'Pause'}" aria-label="${m.paused ? 'Go on' : 'Pause'}">${m.paused ? '▶' : '❚❚'}</button><button data-a="skip" title="Another piece" aria-label="Another piece">⏭</button><button data-a="radio" class="${m.radio ? 'on' : ''}" aria-pressed="${m.radio}">🔀 Radio</button>${m.held ? '<button data-a="auto">Back to the scene</button>' : ''}</div>`}`;
}
/** The slider walks along while the sound box is open, and stands still under a finger. */
let pulling = false;
function walk() { const e = card?.querySelector('[data-seek]'); if (!e || pulling || document.hidden) return; const m = Music.state(); if (!m.now) return; e.value = Math.round(m.at); e.parentNode.querySelector('[data-at]').textContent = clock(m.at); }
setInterval(walk, 500)?.unref?.();
function soundbox() {
  return `<div class="og-snd"><div class="og-now">${playing()}</div>${mixer()}<div class="og-give"><button data-a="mute">${S.sound ? '🔇 Everything off' : '🔊 Sound on'}</button></div>
    ${Music.state().bare ? '' : `<details data-k="tunes" ${S.tunes ? 'open' : ''}><summary>All ${Object.keys(TRACKS).length} pieces</summary><div class="og-tunes">${KINDS.map(([k, t]) => `<h5>${t}</h5>${Object.entries(TRACKS).filter(([, x]) => x[3] === k).map(([id, x]) => `<button data-a="tune" data-id="${id}">${esc(x[0])}</button>`).join('')}`).join('')}</div></details>`}</div>`;
}
Music.heard(() => { const e = card?.querySelector('.og-now'); if (!e || pulling) return; const was = card.contains(document.activeElement) && document.activeElement.dataset.a; e.innerHTML = playing(); if (was) e.querySelector(`[data-a="${was}"]`)?.focus({ preventScroll: true }); });
const mixed = () => ({ all: S.sound, mus: S.mus, fx: S.fx, amb: S.amb, vmus: S.vmus, vfx: S.vfx, vamb: S.vamb });
function settings() {
  const sw = (k, t, d) => `<label class="og-set"><input type="checkbox" data-s="${k}" ${S[k] ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label>`;
  return `<div class="og-settings"><h4>Settings</h4>
    ${dials()}${plugged()}
    <h5>What you see and hear</h5>
    ${sw('bg', 'The place behind the chat', 'The background follows where you are.')}
    ${sw('sky', 'Weather', 'Rain, snow, ash and petals over the picture. The story knows about them too.')}
    ${sw('cards', 'Title cards', 'A picture when a new arc, a great event or a new place begins.')}
    ${sw('qfold', 'Answered quests fold up in the chat', 'One line instead of a window. The details stay in the quest tab; a tap opens the window again.')}${ctx()?.lumi ? '' : sw('brief', 'Short headers in the chat', 'Two lines instead of twenty; everything is in this panel. A tap opens one.')}
    ${sw('strip', 'Small faces on messages', 'Shows who was in a scene under the header.')}
    ${mixer()}
    <label class="og-set"><span><b>Size of the words</b><small>To change the panel itself, pull any of its corners. Double tap its top bar and it goes back to its place.</small></span><input type="range" min="0.8" max="1.25" step="0.05" value="${S.size}" data-r="size" aria-label="Size of the words"></label>
    <h5>Rules it keeps</h5>
    ${sw('hud', 'It keeps your sheet', 'Tells the story your skills, points and stats. A skill you have not learned goes wrong when only tried, and works when you write that it does.')}
    ${autoSwitch()}
    ${sw('fate', 'Luck and dexterity decide ratings', 'Rolls the rating of the next loot or craft quietly in the background.')}
    ${sw('clock', 'The story keeps its dates', 'Canon events happen on their days, near or far, with a notice from the system. Also keeps your world rank.')}
    ${sw('fog', 'The map starts nearly empty', 'Places appear when you have been there or heard of them.')}
    ${sw('spoil', 'Show spoilers', 'Later looks, coming events, who hides behind an anonymous rank.')}
    <div class="og-give"><button data-a="people" data-v="main">👥 People</button><button data-a="guilds" data-v="list">🏰 Guilds</button><button data-a="map">🗺 Maps</button><button data-a="yours">🏠 Yours</button></div><h5>This chat's build</h5><div class="og-give"><button data-a="canon">Unlock all up to my level</button><button data-a="redo">Give all skill points back</button><button data-a="fresh">Read it again from the header</button></div>
    <p class="og-none">"Unlock all" is meant for playing somebody from the books, who already knows their class. The build is saved with the chat.</p>
    <h5>Add a class by hand</h5><div class="og-give"><select data-a="noop" class="og-pick" aria-label="Class">${CLASSES.map((c) => `<option value="${c.id}">${esc(c.n)}</option>`).join('')}</select><button data-a="addclass">Add</button></div>
    ${B.classes.map((id) => `<div class="og-give"><span>${esc(clsName(id))}</span><button data-a="drop" data-id="${esc(id)}">Remove</button></div>`).join('')}</div>`;
}
let loaded = null, toTabs = false;
/** How far down the tabs stand. On a phone a tapped tab moves up there, so its page gets the whole sheet. */
const tabsAt = (b) => { let n = 0; for (const x of b.children) { if (x.matches('.og-tabs')) return n; n += x.offsetHeight; } return 0; };
function draw() {
  if (!card) return;
  const on = ours() && shown(); card.hidden = !on; bubble.hidden = !ours() || on; bubble.classList.toggle('call', holds.some((x) => x.fix));
  if (on) panel(); if (!ours()) closeOver(); else if (!over.hidden) drawOver();
  strips(); questButtons();                                                                 // the chat keeps its faces, short headers and quest windows while the panel is closed
}
function panel() {
  const h = st.head;
  card.classList.toggle('fold', S.fold); place();
  const top = `<div class="og-top" data-drag><b>⚒ OVERGEARED</b><span><button data-a="sounds" title="Sound" aria-label="Sound" aria-expanded="${!!S.sbox}" class="${S.sbox ? 'on' : ''}">${S.sound && (S.mus || S.fx || S.amb) ? '🔊' : '🔇'}</button><button data-a="fold" title="Fold" aria-label="Fold">${S.fold ? '▾' : '–'}</button><button data-a="settings" title="Settings" aria-label="Settings">⚙</button><button data-a="close" title="Close" aria-label="Close">×</button></span></div>${S.sbox && !S.fold ? soundbox() : ''}`;
  const y = card.querySelector('.og-body')?.scrollTop || 0;
  const fix = holds.filter((x) => x.fix), strip = holds.length && S.tab !== 'settings' ? `<div class="og-plug"><span>⚠ ${esc(fix.length ? `${fix.length === 1 ? 'One setting holds' : `${fix.length} settings hold`} the world back` : holds[0].title)}</span>${fix.length ? `<button data-a="plug">${fixing ? 'Working…' : 'Fix it all'}</button>` : ''}<button data-a="settings">Details</button></div>` : '';
  let html;
  if (S.tab === 'settings') html = `${top}<div class="og-body">${settings()}</div>`;
  else if (!h) html = `${top}${strip}<div class="og-hero og-wait" style="background-image:url('${HERE}images/keyvisual.webp')"><div class="og-shade"></div><div class="og-where"><h3>Welcome to Satisfy</h3><small>Your HUD appears with the first scene.</small></div></div>`;
  else html = `${top}${strip}<div class="og-body">${hero(h)}${me(h)}<nav class="og-tabs" role="tablist">${tabs().map(([k, t]) => `<button role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? 'on' : ''}" data-a="tab" data-t="${k}">${t}${k === 'quests' && ql.open.length + ql.offered.length ? `<i class="${ql.offered.length || Object.keys(B.qnew || {}).length ? 'new' : ''}">${ql.open.length + ql.offered.length}</i>` : k === 'life' && lifeMark() ? '<i class="late">!</i>' : ''}</button>`).join('')}</nav><div class="og-tab">${(S.tab === 'life' && !lf ? TAB.scene : TAB[S.tab] || TAB.scene)(h)}</div></div>`;
  const ty = card.querySelector('.og-tunes')?.scrollTop || 0;
  if (html !== drawn) { const open = [...card.querySelectorAll('details[open]>summary')].map((x) => x.textContent); card.innerHTML = drawn = html; for (const s of card.querySelectorAll('details>summary')) if (open.includes(s.textContent)) s.parentElement.open = true; const b = card.querySelector('.og-body'); if (b) b.scrollTop = y; const tl = card.querySelector('.og-tunes'); if (tl) tl.scrollTop = ty; }
  if (toTabs) { toTabs = false; const b = card.querySelector('.og-body'); if (b) b.scrollTop = tabsAt(b); }
}

// ------------------------------------------------------------------ the big window: tree, map, person
let mode = null;
/** The big window (skill trees, maps, books) moves and stretches like the panel; on a phone it fills the screen. */
let overWin = null;
const openOver = (m) => { backTo = m === 'person' && (mode === 'people' || mode === 'guild' || mode === 'rank' || mode === 'cal' || mode === 'post') ? mode : m === 'person' && mode === 'person' ? backTo : null; mode = m; over.hidden = false; overWin?.place(); drawOver(); over.querySelector('.og-x')?.focus({ preventScroll: true }); };
const closeOver = () => { globe?.stop(); globe = null; if (over) { over.hidden = true; mode = null; } };
function tree() {
  const h = st.head, ids = B.classes; if (!ids.includes(treeId)) treeId = ids[0] || null;
  const tabs = ids.map((id) => `<button aria-pressed="${id === treeId}" class="${id === treeId ? 'on' : ''}" style="--c:${clsColor(id)}" data-a="tree" data-id="${esc(id)}">${esc(clsName(id))}</button>`).join('');
  if (!treeId) return `<h2>Skill tree</h2>${none('No class yet. Say what you are in the story ("I\'m an archer"), or just draw the bow. The tree appears by itself.')}`;
  const c = K.classById.get(treeId), pts = K.pointsLeft(B, h);
  if (!c) return `<div class="og-ttabs">${tabs}</div><h2 style="color:#c77dff">${esc(clsName(treeId))}</h2><p class="og-tdesc">A class no book describes. Its tree grows in play: whenever the story prints a "Skill created" window, a leaf appears here.</p><div class="og-branches"><div class="og-branch" style="--c:#c77dff"><h4>Yours alone</h4>${B.made.map((m) => `<div class="og-node open"><span class="og-gem">✦</span><b>${esc(m.n)}</b><small>${esc(m.e)}</small></div>`).join('') || none('Nothing yet.')}</div></div>`;
  const ICON = { A: '⚔', P: '◈', U: '★' };
  const all = c.b.flatMap((x) => x[1]), sel = all.find((s) => s[0] === node);
  const nodes = (L) => [...L].sort((a, b) => a[1] - b[1]).map((s) => { const q = K.skillState(B, h, c.id, s); return `<button class="og-node ${q} ${s[2] === 'U' ? 'ult' : ''} ${s[0] === node ? 'sel' : ''}" data-a="node" data-n="${esc(s[0])}"><span class="og-gem">${q === 'open' ? ICON[s[2]] : q === 'low' ? '🔒' : ICON[s[2]]}</span><b>${esc(s[0])}</b><small>Lv ${s[1]}${s[3] ? ` · ${esc(s[3])}` : ' · passive'}</small>${q === 'open' ? `<i class="og-pips" title="Skill level ${K.rankOf(B, s[0])} of 10"><u style="width:${K.rankOf(B, s[0]) * 10}%"></u></i>` : ''}</button>`; }).join('');
  const say = sel && { open: 'Unlocked', ready: `Costs ${K.skillCost(sel)} point${K.skillCost(sel) > 1 ? 's' : ''}`, low: `Opens at level ${sel[1]}`, poor: `Needs ${K.skillCost(sel)} skill point${K.skillCost(sel) > 1 ? 's' : ''}` }[K.skillState(B, h, c.id, sel)];
  const q = sel && K.skillState(B, h, c.id, sel);
  const done = all.filter((s) => B.skills[c.id]?.includes(s[0])).length;
  return `<div class="og-ttabs">${tabs}</div><header class="og-thead" style="--c:${c.c}"><div><h2>${esc(c.n)}</h2><p>${esc(c.d)}</p><small>${esc(c.r)} class · ${esc(c.st)} · ${c.bars.join(' and ')}${c.h ? ` · in the books: ${esc(c.h)}` : ''}</small></div><div class="og-pts"><b>${pts}</b><small>point${pts === 1 ? '' : 's'}</small><small>${done} of ${all.length} open</small></div></header>
    <div class="og-branches" style="--c:${c.c}">${c.b.map(([n, L]) => `<div class="og-branch"><h4>${esc(n)}</h4>${nodes(L)}</div>`).join('')}</div>
    <footer class="og-tfoot ${sel ? '' : 'idle'}" style="--c:${c.c}">${sel ? `<div><h3>${esc(sel[0])}</h3><p>${esc(sel[4])}</p><small>${{ A: 'Active', P: 'Passive', U: 'Ultimate' }[sel[2]]}${sel[3] ? ` · ${esc(sel[3])}` : ''} · ${say}${sel[5] ? ' · made for this world, not from the books' : ''}${q === 'open' ? ` · skill level ${K.rankOf(B, sel[0])} of 10` : ''}</small></div><div class="og-give">${q === 'ready' ? `<button class="og-main" data-a="unlock" data-n="${esc(sel[0])}">Unlock</button>` : ''}${q === 'open' ? `${sel[2] === 'P' ? '' : `<button class="og-main" data-a="use" data-n="${esc(sel[0])}">Use it</button>`}${K.rankOf(B, sel[0]) < 10 && pts ? `<button data-a="sharpen" data-n="${esc(sel[0])}">Sharpen to Lv ${K.rankOf(B, sel[0]) + 1} (1 point)</button>` : ''}<button data-a="relearn" data-n="${esc(sel[0])}">Take the point back</button>` : ''}</div>` : '<p>Pick a skill to read it, unlock it or use it.</p>'}</footer>`;
}
const zoom = { x: 0, y: 0, k: 1 };
const LONLAT = (p) => [p.x * 3.6 - 180, 90 - p.y * 1.8], gv = { lon: 127, lat: 30, k: 1 }; let globe = null, homesAll = false;
const allSeen = () => !S.fog || !!st.head?.me || !st.head;
const seenPlaces = () => (known ??= W.knownPlaces(PLACES, st, wd || { text: '' }));
/** Homes belong to arcs: people move. */
const lived = (p) => { const n = st.head?.arc || 1; return !p.a || !p.h || (n < p.a[0] ? 'later' : n > p.a[1] ? 'past' : true); };
const mapPins = (id) => { const all = allSeen(), seen = all ? null : seenPlaces(), at = st.head?.place; return PLACES.map((p, i) => [p, i]).filter(([p]) => p.m === id && !(p.w && p.m !== 'korea' && p.m !== 'seoul') && !(p.h && lived(p) === 'later' && !(all && S.spoil) && p !== at) && (all || p.c || seen.has(p.n) || p === at)); };
function placeInfo(sel, at) {
  if (!sel) return none(mapId === 'world' ? 'Turn the globe and touch a place. Scroll or pinch to come closer.' : 'Pick a place. Drag to move, scroll or pinch to zoom.');
  const open = allSeen() || !sel.c || seenPlaces().has(sel.n) || sel === at || st.visited?.has(sel.n), told = (st.homes || []).find((x) => K.norm(x.n) === K.norm(sel.n)), past = lived(sel) === 'past', near = sel.c ? homesNear(sel) : [];
  return `${sel.i[0] && open ? `<img src="${pic('places', sel.i[0])}" alt="${esc(sel.n)}" loading="lazy">` : ''}<h3>${sel.h ? '🏠 ' : ''}${esc(sel.n)}</h3>${told ? `<p><b>Address</b> ${esc([told.where, told.how].filter(Boolean).join('. '))}</p>` : ''}${past ? `<p class="og-none">An old address: they lived here until arc ${sel.a[1]}. Somebody else has the bell now, or nobody.</p>` : ''}${open ? sel.inf.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('') : `<p class="og-none">You've never been here. Everybody knows the name; the rest shows when you land, or hear of it in the story.</p>`}${near.length ? `<p><b>Homes you know here</b></p><div class="og-homes">${near.map(homeBtn).join('')}</div>` : ''}${sel === at ? '' : `<div class="og-give"><button class="og-main" data-a="say" data-x="${esc(sel.m === 'world' ? `I travel to ${sel.n}. ` : `I set out for ${sel.n}.`)}">Travel there</button></div>`}${sel.sec.length && open ? `<details class="og-spoil"><summary>Secrets and later days (spoilers)</summary>${sel.sec.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('')}</details>` : ''}`;
}
const homeBtn = (p) => `<button data-a="home" data-n="${esc(p.n)}">🏠 ${esc(p.n)}${lived(p) === 'past' ? ' <small>(old address)</small>' : ''}</button>`;
/** The homes whose address the player has, or all of them without fog. */
const homesKnown = () => { const all = allSeen(), s = all ? null : seenPlaces(); return PLACES.filter((p) => p.h && lived(p) !== 'later' && (all || s.has(p.n) || p === st.head?.place)); };
const homesNear = (c) => { const [lo, la] = LONLAT(c); return homesKnown().filter((p) => { if (p.m !== 'world') return false; const [a, b] = LONLAT(p); return Math.hypot((a - lo) * Math.cos(la * Math.PI / 180), b - la) < 2.4; }); };
function addressBook() {
  if (mapId === 'satisfy' || !st.head) return ''; const L = homesKnown(), all = allSeen(), show = homesAll ? L : L.slice(0, 8);
  return `<h5>${all ? 'Homes' : 'Addresses you know'}</h5>${L.length ? `<div class="og-homes">${show.map(homeBtn).join('')}${L.length > show.length ? `<button data-a="homesall">and ${L.length - show.length} more</button>` : ''}</div>` : '<p class="og-none">None yet. An address appears here when somebody gives it to you, or when you find the door yourself. People move, too: the same name can mean another house in another arc.</p>'}`;
}
const mapTabs = () => `<div class="og-ttabs">${Object.entries(MAPNAME).map(([k, n]) => `<button class="${k === mapId ? 'on' : ''}" data-a="mapto" data-id="${k}">${n}</button>`).join('')}</div>`;
const pinHTML = (p, i, at, sel, style) => `<button class="og-pin ${p.mine ? 'mine' : ''} ${p.h ? 'home' : ''} ${p.h && lived(p) === 'past' ? 'past' : ''} ${p.l ? 'tinyp' : ''} ${p === at ? 'here' : ''} ${st.visited?.has(p.n) ? 'seen' : ''} ${p === sel ? 'sel' : ''}" ${style} data-a="pin" data-i="${i}" aria-label="${esc(p.n)}"><i></i><span>${esc(p.n)}</span></button>`;
function mapView() {
  const h = st.head; mapId ??= h?.place.m || 'satisfy'; if (mapId === 'world') return globeView();
  const all = allSeen(), at = h?.place, shown = mapPins(mapId), every = PLACES.filter((p) => p.m === mapId && !(p.w && p.m === 'satisfy') && !p.h);
  const found = st.places.filter((p, i, A) => A.findIndex((q) => K.norm(q.n) === K.norm(p.n)) === i && !PLACES.some((q) => K.norm(q.n) === K.norm(p.n))).map((p, i) => { const s = SECRETPLACES.find((q) => K.norm(q[0]) === K.norm(p.n)), by = s ? PLACES.find((q) => q.m === (p.map || 'satisfy') && [q.n, ...(q.k || [])].some((k) => k.length > 3 && `${s[1]} ${s[2]}`.includes(k))) || p.at : p.at; return by && by.m === mapId ? { n: p.n, m: mapId, x: Math.min(97, Math.max(3, by.x + [2.6, -2.4, 1.2, -3][i % 4])), y: Math.min(96, Math.max(4, by.y + [2.2, 2.6, -3, -1.6][i % 4])), i: by.i || [], inf: [['What it is', p.what], ['Found', p.how], s && ['There', s[5]], s && ['It gives', s[6]]].filter((x) => x && x[1]), sec: [], mine: true } : null; }).filter(Boolean);
  const pins = [...shown, ...found.map((p, i) => [p, `d${i}`])], sel = mapPin != null ? (String(mapPin)[0] === 'd' ? found[Number(String(mapPin).slice(1))] : PLACES[mapPin]) : at?.m === mapId ? at : null;
  const fog = all ? '' : `<svg class="og-fog" viewBox="0 0 100 75" preserveAspectRatio="none" aria-hidden="true"><defs><radialGradient id="og-hole"><stop offset=".35" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><mask id="og-mask"><rect width="100" height="75" fill="#fff"/>${pins.map(([p]) => `<circle cx="${p.x}" cy="${p.y * 0.75}" r="${st.visited?.has(p.n) || p === at || p.mine ? 11 : 6.5}" fill="url(#og-hole)"/>`).join('')}</mask></defs><rect width="100" height="75" fill="#120e0b" opacity=".93" mask="url(#og-mask)"/></svg>`;
  return `${mapTabs()}
    <div class="og-mapwrap"><div class="og-map" data-pan><div class="og-mapin"><img src="${pic('maps', mapId)}" alt="Map of ${MAPNAME[mapId]}" draggable="false">${fog}${pins.map(([p, i]) => pinHTML(p, i, at, sel, `style="left:${p.x}%;top:${p.y}%"`)).join('')}</div><div class="og-zoom"><button data-a="zin" aria-label="Closer">+</button><button data-a="zout" aria-label="Farther">−</button></div></div>
    <aside class="og-pinfo">${placeInfo(sel, at)}</aside></div>
    ${h?.me || !h ? '' : `<div class="og-give"><button data-a="fog">${S.fog ? 'Show the whole map' : 'Only what I know'}</button>${all ? '' : `<span class="og-none">${pins.filter(([p]) => !p.h).length} of ${every.length} places known here. The rest appears when you've been there or heard of it.</span>`}</div>`}
    ${addressBook()}<p class="og-none">${mapId === 'satisfy' ? 'Positions are our own drawing: the books name directions and neighbours, but no complete map was ever published.' : 'A simplified drawing of the real place. Story spots without an address stand where they fit best.'}</p>`;
}
/** The world outside the game: a globe that turns. */
function globeView() {
  const h = st.head, at = h?.place, all = allSeen(), L = mapPins('world'), sel = mapPin != null ? PLACES[mapPin] : at?.m === 'world' ? at : null, C = PLACES.filter((p) => p.c), open = all ? C.length : C.filter((p) => seenPlaces().has(p.n)).length;
  const seoul = '<button class="og-pin seen" data-lon="126.98" data-lat="37.56" data-a="mapto" data-id="seoul" aria-label="Seoul, open its map"><i></i><span>Seoul</span></button>';
  return `${mapTabs()}
    <div class="og-mapwrap"><div class="og-map og-globe" data-pan><canvas role="img" aria-label="The Earth. Drag to turn it."></canvas>${seoul}${L.map(([p, i]) => { const [lo, la] = LONLAT(p); return pinHTML(p, i, at, sel, `data-lon="${lo.toFixed(2)}" data-lat="${la.toFixed(2)}"`).replace('og-pin ', `og-pin ${p.c && !all && !seenPlaces().has(p.n) && p !== at ? 'dim ' : ''}`); }).join('')}<div class="og-zoom"><button data-a="zin" aria-label="Closer">+</button><button data-a="zout" aria-label="Farther">−</button></div></div>
    <aside class="og-pinfo">${placeInfo(sel, at)}</aside></div>
    ${h?.me || !h ? '' : `<div class="og-give"><button data-a="fog">${S.fog ? 'Show the whole world' : 'Only what I know'}</button>${all ? '' : `<span class="og-none">${open} of ${C.length} cities seen. Come closer to see the homes you know.</span>`}</div>`}
    ${addressBook()}<p class="og-none">The real Earth, drawn like the other maps. Homes the books don't place stand where they fit best.</p>`;
}
function startGlobe() {
  globe?.stop(); globe = null; const box = over.querySelector('.og-globe'); if (!box) return; const at = st.head?.place, all = allSeen(), s = all ? null : seenPlaces();
  const holes = all ? null : [[127.5, 36.8, 13], ...PLACES.filter((p) => p.m === 'world' && !p.w && (s.has(p.n) || p === at)).map((p) => [...LONLAT(p), st.visited?.has(p.n) || p === at ? 15 : 9])];
  globe = mountGlobe(box, { src: pic('maps', 'world'), fog: holes && fogField(holes), v: gv });
}
const lookTo = (p) => { if (p?.m === 'world') { const [lo, la] = LONLAT(p); gv.lon = lo; gv.lat = Math.max(-70, Math.min(70, la)); gv.k = Math.max(gv.k, p.h ? 3.4 : 1.6); } };
/** Where somebody lives in this arc, as far as the player knows it. */
function livesNow(p) {
  const n = st.head?.arc || 1, r = (LIVES[p.n] || []).find((x) => n >= x[0] && n <= x[1]); if (!r || (st.head?.me && st.head.me === p && !r)) return '';
  const q = PLACES.find((x) => x.n === r[2]), ok = allSeen() || (q && (seenPlaces().has(q.n) || q === st.head?.place));
  return ok ? `<h5>Lives now, outside the game</h5>${q ? `<div class="og-homes">${homeBtn(q)}</div>` : `<p>${esc(cap(r[2]))}</p>`}<p>${esc(cap(r[3]))}.</p>` : `<h5>Lives now, outside the game</h5><p class="og-none">You don't have the address. How one gets it: ${esc(r[4])}.</p>`;
}
/** Who made the picture, and whether it's from another arc. */
function credit(l, arc) {
  const by = l[5] ? ` by ${l[5].replace(/_\(.*?\)$/, '').replace(/_/g, ' ')}` : '';
  const t = l[4] === 2 ? `Look-alike art${by || ', artist unknown'}. Nobody has drawn this person yet.` : l[2] ? '' : [by && `Fan art${by}.`, l[1] < arc ? `Picture from arc ${l[1]}, the nearest there is.` : l[0] > arc ? `Picture from arc ${l[0]}, the nearest there is.` : ''].filter(Boolean).join(' ');
  return t ? `<p class="og-credit">${esc(t)}</p>` : '';
}
function person() {
  const p = CAST.find((c) => c.n === sheet); if (!p) return none('Nobody by that name.');
  const h = st.head, cur = lookAt != null && p.f[lookAt] ? p.f[lookAt] : K.chooseLook(p, h?.arc, h?.real), arc = h?.arc || 1;
  const when = (l) => (l[2] ? 'Outside the game' : l[0] === 1 && l[1] === 50 ? 'All arcs' : l[0] === l[1] ? `Arc ${l[0]}` : `Arcs ${l[0]} to ${l[1]}`);
  const later = (l) => !l[2] && l[0] > arc && !S.spoil;
  const E = K.eraLooks(p), now = K.lookIdx(p, arc), hid = (e) => e.from > arc && !S.spoil, span = (a, b) => (a === 1 && b === 50 ? 'All arcs' : a === b ? `Arc ${a}` : `Arcs ${a} to ${b}`);
  const eras = (E.length > 1 || E[0]?.body || p.rl) && !(p.t === 'W') ? `<h5>Looks by arc</h5><div class="og-eras">${E.map((e, i) => (hid(e) ? `<button class="og-era shut" data-a="spoil" title="A later look (spoiler)"><span class="og-fig">?</span><span><b>${span(e.from, e.to)}</b>Later. Tap to see it anyway.</span></button>`
    : `<div class="og-era ${i === now ? 'now' : ''}"><span class="og-fig">${e.pic ? `<img src="${pic('faces', e.pic[3])}" alt="${esc(p.n)}, ${span(e.from, e.to)}" loading="lazy">` : esc(p.n[0])}</span><span><b>${span(e.from, e.to)}${i === now ? ' · now' : ''}</b>${esc(cap(e.text))}${e.body ? `<i>${esc(cap(e.body))}</i>` : ''}</span></div>`)).join('')}${(p.rl || []).filter((r) => r[0] <= arc || S.spoil).map((r) => [r, p.f.filter((x) => x[2] && x[0] <= r[1] && x[1] >= r[0]).pop() || p.f.filter((x) => x[2])[0] || K.chooseLook(p, r[0], false)]).map(([r, f]) => `<div class="og-era"><span class="og-fig">${f ? `<img src="${pic('faces', f[3])}" alt="${esc(p.n)} outside the game" loading="lazy">` : esc(p.n[0])}</span><span><b>Outside the game · ${span(r[0], r[1])}</b>${esc(cap(r[2]))}</span></div>`).join('')}</div>${p.z ? `<p class="og-none">${esc(p.z)}</p>` : ''}` : '';
  const b = K.bondOf(st, p), kin = p.h && p.h[0], v = st.vows.find((x) => x.who === p);
  const bond = h?.me === p ? '' : `${v ? vowBox(v) : ''}${b ? `<h5>What they feel for you</h5><div class="og-two">${meters(b)}</div>` : ''}${kin === 'x' ? `<p class="og-none">◆ Friend meter only.</p>` : kin ? `<p class="og-none">${{ P: 'A game player: both meters, and none of the wedding rules for NPCs.', N: 'An NPC: a proposal is heard from ◆68, and the wedding rules hold.', '?': 'Neither player nor NPC, as far as anybody knows.' }[kin]}</p>` : ''}`;
  const heart = kin === 'x' ? `<details class="og-spoil"><summary>Why the heart stays shut (spoiler)</summary><p>${esc(cap(p.h[1]))}.</p></details>` : kin ? `<details class="og-spoil"><summary>How their heart works (spoiler)</summary>${[['Where it stands', 1], ['Warmed by', 2], ['Cooled by', 3], ['Around 40', 4], ['Around 70', 5], ["The way they'd say it", 6]].map(([t, i]) => `<p><b>${t}</b> ${esc(cap(p.h[i]))}</p>`).join('')}</details>` : '';
  return `<div class="og-person"><div class="og-pic">${cur ? `<img src="${pic('faces', cur[3])}" alt="${esc(p.n)}">` : face(p, p.n, 'huge')}${cur ? credit(cur, arc) : ''}${p.f.length > 1 ? `<div class="og-looks">${p.f.map((l, i) => (later(l) ? `<button data-a="spoil" title="A later look (spoiler)"><span class="og-face og-letter">?</span><small>later</small></button>` : `<button class="${l === cur ? 'on' : ''}" data-a="look" data-i="${i}">${face(p, p.n, '', l)}<small>${when(l)}</small></button>`)).join('')}</div>` : ''}</div>
    <div class="og-facts">${backTo ? `<button class="og-back" data-a="back">‹ Back</button>` : ''}<h2>${esc(p.n)}</h2><p>${esc(p.who)}</p>${p.g ? `<p><button class="og-link" data-a="guilds" data-v="house" data-n="${esc(p.g)}">🏰 ${esc(p.g)}</button></p>` : p.at ? `<p>📍 ${esc(p.at)}</p>` : ''}${livesNow(p)}${bond}${p.core ? `<p><i>${esc(p.core)}</i></p>` : ''}<h5>${p.t === 'O' || p.t === 'T' ? 'Wears' : 'Look now'}</h5><p>${esc(cap(K.lookText(p, arc)))}</p>${armed(p, arc)}${eras}${p.pt ? `<details class="og-fold" ${p.f.length ? '' : 'open'}><summary>Up close</summary>${p.pt.map(([a, b]) => `<p><b>${esc(a)}</b> ${esc(b)}</p>`).join('')}</details>` : ''}${p.sk ? `<h5>Can do</h5><p>${esc(p.sk)}</p>` : ''}${p.info ? `<h5>Habits</h5><p>${esc(p.info)}</p>` : ''}${p.lk ? `<h5>Likes and dislikes</h5><p>${esc(cap(p.lk[0]))}. Not: ${esc(p.lk[1])}.</p>` : ''}${p.tell ? `<h5>Tell</h5><p>${esc(p.tell)}</p>` : ''}${p.say?.[0] ? `<h5>Sounds like</h5>${p.say.map((s) => `<blockquote>${esc(s)}</blockquote>`).join('')}` : ''}<details class="og-spoil"><summary>${p.t === 'O' || p.t === 'T' || p.t === 'W' || p.lk ? 'Their secret (spoiler)' : 'What the books do with them (spoilers)'}</summary><p>${esc(p.more)}</p></details>${heart}<div class="og-give"><button class="og-main" data-a="say" data-x="${esc(`I turn to ${p.n}. `)}">Talk to them</button></div></div></div>`;
}
const armed = (p, arc) => { const g = K.gearNow(p, arc); return g ? `<h5>Carries now</h5><p>${esc(cap(g[2]))}.${g[3] ? `<br><small>${esc(cap(g[3]))}.</small>` : ''}</p>` : ''; };
const meets = (a) => { const n = st.head?.arc || 1; return !a || (n >= a[0] && n <= a[1]); };
function guildTree() {
  const g = st.head?.guild, own = new Set((g?.skills || []).map(K.norm)), p = g ? K.guildPoints(g) : 0, boss = /master|leader|founder/i.test(g?.rank || '');
  return `<header class="og-thead" style="--c:#6fd6c2"><div><h2>Guild skill tree</h2><p>${g ? `${esc(g.name)}. ${p ? `${p} point${p > 1 ? 's' : ''} open.` : 'No open point. Each guild level brings one.'} ${boss ? 'You choose; the members argue.' : 'The master chooses. You can bring it up at the table.'}` : 'One point per guild level. This is what a house can become.'}</p></div>${g ? `<div class="og-pts"><b>${p}</b><small>point${p === 1 ? '' : 's'}</small></div>` : ''}</header>
    <div class="og-branches og-gtree" style="--c:#6fd6c2">${GTREE.map(([b, L]) => `<div class="og-branch"><h4>${esc(b)}</h4>${L.map(([n, e]) => { const o = own.has(K.norm(n)), r = !o && g && p; return `<button class="og-node ${o ? 'open' : r ? 'ready' : 'poor'}" ${r ? `data-a="say" data-x="${esc(boss ? `As guild master I put our open guild point into ${n}. ` : `I suggest at the table that the guild should learn ${n}. `)}"` : 'data-a="noop"'}><span class="og-gem">${o ? '◈' : r ? '✚' : '🔒'}</span><b>${esc(n)}</b><small>${esc(e)}</small></button>`; }).join('')}</div>`).join('')}</div>
    <h5>Levels</h5><ol class="og-glv">${GLEVELS.map((x, i) => `<li class="${g && i < g.lv ? 'on' : ''}"><b>${i + 1}</b>${esc(x)}</li>`).join('')}</ol>`;
}
function guilds() {
  const mine = st.head?.guild?.who, tabs = [['list', 'All guilds'], ['tree', 'Guild skill tree']], q = K.norm(find);
  const top = `<div class="og-ttabs">${tabs.map(([k, n]) => `<button class="${gview === k || (k === 'list' && gview === 'house') ? 'on' : ''}" data-a="guilds" data-v="${k}">${n}</button>`).join('')}</div>`;
  if (gview === 'tree') return top + guildTree();
  if (gview === 'house') {
    const g = GUILDS.find((x) => x.n === gsel); if (!g) { gview = 'list'; return guilds(); }
    const n = st.head?.arc || 1, i = n <= 10 ? 0 : n <= 27 ? 1 : 2, row = (t, v) => (v ? `<h5>${t}</h5><p>${esc(cap(v))}</p>` : ''), ppl = CAST.filter((c) => c.g === g.n);
    return `${top}<div class="og-person og-house"><div class="og-pic">${crest(g, 'huge')}${ppl.length ? `<div class="og-looks">${ppl.map((c) => `<button data-a="who" data-n="${esc(c.n)}">${face(c, c.n, 'mid')}<small>${esc(c.n)}</small></button>`).join('')}</div>` : ''}</div><div class="og-facts"><h2>${esc(g.n)}</h2><p>${esc([cap(g.kind), g.home, g.size].filter(Boolean).join(' · '))}</p>
      ${row('Master', g.m)}${row('At the table', g.ppl)}${row('Look and creed', g.look)}${row('Way in', g.way)}${row('What members get', g.get)}${row('What it costs', g.cost)}${row('Who decides', g.who)}${row('Friends and rivals', g.riv)}${g.per[i] ? row('Busy with now', g.per[i]) : ''}
      ${g.sec ? `<details class="og-spoil"><summary>Secret (spoiler)</summary><p>${esc(g.sec)}</p></details>` : ''}<div class="og-give">${g === mine ? '' : `<button class="og-main" data-a="say" data-x="${esc(`I ask around about ${/guild|^the /i.test(g.n) ? g.n : `the guild ${g.n}`} and how to join. `)}">Ask to join</button>`}<button data-a="guilds" data-v="list">Back to the list</button></div></div></div>`;
  }
  const L = GUILDS.filter((g) => (q ? K.norm(`${g.n} ${g.kind} ${g.home} ${g.m} ${g.ppl}`).includes(q) : meets(g.a)));
  return `${top}<h2 class="og-h2">Guilds ${q ? 'found' : 'of these days'}</h2><input class="og-find" data-f placeholder="Search by name, trade or town" value="${esc(find)}" aria-label="Search guilds">
    <div class="og-glist">${L.map((g) => `<button data-a="guilds" data-v="house" data-n="${esc(g.n)}">${crest(g)}<span><b>${esc(g.n)}</b><small>${esc(cap(g.kind))}${g.home ? ` · ${esc(g.home)}` : ''}</small><small>${esc(g.size)}</small></span></button>`).join('') || none('No house by that word.')}</div><p class="og-none">Shown are the houses on the scene in the current arc: 48 made for this world and 12 from the novel. A guild of your own appears in the Guild tab.</p>`;
}
function people() {
  const q = K.norm(find), here = new Set((st.head?.cast || []).map((c) => c.who?.n)), a = st.head?.arc || 1;
  const KIND = { here: ['Close by', (c) => here.has(c.n) || (c.at && [...(st.head?.where || [])].some((w) => K.norm(w).includes(K.norm(c.at))))], main: ['Main cast', (c) => c.t === 'S'], cast: ['Wider cast', (c) => c.t === 'A' || c.t === 'B'], own: ['Originals', (c) => c.t === 'O' && meets(c.a)], town: ['Townspeople', (c) => c.t === 'T'], walk: ['Walk-ons', (c) => c.t === 'W'] };
  const L = CAST.filter((c) => (q ? K.norm(`${c.n} ${c.k.join(' ')} ${c.g || ''} ${c.at || ''}`).includes(q) : KIND[pshow][1](c)));
  return `<div class="og-ttabs">${Object.entries(KIND).map(([k, [n]]) => `<button class="${!q && k === pshow ? 'on' : ''}" data-a="people" data-v="${k}">${n}</button>`).join('')}</div><input class="og-find" data-f placeholder="Search by name, guild or town" value="${esc(find)}" aria-label="Search people">
    <div class="og-plist">${L.slice(0, 400).map((c) => `<button data-a="who" data-n="${esc(c.n)}">${face(c, c.n, 'tall')}<b>${esc(c.n)}</b><small>${esc(c.g || c.at || '')}</small></button>`).join('') || none(q ? 'Nobody by that name.' : 'Nobody we have a page for. Strangers get theirs from the story.')}</div>${pshow === 'cast' || pshow === 'main' ? `<p class="og-none">Names here may belong to people arc ${a} hasn't met yet.</p>` : ''}`;
}
function drawOver() {
  const el = over.querySelector('.og-in'), y = el.scrollTop;
  over.dataset.mode = mode; el.innerHTML = mode === 'tree' ? tree() : mode === 'map' ? mapView() : mode === 'guild' ? guilds() : mode === 'book' ? book() : mode === 'rank' ? ranking() : mode === 'cal' ? calendar() : mode === 'yours' ? yours() : mode === 'post' ? postPage() : mode === 'people' ? people() : person(); el.scrollTop = y;
  if (mode === 'map') { if (mapId === 'world') startGlobe(); else { globe?.stop(); globe = null; setZoom(); } } else if (globe) { globe.stop(); globe = null; }
}
function setZoom(focus) {
  if (globe) { globe.draw(); return; } const box = over.querySelector('.og-map'), inn = over.querySelector('.og-mapin'); if (!box || !inn) return;
  const w = box.clientWidth, H = box.clientHeight, base = Math.max(w, H / .75), W = base * zoom.k, T = W * .75;
  if (focus) { zoom.x = w / 2 - focus.x / 100 * W; zoom.y = H / 2 - focus.y / 100 * T; }
  zoom.x = Math.min(0, Math.max(w - W, zoom.x)); zoom.y = Math.min(0, Math.max(H - T, zoom.y));
  inn.style.cssText = `width:${W}px;height:${T}px;transform:translate(${zoom.x}px,${zoom.y}px)`; labels(inn);
}
/** Shows as many place names as fit without covering each other. */
function labels(inn) {
  const taken = [], pins = [...inn.querySelectorAll('.og-pin')].sort((a, b) => /here|sel/.test(b.className) - /here|sel/.test(a.className));
  for (const p of pins) { const W = inn.clientWidth || parseFloat(inn.style.width), x = parseFloat(p.style.left) / 100 * W, y = parseFloat(p.style.top) / 100 * W * .75, s = p.lastElementChild, w = (s.offsetWidth || 80) / 2 + 3; const r = [x - w, y - 7, x + w, y + 28]; const ok = !taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]); p.classList.toggle('named', ok); if (ok) taken.push(r); }
}
function zoomBy(f, cx, cy) {
  if (globe) { globe.zoom(f); return; } const box = over.querySelector('.og-map'); if (!box) return; const k = Math.min(4, Math.max(1, zoom.k * f)), r = k / zoom.k;
  cx ??= box.clientWidth / 2; cy ??= box.clientHeight / 2; zoom.x = cx - (cx - zoom.x) * r; zoom.y = cy - (cy - zoom.y) * r; zoom.k = k; setZoom();
}

// ------------------------------------------------------------------ faces under each header in the chat
function strips() {
  document.body.classList.toggle('og-brief', !!(S.brief && ours()));
  const chat = ctx()?.chat || [];
  const spots = ctx()?.lumi?.slots() || [...document.querySelectorAll('#chat .mes')].map((el) => { const box = el.querySelector('.mes_text'); return box && { i: Number(el.getAttribute('mesid')), node: el.querySelector('.og-strip'), put(n) { this.node?.remove(); if (n) box.before(n); } }; }).filter(Boolean);
  for (const at of spots) {
    const m = chat[at.i], old = at.node;
    const h = S.strip && m && !m.is_user && ours() ? K.readHeader(m.mes) : null, L = h?.cast.filter((c) => c.who).slice(0, 8) || [];
    if (!L.length) { if (old) at.put(null); continue; }
    const bn = new Map((K.readBonds(m.mes) || []).filter((b) => b.who).map((b) => [b.who.n, b]));
    const html = L.map((c) => { const l = K.chooseLook(c.who, h.arc, h.real); const n = K.shown(c.name, c.who); return `<button data-a="who" data-n="${esc(c.who.n)}" title="${esc(n)}">${face(c.who, n, 'mid', l)}${mini2(bn.get(c.who.n))}<small>${esc(n)}</small></button>`; }).join('');
    if (old) { if (old.dataset.h !== html) { old.innerHTML = html; old.dataset.h = html; } continue; }
    const d = document.createElement('div'); d.className = 'og-strip'; d.innerHTML = html; d.dataset.h = html; at.put(d);
  }
}

// ------------------------------------------------------------------ actions
const ACT = {
  quest: (d) => { qOpen = qOpen === d.n ? '' : d.n; draw(); }, tab: (d) => { S.tab = d.t; keep(); if (card.classList.contains('phone')) toTabs = true; }, fold: () => { S.fold = !S.fold; keep(); }, settings: () => { S.tab = S.tab === 'settings' ? 'scene' : 'settings'; S.fold = false; keep(); },
  close: () => { show(false); }, open: () => { show(true); }, pic: () => { picAt++; around(); },
  tree: (d) => { if (d.id && d.id !== treeId) { treeId = d.id; node = null; } openOver('tree'); }, node: (d) => { node = node === d.n ? null : d.n; },
  unlock: (d) => { if (K.unlock(B, st.head, treeId, d.n)) { saveBuild(); tell(); } }, relearn: (d) => { if (K.relearn(B, st.head, treeId, d.n)) { alone(); saveBuild(); tell(); } },
  add: (d) => { K.addStat(B, st.head, d.k, Number(d.c) || 1); saveBuild(); tell(); },
  sub: (d) => { K.subStat(B, d.k); saveBuild(); tell(); }, lean: (d) => { K.setWay(B, d.v); saveBuild(); }, pen: () => { pen = !pen; },
  untake: () => { alone(); K.takeBack(B); saveBuild(); tell(); },
  use: (d) => { type(`I use ${d.n}. `); closeOver(); }, say: (d) => { type(d.x); closeOver(); },
  map: () => { mapId = st.head?.place.m || 'satisfy'; mapPin = null; zoom.k = 1.8; lookTo(st.head?.place); openOver('map'); setZoom(st.head?.place || { x: 40, y: 30 }); }, home: (d) => { const i = PLACES.findIndex((p) => p.n === d.n); if (i < 0) return; mapId = PLACES[i].m; mapPin = i; zoom.k = 2; lookTo(PLACES[i]); if (mode === 'map') { drawOver(); if (mapId !== 'world') setZoom(PLACES[i]); } else { openOver('map'); setZoom(PLACES[i]); } }, homesall: () => { homesAll = true; }, mapto: (d) => { mapId = d.id; mapPin = null; zoom.k = 1; zoom.x = zoom.y = 0; }, pin: (d) => { mapPin = /^d/.test(d.i) ? d.i : Number(d.i); }, zin: () => zoomBy(1.4), zout: () => zoomBy(1 / 1.4),
  who: (d) => { sheet = d.n; lookAt = null; openOver('person'); over.querySelector('.og-in').scrollTop = 0; }, look: (d) => { lookAt = Number(d.i); }, spoil: () => { S.spoil = true; keep(); }, x: closeOver,
  guilds: (d) => { gview = d.v || 'list'; if (d.n) gsel = d.n; if (gview === 'list') find = ''; const y = over.querySelector('.og-in'); openOver('guild'); y.scrollTop = 0; }, people: (d) => { if (d.v) pshow = d.v; find = ''; openOver('people'); },
  back: () => { const b = backTo; backTo = null; openOver(b || 'people'); }, noop: () => {},
  canon: () => { if (st.head) { K.canonLoadout(B, st.head); saveBuild(); tell(); } },
  redo: () => { alone(); for (const id of B.classes) for (const n of [...(B.skills[id] || [])]) K.relearn(B, st.head, id, n); saveBuild(); tell(); },
  fresh: () => { const { on, way } = B.auto; B = K.newBuild(); Object.assign(B.auto, { on, way }); refresh(); },
  addclass: () => { const id = card.querySelector('.og-pick')?.value; if (id && !B.classes.includes(id)) { B.gone = B.gone.filter((x) => x !== id); B.classes.push(id); B.byHand.push(id); B.skills[id] ??= []; saveBuild(); tell(); } },
  drop: (d) => { K.dropClass(B, d.id); if (!B.gone.includes(d.id)) B.gone.push(d.id); saveBuild(); tell(); },
};
Object.assign(ACT, {
  book: (d) => { if (d.v) { S.book = d.v; keep(); if (mode === 'book') bookAt = null; } if (d.n != null) bookAt = bookAt === d.n ? null : d.n; if (mode !== 'book') { find = ''; openOver('book'); over.querySelector('.og-in').scrollTop = 0; } },
  rank: () => openOver('rank'), cal: () => openOver('cal'), post: () => openOver('post'), yours: (d) => { if (d.v) ytab = d.v; else if (st.head?.holdings?.length) ytab = st.head.holdings[0].k; openOver('yours'); },
  dial: (d) => { if (W.choose(st.head, W.world(B), d.k, d.v)) { delete S.meet; keep(); saveBuild(); refresh(); } }, sounds: () => { S.sbox = !S.sbox; if (S.fold) { S.fold = false; S.sbox = true; } keep(); }, mute: () => { S.sound = !S.sound; if (S.sound && !S.mus && !S.fx && !S.amb) S.mus = S.fx = S.amb = true; keep(); Sound.set(mixed()); if (S.sound) Sound.wake(); },
  skip: () => Music.skip(), prev: () => Music.back(), pause: () => { Sound.wake(); Music.pause(); }, radio: () => { S.radio = !Music.state().radio; keep(); Sound.wake(); Music.setRadio(S.radio); }, tune: (d) => { if (!S.sound || !S.mus) { if (!S.sound) { S.fx = S.amb = false; } S.sound = S.mus = true; keep(); Sound.set(mixed()); Sound.wake(); } S.radio = false; keep(); Music.play(d.id); }, auto: () => Music.play(null), dock: () => { S.geo = {}; keep(); }, fog: () => { S.fog = !S.fog; keep(); },
  plug: () => { if (narrow()) show(true); plugIn(true); }, unplug: () => { Setup.undo(ctx(), undoNote); undoNote = null; look(); },
  pub: (d) => { const w = W.world(B); w.pub = d.v === '1'; W.anonNo(w, chatId()); w.now = null; saveBuild(); refresh(); },
  sharpen: (d) => { if (K.sharpen(B, st.head, d.n)) { saveBuild(); tell(); } },
});
const QUIET = new Set(['zin', 'zout', 'x', 'use', 'say', 'plug', 'dial']);
function onClick(e) {
  const b = e.target.closest?.('[data-a]'); if (!b || b.disabled || b.dataset.a === 'noop') return;
  if (moved) { moved = false; return; }
  e.preventDefault(); e.stopPropagation(); ACT[b.dataset.a]?.(b.dataset); if (!QUIET.has(b.dataset.a)) draw();
}

// ------------------------------------------------------------------ moving things
let moved = false;
/** A phone and a wide screen each remember where the panel was put and how big it was pulled. */
const screenKind = () => (innerWidth < 640 ? 'phone' : 'wide'), within = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v)), SMALL = [236, 150];
let frame = null;
function place() { settle(); frame ??= makeFrame(dragCard, gripKeys); frame.around(card.hidden || S.fold ? null : card); }
function settle() {
  const m = screenKind(), g = S.geo?.[m], z = card.style; card.classList.toggle('phone', m === 'phone'); card.classList.toggle('free', !!g);
  if (!g) {                                                                                                                     // not moved yet: beside the chat, never on its send button
    for (const k of ['left', 'top', 'right', 'bottom', 'width', 'height', 'maxHeight']) z[k] = ''; z.setProperty('--s', S.size);
    const chat = m === 'wide' && !S.fold ? document.querySelector('#sheld')?.getBoundingClientRect() : null, room = chat?.width ? innerWidth - chat.right - 14 : 0;
    if (room >= SMALL[0] && room < 348 * S.size + 10) { z.right = '8px'; z.width = `${Math.floor(room)}px`; z.setProperty('--s', (S.size * Math.max(0.8, Math.min(1, room / 348 / S.size) ** 0.7)).toFixed(3)); }
    return;
  }
  const w = within(g.w || 348 * S.size, SMALL[0], innerWidth - 4), h = g.h ? within(g.h, SMALL[1], innerHeight - 4) : 0, k = w / 348;
  z.setProperty('--s', (S.size * (k < 1 ? Math.max(0.8, k ** 0.7) : Math.min(1.4, k ** 0.45))).toFixed(3));                     // the words follow the panel, gently
  z.right = z.bottom = 'auto'; z.width = S.fold ? '' : `${w}px`; z.height = h && !S.fold ? `${h}px` : ''; z.maxHeight = S.fold ? '' : h ? 'none' : `${innerHeight - 8}px`;
  const r = S.fold ? card.getBoundingClientRect() : null, W1 = r ? r.width : w, H1 = r ? r.height : h || SMALL[1]; z.left = `${within(g.x, 0, innerWidth - W1)}px`; const y = within(g.y, 0, innerHeight - H1); z.top = `${y}px`; if (!S.fold && !h) z.maxHeight = `${Math.max(SMALL[1], innerHeight - y - 8)}px`;      // the lower corners stay within reach
}
let tapAt = 0;
function dragCard(e) {
  const grip = e.target.closest('[data-grip]'), bar = e.target.closest('[data-drag]'); if ((!grip && !bar) || e.target.closest('button') || e.button > 0) return;
  const m = screenKind(), r = card.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, s = grip?.dataset.grip || ''; let on = false;
  const mv = (v) => {
    if (v.pointerId !== e.pointerId) return; const dx = v.clientX - x0, dy = v.clientY - y0; if (!on && Math.hypot(dx, dy) < 4) return; on = true; card.classList.add('moving'); const old = S.geo?.[m] || {};
    let g = { x: r.left + dx, y: r.top + dy, w: S.fold ? old.w : r.width, h: S.fold ? old.h : old.h || (m === 'phone' ? r.height : 0) };
    if (s) {
      const w = within(s.includes('w') ? r.width - dx : r.width + dx, SMALL[0], s.includes('w') ? r.right : innerWidth - r.left), h = within(s.includes('n') ? r.height - dy : r.height + dy, SMALL[1], s.includes('n') ? r.bottom : innerHeight - r.top);
      g = { w, h, x: s.includes('w') ? r.right - w : r.left, y: s.includes('n') ? r.bottom - h : r.top };
    }
    S.geo = { ...S.geo, [m]: g }; place();
  };
  const up = (v) => {
    if (v.pointerId !== e.pointerId) return; for (const [k, f] of [['pointermove', mv], ['pointerup', up], ['pointercancel', up]]) removeEventListener(k, f); card.classList.remove('moving');
    if (on) { tapAt = 0; keep(); return; } const t = Date.now(); if (t - tapAt < 380) { tapAt = 0; S.geo = { ...S.geo }; delete S.geo[m]; keep(); place(); } else tapAt = t;      // a double tap on the bar puts it back
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); e.preventDefault();
}
function gripKeys(e) {
  if (!e.target.closest?.('[data-grip]')) return; const d = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key]; if (!d) return; e.preventDefault();
  const m = screenKind(), r = card.getBoundingClientRect(), g = S.geo?.[m] || {}; S.geo = { ...S.geo, [m]: { x: g.x ?? r.left, y: g.y ?? r.top, w: within(r.width + d[0], SMALL[0], innerWidth - r.left), h: within(r.height + d[1], SMALL[1], innerHeight - r.top) } }; keep(); place();
}
const fingers = new Map();
function panDown(e) {
  if (!e.target.closest('[data-pan]') || e.target.closest('.og-zoom')) return; moved = false; fingers.set(e.pointerId, [e.clientX, e.clientY]);
}
function panMove(e) {
  const f = fingers.get(e.pointerId); if (!f) return; const other = [...fingers].find(([i]) => i !== e.pointerId)?.[1];
  const dx = e.clientX - f[0], dy = e.clientY - f[1]; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true;
  if (other) { const a = Math.hypot(f[0] - other[0], f[1] - other[1]) || 1, b = Math.hypot(e.clientX - other[0], e.clientY - other[1]); const r = over.querySelector('.og-map').getBoundingClientRect(); zoomBy(b / a, (e.clientX + other[0]) / 2 - r.left, (e.clientY + other[1]) / 2 - r.top); } else if (globe) globe.turn(dx, dy); else { zoom.x += dx; zoom.y += dy; setZoom(); }
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
}
const panUp = (e) => { if (fingers.delete(e.pointerId) && globe && moved && !fingers.size) globe.fling(); if (moved || !fingers.size) setTimeout(() => { moved = false; }, 0); };

// ------------------------------------------------------------------ start
function build() {
  card = document.createElement('div'); card.id = 'og-card'; card.hidden = true; card.setAttribute('role', 'complementary'); card.setAttribute('aria-label', 'Overgeared Companion');
  over = document.createElement('div'); over.id = 'og-over'; over.hidden = true; over.setAttribute('role', 'dialog'); over.setAttribute('aria-label', 'Overgeared window'); over.innerHTML = '<div class="og-win"><div class="og-wbar" title="Drag to move, double-click to put it back"></div><button class="og-x" data-a="x" aria-label="Close">×</button><div class="og-in"></div></div>';
  bubble = document.createElement('button'); bubble.id = 'og-bubble'; bubble.hidden = true; bubble.dataset.a = 'open'; bubble.title = 'Overgeared Companion'; bubble.textContent = '⚒'; bubble.setAttribute('aria-label', 'Open the Overgeared Companion');
  document.body.append(card, over, bubble);
  overWin = makeWindow({ host: over, el: () => over.querySelector('.og-win'), drag: '.og-wbar, .og-thead', min: [380, 280], off: () => innerWidth <= 760, get: () => S.big || null, set: (g, done) => { S.big = g; if (done) keep(); }, changed: () => { if (mode === 'map') setZoom(); } });
  addEventListener('resize', () => { if (!over.hidden) overWin.place(); });
  for (const el of [card, over, bubble]) el.addEventListener('click', onClick);
  const talk = ctx()?.lumi ? { addEventListener: (...a) => ctx().lumi.onDocument(...a) } : document.querySelector('#chat');
  talk?.addEventListener('click', onQuest, true);
  talk?.addEventListener('click', (e) => { if (e.target.closest?.('.og-strip')) onClick(e); }, true);
  talk?.addEventListener('click', (e) => { const w = e.target.closest?.('[data-og="world"]'); if (w && document.body.classList.contains('og-brief') && !String(getSelection?.() || '')) w.closest('.mes')?.classList.toggle('og-long'); });
  card.addEventListener('pointerdown', dragCard); card.addEventListener('toggle', (e) => { if (e.target.dataset?.k === 'past') pastOpen = e.target.open; if (e.target.dataset?.k === 'tunes') { S.tunes = e.target.open; keep(); } }, true);
  card.addEventListener('change', (e) => { if ('mine' in e.target.dataset) { mine(e.target.checked); return; } if (e.target.dataset.fix) { if (K.setSheet(B, st.head, e.target.dataset.fix, e.target.value)) { saveBuild(); tell(); } draw(); return; } if ('seek' in e.target.dataset) { pulling = false; Music.seek(Number(e.target.value)); return; } const k = e.target.dataset.s; if (k) { S[k] = e.target.checked; keep(); if (['mus', 'fx', 'amb'].includes(k)) { if (e.target.checked && !S.sound) { for (const z of ['mus', 'fx', 'amb']) S[z] = z === k; S.sound = true; keep(); } Sound.set(mixed()); Sound.wake(); } tell(); around(); draw(); } });
  card.addEventListener('input', (e) => { const r = e.target.dataset.r; if ('seek' in e.target.dataset) { pulling = true; e.target.parentNode.querySelector('[data-at]').textContent = clock(Number(e.target.value)); return; } if (r) { S[r] = Number(e.target.value); keep(); if (r[0] === 'v') Sound.set(mixed()); else place(); } });
  over.addEventListener('input', (e) => { if (!('f' in e.target.dataset)) return; find = e.target.value; const at = e.target.selectionStart; drawOver(); const n = over.querySelector('.og-find'); n?.focus(); n?.setSelectionRange(at, at); });
  over.addEventListener('pointerdown', (e) => { if (e.target === over) { closeOver(); return; } panDown(e); }); addEventListener('pointermove', panMove); addEventListener('pointerup', panUp); addEventListener('pointercancel', panUp);
  over.addEventListener('wheel', (e) => { const m = e.target.closest?.('.og-map'); if (!m) return; e.preventDefault(); const r = m.getBoundingClientRect(); zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !over.hidden) { closeOver(); e.stopPropagation(); } }, true); addEventListener('resize', () => { if (ours() && card.hidden === shown()) draw(); else place(); if (mode === 'map') setZoom(); });
  if (ctx()?.lumi) { ctx().lumi.menu('Open or close the panel', () => { show(!shown()); draw(); }); return; }
  const menu = document.querySelector('#extensionsMenu');
  if (menu) { const i = document.createElement('div'); i.className = 'list-group-item flex-container flexGap5 interactable'; i.tabIndex = 0; i.innerHTML = '<div class="fa-solid fa-hammer extensionsMenuExtensionButton"></div>Overgeared Companion'; i.addEventListener('click', () => { show(!shown()); draw(); }); menu.append(i); }
}
let timer; const soon = (ms = 60) => { clearTimeout(timer); timer = setTimeout(refresh, ms); };
function start() {
  const c = ctx(); if (!c?.eventSource) { setTimeout(start, 300); return; }
  build(); Stage.build(); Sound.set(mixed()); if (S.radio) Music.setRadio(true); for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, () => Sound.wake(), { capture: true, passive: true }); loadBuild(); look(); refresh();
  const T = c.eventTypes || c.event_types || {}, on = (n, f) => T[n] && c.eventSource.on(T[n], f);
  on('CHAT_CHANGED', () => { st = { head: null }; wd = null; turnSeen = null; loaded = null; undoNote = null; mapPin = null; bookAt = null; news = []; picAt = 0; node = null; treeId = null; closeOver(); pen = false; loadBuild(); Stage.clear(); look(); soon(20); for (const ms of [2500, 9000]) setTimeout(() => { selfPlug(); look(); draw(); }, ms); });
  for (const n of ['CHARACTER_MESSAGE_RENDERED', 'MESSAGE_UPDATED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MORE_MESSAGES_LOADED', 'GENERATION_ENDED', 'USER_MESSAGE_RENDERED']) on(n, () => soon());
  on('GENERATION_STARTED', (type, opt, dry) => { clearTimeout(timer); deciding = !dry && type !== 'quiet' && type !== 'impersonate'; refresh(); deciding = false; });                       // the note must be fresh before the prompt is built
  on('MESSAGE_SENT', () => { clearTimeout(timer); refresh(); });
  let over2 = false; on('WORLDINFO_SCAN_DONE', (a) => { if (a?.state?.loopCount === 1) over2 = false; if (a?.budget?.overflowed) over2 = true; });
  on('WORLD_INFO_ACTIVATED', (L) => {                                                                                       // did everybody in the scene come whole?
    if (!ours() || !st.head) return; const r = Setup.readActivated(L), n = B.w?.now, want = [...new Set([...st.head.cast.map((c) => c.who?.n), n?.m?.n && K.whoIs(n.m.n)?.n, ...(n?.at?.in || []).map((p) => K.whoIs(p.n)?.n), n?.mail && K.whoIs(n.mail.n)?.n].filter(Boolean))];
    loaded = { pages: r.pages, tokens: r.tokens, whole: want.filter((x) => r.people.has(x)), missing: want.filter((x) => !r.people.has(x)), over: over2 }; if (S.tab === 'settings') draw();
  });
  for (const n of ['SETTINGS_UPDATED', 'CHATCOMPLETION_MODEL_CHANGED', 'OAI_PRESET_CHANGED_AFTER', 'MAIN_API_CHANGED']) on(n, () => { const a = holds.length; look(); if (holds.length !== a || S.tab === 'settings') draw(); });
  for (const ms of [2500, 9000]) setTimeout(() => { selfPlug(); look(); draw(); }, ms);
}
start();
