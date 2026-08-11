export const RADAR_OVERLAY_SUPPRESSION_MAX_MS = 5_000;

export function radarImageEndpointUrl(apiBaseUrl: string, dateTime: string): string {
  const normalizedBaseUrl = apiBaseUrl.replace(/\/$/, "");
  const searchParams = new URLSearchParams({ version: dateTime });
  return `${normalizedBaseUrl}/radar-image?${searchParams.toString()}`;
}
