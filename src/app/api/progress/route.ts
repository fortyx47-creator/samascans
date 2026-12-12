import { NextRequest } from "next/server";
import { db } from "@/db";
import { readingProgress, users } from "@/db/schema";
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
        .from(readingProgress)
        .where(
          and(
            eq(readingProgress.readerToken, effectiveToken),
            eq(readingProgress.mangaSlug, slug)
          )
        )
        .limit(1);
      return Response.json({ progress: row[0] || null });
    }

    const history = await db
      .select()
      .from(readingProgress)
      .where(eq(readingProgress.readerToken, effectiveToken))
      .orderBy(desc(readingProgress.updatedAt))
      .limit(30);

    return Response.json({ history });
  } catch (err) {
    console.error("GET /api/progress error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      token?: string;
      mangaSlug?: string;
      mangaTitle?: string;
      mangaCover?: string;
      source?: string;
      editionId?: string;
      chapterId?: string;
      chapterLabel?: string;
      chapterNumber?: string;
      pageIndex?: number;
      totalPages?: number;
    };

    const { user, effectiveToken } = await resolveReaderIdentity(
      request,
      body.token
    );

    if (!effectiveToken || !body.mangaSlug || !body.chapterId) {
      return Response.json({ error: "Données incomplètes" }, { status: 400 });
    }

    const previous = await db
      .select({ chapterId: readingProgress.chapterId })
      .from(readingProgress)
      .where(
        and(
          eq(readingProgress.readerToken, effectiveToken),
          eq(readingProgress.mangaSlug, body.mangaSlug)
        )
      )
      .limit(1);

    const isNewChapterRead =
      !previous[0] || previous[0].chapterId !== body.chapterId;

    const [saved] = await db
      .insert(readingProgress)
      .values({
        readerToken: effectiveToken,
        mangaSlug: body.mangaSlug,
        mangaTitle: body.mangaTitle || body.mangaSlug,
        mangaCover: body.mangaCover || "",
        source: body.source || "animesama",
        editionId: body.editionId || "main",
        chapterId: body.chapterId,
        chapterLabel: body.chapterLabel || `Chapitre ${body.chapterId}`,
        chapterNumber: body.chapterNumber || body.chapterId,
        pageIndex: Math.max(1, body.pageIndex || 1),
        totalPages: Math.max(1, body.totalPages || 1),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [readingProgress.readerToken, readingProgress.mangaSlug],
        set: {
          mangaTitle: body.mangaTitle || body.mangaSlug,
          mangaCover: body.mangaCover || "",
          source: body.source || "animesama",
          editionId: body.editionId || "main",
          chapterId: body.chapterId,
          chapterLabel: body.chapterLabel || `Chapitre ${body.chapterId}`,
          chapterNumber: body.chapterNumber || body.chapterId,
          pageIndex: Math.max(1, body.pageIndex || 1),
          totalPages: Math.max(1, body.totalPages || 1),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (user && isNewChapterRead) {
      await db
        .update(users)
        .set({
          chaptersReadCount: sql`${users.chaptersReadCount} + 1`,
          xpPoints: sql`${users.xpPoints} + 15`,
        })
        .where(eq(users.id, user.id));
    }

    return Response.json({ progress: saved });
  } catch (err) {
    console.error("POST /api/progress error:", err);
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
        .delete(readingProgress)
        .where(
          and(
            eq(readingProgress.readerToken, effectiveToken),
            eq(readingProgress.mangaSlug, slug)
          )
        );
    } else {
      await db
        .delete(readingProgress)
        .where(eq(readingProgress.readerToken, effectiveToken));
    }

    return Response.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/progress error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
