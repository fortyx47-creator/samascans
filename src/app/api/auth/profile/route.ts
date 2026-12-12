import { NextRequest } from "next/server";
import { db } from "@/db";
import { users, type UserReaderPrefs } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  getCurrentUserFromRequest,
  hashPassword,
  toPublicUser,
  verifyPassword,
} from "@/lib/auth";
import { AVATAR_COLORS } from "@/lib/otaku-ranks";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  try {
    await ensureSeed();
    const user = await getCurrentUserFromRequest(request);
    if (!user) {
      return Response.json(
        { error: "Authentification requise." },
        { status: 401 }
      );
    }

    const body = (await request.json()) as {
      displayName?: string;
      bio?: string;
      avatarUrl?: string | null;
      avatarColor?: string;
      favoriteGenres?: string[];
      readerPrefs?: Partial<UserReaderPrefs>;
      currentPassword?: string;
      newPassword?: string;
    };

    let nextPasswordHash = user.passwordHash;
    if (body.newPassword) {
      if (!body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash)) {
        return Response.json(
          { error: "Le mot de passe actuel est incorrect." },
          { status: 400 }
        );
      }
      if (body.newPassword.length < 6) {
        return Response.json(
          { error: "Le nouveau mot de passe doit contenir au moins 6 caractères." },
          { status: 400 }
        );
      }
      nextPasswordHash = hashPassword(body.newPassword);
    }

    const nextDisplayName =
      typeof body.displayName === "string" && body.displayName.trim().length >= 2
        ? body.displayName.trim().slice(0, 32)
        : user.displayName;

    const nextBio =
      typeof body.bio === "string"
        ? body.bio.trim().slice(0, 260)
        : user.bio;

    const nextAvatarUrl =
      body.avatarUrl !== undefined ? body.avatarUrl || null : user.avatarUrl;

    const nextAvatarColor =
      body.avatarColor && AVATAR_COLORS.includes(body.avatarColor)
        ? body.avatarColor
        : user.avatarColor;

    const nextGenres = Array.isArray(body.favoriteGenres)
      ? body.favoriteGenres
          .map((g) => String(g).trim())
          .filter(Boolean)
          .slice(0, 8)
      : user.favoriteGenres;

    const currentPrefs = user.readerPrefs || {
      defaultMode: "scroll",
      defaultWidth: "confort",
      seamlessGap: true,
    };
    const nextPrefs: UserReaderPrefs = body.readerPrefs
      ? {
          defaultMode:
            body.readerPrefs.defaultMode &&
            ["scroll", "page", "double"].includes(body.readerPrefs.defaultMode)
              ? body.readerPrefs.defaultMode
              : currentPrefs.defaultMode,
          defaultWidth:
            body.readerPrefs.defaultWidth &&
            ["compact", "confort", "large", "full"].includes(
              body.readerPrefs.defaultWidth
            )
              ? body.readerPrefs.defaultWidth
              : currentPrefs.defaultWidth,
          seamlessGap:
            typeof body.readerPrefs.seamlessGap === "boolean"
              ? body.readerPrefs.seamlessGap
              : currentPrefs.seamlessGap,
        }
      : currentPrefs;

    const [updated] = await db
      .update(users)
      .set({
        displayName: nextDisplayName,
        bio: nextBio,
        avatarUrl: nextAvatarUrl,
        avatarColor: nextAvatarColor,
        favoriteGenres: nextGenres,
        readerPrefs: nextPrefs,
        passwordHash: nextPasswordHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    return Response.json({ user: toPublicUser(updated) });
  } catch (err) {
    console.error("PATCH /api/auth/profile error:", err);
    return Response.json(
      { error: "Erreur lors de la mise à jour du profil." },
      { status: 500 }
    );
  }
}
