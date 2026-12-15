import type {
  Camera,
  CameraCatalogResponse,
  CameraPlaybackResponse,
  EnvironmentSummary,
  GoogleRestaurantItem,
  NearbyTourismResponse,
  PlacePrediction,
  RadarOverlayResponse,
  RainfallResponse,
  RouteRequest,
  RouteResponse,
  SearchPlace
} from "./types";

const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || "/api";
const API_TIMEOUT_MS = 12000;
const API_RETRY_DELAY_MS = 500;

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const maxAttempts = shouldRetry(init) ? 2 : 1;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fetchJsonOnce<T>(path, init);
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts) break;
      await delay(API_RETRY_DELAY_MS);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function fetchJsonOnce<T>(path: string, init?: RequestInit, timeoutMs = path === "/routes" ? 20000 : API_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (init?.signal?.aborted) abort();
  init?.signal?.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, timeoutMs);

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        accept: "application/json",
        ...(init?.headers || {})
      }
    });

    if (!response.ok) {
      const body = await response.json().catch(() => undefined);
      const message = typeof body?.message === "string" ? body.message : `API request failed: ${response.status}`;
      throw new Error(message);
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("來源回應逾時，請稍後再試。");
    }
    throw error;
  } finally {
    init?.signal?.removeEventListener("abort", abort);
    window.clearTimeout(timeout);
  }
}

function shouldRetry(init?: RequestInit) {
  const method = init?.method?.toUpperCase() || "GET";
  return method === "GET";
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function getCameras(): Promise<CameraCatalogResponse> {
  return fetchJson<CameraCatalogResponse>("/cameras");
}

export function getCameraStreamUrl(camera: Pick<Camera, "id">): string {
  return `${API_BASE_URL}/cameras/${encodeURIComponent(camera.id)}/stream`;
}

export function getCameraPlayback(camera: Pick<Camera, "id">, signal?: AbortSignal): Promise<CameraPlaybackResponse> {
  // A format hint should never delay the fallback player through normal API retries.
  return fetchJsonOnce<CameraPlaybackResponse>(`/cameras/${encodeURIComponent(camera.id)}/playback`, { signal }, 2000);
}

export function getEnvironment(county: string): Promise<EnvironmentSummary> {
  return fetchJson<EnvironmentSummary>(`/environment?county=${encodeURIComponent(county)}`);
}

export function getEnvironmentByCoordinate(lat: number, lon: number): Promise<EnvironmentSummary> {
  const searchParams = new URLSearchParams({
    lat: String(lat),
    lon: String(lon)
  });
  return fetchJson<EnvironmentSummary>(`/environment?${searchParams.toString()}`);
}

export function getRadarOverlay(): Promise<RadarOverlayResponse> {
  return fetchJson<RadarOverlayResponse>("/radar");
}

export function getRainfallNearby(lat: number, lon: number, radius = 15000, limit = 8): Promise<RainfallResponse> {
  const searchParams = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    radius: String(radius),
    limit: String(limit)
  });
  return fetchJson<RainfallResponse>(`/rainfall?${searchParams.toString()}`);
}

export function getNearbyTourism(lat: number, lon: number, radius = 3000): Promise<NearbyTourismResponse> {
  const searchParams = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    radius: String(radius)
  });
  return fetchJson<NearbyTourismResponse>(`/nearby-tourism?${searchParams.toString()}`);
}

export function getGoogleNearbyRestaurants(
  lat: number,
  lon: number,
  radius = 3000
): Promise<GoogleRestaurantItem[]> {
  const searchParams = new URLSearchParams({
    kind: "nearby-restaurants",
    lat: String(lat),
    lon: String(lon),
    radius: String(radius)
  });
  return fetchJson<GoogleRestaurantItem[]>(`/google-places?${searchParams.toString()}`);
}

export function getPlacePredictions(input: string): Promise<PlacePrediction[]> {
  const searchParams = new URLSearchParams({
    kind: "autocomplete",
    input
  });
  return fetchJson<PlacePrediction[]>(`/google-places?${searchParams.toString()}`);
}

export function getPlaceDetails(placeId: string): Promise<SearchPlace> {
  const searchParams = new URLSearchParams({
    kind: "details",
    placeId
  });
  return fetchJson<SearchPlace>(`/google-places?${searchParams.toString()}`);
}

export function getRoutes(request: RouteRequest): Promise<RouteResponse> {
  return fetchJson<RouteResponse>("/routes", {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify(request)
  });
}
