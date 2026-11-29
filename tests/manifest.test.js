import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const manifest = JSON.parse(await readFile(new URL("../manifest.json", import.meta.url), "utf8"));

test("manifest points to an existing MV3 module service worker", async () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.background.type, "module");
  await assert.doesNotReject(readFile(new URL(`../${manifest.background.service_worker}`, import.meta.url)));
});

test("manifest preloads the page switcher on supported websites", async () => {
  assert.ok(manifest.permissions.includes("tabs"));
  assert.ok(manifest.permissions.includes("storage"));
  assert.ok(manifest.permissions.includes("scripting"));
  assert.deepEqual(manifest.content_scripts[0].matches, ["http://*/*", "https://*/*"]);
  assert.equal(manifest.content_scripts[0].run_at, "document_start");
  assert.equal(manifest.commands, undefined);
  await assert.doesNotReject(readFile(new URL("../src/content-switcher.js", import.meta.url)));
  for (const icon of Object.values(manifest.icons)) {
    await assert.doesNotReject(readFile(new URL(`../${icon}`, import.meta.url)));
  }
});


