import { NextRequest } from "next/server";
import { db } from "@/db";
import { mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  fetchAnimeSamaChapters,
  fetchAnimeSamaPages,
  fetchMangaDexChapters,
  fetchMangaDexPages,
  fetchSushiScanChapters,
  fetchSushiScanPages,
  getAvailableSourcesForManga,
  type ChapterItem,
  type SourceId,
} from "@/lib/sources";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const sp = request.nextUrl.searchParams;
    const slug = sp.get("slug") || "";
    const sourceParam = (sp.get("source") || "") as SourceId;
    const editionId = sp.get("edition") || undefined;
    const requestedChapId = sp.get("chapter") || "";

    if (!slug) {
      return Response.json({ error: "Paramètre slug requis" }, { status: 400 });
    }

    const rows = await db
      .select()
      .from(mangas)
      .where(eq(mangas.slug, slug))
      .limit(1);

    const manga = rows[0];
    if (!manga) {
      return Response.json({ error: "Manga introuvable" }, { status: 404 });
    }

    const available = getAvailableSourcesForManga(manga);
    const chosenOption =
      available.find(
        (s) =>
          s.source === sourceParam &&
          (!editionId || s.editionId === editionId)
      ) ||
      available.find((s) => s.source === sourceParam) ||
      available[0];

    const activeSource = chosenOption?.source || "animesama";
    const activeEdition = chosenOption?.editionId || "main";

    let chapters: ChapterItem[] = [];
    if (activeSource === "animesama") {
      chapters = await fetchAnimeSamaChapters(manga, activeEdition);
    } else if (activeSource === "sushiscan") {
      chapters = await fetchSushiScanChapters(manga.sushiScanSlug);
    } else {
      chapters = await fetchMangaDexChapters(manga);
    }

    // Fallback to any working source if empty
    let effectiveSource = activeSource;
    let effectiveEdition = activeEdition;
    if (chapters.length === 0) {
      for (const opt of available) {
        if (opt.source === activeSource && opt.editionId === activeEdition) {
          continue;
        }
        const alt =
          opt.source === "animesama"
            ? await fetchAnimeSamaChapters(manga, opt.editionId)
            : opt.source === "sushiscan"
            ? await fetchSushiScanChapters(manga.sushiScanSlug)
            : await fetchMangaDexChapters(manga);
        if (alt.length > 0) {
          chapters = alt;
          effectiveSource = opt.source;
          effectiveEdition = opt.editionId;
          break;
        }
      }
    }

    if (chapters.length === 0) {
      return Response.json({
        manga,
        activeSource: effectiveSource,
        activeEdition: effectiveEdition,
        sources: available,
        chapters: [],
        currentChapter: null,
        prevChapter: null,
        nextChapter: null,
        pages: [],
      });
    }

    let currentIdx = chapters.findIndex((c) => c.id === requestedChapId);
    if (currentIdx === -1 && requestedChapId === "latest") {
      currentIdx = chapters.length - 1;
    }
    if (currentIdx === -1 && requestedChapId) {
      const byNum = chapters.findIndex(
        (c) => String(c.number) === requestedChapId
      );
      if (byNum !== -1) currentIdx = byNum;
    }
    if (currentIdx === -1) {
      currentIdx = 0;
    }

    const currentChapter = chapters[currentIdx];
    const prevChapter = currentIdx > 0 ? chapters[currentIdx - 1] : null;
    const nextChapter =
      currentIdx < chapters.length - 1 ? chapters[currentIdx + 1] : null;

    let pages: string[] = [];
    if (effectiveSource === "animesama") {
      pages = await fetchAnimeSamaPages(
        manga,
        currentChapter.id,
        effectiveEdition
      );
    } else if (effectiveSource === "sushiscan") {
      pages = await fetchSushiScanPages(currentChapter.id);
    } else {
      pages = await fetchMangaDexPages(currentChapter.id);
    }

    return Response.json({
      manga,
      activeSource: effectiveSource,
      activeEdition: effectiveEdition,
      sources: available,
      chapters,
      currentChapter,
      prevChapter,
      nextChapter,
      pages,
    });
  } catch (err) {
    console.error("GET /api/read error:", err);
    return Response.json(
      { error: "Erreur lors du chargement des pages du chapitre" },
      { status: 500 }
    );
  }
}
