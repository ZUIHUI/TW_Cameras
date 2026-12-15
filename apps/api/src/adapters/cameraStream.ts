import { UpstreamError } from "../http.js";
import type { Camera } from "../types.js";
import { isPublicCameraUrl } from "./cameraPlayback.js";

const STREAM_HEADER_TIMEOUT_MS = 12000;
const NTPC_STREAM_RESOLVE_TIMEOUT_MS = 8000;
const NTPC_PLAYER_HOSTNAME = "atis.ntpc.gov.tw";
const NTPC_STREAM_API_BASE_URL = "https://apiatis.ntpc.gov.tw/atis-api/device/queryCCTVURL/";
const NTPC_STREAM_HOSTNAME_PATTERN = /^cctvatis[1-9]\.ntpc\.gov\.tw$/i;
const CAMERA_STREAM_CACHE_CONTROL = "no-store, max-age=0";
const STREAM_RESPONSE_HEADERS = [
  "accept-ranges",
  "content-disposition",
  "content-length",
  "content-range",
  "content-type",
  "etag",
  "last-modified"
];

export interface CameraStreamRequestHeaders {
  accept?: string | null;
  range?: string | null;
  userAgent?: string | null;
}

export const CAMERA_STREAM_CORS_HEADERS = {
  "access-control-allow-headers": "Accept, Range",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "Accept-Ranges, Content-Length, Content-Range, Content-Type"
};

export async function fetchCameraStreamResponse(
  camera: Camera,
  requestUrl: string,
  requestHeaders: CameraStreamRequestHeaders = {},
  fetcher: typeof fetch = fetch
): Promise<Response> {
  if (camera.streamType === "webpage") {
    throw new UpstreamError("This camera source is a webpage and cannot be proxied as a stream.", 400);
  }

  const targetUrl = await resolveCameraStreamTarget(camera, requestUrl, fetcher);
  const upstream = await fetchUpstreamStream(targetUrl, requestHeaders, fetcher);
  const contentType = upstream.headers.get("content-type") || fallbackContentType(camera, targetUrl);
  const responseHeaders = copyStreamHeaders(upstream.headers);

  responseHeaders.set("cache-control", CAMERA_STREAM_CACHE_CONTROL);
  responseHeaders.set("content-type", contentType);
  responseHeaders.set("cross-origin-resource-policy", "cross-origin");
  for (const [key, value] of Object.entries(CAMERA_STREAM_CORS_HEADERS)) {
    responseHeaders.set(key, value);
  }

  if (isHlsPlaylist(targetUrl, contentType)) {
    const playlist = await upstream.text();
    const rewrittenPlaylist = rewriteHlsPlaylist(playlist, targetUrl, requestUrl);
    responseHeaders.delete("content-length");
    responseHeaders.set("content-type", "application/vnd.apple.mpegurl; charset=utf-8");
    return new Response(rewrittenPlaylist, {
      headers: responseHeaders,
      status: upstream.status,
      statusText: upstream.statusText
    });
  }

  return new Response(upstream.body, {
    headers: responseHeaders,
    status: upstream.status,
    statusText: upstream.statusText
  });
}

async function resolveCameraStreamTarget(camera: Camera, requestUrl: string, fetcher: typeof fetch): Promise<URL> {
  const originalUrl = toHttpUrl(camera.streamUrl, "Camera stream URL is invalid.");
  if (!isPublicCameraUrl(originalUrl.toString())) {
    throw new UpstreamError("Camera stream URL is not a public internet address.", 400);
  }
  const ntpcCameraId = getNtpcPlayerCameraId(originalUrl, camera.sourceCameraId);
  const requestedTarget = new URL(requestUrl, "http://localhost").searchParams.get("url");
  if (!requestedTarget) {
    return ntpcCameraId ? resolveNtpcCameraHlsUrl(ntpcCameraId, fetcher) : originalUrl;
  }

  const targetUrl = toHttpUrl(requestedTarget, "Requested stream segment URL is invalid.");
  if (!isPublicCameraUrl(targetUrl.toString())) {
    throw new UpstreamError("Requested stream segment is not a public internet address.", 400);
  }
  const allowed = ntpcCameraId
    ? isAllowedNtpcStreamTarget(ntpcCameraId, targetUrl)
    : isAllowedStreamTarget(originalUrl, targetUrl);
  if (!allowed) {
    throw new UpstreamError("Requested stream segment is outside the camera source host.", 403);
  }

  return targetUrl;
}

async function fetchUpstreamStream(
  targetUrl: URL,
  requestHeaders: CameraStreamRequestHeaders,
  fetcher: typeof fetch
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), STREAM_HEADER_TIMEOUT_MS);

  try {
    const headers = new Headers({
      accept: requestHeaders.accept || "*/*",
      "user-agent":
        requestHeaders.userAgent ||
        "Mozilla/5.0 (compatible; TaiwanLiveCamera/1.0; +https://taiwan-live-cam.local)"
    });

    if (requestHeaders.range) {
      headers.set("range", requestHeaders.range);
    }

    const response = await fetcher(targetUrl, {
      headers,
      redirect: "follow",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new UpstreamError(`Camera stream responded ${response.status}.`, response.status);
    }

    return response;
  } catch (error) {
    if (error instanceof UpstreamError) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new UpstreamError(`Camera stream timed out after ${STREAM_HEADER_TIMEOUT_MS}ms.`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolveNtpcCameraHlsUrl(cameraId: string, fetcher: typeof fetch = fetch): Promise<URL> {
  if (!isSafeNtpcCameraId(cameraId)) {
    throw new UpstreamError("New Taipei camera ID is invalid.", 400);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), NTPC_STREAM_RESOLVE_TIMEOUT_MS);

  try {
    const resolverUrl = new URL(encodeURIComponent(cameraId), NTPC_STREAM_API_BASE_URL);
    const response = await fetcher(resolverUrl, {
      headers: {
        accept: "application/json",
        "user-agent": "Mozilla/5.0 (compatible; TaiwanLiveCamera/1.0; +https://taiwan-live-cam.local)"
      },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new UpstreamError(`New Taipei camera resolver responded ${response.status}.`);
    }

    const payload = (await response.json()) as unknown;
    const streamBase = readNtpcStreamBase(payload, cameraId);
    return buildNtpcHlsUrl(streamBase, cameraId);
  } catch (error) {
    if (error instanceof UpstreamError) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw new UpstreamError(`New Taipei camera resolver timed out after ${NTPC_STREAM_RESOLVE_TIMEOUT_MS}ms.`);
    }
    throw new UpstreamError(
      `New Taipei camera resolver failed: ${error instanceof Error ? error.message : String(error)}`
    );
  } finally {
    clearTimeout(timeout);
  }
}

function getNtpcPlayerCameraId(url: URL, sourceCameraId: string): string | undefined {
  if (url.hostname.toLowerCase() !== NTPC_PLAYER_HOSTNAME) {
    return undefined;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return undefined;
  }

  const cameraId = pathname.match(/^\/ATIS\/ShowFrame4CCTV\/([A-Za-z0-9_-]+)\/?$/i)?.[1];
  if (!cameraId || cameraId.toLowerCase() !== sourceCameraId.toLowerCase() || !isSafeNtpcCameraId(cameraId)) {
    return undefined;
  }

  return cameraId;
}

function readNtpcStreamBase(payload: unknown, expectedCameraId: string): string {
  if (!isRecord(payload) || !isRecord(payload.data)) {
    throw new UpstreamError("New Taipei camera resolver returned an invalid response.");
  }

  const deviceId = payload.data.deviceId;
  if (typeof deviceId === "string" && deviceId.toLowerCase() !== expectedCameraId.toLowerCase()) {
    throw new UpstreamError("New Taipei camera resolver returned a mismatched camera ID.");
  }

  const value = payload.data.url;
  if (typeof value !== "string" || !value.trim()) {
    throw new UpstreamError("New Taipei camera resolver did not return a stream URL.");
  }

  return value.trim();
}

function buildNtpcHlsUrl(streamBase: string, cameraId: string): URL {
  const url = toHttpUrl(streamBase, "New Taipei camera resolver returned an invalid stream URL.");
  const expectedPath = `/flv/${cameraId}`.toLowerCase();

  if (
    url.protocol !== "https:" ||
    url.port ||
    !NTPC_STREAM_HOSTNAME_PATTERN.test(url.hostname) ||
    url.pathname.replace(/\/$/, "").toLowerCase() !== expectedPath ||
    url.search ||
    url.hash
  ) {
    throw new UpstreamError("New Taipei camera resolver returned an untrusted stream URL.");
  }

  url.pathname = `/hls/${cameraId}/live.m3u8`;
  return url;
}

function isAllowedNtpcStreamTarget(cameraId: string, targetUrl: URL): boolean {
  const expectedPrefix = `/hls/${cameraId}/`.toLowerCase();
  return (
    targetUrl.protocol === "https:" &&
    !targetUrl.port &&
    NTPC_STREAM_HOSTNAME_PATTERN.test(targetUrl.hostname) &&
    targetUrl.pathname.toLowerCase().startsWith(expectedPrefix)
  );
}

function isSafeNtpcCameraId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function copyStreamHeaders(headers: Headers): Headers {
  const responseHeaders = new Headers();

  for (const header of STREAM_RESPONSE_HEADERS) {
    const value = headers.get(header);
    if (value) {
      responseHeaders.set(header, value);
    }
  }

  return responseHeaders;
}

function rewriteHlsPlaylist(playlist: string, playlistUrl: URL, requestUrl: string): string {
  return playlist
    .split(/\r?\n/)
    .map((line) => rewriteHlsPlaylistLine(line, playlistUrl, requestUrl))
    .join("\n");
}

function rewriteHlsPlaylistLine(line: string, playlistUrl: URL, requestUrl: string): string {
  const trimmed = line.trim();
  if (!trimmed) {
    return line;
  }

  if (trimmed.startsWith("#")) {
    return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => {
      return `URI="${buildProxiedStreamUrl(uri, playlistUrl, requestUrl)}"`;
    });
  }

  return buildProxiedStreamUrl(trimmed, playlistUrl, requestUrl);
}

function buildProxiedStreamUrl(value: string, baseUrl: URL, requestUrl: string): string {
  if (value.startsWith("data:")) {
    return value;
  }

  const absoluteUrl = new URL(value, baseUrl);
  const proxiedUrl = new URL(requestUrl, "http://localhost");
  proxiedUrl.search = "";
  proxiedUrl.searchParams.set("url", absoluteUrl.toString());
  return `${proxiedUrl.pathname}${proxiedUrl.search}`;
}

function isHlsPlaylist(targetUrl: URL, contentType: string): boolean {
  const lowerPath = targetUrl.pathname.toLowerCase();
  const lowerContentType = contentType.toLowerCase();

  return (
    lowerPath.endsWith(".m3u8") ||
    lowerContentType.includes("mpegurl") ||
    lowerContentType.includes("vnd.apple.mpegurl")
  );
}

function fallbackContentType(camera: Camera, targetUrl: URL): string {
  const lowerPath = targetUrl.pathname.toLowerCase();
  if (camera.streamType === "hls" || lowerPath.endsWith(".m3u8")) {
    return "application/vnd.apple.mpegurl";
  }
  if (camera.streamType === "snapshot" || /\.(jpe?g|png|webp)$/.test(lowerPath)) {
    return lowerPath.endsWith(".png") ? "image/png" : lowerPath.endsWith(".webp") ? "image/webp" : "image/jpeg";
  }
  if (camera.streamType === "mjpeg") {
    return "multipart/x-mixed-replace";
  }
  return "application/octet-stream";
}

function toHttpUrl(value: string, errorMessage: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UpstreamError(errorMessage, 400);
  }

  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
    throw new UpstreamError(errorMessage, 400);
  }

  return url;
}

function isAllowedStreamTarget(originalUrl: URL, targetUrl: URL): boolean {
  return originalUrl.hostname.toLowerCase() === targetUrl.hostname.toLowerCase();
}
