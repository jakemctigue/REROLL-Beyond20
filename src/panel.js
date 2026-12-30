import {
  CHROMATIC_DAMAGE_TYPES,
  ROLL_MODES,
  cleanRangeText,
  computeCharacterStats,
  formatOrdinal,
  formatSignedShort,
  rollD20Check,
  rollSheetFeature,
  rollSheetSpell,
  rollWeaponAttack,
} from "./dice-engine.mjs";
import {
  GRIM_HOLLOW_2024_WEAPONS,
  PHB_2024_WEAPONS,
  buildDefaultSheet,
  buildWeaponFromArmory,
  normalizeSyncedSheet,
} from "./rules-2025.mjs";

const STORAGE_KEY = "reroll_beyond20_state_v1";
const LEGACY_STORAGE_KEYS = [
  "bladesinger_beta_state_v2",
  "bladesinger_beta_state_v1",
];

const DEFAULT_STATE = {
  characterName: "Sassette",
  level: 5,
  spellAbility: "INT",
  intScore: 18,
  critThreshold: 20,
  focusBonus: 0,
  damageBonus: 0,
  mode: "normal",
  whisperMode: "public",
  vttTarget: "auto",
  interceptBeyond20: true,
  bladesongActive: false,
  pactBladeActive: false,
  artificerIntActive: false,
  rageActive: false,
  sneakAttackActive: false,
  huntersMarkActive: false,
  hexActive: false,
  innateSorceryActive: false,
  bless: false,
  guidance: false,
  sortOrbDice: false,
  includeTracker: true,
  orbSlotLevel: 1,
  orbDamageType: "Thunder",
  activeTab: "spells",
  spellFilter: "",
  spellLevelFilter: "all",
  customWeapons: [],
  momentumByWeapon: {},
  syncedSheet: null,
};

let state = { ...DEFAULT_STATE };
let activeOrbCast = {
  slotLevel: 1,
  damageType: "Thunder",
  leapsUsed: 0,
  active: false,
};
const rollHistory = [];

const el = {
  btnStatus: document.getElementById("btn-status"),
  btnSidepanel: document.getElementById("btn-sidepanel"),
  btnSyncDdb: document.getElementById("btn-sync-ddb"),
  charHeading: document.getElementById("char-heading"),
  charSub: document.getElementById("char-sub"),
  outAc: document.getElementById("out-ac"),
  outHp: document.getElementById("out-hp"),
  lblAtk: document.getElementById("lbl-atk"),
  outAtk: document.getElementById("out-atk"),
  lblDc: document.getElementById("lbl-dc"),
  outDc: document.getElementById("out-dc"),
  outPb: document.getElementById("out-pb"),
  outInit: document.getElementById("out-init"),
  outInitTab: document.getElementById("out-init-tab"),
  outConc: document.getElementById("out-conc"),
  outCastStat: document.getElementById("out-cast-stat"),
  outCantrip: document.getElementById("out-cantrip"),
  btnRollInit: document.getElementById("btn-roll-init"),
  btnRollInitTab: document.getElementById("btn-roll-init-tab"),
  btnRollConc: document.getElementById("btn-roll-conc"),
  btnRollDeath: document.getElementById("btn-roll-death"),
  inputName: document.getElementById("input-name"),
  inputLevel: document.getElementById("input-level"),
  selectSpellAbility: document.getElementById("select-spell-ability"),
  inputInt: document.getElementById("input-int"),
  selectCritThresh: document.getElementById("select-crit-thresh"),
  inputFocus: document.getElementById("input-focus"),
  inputDmgMod: document.getElementById("input-dmg-mod"),
  syncFeedback: document.getElementById("sync-feedback"),
  selectMode: document.getElementById("select-mode"),
  selectWhisper: document.getElementById("select-whisper"),
  selectVttTarget: document.getElementById("select-vtt-target"),
  classToggles: document.getElementById("class-toggles"),
  wrapSortOrb: document.getElementById("wrap-sort-orb"),
  checkInterceptB20: document.getElementById("check-intercept-b20"),
  checkBless: document.getElementById("check-bless"),
  checkGuidance: document.getElementById("check-guidance"),
  checkSortOrb: document.getElementById("check-sort-orb"),
  checkTracker: document.getElementById("check-tracker"),
  sheetTabs: document.getElementById("sheet-tabs"),
  countSpells: document.getElementById("count-spells"),
  countAttacks: document.getElementById("count-attacks"),
  countFeatures: document.getElementById("count-features"),
  inputSpellFilter: document.getElementById("input-spell-filter"),
  selectSpellLevel: document.getElementById("select-spell-level"),
  selectAddWeapon: document.getElementById("select-add-weapon"),
  btnAddWeapon: document.getElementById("btn-add-weapon"),
  spellsList: document.getElementById("spells-list"),
  attacksList: document.getElementById("attacks-list"),
  abilitiesGrid: document.getElementById("abilities-grid"),
  skillsGrid: document.getElementById("skills-grid"),
  featuresList: document.getElementById("features-list"),
  btnClearLog: document.getElementById("btn-clear-log"),
  rollLog: document.getElementById("roll-log"),
};

function hasChromeRuntime() {
  return typeof chrome !== "undefined" && Boolean(chrome.runtime?.sendMessage);
}

function sendRuntimeMessage(payload) {
  return new Promise((resolve) => {
    if (!hasChromeRuntime()) {
      resolve({ ok: false, reason: "NO_CHROME_RUNTIME" });
      return;
    }
    try {
      chrome.runtime.sendMessage(payload, (response) => {
        if (chrome.runtime.lastError) {
          resolve({
            ok: false,
            reason: "RUNTIME_ERROR",
            detail: chrome.runtime.lastError.message,
          });
          return;
        }
        resolve(response || { ok: false, reason: "EMPTY_RESPONSE" });
      });
    } catch (err) {
      resolve({ ok: false, reason: "EXCEPTION", detail: String(err) });
    }
  });
}

function migrateMode(rawMode) {
  if (rawMode === "elven1") return "normal";
  if (rawMode === "elven2") return "elven";
  if (ROLL_MODES.some((m) => m.id === rawMode)) return rawMode;
  return "normal";
}

async function loadState() {
  let loaded = null;
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    const stored = await chrome.storage.local.get([
      STORAGE_KEY,
      ...LEGACY_STORAGE_KEYS,
    ]);
    if (stored?.[STORAGE_KEY]) {
      loaded = stored[STORAGE_KEY];
    } else if (stored?.[LEGACY_STORAGE_KEYS[0]]) {
      loaded = stored[LEGACY_STORAGE_KEYS[0]];
    } else if (stored?.[LEGACY_STORAGE_KEYS[1]]) {
      const prev = stored[LEGACY_STORAGE_KEYS[1]];
      loaded = {
        characterName: prev.characterName ?? DEFAULT_STATE.characterName,
        level: prev.level ?? DEFAULT_STATE.level,
        intScore: prev.intScore ?? DEFAULT_STATE.intScore,
        focusBonus: prev.focusBonus ?? DEFAULT_STATE.focusBonus,
        damageBonus: prev.damageBonus ?? DEFAULT_STATE.damageBonus,
        whisperMode: prev.whisperMode ?? DEFAULT_STATE.whisperMode,
        bless: Boolean(prev.bless),
        sortOrbDice: Boolean(prev.sortOrbDice),
        orbSlotLevel: prev.orbSlotLevel ?? DEFAULT_STATE.orbSlotLevel,
        orbDamageType: prev.orbDamageType ?? DEFAULT_STATE.orbDamageType,
        mode: "normal",
      };
    }
  }
  if (!loaded) {
    try {
      const raw =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem(LEGACY_STORAGE_KEYS[0]) ||
        localStorage.getItem(LEGACY_STORAGE_KEYS[1]);
      if (raw) {
        loaded = JSON.parse(raw);
      }
    } catch {
      // Ignore storage parse errors
    }
  }
  if (loaded) {
    state = { ...DEFAULT_STATE, ...loaded };
    state.mode = migrateMode(state.mode);
    if (state.syncedSheet?.synced && !loaded.spellAbility) {
      state.spellAbility = state.syncedSheet.spellcastingAbility || "INT";
    }
  }
}

function saveState() {
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    chrome.storage.local.set({ [STORAGE_KEY]: state }).catch(() => {});
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

function getEffectiveStats() {
  const base = computeCharacterStats({
    level: state.level,
    spellAbility: state.spellAbility || "INT",
    spellScore: state.intScore,
    abilities: state.syncedSheet?.abilities || null,
    focusBonus: state.focusBonus,
    damageBonus: state.damageBonus,
    critThreshold: state.critThreshold,
  });
  if (state.syncedSheet && state.syncedSheet.synced) {
    const s = state.syncedSheet;
    const syncedCastScore = s.spellScore ?? s.intScore;
    const syncedCastAbility = s.spellcastingAbility || "INT";
    const syncedChanged =
      syncedCastAbility !== (state.spellAbility || "INT") ||
      syncedCastScore !== state.intScore ||
      s.level !== state.level ||
      s.focusBonus !== state.focusBonus;
    if (
      !syncedChanged &&
      Number.isFinite(s.spellAttackBonus) &&
      Number.isFinite(s.spellSaveDC)
    ) {
      return {
        ...base,
        pb: s.pb ?? base.pb,
        spellAttackBonus: s.spellAttackBonus,
        spellSaveDC: s.spellSaveDC,
      };
    }
  }
  return base;
}

function appendCustomArmoryWeapons(sheet, stats) {
  const customIds = Array.isArray(state.customWeapons) ? state.customWeapons : [];
  if (customIds.length === 0) return sheet;
  const existingKeys = new Set(
    (sheet.weapons || []).map((w) => String(w.name || "").toLowerCase().trim())
  );
  const extras = [];
  for (const wid of customIds) {
    const built = buildWeaponFromArmory(wid, sheet.abilities, stats.pb, {
      hasRadiantStrikes: Boolean(sheet.capabilities?.hasRadiantStrikes),
    });
    if (!built) continue;
    const key = built.name.toLowerCase().trim();
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      extras.push(built);
    }
  }
  if (extras.length === 0) return sheet;
  return {
    ...sheet,
    weapons: [...(sheet.weapons || []), ...extras],
  };
}

function getActiveSheet() {
  const stats = getEffectiveStats();
  if (state.syncedSheet && state.syncedSheet.synced) {
    const caps = state.syncedSheet.capabilities || {
      hasSpellcasting: (state.syncedSheet.spells?.length || 0) > 0,
      hasChromaticOrb: (state.syncedSheet.spells || []).some(
        (sp) => sp.builtinId === "chromatic_orb"
      ),
      hasBladesong: /bladesing/i.test(state.syncedSheet.classesText || ""),
      hasPactBlade: false,
      hasArtificerIntWeapon: false,
      hasAgonizingBlast: false,
      rageDamage: 0,
      sneakAttackDice: 0,
      martialArtsDie: 0,
      hasHuntersMark: false,
      hasHex: false,
      hasInnateSorcery: false,
      hasRadiantStrikes: false,
      critThreshold: 20,
    };
    const merged = {
      ...state.syncedSheet,
      capabilities: caps,
      characterName: state.characterName || state.syncedSheet.characterName,
      level: stats.level,
      spellcastingAbility: stats.spellAbility,
      spellScore: stats.spellScore,
      spellMod: stats.spellMod,
      intScore: stats.intScore,
      intMod: stats.intMod,
      pb: stats.pb,
      focusBonus: stats.focusBonus,
      damageBonus: stats.damageBonus,
      spellAttackBonus: stats.spellAttackBonus,
      spellSaveDC: stats.spellSaveDC,
    };
    return appendCustomArmoryWeapons(merged, stats);
  }
  const defSheet = buildDefaultSheet({
    characterName: state.characterName,
    level: stats.level,
    spellAbility: stats.spellAbility,
    spellScore: stats.spellScore,
    intScore: stats.intScore,
    focusBonus: stats.focusBonus,
    damageBonus: stats.damageBonus,
  });
  return appendCustomArmoryWeapons(defSheet, stats);
}

function getActiveCombatModifiers(sheet) {
  const caps = sheet.capabilities || {};
  return {
    bladesongActive: Boolean(caps.hasBladesong && state.bladesongActive),
    pactBladeActive: Boolean(caps.hasPactBlade && state.pactBladeActive),
    artificerIntActive: Boolean(caps.hasArtificerIntWeapon && state.artificerIntActive),
    rageBonus: caps.rageDamage > 0 && state.rageActive ? caps.rageDamage : 0,
    sneakAttackDice:
      caps.sneakAttackDice > 0 && state.sneakAttackActive ? caps.sneakAttackDice : 0,
    huntersMarkActive: Boolean(caps.hasHuntersMark && state.huntersMarkActive),
    hexActive: Boolean(caps.hasHex && state.hexActive),
    innateSorceryActive: Boolean(caps.hasInnateSorcery && state.innateSorceryActive),
  };
}

function getPrimaryWeapon(sheet) {
  return (
    sheet.weapons?.find((w) => !w.twoHanded && !/unarmed/i.test(w.name)) ||
    sheet.weapons?.[0] ||
    null
  );
}

function populateSelects() {
  el.selectMode.textContent = "";
  for (const m of ROLL_MODES) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = m.label;
    el.selectMode.appendChild(opt);
  }

  if (el.selectAddWeapon) {
    el.selectAddWeapon.textContent = "";
    const ghGroup = document.createElement("optgroup");
    ghGroup.label = "Grim Hollow 2024 — Advanced Weapons";
    for (const w of GRIM_HOLLOW_2024_WEAPONS) {
      const opt = document.createElement("option");
      opt.value = w.id;
      const momTxt = w.momentumDice ? ` / Mom ${w.momentumDice}` : "";
      const brutTxt = w.isBrutal ? " · Brutal" : "";
      opt.textContent = `${w.name} (${w.damageDice}${momTxt}${brutTxt})`;
      ghGroup.appendChild(opt);
    }
    const phbGroup = document.createElement("optgroup");
    phbGroup.label = "PHB 2024 — Multi-Die & Core Weapons";
    for (const w of PHB_2024_WEAPONS) {
      const opt = document.createElement("option");
      opt.value = w.id;
      opt.textContent = `${w.name} (${w.damageDice}${w.versatileDice ? `/${w.versatileDice}` : ""})`;
      phbGroup.appendChild(opt);
    }
    el.selectAddWeapon.appendChild(ghGroup);
    el.selectAddWeapon.appendChild(phbGroup);
  }
}

function setActiveTab(tabId) {
  state.activeTab = tabId;
  const btns = el.sheetTabs.querySelectorAll(".tab-btn");
  for (const btn of btns) {
    const isMatch = btn.dataset.tab === tabId;
    btn.classList.toggle("is-active", isMatch);
    btn.setAttribute("aria-selected", String(isMatch));
  }
  for (const id of ["spells", "attacks", "checks", "features"]) {
    const pane = document.getElementById(`pane-${id}`);
    if (pane) pane.classList.toggle("is-active", id === tabId);
  }
  saveState();
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  }
}

async function refreshRoll20Status() {
  el.btnStatus.className = "status-pill status-checking";
  el.btnStatus.textContent = "Checking VTT...";
  const res = await sendRuntimeMessage({ type: "CHECK_VTT_STATUS" });
  const fvttOk = Boolean(res?.vtts?.fvtt?.connected);
  const r20Ok = Boolean(res?.vtts?.roll20?.connected);
  if (fvttOk && r20Ok) {
    el.btnStatus.className = "status-pill status-connected";
    el.btnStatus.textContent = "Foundry + Roll20";
  } else if (fvttOk) {
    el.btnStatus.className = "status-pill status-connected";
    el.btnStatus.textContent = "Foundry Connected";
  } else if (r20Ok || (res && res.connected)) {
    el.btnStatus.className = "status-pill status-connected";
    el.btnStatus.textContent = "Roll20 Connected";
  } else if (res && res.needsReload) {
    el.btnStatus.className = "status-pill status-fallback";
    el.btnStatus.textContent =
      res.reloadVtt === "fvtt" ? "Reload Foundry Tab" : "Reload Roll20 Tab";
  } else {
    el.btnStatus.className = "status-pill status-fallback";
    el.btnStatus.textContent = "Clipboard Fallback";
  }
}

function formatAttackSummary(result) {
  if (result.isSaveOnly || !result.attack) {
    return result.isSaveOnly ? "Save Spell" : "Card";
  }
  const { rolls, attackBonus, blessVal } = result.attack;
  const bonusStr = formatSignedShort(attackBonus);
  const blessStr = blessVal ? ` + ${blessVal}` : "";
  const formatted = rolls.map((r) => {
    const inner = `${r.die}${bonusStr}${blessStr}=${r.total}`;
    return r.discarded ? `[${inner}]` : `{${inner}}`;
  });
  return `d20: ${formatted.join(" | ")}`;
}

function renderRollLog() {
  el.rollLog.textContent = "";
  if (rollHistory.length === 0) {
    const p = document.createElement("p");
    p.className = "empty-log";
    p.textContent =
      "Click any spell, attack, skill, save, or feature above to post to Foundry VTT or Roll20.";
    el.rollLog.appendChild(p);
    return;
  }

  for (const item of rollHistory) {
    const card = document.createElement("div");
    card.className = `log-entry${item.result.isCrit ? " is-crit" : ""}`;

    const top = document.createElement("div");
    top.className = "log-top";

    const titleWrap = document.createElement("div");
    titleWrap.className = "log-title";
    titleWrap.textContent = item.result.spellTitle;
    if (item.result.isCrit) {
      const badge = document.createElement("span");
      badge.className = "crit-badge";
      badge.textContent = "CRIT";
      titleWrap.appendChild(badge);
    }

    const delivery = document.createElement("span");
    delivery.className = "log-delivery";
    delivery.textContent = item.deliveryLabel;

    top.appendChild(titleWrap);
    top.appendChild(delivery);

    const body = document.createElement("div");
    body.className = "log-body";
    const segments = [];
    if (item.result.attack) segments.push(formatAttackSummary(item.result));
    if (item.result.damageDice?.length > 0 || item.result.damageTotal > 0) {
      const modPart =
        item.result.damageBonus > 0
          ? ` + ${item.result.damageBonus}`
          : item.result.damageBonus < 0
            ? ` - ${Math.abs(item.result.damageBonus)}`
            : "";
      const dicePart =
        item.result.damageDice.length > 0
          ? `(${item.result.damageDice.join(" + ")})${modPart} = ${item.result.damageTotal}`
          : `${item.result.damageTotal}`;
      const doublesText =
        item.result.doubledFaces?.length > 0
          ? ` (Doubles: ${item.result.doubledFaces.map((f) => `${f}s`).join(", ")})`
          : "";
      segments.push(
        `${item.result.damageType || "Dmg"}: ${dicePart}${doublesText}`
      );
    }
    if (item.result.isCrit && item.result.critTotal > 0) {
      segments.push(
        `Crit: (${item.result.critDice.join(" + ")}) = +${item.result.critTotal}`
      );
    }
    body.textContent = segments.join(" | ") || "Posted card to VTT";

    const actions = document.createElement("div");
    actions.className = "log-actions";

    const time = document.createElement("span");
    time.className = "log-time";
    time.textContent = item.timestamp;

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ghost-btn";
    copyBtn.textContent = "Copy Macro";
    copyBtn.addEventListener("click", async () => {
      await copyToClipboard(item.result.macro);
      copyBtn.textContent = "Copied!";
      setTimeout(() => {
        copyBtn.textContent = "Copy Macro";
      }, 1200);
    });

    actions.appendChild(time);
    actions.appendChild(copyBtn);

    card.appendChild(top);
    card.appendChild(body);
    card.appendChild(actions);
    el.rollLog.appendChild(card);
  }
}

async function deliverMacroResult(result) {
  const activeSheet = getActiveSheet();
  const foundryPayload = result.foundryPayload
    ? {
        ...result.foundryPayload,
        avatarUrl: result.foundryPayload.avatarUrl || activeSheet?.avatarUrl || null,
      }
    : null;

  const sendRes = await sendRuntimeMessage({
    type: "SEND_TO_VTT",
    message: result.macro,
    foundryPayload,
    characterName: result.characterName,
    vttTarget: state.vttTarget || "auto",
  });

  let deliveryLabel =
    sendRes?.vtt === "both"
      ? "Sent to Roll20 + Foundry"
      : sendRes?.vtt === "fvtt"
        ? "Sent to Foundry"
        : "Sent to Roll20";
  if (!sendRes || !sendRes.ok) {
    const copied = await copyToClipboard(result.macro);
    if (sendRes?.reason === "FVTT_NOT_LOGGED_IN") {
      deliveryLabel = copied ? "Join Foundry World (Copied)" : "Join Foundry World";
    } else if (sendRes?.reason === "TAB_UNREACHABLE") {
      const vttLabel = sendRes?.vtt === "fvtt" ? "Foundry" : "Roll20";
      deliveryLabel = copied ? `Reload ${vttLabel} (Copied)` : `Reload ${vttLabel} Tab`;
    } else {
      deliveryLabel = copied ? "Copied to Clipboard" : "Macro Ready";
    }
    refreshRoll20Status();
  } else {
    el.btnStatus.className = "status-pill status-connected";
    el.btnStatus.textContent =
      sendRes.vtt === "both"
        ? "Foundry + Roll20"
        : sendRes.vtt === "fvtt"
          ? "Foundry Connected"
          : "Roll20 Connected";
  }

  rollHistory.unshift({
    result,
    deliveryLabel,
    timestamp: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  });
  if (rollHistory.length > 18) {
    rollHistory.pop();
  }
  renderRollLog();
}

function renderClassToggles(sheet) {
  const caps = sheet.capabilities || {};
  el.classToggles.textContent = "";

  const defs = [];
  if (caps.hasBladesong) {
    defs.push({
      key: "bladesongActive",
      label: "Bladesong (2025)",
      cls: "check-bladesong",
      title: "Use INT for proficient non-two-handed weapons & +INT to AC and Concentration saves",
    });
  }
  if (caps.hasPactBlade) {
    defs.push({
      key: "pactBladeActive",
      label: "Pact Blade (CHA)",
      cls: "check-class-purple",
      title: "Use CHA for weapon attack & damage rolls",
    });
  }
  if (caps.hasArtificerIntWeapon) {
    defs.push({
      key: "artificerIntActive",
      label: "INT Weapon",
      cls: "check-bladesong",
      title: "Battle Smith / Armorer: Use INT for weapon attack & damage rolls",
    });
  }
  if (caps.rageDamage > 0) {
    defs.push({
      key: "rageActive",
      label: `Rage (+${caps.rageDamage})`,
      cls: "check-class-red",
      title: `Add +${caps.rageDamage} Rage damage to melee weapon attacks`,
    });
  }
  if (caps.sneakAttackDice > 0) {
    defs.push({
      key: "sneakAttackActive",
      label: `Sneak Attack (${caps.sneakAttackDice}d6)`,
      cls: "check-class-amber",
      title: `Append ${caps.sneakAttackDice}d6 Sneak Attack (doubled on crits) to Finesse & Ranged weapon attacks`,
    });
  }
  if (caps.hasHuntersMark) {
    defs.push({
      key: "huntersMarkActive",
      label: "Hunter's Mark (+1d6)",
      cls: "check-class-green",
      title: "Append 1d6 Hunter's Mark damage (doubled on crits) to weapon & attack rolls",
    });
  }
  if (caps.hasHex) {
    defs.push({
      key: "hexActive",
      label: "Hex (+1d6)",
      cls: "check-class-purple",
      title: "Append 1d6 Hex necrotic damage (doubled on crits) to weapon & spell attack rolls",
    });
  }
  if (caps.hasInnateSorcery) {
    defs.push({
      key: "innateSorceryActive",
      label: "Innate Sorcery (+1 DC)",
      cls: "check-class-amber",
      title: "Add +1 to spell Save DC while Innate Sorcery is active",
    });
  }

  for (const def of defs) {
    const label = document.createElement("label");
    label.className = `check-pill ${def.cls}`.trim();
    label.title = def.title;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(state[def.key]);
    input.addEventListener("change", () => {
      state[def.key] = input.checked;
      saveState();
      renderAll();
    });
    const span = document.createElement("span");
    span.textContent = def.label;
    label.appendChild(input);
    label.appendChild(span);
    el.classToggles.appendChild(label);
  }

  if (el.wrapSortOrb) {
    el.wrapSortOrb.style.display = caps.hasChromaticOrb ? "" : "none";
  }
}

function renderSummaryHeader(sheet, stats) {
  const mods = getActiveCombatModifiers(sheet);
  const bladesongAc = mods.bladesongActive ? Math.max(1, stats.intMod) : 0;
  const effectiveAc = (sheet.ac ?? 13) + bladesongAc;
  const conSave = sheet.saves.find((s) => s.abbr === "CON")?.bonus ?? 0;
  const concBonus = conSave + (mods.bladesongActive ? Math.max(0, stats.intMod) : 0);

  const isNonCaster =
    !sheet.capabilities?.hasSpellcasting && (sheet.spells?.length || 0) === 0;

  el.charHeading.textContent = sheet.characterName;
  el.charSub.textContent = `${sheet.classesText || `Level ${stats.level}`} · ${
    sheet.synced ? "DDB Synced (2025)" : "2025 Rules"
  }`;
  el.outAc.textContent = bladesongAc > 0 ? `${effectiveAc}*` : String(effectiveAc);
  el.outHp.textContent = `${sheet.hp?.current ?? 0}/${sheet.hp?.max ?? 0}`;

  if (isNonCaster) {
    const atkWeapons = (sheet.weapons || []).filter((w) => !w.isSaveAction && Number.isFinite(Number(w.toHit)));
    const bestHit =
      atkWeapons.length > 0
        ? Math.max(...atkWeapons.map((w) => Number(w.toHit)))
        : stats.pb;
    const perc = sheet.skills?.find((s) => /perception/i.test(s.name));
    el.lblAtk.textContent = "Best Atk";
    el.outAtk.textContent = formatSignedShort(bestHit);
    el.lblDc.textContent = "Pass. Perc";
    el.outDc.textContent = String(10 + (perc?.bonus ?? 0));
  } else {
    const effDc = stats.spellSaveDC + (mods.innateSorceryActive ? 1 : 0);
    el.lblAtk.textContent = "Spell Atk";
    el.outAtk.textContent = formatSignedShort(stats.spellAttackBonus);
    el.lblDc.textContent = "Save DC";
    el.outDc.textContent = mods.innateSorceryActive ? `${effDc}*` : String(effDc);
  }

  el.outPb.textContent = formatSignedShort(stats.pb);
  const initStr = formatSignedShort(sheet.initiativeBonus ?? 0);
  el.outInit.textContent = initStr;
  el.outInitTab.textContent = initStr;
  el.outConc.textContent = formatSignedShort(concBonus);
  el.outCastStat.textContent = `${stats.spellAbility} ${formatSignedShort(stats.spellMod)}`;
  el.outCantrip.textContent =
    stats.cantripDice === 1 ? "1 die" : `${stats.cantripDice} dice`;

  el.countSpells.textContent = String(sheet.spells.length);
  el.countAttacks.textContent = String(sheet.weapons.length);
  el.countFeatures.textContent = String(sheet.features.length);
}

function renderSpellsTab(sheet, stats) {
  el.spellsList.textContent = "";
  const query = (state.spellFilter || "").trim().toLowerCase();
  const lvlFilter = state.spellLevelFilter || "all";

  const filtered = sheet.spells.filter((sp) => {
    if (lvlFilter !== "all" && String(sp.level) !== lvlFilter) return false;
    if (query && !sp.name.toLowerCase().includes(query)) return false;
    return true;
  });

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-log";
    empty.textContent =
      sheet.spells.length === 0
        ? "No spells on this character sheet — use the Attacks tab."
        : "No matching spells found.";
    el.spellsList.appendChild(empty);
    return;
  }

  const mods = getActiveCombatModifiers(sheet);
  const dcBonus = mods.innateSorceryActive ? 1 : 0;

  const dmgSuffix =
    stats.damageBonus > 0
      ? ` + ${stats.damageBonus}`
      : stats.damageBonus < 0
        ? ` - ${Math.abs(stats.damageBonus)}`
        : "";

  for (const sp of filtered) {
    const card = document.createElement("article");
    const themeClass =
      sp.builtinId === "fire_bolt"
        ? "spell-fire"
        : sp.builtinId === "poison_spray"
          ? "spell-poison"
          : sp.builtinId === "chromatic_orb"
            ? "spell-orb"
            : sp.rollKind === "heal"
              ? "spell-heal"
              : sp.rollKind === "blade_cantrip" || sp.rollKind === "true_strike_2025"
                ? "spell-weapon"
                : "";
    card.className = `card spell-card ${themeClass}`.trim();

    const head = document.createElement("div");
    head.className = "spell-head";

    const info = document.createElement("div");
    const titleRow = document.createElement("div");
    titleRow.className = "spell-title-row";

    const h3 = document.createElement("h3");
    h3.textContent = sp.name;
    titleRow.appendChild(h3);

    const badge = document.createElement("span");
    badge.className =
      sp.rulesEdition === "ddb_extension"
        ? "edition-badge badge-ddb"
        : "edition-badge badge-2025";
    badge.textContent = sp.rulesEdition === "ddb_extension" ? "DDB" : "2025";
    badge.title =
      sp.rulesEdition === "ddb_extension"
        ? "Not in 2025 core rules — preserved from your D&D Beyond sheet"
        : "2025 Ruleset";
    titleRow.appendChild(badge);

    const meta = document.createElement("p");
    meta.className = "spell-meta";
    const lvlLabel = sp.level === 0 ? "Cantrip" : `${formatOrdinal(sp.level)} Lvl`;
    if (sp.builtinId === "chromatic_orb") {
      const orbDiceCount = 2 + Number(state.orbSlotLevel || 1);
      meta.textContent = `${lvlLabel} · 90ft. · ${orbDiceCount}d8${dmgSuffix} · Guaranteed Doubles`;
    } else if (sp.builtinId === "fire_bolt") {
      meta.textContent = `Cantrip · 120ft. · ${stats.cantripDice}d10${dmgSuffix} Fire · best of 3/die`;
    } else if (sp.builtinId === "poison_spray") {
      meta.textContent = `Cantrip · 30ft. · Attack · ${stats.cantripDice}d12${dmgSuffix} Poison · best of 3/die`;
    } else if (sp.rollKind === "save") {
      const shownDc = (sp.saveDC ?? stats.spellSaveDC) + dcBonus;
      meta.textContent = `${lvlLabel} · ${cleanRangeText(sp.range) || "Self"} · ${sp.saveAbility || "Save"} DC ${shownDc}${
        sp.damageFormula ? ` · ${sp.damageFormula} ${sp.damageType || ""}` : ""
      }${sp.castingAbility && sp.castingAbility !== stats.spellAbility ? ` · ${sp.castingAbility}` : ""}`;
    } else if (sp.rollKind === "attack") {
      meta.textContent = `${lvlLabel} · ${cleanRangeText(sp.range) || "Self"} · Atk ${formatSignedShort(
        sp.toHit ?? stats.spellAttackBonus
      )}${sp.damageFormula ? ` · ${sp.damageFormula} ${sp.damageType || ""}` : ""}${
        sp.castingAbility && sp.castingAbility !== stats.spellAbility ? ` · ${sp.castingAbility}` : ""
      }`;
    } else if (sp.rollKind === "blade_cantrip") {
      const extraD8 = Math.max(0, stats.cantripDice - 1);
      meta.textContent = `Cantrip · Weapon + ${extraD8 > 0 ? `${extraD8}d8 ` : ""}${
        sp.bladeDamageType
      } · Rider ${stats.cantripDice}d8`;
    } else if (sp.rollKind === "true_strike_2025") {
      const extraD6 = Math.max(0, stats.cantripDice - 1);
      meta.textContent = `Cantrip · ${sp.castingAbility || stats.spellAbility} Weapon${
        extraD6 > 0 ? ` + ${extraD6}d6` : ""
      } Radiant`;
    } else if (sp.rollKind === "heal") {
      meta.textContent = `${lvlLabel} · ${cleanRangeText(sp.range) || "Touch"} · ${sp.damageFormula || "Healing"}${
        sp.castingAbility && sp.castingAbility !== stats.spellAbility ? ` · ${sp.castingAbility}` : ""
      }`;
    } else {
      meta.textContent = `${lvlLabel} · ${sp.school || "Spell"} · ${cleanRangeText(sp.range) || "Self"}`;
    }

    info.appendChild(titleRow);
    info.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "spell-actions-inline";

    let slotSelect = null;
    if (sp.level > 0 && sp.canUpcast && sp.builtinId !== "chromatic_orb") {
      slotSelect = document.createElement("select");
      slotSelect.className = "slot-mini";
      slotSelect.setAttribute("aria-label", `Cast slot for ${sp.name}`);
      for (let s = sp.level; s <= 9; s++) {
        const opt = document.createElement("option");
        opt.value = String(s);
        opt.textContent = `L${s}`;
        slotSelect.appendChild(opt);
      }
      actions.appendChild(slotSelect);
    }

    const castBtn = document.createElement("button");
    castBtn.type = "button";
    const btnTheme =
      sp.builtinId === "fire_bolt"
        ? "cast-fire"
        : sp.builtinId === "poison_spray"
          ? "cast-poison"
          : sp.builtinId === "chromatic_orb"
            ? "cast-orb"
            : sp.rollKind === "heal"
              ? "cast-heal"
              : sp.rollKind === "blade_cantrip" || sp.rollKind === "true_strike_2025"
                ? "cast-weapon"
                : "cast-spell";
    castBtn.className = `cast-btn ${btnTheme}`;
    castBtn.textContent =
      sp.builtinId === "chromatic_orb"
        ? "Cast Orb"
        : sp.rollKind === "utility"
          ? "Post"
          : "Cast";

    castBtn.addEventListener("click", () => {
      if (sp.builtinId === "chromatic_orb") {
        castChromaticOrb(sp, { isLeap: false });
      } else {
        const chosenSlot = slotSelect ? parseInt(slotSelect.value, 10) : sp.level;
        castSheetSpell(sp, { slotLevel: chosenSlot });
      }
    });

    actions.appendChild(castBtn);
    head.appendChild(info);
    head.appendChild(actions);
    card.appendChild(head);

    // Special Chromatic Orb Slot, Damage Type, and Leap controls
    if (sp.builtinId === "chromatic_orb") {
      const orbControls = document.createElement("div");
      orbControls.className = "orb-controls";

      const slotField = document.createElement("label");
      slotField.className = "field";
      const slotLbl = document.createElement("span");
      slotLbl.textContent = "Slot Level";
      const orbSlotSel = document.createElement("select");
      for (let s = 1; s <= 9; s++) {
        const opt = document.createElement("option");
        opt.value = String(s);
        opt.textContent = `Slot ${s} (${2 + s}d8)`;
        orbSlotSel.appendChild(opt);
      }
      orbSlotSel.value = String(state.orbSlotLevel);
      orbSlotSel.addEventListener("change", () => {
        state.orbSlotLevel = parseInt(orbSlotSel.value, 10) || 1;
        saveState();
        renderAll();
      });
      slotField.appendChild(slotLbl);
      slotField.appendChild(orbSlotSel);

      const typeField = document.createElement("label");
      typeField.className = "field";
      const typeLbl = document.createElement("span");
      typeLbl.textContent = "Damage Type";
      const orbTypeSel = document.createElement("select");
      for (const t of CHROMATIC_DAMAGE_TYPES) {
        const opt = document.createElement("option");
        opt.value = t;
        opt.textContent = t;
        orbTypeSel.appendChild(opt);
      }
      orbTypeSel.value = state.orbDamageType;
      orbTypeSel.addEventListener("change", () => {
        state.orbDamageType = orbTypeSel.value;
        saveState();
      });
      typeField.appendChild(typeLbl);
      typeField.appendChild(orbTypeSel);

      orbControls.appendChild(slotField);
      orbControls.appendChild(typeField);
      card.appendChild(orbControls);

      const leapRow = document.createElement("div");
      leapRow.className = "orb-leap-row";
      const leapStatus = document.createElement("span");
      leapStatus.className = "leap-status";
      const leapBtn = document.createElement("button");
      leapBtn.type = "button";
      leapBtn.className = "ghost-btn leap-btn";

      if (!activeOrbCast.active) {
        leapStatus.textContent = "Cast Chromatic Orb to enable Leap bounces.";
        leapBtn.textContent = `Roll Leap (0/${state.orbSlotLevel})`;
        leapBtn.disabled = true;
      } else {
        const remaining = activeOrbCast.slotLevel - activeOrbCast.leapsUsed;
        if (remaining > 0) {
          leapStatus.textContent = `Active Slot ${activeOrbCast.slotLevel} ${activeOrbCast.damageType} — ${remaining} leap(s) left.`;
          leapBtn.textContent = `Roll Leap (${activeOrbCast.leapsUsed + 1}/${activeOrbCast.slotLevel})`;
          leapBtn.disabled = false;
        } else {
          leapStatus.textContent = `Max leaps reached (${activeOrbCast.slotLevel}/${activeOrbCast.slotLevel}).`;
          leapBtn.textContent = "Leaps Exhausted";
          leapBtn.disabled = true;
        }
      }
      leapBtn.addEventListener("click", () => castChromaticOrb(sp, { isLeap: true }));

      leapRow.appendChild(leapStatus);
      leapRow.appendChild(leapBtn);
      card.appendChild(leapRow);
    }

    el.spellsList.appendChild(card);
  }
}

function renderAttacksTab(sheet, stats) {
  el.attacksList.textContent = "";
  if (!sheet.weapons || sheet.weapons.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-log";
    empty.textContent = "No weapon attacks synced yet.";
    el.attacksList.appendChild(empty);
    return;
  }

  const mods = getActiveCombatModifiers(sheet);
  const modByAbbr = Object.fromEntries((sheet.abilities || []).map((a) => [a.abbr, a.mod]));
  const intMod = modByAbbr.INT ?? stats.intMod ?? 0;
  const chaMod = modByAbbr.CHA ?? (stats.spellAbility === "CHA" ? stats.spellMod : 0);

  for (const w of sheet.weapons) {
    const card = document.createElement("article");
    card.className = "card spell-card spell-weapon";

    const head = document.createElement("div");
    head.className = "spell-head";

    const info = document.createElement("div");
    const titleRow = document.createElement("div");
    titleRow.className = "spell-title-row";
    const h3 = document.createElement("h3");
    h3.textContent = w.name;
    titleRow.appendChild(h3);

    if (w.sourceTag === "GH:PG'24") {
      const ghBadge = document.createElement("span");
      ghBadge.className = "edition-badge badge-gh";
      ghBadge.textContent = "GH 2024";
      ghBadge.title = "Grim Hollow: Player's Guide (2024)";
      titleRow.appendChild(ghBadge);
    }

    const meta = document.createElement("p");
    meta.className = "spell-meta";
    const momentumOn = Boolean(
      w.momentumDamageFormula && state.momentumByWeapon?.[w.id]
    );

    if (w.isSaveAction) {
      meta.textContent = `${cleanRangeText(w.range) || "Self"} · ${w.saveAbility || "Save"} DC ${
        w.saveDC ?? stats.spellSaveDC
      } · ${w.damageFormula} ${w.damageType || ""}`;
    } else {
      const baseAbilityMod = Number.isFinite(Number(w.abilityMod)) ? Number(w.abilityMod) : 0;
      let overrideMod = baseAbilityMod;
      let overrideTag = "";
      if (!w.usesOverrideAbility && !w.usesInt) {
        if (mods.bladesongActive && w.proficient !== false && !w.twoHanded && intMod > overrideMod) {
          overrideMod = intMod;
          overrideTag = " (INT)";
        }
        if (mods.pactBladeActive && chaMod > overrideMod) {
          overrideMod = chaMod;
          overrideTag = " (CHA)";
        }
        if (mods.artificerIntActive && intMod > overrideMod) {
          overrideMod = intMod;
          overrideTag = " (INT)";
        }
      }
      const overrideDelta = Math.max(0, overrideMod - baseAbilityMod);
      const effectiveHit = (Number(w.toHit) || 0) + overrideDelta;
      const isRanged = /ranged/i.test(String(w.attackType || ""));
      const shownFormula = momentumOn ? w.momentumDamageFormula : w.damageFormula;
      const tags = [];
      if (!momentumOn && w.versatileDamageFormula) tags.push(`2H: ${w.versatileDamageFormula}`);
      if (w.isBrutal) tags.push("Brutal (Crit -1, +1 die)");
      if (Array.isArray(w.extraDamages)) {
        for (const ed of w.extraDamages) {
          if (ed?.formula) tags.push(`+${ed.formula} ${String(ed.type || "").split("(")[0].trim()}`);
        }
      }
      if (!isRanged && mods.rageBonus > 0) tags.push(`+${mods.rageBonus} Rage`);
      if (mods.sneakAttackDice > 0 && (w.finesse || isRanged)) tags.push(`+${mods.sneakAttackDice}d6 SA`);
      if (mods.huntersMarkActive) tags.push("+1d6 HM");
      if (mods.hexActive) tags.push("+1d6 Hex");
      meta.textContent = `${cleanRangeText(w.range) || "5ft."} · Atk ${formatSignedShort(effectiveHit)}${overrideTag} · ${
        shownFormula
      } ${w.damageType || ""}${tags.length > 0 ? ` · ${tags.join(" · ")}` : ""}${
        w.mastery && !w.isBrutal ? ` · ${w.mastery}` : ""
      }`;
    }

    info.appendChild(titleRow);
    info.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "spell-actions-inline";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cast-btn cast-weapon";
    btn.textContent = w.isSaveAction ? "Use" : "Attack";
    btn.addEventListener("click", async () => {
      const activeSheet = getActiveSheet();
      const curStats = getEffectiveStats();
      const curMods = getActiveCombatModifiers(activeSheet);
      const result = rollWeaponAttack({
        weapon: w,
        stats: curStats,
        abilities: activeSheet.abilities,
        characterName: activeSheet.characterName,
        mode: state.mode,
        bless: state.bless,
        critThreshold: curStats.critThreshold,
        bladesongActive: curMods.bladesongActive,
        pactBladeActive: curMods.pactBladeActive,
        artificerIntActive: curMods.artificerIntActive,
        momentumActive: Boolean(w.momentumDamageFormula && state.momentumByWeapon?.[w.id]),
        rageBonus: curMods.rageBonus,
        sneakAttackDice: curMods.sneakAttackDice,
        huntersMarkActive: curMods.huntersMarkActive,
        hexActive: curMods.hexActive,
        extraDamageBonus: curStats.damageBonus,
        whisperMode: state.whisperMode,
      });
      await deliverMacroResult(result);
    });
    actions.appendChild(btn);

    if (w.isCustomArmory) {
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "ghost-btn remove-btn";
      rmBtn.title = `Remove ${w.name}`;
      rmBtn.textContent = "×";
      rmBtn.addEventListener("click", () => {
        state.customWeapons = (state.customWeapons || []).filter((id) => id !== w.id);
        saveState();
        renderAll();
      });
      actions.appendChild(rmBtn);
    }

    head.appendChild(info);
    head.appendChild(actions);
    card.appendChild(head);

    if (w.momentumDamageFormula) {
      const subRow = document.createElement("div");
      subRow.className = "weapon-sub-controls";
      const momLabel = document.createElement("label");
      momLabel.className = "check-pill check-class-amber";
      momLabel.title = "Grim Hollow Momentum: moved 20+ ft. straight before hitting";
      const momCb = document.createElement("input");
      momCb.type = "checkbox";
      momCb.checked = momentumOn;
      momCb.addEventListener("change", () => {
        if (!state.momentumByWeapon || typeof state.momentumByWeapon !== "object") {
          state.momentumByWeapon = {};
        }
        state.momentumByWeapon[w.id] = momCb.checked;
        saveState();
        renderAll();
      });
      const momTxt = document.createElement("span");
      momTxt.textContent = `Momentum (${w.momentumDamageFormula.split(" ")[0]})`;
      momLabel.appendChild(momCb);
      momLabel.appendChild(momTxt);
      subRow.appendChild(momLabel);
      card.appendChild(subRow);
    }

    el.attacksList.appendChild(card);
  }
}

function renderChecksTab(sheet) {
  el.abilitiesGrid.textContent = "";
  const saveByAbbr = Object.fromEntries(sheet.saves.map((s) => [s.abbr, s]));

  for (const ab of sheet.abilities) {
    const save = saveByAbbr[ab.abbr] || { bonus: ab.mod, proficient: false };
    const tile = document.createElement("div");
    tile.className = "ability-tile";

    const top = document.createElement("div");
    top.className = "ability-top";
    const strong = document.createElement("strong");
    strong.textContent = ab.abbr;
    const scoreSpan = document.createElement("span");
    scoreSpan.textContent = String(ab.score);
    top.appendChild(strong);
    top.appendChild(scoreSpan);

    const btns = document.createElement("div");
    btns.className = "ability-btns";

    const chkBtn = document.createElement("button");
    chkBtn.type = "button";
    chkBtn.className = "mini-roll-btn";
    chkBtn.textContent = `Chk ${formatSignedShort(ab.mod)}`;
    chkBtn.addEventListener("click", async () => {
      const result = rollD20Check({
        title: `${ab.name} (${formatSignedShort(ab.mod)})`,
        bonus: ab.mod,
        characterName: sheet.characterName,
        mode: state.mode,
        bless: false,
        guidance: state.guidance,
        whisperMode: state.whisperMode,
      });
      await deliverMacroResult(result);
    });

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = `mini-roll-btn${save.proficient ? " is-prof" : ""}`;
    saveBtn.textContent = `Sav ${formatSignedShort(save.bonus)}`;
    saveBtn.addEventListener("click", async () => {
      const result = rollD20Check({
        title: `${ab.name} Save (${formatSignedShort(save.bonus)})`,
        bonus: save.bonus,
        characterName: sheet.characterName,
        mode: state.mode,
        bless: state.bless,
        whisperMode: state.whisperMode,
      });
      await deliverMacroResult(result);
    });

    btns.appendChild(chkBtn);
    btns.appendChild(saveBtn);
    tile.appendChild(top);
    tile.appendChild(btns);
    el.abilitiesGrid.appendChild(tile);
  }

  el.skillsGrid.textContent = "";
  for (const sk of sheet.skills) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "skill-btn";

    const left = document.createElement("span");
    left.className = "skill-name";

    const dot = document.createElement("span");
    dot.className = `prof-dot${
      sk.expertise ? " is-exp" : sk.proficient ? " is-prof" : ""
    }`;

    const nameText = document.createElement("span");
    nameText.textContent = sk.name;

    left.appendChild(dot);
    left.appendChild(nameText);

    const mod = document.createElement("span");
    mod.className = "skill-mod";
    mod.textContent = formatSignedShort(sk.bonus);

    btn.appendChild(left);
    btn.appendChild(mod);

    btn.addEventListener("click", async () => {
      const result = rollD20Check({
        title: `${sk.name} (${formatSignedShort(sk.bonus)})`,
        bonus: sk.bonus,
        characterName: sheet.characterName,
        mode: state.mode,
        bless: false,
        guidance: state.guidance,
        whisperMode: state.whisperMode,
      });
      await deliverMacroResult(result);
    });

    el.skillsGrid.appendChild(btn);
  }
}

function renderFeaturesTab(sheet) {
  el.featuresList.textContent = "";
  if (!sheet.features || sheet.features.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-log";
    empty.textContent = "No features synced yet.";
    el.featuresList.appendChild(empty);
    return;
  }

  for (const feat of sheet.features) {
    const card = document.createElement("article");
    card.className = "card spell-card";

    const head = document.createElement("div");
    head.className = "spell-head";

    const info = document.createElement("div");
    const titleRow = document.createElement("div");
    titleRow.className = "spell-title-row";

    const h3 = document.createElement("h3");
    h3.textContent = feat.name;
    titleRow.appendChild(h3);

    const badge = document.createElement("span");
    badge.className =
      feat.rulesEdition === "ddb_extension"
        ? "edition-badge badge-ddb"
        : "edition-badge badge-2025";
    badge.textContent = feat.rulesEdition === "ddb_extension" ? "DDB" : "2025";
    titleRow.appendChild(badge);

    const meta = document.createElement("p");
    meta.className = "spell-meta";
    meta.textContent = `${feat.source || "Feature"}${
      feat.diceFormula ? ` · ${feat.diceFormula}` : ""
    }`;

    info.appendChild(titleRow);
    info.appendChild(meta);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ghost-btn";
    btn.textContent = feat.diceFormula ? "Roll" : "Post";
    btn.addEventListener("click", async () => {
      const result = rollSheetFeature({
        feature: feat,
        characterName: sheet.characterName,
        whisperMode: state.whisperMode,
      });
      await deliverMacroResult(result);
    });

    head.appendChild(info);
    head.appendChild(btn);
    card.appendChild(head);

    if (feat.description) {
      const desc = document.createElement("p");
      desc.className = "feature-desc";
      desc.textContent =
        feat.description.length > 145
          ? `${feat.description.slice(0, 142)}...`
          : feat.description;
      card.appendChild(desc);
    }

    el.featuresList.appendChild(card);
  }
}

async function castChromaticOrb(spell, { isLeap = false } = {}) {
  const sheet = getActiveSheet();
  const stats = getEffectiveStats();
  let slotLevel = Number(state.orbSlotLevel) || 1;
  let damageType = state.orbDamageType;
  let leapNumber = 0;

  if (isLeap) {
    if (!activeOrbCast.active || activeOrbCast.leapsUsed >= activeOrbCast.slotLevel) {
      return;
    }
    activeOrbCast.leapsUsed += 1;
    slotLevel = activeOrbCast.slotLevel;
    damageType = activeOrbCast.damageType;
    leapNumber = activeOrbCast.leapsUsed;
  } else {
    activeOrbCast = {
      slotLevel,
      damageType,
      leapsUsed: 0,
      active: true,
    };
  }
  renderSpellsTab(sheet, stats);

  const mods = getActiveCombatModifiers(sheet);
  const result = rollSheetSpell({
    spell,
    stats,
    abilities: sheet.abilities,
    primaryWeapon: getPrimaryWeapon(sheet),
    characterName: sheet.characterName,
    mode: state.mode,
    bless: state.bless,
    critThreshold: stats.critThreshold,
    slotLevel,
    damageTypeOverride: damageType,
    sortOrbDice: state.sortOrbDice,
    bladesongActive: mods.bladesongActive,
    pactBladeActive: mods.pactBladeActive,
    artificerIntActive: mods.artificerIntActive,
    rageBonus: mods.rageBonus,
    huntersMarkActive: mods.huntersMarkActive,
    hexActive: mods.hexActive,
    innateSorceryActive: mods.innateSorceryActive,
    extraDamageBonus: stats.damageBonus,
    whisperMode: state.whisperMode,
    leapNumber,
  });
  await deliverMacroResult(result);
}

async function castSheetSpell(spell, { slotLevel } = {}) {
  const sheet = getActiveSheet();
  const stats = getEffectiveStats();
  const mods = getActiveCombatModifiers(sheet);
  const result = rollSheetSpell({
    spell,
    stats,
    abilities: sheet.abilities,
    primaryWeapon: getPrimaryWeapon(sheet),
    characterName: sheet.characterName,
    mode: state.mode,
    bless: state.bless,
    critThreshold: stats.critThreshold,
    slotLevel: slotLevel ?? spell.level,
    sortOrbDice: state.sortOrbDice,
    bladesongActive: mods.bladesongActive,
    pactBladeActive: mods.pactBladeActive,
    artificerIntActive: mods.artificerIntActive,
    rageBonus: mods.rageBonus,
    huntersMarkActive: mods.huntersMarkActive,
    hexActive: mods.hexActive,
    innateSorceryActive: mods.innateSorceryActive,
    extraDamageBonus: stats.damageBonus,
    whisperMode: state.whisperMode,
  });
  await deliverMacroResult(result);
}

async function rollInitiativeNow() {
  const sheet = getActiveSheet();
  const bonus = sheet.initiativeBonus ?? 0;
  const result = rollD20Check({
    title: `Initiative (${formatSignedShort(bonus)})`,
    bonus,
    characterName: sheet.characterName,
    mode: state.mode,
    bless: false,
    guidance: state.guidance,
    includeTracker: Boolean(state.includeTracker),
    whisperMode: state.whisperMode,
  });
  await deliverMacroResult(result);
}

async function rollConcentrationNow() {
  const sheet = getActiveSheet();
  const stats = getEffectiveStats();
  const mods = getActiveCombatModifiers(sheet);
  const conSave = sheet.saves.find((s) => s.abbr === "CON")?.bonus ?? 0;
  const bladesongAdd = mods.bladesongActive ? Math.max(0, stats.intMod) : 0;
  const totalBonus = conSave + bladesongAdd;
  const result = rollD20Check({
    title: `Constitution Save (${formatSignedShort(totalBonus)})`,
    bonus: totalBonus,
    characterName: sheet.characterName,
    mode: state.mode,
    bless: state.bless,
    whisperMode: state.whisperMode,
  });
  await deliverMacroResult(result);
}

async function rollDeathSaveNow() {
  const sheet = getActiveSheet();
  const result = rollD20Check({
    title: "Death Saving Throw",
    bonus: 0,
    characterName: sheet.characterName,
    mode: state.mode,
    bless: state.bless,
    whisperMode: state.whisperMode,
  });
  await deliverMacroResult(result);
}

function renderStateToInputs() {
  el.inputName.value = state.characterName;
  el.inputLevel.value = String(state.level);
  el.selectSpellAbility.value = state.spellAbility || "INT";
  el.inputInt.value = String(state.intScore);
  el.selectCritThresh.value = String(state.critThreshold || 20);
  el.inputFocus.value = String(state.focusBonus);
  el.inputDmgMod.value = String(state.damageBonus ?? 0);
  el.selectMode.value = state.mode;
  el.selectWhisper.value = state.whisperMode;
  if (el.selectVttTarget) {
    el.selectVttTarget.value = state.vttTarget || "auto";
  }
  if (el.checkInterceptB20) {
    el.checkInterceptB20.checked = state.interceptBeyond20 !== false;
  }
  el.checkBless.checked = Boolean(state.bless);
  if (el.checkGuidance) {
    el.checkGuidance.checked = Boolean(state.guidance);
  }
  el.checkSortOrb.checked = Boolean(state.sortOrbDice);
  el.checkTracker.checked = Boolean(state.includeTracker);
  el.inputSpellFilter.value = state.spellFilter || "";
  el.selectSpellLevel.value = state.spellLevelFilter || "all";
  setActiveTab(state.activeTab || "spells");
  renderAll();
}

function renderAll() {
  const sheet = getActiveSheet();
  const stats = getEffectiveStats();
  renderClassToggles(sheet);
  renderSummaryHeader(sheet, stats);
  renderSpellsTab(sheet, stats);
  renderAttacksTab(sheet, stats);
  renderChecksTab(sheet);
  renderFeaturesTab(sheet);
}

function bindEvents() {
  const onStatChange = () => {
    state.characterName = el.inputName.value.trim() || "Sassette";
    state.level = Math.min(20, Math.max(1, parseInt(el.inputLevel.value, 10) || 1));
    state.spellAbility = el.selectSpellAbility.value || "INT";
    state.intScore = Math.min(30, Math.max(1, parseInt(el.inputInt.value, 10) || 10));
    state.critThreshold = Math.min(20, Math.max(18, parseInt(el.selectCritThresh.value, 10) || 20));
    state.focusBonus = Math.min(10, Math.max(-5, parseInt(el.inputFocus.value, 10) || 0));
    state.damageBonus = Math.min(30, Math.max(-10, parseInt(el.inputDmgMod.value, 10) || 0));
    saveState();
    renderAll();
  };

  el.inputName.addEventListener("input", onStatChange);
  el.inputLevel.addEventListener("input", onStatChange);
  el.selectSpellAbility.addEventListener("change", () => {
    state.spellAbility = el.selectSpellAbility.value || "INT";
    const syncedAb = state.syncedSheet?.abilities?.find((a) => a.abbr === state.spellAbility);
    if (syncedAb) {
      state.intScore = syncedAb.score;
      el.inputInt.value = String(syncedAb.score);
    }
    saveState();
    renderAll();
  });
  el.inputInt.addEventListener("input", onStatChange);
  el.selectCritThresh.addEventListener("change", onStatChange);
  el.inputFocus.addEventListener("input", onStatChange);
  el.inputDmgMod.addEventListener("input", onStatChange);

  el.selectMode.addEventListener("change", () => {
    state.mode = el.selectMode.value;
    saveState();
  });

  el.selectWhisper.addEventListener("change", () => {
    state.whisperMode = el.selectWhisper.value;
    saveState();
  });

  if (el.selectVttTarget) {
    el.selectVttTarget.addEventListener("change", () => {
      state.vttTarget = el.selectVttTarget.value || "auto";
      saveState();
    });
  }

  if (el.checkInterceptB20) {
    el.checkInterceptB20.addEventListener("change", () => {
      state.interceptBeyond20 = el.checkInterceptB20.checked;
      saveState();
    });
  }

  el.checkBless.addEventListener("change", () => {
    state.bless = el.checkBless.checked;
    saveState();
  });

  if (el.checkGuidance) {
    el.checkGuidance.addEventListener("change", () => {
      state.guidance = el.checkGuidance.checked;
      saveState();
    });
  }

  el.checkSortOrb.addEventListener("change", () => {
    state.sortOrbDice = el.checkSortOrb.checked;
    saveState();
  });

  el.checkTracker.addEventListener("change", () => {
    state.includeTracker = el.checkTracker.checked;
    saveState();
  });

  el.sheetTabs.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".tab-btn");
    if (!btn || !btn.dataset.tab) return;
    setActiveTab(btn.dataset.tab);
  });

  el.inputSpellFilter.addEventListener("input", () => {
    state.spellFilter = el.inputSpellFilter.value;
    const sheet = getActiveSheet();
    renderSpellsTab(sheet, getEffectiveStats());
  });

  el.selectSpellLevel.addEventListener("change", () => {
    state.spellLevelFilter = el.selectSpellLevel.value;
    const sheet = getActiveSheet();
    renderSpellsTab(sheet, getEffectiveStats());
  });

  if (el.btnAddWeapon && el.selectAddWeapon) {
    el.btnAddWeapon.addEventListener("click", () => {
      const chosenId = el.selectAddWeapon.value;
      if (!chosenId) return;
      if (!Array.isArray(state.customWeapons)) state.customWeapons = [];
      if (!state.customWeapons.includes(chosenId)) {
        state.customWeapons.push(chosenId);
        saveState();
        renderAll();
      }
    });
  }

  el.btnRollInit.addEventListener("click", rollInitiativeNow);
  el.btnRollInitTab.addEventListener("click", rollInitiativeNow);
  el.btnRollConc.addEventListener("click", rollConcentrationNow);
  el.btnRollDeath.addEventListener("click", rollDeathSaveNow);

  el.btnClearLog.addEventListener("click", () => {
    rollHistory.length = 0;
    renderRollLog();
  });

  el.btnStatus.addEventListener("click", refreshRoll20Status);

  el.btnSidepanel.addEventListener("click", async () => {
    const res = await sendRuntimeMessage({ type: "OPEN_SIDE_PANEL" });
    if (res && res.ok) {
      window.close();
    } else {
      el.syncFeedback.textContent =
        "Side Panel requires Chrome 116+ via the extension toolbar.";
    }
  });

  el.btnSyncDdb.addEventListener("click", async () => {
    await runSyncFromDdb({ auto: false });
  });
}

function applySyncedSheetResponse(res, { auto = false } = {}) {
  const normalized = normalizeSyncedSheet(res.rawSheet, {
    characterName: state.characterName,
    level: state.level,
    spellAbility: state.spellAbility,
    spellScore: state.intScore,
    intScore: state.intScore,
    focusBonus: state.focusBonus,
    damageBonus: state.damageBonus,
  });

  const caps = normalized.capabilities || {};
  state.syncedSheet = normalized;
  state.characterName = normalized.characterName;
  state.level = normalized.level;
  state.spellAbility = normalized.spellcastingAbility || "INT";
  state.intScore = normalized.spellScore ?? normalized.intScore;
  state.critThreshold = caps.critThreshold ?? 20;
  if (!caps.hasBladesong) state.bladesongActive = false;
  if (!caps.hasPactBlade) state.pactBladeActive = false;
  if (!caps.hasArtificerIntWeapon) state.artificerIntActive = false;
  if (!caps.rageDamage) state.rageActive = false;
  if (!caps.sneakAttackDice) state.sneakAttackActive = false;
  if (!caps.hasHuntersMark) state.huntersMarkActive = false;
  if (!caps.hasHex) state.hexActive = false;
  if (!caps.hasInnateSorcery) state.innateSorceryActive = false;
  if (normalized.spells.length === 0 && state.activeTab === "spells") {
    state.activeTab = "attacks";
  }
  saveState();
  renderStateToInputs();

  const ddbOnlySpells = normalized.spells.filter(
    (s) => s.rulesEdition === "ddb_extension"
  ).length;
  const upgradedCount = normalized.spells.filter((s) => s.upgradedFromLegacy).length;
  const extras = [];
  if (upgradedCount > 0) extras.push(`${upgradedCount} upgraded → 2025`);
  if (ddbOnlySpells > 0) extras.push(`${ddbOnlySpells} DDB non-2025 kept`);
  const prefix = auto ? "Auto-synced" : "Synced";
  el.syncFeedback.textContent = `${prefix} ${normalized.characterName} (Lvl ${normalized.level}): ${
    normalized.spells.length
  } spells, ${normalized.weapons.length} attacks, ${normalized.skills.length} skills${
    extras.length > 0 ? ` (${extras.join(", ")})` : ""
  }.`;
}

async function runSyncFromDdb({ auto = false } = {}) {
  if (!auto) {
    el.syncFeedback.textContent = "Syncing full D&D Beyond character sheet...";
  }
  const res = await sendRuntimeMessage({ type: "SYNC_FROM_DDB" });
  if (!res || !res.ok || !res.rawSheet) {
    if (!auto) {
      if (res?.reason === "NO_DDB_TAB") {
        el.syncFeedback.textContent =
          "No open D&D Beyond character sheet tab found — open your character sheet on dndbeyond.com.";
      } else if (res?.reason === "DDB_PRIVATE_OR_LOADING") {
        el.syncFeedback.textContent =
          "Found D&D Beyond tab, but sheet is private or still loading — check that you are signed into D&D Beyond.";
      } else {
        const extra = res?.detail ? ` (${res.detail})` : "";
        el.syncFeedback.textContent = `Could not sync D&D Beyond tab${extra} — refresh your sheet tab once and retry.`;
      }
    }
    return false;
  }

  applySyncedSheetResponse(res, { auto });
  return true;
}

async function autoSyncFromDdbIfNeeded() {
  const peek = await sendRuntimeMessage({ type: "PEEK_DDB_TAB" });
  if (!peek || !peek.ok || !peek.hasTab || !peek.characterId) return;
  const currentId = state.syncedSheet?.synced
    ? String(state.syncedSheet.characterId || "")
    : "";
  if (!state.syncedSheet?.synced || currentId !== String(peek.characterId)) {
    await runSyncFromDdb({ auto: true });
  }
}

async function init() {
  populateSelects();
  await loadState();
  renderStateToInputs();
  bindEvents();

  const params = new URLSearchParams(window.location.search);
  if (params.get("embed") === "1") {
    el.btnSidepanel.style.display = "none";
  }

  refreshRoll20Status();
  autoSyncFromDdbIfNeeded();
}

init();
