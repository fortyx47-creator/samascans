"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookMarked,
  Clock,
  Trash2,
  User,
  Check,
  Loader2,
  Play,
  Compass,
  UserPlus,
  Award,
  Settings,
  Tv,
} from "lucide-react";
import type {
  AnimeProgressRow,
  AnimeRow,
  MangaRow,
  ReadingProgressRow,
} from "@/db/schema";
import { MangaCard } from "@/components/MangaCard";
import { AnimeCard } from "@/components/AnimeCard";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";
import {
  getReaderPseudo,
  getReaderToken,
  setReaderPseudo,
} from "@/lib/reader-session";
import { useAuth } from "@/components/AuthProvider";
import { UserAvatar } from "@/components/UserAvatar";

interface EnrichedBookmark {
  id: number;
  mangaSlug: string;
  listStatus: string;
  manga: MangaRow;
}

interface EnrichedAnimeBookmark {
  id: number;
  animeSlug: string;
  listStatus: string;
  anime: AnimeRow;
}

export default function BibliothequePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"bookmarks" | "history">("bookmarks");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [bookmarksList, setBookmarksList] = useState<EnrichedBookmark[]>([]);
  const [animeBookmarksList, setAnimeBookmarksList] = useState<
    EnrichedAnimeBookmark[]
  >([]);
  const [historyList, setHistoryList] = useState<ReadingProgressRow[]>([]);
  const [animeHistoryList, setAnimeHistoryList] = useState<AnimeProgressRow[]>(
    []
  );
  const [loading, setLoading] = useState(true);

  const [pseudo, setPseudo] = useState("Nakama_VF");
  const [pseudoSaved, setPseudoSaved] = useState(false);

  const loadData = async () => {
    const token = getReaderToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [bRes, abRes, hRes, ahRes] = await Promise.all([
        fetch(`/api/bookmarks?token=${encodeURIComponent(token)}`),
        fetch(`/api/anime-bookmarks?token=${encodeURIComponent(token)}`),
        fetch(`/api/progress?token=${encodeURIComponent(token)}`),
        fetch(`/api/anime-progress?token=${encodeURIComponent(token)}`),
      ]);
      const bData = (await bRes.json()) as { bookmarks?: EnrichedBookmark[] };
      const abData = (await abRes.json()) as {
        bookmarks?: EnrichedAnimeBookmark[];
      };
      const hData = (await hRes.json()) as { history?: ReadingProgressRow[] };
      const ahData = (await ahRes.json()) as { history?: AnimeProgressRow[] };
      setBookmarksList(bData.bookmarks || []);
      setAnimeBookmarksList(abData.bookmarks || []);
      setHistoryList(hData.history || []);
      setAnimeHistoryList(ahData.history || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPseudo(user ? user.displayName : getReaderPseudo());
    loadData();
  }, [user]);

  const filteredBookmarks = useMemo(() => {
    if (statusFilter === "all") return bookmarksList;
    return bookmarksList.filter((b) => b.listStatus === statusFilter);
  }, [bookmarksList, statusFilter]);

  const filteredAnimeBookmarks = useMemo(() => {
    if (statusFilter === "all") return animeBookmarksList;
    const mapped = statusFilter === "a_lire" ? "a_voir" : statusFilter;
    return animeBookmarksList.filter(
      (b) => b.listStatus === statusFilter || b.listStatus === mapped
    );
  }, [animeBookmarksList, statusFilter]);

  const handleSavePseudo = (e: React.FormEvent) => {
    e.preventDefault();
    setReaderPseudo(pseudo);
    setPseudoSaved(true);
    setTimeout(() => setPseudoSaved(false), 2000);
  };

  const handleDeleteHistoryItem = async (slug: string) => {
    const token = getReaderToken();
    setHistoryList((prev) => prev.filter((i) => i.mangaSlug !== slug));
    await fetch(
      `/api/progress?token=${encodeURIComponent(
        token
      )}&slug=${encodeURIComponent(slug)}`,
      { method: "DELETE" }
    );
  };

  const handleDeleteAnimeHistoryItem = async (slug: string) => {
    const token = getReaderToken();
    setAnimeHistoryList((prev) => prev.filter((i) => i.animeSlug !== slug));
    await fetch(
      `/api/anime-progress?token=${encodeURIComponent(
        token
      )}&slug=${encodeURIComponent(slug)}`,
      { method: "DELETE" }
    );
  };

  const handleClearAllHistory = async () => {
    const token = getReaderToken();
    setHistoryList([]);
    setAnimeHistoryList([]);
    await Promise.all([
      fetch(`/api/progress?token=${encodeURIComponent(token)}`, {
        method: "DELETE",
      }),
      fetch(`/api/anime-progress?token=${encodeURIComponent(token)}`, {
        method: "DELETE",
      }),
    ]);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header + Reader Profile Pseudo */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 rounded-2xl border border-white/10 bg-[#11131c] p-6">
        <div className="space-y-1.5">
          <span className="font-mono text-xs font-bold uppercase tracking-widest text-rose-400">
            マイライブラリ • ESPACE LECTEUR VF
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
            Ma Bibliothèque & Historique
          </h1>
          <p className="text-sm text-slate-400">
            Retrouvez vos mangas favoris et reprenez vos chapitres VF exactement
            à la page où vous vous étiez arrêté.
          </p>
        </div>

        {user ? (
          <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-3">
            <UserAvatar
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              avatarColor={user.avatarColor}
              sizeClass="h-11 w-11"
            />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-display text-sm font-extrabold text-white">
                  {user.displayName}
                </span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  SYNCHRONISÉ
                </span>
              </div>
              <p className="inline-flex items-center gap-1 text-xs text-slate-300 mt-0.5">
                <Award className="h-3 w-3 text-rose-400" />
                {user.rank.title} ({user.xpPoints} XP)
              </p>
            </div>
            <Link
              href="/profil"
              className="ml-2 inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-3 py-2 text-xs font-bold text-white"
            >
              <Settings className="h-3.5 w-3.5" />
              Profil
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <form
              onSubmit={handleSavePseudo}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0b0d14] p-2"
            >
              <User className="h-4 w-4 text-rose-400 ml-2 shrink-0" />
              <input
                type="text"
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
                maxLength={28}
                placeholder="Pseudo invité"
                className="w-32 sm:w-36 bg-transparent text-xs font-bold text-white focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-bold text-white transition-colors"
              >
                {pseudoSaved ? <Check className="h-3.5 w-3.5" /> : null}
                {pseudoSaved ? "OK" : "Sauver"}
              </button>
            </form>

            <Link
              href="/inscription"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-3 text-xs font-extrabold text-white shadow-lg shadow-rose-600/25"
            >
              <UserPlus className="h-4 w-4" />
              Créer un compte & synchroniser
            </Link>
          </div>
        )}
      </div>

      {/* Main Switch Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("bookmarks")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
              tab === "bookmarks"
                ? "bg-rose-600 text-white shadow-lg shadow-rose-600/25"
                : "bg-[#131622] text-slate-300 hover:text-white"
            }`}
          >
            <BookMarked className="h-4 w-4" />
            Ma Liste ({bookmarksList.length + animeBookmarksList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("history")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
              tab === "history"
                ? "bg-rose-600 text-white shadow-lg shadow-rose-600/25"
                : "bg-[#131622] text-slate-300 hover:text-white"
            }`}
          >
            <Clock className="h-4 w-4" />
            Historique ({historyList.length + animeHistoryList.length})
          </button>
        </div>

        {tab === "bookmarks" && (
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all", label: "Tous" },
              { id: "favori", label: "★ Favoris" },
              { id: "en_cours", label: "📖 En cours" },
              { id: "a_lire", label: "🔖 À lire" },
              { id: "termine", label: "✅ Terminés" },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  statusFilter === s.id
                    ? "bg-white/15 text-white border border-white/20"
                    : "bg-white/[0.04] text-slate-400 hover:text-white"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}

        {tab === "history" &&
          historyList.length + animeHistoryList.length > 0 && (
          <button
            type="button"
            onClick={handleClearAllHistory}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Vider l&apos;historique
          </button>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
        </div>
      ) : tab === "bookmarks" ? (
        filteredBookmarks.length + filteredAnimeBookmarks.length > 0 ? (
          <div className="space-y-8">
            {filteredAnimeBookmarks.length > 0 && (
              <div className="space-y-3">
                <h2 className="inline-flex items-center gap-2 font-display text-lg font-extrabold text-white">
                  <Tv className="h-4 w-4 text-sky-400" />
                  Animes en Liste ({filteredAnimeBookmarks.length})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                  {filteredAnimeBookmarks.map((ab) => (
                    <AnimeCard key={ab.animeSlug} anime={ab.anime} />
                  ))}
                </div>
              </div>
            )}

            {filteredBookmarks.length > 0 && (
              <div className="space-y-3">
                <h2 className="inline-flex items-center gap-2 font-display text-lg font-extrabold text-white">
                  <BookMarked className="h-4 w-4 text-rose-400" />
                  Scans Mangas en Liste ({filteredBookmarks.length})
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                  {filteredBookmarks.map((b) => (
                    <MangaCard key={b.mangaSlug} manga={b.manga} />
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#11131c] p-12 text-center space-y-4">
            <BookMarked className="h-10 w-10 text-rose-500 mx-auto" />
            <h2 className="font-display text-lg font-bold text-white">
              Votre liste est encore vide
            </h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Ajoutez vos séries préférées depuis n&apos;importe quelle fiche
              manga pour suivre vos lectures VF en un coup d&apos;œil.
            </p>
            <Link
              href="/catalogue"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-2.5 text-sm font-bold text-white"
            >
              <Compass className="h-4 w-4" />
              Parcourir le Catalogue VF
            </Link>
          </div>
        )
      ) : historyList.length + animeHistoryList.length > 0 ? (
        <div className="space-y-8">
          {animeHistoryList.length > 0 && (
            <div className="space-y-3">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-extrabold text-white">
                <Tv className="h-4 w-4 text-sky-400" />
                Épisodes d&apos;Animes en cours ({animeHistoryList.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {animeHistoryList.map((item) => {
                  const pct = Math.min(
                    100,
                    Math.round(
                      (Math.max(1, item.episodeNumber) /
                        Math.max(1, item.totalEpisodes)) *
                        100
                    )
                  );
                  return (
                    <div
                      key={`anime-h-${item.animeSlug}`}
                      className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[#11131c] p-4"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={toProxiedImageUrl(
                          item.animeCover,
                          detectImageRef(item.animeCover)
                        )}
                        alt={item.animeTitle}
                        className="h-24 w-16 rounded-xl object-cover shrink-0 bg-slate-800"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/anime/${item.animeSlug}`}
                            className="font-display text-base font-bold text-white hover:text-sky-400 truncate"
                          >
                            {item.animeTitle}
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteAnimeHistoryItem(item.animeSlug)
                            }
                            className="text-slate-500 hover:text-rose-400 p-1"
                            title="Supprimer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="font-mono text-xs text-slate-300 truncate">
                          {item.seasonLabel} • {item.episodeLabel} (
                          {item.lang.toUpperCase()})
                        </p>

                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-sky-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="pt-1">
                          <Link
                            href={`/anime/${item.animeSlug}/regarder?season=${encodeURIComponent(
                              item.seasonFolder
                            )}&lang=${encodeURIComponent(item.lang)}&ep=${
                              item.episodeNumber
                            }`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition-colors"
                          >
                            <Play className="h-3 w-3 fill-slate-950" />
                            Reprendre l&apos;épisode
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {historyList.length > 0 && (
            <div className="space-y-3">
              <h2 className="inline-flex items-center gap-2 font-display text-lg font-extrabold text-white">
                <Clock className="h-4 w-4 text-rose-400" />
                Chapitres Scans Mangas en cours ({historyList.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {historyList.map((item) => {
            const pct = Math.min(
              100,
              Math.round(
                (Math.max(1, item.pageIndex) / Math.max(1, item.totalPages)) *
                  100
              )
            );
            return (
              <div
                key={item.mangaSlug}
                className="flex items-center gap-4 rounded-2xl border border-white/10 bg-[#11131c] p-4"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={toProxiedImageUrl(
                    item.mangaCover,
                    detectImageRef(item.mangaCover)
                  )}
                  alt={item.mangaTitle}
                  className="h-24 w-16 rounded-xl object-cover shrink-0 bg-slate-800"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/manga/${item.mangaSlug}`}
                      className="font-display text-base font-bold text-white hover:text-rose-400 truncate"
                    >
                      {item.mangaTitle}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistoryItem(item.mangaSlug)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                      title="Supprimer de l'historique"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <p className="font-mono text-xs text-slate-300">
                    {item.chapterLabel} • Page {item.pageIndex}/
                    {item.totalPages}
                  </p>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-rose-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="pt-1">
                    <Link
                      href={`/manga/${item.mangaSlug}/lire?source=${encodeURIComponent(
                        item.source
                      )}&edition=${encodeURIComponent(
                        item.editionId
                      )}&chapter=${encodeURIComponent(item.chapterId)}&page=${
                        item.pageIndex
                      }`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-bold text-white transition-colors"
                    >
                      <Play className="h-3 w-3 fill-white" />
                      Reprendre la lecture
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-[#11131c] p-12 text-center space-y-4">
          <Clock className="h-10 w-10 text-rose-500 mx-auto" />
          <h2 className="font-display text-lg font-bold text-white">
            Aucune lecture récente enregistrée
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Dès que vous ouvrez un chapitre en VF, votre avancement est
            sauvegardé automatiquement ici.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-2.5 text-sm font-bold text-white"
          >
            Découvrir les mangas populaires
          </Link>
        </div>
      )}
    </div>
  );
}
