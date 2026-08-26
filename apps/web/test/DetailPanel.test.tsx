import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WebpageStreamPlayer } from "../src/components/WebpageStreamPlayer";
import { streamPlaybackSequence } from "../src/streamPlayback";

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
