import assert from "node:assert/strict";
import test from "node:test";
import {
  cameraMapRenderingMode,
  createInteractionVisibilityRecovery
} from "../src/mapInteractionRecovery.js";

test("normal browsing uses raster rendering and navigation keeps vector rotation", () => {
  assert.equal(cameraMapRenderingMode(false), "raster");
  assert.equal(cameraMapRenderingMode(true), "vector");
});

test("camera markers recover when a map gesture never emits idle", () => {
  const visibility: boolean[] = [];
  let scheduledRecovery: (() => void) | undefined;
  const recovery = createInteractionVisibilityRecovery((visible) => visibility.push(visible), {
    schedule: (callback) => {
      scheduledRecovery = callback;
      return () => {
        scheduledRecovery = undefined;
      };
    }
  });

  recovery.suppress();
  assert.equal(recovery.isSuppressed(), true);
  assert.deepEqual(visibility, [false]);

  const runRecovery = scheduledRecovery;
  assert.ok(runRecovery);
  runRecovery();

  assert.equal(recovery.isSuppressed(), false);
  assert.deepEqual(visibility, [false, true]);
});

test("idle restoration is immediate and repeated gesture events do not hide twice", () => {
  const visibility: boolean[] = [];
  let cancellations = 0;
  const recovery = createInteractionVisibilityRecovery((visible) => visibility.push(visible), {
    schedule: () => () => {
      cancellations += 1;
    }
  });

  recovery.suppress();
  recovery.suppress();
  recovery.restore();
  recovery.restore();

  assert.equal(recovery.isSuppressed(), false);
  assert.deepEqual(visibility, [false, true]);
  assert.equal(cancellations, 2);
});

test("disposing a heavy overlay can cancel recovery without reattaching it", () => {
  const visibility: boolean[] = [];
  const recovery = createInteractionVisibilityRecovery((visible) => visibility.push(visible), {
    schedule: () => () => undefined
  });

  recovery.suppress();
  recovery.dispose(false);

  assert.equal(recovery.isSuppressed(), false);
  assert.deepEqual(visibility, [false]);
});
