import { isExcludedTabUrl, pruneClosedTabs, recordVisit } from "./history.js";

const HISTORY_KEY = "recentTabIds";
const LEGACY_PREWARM_KEY = "prewarmedWindowId";
const LEGACY_SWITCHER_KEY = "switcherState";
let activationQueue = Promise.resolve();

async function removeOldHelperWindow() {
  const [local, session, windows] = await Promise.all([
    chrome.storage.local.get(HISTORY_KEY),
    chrome.storage.session.get([LEGACY_SWITCHER_KEY, HISTORY_KEY]),
    chrome.windows.getAll({ populate: true })
  ]);
  const oldIds = new Set(windows
    .filter((window) => window.tabs?.some((tab) => tab.url?.startsWith(chrome.runtime.getURL("switcher.html"))))
    .map((window) => window.id));
  await Promise.all([...oldIds].map((windowId) => chrome.windows.remove(windowId).catch(() => {})));

  if (!Array.isArray(local[HISTORY_KEY]) && Array.isArray(session[HISTORY_KEY])) {
    await chrome.storage.local.set({ [HISTORY_KEY]: session[HISTORY_KEY] });
  }
  await Promise.all([
    chrome.storage.local.remove(LEGACY_PREWARM_KEY),
    chrome.storage.session.remove([LEGACY_PREWARM_KEY, LEGACY_SWITCHER_KEY, HISTORY_KEY, "pendingTabIds"])
  ]);
}

async function seedActiveTabs() {
  const [stored, tabs] = await Promise.all([
    chrome.storage.local.get(HISTORY_KEY),
    chrome.tabs.query({ active: true })
  ]);
  const history = Array.isArray(stored[HISTORY_KEY]) ? [...stored[HISTORY_KEY]] : [];
  const activeTabs = tabs.filter(isEligibleTab).sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  for (const tab of activeTabs) if (!history.includes(tab.id)) history.push(tab.id);
  if (history.length !== (stored[HISTORY_KEY] || []).length) {
    await chrome.storage.local.set({ [HISTORY_KEY]: history });
  }
}

async function clearHistoryForBrowserStart() {
  await chrome.storage.local.remove(HISTORY_KEY);
}

let readyPromise = removeOldHelperWindow().catch((error) => {
  console.error("TabFlip could not clean up its old helper window:", error);
});

function isSupportedTab(tab) {
  return tab?.id !== undefined && /^https?:\/\//i.test(tab.url || "");
}

function isEligibleTab(tab) {
  return isSupportedTab(tab) && !isExcludedTabUrl(tab.url);
}

async function injectIntoOpenTabs() {
  await readyPromise;
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.filter(isSupportedTab).map((tab) =>
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/content-switcher.js"]
    }).catch((error) => console.warn(`TabFlip could not attach to tab ${tab.id}:`, error))
  ));
}

chrome.runtime.onInstalled.addListener(() => readyPromise.then(seedActiveTabs).then(injectIntoOpenTabs));
chrome.runtime.onStartup.addListener(() => {
  readyPromise = readyPromise
    .then(clearHistoryForBrowserStart)
    .then(seedActiveTabs)
    .catch((error) => console.error("TabFlip could not initialize browser-session history:", error));
  return readyPromise.then(injectIntoOpenTabs);
});

async function beginSwitcher(tab) {
  await readyPromise;
  await activationQueue;
  if (!isSupportedTab(tab)) return null;

  const stored = await chrome.storage.local.get(HISTORY_KEY);
  const originIsEligible = isEligibleTab(tab);
  let history = Array.isArray(stored[HISTORY_KEY]) ? stored[HISTORY_KEY] : [];
  if (originIsEligible && !history.includes(tab.id)) history = recordVisit(history, tab.id);

  const loadedTabs = await Promise.all(history.map((id) => chrome.tabs.get(id).catch(() => null)));
  const openById = new Map(loadedTabs.filter(isEligibleTab).map((item) => [item.id, item]));
  history = pruneClosedTabs(history, openById.keys());
  await chrome.storage.local.set({ [HISTORY_KEY]: history });

  const activeIndex = history.indexOf(tab.id);
  if (history.length < (originIsEligible ? 2 : 1)) return null;
  const items = history.map((id) => openById.get(id)).filter(Boolean).map((item) => ({
    id: item.id,
    title: item.title || "Untitled tab",
    url: item.url || "",
    favIconUrl: item.favIconUrl || "",
    windowId: item.windowId
  }));
  if (items.length < (originIsEligible ? 2 : 1)) return null;

  return {
    originTabId: tab.id,
    tabIds: items.map((item) => item.id),
    index: activeIndex < 0 ? 0 : (activeIndex + 1) % items.length,
    items
  };
}

async function commitTab(originTabId, selectedTabId) {
  await readyPromise;
  await activationQueue;
  if (!Number.isInteger(originTabId) || !Number.isInteger(selectedTabId) || originTabId === selectedTabId) return;

  const [storedHistory, target] = await Promise.all([
    chrome.storage.local.get(HISTORY_KEY),
    chrome.tabs.get(selectedTabId).catch(() => null)
  ]);
  const history = Array.isArray(storedHistory[HISTORY_KEY]) ? storedHistory[HISTORY_KEY] : [];
  if (!isEligibleTab(target) || !history.includes(selectedTabId)) return;

  await chrome.storage.local.set({ [HISTORY_KEY]: recordVisit(history, selectedTabId) });
  try {
    if (target.windowId !== undefined) await chrome.windows.update(target.windowId, { focused: true });
    await chrome.tabs.update(selectedTabId, { active: true });
  } catch (error) {
    await chrome.storage.local.set({ [HISTORY_KEY]: history });
    console.error("TabFlip could not activate the selected tab:", error);
  }
}

async function recordActivation(tabId) {
  await readyPromise;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!isEligibleTab(tab)) return;
  const stored = await chrome.storage.local.get(HISTORY_KEY);
  const history = Array.isArray(stored[HISTORY_KEY]) ? stored[HISTORY_KEY] : [];
  await chrome.storage.local.set({ [HISTORY_KEY]: recordVisit(history, tabId) });
}

async function removeClosedTab(tabId) {
  await readyPromise;
  const stored = await chrome.storage.local.get(HISTORY_KEY);
  const history = Array.isArray(stored[HISTORY_KEY]) ? stored[HISTORY_KEY] : [];
  await chrome.storage.local.set({ [HISTORY_KEY]: history.filter((id) => id !== tabId) });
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const tab = sender.tab;
  if (!tab || !isSupportedTab(tab)) return;

  if (message?.type === "tabflip-open") {
    void beginSwitcher(tab).then(sendResponse).catch((error) => {
      console.error("TabFlip could not build its recent-tab list:", error);
      sendResponse(null);
    });
    return true;
  }
  if (message?.type === "tabflip-commit") {
    void commitTab(tab.id, message.selectedTabId).catch((error) => {
      console.error("TabFlip could not complete the tab switch:", error);
    });
  }
});
