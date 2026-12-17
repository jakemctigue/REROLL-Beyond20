/**
 * Bladesinger Dice Roller (Beta) — 2025 Ruleset Catalog & Full D&D Beyond Sheet Normalizer
 *
 * Rules policy:
 * - Strictly 2024/2025 D&D rules (2024 Core Rules + 2025 Forgotten Realms: Heroes of Faerûn)
 *   for every spell and ability present in the 2024/2025 ruleset. Any 2014 "Legacy" copy on a
 *   synced D&D Beyond sheet is deduplicated and upgraded to its 2024/2025 ruleset version.
 * - Exception: If a spell or ability is NOT present in the 2024/2025 ruleset AND IS present on
 *   the synced D&D Beyond character sheet (e.g., Booming Blade, Green-Flame Blade, Shadow Blade,
 *   Absorb Elements, Silvery Barbs, Elven Accuracy, custom/homebrew items), it is preserved and
 *   playable directly from the sheet.
 */

export const ABILITIES = [
  { abbr: "STR", name: "Strength", id: 1 },
  { abbr: "DEX", name: "Dexterity", id: 2 },
  { abbr: "CON", name: "Constitution", id: 3 },
  { abbr: "INT", name: "Intelligence", id: 4 },
  { abbr: "WIS", name: "Wisdom", id: 5 },
  { abbr: "CHA", name: "Charisma", id: 6 },
];

export const ABILITY_BY_ID = Object.fromEntries(ABILITIES.map((a) => [a.id, a]));
export const ABILITY_BY_ABBR = Object.fromEntries(ABILITIES.map((a) => [a.abbr, a]));

export const SKILLS_2025 = [
  { name: "Acrobatics", ability: "DEX" },
  { name: "Animal Handling", ability: "WIS" },
  { name: "Arcana", ability: "INT" },
  { name: "Athletics", ability: "STR" },
  { name: "Deception", ability: "CHA" },
  { name: "History", ability: "INT" },
  { name: "Insight", ability: "WIS" },
  { name: "Intimidation", ability: "CHA" },
  { name: "Investigation", ability: "INT" },
  { name: "Medicine", ability: "WIS" },
  { name: "Nature", ability: "INT" },
  { name: "Perception", ability: "WIS" },
  { name: "Performance", ability: "CHA" },
  { name: "Persuasion", ability: "CHA" },
  { name: "Religion", ability: "INT" },
  { name: "Sleight of Hand", ability: "DEX" },
  { name: "Stealth", ability: "DEX" },
  { name: "Survival", ability: "WIS" },
];

export function normalizeRuleKey(name) {
  return String(name ?? "")
    .replace(/[’‘`]/g, "'")
    .replace(/\((?:legacy|2014|2024|2025)\)/gi, " ")
    .replace(/\[(?:legacy|2014|2024|2025)\]/gi, " ")
    .replace(/\blegacy\b/gi, " ")
    .replace(/[•·]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function cleanDisplayName(name) {
  return String(name ?? "")
    .replace(/[’‘]/g, "'")
    .replace(/\s*\((?:legacy|2014|2024|2025)\)\s*/gi, " ")
    .replace(/\s*\[(?:legacy|2014|2024|2025)\]\s*/gi, " ")
    .replace(/\s+legacy\s*$/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isValidNumber(val) {
  return val !== null && val !== undefined && val !== "" && Number.isFinite(Number(val));
}

function clamp(val, min, max, fallback) {
  if (!isValidNumber(val)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(Number(val))));
}

function scoreToMod(score) {
  return Math.floor((score - 10) / 2);
}

/**
 * Canonical normalized spell names present in the 2024/2025 D&D ruleset
 * (2024 PHB / Free Rules + 2025 Forgotten Realms: Heroes of Faerûn).
 * Pre-2025 expansion-only spells (e.g., Booming Blade, Green-Flame Blade,
 * Sword Burst, Lightning Lure, Shadow Blade, Absorb Elements, Silvery Barbs,
 * Tasha's Mind Whip, Rime's Binding Ice, Vortex Warp, Wither and Bloom,
 * Ashardalon's Stride, Spirit Shroud, Steel Wind Strike, Raulothim's Psychic Lance,
 * Catapult, Earth Tremor, Zephyr Strike, Chaos Bolt, Gift of Alacrity, etc.)
 * are intentionally NOT in this set so they are preserved when present on the D&D Beyond sheet.
 */
const SPELLS_2025_LIST = [
  "acid splash",
  "aid",
  "alarm",
  "alter self",
  "animal friendship",
  "animal messenger",
  "animal shapes",
  "animate dead",
  "animate objects",
  "antilife shell",
  "antimagic field",
  "antipathy/sympathy",
  "arcane eye",
  "arcane gate",
  "arcane lock",
  "arcane vigor",
  "armor of agathys",
  "arms of hadar",
  "astral projection",
  "augury",
  "aura of life",
  "aura of purity",
  "aura of vitality",
  "awaken",
  "bane",
  "banishing smite",
  "banishment",
  "barkskin",
  "beacon of hope",
  "beast sense",
  "befuddlement",
  "bestow curse",
  "bigby's hand",
  "blade barrier",
  "blade ward",
  "bless",
  "blight",
  "blinding smite",
  "blindness/deafness",
  "blink",
  "blur",
  "burning hands",
  "call lightning",
  "calm emotions",
  "chain lightning",
  "charm monster",
  "charm person",
  "chill touch",
  "chromatic orb",
  "circle of death",
  "circle of power",
  "clairvoyance",
  "clone",
  "cloud of daggers",
  "cloudkill",
  "color spray",
  "command",
  "commune",
  "commune with nature",
  "compelled duel",
  "comprehend languages",
  "compulsion",
  "cone of cold",
  "confusion",
  "conjure animals",
  "conjure barrage",
  "conjure celestial",
  "conjure elemental",
  "conjure fey",
  "conjure minor elementals",
  "conjure volley",
  "conjure woodland beings",
  "contact other plane",
  "contagion",
  "contingency",
  "continual flame",
  "control water",
  "control weather",
  "cordon of arrows",
  "counterspell",
  "create food and water",
  "create or destroy water",
  "create undead",
  "creation",
  "crown of madness",
  "crusader's mantle",
  "cure wounds",
  "dancing lights",
  "darkness",
  "darkvision",
  "daylight",
  "death ward",
  "delayed blast fireball",
  "demiplane",
  "destructive wave",
  "detect evil and good",
  "detect magic",
  "detect poison and disease",
  "detect thoughts",
  "dimension door",
  "disguise self",
  "disintegrate",
  "dispel evil and good",
  "dispel magic",
  "dissonant whispers",
  "divination",
  "divine favor",
  "divine smite",
  "divine word",
  "dominate beast",
  "dominate monster",
  "dominate person",
  "dragon's breath",
  "drawmij's instant summons",
  "dream",
  "druidcraft",
  "earthquake",
  "eldritch blast",
  "elemental weapon",
  "elementalism",
  "enhance ability",
  "enlarge/reduce",
  "ensnaring strike",
  "entangle",
  "enthrall",
  "etherealness",
  "evard's black tentacles",
  "expeditious retreat",
  "eyebite",
  "fabricate",
  "faerie fire",
  "false life",
  "fear",
  "feather fall",
  "feign death",
  "find familiar",
  "find greater steed",
  "find steed",
  "find the path",
  "find traps",
  "finger of death",
  "fire bolt",
  "fire shield",
  "fire storm",
  "fireball",
  "flame blade",
  "flame strike",
  "flaming sphere",
  "flesh to stone",
  "fly",
  "fog cloud",
  "forbiddance",
  "forcecage",
  "foresight",
  "fount of moonlight",
  "freedom of movement",
  "friends",
  "gaseous form",
  "gate",
  "geas",
  "gentle repose",
  "giant insect",
  "glibness",
  "globe of invulnerability",
  "glyph of warding",
  "goodberry",
  "grasping vine",
  "grease",
  "greater invisibility",
  "greater restoration",
  "guardian of faith",
  "guards and wards",
  "guidance",
  "guiding bolt",
  "gust of wind",
  "hail of thorns",
  "hallow",
  "hallucinatory terrain",
  "harm",
  "haste",
  "heal",
  "healing word",
  "heat metal",
  "hellish rebuke",
  "heroes' feast",
  "heroism",
  "hex",
  "hold monster",
  "hold person",
  "holy aura",
  "hunger of hadar",
  "hunter's mark",
  "hypnotic pattern",
  "ice knife",
  "ice storm",
  "identify",
  "illusory script",
  "imprisonment",
  "incendiary cloud",
  "inflict wounds",
  "insect plague",
  "invisibility",
  "jallarzi's storm of radiance",
  "jump",
  "knock",
  "legend lore",
  "leomund's secret chest",
  "leomund's tiny hut",
  "lesser restoration",
  "levitate",
  "light",
  "lightning arrow",
  "lightning bolt",
  "locate animals or plants",
  "locate creature",
  "locate object",
  "longstrider",
  "mage armor",
  "mage hand",
  "magic circle",
  "magic jar",
  "magic missile",
  "magic mouth",
  "magic weapon",
  "major image",
  "mass cure wounds",
  "mass heal",
  "mass healing word",
  "mass suggestion",
  "maze",
  "meld into stone",
  "melf's acid arrow",
  "mending",
  "message",
  "meteor swarm",
  "mind blank",
  "mind sliver",
  "mind spike",
  "minor illusion",
  "mirage arcane",
  "mirror image",
  "mislead",
  "misty step",
  "modify memory",
  "moonbeam",
  "mordenkainen's faithful hound",
  "mordenkainen's magnificent mansion",
  "mordenkainen's private sanctum",
  "mordenkainen's sword",
  "move earth",
  "nondetection",
  "nystul's magic aura",
  "otiluke's freezing sphere",
  "otiluke's resilient sphere",
  "otto's irresistible dance",
  "pass without trace",
  "passwall",
  "phantasmal force",
  "phantasmal killer",
  "phantom steed",
  "planar ally",
  "planar binding",
  "plane shift",
  "plant growth",
  "poison spray",
  "polymorph",
  "power word fortify",
  "power word heal",
  "power word kill",
  "power word stun",
  "prayer of healing",
  "prestidigitation",
  "prismatic spray",
  "prismatic wall",
  "produce flame",
  "programmed illusion",
  "project image",
  "protection from energy",
  "protection from evil and good",
  "protection from poison",
  "purify food and drink",
  "raise dead",
  "rary's telepathic bond",
  "ray of enfeeblement",
  "ray of frost",
  "ray of sickness",
  "regenerate",
  "reincarnate",
  "remove curse",
  "resistance",
  "resurrection",
  "reverse gravity",
  "revivify",
  "rope trick",
  "sacred flame",
  "sanctuary",
  "scorching ray",
  "scrying",
  "searing smite",
  "see invisibility",
  "seeming",
  "sending",
  "sequester",
  "shapechange",
  "shatter",
  "shield",
  "shield of faith",
  "shillelagh",
  "shining smite",
  "shocking grasp",
  "silence",
  "silent image",
  "simulacrum",
  "sleep",
  "sleet storm",
  "slow",
  "sorcerous burst",
  "spare the dying",
  "speak with animals",
  "speak with dead",
  "speak with plants",
  "spider climb",
  "spike growth",
  "spirit guardians",
  "spiritual weapon",
  "staggering smite",
  "starry wisp",
  "steel wind",
  "stinking cloud",
  "stone shape",
  "stoneskin",
  "storm of vengeance",
  "suggestion",
  "summon aberration",
  "summon beast",
  "summon celestial",
  "summon construct",
  "summon dragon",
  "summon elemental",
  "summon fey",
  "summon fiend",
  "summon undead",
  "sunbeam",
  "sunburst",
  "swift quiver",
  "symbol",
  "synaptic static",
  "tasha's bubbling cauldron",
  "tasha's hideous laughter",
  "telekinesis",
  "telepathy",
  "teleport",
  "teleportation circle",
  "tenser's floating disk",
  "thaumaturgy",
  "thorn whip",
  "thunderclap",
  "thunderous smite",
  "thunderwave",
  "time stop",
  "toll the dead",
  "tongues",
  "transport via plants",
  "tree stride",
  "true polymorph",
  "true resurrection",
  "true seeing",
  "true strike",
  "tsunami",
  "unseen servant",
  "vampiric touch",
  "vicious mockery",
  "vitriolic sphere",
  "wall of fire",
  "wall of force",
  "wall of ice",
  "wall of stone",
  "wall of thorns",
  "warding bond",
  "water breathing",
  "water walk",
  "web",
  "weird",
  "wind walk",
  "wind wall",
  "wish",
  "witch bolt",
  "word of radiance",
  "word of recall",
  "wrathful smite",
  "yolande's regal presence",
  "zone of truth",
  // 2025 Forgotten Realms: Heroes of Faerûn spells
  "alustriel's mooncloak",
  "backlash",
  "cacophonic shield",
  "dweomer of transference",
  "elminster's elusion",
  "laeral's silver lance",
  "simbul's synostodweomer",
  "spellfire flare",
  "spellfire storm",
  "wardaway",
];

// Note: "steel wind strike" is intentionally excluded (Xanathar's pre-2025 spell).
export const SPELLS_2025_SET = new Set(
  SPELLS_2025_LIST.filter((name) => name !== "steel wind")
);

/**
 * Authoritative 2024/2025 mechanical specs for spells whose 2014 Legacy versions differed
 * (ensuring any 2014 Legacy entry on a synced D&D Beyond sheet is upgraded to 2025 rules).
 */
export const SPELL_OVERRIDES_2025 = {
  "fire bolt": {
    builtinId: "fire_bolt",
    name: "Fire Bolt",
    level: 0,
    school: "Evocation",
    range: "120ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d10",
    damageType: "Fire",
    scalesWithCantrip: true,
  },
  "poison spray": {
    builtinId: "poison_spray",
    name: "Poison Spray",
    level: 0,
    school: "Necromancy",
    range: "30ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d12",
    damageType: "Poison",
    scalesWithCantrip: true,
  },
  "chromatic orb": {
    builtinId: "chromatic_orb",
    name: "Chromatic Orb",
    level: 1,
    school: "Evocation",
    range: "90ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S, M",
    rollKind: "attack",
    damageFormula: "3d8",
    upcastDie: "1d8",
    damageType: "Thunder",
    canUpcast: true,
    guaranteedDoubles: true,
    hasLeap: true,
  },
  "true strike": {
    name: "True Strike",
    level: 0,
    school: "Divination",
    range: "Self",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "S, M",
    rollKind: "true_strike_2025",
    damageFormula: "1d8",
    damageType: "Radiant",
    scalesWithCantrip: true,
    description:
      "Make one weapon attack using your spellcasting ability (INT). Deals Radiant or weapon damage, plus extra Radiant damage at levels 5 (1d6), 11 (2d6), and 17 (3d6).",
  },
  "chill touch": {
    name: "Chill Touch",
    level: 0,
    school: "Necromancy",
    range: "Touch",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d10",
    damageType: "Necrotic",
    scalesWithCantrip: true,
  },
  "ray of frost": {
    name: "Ray of Frost",
    level: 0,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d8",
    damageType: "Cold",
    scalesWithCantrip: true,
  },
  "shocking grasp": {
    name: "Shocking Grasp",
    level: 0,
    school: "Evocation",
    range: "Touch",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d8",
    damageType: "Lightning",
    scalesWithCantrip: true,
  },
  "acid splash": {
    name: "Acid Splash",
    level: 0,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Dexterity",
    damageFormula: "1d6",
    damageType: "Acid",
    scalesWithCantrip: true,
  },
  "mind sliver": {
    name: "Mind Sliver",
    level: 0,
    school: "Enchantment",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "1 Round",
    components: "V",
    rollKind: "save",
    saveAbility: "Intelligence",
    damageFormula: "1d6",
    damageType: "Psychic",
    scalesWithCantrip: true,
  },
  "toll the dead": {
    name: "Toll the Dead",
    level: 0,
    school: "Necromancy",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Wisdom",
    damageFormula: "1d12",
    damageType: "Necrotic",
    scalesWithCantrip: true,
  },
  thunderclap: {
    name: "Thunderclap",
    level: 0,
    school: "Evocation",
    range: "Self (5ft.)",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "S",
    rollKind: "save",
    saveAbility: "Constitution",
    damageFormula: "1d6",
    damageType: "Thunder",
    scalesWithCantrip: true,
  },
  "sorcerous burst": {
    name: "Sorcerous Burst",
    level: 0,
    school: "Evocation",
    range: "120ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d8",
    damageType: "Fire",
    scalesWithCantrip: true,
  },
  "starry wisp": {
    name: "Starry Wisp",
    level: 0,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d8",
    damageType: "Radiant",
    scalesWithCantrip: true,
  },
  "witch bolt": {
    name: "Witch Bolt",
    level: 1,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Concentration, up to 1 minute",
    components: "V, S, M",
    rollKind: "attack",
    damageFormula: "2d12",
    upcastDie: "1d12",
    damageType: "Lightning",
    canUpcast: true,
  },
  "scorching ray": {
    name: "Scorching Ray",
    level: 2,
    school: "Evocation",
    range: "120ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "2d6",
    damageType: "Fire",
    canUpcast: true,
  },
  "magic missile": {
    name: "Magic Missile",
    level: 1,
    school: "Evocation",
    range: "120ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "auto_damage",
    damageFormula: "3d4 + 3",
    upcastDie: "1d4",
    upcastFlat: 1,
    damageType: "Force",
    canUpcast: true,
  },
  "burning hands": {
    name: "Burning Hands",
    level: 1,
    school: "Evocation",
    range: "Self (15ft. Cone)",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Dexterity",
    damageFormula: "3d6",
    upcastDie: "1d6",
    damageType: "Fire",
    canUpcast: true,
  },
  thunderwave: {
    name: "Thunderwave",
    level: 1,
    school: "Evocation",
    range: "Self (15ft. Cube)",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Constitution",
    damageFormula: "2d8",
    upcastDie: "1d8",
    damageType: "Thunder",
    canUpcast: true,
  },
  "ice knife": {
    name: "Ice Knife",
    level: 1,
    school: "Conjuration",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "S, M",
    rollKind: "attack",
    damageFormula: "1d10",
    damageType: "Piercing",
    secondaryDamageFormula: "2d6",
    secondaryDamageType: "Cold",
    upcastSecondaryDie: "1d6",
    canUpcast: true,
  },
  shatter: {
    name: "Shatter",
    level: 2,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S, M",
    rollKind: "save",
    saveAbility: "Constitution",
    damageFormula: "3d8",
    upcastDie: "1d8",
    damageType: "Thunder",
    canUpcast: true,
  },
  fireball: {
    name: "Fireball",
    level: 3,
    school: "Evocation",
    range: "150ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S, M",
    rollKind: "save",
    saveAbility: "Dexterity",
    damageFormula: "8d6",
    upcastDie: "1d6",
    damageType: "Fire",
    canUpcast: true,
  },
  "lightning bolt": {
    name: "Lightning Bolt",
    level: 3,
    school: "Evocation",
    range: "Self (100ft. Line)",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S, M",
    rollKind: "save",
    saveAbility: "Dexterity",
    damageFormula: "8d6",
    upcastDie: "1d6",
    damageType: "Lightning",
    canUpcast: true,
  },
  "cure wounds": {
    name: "Cure Wounds",
    level: 1,
    school: "Abjuration",
    range: "Touch",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "heal",
    damageFormula: "2d8",
    upcastDie: "2d8",
    addSpellMod: true,
    damageType: "Healing",
    canUpcast: true,
  },
  "healing word": {
    name: "Healing Word",
    level: 1,
    school: "Abjuration",
    range: "60ft.",
    castingTime: "1 Bonus Action",
    duration: "Instantaneous",
    components: "V",
    rollKind: "heal",
    damageFormula: "2d4",
    upcastDie: "2d4",
    addSpellMod: true,
    damageType: "Healing",
    canUpcast: true,
  },
  "eldritch blast": {
    name: "Eldritch Blast",
    level: 0,
    school: "Evocation",
    range: "120ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d10",
    damageType: "Force",
    scalesWithCantrip: false,
    isEldritchBlast: true,
  },
  "sacred flame": {
    name: "Sacred Flame",
    level: 0,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Dexterity",
    damageFormula: "1d8",
    damageType: "Radiant",
    scalesWithCantrip: true,
  },
  "word of radiance": {
    name: "Word of Radiance",
    level: 0,
    school: "Evocation",
    range: "Self (5ft.)",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, M",
    rollKind: "save",
    saveAbility: "Constitution",
    damageFormula: "1d6",
    damageType: "Radiant",
    scalesWithCantrip: true,
  },
  "vicious mockery": {
    name: "Vicious Mockery",
    level: 0,
    school: "Enchantment",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V",
    rollKind: "save",
    saveAbility: "Wisdom",
    damageFormula: "1d6",
    damageType: "Psychic",
    scalesWithCantrip: true,
  },
  "produce flame": {
    name: "Produce Flame",
    level: 0,
    school: "Conjuration",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "10 Minutes",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d8",
    damageType: "Fire",
    scalesWithCantrip: true,
  },
  "thorn whip": {
    name: "Thorn Whip",
    level: 0,
    school: "Transmutation",
    range: "30ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S, M",
    rollKind: "attack",
    damageFormula: "1d6",
    damageType: "Piercing",
    scalesWithCantrip: true,
  },
  "guiding bolt": {
    name: "Guiding Bolt",
    level: 1,
    school: "Evocation",
    range: "120ft.",
    castingTime: "1 Action",
    duration: "1 Round",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "4d6",
    upcastDie: "1d6",
    damageType: "Radiant",
    canUpcast: true,
  },
  "inflict wounds": {
    name: "Inflict Wounds",
    level: 1,
    school: "Necromancy",
    range: "Touch",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Constitution",
    damageFormula: "2d10",
    upcastDie: "1d10",
    damageType: "Necrotic",
    canUpcast: true,
  },
  "divine smite": {
    name: "Divine Smite",
    level: 1,
    school: "Evocation",
    range: "Self",
    castingTime: "1 Bonus Action",
    duration: "Instantaneous",
    components: "V",
    rollKind: "auto_damage",
    damageFormula: "2d8",
    upcastDie: "1d8",
    damageType: "Radiant",
    canUpcast: true,
  },
  "dissonant whispers": {
    name: "Dissonant Whispers",
    level: 1,
    school: "Enchantment",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V",
    rollKind: "save",
    saveAbility: "Wisdom",
    damageFormula: "3d6",
    upcastDie: "1d6",
    damageType: "Psychic",
    canUpcast: true,
  },
  "hellish rebuke": {
    name: "Hellish Rebuke",
    level: 1,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Reaction",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Dexterity",
    damageFormula: "2d10",
    upcastDie: "1d10",
    damageType: "Fire",
    canUpcast: true,
  },
  "spiritual weapon": {
    name: "Spiritual Weapon",
    level: 2,
    school: "Evocation",
    range: "60ft.",
    castingTime: "1 Bonus Action",
    duration: "Concentration, up to 1 minute",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "1d8",
    upcastDie: "1d8",
    addSpellMod: true,
    damageType: "Force",
    canUpcast: true,
  },
  "prayer of healing": {
    name: "Prayer of Healing",
    level: 2,
    school: "Abjuration",
    range: "30ft.",
    castingTime: "10 Minutes",
    duration: "Instantaneous",
    components: "V",
    rollKind: "heal",
    damageFormula: "2d8",
    upcastDie: "1d8",
    damageType: "Healing",
    canUpcast: true,
  },
  "mass healing word": {
    name: "Mass Healing Word",
    level: 3,
    school: "Abjuration",
    range: "60ft.",
    castingTime: "1 Bonus Action",
    duration: "Instantaneous",
    components: "V",
    rollKind: "heal",
    damageFormula: "2d4",
    upcastDie: "1d4",
    addSpellMod: true,
    damageType: "Healing",
    canUpcast: true,
  },
  "mass cure wounds": {
    name: "Mass Cure Wounds",
    level: 5,
    school: "Abjuration",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "heal",
    damageFormula: "5d8",
    upcastDie: "1d8",
    addSpellMod: true,
    damageType: "Healing",
    canUpcast: true,
  },
  "finger of death": {
    name: "Finger of Death",
    level: 7,
    school: "Necromancy",
    range: "60ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "V, S",
    rollKind: "save",
    saveAbility: "Constitution",
    damageFormula: "7d8 + 30",
    damageType: "Necrotic",
    canUpcast: false,
  },
};

/**
 * Mechanical helpers for popular pre-2025 Bladesinger spells ONLY when present
 * on the user's synced D&D Beyond character sheet.
 */
export const NON_2025_DDB_HELPERS = {
  "booming blade": {
    name: "Booming Blade",
    level: 0,
    school: "Evocation",
    range: "Self (5ft.)",
    castingTime: "1 Action",
    duration: "1 Round",
    components: "S, M",
    rollKind: "blade_cantrip",
    bladeDamageType: "Thunder",
    riderLabel: "Booming Move Damage",
    scalesWithCantrip: true,
  },
  "green-flame blade": {
    name: "Green-Flame Blade",
    level: 0,
    school: "Evocation",
    range: "Self (5ft.)",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "S, M",
    rollKind: "blade_cantrip",
    bladeDamageType: "Fire",
    riderLabel: "Green-Flame Leap Damage",
    riderAddsSpellMod: true,
    scalesWithCantrip: true,
  },
  "shadow blade": {
    name: "Shadow Blade",
    level: 2,
    school: "Illusion",
    range: "Self",
    castingTime: "1 Bonus Action",
    duration: "Concentration, up to 1 minute",
    components: "V, S",
    rollKind: "attack",
    damageFormula: "2d8",
    damageType: "Psychic",
    usesWeaponAttack: true,
    canUpcast: true,
  },
  "steel wind strike": {
    name: "Steel Wind Strike",
    level: 5,
    school: "Conjuration",
    range: "30ft.",
    castingTime: "1 Action",
    duration: "Instantaneous",
    components: "S, M",
    rollKind: "attack",
    damageFormula: "6d10",
    damageType: "Force",
  },
};

/**
 * Core 2024/2025 class features, species traits, and feats.
 * Any Legacy copy of a feature in this set deduplicates to its 2025 version.
 * Features NOT in this set (e.g. Elven Accuracy, Fey Teleportation, Mobile,
 * custom/homebrew traits) are preserved when present on the D&D Beyond sheet.
 */
export const FEATURES_2025_SET = new Set([
  "bladesong",
  "bladesong 2024",
  "bladesong 2025",
  "bladework",
  "training in war and song",
  "extra attack",
  "song of defense",
  "song of victory",
  "arcane recovery",
  "ritual adept",
  "scholar",
  "memorize spell",
  "spell mastery",
  "signature spells",
  "spellcasting",
  "darkvision",
  "fey ancestry",
  "keen senses",
  "trance",
  "elven lineage",
  "alert",
  "crafter",
  "healer",
  "lucky",
  "magic initiate",
  "musician",
  "savage attacker",
  "skilled",
  "tavern brawler",
  "tough",
  "war caster",
  "fey touched",
  "shadow touched",
  "telekinetic",
  "telepathic",
  "resilient",
  "speedy",
  "mage slayer",
  "elemental adept",
  "spell sniper",
  "ritual caster",
  "observant",
  "keen mind",
  "ability score improvement",
  "epic boon",
  // All 12 core 2024/2025 classes
  "rage",
  "reckless attack",
  "primal knowledge",
  "brutal strike",
  "bardic inspiration",
  "expertise",
  "jack of all trades",
  "font of inspiration",
  "countercharm",
  "channel divinity",
  "divine order",
  "blessed strikes",
  "divine intervention",
  "sear undead",
  "primal order",
  "wild shape",
  "wild resurgence",
  "elemental fury",
  "fighting style",
  "second wind",
  "action surge",
  "weapon mastery",
  "tactical mind",
  "indomitable",
  "improved critical",
  "superior critical",
  "combat superiority",
  "martial arts",
  "monk's focus",
  "unarmored defense",
  "unarmored movement",
  "deflect attacks",
  "stunning strike",
  "lay on hands",
  "paladin's smite",
  "aura of protection",
  "radiant strikes",
  "improved divine smite",
  "favored enemy",
  "deft explorer",
  "roving",
  "tireless",
  "foe slayer",
  "sneak attack",
  "thieves' cant",
  "cunning action",
  "uncanny dodge",
  "cunning strike",
  "evasion",
  "reliable talent",
  "innate sorcery",
  "font of magic",
  "metamagic",
  "sorcery incarnate",
  "eldritch invocations",
  "pact magic",
  "magical cunning",
  "pact of the blade",
  "pact of the chain",
  "pact of the tome",
  "agonizing blast",
]);

export const CLASS_CASTING_ABILITY = {
  wizard: "INT",
  artificer: "INT",
  cleric: "WIS",
  druid: "WIS",
  ranger: "WIS",
  bard: "CHA",
  paladin: "CHA",
  sorcerer: "CHA",
  warlock: "CHA",
  illrigger: "CHA",
};

export const SUBCLASS_CASTING_ABILITY = {
  "eldritch knight": "INT",
  "arcane trickster": "INT",
  "psi warrior": "INT",
  "profane soul": "INT",
  "warrior of the elements": "WIS",
  "way of the four elements": "WIS",
  "way of the astral self": "WIS",
};

/**
 * Complete Grim Hollow: Player's Guide (2024) (`GH:PG'24`) Weapons Catalog from 5eTools
 * (All 42 Advanced Melee & Ranged Weapons pp. 128–129 + Weretrap).
 */
export const GRIM_HOLLOW_2024_WEAPONS = [
  // Melee Advanced Weapons (GH:PG'24 p. 128)
  { id: "gh_catchpole", name: "Catchpole", source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d6", damageType: "Piercing", twoHanded: true, hafted: true, mastery: "Entangling", properties: "Hafted, Reach, Two-Handed" },
  { id: "gh_cavalry_flail", name: "Cavalry Flail", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", momentumDice: "1d12", damageType: "Bludgeoning", mastery: "Swift", properties: "Momentum (1d12)" },
  { id: "gh_cavalry_hammer", name: "Cavalry Hammer", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", momentumDice: "1d12", damageType: "Bludgeoning", mastery: "Slow", properties: "Armor-Piercing, Momentum (1d12)" },
  { id: "gh_cavalry_pick", name: "Cavalry Pick", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", momentumDice: "1d12", damageType: "Piercing", mastery: "Sap", properties: "Armor-Piercing, Momentum (1d12)" },
  { id: "gh_chakram", name: "Chakram", source: "GH:PG'24", attackType: "Melee Weapon", range: "30ft./120ft.", damageDice: "1d6", damageType: "Slashing", finesse: true, mastery: "Returning", properties: "Finesse, Light, Thrown" },
  { id: "gh_claymore", name: "Claymore", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "2d6", damageType: "Slashing", twoHanded: true, isBrutal: true, mastery: "Brutal", properties: "Heavy, Two-Handed" },
  { id: "gh_double_blade", name: "Double Blade", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d6", momentumDice: "1d10", damageType: "Slashing", twoHanded: true, mastery: "Set", properties: "Double, Momentum (1d10), Two-Handed" },
  { id: "gh_double_spear", name: "Double Spear", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d6", momentumDice: "1d10", damageType: "Piercing", twoHanded: true, mastery: "Set", properties: "Double, Momentum (1d10), Two-Handed" },
  { id: "gh_elite_rapier", name: "Elite Rapier", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", damageType: "Piercing", finesse: true, mastery: "Swift", properties: "Finesse" },
  { id: "gh_fighting_chain", name: "Fighting Chain", source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d4", damageType: "Bludgeoning", finesse: true, twoHanded: true, mastery: "Disarming", properties: "Double, Finesse, Reach, Two-Handed" },
  { id: "gh_fighting_chain_brutal", name: "Fighting Chain, Brutal", aliases: ["Brutal Fighting Chain"], source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d6", damageType: "Slashing", finesse: true, twoHanded: true, isBrutal: true, mastery: "Brutal", properties: "Double, Finesse, Reach, Two-Handed" },
  { id: "gh_fighting_chain_hook", name: "Fighting Chain, Hook", aliases: ["Hook Fighting Chain"], source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d4", damageType: "Bludgeoning", finesse: true, twoHanded: true, mastery: "Entangling", properties: "Damage (Piercing), Double, Finesse, Reach, Two-Handed" },
  { id: "gh_fighting_chain_sickle", name: "Fighting Chain, Sickle", aliases: ["Sickle Fighting Chain"], source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d4", damageType: "Bludgeoning", finesse: true, twoHanded: true, mastery: "Entangling", properties: "Damage (Slashing), Double, Finesse, Reach, Two-Handed" },
  { id: "gh_gladiator_net", name: "Gladiator Net", source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft./30ft.", damageDice: "1d6", damageType: "Bludgeoning", mastery: "Entangling", properties: "Thrown" },
  { id: "gh_guardian_poleaxe", name: "Guardian Poleaxe", source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d10", damageType: "Slashing", twoHanded: true, hafted: true, mastery: "Set", properties: "Damage (Piercing), Hafted, Heavy, Reach, Two-Handed" },
  { id: "gh_knightly_lance", name: "Knightly Lance", source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "2d6", momentumDice: "2d10", damageType: "Piercing", twoHanded: true, mastery: "Set", properties: "Momentum (2d10), Reach, Two-Handed" },
  { id: "gh_knightly_sword", name: "Knightly Sword", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", versatileDice: "1d10", damageType: "Slashing", mastery: "Defending", properties: "Versatile (1d10)" },
  { id: "gh_military_fork", name: "Military Fork", source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "2d6", damageType: "Piercing", twoHanded: true, hafted: true, mastery: "Disarming", properties: "Hafted, Heavy, Reach, Two-Handed" },
  { id: "gh_parrying_dagger", name: "Parrying Dagger", source: "GH:PG'24", attackType: "Melee Weapon", range: "20ft./60ft.", damageDice: "1d4", damageType: "Piercing", finesse: true, mastery: "Disarming", properties: "Finesse, Light, Thrown" },
  { id: "gh_polearm", name: "Polearm", source: "GH:PG'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d12", damageType: "Piercing", twoHanded: true, hafted: true, mastery: "Set", properties: "Hafted, Heavy, Reach, Two-Handed" },
  { id: "gh_punching_dagger", name: "Punching Dagger", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d4", damageType: "Piercing", finesse: true, mastery: "Defending", properties: "Armor-Piercing, Finesse, Light" },
  { id: "gh_returning_club", name: "Returning Club", source: "GH:PG'24", attackType: "Melee Weapon", range: "20ft./60ft.", damageDice: "1d4", damageType: "Bludgeoning", mastery: "Returning", properties: "Light, Thrown" },
  { id: "gh_sabre", name: "Sabre", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", damageType: "Slashing", finesse: true, mastery: "Swift", properties: "Finesse" },
  { id: "gh_sheathed_staff", name: "Sheathed Staff", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d6", damageType: "Bludgeoning", mastery: "Topple", properties: "Double" },
  { id: "gh_side_handle_baton", name: "Side-handle Baton", aliases: ["Side-Handle Baton"], source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d4", damageType: "Bludgeoning", finesse: true, mastery: "Swift", properties: "Finesse, Light" },
  { id: "gh_wrath_axe", name: "Wrath Axe", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "2d6", momentumDice: "2d8", damageType: "Slashing", twoHanded: true, hafted: true, isBrutal: true, mastery: "Brutal", properties: "Hafted, Heavy, Momentum (2d8), Two-Handed" },
  { id: "gh_wrath_maul", name: "Wrath Maul", source: "GH:PG'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "2d6", momentumDice: "2d8", damageType: "Bludgeoning", twoHanded: true, hafted: true, isBrutal: true, mastery: "Brutal", properties: "Hafted, Heavy, Momentum (2d8), Two-Handed" },
  // Ranged Advanced Weapons (GH:PG'24 p. 129) + Weretrap
  { id: "gh_arbalest", name: "Arbalest", source: "GH:PG'24", attackType: "Ranged Weapon", range: "80ft./300ft.", damageDice: "2d6", damageType: "Piercing", twoHanded: true, strongDraw: true, mastery: "Strong-Draw", properties: "Ammunition, Heavy, Loading, Two-Handed" },
  { id: "gh_blackpowder_pistol", name: "Blackpowder Pistol", source: "GH:PG'24", attackType: "Ranged Weapon", range: "20ft./80ft.", damageDice: "2d4", damageType: "Piercing", mastery: "Vex", properties: "Ammunition, Blackpowder, Light, Loading" },
  { id: "gh_blackpowder_rifle", name: "Blackpowder Rifle", source: "GH:PG'24", attackType: "Ranged Weapon", range: "80ft./300ft.", damageDice: "2d6", damageType: "Piercing", twoHanded: true, mastery: "Slow", properties: "Ammunition, Blackpowder, Loading, Two-Handed" },
  { id: "gh_blunderbuss", name: "Blunderbuss", source: "GH:PG'24", attackType: "Ranged Weapon", range: "30ft./90ft.", damageDice: "2d6", damageType: "Piercing", twoHanded: true, cumbersome: true, mastery: "Scatter (10 ft.)", properties: "Ammunition, Blackpowder, Cumbersome, Loading, Two-Handed" },
  { id: "gh_blunderbuss_hand", name: "Blunderbuss, Hand", aliases: ["Hand Blunderbuss"], source: "GH:PG'24", attackType: "Ranged Weapon", range: "15ft./60ft.", damageDice: "2d4", damageType: "Piercing", mastery: "Scatter (5 ft.)", properties: "Ammunition, Blackpowder, Loading" },
  { id: "gh_composite_longbow", name: "Composite Longbow", source: "GH:PG'24", attackType: "Ranged Weapon", range: "200ft./600ft.", damageDice: "1d8", damageType: "Piercing", twoHanded: true, strongDraw: true, mastery: "Strong-Draw", properties: "Ammunition, Heavy, Two-Handed" },
  { id: "gh_composite_shortbow", name: "Composite Shortbow", source: "GH:PG'24", attackType: "Ranged Weapon", range: "100ft./400ft.", damageDice: "1d6", damageType: "Piercing", twoHanded: true, strongDraw: true, mastery: "Strong-Draw", properties: "Ammunition, Two-Handed" },
  { id: "gh_dragon_pistol", name: "Dragon Pistol", source: "GH:PG'24", attackType: "Ranged Weapon", range: "20ft.", damageDice: "2d4", damageType: "Piercing", mastery: "Scatter (5 ft.)", properties: "Ammunition, Blackpowder, Loading" },
  { id: "gh_dragon_rifle", name: "Dragon Rifle", source: "GH:PG'24", attackType: "Ranged Weapon", range: "30ft.", damageDice: "2d6", damageType: "Piercing", mastery: "Scatter (10 ft.)", properties: "Ammunition, Blackpowder, Loading" },
  { id: "gh_flame_bellows", name: "Flame Bellows", source: "GH:PG'24", attackType: "Ranged Weapon", range: "15ft.", damageDice: "2d6", damageType: "Fire", twoHanded: true, cumbersome: true, mastery: "Scatter (10 ft.)", properties: "Ammunition, Cumbersome, Loading, Magazine (20), Two-Handed" },
  { id: "gh_repeater_crossbow", name: "Repeater Crossbow", source: "GH:PG'24", attackType: "Ranged Weapon", range: "80ft./300ft.", damageDice: "1d8", damageType: "Piercing", twoHanded: true, mastery: "Slow", properties: "Ammunition, Magazine (6), Repeater, Two-Handed" },
  { id: "gh_repeater_crossbow_hand", name: "Repeater Crossbow, Hand", aliases: ["Hand Repeater Crossbow"], source: "GH:PG'24", attackType: "Ranged Weapon", range: "30ft./120ft.", damageDice: "1d6", damageType: "Piercing", mastery: "Vex", properties: "Ammunition, Light, Magazine (3), Repeater" },
  { id: "gh_repeater_crossbow_heavy", name: "Repeater Crossbow, Heavy", aliases: ["Heavy Repeater Crossbow"], source: "GH:PG'24", attackType: "Ranged Weapon", range: "100ft./400ft.", damageDice: "1d10", damageType: "Piercing", twoHanded: true, mastery: "Push", properties: "Ammunition, Heavy, Magazine (9), Repeater, Two-Handed" },
  { id: "gh_repeater_needler", name: "Repeater Needler", source: "GH:PG'24", attackType: "Ranged Weapon", range: "30ft./120ft.", damageDice: "1", damageType: "Piercing", mastery: "Vex", properties: "Ammunition, Light, Magazine (6), Repeater" },
  { id: "gh_repeater_slinger", name: "Repeater Slinger", source: "GH:PG'24", attackType: "Ranged Weapon", range: "80ft./300ft.", damageDice: "1d8", damageType: "Bludgeoning", twoHanded: true, mastery: "Slow", properties: "Ammunition, Magazine (9), Repeater, Two-Handed" },
  { id: "gh_weretrap", name: "Weretrap", source: "GH:PG'24", attackType: "Ranged Weapon", range: "20ft./60ft.", damageDice: "3d10", damageType: "Bludgeoning", finesse: true, mastery: "", properties: "Finesse, Light, Thrown" },
];

export const PHB_2024_WEAPONS = [
  { id: "phb_greatsword", name: "Greatsword", source: "PHB'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "2d6", damageType: "Slashing", twoHanded: true, mastery: "Graze", properties: "Heavy, Two-Handed" },
  { id: "phb_maul", name: "Maul", source: "PHB'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "2d6", damageType: "Bludgeoning", twoHanded: true, mastery: "Topple", properties: "Heavy, Two-Handed" },
  { id: "phb_greataxe", name: "Greataxe", source: "PHB'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d12", damageType: "Slashing", twoHanded: true, mastery: "Cleave", properties: "Heavy, Two-Handed" },
  { id: "phb_halberd", name: "Halberd", source: "PHB'24", attackType: "Melee Weapon", range: "10ft.", damageDice: "1d10", damageType: "Slashing", twoHanded: true, mastery: "Cleave", properties: "Heavy, Reach, Two-Handed" },
  { id: "phb_longsword", name: "Longsword", source: "PHB'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", versatileDice: "1d10", damageType: "Slashing", mastery: "Sap", properties: "Versatile (1d10)" },
  { id: "phb_rapier", name: "Rapier", source: "PHB'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d8", damageType: "Piercing", finesse: true, mastery: "Vex", properties: "Finesse" },
  { id: "phb_shortsword", name: "Shortsword", source: "PHB'24", attackType: "Melee Weapon", range: "5ft.", damageDice: "1d6", damageType: "Piercing", finesse: true, mastery: "Vex", properties: "Finesse, Light" },
  { id: "phb_longbow", name: "Longbow", source: "PHB'24", attackType: "Ranged Weapon", range: "150ft./600ft.", damageDice: "1d8", damageType: "Piercing", twoHanded: true, mastery: "Slow", properties: "Ammunition, Heavy, Two-Handed" },
  { id: "phb_heavy_crossbow", name: "Heavy Crossbow", source: "PHB'24", attackType: "Ranged Weapon", range: "100ft./400ft.", damageDice: "1d10", damageType: "Piercing", twoHanded: true, mastery: "Push", properties: "Ammunition, Heavy, Loading, Two-Handed" },
  { id: "phb_musket", name: "Musket", source: "PHB'24", attackType: "Ranged Weapon", range: "40ft./120ft.", damageDice: "1d12", damageType: "Piercing", twoHanded: true, mastery: "Slow", properties: "Ammunition, Loading, Two-Handed" },
  { id: "phb_pistol", name: "Pistol", source: "PHB'24", attackType: "Ranged Weapon", range: "30ft./90ft.", damageDice: "1d10", damageType: "Piercing", mastery: "Vex", properties: "Ammunition, Loading" },
];

export const WEAPONS_2025_ARMORY = [...GRIM_HOLLOW_2024_WEAPONS, ...PHB_2024_WEAPONS];

const ARMORY_BY_KEY = new Map();
for (const entry of WEAPONS_2025_ARMORY) {
  ARMORY_BY_KEY.set(normalizeRuleKey(entry.name), entry);
  for (const alias of entry.aliases || []) {
    ARMORY_BY_KEY.set(normalizeRuleKey(alias), entry);
  }
}

export function findArmoryWeapon(rawName) {
  const key = normalizeRuleKey(rawName);
  if (!key) return null;
  if (ARMORY_BY_KEY.has(key)) return ARMORY_BY_KEY.get(key);
  const stripped = key
    .replace(/^[+-]\d+\s+/, "")
    .replace(/,?\s*[+-]\d+$/, "")
    .trim();
  if (ARMORY_BY_KEY.has(stripped)) return ARMORY_BY_KEY.get(stripped);
  for (const [k, entry] of ARMORY_BY_KEY.entries()) {
    if (k.length >= 5 && stripped.endsWith(` ${k}`)) {
      return entry;
    }
  }
  return null;
}

function formatArmoryFormula(dice, mod) {
  const m = Math.trunc(Number(mod) || 0);
  if (m > 0) return `${dice} + ${m}`;
  if (m < 0) return `${dice} - ${-m}`;
  return dice;
}

export function buildWeaponFromArmory(
  armoryEntry,
  abilities = [],
  pb = 2,
  { hasRadiantStrikes = false } = {}
) {
  const entry =
    typeof armoryEntry === "string"
      ? WEAPONS_2025_ARMORY.find((w) => w.id === armoryEntry) || findArmoryWeapon(armoryEntry)
      : armoryEntry;
  if (!entry) return null;

  const modByAbbr = Object.fromEntries((abilities || []).map((a) => [a.abbr, a.mod]));
  const strMod = modByAbbr.STR ?? 0;
  const dexMod = modByAbbr.DEX ?? 0;
  const isRanged = /ranged/i.test(entry.attackType);
  const abilityMod = entry.cumbersome
    ? strMod
    : isRanged
      ? dexMod
      : entry.finesse
        ? Math.max(strMod, dexMod)
        : strMod;
  const dmgMod = entry.strongDraw ? strMod + dexMod : abilityMod;
  const extraDamages = [];
  if (hasRadiantStrikes && !isRanged) {
    extraDamages.push({ formula: "1d8", type: "Radiant", conditional: false });
  }

  return {
    id: entry.id,
    name: entry.name,
    sourceTag: entry.source || "2024",
    attackType: entry.attackType,
    range: entry.range,
    toHit: abilityMod + (Number(pb) || 2),
    damageFormula: formatArmoryFormula(entry.damageDice, dmgMod),
    versatileDamageFormula: entry.versatileDice
      ? formatArmoryFormula(entry.versatileDice, dmgMod)
      : "",
    momentumDamageFormula: entry.momentumDice
      ? formatArmoryFormula(entry.momentumDice, dmgMod)
      : "",
    damageType: entry.damageType,
    extraDamages,
    secondaryDamageFormula: "",
    secondaryDamageType: "",
    abilityMod,
    usesInt: false,
    usesOverrideAbility: false,
    finesse: Boolean(entry.finesse),
    twoHanded: Boolean(entry.twoHanded),
    cumbersome: Boolean(entry.cumbersome),
    strongDraw: Boolean(entry.strongDraw),
    isBrutal: Boolean(entry.isBrutal),
    hafted: Boolean(entry.hafted),
    proficient: true,
    isSaveAction: false,
    saveAbility: null,
    saveDC: null,
    mastery: entry.mastery || "",
    properties: entry.properties || "",
    isCustomArmory: true,
  };
}

export function parseClassesFromText(classesText) {
  const raw = String(classesText || "").trim();
  if (!raw) return [];
  const parts = raw.split(/\s*\/\s*/).filter(Boolean);
  const parsed = [];
  for (const part of parts) {
    const m = part.match(/^([A-Za-z\s'-]+?)(?:\s*\(([^)]+)\))?\s+(\d{1,2})$/);
    if (m) {
      const name = m[1].trim();
      const subclass = (m[2] || "").trim();
      const level = clamp(m[3], 1, 20, 1);
      const subKey = normalizeRuleKey(subclass);
      const clsKey = normalizeRuleKey(name);
      parsed.push({
        name,
        subclass,
        level,
        spellcastingAbility:
          SUBCLASS_CASTING_ABILITY[subKey] ||
          CLASS_CASTING_ABILITY[clsKey] ||
          null,
      });
    } else {
      const clsKey = normalizeRuleKey(part);
      parsed.push({
        name: part.trim(),
        subclass: "",
        level: 1,
        spellcastingAbility: CLASS_CASTING_ABILITY[clsKey] || null,
      });
    }
  }
  return parsed;
}

export function inferPrimarySpellcastingAbility(classes = [], fallback = "INT") {
  let bestAbility = null;
  let bestLevel = -1;
  for (const c of classes) {
    const ab =
      (c.spellcastingAbility && ABILITY_BY_ABBR[String(c.spellcastingAbility).toUpperCase()]
        ? String(c.spellcastingAbility).toUpperCase()
        : null) ||
      SUBCLASS_CASTING_ABILITY[normalizeRuleKey(c.subclass)] ||
      CLASS_CASTING_ABILITY[normalizeRuleKey(c.name)] ||
      null;
    const lvl = Number(c.level) || 0;
    if (ab && lvl > bestLevel) {
      bestAbility = ab;
      bestLevel = lvl;
    }
  }
  return bestAbility || (ABILITY_BY_ABBR[fallback] ? fallback : "INT");
}

function getClassLevel(classes, classNameLower) {
  return (classes || []).reduce(
    (sum, c) =>
      normalizeRuleKey(c.name) === classNameLower
        ? sum + (Number(c.level) || 0)
        : sum,
    0
  );
}

export function detectClassCapabilities({
  classes = [],
  features = [],
  spells = [],
  hasSpellcastingHint = false,
} = {}) {
  const featKeys = new Set((features || []).map((f) => normalizeRuleKey(f.name)));
  const spellKeys = new Set((spells || []).map((s) => normalizeRuleKey(s.name)));
  const subKeys = new Set((classes || []).map((c) => normalizeRuleKey(c.subclass)));
  const classKeys = new Set((classes || []).map((c) => normalizeRuleKey(c.name)));

  const barbLvl = getClassLevel(classes, "barbarian");
  const rogueLvl = getClassLevel(classes, "rogue");
  const monkLvl = getClassLevel(classes, "monk");
  const paladinLvl = getClassLevel(classes, "paladin");
  const hasAnyCasterClass = (classes || []).some((c) =>
    Boolean(
      c.spellcastingAbility ||
        SUBCLASS_CASTING_ABILITY[normalizeRuleKey(c.subclass)] ||
        CLASS_CASTING_ABILITY[normalizeRuleKey(c.name)]
    )
  );

  const rageDamage =
    barbLvl >= 16 ? 4 : barbLvl >= 9 ? 3 : barbLvl >= 1 ? 2 : featKeys.has("rage") ? 2 : 0;
  const sneakAttackDice =
    rogueLvl >= 1 ? Math.ceil(rogueLvl / 2) : featKeys.has("sneak attack") ? 1 : 0;
  const martialArtsDie =
    monkLvl >= 17 ? 12 : monkLvl >= 11 ? 10 : monkLvl >= 5 ? 8 : monkLvl >= 1 ? 6 : 0;

  let critThreshold = 20;
  if (featKeys.has("superior critical")) critThreshold = 18;
  else if (featKeys.has("improved critical")) critThreshold = 19;

  return {
    hasSpellcasting: Boolean(hasAnyCasterClass || spells.length > 0 || hasSpellcastingHint),
    hasChromaticOrb: spells.some((s) => s.builtinId === "chromatic_orb"),
    hasBladesong:
      subKeys.has("bladesinging") ||
      subKeys.has("bladesinger") ||
      featKeys.has("bladesong") ||
      featKeys.has("bladesong 2024") ||
      featKeys.has("bladesong 2025"),
    hasPactBlade:
      classKeys.has("warlock") ||
      subKeys.has("the hexblade") ||
      subKeys.has("hexblade") ||
      featKeys.has("pact of the blade") ||
      featKeys.has("hex warrior"),
    hasArtificerIntWeapon:
      subKeys.has("battle smith") ||
      subKeys.has("armorer") ||
      featKeys.has("battle ready") ||
      featKeys.has("arcane armor"),
    hasAgonizingBlast: featKeys.has("agonizing blast"),
    rageDamage,
    sneakAttackDice,
    martialArtsDie,
    hasHuntersMark: classKeys.has("ranger") || spellKeys.has("hunter's mark") || featKeys.has("favored enemy"),
    hasHex: classKeys.has("warlock") || spellKeys.has("hex"),
    hasInnateSorcery: classKeys.has("sorcerer") || featKeys.has("innate sorcery"),
    hasRadiantStrikes:
      featKeys.has("radiant strikes") ||
      featKeys.has("improved divine smite") ||
      paladinLvl >= 11,
    critThreshold,
  };
}

function defaultAbilitiesFromStats(stats) {
  const intScore = clamp(stats.intScore ?? 18, 1, 30, 18);
  const scores = {
    STR: 8,
    DEX: 16,
    CON: 14,
    INT: intScore,
    WIS: 12,
    CHA: 10,
  };
  return ABILITIES.map((a) => ({
    abbr: a.abbr,
    name: a.name,
    score: scores[a.abbr],
    mod: scoreToMod(scores[a.abbr]),
  }));
}

function defaultSavesFromAbilities(abilities, pb) {
  const proficient = new Set(["INT", "WIS"]);
  return abilities.map((a) => ({
    abbr: a.abbr,
    name: a.name,
    proficient: proficient.has(a.abbr),
    bonus: a.mod + (proficient.has(a.abbr) ? pb : 0),
  }));
}

function defaultSkillsFromAbilities(abilities, pb) {
  const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));
  const proficient = new Set(["Acrobatics", "Arcana", "Investigation", "Perception"]);
  return SKILLS_2025.map((s) => ({
    name: s.name,
    ability: s.ability,
    proficient: proficient.has(s.name),
    expertise: false,
    bonus: (modByAbbr[s.ability] ?? 0) + (proficient.has(s.name) ? pb : 0),
  }));
}

export function buildCoreSpells2025() {
  return [
    {
      id: "fire_bolt",
      builtinId: "fire_bolt",
      name: "Fire Bolt",
      level: 0,
      school: "Evocation",
      range: "120ft.",
      castingTime: "1 Action",
      duration: "Instantaneous",
      components: "V, S",
      rollKind: "attack",
      damageFormula: "1d10",
      damageType: "Fire",
      scalesWithCantrip: true,
      rulesEdition: "2025",
    },
    {
      id: "poison_spray",
      builtinId: "poison_spray",
      name: "Poison Spray",
      level: 0,
      school: "Necromancy",
      range: "30ft.",
      castingTime: "1 Action",
      duration: "Instantaneous",
      components: "V, S",
      rollKind: "attack",
      damageFormula: "1d12",
      damageType: "Poison",
      scalesWithCantrip: true,
      rulesEdition: "2025",
    },
    {
      id: "chromatic_orb",
      builtinId: "chromatic_orb",
      name: "Chromatic Orb",
      level: 1,
      school: "Evocation",
      range: "90ft.",
      castingTime: "1 Action",
      duration: "Instantaneous",
      components: "V, S, M",
      rollKind: "attack",
      damageFormula: "3d8",
      upcastDie: "1d8",
      damageType: "Thunder",
      canUpcast: true,
      guaranteedDoubles: true,
      hasLeap: true,
      rulesEdition: "2025",
    },
  ];
}

export function buildDefaultSheet(statsInput = {}) {
  const level = clamp(statsInput.level ?? 5, 1, 20, 5);
  const spellAbility = ABILITY_BY_ABBR[String(statsInput.spellAbility || "INT").toUpperCase()]
    ? String(statsInput.spellAbility).toUpperCase()
    : "INT";
  const spellScore = clamp(statsInput.spellScore ?? statsInput.intScore ?? 18, 1, 30, 18);
  const focusBonus = clamp(statsInput.focusBonus ?? 0, -5, 10, 0);
  const damageBonus = clamp(statsInput.damageBonus ?? 0, -10, 30, 0);
  const pb = Math.floor((level - 1) / 4) + 2;
  const abilities = defaultAbilitiesFromStats({ intScore: spellAbility === "INT" ? spellScore : 14 });
  for (const a of abilities) {
    if (a.abbr === spellAbility) {
      a.score = spellScore;
      a.mod = scoreToMod(spellScore);
    }
  }
  const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));
  const spellMod = modByAbbr[spellAbility] ?? scoreToMod(spellScore);
  const intEntry = abilities.find((a) => a.abbr === "INT");
  const intScore = intEntry ? intEntry.score : 14;
  const intMod = intEntry ? intEntry.mod : 2;
  const dexMod = modByAbbr.DEX ?? 3;
  const saves = defaultSavesFromAbilities(abilities, pb);
  const skills = defaultSkillsFromAbilities(abilities, pb);
  const defaultClasses = [
    { name: "Wizard", subclass: "Bladesinger", level, spellcastingAbility: spellAbility },
  ];
  const defaultSpells = buildCoreSpells2025();
  const defaultFeatures = [
    {
      id: "bladesong",
      name: "Bladesong",
      source: "Wizard · Bladesinger (2025)",
      rulesEdition: "2025",
      description:
        "Bonus Action: +INT to AC and Concentration saves, +10ft. speed, Advantage on Acrobatics, and you can use INT instead of STR/DEX for weapon attacks and damage.",
      diceFormula: "",
    },
    {
      id: "arcane_recovery",
      name: "Arcane Recovery",
      source: "Wizard (2025)",
      rulesEdition: "2025",
      description:
        "Once per Long Rest on a Short Rest, recover expended spell slots with a combined level up to half your Wizard level (rounded up).",
      diceFormula: "",
    },
  ];
  const capabilities = detectClassCapabilities({
    classes: defaultClasses,
    features: defaultFeatures,
    spells: defaultSpells,
    hasSpellcastingHint: true,
  });

  return {
    synced: false,
    syncedAt: null,
    characterId: null,
    characterName: cleanDisplayName(statsInput.characterName || "Sassette") || "Sassette",
    avatarUrl: statsInput.avatarUrl || null,
    species: "Elf",
    classes: defaultClasses,
    classesText: `Wizard (Bladesinger) ${level}`,
    level,
    pb,
    ac: 13 + dexMod,
    hp: { current: 6 + (level - 1) * 4 + level * 2, max: 6 + (level - 1) * 4 + level * 2, temp: 0 },
    speed: 30,
    initiativeBonus: dexMod,
    initiativeAdvantage: false,
    spellcastingAbility: spellAbility,
    spellScore,
    spellMod,
    intScore,
    intMod,
    focusBonus,
    damageBonus,
    spellAttackBonus: spellMod + pb + focusBonus,
    spellSaveDC: 8 + spellMod + pb + focusBonus,
    capabilities,
    abilities,
    saves,
    skills,
    weapons: [
      {
        id: "rapier",
        name: "Rapier",
        attackType: "Melee Weapon",
        range: "5ft.",
        toHit: dexMod + pb,
        damageFormula: `1d8 ${dexMod >= 0 ? "+" : "-"} ${Math.abs(dexMod)}`,
        damageType: "Piercing",
        abilityMod: dexMod,
        usesInt: false,
        finesse: true,
        twoHanded: false,
        proficient: true,
        mastery: "Vex",
        properties: "Finesse",
      },
      {
        id: "unarmed_strike",
        name: "Unarmed Strike",
        attackType: "Melee Weapon",
        range: "5ft.",
        toHit: scoreToMod(8) + pb,
        damageFormula: `${Math.max(1, 1 + scoreToMod(8))}`,
        damageType: "Bludgeoning",
        abilityMod: scoreToMod(8),
        usesInt: false,
        finesse: false,
        twoHanded: false,
        proficient: true,
        mastery: "",
        properties: "",
      },
    ],
    spells: defaultSpells,
    features: defaultFeatures,
  };
}

function cleanRangeString(raw) {
  let s = String(raw ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.replace(/(\d+)\s+ft\.?/gi, "$1ft.");
  s = s.replace(/(ft\.?)(?:\s*(?:reach|melee|ranged|sight))+\b/gi, "ft.");
  s = s.replace(/\b(Touch|Self)(?:\s*(?:reach|melee|ranged))+\b/gi, "$1");
  s = s.replace(/^Self\s*(\d+ft\.[^)]*)$/i, "Self ($1)");
  return s.trim();
}

function extractTrailingFlatBonus(formula) {
  const m = String(formula || "").match(/([+-])\s*(\d+)\s*$/);
  if (!m) return 0;
  const val = parseInt(m[2], 10);
  return m[1] === "-" ? -val : val;
}

function resolveSpells2025(
  rawSpells = [],
  {
    isSynced = false,
    hasAgonizingBlast = false,
    abilities = [],
    pb = 2,
    defaultSpellAbility = "INT",
    focusBonus = 0,
  } = {}
) {
  const byKey = new Map();
  const modByAbbr = Object.fromEntries((abilities || []).map((a) => [a.abbr, a.mod]));

  for (const raw of rawSpells) {
    if (!raw || !raw.name) continue;
    const key = normalizeRuleKey(raw.name);
    if (!key) continue;

    const isIn2025 = SPELLS_2025_SET.has(key);
    const override2025 = SPELL_OVERRIDES_2025[key] || null;
    const non2025Helper = !isIn2025 ? NON_2025_DDB_HELPERS[key] || null : null;
    const isLegacyRaw = Boolean(raw.isLegacy) || /\blegacy\b/i.test(String(raw.name)) || /\blegacy\b/i.test(String(raw.source || ""));

    const existing = byKey.get(key);
    if (existing) {
      if (isIn2025 && isLegacyRaw && !existing._wasLegacy) {
        continue;
      }
      if (isIn2025 && !isLegacyRaw && existing._wasLegacy) {
        // Replace legacy entry with the 2024/2025 entry below
      } else if (!isIn2025 && existing.damageFormula && !raw.damageFormula) {
        continue;
      }
    }

    const castingAbility =
      raw.castingAbility && ABILITY_BY_ABBR[String(raw.castingAbility).toUpperCase()]
        ? String(raw.castingAbility).toUpperCase()
        : defaultSpellAbility;
    const castMod = modByAbbr[castingAbility] ?? modByAbbr[defaultSpellAbility] ?? 0;
    const usesPerSpellAbility = castingAbility !== defaultSpellAbility;

    const baseName = override2025?.name || non2025Helper?.name || cleanDisplayName(raw.name);
    let damageFormula = override2025?.damageFormula ?? raw.damageFormula ?? "";
    let addSpellMod = Boolean(override2025?.addSpellMod ?? raw.addSpellMod);

    // Preserve any flat bonus from non-legacy DDB sheet damage (e.g. Agonizing Blast / Potent Spellcasting)
    if (override2025 && !isLegacyRaw && raw.damageFormula && !addSpellMod) {
      const rawFlat = extractTrailingFlatBonus(raw.damageFormula);
      const ovFlat = extractTrailingFlatBonus(damageFormula);
      if (rawFlat !== 0 && ovFlat === 0 && damageFormula) {
        damageFormula =
          rawFlat > 0 ? `${damageFormula} + ${rawFlat}` : `${damageFormula} - ${-rawFlat}`;
      }
    }
    if (
      override2025?.isEldritchBlast &&
      hasAgonizingBlast &&
      extractTrailingFlatBonus(damageFormula) === 0
    ) {
      addSpellMod = true;
    }

    let computedToHit = null;
    let computedSaveDC = null;
    if (!isLegacyRaw && isValidNumber(raw.toHit)) {
      computedToHit = Number(raw.toHit);
    } else if (usesPerSpellAbility) {
      computedToHit = castMod + pb + focusBonus;
    }
    if (!isLegacyRaw && isValidNumber(raw.saveDC)) {
      computedSaveDC = Number(raw.saveDC);
    } else if (usesPerSpellAbility) {
      computedSaveDC = 8 + castMod + pb + focusBonus;
    }

    let spell = {
      id: override2025?.builtinId || key.replace(/[^a-z0-9]+/g, "_"),
      builtinId: override2025?.builtinId || null,
      name: baseName,
      level: clamp(override2025?.level ?? non2025Helper?.level ?? raw.level ?? 0, 0, 9, 0),
      school: override2025?.school || non2025Helper?.school || raw.school || "Evocation",
      range:
        override2025?.range ||
        non2025Helper?.range ||
        cleanRangeString(raw.range) ||
        "Self",
      castingTime: override2025?.castingTime || non2025Helper?.castingTime || raw.castingTime || "1 Action",
      duration: override2025?.duration || non2025Helper?.duration || raw.duration || "Instantaneous",
      components: override2025?.components || non2025Helper?.components || raw.components || "",
      castingAbility,
      rollKind:
        override2025?.rollKind ||
        non2025Helper?.rollKind ||
        raw.rollKind ||
        (raw.requiresAttackRoll
          ? "attack"
          : raw.requiresSavingThrow
            ? "save"
            : raw.isHealing
              ? "heal"
              : raw.damageFormula
                ? "auto_damage"
                : "utility"),
      saveAbility: override2025?.saveAbility ?? (override2025 ? null : raw.saveAbility || null),
      toHit: computedToHit,
      saveDC: computedSaveDC,
      damageFormula,
      damageType: override2025?.damageType || non2025Helper?.bladeDamageType || raw.damageType || "",
      secondaryDamageFormula: override2025?.secondaryDamageFormula ?? raw.secondaryDamageFormula ?? "",
      secondaryDamageType: override2025?.secondaryDamageType ?? raw.secondaryDamageType ?? "",
      upcastDie: override2025?.upcastDie ?? raw.upcastDie ?? "",
      upcastFlat: override2025?.upcastFlat ?? raw.upcastFlat ?? 0,
      upcastSecondaryDie: override2025?.upcastSecondaryDie ?? "",
      addSpellMod,
      scalesWithCantrip: Boolean(
        override2025?.scalesWithCantrip ?? non2025Helper?.scalesWithCantrip ?? raw.scalesWithCantrip
      ),
      canUpcast: Boolean(override2025?.canUpcast ?? non2025Helper?.canUpcast ?? raw.canUpcast),
      guaranteedDoubles: Boolean(override2025?.guaranteedDoubles),
      hasLeap: Boolean(override2025?.hasLeap),
      bladeDamageType: non2025Helper?.bladeDamageType || null,
      riderLabel: non2025Helper?.riderLabel || null,
      riderAddsSpellMod: Boolean(non2025Helper?.riderAddsSpellMod),
      usesWeaponAttack: Boolean(non2025Helper?.usesWeaponAttack),
      description: override2025?.description || raw.description || "",
      rulesEdition: isIn2025 ? "2025" : "ddb_extension",
      upgradedFromLegacy: Boolean(isIn2025 && isLegacyRaw),
      _wasLegacy: isLegacyRaw,
    };

    byKey.set(key, spell);
  }

  const list = Array.from(byKey.values()).map((s) => {
    const copy = { ...s };
    delete copy._wasLegacy;
    return copy;
  });

  if (list.length === 0) {
    return isSynced ? [] : buildCoreSpells2025();
  }

  list.sort((a, b) => {
    if (a.level !== b.level) return a.level - b.level;
    return a.name.localeCompare(b.name);
  });
  return list;
}

function resolveFeatures2025(rawFeatures = [], classes = []) {
  const byKey = new Map();
  const bardLvl = getClassLevel(classes, "bard");
  const fighterLvl = getClassLevel(classes, "fighter");
  const totalLvl = (classes || []).reduce((s, c) => s + (Number(c.level) || 0), 0) || 1;

  for (const raw of rawFeatures) {
    if (!raw || !raw.name) continue;
    const key = normalizeRuleKey(raw.name);
    if (!key) continue;

    const isIn2025 = FEATURES_2025_SET.has(key);
    const isLegacyRaw = Boolean(raw.isLegacy) || /\blegacy\b/i.test(String(raw.name)) || /\blegacy\b/i.test(String(raw.source || ""));
    const existing = byKey.get(key);
    if (existing) {
      if (isIn2025 && isLegacyRaw && !existing._wasLegacy) continue;
      if (!isIn2025 && existing.description && !raw.description) continue;
    }

    const cleanSource = String(raw.source || "Class Feature")
      .replace(/\blegacy\b\s*[•·-]?\s*/gi, "")
      .trim();

    let diceFormula = String(raw.diceFormula || "").trim();
    if (!diceFormula) {
      if (key === "bardic inspiration") {
        const bDie = bardLvl >= 15 ? 12 : bardLvl >= 10 ? 10 : bardLvl >= 5 ? 8 : 6;
        diceFormula = `1d${bDie}`;
      } else if (key === "second wind") {
        diceFormula = `1d10 + ${fighterLvl || totalLvl}`;
      } else if (key === "combat superiority" || key === "superiority dice") {
        const sDie = fighterLvl >= 18 ? 12 : fighterLvl >= 10 ? 10 : 8;
        diceFormula = `1d${sDie}`;
      } else if (key === "psionic power" || key === "psionic energy") {
        const pDie = totalLvl >= 17 ? 12 : totalLvl >= 11 ? 10 : totalLvl >= 5 ? 8 : 6;
        diceFormula = `1d${pDie}`;
      }
    }

    byKey.set(key, {
      id: key.replace(/[^a-z0-9]+/g, "_"),
      name: cleanDisplayName(raw.name),
      source: cleanSource || "Character Feature",
      description: String(raw.description || "").trim(),
      diceFormula,
      rulesEdition: isIn2025 ? "2025" : "ddb_extension",
      upgradedFromLegacy: Boolean(isIn2025 && isLegacyRaw),
      _wasLegacy: isLegacyRaw,
    });
  }

  return Array.from(byKey.values()).map((f) => {
    const copy = { ...f };
    delete copy._wasLegacy;
    return copy;
  });
}

function normalizeAbilities(rawAbilities, fallbackAbilities) {
  const byAbbr = new Map();
  for (const a of fallbackAbilities) {
    byAbbr.set(a.abbr, { ...a });
  }
  for (const raw of rawAbilities || []) {
    if (!raw) continue;
    const abbr = String(raw.abbr || "").toUpperCase().slice(0, 3);
    if (!ABILITY_BY_ABBR[abbr]) continue;
    const score = isValidNumber(raw.score)
      ? clamp(raw.score, 1, 30, byAbbr.get(abbr).score)
      : byAbbr.get(abbr).score;
    const mod = isValidNumber(raw.mod)
      ? clamp(raw.mod, -5, 15, scoreToMod(score))
      : scoreToMod(score);
    byAbbr.set(abbr, {
      abbr,
      name: ABILITY_BY_ABBR[abbr].name,
      score,
      mod,
    });
  }
  return ABILITIES.map((a) => byAbbr.get(a.abbr));
}

function normalizeSaves(rawSaves, abilities, pb) {
  const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));
  const byAbbr = new Map(
    ABILITIES.map((a) => [
      a.abbr,
      { abbr: a.abbr, name: a.name, proficient: false, bonus: modByAbbr[a.abbr] ?? 0 },
    ])
  );
  for (const raw of rawSaves || []) {
    if (!raw) continue;
    const abbr = String(raw.abbr || "").toUpperCase().slice(0, 3);
    if (!ABILITY_BY_ABBR[abbr]) continue;
    const proficient = Boolean(raw.proficient);
    const bonus = isValidNumber(raw.bonus)
      ? clamp(raw.bonus, -10, 30, (modByAbbr[abbr] ?? 0) + (proficient ? pb : 0))
      : (modByAbbr[abbr] ?? 0) + (proficient ? pb : 0);
    byAbbr.set(abbr, { abbr, name: ABILITY_BY_ABBR[abbr].name, proficient, bonus });
  }
  return ABILITIES.map((a) => byAbbr.get(a.abbr));
}

function normalizeSkills(rawSkills, abilities, pb) {
  const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));
  const byKey = new Map(
    SKILLS_2025.map((s) => [
      normalizeRuleKey(s.name),
      {
        name: s.name,
        ability: s.ability,
        proficient: false,
        expertise: false,
        bonus: modByAbbr[s.ability] ?? 0,
      },
    ])
  );
  for (const raw of rawSkills || []) {
    if (!raw || !raw.name) continue;
    const key = normalizeRuleKey(raw.name);
    const base = byKey.get(key);
    if (!base) continue;
    const proficient = Boolean(raw.proficient);
    const expertise = Boolean(raw.expertise);
    const mult = expertise ? 2 : proficient ? 1 : 0;
    const bonus = isValidNumber(raw.bonus)
      ? clamp(raw.bonus, -10, 35, (modByAbbr[base.ability] ?? 0) + pb * mult)
      : (modByAbbr[base.ability] ?? 0) + pb * mult;
    byKey.set(key, {
      ...base,
      proficient: proficient || expertise,
      expertise,
      bonus,
    });
  }
  return SKILLS_2025.map((s) => byKey.get(normalizeRuleKey(s.name)));
}

function normalizeWeapons(
  rawWeapons,
  abilities,
  pb,
  { martialArtsDie = 0, hasRadiantStrikes = false } = {}
) {
  const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));
  const strMod = modByAbbr.STR ?? 0;
  const dexMod = modByAbbr.DEX ?? 0;
  const intMod = modByAbbr.INT ?? 0;

  const seen = new Map();
  for (const raw of rawWeapons || []) {
    if (!raw || !raw.name) continue;
    const cleanName = cleanDisplayName(raw.name);
    const key = normalizeRuleKey(cleanName);
    if (!key) continue;

    const armory = findArmoryWeapon(cleanName);
    const propsStr = String(raw.properties || armory?.properties || "");
    const attackType =
      raw.attackType ||
      armory?.attackType ||
      (/ranged/i.test(propsStr) || /\d+\s*\/\s*\d+/.test(String(raw.range || ""))
        ? "Ranged Weapon"
        : "Melee Weapon");
    const finesse = Boolean(raw.finesse || armory?.finesse) || /finesse/i.test(propsStr);
    const twoHanded = Boolean(raw.twoHanded || armory?.twoHanded) || /two-handed/i.test(propsStr);
    const cumbersome = Boolean(raw.cumbersome || armory?.cumbersome) || /cumbersome/i.test(propsStr);
    const strongDraw =
      Boolean(raw.strongDraw || armory?.strongDraw) ||
      /strong-draw/i.test(String(raw.mastery || armory?.mastery || propsStr));
    const isBrutal =
      Boolean(raw.isBrutal || armory?.isBrutal) ||
      /\bbrutal\b/i.test(String(raw.mastery || armory?.mastery || ""));
    const isRanged = /ranged/i.test(attackType);
    const isUnarmed = key === "unarmed strike";
    const isMonkEligible = martialArtsDie > 0 && (isUnarmed || (!isRanged && !twoHanded));
    const baseAbilityMod = isValidNumber(raw.abilityMod)
      ? Number(raw.abilityMod)
      : cumbersome
        ? strMod
        : isRanged
          ? dexMod
          : finesse || isMonkEligible
            ? Math.max(strMod, dexMod)
            : strMod;
    const dmgMod = strongDraw ? strMod + dexMod : baseAbilityMod;

    const toHit = isValidNumber(raw.toHit)
      ? clamp(raw.toHit, -10, 30, baseAbilityMod + pb)
      : baseAbilityMod + pb;

    const usesInt = Boolean(raw.usesInt) || (intMod > baseAbilityMod && toHit >= intMod + pb && !raw.magicBonus);
    const isSaveAction = Boolean(raw.isSaveAction || (raw.saveAbility && isValidNumber(raw.saveDC)));

    let damageFormula = String(raw.damageFormula || "").trim();
    if (!damageFormula || (armory && damageFormula === "1d4" && armory.damageDice !== "1d4")) {
      damageFormula = armory
        ? formatArmoryFormula(armory.damageDice, dmgMod + (Number(raw.magicBonus) || 0))
        : "1d4";
    }
    if (isUnarmed && martialArtsDie > 0 && !/d\d+/i.test(damageFormula)) {
      const mMod = Math.max(strMod, dexMod);
      damageFormula =
        mMod > 0 ? `1d${martialArtsDie} + ${mMod}` : mMod < 0 ? `1d${martialArtsDie} - ${-mMod}` : `1d${martialArtsDie}`;
    }

    let versatileDamageFormula = String(raw.versatileDamageFormula || "").trim();
    if (!versatileDamageFormula && armory?.versatileDice) {
      versatileDamageFormula = formatArmoryFormula(
        armory.versatileDice,
        dmgMod + (Number(raw.magicBonus) || 0)
      );
    }

    let momentumDamageFormula = String(raw.momentumDamageFormula || "").trim();
    if (!momentumDamageFormula) {
      const momMatch = propsStr.match(/momentum\s*\(\s*(\d+d\d+)\s*\)/i);
      const momDice = momMatch ? momMatch[1] : armory?.momentumDice || "";
      if (momDice) {
        momentumDamageFormula = formatArmoryFormula(
          momDice,
          dmgMod + (Number(raw.magicBonus) || 0)
        );
      }
    }

    const extraDamages = Array.isArray(raw.extraDamages)
      ? raw.extraDamages
          .filter((ed) => ed && ed.formula)
          .map((ed) => ({
            formula: String(ed.formula).trim(),
            type: cleanDisplayName(ed.type || "Bonus") || "Bonus",
            conditional: Boolean(ed.conditional),
          }))
      : [];

    if (
      hasRadiantStrikes &&
      !isRanged &&
      !isSaveAction &&
      !extraDamages.some(
        (ed) =>
          normalizeRuleKey(ed.type) === "radiant" ||
          normalizeRuleKey(ed.type) === "radiant damage"
      )
    ) {
      extraDamages.push({ formula: "1d8", type: "Radiant", conditional: false });
    }

    seen.set(key, {
      id: key.replace(/[^a-z0-9]+/g, "_"),
      name: cleanName,
      sourceTag: raw.sourceTag || armory?.source || "",
      attackType,
      range: cleanRangeString(raw.range || armory?.range) || (isRanged ? "80ft./320ft." : "5ft."),
      toHit,
      damageFormula,
      versatileDamageFormula,
      momentumDamageFormula,
      damageType: raw.damageType || armory?.damageType || (isUnarmed ? "Bludgeoning" : "Piercing"),
      extraDamages,
      secondaryDamageFormula: String(raw.secondaryDamageFormula || "").trim(),
      secondaryDamageType: raw.secondaryDamageType || "",
      abilityMod: baseAbilityMod,
      usesInt,
      usesOverrideAbility: Boolean(raw.usesOverrideAbility || usesInt),
      finesse: finesse || isMonkEligible,
      twoHanded,
      cumbersome,
      strongDraw,
      isBrutal,
      hafted: Boolean(raw.hafted || armory?.hafted) || /\bhafted\b/i.test(propsStr),
      proficient: raw.proficient !== false,
      isSaveAction,
      saveAbility: raw.saveAbility || null,
      saveDC: isValidNumber(raw.saveDC) ? Number(raw.saveDC) : null,
      mastery: raw.mastery || armory?.mastery || "",
      properties: propsStr,
    });
  }

  // Ensure Monks (or characters with no scraped weapons) always have an accurate Unarmed Strike
  if (martialArtsDie > 0 && !seen.has("unarmed strike")) {
    const mMod = Math.max(strMod, dexMod);
    seen.set("unarmed strike", {
      id: "unarmed_strike",
      name: "Unarmed Strike",
      attackType: "Melee Weapon",
      range: "5ft.",
      toHit: mMod + pb,
      damageFormula:
        mMod > 0 ? `1d${martialArtsDie} + ${mMod}` : mMod < 0 ? `1d${martialArtsDie} - ${-mMod}` : `1d${martialArtsDie}`,
      damageType: "Bludgeoning",
      secondaryDamageFormula: "",
      secondaryDamageType: "",
      abilityMod: mMod,
      usesInt: false,
      usesOverrideAbility: false,
      finesse: true,
      twoHanded: false,
      proficient: true,
      isSaveAction: false,
      saveAbility: null,
      saveDC: null,
      mastery: "",
      properties: "Martial Arts",
    });
  }

  return Array.from(seen.values());
}

/**
 * Normalizes raw scraped/API D&D Beyond character data into a full 2025-compliant
 * sheet object for ANY class/subclass/multiclass while preserving non-2025 spells
 * & abilities present on the D&D Beyond sheet.
 */
export function normalizeSyncedSheet(rawSheet = {}, fallbackStatsInput = {}) {
  const base = buildDefaultSheet(fallbackStatsInput);

  const classes =
    Array.isArray(rawSheet.classes) && rawSheet.classes.length > 0
      ? rawSheet.classes.map((c) => ({
          name: cleanDisplayName(c.name || "Adventurer"),
          subclass: cleanDisplayName(c.subclass || ""),
          level: clamp(c.level ?? 1, 1, 20, 1),
          spellcastingAbility:
            c.spellcastingAbility && ABILITY_BY_ABBR[String(c.spellcastingAbility).toUpperCase()]
              ? String(c.spellcastingAbility).toUpperCase()
              : SUBCLASS_CASTING_ABILITY[normalizeRuleKey(c.subclass)] ||
                CLASS_CASTING_ABILITY[normalizeRuleKey(c.name)] ||
                null,
        }))
      : parseClassesFromText(rawSheet.classesText);

  const classTotalLevel = classes.reduce((s, c) => s + (Number(c.level) || 0), 0);
  const level = clamp(
    rawSheet.level ?? (classTotalLevel > 0 ? classTotalLevel : base.level),
    1,
    20,
    base.level
  );
  const pb = isValidNumber(rawSheet.pb)
    ? clamp(rawSheet.pb, 2, 9, Math.floor((level - 1) / 4) + 2)
    : Math.floor((level - 1) / 4) + 2;

  const abilities = normalizeAbilities(rawSheet.abilities, base.abilities);
  const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));
  const scoreByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.score]));
  const intEntry = abilities.find((a) => a.abbr === "INT");
  const intScore = intEntry ? intEntry.score : base.intScore;
  const intMod = intEntry ? intEntry.mod : scoreToMod(intScore);
  const dexMod = modByAbbr.DEX ?? 0;

  const explicitCast =
    rawSheet.spellcastingAbility && ABILITY_BY_ABBR[String(rawSheet.spellcastingAbility).toUpperCase()]
      ? String(rawSheet.spellcastingAbility).toUpperCase()
      : null;
  const spellcastingAbility =
    explicitCast || inferPrimarySpellcastingAbility(classes, fallbackStatsInput.spellAbility || "INT");
  const spellScore = scoreByAbbr[spellcastingAbility] ?? intScore;
  const spellMod = modByAbbr[spellcastingAbility] ?? intMod;

  const focusBonus = clamp(
    rawSheet.focusBonus ?? fallbackStatsInput.focusBonus ?? 0,
    -5,
    10,
    0
  );
  const damageBonus = clamp(
    rawSheet.damageBonus ?? fallbackStatsInput.damageBonus ?? 0,
    -10,
    30,
    0
  );

  const spellAttackBonus = isValidNumber(rawSheet.spellAttackBonus)
    ? clamp(rawSheet.spellAttackBonus, -10, 30, spellMod + pb + focusBonus)
    : spellMod + pb + focusBonus;
  const spellSaveDC = isValidNumber(rawSheet.spellSaveDC)
    ? clamp(rawSheet.spellSaveDC, 1, 40, 8 + spellMod + pb + focusBonus)
    : 8 + spellMod + pb + focusBonus;

  const features =
    Array.isArray(rawSheet.features) && rawSheet.features.length > 0
      ? resolveFeatures2025(rawSheet.features, classes)
      : [];
  const hasAgonizingBlast = features.some((f) => normalizeRuleKey(f.name) === "agonizing blast");

  const spells = resolveSpells2025(rawSheet.spells || [], {
    isSynced: true,
    hasAgonizingBlast,
    abilities,
    pb,
    defaultSpellAbility: spellcastingAbility,
    focusBonus,
  });

  const capabilities = detectClassCapabilities({
    classes,
    features,
    spells,
    hasSpellcastingHint: isValidNumber(rawSheet.spellAttackBonus) || isValidNumber(rawSheet.spellSaveDC),
  });

  const saves = normalizeSaves(rawSheet.saves, abilities, pb);
  const skills = normalizeSkills(rawSheet.skills, abilities, pb);
  const normalizedWeapons = normalizeWeapons(rawSheet.weapons || [], abilities, pb, {
    martialArtsDie: capabilities.martialArtsDie,
    hasRadiantStrikes: capabilities.hasRadiantStrikes,
  });
  const weapons =
    normalizedWeapons.length > 0
      ? normalizedWeapons
      : [
          {
            id: "unarmed_strike",
            name: "Unarmed Strike",
            attackType: "Melee Weapon",
            range: "5ft.",
            toHit: (modByAbbr.STR ?? 0) + pb,
            damageFormula: `${Math.max(1, 1 + (modByAbbr.STR ?? 0))}`,
            damageType: "Bludgeoning",
            secondaryDamageFormula: "",
            secondaryDamageType: "",
            abilityMod: modByAbbr.STR ?? 0,
            usesInt: false,
            usesOverrideAbility: false,
            finesse: false,
            twoHanded: false,
            proficient: true,
            isSaveAction: false,
            saveAbility: null,
            saveDC: null,
            mastery: "",
            properties: "",
          },
        ];

  const initiativeBonus = isValidNumber(rawSheet.initiativeBonus)
    ? clamp(rawSheet.initiativeBonus, -10, 30, dexMod)
    : dexMod;

  const hp = {
    current: isValidNumber(rawSheet.hp?.current)
      ? Number(rawSheet.hp.current)
      : base.hp.current,
    max: isValidNumber(rawSheet.hp?.max)
      ? Number(rawSheet.hp.max)
      : base.hp.max,
    temp: isValidNumber(rawSheet.hp?.temp)
      ? Number(rawSheet.hp.temp)
      : 0,
  };

  const classesText =
    String(rawSheet.classesText || "").trim() ||
    classes
      .map((c) => (c.subclass ? `${c.name} (${c.subclass}) ${c.level}` : `${c.name} ${c.level}`))
      .join(" / ") ||
    `Level ${level}`;

  return {
    synced: true,
    syncedAt: rawSheet.syncedAt || new Date().toISOString(),
    characterId: rawSheet.characterId || null,
    characterName: cleanDisplayName(rawSheet.characterName || base.characterName) || base.characterName,
    avatarUrl: rawSheet.avatarUrl || base.avatarUrl || null,
    species: cleanDisplayName(rawSheet.species || base.species) || base.species,
    classes,
    classesText,
    level,
    pb,
    ac: isValidNumber(rawSheet.ac) ? clamp(rawSheet.ac, 1, 45, base.ac) : base.ac,
    hp,
    speed: isValidNumber(rawSheet.speed) ? clamp(rawSheet.speed, 0, 200, 30) : 30,
    initiativeBonus,
    initiativeAdvantage: Boolean(rawSheet.initiativeAdvantage),
    spellcastingAbility,
    spellScore,
    spellMod,
    intScore,
    intMod,
    focusBonus,
    damageBonus,
    spellAttackBonus,
    spellSaveDC,
    capabilities,
    abilities,
    saves,
    skills,
    weapons,
    spells,
    features,
  };
}
