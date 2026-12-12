"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Play, RefreshCw, Zap } from "lucide-react";
import type { LatestEpisodeReleaseRow } from "@/db/schema";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";

interface LatestEpisodesBarProps {
  initialEpisodes?: LatestEpisodeReleaseRow[];
}

const SHORT_LANG_DISPLAY: Record<string, string> = {
  vf: "VF",
  vf1: "VF 1",
  vf2: "VF 2",
  vqc: "VFQ",
  vostfr: "VO • VOSTFR",
  vj: "VO RAW",
  vkr: "VO KR",
  vcn: "VO CN",
  va: "VO (VA)",
};

export function LatestEpisodesBar({
  initialEpisodes = [],
}: LatestEpisodesBarProps) {
  const [episodes, setEpisodes] =
    useState<LatestEpisodeReleaseRow[]>(initialEpisodes);
  const [syncing, setSyncing] = useState(false);
  const [langFilter, setLangFilter] = useState<"all" | "vo" | "vf">("all");

  const fetchLatest = useCallback(async (force = false) => {
    setSyncing(true);
    try {
      const res = await fetch("/api/animes/latest-episodes", {
        method: force ? "POST" : "GET",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        episodes?: LatestEpisodeReleaseRow[];
      };
      if (data.episodes && data.episodes.length > 0) {
        setEpisodes(data.episodes);
      }
    } catch {
      // Silent fallback
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (initialEpisodes.length === 0) {
      fetchLatest(false);
    }
    // Auto-poll every 3 minutes in the browser as well so new episodes appear live without reload!
    const interval = setInterval(() => {
      fetchLatest(false);
    }, 3 * 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchLatest, initialEpisodes.length]);

  const visible = episodes.filter((ep) => {
    const isVf = ep.lang.toLowerCase().startsWith("vf");
    if (langFilter === "vf") return isVf;
    if (langFilter === "vo") return !isVf;
    return true;
  });

  if (episodes.length === 0 && !syncing) {
    return null;
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-emerald-400">
            <Zap className="h-3.5 w-3.5 fill-emerald-400" />
            AUTO-SYNC EN TEMPS RÉEL • SORTIES DU JOUR
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
            Nouveaux Épisodes Ajoutés Automatiquement
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-white/10 bg-[#11131c] p-0.5 text-xs">
            {(
              [
                { id: "all", label: "Tous" },
                { id: "vo", label: "VO / VOSTFR" },
                { id: "vf", label: "VF" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLangFilter(tab.id)}
                className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                  langFilter === tab.id
                    ? tab.id === "vo"
                      ? "bg-indigo-600 text-white"
                      : tab.id === "vf"
                      ? "bg-rose-600 text-white"
                      : "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => fetchLatest(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-300 transition-colors"
            title="Synchroniser immédiatement avec les dernières sorties"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
            />
            {syncing ? "Sync..." : "Actualiser"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {visible.slice(0, 8).map((ep) => {
          const isVf = ep.lang.toLowerCase().startsWith("vf");
          const langTag =
            SHORT_LANG_DISPLAY[ep.lang.toLowerCase()] || ep.lang.toUpperCase();

          return (
            <Link
              key={`${ep.animeSlug}-${ep.seasonFolder}-${ep.lang}-${ep.episodeNumber}`}
              href={`/anime/${ep.animeSlug}/regarder?season=${encodeURIComponent(
                ep.seasonFolder
              )}&lang=${encodeURIComponent(ep.lang)}&ep=${ep.episodeNumber}`}
              className="group flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#11131c] hover:border-sky-400/55 p-2.5 transition-all hover:-translate-y-0.5"
            >
              <div className="relative h-18 w-13 shrink-0 overflow-hidden rounded-lg bg-slate-800">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={toProxiedImageUrl(
                    ep.animeCover,
                    detectImageRef(ep.animeCover)
                  )}
                  alt={ep.animeTitle}
                  loading="lazy"
                  className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white ${
                      isVf ? "bg-rose-600" : "bg-indigo-600"
                    }`}
                  >
                    {langTag}
                  </span>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300 truncate">
                    {ep.releasedLabel}
                  </span>
                </div>

                <h3 className="font-display text-sm font-bold text-white truncate group-hover:text-sky-400 transition-colors">
                  {ep.animeTitle}
                </h3>

                <div className="flex items-center justify-between gap-1 text-xs">
                  <span className="font-mono font-bold text-sky-300 truncate">
                    {ep.seasonLabel} • {ep.episodeLabel}
                  </span>
                  <Play className="h-3.5 w-3.5 text-sky-400 fill-sky-400 shrink-0" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
