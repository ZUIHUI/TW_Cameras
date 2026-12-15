import assert from "node:assert/strict";
import test from "node:test";
import {
  detectPlaybackKind,
  inspectCameraPlayback,
  isPublicCameraUrl
} from "../src/adapters/cameraPlayback.js";
import { fetchCameraStreamResponse, resolveNtpcCameraHlsUrl } from "../src/adapters/cameraStream.js";
import { detectStreamType } from "../src/adapters/cameras.js";
import { UpstreamError } from "../src/http.js";
import type { Camera } from "../src/types.js";

const camera: Camera = {
  id: "city:C000483",
  source: "新北市交通資訊中心",
  sourceCameraId: "C000483",
  title: "景新街／景新街383巷",
  category: "city",
  county: "新北市",
  town: "中和區",
  roadName: "景新街",
  lat: 24.99,
  lon: 121.51,
  streamUrl: "https://atis.ntpc.gov.tw/ATIS/ShowFrame4CCTV/C000483",
  streamType: "hls",
  sourcePageUrl: "https://atis.ntpc.gov.tw/ATIS/ShowFrame4CCTV/C000483",
  attribution: "TDX 運輸資料流通服務 / 新北市",
  status: "unknown",
  updatedAt: "2026-08-26T00:00:00.000Z"
};

test("C000483 official player page is classified as HLS", () => {
  assert.equal(detectStreamType(camera.streamUrl), "hls");
});

test("C000483 resolves to its trusted HLS playlist and rewrites segments", async () => {
  const requests: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = input.toString();
    requests.push(url);

    if (url === "https://apiatis.ntpc.gov.tw/atis-api/device/queryCCTVURL/C000483") {
      return Response.json({
        status: 200,
        data: {
          deviceId: "C000483",
          url: "https://cctvatis5.ntpc.gov.tw/flv/C000483"
        }
      });
    }

    if (url === "https://cctvatis5.ntpc.gov.tw/hls/C000483/live.m3u8") {
      return new Response("#EXTM3U\n#EXTINF:3.933,\nlive4409.ts\n", {
        headers: { "content-type": "application/vnd.apple.mpegurl" }
      });
    }

    throw new Error(`Unexpected request: ${url}`);
  };

  const response = await fetchCameraStreamResponse(
    camera,
    "https://example.vercel.app/api/cameras/city%3AC000483/stream",
    {},
    fetcher
  );
  const playlist = await response.text();

  assert.deepEqual(requests, [
    "https://apiatis.ntpc.gov.tw/atis-api/device/queryCCTVURL/C000483",
    "https://cctvatis5.ntpc.gov.tw/hls/C000483/live.m3u8"
  ]);
  assert.match(response.headers.get("content-type") || "", /application\/vnd\.apple\.mpegurl/);
  assert.match(
    playlist,
    /\/api\/cameras\/city%3AC000483\/stream\?url=https%3A%2F%2Fcctvatis5\.ntpc\.gov\.tw%2Fhls%2FC000483%2Flive4409\.ts/
  );
});

test("C000483 segment requests stay on its trusted NTPC HLS path without resolving again", async () => {
  const requests: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = input.toString();
    requests.push(url);
    return new Response(new Uint8Array([0x47, 0x40, 0x11, 0x10]), {
      headers: { "content-type": "video/mp2t" }
    });
  };
  const segmentUrl = "https://cctvatis5.ntpc.gov.tw/hls/C000483/live4409.ts";
  const response = await fetchCameraStreamResponse(
    camera,
    `https://example.vercel.app/api/cameras/city%3AC000483/stream?url=${encodeURIComponent(segmentUrl)}`,
    {},
    fetcher
  );

  assert.deepEqual(requests, [segmentUrl]);
  assert.equal(response.headers.get("content-type"), "video/mp2t");
});

test("C000483 proxy rejects another host or camera path", async () => {
  const neverFetch: typeof fetch = async () => {
    throw new Error("fetch should not be called");
  };

  for (const target of [
    "https://example.com/hls/C000483/live4409.ts",
    "https://cctvatis5.ntpc.gov.tw/hls/C999999/live4409.ts"
  ]) {
    await assert.rejects(
      fetchCameraStreamResponse(
        camera,
        `https://example.vercel.app/api/cameras/city%3AC000483/stream?url=${encodeURIComponent(target)}`,
        {},
        neverFetch
      ),
      (error: unknown) => error instanceof UpstreamError && error.status === 403
    );
  }
});

test("C000483 resolver rejects an untrusted stream host", async () => {
  await assert.rejects(
    resolveNtpcCameraHlsUrl(
      "C000483",
      async () => Response.json({ data: { deviceId: "C000483", url: "https://example.com/flv/C000483" } })
    ),
    (error: unknown) => error instanceof UpstreamError && error.status === 502
  );
});

test("unknown Taiwan camera URLs are classified from their actual response content type", async () => {
  const unknownCamera: Camera = {
    ...camera,
    id: "city:sample",
    sourceCameraId: "sample",
    county: "臺南市",
    streamUrl: "https://trafficvideo.tainan.gov.tw/sample",
    sourcePageUrl: "https://trafficvideo.tainan.gov.tw/sample",
    streamType: "unknown"
  };

  const cases = [
    ["multipart/x-mixed-replace; boundary=---mjpeg---", "mjpeg"],
    ["image/jpeg", "snapshot"],
    ["video/webm", "video"],
    ["application/vnd.apple.mpegurl", "hls"],
    ["text/html; charset=utf-8", "webpage"]
  ] as const;

  for (const [contentType, expectedKind] of cases) {
    const playback = await inspectCameraPlayback(
      unknownCamera,
      async () => new Response(null, { headers: { "content-type": contentType } })
    );

    assert.equal(playback.kind, expectedKind);
    assert.equal(playback.resolvedBy, "probe");
    assert.equal(playback.reachable, true);
  }
});

test("playback detection also recognizes useful URL extensions", () => {
  assert.equal(detectPlaybackKind("application/octet-stream", "https://example.com/live/camera.m3u8"), "hls");
  assert.equal(detectPlaybackKind("", "https://example.com/live/camera.webp"), "snapshot");
  assert.equal(detectPlaybackKind("", "https://example.com/player/index.html?id=1"), "webpage");
});

test("camera playback probing rejects private network targets without fetching", async () => {
  const privateCamera: Camera = {
    ...camera,
    id: "city:private",
    sourceCameraId: "private",
    streamUrl: "https://192.168.1.91/live",
    sourcePageUrl: "https://192.168.1.91/live",
    streamType: "unknown"
  };
  let fetched = false;
  const playback = await inspectCameraPlayback(privateCamera, async () => {
    fetched = true;
    return new Response(null);
  });

  assert.equal(fetched, false);
  assert.equal(playback.kind, "unknown");
  assert.equal(playback.reachable, false);
  assert.equal(isPublicCameraUrl("https://192.168.1.91/live"), false);
  assert.equal(isPublicCameraUrl("https://trafficvideo.tainan.gov.tw/live"), true);
});

test("camera stream proxy rejects private network targets", async () => {
  const privateCamera: Camera = {
    ...camera,
    id: "city:private",
    sourceCameraId: "private",
    streamUrl: "https://192.168.1.91/live",
    sourcePageUrl: "https://192.168.1.91/live",
    streamType: "unknown"
  };

  await assert.rejects(
    fetchCameraStreamResponse(
      privateCamera,
      "https://example.vercel.app/api/cameras/city%3Aprivate/stream",
      {},
      async () => {
        throw new Error("fetch should not be called");
      }
    ),
    (error: unknown) => error instanceof UpstreamError && error.status === 400
  );
});
