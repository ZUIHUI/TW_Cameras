type StorageWriter = Pick<Storage, "removeItem" | "setItem">;
type StorageSource = StorageWriter | (() => StorageWriter | undefined) | undefined;

export interface MediaQueryListLike {
  matches: boolean;
  addEventListener?: (type: "change", listener: (event: MediaQueryListEvent) => void) => void;
  removeEventListener?: (type: "change", listener: (event: MediaQueryListEvent) => void) => void;
  addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
}

export interface GeolocationWatcher {
  watchPosition(
    successCallback: PositionCallback,
    errorCallback?: PositionErrorCallback | null,
    options?: PositionOptions
  ): number;
}

export function safeStorageSet(
  storage: StorageSource,
  key: string,
  value: string
): boolean {
  try {
    const target = typeof storage === "function" ? storage() : storage;
    if (!target) return false;
    target.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeStorageRemove(storage: StorageSource, key: string): boolean {
  try {
    const target = typeof storage === "function" ? storage() : storage;
    if (!target) return false;
    target.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function safeMatchMedia(
  matchMedia: ((query: string) => MediaQueryListLike) | undefined,
  query: string
): MediaQueryListLike | undefined {
  try {
    return matchMedia?.(query);
  } catch {
    return undefined;
  }
}

export function subscribeMediaQuery(
  query: MediaQueryListLike,
  listener: (event: MediaQueryListEvent) => void
): () => void {
  if (typeof query.addEventListener === "function") {
    try {
      query.addEventListener("change", listener);
      return () => {
        try {
          query.removeEventListener?.("change", listener);
        } catch {
          // A browser teardown must never take down the React tree.
        }
      };
    } catch {
      // Older Safari exposes addEventListener but only supports addListener here.
    }
  }

  if (typeof query.addListener === "function") {
    try {
      query.addListener(listener);
      return () => {
        try {
          query.removeListener?.(listener);
        } catch {
          // A browser teardown must never take down the React tree.
        }
      };
    } catch {
      return () => undefined;
    }
  }

  return () => undefined;
}

export function safeWatchPosition(
  geolocation: GeolocationWatcher,
  successCallback: PositionCallback,
  errorCallback: PositionErrorCallback,
  options: PositionOptions
): number | undefined {
  try {
    return geolocation.watchPosition(successCallback, errorCallback, options);
  } catch {
    return undefined;
  }
}
