import assert from "node:assert/strict";
import test from "node:test";
import { projectOverlayPosition } from "../src/mapOverlayProjection";

test("an overlay draw waits until the map projection is ready", () => {
  assert.equal(projectOverlayPosition(undefined, { lat: 25, lng: 121 }), undefined);
});

test("an overlay draw projects its position when the projection is ready", () => {
  const point = projectOverlayPosition(
    {
      fromLatLngToDivPixel(position: { lat: number; lng: number }) {
        return { x: position.lng * 2, y: position.lat * 3 };
      }
    },
    { lat: 25, lng: 121 }
  );

  assert.deepEqual(point, { x: 242, y: 75 });
});
