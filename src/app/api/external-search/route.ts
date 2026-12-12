import { NextRequest } from "next/server";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  importExternalMangaToDb,
  searchExternalMangas,
  type SourceId,
} from "@/lib/sources";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const q = request.nextUrl.searchParams.get("q") || "";
    if (q.trim().length < 2) {
      return Response.json({ results: [] });
    }
    const results = await searchExternalMangas(q);
    return Response.json({ results });
  } catch (err) {
    console.error("GET /api/external-search error:", err);
    return Response.json(
      { error: "Erreur lors de la recherche distante" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      source?: SourceId;
      externalId?: string;
      title?: string;
      coverUrl?: string;
    };

    if (!body.source || !body.externalId) {
      return Response.json(
        { error: "Source et identifiant requis" },
        { status: 400 }
      );
    }

    const manga = await importExternalMangaToDb({
      source: body.source,
      externalId: body.externalId,
      title: body.title,
      coverUrl: body.coverUrl,
    });

    return Response.json({ manga }, { status: 201 });
  } catch (err) {
    console.error("POST /api/external-search error:", err);
    return Response.json(
      { error: "Impossible d'importer ce manga" },
      { status: 500 }
    );
  }
}
