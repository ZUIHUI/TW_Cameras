import assert from "node:assert/strict";
import test from "node:test";
import {
  CAMERA_CATALOG_CACHE_HEADERS,
  RADAR_IMAGE_CACHE_HEADERS,
  cachedJson
} from "../src/vercel.js";

test("camera catalog responses use a short browser cache and a durable Vercel edge cache", () => {
  const response = cachedJson(
    { cameras: [] },
    {
      headers: CAMERA_CATALOG_CACHE_HEADERS
    }
  );

  assert.equal(response.headers.get("cache-control"), "public, max-age=60");
  assert.equal(
    response.headers.get("vercel-cdn-cache-control"),
    "public, max-age=1200, stale-while-revalidate=86400"
  );
});

test("rendered radar images are cached for one observation interval", () => {
  assert.equal(RADAR_IMAGE_CACHE_HEADERS["cache-control"], "public, max-age=300");
  assert.equal(
    RADAR_IMAGE_CACHE_HEADERS["vercel-cdn-cache-control"],
    "public, max-age=300, stale-while-revalidate=600"
  );
});
