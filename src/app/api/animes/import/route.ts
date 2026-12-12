import { NextRequest } from "next/server";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  importExternalAnimeToDb,
  searchExternalAnimes,
} from "@/lib/anime-sources";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const q = request.nextUrl.searchParams.get("q") || "";
    if (q.trim().length < 2) {
      return Response.json({ results: [] });
    }
    const results = await searchExternalAnimes(q);
    return Response.json({ results });
  } catch (err) {
    console.error("GET /api/animes/import error:", err);
    return Response.json(
      { error: "Erreur lors de la recherche d'animes" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      slug?: string;
      addedByAi?: boolean;
    };

    if (!body.slug) {
      return Response.json({ error: "Slug requis" }, { status: 400 });
    }

    const anime = await importExternalAnimeToDb({
      animeSamaSlug: body.slug.trim(),
      addedByAi: Boolean(body.addedByAi),
    });

    if (!anime) {
      return Response.json(
        { error: "Aucun épisode disponible pour cet anime pour le moment." },
        { status: 404 }
      );
    }

    return Response.json({ anime }, { status: 201 });
  } catch (err) {
    console.error("POST /api/animes/import error:", err);
    return Response.json(
      { error: "Impossible d'importer cet anime" },
      { status: 500 }
    );
  }
}
