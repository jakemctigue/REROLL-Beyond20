/**
 * REROLL for beyond20 — Foundry VTT Content Script Bridge (v0.8.0-beta)
 *
 * 1. Detects Foundry VTT tabs (self-hosted /game, The Forge, Molten, Sqyre, FoundryServer)
 *    across Foundry V10–V14 without touching non-Foundry web pages.
 * 2. Injects Beyond20-compatible `.beyond20-*` CSS (including dark theme & hover tooltips)
 *    and loads `src/fvtt-page.js` into Foundry's MAIN world.
 * 3. Bridges REROLL panel/drawer rolls (`POST_FVTT_ROLL`) and live storage settings
 *    (`interceptBeyond20`, `mode`, `critThreshold`, `sortOrbDice`, `guidance`, `includeTracker`)
 *    between the extension and Foundry VTT.
 */

(function initFvttBridge() {
  if (window.__rerollBeyond20FvttContentLoaded) return;
  window.__rerollBeyond20FvttContentLoaded = true;

  const STORAGE_KEY = "reroll_beyond20_state_v1";
  const STYLE_ID = "reroll-beyond20-fvtt-styles";
  let activated = false;
  let pageScriptInjected = false;
  let requestCounter = 0;
  const pendingPosts = new Map();

  let liveSettings = {
    interceptBeyond20: true,
    mode: "normal",
    critThreshold: 20,
    sortOrbDice: false,
    guidance: false,
    includeTracker: true,
  };

  function isFoundryPage() {
    if (document.querySelector("script[src*='foundry.js'], script[src*='foundry.mjs']")) {
      return true;
    }
    if ((document.title || "").includes("Foundry Virtual Tabletop")) {
      return true;
    }
    if (
      document.getElementById("board") &&
      (document.getElementById("chat") ||
        document.getElementById("sidebar") ||
        document.getElementById("ui-right"))
    ) {
      return true;
    }
    return false;
  }

  function applyStoredState(stored) {
    if (!stored || typeof stored !== "object") return;
    liveSettings = {
      interceptBeyond20: stored.interceptBeyond20 !== false,
      mode: stored.mode || "normal",
      critThreshold: Number(stored.critThreshold) || 20,
      sortOrbDice: Boolean(stored.sortOrbDice),
      guidance: Boolean(stored.guidance),
      includeTracker: stored.includeTracker !== false,
    };
    pushSettingsToPage();
  }

  function pushSettingsToPage() {
    try {
      document.dispatchEvent(
        new CustomEvent("REROLL_FVTT_SETTINGS", {
          detail: JSON.stringify(liveSettings),
        })
      );
    } catch {
      // Ignore event dispatch errors
    }
  }

  const BEYOND20_FVTT_CSS = `
.beyond20-roll-result,
.beyond20-roller-error {
  position: relative;
  overflow: visible;
  padding: 0px 5px;
}
.chat-message .message-content:has(> .beyond20-message) {
  overflow: visible;
}
.beyond20-message,
.beyond20-tooltip,
.beyond20-message .message-content {
  overflow: visible;
}
.beyond20-message {
  font-family: "Signika", "Roboto", sans-serif;
}
.beyond20-header {
  display: flex;
  flex-direction: row;
}
.beyond20-header .beyond20-character-avatar {
  margin-top: 0.5rem;
  margin-bottom: auto;
  margin-right: 5px;
  margin-left: 5px;
  border: 1px solid black;
  aspect-ratio: 1 / 1;
  object-fit: cover;
}
.beyond20-message details {
  flex-grow: 1;
}
.beyond20-message details summary,
.beyond20-title {
  flex: 1;
  font-style: normal;
  margin: 2px 0px;
  line-height: 36px;
  font-family: "Modesto Condensed", "Roboto Condensed", "Palatino Linotype", serif;
  font-size: 20px;
  font-weight: 700;
  color: var(--b20-title, #4b4a44);
  padding-top: 3px;
  border-top: 2px groove #fff;
  border-bottom: 2px groove #fff;
}
.beyond20-message .beyond20-description,
.beyond20-message details table {
  border: none;
  width: 100%;
  padding: 4px;
  border-spacing: 0;
  border-collapse: collapse;
  background-color: initial;
}
.beyond20-message table td:first-child {
  font-weight: bold;
}
.beyond20-message details img.ct-beyond20-custom-icon {
  height: 10px;
}
.ct-beyond20-custom-roll {
  cursor: pointer;
}
.beyond20-roll-cells {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  margin-bottom: 0.2em;
  padding: 0;
}
.beyond20-roll-cell {
  flex: 1 0 auto;
  margin: 1px;
  line-height: 24px;
  text-align: center;
  background: rgba(0, 0, 0, 0.1);
  border: 1px solid #999;
  border-radius: 3px;
  box-shadow: 0 0 2px #fff inset;
  font-size: 20px;
  font-weight: bold;
  font-family: "Signika", "Roboto", serif;
}
.beyond20-roll-total {
  text-decoration: none;
  font-weight: bold;
}
.beyond20-roll-detail-crit {
  color: var(--b20-crit, darkgreen);
  font-weight: bold;
}
.beyond20-roll-detail-fail {
  color: var(--b20-fail, darkred);
  font-weight: bold;
}
.beyond20-roll-detail-crit-fail {
  color: var(--b20-crit-fail, darkblue);
  font-weight: bold;
}
.beyond20-roll-detail-normal {
  color: var(--b20-text, black);
}
.theme-dark .beyond20-message {
  --b20-title: var(--color-text-primary, #e0e0e0);
  --b20-text: var(--color-text-primary, #e0e0e0);
  --b20-crit: #6fdc8c;
  --b20-fail: #ff8a80;
  --b20-crit-fail: #82b1ff;
}
.theme-dark .beyond20-message .beyond20-tooltip-content {
  --b20-title: #4b4a44;
  --b20-text: black;
  --b20-crit: darkgreen;
  --b20-fail: darkred;
  --b20-crit-fail: darkblue;
  color: #191813;
}
.beyond20-roll-detail-discarded {
  color: grey;
  text-decoration: line-through;
  opacity: 0.5;
}
.beyond20-tooltip .beyond20-tooltip-content {
  display: none;
  background: url(/ui/parchment.jpg) repeat;
  background-color: #f5f2ec;
  text-align: left;
  border-radius: 6px;
  padding: 5px 10px;
  margin: 10px;
  width: 90%;
  top: -50%;
  left: 0;
  border: 2px solid #6f6c66;
  position: absolute;
  z-index: 1;
}
span.dice-roll.beyond20-tooltip-content {
  background-color: #f9f9f9;
}
.beyond20-tooltip:hover .beyond20-tooltip-content {
  display: block;
  transform: translate(0, -100%);
  font-size: initial;
}
.beyond20-tooltip-content .dice-tooltip {
  display: block;
}
.dice-formula.beyond20-roll-formula {
  line-height: 24px;
  text-align: center;
  background: rgba(0, 0, 0, 0.1);
  border: 1px solid #999;
  border-radius: 3px;
  box-shadow: 0 0 2px #fff inset;
  margin: 5px 0;
  font-weight: bold;
}
.beyond20-total-damage {
  font-size: 1.05em;
  font-weight: bold;
  border-radius: 3px;
  line-height: 24px;
  text-align: center;
  box-shadow: rgb(255, 255, 255) 0px 0px 2px inset;
  background: rgba(0, 0, 0, 0.1);
  border: 1px solid #999;
  margin-bottom: 3px;
  position: relative;
}
.beyond20-critical-damage {
  border-left: 2px solid #9c3940;
  padding-left: 3px;
}
.beyond20-total-damage.beyond20-critical-damage {
  border: 1px solid #9c3940;
  border-radius: 3px;
  margin-bottom: 2px;
  box-shadow: rgb(208, 53, 53) 0px 0px 2px inset;
  padding: 0px 5px;
}
.beyond20-healing {
  font-size: 1.05em;
  font-weight: bold;
  border-radius: 3px;
  line-height: 24px;
  text-align: center;
  margin-bottom: 3px;
  border: 1px solid rgb(0, 125, 10);
  background: rgba(40, 255, 0, 0.1);
  box-shadow: 0 0 2px #0b6900c2 inset;
}
.beyond20-conditional-damage {
  font-style: italic;
  opacity: 0.85;
  border-left: 2px dashed #666;
  padding-left: 3px;
}
.beyond20-combined-damage {
  border: 2px solid #7b4fb8;
  border-radius: 4px;
  padding: 2px 8px;
  margin-top: 4px;
  background: rgba(123, 79, 184, 0.1);
}
.beyond20-total-damage.beyond20-conditional-total {
  border: 2px solid #2a9d8f;
  border-radius: 4px;
  padding: 2px 8px;
  margin-top: 4px;
  background: rgba(42, 157, 143, 0.1);
}
`;

  function injectBeyond20Css() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = BEYOND20_FVTT_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function injectMainWorldScript() {
    if (pageScriptInjected) return;
    pageScriptInjected = true;
    try {
      const script = document.createElement("script");
      script.type = "module";
      script.src = chrome.runtime.getURL("src/fvtt-page.js");
      script.dataset.rerollExtUrl = chrome.runtime.getURL("");
      (document.head || document.documentElement).appendChild(script);
    } catch (err) {
      pageScriptInjected = false;
      console.warn("REROLL for beyond20: failed to inject fvtt-page.js", err);
    }
  }

  function activateFoundryBridge() {
    if (activated) return;
    activated = true;
    injectBeyond20Css();

    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        chrome.storage.local.get([STORAGE_KEY], (res) => {
          if (res && res[STORAGE_KEY]) applyStoredState(res[STORAGE_KEY]);
          else pushSettingsToPage();
        });
        chrome.storage.onChanged?.addListener((changes, area) => {
          if (area === "local" && changes[STORAGE_KEY]?.newValue) {
            applyStoredState(changes[STORAGE_KEY].newValue);
          }
        });
      }
    } catch {
      // Ignore storage errors in restricted frames
    }

    document.addEventListener("REROLL_FVTT_PAGE_READY", () => {
      pushSettingsToPage();
    });

    document.addEventListener("REROLL_FVTT_POST_RESULT", (ev) => {
      let data = null;
      try {
        data = typeof ev.detail === "string" ? JSON.parse(ev.detail) : ev.detail;
      } catch {
        return;
      }
      if (!data || !data.requestId) return;
      const pending = pendingPosts.get(data.requestId);
      if (pending) {
        clearTimeout(pending.timer);
        pendingPosts.delete(data.requestId);
        pending.resolve(data);
      }
    });

    injectMainWorldScript();
  }

  if (isFoundryPage()) {
    activateFoundryBridge();
  } else {
    const checkLater = () => {
      if (isFoundryPage()) activateFoundryBridge();
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", checkLater, { once: true });
    }
    const titleEl = document.querySelector("title");
    if (titleEl && typeof MutationObserver !== "undefined") {
      const obs = new MutationObserver(() => {
        if (isFoundryPage()) {
          activateFoundryBridge();
          obs.disconnect();
        }
      });
      obs.observe(titleEl, { childList: true, characterData: true, subtree: true });
      setTimeout(() => obs.disconnect(), 15000);
    }
  }

  function sendRollToPage({ payload, macro, characterName }) {
    return new Promise((resolve) => {
      const requestId = `reroll_fvtt_${Date.now()}_${++requestCounter}`;
      const timer = setTimeout(() => {
        pendingPosts.delete(requestId);
        resolve({ ok: false, reason: "FVTT_TIMEOUT" });
      }, 4000);
      pendingPosts.set(requestId, { resolve, timer });
      document.dispatchEvent(
        new CustomEvent("REROLL_FVTT_POST", {
          detail: JSON.stringify({ requestId, payload, macro, characterName }),
        })
      );
    });
  }

  chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
    if (!req || typeof req !== "object") return false;

    if (req.type === "PING_FVTT_CHAT") {
      if (!isFoundryPage()) return false;
      activateFoundryBridge();
      sendResponse({
        ok: true,
        vtt: "fvtt",
        worldReady: document.documentElement.dataset.rerollFvttReady === "true",
        worldTitle:
          document.documentElement.dataset.rerollFvttWorld ||
          document.title ||
          "Foundry VTT",
        frameUrl: location.href,
      });
      return true;
    }

    if (req.type === "POST_FVTT_ROLL") {
      if (!isFoundryPage()) return false;
      activateFoundryBridge();
      sendRollToPage({
        payload: req.payload,
        macro: req.macro,
        characterName: req.characterName,
      })
        .then((res) => sendResponse(res))
        .catch((err) =>
          sendResponse({ ok: false, reason: "FVTT_ERROR", detail: String(err) })
        );
      return true;
    }

    return false;
  });
})();
