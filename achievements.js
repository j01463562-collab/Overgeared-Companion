// Achievements: reads the [Achievement: ...] windows the story prints and notices plain milestones by itself.
// Pure functions like core.js and world.js: read from the chat, so swipes, edits, deletes and branches rewind cleanly.
import { ACHIEVE } from './world-data.js';
import * as K from './core.js';
import { today, ground, raidOf } from './world.js';

const norm = K.norm;
const STD_BY_KEY = new Map(ACHIEVE.map((a) => [norm(a[1]), { cat: a[0], name: a[1], cond: a[2], reward: a[3] }]));
const ACH_LINE = /^[ \t>]*(?:[-•][ \t]+)?(?:\*{1,3}|_{1,2}|`)?\[[ \t*_]*Achievement(?:\s+(?:earned|unlocked|gained|acquired))?\s*:\s*((?:[^\[\]\n]|\[[^\[\]\n]*\])+)\](?:\*{1,3}|_{1,2}|`)?[ \t]*$/gim;
const ENHANCE_NUM_RE = /(?:^|[\s([,])\+(\d{1,2})\b/g;
const STAT_BEFORE_RE = /\b(?:STR|AGI|STA|INT|DEX|LUK|HP|MP|SP|ATK|DEF|DMG|CRIT|LV|LVL|LEVEL|RANK|ALL\s+STATS?)\s*$/i;
const UNIT_AFTER_RE = /^\s*(?:%|(?:STR|AGI|STA|INT|DEX|LUK|HP|MP|SP|ATK|DEF|DMG|CRIT|gold|silver|copper|free|stat|skill|level|lv|point|damage)\b)/i;
const SPECIAL_STAT_RE = /\b(Composure|Indomitable|Dignity|Insight|Persistence|Fighting Spirit|Good Luck|Courage|Cruelty|Charm|Nobility|Demonic Power|Hospitality|Political Power|Willpower|Gallows Humour)\s*\+\s*(\d{1,2})\b/g;
const NO_PERK_RE = /^(?:no reward\b|unknown\.?$|a little humility|pigeons\.?$|coffee\.?$|they cut that part|do not look up|you will dream about it|pride and a bruise|this achievement can never be removed|a moment of silence|a quiet and very pleasant evening|your mother sleeps better|the best achievement on this list|somebody has kept your seat free|you appear in the painting|one line in the world's record|the world pushes back|a line about it is carved in stone|an unfair nickname|three people reply|everyone present buys you a drink)/i;

/** Parses a standard or custom achievement reward into structured base/special stats, free points, title, and narrative perk. */
export function parseReward(text) {
  const s = String(text ?? '').trim();
  const stats = {};
  let free = 0, title = '';
  for (const m of s.matchAll(/\b(STR|AGI|STA|INT|DEX|LUK)\s*\+\s*(\d{1,2})\b/g)) {
    stats[m[1]] = (stats[m[1]] || 0) + Number(m[2]);
  }
  for (const m of s.matchAll(SPECIAL_STAT_RE)) {
    stats[m[1]] = (stats[m[1]] || 0) + Number(m[2]);
  }
  const fm = s.match(/\b(\d{1,2})\s+free\s+stat\s+points?\b/i);
  if (fm) free = Number(fm[1]);
  const tm = s.match(/\bTitle\s*:\s*([^.,;|]+)/i);
  if (tm) title = tm[1].trim();
  const stripped = s
    .replace(/\b(?:STR|AGI|STA|INT|DEX|LUK)\s*\+\s*\d{1,2}\b[.,; ]*/g, '')
    .replace(SPECIAL_STAT_RE, '')
    .replace(/\b\d{1,2}\s+free\s+stat\s+points?\b[.,; ]*/gi, '')
    .replace(/\bTitle\s*:\s*[^.,;|]+[.,; ]*/gi, '')
    .replace(/^[.,; ]*(?:and\s+)?/i, '')
    .trim();
  const perk = stripped && !NO_PERK_RE.test(stripped) ? stripped : '';
  return { stats, free, title, perk };
}

const parseGold = (s) => {
  const m = String(s ?? '').match(/([\d,.]+)\s*(million|m\b|k\b|thousand)?/i);
  if (!m) return 0;
  const u = (m[2] || '').toLowerCase();
  const n = Number(u ? m[1].replace(/,/g, '') : m[1].replace(/[.,](?=\d{3}\b)/g, ''));
  return Number.isFinite(n) ? n * (u[0] === 'm' ? 1e6 : u ? 1e3 : 1) : 0;
};

const hasEnhanceLevel = (list, minLv) => (list || []).some((x) => {
  const s = String(x ?? '');
  if (minLv <= 6 && /\benhanc(?:ed|ement)\s+(?:to\s+)?\+(?:[6-9]|10)\b/i.test(s)) return true;
  if (minLv === 10 && /\benhanc(?:ed|ement)\s+(?:to\s+)?\+10\b/i.test(s)) return true;
  for (const m of s.matchAll(ENHANCE_NUM_RE)) {
    const v = Number(m[1]);
    if (v < minLv || v > 15) continue;
    const before = s.slice(0, m.index + (m[0].startsWith('+') ? 0 : 1));
    const after = s.slice(m.index + m[0].length);
    if (STAT_BEFORE_RE.test(before) || UNIT_AFTER_RE.test(after)) continue;
    return true;
  }
  return false;
});

/**
 * Layer 1: Reads both AI-printed [Achievement: ...] windows and deterministic milestones from chat + state.
 * Completely chat-derived so swipes, edits, deletes and branches stay in sync.
 */
export function readAchievements(chat, st, wd, lf = null, nm = null, w = null, rank = null) {
  const earned = new Map();
  const extra = [];
  const extraSeen = new Set();

  const recordStory = (rawParts) => {
    const parts = rawParts.map((p) => String(p ?? '').trim()).filter(Boolean);
    const name = parts[0] || '';
    const k = norm(name);
    if (!k) return;
    const std = STD_BY_KEY.get(k);
    if (std) {
      if (!earned.has(k)) {
        earned.set(k, {
          key: k,
          cat: std.cat,
          name: std.name,
          how: parts[1] || std.cond,
          reward: parts[2] || std.reward,
          source: 'story',
          std: true,
        });
      }
    } else if (!extraSeen.has(k)) {
      extraSeen.add(k);
      extra.push({
        key: k,
        cat: 'Of your own making',
        name,
        how: parts[1] || '',
        reward: parts[2] || '',
        source: 'story',
        std: false,
      });
    }
  };

  for (const a of wd?.ach || []) recordStory(a);

  let maxLv = 0;
  let northLowLv = false;
  let inHellDeaths = null, returnFromHell = false;
  let lowHpFightDeaths = null, survivedEleven = false;
  let oneHpFightDeaths = null, survivedOneHp = false;
  let highFoeDeaths = null, beatBigger = false;
  let raidFightDeaths = null, survivedRaid = false;
  let hadParty = false, hadGuild = false, hadDivine = false;
  let hadLand = false, hadMountOrPet = false;
  let craftRare = false, craftEpic = false, craftMaster = false, dustEnhanced = false, fiveTrades = false, isCraftsman = false;
  let plus6 = false, plus10 = false;
  let branched = false, epicWritten = false;
  let blessedNpc = false, corruptNpc = false;
  let khanSpoke = false;
  let awayReturn = false, lastInDay = null, wentReal = false;
  let totalDeaths = 0, prevDeathDay = null, twelveHourLock = false;
  const bondPeak = new Map();
  let betrayed80 = false, bond90 = false, heart70 = false;
  let playerWorldMsg = false;

  const heroAliases = new Set(K.playerIdentity(st?.head).aliases.filter((k) => k.length >= 2));

  for (const m of chat || []) {
    if (!m || m.is_system || m.is_user) continue;
    const s = String(m.mes ?? '');
    if (/^\s*\[OG CATALOG PAGE\]/.test(s)) continue;

    for (const q of s.matchAll(ACH_LINE)) {
      recordStory(K.stripMd(q[1]).split(/\s*\|\s*/));
    }

    const h = K.readHeader(s);
    const day = h ? today(h) : null;
    const diedHere = (s.match(/\[You(?:['’]ve| have)? died\b/gi) || []).length;
    if (diedHere) {
      for (let i = 0; i < diedHere; i++) {
        if (prevDeathDay != null && day != null && Math.abs(day - prevDeathDay) <= 1) twelveHourLock = true;
        prevDeathDay = day ?? prevDeathDay ?? totalDeaths;
        totalDeaths++;
      }
    }
    if (/\b(?:12|twelve)[-\s]+hour\s+(?:login\s+)?(?:lock(?:out)?|restriction|penalty|ban)\b/i.test(s)) {
      twelveHourLock = true;
    }

    if (h) {
      for (const a of K.playerIdentity(h).aliases) if (a.length >= 2) heroAliases.add(a);
      if ((h.lv || 0) > maxLv) maxLv = h.lv;
      const line = h.line || '';
      if (!h.real && h.lv < 50 && /northern snowfields|frostlight|glacier/i.test(line)) northLowLv = true;

      if (!h.real && /\bhell\b/i.test(line)) {
        if (inHellDeaths == null) inHellDeaths = totalDeaths;
      } else if (!h.real && inHellDeaths != null && totalDeaths === inHellDeaths) {
        returnFromHell = true;
      }

      if (h.party?.length) hadParty = true;
      if (h.guild) hadGuild = true;
      if (h.divine?.step) hadDivine = true;
      if ((h.divine?.epics || 0) >= 1) epicWritten = true;
      if ((h.crafts?.length || 0) >= 5) fiveTrades = true;
      if ((h.crafts || []).some((c) => /^(?:Craftsman|Legendary)$/i.test(c.r))) isCraftsman = true;
      for (const hold of h.holdings || []) {
        if (hold.k === 'home' || hold.k === 'shop' || hold.k === 'land') hadLand = true;
        if (hold.k === 'mount' || hold.k === 'pet') hadMountOrPet = true;
      }

      if (h.real) {
        if (lastInDay != null) wentReal = true;
      } else if (day != null) {
        if (wentReal && lastInDay != null && day - lastInDay >= 14) awayReturn = true;
        lastInDay = day;
      }

      if ((h.raw || []).some((l) => /^(?:Modes\s*:.*\bBranch\s*:|Branch\s*:\s*(?!canon\b|unchanged\b|none\b|no\b))/i.test(l))) branched = true;

      if (h.fight) {
        if (h.hp != null && h.hp > 0 && h.hp <= 10) lowHpFightDeaths = totalDeaths;
        if (h.hp != null && h.hp === 1) oneHpFightDeaths = totalDeaths;
        if (raidOf(h)) raidFightDeaths = totalDeaths;
        for (const r of h.fight.rows || []) {
          const lm = `${r.name} ${r.note || ''}`.match(/\b(?:Lv|Lvl|Level)\.?\s*(\d+)/i);
          if (lm && Number(lm[1]) >= (h.lv || 1) + 50 && !(h.me && r.who === h.me)) {
            highFoeDeaths = totalDeaths;
          }
        }
      } else {
        const fled = /\b(?:fled|escaped|ran away|retreated)\b/i.test(s);
        if (lowHpFightDeaths != null && totalDeaths === lowHpFightDeaths && !fled) survivedEleven = true;
        if (oneHpFightDeaths != null && totalDeaths === oneHpFightDeaths) survivedOneHp = true;
        if (highFoeDeaths != null && totalDeaths === highFoeDeaths && !fled) beatBigger = true;
        if (raidFightDeaths != null && totalDeaths === raidFightDeaths) survivedRaid = true;
        lowHpFightDeaths = oneHpFightDeaths = highFoeDeaths = raidFightDeaths = null;
      }

      if (hasEnhanceLevel(h.gear, 6) || hasEnhanceLevel(h.bag, 6)) plus6 = true;
      if (hasEnhanceLevel(h.gear, 10) || hasEnhanceLevel(h.bag, 10)) plus10 = true;

      if ((h.cast || []).some((c) => (c.who?.n || c.name) === 'Khan') && /["“][^"”\n]{16,}["”]/.test(s)) {
        khanSpoke = true;
      }
    }

    const bonds = K.readBonds(s);
    if (bonds) {
      for (const b of bonds) {
        const bk = norm(b.who?.n || b.name);
        if (!bk) continue;
        const prev = bondPeak.get(bk) ?? -999;
        if (b.d > prev) bondPeak.set(bk, b.d);
        if (b.d >= 90) bond90 = true;
        if (b.h != null && b.h >= 70) heart70 = true;
        if ((bondPeak.get(bk) ?? 0) >= 80 && b.d <= -20) betrayed80 = true;
      }
    }

    if (/\[Crafted\s*:[^\]\n]*\bRare\b/i.test(s)) craftRare = true;
    if (/\[Crafted\s*:[^\]\n]*\bEpic\b/i.test(s)) craftEpic = true;
    if (/\[Crafted\s*:[^\]\n]*\b(?:Unique|Legendary|Myth)\b/i.test(s)) craftMaster = true;
    if (/\[(?:An\s+)?Epic(?:\s+\d+)?\s*:/i.test(s) || /\[(?:First|New)\s+Epic\b/i.test(s)) epicWritten = true;
    if (/\+(?:8|9|10)\b[^.\n]{0,80}\b(?:destroyed|shattered|turned to dust|crumbled to dust)\b|\b(?:enhancement|upgrade)\s+failed[^.\n]{0,60}\b(?:destroyed|shattered|dust)\b/i.test(s)) {
      dustEnhanced = true;
    }
    if (/["“][^"”\n]*\bBlessed by the gods\b[^"”\n]*["”]/i.test(s)) blessedNpc = true;
    if (/["“][^"”\n]*\bCorrupt\b[^"”\n]*["”]/i.test(s)) corruptNpc = true;

    for (const wm of s.matchAll(/\[World message[^:\]]*:\s*([^\]\n]+)\]/gi)) {
      const body = norm(wm[1]);
      if ([...heroAliases].some((k) => body.includes(k)) || /\b(?:player|you|your)\b/.test(body)) {
        playerWorldMsg = true;
      }
    }
  }

  const h = st?.head;
  if (hasEnhanceLevel(st?.loot, 6)) plus6 = true;
  if (hasEnhanceLevel(st?.loot, 10)) plus10 = true;
  if (st?.deaths >= 2 && prevDeathDay != null && !twelveHourLock && /twelve-hour|12-hour/i.test(wd?.text || '')) {
    twelveHourLock = true;
  }
  if (h?.divine?.step) hadDivine = true;

  const autoGrant = (stdName, reason) => {
    const k = norm(stdName);
    const std = STD_BY_KEY.get(k);
    if (!std || earned.has(k)) return;
    earned.set(k, {
      key: k,
      cat: std.cat,
      name: std.name,
      how: reason || std.cond,
      reward: std.reward,
      source: 'auto',
      std: true,
    });
  };

  // Objective milestone checks (Layer 1 auto-detection)
  if ((st?.visited?.size || 0) >= 10) autoGrant('Ten Towns', `Visited ${st.visited.size} distinct places.`);
  if (northLowLv) autoGrant('North of Sense', 'Reached the Northern Snowfields before Lv 50.');
  if (returnFromHell) autoGrant('Return Ticket', 'Entered Hell and walked back out alive.');
  if (survivedEleven) autoGrant('Eleven Percent', 'Won a fight after dropping to 10% HP or below.');
  if (survivedOneHp) autoGrant('One HP and a Dream', 'Survived a battle at 1% HP.');
  if (beatBigger) autoGrant('Bigger Than Me', 'Defeated a foe 50+ levels above you.');
  if (craftRare) autoGrant('Rare on a Tuesday', 'Crafted a Rare-rated item.');
  if (craftEpic) autoGrant('Epic Backache', 'Crafted an Epic-rated item.');
  if (craftMaster) autoGrant('Masterwork', 'Crafted a Unique, Legendary, or Myth item.');
  if (fiveTrades || (h?.crafts?.length || 0) >= 5) autoGrant('Five Trades', 'Reached rank in five trades.');
  if (isCraftsman || (h?.crafts || []).some((c) => /^(?:Craftsman|Legendary)$/i.test(c.r))) autoGrant('Craftsman', 'Reached Craftsman rank in a trade.');
  if (plus10) autoGrant('Ten', 'Obtained or forged a +10 enhanced item.');
  if (dustEnhanced) autoGrant('Dust', 'Lost an item while enhancing past +8.');
  if (bond90) autoGrant('Ride or Die', 'Reached 90+ Friend bond with someone.');
  if (heart70) autoGrant('Stolen Heart', 'Reached 70+ Heart bond with someone.');
  if ((st?.vows?.length || 0) >= 1) autoGrant('Til Death Do Us Part', 'Married an NPC under Satisfy wedding rules.');
  if (betrayed80) autoGrant('Unforgivable', 'Betrayed someone whose bond had reached 80+.');
  if (maxLv >= 100) autoGrant('Century Club', 'Reached Level 100 in Satisfy.');
  if (maxLv >= 200) autoGrant('Transcendent Pace', 'Reached Level 200 in Satisfy.');
  if (maxLv >= 300) autoGrant('Third Advancement Tier', 'Reached Level 300 in Satisfy.');
  if (hadGuild || (st?.guild?.length || 0) > 0) autoGrant('Banner Raised', 'Joined or founded a guild.');
  if (hadDivine) autoGrant('Living Legend', 'Ascended beyond mortal ranks.');
  if (rank != null && rank <= 10000) autoGrant('Four Digits', `Entered world rank #${rank.toLocaleString('en-US')}.`);
  if (rank != null && rank <= 1000) autoGrant('Three Digits', `Entered world rank #${rank.toLocaleString('en-US')}.`);
  if (rank != null && rank <= 100) autoGrant('Two Digits', `Entered world rank #${rank.toLocaleString('en-US')}.`);
  if (w?.pub === false && rank != null && rank <= 10000) autoGrant('Anonymous', 'Hid your name while ranked in the top 10,000.');
  if (playerWorldMsg) autoGrant('World Message', 'Your deed echoed across Satisfy in a World Message.');
  if ((nm?.bounties || []).some((b) => /\bgold\b/i.test(b.sum) && parseGold(b.sum) > 100)) {
    autoGrant('Wanted', 'A bounty over 100 gold was posted on your head.');
  }
  if (awayReturn) autoGrant('Hello Again', 'Returned to Satisfy after 14+ days away.');
  if ((lf?.in || 0) >= 18) autoGrant('Eighteen-Hour Grind', 'Stayed logged in for 18+ real hours in a stretch.');
  if (branched) autoGrant('Butterfly', 'Turned canon history onto a new branch.');
  if (hadLand) autoGrant('Lord of the Land', 'Acquired a home, shop, or territory in Satisfy.');

  // Satisfy MMO category auto-detectors
  if (hadParty) autoGrant('First Party', 'Fought or travelled in a party.');
  if (survivedRaid) autoGrant('First Raid', 'Faced a named raid boss and survived.');
  if (plus6 || plus10) autoGrant('Glow of +6', 'Wielded or crafted an item enhanced to +6 or higher.');
  if (twelveHourLock) autoGrant('Twelve-Hour Timeout', 'Hit Satisfy’s 12-hour lockout after dying twice in 24 hours.');
  if (totalDeaths >= 5) autoGrant('Frequent Respawner', `Respawned from grey light ${totalDeaths} times.`);
  if (hadMountOrPet) autoGrant('Saddle Up', 'Acquired a mount or loyal pet in Satisfy.');
  if (blessedNpc) autoGrant('Blessed by the Gods', 'An NPC revered you as one of the Blessed.');
  if (corruptNpc || (nm?.infamy?.n || 0) >= 50) autoGrant('Corrupt', 'Drew town-barring Infamy or an NPC’s curse as Corrupt.');
  if ((wd?.traces || []).some((t) => t.p) || /\[Auction\s+(?:sold|cleared|completed)\s*:/i.test(wd?.text || '')) {
    autoGrant('Auctioneer', 'Sold an item to another player or at auction.');
  }
  if (epicWritten) autoGrant('First Epic', 'Your deeds were inscribed into an Epic.');
  if (khanSpoke) autoGrant('What Khan Said', 'Heard Khan’s advice directly from Khan.');

  // Aggregate bonuses from all earned achievements
  const bonuses = { stats: {}, free: 0, titles: [], perks: [] };
  const allEarned = [...earned.values(), ...extra];
  for (const a of allEarned) {
    const p = parseReward(a.reward);
    for (const [sk, sv] of Object.entries(p.stats)) bonuses.stats[sk] = (bonuses.stats[sk] || 0) + sv;
    bonuses.free += p.free;
    if (p.title) bonuses.titles.push({ name: p.title, achName: a.name, reward: a.reward });
    if (p.perk) bonuses.perks.push({ achName: a.name, text: p.perk });
  }

  return {
    earned,
    list: [...earned.values()],
    extra,
    all: allEarned,
    total: ACHIEVE.length,
    stdCount: earned.size,
    bonuses,
  };
}

/**
 * Merges earned achievement titles into st.titles so Bag → Titles and titlePrompt see them immediately.
 * Idempotent and swipe-safe because st is rebuilt fresh from chat on every refresh().
 */
export function mergeAchievementTitles(st, ach) {
  if (!st?.titles || !ach?.bonuses?.titles?.length) return;
  const day = st.head?.day || '';
  const at = st.at >= 0 ? st.at : 0;
  for (const t of ach.bonuses.titles) {
    const k = K.titleKey(t.name);
    if (!k || st.titles.has(k)) continue;
    st.titles.set(k, { k, n: t.name, fx: `Unlocked via achievement "${t.achName}".`, i: at, day });
  }
}

/** Said once: what the system has just noticed, so the next reply shows its window. Costs nothing on every other turn. */
export function earnedPrompt(ach, b, turns = 0) {
  if (!ach || !b) return '';
  const at = (b.achAt ??= {}), L = ach.all.filter((a) => a.source === 'auto' && at[a.key] != null && turns - at[a.key] < 2);
  return L.length ? `[OG-EARNED, silent: the system has just noticed this. Print the window once, on its own line where it fits, and move only what it gives.\n${L.slice(0, 2).map((a) => `[Achievement: ${a.name} | ${String(a.how || '').replace(/\.$/, '')} | ${String(a.reward || '').replace(/\.$/, '')}]`).join('\n')}\nNever print this line.]` : '';
}
