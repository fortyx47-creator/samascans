import { NextRequest } from "next/server";
import { db } from "@/db";
import { mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { desc, asc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const sp = request.nextUrl.searchParams;
    const q = (sp.get("q") || "").trim().toLowerCase();
    const type = sp.get("type") || "all";
    const status = sp.get("status") || "all";
    const genre = sp.get("genre") || "all";
    const source = sp.get("source") || "all";
    const sort = sp.get("sort") || "populaire";

    const { memGet, memSet } = await import("@/lib/fast-cache");
    const cacheKey = `api:mangas:${sort}`;
    let rows = memGet<(typeof mangas.$inferSelect)[]>(cacheKey);
    if (!rows) {
      const orderBy =
        sort === "az"
          ? asc(mangas.title)
          : sort === "recent"
          ? desc(mangas.updatedAt)
          : desc(mangas.viewsCount);

      rows = await db.select().from(mangas).orderBy(orderBy);
      memSet(cacheKey, rows, 20 * 1000);
    }

    const filtered = rows.filter((m) => {
      if (q) {
        const hay = `${m.title} ${m.altTitles || ""} ${m.author || ""} ${(
          m.genres || []
        ).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (type !== "all" && m.type.toLowerCase() !== type.toLowerCase()) {
        return false;
      }
      if (status !== "all" && m.status.toLowerCase() !== status.toLowerCase()) {
        return false;
      }
      if (
        genre !== "all" &&
        !(m.genres || []).some((g) => g.toLowerCase() === genre.toLowerCase())
      ) {
        return false;
      }
      if (source === "animesama" && !m.animeSamaOeuvreName && (!m.animeSamaEditions || m.animeSamaEditions.length === 0)) {
        return false;
      }
      if (source === "sushiscan" && !m.sushiScanSlug) {
        return false;
      }
      return true;
    });

    if (sort === "note") {
      filtered.sort(
        (a, b) => parseFloat(b.ratingAvg || "0") - parseFloat(a.ratingAvg || "0")
      );
    }

    return Response.json({ mangas: filtered });
  } catch (err) {
    console.error("GET /api/mangas error:", err);
    return Response.json(
      { error: "Erreur lors du chargement du catalogue" },
      { status: 500 }
    );
  }
}
