import { distanceMeters } from "./navigationEngine";
import type { Camera, RouteCoordinate } from "./types";

function normalizeCameraText(value: string) {
  return value.toLowerCase().replaceAll("台", "臺").trim();
}

// Build the index only when the user starts searching, then reuse it for each keystroke.
export function createCameraSearch(cameras: Camera[]) {
  let labels: string[] | undefined;
  return (query: string) => {
    const keyword = normalizeCameraText(query);
    if (!keyword) return cameras;

    const index = labels ??= cameras.map((camera) =>
      normalizeCameraText([camera.title, camera.county, camera.town, camera.roadName, camera.source].join(" "))
    );
    return cameras.filter((_, i) => index[i].includes(keyword));
  };
}

export function nearestCameras(cameras: Camera[], origin: RouteCoordinate) {
  return cameras
    .map((camera) => ({ camera, distance: distanceMeters(origin, camera) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 160)
    .map(({ camera }) => camera);
}
