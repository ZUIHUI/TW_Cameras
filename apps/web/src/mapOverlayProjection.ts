export interface OverlayProjection<TPosition, TPoint> {
  fromLatLngToDivPixel(position: TPosition): TPoint | null;
}

export function projectOverlayPosition<TPosition, TPoint>(
  projection: OverlayProjection<TPosition, TPoint> | undefined,
  position: TPosition
): TPoint | undefined {
  return projection?.fromLatLngToDivPixel(position) ?? undefined;
}
