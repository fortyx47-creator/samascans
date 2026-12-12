import { NextRequest } from "next/server";
import { db } from "@/db";
import { comments, users } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { computeOtakuRank } from "@/lib/otaku-ranks";
import { desc, eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

const AVATAR_PALETTE = [
  "#e11d48",
  "#0284c7",
  "#7c3aed",
  "#ea580c",
  "#059669",
  "#db2777",
];

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const slug = request.nextUrl.searchParams.get("slug") || "";
    if (!slug) {
      const recent = await db
        .select()
        .from(comments)
        .orderBy(desc(comments.createdAt))
        .limit(12);
      return Response.json({ comments: recent });
    }

    const rows = await db
      .select()
      .from(comments)
      .where(eq(comments.mangaSlug, slug))
      .orderBy(desc(comments.createdAt))
      .limit(50);

    return Response.json({ comments: rows });
  } catch (err) {
    console.error("GET /api/comments error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const currentUser = await getCurrentUserFromRequest(request);
    const body = (await request.json()) as {
      mangaSlug?: string;
      chapterLabel?: string;
      authorName?: string;
      content?: string;
      isSpoiler?: boolean;
    };

    const content = (body.content || "").trim();
    if (!body.mangaSlug || content.length < 2) {
      return Response.json(
        { error: "Veuillez écrire un commentaire valide." },
        { status: 400 }
      );
    }

    const authorName = currentUser
      ? currentUser.displayName
      : (body.authorName || "Lecteur VF").trim().slice(0, 32) || "Lecteur VF";

    const color = currentUser
      ? currentUser.avatarColor
      : AVATAR_PALETTE[
          Math.abs(
            authorName.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0)
          ) % AVATAR_PALETTE.length
        ];

    const rankBadge = currentUser
      ? computeOtakuRank(currentUser.xpPoints + 20).title
      : null;

    const [inserted] = await db
      .insert(comments)
      .values({
        mangaSlug: body.mangaSlug,
        chapterLabel: body.chapterLabel || null,
        userId: currentUser?.id || null,
        userAvatarUrl: currentUser?.avatarUrl || null,
        userBadge: rankBadge,
        authorName,
        avatarColor: color,
        content: content.slice(0, 800),
        isSpoiler: Boolean(body.isSpoiler),
        likes: 1,
      })
      .returning();

    if (currentUser) {
      await db
        .update(users)
        .set({ xpPoints: sql`${users.xpPoints} + 20` })
        .where(eq(users.id, currentUser.id));
    }

    return Response.json({ comment: inserted }, { status: 201 });
  } catch (err) {
    console.error("POST /api/comments error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as { id?: number };
    if (!body.id) {
      return Response.json({ error: "ID requis" }, { status: 400 });
    }

    const [updated] = await db
      .update(comments)
      .set({ likes: sql`${comments.likes} + 1` })
      .where(eq(comments.id, body.id))
      .returning();

    return Response.json({ comment: updated });
  } catch (err) {
    console.error("PATCH /api/comments error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
