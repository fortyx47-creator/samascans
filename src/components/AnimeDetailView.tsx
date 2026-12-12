"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Play,
  Tv,
  Bookmark,
  Star,
  Eye,
  BookOpen,
  Clock,
  Loader2,
  MessageSquare,
  Heart,
  AlertTriangle,
  Award,
  UserPlus,
  Bot,
  Check,
  Download,
  Scissors,
  Globe,
  RefreshCw,
} from "lucide-react";
import type {
  AnimeBookmarkRow,
  AnimeProgressRow,
  AnimeRow,
  AnimeSeasonItem,
  CommentRow,
} from "@/db/schema";
import type {
  AnimeEpisodeItem,
  AnimeLangOption,
} from "@/lib/anime-sources";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";
import {
  getReaderPseudo,
  getReaderToken,
  setReaderPseudo,
} from "@/lib/reader-session";
import { useAuth } from "./AuthProvider";
import { UserAvatar } from "./UserAvatar";

interface AnimeDetailViewProps {
  anime: AnimeRow;
  linkedManga: { slug: string; title: string } | null;
  initialComments: CommentRow[];
}

export function AnimeDetailView({
  anime,
  linkedManga,
  initialComments,
}: AnimeDetailViewProps) {
  const { user, openAuthModal, refreshUser } = useAuth();

  const seasons: AnimeSeasonItem[] =
    anime.seasons && anime.seasons.length > 0
      ? anime.seasons
      : [{ id: "saison1", label: "Saison 1", folder: "saison1" }];

  const [selectedSeason, setSelectedSeason] = useState<AnimeSeasonItem>(
    seasons[0]
  );
  const [selectedLang, setSelectedLang] = useState<string>(
    anime.hasVf ? "vf" : "vostfr"
  );
  const [availableLangs, setAvailableLangs] = useState<AnimeLangOption[]>([]);
  const [episodes, setEpisodes] = useState<AnimeEpisodeItem[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(true);
  const [refreshCount, setRefreshCount] = useState(0);

  const [progress, setProgress] = useState<AnimeProgressRow | null>(null);
  const [bookmarkStatus, setBookmarkStatus] = useState<string | null>(null);
  const [savingBookmark, setSavingBookmark] = useState(false);

  // Comments
  const [commentsList, setCommentsList] =
    useState<CommentRow[]>(initialComments);
  const [pseudo, setPseudo] = useState("Nakama_VF");
  const [commentText, setCommentText] = useState("");
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<number, boolean>
  >({});

  const commentKey = `anime:${anime.slug}`;

  useEffect(() => {
    setPseudo(user ? user.displayName : getReaderPseudo());
    const token = getReaderToken();
    if (!token && !user) return;

    fetch(
      `/api/anime-progress?token=${encodeURIComponent(
        token
      )}&slug=${encodeURIComponent(anime.slug)}`
    )
      .then((r) => r.json())
      .then((d: { progress?: AnimeProgressRow | null }) => {
        setProgress(d.progress || null);
      })
      .catch(() => {});

    fetch(
      `/api/anime-bookmarks?token=${encodeURIComponent(
        token
      )}&slug=${encodeURIComponent(anime.slug)}`
    )
      .then((r) => r.json())
      .then((d: { bookmark?: AnimeBookmarkRow | null }) => {
        setBookmarkStatus(d.bookmark ? d.bookmark.listStatus : null);
      })
      .catch(() => {});
  }, [anime.slug, user]);

  useEffect(() => {
    let active = true;
    setLoadingEpisodes(true);

    fetch(
      `/api/animes/${encodeURIComponent(
        anime.slug
      )}/episodes?season=${encodeURIComponent(
        selectedSeason.folder
      )}&lang=${encodeURIComponent(selectedLang)}${
        refreshCount > 0 ? "&refresh=1" : ""
      }`
    )
      .then((r) => r.json())
      .then(
        (d: {
          activeLang?: string;
          availableLangs?: AnimeLangOption[];
          episodes?: AnimeEpisodeItem[];
        }) => {
          if (!active) return;
          setEpisodes(d.episodes || []);
          setAvailableLangs(d.availableLangs || []);
          if (d.activeLang && d.activeLang !== selectedLang) {
            setSelectedLang(d.activeLang);
          }
        }
      )
      .catch(() => {
        if (active) setEpisodes([]);
      })
      .finally(() => {
        if (active) setLoadingEpisodes(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anime.slug, selectedSeason.folder, selectedLang, refreshCount]);

  const handleBookmarkChange = async (status: string) => {
    const token = getReaderToken();
    if (!token && !user) return;
    setSavingBookmark(true);
    try {
      if (status === "remove") {
        await fetch(
          `/api/anime-bookmarks?token=${encodeURIComponent(
            token
          )}&slug=${encodeURIComponent(anime.slug)}`,
          { method: "DELETE" }
        );
        setBookmarkStatus(null);
      } else {
        await fetch("/api/anime-bookmarks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            animeSlug: anime.slug,
            listStatus: status,
          }),
        });
        setBookmarkStatus(status);
      }
      if (user) refreshUser();
    } finally {
      setSavingBookmark(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (commentText.trim().length < 2) return;
    setSubmittingComment(true);
    setReaderPseudo(pseudo);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mangaSlug: commentKey,
          chapterLabel: `${selectedSeason.label} (${selectedLang.toUpperCase()})`,
          authorName: pseudo,
          content: commentText.trim(),
          isSpoiler: commentSpoiler,
        }),
      });
      const data = (await res.json()) as { comment?: CommentRow };
      if (data.comment) {
        setCommentsList((prev) => [data.comment!, ...prev]);
        setCommentText("");
        setCommentSpoiler(false);
        if (user) refreshUser();
      }
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleLikeComment = async (id: number) => {
    setCommentsList((prev) =>
      prev.map((c) => (c.id === id ? { ...c, likes: c.likes + 1 } : c))
    );
    await fetch("/api/comments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => {});
  };

  const coverSrc = toProxiedImageUrl(
    anime.coverUrl,
    detectImageRef(anime.coverUrl)
  );
  const bannerSrc = anime.bannerUrl
    ? toProxiedImageUrl(anime.bannerUrl, detectImageRef(anime.bannerUrl))
    : coverSrc;

  return (
    <div className="pb-12 space-y-10">
      {/* HERO HEADER */}
      <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#0a0d17]">
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bannerSrc}
            alt=""
            className={`h-full w-full object-cover ${
              anime.bannerUrl
                ? "opacity-30 scale-105"
                : "blur-3xl opacity-20 scale-110"
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/85 to-[#090a0f]/60" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="flex flex-col md:flex-row gap-7 items-start">
            <div className="w-44 sm:w-56 shrink-0 mx-auto md:mx-0 rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-[#141724]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coverSrc}
                alt={anime.title}
                className="w-full aspect-[3/4.2] object-cover"
              />
            </div>

            <div className="flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-sky-500 px-2.5 py-0.5 font-mono text-xs font-extrabold text-slate-950">
                  <Tv className="h-3.5 w-3.5" />
                  ANIME STREAMING
                </span>
                {anime.hasVf && (
                  <span className="rounded-md bg-rose-600 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                    VF
                  </span>
                )}
                {anime.hasVostfr && (
                  <span className="rounded-md bg-indigo-600 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                    VO / VOSTFR
                  </span>
                )}
                {anime.latestEpisodeLabel && (
                  <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-300">
                    ⚡ {anime.latestEpisodeLabel}
                  </span>
                )}
                <span className="rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-xs font-semibold text-slate-200">
                  {anime.status}
                </span>
                {anime.releaseYear && (
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-xs text-slate-300">
                    {anime.releaseYear}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {anime.ratingAvg}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <Eye className="h-3.5 w-3.5" />
                  {anime.viewsCount.toLocaleString("fr-FR")} vues
                </span>
              </div>

              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-black text-white tracking-tight">
                  {anime.title}
                </h1>
                {anime.altTitles && (
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Titres alternatifs : {anime.altTitles}
                  </p>
                )}
                {anime.studio && (
                  <p className="text-xs sm:text-sm text-sky-400 font-semibold mt-1">
                    Studio d&apos;animation : {anime.studio}
                  </p>
                )}
              </div>

              <p className="text-sm sm:text-base leading-relaxed text-slate-300 max-w-3xl">
                {anime.synopsis}
              </p>



              <div className="flex flex-wrap gap-1.5">
                {anime.genres.map((g) => (
                  <Link
                    key={g}
                    href={`/animes?genre=${encodeURIComponent(g)}`}
                    className="rounded-lg border border-white/10 bg-white/[0.05] hover:border-sky-400/40 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors"
                  >
                    {g}
                  </Link>
                ))}
              </div>

              {/* CTA ROW */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {anime.hasVf && (
                  <Link
                    href={`/anime/${anime.slug}/regarder?season=${encodeURIComponent(
                      selectedSeason.folder
                    )}&lang=vf&ep=1`}
                    className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/30 transition-all"
                  >
                    <Play className="h-4 w-4 fill-slate-950" />
                    Regarder en VF
                  </Link>
                )}

                <Link
                  href={`/anime/${anime.slug}/regarder?season=${encodeURIComponent(
                    selectedSeason.folder
                  )}&lang=vo&ep=1`}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-5 py-3 text-sm font-extrabold text-white shadow-lg shadow-indigo-600/30 transition-all"
                >
                  <Globe className="h-4 w-4" />
                  Regarder en VO
                </Link>

                {progress && (
                  <Link
                    href={`/anime/${anime.slug}/regarder?season=${encodeURIComponent(
                      progress.seasonFolder
                    )}&lang=${encodeURIComponent(progress.lang)}&ep=${
                      progress.episodeNumber
                    }`}
                    className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-3 text-sm font-bold text-emerald-200 transition-colors"
                  >
                    <Clock className="h-4 w-4 text-emerald-400" />
                    Reprendre : {progress.seasonLabel} • {progress.episodeLabel} (
                    {progress.lang.toUpperCase()})
                  </Link>
                )}

                {linkedManga && (
                  <Link
                    href={`/manga/${linkedManga.slug}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-500/45 bg-rose-600/15 hover:bg-rose-600/25 px-4 py-3 text-sm font-bold text-rose-200 transition-colors"
                  >
                    <BookOpen className="h-4 w-4 text-rose-400" />
                    Lire le Manga / Scans VF
                  </Link>
                )}

                <div className="relative inline-flex items-center">
                  <Bookmark className="pointer-events-none absolute left-3 h-4 w-4 text-sky-400" />
                  <select
                    disabled={savingBookmark}
                    value={bookmarkStatus || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) handleBookmarkChange(val);
                    }}
                    className="rounded-xl border border-white/15 bg-[#151826] pl-9 pr-4 py-3 text-sm font-semibold text-slate-200 focus:border-sky-400 focus:outline-none cursor-pointer"
                  >
                    <option value="" disabled>
                      + Ajouter à mes Animes
                    </option>
                    <option value="favori">★ Anime Favori</option>
                    <option value="en_cours">📺 En cours de visionnage</option>
                    <option value="a_voir">🔖 À regarder plus tard</option>
                    <option value="termine">✅ Anime terminé</option>
                    {bookmarkStatus && (
                      <option value="remove">✕ Retirer de ma liste</option>
                    )}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-10">
        {/* SEASONS, LANGUAGE & EPISODES SELECTOR */}
        <section className="rounded-2xl border border-white/10 bg-[#11131c] p-5 sm:p-6 space-y-6">
          {/* Season Selector */}
          <div className="space-y-2.5 border-b border-white/[0.08] pb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-sky-400">
              Choisir une Saison / Saga / Film ({seasons.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {seasons.map((s) => {
                const active = s.folder === selectedSeason.folder;
                return (
                  <button
                    key={s.folder}
                    type="button"
                    onClick={() => setSelectedSeason(s)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                      active
                        ? "bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/25"
                        : "border border-white/10 bg-[#171b29] text-slate-300 hover:border-sky-400/40 hover:text-white"
                    }`}
                  >
                    {active && <Check className="h-3.5 w-3.5" />}
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Language Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-lg font-extrabold text-white">
                {selectedSeason.label} — Épisodes ({episodes.length})
              </h2>
              <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono text-xs font-bold text-sky-300 uppercase">
                {selectedLang}
              </span>
              <button
                type="button"
                disabled={loadingEpisodes}
                onClick={() => setRefreshCount((c) => c + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300 transition-colors"
                title="Les nouveaux épisodes s'ajoutent automatiquement — cliquez pour vérifier immédiatement"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loadingEpisodes ? "animate-spin" : ""}`}
                />
                Auto-Ajout Actif
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(availableLangs.length > 0
                ? availableLangs
                : [
                    { code: "vf", label: "VF (Français)" },
                    { code: "vostfr", label: "VOSTFR" },
                  ]
              ).map((langOpt) => {
                const active = selectedLang === langOpt.code;
                return (
                  <button
                    key={langOpt.code}
                    type="button"
                    onClick={() => setSelectedLang(langOpt.code)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                      active
                        ? langOpt.code.startsWith("vf")
                          ? "bg-rose-600 text-white shadow-md shadow-rose-600/25"
                          : "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                        : "border border-white/10 bg-[#0b0d14] text-slate-300 hover:text-white"
                    }`}
                  >
                    {langOpt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Episode Grid */}
          {loadingEpisodes ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
              <p className="text-xs text-slate-400">
                Chargement des épisodes et des lecteurs HD...
              </p>
            </div>
          ) : episodes.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
              {episodes.map((ep) => {
                const isLastWatched =
                  progress?.seasonFolder === selectedSeason.folder &&
                  progress?.episodeNumber === ep.number;
                const dlHref = `/api/animes/download?slug=${encodeURIComponent(
                  anime.slug
                )}&season=${encodeURIComponent(
                  selectedSeason.folder
                )}&lang=${encodeURIComponent(selectedLang)}&ep=${
                  ep.number
                }&quality=hd`;

                return (
                  <div
                    key={ep.number}
                    className={`group flex flex-col justify-between rounded-xl border p-3 transition-all ${
                      isLastWatched
                        ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-100"
                        : "border-white/[0.07] bg-[#161926] hover:border-sky-400/50 hover:bg-sky-500/10 text-slate-200"
                    }`}
                  >
                    <Link
                      href={`/anime/${anime.slug}/regarder?season=${encodeURIComponent(
                        selectedSeason.folder
                      )}&lang=${encodeURIComponent(selectedLang)}&ep=${
                        ep.number
                      }`}
                      className="flex items-center justify-between gap-1"
                    >
                      <span className="font-mono text-xs font-extrabold group-hover:text-sky-300">
                        {ep.label}
                      </span>
                      <Play className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                    </Link>

                    <div className="flex items-center justify-between gap-1 mt-2 pt-1.5 border-t border-white/[0.06]">
                      <Link
                        href={`/anime/${anime.slug}/regarder?season=${encodeURIComponent(
                          selectedSeason.folder
                        )}&lang=${encodeURIComponent(selectedLang)}&ep=${
                          ep.number
                        }&twixtor=1`}
                        title="Ouvrir en mode Twixtor (découper une scène)"
                        className="inline-flex items-center gap-0.5 rounded bg-fuchsia-500/15 hover:bg-fuchsia-600 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-300 hover:text-white transition-colors"
                      >
                        <Scissors className="h-2.5 w-2.5" />
                        Twixtor
                      </Link>
                      <a
                        href={dlHref}
                        download
                        title={`Tout télécharger — ${ep.label} (${selectedLang.toUpperCase()})`}
                        className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500 hover:text-slate-950 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 transition-colors shrink-0"
                      >
                        <Download className="h-2.5 w-2.5" />
                        DL
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#151826] p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-200">
                Cette saison n&apos;est pas encore disponible dans cette langue.
              </p>
              <p className="text-xs text-slate-400">
                Basculez entre VF et VOSTFR ou choisissez une autre saison ci-dessus.
              </p>
            </div>
          )}
        </section>

        {/* COMMENTS SECTION */}
        <section className="rounded-2xl border border-white/10 bg-[#11131c] p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="h-5 w-5 text-sky-400" />
            <h2 className="font-display text-xl font-extrabold text-white">
              Discussions sur l&apos;Anime ({commentsList.length})
            </h2>
          </div>

          <form
            onSubmit={handlePostComment}
            className="rounded-xl border border-white/[0.08] bg-[#0b0d14] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              {user ? (
                <div className="inline-flex items-center gap-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5">
                  <UserAvatar
                    displayName={user.displayName}
                    avatarUrl={user.avatarUrl}
                    avatarColor={user.avatarColor}
                    sizeClass="h-6 w-6"
                    textClass="text-[11px]"
                  />
                  <span className="text-xs font-extrabold text-white">
                    {user.displayName}
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                    {user.rank.title}
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    value={pseudo}
                    onChange={(e) => setPseudo(e.target.value)}
                    placeholder="Votre pseudo"
                    maxLength={28}
                    className="w-44 rounded-xl border border-white/10 bg-[#141724] px-3 py-2 text-xs font-semibold text-white"
                  />
                  <button
                    type="button"
                    onClick={() => openAuthModal("register")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-sky-400 hover:text-sky-300"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Créer un compte
                  </button>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={commentSpoiler}
                  onChange={(e) => setCommentSpoiler(e.target.checked)}
                />
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                Spoiler épisode
              </label>
            </div>

            <textarea
              rows={3}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={`Votre avis sur l'anime ${anime.title} en VF / VOSTFR...`}
              className="w-full rounded-xl border border-white/10 bg-[#141724] p-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingComment || commentText.trim().length < 2}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition-colors"
              >
                {submittingComment && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Publier mon avis
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {commentsList.map((c) => {
              const hiddenSpoiler = c.isSpoiler && !revealedSpoilers[c.id];
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-white/[0.07] bg-[#161926] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        displayName={c.authorName}
                        avatarUrl={c.userAvatarUrl}
                        avatarColor={c.avatarColor}
                        sizeClass="h-7 w-7"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-white">
                          {c.authorName}
                        </span>
                        {c.userBadge && (
                          <span className="inline-flex items-center gap-1 rounded bg-violet-500/20 border border-violet-400/35 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                            <Award className="h-2.5 w-2.5" />
                            {c.userBadge}
                          </span>
                        )}
                        {c.chapterLabel && (
                          <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                            {c.chapterLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleLikeComment(c.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] hover:border-sky-400/40 px-2.5 py-1 text-xs text-slate-300"
                    >
                      <Heart className="h-3.5 w-3.5" />
                      {c.likes}
                    </button>
                  </div>

                  {hiddenSpoiler ? (
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedSpoilers((prev) => ({
                          ...prev,
                          [c.id]: true,
                        }))
                      }
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Spoiler masqué — Cliquer pour afficher
                    </button>
                  ) : (
                    <p className="text-sm text-slate-200 leading-relaxed">
                      {c.content}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
