import { NextRequest } from "next/server";
import { resolveSingleOriginalPlayerOnDemand } from "@/lib/video-extractor";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const animeSamaSlug = sp.get("animeSamaSlug") || "";
    const seasonFolder = sp.get("season") || "saison1";
    const lang = sp.get("lang") || "vf";
    const ref = sp.get("ref") || "";
    const hostName = sp.get("hostName") || "Serveur";
    const jeton = sp.get("jeton") || "";
    const wantTampon = sp.get("wantTampon") === "1";

    if (!animeSamaSlug || !ref) {
      return Response.json(
        { error: "Paramètres de lecteur manquants" },
        { status: 400 }
      );
    }

    const resolved = await resolveSingleOriginalPlayerOnDemand({
      animeSamaSlug,
      seasonFolder,
      lang,
      jeton,
      source: {
        index: 1,
        label: hostName,
        hostName,
        hd: true,
        ref,
      },
      wantTampon,
    });

    if (!resolved) {
      return Response.json(
        {
          error:
            "Ce lecteur est momentanément indisponible. Essayez un autre lecteur ci-dessus.",
        },
        { status: 404 }
      );
    }

    return Response.json(resolved);
  } catch (err) {
    console.error("GET /api/animes/resolve error:", err);
    return Response.json(
      { error: "Erreur lors de la résolution du lecteur vidéo" },
      { status: 500 }
    );
  }
}
