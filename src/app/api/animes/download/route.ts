import { NextRequest } from "next/server";
import { db } from "@/db";
import { animes } from "@/db/schema";
import { ensureSeed } from "@/lib/ensure-seed";
import { fetchSeasonEpisodes } from "@/lib/anime-sources";
import { buildEpisodeUnifiedPlayers } from "@/lib/video-extractor";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

interface VariantStreamInfo {
  bandwidth: number;
  url: string;
}

interface TimedSegment {
  url: string;
  startSec: number;
  endSec: number;
}

function parseHlsVariants(
  masterText: string,
  masterUrl: string
): VariantStreamInfo[] {
  const lines = masterText.split(/\r?\n/);
  const variants: VariantStreamInfo[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
      const bandwidth = bwMatch ? parseInt(bwMatch[1], 10) : 1000000;
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j].trim();
        if (!nextLine) continue;
        if (!nextLine.startsWith("#")) {
          try {
            const resolved = new URL(nextLine, masterUrl).toString();
            variants.push({ bandwidth, url: resolved });
          } catch {
            // Ignore malformed URL
          }
          i = j;
          break;
        }
      }
    }
  }

  return variants.sort((a, b) => b.bandwidth - a.bandwidth);
}

function parseTimedHlsSegments(
  variantText: string,
  variantUrl: string
): TimedSegment[] {
  const segments: TimedSegment[] = [];
  let cursorSec = 0;
  let pendingDuration = 10;

  for (const rawLine of variantText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const durMatch = line.match(/#EXTINF:([0-9.]+)/i);
      pendingDuration = durMatch ? parseFloat(durMatch[1]) || 10 : 10;
      continue;
    }
    if (line.startsWith("#")) continue;

    try {
      const url = new URL(line, variantUrl).toString();
      const startSec = cursorSec;
      const endSec = cursorSec + pendingDuration;
      segments.push({ url, startSec, endSec });
      cursorSec = endSec;
      pendingDuration = 10;
    } catch {
      // Skip invalid
    }
  }

  return segments;
}

function fmtSecTag(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}m${String(r).padStart(2, "0")}s`;
}

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const sp = request.nextUrl.searchParams;
    const slug = sp.get("slug") || "";
    const seasonFolder = sp.get("season") || "saison1";
    const lang = sp.get("lang") || "vf";
    const epNum = Math.max(1, parseInt(sp.get("ep") || "1", 10) || 1);
    const quality = (sp.get("quality") || "hd").toLowerCase(); // hd | sd

    // Optional Twixtor Clip Range [start, end] in seconds!
    const rawStart = sp.get("start");
    const rawEnd = sp.get("end");
    const clipStart =
      rawStart !== null ? Math.max(0, parseFloat(rawStart) || 0) : null;
    const clipEnd =
      rawEnd !== null ? Math.max(0, parseFloat(rawEnd) || 0) : null;
    const isClipRequest =
      clipStart !== null && clipEnd !== null && clipEnd > clipStart;

    if (!slug) {
      return new Response("Paramètre slug requis", { status: 400 });
    }

    const rows = await db
      .select()
      .from(animes)
      .where(eq(animes.slug, slug))
      .limit(1);

    const anime = rows[0];
    if (!anime) {
      return new Response("Anime introuvable", { status: 404 });
    }

    const seasonPayload = await fetchSeasonEpisodes({
      animeSamaSlug: anime.animeSamaSlug,
      seasonFolder,
      preferredLang: lang,
    });

    const targetEp =
      seasonPayload?.episodes.find((e) => e.number === epNum) ||
      seasonPayload?.episodes[0];

    if (!targetEp) {
      return new Response("Épisode introuvable", { status: 404 });
    }

    const unified = await buildEpisodeUnifiedPlayers({
      animeSlug: anime.slug,
      animeTitle: anime.title,
      animeSamaSlug: anime.animeSamaSlug,
      seasonFolder: seasonPayload?.seasonFolder || seasonFolder,
      lang: seasonPayload?.activeLang || lang,
      episodeNumber: targetEp.number,
      jeton: seasonPayload?.jeton || "",
      episodeSources: targetEp.players,
    });

    const stream = unified.bestDownloadStream;
    if (!stream) {
      return new Response(
        "Aucun flux téléchargeable direct disponible pour cet épisode.",
        { status: 404 }
      );
    }

    const cleanTitle = anime.title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const epTag = `Ep${String(targetEp.number).padStart(2, "0")}`;
    const langTag = (seasonPayload?.activeLang || lang).toUpperCase();

    const commonHeaders = {
      "User-Agent": BROWSER_UA,
      Referer: `${stream.origin}/`,
      Origin: stream.origin,
    };

    if (stream.streamType === "mp4") {
      const mp4Res = await fetch(stream.rawStreamUrl, {
        headers: commonHeaders,
        redirect: "follow",
      });
      if (!mp4Res.ok || !mp4Res.body) {
        return new Response("Erreur lors de la récupération du fichier MP4", {
          status: 502,
        });
      }

      const headers = new Headers({
        "Content-Type": "video/mp4",
        "Content-Disposition": `attachment; filename="${cleanTitle}_${seasonFolder}_${epTag}_${langTag}.mp4"`,
        "Cache-Control": "no-store",
      });
      const cl = mp4Res.headers.get("content-length");
      if (cl) headers.set("Content-Length", cl);

      return new Response(mp4Res.body, { status: 200, headers });
    }

    // HLS VOD stream -> Parse timed segments & extract either Twixtor Clip [start, end] or Full Episode
    const masterRes = await fetch(stream.rawStreamUrl, {
      headers: commonHeaders,
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
    if (!masterRes.ok) {
      return new Response("Impossible de lire le manifeste vidéo", {
        status: 502,
      });
    }

    const masterText = await masterRes.text();
    const finalMasterUrl = masterRes.url || stream.rawStreamUrl;
    const variants = parseHlsVariants(masterText, finalMasterUrl);

    let timedSegments: TimedSegment[] = [];

    if (variants.length > 0) {
      const chosenVariant =
        quality === "sd" ? variants[variants.length - 1] : variants[0];
      const varRes = await fetch(chosenVariant.url, {
        headers: commonHeaders,
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
      });
      if (!varRes.ok) {
        return new Response("Impossible de lire la piste vidéo", {
          status: 502,
        });
      }
      const varText = await varRes.text();
      timedSegments = parseTimedHlsSegments(
        varText,
        varRes.url || chosenVariant.url
      );
    } else {
      timedSegments = parseTimedHlsSegments(masterText, finalMasterUrl);
    }

    if (isClipRequest && clipStart !== null && clipEnd !== null) {
      timedSegments = timedSegments.filter(
        (seg) => seg.endSec > clipStart && seg.startSec < clipEnd
      );
    }

    if (timedSegments.length === 0) {
      return new Response("Aucun segment vidéo trouvé sur cet intervalle", {
        status: 404,
      });
    }

    const qualityTag = quality === "sd" ? "480p" : "1080p_HD";
    const rangeTag =
      isClipRequest && clipStart !== null && clipEnd !== null
        ? `_Twixtor_${fmtSecTag(clipStart)}-${fmtSecTag(clipEnd)}`
        : "";
    const fileName = `${cleanTitle}_${seasonFolder}_${epTag}_${langTag}${rangeTag}_${qualityTag}.ts`;

    const segmentUrls = timedSegments.map((s) => s.url);

    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        const BATCH = 4;
        try {
          for (let i = 0; i < segmentUrls.length; i += BATCH) {
            if (request.signal.aborted) {
              controller.close();
              return;
            }
            const slice = segmentUrls.slice(i, i + BATCH);
            const buffers = await Promise.all(
              slice.map(async (segUrl) => {
                for (let retry = 0; retry < 3; retry++) {
                  try {
                    const r = await fetch(segUrl, {
                      headers: commonHeaders,
                      signal: AbortSignal.timeout(20000),
                    });
                    if (r.ok) {
                      return new Uint8Array(await r.arrayBuffer());
                    }
                  } catch {
                    // Retry segment
                  }
                }
                return null;
              })
            );

            for (const chunk of buffers) {
              if (request.signal.aborted) {
                controller.close();
                return;
              }
              if (chunk && chunk.byteLength > 0) {
                controller.enqueue(chunk);
              }
            }
          }
          controller.close();
        } catch {
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      },
    });

    return new Response(readable, {
      status: 200,
      headers: {
        "Content-Type": "video/mp2t",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/animes/download error:", err);
    return new Response("Erreur interne lors du téléchargement", {
      status: 500,
    });
  }
}
