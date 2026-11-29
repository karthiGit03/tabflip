import assert from "node:assert/strict";
import test from "node:test";

class MockEvent {
  listeners = [];
  addListener(listener) { this.listeners.push(listener); }
  async fire(...args) {
    for (const listener of this.listeners) await listener(...args);
  }
}

function createStorage(initial = {}) {
  const values = { ...initial };
  return {
    values,
    async get(keys) {
      if (keys === undefined) return { ...values };
      const requested = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(requested.filter((key) => key in values).map((key) => [key, values[key]]));
    },
    async set(next) { Object.assign(values, next); },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key];
    }
  };
}

test("worker attaches to existing tabs and commits the selected recent tab without creating windows", async () => {
  const events = {
    installed: new MockEvent(),
    startup: new MockEvent(),
    activated: new MockEvent(),
    removed: new MockEvent(),
    message: new MockEvent()
  };
  const local = createStorage();
  const session = createStorage();
  const injected = [];
  const focusedWindows = [];
  const tabs = [
    { id: 11, windowId: 2, active: true, lastAccessed: 100, url: "https://older.example/", title: "Older" },
    { id: 22, windowId: 1, active: true, lastAccessed: 200, url: "https://current.example/", title: "Current" }
  ];
  const chromeApi = {
    runtime: {
      getURL: (path = "") => `chrome-extension://unit/${path}`,
      onInstalled: events.installed,
      onStartup: events.startup,
      onMessage: events.message
    },
    storage: { local, session },
    windows: {
      async getAll() { return []; },
      async remove() {},
      async update(id, info) { focusedWindows.push({ id, info }); }
    },
    tabs: {
      onActivated: events.activated,
      onRemoved: events.removed,
      async query(query = {}) {
        if (query.active) return tabs.filter((tab) => tab.active);
        return [...tabs];
      },
      async get(id) { return tabs.find((tab) => tab.id === id) || null; },
      async update(id, info) {
        const target = tabs.find((tab) => tab.id === id);
        for (const tab of tabs) if (tab.windowId === target.windowId) tab.active = false;
        target.active = info.active;
        await events.activated.fire({ tabId: id });
        return target;
      }
    },
    scripting: {
      async executeScript({ target, files }) { injected.push({ target, files }); }
    }
  };
  globalThis.chrome = chromeApi;
  await import(`../src/background.js?worker-test=${Date.now()}`);
  await events.installed.fire();

  assert.equal(injected.length, 2, "the reload handler attaches the key listener to existing web tabs");
  const openHandler = events.message.listeners[0];
  let switcher;
  const keptOpen = openHandler({ type: "tabflip-open" }, { tab: tabs[1] }, (value) => { switcher = value; });
  assert.equal(keptOpen, true);
  for (let attempt = 0; attempt < 20 && !switcher; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assert.equal(switcher?.items[switcher.index]?.id, 11);

  openHandler({ type: "tabflip-commit", selectedTabId: 11 }, { tab: tabs[1] }, () => {});
  for (let attempt = 0; attempt < 20 && local.values.recentTabIds?.[0] !== 11; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assert.equal(tabs[0].active, true);
  assert.deepEqual(local.values.recentTabIds, [11, 22]);
  assert.deepEqual(focusedWindows, [{ id: 2, info: { focused: true } }]);
});


