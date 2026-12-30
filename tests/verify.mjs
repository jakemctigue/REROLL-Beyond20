import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CHROMATIC_DAMAGE_TYPES,
  DAMAGE_FLAGS,
  ROLL_MODES,
  buildFoundryRollData,
  cleanRangeText,
  computeBladesingerStats,
  computeCharacterStats,
  formatDamageRoll,
  formatOrdinal,
  macroToFoundryPayload,
  parseDefaultTemplateMacro,
  renderBeyond20FoundryCardHtml,
  renderBeyond20FoundryRollSpan,
  renderFoundryTooltipHtml,
  rollChromaticOrbDice,
  rollCheckD20,
  rollD20,
  rollD20Check,
  rollDamageDie,
  rollParsedDamage,
  rollSheetFeature,
  rollSheetSpell,
  rollSpell,
  rollWeaponAttack,
  transformBeyond20FvttRequest,
  transformBeyond20Macro,
  transformBeyond20OglMacro,
} from "../src/dice-engine.mjs";
import { postPayloadToFoundry } from "../src/fvtt-page.js";
import {
  extractDdbCharacterId,
  fetchDdbCharacterApi,
  mergeApiAndDom,
  parseDdbCharacterApiData,
} from "../src/ddb-sync.mjs";
import {
  GRIM_HOLLOW_2024_WEAPONS,
  PHB_2024_WEAPONS,
  SKILLS_2025,
  buildDefaultSheet,
  buildWeaponFromArmory,
  findArmoryWeapon,
  normalizeSyncedSheet,
} from "../src/rules-2025.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function assertBalanced(str, context) {
  let sq = 0;
  let cu = 0;
  let pa = 0;
  for (const ch of str) {
    if (ch === "[") sq++;
    else if (ch === "]") sq--;
    else if (ch === "{") cu++;
    else if (ch === "}") cu--;
    else if (ch === "(") pa++;
    else if (ch === ")") pa--;
    assert.ok(sq >= 0, `Unmatched ']' in ${context}: ${str}`);
    assert.ok(cu >= 0, `Unmatched '}' in ${context}: ${str}`);
    assert.ok(pa >= 0, `Unmatched ')' in ${context}: ${str}`);
  }
  assert.equal(sq, 0, `Unbalanced brackets [] in ${context}: ${str}`);
  assert.equal(cu, 0, `Unbalanced braces {} in ${context}: ${str}`);
  assert.equal(pa, 0, `Unbalanced parens () in ${context}: ${str}`);
}

const BANNED_TOKENS = [
  "&{template:atkdmg}",
  "[INT+PB]",
  "[BLESS]",
  "{{desc=",
  "{{crit1=",
  "CRITICAL HIT",
  "(Crit)",
  "[[ [[",
  "~",
  "kh",
  "1d0",
  "1d0cs0cf2",
  "Legacy •",
  "Attack Type",
  "{{Reach=",
  "ft.Reach",
  "Effects=Bladesong",
];

function assertCleanMacro(macro, ctx) {
  assert.ok(!/[\r\n]/.test(macro), `Macro contains newline in ${ctx}`);
  assert.ok(macro.includes("&{template:default}"), `Missing &{template:default} in ${ctx}: ${macro}`);
  assertBalanced(macro, ctx);
  for (const banned of BANNED_TOKENS) {
    assert.ok(!macro.includes(banned), `Macro must not contain '${banned}' in ${ctx}: ${macro}`);
  }
}

// 1. Manifest V3 v0.8.2-beta (REROLL for beyond20) & PNG Icons validation
{
  const manifestPath = path.join(rootDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.manifest_version, 3, "manifest_version must be 3");
  assert.equal(manifest.name, "REROLL for beyond20", "manifest.name must be REROLL for beyond20");
  assert.equal(manifest.version, "0.8.2", "manifest.version must be 0.8.2");
  assert.equal(manifest.version_name, "0.8.2-beta", "manifest.version_name must be 0.8.2-beta");
  assert.match(manifest.version, /^\d+(\.\d+){0,3}$/, "MV3 version must be numeric dot-separated");
  assert.ok(
    (manifest.permissions || []).includes("scripting"),
    "manifest.json permissions must include scripting for Roll20, Foundry VTT & DDB tab auto-attach"
  );
  assert.ok(
    (manifest.content_scripts || []).some(
      (cs) =>
        (cs.js || []).includes("src/roll20-content.js") &&
        (cs.matches || []).includes("*://*.roll20.net/editor*") &&
        (cs.matches || []).includes("*://1199271093882589195.discordsays.com/*")
    ),
    "manifest.json content_scripts must match *://*.roll20.net/editor* and Discord Activity Roll20 frames"
  );
  assert.ok(
    (manifest.content_scripts || []).some((cs) => (cs.js || []).includes("src/fvtt-content.js")),
    "manifest.json content_scripts must include src/fvtt-content.js"
  );
  assert.ok(
    (manifest.content_scripts || []).some(
      (cs) =>
        (cs.js || []).includes("src/ddb-content.js") &&
        (cs.matches || []).includes("*://*.dndbeyond.com/*characters/*")
    ),
    "manifest.json content_scripts must match *://*.dndbeyond.com/*characters/* for profile & campaign character URLs"
  );
  assert.ok(
    (manifest.web_accessible_resources?.[0]?.resources || []).includes("src/rules-2025.mjs"),
    "manifest.json web_accessible_resources must include src/rules-2025.mjs"
  );
  assert.ok(
    (manifest.web_accessible_resources?.[0]?.resources || []).includes("src/ddb-sync.mjs"),
    "manifest.json web_accessible_resources must include src/ddb-sync.mjs"
  );
  assert.ok(
    (manifest.web_accessible_resources?.[0]?.resources || []).includes("src/fvtt-page.js"),
    "manifest.json web_accessible_resources must include src/fvtt-page.js"
  );
  const warMatches = manifest.web_accessible_resources?.[0]?.matches || [];
  assert.ok(
    warMatches.includes("*://*/*") || warMatches.includes("*://app.roll20.net/*"),
    "manifest.json web_accessible_resources must cover Roll20 and Foundry VTT hosts"
  );

  const referencedPaths = [
    manifest.background?.service_worker,
    manifest.action?.default_popup,
    manifest.side_panel?.default_path,
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {}),
    ...(manifest.content_scripts || []).flatMap((cs) => cs.js || []),
    ...(manifest.web_accessible_resources || []).flatMap((war) => war.resources || []),
  ].filter(Boolean);

  for (const rel of referencedPaths) {
    const abs = path.join(rootDir, rel);
    assert.ok(fs.existsSync(abs), `Missing manifest-referenced file: ${rel}`);
    if (rel.endsWith(".png")) {
      const buf = fs.readFileSync(abs);
      assert.equal(buf[0], 0x89, `${rel} invalid PNG byte 0`);
      assert.equal(buf[1], 0x50, `${rel} invalid PNG byte 1`);
      assert.equal(buf[2], 0x4e, `${rel} invalid PNG byte 2`);
      assert.equal(buf[3], 0x47, `${rel} invalid PNG byte 3`);
    }
  }
  console.log("[PASS] Manifest V3 v0.8.2-beta (REROLL for beyond20) structure, Roll20, D&D Beyond & Foundry VTT scripts, web_accessible_resources, and PNG icons verified.");
}

// 2. Monte Carlo verification: Best-of-2 d20, Uncapped Best-of-3 Damage, 100% Chromatic Orb Doubles
{
  const TRIALS = 20000;

  // d20 = Best of 2 (theoretical: P(=== 20) = 39/400 = 9.75%, mean = 13.825)
  let d20Sum = 0;
  let d20Twenties = 0;
  for (let i = 0; i < TRIALS; i++) {
    const v = rollD20();
    assert.ok(v >= 1 && v <= 20, `d20 out of range: ${v}`);
    d20Sum += v;
    if (v === 20) d20Twenties++;
  }
  const d20CritPct = (d20Twenties / TRIALS) * 100;
  const d20Mean = d20Sum / TRIALS;
  assert.ok(
    Math.abs(d20CritPct - 9.75) <= 1.2,
    `Best-of-2 d20 P(===20) out of bounds (expected ~9.75%): ${d20CritPct.toFixed(2)}%`
  );
  assert.ok(
    Math.abs(d20Mean - 13.825) <= 0.18,
    `Best-of-2 d20 mean out of bounds (expected ~13.825): ${d20Mean.toFixed(3)}`
  );

  // Saves & Checks d20 = Best of 3 (theoretical: P(=== 20) = 14.2625%, mean = 15.4875)
  let chkSum = 0;
  let chkTwenties = 0;
  for (let i = 0; i < TRIALS; i++) {
    const v = rollCheckD20();
    assert.ok(v >= 1 && v <= 20, `check d20 out of range: ${v}`);
    chkSum += v;
    if (v === 20) chkTwenties++;
  }
  const chkCritPct = (chkTwenties / TRIALS) * 100;
  const chkMean = chkSum / TRIALS;
  assert.ok(
    Math.abs(chkCritPct - 14.2625) <= 1.3,
    `Best-of-3 check d20 P(===20) out of bounds (expected ~14.26%): ${chkCritPct.toFixed(2)}%`
  );
  assert.ok(
    Math.abs(chkMean - 15.4875) <= 0.18,
    `Best-of-3 check d20 mean out of bounds (expected ~15.49): ${chkMean.toFixed(3)}`
  );

  // Damage dice = Uncapped Best of 3: P(=== N) = 1 - ((N - 1) / N)^3
  const expectedMaxPct = { 6: 42.13, 8: 33.01, 10: 27.1, 12: 22.97 };
  const dmgSummary = [];
  for (const sides of [6, 8, 10, 12]) {
    let hitsMax = 0;
    for (let i = 0; i < TRIALS; i++) {
      const v = rollDamageDie(sides);
      assert.ok(v >= 1 && v <= sides, `d${sides} out of range: ${v}`);
      if (v === sides) hitsMax++;
    }
    const pct = (hitsMax / TRIALS) * 100;
    assert.ok(
      Math.abs(pct - expectedMaxPct[sides]) <= 1.5,
      `Uncapped best-of-3 d${sides} P(===${sides}) out of bounds (expected ~${expectedMaxPct[sides]}%): ${pct.toFixed(2)}%`
    );
    dmgSummary.push(`3d${sides}=${sides}(${pct.toFixed(1)}%)`);
  }

  // Chromatic Orb 100% guaranteed doubles across Slots 1–9 (2,000 trials each)
  for (let slot = 1; slot <= 9; slot++) {
    for (let i = 0; i < 2000; i++) {
      const orb = rollChromaticOrbDice(slot, { sortDice: i % 2 === 0 });
      assert.equal(orb.dice.length, 2 + slot, `Expected ${2 + slot} dice at slot ${slot}`);
      for (const d of orb.dice) assert.ok(d >= 1 && d <= 8, `Orb d8 out of range: ${d}`);
      assert.ok(
        new Set(orb.dice).size < orb.dice.length,
        `Chromatic Orb slot ${slot} missing doubles: ${JSON.stringify(orb.dice)}`
      );
    }
  }

  console.log(
    `[PASS] Monte Carlo verified: atk best-of-2 d20 (mean=${d20Mean.toFixed(2)}, P(20)=${d20CritPct.toFixed(2)}%), save/chk best-of-3 d20 (mean=${chkMean.toFixed(2)}, P(20)=${chkCritPct.toFixed(2)}%), uncapped best-of-3 ${dmgSummary.join(", ")}, Chromatic Orb doubles=100.0% (18,000 casts).`
  );
}

// 3. Single-die display on d20s & damage rolls, forced Crits (NOT best-of-2), and 2025 core spells
{
  const stats = computeBladesingerStats({ level: 4, intScore: 18, focusBonus: 0, damageBonus: 0 });

  // Normal mode & Crit mode MUST emit 1 single d20 box (no `|`) and single face `(N)` inside tooltip
  for (let i = 0; i < 200; i++) {
    const norm = rollSpell({ spellId: "fire_bolt", stats, mode: "normal" });
    assertCleanMacro(norm.macro, "fire_bolt normal");
    assert.equal(norm.attack.rolls.length, 1, "Normal mode must emit 1 d20 box");
    assert.ok(!norm.attack.attackRowExpr.includes("|"), "Normal mode must not have '|'");
    assert.match(
      norm.attack.attackRowExpr,
      /^\{\[\[ -?\d+ \[1d20 \+ 6\] = \(\d+\) \+ 6\]\]\}$/,
      `Single-die d20 format mismatch: ${norm.attack.attackRowExpr}`
    );

    const crit = rollSpell({ spellId: "poison_spray", stats, mode: "crit1" });
    assertCleanMacro(crit.macro, "poison_spray crit1");
    assert.equal(crit.attack.rolls.length, 1, "Crit mode must emit 1 d20 box");
    assert.equal(crit.attack.winningDie, 20, "Forced crit must always be 20");
    assert.equal(crit.isCrit, true);
    assert.ok(crit.macro.includes("{{Source=Necromancy Cantrip}}"), "Poison Spray must be 2025 Necromancy Cantrip");
    assert.ok(crit.macro.includes("{{Range=30ft.}}"), "Poison Spray must be 2025 30ft. range");
    assert.ok(
      crit.macro.includes("{{Poison Spray={[[ 26 [1d20 + 6] = (20) + 6]]}}}"),
      `Crit must show clean single (20) without 1d0cs formula: ${crit.macro}`
    );
    assert.ok(crit.macro.includes("{{Poison Critical Damage="), "Poison Spray crit must include Poison Critical Damage");
  }

  // Saves & Checks: Best of 3 d20 on non-crit, AND Crit modes work on saves & ability checks!
  let checkRollSum = 0;
  for (let i = 0; i < 3000; i++) {
    const r = rollD20Check({
      title: "Arcana (+6)",
      bonus: 6,
      characterName: "Sassette",
      mode: "normal",
    });
    assertCleanMacro(r.macro, "rollD20Check normal");
    assert.equal(r.attack.rolls.length, 1, "Normal check must emit 1 single d20 box");
    assert.equal(r.attack.artificialCrit, false);
    assert.ok(!r.macro.includes("|"), `Normal check must not contain '|': ${r.macro}`);
    assert.match(
      r.attack.attackRowExpr,
      /^\{\[\[ \d+ \[1d20 \+ 6\] = \(\d+\) \+ 6\]\]\}$/,
      `Save/check must show single die roll: ${r.attack.attackRowExpr}`
    );
    checkRollSum += r.attack.winningDie;
  }
  const checkRollMean = checkRollSum / 3000;
  assert.ok(
    Math.abs(checkRollMean - 15.4875) <= 0.35,
    `rollD20Check mean out of bounds for Best-of-3 d20 (expected ~15.49): ${checkRollMean.toFixed(2)}`
  );

  // Crit modes on Saves & Ability Checks
  const saveCrit1 = rollD20Check({ title: "Constitution Save (+6)", bonus: 6, characterName: "Sassette", mode: "crit1" });
  assertCleanMacro(saveCrit1.macro, "save crit1");
  assert.equal(saveCrit1.attack.winningDie, 20);
  assert.equal(saveCrit1.attack.artificialCrit, true);
  assert.ok(saveCrit1.macro.includes("{{Constitution Save (+6)={[[ 26 [1d20 + 6] = (20) + 6]]}}}"));

  const checkCrit2 = rollD20Check({ title: "Intelligence (+4)", bonus: 4, characterName: "Sassette", mode: "crit2" });
  assertCleanMacro(checkCrit2.macro, "ability check crit2");
  assert.equal(checkCrit2.attack.rolls.length, 2);
  assert.equal(checkCrit2.attack.rolls[0].die, 20);
  assert.equal(checkCrit2.attack.rolls[0].discarded, false);
  assert.equal(checkCrit2.attack.rolls[1].discarded, true);
  assert.ok(checkCrit2.attack.attackRowExpr.startsWith("{[[ 24 [1d20 + 4] = (20) + 4]]} | [["), `Kept {20} must be first: ${checkCrit2.attack.attackRowExpr}`);

  // Range cleaning checks
  assert.equal(cleanRangeText("5ft.Reach"), "5ft.");
  assert.equal(cleanRangeText("120 ft. Ranged"), "120ft.");
  assert.equal(cleanRangeText("Self15ft. Cone"), "Self (15ft. Cone)");

  // Damage expanded tooltips show 1 die face per nominal die (never 3 underlying dice)
  const d1 = rollParsedDamage("1d10");
  assert.match(d1.expr, /^\[\[ \d+ \[1d10\] = \(\d+\)\]\]$/, `1d10 must show 1 face: ${d1.expr}`);

  const d2 = rollParsedDamage("1d8 + 4");
  assert.match(d2.expr, /^\[\[ \d+ \[1d8 \+ 4\] = \(\d+\) \+ 4\]\]$/, `1d8 + 4 must show 1 face + 4: ${d2.expr}`);

  const d3 = rollParsedDamage("2d6 + 3");
  assert.match(d3.expr, /^\[\[ \d+ \[2d6 \+ 3\] = \(\d+ \+ \d+\) \+ 3\]\]$/, `2d6 + 3 must show 2 faces + 3: ${d3.expr}`);

  // All 8 ROLL_MODES across core 2025 spells and damageBonus [0, 4]
  let coreChecked = 0;
  for (const spellId of ["fire_bolt", "poison_spray", "chromatic_orb"]) {
    for (const level of [1, 5, 11, 17]) {
      for (const dmgMod of [0, 4]) {
        const s = computeBladesingerStats({ level, intScore: 18, damageBonus: dmgMod });
        for (const { id: mode } of ROLL_MODES) {
          const slotLevel = spellId === "chromatic_orb" ? ((level % 9) + 1) : 1;
          const res = rollSpell({
            spellId,
            stats: s,
            characterName: "Sassette",
            mode,
            slotLevel,
            damageType: CHROMATIC_DAMAGE_TYPES[level % CHROMATIC_DAMAGE_TYPES.length],
            bless: coreChecked % 2 === 0,
          });
          const ctx = `core ${spellId} L${level} dmgMod=${dmgMod} ${mode}`;
          assertCleanMacro(res.macro, ctx);
          // Kept roll is always first in advantage / crit2 / elven / disadvantage
          if (mode === "advantage" || mode === "crit2" || mode === "elven" || mode === "disadvantage") {
            assert.equal(res.attack.rolls[0].discarded, false, `First roll must be kept in ${ctx}`);
            assert.ok(res.attack.attackRowExpr.startsWith("{[["), `Kept box must be first in ${ctx}: ${res.attack.attackRowExpr}`);
          }
          // Every d20 box in every mode shows a single integer face inside `(...)`
          for (const r of res.attack.rolls) {
            assert.match(
              r.expr,
              /\[1d20[^\]]*\] = \(\d+\)/,
              `Every d20 box must show a single die face in ${ctx}: ${r.expr}`
            );
          }
          // Damage row matches expected modifier display
          const expectedDmg = formatDamageRoll(res.damageDice, res.sides, dmgMod);
          assert.ok(res.macro.includes(`{{${res.damageType} Damage=${expectedDmg}}}`), `Bad damage row in ${ctx}`);
          if (res.isCrit) {
            const expectedCrit = formatDamageRoll(res.critDice, res.sides, 0);
            assert.ok(
              res.macro.includes(`{{${res.damageType} Critical Damage=${expectedCrit}}}`),
              `Bad critical damage row in ${ctx}`
            );
          } else {
            assert.ok(!res.macro.includes("Critical Damage"), `Unexpected Critical Damage in ${ctx}`);
          }
          coreChecked++;
        }
      }
    }
  }

  console.log(`[PASS] Verified single-die d20s, forced green crits, single-face damage tooltips, and ${coreChecked} 2025 core spell permutations.`);
}

// 4. 2025 Ruleset Normalizer & Full D&D Beyond Character Sheet Sync + Full-Sheet Rolls
{
  const mockRawDdbSheet = {
    characterId: "12345678",
    characterName: "Sassette",
    species: "High Elf",
    classesText: "Wizard (Bladesinger) 5",
    level: 5,
    ac: 16,
    pb: 3,
    speed: 35,
    hp: { current: 34, max: 34, temp: 0 },
    initiativeBonus: 4,
    spellcastingAbility: "INT",
    spellAttackBonus: 7,
    spellSaveDC: 15,
    abilities: [
      { abbr: "STR", score: 8, mod: -1 },
      { abbr: "DEX", score: 16, mod: 3 },
      { abbr: "CON", score: 14, mod: 2 },
      { abbr: "INT", score: 18, mod: 4 },
      { abbr: "WIS", score: 12, mod: 1 },
      { abbr: "CHA", score: 10, mod: 0 },
    ],
    saves: [
      { abbr: "STR", bonus: -1, proficient: false },
      { abbr: "DEX", bonus: 3, proficient: false },
      { abbr: "CON", bonus: 2, proficient: false },
      { abbr: "INT", bonus: 7, proficient: true },
      { abbr: "WIS", bonus: 4, proficient: true },
      { abbr: "CHA", bonus: 0, proficient: false },
    ],
    skills: [
      { name: "Acrobatics", bonus: 6, proficient: true },
      { name: "Arcana", bonus: 10, proficient: true, expertise: true },
      { name: "Stealth", bonus: 6, proficient: true },
    ],
    weapons: [
      {
        name: "Rapier",
        attackType: "Melee Weapon",
        range: "5ft.Reach",
        toHit: 6,
        damageFormula: "1d8 + 3",
        damageType: "Piercing",
        abilityMod: 3,
        finesse: true,
        twoHanded: false,
        proficient: true,
        mastery: "Vex",
        properties: "Finesse",
      },
    ],
    spells: [
      // Legacy 2014 Poison Spray (MUST be upgraded to 2025 30ft. Attack!)
      {
        name: "Poison Spray (Legacy)",
        level: 0,
        school: "Conjuration",
        range: "10ft.",
        requiresSavingThrow: true,
        saveAbility: "Constitution",
        damageFormula: "2d12",
        damageType: "Poison",
        isLegacy: true,
      },
      // Duplicate Legacy + 2024 Chromatic Orb (MUST deduplicate to 1 2025 Chromatic Orb!)
      {
        name: "Chromatic Orb (Legacy)",
        level: 1,
        school: "Evocation",
        range: "90ft.",
        requiresAttackRoll: true,
        damageFormula: "3d8",
        damageType: "Cold",
        isLegacy: true,
      },
      {
        name: "Chromatic Orb",
        level: 1,
        school: "Evocation",
        range: "90ft.",
        requiresAttackRoll: true,
        damageFormula: "3d8",
        damageType: "Thunder",
        isLegacy: false,
      },
      // Core 2025 Fire Bolt & Legacy True Strike (MUST upgrade True Strike to 2025!)
      { name: "Fire Bolt", level: 0, school: "Evocation", range: "120ft.", requiresAttackRoll: true, damageFormula: "1d10", damageType: "Fire", isLegacy: false },
      { name: "True Strike", level: 0, school: "Divination", range: "30ft.", isLegacy: true },
      // 2025 Save & Utility spells
      { name: "Fireball", level: 3, school: "Evocation", range: "150ft.", requiresSavingThrow: true, saveAbility: "Dexterity", damageFormula: "8d6", damageType: "Fire", canUpcast: true, isLegacy: false },
      { name: "Shield", level: 1, school: "Abjuration", range: "Self", castingTime: "1 Reaction", duration: "1 Round", description: "+5 bonus to AC until the start of your next turn.", isLegacy: false },
      // Non-2025 D&D Beyond sheet spells (MUST BE PRESERVED!)
      { name: "Booming Blade", level: 0, school: "Evocation", range: "Self (5ft.)", isLegacy: false },
      { name: "Shadow Blade", level: 2, school: "Illusion", range: "Self", requiresAttackRoll: true, damageFormula: "2d8", damageType: "Psychic", isLegacy: false },
      { name: "Absorb Elements", level: 1, school: "Abjuration", range: "Self", castingTime: "1 Reaction", description: "Gain resistance to triggering elemental damage and +1d6 on next melee hit.", isLegacy: false },
      { name: "Silvery Barbs", level: 1, school: "Enchantment", range: "60ft.", castingTime: "1 Reaction", description: "Force reroll and grant advantage to an ally.", isLegacy: false },
    ],
    features: [
      { name: "Bladesong (Legacy)", source: "Legacy • Wizard", isLegacy: true, description: "Old bladesong." },
      { name: "Bladesong", source: "Wizard", isLegacy: false, description: "2025 Bladesong: INT weapons and +INT to AC and Concentration." },
      // Non-2025 feat present on DDB sheet (MUST BE PRESERVED!)
      { name: "Elven Accuracy", source: "Feat", isLegacy: false, description: "Reroll one attack die when you have Advantage using DEX, INT, WIS, or CHA." },
      { name: "Second Wind", source: "Fighter", isLegacy: false, description: "Regain 1d10 + 5 HP.", diceFormula: "1d10 + 5" },
    ],
  };

  const sheet = normalizeSyncedSheet(mockRawDdbSheet, { level: 5, intScore: 18 });
  assert.equal(sheet.synced, true);
  assert.equal(sheet.abilities.length, 6);
  assert.equal(sheet.saves.length, 6);
  assert.equal(sheet.skills.length, SKILLS_2025.length);

  // Poison Spray upgraded from Legacy Save to 2025 Attack
  const poison = sheet.spells.find((s) => s.name === "Poison Spray");
  assert.ok(poison, "Poison Spray missing from normalized sheet");
  assert.equal(poison.rulesEdition, "2025");
  assert.equal(poison.upgradedFromLegacy, true);
  assert.equal(poison.rollKind, "attack");
  assert.equal(poison.range, "30ft.");
  assert.equal(poison.school, "Necromancy");

  // Chromatic Orb deduplicated to 1 entry with guaranteed doubles
  const orbs = sheet.spells.filter((s) => s.name === "Chromatic Orb");
  assert.equal(orbs.length, 1, "Duplicate Legacy + 2025 Chromatic Orb must deduplicate to 1");
  assert.equal(orbs[0].guaranteedDoubles, true);
  assert.equal(orbs[0].rulesEdition, "2025");

  // True Strike upgraded to 2025
  const trueStrike = sheet.spells.find((s) => s.name === "True Strike");
  assert.ok(trueStrike, "True Strike missing");
  assert.equal(trueStrike.rollKind, "true_strike_2025");
  assert.equal(trueStrike.rulesEdition, "2025");

  // Non-2025 DDB spells & feats preserved!
  for (const name of ["Booming Blade", "Shadow Blade", "Absorb Elements", "Silvery Barbs"]) {
    const found = sheet.spells.find((s) => s.name === name);
    assert.ok(found, `Non-2025 DDB spell '${name}' must be preserved when on sheet`);
    assert.equal(found.rulesEdition, "ddb_extension", `'${name}' must have rulesEdition='ddb_extension'`);
  }
  const elvenAcc = sheet.features.find((f) => f.name === "Elven Accuracy");
  assert.ok(elvenAcc && elvenAcc.rulesEdition === "ddb_extension", "Elven Accuracy feat must be preserved");
  const bladesongs = sheet.features.filter((f) => f.name === "Bladesong");
  assert.equal(bladesongs.length, 1, "Duplicate Bladesong must deduplicate to 1");
  assert.equal(bladesongs[0].rulesEdition, "2025");

  // Test rolling EVERY sheet type (Checks, Saves, Skills, Initiative, Weapons + Bladesong, Spells, Features)
  const stats = computeBladesingerStats({ level: 5, intScore: 18 });
  const rapier = sheet.weapons[0];

  // Weapon without Bladesong vs with 2025 Bladesong INT upgrade (+3 DEX -> +4 INT => +1 to hit & dmg)
  const wNormal = rollWeaponAttack({ weapon: rapier, stats, characterName: sheet.characterName, mode: "normal", bladesongActive: false });
  assertCleanMacro(wNormal.macro, "rapier normal");
  assert.equal(rapier.range, "5ft.", "Weapon range '5ft.Reach' must normalize to '5ft.'");
  assert.equal(wNormal.attack.attackBonus, 6);
  assert.equal(wNormal.bladesongApplied, false);
  assert.ok(
    wNormal.macro.startsWith("&{template:default} {{name=Sassette}} {{Rapier={[["),
    `Rapier must match Beyond20 exact 2-row card: ${wNormal.macro}`
  );

  const wBladesong = rollWeaponAttack({ weapon: rapier, stats, characterName: sheet.characterName, mode: "crit2", bladesongActive: true });
  assertCleanMacro(wBladesong.macro, "rapier bladesong crit2");
  assert.equal(wBladesong.attack.attackBonus, 7, "Bladesong 2025 must upgrade Rapier from DEX (+6) to INT (+7)");
  assert.equal(wBladesong.bladesongApplied, true);
  assert.ok(
    wBladesong.macro.startsWith("&{template:default} {{name=Sassette}} {{Rapier={[[ 27 [1d20 + 7] = (20) + 7]]} | [["),
    `Rapier crit2 must match Beyond20 exact format with kept {20} first: ${wBladesong.macro}`
  );
  assert.ok(wBladesong.macro.includes("{{Piercing Critical Damage="));

  // Skill check, Ability check, Saving throw, Concentration, Initiative + &{tracker}
  const skillRoll = rollD20Check({ title: "Arcana (+10)", bonus: 10, characterName: sheet.characterName, mode: "normal" });
  assertCleanMacro(skillRoll.macro, "skill Arcana");
  assert.ok(skillRoll.macro.includes("{{Arcana (+10)={[["));

  const concRoll = rollD20Check({ title: "Constitution Save (+6)", bonus: 6, characterName: sheet.characterName, mode: "normal" });
  assertCleanMacro(concRoll.macro, "concentration bladesong");
  assert.ok(concRoll.macro.startsWith("&{template:default} {{name=Sassette}} {{Constitution Save (+6)={[["));

  const initRoll = rollD20Check({ title: "Initiative (+4)", bonus: 4, characterName: sheet.characterName, mode: "normal", includeTracker: true });
  assertCleanMacro(initRoll.macro, "initiative tracker");
  assert.ok(initRoll.macro.includes("&{tracker}]]"), "Initiative with tracker must append &{tracker}");

  // Roll every synced spell (2025 core, upgraded Poison Spray, True Strike 2025, Fireball save, Shield utility, Booming Blade, Shadow Blade, Absorb Elements, Silvery Barbs)
  for (const sp of sheet.spells) {
    const r = rollSheetSpell({
      spell: sp,
      stats,
      primaryWeapon: rapier,
      characterName: sheet.characterName,
      mode: "normal",
      slotLevel: sp.level > 0 ? sp.level : 0,
      bladesongActive: true,
    });
    assertCleanMacro(r.macro, `sheet spell ${sp.name}`);
    if (sp.name === "Booming Blade") {
      assert.ok(r.macro.includes("{{Booming Move Damage="), "Booming Blade must include move damage row");
      assert.ok(r.macro.includes("{{Thunder Damage="), "Level 5 Booming Blade must include 1d8 Thunder on-hit row");
    }
    if (sp.name === "True Strike") {
      assert.ok(r.macro.includes("{{Radiant Damage="), "2025 True Strike must deal Radiant damage");
    }
    if (sp.name === "Fireball") {
      assert.ok(r.macro.includes("{{Save=Dexterity DC 15}}"), "Fireball must show Dexterity DC 15");
      assert.ok(r.macro.includes("{{Fire Damage="), "Fireball must roll Fire Damage");
    }
  }

  // Roll every synced feature
  for (const feat of sheet.features) {
    const rf = rollSheetFeature({ feature: feat, characterName: sheet.characterName });
    assertCleanMacro(rf.macro, `feature ${feat.name}`);
    if (feat.name === "Second Wind") {
      assert.ok(rf.macro.includes("{{Roll=[["), "Feature with diceFormula must roll best-of-3 dice");
    }
  }

  // Verify default sheet builds cleanly
  const defSheet = buildDefaultSheet({ level: 4, intScore: 18 });
  assert.equal(defSheet.spells.length, 3);
  assert.equal(defSheet.skills.length, 18);

  console.log("[PASS] 2025 ruleset normalizer, DDB non-2025 exception preservation, Bladesong 2025, and full-sheet Roll20 macros verified.");
}

// 5. All-Class, Subclass & Multiclass Compatibility Suite (REROLL for beyond20 v0.5.0-beta)
{
  // 5a. Warlock (The Fiend / Pact of the Blade + Agonizing Blast, CHA 20)
  const warlockSheet = normalizeSyncedSheet({
    characterName: "Malakor",
    classes: [{ name: "Warlock", subclass: "The Fiend", level: 5, spellcastingAbility: "CHA" }],
    level: 5,
    pb: 3,
    abilities: [
      { abbr: "STR", score: 12, mod: 1 },
      { abbr: "DEX", score: 14, mod: 2 },
      { abbr: "CON", score: 14, mod: 2 },
      { abbr: "INT", score: 10, mod: 0 },
      { abbr: "WIS", score: 10, mod: 0 },
      { abbr: "CHA", score: 20, mod: 5 },
    ],
    weapons: [
      { name: "Longsword", attackType: "Melee Weapon", range: "5ft.", toHit: 4, damageFormula: "1d8 + 1", damageType: "Slashing", abilityMod: 1 },
    ],
    spells: [
      { name: "Eldritch Blast", level: 0, school: "Evocation", range: "120ft.", requiresAttackRoll: true, damageFormula: "1d10", damageType: "Force", castingAbility: "CHA" },
      { name: "Hex", level: 1, school: "Enchantment", range: "90ft.", castingAbility: "CHA" },
    ],
    features: [
      { name: "Pact of the Blade", source: "Warlock" },
      { name: "Agonizing Blast", source: "Warlock" },
    ],
  });
  assert.equal(warlockSheet.spellcastingAbility, "CHA");
  assert.equal(warlockSheet.capabilities.hasPactBlade, true);
  assert.equal(warlockSheet.capabilities.hasAgonizingBlast, true);
  assert.equal(warlockSheet.capabilities.hasHex, true);
  assert.equal(warlockSheet.capabilities.hasChromaticOrb, false);

  const warlockStats = computeCharacterStats({
    level: 5,
    spellAbility: "CHA",
    spellScore: 20,
    abilities: warlockSheet.abilities,
  });
  assert.equal(warlockStats.spellAttackBonus, 8);
  assert.equal(warlockStats.spellSaveDC, 16);

  const ebSpell = warlockSheet.spells.find((s) => s.name === "Eldritch Blast");
  assert.equal(ebSpell.addSpellMod, true, "Agonizing Blast must auto-enable addSpellMod on Eldritch Blast");
  const ebRoll = rollSheetSpell({
    spell: ebSpell,
    stats: warlockStats,
    abilities: warlockSheet.abilities,
    characterName: warlockSheet.characterName,
    mode: "crit1",
    hexActive: true,
  });
  assertCleanMacro(ebRoll.macro, "warlock eldritch blast + hex crit");
  assert.equal(ebRoll.damageDice.length, 1, "Eldritch Blast must roll 1d10 per beam (not 2d10)");
  assert.ok(ebRoll.macro.includes("[1d10 + 5]"), `Agonizing Blast must add +5 CHA: ${ebRoll.macro}`);
  assert.ok(ebRoll.macro.includes("{{Force Critical Damage="), "EB crit must include Force Critical Damage");
  assert.ok(ebRoll.macro.includes("{{Hex=[["), "Active Hex must append Hex row");
  assert.ok(ebRoll.macro.includes("{{Hex Critical Damage=[["), "Active Hex crit must append Hex Critical Damage");

  const pactSword = rollWeaponAttack({
    weapon: warlockSheet.weapons[0],
    stats: warlockStats,
    abilities: warlockSheet.abilities,
    characterName: warlockSheet.characterName,
    mode: "normal",
    pactBladeActive: true,
  });
  assertCleanMacro(pactSword.macro, "warlock pact blade");
  assert.equal(pactSword.attack.attackBonus, 8, "Pact Blade must upgrade Longsword from STR (+4) to CHA (+8)");
  assert.ok(pactSword.macro.includes("[1d8 + 5]"), `Pact Blade must add +4 delta to damage (+1 -> +5): ${pactSword.macro}`);

  // 5b. Multiclass Cleric (Life) 3 / Paladin (Devotion) 6 (per-spell WIS vs CHA)
  const multiSheet = normalizeSyncedSheet({
    characterName: "Aurelia",
    classes: [
      { name: "Cleric", subclass: "Life Domain", level: 3, spellcastingAbility: "WIS" },
      { name: "Paladin", subclass: "Oath of Devotion", level: 6, spellcastingAbility: "CHA" },
    ],
    level: 9,
    pb: 4,
    abilities: [
      { abbr: "STR", score: 16, mod: 3 },
      { abbr: "DEX", score: 10, mod: 0 },
      { abbr: "CON", score: 14, mod: 2 },
      { abbr: "INT", score: 10, mod: 0 },
      { abbr: "WIS", score: 18, mod: 4 },
      { abbr: "CHA", score: 16, mod: 3 },
    ],
    spells: [
      { name: "Inflict Wounds (Legacy)", level: 1, school: "Necromancy", requiresAttackRoll: true, damageFormula: "3d10", damageType: "Necrotic", isLegacy: true, castingAbility: "WIS" },
      { name: "Cure Wounds", level: 1, school: "Abjuration", isHealing: true, damageFormula: "2d8", castingAbility: "WIS" },
      { name: "Divine Smite", level: 1, school: "Evocation", castingAbility: "CHA" },
    ],
    features: [{ name: "Aura of Protection", source: "Paladin" }],
  });
  assert.equal(multiSheet.spellcastingAbility, "CHA", "Higher-level caster class (Paladin 6 > Cleric 3) should be primary CHA");
  const multiStats = computeCharacterStats({
    level: 9,
    spellAbility: "CHA",
    spellScore: 16,
    abilities: multiSheet.abilities,
  });

  const inflict = multiSheet.spells.find((s) => s.name === "Inflict Wounds");
  assert.equal(inflict.rollKind, "save", "2025 Inflict Wounds must upgrade to Constitution Save");
  assert.equal(inflict.castingAbility, "WIS");
  const inflictRoll = rollSheetSpell({
    spell: inflict,
    stats: multiStats,
    abilities: multiSheet.abilities,
    characterName: multiSheet.characterName,
  });
  assertCleanMacro(inflictRoll.macro, "cleric 2025 inflict wounds");
  assert.ok(inflictRoll.macro.includes("{{Save=Constitution DC 16}}"), `WIS Cleric spell must use WIS DC 16 (not CHA DC 15): ${inflictRoll.macro}`);

  const cure = multiSheet.spells.find((s) => s.name === "Cure Wounds");
  const cureRoll = rollSheetSpell({
    spell: cure,
    stats: multiStats,
    abilities: multiSheet.abilities,
    characterName: multiSheet.characterName,
  });
  assertCleanMacro(cureRoll.macro, "cleric cure wounds");
  assert.ok(cureRoll.macro.includes("[2d8 + 4]"), `WIS Cure Wounds must add +4 WIS mod: ${cureRoll.macro}`);

  const smite = multiSheet.spells.find((s) => s.name === "Divine Smite");
  const smiteRoll = rollSheetSpell({
    spell: smite,
    stats: multiStats,
    abilities: multiSheet.abilities,
    characterName: multiSheet.characterName,
    slotLevel: 2,
  });
  assertCleanMacro(smiteRoll.macro, "paladin divine smite L2");
  assert.ok(smiteRoll.macro.includes("{{Radiant Damage=[[") && smiteRoll.macro.includes("[3d8]"), `Upcast L2 Divine Smite must roll 3d8 Radiant: ${smiteRoll.macro}`);

  // 5c. Pure Martials (0 spells — MUST stay 0 spells, NOT inject Wizard cantrips!)
  // Champion Fighter (crit on 19-20) + Save-based Breath Weapon + Second Wind auto-dice
  const fighterSheet = normalizeSyncedSheet({
    characterName: "Garrick",
    classes: [{ name: "Fighter", subclass: "Champion", level: 6 }],
    level: 6,
    pb: 3,
    abilities: [
      { abbr: "STR", score: 18, mod: 4 },
      { abbr: "DEX", score: 14, mod: 2 },
      { abbr: "CON", score: 16, mod: 3 },
      { abbr: "INT", score: 10, mod: 0 },
      { abbr: "WIS", score: 12, mod: 1 },
      { abbr: "CHA", score: 10, mod: 0 },
    ],
    weapons: [
      { name: "Greatsword", attackType: "Melee Weapon", range: "5ft.", toHit: 7, damageFormula: "2d6 + 4", damageType: "Slashing", abilityMod: 4, twoHanded: true },
      { name: "Breath Weapon", range: "15ft. Cone", isSaveAction: true, saveAbility: "Dexterity", saveDC: 14, damageFormula: "2d6", damageType: "Fire" },
    ],
    spells: [],
    features: [
      { name: "Improved Critical", source: "Fighter" },
      { name: "Second Wind", source: "Fighter" },
    ],
  });
  assert.equal(fighterSheet.spells.length, 0, "Pure Fighter must have 0 spells");
  assert.equal(fighterSheet.capabilities.hasSpellcasting, false);
  assert.equal(fighterSheet.capabilities.critThreshold, 19);
  const secondWind = fighterSheet.features.find((f) => f.name === "Second Wind");
  assert.equal(secondWind.diceFormula, "1d10 + 6", "Second Wind must auto-populate 1d10 + fighterLevel");

  // Deterministic RNG returning 0.92 -> randInt(1,20) = 19 -> MUST CRIT at threshold 19!
  const rng19 = () => 0.92;
  const champRoll = rollWeaponAttack({
    weapon: fighterSheet.weapons[0],
    stats: computeCharacterStats({ level: 6, critThreshold: 19 }),
    abilities: fighterSheet.abilities,
    characterName: fighterSheet.characterName,
    mode: "normal",
    critThreshold: 19,
    rng: rng19,
  });
  assertCleanMacro(champRoll.macro, "champion fighter crit on 19");
  assert.equal(champRoll.attack.winningDie, 19);
  assert.equal(champRoll.isCrit, true, "Champion Fighter must crit on a rolled 19");
  assert.ok(champRoll.macro.includes("{{Slashing Critical Damage="), "Rolled 19 crit must emit Slashing Critical Damage");

  const breathRoll = rollWeaponAttack({
    weapon: fighterSheet.weapons[1],
    stats: computeCharacterStats({ level: 6 }),
    abilities: fighterSheet.abilities,
    characterName: fighterSheet.characterName,
  });
  assertCleanMacro(breathRoll.macro, "dragonborn breath weapon save action");
  assert.equal(breathRoll.isSaveOnly, true);
  assert.ok(breathRoll.macro.includes("{{name=Breath Weapon (Garrick)}}") && breathRoll.macro.includes("{{Save=Dexterity DC 14}}"));

  // Assassin Rogue (Lvl 5 -> 3d6 Sneak Attack on Finesse/Ranged only)
  const rogueSheet = normalizeSyncedSheet({
    characterName: "Vex",
    classes: [{ name: "Rogue", subclass: "Assassin", level: 5 }],
    level: 5,
    pb: 3,
    abilities: [
      { abbr: "STR", score: 10, mod: 0 },
      { abbr: "DEX", score: 18, mod: 4 },
      { abbr: "CON", score: 12, mod: 1 },
      { abbr: "INT", score: 14, mod: 2 },
      { abbr: "WIS", score: 12, mod: 1 },
      { abbr: "CHA", score: 14, mod: 2 },
    ],
    weapons: [
      { name: "Rapier", attackType: "Melee Weapon", range: "5ft.", toHit: 7, damageFormula: "1d8 + 4", damageType: "Piercing", abilityMod: 4, finesse: true },
      { name: "Club", attackType: "Melee Weapon", range: "5ft.", toHit: 3, damageFormula: "1d4", damageType: "Bludgeoning", abilityMod: 0, finesse: false },
    ],
    spells: [],
    features: [{ name: "Sneak Attack", source: "Rogue" }],
  });
  assert.equal(rogueSheet.spells.length, 0);
  assert.equal(rogueSheet.capabilities.sneakAttackDice, 3);
  const rogueCrit = rollWeaponAttack({
    weapon: rogueSheet.weapons[0],
    stats: computeCharacterStats({ level: 5 }),
    abilities: rogueSheet.abilities,
    characterName: rogueSheet.characterName,
    mode: "crit1",
    sneakAttackDice: 3,
  });
  assertCleanMacro(rogueCrit.macro, "rogue rapier sneak attack crit");
  assert.ok(rogueCrit.macro.includes("{{Sneak Attack=[[") && rogueCrit.macro.includes("[3d6]"));
  assert.ok(rogueCrit.macro.includes("{{Sneak Attack Critical Damage=[["));
  const rogueClub = rollWeaponAttack({
    weapon: rogueSheet.weapons[1],
    stats: computeCharacterStats({ level: 5 }),
    abilities: rogueSheet.abilities,
    characterName: rogueSheet.characterName,
    mode: "normal",
    sneakAttackDice: 3,
  });
  assert.ok(!rogueClub.macro.includes("Sneak Attack"), "Non-finesse melee Club must not get Sneak Attack");

  // Berserker Barbarian (Lvl 5 -> +2 Rage on melee only)
  const barbSheet = normalizeSyncedSheet({
    characterName: "Korg",
    classes: [{ name: "Barbarian", subclass: "Path of the Berserker", level: 5 }],
    level: 5,
    pb: 3,
    abilities: [
      { abbr: "STR", score: 18, mod: 4 },
      { abbr: "DEX", score: 14, mod: 2 },
      { abbr: "CON", score: 16, mod: 3 },
      { abbr: "INT", score: 8, mod: -1 },
      { abbr: "WIS", score: 10, mod: 0 },
      { abbr: "CHA", score: 10, mod: 0 },
    ],
    weapons: [
      { name: "Greataxe", attackType: "Melee Weapon", range: "5ft.", toHit: 7, damageFormula: "1d12 + 4", damageType: "Slashing", abilityMod: 4, twoHanded: true },
      { name: "Longbow", attackType: "Ranged Weapon", range: "150ft./600ft.", toHit: 5, damageFormula: "1d8 + 2", damageType: "Piercing", abilityMod: 2, twoHanded: true },
    ],
    spells: [],
    features: [{ name: "Rage", source: "Barbarian" }],
  });
  assert.equal(barbSheet.spells.length, 0);
  assert.equal(barbSheet.capabilities.rageDamage, 2);
  const barbAxe = rollWeaponAttack({
    weapon: barbSheet.weapons[0],
    stats: computeCharacterStats({ level: 5 }),
    abilities: barbSheet.abilities,
    characterName: barbSheet.characterName,
    rageBonus: 2,
  });
  assertCleanMacro(barbAxe.macro, "barbarian greataxe rage");
  assert.ok(barbAxe.macro.includes("[1d12 + 6]"), `Rage +2 must boost 1d12+4 to 1d12+6: ${barbAxe.macro}`);
  const barbBow = rollWeaponAttack({
    weapon: barbSheet.weapons[1],
    stats: computeCharacterStats({ level: 5 }),
    abilities: barbSheet.abilities,
    characterName: barbSheet.characterName,
    rageBonus: 2,
  });
  assert.ok(barbBow.macro.includes("[1d8 + 2]"), `Rage must NOT apply to ranged Longbow: ${barbBow.macro}`);

  // Monk (Warrior of the Open Hand 5 -> Martial Arts 1d8 + DEX Unarmed Strike)
  const monkSheet = normalizeSyncedSheet({
    characterName: "Lin",
    classes: [{ name: "Monk", subclass: "Warrior of the Open Hand", level: 5 }],
    level: 5,
    pb: 3,
    abilities: [
      { abbr: "STR", score: 10, mod: 0 },
      { abbr: "DEX", score: 18, mod: 4 },
      { abbr: "CON", score: 14, mod: 2 },
      { abbr: "INT", score: 10, mod: 0 },
      { abbr: "WIS", score: 16, mod: 3 },
      { abbr: "CHA", score: 10, mod: 0 },
    ],
    weapons: [],
    spells: [],
    features: [{ name: "Martial Arts", source: "Monk" }],
  });
  assert.equal(monkSheet.spells.length, 0);
  assert.equal(monkSheet.capabilities.martialArtsDie, 8);
  const unarmed = monkSheet.weapons.find((w) => w.name === "Unarmed Strike");
  assert.ok(unarmed, "Monk must auto-generate Martial Arts Unarmed Strike");
  assert.equal(unarmed.toHit, 7);
  assert.equal(unarmed.damageFormula, "1d8 + 4");

  // 5d. Bard (2025 Vicious Mockery 1d6, Mass Healing Word 2d4+CHA, Bardic Inspiration 1d8), Sorcerer (+1 DC), Ranger (Hunter's Mark), Artificer (INT Weapon)
  const bardSheet = normalizeSyncedSheet({
    characterName: "Lyra",
    classes: [{ name: "Bard", subclass: "College of Lore", level: 5, spellcastingAbility: "CHA" }],
    level: 5,
    pb: 3,
    abilities: [
      { abbr: "STR", score: 8, mod: -1 },
      { abbr: "DEX", score: 14, mod: 2 },
      { abbr: "CON", score: 12, mod: 1 },
      { abbr: "INT", score: 12, mod: 1 },
      { abbr: "WIS", score: 10, mod: 0 },
      { abbr: "CHA", score: 18, mod: 4 },
    ],
    spells: [
      { name: "Vicious Mockery (Legacy)", level: 0, school: "Enchantment", requiresSavingThrow: true, saveAbility: "Wisdom", damageFormula: "1d4", damageType: "Psychic", isLegacy: true },
      { name: "Mass Healing Word", level: 3, school: "Abjuration", isHealing: true, damageFormula: "1d4", isLegacy: true },
    ],
    features: [{ name: "Bardic Inspiration", source: "Bard" }],
  });
  const bardStats = computeCharacterStats({ level: 5, spellAbility: "CHA", spellScore: 18, abilities: bardSheet.abilities });
  const vmRoll = rollSheetSpell({
    spell: bardSheet.spells.find((s) => s.name === "Vicious Mockery"),
    stats: bardStats,
    abilities: bardSheet.abilities,
    characterName: bardSheet.characterName,
  });
  assertCleanMacro(vmRoll.macro, "bard 2025 vicious mockery");
  assert.ok(vmRoll.macro.includes("[2d6]") && vmRoll.macro.includes("{{Save=Wisdom DC 15}}"), `2025 Lvl 5 Vicious Mockery must be 2d6 Psychic DC 15: ${vmRoll.macro}`);
  const mhwRoll = rollSheetSpell({
    spell: bardSheet.spells.find((s) => s.name === "Mass Healing Word"),
    stats: bardStats,
    abilities: bardSheet.abilities,
    characterName: bardSheet.characterName,
  });
  assertCleanMacro(mhwRoll.macro, "bard 2025 mass healing word");
  assert.ok(mhwRoll.macro.includes("[2d4 + 4]"), `2025 Mass Healing Word must be 2d4 + 4 CHA: ${mhwRoll.macro}`);
  assert.equal(bardSheet.features.find((f) => f.name === "Bardic Inspiration").diceFormula, "1d8");

  // Sorcerer Innate Sorcery (+1 DC)
  const sorcStats = computeCharacterStats({ level: 5, spellAbility: "CHA", spellScore: 18 });
  const sorcFireball = rollSheetSpell({
    spell: { name: "Fireball", level: 3, school: "Evocation", range: "150ft.", rollKind: "save", saveAbility: "Dexterity", damageFormula: "8d6", damageType: "Fire" },
    stats: sorcStats,
    characterName: "Pyra",
    innateSorceryActive: true,
  });
  assertCleanMacro(sorcFireball.macro, "sorcerer innate sorcery fireball");
  assert.ok(sorcFireball.macro.includes("{{Save=Dexterity DC 16}}"), `Innate Sorcery must raise DC 15 -> 16: ${sorcFireball.macro}`);

  // Ranger Hunter's Mark +1d6
  const rangerBow = rollWeaponAttack({
    weapon: { name: "Longbow", attackType: "Ranged Weapon", range: "150ft./600ft.", toHit: 7, damageFormula: "1d8 + 4", damageType: "Piercing", abilityMod: 4 },
    stats: computeCharacterStats({ level: 5, spellAbility: "WIS", spellScore: 16 }),
    characterName: "Sylvan",
    mode: "crit1",
    huntersMarkActive: true,
  });
  assertCleanMacro(rangerBow.macro, "ranger hunters mark crit");
  assert.ok(rangerBow.macro.includes("{{Hunter's Mark=[[") && rangerBow.macro.includes("{{Hunter's Mark Critical Damage=[["));

  // Artificer Battle Smith INT weapon
  const artSheet = normalizeSyncedSheet({
    characterName: "Tinker",
    classes: [{ name: "Artificer", subclass: "Battle Smith", level: 5, spellcastingAbility: "INT" }],
    level: 5,
    pb: 3,
    abilities: [
      { abbr: "STR", score: 10, mod: 0 },
      { abbr: "DEX", score: 14, mod: 2 },
      { abbr: "CON", score: 14, mod: 2 },
      { abbr: "INT", score: 18, mod: 4 },
      { abbr: "WIS", score: 12, mod: 1 },
      { abbr: "CHA", score: 10, mod: 0 },
    ],
    weapons: [{ name: "Warhammer", attackType: "Melee Weapon", range: "5ft.", toHit: 3, damageFormula: "1d8", damageType: "Bludgeoning", abilityMod: 0 }],
    spells: [{ name: "Fire Bolt", level: 0, school: "Evocation", range: "120ft.", requiresAttackRoll: true, damageFormula: "1d10", damageType: "Fire" }],
    features: [{ name: "Battle Ready", source: "Artificer" }],
  });
  assert.equal(artSheet.capabilities.hasArtificerIntWeapon, true);
  const artHammer = rollWeaponAttack({
    weapon: artSheet.weapons[0],
    stats: computeCharacterStats({ level: 5, spellAbility: "INT", spellScore: 18, abilities: artSheet.abilities }),
    abilities: artSheet.abilities,
    characterName: artSheet.characterName,
    artificerIntActive: true,
  });
  assertCleanMacro(artHammer.macro, "artificer battle smith int weapon");
  assert.equal(artHammer.attack.attackBonus, 7, "Battle Smith INT Weapon must upgrade Warhammer from +3 to +7");
  assert.ok(artHammer.macro.includes("[1d8 + 4]"));

  console.log("[PASS] All-class compatibility verified: Warlock, Multiclass Cleric/Paladin, Champion Fighter, Assassin Rogue, Berserker Barbarian, Open Hand Monk, Bard, Sorcerer, Ranger, Artificer.");
}

// 6. Live Beyond20 Roll Interceptor (`transformBeyond20Macro`) — Attacks, Versatile, Totals, Crits, Chromatic Orb, Checks/Initiative
{
  const extractRowTotal = (macro, key) => {
    const parsed = parseDefaultTemplateMacro(macro);
    const f = parsed?.fields.find((x) => x.key === key);
    if (!f) return null;
    const m = f.value.match(/\[\[\s*(-?\d+)/);
    return m ? parseInt(m[1], 10) : null;
  };

  // 6a. Intercept Saer Zanshin's Beyond20 Dragonlance (Lance) macro (Roll Twice, 3 damages + Totals)
  const b20Dragonlance =
    "&{template:default} {{name=Saer Zanshin}} {{Dragonlance (Lance)={[[ 21 [1d20 + 16] = (5) + 16]]} | {[[ 34 + 1d0cs>0cf>1 [1d20 + 16] = (18) + 16]]}}} {{Piercing Damage=[[ 12 [1d12 + 7] = (5) + 7]]}} {{Force (When You Hit A Dragon With This Weapon) Damage=[[ 12 [3d6] = (4 + 3 + 5)]]}} {{Radiant Damage=[[ 6 [1d8] = (6)]]}} {{Totals=}} {{Total Damage=[[ 30 [12 + 12 + 6] = 12 + 12 + 6]]}}";
  const txLance = transformBeyond20Macro(b20Dragonlance, { mode: "normal", critThreshold: 20 });
  assert.equal(txLance.transformed, true);
  assertCleanMacro(txLance.macro, "intercepted Dragonlance");
  assert.ok(txLance.macro.includes("{{Totals=}}"), "Intercepted multi-damage must preserve Totals");
  const pDmg = extractRowTotal(txLance.macro, "Piercing Damage");
  const fDmg = extractRowTotal(txLance.macro, "Force (When You Hit A Dragon With This Weapon) Damage");
  const rDmg = extractRowTotal(txLance.macro, "Radiant Damage");
  const totDmg = extractRowTotal(txLance.macro, "Total Damage");
  assert.equal(totDmg, pDmg + fDmg + rDmg, `Total Damage (${totDmg}) must equal ${pDmg}+${fDmg}+${rDmg}`);

  // 6b. Intercept Saer Zanshin's Beyond20 Rao, Holy Avenger macro (Roll Twice, Versatile 1H + 2H + Conditional Radiant + Radiant + Totals)
  const b20HolyAvenger =
    "&{template:default} {{name=Saer Zanshin}} {{Rao, Holy Avenger={[[ 27 [1d20 + 16] = (11) + 16]]} | {[[ 30 [1d20 + 16] = (14) + 16]]}}} {{Slashing (1-Hand) Damage=[[ 15 [1d8 + 7] = (8) + 7]]}} {{Slashing (2-Hand) Damage=[[ 15 [1d10 + 7] = (8) + 7]]}} {{Radiant (Against Fiends Or Undead) Damage=[[ 13 [2d10] = (4 + 9)]]}} {{Radiant Damage=[[ 2 [1d8] = (2)]]}} {{Totals=}} {{Total 1-Handed Damage=[[ 30 [15 + 13 + 2] = 15 + 13 + 2]]}} {{Total 2-Handed Damage=[[ 30 [15 + 13 + 2] = 15 + 13 + 2]]}}";
  const txAvenger = transformBeyond20Macro(b20HolyAvenger, { mode: "normal", critThreshold: 20 });
  assert.equal(txAvenger.transformed, true);
  assertCleanMacro(txAvenger.macro, "intercepted Rao, Holy Avenger");
  const s1h = extractRowTotal(txAvenger.macro, "Slashing (1-Hand) Damage");
  const s2h = extractRowTotal(txAvenger.macro, "Slashing (2-Hand) Damage");
  const radFiend = extractRowTotal(txAvenger.macro, "Radiant (Against Fiends Or Undead) Damage");
  const radBase = extractRowTotal(txAvenger.macro, "Radiant Damage");
  assert.equal(extractRowTotal(txAvenger.macro, "Total 1-Handed Damage"), s1h + radFiend + radBase);
  assert.equal(extractRowTotal(txAvenger.macro, "Total 2-Handed Damage"), s2h + radFiend + radBase);

  // 6c. Forcing Crit mode (`crit2`) on a non-crit Beyond20 macro MUST generate Critical Damage & Combined Totals!
  const txAvengerCrit = transformBeyond20Macro(b20HolyAvenger, { mode: "crit2", critThreshold: 20 });
  assert.equal(txAvengerCrit.transformed, true);
  assert.equal(txAvengerCrit.isCrit, true);
  assertCleanMacro(txAvengerCrit.macro, "intercepted Rao, Holy Avenger crit2");
  assert.ok(
    txAvengerCrit.macro.includes("{{Rao, Holy Avenger={[[ 36 [1d20 + 16] = (20) + 16]]} | [["),
    `Forced crit2 must put {20} first without 1d0: ${txAvengerCrit.macro}`
  );
  assert.ok(txAvengerCrit.macro.includes("{{Slashing (1-Hand) Critical Damage=[["));
  assert.ok(txAvengerCrit.macro.includes("{{Slashing (2-Hand) Critical Damage=[["));
  assert.ok(txAvengerCrit.macro.includes("{{Radiant (Against Fiends Or Undead) Critical Damage=[["));
  assert.ok(txAvengerCrit.macro.includes("{{Radiant Critical Damage=[["));
  assert.ok(txAvengerCrit.macro.includes("{{Total Critical 1-Handed Damage=[["));
  assert.ok(txAvengerCrit.macro.includes("{{Total Combined 1 Handed=[["));
  assert.ok(txAvengerCrit.macro.includes("{{Total Combined 2 Handed=[["));

  // 6d. Intercepted Beyond20 Chromatic Orb guarantees 100% matching doubles across 500 casts
  const b20Orb =
    "&{template:default} {{name=Sassette}} {{Source=1st Level Evocation}} {{Range=90ft.}} {{Chromatic Orb={[[ 14 [1d20 + 6] = (8) + 6]]} | [[ 11 [1d20 + 6] = (5) + 6]]}} {{Thunder Damage=[[ 11 [3d8] = (2 + 4 + 5)]]}}";
  for (let i = 0; i < 500; i++) {
    const txOrb = transformBeyond20Macro(b20Orb, { mode: "normal", sortOrbDice: i % 2 === 0 });
    assert.equal(txOrb.transformed, true);
    assertCleanMacro(txOrb.macro, `intercepted Chromatic Orb #${i}`);
    const parsed = parseDefaultTemplateMacro(txOrb.macro);
    const dmgField = parsed.fields.find((f) => f.key === "Thunder Damage");
    const faceMatch = dmgField.value.match(/=\s*\(([^)]+)\)/);
    assert.ok(faceMatch, `Missing damage faces in ${dmgField.value}`);
    const faces = faceMatch[1].split("+").map((x) => parseInt(x.trim(), 10));
    assert.equal(faces.length, 3);
    assert.ok(new Set(faces).size < faces.length, `Intercepted Chromatic Orb missing doubles: ${dmgField.value}`);
  }

  // 6e. Intercepted Beyond20 Skills/Saves/Initiative use Best-of-3 d20, support Crit modes, and update &{tracker}
  const b20Init =
    "&{template:default} {{name=Saer Zanshin}} {{Initiative (+3)={[[ 10 [1d20 + 3] = (7) + 3]]}}}  [[10 &{tracker}]]";
  let initDieSum = 0;
  for (let i = 0; i < 2500; i++) {
    const txInit = transformBeyond20Macro(b20Init, { mode: "normal" });
    assert.equal(txInit.transformed, true);
    assert.equal(txInit.cardKind, "check");
    assertCleanMacro(txInit.macro, "intercepted Initiative");
    const dieMatch = txInit.macro.match(/\[1d20 \+ 3\] = \((\d+)\) \+ 3/);
    assert.ok(dieMatch, `Bad init tooltip: ${txInit.macro}`);
    const dieVal = parseInt(dieMatch[1], 10);
    initDieSum += dieVal;
    assert.ok(
      txInit.macro.endsWith(`[[${dieVal + 3} &{tracker}]]`),
      `Initiative &{tracker} must match upgraded total ${dieVal + 3}: ${txInit.macro}`
    );
  }
  const initMean = initDieSum / 2500;
  assert.ok(
    Math.abs(initMean - 15.4875) <= 0.4,
    `Intercepted check/init d20 mean out of bounds for Best-of-3 (expected ~15.49): ${initMean.toFixed(2)}`
  );

  const txSaveCrit = transformBeyond20Macro(
    "&{template:default} {{name=Saer Zanshin}} {{Wisdom Save (+11)={[[ 15 [1d20 + 11] = (4) + 11]]}}}",
    { mode: "crit1" }
  );
  assertCleanMacro(txSaveCrit.macro, "intercepted Wisdom Save crit1");
  assert.ok(txSaveCrit.macro.includes("{{Wisdom Save (+11)={[[ 31 [1d20 + 11] = (20) + 11]]}}}"));

  console.log("[PASS] Live Beyond20 macro interceptor verified (Dragonlance, Rao Holy Avenger Versatile+Totals, Forced Crits, 500x Chromatic Orb doubles, Best-of-3 Saves/Initiative + &{tracker}).");
}

// 7. Multi-Damage, Custom-Named, Versatile & Paladin Radiant Strikes Weapon Sync (`Saer Zanshin` parity)
{
  const paladinSheet = normalizeSyncedSheet({
    characterName: "Saer Zanshin",
    classes: [{ name: "Paladin", subclass: "Oath of Devotion", level: 15, spellcastingAbility: "CHA" }],
    level: 15,
    pb: 5,
    abilities: [
      { abbr: "STR", score: 25, mod: 7 },
      { abbr: "DEX", score: 12, mod: 1 },
      { abbr: "CON", score: 18, mod: 4 },
      { abbr: "INT", score: 10, mod: 0 },
      { abbr: "WIS", score: 14, mod: 2 },
      { abbr: "CHA", score: 20, mod: 5 },
    ],
    weapons: [
      {
        name: "Rao, Holy Avenger",
        attackType: "Melee Weapon",
        range: "5ft.",
        toHit: 15,
        damageFormula: "1d8 + 10",
        versatileDamageFormula: "1d10 + 10",
        damageType: "Slashing",
        extraDamages: [
          { formula: "2d10", type: "Radiant (Against Fiends Or Undead)" },
        ],
        abilityMod: 7,
      },
      {
        name: "Dragonlance (Lance)",
        attackType: "Melee Weapon",
        range: "10ft.",
        toHit: 15,
        damageFormula: "1d12 + 10",
        damageType: "Piercing",
        extraDamages: [
          { formula: "3d6", type: "Force (When You Hit A Dragon With This Weapon)" },
        ],
        abilityMod: 7,
      },
    ],
    spells: [],
    features: [{ name: "Radiant Strikes", source: "Paladin" }],
  });

  assert.equal(paladinSheet.capabilities.hasRadiantStrikes, true);
  const rao = paladinSheet.weapons.find((w) => w.name === "Rao, Holy Avenger");
  const lance = paladinSheet.weapons.find((w) => w.name === "Dragonlance (Lance)");
  assert.ok(rao && lance, "Both custom/magic weapons must be present");
  assert.equal(rao.versatileDamageFormula, "1d10 + 10");
  assert.ok(
    rao.extraDamages.some((ed) => ed.type === "Radiant" && ed.formula === "1d8"),
    "Level 15 Paladin must auto-append 1d8 Radiant Strikes to melee weapons"
  );

  const palStats = computeCharacterStats({ level: 15, spellAbility: "CHA", spellScore: 20, abilities: paladinSheet.abilities });
  const raoRoll = rollWeaponAttack({ weapon: rao, stats: palStats, abilities: paladinSheet.abilities, characterName: "Saer Zanshin", mode: "roll_twice" });
  assertCleanMacro(raoRoll.macro, "Saer Zanshin Rao Holy Avenger");
  assert.ok(raoRoll.macro.includes("{{Rao, Holy Avenger={[["));
  assert.ok(raoRoll.macro.includes("{{Slashing (1-Hand) Damage=[["));
  assert.ok(raoRoll.macro.includes("{{Slashing (2-Hand) Damage=[["));
  assert.ok(raoRoll.macro.includes("{{Radiant (Against Fiends Or Undead) Damage=[["));
  assert.ok(raoRoll.macro.includes("{{Radiant Damage=[["));
  assert.ok(raoRoll.macro.includes("{{Totals=}}"));
  assert.ok(raoRoll.macro.includes("{{Total 1-Handed Damage=[["));
  assert.ok(raoRoll.macro.includes("{{Total 2-Handed Damage=[["));

  const lanceRoll = rollWeaponAttack({ weapon: lance, stats: palStats, abilities: paladinSheet.abilities, characterName: "Saer Zanshin", mode: "crit1" });
  assertCleanMacro(lanceRoll.macro, "Saer Zanshin Dragonlance crit1");
  assert.ok(lanceRoll.macro.includes("{{Piercing Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Force (When You Hit A Dragon With This Weapon) Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Radiant Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Piercing Critical Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Force (When You Hit A Dragon With This Weapon) Critical Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Radiant Critical Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Total Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Total Critical Damage=[["));
  assert.ok(lanceRoll.macro.includes("{{Total Combined=[["));

  // Duplicate damage key safety: two identical Radiant Damage rows must suffix (2) instead of overwriting
  const dupRoll = rollWeaponAttack({
    weapon: {
      name: "Sunblade",
      attackType: "Melee Weapon",
      range: "5ft.",
      toHit: 12,
      damageFormula: "1d8 + 7",
      damageType: "Radiant",
      extraDamages: [{ formula: "1d8", type: "Radiant" }],
      abilityMod: 5,
    },
    stats: palStats,
    characterName: "Saer Zanshin",
    mode: "normal",
  });
  assertCleanMacro(dupRoll.macro, "duplicate damage key suffixing");
  assert.ok(dupRoll.macro.includes("{{Radiant Damage=[[") && dupRoll.macro.includes("{{Radiant Damage (2)=[["), `Duplicate key must suffix (2): ${dupRoll.macro}`);

  console.log("[PASS] Multi-damage, custom-named, Versatile 1H/2H, Paladin Radiant Strikes, Totals, and duplicate-key (2) parity verified.");
}

// 8. Multi-Die Spell Low-Roll Outliers (Chromatic Orb 1-per-4 vs All Other Spells 1-per-3)
{
  // 8a. Chromatic Orb: 1 low roll (2–3) per 4 dice + 100% guaranteed doubles
  for (let i = 0; i < 500; i++) {
    const orb2 = rollChromaticOrbDice(2); // Slot 2 -> 4d8 -> 1 low outlier in 2..3
    assert.equal(orb2.dice.length, 4);
    assert.ok(new Set(orb2.dice).size < 4, `Slot 2 Orb must guarantee doubles: ${JSON.stringify(orb2.dice)}`);
    const lowCount2 = orb2.dice.filter((d) => d === 2 || d === 3).length;
    assert.ok(lowCount2 >= 1, `Slot 2 Orb (4d8) must have >=1 low outlier (2–3): ${JSON.stringify(orb2.dice)}`);
  }
  for (let i = 0; i < 300; i++) {
    const orb6 = rollChromaticOrbDice(6); // Slot 6 -> 8d8 -> 2 low outliers in 2..3
    assert.equal(orb6.dice.length, 8);
    assert.ok(new Set(orb6.dice).size < 8, `Slot 6 Orb must guarantee doubles: ${JSON.stringify(orb6.dice)}`);
    const lowCount6 = orb6.dice.filter((d) => d === 2 || d === 3).length;
    assert.ok(lowCount6 >= 2, `Slot 6 Orb (8d8) must have >=2 low outliers (2–3): ${JSON.stringify(orb6.dice)}`);
  }

  // 8b. Finger of Death (7d8 + 30): Math.floor(7/3) = 2 low outliers in {2, 3}
  const wiz20 = computeCharacterStats({ level: 20, spellAbility: "INT", spellScore: 20 });
  const fodSpell = {
    name: "Finger of Death",
    level: 7,
    school: "Necromancy",
    range: "60ft.",
    rollKind: "save",
    saveAbility: "Constitution",
    damageFormula: "7d8 + 30",
    damageType: "Necrotic",
  };
  for (let i = 0; i < 500; i++) {
    const res = rollSheetSpell({ spell: fodSpell, stats: wiz20, characterName: "Sassette" });
    assertCleanMacro(res.macro, "Finger of Death 7d8+30");
    assert.equal(res.damageDice.length, 7);
    const lowD8 = res.damageDice.filter((d) => d === 2 || d === 3).length;
    assert.ok(lowD8 >= 2, `Finger of Death (7d8) must have >=2 dice in {2,3}: ${JSON.stringify(res.damageDice)}`);
    assert.ok(res.macro.includes("[7d8 + 30]"));
  }

  // 8c. Level 20 Poison Spray (4d12): Math.floor(4/3) = 1 low outlier in {3, 4, 5}, other 3 dice best-of-3 d12
  let psSum = 0;
  for (let i = 0; i < 500; i++) {
    const res = rollSpell({ spellId: "poison_spray", stats: wiz20, characterName: "Sassette", mode: "normal" });
    assertCleanMacro(res.macro, "Level 20 Poison Spray");
    assert.equal(res.damageDice.length, 4);
    const lowD12 = res.damageDice.filter((d) => d >= 3 && d <= 5).length;
    assert.ok(lowD12 >= 1, `Level 20 Poison Spray (4d12) must have >=1 die in {3,4,5}: ${JSON.stringify(res.damageDice)}`);
    psSum += res.damageTotal;
  }
  const psMean = psSum / 500;
  // Expected mean: 1 * 4.0 + 3 * 9.5 = ~32.5 (vs raw 4d12 = 26.0)
  assert.ok(psMean > 30.0 && psMean < 35.5, `Level 20 Poison Spray mean out of bounds (expected ~32.5): ${psMean.toFixed(2)}`);

  // 8d. Fireball (8d6): Math.floor(8/3) = 2 low outliers in {1, 2}
  const fireballSpell = {
    name: "Fireball",
    level: 3,
    school: "Evocation",
    range: "150ft.",
    rollKind: "save",
    saveAbility: "Dexterity",
    damageFormula: "8d6",
    damageType: "Fire",
  };
  for (let i = 0; i < 500; i++) {
    const res = rollSheetSpell({ spell: fireballSpell, stats: wiz20, characterName: "Sassette" });
    assert.equal(res.damageDice.length, 8);
    const lowD6 = res.damageDice.filter((d) => d === 1 || d === 2).length;
    assert.ok(lowD6 >= 2, `Fireball (8d6) must have >=2 dice in {1,2}: ${JSON.stringify(res.damageDice)}`);
  }

  // 8e. Level 11 Fire Bolt (3d10): Math.floor(3/3) = 1 low outlier in {2, 3, 4}
  const wiz11 = computeCharacterStats({ level: 11, spellAbility: "INT", spellScore: 20 });
  for (let i = 0; i < 500; i++) {
    const res = rollSpell({ spellId: "fire_bolt", stats: wiz11, characterName: "Sassette", mode: "normal" });
    assert.equal(res.damageDice.length, 3);
    const lowD10 = res.damageDice.filter((d) => d >= 2 && d <= 4).length;
    assert.ok(lowD10 >= 1, `Level 11 Fire Bolt (3d10) must have >=1 die in {2,3,4}: ${JSON.stringify(res.damageDice)}`);
  }

  // 8f. Intercepted Beyond20 Finger of Death & Fireball obey 1-per-3 low-outlier rule
  const b20Fod =
    "&{template:default} {{name=Finger of Death (Sassette)}} {{Source=7th Level Necromancy}} {{Range=60ft.}} {{Save=Constitution DC 19}} {{Necrotic Damage=[[ 60 [7d8 + 30] = (5 + 4 + 3 + 6 + 4 + 5 + 3) + 30]]}}";
  for (let i = 0; i < 200; i++) {
    const tx = transformBeyond20Macro(b20Fod, { mode: "normal" });
    assert.equal(tx.transformed, true);
    assertCleanMacro(tx.macro, "intercepted Finger of Death");
    const m = tx.macro.match(/\[7d8 \+ 30\] = \(([^)]+)\) \+ 30/);
    assert.ok(m, `Expected [7d8 + 30] breakdown: ${tx.macro}`);
    const faces = m[1].split("+").map((x) => parseInt(x.trim(), 10));
    assert.equal(faces.length, 7);
    assert.ok(faces.filter((d) => d === 2 || d === 3).length >= 2, `Intercepted Finger of Death missing 2 low d8s: ${faces}`);
  }

  console.log("[PASS] Multi-die spell low-roll outliers verified (Chromatic Orb 1-per-4 + doubles, Finger of Death 7d8, L20 Poison Spray 4d12, Fireball 8d6, L11 Fire Bolt 3d10, & Beyond20 interception).");
}

// 9. Multi-Die Weapons (Pure Best-of-3, 1 Kept Face/Die, NO Outliers), Embedded Prose Rolls & Grim Hollow 2024 Weapons
{
  assert.ok(GRIM_HOLLOW_2024_WEAPONS.length >= 42, `Expected >=42 Grim Hollow 2024 weapons, got ${GRIM_HOLLOW_2024_WEAPONS.length}`);
  assert.ok(PHB_2024_WEAPONS.some((w) => w.name === "Greatsword" && w.damageDice === "2d6"));

  const heroAbilities = [
    { abbr: "STR", score: 18, mod: 4 },
    { abbr: "DEX", score: 16, mod: 3 },
    { abbr: "CON", score: 16, mod: 3 },
    { abbr: "INT", score: 10, mod: 0 },
    { abbr: "WIS", score: 12, mod: 1 },
    { abbr: "CHA", score: 10, mod: 0 },
  ];
  const fighterStats = computeCharacterStats({ level: 5, critThreshold: 20 });

  // 9a. Greatsword (2d6 + 4) — pure Best-of-3 per d6 (mean ~4.96/die, NO forced 1–2 outlier!), single kept value per die
  const greatsword = buildWeaponFromArmory("phb_greatsword", heroAbilities, 3);
  let gsDieSum = 0;
  let gsTrials = 2000;
  for (let i = 0; i < gsTrials; i++) {
    const r = rollWeaponAttack({ weapon: greatsword, stats: fighterStats, abilities: heroAbilities, characterName: "Garrick", mode: "normal" });
    assertCleanMacro(r.macro, "Greatsword 2d6");
    assert.equal(r.damageDice.length, 2);
    assert.match(r.macro, /\[2d6 \+ 4\] = \(\d+ \+ \d+\) \+ 4/);
    gsDieSum += r.damageDice[0] + r.damageDice[1];
  }
  const gsPerDieMean = gsDieSum / (gsTrials * 2);
  assert.ok(Math.abs(gsPerDieMean - 4.958) <= 0.12, `Greatsword 2d6 must be pure Best-of-3 (~4.96/die): ${gsPerDieMean.toFixed(3)}`);

  // 9b. Grim Hollow 2024 Brutal Mastery (Wrath Axe 2d6: crit on 19–20 AND +1 crit die => 3d6 Critical Damage!)
  const wrathAxe = buildWeaponFromArmory("gh_wrath_axe", heroAbilities, 3);
  assert.equal(wrathAxe.isBrutal, true);
  assert.equal(wrathAxe.damageFormula, "2d6 + 4");
  assert.equal(wrathAxe.momentumDamageFormula, "2d8 + 4");

  const rng19 = () => 0.92; // randInt(1, 20) = 19
  const brutalCrit = rollWeaponAttack({
    weapon: wrathAxe,
    stats: fighterStats,
    abilities: heroAbilities,
    characterName: "Garrick",
    mode: "normal",
    critThreshold: 20,
    rng: rng19,
  });
  assertCleanMacro(brutalCrit.macro, "Grim Hollow Wrath Axe Brutal crit on 19");
  assert.equal(brutalCrit.attack.winningDie, 19);
  assert.equal(brutalCrit.isCrit, true, "Brutal weapon must crit on natural 19 even when base critThreshold is 20");
  assert.equal(brutalCrit.critDice.length, 3, "Brutal 2d6 weapon must roll 3d6 (+1 die) on Critical Damage");
  assert.ok(brutalCrit.macro.includes("[3d6]"), `Brutal crit must show [3d6]: ${brutalCrit.macro}`);

  // Champion Fighter (base critThreshold 19) + Brutal Claymore => crits on 18!
  const rng18 = () => 0.87; // randInt(1, 20) = 18
  const claymore = buildWeaponFromArmory("gh_claymore", heroAbilities, 3);
  const champBrutal = rollWeaponAttack({
    weapon: claymore,
    stats: computeCharacterStats({ level: 5, critThreshold: 19 }),
    abilities: heroAbilities,
    characterName: "Garrick",
    mode: "normal",
    critThreshold: 19,
    rng: rng18,
  });
  assert.equal(champBrutal.attack.winningDie, 18);
  assert.equal(champBrutal.isCrit, true, "Champion (19-20) + Brutal weapon must stack to 18-20");

  // 9c. Grim Hollow Momentum (Knightly Lance 2d6 -> 2d10), Strong-Draw (Arbalest STR+DEX), Cumbersome (Flame Bellows STR), Versatile (Knightly Sword 1d8/1d10)
  const kLance = buildWeaponFromArmory("gh_knightly_lance", heroAbilities, 3);
  const kLanceMom = rollWeaponAttack({
    weapon: kLance,
    stats: fighterStats,
    abilities: heroAbilities,
    characterName: "Garrick",
    mode: "normal",
    momentumActive: true,
  });
  assertCleanMacro(kLanceMom.macro, "Grim Hollow Knightly Lance Momentum");
  assert.ok(kLanceMom.macro.includes("[2d10 + 4]"), `Knightly Lance Momentum must upgrade to 2d10 + 4: ${kLanceMom.macro}`);

  const arbalest = buildWeaponFromArmory("gh_arbalest", heroAbilities, 3);
  assert.equal(arbalest.toHit, 6, "Arbalest attack uses DEX (+3) + PB (+3) = +6");
  assert.equal(arbalest.damageFormula, "2d6 + 7", "Strong-Draw Arbalest adds STR (+4) + DEX (+3) = +7 to damage");

  const flameBellows = buildWeaponFromArmory("gh_flame_bellows", heroAbilities, 3);
  assert.equal(flameBellows.toHit, 7, "Cumbersome Flame Bellows uses STR (+4) + PB (+3) = +7");
  assert.equal(flameBellows.damageFormula, "2d6 + 4");
  assert.equal(flameBellows.damageType, "Fire");

  const kSword = buildWeaponFromArmory("gh_knightly_sword", heroAbilities, 3);
  const kSwordRoll = rollWeaponAttack({ weapon: kSword, stats: fighterStats, abilities: heroAbilities, characterName: "Garrick" });
  assertCleanMacro(kSwordRoll.macro, "Grim Hollow Knightly Sword Versatile");
  assert.ok(kSwordRoll.macro.includes("{{Slashing (1-Hand) Damage=[[") && kSwordRoll.macro.includes("{{Slashing (2-Hand) Damage=[["));

  // Alias lookup & DDB sync enrichment for Grim Hollow weapons
  assert.equal(findArmoryWeapon("Hand Blunderbuss")?.name, "Blunderbuss, Hand");
  assert.equal(findArmoryWeapon("+2 Claymore")?.name, "Claymore");
  const ghSynced = normalizeSyncedSheet({
    characterName: "Vance",
    classes: [{ name: "Fighter", level: 5 }],
    level: 5,
    pb: 3,
    abilities: heroAbilities,
    weapons: [{ name: "Dragon Rifle", damageFormula: "" }],
    spells: [],
  });
  assert.equal(ghSynced.weapons[0].damageFormula, "2d6 + 3", "Synced Grim Hollow Dragon Rifle must auto-enrich 2d6 + DEX");

  // 9d. Intercepted Beyond20 attack description with embedded multi-die prose rolls
  const b20DescCard =
    "&{template:default} {{name=Claymore (Garrick)}} {{Description=On a hit, deals [[ 4 [2d6 + 4] = (0 + 0) + 4]] Slashing damage or [[ 3 [2d8] = (1 + 2)]] with Momentum.}}";
  const txDesc = transformBeyond20Macro(b20DescCard, { mode: "normal" });
  assert.equal(txDesc.transformed, true);
  assertCleanMacro(txDesc.macro, "intercepted weapon description embedded dice");
  assert.match(txDesc.macro, /\[2d6 \+ 4\] = \([1-6] \+ [1-6]\) \+ 4/);
  assert.match(txDesc.macro, /\[2d8\] = \([1-8] \+ [1-8]\)/);

  console.log(`[PASS] Multi-die weapons (Greatsword 2d6 pure Best-of-3), embedded attack description rolls, and all ${GRIM_HOLLOW_2024_WEAPONS.length} Grim Hollow 2024 Player's Guide weapons verified.`);
}

// 10. Guidance (+1d4) Switch on Ability Checks, Skills, Initiative & Intercepted Beyond20 Checks (NOT Saves/Attacks)
{
  // 10a. REROLL rollD20Check with guidance: true on Skill, Ability Check, & Initiative
  let d4Sum = 0;
  for (let i = 0; i < 1000; i++) {
    const sk = rollD20Check({ title: "Arcana (+10)", bonus: 10, characterName: "Sassette", mode: "normal", guidance: true });
    assertCleanMacro(sk.macro, "Arcana with Guidance");
    assert.match(sk.macro, /\{\{Arcana \(\+10\)=\{\[\[ \d+ \[1d20 \+ 10 \+ 1d4\] = \(\d+\) \+ 10 \+ \([1-4]\)\]\]\}\}\}/);
    assert.ok(sk.attack.blessVal >= 1 && sk.attack.blessVal <= 4);
    d4Sum += sk.attack.blessVal;
  }
  const d4Mean = d4Sum / 1000;
  // Best-of-3 d4 exact mean is 220/64 = 3.4375
  assert.ok(Math.abs(d4Mean - 3.4375) <= 0.15, `Guidance 1d4 mean out of bounds for Best-of-3 (expected ~3.44): ${d4Mean.toFixed(3)}`);

  const abChk = rollD20Check({ title: "Intelligence (+4)", bonus: 4, characterName: "Sassette", mode: "normal", guidance: true });
  assertCleanMacro(abChk.macro, "Ability Check with Guidance");
  assert.ok(abChk.macro.includes("[1d20 + 4 + 1d4]"));

  const initG = rollD20Check({ title: "Initiative (+3)", bonus: 3, characterName: "Sassette", mode: "normal", guidance: true, includeTracker: true });
  assertCleanMacro(initG.macro, "Initiative with Guidance");
  assert.ok(initG.macro.includes("[1d20 + 3 + 1d4]"));
  assert.ok(initG.macro.endsWith(`[[${initG.attack.total} &{tracker}]]`));

  // Guidance must NOT apply to Saving Throws or Death Saves
  const wisSave = rollD20Check({ title: "Wisdom Save (+4)", bonus: 4, characterName: "Sassette", mode: "normal", guidance: true, bless: false });
  assertCleanMacro(wisSave.macro, "Wisdom Save ignores Guidance");
  assert.ok(!wisSave.macro.includes("1d4"), `Guidance must NOT apply to Saving Throws: ${wisSave.macro}`);

  const deathSave = rollD20Check({ title: "Death Saving Throw", bonus: 0, characterName: "Sassette", mode: "normal", guidance: true, bless: false });
  assert.ok(!deathSave.macro.includes("1d4"), `Guidance must NOT apply to Death Saves: ${deathSave.macro}`);

  // 10b. Live Beyond20 interceptor with guidance: true
  const txSkillG = transformBeyond20Macro(
    "&{template:default} {{name=Sassette}} {{Perception (+5)={[[ 14 [1d20 + 5] = (9) + 5]]}}}",
    { mode: "normal", guidance: true }
  );
  assert.equal(txSkillG.transformed, true);
  assertCleanMacro(txSkillG.macro, "intercepted Beyond20 Perception + Guidance");
  assert.match(txSkillG.macro, /\[1d20 \+ 5 \+ 1d4\] = \(\d+\) \+ 5 \+ \([1-4]\)/);

  // Must not double-add + 1d4 if Beyond20 already included + 1d4
  const txAlreadyG = transformBeyond20Macro(
    "&{template:default} {{name=Sassette}} {{Perception (+5)={[[ 17 [1d20 + 5 + 1d4] = (9) + 5 + (3)]]}}}",
    { mode: "normal", guidance: true }
  );
  assert.equal((txAlreadyG.macro.match(/1d4/g) || []).length, 1, `Must not duplicate 1d4: ${txAlreadyG.macro}`);

  // Intercepted Beyond20 Initiative + Guidance updates &{tracker} with d4 included
  const txInitG = transformBeyond20Macro(
    "&{template:default} {{name=Sassette}} {{Initiative (+3)={[[ 12 [1d20 + 3] = (9) + 3]]}}}  [[12 &{tracker}]]",
    { mode: "normal", guidance: true }
  );
  assertCleanMacro(txInitG.macro, "intercepted Beyond20 Initiative + Guidance");
  assert.ok(txInitG.macro.includes("[1d20 + 3 + 1d4]"));
  assert.ok(txInitG.macro.endsWith(`[[${txInitG.winningTotal} &{tracker}]]`));

  // Intercepted Beyond20 Saving Throw and Attack MUST ignore guidance: true
  const txSaveNoG = transformBeyond20Macro(
    "&{template:default} {{name=Sassette}} {{Dexterity Save (+3)={[[ 12 [1d20 + 3] = (9) + 3]]}}}",
    { mode: "normal", guidance: true }
  );
  assert.ok(!txSaveNoG.macro.includes("1d4"), `Intercepted Save must ignore Guidance: ${txSaveNoG.macro}`);

  const txAtkNoG = transformBeyond20Macro(
    "&{template:default} {{name=Sassette}} {{Rapier={[[ 16 [1d20 + 6] = (10) + 6]]}}} {{Piercing Damage=[[ 8 [1d8 + 3] = (5) + 3]]}}",
    { mode: "normal", guidance: true }
  );
  assert.ok(!txAtkNoG.macro.includes("1d4"), `Intercepted Attack must ignore Guidance: ${txAtkNoG.macro}`);

  console.log("[PASS] Guidance (+1d4) switch verified on Ability Checks, Skills, Initiative, and Beyond20 interception (excluded from Saves & Attacks).");
}

// 11. Foundry VTT Compatibility & Exact Beyond20 Parity (Roll Data, HTML Cards, Live Interception, V14 & V11 ChatMessage)
{
  // 11a. buildFoundryRollData terms, negative modifiers, Bless/Guidance _critical_faces=20 isolation, crit/fail colors
  const negD20 = buildFoundryRollData("1d20 - 1", "(14) - 1", 13, {
    criticalFaces: 20,
    criticalLimit: 20,
  });
  assert.equal(negD20.formula, "1d20 - 1");
  assert.equal(negD20.total, 13);
  assert.equal(negD20.terms.length, 3);
  assert.equal(negD20.terms[0].class, "Die");
  assert.equal(negD20.terms[0].results[0].result, 14);
  assert.equal(negD20.terms[1].operator, "-");
  assert.equal(negD20.terms[2].number, 1);

  // Guidance/Bless 1d4 rolling 4 or 1 MUST NOT trigger crit/fail on a d20 roll
  const d20WithMaxD4 = buildFoundryRollData("1d20 + 5 + 1d4", "(12) + 5 + (4)", 21, {
    criticalFaces: 20,
    criticalLimit: 20,
  });
  assert.equal(d20WithMaxD4._rerollMeta.isCritHit, false, "1d4 max must not color d20 roll green");
  assert.equal(d20WithMaxD4._rerollMeta.isCritFail, false);
  const d20WithMinD4 = buildFoundryRollData("1d20 + 5 + 1d4", "(12) + 5 + (1)", 18, {
    criticalFaces: 20,
    criticalLimit: 20,
  });
  assert.equal(d20WithMinD4._rerollMeta.isCritFail, false, "1d4 min must not color d20 roll red");

  // Expanded crit threshold (19) highlights green
  const crit19 = buildFoundryRollData("1d20 + 7", "(19) + 7", 26, {
    criticalFaces: 20,
    criticalLimit: 19,
  });
  assert.equal(crit19._rerollMeta.isCritHit, true);
  assert.ok(renderBeyond20FoundryRollSpan(crit19).includes("beyond20-roll-detail-crit"));

  // Multi-die damage rolling both max and 1 gets crit-fail (blue)
  const mixedDmg = buildFoundryRollData("3d8", "(8 + 1 + 5)", 14);
  assert.equal(mixedDmg._rerollMeta.isCritHit, true);
  assert.equal(mixedDmg._rerollMeta.isCritFail, true);
  assert.ok(renderBeyond20FoundryRollSpan(mixedDmg).includes("beyond20-roll-detail-crit-fail"));

  // Discarded die gets beyond20-roll-detail-discarded
  const discRoll = buildFoundryRollData("1d20 + 6", "(7) + 6", 13, {
    discarded: true,
    criticalFaces: 20,
    criticalLimit: 20,
  });
  assert.ok(renderBeyond20FoundryRollSpan(discRoll).includes("beyond20-roll-detail-discarded"));

  // 11b. REROLL roll functions attach foundryPayload & render exact Beyond20 HTML cards
  const stats = computeCharacterStats({ level: 11, spellAbility: "INT", spellScore: 20 });
  const orbRes = rollSpell({
    spellId: "chromatic_orb",
    stats,
    characterName: "Sassette",
    avatarUrl: "https://example.com/sassette.png",
    mode: "crit2",
    slotLevel: 2,
    damageType: "Cold",
  });
  assert.ok(orbRes.foundryPayload, "rollSpell must attach foundryPayload");
  assert.equal(orbRes.foundryPayload.title, "Chromatic Orb");
  assert.equal(orbRes.foundryPayload.attackRolls.length, 2);
  assert.equal(orbRes.foundryPayload.attackRolls[0].terms[0].results[0].result, 20);
  assert.equal(orbRes.foundryPayload.attackRolls[0]._rerollMeta.discarded, false);
  assert.equal(orbRes.foundryPayload.attackRolls[1]._rerollMeta.discarded, true);
  const orbHtml = renderBeyond20FoundryCardHtml(orbRes.foundryPayload);
  assert.ok(orbHtml.includes('class="beyond20-message"'));
  assert.ok(orbHtml.includes('class="beyond20-character-avatar"'));
  assert.ok(orbHtml.includes("beyond20-roll-cells"));
  assert.ok(orbHtml.includes("beyond20-roll-detail-crit"));
  assert.ok(orbHtml.includes("beyond20-roll-detail-discarded"));
  assert.ok(orbHtml.includes("Cold Damage:"));
  assert.ok(orbHtml.includes("Cold Critical Damage:"));
  assert.ok(orbHtml.includes("beyond20-critical-damage"));
  assert.ok(!orbHtml.includes("1d0") && !orbHtml.includes("kh"), "No hidden roll formula leak in Foundry HTML");

  // Healing spell (.beyond20-healing) & Utility spell (<details open>)
  const healRes = rollSheetSpell({
    spell: {
      name: "Cure Wounds",
      level: 1,
      school: "Abjuration",
      range: "Touch",
      rollKind: "heal",
      damageFormula: "2d8",
      damageType: "Healing",
      addSpellMod: true,
      description: "A creature you touch regains hit points.",
    },
    stats,
    characterName: "Sassette",
  });
  const healHtml = renderBeyond20FoundryCardHtml(healRes.foundryPayload);
  assert.ok(healHtml.includes("beyond20-healing"));
  assert.ok(healHtml.includes("Healing:"));

  const utilRes = rollSheetSpell({
    spell: {
      name: "Shield",
      level: 1,
      school: "Abjuration",
      range: "Self",
      castingTime: "1 Reaction",
      duration: "1 Round",
      components: "V, S",
      rollKind: "utility",
      description: "An imperceptible barrier of magical force protects you (+5 AC).",
    },
    stats,
    characterName: "Sassette",
  });
  const utilHtml = renderBeyond20FoundryCardHtml(utilRes.foundryPayload);
  assert.ok(utilHtml.includes("<details open>"));
  assert.ok(utilHtml.includes("Casting Time"));

  // Versatile + Multi-damage weapon (Rao, Holy Avenger) renders Beyond20 Foundry Totals & Combined
  const raoWeapon = {
    name: "Rao, Holy Avenger",
    attackType: "Melee Weapon",
    range: "5ft.",
    toHit: 14,
    damageFormula: "1d8 + 10",
    versatileDamageFormula: "1d10 + 10",
    damageType: "Slashing",
    extraDamages: [
      { formula: "2d10", type: "Radiant (Against Fiends Or Undead)", conditional: false },
      { formula: "1d8", type: "Radiant", conditional: false },
    ],
    mastery: "Sap",
  };
  const raoRes = rollWeaponAttack({
    weapon: raoWeapon,
    stats,
    characterName: "Saer Zanshin",
    mode: "crit1",
  });
  const raoHtml = renderBeyond20FoundryCardHtml(raoRes.foundryPayload);
  assert.ok(raoHtml.includes("Mastery: </b><span>Sap</span>"));
  assert.ok(raoHtml.includes("beyond20-total-damage"));
  assert.ok(raoHtml.includes("1-Handed Damage:"));
  assert.ok(raoHtml.includes("2-Handed Damage:"));
  assert.ok(raoHtml.includes("beyond20-combined-damage"));
  assert.ok(raoHtml.includes("Total 1 Handed Combined:"));
  assert.ok(raoHtml.includes("Total 2 Handed Combined:"));

  // Checks, Guidance (+1d4) & Initiative in Foundry Payload
  const arcanaG = rollD20Check({
    title: "Arcana (+10)",
    bonus: 10,
    characterName: "Sassette",
    mode: "normal",
    guidance: true,
  });
  assert.equal(arcanaG.foundryPayload.title, "Arcana (+10)");
  assert.equal(arcanaG.foundryPayload.attackRolls[0].formula, "1d20 + 10 + 1d4");

  const initG = rollD20Check({
    title: "Initiative (+3)",
    bonus: 3,
    characterName: "Sassette",
    mode: "normal",
    guidance: true,
    includeTracker: true,
  });
  assert.equal(initG.foundryPayload.isInitiative, true);
  assert.equal(initG.foundryPayload.includeTracker, true);
  assert.equal(initG.foundryPayload.initiativeTotal, initG.attack.total);

  // 11c. Live Beyond20 Foundry VTT Request Interceptor (`transformBeyond20FvttRequest`)
  // 500x Chromatic Orb casts -> 100% matching doubles + 1 low outlier (2–3) on Slot 2 (4d8)
  for (let i = 0; i < 500; i++) {
    const txOrb = transformBeyond20FvttRequest(
      {
        action: "roll",
        type: "spell-attack",
        name: "Chromatic Orb",
        "level-school": "1st Level Evocation",
        "cast-at": "2nd",
        range: "90ft.",
        "casting-time": "1 Action",
        duration: "Instantaneous",
        components: "V, S, M",
        description: "You hurl an orb of energy.",
        rollAttack: true,
        rollDamage: true,
        "to-hit": "+7",
        damages: ["4d8"],
        "damage-types": ["Cold"],
        "critical-damages": ["4d8"],
        "critical-damage-types": ["Cold"],
        advantage: 0,
        whisper: 0,
        character: { name: "Sassette", type: "Character", avatar: "https://example.com/s.png", settings: {} },
      },
      { mode: "normal" }
    );
    assert.equal(txOrb.handled, true);
    const dmgFaces = txOrb.payload.damageRolls[0].rollData.terms[0].results.map((r) => r.result);
    assert.equal(dmgFaces.length, 4);
    assert.ok(new Set(dmgFaces).size < dmgFaces.length, `Intercepted FVTT Chromatic Orb missing doubles: ${dmgFaces}`);
    assert.ok(dmgFaces.some((f) => f === 2 || f === 3), `Intercepted FVTT Slot 2 Orb missing 2–3 low outlier: ${dmgFaces}`);
  }

  // Intercepted Finger of Death (7d8 -> 2 low outliers of 2–3)
  const txFod = transformBeyond20FvttRequest(
    {
      action: "roll",
      type: "spell-attack",
      name: "Finger of Death",
      "level-school": "7th Level Necromancy",
      range: "60ft.",
      "save-ability": "Constitution",
      "save-dc": "17",
      rollAttack: false,
      rollDamage: true,
      damages: ["7d8 + 30"],
      "damage-types": ["Necrotic"],
      character: { name: "Sassette", type: "Character", settings: {} },
    },
    { mode: "normal" }
  );
  assert.equal(txFod.handled, true);
  const fodFaces = txFod.payload.damageRolls[0].rollData.terms[0].results.map((r) => r.result);
  assert.equal(fodFaces.length, 7);
  assert.ok(fodFaces.filter((f) => f >= 2 && f <= 3).length >= 2, `Intercepted FVTT Finger of Death needs >=2 low d8s: ${fodFaces}`);

  // Intercepted Forced Crit on Versatile Weapon generates Critical Damage + Combined Totals
  const txRaoCrit = transformBeyond20FvttRequest(
    {
      action: "roll",
      type: "attack",
      name: "Rao, Holy Avenger",
      rollAttack: true,
      rollDamage: true,
      is_versatile: true,
      "to-hit": "+14",
      damages: ["1d8 + 10", "1d10 + 10", "2d10", "1d8"],
      "damage-types": ["Slashing (1-Hand)", "Slashing (2-Hand)", "Radiant (Against Fiends Or Undead)", "Radiant"],
      "critical-damages": ["1d8", "1d10", "2d10", "1d8"],
      "critical-damage-types": ["Slashing (1-Hand)", "Slashing (2-Hand)", "Radiant (Against Fiends Or Undead)", "Radiant"],
      character: { name: "Saer Zanshin", type: "Character", settings: {} },
    },
    { mode: "crit1" }
  );
  assert.equal(txRaoCrit.handled, true);
  assert.equal(txRaoCrit.payload.attackRolls[0].terms[0].results[0].result, 20);
  assert.ok(txRaoCrit.payload.damageRolls.some((d) => (d.flags & DAMAGE_FLAGS.CRITICAL) !== 0));
  assert.ok(txRaoCrit.payload.totalRolls.some((t) => t.label === "Total 1 Handed Combined"));
  assert.ok(txRaoCrit.payload.totalRolls.some((t) => t.label === "Total 2 Handed Combined"));

  // Intercepted Skill & Initiative with Guidance (+1d4), duplicate 1d4 prevention, and Save/Attack exclusion
  const txSkillG = transformBeyond20FvttRequest(
    {
      action: "roll",
      type: "skill",
      skill: "Perception",
      modifier: "+5",
      character: { name: "Sassette", type: "Character", settings: {} },
    },
    { mode: "normal", guidance: true }
  );
  assert.equal(txSkillG.handled, true);
  assert.equal(txSkillG.payload.attackRolls[0].formula, "1d20 + 5 + 1d4");

  const txSkillDup = transformBeyond20FvttRequest(
    {
      action: "roll",
      type: "skill",
      skill: "Perception",
      modifier: "+5",
      character: { name: "Sassette", type: "Character", settings: { "custom-roll-dice": "1d4" } },
    },
    { mode: "normal", guidance: true }
  );
  assert.equal((txSkillDup.payload.attackRolls[0].formula.match(/1d4/g) || []).length, 1, "Must not duplicate 1d4");

  const txInitG = transformBeyond20FvttRequest(
    {
      action: "roll",
      type: "initiative",
      initiative: "+3",
      character: { name: "Sassette", type: "Character", settings: {} },
    },
    { mode: "normal", guidance: true, includeTracker: true }
  );
  assert.equal(txInitG.payload.isInitiative, true);
  assert.equal(txInitG.payload.includeTracker, true);
  assert.equal(txInitG.payload.attackRolls[0].formula, "1d20 + 3 + 1d4");

  const txSaveNoG = transformBeyond20FvttRequest(
    {
      action: "roll",
      type: "saving-throw",
      name: "Wisdom",
      modifier: "+4",
      character: { name: "Sassette", type: "Character", settings: {} },
    },
    { mode: "normal", guidance: true }
  );
  assert.ok(!txSaveNoG.payload.attackRolls[0].formula.includes("1d4"), "FVTT Saving Throw must ignore Guidance");

  const txAtkNoG = transformBeyond20FvttRequest(
    {
      action: "roll",
      type: "attack",
      name: "Rapier",
      rollAttack: true,
      rollDamage: true,
      "to-hit": "+7",
      damages: ["1d8 + 4"],
      "damage-types": ["Piercing"],
      character: { name: "Sassette", type: "Character", settings: {} },
    },
    { mode: "normal", guidance: true }
  );
  assert.ok(!txAtkNoG.payload.attackRolls[0].formula.includes("1d4"), "FVTT Attack must ignore Guidance");

  // Non-roll requests pass through untouched
  assert.equal(transformBeyond20FvttRequest({ action: "roll", type: "avatar", character: { name: "Sassette" } }).handled, false);
  assert.equal(transformBeyond20FvttRequest({ action: "roll", type: "chat-message", message: "Hi" }).handled, false);

  // 11d. Simulated Foundry V14 (author + style) & V11 (user + type) postPayloadToFoundry + Combat Tracker verification
  const makeMockFvttEnv = (version) => {
    const createdMessages = [];
    const updatedCombatants = [];
    return {
      createdMessages,
      updatedCombatants,
      env: {
        game: {
          version,
          user: { id: "user_1" },
          actors: { contents: [{ id: "actor_sassette", name: "Sassette" }] },
          combat: {
            scene: { id: "scene_1" },
            combatants: { contents: [{ id: "comb_1", name: "Sassette" }] },
            getCombatantByToken: () => null,
            updateEmbeddedDocuments: async (_doc, updates) => {
              updatedCombatants.push(...updates);
            },
            createEmbeddedDocuments: async (_doc, creates) => {
              updatedCombatants.push(...creates);
            },
          },
        },
        canvas: { scene: { id: "scene_1" }, tokens: { controlled: [], placeables: [] } },
        CONFIG: { sounds: { dice: "sounds/dice.wav" } },
        CONST: {
          CHAT_MESSAGE_STYLES: { OTHER: 0, OOC: 1, IC: 2, EMOTE: 3, WHISPER: 4 },
          CHAT_MESSAGE_TYPES: { OTHER: 0, OOC: 1, IC: 2, EMOTE: 3, WHISPER: 4, ROLL: 5 },
          DICE_ROLL_MODES: { PUBLIC: "publicroll" },
        },
        Hooks: { once: () => {} },
        Roll: {
          fromData: (data) => ({
            ...data,
            getTooltip: async () => `<div class="dice-tooltip"><section class="tooltip-part">${data.formula}</section></div>`,
          }),
        },
        ChatMessage: {
          getSpeaker: ({ actor } = {}) => ({ actor: actor?.id || null, alias: actor?.name || "" }),
          getWhisperRecipients: () => [{ id: "gm_1" }],
          create: async (chatData, opts) => {
            createdMessages.push({ chatData, opts });
            return { id: `msg_${createdMessages.length}` };
          },
        },
      },
    };
  };

  const mockV14 = makeMockFvttEnv("14.367");
  const resV14 = await postPayloadToFoundry(initG.foundryPayload, mockV14.env);
  assert.equal(resV14.ok, true);
  assert.equal(mockV14.createdMessages.length, 1);
  const msgV14 = mockV14.createdMessages[0];
  assert.equal(msgV14.chatData.author, "user_1", "Foundry V14 must use `author`");
  assert.equal(msgV14.chatData.user, undefined, "Foundry V14 must not set deprecated `user`");
  assert.equal(msgV14.chatData.style, 1, "Foundry V14 public roll must use `style: OOC`");
  assert.equal(msgV14.chatData.type, undefined, "Foundry V14 must not overwrite DocumentTypeField `type`");
  assert.equal(msgV14.chatData.speaker.actor, "actor_sassette");
  assert.equal(msgV14.chatData.speaker.alias, "Sassette");
  assert.equal(msgV14.chatData.rolls.length, 1);
  assert.equal(msgV14.chatData.sound, "sounds/dice.wav");
  assert.ok(msgV14.chatData.content.includes('style="display: block;"'), "Foundry tooltip must be expanded");
  assert.equal(mockV14.updatedCombatants.length, 1, "Initiative must update Foundry Combat Tracker");
  assert.equal(mockV14.updatedCombatants[0].initiative, initG.attack.total);

  // GM whisper on V14
  const gmSave = rollD20Check({
    title: "Wisdom Save (+4)",
    bonus: 4,
    characterName: "Sassette",
    whisperMode: "gm",
  });
  await postPayloadToFoundry(gmSave.foundryPayload, mockV14.env);
  const gmMsg = mockV14.createdMessages[1];
  assert.equal(gmMsg.opts.rollMode, "gmroll");
  assert.deepEqual(gmMsg.chatData.whisper, ["gm_1"]);
  assert.equal(gmMsg.chatData.style, 4);

  // Legacy Foundry V11 (uses `user` + `type: ROLL`)
  const mockV11 = makeMockFvttEnv("11.315");
  await postPayloadToFoundry(orbRes.foundryPayload, mockV11.env);
  const msgV11 = mockV11.createdMessages[0];
  assert.equal(msgV11.chatData.user, "user_1", "Foundry V11 must use `user`");
  assert.equal(msgV11.chatData.type, 5, "Foundry V11 roll must use `type: ROLL`");
  assert.equal(msgV11.chatData.rolls.length, 4, "Chromatic Orb crit2 must attach 2 attack + 2 damage rolls");

  console.log("[PASS] Foundry VTT compatibility & exact Beyond20 parity verified (Roll.fromData, .beyond20-message HTML, live Beyond20 interception, V14 & V11 ChatMessage, & Combat Tracker).");
}

// 12. D&D Beyond Multi-URL Matching, Background/Discarded Tab API Sync & Public Fallback
{
  // 12a. extractDdbCharacterId covers standard, profile, campaign, builder, and query URLs, rejecting list & non-DDB URLs
  assert.equal(extractDdbCharacterId("https://www.dndbeyond.com/characters/12345678"), "12345678");
  assert.equal(extractDdbCharacterId("https://www.dndbeyond.com/characters/12345678/"), "12345678");
  assert.equal(extractDdbCharacterId("https://www.dndbeyond.com/profile/jake/characters/98765432"), "98765432");
  assert.equal(extractDdbCharacterId("https://www.dndbeyond.com/campaigns/55555/characters/11223344?foo=1"), "11223344");
  assert.equal(extractDdbCharacterId("https://www.dndbeyond.com/characters/44332211/builder/class/manage"), "44332211");
  assert.equal(extractDdbCharacterId("https://dndbeyond.com/characters/777777#spells"), "777777");
  assert.equal(extractDdbCharacterId("https://www.dndbeyond.com/characters"), null);
  assert.equal(extractDdbCharacterId("https://www.dndbeyond.com/profile/jake/characters"), null);
  assert.equal(extractDdbCharacterId("https://app.roll20.net/editor/characters/123456"), null);

  // 12b. API-only sync (domData = null, e.g. Chrome Memory-Saver discarded background DDB tab)
  const sampleApiPayload = {
    id: 98765432,
    name: "Sassette",
    decorations: { avatarUrl: "https://media.dndbeyond.com/avatars/sassette.png" },
    race: { fullName: "High Elf", weightSpeeds: { normal: { walk: 30 } }, racialTraits: [] },
    baseHitPoints: 34,
    bonusHitPoints: 0,
    removedHitPoints: 5,
    temporaryHitPoints: 4,
    classes: [
      {
        id: 101,
        level: 6,
        definition: { name: "Wizard", spellCastingAbilityId: 4 },
        subclassDefinition: { name: "Bladesinger" },
        classFeatures: [
          { definition: { name: "Bladesong", requiredLevel: 2, snippet: "Invoke Bladesong." } },
        ],
      },
    ],
    stats: [
      { id: 1, value: 8 },
      { id: 2, value: 16 },
      { id: 3, value: 14 },
      { id: 4, value: 18 },
      { id: 5, value: 12 },
      { id: 6, value: 10 },
    ],
    bonusStats: [],
    overrideStats: [],
    modifiers: {
      class: [
        { type: "proficiency", subType: "intelligence-saving-throws" },
        { type: "proficiency", subType: "wisdom-saving-throws" },
        { type: "proficiency", subType: "arcana" },
        { type: "expertise", subType: "arcana" },
        { type: "proficiency", subType: "perception" },
      ],
      feat: [
        { type: "bonus", subType: "hit-points-per-level", value: 2 },
        { type: "bonus", subType: "initiative", value: 3 },
      ],
    },
    characterValues: [{ typeId: 8, valueId: 501, value: "Moonblade Rapier" }],
    inventory: [
      {
        id: 501,
        equipped: true,
        isAttuned: true,
        definition: {
          id: 901,
          name: "Rapier, +1",
          filterType: "Weapon",
          attackType: 1,
          damage: { diceString: "1d8" },
          damageType: "Piercing",
          properties: [{ name: "Finesse" }],
          grantedModifiers: [{ type: "bonus", subType: "magic", fixedValue: 1 }],
        },
      },
    ],
    classSpells: [
      {
        characterClassId: 101,
        spells: [
          {
            prepared: true,
            definition: {
              name: "Chromatic Orb",
              level: 1,
              school: "Evocation",
              requiresAttackRoll: true,
              range: { origin: "Ranged", rangeValue: 90 },
              modifiers: [{ type: "damage", friendlySubtypeName: "Thunder", die: { diceString: "3d8" } }],
            },
          },
        ],
      },
    ],
    feats: [],
  };

  const parsedApi = parseDdbCharacterApiData(sampleApiPayload, "98765432");
  assert.equal(parsedApi.characterName, "Sassette");
  assert.equal(parsedApi.avatarUrl, "https://media.dndbeyond.com/avatars/sassette.png");
  assert.equal(parsedApi.level, 6);
  assert.equal(parsedApi.pb, 3);
  // HP: base 34 + (CON +2 + Tough +2) * 6 = 58 max, 58 - 5 = 53 current, 4 temp
  assert.deepEqual(parsedApi.hp, { current: 53, max: 58, temp: 4 });
  assert.equal(parsedApi.initiativeBonus, 6); // DEX +3 + Alert/bonus +3
  const intSave = parsedApi.saves.find((s) => s.abbr === "INT");
  assert.equal(intSave.proficient, true);
  assert.equal(intSave.bonus, 7); // INT +4 + PB +3
  const arcana = parsedApi.skills.find((s) => s.name === "Arcana");
  assert.equal(arcana.expertise, true);
  assert.equal(arcana.bonus, 10); // INT +4 + 2*PB (+6)
  const perception = parsedApi.skills.find((s) => s.name === "Perception");
  assert.equal(perception.proficient, true);
  assert.equal(perception.bonus, 4); // WIS +1 + PB +3
  assert.equal(parsedApi.weapons[0].name, "Moonblade Rapier");
  assert.equal(parsedApi.weapons[0].toHit, 7); // DEX +3 + PB +3 + Magic +1

  // Merge with null DOM (simulating discarded background tab) and normalize
  const mergedApiOnly = mergeApiAndDom(parsedApi, null);
  const normApiOnly = normalizeSyncedSheet(mergedApiOnly);
  assert.equal(normApiOnly.characterName, "Sassette");
  assert.equal(normApiOnly.hp.max, 58);
  assert.equal(normApiOnly.skills.find((s) => s.name === "Arcana").bonus, 10);
  assert.equal(normApiOnly.saves.find((s) => s.abbr === "INT").bonus, 7);
  assert.equal(normApiOnly.weapons.find((w) => w.name === "Moonblade Rapier").toHit, 7);

  // 12c. fetchDdbCharacterApi bearer-token path & automatic public fallback when cobalt-token fails
  const callsBearer = [];
  const resBearer = await fetchDdbCharacterApi("98765432", {
    fetchImpl: async (url, opts) => {
      callsBearer.push({ url, opts });
      if (url.includes("cobalt-token")) {
        return { ok: true, json: async () => ({ token: "tok_abc" }) };
      }
      assert.equal(opts.headers.Authorization, "Bearer tok_abc");
      return { ok: true, json: async () => ({ data: sampleApiPayload }) };
    },
  });
  assert.equal(resBearer.characterName, "Sassette");
  assert.equal(callsBearer.length, 2);

  let publicCalls = 0;
  const resPublicFallback = await fetchDdbCharacterApi("98765432", {
    fetchImpl: async (url, opts) => {
      if (url.includes("cobalt-token")) {
        return { ok: true, json: async () => ({ token: "expired_tok" }) };
      }
      if (opts.headers?.Authorization) {
        return { ok: false, status: 401 };
      }
      publicCalls++;
      return { ok: true, json: async () => ({ data: sampleApiPayload }) };
    },
  });
  assert.equal(publicCalls, 1, "Must automatically retry public GET when bearer token returns 401");
  assert.equal(resPublicFallback.characterName, "Sassette");

  console.log("[PASS] D&D Beyond multi-URL detection, API-only background/discarded tab sync, and bearer-to-public fallback verified.");
}

// 13. Roll20 Beyond20 Default (2024 Sheet) + OGL Template Interception Parity
{
  // 13a. REROLL generated Roll20 macros & `&{template:default}` interception stay strictly clean `&{template:default}` (zero 1d0/kh/~)
  const wizStats = computeCharacterStats({ level: 5, spellAbility: "INT", spellScore: 18 });
  const rOrb = rollSpell({
    spellId: "chromatic_orb",
    stats: wizStats,
    characterName: "Sassette",
    mode: "crit2",
    slotLevel: 2,
    damageType: "Thunder",
  });
  assertCleanMacro(rOrb.macro, "v0.8.2 REROLL default-template Chromatic Orb crit2");

  const b20DefaultOrb =
    "&{template:default} {{name=Sassette}} {{Source=1st Level Evocation}} {{Range=90ft.}} {{Chromatic Orb={[[ 17 [1d20 + 7] = (10) + 7]]} | [[ 12 [1d20 + 7] = (5) + 7]]}} {{Thunder Damage=[[ 14 [4d8] = (2 + 4 + 3 + 5)]]}}";
  const txDefaultOrb = transformBeyond20Macro(b20DefaultOrb, { mode: "crit2", critThreshold: 20 });
  assert.equal(txDefaultOrb.transformed, true);
  assert.equal(txDefaultOrb.isCrit, true);
  assertCleanMacro(txDefaultOrb.macro, "v0.8.2 intercepted default-template Chromatic Orb crit2");
  assert.ok(txDefaultOrb.macro.includes("{{Thunder Critical Damage=[["));

  // 13b. Raw Beyond20 OGL `&{template:atkdmg}` routed automatically via `transformBeyond20Macro`
  const oglRawAtk =
    "&{template:atkdmg} {{charname=Sassette}} {{rname=Rapier}} {{mod=+7}} {{normal=1}} {{r1=[[1d20cs>20 + 7]]}} {{attack=1}} {{damage=1}} {{dmg1flag=1}} {{dmg1=[[1d8 + 4]]}} {{dmg1type=Piercing}}";
  const txOglRaw = transformBeyond20Macro(oglRawAtk, { mode: "normal", critThreshold: 20 });
  assert.equal(txOglRaw.transformed, true);
  assert.ok(txOglRaw.macro.includes("&{template:atkdmg}"), `Must keep OGL atkdmg template: ${txOglRaw.macro}`);
  assertBalanced(txOglRaw.macro, "OGL raw atkdmg");
  assert.ok(!txOglRaw.macro.includes("kh") && !txOglRaw.macro.includes("~"), "No kh or ~ in OGL macro");
  assert.match(txOglRaw.macro, /\{\{r1=\[\[\s*\d+(?:\s*\+\s*1d0cs>[01]cf>[01])?\s*\[1d20 \+ 7\] = \(\d+\) \+ 7\]\]\}\}/);
  assert.match(txOglRaw.macro, /\{\{dmg1=\[\[\s*\d+\s*\[1d8 \+ 4\] = \([1-8]\) \+ 4\]\]\}\}/);

  // 13c. Digital Dice pre-rolled OGL `&{template:atkdmg}` with multi-damage ` | ` separator and `"Crit: "` prefix preserved
  const oglMultiDmg =
    "&{template:atkdmg} {{charname=Saer Zanshin}} {{rname=Rao, Holy Avenger}} {{mod=+15}} {{always=1}} {{r1=[[ 26 [1d20 + 15] = (11) + 15]]}} {{r2=[[ 22 [1d20 + 15] = (7) + 15]]}} {{attack=1}} {{damage=1}} {{dmg1flag=1}} {{dmg1=[[ 13 [1d8 + 10] = (3) + 10]]}} {{dmg1type=Slashing}} {{dmg2flag=1}} {{dmg2=[[ 10 [2d10] = (4 + 6)]] | [[ 4 [1d8] = (4)]]}} {{dmg2type=Radiant | Radiant}} {{crit1=Crit: [[ 4 [1d8] = (4)]]}} {{crit2=Crit: [[ 9 [2d10] = (3 + 6)]] | [[ 5 [1d8] = (5)]]}}";
  const txOglMulti = transformBeyond20OglMacro(oglMultiDmg, { mode: "normal", critThreshold: 20 });
  assert.equal(txOglMulti.transformed, true);
  assertBalanced(txOglMulti.macro, "OGL multi-damage atkdmg");
  assert.match(
    txOglMulti.macro,
    /\{\{dmg2=\[\[\s*\d+\s*\[2d10\] = \(\d+ \+ \d+\)\]\] \| \[\[\s*\d+\s*\[1d8\] = \(\d+\)\]\]\}\}/,
    `Must preserve " | " multi-damage separator in dmg2: ${txOglMulti.macro}`
  );
  assert.match(
    txOglMulti.macro,
    /\{\{crit1=Crit: \[\[\s*\d+\s*\[1d8\] = \(\d+\)\]\]\}\}/,
    `Must preserve "Crit: " prefix in crit1: ${txOglMulti.macro}`
  );
  assert.match(
    txOglMulti.macro,
    /\{\{crit2=Crit: \[\[\s*\d+\s*\[2d10\] = \(\d+ \+ \d+\)\]\] \| \[\[\s*\d+\s*\[1d8\] = \(\d+\)\]\]\}\}/,
    `Must preserve "Crit: " and " | " in crit2: ${txOglMulti.macro}`
  );

  // 13d. 500x Beyond20 OGL Chromatic Orb (Slot 2 = 4d8) -> 100% guaranteed doubles + >=1 low d8 (2–3) outlier
  const oglOrb =
    "&{template:atkdmg} {{charname=Sassette}} {{rname=Chromatic Orb}} {{spelllevel=2}} {{mod=+7}} {{normal=1}} {{r1=[[1d20cs>20 + 7]]}} {{attack=1}} {{damage=1}} {{dmg1flag=1}} {{dmg1=[[4d8]]}} {{dmg1type=Cold}}";
  for (let i = 0; i < 500; i++) {
    const txOrb = transformBeyond20Macro(oglOrb, { mode: "normal", sortOrbDice: i % 2 === 0 });
    assert.equal(txOrb.transformed, true);
    assertBalanced(txOrb.macro, `OGL Chromatic Orb #${i}`);
    const m = txOrb.macro.match(/\{\{dmg1=\[\[\s*\d+\s*\[4d8\] = \(([^)]+)\)\]\]\}\}/);
    assert.ok(m, `Missing OGL Chromatic Orb 4d8 breakdown: ${txOrb.macro}`);
    const faces = m[1].split("+").map((x) => parseInt(x.trim(), 10));
    assert.equal(faces.length, 4);
    assert.ok(new Set(faces).size < 4, `OGL Chromatic Orb missing doubles: ${faces}`);
    assert.ok(faces.some((f) => f === 2 || f === 3), `OGL Slot 2 Chromatic Orb missing 2–3 low outlier: ${faces}`);
  }

  // 13e. Forced `crit1` on non-crit OGL `&{template:atkdmg}` adds OGL `1d0cs>0cf>1` crit flag AND auto-generates `crit1`
  const txOglCrit = transformBeyond20Macro(oglRawAtk, { mode: "crit1", critThreshold: 20 });
  assert.equal(txOglCrit.transformed, true);
  assert.equal(txOglCrit.isCrit, true);
  assertBalanced(txOglCrit.macro, "OGL forced crit1");
  assert.ok(
    txOglCrit.macro.includes("{{r1=[[ 27 + 1d0cs>0cf>1 [1d20 + 7] = (20) + 7]]}}"),
    `OGL crit1 must emit Beyond20 OGL crit marker + 1d0cs>0cf>1: ${txOglCrit.macro}`
  );
  assert.match(
    txOglCrit.macro,
    /\{\{crit1=\[\[\s*\d+\s*\[1d8\] = \([1-8]\)\]\]\}\}/,
    `OGL forced crit1 must auto-populate crit1 damage: ${txOglCrit.macro}`
  );

  // 13f. Elven Accuracy on OGL `&{template:atkdmg}` matches Beyond20 `handleOGLRenderedRoll` (`{{always=1}}` + `{{r2=box2 | box3}}`)
  const txOglElven = transformBeyond20Macro(oglRawAtk, { mode: "elven", critThreshold: 20 });
  assert.equal(txOglElven.transformed, true);
  assertBalanced(txOglElven.macro, "OGL Elven Accuracy");
  assert.ok(txOglElven.macro.includes("{{always=1}}"), `OGL Elven must set always=1: ${txOglElven.macro}`);
  assert.match(
    txOglElven.macro,
    /\{\{r2=\[\[\s*\d+(?:\s*\+\s*1d0cs>[01]cf>[01])?\s*\[1d20 \+ 7\] = \(\d+\) \+ 7\]\] \| \[\[\s*\d+(?:\s*\+\s*1d0cs>[01]cf>[01])?\s*\[1d20 \+ 7\] = \(\d+\) \+ 7\]\]\}\}/,
    `OGL Elven must put 2nd and 3rd rolls in r2 joined by ' | ': ${txOglElven.macro}`
  );
  // Incoming Elven Accuracy OGL macro stays 3-die when REROLL mode is normal
  const txOglElvenPreserve = transformBeyond20Macro(txOglElven.macro, { mode: "normal" });
  assert.ok(txOglElvenPreserve.macro.includes("{{always=1}}") && /\{\{r2=[^}]+\|[^}]+\}\}/.test(txOglElvenPreserve.macro));

  // 13g. OGL `&{template:simple}` Skill & Initiative with `+ Guidance (1d4)` + `&{tracker}`, and Saving Throw ignoring Guidance
  const oglSkill =
    "&{template:simple} {{charname=Sassette}} {{rname=Perception}} {{mod=+5}} {{normal=1}} {{r1=[[1d20 + 5]]}}";
  const txOglSkillG = transformBeyond20Macro(oglSkill, { mode: "normal", guidance: true });
  assert.equal(txOglSkillG.transformed, true);
  assert.equal(txOglSkillG.cardKind, "check");
  assertBalanced(txOglSkillG.macro, "OGL simple skill + Guidance");
  assert.ok(txOglSkillG.macro.includes("{{mod=+5 + 1d4}}"), `OGL skill mod must append + 1d4: ${txOglSkillG.macro}`);
  assert.match(txOglSkillG.macro, /\[1d20 \+ 5 \+ 1d4\] = \(\d+\) \+ 5 \+ \([1-4]\)/);

  const oglInitInline =
    "&{template:simple} {{charname=Sassette}} {{rname=Initiative}} {{mod=+3}} {{normal=1}} {{r1=[[1d20 + 3 &{tracker}]]}}";
  const txOglInitInline = transformBeyond20Macro(oglInitInline, { mode: "normal", guidance: true });
  assert.equal(txOglInitInline.transformed, true);
  assertBalanced(txOglInitInline.macro, "OGL simple inline tracker initiative + Guidance");
  assert.ok(txOglInitInline.macro.includes("&{tracker}]]}}"), `OGL inline tracker must be preserved: ${txOglInitInline.macro}`);
  assert.ok(txOglInitInline.macro.includes("[1d20 + 3 + 1d4]"));

  const oglInitField =
    "&{template:simple} {{charname=Sassette}} {{rname=Initiative}} {{mod=+3}} {{normal=1}} {{r1=[[ 10 [1d20 + 3] = (7) + 3]]}} {{initiative=[[10 &{tracker}]]}}";
  const txOglInitField = transformBeyond20Macro(oglInitField, { mode: "normal", guidance: true });
  assert.equal(txOglInitField.transformed, true);
  assert.ok(
    txOglInitField.macro.includes(`{{initiative=[[${txOglInitField.winningTotal} &{tracker}]]}}`),
    `OGL initiative field must update to ${txOglInitField.winningTotal}: ${txOglInitField.macro}`
  );

  const oglSave =
    "&{template:simple} {{charname=Sassette}} {{rname=Wisdom Save}} {{mod=+4}} {{normal=1}} {{r1=[[1d20 + 4]]}}";
  const txOglSaveNoG = transformBeyond20Macro(oglSave, { mode: "normal", guidance: true });
  assert.equal(txOglSaveNoG.transformed, true);
  assert.ok(!txOglSaveNoG.macro.includes("1d4"), `OGL Saving Throw must ignore Guidance: ${txOglSaveNoG.macro}`);

  // 13h. OGL `&{template:dmg}` spell damage (Finger of Death 7d8 + 30 -> >=2 low d8s in 2–3)
  const oglFod =
    "&{template:dmg} {{charname=Sassette}} {{rname=Finger of Death}} {{spelllevel=7}} {{damage=1}} {{dmg1flag=1}} {{dmg1=[[7d8 + 30]]}} {{dmg1type=Necrotic}}";
  for (let i = 0; i < 200; i++) {
    const txFod = transformBeyond20Macro(oglFod, { mode: "normal" });
    assert.equal(txFod.transformed, true);
    assertBalanced(txFod.macro, `OGL Finger of Death #${i}`);
    const m = txFod.macro.match(/\[7d8 \+ 30\] = \(([^)]+)\) \+ 30/);
    assert.ok(m, `Expected OGL 7d8 + 30 breakdown: ${txFod.macro}`);
    const faces = m[1].split("+").map((x) => parseInt(x.trim(), 10));
    assert.equal(faces.length, 7);
    assert.ok(faces.filter((d) => d === 2 || d === 3).length >= 2, `OGL Finger of Death missing >=2 low d8s: ${faces}`);
  }

  console.log("[PASS] Roll20 Beyond20 Default (2024) + OGL (atkdmg/simple/dmg) template interception parity verified.");
}

console.log("ALL TESTS PASSED");
