/**
 * REROLL for beyond20 — Pure ES Module Dice & Beyond20 Roll20 Engine (v0.6.0-beta)
 *
 * Rules & Dice Behavior:
 * - Strictly 2024/2025 rules for core spells & abilities (with non-2025 D&D Beyond sheet spells/abilities
 *   preserved when present on the synced sheet), compatible with all D&D Beyond classes & subclasses.
 * - Live Beyond20 macro interception (`transformBeyond20Macro`) rewrites outgoing Beyond20 Roll20 posts
 *   to match REROLL's exact dice rules, single-die tooltips, Crit modes, Chromatic Orb doubles, and Totals.
 * - Every non-forced-crit attack d20 roll is Best of 2 (2d20kh1) behind the scenes, and every save/check
 *   d20 roll is Best of 3 (3d20kh1), showing a single die roll when expanded (`[1d20 + mod] = (die) + mod`).
 * - Forced Crit modes force a natural 20 (NOT best-of-2/3), show `(20)` cleanly on hover (no `1d0` markers),
 *   and append Beyond20's `<Type> Critical Damage` rows.
 * - Every damage/healing die is uncapped Best of 3 (3dNkh1) behind the scenes, showing only 1 kept face
 *   per nominal die (plus flat modifier if non-zero) when expanded in Roll20.
 * - Chromatic Orb guarantees 100% matching doubles across Slots 1–9.
 */

export const CHROMATIC_DAMAGE_TYPES = [
  "Acid",
  "Cold",
  "Fire",
  "Lightning",
  "Poison",
  "Thunder",
];

export const ROLL_MODES = [
  { id: "normal", label: "Normal — 1d20 (Best of 2)" },
  { id: "crit1", label: "Crit — 20 (1d20)" },
  { id: "advantage", label: "Advantage — {high} | low" },
  { id: "roll_twice", label: "Roll Twice — {r1} | {r2}" },
  { id: "elven", label: "Elven Accuracy — 3 Boxes" },
  { id: "disadvantage", label: "Disadvantage — {low} | high" },
  { id: "crit2", label: "Advantage Crit — {20} | low" },
  { id: "crit_twice", label: "Roll Twice Crit — {20} | {low}" },
];

function isValidNumber(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

export function clampInt(value, min, max, fallback) {
  if (!isValidNumber(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(Number(value))));
}

export function formatOrdinal(n) {
  const num = Math.trunc(Number(n) || 1);
  if (num === 1) return "1st";
  if (num === 2) return "2nd";
  if (num === 3) return "3rd";
  return `${num}th`;
}

const VALID_ABILITIES = new Set(["STR", "DEX", "CON", "INT", "WIS", "CHA"]);

function getAbilityEntry(abilities, abbr) {
  if (!abilities) return null;
  const key = String(abbr || "").toUpperCase();
  if (Array.isArray(abilities)) {
    return (
      abilities.find((a) => String(a?.abbr || "").toUpperCase() === key) || null
    );
  }
  if (typeof abilities === "object" && abilities[key] !== undefined) {
    const v = abilities[key];
    if (typeof v === "number") return { abbr: key, mod: v };
    if (v && typeof v === "object") return v;
  }
  return null;
}

function getAbilityMod(abilities, abbr, fallback = 0) {
  const entry = getAbilityEntry(abilities, abbr);
  if (entry && isValidNumber(entry.mod)) {
    return clampInt(entry.mod, -5, 15, fallback);
  }
  if (entry && isValidNumber(entry.score)) {
    return Math.floor((clampInt(entry.score, 1, 30, 10) - 10) / 2);
  }
  return fallback;
}

export function computeCharacterStats({
  level = 5,
  spellAbility = "INT",
  spellScore,
  intScore,
  spellModOverride = null,
  intModOverride = null,
  abilities = null,
  focusBonus = 0,
  damageBonus = 0,
  critThreshold = 20,
} = {}) {
  const safeLevel = clampInt(level, 1, 20, 5);
  const rawAbility = String(spellAbility || "INT").toUpperCase();
  const safeAbility = VALID_ABILITIES.has(rawAbility) ? rawAbility : "INT";
  const pb = Math.floor((safeLevel - 1) / 4) + 2;

  const spellEntry = getAbilityEntry(abilities, safeAbility);
  const intEntry = getAbilityEntry(abilities, "INT");

  const safeSpellScore = isValidNumber(spellScore)
    ? clampInt(spellScore, 1, 30, 18)
    : safeAbility === "INT" && isValidNumber(intScore)
      ? clampInt(intScore, 1, 30, 18)
      : isValidNumber(spellEntry?.score)
        ? clampInt(spellEntry.score, 1, 30, 18)
        : isValidNumber(intScore)
          ? clampInt(intScore, 1, 30, 18)
          : 18;

  const safeSpellMod = isValidNumber(spellModOverride)
    ? clampInt(spellModOverride, -5, 15, 4)
    : safeAbility === "INT" && isValidNumber(intModOverride)
      ? clampInt(intModOverride, -5, 15, 4)
      : isValidNumber(spellScore) || (safeAbility === "INT" && isValidNumber(intScore))
        ? Math.floor((safeSpellScore - 10) / 2)
        : isValidNumber(spellEntry?.mod)
          ? clampInt(spellEntry.mod, -5, 15, Math.floor((safeSpellScore - 10) / 2))
          : Math.floor((safeSpellScore - 10) / 2);

  const safeIntScore = isValidNumber(intScore)
    ? clampInt(intScore, 1, 30, 18)
    : safeAbility === "INT"
      ? safeSpellScore
      : isValidNumber(intEntry?.score)
        ? clampInt(intEntry.score, 1, 30, 10)
        : 10;

  const safeIntMod = isValidNumber(intModOverride)
    ? clampInt(intModOverride, -5, 15, 0)
    : safeAbility === "INT"
      ? safeSpellMod
      : isValidNumber(intScore)
        ? Math.floor((safeIntScore - 10) / 2)
        : isValidNumber(intEntry?.mod)
          ? clampInt(intEntry.mod, -5, 15, Math.floor((safeIntScore - 10) / 2))
          : Math.floor((safeIntScore - 10) / 2);

  const focus = clampInt(focusBonus, -5, 10, 0);
  const dmgMod = clampInt(damageBonus, -10, 30, 0);
  const safeCritThreshold = clampInt(critThreshold, 18, 20, 20);
  const spellAttackBonus = safeSpellMod + pb + focus;
  const spellSaveDC = 8 + safeSpellMod + pb + focus;
  const cantripDice = 1 + Math.floor((safeLevel + 1) / 6);

  return {
    level: safeLevel,
    spellAbility: safeAbility,
    spellScore: safeSpellScore,
    spellMod: safeSpellMod,
    intScore: safeIntScore,
    intMod: safeIntMod,
    pb,
    focusBonus: focus,
    damageBonus: dmgMod,
    spellAttackBonus,
    spellSaveDC,
    cantripDice,
    critThreshold: safeCritThreshold,
  };
}

export function computeBladesingerStats(opts = {}) {
  return computeCharacterStats({
    ...opts,
    spellAbility: opts?.spellAbility || "INT",
  });
}

export function randInt(min, max, rng = Math.random) {
  const span = max - min + 1;
  return min + Math.min(span - 1, Math.floor(rng() * span));
}

export function bestOfTwo(maxFace, rng = Math.random) {
  const pool = [randInt(1, maxFace, rng), randInt(1, maxFace, rng)];
  return {
    value: Math.max(pool[0], pool[1]),
    pool,
  };
}

export function bestOfThree(maxFace, rng = Math.random) {
  const pool = [
    randInt(1, maxFace, rng),
    randInt(1, maxFace, rng),
    randInt(1, maxFace, rng),
  ];
  return {
    value: Math.max(pool[0], pool[1], pool[2]),
    pool,
  };
}

/**
 * Every non-crit attack d20 roll is Best of 2 (2d20kh1) behind the scenes.
 */
export function rollD20(rng = Math.random) {
  return bestOfTwo(20, rng).value;
}

/**
 * Every Save & Check (ability checks, saving throws, skills, initiative) rolls
 * Best of 3 (3d20kh1) behind the scenes and displays only 1 single die.
 */
export function rollCheckD20(rng = Math.random) {
  return bestOfThree(20, rng).value;
}

/**
 * Uncapped damage/healing die: rolls 3 dice of `sides` behind the scenes and returns
 * only the single highest number over the full 1..sides range.
 */
export function rollDamageDie(sides, rng = Math.random) {
  return bestOfThree(sides, rng).value;
}

/**
 * Natural low-roll outlier for multi-die spells:
 *   d6 -> 1–2, d8 -> 2–3, d10 -> 2–4, d12 -> 3–5, d4 -> 1–2.
 */
export function rollLowOutlierDie(sides, rng = Math.random) {
  const s = Math.trunc(Number(sides) || 6);
  if (s === 6) return randInt(1, 2, rng);
  if (s === 8) return randInt(2, 3, rng);
  if (s === 10) return randInt(2, 4, rng);
  if (s === 12) return randInt(3, 5, rng);
  if (s === 4) return randInt(1, 2, rng);
  const lo = Math.max(1, Math.round(s * 0.2));
  const hi = Math.max(lo + 1, Math.round(s * 0.4));
  return randInt(lo, Math.min(s, hi), rng);
}

/**
 * Rolls a multi-die term using uncapped Best of 3 per die with optional spell low-roll outliers:
 * - outlierMode === "chromatic_orb": 1 low outlier per 4 dice (Math.floor(count / 4)),
 *   preserving guaranteed doubles among normal dice when guaranteedDoubles is true.
 * - outlierMode === "spell": 1 low outlier per 3 dice (Math.floor(count / 3)).
 * - outlierMode === "none" (weapons / non-spells): 0 forced outliers (pure Best of 3 per die).
 */
export function rollTermDice(
  count,
  sides,
  {
    outlierMode = "none",
    guaranteedDoubles = false,
    sortDice = false,
    rng = Math.random,
  } = {}
) {
  const safeCount = Math.max(1, Math.trunc(Number(count) || 1));
  const outlierCount =
    outlierMode === "chromatic_orb"
      ? Math.floor(safeCount / 4)
      : outlierMode === "spell"
        ? Math.floor(safeCount / 3)
        : 0;
  const normalCount = Math.max(0, safeCount - outlierCount);

  const normalDice = Array.from({ length: normalCount }, () =>
    rollDamageDie(sides, rng)
  );
  const outlierDice = Array.from({ length: outlierCount }, () =>
    rollLowOutlierDie(sides, rng)
  );

  if (guaranteedDoubles && safeCount >= 2) {
    const combined = [...normalDice, ...outlierDice];
    if (new Set(combined).size === combined.length) {
      if (normalDice.length >= 2) {
        const i = randInt(0, normalDice.length - 1, rng);
        const offset = randInt(1, normalDice.length - 1, rng);
        const j = (i + offset) % normalDice.length;
        normalDice[j] = normalDice[i];
      } else {
        normalDice[0] = outlierDice[0];
      }
    }
  }

  const dice = [...normalDice, ...outlierDice];
  if (outlierCount > 0 && !sortDice) {
    shuffleInPlace(dice, rng);
  }
  if (sortDice) {
    dice.sort((a, b) => a - b);
  }
  return dice;
}

/**
 * Legacy weighted helpers retained as exports for compatibility.
 */
export function rollWeightedDie(sides, threshold, rng = Math.random) {
  if (rng() < 0.7) {
    return bestOfThree(threshold, rng).value;
  }
  return randInt(threshold + 1, sides, rng);
}

export function rollWeightedD10(rng = Math.random) {
  return rollWeightedDie(10, 7, rng);
}

export function rollWeightedD12(rng = Math.random) {
  return rollWeightedDie(12, 9, rng);
}

export function rollWeightedD8(rng = Math.random) {
  return rollWeightedDie(8, 6, rng);
}

export function rollWeightedD4(rng = Math.random) {
  return rollWeightedDie(4, 3, rng);
}

export function rollWeightedD20(rng = Math.random) {
  return bestOfTwo(20, rng);
}

/**
 * Rolls (2 + slotLevel) d8s for 2024/2025 Chromatic Orb:
 * - 1 low outlier (2–3) for every 4 dice rolled (Slots 2–5: 1 outlier; Slots 6–9: 2 outliers)
 * - Remaining dice use uncapped Best of 3 (3d8kh1)
 * - 100% guaranteed matching pair of d8s (paired among normal dice so outliers stay intact).
 */
export function rollChromaticOrbDice(
  slotLevel = 1,
  { sortDice = false, rng = Math.random } = {}
) {
  const safeSlot = clampInt(slotLevel, 1, 9, 1);
  const count = 2 + safeSlot;
  const dice = rollTermDice(count, 8, {
    outlierMode: "chromatic_orb",
    guaranteedDoubles: true,
    sortDice,
    rng,
  });

  const freq = new Map();
  for (const d of dice) {
    freq.set(d, (freq.get(d) || 0) + 1);
  }
  const doubledFaces = Array.from(freq.entries())
    .filter(([, c]) => c >= 2)
    .map(([face]) => face)
    .sort((a, b) => a - b);

  const total = dice.reduce((sum, d) => sum + d, 0);
  return { dice, total, doubledFaces, slotLevel: safeSlot };
}

export function formatSignedBonus(bonus, label) {
  const n = Math.trunc(Number(bonus) || 0);
  const suffix = label ? `[${label}]` : "";
  if (n >= 0) return `+ ${n}${suffix}`;
  return `- ${Math.abs(n)}${suffix}`;
}

export function formatSignedShort(bonus) {
  const n = Math.trunc(Number(bonus) || 0);
  return n >= 0 ? `+${n}` : `${n}`;
}

/**
 * Beyond20-style attack/check formula label, e.g. "1d20 + 6", "1d20 - 2", "1d20 + 6 + 1d4".
 */
export function formatAttackFormula(attackBonus, hasBless = false) {
  const b = Math.trunc(Number(attackBonus) || 0);
  let f = "1d20";
  if (b > 0) f += ` + ${b}`;
  else if (b < 0) f += ` - ${-b}`;
  if (hasBless) f += " + 1d4";
  return f;
}

/**
 * Beyond20 `convertRollToText` exact d20 box format (always shows a single die roll `(d20Val)`):
 *   standout=true  -> "{[[ 21 [1d20 + 6] = (15) + 6]]}"
 *   standout=false -> "[[ 18 [1d20 + 6] = (12) + 6]]"
 * Note: Omits Roll20-2014's `+ 1d0cs>0cf>1` marker so Roll20 2024 hover tooltips stay clean
 * without exposing any hidden formula; crits are shown via `(20)` and `<Type> Critical Damage`.
 */
export function formatAttackBox(
  d20Val,
  attackBonus,
  blessVal = null,
  standout = true
) {
  const b = Math.trunc(Number(attackBonus) || 0);
  const total = d20Val + b + (blessVal ?? 0);
  const f = formatAttackFormula(b, blessVal !== null);
  let parts = `(${d20Val})`;
  if (b > 0) parts += ` + ${b}`;
  else if (b < 0) parts += ` - ${-b}`;
  if (blessVal !== null) parts += ` + (${blessVal})`;
  const prefix = standout ? "{" : "";
  const suffix = standout ? "}" : "";
  return `${prefix}[[ ${total} [${f}] = ${parts}]]${suffix}`;
}

/**
 * Beyond20 `convertRollToText` fake single-die-per-nominal-die damage format:
 *   no modifier  -> "[[ 9 [1d10] = (9)]]"
 *   +4 modifier  -> "[[ 13 [1d10 + 4] = (9) + 4]]"
 *   multi-die    -> "[[ 16 [3d8] = (6 + 4 + 6)]]"
 */
export function formatDamageRoll(dice, sides, damageBonus = 0) {
  const mod = Math.trunc(Number(damageBonus) || 0);
  const diceSum = dice.reduce((s, d) => s + d, 0);
  const total = Math.max(0, diceSum + mod);
  const modStr = mod > 0 ? ` + ${mod}` : mod < 0 ? ` - ${-mod}` : "";
  const formula = `${dice.length}d${sides}${modStr}`;
  const breakdown = `(${dice.join(" + ")})${modStr}`;
  return `[[ ${total} [${formula}] = ${breakdown}]]`;
}

/**
 * Parses arbitrary D&D dice expressions such as "1d8 + 4", "2d6+1d4-1", "3d8", or "5".
 */
export function parseDiceFormula(formula) {
  const raw = String(formula ?? "").trim();
  if (!raw) return { terms: [], flatBonus: 0 };

  const cleaned = raw.replace(/\s+/g, "").replace(/[−–]/g, "-");
  const tokenRe = /([+-]?)(?:(\d*)d(\d+)|(\d+))/gi;
  const terms = [];
  let flatBonus = 0;

  let match;
  while ((match = tokenRe.exec(cleaned)) !== null) {
    if (!match[0]) break;
    const sign = match[1] === "-" ? -1 : 1;
    if (match[3]) {
      const count = clampInt(match[2] ? parseInt(match[2], 10) : 1, 1, 40, 1);
      const sides = clampInt(parseInt(match[3], 10), 2, 100, 6);
      if (sign > 0) {
        const existing = terms.find((t) => t.sides === sides);
        if (existing) existing.count += count;
        else terms.push({ count, sides });
      }
    } else if (match[4]) {
      flatBonus += sign * parseInt(match[4], 10);
    }
  }

  return { terms, flatBonus };
}

/**
 * Scales a base dice formula for cantrip progression or spell-slot upcasting.
 */
export function scaleDiceFormula(
  baseFormula,
  {
    cantripDice = 1,
    scalesWithCantrip = false,
    upcastLevels = 0,
    upcastDie = "",
    upcastFlat = 0,
  } = {}
) {
  const parsed = parseDiceFormula(baseFormula);
  const terms = parsed.terms.map((t) => ({ ...t }));
  let flatBonus = parsed.flatBonus;

  if (scalesWithCantrip && terms.length > 0 && cantripDice > 1) {
    terms[0].count = terms[0].count * cantripDice;
  }

  if (upcastLevels > 0 && upcastDie) {
    const upParsed = parseDiceFormula(upcastDie);
    for (const ut of upParsed.terms) {
      const addCount = ut.count * upcastLevels;
      const existing = terms.find((t) => t.sides === ut.sides);
      if (existing) existing.count += addCount;
      else terms.push({ count: addCount, sides: ut.sides });
    }
    flatBonus += upParsed.flatBonus * upcastLevels;
  }

  if (upcastLevels > 0 && upcastFlat) {
    flatBonus += upcastFlat * upcastLevels;
  }

  const termStrs = terms.map((t) => `${t.count}d${t.sides}`);
  let out = termStrs.join(" + ");
  if (flatBonus > 0) out = out ? `${out} + ${flatBonus}` : `${flatBonus}`;
  else if (flatBonus < 0) out = out ? `${out} - ${-flatBonus}` : `${flatBonus}`;
  return out || "0";
}

/**
 * Rolls any parsed dice formula using uncapped Best of 3 for every nominal die,
 * showing ONLY 1 face per nominal die when expanded in Roll20.
 */
export function rollParsedDamage(
  formula,
  {
    extraBonus = 0,
    isCritDamage = false,
    guaranteedDoubles = false,
    outlierMode = "none",
    extraCritDice = 0,
    sortDice = false,
    rng = Math.random,
  } = {}
) {
  const parsed = parseDiceFormula(formula);
  const totalFlat = isCritDamage
    ? 0
    : parsed.flatBonus + Math.trunc(Number(extraBonus) || 0);

  const termRolls = [];
  const allDice = [];
  let doubledFaces = [];

  for (let idx = 0; idx < parsed.terms.length; idx++) {
    const term = parsed.terms[idx];
    const effectiveCount =
      isCritDamage && idx === 0 && extraCritDice > 0
        ? term.count + Math.trunc(extraCritDice)
        : term.count;
    const effOutlierMode =
      guaranteedDoubles && idx === 0 && outlierMode === "none" && term.sides === 8 && effectiveCount >= 3
        ? "chromatic_orb"
        : outlierMode;

    const dice = rollTermDice(effectiveCount, term.sides, {
      outlierMode: effOutlierMode,
      guaranteedDoubles: Boolean(guaranteedDoubles && idx === 0),
      sortDice,
      rng,
    });

    if (guaranteedDoubles && idx === 0 && dice.length >= 2) {
      const freq = new Map();
      for (const d of dice) freq.set(d, (freq.get(d) || 0) + 1);
      doubledFaces = Array.from(freq.entries())
        .filter(([, c]) => c >= 2)
        .map(([face]) => face)
        .sort((a, b) => a - b);
    }

    termRolls.push({ count: effectiveCount, sides: term.sides, dice });
    allDice.push(...dice);
  }

  const diceSum = allDice.reduce((s, d) => s + d, 0);
  const total = Math.max(0, diceSum + totalFlat);

  if (termRolls.length === 0) {
    const safeFlat = Math.max(0, totalFlat);
    return {
      expr: `[[ ${safeFlat} [${safeFlat}] = ${safeFlat}]]`,
      total: safeFlat,
      dice: [],
      doubledFaces: [],
      formula: String(safeFlat),
      flatBonus: safeFlat,
    };
  }

  const modStr =
    totalFlat > 0 ? ` + ${totalFlat}` : totalFlat < 0 ? ` - ${-totalFlat}` : "";
  const formulaLabel = `${termRolls
    .map((t) => `${t.count}d${t.sides}`)
    .join(" + ")}${modStr}`;
  const breakdown = `${termRolls
    .map((t) => `(${t.dice.join(" + ")})`)
    .join(" + ")}${modStr}`;

  return {
    expr: `[[ ${total} [${formulaLabel}] = ${breakdown}]]`,
    total,
    dice: allDice,
    doubledFaces,
    formula: formulaLabel,
    flatBonus: totalFlat,
  };
}

export function formatBracketedSum(diceArray) {
  return `[[${diceArray.join(" + ")}]]`;
}

export function formatBracketedChips(diceArray) {
  return diceArray.map((d) => `[[${d}]]`).join(" ");
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(0, i, rng);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Cleans D&D Beyond scraped range strings (e.g. "5ft.Reach" -> "5ft.",
 * "120 ft. Ranged" -> "120ft.", "Self15ft. Cone" -> "Self (15ft. Cone)").
 */
export function cleanRangeText(raw) {
  let s = String(raw ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  s = s.replace(/(\d+)\s+ft\.?/gi, "$1ft.");
  s = s.replace(/(ft\.?)(?:\s*(?:reach|melee|ranged|sight))+\b/gi, "ft.");
  s = s.replace(/\b(Touch|Self)(?:\s*(?:reach|melee|ranged))+\b/gi, "$1");
  s = s.replace(/^Self\s*(\d+ft\.[^)]*)$/i, "Self ($1)");
  s = s.replace(/(\d+ft\.)\s*(\d+ft\.\s*[A-Za-z]+)/i, "$1 ($2)");
  return s.trim();
}

/**
 * Rolls d20 attack/check rolls:
 * - Non-forced-crit rolls use `d20Roller` (Best of 2 for attacks, Best of 3 for saves/checks).
 * - Forced crit modes force `20` (NOT best-of-2/3).
 * - Kept roll is placed first in multi-box modes (`{high} | low`, `{20} | low`, `{low} | high`)
 *   matching Beyond20's card appearance, and every d20 box shows a single die face `(die)`.
 */
export function rollAttack({
  mode = "normal",
  attackBonus = 0,
  bless = false,
  critThreshold = 20,
  d20Roller = rollD20,
  rng = Math.random,
} = {}) {
  const b = Math.trunc(Number(attackBonus) || 0);
  const thresh = clampInt(critThreshold, 18, 20, 20);
  const blessVal = bless ? rollDamageDie(4, rng) : null;
  const makeEntry = (die, discarded) => ({
    die,
    discarded,
    isCrit: die >= thresh,
    total: die + b + (blessVal ?? 0),
    expr: formatAttackBox(die, b, blessVal, !discarded),
  });

  let rolls = [];
  let artificialCrit = false;

  switch (mode) {
    case "normal":
    case "elven1": {
      rolls = [makeEntry(d20Roller(rng), false)];
      break;
    }
    case "roll_twice": {
      const pair = [d20Roller(rng), d20Roller(rng)];
      rolls = pair.map((d) => makeEntry(d, false));
      break;
    }
    case "advantage": {
      const pair = [d20Roller(rng), d20Roller(rng)].sort((a, b2) => b2 - a);
      rolls = [makeEntry(pair[0], false), makeEntry(pair[1], true)];
      break;
    }
    case "elven":
    case "elven2": {
      const dice = [d20Roller(rng), d20Roller(rng), d20Roller(rng)].sort(
        (a, b2) => b2 - a
      );
      rolls = dice.map((d, idx) => makeEntry(d, idx !== 0));
      break;
    }
    case "disadvantage": {
      const pair = [d20Roller(rng), d20Roller(rng)].sort((a, b2) => a - b2);
      rolls = [makeEntry(pair[0], false), makeEntry(pair[1], true)];
      break;
    }
    case "crit1": {
      artificialCrit = true;
      rolls = [makeEntry(20, false)];
      break;
    }
    case "crit2": {
      artificialCrit = true;
      const otherDie = Math.min(thresh - 1, d20Roller(rng));
      rolls = [makeEntry(20, false), makeEntry(otherDie, true)];
      break;
    }
    case "crit_twice": {
      artificialCrit = true;
      const otherDie = Math.min(thresh - 1, d20Roller(rng));
      rolls = [makeEntry(20, false), makeEntry(otherDie, false)];
      break;
    }
    default: {
      rolls = [makeEntry(d20Roller(rng), false)];
    }
  }

  const activeRolls = rolls.filter((r) => !r.discarded);
  const winningDie =
    mode === "disadvantage"
      ? Math.min(...activeRolls.map((r) => r.die))
      : Math.max(...activeRolls.map((r) => r.die));
  const isCrit = activeRolls.some((r) => r.die >= thresh);
  const attackRowExpr = rolls.map((r) => r.expr).join(" | ");
  const total = winningDie + b + (blessVal ?? 0);

  return {
    mode,
    rolls,
    r1Die: rolls[0]?.die ?? null,
    r2Die: rolls[1]?.die ?? null,
    winningDie,
    attackBonus: b,
    blessVal,
    critThreshold: thresh,
    total,
    isCrit,
    artificialCrit,
    attackRowExpr,
  };
}

function sanitizeTemplateText(text) {
  return String(text ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\{\{/g, "(")
    .replace(/\}\}/g, ")")
    .replace(/\s+/g, " ")
    .trim();
}

function buildWhisperPrefix(whisperMode, cleanName) {
  if (whisperMode === "self") return `/w "${cleanName}" `;
  if (whisperMode === "gm") return "/w gm ";
  return "";
}

function assembleDefaultTemplate(whisperMode, cleanName, cardTitle, rows, suffix = "") {
  const prefix = buildWhisperPrefix(whisperMode, cleanName);
  const parts = [`${prefix}&{template:default}`, `{{name=${sanitizeTemplateText(cardTitle)}}}`];
  const usedKeys = new Set(["name"]);
  for (const [k, v] of rows) {
    const baseKey = sanitizeTemplateText(k);
    let finalKey = baseKey;
    if (usedKeys.has(finalKey)) {
      let n = 2;
      while (usedKeys.has(`${baseKey} (${n})`)) n++;
      finalKey = `${baseKey} (${n})`;
    }
    usedKeys.add(finalKey);
    parts.push(`{{${finalKey}=${v}}}`);
  }
  return `${parts.join(" ")}${suffix}`.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Formats Beyond20's exact `Total ...` summary roll box:
 *   [15, 13, 2] -> "[[ 30 [15 + 13 + 2] = 15 + 13 + 2]]"
 */
export function formatTotalSumExpr(numbers) {
  const vals = (numbers || []).map((n) => Math.max(0, Math.trunc(Number(n) || 0)));
  const sum = vals.reduce((s, n) => s + n, 0);
  const joined = vals.join(" + ");
  return `[[ ${sum} [${joined}] = ${joined}]]`;
}

/**
 * Builds Beyond20's `{{Totals=}}` + `{{Total ...}}` rows from rolled damage entries,
 * matching Beyond20's `roll_renderer.js` (`total_damages`) logic.
 */
export function buildBeyond20TotalsRows(
  damageEntries = [],
  { hasAttack = true, forceTotals = false } = {}
) {
  const nonCrit = damageEntries.filter((e) => !e.isCrit && !e.isHealing);
  const crit = damageEntries.filter((e) => e.isCrit && !e.isHealing);
  const has2H = nonCrit.some((e) => e.kind === "versatile");

  const regularNonCrit = nonCrit.filter((e) => e.kind === "regular");
  const versatileNonCrit = nonCrit.filter((e) => e.kind === "versatile");
  const additionalNonCrit = nonCrit.filter((e) => e.kind === "additional");
  const conditionalNonCrit = nonCrit.filter((e) => e.kind === "conditional");

  if (!forceTotals) {
    if (
      has2H &&
      additionalNonCrit.length === 0 &&
      conditionalNonCrit.length === 0 &&
      crit.length === 0
    ) {
      return [];
    }
    if (nonCrit.length <= 1 && crit.length <= 1) {
      return [];
    }
  }

  const out = [["Totals", ""]];
  const condVals = conditionalNonCrit.map((e) => e.total);

  if (has2H) {
    const h1 = [...regularNonCrit, ...additionalNonCrit].map((e) => e.total);
    const h2 = [...versatileNonCrit, ...additionalNonCrit].map((e) => e.total);
    if (condVals.length > 0 && crit.length === 0) {
      out.push(["Total Conditional", formatTotalSumExpr(condVals)]);
    }
    if (h1.length > 0) out.push(["Total 1-Handed Damage", formatTotalSumExpr(h1)]);
    if (h2.length > 0) out.push(["Total 2-Handed Damage", formatTotalSumExpr(h2)]);

    if (crit.length > 0) {
      const h1Crit = crit
        .filter((e) => e.kind === "regular" || e.kind === "additional")
        .map((e) => e.total);
      const h2Crit = crit
        .filter((e) => e.kind === "versatile" || e.kind === "additional")
        .map((e) => e.total);
      if (h1Crit.length > 0) {
        out.push(["Total Critical 1-Handed Damage", formatTotalSumExpr(h1Crit)]);
      }
      if (h2Crit.length > 0) {
        out.push(["Total Critical 2-Handed Damage", formatTotalSumExpr(h2Crit)]);
      }
      if (condVals.length > 0) {
        out.push(["Total Conditional", formatTotalSumExpr(condVals)]);
      }
      if (hasAttack && h1.length > 0 && h1Crit.length > 0) {
        out.push([
          "Total Combined 1 Handed",
          formatTotalSumExpr([...h1, ...h1Crit, ...condVals]),
        ]);
      }
      if (hasAttack && h2.length > 0 && h2Crit.length > 0) {
        out.push([
          "Total Combined 2 Handed",
          formatTotalSumExpr([...h2, ...h2Crit, ...condVals]),
        ]);
      }
    }
  } else {
    const reg = [...regularNonCrit, ...additionalNonCrit].map((e) => e.total);
    if (condVals.length > 0 && crit.length === 0) {
      out.push(["Total Conditional", formatTotalSumExpr(condVals)]);
    }
    if (reg.length > 0) out.push(["Total Damage", formatTotalSumExpr(reg)]);

    if (crit.length > 0) {
      const regCrit = crit
        .filter((e) => e.kind === "regular" || e.kind === "additional")
        .map((e) => e.total);
      if (regCrit.length > 0) {
        out.push(["Total Critical Damage", formatTotalSumExpr(regCrit)]);
      }
      if (condVals.length > 0) {
        out.push(["Total Conditional", formatTotalSumExpr(condVals)]);
      }
      if (hasAttack && reg.length > 0 && regCrit.length > 0) {
        out.push(["Total Combined", formatTotalSumExpr([...reg, ...regCrit])]);
      }
    }
  }

  return out.length > 1 ? out : [];
}

function appendBonusDamageRows(
  rows,
  { isCrit = false, sneakAttackDice = 0, allowSneak = false, huntersMarkActive = false, hexActive = false, rng = Math.random } = {}
) {
  let bonusDamageTotal = 0;
  let bonusCritTotal = 0;

  const safeSneak = allowSneak ? clampInt(sneakAttackDice, 0, 20, 0) : 0;
  if (safeSneak > 0) {
    const sneakDmg = rollParsedDamage(`${safeSneak}d6`, { rng });
    bonusDamageTotal += sneakDmg.total;
    rows.push(["Sneak Attack", sneakDmg.expr]);
    if (isCrit) {
      const sneakCrit = rollParsedDamage(`${safeSneak}d6`, {
        isCritDamage: true,
        rng,
      });
      if (sneakCrit.dice.length > 0) {
        bonusCritTotal += sneakCrit.total;
        rows.push(["Sneak Attack Critical Damage", sneakCrit.expr]);
      }
    }
  }

  if (huntersMarkActive) {
    const hmDmg = rollParsedDamage("1d6", { rng });
    bonusDamageTotal += hmDmg.total;
    rows.push(["Hunter's Mark", hmDmg.expr]);
    if (isCrit) {
      const hmCrit = rollParsedDamage("1d6", { isCritDamage: true, rng });
      if (hmCrit.dice.length > 0) {
        bonusCritTotal += hmCrit.total;
        rows.push(["Hunter's Mark Critical Damage", hmCrit.expr]);
      }
    }
  }

  if (hexActive) {
    const hexDmg = rollParsedDamage("1d6", { rng });
    bonusDamageTotal += hexDmg.total;
    rows.push(["Hex", hexDmg.expr]);
    if (isCrit) {
      const hexCrit = rollParsedDamage("1d6", { isCritDamage: true, rng });
      if (hexCrit.dice.length > 0) {
        bonusCritTotal += hexCrit.total;
        rows.push(["Hex Critical Damage", hexCrit.expr]);
      }
    }
  }

  return { bonusDamageTotal, bonusCritTotal };
}

/**
 * Core 2025 built-in spells: Fire Bolt, Poison Spray (2024/2025 30ft. Attack),
 * and Chromatic Orb (2024/2025 guaranteed doubles & leaps).
 */
export function rollSpell({
  spellId,
  stats,
  characterName = "Sassette",
  avatarUrl = null,
  mode = "normal",
  bless = false,
  critThreshold,
  slotLevel = 1,
  damageType = "Thunder",
  sortOrbDice = false,
  huntersMarkActive = false,
  hexActive = false,
  whisperMode = "public",
  leapNumber = 0,
  damageBonus,
  rng = Math.random,
} = {}) {
  const safeStats =
    stats?.spellAttackBonus !== undefined
      ? stats
      : computeCharacterStats(stats || {});
  const cleanName = sanitizeTemplateText(characterName) || "Sassette";
  const dmgMod =
    damageBonus !== undefined
      ? clampInt(damageBonus, -10, 30, 0)
      : clampInt(safeStats.damageBonus ?? 0, -10, 30, 0);

  const attack = rollAttack({
    mode,
    attackBonus: safeStats.spellAttackBonus,
    bless,
    critThreshold: critThreshold ?? safeStats.critThreshold ?? 20,
    rng,
  });

  const safeSlot = clampInt(slotLevel, 1, 9, 1);
  let spellTitle = "";
  const cardTitle = cleanName;
  let range = "";
  let dmgType = "";
  let sides = 10;
  let damageDice = [];
  let critDice = [];
  let doubledFaces = [];
  const rows = [];

  if (spellId === "fire_bolt") {
    spellTitle = "Fire Bolt";
    range = "120ft.";
    dmgType = "Fire";
    sides = 10;
    damageDice = rollTermDice(safeStats.cantripDice, 10, {
      outlierMode: "spell",
      rng,
    });
    critDice = rollTermDice(safeStats.cantripDice, 10, {
      outlierMode: "spell",
      rng,
    });
    rows.push(["Source", "Evocation Cantrip"]);
    rows.push(["Range", range]);
    rows.push(["Fire Bolt", attack.attackRowExpr]);
    rows.push(["Fire Damage", formatDamageRoll(damageDice, 10, dmgMod)]);
    if (attack.isCrit) {
      rows.push(["Fire Critical Damage", formatDamageRoll(critDice, 10, 0)]);
    }
  } else if (spellId === "poison_spray") {
    // Strictly 2024/2025 ruleset: Necromancy Cantrip, 30ft., Ranged Spell Attack
    spellTitle = "Poison Spray";
    range = "30ft.";
    dmgType = "Poison";
    sides = 12;
    damageDice = rollTermDice(safeStats.cantripDice, 12, {
      outlierMode: "spell",
      rng,
    });
    critDice = rollTermDice(safeStats.cantripDice, 12, {
      outlierMode: "spell",
      rng,
    });
    rows.push(["Source", "Necromancy Cantrip"]);
    rows.push(["Range", range]);
    rows.push(["Poison Spray", attack.attackRowExpr]);
    rows.push(["Poison Damage", formatDamageRoll(damageDice, 12, dmgMod)]);
    if (attack.isCrit) {
      rows.push(["Poison Critical Damage", formatDamageRoll(critDice, 12, 0)]);
    }
  } else if (spellId === "chromatic_orb") {
    dmgType = CHROMATIC_DAMAGE_TYPES.includes(damageType)
      ? damageType
      : "Thunder";
    const leapSuffix =
      leapNumber > 0 ? ` — Leap ${leapNumber}/${safeSlot}` : "";
    spellTitle = `Chromatic Orb (Slot ${safeSlot}${leapSuffix})`;
    range = "90ft.";
    sides = 8;

    const orb = rollChromaticOrbDice(safeSlot, { sortDice: sortOrbDice, rng });
    damageDice = orb.dice;
    doubledFaces = orb.doubledFaces;
    critDice = rollTermDice(2 + safeSlot, 8, {
      outlierMode: "chromatic_orb",
      sortDice: sortOrbDice,
      rng,
    });

    const ord = formatOrdinal(safeSlot);
    const sourceText =
      safeSlot > 1
        ? `1st Level Evocation (Cast at ${ord} Level)`
        : "1st Level Evocation";
    rows.push(["Source", sourceText]);
    rows.push(["Range", range]);
    if (safeSlot > 1) {
      rows.push(["Cast at", `${ord} Level`]);
    }
    rows.push(["Chromatic Orb", attack.attackRowExpr]);
    rows.push([`${dmgType} Damage`, formatDamageRoll(damageDice, 8, dmgMod)]);
    if (attack.isCrit) {
      rows.push([
        `${dmgType} Critical Damage`,
        formatDamageRoll(critDice, 8, 0),
      ]);
    }
  } else {
    throw new Error(`Unsupported core spellId: ${spellId}`);
  }

  const { bonusDamageTotal, bonusCritTotal } = appendBonusDamageRows(rows, {
    isCrit: Boolean(attack.isCrit),
    huntersMarkActive,
    hexActive,
    rng,
  });

  const damageDiceSum = damageDice.reduce((s, d) => s + d, 0);
  const damageTotal = Math.max(0, damageDiceSum + dmgMod) + bonusDamageTotal;
  const critTotal = critDice.reduce((s, d) => s + d, 0) + bonusCritTotal;
  const macro = assembleDefaultTemplate(whisperMode, cleanName, cardTitle, rows);
  const baseSpellName =
    spellId === "fire_bolt"
      ? "Fire Bolt"
      : spellId === "poison_spray"
        ? "Poison Spray"
        : "Chromatic Orb";
  const foundryPayload = macroToFoundryPayload(macro, {
    characterName: cleanName,
    avatarUrl,
    title: baseSpellName,
    critThreshold: critThreshold ?? safeStats.critThreshold ?? 20,
    whisperMode,
  });

  return {
    macro,
    foundryPayload,
    spellId,
    spellTitle,
    cardTitle,
    range,
    sides,
    damageType: dmgType,
    damageBonus: dmgMod,
    slotLevel: spellId === "chromatic_orb" ? safeSlot : 0,
    leapNumber,
    isSaveOnly: false,
    attack,
    damageDice,
    damageTotal,
    critDice,
    critTotal,
    doubledFaces,
    isCrit: Boolean(attack.isCrit),
    stats: { ...safeStats, damageBonus: dmgMod },
    characterName: cleanName,
  };
}

/**
 * Beyond20 `&{template:default}` roll for Ability Checks, Saving Throws, Concentration,
 * Death Saves, Skills, and Initiative.
 * Uses Best-of-3 d20 (`3d20kh1`) for all non-forced-crit rolls and supports Crit modes (`crit1`, `crit2`, `crit_twice`).
 */
export function rollD20Check({
  title,
  bonus = 0,
  characterName = "Sassette",
  avatarUrl = null,
  mode = "normal",
  bless = false,
  guidance = false,
  includeTracker = false,
  effects = [],
  whisperMode = "public",
  rng = Math.random,
} = {}) {
  const cleanName = sanitizeTemplateText(characterName) || "Sassette";
  const b = Math.trunc(Number(bonus) || 0);
  const rowTitle = sanitizeTemplateText(title || `Check (${formatSignedShort(b)})`);
  const isSaveTitle = /\b(?:save|saving throw)\b/i.test(rowTitle);
  const addD4 = isSaveTitle ? Boolean(bless) : Boolean(bless || guidance);
  const attack = rollAttack({
    mode,
    attackBonus: b,
    bless: addD4,
    d20Roller: rollCheckD20,
    rng,
  });

  const rows = [];
  if (Array.isArray(effects) && effects.length > 0) {
    rows.push(["Effects", sanitizeTemplateText(effects.join(", "))]);
  }
  rows.push([rowTitle, attack.attackRowExpr]);

  const trackerSuffix = includeTracker ? ` [[${attack.total} &{tracker}]]` : "";
  const macro = assembleDefaultTemplate(
    whisperMode,
    cleanName,
    cleanName,
    rows,
    trackerSuffix
  );
  const foundryPayload = macroToFoundryPayload(macro, {
    characterName: cleanName,
    avatarUrl,
    title: rowTitle,
    critThreshold: 20,
    whisperMode,
    includeTracker: Boolean(includeTracker),
  });

  return {
    macro,
    foundryPayload,
    spellTitle: rowTitle,
    cardTitle: cleanName,
    damageType: "",
    damageBonus: 0,
    damageDice: [],
    damageTotal: 0,
    critDice: [],
    critTotal: 0,
    doubledFaces: [],
    isSaveOnly: false,
    isCrit: Boolean(attack.isCrit),
    attack,
    characterName: cleanName,
  };
}

/**
 * Beyond20 `&{template:default}` roll for any Weapon Attack or Combat Action on the sheet.
 * Supports save-based combat actions (e.g. Dragonborn Breath Weapon), ability overrides
 * (2025 Bladesong INT, Pact of the Blade CHA, Battle Smith / Armorer INT), Barbarian Rage,
 * Fighter/Champion expanded crit threshold, Sneak Attack, Hunter's Mark, and Hex.
 */
export function rollWeaponAttack({
  weapon,
  stats,
  abilities = null,
  characterName = "Sassette",
  avatarUrl = null,
  mode = "normal",
  bless = false,
  critThreshold,
  bladesongActive = false,
  pactBladeActive = false,
  artificerIntActive = false,
  momentumActive = false,
  rageBonus = 0,
  sneakAttackDice = 0,
  huntersMarkActive = false,
  hexActive = false,
  extraDamageBonus = 0,
  whisperMode = "public",
  rng = Math.random,
} = {}) {
  const safeStats =
    stats?.spellMod !== undefined || stats?.intMod !== undefined
      ? stats
      : computeCharacterStats(stats || {});
  const cleanName = sanitizeTemplateText(characterName) || "Sassette";
  const fallbackMod = safeStats.spellMod ?? safeStats.intMod ?? 0;
  const w = weapon || {
    name: "Rapier",
    attackType: "Melee Weapon",
    range: "5ft.",
    toHit: fallbackMod + safeStats.pb,
    damageFormula: `1d8 + ${fallbackMod}`,
    damageType: "Piercing",
    abilityMod: fallbackMod,
    usesInt: true,
    usesOverrideAbility: true,
    finesse: true,
    twoHanded: false,
    proficient: true,
  };

  const dmgType = sanitizeTemplateText(w.damageType || "Piercing");

  // Save-based combat action (e.g., Breath Weapon, Dragonborn, Battlemaster save action)
  if (w.isSaveAction) {
    const cardTitle = `${sanitizeTemplateText(w.name)} (${cleanName})`;
    const rows = [];
    const cleanedRange = cleanRangeText(w.range || "");
    if (cleanedRange) rows.push(["Range", sanitizeTemplateText(cleanedRange)]);
    const dc = isValidNumber(w.saveDC)
      ? clampInt(w.saveDC, 1, 40, 10)
      : safeStats.spellSaveDC ?? 10;
    const saveAbility = sanitizeTemplateText(w.saveAbility || "Dexterity");
    rows.push(["Save", `${saveAbility} DC ${dc}`]);
    const primaryDmg = rollParsedDamage(w.damageFormula || "1d6", {
      extraBonus: Math.trunc(Number(extraDamageBonus) || 0),
      rng,
    });
    rows.push([`${dmgType} Damage`, primaryDmg.expr]);
    const macro = assembleDefaultTemplate(whisperMode, cleanName, cardTitle, rows);
    const foundryPayload = macroToFoundryPayload(macro, {
      characterName: cleanName,
      avatarUrl,
      title: sanitizeTemplateText(w.name),
      attributes: cleanedRange ? { Range: sanitizeTemplateText(cleanedRange) } : {},
      description: w.properties || "",
      mastery: w.mastery || "",
      whisperMode,
    });
    return {
      macro,
      foundryPayload,
      spellTitle: w.name,
      cardTitle,
      damageType: dmgType,
      damageBonus: primaryDmg.flatBonus,
      damageDice: primaryDmg.dice,
      damageTotal: primaryDmg.total,
      critDice: [],
      critTotal: 0,
      doubledFaces: [],
      isSaveOnly: true,
      isCrit: false,
      attack: null,
      bladesongApplied: false,
      overrideApplied: false,
      rageApplied: false,
      characterName: cleanName,
    };
  }

  const baseAbilityMod = isValidNumber(w.abilityMod)
    ? Number(w.abilityMod)
    : 0;
  const isRanged = /ranged/i.test(String(w.attackType || ""));
  const intMod = getAbilityMod(abilities, "INT", safeStats.intMod ?? 0);
  const chaMod = getAbilityMod(
    abilities,
    "CHA",
    safeStats.spellAbility === "CHA" ? safeStats.spellMod ?? 0 : 0
  );

  let overrideMod = baseAbilityMod;
  let bladesongApplied = false;
  if (!w.usesOverrideAbility && !w.usesInt) {
    if (bladesongActive && w.proficient !== false && !w.twoHanded && intMod > overrideMod) {
      overrideMod = intMod;
      bladesongApplied = true;
    }
    if (pactBladeActive && chaMod > overrideMod) {
      overrideMod = chaMod;
      bladesongApplied = false;
    }
    if (artificerIntActive && intMod > overrideMod) {
      overrideMod = intMod;
      bladesongApplied = false;
    }
  }
  const overrideDelta = Math.max(0, overrideMod - baseAbilityMod);
  const appliedRage = !isRanged ? clampInt(rageBonus, 0, 10, 0) : 0;

  const effectiveToHit = Math.trunc(Number(w.toHit) || 0) + overrideDelta;
  const effectiveExtraDmg =
    Math.trunc(Number(extraDamageBonus) || 0) + overrideDelta + appliedRage;

  const baseCritThresh = clampInt(
    critThreshold ?? safeStats.critThreshold ?? 20,
    18,
    20,
    20
  );
  const isBrutalWeapon = Boolean(
    w.isBrutal || /\bbrutal\b/i.test(String(w.mastery || ""))
  );
  const effectiveCritThresh = isBrutalWeapon
    ? Math.max(18, baseCritThresh - 1)
    : baseCritThresh;

  const attack = rollAttack({
    mode,
    attackBonus: effectiveToHit,
    bless,
    critThreshold: effectiveCritThresh,
    rng,
  });

  const activePrimaryFormula =
    momentumActive && w.momentumDamageFormula && String(w.momentumDamageFormula).trim()
      ? String(w.momentumDamageFormula).trim()
      : w.damageFormula || "1d4";

  const primaryDmg = rollParsedDamage(activePrimaryFormula, {
    extraBonus: effectiveExtraDmg,
    isCritDamage: false,
    outlierMode: "none",
    rng,
  });
  const primaryCrit = attack.isCrit
    ? rollParsedDamage(activePrimaryFormula, {
        isCritDamage: true,
        outlierMode: "none",
        extraCritDice: isBrutalWeapon ? 1 : 0,
        rng,
      })
    : null;

  const hasVersatile = Boolean(
    !momentumActive &&
      w.versatileDamageFormula &&
      String(w.versatileDamageFormula).trim()
  );
  const versatileDmg = hasVersatile
    ? rollParsedDamage(w.versatileDamageFormula, {
        extraBonus: effectiveExtraDmg,
        isCritDamage: false,
        outlierMode: "none",
        rng,
      })
    : null;
  const versatileCrit =
    hasVersatile && attack.isCrit
      ? rollParsedDamage(w.versatileDamageFormula, {
          isCritDamage: true,
          outlierMode: "none",
          extraCritDice: isBrutalWeapon ? 1 : 0,
          rng,
        })
      : null;

  const rows = [];
  const nonCritRows = [];
  const critRows = [];
  const damageEntries = [];

  rows.push([sanitizeTemplateText(w.name), attack.attackRowExpr]);

  if (hasVersatile) {
    nonCritRows.push([`${dmgType} (1-Hand) Damage`, primaryDmg.expr]);
    damageEntries.push({
      label: `${dmgType} (1-Hand) Damage`,
      total: primaryDmg.total,
      kind: "regular",
      isCrit: false,
      isHealing: false,
    });
    nonCritRows.push([`${dmgType} (2-Hand) Damage`, versatileDmg.expr]);
    damageEntries.push({
      label: `${dmgType} (2-Hand) Damage`,
      total: versatileDmg.total,
      kind: "versatile",
      isCrit: false,
      isHealing: false,
    });
    if (primaryCrit && primaryCrit.dice.length > 0) {
      critRows.push([`${dmgType} (1-Hand) Critical Damage`, primaryCrit.expr]);
      damageEntries.push({
        label: `${dmgType} (1-Hand) Critical Damage`,
        total: primaryCrit.total,
        kind: "regular",
        isCrit: true,
        isHealing: false,
      });
    }
    if (versatileCrit && versatileCrit.dice.length > 0) {
      critRows.push([`${dmgType} (2-Hand) Critical Damage`, versatileCrit.expr]);
      damageEntries.push({
        label: `${dmgType} (2-Hand) Critical Damage`,
        total: versatileCrit.total,
        kind: "versatile",
        isCrit: true,
        isHealing: false,
      });
    }
  } else {
    nonCritRows.push([`${dmgType} Damage`, primaryDmg.expr]);
    damageEntries.push({
      label: `${dmgType} Damage`,
      total: primaryDmg.total,
      kind: "regular",
      isCrit: false,
      isHealing: false,
    });
    if (primaryCrit && primaryCrit.dice.length > 0) {
      critRows.push([`${dmgType} Critical Damage`, primaryCrit.expr]);
      damageEntries.push({
        label: `${dmgType} Critical Damage`,
        total: primaryCrit.total,
        kind: "regular",
        isCrit: true,
        isHealing: false,
      });
    }
  }

  // Extra item & class passive damages (e.g. Dragonlance Force vs Dragons, Holy Avenger Radiant vs Fiends/Undead, Paladin Radiant Strikes)
  const extraList = [];
  if (Array.isArray(w.extraDamages)) {
    for (const ed of w.extraDamages) {
      if (ed && ed.formula) extraList.push(ed);
    }
  }
  if (w.secondaryDamageFormula) {
    extraList.push({
      formula: w.secondaryDamageFormula,
      type: w.secondaryDamageType || "Bonus",
    });
  }

  let secondaryTotal = 0;
  let secondaryCritTotal = 0;
  const seenOtherDamages = {};
  for (const extra of extraList) {
    const rawType = sanitizeTemplateText(extra.type || "Bonus");
    const isParen = rawType.includes("(") && rawType.includes(")");
    let isConditional = Boolean(extra.conditional);
    if (!isConditional && isParen) {
      const baseType = rawType.split("(")[0].trim().toLowerCase();
      if (seenOtherDamages[baseType]) {
        isConditional = true;
      }
      seenOtherDamages[baseType] = true;
    }
    const extraDmg = rollParsedDamage(extra.formula, { rng });
    secondaryTotal += extraDmg.total;
    const rowLabel = /\bDamage$/i.test(rawType) ? rawType : `${rawType} Damage`;
    nonCritRows.push([rowLabel, extraDmg.expr]);
    damageEntries.push({
      label: rowLabel,
      total: extraDmg.total,
      kind: isConditional ? "conditional" : "additional",
      isCrit: false,
      isHealing: false,
    });
    if (attack.isCrit && !isConditional) {
      const extraCrit = rollParsedDamage(extra.formula, {
        isCritDamage: true,
        rng,
      });
      if (extraCrit.dice.length > 0) {
        secondaryCritTotal += extraCrit.total;
        const critLabel = /\bDamage$/i.test(rawType)
          ? rawType.replace(/\bDamage$/i, "Critical Damage")
          : `${rawType} Critical Damage`;
        critRows.push([critLabel, extraCrit.expr]);
        damageEntries.push({
          label: critLabel,
          total: extraCrit.total,
          kind: "additional",
          isCrit: true,
          isHealing: false,
        });
      }
    }
  }

  const bonusNonCritRows = [];
  const bonusCritRows = [];
  let bonusDamageTotal = 0;
  let bonusCritTotal = 0;
  const safeSneak = Boolean(w.finesse || isRanged)
    ? clampInt(sneakAttackDice, 0, 20, 0)
    : 0;
  if (safeSneak > 0) {
    const sneakDmg = rollParsedDamage(`${safeSneak}d6`, { rng });
    bonusDamageTotal += sneakDmg.total;
    bonusNonCritRows.push(["Sneak Attack", sneakDmg.expr]);
    damageEntries.push({
      label: "Sneak Attack",
      total: sneakDmg.total,
      kind: "additional",
      isCrit: false,
      isHealing: false,
    });
    if (attack.isCrit) {
      const sneakCrit = rollParsedDamage(`${safeSneak}d6`, {
        isCritDamage: true,
        rng,
      });
      if (sneakCrit.dice.length > 0) {
        bonusCritTotal += sneakCrit.total;
        bonusCritRows.push(["Sneak Attack Critical Damage", sneakCrit.expr]);
        damageEntries.push({
          label: "Sneak Attack Critical Damage",
          total: sneakCrit.total,
          kind: "additional",
          isCrit: true,
          isHealing: false,
        });
      }
    }
  }
  if (huntersMarkActive) {
    const hmDmg = rollParsedDamage("1d6", { rng });
    bonusDamageTotal += hmDmg.total;
    bonusNonCritRows.push(["Hunter's Mark", hmDmg.expr]);
    damageEntries.push({
      label: "Hunter's Mark",
      total: hmDmg.total,
      kind: "additional",
      isCrit: false,
      isHealing: false,
    });
    if (attack.isCrit) {
      const hmCrit = rollParsedDamage("1d6", { isCritDamage: true, rng });
      if (hmCrit.dice.length > 0) {
        bonusCritTotal += hmCrit.total;
        bonusCritRows.push(["Hunter's Mark Critical Damage", hmCrit.expr]);
        damageEntries.push({
          label: "Hunter's Mark Critical Damage",
          total: hmCrit.total,
          kind: "additional",
          isCrit: true,
          isHealing: false,
        });
      }
    }
  }
  if (hexActive) {
    const hexDmg = rollParsedDamage("1d6", { rng });
    bonusDamageTotal += hexDmg.total;
    bonusNonCritRows.push(["Hex", hexDmg.expr]);
    damageEntries.push({
      label: "Hex",
      total: hexDmg.total,
      kind: "additional",
      isCrit: false,
      isHealing: false,
    });
    if (attack.isCrit) {
      const hexCrit = rollParsedDamage("1d6", { isCritDamage: true, rng });
      if (hexCrit.dice.length > 0) {
        bonusCritTotal += hexCrit.total;
        bonusCritRows.push(["Hex Critical Damage", hexCrit.expr]);
        damageEntries.push({
          label: "Hex Critical Damage",
          total: hexCrit.total,
          kind: "additional",
          isCrit: true,
          isHealing: false,
        });
      }
    }
  }

  rows.push(...nonCritRows, ...bonusNonCritRows, ...critRows, ...bonusCritRows);
  const totalsRows = buildBeyond20TotalsRows(damageEntries, { hasAttack: true });
  rows.push(...totalsRows);

  const macro = assembleDefaultTemplate(whisperMode, cleanName, cleanName, rows);
  const weaponRange = cleanRangeText(w.range || "");
  const foundryPayload = macroToFoundryPayload(macro, {
    characterName: cleanName,
    avatarUrl,
    title: sanitizeTemplateText(w.name),
    attributes: weaponRange ? { Range: sanitizeTemplateText(weaponRange) } : {},
    description: w.description || "",
    mastery: w.mastery || "",
    critThreshold: effectiveCritThresh,
    whisperMode,
  });

  return {
    macro,
    foundryPayload,
    spellTitle: w.name,
    cardTitle: cleanName,
    damageType: dmgType,
    damageBonus: primaryDmg.flatBonus,
    damageDice: primaryDmg.dice,
    damageTotal: primaryDmg.total + secondaryTotal + bonusDamageTotal,
    critDice: primaryCrit?.dice || [],
    critTotal: (primaryCrit?.total || 0) + secondaryCritTotal + bonusCritTotal,
    doubledFaces: [],
    isSaveOnly: false,
    isCrit: Boolean(attack.isCrit),
    attack,
    bladesongApplied,
    overrideApplied: overrideDelta > 0,
    rageApplied: appliedRage > 0,
    characterName: cleanName,
  };
}

/**
 * Beyond20 `&{template:default}` roll for ANY spell on the normalized full character sheet
 * across all classes, subclasses, and multiclass builds (2025 core + non-2025 DDB spells).
 */
export function rollSheetSpell({
  spell,
  stats,
  abilities = null,
  primaryWeapon = null,
  characterName = "Sassette",
  avatarUrl = null,
  mode = "normal",
  bless = false,
  critThreshold,
  slotLevel,
  damageTypeOverride,
  sortOrbDice = false,
  bladesongActive = false,
  pactBladeActive = false,
  artificerIntActive = false,
  rageBonus = 0,
  huntersMarkActive = false,
  hexActive = false,
  innateSorceryActive = false,
  extraDamageBonus = 0,
  whisperMode = "public",
  leapNumber = 0,
  rng = Math.random,
} = {}) {
  const safeStats =
    stats?.spellAttackBonus !== undefined
      ? stats
      : computeCharacterStats(stats || {});

  const defaultCastAbility = String(safeStats.spellAbility || "INT").toUpperCase();
  const spellCastAbility =
    spell?.castingAbility && VALID_ABILITIES.has(String(spell.castingAbility).toUpperCase())
      ? String(spell.castingAbility).toUpperCase()
      : defaultCastAbility;
  const fallbackCastMod = safeStats.spellMod ?? safeStats.intMod ?? 0;
  const spellCastMod = getAbilityMod(abilities, spellCastAbility, fallbackCastMod);
  const usesAlternateCastAbility = Boolean(
    abilities && spellCastAbility !== defaultCastAbility && getAbilityEntry(abilities, spellCastAbility)
  );
  const spellAttackBonusForSpell = isValidNumber(spell?.toHit)
    ? Number(spell.toHit)
    : usesAlternateCastAbility
      ? spellCastMod + (safeStats.pb ?? 2) + (safeStats.focusBonus ?? 0)
      : safeStats.spellAttackBonus;
  const baseSaveDCForSpell = isValidNumber(spell?.saveDC)
    ? Number(spell.saveDC)
    : usesAlternateCastAbility
      ? 8 + spellCastMod + (safeStats.pb ?? 2) + (safeStats.focusBonus ?? 0)
      : safeStats.spellSaveDC;
  const effectiveCritThreshold = critThreshold ?? safeStats.critThreshold ?? 20;

  if (
    spell?.builtinId === "fire_bolt" ||
    spell?.builtinId === "poison_spray" ||
    spell?.builtinId === "chromatic_orb"
  ) {
    const builtinStats =
      spellAttackBonusForSpell !== safeStats.spellAttackBonus
        ? { ...safeStats, spellAttackBonus: spellAttackBonusForSpell }
        : safeStats;
    return rollSpell({
      spellId: spell.builtinId,
      stats: builtinStats,
      characterName,
      avatarUrl,
      mode,
      bless,
      critThreshold: effectiveCritThreshold,
      slotLevel: slotLevel ?? spell.level ?? 1,
      damageType: damageTypeOverride || spell.damageType || "Thunder",
      sortOrbDice,
      huntersMarkActive,
      hexActive,
      whisperMode,
      leapNumber,
      damageBonus:
        extraDamageBonus !== undefined ? extraDamageBonus : safeStats.damageBonus,
      rng,
    });
  }

  const cleanName = sanitizeTemplateText(characterName) || "Sassette";
  const baseLevel = clampInt(spell?.level ?? 0, 0, 9, 0);
  const castLevel =
    baseLevel === 0 ? 0 : clampInt(slotLevel ?? baseLevel, baseLevel, 9, baseLevel);
  const upcastLevels = Math.max(0, castLevel - baseLevel);
  const school = sanitizeTemplateText(spell?.school || "Evocation");
  const baseSource =
    baseLevel === 0
      ? `${school} Cantrip`
      : `${formatOrdinal(baseLevel)} Level ${school}`;
  const sourceText =
    upcastLevels > 0
      ? `${baseSource} (Cast at ${formatOrdinal(castLevel)} Level)`
      : baseSource;

  const extraDmg = Math.trunc(Number(extraDamageBonus) || 0);
  const dmgType = sanitizeTemplateText(
    damageTypeOverride || spell?.damageType || "Force"
  );
  const spellName = sanitizeTemplateText(spell?.name || "Spell");
  const rows = [["Source", sourceText]];
  const cleanedRange = cleanRangeText(spell?.range || "");
  if (cleanedRange) rows.push(["Range", sanitizeTemplateText(cleanedRange)]);
  if (upcastLevels > 0) rows.push(["Cast at", `${formatOrdinal(castLevel)} Level`]);

  const spellCardAttributes = {};
  if (spell?.castingTime) spellCardAttributes["Casting Time"] = sanitizeTemplateText(spell.castingTime);
  if (spell?.duration) spellCardAttributes["Duration"] = sanitizeTemplateText(spell.duration);
  if (spell?.components) spellCardAttributes["Components"] = sanitizeTemplateText(spell.components);
  if (cleanedRange) spellCardAttributes["Range"] = sanitizeTemplateText(cleanedRange);
  const spellDescText = spell?.description ? sanitizeTemplateText(spell.description) : "";

  // 1. 2025 True Strike (spellcasting ability weapon attack + scaling Radiant cantrip dice)
  if (spell?.rollKind === "true_strike_2025") {
    const attack = rollAttack({
      mode,
      attackBonus: spellAttackBonusForSpell,
      bless,
      critThreshold: effectiveCritThreshold,
      rng,
    });
    const weaponBase = parseDiceFormula(primaryWeapon?.damageFormula || "1d8");
    const baseDieFormula =
      weaponBase.terms.length > 0
        ? weaponBase.terms.map((t) => `${t.count}d${t.sides}`).join(" + ")
        : "1d8";
    const extraD6 = Math.max(0, safeStats.cantripDice - 1);
    const modSign = spellCastMod >= 0 ? "+" : "-";
    const totalFormula =
      extraD6 > 0
        ? `${baseDieFormula} + ${extraD6}d6 ${modSign} ${Math.abs(spellCastMod)}`
        : `${baseDieFormula} ${modSign} ${Math.abs(spellCastMod)}`;

    const dmg = rollParsedDamage(totalFormula, { extraBonus: extraDmg, rng });
    const crit = attack.isCrit
      ? rollParsedDamage(totalFormula, { isCritDamage: true, rng })
      : null;

    rows.push([spellName, attack.attackRowExpr]);
    rows.push(["Radiant Damage", dmg.expr]);
    if (crit && crit.dice.length > 0) {
      rows.push(["Radiant Critical Damage", crit.expr]);
    }
    const { bonusDamageTotal, bonusCritTotal } = appendBonusDamageRows(rows, {
      isCrit: Boolean(attack.isCrit),
      huntersMarkActive,
      hexActive,
      rng,
    });
    const macro = assembleDefaultTemplate(whisperMode, cleanName, cleanName, rows);
    const foundryPayload = macroToFoundryPayload(macro, {
      characterName: cleanName,
      avatarUrl,
      title: spellName,
      source: sourceText,
      attributes: spellCardAttributes,
      description: spellDescText,
      critThreshold: effectiveCritThreshold,
      whisperMode,
    });
    return {
      macro,
      foundryPayload,
      spellTitle: spellName,
      cardTitle: cleanName,
      damageType: "Radiant",
      damageBonus: dmg.flatBonus,
      damageDice: dmg.dice,
      damageTotal: dmg.total + bonusDamageTotal,
      critDice: crit?.dice || [],
      critTotal: (crit?.total || 0) + bonusCritTotal,
      doubledFaces: [],
      isSaveOnly: false,
      isCrit: Boolean(attack.isCrit),
      attack,
      characterName: cleanName,
    };
  }

  // 2. Non-2025 DDB Blade Cantrips (Booming Blade / Green-Flame Blade)
  if (spell?.rollKind === "blade_cantrip") {
    const w = primaryWeapon || {
      name: "Rapier",
      toHit: spellCastMod + safeStats.pb,
      damageFormula: `1d8 + ${spellCastMod}`,
      damageType: "Piercing",
      abilityMod: spellCastMod,
      usesInt: true,
      usesOverrideAbility: true,
      twoHanded: false,
      proficient: true,
    };
    const baseAbilityMod = isValidNumber(w.abilityMod)
      ? Number(w.abilityMod)
      : 0;
    const intMod = getAbilityMod(abilities, "INT", safeStats.intMod ?? 0);
    const chaMod = getAbilityMod(
      abilities,
      "CHA",
      safeStats.spellAbility === "CHA" ? safeStats.spellMod ?? 0 : 0
    );
    let overrideMod = baseAbilityMod;
    if (!w.usesOverrideAbility && !w.usesInt) {
      if (bladesongActive && w.proficient !== false && !w.twoHanded && intMod > overrideMod) {
        overrideMod = intMod;
      }
      if (pactBladeActive && chaMod > overrideMod) {
        overrideMod = chaMod;
      }
      if (artificerIntActive && intMod > overrideMod) {
        overrideMod = intMod;
      }
    }
    const overrideDelta = Math.max(0, overrideMod - baseAbilityMod);
    const appliedRage = clampInt(rageBonus, 0, 10, 0);
    const toHit = Math.trunc(Number(w.toHit) || 0) + overrideDelta;
    const attack = rollAttack({
      mode,
      attackBonus: toHit,
      bless,
      critThreshold: effectiveCritThreshold,
      rng,
    });

    const weaponDmg = rollParsedDamage(w.damageFormula || "1d8", {
      extraBonus: extraDmg + overrideDelta + appliedRage,
      rng,
    });
    const weaponCrit = attack.isCrit
      ? rollParsedDamage(w.damageFormula || "1d8", { isCritDamage: true, rng })
      : null;

    const bonusD8Count = Math.max(0, safeStats.cantripDice - 1);
    const bladeType = sanitizeTemplateText(spell.bladeDamageType || "Thunder");
    const onHitBonusDmg =
      bonusD8Count > 0
        ? rollParsedDamage(`${bonusD8Count}d8`, { outlierMode: "spell", rng })
        : null;
    const onHitBonusCrit =
      attack.isCrit && bonusD8Count > 0
        ? rollParsedDamage(`${bonusD8Count}d8`, {
            isCritDamage: true,
            outlierMode: "spell",
            rng,
          })
        : null;

    const riderFormula = spell.riderAddsSpellMod
      ? bonusD8Count > 0
        ? `${bonusD8Count}d8 + ${Math.max(0, spellCastMod)}`
        : `${Math.max(1, spellCastMod)}`
      : `${safeStats.cantripDice}d8`;
    const riderDmg = rollParsedDamage(riderFormula, {
      outlierMode: "spell",
      rng,
    });

    const weaponType = sanitizeTemplateText(w.damageType || "Piercing");
    rows.push([spellName, attack.attackRowExpr]);
    rows.push([`${weaponType} Damage`, weaponDmg.expr]);
    if (weaponCrit && weaponCrit.dice.length > 0) {
      rows.push([`${weaponType} Critical Damage`, weaponCrit.expr]);
    }
    if (onHitBonusDmg) {
      rows.push([`${bladeType} Damage`, onHitBonusDmg.expr]);
      if (onHitBonusCrit && onHitBonusCrit.dice.length > 0) {
        rows.push([`${bladeType} Critical Damage`, onHitBonusCrit.expr]);
      }
    }
    rows.push([sanitizeTemplateText(spell.riderLabel || `${bladeType} Rider`), riderDmg.expr]);
    const { bonusDamageTotal, bonusCritTotal } = appendBonusDamageRows(rows, {
      isCrit: Boolean(attack.isCrit),
      huntersMarkActive,
      hexActive,
      rng,
    });

    const macro = assembleDefaultTemplate(whisperMode, cleanName, cleanName, rows);
    const foundryPayload = macroToFoundryPayload(macro, {
      characterName: cleanName,
      avatarUrl,
      title: spellName,
      source: sourceText,
      attributes: spellCardAttributes,
      description: spellDescText,
      critThreshold: effectiveCritThreshold,
      whisperMode,
    });
    return {
      macro,
      foundryPayload,
      spellTitle: `${spellName} (${w.name})`,
      cardTitle: cleanName,
      damageType: `${weaponType}/${bladeType}`,
      damageBonus: weaponDmg.flatBonus,
      damageDice: [...weaponDmg.dice, ...(onHitBonusDmg?.dice || [])],
      damageTotal: weaponDmg.total + (onHitBonusDmg?.total || 0) + bonusDamageTotal,
      critDice: [...(weaponCrit?.dice || []), ...(onHitBonusCrit?.dice || [])],
      critTotal: (weaponCrit?.total || 0) + (onHitBonusCrit?.total || 0) + bonusCritTotal,
      doubledFaces: [],
      isSaveOnly: false,
      isCrit: Boolean(attack.isCrit),
      attack,
      characterName: cleanName,
    };
  }

  // Compute scaled damage/healing formula for standard attack/save/heal spells
  const scaledFormula = spell?.damageFormula
    ? scaleDiceFormula(spell.damageFormula, {
        cantripDice: safeStats.cantripDice,
        scalesWithCantrip: Boolean(spell.scalesWithCantrip && baseLevel === 0),
        upcastLevels,
        upcastDie: spell.upcastDie || "",
        upcastFlat: spell.upcastFlat || 0,
      })
    : "";

  // 3. Spell Attack
  if (spell?.rollKind === "attack") {
    const attack = rollAttack({
      mode,
      attackBonus: spellAttackBonusForSpell,
      bless,
      critThreshold: effectiveCritThreshold,
      rng,
    });
    rows.push([spellName, attack.attackRowExpr]);

    let dmg = { expr: "", total: 0, dice: [], flatBonus: 0 };
    let crit = null;
    if (scaledFormula) {
      const modAdd = extraDmg + (spell.addSpellMod ? spellCastMod : 0);
      dmg = rollParsedDamage(scaledFormula, {
        extraBonus: modAdd,
        outlierMode: "spell",
        rng,
      });
      rows.push([`${dmgType} Damage`, dmg.expr]);
      if (attack.isCrit) {
        crit = rollParsedDamage(scaledFormula, {
          isCritDamage: true,
          outlierMode: "spell",
          rng,
        });
        if (crit.dice.length > 0) {
          rows.push([`${dmgType} Critical Damage`, crit.expr]);
        }
      }
    }

    if (spell.secondaryDamageFormula) {
      const secScaled = scaleDiceFormula(spell.secondaryDamageFormula, {
        upcastLevels,
        upcastDie: spell.upcastSecondaryDie || "",
      });
      const secType = sanitizeTemplateText(spell.secondaryDamageType || "Bonus");
      const secDmg = rollParsedDamage(secScaled, { outlierMode: "spell", rng });
      rows.push([`${secType} Damage`, secDmg.expr]);
    }

    const { bonusDamageTotal, bonusCritTotal } = appendBonusDamageRows(rows, {
      isCrit: Boolean(attack.isCrit),
      huntersMarkActive,
      hexActive,
      rng,
    });

    const macro = assembleDefaultTemplate(whisperMode, cleanName, cleanName, rows);
    const foundryPayload = macroToFoundryPayload(macro, {
      characterName: cleanName,
      avatarUrl,
      title: spellName,
      source: sourceText,
      attributes: spellCardAttributes,
      description: spellDescText,
      critThreshold: effectiveCritThreshold,
      whisperMode,
    });
    return {
      macro,
      foundryPayload,
      spellTitle:
        upcastLevels > 0 ? `${spellName} (Slot ${castLevel})` : spellName,
      cardTitle: cleanName,
      damageType: dmgType,
      damageBonus: dmg.flatBonus,
      damageDice: dmg.dice,
      damageTotal: dmg.total + bonusDamageTotal,
      critDice: crit?.dice || [],
      critTotal: (crit?.total || 0) + bonusCritTotal,
      doubledFaces: [],
      isSaveOnly: false,
      isCrit: Boolean(attack.isCrit),
      attack,
      characterName: cleanName,
    };
  }

  // 4. Saving Throw Spell / Auto-Damage / Healing / Utility Spell Card
  const cardTitle = `${spellName} (${cleanName})`;
  if (spell?.rollKind === "save") {
    const dc = baseSaveDCForSpell + (innateSorceryActive ? 1 : 0);
    const ability = sanitizeTemplateText(spell.saveAbility || "Dexterity");
    rows.push(["Save", `${ability} DC ${dc}`]);
  }

  let dmg = { expr: "", total: 0, dice: [], flatBonus: 0 };
  if (scaledFormula) {
    const modAdd = extraDmg + (spell.addSpellMod ? spellCastMod : 0);
    dmg = rollParsedDamage(scaledFormula, {
      extraBonus: modAdd,
      outlierMode: "spell",
      rng,
    });
    const rowLabel =
      spell.rollKind === "heal" ? "Healing" : `${dmgType} Damage`;
    rows.push([rowLabel, dmg.expr]);
  } else {
    // Beyond20 rollSpellCard: only Source + Description on utility spell cards
    const utilityRows = [["Source", sourceText]];
    if (spell?.description) {
      const desc = sanitizeTemplateText(spell.description).slice(0, 260);
      utilityRows.push(["Description", desc]);
    }
    const macro = assembleDefaultTemplate(whisperMode, cleanName, cardTitle, utilityRows);
    const foundryPayload = macroToFoundryPayload(macro, {
      characterName: cleanName,
      avatarUrl,
      title: spellName,
      source: sourceText,
      attributes: spellCardAttributes,
      description: spellDescText,
      open: true,
      whisperMode,
    });
    return {
      macro,
      foundryPayload,
      spellTitle:
        upcastLevels > 0 ? `${spellName} (Slot ${castLevel})` : spellName,
      cardTitle,
      damageType: "",
      damageBonus: 0,
      damageDice: [],
      damageTotal: 0,
      critDice: [],
      critTotal: 0,
      doubledFaces: [],
      isSaveOnly: false,
      isCrit: false,
      attack: null,
      stats: safeStats,
      characterName: cleanName,
    };
  }

  const macro = assembleDefaultTemplate(whisperMode, cleanName, cardTitle, rows);
  const foundryPayload = macroToFoundryPayload(macro, {
    characterName: cleanName,
    avatarUrl,
    title: spellName,
    source: sourceText,
    attributes: spellCardAttributes,
    description: spellDescText,
    whisperMode,
  });
  return {
    macro,
    foundryPayload,
    spellTitle:
      upcastLevels > 0 ? `${spellName} (Slot ${castLevel})` : spellName,
    cardTitle,
    damageType: spell?.rollKind === "heal" ? "Healing" : dmgType,
    damageBonus: dmg.flatBonus,
    damageDice: dmg.dice,
    damageTotal: dmg.total,
    critDice: [],
    critTotal: 0,
    doubledFaces: [],
    isSaveOnly: spell?.rollKind === "save",
    isCrit: false,
    attack: null,
    stats: safeStats,
    characterName: cleanName,
  };
}

/**
 * Beyond20 `&{template:default}` roll/post for Class Features, Species Traits, and Feats.
 */
export function rollSheetFeature({
  feature,
  characterName = "Sassette",
  avatarUrl = null,
  extraDamageBonus = 0,
  whisperMode = "public",
  rng = Math.random,
} = {}) {
  const cleanName = sanitizeTemplateText(characterName) || "Sassette";
  const featName = sanitizeTemplateText(feature?.name || "Feature");
  const cardTitle = `${featName} (${cleanName})`;
  const rows = [];

  if (feature?.source) {
    rows.push(["Source", sanitizeTemplateText(feature.source)]);
  }
  let rolled = null;
  if (feature?.diceFormula) {
    rolled = rollParsedDamage(feature.diceFormula, {
      extraBonus: extraDamageBonus,
      rng,
    });
    rows.push(["Roll", rolled.expr]);
  }
  if (feature?.description) {
    rows.push([
      "Description",
      sanitizeTemplateText(feature.description).slice(0, 280),
    ]);
  }

  const macro = assembleDefaultTemplate(whisperMode, cleanName, cardTitle, rows);
  const foundryPayload = macroToFoundryPayload(macro, {
    characterName: cleanName,
    avatarUrl,
    title: featName,
    source: feature?.source ? sanitizeTemplateText(feature.source) : null,
    description: feature?.description ? sanitizeTemplateText(feature.description) : "",
    open: !rolled,
    whisperMode,
  });
  return {
    macro,
    foundryPayload,
    spellTitle: featName,
    cardTitle,
    damageType: rolled ? "Roll" : "",
    damageBonus: rolled?.flatBonus || 0,
    damageDice: rolled?.dice || [],
    damageTotal: rolled?.total || 0,
    critDice: [],
    critTotal: 0,
    doubledFaces: [],
    isSaveOnly: false,
    isCrit: false,
    attack: null,
    characterName: cleanName,
  };
}

/**
 * Parses a Roll20 `&{template:default}` macro into `{ prefix, fields, suffix }`
 * using balanced bracket/brace scanning so single `{[[ ... ]]}` inside values never break parsing.
 */
export function parseDefaultTemplateMacro(rawMacro) {
  if (typeof rawMacro !== "string") return null;
  const tplToken = "&{template:default}";
  const idx = rawMacro.indexOf(tplToken);
  if (idx === -1) return null;

  const prefix = rawMacro.slice(0, idx);
  const fields = [];
  let pos = idx + tplToken.length;
  let lastEnd = pos;
  const len = rawMacro.length;

  while (pos < len) {
    const start = rawMacro.indexOf("{{", pos);
    if (start === -1) break;
    const eq = rawMacro.indexOf("=", start + 2);
    if (eq === -1) return null;
    const key = rawMacro.slice(start + 2, eq).trim();

    let cur = eq + 1;
    let sqDepth = 0;
    let cuDepth = 0;
    let foundEnd = -1;
    while (cur < len) {
      const ch = rawMacro[cur];
      if (ch === "[") sqDepth++;
      else if (ch === "]" && sqDepth > 0) sqDepth--;
      else if (ch === "{") cuDepth++;
      else if (ch === "}") {
        if (sqDepth === 0 && cuDepth === 0 && rawMacro[cur + 1] === "}") {
          foundEnd = cur;
          break;
        }
        if (cuDepth > 0) cuDepth--;
      }
      cur++;
    }
    if (foundEnd === -1) return null;

    const value = rawMacro.slice(eq + 1, foundEnd).trim();
    fields.push({ key, value });
    pos = foundEnd + 2;
    lastEnd = pos;
  }

  if (fields.length === 0) return null;
  const suffix = rawMacro.slice(lastEnd);
  return { prefix, fields, suffix };
}

function splitTopLevelPipes(str) {
  const parts = [];
  let cur = "";
  let sq = 0;
  let cu = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "[") sq++;
    else if (ch === "]" && sq > 0) sq--;
    else if (ch === "{") cu++;
    else if (ch === "}" && cu > 0) cu--;
    else if (ch === "|" && sq === 0 && cu === 0) {
      parts.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() || parts.length > 0) parts.push(cur.trim());
  return parts;
}

function parseInlineRollBox(boxStr) {
  const raw = String(boxStr || "").trim();
  if (!raw) return null;
  let innerStr = raw;
  let standout = false;
  if (innerStr.startsWith("{") && innerStr.endsWith("}")) {
    standout = true;
    innerStr = innerStr.slice(1, -1).trim();
  }
  if (!innerStr.startsWith("[[") || !innerStr.endsWith("]]")) return null;
  const body = innerStr.slice(2, -2).trim();

  const openBr = body.indexOf("[");
  if (openBr === -1) return null;
  let depth = 0;
  let closeBr = -1;
  for (let i = openBr; i < body.length; i++) {
    if (body[i] === "[") depth++;
    else if (body[i] === "]") {
      depth--;
      if (depth === 0) {
        closeBr = i;
        break;
      }
    }
  }
  if (closeBr === -1) return null;

  const formula = body.slice(openBr + 1, closeBr).trim();
  const after = body.slice(closeBr + 1);
  const eqIdx = after.indexOf("=");
  const breakdown = eqIdx !== -1 ? after.slice(eqIdx + 1).trim() : "";

  return { standout, formula, breakdown, raw };
}

function parseD20FormulaParts(formula) {
  const cleaned = String(formula || "")
    .replace(/[−–]/g, "-")
    .replace(/\s+/g, "");
  const rest = cleaned.replace(/^1?d20(?:ro<=?\d+|cs>?\d+|cf<?\d+)*/i, "");
  const extraDice = [];
  let flatBonus = 0;

  const tokenRe = /([+-])(?:(\d*)d(\d+)|(\d+))/gi;
  let match;
  while ((match = tokenRe.exec(rest)) !== null) {
    const sign = match[1] === "-" ? -1 : 1;
    if (match[3]) {
      const count = clampInt(match[2] ? parseInt(match[2], 10) : 1, 1, 20, 1);
      const sides = clampInt(parseInt(match[3], 10), 2, 100, 4);
      extraDice.push({ sign, count, sides });
    } else if (match[4]) {
      flatBonus += sign * parseInt(match[4], 10);
    }
  }

  return { flatBonus, extraDice };
}

function formatCustomD20Box(dieVal, flatBonus, rolledExtras, standout) {
  let formula = "1d20";
  let parts = `(${dieVal})`;
  let total = dieVal + flatBonus;

  if (flatBonus > 0) {
    formula += ` + ${flatBonus}`;
    parts += ` + ${flatBonus}`;
  } else if (flatBonus < 0) {
    formula += ` - ${-flatBonus}`;
    parts += ` - ${-flatBonus}`;
  }

  for (const ex of rolledExtras) {
    const op = ex.sign < 0 ? " - " : " + ";
    formula += `${op}${ex.count}d${ex.sides}`;
    parts += `${op}(${ex.dice.join(" + ")})`;
    total += ex.sign * ex.dice.reduce((s, d) => s + d, 0);
  }

  const prefix = standout ? "{" : "";
  const suffix = standout ? "}" : "";
  return {
    total,
    expr: `${prefix}[[ ${total} [${formula}] = ${parts}]]${suffix}`,
  };
}

function toBeyond20CritLabel(damageKey) {
  const key = String(damageKey || "").trim();
  const suffixMatch = key.match(/\s*\((\d+)\)$/);
  const dupSuffix = suffixMatch ? ` (${suffixMatch[1]})` : "";
  const base = suffixMatch ? key.slice(0, suffixMatch.index).trim() : key;
  if (/\bCritical Damage$/i.test(base)) return key;
  if (/\bDamage$/i.test(base)) {
    return `${base.replace(/\bDamage$/i, "Critical Damage")}${dupSuffix}`;
  }
  return `${base} Critical Damage${dupSuffix}`;
}

/**
 * Intercepts & rewrites an outgoing Beyond20 `&{template:default}` Roll20 chat macro
 * using REROLL's exact dice rules:
 * - Attacks: Best of 2 d20 (`rollD20`), single-die display, kept `{box}` first, active Crit mode
 *   support (automatically generating or stripping `<Type> Critical Damage` rows).
 * - Saves, Checks, Skills & Initiative: Best of 3 d20 (`rollCheckD20`), single-die display,
 *   Crit mode support, and updated `[[total &{tracker}]]` on Initiative.
 * - Damage & Healing: Uncapped Best of 3 per nominal die (`rollParsedDamage`), Chromatic Orb
 *   100% guaranteed doubles, and recalculated Beyond20 `Totals` rows.
 */
export function transformBeyond20Macro(
  rawMacro,
  {
    mode = "normal",
    critThreshold = 20,
    sortOrbDice = false,
    guidance = false,
    rng = Math.random,
  } = {}
) {
  if (typeof rawMacro !== "string" || !rawMacro.includes("[[")) {
    return { macro: rawMacro, transformed: false };
  }

  if (
    !rawMacro.includes("&{template:default}") &&
    /&\{template:(?:atkdmg|simple|dmg|atk)\}/i.test(rawMacro)
  ) {
    return transformBeyond20OglMacro(rawMacro, {
      mode,
      critThreshold,
      sortOrbDice,
      guidance,
      rng,
    });
  }

  if (
    !rawMacro.includes("&{template:default}") ||
    !/\[\[\s*-?\d+/.test(rawMacro)
  ) {
    return { macro: rawMacro, transformed: false };
  }

  const parsed = parseDefaultTemplateMacro(rawMacro);
  if (!parsed) return { macro: rawMacro, transformed: false };

  let hadTotals = false;
  const workingFields = [];
  for (const f of parsed.fields) {
    if (f.key === "Totals" || /^Total\s+/i.test(f.key)) {
      hadTotals = true;
      continue;
    }
    workingFields.push(f);
  }

  const nameField = workingFields.find((f) => f.key.toLowerCase() === "name");
  const nameVal = nameField?.value || "";
  const d20Idx = workingFields.findIndex((f) =>
    /\[\[\s*-?\d+(?:\s*\+\s*1d0cs>[01]cf>[01])?\s*\[1?d20\b/i.test(f.value)
  );

  const isCheckLikeKey =
    /\b(?:Save|Saving Throw|Initiative|Acrobatics|Animal Handling|Arcana|Athletics|Deception|History|Insight|Intimidation|Investigation|Medicine|Nature|Perception|Performance|Persuasion|Religion|Sleight of Hand|Stealth|Survival|Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\b|\([+-]\s*\d+\)\s*$/i;
  const hasAttackContext = workingFields.some(
    (f, i) =>
      i !== d20Idx &&
      f.key.toLowerCase() !== "name" &&
      /\b(?:Damage|Healing|Source|Range|Roll Damages|Save|Sneak Attack|Hex|Hunter's Mark)\b/i.test(
        f.key
      )
  );

  const cardKind =
    d20Idx !== -1
      ? !hasAttackContext && isCheckLikeKey.test(workingFields[d20Idx].key)
        ? "check"
        : "attack"
      : "damage_or_card";

  let didTransform = false;
  let isCrit = false;
  let winningTotal = null;

  // 1. Re-roll d20 row (attacks = Best of 2, saves/checks/skills/initiative = Best of 3)
  if (d20Idx !== -1) {
    const d20Field = workingFields[d20Idx];
    const origBoxes = splitTopLevelPipes(d20Field.value)
      .map(parseInlineRollBox)
      .filter(Boolean);

    if (origBoxes.length > 0 && /^1?d20\b/i.test(origBoxes[0].formula)) {
      const { flatBonus, extraDice } = parseD20FormulaParts(origBoxes[0].formula);
      const d20Roller = cardKind === "check" ? rollCheckD20 : rollD20;
      const thresh =
        cardKind === "attack" ? clampInt(critThreshold, 18, 20, 20) : 20;

      let effectiveMode = mode && mode !== "normal" ? mode : "normal";
      if (effectiveMode === "normal") {
        if (origBoxes.length >= 3) {
          effectiveMode = "elven";
        } else if (origBoxes.length === 2) {
          if (origBoxes[0].standout && origBoxes[1].standout) {
            effectiveMode = "roll_twice";
          } else {
            const d0 = parseInt((origBoxes[0].breakdown.match(/\((\d+)\)/) || [])[1] || "10", 10);
            const d1 = parseInt((origBoxes[1].breakdown.match(/\((\d+)\)/) || [])[1] || "10", 10);
            const keptDie = origBoxes[0].standout ? d0 : d1;
            const droppedDie = origBoxes[0].standout ? d1 : d0;
            effectiveMode = keptDie < droppedDie ? "disadvantage" : "advantage";
          }
        } else {
          effectiveMode = "normal";
        }
      }

      const isAbilityCheckCard =
        cardKind === "check" &&
        !/\b(?:save|saving throw)\b/i.test(d20Field.key);
      const effectiveExtraDice = [...extraDice];
      if (
        guidance &&
        isAbilityCheckCard &&
        !effectiveExtraDice.some((d) => d.sign > 0 && d.count === 1 && d.sides === 4)
      ) {
        effectiveExtraDice.push({ sign: 1, count: 1, sides: 4 });
      }

      const rolledExtras = effectiveExtraDice.map((ex) => ({
        ...ex,
        dice: Array.from({ length: ex.count }, () => rollDamageDie(ex.sides, rng)),
      }));

      let rawEntries = [];
      switch (effectiveMode) {
        case "roll_twice": {
          rawEntries = [
            { die: d20Roller(rng), discarded: false },
            { die: d20Roller(rng), discarded: false },
          ];
          break;
        }
        case "advantage": {
          const pair = [d20Roller(rng), d20Roller(rng)].sort((a, b) => b - a);
          rawEntries = [
            { die: pair[0], discarded: false },
            { die: pair[1], discarded: true },
          ];
          break;
        }
        case "elven":
        case "elven2": {
          const dice = [d20Roller(rng), d20Roller(rng), d20Roller(rng)].sort(
            (a, b) => b - a
          );
          rawEntries = dice.map((d, i) => ({ die: d, discarded: i !== 0 }));
          break;
        }
        case "disadvantage": {
          const pair = [d20Roller(rng), d20Roller(rng)].sort((a, b) => a - b);
          rawEntries = [
            { die: pair[0], discarded: false },
            { die: pair[1], discarded: true },
          ];
          break;
        }
        case "crit1": {
          rawEntries = [{ die: 20, discarded: false }];
          break;
        }
        case "crit2": {
          const other = Math.min(thresh - 1, d20Roller(rng));
          rawEntries = [
            { die: 20, discarded: false },
            { die: other, discarded: true },
          ];
          break;
        }
        case "crit_twice": {
          const other = Math.min(thresh - 1, d20Roller(rng));
          rawEntries = [
            { die: 20, discarded: false },
            { die: other, discarded: false },
          ];
          break;
        }
        default: {
          rawEntries = [{ die: d20Roller(rng), discarded: false }];
        }
      }

      const formattedBoxes = rawEntries.map((r) => {
        const box = formatCustomD20Box(r.die, flatBonus, rolledExtras, !r.discarded);
        return { ...r, total: box.total, expr: box.expr };
      });
      const activeBoxes = formattedBoxes.filter((b) => !b.discarded);
      const winningBox =
        effectiveMode === "disadvantage"
          ? activeBoxes.reduce((min, b) => (b.die < min.die ? b : min), activeBoxes[0])
          : activeBoxes.reduce((max, b) => (b.die > max.die ? b : max), activeBoxes[0]);
      winningTotal = winningBox.total;
      isCrit = cardKind === "attack" && activeBoxes.some((b) => b.die >= thresh);
      workingFields[d20Idx] = {
        key: d20Field.key,
        value: formattedBoxes.map((b) => b.expr).join(" | "),
      };
      didTransform = true;
    }
  }

function replaceEmbeddedInlineRolls(text, { outlierMode = "none", rng = Math.random } = {}) {
  if (typeof text !== "string" || !text.includes("[[")) {
    return { text, changed: false };
  }
  let out = "";
  let pos = 0;
  let changed = false;
  const len = text.length;

  while (pos < len) {
    const start = text.indexOf("[[", pos);
    if (start === -1) {
      out += text.slice(pos);
      break;
    }
    out += text.slice(pos, start);

    // Find matching `]]` respecting nested `[...]` formula brackets
    let cur = start + 2;
    let sqDepth = 0;
    let end = -1;
    while (cur < len) {
      if (text[cur] === "[") {
        sqDepth++;
      } else if (text[cur] === "]") {
        if (sqDepth === 0 && text[cur + 1] === "]") {
          end = cur + 2;
          break;
        }
        if (sqDepth > 0) sqDepth--;
      }
      cur++;
    }
    if (end === -1) {
      out += text.slice(start);
      break;
    }

    const token = text.slice(start, end);
    const parsedBox = parseInlineRollBox(token);
    if (parsedBox && !/^1?d20\b/i.test(parsedBox.formula)) {
      const parsedFormula = parseDiceFormula(parsedBox.formula);
      if (parsedFormula.terms.length > 0) {
        const rolled = rollParsedDamage(parsedBox.formula, {
          outlierMode,
          rng,
        });
        out += rolled.expr;
        changed = true;
        pos = end;
        continue;
      }
    }

    out += token;
    pos = end;
  }

  return { text: out, changed };
}

  // 2. Re-roll non-crit damage/healing rows, reconcile critical damage rows, and rebuild Totals
  const isChromaticOrb =
    /chromatic orb/i.test(nameVal) ||
    workingFields.some((f) => /chromatic orb/i.test(f.key));
  const isSpellCard =
    isChromaticOrb ||
    workingFields.some(
      (f) =>
        f.key.toLowerCase() === "source" &&
        /\b(?:cantrip|[1-9](?:st|nd|rd|th)\s+level)\b/i.test(f.value)
    );
  const cardOutlierMode = isChromaticOrb
    ? "chromatic_orb"
    : isSpellCard
      ? "spell"
      : "none";

  const headerAndMetaFields = [];
  const nonCritDamageFields = [];
  const incomingCritFields = [];
  const damageEntries = [];
  const seenOtherDamages = {};
  let sawFirstDamage = false;

  for (let i = 0; i < workingFields.length; i++) {
    const f = workingFields[i];
    if (i === d20Idx || f.key.toLowerCase() === "name") {
      headerAndMetaFields.push(f);
      continue;
    }

    const box = parseInlineRollBox(f.value);
    const isCritRow = /\bCritical\b/i.test(f.key);
    const isHealingRow = /\b(?:Healing|Temp HP)\b/i.test(f.key);
    const isDamageRow =
      !isCritRow &&
      Boolean(box) &&
      (isHealingRow ||
        /\b(?:Damage|Sneak Attack|Hex|Hunter's Mark|Rage|Smite|Rider|Roll)\b/i.test(f.key));

    if (isCritRow && box) {
      incomingCritFields.push({ field: f, box });
      continue;
    }

    if (isDamageRow && box) {
      const parsedFormula = parseDiceFormula(box.formula);
      let newExpr = f.value;
      let newTotal = 0;
      if (parsedFormula.terms.length > 0) {
        const useOrbDoubles =
          isChromaticOrb &&
          !isHealingRow &&
          parsedFormula.terms[0].sides === 8 &&
          parsedFormula.terms[0].count >= 3;
        const rolled = rollParsedDamage(box.formula, {
          guaranteedDoubles: useOrbDoubles,
          outlierMode: useOrbDoubles ? "chromatic_orb" : cardOutlierMode,
          sortDice: useOrbDoubles && Boolean(sortOrbDice),
          rng,
        });
        newExpr = rolled.expr;
        newTotal = rolled.total;
        didTransform = true;
      } else {
        const mTotal = f.value.match(/\[\[\s*(-?\d+)/);
        newTotal = mTotal ? parseInt(mTotal[1], 10) : parsedFormula.flatBonus;
      }

      let kind = "additional";
      if (isHealingRow) {
        kind = "healing";
      } else if (/\(2-Hand\)/i.test(f.key)) {
        kind = "versatile";
      } else if (!sawFirstDamage || /\(1-Hand\)/i.test(f.key)) {
        kind = "regular";
        sawFirstDamage = true;
      } else {
        const isParen =
          f.key.includes("(") &&
          f.key.includes(")") &&
          !/\(\d+\)$/.test(f.key) &&
          !/\((?:1-Hand|2-Hand|Full HP|Missing HP)\)/i.test(f.key);
        if (isParen) {
          const baseType = f.key.split("(")[0].trim().toLowerCase();
          if (seenOtherDamages[baseType]) {
            kind = "conditional";
          }
          seenOtherDamages[baseType] = true;
        }
      }

      nonCritDamageFields.push({
        key: f.key,
        value: newExpr,
        formula: box.formula,
        hasDice: parsedFormula.terms.length > 0,
        kind,
        isHealing: isHealingRow,
      });
      damageEntries.push({
        label: f.key,
        total: newTotal,
        kind,
        isCrit: false,
        isHealing: isHealingRow,
      });
      continue;
    }

    // Other non-damage field: re-roll standalone OR embedded inline dice rolls inside prose/attack descriptions
    if (box) {
      const parsedFormula = parseDiceFormula(box.formula);
      if (parsedFormula.terms.length > 0) {
        const rolled = rollParsedDamage(box.formula, {
          outlierMode: cardOutlierMode,
          rng,
        });
        headerAndMetaFields.push({ key: f.key, value: rolled.expr });
        didTransform = true;
        continue;
      }
    } else if (f.value.includes("[[")) {
      const embedded = replaceEmbeddedInlineRolls(f.value, {
        outlierMode: cardOutlierMode,
        rng,
      });
      if (embedded.changed) {
        headerAndMetaFields.push({ key: f.key, value: embedded.text });
        didTransform = true;
        continue;
      }
    }
    headerAndMetaFields.push(f);
  }

  // Reconcile Critical Damage rows
  const finalCritFields = [];
  if (cardKind === "attack") {
    if (isCrit) {
      if (incomingCritFields.length > 0) {
        let sawFirstCrit = false;
        for (const { field, box } of incomingCritFields) {
          const parsedFormula = parseDiceFormula(box.formula);
          if (parsedFormula.terms.length > 0) {
            const rolled = rollParsedDamage(box.formula, {
              isCritDamage: true,
              outlierMode: cardOutlierMode,
              rng,
            });
            let kind = "additional";
            if (/\(2-Hand\)/i.test(field.key)) kind = "versatile";
            else if (!sawFirstCrit || /\(1-Hand\)/i.test(field.key)) {
              kind = "regular";
              sawFirstCrit = true;
            }
            finalCritFields.push({ key: field.key, value: rolled.expr });
            damageEntries.push({
              label: field.key,
              total: rolled.total,
              kind,
              isCrit: true,
              isHealing: false,
            });
            didTransform = true;
          }
        }
      } else {
        for (const dmg of nonCritDamageFields) {
          if (dmg.isHealing || dmg.kind === "conditional" || !dmg.hasDice) continue;
          const rolled = rollParsedDamage(dmg.formula, {
            isCritDamage: true,
            outlierMode: cardOutlierMode,
            rng,
          });
          if (rolled.dice.length > 0) {
            const critKey = toBeyond20CritLabel(dmg.key);
            finalCritFields.push({ key: critKey, value: rolled.expr });
            damageEntries.push({
              label: critKey,
              total: rolled.total,
              kind: dmg.kind,
              isCrit: true,
              isHealing: false,
            });
            didTransform = true;
          }
        }
      }
    } else if (incomingCritFields.length > 0) {
      // Dropped stale critical damage rows because transformed attack is not a crit
      didTransform = true;
    }
  } else if (incomingCritFields.length > 0) {
    // Damage-only crit card without d20 row: re-roll its crit rows
    let sawFirstCrit = false;
    for (const { field, box } of incomingCritFields) {
      const parsedFormula = parseDiceFormula(box.formula);
      if (parsedFormula.terms.length > 0) {
        const rolled = rollParsedDamage(box.formula, {
          isCritDamage: true,
          outlierMode: cardOutlierMode,
          rng,
        });
        let kind = "additional";
        if (/\(2-Hand\)/i.test(field.key)) kind = "versatile";
        else if (!sawFirstCrit || /\(1-Hand\)/i.test(field.key)) {
          kind = "regular";
          sawFirstCrit = true;
        }
        finalCritFields.push({ key: field.key, value: rolled.expr });
        damageEntries.push({
          label: field.key,
          total: rolled.total,
          kind,
          isCrit: true,
          isHealing: false,
        });
        didTransform = true;
      }
    }
  }

  if (!didTransform) {
    return { macro: rawMacro, transformed: false, isCrit, cardKind };
  }

  const totalsRows = buildBeyond20TotalsRows(damageEntries, {
    hasAttack: cardKind === "attack",
    forceTotals: hadTotals,
  });

  const outRows = [
    ...headerAndMetaFields.map((f) => [f.key, f.value]),
    ...nonCritDamageFields.map((f) => [f.key, f.value]),
    ...finalCritFields.map((f) => [f.key, f.value]),
    ...totalsRows,
  ];

  let outSuffix = parsed.suffix;
  if (winningTotal !== null && /&\{tracker\}/i.test(outSuffix)) {
    outSuffix = outSuffix.replace(
      /\[\[\s*-?\d+\s*&\{tracker\}\s*\]\]/i,
      `[[${winningTotal} &{tracker}]]`
    );
  }

  const parts = [`${parsed.prefix}&{template:default}`];
  const usedKeys = new Set();
  for (const [k, v] of outRows) {
    const baseKey = sanitizeTemplateText(k);
    let finalKey = baseKey;
    if (usedKeys.has(finalKey)) {
      let n = 2;
      while (usedKeys.has(`${baseKey} (${n})`)) n++;
      finalKey = `${baseKey} (${n})`;
    }
    usedKeys.add(finalKey);
    parts.push(`{{${finalKey}=${v}}}`);
  }
  const macro = `${parts.join(" ")}${outSuffix}`.replace(/[\r\n]+/g, " ").trim();

  return {
    macro,
    transformed: true,
    isCrit,
    cardKind,
    winningTotal,
  };
}


// ============================================================================
// Foundry VTT Beyond20 Roll Data, HTML Card Renderer & Live Interceptor
// ============================================================================

export const DAMAGE_FLAGS = {
  MESSAGE: 0,
  REGULAR: 1,
  VERSATILE: 2,
  ADDITIONAL: 4,
  HEALING: 8,
  CRITICAL: 0x10,
  CONDITIONAL: 0x20,
};

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(text) {
  return escapeHtml(text);
}

function injectBeyond20InlineRolls(description, customIconUrl = "") {
  const escaped = escapeHtml(description || "").replace(/\r?\n/g, "</br>");
  const diceRe = /(^|[^\w])(\d+d(?:[2-9]|\d{2,})(?:\s*[+-]\s*(?:\d+d\d+|\d+))*)(?=$|[^\w])/gi;
  return escaped.replace(diceRe, (_full, lead, expr) => {
    const cleanExpr = String(expr).replace(/\s+/g, " ").trim();
    const imgTag = customIconUrl
      ? `<img class="ct-beyond20-custom-icon" src="${escapeAttr(customIconUrl)}" style="margin-right: 3px; margin-left: 3px; border: 0px;" />`
      : "";
    return (
      `${lead}<span class="ct-beyond20-custom-roll">` +
      `<strong>${cleanExpr}</strong>${imgTag}` +
      `<span class="beyond20-roll-formula" style="display: none;">${cleanExpr}</span>` +
      `</span>`
    );
  });
}

/**
 * Builds a Foundry VTT V10–V14 `Roll.fromData(...)`-compatible roll object from
 * a Beyond20/REROLL formula, breakdown, and total, along with Beyond20 crit/fail
 * highlighting metadata (`_rerollMeta`).
 */
export function buildFoundryRollData(
  formula,
  breakdown,
  total,
  { discarded = false, criticalFaces = null, criticalLimit = null } = {}
) {
  const rawFormula = String(formula ?? "").replace(/[−–]/g, "-").trim();
  const groupMatches = Array.from(String(breakdown ?? "").matchAll(/\(([^)]+)\)/g));
  const parsedGroups = groupMatches.map((m) =>
    Array.from(m[1].matchAll(/\d+/g))
      .map((n) => parseInt(n[0], 10))
      .filter((n) => Number.isFinite(n))
  );

  const tokenRe = /([+-]?)\s*(?:(\d*)d(\d+)|(\d+))/gi;
  const terms = [];
  const diceGroups = [];
  let groupCursor = 0;
  let isCritHit = false;
  let isCritFail = false;
  let computedTotal = 0;

  let match;
  while ((match = tokenRe.exec(rawFormula)) !== null) {
    if (!match[0]) break;
    const sign = match[1] === "-" ? -1 : 1;
    const op = sign < 0 ? "-" : "+";
    if (terms.length > 0 || sign < 0) {
      terms.push({
        class: "OperatorTerm",
        evaluated: true,
        _evaluated: true,
        expression: op,
        operator: op,
        options: {},
      });
    }

    if (match[3]) {
      const count = clampInt(match[2] ? parseInt(match[2], 10) : 1, 1, 100, 1);
      const sides = clampInt(parseInt(match[3], 10), 2, 1000, 6);
      let facesArr = parsedGroups[groupCursor++] || [];
      if (facesArr.length < count) {
        const fallbackFace = Math.max(1, Math.min(sides, Math.abs(Math.trunc(Number(total) || 1))));
        facesArr = [
          ...facesArr,
          ...Array.from({ length: count - facesArr.length }, () => fallbackFace),
        ];
      } else if (facesArr.length > count) {
        facesArr = facesArr.slice(0, count);
      }

      const groupTotal = facesArr.reduce((s, r) => s + r, 0);
      computedTotal += sign * groupTotal;

      terms.push({
        class: "Die",
        evaluated: true,
        _evaluated: true,
        expression: `${count}d${sides}`,
        options: {},
        number: count,
        faces: sides,
        modifiers: [],
        results: facesArr.map((r) => ({ active: true, result: r })),
      });

      diceGroups.push({
        formula: `${count}d${sides}`,
        faces: sides,
        total: groupTotal,
        rolls: facesArr,
      });

      if (criticalFaces === null || criticalFaces === sides) {
        const lim = criticalLimit !== null ? criticalLimit : sides;
        for (const r of facesArr) {
          if (r >= lim) isCritHit = true;
          if (r <= 1) isCritFail = true;
        }
      }
    } else if (match[4]) {
      const numVal = parseInt(match[4], 10);
      computedTotal += sign * numVal;
      terms.push({
        class: "NumericTerm",
        evaluated: true,
        _evaluated: true,
        expression: numVal,
        number: numVal,
        options: {},
      });
    }
  }

  if (terms.length === 0) {
    const safeNum = Math.trunc(Number(total) || 0);
    if (safeNum < 0) {
      terms.push({
        class: "OperatorTerm",
        evaluated: true,
        _evaluated: true,
        expression: "-",
        operator: "-",
        options: {},
      });
    }
    terms.push({
      class: "NumericTerm",
      evaluated: true,
      _evaluated: true,
      expression: Math.abs(safeNum),
      number: Math.abs(safeNum),
      options: {},
    });
    computedTotal = safeNum;
  }

  // Assemble clean formula string without "+ -"
  let cleanFormula = "";
  for (let i = 0; i < terms.length; i++) {
    const t = terms[i];
    if (t.class === "OperatorTerm") {
      cleanFormula += i === 0 ? `${t.operator}` : ` ${t.operator} `;
    } else {
      cleanFormula += String(t.expression);
    }
  }

  const finalTotal = Number.isFinite(Number(total)) ? Number(total) : computedTotal;

  return {
    class: "Roll",
    options: {},
    dice: [],
    formula: cleanFormula,
    terms,
    total: finalTotal,
    evaluated: true,
    _evaluated: true,
    _rerollMeta: {
      discarded: Boolean(discarded),
      isCritHit,
      isCritFail,
      diceGroups,
    },
  };
}

/**
 * Pure fallback HTML renderer matching Foundry VTT's `Roll.TOOLTIP_TEMPLATE`
 * (expanded with `style="display: block;"` just like Beyond20's `FVTTRoll.getTooltip()`).
 */
export function renderFoundryTooltipHtml(rollData) {
  const groups = rollData?._rerollMeta?.diceGroups || [];
  if (groups.length === 0) {
    return `<div class="dice-tooltip" style="display: block;"></div>`;
  }
  const parts = groups
    .map((g) => {
      const dieItems = g.rolls
        .map((r) => {
          const stateCls = r >= g.faces ? " max" : r <= 1 ? " min" : "";
          return `<li class="roll die d${g.faces}${stateCls}">${r}</li>`;
        })
        .join("");
      return (
        `<section class="tooltip-part">` +
        `<div class="dice">` +
        `<header class="part-header flexrow">` +
        `<span class="part-formula">${escapeHtml(g.formula)}</span>` +
        `<span class="part-total">${g.total}</span>` +
        `</header>` +
        `<ol class="dice-rolls">${dieItems}</ol>` +
        `</div>` +
        `</section>`
      );
    })
    .join("");
  return `<div class="dice-tooltip" style="display: block;">${parts}</div>`;
}

/**
 * Renders Beyond20's exact `rollToDetails` span for Foundry VTT chat cards.
 */
export function renderBeyond20FoundryRollSpan(
  rollData,
  { tooltipHtml = null, isTotal = false } = {}
) {
  const meta = rollData?._rerollMeta || {};
  const detailState =
    meta.isCritHit && meta.isCritFail
      ? "crit-fail"
      : meta.isCritHit
        ? "crit"
        : meta.isCritFail
          ? "fail"
          : "normal";
  let cls = `beyond20-roll-value beyond20-roll-detail-${detailState}`;
  if (meta.discarded) cls += " beyond20-roll-detail-discarded";
  if (isTotal) cls += " beyond20-roll-total dice-total";
  const totalVal = Number.isInteger(rollData.total)
    ? rollData.total
    : Number(rollData.total || 0).toFixed(2);
  const tHtml = tooltipHtml !== null ? tooltipHtml : renderFoundryTooltipHtml(rollData);
  return (
    `<span class='beyond20-tooltip'>` +
    `<span class='${cls}'>${totalVal}</span>` +
    `<span class='dice-roll beyond20-tooltip-content'>` +
    `<div class='dice-formula beyond20-roll-formula'>${escapeHtml(rollData.formula)}</div>` +
    `${tHtml}` +
    `</span>` +
    `</span>`
  );
}

function buildFoundryTotalRolls(
  damageRolls = [],
  { hasAttack = true, forceTotals = false } = {}
) {
  const nonCrit = damageRolls.filter(
    (d) =>
      d.rollData &&
      (d.flags & DAMAGE_FLAGS.CRITICAL) === 0 &&
      (d.flags & DAMAGE_FLAGS.HEALING) === 0
  );
  const crit = damageRolls.filter(
    (d) =>
      d.rollData &&
      (d.flags & DAMAGE_FLAGS.CRITICAL) !== 0 &&
      (d.flags & DAMAGE_FLAGS.HEALING) === 0
  );
  const has2H = nonCrit.some((d) => (d.flags & DAMAGE_FLAGS.VERSATILE) !== 0);

  const regularNonCrit = nonCrit.filter((d) => (d.flags & DAMAGE_FLAGS.REGULAR) !== 0);
  const versatileNonCrit = nonCrit.filter((d) => (d.flags & DAMAGE_FLAGS.VERSATILE) !== 0);
  const additionalNonCrit = nonCrit.filter((d) => (d.flags & DAMAGE_FLAGS.ADDITIONAL) !== 0);
  const conditionalNonCrit = nonCrit.filter((d) => (d.flags & DAMAGE_FLAGS.CONDITIONAL) !== 0);

  if (!forceTotals) {
    if (
      has2H &&
      additionalNonCrit.length === 0 &&
      conditionalNonCrit.length === 0 &&
      crit.length === 0
    ) {
      return [];
    }
    if (nonCrit.length <= 1 && crit.length <= 1) {
      return [];
    }
  }

  const makeTotal = (key, vals) => {
    const nums = vals.map((n) => Math.max(0, Math.trunc(Number(n) || 0)));
    const sum = nums.reduce((s, n) => s + n, 0);
    const expr = nums.join(" + ");
    let classes = "beyond20-total-damage";
    if (key.includes("Critical")) classes += " beyond20-critical-damage";
    if (key.includes("Combined")) classes += " beyond20-combined-damage";
    if (key === "Conditional") classes += " beyond20-conditional-total";
    let label = key;
    if (key === "Combined 1 Handed") label = "Total 1 Handed Combined";
    else if (key === "Combined 2 Handed") label = "Total 2 Handed Combined";
    return {
      key,
      label,
      classes,
      rollData: buildFoundryRollData(expr, expr, sum),
    };
  };

  const out = [];
  const condVals = conditionalNonCrit.map((d) => d.rollData.total);

  if (has2H) {
    const h1 = [...regularNonCrit, ...additionalNonCrit].map((d) => d.rollData.total);
    const h2 = [...versatileNonCrit, ...additionalNonCrit].map((d) => d.rollData.total);
    if (condVals.length > 0 && crit.length === 0) {
      out.push(makeTotal("Conditional", condVals));
    }
    if (h1.length > 0) out.push(makeTotal("1-Handed Damage", h1));
    if (h2.length > 0) out.push(makeTotal("2-Handed Damage", h2));

    if (crit.length > 0) {
      const h1Crit = crit
        .filter((d) => (d.flags & (DAMAGE_FLAGS.REGULAR | DAMAGE_FLAGS.ADDITIONAL)) !== 0)
        .map((d) => d.rollData.total);
      const h2Crit = crit
        .filter((d) => (d.flags & (DAMAGE_FLAGS.VERSATILE | DAMAGE_FLAGS.ADDITIONAL)) !== 0)
        .map((d) => d.rollData.total);
      if (h1Crit.length > 0) out.push(makeTotal("Critical 1-Handed Damage", h1Crit));
      if (h2Crit.length > 0) out.push(makeTotal("Critical 2-Handed Damage", h2Crit));
      if (condVals.length > 0) out.push(makeTotal("Conditional", condVals));
      if (hasAttack && h1.length > 0 && h1Crit.length > 0) {
        out.push(makeTotal("Combined 1 Handed", [...h1, ...h1Crit, ...condVals]));
      }
      if (hasAttack && h2.length > 0 && h2Crit.length > 0) {
        out.push(makeTotal("Combined 2 Handed", [...h2, ...h2Crit, ...condVals]));
      }
    }
  } else {
    const reg = [...regularNonCrit, ...additionalNonCrit].map((d) => d.rollData.total);
    if (condVals.length > 0 && crit.length === 0) {
      out.push(makeTotal("Conditional", condVals));
    }
    if (reg.length > 0) out.push(makeTotal("Damage", reg));

    if (crit.length > 0) {
      const regCrit = crit
        .filter((d) => (d.flags & (DAMAGE_FLAGS.REGULAR | DAMAGE_FLAGS.ADDITIONAL)) !== 0)
        .map((d) => d.rollData.total);
      if (regCrit.length > 0) out.push(makeTotal("Critical Damage", regCrit));
      if (condVals.length > 0) out.push(makeTotal("Conditional", condVals));
      if (hasAttack && reg.length > 0 && regCrit.length > 0) {
        out.push(makeTotal("Combined", [...reg, ...regCrit]));
      }
    }
  }

  return out;
}

/**
 * Renders Beyond20's exact `.beyond20-message` HTML card for Foundry VTT chat.
 */
export function renderBeyond20FoundryCardHtml(
  payload,
  { tooltipMap = null, customIconUrl = "" } = {}
) {
  const p = payload || {};
  const title = String(p.title || p.characterName || "Roll");
  let html = '<div class="beyond20-message"><div class="beyond20-header">';

  if (p.avatarUrl) {
    html += `<img class="beyond20-character-avatar" src="${escapeAttr(p.avatarUrl)}" title="${escapeAttr(title)}" width="37" height="37">`;
  }

  const attrEntries = Object.entries(p.attributes || {}).filter(
    ([, v]) => v !== null && v !== undefined && String(v).trim() !== ""
  );
  const hasDesc = Boolean(p.description && String(p.description).trim());

  if (hasDesc) {
    html += `<details${p.open ? " open" : ""}><summary><a>${escapeHtml(title)}</a></summary>`;
    if (p.source || attrEntries.length > 0) {
      html += "<table>";
      if (p.source) {
        html += `<tr><td colspan="2"><i>${escapeHtml(p.source)}</i></td></tr>`;
      }
      for (const [k, v] of attrEntries) {
        html += `<tr><td><b>${escapeHtml(k)}</b></td><td>${escapeHtml(v)}</td></tr>`;
      }
      html += "</table>";
    }
    html += `<div class='beyond20-description'>${injectBeyond20InlineRolls(p.description, customIconUrl)}</div></details>`;
  } else {
    html += `<span class='beyond20-title'>${escapeHtml(title)}</span>`;
  }
  html += "</div>";

  for (const [infoKey, infoVal] of p.rollInfo || []) {
    if (infoVal === null || infoVal === undefined || String(infoVal).trim() === "") continue;
    html += `<div class='beyond20-roll-result'><b>${escapeHtml(infoKey)}: </b><span>${escapeHtml(infoVal)}</span></div>`;
  }

  const attackRolls = Array.isArray(p.attackRolls) ? p.attackRolls : [];
  const damageRolls = Array.isArray(p.damageRolls) ? p.damageRolls : [];
  const totalRolls = Array.isArray(p.totalRolls) ? p.totalRolls : [];

  if (attackRolls.length > 0) {
    const isTotal = attackRolls.length === 1 && damageRolls.length === 0;
    const cells = attackRolls
      .map((r) => {
        const tHtml = tooltipMap && tooltipMap.has(r) ? tooltipMap.get(r) : null;
        return `<div class="beyond20-roll-cell">${renderBeyond20FoundryRollSpan(r, {
          tooltipHtml: tHtml,
          isTotal,
        })}</div>`;
      })
      .join("");
    html += `<div class='beyond20-roll-result beyond20-roll-cells'>${cells}</div>`;
  }

  const hasTotals = totalRolls.length > 0;
  for (const dmg of damageRolls) {
    const flags = Number(dmg.flags) || 0;
    const isTotal = !hasTotals && (flags & DAMAGE_FLAGS.CRITICAL) === 0;
    let dmgClasses = "beyond20-roll-result beyond20-roll-damage";
    if (flags & DAMAGE_FLAGS.CRITICAL) dmgClasses += " beyond20-critical-damage";
    if (flags & DAMAGE_FLAGS.HEALING) dmgClasses += " beyond20-healing";
    if (flags & DAMAGE_FLAGS.CONDITIONAL) dmgClasses += " beyond20-conditional-damage";

    const rawLabel = String(dmg.label || "Damage").trim();
    const capLabel = rawLabel ? rawLabel[0].toUpperCase() + rawLabel.slice(1) : "Damage";
    let rollHtml = "";
    if (dmg.rollData) {
      const tHtml = tooltipMap && tooltipMap.has(dmg.rollData) ? tooltipMap.get(dmg.rollData) : null;
      rollHtml = renderBeyond20FoundryRollSpan(dmg.rollData, {
        tooltipHtml: tHtml,
        isTotal,
      });
    } else {
      rollHtml = `<span>${escapeHtml(dmg.textValue || "")}</span>`;
    }
    html += `<div class='${dmgClasses}'><b>${escapeHtml(capLabel)}: </b>${rollHtml}</div>`;
  }

  if (hasTotals) {
    html += "<div class='beyond20-roll-result'><b><hr/></b></div>";
    for (let i = 0; i < totalRolls.length; i++) {
      const tot = totalRolls[i];
      const tHtml =
        tooltipMap && tooltipMap.has(tot.rollData) ? tooltipMap.get(tot.rollData) : null;
      const rollHtml = renderBeyond20FoundryRollSpan(tot.rollData, {
        tooltipHtml: tHtml,
        isTotal: i === 0,
      });
      html += `<div class='${tot.classes || "beyond20-total-damage"}'><b>${escapeHtml(tot.label)}: </b>${rollHtml}</div>`;
    }
  }

  html += "</div>";
  return html;
}

/**
 * Converts any REROLL or Beyond20 `&{template:default}` macro plus optional metadata
 * into a structured Foundry VTT payload matching Beyond20's Foundry renderer.
 */
export function macroToFoundryPayload(rawMacro, meta = {}) {
  const parsed = parseDefaultTemplateMacro(rawMacro);
  if (!parsed) {
    return {
      characterName: sanitizeTemplateText(meta.characterName || "Sassette") || "Sassette",
      avatarUrl: meta.avatarUrl || null,
      whisperMode: meta.whisperMode || "public",
      title: sanitizeTemplateText(meta.title || "Roll"),
      source: meta.source || null,
      attributes: meta.attributes || {},
      description: meta.description || String(rawMacro || ""),
      open: Boolean(meta.open),
      rollInfo: [],
      attackRolls: [],
      damageRolls: [],
      totalRolls: [],
      playSound: false,
      isInitiative: false,
      includeTracker: false,
      initiativeTotal: null,
    };
  }

  let whisperMode = meta.whisperMode || "public";
  if (!meta.whisperMode) {
    if (/^\/w\s+gm\b/i.test(parsed.prefix.trim())) whisperMode = "gm";
    else if (/^\/w\s+/i.test(parsed.prefix.trim())) whisperMode = "self";
  }

  const nameField = parsed.fields.find((f) => f.key.toLowerCase() === "name");
  const nameVal = nameField?.value || "";
  const characterName =
    sanitizeTemplateText(meta.characterName || "") ||
    (nameVal.match(/\(([^)]+)\)\s*$/)?.[1] || nameVal || "Sassette");

  const d20Idx = parsed.fields.findIndex((f) =>
    /\[\[\s*-?\d+(?:\s*\+\s*1d0cs>[01]cf>[01])?\s*\[1?d20\b/i.test(f.value)
  );
  const d20Field = d20Idx !== -1 ? parsed.fields[d20Idx] : null;
  const critLimit = clampInt(meta.critThreshold ?? 20, 18, 20, 20);

  const attackRolls = [];
  let winningTotal = null;
  if (d20Field) {
    const boxes = splitTopLevelPipes(d20Field.value)
      .map(parseInlineRollBox)
      .filter(Boolean);
    const anyStandout = boxes.some((b) => b.standout);
    for (const box of boxes) {
      const mTotal = box.raw.match(/\[\[\s*(-?\d+)/);
      const total = mTotal ? parseInt(mTotal[1], 10) : 0;
      const discarded = boxes.length > 1 && anyStandout ? !box.standout : false;
      const rData = buildFoundryRollData(box.formula, box.breakdown, total, {
        discarded,
        criticalFaces: 20,
        criticalLimit: critLimit,
      });
      attackRolls.push(rData);
    }
    const active = attackRolls.filter((r) => !r._rerollMeta.discarded);
    if (active.length > 0) {
      winningTotal = active[0].total;
    } else if (attackRolls.length > 0) {
      winningTotal = attackRolls[0].total;
    }
  }

  let title = meta.title ? sanitizeTemplateText(meta.title) : "";
  if (!title) {
    if (d20Field) {
      title = d20Field.key;
    } else if (nameVal) {
      const escapedChar = characterName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      title = nameVal.replace(new RegExp(`\\s*\\(${escapedChar}\\)\\s*$`, "i"), "").trim() || nameVal;
    } else {
      title = characterName;
    }
  }

  let source = meta.source || null;
  let description = meta.description || "";
  const rollInfo = [];
  const damageRolls = [];
  let sawFirstDamage = false;
  let hadTotals = false;
  const seenOtherDamages = {};

  for (let i = 0; i < parsed.fields.length; i++) {
    const f = parsed.fields[i];
    const lk = f.key.toLowerCase();
    if (lk === "name" || i === d20Idx) continue;
    if (lk === "totals" || /^total\s+/i.test(f.key)) {
      hadTotals = true;
      continue;
    }
    if (lk === "source") {
      if (!source) source = f.value;
      continue;
    }
    if (lk === "description") {
      if (!description) description = f.value;
      continue;
    }
    if (["range", "cast at", "save", "effects", "mastery", "components", "materials"].includes(lk)) {
      rollInfo.push([f.key, f.value]);
      continue;
    }

    const box = parseInlineRollBox(f.value);
    if (box) {
      const mTotal = box.raw.match(/\[\[\s*(-?\d+)/);
      const total = mTotal ? parseInt(mTotal[1], 10) : 0;
      const isCritRow = /\bCritical\b/i.test(f.key);
      const isHealingRow = /\b(?:Healing|Temp HP)\b/i.test(f.key);

      let flags = DAMAGE_FLAGS.ADDITIONAL;
      if (isHealingRow) {
        flags = DAMAGE_FLAGS.HEALING;
      } else if (/\(2-Hand\)/i.test(f.key)) {
        flags = DAMAGE_FLAGS.VERSATILE;
      } else if (/\(1-Hand\)/i.test(f.key) || (!isCritRow && !sawFirstDamage)) {
        flags = DAMAGE_FLAGS.REGULAR;
        if (!isCritRow) sawFirstDamage = true;
      } else if (isCritRow && !damageRolls.some((d) => (d.flags & DAMAGE_FLAGS.CRITICAL) !== 0)) {
        flags = DAMAGE_FLAGS.REGULAR;
      } else {
        const isParen =
          f.key.includes("(") &&
          f.key.includes(")") &&
          !/\(\d+\)$/.test(f.key) &&
          !/\((?:1-Hand|2-Hand|Full HP|Missing HP)\)/i.test(f.key);
        if (isParen && !isCritRow) {
          const baseType = f.key.split("(")[0].trim().toLowerCase();
          if (seenOtherDamages[baseType]) {
            flags = DAMAGE_FLAGS.CONDITIONAL;
          }
          seenOtherDamages[baseType] = true;
        }
      }
      if (isCritRow) flags |= DAMAGE_FLAGS.CRITICAL;

      damageRolls.push({
        label: f.key,
        rollData: buildFoundryRollData(box.formula, box.breakdown, total),
        flags,
      });
    } else if (f.value) {
      rollInfo.push([f.key, f.value]);
    }
  }

  if (meta.mastery && !rollInfo.some(([k]) => k.toLowerCase() === "mastery")) {
    rollInfo.push(["Mastery", sanitizeTemplateText(meta.mastery)]);
  }

  const totalRolls = buildFoundryTotalRolls(damageRolls, {
    hasAttack: attackRolls.length > 0,
    forceTotals: hadTotals,
  });

  const hasTrackerSuffix = /&\{tracker\}/i.test(parsed.suffix || "");
  const isInitiative = /^Initiative\b/i.test(title) || hasTrackerSuffix;
  const includeTracker = Boolean(hasTrackerSuffix || (isInitiative && meta.includeTracker));

  return {
    characterName,
    avatarUrl: meta.avatarUrl || null,
    whisperMode,
    title,
    source,
    attributes: meta.attributes || {},
    description,
    open: Boolean(meta.open),
    rollInfo,
    attackRolls,
    damageRolls,
    totalRolls,
    playSound: attackRolls.length > 0 || damageRolls.length > 0,
    isInitiative,
    includeTracker,
    initiativeTotal: isInitiative ? winningTotal : null,
  };
}

function mapBeyond20AdvantageToMode(b20Adv) {
  const n = Number(b20Adv);
  if (n === 1) return "roll_twice";
  if (n === 3) return "advantage";
  if (n === 4 || n === 7) return "disadvantage";
  if (n === 5 || n === 6) return "elven";
  return "normal";
}

function rollCustomD20Entries({
  mode = "normal",
  bonus = 0,
  extraDiceSpecs = [],
  critThreshold = 20,
  d20Roller = rollD20,
  rng = Math.random,
} = {}) {
  const thresh = clampInt(critThreshold, 18, 20, 20);
  const rolledExtras = extraDiceSpecs.map((ex) => ({
    ...ex,
    dice: Array.from({ length: ex.count }, () => rollDamageDie(ex.sides, rng)),
  }));

  let rawEntries = [];
  switch (mode) {
    case "roll_twice":
      rawEntries = [
        { die: d20Roller(rng), discarded: false },
        { die: d20Roller(rng), discarded: false },
      ];
      break;
    case "advantage": {
      const pair = [d20Roller(rng), d20Roller(rng)].sort((a, b) => b - a);
      rawEntries = [
        { die: pair[0], discarded: false },
        { die: pair[1], discarded: true },
      ];
      break;
    }
    case "elven":
    case "elven2": {
      const dice = [d20Roller(rng), d20Roller(rng), d20Roller(rng)].sort((a, b) => b - a);
      rawEntries = dice.map((d, idx) => ({ die: d, discarded: idx !== 0 }));
      break;
    }
    case "disadvantage": {
      const pair = [d20Roller(rng), d20Roller(rng)].sort((a, b) => a - b);
      rawEntries = [
        { die: pair[0], discarded: false },
        { die: pair[1], discarded: true },
      ];
      break;
    }
    case "crit1":
      rawEntries = [{ die: 20, discarded: false }];
      break;
    case "crit2": {
      const other = Math.min(thresh - 1, d20Roller(rng));
      rawEntries = [
        { die: 20, discarded: false },
        { die: other, discarded: true },
      ];
      break;
    }
    case "crit_twice": {
      const other = Math.min(thresh - 1, d20Roller(rng));
      rawEntries = [
        { die: 20, discarded: false },
        { die: other, discarded: false },
      ];
      break;
    }
    default:
      rawEntries = [{ die: d20Roller(rng), discarded: false }];
  }

  const rollDatas = rawEntries.map((entry) => {
    let formula = "1d20";
    let breakdown = `(${entry.die})`;
    let total = entry.die + bonus;
    if (bonus > 0) {
      formula += ` + ${bonus}`;
      breakdown += ` + ${bonus}`;
    } else if (bonus < 0) {
      formula += ` - ${-bonus}`;
      breakdown += ` - ${-bonus}`;
    }
    for (const ex of rolledExtras) {
      const op = ex.sign < 0 ? " - " : " + ";
      formula += `${op}${ex.count}d${ex.sides}`;
      breakdown += `${op}(${ex.dice.join(" + ")})`;
      total += ex.sign * ex.dice.reduce((s, d) => s + d, 0);
    }
    return buildFoundryRollData(formula, breakdown, total, {
      discarded: entry.discarded,
      criticalFaces: 20,
      criticalLimit: thresh,
    });
  });

  const active = rollDatas.filter((r) => !r._rerollMeta.discarded);
  const winningRoll =
    mode === "disadvantage"
      ? active.reduce((min, r) => (r.total < min.total ? r : min), active[0])
      : active.reduce((max, r) => (r.total > max.total ? r : max), active[0]);
  const isCrit = active.some((r) => r._rerollMeta.isCritHit);

  return { rollDatas, winningTotal: winningRoll?.total ?? null, isCrit };
}

/**
 * Intercepts & transforms a live Beyond20 Foundry VTT roll request (`Beyond20_Roll`
 * or `Beyond20_RenderedRoll.request`) using REROLL's exact dice rules and returns
 * `{ handled: true, payload }` (or `{ handled: false }` for non-roll requests).
 */
export function transformBeyond20FvttRequest(
  b20Req,
  {
    mode = "normal",
    critThreshold = 20,
    sortOrbDice = false,
    guidance = false,
    includeTracker = true,
    rng = Math.random,
  } = {}
) {
  if (!b20Req || typeof b20Req !== "object") return { handled: false };
  const reqType = String(b20Req.type || "").toLowerCase();
  if (
    !reqType ||
    reqType === "avatar" ||
    reqType === "chat-message" ||
    reqType === "roll-table"
  ) {
    return { handled: false };
  }
  if (
    (reqType === "trait" || reqType === "item" || reqType === "spell-card") &&
    !b20Req.damages?.length &&
    b20Req["to-hit"] === undefined
  ) {
    return { handled: false };
  }

  const charObj = b20Req.character || {};
  const characterName = sanitizeTemplateText(charObj.name || "Character") || "Character";
  const avatarUrl = charObj.avatar || null;
  const whisperMode = Number(b20Req.whisper) === 1 ? "gm" : "public";
  const effectiveMode =
    mode && mode !== "normal" ? mode : mapBeyond20AdvantageToMode(b20Req.advantage);

  const customDiceRaw =
    charObj.type === "Character" ||
    (charObj.type === "Creature" && charObj.creatureType === "Wild Shape")
      ? String(charObj.settings?.["custom-roll-dice"] || "").trim()
      : "";
  const parseExtraStr = (str) => {
    const cleaned = String(str || "").replace(/[−–]/g, "-").trim();
    if (!cleaned) return { flat: 0, dice: [] };
    const signed = /^[+-]/.test(cleaned) ? cleaned : `+ ${cleaned}`;
    const parsed = parseD20FormulaParts(`1d20 ${signed}`);
    return { flat: parsed.flatBonus, dice: parsed.extraDice };
  };

  // 1. D20 Checks, Skills, Initiative, Saving Throws, Death Saves
  if (["skill", "ability", "initiative", "saving-throw", "death-save"].includes(reqType)) {
    const isAbilityCheck = ["skill", "ability", "initiative"].includes(reqType);
    const modRaw =
      reqType === "initiative"
        ? b20Req.initiative
        : reqType === "death-save"
          ? b20Req.modifier || "0"
          : b20Req.modifier || "+0";
    const modParsed = parseExtraStr(String(modRaw ?? "0"));
    const customParsed = parseExtraStr(customDiceRaw);
    const bonus = modParsed.flat + customParsed.flat;
    const extraDice = [...modParsed.dice, ...customParsed.dice];

    if (
      guidance &&
      isAbilityCheck &&
      !extraDice.some((d) => d.sign > 0 && d.count === 1 && d.sides === 4)
    ) {
      extraDice.push({ sign: 1, count: 1, sides: 4 });
    }

    const { rollDatas, winningTotal } = rollCustomD20Entries({
      mode: effectiveMode,
      bonus,
      extraDiceSpecs: extraDice,
      critThreshold: 20,
      d20Roller: rollCheckD20,
      rng,
    });

    let title = "";
    if (reqType === "skill") title = `${b20Req.skill || b20Req.name || "Skill"} (${modRaw})`;
    else if (reqType === "ability") title = `${b20Req.name || "Ability"} (${modRaw})`;
    else if (reqType === "saving-throw") title = `${b20Req.name || "Save"} Save (${modRaw})`;
    else if (reqType === "initiative") title = `Initiative (${modRaw})`;
    else title = "Death Saving Throw";

    const rollInfo = [];
    if (Array.isArray(b20Req.effects) && b20Req.effects.length > 0) {
      rollInfo.push(["Effects", b20Req.effects.join(", ")]);
    }

    const isInit = reqType === "initiative";
    return {
      handled: true,
      payload: {
        characterName,
        avatarUrl,
        whisperMode,
        title,
        source: null,
        attributes: {},
        description: "",
        open: false,
        rollInfo,
        attackRolls: rollDatas,
        damageRolls: [],
        totalRolls: [],
        playSound: true,
        isInitiative: isInit,
        includeTracker: Boolean(isInit && includeTracker),
        initiativeTotal: isInit ? winningTotal : null,
      },
    };
  }

  // 2. Attacks & Spell Attacks (including Save/Healing Spells)
  if (reqType === "attack" || reqType === "spell-attack") {
    const isSpell = reqType === "spell-attack";
    const name = String(b20Req.name || "Attack");
    const isChromaticOrb = /chromatic orb/i.test(name);
    const cardOutlierMode = isChromaticOrb ? "chromatic_orb" : isSpell ? "spell" : "none";
    const effCritLimit = Math.min(
      clampInt(b20Req["critical-limit"] ?? 20, 18, 20, 20),
      clampInt(critThreshold, 18, 20, 20)
    );

    let attackRolls = [];
    let isCrit = false;
    if (b20Req.rollAttack !== false && b20Req["to-hit"] !== undefined && b20Req["to-hit"] !== null) {
      const hitParsed = parseExtraStr(String(b20Req["to-hit"]));
      const customParsed = parseExtraStr(customDiceRaw);
      const rolledAtk = rollCustomD20Entries({
        mode: effectiveMode,
        bonus: hitParsed.flat + customParsed.flat,
        extraDiceSpecs: [...hitParsed.dice, ...customParsed.dice],
        critThreshold: effCritLimit,
        d20Roller: rollD20,
        rng,
      });
      attackRolls = rolledAtk.rollDatas;
      isCrit = rolledAtk.isCrit;
    } else {
      isCrit = Boolean(b20Req.rollCritical);
    }

    const damageRolls = [];
    const damages = Array.isArray(b20Req.damages) ? b20Req.damages : [];
    const damageTypes = Array.isArray(b20Req["damage-types"]) ? b20Req["damage-types"] : [];
    const critDamages = Array.isArray(b20Req["critical-damages"])
      ? b20Req["critical-damages"]
      : [];
    const critDamageTypes = Array.isArray(b20Req["critical-damage-types"])
      ? b20Req["critical-damage-types"]
      : [];

    if (b20Req.rollDamage !== false && damages.length > 0) {
      const seenOther = {};
      const bladeCounts = {};
      for (const dt of damageTypes) {
        const s = String(dt || "");
        if (s.includes("(Booming Blade)") || s.includes("(Green-Flame Blade)")) {
          const base = s.replace(/\s*\((?:Booming|Green-Flame) Blade\)/g, "");
          bladeCounts[base] = (bladeCounts[base] || 0) + 1;
        }
      }
      const bladePos = {};
      const conditionalIndices = new Set();

      for (let i = 0; i < damages.length; i++) {
        const rawFormula = String(damages[i] || "").trim();
        if (!rawFormula) continue;
        const dmgType = String(damageTypes[i] || "Damage");
        let flags = DAMAGE_FLAGS.REGULAR;
        if (
          [
            "Healing",
            "Temp HP",
            "Alchemical Savant Healing",
            "Enhanced Bond Healing",
            "Spiritual Focus Healing",
          ].includes(dmgType) ||
          /\b(?:Healing|Temp HP)\b/i.test(dmgType)
        ) {
          flags = DAMAGE_FLAGS.HEALING;
        } else if (i === 0) {
          flags = DAMAGE_FLAGS.REGULAR;
        } else if (i === 1 && b20Req.is_versatile) {
          flags = DAMAGE_FLAGS.VERSATILE;
        } else {
          flags = DAMAGE_FLAGS.ADDITIONAL;
        }

        if (dmgType.includes("(Booming Blade)") || dmgType.includes("(Green-Flame Blade)")) {
          const base = dmgType.replace(/\s*\((?:Booming|Green-Flame) Blade\)/g, "");
          bladePos[base] = (bladePos[base] || 0) + 1;
          if (bladePos[base] >= bladeCounts[base]) flags = DAMAGE_FLAGS.CONDITIONAL;
        } else if (dmgType.includes("(") && dmgType.includes(")")) {
          const base = dmgType.split("(")[0].trim();
          const isHand = dmgType.includes("(1-Hand)") || dmgType.includes("(2-Hand)");
          const isHp = dmgType.includes("(Full HP)") || dmgType.includes("(Missing HP)");
          if (!isHand && !isHp) {
            if (seenOther[base]) flags = DAMAGE_FLAGS.CONDITIONAL;
            seenOther[base] = true;
          }
        } else if (name.toLowerCase().includes("booming blade") && dmgType === "Thunder") {
          flags = DAMAGE_FLAGS.CONDITIONAL;
        } else if (name.toLowerCase().includes("green flame blade") && dmgType === "Fire") {
          flags = DAMAGE_FLAGS.CONDITIONAL;
        }

        if (flags & DAMAGE_FLAGS.CONDITIONAL) conditionalIndices.add(i);

        const parsedF = parseDiceFormula(rawFormula);
        const useOrbDoubles =
          isChromaticOrb &&
          (flags & DAMAGE_FLAGS.HEALING) === 0 &&
          parsedF.terms.length > 0 &&
          parsedF.terms[0].sides === 8 &&
          parsedF.terms[0].count >= 3;
        const rolled = rollParsedDamage(rawFormula, {
          guaranteedDoubles: useOrbDoubles,
          outlierMode: useOrbDoubles ? "chromatic_orb" : cardOutlierMode,
          sortDice: useOrbDoubles && Boolean(sortOrbDice),
          rng,
        });
        const box = parseInlineRollBox(rolled.expr);
        const rollData = buildFoundryRollData(
          box ? box.formula : rolled.formula,
          box ? box.breakdown : "",
          rolled.total
        );
        const suffix = (flags & DAMAGE_FLAGS.HEALING) === 0 && !/\bDamage$/i.test(dmgType) ? " Damage" : "";
        damageRolls.push({
          label: `${dmgType}${suffix}`,
          rollData,
          flags,
        });
      }

      if (isCrit) {
        const srcCritFormulas = critDamages.length > 0 ? critDamages : damages;
        const srcCritTypes = critDamageTypes.length > 0 ? critDamageTypes : damageTypes;
        for (let i = 0; i < srcCritFormulas.length; i++) {
          if (conditionalIndices.has(i)) continue;
          const rawFormula = String(srcCritFormulas[i] || "").trim();
          if (!rawFormula) continue;
          const parsedF = parseDiceFormula(rawFormula);
          if (parsedF.terms.length === 0) continue;
          const dmgType = String(srcCritTypes[i] || damageTypes[i] || "Damage");
          if (/\b(?:Healing|Temp HP)\b/i.test(dmgType)) continue;
          let flags = DAMAGE_FLAGS.REGULAR;
          if (i === 0) flags = DAMAGE_FLAGS.REGULAR;
          else if (i === 1 && b20Req.is_versatile) flags = DAMAGE_FLAGS.VERSATILE;
          else flags = DAMAGE_FLAGS.ADDITIONAL;

          const rolled = rollParsedDamage(rawFormula, {
            isCritDamage: true,
            outlierMode: cardOutlierMode,
            sortDice: isChromaticOrb && Boolean(sortOrbDice),
            rng,
          });
          if (rolled.dice.length === 0) continue;
          const box = parseInlineRollBox(rolled.expr);
          const rollData = buildFoundryRollData(
            box ? box.formula : rolled.formula,
            box ? box.breakdown : "",
            rolled.total
          );
          const critLabel = /\bCritical Damage$/i.test(dmgType)
            ? dmgType
            : /\bDamage$/i.test(dmgType)
              ? dmgType.replace(/\bDamage$/i, "Critical Damage")
              : `${dmgType} Critical Damage`;
          damageRolls.push({
            label: critLabel,
            rollData,
            flags: flags | DAMAGE_FLAGS.CRITICAL,
          });
        }
      }
    }

    let source = null;
    const attributes = {};
    const rollInfo = [];

    if (isSpell) {
      source = b20Req["level-school"] || null;
      if (source && b20Req["cast-at"]) {
        source = `${source} (Cast at ${b20Req["cast-at"]} Level)`;
      }
      if (b20Req["casting-time"]) attributes["Casting Time"] = b20Req["casting-time"];
      if (b20Req.duration) attributes["Duration"] = b20Req.duration;
      if (b20Req.components) attributes["Components"] = b20Req.components;
      if (b20Req.range) {
        attributes["Range"] = b20Req.range;
        rollInfo.push(["Range", b20Req.range]);
      }
      if (b20Req.aoe) {
        attributes["Area of Effect"] = b20Req.aoe;
        rollInfo.push(["Area of Effect", b20Req.aoe]);
      }
      if (b20Req["aoe-shape"]) {
        attributes["AoE Shape"] = b20Req["aoe-shape"];
        rollInfo.push(["AoE Shape", b20Req["aoe-shape"]]);
      }
      if (b20Req.ritual) attributes["Ritual"] = "Can be cast as a ritual";
      if (b20Req.concentration) attributes["Concentration"] = "Requires Concentration";
      if (b20Req["cast-at"]) rollInfo.push(["Cast at", `${b20Req["cast-at"]} Level`]);
    } else if (b20Req.range) {
      attributes["Range"] = b20Req.range;
      if (b20Req.aoe) attributes["Area of Effect"] = b20Req.aoe;
      if (b20Req["aoe-shape"]) attributes["AoE Shape"] = b20Req["aoe-shape"];
    }

    if (Array.isArray(b20Req.effects) && b20Req.effects.length > 0) {
      rollInfo.push(["Effects", b20Req.effects.join(", ")]);
    }
    if (b20Req.mastery) rollInfo.push(["Mastery", b20Req.mastery]);
    if (b20Req["save-dc"] !== undefined && b20Req["save-dc"] !== null) {
      rollInfo.push(["Save", `${b20Req["save-ability"] || "Save"} DC ${b20Req["save-dc"]}`]);
    }
    if (b20Req["cunning-strike-effects"]) {
      rollInfo.push(["Cunning Strike Effects", b20Req["cunning-strike-effects"]]);
    }

    const totalRolls = buildFoundryTotalRolls(damageRolls, {
      hasAttack: attackRolls.length > 0,
    });

    return {
      handled: true,
      payload: {
        characterName,
        avatarUrl,
        whisperMode,
        title: name,
        source,
        attributes,
        description: String(b20Req.description || ""),
        open: false,
        rollInfo,
        attackRolls,
        damageRolls,
        totalRolls,
        playSound: attackRolls.length > 0 || damageRolls.length > 0,
        isInitiative: false,
        includeTracker: false,
        initiativeTotal: null,
      },
    };
  }

  // 3. Hit Dice / Custom Dice Rolls
  const rawFormula = String(
    b20Req["hit-dice"] || b20Req.roll || b20Req.modifier || ""
  ).trim();
  if (!rawFormula) return { handled: false };
  const rolled = rollParsedDamage(rawFormula, { rng });
  const box = parseInlineRollBox(rolled.expr);
  const rollData = buildFoundryRollData(
    box ? box.formula : rolled.formula,
    box ? box.breakdown : "",
    rolled.total
  );
  const title =
    reqType === "hit-dice"
      ? `Hit Dice${b20Req.multiclass && b20Req.class ? ` (${b20Req.class})` : ""}`
      : `${b20Req.name || reqType} (${rawFormula})`;

  return {
    handled: true,
    payload: {
      characterName,
      avatarUrl,
      whisperMode,
      title,
      source: null,
      attributes: {},
      description: "",
      open: false,
      rollInfo: [],
      attackRolls: [rollData],
      damageRolls: [],
      totalRolls: [],
      playSound: true,
      isInitiative: false,
      includeTracker: false,
      initiativeTotal: null,
    },
  };
}


// ============================================================================
// Beyond20 Roll20 OGL Template Interceptor (&{template:atkdmg/simple/dmg/atk})
// ============================================================================

function parseNamedRoll20Template(line) {
  if (typeof line !== "string") return null;
  const tplMatch = line.match(/&\{template:(atkdmg|simple|dmg|atk)\}/i);
  if (!tplMatch) return null;
  const idx = tplMatch.index;
  const tplToken = tplMatch[0];
  const templateName = tplMatch[1].toLowerCase();
  const prefix = line.slice(0, idx);
  const fields = [];
  let pos = idx + tplToken.length;
  let lastEnd = pos;
  const len = line.length;

  while (pos < len) {
    const start = line.indexOf("{{", pos);
    if (start === -1) break;
    const eq = line.indexOf("=", start + 2);
    if (eq === -1) return null;
    const key = line.slice(start + 2, eq).trim();

    let cur = eq + 1;
    let sqDepth = 0;
    let cuDepth = 0;
    let foundEnd = -1;
    while (cur < len) {
      const ch = line[cur];
      if (ch === "[") sqDepth++;
      else if (ch === "]" && sqDepth > 0) sqDepth--;
      else if (ch === "{") cuDepth++;
      else if (ch === "}") {
        if (sqDepth === 0 && cuDepth === 0 && line[cur + 1] === "}") {
          foundEnd = cur;
          break;
        }
        if (cuDepth > 0) cuDepth--;
      }
      cur++;
    }
    if (foundEnd === -1) return null;

    const value = line.slice(eq + 1, foundEnd).trim();
    fields.push({ key, value });
    pos = foundEnd + 2;
    lastEnd = pos;
  }

  if (fields.length === 0) return null;
  const suffix = line.slice(lastEnd);
  return { prefix, tplToken, templateName, fields, suffix };
}

function extractOglD20Formula(rawVal) {
  const str = String(rawVal || "").trim();
  const parsedBox = parseInlineRollBox(str);
  if (parsedBox && /^1?d20\b/i.test(parsedBox.formula)) {
    return { formula: parsedBox.formula, hasTracker: /&\{tracker\}/i.test(str) };
  }
  const innerMatch = str.match(/\[\[([\s\S]+?)\]\]/);
  if (!innerMatch) return null;
  const inner = innerMatch[1];
  const hasTracker = /&\{tracker\}/i.test(inner);
  const cleaned = inner
    .replace(/&\{tracker\}/gi, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/cs>?\d+|cf<?\d+|ro<=?\d+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!/^1?d20\b/i.test(cleaned)) return null;
  return { formula: cleaned, hasTracker };
}

function extractOglDamageFormula(rawVal) {
  const str = String(rawVal || "").trim();
  const parsedBox = parseInlineRollBox(str);
  if (parsedBox) return parsedBox.formula;
  const innerMatch = str.match(/\[\[([\s\S]+?)\]\]/);
  if (!innerMatch) return null;
  const cleaned = innerMatch[1]
    .replace(/\[[^\]]*\]/g, "")
    .replace(/cs>?\d+|cf<?\d+|ro<=?\d+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

function formatOglD20RollBox(dieVal, flatBonus, rolledExtras, { critThreshold = 20, includeTracker = false } = {}) {
  let formula = "1d20";
  let parts = `(${dieVal})`;
  let total = dieVal + flatBonus;

  if (flatBonus > 0) {
    formula += ` + ${flatBonus}`;
    parts += ` + ${flatBonus}`;
  } else if (flatBonus < 0) {
    formula += ` - ${-flatBonus}`;
    parts += ` - ${-flatBonus}`;
  }

  for (const ex of rolledExtras) {
    const op = ex.sign < 0 ? " - " : " + ";
    formula += `${op}${ex.count}d${ex.sides}`;
    parts += `${op}(${ex.dice.join(" + ")})`;
    total += ex.sign * ex.dice.reduce((s, d) => s + d, 0);
  }

  let critfail = "";
  if (dieVal >= critThreshold) {
    critfail = " + 1d0cs>0cf>1";
  } else if (dieVal <= 1) {
    critfail = " + 1d0cs>1cf>0";
  }
  const trackerStr = includeTracker ? " &{tracker}" : "";
  return {
    total,
    expr: `[[ ${total}${critfail} [${formula}] = ${parts}${trackerStr}]]`,
  };
}

/**
 * Transforms Beyond20 OGL Roll20 template macros (`&{template:atkdmg}`,
 * `&{template:simple}`, `&{template:dmg}`, `&{template:atk}`) on campaigns
 * where `#isOGL === "1"`, applying REROLL's exact dice rules, Crit modes,
 * Chromatic Orb doubles + outliers, spell outliers, and Guidance (+1d4).
 */
export function transformBeyond20OglMacro(
  rawMacro,
  {
    mode = "normal",
    critThreshold = 20,
    sortOrbDice = false,
    guidance = false,
    rng = Math.random,
  } = {}
) {
  if (typeof rawMacro !== "string" || !/&\{template:(?:atkdmg|simple|dmg|atk)\}/i.test(rawMacro)) {
    return { macro: rawMacro, transformed: false };
  }

  const lines = rawMacro.split(/\r?\n/);
  let anyTransformed = false;
  let lastIsCrit = false;
  let lastWinningTotal = null;
  let lastCardKind = "damage_or_card";

  const outLines = lines.map((line) => {
    const parsed = parseNamedRoll20Template(line);
    if (!parsed) return line;

    const getVal = (k) =>
      parsed.fields.find((f) => f.key.toLowerCase() === k.toLowerCase())?.value || "";
    const hasKey = (k) =>
      parsed.fields.some((f) => f.key.toLowerCase() === k.toLowerCase());

    const rawRname = getVal("rname");
    const rname = rawRname.replace(/^\[([^\]]+)\]\([^)]*\)$/, "$1").trim();
    const isChromaticOrb = /chromatic orb/i.test(rname);
    const isSpell =
      isChromaticOrb ||
      hasKey("spelllevel") ||
      hasKey("hldmg") ||
      hasKey("innate") ||
      /\b(?:fire bolt|poison spray|finger of death|fireball|eldritch blast|scorching ray|guiding bolt|inflict wounds|ray of frost|chill touch|shocking grasp|toll the dead|sacred flame|mind sliver|magic missile|burning hands|lightning bolt|disintegrate|blight|cone of cold|chain lightning|ice knife|witch bolt|shatter|thunderwave|moonbeam|spirit guardians|spiritual weapon|vampiric touch|call lightning|synaptic static|psychic lance|starry wisp|sorcerous burst)\b/i.test(
        rname
      );
    const cardOutlierMode = isChromaticOrb ? "chromatic_orb" : isSpell ? "spell" : "none";

    const isAttackBlock =
      parsed.templateName === "atkdmg" ||
      parsed.templateName === "atk" ||
      getVal("attack") === "1" ||
      getVal("dmg1flag") === "1";
    const isSaveTitle = /\b(?:save|saving throw)\b/i.test(rname);
    const isAbilityCheckBlock = !isAttackBlock && parsed.templateName === "simple" && !isSaveTitle;

    let didChange = false;
    let isCrit = false;
    let winningTotal = null;

    const working = parsed.fields.map((f) => ({ ...f }));
    const setOrPush = (key, value) => {
      const idx = working.findIndex((f) => f.key.toLowerCase() === key.toLowerCase());
      if (idx !== -1) working[idx].value = value;
      else working.push({ key, value });
    };
    const removeKeys = (keys) => {
      const lower = new Set(keys.map((k) => k.toLowerCase()));
      for (let i = working.length - 1; i >= 0; i--) {
        if (lower.has(working[i].key.toLowerCase())) working.splice(i, 1);
      }
    };

    // 1. Re-roll d20 row (r1 / r2)
    if (hasKey("r1")) {
      const r1Info = extractOglD20Formula(getVal("r1"));
      if (r1Info) {
        const { flatBonus, extraDice } = parseD20FormulaParts(r1Info.formula);
        const d20Roller = isAttackBlock ? rollD20 : rollCheckD20;
        const thresh = isAttackBlock ? clampInt(critThreshold, 18, 20, 20) : 20;

        let effectiveMode = mode && mode !== "normal" ? mode : "normal";
        if (effectiveMode === "normal") {
          if (hasKey("advantage")) effectiveMode = "advantage";
          else if (hasKey("disadvantage")) effectiveMode = "disadvantage";
          else if (hasKey("always") && (hasKey("r3") || /\|/.test(getVal("r2")))) effectiveMode = "elven";
          else if (hasKey("always") || hasKey("r2")) effectiveMode = "roll_twice";
        }

        const effectiveExtraDice = [...extraDice];
        let addedGuidance = false;
        if (
          guidance &&
          isAbilityCheckBlock &&
          !effectiveExtraDice.some((d) => d.sign > 0 && d.count === 1 && d.sides === 4)
        ) {
          effectiveExtraDice.push({ sign: 1, count: 1, sides: 4 });
          addedGuidance = true;
        }
        const rolledExtras = effectiveExtraDice.map((ex) => ({
          ...ex,
          dice: Array.from({ length: ex.count }, () => rollDamageDie(ex.sides, rng)),
        }));

        let dice = [];
        let modeFlag = "normal";
        switch (effectiveMode) {
          case "advantage":
            dice = [d20Roller(rng), d20Roller(rng)].sort((a, b) => b - a);
            modeFlag = "advantage";
            break;
          case "elven":
          case "elven2": {
            dice = [d20Roller(rng), d20Roller(rng), d20Roller(rng)].sort((a, b) => b - a);
            modeFlag = "always";
            break;
          }
          case "disadvantage":
            dice = [d20Roller(rng), d20Roller(rng)].sort((a, b) => a - b);
            modeFlag = "disadvantage";
            break;
          case "roll_twice":
            dice = [d20Roller(rng), d20Roller(rng)];
            modeFlag = "always";
            break;
          case "crit1":
            dice = [20];
            modeFlag = "normal";
            break;
          case "crit2":
            dice = [20, Math.min(thresh - 1, d20Roller(rng))];
            modeFlag = "advantage";
            break;
          case "crit_twice":
            dice = [20, Math.min(thresh - 1, d20Roller(rng))];
            modeFlag = "always";
            break;
          default:
            dice = [d20Roller(rng)];
            modeFlag = "normal";
        }

        const b1 = formatOglD20RollBox(dice[0], flatBonus, rolledExtras, {
          critThreshold: thresh,
          includeTracker: r1Info.hasTracker,
        });
        removeKeys(["normal", "advantage", "disadvantage", "always", "r2", "r3"]);
        setOrPush(modeFlag, "1");
        setOrPush("r1", b1.expr);
        if (dice.length > 1) {
          const restBoxes = dice.slice(1).map((d) =>
            formatOglD20RollBox(d, flatBonus, rolledExtras, {
              critThreshold: thresh,
              includeTracker: false,
            }).expr
          );
          setOrPush("r2", restBoxes.join(" | "));
        }

        if (addedGuidance && hasKey("mod")) {
          const curMod = getVal("mod");
          if (curMod && !/\b1?d4\b/i.test(curMod)) {
            setOrPush("mod", `${curMod} + 1d4`);
          }
        }

        winningTotal = b1.total;
        isCrit =
          isAttackBlock &&
          (modeFlag === "always"
            ? dice.some((d) => d >= thresh)
            : dice[0] >= thresh);
        lastWinningTotal = winningTotal;
        lastIsCrit = isCrit;
        lastCardKind = isAttackBlock ? "attack" : "check";

        if (hasKey("initiative") && winningTotal !== null) {
          setOrPush("initiative", `[[${winningTotal} &{tracker}]]`);
        }
        didChange = true;
      }
    }

    // 2. Re-roll damage & crit fields (dmg1, dmg2, crit1, crit2) preserving " | " and prefixes like "Crit: "
    const replaceOglDamageField = (rawVal, { isCritKey = false, allowOrbDoubles = false } = {}) => {
      const str = String(rawVal || "");
      let out = "";
      let pos = 0;
      let changed = false;
      let firstFormula = null;
      let tokenIdx = 0;
      while (pos < str.length) {
        const start = str.indexOf("[[", pos);
        if (start === -1) {
          out += str.slice(pos);
          break;
        }
        out += str.slice(pos, start);
        let cur = start + 2;
        let sq = 0;
        let end = -1;
        while (cur < str.length) {
          if (str[cur] === "[") sq++;
          else if (str[cur] === "]") {
            if (sq === 0 && str[cur + 1] === "]") {
              end = cur + 2;
              break;
            }
            if (sq > 0) sq--;
          }
          cur++;
        }
        if (end === -1) {
          out += str.slice(start);
          break;
        }
        const token = str.slice(start, end);
        const formula = extractOglDamageFormula(token);
        const parsedF = formula ? parseDiceFormula(formula) : { terms: [] };
        if (formula && parsedF.terms.length > 0) {
          if (!firstFormula) firstFormula = formula;
          const useOrbDoubles =
            allowOrbDoubles &&
            tokenIdx === 0 &&
            parsedF.terms[0].sides === 8 &&
            parsedF.terms[0].count >= 3;
          const rolled = rollParsedDamage(formula, {
            isCritDamage: isCritKey,
            guaranteedDoubles: useOrbDoubles,
            outlierMode: useOrbDoubles ? "chromatic_orb" : cardOutlierMode,
            sortDice: useOrbDoubles && Boolean(sortOrbDice),
            rng,
          });
          out += rolled.expr;
          changed = true;
        } else {
          out += token;
        }
        tokenIdx++;
        pos = end;
      }
      return { text: out, changed, firstFormula };
    };

    let dmg1Formula = null;
    for (const keyName of ["dmg1", "dmg2", "crit1", "crit2"]) {
      if (!hasKey(keyName)) continue;
      const isCritKey = keyName.startsWith("crit");
      const resField = replaceOglDamageField(getVal(keyName), {
        isCritKey,
        allowOrbDoubles: isChromaticOrb && keyName === "dmg1",
      });
      if (keyName === "dmg1" && resField.firstFormula) {
        dmg1Formula = resField.firstFormula;
      }
      if (resField.changed) {
        setOrPush(keyName, resField.text);
        didChange = true;
      }
    }

    // Ensure forced/rolled crits on atkdmg have crit1 damage populated
    if (isCrit && parsed.templateName === "atkdmg" && dmg1Formula && !hasKey("crit1")) {
      const rolledCrit = rollParsedDamage(dmg1Formula, {
        isCritDamage: true,
        outlierMode: cardOutlierMode,
        sortDice: isChromaticOrb && Boolean(sortOrbDice),
        rng,
      });
      if (rolledCrit.dice.length > 0) {
        setOrPush("crit1", rolledCrit.expr);
        didChange = true;
      }
    }

    if (!didChange) return line;
    anyTransformed = true;

    let outSuffix = parsed.suffix;
    if (winningTotal !== null && /&\{tracker\}/i.test(outSuffix)) {
      outSuffix = outSuffix.replace(
        /\[\[\s*-?\d+\s*&\{tracker\}\s*\]\]/i,
        `[[${winningTotal} &{tracker}]]`
      );
    }

    const parts = [`${parsed.prefix}${parsed.tplToken}`];
    for (const f of working) {
      parts.push(`{{${f.key}=${f.value}}}`);
    }
    return `${parts.join(" ")}${outSuffix}`;
  });

  if (!anyTransformed) {
    return { macro: rawMacro, transformed: false };
  }
  return {
    macro: outLines.join("\n"),
    transformed: true,
    isCrit: lastIsCrit,
    cardKind: lastCardKind,
    winningTotal: lastWinningTotal,
  };
}
