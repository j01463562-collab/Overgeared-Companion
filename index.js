// Overgeared Companion for SillyTavern.
// Reads the WORLD STATE header of the Overgeared Living World card, draws a game HUD from it and keeps your skill trees and stats.
// It never calls a model by itself. It adds short notes to the prompt (your build, the calendar, who's here, who writes) that you can switch off.
import { CLASSES, CAST, PLACES, ARCS, GUILDS, GTREE, GLEVELS, LIVES } from './data.js';
import { mountGlobe, fogField, mountFlatFog } from './globe.js';
import { crestSvg } from './crest.js';
import * as K from './core.js';
import * as W from './world.js';
import * as Stage from './stage.js';
import { makeFrame, makeWindow } from './win.js';
import * as Q from './quests.js';
import * as Life from './life.js';
import * as Story from './story.js';
import * as Phone from './phone.js';
import * as Name from './name.js';
import * as Achievements from './achievements.js';
import * as Sound from './sound.js';
import * as Music from './music.js';
import { TRACKS } from './music-data.js';
import * as Setup from './setup.js';
import { EVENTS, ERAS, MONSTERS, SPELLS, TRADES, DUNGEONS, SHOPS, TOWNS, ACHIEVE, SETS, SCENES, SCENEART, MOUNTS, HOMES, RAIDS, PEOPLES, SECRETPLACES, FEASTS, ARENAS, ROAM } from './world-data.js';

const HERE = new URL('.', import.meta.url).href;
const asset = (rel) => { const u = ctx()?.lumi?.url?.(rel); return u || `${HERE}${rel}`; };
const pic = (kind, f) => asset(`images/${kind}/${f}.webp`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const ctx = () => globalThis.SillyTavern?.getContext?.();
const MAPNAME = { satisfy: 'Satisfy', korea: 'Korea', seoul: 'Seoul', world: 'The world' };
const RC = { normal: '#b9c0cc', rare: '#5aa9e6', epic: '#b98cff', unique: '#ffd166', legendary: '#ff9d3c', myth: '#ff6b8b' };

// ------------------------------------------------------------------ settings (this browser) and build (this chat)
const KEY = 'og_companion', DEF = { open: true, small: null, fold: false, tab: 'scene', hud: true, fate: true, strip: true, size: 1, spoil: false, clock: true, lines: true, titles: true, story: true, achieve: true, book: 'monsters', bg: true, sky: true, cards: true, sound: true, mus: true, fx: true, amb: true, vmus: 0.5, vfx: 0.35, vamb: 0.3, geo: {}, fog: true, mapPerf: null, brief: true, auto: true, qfold: true };
let S = { ...DEF }; try { S = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* first run */ }
if ('vol' in S) { S.vfx = S.vamb = S.vol; delete S.vol; } if (S.pos && !S.geo?.wide) S.geo = { ...S.geo, wide: { x: S.pos[0], y: S.pos[1] } }; delete S.pos;                       // from version 5.0
if (S.big?.w) S.big = { x: S.big.x, y: S.big.y };                       // up to 5.10 one size was kept for every page
const base = () => (S.meet && S.meet !== 'normal' ? { people: { off: 'off', rare: 'low', lively: 'high' }[S.meet] || 'medium' } : {});   // a choice made in version 4 still counts
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* blocked */ } };
let wd = null, bookAt = null, bookFilter = 'all', bookBack = false, bookResetDetail = false, bookPic = null, bagFilter = 'all', skTab = 'all', skPage = 1, skOpen = null, skSel = null, skBack = false, setTab = 'world', st = { head: null }, B = K.newBuild(), F = null, card, over, bubble, news = [], sheet = null, treeId = null, node = null, mapId = null, mapPin = null, picAt = 0, lookAt = null, drawn = '', gsel = null, gview = 'house', find = '', pshow = 'here', pback = false, pResetDetail = false, backTo = null, ytab = 'home', undoNote = null, turnSeen = null, known = null, sky = null;
const newsOpen = new Set();
const chatId = () => { const c = ctx(); return String(c?.getCurrentChatId?.() ?? c?.chatId ?? ''); };
const ours = () => { const c = ctx(); if (!c) return false; return /overgeared|\bsatisfy\b/i.test(`${c.name2 || ''} ${c.characters?.[c.characterId]?.name || ''}`) || !!(st.head && st.head.arc); };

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
  const told = K.openChat(c.chat);                                      // without the hidden plans; only the quest list reads those
  st = K.readChat(told); if (S.titles) K.keepDivine(st);
  wd = W.readWorld(told); ql = Q.questLog(c.chat || []); lf = Life.readLife(told); nm = Name.readName(told, lf);
  if (st.head) { for (const n of K.sync(B, st)) { news.push(n); toast(n); } K.noteRanks(B, wd.skill); if (K.ownWord(B, st.head)) toast(['own', [B.auto.on ? 'Your points are placed for you again' : 'You place your points yourself now', 'The switch is under Stats.']]); const put = ours() && S.hud && !/companion off/i.test(st.head.modes) && K.spendAll(B, st.head); if (put) toast(['placed', K.placedText(B, put)]); }
  const w = W.world(B), seed = `${chatId()}|${wd.turns}`, last = (c.chat || []).filter((m) => !m.is_system).pop();
  const curRank = st.head && !(st.head.real && wd.lastIn == null && !(st.head.classes || []).length) ? W.myRank(st, wd, w) : null;
  ac = Achievements.readAchievements(told, st, wd, lf, nm, w, curRank);
  if (S.achieve && st.head) Achievements.mergeAchievementTitles(st, ac);
  if (ours() && last?.is_user) {
    const ask = K.readAsk(last.mes), askM = K.readAskModes(last.mes), k = `${wd.turns}|${JSON.stringify(ask)}|${JSON.stringify(askM)}`;
    if ((Object.keys(ask).length || Object.keys(askM.modes).length || askM.clear) && w.asked !== k) {
      w.asked = k;
      if (askM.clear) { W.clearModes(st.head, w); for (const [q, v] of Object.entries(K.SETDEF)) W.choose(st.head, w, q, v); }
      for (const [q, v] of Object.entries(ask)) W.choose(st.head, w, q, v);
      for (const [q, v] of Object.entries(askM.modes)) W.chooseMode(st.head, w, q, v);
      if (!st.head) saveBuild();
    }
  }   // typed settings and modes count at once, whatever the model does with them
  W.world(B).rec = S.story;
  if (st.head && ours() && (deciding || last?.is_user)) W.decide(seed, st, wd, w, { base: base(), chat: chatId(), text: (c.chat || []).filter((m) => m.is_user).pop()?.mes || '', clock: S.clock, drift: lf?.drift || 0, more: () => { const text = (c.chat || []).filter((m) => m.is_user).pop()?.mes || '', p = lf && S.clock ? Phone.phoneTurn(st, wd, w, { text, drift: lf.drift, bills: Life.billsOf(lf) }) : null, n = Name.nameTurn(nm, wd, w, { drift: lf?.drift || 0, quiet: !!p }); return { scan: [p?.scan, n.scan].filter(Boolean).join('\n'), note: [p?.note, n.note].filter(Boolean).join('\n'), busy: !!p || n.busy, day: p?.d }; } });
  if (st.head) { questNews(); lifeNews(); achNews(); saveBuild(); }
  F = K.fate(`${chatId()}|${(c.chat || []).filter((m) => m.is_user).length}`, B);
  so = S.story && ours() && st.head && !/companion off/i.test(st.head.modes) ? Story.readStory(c.chat, st, wd, worldDay()) : null;
  known = null; tell(); around(); draw(); news5(c); record(c);
}
/** The Satisfy Record: puts the lines that are due under the newest reply, once it's finished, and leaves everything else in it alone. */
let so = null, writing = false, seenRec = { k: '', t: '' };
async function put(c, i, text) {
  if (c.ogEdit) return c.ogEdit(i, text);
  const m = c.chat[i]; m.mes = text; if (Array.isArray(m.swipes) && m.swipes[m.swipe_id ?? 0] != null) m.swipes[m.swipe_id ?? 0] = text; if (m.extra?.display_text != null) delete m.extra.display_text; c.updateMessageBlock?.(i, m); return true;
}
let atIt = false;
async function record(c) {
  if (atIt) return; atIt = true; try { await writeRecord(c); } catch (e) { console.warn('[Overgeared Companion]', e); } finally { atIt = false; }
}
async function writeRecord(c) {
  if (!so || so.at < 0 || writing || deciding || (c.streamingProcessor && !c.streamingProcessor.isFinished && c.isGenerating?.())) return;
  const i = so.at, m = c.chat[i], w = W.world(B), k = `${chatId()}|${i}|${m.swipe_id ?? 0}`, had = m.mes;
  if (seenRec.k === k && seenRec.t !== had && (edited || Story.withoutRecords(seenRec.t) === Story.withoutRecords(had))) { Story.struck(seenRec.t, had, w); saveBuild(); } edited = false; seenRec = { k, t: had };
  for (let j = i - 1, n = 0; j > 0 && n < 24; j--, n++) { const x = c.chat[j]; if (!x || x.is_user || x.is_system || !Story.veiled(x.mes)) continue; if (await put(c, j, Story.unveil(x.mes))) await kept(c, j); }      // an exchange old: written out plainly now
  const text = Story.compose(had, so, w); if (text === had) return;
  const was = new Set(Story.readRecords(had).map((r) => r.t)), fresh = Story.readRecords(text).filter((r) => !was.has(r.t));
  if (!(await put(c, i, text))) return;
  seenRec = { k, t: text }; for (const r of fresh.slice(0, 2)) toast(['own', [`◆ ${r.t}`, r.x]]); await kept(c, i);
}
async function kept(c, i) { if (c.ogEdit) return; await c.saveChat?.(); const T = c.eventTypes || c.event_types || {}; if (T.MESSAGE_UPDATED) c.eventSource?.emit?.(T.MESSAGE_UPDATED, i); }
let edited = false;
/** What has changed in the quest list since the last look: a line in the corner, and nothing at all when an old chat is opened. */
let lf = null, nm = null, ac = null, pastOpen = false, ql = { open: [], offered: [], past: [], clock: null }, qOpen = '';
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
/** Newly earned achievements: one gold toast and chime each, never re-firing when opening an old chat. */
function achNews() {
  if (!ac || !S.achieve) return;
  const now = ac.all.map((a) => a.key), was = B.achSeen;
  B.achSeen = now;
  if (!was || !ours()) return;
  const fresh = ac.all.filter((a) => !was.includes(a.key));
  if (!fresh.length) return;
  for (const a of fresh) (B.achAt ??= {})[a.key] = wd?.turns ?? 0;
  for (const a of fresh.slice(0, 3)) toast(['own', [`🏅 Achievement: ${a.name}`, a.reward || a.how || 'Earned in Satisfy.']]);
  Sound.cue('skill');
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
  c.setExtensionPrompt(`${KEY}_meet`, ours() ? (st.head ? (live ? now.scan : [W.setPrompt(st.head, W.world(B), base()), W.meetPrompt(null)].filter(Boolean).join('\n')) : W.setPrompt(null, W.world(B), base())) : '', 1, 1, true, 0);   // scanned by the lorebook: the name brings that person's whole record
  c.setExtensionPrompt(`${KEY}_quests`, on ? Q.questPrompt(ql, (c.chat || []).filter((m) => !m.is_system)) : '', 1, 1, false, 0);   // terms and time of the running quests
  const awake = ours() && st.head && !/companion off/i.test(st.head.modes);
  c.setExtensionPrompt(`${KEY}_lines`, awake && S.lines ? Q.planPrompt(ql) : '', 1, 1, false, 0);   // the hidden plan of each running quest
  c.setExtensionPrompt(`${KEY}_story`, awake && so ? Story.recordPrompt(so, c.chat, st, W.world(B), wd?.turns) : '', 1, 1, false, 0);   // the record of the great story: whose lines these are, and old ones that matter again
  c.setExtensionPrompt(`${KEY}_titles`, awake && S.titles ? K.titlePrompt(K.titlesOf(st, B), st.head) : '', 1, 1, false, 0);   // the worn title and what it does; the rest stay in the table
  c.setExtensionPrompt(`${KEY}_ach`, awake && S.achieve ? Achievements.earnedPrompt(ac, B, wd?.turns) : '', 1, 1, false, 0);   // only on the turns after something was earned, until its window stands in the chat
  c.setExtensionPrompt(`${KEY}_life`, on ? Life.lifePrompt(lf) : '', 1, 1, true, 0);   // rent, shift, dates, the body; scanned, so that the rules for them come along
  c.setExtensionPrompt(`${KEY}_head`, ours() ? K.headPrompt(st) : '', 1, 1, true, 0);   // a reply without its header: the old one steps in, scanned like the header itself

  c.setExtensionPrompt(KEY, on ? K.hudPrompt(B, st.head, S.fate ? F : null, st, W.bloodLine(st.head) + W.raidLine(st.head, `${chatId()}|${wd?.turns}`)) : '', 1, 1, false, 0);   // in chat, one message up, as system
}
// ------------------------------------------------------------------ what's around you: the place behind the chat, the sky, the sounds
const SKYICON = { clear: '☀️', cloud: '☁️', rain: '🌧', storm: '⛈', snow: '🌨', blizzard: '❄️', fog: '🌫', wind: '🌬', heat: '🔆', sand: '🏜', ash: '🌋', embers: '🔥', dusk: '🌆', petals: '🌸', leaves: '🍂' };
function skyNow() {
  const h = st.head; if (!h) return null; const s = W.weather(chatId(), h, W.today(h)); if (!s) return null;
  const told = W.skyOf(K.openText((ctx()?.chat || []).filter((m) => !m.is_user && !m.is_system).pop()?.mes)); if (told && told !== s.k && W.SKYTEXT[told]) { s.k = told; s.t = W.SKYTEXT[told]; } return s;
}
const seedOf = (s) => { let n = 7; for (const c of String(s)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n; };
/** The scene as the soundtrack needs it: who stands against you, how far a boss is gone, where you are, what kind of moment it is. */
function musicOf(h, o) {
  const c = ctx(), L = (c?.chat || []).filter((m) => !m.is_system), i = L.length - 1, m = L[i]?.is_user ? L[i - 1] : L[i], text = K.openText(m?.mes), told = text.replace(/<[^>]+>/g, ' '), body = told.slice(Math.max(0, told.search(/\n\s*\*{3}\s*\n/)));
  const pid = K.playerIdentity(h, c?.name1);
  const mine = (r) => (h.me && r.who === h.me) || /^(?:you|me)$/i.test(r.name) || pid.aliases.includes(K.norm(r.name)) || pid.aliases.includes(K.norm(String(r.name || '').replace(/\s*\(.*$/, ''))) || h.party.some((p) => (p.who && p.who === r.who) || K.norm?.(p.n) === K.norm?.(r.name)) || /\b(?:ally|allies|party|your side|with you|summon(?:ed)? by you|pet)\b/i.test(r.note || '');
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
  if (c.streamingProcessor ? !c.streamingProcessor.isFinished : c.isGenerating?.()) return;                                                              // still being written
  turnSeen = s; const cid = chatId(), w = W.world(B), h = K.readHeader(s.m.mes), text = K.openText(s.m.mes), win = K.readWindows(text), has = (re) => re.test(text);
  const cues = [has(/\[You have died\b/i) && 'death', has(/\[Level up\b/i) && 'level', has(/###\s*(?:SECRET|HIDDEN)\s+QUEST/i) && 'secret', has(/###\s*(?:\w+\s+)?QUEST\s*###/i) && 'quest', (win.found.length || has(/\[(?:Skill (?:created|awakened)|Title|Advancement)\b/i)) && 'skill', (win.places.length || win.homes.length) && 'found', has(/\[World message\b/i) && 'world', (win.post.length || win.buzz) && (win.post[0]?.k === 'whisper' ? 'whisper' : 'letter'), has(/\[(?:Loot|Sold|Won|Crafted)\b/i) && 'coin'].filter(Boolean);
  cues.slice(0, 2).forEach((k, i) => { const tid = setTimeout(() => { cueTimers.delete(tid); if (ctx() && chatId() === cid) Sound.cue(k); }, i * 700); cueTimers.add(tid); }); if (!S.cards || !h) return;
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
  if (l) return box(`<img src="${esc(pic('faces', l[3]))}" alt="${esc(label)}" loading="lazy" draggable="false">`);
  return box(esc(who?.em || label.replace(/^(?:the|a|an) /i, '')[0]?.toUpperCase() || '?'), ' og-letter');
}
const crest = (g, cls = '') => { const h = [...String(g?.n || g?.name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0), c = g?.c || g?.who?.c || [['#7b2d3b', '#2f5d73', '#5b4a8a', '#7a5a2c'][h % 4], ['#1d1a22', '#d8cfb8', '#a77f2e'][h % 3], '🏰', h % 5]; return `<span class="og-crest ${cls}">${crestSvg(...c)}</span>`; };
const userPic = (cls = 'big', name = ctx()?.name1 || 'You') => { const i = ctx()?.lumi ? ctx().lumi.userPic() : document.querySelector('#chat .mes[is_user="true"] .avatar img'); return i ? `<span class="og-face${cls ? ` ${cls}` : ''}" style="--c:#f0a33a"><img src="${esc(i.src)}" alt="${esc(name)}" draggable="false"></span>` : face(null, name, cls); };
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
  return `<button class="og-mini" data-a="map" title="Open the map" aria-label="Open the map"><span style="width:${w * z}px;height:${I}px;left:${L}px;top:${T}px"><img src="${esc(pic('maps', `${p.m}_s`))}" alt="" draggable="false"><i class="og-dot" style="left:${p.x}%;top:${p.y}%"></i></span><em>${MAPNAME[p.m]}</em></button>`;
}
function hero(h) {
  const L = h.place.i || [], n = L.length ? (picAt + L.length * 99) % L.length : 0, f = L[n];
  const parts = h.where, last = parts[parts.length - 1] || h.place.n, up = parts.slice(0, -1).slice(-3).join(' › '), a = K.arcByNo(h.arc), fe = !h.real && W.feastAt(W.today(h), h.arc), out = h.real && String(h.outside || '').match(/^\s*([A-Za-z]*)[^\d]*(\d{1,2}[:.]\d\d)/);      // out here the big clock is the one on the wall
  return `<div class="og-hero" ${f ? `style="background-image:url('${esc(pic('places', f))}')"` : ''}><div class="og-shade"></div>
    <div class="og-clock" title="${esc(h.when)}"><b>${esc(out ? out[2] : h.time || h.day)}</b><span>${esc(out ? out[1] || 'out here' : [h.day, h.date].filter(Boolean).join(' · '))}</span>${out ? `<span>⚔ in Satisfy ${esc([h.day, h.time].filter(Boolean).join(', '))}</span>` : h.outside ? `<span>⌂ outside ${esc(h.outside)}</span>` : ''}${sky ? `<span>${sky.k === 'clear' && sky.night ? '🌙' : SKYICON[sky.k] || ''} ${esc(sky.t.replace(/^an? /, ''))}</span>` : ''}${fe ? `<span class="og-feast">🏮 ${esc(fe[2])}</span>` : ''}</div>
    ${L.length > 1 ? '<button class="og-turn" data-a="pic" title="Another picture" aria-label="Another picture">⟳</button>' : ''}
    <div class="og-where"><small>${esc(up)}</small><h3 title="${esc(cap(last))}">${esc(cap(last))}</h3>${a ? `<span class="og-arc">Arc ${a[0]} · ${esc(a[1])}</span>` : ''}</div>${miniMap(h)}</div>`;
}
let pen = false, customStat = null, customVal = null;           // manual edit mode & custom bulk-stat allocator
const autoSwitch = () => `<label class="og-set og-auto"><input type="checkbox" data-mine ${B.auto.on ? 'checked' : ''}><span><b>Spend my points for me</b><small>Stat points go where your class needs them, skill points into new skills first and then into better ones. Off: you tap.</small></span></label>`;
/** The switch counts for this chat at once, and for every new one. */
function mine(on) { S.auto = B.auto.on = on; keep(); if (on) B.back = []; refresh(); saveBuild(); draw(); }
const alone = () => { if (B.auto.on) { B.auto.on = false; try { globalThis.toastr?.info('The switch is under Stats.', 'You place your points yourself now'); } catch { /* no toast here */ } } };
function hudBar(k, v, old) {
  const d = old == null || v == null ? 0 : v - old;
  const stCls = k === 'hp' && v != null ? (v > 50 ? '' : v > 20 ? ' half' : ' low') : '';
  return `<div class="og-hgauge ${k}${stCls}"><div class="og-hghead"><span class="og-hglbl">${BARS[k][0]}</span><span class="og-hgval">${d ? `<em class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</em>` : ''}<b>${v == null ? '–' : `${v}%`}</b></span></div><div class="og-hgslot" role="meter" aria-label="${BARS[k][0]}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v ?? 0}"><i style="width:${v ?? 0}%"></i></div></div>`;
}
function me(h) {
  const bars = K.barsOf(B), p = st.prev, pts = K.pointsLeft(B, h), free = K.freeLeft(B, h), blood = W.peopleOf(h);
  const pid = K.playerIdentity(h, ctx()?.name1);
  const nm = pid.hud;
  const subline = [pid.sub, cap(h.about) || (!pid.sub ? 'Player' : '')].filter(Boolean).join(' · ');
  const badges = B.classes.map((id) => `<button class="og-mtag" style="--c:${clsColor(id)}" data-a="tree" data-id="${esc(id)}" title="Open the skill tree"><i class="dot"></i>${esc(clsName(id))}</button>`).join('') || `<span class="og-mtag off" title="Say what you are in the story, or just do it: the tree appears by itself">${h.lv > 30 ? 'Class: up to you' : 'No class yet'}</span>`;
  const hpHtml = hudBar('hp', h.hp, p?.hp);
  const sec = [bars.has('MP') ? hudBar('mp', h.mp, p?.mp) : '', bars.has('SP') ? hudBar('sp', h.sp, p?.sp) : ''].filter(Boolean);
  const vitals = sec.length === 2 ? `${hpHtml}<div class="og-hpair">${sec.join('')}</div>` : sec.length === 1 ? `<div class="og-hpair">${hpHtml}${sec[0]}</div>` : hpHtml;
  const xpOld = p && p.lv === h.lv ? p.xp : null, xpD = xpOld == null || h.xp == null ? 0 : h.xp - xpOld;
  const condTone = (h.hp != null && h.hp <= 20) || /bleed|wound|injur|poison|curs|broken|exhaust|sick|dying|burn/i.test(h.cond || '') ? '#f43f5e' : /tired|strain|hungry|sore|tense|fatigue|worn/i.test(h.cond || '') ? '#f0a33a' : '#34d399';
  return `<section class="og-me"><div class="og-who"><div class="og-me-picwrap">${h.me ? `<button class="og-plain" data-a="who" data-n="${esc(h.me.n)}">${face(h.me, h.name, 'big')}</button>` : userPic('big', nm)}<span class="og-lv-badge" aria-label="Level ${h.lv}"><small>LV</small><b>${h.lv}</b></span></div>
      <div class="og-name"><h4>${esc(nm)}</h4><small>${esc(subline)}</small><div class="og-me-tags">${badges}${blood ? `<button class="og-mtag" style="--c:#5ec2a6" data-a="book" data-v="peoples" data-n="${esc(blood[0])}" title="What your blood gives you"><i class="dot"></i>${esc(blood[0])}</button>` : ''}${h.divine?.step ? `<span class="og-mtag" style="--c:#ffd166"><i class="dot"></i>${esc(cap(h.divine.step))}${h.divine.epics ? ` · Epic ${h.divine.epics}` : ''}${h.divine.believers ? ` · ${nf(h.divine.believers)} believers` : ''}</span>` : ''}</div></div></div>
    <div class="og-hbars">${vitals}</div>
    <div class="og-me-foot"><div class="og-xp-line"><span>EXP</span><div class="og-xp-slot" role="meter" aria-label="EXP" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${h.xp ?? 0}"><i style="width:${h.xp ?? 0}%"></i></div>${xpD ? `<em class="${xpD > 0 ? 'up' : 'down'}">${xpD > 0 ? '+' : ''}${xpD}</em>` : ''}<b>${h.xp == null ? '–' : `${h.xp}%`}</b></div>${h.cond ? `<p class="og-cond-line"><i class="og-cond-dot" style="--st:${condTone}"></i><span>${esc(cap(h.cond))}</span></p>` : ''}</div>
    ${pts || free ? `<div class="og-pts-dock">${pts ? `<button data-a="${B.classes.some((id) => K.classById.has(id)) ? 'tree' : 'skills'}"><span>+${pts} skill pt${pts === 1 ? '' : 's'}</span><i>›</i></button>` : ''}${free ? `<button data-a="tab" data-t="stats"><span>+${free} stat pt${free === 1 ? '' : 's'}</span><i>›</i></button>` : ''}</div>` : ''}</section>`;
}
const TABS = [['scene', 'Scene'], ['world', 'World'], ['news', 'News'], ['bonds', 'Bonds'], ['skills', 'Skills'], ['stats', 'Stats'], ['quests', 'Quests'], ['bag', 'Bag'], ['guild', 'Guild']], LIFETAB = ['life', 'Life'];
const tabs = () => (lf ? [...TABS.slice(0, 7), LIFETAB, ...TABS.slice(7)] : TABS);
const guildNews = () => (st.guild.length ? `<details class="og-fold"><summary>Guild news in this chat (${st.guild.length})</summary><ul>${st.guild.slice(-15).reverse().map(([k, x]) => `<li><b>${esc(k)}</b> ${esc(x)}</li>`).join('')}</ul></details>` : '');
function moodBar(g) { const i = K.MOODS.indexOf(String(g.mood).toLowerCase()); return g.mood ? `<div class="og-mood" title="Mood of the house"><small>Mood</small><span>${K.MOODS.map((m, j) => `<i class="${j <= i ? 'on' : ''}" style="--m:${['#e0564a', '#e08a3a', '#d9c04a', '#7bd389', '#ffd166'][Math.max(0, i)]}"></i>`).join('')}</span><b>${esc(cap(g.mood))}</b></div>` : ''; }
/** The plan behind a quest. While it runs only the finished steps show; the rest, and the secret, when it's over or spoilers are on. */
function planBox(q, secret) {
  if (!S.lines || !q.plan) return ''; const { steps: s, secret: why, reward } = q.plan, n = q.step, all = q.end != null, done = all && q.state === 'done' ? s.length : n - 1;
  const li = (x, i) => `<li class="${i < done ? 'ok' : i === n - 1 && !all ? 'now' : ''}">${esc(x)}</li>`, whole = `<ol class="og-qline">${s.map(li).join('')}</ol>${why ? `<p><b>The secret</b> ${esc(why)}</p>` : ''}${reward ? `<p><b>At the end</b> ${esc(reward)}</p>` : ''}`;
  if (all) return `<details class="og-spoil"><summary>The plan behind it</summary>${whole}</details>`;
  return `<div class="og-qrow"><small>Questline</small><div>${S.spoil ? whole : `${done ? `<ol class="og-qline">${s.slice(0, done).map(li).join('')}</ol>` : ''}<span class="og-qhid">${secret ? 'More is behind this.' : s.length > 1 ? `Step ${n} of ${s.length} is under way.` : 'One thing to do.'}</span>`}</div></div>`;
}
/** All titles in one table: the worn one on top, the others folded away with what they'd do. */
let titlesOpen = false;
function titleBox(h) {
  const chip = (t) => `<span class="og-item" style="--r:#ffd166">${esc(t)}</span>`; if (!S.titles) return h.titles.length ? `<h5>Titles</h5>${h.titles.map(chip).join('')}` : '';
  const T = K.titlesOf(st, B), rest = T.list.filter((x) => x !== T.worn), tally = h.titles.filter(K.isTally); if (!T.list.length && !tally.length) return '';
  const row = (x, on) => `<div class="og-tt ${on ? 'on' : ''}"><span><b>${esc(x.n)}</b>${x.fx ? `<small>${esc(x.fx)}</small>` : '<small class="no">Effect not on record yet</small>'}${x.day ? `<em>${esc(x.day)}</em>` : ''}</span><button data-a="wear" data-k="${on ? '' : esc(x.k)}" aria-label="${on ? 'Take off' : 'Wear'} ${esc(x.n)}">${on ? 'Take off' : 'Wear'}</button></div>`;
  return `<h5>Titles</h5>${tally.map(chip).join('')}${T.worn ? row(T.worn, true) : T.list.length ? none('None worn, so none has an effect.') : ''}${rest.length ? `<details class="og-fold" data-k="titles" ${titlesOpen ? 'open' : ''}><summary>${T.worn ? 'Not worn' : 'Yours'} (${rest.length})</summary><div class="og-tts">${rest.map((x) => row(x, false)).join('')}</div></details>` : ''}`;
}
const PICO = {
  cal: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  crown: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 18h20L19 7l-4 5-3-6-3 6-4-5-3 11z"/></svg>',
  book: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  pin: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
  chev: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
};
const pshead = (title, count = null, right = '') => `<div class="og-pshead"><span class="og-pst">${title}${count != null ? `<em class="og-pscnt">${count}</em>` : ''}</span>${right}</div>`;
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
    const parts = [];
    const f = h.fight;
    const rd = W.raidOf(h);
    if (rd) parts.push(`<div class="og-raid"><b>${esc(rd.b[0])}</b><span class="og-pips5">${Array.from({ length: rd.n }, (_, i) => `<i class="${i < rd.i ? 'gone' : i === rd.i ? 'on' : ''}"></i>`).join('')}</span><small>Phase ${rd.i + 1} of ${rd.n}. ${esc(cap(rd.text))}</small>${S.spoil ? rd.b[8].map(([a, b]) => `<small>👁 ${esc(a)} → ${esc(b)}</small>`).join('') : ''}</div>`);
    if (f) parts.push(`${pshead('⚔ Fight', f.rows.length)}<div class="og-fight">${f.rows.map((r) => `<div class="og-foe">${r.who ? face(r.who, r.name) : r.beast ? `<span class="og-face" style="--c:#e0564a"><img src="${esc(pic('beasts', r.beast))}" alt=""></span>` : face(null, r.name)}<div><b>${esc(r.name)}</b>${tiny('hp', r.hp)}${tiny('mp', r.mp)}${tiny('sp', r.sp)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</div></div>`).join('')}${f.notes.map((n) => `<p>${esc(n)}</p>`).join('')}</div>`);
    if (h.objective && !/^none/i.test(h.objective)) {
      parts.push(`<div class="og-pbox warm og-pobj"><div class="og-psec"><small class="og-pk gold">Objective</small><p class="og-pobj-txt">${esc(cap(h.objective))}</p></div></div>`);
    }
    if (h.party.length) {
      parts.push(`${pshead('Party', h.party.length)}<div class="og-pbox">${h.party.map((p) => `<button class="og-prow" ${p.who ? `data-a="who" data-n="${esc(p.who.n)}"` : 'disabled'}>${face(p.who, p.name)}<span class="og-pmain"><b>${esc(p.who?.n || p.name)}</b>${tiny('hp', p.hp)}${tiny('mp', p.mp)}${tiny('sp', p.sp)}</span></button>`).join('')}</div>`);
    }
    if (h.cast.length) {
      parts.push(`${pshead('Here now', h.cast.length, '<button class="og-plink" data-a="people">All people ›</button>')}<div class="og-pgrid2">${h.cast.map((p) => {
        const b = K.bondOf(st, p.who || p.name), nm = K.shown(p.name, p.who);
        return `<button class="og-pchip" ${p.who ? `data-a="who" data-n="${esc(p.who.n)}"` : 'disabled'} title="${esc(p.name)}">${face(p.who, p.name)}<span class="og-pchip-txt"><b>${esc(nm)}</b>${b ? mini2(b) : ''}${!b && p.who?.r ? `<small>${esc(p.who.r)}</small>` : ''}</span></button>`;
      }).join('')}</div>`);
    }
    const kp = keepers(h); if (kp) parts.push(kp);
    const p = h.place, inf = h.known ? p.inf : [];
    if (inf.length) {
      parts.push(`<details class="og-pfold"><summary><span class="og-pfold-t"><i class="og-pico-sky">${PICO.pin}</i><span>About ${esc(p.n)}</span></span><i class="og-pchev">▾</i></summary><div class="og-pfold-body">${inf.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('')}${p.sec.length ? `<details class="og-spoil"><summary>Secrets and later days (spoilers)</summary>${p.sec.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('')}</details>` : ''}</div></details>`);
    }
    if (h.threads.length && !/^none/i.test(h.threads[0])) {
      const threads = h.threads.flatMap((t) => String(t).split(/\s*·\s*/)).map((t) => t.trim()).filter(Boolean);
      if (threads.length) {
        parts.push(`${pshead('Loose ends', threads.length)}<div class="og-pbox">${threads.map((t) => `<div class="og-prow og-pthread"><i class="og-pdot-gold"></i><span>${esc(cap(t))}</span></div>`).join('')}</div>`);
      }
    }
    return parts.length ? `<div class="og-pstack">${parts.join('')}</div>` : none('A quiet moment.');
  },
  skills(h) {
    return renderSkillsPanel(h);
  },
  stats(h) {
    const f = K.freeLeft(B, h), p = K.pointsLeft(B, h), L = K.odds(K.statOf(B, 'LUK')), D = K.odds(K.statOf(B, 'DEX'), K.isCrafter(B) ? .6 : 0), sum = (o) => Math.round(o[2] + o[3] + o[4]), on = B.auto.on, last = on && K.lastPlaced(B);
    if (!f && customStat) customStat = null;
    const box = (k, v, t) => `<input type="number" inputmode="numeric" min="0" max="99999" value="${v}" data-fix="${esc(k)}" aria-label="${esc(t)}">`;
    const ops = (k) => {
      if (!f || pen) return '';
      const nm = K.STATINFO[k][0], open = customStat === k;
      return `<div class="og-stat-ops">${[1, 5, 10].map((c) => `<button data-a="add" data-k="${k}" data-c="${c}" ${f < c ? 'disabled' : ''} aria-label="Add ${c} point${c === 1 ? '' : 's'} to ${nm}">+${c}</button>`).join('')}<button class="custom ${open ? 'on' : ''}" data-a="custom" data-k="${k}" aria-expanded="${open}" title="Add a custom amount" aria-label="Add custom amount to ${nm}">+??</button></div>${open ? `<div class="og-stat-custom"><input type="number" inputmode="numeric" min="1" max="${f}" value="${Math.min(f, customVal || f)}" data-custom-input="${k}" placeholder="1–${f}" aria-label="Custom points for ${nm}"><button data-a="addcustom" data-k="${k}">Add</button><button class="less" data-a="add" data-k="${k}" data-c="${f}" title="Spend all ${f} free points">Max (${f})</button><button class="less" data-a="customcancel" aria-label="Cancel">×</button></div>` : ''}`;
    };
    const baseRow = (k) => `<div class="og-stat"><div class="og-stat-main"><b>${k}</b><span><strong>${K.STATINFO[k][0]}</strong><small>${K.STATINFO[k][1]}</small></span>${pen ? box(k, K.statOf(B, k), K.STATINFO[k][0]) : `<i>${K.statOf(B, k)}</i>${B.add[k] && !on ? `<button class="less" data-a="sub" data-k="${k}" title="Refund 1 point (${B.add[k]} placed)" aria-label="One point back out of ${K.STATINFO[k][0]}">−1</button>` : ''}`}</div>${ops(k)}</div>`;
    const specials = K.specialList(B);
    const spRow = (s) => `<div class="og-stat og-stat-sp"><div class="og-stat-main"><b>${esc(s.code)}</b><span><strong>${esc(s.name)}</strong><small>${esc(s.desc)}</small></span>${pen ? `${box(s.isLuck ? 'LUK' : `sp:${s.key}`, s.value, s.name)}${s.isLuck ? '' : `<button class="less" data-a="delspecial" data-k="${esc(s.key)}" title="Remove ${esc(s.name)}" aria-label="Remove ${esc(s.name)}">×</button>`}` : `<i>${s.value}</i>${s.isLuck && B.add.LUK && !on ? `<button class="less" data-a="sub" data-k="LUK" title="Refund 1 legacy point (${B.add.LUK} placed)" aria-label="One point back out of Luck">−1</button>` : ''}`}</div></div>`;
    const unusedSp = K.SPECIAL_NAMES.filter((n) => !(n in (B.special || {})));
    const addSp = pen ? `<div class="og-stat-addsp"><input type="text" class="og-pick" list="og-sp-list" data-sp-pick placeholder="+ Add or type special stat…" aria-label="Add special stat"><datalist id="og-sp-list">${unusedSp.map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist><input type="number" inputmode="numeric" min="0" max="99999" value="1" data-sp-val aria-label="Special stat value"><button data-a="addspecial">Add</button></div>` : '';
    return `<p class="og-goal">${f ? `⬆ ${f} free point${f === 1 ? '' : 's'}. ` : on ? '' : 'No free points. '}${K.waiting(B, h) ? 'They wait until you have a class, or level 10.' : on ? 'Five stat points and one skill point come with each level and place themselves.' : 'Five come with each level.'}</p>
      ${autoSwitch()}${on ? `<div class="og-lean"><small>Lean on</small>${[['', 'My class'], ...K.BASE_STATS.map((k) => [k, k])].map(([k, t]) => `<button data-a="lean" data-v="${k}" class="${B.auto.way === k ? 'on' : ''}" aria-pressed="${B.auto.way === k}">${t}</button>`).join('')}</div>` : ''}${last ? `<div class="og-last"><span><small>Last time, at level ${last.lv}</small>${esc(K.placedText(B, last))}</span><button data-a="untake">Take back</button></div>` : ''}
      <div class="og-stat-sec">
        <div class="og-stat-head"><h5>Stats</h5>${f ? `<span class="og-stat-free">⬆ ${f} free</span>` : ''}</div>
        ${K.BASE_STATS.map(baseRow).join('')}
      </div>
      <div class="og-stat-sec og-stat-sec-sp">
        <div class="og-stat-head"><h5>Special Stats</h5><small>Non-allocatable</small></div>
        ${specials.map(spRow).join('')}
        ${specials.length === 1 && !pen ? '<p class="og-none og-sp-hint">Others (Composure, Dignity, Insight, Indomitable…) unlock from deeds and titles.</p>' : ''}
        ${addSp}
      </div>
      ${pen ? `<div class="og-stat"><div class="og-stat-main"><b>⬆</b><span><strong>Free stat points</strong></span>${box('free', f, 'Free stat points')}</div></div><div class="og-stat"><div class="og-stat-main"><b>🌳</b><span><strong>Skill points</strong></span>${box('points', p, 'Skill points')}</div></div>` : ''}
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
        ${q.aim ? `<div class="og-qrow"><small>What to do</small><ul>${lines(q.aim).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${q.progress ? `<div class="og-qrow"><small>So far</small><b>${esc(q.progress)}</b></div>` : ''}${planBox(q, secret)}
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
    const moneyParts = String(h.money || '–').split(/\s*·\s*/), cash = moneyParts[0] || '–', bill = moneyParts.slice(1).join(' · ');
    const flt = ['all', 'worn', 'bag', 'yours'].includes(bagFilter) ? bagFilter : 'all';
    const holds = h.holdings || [];
    const wornRow = (g) => {
      const i = K.itemInfo(g), c = RC[i.r.toLowerCase()] || '#b9c0cc';
      const tip = [i.r, i.i?.[0], i.i ? `first seen in chapter ${i.i[2]}` : ''].filter(Boolean).join(' · ');
      return `<div class="og-prow" title="${esc(tip)}"><span class="og-pitem-lead"><i class="og-pdot-r" style="--r:${c}"></i><b>${esc(i.n)}</b></span>${i.r || i.i?.[0] ? `<span class="og-ptag muted" style="color:${c}">${esc(i.i?.[0] || i.r)}</span>` : ''}</div>`;
    };
    const bagPill = (g) => {
      const i = K.itemInfo(g), c = RC[i.r.toLowerCase()] || '#b9c0cc';
      const tip = [i.r, i.i?.[0], i.i ? `first seen in chapter ${i.i[2]}` : ''].filter(Boolean).join(' · ');
      return `<span class="og-pitem" style="--r:${c}" title="${esc(tip)}"><i class="og-pdot-r" style="--r:${c}"></i><span>${esc(i.n)}</span>${i.r ? `<small>${esc(i.r)}</small>` : ''}</span>`;
    };
    const segBtn = (v, label, cnt) => `<button class="${flt === v ? 'on' : ''}" data-a="bagflt" data-v="${v}" aria-pressed="${flt === v}">${label}${cnt != null ? `<em>${cnt}</em>` : ''}</button>`;
    const showWorn = flt === 'all' || flt === 'worn', showBag = flt === 'all' || flt === 'bag', showYours = flt === 'all' || flt === 'yours';
    return `<div class="og-pstack">
      <div class="og-pbox">
        <div class="og-psplit">
          <div><small class="og-pk gold">Satisfy</small><b class="og-pval gold">${esc(h.purse || '–')}</b></div>
          <div><small class="og-pk">Outside</small><b class="og-pval">${esc(cash)}</b></div>
        </div>
        ${bill ? `<div class="og-psec og-pbill"><span>${esc(cap(bill))}</span></div>` : ''}
      </div>
      <div class="og-pseg" role="group" aria-label="Filter inventory">
        ${segBtn('all', 'All')}${segBtn('worn', 'Worn', h.gear.length)}${segBtn('bag', 'Bag', h.bag.length)}${segBtn('yours', 'Yours', holds.length)}
      </div>
      ${showWorn ? `${pshead('Worn', h.gear.length)}${h.gear.length ? `<div class="og-pbox">${h.gear.map(wornRow).join('')}</div>` : '<div class="og-pquiet">Nothing worth naming.</div>'}` : ''}
      ${showBag ? `${pshead('Bag', h.bag.length)}${h.bag.length ? `<div class="og-pitems">${h.bag.map(bagPill).join('')}</div>` : '<div class="og-pquiet">Air and hope.</div>'}` : ''}
      ${showYours ? `${pshead('Yours', holds.length, `<button class="og-plink" data-a="yours">${holds.length ? 'Open ›' : 'What you could own ›'}</button>`)}${holds.length ? `<div class="og-pbox">${holds.map((x) => `<button class="og-prow" data-a="yours" data-v="${x.k}"><span class="og-pitem-lead"><i class="og-pown-ic">${OWN[x.k][0]}</i><span class="og-pmain"><b>${esc(x.n)}</b><small>${esc(x.d)}</small></span></span><i class="og-pchev-r">${PICO.chev}</i></button>`).join('')}</div>` : '<div class="og-pquiet">No roof, no shop, no horse. Yet.</div>'}` : ''}
      ${flt === 'all' ? `${titleBox(h)}${st.loot.length ? `<details class="og-pfold"><summary><span class="og-pfold-t">Found and made in this chat (${st.loot.length})</span><i class="og-pchev">▾</i></summary><div class="og-pfold-body"><ul>${st.loot.slice(-25).reverse().map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div></details>` : ''}` : ''}
    </div>`;
  },
};
// ------------------------------------------------------------------ the life outside: body, wallet, room, job, plans
const newsMark = () => !!(lf?.out && phoneFeed().some((p) => p.d > (wd?.lastIn ?? 1e9) && !(B.pr >= p.d)));
const lifeMark = () => lf && (lf.money.rent?.late || (lf.rentIn != null && lf.rentIn <= 1 && lf.short > 0) || (!lf.out && lf.in >= 14));
TAB.life = () => {
  const o = lf, M = o.money, r = M.rent, b = Life.bodyOf(o.in);
  const sayBtn = (x, t, cls = '') => `<button class="og-pbtn ${cls}" data-a="say" data-x="${esc(x)}">${t}</button>`;
  const wd = (n) => (n >= 0 ? Life.WD[n] : ''), when = (q) => (q.due == null ? esc(q.when || '') : q.due > o.at ? `${esc(q.when)} · ${esc(Q.span(q.due - o.at))} left` : `${esc(q.when)} · time is up`);
  const sale = o.gold * Life.RATE * (1 - Life.FEE), need = (r?.sum || 0) + Life.LIVING;
  const col = o.in >= 17 ? '#e0564a' : o.in >= 14 ? '#e08a3a' : o.in >= 10 ? '#d9c04a' : '#7bd389';
  const z1 = Math.min(100, o.in / 10 * 100), z2 = o.in > 10 ? Math.min(100, (o.in - 10) / 4 * 100) : 0, z3 = o.in > 14 ? Math.min(100, (o.in - 14) / 3 * 100) : 0, z4 = o.in > 17 ? Math.min(100, (o.in - 17) / 3 * 100) : 0;
  const H = nm?.health || [], U = nm?.studies;
  const log = o.out ? sayBtn('I lie down in the capsule and log in. ', 'Log in', 'primary') : sayBtn('I log out. ', 'Log out', 'primary');
  const acctBad = M.won != null && r?.sum && M.won < r.sum;
  const rentSub = r?.sum ? (r.late ? (r.weeks >= 4 ? "There's a new lock on the door by now." : 'The landlord, then line and light, then a new lock.') : o.rentIn != null ? `${o.rentIn === 0 ? 'Due today' : o.rentIn === 1 ? 'Due tomorrow' : `In ${o.rentIn} days`}${M.won == null ? '' : o.short ? ` · Short by ${esc(Life.won(o.short))}` : ' · Covered'}` : '') : '';
  const rentBad = !!(r?.late || o.short);
  const jobMeta = o.job ? [o.job.place, o.job.hours, o.job.text, o.money.pay?.wd >= 0 ? `paid on ${wd(o.money.pay.wd)}s` : ''].filter(Boolean).map(esc).join(' · ') : '';
  const shiftTxt = o.shift != null ? (o.shift > 0 ? `in ${esc(Q.span(o.shift))}` : o.out ? 'on now' : 'missed') : '';
  const shiftBad = o.shift != null && o.shift <= 0 && !o.out;
  const extraCards = [
    o.home ? `<div class="og-prow"><div class="og-pmain"><small class="og-pk">Home</small><b>${esc(o.home.name)}</b>${o.home.sum ? `<small>${esc(Life.won(o.home.sum))}${o.home.wd >= 0 ? ` · ${wd(o.home.wd)}s` : ''}</small>` : ''}</div></div>` : '',
    U ? `<div class="og-prow"><div class="og-pmain"><small class="og-pk">Studies</small><b>${esc(cap(U.what))}</b>${U.exams || U.fee ? `<small>${esc([U.exams, U.fee].filter(Boolean).join(' · '))}</small>` : ''}</div></div>` : '',
    ...o.dates.map((d) => `<div class="og-prow"><div class="og-pmain"><small class="og-pk">${d.place ? esc(d.place) : 'Plan'}</small><b>${esc(cap(d.title))}</b><small>${when(d)}</small></div></div>`),
  ].filter(Boolean);
  return `<div class="og-pstack">
    <div class="og-pbox">
      <div class="og-psec">
        <div class="og-pflex-sb">
          <div>
            <div class="og-pflex-in"><small class="og-pk gold">Body &amp; Capsule</small><span class="og-ptag ${o.out ? 'green' : o.in >= 14 ? 'rose' : 'gold'}">${o.out ? 'Out' : 'Logged in'}</span></div>
            <div class="og-pnum"><b style="color:${col}">${Math.round(o.in * 10) / 10}</b><span> / 20 hours</span></div>
          </div>
          ${log}
        </div>
        <div class="og-pzones" role="meter" aria-label="Real hours in the capsule" aria-valuemin="0" aria-valuemax="20" aria-valuenow="${Math.round(o.in)}">
          <span><i style="width:${z1}%;background:#7bd389"></i></span>
          <span><i style="width:${z2}%;background:#d9c04a"></i></span>
          <span><i style="width:${z3}%;background:#e08a3a"></i></span>
          <span><i style="width:${z4}%;background:#e0564a"></i></span>
        </div>
        <p class="og-psub">${esc(cap(b[1]))}. ${esc(b[2])}</p>
      </div>
      ${H.map((y) => `<div class="og-psec og-pbill"><div><b>🩹 ${esc(cap(y.what))}</b>${y.long || y.doc ? `<small class="og-pbill-sub">${esc([y.long, y.doc].filter(Boolean).join(' · '))}</small>` : ''}</div></div>`).join('')}
    </div>

    ${pshead('Money')}
    <div class="og-pbox">
      <div class="og-psplit">
        <div>
          <small class="og-pk">In account</small>
          <b class="og-pval ${acctBad ? 'bad' : ''}">${M.won == null ? 'not said yet' : esc(Life.won(M.won))}</b>
          <small class="og-psub2">${acctBad ? 'Below rent' : 'Available'}</small>
        </div>
        <div>
          <small class="og-pk">Weekly cost</small>
          <b class="og-pval">${esc(Life.won(need))}</b>
          <small class="og-psub2">rent, food, line, fee</small>
        </div>
      </div>
      ${r?.sum ? `<div class="og-psec ${rentBad ? 'og-pbill' : 'og-pgood'}"><div class="og-pflex-sb"><div class="og-pmain"><b>Rent · ${esc(Life.won(r.sum))}${r.late ? `, ${r.weeks ? `${Life.weeks(r.weeks)} ` : ''}late` : r.wd >= 0 ? `, ${wd(r.wd)}` : ''}</b>${rentSub ? `<small class="og-psub2">${rentSub}</small>` : ''}</div></div></div>` : ''}
      <div class="og-psec og-pgold-strip">
        <div class="og-pflex-sb">
          <div class="og-pmain">
            <div class="og-pflex-in"><small class="og-psub2">Game gold:</small><b class="og-pval-sm gold">${esc(nf(Math.floor(o.gold * 100) / 100))} gold</b></div>
            <small class="og-psub2">${o.gold >= 0.5 ? `worth ${esc(Life.won(sale))} after 5% · 100g = ₩120,000` : '100g = ₩120,000 · 5% site fee'}</small>
          </div>
          ${sayBtn("I look at what I've got in there and put gold up on the item trading site: ", 'Sell gold')}
        </div>
      </div>
    </div>

    ${pshead('Daily life')}
    <div class="og-pbox">
      <div class="og-prow">
        <div class="og-pmain">
          <small class="og-pk">Work</small>
          ${o.job ? `<b>${esc(o.job.name)}</b>${jobMeta ? `<small>${jobMeta}</small>` : ''}` : '<b class="og-pdim">No job</b><small>Live off the game, a job, or both.</small>'}
        </div>
        ${o.job ? (shiftTxt ? `<span class="og-ptag ${shiftBad ? 'rose' : 'sky'}">${shiftTxt}</span>` : '') : sayBtn('Outside, I look for a job: ', 'Look for work', 'subtle')}
      </div>
      ${o.todo.length ? `
        <div class="og-prow">
          <div class="og-pmain"><small class="og-pk">To do (${o.todo.length})</small></div>
          ${sayBtn('I look around out here: does anybody need something? ', 'Ask around', 'subtle')}
        </div>
        ${o.todo.map((q) => `<div class="og-prow og-ptodo"><div class="og-pmain"><b>${esc(cap(q.title))}</b><small>${[q.who ? `for ${esc(q.who)}` : '', when(q), q.brings ? `brings ${esc(q.brings)}` : ''].filter(Boolean).join(' · ')}</small></div></div>`).join('')}
      ` : `
        <div class="og-prow">
          <div class="og-pmain">
            <small class="og-pk">To do</small>
            <b class="og-pdim">Nothing promised</b>
            <small>Neighbours, notice boards and strangers know more.</small>
          </div>
          ${sayBtn('I look around out here: does anybody need something? ', 'Ask around', 'subtle')}
        </div>
      `}
      ${extraCards.join('')}
    </div>

    ${o.done.length || o.met.length ? `<details class="og-pfold" data-k="lifepast"><summary><span class="og-pfold-t">Behind you (${o.done.length + o.met.length})</span><i class="og-pchev">▾</i></summary><div class="og-pfold-body"><ul>${[...o.done.map((q) => [q.ok ? '✔' : '✖', q]), ...o.met.map((q) => ['·', q])].slice(0, 30).map(([a, q]) => `<li>${a} <b>${esc(cap(q.title))}</b>${q.note ? ` ${esc(q.note)}` : ''}</li>`).join('')}</ul></div></details>` : ''}
  </div>`;
};
// ------------------------------------------------------------------ news: world messages and phone feed, folded into compact category cards
TAB.news = (h) => {
  const unreadPhone = newsMark();
  if (lf?.out) B.pr = worldDay() ?? B.pr;                                   // seen
  const now = W.today(h), wAgo = (d) => (d == null || now == null ? '' : now - d < 1 ? 'today' : now - d < 45 ? `${now - d} days ago` : `${Math.round((now - d) / 30)} months ago`);
  const allW = (wd?.news || []).slice().reverse(), wRow = (n) => `<li class="${n.wide ? 'wide' : ''}">${n.wide ? '🌐' : '📯'} ${n.at ? `<b>${esc(n.at)}</b> ` : ''}${esc(n.t)} <small>${wAgo(n.d)}</small></li>`;
  const F = phoneFeed(), day = worldDay(), back = awayFor(), pAgo = (d) => (day == null || day - d < 1 ? 'now' : day - d < 60 ? `${day - d} d` : `${Math.round((day - d) / 30)} mo`);
  const pRow = (p) => `<li><b>${esc(p.s)}</b> ${esc(p.t)} <small>${pAgo(p.d)}</small></li>`;
  const cat = ({ k, icon, title, count, badge, preview, body, empty }) => {
    const on = newsOpen.has(k);
    return `<section class="og-ncat ${k} ${on ? 'open' : ''} ${empty ? 'empty' : ''}">
      <button class="og-ncat-head" data-a="ncat" data-k="${k}" aria-expanded="${on}">
        <span class="og-ncat-ico" aria-hidden="true">${icon}${badge ? '<i class="og-ncat-dot"></i>' : ''}</span>
        <span class="og-ncat-bar"><b>${esc(title)}</b><span class="og-ncat-meta">${count ? `<em class="og-ncat-cnt">${count}</em>` : ''}<i class="og-ncat-chev">${on ? '▴' : '▾'}</i></span></span>
      </button>
      ${on ? `<div class="og-ncat-body">${body}</div>` : `<button class="og-ncat-prev" data-a="ncat" data-k="${k}" aria-label="Expand ${esc(title)}">${preview}</button>`}
    </section>`;
  };
  const wTop = allW[0], wPrev = wTop
    ? `<span class="og-ncat-line">${wTop.wide ? '🌐' : '📯'} ${wTop.at ? `<b>${esc(wTop.at)}</b> ` : ''}${esc(wTop.t)}</span><span class="og-ncat-sub"><small>${esc(wAgo(wTop.d) || 'latest')}</small>${allW.length > 1 ? `<small>+${allW.length - 1} more</small>` : ''}</span>`
    : '<span class="og-ncat-empty">Nothing has reached you yet.</span>';
  const wBody = allW.length
    ? `<ul class="og-news">${allW.slice(0, 8).map(wRow).join('')}</ul>${allW.length > 8 ? `<details class="og-fold" data-k="worldnews"><summary>Older (${allW.length - 8})</summary><ul class="og-news">${allW.slice(8, 48).map(wRow).join('')}</ul></details>` : ''}`
    : none('Nothing has reached you yet. The world sends a line when something great happens.');
  const cards = [cat({ k: 'world', icon: '🌐', title: 'News of the World', count: allW.length, badge: false, preview: wPrev, body: wBody, empty: !allW.length })];
  if (lf) {
    const pTop = F[0], pPrev = pTop
      ? `<span class="og-ncat-line"><b>${esc(pTop.s)}</b> ${esc(pTop.t)}</span><span class="og-ncat-sub"><small>${esc(pAgo(pTop.d))}</small>${lf.out && back >= 2 ? `<small>${back} d away</small>` : ''}${F.length > 1 ? `<small>+${F.length - 1} more</small>` : ''}</span>`
      : `<span class="og-ncat-empty">${S.clock ? 'No phone messages yet.' : 'Turn on dates in Settings for phone updates.'}</span>`;
    const pAct = lf.out ? `<div class="og-ncat-tools">${back >= 2 ? `<small>In Satisfy it’s ${esc(W.dateText(day))}. ${back} days away.</small>` : '<small>Outside the capsule</small>'}<button data-a="say" data-x="I look at my phone. What has happened in Satisfy? ">Look at it</button></div>` : '';
    const pBody = F.length
      ? `${pAct}<ul class="og-news og-phone">${F.slice(0, 5).map(pRow).join('')}</ul>${F.length > 5 ? `<details class="og-fold" data-k="phone"><summary>Older (${F.length - 5})</summary><ul class="og-news og-phone">${F.slice(5, 45).map(pRow).join('')}</ul></details>` : ''}`
      : `${pAct}${none(S.clock ? 'Nothing on your phone yet.' : 'Turn on “The story keeps its dates” in Settings to receive phone updates.')}`;
    cards.push(cat({ k: 'phone', icon: '📱', title: 'Phone', count: F.length, badge: unreadPhone, preview: pPrev, body: pBody, empty: !F.length }));
  }
  return `<h5>News</h5><div class="og-ncats">${cards.join('')}</div>`;
};
// ------------------------------------------------------------------ the moving world: crafts, news, ranking, calendar, books
const RKC = { Beginner: '#9fb0c4', Intermediate: '#5aa9e6', Advanced: '#7bd389', Craftsman: '#ffd166', Legendary: '#ff9d3c' };
const crafts = (h) => (h.crafts?.length ? `<h5>Trades</h5>${h.crafts.map((c) => `<button class="og-craft" data-a="book" data-v="trades" data-n="${esc(TRADES.find((t) => K.norm(t[0]).includes(K.norm(c.n)) || K.norm(c.n).includes(K.norm(t[0].split(' ')[0])))?.[0] || '')}"><b>${esc(c.n)}</b><em style="color:${RKC[c.r]}">${c.r}</em><span class="og-track"><i style="width:${c.p}%"></i></span><small>${c.p}%</small></button>`).join('')}` : '');

// ------------------------------------------------------------------ reworked MMO Skills panel & pop-out window
const SK_ICONS = {
  blade: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/></svg>',
  spear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20 19 5"/><path d="M14 4l6 1-1 6-5-7Z"/><path d="M11 13l-2-2"/></svg>',
  flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c4.2 0 7-2.8 7-6.8 0-3.3-2-5.9-3.6-7.8-.4 1.8-1.4 2.8-2.4 3.2C13.8 7.5 12.6 4.4 10 2c-.2 3.1-2.5 5-3.8 7.3C5.4 10.7 5 12.7 5 15.2 5 19.2 7.8 22 12 22Z"/><path d="M12 22c-1.8 0-3-1.2-3-3 0-1.6 1-2.7 2-3.8.9 1.1 2 2.2 2 3.8 0 1.8-.8 3-1 3Z"/></svg>',
  frost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"/><path d="m10 4 2 2 2-2M10 20l2-2 2 2M4 10l2 2-2 2M20 10l-2 2 2 2"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/></svg>',
  wind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h11a3 3 0 1 0-2.8-4"/><path d="M3 12h15a3 3 0 1 1-2.6 4.5"/><path d="M3 16h8a2.5 2.5 0 1 1-2.3 3.4"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-3Z"/><path d="M12 7v10M8.5 11h7"/></svg>',
  crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18Z"/><path d="M4 21h16"/></svg>',
  maw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M7.5 10.5 9.5 14l2.5-3.5L14.5 14l2-3.5"/><path d="M8.5 16.5c2 1 5 1 7 0"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="m4 4 16 16" opacity=".45"/></svg>',
  rage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 2.4 5.2L20 6l-2.6 5.4L22 14l-5.6 1.8L17 21l-5-3-5 3 .6-5.2L2 14l4.6-2.6L4 6l5.6 1.2L12 2Z"/></svg>',
  sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="M8 7v10"/><path d="M16 7v10"/><path d="M4 10v4"/><path d="M20 10v4"/></svg>',
  forge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4 9 10l5 5 6-6-5-5Z"/><path d="m11 12-7 7 2 2 7-7"/><path d="M3 7h4M5 5v4"/></svg>',
  heal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="8" opacity=".4"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 2.8 6.6L22 9.5l-5.4 4.8L18.2 22 12 18.2 5.8 22l1.6-7.7L2 9.5l7.2-.9L12 2Z"/></svg>',
  rune: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 20 12 12 22 4 12 12 2"/><circle cx="12" cy="12" r="3"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
};
const SK_RULES = [
  [/\b(?:hellfire|fire\w*|flames?|blaz\w*|inferno|burn\w*|pyro\w*|embers?|cinders?|meteor\w*|solar)\b/i, 'flame', '#ff7043'],
  [/\b(?:ice|frost\w*|freez\w*|snow\w*|blizzard\w*|cold|glacial|winter|chill\w*)\b/i, 'frost', '#6fd6ff'],
  [/\b(?:lightning|thunder\w*|bolts?|shock\w*|storms?|sparks?|volt\w*)\b/i, 'bolt', '#ffd25a'],
  [/\b(?:shattering air|winds?|air|gales?|tempest\w*|haste\w*|swift\w*|sprint\w*|dash\w*|step\w*|blink\w*|leap\w*|zephyr\w*|flight|wings?)\b/i, 'wind', '#5eead4'],
  [/\b(?:predat\w*|hunger\w*|insatiable|devour\w*|drain\w*|siphon\w*|blood\w*|vampir\w*|bites?|consum\w*|absorb\w*|leech\w*|crimson)\b/i, 'maw', '#f05a74'],
  [/\b(?:demon king|awaken\w*|kings?|sovereign\w*|authorit\w*|emperor\w*|rulers?|majesty|dominion|gods?|divin\w*|transcend\w*)\b/i, 'crown', '#f5b841'],
  [/\b(?:iron wall|shields?|walls?|guard\w*|parry\w*|aegis|wards?|barriers?|armou?r\w*|block\w*|fortress|bastion|bulwark|defen\w*)\b/i, 'shield', '#8db4d8'],
  [/\b(?:spears?|bident\w*|trident\w*|lances?|halberds?|pierc\w*|thrust\w*|bows?|arrows?|snip\w*|shots?|shoot\w*|javelins?)\b/i, 'spear', '#b490ff'],
  [/\b(?:blades?|swords?|slash\w*|cleav\w*|cuts?|katanas?|sabers?|sabres?|daggers?|kill\w*|link|pinnacle|revolve|waves?|strikes?|fangs?)\b/i, 'blade', '#f0a848'],
  [/\b(?:blind\w*|fear\w*|gaze\w*|eyes?|sight|vision|illusion\w*|phantom\w*|shadows?|stealth\w*|nightmare\w*|curs\w*|dark\w*|abyss\w*|void|doom\w*|death|souls?|necro\w*)\b/i, 'eye', '#a97dff'],
  [/\b(?:rag\w*|fury|wrath\w*|berserk\w*|frenzy|roars?|battle\w*|war\w*|smash\w*|crush\w*|quakes?|earth|titan\w*)\b/i, 'rage', '#ff5e5e'],
  [/\b(?:silen\w*|sonor\w*|languag\w*|voices?|songs?|shouts?|howls?|echo\w*|resonan\w*|chimes?|words?|speech|chants?|command\w*|runes?|scripts?|seals?)\b/i, 'sound', '#7ec8ff'],
  [/\b(?:smith\w*|forg\w*|craft\w*|hammers?|anvils?|repair\w*|temper\w*|smelt\w*|alchem\w*|cook\w*|brew\w*|tailor\w*|weav\w*|min\w*|gather\w*|apprais\w*|enchant\w*|farm\w*)\b/i, 'forge', '#e6ad52'],
  [/\b(?:heal\w*|cur\w*|holy|light|bless\w*|grace|sanctuary|prayer\w*|reviv\w*|regen\w*|nature|bloom\w*|water|tides?|mend\w*)\b/i, 'heal', '#7bd389'],
];
function skillVisual(s) {
  const hay = `${s.name || ''} ${s.school || ''} ${s.branch || ''}`;
  for (const [re, icon, tone] of SK_RULES) if (re.test(hay)) return { svg: SK_ICONS[icon], tone };
  if (s.kind === 'Ultimate') return { svg: SK_ICONS.star, tone: '#ffd166' };
  if (s.source === 'item') return { svg: SK_ICONS.gear, tone: '#f0a33a' };
  if (s.kind === 'Passive') return { svg: SK_ICONS.rune, tone: s.color || '#a98cff' };
  if (s.source === 'spell') return { svg: SK_ICONS.rune, tone: '#7ec8ff' };
  return { svg: SK_ICONS.blade, tone: s.color || '#c77dff' };
}
function skillData(h) {
  const cat = K.skillCatalog(B, h, st), pts = K.pointsLeft(B, h), all = [], seen = new Set();
  const push = (s) => {
    const k = K.norm(s.name);
    if (!k || seen.has(k)) return;
    seen.add(k);
    const isPassive = s.kind === 'Passive';
    const isGear = s.source === 'item' || !!s.item;
    const rawCost = s.hasCost && s.cost && !/^story cost$/i.test(s.cost) ? fmtCost(s.cost) : '';
    const costDisplay = isPassive ? 'Passive' : rawCost;
    const costCls = isPassive ? 'pas' : costKind(costDisplay);
    const origin = s.className || (s.school ? `${s.school} · Tier ${s.tier}` : s.source === 'item' ? 'Gear power' : s.branch || 'Story skill');
    all.push({ ...s, key: k, isPassive, isGear, isUlt: s.kind === 'Ultimate', costDisplay, costCls, origin, vis: skillVisual(s) });
  };
  for (const g of cat.groups) for (const s of g.skills) push(s);
  for (const s of cat.custom) push(s);
  const craftsList = h?.crafts || [];
  const counts = {
    all: all.length,
    active: all.filter((s) => !s.isPassive).length,
    passive: all.filter((s) => s.isPassive).length,
    gear: all.filter((s) => s.isGear).length,
    craft: craftsList.length,
  };
  const filtered = skTab === 'active' ? all.filter((s) => !s.isPassive)
    : skTab === 'passive' ? all.filter((s) => s.isPassive)
    : skTab === 'gear' ? all.filter((s) => s.isGear)
    : all;
  return { cat, pts, all, filtered, craftsList, counts, hasTree: B.classes.length > 0, canonTrees: B.classes.filter((id) => K.classById.has(id)) };
}
const SK_TABS = [['all', 'All'], ['active', 'Active'], ['passive', 'Passive'], ['gear', 'Gear'], ['craft', 'Craft']];
const SK_PER_PAGE = 5;
const tradeKeyOf = (c) => TRADES.find((t) => K.norm(t[0]).includes(K.norm(c.n)) || K.norm(c.n).includes(K.norm(t[0].split(' ')[0])))?.[0] || '';
const skillTile = (s, big = false) => `<span class="og-sk-tile ${big ? 'big' : ''} ${s.isUlt ? 'ult' : ''} ${s.isPassive ? 'pas' : ''}" style="--sc:${s.vis.tone}">${s.vis.svg}<b class="og-sk-lv ${s.rank >= 10 ? 'max' : ''}">Lv${s.rank}</b></span>`;
const craftTile = (c, big = false) => `<span class="og-sk-tile ${big ? 'big' : ''}" style="--sc:${RKC[c.r] || '#e6ad52'}">${SK_ICONS.forge}<b class="og-sk-lv">${c.p}%</b></span>`;
function paginateSkills(items) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / SK_PER_PAGE));
  const page = Math.min(Math.max(1, skPage), pages);
  skPage = page;
  const start = (page - 1) * SK_PER_PAGE;
  const slice = items.slice(start, start + SK_PER_PAGE);
  return { total, pages, page, start, end: start + slice.length, slice };
}
function pagerHtml(P, wide = false) {
  if (P.pages <= 1) return '';
  const nums = [];
  if (P.pages <= 5) {
    for (let i = 1; i <= P.pages; i++) nums.push(i);
  } else {
    const keep = new Set([1, P.pages, P.page - 1, P.page, P.page + 1].filter((n) => n >= 1 && n <= P.pages));
    let prev = 0;
    for (const n of [...keep].sort((a, b) => a - b)) {
      if (prev && n - prev > 1) nums.push('…');
      nums.push(n);
      prev = n;
    }
  }
  const btns = nums.map((n) => (n === '…'
    ? '<span class="og-sk-pdots" aria-hidden="true">…</span>'
    : `<button class="og-sk-pnum ${n === P.page ? 'on' : ''}" data-a="skpage" data-v="${n}" aria-current="${n === P.page ? 'page' : 'false'}" aria-label="Page ${n}">${n}</button>`)).join('');
  return `<div class="${wide ? 'og-skw-pager' : 'og-sk-pager'}" role="navigation" aria-label="Skills pages">
    <span class="og-sk-pinfo">${wide ? `Showing ${P.start + 1}–${P.end} of ${P.total}` : `${P.start + 1}–${P.end} of ${P.total}`}</span>
    <span class="og-sk-pnav">
      <button class="og-sk-parr" data-a="skpage" data-v="${P.page - 1}" ${P.page <= 1 ? 'disabled' : ''} aria-label="Previous page">${wide ? '‹ Prev' : '‹'}</button>
      ${btns}
      <button class="og-sk-parr" data-a="skpage" data-v="${P.page + 1}" ${P.page >= P.pages ? 'disabled' : ''} aria-label="Next page">${wide ? 'Next ›' : '›'}</button>
    </span>
  </div>`;
}

function renderSkillsPanel(h) {
  const D = skillData(h);
  const tab = SK_TABS.some(([k]) => k === skTab) ? skTab : 'all';
  const skRow = (s) => {
    const on = skOpen === s.key;
    const subTag = s.costDisplay && !s.isPassive
      ? `<span class="og-sk-ctag ${s.costCls}">${esc(s.costDisplay)}</span>`
      : s.isUlt ? '<span class="og-sk-ctag ult">Ultimate</span>'
      : s.source === 'item' ? '<span class="og-sk-ctag item">Gear</span>'
      : s.school ? `<span class="og-sk-ctag mp">${esc(s.school)}</span>`
      : s.className ? `<span class="og-sk-ctag cls" style="--cc:${s.color}">${esc(s.className)}</span>` : '';
    const acts = [
      !s.isPassive ? `<button class="og-pbtn primary" data-a="use" data-n="${esc(s.name)}">Use</button>` : '',
      s.canRaise !== false && D.pts > 0 && s.rank < 10 ? `<button class="og-pbtn" data-a="sharpen" data-n="${esc(s.name)}">Raise to Lv ${s.rank + 1} (1 pt)</button>` : '',
      s.handRank > 0 && s.rank > 1 ? `<button class="og-pbtn subtle" data-a="unsharpen" data-n="${esc(s.name)}">Lower</button>` : '',
      s.school ? `<button class="og-pbtn subtle" data-a="book" data-v="spells" data-n="${esc(s.school)}">Spellbook ›</button>` : '',
      s.classId ? `<button class="og-pbtn subtle" data-a="tree" data-id="${esc(s.classId)}">Tree ›</button>` : '',
    ].filter(Boolean).join('');
    const meta = [s.origin, s.unlockLv ? `from Lv ${s.unlockLv}` : '', s.item ? `gear: ${s.item}` : ''].filter(Boolean).join(' · ');
    return `<div class="og-sk-item ${on ? 'on' : ''}">
      <div class="og-sk-row">
        <button class="og-sk-lead" data-a="skrow" data-k="${esc(s.key)}" aria-expanded="${on}">
          ${skillTile(s)}
          <span class="og-sk-name"><b>${esc(s.name)}</b>${subTag ? `<span class="og-sk-sub">${subTag}</span>` : ''}</span>
        </button>
        <span class="og-sk-rk ${s.rank >= 10 ? 'max' : ''}">Lv ${s.rank}</span>
        ${s.isPassive ? '<span class="og-sk-pas">Passive</span>' : `<button class="og-sk-use" data-a="use" data-n="${esc(s.name)}" title="Write “I use ${esc(s.name)}.” into the message box">Use</button>`}
      </div>
      ${on ? `<div class="og-sk-drop">
        <div class="og-sk-mbar"><span>Mastery</span><i class="og-sk-mtrack"><u style="width:${s.rank * 10}%"></u></i><b>${s.rank >= 10 ? 'MAX' : `${s.rank}/10`}</b></div>
        <p>${esc(s.hasDesc ? s.desc : 'Learned or awakened in this story.')}</p>
        ${meta ? `<small>${esc(meta)}</small>` : ''}
        ${acts ? `<div class="og-sk-acts">${acts}</div>` : ''}
      </div>` : ''}
    </div>`;
  };
  const craftRow = (c) => `<button class="og-sk-crow" data-a="book" data-v="trades" data-n="${esc(tradeKeyOf(c))}">
    ${craftTile(c)}
    <span class="og-sk-name"><b>${esc(c.n)}</b><small style="color:${RKC[c.r] || 'var(--dim)'}">${esc(c.r)}</small></span>
    <span class="og-sk-cprog"><i class="og-sk-mtrack"><u style="width:${c.p}%;background:${RKC[c.r] || 'var(--gold)'}"></u></i><small>${c.p}%</small></span>
  </button>`;

  const tabBar = `<div class="og-pseg og-sk-seg" role="tablist" aria-label="Skill categories">${SK_TABS.map(([id, lbl]) => {
    const cnt = D.counts[id];
    return `<button role="tab" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}${!cnt && id !== 'all' ? ' zero' : ''}" data-a="sktab" data-v="${id}">${lbl}${cnt ? `<em>${cnt}</em>` : ''}</button>`;
  }).join('')}</div>`;

  let listHtml = '';
  if (tab === 'craft') {
    if (D.craftsList.length) {
      const P = paginateSkills(D.craftsList);
      listHtml = `<div class="og-pbox og-sk-tbl"><div class="og-sk-thead craft"><span>Trade</span><span>Mastery</span></div>${P.slice.map(craftRow).join('')}${pagerHtml(P, false)}</div>`;
    } else {
      listHtml = `<div class="og-pbox"><div class="og-psec"><p class="og-psub">No trades learned yet. Blacksmithing, cooking, alchemy and tailoring appear here once you pick them up.</p><div class="og-give"><button class="og-pbtn" data-a="book" data-v="trades">🍲 Browse trades &amp; recipes</button></div></div></div>`;
    }
  } else if (!D.filtered.length) {
    const msg = !D.all.length
      ? 'No skills recorded yet. Skills from your class, story windows, and the World State HUD appear here automatically.'
      : tab === 'passive' ? 'No passive skills recorded yet.'
      : tab === 'gear' ? 'No gear-granted or weapon-linked skills yet.'
      : 'No active skills in this view.';
    listHtml = `<div class="og-pbox"><div class="og-psec"><p class="og-psub">${msg}</p></div></div>`;
  } else {
    const P = paginateSkills(D.filtered);
    listHtml = `<div class="og-pbox og-sk-tbl">
      <div class="og-sk-thead"><span>Skill</span><span>Lv</span><span>Action</span></div>
      <div class="og-sk-rows">${P.slice.map(skRow).join('')}</div>
      ${pagerHtml(P, false)}
    </div>`;
  }

  return `<div class="og-pstack">
    <div class="og-sk-bar">
      <div class="og-sk-barl">
        <span class="og-pst">Skills<em class="og-pscnt">${D.all.length}</em></span>
        ${D.pts ? `<span class="og-ptag gold">🌳 ${D.pts} pt${D.pts === 1 ? '' : 's'}</span>` : ''}
      </div>
      <div class="og-sk-barr">
        ${D.hasTree ? '<button class="og-pbtn subtle" data-a="tree" title="Open skill tree">🌳 Tree</button>' : ''}
        <button class="og-pbtn" data-a="skills" title="Open full Skills window">⤢ Window</button>
      </div>
    </div>
    ${tabBar}
    ${listHtml}
    <div class="og-pcmd og-sk-foot ${D.hasTree ? 'three' : 'two'}">
      <button data-a="book" data-v="spells">📖<span>Spellbook</span></button>
      <button data-a="book" data-v="trades">🍲<span>Trades</span></button>
      ${D.hasTree ? '<button data-a="tree">🌳<span>Trees</span></button>' : ''}
    </div>
  </div>`;
}

function skillsWin() {
  const h = st.head;
  if (!h) return `<div class="og-skw"><div class="og-skw-empty">${none('Your skills appear with the first scene.')}</div></div>`;
  const D = skillData(h);
  const tab = SK_TABS.some(([k]) => k === skTab) ? skTab : 'all';
  const mastered = D.all.filter((s) => s.rank >= 10).length;
  const classPills = B.classes.map((id) => `<button class="og-skw-cls" style="--cc:${clsColor(id)}" data-a="tree" data-id="${esc(id)}" title="Open ${esc(clsName(id))} tree"><i class="dot"></i>${esc(clsName(id))}</button>`).join('');

  const topHtml = `<header class="og-skw-top">
    <div class="og-skw-title">
      <h2><i>⚔</i>Skills</h2>
      <span class="og-cx-meta">${D.all.length} skill${D.all.length === 1 ? '' : 's'}</span>
      ${D.pts ? `<span class="og-skw-pts">🌳 ${D.pts} skill point${D.pts === 1 ? '' : 's'}</span>` : ''}
      ${classPills ? `<div class="og-skw-clss">${classPills}</div>` : ''}
    </div>
  </header>`;

  const tabsHtml = `<nav class="og-skw-tabs" role="tablist" aria-label="Skill categories">
    <div class="og-skw-tlist">${SK_TABS.map(([id, lbl]) => {
      const cnt = D.counts[id];
      return `<button role="tab" aria-selected="${tab === id}" class="og-skw-tab ${tab === id ? 'on' : ''}${!cnt && id !== 'all' ? ' zero' : ''}" data-a="sktab" data-v="${id}"><span>${lbl}</span><em>${cnt}</em></button>`;
    }).join('')}</div>
    <div class="og-skw-jumps">
      <button class="og-skw-jbtn" data-a="book" data-v="spells">📖 Spellbook</button>
      ${D.hasTree ? '<button class="og-skw-jbtn gold" data-a="tree">Trees →</button>' : ''}
    </div>
  </nav>`;

  let bodyHtml = '';
  if (tab === 'craft') {
    if (D.craftsList.length) {
      const P = paginateSkills(D.craftsList);
      const rows = P.slice.map((c) => `<button class="og-skw-crow" data-a="book" data-v="trades" data-n="${esc(tradeKeyOf(c))}">
        <span class="og-skw-cell1">${craftTile(c, true)}<span class="og-skw-cname"><b>${esc(c.n)}</b><small>Trade proficiency</small></span></span>
        <span class="og-skw-crk" style="color:${RKC[c.r] || 'var(--ink)'}">${esc(c.r)}</span>
        <span class="og-skw-cprog"><i class="og-sk-mtrack"><u style="width:${c.p}%;background:${RKC[c.r] || 'var(--gold)'}"></u></i><b>${c.p}%</b></span>
        <span class="og-skw-open">Codex ›</span>
      </button>`).join('');
      bodyHtml = `<div class="og-skw-craftwrap"><div class="og-skw-thead craft"><span>Trade</span><span>Rank</span><span>Proficiency</span><span>Details</span></div><div class="og-skw-list">${rows}</div>${pagerHtml(P, true)}</div>`;
    } else {
      bodyHtml = `<div class="og-skw-craftwrap"><div class="og-cx-empty"><b>No trades learned yet</b><small>Pick up blacksmithing, cooking, alchemy or tailoring in play, or browse the full trade codex.</small><div class="og-cx-jumps"><button data-a="book" data-v="trades">🍲 Open Trades &amp; recipes</button></div></div></div>`;
    }
  } else {
    const list = D.filtered;
    const P = paginateSkills(list);
    const sel = P.slice.find((s) => s.key === skSel) || list.find((s) => s.key === skSel) || P.slice[0] || null;
    if (sel && sel.key !== skSel) skSel = sel.key;
    const rowHtml = (s) => {
      const on = sel && sel.key === s.key;
      const typePill = s.costDisplay
        ? `<span class="og-sk-ctag ${s.costCls}">${esc(s.costDisplay)}</span>`
        : `<span class="og-sk-ctag">${esc(s.kind || 'Active')}</span>`;
      return `<div class="og-skw-row ${on ? 'on' : ''}">
        <button class="og-skw-pick" data-a="sksel" data-k="${esc(s.key)}">
          <span class="og-skw-cell1">${skillTile(s, true)}<span class="og-skw-cname"><b>${esc(s.name)}</b><small>${esc(s.origin)}</small></span></span>
          <span class="og-skw-cell2">${typePill}</span>
          <span class="og-skw-cell3"><b class="${s.rank >= 10 ? 'max' : ''}">Lv ${s.rank}</b><i class="og-sk-mtrack"><u style="width:${s.rank * 10}%"></u></i></span>
        </button>
        <span class="og-skw-cell4">
          ${s.canRaise !== false && D.pts > 0 && s.rank < 10 ? `<button class="og-skw-up" data-a="sharpen" data-n="${esc(s.name)}" title="Raise ${esc(s.name)} to Lv ${s.rank + 1} (1 pt)">+1</button>` : ''}
          ${s.isPassive ? '<span class="og-sk-pas">Passive</span>' : `<button class="og-sk-use" data-a="use" data-n="${esc(s.name)}" title="Write “I use ${esc(s.name)}.” into the message box">Use</button>`}
        </span>
      </div>`;
    };
    const detailHtml = sel ? (() => {
      const pips = Array.from({ length: 10 }, (_, i) => `<i class="${i < sel.rank ? 'on' : ''}"></i>`).join('');
      const pills = [
        `<span class="og-cx-pill ${sel.isUlt ? 'gold' : ''}">${esc(sel.kind || 'Active')}</span>`,
        sel.costDisplay && !sel.isPassive ? `<span class="og-cx-pill">${esc(sel.costDisplay)}</span>` : '',
        sel.rank >= 10 ? '<span class="og-cx-pill good">MAX Lv 10</span>' : `<span class="og-cx-pill gold">Lv ${sel.rank} / 10</span>`,
      ].filter(Boolean).join('');
      return `<button class="og-cx-mback" data-a="skback">‹ Back to skills</button>
        <div class="og-skw-dhead">
          ${skillTile(sel, true)}
          <div class="og-skw-dtitle">
            <h3>${esc(sel.name)}</h3>
            <div class="og-cx-pills">${pills}</div>
          </div>
        </div>
        <div class="og-skw-mastery">
          <div class="og-pflex-sb"><small class="og-pk gold">Skill Mastery</small><b>${sel.rank >= 10 ? 'Mastered (Lv 10)' : `Level ${sel.rank} of 10`}</b></div>
          <div class="og-skw-pips" aria-label="Level ${sel.rank} of 10">${pips}</div>
          ${(sel.canRaise !== false && D.pts > 0 && sel.rank < 10) || (sel.handRank > 0 && sel.rank > 1) ? `<div class="og-skw-macts">
            ${sel.canRaise !== false && D.pts > 0 && sel.rank < 10 ? `<button class="og-cx-cta" data-a="sharpen" data-n="${esc(sel.name)}">Raise to Lv ${sel.rank + 1} (1 pt)</button>` : ''}
            ${sel.handRank > 0 && sel.rank > 1 ? `<button class="og-cx-cta alt" data-a="unsharpen" data-n="${esc(sel.name)}">Lower to Lv ${sel.rank - 1}</button>` : ''}
          </div>` : ''}
        </div>
        <div class="og-cx-fact wide"><small>Effect</small><p>${esc(sel.hasDesc ? sel.desc : 'Learned or awakened in this story. Use it in play or inspect it in the story to uncover more detail.')}</p></div>
        <div class="og-cx-facts">
          <div class="og-cx-fact"><small>Origin</small><p>${esc(sel.origin)}</p></div>
          ${sel.unlockLv ? `<div class="og-cx-fact"><small>Required Level</small><p>Lv ${sel.unlockLv}</p></div>` : ''}
          ${sel.item ? `<div class="og-cx-fact gold wide"><small>Linked Gear</small><p>${esc(sel.item)}</p></div>` : ''}
        </div>
        <div class="og-skw-dacts">
          ${!sel.isPassive ? `<button class="og-cx-cta" data-a="use" data-n="${esc(sel.name)}">Use skill</button>` : ''}
          ${sel.school ? `<button class="og-cx-cta alt" data-a="book" data-v="spells" data-n="${esc(sel.school)}">📖 Open in Spellbook</button>` : ''}
          ${sel.classId ? `<button class="og-cx-cta alt" data-a="tree" data-id="${esc(sel.classId)}">🌳 Open Class Tree</button>` : ''}
        </div>`;
    })() : '<div class="og-cx-empty"><b>Select a skill</b><small>Pick any row on the left to inspect its rank, effect, and controls.</small></div>';

    bodyHtml = list.length
      ? `<div class="og-skw-split ${skBack ? 'detail-on' : ''}">
          <div class="og-skw-table">
            <div class="og-skw-thead"><span>Skill Name</span><span>Cost / Type</span><span>Level</span><span>Action</span></div>
            <div class="og-skw-list">${P.slice.map(rowHtml).join('')}</div>
            ${pagerHtml(P, true)}
          </div>
          <aside class="og-skw-detail">${detailHtml}</aside>
        </div>`
      : `<div class="og-skw-empty"><div class="og-cx-empty"><b>${!D.all.length ? 'No skills learned yet' : 'No skills in this category'}</b><small>${!D.all.length ? 'Skills from your World State HUD, story windows, and class trees will appear here automatically.' : 'Switch to All or another category tab above.'}</small>${tab !== 'all' ? '<button class="og-cx-reset" data-a="sktab" data-v="all">Show All Skills</button>' : ''}</div></div>`;
  }

  const footHtml = `<footer class="og-skw-foot">
    <span class="og-skw-stat">${D.all.length} total${mastered ? ` · ${mastered} mastered` : ''}${D.pts ? ` · <b>${D.pts} pt${D.pts === 1 ? '' : 's'} to spend</b>` : ''}</span>
    <span class="og-skw-fbtns">
      <button data-a="book" data-v="spells">📖 Spellbook</button>
      <button data-a="book" data-v="trades">🍲 Trades &amp; recipes</button>
    </span>
  </footer>`;

  return `<div class="og-skw">${topHtml}${tabsHtml}<div class="og-skw-body">${bodyHtml}</div>${footHtml}</div>`;
}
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
  const w = W.world(B), now = W.today(h), arc = now == null ? h.arc : W.arcOf(now), span = W.arcSpan(arc), a = K.arcByNo(arc), next = now == null ? null : EVENTS.find((e) => e[4] > now && K.eraOf(e[1]) === W.era(h)), live = now == null ? [] : EVENTS.filter((e) => e[4] <= now && e[5] > now && e[4] >= (w.from ?? 0)), R = W.myRank(st, wd, w), at = W.spots(h), town = W.era(h) === 'R' ? null : TOWNS.find((t) => at.has(t[0]));
  const part = span && now != null ? Math.round((now - span[0]) / Math.max(1, span[1] - span[0]) * 100) : 0;
  const ago = (d) => (d == null || now == null ? '' : now - d < 1 ? 'today' : now - d < 45 ? `${now - d} days ago` : `${Math.round((now - d) / 30)} months ago`);
  const met = w.meets.filter((m) => m.t <= wd.turns).slice(-8).reverse();
  const feast = W.feastAt(now, h.arc) ? { f: W.feastAt(now, h.arc), in: 0 } : W.feastSoon(now ?? 1, h.arc, 21);
  const forecast = next ? (S.spoil ? `Next: <b>${esc(next[0])}</b>, ${W.aboutDate(next[4])}, in about ${next[4] - now} days.` : next[4] - now < 30 ? 'Something is brewing within the month.' : 'Quiet on the great stage. These days are yours.') : '';
  return `<div class="og-pstack">
    <div class="og-pcmd">
      <button data-a="cal" data-v="arcs">${PICO.cal}<span>Calendar</span></button>
      <button data-a="rank">${PICO.crown}<span>Rank</span></button>
      <button data-a="book">${PICO.book}<span>Books</span></button>
    </div>
    <div class="og-pbox navy">
      <div class="og-psec">
        <div class="og-pflex-sb">
          <b class="og-pdate">${now == null ? esc(h.date) : W.dateText(now)}</b>
          ${now != null ? `<span class="og-ptag gold">${esc(cap(W.season(now)))}</span>` : ''}
        </div>
        ${now != null && W.era(h) !== 'R' ? `<small class="og-pratio">${W.ratio(now)} days here = 1 day outside</small>` : ''}
        ${a ? `<div class="og-parc">
          <div class="og-pflex-sb"><span>Arc ${a[0]} · ${esc(a[1])}</span><small>until ${span ? W.aboutDate(span[1]) : 'later'}</small></div>
          <span class="og-ptrack" role="meter" aria-label="How far the arc has gone" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${part}"><i style="width:${part}%"></i></span>
        </div>` : ''}
      </div>
      ${live.length || forecast ? `<div class="og-psec og-pnow">
        ${live.length ? `<div class="og-pflex-sb"><span class="og-pnow-lead"><i class="og-pdot-live"></i><small>Under way:</small><b>${live.slice(0, 3).map((e) => esc(e[0])).join(', ')}</b></span><span class="og-ptag now">now</span></div>` : ''}
        ${forecast ? `<p class="og-pforecast">${forecast}</p>` : ''}
      </div>` : ''}
    </div>
    ${feast || R != null ? `<div class="og-pbox">
      ${feast ? `<button class="og-prow" data-a="cal" data-v="feasts"><div class="og-pmain"><small class="og-pk">Next feast</small><b>${esc(feast.f[2])}</b></div><span class="og-pflex-in"><span class="og-ptag gold">${feast.in ? `in ${feast.in} day${feast.in === 1 ? '' : 's'}` : 'Today'}</span><i class="og-pchev-r">${PICO.chev}</i></span></button>` : ''}
      ${R != null ? `<button class="og-prow" data-a="rank"><div class="og-pmain"><small class="og-pk">World rank</small><b class="og-pval gold">#${nf(R)}</b></div><span class="og-pflex-in"><span class="og-ptag muted">${w.pub === false ? `Anonymous ${w.anon}` : 'Public name'}</span><i class="og-pchev-r">${PICO.chev}</i></span></button>` : ''}
    </div>` : ''}
    ${st.post.length ? `${pshead('Post', st.post.length, `<button class="og-plink" data-a="post">All (${st.post.length}) ›</button>`)}${st.post.slice(-2).reverse().map(postRow).join('')}` : ''}
    ${nameBox(h)}
    ${h.standing?.length ? `${pshead('Reputation', h.standing.length)}<div class="og-reps">${h.standing.map((s) => `<span class="og-rep ${esc(s.v.replace('honored', 'honoured'))}"><b>${esc(s.t)}</b>${esc(s.v)}</span>`).join('')}</div>` : ''}
    ${town ? `<details class="og-pfold"><summary><span class="og-pfold-t">Board and counters of ${esc(town[0])}</span><i class="og-pchev">▾</i></summary><div class="og-pfold-body"><p><b>Bed</b> ${esc(town[1])}</p><p><b>On the counters</b> ${esc(town[2])}</p><p><b>Service</b> ${esc(town[4])}</p>${town[3].split(/;\s*/).map((j) => `<button class="og-quest" data-a="say" data-x="${esc(`At the job board I take the slip: ${j.replace(/[.]$/, '')}. `)}"><em>📌</em><span>${esc(cap(j))}</span></button>`).join('')}</div></details>` : ''}
    ${met.length ? `${pshead('Crossed your path', met.length)}<div class="og-pbox">${met.map((m) => { const p = m.n ? K.whoIs(m.n) : null; return `<${p ? `button data-a="who" data-n="${esc(p.n)}"` : 'div'} class="og-prow">${face(p, m.n || '?', '')}<span class="og-pmain"><b>${esc(m.n || cap(m.who))}</b><small>${esc([m.p, ago(m.d), m.again ? 'met again' : ''].filter(Boolean).join(' · '))}</small></span>${p ? `<i class="og-pchev-r">${PICO.chev}</i>` : ''}</${p ? 'button' : 'div'}>`; }).join('')}</div>` : ''}
    ${wd.traces.length ? `<details class="og-pfold"><summary><span class="og-pfold-t">Things of yours out in the world (${wd.traces.length})</span><i class="og-pchev">▾</i></summary><div class="og-pfold-body"><ul>${wd.traces.slice(-20).reverse().map((t) => `<li>${esc(t.n)}${t.to ? ` → ${esc(t.to)}` : ''} <small>${ago(t.d)}</small></li>`).join('')}</ul></div></details>` : ''}
  </div>`;
};
// ------------------------------------------------------------------ who belongs here, what's yours, your post
const clockText = (s) => { const f = (n) => ({ 0: 'midnight', 24: 'midnight', 12: 'noon' }[n] || `${n}:00`), [a, b] = s.split('-').map(Number); return b - a >= 24 ? 'always' : `${f(a)} to ${f(b)}`; };
function keepers(h) {
  const u = W.usual(h); if (!u) return ''; const at = B.w?.now?.at, hr = W.hourOf(h), inn = new Map((at?.spot === u.spot ? at.in : []).map((p) => [p.n, p])), cast = new Set(h.cast.map((c) => c.who?.n)), R = u.rows.filter((r) => K.whoIs(r[4]));
  if (!R.length) return ''; const on = (r) => { const [a, b] = r[5].split('-').map(Number); return hr == null || b - a >= 24 || (a < b ? hr >= a && hr < b : hr >= a || hr < b); };
  return `${pshead(`${esc(cap(u.spot))} · who belongs here`, R.length)}<div>${R.slice(0, 6).map((r) => { const p = K.whoIs(r[4]), y = inn.has(r[4]) || cast.has(p.n); return `<button class="og-keep ${y ? 'in' : ''}" data-a="who" data-n="${esc(p.n)}">${face(p, p.n)}<span><b>${esc(p.n)}</b><small>${y ? `in: ${esc(r[6])}` : `${on(r) ? { a: 'nearly always', o: 'often', s: 'now and then' }[r[7]] : 'not at this hour'}, ${clockText(r[5])}`}</small></span></button>`; }).join('')}</div>`;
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
const CROWN = '<svg class="og-pod-crown" viewBox="0 0 44 26" aria-hidden="true"><path d="M5 23 2 7l10 7L22 2l10 12 10-7-3 16z"/></svg>';
const BANDS = [[10, 'Top ten'], [100, 'Top hundred'], [1000, 'Top thousand'], [Infinity, 'Everybody else']];
function ranking() {
  const w = W.world(B), h = st.head; if (!h) return none('The board lights up with the first scene.');
  const pid = K.playerIdentity(h, ctx()?.name1);
  const b = W.board(st, wd, w, pid.rank), an = W.anonNo(w, chatId());
  /** What a place on the podium and a row have in common. */
  const look = (r) => {
    const anon = /^Anonymous/.test(r.n), hid = W.behind(r.n), p = r.me ? h.me : hid ? null : K.whoIs(r.n);
    return { cls: `${r.me ? 'me' : ''} ${anon ? 'anon' : ''}`, pic: anon ? '<span class="og-face og-letter">?</span>' : r.me && !p ? userPic('', r.n) : face(p, r.n, ''),
      name: (c = '') => (p ? `<button class="og-link ${c}" data-a="who" data-n="${esc(p.n)}">` : `<span class="${c}">`) + esc(r.n) + (r.me ? ' (you)' : '') + (p ? '</button>' : '</span>'),
      note: hid && S.spoil ? `<small>${hid[1] === 'open' ? `${esc(hid[0])}.` : `<b>${esc(hid[0])}.</b> ${esc(hid[1])}.`}</small>` : '' };
  };
  const moved = (was, now, far) => (was && was !== now ? `<span class="og-move ${now < was ? 'og-up' : 'og-down'}">${now < was ? '▲' : '▼'} ${far ? `from #${nf(was)}` : nf(Math.abs(was - now))}</span>` : '');
  const podium = b.rows.slice(0, 3).map((r, i) => { const o = look(r); return `<li class="${['gold', 'silver', 'bronze'][i]} ${o.cls}">${i ? '' : CROWN}<span class="og-pod-pic">${o.pic}<i>${r.p}</i></span>${o.name('og-pod-name')}<em>Lv ${r.lv}</em>${o.note}</li>`; }).join('');
  let from = 3;
  const bands = BANDS.map(([to, title]) => {
    const L = b.rows.slice(3).filter((r) => r.p > from && r.p <= to); from = to; if (!L.length) return '';
    const hi = L[0].lv, lo = L[L.length - 1].lv;
    return `<h5>${title}${hi > lo ? `<small>Lv ${hi} to ${lo}</small>` : ''}</h5><ol class="og-board">${L.map((r) => { const o = look(r); return `<li class="${o.cls}"><b class="${r.p > 99999 ? 'long' : ''}">${nf(r.p)}</b>${o.pic}<div>${o.name()}${o.note}</div>${moved(r.was, r.p)}<em>Lv ${r.lv}</em></li>`; }).join('')}</ol>`;
  }).join('');
  if (W.era(h)) return `<h2 class="og-h2">👑 ${W.era(h) === 'R' ? 'Those the world reckons with' : "The testers' list"}</h2><p class="og-none">${esc(b.talk)}</p><ol class="og-board">${b.rows.map((r) => { const o = look(r); return `<li class="${o.cls}"><b>${r.p}</b>${o.pic}<div>${o.name()}</div><em>${r.lv ? `Lv ${r.lv}` : ''}</em></li>`; }).join('')}</ol><p class="og-none">Nobody's place moves by itself here. Levels that aren't stated are our estimate.</p>`;
  return `<h2 class="og-h2">👑 Unified ranking</h2><p class="og-none">${esc(b.talk)}</p><ol class="og-pod">${podium}</ol>
    ${b.rank == null ? '<p class="og-none">NPCs aren\'t ranked. The board counts players only.</p>' : standing(b, w, h, an, moved)}
    ${bands}
    <p class="og-none">Places move after great deeds and turns of the story, not with every message. Levels the novel doesn't state are our estimate.${S.spoil ? '' : ' <button class="og-link" data-a="spoil">Who hides behind the numbers? (spoiler)</button>'}</p>`;
}
/** The player's own card: place, the way to the next round number, and the name others read. */
function standing(b, w, h, an, moved) {
  const hidden = w.pub === false, me = b.rows.find((r) => r.me), standName = me?.n || K.playerIdentity(h, ctx()?.name1).rank, next = W.nextPlace(h.lv, b.rank, h.arc || 1), pct = next ? Math.round(Math.max(0, Math.min(1, (h.lv + (h.xp || 0) / 100 - next.from) / Math.max(1, next.lv - next.from))) * 100) : 100;
  const goal = next && (next.p === 1 ? 'First place' : `Top ${nf(next.p)}`);
  return `<section class="og-stand" aria-label="Your standing"><div class="og-stand-top">${h.me ? face(h.me, h.me.n, 'mid') : userPic('mid', standName)}<div><small>Your standing</small><b>${esc(standName)}</b><small>Level ${h.lv}</small></div><div class="og-stand-no"><b>#${nf(b.rank)}</b>${moved(w.rank?.was, b.rank, true)}</div></div>
    <div class="og-stand-bar"><i style="width:${pct}%"></i></div>
    <div class="og-stand-next">${!next ? '<span>Nobody stands above you.</span>' : h.lv >= next.lv ? `<span><b>${goal}</b> is within reach</span><span>your next great deed counts</span>` : `<span>Next: <b>${goal}</b></span><span>around level ${next.lv}, ${next.lv - h.lv} to go</span>`}</div>
    <div class="og-stand-pub"><div class="og-seg" role="group" aria-label="Your name on the board"><button data-a="pub" data-v="1" aria-pressed="${!hidden}">Show my name</button><button data-a="pub" data-v="0" aria-pressed="${hidden}">Anonymous ${an}</button></div><small>${hidden ? 'Nobody knows it\'s you. Anonymous places get peace.' : 'Shown names get fame, gifts, sponsors and envy.'}</small></div></section>`;
}
// ------------------------------------------------------------------ the calendar: the arcs on one line, the year's feasts on another
let calTab = 'arcs', calEarly = false, calFeast = null;
const calOpen = new Map();                                                          // arcs somebody opened or folded; the others follow the date
const calArt = (k, cls = 'og-tl-art') => (SCENEART[k] == null ? '' : `<i class="${cls}" style="background-image:url('${esc(pic('scenes', k))}')"${SCENEART[k] ? ` title="Picture by ${esc(SCENEART[k])}"` : ''}></i>`);
function calendar() {
  const h = st.head, now = (h && W.today(h)) ?? 1, arcNow = W.arcOf(now), tab = (v, t) => `<button data-a="calview" data-v="${v}" aria-pressed="${calTab === v}">${t}</button>`;
  return `<div class="og-tl"><div class="og-tl-top"><header class="og-cx-top">
      <div class="og-cx-title"><h2><i>🗓</i>${W.dateText(now)}</h2><span class="og-cx-meta">${cap(W.season(now))}</span></div>
      <button class="og-cx-spoil ${S.spoil ? 'on' : ''}" data-a="bookspoil" aria-pressed="${!!S.spoil}" title="Show or hide what is still to come">👁 ${S.spoil ? 'Spoilers ON' : 'Spoilers'}</button>
    </header><div class="og-seg og-tl-tabs" role="group" aria-label="Calendar pages">${tab('arcs', '📜 Arcs')}${tab('feasts', '🏮 Feasts of the year')}</div></div>
    <div class="og-tl-body">${calTab === 'feasts' ? calFeasts(now, arcNow) : calArcs(now, arcNow, W.world(B).from ?? 1)}
    <p class="og-none og-tl-note">Day 1 is the day a certain book was opened. The novel counts in weeks, months and birthdays and names no dates; these are our reckoning from its time skips.</p></div></div>`;
}
/** Without spoilers: only what has begun, and no picture for what nobody was told. */
function calArcs(now, arcNow, from) {
  const by = new Map(), open = (a) => calOpen.get(a) ?? a === arcNow, seen = (e) => S.spoil || e[6] !== 'S';
  const own = K.eraOf(arcNow), fits = (a) => (own === 'R' ? K.eraOf(a) !== 'W' : K.eraOf(a) === own);      // a copy has no past of its own; two hundred years later the old story is history
  EVENTS.forEach((e, i) => { if (!fits(e[1])) return; if (S.spoil ? e[1] <= arcNow + 2 : e[4] <= now) (by.get(e[1]) || by.set(e[1], []).get(e[1])).push([e, i]); });
  if (!by.has(arcNow)) by.set(arcNow, []);
  const early = [...by.keys()].filter((a) => a < arcNow - 2).length;
  const span = (x, y) => `${W.dateOf(x).y === W.dateOf(y).y ? W.aboutDate(x).replace(/ year \d+$/, '') : W.aboutDate(x)} to ${W.aboutDate(y)}`;
  const row = ([e, i]) => {
    const past = e[5] <= now, on = e[4] <= now && !past, text = past ? (e[4] >= from ? e[8] : '') : S.spoil ? e[7] : '';
    return `<li class="${past ? 'past' : on ? 'on' : 'soon'}"><i class="og-tl-dot"></i><div class="og-tl-card">${seen(e) ? calArt(SCENES[i]?.[2]) : ''}<div class="og-tl-text"><small>${W.aboutDate(e[4])}${on ? ' <em>now</em>' : ''}</small><b>${esc(e[0])}</b>${text ? `<p>${esc(text)}</p>` : ''}</div></div></li>`;
  };
  const events = (a, E) => {
    const L = E.map(row), k = E.findIndex(([e]) => e[4] > now);
    if (a === arcNow && !E.some(([e]) => e[4] <= now && e[5] > now)) L.splice(k < 0 ? L.length : k, 0, `<li class="on today"><i class="og-tl-dot"></i><span><b>Today</b> ${W.dateText(now)}${E.length ? '' : '. Nothing has happened yet that anybody would write down.'}</span></li>`);
    return `<ol class="og-tl-line">${L.join('')}</ol>`;
  };
  const arc = ([a, E]) => {
    const s = W.arcSpan(a), later = a > arcNow, pct = later ? 0 : a < arcNow ? 100 : Math.round(Math.max(0, Math.min(1, (now - s[0]) / Math.max(1, s[1] - s[0]))) * 100), done = E.filter(([e]) => e[5] <= now).length;
    const shown = E.filter(([e]) => seen(e)), lead = a === arcNow ? shown.filter(([e]) => e[4] <= now).pop() || (S.spoil ? shown[0] : null) : shown[0], o = open(a);
    const count = later ? 'to come' : a < arcNow ? `${E.length} event${E.length === 1 ? '' : 's'}` : S.spoil ? `${done} of ${E.length} done` : E.length ? `${E.length} so far` : 'just begun';
    return `<section class="og-tl-arc ${later ? 'later' : a === arcNow ? 'here' : ''}"><h3><button data-a="calarc" data-v="${a}" data-o="${o ? 1 : 0}" aria-expanded="${o}">
      <span class="og-tl-medal" style="--p:${pct}"><span>${lead ? calArt(SCENES[lead[1]]?.[2], '') : '⚒'}</span><b><span class="og-tl-sr">Arc </span>${a}</b></span>
      <span class="og-tl-plate"><span><b>${esc(K.arcByNo(a)?.[1] || `Arc ${a}`)}</b><small>${span(...s)}</small></span><em>${count}</em><i aria-hidden="true">${o ? '▾' : '▸'}</i></span></button></h3>${o ? events(a, E) : ''}</section>`;
  };
  return `${early ? `<button class="og-tl-early" data-a="calearly" aria-expanded="${calEarly}">${calEarly ? 'Hide' : 'Show'} ${early} earlier arc${early === 1 ? '' : 's'}</button>` : ''}${[...by].filter(([a]) => calEarly || a >= arcNow - 2).map(arc).join('')}`;
}
/** The next feast large, the year with its lanterns, and the rest in the order they come. */
function calFeasts(now, arcNow) {
  const L = []; for (let i = 0; i < 366; i++) { const f = W.feastAt(now + i, arcNow); if (f && !L.some(([g]) => g === f)) L.push([f, i]); }
  if (!L.length) return none('No feast is known yet.');
  const wait = (d) => (d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d < 60 ? `In ${d} days` : `In about ${Math.round(d / 30.4)} months`), day = (d) => W.dateText(now + d).split(' ').slice(0, 2).join(' ');
  const more = (f) => `<dl><dt>Custom</dt><dd>${esc(cap(f[5]))}.</dd><dt>Eaten</dt><dd>${esc(cap(f[6]))}.</dd>${f[7] && f[7] !== 'none' ? `<dt>Contest</dt><dd>${esc(cap(f[7]))}.</dd>` : ''}<dt>The moment</dt><dd>${esc(cap(f[8]))}.</dd></dl>`;
  const art = (f, cls) => calArt(FEASTART[FEASTS.indexOf(f)], cls), [[f0, d0], ...rest] = L, m0 = W.dateOf(now).m;
  const months = Array.from({ length: 12 }, (_, i) => { const n = L.filter(([f]) => f[1] === i + 1).length, name = W.dateText(W.dayOf(1, i + 1, 1)).split(' ')[1]; return `<li class="${i + 1 === m0 ? 'on' : ''}" aria-label="${name}: ${n || 'no'} feast${n === 1 ? '' : 's'}"><i aria-hidden="true">${'🏮'.repeat(n)}</i><span aria-hidden="true">${name.slice(0, 3)}</span></li>`; }).join('');
  return `<section class="og-tl-next ${d0 ? '' : 'on'}">${art(f0)}<em>${wait(d0)}</em><h3>${esc(f0[2])}</h3><small>${day(d0)} · ${esc(f0[4])}</small>${more(f0)}</section><ol class="og-tl-year">${months}</ol>
    <ol class="og-tl-line feasts">${rest.map(([f, d]) => { const i = FEASTS.indexOf(f), o = calFeast === i; return `<li><i class="og-tl-dot"></i><div class="og-tl-card">${art(f)}<button class="og-tl-text" data-a="calfeast" data-v="${i}" aria-expanded="${o}"><small>${day(d)} <span>${wait(d).toLowerCase()}</span></small><b>${esc(f[2])}</b><span>${esc(cap(f[4]))}</span></button>${o ? more(f) : ''}</div></li>`; }).join('')}</ol>`;
}
const BOOKS = [
  ['spells', '📖', 'Spells', 'Arts & Blood'],
  ['trades', '🍲', 'Trades', 'Arts & Blood'],
  ['peoples', '🧬', 'Peoples', 'Arts & Blood'],
  ['monsters', '🐾', 'Monsters', 'Encounters'],
  ['raids', '👹', 'Raid bosses', 'Encounters'],
  ['dungeons', '🕯', 'Dungeons', 'Encounters'],
  ['arenas', '🏟', 'Arenas', 'Encounters'],
  ['shops', '🏪', 'Shops', 'World & Spoils'],
  ['sets', '🧥', 'Gear sets', 'World & Spoils'],
  ['ach', '🏅', 'Achievements', 'World & Spoils'],
  ['log', '📦', 'Collection', 'World & Spoils'],
];
const BOOK_GROUPS = ['Arts & Blood', 'Encounters', 'World & Spoils'];
const SCHOOL_META = {
  'Plain magic, no element': ['✦', '#7db2ff', 'Plain magic'],
  Fire: ['🔥', '#ff6e4a', 'Fire'],
  Ice: ['❄️', '#6fd6ff', 'Ice'],
  Wind: ['🍃', '#7de0b6', 'Wind'],
  Earth: ['🪨', '#cc9e68', 'Earth'],
  Lightning: ['⚡', '#ffd25a', 'Lightning'],
  Water: ['💧', '#4ea6ff', 'Water'],
  Light: ['☀️', '#ffe184', 'Light'],
  Dark: ['🌑', '#a97dff', 'Dark'],
  Death: ['💀', '#a5b0c4', 'Death'],
  Summoning: ['🔮', '#d88cff', 'Summoning'],
  Illusion: ['🎭', '#f284c6', 'Illusion'],
  Nature: ['🌿', '#7bd389', 'Nature'],
  Blood: ['🩸', '#e85560', 'Blood'],
  'Space and time': ['⏳', '#7f9eff', 'Space & time'],
  'Eastern arts': ['🖌️', '#f2aa68', 'Eastern arts'],
};
const TIER_NAME = { I: 'Tier I · Apprentice', II: 'Tier II · Adept', III: 'Tier III · Master', IV: 'Tier IV · Archmage' };
const SPOIL_BOOKS = new Set(['monsters', 'raids', 'arenas', 'dungeons', 'ach', 'trades']);
const RAID_PIC = {
  'The Labyrinth Guardian': ['beasts', 'awakened-guardian'],
  'The Ancient Weapons': ['scenes', 'golem'],
  Drasion: ['beasts', 'great-demon'],
  'The Mayor of Rats': ['beasts', 'poisonous-rat'],
  'Grandmother Frost': ['scenes', 'storm'],
  'Sir Nobody': ['beasts', 'death-knight'],
  'The Orchard That Walks': ['scenes', 'woods'],
  'Captain Low Tide': ['scenes', 'ghosts'],
  'The Choir': ['scenes', 'undead'],
  'Old Debt': ['scenes', 'hoard'],
  'The Lighthouse': ['scenes', 'eyes'],
  'The Forty-First Winter': ['scenes', 'beasts'],
  "The Understudy's Last Role": ['scenes', 'mirror'],
  'Judge Without Mercy': ['scenes', 'trial'],
  'Quicksilver Sow': ['scenes', 'metal'],
  'The Bridegroom of Glass': ['scenes', 'duel'],
  'Seven Times Seven': ['scenes', 'orc'],
  'The Drowned Parliament': ['beasts', 'skeleton'],
  'Ninefold Wen': ['scenes', 'tea'],
  'Marshal of the Last Trench': ['scenes', 'demonlord'],
  'Mother of Ladders': ['scenes', 'stairs'],
  'Saint of the Broken Scale': ['beasts', 'angel'],
  'Emperor of an Empty Country': ['scenes', 'throne'],
  'The Year Without a Summer': ['scenes', 'dawn'],
  'What the Abyss Kept': ['scenes', 'lastlight'],
  'The Second Draft': ['scenes', 'memory'],
  Nought: ['scenes', 'stars'],
};
const RAID_LOC_PIC = {
  'The Labyrinth Guardian': ['places', 'n-golems-labyrinth'],
  'Elfin Stone': ['places', 'vampire-cities'],
  Belial: ['scenes', 'firepillar'],
  Cray: ['places', 'q-media-kingdom'],
  Berith: ['scenes', 'fortress'],
  Fenrir: ['places', 'vampire-cities'],
  'Grandmother Frost': ['places', 'snow'],
  'Sir Nobody': ['scenes', 'battlefield'],
  'The Orchard That Walks': ['scenes', 'field'],
  'The Choir': ['scenes', 'chapelnight'],
  'Old Debt': ['places', 'reinhardt'],
  'The Lighthouse': ['places', 'beach'],
  'Emperor of an Empty Country': ['places', 'titan'],
  'The Year Without a Summer': ['scenes', 'harvest'],
  'The Second Draft': ['scenes', 'inner'],
  Nought: ['scenes', 'book'],
};
const HABITAT_RULES = [
  [/vampire/i, ['places', 'vampire-cities']],
  [/hell|demon/i, ['places', 'hell']],
  [/asgard|heaven|upper sky/i, ['places', 'asgard']],
  [/abyss/i, ['places', 'abyss']],
  [/chaos mountain/i, ['places', 'q-chaos-mountains']],
  [/snow|frost|winter|ice/i, ['places', 'snow']],
  [/red sea/i, ['places', 'redsea']],
  [/sea|coast|ocean|island|port|tide|ship/i, ['places', 'beach']],
  [/desert|sand|reidan/i, ['places', 'desert']],
  [/east continent|pangea|eastern|hwan|cho/i, ['places', 'pangea']],
  [/empire|titan|imperial/i, ['places', 'titan']],
  [/forest|wood|grove|orchard/i, ['places', 'pines']],
  [/swamp|river|marsh|bog|lake|pond/i, ['scenes', 'river']],
  [/mountain|mine|cave|cavern|pass|ridge|cliff/i, ['places', 'suaz']],
  [/ruin|grave|tomb|crypt|barrow|cemetery|catacomb/i, ['scenes', 'tomb']],
  [/sewer|cellar|drain|under/i, ['scenes', 'sewer']],
  [/labyrinth|maze/i, ['scenes', 'labyrinth']],
  [/dragon/i, ['places', 'q-dragon-bone-reef']],
  [/sky|cloud|high places/i, ['scenes', 'heaven']],
  [/tower/i, ['places', 'eternity']],
  [/chapel|church|temple|vatican|monastery|holy/i, ['places', 'vatican']],
  [/outside|behind|seam|world/i, ['scenes', 'stars']],
  [/field|village|road|farm|town|city|patrian|bairan/i, ['places', 'bairan']],
];
const MONSTER_ART_RULES = [
  [/golem|automaton|construct|colossus/i, ['scenes', 'golem']],
  [/ghost|wraith|spectre|specter|spirit|banshee|phantom/i, ['scenes', 'ghosts']],
  [/ghoul|zombie|lich|undead|corpse|mummy/i, ['scenes', 'undead']],
  [/bat\b|bats\b/i, ['scenes', 'bats']],
  [/cat\b|kitten/i, ['scenes', 'cat']],
  [/orc\b/i, ['scenes', 'orc']],
  [/dragon/i, ['beasts', 'dragon']],
  [/drake/i, ['beasts', 'drake']],
  [/wyvern/i, ['beasts', 'wyvern']],
  [/slime|ooze|jelly/i, ['beasts', 'slime']],
  [/skeleton|bone|skull/i, ['beasts', 'skeleton']],
  [/vampire|bloodsucker/i, ['beasts', 'vampire']],
  [/werewolf/i, ['beasts', 'werewolf']],
  [/rat\b|rats\b/i, ['beasts', 'poisonous-rat']],
  [/worm|wyrm|serpent|snake/i, ['beasts', 'giant-worm']],
  [/angel|seraph|valkyrie/i, ['beasts', 'angel']],
  [/demon|devil|imp\b|fiend/i, ['beasts', 'great-demon']],
  [/phoenix|firebird/i, ['beasts', 'phoenix']],
  [/evil eye|beholder|eye\b/i, ['beasts', 'evil-eye']],
  [/death knight/i, ['beasts', 'death-knight']],
];
const lvRange = (s) => { const n = String(s ?? '').match(/\d+/g)?.map(Number) || []; return n.length ? [n[0], n[1] ?? n[0]] : [0, 0]; };
const lvFirst = (s) => lvRange(s)[0] || 1e9; // unknown level ("?") sorts last
const nearLv = (s, lv) => { const [a, b] = lvRange(s), pad = Math.max(20, Math.round(lv * 0.25)); return a <= lv + pad && b >= Math.max(1, lv - pad); };
const fmtCost = (c) => String(c || '').replace(/^(MP|HP|SP)(\d)/i, '$1 $2');
const costKind = (c) => (/^HP/i.test(c) ? 'hp' : /^SP/i.test(c) ? 'sp' : /^MP/i.test(c) ? 'mp' : '');
const rarityColor = (r) => RC[String(r || '').toLowerCase().split(/\s+/)[0]] || '#b9c0cc';
function habitatArt(text, fallback = null) {
  const s = String(text || '');
  for (const [re, pair] of HABITAT_RULES) if (re.test(s)) return pic(pair[0], pair[1]);
  return fallback ? pic(fallback[0], fallback[1]) : null;
}
function locArtOf(text, arc, fallback = null) {
  const pl = text ? K.readPlace(text, arc) : null;
  if (pl?.known && pl.place?.i?.[0]) return { src: pic('places', pl.place.i[0]), place: pl.place.n };
  return { src: fallback ? pic(fallback[0], fallback[1]) : habitatArt(text), place: null };
}
function monsterArt(m) {
  const bp = K.beastPic(m[0]) || K.beastPic(m[7]);
  if (bp) return pic('beasts', bp);
  const s = `${m[0]} ${m[3] || ''}`;
  for (const [re, pair] of MONSTER_ART_RULES) if (re.test(s)) return pic(pair[0], pair[1]);
  return null;
}
function raidArt(r, arc) {
  const bp = K.beastPic(r[0]);
  if (bp) return { src: pic('beasts', bp), alt: null };
  const who = K.whoIs(r[0]);
  const fp = who ? K.chooseLook(who, arc, false)?.[3] : null;
  if (fp) return { src: pic('faces', fp), alt: null };
  const cur = RAID_PIC[r[0]];
  return { src: cur ? pic(cur[0], cur[1]) : null, alt: null };
}

function book() {
  const h = st.head, lv = h?.lv || 1, q = K.norm(find), has = (...s) => !q || K.norm(s.join(' ')).includes(q);
  const k = BOOKS.some((b) => b[0] === S.book) ? S.book : 'spells';
  const here = h ? W.spots(h) : new Set();
  const nearShop = (s) => [...here].some((p) => p && (K.norm(p).includes(K.norm(s[1])) || K.norm(s[1]).includes(K.norm(p))));
  const knownSpells = new Set(K.openSkills(B).map(K.norm));
  const seenBeastSet = W.seenBeasts(wd || { text: '' });
  const wdText = K.norm(wd?.text || '');
  const seenRaid = (r) => r[1].some((x) => wdText.includes(K.norm(x)));
  const seenDungSet = W.seenNames(wd || { text: '' }, DUNGEONS.map((d) => d[0]));
  const mineTrades = new Map((h?.crafts || []).map((c) => [K.norm(c.n), c]));
  const myTradeOf = (t) => [...mineTrades].find(([n]) => K.norm(t[0]).includes(n) || n.includes(K.norm(t[0].split(' ')[0])))?.[1];
  const curAch = ac || Achievements.readAchievements([], st, wd, lf, nm, W.world(B), null);
  const gotAch = curAch.earned;
  const colItems = [...new Map([...st.loot, ...(h?.gear || []), ...(h?.bag || [])].map((x) => {
    const i = K.itemInfo(String(x).split(/\s*[|·]\s*/).slice(0, 2).join(' (').replace(/ \(([^)]*)$/, ' ($1)'));
    return [K.norm(i.n), i];
  })).values()].filter((i) => i.n);

  // Live counts for rail badges (progress when idle, live match counts across all 11 books while searching)
  const totalSpells = SPELLS.reduce((a, s) => a + s[2].reduce((b, [, L]) => b + L.length, 0), 0);
  const knownSpellCount = SPELLS.reduce((a, s) => a + s[2].reduce((b, [, L]) => b + L.filter((x) => knownSpells.has(K.norm(x[0]))).length, 0), 0);
  const searchCounts = q ? {
    spells: SPELLS.reduce((a, s) => a + s[2].reduce((b, [, L]) => b + L.filter((x) => has(s[0], x[0], x[3])).length, 0), 0),
    trades: TRADES.filter((t) => has(t[0], t[1], t[3], ...t[5])).length,
    peoples: PEOPLES.filter((p) => has(p[0], p[2], p[4], p[5])).length,
    monsters: MONSTERS.filter((m) => (seenBeastSet.has(m[0]) || S.spoil ? has(m[0], m[2], m[5], m[6]) : has(m[2]))).length,
    raids: RAIDS.filter((r) => (seenRaid(r) || S.spoil ? has(r[0], r[3], r[9], r[12]) : has(r[2]))).length,
    dungeons: DUNGEONS.filter((d) => has(d[0], d[2], d[3], ...(seenDungSet.has(d[0]) || S.spoil ? [d[6], d[7]] : []))).length,
    arenas: ARENAS.filter((a) => has(a[0], ...a[1].map((x) => `${x[0]} ${x[1]}`))).length,
    shops: SHOPS.filter((s) => has(...s)).length,
    sets: SETS.filter((s) => has(...s)).length,
    ach: ACHIEVE.filter((a) => (!(/hidden/i.test(a[0]) && !gotAch.has(K.norm(a[1])) && !S.spoil) && has(a[0], a[1], a[2], a[3]))).length + curAch.extra.filter((a) => has(a.name, a.how, a.reward)).length,
    log: colItems.filter((i) => has(i.n, i.r)).length,
  } : null;

  const idleBadges = {
    spells: knownSpellCount ? `✔${knownSpellCount}` : `${totalSpells}`,
    trades: mineTrades.size ? `${mineTrades.size}/${TRADES.length}` : `${TRADES.length}`,
    peoples: `${PEOPLES.length}`,
    monsters: `${seenBeastSet.size}/${MONSTERS.length}`,
    raids: `${RAIDS.filter(seenRaid).length}/${RAIDS.length}`,
    dungeons: `${seenDungSet.size}/${DUNGEONS.length}`,
    arenas: `${ARENAS.length}`,
    shops: (() => { const n = SHOPS.filter(nearShop).length; return n ? `${n} here` : `${SHOPS.length}`; })(),
    sets: `${SETS.length}`,
    ach: `${gotAch.size}/${ACHIEVE.length}`,
    log: `${colItems.length}`,
  };

  const crossBookEmpty = (label = 'Nothing matches that filter.') => {
    if (!q) return `<div class="og-cx-empty"><b>${esc(label)}</b>${bookFilter !== 'all' ? '<button class="og-cx-reset" data-a="bfilter" data-v="all">Show all</button>' : ''}</div>`;
    const other = BOOKS.filter(([id]) => id !== k && (searchCounts?.[id] || 0) > 0);
    return `<div class="og-cx-empty"><b>Nothing in ${esc(BOOKS.find((b) => b[0] === k)?.[2] || 'this book')} for “${esc(find)}”.</b>${other.length ? `<small>Found matches in other books:</small><div class="og-cx-jumps">${other.map(([id, ic, nm]) => `<button data-a="book" data-v="${id}">${ic} ${esc(nm)} <em>${searchCounts[id]}</em></button>`).join('')}</div>` : '<small>Try a shorter word or clear the search.</small>'}</div>`;
  };

  const fact = (t, v, cls = '') => (v ? `<div class="og-cx-fact ${cls}"><small>${esc(t)}</small><p>${esc(v)}</p></div>` : '');
  /** The one row of buttons a long book has: all, what the player has met, what suits their level. */
  const pick = (val, label, near) => `<div class="og-cx-filters"><div class="og-seg" role="group" aria-label="What to show">${[['all', 'All'], [val, label], ['near', near]].map(([v, t]) => `<button data-a="bfilter" data-v="${v}" aria-pressed="${bookFilter === v}">${t}</button>`).join('')}</div></div>`;
  const sealed = (msg) => `<div class="og-cx-sealed"><i>🔒</i><b>An empty page</b><p>${esc(msg)}</p>${S.spoil ? '' : '<button data-a="bookspoil">Show spoilers</button>'}</div>`;
  const arcNow = h?.arc || 1;
  const heroHead = ({ title, pills = '', ctas = '', portrait = null, portraitSub = 'Artwork', altPortrait = null, locSrc = null, locLabel = '', locHere = false, mapPlace = null, emblem = '📖', emblemCls = '', titleColor = '', whoName = null }) => {
    const portHtml = portrait
      ? `<button class="og-cx-artbtn" data-a="bookpic" data-src="${esc(portrait)}" data-t="${esc(title)}" data-sub="${esc(portraitSub)}" title="View full picture"><img class="og-cx-art" src="${esc(portrait)}" alt="${esc(title)}"><i>🔍</i></button>`
      : `<span class="og-cx-emblem ${emblemCls}">${emblem}</span>`;
    const altHtml = altPortrait
      ? `<button class="og-cx-altart" data-a="bookpic" data-src="${esc(altPortrait)}" data-t="${esc(title)}" data-sub="Character portrait" title="View character portrait"><img src="${esc(altPortrait)}" alt="${esc(title)} portrait"><span>Portrait</span></button>`
      : '';
    const whoHtml = whoName
      ? `<button class="og-cx-locbtn" data-a="who" data-n="${esc(whoName)}" title="Open character sheet">👤 ${esc(whoName)}</button>`
      : '';
    if (!locSrc) {
      return `<header class="og-cx-dhead">${portHtml}<div class="og-cx-herotxt"><div class="og-cx-hrow"><h2${titleColor ? ` style="color:${titleColor}"` : ''}>${esc(title)}</h2>${ctas}</div><div class="og-cx-pills">${pills}</div></div>${altHtml}</header>`;
    }
    return `<section class="og-cx-hero">
      <div class="og-cx-locimg" style="background-image:url('${esc(locSrc)}')" data-a="bookpic" data-src="${esc(locSrc)}" data-t="${esc(mapPlace || locLabel || title)}" data-sub="Location · ${esc(title)}" title="Click to view full location picture">
        <div class="og-cx-locshade"></div>
        <div class="og-cx-locbar">
          ${locLabel ? `<span class="og-cx-loctag ${locHere ? 'here' : ''}">📍 ${esc(locLabel)}</span>` : '<span></span>'}
          <span class="og-cx-locacts">
            <button class="og-cx-locbtn" data-a="bookpic" data-src="${esc(locSrc)}" data-t="${esc(mapPlace || locLabel || title)}" data-sub="Location · ${esc(title)}" title="View location picture">🖼 Photo</button>
            ${mapPlace ? `<button class="og-cx-locbtn" data-a="home" data-n="${esc(mapPlace)}" title="Open ${esc(mapPlace)} on the map">🗺 Map</button>` : ''}
            ${whoHtml}
          </span>
        </div>
      </div>
      <div class="og-cx-herobody">${portHtml}<div class="og-cx-herotxt"><div class="og-cx-hrow"><h2${titleColor ? ` style="color:${titleColor}"` : ''}>${esc(title)}</h2>${ctas}</div>${pills ? `<div class="og-cx-pills">${pills}</div>` : ''}</div>${altHtml}</div>
    </section>`;
  };

  let meta = '', note = '', filters = '', body = '';

  if (k === 'spells') {
    const allFlat = SPELLS.flatMap((s) => {
      const [ic, col, shortName] = SCHOOL_META[s[0]] || ['✦', '#caa24a', s[0]];
      return s[2].flatMap(([tier, L]) => L.map((x) => ({
        school: s[0], shortName, ic, col, tier, name: x[0], lv: x[1], cost: x[2], desc: x[3], canon: !!x[4],
        known: knownSpells.has(K.norm(x[0])),
      })));
    });
    meta = knownSpellCount ? `${knownSpellCount} of ${totalSpells} known` : `${totalSpells} spells`;
    note = 'Tap a spell to write it into the message box.';
    filters = pick('known', 'Known', 'For my level');

    const passSpell = (sp) => {
      if (bookFilter === 'known' && !sp.known) return false;
      if (bookFilter === 'near' && sp.lv > lv) return false;
      if (q && !has(sp.school, sp.name, sp.desc)) return false;
      return true;
    };
    const matched = allFlat.filter(passSpell);
    const bySchool = new Map(SPELLS.map((s) => [s[0], []]));
    for (const sp of matched) bySchool.get(sp.school)?.push(sp);

    const validSchools = new Set(SPELLS.map((s) => s[0]));
    const autoAll = !!(q || bookFilter !== 'all');
    let activeSchool = bookAt;
    if (activeSchool !== '__all__' && !validSchools.has(activeSchool)) {
      if (autoAll) activeSchool = '__all__';
      else {
        const withKnown = SPELLS.find((s) => s[2].some(([, L]) => L.some((x) => knownSpells.has(K.norm(x[0])))));
        activeSchool = withKnown ? withKnown[0] : SPELLS[0][0];
      }
    } else if (autoAll && activeSchool !== '__all__' && !(bySchool.get(activeSchool)?.length)) {
      activeSchool = '__all__';
    }

    const spellCard = (sp) => {
      const ck = costKind(sp.cost), overLv = !sp.known && sp.lv > lv;
      return `<button class="og-sp-card ${sp.known ? 'known' : overLv ? 'low' : ''}" style="--sc:${sp.col}" data-a="use" data-n="${esc(sp.name)}" title="Write “I use ${esc(sp.name)}.” into the chat box">
        <span class="og-sp-ico" aria-hidden="true"><b>${sp.ic}</b><i class="og-sp-rt">${sp.tier}</i>${sp.known ? '<u class="og-sp-chk">✔</u>' : ''}</span>
        <span class="og-sp-info">
          <span class="og-sp-head"><b>${esc(sp.name)}</b>${sp.canon ? '<em class="og-sp-can" title="Canon spell from the novel">✦</em>' : ''}<span class="og-sp-cast">Cast ↗</span></span>
          <span class="og-sp-tags"><i class="og-sp-lv ${overLv ? 'lock' : ''}">Lv ${sp.lv}</i><i class="og-sp-cost ${ck}">${esc(fmtCost(sp.cost))}</i>${sp.known ? '<i class="og-sp-kn">Known</i>' : ''}</span>
          <small>${esc(sp.desc)}</small>
        </span>
      </button>`;
    };

    const schoolListHtml = `<button class="og-sp-sch all ${activeSchool === '__all__' ? 'on' : ''}" data-a="book" data-n="__all__">
      <span class="og-sp-sico">📚</span><span class="og-sp-snm"><b>All schools</b><small>16 schools combined</small></span><em class="og-sp-scnt">${matched.length}</em>
    </button>${SPELLS.map((s) => {
      const [ic, col, shortName] = SCHOOL_META[s[0]] || ['✦', '#caa24a', s[0]];
      const list = bySchool.get(s[0]) || [], kn = s[2].reduce((a, [, L]) => a + L.filter((x) => knownSpells.has(K.norm(x[0]))).length, 0);
      return `<button class="og-sp-sch ${activeSchool === s[0] ? 'on' : ''} ${!list.length ? 'empty' : ''}" style="--sc:${col}" data-a="book" data-n="${esc(s[0])}">
        <span class="og-sp-sico">${ic}</span>
        <span class="og-sp-snm"><b>${esc(shortName)}</b>${kn ? `<small class="og-ok">${kn} known</small>` : ''}</span>
        <em class="og-sp-scnt">${list.length}</em>
      </button>`;
    }).join('')}`;

    let folioHtml = '';
    if (activeSchool === '__all__') {
      const groups = SPELLS.filter((s) => (bySchool.get(s[0])?.length || 0) > 0);
      folioHtml = groups.length ? groups.map((s) => {
        const [ic, col] = SCHOOL_META[s[0]] || ['✦', '#caa24a'];
        const list = bySchool.get(s[0]);
        return `<section class="og-sp-sec" style="--sc:${col}"><header class="og-sp-sech"><span>${ic}</span><h4>${esc(s[0])}</h4><em>${list.length}</em><button data-a="book" data-n="${esc(s[0])}">Open school ›</button></header><div class="og-sp-grid">${list.map(spellCard).join('')}</div></section>`;
      }).join('') : crossBookEmpty('No spells match those filters.');
    } else {
      const sc = SPELLS.find((s) => s[0] === activeSchool) || SPELLS[0];
      const [ic, col] = SCHOOL_META[sc[0]] || ['✦', '#caa24a'];
      const list = bySchool.get(sc[0]) || [];
      const knTotal = sc[2].reduce((a, [, L]) => a + L.filter((x) => knownSpells.has(K.norm(x[0]))).length, 0);
      const schTotal = sc[2].reduce((a, [, L]) => a + L.length, 0);
      const tiersHtml = sc[2].map(([t]) => {
        const tList = list.filter((sp) => sp.tier === t);
        return tList.length ? `<div class="og-sp-tier"><div class="og-sp-rule"><span>${TIER_NAME[t] || `Tier ${t}`}</span><i></i><em>${tList.length}</em></div><div class="og-sp-grid">${tList.map(spellCard).join('')}</div></div>` : '';
      }).filter(Boolean).join('');
      folioHtml = `<div class="og-sp-banner" style="--sc:${col}">
        <span class="og-sp-bico">${ic}</span>
        <div class="og-sp-btxt"><h3>${esc(sc[0])}</h3><p>${esc(sc[1])}</p></div>
        <div class="og-sp-bstat"><b>${knTotal}/${schTotal}</b><small>known</small><span class="og-sp-bar"><i style="width:${Math.round((knTotal / Math.max(1, schTotal)) * 100)}%"></i></span></div>
      </div>${tiersHtml || crossBookEmpty('No spells in this school match those filters.')}`;
    }

    body = `<div class="og-sp-layout ${bookBack ? 'detail-on' : ''}">
      <aside class="og-sp-schools" aria-label="Spell schools">${schoolListHtml}</aside>
      <section class="og-sp-folio"><button class="og-cx-mback" data-a="bookback">‹ All schools</button>${folioHtml}</section>
    </div>`;

  } else if (k === 'ach') {
    const extra = curAch.extra;
    const cats = [...new Set(ACHIEVE.map((a) => a[0]))];
    const pct = Math.round((gotAch.size / Math.max(1, ACHIEVE.length)) * 100);
    meta = `${gotAch.size} of ${ACHIEVE.length} earned (${pct}%)`;
    note = 'Milestones unlock by themselves, the rest as your story earns them. A few stay hidden until then.';
    filters = `<div class="og-cx-filters"><div class="og-seg" role="group" aria-label="What to show">${[['all', 'All'], ['earned', 'Earned'], ['locked', 'Not yet']].map(([v, t]) => `<button data-a="bfilter" data-v="${v}" aria-pressed="${bookFilter === v}">${t}</button>`).join('')}</div></div>`;

    const extraShown = extra.filter((a) => bookFilter !== 'locked' && has(a.name, a.how, a.reward));
    const groupsHtml = cats.map((g) => {
      const L = ACHIEVE.filter((a) => a[0] === g).filter((a) => {
        const y = gotAch.has(K.norm(a[1])), hid = /hidden/i.test(g) && !y && !S.spoil;
        if (q && (hid || !has(a[0], a[1], a[2], a[3]))) return false;
        return true;
      });
      if (!L.length) return '';
      const earnedInG = ACHIEVE.filter((a) => a[0] === g && gotAch.has(K.norm(a[1]))).length;
      return `<section class="og-ach-sec"><div class="og-sp-rule"><span>${esc(g)}</span><i></i><em>${earnedInG}/${ACHIEVE.filter((a) => a[0] === g).length}</em></div><div class="og-ach-grid">${L.map((a) => {
        const hit = gotAch.get(K.norm(a[1])), y = !!hit, hid = /hidden/i.test(g) && !y && !S.spoil;
        const srcBadge = y ? `<span class="og-ach-src ${hit.source}">${hit.source === 'auto' ? 'Auto' : 'Story'}</span>` : '';
        return `<div class="og-ach-card ${y ? 'on' : ''} ${hid ? 'hid' : ''}"><span class="og-ach-ico">${y ? '🏅' : hid ? '❓' : '○'}</span><div><div class="og-ach-top"><b>${hid ? '???' : esc(a[1])}</b>${srcBadge}</div><small>${hid ? 'Hidden until you do it.' : esc(y && hit.how ? hit.how : a[2])}</small>${!hid && a[3] ? `<em>${esc(a[3])}</em>` : ''}</div></div>`;
      }).join('')}</div></section>`;
    }).filter(Boolean).join('');

    const extraHtml = extraShown.length ? `<section class="og-ach-sec"><div class="og-sp-rule"><span>Of your own making</span><i></i><em>${extraShown.length}</em></div><div class="og-ach-grid">${extraShown.map((a) => `<div class="og-ach-card on"><span class="og-ach-ico">✦</span><div><div class="og-ach-top"><b>${esc(a.name)}</b><span class="og-ach-src story">Story</span></div>${a.how ? `<small>${esc(a.how)}</small>` : ''}${a.reward ? `<em>${esc(a.reward)}</em>` : ''}</div></div>`).join('')}</div></section>` : '';

    const bonusChips = [
      ...Object.entries(curAch.bonuses.stats).map(([sk, sv]) => `<span class="og-ach-chip stat">${esc(sk)} +${sv}</span>`),
      ...(curAch.bonuses.free ? [`<span class="og-ach-chip stat">+${curAch.bonuses.free} free stat pts</span>`] : []),
      ...curAch.bonuses.titles.map((t) => `<span class="og-ach-chip title">🏷 Title: ${esc(t.name)}</span>`),
      ...curAch.bonuses.perks.map((p) => `<span class="og-ach-chip perk" title="${esc(p.achName)}">${esc(p.text)}</span>`),
    ];
    const bonusBar = bonusChips.length ? `<div class="og-ach-bonuses"><small>Active perks &amp; bonuses</small><div>${bonusChips.join('')}</div></div>` : '';

    body = `<div class="og-cx-gridwrap"><div class="og-ach-prog"><span><b>${gotAch.size}</b> / ${ACHIEVE.length} standard achievements earned${extra.length ? ` · +${extra.length} unique` : ''}</span><span class="og-sp-bar"><i style="width:${pct}%"></i></span></div>${bonusBar}${extraHtml}${groupsHtml || crossBookEmpty('No achievements match those filters.')}</div>`;

  } else if (k === 'log') {
    const RARITIES = ['Myth', 'Legendary', 'Unique', 'Epic', 'Rare', 'Normal', 'Other'];
    const rOf = (i) => (/^(?:myth|legendary|unique|epic|rare|normal)$/i.test(i.r) ? cap(i.r.toLowerCase()) : 'Other');

    meta = `${colItems.length} recorded`;
    note = 'Everything found, worn or made in this story.';

    const shown = RARITIES.map((r) => {
      const L = colItems.filter((i) => rOf(i) === r && has(i.n, i.r));
      if (!L.length) return '';
      const col = RC[r.toLowerCase()] || '#b9c0cc';
      return `<section class="og-ach-sec"><div class="og-sp-rule" style="--sc:${col}"><span style="color:${col}">${r === 'Other' ? 'Other things' : r}</span><i></i><em>${L.length}</em></div><div class="og-col-grid">${L.map((i) => `<div class="og-col-card" style="--r:${col}"><span class="og-col-ico">${kit(i.n, i.i?.[0])}</span><div><b>${esc(i.n)}</b><small>${esc([i.r || 'Item', i.i?.[0]].filter(Boolean).join(' · '))}</small></div></div>`).join('')}</div></section>`;
    }).filter(Boolean).join('');

    body = `<div class="og-cx-gridwrap">${shown || (colItems.length ? crossBookEmpty('No items match that filter.') : '<div class="og-cx-empty"><b>Nothing yet</b><small>What you find, make or wear is listed here.</small></div>')}</div>`;

  } else {
    // Master-detail codex layout for: monsters, raids, peoples, arenas, trades, shops, dungeons, sets
    let entries = [];

    if (k === 'monsters') {
      const metCnt = seenBeastSet.size;
      meta = `${metCnt} of ${MONSTERS.length} met`;
      note = 'A page fills when you have met the creature.';
      filters = pick('met', 'Met', 'Near my level');
      entries = MONSTERS.filter((m) => {
        const s = seenBeastSet.has(m[0]) || S.spoil;
        if (bookFilter === 'met' && !seenBeastSet.has(m[0])) return false;
        if (bookFilter === 'near' && !nearLv(m[1], lv)) return false;
        return s ? has(m[0], m[2], m[5], m[6]) : has(m[2], m[1]);
      }).sort((a, b) => lvFirst(a[1]) - lvFirst(b[1]) || a[0].localeCompare(b[0])).map((m) => {
        const met = seenBeastSet.has(m[0]), open = met || S.spoil, art = open ? monsterArt(m) : null, loc = locArtOf(m[2], arcNow);
        return {
          id: m[0], title: open ? m[0] : '???', sub: `Lv ${m[1]} · ${m[2]}`,
          thumb: art, badge: `Lv ${lvRange(m[1])[0] || '?'}`,
          cls: `${met ? 'mine' : open ? '' : 'shut'}`, tag: met ? '✔' : open ? '' : '🔒',
          detail: () => open
            ? `${heroHead({ title: m[0], portrait: art, portraitSub: `Monster · Lv ${m[1]}`, locSrc: loc.src, locLabel: m[2], mapPlace: loc.place, emblem: '🐾', pills: `<span class="og-cx-pill gold">Lv ${esc(m[1])}</span>${!loc.src ? `<span class="og-cx-pill">${esc(m[2])}</span>` : ''}${met ? '<span class="og-cx-pill good">✔ Encountered</span>' : '<span class="og-cx-pill spoil">Spoiler preview</span>'}` })}
               <div class="og-cx-facts">${fact('Appearance', m[3], 'wide')}${fact('Before it strikes', m[4], 'warn')}${fact('Weak to', m[5], 'good')}${fact('Drops', m[6])}${fact('Bigger cousin', m[7])}${fact('Its own day', m[8], 'wide')}</div>`
            : `${heroHead({ title: 'Not met yet', locSrc: loc.src, locLabel: m[2], mapPlace: loc.place, emblem: '❓', emblemCls: 'shut', pills: `<span class="og-cx-pill gold">Lv ${esc(m[1])}</span>${!loc.src ? `<span class="og-cx-pill">${esc(m[2])}</span>` : ''}` })}${sealed('You have not met this one yet.')}`,
        };
      });

    } else if (k === 'raids') {
      const heardCnt = RAIDS.filter(seenRaid).length;
      meta = `${heardCnt} of ${RAIDS.length} heard of`;
      note = 'How one fights is found out by watching, asking or losing.';
      filters = pick('heard', 'Heard of', 'Near my level');
      entries = RAIDS.filter((r) => {
        const s = seenRaid(r) || S.spoil;
        if (bookFilter === 'heard' && !seenRaid(r)) return false;
        if (bookFilter === 'near' && !nearLv(r[2], lv)) return false;
        return s ? has(r[0], r[3], r[9], r[12]) : has(r[2]);
      }).map((r) => {
        const heard = seenRaid(r), open = heard || S.spoil, art = open ? raidArt(r, arcNow) : { src: null, alt: null };
        const loc = open ? locArtOf(r[3], arcNow, RAID_LOC_PIC[r[0]]) : { src: null, place: null };
        return {
          id: r[0], title: open ? r[0] : '???', sub: `Lv ${r[2]} · ${open ? r[3] : 'somewhere'}`,
          thumb: art.src, badge: `Lv ${lvRange(r[2])[0]}`,
          cls: `${heard ? 'mine' : open ? '' : 'shut'}`, tag: heard ? '✔' : open ? '' : '🔒',
          detail: () => open
            ? `${heroHead({ title: r[0], portrait: art.src, portraitSub: `Raid Boss · Lv ${r[2]}`, altPortrait: art.alt, locSrc: loc.src, locLabel: r[3], mapPlace: loc.place, emblem: '👹', emblemCls: 'danger', pills: `<span class="og-cx-pill danger">Lv ${esc(r[2])}</span>${!loc.src ? `<span class="og-cx-pill">${esc(r[3])}</span>` : ''}${r[5] ? `<span class="og-cx-pill">👥 ${esc(r[5])}</span>` : ''}`, ctas: `<div class="og-cx-ctas"><button class="og-cx-cta" data-a="say" data-x="${esc(`I ask around who'd come along against ${r[0]}. `)}">Gather a party</button></div>` })}
               <div class="og-cx-facts">${fact('Appearance', r[6], 'wide')}</div>
               <div class="og-cx-sec"><h5>Phases</h5><ol class="og-cx-phases">${r[7].map((p, i) => `<li><b>Phase ${i + 1}</b><span>${esc(cap(p))}</span></li>`).join('')}</ol></div>
               ${r[8]?.length ? `<div class="og-cx-sec"><h5>Tells &amp; Signals</h5><div class="og-cx-tells">${r[8].map(([a, b]) => `<div><b>👁 ${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div></div>` : ''}
               <div class="og-cx-facts">${fact('Weak point', r[9], 'good')}${fact('What enrages it', r[10], 'danger')}${fact('Spoils', r[12], 'gold')}${fact('Afterwards', r[13])}</div>
               <details class="og-spoil"><summary>A plan that works (spoiler)</summary><p>${esc(r[11])}</p></details>`
            : `<header class="og-cx-dhead"><span class="og-cx-emblem shut">❓</span><div><h2>Nobody you know of</h2><div class="og-cx-pills"><span class="og-cx-pill danger">Lv ${esc(r[2])}</span></div></div></header>${sealed('Nobody has spoken of this boss yet.')}`,
        };
      });

    } else if (k === 'peoples') {
      const me = W.peopleOf(h);
      meta = `${PEOPLES.length} peoples${me ? ` · You: ${me[0]}` : ''}`;
      note = 'Each has a gift, a flaw and four skills that wake at levels 1, 50, 150 and 300.';
      entries = [...PEOPLES].sort((a, b) => (b === me) - (a === me)).filter((p) => has(p[0], p[2], p[4], p[5])).map((p) => {
        const loc = locArtOf(p[2], arcNow);
        return {
          id: p[0], title: p[0], sub: p[2], thumb: loc.src, badge: '🧬',
          cls: p === me ? 'mine' : '', tag: p === me ? 'YOU' : '',
          detail: () => `${heroHead({ title: p[0], locSrc: loc.src, locLabel: p[2], mapPlace: loc.place, emblem: '🧬', pills: `${!loc.src ? `<span class="og-cx-pill">${esc(p[2])}</span>` : ''}${p === me ? '<span class="og-cx-pill good">✔ Your bloodline</span>' : ''}` })}
            <div class="og-cx-facts">${fact('Look', p[3], 'wide')}${fact('Gift', p[4], 'good')}${fact('Flaw', p[5], 'danger')}</div>
            <div class="og-cx-sec"><h5>In the blood</h5><div class="og-cx-ladder">${p[6].map((s, i) => { const ok = p === me && lv >= W.GIFTAT[i]; return `<div class="og-cx-rung ${ok ? 'on' : ''}"><b>${ok ? '✔' : '○'} Lv ${W.GIFTAT[i]}</b><span>${esc(s)}</span></div>`; }).join('')}</div></div>
            <div class="og-cx-facts">${fact('How others see them', p[7])}${fact('Everyday life', p[8])}${fact('Becoming one', p[9], 'wide')}</div>`,
        };
      });

    } else if (k === 'arenas') {
      const totalFighters = ARENAS.reduce((a, x) => a + x[1].length, 0);
      meta = `${ARENAS.length} yards · ${totalFighters} regulars`;
      note = 'Every rung is somebody with a trick, a fear and a reason to be here tonight.';
      entries = ARENAS.filter((a) => has(a[0], ...a[1].map((x) => `${x[0]} ${x[1]} ${x[3]}`))).map((a) => {
        const loc = locArtOf(a[0], arcNow, ['scenes', 'stadium']);
        return {
          id: a[0], title: a[0], sub: `${a[1].length} regulars`, thumb: loc.src, badge: '🏟', cls: '', tag: `${a[1].length}`,
          detail: () => `${heroHead({ title: a[0], locSrc: loc.src, locLabel: loc.place || a[0], mapPlace: loc.place, emblem: '🏟', pills: `<span class="og-cx-pill gold">${a[1].length} regulars</span>`, ctas: `<div class="og-cx-ctas"><button class="og-cx-cta" data-a="say" data-x="${esc(`I go to the arena, ${a[0]}, and put my name on the board. `)}">Sign up</button><button class="og-cx-cta alt" data-a="say" data-x="${esc(`I go to the arena, ${a[0]}, to watch and to bet. `)}">Watch</button></div>` })}
            <div class="og-cx-roster">${a[1].map((x) => {
              const s = S.spoil || wdText.includes(K.norm(x[1]));
              return `<div class="og-cx-fcard"><div class="og-cx-fhead"><b>${esc(x[1])}</b><span class="og-cx-pill gold">${esc(x[0])}</span><span class="og-cx-pill">Lv ${esc(x[2])}</span></div><p>${esc(cap(x[3]))}.</p>${s ? `<div class="og-cx-fmeta"><span><b>Trick:</b> ${esc(x[4])}</span><span><b>Fears:</b> ${esc(x[5])}</span><span><b>Here for:</b> ${esc(x[6])}</span></div>` : '<small class="og-cx-fshut">🔒 Watch one fight, and you know the trick, the fear and the reason.</small>'}</div>`;
            }).join('')}</div>`,
        };
      });

    } else if (k === 'trades') {
      const learnedCnt = TRADES.filter((t) => !!myTradeOf(t)).length;
      meta = `${TRADES.length} trades${learnedCnt ? ` · ${learnedCnt} learned` : ''}`;
      note = 'Anyone can learn a trade. Yours stand on top.';
      entries = TRADES.filter((t) => has(t[0], t[1], t[3], ...t[5])).sort((a, b) => (!!myTradeOf(b)) - (!!myTradeOf(a))).map((t) => {
        const c = myTradeOf(t), rkIdx = c ? Object.keys(RKC).indexOf(c.r) : -1;
        return {
          id: t[0], title: t[0], sub: c ? `${c.r} · ${c.p}%` : 'Not learned yet', badge: '🍲',
          cls: c ? 'mine' : '', tag: c ? `${c.p}%` : '',
          detail: () => `<header class="og-cx-dhead"><span class="og-cx-emblem">🍲</span><div><h2>${esc(t[0])}</h2><div class="og-cx-pills">${c ? `<span class="og-cx-pill good" style="border-color:${RKC[c.r] || '#7bd389'}">${esc(c.r)} · ${c.p}%</span>` : '<span class="og-cx-pill">Not learned</span>'}</div></div></header>
            ${c ? `<div class="og-cx-prog"><span class="og-sp-bar"><i style="width:${c.p}%;background:${RKC[c.r] || 'var(--gold)'}"></i></span><small>${esc(c.r)} mastery: ${c.p}%</small></div>` : ''}
            <div class="og-cx-facts">${fact('How it works', t[1], 'wide')}${fact('Goes wrong by', t[2], 'warn')}${fact('Teachers', t[3])}</div>
            <div class="og-cx-sec"><h5>Mastery Ranks</h5><div class="og-cx-ladder">${t[4].map((r, i) => { const rk = Object.keys(RKC)[i], col = Object.values(RKC)[i], ok = rkIdx >= i; return `<div class="og-cx-rung ${ok ? 'on' : ''}"><b style="color:${col}">${ok ? '✔ ' : ''}${rk}</b><span>${esc(r)}</span></div>`; }).join('')}</div></div>
            <div class="og-cx-sec"><h5>Craftable &amp; Yield Table</h5><div class="og-cx-tags">${t[5].map((r) => `<span>${esc(r)}</span>`).join('')}</div></div>
            <details class="og-spoil"><summary>The secret (spoiler)</summary><p>${esc(t[6])}</p></details>`,
        };
      });

    } else if (k === 'shops') {
      const hereCnt = SHOPS.filter(nearShop).length;
      meta = `${SHOPS.length} shops${hereCnt ? ` · ${hereCnt} in this town` : ''}`;
      note = 'The ones in your town stand on top.';
      entries = [...SHOPS].filter((s) => has(...s)).sort((a, b) => nearShop(b) - nearShop(a)).map((s) => {
        const isHere = nearShop(s), loc = locArtOf(s[1], arcNow), who = K.whoIs(s[2]), faceFile = who ? K.chooseLook(who, arcNow, false)?.[3] : null;
        return {
          id: s[0], title: s[0], sub: s[1], thumb: faceFile ? pic('faces', faceFile) : loc.src, badge: '🏪', cls: isHere ? 'mine' : '', tag: isHere ? 'HERE' : '',
          detail: () => `${heroHead({ title: s[0], portrait: faceFile ? pic('faces', faceFile) : null, portraitSub: `Shopkeeper · ${s[2]}`, locSrc: loc.src, locLabel: isHere ? `${s[1]} · here now` : s[1], locHere: isHere, mapPlace: loc.place, whoName: who?.n || null, emblem: '🏪', pills: `${!loc.src ? `<span class="og-cx-pill">${esc(s[1])}</span>` : ''}${isHere ? '<span class="og-cx-pill good">📍 Open here</span>' : ''}`, ctas: `<div class="og-cx-ctas"><button class="og-cx-cta" data-a="say" data-x="${esc(isHere ? `I go to ${s[0]} and look at what's on sale. ` : `I set out for ${s[1]}, to a shop called ${s[0]}. `)}">Go there</button></div>` })}
            <div class="og-cx-facts">${fact('Behind the counter', s[2])}${fact('Special', s[4], 'gold')}</div>
            <div class="og-cx-sec"><h5>On the shelves</h5><div class="og-cx-tags">${String(s[3] || '').split(/,\s*/).filter(Boolean).map((x) => `<span>${esc(cap(x))}</span>`).join('')}</div></div>`,
        };
      });

    } else if (k === 'dungeons') {
      const expCnt = seenDungSet.size;
      meta = `${expCnt} of ${DUNGEONS.length} explored`;
      note = 'The names get around. Floors, traps, boss and loot show when you have been inside.';
      filters = pick('met', 'Explored', 'Near my level');
      entries = DUNGEONS.filter((d) => {
        const s = seenDungSet.has(d[0]) || S.spoil;
        if (bookFilter === 'met' && !seenDungSet.has(d[0])) return false;
        if (bookFilter === 'near' && !nearLv(d[1], lv)) return false;
        return has(d[0], d[2], d[3], ...(s ? [d[6], d[7]] : []));
      }).sort((a, b) => lvFirst(a[1]) - lvFirst(b[1]) || a[0].localeCompare(b[0])).map((d) => {
        const explored = seenDungSet.has(d[0]), open = explored || S.spoil;
        const loc = locArtOf(d[2], arcNow, ['scenes', 'dungeon']);
        const bossBp = open ? (K.beastPic(d[6]) || null) : null;
        return {
          id: d[0], title: d[0], sub: `Lv ${d[1]} · near ${d[2]}`, thumb: loc.src, badge: `Lv ${lvRange(d[1])[0] || '?'}`,
          cls: `${explored ? 'mine' : open ? '' : 'shut'}`, tag: explored ? '✔' : open ? '' : '🔒',
          detail: () => `${heroHead({ title: d[0], portrait: bossBp ? pic('beasts', bossBp) : null, portraitSub: `Dungeon Boss · ${d[0]}`, locSrc: loc.src, locLabel: `Near ${d[2]}`, mapPlace: loc.place, emblem: '🕯', pills: `<span class="og-cx-pill gold">Lv ${esc(d[1])}</span>${!loc.src ? `<span class="og-cx-pill">Near ${esc(d[2])}</span>` : ''}${explored ? '<span class="og-cx-pill good">✔ Explored</span>' : ''}`, ctas: `<div class="og-cx-ctas"><button class="og-cx-cta" data-a="say" data-x="${esc(`I ask around about ${d[0]} and how to get there. `)}">Ask about it</button></div>` })}
            <div class="og-cx-facts">${fact('What it is', d[3], 'wide')}</div>
            ${open ? `<div class="og-cx-facts">${fact('Floors', d[4], 'wide')}${fact('Traps', d[5], 'warn')}${fact('Boss', d[6], 'danger')}${fact('Loot', d[7], 'gold')}${fact('Comes back', d[8])}</div>` : sealed('Nobody you know has been inside.')}`,
        };
      });

    } else if (k === 'sets') {
      const ownText = K.norm([...(h?.gear || []), ...(h?.bag || []), ...st.loot].join(' | '));
      const setPieces = (s) => s[2].split(/,\s*/).map((p) => ({ name: p, owned: ownText.includes(K.norm(p.replace(/^(?:the|a) /i, ''))) }));
      const ownedSets = SETS.filter((s) => setPieces(s).some((p) => p.owned)).length;
      meta = `${SETS.length} gear sets${ownedSets ? ` · ${ownedSets} started` : ''}`;
      note = 'Pieces that belong together do more when worn together.';
      entries = SETS.filter((s) => has(...s)).sort((a, b) => setPieces(b).filter((p) => p.owned).length - setPieces(a).filter((p) => p.owned).length).map((s) => {
        const P = setPieces(s), cnt = P.filter((p) => p.owned).length, col = rarityColor(s[1]);
        return {
          id: s[0], title: s[0], sub: `${s[1]}${cnt ? ` · ${cnt}/${P.length} owned` : ''}`, badge: '🧥', color: col,
          cls: cnt ? 'mine' : '', tag: cnt ? `${cnt}/${P.length}` : '',
          detail: () => `<header class="og-cx-dhead" style="--sc:${col}"><span class="og-cx-emblem" style="border-color:${col}">🧥</span><div><h2 style="color:${col}">${esc(s[0])}</h2><div class="og-cx-pills"><span class="og-cx-pill" style="border-color:${col};color:${col}">${esc(s[1])}</span><span class="og-cx-pill ${cnt ? 'good' : ''}">${cnt} / ${P.length} pieces owned</span></div></div></header>
            <div class="og-cx-sec"><h5>Set Pieces</h5><div class="og-cx-pieces">${P.map((p) => `<span class="${p.owned ? 'on' : ''}">${p.owned ? '✔' : '○'} ${esc(p.name)}</span>`).join('')}</div></div>
            <div class="og-cx-sec"><h5>Set Bonuses</h5><div class="og-cx-ladder">${[['2 Pieces', s[4], cnt >= 2], ['4 Pieces', s[5], cnt >= 4], ['Full Set', s[6], cnt >= P.length]].filter(([, v]) => v).map(([t, v, ok]) => `<div class="og-cx-rung ${ok ? 'on' : ''}"><b>${ok ? '✔ ' : ''}${t}</b><span>${esc(v)}</span></div>`).join('')}</div></div>
            <div class="og-cx-facts">${fact('Where found', s[3])}${fact('The catch', s[7], 'warn')}</div>`,
        };
      });
    }

    let sel = entries.find((e) => e.id === bookAt) || entries[0] || null;
    body = entries.length ? `<div class="og-md-layout ${bookBack ? 'detail-on' : ''}">
      <div class="og-cx-list" role="listbox" aria-label="${esc(BOOKS.find((b) => b[0] === k)?.[2] || 'Entries')}">${entries.map((e) => `<button role="option" aria-selected="${e === sel}" class="og-cx-row ${e.cls} ${e === sel ? 'on' : ''}" ${e.color ? `style="--sc:${e.color}"` : ''} data-a="book" data-n="${esc(e.id)}">
        ${e.thumb ? `<img class="og-cx-rimg" src="${esc(e.thumb)}" alt="" loading="lazy">` : `<span class="og-cx-rbadge">${esc(e.badge)}</span>`}
        <span class="og-cx-rtxt"><b>${esc(e.title)}</b><small>${esc(e.sub)}</small></span>
        ${e.tag ? `<em class="og-cx-rtag">${esc(e.tag)}</em>` : ''}
      </button>`).join('')}</div>
      <article class="og-cx-detail"><button class="og-cx-mback" data-a="bookback">‹ Back to list</button>${sel ? sel.detail() : ''}</article>
    </div>` : `<div class="og-cx-gridwrap">${crossBookEmpty()}</div>`;
  }

  const curBook = BOOKS.find((b) => b[0] === k) || BOOKS[0];
  const navHtml = BOOK_GROUPS.map((grp) => `<div class="og-cx-ngrp"><small>${grp}</small>${BOOKS.filter((b) => b[3] === grp).map(([id, ic, nm]) => {
    const cnt = searchCounts ? searchCounts[id] : idleBadges[id];
    const hasHit = searchCounts && searchCounts[id] > 0;
    const noHit = searchCounts && searchCounts[id] === 0 && id !== k;
    return `<button class="og-cx-nbtn ${id === k ? 'on' : ''} ${hasHit ? 'hit' : ''} ${noHit ? 'dim' : ''}" data-a="book" data-v="${id}" aria-current="${id === k ? 'page' : 'false'}"><i>${ic}</i><span>${esc(nm)}</span><em>${esc(cnt)}</em></button>`;
  }).join('')}</div>`).join('');

  return `<div class="og-cx">
    <nav class="og-cx-nav" aria-label="Codex books">${navHtml}</nav>
    <div class="og-cx-main">
      <header class="og-cx-top">
        <div class="og-cx-title">
          <h2><i>${curBook[1]}</i>${esc(curBook[2])}</h2>
          <span class="og-cx-meta">${esc(meta)}</span>
          <p>${esc(note)}</p>
        </div>
        <div class="og-cx-tools">
          <div class="og-cx-search"><i>🔍</i><input class="og-find" data-f placeholder="Search ${esc(curBook[2].toLowerCase())} &amp; all books…" value="${esc(find)}" aria-label="Search books">${find ? '<button class="og-cx-clr" data-a="bookclear" aria-label="Clear search">×</button>' : ''}</div>
          ${SPOIL_BOOKS.has(k) ? `<button class="og-cx-spoil ${S.spoil ? 'on' : ''}" data-a="bookspoil" aria-pressed="${!!S.spoil}" title="Toggle hidden and spoiler entries">👁 ${S.spoil ? 'Spoilers ON' : 'Spoilers'}</button>` : ''}
        </div>
      </header>
      ${filters}
      <div class="og-cx-body">${body}</div>
    </div>
    ${bookPic ? `<div class="og-cx-lb" data-a="bookpicclose" role="dialog" aria-label="${esc(bookPic.t)}"><figure class="og-cx-lbcard" data-a="noop"><button class="og-cx-lbx" data-a="bookpicclose" aria-label="Close picture">×</button><img src="${esc(bookPic.src)}" alt="${esc(bookPic.t)}"><figcaption><b>${esc(bookPic.t)}</b>${bookPic.sub ? `<small>${esc(bookPic.sub)}</small>` : ''}</figcaption></figure></div>` : ''}
  </div>`;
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
const DIALWORD = { satisfy: 'as in Satisfy', centre: 'in the middle', nightmare: 'Nightmare', hell: 'Hell' };
const DIALTIP = {
  soft: 'Kind odds, warnings, wounds close overnight, named favourites survive',
  fair: 'Honest odds — the default; people get hurt and some die',
  brutal: 'Enemies plan, supplies matter, half of uncertain tries fail, favourites die',
  nightmare: 'Nightmare: canon may turn against heroes, bosses punish heals, one slip can cost a friend',
  hell: 'Hell mode: as Nightmare, and death costs a level plus your best item',
};
const DIAL_GROUPS = [
  ['World activity', 'Saved with chat', ['people', 'contact', 'news', 'quests']],
  ['Story & challenge', '', ['story', 'danger', 'levels', 'romance']],
];
function dials() {
  const w = W.world(B), s = W.settingsOf(st.head, w, base());
  return `${DIAL_GROUPS.map(([gt, note, keys]) => `${pshead(gt, null, note ? `<span class="og-psnote">${note}</span>` : '')}<div class="og-pbox">${keys.map((k) => { const [t, d] = DIALS[k], opts = K.SETTING[k]; return `<div class="og-sdial"><div class="og-sdial-top"><b>${t}</b><small>${d}</small></div><div class="og-sdial-seg${opts.length >= 5 ? ' five' : ''}" role="group" aria-label="${t}">${opts.map((v) => `<button data-a="dial" data-k="${k}" data-v="${v}" class="${s[k] === v ? 'on' : ''}" aria-pressed="${s[k] === v}"${k === 'danger' && DIALTIP[v] ? ` title="${esc(DIALTIP[v])}"` : ''}>${esc(cap(DIALWORD[v] || v))}</button>`).join('')}</div></div>`; }).join('')}</div>`).join('')}<p class="og-snote">Saved with this chat. See <b>Modes</b> for tone, playstyle, premise, and campaign focus. Whatever is set: what you write as done is done.</p>`;
}
const MODE_SEL_UI = {
  tone: {
    t: 'Tone',
    opts: {
      dub: ['Dub', 'The anime dub: loud, rude, warm, and suddenly quiet.'],
      slapstick: ['Slapstick', 'A gag in each scene, pride before every fall, playful physics.'],
      serious: ['Serious', 'Dry humour only between people, cold windows, long consequences.'],
      drama: ['Drama', 'Feeling first, slower pace, comedy only as a breath.'],
    },
  },
  mouth: {
    t: 'Language & edge',
    opts: {
      clean: ['Clean', 'Same insults and tempers, no swear words, no bigots.'],
      normal: ['Normal', 'Swears naturally like the dub.'],
      unhinged: ['Unhinged', 'Half-length fuses, louder mouths, outbursts in most scenes.'],
    },
  },
  syswin: {
    t: 'System windows',
    opts: {
      standard: ['Standard', 'Normal blue windows and dry system notices in prose.'],
      quiet: ['Quiet system', 'No system windows in prose, no numbers spoken aloud; header stays.'],
    },
  },
  meters: {
    t: 'Bond meters',
    opts: {
      always: ['Every turn', 'Prints the [BONDS] line at the end of every reply.'],
      quiet: ['On change', 'Prints [BONDS] only when a number actually moves.'],
    },
  },
  agency: {
    t: 'Agency & narration',
    opts: {
      strict: ['Strict', 'Never writes a word, step, thought, or feeling for your character.'],
      balanced: ['Balanced', "Never writes your choices or words, only what your body can't help."],
      storyteller: ['Storyteller', 'Longer novel turns (up to 10 paragraphs); moves you between decisions.'],
    },
  },
  pov: {
    t: 'Perspective',
    opts: {
      standard: ['Standard', 'Default second or third person narration.'],
      first: ['First person', "Written from inside your character's senses; still no choices for you."],
    },
  },
  length: {
    t: 'Reply length',
    opts: {
      normal: ['Normal', 'Two to six paragraphs with full scene detail.'],
      short: ['Short', 'Half the words (1–2 short paragraphs), compact header, cheaper turns.'],
    },
  },
  track: {
    t: 'Canon track',
    opts: {
      linked: ['Linked', 'Canon marches on by its dates with or without you.'],
      isolated: ['Isolated', 'Canon stays separate from your corner of the world.'],
    },
  },
};
const MODE_FLAG_UI = {
  cowriter: ['Co-writer', 'Plan turns in brackets (2–3 choices & costs) before writing.'],
  duo: ['Duo / Party', 'Two or more players in one story with shared hooks.'],
  watch: ['Watch canon', 'Play out a canon scene from a chosen camera; step in any time.'],
  observer: ['Observer', 'No character body — pure camera watching the world run.'],
  reader: ['Reader', "You've read Overgeared — foreknowledge ages as canon bends."],
  npc: ['Born in Satisfy', 'NPC life — no capsule, one life, taxes & faith.'],
  possession: ['Possession', "Wake in another's body with their habits, debts, and maybe voice."],
  monster: ['Monster / Demon', 'On the other side — lair, food chain, heroes raid at dinner.'],
  boss: ['Boss / Dungeon', 'You are the raid — build rooms, hire monsters, outplay parties.'],
  ego: ['Ego weapon', 'A sentient sword, ghost, pet, or hungover window in your head.'],
  loop: ['Time Loop', 'Return on trigger; exact repeats with a twist every 5th loop.'],
  trapped: ['No Logout', 'Trapped in Satisfy — lids stay shut, real pain, the system silent.'],
  producer: ['Producer', 'Run a smithy or shop — stock, apprentice, rival, weekly orders.'],
  guild: ['Guild & Kingdom', 'Lead a guild or realm — hall, morale, tax ballads, crises.'],
  sandbox: ['Sandbox', 'No main quest — build an ordinary life, farm, or business.'],
  slowburn: ['Slow Burn', 'Adult romance focus — shared work, dignified rivals, closed door.'],
  realworld: ['Real World', 'Mostly outside in Seoul — jobs, rent, sleep; Satisfy on screens.'],
  history: ['Age of History', 'Before the players (Age of Myth/Legends) — bend centuries.'],
};
const MODE_FLAG_GROUPS = [
  ['Table & camera', 'Pick any', ['cowriter', 'duo', 'watch', 'observer']],
  ['What you are', 'Premise & twist', ['reader', 'npc', 'possession', 'monster', 'boss', 'ego', 'loop', 'trapped']],
  ["What it's about", 'Campaign focus', ['producer', 'guild', 'sandbox', 'slowburn', 'realworld', 'history']],
];
function modesPanel() {
  const w = W.world(B), m = W.modesOf(st.head, w), s = W.settingsOf(st.head, w, base()), active = W.activeModeList(st.head, w);
  const selBox = (keys) => `<div class="og-pbox">${keys.map((k) => {
    const ui = MODE_SEL_UI[k], cur = m[k], desc = ui.opts[cur]?.[1] || '';
    return `<div class="og-sdial"><div class="og-sdial-top"><b>${esc(ui.t)}</b><small>${esc(desc)}</small></div><div class="og-sdial-seg" role="group" aria-label="${esc(ui.t)}">${K.MODE_SELECT[k].opts.map((v) => {
      const [lbl, tip] = ui.opts[v];
      return `<button data-a="mode" data-k="${k}" data-v="${v}" class="${cur === v ? 'on' : ''}" aria-pressed="${cur === v}" title="${esc(tip)}">${esc(lbl)}</button>`;
    }).join('')}</div></div>`;
  }).join('')}</div>`;
  const presetMatch = (p) => Object.keys(K.MODEDEF).every((k) => m[k] === (k in (p.modes || {}) ? p.modes[k] : K.MODEDEF[k])) && Object.entries(p.set || {}).every(([k, v]) => s[k] === v);
  const activeBar = active.length
    ? `${pshead('Active modes', active.length, '<button class="og-plink" data-a="mclear">Reset all</button>')}<div class="og-pbox"><div class="og-mchips">${active.map((a) => `<button class="og-mchip" data-a="mchip" data-k="${esc(a.k)}" title="Remove ${esc(a.tok)}"><span>${esc(a.tok)}</span><i>×</i></button>`).join('')}</div></div>`
    : '';
  const presets = `<details class="og-mfold"><summary><span>Ready-made mixtures</span><em>${K.MODE_PRESETS.length} presets</em></summary><div class="og-mgrid og-mpresets">${K.MODE_PRESETS.map((p) => {
    const on = presetMatch(p);
    return `<button class="og-mopt${on ? ' on' : ''}" data-a="mpreset" data-id="${esc(p.id)}" aria-pressed="${on}" title="${esc(p.desc)}"><span class="og-mopt-top"><b>${esc(p.name)}</b><i>${on ? '✓' : '▸'}</i></span><small>${esc(p.desc)}</small></button>`;
  }).join('')}</div></details>`;
  const flagSec = MODE_FLAG_GROUPS.map(([gt, note, keys]) => {
    const cnt = keys.filter((k) => m[k]).length;
    return `${pshead(gt, cnt || null, `<span class="og-psnote">${note}</span>`)}<div class="og-mgrid">${keys.map((k) => {
      const [lbl, desc] = MODE_FLAG_UI[k], on = !!m[k];
      return `<button class="og-mopt${on ? ' on' : ''}" data-a="mflag" data-k="${k}" aria-pressed="${on}" title="${esc(desc)}"><span class="og-mopt-top"><b>${esc(lbl)}</b><i>${on ? '✓' : ''}</i></span><small>${esc(desc)}</small></button>`;
    }).join('')}</div>`;
  }).join('');
  return `${activeBar}${presets}
    ${pshead('Voice & tone', null, '<span class="og-psnote">Saved with chat</span>')}${selBox(['tone', 'mouth', 'syswin', 'meters'])}
    ${pshead('How we play')}${selBox(['agency', 'pov', 'length', 'track'])}
    ${flagSec}
    <p class="og-snote">Saved with this chat and synced into the header's <b>Modes</b> line (triggers the matching lorebook rules automatically). Combine any options you like — your word as game master still outranks every switch.</p>`;
}
function plugged() {
  if (ctx()?.lumi) return '';
  const L = Setup.check(ctx()), bad = L.filter((x) => !x.ok), fix = bad.filter((x) => x.fix), a = loaded;
  if (ctx()?.ogHost === 'tavo') return '';
  return `${pshead('SillyTavern', L.length || null, bad.length ? `<span class="og-ptag rose">${bad.length} issue${bad.length === 1 ? '' : 's'}</span>` : L.length ? '<span class="og-ptag green">OK</span>' : '')}<div class="og-pbox">${L.length ? L.map((x) => `<div class="og-prow og-scheck ${x.ok ? 'ok' : 'bad'}"><i>${x.ok ? '✓' : '!'}</i><div class="og-pmain"><b>${esc(x.title)}</b><small>${esc(x.now)}${x.ok ? '' : ` → ${esc(x.want)}. ${esc(x.why)}`}</small></div></div>`).join('') : '<div class="og-pquiet">Open the Overgeared card first.</div>'}${fix.length || undoNote ? `<div class="og-psec og-pflex-in">${fix.length ? `<button class="og-pbtn primary" data-a="plug">${fixing ? 'Working…' : 'Fix it all'}</button>` : ''}${undoNote ? '<button class="og-pbtn subtle" data-a="unplug">Put my old settings back</button>' : ''}</div>` : ''}</div>
    ${fix.some((x) => !x.own) ? '<p class="og-snote">Some of these count for your other chats too. One tap puts them back.</p>' : ''}${a ? `<p class="og-snote">Last turn: ${a.pages} pages of the world, about ${nf(a.tokens)} tokens.${a.missing.length ? ` <b>Not loaded: ${a.missing.map(esc).join(', ')}.</b>${a.over ? ' The room for the lorebook was full.' : ''}` : a.whole.length ? ` Whole in the scene: ${a.whole.map(esc).join(', ')}.` : ''}</p>` : ''}`;
}
const SOUNDS = [['mus', 'Music', 'A piece for the place, the fight and the boss'], ['fx', 'Sound effects', 'Signals: a level, a letter, a secret quest'], ['amb', 'Ambience', 'Rain, taverns, wind, crickets']];
const soundLive = () => !!(S.sound && (S.mus || S.fx || S.amb));
const mixer = () => SOUNDS.filter(([k]) => k !== 'mus' || !Music.state().bare).map(([k, t, d]) => `<div class="og-set og-mix"><label class="og-mix-lbl"><input type="checkbox" data-s="${k}" ${S[k] && S.sound ? 'checked' : ''}><span><b>${t}</b><small>${d}</small></span></label><input type="range" min="0" max="1" step="0.05" value="${S[`v${k}`]}" data-r="v${k}" aria-label="${t}, loudness"></div>`).join('');
const KINDS = [['boss', 'Bosses'], ['fight', 'Fights'], ['place', 'Places'], ['mood', 'Moments']];
const clock = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
function playing() {
  const m = Music.state(), off = !S.sound || !S.mus, why = m.radio ? 'Radio: every piece, shuffled' : m.held ? 'Chosen by you' : 'Chosen by the scene';
  if (m.bare) return '<div><i>♪</i><span><b>Light edition, without the music</b><small>Copy the music folder from the full companion into this one and it plays</small></span></div>';
  const playingNow = !!((m.now || m.loading) && !m.paused && m.awake);
  const head = off ? 'The music is off' : m.now ? esc(m.title) : m.loading ? esc(m.loadingTitle || 'Loading…') : m.error ? 'Could not play music' : 'Starts with your next tap';
  const sub = off ? 'Tick Music to hear it' : m.now ? `${why}${m.paused ? ', paused' : !m.awake ? ', tap to resume' : ''}` : m.loading ? 'Loading…' : m.error ? `${esc(m.error)} · tap ▶ to retry` : '&nbsp;';
  return `<div><i>♪</i><span><b>${head}</b><small>${sub}</small></span></div>${off ? '' : `
    <label class="og-seek"><small data-at>${clock(m.at)}</small><input type="range" min="0" max="${Math.max(1, Math.round(m.len))}" step="1" value="${Math.round(m.at)}" data-seek aria-label="Where in the piece" ${m.now ? '' : 'disabled'}><small>${clock(m.len)}</small></label>
    <div class="og-deck"><button data-a="prev" title="From the start, or the piece before" aria-label="Back">⏮</button><button data-a="pause" data-v="${playingNow ? 'stop' : 'go'}" class="big" title="${playingNow ? 'Pause' : 'Play'}" aria-label="${playingNow ? 'Pause' : 'Play'}">${playingNow ? '❚❚' : '▶'}</button><button data-a="skip" title="Another piece" aria-label="Another piece">⏭</button><button data-a="radio" class="${m.radio ? 'on' : ''}" aria-pressed="${m.radio}">🔀 Radio</button>${m.held ? '<button data-a="auto">Back to the scene</button>' : ''}</div>`}`;
}
/** The slider walks along while the sound box is open, and stands still under a finger. */
let pulling = false;
function walk() { const e = card?.querySelector('[data-seek]'); if (!e || pulling || document.hidden) return; const m = Music.state(); if (!m.now || m.paused) return; e.value = Math.round(m.at); e.parentNode.querySelector('[data-at]').textContent = clock(m.at); }
setInterval(walk, 500)?.unref?.();
function soundbox() {
  const m = Music.state();
  return `<div class="og-snd"><div class="og-now">${playing()}</div>${mixer()}<div class="og-give"><button data-a="mute">${soundLive() ? '🔇 Everything off' : '🔊 Sound on'}</button></div>
    ${m.bare ? '' : `<details data-k="tunes" ${S.tunes ? 'open' : ''}><summary>All ${Object.keys(TRACKS).length} pieces</summary><div class="og-tunes">${KINDS.map(([k, t]) => `<h5>${t}</h5>${Object.entries(TRACKS).filter(([, x]) => x[3] === k).map(([id, x]) => `<button data-a="tune" data-id="${id}" class="${id === m.now ? 'on' : ''}">${esc(x[0])}</button>`).join('')}`).join('')}</div></details>`}</div>`;
}
Music.heard(() => {
  Sound.hush(Music.state().paused);
  const e = card?.querySelector('.og-now'); if (!e || pulling) return;
  const was = card.contains(document.activeElement) && document.activeElement.dataset.a;
  e.innerHTML = playing();
  if (was) e.querySelector(`[data-a="${was}"]`)?.focus({ preventScroll: true });
  const nowId = Music.state().now;
  for (const b of card.querySelectorAll('.og-tunes button[data-id]')) b.classList.toggle('on', b.dataset.id === nowId);
});
const mixed = () => ({ all: S.sound, mus: S.mus, fx: S.fx, amb: S.amb, vmus: S.vmus, vfx: S.vfx, vamb: S.vamb });
function settings() {
  const cur = ['world', 'modes', 'display', 'rules', 'build'].includes(setTab) ? setTab : 'world';
  const modeCnt = W.activeModeList(st.head, W.world(B)).length;
  const sw = (k, t, d, warn = false) => `<label class="og-stog"><span class="og-stog-txt"><b>${t}</b><small>${d}</small></span><span class="og-sw ${warn ? 'warn' : ''}"><input type="checkbox" data-s="${k}" ${S[k] ? 'checked' : ''}><i></i></span></label>`;
  const autoRow = `<label class="og-stog"><span class="og-stog-txt"><b>Spend my points for me</b><small>Stat points go where your class needs them, skill points into new skills first and then into better ones.</small></span><span class="og-sw"><input type="checkbox" data-mine ${B.auto.on ? 'checked' : ''}><i></i></span></label>`;
  const audioList = SOUNDS.filter(([k]) => k !== 'mus' || !Music.state().bare).map(([k, t, d]) => {
    const on = !!(S[k] && S.sound), pct = Math.round((S[`v${k}`] ?? 0.5) * 100);
    return `<div class="og-sslide"><div class="og-sslide-top"><span class="og-stog-txt"><b>${t}</b><small>${d}</small></span><label class="og-sw"><input type="checkbox" data-s="${k}" ${on ? 'checked' : ''}><i></i></label></div><div class="og-sslide-bar ${on ? '' : 'off'}"><input type="range" min="0" max="1" step="0.05" value="${S[`v${k}`]}" data-r="v${k}" aria-label="${t}, loudness"><span class="og-sslide-val" data-rv="v${k}">${pct}%</span></div></div>`;
  }).join('');
  let body = '';
  if (cur === 'world') {
    body = `${plugged()}${dials()}`;
  } else if (cur === 'modes') {
    body = modesPanel();
  } else if (cur === 'display') {
    body = `${pshead('Scene & chat')}<div class="og-pbox">
        ${sw('bg', 'The place behind the chat', 'The background follows where you are.')}
        ${sw('sky', 'Weather', 'Rain, snow, ash and petals over the picture. The story knows about them too.')}
        ${sw('cards', 'Title cards', 'A picture when a new arc, a great event or a new place begins.')}
        ${sw('qfold', 'Answered quests fold up in the chat', 'One line instead of a window. Details stay in Quests; a tap opens it again.')}
        ${ctx()?.lumi ? '' : sw('brief', 'Short headers in the chat', 'Two lines instead of twenty; everything is in this panel. A tap opens one.')}
        ${sw('strip', 'Small faces on messages', 'Shows who was in a scene under the header.')}
      </div>
      ${pshead('Audio')}<div class="og-pbox">${audioList}</div>
      ${pshead('Panel')}<div class="og-pbox"><div class="og-sslide">
        <div class="og-sslide-top"><span class="og-stog-txt"><b>Size of the words</b><small>Pull panel corners to resize; double-tap the top bar to dock it back.</small></span><span class="og-sslide-val" data-rv="size">${Math.round(S.size * 100)}%</span></div>
        <div class="og-sslide-bar"><input type="range" min="0.8" max="1.25" step="0.05" value="${S.size}" data-r="size" aria-label="Size of the words"></div>
      </div></div>`;
  } else if (cur === 'rules') {
    body = `${pshead('Game systems')}<div class="og-pbox">
        ${sw('hud', 'It keeps your sheet', 'Tells the story your skills, points and stats.')}
        ${autoRow}
        ${sw('fate', 'Luck and dexterity decide ratings', 'Rolls the rating of the next loot or craft quietly in the background.')}
        ${sw('clock', 'The story keeps its dates', 'Canon events happen on their days with system notices. Also keeps your world rank.')}
        ${sw('story', 'Satisfy tells you what happened without you', 'On the day a great event ends, wherever you are, a Satisfy Record appears under the reply, for your eyes only. It stays in the chat, so the story remembers it.')}
        ${sw('lines', 'Quests get a hidden plan', 'Plans steps, secrets and rewards out of sight until the quest is over.')}
        ${sw('titles', 'One title worn at a time', 'Keeps all titles under Bag and tells the story only about the worn one.')}
        ${sw('achieve', 'Achievements', 'Milestones are noticed by themselves and the system announces them once. Their titles go to your Bag.')}
      </div>
      ${pshead('Map & spoilers')}<div class="og-pbox">
        ${sw('fog', 'The map starts nearly empty', 'Places appear when you have been there or heard of them.')}
        ${sw('spoil', 'Show spoilers', 'Later looks, coming events, who hides behind an anonymous rank.', true)}
      </div>`;
  } else {
    body = `${pshead('Quick jump')}<div class="og-sjump">
        <button data-a="people" data-v="main"><span>People</span><i>›</i></button>
        <button data-a="guilds" data-v="list"><span>Guilds</span><i>›</i></button>
        <button data-a="map"><span>Maps</span><i>›</i></button>
        <button data-a="yours"><span>Yours</span><i>›</i></button>
      </div>
      ${pshead("This chat's build")}<div class="og-pbox">
        <button class="og-prow" data-a="canon"><div class="og-pmain"><b>Unlock all up to my level</b><small>For playing somebody from the books who already knows their class.</small></div><i class="og-pchev-r">${PICO.chev}</i></button>
        <button class="og-prow" data-a="redo"><div class="og-pmain"><b>Give all skill points back</b><small>Refund spent skill points to re-allocate your tree.</small></div><i class="og-pchev-r">${PICO.chev}</i></button>
        <button class="og-prow" data-a="fresh"><div class="og-pmain"><b>Read it again from the header</b><small>Rebuild your sheet fresh from the chat.</small></div><i class="og-pchev-r">${PICO.chev}</i></button>
      </div>
      <p class="og-snote">The build is saved with this chat.</p>
      ${pshead('Manual classes', B.classes.length)}<div class="og-pbox">
        <div class="og-sadd"><select data-a="noop" class="og-pick" aria-label="Class">${CLASSES.map((c) => `<option value="${c.id}">${esc(c.n)}</option>`).join('')}</select><button class="og-pbtn primary" data-a="addclass">Add</button></div>
        ${B.classes.map((id) => `<div class="og-prow"><b class="og-pmain">${esc(clsName(id))}</b><button class="og-srm" data-a="drop" data-id="${esc(id)}">Remove</button></div>`).join('')}
      </div>`;
  }
  const stabs = [['world', 'World'], ['modes', 'Modes'], ['display', 'Display'], ['rules', 'Rules'], ['build', 'Build']];
  return `<div class="og-set-wrap">
    <div class="og-set-head">
      <div class="og-pflex-sb"><h4>Settings</h4><button class="og-pbtn" data-a="settings">Done</button></div>
      <div class="og-pseg og-set-tabs" role="tablist" aria-label="Settings sections">${stabs.map(([k, l]) => `<button role="tab" aria-selected="${cur === k}" class="${cur === k ? 'on' : ''}" data-a="stab" data-v="${k}">${l}${k === 'world' && holds.length ? '<i class="og-sdot"></i>' : ''}${k === 'modes' && modeCnt ? `<em>${modeCnt}</em>` : ''}</button>`).join('')}</div>
    </div>
    <div class="og-set-body">${body}</div>
  </div>`;
}
let loaded = null, toTabs = false;
/** How far down the tabs stand. On a phone a tapped tab moves up there, so its page gets the whole sheet. */
const tabsAt = (b) => { let n = 0; for (const x of b.children) { if (x.matches('.og-tabs')) return n; n += x.offsetHeight; } return 0; };
function draw() {
  if (!card || !ctx()) return;
  const on = ours() && shown(); card.hidden = !on; bubble.hidden = !ours() || on; bubble.classList.toggle('call', holds.some((x) => x.fix));
  if (on) panel(); if (!ours()) closeOver(); else if (!over.hidden) drawOver();
  strips(); questButtons();                                                                 // the chat keeps its faces, short headers and quest windows while the panel is closed
}
function panel() {
  const h = st.head;
  card.classList.toggle('fold', S.fold); place();
  const top = `<div class="og-top" data-drag><b>⚒ OVERGEARED</b><span><button data-a="sounds" title="Sound" aria-label="Sound" aria-expanded="${!!S.sbox}" class="${S.sbox ? 'on' : ''}">${soundLive() ? '🔊' : '🔇'}</button><button data-a="fold" title="Fold" aria-label="Fold">${S.fold ? '▾' : '–'}</button><button data-a="settings" title="Settings" aria-label="Settings" class="${S.tab === 'settings' ? 'on' : ''}">⚙</button><button data-a="close" title="Close" aria-label="Close">×</button></span></div>${S.sbox && !S.fold ? soundbox() : ''}`;
  const y = card.querySelector('.og-body')?.scrollTop || 0;
  const fix = holds.filter((x) => x.fix), strip = holds.length && S.tab !== 'settings' ? `<div class="og-plug"><span>⚠ ${esc(fix.length ? `${fix.length === 1 ? 'One setting holds' : `${fix.length} settings hold`} the world back` : holds[0].title)}</span>${fix.length ? `<button data-a="plug">${fixing ? 'Working…' : 'Fix it all'}</button>` : ''}<button data-a="settings">Details</button></div>` : '';
  let html;
  if (S.tab === 'settings') html = `${top}<div class="og-body">${settings()}</div>`;
  else if (!h) html = `${top}${strip}<div class="og-hero og-wait" style="background-image:url('${esc(asset('images/keyvisual.webp'))}')"><div class="og-shade"></div><div class="og-where"><h3>Welcome to Satisfy</h3><small>Your HUD appears with the first scene.</small></div></div>`;
  else html = `${top}${strip}<div class="og-body">${hero(h)}${me(h)}<nav class="og-tabs" role="tablist">${tabs().map(([k, t]) => `<button role="tab" aria-selected="${S.tab === k}" class="${S.tab === k ? 'on' : ''}" data-a="tab" data-t="${k}">${t}${k === 'quests' && ql.open.length + ql.offered.length ? `<i class="${ql.offered.length || Object.keys(B.qnew || {}).length ? 'new' : ''}">${ql.open.length + ql.offered.length}</i>` : k === 'news' && S.tab !== 'news' && newsMark() ? '<i class="new">!</i>' : k === 'life' && lifeMark() ? '<i class="late">!</i>' : ''}</button>`).join('')}</nav><div class="og-tab">${(S.tab === 'life' && !lf ? TAB.scene : TAB[S.tab] || TAB.scene)(h)}</div></div>`;
  const ty = card.querySelector('.og-tunes')?.scrollTop || 0;
  if (html !== drawn) { pulling = false; const open = [...card.querySelectorAll('details[open]>summary')].map((x) => x.textContent); card.innerHTML = drawn = html; for (const s of card.querySelectorAll('details>summary')) if (open.includes(s.textContent)) s.parentElement.open = true; const b = card.querySelector('.og-body'); if (b) b.scrollTop = y; const tl = card.querySelector('.og-tunes'); if (tl) tl.scrollTop = ty; }
  if (toTabs) { toTabs = false; const b = card.querySelector('.og-body'); if (b) b.scrollTop = tabsAt(b); }
}

// ------------------------------------------------------------------ the big window: tree, map, person
let mode = null;
/** The big window (skill trees, maps, books) moves and stretches like the panel; on a phone it fills the screen. */
let overWin = null;
/** Where the window stands holds for every page. A size somebody pulled belongs to that page alone; the others open at their own (style.css, --og-page). */
const winGeo = () => { const own = S.wins?.[mode]; return own || S.big ? { ...own, ...S.big } : null; };
const setWinGeo = (g) => { S.big = g && { x: g.x, y: g.y }; S.wins = { ...S.wins }; if (g?.w) S.wins[mode] = g; else delete S.wins[mode]; };
const openOver = (m) => { backTo = m === 'person' && (mode === 'people' || mode === 'guild' || mode === 'rank' || mode === 'cal' || mode === 'post') ? mode : m === 'person' && mode === 'person' ? backTo : null; if (m !== 'map') mountedMapSig = ''; mode = m; over.hidden = false; drawOver(); overWin?.place(); over.querySelector('.og-x')?.focus({ preventScroll: true }); };
const closeOver = () => { globe?.stop(); globe = null; flatFog?.stop(); flatFog = null; mountedMapSig = ''; bookPic = null; if (over) { over.hidden = true; mode = null; } };
function tree() {
  const h = st.head, ids = B.classes; if (!ids.includes(treeId)) treeId = ids[0] || null;
  const tabs = `<button class="og-ttabs-sk" data-a="skills">⚔ Skills</button>${ids.map((id) => `<button aria-pressed="${id === treeId}" class="${id === treeId ? 'on' : ''}" style="--c:${clsColor(id)}" data-a="tree" data-id="${esc(id)}">${esc(clsName(id))}</button>`).join('')}`;
  if (!treeId) return `<h2>Skill tree</h2>${none('No class yet. Say what you are in the story ("I\'m an archer"), or just draw the bow. The tree appears by itself.')}`;
  const c = K.classById.get(treeId), pts = K.pointsLeft(B, h);
  if (!c) return `<div class="og-ttabs">${tabs}</div><h2 style="color:#c77dff">${esc(clsName(treeId))}</h2><p class="og-tdesc">A class no book describes. Its tree grows in play: whenever the story prints a "Skill created" window, a leaf appears here.</p><div class="og-branches"><div class="og-branch" style="--c:#c77dff"><h4>Yours alone</h4>${B.made.map((m) => `<div class="og-node open"><span class="og-gem">✦</span><b>${esc(m.n)}</b><small>${esc([m.kind, m.cost && m.cost.toLowerCase() !== (m.kind || '').toLowerCase() ? m.cost : '', m.e].filter(Boolean).join(' · '))}</small></div>`).join('') || none('Nothing yet.')}</div></div>`;
  const ICON = { A: '⚔', P: '◈', U: '★' };
  const all = c.b.flatMap((x) => x[1]), sel = all.find((s) => s[0] === node);
  const nodes = (L) => [...L].sort((a, b) => a[1] - b[1]).map((s) => { const q = K.skillState(B, h, c.id, s); return `<button class="og-node ${q} ${s[2] === 'U' ? 'ult' : ''} ${s[0] === node ? 'sel' : ''}" data-a="node" data-n="${esc(s[0])}"><span class="og-gem">${q === 'open' ? ICON[s[2]] : q === 'low' ? '🔒' : ICON[s[2]]}</span><b>${esc(s[0])}</b><small>Lv ${s[1]}${s[3] ? ` · ${esc(s[3])}` : ' · passive'}</small>${q === 'open' ? `<i class="og-pips" title="Skill level ${K.rankOf(B, s[0])} of 10"><u style="width:${K.rankOf(B, s[0]) * 10}%"></u></i>` : ''}</button>`; }).join('');
  const say = sel && { open: 'Unlocked', ready: `Costs ${K.skillCost(sel)} point${K.skillCost(sel) > 1 ? 's' : ''}`, low: `Opens at level ${sel[1]}`, poor: `Needs ${K.skillCost(sel)} skill point${K.skillCost(sel) > 1 ? 's' : ''}` }[K.skillState(B, h, c.id, sel)];
  const q = sel && K.skillState(B, h, c.id, sel);
  const done = all.filter((s) => B.skills[c.id]?.includes(s[0])).length;
  return `<div class="og-ttabs">${tabs}</div><header class="og-thead" style="--c:${c.c}"><div><h2>${esc(c.n)}</h2><p>${esc(c.d)}</p><small>${esc(c.r)} class · ${esc(c.st)} · ${c.bars.join(' and ')}${c.h ? ` · in the books: ${esc(c.h)}` : ''}</small></div><div class="og-pts"><b>${pts}</b><small>point${pts === 1 ? '' : 's'}</small><small>${done} of ${all.length} open</small></div></header>
    <div class="og-branches" style="--c:${c.c}">${c.b.map(([n, L]) => `<div class="og-branch"><h4>${esc(n)}</h4>${nodes(L)}</div>`).join('')}</div>
    <footer class="og-tfoot ${sel ? '' : 'idle'}" style="--c:${c.c}">${sel ? `<div><h3>${esc(sel[0])}</h3><p>${esc(sel[4])}</p><small>${{ A: 'Active', P: 'Passive', U: 'Ultimate' }[sel[2]]}${sel[3] ? ` · ${esc(sel[3])}` : ''} · ${say}${sel[5] ? ' · made for this world, not from the books' : ''}${q === 'open' ? ` · skill level ${K.rankOf(B, sel[0])} of 10` : ''}</small></div><div class="og-give">${q === 'ready' ? `<button class="og-main" data-a="unlock" data-n="${esc(sel[0])}">Unlock</button>` : ''}${q === 'open' ? `${sel[2] === 'P' ? '' : `<button class="og-main" data-a="use" data-n="${esc(sel[0])}">Use it</button>`}${K.rankOf(B, sel[0]) < 10 && pts ? `<button data-a="sharpen" data-n="${esc(sel[0])}">Sharpen to Lv ${K.rankOf(B, sel[0]) + 1} (1 point)</button>` : ''}${(B.rkHand?.[K.norm(sel[0])] || 0) > 0 && K.rankOf(B, sel[0]) > 1 ? `<button data-a="unsharpen" data-n="${esc(sel[0])}">Lower to Lv ${K.rankOf(B, sel[0]) - 1}</button>` : ''}<button data-a="relearn" data-n="${esc(sel[0])}">Take the point back</button>` : ''}</div>` : '<p>Pick a skill to read it, unlock it or use it.</p>'}</footer>`;
}
const zoom = { x: 0, y: 0, k: 1 };
const LONLAT = (p) => [p.x * 3.6 - 180, 90 - p.y * 1.8], gv = { lon: 127, lat: 30, k: 1 }; let globe = null, flatFog = null, flatFogHoles = null, homesAll = false, lastFoundPlaces = [], mountedMapSig = '';
const allSeen = () => !S.fog || !!st.head?.me || !st.head;
const seenPlaces = () => (known ??= W.knownPlaces(PLACES, st, wd || { text: '' }));
/** Homes belong to arcs: people move. */
const lived = (p) => { const n = st.head?.arc || 1; return !p.a || !p.h || (n < p.a[0] ? 'later' : n > p.a[1] ? 'past' : true); };
/** The places of the arcs two hundred years on are another Earth's; the maps never mix them. */
const later = () => W.era(st.head) === 'R';
const mapPins = (id) => { const all = allSeen(), seen = all ? null : seenPlaces(), at = st.head?.place; return PLACES.map((p, i) => [p, i]).filter(([p]) => p.m === id && !!p.e === later() && !(p.w && p.m !== 'korea' && p.m !== 'seoul') && !(p.h && lived(p) === 'later' && !(all && S.spoil) && p !== at) && (all || p.c || seen.has(p.n) || p === at)); };
function placeInfo(sel, at) {
  if (!sel) return none(mapId === 'world' ? 'Turn the globe and touch a place. Scroll or pinch to come closer.' : 'Pick a place. Drag to move, scroll or pinch to zoom.');
  const open = allSeen() || !sel.c || seenPlaces().has(sel.n) || sel === at || st.visited?.has(sel.n), told = (st.homes || []).find((x) => K.norm(x.n) === K.norm(sel.n)), past = lived(sel) === 'past', near = sel.c ? homesNear(sel) : [];
  return `${sel.i[0] && open ? `<img src="${esc(pic('places', sel.i[0]))}" alt="${esc(sel.n)}" loading="lazy">` : ''}<h3>${sel.h ? '🏠 ' : ''}${esc(sel.n)}</h3>${told ? `<p><b>Address</b> ${esc([told.where, told.how].filter(Boolean).join('. '))}</p>` : ''}${past ? `<p class="og-none">An old address: they lived here until arc ${sel.a[1]}. Somebody else has the bell now, or nobody.</p>` : ''}${open ? sel.inf.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('') : `<p class="og-none">You've never been here. Everybody knows the name; the rest shows when you land, or hear of it in the story.</p>`}${near.length ? `<p><b>Homes you know here</b></p><div class="og-homes">${near.map(homeBtn).join('')}</div>` : ''}${sel === at ? '' : `<div class="og-give"><button class="og-main" data-a="say" data-x="${esc(sel.m === 'world' ? `I travel to ${sel.n}. ` : `I set out for ${sel.n}.`)}">Travel there</button></div>`}${sel.sec.length && open ? `<details class="og-spoil"><summary>Secrets and later days (spoilers)</summary>${sel.sec.map(([t, v]) => `<p><b>${esc(t)}</b> ${esc(v)}</p>`).join('')}</details>` : ''}`;
}
const homeBtn = (p) => `<button data-a="home" data-n="${esc(p.n)}">🏠 ${esc(p.n)}${lived(p) === 'past' ? ' <small>(old address)</small>' : ''}</button>`;
/** The homes whose address the player has, or all of them without fog. */
const homesKnown = () => { const all = allSeen(), s = all ? null : seenPlaces(); return PLACES.filter((p) => p.h && !p.e && !later() && lived(p) !== 'later' && (all || s.has(p.n) || p === st.head?.place)); };
const homesNear = (c) => { const [lo, la] = LONLAT(c); return homesKnown().filter((p) => { if (p.m !== 'world') return false; const [a, b] = LONLAT(p); return Math.hypot((a - lo) * Math.cos(la * Math.PI / 180), b - la) < 2.4; }); };
function addressBook() {
  if (mapId === 'satisfy' || !st.head) return ''; const L = homesKnown(), all = allSeen(), show = homesAll ? L : L.slice(0, 8);
  return `<h5>${all ? 'Homes' : 'Addresses you know'}</h5>${L.length ? `<div class="og-homes">${show.map(homeBtn).join('')}${L.length > show.length ? `<button data-a="homesall">and ${L.length - show.length} more</button>` : ''}</div>` : '<p class="og-none">None yet. An address appears here when somebody gives it to you, or when you find the door yourself. People move, too: the same name can mean another house in another arc.</p>'}`;
}
/** Lighter clouds: what the player chose, or by itself on a phone or a machine with little memory. */
const light = () => S.mapPerf ?? (innerWidth <= 760 || (navigator.deviceMemory || 8) <= 4);
const perfText = () => (light() ? '⚡ Full clouds' : '⚡ Lighter map');
const mapTabs = () => `<div class="og-ttabs">${Object.entries(MAPNAME).map(([k, n]) => `<button class="${k === mapId ? 'on' : ''}" data-a="mapto" data-id="${k}">${n}</button>`).join('')}</div>`;
const pinHTML = (p, i, at, sel, style) => `<button class="og-pin ${p.mine ? 'mine' : ''} ${p.h ? 'home' : ''} ${p.h && lived(p) === 'past' ? 'past' : ''} ${p.l ? 'tinyp' : ''} ${p === at ? 'here' : ''} ${st.visited?.has(p.n) ? 'seen' : ''} ${p === sel ? 'sel' : ''}" ${style} data-a="pin" data-i="${i}" aria-label="${esc(p.n)}"><i></i><span>${esc(p.n)}</span></button>`;
function resolveMapSel() {
  const at = st.head?.place;
  const curId = mapId ?? at?.m ?? 'satisfy';
  if (mapPin == null) return at?.m === curId ? at : null;
  if (String(mapPin)[0] === 'd') return lastFoundPlaces[Number(String(mapPin).slice(1))] || null;
  return PLACES[mapPin] || null;
}
/** Instant surgical pin & sidebar selection update — never touches WebGL, <img>, or companion panel. */
function syncMapSelection() {
  if (mode !== 'map' || !over || over.hidden) return false;
  const box = over.querySelector('.og-map'), info = over.querySelector('.og-pinfo');
  if (!box || !info) return false;
  const at = st.head?.place, sel = resolveMapSel();
  for (const el of box.querySelectorAll('.og-pin')) {
    const idx = el.dataset.i;
    const on = idx != null ? (mapPin != null ? idx === String(mapPin) : PLACES[Number(idx)] === sel) : false;
    el.classList.toggle('sel', on);
  }
  info.innerHTML = placeInfo(sel, at);
  if (globe) globe.syncPins?.();
  else { const inn = box.querySelector('.og-mapin'); if (inn) labels(inn); }
  return true;
}
/** Instant surgical Perf mode toggle for volumetric clouds & globe without tearing down <img> or pan/zoom. */
function syncMapPerf() {
  if (mode !== 'map' || !over || over.hidden) return;
  const wrap = over.querySelector('.og-mapwrap');
  if (wrap) wrap.classList.toggle('perf', light());
  const perfBtn = over.querySelector('[data-a="mapperf"]');
  if (perfBtn) { perfBtn.textContent = perfText(); }
  if (mapId === 'world') { globe?.setPerf?.(light()); return; }
  const fc = over.querySelector('.og-mapin canvas.og-fog');
  const wantPerf = light() ? '1' : '0';
  if (fc && flatFogHoles && fc.dataset.perf !== wantPerf) {
    flatFog?.stop();
    flatFog = mountFlatFog(fc, flatFogHoles, { perf: light() });
    fc.dataset.perf = wantPerf;
  }
}
function mapSignature() {
  const h = st.head, id = mapId ?? h?.place.m ?? 'satisfy', all = allSeen();
  const seenCnt = all ? 'a' : seenPlaces().size;
  return `${id}|${all ? 1 : 0}|${S.spoil ? 1 : 0}|${h?.place?.n || ''}|${h?.arc || 0}|${seenCnt}|${st.places?.length || 0}|${st.visited?.size || 0}|${homesAll ? 1 : 0}`;
}
function mapView() {
  const h = st.head; mapId ??= h?.place.m || 'satisfy'; if (mapId === 'world') return globeView();
  const all = allSeen(), at = h?.place, shown = mapPins(mapId), every = PLACES.filter((p) => p.m === mapId && !!p.e === later() && !(p.w && p.m === 'satisfy') && !p.h);
  const found = st.places.filter((p, i, A) => A.findIndex((q) => K.norm(q.n) === K.norm(p.n)) === i && !PLACES.some((q) => K.norm(q.n) === K.norm(p.n))).map((p, i) => { const s = SECRETPLACES.find((q) => K.norm(q[0]) === K.norm(p.n)), by = s ? PLACES.find((q) => q.m === (p.map || 'satisfy') && [q.n, ...(q.k || [])].some((k) => k.length > 3 && `${s[1]} ${s[2]}`.includes(k))) || p.at : p.at; return by && by.m === mapId ? { n: p.n, m: mapId, x: Math.min(97, Math.max(3, by.x + [2.6, -2.4, 1.2, -3][i % 4])), y: Math.min(96, Math.max(4, by.y + [2.2, 2.6, -3, -1.6][i % 4])), i: by.i || [], inf: [['What it is', p.what], ['Found', p.how], s && ['There', s[5]], s && ['It gives', s[6]]].filter((x) => x && x[1]), sec: [], mine: true } : null; }).filter(Boolean);
  lastFoundPlaces = found;
  const pins = [...shown, ...found.map((p, i) => [p, `d${i}`])], sel = resolveMapSel();
  flatFogHoles = all ? null : { holes: pins.map(([p]) => [p.x / 100, p.y / 100, st.visited?.has(p.n) || p === at || p.mine ? 0.132 : 0.088]) };
  const fog = all ? '' : '<canvas class="og-fog" aria-hidden="true"></canvas>';
  return `${mapTabs()}
    <div class="og-mapwrap ${light() ? 'perf' : ''}"><div class="og-map" data-pan><div class="og-mapin"><img src="${esc(pic('maps', mapId))}" alt="Map of ${MAPNAME[mapId]}" draggable="false">${fog}${pins.map(([p, i]) => pinHTML(p, i, at, sel, `style="left:${p.x}%;top:${p.y}%"`)).join('')}</div><div class="og-zoom"><button data-a="zin" aria-label="Closer">+</button><button data-a="zout" aria-label="Farther">−</button></div></div>
    <aside class="og-pinfo">${placeInfo(sel, at)}</aside></div>
    <div class="og-give">${h?.me || !h ? '' : `<button data-a="fog">${S.fog ? 'Show the whole map' : 'Only what I know'}</button>`}<button data-a="mapperf" title="Simpler clouds for a slow device">${perfText()}</button>${all ? '' : `<span class="og-none">${pins.filter(([p]) => !p.h).length} of ${every.length} places known here. The rest appears when you've been there or heard of it.</span>`}</div>
    ${addressBook()}<p class="og-none">${mapId === 'satisfy' ? 'Positions are our own drawing: the books name directions and neighbours, but no complete map was ever published.' : 'A simplified drawing of the real place. Story spots without an address stand where they fit best.'}</p>`;
}
/** The world outside the game: a globe that turns. */
function globeView() {
  const h = st.head, at = h?.place, all = allSeen(), L = mapPins('world'), sel = mapPin != null ? PLACES[mapPin] : at?.m === 'world' ? at : null, C = PLACES.filter((p) => p.c && !later()), open = all ? C.length : C.filter((p) => seenPlaces().has(p.n)).length;
  const seoul = '<button class="og-pin seen" data-lon="126.98" data-lat="37.56" data-a="mapto" data-id="seoul" aria-label="Seoul, open its map"><i></i><span>Seoul</span></button>';
  return `${mapTabs()}
    <div class="og-mapwrap ${light() ? 'perf' : ''}"><div class="og-map og-globe" data-pan><canvas role="img" aria-label="The Earth. Drag to turn it."></canvas>${seoul}${L.map(([p, i]) => { const [lo, la] = LONLAT(p); return pinHTML(p, i, at, sel, `data-lon="${lo.toFixed(2)}" data-lat="${la.toFixed(2)}"`).replace('og-pin ', `og-pin ${p.c && !all && !seenPlaces().has(p.n) && p !== at ? 'dim ' : ''}`); }).join('')}<div class="og-zoom"><button data-a="zin" aria-label="Closer">+</button><button data-a="zout" aria-label="Farther">−</button></div></div>
    <aside class="og-pinfo">${placeInfo(sel, at)}</aside></div>
    <div class="og-give">${h?.me || !h ? '' : `<button data-a="fog">${S.fog ? 'Show the whole world' : 'Only what I know'}</button>`}<button data-a="mapperf" title="Simpler clouds for a slow device">${perfText()}</button>${all ? '' : `<span class="og-none">${open} of ${C.length} cities seen. Come closer to see the homes you know.</span>`}</div>
    ${addressBook()}<p class="og-none">The real Earth, drawn like the other maps. Homes the books don't place stand where they fit best.</p>`;
}
function startGlobe() {
  globe?.stop(); globe = null; const box = over.querySelector('.og-globe'); if (!box) return; const at = st.head?.place, all = allSeen(), s = all ? null : seenPlaces();
  const holes = all ? null : [[127.5, 36.8, 13], ...PLACES.filter((p) => p.m === 'world' && !p.w && !!p.e === later() && (s.has(p.n) || p === at)).map((p) => [...LONLAT(p), st.visited?.has(p.n) || p === at ? 15 : 9])];
  globe = mountGlobe(box, { src: pic('maps', 'world'), fog: holes && fogField(holes), v: gv, perf: light() });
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
function personLoc(p, arc, hereSet) {
  if (hereSet?.has(p.n) && st.head?.place) {
    const pn = st.head.place.n;
    return { label: `${pn} · here now`, place: pn, here: true, loc: locArtOf(pn, arc) };
  }
  if (p.at) return { label: p.at, here: false, loc: locArtOf(p.at, arc) };
  const rm = ROAM[p.n]?.[1];
  if (rm?.length) {
    const span = rm.find(([a, b]) => arc >= a && arc <= b) || rm.filter(([a]) => a <= arc).pop() || (S.spoil ? rm[0] : null);
    if (span?.[2]?.length) {
      const towns = span[2];
      return { label: towns.slice(0, 2).join(', '), here: false, loc: locArtOf(towns[0], arc) };
    }
  }
  const gh = p.g ? GUILDS.find((g) => g.n === p.g)?.home : '';
  if (gh) return { label: gh, here: false, loc: locArtOf(gh, arc) };
  return { label: '', here: false, loc: { src: null, place: null } };
}
function personDossier(p, { standalone = false } = {}) {
  const h = st.head, arc = h?.arc || 1, cur = lookAt != null && p.f[lookAt] ? p.f[lookAt] : K.chooseLook(p, arc, h?.real);
  const when = (l) => (l[2] ? 'Outside the game' : l[0] === 1 && l[1] === 50 ? 'All arcs' : l[0] === l[1] ? `Arc ${l[0]}` : `Arcs ${l[0]} to ${l[1]}`);
  const later = (l) => !l[2] && l[0] > arc && !S.spoil;
  const hereSet = new Set((h?.cast || []).map((c) => c.who?.n));
  const ploc = personLoc(p, arc, hereSet);
  const portSrc = cur ? pic('faces', cur[3]) : null;
  const b = K.bondOf(st, p), kin = p.h && p.h[0], v = st.vows.find((x) => x.who === p);
  const roleTag = { S: 'Main cast', A: 'Wider cast', B: 'Wider cast', O: 'Original', T: 'Townsperson', W: 'Walk-on' }[p.t] || '';
  const fact = (t, val, cls = '') => (val ? `<div class="og-cx-fact ${cls}"><small>${esc(t)}</small><p>${esc(val)}</p></div>` : '');

  const portHtml = portSrc
    ? `<button class="og-cx-artbtn og-p-portbtn" data-a="bookpic" data-src="${esc(portSrc)}" data-t="${esc(p.n)}" data-sub="${esc(cur ? when(cur) : roleTag)}" title="View full portrait"><img class="og-cx-art og-p-art" src="${esc(portSrc)}" alt="${esc(p.n)}"><i>🔍</i></button>`
    : face(p, p.n, 'big');

  const locSrc = ploc.loc?.src || null, mapPlace = ploc.loc?.place || null;
  const pills = [
    roleTag ? `<span class="og-cx-pill gold">${esc(roleTag)}</span>` : '',
    p.g ? `<button class="og-cx-pill og-p-gbtn" data-a="guilds" data-v="house" data-n="${esc(p.g)}">🏰 ${esc(p.g)}</button>` : '',
    !locSrc && ploc.label ? `<span class="og-cx-pill ${ploc.here ? 'good' : ''}">📍 ${esc(ploc.label)}</span>` : '',
    kin && kin !== 'x' ? '<span class="og-cx-pill og-p-heart">♥ Romanceable</span>' : '',
  ].filter(Boolean).join('');

  const ctas = `<div class="og-cx-ctas"><button class="og-cx-cta" data-a="say" data-x="${esc(`I turn to ${p.n}. `)}">Talk to them</button></div>`;
  const availLooks = p.f.map((l, i) => [l, i]).filter(([l]) => !later(l));
  const curPos = availLooks.findIndex(([l]) => l === cur);
  const prevIdx = availLooks.length > 1 ? availLooks[(curPos - 1 + availLooks.length) % availLooks.length][1] : null;
  const nextIdx = availLooks.length > 1 ? availLooks[(curPos + 1) % availLooks.length][1] : null;
  const hiddenLooks = p.f.length - availLooks.length;
  const lookPager = p.f.length > 1 ? `<div class="og-p-pager">${availLooks.length > 1 ? `<button data-a="look" data-i="${prevIdx}" aria-label="Previous look">‹</button><span>${esc(when(cur))} <em>${curPos + 1}/${availLooks.length}</em></span><button data-a="look" data-i="${nextIdx}" aria-label="Next look">›</button>` : `<span>${esc(when(cur))}</span>`}${hiddenLooks > 0 ? `<button class="spoil" data-a="bookspoil" title="Reveal later arc looks">+${hiddenLooks} later</button>` : ''}</div>` : '';

  const heroHtml = locSrc ? `<section class="og-cx-hero">
      <div class="og-cx-locimg" style="background-image:url('${esc(locSrc)}')" data-a="bookpic" data-src="${esc(locSrc)}" data-t="${esc(mapPlace || ploc.label || p.n)}" data-sub="Location · ${esc(p.n)}" title="Click to view full location picture">
        <div class="og-cx-locshade"></div>
        <div class="og-cx-locbar">
          ${ploc.label ? `<span class="og-cx-loctag ${ploc.here ? 'here' : ''}">📍 ${esc(ploc.label)}</span>` : '<span></span>'}
          <span class="og-cx-locacts">
            <button class="og-cx-locbtn" data-a="bookpic" data-src="${esc(locSrc)}" data-t="${esc(mapPlace || ploc.label || p.n)}" data-sub="Location · ${esc(p.n)}" title="View location picture">🖼 Photo</button>
            ${mapPlace ? `<button class="og-cx-locbtn" data-a="home" data-n="${esc(mapPlace)}" title="Open ${esc(mapPlace)} on the map">🗺 Map</button>` : ''}
          </span>
        </div>
      </div>
      <div class="og-cx-herobody">${portHtml}<div class="og-cx-herotxt"><div class="og-cx-hrow"><h2>${esc(p.n)}</h2>${ctas}</div><div class="og-cx-pills">${pills}</div>${lookPager}</div></div>
    </section>`
    : `<header class="og-cx-dhead">${portHtml}<div class="og-cx-herotxt"><div class="og-cx-hrow"><h2>${esc(p.n)}</h2>${ctas}</div><div class="og-cx-pills">${pills}</div>${lookPager}</div></header>`;

  const E = K.eraLooks(p), now = K.lookIdx(p, arc), hid = (e) => e.from > arc && !S.spoil, span = (a, b2) => (a === 1 && b2 === 50 ? 'All arcs' : a === b2 ? `Arc ${a}` : `Arcs ${a} to ${b2}`);
  const rlShown = (p.rl || []).filter((r) => r[0] <= arc || S.spoil);
  const eras = (E.length > 1 || E[0]?.body || p.rl) && !(p.t === 'W') ? `<details class="og-fold og-p-erasfold"><summary>Looks by arc (${E.length}${rlShown.length ? ` · ${rlShown.length} outside` : ''})</summary><div class="og-eras">${E.map((e, i) => (hid(e)
    ? `<button class="og-era shut" data-a="bookspoil" title="A later look (spoiler)"><span class="og-fig">?</span><span><b>${span(e.from, e.to)}</b>Later. Tap to reveal spoilers.</span></button>`
    : `<div class="og-era ${i === now ? 'now' : ''}"><${e.pic ? `button class="og-fig og-figbtn" data-a="bookpic" data-src="${esc(pic('faces', e.pic[3]))}" data-t="${esc(p.n)}" data-sub="${esc(span(e.from, e.to))}" title="View full portrait"` : 'span class="og-fig"'}>${e.pic ? `<img src="${esc(pic('faces', e.pic[3]))}" alt="${esc(p.n)}, ${span(e.from, e.to)}" loading="lazy">` : esc(p.n[0])}</${e.pic ? 'button' : 'span'}><span><b>${span(e.from, e.to)}${i === now ? ' · now' : ''}</b>${esc(cap(e.text))}${e.body ? `<i>${esc(cap(e.body))}</i>` : ''}</span></div>`)).join('')}${rlShown.map((r) => [r, p.f.filter((x) => x[2] && x[0] <= r[1] && x[1] >= r[0]).pop() || p.f.filter((x) => x[2])[0] || K.chooseLook(p, r[0], false)]).map(([r, f]) => `<div class="og-era"><${f ? `button class="og-fig og-figbtn" data-a="bookpic" data-src="${esc(pic('faces', f[3]))}" data-t="${esc(p.n)}" data-sub="Outside the game · ${esc(span(r[0], r[1]))}" title="View full portrait"` : 'span class="og-fig"'}>${f ? `<img src="${esc(pic('faces', f[3]))}" alt="${esc(p.n)} outside the game" loading="lazy">` : esc(p.n[0])}</${f ? 'button' : 'span'}><span><b>Outside the game · ${span(r[0], r[1])}</b>${esc(cap(r[2]))}</span></div>`).join('')}</div>${p.z ? `<p class="og-none">${esc(p.z)}</p>` : ''}</details>` : '';

  const bond = h?.me === p ? '' : `${v ? vowBox(v) : ''}${b ? `<div class="og-cx-sec"><h5>What they feel for you</h5><div class="og-two">${meters(b)}</div></div>` : ''}${kin === 'x' ? '<p class="og-none">◆ Friend meter only.</p>' : kin ? `<p class="og-none">${{ P: 'A game player: both meters, and none of the wedding rules for NPCs.', N: 'An NPC: a proposal is heard from ◆68, and the wedding rules hold.', '?': 'Neither player nor NPC, as far as anybody knows.' }[kin]}</p>` : ''}`;
  const heart = kin === 'x' ? `<details class="og-spoil"><summary>Why the heart stays shut (spoiler)</summary><p>${esc(cap(p.h[1]))}.</p></details>` : kin ? `<details class="og-spoil"><summary>How their heart works (spoiler)</summary>${[['Where it stands', 1], ['Warmed by', 2], ['Cooled by', 3], ['Around 40', 4], ['Around 70', 5], ["The way they'd say it", 6]].map(([t, i]) => `<p><b>${t}</b> ${esc(cap(p.h[i]))}</p>`).join('')}</details>` : '';
  const gNow = K.gearNow(p, arc);
  const topNav = standalone ? `<div class="og-p-topacts">${backTo ? '<button class="og-cx-locbtn" data-a="back">‹ Back</button>' : ''}<button class="og-cx-locbtn" data-a="people" data-v="${p.t === 'S' ? 'main' : p.t === 'O' ? 'own' : p.t === 'T' ? 'town' : p.t === 'W' ? 'walk' : 'cast'}">👥 Browse all people</button><button class="og-cx-spoil ${S.spoil ? 'on' : ''}" data-a="bookspoil" aria-pressed="${!!S.spoil}">👁 ${S.spoil ? 'Spoilers ON' : 'Spoilers'}</button></div>` : '';

  return `${topNav}${heroHtml}${cur ? credit(cur, arc) : ''}
    ${p.who ? `<p class="og-p-bio">${esc(p.who)}</p>` : ''}${p.core ? `<p class="og-p-core">“${esc(p.core)}”</p>` : ''}
    ${bond}${livesNow(p)}
    <div class="og-cx-facts">
      ${fact(p.t === 'O' || p.t === 'T' ? 'Wears' : 'Look now', cap(K.lookText(p, arc)), 'wide')}
      ${gNow ? fact('Carries now', `${cap(gNow[2])}.${gNow[3] ? ` ${cap(gNow[3])}.` : ''}`, 'gold') : ''}
      ${fact('Can do', p.sk)}
      ${fact('Habits', p.info)}
      ${p.lk ? fact('Likes & dislikes', `${cap(p.lk[0])}. Not: ${p.lk[1]}.`) : ''}
      ${fact('Tell', p.tell, 'warn')}
    </div>
    ${p.say?.[0] ? `<div class="og-cx-sec"><h5>Sounds like</h5>${p.say.map((s) => `<blockquote>${esc(s)}</blockquote>`).join('')}</div>` : ''}
    ${eras}
    ${p.pt ? `<details class="og-fold" ${p.f.length ? '' : 'open'}><summary>Up close</summary>${p.pt.map(([a, b2]) => `<p><b>${esc(a)}</b> ${esc(b2)}</p>`).join('')}</details>` : ''}
    ${p.more ? `<details class="og-spoil"><summary>${p.t === 'O' || p.t === 'T' || p.t === 'W' || p.lk ? 'Their secret (spoiler)' : 'What the books do with them (spoilers)'}</summary><p>${esc(p.more)}</p></details>` : ''}
    ${heart}`;
}
function person() {
  const p = CAST.find((c) => c.n === sheet);
  if (!p) return `<div class="og-cx"><div class="og-cx-detail">${none('Nobody by that name.')}</div></div>`;
  return `<div class="og-cx"><div class="og-cx-detail og-p-solo">${personDossier(p, { standalone: true })}</div>
    ${bookPic ? `<div class="og-cx-lb" data-a="bookpicclose" role="dialog" aria-label="${esc(bookPic.t)}"><figure class="og-cx-lbcard" data-a="noop"><button class="og-cx-lbx" data-a="bookpicclose" aria-label="Close picture">×</button><img src="${esc(bookPic.src)}" alt="${esc(bookPic.t)}"><figcaption><b>${esc(bookPic.t)}</b>${bookPic.sub ? `<small>${esc(bookPic.sub)}</small>` : ''}</figcaption></figure></div>` : ''}
  </div>`;
}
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
const PEOPLE_CATS = [
  ['here', '📍', 'Close by', 'In Your Story'],
  ['bonded', '◆', 'Bonded', 'In Your Story'],
  ['main', '⭐', 'Main cast', 'The Cast'],
  ['cast', '🎭', 'Wider cast', 'The Cast'],
  ['own', '✨', 'Originals', 'The Cast'],
  ['town', '🏘', 'Townspeople', 'The Cast'],
  ['walk', '🚶', 'Walk-ons', 'The Cast'],
  ['all', '👥', 'Everyone', 'The Cast'],
];
const PEOPLE_GROUPS = ['In Your Story', 'The Cast'];
function people() {
  const q = K.norm(find), h = st.head, arc = h?.arc || 1;
  const hereSet = new Set((h?.cast || []).map((c) => c.who?.n));
  const bondMap = new Map(K.bondList(st).filter((b) => b.who).map((b) => [b.who.n, b]));
  const whereList = (h?.where || []).map(K.norm);
  const isClose = (c) => hereSet.has(c.n) || (c.at && whereList.some((w) => w.includes(K.norm(c.at))));
  const matchQ = (c) => !q || K.norm(`${c.n} ${c.k.join(' ')} ${c.g || ''} ${c.at || ''} ${c.who || ''}`).includes(q);
  const catFn = {
    here: isClose,
    bonded: (c) => bondMap.has(c.n),
    main: (c) => c.t === 'S',
    cast: (c) => c.t === 'A' || c.t === 'B',
    own: (c) => c.t === 'O' && meets(c.a),
    town: (c) => c.t === 'T',
    walk: (c) => c.t === 'W',
    all: () => true,
  };
  const k = catFn[pshow] ? pshow : 'main';
  const baseCounts = Object.fromEntries(PEOPLE_CATS.map(([id]) => [id, CAST.filter(catFn[id]).length]));
  const searchCounts = q ? Object.fromEntries(PEOPLE_CATS.map(([id]) => [id, CAST.filter((c) => catFn[id](c) && matchQ(c)).length])) : null;

  const baseList = CAST.filter((c) => catFn[k](c) && matchQ(c));
  const deep = (c) => (bondMap.get(c.n)?.d ?? -999) + (bondMap.get(c.n)?.h ?? 0), L = k === 'bonded' ? [...baseList].sort((a, b) => deep(b) - deep(a)) : baseList;

  const sel = L.find((c) => c.n === sheet) || L[0] || null;
  if (sel && sel.n !== sheet) { sheet = sel.n; lookAt = null; }
  const curCat = PEOPLE_CATS.find((c) => c[0] === k) || PEOPLE_CATS[2];
  const note = k === 'main' || k === 'cast' ? `Names here may belong to people arc ${arc} hasn't met yet.`
    : k === 'here' ? 'Characters in this scene or tied to this town.'
    : k === 'bonded' ? 'Everyone who carries a Friend or Heart meter for you in this chat.'
    : '';


  const navHtml = PEOPLE_GROUPS.map((grp) => `<div class="og-cx-ngrp"><small>${grp}</small>${PEOPLE_CATS.filter((c) => c[3] === grp).map(([id, ic, nm]) => {
    const cnt = searchCounts ? searchCounts[id] : baseCounts[id];
    const hasHit = searchCounts && searchCounts[id] > 0;
    const noHit = searchCounts && searchCounts[id] === 0 && id !== k;
    return `<button class="og-cx-nbtn ${id === k ? 'on' : ''} ${hasHit ? 'hit' : ''} ${noHit ? 'dim' : ''}" data-a="people" data-v="${id}" aria-current="${id === k ? 'page' : 'false'}"><i>${ic}</i><span>${esc(nm)}</span><em>${cnt}</em></button>`;
  }).join('')}</div>`).join('');

  const pCard = (c) => {
    const b = bondMap.get(c.n), sub = c.g || c.at || (ROAM[c.n]?.[1]?.find(([a, b2]) => arc >= a && arc <= b2)?.[2]?.[0]) || '';
    const on = sel === c;
    return `<button class="og-pcard ${on ? 'on' : ''} ${hereSet.has(c.n) ? 'here' : ''}" data-a="psel" data-n="${esc(c.n)}" title="${esc(c.n)}${sub ? ` · ${esc(sub)}` : ''}">
      ${face(c, c.n, 'ptile')}
      ${b ? mini2(b) : ''}
      <b>${esc(c.n)}</b>
      ${sub ? `<small>${esc(sub)}</small>` : ''}
    </button>`;
  };

  const emptyHtml = () => {
    if (!q) return `<div class="og-cx-empty"><b>${k === 'here' ? 'Nobody with a dossier is right here.' : k === 'bonded' ? 'No bonds formed yet.' : 'Nobody here.'}</b>${k !== 'main' ? '<button class="og-cx-reset" data-a="people" data-v="main">Browse Main cast</button>' : ''}</div>`;
    const other = PEOPLE_CATS.filter(([id]) => id !== k && id !== 'all' && (searchCounts?.[id] || 0) > 0);
    return `<div class="og-cx-empty"><b>Nobody in ${esc(curCat[2])} for “${esc(find)}”.</b>${other.length ? `<small>Found matches in other groups:</small><div class="og-cx-jumps">${other.map(([id, ic, nm]) => `<button data-a="people" data-v="${id}">${ic} ${esc(nm)} <em>${searchCounts[id]}</em></button>`).join('')}</div>` : '<small>Try a shorter word or clear the search.</small>'}</div>`;
  };

  let bodyHtml = '';
  if (!L.length) {
    bodyHtml = `<div class="og-cx-gridwrap">${emptyHtml()}</div>`;
  } else {
    bodyHtml = `<div class="og-md-layout og-p-layout ${pback ? 'detail-on' : ''}">
      <div class="og-p-pane"><div class="og-pgrid">${L.slice(0, 400).map((c) => pCard(c)).join('')}</div></div>
      <article class="og-cx-detail"><button class="og-cx-mback" data-a="pback">‹ Back to people</button>${sel ? personDossier(sel) : ''}</article>
    </div>`;
  }

  return `<div class="og-cx">
    <nav class="og-cx-nav" aria-label="People groups">${navHtml}</nav>
    <div class="og-cx-main">
      <header class="og-cx-top">
        <div class="og-cx-title">
          <h2><i>${curCat[1]}</i>${esc(curCat[2])}</h2>
          <span class="og-cx-meta">${L.length}${L.length !== baseCounts[k] ? ` of ${baseCounts[k]}` : ''} people</span>
          ${note ? `<p>${esc(note)}</p>` : ''}
        </div>
        <div class="og-cx-tools">
          <div class="og-cx-search"><i>🔍</i><input class="og-find" data-f placeholder="Search by name, guild or town" value="${esc(find)}" aria-label="Search people">${find ? '<button class="og-cx-clr" data-a="bookclear" aria-label="Clear search">×</button>' : ''}</div>
          <button class="og-cx-spoil ${S.spoil ? 'on' : ''}" data-a="bookspoil" aria-pressed="${!!S.spoil}" title="Toggle later arc looks and character spoilers">👁 ${S.spoil ? 'Spoilers ON' : 'Spoilers'}</button>
        </div>
      </header>
      <div class="og-cx-body">${bodyHtml}</div>
    </div>
    ${bookPic ? `<div class="og-cx-lb" data-a="bookpicclose" role="dialog" aria-label="${esc(bookPic.t)}"><figure class="og-cx-lbcard" data-a="noop"><button class="og-cx-lbx" data-a="bookpicclose" aria-label="Close picture">×</button><img src="${esc(bookPic.src)}" alt="${esc(bookPic.t)}"><figcaption><b>${esc(bookPic.t)}</b>${bookPic.sub ? `<small>${esc(bookPic.sub)}</small>` : ''}</figcaption></figure></div>` : ''}
  </div>`;
}
function drawOver() {
  if (mode === 'map' && over.dataset.mode === 'map' && over.querySelector('.og-map') && mountedMapSig === mapSignature()) {
    syncMapSelection();
    syncMapPerf();
    return;
  }
  const el = over.querySelector('.og-in'), y = el.scrollTop;
  const keepCxScroll = (mode === 'book' || mode === 'people' || mode === 'person' || mode === 'skills') && over.dataset.mode === mode;
  const savedScrolls = keepCxScroll
    ? ['.og-cx-nav', '.og-cx-list', '.og-p-pane', '.og-cx-detail', '.og-sp-schools', '.og-sp-folio', '.og-cx-gridwrap', '.og-skw-list', '.og-skw-detail']
        .map((sel) => [sel, el.querySelector(sel)?.scrollTop || 0, el.querySelector(sel)?.scrollLeft || 0])
    : null;
  const held = mode === 'cal' && el.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;      // a redraw must not throw the keyboard back to the top
  over.dataset.mode = mode; el.innerHTML = mode === 'tree' ? tree() : mode === 'skills' ? skillsWin() : mode === 'map' ? mapView() : mode === 'guild' ? guilds() : mode === 'book' ? book() : mode === 'rank' ? ranking() : mode === 'cal' ? calendar() : mode === 'yours' ? yours() : mode === 'post' ? postPage() : mode === 'people' ? people() : person(); el.scrollTop = y;
  if (held?.a) el.querySelector(`[data-a="${held.a}"]${held.v ? `[data-v="${held.v}"]` : ''}`)?.focus({ preventScroll: true });
  if (savedScrolls) {
    const resetDetail = bookResetDetail || pResetDetail;
    for (const [sel, top, left] of savedScrolls) {
      const n = el.querySelector(sel); if (!n) continue;
      if (resetDetail && (sel === '.og-cx-detail' || sel === '.og-sp-folio' || sel === '.og-cx-gridwrap')) { n.scrollTop = 0; continue; }
      n.scrollTop = top; n.scrollLeft = left;
    }
    bookResetDetail = false; pResetDetail = false;
  }
  if (mode === 'map') {
    mountedMapSig = mapSignature();
    if (mapId === 'world') { flatFog?.stop(); flatFog = null; startGlobe(); }
    else { globe?.stop(); globe = null; flatFog?.stop(); flatFog = null; setZoom(); const fc = over.querySelector('canvas.og-fog'); if (fc && flatFogHoles) { flatFog = mountFlatFog(fc, flatFogHoles, { perf: light() }); fc.dataset.perf = light() ? '1' : '0'; } }
  } else {
    mountedMapSig = '';
    if (globe) { globe.stop(); globe = null; }
    if (flatFog) { flatFog.stop(); flatFog = null; }
  }
}
/** The zoom at which the whole map is in the frame, down to its lowest island. In a tall frame it stays filled instead. */
const wholeK = (box) => { const a = box.clientWidth, b = box.clientHeight / .75, k = Math.min(a, b) / Math.max(a, b); return k > .85 ? k : 1; };
function setZoom(focus) {
  if (globe) { globe.draw(); return; } const box = over.querySelector('.og-map'), inn = over.querySelector('.og-mapin'); if (!box || !inn) return;
  if (!zoom.k) zoom.k = wholeK(box);
  const w = box.clientWidth, H = box.clientHeight, base = Math.max(w, H / .75), W = base * zoom.k, T = W * .75;
  if (focus) { zoom.x = w / 2 - focus.x / 100 * W; zoom.y = H / 2 - focus.y / 100 * T; }
  zoom.x = W < w ? (w - W) / 2 : Math.min(0, Math.max(w - W, zoom.x)); zoom.y = T < H ? (H - T) / 2 : Math.min(0, Math.max(H - T, zoom.y));
  inn.style.cssText = `width:${W}px;height:${T}px;transform:translate(${zoom.x}px,${zoom.y}px)`; labels(inn);
}
/** Shows as many place names as fit without covering each other (caches label widths to prevent layout thrashing). */
function labels(inn) {
  const W = inn.clientWidth || parseFloat(inn.style.width) || 1;
  const taken = [], pins = [...inn.querySelectorAll('.og-pin')].sort((a, b) => /here|sel/.test(b.className) - /here|sel/.test(a.className));
  for (const p of pins) { const x = parseFloat(p.style.left) / 100 * W, y = parseFloat(p.style.top) / 100 * W * .75, s = p.lastElementChild, w = (p._lw ||= (s.offsetWidth || 80) / 2 + 3); const r = [x - w, y - 7, x + w, y + 28]; const ok = !taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]); p.classList.toggle('named', ok); if (ok) taken.push(r); }
}
function zoomBy(f, cx, cy) {
  if (globe) { globe.zoom(f); return; } const box = over.querySelector('.og-map'); if (!box) return; const k = Math.min(4, Math.max(wholeK(box), zoom.k * f)), r = k / zoom.k;
  cx ??= box.clientWidth / 2; cy ??= box.clientHeight / 2; zoom.x = cx - (cx - zoom.x) * r; zoom.y = cy - (cy - zoom.y) * r; zoom.k = k; setZoom();
}

// ------------------------------------------------------------------ faces under each header in the chat
const HIDDEN_TAG_LINE = /^\s*(?:\[OG-(?:QUESTLINE|STEP)\s*:[^\]\n]+\]\s*)+$/i;
function hideTagNodes(root) {
  if (!root?.querySelectorAll) return;
  const scan = (scope) => {
    for (const p of scope.querySelectorAll('p, div, span')) {
      if (p === root || p.closest?.('.og-strip, .lumi-slot') || p.querySelector?.('.og-strip, .lumi-slot')) continue;
      if (HIDDEN_TAG_LINE.test(p.textContent || '')) p.style.display = 'none';
    }
  };
  scan(root);
  for (const el of root.querySelectorAll('*')) if (el.shadowRoot) scan(el.shadowRoot);
}
function strips() {
  const c = ctx(); if (!c) return;
  document.body.classList.toggle('og-brief', !!(S.brief && ours()));
  const chat = c.chat || [];
  const spots = c.lumi?.slots() || [...document.querySelectorAll('#chat .mes')].map((el) => {
    const box = el.querySelector('.mes_text');
    return box && {
      i: Number(el.getAttribute('mesid')),
      element: box,
      get node() { return el.querySelector('.og-strip'); },
      prune(keep) { for (const x of el.querySelectorAll('.og-strip')) if (x !== keep) x.remove(); },
      put(n) { for (const x of el.querySelectorAll('.og-strip')) x.remove(); if (n) box.before(n); },
    };
  }).filter(Boolean);
  for (const at of spots) {
    const m = chat[at.i], old = at.node;
    if (m && !m.is_user && ours() && /\[OG-(?:QUESTLINE|STEP)\s*:/i.test(m.mes || '')) {
      hideTagNodes(at.element || document.querySelector(`#chat .mes[mesid="${at.i}"] .mes_text`));
    }
    const h = S.strip && m && !m.is_user && ours() ? K.readHeader(m.mes) : null, L = h?.cast.filter((x) => x.who).slice(0, 8) || [];
    if (!L.length) {
      if (old) at.put(null);
      else at.prune?.(null);
      continue;
    }
    const bn = new Map((K.readBonds(m.mes) || []).filter((b) => b.who).map((b) => [b.who.n, b]));
    const html = L.map((x) => { const l = K.chooseLook(x.who, h.arc, h.real); const n = K.shown(x.name, x.who); return `<button data-a="who" data-n="${esc(x.who.n)}" title="${esc(n)}">${face(x.who, n, 'mid', l)}${mini2(bn.get(x.who.n))}<small>${esc(n)}</small></button>`; }).join('');
    if (old) {
      if (old.dataset.h !== html) { old.innerHTML = html; old.dataset.h = html; }
      at.prune?.(old);
      continue;
    }
    const d = document.createElement('div'); d.className = 'og-strip'; d.innerHTML = html; d.dataset.h = html; at.put(d);
  }
}

// ------------------------------------------------------------------ actions
const ACT = {
  wear: (d) => { K.wearTitle(B, d.k, (ctx()?.chat || []).length); saveBuild(); tell(); },
  quest: (d) => { qOpen = qOpen === d.n ? '' : d.n; draw(); }, ncat: (d) => { if (newsOpen.has(d.k)) newsOpen.delete(d.k); else newsOpen.add(d.k); }, tab: (d) => { S.tab = d.t; customStat = null; keep(); if (card.classList.contains('phone')) toTabs = true; }, fold: () => { S.fold = !S.fold; keep(); }, settings: () => { S.tab = S.tab === 'settings' ? 'scene' : 'settings'; customStat = null; S.fold = false; keep(); },
  close: () => { show(false); }, open: () => { show(true); }, pic: () => { picAt++; around(); },
  tree: (d) => { if (d.id && d.id !== treeId) { treeId = d.id; node = null; } openOver('tree'); }, node: (d) => { node = node === d.n ? null : d.n; },
  unlock: (d) => { if (K.unlock(B, st.head, treeId, d.n)) { saveBuild(); tell(); } }, relearn: (d) => { if (K.relearn(B, st.head, treeId, d.n)) { alone(); saveBuild(); tell(); } },
  add: (d) => { if (K.addStat(B, st.head, d.k, Number(d.c) || 1) > 0) { alone(); if (K.freeLeft(B, st.head) <= 0 || customStat === d.k) customStat = null; saveBuild(); tell(); } },
  custom: (d) => { customStat = customStat === d.k ? null : d.k; if (customStat) customVal = null; draw(); if (customStat) { const inp = card.querySelector(`[data-custom-input="${customStat}"]`); inp?.focus({ preventScroll: true }); inp?.select?.(); } },
  addcustom: (d) => { const inp = card.querySelector(`[data-custom-input="${d.k}"]`), n = Math.floor(Number(inp?.value)); if (!Number.isFinite(n) || n <= 0) return; customVal = n; if (K.addStat(B, st.head, d.k, n) > 0) { alone(); customStat = null; saveBuild(); tell(); } },
  customcancel: () => { customStat = null; },
  addspecial: () => { const pick = card.querySelector('[data-sp-pick]'), val = card.querySelector('[data-sp-val]'), name = pick?.value?.trim(); if (name && K.setSpecial(B, name, Number(val?.value ?? 1))) { saveBuild(); tell(); } },
  delspecial: (d) => { if (K.setSpecial(B, d.k, null)) { saveBuild(); tell(); } },
  sub: (d) => { K.subStat(B, d.k); saveBuild(); tell(); }, lean: (d) => { K.setWay(B, d.v); saveBuild(); }, pen: () => { pen = !pen; customStat = null; },
  untake: () => { alone(); K.takeBack(B); saveBuild(); tell(); },
  use: (d) => { type(`I use ${d.n}. `); closeOver(); }, say: (d) => { type(d.x); closeOver(); },
  map: () => { mapId = st.head?.place.m || 'satisfy'; mapPin = null; mountedMapSig = ''; zoom.k = 1.8; lookTo(st.head?.place); openOver('map'); setZoom(st.head?.place || { x: 40, y: 30 }); }, home: (d) => { const i = PLACES.findIndex((p) => p.n === d.n); if (i < 0) return; const sameMap = mode === 'map' && mapId === PLACES[i].m; mapId = PLACES[i].m; mapPin = i; zoom.k = 2; lookTo(PLACES[i]); if (sameMap) { syncMapSelection(); setZoom(PLACES[i]); } else if (mode === 'map') { mountedMapSig = ''; drawOver(); if (mapId !== 'world') setZoom(PLACES[i]); } else { openOver('map'); setZoom(PLACES[i]); } }, homesall: () => { homesAll = true; mountedMapSig = ''; }, mapto: (d) => { mapId = d.id; mapPin = null; mountedMapSig = ''; zoom.k = 0; zoom.x = zoom.y = 0; drawOver(); }, pin: (d) => { mapPin = /^d/.test(d.i) ? d.i : Number(d.i); syncMapSelection(); }, zin: () => zoomBy(1.4), zout: () => zoomBy(1 / 1.4),
  who: (d) => { sheet = d.n; lookAt = null; openOver('person'); over.querySelector('.og-in').scrollTop = 0; }, look: (d) => { lookAt = Number(d.i); }, spoil: () => { S.spoil = true; keep(); }, x: closeOver,
  guilds: (d) => { gview = d.v || 'list'; if (d.n) gsel = d.n; if (gview === 'list') find = ''; const y = over.querySelector('.og-in'); openOver('guild'); y.scrollTop = 0; },
  people: (d) => {
    const fresh = mode !== 'people';
    bookPic = null;
    if (d.v && (fresh || d.v !== pshow)) { pshow = d.v; pback = false; pResetDetail = true; }
    else if (fresh && !d.v && pshow === 'here') {
      const h = st.head, hereSet = new Set((h?.cast || []).map((c) => c.who?.n)), wl = (h?.where || []).map(K.norm);
      if (!CAST.some((c) => hereSet.has(c.n) || (c.at && wl.some((w) => w.includes(K.norm(c.at)))))) pshow = 'main';
    }
    if (fresh) { find = ''; pback = false; pResetDetail = true; openOver('people'); over.querySelector('.og-in').scrollTop = 0; }
  },
  psel: (d) => { sheet = d.n; lookAt = null; bookPic = null; pback = true; pResetDetail = true; },
  pback: () => { pback = false; },
  back: () => { const b = backTo; backTo = null; openOver(b || 'people'); }, noop: () => {},
  canon: () => { if (st.head) { K.canonLoadout(B, st.head); saveBuild(); tell(); } },
  redo: () => { alone(); for (const id of B.classes) for (const n of [...(B.skills[id] || [])]) K.relearn(B, st.head, id, n); saveBuild(); tell(); },
  fresh: () => { const { on, way } = B.auto; B = K.newBuild(); Object.assign(B.auto, { on, way }); refresh(); },
  addclass: () => { const id = card.querySelector('.og-pick')?.value; if (id && !B.classes.includes(id)) { B.gone = B.gone.filter((x) => x !== id); B.classes.push(id); B.byHand.push(id); B.skills[id] ??= []; saveBuild(); tell(); } },
  drop: (d) => { K.dropClass(B, d.id); if (!B.gone.includes(d.id)) B.gone.push(d.id); saveBuild(); tell(); },
};
Object.assign(ACT, {
  book: (d) => {
    const fresh = mode !== 'book';
    bookPic = null;
    if (d.v && (fresh || d.v !== S.book)) { S.book = d.v; keep(); bookAt = null; bookFilter = 'all'; bookBack = false; bookResetDetail = true; }
    if (d.n != null) { bookAt = d.n; bookBack = true; bookResetDetail = true; }
    if (fresh) { find = ''; bookFilter = 'all'; if (d.n == null) bookBack = false; bookResetDetail = true; openOver('book'); over.querySelector('.og-in').scrollTop = 0; }
  },
  bookpic: (d) => { if (d.src) bookPic = { src: d.src, t: d.t || '', sub: d.sub || '' }; },
  bookpicclose: () => { bookPic = null; },
  bfilter: (d) => { bookFilter = d.v || 'all'; bookResetDetail = true; },
  bookclear: () => { find = ''; bookResetDetail = true; },
  bookback: () => { bookBack = false; },
  bookspoil: () => { S.spoil = !S.spoil; keep(); },
  calview: (d) => { calTab = d.v; over.querySelector('.og-in').scrollTop = 0; },
  calarc: (d) => { calOpen.set(Number(d.v), d.o !== '1'); },
  calearly: () => { calEarly = !calEarly; },
  calfeast: (d) => { calFeast = calFeast === Number(d.v) ? null : Number(d.v); },
  bagflt: (d) => { bagFilter = d.v || 'all'; },
  sktab: (d) => { skTab = d.v || 'all'; skPage = 1; skOpen = null; skSel = null; skBack = false; },
  skpage: (d) => { const n = Number(d.v); if (Number.isFinite(n) && n >= 1) { skPage = Math.floor(n); skOpen = null; skSel = null; } },
  skrow: (d) => { skOpen = skOpen === d.k ? null : d.k; },
  sksel: (d) => { skSel = d.k; skBack = true; },
  skback: () => { skBack = false; },
  skills: (d) => { if (d?.v) skTab = d.v; if (d?.k) { skSel = d.k; skBack = true; } else skBack = false; openOver('skills'); over.querySelector('.og-in').scrollTop = 0; },
  stab: (d) => { setTab = d.v || 'world'; const b = card?.querySelector('.og-body'); if (b) b.scrollTop = 0; },
  rank: () => openOver('rank'), cal: (d) => { if (d?.v) calTab = d.v; openOver('cal'); over.querySelector('.og-in').scrollTop = 0; }, post: () => openOver('post'), yours: (d) => { if (d.v) ytab = d.v; else if (st.head?.holdings?.length) ytab = st.head.holdings[0].k; openOver('yours'); },
  dial: (d) => { if (W.choose(st.head, W.world(B), d.k, d.v)) { delete S.meet; keep(); saveBuild(); refresh(); } },
  mode: (d) => { if (W.chooseMode(st.head, W.world(B), d.k, d.v)) { saveBuild(); refresh(); } },
  mflag: (d) => { const w = W.world(B), cur = W.modesOf(st.head, w); if (W.chooseMode(st.head, w, d.k, !cur[d.k])) { saveBuild(); refresh(); } },
  mchip: (d) => { if (d.k in K.MODEDEF && W.chooseMode(st.head, W.world(B), d.k, K.MODEDEF[d.k])) { saveBuild(); refresh(); } },
  mpreset: (d) => { if (W.applyPreset(st.head, W.world(B), d.id)) { delete S.meet; keep(); saveBuild(); refresh(); } },
  mclear: () => { W.clearModes(st.head, W.world(B)); saveBuild(); refresh(); },
  sounds: () => { S.sbox = !S.sbox; if (S.fold) { S.fold = false; S.sbox = true; } keep(); }, mute: () => { const next = !soundLive(); S.sound = next; if (next && !S.mus && !S.fx && !S.amb) S.mus = S.fx = S.amb = true; keep(); Sound.set(mixed()); if (next) Sound.wake(); },
  skip: () => { Sound.wake(); Music.skip(); }, prev: () => { Sound.wake(); Music.back(); }, pause: (d) => { Sound.wake(); const m = Music.state(); if (d.v === 'stop') Music.pause(true); else if (m.paused || (!m.now && !m.loading)) Music.pause(false); }, radio: () => { S.radio = !Music.state().radio; keep(); Music.setRadio(S.radio); Sound.wake(); }, tune: (d) => { if (!S.sound || !S.mus) { if (!S.sound) { S.fx = S.amb = false; } S.sound = S.mus = true; keep(); } S.radio = false; keep(); Sound.set(mixed()); Music.play(d.id); Sound.wake(); }, auto: () => { Sound.wake(); Music.play(null); }, dock: () => { S.geo = {}; keep(); }, fog: () => { S.fog = !S.fog; keep(); mountedMapSig = ''; drawOver(); if (S.tab === 'settings') panel(); }, mapperf: () => { S.mapPerf = !light(); keep(); syncMapPerf(); if (S.tab === 'settings') panel(); },
  plug: () => { if (narrow()) show(true); plugIn(true); }, unplug: () => { Setup.undo(ctx(), undoNote); undoNote = null; look(); },
  pub: (d) => { const w = W.world(B); w.pub = d.v === '1'; W.anonNo(w, chatId()); w.now = null; saveBuild(); refresh(); },
  sharpen: (d) => { if (K.sharpen(B, st.head, d.n, { manual: true })) { alone(); saveBuild(); tell(); } },
  unsharpen: (d) => { if (K.unsharpen(B, st.head, d.n)) { alone(); saveBuild(); tell(); } },
});
const QUIET = new Set(['zin', 'zout', 'x', 'use', 'say', 'plug', 'dial', 'mode', 'mflag', 'mchip', 'mpreset', 'mclear', 'pin', 'mapto', 'fog', 'mapperf', 'custom']);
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
  for (const id of ['og-card', 'og-over', 'og-bubble']) document.getElementById?.(id)?.remove();
  card = document.createElement('div'); card.id = 'og-card'; card.hidden = true; card.setAttribute('role', 'complementary'); card.setAttribute('aria-label', 'Overgeared Companion');
  over = document.createElement('div'); over.id = 'og-over'; over.hidden = true; over.setAttribute('role', 'dialog'); over.setAttribute('aria-label', 'Overgeared window'); over.innerHTML = '<div class="og-win"><div class="og-wbar" title="Drag to move, double-click to put it back"></div><button class="og-x" data-a="x" aria-label="Close">×</button><div class="og-in"></div></div>';
  bubble = document.createElement('button'); bubble.id = 'og-bubble'; bubble.hidden = true; bubble.dataset.a = 'open'; bubble.title = 'Overgeared Companion'; bubble.textContent = '⚒'; bubble.setAttribute('aria-label', 'Open the Overgeared Companion');
  document.body.append(card, over, bubble);
  overWin = makeWindow({ host: over, el: () => over.querySelector('.og-win'), drag: '.og-wbar, .og-thead, .og-skw-top', min: [380, 280], off: () => innerWidth <= 760, get: winGeo, set: (g, done) => { setWinGeo(g); if (done) keep(); }, changed: () => { if (mode === 'map') setZoom(); } });
  addEventListener('resize', () => { if (!over.hidden) overWin.place(); });
  for (const el of [card, over, bubble]) el.addEventListener('click', onClick);
  const talk = ctx()?.lumi ? { addEventListener: (...a) => ctx().lumi.onDocument(...a) } : document.querySelector('#chat');
  talk?.addEventListener('click', onQuest, true);
  talk?.addEventListener('click', (e) => { if (e.target.closest?.('.og-strip')) onClick(e); }, true);
  talk?.addEventListener('click', (e) => { const w = e.target.closest?.('[data-og="world"]'); if (w && document.body.classList.contains('og-brief') && !String(getSelection?.() || '')) w.closest('.mes')?.classList.toggle('og-long'); });
  card.addEventListener('pointerdown', dragCard); card.addEventListener('toggle', (e) => { if (e.target.dataset?.k === 'past') pastOpen = e.target.open; if (e.target.dataset?.k === 'titles') titlesOpen = e.target.open; if (e.target.dataset?.k === 'tunes') { S.tunes = e.target.open; keep(); } }, true);
  card.addEventListener('keydown', (e) => { const ci = e.target.closest?.('[data-custom-input]'); if (!ci) return; if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ACT.addcustom({ k: ci.dataset.customInput }); draw(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); customStat = null; draw(); } });
  card.addEventListener('change', (e) => { if ('mine' in e.target.dataset) { mine(e.target.checked); return; } if (e.target.dataset.fix) { if (K.setSheet(B, st.head, e.target.dataset.fix, e.target.value)) { saveBuild(); tell(); } draw(); return; } if ('seek' in e.target.dataset) { pulling = false; Sound.wake(); Music.seek(Number(e.target.value)); return; } const k = e.target.dataset.s; if (k) { S[k] = e.target.checked; keep(); if (['mus', 'fx', 'amb'].includes(k)) { if (e.target.checked && !S.sound) { for (const z of ['mus', 'fx', 'amb']) S[z] = z === k; S.sound = true; keep(); } Sound.set(mixed()); Sound.wake(); } tell(); around(); draw(); } });
  const endPull = () => { pulling = false; };
  addEventListener('pointerup', endPull, true); addEventListener('pointercancel', endPull, true); card.addEventListener('blur', (e) => { if ('seek' in (e.target?.dataset || {})) pulling = false; }, true);
  card.addEventListener('input', (e) => { const r = e.target.dataset.r; if ('seek' in e.target.dataset) { pulling = true; e.target.parentNode.querySelector('[data-at]').textContent = clock(Number(e.target.value)); return; } if (r) { S[r] = Number(e.target.value); keep(); for (const inp of card.querySelectorAll(`[data-r="${r}"]`)) if (inp !== e.target) inp.value = String(S[r]); for (const rv of card.querySelectorAll(`[data-rv="${r}"]`)) rv.textContent = `${Math.round(S[r] * 100)}%`; if (r[0] === 'v') { Sound.set(mixed()); if (soundLive()) Sound.wake(); } else place(); } });
  over.addEventListener('input', (e) => { if (!('f' in e.target.dataset)) return; find = e.target.value; const at = e.target.selectionStart; drawOver(); const n = over.querySelector('.og-find'); n?.focus(); n?.setSelectionRange(at, at); });
  over.addEventListener('pointerdown', (e) => { if (e.target === over) { closeOver(); return; } panDown(e); }); addEventListener('pointermove', panMove); addEventListener('pointerup', panUp); addEventListener('pointercancel', panUp);
  over.addEventListener('wheel', (e) => { const m = e.target.closest?.('.og-map'); if (!m) return; e.preventDefault(); const r = m.getBoundingClientRect(); zoomBy(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !over.hidden) { if (bookPic) { bookPic = null; drawOver(); e.stopPropagation(); return; } closeOver(); e.stopPropagation(); } }, true); addEventListener('resize', () => { if (ours() && card.hidden === shown()) draw(); else place(); if (mode === 'map') setZoom(); });
  if (ctx()?.lumi) { ctx().lumi.menu('Open or close the panel', () => { show(!shown()); draw(); }); return; }
  const menu = document.querySelector('#extensionsMenu');
  if (menu) { const i = document.createElement('div'); i.className = 'list-group-item flex-container flexGap5 interactable'; i.tabIndex = 0; i.innerHTML = '<div class="fa-solid fa-hammer extensionsMenuExtensionButton"></div>Overgeared Companion'; i.addEventListener('click', () => { show(!shown()); draw(); }); menu.append(i); }
}
let timer; const bootTimers = new Set(), cueTimers = new Set();
const soon = (ms = 60) => { clearTimeout(timer); timer = setTimeout(refresh, ms); };
const scheduleBootCheck = () => {
  for (const ms of [2500, 9000]) {
    const tid = setTimeout(() => { bootTimers.delete(tid); if (!ctx()) return; selfPlug(); look(); draw(); }, ms);
    bootTimers.add(tid);
  }
};
function start() {
  const c = ctx(); if (!c?.eventSource) { setTimeout(start, 300); return; }
  if (c.lumi?.url) Sound.configure({ url: c.lumi.url });
  if (c.lumi?.onStop) {
    c.lumi.onStop(() => {
      clearTimeout(timer);
      for (const tid of bootTimers) clearTimeout(tid);
      bootTimers.clear();
      for (const tid of cueTimers) clearTimeout(tid);
      cueTimers.clear();
      Stage.clear();
      Sound.dispose();
      closeOver();
      frame?.destroy?.(); frame = null;
      overWin?.destroy?.(); overWin = null;
      document.body.classList.remove('og-brief');
    });
  }
  build(); Stage.build(); Sound.set(mixed()); if (S.radio) Music.setRadio(true); for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, () => Sound.wake(), { capture: true, passive: true }); loadBuild(); look(); refresh();
  const T = c.eventTypes || c.event_types || {}, on = (n, f) => T[n] && c.eventSource.on(T[n], f);
  on('CHAT_CHANGED', () => { st = { head: null }; wd = null; turnSeen = null; loaded = null; undoNote = null; mapPin = null; bookAt = null; bookFilter = 'all'; bookBack = false; bookPic = null; bagFilter = 'all'; skTab = 'all'; skPage = 1; skOpen = null; skSel = null; skBack = false; pback = false; news = []; newsOpen.clear(); calOpen.clear(); calEarly = false; calFeast = null; picAt = 0; node = null; treeId = null; closeOver(); pen = false; customStat = null; customVal = null; loadBuild(); Stage.clear(); look(); soon(20); scheduleBootCheck(); for (const ms of [2500, 9000]) setTimeout(() => { selfPlug(); look(); draw(); }, ms); });
  for (const n of ['CHARACTER_MESSAGE_RENDERED', 'MESSAGE_UPDATED', 'MESSAGE_EDITED', 'MESSAGE_SWIPED', 'MESSAGE_DELETED', 'MORE_MESSAGES_LOADED', 'GENERATION_ENDED', 'USER_MESSAGE_RENDERED']) on(n, () => soon());
  on('MESSAGE_EDITED', () => { edited = true; }); for (const n of ['GENERATION_ENDED', 'GENERATION_STOPPED', 'CHAT_CHANGED']) on(n, () => { writing = false; soon(n === 'CHAT_CHANGED' ? 20 : 60); });
  on('GENERATION_STARTED', (type, opt, dry) => { clearTimeout(timer); if (!dry && type !== 'quiet' && type !== 'impersonate') writing = true; deciding = !dry && type !== 'quiet' && type !== 'impersonate'; refresh(); deciding = false; });                       // the note must be fresh before the prompt is built
  on('MESSAGE_SENT', () => { clearTimeout(timer); refresh(); });
  let over2 = false; on('WORLDINFO_SCAN_DONE', (a) => { if (a?.state?.loopCount === 1) over2 = false; if (a?.budget?.overflowed) over2 = true; });
  on('WORLD_INFO_ACTIVATED', (L) => {                                                                                       // did everybody in the scene come whole?
    if (!ours() || !st.head) return; const r = Setup.readActivated(L), n = B.w?.now, want = [...new Set([...st.head.cast.map((c) => c.who?.n), n?.m?.n && K.whoIs(n.m.n)?.n, ...(n?.at?.in || []).map((p) => K.whoIs(p.n)?.n), n?.mail && K.whoIs(n.mail.n)?.n].filter(Boolean))];
    loaded = { pages: r.pages, tokens: r.tokens, whole: want.filter((x) => r.people.has(x)), missing: want.filter((x) => !r.people.has(x)), over: over2 }; if (S.tab === 'settings') draw();
  });
  for (const n of ['SETTINGS_UPDATED', 'CHATCOMPLETION_MODEL_CHANGED', 'OAI_PRESET_CHANGED_AFTER', 'MAIN_API_CHANGED']) on(n, () => { const a = holds.length; look(); if (holds.length !== a || S.tab === 'settings') draw(); });
  scheduleBootCheck();
}
start();
