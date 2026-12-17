/**
 * Bladesinger Dice Roller (Beta) — Manifest V3 Background Service Worker
 * Bridges Extension Popup, Side Panel, and D&D Beyond drawer to open Roll20 VTT tabs.
 */

function sortTabsByPriority(tabs) {
  return [...tabs].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return (b.lastAccessed || 0) - (a.lastAccessed || 0);
  });
}

async function handleSendToRoll20(message, characterName) {
  const tabs = await chrome.tabs.query({ url: "*://app.roll20.net/editor*" });
  if (!tabs || tabs.length === 0) {
    return { ok: false, reason: "NO_ROLL20_TAB" };
  }

  const ordered = sortTabsByPriority(tabs);
  let lastError = null;
  for (const tab of ordered) {
    if (typeof tab.id !== "number") continue;
    try {
      const response = await chrome.tabs.sendMessage(tab.id, {
        type: "POST_ROLL20_CHAT",
        message,
        characterName,
      });
      if (response && response.ok) {
        return {
          ok: true,
          tabId: tab.id,
          tabTitle: tab.title || "Roll20",
        };
      }
    } catch (err) {
      lastError = err?.message || String(err);
    }
  }

  return {
    ok: false,
    reason: "TAB_UNREACHABLE",
    detail: lastError,
  };
}

async function handleCheckRoll20Status() {
  const tabs = await chrome.tabs.query({ url: "*://app.roll20.net/editor*" });
  if (!tabs || tabs.length === 0) {
    return { ok: true, connected: false, count: 0 };
  }
  const ordered = sortTabsByPriority(tabs);
  for (const tab of ordered) {
    if (typeof tab.id !== "number") continue;
    try {
      const res = await chrome.tabs.sendMessage(tab.id, {
        type: "PING_ROLL20_CHAT",
      });
      if (res && res.ok) {
        return {
          ok: true,
          connected: true,
          count: tabs.length,
          tabTitle: tab.title || "Roll20",
        };
      }
    } catch {
      // Tab may need a reload after extension install
    }
  }
  return {
    ok: true,
    connected: false,
    needsReload: true,
    count: tabs.length,
  };
}

async function handleSyncFromDdb() {
  const tabs = await chrome.tabs.query({
    url: "*://*.dndbeyond.com/characters/*",
  });
  if (!tabs || tabs.length === 0) {
    return { ok: false, reason: "NO_DDB_TAB" };
  }
  const ordered = sortTabsByPriority(tabs);
  for (const tab of ordered) {
    if (typeof tab.id !== "number") continue;
    try {
      const res = await chrome.tabs.sendMessage(tab.id, {
        type: "SCRAPE_DDB_SHEET",
      });
      if (res && res.ok) {
        return {
          ...res,
          tabTitle: tab.title || "D&D Beyond",
          tabUrl: tab.url || "",
        };
      }
    } catch {
      // Continue trying remaining D&D Beyond tabs
    }
  }
  return { ok: false, reason: "DDB_TAB_UNREACHABLE" };
}

chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
  if (!req || typeof req !== "object") return false;

  if (req.type === "SEND_TO_ROLL20") {
    handleSendToRoll20(req.message, req.characterName)
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({ ok: false, reason: "ERROR", detail: String(err) })
      );
    return true;
  }

  if (req.type === "CHECK_ROLL20_STATUS") {
    handleCheckRoll20Status()
      .then((res) => sendResponse(res))
      .catch(() => sendResponse({ ok: true, connected: false, count: 0 }));
    return true;
  }

  if (req.type === "SYNC_FROM_DDB") {
    handleSyncFromDdb()
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({ ok: false, reason: "ERROR", detail: String(err) })
      );
    return true;
  }

  if (req.type === "OPEN_SIDE_PANEL") {
    (async () => {
      if (!chrome.sidePanel || typeof chrome.sidePanel.open !== "function") {
        sendResponse({ ok: false, reason: "UNSUPPORTED" });
        return;
      }
      const winId =
        sender?.tab?.windowId ??
        (await chrome.windows.getLastFocused())?.id;
      if (typeof winId !== "number") {
        sendResponse({ ok: false, reason: "NO_WINDOW" });
        return;
      }
      await chrome.sidePanel.open({ windowId: winId });
      sendResponse({ ok: true });
    })().catch((err) =>
      sendResponse({ ok: false, reason: "ERROR", detail: String(err) })
    );
    return true;
  }

  return false;
});
