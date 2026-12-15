import assert from "node:assert/strict";
import test from "node:test";
import { createCameraSearch, nearestCameras } from "../src/cameraList.js";
import { distanceMeters } from "../src/navigationEngine.js";
import type { Camera } from "../src/types.js";

function camera(id: string, lat: number, lon: number): Camera {
  return {
    id, lat, lon, title: "臺北 " + id, county: "台北市", town: "信義區", roadName: "市府路",
    category: "city", source: "TDX", sourceCameraId: id, sourcePageUrl: "", streamUrl: "",
    streamType: "snapshot", status: "online", attribution: "", updatedAt: ""
  };
}

test("camera search keeps catalog order, supports 台/臺, and indexes once per catalog", () => {
  let reads = 0;
  const cameras = [camera("A", 25, 121), camera("B", 24, 121)];
  Object.defineProperty(cameras[0], "title", { get: () => { reads++; return "臺北 A"; } });
  const search = createCameraSearch(cameras);
  assert.equal(search("  "), cameras);
  assert.equal(reads, 0);
  assert.deepEqual(search(" 台北 a ").map((item) => item.id), ["A"]);
  for (const word of ["臺北市", "信義", "市府路", "tdx"]) {
    assert.deepEqual(search(word).map((item) => item.id), ["A", "B"]);
  }
  assert.equal(reads, 1);
  assert.deepEqual(createCameraSearch([camera("C", 25, 121)])("台北 a"), []);
});

test("nearby cameras match full distance sorting, including ties and the 160 result limit", () => {
  const origin = { lat: 25, lon: 121 };
  const cameras = Array.from({ length: 400 }, (_, i) => camera(String(i), 23 + (i % 70) / 30, 120 + (i % 37) / 20));
  cameras.push(camera("first", 25, 121), camera("second", 25, 121));
  const original = [...cameras];
  const expected = [...cameras].sort((a, b) => distanceMeters(origin, a) - distanceMeters(origin, b)).slice(0, 160);
  const nearest = nearestCameras(cameras, origin);
  assert.deepEqual(nearest, expected);
  assert.deepEqual(nearest.slice(0, 2).map((entry) => entry.id), ["first", "second"]);
  assert.deepEqual(cameras, original);
  assert.deepEqual(nearestCameras([], origin), []);
});
