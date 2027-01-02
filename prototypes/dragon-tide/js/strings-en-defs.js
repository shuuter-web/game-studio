"use strict";

// -----------------------------------------------------------------
// Dragon Tide の表（竜傑・覚醒・カード・敵・強化など）に付ける英語の名前と説明
// index.html が <script src> で、決まった順に読む（並びを変えない）。ES モジュールにはしない（file:// で開けなくなるため）。
// 読み込み時に、後のファイルの関数・定数を呼ばないこと（まだ読まれていないので落ちる）。
// -----------------------------------------------------------------
//
// 画面の文（STRINGS）は strings.js で日英を持つが、竜傑・覚醒・カード・敵・強化の名前は、それぞれの表に日本語で直に書いてある。
// 表を読む所は何十か所もあるので、読む側は変えず、表の名前を「今の言語の文を返す」読み口に差し替える（installEnglishDefs）。
// 英語が無いものは日本語のまま出る。

/** 竜傑（SPECIAL_DEFS の key） */
const SPECIAL_NAMES_EN = {
  beacon: "Blade of Light", heavy: "Unstoppable Iron", deflect: "Gluttony", rainbow: "Aurora", mecha: "Rocketman",
  wake: "Tailwind", wedge: "Piercing Wedge", heal: "Healer", frost: "Freezing Mist", laser: "Skylance", chain: "Iron Chain",
  drum: "War Drum", aim: "Aimed Fire", recall: "Returning Spear", hush: "Silencer", shell: "Sheltering Shell",
  bundle: "Close Ranks", barrier: "Ward Line", skybow: "Rainbow Bow", scatter: "Open Ranks", broadside: "Starboard Guns",
  spirit: "Mourning Fire",
};

/** 竜の覚醒：竜種 -> [A, A1, A2, B, B1, B2]（A・B＝覚醒1、A1〜B2＝覚醒2） */
const DRAGON_EVO_NAMES_EN = {
  fire:     ["Blaze Dragon", "Veil of Flame", "Sky Scorcher", "Furnace Dragon", "Furnace Core", "Searing Horns"],
  ice:      ["Frostlance Dragon", "Honed Edge", "Icicle Row", "Glacier Dragon", "Freezing Body", "Avalanche"],
  shadow:   ["Netherflame Dragon", "Bottomless Dark", "Gate of Hades", "Shadeswarm Dragon", "Shadow Doubles", "Black Rain"],
  crimson:  ["Scarlet Blade Dragon", "Wall of Rams", "Slashing Swarm", "Bloodtide Dragon", "Breath of the Pack", "Red Torrent"],
  falcon:   ["Gale Falcon", "Windcutter", "Thousand Cuts", "Heavy Falcon", "Iron Talons", "Stoop"],
  swallow:  ["Windshear Swallow", "Feather Storm", "Whirling Plumes", "Swallow Reversal", "Single Flash", "Returning Blade"],
  hornet:   ["Queen Bee", "Great Hive", "Bee Kingdom", "Needle Bee", "Numbing Venom", "Wingbeat"],
  gargoyle: ["Boulder", "Fissure", "Rockfall", "Stonewing", "Stone Charge", "Stone Rain"],
  ufo:      ["Mothership", "Tractor Beam", "Annihilation Beam", "Scout Craft", "Multi-Beam", "Focused Beam"],
  comet:    ["Meteor Shower", "Meteorite", "Rain of Stars", "Broom Star", "Long Tail", "Star of Ill Omen"],
  bomber:   ["Strategic Bomber", "Incendiaries", "Scorched Earth", "Dive Bomber", "Low Flight", "Rapid Drop"],
  frog:     ["Giant Toad", "Swallow Whole", "Old Master's Tongue", "Poison Frog", "Venomous Tongue", "Hopping Venom"],
  shark:    ["Great White", "Crushing Jaws", "Scent of Blood", "Hammerhead", "Broad Head", "Pack Hunt"],
  tortoise: ["Black Tortoise", "Immovable", "Rock Breaker", "Barrage Tortoise", "Curtain of Shells", "Great Shell Shot"],
  thunder:  ["Thunder God Dragon", "Myriad Thunder", "Divine Roar", "Stormcloud Dragon", "Downpour", "Eye of the Storm"],
  ball:     ["Great Ball", "Rock Crust", "Earthshaker", "Gale Ball", "Downhill", "Momentum"],
  mole:     ["Giant Mole Dragon", "Bedrock Splitter", "Great Upheaval", "Sand Diver", "Swift Dive", "Sandstorm"],
  magnet:   ["Grand Psychic Dragon", "Rubble Storm", "Grand Mind Field", "Swift Psychic Dragon", "Mind Barrage", "Sharp Shards"],
  flail:    ["Wallbreaker Dragon", "Iron Mass", "Steel Scales", "Great Flail Dragon", "Centrifuge", "Colossal Ball"],
  whale:    ["Great Whale Dragon", "Spout", "Thick Hide", "Maelstrom Whale Dragon", "Great Maelstrom", "Quick Maelstrom"],
  wyvern:   ["Flamewing Wyvern", "Chain Fire", "Great Fireball", "Horned Wyvern", "Ramming Horn", "Armored Wings"],
  cannon:   ["Siege Dragon", "Castle Breaker", "Scattershot", "Battery Dragon", "Rapid Cannon", "Long Cannon"],
  rifle:    ["Armor-Piercing Dragon", "Wall Breaker", "Scattershot", "Repeater Dragon", "Rapid Cannon", "Long Cannon"],
  ray:      ["Piercing Light Dragon", "Aurora Ray", "Far Light", "Linked Light Dragon", "Five Rays", "Scales of Light"],
  bone:     ["Nether Mist Dragon", "Shroud of Death", "Graveyard Mist", "Bone King Dragon", "Army of Bones", "Iron Bones"],
  wisp:     ["Foxfire", "Wedding Procession", "Wildfire", "Great Wisp", "Cursed Fire", "Hellfire"],
  twin:     ["Thundergate Dragon", "Great Gate", "Bridge of Thunder", "Binary Star Dragon", "Bond of Twins", "Linked Bridges"],
  wayward:  ["Wandering Calamity", "Storm of Light", "Searing Light", "Fickle Cloud", "Roundabout Light", "Ceaseless Light"],
  wagyu:    ["Mighty Horn Bull", "Steel Horns", "Great Horns", "Gale Bull", "Fleetfoot", "Headlong Rush"],
};
const DRAGON_EVO_SLOTS = ["A", "A1", "A2", "B", "B1", "B2"];

/** 竜傑の進化：key -> [A, B] */
const SPECIAL_EVO_NAMES_EN = {
  rainbow: ["White Night", "Chained Rainbows"], beacon: ["Scorching Light", "Long Light"], heavy: ["Castle Crusher", "Mountain"],
  deflect: ["Venom Return", "Bottomless"], mecha: ["Saturation Strike", "Heavy Warhead"], wake: ["Tempest", "Endless Wind"],
  wedge: ["Shattering Wedge", "Spreading Cracks"], heal: ["Gentle Rain", "Circle of Healing"], frost: ["Deep Freeze", "Dense Fog"],
  chain: ["Wrecking Ball", "Great Iron Ball"], drum: ["Battle Drum", "Festival Drum"], aim: ["Falling Star Fire", "Quick Shot"],
  recall: ["Wall Piercer", "Great Sweep"], hush: ["Total Silence", "Veil of Silence"], shell: ["Unbreakable Shell", "Sleeping Cocoon"],
  bundle: ["Battering Mass", "Iron Testudo"], barrier: ["Millennial Ward", "Swift Ward"], skybow: ["Meteor Bow", "Serial Rainbow"],
  broadside: ["Roaring Broadside", "Distant Broadside"], spirit: ["Night Parade", "Haze"], scatter: ["Wildfire Veil", "Scattered Wind"],
  laser: ["Long Flash", "Great Pierce"],
};

/** カード（王なる卵の力・竜傑の加入）：id -> [名前, 説明]。説明の数字は日本語の文と同じ */
const CARD_TEXT_EN = {
  scale:      ["Hard Scales", "Dragon HP +60%"],
  tide:       ["Tide of Renewal", "Revival time -39%"],
  magnet:     ["Drawing Field", "XP pickup range +120%"],
  resonance:  ["Scale Resonance", "Damage taken -32%"],
  cat_direct: ["Keen Claws", "Claw power (ramming, claws, blades, tongues...) +48%"],
  cat_shot:   ["Blazing Throat", "Breath power (fire, ice lances, shadow bolts, feathers, light) +48%"],
  cat_blast:  ["Bursting Heart", "Blast power (explosions, bombs, rockets) +48%"],
  cat_impact: ["Crushing Horns", "Impact (pushing force; hurts buildings and walls that can't be pushed) +48%"],
  fsp_direct: ["Hero's Fangs", "Heroes' claw power +120%"],
  fsp_shot:   ["Hero's Throat", "Heroes' breath power +120%"],
  fsp_impact: ["Hero's Might", "Heroes' impact +120%"],
  fsp_hp:     ["Hero's Scales", "Heroes' HP +160%"],
  fsp_revive: ["Hero's Return", "Heroes' revival time -44%"],
  fsp_more:   ["Companions", "Gain 2 more of each kind of hero you have (up to 20 in all; earliest heroes first if slots run out)"],
  f_rush:     ["Blood of Vengeance", "Flock attack +100% during a rush"],
  f_egg_power: ["Power of Eggs", "Flock attack +2% for each egg picked up this stage (up to +100%)"],
  f_fall_roar: ["Roar of Conquest", "Each time a town falls, flock attack +100% for 8 seconds"],
  f_triumph:  ["Triumph", "Each time a town falls, the flock recovers 35% HP"],
  f_egg_wave: ["Hatching Shock", "Each egg you pick up sends out a shockwave that blows away everything nearby"],
  f_salute:   ["Salute", "At each level up, a golden ring spreads from the flock and blows away everything nearby"],
  f_dice:     ["Conquest Dice", "Each time a town falls, a die rolls above it. 1: a little XP / 2: eggs / 3: the flock fully heals / 4: burning ruins collapse at once / 5: attack ×1.5 for 20s / 6: a treasure pile (lots of eggs)"],
  f_giant:    ["Gigantism", "Five dragons in the flock become giants (HP ×4, trampling everything around them)"],
  f_rage:     ["Reverse Scale", "When fewer than 10% of the flock can fight, it roars: nearby foes are pushed back, and for 10 seconds attack speed is ×1.5 and damage taken is halved. Ready again once every dragon is back up"],
  f_lance:    ["First Spear", "The dragon at the head of your line (heroes too) grows, takes only 40% damage, and thrusts a spear ahead every 0.5s (60 attack). If the leader is Piercing Wedge or Silencer, the thrust also cracks or silences and hits ×1.5"],
  f_call:     ["Parent's Call", "Eggs within 600px roll toward the flock"],
  f_shell:    ["Sheltering Shell", "While your finger is lifted, the whole flock shelters in a shell and takes 70% less damage. No one attacks inside the shell"],
  f_bundle:   ["Close Ranks", "Halves the flock's spread. Ramming +30%, damage from shots -25%. Poor at sweeping wide areas. Can't be offered with Open Ranks"],
  f_scatter:  ["Open Ranks", "Widens the flock's spread ×1.4. Sweeps whole towns at once, but makes a bigger target. Can't be offered with Close Ranks"],
  f_ebb:      ["Ebb Tide", "Tap the screen and the flock runs back the way it came at double speed (up to 1.5s). Shots can't hit it on the way back. Ready again after 20s"],
  f_tide:     ["Spring Tide", "The tide builds with the number of dragons × their speed (not while still; up to 30 dragons count, about 60s at full speed). When full, the flock sweeps along your next line as a wide wave at ×2.5 speed (up to 1200px). Hamlets, plain town buildings and weak foes fall in one hit; stronger ones lose 40% HP, the capital 12%. Dragons take no damage and shots vanish while sweeping"],
  f_heat:     ["Rising Blood", "Heat builds while the flock's attacks keep landing: attack +4% per second (up to +60% at 15s). Two seconds without a hit cools it to 0"],
  f_soul:     ["Unwavering Souls", () => `Ordinary downed dragons become pale souls that trace your line until they get up, using their species' attack at ${Math.round(SOUL_POWER * 100)}% power. Souls can't be shot (and don't count toward the flock)`],
  sp_rainbow:   ["Aurora", "Adds a hero that unleashes a huge breath at intervals"],
  sp_beacon:    ["Blade of Light", "Adds a hero with rotating beams of light"],
  sp_heavy:     ["Unstoppable Iron", "Adds a massive hero that crushes buildings by ramming"],
  sp_deflect:   ["Gluttony", "Adds a hero that swallows nearby shots and fires them back"],
  sp_mecha:     ["Rocketman", "Adds a hero that fires volleys of accelerating rockets forward"],
  sp_wake:      ["Tailwind", "Flies ahead of the flock and leaves a wake. Dragons that pass through it hit harder with their next claw attack"],
  sp_wedge:     ["Piercing Wedge", "Flies ahead of the flock and cracks whatever it touches (every attack on it hurts more)"],
  sp_heal:      ["Healer", "Adds a hero that gets downed heroes up sooner and heals nearby dragons a little"],
  sp_frost:     ["Freezing Mist", "Adds a hero cloaked in cold mist that slows enemy shots and moving foes inside it"],
  sp_chain:     ["Iron Chain", "Adds a hero dragging an iron ball on a chain. Turn sharply to swing the ball wide and smash things"],
  sp_drum:      ["War Drum", "Adds a hero that beats a drum every 4 seconds, speeding up the whole flock's attacks for 2 seconds"],
  sp_aim:       ["Aimed Fire", "Adds a hero that charges a fireball over time and launches it where you lift your finger. The longer the charge, the bigger it is"],
  sp_recall:    ["Returning Spear", "Adds a hero that dashes in a straight line to where you lift your finger, blowing away foes on the way, then returns to the flock. The farther the target, the harder it hits"],
  sp_hush:      ["Silencer", "Adds a hero that flies ahead of the flock and stops buildings and moving foes it touches from firing for 3 seconds. Its own attack is weak"],
  sp_shell:     ["Sheltering Shell", "Adds a hero that wraps the flock in a shell while your finger is lifted, cutting damage taken by 70%. No one attacks inside the shell"],
  sp_bundle:    ["Close Ranks", "Adds a hero that halves the flock's spread. Ramming gets stronger and distant shots hurt less. Poor at sweeping wide areas"],
  sp_barrier:   ["Ward Line", "Adds a hero that turns the line you drew into a glowing wall for 5 seconds when you lift your finger. Moving foes and their shots can't cross it; dragons can. Ready again as soon as the wall fades"],
  sp_skybow:    ["Rainbow Bow", "Adds a hero that shoots a rainbow arrow every 5 seconds at the farthest turret or similar building on screen (not houses). Ignores nearby targets"],
  sp_broadside: ["Starboard Guns", "Adds a hero that shells everything in a fan on its right side only. Keep a town on your right as you pass and it never stops firing"],
  sp_spirit:    ["Mourning Fire", "Adds a hero trailed by pale afterimages that burn foes with ghostfire. The more dragons are down, the bigger and stronger the afterimages, and the closer they stay"],
  sp_scatter:   ["Open Ranks", "Adds a hero that widens the flock's spread ×1.4. Sweeps whole towns at once, but makes a bigger target"],
};

/** 動く敵（CODEX_ENEMY_NAMES の key） */
const ENEMY_NAMES_EN = {
  mammoth: "Mammoth", mammoth_lord: "Long-Tusked Mammoth", lurker: "Lurker", clubmen: "Stone Throwers",
  colossus: "Colossus", gilded_colossus: "Golden Colossus", bullchariot: "Bull Chariot", shieldman: "Mirror Shieldman", great_shield: "Great Shield Squad",
  knights: "Knights", siegetower: "Siege Tower", batteringram: "Battering Ram", splitter: "Splitter",
  splitter_mid: "Splitter (Medium)", splitter_small: "Splitter (Small)",
  ironclad: "Land Ironclad", grenadiers: "Grenadiers", grapeshot: "Grapeshot Wagon", balloon: "Bomber Balloon",
  flamewagon: "Flame Wagon", armortrain: "Armored Train", steamhammer: "Steam Hammer", shockman: "Shock Trooper", harpoon_knight: "Dragon-Hunting Knight",
  moving_fortress: "Moving Fortress", rush_gate: "Swarming Gate", stone_titan: "Rock-Legged Colossus", rock_giant: "Rock Giant",
  ring_rider: "Ring Rider", blast_rock: "Bursting Rock",
  kite_soldier: "Thunder Kite Soldier", longbowmen: "Longbowmen", troop_airship: "Paratrooper Airship", paratrooper: "Paratrooper",
  war_elephant: "War Elephant", war_elephant_rider: "Elephant Archer", scythe_chariot: "Scythed Chariot", scythe_convoy: "Scythed Chariot Convoy",
  fortress_turret: "Moving Fortress Turret", hero_shield: "Shield-Throwing Knight", hero_mage: "Archmage", hero_archer: "Hero's Archer",
  miasma: "Miasma Tower", teslawagon: "Tesla Wagon", teslagiant: "Thunder Lord", repulsor: "Repulsor Wagon",
  healer: "Healing Tower", warlord: "Warlord", summoner: "Summoning Gate", bomberwing: "Bomber Wing",
  concussion: "Concussion Cannon", annihilator: "Annihilator Gunner", gravitygun: "Gravity Gun",
  behemoth_core: "Behemoth (Core)", behemoth_arm: "Behemoth Arm", walker_hull: "Walker Tank", walker_leg: "Walker Tank Leg",
  railgun_loco: "Rail Battery (Locomotive)", railgun_car: "Rail Battery Gun Car", railcar: "Armored Railcar", railram: "Ramming Locomotive",
  forest_ambusher: "Forest Ambusher", forest_giant: "Forest Warden Giant", prism_bearer: "Prism Bearer", wind_rider: "Wind Rider",
  sky_carrier: "Floating Fort", sky_mine: "Floating Mine", serpent_coil: "Town-Coiling Serpent", serpent_crawl: "Crawling Serpent",
  serpent_god: "Serpent God", serpent_spitter: "Venom-Spitting Snake",
  sword_runner: "Swordsman", sword_charger: "Charging Swordsman", sword_militia: "Foot Soldier", sword_brute: "Greatsword", sword_beast: "Sword Beast",
  eater_flower: "Dragon-Eater Flower", queen_petal: "Queen Flower Petal", seed_flower: "Seed-Shooting Flower", pollen_flower: "Pollen Flower",
  hive_flower: "Hive Flower", flower_bee: "Flower Bee", flower_sprout: "Flower Sprout",
  bomb_batter: "Bomb Batter", bomb_roller: "Ball Roller", bomb_ball: "Bomb Ball",
  metro_car: "Jammed Car", metro_truck: "Jammed Van", metro_police: "Police Car", metro_tank: "Tank", metro_heli: "Attack Helicopter",
  raider: "Raider", treasure: "Treasure Wagon", caravan: "Merchant Caravan", caravan_guard: "Caravan Guard",
};
/** 町の砲台（EMPLACEMENT_DEFS）と、役割のある建物（TOWN_ROLE_DEFS） */
const EMPLACEMENT_NAMES_EN = {
  trebuchet: "Trebuchet", ember: "Ember Tower", ballista: "Ballista Tower", rocket: "Rocket Battery", mortar: "Mortar", tesla: "Tesla Tower",
  flak: "Flak Gun", prism: "Prism Tower", concussionBattery: "Concussion Battery", spinTurret: "Spinning Turret", heavyCannon: "Heavy Cannon Turret",
  smokeTower: "Smoke Tower", burstCannon: "Burst Cannon", windmill: "Windmill Tower", netTower: "Net Tower",
};
const TOWN_ROLE_TEXT_EN = {
  granary:    ["Granary", "Releases a batch of eggs when destroyed"],
  dragonCage: ["Dragon Cage", "A cage piled with stolen eggs. Destroy it and they come pouring out. Ringed by an octagonal wall with outposts inside and out"],
  barracks:   ["Barracks", "While it stands, squads of soldiers keep coming out as you get near"],
  rampart:    ["Outpost", "Can only fire the way its guns point. Stands on the front side, facing outward"],
};

const CHALLENGE_TEXT_EN = {
  reach3:   ["Champion of Three Eras", "Reach STAGE 3"],
  flock60:  ["Lord of the Swarm", "Reach a flock of 60 in one run"],
  allclear: ["Conqueror of Civilizations", "Clear every stage"],
  elite3:   ["Elite Hunter", "Defeat 3 elites in total"],
  fw10:     ["Pyrotechnician", "Destroy 10 firework forts in total"],
  evo10:    ["Seeker of Evolution", "Record 10 evolutions in the evolution codex"],
  map20:    ["Trailblazer", "Fill 20 squares of the conquest chart"],
  clears5:  ["Veteran Mother Dragon", "Clear the whole game 5 times in total"],
  nightraid: ["Caught Sleeping", "From STAGE 2 on, fell a capital at alert 3 or lower (manual only)"],
  brink:     ["Back to the Wall", "Fall near ruin (flock under 10%, gray screen) while attacking a capital, then destroy it without being wiped out (manual only)"],
  species3:  ["Three Colors of Dragon", "Clear the whole game with 3 different dragons"],
  nowipe:    ["Unbroken Bloodline", "Clear the whole game without a single wipeout"],
  swift:     ["Lightning Conquest", "Clear the whole game in a run where at least 2 nations fell at alert 3 or lower (manual only)"],
};

const TREE_TEXT_EN = {
  v3_royal_turn1: ["Royal Turning",     "Reroll the Royal Egg choices (+1 per stage)"],
  v3_royal_turn2: ["Royal Turning II",  "Reroll the Royal Egg choices (+1 per stage)"],
  v3_royal_turn3: ["Royal Turning III", "Reroll the Royal Egg choices (+1 per stage)"],
  v3_hero_turn1:  ["Hero Turning",      "Reroll the hero egg choices (+1 per stage)"],
  v3_hero_turn2:  ["Hero Turning II",   "Reroll the hero egg choices (+1 per stage)"],
  v3_hero_turn3:  ["Hero Turning III",  "Reroll the hero egg choices (+1 per stage)"],
  v3_hero_pref:   ["Hero Preference", () => `Choose how often each hero appears in hero eggs, unlocked hero by hero (step 1 ${GEM_ICON}${HERO_PREF_TIER_COST[0]}: rare / often; step 2 ${GEM_ICON}${HERO_PREF_TIER_COST[1]}: never / very often). Choose here`],
  v3_dice_swap:   ["Swap Faces", "Swap any of the six faces of the Conquest Dice for the effects you like (each effect once). New faces are unlocked here too"],
  v3_dice_stack1: ["Stacked Face", "Add a second effect to one face of the Conquest Dice (each effect once across the die). Choose it here after buying"],
  v3_dice_stack2: ["Stacked Face II", "One more face can hold a second effect"],
  v3_egg1:        ["Warmth of Eggs", "Dragons at stage start +2"],
  v3_egg2:        ["Warmth of Eggs II", "Dragons at stage start +2"],
};
const TREE_CATEGORY_EN = { choice: "Choices", hero: "Heroes", dice: "Conquest Dice", map: "Map", nest: "Nest" };

/** 竜種の攻撃の強化の文（evolution.js の evoEffectText の英語。効く対象の分け方は日本語と同じ） */
function evoEffectTextEn(effects, sid) {
  const pct = (v) => Math.round(v * 100) + "%";
  const sqrtPct = (v) => pct(Math.sqrt(1 + v) - 1);
  const species = sid && SPECIES_DEFS[sid];
  const kind = species ? speciesKind(sid) : null;
  const attack = !species ? "Attack" : kind === "shell" ? "Shell and machine-gun" : ATTACK_DEFS[species.attack].en;
  const rangeText = (v) => {
    switch (kind) {
      case "bomb": case "divebomb": return `${attack} area +${pct(v)}`;
      case "satellite": return `${attack} hit size +${pct(v)}`;
      case "magnet":    return `${attack} gathering range and shard count +${pct(v)}`;
      case "flail":     return `Iron ball chain length +${pct(v)}`;
      case "arc":       return `${attack} width +${sqrtPct(v)}`;
      case "erupt":     return `${attack} area +${sqrtPct(v)}`;
      case "jet":       return `${attack} width and length +${pct(v)}`;
      case "wisp":      return `${attack} haunting and burning area +${pct(v)}`;
      case "mist":      return `${attack} range +${pct(v)} (mist area +${pct(v / 2)})`;
      case "chain":     return `${attack} range and jump distance +${pct(v)}`;
    }
    return `${attack} range +${pct(v)}`;
  };
  const rateText = (v) => {
    switch (kind) {
      case "magnet": return `Time between shard hits on the same foe -${pct(v)}`;
      case "flail":  return `Iron ball swing force +${pct(1 / (1 - v) - 1)}`;
      case "jet":    return `${attack} charging time -${pct(v)}`;
      case "erupt":  return `Wait before diving again -${pct(v)}`;
    }
    return `${attack} interval -${pct(v)}`;
  };
  const countText = (v) => kind === "satellite" ? `Orbiting ${attack} +${v}` : kind === "chain" ? `${attack} jumps +${v}` : `${attack} per volley +${v}`;
  const parts = [];
  for (const k in effects) {
    const v = effects[k];
    switch (k) {
      case "dmg":      parts.push(`${attack} damage +${pct(v)}`); break;
      case "range":    parts.push(rangeText(v)); break;
      case "rate":     parts.push(rateText(v)); break;
      case "count":    parts.push(countText(v)); break;
      case "targets":  parts.push(`${attack} targets at once +${v}`); break;
      case "pierce":   parts.push(`${attack} pierce +${v}`); break;
      case "aoe":      parts.push(`${attack} blast area +${pct(v)}`); break;
      case "hp":       parts.push(`Dragon HP +${pct(v)}`); break;
      case "speed":    parts.push(`Flock speed +${pct(v)}`); break;
      case "turn":     parts.push(`Flock turning speed +${pct(v)}`); break;
      case "arc":      parts.push(`${attack} arc +${v}°`); break;
      case "charge":   parts.push("Can charge when flying at top speed"); break;
      case "chgDmg":   parts.push(`Charge ramming damage +${pct(v)}`); break;
      case "chgReach": parts.push(`Charge ramming reach +${pct(v)}`); break;
      case "chgEase":  parts.push(`Easier to start a charge (speed needed -${Math.round(v * CHARGE_EASE_PER_UP * 1000) / 10}%)`); break;
      case "chgGuard": parts.push(`Damage taken while charging -${pct(v * EVO_LINEAR.chgGuard)}`); break;
      default:
        if (EVO_SPECIAL_EFFECT_TEXT_EN[k]) parts.push(EVO_SPECIAL_EFFECT_TEXT_EN[k](v));
    }
  }
  return parts.join(", ");
}
const EVO_SPECIAL_EFFECT_TEXT_EN = {
  whale_vortex:      () => `A fully charged Great Jet leaves a whirlpool at its tip for ${WHALE_VORTEX_LIFE}s, pulling in moving foes within ${WHALE_VORTEX_R}px`,
  wisp_haunt_time:   (n) => `Haunting Flame burn time ${WISP_HAUNT_TIME}s → ${WISP_HAUNT_TIME + n}s`,
  wisp_haunt_spread: (n) => `Times it spreads to a neighbor when a haunted building falls ${WISP_SPREAD} → ${WISP_SPREAD + n}`,
  whale_vortex_wide: (n) => `Whirlpool area +${Math.round(n * 100)}%`,
  mbreath_dmg:      (n) => `Rainbow breath damage +${Math.round(30 * n)}%`,
  mbreath_rate:     (n) => `Rainbow breath interval -${Math.round((1 - Math.pow(0.82, n)) * 100)}% (base: every ${MOTHER_BREATH_INTERVAL}s)`,
  sp_beacon_len:    (n) => `Rotating beam length +${Math.round(25 * n)}%`,
  sp_beacon_dmg:    (n) => `Rotating beam damage +${Math.round(30 * n)}%`,
  sp_heavy_dmg:     (n) => `Ramming damage +${Math.round(35 * n)}%`,
  sp_heavy_size:    (n) => `Body size +${Math.round(15 * n)}% (wider hits too)`,
  sp_deflect_cap:   (n) => `Shots it can store +${Math.round(8 * n)} (base ${DEFLECT_CAPACITY})`,
  sp_deflect_range: (n) => `Swallowing range +${Math.round(30 * n)}%`,
  sp_deflect_dmg:   (n) => `Returned shot damage +${Math.round(50 * n)}%`,
  sp_mecha_count:   (n) => `Rockets per volley +${Math.round(2 * n)} (base ${MECHA_SALVO_BASE})`,
  sp_mecha_dmg:     (n) => `Rocket blast damage +${Math.round(30 * n)}%`,
  sp_wake_dmg:      (n) => `Next claw attack after the wake +${(0.5 * n).toFixed(1)} (base ×${WAKE_HIT_MULT})`,
  sp_wake_life:     (n) => `Wake duration +${Math.round(35 * n)}% (a longer trail)`,
  sp_wedge_dmg:     (n) => `Extra damage to cracked foes +${Math.round(15 * n)}% (base +${Math.round((WEDGE_CRACK_MULT - 1) * 100)}%)`,
  sp_wedge_time:    (n) => `Crack duration +${Math.round(30 * n)}%, cracking area +${Math.round(18 * n)}%`,
  sp_heal_revive:   (n) => `Heroes' revival time -${Math.round(HEAL_REVIVE_PER * 100 * n)}% (base ${Math.round(HEAL_REVIVE_BASE * 100)}%, minimum ${Math.round(HEAL_REVIVE_MIN * 100)}%)`,
  sp_heal_amt:      (n) => `Healing amount +${Math.round(25 * n)}% (base ${Math.round(HEAL_FRAC * 100)}% of max HP)`,
  sp_heal_rate:     (n) => `Healing interval -${Math.round((1 - Math.pow(0.85, n)) * 100)}% (base: every ${HEAL_INTERVAL}s)`,
  sp_heal_range:    (n) => `Healing range +${Math.round(20 * n)}% (base radius ${HEAL_RADIUS}px)`,
  sp_frost_slow:    (n) => `Slowing of shots and moving foes in the mist +${Math.round(FROST_SLOW_PER * 100 * n)}% (base ${Math.round(FROST_SLOW * 100)}%, maximum ${Math.round(FROST_SLOW_MAX * 100)}%)`,
  sp_frost_range:   (n) => `Mist area +${Math.round(20 * n)}% (base radius ${FROST_RADIUS}px)`,
  sp_chain_dmg:     (n) => `Iron ball damage +${Math.round(25 * n)}%`,
  sp_chain_len:     (n) => `Chain length +${Math.round(20 * n)}% (base ${CHAIN_LENGTH}px)`,
  sp_chain_ball:    (n) => `Iron ball size +${Math.round(CHAIN_BALL_GROW * 100 * n)}% (base radius ${CHAIN_BALL_R}px; wider hits too)`,
  flail_ball:       (n) => `Iron ball size +${Math.round(CHAIN_BALL_GROW * 100 * n)}% (wider hits too)`,
  sp_drum_boost:    (n) => `Speed after the drum +${Math.round(5 * n)}% (continuous attacks: damage +${Math.round(10 * n)}%)`,
  sp_drum_len:      (n) => `Speed-up duration +${(DRUM_BOOST_EXTRA * n).toFixed(1)}s`,
  sp_aim_dmg:       (n) => `Fireball damage +${Math.round(25 * n)}%`,
  sp_aim_charge:    (n) => `Charging speed +${Math.round(20 * n)}% (base: full in ${AIM_CHARGE_TIME}s)`,
  sp_recall_dmg:    (n) => `Dash and ramming damage +${Math.round(25 * n)}%`,
  sp_recall_shock:  (n) => `Dash width and knockback +${Math.round(20 * n)}% (base radius ${RECALL_BODY_R_MIN}-${RECALL_BODY_R_MAX}px)`,
  sp_hush_time:     (n) => `Silence duration +${(HUSH_TIME_PER_UP * n).toFixed(1)}s (base ${HUSH_TIME}s)`,
  sp_hush_reach:    (n) => `Touch range +${HUSH_REACH_PER_UP * n}px (silences nearby buildings together)`,
  sp_shell_guard:   (n) => `Damage taken in the shell a further -${Math.round(SHELL_GUARD_PER_UP * 100 * n)}% (base -${Math.round((1 - SHELL_TAKEN_MULT) * 100)}%)`,
  sp_shell_mend:    (n) => `Recover ${(SHELL_MEND_PER_UP * 100 * n).toFixed(1)}% of max HP per second in the shell`,
  sp_bundle_ram:    (n) => `Ramming in close ranks +${Math.round(BUNDLE_RAM_PER_UP * 100 * n)}% (base +${Math.round((BUNDLE_RAM_MULT - 1) * 100)}%)`,
  sp_bundle_guard:  (n) => `Damage from shots a further -${Math.round(BUNDLE_SHOT_GUARD_PER_UP * 100 * n)}% (base -${Math.round((1 - BUNDLE_SHOT_TAKEN_MULT) * 100)}%)`,
  sp_barrier_life:  (n) => `Ward duration +${BARRIER_LIFE_PER_UP * n}s (base ${BARRIER_LIFE}s)`,
  sp_barrier_rate:  (n) => `Wait before the next ward -${Math.round((1 - Math.pow(BARRIER_RATE_PER_UP, n)) * 100)}% (base: as soon as the wall fades)`,
  sp_skybow_dmg:    (n) => `Rainbow arrow damage +${Math.round(SKYBOW_DMG_PER_UP * 100 * n)}% (base ${SKYBOW_DAMAGE})`,
  sp_skybow_rate:   (n) => `Rainbow arrow interval -${Math.round((1 - Math.pow(SKYBOW_RATE_PER_UP, n)) * 100)}% (base ${SKYBOW_INTERVAL}s)`,
  sp_broadside_dmg:   (n) => `Starboard shell damage +${Math.round(BROADSIDE_DMG_PER_UP * 100 * n)}% (base ${BROADSIDE_DAMAGE})`,
  sp_broadside_range: (n) => `Starboard shell range +${Math.round(BROADSIDE_RANGE_PER_UP * 100 * n)}% (base ${BROADSIDE_RANGE}px)`,
  sp_spirit_dmg:    (n) => `Ghostfire damage +${Math.round(SPIRIT_DMG_PER_UP * 100 * n)}% (base ${SPIRIT_DAMAGE}; up to ×${1 + SPIRIT_GROW_DMG} as more dragons are down)`,
  sp_spirit_size:   (n) => `Afterimage size +${Math.round(SPIRIT_SIZE_PER_UP * 100 * n)}% (base radius ${SPIRIT_IMAGE_R}px; up to ×${1 + SPIRIT_GROW_SIZE} as more dragons are down)`,
  sp_scatter_wide:  (n) => `Flock spread a further +${Math.round(WIDEN_SPREAD_PER_UP * 100 * n)}% (base ×${WIDEN_SPREAD})`,
  sp_scatter_dodge: (n) => `Damage taken by the spread flock -${Math.round(WIDEN_GUARD_PER_UP * 100 * n)}% (offsets being a bigger target)`,
  sp_laser_dmg:     (n) => `Beam damage +${Math.round(30 * n)}% (base ${SKYLANCE_DPS} per second)`,
  sp_laser_time:    (n) => `Beam duration +${Math.round(25 * n)}% (base ${SKYLANCE_FIRE_TIME}s)`,
  sp_laser_width:   (n) => `Beam width +${Math.round(20 * n)}% (base ${SKYLANCE_HALF_W * 2}px)`,
};

/** 表の1つの欄を「英語なら english、日本語なら元の値」を返す読み口に差し替える。元が読み口（get）のときは、日本語ではそのまま引く */
function localizeField(target, field, english) {
  const original = Object.getOwnPropertyDescriptor(target, field);
  if (!original || english === undefined) return;
  Object.defineProperty(target, field, {
    configurable: true, enumerable: true,
    get() {
      if (currentLang === "en") return typeof english === "function" ? english() : english;
      return original.get ? original.get.call(this) : original.value;
    },
  });
}
let englishDefsInstalled = false;
/** 全部のファイルを読み終えた後（最初の applyLanguage）に1回だけ呼ぶ */
function installEnglishDefs() {
  if (englishDefsInstalled) return;
  englishDefsInstalled = true;
  const nameAndDesc = (target, text) => { if (target && text) { localizeField(target, "name", text[0]); localizeField(target, "desc", text[1]); } };
  for (const def of Object.values(SPECIAL_DEFS)) localizeField(def, "name", SPECIAL_NAMES_EN[def.key]);
  for (const sid in DRAGON_EVO_NAMES_EN) {
    if (!SPECIES_EVO_SPEC[sid]) continue;
    localizeField(SPECIES_EVO_SPEC[sid].A, "name", dragonEvoNameEn(sid, "A"));
    localizeField(SPECIES_EVO_SPEC[sid].B, "name", dragonEvoNameEn(sid, "B"));
  }
  for (const key in SPECIAL_EVO_NAMES_EN) {
    if (!SPECIAL_EVO_SPEC[key]) continue;
    localizeField(SPECIAL_EVO_SPEC[key].A, "name", SPECIAL_EVO_NAMES_EN[key][0]);
    localizeField(SPECIAL_EVO_SPEC[key].B, "name", SPECIAL_EVO_NAMES_EN[key][1]);
  }
  for (const id in CARD_TEXT_EN) {
    nameAndDesc(STRINGS.cards[id], CARD_TEXT_EN[id]);
    nameAndDesc(STRINGS.perkCards[id], CARD_TEXT_EN[id]);
  }
  for (const key in ENEMY_NAMES_EN) localizeField(CODEX_ENEMY_NAMES, key, ENEMY_NAMES_EN[key]);
  for (const key in EMPLACEMENT_NAMES_EN) if (EMPLACEMENT_DEFS[key]) localizeField(EMPLACEMENT_DEFS[key], "label", EMPLACEMENT_NAMES_EN[key]);
  for (const key in TOWN_ROLE_TEXT_EN) {
    if (!TOWN_ROLE_DEFS[key]) continue;
    localizeField(TOWN_ROLE_DEFS[key], "label", TOWN_ROLE_TEXT_EN[key][0]);
    localizeField(TOWN_ROLE_DEFS[key], "desc", TOWN_ROLE_TEXT_EN[key][1]);
  }
  for (const def of CHALLENGE_DEFS) nameAndDesc(def, CHALLENGE_TEXT_EN[def.id]);
  for (const node of TREE_DEFS) nameAndDesc(node, TREE_TEXT_EN[node.id]);
  for (const cat of TREE_CATEGORIES) localizeField(cat, "label", TREE_CATEGORY_EN[cat.id]);
}
/** 覚醒の英語の名前（slot＝"A"・"A1" など） */
function dragonEvoNameEn(sid, slot) { return DRAGON_EVO_NAMES_EN[sid]?.[DRAGON_EVO_SLOTS.indexOf(slot)]; }
