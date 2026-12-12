import { NextRequest } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  buildSessionCookieHeader,
  createUserSession,
  mergeGuestDataIntoUser,
  toPublicUser,
  verifyPassword,
} from "@/lib/auth";
import { eq, or } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      identifier?: string;
      password?: string;
      guestToken?: string;
    };

    const identifier = (body.identifier || "").trim().toLowerCase();
    const password = body.password || "";

    if (!identifier || !password) {
      return Response.json(
        { error: "Veuillez renseigner votre pseudo/e-mail et votre mot de passe." },
        { status: 400 }
      );
    }

    const found = await db
      .select()
      .from(users)
      .where(
        or(eq(users.email, identifier), eq(users.username, identifier))
      )
      .limit(1);

    const user = found[0];
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return Response.json(
        { error: "Identifiants incorrects. Vérifiez votre pseudo/e-mail ou mot de passe." },
        { status: 401 }
      );
    }

    const migrated = await mergeGuestDataIntoUser(body.guestToken, user.id);

    const session = await createUserSession(
      user.id,
      request.headers.get("user-agent")
    );

    return new Response(
      JSON.stringify({
        user: toPublicUser(user),
        migrated,
      }),
      {
        status: 200,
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
    console.error("POST /api/auth/login error:", err);
    return Response.json(
      { error: "Erreur serveur lors de la connexion." },
      { status: 500 }
    );
  }
}
