import sharp from "sharp";
import { timedCache } from "../cache.js";
import { UpstreamError } from "../http.js";
import { getRadarOverlay } from "./radar.js";

export const RADAR_RENDER_WIDTH = 1_600;

const RADAR_IMAGE_TTL_MS = 5 * 60 * 1000;
const RADAR_IMAGE_TIMEOUT_MS = 20_000;
const RADAR_MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const RADAR_MAX_SOURCE_PIXELS = 20_000_000;

export async function getRenderedRadarImage() {
  return timedCache.getOrSet("cwa-radar-render-1600", RADAR_IMAGE_TTL_MS, loadRenderedRadarImage);
}

export async function resizeRadarImage(input: Uint8Array, width = RADAR_RENDER_WIDTH): Promise<Buffer> {
  return sharp(input, {
    failOn: "warning",
    limitInputPixels: RADAR_MAX_SOURCE_PIXELS
  })
    .resize({
      fit: "inside",
      height: width,
      kernel: sharp.kernel.lanczos3,
      width,
      withoutEnlargement: true
    })
    .png({
      adaptiveFiltering: true,
      compressionLevel: 9
    })
    .toBuffer();
}

async function loadRenderedRadarImage(): Promise<Buffer> {
  const radar = await getRadarOverlay();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RADAR_IMAGE_TIMEOUT_MS);

  try {
    const response = await fetch(radar.value.imageUrl, {
      headers: { accept: "image/png,image/*;q=0.8" },
      redirect: "follow",
      signal: controller.signal
    });
    if (!response.ok) {
      throw new UpstreamError(`Radar image responded ${response.status}.`, response.status);
    }

    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > RADAR_MAX_SOURCE_BYTES) {
      throw new UpstreamError("Radar image exceeded the source size limit.");
    }

    const source = new Uint8Array(await response.arrayBuffer());
    if (source.byteLength > RADAR_MAX_SOURCE_BYTES) {
      throw new UpstreamError("Radar image exceeded the source size limit.");
    }

    return resizeRadarImage(source);
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new UpstreamError(`Radar image request timed out after ${RADAR_IMAGE_TIMEOUT_MS}ms.`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
