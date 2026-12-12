import { NextRequest } from "next/server";
import { db } from "@/db";
import { userSessions } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookieHeader,
} from "@/lib/auth";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (token) {
      await db
        .delete(userSessions)
        .where(eq(userSessions.sessionToken, token));
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Set-Cookie": buildClearSessionCookieHeader(),
      },
    });
  } catch (err) {
    console.error("POST /api/auth/logout error:", err);
    return Response.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
