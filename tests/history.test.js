import assert from "node:assert/strict";
import test from "node:test";
import { getNextCycle, isExcludedTabUrl, pruneClosedTabs, recordVisit } from "../src/history.js";

test("records each activation at the front without duplicates", () => {
  const history = recordVisit(recordVisit(recordVisit([], 1), 3), 1);
  assert.deepEqual(history, [1, 3]);
});

test("cycles from newest to oldest and wraps to the newest tab", () => {
  const history = [5, 2, 4, 1];
  const expected = [2, 4, 1, 5, 2];
  let activeTabId = 5;
  let cycleState;

  for (const expectedTabId of expected) {
    const next = getNextCycle(history, activeTabId, cycleState);
    assert.equal(next?.tabId, expectedTabId);
    activeTabId = next.tabId;
    cycleState = next.cycleState;
  }
});

test("continues toward older visits from the current tab", () => {
  assert.equal(getNextCycle([5, 2, 4, 1], 2, null)?.tabId, 4);
});

test("wraps from the oldest visit to the newest", () => {
  assert.equal(getNextCycle([5, 2, 4, 1], 1, null)?.tabId, 5);
});

test("does not add open tabs that are absent from recorded history", () => {
  assert.deepEqual(pruneClosedTabs([4, 3], new Set([1, 2, 3, 4, 5])), [4, 3]);
});

test("removes closed tabs while keeping the remaining visit order", () => {
  assert.deepEqual(pruneClosedTabs([4, 3, 2, 1], [4, 2]), [4, 2]);
});

test("does not cycle with fewer than two recorded tabs", () => {
  assert.equal(getNextCycle([7], 7, null), null);
});

test("restarts from the active tab when a stale cycle no longer matches", () => {
  const history = [5, 2, 4, 1];
  const staleCycle = { tabIds: history, index: 1 };
  assert.equal(getNextCycle(history, 5, staleCycle)?.tabId, 2);
});

test("excludes localhost development tabs", () => {
  assert.equal(isExcludedTabUrl("http://localhost:3000/home"), true);
  assert.equal(isExcludedTabUrl("http://127.0.0.1:5173/"), true);
  assert.equal(isExcludedTabUrl("http://app.localhost/"), true);
  assert.equal(isExcludedTabUrl("https://mail.google.com/"), false);
});

