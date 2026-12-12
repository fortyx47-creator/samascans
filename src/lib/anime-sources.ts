import { db } from "@/db";
import {
  animes,
  chapterCache,
  mangas,
  type AnimeRow,
  type AnimeSeasonItem,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { memGet, memInvalidatePrefix, memSet } from "./fast-cache";
import {
  LANG_LABELS,
  SHORT_LANG_BADGES,
  isVoLanguage,
} from "./anime-langs";

export { LANG_LABELS, SHORT_LANG_BADGES, isVoLanguage };

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export interface AnimeLangOption {
  code: string;
  label: string;
}

export interface AnimePlayerSource {
  index: number;
  label: string;
  hostName: string;
  hd: boolean;
  ref: string; // e.g. "lien:9648" or "https://..."
}

export interface AnimeEpisodeItem {
  number: number;
  label: string;
  players: AnimePlayerSource[];
}

export interface SeasonEpisodesPayload {
  seasonFolder: string;
  activeLang: string;
  availableLangs: AnimeLangOption[];
  jeton: string;
  episodes: AnimeEpisodeItem[];
}

export interface ExternalAnimeResult {
  slug: string;
  title: string;
  coverUrl: string;
  sourceLabel: string;
}



const KNOWN_HOST_NAMES: Record<
  string,
  { nom: string; hd?: boolean; mort?: boolean }
> = {
  "ansembed.net": { nom: "Vidmoly", hd: true },
  "vidmoly.to": { nom: "Vidmoly", hd: true },
  "vidmoly.net": { nom: "Vidmoly", hd: true },
  "vidmoly.biz": { nom: "Vidmoly", hd: true },
  "uqload.vc": { nom: "Uqload", hd: true },
  "uqload.io": { nom: "Uqload", hd: true },
  "uqload.to": { nom: "Uqload", hd: true },
  "smoothpre.com": { nom: "Earnvids", hd: true },
  "minochinos.com": { nom: "Earnvids", hd: true },
  "morencius.com": { nom: "Earnvids", hd: true },
  "movearnpre.com": { nom: "Earnvids", hd: true },
  "dingtezuni.com": { nom: "Earnvids", hd: true },
  "earnvids.com": { nom: "Earnvids", hd: true },
  "voe.sx": { nom: "VOE", hd: true },
  "claireguessthousand.com": { nom: "VOE", hd: true },
  "derricknationtop.com": { nom: "VOE", hd: true },
  "jeremyparticipantanything.com": { nom: "VOE", hd: true },
  "caseyseemavoid.com": { nom: "VOE", hd: true },
  "allisonargueworker.com": { nom: "VOE", hd: true },
  "vk.com": { nom: "VK Video", hd: true },
  "vkvideo.ru": { nom: "VK Video", hd: true },
  "dailymotion.com": { nom: "Dailymotion", hd: true },
  "ok.ru": { nom: "OK.ru", hd: true },
  "sendvid.com": { nom: "Sendvid", hd: false },
  "sibnet.ru": { nom: "Sibnet", hd: false },
  "video.sibnet.ru": { nom: "Sibnet", hd: false },
  "oneupload.to": { nom: "OneUpload", hd: false, mort: true },
  "embed4me.com": { nom: "Embed4me", hd: false, mort: true },
  "lpayer.embed4me.com": { nom: "Embed4me", hd: false, mort: true },
  "myvi.tv": { nom: "Myvi", hd: false, mort: true },
  "myvi.top": { nom: "Myvi", hd: false, mort: true },
};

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

function slugify(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function getCache<T>(key: string, maxAgeMs: number): Promise<T | null> {
  const inRam = memGet<T>(`dbcache:${key}`);
  if (inRam !== null) return inRam;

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
    memSet(`dbcache:${key}`, val, Math.min(maxAgeMs, 10 * 60 * 1000));
    return val;
  } catch {
    return null;
  }
}

async function setCache(key: string, payload: unknown): Promise<void> {
  memSet(`dbcache:${key}`, payload, 10 * 60 * 1000);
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
    // Non-blocking cache write
  }
}

function resolveHostMeta(
  domainOrUrl: string,
  lecteursInfos: Record<string, { nom?: string; hd?: boolean; mort?: boolean }>
): { nom: string; hd: boolean; mort: boolean } {
  let host = domainOrUrl.trim().toLowerCase();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    try {
      host = new URL(host).hostname.replace(/^www\./, "");
    } catch {
      // keep raw
    }
  } else {
    host = host.replace(/^www\./, "").split("/")[0];
  }

  const parts = host.split(".");
  for (let k = 0; k < parts.length - 1; k++) {
    const sub = parts.slice(k).join(".");
    if (lecteursInfos[sub]?.nom) {
      return {
        nom: lecteursInfos[sub].nom!,
        hd: Boolean(lecteursInfos[sub].hd ?? true),
        mort: Boolean(lecteursInfos[sub].mort),
      };
    }
    if (KNOWN_HOST_NAMES[sub]) {
      return {
        nom: KNOWN_HOST_NAMES[sub].nom,
        hd: Boolean(KNOWN_HOST_NAMES[sub].hd ?? true),
        mort: Boolean(KNOWN_HOST_NAMES[sub].mort),
      };
    }
  }

  // Heuristic: random domains with /e/12chars on Anime-Sama are VOE mirrors
  if (/\/e\/[a-z0-9]{10,16}$/i.test(domainOrUrl)) {
    return { nom: "VOE", hd: true, mort: false };
  }

  const fallback = parts.length > 1 ? parts[parts.length - 2] : parts[0];
  return {
    nom: fallback
      ? fallback.charAt(0).toUpperCase() + fallback.slice(1)
      : "Serveur",
    hd: true,
    mort: false,
  };
}

export async function fetchAnimeSeasonsLive(
  animeSamaSlug: string,
  options?: { forceRefresh?: boolean }
): Promise<AnimeSeasonItem[]> {
  const cacheKey = `anime:seasons:v2:${animeSamaSlug}`;
  if (!options?.forceRefresh) {
    const cached = await getCache<AnimeSeasonItem[]>(
      cacheKey,
      5 * 60 * 1000
    );
    if (cached && cached.length > 0) return cached;
  }

  try {
    const res = await fetch(
      `https://anime-sama.to/catalogue/${encodeURIComponent(animeSamaSlug)}/`,
      {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return [];
    const html = await res.text();

    const matches = Array.from(
      html.matchAll(/panneauAnime\("([^"]+)",\s*"([^"]+)"\)/g)
    )
      .map((m) => ({
        rawLabel: decodeHtml(m[1]),
        rawPath: m[2].trim(),
      }))
      .filter((x) => x.rawLabel !== "nom" && x.rawPath !== "url");

    const seenFolders = new Set<string>();
    const seasons: AnimeSeasonItem[] = [];

    for (const item of matches) {
      const folder = item.rawPath.split("/")[0]?.trim();
      if (!folder || seenFolders.has(folder)) continue;
      seenFolders.add(folder);
      seasons.push({
        id: folder,
        label: item.rawLabel,
        folder,
      });
    }

    if (seasons.length > 0) {
      await setCache(cacheKey, seasons);
    }
    return seasons;
  } catch {
    return [];
  }
}

/**
 * Automatically checks upstream seasons for an anime and updates PostgreSQL
 * whenever new seasons, sagas, films, or OAVs are published.
 */
export async function syncAnimeSeasonsIfUpdated(
  anime: AnimeRow,
  forceRefresh = false
): Promise<AnimeSeasonItem[]> {
  const currentSeasons = anime.seasons || [];
  const liveSeasons = await fetchAnimeSeasonsLive(anime.animeSamaSlug, {
    forceRefresh,
  });

  if (liveSeasons.length === 0) {
    return currentSeasons;
  }

  const currentKey = currentSeasons.map((s) => s.folder).join("|");
  const liveKey = liveSeasons.map((s) => s.folder).join("|");

  if (currentKey !== liveKey) {
    await db
      .update(animes)
      .set({
        seasons: liveSeasons,
        lastEpisodeSyncAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(animes.id, anime.id))
      .catch(() => {});
    memInvalidatePrefix("api:animes:");
    memInvalidatePrefix("home:payload");
  }

  return liveSeasons;
}

export function invalidateAnimeEpisodeCaches(animeSamaSlug: string): void {
  memInvalidatePrefix(`dbcache:anime:eps:v3:${animeSamaSlug}:`);
  memInvalidatePrefix(`dbcache:anime:seasons:v2:${animeSamaSlug}`);
}

async function fetchSingleSeasonLangHtml(
  animeSamaSlug: string,
  seasonFolder: string,
  lang: string
): Promise<string | null> {
  try {
    const url = `https://anime-sama.to/catalogue/${encodeURIComponent(
      animeSamaSlug
    )}/${encodeURIComponent(seasonFolder)}/${encodeURIComponent(lang)}/`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(8500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    if (!html.includes("eps1") && !html.includes("data-source=\"bdd\"")) {
      return null;
    }
    return html;
  } catch {
    return null;
  }
}

export async function fetchSeasonEpisodes(params: {
  animeSamaSlug: string;
  seasonFolder: string;
  preferredLang?: string;
  forceRefresh?: boolean;
}): Promise<SeasonEpisodesPayload | null> {
  const { animeSamaSlug, seasonFolder, forceRefresh = false } = params;
  const rawReq = (params.preferredLang || "vf").toLowerCase();
  const requested = rawReq === "vo" ? "vostfr" : rawReq;

  const candidateLangs = isVoLanguage(rawReq)
    ? Array.from(
        new Set([
          requested,
          "vostfr",
          "vj",
          "vkr",
          "vcn",
          "va",
          "vf",
          "vf1",
          "vf2",
        ])
      )
    : Array.from(
        new Set([
          requested,
          "vf",
          "vf1",
          "vf2",
          "vostfr",
          "va",
          "vj",
          "vkr",
        ])
      );

  let activeLang = requested;
  let html: string | null = null;

  for (const lang of candidateLangs) {
    const cacheKey = `anime:eps:v3:${animeSamaSlug}:${seasonFolder}:${lang}`;
    if (!forceRefresh) {
      // Short 3-minute cache so new episodes appear automatically right after release!
      const cached = await getCache<SeasonEpisodesPayload>(
        cacheKey,
        3 * 60 * 1000
      );
      if (cached && cached.episodes.length > 0) {
        return cached;
      }
    }

    const fetched = await fetchSingleSeasonLangHtml(
      animeSamaSlug,
      seasonFolder,
      lang
    );
    if (fetched) {
      activeLang = lang;
      html = fetched;
      break;
    }
  }

  if (!html) return null;

  // Parse available languages
  let rawLangs: string[] = [];
  const ldMatch = html.match(/var\s+languesDispo\s*=\s*(\[[^\]]+\])/);
  if (ldMatch) {
    try {
      rawLangs = JSON.parse(ldMatch[1]) as string[];
    } catch {
      rawLangs = [];
    }
  }

  const allowedCodes = [
    "vf",
    "vf1",
    "vf2",
    "vqc",
    "vostfr",
    "vj",
    "vkr",
    "vcn",
    "va",
    "var",
  ];
  const availableLangs: AnimeLangOption[] = Array.from(
    new Set([activeLang, ...rawLangs.filter((c) => allowedCodes.includes(c))])
  )
    .filter((c) => allowedCodes.includes(c))
    .sort((a, b) => {
      return allowedCodes.indexOf(a) - allowedCodes.indexOf(b);
    })
    .map((code) => ({
      code,
      label: LANG_LABELS[code] || code.toUpperCase(),
    }));

  // Parse epsJeton, epsMeta, lecteursInfos, and eps1..eps8
  const jeton = (html.match(/var\s+epsJeton\s*=\s*"([^"]+)"/) || [])[1] || "";

  let epsMeta: Record<string, [string, number?]> = {};
  const metaMatch = html.match(/var\s+epsMeta\s*=\s*(\{[\s\S]*?\});/);
  if (metaMatch) {
    try {
      epsMeta = JSON.parse(metaMatch[1]) as Record<string, [string, number?]>;
    } catch {
      epsMeta = {};
    }
  }

  let lecteursInfos: Record<
    string,
    { nom?: string; hd?: boolean; mort?: boolean }
  > = {};
  const liMatch = html.match(/var\s+lecteursInfos\s*=\s*(\{[\s\S]*?\});/);
  if (liMatch) {
    try {
      lecteursInfos = JSON.parse(liMatch[1]) as Record<
        string,
        { nom?: string; hd?: boolean; mort?: boolean }
      >;
    } catch {
      lecteursInfos = {};
    }
  }

  const playerArrays: string[][] = [];
  for (let k = 1; k <= 8; k++) {
    const arrMatch = html.match(
      new RegExp(`var\\s+eps${k}\\s*=\\s*(\\[[\\s\\S]*?\\]);`)
    );
    if (arrMatch) {
      try {
        const parsed = JSON.parse(arrMatch[1]) as string[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          playerArrays.push(parsed);
        }
      } catch {
        // Ignore malformed array
      }
    }
  }

  if (playerArrays.length === 0) return null;

  const maxEpisodes = Math.max(...playerArrays.map((a) => a.length));
  const episodes: AnimeEpisodeItem[] = [];

  for (let epIdx = 0; epIdx < maxEpisodes; epIdx++) {
    const alivePlayers: AnimePlayerSource[] = [];
    const fallbackPlayers: AnimePlayerSource[] = [];

    for (let pIdx = 0; pIdx < playerArrays.length; pIdx++) {
      const ref = playerArrays[pIdx][epIdx];
      if (!ref || typeof ref !== "string") continue;

      let hostName = `Lecteur ${pIdx + 1}`;
      let hd = true;
      let isDead = false;

      if (ref.startsWith("lien:")) {
        const linkId = ref.slice(5);
        const mt = epsMeta[linkId];
        if (mt && mt[0]) {
          const info = resolveHostMeta(mt[0], lecteursInfos);
          hostName = info.nom;
          hd = info.hd;
          if (info.mort || mt[1] === 1 || mt[1] === 2) {
            isDead = true;
          }
        }
      } else {
        const info = resolveHostMeta(ref, lecteursInfos);
        hostName = info.nom;
        hd = info.hd;
        if (info.mort) {
          isDead = true;
        }
      }

      const sourceObj: AnimePlayerSource = {
        index: pIdx + 1,
        label: `Lecteur ${pIdx + 1} • ${hostName}`,
        hostName,
        hd,
        ref,
      };

      if (isDead) {
        fallbackPlayers.push(sourceObj);
      } else {
        alivePlayers.push(sourceObj);
      }
    }

    const finalPlayers =
      alivePlayers.length > 0 ? alivePlayers : fallbackPlayers;

    if (finalPlayers.length > 0) {
      episodes.push({
        number: epIdx + 1,
        label: `Épisode ${epIdx + 1}`,
        players: finalPlayers,
      });
    }
  }

  const payload: SeasonEpisodesPayload = {
    seasonFolder,
    activeLang,
    availableLangs,
    jeton,
    episodes,
  };

  await setCache(
    `anime:eps:v3:${animeSamaSlug}:${seasonFolder}:${activeLang}`,
    payload
  );

  return payload;
}

export async function resolveAnimePlayerEmbed(params: {
  animeSamaSlug: string;
  seasonFolder: string;
  lang: string;
  ref: string;
  jeton?: string;
}): Promise<string | null> {
  const { animeSamaSlug, seasonFolder, lang, ref } = params;

  if (!ref) return null;

  if (ref.startsWith("http://") || ref.startsWith("https://")) {
    return ref.replace(/vidmoly\.(to|net)/gi, "vidmoly.biz");
  }

  if (!ref.startsWith("lien:")) {
    return null;
  }

  const linkId = ref.slice(5);
  const cacheKey = `anime:embed:${linkId}`;
  const cachedUrl = await getCache<string>(cacheKey, 6 * 60 * 60 * 1000);
  if (cachedUrl) return cachedUrl;

  const referer = `https://anime-sama.to/catalogue/${encodeURIComponent(
    animeSamaSlug
  )}/${encodeURIComponent(seasonFolder)}/${encodeURIComponent(lang)}/`;

  let activeJeton = params.jeton || "";

  for (let attempt = 0; attempt < 2; attempt++) {
    if (!activeJeton || attempt === 1) {
      // Refresh token directly from season page
      const freshHtml = await fetchSingleSeasonLangHtml(
        animeSamaSlug,
        seasonFolder,
        lang
      );
      if (freshHtml) {
        activeJeton =
          (freshHtml.match(/var\s+epsJeton\s*=\s*"([^"]+)"/) || [])[1] || "";
      }
    }

    if (!activeJeton) continue;

    try {
      const apiUrl = `https://anime-sama.to/api/lien.php?j=${encodeURIComponent(
        activeJeton
      )}&l=${encodeURIComponent(linkId)}`;
      const res = await fetch(apiUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: referer,
        },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { u?: string; erreur?: string };
      if (json.u) {
        const normalized = json.u.replace(/vidmoly\.(to|net)/gi, "vidmoly.biz");
        await setCache(cacheKey, normalized);
        return normalized;
      }
      if (json.erreur !== "expire") {
        break;
      }
    } catch {
      // Retry once with refreshed jeton
    }
  }

  return null;
}

// ============================================================================
// LIVE EXTERNAL ANIME SEARCH & ONE-CLICK POSTGRESQL IMPORT
// ============================================================================

export async function searchExternalAnimes(
  query: string
): Promise<ExternalAnimeResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  try {
    const url = `https://anime-sama.to/catalogue/?type%5B%5D=Anime&search=${encodeURIComponent(
      q
    )}`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const html = await res.text();

    const results: ExternalAnimeResult[] = [];
    const cardRegex =
      /<div class="as-carte as-carte-oeuvre"[^>]*data-url="\/catalogue\/([^"\/]+)\/?"[^>]*data-nom="([^"]+)"[^>]*data-img="([^"]+)"/gi;

    let match: RegExpExecArray | null;
    while ((match = cardRegex.exec(html)) !== null && results.length < 10) {
      const slug = match[1].trim();
      const title = decodeHtml(match[2]);
      const coverUrl = match[3].trim();
      results.push({
        slug,
        title,
        coverUrl,
        sourceLabel: "Anime-Sama Streaming VF/VOSTFR",
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchAniListAnimeDetails(title: string): Promise<{
  bannerUrl?: string | null;
  studio?: string | null;
  year?: number | null;
  score?: string;
  status?: string;
} | null> {
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query ($search: String) {
          Media(search: $search, type: ANIME, isAdult: false, sort: POPULARITY_DESC) {
            bannerImage
            averageScore
            status
            startDate { year }
            studios(isMain: true) {
              nodes { name }
            }
          }
        }`,
        variables: { search: title },
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        Media?: {
          bannerImage?: string | null;
          averageScore?: number;
          status?: string;
          startDate?: { year?: number };
          studios?: { nodes?: Array<{ name?: string }> };
        };
      };
    };
    const m = json.data?.Media;
    if (!m) return null;
    return {
      bannerUrl: m.bannerImage || null,
      studio: m.studios?.nodes?.[0]?.name || null,
      year: m.startDate?.year || null,
      score: m.averageScore
        ? Math.min(5, Math.max(4.4, Number((m.averageScore / 20).toFixed(1)))).toFixed(1)
        : "4.8",
      status: m.status === "FINISHED" ? "Terminé" : "En cours",
    };
  } catch {
    return null;
  }
}

export async function importExternalAnimeToDb(params: {
  animeSamaSlug: string;
  addedByAi?: boolean;
}): Promise<AnimeRow | null> {
  const { animeSamaSlug, addedByAi = false } = params;

  const existing = await db
    .select()
    .from(animes)
    .where(eq(animes.animeSamaSlug, animeSamaSlug))
    .limit(1);
  if (existing[0]) return existing[0];

  try {
    const res = await fetch(
      `https://anime-sama.to/catalogue/${encodeURIComponent(animeSamaSlug)}/`,
      {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(8500),
      }
    );
    if (!res.ok) return null;
    const html = await res.text();

    const title =
      decodeHtml(
        (html.match(/id="titreOeuvre"[^>]*>([^<]+)</i) || [])[1] || ""
      ) || animeSamaSlug;
    const altTitles = decodeHtml(
      (html.match(/id="titreAlter"[^>]*>([^<]+)</i) || [])[1] || ""
    );
    const coverMatch = html.match(
      /https?:\/\/raw\.githubusercontent\.com\/Anime-Sama\/IMG\/[^"'\s>]+/i
    );
    const coverUrl =
      coverMatch?.[0] ||
      `https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu/${animeSamaSlug}.jpg`;

    const synMatch = html.match(
      /Synopsis[\s\S]{0,250}?<p[^>]*>([\s\S]*?)<\/p>/i
    );
    const synopsis = synMatch
      ? decodeHtml(synMatch[1])
      : `Regardez tous les épisodes et saisons de ${title} en streaming VF et VOSTFR haute définition.`;

    const genres = Array.from(
      html.matchAll(/class="genre-pill"[^>]*>([^<]+)<\/a>/gi)
    ).map((m) => decodeHtml(m[1]));

    const seasons = await fetchAnimeSeasonsLive(animeSamaSlug);
    if (seasons.length === 0) return null;

    // Check if VF exists on season 1 + enrich via AniList concurrently
    const [vfProbe, alMeta, matchingManga] = await Promise.all([
      fetchSingleSeasonLangHtml(animeSamaSlug, seasons[0].folder, "vf").then(
        async (h) =>
          h ||
          (await fetchSingleSeasonLangHtml(
            animeSamaSlug,
            seasons[0].folder,
            "vf1"
          ))
      ),
      fetchAniListAnimeDetails(title),
      db
        .select({ slug: mangas.slug })
        .from(mangas)
        .where(eq(mangas.slug, slugify(animeSamaSlug)))
        .limit(1),
    ]);

    const hasVf = Boolean(vfProbe);
    const baseSlug = slugify(animeSamaSlug) || slugify(title) || "anime-vf";

    const [saved] = await db
      .insert(animes)
      .values({
        slug: baseSlug,
        title,
        altTitles: altTitles || null,
        synopsis: synopsis.slice(0, 950),
        coverUrl,
        bannerUrl: alMeta?.bannerUrl || null,
        studio: alMeta?.studio || null,
        status: alMeta?.status || "En cours",
        releaseYear: alMeta?.year || null,
        genres: genres.length > 0 ? genres.slice(0, 6) : ["Action", "Anime"],
        animeSamaSlug,
        seasons,
        hasVf,
        hasVostfr: true,
        episodesInfo: `${seasons.length} Saison${
          seasons.length > 1 ? "s" : ""
        } • ${hasVf ? "VF & VOSTFR" : "VOSTFR"}`,
        mangaSlug: matchingManga[0]?.slug || null,
        viewsCount: 2400 + Math.floor(Math.random() * 5000),
        ratingAvg: alMeta?.score || "4.8",
        addedByAi,
        aiCuratorNote: addedByAi
          ? `Anime détecté et indexé automatiquement par SamaIA (${seasons.length} saison(s), ${
              hasVf ? "VF & VOSTFR" : "VOSTFR"
            }).`
          : null,
      })
      .onConflictDoUpdate({
        target: animes.slug,
        set: {
          seasons,
          hasVf,
          updatedAt: new Date(),
        },
      })
      .returning();

    memInvalidatePrefix("api:animes:");
    memInvalidatePrefix("home:payload");
    return saved;
  } catch {
    return null;
  }
}
