import type Hls from "hls.js";
import type { ErrorData } from "hls.js";
import { AlertCircle, ExternalLink, Heart, ShieldCheck, Video, X } from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { getCameraStreamUrl } from "../api";
import { getNtpcCameraId, resolveNtpcCameraHlsUrl } from "../ntpcCameraStream";
import { streamPlaybackSequence, type StreamPlaybackPhase } from "../streamPlayback";
import type { Camera, EnvironmentSummary } from "../types";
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
  const streamUrl = getCameraStreamUrl(camera);

  if (getNtpcCameraId(camera)) {
    return (
      <div className="stream-preview">
        <div className="stream-frame">
          <NtpcHlsPlayer camera={camera} />
        </div>
        <SourceLink camera={camera} />
      </div>
    );
  }

  if (camera.streamType === "snapshot") {
    return (
      <div className="stream-preview">
        <div className="stream-frame">
          <img alt={`${camera.title} 即時影像`} src={streamUrl} />
        </div>
        <SourceLink camera={camera} />
      </div>
    );
  }

  if (camera.streamType === "mjpeg" || camera.streamType === "unknown") {
    return (
      <div className="stream-preview">
        <div className="stream-frame">
          <AdaptiveStreamPlayer camera={camera} proxyUrl={streamUrl} />
        </div>
        <SourceLink camera={camera} />
      </div>
    );
  }

  if (camera.streamType === "webpage") {
    return (
      <div className="stream-preview">
        <div className="stream-frame webpage">
          <WebpageStreamPlayer title={camera.title} url={camera.streamUrl} />
        </div>
        <SourceLink camera={camera} />
      </div>
    );
  }

  return (
    <div className="stream-preview">
      <div className="stream-frame">
        <HlsPlayer title={camera.title} url={streamUrl} />
      </div>
      <SourceLink camera={camera} />
    </div>
  );
}

function NtpcHlsPlayer({ camera }: { camera: Camera }) {
  const [streamUrl, setStreamUrl] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    setStreamUrl("");
    setErrorMessage("");

    void resolveNtpcCameraHlsUrl(camera)
      .then((url) => {
        if (!cancelled) setStreamUrl(url);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : "新北市攝影機來源暫時無法連線。");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [camera.sourceCameraId, camera.streamUrl]);

  if (streamUrl) {
    return <HlsPlayer title={camera.title} url={streamUrl} />;
  }

  return (
    <div className="stream-fallback visible">
      <Video size={28} />
      <span>{errorMessage || "即時影像連線中..."}</span>
    </div>
  );
}

function AdaptiveStreamPlayer({ camera, proxyUrl }: { camera: Camera; proxyUrl: string }) {
  const phases = streamPlaybackSequence(camera.streamType);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const phase = phases[Math.min(phaseIndex, phases.length - 1)];

  useEffect(() => {
    setPhaseIndex(0);
  }, [camera.id, proxyUrl]);

  const tryNextPhase = useCallback(() => {
    setPhaseIndex((current) => Math.min(current + 1, phases.length - 1));
  }, [phases.length]);

  return renderAdaptiveStreamPhase(phase, camera, proxyUrl, tryNextPhase);
}

function renderAdaptiveStreamPhase(
  phase: StreamPlaybackPhase,
  camera: Camera,
  proxyUrl: string,
  onFailure: () => void
) {
  if (phase === "image") {
    return <img alt={`${camera.title} 即時影像`} onError={onFailure} src={proxyUrl} />;
  }

  if (phase === "video") {
    return (
      <video
        aria-label={`${camera.title} 即時影像`}
        autoPlay
        controls
        muted
        onError={onFailure}
        playsInline
        preload="metadata"
        src={proxyUrl}
      />
    );
  }

  if (phase === "hls") {
    return <HlsPlayer title={camera.title} url={proxyUrl} onFailure={onFailure} />;
  }

  return <WebpageStreamPlayer title={camera.title} url={camera.streamUrl} />;
}

function HlsPlayer({ title, url, onFailure }: { title: string; url: string; onFailure?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let hls: Hls | undefined;

    function reportFailure(message: string) {
      if (cancelled) return;
      if (onFailure) {
        onFailure();
        return;
      }
      setErrorMessage(message);
    }

    setErrorMessage("");
    video.removeAttribute("src");
    video.load();

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      const handleNativeError = () => {
        reportFailure("即時影像暫時無法播放，請稍後再試或開啟來源檢視。");
      };
      video.addEventListener("error", handleNativeError);
      video.src = url;
      video.load();
      return () => {
        cancelled = true;
        video.removeEventListener("error", handleNativeError);
        video.removeAttribute("src");
        video.load();
      };
    }

    void import("hls.js/light")
      .then(({ default: Hls }) => {
        if (cancelled || !videoRef.current) return;

        if (!Hls.isSupported()) {
          reportFailure("此瀏覽器不支援 HLS 播放，請開啟來源檢視。");
          return;
        }

        const nextHls = new Hls({
          enableWorker: true,
          lowLatencyMode: false
        });
        hls = nextHls;

        nextHls.on(Hls.Events.ERROR, (_event, data: ErrorData) => {
          if (!data.fatal) return;

          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            nextHls.recoverMediaError();
            return;
          }

          nextHls.destroy();
          hls = undefined;
          reportFailure("即時影像暫時無法播放，請稍後再試或開啟來源檢視。");
        });

        nextHls.loadSource(url);
        nextHls.attachMedia(videoRef.current);
      })
      .catch(() => {
        reportFailure("播放器載入失敗，請重新整理或開啟來源檢視。");
      });

    return () => {
      cancelled = true;
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [onFailure, url]);

  return (
    <>
      <video
        ref={videoRef}
        aria-label={`${title} 即時影像`}
        autoPlay
        controls
        muted
        playsInline
        preload="metadata"
      />
      {errorMessage && (
        <div className="stream-fallback visible">
          <Video size={28} />
          <span>{errorMessage}</span>
        </div>
      )}
    </>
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
