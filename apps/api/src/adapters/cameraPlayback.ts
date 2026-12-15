import type { Camera, CameraPlayback, CameraPlaybackKind } from "../types.js";

const PLAYBACK_PROBE_TIMEOUT_MS = 8000;
const PLAYBACK_PROBE_ACCEPT =
  "text/html,application/xhtml+xml,application/vnd.apple.mpegurl,application/x-mpegURL,video/*,image/*,*/*;q=0.8";

export async function inspectCameraPlayback(
  camera: Camera,
  fetcher: typeof fetch = fetch
): Promise<CameraPlayback> {
  const catalogPlayback = playbackFromCatalog(camera);
  if (catalogPlayback) {
    return catalogPlayback;
  }

  const targetUrl = toPublicCameraUrl(camera.streamUrl);
  if (!targetUrl) {
    return unresolvedPlayback();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PLAYBACK_PROBE_TIMEOUT_MS);
  let response: Response | undefined;

  try {
    response = await fetcher(targetUrl, {
      headers: {
        accept: PLAYBACK_PROBE_ACCEPT,
        "user-agent": "Mozilla/5.0 (compatible; TaiwanLiveCamera/1.0; +https://taiwan-live-cam.local)"
      },
      redirect: "follow",
      signal: controller.signal
    });

    const contentType = response.headers.get("content-type")?.trim() || "";
    if (!response.ok) {
      return {
        kind: "unknown",
        contentType,
        resolvedBy: "probe",
        reachable: false
      };
    }

    return {
      kind: detectPlaybackKind(contentType, response.url || targetUrl.toString()),
      contentType,
      resolvedBy: "probe",
      reachable: true
    };
  } catch {
    return unresolvedPlayback();
  } finally {
    clearTimeout(timeout);
    if (response?.body) {
      void response.body.cancel().catch(() => undefined);
    }
  }
}

export function detectPlaybackKind(contentType: string, sourceUrl: string): CameraPlaybackKind {
  const normalizedContentType = contentType.toLowerCase().split(";", 1)[0].trim();

  if (normalizedContentType.includes("mpegurl")) return "hls";
  if (normalizedContentType === "multipart/x-mixed-replace") return "mjpeg";
  if (normalizedContentType.startsWith("image/")) return "snapshot";
  if (normalizedContentType.startsWith("video/")) return "video";
  if (normalizedContentType === "text/html" || normalizedContentType === "application/xhtml+xml") {
    return "webpage";
  }

  let pathname = "";
  try {
    pathname = new URL(sourceUrl).pathname.toLowerCase();
  } catch {
    return "unknown";
  }

  if (pathname.endsWith(".m3u8")) return "hls";
  if (/\.(?:jpe?g|png|webp)$/.test(pathname)) return "snapshot";
  if (/\.(?:mp4|webm|ogv)$/.test(pathname)) return "video";
  if (/\.(?:html?|aspx?)$/.test(pathname)) return "webpage";
  return "unknown";
}

export function isPublicCameraUrl(value: string): boolean {
  return Boolean(toPublicCameraUrl(value));
}

function playbackFromCatalog(camera: Camera): CameraPlayback | undefined {
  if (camera.streamType === "unknown") {
    return undefined;
  }

  return {
    kind: camera.streamType,
    contentType: catalogContentType(camera.streamType),
    resolvedBy: "catalog",
    reachable: true
  };
}

function catalogContentType(kind: Exclude<CameraPlaybackKind, "unknown" | "video">): string {
  if (kind === "hls") return "application/vnd.apple.mpegurl";
  if (kind === "mjpeg") return "multipart/x-mixed-replace";
  if (kind === "snapshot") return "image/*";
  return "text/html";
}

function unresolvedPlayback(): CameraPlayback {
  return {
    kind: "unknown",
    contentType: "",
    resolvedBy: "probe",
    reachable: false
  };
}

function toPublicCameraUrl(value: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    isPrivateHostname(url.hostname)
  ) {
    return undefined;
  }

  return url;
}

function isPrivateHostname(value: string): boolean {
  const hostname = value.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    return true;
  }

  if (hostname.includes(":")) {
    return (
      hostname === "::" ||
      hostname === "::1" ||
      hostname.startsWith("fc") ||
      hostname.startsWith("fd") ||
      /^fe[89ab]/.test(hostname) ||
      hostname.startsWith("::ffff:127.") ||
      hostname.startsWith("::ffff:10.") ||
      hostname.startsWith("::ffff:192.168.")
    );
  }

  const parts = hostname.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part))) {
    return false;
  }

  const octets = parts.map(Number);
  if (octets.some((part) => part < 0 || part > 255)) return true;
  const [a, b] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}
