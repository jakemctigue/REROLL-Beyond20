/**
 * REROLL for beyond20 — D&D Beyond Full Character Sheet Sync & Companion Drawer (v0.5.0-beta)
 *
 * Combines two complementary layers on open D&D Beyond character tabs across ALL classes & subclasses:
 * 1. D&D Beyond Character Service v5 JSON API (via logged-in Cobalt session token or public sheet)
 *    for structured classes/subclasses, per-class casting abilities, full spellbook, equipped weapons,
 *    custom/class/species actions, features, traits, feats, and `isLegacy` metadata.
 * 2. Live DOM extraction (including a fast, non-destructive tab scan that restores the user's active tab)
 *    for D&D Beyond's exact pre-computed modifiers: all 6 abilities, all 6 saves, all 18 skills,
 *    initiative, AC, HP, speed, PB, weapon/save actions, and spell attack/save DC.
 */

(function initDdbCompanion() {
  if (window.__rerollBeyond20DdbLoaded) return;
  window.__rerollBeyond20DdbLoaded = true;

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

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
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

  function parseSignedInt(raw) {
    if (raw === null || raw === undefined) return null;
    const match = String(raw)
      .replace(/[−–]/g, "-")
      .replace(/\s+/g, "")
      .match(/([+-]?\d+)/);
    if (!match) return null;
    const val = parseInt(match[1], 10);
    return Number.isFinite(val) ? val : null;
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

  async function fetchWithTimeout(url, options = {}, timeoutMs = 2800) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Layer 1: D&D Beyond Character Service v5 JSON API fetch.
   * Uses the user's logged-in Cobalt session token when available, with automatic fallback to public GET.
   */
  async function fetchDdbCharacterApi(characterId) {
    if (!characterId) return null;
    let bearerToken = null;
    try {
      const tokenRes = await fetchWithTimeout(
        "https://auth-service.dndbeyond.com/v1/cobalt-token",
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
        },
        2200
      );
      if (tokenRes.ok) {
        const tokenJson = await tokenRes.json();
        if (tokenJson && tokenJson.token) {
          bearerToken = tokenJson.token;
        }
      }
    } catch {
      // Fall back to public character-service request below
    }

    const headers = bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {};
    let json = null;
    try {
      const res = await fetchWithTimeout(
        `https://character-service.dndbeyond.com/character/v5/character/${characterId}?includeCustomItems=true`,
        { method: "GET", headers, credentials: bearerToken ? "omit" : "include" },
        3500
      );
      if (!res.ok) return null;
      json = await res.json();
    } catch {
      return null;
    }

    const data = json?.data;
    if (!data || typeof data !== "object") return null;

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
      const castId = cls.definition?.spellCastingAbilityId || cls.subclassDefinition?.spellCastingAbilityId;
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
        const matchAbbr = Object.keys(ABBR_TO_NAME).find(
          (k) => ABBR_TO_NAME[k].toUpperCase().startsWith(prefix)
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
        const matchAbbr = Object.keys(ABBR_TO_NAME).find(
          (k) => ABBR_TO_NAME[k].toUpperCase().startsWith(prefix)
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

    // Equipped weapons from inventory (including custom names, fixedValue magic bonuses, Versatile 2H, & extra item damages)
    const pb = level ? Math.floor((level - 1) / 4) + 2 : 2;
    const modByAbbr = Object.fromEntries(abilities.map((a) => [a.abbr, a.mod]));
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
      const cumbersome = props.some((p) => /cumbersome/i.test(p)) || /\bcumbersome\b/i.test(descText);
      const strongDraw =
        props.some((p) => /strong-draw/i.test(p)) ||
        /\bstrong-draw\b/i.test(descText);
      const effectiveAbilityMod = cumbersome ? strMod : abilityMod;
      const effectiveAbilityKey = cumbersome ? "STR" : abilityKey;
      const dmgStatMod = strongDraw ? strMod + dexMod : effectiveAbilityMod;
      const totalMod = dmgStatMod + magicBonus + extraDmgFlat;
      const dmgFormula = formatDiceWithMod(baseDice, totalMod);

      // Versatile 2-Handed dice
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

      // Grim Hollow Momentum dice (from properties or description)
      const momentumProp = (def.properties || []).find((p) =>
        /momentum/i.test(String(p?.name || ""))
      );
      const momMatch =
        String(momentumProp?.notes || "").match(/(\d+d\d+)/i) ||
        descText.match(/momentum\s*\(\s*(\d+d\d+)\s*\)/i);
      const momentumDamageFormula = momMatch
        ? formatDiceWithMod(momMatch[1], totalMod)
        : "";
      const isBrutal =
        /\bbrutal\b/i.test(propsStr) ||
        /\bbrutal\b/i.test(descText) ||
        /\bbrutal\b/i.test(
          def.weaponBehaviors?.[0]?.properties?.find?.((p) => p.name)?.name || ""
        );

      // Additional / conditional damage modifiers on magic weapons (e.g. Dragonlance, Holy Avenger, Flame Tongue)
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
        damageType: def.damageType || (descDmgMatch?.[2] ? capitalizeWord(descDmgMatch[2]) : "Piercing"),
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

    // Custom actions & class/species/feat/item combat actions (e.g. Breath Weapon, Channel Divinity, Martial Arts)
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
      const fixedVal = Number.isFinite(Number(act.fixedValue)) && act.fixedValue !== null ? Number(act.fixedValue) : null;
      const saveStatId = act.saveStatId || null;
      const isAttack = Boolean(act.isAttack || act.attackSubtype || act.toHitBonus !== null && act.toHitBonus !== undefined);
      const isSave = Boolean(saveStatId && STAT_ID_TO_NAME[saveStatId]);
      if (!diceStr && !isAttack && !isSave) continue;

      const statAbbr = STAT_ID_TO_ABBR[act.statId] || (isAttack ? "STR" : spellcastingAbility || "CON");
      const statMod = modByAbbr[statAbbr] ?? 0;
      const bonusVal = Number.isFinite(Number(act.value)) && act.value !== null ? Number(act.value) : 0;
      const toHitBonus = Number.isFinite(Number(act.toHitBonus)) && act.toHitBonus !== null ? Number(act.toHitBonus) : 0;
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
        act.fixedSaveDc !== null && act.fixedSaveDc !== undefined && Number.isFinite(Number(act.fixedSaveDc))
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
      // Only include cantrips, prepared, alwaysPrepared, or at-will/innate spells if spell is a wizard/cleric prepared list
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
        if (hl?.dice?.diceString) {
          upcastDie = hl.dice.diceString;
        }
      } else if (healMod) {
        isHealing = true;
        damageFormula = healMod.die?.diceString || "";
        damageType = "Healing";
        const hl = healMod.atHigherLevels?.higherLevelDefinitions?.[0];
        if (hl?.dice?.diceString) {
          upcastDie = hl.dice.diceString;
        }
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
      characterId,
      characterName: data.name || null,
      avatarUrl: data.decorations?.avatarUrl || data.avatarUrl || null,
      species: data.race?.fullName || data.race?.baseName || null,
      classes: parsedClasses,
      classesText: classParts.join(" / ") || null,
      level,
      pb,
      spellcastingAbility,
      abilities,
      weapons,
      spells,
      features,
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

  /**
   * Scrapes visible combat attack rows on the Actions tab.
   */
  function scrapeVisibleAttacks() {
    const rows = document.querySelectorAll(".ct-combat-attack, .ddbc-combat-attack");
    const out = [];
    for (const row of rows) {
      const isSpellRow =
        row.classList.contains("ct-combat-attack--spell") ||
        row.classList.contains("ddbc-combat-attack--spell");
      if (isSpellRow) continue;

      const nameEl = row.querySelector(
        ".ct-combat-attack__name .ct-combat-attack__label, .ddbc-combat-attack__name .ddbc-combat-attack__label, .ct-item-name, .ddbc-item-name, span[class*='styles_itemName']"
      );
      const name = nameEl?.textContent?.trim();
      if (!name) continue;

      const rangeText =
        cleanRangeString(
          row.querySelector(".ct-combat-attack__range, .ddbc-combat-attack__range")?.textContent
        ) || "5ft.";
      const toHitText =
        row.querySelector(".ct-combat-attack__tohit, .ddbc-combat-attack__tohit")?.textContent?.trim() || "";
      const damageEl = row.querySelector(".ct-combat-attack__damage, .ddbc-combat-attack__damage");
      const damageText = damageEl?.textContent?.replace(/\s+/g, " ").trim() || "";
      const dmgMatches = Array.from(
        damageText.matchAll(/(\d*d\d+(?:\s*[+-]\s*\d+)?)/gi)
      ).map((m) => m[1].trim());
      const flatFallback = !dmgMatches.length ? damageText.match(/\b(\d+)\b/) : null;
      const primaryDmg = dmgMatches[0] || (flatFallback ? flatFallback[1] : "");
      const versatileMatch = damageText.match(/\(\s*(\d*d\d+(?:\s*[+-]\s*\d+)?)\s*\)/i);
      const versatileDmg = versatileMatch ? versatileMatch[1].trim() : "";

      const dmgIconTitle =
        damageEl?.querySelector("[data-original-title], [title], [aria-label]")?.getAttribute("data-original-title") ||
        damageEl?.querySelector("[title]")?.getAttribute("title") ||
        damageEl?.querySelector("[aria-label]")?.getAttribute("aria-label") ||
        "";
      const notesText =
        row.querySelector(".ct-combat-attack__notes, .ddbc-combat-attack__notes")?.textContent?.replace(/\s+/g, " ").trim() || "";

      const saveMatch = toHitText.match(/\b(STR|DEX|CON|INT|WIS|CHA)\s*(\d{1,2})\b/i);
      const isSaveAction = Boolean(saveMatch);

      out.push({
        name,
        range: rangeText,
        toHit: isSaveAction ? null : parseSignedInt(toHitText),
        isSaveAction,
        saveAbility: saveMatch ? ABBR_TO_NAME[saveMatch[1].toUpperCase()] || "Dexterity" : null,
        saveDC: saveMatch ? parseInt(saveMatch[2], 10) : null,
        damageFormula: primaryDmg,
        versatileDamageFormula: versatileDmg,
        damageType: dmgIconTitle ? capitalizeWord(dmgIconTitle.replace(/damage/i, "").trim()) : "",
        properties: notesText,
      });
    }
    return out;
  }

  /**
   * Scrapes visible spell rows on the Spells tab, plus header Spell Attack & Save DC.
   */
  function scrapeVisibleSpells() {
    let spellAttackBonus = null;
    let spellSaveDC = null;

    const headerGroups = document.querySelectorAll(
      ".ct-spells-level-casting__info-group, [class*='spells-level-casting__info-group']"
    );
    for (const grp of headerGroups) {
      const txt = (grp.textContent || "").toUpperCase();
      const valEl = grp.querySelector(
        ".ct-spells-level-casting__info-value, [class*='info-value'], span[class*='styles_numberDisplay']"
      );
      const num = parseSignedInt(valEl?.textContent || txt);
      if (num === null) continue;
      if (txt.includes("ATTACK")) spellAttackBonus = num;
      else if (txt.includes("SAVE") || txt.includes("DC")) spellSaveDC = num;
    }

    const rows = document.querySelectorAll(".ct-spells-spell, .ddbc-spells-spell");
    const spells = [];
    for (const row of rows) {
      const nameEl = row.querySelector(
        ".ct-spell-name, .ddbc-spell-name, span[class*='styles_spellName']"
      );
      const name = nameEl?.firstChild?.textContent?.trim() || nameEl?.textContent?.trim();
      if (!name) continue;

      const groupHeader =
        row
          .closest(".ct-content-group")
          ?.querySelector(".ct-content-group__header-content")
          ?.textContent?.trim() || "";
      let level = 0;
      const lvlMatch = groupHeader.match(/(\d)(?:st|nd|rd|th)/i);
      if (lvlMatch) level = parseInt(lvlMatch[1], 10);

      const isLegacy = Boolean(
        row.querySelector('[class*="legacy" i], [title*="Legacy" i]') ||
          /\blegacy\b/i.test(row.textContent || "")
      );

      const rangeText = cleanRangeString(
        row.querySelector(".ct-spells-spell__range, .ddbc-spells-spell__range")?.textContent
      );
      const attackEl = row.querySelector(
        ".ct-spells-spell__attacking, .ddbc-spells-spell__attacking, .ct-spells-spell__tohit, .ddbc-spells-spell__tohit"
      );
      const attackText = attackEl?.textContent?.replace(/\s+/g, " ").trim() || "";
      let toHit = null;
      let saveAbility = null;
      let saveDC = null;
      let requiresAttackRoll = false;
      let requiresSavingThrow = false;

      const saveMatch = attackText.match(/\b(STR|DEX|CON|INT|WIS|CHA)\s*(\d{1,2})\b/i);
      if (saveMatch) {
        requiresSavingThrow = true;
        saveAbility = ABBR_TO_NAME[saveMatch[1].toUpperCase()] || "Dexterity";
        saveDC = parseInt(saveMatch[2], 10);
      } else if (/^[+-]\s*\d+$/.test(attackText)) {
        requiresAttackRoll = true;
        toHit = parseSignedInt(attackText);
      }

      const dmgEl = row.querySelector(
        ".ct-spells-spell__damage, .ddbc-spells-spell__damage, .ct-spells-spell__scaled, .ddbc-spells-spell__scaled"
      );
      const dmgText = dmgEl?.textContent?.replace(/\s+/g, " ").trim() || "";
      const dmgMatch = dmgText.match(/(\d+d\d+(?:\s*[+-]\s*\d+)?)/i);
      const dmgIconTitle =
        dmgEl?.querySelector("[data-original-title], [title], [aria-label]")?.getAttribute("data-original-title") ||
        dmgEl?.querySelector("[title]")?.getAttribute("title") ||
        dmgEl?.querySelector("[aria-label]")?.getAttribute("aria-label") ||
        "";

      spells.push({
        name,
        level,
        range: rangeText || undefined,
        toHit,
        saveAbility,
        saveDC,
        requiresAttackRoll,
        requiresSavingThrow,
        damageFormula: dmgMatch ? dmgMatch[1].trim() : "",
        damageType: dmgIconTitle ? capitalizeWord(dmgIconTitle.replace(/damage/i, "").trim()) : "",
        isLegacy,
      });
    }

    return { spells, spellAttackBonus, spellSaveDC };
  }

  /**
   * Scrapes visible feature snippets on the Features & Traits tab.
   */
  function scrapeVisibleFeatures() {
    const snippets = document.querySelectorAll(".ct-feature-snippet, .ddbc-feature-snippet");
    const features = [];
    for (const snip of snippets) {
      const heading = snip
        .querySelector(".ct-feature-snippet__heading, .ddbc-feature-snippet__heading")
        ?.textContent?.replace(/\s+/g, " ")
        .trim();
      if (!heading) continue;
      const body = snip
        .querySelector(".ct-feature-snippet__content, .ddbc-feature-snippet__content")
        ?.textContent?.replace(/\s+/g, " ")
        .trim() || "";
      const isLegacy = /\blegacy\b/i.test(heading) || Boolean(snip.querySelector('[class*="legacy" i]'));
      const diceMatch = body.match(/\b(\d+d\d+(?:\s*[+-]\s*\d+)?)\b/i);
      features.push({
        name: heading,
        source: "Feature",
        isLegacy,
        description: body.slice(0, 260),
        diceFormula: diceMatch ? diceMatch[1] : "",
      });
    }
    return features;
  }

  /**
   * Layer 2: Live DOM extraction of the full D&D Beyond character sheet.
   * Never clicks tabs or awaits timers in background tabs so Chrome timer
   * throttling can never stall syncing from Foundry VTT or Roll20.
   */
  async function scrapeDdbLiveDom({ allowTabClicks = false } = {}) {
    const characterId = (window.location.pathname.match(/\/characters\/(\d+)/) || [])[1] || null;

    // 1. Character Name
    let characterName = null;
    for (const sel of [
      ".ddbc-character-tidbits__heading h1",
      '[class*="character-tidbits__heading"] h1',
      '[data-testid="character-name"]',
      ".ct-character-tidbits__heading h1",
    ]) {
      const el = document.querySelector(sel);
      if (el?.textContent?.trim()) {
        characterName = el.textContent.trim();
        break;
      }
    }

    // 2. Species, Classes & Level
    const species =
      document.querySelector(".ddbc-character-summary__race, .ct-character-summary__race")?.textContent?.trim() ||
      null;
    const classesText =
      document.querySelector(".ddbc-character-summary__classes, .ct-character-summary__classes")?.textContent?.trim() ||
      null;

    let level = null;
    for (const sel of [
      ".ddbc-character-progression-summary__level",
      '[class*="progression-summary__level"]',
      ".ct-character-progression-summary__level",
    ]) {
      const el = document.querySelector(sel);
      const match = el?.textContent?.match(/(\d{1,2})/);
      if (match) {
        const parsed = parseInt(match[1], 10);
        if (parsed >= 1 && parsed <= 20) {
          level = parsed;
          break;
        }
      }
    }
    if (level === null) {
      const xpEl = document.querySelector(
        ".ddbc-character-progression-summary__xp-bar .ddbc-xp-bar__item--cur .ddbc-xp-bar__label, .ct-character-progression-summary__xp-bar .ct-xp-bar__item--cur .ct-xp-bar__label"
      );
      const xpMatch = xpEl?.textContent?.match(/(\d{1,2})/);
      if (xpMatch) {
        let parsed = parseInt(xpMatch[1], 10);
        if (parsed === 19) {
          const xpData =
            document.querySelector(
              ".ddbc-character-progression-summary__xp-bar .ddbc-character-progression-summary__xp-data"
            )?.textContent?.trim() || "";
          if (xpData === "355,000 / 355,000 XP") parsed = 20;
        }
        if (parsed >= 1 && parsed <= 20) level = parsed;
      }
    }

    // 3. AC, Proficiency Bonus, Speed, Initiative, HP
    const ac = parseSignedInt(
      document.querySelector(
        ".ct-armor-class-box__value, .ddbc-armor-class-box__value, .ct-combat-mobile__extra--ac .ct-combat-mobile__extra-value, .ddbc-combat-mobile__extra--ac .ddbc-combat-mobile__extra-value"
      )?.textContent
    );
    const pb = parseSignedInt(
      document.querySelector(
        ".ct-proficiency-bonus-box__value, .ddbc-proficiency-bonus-box__value, .ct-combat-mobile__extra--proficiency .ct-combat-mobile__extra-value, .ddbc-combat-mobile__extra--proficiency .ddbc-combat-mobile__extra-value"
      )?.textContent
    );
    const speed = parseSignedInt(
      document.querySelector(
        ".ct-speed-box__box-value .ct-distance-number__number, .ddbc-speed-box__box-value .ddbc-distance-number__number, .ct-speed-box .ct-speed-box__box-value, .ct-combat-mobile__extra--speed .ct-combat-mobile__extra-value, .ddbc-combat-mobile__extra--speed .ddbc-combat-mobile__extra-value"
      )?.textContent
    );

    const initEl = document.querySelector(
      ".ct-combat__summary-group--initiative span[class*='styles_numberDisplay'], .ct-combat-tablet__extra--initiative span[class*='styles_numberDisplay'], .ddbc-initiative-box__value, .ct-initiative-box__value"
    );
    const initiativeBonus = parseSignedInt(initEl?.textContent);
    const initiativeAdvantage = Boolean(
      document.querySelector(
        ".ct-combat__summary-group--initiative div[class*='styles_advantage'], .ct-combat-tablet__extra--initiative div[class*='styles_advantage']"
      )
    );

    let hpCurrent = null;
    let hpMax = null;
    let hpTemp = 0;
    const hpItems = document.querySelectorAll(".ct-health-summary__hp-item, .ddbc-health-summary__hp-item");
    for (const item of hpItems) {
      const lbl = (item.querySelector(".ct-health-summary__hp-item-label, .ddbc-health-summary__hp-item-label")?.textContent || "").toUpperCase();
      const val = parseSignedInt(
        item.querySelector(".ct-health-summary__hp-number, .ddbc-health-summary__hp-number, input")?.value ||
          item.querySelector(".ct-health-summary__hp-number, .ddbc-health-summary__hp-number")?.textContent
      );
      if (val === null) continue;
      if (lbl.includes("CURRENT")) hpCurrent = val;
      else if (lbl.includes("MAX")) hpMax = val;
      else if (lbl.includes("TEMP")) hpTemp = val;
    }

    // 4. All 6 Ability Scores & Modifiers (desktop + tablet + mobile responsive layouts)
    const abilities = [];
    const abilityCards = document.querySelectorAll(
      ".ct-quick-info__ability, .ddbc-quick-info__ability, .ct-main-tablet__ability, .ddbc-main-tablet__ability, .ct-main-mobile__ability, .ddbc-main-mobile__ability, .ddbc-ability-summary, .ct-ability-summary"
    );
    const seenAbbrs = new Set();
    for (const card of abilityCards) {
      const abbrRaw =
        card.querySelector(".ddbc-ability-summary__abbr, .ct-ability-summary__abbr")?.textContent?.trim().toUpperCase() ||
        "";
      const labelRaw =
        card.querySelector(".ddbc-ability-summary__label, .ct-ability-summary__label")?.textContent?.trim().toUpperCase() ||
        (card.textContent || "").toUpperCase();
      const abbr =
        ABBR_TO_NAME[abbrRaw]
          ? abbrRaw
          : Object.keys(ABBR_TO_NAME).find(
              (k) => labelRaw.includes(ABBR_TO_NAME[k].toUpperCase()) || new RegExp(`\\b${k}\\b`).test(labelRaw)
            );
      if (!abbr || seenAbbrs.has(abbr)) continue;

      const primaryText =
        card.querySelector(".ddbc-ability-summary__primary, .ct-ability-summary__primary")?.textContent?.trim() || "";
      const secondaryText =
        card.querySelector(".ddbc-ability-summary__secondary, .ct-ability-summary__secondary")?.textContent?.trim() || "";

      let score = null;
      let mod = null;
      if (/^[+-]\s*\d+$/.test(primaryText.replace(/[−–]/g, "-"))) {
        mod = parseSignedInt(primaryText);
        score = parseSignedInt(secondaryText);
      } else if (/^[+-]\s*\d+$/.test(secondaryText.replace(/[−–]/g, "-"))) {
        score = parseSignedInt(primaryText);
        mod = parseSignedInt(secondaryText);
      } else {
        const p = parseSignedInt(primaryText);
        const s = parseSignedInt(secondaryText);
        if (p !== null && s !== null) {
          score = Math.max(p, s);
          mod = Math.min(p, s);
        }
      }
      if (score !== null && score >= 1 && score <= 30) {
        seenAbbrs.add(abbr);
        abilities.push({
          abbr,
          name: ABBR_TO_NAME[abbr],
          score,
          mod: mod !== null ? mod : Math.floor((score - 10) / 2),
        });
      }
    }

    // 5. All 6 Saving Throws
    const saves = [];
    const saveRows = document.querySelectorAll(
      ".ct-saving-throws-summary__ability, .ddbc-saving-throws-summary__ability"
    );
    for (const row of saveRows) {
      const abbrRaw =
        row
          .querySelector(
            ".ct-saving-throws-summary__ability-name abbr, .ddbc-saving-throws-summary__ability-name abbr, .ct-saving-throws-summary__ability-name, .ddbc-saving-throws-summary__ability-name"
          )
          ?.textContent?.trim()
          .toUpperCase()
          .slice(0, 3) || "";
      if (!ABBR_TO_NAME[abbrRaw]) continue;
      const bonus = parseSignedInt(
        row.querySelector(
          ".ct-saving-throws-summary__ability-modifier, .ddbc-saving-throws-summary__ability-modifier"
        )?.textContent
      );
      const profTitle =
        row
          .querySelector(
            ".ct-saving-throws-summary__ability-proficiency [data-original-title], .ddbc-saving-throws-summary__ability-proficiency [data-original-title], .ddbc-saving-throws-summary__ability-proficiency [title]"
          )
          ?.getAttribute("data-original-title") || "";
      const proficient = /proficient/i.test(profTitle) && !/not proficient/i.test(profTitle);
      if (bonus !== null) {
        saves.push({ abbr: abbrRaw, name: ABBR_TO_NAME[abbrRaw], bonus, proficient });
      }
    }

    // 6. All 18 Skills
    const skills = [];
    const skillRows = document.querySelectorAll(".ct-skills__item, .ddbc-skills__item");
    for (const row of skillRows) {
      const skillName = row
        .querySelector(".ct-skills__col--skill, .ddbc-skills__col--skill")
        ?.textContent?.trim();
      if (!skillName) continue;
      const bonus = parseSignedInt(
        row.querySelector(".ct-skills__col--modifier, .ddbc-skills__col--modifier")?.textContent
      );
      const profTitle =
        row
          .querySelector(".ct-skills__col--proficiency [data-original-title], .ddbc-skills__col--proficiency [data-original-title], .ct-skills__col--proficiency [title]")
          ?.getAttribute("data-original-title") ||
        row.querySelector(".ct-skills__col--proficiency [aria-label]")?.getAttribute("aria-label") ||
        "";
      const expertise = /expertise/i.test(profTitle);
      const proficient = expertise || (/proficient/i.test(profTitle) && !/not proficient/i.test(profTitle));
      if (bonus !== null) {
        skills.push({ name: skillName, bonus, proficient, expertise });
      }
    }

    // 7. Non-destructive quick scan of Actions, Spells & Features tabs
    // ONLY click hidden DDB tabs when explicitly requested on a visible foreground tab
    let weapons = scrapeVisibleAttacks();
    let spellScan = scrapeVisibleSpells();
    let features = scrapeVisibleFeatures();

    const canClickTabs =
      allowTabClicks &&
      typeof document.visibilityState === "string" &&
      document.visibilityState === "visible";

    const tabButtons = canClickTabs
      ? Array.from(
          document.querySelectorAll(
            '.ct-primary-box__tab, .ddbc-primary-box__tab, [class*="primary-box"] nav button, [class*="primary-box"] [role="tab"]'
          )
        )
      : [];
    if (tabButtons.length > 0) {
      const originalActive =
        tabButtons.find(
          (b) =>
            b.getAttribute("aria-selected") === "true" ||
            /active|selected/i.test(b.className || "")
        ) || null;
      const findTab = (re) =>
        tabButtons.find((b) => re.test((b.textContent || "").trim()));

      try {
        if (weapons.length === 0) {
          const actionsTab = findTab(/^actions$/i);
          if (actionsTab) {
            actionsTab.click();
            await sleep(65);
            weapons = scrapeVisibleAttacks();
          }
        }
        if (spellScan.spells.length === 0) {
          const spellsTab = findTab(/^spells$/i);
          if (spellsTab) {
            spellsTab.click();
            await sleep(65);
            spellScan = scrapeVisibleSpells();
          }
        }
        if (features.length === 0) {
          const featuresTab = findTab(/features/i);
          if (featuresTab) {
            featuresTab.click();
            await sleep(65);
            features = scrapeVisibleFeatures();
          }
        }
      } finally {
        if (originalActive) {
          try {
            originalActive.click();
          } catch {
            // Ignore restore click error
          }
        }
      }
    }

    const avatarEl = document.querySelector(
      ".ddbc-character-avatar__portrait, .ct-character-tidbits__avatar, img[class*='avatar']"
    );
    let avatarUrl = avatarEl?.getAttribute("src") || null;
    if (!avatarUrl && avatarEl) {
      const bg = window.getComputedStyle?.(avatarEl)?.backgroundImage || "";
      const bgMatch = bg.match(/url\(["']?([^"')]+)["']?\)/i);
      if (bgMatch) avatarUrl = bgMatch[1];
    }

    return {
      characterId,
      characterName,
      avatarUrl,
      species,
      classesText,
      level,
      ac,
      pb,
      speed,
      hp:
        hpCurrent !== null || hpMax !== null
          ? { current: hpCurrent ?? hpMax ?? 0, max: hpMax ?? hpCurrent ?? 0, temp: hpTemp }
          : null,
      initiativeBonus,
      initiativeAdvantage,
      spellAttackBonus: spellScan.spellAttackBonus,
      spellSaveDC: spellScan.spellSaveDC,
      abilities,
      saves,
      skills,
      weapons,
      spells: spellScan.spells,
      features,
    };
  }

  /**
   * Merges Character Service v5 API data with Live DOM computed data.
   * Live DOM wins on computed modifiers (abilities, saves, skills, initiative, AC, weapon toHit/damage,
   * spell attack/save DC), while API enriches full spell/weapon/feature metadata and `isLegacy` flags.
   */
  function mergeApiAndDom(apiData, domData) {
    const a = apiData || {};
    const d = domData || {};

    const abilities =
      d.abilities && d.abilities.length >= 6
        ? d.abilities
        : d.abilities && d.abilities.length > 0
          ? d.abilities
          : a.abilities || [];
    const finalModByAbbr = Object.fromEntries(abilities.map((ab) => [ab.abbr, ab.mod]));

    // Merge weapons: start with API equipped weapons, enrich/add from DOM computed rows (matching by custom OR base name)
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

    // Reconcile un-DOM-merged API weapon modifiers against final DOM abilities (e.g. Belt of Giant Strength)
    const mergedWeapons = Array.from(weaponMap.values()).map((w) => {
      const copy = { ...w };
      const wasDomMerged = copy._domMerged;
      delete copy._domMerged;
      if (!wasDomMerged && !copy.isSaveAction && copy.abilityKey && finalModByAbbr[copy.abilityKey] !== undefined) {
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

    // Merge spells: start with API spells, enrich/add from DOM rows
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

    return {
      syncedAt: new Date().toISOString(),
      characterId: d.characterId || a.characterId || null,
      characterName: d.characterName || a.characterName || null,
      avatarUrl: a.avatarUrl || d.avatarUrl || null,
      species: d.species || a.species || null,
      classes: Array.isArray(a.classes) ? a.classes : [],
      classesText: d.classesText || a.classesText || null,
      level: d.level || a.level || null,
      ac: d.ac ?? null,
      pb: d.pb || a.pb || null,
      speed: d.speed ?? null,
      hp: d.hp || null,
      initiativeBonus: d.initiativeBonus ?? null,
      initiativeAdvantage: Boolean(d.initiativeAdvantage),
      spellcastingAbility: a.spellcastingAbility || null,
      spellAttackBonus: d.spellAttackBonus ?? null,
      spellSaveDC: d.spellSaveDC ?? null,
      abilities,
      saves: d.saves || [],
      skills: d.skills || [],
      weapons: mergedWeapons,
      spells: Array.from(spellMap.values()),
      features: Array.from(featureMap.values()),
      syncSources: {
        api: Boolean(apiData),
        dom: Boolean(domData),
      },
    };
  }

  async function scrapeFullDdbSheet() {
    const characterId = (window.location.pathname.match(/\/characters\/(\d+)/) || [])[1] || null;
    const apiData = await fetchDdbCharacterApi(characterId).catch(() => null);
    const needTabClicks =
      document.visibilityState === "visible" &&
      (!apiData || (!apiData.weapons?.length && !apiData.spells?.length));
    const domData = await scrapeDdbLiveDom({ allowTabClicks: needTabClicks }).catch(() => null);
    const rawSheet = mergeApiAndDom(apiData, domData);
    const castAbbr = rawSheet.spellcastingAbility || "INT";
    const castObj = (rawSheet.abilities || []).find((a) => a.abbr === castAbbr);
    const intObj = (rawSheet.abilities || []).find((a) => a.abbr === "INT");
    return {
      found: {
        characterName: rawSheet.characterName,
        level: rawSheet.level,
        spellAbility: castAbbr,
        spellScore: castObj?.score ?? intObj?.score ?? null,
        intScore: intObj?.score ?? null,
      },
      rawSheet,
    };
  }

  chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
    if (!req || typeof req !== "object") return false;

    if (req.type === "SCRAPE_DDB_DOM") {
      scrapeDdbLiveDom({ allowTabClicks: false })
        .then((domData) => sendResponse({ ok: true, domData }))
        .catch((err) =>
          sendResponse({ ok: false, reason: "SCRAPE_DOM_ERROR", detail: String(err) })
        );
      return true;
    }

    if (req.type === "SCRAPE_DDB_SHEET" || req.type === "SCRAPE_DDB_STATS") {
      scrapeFullDdbSheet()
        .then((result) => sendResponse({ ok: true, ...result }))
        .catch((err) =>
          sendResponse({ ok: false, reason: "SCRAPE_ERROR", detail: String(err) })
        );
      return true;
    }

    return false;
  });

  function mountFloatingDrawer() {
    if (!/\/characters\/\d+(?:[/?#]|$)/i.test(window.location.pathname)) {
      return;
    }
    const prevDrawer = document.getElementById("reroll-b20-drawer");
    const wasOpen = prevDrawer?.style?.display === "block";
    document.getElementById("bladesinger-beta-launcher")?.remove();
    document.getElementById("bladesinger-beta-drawer")?.remove();
    document.getElementById("reroll-b20-launcher")?.remove();
    prevDrawer?.remove();

    const launcher = document.createElement("button");
    launcher.id = "reroll-b20-launcher";
    launcher.type = "button";
    launcher.textContent = wasOpen ? "Close REROLL" : "REROLL · beyond20";
    Object.assign(launcher.style, {
      position: "fixed",
      right: "18px",
      bottom: "18px",
      zIndex: "2147483640",
      padding: "9px 14px",
      borderRadius: "999px",
      border: "1px solid #e4ba5c",
      background: "linear-gradient(135deg, #1b2248, #2b3872)",
      color: "#f8f4e8",
      fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
      fontSize: "12px",
      fontWeight: "600",
      letterSpacing: "0.02em",
      cursor: "pointer",
      boxShadow: "0 8px 24px rgba(8, 12, 32, 0.45)",
    });

    const drawer = document.createElement("div");
    drawer.id = "reroll-b20-drawer";
    Object.assign(drawer.style, {
      position: "fixed",
      right: "18px",
      bottom: "62px",
      width: "412px",
      height: "650px",
      maxHeight: "calc(100vh - 84px)",
      maxWidth: "calc(100vw - 36px)",
      zIndex: "2147483640",
      display: wasOpen ? "block" : "none",
      borderRadius: "14px",
      overflow: "hidden",
      border: "1px solid rgba(228, 186, 92, 0.55)",
      boxShadow: "0 18px 48px rgba(4, 8, 24, 0.65)",
      background: "#0f1324",
    });

    const iframe = document.createElement("iframe");
    iframe.src = chrome.runtime.getURL("src/panel.html") + "?embed=1";
    iframe.title = "REROLL for beyond20";
    Object.assign(iframe.style, {
      width: "100%",
      height: "100%",
      border: "0",
      display: "block",
    });

    drawer.appendChild(iframe);
    document.body.appendChild(drawer);
    document.body.appendChild(launcher);

    let open = wasOpen;
    launcher.addEventListener("click", () => {
      open = !open;
      drawer.style.display = open ? "block" : "none";
      launcher.textContent = open ? "Close REROLL" : "REROLL · beyond20";
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountFloatingDrawer, {
      once: true,
    });
  } else {
    mountFloatingDrawer();
  }
})();
