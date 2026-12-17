/**
 * REROLL for beyond20 — Roll20 Chat Content Script & Live Beyond20 Roll Interceptor (v0.6.0-beta)
 *
 * 1. Bridges REROLL's popup, side panel, and D&D Beyond drawer to Roll20's #textchat-input.
 * 2. Intercepts outgoing Beyond20 `&{template:default}` chat posts in capture phase BEFORE
 *    Roll20's bubble-phase click handler reads textarea.value, rewriting them synchronously
 *    with REROLL's Best-of-2 attack d20s, Best-of-3 saves/checks/damage, Crit modes,
 *    Chromatic Orb guaranteed doubles, and recalculated Totals.
 */

(function initRoll20Bridge() {
  if (window.__rerollBeyond20Roll20Loaded) return;
  window.__rerollBeyond20Roll20Loaded = true;

  const STORAGE_KEY = "reroll_beyond20_state_v1";
  let isInternalRerollPost = false;
  let diceEngine = null;
  let liveSettings = {
    interceptBeyond20: true,
    mode: "normal",
    critThreshold: 20,
    sortOrbDice: false,
    guidance: false,
  };

  function applyStoredState(stored) {
    if (!stored || typeof stored !== "object") return;
    liveSettings = {
      interceptBeyond20: stored.interceptBeyond20 !== false,
      mode: stored.mode || "normal",
      critThreshold: Number(stored.critThreshold) || 20,
      sortOrbDice: Boolean(stored.sortOrbDice),
      guidance: Boolean(stored.guidance),
    };
  }

  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      chrome.storage.local.get([STORAGE_KEY], (res) => {
        if (res && res[STORAGE_KEY]) applyStoredState(res[STORAGE_KEY]);
      });
      chrome.storage.onChanged?.addListener((changes, area) => {
        if (area === "local" && changes[STORAGE_KEY]?.newValue) {
          applyStoredState(changes[STORAGE_KEY].newValue);
        }
      });
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }

  // Preload pure dice engine immediately so capture-phase interception runs synchronously
  try {
    import(chrome.runtime.getURL("src/dice-engine.mjs"))
      .then((mod) => {
        diceEngine = mod;
      })
      .catch((err) => {
        console.warn("REROLL for beyond20: failed to preload dice-engine.mjs", err);
      });
  } catch {
    // Ignore dynamic import errors in non-extension contexts
  }

  function findChatControls() {
    const chat = document.getElementById("textchat-input");
    if (!chat) return null;
    const textarea = chat.querySelector("textarea");
    const button = chat.querySelector("button");
    if (!textarea || !button) return null;
    const speakingas = document.getElementById("speakingas");
    return { chat, textarea, button, speakingas };
  }

  function isBeyond20RenderedRoll(raw) {
    if (typeof raw !== "string") return false;
    if (!raw.includes("&{template:default}")) return false;
    return /\[\[\s*-?\d+(?:\s*\+\s*1d0cs>[01]cf>[01])?\s*\[[^\]]+\]\s*=/.test(raw);
  }

  // Capture-phase listener runs BEFORE Roll20's bubble-phase #textchat-input button click handler
  window.addEventListener(
    "click",
    (ev) => {
      if (isInternalRerollPost) return;
      if (liveSettings.interceptBeyond20 === false) return;
      if (!diceEngine || typeof diceEngine.transformBeyond20Macro !== "function") return;

      const controls = findChatControls();
      if (!controls) return;
      const target = ev.target;
      if (target !== controls.button && !controls.button.contains(target)) return;

      const raw = controls.textarea.value;
      if (!isBeyond20RenderedRoll(raw)) return;

      try {
        const result = diceEngine.transformBeyond20Macro(raw, liveSettings);
        if (result && result.transformed && result.macro) {
          controls.textarea.value = result.macro;
        }
      } catch (err) {
        console.warn("REROLL for beyond20: Beyond20 intercept error", err);
      }
    },
    true
  );

  function postToRoll20Chat(message, characterName) {
    const controls = findChatControls();
    if (!controls) return false;

    const { textarea, button, speakingas } = controls;
    const oldText = textarea.value;
    const oldSpeakingAs = speakingas ? speakingas.value : null;

    if (speakingas && characterName) {
      const target = String(characterName).toLowerCase().trim();
      let matched = false;
      for (let i = 0; i < speakingas.options.length; i++) {
        const opt = speakingas.options[i];
        if ((opt.text || "").toLowerCase().trim() === target) {
          speakingas.selectedIndex = i;
          speakingas.dispatchEvent(new Event("change", { bubbles: true }));
          matched = true;
          break;
        }
      }
      if (!matched && speakingas.options.length > 0) {
        speakingas.selectedIndex = 0;
        speakingas.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    textarea.value = message;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    try {
      isInternalRerollPost = true;
      button.click();
    } finally {
      isInternalRerollPost = false;
    }

    textarea.value = oldText;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    if (speakingas && oldSpeakingAs !== null) {
      speakingas.value = oldSpeakingAs;
      speakingas.dispatchEvent(new Event("change", { bubbles: true }));
    }

    return true;
  }

  chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
    if (!req || typeof req !== "object") return false;

    if (req.type === "PING_ROLL20_CHAT") {
      if (!findChatControls()) {
        // Do NOT call sendResponse from frames that lack #textchat-input
        return false;
      }
      sendResponse({ ok: true, frameUrl: location.href });
      return true;
    }

    if (req.type === "POST_ROLL20_CHAT") {
      if (!findChatControls()) {
        return false;
      }
      const posted = postToRoll20Chat(req.message, req.characterName);
      sendResponse({ ok: posted, frameUrl: location.href });
      return true;
    }

    return false;
  });
})();
