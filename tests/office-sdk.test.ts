import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { officePluginSdk } from "../server/office-sdk";

test("Word garde le canal du plugin en cache et le détache à la fermeture", () => {
  const listeners = new Set<unknown>();
  const window = {
    origin: "https://app.example.test",
    addEventListener(type: string, handler: unknown) {
      if (type === "message") listeners.add(handler);
    },
    removeEventListener(type: string, handler: unknown) {
      if (type === "message") listeners.delete(handler);
    },
    onpagehide: undefined as
      ((event: { persisted: boolean }) => void) | undefined,
  };
  runInNewContext(officePluginSdk, { window });
  assert.ok(!("onunload" in window));
  assert.ok(window.onpagehide);
  assert.equal(listeners.size, 1);
  window.onpagehide({ persisted: true });
  assert.equal(listeners.size, 1);
  window.onpagehide({ persisted: false });
  assert.equal(listeners.size, 0);
});
