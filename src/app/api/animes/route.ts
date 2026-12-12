import { NextRequest } from "next/server";
import { db } from "@/db";
import { animes } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { asc, desc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const sp = request.nextUrl.searchParams;
    const q = (sp.get("q") || "").trim().toLowerCase();
    const lang = sp.get("lang") || "all"; // all | vf | vostfr
    const status = sp.get("status") || "all";
    const genre = sp.get("genre") || "all";
    const sort = sp.get("sort") || "populaire";

    const { memGet, memSet } = await import("@/lib/fast-cache");
    const cacheKey = `api:animes:${sort}`;
    let rows = memGet<(typeof animes.$inferSelect)[]>(cacheKey);
    if (!rows) {
      const orderBy =
        sort === "az"
          ? asc(animes.title)
          : sort === "recent"
          ? desc(animes.updatedAt)
          : desc(animes.viewsCount);

      rows = await db.select().from(animes).orderBy(orderBy);
      memSet(cacheKey, rows, 20 * 1000);
    }

    const filtered = rows.filter((a) => {
      if (q) {
        const hay = `${a.title} ${a.altTitles || ""} ${a.studio || ""} ${(
          a.genres || []
        ).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (lang === "vf" && !a.hasVf) return false;
      if (lang === "vostfr" && !a.hasVostfr) return false;
      if (status !== "all" && a.status.toLowerCase() !== status.toLowerCase()) {
        return false;
      }
      if (
        genre !== "all" &&
        !(a.genres || []).some((g) => g.toLowerCase() === genre.toLowerCase())
      ) {
        return false;
      }
      return true;
    });

    if (sort === "note") {
      filtered.sort(
        (a, b) =>
          parseFloat(b.ratingAvg || "0") - parseFloat(a.ratingAvg || "0")
      );
    }

    return Response.json({ animes: filtered });
  } catch (err) {
    console.error("GET /api/animes error:", err);
    return Response.json(
      { error: "Erreur lors du chargement du catalogue Animes" },
      { status: 500 }
    );
  }
}
