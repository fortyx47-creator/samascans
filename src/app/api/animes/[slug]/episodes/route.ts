import { NextRequest } from "next/server";
import { db } from "@/db";
import { animes } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  fetchAnimeSeasonsLive,
  fetchSeasonEpisodes,
} from "@/lib/anime-sources";
import { buildEpisodeUnifiedPlayers } from "@/lib/video-extractor";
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
    const requestedSeason = sp.get("season") || "";
    const requestedLang = sp.get("lang") || "vf";
    const withPlayers = sp.get("withPlayers") === "1";
    const epNum = Math.max(1, parseInt(sp.get("ep") || "1", 10) || 1);

    const rows = await db
      .select()
      .from(animes)
      .where(eq(animes.slug, slug))
      .limit(1);

    const anime = rows[0];
    if (!anime) {
      return Response.json({ error: "Anime introuvable" }, { status: 404 });
    }

    const { syncAnimeSeasonsIfUpdated } = await import("@/lib/anime-sources");
    const seasons = await syncAnimeSeasonsIfUpdated(
      anime,
      sp.get("refresh") === "1"
    );

    const chosenSeason =
      seasons.find(
        (s) => s.folder === requestedSeason || s.id === requestedSeason
      ) ||
      seasons[0] || {
        id: "saison1",
        label: "Saison 1",
        folder: "saison1",
      };

    const payload = await fetchSeasonEpisodes({
      animeSamaSlug: anime.animeSamaSlug,
      seasonFolder: chosenSeason.folder,
      preferredLang: requestedLang,
      forceRefresh: sp.get("refresh") === "1",
    });

    if (!payload) {
      return Response.json({
        anime,
        seasons,
        activeSeason: chosenSeason,
        activeLang: requestedLang,
        availableLangs: [],
        jeton: "",
        episodes: [],
        players: [],
        canDownload: false,
      });
    }

    if (withPlayers) {
      const targetEp =
        payload.episodes.find((e) => e.number === epNum) || payload.episodes[0];
      const unified = targetEp
        ? await buildEpisodeUnifiedPlayers({
            animeSlug: anime.slug,
            animeTitle: anime.title,
            animeSamaSlug: anime.animeSamaSlug,
            seasonFolder: payload.seasonFolder,
            lang: payload.activeLang,
            episodeNumber: targetEp.number,
            jeton: payload.jeton,
            episodeSources: targetEp.players,
            availableLangs: payload.availableLangs,
          })
        : { players: [], bestDownloadStream: null };

      return Response.json({
        anime,
        seasons,
        activeSeason: chosenSeason,
        activeLang: payload.activeLang,
        availableLangs: payload.availableLangs,
        jeton: payload.jeton,
        episodes: payload.episodes,
        players: unified.players,
        canDownload: Boolean(unified.bestDownloadStream),
      });
    }

    return Response.json({
      anime,
      seasons,
      activeSeason: chosenSeason,
      activeLang: payload.activeLang,
      availableLangs: payload.availableLangs,
      jeton: payload.jeton,
      episodes: payload.episodes,
    });
  } catch (err) {
    console.error("GET /api/animes/[slug]/episodes error:", err);
    return Response.json(
      { error: "Impossible de charger les épisodes de cette saison" },
      { status: 500 }
    );
  }
}
