"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileImage,
  ScrollText,
  Maximize2,
  Minimize2,
  Play,
  Pause,
  Settings2,
  Loader2,
  Home,
  ArrowUp,
  Layers,
} from "lucide-react";
import type { MangaRow } from "@/db/schema";
import type { ChapterItem, SourceOption } from "@/lib/sources";
import { getReaderToken } from "@/lib/reader-session";

type ReadingMode = "scroll" | "page" | "double";
type WidthPreset = "compact" | "confort" | "large" | "full";

interface ReadApiResponse {
  manga: MangaRow;
  activeSource: string;
  activeEdition: string;
  sources: SourceOption[];
  chapters: ChapterItem[];
  currentChapter: ChapterItem | null;
  prevChapter: ChapterItem | null;
  nextChapter: ChapterItem | null;
  pages: string[];
}

const WIDTH_CLASSES: Record<WidthPreset, string> = {
  compact: "max-w-xl",
  confort: "max-w-3xl",
  large: "max-w-5xl",
  full: "max-w-none w-full",
};

function MangaReaderInner() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || "";
  const router = useRouter();
  const searchParams = useSearchParams();

  const sourceQuery = searchParams.get("source") || "";
  const editionQuery = searchParams.get("edition") || "";
  const chapterQuery = searchParams.get("chapter") || "1";
  const initialPageQuery = Math.max(
    1,
    parseInt(searchParams.get("page") || "1", 10) || 1
  );

  const [data, setData] = useState<ReadApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reader settings
  const [mode, setMode] = useState<ReadingMode>("scroll");
  const [widthPreset, setWidthPreset] = useState<WidthPreset>("confort");
  const [seamlessGap, setSeamlessGap] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Page tracking
  const [currentPage, setCurrentPage] = useState(initialPageQuery);
  const [scrollPct, setScrollPct] = useState(0);

  // Auto-scroll
  const [autoScroll, setAutoScroll] = useState(false);
  const [autoSpeed, setAutoSpeed] = useState(1.5);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  // Load preferences from localStorage
  useEffect(() => {
    const savedMode = window.localStorage.getItem(
      "samascan_mode"
    ) as ReadingMode | null;
    const savedWidth = window.localStorage.getItem(
      "samascan_width"
    ) as WidthPreset | null;
    const savedGap = window.localStorage.getItem("samascan_seamless");
    if (savedMode && ["scroll", "page", "double"].includes(savedMode)) {
      setMode(savedMode);
    }
    if (
      savedWidth &&
      ["compact", "confort", "large", "full"].includes(savedWidth)
    ) {
      setWidthPreset(savedWidth);
    }
    if (savedGap !== null) {
      setSeamlessGap(savedGap === "1");
    }
  }, []);

  const updateMode = (m: ReadingMode) => {
    setMode(m);
    window.localStorage.setItem("samascan_mode", m);
    if (m !== "scroll") setAutoScroll(false);
  };

  const updateWidth = (w: WidthPreset) => {
    setWidthPreset(w);
    window.localStorage.setItem("samascan_width", w);
  };

  const toggleGap = () => {
    setSeamlessGap((prev) => {
      const next = !prev;
      window.localStorage.setItem("samascan_seamless", next ? "1" : "0");
      return next;
    });
  };

  // Fetch chapter pages
  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    setAutoScroll(false);

    const qs = new URLSearchParams({
      slug,
      chapter: chapterQuery,
    });
    if (sourceQuery) qs.set("source", sourceQuery);
    if (editionQuery) qs.set("edition", editionQuery);

    fetch(`/api/read?${qs.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Impossible de charger ce chapitre");
        return (await res.json()) as ReadApiResponse;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        const startP = Math.min(
          Math.max(1, initialPageQuery),
          Math.max(1, payload.pages.length)
        );
        setCurrentPage(startP);
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      })
      .catch((err: Error) => {
        if (active) setErrorMsg(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, sourceQuery, editionQuery, chapterQuery, initialPageQuery]);

  const navigateToChapter = useCallback(
    (chapId: string, nextSource?: string, nextEdition?: string) => {
      const src = nextSource || data?.activeSource || sourceQuery;
      const ed = nextEdition || data?.activeEdition || editionQuery;
      const qs = new URLSearchParams();
      if (src) qs.set("source", src);
      if (ed) qs.set("edition", ed);
      qs.set("chapter", chapId);
      router.push(`/manga/${slug}/lire?${qs.toString()}`);
    },
    [data?.activeEdition, data?.activeSource, editionQuery, router, slug, sourceQuery]
  );

  const totalPages = data?.pages.length || 0;

  const goPrevPage = useCallback(() => {
    const step = mode === "double" ? 2 : 1;
    if (currentPage > 1) {
      setCurrentPage((p) => Math.max(1, p - step));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (data?.prevChapter) {
      navigateToChapter(data.prevChapter.id);
    }
  }, [currentPage, data?.prevChapter, mode, navigateToChapter]);

  const goNextPage = useCallback(() => {
    const step = mode === "double" ? 2 : 1;
    if (currentPage + step - 1 < totalPages) {
      setCurrentPage((p) => Math.min(totalPages, p + step));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (data?.nextChapter) {
      navigateToChapter(data.nextChapter.id);
    }
  }, [currentPage, data?.nextChapter, mode, navigateToChapter, totalPages]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (mode !== "scroll") {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          goNextPage();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          goPrevPage();
        }
      }
      if (e.key.toLowerCase() === "f") {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNextPage, goPrevPage, mode]);

  // Scroll listener to compute progress & approximate current page in Webtoon mode
  useEffect(() => {
    if (mode !== "scroll" || totalPages === 0) return;
    const onScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setScrollPct(100);
        return;
      }
      const ratio = Math.min(1, Math.max(0, window.scrollY / docHeight));
      setScrollPct(Math.round(ratio * 100));
      const approxPage = Math.min(
        totalPages,
        Math.max(1, Math.ceil(ratio * totalPages))
      );
      setCurrentPage(approxPage);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [mode, totalPages]);

  // Auto-scroll loop (like Anime-Sama!)
  useEffect(() => {
    if (!autoScroll || mode !== "scroll") {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }

    lastTsRef.current = 0;
    const tick = (ts: number) => {
      if (!lastTsRef.current) lastTsRef.current = ts;
      const dt = (ts - lastTsRef.current) / 1000;
      lastTsRef.current = ts;
      window.scrollBy(0, 190 * autoSpeed * dt);

      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;
      if (atBottom) {
        setAutoScroll(false);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [autoScroll, autoSpeed, mode]);

  // Persist reading progress to PostgreSQL (debounced)
  useEffect(() => {
    if (!data?.manga || !data?.currentChapter || totalPages === 0) return;
    const token = getReaderToken();
    if (!token) return;

    const timer = setTimeout(() => {
      fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          mangaSlug: data.manga.slug,
          mangaTitle: data.manga.title,
          mangaCover: data.manga.coverUrl,
          source: data.activeSource,
          editionId: data.activeEdition,
          chapterId: data.currentChapter!.id,
          chapterLabel: data.currentChapter!.label,
          chapterNumber: String(data.currentChapter!.number),
          pageIndex: currentPage,
          totalPages,
        }),
      }).catch(() => {});
    }, 650);

    return () => clearTimeout(timer);
  }, [data, currentPage, totalPages]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  const progressPercentage =
    mode === "scroll"
      ? scrollPct
      : totalPages > 0
      ? Math.round((currentPage / totalPages) * 100)
      : 0;

  return (
    <div className="min-h-screen bg-[#06070a] text-slate-100 flex flex-col">
      {/* TOP READING PROGRESS LINE */}
      <div className="fixed top-0 left-0 right-0 z-50 h-1 bg-white/10">
        <div
          className="h-full bg-gradient-to-r from-rose-600 to-rose-400 transition-all duration-150"
          style={{ width: `${progressPercentage}%` }}
        />
      </div>

      {/* STICKY READER TOOLBAR */}
      <header className="sticky top-1 z-40 border-b border-white/10 bg-[#0b0d14]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-5">
          {/* Left: Back to Fiche + Title */}
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href={`/manga/${slug}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] hover:border-rose-500/50 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition-colors"
              title="Retour à la fiche du manga"
            >
              <ArrowLeft className="h-4 w-4 text-rose-400" />
              <span className="hidden sm:inline">Fiche</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] hover:text-rose-400 p-1.5 text-slate-300"
              title="Accueil SamaScan VF"
            >
              <Home className="h-4 w-4" />
            </Link>
            <div className="min-w-0 pl-1">
              <h1 className="font-display text-xs sm:text-sm font-extrabold text-white truncate max-w-[150px] sm:max-w-[240px]">
                {data?.manga?.title || slug}
              </h1>
              <p className="font-mono text-[10px] text-rose-400 truncate">
                {data?.currentChapter?.label || "Chargement..."} • Page{" "}
                {currentPage}/{totalPages || "–"}
              </p>
            </div>
          </div>

          {/* Center: Chapter Prev / Selector / Next */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!data?.prevChapter}
              onClick={() =>
                data?.prevChapter && navigateToChapter(data.prevChapter.id)
              }
              className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#141724] hover:border-rose-500/40 disabled:opacity-35 p-1.5 text-slate-200"
              title="Chapitre précédent"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <select
              value={data?.currentChapter?.id || ""}
              onChange={(e) => navigateToChapter(e.target.value)}
              disabled={!data?.chapters?.length}
              className="max-w-[150px] sm:max-w-[210px] rounded-lg border border-white/15 bg-[#141724] px-2.5 py-1.5 font-mono text-xs font-bold text-white focus:border-rose-500 focus:outline-none"
            >
              {(data?.chapters || []).map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={!data?.nextChapter}
              onClick={() =>
                data?.nextChapter && navigateToChapter(data.nextChapter.id)
              }
              className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#141724] hover:border-rose-500/40 disabled:opacity-35 p-1.5 text-slate-200"
              title="Chapitre suivant"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Right: Mode Switcher, Auto-Scroll, Settings & Fullscreen */}
          <div className="flex items-center gap-1.5">
            <div className="hidden md:flex items-center rounded-lg border border-white/10 bg-[#141724] p-0.5">
              <button
                type="button"
                onClick={() => updateMode("scroll")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                  mode === "scroll"
                    ? "bg-rose-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <ScrollText className="h-3.5 w-3.5" />
                Défilement
              </button>
              <button
                type="button"
                onClick={() => updateMode("page")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                  mode === "page"
                    ? "bg-rose-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileImage className="h-3.5 w-3.5" />
                Page
              </button>
              <button
                type="button"
                onClick={() => updateMode("double")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                  mode === "double"
                    ? "bg-rose-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Double
              </button>
            </div>

            {mode === "scroll" && (
              <button
                type="button"
                onClick={() => setAutoScroll((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                  autoScroll
                    ? "border-rose-500 bg-rose-600 text-white"
                    : "border-white/10 bg-[#141724] text-slate-300 hover:border-rose-500/40"
                }`}
                title="Défilement automatique"
              >
                {autoScroll ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">Auto</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                settingsOpen
                  ? "border-rose-500 bg-rose-600/20 text-rose-200"
                  : "border-white/10 bg-[#141724] text-slate-200 hover:border-rose-500/40"
              }`}
              title="Réglages de lecture & Sources VF"
            >
              <Settings2 className="h-4 w-4" />
              <span className="hidden lg:inline">Options VF</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="hidden sm:inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#141724] hover:border-rose-500/40 p-1.5 text-slate-200"
              title="Plein écran (Touche F)"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* EXPANDABLE SETTINGS & SOURCE DRAWER */}
        {settingsOpen && (
          <div className="border-t border-white/10 bg-[#10131e] px-4 py-4">
            <div className="mx-auto max-w-5xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              {/* Source VF Switcher */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1 font-bold uppercase tracking-wider text-rose-400">
                  <Layers className="h-3.5 w-3.5" />
                  Source Scans VF
                </label>
                <select
                  value={`${data?.activeSource || "animesama"}:${
                    data?.activeEdition || "main"
                  }`}
                  onChange={(e) => {
                    const [src, ed] = e.target.value.split(":");
                    navigateToChapter("1", src, ed);
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#090a0f] px-2.5 py-2 font-semibold text-white"
                >
                  {(data?.sources || []).map((s) => (
                    <option
                      key={`${s.source}:${s.editionId}`}
                      value={`${s.source}:${s.editionId}`}
                    >
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mode Mobile/All */}
              <div className="space-y-1.5">
                <label className="block font-bold uppercase tracking-wider text-slate-400">
                  Mode d&apos;affichage
                </label>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: "scroll", label: "Webtoon" },
                      { id: "page", label: "1 Page" },
                      { id: "double", label: "2 Pages" },
                    ] as Array<{ id: ReadingMode; label: string }>
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateMode(m.id)}
                      className={`flex-1 rounded-lg py-2 font-bold ${
                        mode === m.id
                          ? "bg-rose-600 text-white"
                          : "bg-white/[0.06] text-slate-300"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Width / Zoom */}
              <div className="space-y-1.5">
                <label className="block font-bold uppercase tracking-wider text-slate-400">
                  Largeur des planches
                </label>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: "compact", label: "S" },
                      { id: "confort", label: "M" },
                      { id: "large", label: "L" },
                      { id: "full", label: "100%" },
                    ] as Array<{ id: WidthPreset; label: string }>
                  ).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => updateWidth(w.id)}
                      className={`flex-1 rounded-lg py-2 font-mono font-bold ${
                        widthPreset === w.id
                          ? "bg-rose-600 text-white"
                          : "bg-white/[0.06] text-slate-300"
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spacing & Auto-scroll Speed */}
              <div className="space-y-1.5">
                <label className="block font-bold uppercase tracking-wider text-slate-400">
                  Espacement & Vitesse Auto
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleGap}
                    className="flex-1 rounded-lg border border-white/10 bg-white/[0.06] py-2 font-semibold text-slate-200"
                  >
                    {seamlessGap ? "Collé (Webtoon)" : "Espacé"}
                  </button>
                  <select
                    value={String(autoSpeed)}
                    onChange={(e) => setAutoSpeed(parseFloat(e.target.value))}
                    className="rounded-lg border border-white/10 bg-[#090a0f] px-2 py-2 font-mono text-white"
                  >
                    <option value="0.8">×0.8</option>
                    <option value="1.5">×1.5</option>
                    <option value="2.5">×2.5</option>
                    <option value="4">×4.0</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* READER STAGE */}
      <div className="flex-1 flex flex-col items-center px-0 sm:px-4 py-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-32 gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-rose-500" />
            <p className="font-display text-sm font-bold text-slate-300">
              Chargement des planches haute définition en VF...
            </p>
          </div>
        ) : errorMsg ? (
          <div className="my-20 max-w-md rounded-2xl border border-rose-500/30 bg-[#11131c] p-8 text-center space-y-4">
            <p className="font-display text-lg font-bold text-white">
              {errorMsg}
            </p>
            <Link
              href={`/manga/${slug}`}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white"
            >
              Retourner choisir une autre source VF
            </Link>
          </div>
        ) : !data || data.pages.length === 0 ? (
          <div className="my-20 max-w-lg rounded-2xl border border-white/10 bg-[#11131c] p-8 text-center space-y-4">
            <p className="font-display text-lg font-bold text-white">
              Ce chapitre n&apos;est pas encore disponible sur cette source VF.
            </p>
            <p className="text-xs text-slate-400">
              Ouvrez « Options VF » en haut à droite pour basculer entre
              Anime-Sama VF, SushiScan VF et Scantrad VF.
            </p>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white"
            >
              Changer de source VF
            </button>
          </div>
        ) : mode === "scroll" ? (
          /* WEBTOON / VERTICAL SCROLL MODE */
          <div
            onDoubleClick={() => setAutoScroll((v) => !v)}
            className={`w-full ${WIDTH_CLASSES[widthPreset]} mx-auto flex flex-col items-center ${
              seamlessGap ? "gap-0" : "gap-5"
            }`}
          >
            {data.pages.map((imgUrl, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${data.currentChapter?.id}-p-${idx}`}
                src={imgUrl}
                alt={`${data.currentChapter?.label} — Page ${idx + 1}`}
                loading={idx < 3 ? "eager" : "lazy"}
                decoding="async"
                className="w-full h-auto select-none bg-[#0d0f17]"
              />
            ))}
          </div>
        ) : mode === "page" ? (
          /* SINGLE PAGE-BY-PAGE MODE */
          <div
            className={`w-full ${WIDTH_CLASSES[widthPreset]} mx-auto flex flex-col items-center space-y-4`}
          >
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = e.clientX - rect.left;
                if (x < rect.width * 0.42) {
                  goPrevPage();
                } else {
                  goNextPage();
                }
              }}
              className="relative w-full cursor-pointer select-none flex justify-center"
              title="Cliquez à gauche pour reculer, à droite pour avancer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.pages[currentPage - 1]}
                alt={`Page ${currentPage}`}
                className="max-h-[86vh] w-auto object-contain rounded-lg shadow-2xl"
              />
            </div>

            {/* Page Controls */}
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#11131c] px-4 py-2">
              <button
                type="button"
                onClick={goPrevPage}
                className="rounded-lg bg-white/[0.06] hover:bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition-colors"
              >
                ← Page préc.
              </button>
              <span className="font-mono text-xs font-bold text-slate-200">
                Page {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={goNextPage}
                className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-bold text-white transition-colors"
              >
                Page suiv. →
              </button>
            </div>
          </div>
        ) : (
          /* DOUBLE PAGE SPREAD MODE */
          <div className="w-full max-w-7xl mx-auto flex flex-col items-center space-y-4">
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (e.clientX - rect.left < rect.width / 2) goPrevPage();
                else goNextPage();
              }}
              className="grid grid-cols-1 md:grid-cols-2 gap-2 cursor-pointer select-none items-center justify-items-center"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.pages[currentPage - 1]}
                alt={`Page ${currentPage}`}
                className="max-h-[85vh] w-auto object-contain"
              />
              {data.pages[currentPage] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.pages[currentPage]}
                  alt={`Page ${currentPage + 1}`}
                  className="max-h-[85vh] w-auto object-contain"
                />
              )}
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#11131c] px-4 py-2">
              <button
                type="button"
                onClick={goPrevPage}
                className="rounded-lg bg-white/[0.06] hover:bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                ← Planches préc.
              </button>
              <span className="font-mono text-xs font-bold text-slate-200">
                Pages {currentPage}
                {currentPage < totalPages ? `–${currentPage + 1}` : ""} /{" "}
                {totalPages}
              </span>
              <button
                type="button"
                onClick={goNextPage}
                className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-bold text-white"
              >
                Planches suiv. →
              </button>
            </div>
          </div>
        )}

        {/* END OF CHAPTER NAVIGATION CARD */}
        {!loading && data && data.pages.length > 0 && (
          <div className="mt-10 mb-14 w-full max-w-2xl px-4">
            <div className="rounded-2xl border border-white/10 bg-[#11131c] p-6 text-center space-y-4">
              <p className="font-mono text-xs uppercase tracking-widest text-rose-400">
                Fin du {data.currentChapter?.label}
              </p>
              <h2 className="font-display text-xl font-extrabold text-white">
                {data.manga.title}
              </h2>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {data.prevChapter && (
                  <button
                    type="button"
                    onClick={() => navigateToChapter(data.prevChapter!.id)}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] px-4 py-3 text-xs font-bold text-slate-200"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    {data.prevChapter.label}
                  </button>
                )}

                {data.nextChapter ? (
                  <button
                    type="button"
                    onClick={() => navigateToChapter(data.nextChapter!.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-rose-600/30 transition-all"
                  >
                    Lire la suite : {data.nextChapter.label}
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <Link
                    href={`/manga/${slug}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-6 py-3 text-sm font-bold text-white"
                  >
                    À jour sur cette source VF • Retour à la fiche
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() =>
                    window.scrollTo({ top: 0, behavior: "smooth" })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-3 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  <ArrowUp className="h-4 w-4" />
                  Haut
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MangaReaderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#06070a] flex items-center justify-center">
          <Loader2 className="h-9 w-9 animate-spin text-rose-500" />
        </div>
      }
    >
      <MangaReaderInner />
    </Suspense>
  );
}
