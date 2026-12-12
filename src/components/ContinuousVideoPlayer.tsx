"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  FastForward,
  Settings,
  Zap,
  Loader2,
  PictureInPicture2,
  RefreshCw,
  Download,
  Scissors,
} from "lucide-react";

export interface TwixtorLoopRange {
  startSec: number;
  endSec: number;
  active: boolean;
  speed: number;
}

interface ContinuousVideoPlayerProps {
  streamUrl: string;
  fallbackProxyUrl?: string;
  engine: "native-hls" | "native-mp4";
  bufferMode: "tampon" | "sans-tampon";
  posterUrl?: string;
  episodeKey: string;
  titleLabel: string;
  autoNext: boolean;
  initialTimeSec?: number;
  twixtorLoopRange?: TwixtorLoopRange | null;
  seekCommand?: { sec: number; nonce: number } | null;
  onTimeRecord?: (sec: number) => void;
  onDurationChange?: (durSec: number) => void;
  onEnded?: () => void;
  onFailoverRequest?: (lastTimeSec: number) => void;
  onOpenTwixtor?: (tab: "twixtor" | "full") => void;
}

interface QualityLevel {
  index: number; // -1 = Auto
  label: string;
  height: number;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const s = Math.floor(seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(
      2,
      "0"
    )}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function ContinuousVideoPlayer({
  streamUrl,
  fallbackProxyUrl,
  engine,
  bufferMode,
  posterUrl,
  episodeKey,
  titleLabel,
  autoNext,
  initialTimeSec = 0,
  twixtorLoopRange,
  seekCommand,
  onTimeRecord,
  onDurationChange,
  onEnded,
  onFailoverRequest,
  onOpenTwixtor,
}: ContinuousVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideControlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryAttemptsRef = useRef<number>(0);
  const triedProxyFallbackRef = useRef<boolean>(false);
  const fastStartUpgradedRef = useRef<boolean>(false);

  const [activeSourceUrl, setActiveSourceUrl] = useState<string>(streamUrl);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [bandwidthMbps, setBandwidthMbps] = useState<string | null>(null);

  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  const [qualities, setQualities] = useState<QualityLevel[]>([
    { index: -1, label: "Auto", height: 0 },
  ]);
  const [selectedQuality, setSelectedQuality] = useState<number>(-1);
  const [activeHeight, setActiveHeight] = useState<number>(0);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const storageTimeKey = `samascan_vtime_${episodeKey}`;
  const isContinuousTampon = bufferMode === "tampon";

  useEffect(() => {
    setActiveSourceUrl(streamUrl);
    triedProxyFallbackRef.current = false;
    fastStartUpgradedRef.current = false;
  }, [streamUrl]);

  // External seek command from Twixtor studio panel
  useEffect(() => {
    if (!seekCommand || !videoRef.current) return;
    const v = videoRef.current;
    const clamped = Math.max(
      0,
      Math.min(v.duration || Infinity, seekCommand.sec)
    );
    v.currentTime = clamped;
    setCurrentTime(clamped);
  }, [seekCommand]);

  // Sync Twixtor Slow-Mo playbackRate & loop entry
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (twixtorLoopRange?.active) {
      v.playbackRate = twixtorLoopRange.speed;
      setPlaybackRate(twixtorLoopRange.speed);
      if (
        v.currentTime < twixtorLoopRange.startSec ||
        v.currentTime >= twixtorLoopRange.endSec
      ) {
        v.currentTime = twixtorLoopRange.startSec;
      }
      if (v.paused) {
        v.play().catch(() => {});
      }
    } else if (playbackRate < 0.75) {
      v.playbackRate = 1;
      setPlaybackRate(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    twixtorLoopRange?.active,
    twixtorLoopRange?.speed,
    twixtorLoopRange?.startSec,
    twixtorLoopRange?.endSec,
  ]);

  const updateBufferedMetrics = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const dur = v.duration;
    if (Number.isFinite(dur) && dur > 0) {
      setDuration(dur);
      if (onDurationChange) onDurationChange(dur);
    }

    const ct = v.currentTime || 0;
    let maxEnd = 0;
    for (let i = 0; i < v.buffered.length; i++) {
      const start = v.buffered.start(i);
      const end = v.buffered.end(i);
      if (ct >= start - 2 && ct <= end + 2) {
        maxEnd = Math.max(maxEnd, end);
      } else if (end > maxEnd) {
        maxEnd = end;
      }
    }
    setBufferedEnd(maxEnd);

    if (hlsRef.current && Number.isFinite(hlsRef.current.bandwidthEstimate)) {
      const mbps = hlsRef.current.bandwidthEstimate / 1_000_000;
      if (mbps > 0.1) {
        setBandwidthMbps(mbps.toFixed(1));
      }
    }
  }, [onDurationChange]);

  // Initialize HLS or MP4 Player with Instant Fast-Start
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSourceUrl) return;

    setIsBuffering(true);
    recoveryAttemptsRef.current = 0;
    fastStartUpgradedRef.current = false;

    const fullSourceUrl =
      typeof window !== "undefined" && !activeSourceUrl.startsWith("http")
        ? `${window.location.origin}${activeSourceUrl}`
        : activeSourceUrl;

    let resumeAt = initialTimeSec;
    if (resumeAt <= 0 && typeof window !== "undefined") {
      const saved = parseFloat(
        window.localStorage.getItem(storageTimeKey) || "0"
      );
      if (Number.isFinite(saved) && saved > 5) {
        resumeAt = saved;
      }
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (engine === "native-hls" && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: false,
        lowLatencyMode: false,
        autoStartLoad: true,
        startPosition: resumeAt > 2 ? Math.floor(resumeAt) : -1,
        // Start with conservative bandwidth estimate so segment #1 loads in ~150ms, then auto-upgrades to 1080p!
        abrEwmaDefaultEstimate: 900_000,
        testBandwidth: false,
        maxBufferLength: isContinuousTampon ? 2700 : 15,
        maxMaxBufferLength: isContinuousTampon ? 3600 : 30,
        maxBufferSize: isContinuousTampon
          ? 600 * 1000 * 1000
          : 28 * 1000 * 1000,
        backBufferLength: isContinuousTampon ? 600 : 30,
        startFragPrefetch: true,
        fragLoadingMaxRetry: 6,
        fragLoadingRetryDelay: 500,
        manifestLoadingTimeOut: 6000,
        manifestLoadingMaxRetry: 3,
        levelLoadingMaxRetry: 4,
      });

      hlsRef.current = hls;
      hls.attachMedia(video);

      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        hls.loadSource(fullSourceUrl);
      });

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const levels: QualityLevel[] = [
          { index: -1, label: "Auto (Démarrage Rapide → HD)", height: 0 },
        ];
        let lowestIdx = 0;
        let lowestHeight = Infinity;

        data.levels.forEach((lvl, idx) => {
          const h = lvl.height || 0;
          if (h > 0 && h < lowestHeight) {
            lowestHeight = h;
            lowestIdx = idx;
          }
          const label =
            h >= 1080
              ? `${h}p Full HD`
              : h >= 720
              ? `${h}p HD`
              : h > 0
              ? `${h}p Rapide`
              : `Flux ${idx + 1}`;
          if (!levels.some((l) => l.height === h && h > 0)) {
            levels.push({ index: idx, label, height: h });
          }
        });

        levels.sort((a, b) => (a.index === -1 ? -1 : b.height - a.height));
        setQualities(levels);

        // Instant first-frame trick: load very first fragment at lightest level (~350KB = 140ms!),
        // then unlock Auto 1080p HD immediately after first fragment arrives!
        if (data.levels.length > 1) {
          hls.startLevel = lowestIdx;
        }

        video
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_ev, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) setActiveHeight(lvl.height);
      });

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        setIsBuffering(false);
        // Unlock full 1080p Auto ABR right after instant first frame is ready!
        if (!fastStartUpgradedRef.current && selectedQuality === -1) {
          fastStartUpgradedRef.current = true;
          hls.nextLevel = -1;
        }
        updateBufferedMetrics();
      });

      hls.on(Hls.Events.ERROR, (_ev, errData) => {
        if (!errData.fatal) return;

        // If direct CDN failed due to a strict browser blocker, seamlessly fall back to server proxy once!
        if (
          !triedProxyFallbackRef.current &&
          fallbackProxyUrl &&
          fallbackProxyUrl !== activeSourceUrl
        ) {
          triedProxyFallbackRef.current = true;
          hls.destroy();
          hlsRef.current = null;
          setActiveSourceUrl(fallbackProxyUrl);
          return;
        }

        if (recoveryAttemptsRef.current < 2) {
          recoveryAttemptsRef.current += 1;
          if (errData.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
            return;
          }
          if (errData.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
        }

        const lastSec = video.currentTime || 0;
        hls.destroy();
        hlsRef.current = null;
        if (onFailoverRequest) {
          onFailoverRequest(lastSec);
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    // Native HLS (Safari iOS/macOS) or Direct MP4
    video.preload = isContinuousTampon ? "auto" : "metadata";
    video.src = fullSourceUrl;
    video.load();

    const onLoadedMeta = () => {
      setIsBuffering(false);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setDuration(video.duration);
        if (onDurationChange) onDurationChange(video.duration);
      }
      if (resumeAt > 2 && resumeAt < (video.duration || Infinity) - 5) {
        video.currentTime = resumeAt;
      }
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    };

    const onNativeError = () => {
      if (
        !triedProxyFallbackRef.current &&
        fallbackProxyUrl &&
        fallbackProxyUrl !== activeSourceUrl
      ) {
        triedProxyFallbackRef.current = true;
        setActiveSourceUrl(fallbackProxyUrl);
        return;
      }
      if (onFailoverRequest) {
        onFailoverRequest(video.currentTime || 0);
      }
    };

    video.addEventListener("loadedmetadata", onLoadedMeta);
    video.addEventListener("error", onNativeError);

    return () => {
      video.removeEventListener("loadedmetadata", onLoadedMeta);
      video.removeEventListener("error", onNativeError);
      video.removeAttribute("src");
      video.load();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSourceUrl, engine, isContinuousTampon]);

  useEffect(() => {
    const interval = setInterval(() => {
      updateBufferedMetrics();
    }, 1000);
    return () => clearInterval(interval);
  }, [updateBufferedMetrics]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimer.current) {
      clearTimeout(hideControlsTimer.current);
    }
    hideControlsTimer.current = setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused && !settingsOpen) {
        setControlsVisible(false);
      }
    }, 3200);
  }, [settingsOpen]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (!isContinuousTampon && hlsRef.current) {
        hlsRef.current.resumeBuffering();
      }
      v.play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    } else {
      v.pause();
      setIsPlaying(false);
      if (!isContinuousTampon && hlsRef.current) {
        hlsRef.current.pauseBuffering();
      }
    }
    revealControls();
  }, [isContinuousTampon, revealControls]);

  const seekRelative = useCallback(
    (deltaSec: number) => {
      const v = videoRef.current;
      if (!v) return;
      const target = Math.max(
        0,
        Math.min(v.duration || Infinity, (v.currentTime || 0) + deltaSec)
      );
      v.currentTime = target;
      setCurrentTime(target);
      revealControls();
    },
    [revealControls]
  );

  const handleQualityChange = (lvlIndex: number) => {
    setSelectedQuality(lvlIndex);
    fastStartUpgradedRef.current = true;
    if (hlsRef.current) {
      hlsRef.current.currentLevel = lvlIndex;
    }
    setSettingsOpen(false);
  };

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    setSettingsOpen(false);
  };

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  }, []);

  const togglePiP = async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await v.requestPictureInPicture();
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekRelative(10);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekRelative(-10);
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seekRelative, toggleFullscreen, toggleMute, togglePlay]);

  const bufferedPct =
    duration > 0 ? Math.min(100, Math.round((bufferedEnd / duration) * 100)) : 0;
  const playPct =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const aheadSec = Math.max(0, Math.floor(bufferedEnd - currentTime));

  // Twixtor Range Overlay on Timeline
  const twixtorLeftPct =
    twixtorLoopRange && duration > 0
      ? Math.min(100, Math.max(0, (twixtorLoopRange.startSec / duration) * 100))
      : 0;
  const twixtorWidthPct =
    twixtorLoopRange && duration > 0
      ? Math.min(
          100 - twixtorLeftPct,
          Math.max(
            0.5,
            ((twixtorLoopRange.endSec - twixtorLoopRange.startSec) / duration) *
              100
          )
        )
      : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      className="group relative h-full w-full select-none bg-black overflow-hidden"
    >
      <video
        ref={videoRef}
        poster={posterUrl}
        playsInline
        preload={isContinuousTampon ? "auto" : "metadata"}
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
        onLoadedData={() => setIsBuffering(false)}
        onProgress={updateBufferedMetrics}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          const t = v.currentTime;

          // Active Twixtor A-B Loop enforcement
          if (
            twixtorLoopRange?.active &&
            twixtorLoopRange.endSec > twixtorLoopRange.startSec &&
            t >= twixtorLoopRange.endSec
          ) {
            v.currentTime = twixtorLoopRange.startSec;
            setCurrentTime(twixtorLoopRange.startSec);
            return;
          }

          setCurrentTime(t);
          if (onTimeRecord) onTimeRecord(t);
          if (t > 5 && typeof window !== "undefined") {
            window.localStorage.setItem(storageTimeKey, String(Math.floor(t)));
          }
          updateBufferedMetrics();
        }}
        onEnded={() => {
          if (twixtorLoopRange?.active && videoRef.current) {
            videoRef.current.currentTime = twixtorLoopRange.startSec;
            videoRef.current.play().catch(() => {});
            return;
          }
          if (typeof window !== "undefined") {
            window.localStorage.removeItem(storageTimeKey);
          }
          if (autoNext && onEnded) {
            onEnded();
          }
        }}
        className="h-full w-full object-contain cursor-pointer"
      />

      {/* TOP STATUS PILL */}
      <div
        className={`pointer-events-none absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 transition-opacity duration-300 ${
          controlsVisible || isBuffering || twixtorLoopRange?.active
            ? "opacity-100"
            : "opacity-0"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {isContinuousTampon ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-black/75 backdrop-blur-md px-3 py-1 text-[11px] font-mono font-bold text-emerald-300 shadow-lg">
              <Zap className="h-3.5 w-3.5 text-emerald-400 fill-emerald-400 animate-pulse" />
              <span>
                Tampon : {bufferedPct}%
                {aheadSec > 0 ? ` (+${formatClock(aheadSec)})` : ""}
              </span>
              {activeHeight > 0 && (
                <span className="rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] text-sky-200">
                  {activeHeight}p
                </span>
              )}
              {bandwidthMbps && (
                <span className="hidden sm:inline text-slate-400">
                  • {bandwidthMbps} Mb/s
                </span>
              )}
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/35 bg-black/75 backdrop-blur-md px-3 py-1 text-[11px] font-mono font-bold text-sky-300 shadow-lg">
              <span>Direct Sans Tampon</span>
              {activeHeight > 0 && (
                <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] text-white">
                  {activeHeight}p
                </span>
              )}
            </div>
          )}

          {twixtorLoopRange?.active && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/50 bg-fuchsia-950/85 backdrop-blur-md px-3 py-1 text-[11px] font-mono font-extrabold text-fuchsia-200 shadow-lg">
              <Scissors className="h-3 w-3 text-fuchsia-400" />
              TWIXTOR {twixtorLoopRange.speed}x •{" "}
              {formatClock(twixtorLoopRange.startSec)} →{" "}
              {formatClock(twixtorLoopRange.endSec)}
            </div>
          )}
        </div>

        <span className="hidden md:inline-block rounded-full bg-black/70 backdrop-blur-md border border-white/10 px-3 py-1 text-xs font-bold text-slate-200 truncate max-w-xs">
          {titleLabel}
        </span>
      </div>

      {/* CENTER BUFFERING SPINNER OR BIG PLAY BUTTON */}
      {isBuffering ? (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30">
          <Loader2 className="h-10 w-10 animate-spin text-sky-400" />
          <span className="rounded-lg bg-black/75 px-3 py-1 font-mono text-xs font-bold text-sky-200">
            Démarrage instantané du flux...
          </span>
        </div>
      ) : !isPlaying ? (
        <button
          type="button"
          onClick={togglePlay}
          className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-sky-500/95 hover:bg-sky-400 text-slate-950 shadow-[0_0_40px_rgba(14,165,233,0.6)] transition-transform hover:scale-105"
          aria-label="Lecture"
        >
          <Play className="h-7 w-7 fill-slate-950 ml-1" />
        </button>
      ) : null}

      {/* QUICK SKIP OPENING (+85s) */}
      {duration > 300 &&
        currentTime >= 5 &&
        currentTime <= 240 &&
        !twixtorLoopRange?.active && (
          <button
            type="button"
            onClick={() => seekRelative(85)}
            className={`absolute bottom-20 right-4 inline-flex items-center gap-1.5 rounded-xl border border-sky-400/50 bg-[#0b0e18]/90 hover:bg-sky-500 hover:text-slate-950 px-3.5 py-2 text-xs font-extrabold text-sky-200 shadow-xl backdrop-blur-md transition-all ${
              controlsVisible ? "opacity-100" : "opacity-80 hover:opacity-100"
            }`}
          >
            <FastForward className="h-3.5 w-3.5" />
            Passer l&apos;Opening (+1m25)
          </button>
        )}

      {/* BOTTOM CONTROLS OVERLAY */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 sm:px-4 pt-8 pb-3 space-y-2.5 transition-opacity duration-300 ${
          controlsVisible || !isPlaying
            ? "opacity-100"
            : "opacity-0 pointer-events-none"
        }`}
      >
        {/* TIMELINE WITH TWIXTOR HIGHLIGHT ZONE */}
        <div
          onClick={(e) => {
            if (!videoRef.current || duration <= 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(
              1,
              Math.max(0, (e.clientX - rect.left) / rect.width)
            );
            const nextSec = ratio * duration;
            videoRef.current.currentTime = nextSec;
            setCurrentTime(nextSec);
          }}
          className="relative h-2.5 hover:h-3.5 w-full cursor-pointer rounded-full bg-white/15 transition-all overflow-hidden"
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-emerald-400/45 transition-all duration-300"
            style={{ width: `${bufferedPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-500 to-cyan-300"
            style={{ width: `${playPct}%` }}
          />
          {twixtorWidthPct > 0 && (
            <div
              className="absolute inset-y-0 border-x-2 border-fuchsia-300 bg-fuchsia-500/55"
              style={{
                left: `${twixtorLeftPct}%`,
                width: `${twixtorWidthPct}%`,
              }}
              title="Zone d'extrait Twixtor sélectionnée"
            />
          )}
        </div>

        {/* CONTROLS ROW */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              className="rounded-lg p-1.5 text-white hover:bg-white/15 transition-colors"
              title="Lecture / Pause (Espace)"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-white" />
              ) : (
                <Play className="h-5 w-5 fill-white" />
              )}
            </button>

            <button
              type="button"
              onClick={() => seekRelative(-10)}
              className="rounded-lg p-1.5 text-slate-200 hover:bg-white/15 hover:text-white"
              title="Reculer de 10s (←)"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => seekRelative(10)}
              className="rounded-lg p-1.5 text-slate-200 hover:bg-white/15 hover:text-white"
              title="Avancer de 10s (→)"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-white/15"
                title="Muet (M)"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setVolume(val);
                  setIsMuted(val === 0);
                  if (videoRef.current) {
                    videoRef.current.volume = val;
                    videoRef.current.muted = val === 0;
                  }
                }}
                className="w-16 accent-sky-400 cursor-pointer"
              />
            </div>

            <span className="font-mono text-xs font-bold text-slate-200 pl-1">
              {formatClock(currentTime)}{" "}
              <span className="text-slate-400">/ {formatClock(duration)}</span>
            </span>
          </div>

          {/* Right Controls: Twixtor Clipper, Download, Quality, Fullscreen */}
          <div className="flex items-center gap-1.5 relative">
            {onOpenTwixtor && (
              <button
                type="button"
                onClick={() => onOpenTwixtor("twixtor")}
                className="inline-flex items-center gap-1 rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/25 hover:bg-fuchsia-500 hover:text-white px-2.5 py-1 text-[11px] font-extrabold text-fuchsia-200 transition-colors"
                title="Mode Twixtor : découper uniquement la partie voulue"
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>Twixtor</span>
              </button>
            )}

            {onOpenTwixtor && (
              <button
                type="button"
                onClick={() => onOpenTwixtor("full")}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 hover:bg-emerald-500 hover:text-slate-950 px-2.5 py-1 text-[11px] font-extrabold text-emerald-200 transition-colors"
                title="Tout télécharger ou choisir un extrait"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Télécharger</span>
              </button>
            )}

            {onFailoverRequest && (
              <button
                type="button"
                onClick={() => onFailoverRequest(currentTime)}
                className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] hover:border-sky-400 px-2 py-1 text-[11px] font-bold text-slate-200"
                title="Changer de lecteur original"
              >
                <RefreshCw className="h-3 w-3 text-sky-400" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] hover:bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white"
              title="Qualité & Vitesse (Twixtor)"
            >
              <Settings className="h-3.5 w-3.5 text-sky-400" />
              <span>
                {selectedQuality === -1
                  ? activeHeight
                    ? `Auto (${activeHeight}p)`
                    : "Auto"
                  : qualities.find((q) => q.index === selectedQuality)?.label ||
                    "HD"}
              </span>
            </button>

            {settingsOpen && (
              <div className="absolute bottom-10 right-0 z-50 w-64 rounded-2xl border border-white/15 bg-[#0e111b]/95 backdrop-blur-xl p-3.5 shadow-2xl space-y-3 text-xs">
                {qualities.length > 1 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Qualité Vidéo
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      {qualities.map((q) => (
                        <button
                          key={q.index}
                          type="button"
                          onClick={() => handleQualityChange(q.index)}
                          className={`rounded-lg px-2 py-1.5 text-left font-bold ${
                            selectedQuality === q.index
                              ? "bg-sky-500 text-slate-950"
                              : "bg-white/[0.06] text-slate-200 hover:bg-white/10"
                          }`}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Vitesse / Ralenti Twixtor
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {[0.25, 0.5, 0.75, 1, 1.5, 2].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => handleSpeedChange(r)}
                        className={`rounded-lg py-1 font-mono font-bold ${
                          playbackRate === r
                            ? "bg-fuchsia-500 text-white"
                            : "bg-white/[0.06] text-slate-300"
                        }`}
                      >
                        {r}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={togglePiP}
              className="hidden sm:inline-flex rounded-lg p-1.5 text-slate-200 hover:bg-white/15"
              title="Image dans l'image (PiP)"
            >
              <PictureInPicture2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-lg p-1.5 text-white hover:bg-white/15"
              title="Plein écran (F)"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" />
              ) : (
                <Maximize className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
