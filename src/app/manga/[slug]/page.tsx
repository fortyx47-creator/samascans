import { notFound } from "next/navigation";
import { db } from "@/db";
import { animes, comments, mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { getAvailableSourcesForManga } from "@/lib/sources";
import { MangaDetailView } from "@/components/MangaDetailView";
import { desc, eq, or, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function MangaDetailPage(props: {
  params: Promise<{ slug: string }>;
}) {
  await ensureSeed();
  const { slug } = await props.params;

  const rows = await db
    .select()
    .from(mangas)
    .where(eq(mangas.slug, slug))
    .limit(1);

  const manga = rows[0];
  if (!manga) {
    notFound();
  }

  void db
    .update(mangas)
    .set({ viewsCount: sql`${mangas.viewsCount} + 1` })
    .where(eq(mangas.id, manga.id))
    .catch(() => {});

  const [initialComments, linkedAnimeRows] = await Promise.all([
    db
      .select()
      .from(comments)
      .where(eq(comments.mangaSlug, manga.slug))
      .orderBy(desc(comments.createdAt))
      .limit(30),
    db
      .select({
        slug: animes.slug,
        title: animes.title,
        episodesInfo: animes.episodesInfo,
      })
      .from(animes)
      .where(or(eq(animes.slug, manga.slug), eq(animes.mangaSlug, manga.slug)))
      .limit(1),
  ]);

  const sources = getAvailableSourcesForManga(manga);

  return (
    <MangaDetailView
      manga={manga}
      sources={sources}
      initialComments={initialComments}
      linkedAnime={linkedAnimeRows[0] || null}
    />
  );
}
