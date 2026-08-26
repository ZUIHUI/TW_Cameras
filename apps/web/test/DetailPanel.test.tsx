import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DetailPanel } from "../src/components/DetailPanel";
import { WebpageStreamPlayer } from "../src/components/WebpageStreamPlayer";
import { streamPlaybackSequence } from "../src/streamPlayback";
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

test("unknown streams try each browser playback mode before the source page", () => {
  assert.deepEqual(streamPlaybackSequence("unknown"), ["image", "video", "hls", "webpage"]);
  assert.deepEqual(streamPlaybackSequence("mjpeg"), ["image", "webpage"]);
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
