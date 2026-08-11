export const CAMERA_MARKER_SUPPRESSION_MAX_MS = 1_500;

export function cameraMapRenderingMode(navigationActive: boolean): "raster" | "vector" {
  return navigationActive ? "vector" : "raster";
}

type CancelScheduledRecovery = () => void;
type ScheduleRecovery = (callback: () => void, delayMs: number) => CancelScheduledRecovery;

export interface InteractionVisibilityRecovery {
  dispose: (restoreVisibility?: boolean) => void;
  isSuppressed: () => boolean;
  restore: () => void;
  suppress: () => void;
}

const scheduleRecovery: ScheduleRecovery = (callback, delayMs) => {
  const timeout = globalThis.setTimeout(callback, delayMs);
  return () => globalThis.clearTimeout(timeout);
};

export function createInteractionVisibilityRecovery(
  setVisible: (visible: boolean) => void,
  {
    maxSuppressionMs = CAMERA_MARKER_SUPPRESSION_MAX_MS,
    schedule = scheduleRecovery
  }: {
    maxSuppressionMs?: number;
    schedule?: ScheduleRecovery;
  } = {}
): InteractionVisibilityRecovery {
  let suppressed = false;
  let cancelScheduledRecovery: CancelScheduledRecovery | undefined;

  const restore = () => {
    cancelScheduledRecovery?.();
    cancelScheduledRecovery = undefined;
    if (!suppressed) return;

    suppressed = false;
    setVisible(true);
  };

  const suppress = () => {
    if (!suppressed) {
      suppressed = true;
      setVisible(false);
    }

    cancelScheduledRecovery?.();
    cancelScheduledRecovery = schedule(restore, maxSuppressionMs);
  };

  return {
    dispose: (restoreVisibility = true) => {
      cancelScheduledRecovery?.();
      cancelScheduledRecovery = undefined;
      if (!suppressed) return;

      suppressed = false;
      if (restoreVisibility) {
        setVisible(true);
      }
    },
    isSuppressed: () => suppressed,
    restore,
    suppress
  };
}
