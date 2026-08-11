import assert from "node:assert/strict";
import test from "node:test";
import {
  safeMatchMedia,
  safeStorageRemove,
  safeStorageSet,
  safeWatchPosition,
  subscribeMediaQuery,
  type MediaQueryListLike
} from "../src/browserSafety";

test("storage failures degrade without throwing", () => {
  const unavailableStorage = {
    removeItem() {
      throw new Error("storage unavailable");
    },
    setItem() {
      throw new Error("quota exceeded");
    }
  };

  assert.equal(safeStorageSet(unavailableStorage, "key", "value"), false);
  assert.equal(safeStorageRemove(unavailableStorage, "key"), false);
  assert.equal(
    safeStorageSet(() => {
      throw new DOMException("storage access denied", "SecurityError");
    }, "key", "value"),
    false
  );
});

test("media query subscription falls back to legacy Safari listeners", () => {
  let added = 0;
  let removed = 0;
  const query: MediaQueryListLike = {
    matches: true,
    addEventListener() {
      throw new TypeError("unsupported");
    },
    addListener() {
      added += 1;
    },
    removeListener() {
      removed += 1;
    }
  };

  const dispose = subscribeMediaQuery(query, () => undefined);
  assert.equal(added, 1);
  dispose();
  assert.equal(removed, 1);
});

test("browser API startup failures return safe fallbacks", () => {
  assert.equal(
    safeMatchMedia(() => {
      throw new Error("matchMedia failed");
    }, "(max-width: 980px)"),
    undefined
  );

  const geolocation = {
    watchPosition() {
      throw new DOMException("permission unavailable", "SecurityError");
    }
  };
  assert.equal(
    safeWatchPosition(geolocation, () => undefined, () => undefined, { enableHighAccuracy: true }),
    undefined
  );
});
