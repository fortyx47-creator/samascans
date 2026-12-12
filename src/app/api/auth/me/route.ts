import { NextRequest } from "next/server";
import { db } from "@/db";
import {
  animeBookmarks,
  animeProgress,
  bookmarks,
  comments,
  readingProgress,
} from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  getCurrentUserFromRequest,
  getUserReaderToken,
  toPublicUser,
} from "@/lib/auth";
import { count, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return Response.json({ user: null, stats: null });
    }

    const userToken = getUserReaderToken(user.id);
    const [bCount, abCount, hCount, ahCount, cCount] = await Promise.all([
      db
        .select({ value: count() })
        .from(bookmarks)
        .where(eq(bookmarks.readerToken, userToken)),
      db
        .select({ value: count() })
        .from(animeBookmarks)
        .where(eq(animeBookmarks.readerToken, userToken)),
      db
        .select({ value: count() })
        .from(readingProgress)
        .where(eq(readingProgress.readerToken, userToken)),
      db
        .select({ value: count() })
        .from(animeProgress)
        .where(eq(animeProgress.readerToken, userToken)),
      db
        .select({ value: count() })
        .from(comments)
        .where(eq(comments.userId, user.id)),
    ]);

    return Response.json({
      user: toPublicUser(user),
      stats: {
        bookmarksCount: (bCount[0]?.value ?? 0) + (abCount[0]?.value ?? 0),
        historyCount: (hCount[0]?.value ?? 0) + (ahCount[0]?.value ?? 0),
        commentsCount: cCount[0]?.value ?? 0,
      },
    });
  } catch (err) {
    console.error("GET /api/auth/me error:", err);
    return Response.json({ user: null, stats: null }, { status: 500 });
  }
}
