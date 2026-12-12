import { NextRequest } from "next/server";
import { db } from "@/db";
import { aiAgentConfig, animes, mangas } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import {
  discoverAndFuseManga,
  ensureServerAiDaemonStarted,
  getOrInitAiConfig,
  getRecentAiLogs,
  runAutoPilotCycle,
  runPromptAiImport,
  scanLiveMultiSiteRadar,
  type FocusMode,
} from "@/lib/ai-curator";
import { eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

const CONNECTED_FREE_SOURCES = [
  {
    id: "animesama-scans",
    name: "Anime-Sama Scans VF",
    role: "20 Mangas / 3h • Éditions VF",
    status: "Actif",
  },
  {
    id: "animesama-anime",
    name: "Anime-Sama Streaming",
    role: "10 Animes / 12h • VF & VOSTFR",
    status: "Actif",
  },
  {
    id: "sushiscan",
    name: "SushiScan VF",
    role: "Sorties Hebdo & Miroir Scans VF",
    status: "Actif",
  },
  {
    id: "mangadex",
    name: "MangaDex Open API (FR)",
    role: "Scantrad FR & Couvertures HD",
    status: "Actif",
  },
  {
    id: "anilist",
    name: "AniList GraphQL API",
    role: "Studios, Scores & Bannières HD",
    status: "Actif",
  },
  {
    id: "wikipedia",
    name: "Wikipédia FR & Kitsu",
    role: "Synthèse & Synopsis en Français",
    status: "Actif",
  },
];

export async function GET() {
  try {
    await ensureSeed();
    ensureServerAiDaemonStarted();

    const [config, logs, allMangas, allAnimes] = await Promise.all([
      getOrInitAiConfig(),
      getRecentAiLogs(30),
      db.select().from(mangas),
      db.select().from(animes),
    ]);

    const aiAddedMangasCount = allMangas.filter((m) => m.addedByAi).length;
    const aiAddedAnimesCount = allAnimes.filter((a) => a.addedByAi).length;

    const mangaIntervalMs = (config.mangaIntervalHours || 3) * 3600 * 1000;
    const animeIntervalMs = (config.animeIntervalHours || 12) * 3600 * 1000;

    const lastMangaTs = config.lastMangaRunAt
      ? new Date(config.lastMangaRunAt).getTime()
      : 0;
    const lastAnimeTs = config.lastAnimeRunAt
      ? new Date(config.lastAnimeRunAt).getTime()
      : 0;

    const nextMangaRunAt = lastMangaTs
      ? new Date(lastMangaTs + mangaIntervalMs).toISOString()
      : new Date().toISOString();
    const nextAnimeRunAt = lastAnimeTs
      ? new Date(lastAnimeTs + animeIntervalMs).toISOString()
      : new Date().toISOString();

    const now = Date.now();
    const isMangaDue = !lastMangaTs || now - lastMangaTs >= mangaIntervalMs;
    const isAnimeDue = !lastAnimeTs || now - lastAnimeTs >= animeIntervalMs;
    const isDue = Boolean(config.autoPilotEnabled && (isMangaDue || isAnimeDue));

    return Response.json({
      config,
      logs,
      isDue,
      schedule: {
        mangaBatchSize: config.mangaBatchSize || 20,
        mangaIntervalHours: config.mangaIntervalHours || 3,
        nextMangaRunAt,
        isMangaDue,
        animeBatchSize: config.animeBatchSize || 10,
        animeIntervalHours: config.animeIntervalHours || 12,
        nextAnimeRunAt,
        isAnimeDue,
      },
      freeSources: CONNECTED_FREE_SOURCES,
      stats: {
        totalMangas: allMangas.length,
        totalAnimes: allAnimes.length,
        aiAddedCount: aiAddedMangasCount + aiAddedAnimesCount,
        aiAddedMangasCount,
        aiAddedAnimesCount,
      },
    });
  } catch (err) {
    console.error("GET /api/ai-agent error:", err);
    return Response.json(
      { error: "Impossible de charger le statut de SamaIA" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSeed();
    ensureServerAiDaemonStarted();

    const body = (await request.json()) as {
      action?:
        | "run_autopilot"
        | "run_manga_batch"
        | "run_anime_batch"
        | "prompt_import"
        | "radar_preview"
        | "import_single";
      onlyIfDue?: boolean;
      prompt?: string;
      query?: string;
    };

    const action = body.action || "run_autopilot";

    if (action === "radar_preview") {
      const candidates = await scanLiveMultiSiteRadar();
      return Response.json({ candidates });
    }

    if (action === "import_single") {
      const q = (body.query || "").trim();
      if (!q) {
        return Response.json({ error: "Titre requis" }, { status: 400 });
      }
      const existing = await db.select().from(mangas);
      const fused = await discoverAndFuseManga({
        query: q,
        triggerType: "radar",
        promptUsed: `Import Radar IA : ${q}`,
        existingMangas: existing,
      });

      if (!fused) {
        return Response.json(
          {
            error:
              "Aucun chapitre VF jouable n'a encore été trouvé sur les sources gratuites pour ce titre.",
          },
          { status: 404 }
        );
      }

      const cfg = await getOrInitAiConfig();
      await db
        .update(aiAgentConfig)
        .set({
          totalImported: sql`${aiAgentConfig.totalImported} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(aiAgentConfig.id, cfg.id));

      return Response.json({
        manga: fused.manga,
        log: fused.log,
      });
    }

    if (action === "prompt_import") {
      const prompt = (body.prompt || "").trim();
      if (prompt.length < 2) {
        return Response.json(
          { error: "Veuillez saisir une instruction pour SamaIA." },
          { status: 400 }
        );
      }
      const result = await runPromptAiImport(prompt);
      return Response.json(result);
    }

    if (action === "run_manga_batch") {
      const result = await runAutoPilotCycle({
        onlyIfDue: false,
        target: "manga",
      });
      return Response.json(result);
    }

    if (action === "run_anime_batch") {
      const result = await runAutoPilotCycle({
        onlyIfDue: false,
        target: "anime",
      });
      return Response.json(result);
    }

    const result = await runAutoPilotCycle({
      onlyIfDue: Boolean(body.onlyIfDue),
      target: "both",
    });
    return Response.json(result);
  } catch (err) {
    console.error("POST /api/ai-agent error:", err);
    return Response.json(
      { error: "Erreur durant l'exécution de l'agent SamaIA" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await ensureSeed();
    const body = (await request.json()) as {
      autoPilotEnabled?: boolean;
      mangaBatchSize?: number;
      mangaIntervalHours?: number;
      animeBatchSize?: number;
      animeIntervalHours?: number;
      focusMode?: FocusMode;
    };

    const cfg = await getOrInitAiConfig();
    const [updated] = await db
      .update(aiAgentConfig)
      .set({
        autoPilotEnabled:
          typeof body.autoPilotEnabled === "boolean"
            ? body.autoPilotEnabled
            : cfg.autoPilotEnabled,
        mangaBatchSize:
          typeof body.mangaBatchSize === "number"
            ? Math.min(30, Math.max(1, body.mangaBatchSize))
            : cfg.mangaBatchSize,
        mangaIntervalHours:
          typeof body.mangaIntervalHours === "number"
            ? Math.min(48, Math.max(1, body.mangaIntervalHours))
            : cfg.mangaIntervalHours,
        animeBatchSize:
          typeof body.animeBatchSize === "number"
            ? Math.min(20, Math.max(1, body.animeBatchSize))
            : cfg.animeBatchSize,
        animeIntervalHours:
          typeof body.animeIntervalHours === "number"
            ? Math.min(48, Math.max(1, body.animeIntervalHours))
            : cfg.animeIntervalHours,
        focusMode: body.focusMode || cfg.focusMode,
        updatedAt: new Date(),
      })
      .where(eq(aiAgentConfig.id, cfg.id))
      .returning();

    return Response.json({ config: updated });
  } catch (err) {
    console.error("PATCH /api/ai-agent error:", err);
    return Response.json(
      { error: "Erreur lors de la sauvegarde des réglages IA" },
      { status: 500 }
    );
  }
}
