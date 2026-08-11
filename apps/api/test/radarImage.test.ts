import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { resizeRadarImage } from "../src/adapters/radarImage.js";

test("radar renderer downsizes the source before it reaches the map", async () => {
  const source = await sharp({
    create: {
      background: { alpha: 0.5, b: 80, g: 160, r: 240 },
      channels: 4,
      height: 40,
      width: 40
    }
  })
    .png()
    .toBuffer();

  const rendered = await resizeRadarImage(source, 16);
  const metadata = await sharp(rendered).metadata();

  assert.equal(metadata.format, "png");
  assert.equal(metadata.height, 16);
  assert.equal(metadata.width, 16);
});
