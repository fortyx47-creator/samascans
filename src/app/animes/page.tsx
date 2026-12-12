"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Tv,
  Play,
  DownloadCloud,
  Loader2,
  Filter,
  RotateCcw,
  Sparkles,
  Clock,
  Star,
  BookOpen,
} from "lucide-react";
import type { AnimeProgressRow, AnimeRow } from "@/db/schema";
import type { ExternalAnimeResult } from "@/lib/anime-sources";
import { AnimeCard } from "@/components/AnimeCard";
import { LatestEpisodesBar } from "@/components/LatestEpisodesBar";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";
import { getReaderToken } from "@/lib/reader-session";
import { useAuth } from "@/components/AuthProvider";

const ANIME_GENRES = [
  "all",
  "Action",
  "Aventure",
  "Shōnen",
  "Seinen",
  "Fantastique",
  "Dark Fantasy",
  "Surnaturel",
  "Science-Fiction",
  "Comédie",
  "Sport",
  "Psychologique",
  "Mystère",
];

function AnimesCatalogueInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const initialImportOpen = searchParams.get("import") === "1";
  const initialGenre = searchParams.get("genre") || "all";

  const [animes, setAnimes] = useState<AnimeRow[]>([]);
  const [watchHistory, setWatchHistory] = useState<AnimeProgressRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [langFilter, setLangFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [genreFilter, setGenreFilter] = useState(initialGenre);
  const [letterFilter, setLetterFilter] = useState("all");
  const [sortBy, setSortBy] = useState("populaire");
  const [visibleCount, setVisibleCount] = useState(48);

  // External Anime Importer
  const [importOpen, setImportOpen] = useState(initialImportOpen);
  const [extQuery, setExtQuery] = useState("");
  const [extResults, setExtResults] = useState<ExternalAnimeResult[]>([]);
  const [extLoading, setExtLoading] = useState(false);
  const [importingSlug, setImportingSlug] = useState<string | null>(null);

  useEffect(() => {
    setImportOpen(searchParams.get("import") === "1");
    const g = searchParams.get("genre");
    if (g) setGenreFilter(g);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/animes")
      .then((r) => r.json())
      .then((d: { animes?: AnimeRow[] }) => {
        if (active) setAnimes(d.animes || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    const token = getReaderToken();
    if (token || user) {
      fetch(`/api/anime-progress?token=${encodeURIComponent(token)}`)
        .then((r) => r.json())
        .then((d: { history?: AnimeProgressRow[] }) => {
          if (active && d.history) setWatchHistory(d.history.slice(0, 4));
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [user]);

  const featuredAnime = useMemo(() => {
    return animes.find((a) => a.isFeatured) || animes[0] || null;
  }, [animes]);

  const filteredAnimes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = animes.filter((a) => {
      if (q) {
        const hay = `${a.title} ${a.altTitles || ""} ${a.studio || ""} ${(
          a.genres || []
        ).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (langFilter === "vf" && !a.hasVf) return false;
      if (langFilter === "vostfr" && !a.hasVostfr) return false;
      if (
        statusFilter !== "all" &&
        a.status.toLowerCase() !== statusFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        genreFilter !== "all" &&
        !a.genres.some((g) => g.toLowerCase() === genreFilter.toLowerCase())
      ) {
        return false;
      }
      if (letterFilter !== "all") {
        const firstChar = (a.title || "")
          .trim()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .charAt(0)
          .toUpperCase();
        if (letterFilter === "#") {
          if (/[A-Z]/.test(firstChar)) return false;
        } else if (firstChar !== letterFilter) {
          return false;
        }
      }
      return true;
    });

    if (sortBy === "az") {
      list.sort((a, b) => a.title.localeCompare(b.title, "fr"));
    } else if (sortBy === "note") {
      list.sort(
        (a, b) =>
          parseFloat(b.ratingAvg || "0") - parseFloat(a.ratingAvg || "0")
      );
    } else {
      list.sort((a, b) => b.viewsCount - a.viewsCount);
    }

    return list;
  }, [
    animes,
    query,
    langFilter,
    statusFilter,
    genreFilter,
    letterFilter,
    sortBy,
  ]);

  useEffect(() => {
    setVisibleCount(48);
  }, [query, langFilter, statusFilter, genreFilter, letterFilter, sortBy]);

  const handleExternalSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const target = extQuery.trim() || query.trim();
    if (target.length < 2) return;
    if (!extQuery.trim() && query.trim()) setExtQuery(query.trim());

    setExtLoading(true);
    try {
      const res = await fetch(
        `/api/animes/import?q=${encodeURIComponent(target)}`
      );
      const data = (await res.json()) as { results?: ExternalAnimeResult[] };
      setExtResults(data.results || []);
    } catch {
      setExtResults([]);
    } finally {
      setExtLoading(false);
    }
  };

  const handleImportAnime = async (slug: string) => {
    setImportingSlug(slug);
    try {
      const res = await fetch("/api/animes/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const data = (await res.json()) as { anime?: AnimeRow };
      if (data.anime?.slug) {
        router.push(`/anime/${data.anime.slug}`);
      }
    } finally {
      setImportingSlug(null);
    }
  };

  const resetFilters = () => {
    setQuery("");
    setLangFilter("all");
    setStatusFilter("all");
    setGenreFilter("all");
    setLetterFilter("all");
    setSortBy("populaire");
    setVisibleCount(48);
  };

  return (
    <div className="pb-12 space-y-10">
      {/* ANIME HERO BANNER */}
      {featuredAnime && (
        <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#090c16]">
          <div className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={toProxiedImageUrl(
                featuredAnime.bannerUrl || featuredAnime.coverUrl,
                detectImageRef(featuredAnime.bannerUrl || featuredAnime.coverUrl)
              )}
              alt=""
              className="h-full w-full object-cover blur-2xl opacity-25 scale-110"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090a0f] via-[#090a0f]/90 to-[#090a0f]/55" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-transparent to-transparent" />
          </div>

          <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-12">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="space-y-4 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-1 text-xs font-extrabold text-emerald-200">
                    <Tv className="h-3.5 w-3.5 text-emerald-400" />
                    LECTEUR TAMPON CONTINU 100% • SANS PUB
                  </span>
                  <span className="rounded-full bg-rose-600 px-2.5 py-1 font-mono text-xs font-bold text-white">
                    VF DISPONIBLE
                  </span>
                  <span className="rounded-full bg-indigo-600 px-2.5 py-1 font-mono text-xs font-bold text-white">
                    LECTEURS VO & VOSTFR
                  </span>
                </div>

                <h1 className="font-display text-3xl sm:text-5xl font-black text-white tracking-tight">
                  Animes en Streaming VF & VO
                </h1>

                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  Choisissez librement entre nos{" "}
                  <strong className="text-emerald-300">
                    Lecteurs Originaux AVEC Tampon
                  </strong>{" "}
                  (pré-chargement continu à 100 % en 1080p sans coupure), nos{" "}
                  <strong className="text-sky-300">
                    Lecteurs Originaux SANS Tampon
                  </strong>{" "}
                  (Vidmoly, Uqload, VOE, VK, Earnvids) et le{" "}
                  <strong className="text-white">
                    Téléchargement Direct d&apos;Épisodes
                  </strong>{" "}
                  en VF et VOSTFR.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    href={`/anime/${featuredAnime.slug}/regarder?lang=vf`}
                    className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/25 transition-all"
                  >
                    <Play className="h-4 w-4 fill-slate-950" />
                    Regarder en VF
                  </Link>
                  <Link
                    href={`/anime/${featuredAnime.slug}/regarder?lang=vo`}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-600/25 transition-all"
                  >
                    <Play className="h-4 w-4 fill-white" />
                    Regarder en VO
                  </Link>
                  <button
                    type="button"
                    onClick={() => setImportOpen((v) => !v)}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-4 py-3 text-sm font-bold text-white transition-colors"
                  >
                    <DownloadCloud className="h-4 w-4 text-sky-400" />
                    {importOpen
                      ? "Masquer l'importateur d'Animes"
                      : "Importer n'importe quel Anime"}
                  </button>
                </div>
              </div>

              {/* Featured Anime Quick Card */}
              <Link
                href={`/anime/${featuredAnime.slug}`}
                className="hidden lg:flex items-center gap-4 rounded-2xl border border-white/15 bg-[#11131c]/90 backdrop-blur-md p-4 max-w-sm hover:border-sky-400/50 transition-all"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={toProxiedImageUrl(
                    featuredAnime.coverUrl,
                    detectImageRef(featuredAnime.coverUrl)
                  )}
                  alt={featuredAnime.title}
                  className="h-32 w-22 rounded-xl object-cover shrink-0"
                />
                <div className="space-y-1.5 min-w-0">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400">
                    <Star className="h-3.5 w-3.5 fill-amber-400" />
                    {featuredAnime.ratingAvg} • {featuredAnime.studio}
                  </span>
                  <h2 className="font-display text-lg font-extrabold text-white truncate">
                    {featuredAnime.title}
                  </h2>
                  <p className="text-xs text-slate-400 line-clamp-2">
                    {featuredAnime.synopsis}
                  </p>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-sky-400">
                    {featuredAnime.episodesInfo} →
                  </span>
                </div>
              </Link>
            </div>
          </div>
        </section>
      )}

      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
        {/* LIVE ANIME IMPORTER PANEL */}
        {importOpen && (
          <section className="rounded-2xl border border-sky-500/35 bg-gradient-to-br from-[#0f1728] via-[#111422] to-[#11131c] p-5 sm:p-6 space-y-5 shadow-xl">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-400">
                <Sparkles className="h-3.5 w-3.5" />
                Connecteur Streaming Anime-Sama Live
              </div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Importer n&apos;importe quel Anime en VF / VOSTFR
              </h2>
              <p className="text-xs sm:text-sm text-slate-300">
                Essayez par exemple :{" "}
                {["Steins;Gate", "Gurren Lagann", "Tokyo Ghoul", "Black Clover", "Fairy Tail", "Dr Stone"].map(
                  (ex, i) => (
                    <span key={ex}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => setExtQuery(ex)}
                        className="underline text-sky-300 hover:text-white"
                      >
                        {ex}
                      </button>
                    </span>
                  )
                )}
              </p>
            </div>

            <form
              onSubmit={handleExternalSearch}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={extQuery}
                  onChange={(e) => setExtQuery(e.target.value)}
                  placeholder="Titre de l'anime à ajouter (Steins;Gate, Evangelion, Re:Zero, Overlord...)"
                  className="w-full rounded-xl border border-white/15 bg-[#090a0f] pl-10 pr-4 py-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={extLoading || extQuery.trim().length < 2}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-6 py-3 text-sm font-extrabold text-slate-950 transition-colors"
              >
                {extLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <DownloadCloud className="h-4 w-4" />
                )}
                Chercher l&apos;Anime
              </button>
            </form>

            {extResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                {extResults.map((ext) => {
                  const busy = importingSlug === ext.slug;
                  return (
                    <button
                      key={ext.slug}
                      type="button"
                      disabled={Boolean(importingSlug)}
                      onClick={() => handleImportAnime(ext.slug)}
                      className="flex items-center gap-3.5 text-left rounded-xl border border-white/10 bg-[#11131c] hover:border-sky-400/60 p-3 transition-all disabled:opacity-60"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={toProxiedImageUrl(
                          ext.coverUrl,
                          detectImageRef(ext.coverUrl)
                        )}
                        alt={ext.title}
                        className="h-20 w-14 rounded-lg object-cover shrink-0 bg-slate-800"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <span className="inline-block rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                          Anime VF / VOSTFR
                        </span>
                        <h3 className="font-display text-sm font-bold text-white truncate">
                          {ext.title}
                        </h3>
                        <p className="text-xs text-slate-400 truncate">
                          {busy
                            ? "Importation des saisons..."
                            : "Cliquer pour ajouter & regarder"}
                        </p>
                      </div>
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin text-sky-400 shrink-0" />
                      ) : (
                        <Play className="h-4 w-4 text-sky-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* RESUME WATCHING ANIME EPISODES */}
        {watchHistory.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-sky-400" />
                <h2 className="font-display text-xl font-extrabold text-white">
                  Reprendre mes épisodes d&apos;Animes
                </h2>
              </div>
              <Link
                href="/bibliotheque"
                className="text-xs font-bold text-sky-400 hover:text-sky-300"
              >
                Tout mon historique →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {watchHistory.map((item) => {
                const pct = Math.min(
                  100,
                  Math.round(
                    (Math.max(1, item.episodeNumber) /
                      Math.max(1, item.totalEpisodes)) *
                      100
                  )
                );
                return (
                  <Link
                    key={item.animeSlug}
                    href={`/anime/${item.animeSlug}/regarder?season=${encodeURIComponent(
                      item.seasonFolder
                    )}&lang=${encodeURIComponent(item.lang)}&ep=${
                      item.episodeNumber
                    }`}
                    className="group flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#11131c] hover:border-sky-400/50 p-3 transition-all"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={toProxiedImageUrl(
                        item.animeCover,
                        detectImageRef(item.animeCover)
                      )}
                      alt={item.animeTitle}
                      className="h-20 w-14 rounded-lg object-cover shrink-0 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 uppercase">
                          {item.lang}
                        </span>
                        <span className="text-[10px] text-slate-400 truncate">
                          {item.seasonLabel}
                        </span>
                      </div>
                      <h3 className="font-display text-sm font-bold text-white truncate group-hover:text-sky-400">
                        {item.animeTitle}
                      </h3>
                      <p className="font-mono text-xs text-slate-300">
                        {item.episodeLabel} / {item.totalEpisodes}
                      </p>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-sky-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* AUTO-ADDED LATEST ANIME EPISODES */}
        <LatestEpisodesBar />

        {/* FILTER CONTROLS */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#11131c] p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un anime (titre, studio, genre)..."
                className="w-full rounded-xl border border-white/10 bg-[#0b0d14] pl-9 pr-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">Toutes langues (VF & VO)</option>
              <option value="vf">Doublage VF disponible</option>
              <option value="vostfr">Version Originale (VO / VOSTFR)</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">Tous les statuts</option>
              <option value="En cours">En cours</option>
              <option value="Terminé">Terminé</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2.5 text-sm text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="populaire">Trier : Popularité</option>
              <option value="note">Trier : Meilleures notes</option>
              <option value="az">Trier : Ordre A-Z</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 mr-1">
              <Filter className="h-3.5 w-3.5 text-sky-400" />
              Genres :
            </span>
            {ANIME_GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGenreFilter(g)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  genreFilter.toLowerCase() === g.toLowerCase()
                    ? "bg-sky-500 text-slate-950 font-bold"
                    : "bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]"
                }`}
              >
                {g === "all" ? "Tous" : g}
              </button>
            ))}

            {(query ||
              langFilter !== "all" ||
              statusFilter !== "all" ||
              genreFilter !== "all" ||
              letterFilter !== "all") && (
              <button
                type="button"
                onClick={resetFilters}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                Réinitialiser
              </button>
            )}
          </div>

          {/* A-Z QUICK LETTER BAR */}
          <div className="flex flex-wrap items-center gap-1 border-t border-white/[0.06] pt-3">
            {["all", "#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")].map(
              (ltr) => (
                <button
                  key={ltr}
                  type="button"
                  onClick={() => setLetterFilter(ltr)}
                  className={`min-w-7 rounded-md px-2 py-1 font-mono text-[11px] font-bold transition-colors ${
                    letterFilter === ltr
                      ? "bg-indigo-600 text-white shadow"
                      : "bg-white/[0.03] text-slate-400 hover:bg-white/[0.09] hover:text-white"
                  }`}
                >
                  {ltr === "all" ? "A–Z" : ltr}
                </button>
              )
            )}
          </div>
        </section>

        {/* ANIME GRID */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
            <p className="text-sm text-slate-400">
              Chargement du catalogue Animes VF & VO...
            </p>
          </div>
        ) : filteredAnimes.length > 0 ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-300">
                Affichage de{" "}
                <span className="font-mono font-bold text-sky-400">
                  {Math.min(visibleCount, filteredAnimes.length)}
                </span>{" "}
                sur{" "}
                <span className="font-mono font-bold text-white">
                  {filteredAnimes.length}
                </span>{" "}
                anime{filteredAnimes.length > 1 ? "s" : ""} disponible
                {filteredAnimes.length > 1 ? "s" : ""} en streaming VF & VO
              </p>
              <Link
                href="/catalogue"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400 hover:text-rose-300"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Voir aussi les Scans Mangas VF →
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {filteredAnimes.slice(0, visibleCount).map((anime) => (
                <AnimeCard key={anime.slug} anime={anime} />
              ))}
            </div>

            {visibleCount < filteredAnimes.length && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 48)}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-6 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/25 transition-all"
                >
                  Afficher 48 animes de plus (
                  {filteredAnimes.length - visibleCount} restants)
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filteredAnimes.length)}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#131622] hover:border-sky-400/50 px-5 py-3 text-sm font-bold text-slate-200 transition-colors"
                >
                  Tout afficher ({filteredAnimes.length})
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#11131c] p-10 text-center space-y-4">
            <p className="font-display text-lg font-bold text-white">
              Aucun anime local ne correspond à « {query || "ce filtre"} »
            </p>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Importez-le en direct depuis le catalogue complet Anime-Sama en un
              clic !
            </p>
            <button
              type="button"
              onClick={() => {
                setImportOpen(true);
                if (query.trim()) setExtQuery(query.trim());
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-5 py-2.5 text-sm font-extrabold text-slate-950"
            >
              <DownloadCloud className="h-4 w-4" />
              Importer « {query || "un anime"} » maintenant
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AnimesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
        </div>
      }
    >
      <AnimesCatalogueInner />
    </Suspense>
  );
}
