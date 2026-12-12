import { NextRequest } from "next/server";
import { db } from "@/db";
import { animeProgress, users } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { resolveReaderIdentity } from "@/lib/auth";
import { and, desc, eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const fallbackToken = request.nextUrl.searchParams.get("token") || "";
    const slug = request.nextUrl.searchParams.get("slug") || "";
    const { effectiveToken } = await resolveReaderIdentity(
      request,
      fallbackToken
    );

    if (!effectiveToken) {
      return Response.json({ history: [] });
    }

    if (slug) {
      const row = await db
        .select()
        .from(animeProgress)
        .where(
          and(
            eq(animeProgress.readerToken, effectiveToken),
            eq(animeProgress.animeSlug, slug)
          )
        )
        .limit(1);
      return Response.json({ progress: row[0] || null });
    }

    const history = await db
      .select()
      .from(animeProgress)
      .where(eq(animeProgress.readerToken, effectiveToken))
      .orderBy(desc(animeProgress.updatedAt))
      .limit(30);

    return Response.json({ history });
  } catch (err) {
    console.error("GET /api/anime-progress error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      token?: string;
      animeSlug?: string;
      animeTitle?: string;
      animeCover?: string;
      seasonFolder?: string;
      seasonLabel?: string;
      lang?: string;
      episodeNumber?: number;
      episodeLabel?: string;
      totalEpisodes?: number;
    };

    const { user, effectiveToken } = await resolveReaderIdentity(
      request,
      body.token
    );

    if (!effectiveToken || !body.animeSlug || !body.seasonFolder) {
      return Response.json({ error: "Données incomplètes" }, { status: 400 });
    }

    const epNum = Math.max(1, body.episodeNumber || 1);

    const previous = await db
      .select({
        seasonFolder: animeProgress.seasonFolder,
        episodeNumber: animeProgress.episodeNumber,
      })
      .from(animeProgress)
      .where(
        and(
          eq(animeProgress.readerToken, effectiveToken),
          eq(animeProgress.animeSlug, body.animeSlug)
        )
      )
      .limit(1);

    const isNewEpisodeWatched =
      !previous[0] ||
      previous[0].seasonFolder !== body.seasonFolder ||
      previous[0].episodeNumber !== epNum;

    const [saved] = await db
      .insert(animeProgress)
      .values({
        readerToken: effectiveToken,
        animeSlug: body.animeSlug,
        animeTitle: body.animeTitle || body.animeSlug,
        animeCover: body.animeCover || "",
        seasonFolder: body.seasonFolder,
        seasonLabel: body.seasonLabel || body.seasonFolder,
        lang: body.lang || "vf",
        episodeNumber: epNum,
        episodeLabel: body.episodeLabel || `Épisode ${epNum}`,
        totalEpisodes: Math.max(1, body.totalEpisodes || epNum),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [animeProgress.readerToken, animeProgress.animeSlug],
        set: {
          animeTitle: body.animeTitle || body.animeSlug,
          animeCover: body.animeCover || "",
          seasonFolder: body.seasonFolder,
          seasonLabel: body.seasonLabel || body.seasonFolder,
          lang: body.lang || "vf",
          episodeNumber: epNum,
          episodeLabel: body.episodeLabel || `Épisode ${epNum}`,
          totalEpisodes: Math.max(1, body.totalEpisodes || epNum),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (user && isNewEpisodeWatched) {
      await db
        .update(users)
        .set({
          episodesWatchedCount: sql`${users.episodesWatchedCount} + 1`,
          xpPoints: sql`${users.xpPoints} + 20`,
        })
        .where(eq(users.id, user.id));
    }

    return Response.json({ progress: saved });
  } catch (err) {
    console.error("POST /api/anime-progress error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await ensureSeed();
    const fallbackToken = request.nextUrl.searchParams.get("token") || "";
    const slug = request.nextUrl.searchParams.get("slug") || "";
    const { effectiveToken } = await resolveReaderIdentity(
      request,
      fallbackToken
    );

    if (!effectiveToken) {
      return Response.json({ error: "Token requis" }, { status: 400 });
    }

    if (slug) {
      await db
        .delete(animeProgress)
        .where(
          and(
            eq(animeProgress.readerToken, effectiveToken),
            eq(animeProgress.animeSlug, slug)
          )
        );
    } else {
      await db
        .delete(animeProgress)
        .where(eq(animeProgress.readerToken, effectiveToken));
    }

    return Response.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/anime-progress error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
