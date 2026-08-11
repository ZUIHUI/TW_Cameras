import assert from "node:assert/strict";
import test from "node:test";
import { radarImageEndpointUrl } from "../src/radarOverlayRendering.js";

test("radar image endpoint is versioned by the observation time", () => {
  assert.equal(
    radarImageEndpointUrl("/api/", "2026-08-11T14:50:00+08:00"),
    "/api/radar-image?version=2026-08-11T14%3A50%3A00%2B08%3A00"
  );
});
