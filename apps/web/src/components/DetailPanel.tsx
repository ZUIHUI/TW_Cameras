import type Hls from "hls.js";
import type { ErrorData } from "hls.js";
import { AlertCircle, ExternalLink, Heart, ShieldCheck, Video, X } from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { getCameraPlayback, getCameraStreamUrl } from "../api";
import { getNtpcCameraId, resolveNtpcCameraHlsUrl } from "../ntpcCameraStream";
import {
  applyPlaybackHint,
  firstFrameTimeout,
  initialPlaybackKind,
  playbackKindForPhase,
  startPlayback,
  type StreamPlaybackPhase
} from "../streamPlayback";
import type { Camera, CameraPlaybackKind, EnvironmentSummary } from "../types";
import { WebpageStreamPlayer } from "./WebpageStreamPlayer";

interface DetailPanelProps {
  camera?: Camera;
  environment?: EnvironmentSummary;
  environmentError: string;
  favoriteCategoryLabel?: string;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: () => void;
}

export function DetailPanel({
  camera,
  environment,
  environmentError,
  favoriteCategoryLabel,
  isFavorite,
  onClose,
  onToggleFavorite
}: DetailPanelProps) {
  if (!camera) return null;

  return (
    <section className="detail-panel" aria-label="詳情">
      <div className="detail-header">
        <div>
          <span className={`badge ${camera.category}`}>{categoryLabel(camera.category)}</span>
          <h2>{camera.title}</h2>
          <p>
            {camera.source}
          </p>
          {isFavorite && favoriteCategoryLabel && (
            <span className="detail-favorite-category">收藏：{favoriteCategoryLabel}</span>
          )}
        </div>
        <div className="detail-actions">
          <button
            aria-label={isFavorite ? "管理收藏分類" : "加入收藏"}
            className="icon-button"
            type="button"
            onClick={onToggleFavorite}
            title={isFavorite ? "管理收藏分類" : "加入收藏"}
          >
            <Heart size={19} fill={isFavorite ? "currentColor" : "none"} />
          </button>
          <button className="icon-button" type="button" onClick={onClose} title="關閉詳情">
            <X size={19} />
          </button>
        </div>
      </div>

      <StreamPreview camera={camera} />

      <div className="fact-grid">
        <div>
          <span>座標</span>
          <strong>
            {camera.lat.toFixed(5)}, {camera.lon.toFixed(5)}
          </strong>
        </div>
        <div>
          <span>行政區</span>
          <strong>{formatCountyTown(camera)}</strong>
        </div>
        <div>
          <span>串流</span>
          <strong>{camera.streamType.toUpperCase()}</strong>
        </div>
        <div>
          <span>最後更新</span>
          <strong>{formatDate(camera.updatedAt)}</strong>
        </div>
        <div>
          <span>來源</span>
          <strong>{camera.attribution}</strong>
        </div>
      </div>

      <EnvironmentBlock environment={environment} error={environmentError} />

      <div className="detail-footer">
        <span>
          <ShieldCheck size={15} />
          不轉存、不錄製影像
        </span>
      </div>
    </section>
  );
}

function StreamPreview({ camera }: { camera: Camera }) {
  const key = JSON.stringify([camera.id, camera.streamUrl, camera.streamType]);
  return (
    <div className="stream-preview">
      <div className="stream-frame">
        {getNtpcCameraId(camera) ? (
          <NtpcHlsPlayer key={key} camera={camera} />
        ) : (
          <ResolvedStreamPlayer key={key} camera={camera} />
        )}
      </div>
      <SourceLink camera={camera} />
    </div>
  );
}

const confirmedKinds = new WeakMap<Camera, CameraPlaybackKind>();
const recentNtpcStreams = new WeakMap<Camera, { url: string; expires: number }>();

function ResolvedStreamPlayer({ camera }: { camera: Camera }) {
  const [plan, setPlan] = useState(() => startPlayback(confirmedKinds.get(camera) ?? initialPlaybackKind(camera)));
  const phase = plan.phases[0];

  // Let fast feeds start without a server round trip. Probe only while the format is unresolved.
  useEffect(() => {
    if (!plan.probing) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      let kind: CameraPlaybackKind = "unknown";
      try {
        const { playback } = await getCameraPlayback(camera, controller.signal);
        kind = playback.kind;
      } catch {
        // Keep the fallback sequence if the format hint is unavailable.
      }
      if (!controller.signal.aborted) setPlan((current) => applyPlaybackHint(current, kind));
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [camera, plan.probing]);

  const advance = useCallback(() => {
    confirmedKinds.delete(camera);
    setPlan((current) => current.phases[0] === phase ? { ...current, phases: current.phases.slice(1) } : current);
  }, [camera, phase]);

  if (!phase) return <StreamConnecting />;
  if (phase === "webpage") return <WebpageStreamPlayer title={camera.title} url={camera.streamUrl} />;

  return (
    <StreamAttempt
      key={phase}
      phase={phase}
      title={camera.title}
      url={phase.startsWith("proxy-") ? getCameraStreamUrl(camera) : camera.streamUrl}
      onReady={() => {
        const kind = playbackKindForPhase(phase);
        if (camera.streamType === "unknown") confirmedKinds.set(camera, kind);
        if (plan.probing) setPlan((current) => applyPlaybackHint(current, kind));
      }}
      onFailure={advance}
    />
  );
}

function StreamConnecting() {
  return (
    <div className="stream-fallback visible">
      <Video size={28} />
      <span>即時影像連線中...</span>
    </div>
  );
}

function NtpcHlsPlayer({ camera }: { camera: Camera }) {
  const [streamUrl, setStreamUrl] = useState(() => {
    const cached = recentNtpcStreams.get(camera);
    return cached && cached.expires > Date.now() ? cached.url : "";
  });
  const [proxy, setProxy] = useState(false);
  const [failed, setFailed] = useState(false);
  const tryProxy = useCallback(() => {
    recentNtpcStreams.delete(camera);
    if (proxy) setFailed(true);
    else setProxy(true);
  }, [camera, proxy]);

  useEffect(() => {
    if (streamUrl || proxy) return;
    const controller = new AbortController();
    if (!document.createElement("video").canPlayType("application/vnd.apple.mpegurl")) {
      void import("hls.js/light").catch(() => undefined);
    }
    void resolveNtpcCameraHlsUrl(camera, fetch, controller.signal)
      .then((url) => {
        if (!controller.signal.aborted) setStreamUrl(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) tryProxy();
      });
    return () => controller.abort();
  }, [camera, streamUrl, proxy, tryProxy]);

  if (failed) return <WebpageStreamPlayer title={camera.title} url={camera.streamUrl} />;
  if (!proxy && !streamUrl) return <StreamConnecting />;
  return (
    <StreamAttempt
      key={proxy ? "proxy" : "direct"}
      phase={proxy ? "proxy-hls" : "direct-hls"}
      title={camera.title}
      url={proxy ? getCameraStreamUrl(camera) : streamUrl}
      onReady={() => {
        if (!proxy) recentNtpcStreams.set(camera, { url: streamUrl, expires: Date.now() + 120000 });
      }}
      onFailure={tryProxy}
    />
  );
}

interface StreamAttemptProps {
  phase: Exclude<StreamPlaybackPhase, "webpage">;
  title: string;
  url: string;
  onReady: () => void;
  onFailure: () => void;
}

function StreamAttempt({ phase, title, url, onReady, onFailure }: StreamAttemptProps) {
  const ready = useRef(false);
  const image = useRef<HTMLImageElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const media = image.current ?? video.current;
    return () => {
      // Removing a media element alone can leave a stream downloading in the background.
      if (!media || media.isConnected) return;
      media.removeAttribute("src");
      if (media instanceof HTMLVideoElement) media.load();
    };
  }, []);

  function markReady() {
    if (ready.current) return;
    ready.current = true;
    window.clearTimeout(timer.current);
    onReady();
  }

  useEffect(() => {
    if (ready.current) return;
    timer.current = window.setTimeout(() => {
      // Some multipart MJPEG feeds display frames before the browser fires load.
      if (!ready.current && !image.current?.naturalWidth) onFailure();
    }, firstFrameTimeout(phase));
    return () => window.clearTimeout(timer.current);
  }, [phase, onFailure]);

  if (phase === "direct-image" || phase === "proxy-image") {
    return (
      <img
        ref={image}
        alt={`${title} 即時影像`}
        fetchPriority="high"
        onLoad={markReady}
        onError={onFailure}
        referrerPolicy="no-referrer"
        src={url}
      />
    );
  }
  if (phase === "direct-video" || phase === "proxy-video") {
    return (
      <video
        ref={video}
        aria-label={`${title} 即時影像`}
        autoPlay
        controls
        muted
        onLoadedData={markReady}
        onPlaying={markReady}
        onError={onFailure}
        playsInline
        preload="auto"
        src={url}
      />
    );
  }

  return <HlsPlayer title={title} url={url} onReady={markReady} onFailure={onFailure} />;
}

function HlsPlayer({ title, url, onReady, onFailure }: Omit<StreamAttemptProps, "phase">) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let recovered = false;
    let hls: Hls | undefined;

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.addEventListener("error", onFailure);
      video.src = url;
      video.load();
      return () => {
        cancelled = true;
        video.removeEventListener("error", onFailure);
        video.removeAttribute("src");
        video.load();
      };
    }

    void import("hls.js/light")
      .then(({ default: Hls }) => {
        if (cancelled || !videoRef.current) return;

        if (!Hls.isSupported()) {
          onFailure();
          return;
        }

        const nextHls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          startLevel: 0,
          startFragPrefetch: true
        });
        hls = nextHls;

        nextHls.on(Hls.Events.ERROR, (_event, data: ErrorData) => {
          if (cancelled || !data.fatal) return;
          if (!recovered && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            recovered = true;
            nextHls.recoverMediaError();
            return;
          }
          onFailure();
        });

        nextHls.loadSource(url);
        nextHls.attachMedia(videoRef.current);
      })
      .catch(() => {
        if (!cancelled) onFailure();
      });

    return () => {
      cancelled = true;
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [onFailure, url]);

  return (
    <video
      ref={videoRef}
      aria-label={`${title} 即時影像`}
      autoPlay
      controls
      muted
      onLoadedData={onReady}
      onPlaying={onReady}
      playsInline
      preload="auto"
    />
  );
}

function SourceLink({ camera }: { camera: Camera }) {
  return (
    <a className="stream-source-link" href={camera.sourcePageUrl || camera.streamUrl} rel="noreferrer" target="_blank">
      <ExternalLink size={16} />
      開啟來源
    </a>
  );
}

function formatCountyTown(camera: Camera) {
  return [camera.county, camera.town].filter(Boolean).join(" ") || "未標示縣市";
}

function EnvironmentBlock({ environment, error }: { environment?: EnvironmentSummary; error: string }) {
  if (error) {
    return (
      <div className="environment-block">
        <div className="status-message warning">
          <AlertCircle size={17} />
          <span>環境資訊暫時無法取得：{error}</span>
        </div>
      </div>
    );
  }

  if (!environment) {
    return (
      <div className="environment-block">
        <h3>附近環境</h3>
        <p className="muted">讀取天氣、AQI 與水位摘要中。</p>
      </div>
    );
  }

  return (
    <div className="environment-block">
      <h3>附近環境</h3>
      <div className="environment-grid">
        <div>
          <span>天氣</span>
          <strong>{environment.weather?.description || "無資料"}</strong>
          <small>{temperatureText(environment)}</small>
        </div>
        <div>
          <span>AQI</span>
          <strong>{environment.aqi?.averageAqi ?? "無資料"}</strong>
          <small>{environment.aqi?.status || `${environment.aqi?.stationCount ?? 0} 個測站`}</small>
        </div>
        <div>
          <span>水位</span>
          <strong>{environment.waterLevel?.stationCount ?? 0} 站</strong>
          <small>{environment.waterLevel?.latestRecordTime || "原始資料摘要"}</small>
        </div>
      </div>
      {environment.waterLevel?.note && <p className="muted">{environment.waterLevel.note}</p>}
    </div>
  );
}

function temperatureText(environment: EnvironmentSummary) {
  const weather = environment.weather;
  if (!weather) return "";
  const range =
    weather.minTemperature !== undefined && weather.maxTemperature !== undefined
      ? `${weather.minTemperature}-${weather.maxTemperature}°C`
      : "";
  const rain = weather.rainProbability !== undefined ? `降雨 ${weather.rainProbability}%` : "";
  return [range, rain].filter(Boolean).join(" · ");
}
function categoryLabel(category: Camera["category"]) {
  return {
    freeway: "國道",
    highway: "省道/公路",
    city: "市區",
    scenic: "風景區"
  }[category];
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-TW", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}
