/**
 * REROLL for beyond20 — Shared D&D Beyond Character Service v5 API & Sheet Merger (v0.8.1-beta)
 *
 * Runs cleanly inside the MV3 background service worker (bypassing page CORS &
 * background-tab timer throttling, and working even if Chrome Memory Saver
 * discarded the background D&D Beyond tab) as well as in Node verification tests.
 */

const STAT_ID_TO_ABBR = {
  1: "STR",
  2: "DEX",
  3: "CON",
  4: "INT",
  5: "WIS",
  6: "CHA",
};

const STAT_ID_TO_NAME = {
  1: "Strength",
  2: "Dexterity",
  3: "Constitution",
  4: "Intelligence",
  5: "Wisdom",
  6: "Charisma",
};

const ABBR_TO_NAME = {
  STR: "Strength",
  DEX: "Dexterity",
  CON: "Constitution",
  INT: "Intelligence",
  WIS: "Wisdom",
  CHA: "Charisma",
};

const ACTIVATION_TYPE = {
  1: "1 Action",
  3: "1 Bonus Action",
  4: "1 Reaction",
  6: "1 Minute",
  7: "10 Minutes",
  8: "1 Hour",
};

const COMPONENT_ID = {
  1: "V",
  2: "S",
  3: "M",
};

const DDB_SKILLS_SPEC = [
  { slug: "acrobatics", name: "Acrobatics", ability: "DEX" },
  { slug: "animal-handling", name: "Animal Handling", ability: "WIS" },
  { slug: "arcana", name: "Arcana", ability: "INT" },
  { slug: "athletics", name: "Athletics", ability: "STR" },
  { slug: "deception", name: "Deception", ability: "CHA" },
  { slug: "history", name: "History", ability: "INT" },
  { slug: "insight", name: "Insight", ability: "WIS" },
  { slug: "intimidation", name: "Intimidation", ability: "CHA" },
  { slug: "investigation", name: "Investigation", ability: "INT" },
  { slug: "medicine", name: "Medicine", ability: "WIS" },
  { slug: "nature", name: "Nature", ability: "INT" },
  { slug: "perception", name: "Perception", ability: "WIS" },
  { slug: "performance", name: "Performance", ability: "CHA" },
  { slug: "persuasion", name: "Persuasion", ability: "CHA" },
  { slug: "religion", name: "Religion", ability: "INT" },
  { slug: "sleight-of-hand", name: "Sleight of Hand", ability: "DEX" },
  { slug: "stealth", name: "Stealth", ability: "DEX" },
  { slug: "survival", name: "Survival", ability: "WIS" },
];

/**
 * Extracts a numeric D&D Beyond character ID from any D&D Beyond character URL:
 *   - https://www.dndbeyond.com/characters/123456
 *   - https://www.dndbeyond.com/profile/<username>/characters/123456
 *   - https://www.dndbeyond.com/campaigns/<campaignId>/characters/123456
 *   - https://www.dndbeyond.com/characters/123456/builder/...
 * Returns null for non-DDB URLs or bare `/characters` gallery pages without an ID.
 */
export function extractDdbCharacterId(urlStr) {
  const raw = String(urlStr || "").trim();
  if (!/^https?:\/\/[^/]*dndbeyond\.com\//i.test(raw)) return null;
  const match = raw.match(/\/characters\/(\d+)(?:[/?#]|$)/i);
  return match ? match[1] : null;
}

function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeKey(name) {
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

function capitalizeWord(word) {
  const w = String(word || "").trim();
  if (!w) return "";
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function toTitleCaseRestriction(raw) {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b([a-zA-Z])([a-zA-Z']*)/g, (_m, first, rest) =>
      first.toUpperCase() + rest.toLowerCase()
    );
}

function isValidNum(val) {
  return val !== null && val !== undefined && val !== "" && Number.isFinite(Number(val));
}

function modNumericValue(m) {
  if (!m || typeof m !== "object") return null;
  if (isValidNum(m.value)) return Number(m.value);
  if (isValidNum(m.fixedValue)) return Number(m.fixedValue);
  return null;
}

function formatDiceWithMod(baseDice, mod) {
  const m = Math.trunc(Number(mod) || 0);
  if (m > 0) return `${baseDice} + ${m}`;
  if (m < 0) return `${baseDice} - ${-m}`;
  return baseDice;
}

function adjustFormulaFlatBonus(formula, delta) {
  const d = Math.trunc(Number(delta) || 0);
  if (!formula || d === 0) return formula;
  const str = String(formula).trim();
  const trailing = str.match(/^(.*?)([+-])\s*(\d+)\s*$/);
  if (trailing) {
    const base = trailing[1].trim();
    const cur = (trailing[2] === "-" ? -1 : 1) * parseInt(trailing[3], 10);
    return formatDiceWithMod(base, cur + d);
  }
  return formatDiceWithMod(str, d);
}

function formatApiRange(rangeObj) {
  if (!rangeObj) return "Self";
  const origin = String(rangeObj.origin || "").trim();
  const val = Number(rangeObj.rangeValue) || 0;
  const aoeVal = Number(rangeObj.aoeValue) || 0;
  const aoeType = rangeObj.aoeType ? capitalizeWord(rangeObj.aoeType) : "";
  if (origin.toLowerCase() === "ranged" && val > 0) {
    return aoeVal > 0 && aoeType ? `${val}ft. (${aoeVal}ft. ${aoeType})` : `${val}ft.`;
  }
  if (origin.toLowerCase() === "self" && aoeVal > 0 && aoeType) {
    return `Self (${aoeVal}ft. ${aoeType})`;
  }
  return origin || (val > 0 ? `${val}ft.` : "Self");
}

function formatApiDuration(durObj) {
  if (!durObj) return "Instantaneous";
  const type = String(durObj.durationType || "");
  const interval = Number(durObj.durationInterval) || 0;
  const unit = durObj.durationUnit || "";
  if (/instantaneous/i.test(type)) return "Instantaneous";
  const span = interval > 0 && unit ? `${interval} ${unit}${interval > 1 ? "s" : ""}` : type;
  if (/concentration/i.test(type)) {
    return span ? `Concentration, up to ${span}` : "Concentration";
  }
  return span || "Instantaneous";
}

/**
 * Parses D&D Beyond Character Service v5 `json.data` into a rich structured
 * character sheet object, including API-computed HP, Saves, Skills, Initiative,
 * Speed, Spell Attack, and Save DC so even discarded/background tabs sync cleanly.
 */
export function parseDdbCharacterApiData(data, characterId = null) {
  if (!data || typeof data !== "object") return null;

  const resolvedId = characterId || (data.id !== undefined ? String(data.id) : null);

  // Total level, structured classes/subclasses & per-class casting abilities
  const classes = Array.isArray(data.classes) ? data.classes : [];
  let level = 0;
  const classParts = [];
  const parsedClasses = [];
  const classIdToAbility = {};
  let spellcastingAbility = null;
  let bestCasterLevel = -1;
  for (const cls of classes) {
    const clsLvl = Number(cls.level) || 0;
    level += clsLvl;
    const clsName = cls.definition?.name || "Class";
    const subName = cls.subclassDefinition?.name || "";
    classParts.push(subName ? `${clsName} (${subName}) ${clsLvl}` : `${clsName} ${clsLvl}`);
    const castId =
      cls.definition?.spellCastingAbilityId || cls.subclassDefinition?.spellCastingAbilityId;
    const clsAbility = castId && STAT_ID_TO_ABBR[castId] ? STAT_ID_TO_ABBR[castId] : null;
    if (cls.id !== undefined && cls.id !== null && clsAbility) {
      classIdToAbility[cls.id] = clsAbility;
    }
    parsedClasses.push({
      id: cls.id ?? null,
      name: clsName,
      subclass: subName,
      level: clsLvl,
      spellcastingAbility: clsAbility,
    });
    if (clsAbility && clsLvl > bestCasterLevel) {
      spellcastingAbility = clsAbility;
      bestCasterLevel = clsLvl;
    }
  }
  if (level < 1) level = null;

  // Track active (equipped & attuned if required) inventory item definition IDs
  const activeItemDefIds = new Set();
  for (const item of data.inventory || []) {
    const def = item?.definition;
    if (!def) continue;
    const attuneOk = !def.canAttune || item.isAttuned;
    if (item.equipped && attuneOk && def.id !== undefined) {
      activeItemDefIds.add(def.id);
    }
  }

  // Parse characterValues (custom item names, custom to-hit, custom damage bonuses)
  const customNamesById = {};
  const customDmgById = {};
  const customToHitById = {};
  for (const cv of data.characterValues || []) {
    if (!cv || cv.valueId === undefined || cv.valueId === null) continue;
    const vid = String(cv.valueId);
    if (cv.typeId === 8 && cv.value) {
      customNamesById[vid] = String(cv.value).trim();
    } else if (cv.typeId === 10 && isValidNum(cv.value)) {
      customDmgById[vid] = Number(cv.value);
    } else if (cv.typeId === 12 && isValidNum(cv.value)) {
      customToHitById[vid] = Number(cv.value);
    }
  }

  // Ability scores (base + bonus + active item/feature score bonuses + set-score items + overrides)
  const statScores = {};
  for (const st of data.stats || []) {
    if (STAT_ID_TO_ABBR[st.id] && isValidNum(st.value)) {
      statScores[STAT_ID_TO_ABBR[st.id]] = Number(st.value);
    }
  }
  for (const bst of data.bonusStats || []) {
    const abbr = STAT_ID_TO_ABBR[bst.id];
    if (abbr && isValidNum(bst.value)) {
      statScores[abbr] = (statScores[abbr] || 10) + Number(bst.value);
    }
  }
  const activeModifiers = [];
  for (const [bucketKey, modList] of Object.entries(data.modifiers || {})) {
    if (!Array.isArray(modList)) continue;
    for (const mod of modList) {
      if (!mod) continue;
      if (
        bucketKey === "item" &&
        mod.componentId !== undefined &&
        activeItemDefIds.size > 0 &&
        !activeItemDefIds.has(mod.componentId)
      ) {
        continue;
      }
      activeModifiers.push(mod);
    }
  }
  for (const mod of activeModifiers) {
    if (mod.type === "bonus" && /-score$/i.test(String(mod.subType || ""))) {
      const prefix = String(mod.subType).split("-")[0].toUpperCase().slice(0, 3);
      const matchAbbr = Object.keys(ABBR_TO_NAME).find((k) =>
        ABBR_TO_NAME[k].toUpperCase().startsWith(prefix)
      );
      const val = modNumericValue(mod);
      if (matchAbbr && val !== null) {
        statScores[matchAbbr] = (statScores[matchAbbr] || 10) + val;
      }
    }
  }
  for (const mod of activeModifiers) {
    if (mod.type === "set" && /-score$/i.test(String(mod.subType || ""))) {
      const prefix = String(mod.subType).split("-")[0].toUpperCase().slice(0, 3);
      const matchAbbr = Object.keys(ABBR_TO_NAME).find((k) =>
        ABBR_TO_NAME[k].toUpperCase().startsWith(prefix)
      );
      const val = modNumericValue(mod);
      if (matchAbbr && val !== null && val > (statScores[matchAbbr] || 0)) {
        statScores[matchAbbr] = val;
      }
    }
  }
  for (const ost of data.overrideStats || []) {
    const abbr = STAT_ID_TO_ABBR[ost.id];
    if (abbr && isValidNum(ost.value)) {
      statScores[abbr] = Number(ost.value);
    }
  }

  const abilities = Object.keys(ABBR_TO_NAME)
    .filter((abbr) => Number.isFinite(statScores[abbr]))
    .map((abbr) => ({
      abbr,
      name: ABBR_TO_NAME[abbr],
      score: statScores[abbr],
      mod: Math.floor((statScores[abbr] - 10) / 2),
    }));

  const safeLevel = level || 1;
  const pb = level ? Math.floor((level - 1) / 4) + 2 : 2;
  const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));

  // API-computed Saving Throws
  const globalSaveBonus = activeModifiers.reduce((acc, m) => {
    if (m.type === "bonus" && String(m.subType || "").toLowerCase() === "saving-throws") {
      const v = modNumericValue(m);
      if (v !== null) return acc + v;
    }
    return acc;
  }, 0);

  const saves = Object.entries(ABBR_TO_NAME).map(([abbr, fullName]) => {
    const slug = `${fullName.toLowerCase()}-saving-throws`;
    const proficient = activeModifiers.some(
      (m) => m.type === "proficiency" && String(m.subType || "").toLowerCase() === slug
    );
    const specificBonus = activeModifiers.reduce((acc, m) => {
      if (m.type === "bonus" && String(m.subType || "").toLowerCase() === slug) {
        const v = modNumericValue(m);
        if (v !== null) return acc + v;
      }
      return acc;
    }, 0);
    const baseMod = modByAbbr[abbr] ?? 0;
    return {
      abbr,
      name: fullName,
      bonus: baseMod + (proficient ? pb : 0) + globalSaveBonus + specificBonus,
      proficient,
    };
  });

  // API-computed Skills (18 skills with proficiency, expertise, half-proficiency & flat bonuses)
  const hasGlobalHalfProf = activeModifiers.some(
    (m) =>
      (m.type === "half-proficiency" || m.type === "half-proficiency-round-up") &&
      String(m.subType || "").toLowerCase() === "ability-checks"
  );
  const skills = DDB_SKILLS_SPEC.map((sk) => {
    const expertise = activeModifiers.some(
      (m) => m.type === "expertise" && String(m.subType || "").toLowerCase() === sk.slug
    );
    const proficient =
      expertise ||
      activeModifiers.some(
        (m) => m.type === "proficiency" && String(m.subType || "").toLowerCase() === sk.slug
      );
    const halfProf =
      !proficient &&
      (hasGlobalHalfProf ||
        activeModifiers.some(
          (m) =>
            (m.type === "half-proficiency" || m.type === "half-proficiency-round-up") &&
            String(m.subType || "").toLowerCase() === sk.slug
        ));
    const flatBonus = activeModifiers.reduce((acc, m) => {
      if (m.type === "bonus" && String(m.subType || "").toLowerCase() === sk.slug) {
        const v = modNumericValue(m);
        if (v !== null) return acc + v;
      }
      return acc;
    }, 0);
    const profAdd = expertise ? pb * 2 : proficient ? pb : halfProf ? Math.floor(pb / 2) : 0;
    return {
      name: sk.name,
      bonus: (modByAbbr[sk.ability] ?? 0) + profAdd + flatBonus,
      proficient,
      expertise,
    };
  });

  // API-computed HP
  let hp = null;
  if (isValidNum(data.overrideHitPoints) && Number(data.overrideHitPoints) > 0) {
    const maxHp = Math.trunc(Number(data.overrideHitPoints));
    const removed = isValidNum(data.removedHitPoints) ? Number(data.removedHitPoints) : 0;
    const temp = isValidNum(data.temporaryHitPoints) ? Number(data.temporaryHitPoints) : 0;
    hp = { current: Math.max(0, maxHp - removed), max: maxHp, temp };
  } else if (isValidNum(data.baseHitPoints)) {
    const conMod = modByAbbr.CON ?? 0;
    const perLevelHp = activeModifiers.reduce((acc, m) => {
      if (m.type === "bonus" && String(m.subType || "").toLowerCase() === "hit-points-per-level") {
        const v = modNumericValue(m);
        if (v !== null) return acc + v;
      }
      return acc;
    }, 0);
    const flatHp = activeModifiers.reduce((acc, m) => {
      if (m.type === "bonus" && String(m.subType || "").toLowerCase() === "hit-points") {
        const v = modNumericValue(m);
        if (v !== null) return acc + v;
      }
      return acc;
    }, 0);
    const bonusHp = isValidNum(data.bonusHitPoints) ? Number(data.bonusHitPoints) : 0;
    const maxHp = Math.max(
      1,
      Math.trunc(Number(data.baseHitPoints) + bonusHp + (conMod + perLevelHp) * safeLevel + flatHp)
    );
    const removed = isValidNum(data.removedHitPoints) ? Number(data.removedHitPoints) : 0;
    const temp = isValidNum(data.temporaryHitPoints) ? Number(data.temporaryHitPoints) : 0;
    hp = { current: Math.max(0, maxHp - removed), max: maxHp, temp };
  }

  // API-computed Initiative & Speed
  const initFlatBonus = activeModifiers.reduce((acc, m) => {
    if (m.type === "bonus" && String(m.subType || "").toLowerCase() === "initiative") {
      const v = modNumericValue(m);
      if (v !== null) return acc + v;
    }
    return acc;
  }, 0);
  const initProf = activeModifiers.some(
    (m) => m.type === "proficiency" && String(m.subType || "").toLowerCase() === "initiative"
  );
  const initHalfProf =
    !initProf &&
    (hasGlobalHalfProf ||
      activeModifiers.some(
        (m) =>
          (m.type === "half-proficiency" || m.type === "half-proficiency-round-up") &&
          String(m.subType || "").toLowerCase() === "initiative"
      ));
  const initiativeBonus =
    (modByAbbr.DEX ?? 0) + (initProf ? pb : initHalfProf ? Math.floor(pb / 2) : 0) + initFlatBonus;
  const speed = isValidNum(data.race?.weightSpeeds?.normal?.walk)
    ? Number(data.race.weightSpeeds.normal.walk)
    : 30;

  // API-computed Spell Attack / Save DC bonuses (e.g., Wand of the War Mage / Arcane Grimoire)
  const spellAtkModBonus = activeModifiers.reduce((acc, m) => {
    if (m.type === "bonus" && String(m.subType || "").toLowerCase() === "spell-attacks") {
      const v = modNumericValue(m);
      if (v !== null) return acc + v;
    }
    return acc;
  }, 0);
  const spellDcModBonus = activeModifiers.reduce((acc, m) => {
    if (m.type === "bonus" && String(m.subType || "").toLowerCase() === "spell-save-dc") {
      const v = modNumericValue(m);
      if (v !== null) return acc + v;
    }
    return acc;
  }, 0);
  const castMod = spellcastingAbility ? modByAbbr[spellcastingAbility] ?? 0 : null;
  const spellAttackBonus = castMod !== null ? castMod + pb + spellAtkModBonus : null;
  const spellSaveDC = castMod !== null ? 8 + castMod + pb + spellDcModBonus : null;

  // Equipped weapons from inventory
  const weapons = [];
  for (const item of data.inventory || []) {
    const def = item?.definition;
    if (!def || def.filterType !== "Weapon" || !item.equipped) continue;
    const itemIdKey = String(item.id ?? "");
    const displayName = customNamesById[itemIdKey] || item.customData?.name || def.name;
    const props = (def.properties || []).map((p) => p.name).filter(Boolean);
    const propsStr = props.join(", ");
    const isRanged = def.attackType === 2 || /ranged/i.test(String(def.subType || ""));
    const finesse = props.some((p) => /finesse/i.test(p));
    const twoHanded = props.some((p) => /two-handed/i.test(p));
    const strMod = modByAbbr.STR ?? 0;
    const dexMod = modByAbbr.DEX ?? 0;
    const abilityMod = isRanged ? dexMod : finesse ? Math.max(strMod, dexMod) : strMod;
    const abilityKey = isRanged ? "DEX" : finesse ? (dexMod >= strMod ? "DEX" : "STR") : "STR";

    const magicBonus = (def.grantedModifiers || []).reduce((acc, m) => {
      if (
        m.type === "bonus" &&
        (m.subType === "magic" || m.subType === "weapon-attacks")
      ) {
        const val = modNumericValue(m);
        if (val !== null) return acc + val;
      }
      return acc;
    }, 0);
    const extraHit = customToHitById[itemIdKey] || 0;
    const extraDmgFlat = customDmgById[itemIdKey] || 0;
    const descText = stripHtml(def.snippet || def.description || "");
    const descDmgMatch = descText.match(
      /\b(\d+d\d+)\s*(Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder)?\s*damage\b/i
    );
    const baseDice = def.damage?.diceString || (descDmgMatch ? descDmgMatch[1] : "1d4");
    const cumbersome =
      props.some((p) => /cumbersome/i.test(p)) || /\bcumbersome\b/i.test(descText);
    const strongDraw =
      props.some((p) => /strong-draw/i.test(p)) || /\bstrong-draw\b/i.test(descText);
    const effectiveAbilityMod = cumbersome ? strMod : abilityMod;
    const effectiveAbilityKey = cumbersome ? "STR" : abilityKey;
    const dmgStatMod = strongDraw ? strMod + dexMod : effectiveAbilityMod;
    const totalMod = dmgStatMod + magicBonus + extraDmgFlat;
    const dmgFormula = formatDiceWithMod(baseDice, totalMod);

    const versatileProp = (def.properties || []).find((p) =>
      /versatile/i.test(String(p?.name || ""))
    );
    let versatileBaseDice = "";
    if (versatileProp) {
      const vMatch =
        String(versatileProp.notes || "").match(/(\d+d\d+)/i) ||
        String(versatileProp.description || "").match(/(\d+d\d+)/i);
      if (vMatch) versatileBaseDice = vMatch[1];
    }
    const versatileDamageFormula = versatileBaseDice
      ? formatDiceWithMod(versatileBaseDice, totalMod)
      : "";

    const momentumProp = (def.properties || []).find((p) =>
      /momentum/i.test(String(p?.name || ""))
    );
    const momMatch =
      String(momentumProp?.notes || "").match(/(\d+d\d+)/i) ||
      descText.match(/momentum\s*\(\s*(\d+d\d+)\s*\)/i);
    const momentumDamageFormula = momMatch ? formatDiceWithMod(momMatch[1], totalMod) : "";
    const isBrutal =
      /\bbrutal\b/i.test(propsStr) ||
      /\bbrutal\b/i.test(descText) ||
      /\bbrutal\b/i.test(
        def.weaponBehaviors?.[0]?.properties?.find?.((p) => p.name)?.name || ""
      );

    const extraDamages = [];
    for (const m of def.grantedModifiers || []) {
      if (m.type !== "damage") continue;
      const dieObj = m.dice || m.die;
      const dieStr = dieObj?.diceString || "";
      const flatVal = modNumericValue(m);
      const formula = dieStr || (flatVal !== null && flatVal !== 0 ? String(flatVal) : "");
      if (!formula) continue;
      const baseDmgType = capitalizeWord(m.friendlySubtypeName || m.subType || "Bonus");
      const restriction = String(m.restriction || "").trim();
      const label = restriction
        ? `${baseDmgType} (${toTitleCaseRestriction(restriction)})`
        : baseDmgType;
      extraDamages.push({ formula, type: label });
    }

    const rangeStr = isRanged
      ? `${def.range || 80}ft.${def.longRange ? `/${def.longRange}ft.` : ""}`
      : props.some((p) => /reach/i.test(p))
        ? "10ft."
        : "5ft.";

    weapons.push({
      name: displayName,
      baseName: def.name,
      attackType: isRanged ? "Ranged Weapon" : "Melee Weapon",
      range: rangeStr,
      toHit: effectiveAbilityMod + pb + magicBonus + extraHit,
      damageFormula: dmgFormula,
      versatileDamageFormula,
      momentumDamageFormula,
      damageType:
        def.damageType || (descDmgMatch?.[2] ? capitalizeWord(descDmgMatch[2]) : "Piercing"),
      extraDamages,
      abilityMod: effectiveAbilityMod,
      abilityKey: effectiveAbilityKey,
      magicBonus,
      finesse,
      twoHanded,
      cumbersome,
      strongDraw,
      isBrutal,
      proficient: true,
      mastery: def.weaponBehaviors?.[0]?.properties?.find?.((p) => p.name)?.name || "",
      properties: propsStr,
    });
  }

  // Custom actions & class/species/feat/item combat actions
  const seenWeaponKeys = new Set(weapons.map((w) => normalizeKey(w.name)));
  const actionBuckets = [
    ...(Array.isArray(data.customActions) ? data.customActions : []),
    ...(data.actions && typeof data.actions === "object"
      ? Object.values(data.actions).flat().filter(Boolean)
      : []),
  ];
  for (const act of actionBuckets) {
    if (!act || !act.name) continue;
    const actKey = normalizeKey(act.name);
    if (!actKey || seenWeaponKeys.has(actKey)) continue;
    const diceStr = act.dice?.diceString || "";
    const fixedVal =
      Number.isFinite(Number(act.fixedValue)) && act.fixedValue !== null
        ? Number(act.fixedValue)
        : null;
    const saveStatId = act.saveStatId || null;
    const isAttack = Boolean(
      act.isAttack ||
        act.attackSubtype ||
        (act.toHitBonus !== null && act.toHitBonus !== undefined)
    );
    const isSave = Boolean(saveStatId && STAT_ID_TO_NAME[saveStatId]);
    if (!diceStr && !isAttack && !isSave) continue;

    const statAbbr =
      STAT_ID_TO_ABBR[act.statId] || (isAttack ? "STR" : spellcastingAbility || "CON");
    const statMod = modByAbbr[statAbbr] ?? 0;
    const bonusVal =
      Number.isFinite(Number(act.value)) && act.value !== null ? Number(act.value) : 0;
    const toHitBonus =
      Number.isFinite(Number(act.toHitBonus)) && act.toHitBonus !== null
        ? Number(act.toHitBonus)
        : 0;
    const flatMod = fixedVal !== null ? fixedVal : bonusVal;
    const dmgFormula = diceStr
      ? flatMod > 0
        ? `${diceStr} + ${flatMod}`
        : flatMod < 0
          ? `${diceStr} - ${-flatMod}`
          : diceStr
      : fixedVal !== null
        ? String(fixedVal)
        : "";
    if (!dmgFormula) continue;

    const rangeStr = formatApiRange(act.range) || "5ft.";
    const saveDC =
      act.fixedSaveDc !== null &&
      act.fixedSaveDc !== undefined &&
      Number.isFinite(Number(act.fixedSaveDc))
        ? Number(act.fixedSaveDc)
        : isSave
          ? 8 + pb + statMod
          : null;
    seenWeaponKeys.add(actKey);
    weapons.push({
      name: act.name,
      attackType: act.actionType === 3 ? "Ranged Weapon" : "Melee Weapon",
      range: rangeStr,
      toHit: isSave ? null : statMod + (act.isProficient !== false ? pb : 0) + toHitBonus,
      damageFormula: dmgFormula,
      damageType: capitalizeWord(act.damageTypeName || act.damageType || "Force"),
      abilityMod: statMod,
      magicBonus: toHitBonus,
      finesse: false,
      twoHanded: false,
      proficient: act.isProficient !== false,
      isSaveAction: isSave,
      saveAbility: isSave ? STAT_ID_TO_NAME[saveStatId] : null,
      saveDC,
      mastery: "",
      properties: stripHtml(act.snippet || "").slice(0, 100),
    });
  }

  // Spells across classSpells & data.spells.{class,race,feat,item}
  const rawSpellEntries = [];
  for (const cs of data.classSpells || []) {
    const clsAbility = classIdToAbility[cs.characterClassId] || spellcastingAbility || null;
    for (const sp of cs.spells || []) {
      rawSpellEntries.push({ entry: sp, classCastingAbility: clsAbility });
    }
  }
  if (data.spells && typeof data.spells === "object") {
    for (const bucket of Object.values(data.spells)) {
      if (Array.isArray(bucket)) {
        for (const sp of bucket) {
          const spAbility =
            (sp?.spellCastingAbilityId && STAT_ID_TO_ABBR[sp.spellCastingAbilityId]) ||
            spellcastingAbility ||
            null;
          rawSpellEntries.push({ entry: sp, classCastingAbility: spAbility });
        }
      }
    }
  }

  const spells = [];
  for (const { entry, classCastingAbility } of rawSpellEntries) {
    const def = entry?.definition;
    if (!def || !def.name) continue;
    const isCantrip = (Number(def.level) || 0) === 0;
    const isUsable =
      isCantrip ||
      entry.prepared ||
      entry.alwaysPrepared ||
      entry.usesSpellSlot === false ||
      entry.countsAsKnownSpell;
    if (!isUsable) continue;

    const mods = Array.isArray(def.modifiers) ? def.modifiers : [];
    const dmgMod = mods.find(
      (m) =>
        (m.type === "damage" || m.type === "bonus") &&
        (m.die?.diceString || Number.isFinite(Number(m.value)))
    );
    const healMod = mods.find(
      (m) =>
        (m.type === "bonus" && /hit-points/i.test(String(m.subType || ""))) ||
        /healing/i.test(String(m.friendlyTypeName || ""))
    );

    let damageFormula = "";
    let damageType = "";
    let isHealing = false;
    let upcastDie = "";

    if (dmgMod) {
      damageFormula = dmgMod.die?.diceString || (dmgMod.value ? String(dmgMod.value) : "");
      damageType = capitalizeWord(dmgMod.friendlySubtypeName || dmgMod.subType || "");
      const hl = dmgMod.atHigherLevels?.higherLevelDefinitions?.[0];
      if (hl?.dice?.diceString) upcastDie = hl.dice.diceString;
    } else if (healMod) {
      isHealing = true;
      damageFormula = healMod.die?.diceString || "";
      damageType = "Healing";
      const hl = healMod.atHigherLevels?.higherLevelDefinitions?.[0];
      if (hl?.dice?.diceString) upcastDie = hl.dice.diceString;
    }

    const compStr = (def.components || [])
      .map((id) => COMPONENT_ID[id])
      .filter(Boolean)
      .join(", ");

    const entryCastingAbility =
      (entry.spellCastingAbilityId && STAT_ID_TO_ABBR[entry.spellCastingAbilityId]) ||
      classCastingAbility ||
      spellcastingAbility ||
      null;

    spells.push({
      name: def.name,
      level: Number(def.level) || 0,
      school: def.school || "Evocation",
      range: formatApiRange(def.range || entry.range),
      castingTime: ACTIVATION_TYPE[def.activation?.activationType] || "1 Action",
      duration: formatApiDuration(def.duration),
      components: compStr,
      castingAbility: entryCastingAbility,
      requiresAttackRoll: Boolean(def.requiresAttackRoll || def.attackType),
      requiresSavingThrow: Boolean(def.requiresSavingThrow || def.saveDcAbilityId),
      saveAbility: STAT_ID_TO_NAME[def.saveDcAbilityId] || null,
      saveDC:
        entry.overrideSaveDc !== null &&
        entry.overrideSaveDc !== undefined &&
        Number.isFinite(Number(entry.overrideSaveDc))
          ? Number(entry.overrideSaveDc)
          : null,
      damageFormula,
      damageType,
      isHealing,
      upcastDie,
      scalesWithCantrip: def.scaleType === "characterlevel" || isCantrip,
      canUpcast: Boolean(def.canCastAtHigherLevel),
      isLegacy: Boolean(def.isLegacy),
      description: stripHtml(def.snippet || def.description || "").slice(0, 260),
    });
  }

  // Features, Species Traits & Feats
  const features = [];
  for (const cls of classes) {
    const clsLvl = Number(cls.level) || 0;
    const clsName = cls.definition?.name || "Class";
    for (const cf of cls.classFeatures || []) {
      const def = cf?.definition;
      if (!def || !def.name) continue;
      if (Number(def.requiredLevel) > clsLvl) continue;
      if (def.hideInSheet) continue;
      const desc = stripHtml(def.snippet || def.description || "").slice(0, 260);
      const diceMatch = desc.match(/\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\b/i);
      features.push({
        name: def.name,
        source: clsName,
        isLegacy: Boolean(def.isLegacy),
        description: desc,
        diceFormula: diceMatch ? diceMatch[1] : "",
      });
    }
  }
  for (const trait of data.race?.racialTraits || []) {
    const def = trait?.definition;
    if (!def || !def.name || def.hideInSheet) continue;
    const desc = stripHtml(def.snippet || def.description || "").slice(0, 260);
    const diceMatch = desc.match(/\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\b/i);
    features.push({
      name: def.name,
      source: data.race?.fullName || "Species",
      isLegacy: Boolean(def.isLegacy),
      description: desc,
      diceFormula: diceMatch ? diceMatch[1] : "",
    });
  }
  for (const feat of data.feats || []) {
    const def = feat?.definition;
    if (!def || !def.name) continue;
    const desc = stripHtml(def.snippet || def.description || "").slice(0, 260);
    const diceMatch = desc.match(/\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\b/i);
    features.push({
      name: def.name,
      source: "Feat",
      isLegacy: Boolean(def.isLegacy),
      description: desc,
      diceFormula: diceMatch ? diceMatch[1] : "",
    });
  }

  return {
    characterId: resolvedId,
    characterName: data.name || null,
    avatarUrl: data.decorations?.avatarUrl || data.avatarUrl || null,
    species: data.race?.fullName || data.race?.baseName || null,
    classes: parsedClasses,
    classesText: classParts.join(" / ") || null,
    level,
    pb,
    hp,
    speed,
    initiativeBonus,
    spellcastingAbility,
    spellAttackBonus,
    spellSaveDC,
    abilities,
    saves,
    skills,
    weapons,
    spells,
    features,
  };
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches a character from D&D Beyond's Character Service v5 API.
 * Uses the user's logged-in Cobalt bearer token first (for private/campaign sheets),
 * automatically retrying an unauthenticated public GET if bearer fetch fails.
 */
export async function fetchDdbCharacterApi(
  characterId,
  { fetchImpl = globalThis.fetch, timeoutMs = 7000 } = {}
) {
  if (!characterId || typeof fetchImpl !== "function") return null;
  let bearerToken = null;
  try {
    const tokenRes = await fetchWithTimeout(
      fetchImpl,
      "https://auth-service.dndbeyond.com/v1/cobalt-token",
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      },
      Math.min(timeoutMs, 4500)
    );
    if (tokenRes && tokenRes.ok) {
      const tokenJson = await tokenRes.json();
      if (tokenJson && tokenJson.token) {
        bearerToken = tokenJson.token;
      }
    }
  } catch {
    // Fall back to public character-service request below
  }

  const charUrl = `https://character-service.dndbeyond.com/character/v5/character/${characterId}?includeCustomItems=true`;
  const attempts = bearerToken
    ? [
        { method: "GET", headers: { Authorization: `Bearer ${bearerToken}` }, credentials: "omit" },
        { method: "GET", headers: {}, credentials: "include" },
      ]
    : [{ method: "GET", headers: {}, credentials: "include" }];

  for (const opts of attempts) {
    try {
      const res = await fetchWithTimeout(fetchImpl, charUrl, opts, timeoutMs);
      if (!res || !res.ok) continue;
      const json = await res.json();
      if (json?.data && typeof json.data === "object") {
        return parseDdbCharacterApiData(json.data, characterId);
      }
    } catch {
      // Try next fallback attempt
    }
  }

  return null;
}

/**
 * Merges D&D Beyond Character Service v5 API data with Live DOM computed data.
 * Live DOM wins on computed modifiers when present; API data seamlessly fills in
 * everything (including HP, saves, skills, weapons, spells, features) when DOM is
 * partial or unavailable (e.g., background-throttled or Memory-Saver-discarded tabs).
 */
export function mergeApiAndDom(apiData, domData) {
  const a = apiData || {};
  const d = domData || {};

  const abilities =
    d.abilities && d.abilities.length >= 6
      ? d.abilities
      : d.abilities && d.abilities.length > 0
        ? d.abilities
        : a.abilities || [];
  const finalModByAbbr = Object.fromEntries(abilities.map((ab) => [ab.abbr, ab.mod]));

  // Merge weapons
  const weaponMap = new Map();
  const baseNameToKey = new Map();
  for (const w of a.weapons || []) {
    const k = normalizeKey(w.name);
    weaponMap.set(k, { ...w, _domMerged: false });
    if (w.baseName) {
      baseNameToKey.set(normalizeKey(w.baseName), k);
    }
  }
  for (const w of d.weapons || []) {
    const k = normalizeKey(w.name);
    const matchedKey = weaponMap.has(k) ? k : baseNameToKey.get(k) || k;
    const prev = weaponMap.get(matchedKey);
    if (prev) {
      weaponMap.set(matchedKey, {
        ...prev,
        name: w.name || prev.name,
        toHit: w.toHit !== null ? w.toHit : prev.toHit,
        isSaveAction: w.isSaveAction || prev.isSaveAction || false,
        saveAbility: w.saveAbility || prev.saveAbility || null,
        saveDC: w.saveDC !== null && w.saveDC !== undefined ? w.saveDC : prev.saveDC ?? null,
        damageFormula: w.damageFormula || prev.damageFormula,
        versatileDamageFormula: w.versatileDamageFormula || prev.versatileDamageFormula || "",
        damageType: w.damageType || prev.damageType,
        range: w.range || prev.range,
        properties: w.properties || prev.properties,
        _domMerged: true,
      });
    } else {
      weaponMap.set(k, { ...w, _domMerged: true });
    }
  }

  const mergedWeapons = Array.from(weaponMap.values()).map((w) => {
    const copy = { ...w };
    const wasDomMerged = copy._domMerged;
    delete copy._domMerged;
    if (
      !wasDomMerged &&
      !copy.isSaveAction &&
      copy.abilityKey &&
      finalModByAbbr[copy.abilityKey] !== undefined
    ) {
      const finalMod = finalModByAbbr[copy.abilityKey];
      const prevMod = isValidNum(copy.abilityMod) ? Number(copy.abilityMod) : finalMod;
      const delta = finalMod - prevMod;
      if (delta !== 0) {
        copy.abilityMod = finalMod;
        if (isValidNum(copy.toHit)) copy.toHit = Number(copy.toHit) + delta;
        if (copy.damageFormula) copy.damageFormula = adjustFormulaFlatBonus(copy.damageFormula, delta);
        if (copy.versatileDamageFormula) {
          copy.versatileDamageFormula = adjustFormulaFlatBonus(copy.versatileDamageFormula, delta);
        }
      }
    }
    return copy;
  });

  // Merge spells
  const spellMap = new Map();
  for (const s of a.spells || []) {
    const k = `${normalizeKey(s.name)}::${s.isLegacy ? "legacy" : "modern"}`;
    spellMap.set(k, { ...s });
  }
  for (const s of d.spells || []) {
    const keyModern = `${normalizeKey(s.name)}::modern`;
    const keyLegacy = `${normalizeKey(s.name)}::legacy`;
    const targetKey = s.isLegacy ? keyLegacy : spellMap.has(keyModern) ? keyModern : keyLegacy;
    const prev = spellMap.get(targetKey);
    if (prev) {
      spellMap.set(targetKey, {
        ...prev,
        castingAbility: prev.castingAbility || s.castingAbility || null,
        toHit: s.toHit !== null ? s.toHit : prev.toHit,
        saveDC: s.saveDC !== null ? s.saveDC : prev.saveDC,
        saveAbility: s.saveAbility || prev.saveAbility,
        damageFormula: s.damageFormula || prev.damageFormula,
        damageType: s.damageType || prev.damageType,
        range: s.range || prev.range,
      });
    } else {
      spellMap.set(`${normalizeKey(s.name)}::${s.isLegacy ? "legacy" : "dom"}`, { ...s });
    }
  }

  // Merge features
  const featureMap = new Map();
  for (const f of a.features || []) {
    featureMap.set(`${normalizeKey(f.name)}::${f.isLegacy ? "legacy" : "modern"}`, { ...f });
  }
  for (const f of d.features || []) {
    const k = `${normalizeKey(f.name)}::${f.isLegacy ? "legacy" : "dom"}`;
    if (!featureMap.has(k) && !featureMap.has(`${normalizeKey(f.name)}::modern`)) {
      featureMap.set(k, { ...f });
    }
  }

  const saves = d.saves && d.saves.length >= 6 ? d.saves : d.saves?.length > 0 ? d.saves : a.saves || [];
  const skills =
    d.skills && d.skills.length >= 18 ? d.skills : d.skills?.length > 0 ? d.skills : a.skills || [];

  return {
    syncedAt: new Date().toISOString(),
    characterId: d.characterId || a.characterId || null,
    characterName: d.characterName || a.characterName || null,
    avatarUrl: a.avatarUrl || d.avatarUrl || null,
    species: d.species || a.species || null,
    classes: Array.isArray(a.classes) ? a.classes : [],
    classesText: d.classesText || a.classesText || null,
    level: d.level || a.level || null,
    ac: d.ac ?? a.ac ?? null,
    pb: d.pb || a.pb || null,
    speed: d.speed ?? a.speed ?? null,
    hp: d.hp || a.hp || null,
    initiativeBonus: d.initiativeBonus ?? a.initiativeBonus ?? null,
    initiativeAdvantage: Boolean(d.initiativeAdvantage),
    spellcastingAbility: a.spellcastingAbility || null,
    spellAttackBonus: d.spellAttackBonus ?? a.spellAttackBonus ?? null,
    spellSaveDC: d.spellSaveDC ?? a.spellSaveDC ?? null,
    abilities,
    saves,
    skills,
    weapons: mergedWeapons,
    spells: Array.from(spellMap.values()),
    features: Array.from(featureMap.values()),
    syncSources: {
      api: Boolean(apiData),
      dom: Boolean(domData),
    },
  };
}
