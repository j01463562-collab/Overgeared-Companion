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
  const g = { sea: ['battle_sea'], deep: ['battle_deep'], hell: ['battle_demon'], sky: ['battle_god', 'battle_field'], town: ['battle_town'], seoul: ['battle_duel'] }[o.ground];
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
  [/\bruins?\b|\bold battlefield|\bremains\b/i, ['ruins']], [/\barena|\bcolosseum|\bstadium|\bcoliseum|\btournament|\b(?:tokyo dome|jamsil)|\bcompetition/i, ['arena']],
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
Two worlds: home seoul_day / seoul_night
Shin house: home
Labour office and building sites: office seoul_day
Gangnam: seoul_day cafe / jongno seoul_night
Yongsan Electronics Market: yongsan seoul_day / yongsan seoul_night
Hongdae and Myeongdong: hongdae seoul_day / hongdae jongno
Sehee's school: school
S.A. Group tower: office
Olympic Stadium and arenas: arena seoul_day
Yura's mansion: cafe home / seoul_night home
Grid's building: cafe home / seoul_night home
The Shins' sixth floor: home
Grid's penthouse: home seoul_day / seoul_night home
Grid's Village: seoul_day cafe / seoul_night jongno
Yura's tower: office gilded / seoul_night gilded
Jishuka's penthouse: hongdae cafe / seoul_night hongdae
Regas's hall: arena school / home
Pon's loft: cafe gilded / seoul_night cafe
Vantner's bar: tavern cafe / tavern jongno
Huroi's floor: steppe home / steppe
Lauel's house: mage_tower library / castle_night library
Peak Sword's flat: hongdae yongsan / home yongsan
Eat Spicy Jokbal's shop: market_seoul tavern / jongno tavern
Yerim's home: hongdae home / home
The Shins' shop and field: farm market_seoul / home
Grandfather Shin's house: farm gyeongju / home night
Blue Tile Ribs: market_seoul gilded / jongno
Yongsungkak: market_seoul east / jongno
Song's Workshop: forge_east forge_work / forge_east
OGC tower: hongdae office / seoul_night
The old capsule room: yongsan / yongsan home
Daejin Group: office
Lee Jinmyung's residence: gyeongju gilded / gyeongju
Lim Cheolho's house: home cafe / home
The Yoons' flat: home cafe / home
Lee Junho's flat: yongsan office / yongsan home
The Poisonous Wave: undercity / undercity jongno
Kraugel's villa: mountains home / home night
Toon's fruit shop: market_seoul cafe / home
Resh's room: home
Oh Misuk's flat: home harbour_kr / home harbour_kr
Incheon Airport: airship seoul_day / airship
Kraugel's house in Moscow: snow sorrow / sorrow snow
Hospital on Moscow's edge: hospital sorrow / hospital
Kraugel's house in America: home farm / home night
Jishuka's house in Rio: islands town_fair / islands home
Lauel's mansion: castle_court mage_tower / castle_night
Chris's family house: castle_court library / castle_night
Faker's flat: home jongno / night home
Toban's house: home temple / home
Zibal's hangar: airship desert / airship night
Hurent's ranch: farm school / farm night
Haster's mansion: desert gilded / desert night
Asuka's estate: gilded castle_court / castle_night
Black Teddy's family home: home / home sorrow
Regas's home in London: home town_day / home
Laella's house: hongdae cafe / cafe
Pon's flat in Barcelona: cafe town_fair / tavern cafe
Vantner's house in Halifax: harbour home / harbour home
Huroi's family camp: steppe / steppe night
Damian's house: vatican home / home vatican
Katz's flat: office / seoul_night
Hao's family house: east market_seoul / east home
Agnus's castle: castle_night castle_ruin / castle_night sorrow
Bubat's flat: home town_fair / home
Bondre's flat: glacier castle_ball / glacier
Euphemina's flat: library / library mage_tower
Toon's old quarter: harbour town_day / harbour undercity
Alexander's family flat: castle_war office / castle_night
Goshar's house: town_fair islands / home
Coke's flat: hongdae / hongdae home
Skunk's mother's house: home / home night
Idan's kitchen: tavern cafe / tavern
Ibellin's family house: islands home / home
Moscow: snow castle_court / snow castle_night
London: town_day cafe / town_night cafe
Paris: cafe castle_ball / cafe town_night
Toronto: seoul_day snow / seoul_night
New York: seoul_day hongdae / seoul_night hongdae
Seattle: cafe harbour / cafe seoul_night
Chicago: seoul_day jongno / jongno seoul_night
Las Vegas and the desert: desert gilded / gilded undercity
Texas hill country: farm road / night farm
Boston: library town_day / town_night
Halifax: harbour sea / harbour
Rio de Janeiro: islands town_fair / hongdae islands
São Paulo: hongdae seoul_day / hongdae seoul_night
Barcelona: town_fair cafe / tavern cafe
Edinburgh: castle_ruin library / castle_night
Lyon: canal cafe / town_night canal
Innsbruck: mountains village / snow town_night
Istanbul: empire harbour / town_night harbour
Palermo: harbour town_day / undercity harbour
Athens: islands ruins / tavern islands
Prague: canal castle_ball / town_night castle_night
Tokyo: seoul_day yongsan / seoul_night yongsan
Osaka: hongdae market_seoul / hongdae seoul_night
Beijing: east east_court / east seoul_night
Ulaanbaatar and the steppe: steppe / steppe night
Mumbai: town_fair market_seoul / seoul_night
Manila: islands market_seoul / islands seoul_night
Sydney: islands harbour / harbour seoul_night
Taipei: market_seoul tea_road / market_seoul jongno
Berlin: machine_works hongdae / hongdae undercity
Warsaw: town_day castle_court / town_night
Accra: market_seoul islands / hongdae islands
Casablanca: desert market_seoul / town_night desert
Tromsø and the north: glacier sea / glacier
Gyeongju and Andong: gyeongju
Pyeongchang and Daegwallyeong: snow home
Jeju: jeju
Seoraksan and Sokcho: mountains gyeongju
Hospital: hospital
Internet: yongsan seoul_day / seoul_night yongsan
The rich and the hidden: office gilded
Seoul: seoul_day market_seoul hongdae / jongno seoul_night
Pearl Island: jeju harbour_kr / jeju night
Lion's Castle on the gate: school castle_ruin / castle_night
The dark wood: forest_deep guardian_forest
The snowfield behind the gate: snow glacier
The harbour town: harbour_kr market_seoul / harbour_kr seoul_night
The Kang estate: gyeongju school / gyeongju castle_night
Association headquarters: office arena / office seoul_night
Guardian headquarters: office machine_works / office seoul_night
Gugang International Hotel: gilded cafe / undercity seoul_night
Seoul, two hundred years on: seoul_day machine_works ruins / seoul_night jongno
The White Jade Gate: east_court moon_fortress
Gwanghwamun and the Twilight Kingdom: gyeongju castle_court / castle_night vampire_city
The Geum estate: gyeongju tea_road / gyeongju zodiac
The Blue House: office gyeongju / office castle_night
Reinhardt, the lower town: overgeared_city smithy / town_night
Icheon Military Prison: prison war_camp
Grishi: undercity ruins / undercity seoul_night
World Tree Outskirts: elves forest_deep
Reinhardt, two hundred years on: overgeared_city farm castle_court / town_night castle_night
Vienna under the Baus: castle_ball castle_court / castle_night
The world outside Korea: cafe seoul_day / seoul_night
Small places of a day: cafe home / seoul_night cafe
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
Cheonggyecheon used-book street: cafe library / cafe
Gwangjang and Dongdaemun: market_seoul seoul_day / market_seoul seoul_night
Sinchon: hongdae seoul_day / hongdae seoul_night
Noryangjin fish market: market_seoul harbour_kr / harbour_kr seoul_night
COEX and Samseong: seoul_day cafe / seoul_night
Jongno back alleys: seoul_day jongno / jongno
A jjimjilbang: cafe seoul_night / seoul_night
An apartment complex in the west: home seoul_day / home seoul_night
Incheon: harbour_kr seoul_day / harbour_kr seoul_night
Busan: harbour_kr market_seoul / harbour_kr jongno
Palace quarter and Bukchon: gyeongju jongno / jongno
Namsan and Itaewon: seoul_day cafe / seoul_night
Han River parks: seoul_day hongdae / seoul_night
Suwon: gyeongju market_seoul / gyeongju seoul_night
The DMZ and Paju: home snow / snow
Chuncheon and Nami Island: cafe gyeongju / home
Daejeon: cafe library / cafe
Buyeo and Gongju: gyeongju
Daegu: market_seoul seoul_day / market_seoul jongno
Ulsan and Pohang: machine_works harbour_kr / machine_works seoul_night
Gwangju and Damyang: gyeongju cafe / gyeongju home
Yeosu and Suncheon: harbour_kr cafe / harbour_kr jongno
Tongyeong and Geoje: harbour_kr jeju / harbour_kr
Ulleungdo and Dokdo: jeju harbour_kr / harbour_kr
Mullae ironworks: machine_works seoul_day
Jeonju and Jirisan: gyeongju market_seoul / gyeongju seoul_night
East Sea coast: jeju gyeongju
Kaohsiung node: office seoul_night
National Museum of Satisfy: library office
Players' union hall: office arena
Hospital capsule ward: hospital
Reedham: castle_ruin village farm / night castle_ruin
Yatan Temple: yatan_temple yatan_castle
Rolling's golden temple: vatican gilded / vatican temple
Winston Castle: castle_court town_day / castle_night
Kinban Fortress: castle_ball castle_war / castle_night
Popo Forest: forest road_wild / forest_deep
Golem's Labyrinth: dungeon machine_works
Ruger Dungeon: dungeon cave
Third Temple of Yatan: yatan_castle yatan_temple
Tira Island: arena islands
Ludhadan Cave: cave
Altes Mountains: mountains road_wild / night
Fog Island: islands siren
Treasure Island: islands town_fair / sea
Anterava Forest: forest_deep forest
Akaru Fortress: castle_war war_camp
Dravian Mountains: mountains dragon_lair
Overgeared Palace: overgeared_hall castle_court / castle_night overgeared_hall
Overgeared Academy: school town_day / library
Reinhardt's four towers: mage_tower tower library
Overgeared God Temple: temple overgeared_hall
Liberon Forest: forest fairy / forest_deep
Rock Forest: forest_deep ruins
Haalrune Swamp: swamp
Mirror Lake: fairy forest / fairy night
Bruton Island: islands harbour / harbour town_night
Lepio Village: village farm / town_night
Taleren Canyon: mountains desert
Tellius Plains: steppe road
Forts of the Arc Kingdom: war_camp castle_war
Mirror Mountains: mountains glacier
Tomb of the Gods: tomb war_god
Collapsed Temple: ruins temple
Akero Dungeon: dungeon undercity
Mubaid Ruins: ruins desert
Vasco's Labyrinth: dungeon ruins
Yakumo's Labyrinth: zodiac forge_east
Libra Oasis: desert town_fair / desert night
Snake Dungeon: cave swamp
Rania Coast: sea arena
Pangea Castle: east_court east
Pangea's four smithies: forge_east smithy
Lava Prison: prison volcano
Bukdu Mountain: mountains tea_road
Wind Lantern Inn: gilded east / tavern
Magpie Bridge: zodiac fairy
Norae Hills: tea_road farm
Kelenian Underwater Cave: cave siren
Helitera Forest: elves forest
Crystal Castle: castle_ball glacier / castle_night
Prison of Eternity: prison heaven
Paris, hotel and stadium: cafe arena / cafe seoul_night
Loran Falls: temple mountains
Rolf Mountain: mountains yatan_temple
Main Temple of Yatan: yatan_castle yatan_temple
Alzar Mountain: mine desert
Elgad's Forest: fairy forest_deep
Thorny Vine Forest: forest_deep night
Three-Eyed Valley: mountains war_god
Lamia Forest: swamp forest_deep
Taturans Plains: war_camp sorrow
Amsland: town_fair farm / town_night
Partu: village war_camp / town_night
Kent Village: village temple / yatan_temple night
Brinichi coast: harbour siren
Rab, the whirlpool: sea siren
Bellitori: siren ruins sorrow
Echiran and the Gultan Sea: harbour sea / harbour town_night
La Dero: gilded castle_ball
Tower of the Sun: mage_tower empire
Emperor's Treasure House: empire dungeon
Gerad Dungeons: dungeon machine_works
Temple of Shadows: ruins war_god
Cork Island Dungeon: dungeon volcano
Hexetia's Home: smithy heaven
Gamigin's Soul Vault: hell library
Shangri-La: zodiac tea_road
Crumbling Tower: tower ruins
Volcanic Zone of Talima: volcano dragon_lair
The small principalities: town_fair castle_court / town_night
The other kingdoms: castle_court town_day / castle_night
Serev: town_day undercity / town_night undercity`.trim().split('\n').map((l) => { const [n, r] = l.split(/: /), [a, b] = r.split(' / ').map((x) => x.split(' ')); return [n, [n, a, b || a]]; }));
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
    if (/shrine|temple|palace|hanok|pagoda|tomb|garden/i.test(spot)) return { k: 'gyeongju', L: ['gyeongju'], hot: 0 }; if (/office|headquarters|meeting room|boardroom/i.test(spot)) return { k: 'office', L: ['office'], hot: 0 };
    if (/house|home|kitchen|bedroom|apartment|living room|\broom\b/i.test(spot)) return { k: 'home', L: ['home'], hot: 0 }; if (S && S[1][0] === 'arena') return { k: 'arena', L: S[1], hot: 0 };
    return Z ? { k: `l:${Z[1][0]}${dark ? '*' : ''}`, L: by(Z), hot: 0 } : { k: dark ? 'seoul*' : 'seoul', L: dark ? ['seoul_night'] : ['seoul_day', 'cafe'], hot: 0 };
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
let ac = null, out = null, gain = null, on = true, vol = 0.5, now = null, wantK = '', want = null, hold = null, skipped = '', busy = 0, told = () => {}, idx = 0, timer = 0, base = '';
let bare = LIGHT, looking = false;                                                                               // the light edition: no pieces on the disk, so none is asked for
let still = null, radio = false, deck = [], past = [], pending = null, loading = '', err = '';                   // still: { id, at } while paused; deck: the shuffled pieces the radio has not played yet
const BUF = new Map(), INFLIGHT = new Map();                                                                     // decoded pieces, the newest last; two at most, a phone has little room
const urlOf = (rel) => (typeof base === 'function' ? base(rel) : `${base}${rel}`);
function holdGain(param, t) {
  if (typeof param.cancelAndHoldAtTime === 'function') { try { param.cancelAndHoldAtTime(t); return; } catch { /* fallback */ } }
  const cur = param.value; param.cancelScheduledValues(t); param.setValueAtTime(cur, t);
}
function decode(raw) {
  return new Promise((ok, no) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; ok(v); } }, fail = (e) => { if (!settled) { settled = true; no(e); } };
    try { const p = ac.decodeAudioData(raw, done, fail); p?.then?.(done, fail); } catch (e) { fail(e); }
  });
}
async function load(id) {
  if (BUF.has(id)) { const b = BUF.get(id); BUF.delete(id); BUF.set(id, b); return b; }
  if (INFLIGHT.has(id)) return INFLIGHT.get(id);
  const job = (async () => {
    const r = await fetch(urlOf(`music/${id}.mp3`), { credentials: 'same-origin' });
    if (!r.ok) throw new Error(`${id}: ${r.status}`);
    const ct = r.headers?.get?.('content-type') || '';
    if (/text\/html|application\/json/i.test(ct)) throw new Error(`${id}: not audio`);
    const raw = await r.arrayBuffer();
    if (!ac || ac.state === 'closed') throw new Error('audio closed');
    const b = await decode(raw);
    BUF.set(id, b); while (BUF.size > 2) BUF.delete(BUF.keys().next().value);
    return b;
  })();
  INFLIGHT.set(id, job);
  try { return await job; } finally { if (INFLIGHT.get(id) === job) INFLIGHT.delete(id); }
}
function stop(p, len) {
  if (!p) return;
  p.s.onended = () => { try { p.g.disconnect(); } catch { /* gone */ } };
  if (!ac || ac.state === 'closed') { try { p.s.stop(); p.g.disconnect(); } catch { /* gone */ } return; }
  const t = ac.currentTime;
  try {
    if (len <= 0) { p.s.stop(t); p.g.disconnect(); }
    else { holdGain(p.g.gain, t); p.g.gain.linearRampToValueAtTime(0, t + len); p.s.stop(t + len + 0.05); }
  } catch { /* already silent */ }
}
const speed = (hot) => 1 + 0.055 * Math.max(0, Math.min(1, hot || 0));                                            // a boss near its end: a little faster and a little higher
const span = (id) => TRACKS[id]?.[2] || 0;
/** Where in the piece we are, in seconds. A looped piece runs from its loop point round again. */
export function at() {
  if (still) return still.at; if (!now || !ac) return 0;
  const a = now.loopStart ?? TRACKS[now.id]?.[1] ?? 0, z = now.loopEnd ?? TRACKS[now.id]?.[2] ?? 0;
  if (z <= 0) return 0;
  const x = now.from + Math.max(0, ac.currentTime - now.at) * now.rate;
  return now.once || x < z || z <= a ? Math.max(0, Math.min(x, z)) : a + ((x - a) % (z - a));
}
function pace(hot) { if (!now || !ac || ac.state !== 'running') return; const r = speed(hot); if (r === now.rate) return; now.from = at(); now.at = ac.currentTime; now.rate = r; now.s.playbackRate.setTargetAtTime(r, ac.currentTime, 0.6); }
function scheduleTimer(one, quick, a, z) {
  clearTimeout(timer);
  if (radio) timer = setTimeout(tail, 1000);
  else if (!one) timer = setTimeout(turn, 1000 * (quick || want?.boss ? 1e6 : Math.max(170, Math.max(0, z - a) * 2))); // after a while the next piece for the same place
}
async function start(id, opts = {}) {
  const { quick, hot, once, from = 0, tight, _tries = 0 } = opts;
  if (bare || !ac || ac.state === 'closed' || !on || !TRACKS[id]) return;
  if (ac.state !== 'running') { pending = { id, opts: { quick, hot, once, from, tight } }; told(); return; }
  pending = null; err = ''; loading = id; const me = ++busy; told(); let b;
  try { b = await load(id); } catch (e) {
    console.warn('[Overgeared Companion] music', e.message || e);
    if (me === busy) {
      loading = ''; err = String(e?.message || e || 'Could not load');
      if (radio) { clearTimeout(timer); timer = setTimeout(() => spin(), 4000); }
      else if (!hold && want && want.L.length > 1 && _tries < want.L.length - 1) {
        idx = (idx + 1) % want.L.length;
        start(want.L[idx], { quick, hot, once, _tries: _tries + 1 });
        return;
      }
      told();
    }
    return;
  }
  if (me !== busy || !on || !ac || ac.state === 'closed') return;
  if (ac.state !== 'running') { loading = ''; pending = { id, opts: { quick, hot, once, from, tight } }; told(); return; }
  const [, a, z] = TRACKS[id], dur = b.duration || z, loopEnd = Math.min(z, Math.max(0.5, dur - 0.005)), loopStart = a < loopEnd - 0.5 ? a : 0;
  const t = ac.currentTime, s = ac.createBufferSource(), g = ac.createGain(), one = !!(once || radio), fin = tight ? 0.05 : quick ? 0.12 : now ? 2.2 : from ? 0.3 : 1.2, old = now, rate = speed(radio ? 0 : hot);
  const startAt = Math.max(0, Math.min(from, Math.max(0, loopEnd - 0.5)));
  s.buffer = b; s.loop = !one; s.loopStart = loopStart; s.loopEnd = loopEnd; s.playbackRate.value = rate; s.connect(g); g.connect(gain); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + fin); s.start(t, startAt);
  now = { id, s, g, at: t, from: startAt, rate, once: one, loopStart, loopEnd }; loading = ''; err = ''; still = null; stop(old, tight ? 0.08 : quick ? 0.9 : 2.4); told();
  if (one) s.onended = () => { if (now?.s === s) { now = null; if (radio) spin(); else next(true); } };
  scheduleTimer(one, quick, loopStart, loopEnd);
}
function turn() { if (!hold && !radio && !still && want && want.L.length > 1 && now && on && ac?.state === 'running' && !globalThis.document?.hidden) next(); else { clearTimeout(timer); timer = setTimeout(turn, 60000); } }
function next(fresh) { if (!want) return; if (want.once) { want = { ...want, L: want.after || ['main'], once: false }; idx = 0; } else idx = fresh ? idx : (idx + 1) % want.L.length; start(want.L[idx]); }

// the radio: every piece once, in a new order each time, before any comes again
function deal() { const L = Object.keys(TRACKS); for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } const k = L.indexOf(now?.id ?? still?.id); if (k > 0) L.unshift(...L.splice(k, 1)); return L; }
function spin() { if (!radio) return; if (!deck.length) deck = deal(); const id = deck.pop(); if (now || still) past.push(now?.id || still.id); if (past.length > 60) past.shift(); start(id, {}); }
function tail() { if (!radio || still) return; clearTimeout(timer); if (now && ac?.state === 'running' && (now.loopEnd ?? span(now.id)) - at() < 2.6) spin(); else timer = setTimeout(tail, 700); }
/** Everything there is, shuffled, wherever you are. Off again: the scene chooses. */
export function setRadio(v) {
  if (radio === !!v) return; radio = !!v; clearTimeout(timer); pending = null; err = '';
  if (radio) { hold = null; skipped = ''; still = null; deck = []; past = []; if (ac && on && want !== null) spin(); }
  else {
    still = null;
    if (!want) { busy++; loading = ''; if (now) { stop(now, 1.2); now = null; } }
    else if (now && want.L.includes(now.id)) {
      idx = want.L.indexOf(now.id);
      if (at() >= (now.loopEnd ?? span(now.id)) - 0.15) start(now.id, { from: now.loopStart ?? 0, tight: true, hot: want.hot });
      else { now.once = false; now.s.loop = true; now.s.onended = null; scheduleTimer(false, want.boss, now.loopStart ?? 0, now.loopEnd ?? span(now.id)); pace(want.hot); }
    } else go();
  }
  told();
}

export function attach(context, node, url) {
  ac = context; out = node; base = url; gain = ac.createGain(); gain.gain.value = on ? vol * ROOM : 0; gain.connect(out);
  if (bare) look();
  else if (ac.state === 'running') resume();
  else told();
}
/** Called when AudioContext transitions to running (after autoplay unlock or visibility resume). */
export function resume() {
  if (!ac || ac.state !== 'running') { told(); return; }
  if (bare) { look(); return; }
  if (!on || still) { told(); return; }
  if (pending) { const p = pending; pending = null; start(p.id, p.opts); return; }
  if (!now && !loading) { if (radio) { if (want !== null) spin(); } else if (hold || want) go(); }
  told();
}
export function notify() { told(); }
/** Light edition: has somebody put the music folder back? */
async function look() {
  if (looking || !base) return; looking = true;
  try {
    const r = await fetch(urlOf('music/main.mp3'), { method: 'HEAD', credentials: 'same-origin' });
    if (!r.ok || /text\/html|application\/json/i.test(r.headers?.get?.('content-type') || '')) return;
    bare = false; if (ac?.state === 'running') resume(); else told();
  } catch { /* stays quiet */ } finally { looking = false; }
}
function go() {
  if (!ac || ac.state === 'closed' || !on || still) return;
  if (radio) { if (!now && want !== null) spin(); return; }
  const id = hold || skipped || want?.L[idx % want.L.length];
  if (id && now?.id !== id) start(id, { quick: want?.boss || /^battle|^boss/.test(id), hot: hold || skipped ? 0 : want?.hot, once: !hold && !skipped && want?.once });
  else if (now && !hold && !skipped) pace(want?.hot);
}
/** The scene has moved. The same scene keeps its piece; a new one brings its own. */
export function scene(o, seed = 0) {
  if (o === null) { want = null; wantK = ''; skipped = ''; pending = null; loading = ''; err = ''; busy++; if (now) stop(now, 1.5); now = null; still = null; clearTimeout(timer); told(); return; }
  const wasNull = want === null;
  const p = pick(o); if (p.k === wantK) { if (want && !want.once) want.hot = p.hot; if (!hold && !radio && !skipped) pace(p.hot); return; }
  wantK = p.k; skipped = ''; if (p.once) p.after = pick({ ...o, won: false }).L; want = p; const same = p.L.indexOf(now?.id); idx = same >= 0 ? same : p.L.length > 1 && !p.boss ? Math.abs(seed) % p.L.length : 0;
  if (radio) { if (wasNull && !now && !still && ac && on) spin(); }
  else if (!hold) go();
  told();
}
export function set(o) {
  if ('on' in o) on = !!o.on; if ('vol' in o) vol = o.vol;
  if (gain && ac && ac.state !== 'closed') { const t = ac.currentTime; holdGain(gain.gain, t); gain.gain.setTargetAtTime(on ? vol * ROOM : 0, t, 0.2); }
  if (!on) { busy++; pending = null; loading = ''; err = ''; if (now) { stop(now, 0.8); now = null; } still = null; clearTimeout(timer); BUF.clear(); told(); }
  else if (ac && !now && !still) { err = ''; go(); }
}
/** Pause and go on. If the scene has changed meanwhile, it goes on with the piece that belongs there now. */
export function pause(v = !still && !!(now || loading || pending)) {
  if (v) {
    if (still) return;
    if (!now) { const id = loading || pending?.id; if (!id) return; still = { id, at: 0 }; pending = null; loading = ''; busy++; clearTimeout(timer); told(); return; }
    still = { id: now.id, at: at() }; pending = null; loading = ''; busy++; const old = now; now = null; stop(old, 0.15); clearTimeout(timer); told(); return;
  }
  err = '';
  if (!still) { go(); told(); return; }
  const p = still; still = null;
  if (radio || hold === p.id || skipped === p.id || (!hold && want?.L.includes(p.id))) {
    if (!hold && !radio && !skipped) idx = want.L.indexOf(p.id);
    start(p.id, { from: p.at, hot: hold || skipped ? 0 : want?.hot, once: !hold && !skipped && want?.once });
  } else go();
  told();
}
/** Jump to a second of the piece, forwards or back. */
export function seek(x) {
  const id = now?.id || still?.id; if (!id) return;
  const max = Math.max(0, (now?.loopEnd ?? span(id)) - 1);
  x = Math.max(0, Math.min(Number(x) || 0, max));
  if (still) { still.at = x; told(); return; }
  start(id, { from: x, tight: true, hot: hold || skipped ? 0 : want?.hot, once: !hold && !skipped && want?.once });
}
/** Another piece for this place; if it has only one, one of the same kind. */
export function skip() {
  still = null; pending = null; err = '';
  if (radio) { spin(); return; }
  hold = null;
  if (want && want.L.length > 1) { skipped = ''; next(); return; }
  const id = now?.id || want?.L[0] || 'main';
  const kind = TRACKS[id]?.[3];
  const pool = Object.keys(TRACKS).filter((k) => k !== id && (!kind || TRACKS[k][3] === kind));
  const list = pool.length ? pool : Object.keys(TRACKS).filter((k) => k !== id);
  if (!list.length) return;
  const pickId = list[Math.floor(Math.random() * list.length)];
  skipped = pickId;
  start(pickId, {});
}
/** Back to the beginning; tapped again at the beginning, the piece before. */
export function back() {
  err = '';
  if (at() > 3 || (!radio && !(want?.L.length > 1))) { seek(0); return; }
  if (radio) { const id = past.pop(); if (id) { if (now) deck.push(now.id); still = null; start(id, {}); } else seek(0); return; }
  still = null; hold = null; skipped = ''; idx = (idx + want.L.length - 1) % want.L.length; start(want.L[idx]);
}
/** One piece chosen by hand stays until it is let go. */
export function play(id) {
  still = null; radio = false; skipped = ''; pending = null; err = '';
  hold = id && TRACKS[id] ? id : null;
  if (hold) start(hold, {});
  else { idx = 0; if (now?.id !== want?.L[0]) go(); }
  told();
}
export function duck() {
  if (!gain || !on || !ac || ac.state !== 'running' || !now || still) return;
  const t = ac.currentTime; holdGain(gain.gain, t); gain.gain.setTargetAtTime(vol * ROOM * 0.45, t, 0.05); gain.gain.setTargetAtTime(vol * ROOM, t + 0.9, 0.5);
}
export function dispose() {
  busy++; clearTimeout(timer); timer = 0;
  if (now) { stop(now, 0); now = null; }
  try { gain?.disconnect(); } catch { /* gone */ }
  ac = out = gain = still = pending = null; loading = ''; err = ''; skipped = ''; BUF.clear(); INFLIGHT.clear();
}
export const heard = (f) => { told = f; };
export const title = (id) => TRACKS[id]?.[0] || '';
export const state = () => {
  const id = now?.id || still?.id || '';
  return { on, vol, bare, now: id, title: title(id), want: want?.L || [], scene: wantK, held: hold, paused: !!still, radio, at: at(), len: span(id), left: deck.length, rate: now?.rate || 1, buffers: BUF.size, loading, loadingTitle: title(loading), error: err, awake: ac?.state === 'running' };
};
