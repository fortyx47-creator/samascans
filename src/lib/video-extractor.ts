import {
  SHORT_LANG_BADGES,
  fetchSeasonEpisodes,
  isVoLanguage,
  resolveAnimePlayerEmbed,
  type AnimeLangOption,
  type AnimePlayerSource,
} from "./anime-sources";
import { memGet, memSet } from "./fast-cache";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export type StreamEngineKind = "native-hls" | "native-mp4" | "iframe";
export type PlayerBufferCategory =
  | "avec-tampon"
  | "sans-tampon"
  | "lecteurs-vo";

export interface UnifiedPlayerOption {
  id: string;
  category: PlayerBufferCategory;
  bufferMode: "tampon" | "sans-tampon";
  langCode: string;
  jeton?: string;
  isVo: boolean;
  hostName: string;
  name: string;
  badge: string;
  engine: StreamEngineKind;
  streamUrl?: string; // Primary stream URL (direct CDN if CORS-enabled, else proxied)
  fallbackProxyUrl?: string; // Backup proxied stream URL
  rawStreamUrl?: string; // Raw upstream m3u8/mp4 URL
  corsDirect?: boolean; // True when CDN sends Access-Control-Allow-Origin: *
  embedUrl: string; // Original embed URL (empty if lazy/un-resolved yet)
  ref?: string; // Original Anime-Sama ref ("lien:XXXX") for instant on-demand resolution
  lazy?: boolean; // True if secondary player is resolved on click so initial load is <400ms
  hd: boolean;
  downloadable: boolean;
  description: string;
}

export interface DirectExtractedStream {
  streamType: "hls" | "mp4";
  rawStreamUrl: string;
  origin: string;
  proxiedUrl: string;
  bestPlayUrl: string;
  corsDirect: boolean;
  hostName: string;
}

function toStreamProxyUrl(rawStreamUrl: string, embedOrigin: string): string {
  return `/api/stream-proxy?url=${encodeURIComponent(
    rawStreamUrl
  )}&origin=${encodeURIComponent(embedOrigin)}`;
}

function unpackPackerScript(html: string): string | null {
  const match = html.match(
    /eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\(\s*'([\s\S]*?)',\s*(\d+),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/
  );
  if (!match) return null;

  let [, payload, radixStr, countStr, keywordsStr] = match;
  const radix = parseInt(radixStr, 10);
  let count = parseInt(countStr, 10);
  const keywords = keywordsStr.split("|");

  const encodeToken = (num: number, base: number): string => {
    const alphabet =
      "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    if (num < base) return alphabet[num];
    return (
      encodeToken(Math.floor(num / base), base) + alphabet[num % base]
    );
  };

  while (count--) {
    if (keywords[count]) {
      const token =
        radix <= 36 ? count.toString(radix) : encodeToken(count, radix);
      payload = payload.replace(
        new RegExp(`\\b${token}\\b`, "g"),
        keywords[count]
      );
    }
  }
  return payload;
}

export async function resolveCleanEmbedUrl(
  rawEmbedUrl: string
): Promise<string> {
  if (!rawEmbedUrl) return rawEmbedUrl;
  const cached = memGet<string>(`cleanembed:${rawEmbedUrl}`);
  if (cached) return cached;

  try {
    const parsed = new URL(rawEmbedUrl);
    if (/\/e\/[a-z0-9]{10,16}$/i.test(parsed.pathname)) {
      const res = await fetch(rawEmbedUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://anime-sama.to/",
        },
        signal: AbortSignal.timeout(2800),
      });
      if (res.ok) {
        const html = await res.text();
        const jsRedirect = html.match(
          /window\.location\.href\s*=\s*['"](https?:\/\/[^'"]+)['"]/i
        );
        if (jsRedirect?.[1]) {
          memSet(`cleanembed:${rawEmbedUrl}`, jsRedirect[1], 30 * 60 * 1000);
          return jsRedirect[1];
        }
      }
    }
  } catch {
    // Keep original URL on timeout
  }
  return rawEmbedUrl;
}

export async function extractDirectStreamFromEmbed(
  embedUrl: string,
  hostName = "Serveur"
): Promise<DirectExtractedStream | null> {
  if (!embedUrl) return null;

  let parsed: URL;
  try {
    parsed = new URL(embedUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const origin = parsed.origin;

  // Cache non-IP-locked Vidmoly/Ansembed streams in RAM for 15 minutes (0ms repeat load!)
  const isVidmoly = host.includes("ansembed") || host.includes("vidmoly");
  const ramKey = `directstream:v3:${embedUrl}`;
  if (isVidmoly) {
    const hit = memGet<DirectExtractedStream>(ramKey);
    if (hit) return hit;
  }

  try {
    // 1. Original Vidmoly / Ansembed -> Direct Global CDN (ACAO: *, non-IP-locked -> ultra fast!)
    if (isVidmoly) {
      const targetUrl =
        host.includes("vidmoly.to") || host.includes("vidmoly.net")
          ? embedUrl.replace(/vidmoly\.(to|net)/gi, "vidmoly.biz")
          : embedUrl;
      const targetOrigin = new URL(targetUrl).origin;

      const res = await fetch(targetUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://anime-sama.to/",
        },
        signal: AbortSignal.timeout(3800),
      });
      if (!res.ok) return null;
      const html = await res.text();
      if (/video not found|file was deleted/i.test(html)) return null;

      const m3u8Match = html.match(
        /https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/i
      );
      if (m3u8Match?.[0]) {
        const rawStreamUrl = m3u8Match[0];
        const proxiedUrl = toStreamProxyUrl(rawStreamUrl, targetOrigin);
        // vmptp.online sends Access-Control-Allow-Origin: * and has no IP lock (i=0.4)
        // Playing directly from CDN eliminates double proxy latency and Netlify function limits!
        const corsDirect =
          rawStreamUrl.includes("vmptp.") || rawStreamUrl.includes("i=0.");
        const result: DirectExtractedStream = {
          streamType: "hls",
          rawStreamUrl,
          origin: targetOrigin,
          proxiedUrl,
          bestPlayUrl: corsDirect ? rawStreamUrl : proxiedUrl,
          corsDirect,
          hostName: "Vidmoly",
        };
        if (corsDirect) {
          memSet(ramKey, result, 15 * 60 * 1000);
        }
        return result;
      }
    }

    // 2. Original Uqload
    if (host.includes("uqload")) {
      const res = await fetch(embedUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://anime-sama.to/",
        },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return null;
      const html = await res.text();
      if (/file was deleted|video not found/i.test(html)) return null;

      const unpacked = unpackPackerScript(html) || html;
      const m3u8Match = unpacked.match(
        /https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/i
      );
      if (m3u8Match?.[0]) {
        const rawStreamUrl = m3u8Match[0];
        const proxiedUrl = toStreamProxyUrl(rawStreamUrl, origin);
        return {
          streamType: "hls",
          rawStreamUrl,
          origin,
          proxiedUrl,
          bestPlayUrl: proxiedUrl,
          corsDirect: false,
          hostName: "Uqload",
        };
      }

      const mp4Match = unpacked.match(
        /https?:\/\/[^"'\s<>]+\/v\.mp4[^"'\s<>]*/i
      );
      if (mp4Match?.[0]) {
        const rawStreamUrl = mp4Match[0];
        const proxiedUrl = toStreamProxyUrl(rawStreamUrl, origin);
        return {
          streamType: "mp4",
          rawStreamUrl,
          origin,
          proxiedUrl,
          bestPlayUrl: proxiedUrl,
          corsDirect: false,
          hostName: "Uqload",
        };
      }
    }

    // 3. Original Sendvid
    if (host.includes("sendvid")) {
      const res = await fetch(embedUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://anime-sama.to/",
        },
        signal: AbortSignal.timeout(3800),
      });
      if (!res.ok) return null;
      const html = await res.text();
      const srcMatch =
        html.match(/var\s+video_source\s*=\s*"([^"]+)"/i) ||
        html.match(/<source\s+src="([^"]+)"/i);
      if (srcMatch?.[1]) {
        const rawStreamUrl = srcMatch[1].startsWith("//")
          ? `https:${srcMatch[1]}`
          : srcMatch[1];
        const streamType = rawStreamUrl.includes(".m3u8") ? "hls" : "mp4";
        const proxiedUrl = toStreamProxyUrl(rawStreamUrl, origin);
        return {
          streamType,
          rawStreamUrl,
          origin,
          proxiedUrl,
          bestPlayUrl: proxiedUrl,
          corsDirect: false,
          hostName: "Sendvid",
        };
      }
    }

    // 4. Original Sibnet
    if (host.includes("sibnet.ru")) {
      const res = await fetch(embedUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://video.sibnet.ru/",
        },
        signal: AbortSignal.timeout(3800),
      });
      if (!res.ok) return null;
      const html = await res.text();
      const sibMatch = html.match(/src\s*:\s*"(\/v\/[^"]+\.mp4)"/i);
      if (sibMatch?.[1]) {
        const rawStreamUrl = `https://video.sibnet.ru${sibMatch[1]}`;
        const proxiedUrl = toStreamProxyUrl(
          rawStreamUrl,
          "https://video.sibnet.ru"
        );
        return {
          streamType: "mp4",
          rawStreamUrl,
          origin: "https://video.sibnet.ru",
          proxiedUrl,
          bestPlayUrl: proxiedUrl,
          corsDirect: false,
          hostName: "Sibnet",
        };
      }
    }
  } catch {
    return null;
  }

  void hostName;
  return null;
}

function hostPriorityScore(hostName: string): number {
  const lower = hostName.toLowerCase();
  if (lower.includes("vidmoly")) return 100;
  if (lower.includes("uqload")) return 85;
  if (lower.includes("sendvid")) return 80;
  if (lower.includes("sibnet")) return 78;
  if (lower.includes("vk")) return 75;
  if (lower.includes("voe")) return 70;
  if (lower.includes("earnvids")) return 65;
  return 50;
}

function canHostSupportTampon(hostName: string): boolean {
  const lower = hostName.toLowerCase();
  return (
    lower.includes("vidmoly") ||
    lower.includes("uqload") ||
    lower.includes("sendvid") ||
    lower.includes("sibnet")
  );
}

/**
 * Resolves a SINGLE original player on demand in < 400ms (or < 2ms from RAM cache)
 * when the user switches to a secondary server button.
 */
export async function resolveSingleOriginalPlayerOnDemand(params: {
  animeSamaSlug: string;
  seasonFolder: string;
  lang: string;
  jeton: string;
  source: AnimePlayerSource;
  wantTampon: boolean;
}): Promise<{
  embedUrl: string;
  streamUrl?: string;
  fallbackProxyUrl?: string;
  rawStreamUrl?: string;
  corsDirect?: boolean;
  engine: StreamEngineKind;
} | null> {
  const { animeSamaSlug, seasonFolder, lang, jeton, source, wantTampon } =
    params;

  const rawEmbed = await resolveAnimePlayerEmbed({
    animeSamaSlug,
    seasonFolder,
    lang,
    ref: source.ref,
    jeton,
  });
  if (!rawEmbed) return null;

  if (!wantTampon) {
    const cleanEmbed = await resolveCleanEmbedUrl(rawEmbed);
    return {
      embedUrl: cleanEmbed,
      engine: "iframe",
    };
  }

  const direct = await extractDirectStreamFromEmbed(rawEmbed, source.hostName);
  if (direct) {
    return {
      embedUrl: rawEmbed,
      streamUrl: direct.bestPlayUrl,
      fallbackProxyUrl: direct.proxiedUrl,
      rawStreamUrl: direct.rawStreamUrl,
      corsDirect: direct.corsDirect,
      engine: direct.streamType === "hls" ? "native-hls" : "native-mp4",
    };
  }

  const cleanEmbed = await resolveCleanEmbedUrl(rawEmbed);
  return {
    embedUrl: cleanEmbed,
    engine: "iframe",
  };
}

/**
 * Ultra-fast player list builder:
 * Resolves ONLY the #1 fastest top-priority stream synchronously (<400ms cold, 0ms warm!),
 * and lists all other Original Players (Avec Tampon & Sans Tampon) instantaneously as on-demand buttons
 * so slow external hosts NEVER delay initial video playback!
 */
export async function buildEpisodeUnifiedPlayers(params: {
  animeSlug: string;
  animeTitle: string;
  animeSamaSlug: string;
  seasonFolder: string;
  lang: string;
  episodeNumber: number;
  jeton: string;
  episodeSources: AnimePlayerSource[];
  availableLangs?: AnimeLangOption[];
}): Promise<{
  players: UnifiedPlayerOption[];
  bestDownloadStream: DirectExtractedStream | null;
}> {
  const {
    animeSamaSlug,
    seasonFolder,
    lang,
    episodeNumber,
    jeton,
    episodeSources,
    availableLangs = [],
  } = params;

  const activeIsVo = isVoLanguage(lang);
  const activeBadge = SHORT_LANG_BADGES[lang.toLowerCase()] || lang.toUpperCase();

  const sortedSources = [...episodeSources]
    .slice(0, 8)
    .sort(
      (a, b) => hostPriorityScore(b.hostName) - hostPriorityScore(a.hostName)
    );

  // Determine supplementary VO tracks to expose in "Lecteurs VO" (e.g. VOSTFR, VJ Raw, VKR, VCN, VA)
  const candidateVoCodes = Array.from(
    new Set([
      ...(availableLangs.map((l) => l.code).filter((c) => isVoLanguage(c))),
      ...(!activeIsVo && availableLangs.length === 0 ? ["vostfr"] : []),
    ])
  ).filter((code) => code.toLowerCase() !== lang.toLowerCase());

  // Run primary stream extraction AND supplementary VO track metadata lookup in PARALLEL!
  const [primaryResolution, extraVoPayloads] = await Promise.all([
    (async () => {
      let direct: DirectExtractedStream | null = null;
      let embed = "";
      let idx = -1;

      for (let i = 0; i < Math.min(sortedSources.length, 2); i++) {
        const candidate = sortedSources[i];
        const rawEmbed = await resolveAnimePlayerEmbed({
          animeSamaSlug,
          seasonFolder,
          lang,
          ref: candidate.ref,
          jeton,
        });
        if (!rawEmbed) continue;

        const extracted = await extractDirectStreamFromEmbed(
          rawEmbed,
          candidate.hostName
        );
        if (extracted) {
          direct = extracted;
          embed = rawEmbed;
          idx = candidate.index;
          break;
        }
        if (!embed) {
          embed = await resolveCleanEmbedUrl(rawEmbed);
          idx = candidate.index;
        }
      }

      return { direct, embed, idx };
    })(),
    Promise.all(
      candidateVoCodes.slice(0, 3).map(async (voCode) => {
        try {
          const payload = await fetchSeasonEpisodes({
            animeSamaSlug,
            seasonFolder,
            preferredLang: voCode,
          });
          if (!payload || payload.activeLang.toLowerCase() === lang.toLowerCase()) {
            return null;
          }
          return payload;
        } catch {
          return null;
        }
      })
    ),
  ]);

  const primaryDirect = primaryResolution.direct;
  const primaryEmbed = primaryResolution.embed;
  const primarySourceIdx = primaryResolution.idx;

  const bufferedOriginalPlayers: UnifiedPlayerOption[] = [];
  const unbufferedOriginalPlayers: UnifiedPlayerOption[] = [];
  const dedicatedVoPlayers: UnifiedPlayerOption[] = [];

  for (const src of sortedSources) {
    const isPrimaryResolved = src.index === primarySourceIdx;

    if (isPrimaryResolved && primaryDirect) {
      const engine: StreamEngineKind =
        primaryDirect.streamType === "hls" ? "native-hls" : "native-mp4";

      bufferedOriginalPlayers.push({
        id: `tampon-${lang}-${src.index}`,
        category: "avec-tampon",
        bufferMode: "tampon",
        langCode: lang,
        jeton,
        isVo: activeIsVo,
        hostName: src.hostName,
        name: `${src.hostName} (${activeBadge}) • Avec Tampon`,
        badge: "Instantané • Tampon 100%",
        engine,
        streamUrl: primaryDirect.bestPlayUrl,
        fallbackProxyUrl: primaryDirect.proxiedUrl,
        rawStreamUrl: primaryDirect.rawStreamUrl,
        corsDirect: primaryDirect.corsDirect,
        embedUrl: primaryEmbed,
        ref: src.ref,
        lazy: false,
        hd: true,
        downloadable: true,
        description: `Flux original ${src.hostName} (${activeBadge}) ultra-rapide avec pré-chargement continu 100% et mode Twixtor.`,
      });

      unbufferedOriginalPlayers.push({
        id: `direct-${lang}-${src.index}`,
        category: "sans-tampon",
        bufferMode: "sans-tampon",
        langCode: lang,
        jeton,
        isVo: activeIsVo,
        hostName: src.hostName,
        name: `${src.hostName} (${activeBadge}) • Sans Tampon`,
        badge: "Flux Direct Léger",
        engine,
        streamUrl: primaryDirect.bestPlayUrl,
        fallbackProxyUrl: primaryDirect.proxiedUrl,
        rawStreamUrl: primaryDirect.rawStreamUrl,
        corsDirect: primaryDirect.corsDirect,
        embedUrl: primaryEmbed,
        ref: src.ref,
        lazy: false,
        hd: true,
        downloadable: true,
        description: `Flux original ${src.hostName} (${activeBadge}) léger sans pré-chargement en arrière-plan.`,
      });
    } else if (canHostSupportTampon(src.hostName)) {
      bufferedOriginalPlayers.push({
        id: `tampon-${lang}-${src.index}`,
        category: "avec-tampon",
        bufferMode: "tampon",
        langCode: lang,
        jeton,
        isVo: activeIsVo,
        hostName: src.hostName,
        name: `${src.hostName} (${activeBadge}) • Avec Tampon`,
        badge: "Tampon 100%",
        engine: "native-hls",
        embedUrl: "",
        ref: src.ref,
        lazy: true,
        hd: src.hd,
        downloadable: true,
        description: `Flux original ${src.hostName} (${activeBadge}) avec mise en mémoire tampon continue.`,
      });
    }

    unbufferedOriginalPlayers.push({
      id: `iframe-${lang}-${src.index}`,
      category: "sans-tampon",
      bufferMode: "sans-tampon",
      langCode: lang,
      jeton,
      isVo: activeIsVo,
      hostName: src.hostName,
      name: `Lecteur ${src.hostName} (${activeBadge})`,
      badge: "Lecteur Original",
      engine: "iframe",
      embedUrl: isPrimaryResolved ? primaryEmbed : "",
      ref: src.ref,
      lazy: !isPrimaryResolved,
      hd: src.hd,
      downloadable: Boolean(primaryDirect),
      description: `Lecteur web officiel d'origine ${src.hostName} (${activeBadge}).`,
    });
  }

  // Append all supplementary VO tracks (VOSTFR, VO RAW / VJ, VO KR, VO CN, VO VA) into dedicated VO Players!
  const seenVoLangs = new Set<string>([lang.toLowerCase()]);
  for (const voPayload of extraVoPayloads) {
    if (!voPayload) continue;
    const vLang = voPayload.activeLang.toLowerCase();
    if (seenVoLangs.has(vLang)) continue;
    seenVoLangs.add(vLang);

    const targetVoEp = voPayload.episodes.find(
      (e) => e.number === episodeNumber
    );
    if (!targetVoEp) continue;

    const voBadge = SHORT_LANG_BADGES[vLang] || vLang.toUpperCase();
    const sortedVoSources = [...targetVoEp.players]
      .slice(0, 6)
      .sort(
        (a, b) => hostPriorityScore(b.hostName) - hostPriorityScore(a.hostName)
      );

    for (const vSrc of sortedVoSources) {
      if (canHostSupportTampon(vSrc.hostName)) {
        dedicatedVoPlayers.push({
          id: `vo-tampon-${vLang}-${vSrc.index}`,
          category: "lecteurs-vo",
          bufferMode: "tampon",
          langCode: vLang,
          jeton: voPayload.jeton,
          isVo: true,
          hostName: vSrc.hostName,
          name: `${vSrc.hostName} ${voBadge} • Avec Tampon`,
          badge: `${voBadge} • Tampon 100%`,
          engine: "native-hls",
          embedUrl: "",
          ref: vSrc.ref,
          lazy: true,
          hd: vSrc.hd,
          downloadable: true,
          description: `Lecteur VO (${voBadge}) ${vSrc.hostName} avec mise en mémoire tampon continue 100% et découpe Twixtor.`,
        });
      }

      dedicatedVoPlayers.push({
        id: `vo-iframe-${vLang}-${vSrc.index}`,
        category: "lecteurs-vo",
        bufferMode: "sans-tampon",
        langCode: vLang,
        jeton: voPayload.jeton,
        isVo: true,
        hostName: vSrc.hostName,
        name: `Lecteur ${vSrc.hostName} ${voBadge}`,
        badge: `Lecteur ${voBadge}`,
        engine: "iframe",
        embedUrl: "",
        ref: vSrc.ref,
        lazy: true,
        hd: vSrc.hd,
        downloadable: false,
        description: `Lecteur original ${vSrc.hostName} en Version Originale (${voBadge}).`,
      });
    }
  }

  return {
    players: [
      ...bufferedOriginalPlayers,
      ...unbufferedOriginalPlayers,
      ...dedicatedVoPlayers,
    ],
    bestDownloadStream: primaryDirect,
  };
}
