/**
 * REROLL for beyond20 — Foundry VTT Main-World Page Script (v0.8.0-beta)
 *
 * Runs inside Foundry VTT's MAIN page context (V10–V14 compatible):
 * 1. Converts REROLL roll payloads into real Foundry `Roll.fromData(...)` instances,
 *    renders exact Beyond20 `.beyond20-message` HTML cards with Foundry's native
 *    `.dice-tooltip` hover popups, posts via `ChatMessage.create`, supports Dice So Nice,
 *    handles whisper modes, and updates Foundry's Combat Tracker on Initiative rolls.
 * 2. Intercepts live Beyond20 `Beyond20_Roll` and `Beyond20_RenderedRoll` events in
 *    capture phase on `window`, rewriting them synchronously with REROLL's exact dice
 *    rules before posting identically formatted Beyond20 cards.
 */

import {
  DAMAGE_FLAGS,
  buildFoundryRollData,
  macroToFoundryPayload,
  renderBeyond20FoundryCardHtml,
  renderFoundryTooltipHtml,
  rollParsedDamage,
  transformBeyond20FvttRequest,
} from "./dice-engine.mjs";

function getFvttMajorVersion(env) {
  const ver = env?.game?.version || env?.game?.data?.version || "12";
  const parsed = parseInt(String(ver).split(".")[0], 10);
  return Number.isFinite(parsed) ? parsed : 12;
}

function stripMetaForRollFromData(rollData) {
  const clone = {
    class: "Roll",
    options: rollData.options || {},
    dice: [],
    formula: rollData.formula,
    terms: (rollData.terms || []).map((t) => ({ ...t })),
    total: rollData.total,
    evaluated: true,
    _evaluated: true,
  };
  return clone;
}

async function instantiateFvttRollAndTooltip(rollData, env) {
  if (!rollData) return { fvttRoll: null, tooltipHtml: "" };
  let fvttRoll = null;
  let tooltipHtml = null;

  if (env?.Roll && typeof env.Roll.fromData === "function") {
    try {
      fvttRoll = env.Roll.fromData(stripMetaForRollFromData(rollData));
      if (fvttRoll && typeof fvttRoll.getTooltip === "function") {
        const rawTip = await fvttRoll.getTooltip();
        if (typeof rawTip === "string" && rawTip.trim()) {
          tooltipHtml = rawTip.replace(
            /<div class="dice-tooltip">/g,
            `<div class="dice-tooltip" style="display: block;">`
          );
        }
      }
    } catch {
      fvttRoll = null;
      tooltipHtml = null;
    }
  }

  if (tooltipHtml === null) {
    tooltipHtml = renderFoundryTooltipHtml(rollData);
  }
  return { fvttRoll, tooltipHtml };
}

function getSpeakerByName(characterName, env) {
  const ChatMessage = env?.ChatMessage;
  if (!ChatMessage || typeof ChatMessage.getSpeaker !== "function") {
    return { alias: characterName || "Character" };
  }
  const clean = String(characterName || "").trim();
  if (!clean) return ChatMessage.getSpeaker();

  const lower = clean.toLowerCase();
  const controlled = env?.canvas?.tokens?.controlled || [];
  let matchedToken = controlled.find((t) => {
    const tName = (t?.name || t?.document?.name || "").toLowerCase().trim();
    const aName = (t?.actor?.name || "").toLowerCase().trim();
    return tName === lower || aName === lower;
  });

  if (!matchedToken) {
    const placeables = env?.canvas?.tokens?.placeables || [];
    matchedToken = placeables.find((t) => {
      const owned = t?.isOwner ?? t?.owner ?? t?.actor?.isOwner ?? true;
      if (!owned) return false;
      const tName = (t?.name || t?.document?.name || "").toLowerCase().trim();
      const aName = (t?.actor?.name || "").toLowerCase().trim();
      return tName === lower || aName === lower;
    });
  }

  const actorsCollection = env?.game?.actors;
  const actors =
    actorsCollection?.contents ||
    actorsCollection?.entities ||
    (Array.isArray(actorsCollection) ? actorsCollection : []);
  const matchedActor = actors.find((a) => {
    const name = (a?.name || a?.document?.name || a?.data?.name || "").toLowerCase().trim();
    return name === lower;
  });

  const speaker = matchedToken
    ? ChatMessage.getSpeaker({
        token: matchedToken.document || matchedToken,
        actor: matchedToken.actor || matchedActor,
      })
    : matchedActor
      ? ChatMessage.getSpeaker({ actor: matchedActor })
      : ChatMessage.getSpeaker();
  speaker.alias = clean;
  return speaker;
}

export async function addInitiativeToCombat(initiativeTotal, characterName, env = globalThis) {
  const game = env?.game;
  const canvas = env?.canvas;
  const ui = env?.ui;
  if (!game?.combat) {
    ui?.notifications?.warn?.(
      "Cannot add initiative to tracker: no Encounter has been created yet"
    );
    return false;
  }

  const major = getFvttMajorVersion(env);
  if (major < 13 && game.combat.scene?.id && canvas?.scene?.id && game.combat.scene.id !== canvas.scene.id) {
    ui?.notifications?.warn?.(
      "Cannot add initiative to tracker: Encounter was not created for this scene"
    );
    return false;
  }

  const controlled = canvas?.tokens?.controlled || [];
  if (controlled.length > 0) {
    for (const token of controlled) {
      const combatant =
        game.combat.getCombatantByToken?.(token.id) ||
        game.combat.combatants?.find?.((c) => c.tokenId === token.id);
      if (combatant) {
        const cid = combatant.id || combatant._id || combatant.document?._id;
        await game.combat.updateEmbeddedDocuments("Combatant", [
          { _id: cid, initiative: initiativeTotal },
        ]);
      } else {
        await game.combat.createEmbeddedDocuments("Combatant", [
          {
            tokenId: token.id,
            hidden: Boolean(token.document?.hidden ?? token.hidden),
            initiative: initiativeTotal,
            actorId: token.actor?.id || token.document?.actorId || null,
            sceneId: token.scene?.id || canvas?.scene?.id || null,
            img: token.actor?.img || token.document?.texture?.src || undefined,
          },
        ]);
      }
    }
    return true;
  }

  // Fallback when no token is selected: match existing combatant or owned canvas token by characterName
  const lower = String(characterName || "").toLowerCase().trim();
  if (lower) {
    const combatants =
      game.combat.combatants?.contents ||
      (Array.isArray(game.combat.combatants) ? game.combat.combatants : []);
    const existing = combatants.find((c) => {
      const cName = (c?.name || c?.actor?.name || "").toLowerCase().trim();
      return cName === lower;
    });
    if (existing) {
      const cid = existing.id || existing._id;
      await game.combat.updateEmbeddedDocuments("Combatant", [
        { _id: cid, initiative: initiativeTotal },
      ]);
      return true;
    }

    const placeables = canvas?.tokens?.placeables || [];
    const ownedTok = placeables.find((t) => {
      const owned = t?.isOwner ?? t?.owner ?? t?.actor?.isOwner ?? true;
      if (!owned) return false;
      const tName = (t?.name || t?.document?.name || "").toLowerCase().trim();
      const aName = (t?.actor?.name || "").toLowerCase().trim();
      return tName === lower || aName === lower;
    });
    if (ownedTok) {
      await game.combat.createEmbeddedDocuments("Combatant", [
        {
          tokenId: ownedTok.id,
          hidden: Boolean(ownedTok.document?.hidden ?? ownedTok.hidden),
          initiative: initiativeTotal,
          actorId: ownedTok.actor?.id || ownedTok.document?.actorId || null,
          sceneId: ownedTok.scene?.id || canvas?.scene?.id || null,
          img: ownedTok.actor?.img || ownedTok.document?.texture?.src || undefined,
        },
      ]);
      return true;
    }
  }

  ui?.notifications?.warn?.(
    "Cannot add initiative to tracker: no token is currently selected"
  );
  return false;
}

/**
 * Posts a structured REROLL Foundry payload to Foundry VTT chat using exact Beyond20
 * `.beyond20-message` HTML, real Foundry `Roll.fromData(...)` objects, version-safe
 * `ChatMessage.create` (V10–V14), and optional Combat Tracker initiative updates.
 */
export async function postPayloadToFoundry(
  payload,
  env = globalThis,
  { extBaseUrl = "" } = {}
) {
  if (!env?.game || !env?.ChatMessage) {
    return { ok: false, reason: "FVTT_NOT_LOGGED_IN" };
  }

  const p = payload || {};
  const major = getFvttMajorVersion(env);
  const tooltipMap = new Map();
  const fvttRolls = [];

  for (const r of p.attackRolls || []) {
    const { fvttRoll, tooltipHtml } = await instantiateFvttRollAndTooltip(r, env);
    tooltipMap.set(r, tooltipHtml);
    if (fvttRoll) fvttRolls.push(fvttRoll);
  }
  for (const d of p.damageRolls || []) {
    if (!d?.rollData) continue;
    const { fvttRoll, tooltipHtml } = await instantiateFvttRollAndTooltip(d.rollData, env);
    tooltipMap.set(d.rollData, tooltipHtml);
    if (fvttRoll) fvttRolls.push(fvttRoll);
  }
  for (const t of p.totalRolls || []) {
    if (!t?.rollData) continue;
    const { tooltipHtml } = await instantiateFvttRollAndTooltip(t.rollData, env);
    tooltipMap.set(t.rollData, tooltipHtml);
  }

  const customIconUrl = extBaseUrl ? `${extBaseUrl}icons/icon16.png` : "";
  const html = renderBeyond20FoundryCardHtml(p, { tooltipMap, customIconUrl });

  // Bind click handlers for any inline `.ct-beyond20-custom-roll` formulas in description
  const hookName = major >= 13 ? "renderChatMessageHTML" : "renderChatMessage";
  if (env.Hooks && typeof env.Hooks.once === "function") {
    env.Hooks.once(hookName, (_chatMsg, htmlArg) => {
      const root =
        typeof HTMLElement !== "undefined" && htmlArg instanceof HTMLElement
          ? htmlArg
          : htmlArg?.[0] || htmlArg;
      if (!root || typeof root.querySelectorAll !== "function") return;
      const customEls = root.querySelectorAll(".ct-beyond20-custom-roll");
      for (const elNode of customEls) {
        elNode.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const formulaEl = elNode.querySelector(".beyond20-roll-formula");
          const formulaStr = formulaEl?.textContent?.trim();
          if (!formulaStr) return;
          const rolled = rollParsedDamage(formulaStr);
          const breakdownMatch = rolled.expr.match(/=\s*(.+)\]\]$/);
          const rData = buildFoundryRollData(
            rolled.formula,
            breakdownMatch ? breakdownMatch[1].trim() : "",
            rolled.total
          );
          postPayloadToFoundry(
            {
              characterName: p.characterName,
              avatarUrl: p.avatarUrl,
              whisperMode: p.whisperMode,
              title: `${p.title || "Roll"} (${formulaStr})`,
              source: null,
              attributes: {},
              description: "",
              open: false,
              rollInfo: [],
              attackRolls: [rData],
              damageRolls: [],
              totalRolls: [],
              playSound: true,
              isInitiative: false,
              includeTracker: false,
              initiativeTotal: null,
            },
            env,
            { extBaseUrl }
          ).catch(() => {});
        });
      }
    });
  }

  const STYLES =
    major >= 12
      ? env.CONST?.CHAT_MESSAGE_STYLES ||
        env.CONST?.CHAT_MESSAGE_TYPES || {
          OTHER: 0,
          OOC: 1,
          IC: 2,
          EMOTE: 3,
          WHISPER: 4,
        }
      : env.CONST?.CHAT_MESSAGE_TYPES ||
        env.CONST?.CHAT_MESSAGE_STYLES || {
          OTHER: 0,
          OOC: 1,
          IC: 2,
          EMOTE: 3,
          WHISPER: 4,
          ROLL: 5,
        };

  const userId = env.game.user?.id || env.game.user?._id || null;
  const whisperMode = p.whisperMode || "public";
  const isWhisper = whisperMode === "gm" || whisperMode === "self";
  const publicRollMode = env.CONST?.DICE_ROLL_MODES?.PUBLIC || "publicroll";
  const rollMode =
    whisperMode === "gm"
      ? "gmroll"
      : whisperMode === "self"
        ? "selfroll"
        : publicRollMode;

  const chatData = {
    content: html,
    speaker: getSpeakerByName(p.characterName, env),
  };

  if (major >= 12) {
    if (userId) chatData.author = userId;
    chatData.style = isWhisper ? STYLES.WHISPER : STYLES.OOC;
  } else {
    if (userId) chatData.user = userId;
    chatData.type = isWhisper
      ? STYLES.WHISPER
      : fvttRolls.length > 0
        ? STYLES.ROLL
        : STYLES.OOC;
  }

  if (whisperMode === "gm") {
    const getRecipients =
      env.ChatMessage.getWhisperRecipients || env.ChatMessage.getWhisperIDs;
    const rawRecipients =
      typeof getRecipients === "function" ? getRecipients.call(env.ChatMessage, "GM") : [];
    chatData.whisper = (rawRecipients || [])
      .map((u) => (typeof u === "string" ? u : u?.id || u?._id))
      .filter(Boolean);
  } else if (whisperMode === "self" && userId) {
    chatData.whisper = [userId];
  }

  if (p.playSound && env.CONFIG?.sounds?.dice) {
    chatData.sound = env.CONFIG.sounds.dice;
  }

  if (fvttRolls.length > 0) {
    chatData.rolls = fvttRolls;
  }

  const created = await env.ChatMessage.create(chatData, { rollMode });

  if (p.isInitiative && p.includeTracker && Number.isFinite(Number(p.initiativeTotal))) {
    await addInitiativeToCombat(Number(p.initiativeTotal), p.characterName, env).catch(
      () => {}
    );
  }

  return { ok: true, messageId: created?.id || created?._id || null, chatData, rollMode };
}

function initFvttPageBridge() {
  if (window.__rerollBeyond20FvttPageLoaded) return;
  window.__rerollBeyond20FvttPageLoaded = true;

  const scriptEl = document.querySelector("script[data-reroll-ext-url]");
  const extBaseUrl = scriptEl?.dataset?.rerollExtUrl || "";

  let liveSettings = {
    interceptBeyond20: true,
    mode: "normal",
    critThreshold: 20,
    sortOrbDice: false,
    guidance: false,
    includeTracker: true,
  };

  function syncReadyMarkers() {
    const ready = Boolean(window.game && window.ChatMessage);
    document.documentElement.dataset.rerollFvttReady = ready ? "true" : "false";
    const worldTitle = window.game?.world?.title || window.game?.world?.data?.title || "";
    if (worldTitle) {
      document.documentElement.dataset.rerollFvttWorld = worldTitle;
    }
  }

  syncReadyMarkers();
  if (window.Hooks && typeof window.Hooks.on === "function") {
    window.Hooks.on("ready", syncReadyMarkers);
    window.Hooks.on("renderChatLog", syncReadyMarkers);
  }
  const readyPoll = setInterval(() => {
    syncReadyMarkers();
    if (document.documentElement.dataset.rerollFvttReady === "true") {
      clearInterval(readyPoll);
    }
  }, 800);
  setTimeout(() => clearInterval(readyPoll), 30000);

  document.addEventListener("REROLL_FVTT_SETTINGS", (ev) => {
    try {
      const parsed = typeof ev.detail === "string" ? JSON.parse(ev.detail) : ev.detail;
      if (parsed && typeof parsed === "object") {
        liveSettings = { ...liveSettings, ...parsed };
      }
    } catch {
      // Ignore malformed settings event
    }
  });

  document.addEventListener("REROLL_FVTT_POST", (ev) => {
    let req = null;
    try {
      req = typeof ev.detail === "string" ? JSON.parse(ev.detail) : ev.detail;
    } catch {
      return;
    }
    if (!req || !req.requestId) return;
    const payload =
      req.payload ||
      macroToFoundryPayload(req.macro || "", { characterName: req.characterName });

    postPayloadToFoundry(payload, window, { extBaseUrl })
      .then((res) => {
        document.dispatchEvent(
          new CustomEvent("REROLL_FVTT_POST_RESULT", {
            detail: JSON.stringify({
              requestId: req.requestId,
              ok: Boolean(res?.ok),
              reason: res?.reason || null,
            }),
          })
        );
      })
      .catch((err) => {
        document.dispatchEvent(
          new CustomEvent("REROLL_FVTT_POST_RESULT", {
            detail: JSON.stringify({
              requestId: req.requestId,
              ok: false,
              reason: "FVTT_ERROR",
              detail: String(err),
            }),
          })
        );
      });
  });

  function handleIncomingBeyond20Event(ev, isRendered) {
    if (liveSettings.interceptBeyond20 === false) return;
    if (!window.game || !window.ChatMessage) return;

    const detail = Array.isArray(ev.detail) ? ev.detail : [ev.detail];
    const rawReq = detail[0];
    if (!rawReq || typeof rawReq !== "object") return;
    const b20Req = isRendered ? rawReq.request : rawReq;
    if (!b20Req || typeof b20Req !== "object") return;

    // Respect third-party Foundry modules listening to Beyond20's official hook
    if (window.Hooks && typeof window.Hooks.call === "function") {
      const handledNatively = window.Hooks.call(
        "beyond20Request",
        b20Req.action || "roll",
        rawReq
      );
      if (handledNatively === false) return;
    }

    try {
      const tx = transformBeyond20FvttRequest(b20Req, liveSettings);
      if (tx && tx.handled && tx.payload) {
        ev.stopImmediatePropagation();
        postPayloadToFoundry(tx.payload, window, { extBaseUrl }).catch((err) => {
          console.warn("REROLL for beyond20: Foundry post error", err);
        });
      }
    } catch (err) {
      console.warn("REROLL for beyond20: Beyond20 Foundry intercept error", err);
    }
  }

  // Capture phase on window runs BEFORE Beyond20's document-level bubble listeners
  window.addEventListener("Beyond20_Roll", (ev) => handleIncomingBeyond20Event(ev, false), true);
  window.addEventListener(
    "Beyond20_RenderedRoll",
    (ev) => handleIncomingBeyond20Event(ev, true),
    true
  );

  document.dispatchEvent(new CustomEvent("REROLL_FVTT_PAGE_READY"));
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  initFvttPageBridge();
}
