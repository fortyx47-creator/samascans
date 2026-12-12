import { db } from "@/db";
import { animes, comments, mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  ensureServerAiDaemonStarted,
  runAutoPilotCycle,
} from "@/lib/ai-curator";
import {
  ensureEpisodeSyncDaemonStarted,
  getLatestAutoAddedEpisodes,
} from "@/lib/anime-episode-sync";
import { memGet, memSet } from "@/lib/fast-cache";
import { HomeShowcase } from "@/components/HomeShowcase";
import { count, desc } from "drizzle-orm";
import type {
  AnimeRow,
  CommentRow,
  LatestEpisodeReleaseRow,
  MangaRow,
} from "@/db/schema";

export const dynamic = "force-dynamic";

interface HomeCachedData {
  allMangas: MangaRow[];
  topAnimes: AnimeRow[];
  totalAnimesCount: number;
  recentComments: CommentRow[];
  latestEpisodes: LatestEpisodeReleaseRow[];
}

export default async function HomePage() {
  await ensureSeed();
  ensureServerAiDaemonStarted();
  ensureEpisodeSyncDaemonStarted();

  void runAutoPilotCycle({ onlyIfDue: true }).catch(() => {});

  let cached = memGet<HomeCachedData>("home:payload");
  if (!cached) {
    const [allMangas, topAnimes, animeTotalRows, recentComments, latestEpisodes] =
      await Promise.all([
        db.select().from(mangas).orderBy(desc(mangas.viewsCount)),
        db.select().from(animes).orderBy(desc(animes.viewsCount)).limit(24),
        db.select({ value: count() }).from(animes),
        db.select().from(comments).orderBy(desc(comments.createdAt)).limit(6),
        getLatestAutoAddedEpisodes(8),
      ]);
    cached = {
      allMangas,
      topAnimes,
      totalAnimesCount: animeTotalRows[0]?.value ?? topAnimes.length,
      recentComments,
      latestEpisodes,
    };
    memSet("home:payload", cached, 20 * 1000);
  }

  return (
    <HomeShowcase
      allMangas={cached.allMangas}
      allAnimes={cached.topAnimes}
      totalAnimesCount={cached.totalAnimesCount}
      recentComments={cached.recentComments}
      latestEpisodes={cached.latestEpisodes}
    />
  );
}
