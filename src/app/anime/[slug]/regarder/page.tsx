"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Home,
  Tv,
  Play,
  Loader2,
  MonitorPlay,
  Maximize2,
  BookOpen,
  ExternalLink,
  RefreshCw,
  Sparkles,
  Zap,
  Layers,
  CheckCircle2,
  Download,
  Scissors,
  Globe,
} from "lucide-react";
import type { AnimeRow, AnimeSeasonItem } from "@/db/schema";
import { SHORT_LANG_BADGES } from "@/lib/anime-langs";
import type {
  AnimeEpisodeItem,
  AnimeLangOption,
} from "@/lib/anime-sources";
import type {
  PlayerBufferCategory,
  StreamEngineKind,
  UnifiedPlayerOption,
} from "@/lib/video-extractor";
import {
  ContinuousVideoPlayer,
  type TwixtorLoopRange,
} from "@/components/ContinuousVideoPlayer";
import { TwixtorStudioPanel } from "@/components/TwixtorStudioPanel";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";
import { getReaderToken } from "@/lib/reader-session";
import { useAuth } from "@/components/AuthProvider";

interface CombinedWatchResponse {
  anime: AnimeRow;
  seasons: AnimeSeasonItem[];
  activeSeason: AnimeSeasonItem;
  activeLang: string;
  availableLangs: AnimeLangOption[];
  jeton: string;
  episodes: AnimeEpisodeItem[];
  players?: UnifiedPlayerOption[];
  canDownload?: boolean;
}

interface FreePlayersResponse {
  episodeNumber: number;
  activeLang: string;
  canDownload: boolean;
  players: UnifiedPlayerOption[];
}

function AnimeWatchInner() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || "";
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, refreshUser } = useAuth();

  const seasonQuery = searchParams.get("season") || "";
  const langQuery = searchParams.get("lang") || "vf";
  const epQuery = Math.max(
    1,
    parseInt(searchParams.get("ep") || "1", 10) || 1
  );
  const openTwixtorQuery = searchParams.get("twixtor") === "1";

  const [data, setData] = useState<CombinedWatchResponse | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);

  const [currentEpNum, setCurrentEpNum] = useState<number>(epQuery);
  const [unifiedPlayers, setUnifiedPlayers] = useState<UnifiedPlayerOption[]>(
    []
  );
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [resolvingLazyId, setResolvingLazyId] = useState<string | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");
  const [activeCategoryTab, setActiveCategoryTab] = useState<
    "avec-tampon" | "sans-tampon" | "lecteurs-vo" | "all"
  >("avec-tampon");
  const [checkingNewEps, setCheckingNewEps] = useState(false);

  const [resumeTimeSec, setResumeTimeSec] = useState<number>(0);
  const [liveTimeSec, setLiveTimeSec] = useState<number>(0);
  const [liveDurationSec, setLiveDurationSec] = useState<number>(1440);
  const [seekCommand, setSeekCommand] = useState<{
    sec: number;
    nonce: number;
  } | null>(null);

  const [cinemaMode, setCinemaMode] = useState(false);
  const [autoNext, setAutoNext] = useState(true);
  const [nextEpPreloaded, setNextEpPreloaded] = useState(false);
  const [failoverNotice, setFailoverNotice] = useState<string | null>(null);

  // Twixtor & Download Studio Panel State
  const [studioOpen, setStudioOpen] = useState(openTwixtorQuery);
  const [studioTab, setStudioTab] = useState<"twixtor" | "full">("twixtor");
  const [twixtorLoopRange, setTwixtorLoopRange] =
    useState<TwixtorLoopRange | null>(null);
  const studioAnchorRef = useRef<HTMLDivElement | null>(null);
  const loadedSeasonKeyRef = useRef<string>("");

  const applyPlayerListSelection = useCallback(
    (list: UnifiedPlayerOption[]) => {
      setUnifiedPlayers(list);
      const firstTampon = list.find(
        (p) => p.category === "avec-tampon" && !p.lazy
      ) || list.find((p) => p.category === "avec-tampon");
      if (firstTampon) {
        setActiveCategoryTab("avec-tampon");
        setSelectedPlayerId(firstTampon.id);
      } else if (list[0]) {
        setActiveCategoryTab("sans-tampon");
        setSelectedPlayerId(list[0].id);
      } else {
        setSelectedPlayerId("");
      }
    },
    []
  );

  // 1. Single-Request Instant Load (Season + Episodes + Primary Stream in ONE round-trip!)
  useEffect(() => {
    if (!slug) return;
    const seasonKey = `${slug}:${seasonQuery}:${langQuery}`;

    // If season/lang changed, do combined single-request load!
    if (loadedSeasonKeyRef.current !== seasonKey || !data) {
      let active = true;
      setLoadingInitial(true);
      setTwixtorLoopRange(null);
      setNextEpPreloaded(false);

      const qs = new URLSearchParams({
        ep: String(epQuery),
        withPlayers: "1",
      });
      if (seasonQuery) qs.set("season", seasonQuery);
      if (langQuery) qs.set("lang", langQuery);

      fetch(
        `/api/animes/${encodeURIComponent(slug)}/episodes?${qs.toString()}`
      )
        .then((r) => r.json())
        .then((payload: CombinedWatchResponse) => {
          if (!active) return;
          loadedSeasonKeyRef.current = seasonKey;
          setData(payload);
          const total = payload.episodes?.length || 0;
          const validEp = total > 0 && epQuery > total ? 1 : epQuery;
          setCurrentEpNum(validEp);
          setResumeTimeSec(0);
          applyPlayerListSelection(payload.players || []);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingInitial(false);
        });

      return () => {
        active = false;
      };
    }

    // Same season & lang, only episode number changed -> ultra-fast episode switch!
    if (epQuery !== currentEpNum) {
      let active = true;
      setCurrentEpNum(epQuery);
      setResumeTimeSec(0);
      setTwixtorLoopRange(null);
      setLoadingPlayers(true);
      setNextEpPreloaded(false);

      const qs = new URLSearchParams({
        slug,
        season: data.activeSeason.folder,
        lang: data.activeLang,
        ep: String(epQuery),
      });

      fetch(`/api/animes/free-players?${qs.toString()}`)
        .then((r) => r.json())
        .then((res: FreePlayersResponse) => {
          if (!active) return;
          applyPlayerListSelection(res.players || []);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingPlayers(false);
        });

      return () => {
        active = false;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, seasonQuery, langQuery, epQuery]);

  // 2. On-Demand Resolution when user clicks a secondary Lazy Original Player (<350ms!)
  const selectAndResolvePlayer = useCallback(
    async (player: UnifiedPlayerOption) => {
      setSelectedPlayerId(player.id);
      if (!player.lazy || !player.ref || !data) return;

      setResolvingLazyId(player.id);
      try {
        const qs = new URLSearchParams({
          animeSamaSlug: data.anime.animeSamaSlug,
          season: data.activeSeason.folder,
          lang: player.langCode || data.activeLang,
          ref: player.ref,
          hostName: player.hostName,
          jeton: player.jeton || data.jeton || "",
          wantTampon: player.bufferMode === "tampon" ? "1" : "0",
        });

        const res = await fetch(`/api/animes/resolve?${qs.toString()}`);
        if (!res.ok) throw new Error("Resolve failed");
        const resolved = (await res.json()) as {
          embedUrl: string;
          streamUrl?: string;
          fallbackProxyUrl?: string;
          rawStreamUrl?: string;
          corsDirect?: boolean;
          engine: StreamEngineKind;
        };

        setUnifiedPlayers((prev) =>
          prev.map((item) =>
            item.id === player.id
              ? {
                  ...item,
                  lazy: false,
                  embedUrl: resolved.embedUrl,
                  streamUrl: resolved.streamUrl,
                  fallbackProxyUrl: resolved.fallbackProxyUrl,
                  rawStreamUrl: resolved.rawStreamUrl,
                  corsDirect: resolved.corsDirect,
                  engine: resolved.engine,
                }
              : item
          )
        );
      } catch {
        setFailoverNotice(
          `Ce serveur (${player.hostName}) ne répond pas actuellement. Essayez un autre lecteur.`
        );
        setTimeout(() => setFailoverNotice(null), 4000);
      } finally {
        setResolvingLazyId(null);
      }
    },
    [data]
  );

  // 3. Background Pre-Warmup of Episode N+1
  useEffect(() => {
    if (!slug || !data?.activeSeason || loadingInitial || loadingPlayers) return;
    const total = data.episodes?.length || 0;
    if (currentEpNum >= total) return;

    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          slug,
          season: data.activeSeason.folder,
          lang: data.activeLang,
          ep: String(currentEpNum + 1),
        });
        const res = await fetch(`/api/animes/free-players?${qs.toString()}`);
        if (res.ok) setNextEpPreloaded(true);
      } catch {
        // Silent
      }
    }, 5000);

    return () => clearTimeout(timer);
  }, [
    slug,
    data?.activeSeason,
    data?.activeLang,
    data?.episodes?.length,
    currentEpNum,
    loadingInitial,
    loadingPlayers,
  ]);

  const activePlayer: UnifiedPlayerOption | null = useMemo(() => {
    return (
      unifiedPlayers.find((p) => p.id === selectedPlayerId) ||
      unifiedPlayers[0] ||
      null
    );
  }, [unifiedPlayers, selectedPlayerId]);

  const primaryStreamHolder = useMemo(() => {
    return (
      unifiedPlayers.find((p) => p.rawStreamUrl || p.fallbackProxyUrl) ||
      activePlayer
    );
  }, [unifiedPlayers, activePlayer]);

  const filteredPlayers = useMemo(() => {
    if (activeCategoryTab === "all") return unifiedPlayers;
    if (activeCategoryTab === "lecteurs-vo") {
      return unifiedPlayers.filter((p) => p.isVo);
    }
    return unifiedPlayers.filter((p) => p.category === activeCategoryTab);
  }, [unifiedPlayers, activeCategoryTab]);

  const handleSelectCategory = (
    cat: "avec-tampon" | "sans-tampon" | "lecteurs-vo" | "all"
  ) => {
    setActiveCategoryTab(cat);
    if (cat === "lecteurs-vo") {
      const firstVo = unifiedPlayers.find((p) => p.isVo);
      if (firstVo && !activePlayer?.isVo) {
        selectAndResolvePlayer(firstVo);
      }
    } else if (cat !== "all") {
      const firstInCat = unifiedPlayers.find(
        (p) => p.category === (cat as PlayerBufferCategory)
      );
      if (firstInCat && activePlayer?.category !== cat) {
        selectAndResolvePlayer(firstInCat);
      }
    }
  };

  const handleRefreshEpisodesLive = useCallback(async () => {
    if (!slug || !data || checkingNewEps) return;
    setCheckingNewEps(true);
    try {
      const qs = new URLSearchParams({
        season: data.activeSeason.folder,
        lang: data.activeLang,
        refresh: "1",
      });
      const res = await fetch(
        `/api/animes/${encodeURIComponent(slug)}/episodes?${qs.toString()}`
      );
      if (res.ok) {
        const fresh = (await res.json()) as CombinedWatchResponse;
        const prevLen = data.episodes?.length || 0;
        const nextLen = fresh.episodes?.length || 0;
        setData((prev) =>
          prev
            ? {
                ...prev,
                seasons: fresh.seasons || prev.seasons,
                availableLangs: fresh.availableLangs || prev.availableLangs,
                episodes: fresh.episodes || prev.episodes,
                jeton: fresh.jeton || prev.jeton,
              }
            : prev
        );
        if (nextLen > prevLen) {
          setFailoverNotice(
            `✨ ${nextLen - prevLen} nouvel(s) épisode(s) détecté(s) et ajouté(s) automatiquement !`
          );
          setTimeout(() => setFailoverNotice(null), 5000);
        }
      }
    } finally {
      setCheckingNewEps(false);
    }
  }, [checkingNewEps, data, slug]);

  const navigateWatch = useCallback(
    (nextEp: number, nextSeason?: string, nextLang?: string) => {
      const s =
        nextSeason || data?.activeSeason?.folder || seasonQuery || "saison1";
      const l = nextLang || data?.activeLang || langQuery || "vf";
      const qs = new URLSearchParams({
        season: s,
        lang: l,
        ep: String(nextEp),
      });
      router.push(`/anime/${slug}/regarder?${qs.toString()}`);
    },
    [
      data?.activeLang,
      data?.activeSeason?.folder,
      langQuery,
      router,
      seasonQuery,
      slug,
    ]
  );

  const handleFailoverToNextPlayer = useCallback(
    (lastTimeSec = 0) => {
      if (unifiedPlayers.length <= 1) return;
      const idx = unifiedPlayers.findIndex((p) => p.id === activePlayer?.id);
      const nextPlayer = unifiedPlayers[(idx + 1) % unifiedPlayers.length];
      if (nextPlayer) {
        if (lastTimeSec > 3) {
          setResumeTimeSec(lastTimeSec);
        }
        setActiveCategoryTab(nextPlayer.category);
        selectAndResolvePlayer(nextPlayer);
        setFailoverNotice(`Passage vers « ${nextPlayer.name} ».`);
        setTimeout(() => setFailoverNotice(null), 4000);
      }
    },
    [activePlayer?.id, selectAndResolvePlayer, unifiedPlayers]
  );

  const openTwixtorStudio = (tab: "twixtor" | "full") => {
    setStudioTab(tab);
    setStudioOpen(true);
    setTimeout(() => {
      studioAnchorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }, 80);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const total = data?.episodes?.length || 0;
      if (e.key.toLowerCase() === "n" && currentEpNum < total) {
        navigateWatch(currentEpNum + 1);
      } else if (e.key.toLowerCase() === "p" && currentEpNum > 1) {
        navigateWatch(currentEpNum - 1);
      } else if (e.key.toLowerCase() === "c") {
        setCinemaMode((v) => !v);
      } else if (e.key.toLowerCase() === "t") {
        openTwixtorStudio("twixtor");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentEpNum, data?.episodes?.length, navigateWatch]);

  // Persist watch progress to PostgreSQL
  useEffect(() => {
    if (!data?.anime || !data?.episodes?.length) return;
    const token = getReaderToken();
    if (!token && !user) return;

    const currentEpObj =
      data.episodes.find((e) => e.number === currentEpNum) || data.episodes[0];
    if (!currentEpObj) return;

    const timer = setTimeout(() => {
      fetch("/api/anime-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          animeSlug: data.anime.slug,
          animeTitle: data.anime.title,
          animeCover: data.anime.coverUrl,
          seasonFolder: data.activeSeason.folder,
          seasonLabel: data.activeSeason.label,
          lang: data.activeLang,
          episodeNumber: currentEpObj.number,
          episodeLabel: currentEpObj.label,
          totalEpisodes: data.episodes.length,
        }),
      })
        .then(() => {
          if (user) refreshUser();
        })
        .catch(() => {});
    }, 900);

    return () => clearTimeout(timer);
  }, [currentEpNum, data, refreshUser, user]);

  const totalEps = data?.episodes?.length || 0;
  const hasPrevEp = currentEpNum > 1;
  const hasNextEp = currentEpNum < totalEps;

  const tamponCount = unifiedPlayers.filter(
    (p) => p.category === "avec-tampon"
  ).length;
  const sansTamponCount = unifiedPlayers.filter(
    (p) => p.category === "sans-tampon"
  ).length;
  const voCount = unifiedPlayers.filter((p) => p.isVo).length;

  const posterUrl = data?.anime?.bannerUrl
    ? toProxiedImageUrl(
        data.anime.bannerUrl,
        detectImageRef(data.anime.bannerUrl)
      )
    : data?.anime?.coverUrl
    ? toProxiedImageUrl(
        data.anime.coverUrl,
        detectImageRef(data.anime.coverUrl)
      )
    : undefined;

  const isVideoLoading =
    loadingInitial ||
    loadingPlayers ||
    Boolean(resolvingLazyId && resolvingLazyId === activePlayer?.id);

  return (
    <div className="min-h-screen bg-[#05060a] text-slate-100 flex flex-col">
      {/* STICKY CINEMA HEADER */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0a0c14]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-5">
          {/* Left: Navigation & Anime Title */}
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href={`/anime/${slug}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] hover:border-sky-400/50 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition-colors"
            >
              <ArrowLeft className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Fiche</span>
            </Link>
            <Link
              href="/animes"
              className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] hover:text-sky-400 p-1.5 text-slate-300"
              title="Catalogue Animes"
            >
              <Tv className="h-4 w-4" />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] hover:text-rose-400 p-1.5 text-slate-300"
              title="Accueil"
            >
              <Home className="h-4 w-4" />
            </Link>

            <div className="min-w-0 pl-1">
              <h1 className="font-display text-xs sm:text-sm font-extrabold text-white truncate max-w-[140px] sm:max-w-[230px]">
                {data?.anime?.title || slug}
              </h1>
              <p className="font-mono text-[10px] text-sky-400 truncate">
                {data?.activeSeason?.label || "Chargement..."} • Ép.{" "}
                {currentEpNum} ({(data?.activeLang || langQuery).toUpperCase()})
              </p>
            </div>
          </div>

          {/* Center: Season + Language Selectors */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={data?.activeSeason?.folder || seasonQuery}
              onChange={(e) =>
                navigateWatch(1, e.target.value, data?.activeLang)
              }
              disabled={!data?.seasons?.length}
              className="max-w-[145px] sm:max-w-[195px] rounded-lg border border-white/15 bg-[#141724] px-2.5 py-1.5 text-xs font-bold text-white focus:border-sky-500 focus:outline-none"
            >
              {(data?.seasons || []).map((s) => (
                <option key={s.folder} value={s.folder}>
                  {s.label}
                </option>
              ))}
            </select>

            <div className="flex items-center rounded-lg border border-white/15 bg-[#141724] p-0.5">
              {(data?.availableLangs?.length
                ? data.availableLangs
                : [
                    { code: "vf", label: "VF" },
                    { code: "vostfr", label: "VOSTFR" },
                  ]
              ).map((l) => {
                const active = data?.activeLang === l.code;
                const badgeText =
                  SHORT_LANG_BADGES[l.code.toLowerCase()] ||
                  l.code.toUpperCase();
                return (
                  <button
                    key={l.code}
                    type="button"
                    title={l.label}
                    onClick={() =>
                      navigateWatch(
                        currentEpNum,
                        data?.activeSeason?.folder,
                        l.code
                      )
                    }
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase transition-colors ${
                      active
                        ? l.code.startsWith("vf")
                          ? "bg-rose-600 text-white"
                          : "bg-indigo-600 text-white"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {badgeText}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Twixtor Clipper, Full Download, Manga Scan & Cinema */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => openTwixtorStudio("twixtor")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-fuchsia-600 to-rose-600 hover:from-fuchsia-500 hover:to-rose-500 px-3 py-1.5 text-xs font-extrabold text-white shadow-md shadow-fuchsia-600/25 transition-all"
              title="Option Twixtor : prendre uniquement la partie de l'anime voulue (Touche T)"
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>Twixtor</span>
            </button>

            <button
              type="button"
              onClick={() => openTwixtorStudio("full")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 shadow-md shadow-emerald-500/20 transition-all"
              title="Tout télécharger (Épisode complet)"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Télécharger</span>
            </button>

            {data?.anime?.mangaSlug && (
              <Link
                href={`/manga/${data.anime.mangaSlug}`}
                className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-3 py-1.5 text-xs font-bold text-rose-200 transition-colors"
              >
                <BookOpen className="h-3.5 w-3.5 text-rose-400" />
                Scans VF
              </Link>
            )}

            <button
              type="button"
              onClick={() => setCinemaMode((v) => !v)}
              className={`hidden md:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                cinemaMode
                  ? "border-sky-400 bg-sky-500 text-slate-950"
                  : "border-white/10 bg-[#141724] text-slate-200 hover:border-sky-400/50"
              }`}
              title="Mode Cinéma (Touche C)"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* MAIN STREAMING STAGE */}
      <div
        className={`mx-auto w-full ${
          cinemaMode ? "max-w-[1520px]" : "max-w-6xl"
        } px-3 sm:px-6 py-4 sm:py-5 space-y-5 flex-1`}
      >
        {/* ORGANIZED ORIGINAL PLAYERS PANEL (AVEC TAMPON vs SANS TAMPON) */}
        <section className="rounded-2xl border border-white/10 bg-[#11131c] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              {tamponCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectCategory("avec-tampon")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                    activeCategoryTab === "avec-tampon"
                      ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25"
                      : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  Lecteurs Originaux AVEC Tampon ({tamponCount})
                </button>
              )}

              {sansTamponCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectCategory("sans-tampon")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                    activeCategoryTab === "sans-tampon"
                      ? "bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/25"
                      : "border border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20"
                  }`}
                >
                  <MonitorPlay className="h-3.5 w-3.5" />
                  Lecteurs Originaux SANS Tampon ({sansTamponCount})
                </button>
              )}

              {voCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectCategory("lecteurs-vo")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                    activeCategoryTab === "lecteurs-vo"
                      ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/30"
                      : "border border-indigo-400/35 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25"
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  Lecteurs VO ({voCount})
                </button>
              )}

              <button
                type="button"
                onClick={() => handleSelectCategory("all")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all ${
                  activeCategoryTab === "all"
                    ? "bg-white/15 text-white border border-white/20"
                    : "bg-[#0b0d14] text-slate-400 hover:text-white"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Tout ({unifiedPlayers.length})
              </button>
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => setAutoNext((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                  autoNext
                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-300"
                    : "border-white/10 bg-[#0b0d14] text-slate-400"
                }`}
              >
                Auto-Next {autoNext ? "ON" : "OFF"}
              </button>

              {nextEpPreloaded && hasNextEp && (
                <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Ép. {currentEpNum + 1} prêt
                </span>
              )}

              {activePlayer?.embedUrl && (
                <a
                  href={activePlayer.embedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-slate-400 hover:text-sky-300"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Lien Original
                </a>
              )}
            </div>
          </div>

          {/* Original Server Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {filteredPlayers.map((p) => {
              const isSelected = activePlayer?.id === p.id;
              const isTampon = p.bufferMode === "tampon";
              const isVoTabCard = p.category === "lecteurs-vo";
              const isResolvingThis = resolvingLazyId === p.id;

              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectAndResolvePlayer(p)}
                  title={p.description}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                    isSelected
                      ? isVoTabCard
                        ? "bg-indigo-500 text-white shadow-lg shadow-indigo-500/30"
                        : isTampon
                        ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25"
                        : "bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/25"
                      : isVoTabCard
                      ? "border border-indigo-400/35 bg-indigo-950/30 text-indigo-200 hover:bg-indigo-900/45"
                      : isTampon
                      ? "border border-emerald-500/35 bg-emerald-950/25 text-emerald-200 hover:bg-emerald-900/40"
                      : "border border-white/10 bg-[#0b0d14] text-slate-200 hover:border-sky-400/50 hover:text-white"
                  }`}
                >
                  {isResolvingThis ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  ) : isVoTabCard ? (
                    <Globe className="h-3.5 w-3.5 shrink-0" />
                  ) : isTampon ? (
                    <Zap className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <MonitorPlay className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{p.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-black ${
                      isSelected
                        ? "bg-slate-950/20 text-slate-950"
                        : isTampon
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-white/10 text-slate-300"
                    }`}
                  >
                    {p.badge}
                  </span>
                </button>
              );
            })}
          </div>

          {failoverNotice && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
              {failoverNotice}
            </div>
          )}
        </section>

        {/* 16:9 VIDEO PLAYER CONTAINER */}
        <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-white/15 bg-black shadow-[0_25px_70px_-15px_rgba(14,165,233,0.25)]">
          {isVideoLoading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#080a11]">
              <Loader2 className="h-10 w-10 animate-spin text-emerald-400" />
              <p className="font-display text-sm font-bold text-slate-200">
                Connexion directe ultra-rapide (
                {(data?.activeLang || langQuery).toUpperCase()})...
              </p>
            </div>
          ) : !activePlayer ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#0b0d16]">
              <p className="font-display text-base font-bold text-white">
                Aucun lecteur disponible pour cet épisode dans cette langue.
              </p>
              <p className="text-xs text-slate-400">
                Basculez entre VF et VOSTFR dans la barre supérieure.
              </p>
            </div>
          ) : (activePlayer.engine === "native-hls" ||
              activePlayer.engine === "native-mp4") &&
            activePlayer.streamUrl ? (
            <ContinuousVideoPlayer
              key={`${activePlayer.id}-${currentEpNum}-${data?.activeLang}`}
              streamUrl={activePlayer.streamUrl}
              fallbackProxyUrl={activePlayer.fallbackProxyUrl}
              engine={activePlayer.engine}
              bufferMode={activePlayer.bufferMode}
              posterUrl={posterUrl}
              episodeKey={`${slug}:${data?.activeSeason?.folder}:${data?.activeLang}:${currentEpNum}`}
              titleLabel={`${data?.anime?.title || ""} • Ép. ${currentEpNum} (${(
                data?.activeLang || ""
              ).toUpperCase()})`}
              autoNext={autoNext}
              initialTimeSec={resumeTimeSec}
              twixtorLoopRange={twixtorLoopRange}
              seekCommand={seekCommand}
              onTimeRecord={(sec) => setLiveTimeSec(sec)}
              onDurationChange={(dur) => setLiveDurationSec(dur)}
              onEnded={() => {
                if (hasNextEp) {
                  navigateWatch(currentEpNum + 1);
                }
              }}
              onFailoverRequest={(lastSec) =>
                handleFailoverToNextPlayer(lastSec)
              }
              onOpenTwixtor={(tab) => openTwixtorStudio(tab)}
            />
          ) : activePlayer.embedUrl ? (
            <iframe
              key={activePlayer.embedUrl}
              src={activePlayer.embedUrl}
              title={`${data?.anime?.title || "Anime"} - Épisode ${currentEpNum}`}
              allowFullScreen
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
              className="h-full w-full border-0"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-400">
              Sélectionnez un lecteur ci-dessus.
            </div>
          )}
        </div>

        {/* TWIXTOR & FULL DOWNLOAD INTERACTIVE DOCK */}
        <div ref={studioAnchorRef}>
          <TwixtorStudioPanel
            open={studioOpen}
            initialTab={studioTab}
            animeSlug={slug}
            animeTitle={data?.anime?.title || slug}
            seasonFolder={data?.activeSeason?.folder || seasonQuery || "saison1"}
            seasonLabel={data?.activeSeason?.label || "Saison 1"}
            lang={activePlayer?.langCode || data?.activeLang || langQuery}
            episodeNumber={currentEpNum}
            currentTimeSec={liveTimeSec}
            durationSec={liveDurationSec}
            rawStreamUrl={
              activePlayer?.rawStreamUrl || primaryStreamHolder?.rawStreamUrl
            }
            fallbackProxyUrl={
              activePlayer?.fallbackProxyUrl ||
              primaryStreamHolder?.fallbackProxyUrl
            }
            corsDirect={
              activePlayer?.corsDirect ?? primaryStreamHolder?.corsDirect
            }
            embedUrl={activePlayer?.embedUrl}
            twixtorLoopRange={twixtorLoopRange}
            onUpdateTwixtorLoop={setTwixtorLoopRange}
            onSeekPlayer={(sec) =>
              setSeekCommand({ sec, nonce: Date.now() })
            }
            onClose={() => setStudioOpen(false)}
          />
        </div>

        {/* EPISODE NAVIGATION + TWIXTOR & DOWNLOAD BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#11131c] p-4">
          <button
            type="button"
            disabled={!hasPrevEp}
            onClick={() => hasPrevEp && navigateWatch(currentEpNum - 1)}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0b0d14] hover:border-sky-400/50 disabled:opacity-35 px-4 py-2.5 text-xs sm:text-sm font-bold text-white transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Ép. précédent
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={currentEpNum}
              onChange={(e) => navigateWatch(parseInt(e.target.value, 10))}
              disabled={!data?.episodes?.length}
              className="rounded-xl border border-white/15 bg-[#0b0d14] px-3.5 py-2.5 font-mono text-xs sm:text-sm font-bold text-white focus:border-sky-500 focus:outline-none"
            >
              {(data?.episodes || []).map((ep) => (
                <option key={ep.number} value={ep.number}>
                  {ep.label} sur {totalEps}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => openTwixtorStudio("twixtor")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-rose-600 hover:from-fuchsia-500 hover:to-rose-500 px-4 py-2.5 text-xs font-extrabold text-white shadow-md shadow-fuchsia-600/20 transition-all"
            >
              <Scissors className="h-4 w-4" />
              Prendre un extrait (Twixtor)
            </button>

            <button
              type="button"
              onClick={() => openTwixtorStudio("full")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-md shadow-emerald-500/20 transition-all"
            >
              <Download className="h-4 w-4" />
              Tout télécharger
            </button>

            <button
              type="button"
              onClick={() => handleFailoverToNextPlayer(liveTimeSec)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] px-3 py-2.5 text-xs font-bold text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5 text-sky-400" />
              Autre lecteur
            </button>

            {user && (
              <span className="hidden xl:inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300">
                <Sparkles className="h-3 w-3" />
                +20 XP
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!hasNextEp}
            onClick={() => hasNextEp && navigateWatch(currentEpNum + 1)}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-35 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/20 transition-all"
          >
            Ép. suivant
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* ALL EPISODES QUICK GRID */}
        {data?.episodes && data.episodes.length > 0 && (
          <section className="rounded-2xl border border-white/10 bg-[#11131c] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-base font-extrabold text-white">
                  Tous les épisodes — {data.activeSeason.label} (
                  {(
                    SHORT_LANG_BADGES[data.activeLang.toLowerCase()] ||
                    data.activeLang.toUpperCase()
                  )}
                  )
                </h2>
                <button
                  type="button"
                  disabled={checkingNewEps}
                  onClick={handleRefreshEpisodesLive}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 transition-colors"
                  title="Synchronisation auto active — cliquez pour vérifier immédiatement les nouvelles sorties"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${checkingNewEps ? "animate-spin" : ""}`}
                  />
                  Auto-Sync Actif
                </button>
              </div>
              <span className="text-xs text-slate-400">
                Raccourcis :{" "}
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">
                  Espace
                </kbd>{" "}
                lecture •{" "}
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">
                  T
                </kbd>{" "}
                Twixtor •{" "}
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono">
                  N/P
                </kbd>{" "}
                épisode
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 gap-2 max-h-72 overflow-y-auto pr-1">
              {data.episodes.map((ep) => {
                const isCurrent = ep.number === currentEpNum;
                return (
                  <button
                    key={ep.number}
                    type="button"
                    onClick={() => navigateWatch(ep.number)}
                    className={`flex items-center justify-center gap-1 rounded-xl py-2.5 px-2 font-mono text-xs font-extrabold transition-all ${
                      isCurrent
                        ? "bg-sky-500 text-slate-950 shadow-md shadow-sky-500/30"
                        : "border border-white/[0.07] bg-[#161926] text-slate-300 hover:border-sky-400/50 hover:text-white"
                    }`}
                  >
                    {isCurrent && <Play className="h-3 w-3 fill-slate-950" />}
                    Ép. {ep.number}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

export default function AnimeWatchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#05060a] flex items-center justify-center">
          <Loader2 className="h-9 w-9 animate-spin text-sky-400" />
        </div>
      }
    >
      <AnimeWatchInner />
    </Suspense>
  );
}
