import { db } from "@/db";
import {
  animes,
  latestEpisodeReleases,
  type AnimeRow,
  type LatestEpisodeReleaseRow,
} from "@/db/schema";
import {
  SHORT_LANG_BADGES,
  importExternalAnimeToDb,
  invalidateAnimeEpisodeCaches,
  syncAnimeSeasonsIfUpdated,
} from "./anime-sources";
import { memGet, memInvalidatePrefix, memSet } from "./fast-cache";
import { desc, eq } from "drizzle-orm";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const SYNC_INTERVAL_MS = 5 * 60 * 1000; // Every 5 minutes!

interface ParsedLiveEpisode {
  animeSamaSlug: string;
  title: string;
  coverUrl: string;
  seasonFolder: string;
  seasonShortLabel: string;
  lang: string;
  episodeNumber: number;
  episodeLabel: string;
  releasedLabel: string;
}

function decodeHtml(input: string): string {
  return input
    .replace(/&rsquo;/gi, "’")
    .replace(/&lsquo;/gi, "‘")
    .replace(/&ldquo;/gi, "“")
    .replace(/&rdquo;/gi, "”")
    .replace(/&laquo;/gi, "«")
    .replace(/&raquo;/gi, "»")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;/gi, "'")
    .replace(/&#8217;/gi, "’")
    .replace(/&#8211;/gi, "–")
    .replace(/&#8230;/gi, "…")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatSeasonFolderPretty(folder: string, epInfoText: string): string {
  const sMatch = epInfoText.match(/^(S\d+|Film\s*\d*|OAV)/i);
  if (sMatch) {
    const token = sMatch[1].toUpperCase();
    if (token.startsWith("S")) {
      return `Saison ${token.slice(1)}`;
    }
    return token;
  }
  const fMatch = folder.match(/^saison(\d+)/i);
  if (fMatch) return `Saison ${fMatch[1]}`;
  if (folder.toLowerCase().startsWith("film")) return "Film";
  if (folder.toLowerCase().startsWith("oav")) return "OAV";
  return folder;
}

async function scrapeUpstreamNewEpisodes(): Promise<ParsedLiveEpisode[]> {
  try {
    const res = await fetch(
      "https://anime-sama.to/nouveautes/?type=episodes",
      {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(7500),
      }
    );
    if (!res.ok) return [];
    const html = await res.text();

    const cardRegex =
      /<div class="as-carte as-carte-anime"[^>]*data-url="\/catalogue\/([^"\/]+)\/?"[^>]*data-nom="([^"]+)"[^>]*data-img="([^"]+)"[\s\S]*?<a class="as-carte-lien" href="\/catalogue\/([^"\/]+)\/([^"\/]+)\/([^"\/]+)\/?"[\s\S]*?<div class="as-carte-info">[\s\S]*?<span>([^<]+)<\/span>(?:<span class="as-carte-temps">([^<]+)<\/span>)?/gi;

    const results: ParsedLiveEpisode[] = [];
    let match: RegExpExecArray | null;

    while ((match = cardRegex.exec(html)) !== null && results.length < 40) {
      const animeSamaSlug = match[1].trim();
      const title = decodeHtml(match[2]);
      const coverUrl = match[3].trim();
      const seasonFolder = match[5].trim();
      const lang = match[6].trim().toLowerCase();
      const rawEpInfo = decodeHtml(match[7]);
      const releasedLabel = match[8] ? decodeHtml(match[8]) : "Aujourd'hui";

      const epNumMatch =
        rawEpInfo.match(/[ÉE]pisode\s*(\d+)/i) || rawEpInfo.match(/(\d+)\s*$/);
      const episodeNumber = epNumMatch
        ? Math.max(1, parseInt(epNumMatch[1], 10))
        : 1;

      const seasonShortLabel = formatSeasonFolderPretty(
        seasonFolder,
        rawEpInfo
      );

      results.push({
        animeSamaSlug,
        title,
        coverUrl,
        seasonFolder,
        seasonShortLabel,
        lang,
        episodeNumber,
        episodeLabel: `Épisode ${episodeNumber}`,
        releasedLabel,
      });
    }

    // Reverse so older items insert first and newest items get highest IDs / latest timestamps
    return results.reverse();
  } catch {
    return [];
  }
}

let activeEpisodeSyncPromise: Promise<LatestEpisodeReleaseRow[]> | null = null;
let lastSyncEpochMs = 0;

export async function syncLatestAnimeEpisodes(options?: {
  force?: boolean;
}): Promise<LatestEpisodeReleaseRow[]> {
  if (activeEpisodeSyncPromise) {
    return activeEpisodeSyncPromise;
  }

  const now = Date.now();
  if (!options?.force && now - lastSyncEpochMs < SYNC_INTERVAL_MS) {
    const cached = memGet<LatestEpisodeReleaseRow[]>("episodes:latest:feed");
    if (cached && cached.length > 0) return cached;
  }

  activeEpisodeSyncPromise = (async () => {
    try {
      const [liveReleases, existingAnimes] = await Promise.all([
        scrapeUpstreamNewEpisodes(),
        db.select().from(animes),
      ]);

      if (liveReleases.length > 0) {
        const byAsSlug = new Map<string, AnimeRow>(
          existingAnimes.map((a) => [a.animeSamaSlug, a])
        );

        // Auto-import up to 5 brand-new trending animes that just dropped a new episode
        const missingSlugs = Array.from(
          new Set(
            liveReleases
              .map((r) => r.animeSamaSlug)
              .filter((slug) => !byAsSlug.has(slug))
          )
        ).slice(-5);

        if (missingSlugs.length > 0) {
          const newlyImported = await Promise.all(
            missingSlugs.map((slug) =>
              importExternalAnimeToDb({
                animeSamaSlug: slug,
                addedByAi: true,
              }).catch(() => null)
            )
          );
          for (const added of newlyImported) {
            if (added) {
              byAsSlug.set(added.animeSamaSlug, added);
            }
          }
        }

        // Refresh seasons & episode labels for every existing anime that received a new episode
        const touchedAnimeIds = new Set<number>();

        for (const rel of liveReleases) {
          const matchedAnime = byAsSlug.get(rel.animeSamaSlug);
          if (!matchedAnime) continue;

          // Clear cached episode list so the newly released episode is immediately playable
          invalidateAnimeEpisodeCaches(matchedAnime.animeSamaSlug);

          const langBadge =
            SHORT_LANG_BADGES[rel.lang] || rel.lang.toUpperCase();
          const summaryBadge = `${rel.seasonShortLabel} • Ép. ${rel.episodeNumber} (${langBadge})`;

          if (!touchedAnimeIds.has(matchedAnime.id)) {
            touchedAnimeIds.add(matchedAnime.id);
            // Sync seasons in case a brand new season (e.g. Saison 3 / Saison 4) just started!
            await syncAnimeSeasonsIfUpdated(matchedAnime, true);
          }

          await db
            .update(animes)
            .set({
              latestEpisodeLabel: summaryBadge,
              hasVf:
                matchedAnime.hasVf || rel.lang.startsWith("vf"),
              hasVostfr:
                matchedAnime.hasVostfr || !rel.lang.startsWith("vf"),
              lastEpisodeSyncAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(animes.id, matchedAnime.id))
            .catch(() => {});

          await db
            .insert(latestEpisodeReleases)
            .values({
              animeSlug: matchedAnime.slug,
              animeTitle: matchedAnime.title,
              animeCover: matchedAnime.coverUrl,
              seasonFolder: rel.seasonFolder,
              seasonLabel: rel.seasonShortLabel,
              lang: rel.lang,
              episodeNumber: rel.episodeNumber,
              episodeLabel: rel.episodeLabel,
              releasedLabel: rel.releasedLabel,
            })
            .onConflictDoNothing({
              target: [
                latestEpisodeReleases.animeSlug,
                latestEpisodeReleases.seasonFolder,
                latestEpisodeReleases.lang,
                latestEpisodeReleases.episodeNumber,
              ],
            })
            .catch(() => {});
        }

        memInvalidatePrefix("api:animes:");
        memInvalidatePrefix("home:payload");
      }

      lastSyncEpochMs = Date.now();

      const latestRows = await db
        .select()
        .from(latestEpisodeReleases)
        .orderBy(desc(latestEpisodeReleases.id))
        .limit(24);

      memSet("episodes:latest:feed", latestRows, 3 * 60 * 1000);
      return latestRows;
    } catch (err) {
      console.error("syncLatestAnimeEpisodes warning:", err);
      return [];
    } finally {
      activeEpisodeSyncPromise = null;
    }
  })();

  return activeEpisodeSyncPromise;
}

export async function getLatestAutoAddedEpisodes(
  limit = 12
): Promise<LatestEpisodeReleaseRow[]> {
  const ramHit = memGet<LatestEpisodeReleaseRow[]>("episodes:latest:feed");
  if (ramHit && ramHit.length > 0) {
    // Trigger silent background refresh if >5m old (ideal for Netlify Serverless!)
    if (Date.now() - lastSyncEpochMs >= SYNC_INTERVAL_MS) {
      void syncLatestAnimeEpisodes().catch(() => {});
    }
    return ramHit.slice(0, limit);
  }

  const existing = await db
    .select()
    .from(latestEpisodeReleases)
    .orderBy(desc(latestEpisodeReleases.id))
    .limit(24)
    .catch(() => [] as LatestEpisodeReleaseRow[]);

  if (existing.length > 0) {
    memSet("episodes:latest:feed", existing, 3 * 60 * 1000);
    if (Date.now() - lastSyncEpochMs >= SYNC_INTERVAL_MS) {
      void syncLatestAnimeEpisodes().catch(() => {});
    }
    return existing.slice(0, limit);
  }

  // First boot: populate live episodes right away so the section is immediately filled!
  const fresh = await syncLatestAnimeEpisodes({ force: true });
  return fresh.slice(0, limit);
}

const globalForEpisodeDaemon = globalThis as typeof globalThis & {
  __samaEpisodeSyncDaemonStarted?: boolean;
};

export function ensureEpisodeSyncDaemonStarted(): void {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  if (globalForEpisodeDaemon.__samaEpisodeSyncDaemonStarted) {
    return;
  }
  globalForEpisodeDaemon.__samaEpisodeSyncDaemonStarted = true;

  const timer = setInterval(() => {
    syncLatestAnimeEpisodes().catch(() => {});
  }, SYNC_INTERVAL_MS);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}
