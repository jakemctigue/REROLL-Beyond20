/**
 * REROLL for beyond20 — Manifest V3 Background Service Worker (v0.8.2-beta)
 * Bridges Extension Popup, Side Panel, and D&D Beyond drawer to open
 * Roll20 and Foundry VTT tabs, auto-reattaches open tabs on reload/startup,
 * and syncs D&D Beyond character tabs across all URL formats.
 */

import {
  extractDdbCharacterId,
  fetchDdbCharacterApi,
  mergeApiAndDom,
} from "./ddb-sync.mjs";

function sortTabsByPriority(tabs, preferredWindowId = null) {
  return [...tabs].sort((a, b) => {
    if (preferredWindowId !== null) {
      const aSame = a.windowId === preferredWindowId;
      const bSame = b.windowId === preferredWindowId;
      if (aSame !== bSame) return aSame ? -1 : 1;
    }
    if (a.active !== b.active) return a.active ? -1 : 1;
    return (b.lastAccessed || 0) - (a.lastAccessed || 0);
  });
}

async function resolvePreferredWindowId(sender) {
  if (typeof sender?.tab?.windowId === "number") {
    return sender.tab.windowId;
  }
  try {
    const win = await chrome.windows.getLastFocused();
    if (typeof win?.id === "number") return win.id;
  } catch {
    // Ignore window lookup errors
  }
  return null;
}

function isRoll20Tab(tab) {
  if (!tab || typeof tab.id !== "number") return false;
  const url = String(tab.url || tab.pendingUrl || "");
  const title = String(tab.title || "");
  if (!/^https?:\/\//i.test(url)) return false;
  if (/roll20\.net\/editor/i.test(url)) return true;
  if (/1199271093882589195\.discordsays\.com/i.test(url)) return true;
  if (/\|\s*Roll20\s*$/i.test(title)) return true;
  return false;
}

function isPotentialFoundryTab(tab) {
  if (!tab || typeof tab.id !== "number") return false;
  const url = String(tab.url || "");
  const title = String(tab.title || "");
  if (!/^https?:\/\//i.test(url)) return false;
  if (/dndbeyond\.com/i.test(url) || /roll20\.net/i.test(url)) return false;
  if (/foundry virtual tabletop/i.test(title)) return true;
  if (/(?:forge-vtt\.com|moltenhosting\.com|sqyre\.app|foundryserver\.com)/i.test(url)) {
    return true;
  }
  if (/\/game(?:[/?#]|$)/i.test(url)) return true;
  return false;
}

function isStrongFoundryTab(tab) {
  const url = String(tab?.url || "");
  const title = String(tab?.title || "");
  return (
    /foundry virtual tabletop/i.test(title) ||
    /(?:forge-vtt\.com|moltenhosting\.com|sqyre\.app|foundryserver\.com)/i.test(url)
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pingFoundryTab(tab, { allowDynamicInject = true } = {}) {
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: "PING_FVTT_CHAT" });
    if (res && res.ok) {
      return { connected: true, res };
    }
  } catch {
    // Tab may not have content script injected yet after extension reload
    if (allowDynamicInject && chrome.scripting?.executeScript) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["src/fvtt-content.js"],
        });
        await sleep(160);
        const retry = await chrome.tabs.sendMessage(tab.id, { type: "PING_FVTT_CHAT" });
        if (retry && retry.ok) {
          return { connected: true, res: retry };
        }
      } catch {
        // Ignore permission/injection errors
      }
    }
  }
  return { connected: false, res: null };
}

async function discoverFoundryTabs(preferredWindowId) {
  let allTabs = [];
  try {
    allTabs = await chrome.tabs.query({});
  } catch {
    return { connected: [], notLoggedIn: [], needsReload: [] };
  }
  const candidates = sortTabsByPriority(
    allTabs.filter(isPotentialFoundryTab),
    preferredWindowId
  );
  const connected = [];
  const notLoggedIn = [];
  const needsReload = [];
  for (const tab of candidates) {
    const ping = await pingFoundryTab(tab, { allowDynamicInject: true });
    if (ping.connected) {
      const entry = {
        vtt: "fvtt",
        tab,
        worldReady: Boolean(ping.res?.worldReady),
        worldTitle: ping.res?.worldTitle || tab.title || "Foundry VTT",
      };
      if (entry.worldReady) connected.push(entry);
      else notLoggedIn.push(entry);
    } else if (isStrongFoundryTab(tab)) {
      needsReload.push(tab);
    }
  }
  return { connected, notLoggedIn, needsReload };
}

async function pingRoll20Tab(tab, { allowDynamicInject = true } = {}) {
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: "PING_ROLL20_CHAT" });
    if (res && res.ok) {
      return { connected: true, res };
    }
  } catch {
    // Tab may be open from before extension install/reload — auto-attach across all frames
    if (allowDynamicInject && chrome.scripting?.executeScript) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: ["src/roll20-content.js"],
        });
        await sleep(180);
        const retry = await chrome.tabs.sendMessage(tab.id, { type: "PING_ROLL20_CHAT" });
        if (retry && retry.ok) {
          return { connected: true, res: retry };
        }
      } catch {
        // Ignore injection errors on restricted pages
      }
    }
  }
  return { connected: false, res: null };
}

async function discoverRoll20Tabs(preferredWindowId) {
  let allTabs = [];
  try {
    allTabs = await chrome.tabs.query({});
  } catch {
    return { connected: [], needsReload: [] };
  }
  const ordered = sortTabsByPriority(
    allTabs.filter(isRoll20Tab),
    preferredWindowId
  );
  const connected = [];
  const needsReload = [];
  for (const tab of ordered) {
    if (typeof tab.id !== "number") continue;
    const ping = await pingRoll20Tab(tab, { allowDynamicInject: true });
    if (ping.connected) {
      connected.push({
        vtt: "roll20",
        tab,
        worldReady: true,
        worldTitle: tab.title || "Roll20",
      });
    } else {
      needsReload.push(tab);
    }
  }
  return { connected, needsReload };
}

async function handleCheckVttStatus(preferredWindowId) {
  const [fvtt, r20] = await Promise.all([
    discoverFoundryTabs(preferredWindowId),
    discoverRoll20Tabs(preferredWindowId),
  ]);

  const fvttConnected = fvtt.connected.length > 0;
  const r20Connected = r20.connected.length > 0;
  const anyConnected = fvttConnected || r20Connected;

  let primaryVtt = null;
  if (fvttConnected && r20Connected) {
    const combined = sortTabsByPriority(
      [fvtt.connected[0].tab, r20.connected[0].tab],
      preferredWindowId
    );
    primaryVtt = combined[0].id === fvtt.connected[0].tab.id ? "fvtt" : "roll20";
  } else if (fvttConnected) {
    primaryVtt = "fvtt";
  } else if (r20Connected) {
    primaryVtt = "roll20";
  }

  const needsReload =
    !anyConnected && (fvtt.needsReload.length > 0 || r20.needsReload.length > 0);
  const reloadVtt = !anyConnected
    ? fvtt.needsReload.length > 0
      ? "fvtt"
      : r20.needsReload.length > 0
        ? "roll20"
        : null
    : null;

  return {
    ok: true,
    connected: anyConnected,
    primaryVtt,
    needsReload,
    reloadVtt,
    count: fvtt.connected.length + r20.connected.length,
    tabTitle:
      primaryVtt === "fvtt"
        ? fvtt.connected[0]?.worldTitle
        : primaryVtt === "roll20"
          ? r20.connected[0]?.worldTitle
          : "",
    vtts: {
      fvtt: {
        connected: fvttConnected,
        count: fvtt.connected.length,
        worldReady: Boolean(fvtt.connected[0]?.worldReady),
        tabTitle: fvtt.connected[0]?.worldTitle || "",
      },
      roll20: {
        connected: r20Connected,
        count: r20.connected.length,
        tabTitle: r20.connected[0]?.worldTitle || "",
      },
    },
  };
}

async function deliverToCandidate(entry, { message, foundryPayload, characterName }) {
  if (entry.vtt === "fvtt") {
    const response = await chrome.tabs.sendMessage(entry.tab.id, {
      type: "POST_FVTT_ROLL",
      payload: foundryPayload,
      macro: message,
      characterName,
    });
    if (response && response.ok) {
      return {
        ok: true,
        vtt: "fvtt",
        tabId: entry.tab.id,
        tabTitle: entry.worldTitle || entry.tab.title || "Foundry VTT",
      };
    }
    return {
      ok: false,
      vtt: "fvtt",
      reason: response?.reason || "FVTT_UNREACHABLE",
      detail: response?.detail || null,
    };
  }

  const response = await chrome.tabs.sendMessage(entry.tab.id, {
    type: "POST_ROLL20_CHAT",
    message,
    characterName,
  });
  if (response && response.ok) {
    return {
      ok: true,
      vtt: "roll20",
      tabId: entry.tab.id,
      tabTitle: entry.tab.title || "Roll20",
    };
  }
  return {
    ok: false,
    vtt: "roll20",
    reason: "TAB_UNREACHABLE",
  };
}

async function handleSendToVtt(
  { message, foundryPayload = null, characterName = "", vttTarget = "auto" },
  preferredWindowId
) {
  const target = vttTarget === "fvtt" || vttTarget === "roll20" ? vttTarget : "auto";
  const [fvtt, r20] = await Promise.all([
    target === "roll20"
      ? Promise.resolve({ connected: [], notLoggedIn: [], needsReload: [] })
      : discoverFoundryTabs(preferredWindowId),
    target === "fvtt"
      ? Promise.resolve({ connected: [], needsReload: [] })
      : discoverRoll20Tabs(preferredWindowId),
  ]);

  const tryDeliverList = async (list) => {
    let lastFail = null;
    for (const entry of list) {
      try {
        const res = await deliverToCandidate(entry, {
          message,
          foundryPayload,
          characterName,
        });
        if (res && res.ok) return res;
        lastFail = res;
      } catch (err) {
        lastFail = {
          ok: false,
          vtt: entry.vtt,
          reason: "TAB_UNREACHABLE",
          detail: err?.message || String(err),
        };
      }
    }
    return lastFail;
  };

  if (target === "fvtt") {
    if (fvtt.connected.length > 0) {
      const res = await tryDeliverList(fvtt.connected);
      if (res && res.ok) return res;
      return res || { ok: false, vtt: "fvtt", reason: "TAB_UNREACHABLE" };
    }
    if (fvtt.notLoggedIn.length > 0) {
      return { ok: false, vtt: "fvtt", reason: "FVTT_NOT_LOGGED_IN" };
    }
    if (fvtt.needsReload.length > 0) {
      return { ok: false, vtt: "fvtt", reason: "TAB_UNREACHABLE" };
    }
    return { ok: false, vtt: "fvtt", reason: "NO_FVTT_TAB" };
  }

  if (target === "roll20") {
    if (r20.connected.length > 0) {
      const res = await tryDeliverList(r20.connected);
      if (res && res.ok) return res;
      return res || { ok: false, vtt: "roll20", reason: "TAB_UNREACHABLE" };
    }
    if (r20.needsReload.length > 0) {
      return { ok: false, vtt: "roll20", reason: "TAB_UNREACHABLE" };
    }
    return { ok: false, vtt: "roll20", reason: "NO_ROLL20_TAB" };
  }

  // Auto mode: if the user is actively viewing Roll20 or a ready Foundry world in this window,
  // deliver to that active VTT; otherwise (e.g. rolling from D&D Beyond or Side Panel),
  // broadcast to both connected Roll20 and ready Foundry VTT just like Beyond20 so neither starves.
  const activeR20 = r20.connected.find(
    (e) => e.tab.active && (preferredWindowId === null || e.tab.windowId === preferredWindowId)
  );
  const activeFvtt = fvtt.connected.find(
    (e) => e.tab.active && (preferredWindowId === null || e.tab.windowId === preferredWindowId)
  );

  if (activeR20) {
    const res = await tryDeliverList([activeR20, ...r20.connected.filter((e) => e !== activeR20)]);
    if (res && res.ok) return res;
  }
  if (activeFvtt) {
    const res = await tryDeliverList([activeFvtt, ...fvtt.connected.filter((e) => e !== activeFvtt)]);
    if (res && res.ok) return res;
  }

  const hasR20 = r20.connected.length > 0;
  const hasFvtt = fvtt.connected.length > 0;
  if (!hasR20 && !hasFvtt) {
    if (r20.needsReload.length > 0) {
      return { ok: false, vtt: "roll20", reason: "TAB_UNREACHABLE" };
    }
    if (fvtt.notLoggedIn.length > 0) {
      return { ok: false, vtt: "fvtt", reason: "FVTT_NOT_LOGGED_IN" };
    }
    if (fvtt.needsReload.length > 0) {
      return { ok: false, vtt: "fvtt", reason: "TAB_UNREACHABLE" };
    }
    return { ok: false, vtt: null, reason: "NO_VTT_TAB" };
  }

  const [r20Res, fvttRes] = await Promise.all([
    hasR20 ? tryDeliverList(r20.connected) : Promise.resolve(null),
    hasFvtt ? tryDeliverList(fvtt.connected) : Promise.resolve(null),
  ]);

  if (r20Res?.ok && fvttRes?.ok) {
    return {
      ok: true,
      vtt: "both",
      tabId: r20Res.tabId,
      tabTitle: `${r20Res.tabTitle} + ${fvttRes.tabTitle}`,
    };
  }
  if (r20Res?.ok) return r20Res;
  if (fvttRes?.ok) return fvttRes;
  return r20Res || fvttRes || { ok: false, reason: "TAB_UNREACHABLE" };
}

async function findDdbCharacterTabs(preferredWindowId) {
  let allTabs = [];
  try {
    allTabs = await chrome.tabs.query({});
  } catch {
    return [];
  }

  const matched = [];
  for (const tab of allTabs) {
    if (!tab || typeof tab.id !== "number") continue;
    const rawUrl = tab.url || tab.pendingUrl || "";
    const characterId = extractDdbCharacterId(rawUrl);
    if (!characterId) continue;
    matched.push({
      tab,
      characterId,
      isBuilder: /\/builder(?:[/?#]|$)/i.test(rawUrl),
    });
  }

  return matched.sort((a, b) => {
    if (a.isBuilder !== b.isBuilder) return a.isBuilder ? 1 : -1;
    if (preferredWindowId !== null) {
      const aSame = a.tab.windowId === preferredWindowId;
      const bSame = b.tab.windowId === preferredWindowId;
      if (aSame !== bSame) return aSame ? -1 : 1;
    }
    if (a.tab.active !== b.tab.active) return a.tab.active ? -1 : 1;
    return (b.tab.lastAccessed || 0) - (a.tab.lastAccessed || 0);
  });
}

function withTimeout(promise, ms, fallback = null) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    Promise.resolve(promise)
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

async function scrapeDdbTabDom(tab) {
  if (!tab || typeof tab.id !== "number" || tab.discarded) {
    return null;
  }

  const sendDomScrape = () =>
    withTimeout(
      chrome.tabs.sendMessage(tab.id, { type: "SCRAPE_DDB_DOM" }),
      3500,
      null
    );

  try {
    const res = await sendDomScrape();
    if (res && res.ok && res.domData) {
      return res.domData;
    }
  } catch {
    // Fall through to dynamic script re-injection below
  }

  // Auto-attach ddb-content.js when tab was open before extension reload or matched newly
  if (chrome.scripting?.executeScript) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["src/ddb-content.js"],
      });
      await sleep(120);
      const retry = await sendDomScrape();
      if (retry && retry.ok && retry.domData) {
        return retry.domData;
      }
    } catch {
      // Ignore injection failure; background API fetch will still sync the sheet
    }
  }

  return null;
}

async function handlePeekDdbTab(preferredWindowId) {
  const candidates = await findDdbCharacterTabs(preferredWindowId);
  if (candidates.length === 0) {
    return { ok: true, hasTab: false, characterId: null, tabTitle: "" };
  }
  const top = candidates[0];
  return {
    ok: true,
    hasTab: true,
    characterId: top.characterId,
    tabId: top.tab.id,
    tabTitle: top.tab.title || "D&D Beyond",
    tabUrl: top.tab.url || top.tab.pendingUrl || "",
  };
}

async function handleSyncFromDdb(preferredWindowId) {
  const candidates = await findDdbCharacterTabs(preferredWindowId);
  if (candidates.length === 0) {
    return { ok: false, reason: "NO_DDB_TAB" };
  }

  for (const { tab, characterId } of candidates) {
    const [apiData, domData] = await Promise.all([
      fetchDdbCharacterApi(characterId).catch(() => null),
      scrapeDdbTabDom(tab).catch(() => null),
    ]);

    const rawSheet = mergeApiAndDom(apiData, domData);
    const hasCharacterData = Boolean(
      rawSheet.characterName ||
        (rawSheet.abilities && rawSheet.abilities.length > 0) ||
        (rawSheet.spells && rawSheet.spells.length > 0) ||
        (rawSheet.weapons && rawSheet.weapons.length > 0)
    );
    if (!hasCharacterData) continue;

    const castAbbr = rawSheet.spellcastingAbility || "INT";
    const castObj = (rawSheet.abilities || []).find((a) => a.abbr === castAbbr);
    const intObj = (rawSheet.abilities || []).find((a) => a.abbr === "INT");

    return {
      ok: true,
      characterId,
      found: {
        characterName: rawSheet.characterName,
        level: rawSheet.level,
        spellAbility: castAbbr,
        spellScore: castObj?.score ?? intObj?.score ?? null,
        intScore: intObj?.score ?? null,
      },
      rawSheet,
      tabTitle: tab.title || "D&D Beyond",
      tabUrl: tab.url || tab.pendingUrl || "",
    };
  }

  return { ok: false, reason: "DDB_PRIVATE_OR_LOADING" };
}

chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
  if (!req || typeof req !== "object") return false;

  if (req.type === "SEND_TO_VTT" || req.type === "SEND_TO_ROLL20") {
    resolvePreferredWindowId(sender)
      .then((winId) =>
        handleSendToVtt(
          {
            message: req.message,
            foundryPayload: req.foundryPayload || null,
            characterName: req.characterName || "",
            vttTarget:
              req.type === "SEND_TO_ROLL20" && !req.vttTarget
                ? "auto"
                : req.vttTarget || "auto",
          },
          winId
        )
      )
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({ ok: false, reason: "ERROR", detail: String(err) })
      );
    return true;
  }

  if (req.type === "CHECK_VTT_STATUS" || req.type === "CHECK_ROLL20_STATUS") {
    resolvePreferredWindowId(sender)
      .then((winId) => handleCheckVttStatus(winId))
      .then((res) => sendResponse(res))
      .catch(() => sendResponse({ ok: true, connected: false, count: 0 }));
    return true;
  }

  if (req.type === "PEEK_DDB_TAB") {
    resolvePreferredWindowId(sender)
      .then((winId) => handlePeekDdbTab(winId))
      .then((res) => sendResponse(res))
      .catch(() => sendResponse({ ok: true, hasTab: false, characterId: null }));
    return true;
  }

  if (req.type === "SYNC_FROM_DDB") {
    resolvePreferredWindowId(sender)
      .then((winId) => handleSyncFromDdb(winId))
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

async function reattachAllOpenTabs() {
  if (!chrome.tabs?.query || !chrome.scripting?.executeScript) return;
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch {
    return;
  }
  for (const tab of tabs) {
    if (!tab || typeof tab.id !== "number" || tab.discarded) continue;
    const rawUrl = tab.url || tab.pendingUrl || "";
    if (!/^https?:\/\//i.test(rawUrl)) continue;
    if (isRoll20Tab(tab)) {
      pingRoll20Tab(tab, { allowDynamicInject: true }).catch(() => {});
    } else if (isPotentialFoundryTab(tab)) {
      pingFoundryTab(tab, { allowDynamicInject: true }).catch(() => {});
    } else if (extractDdbCharacterId(rawUrl)) {
      chrome.scripting
        .executeScript({ target: { tabId: tab.id }, files: ["src/ddb-content.js"] })
        .catch(() => {});
    }
  }
}

chrome.runtime.onInstalled?.addListener(() => {
  reattachAllOpenTabs();
});
chrome.runtime.onStartup?.addListener(() => {
  reattachAllOpenTabs();
});
reattachAllOpenTabs();
