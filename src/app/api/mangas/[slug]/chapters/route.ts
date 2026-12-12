import { NextRequest } from "next/server";
import { db } from "@/db";
import { mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  fetchAnimeSamaChapters,
  fetchMangaDexChapters,
  fetchSushiScanChapters,
  getAvailableSourcesForManga,
  type ChapterItem,
  type SourceId,
} from "@/lib/sources";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    await ensureSeed();
    const { slug } = await context.params;
    const sp = request.nextUrl.searchParams;
    const requestedSource = sp.get("source") as SourceId | null;
    const requestedEdition = sp.get("edition") || undefined;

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
    const orderedCandidates = [...available];

    if (requestedSource) {
      orderedCandidates.sort((a, b) => {
        const aMatch =
          a.source === requestedSource &&
          (!requestedEdition || a.editionId === requestedEdition)
            ? 0
            : a.source === requestedSource
            ? 1
            : 2;
        const bMatch =
          b.source === requestedSource &&
          (!requestedEdition || b.editionId === requestedEdition)
            ? 0
            : b.source === requestedSource
            ? 1
            : 2;
        return aMatch - bMatch;
      });
    }

    let chapters: ChapterItem[] = [];
    let activeSource = orderedCandidates[0]?.source || "animesama";
    let activeEdition = orderedCandidates[0]?.editionId || "main";

    for (const candidate of orderedCandidates) {
      let list: ChapterItem[] = [];
      if (candidate.source === "animesama") {
        list = await fetchAnimeSamaChapters(manga, candidate.editionId);
      } else if (candidate.source === "sushiscan") {
        list = await fetchSushiScanChapters(manga.sushiScanSlug);
      } else if (candidate.source === "mangadex") {
        list = await fetchMangaDexChapters(manga);
      }

      if (list.length > 0) {
        chapters = list;
        activeSource = candidate.source;
        activeEdition = candidate.editionId;
        break;
      }
    }

    return Response.json({
      activeSource,
      activeEdition,
      sources: available,
      chapters,
    });
  } catch (err) {
    console.error("GET /api/mangas/[slug]/chapters error:", err);
    return Response.json(
      { error: "Impossible de récupérer les chapitres VF" },
      { status: 500 }
    );
  }
}
