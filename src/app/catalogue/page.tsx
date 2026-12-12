"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  DownloadCloud,
  Loader2,
  Filter,
  Sparkles,
  RotateCcw,
} from "lucide-react";
import type { MangaRow } from "@/db/schema";
import type { ExternalSearchResult } from "@/lib/sources";
import { MangaCard } from "@/components/MangaCard";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";

const GENRE_OPTIONS = [
  "all",
  "Action",
  "Aventure",
  "Shōnen",
  "Seinen",
  "Dark Fantasy",
  "Fantastique",
  "Surnaturel",
  "Webtoon",
  "Sport",
  "Historique",
  "Comédie",
  "Arts Martiaux",
];

function CatalogueContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const initialGenre = searchParams.get("genre") || "all";
  const initialSort = searchParams.get("sort") || "populaire";
  const initialImportOpen = searchParams.get("import") === "1";

  const [mangas, setMangas] = useState<MangaRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [genreFilter, setGenreFilter] = useState(initialGenre);
  const [sortBy, setSortBy] = useState(initialSort);

  // External multi-site importer state
  const [importOpen, setImportOpen] = useState(initialImportOpen);
  const [extQuery, setExtQuery] = useState("");
  const [extResults, setExtResults] = useState<ExternalSearchResult[]>([]);
  const [extLoading, setExtLoading] = useState(false);
  const [importingUid, setImportingUid] = useState<string | null>(null);

  useEffect(() => {
    setImportOpen(searchParams.get("import") === "1");
    const g = searchParams.get("genre");
    if (g) setGenreFilter(g);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch("/api/mangas")
      .then((r) => r.json())
      .then((d: { mangas?: MangaRow[] }) => {
        if (active) setMangas(d.mangas || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredMangas = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = mangas.filter((m) => {
      if (q) {
        const hay = `${m.title} ${m.altTitles || ""} ${m.author || ""} ${(
          m.genres || []
        ).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (
        typeFilter !== "all" &&
        m.type.toLowerCase() !== typeFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        statusFilter !== "all" &&
        m.status.toLowerCase() !== statusFilter.toLowerCase()
      ) {
        return false;
      }
      if (sourceFilter === "animesama" && !m.animeSamaOeuvreName) {
        return false;
      }
      if (sourceFilter === "sushiscan" && !m.sushiScanSlug) {
        return false;
      }
      if (
        genreFilter !== "all" &&
        !m.genres.some((g) => g.toLowerCase() === genreFilter.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === "az") {
      list.sort((a, b) => a.title.localeCompare(b.title, "fr"));
    } else if (sortBy === "note") {
      list.sort(
        (a, b) => parseFloat(b.ratingAvg || "0") - parseFloat(a.ratingAvg || "0")
      );
    } else {
      list.sort((a, b) => b.viewsCount - a.viewsCount);
    }

    return list;
  }, [mangas, query, typeFilter, statusFilter, sourceFilter, genreFilter, sortBy]);

  const handleRunExternalSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const target = extQuery.trim() || query.trim();
    if (target.length < 2) return;
    if (!extQuery.trim() && query.trim()) setExtQuery(query.trim());

    setExtLoading(true);
    try {
      const res = await fetch(
        `/api/external-search?q=${encodeURIComponent(target)}`
      );
      const data = (await res.json()) as { results?: ExternalSearchResult[] };
      setExtResults(data.results || []);
    } catch {
      setExtResults([]);
    } finally {
      setExtLoading(false);
    }
  };

  const handleImportExternal = async (item: ExternalSearchResult) => {
    const uid = `${item.source}:${item.externalId}`;
    setImportingUid(uid);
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
        router.push(`/manga/${data.manga.slug}`);
      }
    } finally {
      setImportingUid(null);
    }
  };

  const resetFilters = () => {
    setQuery("");
    setTypeFilter("all");
    setStatusFilter("all");
    setSourceFilter("all");
    setGenreFilter("all");
    setSortBy("populaire");
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5">
          <span className="font-mono text-xs font-bold uppercase tracking-widest text-rose-400">
            カタログ • MULTI-SOURCES VF
          </span>
          <h1 className="font-display text-3xl font-black text-white">
            Catalogue des Mangas & Manhwas VF
          </h1>
          <p className="text-sm text-slate-400">
            Explorez notre bibliothèque vérifiée ou importez en direct n&apos;importe
            quel scan depuis Anime-Sama, SushiScan et Scantrad VF.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setImportOpen((v) => !v)}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-all ${
            importOpen
              ? "bg-white/10 text-white border border-white/20"
              : "bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/25"
          }`}
        >
          <DownloadCloud className="h-4 w-4" />
          {importOpen
            ? "Masquer l'importateur distant"
            : "Importer depuis Anime-Sama / SushiScan"}
        </button>
      </div>

      {/* LIVE MULTI-SOURCE IMPORTER PANEL */}
      {importOpen && (
        <section className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-[#171222] via-[#121521] to-[#101822] p-5 sm:p-6 space-y-5 shadow-xl">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-400">
              <Sparkles className="h-3.5 w-3.5" />
              Importateur Live Multi-Sites VF
            </div>
            <h2 className="font-display text-xl font-extrabold text-white">
              Prendre n&apos;importe quel manga sur Anime-Sama, SushiScan ou
              Scantrad VF
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Tapez le titre d&apos;un manga (ex :{" "}
              <button
                type="button"
                onClick={() => setExtQuery("Tokyo Ghoul")}
                className="underline text-rose-300 hover:text-white"
              >
                Tokyo Ghoul
              </button>
              ,{" "}
              <button
                type="button"
                onClick={() => setExtQuery("Vagabond")}
                className="underline text-rose-300 hover:text-white"
              >
                Vagabond
              </button>
              ,{" "}
              <button
                type="button"
                onClick={() => setExtQuery("Dr Stone")}
                className="underline text-rose-300 hover:text-white"
              >
                Dr Stone
              </button>
              ,{" "}
              <button
                type="button"
                onClick={() => setExtQuery("Blue Box")}
                className="underline text-rose-300 hover:text-white"
              >
                Blue Box
              </button>
              ,{" "}
              <button
                type="button"
                onClick={() => setExtQuery("Fire Force")}
                className="underline text-rose-300 hover:text-white"
              >
                Fire Force
              </button>
              ) puis cliquez sur un résultat pour l&apos;ajouter à SamaScan VF.
            </p>
          </div>

          <form
            onSubmit={handleRunExternalSearch}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={extQuery}
                onChange={(e) => setExtQuery(e.target.value)}
                placeholder="Nom du manga ou manhwa à récupérer sur Anime-Sama / SushiScan..."
                className="w-full rounded-xl border border-white/15 bg-[#0b0d14] pl-10 pr-4 py-3 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={extLoading || extQuery.trim().length < 2}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 px-6 py-3 text-sm font-bold text-white transition-colors"
            >
              {extLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <DownloadCloud className="h-4 w-4" />
              )}
              Rechercher en direct
            </button>
          </form>

          {extResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
              {extResults.map((ext) => {
                const uid = `${ext.source}:${ext.externalId}`;
                const busy = importingUid === uid;
                return (
                  <button
                    key={uid}
                    type="button"
                    disabled={Boolean(importingUid)}
                    onClick={() => handleImportExternal(ext)}
                    className="flex items-center gap-3.5 text-left rounded-xl border border-white/10 bg-[#11131c] hover:border-rose-500/60 p-3 transition-all disabled:opacity-60"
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
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                          ext.source === "animesama"
                            ? "bg-sky-500/20 text-sky-300"
                            : ext.source === "sushiscan"
                            ? "bg-orange-500/20 text-orange-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {ext.sourceLabel}
                      </span>
                      <h3 className="font-display text-sm font-bold text-white truncate">
                        {ext.title}
                      </h3>
                      <p className="text-xs text-slate-400 truncate">
                        {busy
                          ? "Importation des chapitres VF..."
                          : ext.latestInfo || "Importer & ouvrir les scans VF"}
                      </p>
                    </div>
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin text-rose-400 shrink-0" />
                    ) : (
                      <DownloadCloud className="h-4 w-4 text-rose-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* FILTER CONTROLS */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#11131c] p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filtrer dans le catalogue (titre, auteur, genre)..."
              className="w-full rounded-xl border border-white/10 bg-[#0b0d14] pl-9 pr-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2.5 text-sm text-slate-200 focus:border-rose-500 focus:outline-none"
          >
            <option value="all">Tous les formats</option>
            <option value="Manga">Manga (Japon)</option>
            <option value="Manhwa">Manhwa / Webtoon</option>
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2.5 text-sm text-slate-200 focus:border-rose-500 focus:outline-none"
          >
            <option value="all">Toutes les sources VF</option>
            <option value="animesama">Source : Anime-Sama VF</option>
            <option value="sushiscan">Source : SushiScan VF</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2.5 text-sm text-slate-200 focus:border-rose-500 focus:outline-none"
          >
            <option value="populaire">Trier : Popularité</option>
            <option value="note">Trier : Meilleures notes</option>
            <option value="az">Trier : Ordre A-Z</option>
          </select>
        </div>

        {/* Genre Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-400 mr-1">
            <Filter className="h-3.5 w-3.5 text-rose-400" />
            Genres :
          </span>
          {GENRE_OPTIONS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenreFilter(g)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                genreFilter.toLowerCase() === g.toLowerCase()
                  ? "bg-rose-600 text-white"
                  : "bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]"
              }`}
            >
              {g === "all" ? "Tous" : g}
            </button>
          ))}

          {(query ||
            typeFilter !== "all" ||
            statusFilter !== "all" ||
            sourceFilter !== "all" ||
            genreFilter !== "all") && (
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
      </section>

      {/* CATALOG GRID */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
          <p className="text-sm text-slate-400">
            Chargement du catalogue VF...
          </p>
        </div>
      ) : filteredMangas.length > 0 ? (
        <div className="space-y-4">
          <p className="text-xs font-medium text-slate-400">
            {filteredMangas.length} œuvre{filteredMangas.length > 1 ? "s" : ""}{" "}
            disponible{filteredMangas.length > 1 ? "s" : ""} en lecture VF
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {filteredMangas.map((manga) => (
              <MangaCard key={manga.slug} manga={manga} />
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-[#11131c] p-10 text-center space-y-4">
          <p className="font-display text-lg font-bold text-white">
            Aucun manga ne correspond à ce filtre local
          </p>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Vous cherchez « {query || "un autre titre"} » ? Lancez une recherche
            en direct sur Anime-Sama, SushiScan et Scantrad VF pour l&apos;importer
            immédiatement !
          </p>
          <button
            type="button"
            onClick={() => {
              setImportOpen(true);
              if (query.trim()) setExtQuery(query.trim());
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-2.5 text-sm font-bold text-white"
          >
            <DownloadCloud className="h-4 w-4" />
            Importer « {query || "un manga"} » depuis les sources VF
          </button>
        </div>
      )}
    </div>
  );
}

export default function CataloguePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
        </div>
      }
    >
      <CatalogueContent />
    </Suspense>
  );
}
