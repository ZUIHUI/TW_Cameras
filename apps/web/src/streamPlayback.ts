import type { StreamType } from "./types";

export type StreamPlaybackPhase = "image" | "video" | "hls" | "webpage";

export function streamPlaybackSequence(streamType: StreamType): StreamPlaybackPhase[] {
  if (streamType === "unknown") {
    return ["image", "video", "hls", "webpage"];
  }

  if (streamType === "mjpeg") {
    return ["image", "webpage"];
  }

  return [];
}
