import { NextRequest } from "next/server";
import { db } from "@/db";
import { animes, mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { syncAnimeSeasonsIfUpdated } from "@/lib/anime-sources";
import { eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    await ensureSeed();
    const { slug } = await context.params;

    const rows = await db
      .select()
      .from(animes)
      .where(eq(animes.slug, slug))
      .limit(1);

    const anime = rows[0];
    if (!anime) {
      return Response.json({ error: "Anime introuvable" }, { status: 404 });
    }

    void db
      .update(animes)
      .set({ viewsCount: sql`${animes.viewsCount} + 1` })
      .where(eq(animes.id, anime.id))
      .catch(() => {});

    const linkedMangaSlug = anime.mangaSlug || anime.slug;
    const [seasons, linkedMangaRows] = await Promise.all([
      syncAnimeSeasonsIfUpdated(anime),
      db
        .select({ slug: mangas.slug, title: mangas.title })
        .from(mangas)
        .where(eq(mangas.slug, linkedMangaSlug))
        .limit(1),
    ]);

    return Response.json({
      anime: { ...anime, seasons },
      linkedManga: linkedMangaRows[0] || null,
    });
  } catch (err) {
    console.error("GET /api/animes/[slug] error:", err);
    return Response.json(
      { error: "Erreur lors du chargement de la fiche anime" },
      { status: 500 }
    );
  }
}
