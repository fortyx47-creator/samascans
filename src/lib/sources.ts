import { db } from "@/db";
import {
  chapterCache,
  mangas,
  type AnimeSamaEdition,
  type MangaRow,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { toProxiedImageUrl } from "./proxy-url";
import { memGet, memInvalidatePrefix, memSet } from "./fast-cache";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MANGADEX_UA = "SamaScanVF/1.0 (https://samascan.local)";

export type SourceId = "animesama" | "sushiscan" | "mangadex";

export interface ChapterItem {
  id: string;
  number: number;
  label: string;
  pagesCount?: number;
  dateLabel?: string;
  teamLabel?: string;
  source: SourceId;
}

export interface SourceOption {
  source: SourceId;
  editionId: string;
  label: string;
  badge: string;
}

export interface ExternalSearchResult {
  externalId: string;
  source: SourceId;
  sourceLabel: string;
  slug: string;
  title: string;
  coverUrl: string;
  type: string;
  latestInfo?: string;
}

function decodeHtmlEntities(input: string): string {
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
    .trim();
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function getCache<T>(key: string, maxAgeMs: number): Promise<T | null> {
  const ram = memGet<T>(`scancache:${key}`);
  if (ram !== null) return ram;

  try {
    const rows = await db
      .select()
      .from(chapterCache)
      .where(eq(chapterCache.cacheKey, key))
      .limit(1);
    if (!rows[0]) return null;
    const age = Date.now() - new Date(rows[0].updatedAt).getTime();
    if (age > maxAgeMs) return null;
    const val = rows[0].payload as T;
    memSet(`scancache:${key}`, val, Math.min(maxAgeMs, 15 * 60 * 1000));
    return val;
  } catch {
    return null;
  }
}

async function setCache(key: string, payload: unknown): Promise<void> {
  memSet(`scancache:${key}`, payload, 15 * 60 * 1000);
  try {
    await db
      .insert(chapterCache)
      .values({
        cacheKey: key,
        payload,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: chapterCache.cacheKey,
        set: {
          payload,
          updatedAt: new Date(),
        },
      });
  } catch {
    // Cache write is non-blocking
  }
  void memInvalidatePrefix;
}

export function getAvailableSourcesForManga(manga: MangaRow): SourceOption[] {
  const options: SourceOption[] = [];

  if (manga.animeSamaEditions && manga.animeSamaEditions.length > 0) {
    for (const ed of manga.animeSamaEditions) {
      options.push({
        source: "animesama",
        editionId: ed.id,
        label: `Anime-Sama • ${ed.label}`,
        badge: "Anime-Sama VF",
      });
    }
  } else if (manga.animeSamaOeuvreName) {
    options.push({
      source: "animesama",
      editionId: "main",
      label: "Anime-Sama • Scans VF",
      badge: "Anime-Sama VF",
    });
  }

  if (manga.sushiScanSlug) {
    options.push({
      source: "sushiscan",
      editionId: "default",
      label: "SushiScan • Scans VF",
      badge: "SushiScan VF",
    });
  }

  // Always offer Scantrad VF (MangaDex FR) as an additional VF community source
  options.push({
    source: "mangadex",
    editionId: "default",
    label: "Scantrad VF • Équipes FR",
    badge: "Scantrad VF",
  });

  return options;
}

// ============================================================================
// 1. ANIME-SAMA VF ENGINE
// ============================================================================

async function fetchAnimeSamaMapRaw(
  oeuvreName: string
): Promise<{ resolvedName: string; map: Record<string, number> } | null> {
  const candidates = Array.from(
    new Set([oeuvreName, oeuvreName.trim(), `${oeuvreName.trim()} `, `${oeuvreName.trim()}  `])
  );

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = `https://anime-sama.to/s2/scans/get_nb_chap_et_img.php?oeuvre=${encodeURIComponent(
        candidate
      )}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://anime-sama.to/",
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, unknown>;
      if (data && typeof data === "object" && !("error" in data)) {
        const cleanMap: Record<string, number> = {};
        for (const [k, v] of Object.entries(data)) {
          const n = Number(v);
          if (!Number.isNaN(Number(k)) && n > 0) {
            cleanMap[k] = n;
          }
        }
        if (Object.keys(cleanMap).length > 0) {
          return { resolvedName: candidate, map: cleanMap };
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function resolveAnimeSamaOeuvreName(
  manga: MangaRow,
  editionId?: string
): string | null {
  if (manga.animeSamaEditions && manga.animeSamaEditions.length > 0) {
    const found =
      manga.animeSamaEditions.find((e) => e.id === editionId) ||
      manga.animeSamaEditions[0];
    return found.oeuvreName;
  }
  return manga.animeSamaOeuvreName || null;
}

export async function fetchAnimeSamaChapters(
  manga: MangaRow,
  editionId?: string
): Promise<ChapterItem[]> {
  const oeuvreName = resolveAnimeSamaOeuvreName(manga, editionId);
  if (!oeuvreName) return [];

  const cacheKey = `as:chaps:${oeuvreName}`;
  const cached = await getCache<{
    resolvedName: string;
    map: Record<string, number>;
  }>(cacheKey, 2 * 60 * 60 * 1000);

  const result = cached ?? (await fetchAnimeSamaMapRaw(oeuvreName));
  if (!result) return [];

  if (!cached) {
    await setCache(cacheKey, result);
  }

  const chapters: ChapterItem[] = Object.entries(result.map)
    .map(([chapKey, pagesCount]) => {
      const num = Number(chapKey);
      return {
        id: chapKey,
        number: num,
        label: `Chapitre ${chapKey}`,
        pagesCount,
        teamLabel: "Anime-Sama VF",
        source: "animesama" as const,
      };
    })
    .sort((a, b) => a.number - b.number);

  return chapters;
}

export async function fetchAnimeSamaPages(
  manga: MangaRow,
  chapterId: string,
  editionId?: string
): Promise<string[]> {
  const oeuvreName = resolveAnimeSamaOeuvreName(manga, editionId);
  if (!oeuvreName) return [];

  const cacheKey = `as:chaps:${oeuvreName}`;
  let data = await getCache<{
    resolvedName: string;
    map: Record<string, number>;
  }>(cacheKey, 6 * 60 * 60 * 1000);

  if (!data) {
    data = await fetchAnimeSamaMapRaw(oeuvreName);
    if (data) await setCache(cacheKey, data);
  }

  if (!data) return [];

  const count = data.map[chapterId] || 0;
  if (count <= 0) return [];

  const pages: string[] = [];
  for (let i = 1; i <= count; i++) {
    const rawImg = `https://anime-sama.to/s2/scans/${encodeURIComponent(
      data.resolvedName
    )}/${encodeURIComponent(chapterId)}/${i}.jpg`;
    pages.push(toProxiedImageUrl(rawImg, "animesama"));
  }
  return pages;
}

// ============================================================================
// 2. SUSHISCAN VF ENGINE
// ============================================================================

export async function fetchSushiScanChapters(
  sushiSlug: string | null | undefined
): Promise<ChapterItem[]> {
  if (!sushiSlug) return [];

  const cacheKey = `ss:chaps:${sushiSlug}`;
  const cached = await getCache<ChapterItem[]>(cacheKey, 2 * 60 * 60 * 1000);
  if (cached && cached.length > 0) return cached;

  try {
    const url = `https://sushiscan.net/catalogue/${sushiSlug}/`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Referer: "https://sushiscan.net/",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return [];
    const html = await res.text();

    const seen = new Set<string>();
    const items: ChapterItem[] = [];

    // Match structured chapter list items in SushiScan's MangaReader theme
    const blockRegex =
      /<div class="eph-num">\s*<a href="https?:\/\/sushiscan\.net\/([^"\/]+)\/?"[^>]*>[\s\S]*?<span class="chapternum">([\s\S]*?)<\/span>(?:[\s\S]*?<span class="chapterdate">([\s\S]*?)<\/span>)?/gi;

    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null) {
      const chapSlug = match[1].trim();
      if (seen.has(chapSlug) || chapSlug.startsWith("catalogue")) continue;
      seen.add(chapSlug);

      const rawLabel = decodeHtmlEntities(match[2]) || chapSlug;
      const dateLabel = match[3] ? decodeHtmlEntities(match[3]) : undefined;
      const numMatch =
        rawLabel.match(/(\d+(?:[.,]\d+)?)/) ||
        chapSlug.match(/chapitre-(\d+(?:-\d+)?)/i) ||
        chapSlug.match(/(\d+)$/);
      const parsedNum = numMatch
        ? parseFloat(numMatch[1].replace(",", ".").replace("-", "."))
        : items.length + 1;

      items.push({
        id: chapSlug,
        number: Number.isNaN(parsedNum) ? items.length + 1 : parsedNum,
        label: rawLabel.toLowerCase().includes("chap") || rawLabel.toLowerCase().includes("tome") || rawLabel.toLowerCase().includes("vol")
          ? rawLabel
          : `Chapitre ${parsedNum}`,
        dateLabel,
        teamLabel: "SushiScan VF",
        source: "sushiscan",
      });
    }

    // Broad fallback if theme markup differs
    if (items.length === 0) {
      const linkRegex =
        /href="https?:\/\/sushiscan\.net\/([a-z0-9-]+-(?:chapitre|tome|volume)-[a-z0-9-]+)\/?"/gi;
      while ((match = linkRegex.exec(html)) !== null) {
        const chapSlug = match[1];
        if (seen.has(chapSlug)) continue;
        seen.add(chapSlug);
        const numMatch = chapSlug.match(/(?:chapitre|tome|volume)-(\d+(?:-\d+)?)/i);
        const num = numMatch
          ? parseFloat(numMatch[1].replace("-", "."))
          : items.length + 1;
        items.push({
          id: chapSlug,
          number: num,
          label: `Chapitre ${num}`,
          teamLabel: "SushiScan VF",
          source: "sushiscan",
        });
      }
    }

    items.sort((a, b) => a.number - b.number);

    if (items.length > 0) {
      await setCache(cacheKey, items);
    }
    return items;
  } catch {
    return [];
  }
}

export async function fetchSushiScanPages(
  chapterSlug: string
): Promise<string[]> {
  const cleanSlug = chapterSlug.replace(/^\/+|\/+$/g, "");
  const cacheKey = `ss:pages:${cleanSlug}`;
  const cached = await getCache<string[]>(cacheKey, 24 * 60 * 60 * 1000);
  if (cached && cached.length > 0) {
    return cached.map((u) => toProxiedImageUrl(u, "sushiscan"));
  }

  try {
    const res = await fetch(`https://sushiscan.net/${cleanSlug}/`, {
      headers: {
        "User-Agent": BROWSER_UA,
        Referer: "https://sushiscan.net/",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const html = await res.text();

    let rawImages: string[] = [];
    const tsMatch = html.match(/ts_reader\.run\((\{[\s\S]*?\})\);/);
    if (tsMatch) {
      try {
        const parsed = JSON.parse(tsMatch[1]) as {
          sources?: Array<{ images?: string[] }>;
        };
        if (parsed.sources && parsed.sources[0]?.images) {
          rawImages = parsed.sources[0].images.filter(Boolean);
        }
      } catch {
        // Fallback regex if JSON contains quirks
      }
    }

    if (rawImages.length === 0) {
      const readerBlock = html.match(
        /id="readerarea"[^>]*>([\s\S]*?)<\/div>/i
      );
      if (readerBlock) {
        rawImages = Array.from(
          readerBlock[1].matchAll(/<img[^>]+(?:data-src|src)="([^"]+)"/gi)
        ).map((m) => m[1].trim());
      }
    }

    if (rawImages.length > 0) {
      await setCache(cacheKey, rawImages);
    }

    return rawImages.map((u) => toProxiedImageUrl(u, "sushiscan"));
  } catch {
    return [];
  }
}

// ============================================================================
// 3. SCANTRAD VF / MANGADEX FR ENGINE
// ============================================================================

async function resolveMangaDexId(manga: MangaRow): Promise<string | null> {
  if (manga.mangadexId) return manga.mangadexId;

  try {
    const searchUrl = `https://api.mangadex.org/manga?title=${encodeURIComponent(
      manga.title
    )}&availableTranslatedLanguage[]=fr&limit=5&order[followedCount]=desc`;
    const res = await fetch(searchUrl, {
      headers: { "User-Agent": MANGADEX_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{ id: string }>;
    };
    const foundId = json.data?.[0]?.id || null;
    if (foundId) {
      await db
        .update(mangas)
        .set({ mangadexId: foundId })
        .where(eq(mangas.id, manga.id));
    }
    return foundId;
  } catch {
    return null;
  }
}

export async function fetchMangaDexChapters(
  manga: MangaRow
): Promise<ChapterItem[]> {
  const mdId = await resolveMangaDexId(manga);
  if (!mdId) return [];

  const cacheKey = `md:chaps:${mdId}`;
  const cached = await getCache<ChapterItem[]>(cacheKey, 2 * 60 * 60 * 1000);
  if (cached && cached.length > 0) return cached;

  try {
    const feedUrl = `https://api.mangadex.org/manga/${mdId}/feed?translatedLanguage[]=fr&order[chapter]=asc&limit=500&includes[]=scanlation_group&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
    const res = await fetch(feedUrl, {
      headers: { "User-Agent": MANGADEX_UA },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];

    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        attributes: {
          chapter?: string | null;
          title?: string | null;
          pages?: number;
          externalUrl?: string | null;
          publishAt?: string;
        };
        relationships?: Array<{
          type: string;
          attributes?: { name?: string };
        }>;
      }>;
    };

    const byNumber = new Map<string, ChapterItem>();

    for (const item of json.data || []) {
      const attrs = item.attributes;
      if (attrs.externalUrl || !attrs.pages || attrs.pages <= 0) continue;
      const chapStr = attrs.chapter || "1";
      const num = parseFloat(chapStr);
      const groupRel = item.relationships?.find(
        (r) => r.type === "scanlation_group"
      );
      const teamName = groupRel?.attributes?.name || "Scantrad VF";
      const titleSuffix = attrs.title ? ` — ${attrs.title}` : "";

      if (!byNumber.has(chapStr)) {
        byNumber.set(chapStr, {
          id: item.id,
          number: Number.isNaN(num) ? 1 : num,
          label: `Chapitre ${chapStr}${titleSuffix}`,
          pagesCount: attrs.pages,
          dateLabel: attrs.publishAt
            ? new Date(attrs.publishAt).toLocaleDateString("fr-FR")
            : undefined,
          teamLabel: teamName,
          source: "mangadex",
        });
      }
    }

    const list = Array.from(byNumber.values()).sort(
      (a, b) => a.number - b.number
    );
    if (list.length > 0) {
      await setCache(cacheKey, list);
    }
    return list;
  } catch {
    return [];
  }
}

export async function fetchMangaDexPages(
  chapterUuid: string
): Promise<string[]> {
  const cacheKey = `md:pages:${chapterUuid}`;
  const cached = await getCache<string[]>(cacheKey, 25 * 60 * 1000); // At-home URLs valid ~30m
  if (cached && cached.length > 0) {
    return cached.map((u) => toProxiedImageUrl(u, "mangadex"));
  }

  try {
    const res = await fetch(
      `https://api.mangadex.org/at-home/server/${encodeURIComponent(
        chapterUuid
      )}`,
      {
        headers: { "User-Agent": MANGADEX_UA },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      baseUrl?: string;
      chapter?: { hash?: string; data?: string[]; dataSaver?: string[] };
    };
    const baseUrl = json.baseUrl;
    const hash = json.chapter?.hash;
    const files = json.chapter?.data?.length
      ? json.chapter.data
      : json.chapter?.dataSaver || [];

    if (!baseUrl || !hash || files.length === 0) return [];
    const qualityFolder = json.chapter?.data?.length ? "data" : "data-saver";
    const rawUrls = files.map(
      (file) => `${baseUrl}/${qualityFolder}/${hash}/${file}`
    );

    await setCache(cacheKey, rawUrls);
    return rawUrls.map((u) => toProxiedImageUrl(u, "mangadex"));
  } catch {
    return [];
  }
}

// ============================================================================
// 4. LIVE MULTI-SOURCE REMOTE SEARCH & ONE-CLICK IMPORT INTO POSTGRESQL
// ============================================================================

export async function searchExternalMangas(
  query: string
): Promise<ExternalSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const [asResults, ssResults, mdResults] = await Promise.all([
    searchAnimeSama(trimmed),
    searchSushiScan(trimmed),
    searchMangaDex(trimmed),
  ]);

  return [...asResults, ...ssResults, ...mdResults];
}

async function searchAnimeSama(query: string): Promise<ExternalSearchResult[]> {
  try {
    const url = `https://anime-sama.to/catalogue/?type%5B%5D=Scans&search=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const html = await res.text();

    const results: ExternalSearchResult[] = [];
    const cardRegex =
      /<div class="as-carte as-carte-oeuvre"[^>]*data-url="\/catalogue\/([^"\/]+)\/?"[^>]*data-nom="([^"]+)"[^>]*data-img="([^"]+)"/gi;

    let match: RegExpExecArray | null;
    while ((match = cardRegex.exec(html)) !== null && results.length < 8) {
      const slug = match[1].trim();
      const title = decodeHtmlEntities(match[2]);
      const coverUrl = match[3].trim();
      results.push({
        externalId: slug,
        source: "animesama",
        sourceLabel: "Anime-Sama VF",
        slug,
        title,
        coverUrl,
        type: "Manga / Scan VF",
        latestInfo: "Scans VF disponibles",
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function searchSushiScan(query: string): Promise<ExternalSearchResult[]> {
  try {
    const url = `https://sushiscan.net/?s=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Referer: "https://sushiscan.net/",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const fullHtml = await res.text();
    const mainIdx = fullHtml.indexOf('<div class="listupd">');
    const sidebarIdx = fullHtml.indexOf('id="sidebar"');
    const html =
      mainIdx !== -1
        ? fullHtml.slice(
            mainIdx,
            sidebarIdx > mainIdx ? sidebarIdx : mainIdx + 60000
          )
        : fullHtml;

    const results: ExternalSearchResult[] = [];
    const blockRegex =
      /<div class="bsx">[\s\S]*?<a href="https?:\/\/sushiscan\.net\/catalogue\/([^"\/]+)\/?"[^>]*title="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?(?:<div class="epxs">([^<]*)<\/div>)?[\s\S]*?<\/a>/gi;

    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(html)) !== null && results.length < 8) {
      const slug = match[1].trim();
      const title = decodeHtmlEntities(match[2]);
      const coverUrl = match[3].trim();
      const latestInfo = match[4] ? decodeHtmlEntities(match[4]) : "Scans VF";
      results.push({
        externalId: slug,
        source: "sushiscan",
        sourceLabel: "SushiScan VF",
        slug,
        title,
        coverUrl,
        type: "Scan VF",
        latestInfo,
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function searchMangaDex(query: string): Promise<ExternalSearchResult[]> {
  try {
    const url = `https://api.mangadex.org/manga?title=${encodeURIComponent(
      query
    )}&availableTranslatedLanguage[]=fr&limit=6&order[followedCount]=desc&includes[]=cover_art`;
    const res = await fetch(url, {
      headers: { "User-Agent": MANGADEX_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        attributes: {
          title: Record<string, string>;
          altTitles?: Array<Record<string, string>>;
          originalLanguage?: string;
        };
        relationships?: Array<{
          type: string;
          attributes?: { fileName?: string };
        }>;
      }>;
    };

    return (json.data || []).map((m) => {
      const frAlt = m.attributes.altTitles?.find((t) => t.fr)?.fr;
      const title =
        frAlt ||
        m.attributes.title.fr ||
        m.attributes.title.en ||
        Object.values(m.attributes.title)[0] ||
        "Manga VF";
      const coverRel = m.relationships?.find((r) => r.type === "cover_art");
      const fileName = coverRel?.attributes?.fileName;
      const coverUrl = fileName
        ? `https://uploads.mangadex.org/covers/${m.id}/${fileName}.512.jpg`
        : "https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu/one-piece.jpg";

      return {
        externalId: m.id,
        source: "mangadex" as const,
        sourceLabel: "Scantrad VF",
        slug: slugify(title) || m.id.slice(0, 8),
        title,
        coverUrl,
        type:
          m.attributes.originalLanguage === "ko"
            ? "Manhwa"
            : m.attributes.originalLanguage === "zh"
            ? "Manhua"
            : "Manga",
        latestInfo: "Traduction FR",
      };
    });
  } catch {
    return [];
  }
}

export async function importExternalMangaToDb(params: {
  source: SourceId;
  externalId: string;
  title?: string;
  coverUrl?: string;
}): Promise<MangaRow> {
  const { source, externalId } = params;

  if (source === "animesama") {
    const existing = await db
      .select()
      .from(mangas)
      .where(eq(mangas.animeSamaSlug, externalId))
      .limit(1);
    if (existing[0]) return existing[0];

    const ficheRes = await fetch(
      `https://anime-sama.to/catalogue/${externalId}/`,
      {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(9000),
      }
    );
    const html = ficheRes.ok ? await ficheRes.text() : "";

    const parsedTitle =
      decodeHtmlEntities(
        (html.match(/id="titreOeuvre"[^>]*>([^<]+)</i) || [])[1] || ""
      ) ||
      params.title ||
      externalId;
    const altTitles = decodeHtmlEntities(
      (html.match(/id="titreAlter"[^>]*>([^<]+)</i) || [])[1] || ""
    );
    const coverMatch = html.match(
      /https?:\/\/raw\.githubusercontent\.com\/Anime-Sama\/IMG\/[^"'\s>]+/i
    );
    const coverUrl =
      coverMatch?.[0] ||
      params.coverUrl ||
      `https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu/${externalId}.jpg`;

    const synMatch = html.match(/Synopsis[\s\S]{0,250}?<p[^>]*>([\s\S]*?)<\/p>/i);
    const synopsis = synMatch
      ? decodeHtmlEntities(synMatch[1])
      : `Découvrez les chapitres et scans en version française (VF) de ${parsedTitle} sur SamaScan VF.`;

    const genres = Array.from(
      html.matchAll(/class="genre-pill"[^>]*>([^<]+)<\/a>/gi)
    ).map((m) => decodeHtmlEntities(m[1]));

    const scanMatches = Array.from(
      html.matchAll(/panneauScan\("([^"]+)",\s*"([^"]+)"\)/g)
    )
      .map((m) => ({ label: m[1], scanPath: m[2] }))
      .filter((x) => x.scanPath !== "url" && x.label !== "nom");

    const editions: AnimeSamaEdition[] = [];
    let maxChap = 0;

    for (let i = 0; i < scanMatches.length; i++) {
      const sc = scanMatches[i];
      try {
        const spRes = await fetch(
          `https://anime-sama.to/catalogue/${externalId}/${sc.scanPath}/`,
          {
            headers: { "User-Agent": BROWSER_UA },
            signal: AbortSignal.timeout(8000),
          }
        );
        const spHtml = await spRes.text();
        const oeuvreName = (spHtml.match(
          /id="titreOeuvre"[^>]*>([^<]+)</i
        ) || [])[1];
        if (oeuvreName) {
          editions.push({
            id: i === 0 ? "main" : `ed-${i}`,
            label: `${sc.label} VF`,
            scanPath: sc.scanPath,
            oeuvreName,
          });
          if (i === 0) {
            const mapData = await fetchAnimeSamaMapRaw(oeuvreName);
            if (mapData) {
              maxChap = Object.keys(mapData.map).reduce(
                (m, k) => Math.max(m, parseInt(k, 10) || 0),
                0
              );
            }
          }
        }
      } catch {
        // Ignore single edition error
      }
    }

    const baseSlug = slugify(externalId) || slugify(parsedTitle) || "manga-vf";
    const [inserted] = await db
      .insert(mangas)
      .values({
        slug: baseSlug,
        title: parsedTitle,
        altTitles: altTitles || null,
        synopsis,
        coverUrl,
        type: genres.some((g) => g.toLowerCase().includes("webtoon"))
          ? "Manhwa"
          : "Manga",
        status: "En cours",
        genres: genres.length > 0 ? genres.slice(0, 6) : ["Action", "Scan VF"],
        animeSamaSlug: externalId,
        animeSamaOeuvreName: editions[0]?.oeuvreName || parsedTitle,
        animeSamaEditions: editions,
        latestChapterNum: maxChap,
        latestChapterLabel:
          maxChap > 0 ? `Chapitre ${maxChap} VF` : "Scans VF",
        viewsCount: 1250,
        ratingAvg: "4.8",
      })
      .onConflictDoUpdate({
        target: mangas.slug,
        set: {
          animeSamaSlug: externalId,
          animeSamaOeuvreName: editions[0]?.oeuvreName || parsedTitle,
          animeSamaEditions: editions,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted;
  }

  if (source === "sushiscan") {
    const existing = await db
      .select()
      .from(mangas)
      .where(eq(mangas.sushiScanSlug, externalId))
      .limit(1);
    if (existing[0]) return existing[0];

    const ficheRes = await fetch(
      `https://sushiscan.net/catalogue/${externalId}/`,
      {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://sushiscan.net/",
        },
        signal: AbortSignal.timeout(9000),
      }
    );
    const html = ficheRes.ok ? await ficheRes.text() : "";

    const parsedTitle =
      decodeHtmlEntities(
        (html.match(/<h1 class="entry-title"[^>]*>([\s\S]*?)<\/h1>/i) ||
          [])[1] || ""
      ) ||
      params.title ||
      externalId;
    const coverUrl =
      (html.match(/class="thumb"[\s\S]{0,350}?src="([^"]+)"/i) || [])[1] ||
      params.coverUrl ||
      "https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu/one-piece.jpg";
    const synMatch = html.match(
      /entry-content-single[^>]*>[\s\S]{0,200}?<p>([\s\S]*?)<\/p>/i
    ) || html.match(/entry-content[^>]*>[\s\S]{0,250}?<p>([\s\S]*?)<\/p>/i);
    const synopsis = synMatch
      ? decodeHtmlEntities(synMatch[1])
      : `Lisez tous les chapitres en version française (VF) de ${parsedTitle} directement sur SamaScan VF.`;

    const chaps = await fetchSushiScanChapters(externalId);
    const latestChap = chaps[chaps.length - 1];
    const baseSlug = slugify(parsedTitle) || slugify(externalId);

    const [inserted] = await db
      .insert(mangas)
      .values({
        slug: baseSlug,
        title: parsedTitle,
        synopsis,
        coverUrl,
        type: "Manga",
        status: "En cours",
        genres: ["Action", "Aventure", "Scan VF"],
        sushiScanSlug: externalId,
        latestChapterNum: latestChap ? Math.round(latestChap.number) : 0,
        latestChapterLabel: latestChap
          ? `${latestChap.label} VF`
          : "Scans VF",
        viewsCount: 980,
        ratingAvg: "4.8",
      })
      .onConflictDoUpdate({
        target: mangas.slug,
        set: {
          sushiScanSlug: externalId,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted;
  }

  // MangaDex Scantrad VF import
  const existingMd = await db
    .select()
    .from(mangas)
    .where(eq(mangas.mangadexId, externalId))
    .limit(1);
  if (existingMd[0]) return existingMd[0];

  const mdRes = await fetch(
    `https://api.mangadex.org/manga/${encodeURIComponent(
      externalId
    )}?includes[]=cover_art&includes[]=author`,
    {
      headers: { "User-Agent": MANGADEX_UA },
      signal: AbortSignal.timeout(8000),
    }
  );
  const mdJson = mdRes.ok
    ? ((await mdRes.json()) as {
        data?: {
          id: string;
          attributes: {
            title: Record<string, string>;
            altTitles?: Array<Record<string, string>>;
            description?: Record<string, string>;
            originalLanguage?: string;
            year?: number;
            tags?: Array<{ attributes?: { name?: Record<string, string> } }>;
          };
          relationships?: Array<{
            type: string;
            attributes?: { fileName?: string; name?: string };
          }>;
        };
      })
    : null;

  const d = mdJson?.data;
  const frAlt = d?.attributes.altTitles?.find((t) => t.fr)?.fr;
  const parsedTitle =
    frAlt ||
    d?.attributes.title.fr ||
    d?.attributes.title.en ||
    params.title ||
    "Manga Scantrad VF";
  const synopsis =
    d?.attributes.description?.fr ||
    d?.attributes.description?.en ||
    `Découvrez les scans traduits en français (VF) de ${parsedTitle}.`;
  const coverRel = d?.relationships?.find((r) => r.type === "cover_art");
  const authorRel = d?.relationships?.find((r) => r.type === "author");
  const coverUrl = coverRel?.attributes?.fileName
    ? `https://uploads.mangadex.org/covers/${externalId}/${coverRel.attributes.fileName}.512.jpg`
    : params.coverUrl ||
      "https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu/one-piece.jpg";
  const genres =
    d?.attributes.tags
      ?.map((t) => t.attributes?.name?.fr || t.attributes?.name?.en || "")
      .filter(Boolean)
      .slice(0, 5) || ["Scan VF"];

  const baseSlug = `${slugify(parsedTitle) || "manga"}-${externalId.slice(
    0,
    4
  )}`;

  const [inserted] = await db
    .insert(mangas)
    .values({
      slug: baseSlug,
      title: parsedTitle,
      synopsis: synopsis.slice(0, 900),
      coverUrl,
      type:
        d?.attributes.originalLanguage === "ko"
          ? "Manhwa"
          : d?.attributes.originalLanguage === "zh"
          ? "Manhua"
          : "Manga",
      status: "En cours",
      author: authorRel?.attributes?.name || null,
      releaseYear: d?.attributes.year || null,
      genres,
      mangadexId: externalId,
      latestChapterLabel: "Scantrad VF",
      viewsCount: 740,
      ratingAvg: "4.7",
    })
    .onConflictDoUpdate({
      target: mangas.slug,
      set: {
        mangadexId: externalId,
        updatedAt: new Date(),
      },
    })
    .returning();

  return inserted;
}
