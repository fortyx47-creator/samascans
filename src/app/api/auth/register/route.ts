import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  buildSessionCookieHeader,
  createUserSession,
  hashPassword,
  mergeGuestDataIntoUser,
  toPublicUser,
} from "@/lib/auth";
import { AVATAR_COLORS } from "@/lib/otaku-ranks";
import { eq, or } from "drizzle-orm";

export const dynamic = "force-dynamic";

const USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,24}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      username?: string;
      displayName?: string;
      email?: string;
      password?: string;
      avatarUrl?: string | null;
      avatarColor?: string;
      favoriteGenres?: string[];
      guestToken?: string;
    };

    const rawUsername = (body.username || "").trim();
    const normalizedUsername = rawUsername.toLowerCase();
    const displayName = (body.displayName || rawUsername).trim().slice(0, 32);
    const normalizedEmail = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    if (!USERNAME_REGEX.test(rawUsername)) {
      return Response.json(
        {
          error:
            "Le pseudo doit contenir entre 3 et 24 caractères (lettres, chiffres, tirets ou underscores).",
        },
        { status: 400 }
      );
    }

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return Response.json(
        { error: "Veuillez saisir une adresse e-mail valide." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return Response.json(
        { error: "Le mot de passe doit contenir au moins 6 caractères." },
        { status: 400 }
      );
    }

    const existing = await db
      .select({
        id: users.id,
        username: users.username,
        email: users.email,
      })
      .from(users)
      .where(
        or(
          eq(users.username, normalizedUsername),
          eq(users.email, normalizedEmail)
        )
      )
      .limit(1);

    if (existing[0]) {
      if (existing[0].email === normalizedEmail) {
        return Response.json(
          { error: "Cette adresse e-mail est déjà associée à un compte." },
          { status: 409 }
        );
      }
      return Response.json(
        { error: "Ce pseudo est déjà pris par un autre lecteur VF." },
        { status: 409 }
      );
    }

    const chosenColor =
      body.avatarColor && AVATAR_COLORS.includes(body.avatarColor)
        ? body.avatarColor
        : AVATAR_COLORS[
            Math.abs(
              normalizedUsername
                .split("")
                .reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
            ) % AVATAR_COLORS.length
          ];

    const cleanGenres = Array.isArray(body.favoriteGenres)
      ? body.favoriteGenres.map((g) => String(g).trim()).filter(Boolean).slice(0, 8)
      : [];

    const passwordHash = hashPassword(password);

    const [createdUser] = await db
      .insert(users)
      .values({
        username: normalizedUsername,
        displayName: displayName || rawUsername,
        email: normalizedEmail,
        passwordHash,
        avatarUrl: body.avatarUrl || null,
        avatarColor: chosenColor,
        bio: "Membre de la communauté SamaScan VF.",
        favoriteGenres: cleanGenres,
        xpPoints: 100, // Bonus de bienvenue !
        chaptersReadCount: 0,
      })
      .returning();

    const migrated = await mergeGuestDataIntoUser(
      body.guestToken,
      createdUser.id
    );

    const session = await createUserSession(
      createdUser.id,
      request.headers.get("user-agent")
    );

    return new Response(
      JSON.stringify({
        user: toPublicUser(createdUser),
        migrated,
      }),
      {
        status: 201,
        headers: {
          "Content-Type": "application/json",
          "Set-Cookie": buildSessionCookieHeader(
            session.token,
            session.expiresAt
          ),
        },
      }
    );
  } catch (err) {
    console.error("POST /api/auth/register error:", err);
    return Response.json(
      { error: "Erreur serveur lors de la création du compte." },
      { status: 500 }
    );
  }
}
