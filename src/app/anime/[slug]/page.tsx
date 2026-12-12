import { notFound } from "next/navigation";
import { db } from "@/db";
import { animes, comments, mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { syncAnimeSeasonsIfUpdated } from "@/lib/anime-sources";
import { ensureEpisodeSyncDaemonStarted } from "@/lib/anime-episode-sync";
import { AnimeDetailView } from "@/components/AnimeDetailView";
import { desc, eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export default async function AnimeDetailPage(props: {
  params: Promise<{ slug: string }>;
}) {
  await ensureSeed();
  ensureEpisodeSyncDaemonStarted();
  const { slug } = await props.params;

  const rows = await db
    .select()
    .from(animes)
    .where(eq(animes.slug, slug))
    .limit(1);

  const anime = rows[0];
  if (!anime) {
    notFound();
  }

  void db
    .update(animes)
    .set({ viewsCount: sql`${animes.viewsCount} + 1` })
    .where(eq(animes.id, anime.id))
    .catch(() => {});

  const targetMangaSlug = anime.mangaSlug || anime.slug;
  const [seasons, linkedMangaRows, initialComments] = await Promise.all([
    syncAnimeSeasonsIfUpdated(anime),
    db
      .select({ slug: mangas.slug, title: mangas.title })
      .from(mangas)
      .where(eq(mangas.slug, targetMangaSlug))
      .limit(1),
    db
      .select()
      .from(comments)
      .where(eq(comments.mangaSlug, `anime:${anime.slug}`))
      .orderBy(desc(comments.createdAt))
      .limit(30),
  ]);

  return (
    <AnimeDetailView
      anime={{ ...anime, seasons }}
      linkedManga={linkedMangaRows[0] || null}
      initialComments={initialComments}
    />
  );
}
