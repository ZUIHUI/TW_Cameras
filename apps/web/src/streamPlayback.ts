import type { Camera, CameraPlaybackKind } from "./types";

export type StreamPlaybackPhase =
  | "direct-image"
  | "proxy-image"
  | "direct-video"
  | "proxy-video"
  | "direct-hls"
  | "proxy-hls"
  | "webpage";

export function initialPlaybackKind(camera: Pick<Camera, "streamType" | "streamUrl">): CameraPlaybackKind | undefined {
  if (camera.streamType !== "unknown") return camera.streamType;
  const path = camera.streamUrl.split(/[?#]/, 1)[0];
  if (/\.m3u8$/i.test(path)) return "hls";
  if (/\.(mp4|webm|ogv)$/i.test(path)) return "video";
  if (/\.(jpe?g|png|webp)$/i.test(path)) return "snapshot";
  if (/\.mjpe?g$/i.test(path)) return "mjpeg";
}

export interface PlaybackPlan {
  probing: boolean;
  phases: StreamPlaybackPhase[];
}

export function startPlayback(kind?: CameraPlaybackKind): PlaybackPlan {
  if (kind) return { probing: false, phases: streamPlaybackSequence(kind) };
  return { probing: true, phases: ["direct-image", "direct-video"] };
}

// Keep an active attempt mounted and never repeat a direct request that already failed.
export function applyPlaybackHint(plan: PlaybackPlan, kind: CameraPlaybackKind): PlaybackPlan {
  if (!plan.probing) return plan;
  const phases = streamPlaybackSequence(kind);
  if (kind === "unknown") {
    return {
      probing: false,
      phases: [...plan.phases, ...phases.filter((phase) => phase !== "direct-image" && phase !== "direct-video")]
    };
  }
  const first = phases[0];
  const failed = (first === "direct-image" || first === "direct-video") && !plan.phases.includes(first);
  return { probing: false, phases: failed ? phases.slice(1) : phases };
}

export function playbackKindForPhase(phase: StreamPlaybackPhase): CameraPlaybackKind {
  if (phase.endsWith("-image")) return "mjpeg";
  if (phase.endsWith("-video")) return "video";
  if (phase.endsWith("-hls")) return "hls";
  return "webpage";
}

export function firstFrameTimeout(phase: Exclude<StreamPlaybackPhase, "webpage">) {
  switch (phase) {
    case "direct-image": return 3500;
    case "proxy-image": return 5000;
    case "direct-video": return 6000;
    case "direct-hls": return 8000;
    case "proxy-video": return 9000;
    case "proxy-hls": return 12000;
  }
}

export function streamPlaybackSequence(kind: CameraPlaybackKind): StreamPlaybackPhase[] {
  if (kind === "snapshot" || kind === "mjpeg") {
    return ["direct-image", "proxy-image", "webpage"];
  }

  if (kind === "video") {
    return ["direct-video", "proxy-video", "webpage"];
  }

  if (kind === "hls") {
    return ["direct-hls", "proxy-hls", "webpage"];
  }

  if (kind === "webpage") {
    return ["webpage"];
  }

  return [
    "direct-image",
    "proxy-image",
    "direct-video",
    "proxy-video",
    "direct-hls",
    "proxy-hls",
    "webpage"
  ];
}
