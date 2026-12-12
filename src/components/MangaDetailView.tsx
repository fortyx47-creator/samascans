"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Play,
  Flame,
  Bookmark,
  Star,
  Eye,
  ArrowUpDown,
  Search,
  Loader2,
  MessageSquare,
  Heart,
  AlertTriangle,
  Check,
  Clock,
  Layers,
  Bot,
  Award,
  UserPlus,
  Tv,
} from "lucide-react";
import type {
  BookmarkRow,
  CommentRow,
  MangaRow,
  ReadingProgressRow,
} from "@/db/schema";
import type { ChapterItem, SourceOption } from "@/lib/sources";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";
import {
  getReaderPseudo,
  getReaderToken,
  setReaderPseudo,
} from "@/lib/reader-session";
import { useAuth } from "./AuthProvider";
import { UserAvatar } from "./UserAvatar";

interface MangaDetailViewProps {
  manga: MangaRow;
  sources: SourceOption[];
  initialComments: CommentRow[];
  linkedAnime?: { slug: string; title: string; episodesInfo: string } | null;
}

const CHUNK_SIZE = 150;

export function MangaDetailView({
  manga,
  sources,
  initialComments,
  linkedAnime,
}: MangaDetailViewProps) {
  const { user, openAuthModal, refreshUser } = useAuth();
  const [selectedSource, setSelectedSource] = useState<SourceOption>(
    sources[0] || {
      source: "animesama",
      editionId: "main",
      label: "Anime-Sama • Scans VF",
      badge: "Anime-Sama VF",
    }
  );
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [loadingChapters, setLoadingChapters] = useState(true);
  const [chapterSearch, setChapterSearch] = useState("");
  const [descending, setDescending] = useState(true);
  const [activeChunk, setActiveChunk] = useState(0);

  // User state from PostgreSQL
  const [progress, setProgress] = useState<ReadingProgressRow | null>(null);
  const [bookmarkStatus, setBookmarkStatus] = useState<string | null>(null);
  const [savingBookmark, setSavingBookmark] = useState(false);

  // Comments state
  const [commentsList, setCommentsList] =
    useState<CommentRow[]>(initialComments);
  const [pseudo, setPseudo] = useState("Nakama_VF");
  const [commentText, setCommentText] = useState("");
  const [commentSpoiler, setCommentSpoiler] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<number, boolean>
  >({});

  useEffect(() => {
    setPseudo(user ? user.displayName : getReaderPseudo());
    const token = getReaderToken();
    if (!token && !user) return;

    fetch(
      `/api/progress?token=${encodeURIComponent(
        token
      )}&slug=${encodeURIComponent(manga.slug)}`
    )
      .then((r) => r.json())
      .then((d: { progress?: ReadingProgressRow | null }) => {
        setProgress(d.progress || null);
      })
      .catch(() => {});

    fetch(
      `/api/bookmarks?token=${encodeURIComponent(
        token
      )}&slug=${encodeURIComponent(manga.slug)}`
    )
      .then((r) => r.json())
      .then((d: { bookmark?: BookmarkRow | null }) => {
        setBookmarkStatus(d.bookmark ? d.bookmark.listStatus : null);
      })
      .catch(() => {});
  }, [manga.slug, user]);

  useEffect(() => {
    let active = true;
    setLoadingChapters(true);
    fetch(
      `/api/mangas/${encodeURIComponent(
        manga.slug
      )}/chapters?source=${encodeURIComponent(
        selectedSource.source
      )}&edition=${encodeURIComponent(selectedSource.editionId)}`
    )
      .then((r) => r.json())
      .then(
        (d: {
          chapters?: ChapterItem[];
          activeSource?: string;
          activeEdition?: string;
        }) => {
          if (!active) return;
          const list = d.chapters || [];
          setChapters(list);
          setActiveChunk(0);
          if (
            d.activeSource &&
            (d.activeSource !== selectedSource.source ||
              d.activeEdition !== selectedSource.editionId)
          ) {
            const matched = sources.find(
              (s) =>
                s.source === d.activeSource &&
                s.editionId === (d.activeEdition || s.editionId)
            );
            if (matched) setSelectedSource(matched);
          }
        }
      )
      .catch(() => {
        if (active) setChapters([]);
      })
      .finally(() => {
        if (active) setLoadingChapters(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manga.slug, selectedSource.source, selectedSource.editionId]);

  const sortedAndFiltered = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    const base = descending ? [...chapters].reverse() : [...chapters];
    if (!q) return base;
    return base.filter(
      (c) =>
        c.label.toLowerCase().includes(q) || String(c.number).includes(q)
    );
  }, [chapters, chapterSearch, descending]);

  const totalChunks = Math.ceil(sortedAndFiltered.length / CHUNK_SIZE);
  const visibleChapters = useMemo(() => {
    if (chapterSearch.trim()) return sortedAndFiltered.slice(0, 200);
    const start = activeChunk * CHUNK_SIZE;
    return sortedAndFiltered.slice(start, start + CHUNK_SIZE);
  }, [sortedAndFiltered, activeChunk, chapterSearch]);

  const firstChap = chapters[0];
  const latestChap = chapters[chapters.length - 1];

  const handleBookmarkChange = async (status: string) => {
    const token = getReaderToken();
    if (!token) return;
    setSavingBookmark(true);
    try {
      if (status === "remove") {
        await fetch(
          `/api/bookmarks?token=${encodeURIComponent(
            token
          )}&slug=${encodeURIComponent(manga.slug)}`,
          { method: "DELETE" }
        );
        setBookmarkStatus(null);
      } else {
        await fetch("/api/bookmarks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            mangaSlug: manga.slug,
            listStatus: status,
          }),
        });
        setBookmarkStatus(status);
      }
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
          mangaSlug: manga.slug,
          chapterLabel: latestChap?.label || null,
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
    manga.coverUrl,
    detectImageRef(manga.coverUrl)
  );
  const bannerSrc = manga.bannerUrl
    ? toProxiedImageUrl(manga.bannerUrl, detectImageRef(manga.bannerUrl))
    : coverSrc;

  return (
    <div className="pb-12 space-y-10">
      {/* HERO HEADER */}
      <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#0b0d15]">
        <div className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bannerSrc}
            alt=""
            className={`h-full w-full object-cover ${
              manga.bannerUrl
                ? "opacity-30 scale-105"
                : "blur-3xl opacity-20 scale-110"
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/85 to-[#090a0f]/60" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="flex flex-col md:flex-row gap-7 items-start">
            {/* Cover */}
            <div className="w-44 sm:w-56 shrink-0 mx-auto md:mx-0 rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-[#141724]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coverSrc}
                alt={manga.title}
                className="w-full aspect-[3/4.2] object-cover"
              />
            </div>

            {/* Metadata */}
            <div className="flex-1 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-rose-600 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                  {manga.type} VF
                </span>
                <span className="rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-xs font-semibold text-slate-200">
                  {manga.status}
                </span>
                {manga.releaseYear && (
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-xs text-slate-300">
                    {manga.releaseYear}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/30 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {manga.ratingAvg}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <Eye className="h-3.5 w-3.5" />
                  {manga.viewsCount.toLocaleString("fr-FR")} vues
                </span>
              </div>

              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-black text-white tracking-tight">
                  {manga.title}
                </h1>
                {manga.altTitles && (
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Titres alternatifs : {manga.altTitles}
                  </p>
                )}
                {manga.author && (
                  <p className="text-xs sm:text-sm text-rose-300 font-medium mt-1">
                    Auteur / Studio : {manga.author}
                  </p>
                )}
              </div>

              <p className="text-sm sm:text-base leading-relaxed text-slate-300 max-w-3xl">
                {manga.synopsis}
              </p>



              <div className="flex flex-wrap gap-1.5">
                {manga.genres.map((g) => (
                  <Link
                    key={g}
                    href={`/catalogue?genre=${encodeURIComponent(g)}`}
                    className="rounded-lg border border-white/10 bg-white/[0.05] hover:border-rose-500/40 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors"
                  >
                    {g}
                  </Link>
                ))}
              </div>

              {/* Action CTA Row */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {firstChap && (
                  <Link
                    href={`/manga/${manga.slug}/lire?source=${encodeURIComponent(
                      selectedSource.source
                    )}&edition=${encodeURIComponent(
                      selectedSource.editionId
                    )}&chapter=${encodeURIComponent(firstChap.id)}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-rose-600/30 transition-all"
                  >
                    <Play className="h-4 w-4 fill-white" />
                    Commencer ({firstChap.label})
                  </Link>
                )}

                {latestChap && (
                  <Link
                    href={`/manga/${manga.slug}/lire?source=${encodeURIComponent(
                      selectedSource.source
                    )}&edition=${encodeURIComponent(
                      selectedSource.editionId
                    )}&chapter=${encodeURIComponent(latestChap.id)}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-4 py-3 text-sm font-bold text-rose-200 transition-colors"
                  >
                    <Flame className="h-4 w-4 text-rose-400" />
                    Dernier : {latestChap.label}
                  </Link>
                )}

                {progress && (
                  <Link
                    href={`/manga/${manga.slug}/lire?source=${encodeURIComponent(
                      progress.source
                    )}&edition=${encodeURIComponent(
                      progress.editionId
                    )}&chapter=${encodeURIComponent(progress.chapterId)}&page=${
                      progress.pageIndex
                    }`}
                    className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-3 text-sm font-bold text-emerald-200 transition-colors"
                  >
                    <Clock className="h-4 w-4 text-emerald-400" />
                    Reprendre : {progress.chapterLabel} (p.{progress.pageIndex})
                  </Link>
                )}

                {linkedAnime && (
                  <Link
                    href={`/anime/${linkedAnime.slug}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/25 transition-all"
                  >
                    <Tv className="h-4 w-4" />
                    Regarder l&apos;Anime VF
                  </Link>
                )}

                {/* Bookmark Status Selector */}
                <div className="relative inline-flex items-center">
                  <Bookmark className="pointer-events-none absolute left-3 h-4 w-4 text-emerald-400" />
                  <select
                    disabled={savingBookmark}
                    value={bookmarkStatus || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val) handleBookmarkChange(val);
                    }}
                    className="rounded-xl border border-white/15 bg-[#151826] pl-9 pr-4 py-3 text-sm font-semibold text-slate-200 focus:border-emerald-400 focus:outline-none cursor-pointer"
                  >
                    <option value="" disabled>
                      + Ajouter à ma bibliothèque
                    </option>
                    <option value="favori">★ Coup de cœur / Favori</option>
                    <option value="en_cours">📖 En cours de lecture</option>
                    <option value="a_lire">🔖 À lire plus tard</option>
                    <option value="termine">✅ Lecture terminée</option>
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
        {/* MULTI-SOURCE & EDITION SWITCHER */}
        <section className="rounded-2xl border border-white/10 bg-[#11131c] p-5 sm:p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-400">
                <Layers className="h-4 w-4" />
                Sélecteur de Source & Édition Scans VF
              </div>
              <p className="text-xs text-slate-400">
                Basculez librement entre Anime-Sama VF, SushiScan VF et Scantrad
                VF selon votre traduction ou édition préférée.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {sources.map((opt) => {
                const isActive =
                  selectedSource.source === opt.source &&
                  selectedSource.editionId === opt.editionId;
                return (
                  <button
                    key={`${opt.source}:${opt.editionId}`}
                    type="button"
                    onClick={() => setSelectedSource(opt)}
                    className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                      isActive
                        ? "bg-rose-600 text-white shadow-lg shadow-rose-600/25"
                        : "border border-white/10 bg-[#171b29] text-slate-300 hover:border-rose-500/40 hover:text-white"
                    }`}
                  >
                    {isActive && <Check className="h-3.5 w-3.5" />}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* CHAPTER SEARCH & SORT BAR */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg font-extrabold text-white">
                Chapitres disponibles ({chapters.length})
              </h2>
              <span className="rounded bg-white/[0.06] px-2 py-0.5 font-mono text-xs text-rose-300">
                {selectedSource.badge}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={chapterSearch}
                  onChange={(e) => setChapterSearch(e.target.value)}
                  placeholder="Aller au chapitre (ex: 100)..."
                  className="w-52 rounded-xl border border-white/10 bg-[#0b0d14] pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setDescending((d) => !d);
                  setActiveChunk(0);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0b0d14] hover:border-rose-500/40 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors"
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-rose-400" />
                {descending ? "Plus récents d'abord" : "Du Chapitre 1 à la fin"}
              </button>
            </div>
          </div>

          {/* RANGE CHUNKS FOR LONG MANGAS */}
          {!chapterSearch.trim() && totalChunks > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: totalChunks }).map((_, idx) => {
                const chunkSlice = sortedAndFiltered.slice(
                  idx * CHUNK_SIZE,
                  (idx + 1) * CHUNK_SIZE
                );
                const startNum = chunkSlice[0]?.number ?? idx * CHUNK_SIZE + 1;
                const endNum =
                  chunkSlice[chunkSlice.length - 1]?.number ?? startNum;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveChunk(idx)}
                    className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                      activeChunk === idx
                        ? "bg-rose-600 text-white"
                        : "bg-white/[0.05] text-slate-300 hover:bg-white/[0.1]"
                    }`}
                  >
                    Ch. {startNum} – {endNum}
                  </button>
                );
              })}
            </div>
          )}

          {/* CHAPTER GRID */}
          {loadingChapters ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-rose-500" />
              <p className="text-xs text-slate-400">
                Récupération des chapitres VF sur {selectedSource.badge}...
              </p>
            </div>
          ) : visibleChapters.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              {visibleChapters.map((chap) => {
                const isLastRead = progress?.chapterId === chap.id;
                return (
                  <Link
                    key={chap.id}
                    href={`/manga/${manga.slug}/lire?source=${encodeURIComponent(
                      selectedSource.source
                    )}&edition=${encodeURIComponent(
                      selectedSource.editionId
                    )}&chapter=${encodeURIComponent(chap.id)}`}
                    className={`group flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 transition-all ${
                      isLastRead
                        ? "border-sky-400/60 bg-sky-500/15 text-sky-100"
                        : "border-white/[0.07] bg-[#161926] hover:border-rose-500/50 hover:bg-rose-500/10 text-slate-200"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold truncate group-hover:text-rose-300">
                        {chap.label}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {chap.pagesCount
                          ? `${chap.pagesCount} planches VF`
                          : chap.dateLabel || chap.teamLabel || "Scan VF"}
                      </p>
                    </div>
                    {isLastRead ? (
                      <span className="shrink-0 rounded bg-sky-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        REPRISE
                      </span>
                    ) : (
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-rose-400 opacity-80 group-hover:opacity-100">
                        Lire →
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#151826] p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-200">
                Aucun chapitre trouvé pour cette recherche ou cette source.
              </p>
              <p className="text-xs text-slate-400">
                Sélectionnez une autre source VF ci-dessus (Anime-Sama,
                SushiScan ou Scantrad VF).
              </p>
            </div>
          )}
        </section>

        {/* COMMUNITY COMMENTS SECTION */}
        <section className="rounded-2xl border border-white/10 bg-[#11131c] p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="h-5 w-5 text-rose-500" />
            <h2 className="font-display text-xl font-extrabold text-white">
              Avis & Commentaires VF ({commentsList.length})
            </h2>
          </div>

          <form
            onSubmit={handlePostComment}
            className="rounded-xl border border-white/[0.08] bg-[#0b0d14] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              {user ? (
                <div className="inline-flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5">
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
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                    {user.rank.title} (+20 XP)
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    type="text"
                    value={pseudo}
                    onChange={(e) => setPseudo(e.target.value)}
                    placeholder="Votre pseudo invité"
                    maxLength={28}
                    className="w-44 rounded-xl border border-white/10 bg-[#141724] px-3 py-2 text-xs font-semibold text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => openAuthModal("register")}
                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-400 hover:text-rose-300"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Créer un compte vérifié
                  </button>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={commentSpoiler}
                  onChange={(e) => setCommentSpoiler(e.target.checked)}
                  className="rounded border-white/20 bg-slate-900 text-rose-600 focus:ring-rose-500"
                />
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                Masquer comme Spoiler
              </label>
            </div>

            <textarea
              rows={3}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={`Partagez votre avis sur ${manga.title} avec la communauté VF...`}
              className="w-full rounded-xl border border-white/10 bg-[#141724] p-3 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingComment || commentText.trim().length < 2}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-white transition-colors"
              >
                {submittingComment && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Publier mon commentaire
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
                        textClass="text-xs"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-white">
                          {c.authorName}
                        </span>
                        {c.userBadge && (
                          <span className="inline-flex items-center gap-1 rounded bg-violet-500/20 border border-violet-400/35 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                            <Award className="h-2.5 w-2.5 text-violet-300" />
                            {c.userBadge}
                          </span>
                        )}
                        {c.chapterLabel && (
                          <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                            {c.chapterLabel}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleLikeComment(c.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] hover:border-rose-500/40 hover:text-rose-400 px-2.5 py-1 text-xs text-slate-300 transition-colors"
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
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Ce commentaire contient un spoiler — Cliquer pour afficher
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
