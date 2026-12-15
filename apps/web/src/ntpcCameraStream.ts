import type { Camera } from "./types";

const NTPC_PLAYER_HOSTNAME = "atis.ntpc.gov.tw";
const NTPC_STREAM_API_BASE_URL = "https://apiatis.ntpc.gov.tw/atis-api/device/queryCCTVURL/";
const NTPC_STREAM_HOSTNAME_PATTERN = /^cctvatis[1-9]\.ntpc\.gov\.tw$/i;
const NTPC_STREAM_RESOLVE_TIMEOUT_MS = 4000;

export function getNtpcCameraId(camera: Pick<Camera, "sourceCameraId" | "streamUrl">): string | undefined {
  let url: URL;
  try {
    url = new URL(camera.streamUrl);
  } catch {
    return undefined;
  }

  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== NTPC_PLAYER_HOSTNAME) {
    return undefined;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return undefined;
  }

  const cameraId = pathname.match(/^\/ATIS\/ShowFrame4CCTV\/([A-Za-z0-9_-]+)\/?$/i)?.[1];
  if (!cameraId || cameraId.toLowerCase() !== camera.sourceCameraId.toLowerCase()) {
    return undefined;
  }

  return isSafeCameraId(cameraId) ? cameraId : undefined;
}

export async function resolveNtpcCameraHlsUrl(
  camera: Pick<Camera, "sourceCameraId" | "streamUrl">,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<string> {
  const cameraId = getNtpcCameraId(camera);
  if (!cameraId) {
    throw new Error("這不是可解析的新北市攝影機來源。");
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = globalThis.setTimeout(abort, NTPC_STREAM_RESOLVE_TIMEOUT_MS);

  try {
    const response = await fetcher(`${NTPC_STREAM_API_BASE_URL}${encodeURIComponent(cameraId)}`, {
      headers: { accept: "application/json" },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`新北市攝影機來源回應 ${response.status}。`);
    }

    const payload = (await response.json()) as unknown;
    return buildTrustedHlsUrl(payload, cameraId);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("新北市攝影機來源回應逾時。");
    }
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
    globalThis.clearTimeout(timeout);
  }
}

function buildTrustedHlsUrl(payload: unknown, cameraId: string): string {
  if (!isRecord(payload) || !isRecord(payload.data)) {
    throw new Error("新北市攝影機來源格式錯誤。");
  }

  const deviceId = payload.data.deviceId;
  if (typeof deviceId === "string" && deviceId.toLowerCase() !== cameraId.toLowerCase()) {
    throw new Error("新北市攝影機來源編號不符。");
  }

  const value = payload.data.url;
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("新北市攝影機來源未提供串流網址。");
  }

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("新北市攝影機串流網址格式錯誤。");
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !NTPC_STREAM_HOSTNAME_PATTERN.test(url.hostname) ||
    url.pathname.replace(/\/$/, "").toLowerCase() !== `/flv/${cameraId}`.toLowerCase() ||
    url.search ||
    url.hash
  ) {
    throw new Error("新北市攝影機回傳了不受信任的串流網址。");
  }

  url.pathname = `/hls/${cameraId}/live.m3u8`;
  return url.toString();
}

function isSafeCameraId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
