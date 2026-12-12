import { ensureSeed } from "@/lib/ensure-seed";
import {
  ensureEpisodeSyncDaemonStarted,
  getLatestAutoAddedEpisodes,
  syncLatestAnimeEpisodes,
} from "@/lib/anime-episode-sync";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeed();
    ensureEpisodeSyncDaemonStarted();
    const episodes = await getLatestAutoAddedEpisodes(18);
    return Response.json({ episodes });
  } catch (err) {
    console.error("GET /api/animes/latest-episodes error:", err);
    return Response.json({ episodes: [] }, { status: 500 });
  }
}

export async function POST() {
  try {
    await ensureSeed();
    ensureEpisodeSyncDaemonStarted();
    const episodes = await syncLatestAnimeEpisodes({ force: true });
    return Response.json({
      episodes: episodes.slice(0, 18),
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("POST /api/animes/latest-episodes error:", err);
    return Response.json(
      { error: "Erreur lors de la synchronisation des nouveaux épisodes" },
      { status: 500 }
    );
  }
}
