"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Play,
  Sparkles,
  Star,
  Clock,
  Flame,
  DownloadCloud,
  ChevronRight,
  BookOpen,
  MessageSquare,
  Eye,
  Bot,
  Tv,
} from "lucide-react";
import type {
  AnimeProgressRow,
  AnimeRow,
  CommentRow,
  LatestEpisodeReleaseRow,
  MangaRow,
  ReadingProgressRow,
} from "@/db/schema";
import { MangaCard } from "./MangaCard";
import { AnimeCard } from "./AnimeCard";
import { LatestEpisodesBar } from "./LatestEpisodesBar";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";
import { getReaderToken } from "@/lib/reader-session";
import { useAuth } from "./AuthProvider";

interface HomeShowcaseProps {
  allMangas: MangaRow[];
  allAnimes: AnimeRow[];
  totalAnimesCount?: number;
  recentComments: CommentRow[];
  latestEpisodes?: LatestEpisodeReleaseRow[];
}

type QuickTab =
  | "all"
  | "shonen"
  | "seinen"
  | "manhwa"
  | "couleur"
  | "sushiscan";

export function HomeShowcase({
  allMangas,
  allAnimes,
  totalAnimesCount,
  recentComments,
  latestEpisodes = [],
}: HomeShowcaseProps) {
  const { user } = useAuth();
  const featured = useMemo(() => {
    const list = allMangas.filter((m) => m.isFeatured);
    list.sort((a, b) =>
      a.slug === "jojos-bizarre-adventure"
        ? -1
        : b.slug === "jojos-bizarre-adventure"
        ? 1
        : 0
    );
    return list.length > 0 ? list : allMangas.slice(0, 6);
  }, [allMangas]);

  const aiAddedMangas = useMemo(() => {
    return allMangas
      .filter((m) => m.addedByAi)
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      )
      .slice(0, 12);
  }, [allMangas]);

  const [activeSlide, setActiveSlide] = useState(0);
  const [activeTab, setActiveTab] = useState<QuickTab>("all");
  const [history, setHistory] = useState<ReadingProgressRow[]>([]);
  const [animeHistory, setAnimeHistory] = useState<AnimeProgressRow[]>([]);

  useEffect(() => {
    const token = getReaderToken();
    if (!token && !user) return;
    fetch(`/api/progress?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d: { history?: ReadingProgressRow[] }) => {
        if (d.history) setHistory(d.history.slice(0, 4));
      })
      .catch(() => {});

    fetch(`/api/anime-progress?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d: { history?: AnimeProgressRow[] }) => {
        if (d.history) setAnimeHistory(d.history.slice(0, 4));
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (featured.length <= 1) return;
    const interval = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % featured.length);
    }, 7500);
    return () => clearInterval(interval);
  }, [featured.length]);

  const heroManga = featured[activeSlide] || allMangas[0];

  const filteredGrid = useMemo(() => {
    switch (activeTab) {
      case "shonen":
        return allMangas.filter((m) =>
          m.genres.some((g) => g.toLowerCase().includes("shōnen") || g.toLowerCase().includes("shonen"))
        );
      case "seinen":
        return allMangas.filter((m) =>
          m.genres.some((g) => g.toLowerCase().includes("seinen"))
        );
      case "manhwa":
        return allMangas.filter((m) => m.type.toLowerCase() === "manhwa");
      case "couleur":
        return allMangas.filter(
          (m) =>
            m.type.toLowerCase() === "manhwa" ||
            m.animeSamaEditions?.some((e) =>
              e.label.toLowerCase().includes("couleur")
            )
        );
      case "sushiscan":
        return allMangas.filter((m) => Boolean(m.sushiScanSlug));
      default:
        return allMangas;
    }
  }, [allMangas, activeTab]);

  const topTen = useMemo(() => {
    return [...allMangas]
      .sort((a, b) => b.viewsCount - a.viewsCount)
      .slice(0, 10);
  }, [allMangas]);

  return (
    <div className="space-y-14 pb-8">
      {/* HERO SPOTLIGHT */}
      {heroManga && (
        <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#0b0d14]">
          {/* Background Ink Banner + Dynamic Cover Glow */}
          <div className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero-ink-banner.jpg"
              alt=""
              className="h-full w-full object-cover opacity-35"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={toProxiedImageUrl(
                heroManga.coverUrl,
                detectImageRef(heroManga.coverUrl)
              )}
              alt=""
              className="absolute right-0 top-0 h-full w-1/2 object-cover blur-3xl opacity-20 scale-110"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090a0f] via-[#090a0f]/90 to-[#090a0f]/55" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-transparent to-transparent" />
          </div>

          <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              {/* Left Editorial Info */}
              <div className="lg:col-span-8 space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/20 border border-rose-500/40 px-3 py-1 text-xs font-bold text-rose-300">
                    <Sparkles className="h-3.5 w-3.5 text-rose-400" />À LA UNE •
                    SCANS VF
                  </span>
                  {heroManga.animeSamaOeuvreName && (
                    <span className="rounded-full bg-sky-500/15 border border-sky-400/30 px-2.5 py-1 text-xs font-semibold text-sky-300">
                      Anime-Sama VF
                    </span>
                  )}
                  {heroManga.sushiScanSlug && (
                    <span className="rounded-full bg-orange-500/15 border border-orange-400/30 px-2.5 py-1 text-xs font-semibold text-orange-300">
                      SushiScan VF
                    </span>
                  )}
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                    Scantrad VF
                  </span>
                </div>

                <div className="space-y-2">
                  <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-white leading-[1.08]">
                    {heroManga.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-300">
                    <span className="inline-flex items-center gap-1 font-bold text-amber-400">
                      <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                      {heroManga.ratingAvg} / 5
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="font-semibold text-rose-400">
                      {heroManga.type}
                    </span>
                    <span className="text-slate-600">•</span>
                    <span>{heroManga.author || "Édition VF"}</span>
                    <span className="text-slate-600">•</span>
                    <span className="font-mono text-xs rounded bg-white/[0.08] px-2 py-0.5 text-slate-200">
                      {heroManga.latestChapterLabel}
                    </span>
                  </div>
                </div>

                <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-slate-300 line-clamp-3">
                  {heroManga.synopsis}
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {heroManga.genres.map((genre) => (
                    <Link
                      key={genre}
                      href={`/catalogue?genre=${encodeURIComponent(genre)}`}
                      className="rounded-lg border border-white/10 bg-white/[0.04] hover:border-rose-500/40 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors"
                    >
                      {genre}
                    </Link>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    href={`/manga/${heroManga.slug}/lire?chapter=1`}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-rose-600/30 transition-all hover:-translate-y-0.5"
                  >
                    <Play className="h-4 w-4 fill-white" />
                    Lire le Chapitre 1 VF
                  </Link>
                  <Link
                    href={`/manga/${heroManga.slug}/lire?chapter=latest`}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-3 text-sm font-bold text-rose-200 transition-colors"
                  >
                    <Flame className="h-4 w-4 text-rose-400" />
                    Dernier Chapitre
                  </Link>
                  {allAnimes.some(
                    (a) =>
                      a.slug === heroManga.slug ||
                      a.mangaSlug === heroManga.slug
                  ) && (
                    <Link
                      href={`/anime/${
                        allAnimes.find(
                          (a) =>
                            a.slug === heroManga.slug ||
                            a.mangaSlug === heroManga.slug
                        )!.slug
                      }/regarder`}
                      className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/25 transition-all"
                    >
                      <Tv className="h-4 w-4" />
                      Regarder l&apos;Anime VF
                    </Link>
                  )}
                  <Link
                    href={`/manga/${heroManga.slug}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] px-4 py-3 text-sm font-semibold text-slate-200 transition-colors"
                  >
                    Fiche & Sources VF
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>

                {/* Carousel Selector Thumbnails */}
                <div className="flex items-center gap-2.5 pt-3">
                  {featured.map((item, idx) => (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      className={`relative h-14 w-10 overflow-hidden rounded-lg border-2 transition-all ${
                        idx === activeSlide
                          ? "border-rose-500 scale-110 shadow-lg shadow-rose-600/30"
                          : "border-white/15 opacity-55 hover:opacity-90"
                      }`}
                      title={item.title}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={toProxiedImageUrl(
                          item.coverUrl,
                          detectImageRef(item.coverUrl)
                        )}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Right Crisp Cover Card */}
              <div className="hidden lg:flex lg:col-span-4 justify-end">
                <Link
                  href={`/manga/${heroManga.slug}`}
                  className="group relative w-64 xl:w-72 aspect-[3/4.2] rounded-2xl overflow-hidden border border-white/15 shadow-[0_25px_60px_-15px_rgba(225,29,72,0.35)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={toProxiedImageUrl(
                      heroManga.coverUrl,
                      detectImageRef(heroManga.coverUrl)
                    )}
                    alt={heroManga.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400">
                      <Eye className="h-3.5 w-3.5" />
                      {heroManga.viewsCount.toLocaleString("fr-FR")} lectures VF
                    </span>
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-14">
        {/* REPRENDRE LA LECTURE (IF HISTORY EXISTS) */}
        {history.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Clock className="h-5 w-5 text-rose-500" />
                <h2 className="font-display text-xl font-extrabold text-white">
                  Reprendre ma lecture VF
                </h2>
              </div>
              <Link
                href="/bibliotheque"
                className="text-xs font-semibold text-rose-400 hover:text-rose-300"
              >
                Voir tout l&apos;historique →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {history.map((item) => {
                const pct = Math.min(
                  100,
                  Math.round(
                    (Math.max(1, item.pageIndex) /
                      Math.max(1, item.totalPages)) *
                      100
                  )
                );
                return (
                  <Link
                    key={`${item.mangaSlug}-${item.chapterId}`}
                    href={`/manga/${item.mangaSlug}/lire?source=${encodeURIComponent(
                      item.source
                    )}&edition=${encodeURIComponent(
                      item.editionId
                    )}&chapter=${encodeURIComponent(item.chapterId)}&page=${
                      item.pageIndex
                    }`}
                    className="group flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#11131c] hover:border-rose-500/50 p-3 transition-all"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={toProxiedImageUrl(
                        item.mangaCover,
                        detectImageRef(item.mangaCover)
                      )}
                      alt={item.mangaTitle}
                      className="h-20 w-14 rounded-lg object-cover shrink-0 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <span className="inline-block rounded bg-rose-600/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-300 uppercase">
                        {item.source === "animesama"
                          ? "Anime-Sama"
                          : item.source === "sushiscan"
                          ? "SushiScan"
                          : "Scantrad"}
                      </span>
                      <h3 className="font-display text-sm font-bold text-white truncate group-hover:text-rose-400 transition-colors">
                        {item.mangaTitle}
                      </h3>
                      <p className="font-mono text-xs text-slate-400 truncate">
                        {item.chapterLabel} • Page {item.pageIndex}/
                        {item.totalPages}
                      </p>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-rose-500 transition-all"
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

        {/* REPRENDRE MES ANIMES (IF WATCH HISTORY EXISTS) */}
        {animeHistory.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Tv className="h-5 w-5 text-sky-400" />
                <h2 className="font-display text-xl font-extrabold text-white">
                  Reprendre mes Épisodes d&apos;Animes
                </h2>
              </div>
              <Link
                href="/bibliotheque"
                className="text-xs font-semibold text-sky-400 hover:text-sky-300"
              >
                Voir tout l&apos;historique →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {animeHistory.map((item) => {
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
                    key={`ah-${item.animeSlug}`}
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
                      <span className="inline-block rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 uppercase">
                        ANIME • {item.lang}
                      </span>
                      <h3 className="font-display text-sm font-bold text-white truncate group-hover:text-sky-400 transition-colors">
                        {item.animeTitle}
                      </h3>
                      <p className="font-mono text-xs text-slate-400 truncate">
                        {item.seasonLabel} • {item.episodeLabel}
                      </p>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-sky-500 transition-all"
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

        {/* AUTO-ADDED LATEST ANIME EPISODES (VO & VF) */}
        <LatestEpisodesBar initialEpisodes={latestEpisodes} />

        {/* ANIMES EN STREAMING VF & VO SHOWCASE */}
        {allAnimes.length > 0 && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-sky-400">
                  <Tv className="h-3.5 w-3.5" />
                  アニメ配信 • LECTEURS VF & VO SANS PUB
                </span>
                <h2 className="font-display text-2xl font-extrabold text-white">
                  Animes en Streaming VF & VO
                </h2>
              </div>
              <Link
                href="/animes"
                className="inline-flex items-center gap-1 text-xs font-bold text-sky-400 hover:text-sky-300 transition-colors"
              >
                Voir tous les Animes ({totalAnimesCount ?? allAnimes.length}+)
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {allAnimes.slice(0, 12).map((anime, idx) => (
                <AnimeCard
                  key={anime.slug}
                  anime={anime}
                  rank={idx < 6 ? idx + 1 : undefined}
                />
              ))}
            </div>
          </section>
        )}

        {/* TOP 10 TENDANCES VF */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-rose-400">
                人気ランキング • TOP 10 SEMAINE
              </span>
              <h2 className="font-display text-2xl font-extrabold text-white">
                Les Scans VF les Plus Lus
              </h2>
            </div>
            <Link
              href="/catalogue?sort=populaire"
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-rose-400 transition-colors"
            >
              Classement complet
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {topTen.map((manga, index) => (
              <MangaCard key={manga.slug} manga={manga} rank={index + 1} />
            ))}
          </div>
        </section>

        {/* MULTI-SITE IMPORT BANNER */}
        <section className="relative overflow-hidden rounded-2xl border border-rose-500/30 bg-gradient-to-r from-[#171221] via-[#131726] to-[#101c26] p-6 sm:p-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-sky-500/15 border border-sky-400/35 px-3 py-1 text-xs font-bold text-sky-300">
                <Tv className="h-3.5 w-3.5" />
                STREAMING ANIME TWIXTOR & SCANS VF SANS PUB
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                Un anime ou un manga manque à l&apos;appel ? Importez-le en 1 clic
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Le catalogue s&apos;enrichit automatiquement toutes les 3h (Mangas
                VF) et 12h (Animes VF/VOSTFR), et vous pouvez aussi importer
                instantanément n&apos;importe quelle série.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                href="/animes?import=1"
                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-5 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/25 transition-all"
              >
                <Tv className="h-4 w-4" />
                Importer un Anime
              </Link>
              <Link
                href="/catalogue?import=1"
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-rose-600/25 transition-all"
              >
                <DownloadCloud className="h-4 w-4" />
                Importer un Manga VF
              </Link>
            </div>
          </div>
        </section>

        {/* CATALOGUE INTERACTIF PAR CATÉGORIE */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-sky-400">
                最新スキャン • BIBLIOTHÈQUE VF
              </span>
              <h2 className="font-display text-2xl font-extrabold text-white">
                Explorer les Séries & Éditions VF
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "Tous" },
                  { id: "shonen", label: "Shōnen" },
                  { id: "seinen", label: "Seinen" },
                  { id: "manhwa", label: "Manhwa / Webtoon" },
                  { id: "couleur", label: "Scans Couleur VF" },
                  { id: "sushiscan", label: "Sorties Hebdo SushiScan" },
                ] as Array<{ id: QuickTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                    activeTab === tab.id
                      ? "bg-rose-600 text-white shadow-md shadow-rose-600/25"
                      : "bg-[#131622] text-slate-300 border border-white/[0.08] hover:border-rose-500/40 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {filteredGrid.map((manga) => (
              <MangaCard key={manga.slug} manga={manga} />
            ))}
          </div>

          <div className="flex justify-center pt-2">
            <Link
              href="/catalogue"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#131622] hover:border-rose-500/50 px-6 py-3 text-sm font-bold text-white transition-colors"
            >
              <BookOpen className="h-4 w-4 text-rose-400" />
              Ouvrir tout le Catalogue & Filtres avancés
            </Link>
          </div>
        </section>

        {/* DERNIERS AVIS COMMUNAUTÉ VF */}
        {recentComments.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-rose-400" />
              <h2 className="font-display text-xl font-extrabold text-white">
                Discussions Récentes de la Communauté VF
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {recentComments.slice(0, 6).map((c) => (
                <Link
                  key={c.id}
                  href={`/manga/${c.mangaSlug}`}
                  className="flex flex-col justify-between rounded-xl border border-white/[0.07] bg-[#11131c] hover:border-rose-500/40 p-4 gap-3 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white"
                          style={{ backgroundColor: c.avatarColor }}
                        >
                          {c.authorName.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="text-xs font-bold text-slate-200">
                          {c.authorName}
                        </span>
                      </div>
                      <span className="rounded bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-rose-300">
                        {c.mangaSlug}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300 line-clamp-3">
                      {c.isSpoiler
                        ? "⚠️ Commentaire masqué contenant un spoiler — cliquez pour voir sur la fiche."
                        : c.content}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-white/[0.05]">
                    <span>{c.chapterLabel || "Discussion générale"}</span>
                    <span>♥ {c.likes}</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
