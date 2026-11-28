/** Move an activated tab to the front of the most-recently-used list. */
export function recordVisit(history, tabId) {
  return [tabId, ...history.filter((id) => id !== tabId)];
}

/** Keep recorded tabs that are still open, preserving their visit order. */
export function pruneClosedTabs(history, openTabIds) {
  const openIds = openTabIds instanceof Set ? openTabIds : new Set(openTabIds);
  return [...new Set(history)].filter((id) => openIds.has(id));
}

/** Local development servers should not appear in the tab switcher. */
export function isExcludedTabUrl(url) {
  if (!url) return false;
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return hostname === "localhost" || hostname.endsWith(".localhost") ||
      hostname === "127.0.0.1" || hostname === "::1" || hostname === "0.0.0.0";
  } catch {
    return false;
  }
}

/** Advance from most recent to oldest, wrapping to the most recent tab. */
export function getNextCycle(history, activeTabId, cycleState) {
  if (history.length < 2) return null;

  const cycleMatches = cycleState?.tabIds?.length === history.length &&
    cycleState.tabIds.every((id, index) => id === history[index]) &&
    Number.isInteger(cycleState.index) &&
    cycleState.index >= 0 && cycleState.index < history.length &&
    history[cycleState.index] === activeTabId;
  const currentIndex = cycleMatches ? cycleState.index : history.indexOf(activeTabId);
  if (currentIndex < 0) return null;

  const index = (currentIndex + 1) % history.length;
  return {
    tabId: history[index],
    cycleState: { tabIds: [...history], index }
  };
}
