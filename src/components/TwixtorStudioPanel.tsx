"use client";

import { useEffect, useRef, useState } from "react";
import {
  Scissors,
  Download,
  Play,
  Square,
  Loader2,
  X,
  Clock,
  Sparkles,
  CheckCircle2,
  HardDriveDownload,
  Film,
} from "lucide-react";
import { formatClock, type TwixtorLoopRange } from "./ContinuousVideoPlayer";

interface TwixtorStudioPanelProps {
  open: boolean;
  initialTab?: "twixtor" | "full";
  animeSlug: string;
  animeTitle: string;
  seasonFolder: string;
  seasonLabel: string;
  lang: string;
  episodeNumber: number;
  currentTimeSec: number;
  durationSec: number;
  rawStreamUrl?: string;
  fallbackProxyUrl?: string;
  corsDirect?: boolean;
  embedUrl?: string;
  twixtorLoopRange: TwixtorLoopRange | null;
  onUpdateTwixtorLoop: (next: TwixtorLoopRange | null) => void;
  onSeekPlayer: (sec: number) => void;
  onClose: () => void;
}

interface ParsedHlsSegment {
  url: string;
  startSec: number;
  endSec: number;
}

function parseClockInput(str: string): number | null {
  const clean = str.trim();
  if (!clean) return null;
  if (/^\d+(\.\d+)?$/.test(clean)) {
    return Math.max(0, parseFloat(clean));
  }
  const parts = clean.split(":").map((p) => parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) {
    return Math.max(0, parts[0] * 60 + parts[1]);
  }
  if (parts.length === 3) {
    return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return null;
}

function parseMasterVariantsClient(
  masterTxt: string,
  baseUrl: string
): Array<{ bandwidth: number; url: string }> {
  const lines = masterTxt.split(/\r?\n/);
  const list: Array<{ bandwidth: number; url: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      const bw = parseInt(
        (line.match(/BANDWIDTH=(\d+)/i) || [])[1] || "1000000",
        10
      );
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j].trim();
        if (!next) continue;
        if (!next.startsWith("#")) {
          try {
            list.push({ bandwidth: bw, url: new URL(next, baseUrl).toString() });
          } catch {
            // ignore
          }
          i = j;
          break;
        }
      }
    }
  }
  return list.sort((a, b) => b.bandwidth - a.bandwidth);
}

function parseTimedSegmentsClient(
  playlistTxt: string,
  baseUrl: string
): ParsedHlsSegment[] {
  const segs: ParsedHlsSegment[] = [];
  let cursor = 0;
  let dur = 10;
  for (const raw of playlistTxt.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const m = line.match(/#EXTINF:([0-9.]+)/i);
      dur = m ? parseFloat(m[1]) || 10 : 10;
      continue;
    }
    if (line.startsWith("#")) continue;
    try {
      const resolved = new URL(line, baseUrl).toString();
      segs.push({ url: resolved, startSec: cursor, endSec: cursor + dur });
      cursor += dur;
      dur = 10;
    } catch {
      // ignore
    }
  }
  return segs;
}

export function TwixtorStudioPanel({
  open,
  initialTab = "twixtor",
  animeSlug,
  animeTitle,
  seasonFolder,
  seasonLabel,
  lang,
  episodeNumber,
  currentTimeSec,
  durationSec,
  rawStreamUrl,
  fallbackProxyUrl,
  corsDirect,
  embedUrl,
  twixtorLoopRange,
  onUpdateTwixtorLoop,
  onSeekPlayer,
  onClose,
}: TwixtorStudioPanelProps) {
  const safeMaxDur = durationSec > 10 ? durationSec : 1440;

  const [tab, setTab] = useState<"twixtor" | "full">(initialTab);
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(25);
  const [startText, setStartText] = useState<string>("00:00");
  const [endText, setEndText] = useState<string>("00:25");
  const [twixtorSpeed, setTwixtorSpeed] = useState<number>(0.5);
  const [initializedRange, setInitializedRange] = useState(false);

  // Client-side Netlify-safe Download Progress State
  const [downloading, setDownloading] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [downloadedMb, setDownloadedMb] = useState("0.0");
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Initialize [Point A, Point B] around current playback position when opened first time
  useEffect(() => {
    if (open && !initializedRange) {
      const s = Math.max(0, Math.floor(currentTimeSec));
      const e = Math.min(Math.floor(safeMaxDur), s + 20);
      setStartSec(s);
      setEndSec(Math.max(s + 5, e));
      setStartText(formatClock(s));
      setEndText(formatClock(Math.max(s + 5, e)));
      setInitializedRange(true);
    }
  }, [open, initializedRange, currentTimeSec, safeMaxDur]);

  const applyRange = (nextStart: number, nextEnd: number) => {
    const clampedStart = Math.max(
      0,
      Math.min(nextStart, Math.max(0, safeMaxDur - 2))
    );
    const clampedEnd = Math.max(
      clampedStart + 2,
      Math.min(nextEnd, safeMaxDur)
    );
    setStartSec(clampedStart);
    setEndSec(clampedEnd);
    setStartText(formatClock(clampedStart));
    setEndText(formatClock(clampedEnd));

    if (twixtorLoopRange?.active) {
      onUpdateTwixtorLoop({
        startSec: clampedStart,
        endSec: clampedEnd,
        active: true,
        speed: twixtorSpeed,
      });
    }
  };

  const toggleLiveTwixtorPreview = () => {
    if (twixtorLoopRange?.active) {
      onUpdateTwixtorLoop(null);
    } else {
      onSeekPlayer(startSec);
      onUpdateTwixtorLoop({
        startSec,
        endSec,
        active: true,
        speed: twixtorSpeed,
      });
    }
  };

  const handleSpeedSelect = (spd: number) => {
    setTwixtorSpeed(spd);
    if (twixtorLoopRange?.active) {
      onUpdateTwixtorLoop({
        startSec,
        endSec,
        active: true,
        speed: spd,
      });
    }
  };

  const cancelDownload = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setDownloading(false);
    setStatusLabel("Téléchargement annulé.");
  };

  /**
   * High-speed Browser-side HLS Downloader & Twixtor Clipper:
   * Works 100% on Netlify Serverless without 10s function timeouts or 6MB payload limits!
   * Falls back automatically to /api/animes/download if needed.
   */
  const runSmartDownload = async (options: {
    mode: "clip" | "full";
    quality: "hd" | "sd";
  }) => {
    const { mode, quality } = options;
    const isClip = mode === "clip";

    const cleanTitle = animeTitle
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const epTag = `Ep${String(episodeNumber).padStart(2, "0")}`;
    const langTag = lang.toUpperCase();
    const qTag = quality === "sd" ? "480p" : "1080p_HD";
    const clipTag = isClip
      ? `_Twixtor_${formatClock(startSec).replace(":", "m")}s-${formatClock(
          endSec
        ).replace(":", "m")}s`
      : "_Complet";
    const fileName = `${cleanTitle}_${seasonFolder}_${epTag}_${langTag}${clipTag}_${qTag}.ts`;

    const manifestTarget = corsDirect
      ? rawStreamUrl
      : fallbackProxyUrl
      ? `${window.location.origin}${fallbackProxyUrl}`
      : null;

    // If no direct/proxied HLS manifest is available, fall back to server download endpoint
    if (!manifestTarget) {
      const qs = new URLSearchParams({
        slug: animeSlug,
        season: seasonFolder,
        lang,
        ep: String(episodeNumber),
        quality,
      });
      if (isClip) {
        qs.set("start", String(Math.floor(startSec)));
        qs.set("end", String(Math.ceil(endSec)));
      }
      window.location.href = `/api/animes/download?${qs.toString()}`;
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setDownloading(true);
    setProgressPct(2);
    setDownloadedMb("0.0");
    setStatusLabel(
      isClip
        ? `Découpe Twixtor (${formatClock(startSec)} → ${formatClock(
            endSec
          )}) en préparation...`
        : "Préparation du téléchargement complet..."
    );

    try {
      const mRes = await fetch(manifestTarget, { signal: controller.signal });
      if (!mRes.ok) throw new Error("Manifest fetch failed");
      const mText = await mRes.text();
      const baseMUrl = mRes.url || manifestTarget;

      let segments: ParsedHlsSegment[] = [];
      const variants = parseMasterVariantsClient(mText, baseMUrl);

      if (variants.length > 0) {
        const chosen =
          quality === "sd" ? variants[variants.length - 1] : variants[0];
        const vRes = await fetch(chosen.url, { signal: controller.signal });
        if (!vRes.ok) throw new Error("Variant fetch failed");
        const vText = await vRes.text();
        segments = parseTimedSegmentsClient(vText, vRes.url || chosen.url);
      } else {
        segments = parseTimedSegmentsClient(mText, baseMUrl);
      }

      if (isClip) {
        segments = segments.filter(
          (s) => s.endSec > startSec && s.startSec < endSec
        );
      }

      if (segments.length === 0) {
        throw new Error("Aucun segment trouvé sur cet intervalle");
      }

      const orderedChunks: Uint8Array[] = new Array(segments.length);
      let completed = 0;
      let totalBytes = 0;
      const CONCURRENCY = 6;

      for (let i = 0; i < segments.length; i += CONCURRENCY) {
        if (controller.signal.aborted) return;
        const batch = segments.slice(i, i + CONCURRENCY);

        await Promise.all(
          batch.map(async (seg, bIdx) => {
            for (let attempt = 0; attempt < 3; attempt++) {
              if (controller.signal.aborted) return;
              try {
                const r = await fetch(seg.url, { signal: controller.signal });
                if (r.ok) {
                  const buf = new Uint8Array(await r.arrayBuffer());
                  orderedChunks[i + bIdx] = buf;
                  totalBytes += buf.byteLength;
                  completed += 1;
                  const pct = Math.min(
                    99,
                    Math.round((completed / segments.length) * 100)
                  );
                  setProgressPct(pct);
                  setDownloadedMb((totalBytes / (1024 * 1024)).toFixed(1));
                  setStatusLabel(
                    isClip
                      ? `Extraction Twixtor : ${pct}% (${completed}/${segments.length} blocs HD)`
                      : `Téléchargement Épisode : ${pct}% (${completed}/${segments.length} blocs)`
                  );
                  return;
                }
              } catch {
                if (controller.signal.aborted) return;
              }
            }
          })
        );
      }

      if (controller.signal.aborted) return;

      const validParts = orderedChunks.filter(
        (c): c is Uint8Array => Boolean(c && c.byteLength > 0)
      );
      const blob = new Blob(validParts as BlobPart[], { type: "video/mp2t" });
      const blobUrl = URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);

      setProgressPct(100);
      setStatusLabel(
        `✅ Terminé (${(totalBytes / (1024 * 1024)).toFixed(
          1
        )} Mo) — Fichier enregistré !`
      );
    } catch {
      if (!controller.signal.aborted) {
        // Fallback to server streaming route
        const qs = new URLSearchParams({
          slug: animeSlug,
          season: seasonFolder,
          lang,
          ep: String(episodeNumber),
          quality,
        });
        if (isClip) {
          qs.set("start", String(Math.floor(startSec)));
          qs.set("end", String(Math.ceil(endSec)));
        }
        window.location.href = `/api/animes/download?${qs.toString()}`;
        setStatusLabel("Téléchargement lancé via le flux direct serveur.");
      }
    } finally {
      setDownloading(false);
      abortRef.current = null;
    }
  };

  if (!open) return null;

  const clipDuration = Math.max(1, Math.round(endSec - startSec));

  return (
    <section className="rounded-2xl border border-fuchsia-500/40 bg-gradient-to-br from-[#161024] via-[#11131e] to-[#0d1520] p-4 sm:p-6 shadow-2xl space-y-5">
      {/* HEADER + MODE TABS */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("twixtor")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold transition-all ${
              tab === "twixtor"
                ? "bg-fuchsia-600 text-white shadow-lg shadow-fuchsia-600/30"
                : "border border-white/10 bg-[#0b0d14] text-slate-300 hover:text-white"
            }`}
          >
            <Scissors className="h-4 w-4" />
            Option Twixtor • Prendre une Partie
          </button>

          <button
            type="button"
            onClick={() => setTab("full")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold transition-all ${
              tab === "full"
                ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25"
                : "border border-white/10 bg-[#0b0d14] text-slate-300 hover:text-white"
            }`}
          >
            <HardDriveDownload className="h-4 w-4" />
            Tout Télécharger (Épisode Complet)
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (twixtorLoopRange?.active) onUpdateTwixtorLoop(null);
            onClose();
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] hover:bg-white/10 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
        >
          <X className="h-4 w-4" />
          Fermer
        </button>
      </div>

      {/* TAB 1: TWIXTOR SCENE CLIPPER & SLOW-MO PREVIEW */}
      {tab === "twixtor" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs sm:text-sm text-slate-300">
              Sélectionnez le <strong className="text-fuchsia-300">Début</strong>{" "}
              et la <strong className="text-fuchsia-300">Fin</strong> de la scène
              qui vous intéresse pour vos edits AMV / TikTok / After Effects /
              CapCut sans télécharger tout l&apos;épisode.
            </p>
            <span className="rounded-full bg-fuchsia-500/20 border border-fuchsia-400/35 px-3 py-1 font-mono text-xs font-extrabold text-fuchsia-200">
              Durée sélectionnée : {clipDuration}s
            </span>
          </div>

          {/* START & END PICKERS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Point A: Start */}
            <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-fuchsia-300">
                  Point A • Début de l&apos;extrait
                </span>
                <button
                  type="button"
                  onClick={() => applyRange(Math.floor(currentTimeSec), endSec)}
                  className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-600/25 hover:bg-fuchsia-600 border border-fuchsia-400/40 px-2.5 py-1 text-[11px] font-bold text-fuchsia-200 hover:text-white transition-colors"
                >
                  <Clock className="h-3 w-3" />
                  Prendre le temps actuel ({formatClock(currentTimeSec)})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={startText}
                  onChange={(e) => setStartText(e.target.value)}
                  onBlur={() => {
                    const parsed = parseClockInput(startText);
                    if (parsed !== null) applyRange(parsed, endSec);
                    else setStartText(formatClock(startSec));
                  }}
                  className="w-24 rounded-lg border border-white/15 bg-[#141724] px-3 py-1.5 font-mono text-sm font-bold text-white text-center focus:border-fuchsia-400 focus:outline-none"
                />
                <input
                  type="range"
                  min={0}
                  max={Math.max(10, Math.floor(safeMaxDur) - 2)}
                  step={1}
                  value={Math.floor(startSec)}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    applyRange(v, Math.max(v + 5, endSec));
                  }}
                  className="flex-1 accent-fuchsia-500 cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "-5s", d: -5 },
                  { label: "-1s", d: -1 },
                  { label: "+1s", d: 1 },
                  { label: "+5s", d: 5 },
                ].map((b) => (
                  <button
                    key={b.label}
                    type="button"
                    onClick={() => applyRange(startSec + b.d, endSec)}
                    className="rounded-lg bg-white/[0.06] hover:bg-white/15 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-300"
                  >
                    {b.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onSeekPlayer(startSec)}
                  className="ml-auto rounded-lg border border-white/10 bg-white/[0.05] hover:text-fuchsia-300 px-2.5 py-1 text-[11px] font-bold text-slate-200"
                >
                  Aller au Début →
                </button>
              </div>
            </div>

            {/* Point B: End */}
            <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                  Point B • Fin de l&apos;extrait
                </span>
                <button
                  type="button"
                  onClick={() =>
                    applyRange(startSec, Math.ceil(currentTimeSec))
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 hover:bg-sky-500 border border-sky-400/40 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:text-slate-950 transition-colors"
                >
                  <Clock className="h-3 w-3" />
                  Prendre le temps actuel ({formatClock(currentTimeSec)})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={endText}
                  onChange={(e) => setEndText(e.target.value)}
                  onBlur={() => {
                    const parsed = parseClockInput(endText);
                    if (parsed !== null) applyRange(startSec, parsed);
                    else setEndText(formatClock(endSec));
                  }}
                  className="w-24 rounded-lg border border-white/15 bg-[#141724] px-3 py-1.5 font-mono text-sm font-bold text-white text-center focus:border-sky-400 focus:outline-none"
                />
                <input
                  type="range"
                  min={2}
                  max={Math.max(12, Math.floor(safeMaxDur))}
                  step={1}
                  value={Math.floor(endSec)}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    applyRange(Math.min(startSec, v - 2), v);
                  }}
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Scène 15s", len: 15 },
                  { label: "Scène 30s", len: 30 },
                  { label: "Scène 1 min", len: 60 },
                  { label: "Scène 2 min", len: 120 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyRange(startSec, startSec + preset.len)}
                    className="rounded-lg bg-white/[0.06] hover:bg-sky-500/25 hover:text-sky-200 px-2.5 py-1 text-[11px] font-bold text-slate-300 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* TWIXTOR SLOW-MO PREVIEW + EXTRACT DOWNLOAD BUTTONS */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0b0d14] p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300 mr-1">
                <Sparkles className="h-3.5 w-3.5 text-fuchsia-400" />
                Aperçu Twixtor :
              </span>
              {[
                { val: 0.25, label: "0.25x Ultra Slow" },
                { val: 0.5, label: "0.50x Twixtor" },
                { val: 0.75, label: "0.75x Smooth" },
                { val: 1, label: "1.0x Raw 24fps" },
              ].map((s) => (
                <button
                  key={s.val}
                  type="button"
                  onClick={() => handleSpeedSelect(s.val)}
                  className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold transition-all ${
                    twixtorSpeed === s.val
                      ? "bg-fuchsia-600 text-white"
                      : "bg-white/[0.06] text-slate-300 hover:text-white"
                  }`}
                >
                  {s.label}
                </button>
              ))}

              <button
                type="button"
                onClick={toggleLiveTwixtorPreview}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition-all ${
                  twixtorLoopRange?.active
                    ? "bg-amber-500 text-slate-950"
                    : "border border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-200 hover:bg-fuchsia-500/25"
                }`}
              >
                {twixtorLoopRange?.active ? (
                  <>
                    <Square className="h-3 w-3 fill-slate-950" />
                    Arrêter la boucle A↔B
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current" />
                    Tester la boucle A↔B
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={downloading}
                onClick={() => runSmartDownload({ mode: "clip", quality: "hd" })}
                className="inline-flex flex-1 lg:flex-initial items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-rose-600 hover:from-fuchsia-500 hover:to-rose-500 disabled:opacity-55 px-5 py-3 text-xs sm:text-sm font-extrabold text-white shadow-lg shadow-fuchsia-600/25 transition-all"
              >
                {downloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Scissors className="h-4 w-4" />
                )}
                Prendre cet extrait 1080p ({formatClock(startSec)} →{" "}
                {formatClock(endSec)})
              </button>

              <button
                type="button"
                disabled={downloading}
                onClick={() => runSmartDownload({ mode: "clip", quality: "sd" })}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/10 disabled:opacity-55 px-3.5 py-3 text-xs font-bold text-slate-200"
              >
                <Film className="h-3.5 w-3.5 text-sky-400" />
                Extrait 480p
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: DOWNLOAD FULL EPISODE */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={downloading}
            onClick={() => runSmartDownload({ mode: "full", quality: "hd" })}
            className="flex items-center justify-between rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-55 p-5 text-left text-slate-950 shadow-lg shadow-emerald-500/20 transition-all"
          >
            <div className="space-y-1">
              <p className="font-display text-base font-black">
                Tout télécharger en Full HD (1080p)
              </p>
              <p className="text-xs font-semibold text-slate-900/80">
                {animeTitle} • {seasonLabel} • Épisode {episodeNumber} (
                {lang.toUpperCase()})
              </p>
            </div>
            <Download className="h-6 w-6 shrink-0 ml-3" />
          </button>

          <button
            type="button"
            disabled={downloading}
            onClick={() => runSmartDownload({ mode: "full", quality: "sd" })}
            className="flex items-center justify-between rounded-2xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-55 p-5 text-left text-white transition-all"
          >
            <div className="space-y-1">
              <p className="font-display text-base font-extrabold text-sky-200">
                Tout télécharger en Version Légère (480p)
              </p>
              <p className="text-xs text-slate-300">
                Téléchargement ~5× plus rapide • Idéal mobile & tablette
              </p>
            </div>
            <Download className="h-6 w-6 text-sky-300 shrink-0 ml-3" />
          </button>

          {embedUrl && (
            <div className="md:col-span-2 text-center pt-1">
              <a
                href={embedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-slate-400 hover:text-sky-300 underline"
              >
                Ou ouvrir directement le serveur vidéo d&apos;origine dans un
                nouvel onglet →
              </a>
            </div>
          )}
        </div>
      )}

      {/* LIVE PROGRESS BAR WHEN DOWNLOADING CLIP OR FULL EPISODE */}
      {(downloading || statusLabel) && (
        <div className="rounded-xl border border-white/10 bg-[#090b12] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-200 flex items-center gap-2">
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              )}
              {statusLabel}
            </span>
            <div className="flex items-center gap-3">
              {Number(downloadedMb) > 0 && (
                <span className="font-mono font-bold text-emerald-300">
                  {downloadedMb} Mo
                </span>
              )}
              {downloading && (
                <button
                  type="button"
                  onClick={cancelDownload}
                  className="rounded bg-rose-600/25 hover:bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-rose-200 hover:text-white"
                >
                  Annuler
                </button>
              )}
            </div>
          </div>

          {downloading && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-sky-400 to-emerald-400 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
