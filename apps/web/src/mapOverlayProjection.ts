export interface OverlayProjection<TPosition, TPoint> {
  fromLatLngToDivPixel(position: TPosition): TPoint | null;
}

export function isMapOverlayProjectionReady(
  projection: unknown
): projection is google.maps.MapCanvasProjection {
  if (!projection || typeof projection !== "object") return false;
  const candidate = projection as Partial<google.maps.MapCanvasProjection>;
  return (
    typeof candidate.fromLatLngToDivPixel === "function" &&
    typeof candidate.fromDivPixelToLatLng === "function"
  );
}

export function projectOverlayPosition<TPosition, TPoint>(
  projection: OverlayProjection<TPosition, TPoint> | undefined,
  position: TPosition
): TPoint | undefined {
  if (!projection || typeof projection.fromLatLngToDivPixel !== "function") return undefined;
  return projection.fromLatLngToDivPixel(position) ?? undefined;
}
