import assert from "node:assert/strict";
import test from "node:test";
import {
  isMapOverlayProjectionReady,
  projectOverlayPosition
} from "../src/mapOverlayProjection";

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

test("marker clustering waits for the complete OverlayView projection", () => {
  assert.equal(isMapOverlayProjectionReady(undefined), false);
  assert.equal(
    isMapOverlayProjectionReady({
      fromLatLngToDivPixel() {
        return { x: 0, y: 0 };
      }
    }),
    false
  );
  assert.equal(
    isMapOverlayProjectionReady({
      fromDivPixelToLatLng() {
        return { lat: () => 0, lng: () => 0 };
      },
      fromLatLngToDivPixel() {
        return { x: 0, y: 0 };
      }
    }),
    true
  );
});
