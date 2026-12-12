import { NextRequest } from "next/server";
import { db } from "@/db";
import { mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { getAvailableSourcesForManga } from "@/lib/sources";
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
      .from(mangas)
      .where(eq(mangas.slug, slug))
      .limit(1);

    const manga = rows[0];
    if (!manga) {
      return Response.json({ error: "Manga introuvable" }, { status: 404 });
    }

    await db
      .update(mangas)
      .set({ viewsCount: sql`${mangas.viewsCount} + 1` })
      .where(eq(mangas.id, manga.id));

    const sources = getAvailableSourcesForManga(manga);

    return Response.json({ manga, sources });
  } catch (err) {
    console.error("GET /api/mangas/[slug] error:", err);
    return Response.json(
      { error: "Erreur lors du chargement de la fiche" },
      { status: 500 }
    );
  }
}
