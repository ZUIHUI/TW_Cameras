import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DetailPanel } from "../src/components/DetailPanel";
import { WebpageStreamPlayer } from "../src/components/WebpageStreamPlayer";
import { applyPlaybackHint, initialPlaybackKind, startPlayback, streamPlaybackSequence } from "../src/streamPlayback";
import type { Camera } from "../src/types";

test("webpage camera tries the provider's embeddable player", () => {
  const markup = renderToStaticMarkup(
    <WebpageStreamPlayer
      title="臺北市區攝影機"
      url="https://hls.bote.gov.taipei/live/index.html?id=123"
    />
  );

  assert.match(markup, /<iframe/);
  assert.match(markup, /src="https:\/\/hls\.bote\.gov\.taipei\/live\/index\.html\?id=123"/);
  assert.match(markup, /allow="autoplay; encrypted-media; fullscreen; picture-in-picture"/);
  assert.match(markup, /sandbox="allow-forms allow-same-origin allow-scripts allow-presentation"/);
  assert.doesNotMatch(markup, /此來源禁止內嵌/);
});

test("resolved streams prefer direct playback and retain proxy and source fallbacks", () => {
  assert.deepEqual(streamPlaybackSequence("mjpeg"), ["direct-image", "proxy-image", "webpage"]);
  assert.deepEqual(streamPlaybackSequence("video"), ["direct-video", "proxy-video", "webpage"]);
  assert.deepEqual(streamPlaybackSequence("hls"), ["direct-hls", "proxy-hls", "webpage"]);
  assert.deepEqual(streamPlaybackSequence("webpage"), ["webpage"]);
  assert.deepEqual(streamPlaybackSequence("unknown"), [
    "direct-image",
    "proxy-image",
    "direct-video",
    "proxy-video",
    "direct-hls",
    "proxy-hls",
    "webpage"
  ]);
});

test("MJPEG cameras try the official direct image before the Vercel proxy", () => {
  const camera: Camera = {
    id: "city:mjpeg-sample",
    source: "臺南市交通資訊中心",
    sourceCameraId: "mjpeg-sample",
    title: "臺南市區攝影機",
    category: "city",
    county: "臺南市",
    town: "中西區",
    roadName: "民生路",
    lat: 22.99,
    lon: 120.2,
    streamUrl: "https://trafficvideo.tainan.gov.tw/sample",
    streamType: "mjpeg",
    sourcePageUrl: "https://trafficvideo.tainan.gov.tw/sample",
    attribution: "TDX 運輸資料流通服務 / 臺南市",
    status: "unknown",
    updatedAt: "2026-08-26T00:00:00.000Z"
  };
  const markup = renderToStaticMarkup(
    <DetailPanel
      camera={camera}
      environmentError=""
      isFavorite={false}
      onClose={() => undefined}
      onToggleFavorite={() => undefined}
    />
  );

  assert.match(markup, /<img[^>]*src="https:\/\/trafficvideo\.tainan\.gov\.tw\/sample"/);
  assert.doesNotMatch(markup, /\/api\/cameras\/city%3Amjpeg-sample\/stream/);
});

test("HLS cameras start muted playback automatically", () => {
  const camera: Camera = {
    id: "city:C000483",
    source: "新北市交通資訊中心",
    sourceCameraId: "direct-hls",
    title: "景新街／景新街383巷",
    category: "city",
    county: "新北市",
    town: "中和區",
    roadName: "景新街",
    lat: 24.99,
    lon: 121.51,
    streamUrl: "https://example.com/live/direct-hls.m3u8",
    streamType: "hls",
    sourcePageUrl: "https://example.com/live/direct-hls.m3u8",
    attribution: "TDX 運輸資料流通服務 / 新北市",
    status: "unknown",
    updatedAt: "2026-08-26T00:00:00.000Z"
  };
  const markup = renderToStaticMarkup(
    <DetailPanel
      camera={camera}
      environmentError=""
      isFavorite={false}
      onClose={() => undefined}
      onToggleFavorite={() => undefined}
    />
  );

  assert.match(markup, /<video[^>]*autoPlay=""[^>]*muted=""/);
});

test("New Taipei HLS cameras resolve the official stream before rendering video", () => {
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
    streamType: "unknown",
    sourcePageUrl: "https://atis.ntpc.gov.tw/ATIS/ShowFrame4CCTV/C000483",
    attribution: "TDX 運輸資料流通服務 / 新北市",
    status: "unknown",
    updatedAt: "2026-08-26T00:00:00.000Z"
  };
  const markup = renderToStaticMarkup(
    <DetailPanel
      camera={camera}
      environmentError=""
      isFavorite={false}
      onClose={() => undefined}
      onToggleFavorite={() => undefined}
    />
  );

  assert.match(markup, /即時影像連線中/);
  assert.doesNotMatch(markup, /<video/);
});

test("unknown URLs with a media extension skip the format probe", () => {
  for (const [url, expected] of [
    ["cam.MP4?token=a", "video"], ["cam.webm", "video"], ["cam.ogv", "video"],
    ["live.m3u8#x", "hls"], ["live.mjpg", "mjpeg"], ["cam.webp", "snapshot"],
    ["player?url=cam.mp4", undefined]
  ] as const) {
    assert.equal(initialPlaybackKind({ streamUrl: "https://example.com/" + url, streamType: "unknown" }), expected);
  }
  assert.equal(initialPlaybackKind({ streamUrl: "https://example.com/clip.mp4", streamType: "webpage" }), "webpage");
});

test("a successful direct attempt ignores late probe responses", () => {
  const pending = startPlayback();
  assert.deepEqual(pending.phases, ["direct-image", "direct-video"]);
  const ready = applyPlaybackHint({ probing: true, phases: ["direct-video"] }, "video");
  assert.deepEqual(ready.phases, ["direct-video", "proxy-video", "webpage"]);
  assert.equal(applyPlaybackHint(ready, "hls"), ready);
  assert.deepEqual(applyPlaybackHint(pending, "hls"), startPlayback("hls"));
});

test("a failed direct attempt is not repeated after the probe finishes", () => {
  const pending = { probing: true, phases: [] };
  assert.deepEqual(applyPlaybackHint(pending, "snapshot").phases, ["proxy-image", "webpage"]);
  assert.deepEqual(applyPlaybackHint(pending, "video").phases, ["proxy-video", "webpage"]);
  assert.deepEqual(applyPlaybackHint(pending, "unknown").phases, [
    "proxy-image", "proxy-video", "direct-hls", "proxy-hls", "webpage"
  ]);
});
