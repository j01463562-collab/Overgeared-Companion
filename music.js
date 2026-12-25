// The soundtrack. Which piece belongs to the scene, and the player that fades one into the next and loops it without a seam.
import { TRACKS, LIGHT } from './music-data.js';

// ------------------------------------------------------------------ choosing
/** Every raid boss has a piece of its own. */
export const BOSS = {
  'Guardian of the Forest': 'guardian_forest', Malacus: 'malacus', 'The Labyrinth Guardian': 'labyrinth', 'Hell Gao': 'hellgao', 'The Ancient Weapons': 'weapons', 'Elfin Stone': 'elfin', Belial: 'belial', Cray: 'cray', Berith: 'berith',
  Fenrir: 'fenrir', Drasion: 'drasion', 'Baal, the hand at the door': 'baal', 'The Mayor of Rats': 'mayor_rats', 'Grandmother Frost': 'frost', 'Sir Nobody': 'sir_nobody', 'The Orchard That Walks': 'orchard', 'Captain Low Tide': 'low_tide',
  'The Choir': 'the_choir', 'Old Debt': 'old_debt', 'The Lighthouse': 'lighthouse', 'The Forty-First Winter': 'winter41', "The Understudy's Last Role": 'understudy', 'Judge Without Mercy': 'judge', 'Quicksilver Sow': 'sow',
  'The Bridegroom of Glass': 'bridegroom', 'Seven Times Seven': 'sevens', 'The Drowned Parliament': 'parliament', 'Ninefold Wen': 'wen', 'Marshal of the Last Trench': 'trench', 'Mother of Ladders': 'ladders', 'The Unfinished Dragon': 'unfinished',
  'Saint of the Broken Scale': 'saint', 'Emperor of an Empty Country': 'emperor', 'The Year Without a Summer': 'nosummer', 'What the Abyss Kept': 'abyss_kept', 'The Second Draft': 'second_draft', Nought: 'nought',
};
const SERVANT = /servants? of yatan|yatan'?s? (?:high )?servants?|\b(?:neberius|balak|dark bus|tallos|aliburn|silvenas|elfin stone|malacus)\b|\b(?:pope|archbishop|cardinal|high priest(?:ess)?|avatar|apostle|saint(?:ess)?)\b.*\byatan\b|\byatan\b.*\b(?:pope|archbishop|cardinal|high priest(?:ess)?|avatar|apostle|saint(?:ess)?)\b/i;
const CULT = /\byatan\b|\bcultists?\b|\bdark (?:priest|priestess|acolyte|deacon|bishop)s?\b|\bblack[- ]robes?\b/i;
// what stands on the other side, first match wins; the name of a foe says more than the ground
const FOES = [
  [/\b(?:dragons?|drakes?|wyverns?|trauka|bunhelier|nevartan|raiders|cranbel|gujel|refrakt)\b/i, ['battle_dragon']],
  [/\b(?:gods?|goddess(?:es)?|angels?|archangels?|seraph(?:im)?|valkyries?|zeratul|chiyou|dominion|judar|hanul|yangbans?)\b/i, ['battle_god']],
  [/\b(?:demons?|devils?|hell\w*|imps?|baal|amoract|marbas|leraje|agares|succub\w+|incub\w+|balrogs?|fiends?|demonkin)\b/i, ['battle_demon']],
  [/\b(?:vampires?|dukes? of blood|marie rose|braham|beriache)\b/i, ['battle_undead', 'battle_night']],
  [/\b(?:undead|skeletons?|zombies?|ghouls?|liche?s?|wraiths?|ghosts?|spect(?:er|re)s?|revenants?|death knights?|mumm(?:y|ies)|corpses?|bones?)\b/i, ['battle_undead']],
  [/\b(?:army|legion|battalion|regiment|company of|soldiers|knights|cavalry|garrison|siege|troops|war ?host)\b/i, ['battle_war']],
  [/\b(?:wol(?:f|ves)|bears?|boars?|tigers?|lions?|spiders?|serpents?|snakes?|beasts?|bulls?|birds?|hawks?|griffons?|griffins?|trolls?|ogres?|orcs?|golems?|mammoths?|apes?|hounds?|lizards?|crabs?|worms?|scorpions?|treants?|slimes?|rabbits?|goose|geese|rats?)\b/i, ['battle_beast']],
];
const CASTLE = /\bthrone|\bcourt|\baudience|\bpalace|\bcastle|\bmanor|\bchateau|\bcitadel|\bkeep\b|\bhall\b/i;
const BIG = /\b(?:field boss|raid boss|boss|named|guardian|warden|king|queen|lord|lady|emperor|colossus|titan|chieftain|warlord|overlord|patriarch|matriarch|ancient|great)\b/i;
export const night = (hr) => hr != null && (hr >= 21 || hr < 5);

function fight(o) {
  const all = o.foes.join(' · '), hp = o.hp;
  if (o.raid && BOSS[o.raid.name]) return { k: `boss:${o.raid.name}`, L: [BOSS[o.raid.name]], hot: o.raid.n > 1 ? o.raid.i / (o.raid.n - 1) : 0, boss: true };
  // the god himself, not his cult: the opera; near the end it turns over into its last hour
  if (o.foes.some((f) => /\byatan\b/i.test(f) && !SERVANT.test(f) && !/\b(?:cult|priest|church|follower|believer|temple|knight|guard|order|worshipp?er|soldier|acolyte|monk|deacon|bishop|paladin|of yatan)/i.test(f))) return { k: hp != null && hp < 40 ? 'yatan2' : 'yatan', L: hp != null && hp < 40 ? ['yatan_end', 'yatan'] : ['yatan', 'yatan_end'], hot: 0, boss: true };
  if (SERVANT.test(all)) return { k: 'servant', L: ['yatan_servant', 'malacus'], hot: hp == null ? 0 : (100 - hp) / 100, boss: true };
  if (CULT.test(all)) return { k: 'cult', L: ['yatan_cult', 'malacus'], hot: 0 };
  const F = FOES.find(([re]) => re.test(all)), big = o.foes.length === 1 && BIG.test(all);
  if (F && !(big && F[1][0] === 'battle_beast')) return { k: F[1][0], L: big ? [...F[1], 'boss_one', 'boss_two'] : F[1], hot: 0, boss: big };
  if (big) return { k: 'boss', L: ['boss_one', 'boss_two'], hot: hp == null ? 0 : (100 - hp) / 100, boss: true };
  if (o.arena || (o.foes.length === 1 && o.person)) return { k: 'duel', L: o.region === 'east' ? ['battle_east', 'battle_duel'] : ['battle_duel'], hot: 0 };
  if (o.region === 'east') return { k: 'east', L: ['battle_east'], hot: 0 };
  const g = { sea: ['battle_sea'], deep: ['battle_deep'], hell: ['battle_demon'], sky: ['battle_god', 'battle_field'], town: ['battle_town'], tokyo: ['battle_duel'] }[o.ground];
  if (g) return { k: `g:${o.ground}`, L: g, hot: 0 };
  return night(o.hour) ? { k: 'nightfight', L: ['battle_night', 'battle_field'], hot: 0 } : { k: 'field', L: ['battle_field', 'battle_night'], hot: 0 };
}
const words = (t, re) => (String(t || '').match(re) || []).length;
// rooms and corners: they win over the town around them. [what the spot is called, by day, by night]
const SPOTS = [
  [/\bball ?room|\bball\b|\bwaltz|\bmasquerade/i, ['castle_ball', 'castle_court']],
  [/\bthrone|\bcourt (?:room|hall|yard)|\broyal court|\baudience (?:hall|chamber)|\b(?:royal|imperial|king'?s|queen'?s) (?:hall|palace|castle)|\bpalace\b|\bcastle\b|\bmanor\b|\bchateau\b|\bcitadel\b/i, ['castle_ball', 'castle_court'], ['castle_night', 'castle_ball']],
  [/\bcasino|\bgambling|\bblack ?market|\bblood bar/i, ['undercity', 'gilded']], [/\bauction|\bgilded hall/i, ['gilded']], [/\btheat(?:er|re)|\bopera\b|\bstage\b/i, ['gilded', 'castle_ball']],
  [/\binn\b|\btavern|\bpub\b|\bale ?house|\bbeer|\bbar\b|\bcanteen|\bwarm goat/i, ['tavern', 'town_fair'], ['tavern']],
  [/\bmachine|\bmagitech|\bengine/i, ['machine_works']], [/\bsmith(?:y|ies)|\bforge|\banvil|\bfoundry|\bworkshop/i, ['smithy', 'forge_work'], ['smithy']], [/\bmage tower|\bmagic tower|\bobservatory|\balchem/i, ['mage_tower', 'library']], [/\blibrary|\barchives?|\bbook ?(?:shop|store)|\bacademy|\bstudy\b/i, ['library']],
  [/\bcathedral|\bchurch|\bvatican|\bchapel|\bmonastery|\babbey|\bbasilica/i, ['vatican', 'temple']], [/\btemple|\bshrine|\bsanctuary/i, ['temple', 'vatican']],
  [/\bgraveyard|\bcemetery|\bcrypt|\bcatacomb|\bossuary|\bbarrow\b/i, ['graveyard']], [/\btombs?\b|\bmausoleum|\bsepulch/i, ['tomb']],
  [/\bdragon'?s? (?:nest|lair|den)|\bnest\b|\blair\b|\bdragon bone/i, ['dragon_lair']], [/\bprison|\bcells?\b|\bjail|\bgaol|\boubliette/i, ['prison', 'dungeon']], [/\bmines?\b|\bmine ?shaft|\bquarry/i, ['mine', 'cave']], [/\bvolcan|\blava\b|\bcrater|\bmagma/i, ['volcano']], [/\bairship|\bflying ship|\bskyship|\baerie|\bairfield/i, ['airship']], [/\bglacier|\bice (?:cave|field)/i, ['glacier', 'snow']], [/\bdungeon|\blabyrinth|\bmaze|\bsewer|\bundercity|\bfloor \d+|\bvault\b/i, ['dungeon', 'cave']], [/\bcaves?\b|\bcavern|\bgrotto|\btunnel|\bunderground/i, ['cave', 'dungeon']],
  [/\bruins?\b|\bold battlefield|\bremains\b/i, ['ruins']], [/\barena|\bcolosseum|\bstadium|\bcoliseum|\btournament|\btokyo dome|\bcompetition/i, ['arena']],
  [/\bharbou?r|\bdocks?\b|\bpier\b|\bquays?\b|\bport\b|\bfish market/i, ['harbour', 'sea'], ['harbour', 'town_night']], [/\b(?:war|siege|army|military) ?camp|\bbarracks|\bfortress|\bgarrison|\bbattlements|\bramparts|\bfront ?line/i, ['war_camp', 'battle_war'], ['war_camp']],
  [/\bcampfire|\bcamp\b|\btents?\b/i, ['night', 'road_wild'], ['night']], [/\bfarm|\bbarn\b|\bterraces?\b|\bpaddock|\borchard/i, ['farm', 'village'], ['night']], [/\bcanal|\bgondola/i, ['canal']], [/\bswamp|\bfen\b|\bmarsh|\bbog\b/i, ['swamp']],
];
// Every named place of the world: 'pieces by day / pieces by night'. Without a slash both are the same. The scene picks one and moves on to the next after a while.
const HOME = Object.fromEntries(`
Winston: town_day town_fair village / town_night
Bairan: village town_day / town_night
Northern End Cave: cave glacier yatan_temple
Patrian: town_day castle_court / town_night
Reinhardt: overgeared_city town_day castle_court / town_night castle_night
Reidan: overgeared_city farm main / town_night main
Vampire Cities: vampire_city castle_blood
Kesan Canyon: desert road_wild ruins
Northern Snowfields: snow orc_village
Frontier: road_wild mountains war_camp / night
Rolling and the Vatican: vatican town_day / vatican temple
Cork Island: islands sea
Behen Archipelago: islands sea
Siren Kingdom: siren sea
Titan and the Saharan Empire: empire castle_court / empire castle_night
The Abyss: abyss prison
Talima: dwarves volcano forge_work
Gauss Kingdom and the Evil Eyes: town_day castle_court / town_night
Valhalla: castle_war empire / castle_war town_night
Fold, Rio and the small kingdoms: town_day castle_court town_fair / town_night
Boundary Forest: elves forest fairy / elves forest_deep
Sword Grave: glacier war_god
Red Sea and the War God's Ruins: war_god sea
Twilight Orc Kingdom: steppe orc_village
Tower of Wisdom: tower mage_tower
Hell: hell abyss castle_demon
Asgard: heaven zodiac
Overgeared World: overgeared_hall main heaven
No Offspring Tomb: tomb ruins
Pangea: east tea_road / east tea_road
Kars and the Cho Kingdom: east east_court
Xing Kingdom: east_court east
Kaya and Pa: tea_road east
Hwan Kingdom: east_court zodiac
Full Moon Fortress: moon_fortress castle_war
Starting villages: village town_day / town_night village
Dungeons of the West: dungeon cave
Two worlds: home tokyo_day / tokyo_night
Nagamine house: home
Hello work and building sites: office tokyo_day
Shinjuku: tokyo_day cafe / kabukicho tokyo_night
Akihabara: akiba tokyo_day / akiba tokyo_night
Shibuya and Harajuku: tokyo_day akiba / tokyo_night kabukicho
Sehee's school: school
S.A. Group tower: office
Tokyo Dome and stadiums: arena tokyo_day
Yura's penthouse: cafe home / tokyo_night home
Kyoto and Nara: kyoto
Hokkaido and the north: snow home
Okinawa: okinawa
Mount Fuji and Hakone: kyoto mountains
Hospital: hospital
Internet: akiba tokyo_day / tokyo_night akiba
The rich and the hidden: office gilded
Seoul: tokyo_day akiba cafe / kabukicho tokyo_night
The world outside Japan: cafe tokyo_day / tokyo_night
Small places of a day: cafe home / tokyo_night cafe
Pedro: temple village / temple town_night
Grey Forest: forest_deep forest
Mysterious Forest: fairy forest / forest_deep fairy
Suaz Mountains: mountains road_wild
Sunken lighthouse and Pearl Island: castle_ruin sea
Beldon and the Lilton Desert: desert volcano
Trempet: village sorrow / town_night
Lubana: castle_war sea
Haken and Rotemon: town_day town_fair / town_night
Arc Kingdom and its canal: canal town_day / canal
Gerad Mountain: mountains smithy
Heraris and Hemilton: snow glacier
Galgunos Temple: ruins temple
Trauka's Nest: dragon_lair volcano
Tower of Eternity: tower mage_tower
Tower that grows: mage_tower tower
Howl fortress: castle_war war_camp
Vampire tourism: vampire_city undercity
Overgeared skyline: airship overgeared_city / airship
Asgard's back door: heaven war_camp
Hell for beginners: hell undercity
Pangea's surroundings: east zodiac
Red ships and tea roads: tea_road harbour
Player spots: town_fair town_day / town_night
Village square: village town_day / town_night
Eternal Kingdom: town_day road castle_court / town_night
Frostlight Orc Village: orc_village snow
Yurt Pass: steppe snow
Old Crown Mine: mine cave
Drift Market: snow town_fair
Hollowbell: village temple / town_night
Butter Bridge: village canal / town_night
Grenier: mountains cave
Chaos Mountains: mountains abyss
Lantern Fen: swamp fairy
Pinecourt: castle_court forest / town_night
Salt Orchard: fairy village
Stitch: town_fair village / town_night
Mallowmere: canal village / night
Ember Ford: smithy village / town_night
Verrin's Rest: farm village / town_night
Quarrel: farm village / town_night
Five Forbidden Zones: abyss ruins
Glass Moor: desert tomb
Well Without Rope: abyss night
Saint Ode's Orchard: farm temple / night
Galest: harbour sea / harbour town_night
Rolling: town_day vatican / town_night
Dran Valley and Crime Forest: forest_deep undercity
Butin Barony: farm village / night
Penan: town_fair town_day / town_night
Belto Kingdom: castle_war town_day / town_night
Fold Kingdom: castle_war town_day / town_night
Rio Kingdom: harbour town_day / town_night
Haken Kingdom: town_day castle_court / town_night
Rotemon Kingdom: town_fair town_day / town_night
Murray Kingdom: town_day village / town_night
Media Kingdom: town_day castle_court / town_night
Taylor Kingdom: village town_day / town_night
Rebecca's Highway: road temple / night
Skaner Row: gilded town_fair / town_night
Haspachi Canal City: canal town_fair / canal
Titan, Rose Ward: castle_court empire / castle_night
Titan, the Undercity: undercity dungeon
Titan, Palace of Red Energy: empire castle_ball / castle_night empire
Zebra's Earldom: sorrow war_camp / town_night
Imperial Airfield of Rigal: airship empire
Magic Machine Works: machine_works forge_work
Elliter Mine: mine dwarves
Pandemonium Vault: prison dungeon
Dwarf Stairs: dwarves mine
Reinhardt, Old Palace Quarter: castle_ball castle_court overgeared_hall / castle_night
Reinhardt, Smiths' Mile: smithy forge_work / smithy
Reinhardt, Guildhall Square: overgeared_hall overgeared_city / overgeared_hall town_night
Reidan, Radish Terraces: farm
Reidan, Mage Tower: mage_tower library
Seventh City: castle_blood vampire_city
Sword Grave Glacier: glacier war_god
East Continent: east tea_road
Kaya Kingdom: tea_road east
Pa Kingdom: east islands
Chiaotzu: east_court gilded
Red Phoenix Forge: forge_east zodiac
Hwang Gildong's Hideout: tea_road east
Hwan Border Steps: zodiac mountains
Twelve Zodiac Gates: zodiac
Paper Moon Pass: tea_road mountains
Bamboo Ledger: tea_road library
Cho Pottery Coast: east sea
Lotus Ferry: tea_road canal
Garrison of Straw: war_camp east
Moonless Port: undercity harbour
Asgard, the Golden Stairs: heaven zodiac
Asgard, Hall of Doors: heaven castle_night
Elemental World: fairy volcano sea
Cultivation World: moon_fortress zodiac
Full Moon Lower Town: moon_fortress tea_road
Dragon Bone Reef: dragon_lair sea
War God's Steps: war_god mountains
Sunken Bell Islands: islands siren
Lion's Castle: castle_ruin sea
Hidden Clouds: moon_fortress heaven
Kanda used-book street: cafe library / cafe
Ueno and Ameyoko: tokyo_day cafe / tokyo_night
Ikebukuro: tokyo_day akiba / kabukicho tokyo_night
Tsukiji and Toyosu: tokyo_day cafe / tokyo_night
Odaiba: tokyo_day cafe / tokyo_night
Kabukicho: tokyo_day kabukicho / kabukicho
A capsule sauna: cafe tokyo_night / tokyo_night
A danchi in the west: home tokyo_day / home tokyo_night
Yokohama: cafe tokyo_day / tokyo_night
Osaka: tokyo_day akiba / kabukicho
Nagoya workshops: machine_works tokyo_day
Fukuoka and the south: tokyo_day okinawa / tokyo_night
Sendai coast: kyoto home
Kaohsiung node: office tokyo_night
National Museum of Satisfy: library office
Players' union hall: office arena
Hospital capsule ward: hospital
Reedham: castle_ruin village farm / night castle_ruin`.trim().split('\n').map((l) => { const [n, r] = l.split(/: /), [a, b] = r.split(' / ').map((x) => x.split(' ')); return [n, [n, a, b || a]]; }));
export const homes = () => HOME;
/** A castle sounds like its owner: royal ones dance, the others do not. */
function castle(o, dark) {
  const at = `${o.spot || ''} ${o.parts || ''} ${o.place || ''}`, t = o.text || '', L = (...x) => x;
  if (/\byatan/i.test(at) || words(t, /\byatan\b/gi) >= 2) return L('yatan_castle', 'yatan_temple');
  if (/vampire|seventh city|elfin|blood/i.test(at)) return L('castle_blood', 'vampire_city'); if (/\bhell\b|demon|abyss|infernal/i.test(at)) return L('castle_demon', 'hell'); if (/asgard|heaven|\bgods?\b/i.test(at)) return L('heaven');
  if (/ruin|abandon|haunt|broken|lion|fallen|forgotten|cursed|reedham|empty/i.test(at) || words(t, /\b(?:ruin\w*|abandon\w*|haunt\w*|cobweb\w*|collapsed|overgrown|derelict)\b/gi) >= 2) return L('castle_ruin', 'castle_night');
  if (/dwar[fv]|talima/i.test(at)) return L('dwarves', 'forge_work'); if (/undersea|siren/i.test(at)) return L('siren'); if (/full moon|cultivat|cloud/i.test(at)) return L('moon_fortress'); if (o.region === 'east') return L('east_court', 'east');
  if (/titan|saharan|imperial/i.test(at)) return dark ? L('castle_night', 'empire') : L('empire', 'castle_court'); if (/\bice\b|frost|frozen|winter|glacier/i.test(at) || o.climate === 'cold') return L('castle_ice', 'snow');
  if (/fortress|howl|lubana|valhalla|belto|keep\b|citadel|bastion|stronghold/i.test(at)) return L('castle_war', 'war_camp'); if (/overgeared|reidan/i.test(at)) return dark ? L('castle_night', 'overgeared_hall') : L('overgeared_hall', 'castle_ball', 'castle_court');
  return dark ? L('castle_night', 'castle_court') : L('castle_ball', 'castle_court');
}
/** Somebody is at the anvil: the hammer sets the beat. */
const HAMMER = /\b(?:hammer(?:s|ed|ing)?|anvil|forg(?:e|es|ed|ing)|smith(?:s|ing)|tongs|quench\w*|bellows|billet|ingots?|red[- ]hot|white[- ]hot|strikes?|heats?|temper(?:s|ed|ing)|fold(?:s|ed|ing)|crafts?|crafting|melt\w*|smelt\w*)\b/gi;
const AT_IT = /\b(?:i|we)(?:'ll|'m| will| am| start| begin| go| want| try| keep| continue| finish)?(?: to| on)? ?(?:(?:hammer|forge|craft|smith|smelt|repair|reforge|forging|crafting|hammering|smithing|smelting|repairing)\b[^.!?]{0,60}|mak(?:e|ing) (?:an?|the|my|some|another|\d+)(?: (?!about\b|for\b|with\b|at\b|in\b|of\b|to\b)[\w'-]+){0,3} ?(?:swords?|daggers?|blades?|armou?r|shields?|spears?|axes?|bows?|gauntlets?|helmets?|arrowheads?|rings?)\b)|\b(?:legendary blacksmith'?s? (?:craftsmanship|affection)|item (?:creation|production)|pagma'?s swordsmithing)\b/i;
const METAL = /\b(?:swords?|daggers?|blades?|armou?r|shields?|spears?|axes?|bows?|gloves?|boots|helmets?|rings?|items?|weapons?|ore|steel|iron|mithril|adamantium|orichalcum|blackening|pavranium|gauntlets?|hammer|forge|anvil|arrowheads?|jaffa|breath)\b/i;
function forging(o) {
  const said = String(o.said || ''), t = o.text || '', hit = said.match(AT_IT), n = words(t, HAMMER), smithy = /\bsmith(?:y|ies)|\bforge|\banvil|\bfoundry/i.test(o.spot || '');
  if (!(hit && METAL.test(said)) && !(n >= 4 && (smithy || n >= 6)) && !/\[(?:Crafted|Item (?:created|completed|production))\b/i.test(t)) return null;
  const great = /\b(?:legendary|myth(?:ic|ical)?|god-grade|dragon (?:weapon|armou?r)|unique)[- ]?(?:rat\w+|item|grade|weapon|armou?r)?\b[^.\n]{0,80}\b(?:born|completed?|created?|finished|done|made)\b|\b(?:born|completed?|created?|finished)\b[^.\n]{0,80}\b(?:legendary|myth(?:ic|ical)?)\b/i.test(t);
  return great ? { k: 'forge!', L: ['forge_legend', 'forge_work'], hot: 0 } : { k: 'forge', L: o.region === 'east' ? ['forge_east', 'forge_work'] : ['forge_work', 'smithy'], hot: 0 };
}
const CLIMATE = { cold: ['snow', 'road_wild'], desert: ['desert'], east: ['east'], sea: ['sea', 'islands'] };

/** The scene in, the pieces that suit it out: { k: a name for the scene, L: pieces in order, hot: 0 to 1 how far a boss is gone }. */
export function pick(o) {
  if (!o) return { k: 'title', L: ['main'], hot: 0 };
  const hr = o.hour, dark = night(hr), by = (r) => (dark && r[2]) || r[1], t = o.text || '';
  if (o.fight) return fight(o);
  if (o.won) return { k: 'won', L: ['victory'], hot: 0, once: true };
  if (o.dead) return { k: 'dead', L: ['void', 'sorrow'], hot: 0 };
  const F = !o.real && forging(o); if (F) return F;
  if (words(t, /\b(?:funeral|coffin|mourn\w*|grave(?:side|stone)?|sobb?\w*|weep\w*|wept|grief|farewell|last breath|body bag)\b/gi) >= 3) return { k: 'sorrow', L: ['sorrow'], hot: 0 };
  if (words(t, /\b(?:kiss\w*|blush\w*|heartbeat|holds? (?:my|your|his|her|their) hand|fingers? (?:laced|intertwined?)|i love you|confess\w*|leans? (?:in|against)|whispers? (?:my|your) name)\b/gi) >= 3) return { k: 'tender', L: ['tender'], hot: 0 };
  if (!o.real && (o.ball || words(t, /\b(?:ballroom|waltz\w*|masquerade|dance floor|royal ball|the ball)\b/gi) >= 2)) return { k: 'ball', L: ['castle_ball', 'castle_court'], hot: 0 };
  if (o.feast && o.ground === 'town') return { k: 'feast', L: ['feast', 'town_fair', 'tavern'], hot: 0 };
  const spot = o.spot || '', land = `${o.place || ''}`, S = SPOTS.find((r) => r[0].test(spot)), Z = HOME[land];
  if (o.real) {
    if (/hospital|clinic|ward\b/i.test(spot)) return { k: 'hospital', L: ['hospital'], hot: 0 }; if (/caf[eé]|coffee|restaurant|kissaten|izakaya|bar\b/i.test(spot)) return { k: 'cafe', L: ['cafe'], hot: 0 };
    if (/shrine|temple|onsen|garden/i.test(spot)) return { k: 'kyoto', L: ['kyoto'], hot: 0 }; if (/office|headquarters|meeting room|boardroom/i.test(spot)) return { k: 'office', L: ['office'], hot: 0 };
    if (/house|home|kitchen|bedroom|apartment|living room|\broom\b/i.test(spot)) return { k: 'home', L: ['home'], hot: 0 }; if (S && S[1][0] === 'arena') return { k: 'arena', L: S[1], hot: 0 };
    return Z ? { k: `l:${Z[1][0]}${dark ? '*' : ''}`, L: by(Z), hot: 0 } : { k: dark ? 'tokyo*' : 'tokyo', L: dark ? ['tokyo_night'] : ['tokyo_day', 'cafe'], hot: 0 };
  }
  if (!S && /\byatan\b/i.test(spot)) return { k: 's:yatan', L: ['yatan_temple', 'yatan_castle'], hot: 0 };
  if (S) {                                                                                                     
    const c = CASTLE.test(spot); let L = by(S);
    if (/\byatan\b/i.test(spot)) L = c ? ['yatan_castle', 'yatan_temple'] : ['yatan_temple', 'yatan_castle']; else if (S[1][0] === 'castle_ball' && c) L = castle(o, dark);
    else if (o.region === 'east' && ['temple', 'tavern', 'vatican'].includes(S[1][0])) L = S[1][0] === 'tavern' ? ['tea_road', 'east'] : ['zodiac', 'temple']; else if (o.region === 'east' && S[1][0] === 'smithy') L = ['forge_east', 'smithy'];
    else if (/^hell|abyss/i.test(land) && !['undercity', 'prison', 'tavern', 'volcano'].includes(S[1][0])) L = ['hell', 'abyss'];
    return { k: `s:${S[1][0]}${dark ? '*' : ''}:${L[0]}`, L, hot: 0 };
  }
  const g = o.ground, road = g === 'road';
  if (g === 'sea' && (!Z || /\b(?:ship|boat|deck|sail\w*|ferry|raft|vessel|at sea)\b/i.test(spot))) return { k: 'sea', L: ['sea', 'harbour'], hot: 0 };
  if (Z && !(road && !/hell|abyss|asgard|highway|pass\b|steps|roads?\b/i.test(land))) return { k: `l:${Z[1][0]}${dark ? '*' : ''}`, L: by(Z), hot: 0 };
  if (g === 'deep') return { k: 'deep', L: ['dungeon', 'cave', 'ruins'], hot: 0 }; if (g === 'hell') return { k: 'hell', L: ['hell', 'abyss'], hot: 0 }; if (g === 'sky') return { k: 'sky', L: ['heaven'], hot: 0 };
  if (/forest|wood/i.test(o.parts || '')) return { k: `forest${dark ? '*' : ''}`, L: dark ? ['forest_deep'] : ['forest', 'fairy'], hot: 0 };
  if ((g === 'wild' || road) && CLIMATE[o.climate]) return { k: `c:${o.climate}`, L: CLIMATE[o.climate], hot: 0 };
  if (g === 'wild' || road) return dark ? { k: 'wild*', L: ['night', 'road_wild'], hot: 0 } : { k: road ? 'road' : 'wild', L: road ? ['road', 'road_wild'] : ['road_wild', 'road', 'mountains'], hot: 0 };
  return dark ? { k: 'town*', L: ['town_night'], hot: 0 } : { k: 'town', L: ['town_day', 'town_fair', 'village'], hot: 0 };
}

// ------------------------------------------------------------------ playing
const ROOM = 0.8;                                                                                                // headroom: the loudest drum still fits at full volume
let ac = null, out = null, gain = null, on = true, vol = 0.5, now = null, wantK = '', want = null, hold = null, busy = 0, told = () => {}, idx = 0, timer = 0, base = '';
let bare = LIGHT;                                                                                                 // the light edition: no pieces on the disk, so none is asked for
let still = null, radio = false, deck = [], past = [];                                                           // still: { id, at } while paused; deck: the shuffled pieces the radio has not played yet
const BUF = new Map();                                                                    // decoded pieces, the newest last; two at most, a phone has little room
async function load(id) {
  if (BUF.has(id)) { const b = BUF.get(id); BUF.delete(id); BUF.set(id, b); return b; }
  const r = await fetch(`${base}music/${id}.mp3`); if (!r.ok) throw new Error(`${id}: ${r.status}`);
  const raw = await r.arrayBuffer(), b = await new Promise((ok, no) => { const p = ac.decodeAudioData(raw, ok, no); p?.then?.(ok, no); });
  BUF.set(id, b); while (BUF.size > 2) BUF.delete(BUF.keys().next().value); return b;
}
function stop(p, len) { if (!p) return; const t = ac.currentTime; try { p.g.gain.cancelScheduledValues(t); p.g.gain.setValueAtTime(p.g.gain.value, t); p.g.gain.linearRampToValueAtTime(0, t + len); p.s.stop(t + len + 0.05); } catch { /* already silent */ } p.s.onended = () => { try { p.g.disconnect(); } catch { /* gone */ } }; }
const speed = (hot) => 1 + 0.055 * Math.max(0, Math.min(1, hot || 0));                                            // a boss near its end: a little faster and a little higher
const span = (id) => TRACKS[id]?.[2] || 0;
/** Where in the piece we are, in seconds. A looped piece runs from its loop point round again. */
export function at() {
  if (still) return still.at; if (!now || !ac) return 0; const [, a, z] = TRACKS[now.id], x = now.from + (ac.currentTime - now.at) * now.rate;
  return now.once || x < z ? Math.max(0, Math.min(x, z)) : a + ((x - a) % (z - a));
}
function pace(hot) { if (!now || !ac) return; const r = speed(hot); if (r === now.rate) return; now.from = at(); now.at = ac.currentTime; now.rate = r; now.s.playbackRate.setTargetAtTime(r, ac.currentTime, 0.6); }
async function start(id, { quick, hot, once, from = 0, tight } = {}) {
  if (bare || !ac || !on || !TRACKS[id]) return; const me = ++busy; let b;
  try { b = await load(id); } catch (e) { console.warn('[Overgeared Companion] music', e.message || e); if (radio && me === busy) { clearTimeout(timer); timer = setTimeout(() => spin(), 4000); } return; }
  if (me !== busy || !on) return; const [, a, z] = TRACKS[id], t = ac.currentTime, s = ac.createBufferSource(), g = ac.createGain(), one = once || radio, fin = tight ? 0.05 : quick ? 0.12 : now ? 2.2 : from ? 0.3 : 1.2, old = now, rate = speed(radio ? 0 : hot); from = Math.max(0, Math.min(from, z - 0.5));
  s.buffer = b; s.loop = !one; s.loopStart = a; s.loopEnd = Math.min(z, b.duration - 0.005); s.playbackRate.value = rate; s.connect(g); g.connect(gain); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + fin); s.start(t, from);
  now = { id, s, g, at: t, from, rate, once: one }; still = null; stop(old, tight ? 0.08 : quick ? 0.9 : 2.4); told();
  if (one) s.onended = () => { if (now?.s === s) { now = null; if (radio) spin(); else next(true); } };
  clearTimeout(timer); if (radio) timer = setTimeout(tail, 1000); else if (!one) timer = setTimeout(turn, 1000 * (quick || want?.boss ? 1e6 : Math.max(170, (z - a) * 2)));    // after a while the next piece for the same place
}
function turn() { if (!hold && !radio && !still && want && want.L.length > 1 && now && on && ac?.state === 'running' && !globalThis.document?.hidden) next(); else { clearTimeout(timer); timer = setTimeout(turn, 60000); } }
function next(fresh) { if (!want) return; if (want.once) { want = { ...want, L: want.after || ['main'], once: false }; idx = 0; } else idx = fresh ? idx : (idx + 1) % want.L.length; start(want.L[idx]); }

// the radio: every piece once, in a new order each time, before any comes again
function deal() { const L = Object.keys(TRACKS); for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } const k = L.indexOf(now?.id ?? still?.id); if (k > 0) L.unshift(...L.splice(k, 1)); return L; }
function spin() { if (!radio) return; if (!deck.length) deck = deal(); const id = deck.pop(); if (now || still) past.push(now?.id || still.id); if (past.length > 60) past.shift(); start(id, {}); }
function tail() { if (!radio || still) return; clearTimeout(timer); if (now && ac.state === 'running' && span(now.id) - at() < 2.6) spin(); else timer = setTimeout(tail, 700); }
/** Everything there is, shuffled, wherever you are. Off again: the scene chooses. */
export function setRadio(v) { if (radio === !!v) return; radio = !!v; clearTimeout(timer); if (radio) { hold = null; deck = []; past = []; if (ac && on) spin(); } else { still = null; if (now) now.once = false; const id = now?.id; if (now && want?.L.includes(id)) { start(id, { from: at() }); } else go(); } told(); }

export function attach(context, node, url) { ac = context; out = node; base = url; gain = ac.createGain(); gain.gain.value = on ? vol * ROOM : 0; gain.connect(out); if (bare) look(); else if (radio) spin(); else if (want) go(); }
/** Light edition: has somebody put the music folder back? */
async function look() { try { const r = await fetch(`${base}music/main.mp3`, { method: 'HEAD' }); if (!r.ok) return; bare = false; if (radio) spin(); else go(); told(); } catch { /* stays quiet */ } }
function go() { if (!ac || !on || still) return; if (radio) { if (!now) spin(); return; } const id = hold || want?.L[idx % want.L.length]; if (id && now?.id !== id) start(id, { quick: want?.boss || /^battle|^boss/.test(id), hot: want?.hot, once: !hold && want?.once }); else if (now && !hold) pace(want?.hot); }
/** The scene has moved. The same scene keeps its piece; a new one brings its own. */
export function scene(o, seed = 0) {
  if (o === null) { want = null; wantK = ''; if (radio) return; busy++; if (now) stop(now, 2); now = null; still = null; clearTimeout(timer); told(); return; }
  const p = pick(o); if (p.k === wantK) { if (want && !want.once) want.hot = p.hot; if (!hold && !radio) pace(p.hot); return; }
  wantK = p.k; if (p.once) p.after = pick({ ...o, won: false }).L; want = p; const same = p.L.indexOf(now?.id); idx = same >= 0 ? same : p.L.length > 1 && !p.boss ? Math.abs(seed) % p.L.length : 0; if (!hold && !radio) go(); told();
}
export function set(o) {
  if ('on' in o) on = !!o.on; if ('vol' in o) vol = o.vol; if (gain) gain.gain.setTargetAtTime(on ? vol * ROOM : 0, ac.currentTime, 0.2);
  if (!on) { busy++; if (now) { stop(now, 0.8); now = null; } still = null; clearTimeout(timer); BUF.clear(); told(); } else if (ac && !now) go();
}
/** Pause and go on. If the scene has changed meanwhile, it goes on with the piece that belongs there now. */
export function pause(v = !still) {
  if (v) { if (!now || still) return; still = { id: now.id, at: at() }; busy++; const old = now; now = null; stop(old, 0.15); clearTimeout(timer); told(); return; }
  if (!still) { go(); return; } const p = still; still = null; if (radio || hold === p.id || (!hold && want?.L.includes(p.id))) { if (!hold && !radio) idx = want.L.indexOf(p.id); start(p.id, { from: p.at, hot: hold ? 0 : want?.hot, once: !hold && want?.once }); } else go(); told();
}
/** Jump to a second of the piece, forwards or back. */
export function seek(x) { const id = now?.id || still?.id; if (!id) return; x = Math.max(0, Math.min(Number(x) || 0, span(id) - 1)); if (still) { still.at = x; told(); return; } start(id, { from: x, tight: true, hot: hold ? 0 : want?.hot, once: !hold && want?.once }); }
/** Another piece for this place; if it has only one, one of the same kind. */
export function skip() { still = null; if (radio) { spin(); return; } hold = null; if (!want) return; if (want.L.length > 1) next(); else { const id = now?.id || want.L[0], kin = Object.keys(TRACKS).filter((k) => k !== id && TRACKS[k][3] === TRACKS[id][3]); start(kin[Math.floor(Math.random() * kin.length)], {}); } }
/** Back to the beginning; tapped again at the beginning, the piece before. */
export function back() { if (at() > 3 || (!radio && !(want?.L.length > 1))) { seek(0); return; } if (radio) { const id = past.pop(); if (id) { if (now) deck.push(now.id); still = null; start(id, {}); } else seek(0); return; } still = null; hold = null; idx = (idx + want.L.length - 1) % want.L.length; start(want.L[idx]); }
/** One piece chosen by hand stays until it is let go. */
export function play(id) { still = null; radio = false; hold = id && TRACKS[id] ? id : null; if (hold) start(hold, {}); else { idx = 0; if (now?.id !== want?.L[0]) go(); } told(); }
export function duck() { if (!gain || !on) return; const t = ac.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(vol * ROOM * 0.45, t, 0.05); gain.gain.setTargetAtTime(vol * ROOM, t + 0.9, 0.5); }
export const heard = (f) => { told = f; };
export const title = (id) => TRACKS[id]?.[0] || '';
export const state = () => { const id = now?.id || still?.id || ''; return { on, vol, bare, now: id, title: title(id), want: want?.L || [], scene: wantK, held: hold, paused: !!still, radio, at: at(), len: span(id), left: deck.length, rate: now?.rate || 1, buffers: BUF.size }; };
