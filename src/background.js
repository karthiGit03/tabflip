import { isExcludedTabUrl, pruneClosedTabs, recordVisit } from "./history.js";

const HISTORY_KEY = "recentTabIds";
const PENDING_KEY = "pendingTabIds";
const SWITCHER_KEY = "switcherState";
const EXTENSION_URL = chrome.runtime.getURL("");

let activationQueue = Promise.resolve();
let commandQueue = Promise.resolve();

function isExtensionTab(tab) {
  return tab?.url?.startsWith(EXTENSION_URL) || tab?.pendingUrl?.startsWith(EXTENSION_URL);
}

function isEligibleTab(tab) {
  return tab?.id !== undefined && !isExtensionTab(tab) && !isExcludedTabUrl(tab.url || tab.pendingUrl);
}

async function getItems(tabIds) {
  const tabs = await chrome.tabs.query({});
  const openById = new Map(tabs.filter(isEligibleTab).map((tab) => [tab.id, tab]));
  return tabIds.map((id) => openById.get(id)).filter(Boolean).map((tab) => ({
    id: tab.id,
    title: tab.title || "Untitled tab",
    url: tab.url || "",
    favIconUrl: tab.favIconUrl || "",
    windowId: tab.windowId
  }));
}

async function closeSwitcherWindow(state) {
  if (state?.switcherWindowId === undefined) return;
  await chrome.windows.remove(state.switcherWindowId).catch(() => {});
}

async function clearSwitcher(state) {
  await chrome.storage.session.remove(SWITCHER_KEY);
  await closeSwitcherWindow(state);
}

async function recordActivation(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || isExtensionTab(tab)) return;

  const stored = await chrome.storage.session.get([HISTORY_KEY, PENDING_KEY, SWITCHER_KEY]);
  const state = stored[SWITCHER_KEY];
  if (state && state.originTabId !== tabId) {
    await clearSwitcher(state);
  }
  if (!isEligibleTab(tab)) return;

  const pending = Array.isArray(stored[PENDING_KEY]) ? stored[PENDING_KEY] : [];
  if (pending.includes(tabId)) {
    const remaining = pending.filter((id) => id !== tabId);
    if (remaining.length) await chrome.storage.session.set({ [PENDING_KEY]: remaining });
    else await chrome.storage.session.remove(PENDING_KEY);
    return;
  }

  const history = Array.isArray(stored[HISTORY_KEY]) ? stored[HISTORY_KEY] : [];
  await chrome.storage.session.set({ [HISTORY_KEY]: recordVisit(history, tabId) });
}

async function removeClosedTab(tabId) {
  const stored = await chrome.storage.session.get([HISTORY_KEY, PENDING_KEY, SWITCHER_KEY]);
  const history = Array.isArray(stored[HISTORY_KEY]) ? stored[HISTORY_KEY] : [];
  const pending = Array.isArray(stored[PENDING_KEY]) ? stored[PENDING_KEY] : [];
  await chrome.storage.session.set({ [HISTORY_KEY]: history.filter((id) => id !== tabId) });

  const remaining = pending.filter((id) => id !== tabId);
  if (remaining.length) await chrome.storage.session.set({ [PENDING_KEY]: remaining });
  else await chrome.storage.session.remove(PENDING_KEY);

  const state = stored[SWITCHER_KEY];
  if (!state) return;
  if (state.originTabId === tabId) {
    await clearSwitcher(state);
    return;
  }
  if (!state.tabIds.includes(tabId)) return;

  const removedIndex = state.tabIds.indexOf(tabId);
  const tabIds = state.tabIds.filter((id) => id !== tabId);
  if (!tabIds.length) {
    await clearSwitcher(state);
    return;
  }
  const index = Math.max(0, Math.min(state.index - (removedIndex < state.index ? 1 : 0), tabIds.length - 1));
  const nextState = { ...state, tabIds, index };
  const items = await getItems(tabIds);
  await chrome.storage.session.set({ [SWITCHER_KEY]: nextState });
  chrome.runtime.sendMessage({ type: "tabflip-update", state: nextState, items }).catch(() => {});
}

async function updateOpenSwitcher(state) {
  const tabs = await chrome.tabs.query({});
  const openIds = new Set(tabs.filter(isEligibleTab).map((tab) => tab.id));
  const tabIds = pruneClosedTabs(state.tabIds, openIds);
  if (!tabIds.length) {
    await clearSwitcher(state);
    return;
  }

  const nextState = { ...state, tabIds, index: (state.index + 1) % tabIds.length };
  const items = await getItems(tabIds);
  await chrome.storage.session.set({ [SWITCHER_KEY]: nextState });
  chrome.runtime.sendMessage({ type: "tabflip-update", state: nextState, items }).catch(() => {});
}

async function openSwitcher(activeTab, storedHistory) {
  const tabs = await chrome.tabs.query({});
  const openById = new Map(tabs.filter(isEligibleTab).map((tab) => [tab.id, tab]));
  let history = pruneClosedTabs(Array.isArray(storedHistory) ? storedHistory : [], openById.keys());
  if (!history.includes(activeTab.id)) history = recordVisit(history, activeTab.id);
  const activeIndex = history.indexOf(activeTab.id);
  const index = history.length > 1 ? (activeIndex + 1 + history.length) % history.length : -1;
  if (index < 0) {
    await chrome.storage.session.set({ [HISTORY_KEY]: history });
    return;
  }

  const state = {
    originTabId: activeTab.id,
    originWindowId: activeTab.windowId,
    tabIds: history,
    index
  };
  await chrome.storage.session.set({ [HISTORY_KEY]: history, [SWITCHER_KEY]: state });

  try {
    const popup = await chrome.windows.create({
      url: chrome.runtime.getURL("switcher.html"),
      type: "popup",
      focused: true,
      width: 720,
      height: 580,
      left: 24,
      top: 40
    });
    if (!popup?.id) throw new Error("Chrome did not return a switcher window ID.");
    await chrome.storage.session.set({ [SWITCHER_KEY]: { ...state, switcherWindowId: popup.id } });
  } catch (error) {
    await chrome.storage.session.remove(SWITCHER_KEY);
    console.error("TabFlip could not open its switcher window:", error);
  }
}

async function handleShortcut() {
  const stored = await chrome.storage.session.get([HISTORY_KEY, SWITCHER_KEY]);
  const state = stored[SWITCHER_KEY];
  if (state) {
    await updateOpenSwitcher(state);
    return;
  }

  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!isEligibleTab(activeTab) || activeTab.windowId === undefined) return;
  let history = Array.isArray(stored[HISTORY_KEY]) ? stored[HISTORY_KEY] : [];
  if (!history.includes(activeTab.id)) history = recordVisit(history, activeTab.id);
  await chrome.storage.session.set({ [HISTORY_KEY]: history });
  await openSwitcher(activeTab, history);
}

async function finishSwitcher(selectedIndex) {
  const stored = await chrome.storage.session.get([HISTORY_KEY, PENDING_KEY, SWITCHER_KEY]);
  const state = stored[SWITCHER_KEY];
  if (!state) return;
  await chrome.storage.session.remove(SWITCHER_KEY);
  await closeSwitcherWindow(state);
  if (selectedIndex === null) return;

  const items = await getItems(state.tabIds);
  const selected = items[selectedIndex];
  if (!selected || selected.id === state.originTabId) return;

  const history = Array.isArray(stored[HISTORY_KEY]) ? stored[HISTORY_KEY] : state.tabIds;
  const pending = Array.isArray(stored[PENDING_KEY]) ? stored[PENDING_KEY] : [];
  await chrome.storage.session.set({
    [HISTORY_KEY]: recordVisit(history, selected.id),
    [PENDING_KEY]: [...new Set([...pending, selected.id])]
  });

  try {
    if (selected.windowId !== undefined) await chrome.windows.update(selected.windowId, { focused: true });
    await chrome.tabs.update(selected.id, { active: true });
  } catch (error) {
    const current = await chrome.storage.session.get([HISTORY_KEY, PENDING_KEY]);
    await chrome.storage.session.set({ [HISTORY_KEY]: (current[HISTORY_KEY] || []).filter((id) => id !== selected.id) });
    await chrome.storage.session.remove(PENDING_KEY);
    console.error("TabFlip could not activate the selected tab:", error);
  }
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  activationQueue = activationQueue.then(() => recordActivation(tabId)).catch((error) => {
    console.error("TabFlip could not record an activation:", error);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  activationQueue = activationQueue.then(() => removeClosedTab(tabId)).catch((error) => {
    console.error("TabFlip could not remove a closed tab:", error);
  });
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const stored = await chrome.storage.session.get(SWITCHER_KEY);
  if (stored[SWITCHER_KEY]?.switcherWindowId === windowId) {
    await chrome.storage.session.remove(SWITCHER_KEY);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!sender.url?.startsWith(chrome.runtime.getURL("switcher.html"))) return;
  if (message?.type === "tabflip-switcher-ready") {
    void (async () => {
      const stored = await chrome.storage.session.get(SWITCHER_KEY);
      const state = stored[SWITCHER_KEY];
      if (!state) return sendResponse(null);
      return sendResponse({ state, items: await getItems(state.tabIds) });
    })().catch((error) => {
      console.error("TabFlip could not load its switcher:", error);
      sendResponse(null);
    });
    return true;
  }
  if (message?.type === "tabflip-commit" || message?.type === "tabflip-cancel") {
    void finishSwitcher(message.type === "tabflip-cancel" ? null : message.index).catch((error) => {
      console.error("TabFlip could not finish switching:", error);
    });
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== "cycle-recent-tabs") return;
  commandQueue = commandQueue.then(handleShortcut).catch((error) => {
    console.error("TabFlip could not update its switcher:", error);
  });
});



