import { NextRequest } from "next/server";
import { db } from "@/db";
import { animes } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { fetchSeasonEpisodes } from "@/lib/anime-sources";
import { buildEpisodeUnifiedPlayers } from "@/lib/video-extractor";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const sp = request.nextUrl.searchParams;
    const slug = sp.get("slug") || "";
    const seasonFolder = sp.get("season") || "saison1";
    const lang = sp.get("lang") || "vf";
    const epNum = Math.max(1, parseInt(sp.get("ep") || "1", 10) || 1);

    if (!slug) {
      return Response.json(
        { error: "Paramètre slug manquant" },
        { status: 400 }
      );
    }

    const rows = await db
      .select()
      .from(animes)
      .where(eq(animes.slug, slug))
      .limit(1);

    const anime = rows[0];
    if (!anime) {
      return Response.json({ error: "Anime introuvable" }, { status: 404 });
    }

    const seasonPayload = await fetchSeasonEpisodes({
      animeSamaSlug: anime.animeSamaSlug,
      seasonFolder,
      preferredLang: lang,
    });

    const targetEp =
      seasonPayload?.episodes.find((e) => e.number === epNum) ||
      seasonPayload?.episodes[0];

    const unified = await buildEpisodeUnifiedPlayers({
      animeSlug: anime.slug,
      animeTitle: anime.title,
      animeSamaSlug: anime.animeSamaSlug,
      seasonFolder: seasonPayload?.seasonFolder || seasonFolder,
      lang: seasonPayload?.activeLang || lang,
      episodeNumber: targetEp?.number || epNum,
      jeton: seasonPayload?.jeton || "",
      episodeSources: targetEp?.players || [],
      availableLangs: seasonPayload?.availableLangs || [],
    });

    return Response.json({
      episodeNumber: targetEp?.number || epNum,
      activeLang: seasonPayload?.activeLang || lang,
      canDownload: Boolean(unified.bestDownloadStream),
      players: unified.players,
    });
  } catch (err) {
    console.error("GET /api/animes/free-players error:", err);
    return Response.json(
      { error: "Erreur lors de la préparation des lecteurs originaux" },
      { status: 500 }
    );
  }
}
