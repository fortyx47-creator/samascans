import { NextRequest } from "next/server";
import { db } from "@/db";
import { animeBookmarks, animes, users } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { resolveReaderIdentity } from "@/lib/auth";
import { and, desc, eq, inArray, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const fallbackToken = request.nextUrl.searchParams.get("token") || "";
    const animeSlug = request.nextUrl.searchParams.get("slug") || "";
    const { effectiveToken } = await resolveReaderIdentity(
      request,
      fallbackToken
    );

    if (!effectiveToken) {
      return Response.json({ bookmarks: [] });
    }

    if (animeSlug) {
      const single = await db
        .select()
        .from(animeBookmarks)
        .where(
          and(
            eq(animeBookmarks.readerToken, effectiveToken),
            eq(animeBookmarks.animeSlug, animeSlug)
          )
        )
        .limit(1);
      return Response.json({ bookmark: single[0] || null });
    }

    const rows = await db
      .select()
      .from(animeBookmarks)
      .where(eq(animeBookmarks.readerToken, effectiveToken))
      .orderBy(desc(animeBookmarks.createdAt));

    if (rows.length === 0) {
      return Response.json({ bookmarks: [] });
    }

    const slugs = rows.map((r) => r.animeSlug);
    const animeList = await db
      .select()
      .from(animes)
      .where(inArray(animes.slug, slugs));
    const bySlug = new Map(animeList.map((a) => [a.slug, a]));

    const enriched = rows
      .map((b) => ({
        ...b,
        anime: bySlug.get(b.animeSlug) || null,
      }))
      .filter((x) => x.anime !== null);

    return Response.json({ bookmarks: enriched });
  } catch (err) {
    console.error("GET /api/anime-bookmarks error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      token?: string;
      animeSlug?: string;
      listStatus?: string;
    };

    const { user, effectiveToken } = await resolveReaderIdentity(
      request,
      body.token
    );

    if (!effectiveToken || !body.animeSlug) {
      return Response.json({ error: "Paramètres manquants" }, { status: 400 });
    }

    const existing = await db
      .select({ id: animeBookmarks.id })
      .from(animeBookmarks)
      .where(
        and(
          eq(animeBookmarks.readerToken, effectiveToken),
          eq(animeBookmarks.animeSlug, body.animeSlug)
        )
      )
      .limit(1);

    const status = body.listStatus || "favori";
    const [saved] = await db
      .insert(animeBookmarks)
      .values({
        readerToken: effectiveToken,
        animeSlug: body.animeSlug,
        listStatus: status,
      })
      .onConflictDoUpdate({
        target: [animeBookmarks.readerToken, animeBookmarks.animeSlug],
        set: { listStatus: status },
      })
      .returning();

    if (user && !existing[0]) {
      await db
        .update(users)
        .set({ xpPoints: sql`${users.xpPoints} + 10` })
        .where(eq(users.id, user.id));
    }

    return Response.json({ bookmark: saved });
  } catch (err) {
    console.error("POST /api/anime-bookmarks error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await ensureSeed();
    const fallbackToken = request.nextUrl.searchParams.get("token") || "";
    const animeSlug = request.nextUrl.searchParams.get("slug") || "";
    const { effectiveToken } = await resolveReaderIdentity(
      request,
      fallbackToken
    );

    if (!effectiveToken || !animeSlug) {
      return Response.json({ error: "Paramètres manquants" }, { status: 400 });
    }

    await db
      .delete(animeBookmarks)
      .where(
        and(
          eq(animeBookmarks.readerToken, effectiveToken),
          eq(animeBookmarks.animeSlug, animeSlug)
        )
      );

    return Response.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/anime-bookmarks error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
