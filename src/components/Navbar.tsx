"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Search,
  BookMarked,
  Compass,
  Shuffle,
  DownloadCloud,
  X,
  Loader2,
  Menu,
  Flame,
  ArrowRight,
  Bot,
  UserPlus,
  LogIn,
  User,
  LogOut,
  Award,
  ChevronDown,
  Tv,
  Play,
} from "lucide-react";
import type { AnimeRow, MangaRow } from "@/db/schema";
import type { ExternalSearchResult } from "@/lib/sources";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";
import { useAuth } from "./AuthProvider";
import { UserAvatar } from "./UserAvatar";

const RANDOM_SLUGS = [
  "jojos-bizarre-adventure",
  "one-piece",
  "solo-leveling",
  "jujutsu-kaisen",
  "berserk",
  "vagabond",
  "monster",
  "dandadan",
  "kingdom",
  "blue-lock",
  "sakamoto-days",
  "chainsaw-man",
  "death-note",
  "fullmetal-alchemist",
  "slam-dunk",
  "frieren",
  "lecteur-omniscient",
  "the-beginning-after-the-end",
  "gachiakuta",
  "hunter-x-hunter",
  "vinland-saga",
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading: authLoading, logout } = useAuth();

  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [localResults, setLocalResults] = useState<MangaRow[]>([]);
  const [localAnimeResults, setLocalAnimeResults] = useState<AnimeRow[]>([]);
  const [externalResults, setExternalResults] = useState<
    ExternalSearchResult[]
  >([]);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [loadingExternal, setLoadingExternal] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);

  const isReaderRoute =
    pathname?.endsWith("/lire") || pathname?.endsWith("/regarder");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setSearchOpen(false);
    setProfileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!searchOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setLocalResults([]);
      setLocalAnimeResults([]);
      setExternalResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingLocal(true);
      try {
        const [mRes, aRes] = await Promise.all([
          fetch(`/api/mangas?q=${encodeURIComponent(trimmed)}`),
          fetch(`/api/animes?q=${encodeURIComponent(trimmed)}`),
        ]);
        const mData = (await mRes.json()) as { mangas?: MangaRow[] };
        const aData = (await aRes.json()) as { animes?: AnimeRow[] };
        setLocalResults((mData.mangas || []).slice(0, 4));
        setLocalAnimeResults((aData.animes || []).slice(0, 4));
      } catch {
        setLocalResults([]);
        setLocalAnimeResults([]);
      } finally {
        setLoadingLocal(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, searchOpen]);

  const handleExternalSearch = async () => {
    if (query.trim().length < 2) return;
    setLoadingExternal(true);
    try {
      const res = await fetch(
        `/api/external-search?q=${encodeURIComponent(query.trim())}`
      );
      const data = (await res.json()) as { results?: ExternalSearchResult[] };
      setExternalResults(data.results || []);
    } catch {
      setExternalResults([]);
    } finally {
      setLoadingExternal(false);
    }
  };

  const handleImportManga = async (item: ExternalSearchResult) => {
    const uid = `${item.source}:${item.externalId}`;
    setImportingId(uid);
    try {
      const res = await fetch("/api/external-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: item.source,
          externalId: item.externalId,
          title: item.title,
          coverUrl: item.coverUrl,
        }),
      });
      const data = (await res.json()) as { manga?: MangaRow };
      if (data.manga?.slug) {
        setSearchOpen(false);
        router.push(`/manga/${data.manga.slug}`);
      }
    } finally {
      setImportingId(null);
    }
  };

  const goRandomManga = () => {
    const slug = RANDOM_SLUGS[Math.floor(Math.random() * RANDOM_SLUGS.length)];
    router.push(`/manga/${slug}`);
  };

  if (isReaderRoute) {
    return null;
  }

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-white/[0.08] bg-[#090a0f]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5 group">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-rose-700 font-display text-lg font-black text-white shadow-lg shadow-rose-600/25 group-hover:scale-105 transition-transform">
                S
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-lg font-extrabold tracking-tight text-white">
                    SamaScan
                  </span>
                  <span className="rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    VF
                  </span>
                </div>
                <span className="text-[10px] font-medium tracking-widest text-slate-400 uppercase">
                  サマスキャン • Sans Pub
                </span>
              </div>
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              <Link
                href="/"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname === "/"
                    ? "bg-white/[0.08] text-white"
                    : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <Flame className="h-4 w-4 text-rose-500" />
                Accueil
              </Link>
              <Link
                href="/animes"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold transition-colors ${
                  pathname === "/animes" || pathname?.startsWith("/anime/")
                    ? "bg-sky-500/20 text-sky-200 border border-sky-400/40"
                    : "text-sky-300 hover:bg-sky-500/10 hover:text-white"
                }`}
              >
                <Tv className="h-4 w-4 text-sky-400" />
                Animes VF
              </Link>
              <Link
                href="/catalogue"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname === "/catalogue" || pathname?.startsWith("/manga/")
                    ? "bg-white/[0.08] text-white"
                    : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <Compass className="h-4 w-4 text-rose-400" />
                Scans VF
              </Link>
              <Link
                href="/catalogue?import=1"
                className="hidden lg:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/[0.05] hover:text-white transition-colors"
              >
                <DownloadCloud className="h-4 w-4 text-orange-400" />
                Importer
              </Link>
              <Link
                href="/bibliotheque"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  pathname === "/bibliotheque"
                    ? "bg-white/[0.08] text-white"
                    : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <BookMarked className="h-4 w-4 text-emerald-400" />
                Ma Bibliothèque
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#131622] hover:border-rose-500/40 px-3.5 py-2 text-sm text-slate-300 transition-colors w-44 sm:w-64"
            >
              <Search className="h-4 w-4 text-rose-400 shrink-0" />
              <span className="truncate text-xs sm:text-sm text-slate-400">
                Anime ou Scan VF...
              </span>
              <kbd className="ml-auto hidden sm:inline-block rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={goRandomManga}
              title="Manga VF aléatoire"
              className="hidden lg:inline-flex items-center justify-center h-9 w-9 rounded-xl border border-white/10 bg-[#131622] text-slate-300 hover:border-rose-500/40 hover:text-rose-400 transition-colors"
            >
              <Shuffle className="h-4 w-4" />
            </button>

            {/* ACCOUNT CONTROLS (DESKTOP) */}
            {!authLoading && (
              <div className="hidden sm:flex items-center gap-2">
                {user ? (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setProfileMenuOpen((v) => !v)}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#131622] hover:border-rose-500/50 pl-1.5 pr-2.5 py-1 text-left transition-colors"
                    >
                      <UserAvatar
                        displayName={user.displayName}
                        avatarUrl={user.avatarUrl}
                        avatarColor={user.avatarColor}
                        sizeClass="h-7 w-7"
                        textClass="text-xs"
                      />
                      <span className="max-w-[105px] truncate text-xs font-bold text-white">
                        {user.displayName}
                      </span>
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    </button>

                    {profileMenuOpen && (
                      <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-white/15 bg-[#11131c] p-2 shadow-2xl z-50 space-y-1">
                        <div className="px-3 py-2.5 border-b border-white/10">
                          <p className="font-display text-sm font-extrabold text-white truncate">
                            {user.displayName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400 truncate">
                            @{user.username}
                          </p>
                          <span className="mt-1.5 inline-flex items-center gap-1 rounded bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                            <Award className="h-3 w-3" />
                            Niv. {user.rank.level} • {user.rank.title}
                          </span>
                        </div>

                        <Link
                          href="/profil"
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/[0.06] hover:text-white"
                        >
                          <User className="h-4 w-4 text-rose-400" />
                          Mon Profil & Préférences
                        </Link>
                        <Link
                          href="/bibliotheque"
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/[0.06] hover:text-white"
                        >
                          <BookMarked className="h-4 w-4 text-emerald-400" />
                          Ma Bibliothèque Synchronisée
                        </Link>

                        <div className="pt-1 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              setProfileMenuOpen(false);
                              logout();
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold text-rose-400 hover:bg-rose-500/15"
                          >
                            <LogOut className="h-4 w-4" />
                            Se déconnecter
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <Link
                      href="/connexion"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#131622] hover:bg-white/[0.08] px-3 py-2 text-xs font-bold text-slate-200 transition-colors"
                    >
                      <LogIn className="h-3.5 w-3.5 text-slate-300" />
                      Connexion
                    </Link>
                    <Link
                      href="/inscription"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-lg shadow-rose-600/25 transition-all"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Créer un compte
                    </Link>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex md:hidden items-center justify-center h-9 w-9 rounded-xl border border-white/10 bg-[#131622] text-slate-200"
              aria-label="Menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/[0.08] bg-[#0d0f17] px-4 py-3 space-y-1">
            <Link
              href="/"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
            >
              <Flame className="h-4 w-4 text-rose-500" />
              Accueil
            </Link>
            <Link
              href="/animes"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold text-sky-300 hover:bg-white/[0.06]"
            >
              <Tv className="h-4 w-4 text-sky-400" />
              Animes Streaming VF & VOSTFR
            </Link>
            <Link
              href="/catalogue"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
            >
              <Compass className="h-4 w-4 text-rose-400" />
              Catalogue Scans Mangas VF
            </Link>
            <Link
              href="/catalogue?import=1"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
            >
              <DownloadCloud className="h-4 w-4 text-orange-400" />
              Importer depuis Anime-Sama / SushiScan
            </Link>
            <Link
              href="/bibliotheque"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.06]"
            >
              <BookMarked className="h-4 w-4 text-emerald-400" />
              Ma Bibliothèque & Historique
            </Link>
            <button
              type="button"
              onClick={goRandomManga}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-rose-300 hover:bg-white/[0.06]"
            >
              <Shuffle className="h-4 w-4" />
              Découvrir un manga au hasard
            </button>

            <div className="border-t border-white/10 pt-2 mt-2 space-y-1.5">
              {user ? (
                <>
                  <Link
                    href="/profil"
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold text-white bg-white/[0.05]"
                  >
                    <UserAvatar
                      displayName={user.displayName}
                      avatarUrl={user.avatarUrl}
                      avatarColor={user.avatarColor}
                      sizeClass="h-7 w-7"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-extrabold">
                        {user.displayName}
                      </p>
                      <p className="truncate text-[10px] text-rose-300">
                        {user.rank.title}
                      </p>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-rose-400 hover:bg-white/[0.06]"
                  >
                    <LogOut className="h-4 w-4" />
                    Se déconnecter
                  </button>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Link
                    href="/connexion"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#131622] py-2.5 text-xs font-bold text-slate-200"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Connexion
                  </Link>
                  <Link
                    href="/inscription"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Créer un compte
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/80 backdrop-blur-md p-4 pt-16 sm:pt-24"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#11131c] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
              <Search className="h-5 w-5 text-rose-500 shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setExternalResults([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleExternalSearch();
                  }
                }}
                placeholder="One Piece, Solo Leveling, Tokyo Ghoul, Vagabond, Lookism..."
                className="w-full bg-transparent text-sm sm:text-base text-white placeholder-slate-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setExternalResults([]);
                  }}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Effacer
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto p-4 space-y-5">
              {!query.trim() ? (
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Recherches populaires VF
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[
                      "One Piece",
                      "Solo Leveling",
                      "Jujutsu Kaisen",
                      "Berserk",
                      "Dandadan",
                      "Kingdom",
                      "Kagurabachi",
                      "Sakamoto Days",
                      "Lecteur Omniscient",
                    ].map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQuery(term)}
                        className="rounded-lg border border-white/10 bg-white/[0.04] hover:border-rose-500/40 hover:bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Catalogue SamaScan VF
                      </span>
                      {loadingLocal && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-400" />
                      )}
                    </div>

                    {localAnimeResults.length > 0 && (
                      <div className="space-y-2 pb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                          Animes Streaming VF & VOSTFR
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {localAnimeResults.map((a) => (
                            <Link
                              key={`anime-${a.slug}`}
                              href={`/anime/${a.slug}`}
                              onClick={() => setSearchOpen(false)}
                              className="flex items-center gap-3 rounded-xl border border-sky-400/20 bg-[#141928] hover:border-sky-400/60 p-2.5 transition-colors"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={toProxiedImageUrl(
                                  a.coverUrl,
                                  detectImageRef(a.coverUrl)
                                )}
                                alt={a.title}
                                className="h-14 w-10 rounded-md object-cover shrink-0 bg-slate-800"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="font-display text-sm font-bold text-white truncate">
                                  {a.title}
                                </p>
                                <p className="text-xs text-sky-300 truncate">
                                  Anime • {a.episodesInfo}
                                </p>
                              </div>
                              <Play className="h-4 w-4 text-sky-400 fill-sky-400 shrink-0" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {localResults.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {localResults.map((m) => (
                          <Link
                            key={m.slug}
                            href={`/manga/${m.slug}`}
                            onClick={() => setSearchOpen(false)}
                            className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#171a26] hover:border-rose-500/50 p-2.5 transition-colors"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={toProxiedImageUrl(
                                m.coverUrl,
                                detectImageRef(m.coverUrl)
                              )}
                              alt={m.title}
                              className="h-14 w-10 rounded-md object-cover shrink-0 bg-slate-800"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-display text-sm font-bold text-white truncate">
                                {m.title}
                              </p>
                              <p className="text-xs text-slate-400 truncate">
                                {m.type} • {m.latestChapterLabel || "Scans VF"}
                              </p>
                            </div>
                            <ArrowRight className="h-4 w-4 text-rose-400 shrink-0" />
                          </Link>
                        ))}
                      </div>
                    ) : !loadingLocal ? (
                      <p className="text-xs text-slate-400 py-2">
                        Aucun résultat local exact pour « {query} ». Lancez la
                        recherche multi-sources ci-dessous pour l&apos;importer
                        en direct !
                      </p>
                    ) : null}
                  </div>

                  <div className="border-t border-white/10 pt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-rose-400">
                          Importation Directe Multi-Sources VF
                        </p>
                        <p className="text-xs text-slate-400">
                          Chercher « {query} » sur Anime-Sama, SushiScan &
                          Scantrad VF
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleExternalSearch}
                        disabled={loadingExternal}
                        className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-white transition-colors"
                      >
                        {loadingExternal ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <DownloadCloud className="h-3.5 w-3.5" />
                        )}
                        Chercher sur les 3 sites
                      </button>
                    </div>

                    {externalResults.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        {externalResults.map((ext) => {
                          const uid = `${ext.source}:${ext.externalId}`;
                          const isBusy = importingId === uid;
                          return (
                            <button
                              key={uid}
                              type="button"
                              disabled={Boolean(importingId)}
                              onClick={() => handleImportManga(ext)}
                              className="flex items-center gap-3 text-left rounded-xl border border-white/10 bg-[#171a26] hover:border-sky-400/50 p-2.5 transition-colors disabled:opacity-60"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={toProxiedImageUrl(
                                  ext.coverUrl,
                                  detectImageRef(ext.coverUrl)
                                )}
                                alt={ext.title}
                                className="h-14 w-10 rounded-md object-cover shrink-0 bg-slate-800"
                              />
                              <div className="min-w-0 flex-1">
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold mb-0.5 ${
                                    ext.source === "animesama"
                                      ? "bg-sky-500/20 text-sky-300"
                                      : ext.source === "sushiscan"
                                      ? "bg-orange-500/20 text-orange-300"
                                      : "bg-emerald-500/20 text-emerald-300"
                                  }`}
                                >
                                  {ext.sourceLabel}
                                </span>
                                <p className="font-display text-sm font-bold text-white truncate">
                                  {ext.title}
                                </p>
                                <p className="text-[11px] text-slate-400 truncate">
                                  {isBusy
                                    ? "Importation des scans VF..."
                                    : "Cliquer pour importer & lire"}
                                </p>
                              </div>
                              {isBusy ? (
                                <Loader2 className="h-4 w-4 animate-spin text-rose-400 shrink-0" />
                              ) : (
                                <DownloadCloud className="h-4 w-4 text-sky-400 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
