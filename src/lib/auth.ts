import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { db } from "@/db";
import {
  animeBookmarks,
  animeProgress,
  bookmarks,
  readingProgress,
  userSessions,
  users,
  type UserRow,
} from "@/db/schema";
import { and, eq, gt } from "drizzle-orm";
import { computeOtakuRank, type PublicUser } from "./otaku-ranks";

export const SESSION_COOKIE_NAME = "samascan_session";
const SESSION_DURATION_DAYS = 30;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export function getUserReaderToken(userId: number): string {
  return `user_${userId}`;
}

export function toPublicUser(row: UserRow): PublicUser {
  const xp = row.xpPoints ?? 50;
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    avatarUrl: row.avatarUrl || null,
    avatarColor: row.avatarColor || "#e11d48",
    bio: row.bio || "",
    favoriteGenres: Array.isArray(row.favoriteGenres)
      ? row.favoriteGenres
      : [],
    readerPrefs: row.readerPrefs || {
      defaultMode: "scroll",
      defaultWidth: "confort",
      seamlessGap: true,
    },
    role: row.role || "member",
    xpPoints: xp,
    chaptersReadCount: row.chaptersReadCount ?? 0,
    episodesWatchedCount: row.episodesWatchedCount ?? 0,
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt),
    readerToken: getUserReaderToken(row.id),
    rank: computeOtakuRank(xp),
  };
}

export async function createUserSession(
  userId: number,
  userAgent?: string | null
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000
  );

  await db.insert(userSessions).values({
    sessionToken: token,
    userId,
    userAgent: userAgent ? userAgent.slice(0, 250) : null,
    expiresAt,
  });

  return { token, expiresAt };
}

export function buildSessionCookieHeader(
  token: string,
  expiresAt: Date
): string {
  const maxAge = Math.max(
    0,
    Math.floor((expiresAt.getTime() - Date.now()) / 1000)
  );
  const securePart =
    process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}; Expires=${expiresAt.toUTCString()}${securePart}`;
}

export function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

export async function getUserBySessionToken(
  sessionToken: string | undefined | null
): Promise<UserRow | null> {
  if (!sessionToken || sessionToken.length < 16) return null;
  try {
    const rows = await db
      .select({ user: users })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.sessionToken, sessionToken),
          gt(userSessions.expiresAt, new Date())
        )
      )
      .limit(1);

    return rows[0]?.user || null;
  } catch {
    return null;
  }
}

export async function getCurrentUserFromCookies(): Promise<UserRow | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return getUserBySessionToken(token);
  } catch {
    return null;
  }
}

export async function getCurrentUserFromRequest(
  request: NextRequest
): Promise<UserRow | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  return getUserBySessionToken(token);
}

export async function resolveReaderIdentity(
  request: NextRequest,
  fallbackGuestToken?: string | null
): Promise<{ user: UserRow | null; effectiveToken: string }> {
  const user = await getCurrentUserFromRequest(request);
  if (user) {
    return {
      user,
      effectiveToken: getUserReaderToken(user.id),
    };
  }
  return {
    user: null,
    effectiveToken: (fallbackGuestToken || "").trim(),
  };
}

export async function mergeGuestDataIntoUser(
  guestToken: string | undefined | null,
  userId: number
): Promise<{ migratedBookmarks: number; migratedProgress: number }> {
  const cleanGuest = (guestToken || "").trim();
  const userToken = getUserReaderToken(userId);
  if (
    !cleanGuest ||
    cleanGuest === userToken ||
    cleanGuest.startsWith("user_")
  ) {
    return { migratedBookmarks: 0, migratedProgress: 0 };
  }

  let migratedBookmarks = 0;
  let migratedProgress = 0;

  try {
    const guestBookmarks = await db
      .select()
      .from(bookmarks)
      .where(eq(bookmarks.readerToken, cleanGuest));

    for (const gb of guestBookmarks) {
      await db
        .insert(bookmarks)
        .values({
          readerToken: userToken,
          mangaSlug: gb.mangaSlug,
          listStatus: gb.listStatus,
        })
        .onConflictDoNothing({
          target: [bookmarks.readerToken, bookmarks.mangaSlug],
        });
      migratedBookmarks++;
    }

    if (guestBookmarks.length > 0) {
      await db
        .delete(bookmarks)
        .where(eq(bookmarks.readerToken, cleanGuest));
    }

    const guestProgress = await db
      .select()
      .from(readingProgress)
      .where(eq(readingProgress.readerToken, cleanGuest));

    for (const gp of guestProgress) {
      await db
        .insert(readingProgress)
        .values({
          readerToken: userToken,
          mangaSlug: gp.mangaSlug,
          mangaTitle: gp.mangaTitle,
          mangaCover: gp.mangaCover,
          source: gp.source,
          editionId: gp.editionId,
          chapterId: gp.chapterId,
          chapterLabel: gp.chapterLabel,
          chapterNumber: gp.chapterNumber,
          pageIndex: gp.pageIndex,
          totalPages: gp.totalPages,
          updatedAt: gp.updatedAt,
        })
        .onConflictDoNothing({
          target: [readingProgress.readerToken, readingProgress.mangaSlug],
        });
      migratedProgress++;
    }

    if (guestProgress.length > 0) {
      await db
        .delete(readingProgress)
        .where(eq(readingProgress.readerToken, cleanGuest));
    }

    const guestAnimeBookmarks = await db
      .select()
      .from(animeBookmarks)
      .where(eq(animeBookmarks.readerToken, cleanGuest));

    for (const gab of guestAnimeBookmarks) {
      await db
        .insert(animeBookmarks)
        .values({
          readerToken: userToken,
          animeSlug: gab.animeSlug,
          listStatus: gab.listStatus,
        })
        .onConflictDoNothing({
          target: [animeBookmarks.readerToken, animeBookmarks.animeSlug],
        });
      migratedBookmarks++;
    }

    if (guestAnimeBookmarks.length > 0) {
      await db
        .delete(animeBookmarks)
        .where(eq(animeBookmarks.readerToken, cleanGuest));
    }

    const guestAnimeProgress = await db
      .select()
      .from(animeProgress)
      .where(eq(animeProgress.readerToken, cleanGuest));

    for (const gap of guestAnimeProgress) {
      await db
        .insert(animeProgress)
        .values({
          readerToken: userToken,
          animeSlug: gap.animeSlug,
          animeTitle: gap.animeTitle,
          animeCover: gap.animeCover,
          seasonFolder: gap.seasonFolder,
          seasonLabel: gap.seasonLabel,
          lang: gap.lang,
          episodeNumber: gap.episodeNumber,
          episodeLabel: gap.episodeLabel,
          totalEpisodes: gap.totalEpisodes,
          updatedAt: gap.updatedAt,
        })
        .onConflictDoNothing({
          target: [animeProgress.readerToken, animeProgress.animeSlug],
        });
      migratedProgress++;
    }

    if (guestAnimeProgress.length > 0) {
      await db
        .delete(animeProgress)
        .where(eq(animeProgress.readerToken, cleanGuest));
    }
  } catch (err) {
    console.error("mergeGuestDataIntoUser warning:", err);
  }

  return { migratedBookmarks, migratedProgress };
}
