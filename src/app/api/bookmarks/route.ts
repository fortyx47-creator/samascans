import { NextRequest } from "next/server";
import { db } from "@/db";
import { bookmarks, mangas, users } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { resolveReaderIdentity } from "@/lib/auth";
import { and, desc, eq, inArray, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const fallbackToken = request.nextUrl.searchParams.get("token") || "";
    const mangaSlug = request.nextUrl.searchParams.get("slug") || "";
    const { effectiveToken } = await resolveReaderIdentity(
      request,
      fallbackToken
    );

    if (!effectiveToken) {
      return Response.json({ bookmarks: [] });
    }

    if (mangaSlug) {
      const single = await db
        .select()
        .from(bookmarks)
        .where(
          and(
            eq(bookmarks.readerToken, effectiveToken),
            eq(bookmarks.mangaSlug, mangaSlug)
          )
        )
        .limit(1);
      return Response.json({ bookmark: single[0] || null });
    }

    const rows = await db
      .select()
      .from(bookmarks)
      .where(eq(bookmarks.readerToken, effectiveToken))
      .orderBy(desc(bookmarks.createdAt));

    if (rows.length === 0) {
      return Response.json({ bookmarks: [] });
    }

    const slugs = rows.map((r) => r.mangaSlug);
    const mangaList = await db
      .select()
      .from(mangas)
      .where(inArray(mangas.slug, slugs));
    const bySlug = new Map(mangaList.map((m) => [m.slug, m]));

    const enriched = rows
      .map((b) => ({
        ...b,
        manga: bySlug.get(b.mangaSlug) || null,
      }))
      .filter((x) => x.manga !== null);

    return Response.json({ bookmarks: enriched });
  } catch (err) {
    console.error("GET /api/bookmarks error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      token?: string;
      mangaSlug?: string;
      listStatus?: string;
    };

    const { user, effectiveToken } = await resolveReaderIdentity(
      request,
      body.token
    );

    if (!effectiveToken || !body.mangaSlug) {
      return Response.json(
        { error: "Paramètres manquants" },
        { status: 400 }
      );
    }

    const existing = await db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(
        and(
          eq(bookmarks.readerToken, effectiveToken),
          eq(bookmarks.mangaSlug, body.mangaSlug)
        )
      )
      .limit(1);

    const status = body.listStatus || "favori";
    const [saved] = await db
      .insert(bookmarks)
      .values({
        readerToken: effectiveToken,
        mangaSlug: body.mangaSlug,
        listStatus: status,
      })
      .onConflictDoUpdate({
        target: [bookmarks.readerToken, bookmarks.mangaSlug],
        set: {
          listStatus: status,
        },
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
    console.error("POST /api/bookmarks error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await ensureSeed();
    const fallbackToken = request.nextUrl.searchParams.get("token") || "";
    const mangaSlug = request.nextUrl.searchParams.get("slug") || "";
    const { effectiveToken } = await resolveReaderIdentity(
      request,
      fallbackToken
    );

    if (!effectiveToken || !mangaSlug) {
      return Response.json({ error: "Paramètres manquants" }, { status: 400 });
    }

    await db
      .delete(bookmarks)
      .where(
        and(
          eq(bookmarks.readerToken, effectiveToken),
          eq(bookmarks.mangaSlug, mangaSlug)
        )
      );

    return Response.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/bookmarks error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
